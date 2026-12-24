import { z } from 'zod';
import { parse, query } from '../db.js';
import {signInCodeMail,signInCodeMaxAttempts,signInMailPayload,signInMailPrefix} from '../sign-in-code.js';

const maxAttempts = 5;
const resendUrl = 'https://api.resend.com/emails';
const responseSchema = z.object({id:z.uuid()});
type MailJob = {id:string;data:string;attempts:number};
type ResendSettings = {key:string;from:string};
type Delivery = {id:string} | {error:string;retryable:boolean;retryAfter?:number};

// Resend-owned states stay outside the SMTP worker's pending/processing queue.
export function signInMailState() {
  return process.env.SMTP_HOST?.trim().toLowerCase()==='smtp.resend.com' ? 'resend_pending' : 'pending';
}

function resendSettings():ResendSettings|undefined {
  const key=process.env.SMTP_PASSWORD?.trim(),from=process.env.SMTP_FROM?.trim();
  if (signInMailState()==='resend_pending' && key && from) return {key,from};
}

const liveCode = `EXISTS (
  SELECT 1 FROM SignInCodeChallenges AS c LEFT JOIN Users AS u ON u.id=c.userId
  WHERE c.id=m.id AND c.usedAt IS NULL AND c.expiresAt>SYSUTCDATETIME() AND c.attempts<${signInCodeMaxAttempts}
    AND (c.userId IS NULL OR (u.status='active' AND u.role IN ('customer','vendor') AND u.email=c.email))
)`;

export async function expireUndeliverableSignInMail() {
  await query(`
    UPDATE m SET state='expired',lastError=NULL
    FROM OutboxMessages AS m
    WHERE m.type='email' AND m.source LIKE '${signInMailPrefix}%'
      AND (m.state IN ('pending','resend_pending')
        OR (m.state='resend_sending' AND m.lockedAt<DATEADD(second,-90,SYSUTCDATETIME()))
        OR (m.state='processing' AND m.lockedAt<DATEADD(minute,-10,SYSUTCDATETIME())))
      AND NOT ${liveCode}
  `);
}

export async function readQueuedSignInMail(id:string,data:unknown) {
  const [job]=await query(`SELECT m.id FROM OutboxMessages m WHERE m.id=@id AND ${liveCode}`,{id});
  return job?signInCodeMail(id,signInMailPayload.parse(data)):null;
}

async function send(job:MailJob,settings:ResendSettings):Promise<Delivery> {
  let payload:unknown;
  try { payload=parse(job.data); }
  catch { return {error:'invalid_message',retryable:false}; }
  const mail=signInMailPayload.safeParse(payload);
  if (!mail.success) return {error:'invalid_message',retryable:false};
  try {
    const response=await fetch(resendUrl,{
      method:'POST',redirect:'error',signal:AbortSignal.timeout(6000),
      headers:{
        Authorization:`Bearer ${settings.key}`,
        'Content-Type':'application/json',
        'Idempotency-Key':`sign-in-code/${job.id}`
      },
      body:JSON.stringify({from:settings.from,...signInCodeMail(job.id,mail.data)})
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
    WHERE m.type='email' AND m.source LIKE '${signInMailPrefix}%'
      AND (@id IS NULL OR m.id=TRY_CONVERT(uniqueidentifier,@id))
      AND (m.state='resend_pending' OR (m.state='resend_sending' AND m.lockedAt<DATEADD(second,-90,SYSUTCDATETIME())))
      AND m.nextAttemptAt<=SYSUTCDATETIME() AND m.attempts<@maxAttempts AND ${liveCode}
  `,{id,maxAttempts});
  if (!job) return false;
  const result=await send(job,settings);
  const claim={id:job.id,attempts:job.attempts};
  if ('id' in result) {
    await query(`
      UPDATE OutboxMessages SET state='sent',lastError=NULL,
        data=JSON_MODIFY(data,'$.resendEmailId',@providerId)
      WHERE id=@id AND state='resend_sending' AND attempts=@attempts
    `,{...claim,providerId:result.id});
  } else {
    console.warn('Sign-in code email delivery failed:',result.error);
    const retry=result.retryable && job.attempts<maxAttempts;
    const delay=Math.max(15*2**(job.attempts-1),result.retryAfter??0);
    await query(`
      UPDATE OutboxMessages SET state=@state,lastError=@error,nextAttemptAt=DATEADD(second,@delay,SYSUTCDATETIME())
      WHERE id=@id AND state='resend_sending' AND attempts=@attempts
    `,{...claim,state:retry?'resend_pending':'failed',error:`Resend ${result.error}`,delay});
  }
  return true;
}

export async function deliverSignInResendMail(id:string) {
  const settings=resendSettings();
  if (settings) await deliverNext(settings,id);
}

export async function drainSignInResendMail() {
  const settings=resendSettings();
  if (!settings) return;
  await expireUndeliverableSignInMail();
  for (let i=0;i<5;i++) {
    if (!await deliverNext(settings)) break;
  }
}

export function startSignInResendMail() {
  if (signInMailState()!=='resend_pending') return;
  if (!resendSettings()) {
    console.warn('Sign-in code delivery requires SMTP_PASSWORD and SMTP_FROM.');
    return;
  }
  console.log('Sign-in code delivery: Resend API.');
  let running=false;
  async function tick() {
    if (running) return;
    running=true;
    try { await drainSignInResendMail(); }
    catch { console.warn('Sign-in code email retry deferred.'); }
    finally { running=false; }
  }
  void tick();
  setInterval(tick,30_000).unref();
}
