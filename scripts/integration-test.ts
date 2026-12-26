import assert from 'node:assert/strict';
import {request as httpRequest} from 'node:http';
import {randomUUID} from 'node:crypto';
import {writeFile,mkdir} from 'node:fs/promises';
process.env.SQL_DATABASE=`LacuponeraDigitalTest_${Date.now()}`;
process.env.NODE_ENV='test';process.env.DEMO_AUTH_ENABLED='true';process.env.MOCK_PAYMENTS_ENABLED='true';process.env.LACUPONERA_DIGITAL_TEST_IMPORT='true';
await import('./migrate.js');await import('./seed.js');
const {app}=await import('../server/index.js');const {query,closeDb}=await import('../server/db.js');const {minor,percent}=await import('../server/money.js');
const {testWebsite, testShopPagination, testMixedGallery, testRepeatGalleryMigration}=await import('./website-gallery-check.js');
const {applyCaptures,releaseOrder}=await import('../server/services/checkout.js');
const server=app.listen(0,'127.0.0.1');await new Promise<void>(r=>server.on('listening',r));const port=(server.address() as any).port;const base=`http://127.0.0.1:${port}`;
const results:{name:string;status:string;detail?:string}[]=[];
async function test(name:string,fn:()=>Promise<void>){try{await fn();results.push({name,status:'passed'});console.log(`PASS ${name}`);}catch(e:any){results.push({name,status:'failed',detail:e.message});console.error(`FAIL ${name}: ${e.message}`);throw e;}}
class Client{jar=new Map<string,string>();csrf='';async call(path:string,body?:any,method?:string,headers:Record<string,string>={}){const response=await fetch(base+'/api'+path,{method:method||(body===undefined?'GET':'POST'),headers:{'Content-Type':'application/json','Origin':'http://localhost:5173','X-CSRF-Token':this.csrf,'Cookie':[...this.jar].map(([k,v])=>`${k}=${v}`).join('; '),...headers},body:body===undefined?undefined:JSON.stringify(body)});for(const value of response.headers.getSetCookie()){const pair=value.split(';')[0],index=pair.indexOf('=');this.jar.set(pair.slice(0,index),pair.slice(index+1));}const data=await response.json();return {status:response.status,data};}async boot(){const r=await this.call('/bootstrap');assert.equal(r.status,200,JSON.stringify(r.data));this.csrf=r.data.csrf;return r.data;}async as(role:string){await this.boot();const r=await this.call('/auth/demo',{role});assert.equal(r.status,200);return this.boot();}}
const guest=new Client(),vendor=new Client(),otherVendor=new Client(),admin=new Client();let products:any[],first:any,second:any,checkout:any,order:any,quote:any,returnId:string;
const address={name:'Checkout Test',email:'checkout@example.test',line1:'123 Test Street',city:'Test City',region:'CA',postal:'90210',country:'US'};const access=randomUUID()+randomUUID(),idem=randomUUID();
try{
 await test('SQL migrations apply and catalog bootstrap loads',async()=>{const b=await guest.boot();assert.equal(b.categories.length,6);assert.equal(b.vendors.length,3);const r=await guest.call('/products');assert.equal(r.status,200);products=r.data.items;assert.equal(products.length,12);first=products.find(p=>p.vendorSlug==='form-and-field'&&p.variants[0].available>0);second=products.find(p=>p.vendorSlug==='everyday-studio'&&p.variants[0].available>0);await vendor.as('vendor');await otherVendor.as('vendor2');await admin.as('admin');});
 await test('The host Items list includes published listings and the session identifies the signed-in account',async()=>{
   const account=await admin.boot();
   assert.equal(account.user.email,'admin@lacuponera-digital.test');
   assert.equal(account.user.role,'host_admin');
   const dashboard=await admin.call('/admin/dashboard');
   assert.equal(dashboard.status,200);
   assert.equal(dashboard.data.products.filter((product:any)=>product.status==='published').length,12);
   assert.ok(dashboard.data.products.some((product:any)=>product.id===first.id));
   assert.equal((await vendor.call('/admin/dashboard')).status,403);
 });
 await test('CSRF and unknown host protections reject unsafe requests',async()=>{assert.equal((await guest.call('/cart/items',{variantId:first.variants[0].id,quantity:1},'POST',{'X-CSRF-Token':''})).status,403);const status=await new Promise<number|undefined>((resolve,reject)=>{const r=httpRequest(base+'/api/health',{headers:{Host:'untrusted.example'}},res=>{res.resume();resolve(res.statusCode);});r.on('error',reject);r.end();});assert.equal(status,421);});
 await test('Guest two-vendor cart and exact discount/shipping quote',async()=>{for(const p of [first,second])assert.equal((await guest.call('/cart/items',{variantId:p.variants[0].id,quantity:1})).status,200);const r=await guest.call('/checkout/quote',{address,coupon:'WELCOME10'});assert.equal(r.status,200,JSON.stringify(r.data));quote=r.data;assert.equal(quote.groups.length,2);const subtotal=minor(first.variants[0].price)+minor(second.variants[0].price);assert.equal(minor(quote.subtotal),subtotal);assert.equal(minor(quote.discount),percent(subtotal,1000));assert.equal(minor(quote.total),subtotal-minor(quote.discount)+minor(quote.shipping)+minor(quote.tax));});
 await test('Checkout persists one parent order and replay is idempotent',async()=>{const body={address,provider:'mock',coupon:'WELCOME10',accessToken:access,total:'0.01',vendorId:randomUUID()};const a=await guest.call('/checkout',body,'POST',{'Idempotency-Key':idem});assert.equal(a.status,200,JSON.stringify(a.data));checkout=a.data;const b=await guest.call('/checkout',body,'POST',{'Idempotency-Key':idem});assert.equal(b.status,200,JSON.stringify(b.data));assert.equal(a.data.orderId,b.data.orderId);assert.equal((await query('SELECT COUNT(*) AS n FROM Orders WHERE idempotencyKey=@key',{key:idem}))[0].n,1);assert.equal((await query('SELECT COUNT(*) AS n FROM VendorOrders WHERE orderId=@id',{id:checkout.orderId}))[0].n,2);const r=await guest.call(`/orders/${checkout.orderId}`,undefined,undefined,{'X-Order-Access':access});order=r.data;assert.equal(order.total,quote.total);});
 await test('Scoped order access rejects guessed IDs and wrong access token',async()=>{assert.equal((await otherVendor.call(`/orders/${checkout.orderId}`)).status,403);assert.equal((await guest.call(`/orders/${checkout.orderId}`,undefined,undefined,{'X-Order-Access':'bad'})).status,403);});
 await test('Partial payment never marks the whole order paid',async()=>{const r=await guest.call(`/orders/${checkout.orderId}/simulate`,{outcome:'partial'},'POST',{'X-Order-Access':access});assert.equal(r.status,200,JSON.stringify(r.data));assert.equal(r.data.state,'partially_paid');const groups=await query('SELECT paymentState FROM VendorOrders WHERE orderId=@id',{id:checkout.orderId});assert.equal(groups.filter(g=>g.paymentState==='paid').length,1);});
 await test('Remaining captures consume stock once and produce a balanced ledger',async()=>{const r=await guest.call(`/orders/${checkout.orderId}/simulate`,{outcome:'success'},'POST',{'X-Order-Access':access});assert.equal(r.status,200,JSON.stringify(r.data));assert.equal(r.data.state,'paid');const before=(await query('SELECT COUNT(*) AS n FROM LedgerEntries'))[0].n;await guest.call(`/orders/${checkout.orderId}/simulate`,{outcome:'success'},'POST',{'X-Order-Access':access});assert.equal((await query('SELECT COUNT(*) AS n FROM LedgerEntries'))[0].n,before);assert.equal((await query('SELECT CAST(SUM(amount) AS varchar(40)) AS total FROM LedgerEntries WHERE orderId=@id',{id:checkout.orderId}))[0].total,'0.0000');assert.equal((await guest.call('/cart')).data.items.length,0);order=(await guest.call(`/orders/${checkout.orderId}`,undefined,undefined,{'X-Order-Access':access})).data;});
 await test('Vendor scopes block another seller’s data and mutations',async()=>{const a=(await vendor.call('/vendor/dashboard')).data,b=(await otherVendor.call('/vendor/dashboard')).data;assert(a.orders.every((o:any)=>o.vendorId===a.vendor.id));assert.equal((await otherVendor.call('/vendor/dashboard',undefined,undefined,{'X-Vendor-Id':a.vendor.id})).status,403);assert.equal((await otherVendor.call(`/vendor/products/${first.id}/duplicate`,{})).status,404);assert.equal((await vendor.call('/admin/dashboard')).status,403);assert.notEqual(a.vendor.id,b.vendor.id);});
 await test('Fulfillment validates transitions and stores shipment tracking',async()=>{const a=(await vendor.call('/vendor/dashboard')).data;const vo=a.orders[0];assert.equal((await vendor.call(`/vendor/orders/${vo.id}/fulfill`,{state:'shipped',carrier:'Test carrier',tracking:'TEST-001'})).status,409);for(const state of ['accepted','packed','shipped']){const r=await vendor.call(`/vendor/orders/${vo.id}/fulfill`,{state,carrier:'Test carrier',tracking:'TEST-001'});assert.equal(r.status,200,JSON.stringify(r.data));}assert.equal((await query('SELECT fulfillmentState FROM VendorOrders WHERE id=@id',{id:vo.id}))[0].fulfillmentState,'shipped');});
 await test('Return quantity is bounded and partial refund reverses historical ledger once',async()=>{const group=order.groups.find((g:any)=>g.vendorId===first.vendorId),item=group.lines[0];let r=await guest.call(`/orders/${checkout.orderId}/returns`,{itemId:item.id,quantity:1,reason:'Test return request'},'POST',{'X-Order-Access':access});assert.equal(r.status,200,JSON.stringify(r.data));returnId=r.data.id;r=await guest.call(`/orders/${checkout.orderId}/returns`,{itemId:item.id,quantity:1,reason:'Duplicate return request'},'POST',{'X-Order-Access':access});assert.equal(r.status,400);for(const state of ['approved','received'])assert.equal((await vendor.call(`/vendor/returns/${returnId}`,{state})).status,200);r=await admin.call(`/admin/returns/${returnId}/refund`,{});assert.equal(r.status,200,JSON.stringify(r.data));const before=(await query('SELECT COUNT(*) AS n FROM LedgerEntries'))[0].n;assert.equal((await admin.call(`/admin/returns/${returnId}/refund`,{})).status,200);assert.equal((await query('SELECT COUNT(*) AS n FROM LedgerEntries'))[0].n,before);assert.equal((await query('SELECT CAST(SUM(amount) AS varchar(40)) AS total FROM LedgerEntries WHERE orderId=@id',{id:checkout.orderId}))[0].total,'0.0000');assert.equal((await query('SELECT state FROM Returns WHERE id=@id',{id:returnId}))[0].state,'refunded');});
 await test('CSV preview reports cross-vendor SKU conflicts and confirmed import is idempotent',async()=>{let r=await otherVendor.call('/vendor/import/preview',{csv:`name,description,category,sku,price,stock,currency\nTest,Sample,home,${first.variants[0].sku},10.00,2,USD`,duplicatePolicy:'update'});assert.equal(r.status,200,JSON.stringify(r.data));assert(r.data.rows[0].errors.length);r=await vendor.call('/vendor/import/preview',{csv:'name,description,category,sku,price,stock,currency\nImported,Sample,home,TEST-IMPORT-1,19.99,3,USD',duplicatePolicy:'reject'});assert.equal(r.status,200,JSON.stringify(r.data));assert.equal(r.data.rows[0].errors.length,0);const path=`/vendor/import/${r.data.id}/confirm`;assert.equal((await vendor.call(path,{})).status,200);assert.equal((await vendor.call(path,{})).data.replayed,true);assert.equal((await query("SELECT COUNT(*) AS n FROM ProductVariants WHERE sku='TEST-IMPORT-1'"))[0].n,1);});
 await test('Payment failure preserves the cart and releases reserved inventory',async()=>{const c=new Client();await c.boot();await c.call('/cart/items',{variantId:second.variants[0].id,quantity:1});const accessToken=randomUUID()+randomUUID();const r=await c.call('/checkout',{address,provider:'mock',accessToken},'POST',{'Idempotency-Key':randomUUID()});assert.equal(r.status,200,JSON.stringify(r.data));assert.equal((await c.call(`/orders/${r.data.orderId}/simulate`,{outcome:'failure'},'POST',{'X-Order-Access':accessToken})).status,200);assert.equal((await c.call('/cart')).data.items.length,1);assert.equal((await query('SELECT reserved FROM ProductVariants WHERE id=@id',{id:second.variants[0].id}))[0].reserved,0);});
 await test('Concurrent checkout of the last item cannot oversell',async()=>{const p=products.find(p=>p.vendorSlug==='botanica'&&p.variants[0].available>0);await query('UPDATE ProductVariants SET stock=1,reserved=0 WHERE id=@id',{id:p.variants[0].id});const clients=[new Client(),new Client()];for(const c of clients){await c.boot();assert.equal((await c.call('/cart/items',{variantId:p.variants[0].id,quantity:1})).status,200);}const results=await Promise.all(clients.map(c=>c.call('/checkout',{address,provider:'mock',accessToken:randomUUID()+randomUUID()},'POST',{'Idempotency-Key':randomUUID()})));assert.equal(results.filter(r=>r.status===200).length,1,JSON.stringify(results));assert.equal(results.filter(r=>r.status===409).length,1);assert.equal((await query('SELECT reserved FROM ProductVariants WHERE id=@id',{id:p.variants[0].id}))[0].reserved,1);});
 await test('Expired reservation and late capture reconcile without overselling',async()=>{const c=new Client();await c.boot();await c.call('/cart/items',{variantId:second.variants[0].id,quantity:1});const accessToken=randomUUID()+randomUUID();const r=await c.call('/checkout',{address,provider:'mock',accessToken},'POST',{'Idempotency-Key':randomUUID()});assert.equal(r.status,200,JSON.stringify(r.data));const oid=r.data.orderId;await releaseOrder(oid);const g=(await query('SELECT id,snapshot FROM VendorOrders WHERE orderId=@id',{id:oid}))[0];const s=JSON.parse(g.snapshot);await applyCaptures(oid,'mock',[{vendorOrderId:g.id,externalId:`late_${g.id}`,amount:s.total,currency:'USD',state:'paid'}]);assert.equal((await query('SELECT paymentState FROM Orders WHERE id=@id',{id:oid}))[0].paymentState,'paid');assert.equal((await query('SELECT reserved FROM ProductVariants WHERE id=@id',{id:second.variants[0].id}))[0].reserved,0);});
 await test('Single-use cart handoff preserves server-owned seller attribution',async()=>{const c=new Client();await c.boot();await c.call('/cart/items',{variantId:second.variants[0].id,quantity:1});const r=await c.call('/cart/handoff',{});assert.equal(r.status,200);const token=new URL(r.data.url).searchParams.get('token');const target=new Client();await target.boot();assert.equal((await target.call('/cart/handoff/accept',{token})).status,200);assert.equal((await target.call('/cart')).data.items[0].vendorId,second.vendorId);assert.equal((await target.call('/cart/handoff/accept',{token})).status,400);});
 await test('Registration, verified invitation, application review and eligibility gates',async()=>{const c=new Client();await c.boot();const email='invited@example.test';let r=await admin.call('/admin/invitations',{email});assert.equal(r.status,200);const inviteToken=new URL(r.data.link,base).searchParams.get('invite');r=await c.call('/auth/register',{email,name:'New Test Seller',password:'Nonproduction-test-password-2026'});assert.equal(r.status,200,JSON.stringify(r.data));const verifyToken=new URL(r.data.verificationLink,base).searchParams.get('token');assert.equal((await c.call('/auth/verify',{token:verifyToken})).status,200);assert.equal((await c.call('/invitations/accept',{token:inviteToken})).status,200);assert.equal((await c.call('/invitations/accept',{token:inviteToken})).status,400);r=await c.call('/vendor/application',{name:'New Test Store',slug:'new-test-store',country:'US',category:'home',description:'Test independent shop',contact:'test@example.test',acceptPolicies:true});assert.equal(r.status,200,JSON.stringify(r.data));const vid=r.data.id;assert.equal((await admin.call(`/admin/vendors/${vid}/review`,{status:'approved',feedback:'Test approval',trusted:false})).status,200);const v=(await query('SELECT * FROM Vendors WHERE id=@id',{id:vid}))[0];assert.equal(v.paymentEligible,false);assert.equal(v.status,'approved');});

 await test('Provider disable stops new checkout while historical processing stays available',async()=>{let r=await admin.call('/admin/providers/mock',{enabled:false,currencies:['USD']});assert.equal(r.status,200,JSON.stringify(r.data));const c=new Client();await c.boot();await c.call('/cart/items',{variantId:second.variants[0].id,quantity:1});r=await c.call('/checkout',{address,provider:'mock',accessToken:randomUUID()+randomUUID()},'POST',{'Idempotency-Key':randomUUID()});assert.equal(r.status,503);assert.equal((await guest.call('/orders/'+checkout.orderId,undefined,undefined,{'X-Order-Access':access})).status,200);assert.equal((await admin.call('/admin/providers/mock',{enabled:true,currencies:['USD']})).status,200);});
 await test('Verified guest order can be linked only to its checkout email',async()=>{const customer=new Client();await customer.as('customer');assert.equal((await customer.call('/account/orders/'+checkout.orderId+'/claim',{},'POST',{'X-Order-Access':access})).status,403);const c=new Client();await c.boot();const r=await c.call('/auth/register',{name:'Checkout Test',email:address.email,password:'Verified-checkout-password-2026'});assert.equal(r.status,200,JSON.stringify(r.data));const verification=new URL(r.data.verificationLink,base).searchParams.get('token');assert.equal((await c.call('/auth/verify',{token:verification})).status,200);assert.equal((await c.call('/account/orders/'+checkout.orderId+'/claim',{},'POST',{'X-Order-Access':access})).status,200);assert.equal((await c.call('/orders/'+checkout.orderId)).status,200);});
 await test('Catalog staff cannot read order/customer/financial data or fulfill orders',async()=>{const staff=new Client();await staff.boot();let r=await staff.call('/auth/register',{name:'Catalog Staff',email:'catalog@example.test',password:'Catalog-staff-password-2026'});assert.equal(r.status,200);await staff.call('/auth/verify',{token:new URL(r.data.verificationLink,base).searchParams.get('token')});assert.equal((await vendor.call('/vendor/members',{email:'catalog@example.test',role:'catalog'})).status,200);r=await staff.call('/vendor/dashboard');assert.equal(r.status,200,JSON.stringify(r.data));assert.deepEqual(r.data.orders,[]);assert.deepEqual(r.data.ledger,[]);assert.deepEqual(r.data.returns,[]);const vo=(await vendor.call('/vendor/dashboard')).data.orders[0];assert.equal((await staff.call('/vendor/orders/'+vo.id+'/fulfill',{state:'delivered'})).status,403);assert.equal((await staff.call('/vendor/members',{email:'customer@lacuponera-digital.test',role:'manager'})).status,403);});
 await test('Personal loyalty redemption is idempotent and cannot be spent by another shopper',async()=>{const customer=new Client();const b=await customer.as('customer');const uid=b.user.id;await query('INSERT INTO LoyaltyTransactions(id,userId,points,source) VALUES(@id,@user,500,@source)',{id:randomUUID(),user:uid,source:'test:loyalty-grant'});const key=randomUUID();let r=await customer.call('/account/loyalty/redeem',{points:300,key});assert.equal(r.status,200,JSON.stringify(r.data));const code=r.data.code;assert.equal(r.data.amount,'3.00');r=await customer.call('/account/loyalty/redeem',{points:300,key});assert.equal(r.data.code,code);assert.equal(r.data.replayed,true);assert.equal((await customer.call('/account')).data.points,200);await customer.call('/cart/items',{variantId:second.variants[0].id,quantity:1});r=await customer.call('/checkout/quote',{address,coupon:code});assert.equal(r.status,200,JSON.stringify(r.data));assert.equal(r.data.discount,'3.00');const c=new Client();await c.boot();await c.call('/cart/items',{variantId:second.variants[0].id,quantity:1});assert.equal((await c.call('/checkout/quote',{address,coupon:code})).status,400);});
 await test('Signed webhook ingestion rejects tampering and durably deduplicates events',async()=>{process.env.STRIPE_SECRET_KEY='sk_test_nonproduction_signature_test';process.env.STRIPE_WEBHOOK_SECRET='whsec_nonproduction_signature_test';const Stripe=(await import('stripe')).default;const stripe=new Stripe(process.env.STRIPE_SECRET_KEY);const body=JSON.stringify({id:'evt_lacuponera_signature_test',object:'event',type:'test.no_external_processing',data:{object:{id:'test_resource'}}});const header=stripe.webhooks.generateTestHeaderString({payload:body,secret:process.env.STRIPE_WEBHOOK_SECRET});for(let i=0;i<2;i++){const r=await fetch(base+'/api/webhooks/stripe',{method:'POST',headers:{'Content-Type':'application/json','Stripe-Signature':header},body});assert.equal(r.status,200);}assert.equal((await query("SELECT COUNT(*) AS n FROM WebhookEvents WHERE externalId='evt_lacuponera_signature_test'"))[0].n,1);const invalid=await fetch(base+'/api/webhooks/stripe',{method:'POST',headers:{'Content-Type':'application/json','Stripe-Signature':header},body:body+' '});assert(invalid.status>=400);delete process.env.STRIPE_SECRET_KEY;delete process.env.STRIPE_WEBHOOK_SECRET;});
 await test('Verified reviews, publication moderation and optimistic product updates work',async()=>{const item=order.groups.find((g:any)=>g.vendorId===second.vendorId).lines[0];let r=await guest.call('/orders/'+checkout.orderId+'/reviews',{itemId:item.id,rating:5,body:'A verified test review.'},'POST',{'X-Order-Access':access});assert.equal(r.status,200,JSON.stringify(r.data));assert.equal((await guest.call('/products/'+second.id)).data.reviewCount,1);const dashboard=(await vendor.call('/vendor/dashboard')).data;const product=dashboard.products.find((p:any)=>p.id===first.id);const body={...product,image:product.image||'',variants:product.variants.map((v:any)=>({...v,regularPrice:v.regularPrice||undefined,image:v.image||undefined}))};r=await vendor.call('/vendor/products/'+product.id,body,'PUT');assert.equal(r.status,200,JSON.stringify(r.data));assert.equal((await vendor.call('/vendor/products/'+product.id,body,'PUT')).status,409);});
 await test('Recovery reminders honor consent and include scoped opt-out links',async()=>{const c=new Client();await c.boot();await c.call('/cart/items',{variantId:second.variants[0].id,quantity:1});await c.call('/cart/recovery-consent',{consent:true,email:'recovery@example.test'});const cartId=c.jar.get('sw_cart');await query('UPDATE Carts SET updatedAt=DATEADD(day,-2,SYSUTCDATETIME()) WHERE id=@id',{id:cartId});const {tick}=await import('../server/worker.js');await tick();const message=(await query('SELECT * FROM OutboxMessages WHERE source=@source',{source:'recovery:'+cartId}))[0];assert(message);assert.equal(message.state,'local_preview');const text=JSON.parse(message.data).text;const match=text.match(/unsubscribe\?token=([A-Za-z0-9_-]+)/);assert(match);assert.equal((await c.call('/cart/recovery-unsubscribe',{token:match[1]})).status,200);assert.equal((await query('SELECT consent FROM Carts WHERE id=@id',{id:cartId}))[0].consent,false);});
 await test('Server drafts persist across sessions, reject stale versions and stay vendor-scoped',async()=>{const r=await vendor.call('/vendor/drafts/new',{version:null,data:{name:'Unfinished shared draft',variants:[]}},'PUT');assert.equal(r.status,200,JSON.stringify(r.data));const version=r.data.version;assert.equal((await vendor.call('/vendor/drafts/new')).data.data.name,'Unfinished shared draft');assert.equal((await otherVendor.call('/vendor/drafts/new')).data.data,null);assert.equal((await vendor.call('/vendor/drafts/new',{version:null,data:{name:'Stale'}},'PUT')).status,409);assert.equal((await vendor.call('/vendor/drafts/new',{version,data:{name:'Updated draft'}},'PUT')).status,200);});
 await test('Upload signature checks reject disguised files and optimize valid images',async()=>{const headers={'Origin':'http://localhost:5173','X-CSRF-Token':vendor.csrf,'Cookie':[...vendor.jar].map(([k,v])=>`${k}=${v}`).join('; ')};const bad=new FormData();bad.set('file',new Blob(['<script>alert(1)</script>'],{type:'image/png'}),'fake.png');let r=await fetch(base+'/api/vendor/media',{method:'POST',headers,body:bad});assert.equal(r.status,400);const sharp=(await import('sharp')).default;const png=await sharp({create:{width:300,height:300,channels:3,background:'#245d47'}}).png().toBuffer();const good=new FormData();good.set('file',new Blob([new Uint8Array(png)],{type:'image/png'}),'test.png');r=await fetch(base+'/api/vendor/media',{method:'POST',headers,body:good});assert.equal(r.status,200,await r.clone().text());const result=await r.json();assert.match(result.path,/^\/media\/[a-f0-9-]+\.webp$/);const saved=await fetch(base+result.path);assert.equal(saved.status,200);assert.match(saved.headers.get('content-type')||'',/image\/webp/);});
 await test('Shipping zones match address and exact rates; unmatched addresses are rejected',async()=>{const original=(await otherVendor.call('/vendor/dashboard')).data.vendor.data.shipping;const shipping={standard:'6.00',express:false,freeOver:'1000.00',pickup:false,countries:[],zones:[{name:'West coast',countries:['US'],regions:['CA'],postalPrefixes:['90'],standard:'7.25',express:'15.00',freeOver:'1000.00',estimate:'2–4 days'}]};assert.equal((await otherVendor.call('/vendor/shipping',shipping,'PUT')).status,200);const c=new Client();await c.boot();await c.call('/cart/items',{variantId:second.variants[0].id,quantity:1});const r=await c.call('/checkout/quote',{address});assert.equal(r.status,200,JSON.stringify(r.data));assert.equal(r.data.shipping,'7.25');assert.equal((await c.call('/checkout/quote',{address:{...address,postal:'10001',region:'NY'}})).status,400);assert.equal((await otherVendor.call('/vendor/shipping',{standard:'6.00',express:'14.00',freeOver:'100.00',pickup:false,countries:[],...original},'PUT')).status,200);});
 await test('Partial shipments and pre-shipment cancellation enforce remaining quantities',async()=>{const c=new Client();await c.boot();await c.call('/cart/items',{variantId:second.variants[0].id,quantity:2});const accessToken=randomUUID()+randomUUID();let r=await c.call('/checkout',{address,provider:'mock',accessToken},'POST',{'Idempotency-Key':randomUUID()});assert.equal(r.status,200,JSON.stringify(r.data));const oid=r.data.orderId;await c.call(`/orders/${oid}/simulate`,{outcome:'success'},'POST',{'X-Order-Access':accessToken});const order=(await c.call(`/orders/${oid}`,undefined,undefined,{'X-Order-Access':accessToken})).data,group=order.groups[0],item=group.lines[0];for(const state of ['accepted','packed'])assert.equal((await otherVendor.call(`/vendor/orders/${group.id}/fulfill`,{state})).status,200);const key=randomUUID(),body={key,carrier:'Fixture carrier',tracking:'PART-001',items:[{itemId:item.id,quantity:1}]};r=await otherVendor.call(`/vendor/orders/${group.id}/shipments`,body);assert.equal(r.status,200,JSON.stringify(r.data));assert.equal((await query('SELECT fulfillmentState FROM VendorOrders WHERE id=@id',{id:group.id}))[0].fulfillmentState,'partially_shipped');assert.equal((await otherVendor.call(`/vendor/orders/${group.id}/shipments`,body)).status,200);assert.equal((await otherVendor.call(`/vendor/orders/${group.id}/shipments`,{...body,key:randomUUID(),items:[{itemId:item.id,quantity:2}]})).status,409);const cancel={key:randomUUID(),itemId:item.id,quantity:1,reason:'Customer changed their mind before dispatch'};r=await otherVendor.call(`/vendor/orders/${group.id}/cancel-item`,cancel);assert.equal(r.status,200,JSON.stringify(r.data));assert.equal((await otherVendor.call(`/vendor/orders/${group.id}/cancel-item`,cancel)).status,200);assert.equal((await otherVendor.call(`/vendor/orders/${group.id}/cancel-item`,{...cancel,key:randomUUID()})).status,409);assert.equal((await admin.call(`/admin/returns/${r.data.returnId}/refund`,{})).status,200);});
 await test('Dispute balance fixtures deduplicate and preserve a balanced append-only journal',async()=>{const {applyVerifiedDispute}=await import('../server/services/disputes.js');await query("INSERT INTO PaymentTransactions(id,orderId,provider,externalId,kind,currency,amount,state,data) VALUES(@id,@order,'stripe','pi_dispute_fixture','capture','USD',@amount,'succeeded',@data)",{id:randomUUID(),order:checkout.orderId,amount:order.total,data:{sourceCharge:'ch_dispute_fixture'}});const d={provider:'stripe' as const,externalId:'dp_fixture',captureId:'ch_dispute_fixture',currency:'USD',amount:'10.00',state:'needs_response',balanceTransactions:[{id:'txn_dispute_debit_fixture',currency:'USD',amount:'-10.00',fee:'1.50',net:'-11.50'}]};await applyVerifiedDispute(d);await applyVerifiedDispute(d);assert.equal((await query("SELECT COUNT(*) AS n FROM LedgerEntries WHERE source='dispute_balance:stripe:txn_dispute_debit_fixture'"))[0].n,3);await applyVerifiedDispute({...d,state:'won',balanceTransactions:[...d.balanceTransactions,{id:'txn_dispute_credit_fixture',currency:'USD',amount:'10.00',fee:'0.00',net:'10.00'}]});assert.equal((await query("SELECT CAST(SUM(amount) AS varchar(40)) AS n FROM LedgerEntries WHERE source LIKE 'dispute_balance:%'"))[0].n,'0.0000');assert.equal((await query("SELECT state FROM Disputes WHERE externalId='dp_fixture'"))[0].state,'won');});
 await test('CSV confirmed imports cannot bypass subscription entitlements',async()=>{const filler=Array.from({length:100},()=>randomUUID());for(const pid of filler)await query("INSERT INTO Products(id,vendorId,name,category,currency,status) VALUES(@id,@vendor,'Plan limit fixture','home','USD','draft')",{id:pid,vendor:first.vendorId});let r=await vendor.call('/vendor/import/preview',{csv:'name,description,category,sku,price,stock,currency\nOver limit,Fixture,home,TEST-OVER-LIMIT,10.00,1,USD',duplicatePolicy:'reject'});assert.equal(r.status,200);r=await vendor.call(`/vendor/import/${r.data.id}/confirm`,{});assert.equal(r.status,400,JSON.stringify(r.data));assert.equal((await query("SELECT COUNT(*) AS n FROM ProductVariants WHERE sku='TEST-OVER-LIMIT'"))[0].n,0);for(const pid of filler)await query("UPDATE Products SET status='archived' WHERE id=@id",{id:pid});});
 await test('Mixed currency checkout is rejected and analytics require explicit consent',async()=>{const c=new Client();await c.boot();await c.call('/cart/items',{variantId:first.variants[0].id,quantity:1});await c.call('/cart/items',{variantId:second.variants[0].id,quantity:1});await query("UPDATE Products SET currency='JMD' WHERE id=@id",{id:second.id});assert.equal((await c.call('/checkout/quote',{address})).status,400);await query("UPDATE Products SET currency='USD' WHERE id=@id",{id:second.id});assert.equal((await c.call('/analytics/event',{kind:'checkout_start',consent:false})).status,400);assert.equal((await c.call('/analytics/event',{kind:'checkout_start',consent:true})).status,200);assert.equal((await vendor.call('/admin/finance-queues')).status,403);});

 await test('PayPal tax allocation, mismatched captures, and repeated partial refunds reconcile exactly',async()=>{const {testPayPalTax}=await import('./paypal-tax-check.js');await testPayPalTax();});
 await test('In-app payment settings encrypt secrets, apply without restart, and enforce host/vendor roles',async()=>{const {testPaymentSettings}=await import('./payment-settings-check.js');await testPaymentSettings(admin,vendor,otherVendor,guest);});

 await test('Listing galleries, variants, services, and paid downloads work end to end', async () => {
   const dashboard = (await vendor.call('/vendor/dashboard')).data;
   await query('UPDATE Vendors SET trusted=1 WHERE id=@id', {id: dashboard.vendor.id});
   const shop = new Client();
   await shop.boot();
   const fixture = '%PDF-1.4\nTest download file\n';
   const upload = new FormData();
   upload.set('file', new Blob([fixture], {type:'application/pdf'}), 'guide.pdf');
   const uploadResponse = await fetch(base+'/api/vendor/digital-assets', {
     method: 'POST', headers: {'X-CSRF-Token': vendor.csrf, Cookie:[...vendor.jar].map(([key,value])=>`${key}=${value}`).join('; ')}, body: upload
   });
   assert.equal(uploadResponse.status, 200);
   const asset = await uploadResponse.json();
   const sku = randomUUID();
   const images = [first.image, second.image];
   const listing = {
     name: 'Download fixture', itemType: 'digital', description: 'A PDF guide', category: first.category, currency: 'USD',
     image: images[0], images, status: 'published', variants: [
       {sku: sku+'-pdf', label: 'PDF', price: '19.00', stock: 0, digitalAssetId: asset.id},
       {sku: sku+'-bundle', label: 'Bundle', price: '29.00', stock: 0, digitalAssetId: asset.id, image: images[1]}
     ]
   };
   const missingFile = await vendor.call('/vendor/products', {...listing, variants:[{...listing.variants[0], digitalAssetId:undefined}]});
   assert.equal(missingFile.status, 400);
   const digitalListing = await vendor.call('/vendor/products', listing);
   assert.equal(digitalListing.status, 200, JSON.stringify(digitalListing.data));
   const productUrl = '/products/'+digitalListing.data.id;
   const published = (await shop.call(productUrl)).data;
   assert.deepEqual(published.images, images);
   assert.equal(published.variants.length, 2);
   assert.equal(published.variants[1].image, images[1]);
   assert.equal(published.variants[1].digitalAssetId, undefined);
   assert.equal(published.variants[1].digitalFilename, undefined);
   const filtered = await shop.call('/products?itemType=digital');
   assert.equal(filtered.status, 200);
   assert.ok(filtered.data.items.some((product:any)=>product.id===published.id));
   assert.ok(filtered.data.items.every((product:any)=>product.itemType==='digital'));
   const [downloadVariant, removedVariant] = published.variants;
   assert.equal((await shop.call('/cart/items', {variantId: removedVariant.id, quantity: 1})).status, 200);
   const saved = await vendor.call('/vendor/products/'+published.id, {
     ...listing, image: images[1], images: images.toReversed(), version: published.version,
     variants:[{...listing.variants[0],id:downloadVariant.id}],removeVariantIds:[removedVariant.id]
   }, 'PUT');
   assert.equal(saved.status, 200, JSON.stringify(saved.data));
   const updated = (await shop.call(productUrl)).data;
   assert.equal(updated.image, images[1]);
   assert.equal(updated.variants.length, 1);
   assert.equal((await shop.call('/checkout/quote', {})).status, 409);
   await shop.call('/cart/items', {variantId: removedVariant.id, quantity: 0});

   const serviceListing = await vendor.call('/vendor/products', {
     ...listing, name:'Service fixture', itemType:'service', variants:[{sku:sku+'-service', label:'One session', price:'110.00', stock:2}]
   });
   assert.equal(serviceListing.status, 200, JSON.stringify(serviceListing.data));
   const service = (await shop.call('/products/'+serviceListing.data.id)).data;
   const physical = (await vendor.call('/vendor/dashboard')).data.products.find((product:any) =>
     product.status==='published'&&product.itemType==='physical'&&product.variants.some((variant:any)=>variant.available>0));
   const physicalVariant = physical.variants.find((variant:any)=>variant.available>0);
   assert.equal((await shop.call('/cart/items', {variantId:physicalVariant.id, quantity:1})).status, 200);
   const physicalQuote = await shop.call('/checkout/quote', {address});
   assert.equal(physicalQuote.status, 200, JSON.stringify(physicalQuote.data));
   for (const variant of [downloadVariant,service.variants[0]]) {
     assert.equal((await shop.call('/cart/items', {variantId:variant.id, quantity:1})).status, 200);
   }
   const mixedQuote = await shop.call('/checkout/quote', {address});
   assert.equal(mixedQuote.status, 200, JSON.stringify(mixedQuote.data));
   assert.equal(mixedQuote.data.shipping, physicalQuote.data.shipping);
   const contact = {name:address.name,email:address.email};
   assert.equal((await shop.call('/checkout/quote', {address:contact})).status, 400);
   await shop.call('/cart/items', {variantId:physicalVariant.id, quantity:0});
   const noShipping = await shop.call('/checkout/quote', {address:contact});
   assert.equal(noShipping.status, 200, JSON.stringify(noShipping.data));
   assert.equal(noShipping.data.shipping, '0.00');
   assert.equal(noShipping.data.groups[0].method, 'none');

   const accessToken = randomUUID()+randomUUID();
   const orderHeaders = {'X-Order-Access':accessToken};
   const created = await shop.call('/checkout', {address:contact, provider:'mock', accessToken}, 'POST', {'Idempotency-Key':randomUUID()});
   assert.equal(created.status, 200, JSON.stringify(created.data));
   const orderUrl = '/orders/'+created.data.orderId;
   const pending = (await shop.call(orderUrl,undefined,'GET',orderHeaders)).data;
   const downloadLine = pending.groups[0].lines.find((line:any)=>line.itemType==='digital');
   const serviceLine = pending.groups[0].lines.find((line:any)=>line.itemType==='service');
   const downloadUrl = base+'/api'+orderUrl+'/items/'+downloadLine.id+'/download';
   assert.equal((await fetch(downloadUrl,{headers:orderHeaders})).status, 404);
   assert.equal((await shop.call(orderUrl+'/simulate',{outcome:'success'},'POST',orderHeaders)).status, 200);
   assert.equal((await fetch(downloadUrl)).status, 403);
   const replaced = new FormData();
   replaced.set('file', new Blob(['%PDF-1.4\nNew version\n'], {type:'application/pdf'}), 'updated-guide.pdf');
   const replacementResponse = await fetch(base+'/api/vendor/digital-assets', {
     method:'POST', headers:{'X-CSRF-Token':vendor.csrf,Cookie:[...vendor.jar].map(([key,value])=>`${key}=${value}`).join('; ')}, body:replaced
   });
   assert.equal(replacementResponse.status, 200);
   const replacement = await replacementResponse.json();
   const edited = await vendor.call('/vendor/products/'+published.id, {
     ...listing, version:updated.version, variants:[{...listing.variants[0], id:downloadVariant.id, digitalAssetId:replacement.id}]
   }, 'PUT');
   assert.equal(edited.status, 200, JSON.stringify(edited.data));
   const download = await fetch(downloadUrl,{headers:orderHeaders});
   assert.equal(download.status, 200);
   assert.match(download.headers.get('content-disposition')||'', /attachment.*guide\.pdf/);
   assert.equal(await download.text(), fixture);
   const groupId = pending.groups[0].id;
   assert.equal((await vendor.call(`/vendor/orders/${groupId}/fulfill`,{state:'accepted'})).status, 409);
   const serviceUrl = `/vendor/orders/${groupId}/items/${serviceLine.id}/complete-service`;
   assert.equal((await otherVendor.call(serviceUrl,{})).status, 404);
   assert.equal((await vendor.call(serviceUrl,{})).status, 200);
   const complete = (await shop.call(orderUrl,undefined,'GET',orderHeaders)).data;
   assert.equal(complete.groups[0].fulfillmentState, 'delivered');
   assert.ok(complete.groups[0].lines.find((line:any)=>line.id===serviceLine.id).completedAt);
   assert.equal((await query('SELECT stock FROM ProductVariants WHERE id=@id',{id:service.variants[0].id}))[0].stock, 1);
 });

 await test('Rentals charge for duration and protect overlapping stock through payment', async () => {
   const sku = randomUUID();
   const listing = {
     name:'Rental fixture',description:'Scheduled equipment rental',category:first.category,currency:'USD',image:first.image,
     itemType:'rental',status:'published',data:{rental:{unit:'hour',minDuration:2,maxDuration:8}},
     variants:[{label:'One kit',sku,price:'12.50',stock:1}]
   };
   const badRules = await vendor.call('/vendor/products',{...listing,data:{rental:{unit:'week',minDuration:4,maxDuration:3}}});
   assert.equal(badRules.status,400);
   const saved = await vendor.call('/vendor/products',listing);
   assert.equal(saved.status,200,JSON.stringify(saved.data));
   const product = (await vendor.call('/products/'+saved.data.id)).data;
   const variantId = product.variants[0].id;
   assert.deepEqual(product.data.rental,listing.data.rental);
   const start = Date.now()+48*60*60*1000;
   const period = {unit:'hour',duration:2,startsAt:new Date(start).toISOString()};
   const contact = {name:address.name,email:address.email};
   const buyer = new Client(), otherBuyer = new Client();
   await buyer.boot();
   await otherBuyer.boot();
   const setRental = (client:Client,rental?:typeof period) => client.call('/cart/items',{variantId,quantity:1,rental});
   assert.equal((await setRental(buyer)).status,400);
   assert.equal((await setRental(buyer,{...period,duration:1})).status,400);
   assert.equal((await setRental(buyer,{...period,unit:'day'})).status,409);
   for(const client of [buyer,otherBuyer]){
     const added = await setRental(client,period);
     assert.equal(added.status,200,JSON.stringify(added.data));
   }
   const handoff = await buyer.call('/cart/handoff',{});
   const token = new URL(handoff.data.url).searchParams.get('token');
   const restored = new Client();
   await restored.boot();
   assert.equal((await restored.call('/cart/handoff/accept',{token})).status,200);
   const priced = await restored.call('/checkout/quote',{address:contact});
   assert.equal(priced.status,200,JSON.stringify(priced.data));
   assert.equal(priced.data.subtotal,'25.00');
   assert.equal(priced.data.shipping,'0.00');
   assert.equal(priced.data.groups[0].lines[0].rental.endsAt,new Date(start+2*60*60*1000).toISOString());

   async function checkoutRental(client:Client){
     const accessToken = randomUUID()+randomUUID();
     const response = await client.call('/checkout',{address:contact,provider:'mock',accessToken},'POST',{'Idempotency-Key':randomUUID()});
     return {client,response,headers:{'X-Order-Access':accessToken}};
   }
   const attempts = await Promise.all([checkoutRental(buyer),checkoutRental(otherBuyer)]);
   assert.deepEqual(attempts.map(a=>a.response.status).sort(),[200,409],JSON.stringify(attempts.map(a=>a.response.data)));
   const winner = attempts.find(a=>a.response.status===200)!;
   const waiting = attempts.find(a=>a.response.status===409)!.client;
   const orderUrl = '/orders/'+winner.response.data.orderId;
   assert.equal((await waiting.call('/checkout/quote',{})).status,409);
   const nextPeriod = {...period,startsAt:new Date(start+2*60*60*1000).toISOString()};
   assert.equal((await setRental(waiting,nextPeriod)).status,200);

   const blockedStockEdit = await vendor.call('/vendor/products/'+product.id,{
     ...listing,version:product.version,variants:[{...listing.variants[0],id:variantId,stock:0}]
   },'PUT');
   assert.equal(blockedStockEdit.status,409);
   const paid = await winner.client.call(orderUrl+'/simulate',{outcome:'success'},'POST',winner.headers);
   assert.equal(paid.status,200,JSON.stringify(paid.data));
   const order = await winner.client.call(orderUrl,undefined,'GET',winner.headers);
   assert.equal(order.data.groups[0].lines[0].rentalState,'confirmed');
   assert.equal((await query('SELECT stock FROM ProductVariants WHERE id=@id',{id:variantId}))[0].stock,1);

   const cancelled = await checkoutRental(waiting);
   assert.equal(cancelled.response.status,200,JSON.stringify(cancelled.response.data));
   const cancelledUrl = '/orders/'+cancelled.response.data.orderId;
   assert.equal((await waiting.call(cancelledUrl+'/simulate',{outcome:'failure'},'POST',cancelled.headers)).status,200);
   assert.equal((await setRental(restored,nextPeriod)).status,200);
   const replacement = await checkoutRental(restored);
   assert.equal(replacement.response.status,200,JSON.stringify(replacement.response.data));
   const late = await waiting.call(cancelledUrl+'/simulate',{outcome:'success'},'POST',cancelled.headers);
   assert.equal(late.status,200,JSON.stringify(late.data));
   const lateOrder = await waiting.call(cancelledUrl,undefined,'GET',cancelled.headers);
   assert.equal(lateOrder.data.state,'needs_attention');
   assert.equal(lateOrder.data.groups[0].lines[0].rentalState,'unavailable');
 });
 await test('Website drafts and artwork are private until published, including the default locale', ()=>testWebsite(base,admin,vendor,guest,first));
 await test('Shop pagination returns complete pages and honors the configured limits', ()=>testShopPagination(guest,first));
 await test('Popular products use paid sales and consented views from distinct sessions',async()=>{
   const c=new Client(), other=new Client();
   await c.boot();await other.boot();
   const event=(client:Client,productId:string,consent=true)=>client.call('/analytics/event',{kind:'product_view',productId,consent});
   assert.equal((await event(c,first.id,false)).status,400);
   for (let n=0;n<3;n++) assert.equal((await event(c,first.id)).status,200);
   for (const client of [c,other]) assert.equal((await event(client,second.id)).status,200);
   assert.equal((await event(c,randomUUID())).status,200);
   const popular=await c.call('/products/popular');
   assert.equal(popular.status,200,JSON.stringify(popular.data));
   assert.deepEqual(popular.data.mostViewed.map((row:any)=>row.id),[second.id,first.id]);
   assert.ok(popular.data.bestSellers.some((row:any)=>row.id===second.id));
 });
 await test('Account favorites persist and stay scoped to their owner',async()=>{
   const customer=new Client();
   await customer.as('customer');
   assert.equal((await customer.call('/account/wishlist',{productId:first.id,saved:true})).status,200);
   assert.ok((await customer.boot()).savedProductIds.includes(first.id));
   assert.deepEqual((await vendor.boot()).savedProductIds,[]);
   assert.deepEqual((await guest.boot()).savedProductIds,[]);
   assert.equal((await customer.call('/account/wishlist',{productId:first.id,saved:false})).status,200);
   assert.deepEqual((await customer.boot()).savedProductIds,[]);
 });
 await test('Buy now checks out one cart line and preserves other cart items',async()=>{
   const c=new Client();await c.boot();
   const variantId=first.variants[0].id, otherVariant=second.variants[0].id;
   for (const id of [variantId,otherVariant,variantId]) {
     assert.equal((await c.call('/cart/items',{variantId:id,quantity:1,increment:true})).status,200);
   }
   assert.equal((await c.call('/checkout/quote',{variantId:randomUUID()})).status,400);
   const selected=await c.call('/checkout/quote',{address,variantId});
   assert.equal(selected.status,200,JSON.stringify(selected.data));
   assert.deepEqual(selected.data.groups.flatMap((group:any)=>group.lines.map((line:any)=>[line.variantId,line.quantity])),[[variantId,2]]);
   const accessToken=randomUUID()+randomUUID();
   const order=await c.call('/checkout',{address,provider:'mock',accessToken,variantId},'POST',{'Idempotency-Key':randomUUID()});
   assert.equal(order.status,200,JSON.stringify(order.data));
   const paid=await c.call(`/orders/${order.data.orderId}/simulate`,{outcome:'success'},'POST',{'X-Order-Access':accessToken});
   assert.equal(paid.data.state,'paid');
   assert.deepEqual((await c.call('/cart')).data.items.map((line:any)=>line.variantId),[otherVariant]);
 });
 await test('Store listings can go in a guest bag before payment setup, subject to available stock',async()=>{
   const client=new Client();
   await client.boot();
   const variantId=first.variants[0].id;
   const [before]=await query('SELECT stock,reserved,(SELECT COUNT(*) FROM Orders) AS orders FROM ProductVariants WHERE id=@id',{id:variantId});
   await query('UPDATE Vendors SET paymentEligible=0 WHERE id=@id',{id:first.vendorId});
   try {
     const store=await client.call('/stores/'+first.vendorSlug);
     const listing=store.data.products.find((item:any)=>item.id===first.id);
     assert.equal(listing.paymentEligible,false);
     assert(listing.variants.some((variant:any)=>variant.id===variantId&&variant.available>=1));
     const added=await client.call('/cart/items',{variantId,quantity:1});
     assert.equal(added.status,200,JSON.stringify(added.data));
     assert.equal(added.data.items[0].variantId,variantId);
     assert.equal(added.data.items[0].quantity,1);

     const checkout=await client.call('/checkout/quote',{variantId});
     assert.equal(checkout.status,400);
     assert.match(checkout.data.error,/not currently available to buy/);
     const [after]=await query('SELECT stock,reserved,(SELECT COUNT(*) FROM Orders) AS orders FROM ProductVariants WHERE id=@id',{id:variantId});
     assert.deepEqual(after,before);

     await query('UPDATE ProductVariants SET stock=reserved WHERE id=@id',{id:variantId});
     const soldOut=await client.call('/cart/items',{variantId,quantity:1,increment:true});
     assert.equal(soldOut.status,409);
     assert.match(soldOut.data.error,/out of stock/);
     assert.equal((await client.call('/cart')).data.items[0].quantity,1);
     assert.deepEqual((await client.call('/cart/items',{variantId,quantity:0})).data.items,[]);
   } finally {
     await query('UPDATE ProductVariants SET stock=@stock WHERE id=@id',{id:variantId,stock:before.stock});
     await query('UPDATE Vendors SET paymentEligible=1 WHERE id=@id',{id:first.vendorId});
   }
 });

 await test('Public demo payments leave inventory, orders and seller notifications untouched',async()=>{
   const c=new Client();await c.boot();
   const variantId=first.variants[0].id;
   const control='/admin/providers/demo';
   const cartItem={variantId,quantity:1};
   const state=async()=>(await query(`
     SELECT pv.stock,pv.reserved,(SELECT COUNT(*) FROM Orders) AS orders,
       (SELECT COUNT(*) FROM LedgerEntries) AS ledger,(SELECT COUNT(*) FROM OutboxMessages) AS messages
     FROM ProductVariants pv WHERE pv.id=@variant
   `,{variant:variantId}))[0];
   await query('UPDATE Vendors SET paymentEligible=0 WHERE id=@id',{id:first.vendorId});
   try {
     assert.equal((await c.call('/checkout/demo',{variantId})).status,403);
     assert.equal((await c.call('/cart/items',cartItem)).status,200);
     assert.equal((await vendor.call(control,{enabled:true,currencies:[]})).status,403);
     assert.equal((await admin.call(control,{enabled:true,currencies:[]})).status,200);
     assert.equal((await c.boot()).demoCheckout,true);
     assert.equal((await c.call('/cart/items',cartItem)).status,200);
     assert.equal((await c.call('/checkout/quote',{variantId})).status,400);
     assert.equal((await c.call('/checkout',{provider:'mock',variantId,address})).status,403);
     assert.equal((await c.call('/checkout/demo',{variantId,address,provider:'mock'})).status,400);
     assert.equal((await c.call('/checkout/demo',{variantId,address:{name:address.name,email:address.email}})).status,400);
     const before=await state();
     const demo=await c.call('/checkout/demo',{variantId,address});
     assert.equal(demo.status,200,JSON.stringify(demo.data));
     assert.equal(demo.data.demo,true);
     assert.equal(demo.data.orderId,undefined);
     assert.equal(demo.data.address,undefined);
     assert.equal(demo.data.groups[0].vendorId,first.vendorId);
     assert.equal(demo.data.groups[0].commission,undefined);
     assert.deepEqual(await state(),before);
     assert.deepEqual((await c.call('/cart')).data.items.map((line:any)=>line.variantId),[variantId]);
   } finally {
     await admin.call(control,{enabled:false,currencies:[]});
     await query('UPDATE Vendors SET paymentEligible=1 WHERE id=@id',{id:first.vendorId});
   }
   assert.equal((await c.boot()).demoCheckout,false);
 });
 await test('Stocked catalog samples can be tried only in demo checkout',async()=>{
   const client=new Client();await client.boot();
   const variantId=first.variants[0].id;
   const otherVariantId=second.variants[0].id;
   const sample={variantId,quantity:1};
   const demoControl='/admin/providers/demo';
   const [original]=await query('SELECT data FROM Products WHERE id=@id',{id:first.id});
   const state=async()=>(await query(`
     SELECT stock,reserved,(SELECT COUNT(*) FROM Orders) AS orders,
       (SELECT COUNT(*) FROM OutboxMessages) AS messages
     FROM ProductVariants WHERE id=@id
   `,{id:variantId}))[0];
   await query("UPDATE Products SET data=JSON_MODIFY(data,'$.catalogPreview',CAST(1 AS bit)) WHERE id=@id",{id:first.id});
   try {
     assert.equal((await client.call('/cart/items',sample)).status,404);
     assert.equal((await admin.call(demoControl,{enabled:true,currencies:[]})).status,200);
     assert.equal((await client.call('/cart/items',sample)).status,200);
     assert.equal((await client.call('/checkout/quote',{variantId})).status,400);
     const before=await state();
     const simulation=await client.call('/checkout/demo',{variantId});
     assert.equal(simulation.status,200,JSON.stringify(simulation.data));
     assert.equal(simulation.data.demo,true);
     assert.equal(simulation.data.orderId,undefined);
     assert.deepEqual(await state(),before);

     const added=await client.call('/cart/items',{variantId:otherVariantId,quantity:1});
     assert.equal(added.status,200,JSON.stringify(added.data));
     assert.deepEqual(new Set(added.data.items.map((item:any)=>item.variantId)),new Set([variantId,otherVariantId]));
     const coupon='WELCOME10';
     const couponUses=async()=>(await query('SELECT used FROM Coupons WHERE code=@coupon',{coupon}))[0].used;
     const usesBefore=await couponUses();
     const fullCart=await client.call('/checkout/demo',{
       address,coupon,shipping:{[first.vendorId]:'express',[second.vendorId]:'standard'}
     });
     assert.equal(fullCart.status,200,JSON.stringify(fullCart.data));
     assert.equal(fullCart.data.demo,true);
     assert.equal(fullCart.data.currency,simulation.data.currency);
     assert(Number(fullCart.data.total)>Number(simulation.data.total));
     assert.equal(fullCart.data.groups.length,2);
     assert.equal(fullCart.data.groups.find((group:any)=>group.vendorId===first.vendorId).method,'express');
     assert.equal(fullCart.data.groups.find((group:any)=>group.vendorId===second.vendorId).method,'standard');
     assert.equal(fullCart.data.coupon,coupon);
     assert(minor(fullCart.data.discount)>0n);
     assert.equal(minor(fullCart.data.total),minor(fullCart.data.subtotal)-minor(fullCart.data.discount)+minor(fullCart.data.shipping)+minor(fullCart.data.tax));
     assert.equal(await couponUses(),usesBefore);
     assert.equal(fullCart.data.orderId,undefined);
     assert.deepEqual(await state(),before);

     assert.equal((await admin.call(demoControl,{enabled:false,currencies:[]})).status,200);
     assert.equal((await client.call('/cart/items',sample)).status,404);
     assert.equal((await client.call('/checkout/demo',{variantId})).status,403);
     const paid=await client.call('/checkout',{variantId,address,provider:'mock',accessToken:access},'POST',{'Idempotency-Key':randomUUID()});
     assert.equal(paid.status,400,JSON.stringify(paid.data));
     assert.match(paid.data.error,/not currently available to buy/);
     assert.deepEqual(await state(),before);
     const remaining=await client.call('/cart/items',{variantId,quantity:0});
     assert.deepEqual(remaining.data.items.map((item:any)=>item.variantId),[otherVariantId]);
   } finally {
     await admin.call(demoControl,{enabled:false,currencies:[]});
     await query('UPDATE Products SET data=@data WHERE id=@id',{id:first.id,data:original.data});
   }
 });
 await test('Mixed galleries enforce ownership, preserve media after a failed upload, and promote the next cover', ()=>testMixedGallery(base,vendor,otherVendor,guest,first));
 await test('Repeating the gallery migration preserves website revisions and existing image order', ()=>testRepeatGalleryMigration(guest,first));
 await test('Suspended sellers cannot accept new sales',async()=>{const c=new Client();await c.boot();const r=await admin.call(`/admin/vendors/${first.vendorId}/review`,{status:'suspended',feedback:'Test suspension',trusted:true});assert.equal(r.status,200);assert.equal((await c.call('/cart/items',{variantId:first.variants[0].id,quantity:1})).status,404);});
}catch{process.exitCode=1;}finally{server.close();await closeDb();await mkdir('test-results',{recursive:true});await writeFile('test-results/integration.json',JSON.stringify({database:process.env.SQL_DATABASE,providerMode:'mock payments and intercepted PayPal HTTP fixtures; no provider sandbox credentials',results},null,2));console.log(`${results.filter(r=>r.status==='passed').length}/${results.length} integration checks passed. Database retained for inspection: ${process.env.SQL_DATABASE}`);}
