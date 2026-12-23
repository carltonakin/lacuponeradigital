import {describe,expect,it,vi} from 'vitest';
import {AlianzaLookupUnavailable,isActiveAlianzaMember,normalizeAlianzaEmail,verifyTurnstile} from '../server/alianza';
import {ALIANZA_SESSION_SECONDS,alianzaCookieOptions,alianzaInventoryInput} from '../server/services/alianza-vendor';

const env={
  ALIANZA_SUPABASE_URL:'https://alianza.example.test',
  ALIANZA_SUPABASE_SERVICE_ROLE_KEY:'server-only-test-key',
  ALIANZA_MEMBERS_TABLE:'members',ALIANZA_EMAIL_COLUMN:'email',
  ALIANZA_ACTIVE_COLUMN:'status',ALIANZA_ACTIVE_VALUE:'active'
};

describe('Alianza membership lookup',()=>{
  it('normalizes an email and rejects wildcard matching characters',()=>{
    expect(normalizeAlianzaEmail('  Vendor@Example.COM ')).toBe('vendor@example.com');
    for (const value of ['vendor%test@example.com','vendor_test@example.com','vendor*test@example.com','vendor\\test@example.com']) {
      expect(()=>normalizeAlianzaEmail(value)).toThrow();
    }
  });

  it('uses one bounded GET with server credentials and requires an exact returned email',async()=>{
    const fetchImpl=vi.fn(async(input:URL|RequestInfo,init?:RequestInit)=>{
      const url=new URL(String(input));
      expect(init?.method).toBe('GET');
      expect(init?.redirect).toBe('error');
      expect((init?.headers as Record<string,string>).apikey).toBe(env.ALIANZA_SUPABASE_SERVICE_ROLE_KEY);
      expect(url.pathname).toBe('/rest/v1/members');
      expect(url.searchParams.get('email')).toBe('ilike.vendor@example.com');
      expect(url.searchParams.get('status')).toBe('eq.active');
      return new Response(JSON.stringify([{id:'member-1',email:'VENDOR@example.com'}]),{status:200});
    });
    await expect(isActiveAlianzaMember('vendor@example.com',{env,fetchImpl})).resolves.toBe(true);
    expect(fetchImpl).toHaveBeenCalledOnce();

    const mismatch=vi.fn(async()=>new Response(JSON.stringify([{id:'member-2',email:'other@example.com'}]),{status:200}));
    await expect(isActiveAlianzaMember('vendor@example.com',{env,fetchImpl:mismatch})).resolves.toBe(false);
  });

  it('fails closed for missing configuration, upstream failures, and malformed payloads',async()=>{
    await expect(isActiveAlianzaMember('vendor@example.com',{env:{}})).rejects.toBeInstanceOf(AlianzaLookupUnavailable);
    await expect(isActiveAlianzaMember('vendor@example.com',{env:{...env,NODE_ENV:'production',ALIANZA_SUPABASE_URL:'http://alianza.example.test'}})).rejects.toBeInstanceOf(AlianzaLookupUnavailable);
    await expect(isActiveAlianzaMember('vendor@example.com',{env,fetchImpl:vi.fn(async()=>new Response('denied',{status:403}))})).rejects.toBeInstanceOf(AlianzaLookupUnavailable);
    await expect(isActiveAlianzaMember('vendor@example.com',{env,fetchImpl:vi.fn(async()=>new Response('{}',{status:200}))})).rejects.toBeInstanceOf(AlianzaLookupUnavailable);
  });
});

describe('Alianza vendor input boundaries',()=>{
  it('enforces configured Turnstile instead of accepting a missing token',async()=>{
    expect(await verifyTurnstile(undefined,'127.0.0.1',{env:{TURNSTILE_SECRET_KEY:'secret'}})).toBe(false);
    const fetchImpl=vi.fn(async(_input:URL|RequestInfo,init?:RequestInit)=>{
      expect(init?.method).toBe('POST');
      expect(String(init?.body)).toContain('secret=secret');
      return new Response(JSON.stringify({success:true}),{status:200});
    });
    await expect(verifyTurnstile('valid-test-token','127.0.0.1',{env:{TURNSTILE_SECRET_KEY:'secret'},fetchImpl})).resolves.toBe(true);
  });

  it('rejects ownership and role fields and validates inventory limits',()=>{
    const valid={name:'Coffee',sku:'AL-1',category:'food',description:'Fresh',price:'12.50',stock:4,status:'active'};
    expect(alianzaInventoryInput.parse(valid)).toEqual(valid);
    expect(()=>alianzaInventoryInput.parse({...valid,vendorId:'forged'})).toThrow();
    expect(()=>alianzaInventoryInput.parse({...valid,role:'admin'})).toThrow();
    expect(()=>alianzaInventoryInput.parse({...valid,price:'-1'})).toThrow();
    expect(()=>alianzaInventoryInput.parse({...valid,stock:1000001})).toThrow();
  });

  it('keeps the dedicated cookie host-only and valid for exactly 90 days',()=>{
    expect(ALIANZA_SESSION_SECONDS).toBe(7776000);
    expect(alianzaCookieOptions).toMatchObject({httpOnly:true,secure:true,sameSite:'lax',path:'/',maxAge:7776000000});
    expect(alianzaCookieOptions).not.toHaveProperty('domain');
  });
});
