import bcrypt from 'bcryptjs';
import { query,transaction,closeDb } from '../server/db.js';
import { id,token } from '../server/util.js';
import { mkdir,writeFile } from 'node:fs/promises';
import {catalogImage, starterCategories, starterProductData, starterProducts, starterStores} from './starter-catalog.js';
if(process.env.NODE_ENV==='production')throw new Error('Demo seed is forbidden in production.');
const credentials:any[]=[];
await transaction(async tx=>{
 for(const [slug,name,image] of starterCategories)await query('IF NOT EXISTS(SELECT 1 FROM Categories WHERE slug=@slug) INSERT INTO Categories(slug,name,image) VALUES(@slug,@name,@image)',{slug,name,image:catalogImage(image)},tx);
 for(const [email,name,role] of [['admin@lacuponera-digital.test','Lacuponera Digital Admin','host_admin'],['customer@lacuponera-digital.test','Alex Morgan','customer'],['studio@lacuponera-digital.test','Maya at Form & Field','vendor_owner'],['everyday@lacuponera-digital.test','Jordan at Everyday Studio','vendor_owner'],['botanica@lacuponera-digital.test','Lena at Botanica','vendor_owner']]){
  if((await query('SELECT id FROM Users WHERE email=@email',{email},tx)).length)continue;const password=token();credentials.push({email,password});await query('INSERT INTO Users(id,email,name,role,passwordHash,verified) VALUES(@id,@email,@name,@role,@password,1)',{id:id(),email,name,role,password:await bcrypt.hash(password,12)},tx);
 }
 const vendorIds:Record<string,string>={};
 for(const s of starterStores){const existing=(await query('SELECT id FROM Vendors WHERE slug=@slug',{slug:s.slug},tx))[0];if(existing){vendorIds[s.slug]=existing.id;continue;}const vid=id();vendorIds[s.slug]=vid;const owner=(await query('SELECT id FROM Users WHERE email=@email',{email:s.email},tx))[0];await query("INSERT INTO Vendors(id,ownerId,name,slug,status,trusted,paymentEligible,country,category,description,data) VALUES(@id,@owner,@name,@slug,'approved',1,1,'US',@category,@description,@data)",{...s,id:vid,owner:owner.id,data:{demo:true,shipping:{standard:'6.00',express:'14.00',freeOver:'100.00',pickup:true,countries:[]},image:s.image,translations:{es:{description:s.descriptionEs}}}},tx);await query("INSERT INTO VendorMembers(vendorId,userId,role) VALUES(@vendor,@user,'owner')",{vendor:vid,user:owner.id},tx);const theme={name:s.name,accent:s.accent,banner:s.image,about:s.description,policies:'Returns accepted within 30 days. Items should be unused and in original packaging.'};await query('INSERT INTO StoreThemes(vendorId,draft,published) VALUES(@vendor,@theme,@theme)',{vendor:vid,theme},tx);await query("INSERT INTO PolicyAcceptances(id,vendorId,userId,version) VALUES(@id,@vendor,@user,'2026-01')",{id:id(),vendor:vid,user:owner.id},tx);}
 for (const p of starterProducts) {
  const sku = `SW-DEMO-${p.number}`;
  if ((await query('SELECT id FROM ProductVariants WHERE sku=@sku',{sku},tx)).length) continue;
  const productId = id();
  await query("INSERT INTO Products(id,vendorId,name,description,category,currency,status,image,data) VALUES(@id,@vendor,@name,@description,@category,'USD','published',@image,@data)",
    {...p,id:productId,vendor:vendorIds[p.store],data:starterProductData(p,sku,false)},tx);
  await query('INSERT INTO ProductVariants(id,productId,sku,label,price,regularPrice,stock) VALUES(@id,@product,@sku,@label,@price,@regularPrice,@stock)',
    {...p,id:id(),product:productId,sku},tx);
 }
 if(!(await query('SELECT id FROM CommissionRules',{},tx)).length)await query('INSERT INTO CommissionRules(id,bps,version) VALUES(@id,1000,1)',{id:id()},tx);
 await query("IF NOT EXISTS(SELECT 1 FROM Coupons WHERE code='WELCOME10') INSERT INTO Coupons(code,bps,maxUses) VALUES('WELCOME10',1000,1000)",{},tx);
});
const credentialsPath=process.env.NODE_ENV==='test'?'.local/test-demo-credentials.json':'.local/demo-credentials.json';
await mkdir('.local',{recursive:true});if(credentials.length)await writeFile(credentialsPath,JSON.stringify(credentials,null,2));console.log('Demo catalog seeded. Use the development sign-in buttons. Random passwords are stored only in ignored '+credentialsPath+'. No real sellers or orders were imported.');await closeDb();
