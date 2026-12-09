/*
  Procedimientos del agente de IA. Archivo REPETIBLE (CREATE OR ALTER).
*/

CREATE OR ALTER PROCEDURE dbo.usp_agent_settings_get
AS
  SET NOCOUNT ON;
  SELECT kind, base_url, model, api_key_sealed, api_key_hint, updated_at FROM dbo.agent_settings WHERE id = 1;
GO

-- Guarda la configuración (la crea la primera vez). La clave llega ya cifrada desde la aplicación.
CREATE OR ALTER PROCEDURE dbo.usp_agent_settings_save
  @kind NVARCHAR(10), @base_url NVARCHAR(500), @model NVARCHAR(200),
  @api_key_sealed NVARCHAR(2000) = NULL, @api_key_hint NVARCHAR(8) = NULL, @updated_at BIGINT
AS
  SET NOCOUNT ON;
  SET XACT_ABORT ON;
  BEGIN TRANSACTION;
    UPDATE dbo.agent_settings WITH (UPDLOCK, HOLDLOCK)
       SET kind = @kind, base_url = @base_url, model = @model,
           api_key_sealed = @api_key_sealed, api_key_hint = @api_key_hint, updated_at = @updated_at
     WHERE id = 1;
    IF @@ROWCOUNT = 0
      INSERT INTO dbo.agent_settings (id, kind, base_url, model, api_key_sealed, api_key_hint, updated_at)
      VALUES (1, @kind, @base_url, @model, @api_key_sealed, @api_key_hint, @updated_at);
  COMMIT;
GO

CREATE OR ALTER PROCEDURE dbo.usp_agent_settings_delete
AS
  SET NOCOUNT ON;
  DELETE FROM dbo.agent_settings WHERE id = 1;
GO
