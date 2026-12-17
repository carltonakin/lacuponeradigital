import {describe, expect, it} from 'vitest';
import {defaultWebsite, normalizeWebsiteCategories, type Website} from '../shared/website-model';
import {chooseLanguage, listingCopy, translate} from '../web/i18n';

describe('storefront language', () => {
  it('uses the first supported device preference and defaults to English', () => {
    expect(chooseLanguage(['es-MX', 'en-US'])).toBe('es');
    expect(chooseLanguage(['fr-CA', 'es-419', 'en'])).toBe('es');
    expect(chooseLanguage(['en-GB', 'es'])).toBe('en');
    expect(chooseLanguage(['de'])).toBe('en');
  });

  it('keeps the English interface and interpolates Spanish messages', () => {
    expect(translate('Add to bag', 'en')).toBe('Add to bag');
    expect(translate('Add to bag', 'es')).toBe('Añadir a la bolsa');
    expect(translate('Shopping bag, {0} items', 'es', 3)).toBe('Bolsa de compras, 3 artículos');
  });

  it('shows translated product names and variants in the catalog and cart', () => {
    const listing = {name: 'Canvas tote', description: 'Canvas', sku: 'TOTE', label: 'Sand',
      data: {catalogPreview: true, translations: {es: {name: 'Bolso de lona', description: 'Lona', variantLabels: {TOTE: 'Arena'}}}}};
    expect(listingCopy(listing, 'en')).toMatchObject({name: 'Canvas tote', label: 'Sand', preview: true});
    expect(listingCopy(listing, 'es')).toMatchObject({name: 'Bolso de lona', description: 'Lona', label: 'Arena'});
    expect(listingCopy({...listing, data: undefined, productData: JSON.stringify(listing.data)}, 'es').label).toBe('Arena');
    expect(listingCopy({name: 'Original vendor title'}, 'es').name).toBe('Original vendor title');
  });

  it('reads older category translations alongside plain-text labels', () => {
    const category = {slug: 'beauty', name: 'Beauty', image: null, visible: true, parent: null,
      label: {en: 'Beauty', es: {name: 'Belleza'}}};
    const website = {...defaultWebsite, categories: [category]} as unknown as Website;
    expect(normalizeWebsiteCategories(website).categories).toEqual([
      {...category, label: {en: 'Beauty', es: 'Belleza'}}
    ]);
    expect(category.label.es).toEqual({name: 'Belleza'});
    expect(normalizeWebsiteCategories(defaultWebsite).categories).toBeNull();
  });
});
