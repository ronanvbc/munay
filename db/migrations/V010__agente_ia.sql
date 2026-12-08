/*
  V010 · Configuración del agente de IA: una sola para toda la instalación (la pone un
  administrador). La clave de API se guarda CIFRADA (AES-256-GCM, server/security/secrets.ts) con
  una llave que vive en la configuración del servidor (MUNAY_SECRET_KEY), nunca en la base: una
  copia de seguridad no basta para leerla. api_key_hint son sus últimos 4 caracteres, para que el
  administrador reconozca cuál hay guardada.
*/
IF OBJECT_ID(N'dbo.agent_settings', N'U') IS NULL
  CREATE TABLE dbo.agent_settings (
    id             TINYINT       NOT NULL CONSTRAINT pk_agent_settings PRIMARY KEY
                                          CONSTRAINT ck_agent_settings_single CHECK (id = 1),
    kind           NVARCHAR(10)  NOT NULL CONSTRAINT ck_agent_settings_kind CHECK (kind IN (N'api', N'local')),
    base_url       NVARCHAR(500) NOT NULL,
    model          NVARCHAR(200) NOT NULL,
    api_key_sealed NVARCHAR(2000) NULL,
    api_key_hint   NVARCHAR(8)   NULL,
    updated_at     BIGINT        NOT NULL
  );
GO
