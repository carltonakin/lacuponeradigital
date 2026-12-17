import {paymentPolicy} from '../payments/runtime.js';
import {Router} from 'express';
import {stageCategory} from './website.js';
import {z} from 'zod';
import {query,transaction,parse} from '../db.js';
import {authenticated,admin,vendorScope,audit} from '../auth.js';
import {id,assert,hash} from '../util.js';
import {amount,minor,percent,resolveRule,type Rule} from '../money.js';
import {requireOrderAccess} from './checkout.js';
export const operations=Router();
operations.post('/cart/recovery-unsubscribe',async(req,res)=>{const value=z.string().min(30).parse(req.body.token);const hash=(await import('../util.js')).hash(value);const row=(await query("SELECT data FROM AccessTokens WHERE tokenHash=@hash AND purpose='recovery_optout' AND expiresAt>SYSUTCDATETIME()",{hash}))[0];assert(row,'This reminder link is invalid or expired.');await query('UPDATE Carts SET consent=0 WHERE id=@id',{id:parse(row.data).cartId});res.json({ok:true});});
operations.post('/account/orders/:id/claim',async(req,res)=>{const user=authenticated(req);assert(user.verified,'Verify your account email before linking orders.');const order=await requireOrderAccess(String(req.params.id),req.get('x-order-access'));assert(parse(order.address).email.toLowerCase()===user.email.toLowerCase(),'Use the verified email used at checkout.',403);assert(!order.userId||order.userId===user.id,'This order is already linked to another account.',409);await query('UPDATE Orders SET userId=@user WHERE id=@id AND (userId IS NULL OR userId=@user)',{id:order.id,user:user.id});res.json({ok:true});});
operations.post('/account/loyalty/redeem',async(req,res)=>{const user=authenticated(req);assert(user.verified,'Verify your email before redeeming points.');const input=z.object({points:z.number().int().min(100).max(1000000),key:z.uuid()}).parse(req.body);assert(input.points%100===0,'Redeem points in increments of 100.');const result=await transaction(async tx=>{const old=(await query('SELECT * FROM LoyaltyRedemptions WITH(UPDLOCK,HOLDLOCK) WHERE id=@id',{id:input.key},tx))[0];if(old){assert(old.userId===user.id&&old.points===input.points,'Redemption key was already used.',409);return {code:old.couponCode,points:old.points,replayed:true};}const balance=(await query('SELECT COALESCE(SUM(points),0) AS points FROM LoyaltyTransactions WITH(UPDLOCK,HOLDLOCK) WHERE userId=@id',{id:user.id},tx))[0].points;assert(balance>=input.points,'You do not have enough available points.');const code=`LOYAL-${id().replaceAll('-','').slice(0,20).toUpperCase()}`;const value=amount(BigInt(input.points),paymentPolicy().currency);await query('INSERT INTO Coupons(code,bps,maxUses,ownerId,fixedAmount,currency,endsAt) VALUES(@code,1,1,@user,@value,@currency,DATEADD(day,90,SYSUTCDATETIME()))',{code,user:user.id,value,currency:paymentPolicy().currency},tx);await query('INSERT INTO LoyaltyRedemptions(id,userId,points,couponCode) VALUES(@id,@user,@points,@code)',{id:input.key,user:user.id,points:input.points,code},tx);await query('INSERT INTO LoyaltyTransactions(id,userId,points,source) VALUES(@id,@user,@points,@source)',{id:id(),user:user.id,points:-input.points,source:`redeem:${input.key}`},tx);return {code,points:input.points,amount:value,currency:paymentPolicy().currency};});res.json(result);});
operations.post('/vendor/commission-preview',async(req,res)=>{const vendor=await vendorScope(req);const p=z.object({category:z.string().max(60),currency:z.string().regex(/^[A-Z]{3}$/),price:z.string().regex(/^\d{1,12}(\.\d{1,4})?$/)}).parse(req.body);const rule=resolveRule(await query<Rule>('SELECT * FROM CommissionRules WHERE active=1'),vendor.id,p.category);const subtotal=minor(p.price,p.currency),commission=percent(subtotal,rule.bps);res.json({currency:p.currency,rateBps:rule.bps,ruleId:rule.id,commission:amount(commission,p.currency),earnings:amount(subtotal-commission,p.currency)});});
operations.post('/vendor/members',async(req,res)=>{const vendor=await vendorScope(req);assert(vendor.memberRole==='owner','Only the owner can manage store staff.',403);const p=z.object({email:z.email(),role:z.enum(['manager','catalog','fulfillment','finance'])}).parse(req.body);const user=(await query('SELECT id,verified FROM Users WHERE email=@email',{email:p.email.toLowerCase()}))[0];assert(user?.verified,'Staff must first register and verify their email.');assert(user.id!==vendor.ownerId,'The owner role cannot be replaced.');await query('IF EXISTS(SELECT 1 FROM VendorMembers WHERE vendorId=@vendor AND userId=@user) UPDATE VendorMembers SET role=@role WHERE vendorId=@vendor AND userId=@user ELSE INSERT INTO VendorMembers(vendorId,userId,role) VALUES(@vendor,@user,@role)',{vendor:vendor.id,user:user.id,role:p.role});await audit(req.user!.id,'vendor.member.update',user.id,{role:p.role},vendor.id);res.json({ok:true});});
operations.delete('/vendor/members/:id',async(req,res)=>{const vendor=await vendorScope(req);assert(vendor.memberRole==='owner','Only the owner can manage staff.',403);assert(String(req.params.id)!==vendor.ownerId,'The store owner cannot be removed.');await query("DELETE FROM VendorMembers WHERE vendorId=@vendor AND userId=TRY_CONVERT(uniqueidentifier,@user) AND role<>'owner'",{vendor:vendor.id,user:req.params.id});await audit(req.user!.id,'vendor.member.remove',String(req.params.id),{},vendor.id);res.json({ok:true});});
operations.post('/admin/staff',async(req,res)=>{const actor=admin(req);const p=z.object({email:z.email(),role:z.enum(['host_support','host_finance','customer'])}).parse(req.body);const user=(await query('SELECT id,role FROM Users WHERE email=@email',{email:p.email.toLowerCase()}))[0];assert(user,'User must register first.',404);assert(user.id!==actor.id&&user.role!=='host_admin','Host administrators cannot be changed by this endpoint.');await query('UPDATE Users SET role=@role WHERE id=@id',{id:user.id,role:p.role});await audit(actor.id,'host.staff.update',user.id,{role:p.role});res.json({ok:true});});
operations.post('/admin/providers/:provider',async(req,res)=>{
  const actor=admin(req);
  const provider=z.enum(['stripe','paypal','mock','demo']).parse(req.params.provider);
  const p=z.object({enabled:z.boolean(),currencies:z.array(z.string().regex(/^[A-Z]{3}$/)).max(100)}).parse(req.body);
  await transaction(async tx=>{
    await query(`
      IF EXISTS(SELECT 1 FROM ProviderSettings WITH(UPDLOCK,HOLDLOCK) WHERE provider=@provider)
        UPDATE ProviderSettings SET enabled=@enabled,currencies=@currencies,updatedAt=SYSUTCDATETIME() WHERE provider=@provider
      ELSE INSERT INTO ProviderSettings(provider,enabled,currencies) VALUES(@provider,@enabled,@currencies)
    `,{provider,...p},tx);
  });
  await audit(actor.id,'provider.checkout_settings',provider,p);
  res.json({ok:true});
});
operations.post('/admin/categories',async(req,res)=>{const actor=admin(req);const p=z.object({slug:z.string().regex(/^[a-z0-9-]{2,60}$/),name:z.string().min(2).max(80),image:z.string().regex(/^https:\/\/images\.unsplash\.com\//).max(1000)}).parse(req.body);await stageCategory(actor.id,p);res.json({ok:true});});
operations.post('/analytics/event',async(req,res)=>{
  const event=z.object({
    kind:z.enum(['product_view','add_to_cart','checkout_start']),consent:z.literal(true),
    productId:z.uuid().optional(),vendorId:z.uuid().optional()
  }).parse(req.body);
  const session=hash(req.cookies.sw_cart||req.cookies.sw_csrf);
  if (event.kind==='product_view' && event.productId) {
    await query(`
      INSERT INTO AnalyticsEvents(id,sessionHash,kind,vendorId,productId)
      SELECT @id,@session,'product_view',v.id,p.id
      FROM Products p JOIN Vendors v ON v.id=p.vendorId
      WHERE p.id=@product AND p.status='published' AND v.status='approved'
        AND (@tenant IS NULL OR v.id=@tenant)
    `,{id:id(),session,product:event.productId,tenant:req.tenant??null});
  } else {
    await query('INSERT INTO AnalyticsEvents(id,sessionHash,kind,vendorId) VALUES(@id,@session,@kind,@vendor)',
      {id:id(),session,kind:event.kind,vendor:event.vendorId??null});
  }
  res.json({ok:true});
});
operations.get('/admin/analytics',async(req,res)=>{admin(req,['host_admin','host_finance']);const events=await query('SELECT kind,COUNT(*) AS events,COUNT(DISTINCT sessionHash) AS sessions FROM AnalyticsEvents WHERE createdAt>=DATEADD(day,-30,SYSUTCDATETIME()) GROUP BY kind');const sales=await query("SELECT o.provider,o.currency,COUNT(DISTINCT o.id) AS orders,CAST(SUM(vo.total) AS varchar(40)) AS paidOrderValue,CAST(SUM(vo.commission) AS varchar(40)) AS commission FROM Orders o JOIN VendorOrders vo ON vo.orderId=o.id WHERE vo.paymentState='paid' AND o.createdAt>=DATEADD(day,-30,SYSUTCDATETIME()) GROUP BY o.provider,o.currency");res.json({window:'Last 30 rolling days, UTC',events,sales,definition:'Payment-confirmed suborders only; mock provider separated; paid order value includes shipping and tax. Consent-based funnel is not a census of all visitors.'});});
