import { Router, type Request, type Response } from 'express';
import { isIP } from 'node:net';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { config } from '../config.js';
import { query, transaction, type Db } from '../db.js';
import { id, token, hash, assert, AppError } from '../util.js';
import { AlianzaLookupUnavailable, isActiveAlianzaMember, normalizeAlianzaEmail, verifyTurnstile } from '../alianza.js';
import { alianzaMailState, deliverAlianzaResendMail } from './alianza-mail.js';
import { activateAlianzaStore, findAlianzaStore } from './alianza-store.js';
import { listProducts, saveProduct } from './marketplace.js';
import { storeUpload, uploadListingMedia } from '../gallery-media.js';
import { storeDigitalAsset, uploadDigitalAsset } from './digital.js';
import { paymentPolicy } from '../payments/runtime.js';
import { websiteCategories } from './website.js';

export const ALIANZA_GENERIC_RESPONSE='If this is an active Alianza email, a login link has been sent.';
export const ALIANZA_VENDOR_COOKIE='__Host-alianza_vendor_session';
export const ALIANZA_SESSION_SECONDS=90*24*60*60;
export const alianzaCookieOptions={
  httpOnly:true,secure:true,sameSite:'lax' as const,path:'/',maxAge:ALIANZA_SESSION_SECONDS*1000
};

type VendorSession={userId:string;email:string;role:string;status:string;expiresAt:Date};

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

function clearVendorCookie(res: Response) {
  res.clearCookie(ALIANZA_VENDOR_COOKIE,{httpOnly:true,secure:true,sameSite:'lax',path:'/'});
}

function requestIp(req: Request) {
  const remote=req.socket.remoteAddress || 'unknown';
  const loopback=['127.0.0.1','::1','::ffff:127.0.0.1'].includes(remote);
  const forwarded=loopback ? req.get('x-forwarded-for')?.split(',')[0]?.trim() : undefined;
  return forwarded && isIP(forwarded) ? forwarded : remote;
}

function membershipFailure(error: unknown) {
  if (error instanceof AlianzaLookupUnavailable) {
    console.warn('Alianza membership lookup unavailable:',error.reason);
    return true;
  }
  return false;
}

async function recordEnrollmentAttempt(email: string, remoteIp: string) {
  await transaction(async tx=>{
    const emailHash=hash(email),ipHash=hash(remoteIp || 'unknown');
    const [emailCount]=await query<{count:number}>(`
      SELECT COUNT(*) AS count FROM AlianzaEnrollmentAttempts WITH(UPDLOCK,HOLDLOCK)
      WHERE emailHash=@emailHash AND createdAt>DATEADD(minute,-15,SYSUTCDATETIME())
    `,{emailHash},tx);
    const [ipCount]=await query<{count:number}>(`
      SELECT COUNT(*) AS count FROM AlianzaEnrollmentAttempts WITH(UPDLOCK,HOLDLOCK)
      WHERE ipHash=@ipHash AND createdAt>DATEADD(minute,-15,SYSUTCDATETIME())
    `,{ipHash},tx);
    assert(emailCount.count<3 && ipCount.count<20,'Too many requests. Please wait before trying again.',429);
    await query('INSERT INTO AlianzaEnrollmentAttempts(id,emailHash,ipHash) VALUES(@id,@emailHash,@ipHash)',
      {id:id(),emailHash,ipHash},tx);
  });
}

async function issueMagicLink(email: string) {
  const raw=token(),tokenHash=hash(raw),passwordHash=await bcrypt.hash(token(),12);
  return transaction(async tx=>{
    let user=(await query<any>('SELECT id,email,role,status FROM Users WITH(UPDLOCK,HOLDLOCK) WHERE email=@email',{email},tx))[0];
    if (user && (user.role!=='vendor' || user.status!=='active')) return undefined;
    if (!user) {
      const userId=id();
      await query(`
        INSERT INTO Users(id,email,passwordHash,name,role,verified,status,source)
        VALUES(@id,@email,@passwordHash,'Alianza Vendor','vendor',1,'active','alianza_app')
      `,{id:userId,email,passwordHash},tx);
      user={id:userId,email,role:'vendor',status:'active'};
    }
    await query("UPDATE AlianzaMagicTokens SET usedAt=SYSUTCDATETIME() WHERE userId=@user AND purpose='vendor_login' AND usedAt IS NULL",
      {user:user.id},tx);
    await query(`
      INSERT INTO AlianzaMagicTokens(tokenHash,userId,purpose,expiresAt)
      VALUES(@tokenHash,@user,'vendor_login',DATEADD(minute,30,SYSUTCDATETIME()))
    `,{tokenHash,user:user.id},tx);
    const link=`${config.origin}/api/auth/verify?token=${raw}`;
    const messageId=id(),state=alianzaMailState();
    await query("INSERT INTO OutboxMessages(id,type,source,data,state) VALUES(@id,'email',@source,@data,@state)",{
      id:messageId,source:`alianza-login:${tokenHash}`,state,
      data:{to:email,subject:'Your Lacuponera Digital inventory login link',text:`Open your secure inventory login link: ${link}\n\nThis link expires in 30 minutes and can be used once.`}
    },tx);
    return state==='resend_pending' ? messageId : undefined;
  });
}

async function readVendorSession(req: Request, target?: Db) {
  const raw=req.cookies[ALIANZA_VENDOR_COOKIE];
  assert(typeof raw==='string' && /^[A-Za-z0-9_-]{43}$/.test(raw),'Your vendor session has expired.',401);
  const session=(await query<VendorSession>(`
    SELECT s.userId,s.expiresAt,u.email,u.role,u.status
    FROM AlianzaVendorSessions s JOIN Users u ON u.id=s.userId
    WHERE s.sessionHash=@hash AND s.scope='alianza_vendor' AND s.revokedAt IS NULL
      AND s.expiresAt>SYSUTCDATETIME()
  `,{hash:hash(raw)},target))[0];
  assert(session,'Your vendor session has expired.',401);
  assert(session.role==='vendor' && session.status==='active','This account no longer has vendor access.',403);
  return session;
}

async function requireAlianzaStore(req:Request) {
  const vendor=await readVendorSession(req);
  const store=await findAlianzaStore(vendor.userId);
  assert(store?.status==='approved','Your store must be active to manage listings.',403);
  return {vendor,store};
}

export async function cleanupAlianzaVendorAuth() {
  await query('DELETE FROM AlianzaMagicTokens WHERE expiresAt<DATEADD(day,-1,SYSUTCDATETIME()) OR usedAt<DATEADD(day,-1,SYSUTCDATETIME())');
  await query('DELETE FROM AlianzaVendorSessions WHERE expiresAt<SYSUTCDATETIME() OR revokedAt<DATEADD(day,-1,SYSUTCDATETIME())');
  await query('DELETE FROM AlianzaEnrollmentAttempts WHERE createdAt<DATEADD(day,-1,SYSUTCDATETIME())');
}

function verificationHeaders(res: Response) {
  res.set('Cache-Control','no-store');
  res.set('Referrer-Policy','no-referrer');
}

function redirectVerification(res: Response, error?: 'expired'|'unavailable') {
  verificationHeaders(res);
  res.redirect(303,error?`/inventory?auth_error=${error}`:'/inventory');
}

export const alianzaVendor=Router();
alianzaVendor.use((_req,res,next)=>{res.set('Cache-Control','no-store');next();});

alianzaVendor.post('/alianza-enroll',async(req,res)=>{
  const email=normalizeAlianzaEmail(req.body?.email);
  const remoteIp=requestIp(req);
  await recordEnrollmentAttempt(email,remoteIp);
  assert(await verifyTurnstile(req.body?.botToken,remoteIp),'Bot verification failed.',400);
  const local=(await query<any>('SELECT id,role,status FROM Users WHERE email=@email',{email}))[0];
  if (typeof local?.role==='string' && local.role.startsWith('host_')) throw new AppError(403,'Administrator accounts must use the standard sign-in.','admin_forbidden');
  if (local && (local.role!=='vendor' || local.status!=='active')) return res.json({message:ALIANZA_GENERIC_RESPONSE});
  let member=false;
  try { member=await isActiveAlianzaMember(email); }
  catch (error) {
    if (!membershipFailure(error)) throw error;
    return res.json({message:ALIANZA_GENERIC_RESPONSE});
  }
  const messageId=member ? await issueMagicLink(email) : undefined;
  res.json({message:ALIANZA_GENERIC_RESPONSE});
  if (messageId) {
    void deliverAlianzaResendMail(messageId).catch(()=>console.warn('Alianza Magic Link outbox send deferred.'));
  }
});

alianzaVendor.get('/auth/verify',async(req,res)=>{
  verificationHeaders(res);
  const raw=typeof req.query.token==='string' ? req.query.token : '';
  if (!/^[A-Za-z0-9_-]{43}$/.test(raw)) return redirectVerification(res,'expired');
  const tokenHash=hash(raw);
  const pending=(await query<any>(`
    SELECT t.userId,u.email,u.role,u.status FROM AlianzaMagicTokens t JOIN Users u ON u.id=t.userId
    WHERE t.tokenHash=@tokenHash AND t.purpose='vendor_login' AND t.usedAt IS NULL
      AND t.expiresAt>SYSUTCDATETIME()
  `,{tokenHash}))[0];
  if (!pending || pending.role!=='vendor' || pending.status!=='active') return redirectVerification(res,'expired');
  try {
    if (!await isActiveAlianzaMember(pending.email)) return redirectVerification(res,'expired');
  } catch (error) {
    if (membershipFailure(error)) return redirectVerification(res,'unavailable');
    throw error;
  }
  const sessionRaw=token();
  try {
    await transaction(async tx=>{
      const used=(await query<any>(`
        UPDATE AlianzaMagicTokens WITH(UPDLOCK,HOLDLOCK) SET usedAt=SYSUTCDATETIME()
        OUTPUT inserted.userId
        WHERE tokenHash=@tokenHash AND purpose='vendor_login' AND usedAt IS NULL
          AND expiresAt>SYSUTCDATETIME()
      `,{tokenHash},tx))[0];
      assert(used && used.userId===pending.userId,'Login link is invalid, expired or already used.');
      const user=(await query<any>('SELECT role,status FROM Users WITH(UPDLOCK,HOLDLOCK) WHERE id=@id',{id:used.userId},tx))[0];
      assert(user?.role==='vendor' && user.status==='active','This account no longer has vendor access.',403);
      await query(`
        INSERT INTO AlianzaVendorSessions(sessionHash,userId,scope,expiresAt)
        VALUES(@sessionHash,@user,'alianza_vendor',DATEADD(day,90,SYSUTCDATETIME()))
      `,{sessionHash:hash(sessionRaw),user:used.userId},tx);
    });
  } catch (error) {
    if (error instanceof AppError) return redirectVerification(res,'expired');
    throw error;
  }
  res.cookie(ALIANZA_VENDOR_COOKIE,sessionRaw,alianzaCookieOptions);
  redirectVerification(res);
});

alianzaVendor.get('/inventory/session',async(req,res,next)=>{
  const csrf=req.cookies.sw_csrf || token();
  res.cookie('sw_csrf',csrf,{httpOnly:true,secure:config.production,sameSite:'lax',path:'/'});
  const botSiteKey=process.env.TURNSTILE_SECRET_KEY ? process.env.TURNSTILE_SITE_KEY || null : null;
  if (!req.cookies[ALIANZA_VENDOR_COOKIE]) return res.json({authenticated:false,csrf,botSiteKey,botRequired:!!process.env.TURNSTILE_SECRET_KEY});
  try {
    const vendor=await readVendorSession(req);
    const categories=(await websiteCategories()).filter(category=>category.visible);
    const store=await findAlianzaStore(vendor.userId);
    res.json({authenticated:true,email:vendor.email,csrf,botSiteKey,botRequired:!!process.env.TURNSTILE_SECRET_KEY,categories,store,currency:paymentPolicy().currency});
  } catch (error) {
    if (error instanceof AppError && error.status===401) {
      clearVendorCookie(res);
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
  const raw=req.cookies[ALIANZA_VENDOR_COOKIE];
  if (typeof raw==='string') await query(`
    UPDATE AlianzaVendorSessions SET revokedAt=COALESCE(revokedAt,SYSUTCDATETIME())
    WHERE sessionHash=@hash AND scope='alianza_vendor'
  `,{hash:hash(raw)});
  clearVendorCookie(res);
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
