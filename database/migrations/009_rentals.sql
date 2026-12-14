SET XACT_ABORT ON;
BEGIN TRANSACTION;
IF NOT EXISTS (SELECT 1 FROM SchemaMigrations WHERE version=9) BEGIN
  ALTER TABLE Products DROP CONSTRAINT CK_Products_ItemType;
  ALTER TABLE Products ADD CONSTRAINT CK_Products_ItemType CHECK(itemType IN ('physical','service','digital','rental'));
  ALTER TABLE OrderItems DROP CONSTRAINT CK_OrderItems_ItemType;
  ALTER TABLE OrderItems ADD CONSTRAINT CK_OrderItems_ItemType CHECK(itemType IN ('physical','service','digital','rental'));
  ALTER TABLE CartItems ADD rentalSelection nvarchar(300) NULL;

  CREATE TABLE RentalBookings (
    orderItemId uniqueidentifier NOT NULL PRIMARY KEY REFERENCES OrderItems(id),
    variantId uniqueidentifier NOT NULL REFERENCES ProductVariants(id),
    startsAt datetime2 NOT NULL,
    endsAt datetime2 NOT NULL,
    holdUntil datetime2 NOT NULL DEFAULT DATEADD(minute,35,SYSUTCDATETIME()),
    state nvarchar(16) NOT NULL DEFAULT 'held',
    CONSTRAINT CK_RentalBookings_Window CHECK(startsAt<endsAt),
    CONSTRAINT CK_RentalBookings_State CHECK(state IN ('held','confirmed','released','unavailable'))
  );
  CREATE INDEX IX_RentalBookings_VariantStart ON RentalBookings(variantId,startsAt)
    INCLUDE (endsAt,holdUntil,state);
  INSERT INTO SchemaMigrations(version) VALUES (9);
END;
COMMIT TRANSACTION;
