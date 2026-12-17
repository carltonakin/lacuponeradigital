SET XACT_ABORT ON;
BEGIN TRANSACTION;
IF NOT EXISTS (SELECT 1 FROM SchemaMigrations WHERE version=11) BEGIN
  ALTER TABLE AnalyticsEvents ADD productId uniqueidentifier NULL;
  EXEC('ALTER TABLE AnalyticsEvents ADD CONSTRAINT FK_AnalyticsEvents_Product FOREIGN KEY(productId) REFERENCES Products(id) ON DELETE SET NULL');
  EXEC('CREATE INDEX IX_AnalyticsEvents_ProductViews ON AnalyticsEvents(createdAt,productId,sessionHash) WHERE kind=''product_view'' AND productId IS NOT NULL');
  INSERT INTO SchemaMigrations(version) VALUES(11);
END;
COMMIT TRANSACTION;
