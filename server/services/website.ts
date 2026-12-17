import {Router} from 'express';
import {z} from 'zod';
import {acyclic, defaultWebsite, locales, menuSlots, safeHref, shopPageSizeMax, shopPageSizeMin, themeKeys, type SiteCategory, type Website} from '../../shared/website-model.js';
import {admin} from '../auth.js';
import {parse, query, transaction, type Db} from '../db.js';
import {approvedImage, cleanupUploads, galleryLimits, localizedMediaText} from '../gallery-media.js';
import {assert, id} from '../util.js';

const key = z.string().regex(/^[A-Za-z][A-Za-z0-9_.-]{0,99}$/);
const slug = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(60);
const hex = z.string().regex(/^#[a-fA-F0-9]{6}$/, 'Enter a six-digit hex color.');
const theme = z.partialRecord(z.enum(themeKeys),hex);
const href = z.string().max(1000).refine(safeHref,'Use a safe site path or an HTTPS URL.');
const image = z.string().max(1000).refine(approvedImage,'Use uploaded artwork or an approved image URL.');
const section = z.object({theme:theme.optional(),background:image.optional(),hidden:z.boolean().optional()});
const element = z.object({
  text:z.record(key,localizedMediaText(10000)).optional(),theme:theme.optional(),
  image:image.optional(),href:href.optional(),hidden:z.boolean().optional()
});
const menu = z.object({
  id:key,parent:key.nullable(),label:localizedMediaText(120),
  target:z.object({kind:z.enum(['page','category','url']),value:href}),visible:z.boolean()
});
const category = z.object({
  slug,name:z.string().trim().min(1).max(80),label:localizedMediaText(80),image:image.nullable(),
  parent:slug.nullable(),visible:z.boolean()
});
export const websiteSchema = z.object({
  primaryLanguage:z.enum(locales),
  shopPageSize:z.number().int().min(shopPageSizeMin).max(shopPageSizeMax).optional(),
  branding:z.object({logo:image.optional(),favicon:image.optional()}),
  theme,sections:z.record(key,section),elements:z.record(key,element),
  menus:z.partialRecord(z.enum(menuSlots),z.array(menu).max(100)),
  categories:z.array(category).max(500).nullable(),
  categoryDeletions:z.record(slug,slug.nullable()).optional()
});

export async function websiteCategories(target?: Db): Promise<SiteCategory[]> {
  const rows = await query('SELECT slug,name,translations,image,parentSlug,visible FROM Categories ORDER BY displayOrder,slug',{},target);
  return rows.map(row=>({slug:row.slug,name:row.name,label:parse(row.translations),image:row.image,parent:row.parentSlug,visible:Boolean(row.visible)}));
}

function configuration(value: string|undefined): Website {
  return {...defaultWebsite,...parse<Partial<Website>>(value)};
}

export async function publishedWebsite() {
  const [row] = await query('SELECT published,revision FROM WebsiteContent WHERE id=1');
  assert(row,'Website configuration is unavailable.',503);
  return {website:configuration(row.published),revision:Number(row.revision),mediaLimits:galleryLimits};
}

function assets(website: Website) {
  return new Set([
    website.branding.logo, website.branding.favicon,
    ...Object.values(website.sections).map(area=>area.background),
    ...Object.values(website.elements).map(item=>item.image),
    ...(website.categories||[]).map(item=>item.image)
  ].filter((value): value is string=>Boolean(value)));
}

async function validateWebsite(website: Website, tx: Db) {
  assert(JSON.stringify(website).length<=350_000,'The website draft is too large.');
  const categories = website.categories || await websiteCategories(tx);
  assert(acyclic(categories.map(item=>({id:item.slug,parent:item.parent}))),'A category cannot be nested under itself or an unavailable category.');
  const slugs = new Set(categories.map(item=>item.slug));
  for (const items of Object.values(website.menus)) {
    assert(acyclic(items),'A menu item cannot be nested under itself or an unavailable item.');
    for (const item of items) {
      assert(item.label.en||item.label.es,'Every menu item needs a label.');
      if (item.target.kind==='category') assert(slugs.has(item.target.value.slice('/shop?category='.length)) &&
        item.target.value.startsWith('/shop?category='),'The selected category does not exist.');
      if (item.target.kind==='page') assert(/^\/(?!\/)/.test(item.target.value),'Choose a page on this website.');
    }
  }
  for (const resource of assets(website)) {
    if (!resource.startsWith('/gallery-media/')) continue;
    const [upload] = await query(`
      SELECT id FROM GalleryUploads WITH(UPDLOCK,HOLDLOCK)
      WHERE storageKey=@resource AND vendorId IS NULL AND mediaType='image'
    `,{resource},tx);
    assert(upload,'Use artwork uploaded in Website Design.',403);
  }
}

async function categoryUsage(category: string, tx?: Db) {
  const [row] = await query(`
    SELECT (SELECT COUNT(*) FROM Products WHERE category=@category)
      +(SELECT COUNT(*) FROM Vendors WHERE category=@category)
      +(SELECT COUNT(*) FROM CommissionRules WHERE category=@category)
      +(SELECT COUNT(*) FROM Categories WHERE parentSlug=@category)
      +(SELECT COUNT(*) FROM ProductDrafts WHERE JSON_VALUE(data,'$.category')=@category)
      +(SELECT COUNT(*) FROM StoreThemes WHERE EXISTS(
        SELECT 1 FROM OPENJSON(draft,'$.collections') WHERE JSON_VALUE(value,'$.category')=@category
        UNION ALL SELECT 1 FROM OPENJSON(published,'$.collections') WHERE JSON_VALUE(value,'$.category')=@category
      )) AS count
  `,{category},tx);
  return Number(row?.count||0);
}

async function publishCategories(website: Website, tx: Db) {
  if (!website.categories) return;
  const current = await websiteCategories(tx);
  const proposed = new Set(website.categories.map(item=>item.slug));
  const deletions = website.categoryDeletions || {};
  for (const [displayOrder,item] of website.categories.entries()) {
    assert(!Object.hasOwn(deletions,item.slug),'A category cannot be both published and deleted.');
    await query(`
      IF EXISTS(SELECT 1 FROM Categories WITH(UPDLOCK,HOLDLOCK) WHERE slug=@slug)
        UPDATE Categories SET name=@name,image=@image,translations=@label,visible=@visible,displayOrder=@displayOrder WHERE slug=@slug
      ELSE INSERT INTO Categories(slug,name,image,translations,visible,displayOrder) VALUES(@slug,@name,@image,@label,@visible,@displayOrder)
    `,{...item,displayOrder},tx);
  }
  for (const item of website.categories) {
    await query('UPDATE Categories SET parentSlug=@parent WHERE slug=@slug',{slug:item.slug,parent:item.parent},tx);
  }
  for (const [category,replacement] of Object.entries(deletions)) {
    if (!current.some(item=>item.slug===category)) continue;
    const inUse = await categoryUsage(category,tx);
    if (inUse) assert(replacement && proposed.has(replacement) && replacement!==category,
      `Reassign records using ${category} before deleting it.`);
    if (replacement) {
      const params = {category,replacement};
      await query(`
        UPDATE Products SET category=@replacement WHERE category=@category;
        UPDATE Vendors SET category=@replacement WHERE category=@category;
        UPDATE CommissionRules SET category=@replacement WHERE category=@category;
        UPDATE Categories SET parentSlug=@replacement WHERE parentSlug=@category;
        UPDATE ProductDrafts SET data=JSON_MODIFY(data,'$.category',@replacement) WHERE JSON_VALUE(data,'$.category')=@category;
      `,params,tx);
      const themes = await query(`
        SELECT vendorId,draft,published FROM StoreThemes WHERE EXISTS(
          SELECT 1 FROM OPENJSON(draft,'$.collections') WHERE JSON_VALUE(value,'$.category')=@category
          UNION ALL SELECT 1 FROM OPENJSON(published,'$.collections') WHERE JSON_VALUE(value,'$.category')=@category
        )
      `,params,tx);
      for (const row of themes) {
        const replaceCategory = (value: string) => {
          const copy = parse(value);
          if (Array.isArray(copy.collections)) copy.collections = copy.collections.map((entry: {category?:string})=>
            entry.category===category?{...entry,category:replacement}:entry);
          return copy;
        };
        await query('UPDATE StoreThemes SET draft=@draft,published=@published WHERE vendorId=@vendor',
          {draft:replaceCategory(row.draft),published:replaceCategory(row.published),vendor:row.vendorId},tx);
      }
    }
    await query('DELETE FROM Categories WHERE slug=@category',{category},tx);
  }
  const final = await websiteCategories(tx);
  assert(acyclic(final.map(item=>({id:item.slug,parent:item.parent}))),'Publishing would create a category cycle.');
  website.categories = final;
  delete website.categoryDeletions;
}

const noCache = {'Cache-Control':'private, no-store, max-age=0'};
export async function stageCategory(actor: string, values: Pick<SiteCategory,'slug'|'name'|'image'>) {
  await transaction(async tx=>{
    const [row]=await query('SELECT draft FROM WebsiteContent WITH(UPDLOCK,HOLDLOCK) WHERE id=1',{},tx);
    const website=configuration(row.draft);
    const categories=website.categories||await websiteCategories(tx);
    const existing=categories.find(category=>category.slug===values.slug);
    website.categories=existing ? categories.map(category=>category===existing?{...category,...values}:category)
      : [...categories,{...values,label:{},visible:true,parent:null}];
    if (website.categoryDeletions) delete website.categoryDeletions[values.slug];
    await validateWebsite(website,tx);
    await query('UPDATE WebsiteContent SET draft=@website,draftVersion=draftVersion+1,updatedAt=SYSUTCDATETIME() WHERE id=1',
      {website},tx);
    await query("INSERT INTO AuditEvents(id,actorId,action,resourceId) VALUES(@id,@actor,'category.draft',@slug)",
      {id:id(),actor,slug:values.slug},tx);
  });
}
export const websiteRouter = Router();
websiteRouter.get('/website',async(_req,res)=>{
  res.set(noCache).json(await publishedWebsite());
});
websiteRouter.get('/admin/website',async(req,res)=>{
  admin(req);
  const [row] = await query('SELECT draft,draftVersion,revision FROM WebsiteContent WHERE id=1');
  const website = configuration(row.draft);
  const categories = await websiteCategories();
  if (!website.categories) website.categories = categories;
  const usage = Object.fromEntries(await Promise.all(categories.map(async item=>[item.slug,await categoryUsage(item.slug)])));
  res.set(noCache).json({website,version:row.draftVersion,revision:row.revision,usage,mediaLimits:galleryLimits});
});
websiteRouter.get('/admin/website/preview',async(req,res)=>{
  admin(req);
  const [row] = await query('SELECT draft,draftVersion FROM WebsiteContent WHERE id=1');
  res.set(noCache).json({website:configuration(row.draft),revision:row.draftVersion,mediaLimits:galleryLimits});
});
websiteRouter.put('/admin/website/draft',async(req,res)=>{
  const user = admin(req);
  const {website,version} = z.object({website:websiteSchema,version:z.number().int().positive()}).parse(req.body);
  const result = await transaction(async tx=>{
    const [row] = await query('SELECT draft,draftVersion FROM WebsiteContent WITH(UPDLOCK,HOLDLOCK) WHERE id=1',{},tx);
    assert(row.draftVersion===version,'This website draft changed in another session. Reload before saving.',409);
    await validateWebsite(website,tx);
    const [updated] = await query(`
      UPDATE WebsiteContent SET draft=@website,draftVersion=draftVersion+1,updatedAt=SYSUTCDATETIME()
      OUTPUT inserted.draftVersion AS version WHERE id=1
    `,{website},tx);
    await query("INSERT INTO AuditEvents(id,actorId,action,resourceId) VALUES(@id,@actor,'website.draft','website')",
      {id:id(),actor:user.id},tx);
    const retained = assets(website);
    return {version:updated.version,removed:[...assets(configuration(row.draft))].filter(value=>!retained.has(value))};
  });
  await cleanupUploads(result.removed).catch(error=>console.warn('Website draft asset cleanup deferred:',error.code));
  res.set(noCache).json({version:result.version});
});
websiteRouter.post('/admin/website/publish',async(req,res)=>{
  const user = admin(req);
  const {version} = z.object({version:z.number().int().positive()}).parse(req.body);
  const result = await transaction(async tx=>{
    const [row] = await query('SELECT draft,published,draftVersion FROM WebsiteContent WITH(UPDLOCK,HOLDLOCK) WHERE id=1',{},tx);
    assert(row.draftVersion===version,'This website draft changed in another session. Reload before publishing.',409);
    const website = configuration(row.draft);
    await validateWebsite(website,tx);
    await publishCategories(website,tx);
    const [updated] = await query(`
      UPDATE WebsiteContent SET published=@website,draft=@website,draftVersion=draftVersion+1,
        revision=revision+1,updatedAt=SYSUTCDATETIME()
      OUTPUT inserted.revision,inserted.draftVersion AS version WHERE id=1
    `,{website},tx);
    await query("INSERT INTO AuditEvents(id,actorId,action,resourceId,data) VALUES(@id,@actor,'website.publish','website',@data)",
      {id:id(),actor:user.id,data:{revision:updated.revision}},tx);
    const retained = assets(website);
    return {...updated,website,removed:[...assets(configuration(row.published))].filter(value=>!retained.has(value))};
  });
  await cleanupUploads(result.removed).catch(error=>console.warn('Published asset cleanup deferred:',error.code));
  res.set(noCache).json({website:result.website,revision:result.revision,version:result.version});
});
