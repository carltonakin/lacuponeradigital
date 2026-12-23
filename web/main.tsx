import {createRoot} from 'react-dom/client';
import {App} from './App';
import {defaultWebsite} from '../shared/website-model';
import {t} from './i18n';
import {applyWebsite, useWebsiteRevision} from './website-view';
import './storefront-palette.css';
import './styles.css';
import './brand.css';
import './website.css';
import {Inventory} from './Inventory';

function Marketplace() {
  useWebsiteRevision();
  return <App/>;
}

async function launch() {
  const root=document.getElementById('root')!;
  const requestedPreview=new URLSearchParams(location.search).has('_websitePreview');
  let preview=false;
  let publishedRevision: number | undefined;
  let refreshing=false;
  async function refreshPublished() {
    if (refreshing) return;
    refreshing=true;
    try {
      const response=await fetch('/api/website',{cache:'no-store'});
      if (!response.ok) return;
      const {website,revision,mediaLimits}=await response.json();
      if (revision!==publishedRevision) {
        applyWebsite(website,mediaLimits,false);
        publishedRevision=revision;
      }
    } catch { /* Keep the last published settings if the connection drops. */ }
    finally {refreshing=false;}
  }
  try {
    let response=requestedPreview?await fetch('/api/admin/website/preview',{cache:'no-store'}):undefined;
    preview=Boolean(response?.ok);
    if (!preview) response=await fetch('/api/website',{cache:'no-store'});
    if (!response?.ok) throw new Error('Website settings unavailable');
    const {website,revision,mediaLimits}=await response.json();
    applyWebsite(website,mediaLimits,preview);
    if (!preview) publishedRevision=revision;
  } catch {
    applyWebsite(defaultWebsite);
  }
  root.inert=preview;
  document.title=t(document.title);
  createRoot(root).render(<Marketplace/>);
  if (!preview) {
    window.addEventListener('popstate',refreshPublished);
    window.addEventListener('focus',refreshPublished);
  }
}
if (location.pathname==='/inventory') {
  createRoot(document.getElementById('root')!).render(<Inventory/>);
} else void launch();
