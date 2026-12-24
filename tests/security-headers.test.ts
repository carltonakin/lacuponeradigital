import {once} from 'node:events';
import {request,type IncomingHttpHeaders} from 'node:http';
import express from 'express';
import {expect,it,vi} from 'vitest';
import {securityHeaders} from '../server/security-headers.js';

const publicHost='marketplace.example.test';
const appOrigin='https://app.example.test';
const defaultAncestors="frame-ancestors 'self'";

async function headersFor(path:string,origins?:string,host=publicHost,method='GET') {
  const app=express();
  app.use(securityHeaders(`https://${publicHost}`,true,origins));
  app.use((_req,res)=>res.sendStatus(204));
  const server=app.listen(0,'127.0.0.1');
  try {
    await once(server,'listening');
    const address=server.address();
    if (!address||typeof address==='string') throw new Error('Test listener has no TCP address.');
    const headers=await new Promise<IncomingHttpHeaders>((resolve,reject)=>{
      const req=request({hostname:'127.0.0.1',port:address.port,path,method,headers:{host}},res=>{
        res.resume();
        resolve(res.headers);
      });
      req.on('error',reject);
      req.end();
    });
    const policy=headers['content-security-policy'];
    if (typeof policy!=='string') throw new Error('Expected one content security policy header.');
    return {directives:policy.split(';'),frameOptions:headers['x-frame-options'],referrerPolicy:headers['referrer-policy']};
  } finally {
    await new Promise<void>((resolve,reject)=>server.close(error=>error?reject(error):resolve()));
  }
}

it('allows the configured app origins on the public homepage and inventory document',async()=>{
  const wrapper='https://wrapper.example.test:8443';
  const origins=` ${appOrigin}/, ${wrapper}, ${appOrigin}`;
  const results=await Promise.all([headersFor('/',origins),headersFor('/inventory?auth_error=expired',origins,publicHost,'HEAD')]);
  for (const headers of results) {
    expect(headers.directives).toContain(`${defaultAncestors} ${appOrigin} ${wrapper}`);
    expect(headers.directives).toContain("script-src 'self' https://challenges.cloudflare.com");
    expect(headers.frameOptions).toBeUndefined();
    expect(headers.referrerPolicy).toBe('no-referrer');
  }
});

it('keeps the standard framing policy on sensitive routes, previews, tenant hosts, and mutations',async()=>{
  const results=await Promise.all([
    ...['/admin','/account','/checkout','/api/inventory/session','/inventory/listings','/?_websitePreview=1']
      .map(path=>headersFor(path,appOrigin)),
    headersFor('/',appOrigin,'store.example.test'),
    headersFor('/inventory',appOrigin,publicHost,'POST')
  ]);
  for (const headers of results) {
    expect(headers.directives).toContain(defaultAncestors);
    expect(headers.frameOptions).toBe('SAMEORIGIN');
  }
});

it('keeps the default policy when app embedding is unconfigured',async()=>{
  const headers=await headersFor('/inventory');
  expect(headers.directives).toContain(defaultAncestors);
  expect(headers.frameOptions).toBe('SAMEORIGIN');
});

it('rejects wildcards, insecure origins, and URLs with paths in the app allowlist',async()=>{
  const warning=vi.spyOn(console,'warn').mockImplementation(()=>{});
  try {
    const results=await Promise.all(['https://*.example.test','http://app.example.test','https://app.example.test/frame']
      .map(value=>headersFor('/inventory',`${appOrigin},${value}`)));
    for (const headers of results) {
      expect(headers.directives).toContain(defaultAncestors);
      expect(headers.frameOptions).toBe('SAMEORIGIN');
    }
    expect(warning).toHaveBeenCalledTimes(3);
  } finally {warning.mockRestore();}
});
