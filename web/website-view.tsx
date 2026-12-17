import {useSyncExternalStore, type CSSProperties, type ReactNode} from 'react';
import {defaultWebsite, localized, normalizeWebsiteCategories, safeHref, themeKeys, type Locale, type MenuItem, type MenuSlot, type SiteCategory, type Theme, type Website} from '../shared/website-model';
import {language, setLocale, t} from './i18n';

let current = defaultWebsite;
let version = 0;
let preview = false;
let limits = {count:18,videoMB:24,imageMB:6};
const listeners = new Set<()=>void>();
const subscribe = (listener:()=>void) => {listeners.add(listener);return ()=>{listeners.delete(listener);};};
const snapshot = () => version;

export function preferredWebsiteLanguage(value: string|null|undefined, primary: Locale): Locale {
  return value==='en'||value==='es'?value:primary;
}

function visitorChoice() {
  try { return localStorage.getItem('ld-language') || document.cookie.match(/(?:^|; )ld_language=(en|es)(?:;|$)/)?.[1]; }
  catch { return document.cookie.match(/(?:^|; )ld_language=(en|es)(?:;|$)/)?.[1]; }
}

export function useWebsiteRevision() { return useSyncExternalStore(subscribe,snapshot,snapshot); }
export function websiteSettings() { return current; }
export function isWebsitePreview() { return preview; }
export function websiteMediaLimits() { return limits; }

export function websiteDefaultColors(): Theme {
  const styles=getComputedStyle(document.documentElement);
  return Object.fromEntries(themeKeys.map(key=>[key,styles.getPropertyValue(`--palette-${key}`).trim()]));
}

function applyLanguage(selected: Locale) {
  setLocale(selected,current.primaryLanguage);
  document.documentElement.lang=selected;
}

function announce() {
  version++;
  for (const listener of listeners) listener();
}

export function applyWebsite(website: Website, nextLimits=limits, isPreview=preview) {
  current=normalizeWebsiteCategories(website);
  limits=nextLimits;
  preview=isPreview;
  const root=document.documentElement;
  for (const token of themeKeys) {
    const value=website.theme[token];
    if (value) root.style.setProperty(`--site-${token}`,value);
    else root.style.removeProperty(`--site-${token}`);
    root.toggleAttribute(`data-site-has-${token}`,Boolean(value));
  }
  applyLanguage(preferredWebsiteLanguage(preview ? null : visitorChoice(),website.primaryLanguage));
  let favicon=document.querySelector<HTMLLinkElement>('link[rel="icon"]');
  if (!favicon) {
    favicon=document.createElement('link');
    favicon.rel='icon';
    document.head.append(favicon);
  }
  favicon.removeAttribute('type');
  favicon.href=website.branding.favicon||'/logo.svg';
  announce();
}

export function changeWebsiteLanguage(selected: Locale) {
  try { localStorage.setItem('ld-language',selected); } catch { /* The cookie still records the choice. */ }
  document.cookie=`ld_language=${selected}; path=/; max-age=31536000; SameSite=Lax${location.protocol==='https:'?'; Secure':''}`;
  applyLanguage(selected);
  announce();
}

export function websiteText(element: string, field: string, source: string, ...values: unknown[]) {
  const override = localized(current.elements[element]?.text?.[field],language,current.primaryLanguage);
  return override ? override.replace(/\{(\d+)\}/g,(match,index:string)=>String(values[Number(index)]??match)) : t(source,...values);
}

export function websiteImage(element: string, fallback: string | undefined) {
  return current.elements[element]?.image || fallback;
}

export function websiteLink(element: string, fallback: string) {
  const target=current.elements[element]?.href;
  return target&&safeHref(target)?target:fallback;
}

function styles(theme: Theme | undefined, original?: CSSProperties, background?: string, container=false) {
  if (!theme && !background) return original;
  const style: Record<string,unknown>={...original};
  for (const key of themeKeys) {
    if (theme?.[key]) style[`--site-${key}`]=theme[key];
  }
  if (theme?.text) style.color=theme.text;
  if (container && (theme?.background||theme?.surface)) style.backgroundColor=theme.background||theme.surface;
  if (background) {
    style.backgroundImage=`url(${JSON.stringify(background)})`;
    style.backgroundSize='cover';
    style.backgroundPosition='center';
  }
  return style as CSSProperties;
}

function themeFlags(theme?:Theme) {
  return Object.fromEntries(themeKeys.filter(key=>theme?.[key]).map(key=>[`data-site-has-${key}`,true]));
}

export function websiteSection(section: string, original?: CSSProperties) {
  const area=current.sections[section];
  return {'data-site-section':section,hidden:area?.hidden||undefined,
    ...themeFlags(area?.theme),style:styles(area?.theme,original,area?.background,true)};
}

export function websiteElement(element: string, original?: CSSProperties, section?: string) {
  const item=current.elements[element];
  const area=section ? current.sections[section] : undefined;
  const theme=item?.theme||area?.theme ? {...area?.theme,...item?.theme} : undefined;
  return {'data-site-section':section,'data-site-element':element,hidden:item?.hidden||area?.hidden||undefined,
    ...themeFlags(theme),style:styles(theme,original,area?.background,true)};
}

export function categoryTitle(category: {name: string;label?: SiteCategory['label']}) {
  const existing = t(category.name);
  return localized(category.label,language,current.primaryLanguage,existing);
}

export function homepageCategorySection(slug: string) { return `Home-category-products-${slug}`; }

export function websiteMenu(slot: MenuSlot) { return current.menus[slot]; }
export function menuHref(item: MenuItem) { return item.target.value; }

export function WebsiteMenu({items, className=''}:{items:MenuItem[];className?:string}) {
  function subtree(parent: string|null): ReactNode[] {
    return items.filter(item=>item.parent===parent&&item.visible).map(item=>{
      const children=items.some(child=>child.parent===item.id&&child.visible);
      const label=localized(item.label,language,current.primaryLanguage,item.target.value);
      return <li key={item.id}>{children
        ? <details><summary>{label}</summary><a href={menuHref(item)}>{label}</a><ul>{subtree(item.id)}</ul></details>
        : <a href={menuHref(item)}>{label}</a>}</li>;
    });
  }
  return <ul className={`website-menu ${className}`}>{subtree(null)}</ul>;
}

export function WebsiteLanguageSwitcher() {
  return <label className="website-language">
    <span>{t('Language')}</span>
    <select value={language} onChange={event=>changeWebsiteLanguage(event.target.value as Locale)}>
      <option lang="en" value="en">English</option><option lang="es" value="es">Español</option>
    </select>
  </label>;
}
