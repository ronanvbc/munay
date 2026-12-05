/*
  Vistas. Archivo REPETIBLE: se vuelve a aplicar automáticamente cada vez que cambia su
  contenido (CREATE OR ALTER), así que se edita directamente.
*/

-- Pertenencias de usuarios activos: quién está realmente en cada grupo.
CREATE OR ALTER VIEW dbo.vw_active_memberships
AS
SELECT m.user_id, m.group_id
FROM dbo.memberships AS m
JOIN dbo.users AS u ON u.id = m.user_id
WHERE u.active = 1;
GO

-- Sesiones con los datos de su usuario (solo cuentas activas).
CREATE OR ALTER VIEW dbo.vw_session_users
AS
SELECT s.token_hash, s.expires_at,
       u.id, u.username, u.name, u.password_hash, u.is_admin, u.active, u.created_at, u.views, u.last_seen_at, u.ui_language
FROM dbo.sessions AS s
JOIN dbo.users AS u ON u.id = s.user_id
WHERE u.active = 1;
GO

-- ── Seguimiento (para consultar desde SSMS o informes) ─────────────────────────────────────
-- Instantes: los BIGINT en milisegundos se muestran también como fecha UTC legible.

-- Proyectos con sus personas: quién lo creó, a quién está asignado y, si se eliminó, quién y cuándo.
CREATE OR ALTER VIEW dbo.vw_projects
AS
SELECT p.group_id, g.group_key, g.name AS group_name,
       p.id, p.name, p.state_id, s.name AS state_name, p.priority, p.start_date, p.target_date,
       p.assignee_id, ua.name AS assignee_name,
       p.created_by, uc.name AS created_by_name, p.created_at,
       DATEADD(SECOND, p.created_at / 1000, CAST('19700101' AS DATETIME2(0))) AS created_at_utc,
       p.updated_at,
       p.deleted_at, p.deleted_by, ud.name AS deleted_by_name,
       DATEADD(SECOND, p.deleted_at / 1000, CAST('19700101' AS DATETIME2(0))) AS deleted_at_utc,
       (SELECT COUNT(*) FROM dbo.issues AS i WHERE i.group_id = p.group_id AND i.project_id = p.id AND i.deleted_at IS NULL) AS issue_count
FROM dbo.projects AS p
JOIN dbo.groups_ AS g ON g.id = p.group_id
LEFT JOIN dbo.workflow_states AS s ON s.group_id = p.group_id AND s.id = p.state_id
LEFT JOIN dbo.users AS ua ON ua.id = p.assignee_id
LEFT JOIN dbo.users AS uc ON uc.id = p.created_by
LEFT JOIN dbo.users AS ud ON ud.id = p.deleted_by;
GO

-- Issues con su identificador visible (GEN-12), proyecto, etiquetas y personas.
CREATE OR ALTER VIEW dbo.vw_issues
AS
SELECT i.group_id, g.group_key, CONCAT(g.group_key, N'-', i.number) AS identifier, i.number,
       i.id, i.title, i.status, i.priority,
       i.project_id, p.name AS project_name, p.deleted_at AS project_deleted_at,
       i.assignee_id, ua.name AS assignee_name,
       i.created_by, uc.name AS created_by_name, i.created_at,
       DATEADD(SECOND, i.created_at / 1000, CAST('19700101' AS DATETIME2(0))) AS created_at_utc,
       i.deleted_at, i.deleted_by, ud.name AS deleted_by_name, i.external_id,
       (SELECT STRING_AGG(l.name, N', ') WITHIN GROUP (ORDER BY il.position)
        FROM dbo.issue_labels AS il JOIN dbo.labels AS l ON l.group_id = il.group_id AND l.id = il.label_id
        WHERE il.group_id = i.group_id AND il.issue_id = i.id) AS labels
FROM dbo.issues AS i
JOIN dbo.groups_ AS g ON g.id = i.group_id
JOIN dbo.projects AS p ON p.group_id = i.group_id AND p.id = i.project_id
LEFT JOIN dbo.users AS ua ON ua.id = i.assignee_id
LEFT JOIN dbo.users AS uc ON uc.id = i.created_by
LEFT JOIN dbo.users AS ud ON ud.id = i.deleted_by;
GO

-- Historial legible: qué pasó, en qué proyecto y quién lo hizo.
CREATE OR ALTER VIEW dbo.vw_history
AS
SELECT h.group_id, g.group_key, h.position, h.at,
       DATEADD(SECOND, h.at / 1000, CAST('19700101' AS DATETIME2(0))) AS at_utc,
       h.project_id, COALESCE(p.name, h.project_name) AS project_name, p.deleted_at AS project_deleted_at,
       h.actor_id, COALESCE(u.name, h.actor_name) AS actor_name, h.action, h.detail
FROM dbo.history AS h
JOIN dbo.groups_ AS g ON g.id = h.group_id
LEFT JOIN dbo.projects AS p ON p.group_id = h.group_id AND p.id = h.project_id
LEFT JOIN dbo.users AS u ON u.id = h.actor_id;
GO
