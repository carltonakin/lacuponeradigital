import { z } from 'zod';

const identifier = /^[A-Za-z_][A-Za-z0-9_]*$/;
const wildcard = /[%_*\\]/;
const emailSchema = z.string().trim().max(254).pipe(z.email());

export class AlianzaLookupUnavailable extends Error {
  constructor(public readonly reason: string) {
    super('Alianza membership lookup is unavailable.');
  }
}

export type AlianzaEnvironment = {
  NODE_ENV?: string;
  ALIANZA_SUPABASE_URL?: string;
  ALIANZA_SUPABASE_SERVICE_ROLE_KEY?: string;
  ALIANZA_MEMBERS_TABLE?: string;
  ALIANZA_EMAIL_COLUMN?: string;
  ALIANZA_ACTIVE_COLUMN?: string;
  ALIANZA_ACTIVE_VALUE?: string;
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
  if (!['https:','http:'].includes(url.protocol)) throw new AlianzaLookupUnavailable('configuration_invalid');
  if (env.NODE_ENV==='production' && url.protocol!=='https:') throw new AlianzaLookupUnavailable('configuration_invalid');
  const table=env.ALIANZA_MEMBERS_TABLE?.trim() || 'members';
  const emailColumn=env.ALIANZA_EMAIL_COLUMN?.trim() || 'email';
  const activeColumn=env.ALIANZA_ACTIVE_COLUMN?.trim() || 'status';
  const activeValue=env.ALIANZA_ACTIVE_VALUE?.trim() || 'active';
  if (![table,emailColumn,activeColumn].every(value=>identifier.test(value)) || !activeValue || activeValue.length>100) {
    throw new AlianzaLookupUnavailable('configuration_invalid');
  }
  return {url,key,table,emailColumn,activeColumn,activeValue};
}

export async function isActiveAlianzaMember(
  value: unknown,
  options: {env?: AlianzaEnvironment; fetchImpl?: typeof fetch; timeoutMs?: number} = {}
) {
  const email=normalizeAlianzaEmail(value);
  const settings=readSettings(options.env || process.env);
  const url=new URL(`/rest/v1/${settings.table}`,settings.url);
  url.searchParams.set('select',`id,${settings.emailColumn}`);
  url.searchParams.set(settings.emailColumn,`ilike.${email}`);
  url.searchParams.set(settings.activeColumn,`eq.${settings.activeValue}`);
  url.searchParams.set('limit','1');
  let response: Response;
  try {
    response=await (options.fetchImpl || fetch)(url,{
      method:'GET',redirect:'error',signal:AbortSignal.timeout(options.timeoutMs || 5000),
      headers:{apikey:settings.key,Authorization:`Bearer ${settings.key}`,Accept:'application/json'}
    });
  } catch {
    throw new AlianzaLookupUnavailable('network_failure');
  }
  if (!response.ok) throw new AlianzaLookupUnavailable(`upstream_${response.status}`);
  let rows: unknown;
  try { rows=await response.json(); }
  catch { throw new AlianzaLookupUnavailable('invalid_json'); }
  if (!Array.isArray(rows)) throw new AlianzaLookupUnavailable('invalid_payload');
  return rows.some(row=>{
    if (!row || typeof row!=='object') return false;
    const found=(row as Record<string,unknown>)[settings.emailColumn];
    return typeof found==='string' && found.trim().toLowerCase()===email;
  });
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
