import {Router} from 'express';
import multer from 'multer';
import {mkdir, unlink, writeFile} from 'node:fs/promises';
import path from 'node:path';
import {vendorScope} from '../auth.js';
import {config} from '../config.js';
import {query} from '../db.js';
import {assert, id} from '../util.js';
import {requireOrderAccess} from './checkout.js';

const upload = multer({storage: multer.memoryStorage(), limits: {fileSize: 20 * 1024 * 1024, files: 1}});
const assetDir = () => path.join(config.dataDir, 'digital-assets');
export const digital = Router();
export const uploadDigitalAsset = upload.single('file');

digital.post('/vendor/digital-assets', async (req, _res, next) => {
  await vendorScope(req, true);
  next();
}, uploadDigitalAsset, async (req, res) => {
  const vendor = await vendorScope(req, true);
  res.json(await storeDigitalAsset(req.file,vendor.id));
});

export async function storeDigitalAsset(file:Express.Multer.File|undefined,vendorId:string) {
  assert(file, 'Choose a PDF or ZIP file.');
  const original = path.basename(file.originalname.replaceAll('\\', '/'));
  const extension = path.extname(original).toLowerCase();
  const filename = path.basename(original, path.extname(original))
    .replace(/[^\p{L}\p{N} ._()-]/gu, '_').trim().slice(0, 175) + extension;
  const signature = file.buffer.subarray(0, 5);
  const pdf = extension === '.pdf' && signature.toString('ascii') === '%PDF-';
  const zip = extension === '.zip' && ['504b0304', '504b0506'].includes(signature.subarray(0, 4).toString('hex'));
  assert((pdf || zip) && filename.length <= 180, 'Upload a valid PDF or ZIP file.');

  const assetId = id();
  const filePath = path.join(assetDir(), assetId);
  await mkdir(assetDir(), {recursive: true});
  await writeFile(filePath, file.buffer, {flag: 'wx'});
  try {
    await query('INSERT INTO DigitalAssets(id,vendorId,filename) VALUES(@id,@vendor,@filename)', {
      id: assetId, vendor: vendorId, filename
    });
  } catch (error) {
    await unlink(filePath).catch(() => {});
    throw error;
  }
  return {id:assetId,filename};
}

digital.get('/orders/:id/items/:item/download', async (req, res) => {
  const order = await requireOrderAccess(String(req.params.id), req.get('x-order-access'), req.user?.id);
  const [asset] = await query(`
    SELECT a.id,a.filename FROM OrderItems oi
    JOIN VendorOrders vo ON vo.id=oi.vendorOrderId
    JOIN DigitalAssets a ON a.id=oi.digitalAssetId
    WHERE oi.orderId=@order AND oi.id=TRY_CONVERT(uniqueidentifier,@item)
      AND oi.itemType='digital' AND vo.paymentState='paid'
      AND oi.refundedQuantity<oi.quantity AND oi.cancelledQuantity<oi.quantity
  `, {order: order.id, item: req.params.item});
  assert(asset, 'This download is unavailable.', 404);
  res.set({'Cache-Control': 'private, no-store', 'Content-Type': 'application/octet-stream'});
  res.download(asset.id, asset.filename, {root: assetDir()});
});
