/*
  V001 · Esquema inicial de Munay.

  Migración VERSIONADA: se ejecuta una sola vez por base de datos y queda registrada en
  dbo.schema_migrations. No se edita nunca después de aplicada: los cambios van en un archivo
  nuevo (V002__..., V003__...).

  Las guardas IF ... IS NULL permiten adoptar bases creadas por versiones anteriores de Munay.
  Los instantes son milisegundos desde 1970 (BIGINT), igual que en la aplicación.
*/

IF OBJECT_ID(N'dbo.users', N'U') IS NULL
CREATE TABLE dbo.users (
  id            NVARCHAR(100) NOT NULL CONSTRAINT pk_users PRIMARY KEY,
  username      NVARCHAR(64) COLLATE Latin1_General_CI_AS NOT NULL CONSTRAINT uq_users_username UNIQUE,
  name          NVARCHAR(200) NOT NULL,
  password_hash NVARCHAR(400) NOT NULL,
  is_admin      INT NOT NULL CONSTRAINT df_users_is_admin DEFAULT 0,
  active        INT NOT NULL CONSTRAINT df_users_active DEFAULT 1,
  created_at    BIGINT NOT NULL,
  views         NVARCHAR(MAX) NOT NULL CONSTRAINT df_users_views DEFAULT N'[]'
);
GO

IF OBJECT_ID(N'dbo.groups_', N'U') IS NULL
CREATE TABLE dbo.groups_ (
  id         NVARCHAR(100) NOT NULL CONSTRAINT pk_groups PRIMARY KEY,
  name       NVARCHAR(200) NOT NULL,
  color      NVARCHAR(20) NOT NULL,
  created_at BIGINT NOT NULL,
  workspace  NVARCHAR(MAX) NOT NULL
);
GO

IF OBJECT_ID(N'dbo.memberships', N'U') IS NULL
CREATE TABLE dbo.memberships (
  user_id  NVARCHAR(100) NOT NULL,
  group_id NVARCHAR(100) NOT NULL,
  CONSTRAINT pk_memberships PRIMARY KEY (user_id, group_id)
);
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'ix_memberships_group')
  CREATE INDEX ix_memberships_group ON dbo.memberships (group_id);
GO

IF OBJECT_ID(N'dbo.sessions', N'U') IS NULL
CREATE TABLE dbo.sessions (
  token_hash NVARCHAR(128) NOT NULL CONSTRAINT pk_sessions PRIMARY KEY,
  user_id    NVARCHAR(100) NOT NULL,
  expires_at BIGINT NOT NULL
);
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'ix_sessions_user')
  CREATE INDEX ix_sessions_user ON dbo.sessions (user_id);
GO

IF OBJECT_ID(N'dbo.images', N'U') IS NULL
CREATE TABLE dbo.images (
  id         NVARCHAR(100) NOT NULL CONSTRAINT pk_images PRIMARY KEY,
  group_id   NVARCHAR(100) NOT NULL,
  name       NVARCHAR(400) NOT NULL,
  type       NVARCHAR(100) NOT NULL,
  data       VARBINARY(MAX) NOT NULL,
  created_by NVARCHAR(100) NOT NULL,
  created_at BIGINT NOT NULL
);
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'ix_images_group')
  CREATE INDEX ix_images_group ON dbo.images (group_id, created_at);
GO

IF OBJECT_ID(N'dbo.notifications', N'U') IS NULL
CREATE TABLE dbo.notifications (
  id         NVARCHAR(100) NOT NULL CONSTRAINT pk_notifications PRIMARY KEY,
  user_id    NVARCHAR(100) NOT NULL,
  group_id   NVARCHAR(100) NOT NULL,
  project_id NVARCHAR(100) NULL,
  kind       NVARCHAR(50) NOT NULL,
  text       NVARCHAR(MAX) NOT NULL,
  actor_name NVARCHAR(200) NULL,
  created_at BIGINT NOT NULL,
  read_at    BIGINT NULL
);
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'ix_notifications_user')
  CREATE INDEX ix_notifications_user ON dbo.notifications (user_id, created_at);
GO

IF OBJECT_ID(N'dbo.audit', N'U') IS NULL
CREATE TABLE dbo.audit (
  id         NVARCHAR(100) NOT NULL CONSTRAINT pk_audit PRIMARY KEY,
  at         BIGINT NOT NULL,
  actor_name NVARCHAR(200) NULL,
  action     NVARCHAR(200) NOT NULL,
  detail     NVARCHAR(MAX) NOT NULL
);
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'ix_audit_at')
  CREATE INDEX ix_audit_at ON dbo.audit (at);
GO
