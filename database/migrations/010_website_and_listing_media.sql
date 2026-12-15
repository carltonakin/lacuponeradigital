SET XACT_ABORT ON;
BEGIN TRANSACTION;
IF NOT EXISTS (SELECT 1 FROM SchemaMigrations WHERE version=10) BEGIN
  CREATE TABLE WebsiteContent (
    id tinyint PRIMARY KEY CHECK(id=1),
    draft nvarchar(max) NOT NULL CHECK(ISJSON(draft)=1),
    published nvarchar(max) NOT NULL CHECK(ISJSON(published)=1),
    draftVersion int NOT NULL DEFAULT 1,
    revision int NOT NULL DEFAULT 1,
    updatedAt datetime2 NOT NULL DEFAULT SYSUTCDATETIME()
  );
  DECLARE @initialWebsite nvarchar(max)=N'{"primaryLanguage":"en","branding":{"logo":"/logo.svg","favicon":"/logo.svg"},"theme":{},"sections":{},"elements":{},"menus":{},"categories":null}';
  INSERT INTO WebsiteContent(id,draft,published) VALUES(1,@initialWebsite,@initialWebsite);

  ALTER TABLE Categories ADD
    parentSlug nvarchar(60) NULL,
    displayOrder int NOT NULL CONSTRAINT DF_Categories_Order DEFAULT 0,
    visible bit NOT NULL CONSTRAINT DF_Categories_Visible DEFAULT 1,
    translations nvarchar(max) NOT NULL CONSTRAINT DF_Categories_Translations DEFAULT '{}';
  EXEC(N'ALTER TABLE Categories ADD CONSTRAINT FK_Categories_Parent FOREIGN KEY(parentSlug) REFERENCES Categories(slug)');

  CREATE TABLE GalleryUploads (
    id uniqueidentifier PRIMARY KEY,
    vendorId uniqueidentifier NULL REFERENCES Vendors(id),
    storageKey nvarchar(200) NOT NULL UNIQUE,
    mediaType varchar(5) NOT NULL CHECK(mediaType IN ('image','video')),
    createdAt datetime2 NOT NULL DEFAULT SYSUTCDATETIME()
  );
  CREATE TABLE ListingGallery (
    id uniqueidentifier PRIMARY KEY,
    listingId uniqueidentifier NOT NULL REFERENCES Products(id),
    storageKey nvarchar(1000) NOT NULL,
    mediaType varchar(5) NOT NULL CHECK(mediaType IN ('image','video')),
    position int NOT NULL CHECK(position>=0),
    isCover bit NOT NULL,
    poster nvarchar(1000) NULL,
    altText nvarchar(max) NOT NULL DEFAULT '{}' CHECK(ISJSON(altText)=1),
    caption nvarchar(max) NOT NULL DEFAULT '{}' CHECK(ISJSON(caption)=1),
    CONSTRAINT UQ_ListingGallery_Position UNIQUE(listingId,position)
  );
  CREATE UNIQUE INDEX IX_ListingGallery_OneCover ON ListingGallery(listingId) WHERE isCover=1;

  ;WITH existingImages AS (
    SELECT p.id AS listingId, entry.storageKey, entry.sortOrder
    FROM Products p CROSS APPLY (
      SELECT p.image AS storageKey, -1 AS sortOrder
      UNION ALL
      SELECT CONVERT(nvarchar(1000), value), TRY_CONVERT(int, [key])
      FROM OPENJSON(CASE WHEN ISJSON(p.gallery)=1 THEN p.gallery ELSE '[]' END)
      WHERE [type]=1 AND TRY_CONVERT(int, [key]) IS NOT NULL
    ) entry
    WHERE NULLIF(entry.storageKey,'') IS NOT NULL
  ), uniqueImages AS (
    SELECT listingId, storageKey, MIN(sortOrder) AS sortOrder
    FROM existingImages GROUP BY listingId,storageKey COLLATE Latin1_General_100_BIN2,storageKey
  ), ordered AS (
    SELECT listingId,storageKey,ROW_NUMBER() OVER(PARTITION BY listingId ORDER BY sortOrder,storageKey)-1 AS position
    FROM uniqueImages
  )
  INSERT INTO ListingGallery(id,listingId,storageKey,mediaType,position,isCover)
  SELECT NEWID(),listingId,storageKey,'image',position,CASE WHEN position=0 THEN 1 ELSE 0 END FROM ordered;

  INSERT INTO SchemaMigrations(version) VALUES(10);
END;
COMMIT TRANSACTION;
