import { z } from 'zod';

const wildcard = /[%_*\\]/;
const emailSchema = z.string().trim().max(254).pipe(z.email());
const authPageSize = 25;
const maxAuthPages = 4;
const authTimestamp = z.iso.datetime({offset:true}).nullish();
const authUsersPage = z.object({
  users:z.array(z.object({
    id:z.uuid().optional(),
    email:z.string().nullish(),
    role:z.string(),
    email_confirmed_at:authTimestamp,
    banned_until:authTimestamp,
    deleted_at:authTimestamp,
    is_anonymous:z.boolean().optional()
  })).max(authPageSize)
});

export class AlianzaLookupUnavailable extends Error {
  constructor(public readonly reason: string) {
    super('Alianza membership lookup is unavailable.');
  }
}

export type AlianzaEnvironment = {
  NODE_ENV?: string;
  ALIANZA_SUPABASE_URL?: string;
  ALIANZA_SUPABASE_SERVICE_ROLE_KEY?: string;
};

export function normalizeAlianzaEmail(value: unknown) {
  const email=emailSchema.parse(value).toLowerCase();
  if (wildcard.test(email)) throw new z.ZodError([{
    code:'custom',path:['email'],message:'Email contains unsupported wildcard characters.'
  }]);
  return email;
}

function readSettings(env: AlianzaEnvironment) {
  const base=env.ALIANZA_SUPABASE_URL?.trim();
  const key=env.ALIANZA_SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!base || !key) throw new AlianzaLookupUnavailable('configuration_missing');
  let url: URL;
  try { url=new URL(base); }
  catch { throw new AlianzaLookupUnavailable('configuration_invalid'); }
  const isLocalFixture=env.NODE_ENV!=='production' && url.protocol==='http:'
    && ['localhost','127.0.0.1','[::1]'].includes(url.hostname);
  if ((url.protocol!=='https:' && !isLocalFixture) || url.username || url.password) {
    throw new AlianzaLookupUnavailable('configuration_invalid');
  }
  return {url,key};
}

type LookupOptions = {env?: AlianzaEnvironment; fetchImpl?: typeof fetch; timeoutMs?: number};

async function findActiveAlianzaAccount(
  value: unknown,
  options: LookupOptions
) {
  const email=normalizeAlianzaEmail(value);
  const {url:base,key}=readSettings(options.env || process.env);
  const signal=AbortSignal.timeout(options.timeoutMs ?? 5000);
  const headers:Record<string,string>={apikey:key,Accept:'application/json'};
  if (!key.startsWith('sb_secret_')) headers.Authorization=`Bearer ${key}`;

  for (let page=1;page<=maxAuthPages;page++) {
    const url=new URL('/auth/v1/admin/users',base);
    url.search=new URLSearchParams({filter:email,page:String(page),per_page:String(authPageSize)}).toString();
    let response:Response;
    try {
      response=await (options.fetchImpl || fetch)(url,{method:'GET',redirect:'error',signal,headers});
    } catch {
      throw new AlianzaLookupUnavailable('network_failure');
    }
    if (!response.ok) throw new AlianzaLookupUnavailable(`upstream_${response.status}`);

    let payload:unknown;
    try { payload=await response.json(); }
    catch { throw new AlianzaLookupUnavailable('invalid_json'); }
    const result=authUsersPage.safeParse(payload);
    if (!result.success) throw new AlianzaLookupUnavailable('invalid_payload');

    // Auth's filter matches substrings, including in display names. Only an exact email can qualify.
    const now=Date.now();
    const account=result.data.users.find(user=>
      user.email?.trim().toLowerCase()===email && user.role==='authenticated'
      && user.email_confirmed_at && !user.is_anonymous && !user.deleted_at
      && (!user.banned_until || Date.parse(user.banned_until)<=now)
    );
    if (account) return account;

    const total=response.headers.get('x-total-count');
    if (total!==null && !/^\d+$/.test(total)) throw new AlianzaLookupUnavailable('invalid_pagination');
    const hasNext=total===null ? result.data.users.length===authPageSize : Number(total)>page*authPageSize;
    if (!hasNext) return undefined;
  }
  throw new AlianzaLookupUnavailable('result_limit');
}

export async function isActiveAlianzaMember(value:unknown,options:LookupOptions={}) {
  return Boolean(await findActiveAlianzaAccount(value,options));
}

const businessProfileSchema=z.array(z.object({business_name:z.string().nullable(),bio:z.string().nullable()})).max(1);

export async function readAlianzaBusinessProfile(email:string,options:LookupOptions={}) {
  const account=await findActiveAlianzaAccount(email,options);
  if (!account) return null;
  if (!account.id) throw new AlianzaLookupUnavailable('missing_account_id');
  const {url:base,key}=readSettings(options.env || process.env);
  const url=new URL('/rest/v1/profiles',base);
  url.search=new URLSearchParams({id:`eq.${account.id}`,select:'business_name,bio',limit:'2'}).toString();
  const headers:Record<string,string>={apikey:key,Accept:'application/json'};
  if (!key.startsWith('sb_secret_')) headers.Authorization=`Bearer ${key}`;
  let response:Response;
  try {
    response=await (options.fetchImpl || fetch)(url,{
      method:'GET',redirect:'error',headers,signal:AbortSignal.timeout(options.timeoutMs ?? 5000)
    });
  } catch {
    throw new AlianzaLookupUnavailable('profile_network_failure');
  }
  if (!response.ok) throw new AlianzaLookupUnavailable(`profile_upstream_${response.status}`);
  const result=businessProfileSchema.safeParse(await response.json().catch(()=>null));
  if (!result.success) throw new AlianzaLookupUnavailable('invalid_profile_payload');
  const profile=result.data[0];
  return {businessName:profile?.business_name?.trim()||'',bio:profile?.bio?.trim()||''};
}

export async function verifyTurnstile(
  token: unknown,
  remoteIp: string | undefined,
  options: {env?: NodeJS.ProcessEnv; fetchImpl?: typeof fetch; timeoutMs?: number} = {}
) {
  const env=options.env || process.env;
  const secret=env.TURNSTILE_SECRET_KEY?.trim();
  if (!secret) return true;
  if (typeof token!=='string' || token.length<10 || token.length>2048) return false;
  const body=new URLSearchParams({secret,response:token});
  if (remoteIp) body.set('remoteip',remoteIp);
  let response: Response;
  try {
    response=await (options.fetchImpl || fetch)('https://challenges.cloudflare.com/turnstile/v0/siteverify',{
      method:'POST',redirect:'error',signal:AbortSignal.timeout(options.timeoutMs || 5000),
      headers:{'Content-Type':'application/x-www-form-urlencoded'},body
    });
  } catch { return false; }
  if (!response.ok) return false;
  const result=await response.json().catch(()=>null) as {success?:boolean} | null;
  return result?.success===true;
}
