import { browser } from 'wxt/browser';
import { categoryCards, productsOf, searchCatalog } from '@engine/catalogBrowse';
import { findProduct, type CatalogCategory, type CatalogIndexRow, type CatalogProduct } from '@engine/catalog';
import { CATEGORY_NAMES } from '../../../src/catalog/names';

import rawIndex from '../../../src/catalog/index.json';
import { idbGet, idbPut } from '../storage/idb';

export const CATALOG_INDEX = rawIndex as CatalogIndexRow[];

const loaders = import.meta.glob('../../../src/catalog/data/*.json', { eager: false }) as Record<
  string,
  () => Promise<{ default: CatalogCategory }>
>;

const LOADER_IDS = Object.keys(loaders)
  .map((path) => path.split('/').pop()?.replace(/\.json$/, '') ?? '')
  .filter(Boolean)
  .sort();

function cacheKey(id: string): string {
  try {
    return `${browser?.runtime?.getManifest?.()?.version || 'dev'}:${id}`;
  } catch {
    return `dev:${id}`;
  }
}

export function categories(language: 'en' | 'tr') {
  return categoryCards(CATALOG_INDEX, LOADER_IDS, CATEGORY_NAMES).map((card) => ({
    ...card,
    label: card.name[language] || card.name.en,
  }));
}

export function searchProducts(query: string, limit = 40) {
  return searchCatalog(CATALOG_INDEX, query, limit);
}

export async function loadCategory(id: string): Promise<CatalogCategory | null> {
  const key = cacheKey(id);
  try {
    const cached = await idbGet<CatalogCategory>('catalog', key);
    if (cached) return cached;
  } catch {
    // Fall back to the bundled JSON when IndexedDB is unavailable.
  }
  const loader = loaders[`../../../src/catalog/data/${id}.json`];
  if (!loader) return null;
  try {
    const category = (await loader()).default;
    try {
      await idbPut('catalog', key, category);
    } catch {
      // Cache write failure should not discard the loaded category.
    }
    return category;
  } catch {
    return null;
  }
}

export async function productFor(row: CatalogIndexRow): Promise<CatalogProduct | null> {
  const category = await loadCategory(row.c);
  return category ? findProduct(category, row) : null;
}

export function productsIn(category: CatalogCategory) {
  return productsOf(category);
}
