import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {randomBytes,randomUUID,createHash} from 'node:crypto';
import {mkdir,writeFile} from 'node:fs/promises';
import bcrypt from 'bcryptjs';

type FixtureAuthUser={id:string;email:string;role:string;email_confirmed_at:string|null;banned_until?:string};
const authUsers=new Map<string,FixtureAuthUser>();
const profiles=new Map<string,{business_name:string|null;bio:string|null}>();
function addAuthUser(email:string,overrides:Partial<FixtureAuthUser>={}) {
  authUsers.set(email,{id:authUsers.get(email)?.id??randomUUID(),email,role:'authenticated',email_confirmed_at:'2026-01-01T00:00:00Z',...overrides});
}
let membershipUnavailable=false,membershipRequests=0;
const alianzaServer=createServer((req,res)=>{
  membershipRequests++;
  assert.equal(req.method,'GET','The Alianza fixture received a non-GET request.');
  assert.equal(req.headers.apikey,'fixture-service-key');
  assert.equal(req.headers.authorization,'Bearer fixture-service-key');
  const url=new URL(req.url||'/',`http://${req.headers.host}`);
  if (url.pathname==='/rest/v1/profiles') {
    assert.equal(url.searchParams.get('select'),'business_name,bio');
    const user=[...authUsers.values()].find(account=>url.searchParams.get('id')===`eq.${account.id}`);
    assert(user,'The profile lookup must use the verified Auth ID.');
    const profile=profiles.get(user.email);
    res.writeHead(200,{'Content-Type':'application/json'}).end(JSON.stringify(profile?[profile]:[]));
    return;
  }
  assert.equal(url.pathname,'/auth/v1/admin/users');
  if (membershipUnavailable) {res.writeHead(503,{'Content-Type':'application/json'}).end('{"error":"fixture unavailable"}');return;}
  const email=url.searchParams.get('filter');
  assert(email,'Auth lookup must include an email filter.');
  const user=authUsers.get(email);
  res.writeHead(200,{'Content-Type':'application/json','X-Total-Count':user?'1':'0'}).end(JSON.stringify({users:user?[user]:[]}));
});
await new Promise<void>(resolve=>alianzaServer.listen(0,'127.0.0.1',resolve));
const alianzaPort=(alianzaServer.address() as {port:number}).port;

process.env.SQL_DATABASE=`LacuponeraDigitalAlianzaTest_${Date.now()}`;
process.env.NODE_ENV='test';
process.env.DEMO_AUTH_ENABLED='false';
process.env.MOCK_PAYMENTS_ENABLED='false';
process.env.LACUPONERA_DIGITAL_TEST_IMPORT='true';
process.env.SMTP_HOST='';
process.env.SIGN_IN_CODE_KEY='fixture-sign-in-key-at-least-32-characters';
process.env.PUBLIC_ORIGIN='http://localhost:5173';
process.env.APP_EMBED_ORIGINS='https://app.example.test';
process.env.ALIANZA_SUPABASE_URL=`http://127.0.0.1:${alianzaPort}`;
process.env.ALIANZA_SUPABASE_SERVICE_ROLE_KEY='fixture-service-key';

await import('./migrate.js');
const {app}=await import('../server/index.js');
app.set('trust proxy','loopback');
const {query,closeDb}=await import('../server/db.js');
const {signInCodeMail}=await import('../server/sign-in-code.js');
await query("INSERT INTO Categories(slug,name) VALUES('food','Food')");
const server=app.listen(0,'127.0.0.1');
await new Promise<void>(resolve=>server.on('listening',resolve));
const port=(server.address() as {port:number}).port,base=`http://localhost:${port}`;
const results:{name:string;status:'passed'|'failed';detail?:string}[]=[];

async function test(name:string,action:()=>Promise<void>) {
  try {await action();results.push({name,status:'passed'});console.log(`PASS ${name}`);}
  catch(error) {const detail=error instanceof Error?error.message:String(error);results.push({name,status:'failed',detail});console.error(`FAIL ${name}: ${detail}`);throw error;}
}

let nextClientIp=1;
type Code={requestId:string;code:string};
type Scope='inventory'|'account';
const generic='If this email can sign in, we sent a 6-digit code. Enter it here.';

class Client {
  jar=new Map<string,string>();csrf='';lastCookies:string[]=[];
  private ip=`192.0.2.${nextClientIp++}`;
  constructor(private readonly inFrame=false) {}
  private keepCookies(response:Response) {
    this.lastCookies=response.headers.getSetCookie();
    for(const value of this.lastCookies){const pair=value.split(';')[0],at=pair.indexOf('=');this.jar.set(pair.slice(0,at),pair.slice(at+1));}
  }
  async call(path:string,body?:unknown,method?:string,origin='http://localhost:5173') {
    const response=await fetch(base+'/api'+path,{method:method||(body===undefined?'GET':'POST'),redirect:'manual',headers:{
      ...(body===undefined?{}:{'Content-Type':'application/json'}),'Origin':origin,'X-CSRF-Token':this.csrf,
      'X-Forwarded-For':this.ip,...(this.inFrame?{'X-Inventory-Embed':'1'}:{}),
      'Cookie':[...this.jar].map(([key,value])=>`${key}=${value}`).join('; ')
    },body:body===undefined?undefined:JSON.stringify(body)});
    this.keepCookies(response);
    const data=await response.json().catch(()=>null);
    return {status:response.status,data,headers:response.headers,cookies:this.lastCookies};
  }
  async boot() {const response=await this.call('/inventory/session');assert.equal(response.status,200,JSON.stringify(response.data));this.csrf=response.data.csrf;return response.data;}
  verify(code:Code,scope:Scope='inventory') {
    return this.call(scope==='inventory'?'/alianza-auth/code/verify':'/auth/code/verify',code);
  }
}

const sha=(value:string)=>createHash('sha256').update(value).digest('hex');
async function fixtureCode(email:string,client=new Client(),scope:Scope='inventory') {
  await client.boot();
  const response=await client.call(scope==='inventory'?'/alianza-enroll':'/auth/code/request',{email});
  assert.equal(response.status,200,JSON.stringify(response.data));
  assert.equal(response.data.message,generic);
  const requestId=response.data.requestId;
  const [row]=await query<{data:string}>('SELECT data FROM OutboxMessages WHERE id=@id',{id:requestId});
  assert(row,`Missing queued email for ${email}`);
  assert.deepEqual(JSON.parse(row.data),{to:email,scope});
  const digits=signInCodeMail(requestId,{to:email,scope}).text.match(/code is (\d{6})/)?.[1];
  assert(digits,'Missing six-digit code in the rendered email.');
  return {client,code:{requestId,code:digits}};
}

async function codeFor(email:string,client=new Client(),scope:Scope='inventory') {
  addAuthUser(email);
  return fixtureCode(email,client,scope);
}

try {
  const host=new Client();
  await test('Non-members receive the generic response without local side effects',async()=>{
    const client=new Client();await client.boot();const before=membershipRequests;
    const response=await client.call('/alianza-enroll',{email:'nonmember@example.test'});
    assert.equal(response.status,200);assert.equal(response.data.message,generic);
    assert.equal(membershipRequests,before+1);
    assert.equal((await query("SELECT COUNT(*) AS count FROM Users WHERE email='nonmember@example.test'"))[0].count,0);
    assert.equal((await query("SELECT COUNT(*) AS count FROM OutboxMessages WHERE JSON_VALUE(data,'$.to')='nonmember@example.test'"))[0].count,0);
  });

  await test('Unconfirmed and banned Alianza Auth accounts cannot enroll or receive a code',async()=>{
    addAuthUser('unconfirmed@example.test',{email_confirmed_at:null});
    addAuthUser('banned@example.test',{banned_until:'2099-01-01T00:00:00Z'});
    const client=new Client();await client.boot();
    for(const email of ['unconfirmed@example.test','banned@example.test']) {
      assert.equal((await client.call('/alianza-enroll',{email})).status,200);
      assert.equal((await query('SELECT COUNT(*) AS count FROM Users WHERE email=@email',{email}))[0].count,0);
      assert.equal((await query("SELECT COUNT(*) AS count FROM OutboxMessages WHERE JSON_VALUE(data,'$.to')=@email",{email}))[0].count,0);
    }
  });

  await test('Host accounts are rejected before membership lookup and standard password login still works',async()=>{
    const userId=randomUUID(),password='Admin-test-password-2026';
    await query("INSERT INTO Users(id,email,passwordHash,name,role,verified,status,source) VALUES(@id,'admin-alianza@example.test',@password,'Admin','host_admin',1,'active','local')",{id:userId,password:await bcrypt.hash(password,12)});
    addAuthUser('admin-alianza@example.test');await host.boot();const before=membershipRequests;
    const denied=await host.call('/alianza-enroll',{email:'admin-alianza@example.test'});assert.equal(denied.status,403);assert.equal(denied.data.code,'admin_forbidden');assert.equal(membershipRequests,before);
    const accountCode=await host.call('/auth/code/request',{email:'admin-alianza@example.test'});
    assert.equal(accountCode.status,200);
    assert.equal((await query('SELECT id FROM SignInCodeChallenges WHERE id=@id',{id:accountCode.data.requestId})).length,0);
    const login=await host.call('/auth/login',{email:'admin-alianza@example.test',password});assert.equal(login.status,200);assert(host.jar.get('sw_session'));
  });

  await test('A disabled user cannot get a code or use password sign-in',async()=>{
    const email='disabled-alianza@example.test',password='Test disabled account password';
    await query("INSERT INTO Users(id,email,passwordHash,name,role,verified,status,source) VALUES(@id,@email,@password,@email,'vendor',1,'disabled','local')",{id:randomUUID(),email,password:await bcrypt.hash(password,4)});
    addAuthUser(email);
    const client=new Client();await client.boot();
    for (const endpoint of ['/alianza-enroll','/auth/code/request']) {
      const reply=await client.call(endpoint,{email});
      assert.equal(reply.status,200);
      assert.equal((await query('SELECT id FROM SignInCodeChallenges WHERE id=@id',{id:reply.data.requestId})).length,0);
    }
    assert.equal((await client.call('/auth/login',{email,password})).status,401);
  });

  await test('A member in both apps reuses their existing account and store for both sign-in flows',async()=>{
    const email='customer-alianza@example.test',userId=randomUUID(),vendorId=randomUUID();
    await query("INSERT INTO Users(id,email,passwordHash,name,role,verified) VALUES(@id,@email,@password,'Existing Buyer','customer',0)",{id:userId,email,password:await bcrypt.hash('existing local password',4)});
    await query("INSERT INTO Vendors(id,ownerId,name,slug,status) VALUES(@id,@owner,'Existing Store','existing-store','approved')",{id:vendorId,owner:userId});
    await query("INSERT INTO VendorMembers(vendorId,userId,role) VALUES(@vendor,@owner,'owner')",{vendor:vendorId,owner:userId});
    const {client,code}=await codeFor(email,new Client(),'account');
    assert.equal((await client.verify(code,'account')).status,200);
    const user=(await client.call('/bootstrap')).data.user;
    assert.equal(user.id,userId);assert.equal(user.role,'customer');assert.equal(user.verified,true);
    assert.equal((await client.boot()).authenticated,false);
    const inventory=await fixtureCode(email,client);
    assert.equal((await client.verify(inventory.code)).status,200);
    assert.equal((await client.boot()).store.id,vendorId);
    assert.equal((await query('SELECT id FROM Users WHERE email=@email',{email})).length,1);
  });

  await test('Storefront code sign-in supports local accounts and verified Alianza members',async()=>{
    const email='local-only@example.test',userId=randomUUID();
    await query("INSERT INTO Users(id,email,passwordHash,name,role) VALUES(@id,@email,@password,'Local Buyer','customer')",{id:userId,email,password:await bcrypt.hash('local-only password',4)});
    const local=await fixtureCode(email,new Client(),'account');
    assert.equal((await local.client.verify(local.code,'account')).status,200);
    assert.equal((await local.client.call('/bootstrap')).data.user.id,userId);
    const memberEmail='alianza-account-only@example.test';
    const member=await codeFor(memberEmail,new Client(),'account');
    assert.equal((await query('SELECT id FROM Users WHERE email=@email',{email:memberEmail})).length,0);
    assert.equal((await member.client.verify(member.code,'account')).status,200);
    const account=(await member.client.call('/bootstrap')).data.user;
    assert.equal(account.role,'customer');assert.equal(account.email,memberEmail);
    assert.equal((await member.client.boot()).authenticated,false);
  });

  let primary:Client,primaryUserId:string,primaryItemId:string;
  await test('A new member gets a vendor account only after code verification and keeps the secure session',async()=>{
    const email='vendor-one@example.test';
    const {client,code}=await codeFor(email);
    primary=client;
    assert.equal((await query('SELECT id FROM Users WHERE email=@email',{email})).length,0);
    const verification=await primary.verify(code);assert.equal(verification.status,200,JSON.stringify(verification.data));
    const users=await query('SELECT id,role,status,source FROM Users WHERE email=@email',{email});assert.equal(users.length,1);
    primaryUserId=users[0].id;assert.deepEqual({...users[0],id:undefined},{id:undefined,role:'vendor',status:'active',source:'alianza_app'});
    const cookie=verification.cookies.find(value=>value.startsWith('__Host-alianza_vendor_session='));assert(cookie);
    for(const attribute of ['HttpOnly','Secure','SameSite=Lax','Path=/','Max-Age=7776000'])assert(cookie.includes(attribute),`Missing cookie attribute ${attribute}`);
    const state=await primary.boot();assert.equal(state.authenticated,true);assert.equal(state.email,email);
    assert.equal((await primary.verify(code)).status,401);
  });

  await test('Embedded inventory gets separate partitioned CSRF and vendor cookies',async()=>{
    const client=new Client(true);
    const data=await codeFor('embedded-alianza@example.test',client);
    await client.boot();
    assert(client.lastCookies.some(cookie=>cookie.startsWith('__Host-alianza_embed_csrf=')&&cookie.includes('Partitioned')));
    const verified=await client.verify(data.code);
    assert.equal(verified.status,200,JSON.stringify(verified.data));
    const session=verified.cookies.find(cookie=>cookie.startsWith('__Host-alianza_embed_session='));
    assert(session?.includes('Partitioned')&&session.includes('SameSite=None')&&session.includes('Secure'));
    assert.equal((await client.boot()).authenticated,true);
    assert.equal((await client.call('/inventory')).status,200);
    assert.equal((await client.call('/alianza-auth/logout',{})).status,200);
    assert.equal((await client.boot()).authenticated,false);
  });

  await test('Inventory create/update is vendor-scoped and rejects ownership mass assignment',async()=>{
    let response=await primary.call('/inventory',{name:'Coffee beans',sku:'COFFEE-1',category:'food',description:'Fresh roast',price:'18.50',stock:8,status:'active'});
    assert.equal(response.status,201,JSON.stringify(response.data));primaryItemId=response.data.id;
    response=await primary.call(`/inventory/${primaryItemId}`,{name:'Coffee beans',sku:'COFFEE-1',category:'food',description:'Fresh roast',price:'19.00',stock:6,status:'active'},'PATCH');assert.equal(response.status,200);
    const forged=await primary.call('/inventory',{name:'Forged item',sku:'FORGED',category:'food',description:'',price:'1.00',stock:1,status:'active',vendorId:randomUUID()});assert.equal(forged.status,400);
    const list=await primary.call('/inventory');assert.equal(list.status,200);assert.deepEqual(list.data.items.map((item:any)=>item.id),[primaryItemId]);assert.equal(list.data.items[0].price,'19.0000');
  });

  let other:Client;
  await test('A second vendor cannot list or mutate another vendor item',async()=>{
    const second=await codeFor('vendor-two@example.test');other=second.client;
    assert.equal((await other.verify(second.code)).status,200);await other.boot();
    assert.deepEqual((await other.call('/inventory')).data.items,[]);
    const update=await other.call(`/inventory/${primaryItemId}`,{name:'Stolen',sku:'COFFEE-1',category:'food',description:'',price:'1.00',stock:1,status:'active'},'PATCH');assert.equal(update.status,404);
    assert.equal((await primary.call('/inventory')).data.items[0].name,'Coffee beans');
  });

  await test('A complete Alianza profile creates one approved, publicly listed store without another login',async()=>{
    const email='vendor-one@example.test';
    profiles.set(email,{business_name:'  Coffee Company  ',bio:null});
    const missing=await primary.call('/inventory/store',{});
    assert.equal(missing.status,200,JSON.stringify(missing.data));
    assert.deepEqual(missing.data,{store:null,missing:['bio']});
    assert.equal((await primary.boot()).authenticated,true);

    const bio='Small-batch coffee roasted fresh.';
    profiles.set(email,{business_name:'  Coffee Company  ',bio});
    const activated=await Promise.all([primary.call('/inventory/store',{}),primary.call('/inventory/store',{})]);
    const store=activated[0].data.store;
    for (const activation of activated) {
      assert.equal(activation.status,200,JSON.stringify(activation.data));
      assert.deepEqual(activation.data.store,store);
    }
    assert.equal(store.name,'Coffee Company');
    assert.equal(store.status,'approved');
    assert.equal((await primary.boot()).store.id,store.id);
    const publicClient=new Client();
    const storefront=await publicClient.call(`/stores/${store.slug}`);
    assert.equal(storefront.status,200,JSON.stringify(storefront.data));
    assert.equal(storefront.data.theme.about,bio);
    const directory=await publicClient.call('/bootstrap');
    assert(directory.data.vendors.some((vendor:{id:string})=>vendor.id===store.id));
    const dashboard=await host.call('/admin/dashboard');
    assert.equal(dashboard.status,200,JSON.stringify(dashboard.data));
    assert(dashboard.data.vendors.some((vendor:{id:string;status:string})=>vendor.id===store.id&&vendor.status==='approved'));
  });

  await test('Alianza listings use the marketplace form data and require host approval before going public',async()=>{
    const listing={name:'Coffee beans',description:'Fresh roast',category:'food',currency:'USD',
      itemType:'physical',status:'published',data:{processingTime:'2 days',translations:{es:{name:'Café'}}},
      variants:[{sku:'COFFEE-1',label:'Default',price:'19.00',stock:6}],legacyItemId:primaryItemId};
    const unauthorized=await new Client();
    await unauthorized.boot();
    assert.equal((await unauthorized.call('/inventory/listings',listing)).status,401);

    profiles.set('vendor-two@example.test',{business_name:'Another Store',bio:'Another store bio'});
    assert.equal((await other.call('/inventory/store',{})).status,200);
    assert.equal((await other.call('/inventory/listings',listing)).status,404);
    const created=await primary.call('/inventory/listings',listing);
    assert.equal(created.status,201,JSON.stringify(created.data));
    assert.equal(created.data.id,primaryItemId);

    const saved=(await primary.call('/inventory/listings')).data.items[0];
    assert.equal(saved.status,'pending_review');
    assert.deepEqual(saved.data,listing.data);
    assert.equal(saved.variants[0].sku,'COFFEE-1');
    assert.equal((await other.call('/inventory/listings')).data.items.length,0);
    assert.equal((await other.call(`/inventory/listings/${saved.id}`,{...listing,version:saved.version},'PUT')).status,404);

    const dashboard=await host.call('/admin/dashboard');
    assert(dashboard.data.products.some((product:{id:string;status:string})=>product.id===saved.id&&product.status==='pending_review'));
    assert.deepEqual((await unauthorized.call(`/stores/${saved.vendorSlug}`)).data.products,[]);
    const approval=await host.call(`/admin/products/${saved.id}/review`,{status:'published',reason:'Fixture approval'});
    assert.equal(approval.status,200,JSON.stringify(approval.data));
    assert.equal((await unauthorized.call(`/stores/${saved.vendorSlug}`)).data.products[0].id,saved.id);
    assert.equal((await primary.call('/inventory')).data.items[0].id,primaryItemId);
  });

  await test('Cross-site mutations are rejected by the existing origin and CSRF boundary',async()=>{
    const body={name:'Cross site',sku:'CROSS',category:'food',description:'',price:'1.00',stock:1,status:'active'};
    assert.equal((await primary.call('/inventory',body,'POST','https://attacker.example')).status,403);
    const csrf=primary.csrf;primary.csrf='';assert.equal((await primary.call('/inventory',body)).status,403);primary.csrf=csrf;
  });

  await test('Email rate limits block the fourth request in fifteen minutes',async()=>{
    const client=new Client();await client.boot();const email='rate-limit@example.test';
    for(let index=0;index<3;index++)assert.equal((await client.call('/alianza-enroll',{email})).status,200);
    assert.equal((await client.call('/alianza-enroll',{email})).status,429);
  });

  await test('Wildcard emails and lookup outages fail closed without creating users or tokens',async()=>{
    const wildcard=new Client();await wildcard.boot();const before=membershipRequests;
    assert.equal((await wildcard.call('/alianza-enroll',{email:'crafted%email@example.test'})).status,400);assert.equal(membershipRequests,before);
    membershipUnavailable=true;const client=new Client();await client.boot();
    const response=await client.call('/alianza-enroll',{email:'outage@example.test'});assert.equal(response.status,200);
    assert.equal((await query("SELECT COUNT(*) AS count FROM Users WHERE email='outage@example.test'"))[0].count,0);membershipUnavailable=false;
  });

  await test('Codes are bound to the browser and scope and only one concurrent redemption succeeds',async()=>{
    const pending=await codeFor('concurrent@example.test');
    const stranger=new Client();await stranger.boot();
    assert.equal((await stranger.verify(pending.code)).status,401);
    assert.equal((await pending.client.verify(pending.code,'account')).status,401);
    const attempts=await Promise.all([pending.client.verify(pending.code),pending.client.verify(pending.code)]);
    assert.deepEqual(attempts.map(response=>response.status).sort(),[200,401]);
    const legacy=await pending.client.call('/auth/verify?token='+randomBytes(32).toString('base64url'));
    assert.equal(legacy.headers.get('location'),'/inventory?auth_error=code_required');
  });

  await test('Role changes and revoked Alianza membership are checked when a code is entered',async()=>{
    const email='changed-role@example.test';
    const first=await codeFor(email);
    assert.equal((await first.client.verify(first.code)).status,200);
    const changed=await fixtureCode(email,new Client());
    await query("UPDATE Users SET role='host_admin' WHERE email=@email",{email});
    assert.equal((await changed.client.verify(changed.code)).status,401);
    assert(!changed.client.jar.has('__Host-alianza_vendor_session'));
    assert.equal((await first.client.call('/inventory')).status,403);

    const bannedEmail='banned-after-enrollment@example.test';
    const pending=await codeFor(bannedEmail);
    addAuthUser(bannedEmail,{banned_until:'2099-01-01T00:00:00Z'});
    assert.equal((await pending.client.verify(pending.code)).status,401);
    assert(!pending.client.jar.has('__Host-alianza_vendor_session'));
  });

  await test('Codes expire and are blocked after five wrong attempts',async()=>{
    const data=await codeFor('wrong-code@example.test');
    const wrong={...data.code,code:data.code.code==='000000'?'000001':'000000'};
    for(let attempt=0;attempt<5;attempt++) assert.equal((await data.client.verify(wrong)).status,401);
    assert.equal((await data.client.verify(data.code)).status,401);
    const expired=await codeFor('expired-code@example.test');
    await query('UPDATE SignInCodeChallenges SET expiresAt=DATEADD(second,-1,SYSUTCDATETIME()) WHERE id=@id',{id:expired.code.requestId});
    assert.equal((await expired.client.verify(expired.code)).status,401);
  });

  await test('A resend supersedes an earlier code and reuses the existing vendor account',async()=>{
    const email='vendor-one@example.test';
    const earlier=await fixtureCode(email,primary);
    const latest=await fixtureCode(email,primary);
    assert.equal((await primary.verify(earlier.code)).status,401);
    assert.equal((await primary.verify(latest.code)).status,200);
    assert.equal((await query('SELECT COUNT(*) AS count FROM Users WHERE email=@email',{email}))[0].count,1);
  });

  await test('Dedicated logout revokes only the vendor session and rejects cookie replay',async()=>{
    const standardRaw=randomBytes(32).toString('base64url'),vendorRaw=primary.jar.get('__Host-alianza_vendor_session')!;
    await query("INSERT INTO Sessions(tokenHash,userId,csrf,expiresAt) VALUES(@hash,@user,'fixture',DATEADD(day,1,SYSUTCDATETIME()))",{hash:sha(standardRaw),user:primaryUserId});
    primary.jar.set('sw_session',standardRaw);const logout=await primary.call('/alianza-auth/logout',{});assert.equal(logout.status,200);assert.equal(primary.jar.get('sw_session'),standardRaw);
    assert.equal((await query('SELECT COUNT(*) AS count FROM Sessions WHERE tokenHash=@hash',{hash:sha(standardRaw)}))[0].count,1);
    const replay=new Client();replay.jar.set('__Host-alianza_vendor_session',vendorRaw);await replay.boot();assert.equal((await replay.call('/inventory')).status,401);
  });

  await test('Session expiry and role revocation are enforced on every protected request',async()=>{
    await query("UPDATE AlianzaVendorSessions SET expiresAt=DATEADD(second,-1,SYSUTCDATETIME()) WHERE userId=@user AND revokedAt IS NULL",{user:(await query("SELECT id FROM Users WHERE email='vendor-two@example.test'"))[0].id});
    assert.equal((await other.call('/inventory')).status,401);
  });

  await test('The API emails fresh codes through Resend, retries once per outbox ID, and skips expired mail',async()=>{
    const {drainSignInResendMail,deliverSignInResendMail}=await import('../server/services/sign-in-mail.js');
    const originalFetch=globalThis.fetch;
    const smtpFixture={SMTP_HOST:'smtp.resend.com',SMTP_PASSWORD:'fixture-resend-key',SMTP_FROM:'Inventory Fixture <sender@example.test>'};
    const previous=Object.fromEntries(Object.keys(smtpFixture).map(name=>[name,process.env[name]]));
    Object.assign(process.env,smtpFixture);
    const acceptedEmail='direct-accepted@example.test',retryEmail='direct-retry@example.test',providerId=randomUUID();
    const calls:{to:string;key:string|null}[]=[];
    const expiredId=randomUUID();
    globalThis.fetch=async(input,init)=>{
      const url=new URL(input instanceof Request?input.url:String(input));
      if (url.href!=='https://api.resend.com/emails') return originalFetch(input,init);
      const headers=new Headers(init?.headers);
      assert.equal(init?.method,'POST');
      assert.equal(init?.redirect,'error');
      assert.equal(headers.get('authorization'),'Bearer fixture-resend-key');
      const mail=JSON.parse(String(init?.body));
      assert.equal(mail.from,smtpFixture.SMTP_FROM);
      assert([acceptedEmail,retryEmail].includes(mail.to));
      assert.match(mail.text,/code is \d{6}/);
      assert(!mail.text.includes('https://'));
      const firstForRecipient=!calls.some(call=>call.to===mail.to);
      calls.push({to:mail.to,key:headers.get('idempotency-key')});
      if (mail.to===retryEmail && firstForRecipient) return Response.json({name:'fixture'}, {status:503});
      return Response.json({id:providerId});
    };
    async function waitForMail(email:string,state:string) {
      for(let attempt=0;attempt<50;attempt++) {
        const [message]=await query(`
          SELECT TOP(1) id,state,attempts,lastError,data FROM OutboxMessages
          WHERE source LIKE 'sign-in-code:%' AND JSON_VALUE(data,'$.to')=@email
          ORDER BY createdAt DESC
        `,{email});
        if (message?.state===state && message.attempts>0) return message;
        await new Promise(resolve=>setTimeout(resolve,50));
      }
      throw new Error(`Sign-in code fixture did not reach ${state}.`);
    }
    try {
      await query("INSERT INTO OutboxMessages(id,type,source,data) VALUES(@id,'email',@source,@data)",{
        id:expiredId,source:`sign-in-code:${expiredId}`,
        data:{to:'expired@example.test',scope:'inventory'}
      });
      const client=new Client();await client.boot();
      for(const email of [acceptedEmail,retryEmail]) {
        addAuthUser(email);
        const response=await client.call('/alianza-enroll',{email});
        assert.equal(response.status,200);
        assert.equal(response.data.message,generic);
      }
      const accepted=await waitForMail(acceptedEmail,'sent');
      assert.equal(accepted.attempts,1);
      assert.equal(JSON.parse(accepted.data).resendEmailId,providerId);
      assert.equal(JSON.parse(accepted.data).text,undefined);

      const retry=await waitForMail(retryEmail,'resend_pending');
      assert.equal(retry.lastError,'Resend http_503');
      await query('UPDATE OutboxMessages SET nextAttemptAt=SYSUTCDATETIME() WHERE id=@id',{id:retry.id});
      await Promise.all([drainSignInResendMail(),deliverSignInResendMail(retry.id)]);
      const sent=await waitForMail(retryEmail,'sent');
      assert.equal(sent.attempts,2);
      assert.equal(sent.lastError,null);
      const expectedKey=`sign-in-code/${retry.id}`;
      assert.deepEqual(calls.filter(call=>call.to===retryEmail).map(call=>call.key),[expectedKey,expectedKey]);
      assert.equal(calls.filter(call=>call.to===acceptedEmail).length,1);

      const [expired]=await query('SELECT state,data FROM OutboxMessages WHERE id=@id',{id:expiredId});
      assert.equal(expired.state,'expired');
      assert.equal(JSON.parse(expired.data).text,undefined);
    } finally {
      globalThis.fetch=originalFetch;
      for(const [name,value] of Object.entries(previous)) {
        if (value===undefined) delete process.env[name];
        else process.env[name]=value;
      }
    }
  });
} catch {process.exitCode=1;}
finally {
  server.close();alianzaServer.close();await closeDb();await mkdir('test-results',{recursive:true});
  await writeFile('test-results/alianza-vendor.json',JSON.stringify({database:process.env.SQL_DATABASE,alianza:'local read-only HTTP fixture; no live Alianza data or email delivery',results},null,2));
  console.log(`${results.filter(result=>result.status==='passed').length}/${results.length} Alianza integration checks passed. Database retained for inspection: ${process.env.SQL_DATABASE}`);
}
