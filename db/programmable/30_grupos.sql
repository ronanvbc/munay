/*
  Procedimientos de grupos y pertenencias. Archivo REPETIBLE (CREATE OR ALTER).
*/

CREATE OR ALTER PROCEDURE dbo.usp_group_list
AS
  SET NOCOUNT ON;
  SELECT id, group_key, name, color, created_at FROM dbo.groups_ ORDER BY name COLLATE Latin1_General_CI_AS;
GO

CREATE OR ALTER PROCEDURE dbo.usp_group_get @id NVARCHAR(100)
AS
  SET NOCOUNT ON;
  SELECT id, group_key, name, color, created_at FROM dbo.groups_ WHERE id = @id;
GO

CREATE OR ALTER PROCEDURE dbo.usp_group_get_by_key @group_key NVARCHAR(10)
AS
  SET NOCOUNT ON;
  SELECT id, group_key, name, color, created_at FROM dbo.groups_ WHERE group_key = @group_key;
GO

-- Clave de un grupo (al crearlo, al rellenar las que faltan o cuando un administrador la cambia).
CREATE OR ALTER PROCEDURE dbo.usp_group_set_key @id NVARCHAR(100), @group_key NVARCHAR(10)
AS
  SET NOCOUNT ON;
  UPDATE dbo.groups_ SET group_key = @group_key WHERE id = @id;
GO

-- El contenido del grupo se guarda después con usp_workspace_save.
CREATE OR ALTER PROCEDURE dbo.usp_group_insert
  @id NVARCHAR(100), @name NVARCHAR(200), @color NVARCHAR(20), @created_at BIGINT
AS
  SET NOCOUNT ON;
  INSERT INTO dbo.groups_ (id, name, color, created_at) VALUES (@id, @name, @color, @created_at);
GO

CREATE OR ALTER PROCEDURE dbo.usp_group_update @id NVARCHAR(100), @name NVARCHAR(200) = NULL, @color NVARCHAR(20) = NULL
AS
  SET NOCOUNT ON;
  UPDATE dbo.groups_ SET name = COALESCE(@name, name), color = COALESCE(@color, color) WHERE id = @id;
GO

-- Borra el grupo y todo lo que cuelga de él, en una transacción y de hijos a padres (las claves
-- foráneas no borran en cascada: así nada desaparece sin que un procedimiento lo diga).
CREATE OR ALTER PROCEDURE dbo.usp_group_delete @id NVARCHAR(100)
AS
  SET NOCOUNT ON;
  SET XACT_ABORT ON;
  BEGIN TRANSACTION;
    DELETE FROM dbo.comment_reactions WHERE group_id = @id;
    DELETE FROM dbo.comment_mentions  WHERE group_id = @id;
    DELETE FROM dbo.comments          WHERE group_id = @id;
    DELETE FROM dbo.section_images    WHERE group_id = @id;
    DELETE FROM dbo.sections          WHERE group_id = @id;
    DELETE FROM dbo.issue_images      WHERE group_id = @id;
    DELETE FROM dbo.issue_labels      WHERE group_id = @id;
    DELETE FROM dbo.issues            WHERE group_id = @id;
    DELETE FROM dbo.activity_images   WHERE group_id = @id;
    DELETE FROM dbo.activities        WHERE group_id = @id;
    DELETE FROM dbo.project_images    WHERE group_id = @id;
    DELETE FROM dbo.project_labels    WHERE group_id = @id;
    DELETE FROM dbo.project_members   WHERE group_id = @id;
    DELETE FROM dbo.history           WHERE group_id = @id;
    DELETE FROM dbo.notifications     WHERE group_id = @id;
    DELETE FROM dbo.projects          WHERE group_id = @id;
    DELETE FROM dbo.template_labels   WHERE group_id = @id;
    DELETE FROM dbo.templates         WHERE group_id = @id;
    DELETE FROM dbo.labels            WHERE group_id = @id;
    DELETE FROM dbo.workflow_states   WHERE group_id = @id;
    DELETE FROM dbo.memberships       WHERE group_id = @id;
    DELETE FROM dbo.images            WHERE group_id = @id;
    DELETE FROM dbo.attachments       WHERE group_id = @id;
    DELETE FROM dbo.qa_repos          WHERE group_id = @id;
    DELETE FROM dbo.groups_           WHERE id = @id;
  COMMIT;
GO

-- Reemplazados por usp_workspace_get / usp_workspace_save (60_espacio_trabajo.sql).
DROP PROCEDURE IF EXISTS dbo.usp_group_workspace_get;
DROP PROCEDURE IF EXISTS dbo.usp_group_workspace_save;
GO

CREATE OR ALTER PROCEDURE dbo.usp_membership_group_ids @user_id NVARCHAR(100)
AS
  SET NOCOUNT ON;
  SELECT group_id FROM dbo.memberships WHERE user_id = @user_id;
GO

CREATE OR ALTER PROCEDURE dbo.usp_membership_active_members @group_id NVARCHAR(100)
AS
  SET NOCOUNT ON;
  SELECT user_id FROM dbo.vw_active_memberships WHERE group_id = @group_id;
GO

-- Reemplaza los grupos de un usuario. @group_ids: arreglo JSON, p. ej. ["g1","g2"].
CREATE OR ALTER PROCEDURE dbo.usp_membership_set @user_id NVARCHAR(100), @group_ids NVARCHAR(MAX)
AS
  SET NOCOUNT ON;
  SET XACT_ABORT ON;
  BEGIN TRANSACTION;
    DELETE FROM dbo.memberships WHERE user_id = @user_id;
    INSERT INTO dbo.memberships (user_id, group_id)
    SELECT DISTINCT @user_id, j.value FROM OPENJSON(@group_ids) AS j;
  COMMIT;
GO
