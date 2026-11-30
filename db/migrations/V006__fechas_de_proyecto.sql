/*
  V006 · Fecha de inicio y fecha de fin de cada proyecto. Las dos son opcionales; si están las dos,
  el inicio no puede ser posterior al fin.
*/
IF COL_LENGTH(N'dbo.projects', N'start_date') IS NULL
  ALTER TABLE dbo.projects ADD start_date DATE NULL;
GO
IF COL_LENGTH(N'dbo.projects', N'target_date') IS NULL
  ALTER TABLE dbo.projects ADD target_date DATE NULL;
GO
IF NOT EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = N'ck_projects_dates')
  ALTER TABLE dbo.projects ADD CONSTRAINT ck_projects_dates
    CHECK (start_date IS NULL OR target_date IS NULL OR start_date <= target_date);
GO
