import {paymentPolicy,paymentValue} from '../payments/runtime.js';
import {shippingSchema} from './shipping.js';
import {rentalRules, reservedRentalUnits} from './rentals.js';
import {approvedImage, cleanupUploads, galleryKeys, legacyGallery, mediaGalleryInput, prepareGallery, readGallery, saveGallery} from '../gallery-media.js';
import {galleryCover, shopPageSizeMax, shopPageSizeMin} from '../../shared/website-model.js';
import { Router } from 'express';
import { z } from 'zod';
import { parse as parseCsv } from 'csv-parse/sync';
import { resolveTxt, resolveCname } from 'node:dns/promises';
import { query, transaction, parse } from '../db.js';
import { vendorScope, admin, authenticated, audit } from '../auth.js';
import { id, token, hash, assert } from '../util.js';
import { minor, csvCell } from '../money.js';
import { config } from '../config.js';
import { stripeOnboarding, stripeClient, paypalApi, providerInfo } from '../payments/providers.js';
import {imageUpload,removeStoredImage,storeUploadedImage} from '../media.js';
import {homepageBannerUpdateSchema,homepageImage,normalizeHomepageBannerSettings} from '../homepage-banner.js';
const money=z.string().regex(/^\d{1,12}(\.\d{1,4})?$/);
const safeImage=z.string().max(1000).refine(v=>!v||approvedImage(v),'Use an uploaded image or an approved image source.');
const itemType = z.enum(['physical', 'service', 'digital', 'rental']);
const productSchema = z.object({
  name: z.string().min(2).max(180), description: z.string().max(10000),
  category: z.string().min(1).max(60), currency: z.string().regex(/^[A-Z]{3}$/),
  image: safeImage.default(''), images: z.array(safeImage.refine(Boolean)).max(12).optional(),
  media: mediaGalleryInput.optional(),
  itemType: itemType.optional(),
  status: z.enum(['draft', 'pending_review', 'published', 'archived']).default('draft'),
  version: z.string().optional(),
  data: z.object({
    weight: z.string().max(30).optional(),
    processingTime: z.string().max(100).optional(),
    returnPolicy: z.string().max(2000).optional(),
    rental: rentalRules.optional(),
    translations: z.object({
      es: z.object({
        name: z.string().trim().max(180).optional(),
        description: z.string().trim().max(10000).optional(),
        processingTime: z.string().trim().max(100).optional(),
        returnPolicy: z.string().trim().max(2000).optional(),
        variantLabels: z.record(z.string().max(100), z.string().trim().max(120)).optional()
      }).optional()
    }).optional(),
    collections: z.array(z.string().max(100)).max(20).optional()
  }).default({}),
  variants: z.array(z.object({
    id: z.uuid().optional(), sku: z.string().trim().min(1).max(100),
    label: z.string().trim().min(1).max(120), price: money, regularPrice: money.optional(),
    stock: z.number().int().min(0).max(1000000), image: safeImage.optional(),
    digitalAssetId: z.uuid().nullable().optional()
  })).min(1).max(100),
  removeVariantIds: z.array(z.uuid()).max(100).default([])
});

export async function listProducts(where="p.status='published' AND v.status='approved'", values: Record<string,unknown> = {}, seller = false) {
  const products = await query(`SELECT p.*,v.name AS vendorName,v.slug AS vendorSlug,v.paymentEligible,CONVERT(varchar(18),p.version,1) AS rowVersion,(SELECT AVG(CAST(rating AS decimal(3,2))) FROM Reviews r WHERE r.productId=p.id) AS rating,(SELECT COUNT(*) FROM Reviews r WHERE r.productId=p.id) AS reviewCount,CASE WHEN EXISTS(SELECT 1 FROM PromotedPlacements pp WHERE pp.productId=p.id AND pp.active=1 AND pp.startsAt<=SYSUTCDATETIME() AND pp.endsAt>SYSUTCDATETIME()) THEN 1 ELSE 0 END AS promoted FROM Products p JOIN Vendors v ON v.id=p.vendorId WHERE ${where} ORDER BY p.createdAt DESC`, values);
  if (!products.length) return [];
  const variants = await query(`
    SELECT pv.id,pv.productId,pv.sku,pv.label,CAST(pv.price AS varchar(32)) AS price,
      CAST(pv.regularPrice AS varchar(32)) AS regularPrice,pv.stock,pv.reserved,
      CASE WHEN p.itemType='digital' AND pv.digitalAssetId IS NOT NULL THEN 99
        WHEN p.itemType='digital' THEN 0 ELSE pv.stock-pv.reserved END AS available,pv.image
      ${seller ? ',pv.digitalAssetId,a.filename AS digitalFilename' : ''}
    FROM ProductVariants pv JOIN Products p ON p.id=pv.productId
    ${seller ? 'LEFT JOIN DigitalAssets a ON a.id=pv.digitalAssetId' : ''}
    WHERE pv.active=1 AND EXISTS(SELECT 1 FROM OPENJSON(@ids) j WHERE TRY_CONVERT(uniqueidentifier,j.value)=p.id)
    ORDER BY pv.displayOrder,pv.sku
  `, {ids: products.map(p => p.id)});
  const media = await readGallery(products.map(p=>p.id));
  return products.map(({gallery, ...p}) => {
    const images = parse<string[]>(gallery, []);
    const stored = media.filter(item=>item.listingId===p.id);
    const listingMedia = stored.length ? stored : legacyGallery(p.id,p.image,images);
    return {...p, version: p.rowVersion, data: parse(p.data),
      images: images.length ? images : p.image ? [p.image] : [],
      media: listingMedia, cover: galleryCover(listingMedia,p.image),
      variants: variants.filter(v => v.productId === p.id)};
  });
}

export async function saveProduct(vendor: any, body: unknown, productId?: string, newId?: string) {
  const p = productSchema.parse(body);
  const status = p.status === 'published' && !vendor.trusted ? 'pending_review' : p.status;
  for (const variant of p.variants) {
    assert(minor(variant.price, p.currency) >= 0n, 'Price cannot be negative.');
    if (variant.regularPrice) assert(minor(variant.regularPrice, p.currency) >= minor(variant.price, p.currency), 'Regular price must be at least the sale price.');
  }
  const savedProduct = await transaction(async tx => {
    const pid = productId || newId || id();
    const [existing] = productId ? await query(`
      SELECT itemType,image,gallery,data,CONVERT(varchar(18),version,1) AS version
      FROM Products WITH(UPDLOCK) WHERE id=@id AND vendorId=@vendor
    `, {id: pid, vendor: vendor.id}, tx) : [];
    if (productId) {
      assert(existing, 'Product not found.', 404);
      assert(p.version === existing.version, 'This product changed in another session. Reload before saving.', 409);
    }
    if (newId) {
      const [submitted] = await query('SELECT id FROM Products WITH(UPDLOCK,HOLDLOCK) WHERE id=@id',{id:newId},tx);
      assert(!submitted,'This item was already submitted. Reload your inventory to edit the listing.',409);
    }
    const type = p.itemType ?? existing?.itemType ?? 'physical';
    if (existing && type !== existing.itemType) {
      const [ordered] = await query('SELECT TOP 1 oi.id FROM OrderItems oi JOIN ProductVariants pv ON pv.id=oi.variantId WHERE pv.productId=@id', {id: pid}, tx);
      assert(!ordered, 'An item with orders cannot change type. Duplicate it to create a new listing.', 409);
    }

    const previousGallery = parse<string[]>(existing?.gallery, []);
    const imagePaths = [...new Set(p.images ?? [p.image, ...previousGallery.filter(path => path !== existing?.image)].filter(Boolean))];
    const stored = existing ? await readGallery([pid],tx) : [];
    const previousMedia = stored.length ? stored : legacyGallery(pid,existing?.image,previousGallery);
    const unchangedLegacy = existing && p.images === undefined && p.image === (existing.image || '');
    const requested = p.media ?? (unchangedLegacy ? previousMedia : [
      ...imagePaths.map((storageKey,position)=>({
        ...previousMedia.find(item=>item.storageKey===storageKey),
        storageKey,mediaType:'image' as const,isCover:position===0
      })),
      ...previousMedia.filter(item=>item.mediaType==='video').map(item=>({...item,isCover:false}))
    ]);
    const media = await prepareGallery(requested,previousMedia,vendor.id,pid,tx);
    const gallery = media.filter(item=>item.mediaType==='image').map(item=>item.storageKey);
    const cover = galleryCover(media);
    const retained = galleryKeys(media);
    const removedMedia = [...galleryKeys(previousMedia)].filter(value=>!retained.has(value));
    assert(type !== 'rental' || p.data.rental, 'Set the rental rate unit and duration limits.');
    const listing = {...p, data: {...p.data, ...(parse(existing?.data).catalogPreview ? {catalogPreview: true} : {})}, id: pid, vendor: vendor.id, status, type, gallery, image: cover === '/logo.svg' ? null : cover};
    if (existing) await query(`
      UPDATE Products SET name=@name,description=@description,category=@category,currency=@currency,
        image=@image,gallery=@gallery,itemType=@type,status=@status,data=@data,updatedAt=SYSUTCDATETIME()
      WHERE id=@id AND vendorId=@vendor
    `, listing, tx);
    else await query(`
      INSERT INTO Products(id,vendorId,name,description,category,currency,image,gallery,itemType,status,data)
      VALUES(@id,@vendor,@name,@description,@category,@currency,@image,@gallery,@type,@status,@data)
    `, listing, tx);

    await saveGallery(pid,media,tx);

    const [plan] = await query("SELECT TOP 1 id FROM Subscriptions WHERE vendorId=@vendor AND state IN ('active','trialing') AND (endsAt IS NULL OR endsAt>SYSUTCDATETIME())", {vendor: vendor.id}, tx);
    const limit = plan ? 1000 : 100;
    const [{count}] = await query("SELECT COUNT(*) AS count FROM Products WHERE vendorId=@vendor AND status<>'archived'", {vendor: vendor.id}, tx);
    assert(count <= limit, `Your current plan allows ${limit} active products. Archive a product or upgrade your plan.`);

    const saved = await query('SELECT id,label,sku,active,stock,digitalAssetId FROM ProductVariants WHERE productId=@id', {id: pid}, tx);
    const removed = new Set(p.removeVariantIds.map(value => value.toLowerCase()));
    const submitted = p.variants.filter(variant => variant.id).map(variant => variant.id!.toLowerCase());
    assert(new Set(submitted).size === submitted.length, 'A variant can only be submitted once.');
    for (const variantId of removed) {
      assert(!submitted.includes(variantId) && saved.some(variant => variant.id === variantId), 'Invalid variant removal.');
    }
    const keep = saved.filter(variant => variant.active && !removed.has(variant.id) && !submitted.includes(variant.id));
    const active = [...p.variants, ...keep];
    assert(active.length <= 100, 'Use at most 100 variants.');
    assert(new Set(active.map(variant => variant.label.toLowerCase())).size === active.length, 'Variant combinations must be unique.');
    assert(new Set(active.map(variant => variant.sku.toLowerCase())).size === active.length, 'Variant SKUs must be unique.');
    const previousVariants = new Map(saved.map(variant => [variant.id, variant]));
    const digitalAsset = (variant: z.infer<typeof productSchema>['variants'][number]) => {
      if (type !== 'digital') return null;
      const previous = previousVariants.get(variant.id?.toLowerCase());
      return (variant.digitalAssetId === undefined ? previous?.digitalAssetId : variant.digitalAssetId) || null;
    };
    const assetIds = [...new Set(p.variants.map(digitalAsset).filter(Boolean))];
    if (assetIds.length) {
      const assets = await query('SELECT id FROM DigitalAssets WHERE vendorId=@vendor AND id IN (SELECT TRY_CONVERT(uniqueidentifier,value) FROM OPENJSON(@ids))',
        {vendor: vendor.id, ids: assetIds}, tx);
      assert(assets.length === assetIds.length, 'Select a download file uploaded by your store.', 403);
    }
    for (const [displayOrder, variant] of p.variants.entries()) {
      const previous = previousVariants.get(variant.id?.toLowerCase());
      assert(!variant.id || previous?.active, 'Variant is invalid.', 409);
      const asset = digitalAsset(variant);
      if (type === 'digital' && ['published', 'pending_review'].includes(status)) {
        assert(asset, 'Upload a download file for each digital variant before publishing.');
      }
      if (variant.image?.startsWith('/gallery-media/')) {
        const [owned] = await query("SELECT id FROM GalleryUploads WHERE storageKey=@path AND vendorId=@vendor AND mediaType='image'",
          {path:variant.image,vendor:vendor.id},tx);
        assert(owned,'Use a variant photo from your own store.',403);
      }
      const values = {...variant, id: previous?.id || id(), product: pid, displayOrder,
        stock: type === 'digital' ? previous?.stock || 0 : variant.stock, regularPrice: variant.regularPrice || null, image: variant.image || null, asset};
      if (previous) {
        if (type === 'rental' && values.stock < previous.stock) {
          const booked = await reservedRentalUnits(previous.id, new Date(), null, tx);
          assert(values.stock >= booked, 'Rental stock cannot be lower than existing reservations.', 409);
        }
        const updated = await query(`
          UPDATE ProductVariants SET sku=@sku,label=@label,price=@price,regularPrice=@regularPrice,
            stock=@stock,image=@image,displayOrder=@displayOrder,digitalAssetId=@asset
          OUTPUT inserted.id WHERE id=@id AND productId=@product AND reserved<=@stock
        `, values, tx);
        assert(updated.length, 'Stock is below current reservations.', 409);
      } else await query(`
        INSERT INTO ProductVariants(id,productId,sku,label,price,regularPrice,stock,image,displayOrder,digitalAssetId)
        VALUES(@id,@product,@sku,@label,@price,@regularPrice,@stock,@image,@displayOrder,@asset)
      `, values, tx);
    }
    for (const variantId of removed) await query('UPDATE ProductVariants SET active=0 WHERE id=@id AND productId=@product', {id: variantId, product: pid}, tx);
    if (type === 'digital' && ['published', 'pending_review'].includes(status)) {
      assert(keep.every(variant => variant.digitalAssetId), 'Upload a download file for each digital variant before publishing.');
    }

    await query('INSERT INTO ModerationHistory(id,productId,state,reason) VALUES(@id,@product,@state,@reason)',
      {id: id(), product: pid, state: status, reason: 'Vendor submission'}, tx);
    return {id: pid, status, removedMedia};
  });
  await cleanupUploads(savedProduct.removedMedia).catch(error=>console.warn('Listing asset cleanup deferred:',error.code));
  return {id:savedProduct.id,status:savedProduct.status};
}
export const market=Router();
market.get('/products',async(req,res)=>{
 const q=z.object({
  q:z.string().max(100).optional(),category:z.string().max(60).optional(),vendor:z.string().max(80).optional(),
  sort:z.enum(['featured','new','price-low','price-high']).optional(),availability:z.string().optional(),itemType:itemType.optional(),
  min:z.coerce.number().min(0).optional(),max:z.coerce.number().min(0).optional(),
  page:z.coerce.number().int().min(1).max(10000).default(1),
  pageSize:z.coerce.number().int().min(shopPageSizeMin).max(shopPageSizeMax).optional()
 }).parse(req.query);
 let products=await listProducts("p.status='published' AND v.status='approved' AND (@search IS NULL OR p.name LIKE @search OR p.description LIKE @search OR JSON_VALUE(p.data,'$.translations.es.name') LIKE @search OR JSON_VALUE(p.data,'$.translations.es.description') LIKE @search OR v.name LIKE @search) AND (@category IS NULL OR p.category=@category) AND (@vendor IS NULL OR v.slug=@vendor) AND (@type IS NULL OR p.itemType=@type)",{search:q.q?`%${q.q}%`:null,category:q.category||null,vendor:q.vendor||null,type:q.itemType||null});
 products=products.filter(p=>(q.availability!=='in-stock'||p.variants.some((v:any)=>v.available>0))&&(q.min==null||Number(p.variants[0]?.price)>=q.min)&&(q.max==null||Number(p.variants[0]?.price)<=q.max));
 if(!q.sort||q.sort==='featured')products.sort((a,b)=>Number(b.promoted)-Number(a.promoted));
 if(q.sort==='price-low')products.sort((a,b)=>Number(a.variants[0]?.price)-Number(b.variants[0]?.price));if(q.sort==='price-high')products.sort((a,b)=>Number(b.variants[0]?.price)-Number(a.variants[0]?.price));
 const pageSize=q.pageSize??12;
 const pages=Math.ceil(products.length/pageSize);
 const page=q.pageSize===undefined?q.page:Math.min(q.page,pages||1);
 const start=(page-1)*pageSize;
 res.json({items:products.slice(start,start+pageSize),total:products.length,page,pages});
});
market.get('/products/popular',async(_req,res)=>{
  const [sales,views]=await Promise.all([
    query<{id:string}>(`
      SELECT TOP 8 p.id
      FROM Orders o JOIN VendorOrders vo ON vo.orderId=o.id
      JOIN OrderItems oi ON oi.vendorOrderId=vo.id JOIN ProductVariants pv ON pv.id=oi.variantId
      JOIN Products p ON p.id=pv.productId JOIN Vendors v ON v.id=p.vendorId
      WHERE o.createdAt>=DATEADD(day,-30,SYSUTCDATETIME()) AND vo.paymentState='paid'
        AND (@demo=1 OR o.provider<>'mock') AND p.status='published' AND v.status='approved'
        AND oi.quantity>oi.refundedQuantity AND oi.quantity>oi.cancelledQuantity
      GROUP BY p.id
      ORDER BY SUM(CONVERT(bigint,oi.quantity)-CASE WHEN oi.refundedQuantity>oi.cancelledQuantity
        THEN oi.refundedQuantity ELSE oi.cancelledQuantity END) DESC, p.id
    `,{demo:!config.production&&config.mock}),
    query<{id:string}>(`
      SELECT TOP 8 p.id
      FROM AnalyticsEvents e JOIN Products p ON p.id=e.productId JOIN Vendors v ON v.id=p.vendorId
      WHERE e.kind='product_view' AND e.createdAt>=DATEADD(day,-30,SYSUTCDATETIME())
        AND p.status='published' AND v.status='approved'
      GROUP BY p.id ORDER BY COUNT(DISTINCT e.sessionHash) DESC, p.id
    `)
  ]);
  const ids=[...new Set([...sales,...views].map(row=>row.id))];
  const products=ids.length ? await listProducts(`
    p.status='published' AND v.status='approved' AND p.id IN
      (SELECT CONVERT(uniqueidentifier,value) FROM OPENJSON(@ids))
  `,{ids}) : [];
  const byId=new Map(products.map(product=>[product.id,product]));
  res.json({
    bestSellers:sales.map(row=>byId.get(row.id)).filter(Boolean),
    mostViewed:views.map(row=>byId.get(row.id)).filter(Boolean)
  });
});
market.get('/products/:id',async(req,res)=>{const product=(await listProducts("p.id=TRY_CONVERT(uniqueidentifier,@id) AND p.status='published' AND v.status='approved'",{id:req.params.id}))[0];assert(product,'Product not found.',404);res.json({...product,reviews:await query('SELECT name,rating,body,createdAt FROM Reviews WHERE productId=@id ORDER BY createdAt DESC',{id:product.id})});});
market.get('/stores/:slug',async(req,res)=>{const v=(await query("SELECT v.id,v.name,v.slug,v.description,v.category,v.data,t.published FROM Vendors v LEFT JOIN StoreThemes t ON t.vendorId=v.id WHERE v.slug=@slug AND v.status='approved'",{slug:req.params.slug}))[0];assert(v,'Store not found.',404);res.json({...v,data:parse(v.data),theme:parse(v.published),products:await listProducts("p.vendorId=@id AND p.status='published'",{id:v.id})});});
market.post('/vendor/application',async(req,res)=>{
 const user=authenticated(req);const p=z.object({name:z.string().min(2).max(120),slug:z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).min(3).max(60),country:z.string().regex(/^[A-Z]{2}$/),category:z.string().max(60),description:z.string().max(2000),contact:z.string().min(5).max(200),acceptPolicies:z.literal(true)}).parse(req.body);
 assert(user.verified,'Verify your email before submitting a store application.');assert(!['www','admin','api','checkout','mail','support','assets','static'].includes(p.slug),'That store address is reserved.');
 const vendorId=await transaction(async tx=>{
  const existing=(await query("SELECT v.* FROM Vendors v JOIN VendorMembers m ON m.vendorId=v.id WHERE m.userId=@user AND m.role='owner'",{user:user.id},tx))[0];
  const vid=existing?.id||id();assert(!existing||['draft','changes_requested','rejected'].includes(existing.status),'This application has already been submitted.');
  if(existing)await query("UPDATE Vendors SET name=@name,slug=@slug,country=@country,category=@category,description=@description,data=@data,status='pending_review' WHERE id=@id",{...p,id:vid,data:{contact:p.contact}},tx);
  else {await query("INSERT INTO Vendors(id,ownerId,name,slug,country,category,description,status,data) VALUES(@id,@owner,@name,@slug,@country,@category,@description,'pending_review',@data)",{...p,id:vid,owner:user.id,data:{contact:p.contact}},tx);await query("INSERT INTO VendorMembers(vendorId,userId,role) VALUES(@vendor,@user,'owner')",{vendor:vid,user:user.id},tx);await query('INSERT INTO StoreThemes(vendorId) VALUES(@id)',{id:vid},tx);}
  await query("IF NOT EXISTS(SELECT 1 FROM PolicyAcceptances WHERE vendorId=@vendor AND userId=@user AND version='2026-01') INSERT INTO PolicyAcceptances(id,vendorId,userId,version) VALUES(@id,@vendor,@user,'2026-01')",{id:id(),vendor:vid,user:user.id},tx);
  await query("INSERT INTO VendorApplications(id,vendorId,state,actorId) VALUES(@id,@vendor,'pending_review',@user)",{id:id(),vendor:vid,user:user.id},tx);return vid;
 });res.json({id:vendorId});
});
market.get('/vendor/dashboard',async(req,res)=>{
 const vendor=await vendorScope(req);const canFulfill=['owner','manager','fulfillment'].includes(vendor.memberRole),canFinance=['owner','manager','finance'].includes(vendor.memberRole);const orders=await query("SELECT vo.*,o.createdAt,o.provider,CASE WHEN vo.paymentState='paid' THEN o.address ELSE '{}' END AS address FROM VendorOrders vo JOIN Orders o ON o.id=vo.orderId WHERE vo.vendorId=@vendor ORDER BY o.createdAt DESC",{vendor:vendor.id});
 const ledger=await query('SELECT account,currency,CAST(SUM(amount) AS varchar(40)) AS amount FROM LedgerEntries WHERE vendorId=@vendor GROUP BY account,currency',{vendor:vendor.id});
 res.json({vendor:{...vendor,data:parse(vendor.data)},products:await listProducts('p.vendorId=@vendor',{vendor:vendor.id},true),orders:(canFulfill||canFinance)?orders.map(o=>({...o,snapshot:parse(o.snapshot),address:canFulfill?parse(o.address):{}})):[],ledger:canFinance?ledger:[],accounts:await query('SELECT provider,externalId,chargesEnabled,payoutsEnabled FROM ProviderAccounts WHERE vendorId=@vendor',{vendor:vendor.id}),returns:canFulfill?await query('SELECT * FROM Returns WHERE vendorId=@vendor ORDER BY createdAt DESC',{vendor:vendor.id}):[],domains:await query('SELECT * FROM StoreDomains WHERE vendorId=@vendor',{vendor:vendor.id}),theme:parse((await query('SELECT draft FROM StoreThemes WHERE vendorId=@vendor',{vendor:vendor.id}))[0]?.draft),payouts:canFinance?await query('SELECT provider,currency,CAST(amount AS varchar(40)) AS amount,state,externalId,createdAt FROM Payouts WHERE vendorId=@vendor ORDER BY createdAt DESC',{vendor:vendor.id}):[],subscriptions:await query('SELECT [plan],state,endsAt FROM Subscriptions WHERE vendorId=@vendor',{vendor:vendor.id})});
});
market.post('/vendor/products',async(req,res)=>{const v=await vendorScope(req,true);const p=await saveProduct(v,req.body);await audit(req.user!.id,'product.create',p.id,{},v.id);res.json(p);});
market.put('/vendor/products/:id',async(req,res)=>{const v=await vendorScope(req,true);const p=await saveProduct(v,req.body,String(req.params.id));await audit(req.user!.id,'product.update',p.id,{},v.id);res.json(p);});
market.post('/vendor/products/:id/duplicate',async(req,res)=>{const v=await vendorScope(req,true);const p=(await listProducts('p.vendorId=@vendor AND p.id=TRY_CONVERT(uniqueidentifier,@id)',{vendor:v.id,id:req.params.id},true))[0];assert(p,'Product not found.',404);res.json(await saveProduct(v,{...p,image:p.image||'',name:`${p.name} (copy)`,status:'draft',variants:p.variants.map((variant:any)=>({...variant,id:undefined,sku:`${variant.sku.slice(0,93)}-${id().slice(0,6)}`,regularPrice:variant.regularPrice||undefined,image:variant.image||undefined,stock:0}))}));});
market.post('/vendor/products/bulk',async(req,res)=>{const v=await vendorScope(req,true);const p=z.object({ids:z.array(z.uuid()).min(1).max(100),action:z.enum(['archive','price']),price:money.optional()}).parse(req.body);if(p.action==='price')assert(p.price,'Enter a price.');await transaction(async tx=>{for(const productId of p.ids){assert((await query('SELECT id FROM Products WHERE id=@id AND vendorId=@vendor',{id:productId,vendor:v.id},tx)).length,'Product not found.',404);if(p.action==='archive')await query("UPDATE Products SET status='archived',updatedAt=SYSUTCDATETIME() WHERE id=@id",{id:productId},tx);else await query('UPDATE ProductVariants SET price=@price,regularPrice=CASE WHEN regularPrice<@price THEN NULL ELSE regularPrice END WHERE productId=@id',{id:productId,price:p.price},tx);}});res.json({ok:true});});
market.post('/vendor/media',imageUpload.single('file'),async(req,res)=>{const v=await vendorScope(req,true);assert(req.file,'Choose an image.');const image=await storeUploadedImage(req.file.buffer);await query('INSERT INTO ProductMedia(id,vendorId,path,alt,width,height) VALUES(@id,@vendor,@path,@alt,@width,@height)',{...image,vendor:v.id,alt:String(req.body.alt||'Product image').slice(0,200)});res.json({path:image.path});});
market.get('/vendor/import/template',async(req,res)=>{await vendorScope(req);res.type('text/csv').send('name,description,category,sku,price,stock,currency\nExample product,Product description,home,UNIQUE-SKU,25.00,10,USD\n');});
market.post('/vendor/import/preview',async(req,res)=>{const v=await vendorScope(req,true);const p=z.object({csv:z.string().max(1024*1024),mapping:z.record(z.string(),z.string()).optional(),duplicatePolicy:z.enum(['reject','skip','update']).default('reject')}).parse(req.body);const rows:any[]=parseCsv(p.csv,{columns:true,bom:true,skip_empty_lines:true,trim:true,max_record_size:20000});assert(rows.length<=2000,'Import at most 2,000 rows.');const seen=new Set<string>();const categories=(await query('SELECT slug FROM Categories')).map(c=>c.slug);const preview=[];
 for(let i=0;i<rows.length;i++){const raw=rows[i],r:Record<string,string>={};for(const key of ['name','description','category','sku','price','stock','currency'])r[key]=raw[p.mapping?.[key]||key]||'';const errors:string[]=[];if(!r.name||r.name.length>180)errors.push('Name is required (max 180).');if(!categories.includes(r.category))errors.push('Unknown category.');if(!/^[A-Z]{3}$/.test(r.currency))errors.push('Invalid currency.');if(!/^\d{1,12}(\.\d{1,4})?$/.test(r.price))errors.push('Invalid price.');if(!/^\d+$/.test(r.stock)||Number(r.stock)>1000000)errors.push('Invalid stock.');if(!r.sku||seen.has(r.sku))errors.push('Missing or duplicate SKU in file.');seen.add(r.sku);const existing=(await query('SELECT p.vendorId FROM ProductVariants pv JOIN Products p ON p.id=pv.productId WHERE pv.sku=@sku',{sku:r.sku}))[0];if(existing&&(existing.vendorId!==v.id||p.duplicatePolicy==='reject'))errors.push('SKU already exists.');preview.push({row:i+2,...r,errors,skip:!!existing&&p.duplicatePolicy==='skip'});}
 const digest=hash(JSON.stringify(p));const old=(await query('SELECT id,state FROM ImportJobs WHERE vendorId=@vendor AND hash=@hash',{vendor:v.id,hash:digest}))[0];if(old)return res.json({...old,rows:preview});const job=id();await query('INSERT INTO ImportJobs(id,vendorId,hash,data) VALUES(@id,@vendor,@hash,@data)',{id:job,vendor:v.id,hash:digest,data:{rows:preview,duplicatePolicy:p.duplicatePolicy}});res.json({id:job,rows:preview,state:'preview'});
});
market.post('/vendor/import/:id/confirm',async(req,res)=>{const v=await vendorScope(req,true);const result=await transaction(async tx=>{const job=(await query('SELECT * FROM ImportJobs WITH(UPDLOCK) WHERE id=TRY_CONVERT(uniqueidentifier,@id) AND vendorId=@vendor',{id:req.params.id,vendor:v.id},tx))[0];assert(job,'Import not found.',404);if(job.state==='complete')return {ok:true,replayed:true};const data=parse(job.data);assert(data.rows.every((r:any)=>!r.errors.length),'Correct row errors before importing.');for(const r of data.rows){if(r.skip)continue;const existing=(await query('SELECT pv.id,pv.productId,p.vendorId,pv.reserved FROM ProductVariants pv JOIN Products p ON p.id=pv.productId WHERE pv.sku=@sku',{sku:r.sku},tx))[0];if(existing){assert(existing.vendorId===v.id&&data.duplicatePolicy==='update','SKU conflict.',409);assert(Number(r.stock)>=existing.reserved,'Stock is below reservations.',409);await query('UPDATE ProductVariants SET price=@price,stock=@stock WHERE id=@id',{id:existing.id,price:r.price,stock:Number(r.stock)},tx);continue;}const pid=id();await query("INSERT INTO Products(id,vendorId,name,description,category,currency,status) VALUES(@id,@vendor,@name,@description,@category,@currency,'draft')",{...r,id:pid,vendor:v.id},tx);await query('INSERT INTO ProductVariants(id,productId,sku,price,stock) VALUES(@id,@product,@sku,@price,@stock)',{id:id(),product:pid,sku:r.sku,price:r.price,stock:Number(r.stock)},tx);}const plan=(await query("SELECT TOP 1 id FROM Subscriptions WHERE vendorId=@vendor AND state IN ('active','trialing') AND (endsAt IS NULL OR endsAt>SYSUTCDATETIME())",{vendor:v.id},tx))[0];const limit=plan?1000:100;const count=(await query("SELECT COUNT(*) AS n FROM Products WHERE vendorId=@vendor AND status<>'archived'",{vendor:v.id},tx))[0].n;assert(count<=limit,`Your plan allows ${limit} active products. Reduce the import or upgrade.`);await query("UPDATE ImportJobs SET state='complete' WHERE id=@id",{id:job.id},tx);return {ok:true,imported:data.rows.filter((r:any)=>!r.skip).length};});res.json(result);});
market.put('/vendor/theme',async(req,res)=>{const v=await vendorScope(req,true);assert(['owner','manager'].includes(v.memberRole),'Your role cannot manage store settings.',403);const p=z.object({name:z.string().min(2).max(120),accent:z.string().regex(/^#[0-9a-fA-F]{6}$/),logo:safeImage.optional(),banner:safeImage.optional(),mobileBanner:safeImage.optional(),about:z.string().max(5000),policies:z.string().max(5000),collections:z.array(z.object({name:z.string().max(80),category:z.string().max(60)})).max(12).default([]),publish:z.boolean().default(false)}).parse(req.body);await query('UPDATE StoreThemes SET draft=@draft,published=CASE WHEN @publish=1 THEN @draft ELSE published END,updatedAt=SYSUTCDATETIME() WHERE vendorId=@vendor',{vendor:v.id,draft:p,publish:p.publish});await audit(req.user!.id,p.publish?'theme.publish':'theme.save',v.id,{},v.id);res.json({ok:true});});
market.put('/vendor/shipping',async(req,res)=>{const v=await vendorScope(req,true);assert(['owner','manager'].includes(v.memberRole),'Your role cannot manage store settings.',403);const shipping=shippingSchema.parse(req.body);await query("UPDATE Vendors SET data=JSON_MODIFY(data,'$.shipping',JSON_QUERY(@shipping)) WHERE id=@id",{id:v.id,shipping});res.json({ok:true});});
market.post('/vendor/onboarding/:provider',async(req,res)=>{const v=await vendorScope(req,true);assert(v.memberRole==='owner','Only the store owner can manage payments.',403);assert(v.country,'Set your business country first.');const allowed=(paymentValue('SELLER_COUNTRIES')||'').split(',').map(c=>c.trim()).filter(Boolean);assert(!allowed.length||allowed.includes(v.country),'Lacuponera Digital does not support payment onboarding in this country.');const account=(await query('SELECT * FROM ProviderAccounts WHERE vendorId=@vendor AND provider=@provider',{vendor:v.id,provider:req.params.provider}))[0];let result;
 if(req.params.provider==='stripe')result=await stripeOnboarding(v.id,req.user!.email,v.country,account?.externalId);
 else if(req.params.provider==='paypal'){const referral=await paypalApi('/v2/customer/partner-referrals','POST',{tracking_id:v.id,partner_config_override:{return_url:`${config.origin}/vendor`},operations:[{operation:'API_INTEGRATION',api_integration_preference:{rest_api_integration:{integration_method:'PAYPAL',integration_type:'THIRD_PARTY',third_party_details:{features:['PAYMENT','REFUND','PARTNER_FEE']}}}}],products:['PPCP'],legal_consents:[{type:'SHARE_DATA_CONSENT',granted:true}]},`onboard:${v.id}`);result={id:v.id,url:referral.links?.find((l:any)=>l.rel==='action_url')?.href};}else assert(false,'Unsupported onboarding provider.');
 if(req.params.provider==='stripe'&&!account)await query('INSERT INTO ProviderAccounts(id,vendorId,provider,externalId) VALUES(@id,@vendor,@provider,@external)',{id:id(),vendor:v.id,provider:req.params.provider,external:result!.id});res.json(result);
});
market.post('/vendor/domains',async(req,res)=>{const v=await vendorScope(req,true);assert(['owner','manager'].includes(v.memberRole),'Your role cannot manage store settings.',403);const hostname=z.string().toLowerCase().regex(/^(?!.*\.\.)[a-z0-9](?:[a-z0-9.-]{1,250})\.[a-z]{2,63}$/).parse(req.body.hostname);assert(!hostname.endsWith('.local')&&!hostname.endsWith('.localhost'),'Use a public domain.');const challenge=token();const domainId=id();await query('INSERT INTO StoreDomains(id,vendorId,hostname,challenge) VALUES(@id,@vendor,@hostname,@challenge)',{id:domainId,vendor:v.id,hostname,challenge});res.json({id:domainId,hostname,record:`_lacuponera.${hostname}`,value:challenge,target:process.env.LACUPONERA_DIGITAL_EDGE_CNAME||'Configure LACUPONERA_DIGITAL_EDGE_CNAME before verification'});});
market.post('/vendor/domains/:id/verify',async(req,res)=>{const v=await vendorScope(req,true);assert(['owner','manager'].includes(v.memberRole),'Your role cannot manage store settings.',403);const domain=(await query('SELECT * FROM StoreDomains WHERE id=TRY_CONVERT(uniqueidentifier,@id) AND vendorId=@vendor',{id:req.params.id,vendor:v.id}))[0];assert(domain,'Domain not found.',404);const txt=await resolveTxt(`_lacuponera.${domain.hostname}`).catch(()=>[]);assert(txt.some(parts=>parts.join('')===domain.challenge),'The ownership TXT record has not propagated.');assert(process.env.LACUPONERA_DIGITAL_EDGE_CNAME,'DNS edge routing is not configured yet.',503);const cnames=await resolveCname(domain.hostname).catch(()=>[] as string[]);assert(cnames.includes(process.env.LACUPONERA_DIGITAL_EDGE_CNAME!),'The CNAME must point to the configured Lacuponera Digital edge.');await query("UPDATE StoreDomains SET state='verified_pending_tls',verifiedAt=SYSUTCDATETIME(),checkedAt=SYSUTCDATETIME() WHERE id=@id",{id:domain.id});res.json({state:'verified_pending_tls',message:'Ownership and routing verified. TLS must be provisioned and checked by the deployment operator before activation.'});});
market.delete('/vendor/domains/:id',async(req,res)=>{const v=await vendorScope(req,true);assert(['owner','manager'].includes(v.memberRole),'Your role cannot manage store settings.',403);await query("UPDATE StoreDomains SET state='detached',challenge=@challenge WHERE id=TRY_CONVERT(uniqueidentifier,@id) AND vendorId=@vendor",{id:req.params.id,vendor:v.id,challenge:token()});res.json({ok:true});});
market.post('/vendor/orders/:id/fulfill',async(req,res)=>{const v=await vendorScope(req);assert(['owner','manager','fulfillment'].includes(v.memberRole),'Your role cannot fulfill orders.',403);const p=z.object({state:z.enum(['accepted','packed','shipped','ready_pickup','delivered','collected']),carrier:z.string().max(100).default(''),tracking:z.string().max(200).default('')}).parse(req.body);await transaction(async tx=>{const o=(await query('SELECT * FROM VendorOrders WITH(UPDLOCK) WHERE id=TRY_CONVERT(uniqueidentifier,@id) AND vendorId=@vendor',{id:req.params.id,vendor:v.id},tx))[0];assert(o,'Order not found.',404);assert(o.paymentState==='paid','Only verified paid orders can be fulfilled.');assert(parse(o.snapshot).method!=='none','Use item fulfillment for services and digital products.',409);const transitions:Record<string,string[]>={unfulfilled:['accepted'],accepted:['packed'],packed:['shipped','ready_pickup'],shipped:['delivered'],ready_pickup:['collected']};assert(transitions[o.fulfillmentState]?.includes(p.state),'Invalid fulfillment transition.',409);if(p.state==='shipped'){assert(p.carrier&&p.tracking,'Enter a carrier and tracking reference.');await query("UPDATE OrderItems SET shippedQuantity=quantity-cancelledQuantity WHERE vendorOrderId=@id AND itemType='physical'",{id:o.id},tx);}await query('UPDATE VendorOrders SET fulfillmentState=@state WHERE id=@id',{id:o.id,state:p.state},tx);await query('INSERT INTO Shipments(id,vendorOrderId,carrier,tracking,state) VALUES(@id,@vo,@carrier,@tracking,@state)',{id:id(),vo:o.id,...p},tx);await query("INSERT INTO OutboxMessages(id,type,source,data) VALUES(@id,'tracking',@source,@data)",{id:id(),source:`tracking:${o.id}:${p.state}`,data:{orderId:o.orderId,...p}},tx);});await audit(req.user!.id,'fulfillment.update',String(req.params.id),p,v.id);res.json({ok:true});});
market.get('/vendor/statement.csv',async(req,res)=>{const v=await vendorScope(req);assert(['owner','manager','finance'].includes(v.memberRole),'Your role cannot export finances.',403);const rows=await query('SELECT createdAt,account,currency,CAST(amount AS varchar(40)) AS amount,source FROM LedgerEntries WHERE vendorId=@vendor ORDER BY createdAt',{vendor:v.id});res.attachment('lacuponera-digital-statement.csv').send(['date,account,currency,amount,reference',...rows.map(r=>[r.createdAt.toISOString(),r.account,r.currency,r.amount,r.source].map(csvCell).join(','))].join('\r\n'));});
market.get('/admin/dashboard',async(req,res)=>{const operator=admin(req,['host_admin','host_support','host_finance']);res.set('Cache-Control','no-store');const bannerSettings=normalizeHomepageBannerSettings((await query('SELECT * FROM HomepageBannerSettings WHERE id=1'))[0]);res.json({vendors:await query('SELECT id,name,slug,status,feedback,country,paymentEligible,trusted,createdAt FROM Vendors ORDER BY createdAt DESC'),products:await listProducts(operator.role==='host_admin'?"1=1":"p.status='pending_review'"),orders:(await query('SELECT id,createdAt,currency,paymentState,provider,snapshot,state FROM Orders ORDER BY createdAt DESC')).map(o=>({...o,snapshot:parse(o.snapshot)})),ledger:await query('SELECT account,currency,CAST(SUM(amount) AS varchar(40)) AS amount FROM LedgerEntries GROUP BY account,currency'),rules:await query('SELECT * FROM CommissionRules WHERE active=1'),providers:providerInfo(),audit:await query('SELECT TOP 50 action,resourceId,createdAt FROM AuditEvents ORDER BY createdAt DESC'),returns:await query('SELECT r.*,v.name AS vendorName FROM Returns r JOIN Vendors v ON v.id=r.vendorId ORDER BY r.createdAt DESC'),domains:await query('SELECT d.*,v.name AS vendorName FROM StoreDomains d JOIN Vendors v ON v.id=d.vendorId'),jobs:await query('SELECT type,state,COUNT(*) AS count FROM OutboxMessages GROUP BY type,state'),providerSettings:await query('SELECT * FROM ProviderSettings'),banners:await query('SELECT id,title,image,mobileImage,alt,href,startsAt,endsAt,active,displayOrder,durationSeconds,zoomEffect,CAST(zoomScale AS float) AS zoomScale FROM Banners ORDER BY displayOrder,id'),bannerSettings,launchReady:paymentPolicy().liveReady});});
market.post('/admin/vendors/:id/review',async(req,res)=>{const user=admin(req);const p=z.object({status:z.enum(['approved','rejected','changes_requested','suspended']),feedback:z.string().max(2000).default(''),trusted:z.boolean().default(false)}).parse(req.body);if(p.status!=='approved')assert(p.feedback,'Provide a reason or requested changes.');const v=(await query('SELECT * FROM Vendors WHERE id=TRY_CONVERT(uniqueidentifier,@id)',{id:req.params.id}))[0];assert(v,'Vendor not found.',404);await transaction(async tx=>{await query('UPDATE Vendors SET status=@status,feedback=@feedback,trusted=@trusted WHERE id=@id',{...p,id:v.id},tx);await query('INSERT INTO VendorApplications(id,vendorId,state,feedback,actorId) VALUES(@id,@vendor,@state,@feedback,@actor)',{id:id(),vendor:v.id,state:p.status,feedback:p.feedback,actor:user.id},tx);});await audit(user.id,'vendor.review',v.id,p,v.id);res.json({ok:true});});
market.post('/admin/products/:id/review', async (req, res) => {
  const user = admin(req);
  const p = z.object({status:z.enum(['published','draft','archived']),reason:z.string().max(2000)}).parse(req.body);
  const product = await transaction(async tx => {
    const [product] = await query('SELECT id,vendorId,itemType FROM Products WITH(UPDLOCK) WHERE id=TRY_CONVERT(uniqueidentifier,@id)', {id: req.params.id}, tx);
    assert(product, 'Product not found.', 404);
    if (product.itemType === 'digital' && p.status === 'published') {
      const variants = await query('SELECT digitalAssetId FROM ProductVariants WHERE productId=@id AND active=1', {id: product.id}, tx);
      assert(variants.length && variants.every(variant => variant.digitalAssetId), 'Each digital variant must have a file before publishing.');
    }
    await query('UPDATE Products SET status=@status,updatedAt=SYSUTCDATETIME() WHERE id=@id', {...p,id:product.id}, tx);
    await query('INSERT INTO ModerationHistory(id,productId,actorId,state,reason) VALUES(@id,@product,@actor,@state,@reason)',
      {id:id(),product:product.id,actor:user.id,state:p.status,reason:p.reason}, tx);
    return product;
  });
  await audit(user.id,'product.moderation',product.id,p,product.vendorId);
  res.json({ok:true});
});
market.post('/admin/commissions',async(req,res)=>{const u=admin(req,['host_admin','host_finance']);const p=z.object({vendorId:z.uuid().nullable(),category:z.string().max(60).nullable(),bps:z.number().int().min(0).max(10000)}).parse(req.body);await transaction(async tx=>{const old=await query('SELECT version FROM CommissionRules WITH(UPDLOCK) WHERE (vendorId=@vendorId OR (vendorId IS NULL AND @vendorId IS NULL)) AND (category=@category OR (category IS NULL AND @category IS NULL))',p,tx);await query('UPDATE CommissionRules SET active=0 WHERE (vendorId=@vendorId OR (vendorId IS NULL AND @vendorId IS NULL)) AND (category=@category OR (category IS NULL AND @category IS NULL))',p,tx);await query('INSERT INTO CommissionRules(id,vendorId,category,bps,version) VALUES(@id,@vendorId,@category,@bps,@version)',{...p,id:id(),version:Math.max(0,...old.map(r=>r.version))+1},tx);});await audit(u.id,'commission.update','rules',p);res.json({ok:true});});
market.post('/admin/invitations',async(req,res)=>{const u=admin(req);const email=z.email().parse(req.body.email).toLowerCase();const value=token();await query("INSERT INTO AccessTokens(id,tokenHash,purpose,email,expiresAt) VALUES(@id,@hash,'vendor_invite',@email,DATEADD(day,3,SYSUTCDATETIME()))",{id:id(),hash:hash(value),email});await query("INSERT INTO OutboxMessages(id,type,source,data) VALUES(@id,'email',@source,@data)",{id:id(),source:`invitation:${hash(value)}`,data:{to:email,subject:'You are invited to sell on Lacuponera Digital',text:`Register or sign in with ${email}, then accept: ${config.origin}/sell?invite=${value}`}});await audit(u.id,'vendor.invite',email);res.json({ok:true,...(config.demo?{link:`/sell?invite=${value}`}:{})});});
market.post('/invitations/accept',async(req,res)=>{const u=authenticated(req);await transaction(async tx=>{const t=(await query("UPDATE AccessTokens SET usedAt=SYSUTCDATETIME() OUTPUT inserted.id WHERE tokenHash=@hash AND purpose='vendor_invite' AND email=@email AND usedAt IS NULL AND expiresAt>SYSUTCDATETIME()",{hash:hash(z.string().min(30).parse(req.body.token)),email:u.email},tx))[0];assert(t,'Invitation is invalid, expired, used, or for another email.');await query('UPDATE Users SET verified=1 WHERE id=@id',{id:u.id},tx);});res.json({ok:true});});
market.post('/admin/coupons',async(req,res)=>{admin(req);const p=z.object({code:z.string().regex(/^[A-Z0-9_-]{3,40}$/),bps:z.number().int().min(1).max(10000),maxUses:z.number().int().positive().nullable(),vendorId:z.uuid().nullable(),endsAt:z.iso.datetime().nullable()}).parse(req.body);await query('INSERT INTO Coupons(code,bps,maxUses,vendorId,endsAt) VALUES(@code,@bps,@maxUses,@vendorId,@endsAt)',p);res.json({ok:true});});
market.post('/admin/banner-media',(req,_res,next)=>{admin(req);next();},imageUpload.single('file'),async(req,res)=>{const u=admin(req);assert(req.file,'Choose an image.');const image=await storeUploadedImage(req.file.buffer,{minWidth:400,minHeight:200,maxWidth:2400,maxHeight:1600});try{await query('INSERT INTO BannerMedia(id,path,alt,width,height,uploadedBy) VALUES(@id,@path,@alt,@width,@height,@user)',{...image,alt:String(req.body.alt||'Homepage banner').slice(0,200),user:u.id});}catch(error){await removeStoredImage(image.path);throw error;}await audit(u.id,'banner.media_upload',image.id,{path:image.path,width:image.width,height:image.height});res.status(201).json(image);});
market.put('/admin/homepage-banner',async(req,res)=>{
 const u=admin(req),p=homepageBannerUpdateSchema.parse(req.body);
 const previous=await query('SELECT image,mobileImage FROM Banners');
 await transaction(async tx=>{
  await query('UPDATE HomepageBannerSettings SET autoplay=@autoplay,loop=@loop,displayDurationSeconds=@displayDurationSeconds,transitionDurationMs=@transitionDurationMs,transitionEffect=@transitionEffect,updatedAt=SYSUTCDATETIME() WHERE id=1',p.settings,tx);
  for(const [displayOrder,slide] of p.slides.entries()){
   const values={...slide,mobileImage:slide.mobileImage||slide.image,displayOrder,zoomScale:String(slide.zoomScale)};
   if((await query('SELECT id FROM Banners WITH(UPDLOCK) WHERE id=@id',{id:slide.id},tx)).length)await query('UPDATE Banners SET title=@title,image=@image,mobileImage=@mobileImage,alt=@alt,href=@href,startsAt=@startsAt,endsAt=@endsAt,active=@active,displayOrder=@displayOrder,durationSeconds=@durationSeconds,zoomEffect=@zoomEffect,zoomScale=@zoomScale,updatedAt=SYSUTCDATETIME() WHERE id=@id',values,tx);
   else await query('INSERT INTO Banners(id,title,image,mobileImage,alt,href,startsAt,endsAt,active,displayOrder,durationSeconds,zoomEffect,zoomScale) VALUES(@id,@title,@image,@mobileImage,@alt,@href,@startsAt,@endsAt,@active,@displayOrder,@durationSeconds,@zoomEffect,@zoomScale)',values,tx);
  }
  await query('DELETE b FROM Banners b WHERE NOT EXISTS(SELECT 1 FROM OPENJSON(@ids) j WHERE TRY_CONVERT(uniqueidentifier,j.value)=b.id)',{ids:p.slides.map(slide=>slide.id)},tx);
 });
 const referenced=new Set(p.slides.flatMap(slide=>[slide.image,slide.mobileImage||slide.image]));
 for(const mediaPath of new Set(previous.flatMap(row=>[row.image,row.mobileImage]).filter(Boolean))){
  if(referenced.has(mediaPath))continue;
  const media=(await query('SELECT id FROM BannerMedia WHERE path=@path AND NOT EXISTS(SELECT 1 FROM Banners WHERE image=@path OR mobileImage=@path)',{path:mediaPath}))[0];
  if(media){await removeStoredImage(mediaPath);await query('DELETE FROM BannerMedia WHERE id=@id',{id:media.id});}
 }
 await audit(u.id,'homepage_banner.update','homepage',p);
 res.set('Cache-Control','no-store').json({ok:true});
});
market.post('/admin/banners',async(req,res)=>{const u=admin(req);const p=z.object({title:z.string().min(1).max(180),image:homepageImage,mobileImage:homepageImage.optional(),alt:z.string().min(1).max(200),href:z.string().regex(/^\/(?!\/)[a-zA-Z0-9/?=&_%#.-]*$/).max(500),startsAt:z.iso.datetime().nullable(),endsAt:z.iso.datetime().nullable()}).parse(req.body);if(p.startsAt&&p.endsAt)assert(p.startsAt<p.endsAt,'End must follow start.');const bid=id(),position=(await query('SELECT COALESCE(MAX(displayOrder),-1)+1 AS position FROM Banners'))[0].position;await query('INSERT INTO Banners(id,title,image,mobileImage,alt,href,startsAt,endsAt,displayOrder) VALUES(@id,@title,@image,@mobileImage,@alt,@href,@startsAt,@endsAt,@displayOrder)',{...p,id:bid,mobileImage:p.mobileImage||p.image,displayOrder:position});await audit(u.id,'banner.create',bid);res.json({id:bid});});
market.post('/admin/promotions',async(req,res)=>{admin(req);const p=z.object({productId:z.uuid(),startsAt:z.iso.datetime(),endsAt:z.iso.datetime()}).parse(req.body);assert(p.endsAt>p.startsAt,'End must follow start.');await query('INSERT INTO PromotedPlacements(id,productId,startsAt,endsAt) VALUES(@id,@productId,@startsAt,@endsAt)',{id:id(),...p});res.json({ok:true});});
market.post('/vendor/subscription',async(req,res)=>{const v=await vendorScope(req,true);assert(paymentValue('STRIPE_SUBSCRIPTION_PRICE_ID'),'Subscription billing is unavailable until a Stripe recurring price and webhook are configured.',503);assert(v.memberRole==='owner','Only the owner can manage subscriptions.',403);const existing=(await query("SELECT id FROM Subscriptions WHERE vendorId=@vendor AND state IN ('active','trialing')",{vendor:v.id}))[0];assert(!existing,'Your store already has an active subscription.');const session=await stripeClient().checkout.sessions.create({mode:'subscription',customer_email:req.user!.email,line_items:[{price:paymentValue('STRIPE_SUBSCRIPTION_PRICE_ID')!,quantity:1}],subscription_data:{metadata:{vendorId:v.id,plan:'growth'}},success_url:`${config.origin}/vendor?subscription=returned`,cancel_url:`${config.origin}/vendor`,metadata:{vendorId:v.id}},{idempotencyKey:`subscription:${v.id}:${new Date().toISOString().slice(0,10)}`});res.json({url:session.url});});
