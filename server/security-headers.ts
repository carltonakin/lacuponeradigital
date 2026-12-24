import type {RequestHandler} from 'express';
import helmet from 'helmet';

function appOrigins(value?:string) {
  const entries=(value??'').split(',').map(entry=>entry.trim()).filter(Boolean);
  if (entries.some(entry=>!/^https:\/\/[a-z0-9.-]+(?::\d+)?\/?$/i.test(entry)||!URL.canParse(entry))) {
    console.warn('APP_EMBED_ORIGINS requires exact HTTPS origins. App embedding is disabled.');
    return [];
  }
  return [...new Set(entries.map(entry=>new URL(entry).origin))];
}

export function securityHeaders(publicOrigin:string,production:boolean,appEmbedOrigins?:string):RequestHandler {
  const options={
    contentSecurityPolicy:{directives:{
      defaultSrc:["'self'"],
      scriptSrc:["'self'",'https://challenges.cloudflare.com'],
      styleSrc:["'self'","'unsafe-inline'"],
      imgSrc:["'self'",'https://images.unsplash.com','https://images.pexels.com','data:'],
      connectSrc:["'self'",'https://challenges.cloudflare.com'],
      frameSrc:['https://challenges.cloudflare.com'],
      fontSrc:["'self'"],
      formAction:["'self'"],
      upgradeInsecureRequests:production?[]:null
    }},
    referrerPolicy:{policy:'no-referrer' as const}
  };
  const defaults=helmet(options);
  const origins=appOrigins(appEmbedOrigins);
  if (!origins.length) return defaults;

  const publicHost=new URL(publicOrigin).hostname;
  const appPages=helmet({
    ...options,
    contentSecurityPolicy:{directives:{...options.contentSecurityPolicy.directives,frameAncestors:["'self'",...origins]}},
    xFrameOptions:false
  });
  return (req,res,next)=>{
    const canEmbed=(req.method==='GET'||req.method==='HEAD') && req.hostname?.toLowerCase()===publicHost
      && (req.path==='/'||req.path==='/inventory') && !Object.hasOwn(req.query,'_websitePreview');
    return (canEmbed?appPages:defaults)(req,res,next);
  };
}
