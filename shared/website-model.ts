export const locales = ['en', 'es'] as const;
export type Locale = typeof locales[number];
export type Localized = Partial<Record<Locale, string>>;
export const themeKeys = ['primary','secondary','accent','background','surface','text','links','buttons','hover','focus'] as const;
export type Theme = Partial<Record<typeof themeKeys[number], string>>;

export type SiteSection = {theme?: Theme; background?: string; hidden?: boolean};
export type SiteElement = {
  text?: Record<string, Localized>; theme?: Theme; image?: string; href?: string; hidden?: boolean;
};
export type MenuTarget = {kind: 'page'|'category'|'url'; value: string};
export type MenuItem = {id: string; parent: string|null; label: Localized; target: MenuTarget; visible: boolean};
export const menuSlots = ['header','footer','mobile'] as const;
export type MenuSlot = typeof menuSlots[number];
export type SiteCategory = {
  slug: string; name: string; label: Localized; image: string|null;
  visible: boolean; parent: string|null;
};
export const shopPageSizeMin = 100;
export const shopPageSizeMax = 250;

export function isShopPageSize(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= shopPageSizeMin && value <= shopPageSizeMax;
}

export type Website = {
  primaryLanguage: Locale;
  shopPageSize?: number;
  branding: {logo?: string; favicon?: string};
  theme: Theme;
  sections: Record<string, SiteSection>;
  elements: Record<string, SiteElement>;
  menus: Partial<Record<MenuSlot, MenuItem[]>>;
  categories: SiteCategory[]|null;
  categoryDeletions?: Record<string, string|null>;
};
export const defaultWebsite: Website = {
  primaryLanguage: 'en', shopPageSize: shopPageSizeMin, branding: {logo:'/logo.svg', favicon:'/logo.svg'},
  theme: {}, sections: {}, elements: {}, menus: {}, categories: null
};

export function normalizeWebsiteCategories(website: Website): Website {
  if (!website.categories) return website;
  const categories = website.categories.map(category => {
    const label: Localized = {};
    for (const locale of locales) {
      const value: unknown = category.label?.[locale];
      if (typeof value === 'string') label[locale] = value;
      else if (value && typeof value === 'object' && 'name' in value && typeof value.name === 'string') {
        label[locale] = value.name;
      }
    }
    return {...category,label};
  });
  return {...website,categories};
}

export type GalleryMedia = {
  id: string; listingId?: string; storageKey: string; mediaType: 'image'|'video';
  position: number; isCover: boolean; poster?: string|null; altText: Localized; caption: Localized;
};

export function localized(values: Localized | undefined, selected: Locale, primary: Locale, fallback = '') {
  return values?.[selected]?.trim() || values?.[primary]?.trim() || fallback;
}

export function acyclic(rows: readonly {id: string; parent: string|null}[]) {
  const parents = new Map(rows.map(row => [row.id, row.parent]));
  if (parents.size !== rows.length) return false;
  for (const row of rows) {
    const visited = new Set([row.id]);
    let parent = row.parent;
    while (parent !== null) {
      if (!parents.has(parent) || visited.has(parent)) return false;
      visited.add(parent);
      parent = parents.get(parent)!;
    }
  }
  return true;
}

export function safeHref(value: string) {
  if ([...value].some(character => character.charCodeAt(0) <= 32 || character === '\\')) return false;
  if (value.startsWith('#')) return /^#[\w-]+$/.test(value);
  if (value.startsWith('/')) {
    try {
      const decoded = decodeURIComponent(value);
      return !decoded.startsWith('//') && ![...decoded].some(character => character.charCodeAt(0)<32 || character==='\\');
    } catch { return false; }
  }
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password;
  } catch { return false; }
}

export const mediaPlaceholder = '/logo.svg';
export function galleryCover(items: readonly GalleryMedia[], fallback?: string|null) {
  const cover = items.find(item => item.isCover) || items[0];
  if (!cover) return fallback || mediaPlaceholder;
  return cover.mediaType === 'video' ? cover.poster || mediaPlaceholder : cover.storageKey;
}

export function orderedGallery<T extends {isCover: boolean}>(items: readonly T[]) {
  const selected = Math.max(0, items.findIndex(item => item.isCover));
  return items.map((item, position) => ({...item, position, isCover: position === selected}));
}
