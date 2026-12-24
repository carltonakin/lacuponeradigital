import {describe,expect,it,vi} from 'vitest';
import {AlianzaLookupUnavailable,isActiveAlianzaMember,normalizeAlianzaEmail,verifyTurnstile} from '../server/alianza';
import {ALIANZA_SESSION_SECONDS,alianzaCookieOptions} from '../server/inventory-session';
import {alianzaInventoryInput} from '../server/services/alianza-vendor';

const env={
  ALIANZA_SUPABASE_URL:'https://alianza.example.test',
  ALIANZA_SUPABASE_SERVICE_ROLE_KEY:'server-only-test-key'
};
const authUser={email:'VENDOR@example.com',role:'authenticated',email_confirmed_at:'2026-01-01T00:00:00Z'};
const authResponse=(users:unknown[],total=users.length)=>Response.json({users},{headers:{'x-total-count':String(total)}});

describe('Alianza membership lookup',()=>{
  it('normalizes an email and rejects wildcard matching characters',()=>{
    expect(normalizeAlianzaEmail('  Vendor@Example.COM ')).toBe('vendor@example.com');
    for (const value of ['vendor%test@example.com','vendor_test@example.com','vendor*test@example.com','vendor\\test@example.com']) {
      expect(()=>normalizeAlianzaEmail(value)).toThrow();
    }
  });

  it('reads filtered Auth users with a GET, server credentials, and a timeout',async()=>{
    const fetchImpl=vi.fn(async(input:URL|RequestInfo,init?:RequestInit)=>{
      const url=new URL(String(input));
      expect(init?.method).toBe('GET');
      expect(init?.redirect).toBe('error');
      expect(init?.signal).toBeInstanceOf(AbortSignal);
      expect((init?.headers as Record<string,string>).apikey).toBe(env.ALIANZA_SUPABASE_SERVICE_ROLE_KEY);
      expect((init?.headers as Record<string,string>).Authorization).toBe('Bearer server-only-test-key');
      expect(url.pathname).toBe('/auth/v1/admin/users');
      expect(url.searchParams.get('filter')).toBe('vendor@example.com');
      expect(url.searchParams.get('page')).toBe('1');
      return authResponse([authUser]);
    });
    await expect(isActiveAlianzaMember('vendor@example.com',{env,fetchImpl})).resolves.toBe(true);
    expect(fetchImpl).toHaveBeenCalledOnce();
  });

  it('sends a Supabase secret key through the API key header',async()=>{
    const key='sb_secret_fixture';
    const fetchImpl=vi.fn(async(_input:URL|RequestInfo,init?:RequestInit)=>{
      expect(init?.headers).toEqual({apikey:key,Accept:'application/json'});
      return authResponse([authUser]);
    });
    await expect(isActiveAlianzaMember('vendor@example.com',{
      env:{...env,ALIANZA_SUPABASE_SERVICE_ROLE_KEY:key},fetchImpl
    })).resolves.toBe(true);
  });

  it.each([
    ['partial email match',{email:'other-vendor@example.com'}],
    ['unconfirmed email',{email_confirmed_at:null,phone_confirmed_at:'2026-01-01T00:00:00Z'}],
    ['currently banned account',{banned_until:'2099-01-01T00:00:00Z'}],
    ['deleted account',{deleted_at:'2026-01-01T00:00:00Z'}],
    ['anonymous account',{is_anonymous:true}],
    ['different role',{role:'anon'}]
  ])('rejects a %s',async(_label,override)=>{
    const fetchImpl=vi.fn(async()=>authResponse([{...authUser,...override}]));
    await expect(isActiveAlianzaMember('vendor@example.com',{env,fetchImpl})).resolves.toBe(false);
  });

  it('accepts an exact, confirmed account after its ban has expired',async()=>{
    const fetchImpl=vi.fn(async()=>authResponse([{...authUser,banned_until:'2020-01-01T00:00:00Z'}]));
    await expect(isActiveAlianzaMember('vendor@example.com',{env,fetchImpl})).resolves.toBe(true);
  });

  it('checks subsequent filtered pages under the same timeout and stops at its page limit',async()=>{
    const other={...authUser,email:'another@example.com'};
    const fetchImpl=vi.fn(async(input:URL|RequestInfo,_init?:RequestInit)=>{
      const page=new URL(String(input)).searchParams.get('page');
      return page==='2' ? authResponse([authUser],26) : authResponse(Array(25).fill(other),26);
    });
    await expect(isActiveAlianzaMember('vendor@example.com',{env,fetchImpl})).resolves.toBe(true);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(fetchImpl.mock.calls[0][1]?.signal).toBe(fetchImpl.mock.calls[1][1]?.signal);

    const tooMany=vi.fn(async()=>authResponse(Array(25).fill(other),150));
    await expect(isActiveAlianzaMember('vendor@example.com',{env,fetchImpl:tooMany})).rejects.toMatchObject({reason:'result_limit'});
    expect(tooMany).toHaveBeenCalledTimes(4);
  });

  it('fails closed for missing configuration, upstream failures, and malformed payloads',async()=>{
    await expect(isActiveAlianzaMember('vendor@example.com',{env:{}})).rejects.toBeInstanceOf(AlianzaLookupUnavailable);
    await expect(isActiveAlianzaMember('vendor@example.com',{env:{...env,NODE_ENV:'production',ALIANZA_SUPABASE_URL:'http://alianza.example.test'}})).rejects.toBeInstanceOf(AlianzaLookupUnavailable);
    await expect(isActiveAlianzaMember('vendor@example.com',{env,fetchImpl:vi.fn(async()=>new Response('denied',{status:403}))})).rejects.toBeInstanceOf(AlianzaLookupUnavailable);
    await expect(isActiveAlianzaMember('vendor@example.com',{env,fetchImpl:vi.fn(async()=>new Response('{}',{status:200}))})).rejects.toBeInstanceOf(AlianzaLookupUnavailable);
    await expect(isActiveAlianzaMember('vendor@example.com',{
      env,fetchImpl:vi.fn(async()=>authResponse([{...authUser,banned_until:'unknown'}]))
    })).rejects.toMatchObject({reason:'invalid_payload'});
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
