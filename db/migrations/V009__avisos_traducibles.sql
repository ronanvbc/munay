/*
  V009 · Avisos traducibles. Hasta ahora cada aviso se guardaba ya redactado en español (text). Desde
  aquí se guarda qué pasó y con qué datos (message, JSON: {"code":"projectAssigned","who":"Ana",…})
  y la web lo redacta en el idioma de quien lo lee (src/locales/<idioma>/inbox.json). Los avisos
  anteriores conservan su texto y se siguen mostrando tal cual.
*/
IF COL_LENGTH(N'dbo.notifications', N'message') IS NULL
  ALTER TABLE dbo.notifications ADD message NVARCHAR(MAX) NULL;
GO
ALTER TABLE dbo.notifications ALTER COLUMN text NVARCHAR(MAX) NULL;
GO
IF NOT EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = N'ck_notifications_message')
  ALTER TABLE dbo.notifications ADD CONSTRAINT ck_notifications_message
    CHECK (message IS NULL OR ISJSON(message) = 1);
GO
-- Cada aviso tiene algo que mostrar: el mensaje nuevo o el texto antiguo.
IF NOT EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = N'ck_notifications_content')
  ALTER TABLE dbo.notifications ADD CONSTRAINT ck_notifications_content
    CHECK (message IS NOT NULL OR text IS NOT NULL);
GO
