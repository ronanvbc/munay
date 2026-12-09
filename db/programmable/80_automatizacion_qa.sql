/*
  Automatización QA: repositorios de pruebas registrados en cada grupo. Archivo REPETIBLE (CREATE OR ALTER).
  Quién ve qué lo decide la aplicación (grupos visibles); aquí solo se lee y se escribe.
*/

-- Repositorios de los grupos indicados (lista JSON de ids), por nombre.
CREATE OR ALTER PROCEDURE dbo.usp_qa_repo_list @group_ids NVARCHAR(MAX)
AS
  SET NOCOUNT ON;
  SELECT r.group_id, r.id, r.name, r.url, r.branch, r.framework, r.instructions, r.created_by, r.created_at, r.updated_at
    FROM dbo.qa_repos AS r
   WHERE r.group_id IN (SELECT j.value FROM OPENJSON(@group_ids) AS j)
   ORDER BY r.name COLLATE Latin1_General_CI_AS, r.created_at;
GO

CREATE OR ALTER PROCEDURE dbo.usp_qa_repo_get @id NVARCHAR(100)
AS
  SET NOCOUNT ON;
  SELECT group_id, id, name, url, branch, framework, instructions, created_by, created_at, updated_at
    FROM dbo.qa_repos WHERE id = @id;
GO

CREATE OR ALTER PROCEDURE dbo.usp_qa_repo_insert
  @group_id NVARCHAR(100), @id NVARCHAR(100), @name NVARCHAR(120), @url NVARCHAR(500), @branch NVARCHAR(200),
  @framework NVARCHAR(20), @instructions NVARCHAR(MAX), @created_by NVARCHAR(100), @now BIGINT
AS
  SET NOCOUNT ON;
  INSERT INTO dbo.qa_repos (group_id, id, name, url, branch, framework, instructions, created_by, created_at, updated_at)
  VALUES (@group_id, @id, @name, @url, @branch, @framework, @instructions, @created_by, @now, @now);
GO

CREATE OR ALTER PROCEDURE dbo.usp_qa_repo_update
  @id NVARCHAR(100), @name NVARCHAR(120), @url NVARCHAR(500), @branch NVARCHAR(200),
  @framework NVARCHAR(20), @instructions NVARCHAR(MAX), @now BIGINT
AS
  SET NOCOUNT ON;
  UPDATE dbo.qa_repos
     SET name = @name, url = @url, branch = @branch, framework = @framework, instructions = @instructions, updated_at = @now
   WHERE id = @id;
GO

CREATE OR ALTER PROCEDURE dbo.usp_qa_repo_delete @id NVARCHAR(100)
AS
  SET NOCOUNT ON;
  DELETE FROM dbo.qa_repos WHERE id = @id;
GO
