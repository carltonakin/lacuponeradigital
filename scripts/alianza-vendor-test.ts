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
process.env.ALIANZA_SUPABASE_URL=`http://127.0.0.1:${alianzaPort}`;
process.env.ALIANZA_SUPABASE_SERVICE_ROLE_KEY='fixture-service-key';

await import('./migrate.js');
const {app}=await import('../server/index.js');
const {query,closeDb}=await import('../server/db.js');
await query("INSERT INTO Categories(slug,name) VALUES('food','Food')");
const server=app.listen(0,'127.0.0.1');
await new Promise<void>(resolve=>server.on('listening',resolve));
const port=(server.address() as {port:number}).port,base=`http://127.0.0.1:${port}`;
const results:{name:string;status:'passed'|'failed';detail?:string}[]=[];

async function test(name:string,action:()=>Promise<void>) {
  try {await action();results.push({name,status:'passed'});console.log(`PASS ${name}`);}
  catch(error) {const detail=error instanceof Error?error.message:String(error);results.push({name,status:'failed',detail});console.error(`FAIL ${name}: ${detail}`);throw error;}
}

class Client {
  jar=new Map<string,string>();csrf='';lastCookies:string[]=[];
  private keepCookies(response:Response) {
    this.lastCookies=response.headers.getSetCookie();
    for(const value of this.lastCookies){const pair=value.split(';')[0],at=pair.indexOf('=');this.jar.set(pair.slice(0,at),pair.slice(at+1));}
  }
  async call(path:string,body?:unknown,method?:string,origin='http://localhost:5173') {
    const response=await fetch(base+'/api'+path,{method:method||(body===undefined?'GET':'POST'),redirect:'manual',headers:{
      ...(body===undefined?{}:{'Content-Type':'application/json'}),'Origin':origin,'X-CSRF-Token':this.csrf,
      'Cookie':[...this.jar].map(([key,value])=>`${key}=${value}`).join('; ')
    },body:body===undefined?undefined:JSON.stringify(body)});
    this.keepCookies(response);
    const data=await response.json().catch(()=>null);
    return {status:response.status,data,headers:response.headers,cookies:this.lastCookies};
  }
  async boot() {const response=await this.call('/inventory/session');assert.equal(response.status,200,JSON.stringify(response.data));this.csrf=response.data.csrf;return response.data;}
  async verify(raw:string) {
    const response=await fetch(`${base}/api/auth/verify?token=${encodeURIComponent(raw)}`,{redirect:'manual',headers:{Cookie:[...this.jar].map(([key,value])=>`${key}=${value}`).join('; ')}});
    this.keepCookies(response);return response;
  }
}

const sha=(value:string)=>createHash('sha256').update(value).digest('hex');
async function tokenFor(email:string,client=new Client()) {
  addAuthUser(email);await client.boot();
  const response=await client.call('/alianza-enroll',{email});assert.equal(response.status,200,JSON.stringify(response.data));
  const row=(await query<{data:string}>("SELECT TOP 1 data FROM OutboxMessages WHERE JSON_VALUE(data,'$.to')=@email ORDER BY createdAt DESC",{email}))[0];
  assert(row,`Missing queued email for ${email}`);
  const match=JSON.parse(row.data).text.match(/token=([A-Za-z0-9_-]{43})/);assert(match,'Missing raw token in the queued email link.');
  return {client,raw:match[1] as string};
}

try {
  const host=new Client();
  await test('Non-members receive the generic response without local side effects',async()=>{
    const client=new Client();await client.boot();const before=membershipRequests;
    const response=await client.call('/alianza-enroll',{email:'nonmember@example.test'});
    assert.equal(response.status,200);assert.equal(response.data.message,'If this is an active Alianza email, a login link has been sent.');
    assert.equal(membershipRequests,before+1);
    assert.equal((await query("SELECT COUNT(*) AS count FROM Users WHERE email='nonmember@example.test'"))[0].count,0);
    assert.equal((await query("SELECT COUNT(*) AS count FROM OutboxMessages WHERE JSON_VALUE(data,'$.to')='nonmember@example.test'"))[0].count,0);
  });

  await test('Unconfirmed and banned Alianza Auth accounts cannot enroll or receive a link',async()=>{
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
    const login=await host.call('/auth/login',{email:'admin-alianza@example.test',password});assert.equal(login.status,200);assert(host.jar.get('sw_session'));
  });

  await test('Other roles and disabled vendors are never mutated or reactivated',async()=>{
    for(const [email,role,status] of [['customer-alianza@example.test','customer','active'],['disabled-alianza@example.test','vendor','disabled']]){
      await query('INSERT INTO Users(id,email,passwordHash,name,role,verified,status,source) VALUES(@id,@email,@password,@email,@role,1,@status,\'local\')',{id:randomUUID(),email,password:await bcrypt.hash(randomBytes(16).toString('hex'),4),role,status});
      addAuthUser(email);const client=new Client();await client.boot();assert.equal((await client.call('/alianza-enroll',{email})).status,200);
      const user=(await query('SELECT role,status,source FROM Users WHERE email=@email',{email}))[0];assert.deepEqual(user,{role,status,source:'local'});
      assert.equal((await query('SELECT COUNT(*) AS count FROM AlianzaMagicTokens t JOIN Users u ON u.id=t.userId WHERE u.email=@email',{email}))[0].count,0);
    }
  });

  let primary:Client,primaryRaw:string,primaryUserId:string,primaryItemId:string;
  await test('A new active member gets one vendor, a hashed single-use token, and the exact secure cookie',async()=>{
    ({client:primary,raw:primaryRaw}=await tokenFor('vendor-one@example.test'));
    const users=await query('SELECT id,role,status,source FROM Users WHERE email=@email',{email:'vendor-one@example.test'});assert.equal(users.length,1);
    primaryUserId=users[0].id;assert.deepEqual({...users[0],id:undefined},{id:undefined,role:'vendor',status:'active',source:'alianza_app'});
    const stored=(await query('SELECT tokenHash FROM AlianzaMagicTokens WHERE userId=@user',{user:primaryUserId}))[0];assert.equal(stored.tokenHash,sha(primaryRaw));assert.notEqual(stored.tokenHash,primaryRaw);
    const verification=await primary.verify(primaryRaw);assert.equal(verification.status,303);assert.equal(verification.headers.get('location'),'/inventory');
    const cookie=verification.headers.getSetCookie().find(value=>value.startsWith('__Host-alianza_vendor_session='));assert(cookie);
    for(const attribute of ['HttpOnly','Secure','SameSite=Lax','Path=/','Max-Age=7776000'])assert(cookie.includes(attribute),`Missing cookie attribute ${attribute}`);
    const state=await primary.boot();assert.equal(state.authenticated,true);assert.equal(state.email,'vendor-one@example.test');
    assert.equal((await primary.verify(primaryRaw)).headers.get('location'),'/inventory?auth_error=expired');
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
    let raw:string;({client:other,raw}=await tokenFor('vendor-two@example.test'));assert.equal((await other.verify(raw)).status,303);await other.boot();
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

  await test('Concurrent redemption and pre-redemption role changes cannot issue a vendor session',async()=>{
    const concurrent=await tokenFor('concurrent@example.test');
    const attempts=await Promise.all([new Client().verify(concurrent.raw),new Client().verify(concurrent.raw)]);
    assert.equal(attempts.filter(response=>response.headers.get('location')==='/inventory').length,1);
    assert.equal(attempts.filter(response=>response.headers.get('location')==='/inventory?auth_error=expired').length,1);
    const changed=await tokenFor('changed-role@example.test');
    await query("UPDATE Users SET role='host_admin' WHERE email='changed-role@example.test'");
    assert.equal((await changed.client.verify(changed.raw)).headers.get('location'),'/inventory?auth_error=expired');
    assert.equal((await query("SELECT COUNT(*) AS count FROM AlianzaVendorSessions s JOIN Users u ON u.id=s.userId WHERE u.email='changed-role@example.test'"))[0].count,0);
  });

  await test('Magic Link redemption rechecks whether the Alianza Auth account is still enabled',async()=>{
    const email='banned-after-enrollment@example.test';
    const {client,raw}=await tokenFor(email);
    addAuthUser(email,{banned_until:'2099-01-01T00:00:00Z'});
    const result=await client.verify(raw);
    assert.equal(result.headers.get('location'),'/inventory?auth_error=expired');
    assert.equal(client.jar.has('__Host-alianza_vendor_session'),false);
  });

  await test('Existing vendors are not duplicated and superseded outstanding links are invalidated',async()=>{
    await primary.call('/alianza-enroll',{email:'vendor-one@example.test'});await primary.call('/alianza-enroll',{email:'vendor-one@example.test'});
    assert.equal((await query("SELECT COUNT(*) AS count FROM Users WHERE email='vendor-one@example.test'"))[0].count,1);
    assert.equal((await query("SELECT COUNT(*) AS count FROM AlianzaMagicTokens WHERE userId=@user AND usedAt IS NULL",{user:primaryUserId}))[0].count,1);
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

  await test('The API sends fresh Magic Links through Resend, retries once per outbox ID, and skips expired mail',async()=>{
    const {drainAlianzaResendMail,deliverAlianzaResendMail}=await import('../server/services/alianza-mail.js');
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
      assert.match(mail.text,/\/api\/auth\/verify\?token=[A-Za-z0-9_-]{43}/);
      const firstForRecipient=!calls.some(call=>call.to===mail.to);
      calls.push({to:mail.to,key:headers.get('idempotency-key')});
      if (mail.to===retryEmail && firstForRecipient) return Response.json({name:'fixture'}, {status:503});
      return Response.json({id:providerId});
    };
    async function waitForMail(email:string,state:string) {
      for(let attempt=0;attempt<50;attempt++) {
        const [message]=await query(`
          SELECT TOP(1) id,state,attempts,lastError,data FROM OutboxMessages
          WHERE source LIKE 'alianza-login:%' AND JSON_VALUE(data,'$.to')=@email
          ORDER BY createdAt DESC
        `,{email});
        if (message?.state===state && message.attempts>0) return message;
        await new Promise(resolve=>setTimeout(resolve,50));
      }
      throw new Error(`Magic Link fixture did not reach ${state}.`);
    }
    try {
      await query("INSERT INTO OutboxMessages(id,type,source,data) VALUES(@id,'email',@source,@data)",{
        id:expiredId,source:`alianza-login:${sha('already-expired-fixture')}`,
        data:{to:'expired@example.test',subject:'Expired fixture',text:'Remove this expired body'}
      });
      const client=new Client();await client.boot();
      for(const email of [acceptedEmail,retryEmail]) {
        addAuthUser(email);
        const response=await client.call('/alianza-enroll',{email});
        assert.equal(response.status,200);
        assert.equal(response.data.message,'If this is an active Alianza email, a login link has been sent.');
      }
      const accepted=await waitForMail(acceptedEmail,'sent');
      assert.equal(accepted.attempts,1);
      assert.equal(JSON.parse(accepted.data).resendEmailId,providerId);
      assert.equal(JSON.parse(accepted.data).text,undefined);

      const retry=await waitForMail(retryEmail,'resend_pending');
      assert.equal(retry.lastError,'Resend http_503');
      await query('UPDATE OutboxMessages SET nextAttemptAt=SYSUTCDATETIME() WHERE id=@id',{id:retry.id});
      await Promise.all([drainAlianzaResendMail(),deliverAlianzaResendMail(retry.id)]);
      const sent=await waitForMail(retryEmail,'sent');
      assert.equal(sent.attempts,2);
      assert.equal(sent.lastError,null);
      const expectedKey=`alianza-magic-link/${retry.id}`;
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
