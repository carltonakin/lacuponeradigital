import {closeDb, parse, query, transaction} from '../server/db.js';
import {assert, id} from '../server/util.js';
import {catalogImage, starterCatalogSource, starterCategories, starterProductData, starterProducts, starterStores} from './starter-catalog.js';

assert(process.env.NODE_ENV === 'production' && process.env.SQL_CREATE_DATABASE === 'false',
  'Use an existing production database. Set NODE_ENV=production and SQL_CREATE_DATABASE=false.');
const email = process.env.CATALOG_OWNER_EMAIL?.trim().toLowerCase();
assert(email, 'Set CATALOG_OWNER_EMAIL to the existing production host administrator.');

try {
  const summary = await transaction(async tx => {
    const [target] = await query('SELECT DB_NAME() AS name', {}, tx);
    assert(target?.name === process.env.SQL_DATABASE, 'The connected database does not match SQL_DATABASE.');
    const [owner] = await query("SELECT id FROM Users WHERE email=@email AND role='host_admin' AND verified=1", {email}, tx);
    assert(owner, 'The catalog owner must be a verified host administrator.');
    const totals = {categoriesCreated: 0, vendorsCreated: 0, productsCreated: 0, existingProducts: 0};
    for (const [slug, name, image] of starterCategories) {
      const created = await query(`
        IF NOT EXISTS(SELECT 1 FROM Categories WITH(UPDLOCK,HOLDLOCK) WHERE slug=@slug)
          INSERT INTO Categories(slug,name,image) OUTPUT inserted.slug VALUES(@slug,@name,@image)
      `, {slug, name, image: catalogImage(image)}, tx);
      totals.categoriesCreated += created.length;
    }
    const vendors = new Map<string, string>();
    for (const store of starterStores) {
      const [existing] = await query('SELECT id,data FROM Vendors WITH(UPDLOCK,HOLDLOCK) WHERE slug=@slug', {slug: store.slug}, tx);
      if (existing) {
        assert(parse(existing.data).catalogSource === starterCatalogSource, `A different vendor already uses the slug ${store.slug}.`, 409);
        vendors.set(store.slug, existing.id);
        continue;
      }
      const vendorId = id();
      const data = {catalogSource: starterCatalogSource, catalogPreview: true, image: store.image,
        translations: {es: {description: store.descriptionEs}}};
      await query(`
        INSERT INTO Vendors(id,ownerId,name,slug,status,trusted,paymentEligible,category,description,data)
        VALUES(@id,@owner,@name,@slug,'approved',0,0,@category,@description,@data)
      `, {...store, id: vendorId, owner: owner.id, data}, tx);
      await query("INSERT INTO VendorMembers(vendorId,userId,role) VALUES(@vendor,@owner,'owner')", {vendor: vendorId, owner: owner.id}, tx);
      const theme = {name: store.name, accent: store.accent, banner: store.image, about: store.description};
      await query('INSERT INTO StoreThemes(vendorId,draft,published) VALUES(@vendor,@theme,@theme)', {vendor: vendorId, theme}, tx);
      vendors.set(store.slug, vendorId);
      totals.vendorsCreated++;
    }

    for (const product of starterProducts) {
      const sku = `LD-STARTER-${product.number}`;
      const vendor = vendors.get(product.store);
      const [existing] = await query(`
        SELECT p.vendorId,p.data FROM ProductVariants pv WITH(UPDLOCK,HOLDLOCK)
        JOIN Products p ON p.id=pv.productId WHERE pv.sku=@sku
      `, {sku}, tx);
      if (existing) {
        assert(existing.vendorId === vendor && parse(existing.data).catalogPreview, `A different product already uses SKU ${sku}.`, 409);
        totals.existingProducts++;
        continue;
      }
      const productId = id();
      await query(`
        INSERT INTO Products(id,vendorId,name,description,category,currency,status,image,gallery,data)
        VALUES(@id,@vendor,@name,@description,@category,'USD','published',@image,@gallery,@data)
      `, {...product, id: productId, vendor, gallery: [product.image], data: starterProductData(product, sku, true)}, tx);
      await query(`
        INSERT INTO ProductVariants(id,productId,sku,label,price,regularPrice,stock)
        VALUES(@id,@product,@sku,@label,@price,@regularPrice,@stock)
      `, {...product, id: id(), product: productId, sku}, tx);
      totals.productsCreated++;
    }
    return totals;
  });
  console.log(JSON.stringify({database: process.env.SQL_DATABASE, ...summary}));
} finally {
  await closeDb();
}
