/*
  V011 · Automatización QA: repositorios de pruebas automatizadas registrados en un grupo.
  Munay solo guarda dónde está el repositorio y cómo prepararlo; nunca lo clona ni lo ejecuta en
  el servidor, ni guarda credenciales (la aplicación rechaza direcciones con usuario o contraseña).
  Lo ve el grupo; lo edita o quita quien lo registró (created_by) o un administrador.
*/
IF OBJECT_ID(N'dbo.qa_repos', N'U') IS NULL
  CREATE TABLE dbo.qa_repos (
    group_id     NVARCHAR(100) NOT NULL,
    id           NVARCHAR(100) NOT NULL,
    name         NVARCHAR(120) NOT NULL,
    url          NVARCHAR(500) NOT NULL,
    branch       NVARCHAR(200) NOT NULL,
    framework    NVARCHAR(20)  NOT NULL CONSTRAINT ck_qa_repos_framework CHECK (framework IN (N'karate', N'playwright')),
    instructions NVARCHAR(MAX) NOT NULL CONSTRAINT df_qa_repos_instructions DEFAULT N'',
    created_by   NVARCHAR(100) NULL,
    created_at   BIGINT        NOT NULL,
    updated_at   BIGINT        NOT NULL,
    CONSTRAINT pk_qa_repos PRIMARY KEY (group_id, id),
    CONSTRAINT fk_qa_repos_group FOREIGN KEY (group_id) REFERENCES dbo.groups_ (id),
    CONSTRAINT fk_qa_repos_creator FOREIGN KEY (created_by) REFERENCES dbo.users (id)
  );
GO
-- La web pide un repositorio por su id (la dirección /automatizacion-qa/…): único en toda la base.
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'uq_qa_repos_id')
  CREATE UNIQUE INDEX uq_qa_repos_id ON dbo.qa_repos (id);
GO
