import bcrypt from 'bcryptjs';
import {z} from 'zod';
import {closeDb, parse, query, transaction} from '../server/db.js';
import {assert, id} from '../server/util.js';
import {starterCatalogSource, starterStores} from './starter-catalog.js';

assert(process.env.NODE_ENV === 'production' && process.env.SQL_CREATE_DATABASE === 'false',
  'Use an existing production database. Set NODE_ENV=production and SQL_CREATE_DATABASE=false.');
const adminEmail = z.email().parse(process.env.CATALOG_OWNER_EMAIL?.trim().toLowerCase());
const planOnly = process.argv.includes('--plan');
const passwords = planOnly ? {} : parse<Record<string, string>>(process.env.CATALOG_VENDOR_PASSWORDS);

try {
  const accounts = await transaction(async tx => {
    const [target] = await query('SELECT DB_NAME() AS name', {}, tx);
    assert(target?.name === process.env.SQL_DATABASE, 'The connected database does not match SQL_DATABASE.');
    const [admin] = await query("SELECT id FROM Users WHERE email=@email AND role='host_admin' AND verified=1",
      {email: adminEmail}, tx);
    assert(admin, 'The catalog administrator must be a verified host administrator.');

    const result: {store: string; email: string; action: 'create'|'created'|'unchanged'}[] = [];
    for (const store of starterStores) {
      const [vendor] = await query('SELECT id,ownerId,data FROM Vendors WITH(UPDLOCK,HOLDLOCK) WHERE slug=@slug',
        {slug: store.slug}, tx);
      assert(vendor && parse(vendor.data).catalogSource === starterCatalogSource,
        `No managed starter vendor found for ${store.name}.`);
      const [account] = await query(`
        SELECT u.id,u.role,u.verified,m.role AS membership FROM Users u WITH(UPDLOCK,HOLDLOCK)
        LEFT JOIN VendorMembers m ON m.userId=u.id AND m.vendorId=@vendor WHERE u.email=@email
      `, {vendor: vendor.id, email: store.email}, tx);
      if (account) {
        assert(account.id === vendor.ownerId && account.role === 'vendor_owner' && account.verified && account.membership === 'owner',
          `The login for ${store.name} is already in use by a different account.`);
        result.push({store: store.name, email: store.email, action: 'unchanged'});
        continue;
      }
      assert(vendor.ownerId === admin.id, `${store.name} is owned by another account.`);
      if (planOnly) {
        result.push({store: store.name, email: store.email, action: 'create'});
        continue;
      }
      const password = passwords[store.email];
      assert(typeof password === 'string' && password.length >= 24 && Buffer.byteLength(password) <= 72,
        `Supply a generated password for ${store.name}.`);
      const userId = id();
      const passwordHash = await bcrypt.hash(password, 12);
      await query(`
        INSERT INTO Users(id,email,name,role,verified,passwordHash) VALUES(@id,@email,@name,'vendor_owner',1,@passwordHash)
      `, {id: userId, email: store.email, name: `${store.name} Owner`, passwordHash}, tx);
      await query('UPDATE Vendors SET ownerId=@user WHERE id=@vendor', {user: userId, vendor: vendor.id}, tx);
      await query("UPDATE VendorMembers SET role='manager' WHERE vendorId=@vendor AND userId=@admin AND role='owner'",
        {vendor: vendor.id, admin: admin.id}, tx);
      await query("INSERT INTO VendorMembers(vendorId,userId,role) VALUES(@vendor,@user,'owner')",
        {vendor: vendor.id, user: userId}, tx);
      await query(`
        INSERT INTO AuditEvents(id,actorId,vendorId,action,resourceId)
        VALUES(@id,@admin,@vendor,'catalog.starter_vendor_owner',@user)
      `, {id: id(), admin: admin.id, vendor: vendor.id, user: userId}, tx);
      result.push({store: store.name, email: store.email, action: 'created'});
    }
    return result;
  });
  console.log(JSON.stringify({database: process.env.SQL_DATABASE, accounts}));
} finally {
  await closeDb();
}
