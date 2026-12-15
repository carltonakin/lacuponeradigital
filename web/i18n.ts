import {spanish} from './spanish';

export type Language = 'en' | 'es';

export function chooseLanguage(preferences: readonly string[]): Language {
  for (const preference of preferences) {
    const base = preference.toLowerCase().split(/[-_]/)[0];
    if (base === 'en' || base === 'es') return base;
  }
  return 'en';
}

const preferences = typeof navigator === 'undefined' ? [] : [...(navigator.languages ?? []), navigator.language];
export let language: Language = 'en';
export let primaryLanguage: Language = 'en';
export let numberLocale = 'en-US';

export function setLocale(selected: Language, primary: Language) {
  language = selected;
  primaryLanguage = primary;
  numberLocale = preferences.find(preference => preference.toLowerCase().split('-')[0]===selected) ||
    (selected==='es'?'es':'en-US');
}

export function translate(source: string, target: Language, ...values: unknown[]) {
  const message = target === 'es' && Object.hasOwn(spanish, source) ? spanish[source] : source;
  return message.replace(/\{(\d+)\}/g, (placeholder, index: string) => String(values[Number(index)] ?? placeholder));
}

export const t = (source: string, ...values: unknown[]) => translate(source, language, ...values);

type ListingTranslation = {
  name?: string; description?: string; processingTime?: string; returnPolicy?: string;
  variantLabels?: Record<string, string>;
};
type ListingCopy = {
  name: string; description?: string; label?: string; sku?: string; returnPolicy?: string; processingTime?: string;
  data?: {translations?: {es?: ListingTranslation}};
  productData?: string | null; translations?: {es?: ListingTranslation};
};

export function listingCopy(item: ListingCopy, target: Language = language) {
  const data = item.data ?? (item.productData ? JSON.parse(item.productData) : undefined);
  const es = target === 'es' ? (data?.translations?.es ?? item.translations?.es) as ListingTranslation | undefined : undefined;
  return {
    name: es?.name?.trim() || item.name,
    description: es?.description?.trim() || item.description,
    label: (item.sku && es?.variantLabels?.[item.sku]) || item.label,
    processingTime: es?.processingTime ?? data?.processingTime ?? item.processingTime,
    returnPolicy: es?.returnPolicy ?? data?.returnPolicy ?? item.returnPolicy,
    preview: Boolean(data?.catalogPreview)
  };
}

export function variantLabel(item: ListingCopy, variant: {sku: string; label: string}) {
  return listingCopy({...item, ...variant}).label || variant.label;
}

export function statusLabel(value: string) {
  return t(value.replaceAll('_', ' '));
}

export function rentalUnit(unit: string, count = 1) {
  return t(count === 1 ? unit : `${unit}s`);
}

export function regionLabel(code: string, fallback: string) {
  return language === 'es' ? new Intl.DisplayNames([numberLocale], {type: 'region'}).of(code) || fallback : fallback;
}
