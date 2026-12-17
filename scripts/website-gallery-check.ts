import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import sharp from 'sharp';
import {connect,query} from '../server/db.js';
import type {GalleryMedia, Website} from '../shared/website-model.js';

type Client = {jar: Map<string,string>; csrf: string; call: (path: string, body?: unknown, method?: string,
  headers?: Record<string,string>) => Promise<{status: number; data: any}>};
type Listing = {id: string; vendorId: string; category: string; images: string[]};
const cookie = (client: Client) => [...client.jar].map(([key,value])=>`${key}=${value}`).join('; ');

async function upload(base: string, client: Client, endpoint: string, file: Uint8Array<ArrayBuffer>, mime: string, name: string) {
  const form = new FormData();
  form.set('file',new Blob([file],{type:mime}),name);
  const response = await fetch(base+'/api'+endpoint,{method:'POST',
    headers:{Cookie:cookie(client),'X-CSRF-Token':client.csrf}, body:form});
  return {status:response.status,data:await response.json()};
}

async function picture() {
  return new Uint8Array(await sharp({create:{width:32,height:24,channels:3,background:'#295144'}}).png().toBuffer());
}

export async function testWebsite(base: string, admin: Client, vendor: Client, guest: Client, first: Listing) {
  const original = (await admin.call('/admin/website')).data;
  const originalSite = (await guest.call('/website')).data.website;
  const endpoint = '/admin/website/media';
  const data = await picture();
  assert.equal((await upload(base,vendor,endpoint,data,'image/png','logo.png')).status,403);
  const logo = await upload(base,admin,endpoint,data,'image/png','logo.png');
  assert.equal(logo.status,200,JSON.stringify(logo.data));
  const path: string = logo.data.storageKey;
  assert.equal((await fetch(base+path)).status,404);
  assert.equal((await fetch(base+path,{headers:{Cookie:cookie(admin)}})).status,200);
  const website: Website = {
    ...original.website,primaryLanguage:'es',shopPageSize:135,branding:{logo:path,favicon:path},theme:{accent:'#203041'},
    elements:{'Home-h1':{text:{text:{es:'Titular de prueba'}}}},
    categories:[...original.website.categories,{slug:'test-child',name:'Test child',label:{es:'Subcategoría'},image:path,
      parent:first.category,visible:true}],
    menus:{header:[{id:'header-test',parent:null,label:{es:'Comprar'},target:{kind:'category',value:'/shop?category=test-child'},visible:true}]}
  };
  const draft = '/admin/website/draft';
  const save = (site: Website, version: number) => admin.call(draft,{website:site,version},'PUT');
  assert.equal((await vendor.call(draft,{website,version:original.version},'PUT')).status,403);
  assert.equal((await guest.call('/admin/website/preview')).status,401);
  assert.equal((await save({...website,theme:{accent:'url(javascript:test)'}},original.version)).status,400);
  for (const invalid of [99,100.5,251]) {
    assert.equal((await save({...website,shopPageSize:invalid},original.version)).status,400);
  }
  const [item] = website.menus.header!;
  assert.equal((await save({...website,menus:{header:[{...item,parent:item.id}]}},original.version)).status,400);
  assert.equal((await save({...website,menus:{header:[{...item,target:{kind:'url',value:'javascript:test'}}]}},original.version)).status,400);
  const saved = await save(website,original.version);
  assert.equal(saved.status,200,JSON.stringify(saved.data));
  assert.equal((await save(website,original.version)).status,409);
  assert.deepEqual((await guest.call('/website')).data.website,originalSite);
  assert.equal(originalSite.shopPageSize,100);
  assert.equal((await admin.call('/admin/website/preview')).data.website.shopPageSize,135);
  assert.equal((await admin.call('/admin/website/preview')).data.website.branding.logo,path);
  assert.equal((await fetch(base+path)).status,404);
  const published = await admin.call('/admin/website/publish',{version:saved.data.version});
  assert.equal(published.status,200,JSON.stringify(published.data));
  assert.equal((await fetch(base+path)).status,200);
  const publicResponse = await fetch(base+'/api/website');
  assert.match(publicResponse.headers.get('Cache-Control')||'',/no-store/);
  const publicWebsite = (await publicResponse.json()).website;
  assert.equal(publicWebsite.primaryLanguage,'es');
  assert.equal(publicWebsite.shopPageSize,135);
  assert.equal(publicWebsite.theme.accent,'#203041');
  assert.equal(publicWebsite.menus.header[0].label.es,'Comprar');
  assert.ok((await guest.call('/bootstrap')).data.categories.some((category: {slug: string;parent: string})=>
    category.slug==='test-child'&&category.parent===first.category));
  for (const route of ['/', '/shop', '/product/'+first.id]) {
    const response = await fetch(base+route,{headers:{'Accept-Language':'en-US'}});
    assert.equal(response.status,200);
    const body = await response.text();
    assert.ok(body.includes('<html lang="es">'));
    assert.ok(body.includes(path));
  }
  const english = await fetch(base+'/shop',{headers:{Cookie:'ld_language=en'}});
  assert.match(await english.text(),/<html lang="en">/);
  const reset = await save({...original.website,categories:website.categories?.filter(category=>category.slug!=='test-child'),
    categoryDeletions:{'test-child':null}},published.data.version);
  assert.equal(reset.status,200,JSON.stringify(reset.data));
  await query('UPDATE Products SET category=@child WHERE id=@id',{child:'test-child',id:first.id});
  const blocked = await admin.call('/admin/website/publish',{version:reset.data.version});
  assert.equal(blocked.status,400,JSON.stringify(blocked.data));
  const reassigned = await save({...original.website,categoryDeletions:{'test-child':first.category}},reset.data.version);
  assert.equal(reassigned.status,200,JSON.stringify(reassigned.data));
  const restored = await admin.call('/admin/website/publish',{version:reassigned.data.version});
  assert.equal(restored.status,200,JSON.stringify(restored.data));
  assert.equal((await query('SELECT category FROM Products WHERE id=@id',{id:first.id}))[0].category,first.category);
  assert.match(await (await fetch(base+'/shop',{headers:{'Accept-Language':'es'}})).text(),/<html lang="en">/);
}

export async function testShopPagination(guest: Client, first: Listing) {
  const name='Shop pagination '+randomUUID();
  const ids=Array.from({length:137},()=>randomUUID());
  await query(`
    INSERT INTO Products(id,vendorId,name,category,currency,status,createdAt)
    SELECT CONVERT(uniqueidentifier,value),@vendor,@name,@category,'USD','published',
      DATEADD(second,CONVERT(int,[key]),SYSUTCDATETIME())
    FROM OPENJSON(@ids)
  `,{ids,vendor:first.vendorId,name,category:first.category});
  try {
    const path='/products?q='+encodeURIComponent(name)+'&sort=new';
    const legacy=await guest.call(path);
    const firstPage=await guest.call(path+'&pageSize=100');
    const secondPage=await guest.call(path+'&pageSize=100&page=2');
    const adjusted=await guest.call(path+'&pageSize=135');
    assert.equal(legacy.data.items.length,12);
    assert.equal(firstPage.status,200);
    assert.equal(firstPage.data.total,137);
    assert.equal(firstPage.data.pages,2);
    assert.equal(firstPage.data.items.length,100);
    assert.equal(secondPage.data.items.length,37);
    assert.equal(new Set([...firstPage.data.items,...secondPage.data.items].map(item=>item.id)).size,137);
    assert.equal(adjusted.data.items.length,135);
    assert.equal((await guest.call(path+'&pageSize=99')).status,400);
    assert.equal((await guest.call(path+'&pageSize=251')).status,400);
  } finally {
    await query('DELETE FROM Products WHERE name=@name',{name});
  }
}

export async function testMixedGallery(base: string, vendor: Client, other: Client, guest: Client, first: Listing) {
  const endpoint = '/vendor/listing-media';
  const bad = await upload(base,vendor,endpoint,new Uint8Array(Buffer.from('<html>')),'video/mp4','bad.mp4');
  assert.equal(bad.status,400);
  const image = await upload(base,vendor,endpoint,await picture(),'image/png','picture.png');
  assert.equal(image.status,200,JSON.stringify(image.data));
  // Minimal ISO BMFF signature fixture for upload validation and range requests.
  const videoBytes = new Uint8Array(Buffer.from('000000106674797069736f6d00000000000000086d6f6f76000000086d646174','hex'));
  assert.equal((await upload(base,vendor,endpoint,videoBytes,'video/webm','wrong.webm')).status,400);
  const video = await upload(base,vendor,endpoint,videoBytes,'video/mp4','retry.mp4');
  assert.equal(video.status,200,JSON.stringify(video.data));
  assert.equal((await fetch(base+video.data.storageKey)).status,404);
  const newListing = {
    name:'Mixed listing fixture',description:'Mixed media',category:first.category,currency:'USD',
    status:'published',variants:[{label:'Default',sku:randomUUID(),price:'2.00',stock:1}],
    media:[{...image.data,altText:{en:'Image',es:'Imagen'}},{...video.data,poster:image.data.storageKey,
      isCover:true,caption:{es:'Vista del producto'}}] as GalleryMedia[]
  };
  assert.equal((await other.call('/vendor/products',newListing)).status,403);
  const created = await vendor.call('/vendor/products',newListing);
  assert.equal(created.status,200,JSON.stringify(created.data));
  const listingPath = '/products/'+created.data.id;
  const listing = (await guest.call(listingPath)).data;
  assert.deepEqual(listing.media.map((media: GalleryMedia)=>media.mediaType),['image','video']);
  assert.equal(listing.cover,image.data.storageKey);
  assert.equal(listing.media[1].caption.es,'Vista del producto');
  const streamed = await fetch(base+video.data.storageKey,{headers:{Range:'bytes=0-15'}});
  assert.equal(streamed.status,206);
  assert.match(streamed.headers.get('Content-Type')||'',/video\/mp4/);
  const save = (listing: any, media: GalleryMedia[]) => vendor.call('/vendor'+listingPath,{
    ...newListing,version:listing.version,variants:[{...newListing.variants[0],id:listing.variants[0].id}],media
  },'PUT');
  const reordered = await save(listing,listing.media.toReversed());
  assert.equal(reordered.status,200,JSON.stringify(reordered.data));
  const updated = (await guest.call(listingPath)).data;
  assert.deepEqual(updated.media.map((media: GalleryMedia)=>media.id),listing.media.map((media: GalleryMedia)=>media.id).reverse());
  const imageOnly = await save(updated,[updated.media[1]]);
  assert.equal(imageOnly.status,200,JSON.stringify(imageOnly.data));
  const current = (await guest.call(listingPath)).data;
  assert.equal(current.media[0].isCover,true);
  assert.equal((await fetch(base+image.data.storageKey)).status,200);
  assert.equal((await fetch(base+video.data.storageKey)).status,404);
  const videoOnly = await upload(base,vendor,endpoint,videoBytes,'video/mp4','video-only.mp4');
  assert.equal(videoOnly.status,200,JSON.stringify(videoOnly.data));
  const saved = await save(current,[videoOnly.data]);
  assert.equal(saved.status,200,JSON.stringify(saved.data));
  const final = (await guest.call(listingPath)).data;
  assert.equal(final.media[0].isCover,true);
  assert.equal(final.cover,'/logo.svg');
}

export async function testRepeatGalleryMigration(guest: Client, first: Listing) {
  const path = '/products/'+first.id;
  const before = (await guest.call(path)).data.media;
  const revision = (await guest.call('/website')).data.revision;
  const migration = await readFile('database/migrations/010_website_and_listing_media.sql','utf8');
  const database=await connect();
  try {await database.request().batch(migration);await database.request().batch(migration);}
  finally {await database.close();}
  const after = (await guest.call(path)).data.media;
  assert.deepEqual(after,before);
  assert.deepEqual(after.map((item: GalleryMedia)=>item.storageKey),first.images);
  assert.equal((await guest.call('/website')).data.revision,revision);
}
