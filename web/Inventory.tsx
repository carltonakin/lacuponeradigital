import {useEffect,useRef,useState,type FormEvent} from 'react';
import {Boxes,CheckCircle2,LogOut,PackagePlus,Pencil,RefreshCw,Send,X} from 'lucide-react';
import './inventory.css';

type SessionState={authenticated:boolean;email?:string;csrf:string;botSiteKey:string|null;botRequired:boolean;categories?:{slug:string;name:string}[]};
type InventoryItem={id:string;name:string;sku:string;category:string;description:string;price:string;stock:number;status:'active'|'inactive'};
type ItemDraft={name:string;sku:string;category:string;description:string;price:string;stock:string;status:'active'|'inactive'};
type TurnstileApi={render:(node:HTMLElement,options:Record<string,unknown>)=>string;reset:(id:string)=>void;remove:(id:string)=>void};
declare global { interface Window {turnstile?:TurnstileApi} }

const emptyDraft:ItemDraft={name:'',sku:'',category:'',description:'',price:'',stock:'0',status:'active'};
const generic='If this is an active Alianza email, a login link has been sent.';

async function jsonRequest(path:string,options:RequestInit={}) {
  const response=await fetch(path,{credentials:'same-origin',cache:'no-store',...options});
  const data=await response.json().catch(()=>({error:'The server returned an invalid response.'}));
  if (!response.ok) {
    const error=new Error(data.error || 'Something went wrong. Please try again.') as Error & {status:number;code?:string};
    error.status=response.status;error.code=data.code;throw error;
  }
  return data;
}

export function Inventory() {
  const [session,setSession]=useState<SessionState|null>(null),[items,setItems]=useState<InventoryItem[]>([]);
  const [email,setEmail]=useState(''),[draft,setDraft]=useState<ItemDraft>(emptyDraft),[editing,setEditing]=useState<string|null>(null);
  const [busy,setBusy]=useState(false),[loadingItems,setLoadingItems]=useState(false),[message,setMessage]=useState(''),[error,setError]=useState('');
  const [botToken,setBotToken]=useState(''),turnstileNode=useRef<HTMLDivElement>(null),turnstileId=useRef('');

  async function loadItems() {
    setLoadingItems(true);
    try { setItems((await jsonRequest('/api/inventory')).items); }
    catch (caught) {
      const failure=caught as Error & {status?:number};
      if (failure.status===401 || failure.status===403) {
        setItems([]);setEditing(null);setDraft(emptyDraft);
        setSession(current=>current?{...current,authenticated:false,email:undefined}:current);
        setError('Your session expired. Request a new Magic Link to continue.');
      } else setError(failure.message);
    } finally { setLoadingItems(false); }
  }

  useEffect(()=>{
    const authError=new URLSearchParams(location.search).get('auth_error');
    if (authError==='expired') setError('This login link is invalid, expired, or already used. Request a new link below.');
    if (authError==='unavailable') setError('Alianza membership could not be verified right now. Please request a new link later.');
    if (authError) history.replaceState({},'',location.pathname);
    jsonRequest('/api/inventory/session').then((value:SessionState)=>{
      setSession(value);
      if (value.authenticated) void loadItems();
    }).catch(caught=>setError(caught.message));
  },[]);

  useEffect(()=>{
    if (!session?.botSiteKey || !turnstileNode.current || session.authenticated) return;
    let cancelled=false;
    const render=()=>{
      if (cancelled || !window.turnstile || !turnstileNode.current || turnstileId.current) return;
      turnstileId.current=window.turnstile.render(turnstileNode.current,{
        sitekey:session.botSiteKey,callback:(value:string)=>setBotToken(value),
        'expired-callback':()=>setBotToken(''),'error-callback':()=>setBotToken('')
      });
    };
    let script=document.querySelector<HTMLScriptElement>('script[data-alianza-turnstile]');
    if (!script) {
      script=document.createElement('script');script.src='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
      script.async=true;script.defer=true;script.dataset.alianzaTurnstile='true';document.head.append(script);
    }
    script.addEventListener('load',render);render();
    return()=>{cancelled=true;script?.removeEventListener('load',render);if(turnstileId.current&&window.turnstile){window.turnstile.remove(turnstileId.current);turnstileId.current='';}};
  },[session?.botSiteKey,session?.authenticated]);

  async function enroll(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();if(!session)return;
    setBusy(true);setError('');setMessage('');
    try {
      const result=await jsonRequest('/api/alianza-enroll',{
        method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':session.csrf},
        body:JSON.stringify({email,botToken:botToken||undefined})
      });
      setMessage(result.message || generic);
      if (turnstileId.current&&window.turnstile) {window.turnstile.reset(turnstileId.current);setBotToken('');}
    } catch (caught) {
      const failure=caught as Error & {status?:number;code?:string};
      setError(failure.code==='admin_forbidden'?'Administrator accounts must use the standard sign-in.':failure.status===429?'Too many requests. Please wait 15 minutes before trying again.':failure.message);
    } finally { setBusy(false); }
  }

  async function save(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();if(!session)return;
    setBusy(true);setError('');setMessage('');
    try {
      await jsonRequest(editing?`/api/inventory/${editing}`:'/api/inventory',{
        method:editing?'PATCH':'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':session.csrf},
        body:JSON.stringify({...draft,stock:Number(draft.stock)})
      });
      setMessage(editing?'Inventory item updated.':'Inventory item saved.');setDraft(emptyDraft);setEditing(null);await loadItems();
    } catch (caught) {
      const failure=caught as Error & {status?:number};
      if (failure.status===401 || failure.status===403) {setItems([]);setSession({...session,authenticated:false,email:undefined});setError('Your session expired. Request a new Magic Link to continue.');}
      else setError(failure.message);
    } finally { setBusy(false); }
  }

  function beginEdit(item:InventoryItem) {
    setEditing(item.id);
    setDraft({
      name:item.name,
      sku:item.sku,
      category:item.category,
      description:item.description,
      price:item.price,
      stock:String(item.stock),
      status:item.status
    });
    setMessage('');
    setError('');
    document.getElementById('inventory-form-title')?.scrollIntoView({behavior:'smooth',block:'start'});
  }

  async function logout() {
    if(!session)return;setBusy(true);setError('');
    try { await jsonRequest('/api/alianza-auth/logout',{method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':session.csrf},body:'{}'}); }
    catch (caught) { setError((caught as Error).message); }
    finally {setItems([]);setDraft(emptyDraft);setEditing(null);setSession({...session,authenticated:false,email:undefined});setBusy(false);}
  }

  if (!session) return <main className="inventory-shell"><div className="inventory-loading"><RefreshCw className="spin"/> Loading inventory access…</div></main>;

  return <main className="inventory-shell">
    <section className="inventory-page" aria-labelledby="inventory-title">
      <header className="inventory-brand">
        <div className="inventory-mark"><Boxes aria-hidden="true"/></div>
        <div><span>ALIANZA BUSINESS ACADEMY</span><h1 id="inventory-title">Vendor Inventory</h1></div>
        {session.authenticated&&<div className="inventory-account"><span>{session.email}</span><button type="button" onClick={logout} disabled={busy}><LogOut size={16}/> Log Out</button></div>}
      </header>

      <div className="inventory-feedback" aria-live="polite">
        {error&&<p className="inventory-error" role="alert">{error}</p>}
        {message&&<p className="inventory-success"><CheckCircle2 size={17}/>{message}</p>}
      </div>

      {!session.authenticated?<section className="inventory-login-card">
        <div><span className="inventory-kicker">INDEPENDENT VENDOR ACCESS</span><h2>Keep your inventory current.</h2><p>Enter your Alianza Business Academy email to access your inventory.</p></div>
        <form onSubmit={enroll}>
          <label><span>Email</span><input type="email" autoComplete="email" required maxLength={254} value={email} onChange={event=>setEmail(event.target.value)} placeholder="you@example.com"/></label>
          {session.botSiteKey&&<div ref={turnstileNode} className="inventory-turnstile"/>}
          {session.botRequired&&!session.botSiteKey&&<p className="inventory-error" role="alert">Bot protection is not fully configured. Contact support before requesting a link.</p>}
          <button className="inventory-primary" disabled={busy||!email||(session.botRequired&&(!session.botSiteKey||!botToken))}>{busy?<RefreshCw className="spin" size={17}/>:<Send size={17}/>} {busy?'Sending…':'Send Magic Link'}</button>
          <small>The link expires in 30 minutes and can be used once.</small>
        </form>
      </section>:<div className="inventory-workspace">
        <section className="inventory-form-card">
          <div className="inventory-section-heading"><div><span className="inventory-kicker">{editing?'EDIT ITEM':'NEW ITEM'}</span><h2 id="inventory-form-title">Add / Update Inventory</h2></div>{editing&&<button type="button" className="inventory-quiet" onClick={()=>{setEditing(null);setDraft(emptyDraft);}}><X size={16}/> Cancel Edit</button>}</div>
          <form onSubmit={save}>
            <div className="inventory-form-grid">
              <label><span>Item Name</span><input required minLength={2} maxLength={180} value={draft.name} onChange={event=>setDraft({...draft,name:event.target.value})}/></label>
              <label><span>SKU / Code</span><input required maxLength={100} value={draft.sku} onChange={event=>setDraft({...draft,sku:event.target.value})}/></label>
              <label><span>Category</span><select required value={draft.category} onChange={event=>setDraft({...draft,category:event.target.value})}><option value="" disabled>Choose a category</option>{session.categories?.map(category=><option value={category.slug} key={category.slug}>{category.name}</option>)}</select></label>
              <label><span>Price</span><input type="number" required min="0" max="999999999999" step="0.0001" inputMode="decimal" value={draft.price} onChange={event=>setDraft({...draft,price:event.target.value})}/></label>
              <label><span>Stock Quantity</span><input type="number" required min="0" max="1000000" step="1" inputMode="numeric" value={draft.stock} onChange={event=>setDraft({...draft,stock:event.target.value})}/></label>
              <label><span>Status / Active</span><select value={draft.status} onChange={event=>setDraft({...draft,status:event.target.value as ItemDraft['status']})}><option value="active">Active</option><option value="inactive">Inactive</option></select></label>
              <label className="inventory-description"><span>Description</span><textarea maxLength={5000} rows={4} value={draft.description} onChange={event=>setDraft({...draft,description:event.target.value})}/></label>
            </div>
            <button className="inventory-primary" disabled={busy}>{busy?<RefreshCw className="spin" size={17}/>:<PackagePlus size={17}/>} {busy?'Saving…':editing?'Update':'Save'}</button>
          </form>
        </section>

        <section className="inventory-list" aria-labelledby="inventory-list-title">
          <div className="inventory-section-heading"><div><span className="inventory-kicker">YOUR ITEMS</span><h2 id="inventory-list-title">Inventory</h2></div><span>{items.length} {items.length===1?'item':'items'}</span></div>
          {loadingItems?<div className="inventory-empty"><RefreshCw className="spin"/> Loading inventory…</div>:!items.length?<div className="inventory-empty"><Boxes size={32}/><h3>No inventory items yet</h3><p>Add your first item using the form above.</p></div>:<div className="inventory-cards">{items.map(item=><article key={item.id} className="inventory-item">
            <div className="inventory-item-main"><span className={`inventory-status ${item.status}`}>{item.status}</span><h3>{item.name}</h3><p>{item.description||'No description'}</p></div>
            <dl><div><dt>SKU</dt><dd>{item.sku}</dd></div><div><dt>Category</dt><dd>{item.category}</dd></div><div><dt>Price</dt><dd>${Number(item.price).toFixed(2)}</dd></div><div><dt>Stock</dt><dd>{item.stock}</dd></div></dl>
            <button type="button" className="inventory-edit" onClick={()=>beginEdit(item)}><Pencil size={15}/> Edit</button>
          </article>)}</div>}
        </section>
      </div>}
    </section>
  </main>;
}
