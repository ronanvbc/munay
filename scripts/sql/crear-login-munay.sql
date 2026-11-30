/*
  Prepara SQL Server de PRODUCCIÓN para Munay con dos logins de mínimo privilegio.
  Ejecútalo en SSMS conectado como administrador del servidor (sa o equivalente).

    munay_app       → el que usa la aplicación. Solo puede EJECUTAR procedimientos almacenados:
                      no puede leer ni modificar tablas directamente, ni cambiar el esquema.
    munay_migrator  → solo para crear/actualizar tablas, vistas y procedimientos
                      (npm start / npm run schema:update). Sin permisos fuera de la base munay.
    munay_backup    → solo puede hacer copias de seguridad de la base munay (deploy/copia-seguridad.sh).

  En el servidor Linux lo ejecuta deploy/instalar.sh, que genera las contraseñas y las guarda en
  /etc/munay/. A mano (SSMS):
  1. Sustituye las tres <CONTRASEÑA_...> por contraseñas largas y aleatorias (16+ caracteres).
  2. Ponlas en .env.production del servidor (MUNAY_SQL_PASSWORD y MUNAY_SQL_MIGRATOR_PASSWORD).
  3. No guardes este archivo con las contraseñas escritas.
*/
USE master;
GO
-- Intercalación fija: ordenación y comparación en español igual en Windows y en Linux
-- (SQL Server en Linux usa otra por defecto).
IF DB_ID(N'munay') IS NULL CREATE DATABASE munay COLLATE Modern_Spanish_CI_AS;
GO
IF SUSER_ID(N'munay_app') IS NULL
  CREATE LOGIN munay_app WITH PASSWORD = N'<CONTRASEÑA_APP>', CHECK_POLICY = ON, CHECK_EXPIRATION = OFF, DEFAULT_DATABASE = munay;
IF SUSER_ID(N'munay_migrator') IS NULL
  CREATE LOGIN munay_migrator WITH PASSWORD = N'<CONTRASEÑA_MIGRATOR>', CHECK_POLICY = ON, CHECK_EXPIRATION = OFF, DEFAULT_DATABASE = munay;
IF SUSER_ID(N'munay_backup') IS NULL
  CREATE LOGIN munay_backup WITH PASSWORD = N'<CONTRASEÑA_BACKUP>', CHECK_POLICY = ON, CHECK_EXPIRATION = OFF, DEFAULT_DATABASE = munay;
GO
USE munay;
GO
IF USER_ID(N'munay_app') IS NULL CREATE USER munay_app FOR LOGIN munay_app;
IF USER_ID(N'munay_migrator') IS NULL CREATE USER munay_migrator FOR LOGIN munay_migrator;
IF USER_ID(N'munay_backup') IS NULL CREATE USER munay_backup FOR LOGIN munay_backup;
GO
-- Aplicación: únicamente ejecutar procedimientos del esquema dbo.
-- (Gracias al encadenamiento de propiedad, los procedimientos acceden a las tablas por ella.)
GRANT EXECUTE ON SCHEMA::dbo TO munay_app;
GO
-- Migrador: cambios de esquema dentro de esta base.
ALTER ROLE db_ddladmin ADD MEMBER munay_migrator;
ALTER ROLE db_datareader ADD MEMBER munay_migrator;
ALTER ROLE db_datawriter ADD MEMBER munay_migrator;
GO
-- Copias de seguridad: solo BACKUP DATABASE / BACKUP LOG de esta base.
ALTER ROLE db_backupoperator ADD MEMBER munay_backup;
GO
