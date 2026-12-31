import { browser } from 'wxt/browser';

/**
 * The products the reader pressed K on, newest first. One row per product, so
 * a second press moves the row up instead of adding a duplicate. Stored in
 * `browser.storage.local` so content scripts never touch webpage IndexedDB.
 */
export interface RememberedProduct {
  key: string;
  title: string;
  url: string;
  host: string;
  price: string;
  currency: string;
  brand: string;
  at: number;
}

const KEY = 'kriko.remember.v1';
export const REMEMBERED_LIMIT = 200;

function limit(value: unknown, max: number): string {
  return typeof value === 'string' ? value.slice(0, max) : '';
}

function clean(raw: unknown): RememberedProduct[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((row): row is Record<string, unknown> => Boolean(row) && typeof row === 'object' && typeof (row as Record<string, unknown>).title === 'string')
    .slice(0, REMEMBERED_LIMIT)
    .map((row) => ({
      key: limit(row.key, 300) || limit(row.title, 300),
      title: limit(row.title, 300),
      url: limit(row.url, 1000),
      host: limit(row.host, 160),
      price: limit(row.price, 40),
      currency: limit(row.currency, 8),
      brand: limit(row.brand, 80),
      at: Number(row.at) || Date.now(),
    }));
}

export async function readRemembered(): Promise<RememberedProduct[]> {
  try {
    const stored = await browser.storage.local.get(KEY);
    return clean(stored[KEY]);
  } catch {
    return [];
  }
}

export async function rememberedKeys(): Promise<Set<string>> {
  return new Set((await readRemembered()).map((row) => row.key));
}

export async function rememberProduct(product: Omit<RememberedProduct, 'at'> & { at?: number }): Promise<RememberedProduct[]> {
  const rows = await readRemembered();
  const entry: RememberedProduct = { ...product, at: product.at ?? Date.now() };
  const next = [entry, ...rows.filter((row) => row.key !== entry.key)].slice(0, REMEMBERED_LIMIT);
  await browser.storage.local.set({ [KEY]: next });
  return next;
}
