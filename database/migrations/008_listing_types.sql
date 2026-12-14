SET XACT_ABORT ON;
BEGIN TRANSACTION;
IF NOT EXISTS (SELECT 1 FROM SchemaMigrations WHERE version=8) BEGIN
  CREATE TABLE DigitalAssets (
    id uniqueidentifier NOT NULL PRIMARY KEY,
    vendorId uniqueidentifier NOT NULL REFERENCES Vendors(id),
    filename nvarchar(180) NOT NULL,
    createdAt datetime2 NOT NULL DEFAULT SYSUTCDATETIME()
  );

  ALTER TABLE Products ADD
    itemType nvarchar(10) NOT NULL CONSTRAINT DF_Products_ItemType DEFAULT 'physical',
    gallery nvarchar(max) NOT NULL CONSTRAINT DF_Products_Gallery DEFAULT '[]';
  EXEC(N'ALTER TABLE Products ADD CONSTRAINT CK_Products_ItemType CHECK(itemType IN (''physical'',''service'',''digital''))');

  ALTER TABLE ProductVariants ADD
    active bit NOT NULL CONSTRAINT DF_ProductVariants_Active DEFAULT 1,
    displayOrder int NOT NULL CONSTRAINT DF_ProductVariants_DisplayOrder DEFAULT 0,
    digitalAssetId uniqueidentifier NULL REFERENCES DigitalAssets(id);

  ALTER TABLE OrderItems ADD
    itemType nvarchar(10) NOT NULL CONSTRAINT DF_OrderItems_ItemType DEFAULT 'physical',
    digitalAssetId uniqueidentifier NULL REFERENCES DigitalAssets(id),
    completedAt datetime2 NULL;
  EXEC(N'ALTER TABLE OrderItems ADD CONSTRAINT CK_OrderItems_ItemType CHECK(itemType IN (''physical'',''service'',''digital''))');

  INSERT INTO SchemaMigrations(version) VALUES (8);
END;
COMMIT TRANSACTION;
