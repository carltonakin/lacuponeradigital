import { readFile } from 'node:fs/promises';
import type {Request,Response} from 'express';
import {query,parse} from './db.js';
import {config} from './config.js';
import {publishedWebsite} from './services/website.js';
const escape=(s:string)=>s.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
export async function storefrontHtml(req:Request,res:Response){
 const {website}=await publishedWebsite();
 const selected=req.cookies?.ld_language;
 const language=selected==='es'||selected==='en'?selected:website.primaryLanguage;
 res.set('Cache-Control','private, no-store');
 res.vary('Cookie');
 let title=language==='es'?'Lacuponera Digital — Grandes tiendas, buenos hallazgos.':'Lacuponera Digital — Good finds. Great stores.';
 let description=language==='es'?'Descubre tiendas independientes y compra artículos de uso diario en un solo lugar.':'Discover great independent stores. Shop thoughtful homewares and everyday essentials in one place.';
 let canonical=config.origin+req.path,image='';let structured:unknown;
 if(req.path.startsWith('/product/')){const p=(await query("SELECT p.*,v.name AS vendorName,v.slug AS vendorSlug,CAST(pv.price AS varchar(40)) AS price,CASE WHEN p.itemType='digital' THEN 99 ELSE pv.stock-pv.reserved END AS available FROM Products p JOIN Vendors v ON v.id=p.vendorId OUTER APPLY(SELECT TOP 1 price,stock,reserved FROM ProductVariants WHERE productId=p.id AND active=1 ORDER BY displayOrder,sku)pv WHERE p.id=TRY_CONVERT(uniqueidentifier,@id) AND p.status='published' AND v.status='approved'",{id:req.params.id}))[0];if(!p)return res.status(404).send('Product not found');const data=parse(p.data);const es=language==='es'?data.translations?.es:undefined;const name=es?.name||p.name;const copy=es?.description||p.description;title=`${name} · ${p.vendorName} | Lacuponera Digital`;description=copy.slice(0,160);image=p.image||'';if(!data.catalogPreview)structured={'@context':'https://schema.org','@type':'Product',name,description:copy,image:p.image,brand:{'@type':'Brand',name:p.vendorName},offers:{'@type':'Offer',price:p.price,priceCurrency:p.currency,availability:`https://schema.org/${p.available>0?'InStock':'OutOfStock'}`,url:canonical,seller:{'@type':'Organization',name:p.vendorName,url:`${config.origin}/store/${p.vendorSlug}`}}};}
 else if(req.path.startsWith('/store/')||req.tenant){const v=(await query("SELECT v.*,t.published FROM Vendors v LEFT JOIN StoreThemes t ON t.vendorId=v.id WHERE (v.slug=@slug OR v.id=TRY_CONVERT(uniqueidentifier,@tenant)) AND v.status='approved'",{slug:req.params.slug||null,tenant:req.tenant||null}))[0];if(!v)return res.status(404).send('Store not found');title=`${v.name} | Lacuponera Digital`;description=(language==='es'&&parse(v.data).translations?.es?.description)||v.description||description;image=parse(v.published).banner||'';canonical=`${config.origin}/store/${v.slug}`;}
 const html=await readFile('dist/index.html','utf8');const metadata=`<link rel="canonical" href="${escape(canonical)}"/><meta property="og:title" content="${escape(title)}"/><meta property="og:description" content="${escape(description)}"/><meta property="og:url" content="${escape(canonical)}"/>${image?`<meta property="og:image" content="${escape(image)}"/>`:''}${structured?`<script type="application/ld+json">${JSON.stringify(structured).replaceAll('<','\\u003c')}</script>`:''}`;
 res.type('html').send(html.replace('<html lang="en">',`<html lang="${language}">`).replace(/<title>.*?<\/title>/,`<title>${escape(title)}</title>`).replace(/<meta name="description" content="[^"]*"\s*\/>/,`<meta name="description" content="${escape(description)}"/>`).replace(/<link rel="icon"[^>]*>/, `<link rel="icon" href="${escape(website.branding.favicon||'/logo.svg')}"/>`).replace('</head>',metadata+'</head>'));
}
