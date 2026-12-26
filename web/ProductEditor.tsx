import {useEffect,useState,type FormEvent} from 'react';
import {CheckCircle2,Plus,Save,X} from 'lucide-react';
import {type GalleryMedia} from '../shared/website-model';
import {api,money} from './api';
import {useShop,Field,ErrorBox} from './App';
import {rentalUnit,t} from './i18n';
import {ListingMediaEditor} from './ListingMediaEditor';
import {useProductDraft} from './useProductDraft';
import {categoryTitle} from './website-view';

type ListingCategory = Parameters<typeof categoryTitle>[0] & {slug:string};
type InventoryAccess = {
  categories:ListingCategory[];
  currency:string;
  csrf:string;
  request:(path:string,body?:unknown,method?:string)=>Promise<any>;
};

export function ProductEditor({product,onClose,onSaved,inventory}:{
  product:any;onClose:()=>void;onSaved:()=>Promise<void>;inventory?:InventoryAccess;
}) {
  const shop = useShop();
  const key = inventory ? '' : `sw_draft_${shop.user.id}_${product.id || 'new'}`;
  const categories = inventory?.categories ?? shop.categories;
  const currency = inventory?.currency ?? shop.currency;
  const request = inventory?.request ?? api;
  const [draft, setDraft] = useState<any>(() => (key && JSON.parse(localStorage.getItem(key) || 'null')) || {
    name: product.name || '', description: product.description || '', category: product.category || categories[0]?.slug || 'home',
    currency: product.currency || currency, image: product.image || '', images: product.images, media: product.media,
    itemType: product.itemType || 'physical', status: inventory ? 'pending_review' : product.status || 'draft', version: product.version,
    data: product.data || {}, variants: product.variants?.map((variant:any)=>({...variant,labelEs:product.data?.translations?.es?.variantLabels?.[variant.sku]||''})) || [{sku: '', label: 'Default', price: '', stock: ''}]
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [galleryBusy, setGalleryBusy] = useState(false);
  const [estimate, setEstimate] = useState<any>(null);
  const sync = useProductDraft(product.id || 'new', draft, setDraft, !inventory);
  const type = draft.itemType || product.itemType || 'physical';
  const media: GalleryMedia[] = draft.media ?? (draft.images ?? (draft.image ? [draft.image] : [])).map((path: string, position: number) => ({
    id: path, storageKey: path, mediaType: 'image', position, isCover: position === 0, altText: {}, caption: {}
  }));
  const images = media.filter(item => item.mediaType === 'image').map(item => item.storageKey);
  const firstPrice = draft.variants[0]?.price;
  const rental = draft.data.rental || {unit: 'day', minDuration: 1, maxDuration: 30};
  const spanishCopy = draft.data.translations?.es || {};

  useEffect(() => {
    if (inventory || !/^\d+(\.\d{1,4})?$/.test(firstPrice || '')) {setEstimate(null); return;}
    const timer = setTimeout(() => api('/vendor/commission-preview', {
      category: draft.category, currency: draft.currency, price: firstPrice
    }).then(setEstimate).catch(() => setEstimate(null)), 300);
    return () => clearTimeout(timer);
  }, [draft.category, draft.currency, firstPrice, inventory]);
  useEffect(() => {if (key) localStorage.setItem(key, JSON.stringify(draft));}, [draft, key]);

  function update(field: string, value: unknown) {
    setDraft((current: any) => ({...current, [field]: value}));
  }
  function updateVariant(index: number, values: Record<string, unknown>) {
    setDraft((current: any) => ({
      ...current,
      variants: current.variants.map((variant: any, i: number) => i === index ? {...variant, ...values} : variant)
    }));
  }
  function removeVariant(index: number) {
    const variantId = draft.variants[index].id;
    setDraft({...draft, variants: draft.variants.filter((_: unknown, i: number) => i !== index),
      removeVariantIds: [...(draft.removeVariantIds || []), ...(variantId ? [variantId] : [])]});
  }
  async function uploadDigital(index: number, file: File) {
    setBusy(true);
    setError('');
    const form = new FormData();
    form.set('file', file);
    try {
      const asset = await request(inventory ? '/inventory/digital-assets' : '/vendor/digital-assets', form);
      updateVariant(index, {digitalAssetId: asset.id, digitalFilename: asset.filename});
    } catch (error) {setError((error as Error).message);}
    finally {setBusy(false);}
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (galleryBusy) return;
    setBusy(true);
    setError('');
    try {
      const variants = draft.variants.map((variant: any) => ({
        ...variant, stock:type==='digital' ? variant.stock || 0 : variant.stock,
        regularPrice: variant.regularPrice || undefined, image: variant.image || undefined
      }));
      const data = {...draft.data, ...(type === 'rental' ? {rental} : {})};
      if (!inventory || draft.data.translations?.es) {
        const variantLabels = Object.fromEntries(variants.flatMap((variant:any) => {
          const label = (variant.labelEs ?? spanishCopy.variantLabels?.[variant.sku])?.trim();
          return label ? [[variant.sku.trim(), label]] : [];
        }));
        data.translations = {...data.translations, es:{...spanishCopy, variantLabels}};
      }
      const payload = {...draft, ...(product.legacyItemId ? {legacyItemId:product.legacyItemId} : {}),
        media, images:undefined, image:undefined, itemType:type, data, variants};
      const path = inventory ? '/inventory/listings' : '/vendor/products';
      await request(`${path}${product.id ? `/${product.id}` : ''}`, payload, product.id ? 'PUT' : 'POST');
      if (key) {
        await sync.clear();
        localStorage.removeItem(key);
      }
      await onSaved();
      if (!inventory) shop.notify(t("Listing saved"));
    } catch (error) {setError((error as Error).message);}
    finally {setBusy(false);}
  }

  return <div className={inventory ? "modal-backdrop inventory-editor-backdrop" : "modal-backdrop"}
    onClick={e => {if (e.target === e.currentTarget && !busy && !galleryBusy) onClose();}}>
    <section className={inventory ? "modal product-editor inventory-editor" : "modal product-editor"}
      role="dialog" aria-modal="true" aria-labelledby="product-editor-title">
      <div className="modal-heading"><h2 id="product-editor-title">{product.id ? t("Edit listing") : t("Add a listing")}</h2>
        <button aria-label={t("Close listing editor")} onClick={onClose} disabled={busy || galleryBusy}><X/></button></div>
      {!inventory && <div className="draft-note"><CheckCircle2 size={14}/> {sync.message}</div>}
      <form onSubmit={submit} className="listing-form">
        {error&&<div className="listing-form-feedback" role="presentation"><ErrorBox error={error}/></div>}
        <div className="listing-form-body">
          <fieldset className="listing-fields" disabled={busy}>
        <div className="editor-grid">
          <div>
            <label className="field"><span>{t("Listing type")}</span><select value={type} onChange={e => update('itemType', e.target.value)}>
              <option value="physical">{t("Physical item")}</option><option value="service">{t("Service")}</option><option value="digital">{t("Digital download")}</option><option value="rental">{t("Rental")}</option>
            </select></label>
            <Field label={t("Listing name")} value={draft.name} onChange={(e: any) => update('name', e.target.value)} required minLength={2} maxLength={180}/>
            <label className="field"><span>{t("Description")}</span><textarea value={draft.description} onChange={e => update('description', e.target.value)} rows={5} required/></label>
            {!inventory&&<>
              <Field label={t('Spanish name')} lang="es" maxLength={180} value={spanishCopy.name || ''} onChange={(e:any) => update('data', {...draft.data, translations: {es: {...spanishCopy, name: e.target.value}}})}/>
              <label className="field"><span>{t('Spanish description')}</span><textarea lang="es" rows={3} maxLength={10000} value={spanishCopy.description || ''}
                onChange={e => update('data', {...draft.data, translations: {es: {...spanishCopy, description: e.target.value}}})}/></label>
            </>}
            {type === 'service' && <p className="small muted">{t("Describe what is included and how you will contact buyers to arrange the service.")}</p>}
            {type === 'rental' && <div className="rental-choices">
              <label className="field"><span>{t("Charge per")}</span><select value={rental.unit} onChange={e =>
                update('data', {...draft.data, rental: {...rental, unit: e.target.value}})}>
                <option value="hour">{t("Hour")}</option><option value="day">{t("Day")}</option><option value="week">{t("Week")}</option>
              </select></label>
              <div className="field-pair">
                <Field label={t("Minimum duration ({0})",rentalUnit(rental.unit,2))} type="number" min={1} max={{hour:8760,day:365,week:52}[rental.unit as 'hour'|'day'|'week']} step={1}
                  value={rental.minDuration || ''} required onChange={(e:any) => update('data', {...draft.data, rental: {...rental, minDuration: Number(e.target.value)}})}/>
                <Field label={t("Maximum duration ({0})",rentalUnit(rental.unit,2))} type="number" min={rental.minDuration || 1} max={{hour:8760,day:365,week:52}[rental.unit as 'hour'|'day'|'week']} step={1}
                  value={rental.maxDuration || ''} required onChange={(e:any) => update('data', {...draft.data, rental: {...rental, maxDuration: Number(e.target.value)}})}/>
              </div>
            </div>}
            <div className="field-pair">
              <label className="field"><span>{t("Category")}</span><select value={draft.category} onChange={e => update('category', e.target.value)}>{categories.map((c: ListingCategory) => <option key={c.slug} value={c.slug}>{categoryTitle(c)}</option>)}</select></label>
              <Field label={t("Currency")} pattern="[A-Z]{3}" value={draft.currency} onChange={(e: any) => update('currency', e.target.value)} required/>
            </div>
            {(type === 'service' || type === 'physical') && <Field label={type === 'service' ? t("Scheduling timeframe") : t("Processing time")} value={draft.data.processingTime || ''} onChange={(e: any) => update('data', {...draft.data, processingTime: e.target.value})}/>}
            {type === 'physical' && <Field label={t("Weight")} value={draft.data.weight || ''} onChange={(e: any) => update('data', {...draft.data, weight: e.target.value})}/>}
            <label className="field"><span>{type === 'physical' ? t("Return policy") : t("Refund policy")}</span><textarea value={draft.data.returnPolicy || ''} onChange={e => update('data', {...draft.data, returnPolicy: e.target.value})}/></label>
          </div>
          <div>
            <ListingMediaEditor items={media} uploadPath={inventory ? '/inventory/listing-media' : undefined} csrfToken={inventory?.csrf}
              showTranslations={!inventory} onBusy={setGalleryBusy} onChange={(next, replaced) => setDraft((current: any) => ({
              ...current, media: next,
              variants: replaced ? current.variants.map((variant: any) => variant.image === replaced.from ? {...variant, image: replaced.to} : variant) : current.variants
            }))}/>
            {inventory ? <p className="test-note">{t("Listings are reviewed before they appear in the marketplace.")}</p> : <label className="field"><span>{t("Publication")}</span><select value={draft.status} onChange={e => update('status', e.target.value)}>
              <option value="draft">{t("Draft")}</option><option value="pending_review">{t("Pending review")}</option><option value="published">{t("Publish / submit for review")}</option><option value="archived">{t("Archive")}</option>
            </select></label>}
          </div>
        </div>
        <h3>{t("Variants")}</h3>
        {type!=='digital'&&<p className="small muted">{t('Enter the available quantity for each option. A quantity of 0 prevents new cart additions.')}</p>}
        {draft.variants.map((variant: any, index: number) => <div className="listing-variant" key={variant.id || index}>
          <div className="variant-row">
            {[['label', 'Variant name'], ['sku', 'SKU'], ['price', type === 'rental' ? t('Price per {0}',rentalUnit(rental.unit)) : 'Selling price'], ['regularPrice', 'Regular price'],
              ...(type === 'digital' ? [] : [['stock', type === 'service' ? 'Available bookings' : type === 'rental' ? 'Rental units' : 'Stock']])].map(([field, label]) =>
              <Field key={field} label={t(label)} type={field === 'stock' ? 'number' : 'text'} min={field === 'stock' ? 0 : undefined}
                inputMode={field === 'price' || field === 'regularPrice' ? 'decimal' : undefined}
                required={field !== 'regularPrice'} value={variant[field] ?? ''} onChange={(e: any) => updateVariant(index, {
                  [field]: field==='stock' && e.target.value!=='' ? Number(e.target.value) : e.target.value
                })}/>)}
          </div>
          <div className="field-pair">
            <label className="field"><span>{t("Variant photo")}</span><select value={variant.image || ''} onChange={e => updateVariant(index, {image: e.target.value})}>
              <option value="">{t("Use cover photo")}</option>
              {variant.image && !images.includes(variant.image) && <option value={variant.image}>{t("Current variant photo")}</option>}
              {images.map((src, i) => <option key={src} value={src}>{t("Photo")} {i + 1}</option>)}
            </select></label>
            {type === 'digital' && <label className="field"><span>{t("Download file for")} {variant.label || t("variant {0}",index + 1)}</span>
              <input type="file" accept=".pdf,.zip" onChange={e => {const file = e.target.files?.[0]; if (file) void uploadDigital(index, file); e.target.value = '';}}/>
              <small>{variant.digitalFilename || t("PDF or ZIP, up to 20 MB")}</small>
            </label>}
          </div>

          {!inventory&&<Field label={t('Spanish option name')} lang="es" maxLength={120} value={variant.labelEs ?? spanishCopy.variantLabels?.[variant.sku] ?? ''}
            onChange={(e:any) => updateVariant(index, {labelEs:e.target.value})}/>}
          {draft.variants.length > 1 && <button type="button" className="text-link" onClick={() => removeVariant(index)}>{t("Remove variant")}</button>}
        </div>)}
        <button type="button" className="text-link" disabled={draft.variants.length >= 100} onClick={() => update('variants', [...draft.variants, {
          sku: '', label: '', price: firstPrice || '', stock: ''
        }])}><Plus size={15}/> {t("Add variant")}</button>
        {estimate && <p className="test-note">{t("Estimated earnings for the first variant before processing fees:")} {money(estimate.earnings, estimate.currency)}.</p>}
          </fieldset>
        </div>
        <div className="modal-footer"><button type="button" className="btn secondary" disabled={busy || galleryBusy} onClick={onClose}>{t("Close")}</button>
          <button type="submit" className="btn" disabled={busy || galleryBusy}><Save size={16}/>{busy ? t("Working…") : t(inventory ? "Submit for review" : "Save listing")}</button></div>
      </form>
    </section>
  </div>;
}
