import {useEffect, useState, type ReactNode} from 'react';
import {acyclic, defaultWebsite, isShopPageSize, locales, menuSlots, normalizeWebsiteCategories, safeHref, shopPageSizeMax, shopPageSizeMin, themeKeys,
  type Locale, type Localized, type MenuItem, type MenuSlot, type SiteCategory, type Theme, type Website} from '../shared/website-model';
import {api} from './api';
import {t,translate} from './i18n';
import {imageAccept, uploadGalleryFile} from './ListingMediaEditor';
import {templateSections} from './website-elements';
import {applyWebsite,homepageCategorySection,websiteDefaultColors} from './website-view';

type WorkspaceData = {website: Website; version: number; revision: number; usage: Record<string, number>};
const pageTargets = [
  ['Home','/'], ['Shop','/shop'], ['Vendors','/stores'], ['New arrivals','/shop?sort=new'], ['The good finds','/shop?sort=price-low'],
  ['My account','/account'], ['Shopping bag','/cart'], ['Wishlist','/wishlist'],
  ['Sell','/sell'], ['Our story','/about'], ['Help & support','/support'], ['Policies','/policies'],
  ['Seller workspace','/vendor'], ['Host workspace','/admin']
];
const pages = [...new Map(templateSections.map(section => [section.page, section.path])).entries()];
const categoryPrefix = '/shop?category=';
const hex = /^#[a-f0-9]{6}$/i;

function moveItem<T>(items: T[], index: number, shift: number) {
  const next = [...items];
  [next[index],next[index + shift]] = [next[index + shift],next[index]];
  return next;
}

function Field({label, children}: {label: string; children: ReactNode}) {
  return <label className="field"><span>{label}</span>{children}</label>;
}

function Bilingual({label, value, onChange, fallback, maxLength=120, multiline=false}: {
  label: string; value: Localized; onChange: (value: Localized) => void; fallback?: string;
  maxLength?: number; multiline?: boolean;
}) {
  return <div className="field-pair">{locales.map(locale => {
    const props = {lang: locale, maxLength, value: value[locale] || '', placeholder: locale === 'en' ? fallback : undefined,
      onChange: (event: React.ChangeEvent<HTMLInputElement|HTMLTextAreaElement>) => onChange({...value, [locale]: event.target.value})};
    return <Field key={locale} label={`${label} (${locale.toUpperCase()})`}>
      {multiline ? <textarea rows={3} {...props}/> : <input {...props}/>}
    </Field>;
  })}</div>;
}

function Artwork({label, value, onChange, fallback, onBusy}: {
  label: string; value?: string|null; onChange: (value?: string) => void; fallback?: string; onBusy: (busy: boolean) => void;
}) {
  const [progress, setProgress] = useState<number|null>(null);
  const [error, setError] = useState('');
  async function upload(file: File) {
    setProgress(0);
    setError('');
    onBusy(true);
    try {onChange((await uploadGalleryFile('/admin/website/media', file, setProgress)).path);}
    catch (error) {setError((error as Error).message);}
    finally {setProgress(null); onBusy(false);}
  }
  return <div className="website-artwork">
    {(value||fallback) && <img src={value||fallback} alt="" loading="lazy"/>}
    <Field label={label}><input type="file" accept={imageAccept} disabled={progress!==null} onChange={event => {
      const file = event.target.files?.[0];
      if (file) void upload(file);
      event.target.value = '';
    }}/></Field>
    {value && <button type="button" className="text-link" onClick={() => onChange(undefined)}>{t('Reset to inherited')}</button>}
    {progress!==null && <progress max={100} value={progress} aria-label={label}/>}
    {error && <p role="alert" className="error">{error}</p>}
  </div>;
}

function Palette({value, inherited={}, onChange}: {value: Theme; inherited?: Theme; onChange: (next: Theme) => void}) {
  const defaults=websiteDefaultColors();
  return <fieldset className="website-palette"><legend>{t('Color palette')}</legend>{themeKeys.map(key => {
    const parentColor=inherited[key]||defaults[key];
    const effective=value[key]||parentColor;
    const title=t(key[0].toUpperCase()+key.slice(1));
    return <div className="website-color" key={key}>
      <Field label={title}><input value={value[key] || ''} placeholder={parentColor || '#RRGGBB'} maxLength={7}
        aria-invalid={Boolean(value[key]&&!hex.test(value[key]!))}
        onChange={event => {
          const next = {...value};
          if (event.target.value) next[key] = event.target.value;
          else delete next[key];
          onChange(next);
        }}/></Field>
      <input type="color" aria-label={t('Pick color for {0}',title)}
        value={effective&&hex.test(effective)?effective:defaults[key]||'#000000'} onChange={event => onChange({...value,[key]:event.target.value})}/>
      <button type="button" className="text-link" disabled={!value[key]} onClick={() => {
        const next = {...value};
        delete next[key];
        onChange(next);
      }}>{t('Reset to inherited')}</button>
    </div>;
  })}</fieldset>;
}

function defaultMenu(slot: MenuSlot, categories: SiteCategory[]): MenuItem[] {
  const entries: [string, string, MenuItem['target']['kind']][] = slot === 'footer'
    ? [['Shop all','/shop','page'],['New arrivals','/shop?sort=new','page'],['Home & living',categoryPrefix+'home','category'],
      ['Your wishlist','/wishlist','page'],['Help & support','/support','page'],['Your orders','/account','page'],
      ['Shipping & returns','/policies','page'],['Privacy & terms','/policies','page'],['Become a seller','/sell','page'],
      ['Seller workspace','/vendor','page'],['Our story','/about','page'],['Host workspace','/admin','page']]
    : [['All categories','/shop','page'], ...categories.filter(category=>category.visible).slice(0,5).map(category =>
      [category.name,categoryPrefix+category.slug,'category'] as [string,string,'category']),
      ['New arrivals','/shop?sort=new','page'],['The good finds','/shop?sort=price-low','page']];
  return entries.filter(([,url,kind]) => kind!=='category'||categories.some(category=>categoryPrefix+category.slug===url))
    .map(([label,value,kind],index) => ({id:`${slot}-default-${index}`,parent:null,label:{en:label,es:translate(label,'es')},
      target:{kind,value},visible:true}));
}

function Ordering({index,size,onMove,onDelete}: {index: number; size: number; onMove: (shift: number) => void; onDelete: () => void}) {
  return <div className="button-row">
    <button type="button" className="text-link" disabled={index===0} onClick={() => onMove(-1)}>{t('Move up')}</button>
    <button type="button" className="text-link" disabled={index===size-1} onClick={() => onMove(1)}>{t('Move down')}</button>
    <button type="button" className="text-link" onClick={onDelete}>{t('Delete')}</button>
  </div>;
}

function Menus({website, change}: {website: Website; change: (website: Website) => void}) {
  const [slot, setSlot] = useState<MenuSlot>('header');
  const items = website.menus[slot];
  const categories = website.categories || [];
  const setItems = (items?: MenuItem[]) => change({...website, menus:{...website.menus,[slot]:items}});
  const update = (id: string, patch: Partial<MenuItem>) => setItems(items?.map(item => item.id===id ? {...item,...patch} : item));
  return <section className="panel website-admin-panel">
    <h2>{t('Navigation menus')}</h2>
    <Field label={t('Menu')}><select value={slot} onChange={event => setSlot(event.target.value as MenuSlot)}>
      {menuSlots.map(value => <option key={value} value={value}>{t(value[0].toUpperCase()+value.slice(1))}</option>)}
    </select></Field>
    {!items ? <button type="button" className="btn secondary" onClick={() => setItems(defaultMenu(slot,categories))}>{t('Customize current menu')}</button>
      : <>
        <div className="button-row">
          <button type="button" className="btn secondary small" disabled={items.length>=100} onClick={() => setItems([...items,{
            id:'menu-'+crypto.randomUUID(),parent:null,label:{en:'',es:''},target:{kind:'page',value:'/'},visible:true
          }])}>{t('Add menu item')}</button>
          <button type="button" className="text-link" onClick={() => setItems()}>{t('Restore default menu')}</button>
        </div>
        {items.map((item,index) => {
          const parents = items.filter(target => target.id!==item.id && acyclic(items.map(row =>
            row.id===item.id?{...row,parent:target.id}:row)));
          const kind = item.target.kind;
          return <details className="website-edit-row" key={item.id} open={!item.label.en&&!item.label.es?true:undefined}>
            <summary>{item.label.en||item.label.es||t('New menu item')}{!item.visible && <> · {t('Hidden')}</>}</summary>
            <Bilingual label={t('Menu label')} value={item.label} onChange={label => update(item.id,{label})}/>
            <div className="field-pair">
              <Field label={t('Link to')}><select value={kind} onChange={event => {
                const kind = event.target.value as MenuItem['target']['kind'];
                update(item.id,{target:{kind,value:kind==='category'&&categories[0]?categoryPrefix+categories[0].slug:'/' }});
              }}><option value="page">{t('Page')}</option><option value="category" disabled={!categories.length}>{t('Category')}</option><option value="url">{t('URL')}</option></select></Field>
              <Field label={t('Destination')}>
                {kind==='url' ? <input value={item.target.value} maxLength={1000} aria-invalid={!safeHref(item.target.value)}
                  onChange={event => update(item.id,{target:{kind,value:event.target.value}})}/>
                  : <select value={item.target.value} onChange={event => update(item.id,{target:{kind,value:event.target.value}})}>
                    {kind==='page' ? <>{!pageTargets.some(([,path])=>path===item.target.value)&&<option value={item.target.value}>{item.target.value}</option>}
                      {pageTargets.map(([name,path]) => <option key={path} value={path}>{t(name)}</option>)}</>
                      : categories.map(category => <option key={category.slug} value={categoryPrefix+category.slug}>{category.name}</option>)}
                  </select>}
              </Field>
            </div>
            <Field label={t('Parent menu item')}><select value={item.parent||''} onChange={event => update(item.id,{parent:event.target.value||null})}>
              <option value="">{t('Top level')}</option>{parents.map(parent => <option key={parent.id} value={parent.id}>{parent.label.en||parent.label.es||t('New menu item')}</option>)}
            </select></Field>
            <label className="checkbox"><input type="checkbox" checked={item.visible} onChange={event => update(item.id,{visible:event.target.checked})}/>{t('Visible')}</label>
            <Ordering index={index} size={items.length} onMove={shift => setItems(moveItem(items,index,shift))} onDelete={() =>
              setItems(items.filter(row=>row.id!==item.id).map(row=>row.parent===item.id?{...row,parent:item.parent}:row))}/>
          </details>;
        })}
      </>}
  </section>;
}

function Categories({website, change, usage, onBusy}: {
  website: Website; change: (website: Website) => void; usage: Record<string,number>; onBusy: (busy: boolean) => void;
}) {
  const [slug, setSlug] = useState('');
  const [error, setError] = useState('');
  const [reassign, setReassign] = useState<Record<string, string>>({});
  const items = website.categories || [];
  const setItems = (categories: SiteCategory[]) => change({...website,categories});
  function update(id: string, patch: Partial<SiteCategory>) {
    setItems(items.map(item => item.slug===id ? {...item,...patch} : item));
  }
  function remove(item: SiteCategory) {
    setError('');
    const referenced = usage[item.slug] || items.some(row=>row.parent===item.slug) ||
      Object.values(website.menus).some(rows=>rows.some(row=>row.target.value===categoryPrefix+item.slug));
    const replacement = reassign[item.slug]||null;
    if (referenced&&!replacement) {setError(t('Choose a replacement category before deleting this category.')); return;}
    const categories = items.filter(row=>row!==item).map(row=>row.parent===item.slug?{...row,parent:replacement}:row);
    if (!acyclic(categories.map(row=>({id:row.slug,parent:row.parent})))) {setError(t('Choose a replacement outside this category’s children.')); return;}
    const menus = {...website.menus};
    for (const slot of menuSlots) {
      const rows = menus[slot];
      if (rows&&replacement) menus[slot]=rows.map(row=>row.target.value===categoryPrefix+item.slug
        ? {...row,target:{...row.target,value:categoryPrefix+replacement}} : row);
    }
    const categoryDeletions = Object.fromEntries(Object.entries(website.categoryDeletions||{}).map(([old,target])=>
      [old,target===item.slug?replacement:target]));
    const sections = {...website.sections};
    delete sections[homepageCategorySection(item.slug)];
    change({...website,categories,menus,sections,categoryDeletions:{...categoryDeletions,[item.slug]:replacement}});
  }
  return <section className="panel website-admin-panel">
    <h2>{t('Categories')}</h2>
    <div className="button-row">
      <Field label={t('New category URL slug')}><input value={slug} maxLength={60} onChange={event => setSlug(event.target.value)}/></Field>
      <button type="button" className="btn secondary small" disabled={items.length>=500} onClick={() => {
        const id = slug.trim().toLowerCase();
        if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id)||items.some(item=>item.slug===id)) {
          setError(t('Enter a unique URL slug with lowercase letters, numbers and hyphens.'));
          return;
        }
        const categoryDeletions={...website.categoryDeletions};
        delete categoryDeletions[id];
        change({...website,categoryDeletions,categories:[...items,{slug:id,name:id.replaceAll('-',' '),label:{},image:null,parent:null,visible:true}]});
        setSlug('');setError('');
      }}>{t('Add category')}</button>
    </div>
    {error && <p className="error" role="alert">{error}</p>}
    {items.map((item,index) => {
      const homeSection = homepageCategorySection(item.slug);
      const parents = items.filter(target=>target!==item && acyclic(items.map(row=>({
        id:row.slug,parent:row===item?target.slug:row.parent
      }))));
      return <details className="website-edit-row" key={item.slug}>
        <summary>{item.label.en||item.label.es||t(item.name)} {!item.visible && <> · {t('Hidden')}</>}</summary>
        <Bilingual label={t('Category name')} value={item.label} fallback={item.name} maxLength={80} onChange={label => update(item.slug,{label})}/>
        <Artwork label={t('Category picture')} value={item.image} onBusy={onBusy} onChange={image => update(item.slug,{image:image||null})}/>
        <div className="field-pair">
          <Field label={t('Parent category')}><select value={item.parent||''} onChange={event => update(item.slug,{parent:event.target.value||null})}>
            <option value="">{t('Top level')}</option>{parents.map(parent=><option key={parent.slug} value={parent.slug}>{parent.name}</option>)}
          </select></Field>
          <Field label={t('Reassign before deleting')}><select value={reassign[item.slug]||''} onChange={event =>
            setReassign({...reassign,[item.slug]:event.target.value})}>
            <option value="">{t('Choose category')}</option>{parents.map(parent=><option key={parent.slug} value={parent.slug}>{parent.name}</option>)}
          </select></Field>
        </div>
        <label className="checkbox"><input type="checkbox" checked={item.visible} onChange={event => update(item.slug,{visible:event.target.checked})}/>{t('Visible')}</label>
        <label className="checkbox">
          <input type="checkbox" checked={!website.sections[homeSection]?.hidden}
            onChange={event=>change({...website,sections:{...website.sections,
              [homeSection]:{...website.sections[homeSection],hidden:!event.target.checked}}})}/>
          {t('Show this category’s products on the homepage')}
        </label>
        <Ordering index={index} size={items.length} onMove={shift => setItems(moveItem(items,index,shift))} onDelete={() => remove(item)}/>
      </details>;
    })}
  </section>;
}

function TemplateEditor({website, change, onBusy, onPath}: {
  website: Website; change: (next: Website) => void; onBusy: (busy: boolean) => void; onPath: (path: string) => void;
}) {
  const [page, setPage] = useState('Home');
  const [sectionId, setSectionId] = useState('');
  const [elementId, setElementId] = useState('');
  const sections = templateSections.filter(section=>section.page===page);
  const section = sections.find(section=>section.id===sectionId)||sections[0];
  const pageStates = section.id==='App-template';
  const element = section.elements.find(element=>element.id===elementId)||(pageStates?section.elements[0]:undefined);
  const area = website.sections[section.id]||{};
  const value = element ? website.elements[element.id]||{} : undefined;
  return <section className="panel website-admin-panel">
    <h2>{t('Public templates')}</h2>
    <div className="website-selectors">
      <Field label={t('Page')}><select value={page} onChange={event => {
        const next = event.target.value;
        setPage(next);setSectionId('');setElementId('');
        const path = pages.find(([name])=>name===next)?.[1];
        if (path) onPath(path);
      }}>{pages.map(([value])=><option key={value} value={value}>{t(value)}</option>)}</select></Field>
      <Field label={t('Section')}><select value={section.id} onChange={event => {setSectionId(event.target.value);setElementId('');}}>
        {sections.map((item,index)=><option key={item.id} value={item.id}>{index+1}. {t(item.label)}</option>)}
      </select></Field>
      <Field label={t('Element')}><select value={element?.id||''} onChange={event => setElementId(event.target.value)}>
        {!pageStates&&<option value="">{t('Whole section')}</option>}{section.elements.map((item,index)=><option key={item.id} value={item.id}>{index+1}. {t(item.label)}</option>)}
      </select></Field>
    </div>
    {element&&value ? <>
      <label className="checkbox"><input type="checkbox" checked={!value.hidden} onChange={event =>
        change({...website,elements:{...website.elements,[element.id]:{...value,hidden:!event.target.checked}}})}/>{t('Visible')}</label>
      {element.fields.map(field => <Bilingual key={field.id} label={t(field.id==='text'?'Text':field.id)}
        value={value.text?.[field.id]||{}} fallback={field.source} maxLength={10000} multiline={field.source.length>80}
        onChange={copy=>change({...website,elements:{...website.elements,[element.id]:{...value,text:{...value.text,[field.id]:copy}}}})}/>)}
      {element.href!==undefined && <Field label={t('Link target')}><input type="text" value={value.href||''}
        placeholder={element.href} maxLength={1000} aria-invalid={Boolean(value.href&&!safeHref(value.href))}
        onChange={event=>change({...website,elements:{...website.elements,[element.id]:{...value,href:event.target.value||undefined}}})}/></Field>}
      {element.image!==undefined && <Artwork label={t('Picture or banner')} value={value.image} fallback={element.image}
        onBusy={onBusy} onChange={image=>change({...website,elements:{...website.elements,[element.id]:{...value,image}}})}/>}
      <Palette value={value.theme||{}} inherited={{...website.theme,...area.theme}}
        onChange={theme=>change({...website,elements:{...website.elements,[element.id]:{...value,theme}}})}/>
    </> : <>
      <label className="checkbox"><input type="checkbox" checked={!area.hidden} onChange={event =>
        change({...website,sections:{...website.sections,[section.id]:{...area,hidden:!event.target.checked}}})}/>{t('Visible')}</label>
      <Artwork label={t('Section background')} value={area.background} onBusy={onBusy}
        onChange={background=>change({...website,sections:{...website.sections,[section.id]:{...area,background}}})}/>
      <Palette value={area.theme||{}} inherited={website.theme}
        onChange={theme=>change({...website,sections:{...website.sections,[section.id]:{...area,theme}}})}/>
    </>}
  </section>;
}

export function WebsiteAdmin({productPath, storePath}: {productPath?: string; storePath?: string}) {
  const [data,setData]=useState<WorkspaceData|null>(null);
  const [website,setWebsite]=useState<Website|null>(null);
  const [section,setSection]=useState('Branding and language');
  const [pending,setPending]=useState(false);
  const [uploads,setUploads]=useState(0);
  const [modified,setModified]=useState(false);
  const [message,setMessage]=useState('');
  const [error,setError]=useState('');
  const [preview,setPreview]=useState<{url: string; mobile: boolean; version: number}|null>(null);
  const [previewPath,setPreviewPath]=useState('/');
  async function load() {
    setError('');
    const data: WorkspaceData = await api('/admin/website');
    setData(data);setWebsite(normalizeWebsiteCategories(data.website));setModified(false);
  }
  useEffect(()=>{void load().catch(error=>setError(error.message));},[]);
  function change(next: Website) {setWebsite(next);setModified(true);setError('');setMessage('');}
  function onBusy(busy: boolean) {setUploads(current=>Math.max(0,current+(busy?1:-1)));}
  async function save() {
    if (!website||!data||!modified) return data?.version;
    if (website.shopPageSize!==undefined && !isShopPageSize(website.shopPageSize)) {
      throw new Error(t('Enter a whole number from {0} to {1} for items per page.',shopPageSizeMin,shopPageSizeMax));
    }
    const colors = [website.theme,...Object.values(website.sections).map(area=>area.theme),
      ...Object.values(website.elements).map(element=>element.theme)];
    if (colors.some(theme=>Object.values(theme||{}).some(value=>!hex.test(value)))) throw new Error(t('Enter a six-digit hex color.'));
    const result = await api('/admin/website/draft',{website,version:data.version},'PUT');
    setData({...data,website,version:result.version});
    setModified(false);
    setMessage(t('Website draft saved.'));
    return Number(result.version);
  }
  async function run(action: 'save'|'publish'|'desktop'|'mobile') {
    setPending(true);setError('');setMessage('');
    try {
      const version = await save();
      if (action==='save'||!version) return;
      if (action==='publish') {
        const result = await api('/admin/website/publish',{version});
        applyWebsite(result.website);
        setPreview(null);
        await load();
        setMessage(t('Website published.'));
      } else {
        if (!previewPath.startsWith('/')||!safeHref(previewPath)||/^\/(api|admin|vendor|gallery-media)(?:\/|\?|$)/.test(previewPath)) {
          throw new Error(t('Enter a public website path for preview.'));
        }
        const url = new URL(previewPath,location.origin);
        url.searchParams.set('_websitePreview','1');
        setPreview({url:url.pathname+url.search,mobile:action==='mobile',version});
      }
    } catch (error) {setError((error as Error).message);}
    finally {setPending(false);}
  }
  const disabled=pending||uploads>0;
  return <div className="website-admin">
    {error&&<p className="error" role="alert">{error}</p>}
    {message&&<p role="status">{message}</p>}
    {!data||!website ? <button type="button" className="btn secondary" onClick={()=>void load().catch(error=>setError(error.message))}>{t('Load website settings')}</button>
      : <>
        <div className="panel website-admin-panel">
          <div className="button-row">
            {['Branding and language','Templates','Navigation menus','Categories','Shop settings'].map(name=>
              <button type="button" key={name} className={section===name?'btn small':'btn secondary small'}
                onClick={()=>setSection(name)}>{t(name)}</button>)}
          </div>
          <p className="muted">{t('Published revision {0}',data.revision)}{modified && <> · {t('Unsaved changes')}</>}</p>
          <div className="button-row">
            <button type="button" className="btn secondary small" disabled={disabled||!modified} onClick={()=>void run('save')}>{t('Save website draft')}</button>
            <button type="button" className="btn small" disabled={disabled} onClick={()=>void run('publish')}>{t('Publish website')}</button>
          </div>
          <Field label={t('Public page to preview')}><input value={previewPath} maxLength={1000} onChange={event=>setPreviewPath(event.target.value)}/></Field>
          <div className="button-row">
            <button type="button" className="btn secondary small" disabled={disabled} onClick={()=>void run('desktop')}>{t('Desktop preview')}</button>
            <button type="button" className="btn secondary small" disabled={disabled} onClick={()=>void run('mobile')}>{t('Mobile preview')}</button>
            {preview&&<button type="button" className="text-link" onClick={()=>setPreview(null)}>{t('Close preview')}</button>}
          </div>
        </div>
        {preview&&<div className="website-preview" style={{width:preview.mobile?390:undefined}}>
          <iframe key={preview.url+':'+preview.version} src={preview.url} title={t(preview.mobile?'Mobile preview':'Desktop preview')}/>
        </div>}
        <fieldset className="website-forms" disabled={disabled}>
          {section==='Branding and language' && <section className="panel website-admin-panel">
            <h2>{t('Branding and language')}</h2>
            <Field label={t('Default storefront language')}><select value={website.primaryLanguage}
              onChange={event=>change({...website,primaryLanguage:event.target.value as Locale})}>
              <option value="en" lang="en">English</option><option value="es" lang="es">Español</option>
            </select></Field>
            <Artwork label={t('Logo')} value={website.branding.logo===defaultWebsite.branding.logo?undefined:website.branding.logo}
              fallback={defaultWebsite.branding.logo} onBusy={onBusy}
              onChange={logo=>change({...website,branding:{...website.branding,logo}})}/>
            <Artwork label={t('Favicon')} value={website.branding.favicon===defaultWebsite.branding.favicon?undefined:website.branding.favicon}
              fallback={defaultWebsite.branding.favicon} onBusy={onBusy}
              onChange={favicon=>change({...website,branding:{...website.branding,favicon}})}/>
            <Palette value={website.theme} onChange={theme=>change({...website,theme})}/>
          </section>}
          {section==='Templates' && <TemplateEditor website={website} change={change} onBusy={onBusy} onPath={path=>
            setPreviewPath(path==='/product/'?productPath||path:path==='/store/'?storePath||path:path)}/>}
          {section==='Navigation menus' && <Menus website={website} change={change}/>}
          {section==='Categories' && <Categories website={website} change={change} usage={data.usage} onBusy={onBusy}/>}
          {section==='Shop settings' && <section className="panel website-admin-panel">
            <h2>{t('Shop settings')}</h2>
            <Field label={t('Items per page')}><input type="number" required min={shopPageSizeMin} max={shopPageSizeMax} step={1}
              value={Number.isNaN(website.shopPageSize)?'':website.shopPageSize??shopPageSizeMin}
              onChange={event=>change({...website,shopPageSize:event.target.valueAsNumber})}/></Field>
            <p className="muted">{t('Choose {0} to {1} items per Shop page.',shopPageSizeMin,shopPageSizeMax)}</p>
          </section>}
        </fieldset>
      </>}
  </div>;
}
