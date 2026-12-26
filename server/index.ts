import {loadPaymentSettings} from './payments/settings.js';
import {withPaymentSettings,paymentPolicy} from './payments/runtime.js';
import {paymentSettings} from './services/payment-settings.js';
import {drafts} from './services/drafts.js';
import {digital} from './services/digital.js';
import express from 'express';
import {recovery} from './services/recovery.js';
import {storefrontHtml} from './seo.js';
import {websiteCategories, websiteRouter} from './services/website.js';
import {galleryFiles, galleryRouter} from './gallery-media.js';
import cookieParser from 'cookie-parser';
import {securityHeaders} from './security-headers.js';
import { rateLimit } from 'express-rate-limit';
import bcrypt from 'bcryptjs';
import path from 'node:path';
import { z } from 'zod';
import { config } from './config.js';
import { query, transaction, parse } from './db.js';
import { id,token,hash,assert,AppError } from './util.js';
import { session,signIn,register,authenticated,admin,vendorScope,getCart,audit } from './auth.js';
import {operations} from './services/operations.js';
import { market,listProducts } from './services/marketplace.js';
import { cartItems,quote,createCheckout,requireOrderAccess,orderDetails,applyCaptures,releaseOrder } from './services/checkout.js';
import {rentalCapacity, rentalSelection, rentalWindow} from './services/rentals.js';
import { demoCheckoutAvailable,provider,providerInfo } from './payments/providers.js';
import { requestReturn,prepareRefund,processRefund } from './services/returns.js';
import {normalizeHomepageBannerSettings} from './homepage-banner.js';
import {alianzaVendor} from './services/alianza-vendor.js';
import {startSignInResendMail} from './services/sign-in-mail.js';
import {signInCodes} from './services/sign-in.js';
import {csrfCookieName} from './inventory-session.js';
export const app=express();app.disable('x-powered-by');
app.use(securityHeaders(config.origin,config.production,process.env.APP_EMBED_ORIGINS));
app.get('/api/internal/tls/allow',async(req,res)=>{assert(['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress||''),'Local edge access only.',403);const domain=(await query("SELECT id FROM StoreDomains WHERE hostname=@host AND state IN ('verified_pending_tls','active','needs_attention') AND verifiedAt IS NOT NULL",{host:String(req.query.domain||'').toLowerCase()}))[0];assert(domain,'Domain is not approved for certificate provisioning.',403);res.sendStatus(200);});
app.use(async(req,res,next)=>{const hostname=req.hostname.toLowerCase();const allowed=new Set([new URL(config.origin).hostname,new URL(config.checkoutOrigin).hostname,...(!config.production?['localhost','127.0.0.1','[::1]']:[])]);if(allowed.has(hostname))return next();const mapping=(await query("SELECT vendorId FROM StoreDomains WHERE hostname=@host AND state='active' AND tlsVerifiedAt>DATEADD(day,-7,SYSUTCDATETIME())",{host:hostname}))[0];if(mapping){req.tenant=mapping.vendorId;return next();}if(process.env.BASE_DOMAIN&&hostname.endsWith(`.${process.env.BASE_DOMAIN}`)){const slug=hostname.slice(0,-process.env.BASE_DOMAIN.length-1);const v=(await query("SELECT id FROM Vendors WHERE slug=@slug AND status='approved'",{slug}))[0];if(v){req.tenant=v.id;return next();}}res.status(421).json({error:'This host is not configured for Lacuponera Digital.'});});
app.use('/api',async(_req,_res,next)=>{try{withPaymentSettings(await loadPaymentSettings(),()=>next());}catch(error){next(error);}});
app.post('/api/webhooks/:provider',express.raw({type:'application/json',limit:'1mb'}),async(req,res,next)=>{try{const name=String(req.params.provider);assert(['stripe','paypal'].includes(name),'Unsupported webhook.',404);const event=await provider(name).verifyWebhook(req.body,req.headers);await transaction(async tx=>{if((await query('SELECT id FROM WebhookEvents WITH(UPDLOCK,HOLDLOCK) WHERE provider=@provider AND externalId=@external',{provider:name,external:event.id},tx)).length)return;await query('INSERT INTO WebhookEvents(id,provider,externalId,data) VALUES(@id,@provider,@external,@data)',{id:id(),provider:name,external:event.id,data:event},tx);});res.json({received:true});}catch(e){next(e);}});
app.use(express.json({limit:'2mb'}));app.use(cookieParser());app.use(session);
app.use('/api',rateLimit({windowMs:60000,limit:500,standardHeaders:true,legacyHeaders:false}));
app.use('/api',(req,res,next)=>{
  if(['GET','HEAD','OPTIONS'].includes(req.method)) return next();
  const origin=req.get('origin');
  const allowed=[config.origin,config.checkoutOrigin,...(!config.production?['http://127.0.0.1:5173','http://localhost:3000','http://127.0.0.1:3000']:[])];
  if(origin&&!allowed.includes(origin)&&!(req.tenant&&origin===`https://${req.hostname}`)) return res.status(403).json({error:'Untrusted request origin.'});
  const csrf=req.cookies[csrfCookieName(req)];
  if(typeof csrf!=='string'||!csrf||req.get('x-csrf-token')!==csrf) return res.status(403).json({error:'Your session needs to be refreshed. Please reload.',code:'csrf'});
  next();
});
app.get('/api/health',async(_req,res)=>{await query('SELECT 1 AS ready');res.json({ok:true,database:'Microsoft SQL Server',mode:config.production?'production':'development'});});
app.get('/api/bootstrap',async(req,res)=>{const csrf=req.cookies.sw_csrf||token();res.cookie('sw_csrf',csrf,{httpOnly:true,secure:config.production,sameSite:'lax',path:'/'});res.set('Cache-Control','no-store');const cart=await getCart(req,res);const tenant=req.tenant?(await query('SELECT slug FROM Vendors WHERE id=@id',{id:req.tenant}))[0]?.slug:null;const bannerSettings=normalizeHomepageBannerSettings((await query('SELECT * FROM HomepageBannerSettings WHERE id=1'))[0]);
 const favorites=req.user ? await query<{productId:string}>(`
   SELECT w.productId FROM Wishlists w JOIN Products p ON p.id=w.productId JOIN Vendors v ON v.id=p.vendorId
   WHERE w.userId=@user AND p.status='published' AND v.status='approved' ORDER BY p.createdAt DESC,p.id
 `,{user:req.user.id}) : [];
 res.json({csrf,user:req.user||null,demo:config.demo,demoCheckout:demoCheckoutAvailable(),currency:paymentPolicy().currency,tenant,categories:(await websiteCategories()).filter(category=>category.visible),vendors:(await query("SELECT v.id,v.name,v.slug,v.description,v.category,v.data,t.published FROM Vendors v LEFT JOIN StoreThemes t ON t.vendorId=v.id WHERE v.status='approved' ORDER BY v.name")).map(v=>({...v,data:parse(v.data),theme:parse(v.published)})),providers:providerInfo(),cart:await cartItems(cart),savedProductIds:favorites.map(favorite=>favorite.productId),banners:await query("SELECT id,title,image,mobileImage,alt,href,displayOrder,durationSeconds,zoomEffect,CAST(zoomScale AS float) AS zoomScale FROM Banners WHERE active=1 AND (startsAt IS NULL OR startsAt<=SYSUTCDATETIME()) AND (endsAt IS NULL OR endsAt>SYSUTCDATETIME()) ORDER BY displayOrder,id"),bannerSettings,memberships:req.user?await query('SELECT v.id,v.name,v.slug,m.role FROM VendorMembers m JOIN Vendors v ON v.id=m.vendorId WHERE m.userId=@user',{user:req.user.id}):[]});});
const authLimit=rateLimit({windowMs:15*60000,limit:30,standardHeaders:true,legacyHeaders:false});
app.post('/api/auth/register',authLimit,async(req,res)=>{const p=z.object({name:z.string().min(2).max(120),email:z.email().max(254),password:z.string().min(12).max(128)}).parse(req.body);res.json(await register(p,res));});
app.post('/api/auth/login',authLimit,async(req,res)=>{const p=z.object({email:z.email(),password:z.string().max(128)}).parse(req.body);const u=(await query("SELECT id,passwordHash FROM Users WHERE email=@email AND status='active'",{email:p.email.toLowerCase()}))[0];assert(u&&await bcrypt.compare(p.password,u.passwordHash),'Email or password is incorrect.',401);await signIn(res,u.id);res.json({ok:true});});
app.post('/api/auth/logout',async(req,res)=>{if(req.cookies.sw_session)await query('DELETE FROM Sessions WHERE tokenHash=@hash',{hash:hash(req.cookies.sw_session)});res.clearCookie('sw_session');res.json({ok:true});});
app.post('/api/auth/demo',async(req,res)=>{assert(config.demo&&!config.production,'Demo sign-in is disabled.',404);const role=z.enum(['customer','vendor','vendor2','admin']).parse(req.body.role);const emails={customer:'customer@lacuponera-digital.test',vendor:'studio@lacuponera-digital.test',vendor2:'everyday@lacuponera-digital.test',admin:'admin@lacuponera-digital.test'};const u=(await query('SELECT id FROM Users WHERE email=@email',{email:emails[role]}))[0];assert(u,'Run the nonproduction seed first.',503);await signIn(res,u.id);res.json({ok:true});});
app.post('/api/auth/verify',async(req,res)=>{const value=z.string().min(30).max(100).parse(req.body.token);await transaction(async tx=>{const t=(await query("UPDATE AccessTokens SET usedAt=SYSUTCDATETIME() OUTPUT inserted.resourceId WHERE tokenHash=@hash AND purpose='verify_email' AND usedAt IS NULL AND expiresAt>SYSUTCDATETIME()",{hash:hash(value)},tx))[0];assert(t,'Verification link is invalid, expired or already used.');await query('UPDATE Users SET verified=1 WHERE id=@id',{id:t.resourceId},tx);});res.json({ok:true});});
app.get('/api/cart',async(req,res)=>res.json({items:await cartItems(await getCart(req,res))}));
app.post('/api/cart/items', async (req, res) => {
  const input = z.object({
    variantId:z.uuid(),quantity:z.number().int().min(0).max(99),rental:rentalSelection.optional(),
    increment:z.boolean().optional()
  }).parse(req.body);
  const cart = await getCart(req, res);
  await transaction(async tx => {
    const params = {cart, variant: input.variantId};
    let quantity = input.quantity;
    let selection = null;
    if (quantity) {
      const [variant] = await query(`
        SELECT CASE WHEN p.itemType='digital' THEN 99 ELSE pv.stock-pv.reserved END AS available,
          p.itemType,p.data,v.id AS vendorId
        FROM ProductVariants pv JOIN Products p ON p.id=pv.productId JOIN Vendors v ON v.id=p.vendorId
        WHERE pv.id=@variant AND pv.active=1 AND (p.itemType<>'digital' OR pv.digitalAssetId IS NOT NULL)
          AND p.status='published' AND v.status='approved'
          AND (@demo=1 OR COALESCE(JSON_VALUE(p.data,'$.catalogPreview'),'false')<>'true')
      `, {...params,demo:demoCheckoutAvailable()}, tx);
      assert(variant, 'This item is unavailable.', 404);
      assert(!req.tenant || req.tenant===variant.vendorId, 'This item belongs to another store.', 403);
      const [existing] = await query('SELECT quantity,rentalSelection FROM CartItems WITH(UPDLOCK,HOLDLOCK) WHERE cartId=@cart AND variantId=@variant', params, tx);
      if (input.increment && variant.itemType!=='rental') quantity += existing?.quantity??0;
      assert(variant.available>0, 'This option is out of stock.', 409);
      assert(quantity<=99 && variant.available>=quantity, 'Requested quantity is not available.', 409);
      if (variant.itemType === 'rental') {
        const period = rentalWindow(parse(variant.data).rental, input.rental ?? (parse(existing?.rentalSelection, null) || undefined));
        const available = await rentalCapacity(input.variantId, new Date(period.startsAt), new Date(period.endsAt), tx);
        assert(available >= quantity, 'Requested quantity is unavailable for these rental dates.', 409);
        selection = period;
      }
    }
    await query('DELETE FROM CartItems WHERE cartId=@cart AND variantId=@variant', params, tx);
    if (quantity) await query('INSERT INTO CartItems(cartId,variantId,quantity,rentalSelection) VALUES(@cart,@variant,@qty,@rental)',
      {...params, qty: quantity, rental: selection}, tx);
    await query('UPDATE Carts SET updatedAt=SYSUTCDATETIME() WHERE id=@id', {id:cart}, tx);
  });
  res.json({items: await cartItems(cart)});
});
const address=z.object({name:z.string().trim().min(2).max(120),email:z.email().max(254),line1:z.string().trim().min(4).max(200).optional(),line2:z.string().max(200).optional(),city:z.string().trim().min(2).max(100).optional(),region:z.string().trim().min(1).max(100).optional(),postal:z.string().trim().min(2).max(20).optional(),country:z.string().regex(/^[A-Z]{2}$/).optional()});
const quoteInput=z.object({address:address.optional(),shipping:z.record(z.string(),z.enum(['standard','express','pickup'])).optional(),coupon:z.string().max(40).optional(),variantId:z.uuid().optional()});
app.post('/api/checkout/quote',async(req,res)=>res.json(await quote(await getCart(req,res),quoteInput.parse(req.body))));
app.post('/api/checkout/demo',async(req,res)=>{
  assert(!req.tenant,'Continue to secure Lacuponera Digital checkout using cart handoff.');
  assert(demoCheckoutAvailable(),'Demo checkout is not available.',403);
  const input=quoteInput.strict().parse(req.body);
  const demo=await quote(await getCart(req,res),input,undefined,true);
  const {currency,requiresShipping,subtotal,discount,shipping,tax,total,coupon,taxConfigured}=demo;
  const groups=demo.groups.map(({vendorId,vendorName,method,methods,lines})=>({
    vendorId,vendorName,method,methods,
    lines:lines.map(({variantId,image,name,sku,label,translations,itemType,quantity,subtotal})=>({
      variantId,image,name,sku,label,translations,itemType,quantity,subtotal
    }))
  }));
  res.set('Cache-Control','no-store').json({
    demo:true,currency,requiresShipping,subtotal,discount,shipping,tax,total,coupon,taxConfigured,groups
  });
});
app.post('/api/checkout',async(req,res)=>{assert(!req.tenant,'Continue to secure Lacuponera Digital checkout using cart handoff.');assert(!demoCheckoutAvailable(),'Use demo checkout until live payments are available.',403);const p=quoteInput.extend({address,provider:z.enum(['stripe','paypal','mock']),accessToken:z.string().min(40).max(100),referral:z.string().max(50).optional()}).parse(req.body);const key=z.string().min(20).max(100).parse(req.get('idempotency-key'));res.json(await createCheckout(await getCart(req,res),req.user?.id||null,p,key));});
app.get('/api/orders/:id',async(req,res)=>res.json(await orderDetails(await requireOrderAccess(String(req.params.id),req.get('x-order-access'),req.user?.id))));
app.post('/api/orders/:id/reconcile',async(req,res)=>{const o=await requireOrderAccess(String(req.params.id),req.get('x-order-access'),req.user?.id);const attempt=(await query('SELECT * FROM PaymentAttempts WHERE orderId=@id',{id:o.id}))[0];assert(attempt?.providerId,'Payment has not been initialized.');const adapter=provider(o.provider);const captures=o.provider==='paypal'&&req.body.capture?await adapter.capture(attempt.providerId):await adapter.reconcile(attempt.providerId);await applyCaptures(o.id,o.provider,captures);res.json(await orderDetails(await requireOrderAccess(o.id,req.get('x-order-access'),req.user?.id)));});
app.post('/api/orders/:id/simulate',async(req,res)=>{assert(config.mock,'Payment simulation is disabled.',404);const o=await requireOrderAccess(String(req.params.id),req.get('x-order-access'),req.user?.id);assert(o.provider==='mock','This is not a mock order.');const p=z.object({outcome:z.enum(['success','failure','partial'])}).parse(req.body);if(p.outcome==='failure'){await releaseOrder(o.id,'failed');return res.json({state:'failed'});}const groups=await query('SELECT id,snapshot,paymentState FROM VendorOrders WHERE orderId=@id ORDER BY id',{id:o.id});const selected=p.outcome==='partial'?groups.slice(0,1):groups;const state=await applyCaptures(o.id,'mock',selected.filter(g=>g.paymentState!=='paid').map(g=>({vendorOrderId:g.id,externalId:`mock_capture_${g.id}`,amount:parse(g.snapshot).total,currency:o.currency,state:'paid'})));res.json({state});});
app.post('/api/orders/:id/returns',async(req,res)=>{const o=await requireOrderAccess(String(req.params.id),req.get('x-order-access'),req.user?.id);res.json(await requestReturn(o.id,z.object({itemId:z.uuid(),quantity:z.number().int().positive(),reason:z.string().min(5).max(2000)}).parse(req.body)));});
app.post('/api/orders/:id/reviews',async(req,res)=>{const o=await requireOrderAccess(String(req.params.id),req.get('x-order-access'),req.user?.id);const p=z.object({itemId:z.uuid(),rating:z.number().int().min(1).max(5),body:z.string().min(5).max(2000)}).parse(req.body);const item=(await query("SELECT oi.id,pv.productId FROM OrderItems oi JOIN VendorOrders vo ON vo.id=oi.vendorOrderId JOIN ProductVariants pv ON pv.id=oi.variantId WHERE oi.id=@id AND oi.orderId=@order AND vo.paymentState='paid'",{id:p.itemId,order:o.id}))[0];assert(item,'Only a verified purchase can be reviewed.');await query('INSERT INTO Reviews(id,productId,orderItemId,name,rating,body) VALUES(@id,@product,@item,@name,@rating,@body)',{id:id(),product:item.productId,item:item.id,name:parse(o.address).name,...p});res.json({ok:true});});
app.post('/api/vendor/returns/:id',async(req,res)=>{const v=await vendorScope(req);assert(['owner','manager','fulfillment'].includes(v.memberRole),'Your role cannot manage returns.',403);const state=z.enum(['approved','rejected','received']).parse(req.body.state);let disposition=z.enum(['restock','quarantine']).default('quarantine').parse(req.body.disposition);const r=(await query('SELECT r.*,oi.itemType FROM Returns r JOIN OrderItems oi ON oi.id=r.orderItemId WHERE r.id=TRY_CONVERT(uniqueidentifier,@id) AND r.vendorId=@vendor',{id:req.params.id,vendor:v.id}))[0];assert(r,'Return not found.',404);if(r.itemType==='digital'||r.itemType==='rental')disposition='quarantine';assert(({requested:['approved','rejected'],approved:['received']} as Record<string,string[]>)[r.state]?.includes(state),'Invalid return transition.');await transaction(async tx=>{const updated=await query('UPDATE Returns SET state=@state,stockDisposition=CASE WHEN @state=@received THEN @disposition ELSE stockDisposition END OUTPUT inserted.id WHERE id=@id AND state=@previous',{id:r.id,state,received:'received',disposition,previous:r.state},tx);assert(updated.length,'This return was updated by another staff member.',409);if(state==='received'&&disposition==='restock'){const item=(await query('SELECT variantId FROM OrderItems WHERE id=@id',{id:r.orderItemId},tx))[0];await query('UPDATE ProductVariants SET stock=stock+@quantity WHERE id=@id',{id:item.variantId,quantity:r.quantity},tx);await query('INSERT INTO InventoryMovements(id,variantId,quantity,reason,source) VALUES(@id,@variant,@quantity,@reason,@source)',{id:id(),variant:item.variantId,quantity:r.quantity,reason:'returned_to_stock',source:`return:${r.id}`},tx);}});res.json({ok:true});});
app.post('/api/admin/returns/:id/refund',async(req,res)=>{const u=admin(req,['host_admin','host_finance']);const rid=await prepareRefund(String(req.params.id));await processRefund(rid);await audit(u.id,'refund.process',rid);res.json({id:rid});});
app.get('/api/account',async(req,res)=>{const u=authenticated(req);res.json({orders:await query('SELECT id,currency,paymentState,createdAt,snapshot FROM Orders WHERE userId=@user ORDER BY createdAt DESC',{user:u.id}),wishlist:await listProducts("p.id IN (SELECT productId FROM Wishlists WHERE userId=@user) AND p.status='published'",{user:u.id}),points:(await query('SELECT COALESCE(SUM(points),0) AS points FROM LoyaltyTransactions WHERE userId=@user',{user:u.id}))[0].points,referral:(await query('SELECT code FROM Referrals WHERE userId=@user',{user:u.id}))[0]?.code||null});});
app.post('/api/account/wishlist',async(req,res)=>{const u=authenticated(req);const p=z.object({productId:z.uuid(),saved:z.boolean()}).parse(req.body);await transaction(async tx=>{await query('DELETE FROM Wishlists WHERE userId=@user AND productId=@product',{user:u.id,product:p.productId},tx);if(p.saved)await query('INSERT INTO Wishlists(userId,productId) VALUES(@user,@product)',{user:u.id,product:p.productId},tx);});res.json({ok:true});});
app.post('/api/account/referral',async(req,res)=>{const u=authenticated(req);assert(u.verified,'Verify your email first.');let ref=(await query('SELECT code FROM Referrals WHERE userId=@user',{user:u.id}))[0];if(!ref){ref={code:token().slice(0,10)};await query('INSERT INTO Referrals(id,userId,code) VALUES(@id,@user,@code)',{id:id(),user:u.id,code:ref.code});}res.json(ref);});
app.post('/api/cart/handoff',async(req,res)=>{
 const {variantId}=z.object({variantId:z.uuid().optional()}).parse(req.body??{});
 const cartId=await getCart(req,res);
 const value=token();
 const items=(await cartItems(cartId)).filter(item=>!variantId||item.variantId===variantId.toLowerCase());
 assert(items.length,'Your bag is empty.');
 await query("INSERT INTO AccessTokens(id,tokenHash,purpose,data,expiresAt) VALUES(@id,@hash,'cart_handoff',@data,DATEADD(minute,5,SYSUTCDATETIME()))",
   {id:id(),hash:hash(value),data:items.map(item=>({variantId:item.variantId,quantity:item.quantity,rental:item.rental}))});
 const search=new URLSearchParams({token:value});
 if (variantId) search.set('variant',variantId.toLowerCase());
 res.json({url:`${config.checkoutOrigin}/handoff?${search}`});
});
app.post('/api/cart/handoff/accept',async(req,res)=>{assert(!req.tenant,'Handoff must be accepted on the central checkout.');const cartId=await getCart(req,res);await transaction(async tx=>{const t=(await query("UPDATE AccessTokens SET usedAt=SYSUTCDATETIME() OUTPUT inserted.data WHERE tokenHash=@hash AND purpose='cart_handoff' AND usedAt IS NULL AND expiresAt>SYSUTCDATETIME()",{hash:hash(z.string().min(30).parse(req.body.token))},tx))[0];assert(t,'Handoff link is expired or already used.');for(const item of parse<any[]>(t.data,[])){await query('DELETE FROM CartItems WHERE cartId=@cart AND variantId=@variant',{cart:cartId,variant:item.variantId},tx);await query('INSERT INTO CartItems(cartId,variantId,quantity,rentalSelection) VALUES(@cart,@variant,@qty,@rental)',{cart:cartId,variant:item.variantId,qty:item.quantity,rental:item.rental||null},tx);}});res.json({ok:true});});
app.post('/api/cart/recovery-consent',async(req,res)=>{const p=z.object({consent:z.boolean(),email:z.email()}).parse(req.body);await query('UPDATE Carts SET consent=@consent,email=@email WHERE id=@id',{id:await getCart(req,res),...p});res.json({ok:true});});
app.use('/api',signInCodes,alianzaVendor);
app.use('/api',websiteRouter,galleryRouter);
app.use('/api',recovery);app.use('/api',operations);app.use('/api',drafts);
app.use('/api',digital);
app.use('/api',paymentSettings);app.use('/api',market);
app.use('/media',express.static(path.join(config.dataDir,'media'),{maxAge:'1y',immutable:true,setHeaders:res=>res.setHeader('X-Content-Type-Options','nosniff')}));
app.use('/gallery-media',galleryFiles);
app.get('/sitemap.xml',async(_req,res)=>{const stores=await query("SELECT slug FROM Vendors WHERE status='approved'");const products=await query("SELECT p.id FROM Products p JOIN Vendors v ON v.id=p.vendorId WHERE p.status='published' AND v.status='approved'");const urls=['/',...stores.map(s=>`/store/${s.slug}`),...products.map(p=>`/product/${p.id}`)];res.type('application/xml').send(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.map(u=>`<url><loc>${config.origin}${u}</loc></url>`).join('')}</urlset>`);});
app.get('/robots.txt',(_req,res)=>res.type('text').send(config.production?`User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /vendor\nDisallow: /checkout\nDisallow: /order/\nSitemap: ${config.origin}/sitemap.xml`:'User-agent: *\nDisallow: /'));
app.use('/api',(_req,res)=>res.status(404).json({error:'Endpoint not found.'}));
app.get('/',storefrontHtml);app.get('/product/:id',storefrontHtml);app.get('/store/:slug',storefrontHtml);
app.use(express.static(path.resolve('dist'),{index:false}));app.get('/{*path}',storefrontHtml);
app.use((error:any,req:express.Request,res:express.Response,_next:express.NextFunction)=>{if(res.headersSent)return _next(error);if(error.name==='MulterError')return res.status(400).json({error:req.path.endsWith('/vendor/digital-assets')?'Upload one PDF or ZIP up to 20 MB.':req.path.includes('listing-media')||req.path.includes('website/media')?'Upload one file within the configured media limit.':'Upload one image up to 6 MB.'});if(error instanceof z.ZodError)return res.status(400).json({error:error.issues.map(i=>`${i.path.join('.')}: ${i.message}`).join('; '),fields:error.issues});if(error instanceof AppError)return res.status(error.status).json({error:error.message,code:error.code});if([2601,2627].includes(error.number))return res.status(409).json({error:'That record already exists. Reload to see the latest state.'});console.error('Request failed:',error.code||error.name,error.message?.slice(0,400));res.status(500).json({error:'Something went wrong. Your data has been preserved; please try again.'});});
if(process.env.LACUPONERA_DIGITAL_TEST_IMPORT!=='true')app.listen(config.port,config.host,()=>{
  console.log(`Lacuponera Digital API: http://${config.host}:${config.port} (${config.production?'production':'development'})`);
  startSignInResendMail();
});
