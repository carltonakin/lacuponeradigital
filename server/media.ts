import multer from 'multer';
import sharp from 'sharp';
import {mkdir,unlink,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {config} from './config.js';
import {id,assert} from './util.js';

export const imageUpload=multer({storage:multer.memoryStorage(),limits:{fileSize:6*1024*1024,files:1}});

export async function storeUploadedImage(buffer:Buffer,options:{minWidth?:number;minHeight?:number;maxWidth?:number;maxHeight?:number}={}){
  const metadata=await sharp(buffer,{limitInputPixels:25000000}).metadata().catch(()=>null);
  assert(metadata,'The file is not a supported image.');
  assert(['jpeg','png','webp'].includes(metadata.format||'')&&(!metadata.pages||metadata.pages===1),'Upload a static JPEG, PNG, or WebP image.');
  assert(metadata.width&&metadata.height&&metadata.width>=(options.minWidth||200)&&metadata.height>=(options.minHeight||200),`Image must be at least ${options.minWidth||200} × ${options.minHeight||200}.`);
  const fileId=id();
  await mkdir(path.join(config.dataDir,'media'),{recursive:true});
  const result=await sharp(buffer).rotate().resize({width:options.maxWidth||1600,height:options.maxHeight||1600,fit:'inside',withoutEnlargement:true}).webp({quality:85}).toBuffer({resolveWithObject:true});
  await writeFile(path.join(config.dataDir,'media',`${fileId}.webp`),result.data);
  return {id:fileId,path:`/media/${fileId}.webp`,width:result.info.width,height:result.info.height};
}

export async function removeStoredImage(mediaPath:string){
  const match=/^\/media\/([0-9a-f-]{36}\.webp)$/i.exec(mediaPath);
  if(!match)return;
  await unlink(path.join(config.dataDir,'media',match[1])).catch((error:NodeJS.ErrnoException)=>{if(error.code!=='ENOENT')throw error;});
}
