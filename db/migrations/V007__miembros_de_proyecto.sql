/*
  V007 · Miembros de cada proyecto. Junto con el lead (projects.assignee_id) y quien lo creó
  (projects.created_by), deciden quién ve el proyecto; los administradores lo ven siempre.
  La aplicación aplica la regla (shared/projectAccess.ts); aquí solo se guarda la lista.
*/
IF OBJECT_ID(N'dbo.project_members', N'U') IS NULL
  CREATE TABLE dbo.project_members (
    group_id   NVARCHAR(100) NOT NULL,
    project_id NVARCHAR(100) NOT NULL,
    user_id    NVARCHAR(100) NOT NULL,
    position   INT           NOT NULL,
    CONSTRAINT pk_project_members PRIMARY KEY (group_id, project_id, user_id),
    CONSTRAINT fk_project_members_project FOREIGN KEY (group_id, project_id) REFERENCES dbo.projects (group_id, id),
    CONSTRAINT fk_project_members_user FOREIGN KEY (user_id) REFERENCES dbo.users (id)
  );
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'ix_project_members_user')
  CREATE INDEX ix_project_members_user ON dbo.project_members (user_id);
GO
