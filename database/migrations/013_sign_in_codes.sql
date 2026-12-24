SET XACT_ABORT ON;
BEGIN TRANSACTION;

IF NOT EXISTS (SELECT 1 FROM SchemaMigrations WHERE version=13) BEGIN
  ALTER TABLE AlianzaVendorSessions ADD accountRole nvarchar(30) NOT NULL
    CONSTRAINT DF_AlianzaVendorSessions_AccountRole DEFAULT 'vendor'
    CONSTRAINT CK_AlianzaVendorSessions_AccountRole CHECK(accountRole IN ('customer','vendor'));

  CREATE TABLE SignInCodeChallenges (
    id uniqueidentifier NOT NULL PRIMARY KEY,
    email nvarchar(254) NOT NULL,
    userId uniqueidentifier NULL REFERENCES Users(id),
    scope nvarchar(20) NOT NULL CHECK(scope IN ('account','inventory')),
    browserHash char(64) NOT NULL,
    requiresMembership bit NOT NULL,
    attempts int NOT NULL DEFAULT 0 CHECK(attempts BETWEEN 0 AND 5),
    expiresAt datetime2 NOT NULL,
    usedAt datetime2 NULL
  );
  CREATE UNIQUE INDEX UX_SignInCodeChallenges_OpenEmailScope ON SignInCodeChallenges(email,scope) WHERE usedAt IS NULL;
  CREATE INDEX IX_SignInCodeChallenges_Expiry ON SignInCodeChallenges(expiresAt);

  UPDATE AlianzaMagicTokens SET usedAt=SYSUTCDATETIME() WHERE usedAt IS NULL;
  UPDATE OutboxMessages SET
    state=CASE WHEN state IN ('pending','processing','resend_pending','resend_sending') THEN 'expired' ELSE state END,
    data=CASE WHEN ISJSON(data)=1 THEN JSON_MODIFY(data,'$.text',NULL) ELSE '{}' END
  WHERE type='email' AND source LIKE 'alianza-login:%';

  INSERT INTO SchemaMigrations(version) VALUES(13);
END;
COMMIT TRANSACTION;
