/*
  Procedimientos de sesiones, imágenes, notificaciones, auditoría y mantenimiento.
  Archivo REPETIBLE (CREATE OR ALTER).
*/

-- ── Sesiones ────────────────────────────────────────────────────────────────────
CREATE OR ALTER PROCEDURE dbo.usp_session_insert @token_hash NVARCHAR(128), @user_id NVARCHAR(100), @expires_at BIGINT
AS
  SET NOCOUNT ON;
  INSERT INTO dbo.sessions (token_hash, user_id, expires_at) VALUES (@token_hash, @user_id, @expires_at);
GO

-- Devuelve el usuario de una sesión válida y anota su última actividad (como mucho una vez por
-- minuto, para no escribir en cada petición).
CREATE OR ALTER PROCEDURE dbo.usp_session_user @token_hash NVARCHAR(128), @now BIGINT
AS
  SET NOCOUNT ON;
  UPDATE u SET last_seen_at = @now
  FROM dbo.users AS u
  JOIN dbo.sessions AS s ON s.user_id = u.id
  WHERE s.token_hash = @token_hash AND s.expires_at > @now AND u.active = 1
    AND (u.last_seen_at IS NULL OR u.last_seen_at < @now - 60000);
  SELECT id, username, name, password_hash, is_admin, active, created_at, views, last_seen_at, ui_language
  FROM dbo.vw_session_users
  WHERE token_hash = @token_hash AND expires_at > @now;
GO

CREATE OR ALTER PROCEDURE dbo.usp_session_delete @token_hash NVARCHAR(128)
AS
  SET NOCOUNT ON;
  DELETE FROM dbo.sessions WHERE token_hash = @token_hash;
GO

-- Cierra las sesiones de un usuario; con @keep_token_hash conserva esa (la del dispositivo actual).
CREATE OR ALTER PROCEDURE dbo.usp_session_delete_user @user_id NVARCHAR(100), @keep_token_hash NVARCHAR(128) = NULL
AS
  SET NOCOUNT ON;
  DELETE FROM dbo.sessions WHERE user_id = @user_id AND (@keep_token_hash IS NULL OR token_hash <> @keep_token_hash);
GO

CREATE OR ALTER PROCEDURE dbo.usp_session_count @user_id NVARCHAR(100)
AS
  SET NOCOUNT ON;
  SELECT COUNT(*) AS n FROM dbo.sessions WHERE user_id = @user_id;
GO

-- ── Imágenes ────────────────────────────────────────────────────────────────────
CREATE OR ALTER PROCEDURE dbo.usp_image_insert
  @id NVARCHAR(100), @group_id NVARCHAR(100), @name NVARCHAR(400), @type NVARCHAR(100),
  @data VARBINARY(MAX), @created_by NVARCHAR(100), @created_at BIGINT
AS
  SET NOCOUNT ON;
  INSERT INTO dbo.images (id, group_id, name, type, data, created_by, created_at)
  VALUES (@id, @group_id, @name, @type, @data, @created_by, @created_at);
GO

CREATE OR ALTER PROCEDURE dbo.usp_image_get @id NVARCHAR(100)
AS
  SET NOCOUNT ON;
  SELECT id, group_id, name, type, data FROM dbo.images WHERE id = @id;
GO

CREATE OR ALTER PROCEDURE dbo.usp_image_group @id NVARCHAR(100)
AS
  SET NOCOUNT ON;
  SELECT group_id FROM dbo.images WHERE id = @id;
GO

-- Candidatas a huérfanas: imágenes del grupo anteriores a @older_than (sin los bytes).
CREATE OR ALTER PROCEDURE dbo.usp_image_list_old @group_id NVARCHAR(100), @older_than BIGINT
AS
  SET NOCOUNT ON;
  SELECT id FROM dbo.images WHERE group_id = @group_id AND created_at < @older_than;
GO

-- @ids: arreglo JSON de ids. Nunca borra una imagen que algo siga usando, aunque sea un proyecto o
-- una issue eliminados (su contenido se conserva para el seguimiento).
CREATE OR ALTER PROCEDURE dbo.usp_image_delete_many @ids NVARCHAR(MAX)
AS
  SET NOCOUNT ON;
  DELETE i FROM dbo.images AS i
  WHERE i.id IN (SELECT j.value FROM OPENJSON(@ids) AS j)
    AND NOT EXISTS (SELECT 1 FROM dbo.project_images AS x WHERE x.image_id = i.id)
    AND NOT EXISTS (SELECT 1 FROM dbo.activity_images AS x WHERE x.image_id = i.id)
    AND NOT EXISTS (SELECT 1 FROM dbo.issue_images AS x WHERE x.image_id = i.id)
    AND NOT EXISTS (SELECT 1 FROM dbo.section_images AS x WHERE x.image_id = i.id)
    AND NOT EXISTS (SELECT 1 FROM dbo.projects AS x WHERE x.group_id = i.group_id AND CHARINDEX(i.id, x.description) > 0)
    AND NOT EXISTS (SELECT 1 FROM dbo.issues AS x WHERE x.group_id = i.group_id AND CHARINDEX(i.id, x.description) > 0)
    AND NOT EXISTS (SELECT 1 FROM dbo.activities AS x WHERE x.group_id = i.group_id AND CHARINDEX(i.id, x.notes) > 0)
    AND NOT EXISTS (SELECT 1 FROM dbo.sections AS x WHERE x.group_id = i.group_id AND CHARINDEX(i.id, x.content) > 0)
    AND NOT EXISTS (SELECT 1 FROM dbo.comments AS x WHERE x.group_id = i.group_id AND CHARINDEX(i.id, x.body) > 0)
    AND NOT EXISTS (SELECT 1 FROM dbo.templates AS x WHERE x.group_id = i.group_id AND CHARINDEX(i.id, x.description) > 0);
  SELECT @@ROWCOUNT AS deleted;
GO

-- ── Notificaciones ──────────────────────────────────────────────────────────────
-- @message: qué pasó y con qué datos (JSON), para redactarlo en el idioma de quien lo lee.
-- @text: solo para avisos antiguos o importados, que ya llegan redactados.
CREATE OR ALTER PROCEDURE dbo.usp_notification_insert
  @id NVARCHAR(100), @user_id NVARCHAR(100), @group_id NVARCHAR(100), @project_id NVARCHAR(100) = NULL,
  @kind NVARCHAR(50), @text NVARCHAR(MAX) = NULL, @message NVARCHAR(MAX) = NULL, @actor_name NVARCHAR(200) = NULL,
  @created_at BIGINT, @read_at BIGINT = NULL
AS
  SET NOCOUNT ON;
  INSERT INTO dbo.notifications (id, user_id, group_id, project_id, kind, text, message, actor_name, created_at, read_at)
  VALUES (@id, @user_id, @group_id, @project_id, @kind, @text, @message, @actor_name, @created_at, @read_at);
GO

CREATE OR ALTER PROCEDURE dbo.usp_notification_list @user_id NVARCHAR(100), @limit INT
AS
  SET NOCOUNT ON;
  SELECT TOP (@limit) id, group_id, project_id, kind, text, message, actor_name, created_at, read_at
  FROM dbo.notifications WHERE user_id = @user_id ORDER BY created_at DESC;
GO

-- @ids NULL = todas las del usuario; si no, arreglo JSON de ids.
CREATE OR ALTER PROCEDURE dbo.usp_notification_mark_read @user_id NVARCHAR(100), @ids NVARCHAR(MAX) = NULL, @now BIGINT
AS
  SET NOCOUNT ON;
  UPDATE dbo.notifications SET read_at = @now
  WHERE user_id = @user_id AND read_at IS NULL
    AND (@ids IS NULL OR id IN (SELECT j.value FROM OPENJSON(@ids) AS j));
GO

-- ── Auditoría ───────────────────────────────────────────────────────────────────
CREATE OR ALTER PROCEDURE dbo.usp_audit_insert
  @id NVARCHAR(100), @at BIGINT, @actor_id NVARCHAR(100) = NULL, @actor_name NVARCHAR(200) = NULL, @action NVARCHAR(200), @detail NVARCHAR(MAX)
AS
  SET NOCOUNT ON;
  INSERT INTO dbo.audit (id, at, actor_id, actor_name, action, detail)
  VALUES (@id, @at, (SELECT id FROM dbo.users WHERE id = @actor_id), @actor_name, @action, @detail);
GO

CREATE OR ALTER PROCEDURE dbo.usp_audit_list @limit INT
AS
  SET NOCOUNT ON;
  SELECT TOP (@limit) id, at, actor_name, action, detail FROM dbo.audit ORDER BY at DESC;
GO

-- ── Mantenimiento ───────────────────────────────────────────────────────────────
-- Sesiones caducadas, notificaciones leídas antiguas y exceso por usuario.
CREATE OR ALTER PROCEDURE dbo.usp_maintenance_purge @now BIGINT, @read_days INT = 90, @max_per_user INT = 500
AS
  SET NOCOUNT ON;
  SET XACT_ABORT ON;
  DECLARE @sessions INT, @old INT, @extra INT;
  BEGIN TRANSACTION;
    DELETE FROM dbo.sessions WHERE expires_at <= @now;
    SET @sessions = @@ROWCOUNT;
    DELETE FROM dbo.notifications WHERE read_at IS NOT NULL AND read_at < @now - CAST(@read_days AS BIGINT) * 86400000;
    SET @old = @@ROWCOUNT;
    WITH ranked AS (
      SELECT ROW_NUMBER() OVER (PARTITION BY user_id ORDER BY created_at DESC) AS rn FROM dbo.notifications
    )
    DELETE FROM ranked WHERE rn > @max_per_user;
    SET @extra = @@ROWCOUNT;
  COMMIT;
  SELECT @sessions AS sessions, @old + @extra AS notifications;
GO

-- Filas por tabla (verificación de migraciones de datos y del modelo relacional).
CREATE OR ALTER PROCEDURE dbo.usp_table_counts
AS
  SET NOCOUNT ON;
  SELECT 'users' AS name, COUNT(*) AS n FROM dbo.users
  UNION ALL SELECT 'groups_', COUNT(*) FROM dbo.groups_
  UNION ALL SELECT 'memberships', COUNT(*) FROM dbo.memberships
  UNION ALL SELECT 'sessions', COUNT(*) FROM dbo.sessions
  UNION ALL SELECT 'images', COUNT(*) FROM dbo.images
  UNION ALL SELECT 'attachments', COUNT(*) FROM dbo.attachments
  UNION ALL SELECT 'notifications', COUNT(*) FROM dbo.notifications
  UNION ALL SELECT 'audit', COUNT(*) FROM dbo.audit
  UNION ALL SELECT 'workflow_states', COUNT(*) FROM dbo.workflow_states
  UNION ALL SELECT 'labels', COUNT(*) FROM dbo.labels
  UNION ALL SELECT 'templates', COUNT(*) FROM dbo.templates
  UNION ALL SELECT 'projects', COUNT(*) FROM dbo.projects WHERE deleted_at IS NULL
  UNION ALL SELECT 'projects_deleted', COUNT(*) FROM dbo.projects WHERE deleted_at IS NOT NULL
  UNION ALL SELECT 'issues', COUNT(*) FROM dbo.issues WHERE deleted_at IS NULL
  UNION ALL SELECT 'issue_labels', COUNT(*) FROM dbo.issue_labels
  UNION ALL SELECT 'activities', COUNT(*) FROM dbo.activities
  UNION ALL SELECT 'sections', COUNT(*) FROM dbo.sections
  UNION ALL SELECT 'comments', COUNT(*) FROM dbo.comments
  UNION ALL SELECT 'history', COUNT(*) FROM dbo.history
  UNION ALL SELECT 'qa_repos', COUNT(*) FROM dbo.qa_repos;
GO

-- Alta directa de una pertenencia (migración de datos).
CREATE OR ALTER PROCEDURE dbo.usp_membership_add @user_id NVARCHAR(100), @group_id NVARCHAR(100)
AS
  SET NOCOUNT ON;
  IF NOT EXISTS (SELECT 1 FROM dbo.memberships WHERE user_id = @user_id AND group_id = @group_id)
    INSERT INTO dbo.memberships (user_id, group_id) VALUES (@user_id, @group_id);
GO
