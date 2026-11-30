/*
  V002 · Última actividad de cada persona (para el directorio de miembros).
  Se actualiza como mucho una vez por minuto al usar la aplicación (ver usp_session_user).
*/
IF COL_LENGTH(N'dbo.users', N'last_seen_at') IS NULL
  ALTER TABLE dbo.users ADD last_seen_at BIGINT NULL;
GO
