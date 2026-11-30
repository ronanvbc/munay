/*
  V003 · Adjuntos que no son imágenes (PDF, Excel, Word, ZIP, texto…).
  Se insertan en las descripciones como `[nombre.pdf](file:<id>)` y se listan como adjuntos.
*/
IF OBJECT_ID(N'dbo.attachments', N'U') IS NULL
CREATE TABLE dbo.attachments (
  id         NVARCHAR(100) NOT NULL CONSTRAINT pk_attachments PRIMARY KEY,
  group_id   NVARCHAR(100) NOT NULL,
  name       NVARCHAR(400) NOT NULL,
  type       NVARCHAR(200) NOT NULL,
  size       BIGINT NOT NULL,
  data       VARBINARY(MAX) NOT NULL,
  created_by NVARCHAR(100) NOT NULL,
  created_at BIGINT NOT NULL
);
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'ix_attachments_group')
  CREATE INDEX ix_attachments_group ON dbo.attachments (group_id, created_at);
GO
