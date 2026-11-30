/*
  V004 · Clave corta de cada grupo (GEN, QA…): forma las URLs legibles (/grupo/GEN) y los
  identificadores de issue (GEN-12). La aplicación rellena la de los grupos existentes al arrancar.
*/
IF COL_LENGTH(N'dbo.groups_', N'group_key') IS NULL
  ALTER TABLE dbo.groups_ ADD group_key NVARCHAR(10) NULL;
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'ux_groups_key')
  CREATE UNIQUE INDEX ux_groups_key ON dbo.groups_ (group_key) WHERE group_key IS NOT NULL;
GO
