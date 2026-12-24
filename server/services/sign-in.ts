import {isIP} from 'node:net';
import {Router,type Request,type RequestHandler} from 'express';
import bcrypt from 'bcryptjs';
import {z} from 'zod';
import {createAccountSession,isAccountCodeRole,setAccountSessionCookie} from '../auth.js';
import {AlianzaLookupUnavailable,isActiveAlianzaMember,normalizeAlianzaEmail,verifyTurnstile} from '../alianza.js';
import {query,transaction,type Db} from '../db.js';
import {setInventorySessionCookie} from '../inventory-session.js';
import {assertSignInCodeConfigured,matchesSignInCode,signInCodeMaxAttempts,signInCodeMinutes,signInMailPrefix,type CodeScope} from '../sign-in-code.js';
import {AppError,assert,hash,id,token} from '../util.js';
import {signInMailState,deliverSignInResendMail} from './sign-in-mail.js';

const genericMessage='If this email can sign in, we sent a 6-digit code. Enter it here.';
const invalidMessage='That code is invalid, expired, or already used. Request a new code if needed.';
const emailInput=z.string().trim().max(254).pipe(z.email());
const codeInput=z.object({requestId:z.uuid(),code:z.string().regex(/^\d{6}$/,'Enter the 6-digit code.')});
type LocalUser={id:string;role:string;status:string;source:string};
type Challenge={id:string;email:string;userId:string|null;requiresMembership:boolean};

function requestIp(req:Request) {
  const remote=req.socket.remoteAddress||'unknown';
  const loopback=['127.0.0.1','::1','::ffff:127.0.0.1'].includes(remote);
  const forwarded=loopback?req.get('x-forwarded-for')?.split(',').at(-1)?.trim():undefined;
  return forwarded&&isIP(forwarded)?forwarded:remote;
}

export function membershipFailure(error:unknown) {
  if (!(error instanceof AlianzaLookupUnavailable)) return false;
  console.warn('Alianza membership lookup unavailable:',error.reason);
  return true;
}

async function activeMember(email:string,redemption=false) {
  try { return await isActiveAlianzaMember(email); }
  catch (error) {
    if (error instanceof z.ZodError) return false;
    if (!membershipFailure(error)) throw error;
    if (redemption) throw new AppError(503,'Alianza sign-in is temporarily unavailable. Try again shortly.');
    return false;
  }
}

async function recordCodeRequest(email:string,remoteIp:string) {
  const emailHash=hash(email),ipHash=hash(remoteIp);
  await transaction(async tx=>{
    const [byEmail]=await query<{count:number}>(`
      SELECT COUNT(*) AS count FROM AlianzaEnrollmentAttempts WITH(UPDLOCK,HOLDLOCK)
      WHERE emailHash=@emailHash AND createdAt>DATEADD(minute,-15,SYSUTCDATETIME())
    `,{emailHash},tx);
    const [byIp]=await query<{count:number}>(`
      SELECT COUNT(*) AS count FROM AlianzaEnrollmentAttempts WITH(UPDLOCK,HOLDLOCK)
      WHERE ipHash=@ipHash AND createdAt>DATEADD(minute,-15,SYSUTCDATETIME())
    `,{ipHash},tx);
    assert(byEmail.count<3&&byIp.count<20,'Too many code requests. Wait 15 minutes before trying again.',429);
    await query('INSERT INTO AlianzaEnrollmentAttempts(id,emailHash,ipHash) VALUES(@id,@emailHash,@ipHash)',{id:id(),emailHash,ipHash},tx);
  });
}

function localUser(email:string,tx?:Db) {
  return query<LocalUser>(`
    SELECT id,role,status,source FROM Users${tx?' WITH(UPDLOCK,HOLDLOCK)':''} WHERE email=@email
  `,{email},tx).then(rows=>rows[0]);
}

function requestCode(scope:CodeScope):RequestHandler {
  return async(req,res)=>{
    const email=scope==='inventory'?normalizeAlianzaEmail(req.body?.email):emailInput.parse(req.body?.email).toLowerCase();
    const ip=requestIp(req);
    const requestId=id();
    res.set('Cache-Control','no-store');
    await recordCodeRequest(email,ip);
    if (scope==='inventory') assert(await verifyTurnstile(req.body?.botToken,ip),'Bot verification failed.',400);
    assertSignInCodeConfigured();
    const user=await localUser(email);
    if (scope==='inventory' && user?.role.startsWith('host_')) {
      throw new AppError(403,'Administrator accounts must use password sign-in.','admin_forbidden');
    }
    const reply=()=>res.json({requestId,message:genericMessage});
    if (user&&(user.status!=='active'||!isAccountCodeRole(user.role))) return reply();
    const requiresMembership=scope==='inventory'||!user||user.source==='alianza_app';
    if (requiresMembership&&!await activeMember(email)) return reply();

    const state=signInMailState();
    const browserHash=hash(req.get('X-CSRF-Token')!);
    await transaction(async tx=>{
      await query('UPDATE SignInCodeChallenges SET usedAt=SYSUTCDATETIME() WHERE email=@email AND scope=@scope AND usedAt IS NULL',{email,scope},tx);
      await query(`
        INSERT INTO SignInCodeChallenges(id,email,userId,scope,browserHash,requiresMembership,expiresAt)
        VALUES(@id,@email,@userId,@scope,@browserHash,@requiresMembership,DATEADD(minute,@minutes,SYSUTCDATETIME()))
      `,{id:requestId,email,userId:user?.id,scope,browserHash,requiresMembership,minutes:signInCodeMinutes},tx);
      await query("INSERT INTO OutboxMessages(id,type,source,data,state) VALUES(@id,'email',@source,@data,@state)",{
        id:requestId,source:signInMailPrefix+requestId,data:{to:email,scope},state
      },tx);
    });
    reply();
    if (state==='resend_pending') {
      void deliverSignInResendMail(requestId).catch(()=>console.warn('Sign-in code email delivery deferred.'));
    }
  };
}

function verifyCode(scope:CodeScope):RequestHandler {
  return async(req,res)=>{
    const {requestId,code}=codeInput.parse(req.body);
    const browserHash=hash(req.get('X-CSRF-Token')!);
    res.set('Cache-Control','no-store');
    const [pending]=await query<Challenge>(`
      UPDATE SignInCodeChallenges WITH(UPDLOCK) SET attempts=attempts+1
      OUTPUT inserted.id,inserted.email,inserted.userId,inserted.requiresMembership
      WHERE id=@id AND scope=@scope AND browserHash=@browserHash AND attempts<@limit
        AND usedAt IS NULL AND expiresAt>SYSUTCDATETIME()
    `,{id:requestId,scope,browserHash,limit:signInCodeMaxAttempts});
    assert(pending&&matchesSignInCode(pending.id,scope,code),invalidMessage,401);
    assert(!pending.requiresMembership||await activeMember(pending.email,true),invalidMessage,401);
    const passwordHash=pending.userId?null:await bcrypt.hash(token(),12);

    const session=await transaction(async tx=>{
      const [used]=await query<{id:string}>(`
        UPDATE SignInCodeChallenges SET usedAt=SYSUTCDATETIME() OUTPUT inserted.id
        WHERE id=@id AND usedAt IS NULL AND expiresAt>SYSUTCDATETIME()
      `,{id:pending.id},tx);
      if (!used) return null;
      const user=await localUser(pending.email,tx);
      if (pending.userId&&user?.id!==pending.userId) return null;
      if (user&&(user.status!=='active'||!isAccountCodeRole(user.role))) return null;
      const userId=user?.id??id();
      if (!user) {
        await query(`
          INSERT INTO Users(id,email,passwordHash,name,role,verified,status,source)
          VALUES(@id,@email,@passwordHash,@name,@role,1,'active','alianza_app')
        `,{id:userId,email:pending.email,passwordHash,name:scope==='inventory'?'Alianza Vendor':'Alianza Member',
          role:scope==='inventory'?'vendor':'customer'},tx);
      } else {
        await query('UPDATE Users SET verified=1 WHERE id=@id AND verified=0',{id:userId},tx);
      }
      if (scope==='account') return createAccountSession(userId,tx);
      const raw=token();
      await query(`
        INSERT INTO AlianzaVendorSessions(sessionHash,userId,scope,accountRole,expiresAt)
        VALUES(@hash,@userId,'alianza_vendor',@accountRole,DATEADD(day,90,SYSUTCDATETIME()))
      `,{hash:hash(raw),userId,accountRole:user?.role??'vendor'},tx);
      return raw;
    });
    assert(session,invalidMessage,401);
    if (scope==='account') setAccountSessionCookie(res,session);
    else setInventorySessionCookie(req,res,session);
    res.json({ok:true});
  };
}

export const signInCodes=Router();
signInCodes.post('/auth/code/request',requestCode('account'));
signInCodes.post('/auth/code/verify',verifyCode('account'));
signInCodes.post('/alianza-enroll',requestCode('inventory'));
signInCodes.post('/alianza-auth/code/verify',verifyCode('inventory'));
signInCodes.get('/auth/verify',(_req,res)=>res.set('Cache-Control','no-store').redirect(303,'/inventory?auth_error=code_required'));
