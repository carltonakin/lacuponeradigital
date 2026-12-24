import type {Request,Response} from 'express';
import {config} from './config.js';

const publicHost=new URL(config.origin).hostname;
const inventoryCsrfCookie='__Host-alianza_embed_csrf';
const inventorySessionCookie='__Host-alianza_vendor_session';
const embeddedSessionCookie='__Host-alianza_embed_session';
const directCookie={httpOnly:true,secure:true,sameSite:'lax' as const,path:'/'};
const embeddedCookie={...directCookie,sameSite:'none' as const,partitioned:true};
export const ALIANZA_SESSION_SECONDS=90*24*60*60;
export const alianzaCookieOptions={...directCookie,maxAge:ALIANZA_SESSION_SECONDS*1000};

function embedded(req:Request) {
  return Boolean(process.env.APP_EMBED_ORIGINS?.trim()) && req.hostname?.toLowerCase()===publicHost
    && req.get('X-Inventory-Embed')==='1';
}

export function csrfCookieName(req:Request) {
  const inventoryPath=req.path==='/inventory'||req.path.startsWith('/inventory/')
    || req.path==='/alianza-enroll'||req.path.startsWith('/alianza-auth/');
  return inventoryPath&&embedded(req)?inventoryCsrfCookie:'sw_csrf';
}

export function setInventoryCsrfCookie(req:Request,res:Response,value:string) {
  const cookie=csrfCookieName(req);
  res.cookie(cookie,value,cookie===inventoryCsrfCookie?embeddedCookie:{...directCookie,secure:config.production});
}

export function inventorySessionValue(req:Request) {
  const value:unknown=req.cookies[embedded(req)?embeddedSessionCookie:inventorySessionCookie];
  return typeof value==='string'&&/^[A-Za-z0-9_-]{43}$/.test(value)?value:null;
}

export function setInventorySessionCookie(req:Request,res:Response,value:string) {
  if (embedded(req)) res.cookie(embeddedSessionCookie,value,{...embeddedCookie,maxAge:alianzaCookieOptions.maxAge});
  else res.cookie(inventorySessionCookie,value,alianzaCookieOptions);
}

export function clearInventorySessionCookie(req:Request,res:Response) {
  if (embedded(req)) res.clearCookie(embeddedSessionCookie,embeddedCookie);
  else res.clearCookie(inventorySessionCookie,directCookie);
}
