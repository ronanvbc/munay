/*
  V005 · Modelo relacional.

  Hasta V004 todo el contenido de un grupo (estados, etiquetas, plantillas, proyectos, issues,
  actividades, secciones, comentarios e historial) vivía en un único JSON en groups_.workspace,
  sin claves foráneas: la base no podía garantizar ni seguir nada. Este script:

    1. Crea una tabla por entidad, con clave (group_id, id) y claves foráneas compuestas: un hijo
       siempre pertenece al mismo grupo que su padre (una issue no puede llevar la etiqueta de otro
       grupo, ni un proyecto una imagen ajena).
    2. Añade claves foráneas a las tablas que ya existían (pertenencias, sesiones, imágenes,
       adjuntos, notificaciones y auditoría).
    3. Convierte el JSON de cada grupo a las tablas nuevas y elimina la columna workspace.

  Borrado lógico: proyectos e issues no se borran físicamente; quedan con deleted_at/deleted_by.
  Así el historial siempre apunta a filas reales y se sabe quién eliminó qué y cuándo.

  Instantes en milisegundos desde 1970 (BIGINT), igual que el resto del esquema.
*/

-- ── 0. Grupos: contador de issues y workspace opcional mientras se convierte ─────────────────
IF COL_LENGTH(N'dbo.groups_', N'issue_counter') IS NULL
  ALTER TABLE dbo.groups_ ADD issue_counter INT NOT NULL CONSTRAINT df_groups_issue_counter DEFAULT 0;
GO
ALTER TABLE dbo.groups_ ALTER COLUMN workspace NVARCHAR(MAX) NULL;
GO

-- ── 1. Tablas del espacio de trabajo ───────────────────────────────────────────────────────
CREATE TABLE dbo.workflow_states (
  group_id NVARCHAR(100) NOT NULL,
  id       NVARCHAR(100) NOT NULL,
  name     NVARCHAR(200) NOT NULL,
  color    NVARCHAR(20)  NOT NULL,
  position INT           NOT NULL,
  CONSTRAINT pk_workflow_states PRIMARY KEY (group_id, id),
  CONSTRAINT fk_workflow_states_group FOREIGN KEY (group_id) REFERENCES dbo.groups_ (id)
);

CREATE TABLE dbo.labels (
  group_id NVARCHAR(100) NOT NULL,
  id       NVARCHAR(100) NOT NULL,
  name     NVARCHAR(200) NOT NULL,
  color    NVARCHAR(20)  NOT NULL,
  position INT           NOT NULL,
  CONSTRAINT pk_labels PRIMARY KEY (group_id, id),
  CONSTRAINT fk_labels_group FOREIGN KEY (group_id) REFERENCES dbo.groups_ (id)
);

-- Las plantillas son definiciones (texto a copiar), no trabajo que se siga: sus listas internas
-- se guardan como JSON validado. Las etiquetas sí se relacionan, porque apuntan a filas reales.
CREATE TABLE dbo.templates (
  group_id    NVARCHAR(100) NOT NULL,
  id          NVARCHAR(100) NOT NULL,
  kind        NVARCHAR(10)  NOT NULL CONSTRAINT ck_templates_kind CHECK (kind IN (N'issue', N'project')),
  name        NVARCHAR(200) NOT NULL,
  summary     NVARCHAR(MAX) NOT NULL,
  title       NVARCHAR(500) NOT NULL,
  description NVARCHAR(MAX) NOT NULL,
  priority    NVARCHAR(10)  NOT NULL CONSTRAINT ck_templates_priority CHECK (priority IN (N'ninguna', N'baja', N'media', N'alta', N'urgente')),
  activities  NVARCHAR(MAX) NOT NULL CONSTRAINT ck_templates_activities CHECK (ISJSON(activities) = 1),
  issues      NVARCHAR(MAX) NOT NULL CONSTRAINT ck_templates_issues CHECK (ISJSON(issues) = 1),
  sections    NVARCHAR(MAX) NOT NULL CONSTRAINT ck_templates_sections CHECK (ISJSON(sections) = 1),
  position    INT           NOT NULL,
  CONSTRAINT pk_templates PRIMARY KEY (group_id, id),
  CONSTRAINT fk_templates_group FOREIGN KEY (group_id) REFERENCES dbo.groups_ (id)
);

CREATE TABLE dbo.template_labels (
  group_id    NVARCHAR(100) NOT NULL,
  template_id NVARCHAR(100) NOT NULL,
  label_id    NVARCHAR(100) NOT NULL,
  position    INT           NOT NULL,
  CONSTRAINT pk_template_labels PRIMARY KEY (group_id, template_id, label_id),
  CONSTRAINT fk_template_labels_template FOREIGN KEY (group_id, template_id) REFERENCES dbo.templates (group_id, id),
  CONSTRAINT fk_template_labels_label FOREIGN KEY (group_id, label_id) REFERENCES dbo.labels (group_id, id)
);

CREATE TABLE dbo.projects (
  group_id    NVARCHAR(100) NOT NULL,
  id          NVARCHAR(100) NOT NULL,
  name        NVARCHAR(500) NOT NULL,
  state_id    NVARCHAR(100) NULL,
  description NVARCHAR(MAX) NOT NULL,
  assignee_id NVARCHAR(100) NULL,
  priority    NVARCHAR(10)  NOT NULL CONSTRAINT ck_projects_priority CHECK (priority IN (N'ninguna', N'baja', N'media', N'alta', N'urgente')),
  position    INT           NOT NULL,
  created_by  NVARCHAR(100) NULL,
  created_at  BIGINT        NOT NULL,
  updated_at  BIGINT        NOT NULL,
  deleted_at  BIGINT        NULL,
  deleted_by  NVARCHAR(100) NULL,
  CONSTRAINT pk_projects PRIMARY KEY (group_id, id),
  CONSTRAINT fk_projects_group FOREIGN KEY (group_id) REFERENCES dbo.groups_ (id),
  CONSTRAINT fk_projects_state FOREIGN KEY (group_id, state_id) REFERENCES dbo.workflow_states (group_id, id),
  CONSTRAINT fk_projects_assignee FOREIGN KEY (assignee_id) REFERENCES dbo.users (id),
  CONSTRAINT fk_projects_created_by FOREIGN KEY (created_by) REFERENCES dbo.users (id),
  CONSTRAINT fk_projects_deleted_by FOREIGN KEY (deleted_by) REFERENCES dbo.users (id),
  -- Un proyecto vivo siempre está en un estado; uno eliminado puede haber perdido el suyo.
  CONSTRAINT ck_projects_state CHECK (state_id IS NOT NULL OR deleted_at IS NOT NULL)
);
CREATE INDEX ix_projects_live ON dbo.projects (group_id, deleted_at, position);
CREATE INDEX ix_projects_assignee ON dbo.projects (assignee_id) WHERE assignee_id IS NOT NULL;

CREATE TABLE dbo.project_labels (
  group_id   NVARCHAR(100) NOT NULL,
  project_id NVARCHAR(100) NOT NULL,
  label_id   NVARCHAR(100) NOT NULL,
  position   INT           NOT NULL,
  CONSTRAINT pk_project_labels PRIMARY KEY (group_id, project_id, label_id),
  CONSTRAINT fk_project_labels_project FOREIGN KEY (group_id, project_id) REFERENCES dbo.projects (group_id, id),
  CONSTRAINT fk_project_labels_label FOREIGN KEY (group_id, label_id) REFERENCES dbo.labels (group_id, id)
);
GO

-- Imágenes y adjuntos: la pareja (grupo, id) es única para que las tablas de enlace exijan que la
-- imagen sea del mismo grupo que lo que la usa.
IF NOT EXISTS (SELECT 1 FROM sys.key_constraints WHERE name = N'uq_images_group_id')
  ALTER TABLE dbo.images ADD CONSTRAINT uq_images_group_id UNIQUE (group_id, id);
IF NOT EXISTS (SELECT 1 FROM sys.key_constraints WHERE name = N'uq_attachments_group_id')
  ALTER TABLE dbo.attachments ADD CONSTRAINT uq_attachments_group_id UNIQUE (group_id, id);
GO

CREATE TABLE dbo.project_images (
  group_id   NVARCHAR(100) NOT NULL,
  project_id NVARCHAR(100) NOT NULL,
  image_id   NVARCHAR(100) NOT NULL,
  position   INT           NOT NULL,
  CONSTRAINT pk_project_images PRIMARY KEY (group_id, project_id, image_id),
  CONSTRAINT fk_project_images_project FOREIGN KEY (group_id, project_id) REFERENCES dbo.projects (group_id, id),
  CONSTRAINT fk_project_images_image FOREIGN KEY (group_id, image_id) REFERENCES dbo.images (group_id, id)
);

CREATE TABLE dbo.activities (
  group_id    NVARCHAR(100) NOT NULL,
  id          NVARCHAR(100) NOT NULL,
  project_id  NVARCHAR(100) NOT NULL,
  title       NVARCHAR(500) NOT NULL,
  done        INT           NOT NULL CONSTRAINT ck_activities_done CHECK (done IN (0, 1)),
  due_date    DATE          NULL,
  notes       NVARCHAR(MAX) NOT NULL,
  assignee_id NVARCHAR(100) NULL,
  created_at  BIGINT        NOT NULL,
  position    INT           NOT NULL,
  CONSTRAINT pk_activities PRIMARY KEY (group_id, id),
  CONSTRAINT fk_activities_project FOREIGN KEY (group_id, project_id) REFERENCES dbo.projects (group_id, id),
  CONSTRAINT fk_activities_assignee FOREIGN KEY (assignee_id) REFERENCES dbo.users (id)
);
CREATE INDEX ix_activities_project ON dbo.activities (group_id, project_id, position);

CREATE TABLE dbo.activity_images (
  group_id    NVARCHAR(100) NOT NULL,
  activity_id NVARCHAR(100) NOT NULL,
  image_id    NVARCHAR(100) NOT NULL,
  position    INT           NOT NULL,
  CONSTRAINT pk_activity_images PRIMARY KEY (group_id, activity_id, image_id),
  CONSTRAINT fk_activity_images_activity FOREIGN KEY (group_id, activity_id) REFERENCES dbo.activities (group_id, id),
  CONSTRAINT fk_activity_images_image FOREIGN KEY (group_id, image_id) REFERENCES dbo.images (group_id, id)
);

CREATE TABLE dbo.issues (
  group_id    NVARCHAR(100) NOT NULL,
  id          NVARCHAR(100) NOT NULL,
  project_id  NVARCHAR(100) NOT NULL,
  number      INT           NOT NULL,
  title       NVARCHAR(500) NOT NULL,
  description NVARCHAR(MAX) NOT NULL,
  status      NVARCHAR(20)  NOT NULL CONSTRAINT ck_issues_status CHECK (status IN (N'abierto', N'en_progreso', N'cerrado')),
  priority    NVARCHAR(10)  NOT NULL CONSTRAINT ck_issues_priority CHECK (priority IN (N'ninguna', N'baja', N'media', N'alta', N'urgente')),
  assignee_id NVARCHAR(100) NULL,
  external_id NVARCHAR(100) NULL,
  created_by  NVARCHAR(100) NULL,
  created_at  BIGINT        NOT NULL,
  deleted_at  BIGINT        NULL,
  deleted_by  NVARCHAR(100) NULL,
  position    INT           NOT NULL,
  CONSTRAINT pk_issues PRIMARY KEY (group_id, id),
  -- GEN-12 identifica una sola issue para siempre, aunque se elimine.
  CONSTRAINT uq_issues_number UNIQUE (group_id, number),
  CONSTRAINT fk_issues_project FOREIGN KEY (group_id, project_id) REFERENCES dbo.projects (group_id, id),
  CONSTRAINT fk_issues_assignee FOREIGN KEY (assignee_id) REFERENCES dbo.users (id),
  CONSTRAINT fk_issues_created_by FOREIGN KEY (created_by) REFERENCES dbo.users (id),
  CONSTRAINT fk_issues_deleted_by FOREIGN KEY (deleted_by) REFERENCES dbo.users (id)
);
CREATE INDEX ix_issues_project ON dbo.issues (group_id, project_id, deleted_at, position);
CREATE INDEX ix_issues_assignee ON dbo.issues (assignee_id) WHERE assignee_id IS NOT NULL;

CREATE TABLE dbo.issue_labels (
  group_id NVARCHAR(100) NOT NULL,
  issue_id NVARCHAR(100) NOT NULL,
  label_id NVARCHAR(100) NOT NULL,
  position INT           NOT NULL,
  CONSTRAINT pk_issue_labels PRIMARY KEY (group_id, issue_id, label_id),
  CONSTRAINT fk_issue_labels_issue FOREIGN KEY (group_id, issue_id) REFERENCES dbo.issues (group_id, id),
  CONSTRAINT fk_issue_labels_label FOREIGN KEY (group_id, label_id) REFERENCES dbo.labels (group_id, id)
);
CREATE INDEX ix_issue_labels_label ON dbo.issue_labels (group_id, label_id);

CREATE TABLE dbo.issue_images (
  group_id NVARCHAR(100) NOT NULL,
  issue_id NVARCHAR(100) NOT NULL,
  image_id NVARCHAR(100) NOT NULL,
  position INT           NOT NULL,
  CONSTRAINT pk_issue_images PRIMARY KEY (group_id, issue_id, image_id),
  CONSTRAINT fk_issue_images_issue FOREIGN KEY (group_id, issue_id) REFERENCES dbo.issues (group_id, id),
  CONSTRAINT fk_issue_images_image FOREIGN KEY (group_id, image_id) REFERENCES dbo.images (group_id, id)
);

CREATE TABLE dbo.sections (
  group_id   NVARCHAR(100) NOT NULL,
  id         NVARCHAR(100) NOT NULL,
  project_id NVARCHAR(100) NOT NULL,
  label      NVARCHAR(200) NOT NULL,
  color      NVARCHAR(20)  NOT NULL,
  content    NVARCHAR(MAX) NOT NULL,
  position   INT           NOT NULL,
  CONSTRAINT pk_sections PRIMARY KEY (group_id, id),
  CONSTRAINT fk_sections_project FOREIGN KEY (group_id, project_id) REFERENCES dbo.projects (group_id, id)
);

CREATE TABLE dbo.section_images (
  group_id   NVARCHAR(100) NOT NULL,
  section_id NVARCHAR(100) NOT NULL,
  image_id   NVARCHAR(100) NOT NULL,
  position   INT           NOT NULL,
  CONSTRAINT pk_section_images PRIMARY KEY (group_id, section_id, image_id),
  CONSTRAINT fk_section_images_section FOREIGN KEY (group_id, section_id) REFERENCES dbo.sections (group_id, id),
  CONSTRAINT fk_section_images_image FOREIGN KEY (group_id, image_id) REFERENCES dbo.images (group_id, id)
);

CREATE TABLE dbo.comments (
  group_id    NVARCHAR(100) NOT NULL,
  id          NVARCHAR(100) NOT NULL,
  project_id  NVARCHAR(100) NOT NULL,
  issue_id    NVARCHAR(100) NULL,
  author_id   NVARCHAR(100) NULL,
  -- Nombre al escribirlo: el comentario sigue legible aunque la cuenta cambie de nombre.
  author_name NVARCHAR(200) NOT NULL,
  body        NVARCHAR(MAX) NOT NULL,
  created_at  BIGINT        NOT NULL,
  position    INT           NOT NULL,
  CONSTRAINT pk_comments PRIMARY KEY (group_id, id),
  CONSTRAINT fk_comments_project FOREIGN KEY (group_id, project_id) REFERENCES dbo.projects (group_id, id),
  CONSTRAINT fk_comments_issue FOREIGN KEY (group_id, issue_id) REFERENCES dbo.issues (group_id, id),
  CONSTRAINT fk_comments_author FOREIGN KEY (author_id) REFERENCES dbo.users (id)
);
CREATE INDEX ix_comments_project ON dbo.comments (group_id, project_id, position);

CREATE TABLE dbo.comment_mentions (
  group_id   NVARCHAR(100) NOT NULL,
  comment_id NVARCHAR(100) NOT NULL,
  user_id    NVARCHAR(100) NOT NULL,
  position   INT           NOT NULL,
  CONSTRAINT pk_comment_mentions PRIMARY KEY (group_id, comment_id, user_id),
  CONSTRAINT fk_comment_mentions_comment FOREIGN KEY (group_id, comment_id) REFERENCES dbo.comments (group_id, id),
  CONSTRAINT fk_comment_mentions_user FOREIGN KEY (user_id) REFERENCES dbo.users (id)
);

CREATE TABLE dbo.comment_reactions (
  group_id   NVARCHAR(100) NOT NULL,
  comment_id NVARCHAR(100) NOT NULL,
  -- Binaria: con la intercalación por defecto, SQL Server considera iguales emojis distintos (👍 = 🎉).
  emoji      NVARCHAR(32)  COLLATE Latin1_General_100_BIN2 NOT NULL,
  user_id    NVARCHAR(100) NOT NULL,
  position   INT           NOT NULL,
  CONSTRAINT pk_comment_reactions PRIMARY KEY (group_id, comment_id, emoji, user_id),
  CONSTRAINT fk_comment_reactions_comment FOREIGN KEY (group_id, comment_id) REFERENCES dbo.comments (group_id, id),
  CONSTRAINT fk_comment_reactions_user FOREIGN KEY (user_id) REFERENCES dbo.users (id)
);

-- Historial: registro inmutable de lo que pasó en el grupo (solo se añaden filas).
CREATE TABLE dbo.history (
  group_id     NVARCHAR(100) NOT NULL,
  id           NVARCHAR(100) NOT NULL,
  position     INT           NOT NULL,
  at           BIGINT        NOT NULL,
  project_id   NVARCHAR(100) NULL,
  project_name NVARCHAR(500) NULL,
  actor_id     NVARCHAR(100) NULL,
  actor_name   NVARCHAR(200) NULL,
  action       NVARCHAR(200) NOT NULL,
  detail       NVARCHAR(MAX) NOT NULL,
  CONSTRAINT pk_history PRIMARY KEY (group_id, id),
  CONSTRAINT fk_history_project FOREIGN KEY (group_id, project_id) REFERENCES dbo.projects (group_id, id),
  CONSTRAINT fk_history_actor FOREIGN KEY (actor_id) REFERENCES dbo.users (id)
);
CREATE INDEX ix_history_group ON dbo.history (group_id, position);
CREATE INDEX ix_history_project ON dbo.history (group_id, project_id) WHERE project_id IS NOT NULL;
GO

-- ── 2. Auditoría: quién (id), además del nombre que ya guardaba ──────────────────────────────
IF COL_LENGTH(N'dbo.audit', N'actor_id') IS NULL
  ALTER TABLE dbo.audit ADD actor_id NVARCHAR(100) NULL;
GO

-- ── 3. Conversión del JSON de cada grupo ───────────────────────────────────────────────────
-- Estados y etiquetas
INSERT INTO dbo.workflow_states (group_id, id, name, color, position)
SELECT g.id, s.id, ISNULL(s.name, N'Estado'), ISNULL(s.color, N'#8b8b93'), CAST(j.[key] AS INT)
FROM dbo.groups_ AS g
CROSS APPLY OPENJSON(g.workspace, '$.states') AS j
CROSS APPLY OPENJSON(j.value) WITH (id NVARCHAR(100) '$.id', name NVARCHAR(200) '$.name', color NVARCHAR(20) '$.color') AS s
WHERE ISJSON(g.workspace) = 1 AND s.id IS NOT NULL;

INSERT INTO dbo.labels (group_id, id, name, color, position)
SELECT g.id, l.id, ISNULL(l.name, N'Etiqueta'), ISNULL(l.color, N'#8b8b93'), CAST(j.[key] AS INT)
FROM dbo.groups_ AS g
CROSS APPLY OPENJSON(g.workspace, '$.labels') AS j
CROSS APPLY OPENJSON(j.value) WITH (id NVARCHAR(100) '$.id', name NVARCHAR(200) '$.name', color NVARCHAR(20) '$.color') AS l
WHERE ISJSON(g.workspace) = 1 AND l.id IS NOT NULL;

-- Plantillas
INSERT INTO dbo.templates (group_id, id, kind, name, summary, title, description, priority, activities, issues, sections, position)
SELECT g.id, t.id, CASE WHEN t.kind = N'project' THEN N'project' ELSE N'issue' END, ISNULL(t.name, N'Plantilla'), ISNULL(t.summary, N''),
       ISNULL(t.title, N''), ISNULL(t.description, N''),
       CASE WHEN t.priority IN (N'ninguna', N'baja', N'media', N'alta', N'urgente') THEN t.priority ELSE N'ninguna' END,
       ISNULL(t.activities, N'[]'), ISNULL(t.issues, N'[]'), ISNULL(t.sections, N'[]'), CAST(j.[key] AS INT)
FROM dbo.groups_ AS g
CROSS APPLY OPENJSON(g.workspace, '$.templates') AS j
CROSS APPLY OPENJSON(j.value) WITH (
  id NVARCHAR(100) '$.id', kind NVARCHAR(10) '$.kind', name NVARCHAR(200) '$.name', summary NVARCHAR(MAX) '$.summary',
  title NVARCHAR(500) '$.title', description NVARCHAR(MAX) '$.description', priority NVARCHAR(20) '$.priority',
  activities NVARCHAR(MAX) '$.activities' AS JSON, issues NVARCHAR(MAX) '$.issues' AS JSON, sections NVARCHAR(MAX) '$.sections' AS JSON
) AS t
WHERE ISJSON(g.workspace) = 1 AND t.id IS NOT NULL;

INSERT INTO dbo.template_labels (group_id, template_id, label_id, position)
SELECT g.id, t.id, l.value, MIN(CAST(l.[key] AS INT))
FROM dbo.groups_ AS g
CROSS APPLY OPENJSON(g.workspace, '$.templates') AS j
CROSS APPLY OPENJSON(j.value) WITH (id NVARCHAR(100) '$.id', label_ids NVARCHAR(MAX) '$.labelIds' AS JSON) AS t
CROSS APPLY OPENJSON(t.label_ids) AS l
WHERE ISJSON(g.workspace) = 1 AND EXISTS (SELECT 1 FROM dbo.labels AS x WHERE x.group_id = g.id AND x.id = l.value)
GROUP BY g.id, t.id, l.value;

-- Proyectos (en una tabla temporal: sus hijos se leen de aquí)
SELECT g.id AS group_id, CAST(j.[key] AS INT) AS position, p.*
INTO #p
FROM dbo.groups_ AS g
CROSS APPLY OPENJSON(g.workspace, '$.projects') AS j
CROSS APPLY OPENJSON(j.value) WITH (
  id NVARCHAR(100) '$.id', name NVARCHAR(500) '$.name', state_id NVARCHAR(100) '$.stateId', description NVARCHAR(MAX) '$.description',
  assignee_id NVARCHAR(100) '$.assigneeId', priority NVARCHAR(20) '$.priority', created_by NVARCHAR(100) '$.createdBy',
  created_at BIGINT '$.createdAt', updated_at BIGINT '$.updatedAt',
  label_ids NVARCHAR(MAX) '$.labelIds' AS JSON, image_ids NVARCHAR(MAX) '$.imageIds' AS JSON, activities NVARCHAR(MAX) '$.activities' AS JSON,
  issues NVARCHAR(MAX) '$.issues' AS JSON, sections NVARCHAR(MAX) '$.sections' AS JSON, comments NVARCHAR(MAX) '$.comments' AS JSON
) AS p
WHERE ISJSON(g.workspace) = 1 AND p.id IS NOT NULL;

-- Historial (lo necesitamos antes de los proyectos para saber quién creó cada uno)
SELECT g.id AS group_id, CAST(j.[key] AS INT) AS position, h.*
INTO #h
FROM dbo.groups_ AS g
CROSS APPLY OPENJSON(g.workspace, '$.history') AS j
CROSS APPLY OPENJSON(j.value) WITH (
  id NVARCHAR(100) '$.id', at BIGINT '$.at', project_id NVARCHAR(100) '$.projectId', project_name NVARCHAR(500) '$.projectName',
  actor_id NVARCHAR(100) '$.actorId', actor_name NVARCHAR(200) '$.actorName', action NVARCHAR(200) '$.action', detail NVARCHAR(MAX) '$.detail'
) AS h
WHERE ISJSON(g.workspace) = 1 AND h.id IS NOT NULL;

INSERT INTO dbo.projects (group_id, id, name, state_id, description, assignee_id, priority, position, created_by, created_at, updated_at)
SELECT p.group_id, p.id, ISNULL(p.name, N'(sin nombre)'),
       ISNULL(st.id, (SELECT TOP (1) s.id FROM dbo.workflow_states AS s WHERE s.group_id = p.group_id ORDER BY s.position)),
       ISNULL(p.description, N''), ua.id,
       CASE WHEN p.priority IN (N'ninguna', N'baja', N'media', N'alta', N'urgente') THEN p.priority ELSE N'ninguna' END,
       p.position,
       -- Creador: el que diga el proyecto o, si no, quien aparece creándolo en el historial.
       COALESCE(uc.id, (SELECT TOP (1) h.actor_id FROM #h AS h JOIN dbo.users AS u ON u.id = h.actor_id
                        WHERE h.group_id = p.group_id AND h.project_id = p.id AND h.action IN (N'Proyecto creado', N'Proyecto importado')
                        ORDER BY h.position)),
       ISNULL(p.created_at, 0), COALESCE(p.updated_at, p.created_at, 0)
FROM #p AS p
LEFT JOIN dbo.workflow_states AS st ON st.group_id = p.group_id AND st.id = p.state_id
LEFT JOIN dbo.users AS ua ON ua.id = p.assignee_id
LEFT JOIN dbo.users AS uc ON uc.id = p.created_by;

-- Proyectos que solo quedan en el historial (se eliminaron antes de existir el borrado lógico):
-- se recuperan como eliminados, con quién y cuándo, para que el historial apunte a filas reales.
INSERT INTO dbo.projects (group_id, id, name, state_id, description, assignee_id, priority, position, created_by, created_at, updated_at, deleted_at, deleted_by)
SELECT h.group_id, h.project_id,
       ISNULL((SELECT TOP (1) x.project_name FROM #h AS x WHERE x.group_id = h.group_id AND x.project_id = h.project_id AND x.project_name IS NOT NULL ORDER BY x.position DESC), N'(eliminado)'),
       NULL, N'', NULL, N'ninguna', -1,
       (SELECT TOP (1) x.actor_id FROM #h AS x JOIN dbo.users AS u ON u.id = x.actor_id
        WHERE x.group_id = h.group_id AND x.project_id = h.project_id AND x.action IN (N'Proyecto creado', N'Proyecto importado') ORDER BY x.position),
       MIN(ISNULL(h.at, 0)), MAX(ISNULL(h.at, 0)),
       ISNULL((SELECT TOP (1) x.at FROM #h AS x WHERE x.group_id = h.group_id AND x.project_id = h.project_id AND x.action = N'Proyecto eliminado' ORDER BY x.position DESC), MAX(ISNULL(h.at, 0))),
       (SELECT TOP (1) x.actor_id FROM #h AS x JOIN dbo.users AS u ON u.id = x.actor_id
        WHERE x.group_id = h.group_id AND x.project_id = h.project_id AND x.action = N'Proyecto eliminado' ORDER BY x.position DESC)
FROM #h AS h
WHERE h.project_id IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM dbo.projects AS p WHERE p.group_id = h.group_id AND p.id = h.project_id)
GROUP BY h.group_id, h.project_id;

INSERT INTO dbo.history (group_id, id, position, at, project_id, project_name, actor_id, actor_name, action, detail)
SELECT h.group_id, h.id, h.position, ISNULL(h.at, 0), h.project_id, h.project_name, u.id, h.actor_name, ISNULL(h.action, N''), ISNULL(h.detail, N'')
FROM #h AS h
LEFT JOIN dbo.users AS u ON u.id = h.actor_id;

INSERT INTO dbo.project_labels (group_id, project_id, label_id, position)
SELECT p.group_id, p.id, l.value, MIN(CAST(l.[key] AS INT))
FROM #p AS p CROSS APPLY OPENJSON(p.label_ids) AS l
WHERE EXISTS (SELECT 1 FROM dbo.labels AS x WHERE x.group_id = p.group_id AND x.id = l.value)
GROUP BY p.group_id, p.id, l.value;

INSERT INTO dbo.project_images (group_id, project_id, image_id, position)
SELECT p.group_id, p.id, i.value, MIN(CAST(i.[key] AS INT))
FROM #p AS p CROSS APPLY OPENJSON(p.image_ids) AS i
WHERE EXISTS (SELECT 1 FROM dbo.images AS x WHERE x.group_id = p.group_id AND x.id = i.value)
GROUP BY p.group_id, p.id, i.value;

-- Actividades
SELECT p.group_id, p.id AS project_id, CAST(j.[key] AS INT) AS position, a.*
INTO #a
FROM #p AS p
CROSS APPLY OPENJSON(p.activities) AS j
CROSS APPLY OPENJSON(j.value) WITH (
  id NVARCHAR(100) '$.id', title NVARCHAR(500) '$.title', done BIT '$.done', due_date NVARCHAR(30) '$.dueDate', notes NVARCHAR(MAX) '$.notes',
  assignee_id NVARCHAR(100) '$.assigneeId', created_at BIGINT '$.createdAt', image_ids NVARCHAR(MAX) '$.imageIds' AS JSON
) AS a
WHERE a.id IS NOT NULL;

INSERT INTO dbo.activities (group_id, id, project_id, title, done, due_date, notes, assignee_id, created_at, position)
SELECT a.group_id, a.id, a.project_id, ISNULL(a.title, N''), CASE WHEN a.done = 1 THEN 1 ELSE 0 END, TRY_CONVERT(DATE, a.due_date, 23),
       ISNULL(a.notes, N''), u.id, ISNULL(a.created_at, 0), a.position
FROM #a AS a LEFT JOIN dbo.users AS u ON u.id = a.assignee_id;

INSERT INTO dbo.activity_images (group_id, activity_id, image_id, position)
SELECT a.group_id, a.id, i.value, MIN(CAST(i.[key] AS INT))
FROM #a AS a CROSS APPLY OPENJSON(a.image_ids) AS i
WHERE EXISTS (SELECT 1 FROM dbo.images AS x WHERE x.group_id = a.group_id AND x.id = i.value)
GROUP BY a.group_id, a.id, i.value;

-- Issues, con número: se respeta el que ya tenían y se numeran las que no (por fecha de creación)
SELECT p.group_id, p.id AS project_id, CAST(j.[key] AS INT) AS position, i.*
INTO #i
FROM #p AS p
CROSS APPLY OPENJSON(p.issues) AS j
CROSS APPLY OPENJSON(j.value) WITH (
  id NVARCHAR(100) '$.id', number INT '$.number', title NVARCHAR(500) '$.title', description NVARCHAR(MAX) '$.description',
  status NVARCHAR(20) '$.status', priority NVARCHAR(20) '$.priority', assignee_id NVARCHAR(100) '$.assigneeId',
  external_id NVARCHAR(100) '$.externalId', created_by NVARCHAR(100) '$.createdBy', created_at BIGINT '$.createdAt',
  label_ids NVARCHAR(MAX) '$.labelIds' AS JSON, image_ids NVARCHAR(MAX) '$.imageIds' AS JSON
) AS i
WHERE i.id IS NOT NULL;

WITH numbered AS (
  SELECT number, ROW_NUMBER() OVER (PARTITION BY group_id, number ORDER BY created_at, project_id, position) AS dup
  FROM #i
)
UPDATE numbered SET number = NULL WHERE number IS NULL OR number <= 0 OR dup > 1;

SELECT group_id, ISNULL(MAX(number), 0) AS top_number INTO #maxn FROM #i GROUP BY group_id;

WITH pending AS (
  SELECT i.number, m.top_number, ROW_NUMBER() OVER (PARTITION BY i.group_id ORDER BY i.created_at, i.project_id, i.position) AS rn
  FROM #i AS i
  JOIN #maxn AS m ON m.group_id = i.group_id
  WHERE i.number IS NULL
)
UPDATE pending SET number = top_number + rn;
DROP TABLE #maxn;

INSERT INTO dbo.issues (group_id, id, project_id, number, title, description, status, priority, assignee_id, external_id, created_by, created_at, position)
SELECT i.group_id, i.id, i.project_id, i.number, ISNULL(i.title, N''), ISNULL(i.description, N''),
       CASE WHEN i.status IN (N'abierto', N'en_progreso', N'cerrado') THEN i.status ELSE N'abierto' END,
       CASE WHEN i.priority IN (N'ninguna', N'baja', N'media', N'alta', N'urgente') THEN i.priority ELSE N'ninguna' END,
       ua.id, i.external_id, uc.id, ISNULL(i.created_at, 0), i.position
FROM #i AS i
LEFT JOIN dbo.users AS ua ON ua.id = i.assignee_id
LEFT JOIN dbo.users AS uc ON uc.id = i.created_by;

UPDATE g SET issue_counter = (
  SELECT MAX(v) FROM (VALUES
    (ISNULL(TRY_CAST(JSON_VALUE(g.workspace, '$.issueCounter') AS INT), 0)),
    (ISNULL((SELECT MAX(i.number) FROM dbo.issues AS i WHERE i.group_id = g.id), 0))
  ) AS t(v))
FROM dbo.groups_ AS g;

INSERT INTO dbo.issue_labels (group_id, issue_id, label_id, position)
SELECT i.group_id, i.id, l.value, MIN(CAST(l.[key] AS INT))
FROM #i AS i CROSS APPLY OPENJSON(i.label_ids) AS l
WHERE EXISTS (SELECT 1 FROM dbo.labels AS x WHERE x.group_id = i.group_id AND x.id = l.value)
GROUP BY i.group_id, i.id, l.value;

INSERT INTO dbo.issue_images (group_id, issue_id, image_id, position)
SELECT i.group_id, i.id, m.value, MIN(CAST(m.[key] AS INT))
FROM #i AS i CROSS APPLY OPENJSON(i.image_ids) AS m
WHERE EXISTS (SELECT 1 FROM dbo.images AS x WHERE x.group_id = i.group_id AND x.id = m.value)
GROUP BY i.group_id, i.id, m.value;

-- Secciones
SELECT p.group_id, p.id AS project_id, CAST(j.[key] AS INT) AS position, s.*
INTO #s
FROM #p AS p
CROSS APPLY OPENJSON(p.sections) AS j
CROSS APPLY OPENJSON(j.value) WITH (
  id NVARCHAR(100) '$.id', label NVARCHAR(200) '$.label', color NVARCHAR(20) '$.color', content NVARCHAR(MAX) '$.content',
  image_ids NVARCHAR(MAX) '$.imageIds' AS JSON
) AS s
WHERE s.id IS NOT NULL;

INSERT INTO dbo.sections (group_id, id, project_id, label, color, content, position)
SELECT group_id, id, project_id, ISNULL(label, N''), ISNULL(color, N'#8b8b93'), ISNULL(content, N''), position FROM #s;

INSERT INTO dbo.section_images (group_id, section_id, image_id, position)
SELECT s.group_id, s.id, m.value, MIN(CAST(m.[key] AS INT))
FROM #s AS s CROSS APPLY OPENJSON(s.image_ids) AS m
WHERE EXISTS (SELECT 1 FROM dbo.images AS x WHERE x.group_id = s.group_id AND x.id = m.value)
GROUP BY s.group_id, s.id, m.value;

-- Comentarios, menciones y reacciones
SELECT p.group_id, p.id AS project_id, CAST(j.[key] AS INT) AS position, c.*
INTO #c
FROM #p AS p
CROSS APPLY OPENJSON(p.comments) AS j
CROSS APPLY OPENJSON(j.value) WITH (
  id NVARCHAR(100) '$.id', issue_id NVARCHAR(100) '$.issueId', author_id NVARCHAR(100) '$.authorId', author_name NVARCHAR(200) '$.authorName',
  body NVARCHAR(MAX) '$.body', created_at BIGINT '$.createdAt', mentions NVARCHAR(MAX) '$.mentions' AS JSON, reactions NVARCHAR(MAX) '$.reactions' AS JSON
) AS c
WHERE c.id IS NOT NULL;

INSERT INTO dbo.comments (group_id, id, project_id, issue_id, author_id, author_name, body, created_at, position)
SELECT c.group_id, c.id, c.project_id, iss.id, u.id, ISNULL(c.author_name, N''), ISNULL(c.body, N''), ISNULL(c.created_at, 0), c.position
FROM #c AS c
LEFT JOIN dbo.issues AS iss ON iss.group_id = c.group_id AND iss.id = c.issue_id
LEFT JOIN dbo.users AS u ON u.id = c.author_id;

INSERT INTO dbo.comment_mentions (group_id, comment_id, user_id, position)
SELECT c.group_id, c.id, m.value, MIN(CAST(m.[key] AS INT))
FROM #c AS c CROSS APPLY OPENJSON(c.mentions) AS m
WHERE EXISTS (SELECT 1 FROM dbo.users AS u WHERE u.id = m.value)
GROUP BY c.group_id, c.id, m.value;

INSERT INTO dbo.comment_reactions (group_id, comment_id, emoji, user_id, position)
SELECT c.group_id, c.id, LEFT(e.[key], 32) COLLATE Latin1_General_100_BIN2, r.value, MIN(e.n * 10000 + CAST(r.[key] AS INT))
FROM #c AS c
CROSS APPLY (SELECT [key], value, ROW_NUMBER() OVER (ORDER BY (SELECT NULL)) AS n FROM OPENJSON(c.reactions)) AS e
CROSS APPLY OPENJSON(e.value) AS r
WHERE EXISTS (SELECT 1 FROM dbo.users AS u WHERE u.id = r.value)
GROUP BY c.group_id, c.id, LEFT(e.[key], 32) COLLATE Latin1_General_100_BIN2, r.value;

DROP TABLE #c, #s, #i, #a, #h, #p;
GO

-- ── 4. Claves foráneas de las tablas que ya existían (limpiando antes lo que no cuadre) ─────────
DELETE m FROM dbo.memberships AS m
WHERE NOT EXISTS (SELECT 1 FROM dbo.users AS u WHERE u.id = m.user_id) OR NOT EXISTS (SELECT 1 FROM dbo.groups_ AS g WHERE g.id = m.group_id);
DELETE s FROM dbo.sessions AS s WHERE NOT EXISTS (SELECT 1 FROM dbo.users AS u WHERE u.id = s.user_id);
DELETE n FROM dbo.notifications AS n
WHERE NOT EXISTS (SELECT 1 FROM dbo.users AS u WHERE u.id = n.user_id) OR NOT EXISTS (SELECT 1 FROM dbo.groups_ AS g WHERE g.id = n.group_id);
UPDATE n SET project_id = NULL FROM dbo.notifications AS n
WHERE n.project_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM dbo.projects AS p WHERE p.group_id = n.group_id AND p.id = n.project_id);
GO
ALTER TABLE dbo.images ALTER COLUMN created_by NVARCHAR(100) NULL;
ALTER TABLE dbo.attachments ALTER COLUMN created_by NVARCHAR(100) NULL;
GO
UPDATE i SET created_by = NULL FROM dbo.images AS i WHERE NOT EXISTS (SELECT 1 FROM dbo.users AS u WHERE u.id = i.created_by);
UPDATE a SET created_by = NULL FROM dbo.attachments AS a WHERE NOT EXISTS (SELECT 1 FROM dbo.users AS u WHERE u.id = a.created_by);
UPDATE a SET actor_id = u.id FROM dbo.audit AS a JOIN dbo.users AS u ON u.name = a.actor_name
WHERE a.actor_id IS NULL AND (SELECT COUNT(*) FROM dbo.users AS x WHERE x.name = a.actor_name) = 1;
GO

ALTER TABLE dbo.memberships ADD
  CONSTRAINT fk_memberships_user FOREIGN KEY (user_id) REFERENCES dbo.users (id),
  CONSTRAINT fk_memberships_group FOREIGN KEY (group_id) REFERENCES dbo.groups_ (id);
ALTER TABLE dbo.sessions ADD CONSTRAINT fk_sessions_user FOREIGN KEY (user_id) REFERENCES dbo.users (id);
ALTER TABLE dbo.images ADD
  CONSTRAINT fk_images_group FOREIGN KEY (group_id) REFERENCES dbo.groups_ (id),
  CONSTRAINT fk_images_created_by FOREIGN KEY (created_by) REFERENCES dbo.users (id);
ALTER TABLE dbo.attachments ADD
  CONSTRAINT fk_attachments_group FOREIGN KEY (group_id) REFERENCES dbo.groups_ (id),
  CONSTRAINT fk_attachments_created_by FOREIGN KEY (created_by) REFERENCES dbo.users (id);
ALTER TABLE dbo.notifications ADD
  CONSTRAINT fk_notifications_user FOREIGN KEY (user_id) REFERENCES dbo.users (id),
  CONSTRAINT fk_notifications_group FOREIGN KEY (group_id) REFERENCES dbo.groups_ (id),
  CONSTRAINT fk_notifications_project FOREIGN KEY (group_id, project_id) REFERENCES dbo.projects (group_id, id);
ALTER TABLE dbo.audit ADD CONSTRAINT fk_audit_actor FOREIGN KEY (actor_id) REFERENCES dbo.users (id);
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'ix_notifications_group')
  CREATE INDEX ix_notifications_group ON dbo.notifications (group_id, project_id);
GO

-- ── 5. El JSON ya no es la fuente de los datos ─────────────────────────────────────────────
ALTER TABLE dbo.groups_ DROP COLUMN workspace;
GO
