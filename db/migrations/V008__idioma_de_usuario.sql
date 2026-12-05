/*
  V008 · Idioma de la interfaz que eligió cada persona («es», «en»…). NULL = aún no eligió: la web
  usa el idioma del navegador. La lista de idiomas válidos la comprueba la aplicación
  (shared/languages.ts), así añadir un idioma no necesita migración.
*/
IF COL_LENGTH(N'dbo.users', N'ui_language') IS NULL
  ALTER TABLE dbo.users ADD ui_language NVARCHAR(8) NULL;
GO
