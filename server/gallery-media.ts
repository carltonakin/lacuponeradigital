import express, {Router} from 'express';
import multer from 'multer';
import sharp from 'sharp';
import {mkdir, unlink, writeFile} from 'node:fs/promises';
import path from 'node:path';
import {z} from 'zod';
import {locales, mediaPlaceholder, orderedGallery, type GalleryMedia} from '../shared/website-model.js';
import {admin, vendorScope} from './auth.js';
import {config} from './config.js';
import {parse, query, transaction, type Db} from './db.js';
import {assert, id} from './util.js';

function limit(name: string, fallback: number, maximum: number) {
  const value = Number(process.env[name] ?? fallback);
  return Number.isInteger(value) && value > 0 ? Math.min(value, maximum) : fallback;
}

export const galleryLimits = {
  count: limit('LISTING_MEDIA_MAX_COUNT', 18, 40),
  videoMB: limit('LISTING_VIDEO_MAX_MB', 24, 64),
  imageMB: limit('LISTING_IMAGE_MAX_MB', 6, 12)
};
export const galleryDirectory = path.join(config.dataDir, 'gallery-media');
const managedPath = /^\/gallery-media\/([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\.(?:webp|mp4|webm))$/i;
const legacyPath = /^\/media\/[a-f0-9-]{36}\.webp$/i;

export function approvedImage(value: string) {
  if (value === mediaPlaceholder || managedPath.test(value) && value.endsWith('.webp') || legacyPath.test(value)) return true;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password && !url.port &&
      ['images.unsplash.com','images.pexels.com'].includes(url.hostname);
  } catch { return false; }
}

export const localizedMediaText = (max: number) => z.partialRecord(z.enum(locales), z.string().trim().max(max));
const mediaInput = z.object({
  storageKey: z.string().max(1000), mediaType: z.enum(['image','video']),
  isCover: z.boolean().default(false), poster: z.string().max(1000).nullable().optional(),
  altText: localizedMediaText(300).default({}), caption: localizedMediaText(500).default({})
});
export const mediaGalleryInput = z.array(mediaInput).max(galleryLimits.count);
type MediaInput = z.input<typeof mediaInput>;

export function sniffVideo(buffer: Buffer) {
  const startsMp4 = buffer.length >= 24 && buffer.toString('ascii', 4, 8) === 'ftyp' &&
    buffer.readUInt32BE(0) >= 16 && buffer.readUInt32BE(0) <= buffer.length &&
    /^(?:isom|iso[2-9]|mp4[12]|avc1|M4V |dash|MSNV)$/.test(buffer.toString('ascii', 8, 12));
  if (startsMp4) {
    let offset = 0;
    let metadata = false;
    let media = false;
    while (offset + 8 <= buffer.length) {
      const length = buffer.readUInt32BE(offset);
      const type = buffer.toString('ascii', offset + 4, offset + 8);
      if (length < 8 || offset + length > buffer.length) return null;
      if (type === 'moov') metadata = true;
      if (type === 'mdat') media = true;
      offset += length;
    }
    return metadata && media && offset === buffer.length ? 'mp4' : null;
  }
  const header = buffer.subarray(0, 128);
  const isWebm = header.subarray(0, 4).toString('hex') === '1a45dfa3' &&
    header.includes(Buffer.from([0x42, 0x82, 0x84, 0x77, 0x65, 0x62, 0x6d])) &&
    buffer.includes(Buffer.from([0x18, 0x53, 0x80, 0x67]));
  return isWebm ? 'webm' : null;
}

export async function storeUpload(file: Express.Multer.File | undefined, vendorId: string|null) {
  assert(file, 'Choose a file.');
  const {buffer, mimetype} = file;
  let extension: string;
  let mediaType: 'image'|'video';
  let content: Buffer = buffer;
  if (mimetype.startsWith('video/')) {
    assert(vendorId, 'Website artwork must be an image.');
    assert(buffer.length <= galleryLimits.videoMB * 1024 * 1024, 'The video exceeds the configured size limit.');
    const format = sniffVideo(buffer);
    assert(format && mimetype === `video/${format}`, 'Upload a valid MP4 or WebM video.');
    extension = format;
    mediaType = 'video';
  } else {
    assert(buffer.length <= galleryLimits.imageMB * 1024 * 1024, 'The image exceeds the configured size limit.');
    const fileImage = sharp(buffer, {limitInputPixels:25_000_000});
    const metadata = await fileImage.metadata().catch(() => null);
    assert(metadata?.format && ['jpeg','png','webp'].includes(metadata.format) && mimetype === `image/${metadata.format}` &&
      (metadata.pages ?? 1) === 1, 'Upload a valid JPEG, PNG, or WebP image.');
    content = await fileImage.rotate().resize(1800,1800,{fit:'inside',withoutEnlargement:true}).webp({quality:86}).toBuffer();
    extension = 'webp';
    mediaType = 'image';
  }
  const assetId = id();
  const filename = `${assetId}.${extension}`;
  const storageKey = `/gallery-media/${filename}`;
  await mkdir(galleryDirectory,{recursive:true});
  const destination = path.join(galleryDirectory,filename);
  await writeFile(destination,content,{flag:'wx'});
  try {
    await query('INSERT INTO GalleryUploads(id,vendorId,storageKey,mediaType) VALUES(@id,@vendor,@storageKey,@mediaType)',
      {id:assetId,vendor:vendorId,storageKey,mediaType});
  } catch (error) {
    await unlink(destination).catch(() => {});
    throw error;
  }
  return {id:assetId,storageKey,mediaType,position:0,isCover:false,altText:{},caption:{}};
}

export const galleryRouter = Router();
export const galleryFiles = Router();
galleryFiles.use(async (req,res,next) => {
  const storageKey = '/gallery-media'+req.path;
  if (!managedPath.test(storageKey)) return res.sendStatus(404);
  const [file] = await query(`
    SELECT vendorId,
      CASE WHEN vendorId IS NULL AND EXISTS(SELECT 1 FROM WebsiteContent WHERE CHARINDEX(@storageKey,published)>0) THEN 1
           WHEN vendorId IS NOT NULL AND EXISTS(
             SELECT 1 FROM Products p JOIN Vendors v ON v.id=p.vendorId
             WHERE p.vendorId=a.vendorId AND p.status='published' AND v.status='approved' AND
               (p.image=@storageKey OR EXISTS(SELECT 1 FROM ListingGallery g
                  WHERE g.listingId=p.id AND (g.storageKey=@storageKey OR g.poster=@storageKey))
                OR EXISTS(SELECT 1 FROM ProductVariants pv WHERE pv.productId=p.id AND pv.active=1 AND pv.image=@storageKey))
           ) THEN 1
           WHEN vendorId IS NOT NULL AND EXISTS(SELECT 1 FROM OrderItems WHERE JSON_VALUE(snapshot,'$.image')=@storageKey) THEN 1
           ELSE 0 END AS listed,
      CASE WHEN EXISTS(SELECT 1 FROM VendorMembers WHERE vendorId=a.vendorId AND userId=@user) THEN 1 ELSE 0 END AS member
    FROM GalleryUploads a WHERE storageKey=@storageKey
  `,{storageKey,user:req.user?.id||null});
  res.set('Cache-Control','private, no-store');
  if (!file || !file.listed && !file.member && req.user?.role!=='host_admin') return res.sendStatus(404);
  res.vary('Cookie');
  if (file.listed) res.set('Cache-Control','public, max-age=3600');
  next();
},express.static(galleryDirectory,{index:false,cacheControl:false}),(_req,res)=>{res.sendStatus(404);});
const upload = multer({storage:multer.memoryStorage(), limits:{fileSize:Math.max(galleryLimits.videoMB,galleryLimits.imageMB)*1024*1024,files:1}});
export const uploadListingMedia = upload.single('file');
galleryRouter.post('/vendor/listing-media', async (req,res,next) => {
  res.locals.galleryVendor = (await vendorScope(req,true)).id;
  next();
}, uploadListingMedia, async (req,res) => {
  res.json(await storeUpload(req.file,res.locals.galleryVendor));
});
galleryRouter.post('/admin/website/media', (req,_res,next) => {
  admin(req);
  next();
}, upload.single('file'), async (req,res) => {
  res.json(await storeUpload(req.file,null));
});

export function legacyGallery(listingId: string, image: string|null, images: string[]): GalleryMedia[] {
  const paths = [...new Set([image,...images].filter((value): value is string => Boolean(value)))];
  return paths.map((storageKey,position) => ({
    id:`legacy-${listingId}-${position}`,listingId,storageKey,mediaType:'image',position,isCover:position===0,altText:{},caption:{}
  }));
}

export async function readGallery(ids: string[], target?: Db): Promise<GalleryMedia[]> {
  if (!ids.length) return [];
  const rows = await query(`
    SELECT id,listingId,storageKey,mediaType,position,isCover,poster,altText,caption FROM ListingGallery
    WHERE listingId IN(SELECT TRY_CONVERT(uniqueidentifier,value) FROM OPENJSON(@ids)) ORDER BY listingId,position
  `, {ids}, target);
  return rows.map(row => ({...row,isCover:Boolean(row.isCover),altText:parse(row.altText),caption:parse(row.caption)}));
}

async function validateAsset(storageKey: string, type: 'image'|'video', vendor: string, oldPaths: Set<string>, tx: Db) {
  if (managedPath.test(storageKey)) {
    const [upload] = await query('SELECT mediaType FROM GalleryUploads WITH(UPDLOCK,HOLDLOCK) WHERE storageKey=@storageKey AND vendorId=@vendor',
      {storageKey,vendor},tx);
    assert(upload?.mediaType === type, 'Use media from your own store.',403);
  } else {
    assert(type === 'image' && (approvedImage(storageKey) || oldPaths.has(storageKey)), 'Use a supported listing media URL.');
    if (legacyPath.test(storageKey) && !oldPaths.has(storageKey)) {
      const [upload] = await query('SELECT id FROM ProductMedia WHERE path=@storageKey AND vendorId=@vendor',{storageKey,vendor},tx);
      assert(upload,'Use media from your own store.',403);
    }
  }
}

export async function prepareGallery(input: MediaInput[], previous: GalleryMedia[], vendor: string, listingId: string, tx: Db) {
  const paths = new Set<string>();
  const oldPaths = new Set(previous.flatMap(item=>[item.storageKey,...(item.poster?[item.poster]:[])]));
  const oldIds = new Map(previous.filter(item=>z.uuid().safeParse(item.id).success).map(item=>[item.storageKey,item.id]));
  const result: GalleryMedia[] = [];
  for (const candidate of input) {
    assert(!paths.has(candidate.storageKey),'Each media file can appear only once.');
    paths.add(candidate.storageKey);
    await validateAsset(candidate.storageKey,candidate.mediaType,vendor,oldPaths,tx);
    if (candidate.poster) {
      assert(candidate.mediaType==='video','Only video can have a poster.');
      await validateAsset(candidate.poster,'image',vendor,oldPaths,tx);
    }
    result.push({...candidate,poster:candidate.mediaType==='video'?(candidate.poster||mediaPlaceholder):null,
      id:oldIds.get(candidate.storageKey)||id(),listingId,position:0,isCover:Boolean(candidate.isCover),
      altText:candidate.altText||{},caption:candidate.caption||{}});
  }
  return orderedGallery(result);
}

export async function saveGallery(listing: string, items: GalleryMedia[], tx: Db) {
  await query('DELETE FROM ListingGallery WHERE listingId=@listing',{listing},tx);
  for (const item of items) {
    await query(`
      INSERT INTO ListingGallery(id,listingId,storageKey,mediaType,position,isCover,poster,altText,caption)
      VALUES(@id,@listing,@storageKey,@mediaType,@position,@isCover,@poster,@altText,@caption)
    `, {...item,listing,poster:item.poster||null},tx);
  }
}

export function galleryKeys(items: GalleryMedia[]) {
  return new Set(items.flatMap(item=>[item.storageKey,...(item.poster?[item.poster]:[])]));
}

export async function cleanupUploads(removed: Iterable<string>) {
  for (const storageKey of new Set(removed)) {
    const filename = managedPath.exec(storageKey)?.[1];
    if (!filename) continue;
    const deleted = await transaction(async tx => {
      const [upload] = await query('SELECT id FROM GalleryUploads WITH(UPDLOCK,HOLDLOCK) WHERE storageKey=@storageKey',{storageKey},tx);
      if (!upload) return false;
      const [reference] = await query(`
        SELECT 1 AS found
        WHERE EXISTS(SELECT 1 FROM ListingGallery WHERE storageKey=@storageKey OR poster=@storageKey)
           OR EXISTS(SELECT 1 FROM Products WHERE image=@storageKey OR CHARINDEX(@storageKey,gallery)>0)
           OR EXISTS(SELECT 1 FROM ProductVariants WHERE image=@storageKey)
           OR EXISTS(SELECT 1 FROM OrderItems WHERE JSON_VALUE(snapshot,'$.image')=@storageKey)
           OR EXISTS(SELECT 1 FROM ProductDrafts WHERE CHARINDEX(@storageKey,data)>0)
           OR EXISTS(SELECT 1 FROM WebsiteContent WHERE CHARINDEX(@storageKey,draft)>0 OR CHARINDEX(@storageKey,published)>0)
           OR EXISTS(SELECT 1 FROM Categories WHERE image=@storageKey)
      `, {storageKey},tx);
      if (reference) return false;
      await query('DELETE FROM GalleryUploads WHERE id=@id',{id:upload.id},tx);
      return true;
    });
    if (deleted) await unlink(path.join(galleryDirectory,filename)).catch(() => {});
  }
}

export function referencedGalleryUploads(json: string) {
  return json.match(/\/gallery-media\/[a-f0-9-]{36}\.(?:webp|mp4|webm)/gi) || [];
}
