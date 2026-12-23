SET XACT_ABORT ON;
BEGIN TRANSACTION;

IF NOT EXISTS (SELECT 1 FROM SchemaMigrations WHERE version=12) BEGIN
  IF COL_LENGTH('Users','status') IS NULL
    ALTER TABLE Users ADD status nvarchar(20) NOT NULL CONSTRAINT DF_Users_Status DEFAULT 'active';
  IF COL_LENGTH('Users','source') IS NULL
    ALTER TABLE Users ADD source nvarchar(40) NOT NULL CONSTRAINT DF_Users_Source DEFAULT 'local';

  CREATE TABLE AlianzaMagicTokens (
    tokenHash char(64) NOT NULL PRIMARY KEY,
    userId uniqueidentifier NOT NULL REFERENCES Users(id),
    purpose nvarchar(40) NOT NULL,
    createdAt datetime2 NOT NULL DEFAULT SYSUTCDATETIME(),
    expiresAt datetime2 NOT NULL,
    usedAt datetime2 NULL,
    CONSTRAINT CK_AlianzaMagicTokens_Purpose CHECK (purpose='vendor_login')
  );

  CREATE TABLE AlianzaVendorSessions (
    sessionHash char(64) NOT NULL PRIMARY KEY,
    userId uniqueidentifier NOT NULL REFERENCES Users(id),
    scope nvarchar(40) NOT NULL,
    createdAt datetime2 NOT NULL DEFAULT SYSUTCDATETIME(),
    expiresAt datetime2 NOT NULL,
    revokedAt datetime2 NULL,
    CONSTRAINT CK_AlianzaVendorSessions_Scope CHECK (scope='alianza_vendor')
  );

  CREATE TABLE AlianzaEnrollmentAttempts (
    id uniqueidentifier NOT NULL PRIMARY KEY,
    emailHash char(64) NOT NULL,
    ipHash char(64) NOT NULL,
    createdAt datetime2 NOT NULL DEFAULT SYSUTCDATETIME()
  );

  CREATE TABLE AlianzaInventoryItems (
    id uniqueidentifier NOT NULL PRIMARY KEY,
    vendorId uniqueidentifier NOT NULL REFERENCES Users(id),
    name nvarchar(180) NOT NULL,
    sku nvarchar(100) NOT NULL,
    category nvarchar(60) NOT NULL REFERENCES Categories(slug),
    description nvarchar(max) NOT NULL DEFAULT '',
    price decimal(19,4) NOT NULL,
    stock int NOT NULL,
    status nvarchar(20) NOT NULL DEFAULT 'active',
    createdAt datetime2 NOT NULL DEFAULT SYSUTCDATETIME(),
    updatedAt datetime2 NOT NULL DEFAULT SYSUTCDATETIME(),
    CONSTRAINT UQ_AlianzaInventoryItems_VendorSku UNIQUE(vendorId,sku),
    CONSTRAINT CK_AlianzaInventoryItems_Price CHECK(price>=0),
    CONSTRAINT CK_AlianzaInventoryItems_Stock CHECK(stock>=0 AND stock<=1000000),
    CONSTRAINT CK_AlianzaInventoryItems_Status CHECK(status IN ('active','inactive'))
  );

  CREATE INDEX IX_AlianzaMagicTokens_UserExpiry ON AlianzaMagicTokens(userId,expiresAt,usedAt);
  CREATE INDEX IX_AlianzaVendorSessions_UserExpiry ON AlianzaVendorSessions(userId,expiresAt,revokedAt);
  CREATE INDEX IX_AlianzaEnrollmentAttempts_EmailTime ON AlianzaEnrollmentAttempts(emailHash,createdAt);
  CREATE INDEX IX_AlianzaEnrollmentAttempts_IpTime ON AlianzaEnrollmentAttempts(ipHash,createdAt);
  CREATE INDEX IX_AlianzaInventoryItems_VendorUpdated ON AlianzaInventoryItems(vendorId,updatedAt DESC);

  INSERT INTO SchemaMigrations(version) VALUES(12);
END;

COMMIT TRANSACTION;
