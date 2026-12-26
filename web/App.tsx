import {language, listingCopy, regionLabel, rentalUnit, statusLabel, t, variantLabel} from './i18n';
import {AccountCodeForm} from './SignInCode';
import {useState,useEffect,useRef,createContext,useContext,type ReactNode,type FormEvent} from 'react';
import {Search,ShoppingBag,Heart,UserRound,ArrowRight,ArrowUpRight,ChevronDown,ChevronRight,Plus,Minus,X,Check,CheckCircle2,Truck,ShieldCheck,Store,Package,Star,Leaf,Menu,SlidersHorizontal,LockKeyhole,ArrowLeft,LoaderCircle,Mail,Globe,LogOut,LayoutDashboard} from 'lucide-react';
import {api,money,go,setCsrf,downloadOrderFile} from './api';
import {Workspace} from './Workspace';
import './listing.css';
import {localDateTime, RentalPeriod, type RentalSelection} from './RentalPeriod';
import {ListingGallery} from './ListingGallery';
import {WebsiteLanguageSwitcher, WebsiteMenu, categoryTitle, homepageCategorySection, isWebsitePreview, websiteElement, websiteImage, websiteLink, websiteMenu, websiteSection, websiteSettings, websiteText} from './website-view';
import {clearRecentlyViewed, readRecentlyViewed, recordProductView} from './recently-viewed';
import {isShopPageSize, shopPageSizeMin, type MenuItem, type SiteCategory} from '../shared/website-model';
const Context=createContext<any>(null);
export const useShop=()=>useContext(Context);
export function Link({to,children,className='',...props}:{to:string;children:ReactNode;className?:string;[key:string]:any}){return <a href={to} className={className} {...props} onClick={e=>{if(to.startsWith('/')&&!to.startsWith('//')&&!e.ctrlKey&&!e.metaKey&&!e.shiftKey&&!e.altKey&&e.button===0&&!props.target){e.preventDefault();go(to);}}}>{children}</a>;}
export function ErrorBox({error}:{error:string}){return error?<div className="error" role="alert">{error}</div>:null;}
export function Empty({title,children,...attributes}:{title:string;children?:ReactNode;[key:string]:any}){return <div className="empty" {...attributes}><ShoppingBag size={38}/><h2>{title}</h2>{children}</div>;}
export function Field({label,...props}:{label:string;[key:string]:any}){return <label className="field"><span>{label}</span><input {...props}/></label>;}
function readGuestFavorites(): string[] {
 try {
  const saved: unknown=JSON.parse(localStorage.getItem('sw_wishlist')||'[]');
  return Array.isArray(saved)?saved.filter((id):id is string=>typeof id==='string'):[];
 } catch { return []; }
}

function checkoutPath(variantId?:string) {
 return variantId?`/checkout?variant=${encodeURIComponent(variantId)}`:'/checkout';
}

function listingCheckoutAvailable(shop:any,listing:{paymentEligible:boolean;currency:string}) {
 return shop.demoCheckout || Boolean(listing.paymentEligible && shop.providers.some((provider:any)=>
  provider.available && provider.enabled && (!provider.currencies?.length || provider.currencies.includes(listing.currency))));
}

function cartCheckoutIssue(shop:any,item:any) {
 if(item.status!=='published'||item.vendorStatus!=='approved') return 'This item is no longer available.';
 if(listingCopy(item).preview&&!shop.demoCheckout) return 'This sample item is only available in demo checkout.';
 if(item.available<item.quantity) return 'Update the quantity to match current stock.';
 if(!listingCheckoutAvailable(shop,item)) return 'Checkout is currently unavailable for this item.';
 return '';
}

export function App(){
 const [boot,setBoot]=useState<any>(null),[error,setError]=useState(''),[location,setLocation]=useState(window.location.pathname+window.location.search),[toast,setToast]=useState('');
 const [guestFavorites,setGuestFavorites]=useState(readGuestFavorites);
 const pendingFavorites=useRef(new Set<string>());
 const saved:string[]=boot?.user?boot.savedProductIds??[]:guestFavorites;
 async function refresh(){const b=await api('/bootstrap');setCsrf(b.csrf);setBoot(isWebsitePreview()&&websiteSettings().categories ? {...b,categories:websiteSettings().categories?.filter(category=>category.visible)} : b);return b;}
 useEffect(()=>{refresh().catch(e=>setError(e.message));const change=()=>setLocation(window.location.pathname+window.location.search);window.addEventListener('popstate',change);return()=>window.removeEventListener('popstate',change);},[]);
 useEffect(()=>{if(!toast)return;const t=setTimeout(()=>setToast(''),3500);return()=>clearTimeout(t);},[toast]);
 useEffect(()=>{if(!isWebsitePreview()&&boot&&location.startsWith('/checkout')&&localStorage.getItem('ld_analytics')==='yes')api('/analytics/event',{kind:'checkout_start',consent:true}).catch(()=>{});},[location,!!boot]);
 useEffect(()=>{document.title=t("Lacuponera Digital — Good finds. Great stores.");},[location,language]);
 async function add(variantId:string,quantity?:number,rental?:RentalSelection,increment=quantity===undefined) {
  try {
   const result=await api('/cart/items',{variantId,quantity:quantity??1,rental,increment});
   setBoot((current:any)=>({...current,cart:result.items}));
   if(quantity!==0&&localStorage.getItem('ld_analytics')==='yes')api('/analytics/event',{kind:'add_to_cart',consent:true}).catch(()=>{});
   setToast(quantity===0?t("Removed from your bag"):t("Your bag is updated"));
  } catch(e:any){setToast(e.message);throw e;}
 }
 async function openCheckout(variantId?:string) {
  if (boot.tenant) {
   const result=await api('/cart/handoff',{variantId});
   window.location.assign(result.url);
  } else {
   go(checkoutPath(variantId));
  }
 }
 async function toggleSaved(productId:string) {
  if (pendingFavorites.current.has(productId)) return;
  const save=!saved.includes(productId);
  const update=(favorites:string[])=>save?[productId,...favorites.filter(id=>id!==productId)]:favorites.filter(id=>id!==productId);
  if (!boot?.user) {
   const next=update(guestFavorites);
   setGuestFavorites(next);
   try { localStorage.setItem('sw_wishlist',JSON.stringify(next)); } catch { /* Keep the current session's favorites. */ }
   return;
  }
  const userId=boot.user.id;
  pendingFavorites.current.add(productId);
  try {
   await api('/account/wishlist',{productId,saved:save});
   setBoot((current:any)=>current?.user?.id===userId?{...current,savedProductIds:update(current.savedProductIds??[])}:current);
  } finally {
   pendingFavorites.current.delete(productId);
  }
 }
 if(error)return <main className="container page" {...websiteSection("App-page")}><ErrorBox error={error}/><button className="btn" onClick={()=>window.location.reload()} {...websiteElement("App-button-btn")}>{websiteText("App-button-btn", "text", "Reconnect")}</button></main>;
 if(!boot)return <div className="loading" {...websiteElement("App-div-loading")}><LoaderCircle className="spin"/>{websiteText("App-div-loading", "text", "Getting things ready…")}</div>;
 const url=new URL(location,window.location.origin),pathname=url.pathname;if(url.searchParams.get('ref'))sessionStorage.setItem('sw_referral',url.searchParams.get('ref')!);let page;
 if(pathname==='/'&&boot.tenant)page=<StorePage slug={boot.tenant}/>;
 else if(pathname==='/')page=<Home/>;
 else if(pathname==='/shop')page=<Shop key={location} query={url.searchParams}/>;
 else if(pathname==='/stores')page=<VendorDirectory/>;
 else if(pathname.startsWith('/product/'))page=<Product key={pathname} productId={pathname.split('/')[2]} purchase={url.searchParams.get('purchase')}/>;
 else if(pathname.startsWith('/store/'))page=<StorePage key={pathname} slug={pathname.split('/')[2]}/>;
 else if(pathname==='/cart')page=<Cart/>;
 else if(pathname==='/checkout')page=<Checkout key={location} variantId={url.searchParams.get('variant')||undefined}/>;
 else if(pathname.startsWith('/order/'))page=<Order key={pathname} orderId={pathname.split('/')[2]} access={url.searchParams.get('access')||''} capture={url.searchParams.has('paypalReturn')}/>;
 else if(pathname==='/account')page=<Account/>;
 else if(pathname==='/wishlist')page=<Wishlist/>;
 else if(pathname==='/sell')page=<Sell invite={url.searchParams.get('invite')||''}/>;
 else if(pathname==='/verify'||pathname==='/handoff'||pathname==='/unsubscribe')page=<TokenPage type={pathname.slice(1)} token={url.searchParams.get('token')||''} variantId={url.searchParams.get('variant')||undefined}/>;
 else if(pathname==='/vendor'||pathname==='/admin')page=<Workspace kind={pathname.slice(1)}/>;
 else if(['/support','/about','/policies'].includes(pathname))page=<InfoPage type={pathname}/>;
 else page=<Empty title={websiteText("App-Empty", "title", "We couldn’t find that page")} {...websiteElement("App-Empty")}><Link to={websiteLink("App-Link-btn", "/")} className="btn" {...websiteElement("App-Link-btn")}>{websiteText("App-Link-btn", "text", "Back to Lacuponera Digital")}</Link></Empty>;
 return <Context.Provider value={{...boot,categories:websiteSettings().categories?.filter(category=>category.visible)??boot.categories,refresh,add,openCheckout,saved,toggleSaved,notify:setToast}}><Header/>{boot.demoCheckout&&<div className="demo-checkout-banner">{t("Demo checkout is active. No payment will be collected.")}</div>}<main id="main" key={pathname}>{page}</main><Footer/>{toast&&<div className="toast" role="status"><CheckCircle2 size={18}/>{toast}<button aria-label={websiteText("App-button", "aria-label", "Dismiss message")} onClick={()=>setToast('')} {...websiteElement("App-button")}><X size={16}/></button></div>}</Context.Provider>;
}
type DirectoryVendor = Parameters<typeof listingCopy>[0] & {
  id: string;
  slug: string;
  data?: {image?: string};
  theme?: {banner?: string};
};

function VendorDirectory() {
  const {vendors}: {vendors: DirectoryVendor[]} = useShop();
  return <div className="container page vendor-directory" {...websiteSection("Vendors-page")}>
    <div className="page-heading">
      <h1 {...websiteElement("Vendors-h1")}>{websiteText("Vendors-h1", "text", "Vendors")}</h1>
    </div>
    {vendors.length ? <div className="vendor-grid">{vendors.map(vendor => {
      const copy = listingCopy(vendor);
      const image = websiteImage("Home-img-5", vendor.data?.image || vendor.theme?.banner);
      return <Link to={`/store/${vendor.slug}`} className="vendor-card" key={vendor.id}>
        <div className="vendor-card-art">
          {image ? <img src={image} alt={websiteText("Home-img-5", "alt", "{0} collection", copy.name)}
            loading="lazy" {...websiteElement("Home-img-5")}/> : <Store size={32} aria-hidden="true"/>}
        </div>
        <div className="vendor-card-copy">
          <h2>{copy.name}<ArrowUpRight size={16} aria-hidden="true"/></h2>
          {copy.description && <p>{copy.description}</p>}
        </div>
      </Link>;
    })}</div> : <Empty title={websiteText("Vendors-empty", "title", "No stores are available yet")}
      {...websiteElement("Vendors-empty")}/>}
  </div>;
}

function vendorMenuLink(items: readonly MenuItem[] = []) {
  if (items.some(item => item.visible && item.target.value === '/stores')) return null;
  return <Link className="nav-vendors" to={websiteLink("Header-Link-vendors", "/stores")}
    {...websiteElement("Header-Link-vendors")}>{websiteText("Header-Link-vendors", "text", "Vendors")}</Link>;
}

function HomeCategoryProducts({categories}: {categories: SiteCategory[]}) {
  const {sections} = websiteSettings();
  const chosen = sections['Home-category-products']?.hidden ? [] :
    categories.filter(category=>category.visible && !sections[homepageCategorySection(category.slug)]?.hidden);
  const categorySlugs = chosen.map(category=>category.slug).join(',');
  const [byCategory, setByCategory] = useState<Record<string,any[]>>({});

  useEffect(()=>{
    if (!categorySlugs) return;
    let active = true;
    const slugs = categorySlugs.split(',');
    async function load() {
      for (let offset=0; active && offset<slugs.length; offset+=4) {
        const results = await Promise.allSettled(slugs.slice(offset,offset+4).map(async slug=>{
          const {items} = await api(`/products?category=${encodeURIComponent(slug)}`);
          return [slug,items.slice(0,4)] as const;
        }));
        if (active) {
          setByCategory(previous=>({...previous,...Object.fromEntries(results.flatMap(result=>
            result.status==='fulfilled'?[result.value]:[]))}));
        }
      }
    }
    void load();
    return ()=>{active=false;};
  },[categorySlugs]);

  return <div {...websiteSection("Home-category-products")}>{chosen.map(category=>{
    const products = byCategory[category.slug];
    if (!products?.length) return null;
    const title = categoryTitle(category);
    return <section className="section" key={category.slug} aria-label={title}
      {...websiteSection(homepageCategorySection(category.slug))}>
      <div className="section-head">
        <h2>{title}</h2>
        <Link to={`/shop?category=${encodeURIComponent(category.slug)}`} className="text-link"
          aria-label={t("Shop all in {0}",title)} {...websiteElement("Home-category-products-link")}>
          {websiteText("Home-category-products-link", "text", "Shop all")} <ArrowRight size={17} aria-hidden="true"/>
        </Link>
      </div>
      <div className="product-grid">{products.map(product=><ProductCard key={product.id} product={product}/>)}</div>
    </section>;
  })}</div>;
}

function usePublicProducts(ids: string[], hidden: boolean) {
  const [products, setProducts] = useState<any[]>([]);
  const selection=ids.join(',');
  useEffect(()=>{
    if (hidden || !selection) return;
    let active = true;
    void Promise.allSettled(selection.split(',').map(id=>api(`/products/${encodeURIComponent(id)}`))).then(results=>{
      if (active) setProducts(results.flatMap(result=>result.status==='fulfilled'?[result.value]:[]));
    });
    return ()=>{active=false;};
  },[hidden,selection]);
  return hidden?[]:products.filter(product=>ids.includes(product.id));
}

function HomeProductRow({section,title,products,action}: {
  section:string; title:string; products:any[]; action?:ReactNode;
}) {
  if (!products.length || websiteSettings().sections[section]?.hidden) return null;
  const titleId=section+'-title';
  return <section className="section" aria-labelledby={titleId} {...websiteSection(section)}>
    <div className="section-head">
      <h2 id={titleId} {...websiteElement(titleId)}>{websiteText(titleId,"text",title)}</h2>
      {action}
    </div>
    <div className="product-grid">{products.map(product=><ProductCard key={product.id} product={product}/>)}</div>
  </section>;
}

function RecentlyViewedProducts({userId}: {userId?: string}) {
  const [ids, setIds] = useState(()=>readRecentlyViewed(userId));
  const products=usePublicProducts(ids,Boolean(websiteSettings().sections['Home-recently-viewed']?.hidden));
  return <HomeProductRow section="Home-recently-viewed" title="Recently viewed" products={products} action={
    <button type="button" className="text-link" onClick={()=>{
      clearRecentlyViewed(userId);
      setIds([]);
    }} {...websiteElement("Home-recently-viewed-clear")}>
      {websiteText("Home-recently-viewed-clear", "text", "Clear history")}
    </button>
  }/>;
}

function HomeFavorites({saved}: {saved:string[]}) {
  const products=usePublicProducts(saved.slice(0,8),Boolean(websiteSettings().sections['Home-favorites']?.hidden));
  return <HomeProductRow section="Home-favorites" title="Your favorites" products={products} action={
    <Link className="text-link" to="/wishlist" aria-label={t("See all favorites")} {...websiteElement("Home-favorites-link")}>
      {websiteText("Home-favorites-link","text","See all favorites")} <ArrowRight size={17} aria-hidden="true"/>
    </Link>
  }/>;
}

function PopularProducts() {
  const [popular,setPopular]=useState<{bestSellers:any[];mostViewed:any[]}>({bestSellers:[],mostViewed:[]});
  useEffect(()=>{
    let active=true;
    api('/products/popular').then(data=>{if(active)setPopular(data);}).catch(()=>{});
    return ()=>{active=false;};
  },[]);
  return <>
    <HomeProductRow section="Home-best-sellers" title="Best sellers" products={popular.bestSellers}/>
    <HomeProductRow section="Home-most-viewed" title="Most viewed" products={popular.mostViewed}/>
  </>;
}

function BrandLogo() {
  return (
    <Link to={websiteLink("BrandLogo-Link-brand-logo", "/")} className="brand-logo" aria-label={websiteText("BrandLogo-Link-brand-logo", "aria-label", "Lacuponera Digital home")} {...websiteElement("BrandLogo-Link-brand-logo", undefined, "BrandLogo-template")}>
      <img src={websiteSettings().branding.logo || "/logo.svg"} width={44} height={44} alt="" />
      <span className="brand-wordmark">
        <span {...websiteElement("BrandLogo-span")}>{websiteText("BrandLogo-span", "text", "Lacuponera")}</span>
        <small {...websiteElement("BrandLogo-small")}>{websiteText("BrandLogo-small", "text", "Digital")}</small>
      </span>
    </Link>
  );
}

const accountRoleLabels: Record<string,string> = {
  host_admin: 'Administrator', host_support: 'Customer support', host_finance: 'Finance operations',
  vendor_owner: 'Store owner', customer: 'Customer'
};

function SignedInAccount({user}: {user: {name: string; email: string; role: string}}) {
  const role = accountRoleLabels[user.role];
  return <div className="container signed-in-account" {...websiteSection("SignedInAccount-template")}>
    <Link to={websiteLink("SignedInAccount-Link", "/account")} {...websiteElement("SignedInAccount-Link")}>
      <UserRound size={15} aria-hidden="true"/>
      <span {...websiteElement("SignedInAccount-span")}>{websiteText("SignedInAccount-span", "text", 'Signed in as {0}', user.name || user.email)}</span>
      {role && <span className="account-role">{t(role)}</span>}
      {user.name && user.name !== user.email && <span className="account-email">{user.email}</span>}
    </Link>
  </div>;
}

function Header(){const s=useShop();const [search,setSearch]=useState(''),[mobile,setMobile]=useState(isWebsitePreview());const headerMenu=websiteMenu('header'),mobileMenu=websiteMenu('mobile')||headerMenu;const count=s.cart.reduce((n:number,i:any)=>n+i.quantity,0);return <><a href="#main" className="skip" {...websiteElement("Header-a-skip", undefined, "Header-template")}>{websiteText("Header-a-skip", "text", "Skip to content")}</a><div className="announcement" {...websiteSection("Header-announcement")}><span {...websiteElement("Header-span")}>{websiteText("Header-span", "text", "Good finds, a little extra joy.")} {s.demo&&<strong {...websiteElement("Header-strong")}>{websiteText("Header-strong", "text", "Take 10% off with WELCOME10")}</strong>}</span><Link to={websiteLink("Header-Link", "/shop")} {...websiteElement("Header-Link")}>{websiteText("Header-Link", "text", "Find your next favorite")} <ArrowRight size={14}/></Link></div><header className="header" {...websiteSection("Header-header")}><div className="container header-main" {...websiteSection("Header-header-main")}><BrandLogo/><form className="search" onSubmit={e=>{e.preventDefault();go(`/shop?q=${encodeURIComponent(search)}`);}}><Search size={19}/><input aria-label={websiteText("Header-input", "aria-label", "Search products and stores")} placeholder={websiteText("Header-input", "placeholder", "Search for a little bit of everything…")} value={search} onChange={e=>setSearch(e.target.value)} {...websiteElement("Header-input")}/><button type="submit" aria-label={websiteText("Header-button", "aria-label", "Search")} {...websiteElement("Header-button")}><ArrowRight size={18}/></button></form><div className="header-actions" {...websiteSection("Header-header-actions")}><WebsiteLanguageSwitcher/><Link to={websiteLink("Header-Link-sell-link", "/sell")} className="sell-link" {...websiteElement("Header-Link-sell-link")}>{websiteText("Header-Link-sell-link", "text", "Start selling")} <ArrowUpRight size={15}/></Link><Link to={websiteLink("Header-Link-2", "/account")} aria-label={websiteText("Header-Link-2", "aria-label", "My account")} {...websiteElement("Header-Link-2")}><UserRound size={21}/></Link><Link to={websiteLink("Header-Link-3", "/wishlist")} aria-label={websiteText("Header-Link-3", "aria-label", "Wishlist, {0} items",s.saved.length)} {...websiteElement("Header-Link-3")}><Heart size={21}/></Link><Link to={websiteLink("Header-Link-bag-link", "/cart")} className="bag-link" aria-label={websiteText("Header-Link-bag-link", "aria-label", "Shopping bag, {0} items",count)} {...websiteElement("Header-Link-bag-link")}><ShoppingBag size={21}/><span>{count}</span></Link><button className="mobile-menu" aria-label={websiteText("Header-button-mobile-menu", "aria-label", "Toggle categories")} onClick={()=>setMobile(!mobile)} {...websiteElement("Header-button-mobile-menu")}><Menu size={22}/></button></div></div><nav className={`container nav ${mobile?'open':''}`} aria-label={websiteText("Header-nav-nav", "aria-label", "Shopping categories")} {...websiteElement("Header-nav-nav", undefined, "Header-nav")}>{(headerMenu||mobileMenu)&&<><div className="website-desktop-menu">{headerMenu&&<><WebsiteMenu items={headerMenu}/>{vendorMenuLink(headerMenu)}</>}</div><div className="website-mobile-menu">{mobileMenu&&<><WebsiteMenu items={mobileMenu}/>{vendorMenuLink(mobileMenu)}</>}</div></>}<div className={`${headerMenu?"website-no-default-desktop":""} ${mobileMenu?"website-no-default-mobile":""}`}><Link to={websiteLink("Header-Link-all-categories", "/shop")} className="all-categories" {...websiteElement("Header-Link-all-categories")}><Menu size={16}/> {websiteText("Header-Link-all-categories", "text", "All categories")} <ChevronDown size={13}/></Link>{s.categories.slice(0,5).map((c:any)=><Link key={c.slug} to={`/shop?category=${c.slug}`}>{categoryTitle(c)}</Link>)}<Link to={websiteLink("Header-Link-4", "/shop?sort=new")} {...websiteElement("Header-Link-4")}>{websiteText("Header-Link-4", "text", "New arrivals")}</Link>{vendorMenuLink()}</div><Link className={`nav-highlight ${headerMenu?"website-no-default-desktop":""} ${mobileMenu||headerMenu?"website-no-default-mobile":""}`} to={websiteLink("Header-Link-nav-highlight", "/shop?sort=price-low")} {...websiteElement("Header-Link-nav-highlight")}>{websiteText("Header-Link-nav-highlight", "text", "The good finds")} <span>↗</span></Link></nav>{s.user&&<SignedInAccount user={s.user}/>}</header></>;}
function Footer(){const [analytics,setAnalytics]=useState(localStorage.getItem('ld_analytics')==='yes');const footerMenu=websiteMenu('footer');return <footer {...websiteSection("Footer-footer")}><div className="container footer-main" {...websiteSection("Footer-footer-main")}><div><BrandLogo/><p {...websiteElement("Footer-p")}>{websiteText("Footer-p", "text", "A world of good finds.")}<br/>{websiteText("Footer-p", "text-1", "A community of great stores.")}</p><div className="social-word" {...websiteElement("Footer-div-social-word")}>{websiteText("Footer-div-social-word", "text", "Thoughtfully chosen. Independently made.")}</div></div>{footerMenu?<div className="website-footer-menu"><WebsiteMenu items={footerMenu}/></div>:<><div><h4 {...websiteElement("Footer-h4")}>{websiteText("Footer-h4", "text", "Explore")}</h4><Link to={websiteLink("Footer-Link", "/shop")} {...websiteElement("Footer-Link")}>{websiteText("Footer-Link", "text", "Shop all")}</Link><Link to={websiteLink("Footer-Link-2", "/shop?sort=new")} {...websiteElement("Footer-Link-2")}>{websiteText("Footer-Link-2", "text", "New arrivals")}</Link><Link to={websiteLink("Footer-Link-3", "/shop?category=home")} {...websiteElement("Footer-Link-3")}>{websiteText("Footer-Link-3", "text", "Home & living")}</Link><Link to={websiteLink("Footer-Link-4", "/wishlist")} {...websiteElement("Footer-Link-4")}>{websiteText("Footer-Link-4", "text", "Your wishlist")}</Link></div><div><h4 {...websiteElement("Footer-h4-2")}>{websiteText("Footer-h4-2", "text", "Here to help")}</h4><Link to={websiteLink("Footer-Link-5", "/support")} {...websiteElement("Footer-Link-5")}>{websiteText("Footer-Link-5", "text", "Help & support")}</Link><Link to={websiteLink("Footer-Link-6", "/account")} {...websiteElement("Footer-Link-6")}>{websiteText("Footer-Link-6", "text", "Your orders")}</Link><Link to={websiteLink("Footer-Link-7", "/policies")} {...websiteElement("Footer-Link-7")}>{websiteText("Footer-Link-7", "text", "Shipping & returns")}</Link><Link to={websiteLink("Footer-Link-8", "/policies")} {...websiteElement("Footer-Link-8")}>{websiteText("Footer-Link-8", "text", "Privacy & terms")}</Link></div><div><h4 {...websiteElement("Footer-h4-3")}>{websiteText("Footer-h4-3", "text", "Grow with us")}</h4><Link to={websiteLink("Footer-Link-9", "/sell")} {...websiteElement("Footer-Link-9")}>{websiteText("Footer-Link-9", "text", "Become a seller")}</Link><Link to={websiteLink("Footer-Link-10", "/vendor")} {...websiteElement("Footer-Link-10")}>{websiteText("Footer-Link-10", "text", "Seller workspace")}</Link><Link to={websiteLink("Footer-Link-11", "/about")} {...websiteElement("Footer-Link-11")}>{websiteText("Footer-Link-11", "text", "Our story")}</Link><Link to={websiteLink("Footer-Link-12", "/admin")} {...websiteElement("Footer-Link-12")}>{websiteText("Footer-Link-12", "text", "Host workspace")}</Link></div></>}</div><div className="container footer-bottom" {...websiteSection("Footer-footer-bottom")}><label className="checkbox" {...websiteElement("Footer-label-checkbox")}><input type="checkbox" checked={analytics} onChange={e=>{setAnalytics(e.target.checked);localStorage.setItem('ld_analytics',e.target.checked?'yes':'no');}}/>{websiteText("Footer-label-checkbox", "text", "Allow anonymous shopping analytics")}</label><span {...websiteElement("Footer-span")}>© {new Date().getFullYear()} {websiteText("Footer-span", "text", "Lacuponera Digital. Good things, all together.")}</span><span {...websiteElement("Footer-span-2")}><Globe size={14}/> {websiteText("Footer-span-2", "text", "{0} · USD", t(document.documentElement.lang==="es"?"Spanish":"English"))} <LockKeyhole size={13}/> {websiteText("Footer-span-2", "text-1", "Secure checkout")}</span></div></footer>;}
function Home(){const s=useShop(),[products,setProducts]=useState<any[]>([]);useEffect(()=>{api('/products').then(r=>setProducts(r.items)).catch(e=>s.notify(e.message));},[]);return <div className="container home" {...websiteSection("Home-template")}><div className="welcome-row"><span {...websiteElement("Home-span")}>{websiteText("Home-span", "text", "INDEPENDENT STORES. EVERYDAY DISCOVERIES.")}</span><span {...websiteElement("Home-span-2")}>{websiteText("Home-span-2", "text", "Find something that feels like you")} <span>✦</span></span></div><section className="hero-grid" {...websiteSection("Home-section")}><div className="hero-main"><img src={websiteImage("Home-img", "https://images.unsplash.com/photo-1600210492486-724fe5c67fb0?auto=format&fit=crop&w=1600&q=90")} alt={websiteText("Home-img", "alt", "A thoughtfully styled living room with natural textures and warm light")} fetchPriority="high" {...websiteElement("Home-img")}/><div className="hero-copy"><div className="eyebrow" {...websiteElement("Home-div-eyebrow")}>{websiteText("Home-div-eyebrow", "text", "A LITTLE DISCOVERY GOES A LONG WAY")}</div><h1 {...websiteElement("Home-h1")}>{websiteText("Home-h1", "text", "Discover great stores.")}<br/>{websiteText("Home-h1", "text-1", "Shop everything")}<br/>{websiteText("Home-h1", "text-2", "in one place.")}</h1><p {...websiteElement("Home-p")}>{websiteText("Home-p", "text", "From everyday essentials to unexpected favorites.")}<br/>{websiteText("Home-p", "text-1", "Good things from stores you’ll love.")}</p><Link to={websiteLink("Home-Link-btn", "/shop")} className="btn cream" {...websiteElement("Home-Link-btn")}>{websiteText("Home-Link-btn", "text", "Explore the marketplace")} <ArrowRight size={17}/></Link><div className="hero-foot" {...websiteElement("Home-div-hero-foot")}><span>✦</span> {websiteText("Home-div-hero-foot", "text", "Curated finds. Independent minds.")}</div></div><span className="hero-caption" {...websiteElement("Home-span-hero-caption")}>{websiteText("Home-span-hero-caption", "text", "MADE FOR EVERYDAY LIVING")}</span></div><div className="hero-side"><Link to={websiteLink("Home-Link-promo", "/shop?category=home")} className="promo home-promo" {...websiteElement("Home-Link-promo")}><img src={websiteImage("Home-img-2", "https://images.unsplash.com/photo-1600210492493-0946911123ea?auto=format&fit=crop&w=650&q=85")} alt={websiteText("Home-img-2", "alt", "Natural materials and considered home furnishings")} {...websiteElement("Home-img-2")}/><div><span className="eyebrow" {...websiteElement("Home-span-eyebrow")}>{websiteText("Home-span-eyebrow", "text", "THE SLOW LIVING EDIT")}</span><h2 {...websiteElement("Home-h2")}>{websiteText("Home-h2", "text", "Make room")}<br/>{websiteText("Home-h2", "text-1", "for beautiful.")}</h2><span className="text-link" {...websiteElement("Home-span-text-link")}>{websiteText("Home-span-text-link", "text", "Shop home & living")} <ArrowUpRight size={16}/></span></div></Link><Link to={websiteLink("Home-Link-promo-2", "/shop?category=accessories")} className="promo style-promo" {...websiteElement("Home-Link-promo-2")}><img src={websiteImage("Home-img-3", "https://images.unsplash.com/photo-1548036328-c9fa89d128fa?auto=format&fit=crop&w=600&q=85")} alt={websiteText("Home-img-3", "alt", "A timeless leather handbag")} {...websiteElement("Home-img-3")}/><div><span className="eyebrow" {...websiteElement("Home-span-eyebrow-2")}>{websiteText("Home-span-eyebrow-2", "text", "SMALL DETAILS, BIG FEELING")}</span><h2 {...websiteElement("Home-h2-2")}>{websiteText("Home-h2-2", "text", "Your everyday.")}<br/>{websiteText("Home-h2-2", "text-1", "Elevated.")}</h2><span className="text-link" {...websiteElement("Home-span-text-link-2")}>{websiteText("Home-span-text-link-2", "text", "Discover accessories")} <ArrowUpRight size={16}/></span></div></Link></div></section><div className="benefits"><span {...websiteElement("Home-span-3")}><Store/>{websiteText("Home-span-3", "text", "Independent stores, all in one place")}</span><span {...websiteElement("Home-span-4")}><ShieldCheck/>{websiteText("Home-span-4", "text", "Thoughtful finds from approved sellers")}</span><span {...websiteElement("Home-span-5")}><Truck/>{websiteText("Home-span-5", "text", "Delivery options from every store")}</span><span {...websiteElement("Home-span-6")}><Heart/>{websiteText("Home-span-6", "text", "Small businesses. Big possibilities.")}</span></div><section className="section" {...websiteSection("Home-section-2")}><SectionHead tag={websiteText("Home-SectionHead", "tag", "A WORLD OF POSSIBILITIES")} title={websiteText("Home-SectionHead", "title", "A little something for every side of you.")} link={websiteText("Home-SectionHead", "link", "Explore all categories")} to={websiteLink("Home-SectionHead", "/shop")} {...websiteElement("Home-SectionHead")}/><div className="category-grid" {...websiteSection("Home-category-grid")}>{s.categories.map((c:any)=><Link to={`/shop?category=${c.slug}`} key={c.slug} className="category-card"><div><img src={websiteImage("Home-img-4", c.image)} alt={categoryTitle(c)} loading="lazy" {...websiteElement("Home-img-4")}/></div><h3>{categoryTitle(c)} <ArrowUpRight size={16}/></h3></Link>)}</div></section><section className="section" {...websiteSection("Home-section-3")}><SectionHead tag={websiteText("Home-SectionHead-2", "tag", "WORTH A SECOND LOOK")} title={websiteText("Home-SectionHead-2", "title", "Your next favorite is right here.")} link={websiteText("Home-SectionHead-2", "link", "Shop all finds")} to={websiteLink("Home-SectionHead-2", "/shop")} {...websiteElement("Home-SectionHead-2")}/><div className="tab-row"><span className="active" {...websiteElement("Home-span-active")}>{websiteText("Home-span-active", "text", "Featured finds")}</span><Link to={websiteLink("Home-Link", "/shop?sort=new")} {...websiteElement("Home-Link")}>{websiteText("Home-Link", "text", "Just landed")}</Link><Link to={websiteLink("Home-Link-2", "/shop?sort=price-low")} {...websiteElement("Home-Link-2")}>{websiteText("Home-Link-2", "text", "Little luxuries")}</Link><span className="tab-note" {...websiteElement("Home-span-tab-note")}>{websiteText("Home-span-tab-note", "text", "Good taste. Great discoveries.")}</span></div><div className="product-grid" {...websiteSection("Home-product-grid")}>{products.slice(0,8).map(p=><ProductCard key={p.id} product={p}/>)}</div></section><PopularProducts/><RecentlyViewedProducts key={s.user?.id??'guest'} userId={s.user?.id}/><HomeFavorites saved={s.saved}/><HomeCategoryProducts categories={s.categories}/><section className="seller-feature vendor-directory-callout" {...websiteSection("Home-section-4")}><div><span className="eyebrow" {...websiteElement("Home-span-eyebrow-3")}>{websiteText("Home-span-eyebrow-3", "text", "REAL PEOPLE. REALLY GOOD THINGS.")}</span><h2 {...websiteElement("Home-h2-3")}>{websiteText("Home-h2-3", "text", "Meet the stores")}<br/>{websiteText("Home-h2-3", "text-1", "behind your favorites.")}</h2><p {...websiteElement("Home-p-2")}>{websiteText("Home-p-2", "text", "Small businesses with big ideas. Discover the makers,")}<br/>{websiteText("Home-p-2", "text-1", "curators, and independent minds behind the finds.")}</p></div><Link className="text-link" to={websiteLink("Home-Link-text-link", "/stores")} {...websiteElement("Home-Link-text-link")}>{websiteText("Home-Link-text-link", "text", "Find your kind of store")} <ArrowRight size={18}/></Link></section><section className="seasonal" {...websiteSection("Home-section-5")}><div className="seasonal-art"><img src={websiteImage("Home-img-6", "https://images.unsplash.com/photo-1618221195710-dd6b41faaea6?auto=format&fit=crop&w=1000&q=85")} alt={websiteText("Home-img-6", "alt", "A calm, sunlit interior")} loading="lazy" {...websiteElement("Home-img-6")}/></div><div><span className="eyebrow" {...websiteElement("Home-span-eyebrow-4")}>{websiteText("Home-span-eyebrow-4", "text", "THE FEEL-GOOD COLLECTION")}</span><h2 {...websiteElement("Home-h2-4")}>{websiteText("Home-h2-4", "text", "Little changes.")}<br/>{websiteText("Home-h2-4", "text-1", "A whole new feeling.")}</h2><p {...websiteElement("Home-p-3")}>{websiteText("Home-p-3", "text", "Bring a fresh perspective to your everyday.")}<br/>{websiteText("Home-p-3", "text-1", "Explore considered pieces for a life well lived.")}</p><Link to={websiteLink("Home-Link-btn-2", "/shop?category=home")} className="btn" {...websiteElement("Home-Link-btn-2")}>{websiteText("Home-Link-btn-2", "text", "Find your fresh start")} <ArrowRight size={17}/></Link></div><span className="seasonal-stamp" {...websiteElement("Home-span-seasonal-stamp")}>{websiteText("Home-span-seasonal-stamp", "text", "GOOD")}<br/>{websiteText("Home-span-seasonal-stamp", "text-1", "THINGS")}<br/>{websiteText("Home-span-seasonal-stamp", "text-2", "AHEAD ↗")}</span></section>{s.banners.map((b:any)=><Link className="managed-banner" to={b.href} key={b.id}><picture><source media="(max-width:600px)" srcSet={b.mobileImage||b.image}/><img src={websiteImage("Home-img-7", b.image)} alt={b.alt} {...websiteElement("Home-img-7")}/></picture><h2>{b.title}</h2></Link>)}<section className="trust-section" {...websiteSection("Home-section-6")}><div><ShieldCheck/><h3 {...websiteElement("Home-h3")}>{websiteText("Home-h3", "text", "Shop with confidence")}</h3><p {...websiteElement("Home-p-4")}>{websiteText("Home-p-4", "text", "Clear seller details, transparent totals,")}<br/>{websiteText("Home-p-4", "text-1", "and order updates in one place.")}</p></div><div><Leaf/><h3 {...websiteElement("Home-h3-2")}>{websiteText("Home-h3-2", "text", "A more thoughtful kind of shopping")}</h3><p {...websiteElement("Home-p-5")}>{websiteText("Home-p-5", "text", "Discover independent businesses")}<br/>{websiteText("Home-p-5", "text-1", "and the things they love to make.")}</p></div><div><Mail/><h3 {...websiteElement("Home-h3-3")}>{websiteText("Home-h3-3", "text", "A little help, whenever you need it")}</h3><p {...websiteElement("Home-p-6")}>{websiteText("Home-p-6", "text", "From first browse to your doorstep.")}<br/><Link to={websiteLink("Home-Link-3", "/support")} {...websiteElement("Home-Link-3")}>{websiteText("Home-Link-3", "text", "We’re here for you")} <ArrowRight size={13}/></Link></p></div></section></div>;}
function SectionHead({tag,title,link,to,...attributes}:{tag:string;title:string;link:string;to:string;[key:string]:any}){return <div className="section-head" {...attributes}><div><span className="eyebrow muted">{tag}</span><h2>{title}</h2></div><Link className="text-link" to={to}>{link}<ArrowRight size={17}/></Link></div>;}
export function ProductCard({product:p}:{product:any}) {
 const s=useShop();
 const [busy,setBusy]=useState(false);
 const copy=listingCopy(p);
 const price=p.variants[0];
 const available=p.variants.find((variant:any)=>variant.available>0);
 const checkoutAvailable=listingCheckoutAvailable(s,p);
 const canAdd=Boolean(available&&(!copy.preview||s.demoCheckout));
 const canBuy=canAdd&&checkoutAvailable;
 const needsOptions=p.variants.length>1||p.itemType==='rental';
 const href=`/product/${p.id}`;
 const addLabel=websiteText("ProductCard-add-cart","aria-label","Add {0} to cart",copy.name);
 const buyLabel=s.demoCheckout?t('Try demo checkout for {0}',copy.name):websiteText("ProductCard-buy-now","aria-label","Buy {0} now",copy.name);
 const addText=websiteText("ProductCard-add-cart","text","Add to cart");
 const buyText=s.demoCheckout?t('Try demo checkout'):websiteText("ProductCard-buy-now","text","Buy now");

 async function purchase(buyNow:boolean) {
  setBusy(true);
  try {
   await s.add(available.id);
   if (buyNow) await s.openCheckout(available.id);
  } catch(e:any) {
   s.notify(e.message);
  } finally {
   setBusy(false);
  }
 }

 return <article className="product-card" {...websiteSection("ProductCard-article")}>
  <div className="product-image">
   <Link className="product-photo" to={href}>
    <img src={websiteImage("ProductCard-img",p.cover||p.image||'/logo.svg')} alt={copy.name} loading="lazy" {...websiteElement("ProductCard-img")}/>
   </Link>
   {copy.preview?<span className="product-badge" {...websiteElement("ProductCard-span-product-badge")}>
    {s.demoCheckout?t('Demo sample'):websiteText("ProductCard-span-product-badge","text","Catalog preview")}
   </span>:!available?<span className="product-badge" {...websiteElement("ProductCard-span-product-badge-4")}>
    {websiteText("ProductCard-span-product-badge-4","text","Out of stock")}
   </span>:!checkoutAvailable?<span className="product-badge" {...websiteElement("ProductCard-checkout-unavailable")}>
    {websiteText("ProductCard-checkout-unavailable","text","Checkout unavailable")}
   </span>:p.promoted?<span className="product-badge" {...websiteElement("ProductCard-span-product-badge-2")}>
    {websiteText("ProductCard-span-product-badge-2","text","Promoted")}
   </span>:price?.regularPrice&&Number(price.regularPrice)>Number(price.price)?<span className="product-badge" {...websiteElement("ProductCard-span-product-badge-3")}>
    {websiteText("ProductCard-span-product-badge-3","text","A good find")}
   </span>:null}
   <button type="button" className={`favorite ${s.saved.includes(p.id)?'saved':''}`}
    aria-label={t(s.saved.includes(p.id)?'Remove {0} from wishlist':'Save {0} to wishlist',copy.name)}
    onClick={()=>s.toggleSaved(p.id).catch((e:any)=>s.notify(e.message))}>
    <Heart size={17} fill={s.saved.includes(p.id)?'currentColor':'none'}/>
   </button>
   <div className="quick-add card-purchase">
    {canAdd&&needsOptions?<Link to={href+'?purchase=cart'} aria-label={addLabel} {...websiteElement("ProductCard-add-cart")}>{addText}</Link>:
     <button type="button" disabled={!canAdd||busy} aria-label={addLabel} onClick={()=>void purchase(false)} {...websiteElement("ProductCard-add-cart")}>{addText}</button>}
    {canBuy&&needsOptions?<Link to={href+'?purchase=buy'} className="card-buy-now" aria-label={buyLabel} {...websiteElement("ProductCard-buy-now")}>{buyText}</Link>:
     <button type="button" className="card-buy-now" disabled={!canBuy||busy} aria-label={buyLabel} onClick={()=>void purchase(true)} {...websiteElement("ProductCard-buy-now")}>{buyText}</button>}
   </div>
  </div>
  <Link className="seller-label" to={`/store/${p.vendorSlug}`}>{p.vendorName}</Link>
  {p.itemType==='service'&&<span className="listing-card-type" {...websiteElement("ProductCard-span-listing-card-type")}>{websiteText("ProductCard-span-listing-card-type","text","Service")}</span>}
  {p.itemType==='digital'&&<span className="listing-card-type" {...websiteElement("ProductCard-span-listing-card-type-2")}>{websiteText("ProductCard-span-listing-card-type-2","text","Digital download")}</span>}
  {p.itemType==='rental'&&<span className="listing-card-type" {...websiteElement("ProductCard-span-listing-card-type-3")}>{websiteText("ProductCard-span-listing-card-type-3","text","Rental")}</span>}
  <Link className="product-name" to={href}>{copy.name}</Link>
  <div className="price-row">
   <strong>{money(price?.price,p.currency)}{p.itemType==='rental'&&p.data.rental&&<> / {rentalUnit(p.data.rental.unit)}</>}</strong>
   {price?.regularPrice&&Number(price.regularPrice)>Number(price.price)&&<del>{money(price.regularPrice,p.currency)}</del>}
   {p.rating&&<span className="rating"><Star size={12} fill="currentColor"/>{Number(p.rating).toFixed(1)}</span>}
  </div>
 </article>;
}
function Shop({query}:{query:URLSearchParams}) {
 const s=useShop(), [data,setData]=useState<any>(null), [error,setError]=useState('');
 const configuredSize=websiteSettings().shopPageSize;
 const pageSize=isShopPageSize(configuredSize)?configuredSize:shopPageSizeMin;
 const productQuery=new URLSearchParams(query);
 productQuery.set('pageSize',String(pageSize));
 const requestQuery=productQuery.toString();
 useEffect(()=>{
  let active=true;
  setData(null);
  setError('');
  api(`/products?${requestQuery}`).then(result=>{if(active)setData(result);})
    .catch(error=>{if(active)setError(error.message);});
  return ()=>{active=false;};
 },[requestQuery]);
 const update=(key:string,value:string)=>{const next=new URLSearchParams(query);if(value)next.set(key,value);else next.delete(key);if(key!=='page')next.delete('page');go(`/shop?${next}`);};return <div className="container page" {...websiteSection("Shop-page")}><div className="breadcrumb" {...websiteElement("Shop-div-breadcrumb", undefined, "Shop-breadcrumb")}><Link to={websiteLink("Shop-Link", "/")} {...websiteElement("Shop-Link")}>{websiteText("Shop-Link", "text", "Home")}</Link><ChevronRight size={13}/>{websiteText("Shop-div-breadcrumb", "text", "Discover")}</div><span className="eyebrow muted" {...websiteElement("Shop-span-eyebrow")}>{websiteText("Shop-span-eyebrow", "text", "GOOD FINDS, ALL TOGETHER")}</span><h1 {...websiteElement("Shop-h1")}>{query.get('q')?websiteText("Shop-h1", "text", "Results for “{0}”",query.get('q')):t(s.categories.find((c:any)=>c.slug===query.get('category'))?.name||'Explore the marketplace')}</h1><p className="lead" {...websiteElement("Shop-p-lead")}>{websiteText("Shop-p-lead", "text", "Thoughtful things, from stores with a story.")}</p><div className="catalog-layout" {...websiteSection("Shop-catalog-layout")}><aside className="filters" {...websiteSection("Shop-aside")}><h3 {...websiteElement("Shop-h3")}><SlidersHorizontal size={17}/> {websiteText("Shop-h3", "text", "Make it your kind of find")}</h3><label {...websiteElement("Shop-label")}>{websiteText("Shop-label", "text", "Category")}<select value={query.get('category')||''} onChange={e=>update('category',e.target.value)}><option value="" {...websiteElement("Shop-option")}>{websiteText("Shop-option", "text", "All categories")}</option>{s.categories.map((c:any)=><option key={c.slug} value={c.slug}>{categoryTitle(c)}</option>)}</select></label><label {...websiteElement("Shop-label-2")}>{websiteText("Shop-label-2", "text", "Listing type")}<select value={query.get('itemType')||''} onChange={e=>update('itemType',e.target.value)}><option value="" {...websiteElement("Shop-option-2")}>{websiteText("Shop-option-2", "text", "All listing types")}</option><option value="physical" {...websiteElement("Shop-option-3")}>{websiteText("Shop-option-3", "text", "Physical items")}</option><option value="service" {...websiteElement("Shop-option-4")}>{websiteText("Shop-option-4", "text", "Services")}</option><option value="digital" {...websiteElement("Shop-option-5")}>{websiteText("Shop-option-5", "text", "Digital downloads")}</option><option value="rental" {...websiteElement("Shop-option-6")}>{websiteText("Shop-option-6", "text", "Rentals")}</option></select></label><label {...websiteElement("Shop-label-3")}>{websiteText("Shop-label-3", "text", "Store")}<select value={query.get('vendor')||''} onChange={e=>update('vendor',e.target.value)}><option value="" {...websiteElement("Shop-option-7")}>{websiteText("Shop-option-7", "text", "All stores")}</option>{s.vendors.map((v:any)=><option key={v.id} value={v.slug}>{v.name}</option>)}</select></label><div className="field-pair"><Field label={websiteText("Shop-Field", "label", "Min price")} type="number" min="0" defaultValue={query.get('min')||''} onBlur={(e:any)=>update('min',e.target.value)} {...websiteElement("Shop-Field")}/><Field label={websiteText("Shop-Field-2", "label", "Max price")} type="number" min="0" defaultValue={query.get('max')||''} onBlur={(e:any)=>update('max',e.target.value)} {...websiteElement("Shop-Field-2")}/></div><label className="checkbox" {...websiteElement("Shop-label-checkbox")}><input type="checkbox" checked={query.get('availability')==='in-stock'} onChange={e=>update('availability',e.target.checked?'in-stock':'')}/>{websiteText("Shop-label-checkbox", "text", "Available only")}</label><button className="text-link" onClick={()=>go('/shop')} {...websiteElement("Shop-button-text-link")}>{websiteText("Shop-button-text-link", "text", "Clear filters")} <X size={14}/></button></aside><div className="catalog-results"><div className="results-bar"><span {...websiteElement("Shop-span")}>{data?websiteText("Shop-span", "text", "{0} good finds",data.total):websiteText("Shop-span", "text-1", "Finding your favorites…")}</span><label {...websiteElement("Shop-label-4")}>{websiteText("Shop-label-4", "text", "Sort by")} <select value={query.get('sort')||'featured'} onChange={e=>update('sort',e.target.value)}><option value="featured" {...websiteElement("Shop-option-8")}>{websiteText("Shop-option-8", "text", "Featured")}</option><option value="new" {...websiteElement("Shop-option-9")}>{websiteText("Shop-option-9", "text", "Newest")}</option><option value="price-low" {...websiteElement("Shop-option-10")}>{websiteText("Shop-option-10", "text", "Price: low to high")}</option><option value="price-high" {...websiteElement("Shop-option-11")}>{websiteText("Shop-option-11", "text", "Price: high to low")}</option></select></label></div><ErrorBox error={error}/>{data?.items.length===0?<Empty title={websiteText("Shop-Empty", "title", "No finds just yet")} {...websiteElement("Shop-Empty")}><p {...websiteElement("Shop-p")}>{websiteText("Shop-p", "text", "Try a different search or clear a filter.")}</p><Link className="btn" to={websiteLink("Shop-Link-btn", "/shop")} {...websiteElement("Shop-Link-btn")}>{websiteText("Shop-Link-btn", "text", "Explore all products")}</Link></Empty>:<div className="product-grid three" {...websiteSection("Shop-product-grid")}>{data?.items.map((p:any)=><ProductCard key={p.id} product={p}/>)}</div>}{data?.pages>1&&<div className="pagination">{Array.from({length:data.pages},(_,i)=><button className={data.page===i+1?'active':''} onClick={()=>update('page',String(i+1))} key={i} {...websiteSection("Shop-page-2")}>{i+1}</button>)}</div>}</div></div></div>;}
function Product({productId,purchase}:{productId:string;purchase:string|null}){const s=useShop(),purchaseOptions=useRef<HTMLDivElement>(null),[busy,setBusy]=useState(false),[p,setP]=useState<any>(null),[variant,setVariant]=useState(''),[rentalStart,setRentalStart]=useState(''),[rentalDuration,setRentalDuration]=useState(1),[qty,setQty]=useState(1),[error,setError]=useState(''),[related,setRelated]=useState<any[]>([]);useEffect(()=>{api(`/products/${productId}`).then(p=>{setP(p);setVariant(p.variants.find((option:any)=>option.available>0)?.id||p.variants[0]?.id||'');setQty(1);setRentalStart('');setRentalDuration(p.data.rental?.minDuration||1);document.title=`${listingCopy(p).name} · ${p.vendorName} | Lacuponera Digital`;api(`/products?category=${encodeURIComponent(p.category)}`).then(r=>setRelated(r.items.filter((r:any)=>r.id!==p.id).slice(0,4))).catch(()=>{});}).catch(e=>setError(e.message));},[productId]);
 useEffect(()=>{
  if (!p?.id || isWebsitePreview()) return;
  recordProductView(p.id,s.user?.id);
  if (localStorage.getItem('ld_analytics')==='yes') {
   api('/analytics/event',{kind:'product_view',productId:p.id,consent:true}).catch(()=>{});
  }
 },[p?.id,s.user?.id]);
 useEffect(()=>{
  if ((purchase==='cart'||purchase==='buy')&&p?.id) purchaseOptions.current?.focus();
 },[purchase,p?.id]);
 if(!p)return <div className="container page" {...websiteSection("Product-page")}><ErrorBox error={error}/>{!error&&<LoaderCircle className="spin"/>}</div>;const copy=listingCopy(p);const v=p.variants.find((v:any)=>v.id===variant)||p.variants[0]||{available:0};const rental=p.itemType==='rental'?p.data.rental:null;const validRental=rental&&Date.parse(rentalStart)>Date.now()&&Number.isInteger(rentalDuration)&&rentalDuration>=rental.minDuration&&rentalDuration<=rental.maxDuration;
 const canAdd=Boolean((!copy.preview||s.demoCheckout)&&v.available>=qty&&(p.itemType!=='rental'||validRental));
 const checkoutAvailable=listingCheckoutAvailable(s,p);
 const canBuy=canAdd&&checkoutAvailable;
 async function submitPurchase(buyNow:boolean) {
  setError('');
  setBusy(true);
  try {
   const period=rental&&validRental?{startsAt:new Date(rentalStart).toISOString(),unit:rental.unit,duration:rentalDuration}:undefined;
   await s.add(v.id,qty,period,!rental);
   if (buyNow) await s.openCheckout(v.id);
  } catch(e:any) { setError(e.message); }
  finally { setBusy(false); }
 }
 return <div className="container page" {...websiteSection("Product-page-2")}><div className="breadcrumb" {...websiteSection("Product-breadcrumb")}><Link to={websiteLink("Product-Link", "/")} {...websiteElement("Product-Link")}>{websiteText("Product-Link", "text", "Home")}</Link><ChevronRight size={13}/><Link to={`/shop?category=${p.category}`}>{categoryTitle(s.categories.find((category:any)=>category.slug===p.category)||{name:p.category})}</Link><ChevronRight size={13}/>{copy.name}</div><div className="product-detail" {...websiteSection("Product-product-detail")}><ListingGallery key={v.id} section={websiteSection("Product-Listing-gallery")} items={p.media||[]} preferred={v.image} name={copy.name}/>
        <div className="detail-copy" {...websiteSection("Product-detail-copy")}><Link className="eyebrow muted" to={`/store/${p.vendorSlug}`}><Store size={15}/>{p.vendorName} <ArrowUpRight size={15}/></Link><h1>{copy.name}</h1>{p.itemType!=='physical'&&<p className="muted" {...websiteElement("Product-p-muted")}>{p.itemType==='service'?websiteText("Product-p-muted", "text", "Service"):p.itemType==='rental'?websiteText("Product-p-muted", "text-1", "Rental"):websiteText("Product-p-muted", "text-2", "Digital download")}</p>}{p.rating&&<p {...websiteElement("Product-p")}><Star size={16} fill="currentColor"/> {Number(p.rating).toFixed(1)} · {p.reviewCount} {websiteText("Product-p", "text", "verified purchase reviews")}</p>}<div className="detail-price">{money(v.price,p.currency)}{rental&&<> / {rentalUnit(rental.unit)}</>} {v.regularPrice&&<del>{money(v.regularPrice,p.currency)}</del>}<small>{p.currency}</small></div><p className="description">{copy.description}</p><div ref={purchaseOptions} tabIndex={-1} className="purchase-options"><label className="field"><span {...websiteElement("Product-span")}>{websiteText("Product-span", "text", "Choose your option")}</span><select value={variant} onChange={e=>{setVariant(e.target.value);setQty(1);}}>{p.variants.map((v:any)=><option key={v.id} value={v.id} {...websiteElement("Product-option")}>{variantLabel(p,v)} {v.available===0?websiteText("Product-option", "text", "— unavailable"):''}</option>)}</select></label><p className={v.available?'stock':'muted'} {...websiteElement("Product-p-available")}>{copy.preview?(s.demoCheckout?t("Demo sample"):websiteText("Product-p-available", "text", 'Catalog preview')):v.available?(p.itemType==='digital'?websiteText("Product-p-available", "text-1", "Available after payment"):p.itemType==='service'||rental?websiteText("Product-p-available", "text-2", "{0} available to book",v.available):websiteText("Product-p-available", "text-3", "{0} in stock",v.available)):websiteText("Product-p-available", "text-4", "Currently unavailable")}</p></div>{rental&&<div className="rental-choices">
    <Field label={websiteText("Product-Field", "label", "Rental start (your local time)")} type="datetime-local" min={localDateTime(new Date())} value={rentalStart} onChange={(e:any)=>setRentalStart(e.target.value)} {...websiteElement("Product-Field")}/>
    <Field label={websiteText("Product-Field-2", "label", "Duration ({0})",rentalUnit(rental.unit,2))} type="number" min={rental.minDuration} max={rental.maxDuration} step={1}
      value={rentalDuration||''} onChange={(e:any)=>setRentalDuration(Number(e.target.value))} {...websiteElement("Product-Field-2")}/>
    <p className="small muted" {...websiteElement("Product-p-small")}>{rental.minDuration}–{rental.maxDuration} {rental.unit}{websiteText("Product-p-small", "text", "s allowed")}</p>
    {validRental&&<p {...websiteElement("Product-p-2")}><strong>{money(Number(v.price)*rentalDuration*qty,p.currency)}</strong> {websiteText("Product-p-2", "text", "before discounts and taxes")}</p>}
  </div>}{copy.preview&&<p className="muted" {...websiteElement("Product-p-muted-2")}>{s.demoCheckout?t("Use this sample listing to try demo checkout."):websiteText("Product-p-muted-2", "text", "This sample listing is available for browsing only.")}</p>}
  {!copy.preview&&v.available>0&&!checkoutAvailable&&<p className="muted small">{t("You can add this item to your cart. Checkout is currently unavailable.")}</p>}
  <div className="buy-row"><div className="quantity"><button aria-label={websiteText("Product-button", "aria-label", "Decrease quantity")} disabled={qty<=1} onClick={()=>setQty(qty-1)} {...websiteElement("Product-button")}><Minus size={14}/></button><span>{qty}</span><button aria-label={websiteText("Product-button-2", "aria-label", "Increase quantity")} disabled={qty>=v.available||qty>=99} onClick={()=>setQty(qty+1)} {...websiteElement("Product-button-2")}><Plus size={14}/></button></div><button type="button" className={purchase==='buy'?'btn secondary':'btn'} disabled={!canAdd||busy}
    onClick={()=>void submitPurchase(false)} {...websiteElement("Product-button-btn")}>
    <ShoppingBag size={18}/> {websiteText("Product-button-btn","text-1","Add to cart")}
   </button>
   <button type="button" className={purchase==='buy'?'btn':'btn secondary'} disabled={!canBuy||busy}
    onClick={()=>void submitPurchase(true)} {...websiteElement("Product-buy-now")}>
    {s.demoCheckout?t('Try demo checkout'):websiteText("Product-buy-now","text","Buy now")} <ArrowRight size={17}/>
   </button><button className="icon-btn" aria-label={websiteText("Product-button-icon-btn", "aria-label", "Save to wishlist")} onClick={()=>s.toggleSaved(p.id).catch((e:any)=>s.notify(e.message))} {...websiteElement("Product-button-icon-btn")}><Heart fill={s.saved.includes(p.id)?'currentColor':'none'}/></button></div><ErrorBox error={error}/><div className="detail-perks" {...websiteSection("Product-detail-perks")}>{p.itemType==='digital'?<p {...websiteElement("Product-p-3")}><Package/> {websiteText("Product-p-3", "text", "Download the file from your order after payment.")}</p>:p.itemType==='service'?<p {...websiteElement("Product-p-4")}><Package/> {websiteText("Product-p-4", "text", "The seller will contact you to arrange your service")}{copy.processingTime?` (${p.data.processingTime})`:''}.</p>:rental?<p {...websiteElement("Product-p-5")}><Package/> {websiteText("Product-p-5", "text", "The seller will arrange pickup and return with you.")}</p>:<><p {...websiteElement("Product-p-6")}><Truck/> {websiteText("Product-p-6", "text", "Processing:")} {p.data.processingTime||websiteText("Product-p-6", "text-1", "1–3 business days")}</p><p {...websiteElement("Product-p-7")}><Package/> {websiteText("Product-p-7", "text", "Delivery costs and estimates shown at checkout.")}</p></>}<p {...websiteElement("Product-p-8")}><ShieldCheck/> {copy.returnPolicy||(p.itemType==='physical'?websiteText("Product-p-8", "text", "Returns within 30 days. Contact the seller before returning."):websiteText("Product-p-8", "text-1", "Contact the seller for refund terms."))}</p></div><Link className="text-link" to={`/store/${p.vendorSlug}`} {...websiteElement("Product-Link-text-link")}>{websiteText("Product-Link-text-link", "text", "Get to know")} {p.vendorName} <ArrowRight size={16}/></Link></div></div><section className="section" {...websiteSection("Product-section")}><h2 {...websiteElement("Product-h2")}>{websiteText("Product-h2", "text", "From people who made it theirs.")}</h2>{p.reviews.length?p.reviews.map((r:any,i:number)=><div className="review" key={i}><strong>{r.name}</strong><span {...websiteElement("Product-span-2")}>{'★'.repeat(r.rating)} {websiteText("Product-span-2", "text", "· Verified purchase")}</span><p>{r.body}</p></div>):<p className="muted" {...websiteElement("Product-p-muted-3")}>{websiteText("Product-p-muted-3", "text", "No reviews yet. Verified buyers can leave a review from their order page.")}</p>}</section><section className="section" {...websiteSection("Product-section-2")}><SectionHead tag={websiteText("Product-SectionHead", "tag", "KEEP EXPLORING")} title={websiteText("Product-SectionHead", "title", "A few more things you might love.")} link={websiteText("Product-SectionHead", "link", "Shop more")} to={websiteLink("Product-SectionHead", "/shop")} {...websiteElement("Product-SectionHead")}/><div className="product-grid" {...websiteSection("Product-product-grid")}>{related.map(p=><ProductCard key={p.id} product={p}/>)}</div></section></div>;}
function StorePage({slug}:{slug:string}){const [v,setV]=useState<any>(null),[error,setError]=useState('');useEffect(()=>{api(`/stores/${slug}`).then(setV).catch(e=>setError(e.message));},[slug]);if(!v)return <div className="container page" {...websiteSection("StorePage-page")}><ErrorBox error={error}/></div>;const copy=listingCopy(v);return <div className="container page" {...websiteSection("StorePage-page-2")}><div className="store-hero"  {...websiteSection("StorePage-store-hero", {backgroundColor:v.theme.accent||'var(--brand-button)'})}>{v.theme.banner&&<img src={websiteImage("StorePage-img", v.theme.banner)} alt={websiteText("StorePage-img", "alt", "{0} store",v.name)} {...websiteElement("StorePage-img")}/>}<div><span className="eyebrow" {...websiteElement("StorePage-span-eyebrow")}>{websiteText("StorePage-span-eyebrow", "text", "AN INDEPENDENT LACUPONERA DIGITAL STORE")}</span><h1>{v.theme.name||v.name}</h1><p>{copy.description}</p><span {...websiteElement("StorePage-span")}>{websiteText("StorePage-span", "text", "Thoughtfully chosen. Made for you.")}</span></div></div><div className="store-about" {...websiteSection("StorePage-store-about")}><div><h2 {...websiteElement("StorePage-h2")}>{websiteText("StorePage-h2", "text", "A little about us.")}</h2><p>{!v.theme.about||v.theme.about===v.description?copy.description:v.theme.about}</p></div><div><h3 {...websiteElement("StorePage-h3")}>{websiteText("StorePage-h3", "text", "Our promise")}</h3><p {...websiteElement("StorePage-p")}>{v.theme.policies||websiteText("StorePage-p", "text", "Please contact the store for specific delivery and return terms.")}</p></div></div><SectionHead tag={websiteText("StorePage-SectionHead", "tag", "THE COLLECTION")} title={websiteText("StorePage-SectionHead", "title", "Good things from {0}.",v.name)} link={websiteText("StorePage-SectionHead", "link", "Explore all stores")} to={websiteLink("StorePage-SectionHead", "/stores")} {...websiteElement("StorePage-SectionHead")}/><div className="product-grid" {...websiteSection("StorePage-product-grid")}>{v.products.map((p:any)=><ProductCard key={p.id} product={p}/>)}</div><p className="powered" {...websiteElement("StorePage-p-powered")}>{websiteText("StorePage-p-powered", "text", "Powered by")} <Link to={websiteLink("StorePage-Link", "/")} {...websiteElement("StorePage-Link")}>{websiteText("StorePage-Link", "text", "Lacuponera Digital ✦")}</Link></p></div>;}
function Cart(){const s=useShop(),[error,setError]=useState('');if(!s.cart.length)return <div className="container page" {...websiteSection("Cart-page")}><Empty title={websiteText("Cart-Empty", "title", "Your next good find is out there.")} {...websiteElement("Cart-Empty")}><p {...websiteElement("Cart-p")}>{websiteText("Cart-p", "text", "Your bag is empty. Let’s find something you’ll love.")}</p><Link to={websiteLink("Cart-Link-btn", "/shop")} className="btn" {...websiteElement("Cart-Link-btn")}>{websiteText("Cart-Link-btn", "text", "Explore the marketplace")} <ArrowRight size={16}/></Link></Empty></div>;const currencies=[...new Set(s.cart.map((i:any)=>i.currency))];
 const issues=new Map<string,string>();
 for(const item of s.cart) {
  const issue=cartCheckoutIssue(s,item);
  if(issue) issues.set(item.variantId,issue);
 }
 return <div className="container page" {...websiteSection("Cart-page-2")}><div className="breadcrumb" {...websiteElement("Cart-div-breadcrumb", undefined, "Cart-breadcrumb")}><Link to={websiteLink("Cart-Link", "/shop")} {...websiteElement("Cart-Link")}>{websiteText("Cart-Link", "text", "Keep discovering")}</Link><ChevronRight size={13}/>{websiteText("Cart-div-breadcrumb", "text", "Your bag")}</div><div className="page-heading" {...websiteSection("Cart-page-heading")}><div><span className="eyebrow muted" {...websiteElement("Cart-span-eyebrow")}>{websiteText("Cart-span-eyebrow", "text", "A FEW GOOD CHOICES")}</span><h1 {...websiteElement("Cart-h1")}>{websiteText("Cart-h1", "text", "Your shopping bag.")}</h1></div><span {...websiteElement("Cart-span")}>{s.cart.reduce((n:number,i:any)=>n+i.quantity,0)} {websiteText("Cart-span", "text", "items")}</span></div><ErrorBox error={error}/><div className="checkout-layout" {...websiteSection("Cart-checkout-layout")}><div>{[...new Set(s.cart.map((i:any)=>i.vendorId))].map((vendorId:any)=>{const items=s.cart.filter((i:any)=>i.vendorId===vendorId);return <section className="panel cart-store" key={vendorId} {...websiteSection("Cart-section")}><h3><Store size={18}/><Link to={`/store/${items[0].slug}`}>{items[0].vendorName}</Link>{items.some((item:any)=>item.itemType==='physical')&&<span {...websiteElement("Cart-span-2")}>{websiteText("Cart-span-2", "text", "Ships from this store")}</span>}</h3>{items.map((i:any)=><div className="cart-item" key={i.variantId}><Link to={`/product/${i.productId}`}><img src={websiteImage("Cart-img", i.image)} alt={i.name} {...websiteElement("Cart-img")}/></Link><div><Link className="product-name" to={`/product/${i.productId}`}>{i.name}</Link><p>{i.label}</p>{issues.has(i.variantId)&&<p className="small muted">{t(issues.get(i.variantId)!)}</p>}{i.rental&&<><RentalPeriod period={i.rental}/><Link className="text-link small" to={`/product/${i.productId}`} {...websiteElement("Cart-Link-text-link")}>{websiteText("Cart-Link-text-link", "text", "Change rental dates")}</Link></>}<button className="text-link small" onClick={()=>s.add(i.variantId,0).catch((e:any)=>setError(e.message))} {...websiteElement("Cart-button-text-link")}>{websiteText("Cart-button-text-link", "text", "Remove")}</button></div><div className="quantity"><button aria-label={websiteText("Cart-button", "aria-label", "Decrease {0}",listingCopy(i).name)} onClick={()=>s.add(i.variantId,i.quantity-1).catch((e:any)=>setError(e.message))} {...websiteElement("Cart-button")}><Minus size={13}/></button><span>{i.quantity}</span><button aria-label={websiteText("Cart-button-2", "aria-label", "Increase {0}",listingCopy(i).name)} disabled={i.quantity>=i.available} onClick={()=>s.add(i.variantId,i.quantity+1).catch((e:any)=>setError(e.message))} {...websiteElement("Cart-button-2")}><Plus size={13}/></button></div><strong>{money(Number(i.price)*i.quantity*(i.rental?.duration||1),i.currency)}</strong></div>)}</section>;})}<Link to={websiteLink("Cart-Link-text-link-2", "/shop")} className="text-link" {...websiteElement("Cart-Link-text-link-2")}><ArrowLeft size={16}/> {websiteText("Cart-Link-text-link-2", "text", "A little more exploring")}</Link></div><aside className="panel order-summary" {...websiteSection("Cart-aside")}><h2 {...websiteElement("Cart-h2")}>{websiteText("Cart-h2", "text", "The good things add up.")}</h2>{currencies.map((c:any)=><div className="summary-line" key={c}><span {...websiteElement("Cart-span-3")}>{websiteText("Cart-span-3", "text", "Item subtotal ·")} {c}</span><strong>{money(s.cart.filter((i:any)=>i.currency===c).reduce((n:number,i:any)=>n+Number(i.price)*i.quantity*(i.rental?.duration||1),0),c)}</strong></div>)}<p className="muted small" {...websiteElement("Cart-p-muted")}>{websiteText("Cart-p-muted", "text", "Delivery, discounts, and any configured taxes are calculated at checkout.")}</p>{currencies.length>1&&<ErrorBox error="Your bag contains different currencies. Check out one currency at a time."/>}{issues.size>0&&<p className="notice" role="status">{t("Resolve unavailable items in your bag before checking out.")}</p>}<button disabled={currencies.length>1||issues.size>0} className="btn full" onClick={()=>s.openCheckout().catch((e:any)=>s.notify(e.message))} {...websiteElement("Cart-button-btn")}>{s.demoCheckout?t("Continue to demo checkout"):websiteText("Cart-button-btn", "text", "Continue to checkout")} <ArrowRight size={17}/></button><p className="secure-note" {...websiteElement("Cart-p-secure-note")}><LockKeyhole size={14}/> {s.demoCheckout?t("No payment will be collected."):websiteText("Cart-p-secure-note", "text", "Guest checkout available")}</p><div className="summary-note"><Leaf size={22}/><p {...websiteElement("Cart-p-2")}>{websiteText("Cart-p-2", "text", "Every good find supports an")}<br/>{websiteText("Cart-p-2", "text-1", "independent store.")}</p></div></aside></div></div>;}
function Checkout({variantId}:{variantId?:string}) {
 const {demoCheckout}=useShop();
 return <CheckoutFlow key={demoCheckout?'demo':'live'} variantId={variantId} demo={Boolean(demoCheckout)}/>;
}

const blankCheckoutAddress={name:'',email:'',line1:'',line2:'',city:'',region:'',postal:'',country:'US'};
type CheckoutContact={name:string;email:string} & Partial<typeof blankCheckoutAddress>;

function CheckoutFlow({variantId,demo}:{variantId?:string;demo:boolean}) {
 const s=useShop();
 const [step,setStep]=useState(1);
 const [address,setAddress]=useState<typeof blankCheckoutAddress>(()=>demo?blankCheckoutAddress:JSON.parse(sessionStorage.getItem('sw_address')||JSON.stringify(blankCheckoutAddress)));
 const [shipping,setShipping]=useState<Record<string,string>>({});
 const [quote,setQuote]=useState<any>(null);
 const [coupon,setCoupon]=useState('');
 const [appliedCoupon,setAppliedCoupon]=useState('');
 const [payment,setPayment]=useState(s.providers.find((p:any)=>p.available)?.id||'');
 const [error,setError]=useState('');
 const [busy,setBusy]=useState(false);
 const [consent,setConsent]=useState(false);
 const [demoOrder,setDemoOrder]=useState<{quote:DemoQuote;contact:CheckoutContact}|null>(null);

 const items=variantId?s.cart.filter((item:any)=>item.variantId===variantId):s.cart;
 const needsAddress=items.some((item:any)=>!item.itemType||item.itemType==='physical');
 const contact=needsAddress?address:{name:address.name,email:address.email};

 async function recalc(code=appliedCoupon,methods=shipping,details=step>1?contact:undefined) {
  const result=await api(demo?'/checkout/demo':'/checkout/quote',{variantId,shipping:methods,coupon:code||undefined,address:details});
  setQuote(result);
  return result;
 }
 useEffect(()=>{
  if(!items.length)return;
  setBusy(true);
  recalc().catch(e=>setError(e.message)).finally(()=>setBusy(false));
 },[]);

 function updateAddress(key:keyof typeof blankCheckoutAddress,value:string) {
  const updated={...address,[key]:value};
  setAddress(updated);
  if(!demo)sessionStorage.setItem('sw_address',JSON.stringify(updated));
 }
 async function next(e:FormEvent) {
  e.preventDefault();
  setError('');
  setBusy(true);
  try {
   // A new address may change which delivery options are offered.
   const methods=demo&&step===1?{}:shipping;
   await recalc(appliedCoupon,methods,contact);
   setShipping(methods);
   if(!demo&&!variantId)await api('/cart/recovery-consent',{consent,email:address.email});
   setStep(step+1);
  } catch(e:any) {setError(e.message);}
  finally {setBusy(false);}
 }
 async function chooseShipping(vendorId:string,method:string) {
  const methods={...shipping,[vendorId]:method};
  setError('');
  setBusy(true);
  try {
   await recalc(appliedCoupon,methods);
   setShipping(methods);
  } catch(e:any) {setError(e.message);}
  finally {setBusy(false);}
 }
 async function applyCoupon(e:FormEvent) {
  e.preventDefault();
  setError('');
  setBusy(true);
  try {
   await recalc(coupon);
   setAppliedCoupon(coupon);
  } catch(e:any) {setError(e.message);}
  finally {setBusy(false);}
 }
 async function pay() {
  setBusy(true);
  setError('');
  try {
   if(demo) {
    const result=await recalc(appliedCoupon,shipping,contact);
    setDemoOrder({quote:result,contact});
    window.scrollTo(0,0);
    return;
   }
   const input={variantId,address:contact,shipping,coupon:appliedCoupon||undefined,provider:payment};
   const fingerprint=JSON.stringify({input,cart:items.map((item:any)=>({variantId:item.variantId,quantity:item.quantity,rental:item.rental}))});
   const previous=JSON.parse(sessionStorage.getItem('sw_checkout_attempt')||'null');
   const attempt=previous?.fingerprint===fingerprint?previous:{fingerprint:fingerprint,key:crypto.randomUUID(),accessToken:crypto.randomUUID()+crypto.randomUUID()};
   sessionStorage.setItem('sw_checkout_attempt',JSON.stringify(attempt));
   const r=await api('/checkout',{...input,accessToken:attempt.accessToken,referral:sessionStorage.getItem('sw_referral')||undefined},'POST',{'Idempotency-Key':attempt.key});
   sessionStorage.setItem(`sw_order_${r.orderId}`,attempt.accessToken);
   if(r.url)window.location.assign(r.url);
   else go(`/order/${r.orderId}?access=${encodeURIComponent(attempt.accessToken)}`);
  } catch(e:any) {setError(e.message);}
  finally {setBusy(false);}
 }
 if(demoOrder)return <DemoOrderPreview quote={demoOrder.quote} contact={demoOrder.contact} onBack={()=>setDemoOrder(null)}/>;
 if(!items.length)return <div className="container page" {...websiteSection("Checkout-page")}><Empty title={websiteText("Checkout-Empty", "title", "Your bag is empty")} {...websiteElement("Checkout-Empty")}><Link to={websiteLink("Checkout-Link-btn", "/shop")} className="btn" {...websiteElement("Checkout-Link-btn")}>{websiteText("Checkout-Link-btn", "text", "Find something good")}</Link></Empty></div>;
 return <div className="container page checkout-page" {...websiteSection("Checkout-page-2")}><Link className="text-link small" to={websiteLink("Checkout-Link-text-link", "/cart")} {...websiteElement("Checkout-Link-text-link")}><ArrowLeft size={15}/> {websiteText("Checkout-Link-text-link", "text", "Back to your bag")}</Link><div className="page-heading" {...websiteSection("Checkout-page-heading")}><h1 {...websiteElement("Checkout-h1")}>{websiteText("Checkout-h1", "text", "A few details. Then it’s yours.")}</h1><span className="secure-note" {...websiteElement("Checkout-span-secure-note")}><LockKeyhole size={15}/> {demo?t("Demo checkout"):websiteText("Checkout-span-secure-note", "text", "Secure checkout")}</span></div>{demo&&<p className="test-note">{t("Use sample contact and delivery details. No payment will be collected.")}</p>}<div className="checkout-steps">{[t('Your details'),t(needsAddress?'Delivery':'Fulfillment'),t('Payment')].map((label,i)=><button key={label} disabled={busy||i+1>step} className={i+1===step?'active':i+1<step?'complete':''} onClick={()=>setStep(i+1)}><span>{i+1<step?<Check size={14}/>:i+1}</span>{label}<ChevronRight size={14}/></button>)}</div><div className="checkout-layout" {...websiteSection("Checkout-checkout-layout")}><div><ErrorBox error={error}/>{step===1?<form className="panel address-form" onSubmit={next}><h2 {...websiteElement("Checkout-h2")}>{needsAddress?websiteText("Checkout-h2", "text", "Where should we send your items?"):websiteText("Checkout-h2", "text-1", "Contact details")}</h2><p className="muted" {...websiteElement("Checkout-p-muted")}>{websiteText("Checkout-p-muted", "text", "Checkout as a guest. No account needed.")}</p><Field label={websiteText("Checkout-Field", "label", "Email address")} type="email" name="email" autoComplete={demo?"off":"email"} required value={address.email} onChange={(e:any)=>updateAddress('email',e.target.value)} {...websiteElement("Checkout-Field")}/><Field label={websiteText("Checkout-Field-2", "label", "Full name")} name="name" autoComplete={demo?"off":"shipping name"} required minLength={2} value={address.name} onChange={(e:any)=>updateAddress('name',e.target.value)} {...websiteElement("Checkout-Field-2")}/>{needsAddress&&<><Field label={websiteText("Checkout-Field-3", "label", "Street address")} name="address-line1" autoComplete={demo?"off":"shipping address-line1"} required minLength={4} value={address.line1} onChange={(e:any)=>updateAddress('line1',e.target.value)} {...websiteElement("Checkout-Field-3")}/><Field label={websiteText("Checkout-Field-4", "label", "Apartment, suite, etc. (optional)")} name="address-line2" autoComplete={demo?"off":"shipping address-line2"} value={address.line2} onChange={(e:any)=>updateAddress('line2',e.target.value)} {...websiteElement("Checkout-Field-4")}/><div className="field-pair"><Field label={websiteText("Checkout-Field-5", "label", "City")} autoComplete={demo?"off":"shipping address-level2"} required minLength={2} value={address.city} onChange={(e:any)=>updateAddress('city',e.target.value)} {...websiteElement("Checkout-Field-5")}/><Field label={websiteText("Checkout-Field-6", "label", "State / region")} autoComplete={demo?"off":"shipping address-level1"} required value={address.region} onChange={(e:any)=>updateAddress('region',e.target.value)} {...websiteElement("Checkout-Field-6")}/></div><div className="field-pair"><Field label={websiteText("Checkout-Field-7", "label", "Postal code")} autoComplete={demo?"off":"shipping postal-code"} required minLength={2} value={address.postal} onChange={(e:any)=>updateAddress('postal',e.target.value)} {...websiteElement("Checkout-Field-7")}/><label className="field"><span {...websiteElement("Checkout-span")}>{websiteText("Checkout-span", "text", "Country")}</span><select autoComplete={demo?"off":"shipping country"} value={address.country} onChange={e=>updateAddress('country',e.target.value)}>{[['US','United States'],['CA','Canada'],['GB','United Kingdom'],['JM','Jamaica'],['CO','Colombia'],['AU','Australia'],['FR','France'],['DE','Germany']].map(([code,name])=><option value={code} key={code}>{regionLabel(code,name)}</option>)}</select></label></div></>}{!demo&&!variantId&&<label className="checkbox" {...websiteElement("Checkout-label-checkbox")}><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)}/>{websiteText("Checkout-label-checkbox", "text", "Email me a reminder if I leave these finds behind.")}</label>}<button className="btn" disabled={busy} {...websiteElement("Checkout-button-btn")}>{needsAddress?websiteText("Checkout-button-btn", "text", "Continue to delivery"):websiteText("Checkout-button-btn", "text-1", "Review fulfillment")} <ArrowRight size={16}/></button></form>:step===2?<form onSubmit={next}><div className="panel address-preview"><div><strong>{address.name}</strong>{needsAddress&&<p>{address.line1}, {address.city}, {address.postal}</p>}<p>{address.email}</p></div><button type="button" className="text-link" disabled={busy} onClick={()=>setStep(1)} {...websiteElement("Checkout-button-text-link")}>{websiteText("Checkout-button-text-link", "text", "Edit")}</button></div>{quote?.groups.map((g:any)=><section className="panel" key={g.vendorId} {...websiteSection("Checkout-section")}><h3 {...websiteElement("Checkout-h3")}><Store size={18}/> {g.method==='none'?g.vendorName:websiteText("Checkout-h3", "text", "Delivery from {0}",g.vendorName)}</h3>{g.lines.some((item:any)=>item.itemType==='service')&&<p {...websiteElement("Checkout-p")}>{websiteText("Checkout-p", "text", "The seller will contact you to arrange your service.")}</p>}{g.lines.some((item:any)=>item.itemType==='rental')&&<p {...websiteElement("Checkout-p-2")}>{websiteText("Checkout-p-2", "text", "The seller will arrange rental pickup and return after payment.")}</p>}{g.lines.some((item:any)=>item.itemType==='digital')&&<p {...websiteElement("Checkout-p-3")}>{websiteText("Checkout-p-3", "text", "Download your files from the order after payment.")}</p>}{g.methods.map((m:any)=><label className={`delivery-option ${g.method===m.id?'selected':''}`} key={m.id}><input type="radio" name={g.vendorId} value={m.id} checked={g.method===m.id} disabled={busy} onChange={()=>void chooseShipping(g.vendorId,m.id)}/><div><strong>{t(m.name)}</strong><span>{t(m.estimate)}</span></div><strong {...websiteElement("Checkout-strong")}>{Number(m.price)?money(m.price,quote.currency):websiteText("Checkout-strong", "text", "Free")}</strong></label>)}</section>)}<button className="btn" disabled={busy} {...websiteElement("Checkout-button-btn-2")}>{websiteText("Checkout-button-btn-2", "text", "Continue to payment")} <ArrowRight size={16}/></button></form>:<section className="panel" {...websiteSection("Checkout-section-2")}><h2 {...websiteElement("Checkout-h2-2")}>{websiteText("Checkout-h2-2", "text", "The final little step.")}</h2>{demo?<div className="payment-option selected">
    <input type="radio" aria-label={t("Demo payment")} checked readOnly/>
    <div><strong>{t("Demo payment")}</strong><p>{t("Shoppers can try a simulated payment. No money is charged and no order is sent to sellers.")}</p></div>
   </div>:<><p className="muted" {...websiteElement("Checkout-p-muted-2")}>{websiteText("Checkout-p-muted-2", "text", "Choose how you’d like to pay. Your order total is shown before authorization.")}</p>{s.providers.map((p:any)=><label key={p.id} className={`payment-option ${!p.available?'disabled':''} ${payment===p.id?'selected':''}`}><input type="radio" name="payment" disabled={!p.available} checked={payment===p.id} onChange={()=>setPayment(p.id)}/><div><strong {...websiteElement("Checkout-strong-2")}>{p.id==='mock'?websiteText("Checkout-strong-2", "text", "Local test payment"):p.id==='stripe'?websiteText("Checkout-strong-2", "text-1", "Card & eligible wallets"):p.id==='paypal'?'PayPal':'WooPayments'}</strong><p {...websiteElement("Checkout-p-4")}>{p.id==='mock'?websiteText("Checkout-p-4", "text", "Simulate success, failure, or partial payment. No real money is charged."):p.available?websiteText("Checkout-p-4", "text-1", "{0} · You’ll continue to secure provider-hosted checkout.",statusLabel(p.mode)):p.reason}</p>{p.id==='paypal'&&p.available&&<p {...websiteElement("Checkout-p-5")}>{websiteText("Checkout-p-5", "text", "Each store may appear as a separate merchant charge.")}</p>}</div>{p.available&&<LockKeyhole size={17}/>}</label>)}<p className="small muted" {...websiteElement("Checkout-p-small")}>{websiteText("Checkout-p-small", "text", "By continuing, you accept the")} <Link to={websiteLink("Checkout-Link", "/policies")} {...websiteElement("Checkout-Link")}>{websiteText("Checkout-Link", "text", "checkout and return terms")}</Link>.</p></>}<button className="btn full" disabled={busy||!quote||(!demo&&!payment)} onClick={pay} {...websiteElement("Checkout-button-btn-3")}>{busy?<LoaderCircle className="spin" size={18}/>:<LockKeyhole size={17}/>} {demo?t("Create demo order"):payment==='mock'?websiteText("Checkout-button-btn-3", "text", "Create test order"):websiteText("Checkout-button-btn-3", "text-1", "Continue to secure payment")} · {money(quote?.total||0,quote?.currency)}</button></section>}</div><aside className="panel order-summary" {...websiteSection("Checkout-aside")}><h2 {...websiteElement("Checkout-h2-3")}>{websiteText("Checkout-h2-3", "text", "Your good finds.")}</h2>{items.map((i:any)=><div className="mini-item" key={i.variantId}><div><img src={websiteImage("Checkout-img", i.image)} alt={i.name} {...websiteElement("Checkout-img")}/><span>{i.quantity}</span></div><p><strong>{i.name}</strong><small>{i.vendorName}</small>{i.rental&&<small>{i.rental.duration} {rentalUnit(i.rental.unit,i.rental.duration)}</small>}</p><strong>{money(Number(i.price)*i.quantity*(i.rental?.duration||1),i.currency)}</strong></div>)}<form className="coupon-form" onSubmit={applyCoupon}><input aria-label={websiteText("Checkout-input", "aria-label", "Discount code")} placeholder={websiteText("Checkout-input", "placeholder", "Discount code")} value={coupon} onChange={e=>setCoupon(e.target.value.toUpperCase())} {...websiteElement("Checkout-input")}/><button type="submit" disabled={busy} {...websiteElement("Checkout-button")}>{websiteText("Checkout-button", "text", "Apply")}</button></form>{quote&&<><Summary quote={quote}/>{!quote.taxConfigured&&<p className="test-note" {...websiteElement("Checkout-p-test-note")}>{demo?t("Taxes are estimated for this demo."):websiteText("Checkout-p-test-note", "text", "Local preview: tax configuration is not confirmed. Live checkout is gated until configured.")}</p>}</>}<p className="secure-note" {...websiteElement("Checkout-p-secure-note")}><ShieldCheck size={15}/> {websiteText("Checkout-p-secure-note", "text", "Clear totals. No surprises.")}</p></aside></div></div>;
}
type DemoQuote={
 currency:string;
 requiresShipping:boolean;
 groups:{
  vendorId:string;
  vendorName:string;
  method:string;
  methods:{id:string;name:string}[];
  lines:{variantId:string;image:string;name:string;sku:string;label:string;quantity:number;subtotal:string}[];
 }[];
};

function DemoOrderPreview({quote,contact,onBack}:{quote:DemoQuote;contact:CheckoutContact;onBack:()=>void}) {
 const [outcome,setOutcome]=useState<'pending'|'paid'|'failed'|'partial'>('pending');
 const paid=outcome==='paid';
 const headings={
  pending:"Your demo order is awaiting payment.",
  paid:"Demo payment complete",
  failed:"That demo payment didn’t go through.",
  partial:"Demo payment partially complete."
 };
 return <div className="container page">
  <button type="button" className="text-link small" onClick={onBack}><ArrowLeft size={15}/> {t("Back to checkout")}</button>
  <div className={`order-intro ${paid?'success':''}`} role="status">
   {paid?<CheckCircle2 size={48}/>:<Package size={48}/>}
   <span className="eyebrow">{t("DEMO ORDER")}</span>
   <h1>{t(headings[outcome])}</h1>
   <p>{t("Shoppers can try a simulated payment. No money is charged and no order is sent to sellers.")}</p>
  </div>
  {!paid&&<section className="panel simulation">
   <h3>{t("Test this checkout")}</h3>
   <div className="button-row">
    <button type="button" className="btn" onClick={()=>setOutcome('paid')}>{t("Simulate successful payment")}</button>
    <button type="button" className="btn secondary" onClick={()=>setOutcome('failed')}>{t("Simulate failure")}</button>
    {quote.groups.length>1&&<button type="button" className="btn secondary" onClick={()=>setOutcome('partial')}>{t("Simulate partial payment")}</button>}
   </div>
  </section>}
  <div className="checkout-layout">
   <div>
    {quote.groups.map((group,index)=>{
     const paymentState=paid||(outcome==='partial'&&index===0)?'paid':outcome==='failed'?'failed':'pending';
     const method=group.methods.find(option=>option.id===group.method);
     return <section className="panel" key={group.vendorId}>
      <h3><Store size={18}/> {group.vendorName} <span className={`status ${paymentState}`}>{statusLabel(paymentState)}</span></h3>
      <p className="small muted">{method?t(method.name):t("No shipping")}</p>
      {group.lines.map(item=><div className="order-item" key={item.variantId}>
       <img src={item.image} alt=""/>
       <div><strong>{listingCopy(item).name}</strong><p>{variantLabel(item,item)} {t("· Qty")} {item.quantity}</p></div>
       <strong>{money(item.subtotal,quote.currency)}</strong>
      </div>)}
     </section>;
    })}
    <Link className="text-link" to="/shop">{t("Continue shopping")} <ArrowRight size={15}/></Link>
   </div>
   <aside className="demo-order-summary">
    <section className="panel">
     <h3>{t("Order summary")}</h3>
     <Summary quote={quote}/>
    </section>
    <section className="panel">
     <h3>{t(quote.requiresShipping?"Delivery details":"Contact details")}</h3>
     <p>{contact.name}{quote.requiresShipping&&<><br/>{contact.line1}{contact.line2&&<><br/>{contact.line2}</>}<br/>{contact.city}, {contact.region} {contact.postal}<br/>{regionLabel(contact.country||'',contact.country||'')}</>}</p>
     <p>{contact.email}</p>
    </section>
   </aside>
  </div>
 </div>;
}
function Summary({quote:q}:{quote:any}){return <div {...websiteSection("Summary-template")}><div className="summary-line"><span {...websiteElement("Summary-span")}>{websiteText("Summary-span", "text", "Items")}</span><span>{money(q.subtotal,q.currency)}</span></div>{Number(q.discount)>0&&<div className="summary-line discount"><span {...websiteElement("Summary-span-2")}>{websiteText("Summary-span-2", "text", "Discount")} {q.coupon}</span><span>−{money(q.discount,q.currency)}</span></div>}{q.requiresShipping!==false&&<div className="summary-line"><span {...websiteElement("Summary-span-3")}>{websiteText("Summary-span-3", "text", "Delivery")}</span><span {...websiteElement("Summary-span-4")}>{Number(q.shipping)?money(q.shipping,q.currency):websiteText("Summary-span-4", "text", "Free")}</span></div>}<div className="summary-line"><span {...websiteElement("Summary-span-5")}>{websiteText("Summary-span-5", "text", "Tax")}</span><span>{money(q.tax,q.currency)}</span></div><div className="summary-total"><span {...websiteElement("Summary-span-6")}>{websiteText("Summary-span-6", "text", "Total")} <small>{q.currency}</small></span><strong>{money(q.total,q.currency)}</strong></div></div>;}
function Order({orderId,access,capture}:{orderId:string;access:string;capture:boolean}){const s=useShop(),[order,setOrder]=useState<any>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false);const token=access||sessionStorage.getItem(`sw_order_${orderId}`)||'';const headers={'X-Order-Access':token};const load=()=>api(`/orders/${orderId}`,undefined,undefined,headers).then(setOrder);useEffect(()=>{load().catch(e=>setError(e.message));if(capture)api(`/orders/${orderId}/reconcile`,{capture:true},'POST',headers).then(setOrder).catch(e=>setError(e.message));},[orderId]);async function simulate(outcome:string){setBusy(true);try{await api(`/orders/${orderId}/simulate`,{outcome},'POST',headers);await load();await s.refresh();if(outcome==='failure')sessionStorage.removeItem('sw_checkout_attempt');}catch(e:any){setError(e.message);}finally{setBusy(false);}}
 async function requestItemReturn(item:any){const reason=window.prompt(t("What is the reason for your return? (at least 5 characters)"));if(!reason)return;try{await api(`/orders/${orderId}/returns`,{itemId:item.id,quantity:1,reason},'POST',headers);await load();s.notify(t("Return request submitted"));}catch(e:any){setError(e.message);}}
 async function review(item:any){const body=window.prompt(t("Tell other shoppers about your purchase (at least 5 characters)."));if(!body)return;const rating=Number(window.prompt(t("Your rating, from 1 to 5"),'5'));try{await api(`/orders/${orderId}/reviews`,{itemId:item.id,rating,body},'POST',headers);s.notify(t("Your verified review is published."));}catch(e:any){setError(e.message);}}
 if(!order)return <div className="container page" {...websiteSection("Order-page")}><ErrorBox error={error}/>{!error&&<LoaderCircle className="spin"/>}</div>;const paid=order.paymentState==='paid';return <div className="container page order-page" {...websiteSection("Order-page-2")}><div className={`order-intro ${paid?'success':''}`}>{paid?<CheckCircle2 size={50}/>:order.paymentState==='failed'?<X size={50}/>:<Package size={50}/>}<span className="eyebrow" {...websiteElement("Order-span-eyebrow")}>{order.provider==='mock'?websiteText("Order-span-eyebrow", "text", "LOCAL TEST ORDER"):websiteText("Order-span-eyebrow", "text-1", "YOUR LACUPONERA DIGITAL ORDER")}</span><h1 {...websiteElement("Order-h1")}>{order.state==='needs_attention'?websiteText("Order-h1", "text", "Your order needs attention."):paid?(order.requiresShipping===false?websiteText("Order-h1", "text-1", "Your order is confirmed."):websiteText("Order-h1", "text-2", "Good things are on their way.")):order.paymentState==='partially_paid'?websiteText("Order-h1", "text-3", "Some stores are paid. Others are still pending."):order.paymentState==='failed'?websiteText("Order-h1", "text-4", "That payment didn’t go through."):websiteText("Order-h1", "text-5", "Your order is awaiting payment.")}</h1><p {...websiteElement("Order-p")}>{paid?websiteText("Order-p", "text", "Thanks, {0}. Your stores will take it from here.",order.address.name.split(' ')[0]):order.paymentState==='failed'?websiteText("Order-p", "text-1", "Your bag and address are saved. You can try checkout again."):websiteText("Order-p", "text-2", "A redirect alone does not confirm payment. This page reflects verified payment status.")}</p><span className="order-reference" {...websiteElement("Order-span-order-reference")}>{websiteText("Order-span-order-reference", "text", "Order")} {order.id.slice(0,8).toUpperCase()} · {order.currency} · {order.paymentState.replaceAll('_',' ')}</span></div><ErrorBox error={error}/>{order.provider==='mock'&&!paid&&order.paymentState!=='failed'&&<div className="panel simulation"><h3 {...websiteElement("Order-h3")}>{websiteText("Order-h3", "text", "Test this checkout")}</h3><p {...websiteElement("Order-p-2")}>{websiteText("Order-p-2", "text", "This is a local simulation. No payment provider is connected and no money will move.")}</p><div className="button-row"><button className="btn" disabled={busy} onClick={()=>simulate('success')} {...websiteElement("Order-button-btn")}>{order.paymentState==='partially_paid'?websiteText("Order-button-btn", "text", "Pay remaining stores"):websiteText("Order-button-btn", "text-1", "Simulate successful payment")}</button><button className="btn secondary" disabled={busy} onClick={()=>simulate('failure')} {...websiteElement("Order-button-btn-2")}>{websiteText("Order-button-btn-2", "text", "Simulate failure")}</button>{order.groups.length>1&&order.paymentState!=='partially_paid'&&<button className="btn secondary" disabled={busy} onClick={()=>simulate('partial')} {...websiteElement("Order-button-btn-3")}>{websiteText("Order-button-btn-3", "text", "Simulate partial payment")}</button>}</div></div>}{order.paymentState==='failed'&&<Link className="btn" to={websiteLink("Order-Link-btn", "/checkout")} {...websiteElement("Order-Link-btn")}>{websiteText("Order-Link-btn", "text", "Try checkout again")} <ArrowRight size={16}/></Link>}{order.provider!=='mock'&&!paid&&<button className="btn" onClick={async()=>{try{setOrder(await api(`/orders/${orderId}/reconcile`,{},'POST',headers));}catch(e:any){setError(e.message);}}} {...websiteElement("Order-button-btn-4")}>{websiteText("Order-button-btn-4", "text", "Refresh payment status")}</button>}<div className="checkout-layout" {...websiteSection("Order-checkout-layout")}><div>{order.groups.map((g:any)=><section className="panel" key={g.id} {...websiteSection("Order-section")}><h3><Store size={18}/>{g.vendorName}<span className={`status ${g.paymentState}`}>{g.paymentState.replaceAll('_',' ')}</span></h3><p className="muted" {...websiteElement("Order-p-muted")}>{g.fulfillmentState.replaceAll('_',' ')} · {g.method==='none'?websiteText("Order-p-muted", "text", "No shipping"):g.method==='pickup'?websiteText("Order-p-muted", "text-1", "Store pickup"):websiteText("Order-p-muted", "text-2", "Delivery")} {g.carrier&&`· ${g.carrier}: ${g.tracking}`}</p>{g.lines.map((i:any)=><div className="order-item" key={i.id}><img src={websiteImage("Order-img", i.image)} alt={i.name} {...websiteElement("Order-img")}/><div><strong>{i.name}</strong><p {...websiteElement("Order-p-3")}>{i.label} {websiteText("Order-p-3", "text", "· Qty")} {i.quantity}</p>{i.rental&&<><RentalPeriod period={i.rental}/>{i.rentalState==='unavailable'?<p {...websiteElement("Order-p-4")}>{websiteText("Order-p-4", "text", "This rental could not be confirmed. Contact the seller for next steps.")}</p>:i.rentalState==='confirmed'&&i.refundedQuantity<i.quantity&&<p {...websiteElement("Order-p-5")}>{websiteText("Order-p-5", "text", "The seller will contact you about pickup and return.")}</p>}</>}{i.itemType==='service'&&g.paymentState==='paid'&&<p {...websiteElement("Order-p-6")}>{i.completedAt?websiteText("Order-p-6", "text", "Service completed"):(i.refundedQuantity>=i.quantity?websiteText("Order-p-6", "text-1", "Service refunded"):websiteText("Order-p-6", "text-2", "The seller will contact you to arrange the service."))}</p>}{g.paymentState==='paid'&&<div className="button-row">{i.downloadFilename&&<button type="button" className="text-link small" onClick={()=>downloadOrderFile(`/orders/${orderId}/items/${i.id}/download`,i.downloadFilename,headers).catch(e=>setError(e.message))} {...websiteElement("Order-button-text-link")}>{websiteText("Order-button-text-link", "text", "Download")} {i.downloadFilename}</button>}{i.refundedQuantity<i.quantity&&<button className="text-link small" onClick={()=>requestItemReturn(i)} {...websiteElement("Order-button-text-link-2")}>{i.itemType==='physical'?websiteText("Order-button-text-link-2", "text", "Request return"):websiteText("Order-button-text-link-2", "text-1", "Request refund")}</button>}<button className="text-link small" onClick={()=>review(i)} {...websiteElement("Order-button-text-link-3")}>{websiteText("Order-button-text-link-3", "text", "Leave a review")}</button></div>}</div><strong>{money(i.total,order.currency)}</strong></div>)}</section>)}{order.returns.length>0&&<section className="panel" {...websiteSection("Order-section-2")}><h3 {...websiteElement("Order-h3-2")}>{websiteText("Order-h3-2", "text", "Your return requests")}</h3>{order.returns.map((r:any)=><p key={r.id}>{r.reason} <span className="status">{r.state}</span></p>)}</section>}{s.user&&paid&&<button className="btn secondary" onClick={async()=>{try{await api(`/account/orders/${orderId}/claim`,{},'POST',headers);s.notify(t("Order linked to your verified account"));}catch(e:any){setError(e.message);}}} {...websiteElement("Order-button-btn-5")}>{websiteText("Order-button-btn-5", "text", "Link to my verified account")}</button>}<Link className="text-link" to={websiteLink("Order-Link-text-link", "/support")} {...websiteElement("Order-Link-text-link")}>{websiteText("Order-Link-text-link", "text", "Need a hand with your order?")} <ArrowRight size={16}/></Link></div><aside {...websiteSection("Order-aside")}><div className="panel"><h3 {...websiteElement("Order-h3-3")}>{websiteText("Order-h3-3", "text", "Order summary")}</h3><Summary quote={order}/></div><div className="panel"><h3 {...websiteElement("Order-h3-4")}>{order.requiresShipping===false?websiteText("Order-h3-4", "text", "Contact details"):websiteText("Order-h3-4", "text-1", "Delivery details")}</h3><p>{order.address.name}{order.address.line1&&<><br/>{order.address.line1}<br/>{order.address.city}, {order.address.region} {order.address.postal}<br/>{order.address.country}</>}</p><p>{order.address.email}</p></div>{!s.user&&paid&&<div className="panel"><h3 {...websiteElement("Order-h3-5")}>{websiteText("Order-h3-5", "text", "Make yourself at home.")}</h3><p {...websiteElement("Order-p-7")}>{websiteText("Order-p-7", "text", "Create an account to save your favorites. Keep this secure link to track this guest order.")}</p><Link className="btn secondary" to={websiteLink("Order-Link-btn-2", "/account")} {...websiteElement("Order-Link-btn-2")}>{websiteText("Order-Link-btn-2", "text", "Create an account")}</Link></div>}</aside></div></div>;}
function Account(){const s=useShop(),[registering,setRegistering]=useState(false),[usingCode,setUsingCode]=useState(false),[error,setError]=useState(''),[busy,setBusy]=useState(false),[account,setAccount]=useState<any>(null),[verification,setVerification]=useState('');useEffect(()=>{if(s.user)api('/account').then(setAccount).catch(e=>setError(e.message));},[s.user?.id]);async function submit(e:FormEvent<HTMLFormElement>){e.preventDefault();setBusy(true);setError('');const data=Object.fromEntries(new FormData(e.currentTarget));try{const r=await api(registering?'/auth/register':'/auth/login',data);if(r.verificationLink)setVerification(r.verificationLink);await s.refresh();}catch(e:any){setError(e.message);}finally{setBusy(false);}}
 if(!s.user)return <div className="container page auth-layout" {...websiteSection("Account-page")}><div className="auth-intro"><span className="eyebrow" {...websiteElement("Account-span-eyebrow")}>{websiteText("Account-span-eyebrow", "text", "GOOD TO HAVE YOU HERE")}</span><h1 {...websiteElement("Account-h1")}>{websiteText("Account-h1", "text", "Your kind of finds.")}<br/>{websiteText("Account-h1", "text-1", "Your kind of place.")}</h1><p {...websiteElement("Account-p")}>{websiteText("Account-p", "text", "Save the things you love, follow your orders,")}<br/>{websiteText("Account-p", "text-1", "and discover your next favorite store.")}</p><Store size={70} strokeWidth={1}/></div><div className="panel auth-form"><h2 {...websiteElement("Account-h2")}>{registering?websiteText("Account-h2", "text", "Make yourself at home."):websiteText("Account-h2", "text-1", "Welcome back.")}</h2><p className="muted" {...websiteElement("Account-p-muted")}>{registering?websiteText("Account-p-muted", "text", "A few details, and you’re part of the community."):websiteText("Account-p-muted", "text-1", "Sign in to your Lacuponera Digital account.")}</p><ErrorBox error={error}/>{usingCode?<AccountCodeForm onSignedIn={s.refresh} onPassword={()=>setUsingCode(false)}/>:<><form onSubmit={submit}>{registering&&<Field label={websiteText("Account-Field", "label", "Your name")} name="name" autoComplete="name" required minLength={2} {...websiteElement("Account-Field")}/>}<Field label={websiteText("Account-Field-2", "label", "Email address")} type="email" name="email" autoComplete="email" required {...websiteElement("Account-Field-2")}/><Field label={websiteText("Account-Field-3", "label", "Password")} type="password" name="password" autoComplete={registering?'new-password':'current-password'} minLength={registering?12:undefined} required {...websiteElement("Account-Field-3")}/>{registering&&<small className="muted" {...websiteElement("Account-small-muted")}>{websiteText("Account-small-muted", "text", "Use at least 12 characters.")}</small>}<button className="btn full" disabled={busy} {...websiteElement("Account-button-btn")}>{busy?websiteText("Account-button-btn", "text", "One moment…"):registering?websiteText("Account-button-btn", "text-1", "Create account"):websiteText("Account-button-btn", "text-2", "Sign in")}<ArrowRight size={16}/></button></form>{!registering&&<button type="button" className="text-link" disabled={busy} onClick={()=>{setError('');setUsingCode(true);}}>{t('Use a 6-digit code')}</button>}<button className="text-link" onClick={()=>{setError('');setRegistering(!registering);}} {...websiteElement("Account-button-text-link")}>{registering?websiteText("Account-button-text-link", "text", "Already have an account? Sign in"):websiteText("Account-button-text-link", "text-1", "New here? Create an account")}</button></>}{s.demo&&<div className="demo-signin"><span className="eyebrow" {...websiteElement("Account-span-eyebrow-2")}>{websiteText("Account-span-eyebrow-2", "text", "LOCAL DEMO ACCESS")}</span><p {...websiteElement("Account-p-2")}>{websiteText("Account-p-2", "text", "Explore using a sample account.")}</p><div className="button-row">{[['customer','Customer'],['vendor','Form & Field seller'],['vendor2','Everyday Studio seller'],['admin','Host admin']].map(([role,label])=><button className="btn secondary small" key={role} onClick={async()=>{try{await api('/auth/demo',{role});await s.refresh();go(role==='admin'?'/admin':role.startsWith('vendor')?'/vendor':'/account');}catch(e:any){setError(e.message);}}}>{label}</button>)}</div></div>}</div></div>;
 const isAdmin = s.user.role === 'host_admin';
 return <div className="container page" {...websiteSection("Account-page-2")}><div className="page-heading" {...websiteSection("Account-page-heading")}><div><span className="eyebrow muted" {...websiteElement("Account-span-eyebrow-3")}>{websiteText("Account-span-eyebrow-3", "text", "YOUR LITTLE CORNER OF LACUPONERA DIGITAL")}</span><h1 {...websiteElement("Account-h1-2")}>{websiteText("Account-h1-2", "text", "Hello,")} {s.user.name.split(' ')[0]}.</h1></div><button className="text-link" onClick={async()=>{await api('/auth/logout',{});await s.refresh();setAccount(null);}} {...websiteElement("Account-button-text-link-2")}><LogOut size={16}/>{websiteText("Account-button-text-link-2", "text", "Sign out")}</button></div><ErrorBox error={error}/>{verification&&<div className="notice" {...websiteElement("Account-div-notice")}>{websiteText("Account-div-notice", "text", "Local email preview:")} <Link to={verification} {...websiteElement("Account-Link")}>{websiteText("Account-Link", "text", "Verify your email address")}</Link></div>}{!s.user.verified&&!verification&&<div className="notice" {...websiteElement("Account-div-notice-2")}>{websiteText("Account-div-notice-2", "text", "Please verify your email using the link sent at registration.")}</div>}<div className="account-actions"><Link className="panel" to={websiteLink("Account-Link-panel", "/wishlist")} {...websiteElement("Account-Link-panel")}><Heart/><h3 {...websiteElement("Account-h3")}>{websiteText("Account-h3", "text", "Your saved finds")}</h3><p {...websiteElement("Account-p-3")}>{websiteText("Account-p-3", "text", "All the things you’ve had your eye on.")}</p></Link>{(isAdmin||s.memberships.length>0)&&<Link className="panel" to={isAdmin?"/admin":websiteLink("Account-Link-panel-2", "/vendor")} {...websiteElement("Account-Link-panel-2")}><Store/><h3 {...websiteElement("Account-h3-2")}>{websiteText("Account-h3-2", "text", "Your store workspace")}</h3><p {...websiteElement("Account-p-4")}>{websiteText("Account-p-4", "text", "Products, orders, and the bigger picture.")}</p></Link>}{!isAdmin&&s.user.role.startsWith('host_')&&<Link className="panel" to={websiteLink("Account-Link-panel-3", "/admin")} {...websiteElement("Account-Link-panel-3")}><LayoutDashboard/><h3 {...websiteElement("Account-h3-3")}>{websiteText("Account-h3-3", "text", "Host workspace")}</h3><p {...websiteElement("Account-p-5")}>{websiteText("Account-p-5", "text", "Look after the Lacuponera Digital community.")}</p></Link>}<div className="panel"><Leaf/><h3 {...websiteElement("Account-h3-4")}>{account?.points||0} {websiteText("Account-h3-4", "text", "loyalty points")}</h3><p {...websiteElement("Account-p-6")}>{websiteText("Account-p-6", "text", "Earned on paid product sales in the marketplace currency; adjusted for refunds.")}</p><button className="text-link" disabled={(account?.points||0)<100||!s.user.verified} onClick={async()=>{try{const points=Math.floor(account.points/100)*100;const r=await api('/account/loyalty/redeem',{points,key:crypto.randomUUID()});setAccount(await api('/account'));s.notify(t("Reward code: {0}",r.code));window.prompt(t("Your personal {0} reward code (valid 90 days):",money(r.amount,r.currency)),r.code);}catch(e:any){setError(e.message);}}} {...websiteElement("Account-button-text-link-3")}>{websiteText("Account-button-text-link-3", "text", "Redeem available points")} <ArrowRight size={14}/></button><br/><button className="text-link" onClick={async()=>{try{const r=await api('/account/referral',{});setAccount({...account,referral:r.code});}catch(e:any){setError(e.message);}}} {...websiteElement("Account-button-text-link-4")}>{websiteText("Account-button-text-link-4", "text", "Create referral link")} <ArrowUpRight size={14}/></button>{account?.referral&&<p className="small break" {...websiteElement("Account-p-small")}>{window.location.origin}{websiteText("Account-p-small", "text", "/?ref=")}{account.referral}</p>}</div></div><h2 {...websiteElement("Account-h2-2")}>{websiteText("Account-h2-2", "text", "Your orders")}</h2>{account?.orders.length?<div className="panel">{account.orders.map((o:any)=><Link className="order-list-row" to={`/order/${o.id}`} key={o.id}><div><strong {...websiteElement("Account-strong")}>{websiteText("Account-strong", "text", "Order")} {o.id.slice(0,8).toUpperCase()}</strong><p>{new Date(o.createdAt).toLocaleDateString()}</p></div><span className="status">{o.paymentState.replaceAll('_',' ')}</span><strong>{money(JSON.parse(o.snapshot).total,o.currency)}</strong><ChevronRight size={16}/></Link>)}</div>:<Empty title={websiteText("Account-Empty", "title", "Your first good find is waiting")} {...websiteElement("Account-Empty")}><Link to={websiteLink("Account-Link-btn", "/shop")} className="btn" {...websiteElement("Account-Link-btn")}>{websiteText("Account-Link-btn", "text", "Start exploring")}</Link></Empty>}</div>;
}
function Wishlist(){const s=useShop(),[items,setItems]=useState<any[]>([]);useEffect(()=>{Promise.all(s.saved.map((id:string)=>api(`/products/${id}`).catch(()=>null))).then(r=>setItems(r.filter(Boolean)));},[s.saved.join(',')]);return <div className="container page" {...websiteSection("Wishlist-page")}><span className="eyebrow muted" {...websiteElement("Wishlist-span-eyebrow")}>{websiteText("Wishlist-span-eyebrow", "text", "KEEP THE GOOD ONES CLOSE")}</span><h1 {...websiteElement("Wishlist-h1")}>{websiteText("Wishlist-h1", "text", "Your saved finds.")}</h1>{items.length?<div className="product-grid" {...websiteSection("Wishlist-product-grid")}>{items.map(p=><ProductCard key={p.id} product={p}/>)}</div>:<Empty title={websiteText("Wishlist-Empty", "title", "A little space for your favorites")} {...websiteElement("Wishlist-Empty")}><p {...websiteElement("Wishlist-p")}>{websiteText("Wishlist-p", "text", "Tap the heart on anything you love. We’ll keep it here.")}</p><Link to={websiteLink("Wishlist-Link-btn", "/shop")} className="btn" {...websiteElement("Wishlist-Link-btn")}>{websiteText("Wishlist-Link-btn", "text", "Find a favorite")}</Link></Empty>}</div>;}
function Sell({invite}:{invite:string}){const s=useShop(),[error,setError]=useState(''),[done,setDone]=useState(false),[busy,setBusy]=useState(false);useEffect(()=>{if(invite&&s.user)api('/invitations/accept',{token:invite}).then(()=>{s.refresh();s.notify(t("Invitation accepted"));}).catch(e=>setError(e.message));},[invite,s.user?.id]);async function submit(e:FormEvent<HTMLFormElement>){e.preventDefault();setBusy(true);const form=new FormData(e.currentTarget);try{await api('/vendor/application',{...Object.fromEntries(form),acceptPolicies:form.get('acceptPolicies')==='on'});await s.refresh();setDone(true);}catch(e:any){setError(e.message);}finally{setBusy(false);}}return <div className="container page" {...websiteSection("Sell-page")}><div className="sell-hero" {...websiteSection("Sell-sell-hero")}><span className="eyebrow" {...websiteElement("Sell-span-eyebrow")}>{websiteText("Sell-span-eyebrow", "text", "YOUR BIG IDEA BELONGS HERE")}</span><h1 {...websiteElement("Sell-h1")}>{websiteText("Sell-h1", "text", "A little store.")}<br/>{websiteText("Sell-h1", "text-1", "A world of possibility.")}</h1><p {...websiteElement("Sell-p")}>{websiteText("Sell-p", "text", "Bring your products, your perspective, and your story.")}<br/>{websiteText("Sell-p", "text-1", "We’ll bring them together with a community of curious shoppers.")}</p></div><div className="narrow"><ErrorBox error={error}/>{done?<div className="panel"><CheckCircle2 size={40}/><h2 {...websiteElement("Sell-h2")}>{websiteText("Sell-h2", "text", "Your story starts here.")}</h2><p {...websiteElement("Sell-p-2")}>{websiteText("Sell-p-2", "text", "Your application is in review. Visit your workspace to complete payment onboarding and draft your first products.")}</p><Link to={websiteLink("Sell-Link-btn", "/vendor")} className="btn" {...websiteElement("Sell-Link-btn")}>{websiteText("Sell-Link-btn", "text", "Open your workspace")}</Link></div>:!s.user?<div className="panel"><h2 {...websiteElement("Sell-h2-2")}>{websiteText("Sell-h2-2", "text", "First, make yourself at home.")}</h2><p {...websiteElement("Sell-p-3")}>{websiteText("Sell-p-3", "text", "Create and verify your account to start your store application.")}</p><Link to={websiteLink("Sell-Link-btn-2", "/account")} className="btn" {...websiteElement("Sell-Link-btn-2")}>{websiteText("Sell-Link-btn-2", "text", "Create an account")} <ArrowRight size={16}/></Link></div>:<form className="panel" onSubmit={submit}><h2 {...websiteElement("Sell-h2-3")}>{websiteText("Sell-h2-3", "text", "Tell us about your store.")}</h2><p className="muted" {...websiteElement("Sell-p-muted")}>{websiteText("Sell-p-muted", "text", "A real business starts with a few good details.")}</p><Field label={websiteText("Sell-Field", "label", "Business / store name")} name="name" required minLength={2} maxLength={120} {...websiteElement("Sell-Field")}/><Field label={websiteText("Sell-Field-2", "label", "Store URL slug")} name="slug" pattern="[a-z0-9]+(-[a-z0-9]+)*" placeholder={websiteText("Sell-Field-2", "placeholder", "your-store-name")} minLength={3} maxLength={60} required {...websiteElement("Sell-Field-2")}/><div className="field-pair"><Field label={websiteText("Sell-Field-3", "label", "Business country (two-letter code)")} name="country" pattern="[A-Z]{2}" placeholder={websiteText("Sell-Field-3", "placeholder", "US")} required {...websiteElement("Sell-Field-3")}/><label className="field"><span {...websiteElement("Sell-span")}>{websiteText("Sell-span", "text", "Primary category")}</span><select name="category">{s.categories.map((c:any)=><option value={c.slug} key={c.slug}>{categoryTitle(c)}</option>)}</select></label></div><Field label={websiteText("Sell-Field-4", "label", "Business contact details")} name="contact" minLength={5} required {...websiteElement("Sell-Field-4")}/><label className="field"><span {...websiteElement("Sell-span-2")}>{websiteText("Sell-span-2", "text", "Your story")}</span><textarea name="description" maxLength={2000} required placeholder={websiteText("Sell-textarea", "placeholder", "What makes your store yours?")} {...websiteElement("Sell-textarea")}/></label><label className="checkbox" {...websiteElement("Sell-label-checkbox")}><input name="acceptPolicies" type="checkbox" required/>{websiteText("Sell-label-checkbox", "text", "I accept the")} <Link to={websiteLink("Sell-Link", "/policies")} {...websiteElement("Sell-Link")}>{websiteText("Sell-Link", "text", "commission, payout, and return policies (2026-01)")}</Link>.</label><p className="test-note" {...websiteElement("Sell-p-test-note")}>{websiteText("Sell-p-test-note", "text", "The illustrative commission is 10% of discounted product sales, excluding shipping and tax. Live terms require host confirmation. Seller verification is handled by the payment provider.")}</p><button className="btn" disabled={busy||!s.user.verified} {...websiteElement("Sell-button-btn")}>{busy?websiteText("Sell-button-btn", "text", "Submitting…"):s.user.verified?websiteText("Sell-button-btn", "text-1", "Submit your application"):websiteText("Sell-button-btn", "text-2", "Verify your email first")}<ArrowRight size={16}/></button></form>}</div></div>;}
function TokenPage({type,token,variantId}:{type:string;token:string;variantId?:string}){const s=useShop(),[error,setError]=useState(''),[done,setDone]=useState(false);return <div className="container page narrow" {...websiteSection("TokenPage-page")}><div className="panel"><h1 {...websiteElement("TokenPage-h1")}>{type==='verify'?websiteText("TokenPage-h1", "text", "Verify your email."):type==='unsubscribe'?websiteText("TokenPage-h1", "text-1", "Manage your reminders."):websiteText("TokenPage-h1", "text-2", "Bring your bag along.")}</h1><ErrorBox error={error}/>{done?<><p {...websiteElement("TokenPage-p")}>{websiteText("TokenPage-p", "text", "You’re all set.")}</p><Link className="btn" to={type==='verify'?'/sell':checkoutPath(type==='handoff'?variantId:undefined)} {...websiteElement("TokenPage-Link-btn")}>{websiteText("TokenPage-Link-btn", "text", "Continue")} <ArrowRight size={16}/></Link></>:<><p {...websiteElement("TokenPage-p-2")}>{type==='verify'?websiteText("TokenPage-p-2", "text", "Confirm this email address to finish setting up your account."):type==='unsubscribe'?websiteText("TokenPage-p-2", "text-1", "Confirm to stop recovery reminders for this bag."):websiteText("TokenPage-p-2", "text-2", "Securely continue from your store to Lacuponera Digital checkout. This link can be used once.")}</p><button className="btn" onClick={async()=>{try{await api(type==='verify'?'/auth/verify':type==='unsubscribe'?'/cart/recovery-unsubscribe':'/cart/handoff/accept',{token});await s.refresh();setDone(true);}catch(e:any){setError(e.message);}}} {...websiteElement("TokenPage-button-btn")}>{websiteText("TokenPage-button-btn", "text", "Confirm & continue")}</button></>}</div></div>;}
function InfoPage({type}:{type:string}){const shop=useShop();return <div className="container page narrow" {...websiteSection("InfoPage-page")}><span className="eyebrow muted" {...websiteElement("InfoPage-span-eyebrow")}>{websiteText("InfoPage-span-eyebrow", "text", "A LITTLE CLARITY GOES A LONG WAY")}</span><h1 {...websiteElement("InfoPage-h1")}>{type==='/about'?websiteText("InfoPage-h1", "text", "Good finds. Great people."):type==='/support'?websiteText("InfoPage-h1", "text-1", "We’re here to help."):websiteText("InfoPage-h1", "text-2", "The details that matter.")}</h1>{type==='/about'?<p className="lead">{t(shop.demo?"Lacuponera Digital brings independent stores into one thoughtfully curated marketplace. This local development edition uses sample stores and products, with test payments clearly labeled.":"Lacuponera Digital brings independent stores into one thoughtfully curated marketplace.")}</p>:type==='/support'?<><h2 {...websiteElement("InfoPage-h2")}>{websiteText("InfoPage-h2", "text", "Your order, all in one place.")}</h2><p {...websiteElement("InfoPage-p")}>{websiteText("InfoPage-p", "text", "Use the secure link saved at checkout, or sign in to view account orders. Each store’s delivery progress is shown separately. Return requests can be opened directly from an eligible order item.")}</p><Link to={websiteLink("InfoPage-Link-btn", "/account")} className="btn" {...websiteElement("InfoPage-Link-btn")}>{websiteText("InfoPage-Link-btn", "text", "Go to your account")}</Link><h2 {...websiteElement("InfoPage-h2-2")}>{websiteText("InfoPage-h2-2", "text", "Sellers, make yourself at home.")}</h2><p {...websiteElement("InfoPage-p-2")}>{websiteText("InfoPage-p-2", "text", "Your workspace includes product management, order fulfillment, return requests, statements, and your setup checklist.")}</p><Link to={websiteLink("InfoPage-Link-text-link", "/vendor")} className="text-link" {...websiteElement("InfoPage-Link-text-link")}>{websiteText("InfoPage-Link-text-link", "text", "Open seller workspace")} <ArrowRight size={16}/></Link></>:<><h2 {...websiteElement("InfoPage-h2-3")}>{websiteText("InfoPage-h2-3", "text", "Shopping & returns")}</h2><p {...websiteElement("InfoPage-p-3")}>{websiteText("InfoPage-p-3", "text", "Each store lists its own processing times and return terms. Delivery methods and prices are grouped by store at checkout. Request a return from your order page before sending anything back.")}</p><h2 {...websiteElement("InfoPage-h2-4")}>{websiteText("InfoPage-h2-4", "text", "Seller policy · version 2026-01")}</h2><p {...websiteElement("InfoPage-p-4")}>{websiteText("InfoPage-p-4", "text", "The development default commission is 10% of product subtotal after discounts, excluding tax and shipping. Provider processing fees, transfers, and bank payouts are separate. This illustrative policy must be confirmed before live selling.")}</p><h2 {...websiteElement("InfoPage-h2-5")}>{websiteText("InfoPage-h2-5", "text", "Privacy")}</h2><p {...websiteElement("InfoPage-p-5")}>{websiteText("InfoPage-p-5", "text", "Lacuponera Digital uses host-only session cookies for account and cart access. Payment details are collected on the configured payment provider’s hosted checkout. Guest order links are scoped and expire after 30 days. Do not share them.")}</p><h2 {...websiteElement("InfoPage-h2-6")}>{websiteText("InfoPage-h2-6", "text", "Local development edition")}</h2><p {...websiteElement("InfoPage-p-6")}>{websiteText("InfoPage-p-6", "text", "Sample catalog items and test transactions are not real offers or payments. Operating countries, seller eligibility, tax policy, payout terms, SMTP delivery, and production domain provisioning must be confirmed before launch.")}</p></>}</div>;}
