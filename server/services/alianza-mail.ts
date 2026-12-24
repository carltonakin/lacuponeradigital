import { z } from 'zod';
import { parse, query } from '../db.js';

const sourcePrefix = 'alianza-login:';
const maxAttempts = 5;
const resendUrl = 'https://api.resend.com/emails';
const mailSchema = z.object({to:z.email(),subject:z.string().min(1),text:z.string().min(1)});
const responseSchema = z.object({id:z.uuid()});
type MailJob = {id:string;data:string;attempts:number};
type ResendSettings = {key:string;from:string};
type Delivery = {id:string} | {error:string;retryable:boolean;retryAfter?:number};

// Resend-owned states stay outside the SMTP worker's pending/processing queue.
export function alianzaMailState() {
  return process.env.SMTP_HOST?.trim().toLowerCase()==='smtp.resend.com' ? 'resend_pending' : 'pending';
}

function resendSettings():ResendSettings|undefined {
  const key=process.env.SMTP_PASSWORD?.trim(),from=process.env.SMTP_FROM?.trim();
  if (alianzaMailState()==='resend_pending' && key && from) return {key,from};
}

const liveLink = `EXISTS (
  SELECT 1 FROM AlianzaMagicTokens AS t JOIN Users AS u ON u.id=t.userId
  WHERE t.tokenHash=CONVERT(char(64),SUBSTRING(m.source,${sourcePrefix.length+1},64))
    AND t.purpose='vendor_login' AND t.usedAt IS NULL AND t.expiresAt>SYSUTCDATETIME()
    AND u.role='vendor' AND u.status='active'
)`;

export async function expireUndeliverableAlianzaMail() {
  await query(`
    UPDATE m SET state='expired',lastError=NULL,
      data=CASE WHEN ISJSON(m.data)=1 THEN JSON_MODIFY(m.data,'$.text',NULL) ELSE '{}' END
    FROM OutboxMessages AS m
    WHERE m.type='email' AND m.source LIKE '${sourcePrefix}%'
      AND (m.state IN ('pending','resend_pending')
        OR (m.state='resend_sending' AND m.lockedAt<DATEADD(second,-90,SYSUTCDATETIME()))
        OR (m.state='processing' AND m.lockedAt<DATEADD(minute,-10,SYSUTCDATETIME())))
      AND NOT ${liveLink}
  `);
}

async function send(job:MailJob,settings:ResendSettings):Promise<Delivery> {
  let payload:unknown;
  try { payload=parse(job.data); }
  catch { return {error:'invalid_message',retryable:false}; }
  const mail=mailSchema.safeParse(payload);
  if (!mail.success) return {error:'invalid_message',retryable:false};
  try {
    const response=await fetch(resendUrl,{
      method:'POST',redirect:'error',signal:AbortSignal.timeout(6000),
      headers:{
        Authorization:`Bearer ${settings.key}`,
        'Content-Type':'application/json',
        'Idempotency-Key':`alianza-magic-link/${job.id}`
      },
      body:JSON.stringify({from:settings.from,...mail.data})
    });
    if (!response.ok) {
      const retryAfter=Number(response.headers.get('retry-after'));
      return {
        error:`http_${response.status}`,
        retryable:response.status===408 || response.status===429 || response.status>=500,
        retryAfter:Number.isFinite(retryAfter) ? Math.min(1800,Math.ceil(retryAfter)) : undefined
      };
    }
    const accepted=responseSchema.safeParse(await response.json().catch(()=>null));
    return accepted.success ? accepted.data : {error:'invalid_response',retryable:true};
  } catch {
    return {error:'network_failure',retryable:true};
  }
}

async function deliverNext(settings:ResendSettings,id:string|null=null) {
  const [job]=await query<MailJob>(`
    UPDATE TOP(1) m WITH(UPDLOCK,READPAST)
    SET state='resend_sending',lockedAt=SYSUTCDATETIME(),attempts=m.attempts+1
    OUTPUT inserted.id,inserted.data,inserted.attempts
    FROM OutboxMessages AS m
    WHERE m.type='email' AND m.source LIKE '${sourcePrefix}%'
      AND (@id IS NULL OR m.id=TRY_CONVERT(uniqueidentifier,@id))
      AND (m.state='resend_pending' OR (m.state='resend_sending' AND m.lockedAt<DATEADD(second,-90,SYSUTCDATETIME())))
      AND m.nextAttemptAt<=SYSUTCDATETIME() AND m.attempts<@maxAttempts AND ${liveLink}
  `,{id,maxAttempts});
  if (!job) return false;
  const result=await send(job,settings);
  const claim={id:job.id,attempts:job.attempts};
  if ('id' in result) {
    await query(`
      UPDATE OutboxMessages SET state='sent',lastError=NULL,
        data=JSON_MODIFY(JSON_MODIFY(data,'$.text',NULL),'$.resendEmailId',@providerId)
      WHERE id=@id AND state='resend_sending' AND attempts=@attempts
    `,{...claim,providerId:result.id});
  } else {
    console.warn('Alianza Magic Link delivery failed:',result.error);
    const retry=result.retryable && job.attempts<maxAttempts;
    const delay=Math.max(15*2**(job.attempts-1),result.retryAfter??0);
    await query(`
      UPDATE OutboxMessages SET state=@state,lastError=@error,nextAttemptAt=DATEADD(second,@delay,SYSUTCDATETIME()),
        data=CASE WHEN @retry=1 THEN data WHEN ISJSON(data)=1 THEN JSON_MODIFY(data,'$.text',NULL) ELSE '{}' END
      WHERE id=@id AND state='resend_sending' AND attempts=@attempts
    `,{...claim,state:retry?'resend_pending':'failed',error:`Resend ${result.error}`,delay,retry});
  }
  return true;
}

export async function deliverAlianzaResendMail(id:string) {
  const settings=resendSettings();
  if (settings) await deliverNext(settings,id);
}

export async function drainAlianzaResendMail() {
  const settings=resendSettings();
  if (!settings) return;
  await expireUndeliverableAlianzaMail();
  for (let i=0;i<5;i++) {
    if (!await deliverNext(settings)) break;
  }
}

export function startAlianzaResendMail() {
  if (alianzaMailState()!=='resend_pending') return;
  if (!resendSettings()) {
    console.warn('Alianza Magic Link delivery requires SMTP_PASSWORD and SMTP_FROM.');
    return;
  }
  console.log('Alianza Magic Link delivery: Resend API.');
  let running=false;
  async function tick() {
    if (running) return;
    running=true;
    try { await drainAlianzaResendMail(); }
    catch { console.warn('Alianza Magic Link outbox retry deferred.'); }
    finally { running=false; }
  }
  void tick();
  setInterval(tick,30_000).unref();
}
