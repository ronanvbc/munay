/*
  Procedimientos de adjuntos (archivos que no son imágenes). Archivo REPETIBLE (CREATE OR ALTER).
*/

CREATE OR ALTER PROCEDURE dbo.usp_attachment_insert
  @id NVARCHAR(100), @group_id NVARCHAR(100), @name NVARCHAR(400), @type NVARCHAR(200),
  @size BIGINT, @data VARBINARY(MAX), @created_by NVARCHAR(100), @created_at BIGINT
AS
  SET NOCOUNT ON;
  INSERT INTO dbo.attachments (id, group_id, name, type, size, data, created_by, created_at)
  VALUES (@id, @group_id, @name, @type, @size, @data, @created_by, @created_at);
GO

CREATE OR ALTER PROCEDURE dbo.usp_attachment_get @id NVARCHAR(100)
AS
  SET NOCOUNT ON;
  SELECT id, group_id, name, type, size, data FROM dbo.attachments WHERE id = @id;
GO

-- Solo metadatos (para listar adjuntos sin leer los bytes).
CREATE OR ALTER PROCEDURE dbo.usp_attachment_info @id NVARCHAR(100)
AS
  SET NOCOUNT ON;
  SELECT id, group_id, name, type, size FROM dbo.attachments WHERE id = @id;
GO

CREATE OR ALTER PROCEDURE dbo.usp_attachment_list_old @group_id NVARCHAR(100), @older_than BIGINT
AS
  SET NOCOUNT ON;
  SELECT id FROM dbo.attachments WHERE group_id = @group_id AND created_at < @older_than;
GO

-- Nunca borra un adjunto que se siga mencionando, aunque sea en un proyecto o issue eliminados.
CREATE OR ALTER PROCEDURE dbo.usp_attachment_delete_many @ids NVARCHAR(MAX)
AS
  SET NOCOUNT ON;
  DELETE a FROM dbo.attachments AS a
  WHERE a.id IN (SELECT j.value FROM OPENJSON(@ids) AS j)
    AND NOT EXISTS (SELECT 1 FROM dbo.projects AS x WHERE x.group_id = a.group_id AND CHARINDEX(a.id, x.description) > 0)
    AND NOT EXISTS (SELECT 1 FROM dbo.issues AS x WHERE x.group_id = a.group_id AND CHARINDEX(a.id, x.description) > 0)
    AND NOT EXISTS (SELECT 1 FROM dbo.activities AS x WHERE x.group_id = a.group_id AND CHARINDEX(a.id, x.notes) > 0)
    AND NOT EXISTS (SELECT 1 FROM dbo.sections AS x WHERE x.group_id = a.group_id AND CHARINDEX(a.id, x.content) > 0)
    AND NOT EXISTS (SELECT 1 FROM dbo.comments AS x WHERE x.group_id = a.group_id AND CHARINDEX(a.id, x.body) > 0);
  SELECT @@ROWCOUNT AS deleted;
GO
