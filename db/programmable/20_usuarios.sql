/*
  Procedimientos de usuarios. Archivo REPETIBLE (CREATE OR ALTER): se reaplica al cambiar.
*/

CREATE OR ALTER PROCEDURE dbo.usp_user_count
AS
  SET NOCOUNT ON;
  SELECT COUNT(*) AS n FROM dbo.users;
GO

CREATE OR ALTER PROCEDURE dbo.usp_user_get @id NVARCHAR(100)
AS
  SET NOCOUNT ON;
  SELECT * FROM dbo.users WHERE id = @id;
GO

CREATE OR ALTER PROCEDURE dbo.usp_user_get_by_username @username NVARCHAR(64)
AS
  SET NOCOUNT ON;
  SELECT * FROM dbo.users WHERE username = @username;
GO

CREATE OR ALTER PROCEDURE dbo.usp_user_list
AS
  SET NOCOUNT ON;
  SELECT * FROM dbo.users ORDER BY name COLLATE Latin1_General_CI_AS;
GO

CREATE OR ALTER PROCEDURE dbo.usp_user_active_admin_ids
AS
  SET NOCOUNT ON;
  SELECT id FROM dbo.users WHERE is_admin = 1 AND active = 1;
GO

CREATE OR ALTER PROCEDURE dbo.usp_user_insert
  @id            NVARCHAR(100),
  @username      NVARCHAR(64),
  @name          NVARCHAR(200),
  @password_hash NVARCHAR(400),
  @is_admin      INT,
  @created_at    BIGINT,
  @active        INT = 1,
  @views         NVARCHAR(MAX) = N'[]'
AS
  SET NOCOUNT ON;
  INSERT INTO dbo.users (id, username, name, password_hash, is_admin, active, created_at, views)
  VALUES (@id, @username, @name, @password_hash, @is_admin, @active, @created_at, @views);
GO

-- Solo cambia los campos que llegan (NULL = no tocar).
CREATE OR ALTER PROCEDURE dbo.usp_user_update
  @id            NVARCHAR(100),
  @name          NVARCHAR(200) = NULL,
  @password_hash NVARCHAR(400) = NULL,
  @is_admin      INT = NULL,
  @active        INT = NULL,
  @ui_language   NVARCHAR(8) = NULL
AS
  SET NOCOUNT ON;
  UPDATE dbo.users
     SET name          = COALESCE(@name, name),
         password_hash = COALESCE(@password_hash, password_hash),
         is_admin      = COALESCE(@is_admin, is_admin),
         active        = COALESCE(@active, active),
         ui_language   = COALESCE(@ui_language, ui_language)
   WHERE id = @id;
GO

CREATE OR ALTER PROCEDURE dbo.usp_user_set_views @id NVARCHAR(100), @views NVARCHAR(MAX)
AS
  SET NOCOUNT ON;
  UPDATE dbo.users SET views = @views WHERE id = @id;
GO
