import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { query } from '../db.js';
import { id, token, hash, assert, AppError } from '../util.js';
import { clearInventorySessionCookie, csrfCookieName, inventorySessionValue, setInventoryCsrfCookie } from '../inventory-session.js';
import { membershipFailure } from './sign-in.js';
import { activateAlianzaStore, findAlianzaStore } from './alianza-store.js';
import { listProducts, saveProduct } from './marketplace.js';
import { storeUpload, uploadListingMedia } from '../gallery-media.js';
import { storeDigitalAsset, uploadDigitalAsset } from './digital.js';
import { paymentPolicy } from '../payments/runtime.js';
import { websiteCategories } from './website.js';

type VendorSession={userId:string;email:string;role:string;accountRole:string;status:string;expiresAt:Date};

const inventoryInput=z.object({
  name:z.string().trim().min(2).max(180),
  sku:z.string().trim().min(1).max(100),
  category:z.string().trim().min(1).max(60),
  description:z.string().trim().max(5000).default(''),
  price:z.string().regex(/^\d{1,12}(?:\.\d{1,4})?$/),
  stock:z.number().int().min(0).max(1000000),
  status:z.enum(['active','inactive'])
}).strict();
export const alianzaInventoryInput=inventoryInput;

async function readVendorSession(req: Request) {
  const raw=inventorySessionValue(req);
  assert(raw,'Your vendor session has expired.',401);
  const session=(await query<VendorSession>(`
    SELECT s.userId,s.expiresAt,s.accountRole,u.email,u.role,u.status
    FROM AlianzaVendorSessions s JOIN Users u ON u.id=s.userId
    WHERE s.sessionHash=@hash AND s.scope='alianza_vendor' AND s.revokedAt IS NULL
      AND s.expiresAt>SYSUTCDATETIME()
  `,{hash:hash(raw)}))[0];
  assert(session,'Your vendor session has expired.',401);
  assert(session.role===session.accountRole && session.status==='active','This account no longer has vendor access.',403);
  return session;
}

async function requireAlianzaStore(req:Request) {
  const vendor=await readVendorSession(req);
  const store=await findAlianzaStore(vendor.userId);
  assert(store?.status==='approved','Your store must be active to manage listings.',403);
  return {vendor,store};
}

export async function cleanupAlianzaVendorAuth() {
  await query('DELETE FROM SignInCodeChallenges WHERE expiresAt<DATEADD(day,-1,SYSUTCDATETIME())');
  await query('DELETE FROM AlianzaMagicTokens WHERE expiresAt<DATEADD(day,-1,SYSUTCDATETIME()) OR usedAt<DATEADD(day,-1,SYSUTCDATETIME())');
  await query('DELETE FROM AlianzaVendorSessions WHERE expiresAt<SYSUTCDATETIME() OR revokedAt<DATEADD(day,-1,SYSUTCDATETIME())');
  await query('DELETE FROM AlianzaEnrollmentAttempts WHERE createdAt<DATEADD(day,-1,SYSUTCDATETIME())');
}

export const alianzaVendor=Router();
alianzaVendor.use((_req,res,next)=>{res.set('Cache-Control','no-store');next();});

alianzaVendor.get('/inventory/session',async(req,res,next)=>{
  const csrf=req.cookies[csrfCookieName(req)] || token();
  setInventoryCsrfCookie(req,res,csrf);
  const botSiteKey=process.env.TURNSTILE_SECRET_KEY ? process.env.TURNSTILE_SITE_KEY || null : null;
  if (!inventorySessionValue(req)) return res.json({authenticated:false,csrf,botSiteKey,botRequired:!!process.env.TURNSTILE_SECRET_KEY});
  try {
    const vendor=await readVendorSession(req);
    const categories=(await websiteCategories()).filter(category=>category.visible);
    const store=await findAlianzaStore(vendor.userId);
    res.json({authenticated:true,email:vendor.email,csrf,botSiteKey,botRequired:!!process.env.TURNSTILE_SECRET_KEY,categories,store,currency:paymentPolicy().currency});
  } catch (error) {
    if (error instanceof AppError && (error.status===401||error.status===403)) {
      clearInventorySessionCookie(req,res);
      return res.json({authenticated:false,csrf,botSiteKey,botRequired:!!process.env.TURNSTILE_SECRET_KEY});
    }
    next(error);
  }
});

alianzaVendor.post('/inventory/store',async(req,res)=>{
  const vendor=await readVendorSession(req);
  try { res.json(await activateAlianzaStore(vendor.userId,vendor.email)); }
  catch (error) {
    if (!membershipFailure(error)) throw error;
    throw new AppError(503,'Alianza business profile is temporarily unavailable. Try again shortly.','alianza_profile_unavailable');
  }
});

alianzaVendor.get('/inventory/listings',async(req,res)=>{
  const {store}=await requireAlianzaStore(req);
  res.json({items:await listProducts('p.vendorId=@vendor',{vendor:store.id},true)});
});

alianzaVendor.post('/inventory/listings',async(req,res)=>{
  const {vendor,store}=await requireAlianzaStore(req);
  const {legacyItemId}=z.object({legacyItemId:z.uuid().optional()}).parse(req.body);
  if (legacyItemId) {
    const [legacy]=await query('SELECT id FROM AlianzaInventoryItems WHERE id=@id AND vendorId=@vendor',{id:legacyItemId,vendor:vendor.userId});
    assert(legacy,'Inventory item not found.',404);
  }
  res.status(201).json(await saveProduct(store,{...req.body,status:'pending_review'},undefined,legacyItemId));
});

alianzaVendor.put('/inventory/listings/:id',async(req,res)=>{
  const {store}=await requireAlianzaStore(req);
  const itemId=z.uuid().parse(req.params.id);
  res.json(await saveProduct(store,{...req.body,status:'pending_review'},itemId));
});

alianzaVendor.post('/inventory/listing-media',async(req,_res,next)=>{
  await requireAlianzaStore(req);
  next();
},uploadListingMedia,async(req,res)=>{
  const {store}=await requireAlianzaStore(req);
  res.json(await storeUpload(req.file,store.id));
});

alianzaVendor.post('/inventory/digital-assets',async(req,_res,next)=>{
  await requireAlianzaStore(req);
  next();
},uploadDigitalAsset,async(req,res)=>{
  const {store}=await requireAlianzaStore(req);
  res.json(await storeDigitalAsset(req.file,store.id));
});

alianzaVendor.post('/alianza-auth/logout',async(req,res)=>{
  const raw=inventorySessionValue(req);
  if (raw) await query(`
    UPDATE AlianzaVendorSessions SET revokedAt=COALESCE(revokedAt,SYSUTCDATETIME())
    WHERE sessionHash=@hash AND scope='alianza_vendor'
  `,{hash:hash(raw)});
  clearInventorySessionCookie(req,res);
  res.json({ok:true});
});

alianzaVendor.get('/inventory',async(req,res)=>{
  const vendor=await readVendorSession(req);
  const items=await query(`
    SELECT id,name,sku,category,description,CAST(price AS varchar(40)) AS price,stock,status,createdAt,updatedAt
    FROM AlianzaInventoryItems WHERE vendorId=@vendor ORDER BY updatedAt DESC,id
  `,{vendor:vendor.userId});
  res.json({items});
});

alianzaVendor.post('/inventory',async(req,res)=>{
  const vendor=await readVendorSession(req),item=inventoryInput.parse(req.body),itemId=id();
  assert((await query('SELECT slug FROM Categories WHERE slug=@category',{category:item.category})).length,'Choose a valid inventory category.');
  await query(`
    INSERT INTO AlianzaInventoryItems(id,vendorId,name,sku,category,description,price,stock,status)
    VALUES(@id,@vendor,@name,@sku,@category,@description,@price,@stock,@status)
  `,{id:itemId,vendor:vendor.userId,...item});
  res.status(201).json({id:itemId});
});

async function updateInventory(req: Request, res: Response) {
  const vendor=await readVendorSession(req),item=inventoryInput.parse(req.body);
  assert((await query('SELECT slug FROM Categories WHERE slug=@category',{category:item.category})).length,'Choose a valid inventory category.');
  const changed=await query(`
    UPDATE AlianzaInventoryItems SET name=@name,sku=@sku,category=@category,description=@description,
      price=@price,stock=@stock,status=@status,updatedAt=SYSUTCDATETIME()
    OUTPUT inserted.id WHERE id=TRY_CONVERT(uniqueidentifier,@id) AND vendorId=@vendor
  `,{id:req.params.id,vendor:vendor.userId,...item});
  assert(changed.length,'Inventory item not found.',404);
  res.json({ok:true});
}
alianzaVendor.put('/inventory/:id',updateInventory);
alianzaVendor.patch('/inventory/:id',updateInventory);
