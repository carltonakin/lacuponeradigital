SET XACT_ABORT ON;
BEGIN TRANSACTION;
IF NOT EXISTS(SELECT 1 FROM SchemaMigrations WHERE version=7) BEGIN
  ALTER TABLE Banners ADD
    displayOrder int NOT NULL CONSTRAINT DF_Banners_DisplayOrder DEFAULT 0,
    durationSeconds int NULL,
    zoomEffect nvarchar(20) NOT NULL CONSTRAINT DF_Banners_ZoomEffect DEFAULT 'zoom_in',
    zoomScale decimal(4,2) NOT NULL CONSTRAINT DF_Banners_ZoomScale DEFAULT 1.08,
    updatedAt datetime2 NOT NULL CONSTRAINT DF_Banners_UpdatedAt DEFAULT SYSUTCDATETIME();

  EXEC('ALTER TABLE Banners ADD CONSTRAINT CK_Banners_Duration CHECK(durationSeconds IS NULL OR durationSeconds BETWEEN 2 AND 60)');
  EXEC('ALTER TABLE Banners ADD CONSTRAINT CK_Banners_ZoomEffect CHECK(zoomEffect IN (''zoom_in'',''zoom_out'',''none''))');
  EXEC('ALTER TABLE Banners ADD CONSTRAINT CK_Banners_ZoomScale CHECK(zoomScale BETWEEN 1.00 AND 1.25)');

  -- Dynamic SQL gives SQL Server a new compilation boundary after the column is added.
  EXEC(N';WITH ordered AS (
    SELECT id,ROW_NUMBER() OVER(ORDER BY COALESCE(startsAt,CONVERT(datetime2,''1900-01-01'')),id)-1 AS position
    FROM Banners
  )
  UPDATE b SET displayOrder=o.position FROM Banners b JOIN ordered o ON o.id=b.id;');

  CREATE TABLE HomepageBannerSettings (
    id tinyint NOT NULL PRIMARY KEY CHECK(id=1),
    autoplay bit NOT NULL DEFAULT 1,
    loop bit NOT NULL DEFAULT 1,
    displayDurationSeconds int NOT NULL DEFAULT 6 CHECK(displayDurationSeconds BETWEEN 2 AND 60),
    transitionDurationMs int NOT NULL DEFAULT 800 CHECK(transitionDurationMs BETWEEN 100 AND 2000),
    transitionEffect nvarchar(20) NOT NULL DEFAULT 'fade' CHECK(transitionEffect IN ('fade','none')),
    updatedAt datetime2 NOT NULL DEFAULT SYSUTCDATETIME()
  );
  INSERT INTO HomepageBannerSettings(id) VALUES(1);

  CREATE TABLE BannerMedia (
    id uniqueidentifier NOT NULL PRIMARY KEY,
    path nvarchar(1000) NOT NULL UNIQUE,
    alt nvarchar(200) NOT NULL,
    width int NOT NULL,
    height int NOT NULL,
    uploadedBy uniqueidentifier NOT NULL REFERENCES Users(id),
    createdAt datetime2 NOT NULL DEFAULT SYSUTCDATETIME()
  );

  EXEC(N'CREATE INDEX IX_Banners_PublicOrder ON Banners(active,displayOrder)');
  INSERT INTO SchemaMigrations(version) VALUES(7);
END;
COMMIT TRANSACTION;
