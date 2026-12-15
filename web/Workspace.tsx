import {rentalUnit, statusLabel, t} from './i18n';
import {HostPaymentSettings,VendorPaymentSettings} from './PaymentSettings';
import {useState,useEffect,type FormEvent} from 'react';
import {Store,Package,LayoutDashboard,ShoppingBag,Wallet,Settings,Plus,ArrowUpRight,ArrowRight,CheckCircle2,Download,Upload,Save,X,ShieldCheck,Users,Activity,Palette,ChevronRight,Copy,RefreshCw} from 'lucide-react';
import {api,money} from './api';
import {useProductDraft} from './useProductDraft';
import {ShippingZones,FinanceRecovery,DomainControls,ItemFulfillment} from './Recovery';
import {useShop,Link,Field,ErrorBox,Empty} from './App';
export function Workspace({kind}:{kind:string}){
 const shop=useShop(),[data,setData]=useState<any>(null),[error,setError]=useState(''),[tab,setTab]=useState('Overview'),[editing,setEditing]=useState<any>(null),[importing,setImporting]=useState(false);
 const admin=kind==='admin';async function reload(){setData(await api(`/${kind}/dashboard`));}useEffect(()=>{setData(null);setTab('Overview');reload().catch(e=>setError(e.message));},[kind,shop.user?.id]);
 async function action(path:string,body:any,method='POST'){setError('');try{const r=await api(path,body,method);await reload();shop.notify(t("Changes saved"));return r;}catch(e:any){setError(e.message);throw e;}}
 if(!shop.user)return <div className="container page"><Empty title={admin?t("Your host workspace."):t("Your store, all together.")}><p>{t("Sign in with your")} {admin?t("host"):t("seller")} {t("account to continue.")}</p><Link className="btn" to="/account">{t("Sign in")} <ArrowRight size={16}/></Link></Empty></div>;
 if(!data)return <div className="container page"><ErrorBox error={error}/>{error&&<Link className="btn" to={admin?'/account':'/sell'}>{admin?t("Switch account"):t("Start your store application")}</Link>}</div>;
 const tabs=admin?[['Overview',LayoutDashboard],['Vendors',Users],['Products',Package],['Orders',ShoppingBag],['Returns',RefreshCw],['Payments',Wallet],['Settings',Settings],['Activity',Activity]]:[['Overview',LayoutDashboard],['Products',Package],['Orders',ShoppingBag],['Returns',RefreshCw],['Store design',Palette],['Finances',Wallet],...(['owner','manager','finance'].includes(data.vendor.memberRole)?[['Payments',Wallet]]:[]),['Setup',Settings]];
 const paid=data.orders.filter((o:any)=>o.paymentState==='paid'),currency=shop.currency;
 const gross=paid.filter((o:any)=>o.currency===currency).reduce((n:number,o:any)=>n+Number(o.snapshot.total),0);
 const fee=data.ledger.filter((l:any)=>l.currency===currency&&l.account==='host_commission').reduce((n:number,l:any)=>n-Number(l.amount),0);
 const vendorAmount=data.ledger.filter((l:any)=>l.currency===currency&&['vendor_pending','vendor_available'].includes(l.account)).reduce((n:number,l:any)=>n-Number(l.amount),0);
 return <div className="workspace container"><aside className="workspace-sidebar"><div className="workspace-brand"><div>{admin?<ShieldCheck/>:<Store/>}</div><strong>{admin?t("Lacuponera Digital host"):data.vendor.name}</strong><small>{admin?t("Marketplace management"):`/store/${data.vendor.slug}`}</small></div><nav>{tabs.map(([name,Icon]:any)=><button key={name} className={tab===name?'active':''} onClick={()=>{setTab(name);setError('');}}><Icon size={18}/>{t(admin&&name==='Products'?'Items':name)}{name==='Products'&&<span>{data.products.length}</span>}</button>)}</nav><div className="sidebar-bottom"><LeafMark/><p>{t("Good stores are")}<br/>{t("built one day at a time.")}</p><Link to={admin?'/':`/store/${data.vendor.slug}`}>{t("Visit")} {admin?t("marketplace"):t("your store")} <ArrowUpRight size={15}/></Link></div></aside><div className="workspace-main"><div className="workspace-heading"><div><span className="eyebrow muted">{admin?t("THE BIGGER PICTURE"):t("YOUR INDEPENDENT BUSINESS")}</span><h1>{tab==='Overview'?(admin?t("A marketplace worth growing."):t("Hello, {0}.",shop.user.name.split(' ')[0])):t(admin&&tab==='Products'?'Items':tab)}</h1><p className="muted">{tab==='Overview'?t("A little clarity for your next big move."):admin?t("Look after your stores, your customers, and the details."):t("Everything you need to keep your store moving.")}</p></div>{!admin&&tab==='Products'&&<button className="btn" onClick={()=>setEditing({})}><Plus size={16}/> {t("Add product")}</button>}</div><ErrorBox error={error}/>{shop.demo&&<div className="workspace-demo"><span className="status">{t("Development")}</span> {t("Sample catalog and simulated transactions are labeled. Currency:")} {currency} {t("· Dates shown in your browser timezone.")}</div>}
 {tab==='Overview'&&<><div className="metric-grid"><Metric label={t("Paid order value")} value={money(gross,currency)} note={`${paid.length} paid ${admin?'customer orders':'store orders'} · includes shipping & tax`}/><Metric label={admin?t("Host commission"):t("Your net earnings")} value={money(admin?fee:vendorAmount,currency)} note={admin?'Commission revenue, before provider costs':'Before provider fees when not yet reported'}/><Metric label={admin?t("Independent stores"):t("Products in your collection")} value={admin?String(data.vendors.length):String(data.products.length)} note={admin?`${data.vendors.filter((v:any)=>v.status==='pending_review').length} awaiting review`:`${data.products.filter((p:any)=>p.status==='published').length} published`}/></div>{!admin&&<SetupChecklist data={data}/>}<section className="panel"><div className="section-head"><h2>{t("Your latest orders")}</h2><button className="text-link" onClick={()=>setTab('Orders')}>{t("See all orders")} <ArrowRight size={15}/></button></div>{data.orders.length?<OrderTable orders={data.orders.slice(0,5)} admin={admin} action={action}/>:<div className="dashboard-empty"><ShoppingBag size={32}/><h3>{t("Your next chapter starts with an order.")}</h3><p>{t("Paid orders will appear here, with every store’s progress kept separate.")}</p></div>}</section><div className="dashboard-bottom"><div className="panel green-panel"><span className="eyebrow">{t("MAKE IT YOURS")}</span><h2>{admin?t("Great stores start with good support."):t("A storefront that tells your story.")}</h2><p>{admin?t("Review new applications and help independent businesses find their place."):t("Bring your colors, your point of view, and your best work together.")}</p><button className="btn cream" onClick={()=>setTab(admin?'Vendors':'Store design')}>{admin?t("Review your stores"):t("Shape your storefront")}<ArrowRight size={15}/></button></div><div className="panel"><h3>{t("Worth keeping an eye on")}</h3><p><CheckCircle2 size={16}/> {t("Inventory is reserved before payment.")}</p><p><CheckCircle2 size={16}/> {t("Order totals are calculated on the server.")}</p><p><CheckCircle2 size={16}/> {t("Paid and pending orders stay separate.")}</p><p className="small muted">{t("Analytics count verified captures. Mock orders are test data and are labeled in the order list.")}</p></div></div></>}
 {tab==='Products'&&<CatalogItems items={data.products} admin={admin} canModerate={shop.user.role==='host_admin'}
   action={action} onEdit={setEditing} onImport={()=>setImporting(true)}/>}
 {tab==='Orders'&&<div className="panel"><OrderTable orders={data.orders} admin={admin} action={action}/></div>}
 {tab==='Returns'&&<div className="panel"><h2>{t("Give every return a clear next step.")}</h2>{data.returns.length?data.returns.map((r:any)=><div className="return-row" key={r.id}><div><strong>{r.reason}</strong><p>{admin?r.vendorName:t("Quantity {0}",r.quantity)} · {r.state.replaceAll('_',' ')}</p></div>{admin?r.state==='received'&&<button className="btn secondary small" onClick={()=>action(`/admin/returns/${r.id}/refund`,{}).catch(()=>{})}>{t("Process refund")}</button>:<div className="button-row">{r.state==='requested'&&<><button className="btn secondary small" onClick={()=>action(`/vendor/returns/${r.id}`,{state:'approved'}).catch(()=>{})}>{t("Approve")}</button><button className="text-link" onClick={()=>action(`/vendor/returns/${r.id}`,{state:'rejected'}).catch(()=>{})}>{t("Reject")}</button></>}{r.state==='approved'&&<><button className="btn secondary small" onClick={()=>action(`/vendor/returns/${r.id}`,{state:'received',disposition:'restock'}).catch(()=>{})}>{t("Receive & restock")}</button><button className="text-link" onClick={()=>action(`/vendor/returns/${r.id}`,{state:'received',disposition:'quarantine'}).catch(()=>{})}>{t("Receive & quarantine")}</button></>}</div>}</div>):<p className="muted">{t("No return requests. If one comes in, you’ll see its complete progress here.")}</p>}</div>}
 {tab==='Store design'&&<ThemeEditor data={data} action={action}/>}
 {tab==='Finances'&&<><div className="metric-grid"><Metric label={t("Paid order value")} value={money(gross,currency)} note="Includes delivery and tax"/><Metric label={t("Host commission")} value={money(fee,currency)} note="Historical line-level snapshots"/><Metric label={t("Vendor earnings")} value={money(vendorAmount,currency)} note="Before processing costs when unknown"/></div><div className="panel"><div className="section-head"><h2>{t("Your balance, explained.")}</h2><a className="text-link" href="/api/vendor/statement.csv"><Download size={16}/>{t("Download statement")}</a></div><table><thead><tr><th>{t("Ledger account")}</th><th>{t("Currency")}</th><th>{t("Signed balance")}</th></tr></thead><tbody>{data.ledger.map((l:any)=><tr key={`${l.account}-${l.currency}`}><td>{l.account.replaceAll('_',' ')}</td><td>{l.currency}</td><td>{money(l.amount,l.currency)}</td></tr>)}</tbody></table><p className="small muted">{t("Credits to seller liabilities appear negative in the balanced ledger. Customer captures, seller transfers, and bank payouts are separate records. Unknown processing fees are not shown as zero.")}</p></div><div className="panel"><h2>{t("Bank payouts")}</h2>{data.payouts.length?data.payouts.map((p:any)=><p key={p.externalId}>{money(p.amount,p.currency)} · {p.state} · {p.externalId}</p>):<p className="muted">{t("No provider-reported bank payouts. Test captures do not create a bank payout.")}</p>}</div></>}
 {tab==='Setup'&&<VendorSetup data={data} action={action}/>}
 {tab==='Vendors'&&<><Invite action={action}/><div className="panel table-wrap"><table><thead><tr><th>{t("Store")}</th><th>{t("Country")}</th><th>{t("Approval")}</th><th>{t("Payment ready")}</th><th>{t("Review")}</th></tr></thead><tbody>{data.vendors.map((v:any)=><tr key={v.id}><td><strong>{v.name}</strong><small className="block">/store/{v.slug}</small></td><td>{v.country||'—'}</td><td><span className={`status ${v.status}`}>{v.status.replaceAll('_',' ')}</span></td><td>{v.paymentEligible?t("Eligible"):t("Setup needed")}</td><td><select aria-label={t("Review {0}",v.name)} value="" onChange={e=>{const status=e.target.value;if(!status)return;const feedback=status==='approved'?'Approved':prompt('Reason or requested changes');if(feedback)action(`/admin/vendors/${v.id}/review`,{status,feedback,trusted:!!v.trusted}).catch(()=>{});}}><option value="">{t("Choose action")}</option><option value="approved">{t("Approve")}</option><option value="changes_requested">{t("Request changes")}</option><option value="rejected">{t("Reject")}</option><option value="suspended">{t("Suspend sales")}</option></select></td></tr>)}</tbody></table></div></>}
 {tab==='Payments'&&(admin?<><HostPaymentSettings action={action}/><FinanceRecovery action={action}/><div className="panel"><h2>{t("Background processing")}</h2>{data.jobs.map((j:any)=><p key={j.type+'-'+j.state}>{j.type}: {j.count} {j.state}</p>)}{!data.jobs.length&&<p className="muted">{t("No queued messages.")}</p>}</div></>:<VendorPaymentSettings action={action}/>)}
 {tab==='Settings'&&<><DomainControls domains={data.domains} action={action}/><AdminSettings data={data} action={action}/></>}
 {tab==='Activity'&&<div className="panel"><h2>{t("Every important change, recorded.")}</h2>{data.audit.map((a:any,i:number)=><div className="activity-row" key={i}><span><Activity size={15}/>{a.action}</span><small>{a.resourceId}</small><time>{new Date(a.createdAt).toLocaleString()}</time></div>)}{!data.audit.length&&<p className="muted">{t("The activity history is ready for your first change.")}</p>}</div>}
 </div>{editing&&<ProductEditor product={editing} onClose={()=>setEditing(null)} onSaved={async()=>{setEditing(null);await reload();}}/>}{importing&&<ImportPanel onClose={()=>setImporting(false)} onSaved={reload}/>}</div>;
}
type CatalogItem = {
  id: string; name: string; image?: string; vendorName?: string; status: string; currency: string;
  variants: {sku: string; available: number; price: string}[];
};

type CatalogItemsProps = {
  items: CatalogItem[]; admin: boolean; canModerate: boolean;
  action: (path: string, body: unknown) => Promise<unknown>;
  onEdit: (item: CatalogItem) => void; onImport: () => void;
};

function CatalogItems({items, admin, canModerate, action, onEdit, onImport}: CatalogItemsProps) {
  const [status, setStatus] = useState('all');
  const visible = status === 'all' ? items : items.filter(item => item.status === status);
  return <>
    <div className="toolbar">
      <span>{visible.length} {t(admin ? 'items' : 'products')}</span>
      {admin ? <label className="catalog-filter">
        <span>{t('Status')}</span>
        <select value={status} onChange={event => setStatus(event.target.value)}>
          <option value="all">{t('All item statuses')}</option>
          {['published','pending_review','draft','archived'].map(value =>
            <option key={value} value={value}>{statusLabel(value)}</option>)}
        </select>
      </label> : <button type="button" className="btn secondary small" onClick={onImport}><Upload size={15}/>{t('Import CSV')}</button>}
    </div>
    <div className="panel table-wrap">
      <table>
        <thead><tr><th>{t('Product')}</th><th>{t('Status')}</th><th>{t('Inventory')}</th><th>{t('Price')}</th><th>{t('Actions')}</th></tr></thead>
        <tbody>{visible.map(item => <tr key={item.id}>
          <td>
            <div className="table-product">
              <img src={item.image || '/logo.svg'} alt=""/>
              <div><strong>{item.name}</strong><small>{admin ? item.vendorName : item.variants[0]?.sku}</small></div>
            </div>
          </td>
          <td><span className={`status ${item.status}`}>{statusLabel(item.status)}</span></td>
          <td>{item.variants.reduce((total, variant) => total + variant.available, 0)} {t('available')}</td>
          <td>{item.variants[0] ? money(item.variants[0].price, item.currency) : '—'}</td>
          <td><div className="button-row">{admin ? <>
            {item.status === 'published' && <Link className="text-link" to={`/product/${item.id}`}>{t('View listing')}</Link>}
            {canModerate && item.status === 'pending_review' && <>
              <button type="button" className="text-link" onClick={() => action(`/admin/products/${item.id}/review`, {
                status: 'published', reason: 'Approved by host'
              }).catch(() => {})}>{t('Approve')}</button>
              <button type="button" className="text-link" onClick={() => {
                const reason = prompt(t('What needs to change?'));
                if (reason) void action(`/admin/products/${item.id}/review`, {status: 'draft', reason}).catch(() => {});
              }}>{t('Request changes')}</button>
            </>}
          </> : <>
            <button type="button" className="text-link" onClick={() => onEdit(item)}>{t('Edit')}</button>
            <button type="button" aria-label={t('Duplicate {0}', item.name)} onClick={() => action(`/vendor/products/${item.id}/duplicate`, {}).catch(() => {})}><Copy size={15}/></button>
            <button type="button" className="text-link" onClick={() => action('/vendor/products/bulk', {
              ids: [item.id], action: 'archive'
            }).catch(() => {})}>{t('Archive')}</button>
          </>}</div></td>
        </tr>)}</tbody>
      </table>
      {!visible.length && <p className="dashboard-empty">{t(admin ? 'No items match this filter.' : 'Your collection starts with one good product.')}</p>}
    </div>
  </>;
}

function LeafMark(){return <span className="leaf-mark">✦</span>;}
function Metric({label,value,note}:{label:string;value:string;note:string}){return <div className="metric"><span>{t(label)}<ArrowUpRight size={15}/></span><strong>{value}</strong><small>{note}</small></div>;}
function SetupChecklist({data}:{data:any}){const steps=[['Store profile',!!data.vendor.slug],['Policy acceptance',data.vendor.status!=='draft'],['Host approval',data.vendor.status==='approved'],['Payment eligibility',!!data.vendor.paymentEligible],['First published product',data.products.some((p:any)=>p.status==='published')]];return <div className="panel setup-checklist"><div><h3>{t("Your store, ready for its next chapter.")}</h3><p>{steps.filter(([,yes])=>yes).length} {t("of")} {steps.length} {t("setup steps complete.")} {data.vendor.feedback}</p></div><div className="checklist-items">{steps.map(([label,yes])=><span key={String(label)} className={yes?'done':''}><CheckCircle2 size={16}/>{t(label)}</span>)}</div></div>;}
function OrderTable({orders,admin,action}:{orders:any[];admin:boolean;action:any}){const [editing,setEditing]=useState<string|null>(null);return <div className="table-wrap"><table><thead><tr><th>{t("Order")}</th><th>{t("Payment")}</th><th>{t("Fulfillment")}</th><th>{t("Total")}</th><th>{t("Next step")}</th></tr></thead><tbody>{orders.map((o:any)=><tr key={o.id}><td><strong>{(o.orderId||o.id).slice(0,8).toUpperCase()}</strong><small className="block">{new Date(o.createdAt).toLocaleDateString()} {o.provider==='mock'?t("· Test order"):''}</small></td><td><span className={`status ${o.paymentState}`}>{o.paymentState.replaceAll('_',' ')}</span></td><td>{statusLabel(o.fulfillmentState||o.state)}</td><td>{money(o.snapshot.total,o.currency)}</td><td>{!admin&&o.paymentState==='paid'&&<button className="text-link" onClick={()=>setEditing(editing===o.id?null:o.id)}>{t("Manage")} <ChevronRight size={14}/></button>}{editing===o.id&&<>{o.snapshot.method==='none'?<p>{o.address.name} · {o.address.email}</p>:<Fulfillment order={o} action={action} done={()=>setEditing(null)}/>}<ItemFulfillment order={o} action={action}/></>}</td></tr>)}</tbody></table>{!orders.length&&<p className="dashboard-empty">{t("No orders yet. Your next good day is ahead.")}</p>}</div>;}
function Fulfillment({order:o,action,done}:{order:any;action:any;done:()=>void}){const transitions:Record<string,string[]>={unfulfilled:['accepted'],accepted:['packed'],packed:['shipped','ready_pickup'],shipped:['delivered'],ready_pickup:['collected'],partially_shipped:[]},[state,setState]=useState(transitions[o.fulfillmentState]?.[0]||'');return <form className="fulfillment-form" onSubmit={async e=>{e.preventDefault();const f=Object.fromEntries(new FormData(e.currentTarget));try{await action(`/vendor/orders/${o.id}/fulfill`,{state,...f});done();}catch{/* The workspace action displays the error. */}}}><p>{o.address.name}<br/>{o.address.line1}<br/>{o.address.city} {o.address.postal}</p><select aria-label={t("Next fulfillment state")} value={state} onChange={e=>setState(e.target.value)}>{transitions[o.fulfillmentState]?.map(s=><option key={s} value={s}>{s.replaceAll('_',' ')}</option>)}</select>{state==='shipped'&&<><Field label={t("Carrier")} name="carrier" required/><Field label={t("Tracking reference")} name="tracking" required/></>}<button className="btn small" disabled={!state}>{t("Save progress")}</button></form>;}
function ProductEditor({product, onClose, onSaved}: {product: any; onClose: () => void; onSaved: () => Promise<void>}) {
  const shop = useShop();
  const key = `sw_draft_${shop.user.id}_${product.id || 'new'}`;
  const [draft, setDraft] = useState<any>(() => JSON.parse(localStorage.getItem(key) || 'null') || {
    name: product.name || '', description: product.description || '', category: product.category || shop.categories[0]?.slug || 'home',
    currency: product.currency || shop.currency, image: product.image || '', images: product.images,
    itemType: product.itemType || 'physical', status: product.status || 'draft', version: product.version,
    data: product.data || {}, variants: product.variants?.map((variant:any)=>({...variant,labelEs:product.data?.translations?.es?.variantLabels?.[variant.sku]||''})) || [{sku: '', label: 'Default', price: '', stock: 0}]
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [estimate, setEstimate] = useState<any>(null);
  const sync = useProductDraft(product.id || 'new', draft, setDraft);
  const type = draft.itemType || product.itemType || 'physical';
  const images: string[] = draft.images ?? (draft.image ? [draft.image] : []);
  const firstPrice = draft.variants[0]?.price;
  const rental = draft.data.rental || {unit: 'day', minDuration: 1, maxDuration: 30};
  const spanishCopy = draft.data.translations?.es || {};

  useEffect(() => {
    if (!/^\d+(\.\d{1,4})?$/.test(firstPrice || '')) {setEstimate(null); return;}
    const timer = setTimeout(() => api('/vendor/commission-preview', {
      category: draft.category, currency: draft.currency, price: firstPrice
    }).then(setEstimate).catch(() => setEstimate(null)), 300);
    return () => clearTimeout(timer);
  }, [draft.category, draft.currency, firstPrice]);
  useEffect(() => {localStorage.setItem(key, JSON.stringify(draft));}, [draft, key]);

  function update(field: string, value: unknown) {
    setDraft((current: any) => ({...current, [field]: value}));
  }
  function updateVariant(index: number, values: Record<string, unknown>) {
    setDraft((current: any) => ({
      ...current,
      variants: current.variants.map((variant: any, i: number) => i === index ? {...variant, ...values} : variant)
    }));
  }
  function updateGallery(paths: string[]) {
    setDraft((current: any) => ({...current, image: paths[0] || '', images: paths}));
  }
  function removeVariant(index: number) {
    const variantId = draft.variants[index].id;
    setDraft({...draft, variants: draft.variants.filter((_: unknown, i: number) => i !== index),
      removeVariantIds: [...(draft.removeVariantIds || []), ...(variantId ? [variantId] : [])]});
  }
  async function uploadImages(files: File[]) {
    if (!files.length || busy) return;
    if (images.length + files.length > 12) return setError(t("Add up to 12 listing photos."));
    setBusy(true);
    setError('');
    const paths = [...images];
    try {
      for (const file of files) {
        const form = new FormData();
        form.set('file', file);
        const result = await api('/vendor/media', form);
        paths.push(result.path);
      }
    } catch (error) {setError((error as Error).message);}
    finally {updateGallery(paths); setBusy(false);}
  }
  async function uploadDigital(index: number, file: File) {
    setBusy(true);
    setError('');
    const form = new FormData();
    form.set('file', file);
    try {
      const asset = await api('/vendor/digital-assets', form);
      updateVariant(index, {digitalAssetId: asset.id, digitalFilename: asset.filename});
    } catch (error) {setError((error as Error).message);}
    finally {setBusy(false);}
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const variants = draft.variants.map((variant: any) => ({
        ...variant, regularPrice: variant.regularPrice || undefined, image: variant.image || undefined
      }));
      const payload = {...draft, images, image: images[0] || '', itemType: type, data: {...draft.data, ...(type === 'rental' ? {rental} : {}), translations: {es: {...spanishCopy, variantLabels: Object.fromEntries(variants.flatMap((variant:any) => (variant.labelEs ?? spanishCopy.variantLabels?.[variant.sku])?.trim() ? [[variant.sku.trim(), (variant.labelEs ?? spanishCopy.variantLabels[variant.sku]).trim()]] : []))}}}, variants};
      await api(`/vendor/products${product.id ? `/${product.id}` : ''}`, payload, product.id ? 'PUT' : 'POST');
      await sync.clear();
      localStorage.removeItem(key);
      await onSaved();
      shop.notify(t("Listing saved"));
    } catch (error) {setError((error as Error).message);}
    finally {setBusy(false);}
  }

  return <div className="modal-backdrop" onClick={e => {if (e.target === e.currentTarget && !busy) onClose();}}>
    <section className="modal product-editor" role="dialog" aria-modal="true" aria-labelledby="product-editor-title">
      <div className="modal-heading"><h2 id="product-editor-title">{product.id ? t("Edit listing") : t("Add a listing")}</h2>
        <button aria-label={t("Close listing editor")} onClick={onClose} disabled={busy}><X/></button></div>
      <div className="draft-note"><CheckCircle2 size={14}/> {sync.message}</div>
      <ErrorBox error={error}/>
      <form onSubmit={submit}><fieldset className="listing-fields" disabled={busy}>
        <div className="editor-grid">
          <div>
            <label className="field"><span>{t("Listing type")}</span><select value={type} onChange={e => update('itemType', e.target.value)}>
              <option value="physical">{t("Physical item")}</option><option value="service">{t("Service")}</option><option value="digital">{t("Digital download")}</option><option value="rental">{t("Rental")}</option>
            </select></label>
            <Field label={t("Listing name")} value={draft.name} onChange={(e: any) => update('name', e.target.value)} required minLength={2} maxLength={180}/>
            <label className="field"><span>{t("Description")}</span><textarea value={draft.description} onChange={e => update('description', e.target.value)} rows={5} required/></label>
            <Field label={t('Spanish name')} lang="es" maxLength={180} value={spanishCopy.name || ''} onChange={(e:any) => update('data', {...draft.data, translations: {es: {...spanishCopy, name: e.target.value}}})}/>
            <label className="field"><span>{t('Spanish description')}</span><textarea lang="es" rows={3} maxLength={10000} value={spanishCopy.description || ''}
              onChange={e => update('data', {...draft.data, translations: {es: {...spanishCopy, description: e.target.value}}})}/></label>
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
              <label className="field"><span>{t("Category")}</span><select value={draft.category} onChange={e => update('category', e.target.value)}>{shop.categories.map((c: any) => <option key={c.slug} value={c.slug}>{t(c.name)}</option>)}</select></label>
              <Field label={t("Currency")} pattern="[A-Z]{3}" value={draft.currency} onChange={(e: any) => update('currency', e.target.value)} required/>
            </div>
            {(type === 'service' || type === 'physical') && <Field label={type === 'service' ? t("Scheduling timeframe") : t("Processing time")} value={draft.data.processingTime || ''} onChange={(e: any) => update('data', {...draft.data, processingTime: e.target.value})}/>}
            {type === 'physical' && <Field label={t("Weight")} value={draft.data.weight || ''} onChange={(e: any) => update('data', {...draft.data, weight: e.target.value})}/>}
            <label className="field"><span>{type === 'physical' ? t("Return policy") : t("Refund policy")}</span><textarea value={draft.data.returnPolicy || ''} onChange={e => update('data', {...draft.data, returnPolicy: e.target.value})}/></label>
          </div>
          <div>
            <h3>{t("Photos")}</h3>
            <label className="image-drop" onDragOver={e => e.preventDefault()} onDrop={e => {e.preventDefault(); void uploadImages(Array.from(e.dataTransfer.files));}}>
              <Upload size={26}/><strong>{t("Add listing photos")}</strong><small>{t("Up to 12 JPEG, PNG or WebP photos, 6 MB each")}</small>
              <input type="file" multiple accept="image/jpeg,image/png,image/webp" aria-label={t("Upload listing photos")} onChange={e => {void uploadImages(Array.from(e.target.files || [])); e.target.value = '';}}/>
            </label>
            {images.length > 0 && <ol className="listing-photos">{images.map((src, index) => <li key={src}>
              <img src={src} alt={t("Listing photo {0}",index + 1)}/>
              {index === 0 ? <span>{t("Cover photo")}</span> : <button type="button" className="text-link" onClick={() => updateGallery([src, ...images.filter(path => path !== src)])}>{t("Make cover")}</button>}
              <button type="button" className="text-link" aria-label={t("Remove photo {0}",index + 1)} onClick={() => updateGallery(images.filter(path => path !== src))}>{t("Remove")}</button>
            </li>)}</ol>}
            <label className="field"><span>{t("Publication")}</span><select value={draft.status} onChange={e => update('status', e.target.value)}>
              <option value="draft">{t("Draft")}</option><option value="pending_review">{t("Pending review")}</option><option value="published">{t("Publish / submit for review")}</option><option value="archived">{t("Archive")}</option>
            </select></label>
          </div>
        </div>
        <h3>{t("Variants")}</h3>
        {draft.variants.map((variant: any, index: number) => <div className="listing-variant" key={variant.id || index}>
          <div className="variant-row">
            {[['label', 'Variant name'], ['sku', 'SKU'], ['price', type === 'rental' ? t('Price per {0}',rentalUnit(rental.unit)) : 'Selling price'], ['regularPrice', 'Regular price'],
              ...(type === 'digital' ? [] : [['stock', type === 'service' ? 'Available bookings' : type === 'rental' ? 'Rental units' : 'Stock']])].map(([field, label]) =>
              <Field key={field} label={t(label)} type={field === 'stock' ? 'number' : 'text'} min={field === 'stock' ? 0 : undefined}
                required={field !== 'regularPrice'} value={variant[field] ?? ''} onChange={(e: any) => updateVariant(index, {
                  [field]: field === 'stock' ? Number(e.target.value) : e.target.value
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

          <Field label={t('Spanish option name')} lang="es" maxLength={120} value={variant.labelEs ?? spanishCopy.variantLabels?.[variant.sku] ?? ''}
            onChange={(e:any) => updateVariant(index, {labelEs:e.target.value})}/>
          {draft.variants.length > 1 && <button type="button" className="text-link" onClick={() => removeVariant(index)}>{t("Remove variant")}</button>}
        </div>)}
        <button type="button" className="text-link" disabled={draft.variants.length >= 100} onClick={() => update('variants', [...draft.variants, {
          sku: '', label: '', price: firstPrice || '', stock: 0
        }])}><Plus size={15}/> {t("Add variant")}</button>
        {estimate && <p className="test-note">{t("Estimated earnings for the first variant before processing fees:")} {money(estimate.earnings, estimate.currency)}.</p>}
        <div className="modal-footer"><button type="button" className="btn secondary" onClick={onClose}>{t("Close")}</button>
          <button className="btn"><Save size={16}/>{busy ? t("Working…") : t("Save listing")}</button></div>
      </fieldset></form>
    </section>
  </div>;
}
function ImportPanel({onClose,onSaved}:{onClose:()=>void;onSaved:()=>Promise<void>}){const [csv,setCsv]=useState(''),[policy,setPolicy]=useState('reject'),[preview,setPreview]=useState<any>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false);return <div className="modal-backdrop"><section className="modal" role="dialog" aria-modal="true" aria-labelledby="import-title"><div className="modal-heading"><h2 id="import-title">{t("Bring your collection along.")}</h2><button aria-label={t("Close import")} onClick={onClose}><X/></button></div><p>{t("Preview every row before importing. Products arrive as drafts.")}</p><a className="text-link" href="/api/vendor/import/template"><Download size={16}/> {t("Download CSV template")}</a><ErrorBox error={error}/><label className="field"><span>{t("CSV file · up to 1 MB, 2,000 rows · UTF-8 or UTF-16")}</span><input type="file" accept=".csv,text/csv" onChange={async e=>{const file=e.target.files?.[0];if(!file)return;if(file.size>1024*1024){setError(t("Use a file smaller than 1 MB."));return;}const bytes=new Uint8Array(await file.arrayBuffer());setCsv(new TextDecoder(bytes[0]===255&&bytes[1]===254?'utf-16le':bytes[0]===254&&bytes[1]===255?'utf-16be':'utf-8').decode(bytes));setPreview(null);}}/></label><label className="field"><span>{t("Duplicate SKUs")}</span><select value={policy} onChange={e=>setPolicy(e.target.value)}><option value="reject">{t("Report errors")}</option><option value="skip">{t("Skip existing products")}</option><option value="update">{t("Update my existing price & stock")}</option></select></label><button className="btn" disabled={!csv||busy} onClick={async()=>{setBusy(true);setError('');try{setPreview(await api('/vendor/import/preview',{csv,duplicatePolicy:policy}));}catch(e:any){setError(e.message);}finally{setBusy(false);}}}>{t("Preview import")} <ArrowRight size={15}/></button>{preview&&<><h3>{preview.rows.length} {t("rows ·")} {preview.rows.filter((r:any)=>r.errors.length).length} {t("with errors")}</h3><div className="table-wrap import-preview"><table><thead><tr><th>{t("Row")}</th><th>{t("Name")}</th><th>SKU</th><th>{t("Result")}</th></tr></thead><tbody>{preview.rows.map((r:any)=><tr key={r.row}><td>{r.row}</td><td>{r.name}</td><td>{r.sku}</td><td>{r.errors.join('; ')||(r.skip?t("Skip"):t("Ready"))}</td></tr>)}</tbody></table></div><button className="btn" disabled={busy||preview.rows.some((r:any)=>r.errors.length)||preview.state==='complete'} onClick={async()=>{try{setBusy(true);await api(`/vendor/import/${preview.id}/confirm`,{});await onSaved();setPreview({...preview,state:'complete'});}catch(e:any){setError(e.message);}finally{setBusy(false);}}}>{preview.state==='complete'?t("Import complete"):t("Confirm import")}</button></>}</section></div>;}
function ThemeEditor({data,action}:{data:any;action:any}){const [theme,setTheme]=useState({...{name:data.vendor.name,accent:'#244a3a',about:data.vendor.description||'',policies:'',banner:'',logo:'',collections:[]},...data.theme}),[error,setError]=useState('');async function upload(file:File,key:string){const f=new FormData();f.set('file',file);try{const r=await api('/vendor/media',f);setTheme({...theme,[key]:r.path});}catch(e:any){setError(e.message);}}return <div className="theme-layout"><form className="panel" onSubmit={async e=>{e.preventDefault();await action('/vendor/theme',{...theme,publish:false},'PUT').catch(()=>{});}}><h2>{t("Your story, your style.")}</h2><ErrorBox error={error}/><Field label={t("Store display name")} value={theme.name} onChange={(e:any)=>setTheme({...theme,name:e.target.value})} required/><Field label={t("Brand color")} type="color" value={theme.accent} onChange={(e:any)=>setTheme({...theme,accent:e.target.value})}/>{[['banner','Desktop banner'],['mobileBanner','Mobile banner'],['logo','Store logo']].map(([key,label])=><label className="field" key={key}><span>{t(label)}</span><input type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>{if(e.target.files?.[0])upload(e.target.files[0],key);}}/></label>)}<label className="field"><span>{t("About your store")}</span><textarea rows={5} value={theme.about} onChange={e=>setTheme({...theme,about:e.target.value})}/></label><label className="field"><span>{t("Store policies")}</span><textarea rows={4} value={theme.policies} onChange={e=>setTheme({...theme,policies:e.target.value})}/></label><div className="button-row"><button className="btn secondary">{t("Save draft")}</button><button type="button" className="btn" onClick={()=>action('/vendor/theme',{...theme,publish:true},'PUT').catch(()=>{})}>{t("Publish design")} <ArrowUpRight size={15}/></button></div></form><div><div className="preview-label"><span>{t("VISUAL PREVIEW")}</span><span>{t("Safe content · no executable code")}</span></div><div className="theme-preview"><div style={{backgroundColor:theme.accent}}>{theme.banner&&<img src={theme.banner} alt={t("Store banner preview")}/>}<h2>{theme.name}</h2></div><section><h3>{t("A little about us.")}</h3><p>{theme.about}</p><h3>{t("Our policies")}</h3><p>{theme.policies}</p><span className="powered">{t("Powered by Lacuponera Digital ✦")}</span></section></div></div></div>;}
function VendorSetup({data,action}:{data:any;action:any}){const [domain,setDomain]=useState(''),[challenge,setChallenge]=useState<any>(null),[shipping,setShipping]=useState({standard:'6.00',express:'14.00',freeOver:'100.00',pickup:false,countries:[],...data.vendor.data.shipping});return <><SetupChecklist data={data}/><StaffForm action={action}/><div className="panel"><h2>{t("Payments & seller verification")}</h2><p>{t("Use the Payments tab to connect Stripe or PayPal, choose accepted providers, refresh verification and manage payouts. Only the store owner can change payment settings.")}</p></div><form className="panel" onSubmit={async e=>{e.preventDefault();await action('/vendor/shipping',shipping,'PUT').catch(()=>{});}}><h2>{t("Delivery, your way.")}</h2><div className="field-pair"><Field label={t("Standard delivery price")} value={shipping.standard} onChange={(e:any)=>setShipping({...shipping,standard:e.target.value})}/><Field label={t("Express delivery price")} value={shipping.express||''} onChange={(e:any)=>setShipping({...shipping,express:e.target.value||false})}/><Field label={t("Free shipping over")} value={shipping.freeOver} onChange={(e:any)=>setShipping({...shipping,freeOver:e.target.value})}/><Field label={t("Allowed countries (comma separated; blank = all)")} value={shipping.countries.join(',')} onChange={(e:any)=>setShipping({...shipping,countries:e.target.value.toUpperCase().split(',').map((s:string)=>s.trim()).filter(Boolean)})}/></div><label className="checkbox"><input type="checkbox" checked={shipping.pickup} onChange={e=>setShipping({...shipping,pickup:e.target.checked})}/>{t("Offer store pickup")}</label><ShippingZones shipping={shipping} setShipping={setShipping}/><button className="btn">{t("Save delivery settings")}</button></form><section className="panel"><h2>{t("A home of your own.")}</h2><p>{t("Connect a domain you own. Ownership, routing, and TLS are verified separately.")}</p><form className="inline-form" onSubmit={async e=>{e.preventDefault();try{const r=await action('/vendor/domains',{hostname:domain});setChallenge(r);}catch{/* The workspace action displays the error. */}}}><input aria-label={t("Custom domain")} placeholder="store.yourdomain.com" value={domain} onChange={e=>setDomain(e.target.value)} required/><button className="btn secondary">{t("Add domain")}</button></form>{challenge&&<div className="notice"><p>{t("TXT record:")} <code>{challenge.record}</code></p><p>{t("Value:")} <code>{challenge.value}</code></p><p>{t("CNAME target:")} {challenge.target}</p></div>}{data.domains.map((d:any)=><div className="domain-row" key={d.id}><div><strong>{d.hostname}</strong><p className="small break">TXT _lacuponera.{d.hostname}: {d.challenge}</p><span className="status">{d.state.replaceAll('_',' ')}</span></div><div className="button-row"><button className="text-link" onClick={()=>action(`/vendor/domains/${d.id}/verify`,{}).catch(()=>{})}>{t("Verify")}</button><button className="text-link" onClick={()=>action(`/vendor/domains/${d.id}`,{},'DELETE').catch(()=>{})}>{t("Detach")}</button></div></div>)}</section><div className="panel"><h2>{t("A little room to grow.")}</h2><p>{t("Growth subscriptions become available when a recurring provider price and verified webhooks are configured. Entitlements only activate after verified subscription events.")}</p><button className="btn secondary" onClick={async()=>{try{const r=await action('/vendor/subscription',{});if(r.url)window.location.assign(r.url);}catch{/* The workspace action displays the error. */}}}>{t("Check subscription availability")} <ArrowUpRight size={15}/></button></div></>;}
function Invite({action}:{action:any}){const [email,setEmail]=useState(''),[link,setLink]=useState('');return <form className="panel" onSubmit={async e=>{e.preventDefault();try{const r=await action('/admin/invitations',{email});setLink(r.link||'');}catch{/* The workspace action displays the error. */}}}><h3>{t("Invite the next great store.")}</h3><div className="inline-form"><input type="email" aria-label={t("Vendor email")} placeholder="seller@example.com" required value={email} onChange={e=>setEmail(e.target.value)}/><button className="btn secondary">{t("Create invitation")}</button></div><p className="small muted">{t("Single use, email-bound, expires in three days.")}</p>{link&&<p className="notice">{t("Local email preview:")} <Link to={link}>{t("Open invitation")}</Link></p>}</form>;}
function AdminSettings({data,action}:{data:any;action:any}){const shop=useShop();return <><form className="panel" onSubmit={async e=>{e.preventDefault();const f=Object.fromEntries(new FormData(e.currentTarget));await action('/admin/commissions',{vendorId:f.vendorId||null,category:f.category||null,bps:Math.round(Number(f.rate)*100)}).catch(()=>{});}}><h2>{t("A clear commission policy.")}</h2><p className="muted">{t("Precedence: vendor + category, vendor, category, global. Changes apply to future orders.")}</p><div className="field-pair"><label className="field"><span>{t("Store")}</span><select name="vendorId"><option value="">{t("All stores")}</option>{data.vendors.map((v:any)=><option value={v.id} key={v.id}>{v.name}</option>)}</select></label><label className="field"><span>{t("Category")}</span><select name="category"><option value="">{t("All categories")}</option>{shop.categories.map((c:any)=><option value={c.slug} key={c.slug}>{t(c.name)}</option>)}</select></label></div><Field label={t("Commission percent")} name="rate" type="number" min="0" max="100" step="0.01" defaultValue="10" required/><button className="btn">{t("Save versioned rule")}</button><table><thead><tr><th>{t("Scope")}</th><th>{t("Category")}</th><th>{t("Rate")}</th><th>{t("Version")}</th></tr></thead><tbody>{data.rules.map((r:any)=><tr key={r.id}><td>{data.vendors.find((v:any)=>v.id===r.vendorId)?.name||t("Global")}</td><td>{r.category||t("All")}</td><td>{r.bps/100}%</td><td>{r.version}</td></tr>)}</tbody></table></form><form className="panel" onSubmit={async e=>{e.preventDefault();const f=Object.fromEntries(new FormData(e.currentTarget));await action('/admin/coupons',{code:String(f.code).toUpperCase(),bps:Math.round(Number(f.percent)*100),maxUses:Number(f.maxUses)||null,vendorId:null,endsAt:f.endsAt?new Date(String(f.endsAt)).toISOString():null}).catch(()=>{});}}><h2>{t("A little extra incentive.")}</h2><div className="field-pair"><Field label={t("Discount code")} name="code" required pattern="[A-Za-z0-9_-]{3,40}"/><Field label={t("Discount percent")} name="percent" type="number" min="1" max="100" required/><Field label={t("Maximum uses")} name="maxUses" type="number" min="1"/><Field label={t("Ends at")} name="endsAt" type="datetime-local"/></div><button className="btn secondary">{t("Create discount code")}</button></form><BannerForm action={action}/><ExtraAdminSettings data={data} action={action}/><div className="panel"><h2>{t("Production readiness")}</h2><span className={`status ${data.launchReady?'approved':''}`}>{data.launchReady?t("Policy prerequisites configured"):t("External setup required")}</span><p>{t("Confirm the operating country, seller countries, legal payment model, commission policy, taxes, seller capabilities, webhook delivery, email delivery, DNS, and certificates before accepting live money.")}</p></div></>;}
function BannerForm({action}:{action:any}){return <form className="panel" onSubmit={async e=>{e.preventDefault();const f=Object.fromEntries(new FormData(e.currentTarget));await action('/admin/banners',{...f,mobileImage:f.mobileImage||f.image,startsAt:f.startsAt?new Date(String(f.startsAt)).toISOString():null,endsAt:f.endsAt?new Date(String(f.endsAt)).toISOString():null}).catch(()=>{});}}><h2>{t("Put a good find in the spotlight.")}</h2><Field label={t("Banner title")} name="title" required maxLength={180}/><Field label={t("Desktop image URL (uploaded media or approved image host)")} name="image" required/><Field label={t("Mobile image URL (optional)")} name="mobileImage"/><Field label={t("Image alt text")} name="alt" required/><Field label={t("Destination path")} name="href" required placeholder="/shop?category=home"/><div className="field-pair"><Field label={t("Starts at")} type="datetime-local" name="startsAt"/><Field label={t("Ends at")} type="datetime-local" name="endsAt"/></div><button className="btn secondary">{t("Schedule banner")}</button></form>;}
function StaffForm({action}:{action:any}){return <form className="panel" onSubmit={async e=>{e.preventDefault();const f=Object.fromEntries(new FormData(e.currentTarget));await action('/vendor/members',f).catch(()=>{});}}><h2>{t("A good team makes the difference.")}</h2><p className="muted">{t("The store owner can give a verified account a specific role. Catalog staff cannot view customer or financial records.")}</p><div className="field-pair"><Field name="email" label={t("Staff email")} type="email" required/><label className="field"><span>{t("Store role")}</span><select name="role"><option value="catalog">{t("Products & inventory")}</option><option value="fulfillment">{t("Orders & fulfillment")}</option><option value="finance">{t("Finance & statements")}</option><option value="manager">{t("Store manager")}</option></select></label></div><button className="btn secondary">{t("Save staff access")}</button></form>;}
function ExtraAdminSettings({data,action}:{data:any;action:any}){const [products,setProducts]=useState<any[]>([]),[search,setSearch]=useState('');useEffect(()=>{const timer=setTimeout(()=>api('/products?q='+encodeURIComponent(search)).then(r=>setProducts(r.items)).catch(()=>{}),200);return()=>clearTimeout(timer);},[search]);return <><div className="panel"><h2>{t("New checkout availability")}</h2><p className="muted">{t("Disabling checkout leaves historical webhooks, refunds, and reconciliation running. Configuration values remain on the server.")}</p>{data.providers.filter((p:any)=>p.id!=='woopayments').map((p:any)=>{const settings=data.providerSettings?.find((x:any)=>x.provider===p.id);return <div className="provider-row" key={p.id}><div><h3>{p.id}</h3><p>{p.available?p.mode:p.reason}</p></div><label className="checkbox"><input type="checkbox" checked={settings?settings.enabled:true} onChange={e=>action('/admin/providers/'+p.id,{enabled:e.target.checked,currencies:settings?JSON.parse(settings.currencies):[]}).catch(()=>{})}/>{t("Allow new checkouts")}</label></div>;})}</div><form className="panel" onSubmit={async e=>{e.preventDefault();const f=Object.fromEntries(new FormData(e.currentTarget));await action('/admin/promotions',{productId:f.productId,startsAt:new Date(String(f.startsAt)).toISOString(),endsAt:new Date(String(f.endsAt)).toISOString()}).catch(()=>{});}}><h2>{t("Schedule a sponsored find.")}</h2><p className="muted">{t("Active placements appear first in Featured and are visibly labeled Promoted. Scheduling does not imply a sponsorship payment was collected.")}</p><Field label={t("Find a product")} value={search} onChange={(e:any)=>setSearch(e.target.value)}/><label className="field"><span>{t("Featured product")}</span><select name="productId" required>{products.map(p=><option value={p.id} key={p.id}>{p.name} · {p.vendorName}</option>)}</select></label><div className="field-pair"><Field label={t("Starts at")} name="startsAt" type="datetime-local" required/><Field label={t("Ends at")} name="endsAt" type="datetime-local" required/></div><button className="btn secondary">{t("Schedule placement")}</button></form><form className="panel" onSubmit={async e=>{e.preventDefault();await action('/admin/staff',Object.fromEntries(new FormData(e.currentTarget))).catch(()=>{});}}><h2>{t("The right access for your team.")}</h2><div className="field-pair"><Field label={t("Registered staff email")} name="email" type="email" required/><label className="field"><span>{t("Host role")}</span><select name="role"><option value="host_support">{t("Customer support")}</option><option value="host_finance">{t("Finance operations")}</option><option value="customer">{t("Remove host privileges")}</option></select></label></div><button className="btn secondary">{t("Update host access")}</button></form><form className="panel" onSubmit={async e=>{e.preventDefault();await action('/admin/categories',Object.fromEntries(new FormData(e.currentTarget))).catch(()=>{});}}><h2>{t("Keep the marketplace organized.")}</h2><div className="field-pair"><Field label={t("Category name")} name="name" required/><Field label={t("Category address")} name="slug" pattern="[a-z0-9-]{2,60}" required/></div><Field label={t("Category image URL (Unsplash)")} name="image" required/><button className="btn secondary">{t("Save category")}</button></form></>;}
