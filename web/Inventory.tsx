import {useCallback,useEffect,useRef,useState,type FormEvent} from 'react';
import {Boxes,CheckCircle2,LogOut,PackagePlus,Pencil,RefreshCw,Send} from 'lucide-react';
import {money} from './api';
import {statusLabel} from './i18n';
import {ProductEditor} from './ProductEditor';
import './inventory.css';

type Store={id:string;name:string;slug:string;status:string};
type ProfileField='business_name'|'bio';
type SessionState={authenticated:boolean;email?:string;csrf:string;botSiteKey:string|null;botRequired:boolean;categories?:{slug:string;name:string}[];store?:Store|null;currency?:string};
type Variant={sku:string;price:string;stock:number};
type Listing={id:string;name:string;category:string;description:string;currency:string;status:string;variants:Variant[]};
type LegacyItem=Pick<Listing,'id'|'name'|'category'|'description'>&Variant;
type Editing=Listing|{legacyItemId:string;name:string;category:string;description:string;variants:(Variant&{label:string})[]}|Record<string,never>;
type TurnstileApi={render:(node:HTMLElement,options:Record<string,unknown>)=>string;reset:(id:string)=>void;remove:(id:string)=>void};
declare global { interface Window {turnstile?:TurnstileApi} }

const generic='If this is an active Alianza email, a sign-in link has been sent. Open it once to return here signed in.';
const profileFields:Record<ProfileField,string>={business_name:'Business name',bio:'Bio'};

async function jsonRequest(path:string,options:RequestInit={}) {
  const response=await fetch(path,{credentials:'same-origin',cache:'no-store',...options});
  const data=await response.json().catch(()=>({error:'The server returned an invalid response.'}));
  if (!response.ok) {
    const error=new Error(data.error || 'Something went wrong. Please try again.') as Error & {status:number;code?:string};
    error.status=response.status;error.code=data.code;throw error;
  }
  return data;
}

function inventoryRequest(path:string,csrf:string,body?:unknown,method?:string) {
  const form=body instanceof FormData;
  return jsonRequest('/api'+path,{
    method:method??(body===undefined?'GET':'POST'),
    headers:{'X-CSRF-Token':csrf,...(!form&&body!==undefined?{'Content-Type':'application/json'}:{})},
    body:body===undefined?undefined:form?body:JSON.stringify(body)
  });
}

export function Inventory() {
  const [session,setSession]=useState<SessionState|null>(null),[items,setItems]=useState<Listing[]>([]),[legacyItems,setLegacyItems]=useState<LegacyItem[]>([]);
  const [email,setEmail]=useState(''),[editing,setEditing]=useState<Editing|null>(null),[missing,setMissing]=useState<ProfileField[]>([]);
  const [busy,setBusy]=useState(false),[loadingItems,setLoadingItems]=useState(false),[linkSent,setLinkSent]=useState(false);
  const [message,setMessage]=useState(''),[error,setError]=useState('');
  const [botToken,setBotToken]=useState(''),turnstileNode=useRef<HTMLDivElement>(null),turnstileId=useRef('');
  const checkingSession=useRef(false);

  const handleWorkspaceError=useCallback((failure:Error&{status?:number})=>{
    if (failure.status===401) {
      setItems([]);setLegacyItems([]);setEditing(null);setMissing([]);setLinkSent(false);
      setSession(current=>current?{...current,authenticated:false,email:undefined,store:null}:current);
      setError('Your session expired. Request a new sign-in link to continue.');
    } else setError(failure.message);
  },[]);

  const loadWorkspace=useCallback(async(access:SessionState)=>{
    setLoadingItems(true);
    try {
      let store=access.store;
      if (!store) {
        const result:{store:Store|null;missing:ProfileField[]}=await inventoryRequest('/inventory/store',access.csrf,{});
        store=result.store;
        setMissing(result.missing);
        if (store) setSession({...access,store});
      }
      if (store?.status==='approved') {
        const [listings,legacy]=await Promise.all([jsonRequest('/api/inventory/listings'),jsonRequest('/api/inventory')]);
        setItems(listings.items);
        const submitted=new Set(listings.items.map((item:Listing)=>item.id));
        setLegacyItems(legacy.items.filter((item:LegacyItem)=>!submitted.has(item.id)));
      }
    } catch (caught) { handleWorkspaceError(caught as Error); }
    finally { setLoadingItems(false); }
  },[handleWorkspaceError]);

  const checkSession=useCallback(async()=>{
    if (checkingSession.current) return;
    checkingSession.current=true;
    try {
      const value:SessionState=await jsonRequest('/api/inventory/session');
      setSession(value);
      if (value.authenticated) {
        setMessage('');setError('');setLinkSent(false);
        await loadWorkspace(value);
      }
    } catch (caught) { setError((caught as Error).message); }
    finally { checkingSession.current=false; }
  },[loadWorkspace]);

  useEffect(()=>{
    if (!linkSent) return;
    const checkWhenVisible=()=>{if (document.visibilityState==='visible') void checkSession();};
    window.addEventListener('focus',checkWhenVisible);
    document.addEventListener('visibilitychange',checkWhenVisible);
    return()=>{
      window.removeEventListener('focus',checkWhenVisible);
      document.removeEventListener('visibilitychange',checkWhenVisible);
    };
  },[linkSent,checkSession]);

  async function listingRequest(path:string,body?:unknown,method?:string) {
    if (!session?.authenticated) throw new Error('Sign in to continue.');
    try { return await inventoryRequest(path,session.csrf,body,method); }
    catch (caught) {
      if ((caught as Error&{status?:number}).status===401) handleWorkspaceError(caught as Error);
      throw caught;
    }
  }

  useEffect(()=>{
    const authError=new URLSearchParams(location.search).get('auth_error');
    if (authError==='expired') setError('This login link is invalid, expired, or already used. Request a new link below.');
    if (authError==='unavailable') setError('Alianza membership could not be verified right now. Please request a new link later.');
    if (authError) history.replaceState({},'',location.pathname);
    void checkSession();
  },[checkSession]);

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
      setLinkSent(true);
      setMessage(result.message ? `${result.message} Open it once to return here signed in.` : generic);
      if (turnstileId.current&&window.turnstile) {window.turnstile.reset(turnstileId.current);setBotToken('');}
    } catch (caught) {
      const failure=caught as Error & {status?:number;code?:string};
      setError(failure.code==='admin_forbidden'?'Administrator accounts must use the standard sign-in.':failure.status===429?'Too many requests. Please wait 15 minutes before trying again.':failure.message);
    } finally { setBusy(false); }
  }

  async function logout() {
    if (!session) return;
    setBusy(true);setError('');setMessage('');
    try {
      await inventoryRequest('/alianza-auth/logout',session.csrf,{});
      setItems([]);setLegacyItems([]);setEditing(null);setMissing([]);setLinkSent(false);
      setSession({...session,authenticated:false,email:undefined,store:null});
    } catch (caught) { setError((caught as Error).message); }
    finally {setBusy(false);}
  }

  async function listingSaved() {
    setEditing(null);
    setMessage('Listing submitted for review.');
    if (session) await loadWorkspace(session);
  }

  if (!session) return <main className="inventory-shell"><div className="inventory-loading">
    {error ? <><p className="inventory-error" role="alert">{error}</p><button type="button" className="inventory-quiet" onClick={()=>{setError('');void checkSession();}}>Try again</button></>
      : <><RefreshCw className="spin"/> Loading inventory access…</>}
  </div></main>;

  const store=session.store;
  const currency=session.currency??'USD';
  const isApproved=store?.status==='approved';

  return <main className="inventory-shell">
    <section className="inventory-page" aria-labelledby="inventory-title">
      <header className="inventory-brand">
        <div className="inventory-mark"><Boxes aria-hidden="true"/></div>
        <div><span>ALIANZA BUSINESS ACADEMY</span><h1 id="inventory-title">Vendor Inventory</h1></div>
        {session.authenticated&&<div className="inventory-account"><span>{session.email}</span><button type="button" onClick={logout} disabled={busy||loadingItems}><LogOut size={16}/> Sign out</button></div>}
      </header>

      <div className="inventory-feedback" aria-live="polite">
        {error&&<p className="inventory-error" role="alert">{error}</p>}
        {message&&<p className="inventory-success"><CheckCircle2 size={17}/>{message}</p>}
      </div>

      {!session.authenticated?<section className="inventory-login-card">
        <div><h2>Sign in to your inventory</h2><p>Use your Alianza email. After you verify it, you can return to this page without signing in each time.</p></div>
        <form onSubmit={enroll}>
          <label><span>Email</span><input type="email" autoComplete="email" required maxLength={254} value={email} onChange={event=>setEmail(event.target.value)} placeholder="you@example.com"/></label>
          {session.botSiteKey&&<div ref={turnstileNode} className="inventory-turnstile"/>}
          {session.botRequired&&!session.botSiteKey&&<p className="inventory-error" role="alert">Bot protection is not fully configured. Contact support before requesting a link.</p>}
          <button className="inventory-primary" disabled={busy||!email||(session.botRequired&&(!session.botSiteKey||!botToken))}>{busy?<RefreshCw className="spin" size={17}/>:<Send size={17}/>} {busy?'Sending…':linkSent?'Send another sign-in link':'Send sign-in link'}</button>
          <small>The link expires in 30 minutes and can be used once.</small>
        </form>
      </section>:<div className="inventory-workspace">
        {isApproved?<section className="inventory-list" aria-labelledby="inventory-list-title">
          <div className="inventory-section-heading">
            <div><h2 id="inventory-list-title">{store.name}</h2><a className="inventory-quiet" href={'/store/'+store.slug}>View your store</a></div>
            <button type="button" className="inventory-primary" disabled={loadingItems} onClick={()=>{setEditing({});setMessage('');}}><PackagePlus size={17}/> Add listing</button>
          </div>
          {loadingItems?<div className="inventory-empty"><RefreshCw className="spin"/> Loading inventory…</div>:error&&!items.length&&!legacyItems.length
            ? <button type="button" className="inventory-quiet" onClick={()=>{setError('');void loadWorkspace(session);}}>Reload inventory</button>
            : !items.length&&!legacyItems.length?<div className="inventory-empty"><Boxes size={32}/><h3>No inventory items yet</h3></div>
            : <div className="inventory-cards">
              {items.map(item=><ListingCard key={item.id} item={item} onEdit={()=>{setEditing(item);setMessage('');}}/>)}
              {legacyItems.map(item=>{
                const listing={...item,currency,status:'draft',variants:[item]};
                return <ListingCard key={item.id} item={listing} legacy onEdit={()=>{
                  const {id,name,category,description,sku,price,stock}=item;
                  setEditing({legacyItemId:id,name,category,description,variants:[{sku,label:'Default',price,stock}]});
                  setMessage('');
                }}/>;
              })}
            </div>}
        </section>:<section className="inventory-list" aria-labelledby="inventory-store-title">
          <h2 id="inventory-store-title">Set up your store</h2>
          {loadingItems?<p><RefreshCw className="spin" size={16}/> Checking your Alianza profile…</p>:store
            ? <p>Your store is {statusLabel(store.status).toLowerCase()}. Contact support for help with listing access.</p>
            : <>
              {missing.length>0&&<p>Add {missing.map(field=>profileFields[field]).join(' and ')} in your Alianza Business Club profile, then check again. Your store is approved automatically once both fields are filled in.</p>}
              <button type="button" className="inventory-primary" onClick={()=>{setError('');void loadWorkspace(session);}}>Check Alianza profile again</button>
            </>}
        </section>}
      </div>}
    </section>
    {session.authenticated&&isApproved&&editing&&<ProductEditor product={editing} onClose={()=>setEditing(null)} onSaved={listingSaved}
      inventory={{categories:session.categories??[],currency,csrf:session.csrf,request:listingRequest}}/>}
  </main>;
}

function ListingCard({item,onEdit,legacy=false}:{item:Listing;onEdit:()=>void;legacy?:boolean}) {
  const first=item.variants[0];
  return <article className="inventory-item">
    <div className="inventory-item-main">
      <span className={`inventory-status ${item.status}`}>{legacy?'Ready to submit':statusLabel(item.status)}</span>
      <h3>{item.name}</h3>{item.description&&<p>{item.description}</p>}
    </div>
    <dl>
      <div><dt>SKU</dt><dd>{first?.sku||'—'}</dd></div>
      <div><dt>Category</dt><dd>{item.category}</dd></div>
      <div><dt>Price</dt><dd>{first?money(first.price,item.currency):'—'}</dd></div>
      <div><dt>Stock</dt><dd>{item.variants.reduce((total,variant)=>total+variant.stock,0)}</dd></div>
    </dl>
    <button type="button" className="inventory-edit" onClick={onEdit}><Pencil size={15}/> {legacy?'Complete listing':'Edit'}</button>
  </article>;
}
