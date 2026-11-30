/**
 * Browsing the offline catalog: which categories there are, which products a
 * search names, and how a product is described to the rest of the app.
 *
 * The index ships with the app, so this is pure text in, rows out: no React and
 * no generated files, and the offline suite can prove the rules. A category's
 * own file is parsed only when its loader is called, so opening the browser
 * never reads every pack.
 */

import { normalizeIdentity, type CatalogCategory, type CatalogIndexRow, type CatalogText } from './catalog';

/** One category as the browser lists it: its id, its name, and how many products it holds. */
export type CatalogCategoryCard = { id: string; name: CatalogText; count: number };

/** The name of a category in the reader's language, falling back to English. */
export function categoryName(name: CatalogText, language: 'en' | 'tr'): string {
  return name[language] || name.en;
}

/**
 * Every category the index mentions, in the order the loaders list them, with
 * its product count. A category the loaders do not know is skipped, so a stale
 * index cannot offer a screen that cannot open.
 */
export function categoryCards(
  index: readonly CatalogIndexRow[],
  loaderIds: readonly string[],
  names: Readonly<Record<string, CatalogText>>,
): CatalogCategoryCard[] {
  const counts = new Map<string, number>();
  for (const row of index) counts.set(row.c, (counts.get(row.c) ?? 0) + 1);
  const out: CatalogCategoryCard[] = [];
  for (const id of loaderIds) {
    const name = names[id];
    const count = counts.get(id) ?? 0;
    if (!name || count === 0) continue;
    out.push({ id, name, count });
  }
  return out;
}

/** What a search looks for in a row: its label, model, aliases and brand, folded. */
function searchable(row: CatalogIndexRow): string {
  return normalizeIdentity([row.l, row.m, row.b, ...row.a].join(' '));
}

/**
 * The products whose name, model, alias or brand contains every word of the
 * query, in the index's own order, at most `limit`. An empty query is nothing
 * to search for, not everything.
 */
export function searchCatalog(index: readonly CatalogIndexRow[], query: string, limit = 40): CatalogIndexRow[] {
  const words = query.trim().split(/\s+/).map((word) => normalizeIdentity(word)).filter(Boolean);
  if (!words.length) return [];
  const out: CatalogIndexRow[] = [];
  for (const row of index) {
    const haystack = searchable(row);
    if (!words.every((word) => haystack.includes(word))) continue;
    out.push(row);
    if (out.length >= limit) break;
  }
  return out;
}

/** The question "Ask Kriko" sends for a product, in the reader's language. */
export function askQuestion(label: string, language: 'en' | 'tr'): string {
  return language === 'tr'
    ? `${label} alınır mı? Bilinen sorunları ve nelere dikkat edilmesi gerektiğini söyle.`
    : `Should I buy the ${label}? Tell me what is known to go wrong and what to check first.`;
}

/** The products of a loaded category, as rows the browser can open. */
export function productsOf(category: CatalogCategory): { brand: string; model: string; label: string; findings: number }[] {
  return category.products.map((product) => ({
    brand: product.brand,
    model: product.model,
    label: product.label,
    findings: product.findings.length,
  }));
}
