import {createHmac,timingSafeEqual} from 'node:crypto';
import {z} from 'zod';
import {config} from './config.js';
import {AppError} from './util.js';

export type CodeScope='account'|'inventory';
export const signInMailPayload=z.object({to:z.email(),scope:z.enum(['account','inventory'])});
export const signInCodeMinutes=10;
export const signInCodeMaxAttempts=5;
export const signInMailPrefix='sign-in-code:';

function codeKey() {
  const configured=process.env.SIGN_IN_CODE_KEY?.trim();
  if (configured) {
    if (configured.length>=32) return configured;
    throw new AppError(503,'Email sign-in is temporarily unavailable.');
  }
  // Resend's configured sending key is already a high-entropy, server-only secret.
  if (process.env.SMTP_HOST?.trim().toLowerCase()==='smtp.resend.com') {
    const resendKey=process.env.SMTP_PASSWORD?.trim();
    if (resendKey) return resendKey;
  }
  if (!config.production && ['localhost','127.0.0.1','::1'].includes(config.host)) {
    return 'development-only-sign-in-code-key';
  }
  throw new AppError(503,'Email sign-in is temporarily unavailable.');
}

export function assertSignInCodeConfigured() {
  codeKey();
}

function codeFor(id:string,scope:CodeScope) {
  const digest=createHmac('sha256',codeKey()).update(`lacuponera-sign-in-code:v1:${scope}:${id}`).digest();
  return String(digest.readUIntBE(0,6)%1_000_000).padStart(6,'0');
}

export function matchesSignInCode(id:string,scope:CodeScope,code:string) {
  return timingSafeEqual(Buffer.from(codeFor(id,scope)),Buffer.from(code));
}

export function signInCodeMail(id:string,{to,scope}:{to:string;scope:CodeScope}) {
  return {
    to,
    subject:scope==='inventory'?'Your Lacuponera inventory sign-in code':'Your Lacuponera Digital sign-in code',
    text:`Your sign-in code is ${codeFor(id,scope)}.\n\nEnter this 6-digit code where you started signing in. It expires in ${signInCodeMinutes} minutes and can be used once. If you did not request a code, you can ignore this email.`
  };
}
