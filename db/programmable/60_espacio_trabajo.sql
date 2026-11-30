/*
  Espacio de trabajo de un grupo (estados, etiquetas, plantillas, proyectos y todo lo que cuelga de
  ellos, más el historial). Archivo REPETIBLE (CREATE OR ALTER).

  La aplicación trabaja con el espacio de trabajo completo en memoria; aquí se lee y se guarda
  repartido en las tablas relacionales (V005). Para no reescribir todo en cada cambio, el guardado
  recibe solo los proyectos que cambiaron, la lista ordenada de proyectos vivos y las entradas
  nuevas del historial.

  Borrado lógico: un proyecto o una issue que desaparece del documento se marca con deleted_at y
  deleted_by (@actor_id); no se borra la fila. Actividades, secciones y comentarios eliminados sí se
  borran (el historial conserva lo que pasó con ellos).
*/

CREATE OR ALTER PROCEDURE dbo.usp_workspace_save
  @group_id NVARCHAR(100),
  @data     NVARCHAR(MAX),
  @actor_id NVARCHAR(100) = NULL,
  @now      BIGINT
AS
  SET NOCOUNT ON;
  SET XACT_ABORT ON;
  IF ISJSON(@data) <> 1 THROW 50001, N'Espacio de trabajo no válido.', 1;
  IF NOT EXISTS (SELECT 1 FROM dbo.groups_ WHERE id = @group_id) THROW 50002, N'El grupo no existe.', 1;
  IF @actor_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM dbo.users WHERE id = @actor_id) SET @actor_id = NULL;

  -- ── 1. Lectura del documento ─────────────────────────────────────────────────────────────
  SELECT x.id, x.name, x.color, CAST(j.[key] AS INT) AS position
  INTO #st
  FROM OPENJSON(@data, '$.states') AS j
  CROSS APPLY OPENJSON(j.value) WITH (id NVARCHAR(100) '$.id', name NVARCHAR(200) '$.name', color NVARCHAR(20) '$.color') AS x;

  SELECT x.id, x.name, x.color, CAST(j.[key] AS INT) AS position
  INTO #lb
  FROM OPENJSON(@data, '$.labels') AS j
  CROSS APPLY OPENJSON(j.value) WITH (id NVARCHAR(100) '$.id', name NVARCHAR(200) '$.name', color NVARCHAR(20) '$.color') AS x;

  SELECT x.*, CAST(j.[key] AS INT) AS position
  INTO #tp
  FROM OPENJSON(@data, '$.templates') AS j
  CROSS APPLY OPENJSON(j.value) WITH (
    id NVARCHAR(100) '$.id', kind NVARCHAR(10) '$.kind', name NVARCHAR(200) '$.name', summary NVARCHAR(MAX) '$.summary',
    title NVARCHAR(500) '$.title', description NVARCHAR(MAX) '$.description', priority NVARCHAR(10) '$.priority',
    label_ids NVARCHAR(MAX) '$.labelIds' AS JSON, activities NVARCHAR(MAX) '$.activities' AS JSON,
    issues NVARCHAR(MAX) '$.issues' AS JSON, sections NVARCHAR(MAX) '$.sections' AS JSON
  ) AS x;

  SELECT j.value AS id, CAST(j.[key] AS INT) AS position
  INTO #ord
  FROM OPENJSON(@data, '$.projectIds') AS j;

  SELECT x.*
  INTO #p
  FROM OPENJSON(@data, '$.projects') AS j
  CROSS APPLY OPENJSON(j.value) WITH (
    id NVARCHAR(100) '$.id', name NVARCHAR(500) '$.name', state_id NVARCHAR(100) '$.stateId', description NVARCHAR(MAX) '$.description',
    assignee_id NVARCHAR(100) '$.assigneeId', priority NVARCHAR(10) '$.priority', created_by NVARCHAR(100) '$.createdBy',
    created_at BIGINT '$.createdAt', updated_at BIGINT '$.updatedAt',
    start_date NVARCHAR(30) '$.startDate', target_date NVARCHAR(30) '$.targetDate', member_ids NVARCHAR(MAX) '$.memberIds' AS JSON,
    label_ids NVARCHAR(MAX) '$.labelIds' AS JSON, image_ids NVARCHAR(MAX) '$.imageIds' AS JSON, activities NVARCHAR(MAX) '$.activities' AS JSON,
    issues NVARCHAR(MAX) '$.issues' AS JSON, sections NVARCHAR(MAX) '$.sections' AS JSON, comments NVARCHAR(MAX) '$.comments' AS JSON
  ) AS x;

  SELECT p.id AS project_id, x.*, CAST(j.[key] AS INT) AS position
  INTO #a
  FROM #p AS p
  CROSS APPLY OPENJSON(p.activities) AS j
  CROSS APPLY OPENJSON(j.value) WITH (
    id NVARCHAR(100) '$.id', title NVARCHAR(500) '$.title', done BIT '$.done', due_date NVARCHAR(30) '$.dueDate', notes NVARCHAR(MAX) '$.notes',
    assignee_id NVARCHAR(100) '$.assigneeId', created_at BIGINT '$.createdAt', image_ids NVARCHAR(MAX) '$.imageIds' AS JSON
  ) AS x;

  SELECT p.id AS project_id, x.*, CAST(j.[key] AS INT) AS position
  INTO #i
  FROM #p AS p
  CROSS APPLY OPENJSON(p.issues) AS j
  CROSS APPLY OPENJSON(j.value) WITH (
    id NVARCHAR(100) '$.id', number INT '$.number', title NVARCHAR(500) '$.title', description NVARCHAR(MAX) '$.description',
    status NVARCHAR(20) '$.status', priority NVARCHAR(10) '$.priority', assignee_id NVARCHAR(100) '$.assigneeId',
    external_id NVARCHAR(100) '$.externalId', created_by NVARCHAR(100) '$.createdBy', created_at BIGINT '$.createdAt',
    label_ids NVARCHAR(MAX) '$.labelIds' AS JSON, image_ids NVARCHAR(MAX) '$.imageIds' AS JSON
  ) AS x;

  SELECT p.id AS project_id, x.*, CAST(j.[key] AS INT) AS position
  INTO #s
  FROM #p AS p
  CROSS APPLY OPENJSON(p.sections) AS j
  CROSS APPLY OPENJSON(j.value) WITH (
    id NVARCHAR(100) '$.id', label NVARCHAR(200) '$.label', color NVARCHAR(20) '$.color', content NVARCHAR(MAX) '$.content',
    image_ids NVARCHAR(MAX) '$.imageIds' AS JSON
  ) AS x;

  SELECT p.id AS project_id, x.*, CAST(j.[key] AS INT) AS position
  INTO #c
  FROM #p AS p
  CROSS APPLY OPENJSON(p.comments) AS j
  CROSS APPLY OPENJSON(j.value) WITH (
    id NVARCHAR(100) '$.id', issue_id NVARCHAR(100) '$.issueId', author_id NVARCHAR(100) '$.authorId', author_name NVARCHAR(200) '$.authorName',
    body NVARCHAR(MAX) '$.body', created_at BIGINT '$.createdAt', mentions NVARCHAR(MAX) '$.mentions' AS JSON, reactions NVARCHAR(MAX) '$.reactions' AS JSON
  ) AS x;

  SELECT x.*
  INTO #h
  FROM OPENJSON(@data, '$.history') AS j
  CROSS APPLY OPENJSON(j.value) WITH (
    id NVARCHAR(100) '$.id', position INT '$.position', at BIGINT '$.at', project_id NVARCHAR(100) '$.projectId',
    project_name NVARCHAR(500) '$.projectName', actor_id NVARCHAR(100) '$.actorId', actor_name NVARCHAR(200) '$.actorName',
    action NVARCHAR(200) '$.action', detail NVARCHAR(MAX) '$.detail'
  ) AS x;

  BEGIN TRANSACTION;

  -- ── 2. Estados y etiquetas (altas y cambios; las bajas, al final) ─────────────────────────
  UPDATE s SET name = x.name, color = x.color, position = x.position
  FROM dbo.workflow_states AS s JOIN #st AS x ON s.group_id = @group_id AND s.id = x.id;
  INSERT INTO dbo.workflow_states (group_id, id, name, color, position)
  SELECT @group_id, x.id, x.name, x.color, x.position FROM #st AS x
  WHERE NOT EXISTS (SELECT 1 FROM dbo.workflow_states AS s WHERE s.group_id = @group_id AND s.id = x.id);

  UPDATE l SET name = x.name, color = x.color, position = x.position
  FROM dbo.labels AS l JOIN #lb AS x ON l.group_id = @group_id AND l.id = x.id;
  INSERT INTO dbo.labels (group_id, id, name, color, position)
  SELECT @group_id, x.id, x.name, x.color, x.position FROM #lb AS x
  WHERE NOT EXISTS (SELECT 1 FROM dbo.labels AS l WHERE l.group_id = @group_id AND l.id = x.id);

  -- ── 3. Plantillas (pocas filas: se sincronizan enteras) ─────────────────────────────────────
  DELETE FROM dbo.template_labels WHERE group_id = @group_id;
  DELETE t FROM dbo.templates AS t WHERE t.group_id = @group_id AND NOT EXISTS (SELECT 1 FROM #tp AS x WHERE x.id = t.id);
  UPDATE t SET kind = x.kind, name = x.name, summary = ISNULL(x.summary, N''), title = ISNULL(x.title, N''), description = ISNULL(x.description, N''),
               priority = x.priority, activities = ISNULL(x.activities, N'[]'), issues = ISNULL(x.issues, N'[]'), sections = ISNULL(x.sections, N'[]'),
               position = x.position
  FROM dbo.templates AS t JOIN #tp AS x ON t.group_id = @group_id AND t.id = x.id;
  INSERT INTO dbo.templates (group_id, id, kind, name, summary, title, description, priority, activities, issues, sections, position)
  SELECT @group_id, x.id, x.kind, x.name, ISNULL(x.summary, N''), ISNULL(x.title, N''), ISNULL(x.description, N''), x.priority,
         ISNULL(x.activities, N'[]'), ISNULL(x.issues, N'[]'), ISNULL(x.sections, N'[]'), x.position
  FROM #tp AS x WHERE NOT EXISTS (SELECT 1 FROM dbo.templates AS t WHERE t.group_id = @group_id AND t.id = x.id);
  INSERT INTO dbo.template_labels (group_id, template_id, label_id, position)
  SELECT @group_id, x.id, l.value, MIN(CAST(l.[key] AS INT))
  FROM #tp AS x CROSS APPLY OPENJSON(x.label_ids) AS l
  WHERE EXISTS (SELECT 1 FROM #lb AS b WHERE b.id = l.value)
  GROUP BY x.id, l.value;

  -- ── 4. Proyectos ─────────────────────────────────────────────────────────────────────────
  -- Fechas opcionales: lo que no es una fecha válida queda vacío y un fin anterior al inicio también.
  UPDATE #p SET start_date = CONVERT(NVARCHAR(10), TRY_CONVERT(DATE, start_date, 23), 23),
                target_date = CONVERT(NVARCHAR(10), TRY_CONVERT(DATE, target_date, 23), 23);
  UPDATE #p SET target_date = NULL WHERE start_date IS NOT NULL AND target_date IS NOT NULL AND target_date < start_date;

  UPDATE p SET name = x.name, state_id = x.state_id, description = ISNULL(x.description, N''), assignee_id = ua.id,
               priority = x.priority, start_date = TRY_CONVERT(DATE, x.start_date, 23), target_date = TRY_CONVERT(DATE, x.target_date, 23),
               updated_at = ISNULL(x.updated_at, @now), deleted_at = NULL, deleted_by = NULL
  FROM dbo.projects AS p
  JOIN #p AS x ON p.group_id = @group_id AND p.id = x.id
  LEFT JOIN dbo.users AS ua ON ua.id = x.assignee_id;

  INSERT INTO dbo.projects (group_id, id, name, state_id, description, assignee_id, priority, start_date, target_date, position, created_by, created_at, updated_at)
  SELECT @group_id, x.id, x.name, x.state_id, ISNULL(x.description, N''), ua.id, x.priority,
         TRY_CONVERT(DATE, x.start_date, 23), TRY_CONVERT(DATE, x.target_date, 23), ISNULL(o.position, 0),
         uc.id, ISNULL(x.created_at, @now), ISNULL(x.updated_at, @now)
  FROM #p AS x
  LEFT JOIN #ord AS o ON o.id = x.id
  LEFT JOIN dbo.users AS ua ON ua.id = x.assignee_id
  LEFT JOIN dbo.users AS uc ON uc.id = x.created_by
  WHERE NOT EXISTS (SELECT 1 FROM dbo.projects AS p WHERE p.group_id = @group_id AND p.id = x.id);

  UPDATE p SET position = o.position
  FROM dbo.projects AS p JOIN #ord AS o ON p.group_id = @group_id AND p.id = o.id
  WHERE p.position <> o.position;

  -- Los que ya no están: borrado lógico, con quién y cuándo.
  UPDATE p SET deleted_at = @now, deleted_by = @actor_id
  FROM dbo.projects AS p
  WHERE p.group_id = @group_id AND p.deleted_at IS NULL AND NOT EXISTS (SELECT 1 FROM #ord AS o WHERE o.id = p.id);

  DELETE x FROM dbo.project_labels AS x JOIN #p AS p ON x.group_id = @group_id AND x.project_id = p.id;
  INSERT INTO dbo.project_labels (group_id, project_id, label_id, position)
  SELECT @group_id, p.id, l.value, MIN(CAST(l.[key] AS INT))
  FROM #p AS p CROSS APPLY OPENJSON(p.label_ids) AS l
  WHERE EXISTS (SELECT 1 FROM #lb AS b WHERE b.id = l.value)
  GROUP BY p.id, l.value;

  DELETE x FROM dbo.project_members AS x JOIN #p AS p ON x.group_id = @group_id AND x.project_id = p.id;
  INSERT INTO dbo.project_members (group_id, project_id, user_id, position)
  SELECT @group_id, p.id, m.value, MIN(CAST(m.[key] AS INT))
  FROM #p AS p CROSS APPLY OPENJSON(p.member_ids) AS m
  WHERE EXISTS (SELECT 1 FROM dbo.users AS u WHERE u.id = m.value)
  GROUP BY p.id, m.value;

  DELETE x FROM dbo.project_images AS x JOIN #p AS p ON x.group_id = @group_id AND x.project_id = p.id;
  INSERT INTO dbo.project_images (group_id, project_id, image_id, position)
  SELECT @group_id, p.id, m.value, MIN(CAST(m.[key] AS INT))
  FROM #p AS p CROSS APPLY OPENJSON(p.image_ids) AS m
  WHERE EXISTS (SELECT 1 FROM dbo.images AS i WHERE i.group_id = @group_id AND i.id = m.value)
  GROUP BY p.id, m.value;

  -- ── 5. Actividades de los proyectos cambiados ─────────────────────────────────────────────
  DELETE ai FROM dbo.activity_images AS ai
  JOIN dbo.activities AS a ON a.group_id = ai.group_id AND a.id = ai.activity_id
  JOIN #p AS p ON a.group_id = @group_id AND a.project_id = p.id;
  DELETE a FROM dbo.activities AS a
  JOIN #p AS p ON a.group_id = @group_id AND a.project_id = p.id
  WHERE NOT EXISTS (SELECT 1 FROM #a AS x WHERE x.id = a.id);
  UPDATE a SET title = ISNULL(x.title, N''), done = CASE WHEN x.done = 1 THEN 1 ELSE 0 END, due_date = TRY_CONVERT(DATE, x.due_date, 23),
               notes = ISNULL(x.notes, N''), assignee_id = u.id, position = x.position
  FROM dbo.activities AS a
  JOIN #a AS x ON a.group_id = @group_id AND a.id = x.id
  LEFT JOIN dbo.users AS u ON u.id = x.assignee_id;
  INSERT INTO dbo.activities (group_id, id, project_id, title, done, due_date, notes, assignee_id, created_at, position)
  SELECT @group_id, x.id, x.project_id, ISNULL(x.title, N''), CASE WHEN x.done = 1 THEN 1 ELSE 0 END, TRY_CONVERT(DATE, x.due_date, 23),
         ISNULL(x.notes, N''), u.id, ISNULL(x.created_at, @now), x.position
  FROM #a AS x LEFT JOIN dbo.users AS u ON u.id = x.assignee_id
  WHERE NOT EXISTS (SELECT 1 FROM dbo.activities AS a WHERE a.group_id = @group_id AND a.id = x.id);
  INSERT INTO dbo.activity_images (group_id, activity_id, image_id, position)
  SELECT @group_id, x.id, m.value, MIN(CAST(m.[key] AS INT))
  FROM #a AS x CROSS APPLY OPENJSON(x.image_ids) AS m
  WHERE EXISTS (SELECT 1 FROM dbo.images AS i WHERE i.group_id = @group_id AND i.id = m.value)
  GROUP BY x.id, m.value;

  -- ── 6. Issues (borrado lógico) ───────────────────────────────────────────────────────────
  DELETE x FROM dbo.issue_labels AS x JOIN #i AS i ON x.group_id = @group_id AND x.issue_id = i.id;
  DELETE x FROM dbo.issue_images AS x JOIN #i AS i ON x.group_id = @group_id AND x.issue_id = i.id;
  UPDATE t SET project_id = x.project_id, title = ISNULL(x.title, N''), description = ISNULL(x.description, N''), status = x.status,
               priority = x.priority, assignee_id = u.id, external_id = x.external_id, position = x.position, deleted_at = NULL, deleted_by = NULL
  FROM dbo.issues AS t
  JOIN #i AS x ON t.group_id = @group_id AND t.id = x.id
  LEFT JOIN dbo.users AS u ON u.id = x.assignee_id;
  INSERT INTO dbo.issues (group_id, id, project_id, number, title, description, status, priority, assignee_id, external_id, created_by, created_at, position)
  SELECT @group_id, x.id, x.project_id, x.number, ISNULL(x.title, N''), ISNULL(x.description, N''), x.status, x.priority,
         ua.id, x.external_id, uc.id, ISNULL(x.created_at, @now), x.position
  FROM #i AS x
  LEFT JOIN dbo.users AS ua ON ua.id = x.assignee_id
  LEFT JOIN dbo.users AS uc ON uc.id = x.created_by
  WHERE NOT EXISTS (SELECT 1 FROM dbo.issues AS t WHERE t.group_id = @group_id AND t.id = x.id);
  UPDATE t SET deleted_at = @now, deleted_by = @actor_id
  FROM dbo.issues AS t
  JOIN #p AS p ON t.group_id = @group_id AND t.project_id = p.id
  WHERE t.deleted_at IS NULL AND NOT EXISTS (SELECT 1 FROM #i AS x WHERE x.id = t.id);
  INSERT INTO dbo.issue_labels (group_id, issue_id, label_id, position)
  SELECT @group_id, x.id, l.value, MIN(CAST(l.[key] AS INT))
  FROM #i AS x CROSS APPLY OPENJSON(x.label_ids) AS l
  WHERE EXISTS (SELECT 1 FROM #lb AS b WHERE b.id = l.value)
  GROUP BY x.id, l.value;
  INSERT INTO dbo.issue_images (group_id, issue_id, image_id, position)
  SELECT @group_id, x.id, m.value, MIN(CAST(m.[key] AS INT))
  FROM #i AS x CROSS APPLY OPENJSON(x.image_ids) AS m
  WHERE EXISTS (SELECT 1 FROM dbo.images AS i WHERE i.group_id = @group_id AND i.id = m.value)
  GROUP BY x.id, m.value;

  -- ── 7. Secciones personalizadas ──────────────────────────────────────────────────────────
  DELETE si FROM dbo.section_images AS si
  JOIN dbo.sections AS s ON s.group_id = si.group_id AND s.id = si.section_id
  JOIN #p AS p ON s.group_id = @group_id AND s.project_id = p.id;
  DELETE s FROM dbo.sections AS s
  JOIN #p AS p ON s.group_id = @group_id AND s.project_id = p.id
  WHERE NOT EXISTS (SELECT 1 FROM #s AS x WHERE x.id = s.id);
  UPDATE s SET label = ISNULL(x.label, N''), color = ISNULL(x.color, N'#8b8b93'), content = ISNULL(x.content, N''), position = x.position
  FROM dbo.sections AS s JOIN #s AS x ON s.group_id = @group_id AND s.id = x.id;
  INSERT INTO dbo.sections (group_id, id, project_id, label, color, content, position)
  SELECT @group_id, x.id, x.project_id, ISNULL(x.label, N''), ISNULL(x.color, N'#8b8b93'), ISNULL(x.content, N''), x.position
  FROM #s AS x WHERE NOT EXISTS (SELECT 1 FROM dbo.sections AS s WHERE s.group_id = @group_id AND s.id = x.id);
  INSERT INTO dbo.section_images (group_id, section_id, image_id, position)
  SELECT @group_id, x.id, m.value, MIN(CAST(m.[key] AS INT))
  FROM #s AS x CROSS APPLY OPENJSON(x.image_ids) AS m
  WHERE EXISTS (SELECT 1 FROM dbo.images AS i WHERE i.group_id = @group_id AND i.id = m.value)
  GROUP BY x.id, m.value;

  -- ── 8. Comentarios, menciones y reacciones ───────────────────────────────────────────────
  DELETE m FROM dbo.comment_mentions AS m
  JOIN dbo.comments AS c ON c.group_id = m.group_id AND c.id = m.comment_id
  JOIN #p AS p ON c.group_id = @group_id AND c.project_id = p.id;
  DELETE r FROM dbo.comment_reactions AS r
  JOIN dbo.comments AS c ON c.group_id = r.group_id AND c.id = r.comment_id
  JOIN #p AS p ON c.group_id = @group_id AND c.project_id = p.id;
  DELETE c FROM dbo.comments AS c
  JOIN #p AS p ON c.group_id = @group_id AND c.project_id = p.id
  WHERE NOT EXISTS (SELECT 1 FROM #c AS x WHERE x.id = c.id);
  UPDATE c SET issue_id = i.id, body = ISNULL(x.body, N''), position = x.position
  FROM dbo.comments AS c
  JOIN #c AS x ON c.group_id = @group_id AND c.id = x.id
  LEFT JOIN dbo.issues AS i ON i.group_id = @group_id AND i.id = x.issue_id;
  INSERT INTO dbo.comments (group_id, id, project_id, issue_id, author_id, author_name, body, created_at, position)
  SELECT @group_id, x.id, x.project_id, i.id, u.id, ISNULL(x.author_name, N''), ISNULL(x.body, N''), ISNULL(x.created_at, @now), x.position
  FROM #c AS x
  LEFT JOIN dbo.issues AS i ON i.group_id = @group_id AND i.id = x.issue_id
  LEFT JOIN dbo.users AS u ON u.id = x.author_id
  WHERE NOT EXISTS (SELECT 1 FROM dbo.comments AS c WHERE c.group_id = @group_id AND c.id = x.id);
  INSERT INTO dbo.comment_mentions (group_id, comment_id, user_id, position)
  SELECT @group_id, x.id, m.value, MIN(CAST(m.[key] AS INT))
  FROM #c AS x CROSS APPLY OPENJSON(x.mentions) AS m
  WHERE EXISTS (SELECT 1 FROM dbo.users AS u WHERE u.id = m.value)
  GROUP BY x.id, m.value;
  INSERT INTO dbo.comment_reactions (group_id, comment_id, emoji, user_id, position)
  SELECT @group_id, x.id, LEFT(e.[key], 32) COLLATE Latin1_General_100_BIN2, r.value, MIN(e.n * 10000 + CAST(r.[key] AS INT))
  FROM #c AS x
  CROSS APPLY (SELECT [key], value, ROW_NUMBER() OVER (ORDER BY (SELECT NULL)) AS n FROM OPENJSON(x.reactions)) AS e
  CROSS APPLY OPENJSON(e.value) AS r
  WHERE EXISTS (SELECT 1 FROM dbo.users AS u WHERE u.id = r.value)
  GROUP BY x.id, LEFT(e.[key], 32) COLLATE Latin1_General_100_BIN2, r.value;

  -- ── 9. Bajas de etiquetas y estados ───────────────────────────────────────────────────────
  DELETE x FROM dbo.project_labels AS x WHERE x.group_id = @group_id AND NOT EXISTS (SELECT 1 FROM #lb AS b WHERE b.id = x.label_id);
  DELETE x FROM dbo.issue_labels AS x WHERE x.group_id = @group_id AND NOT EXISTS (SELECT 1 FROM #lb AS b WHERE b.id = x.label_id);
  DELETE l FROM dbo.labels AS l WHERE l.group_id = @group_id AND NOT EXISTS (SELECT 1 FROM #lb AS b WHERE b.id = l.id);
  -- Los proyectos eliminados que estaban en un estado que ya no existe se quedan sin estado.
  UPDATE p SET state_id = NULL
  FROM dbo.projects AS p
  WHERE p.group_id = @group_id AND p.deleted_at IS NOT NULL AND p.state_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM #st AS s WHERE s.id = p.state_id);
  DELETE s FROM dbo.workflow_states AS s WHERE s.group_id = @group_id AND NOT EXISTS (SELECT 1 FROM #st AS x WHERE x.id = s.id);

  -- ── 10. Historial (solo se añaden entradas) y contador de issues ──────────────────────────
  INSERT INTO dbo.history (group_id, id, position, at, project_id, project_name, actor_id, actor_name, action, detail)
  SELECT @group_id, x.id, x.position, ISNULL(x.at, @now), p.id, x.project_name, u.id, x.actor_name, ISNULL(x.action, N''), ISNULL(x.detail, N'')
  FROM #h AS x
  LEFT JOIN dbo.projects AS p ON p.group_id = @group_id AND p.id = x.project_id
  LEFT JOIN dbo.users AS u ON u.id = x.actor_id
  WHERE NOT EXISTS (SELECT 1 FROM dbo.history AS h WHERE h.group_id = @group_id AND h.id = x.id);

  UPDATE dbo.groups_
  SET issue_counter = CASE WHEN ISNULL(TRY_CAST(JSON_VALUE(@data, '$.issueCounter') AS INT), 0) > issue_counter
                           THEN TRY_CAST(JSON_VALUE(@data, '$.issueCounter') AS INT) ELSE issue_counter END
  WHERE id = @group_id;

  COMMIT;
GO

/*
  Lee el espacio de trabajo vivo de un grupo. Devuelve varios conjuntos de resultados, en este
  orden (la aplicación los vuelve a montar): 0 grupo · 1 estados · 2 etiquetas · 3 plantillas ·
  4 etiquetas de plantillas · 5 proyectos · 6 etiquetas de proyectos · 7 imágenes de proyectos ·
  8 actividades · 9 imágenes de actividades · 10 issues · 11 etiquetas de issues ·
  12 imágenes de issues · 13 secciones · 14 imágenes de secciones · 15 comentarios ·
  16 menciones · 17 reacciones · 18 historial · 19 miembros de proyectos.
*/
CREATE OR ALTER PROCEDURE dbo.usp_workspace_get @group_id NVARCHAR(100)
AS
  SET NOCOUNT ON;
  SELECT issue_counter FROM dbo.groups_ WHERE id = @group_id;
  SELECT id, name, color FROM dbo.workflow_states WHERE group_id = @group_id ORDER BY position;
  SELECT id, name, color FROM dbo.labels WHERE group_id = @group_id ORDER BY position;
  SELECT id, kind, name, summary, title, description, priority, activities, issues, sections
  FROM dbo.templates WHERE group_id = @group_id ORDER BY position;
  SELECT template_id, label_id FROM dbo.template_labels WHERE group_id = @group_id ORDER BY template_id, position;

  SELECT id, name, state_id, description, assignee_id, priority,
         CONVERT(NVARCHAR(10), start_date, 23) AS start_date, CONVERT(NVARCHAR(10), target_date, 23) AS target_date,
         created_by, created_at, updated_at
  FROM dbo.projects WHERE group_id = @group_id AND deleted_at IS NULL ORDER BY position;
  SELECT x.project_id, x.label_id FROM dbo.project_labels AS x
  JOIN dbo.projects AS p ON p.group_id = x.group_id AND p.id = x.project_id AND p.deleted_at IS NULL
  WHERE x.group_id = @group_id ORDER BY x.project_id, x.position;
  SELECT x.project_id, x.image_id FROM dbo.project_images AS x
  JOIN dbo.projects AS p ON p.group_id = x.group_id AND p.id = x.project_id AND p.deleted_at IS NULL
  WHERE x.group_id = @group_id ORDER BY x.project_id, x.position;

  SELECT a.project_id, a.id, a.title, a.done, CONVERT(NVARCHAR(10), a.due_date, 23) AS due_date, a.notes, a.assignee_id, a.created_at
  FROM dbo.activities AS a
  JOIN dbo.projects AS p ON p.group_id = a.group_id AND p.id = a.project_id AND p.deleted_at IS NULL
  WHERE a.group_id = @group_id ORDER BY a.project_id, a.position;
  SELECT x.activity_id, x.image_id FROM dbo.activity_images AS x WHERE x.group_id = @group_id ORDER BY x.activity_id, x.position;

  SELECT i.project_id, i.id, i.number, i.title, i.description, i.status, i.priority, i.assignee_id, i.external_id, i.created_by, i.created_at
  FROM dbo.issues AS i
  JOIN dbo.projects AS p ON p.group_id = i.group_id AND p.id = i.project_id AND p.deleted_at IS NULL
  WHERE i.group_id = @group_id AND i.deleted_at IS NULL ORDER BY i.project_id, i.position;
  SELECT x.issue_id, x.label_id FROM dbo.issue_labels AS x WHERE x.group_id = @group_id ORDER BY x.issue_id, x.position;
  SELECT x.issue_id, x.image_id FROM dbo.issue_images AS x WHERE x.group_id = @group_id ORDER BY x.issue_id, x.position;

  SELECT s.project_id, s.id, s.label, s.color, s.content
  FROM dbo.sections AS s
  JOIN dbo.projects AS p ON p.group_id = s.group_id AND p.id = s.project_id AND p.deleted_at IS NULL
  WHERE s.group_id = @group_id ORDER BY s.project_id, s.position;
  SELECT x.section_id, x.image_id FROM dbo.section_images AS x WHERE x.group_id = @group_id ORDER BY x.section_id, x.position;

  SELECT c.project_id, c.id, c.issue_id, c.author_id, c.author_name, c.body, c.created_at
  FROM dbo.comments AS c
  JOIN dbo.projects AS p ON p.group_id = c.group_id AND p.id = c.project_id AND p.deleted_at IS NULL
  WHERE c.group_id = @group_id ORDER BY c.project_id, c.position;
  SELECT x.comment_id, x.user_id FROM dbo.comment_mentions AS x WHERE x.group_id = @group_id ORDER BY x.comment_id, x.position;
  SELECT x.comment_id, x.emoji, x.user_id FROM dbo.comment_reactions AS x WHERE x.group_id = @group_id ORDER BY x.comment_id, x.position;

  SELECT id, at, project_id, project_name, actor_id, actor_name, action, detail
  FROM dbo.history WHERE group_id = @group_id ORDER BY position;

  SELECT x.project_id, x.user_id FROM dbo.project_members AS x
  JOIN dbo.projects AS p ON p.group_id = x.group_id AND p.id = x.project_id AND p.deleted_at IS NULL
  WHERE x.group_id = @group_id ORDER BY x.project_id, x.position;
GO

-- Proyectos eliminados de un grupo: quién lo creó, quién lo eliminó y cuándo.
CREATE OR ALTER PROCEDURE dbo.usp_project_deleted_list @group_id NVARCHAR(100)
AS
  SET NOCOUNT ON;
  SELECT id, name, created_by, created_by_name, created_at, deleted_at, deleted_by, deleted_by_name, issue_count
  FROM dbo.vw_projects
  WHERE group_id = @group_id AND deleted_at IS NOT NULL
  ORDER BY deleted_at DESC;
GO
