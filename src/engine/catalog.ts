/**
 * The offline product catalog: the shapes of the generated data, the rule that
 * decides which product a question names, and the findings a product shows.
 *
 * tools/build-catalog.py writes the data from the kriko packs; this file only
 * reads it. The matching is strict on purpose: a wrong product's problems shown
 * as fact is the worst outcome, and a miss only costs an instant card.
 *
 * Pure text in, rows out: no React and no generated files here, so the offline
 * suite can run it under plain Node.
 */

export type CatalogSeverity = 'high' | 'medium' | 'low';

/** English and Turkish text for one field. */
export type CatalogText = { en: string; tr: string };

/** One sourced problem: the claim, its severity, and the https page and quote that prove it. */
export type CatalogFinding = {
  severity: CatalogSeverity;
  title: CatalogText;
  body: CatalogText;
  advice: CatalogText;
  url: string;
  quote: string;
};

/** One product with its findings, the most serious first. */
export type CatalogProduct = {
  brand: string;
  model: string;
  label: string;
  findings: CatalogFinding[];
};

/** One pack: its name in each language and every product it knows. */
export type CatalogCategory = {
  category: string;
  name: CatalogText;
  products: CatalogProduct[];
};

/**
 * One product in the matching index, with short keys to keep the file small:
 * b brand, m model, l label, a aliases, c category id, n finding count.
 */
export type CatalogIndexRow = {
  b: string;
  m: string;
  l: string;
  a: string[];
  c: string;
  n: number;
};

/** What a question says about a product: a structured pair, free text, or both. */
export type CatalogQuery = { brand?: string; model?: string; product?: string; text?: string };

/** Turkish letters that NFKD does not reduce to a plain letter. */
const TURKISH_FOLD: Readonly<Record<string, string>> = {
  'ı': 'i', 'İ': 'i', 'ş': 's', 'Ş': 's', 'ç': 'c', 'Ç': 'c',
  'ğ': 'g', 'Ğ': 'g', 'ö': 'o', 'Ö': 'o', 'ü': 'u', 'Ü': 'u',
};

/**
 * Words that continue a model name, so "S8 Pro" is not "S8" and "S8 MaxV" is not
 * "S8". A digit right after a model name continues it too; that is checked in code.
 */
const MODEL_QUALIFIERS = new Set([
  'pro', 'max', 'maxv', 'ultra', 'plus', 'lite', 'mini', 'se', 'fe', 's', 'x', 'xl', 'air',
  'neo', 'combo', 'slim', 'master', 'edge', 'gen', 'mk', 'e', 'v', 'evo', 'prime', 'elite',
  'turbo', 'ti', 'super', 'go', 'pure', 'core', 'nano', 'omni', 'ii', 'iii', 'iv',
]);

/** The longest name, in words, that text can match. Longer names are not matched by text. */
const MAX_NAME_WORDS = 8;

/**
 * Lowercase with accents and Turkish letters folded to plain letters, and combining
 * marks dropped. A plus sign reads as the word plus, so "A9+" and "A9" stay apart.
 */
function fold(text: string): string {
  return text
    .replace(/\+/g, ' plus ')
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .replace(/[ıİşŞçÇğĞöÖüÜ]/gu, (char) => TURKISH_FOLD[char])
    .toLowerCase();
}

/** Lowercase letters and digits only, Turkish folded: "Bambu Lab A1 Mini" becomes "bambulaba1mini". */
export function normalizeIdentity(text: string): string {
  return fold(text).replace(/[^\p{L}\p{N}]/gu, '');
}

/**
 * Product lines that only one maker sells, so naming the line names the brand:
 * people type "iPhone 15", not "Apple iPhone 15". Kept short and explicit; a
 * word that two makers use (Pro, Buds, Watch) must never be added here.
 */
const LINE_BRANDS: Readonly<Record<string, string>> = {
  iphone: 'apple', ipad: 'apple', airpods: 'apple', macbook: 'apple',
  galaxy: 'samsung',
  playstation: 'sony', ps5: 'sony',
  pixel: 'google',
  redmi: 'xiaomi', poco: 'xiaomi',
  thinkpad: 'lenovo',
  kindle: 'amazon',
};

/** The words of a text, folded, with every separator dropped. */
function tokenize(text: string): string[] {
  return fold(text).split(/[^\p{L}\p{N}]+/u).filter((token) => token.length > 0);
}

/** True when a word right after a model name would make it a different model. */
function continuesModel(token: string): boolean {
  return MODEL_QUALIFIERS.has(token) || /\d/.test(token);
}

/**
 * The names a row can be found by, as normalised keys without the brand: its
 * label, its model and its aliases. The brand alone is never a key, and a key
 * shorter than two characters is dropped.
 */
function nameKeys(row: CatalogIndexRow): string[] {
  const keys = new Set<string>();
  for (const name of [row.l, row.m, ...row.a]) {
    let key = normalizeIdentity(name);
    if (row.b && key.startsWith(row.b)) key = key.slice(row.b.length);
    if (key.length >= 2 && key !== row.b) keys.add(key);
  }
  return [...keys];
}

/**
 * Every run of up to MAX_NAME_WORDS words, joined without separators, mapped to
 * the positions right after it. "S8 Pro" and "s8pro" both key the same run.
 */
function wordRuns(tokens: readonly string[]): Map<string, number[]> {
  const runs = new Map<string, number[]>();
  for (let start = 0; start < tokens.length; start += 1) {
    let joined = '';
    const stop = Math.min(tokens.length, start + MAX_NAME_WORDS);
    for (let end = start; end < stop; end += 1) {
      joined += tokens[end];
      const ends = runs.get(joined) ?? [];
      ends.push(end + 1);
      runs.set(joined, ends);
    }
  }
  return runs;
}

/**
 * The longest name of a row that the text names, in a place where the name is
 * not the start of a longer model. 0 when no place is left.
 */
function longestNameMatch(
  row: CatalogIndexRow,
  tokens: readonly string[],
  runs: Map<string, number[]>,
  sameBrand: readonly { row: CatalogIndexRow; keys: string[] }[],
): number {
  let best = 0;
  for (const key of nameKeys(row)) {
    for (const end of runs.get(key) ?? []) {
      const next = tokens[end];
      if (next !== undefined) {
        if (continuesModel(next)) continue;
        // Another model of the same brand starts with this name and the next word,
        // so "Dyson V15 Detect" must not fall back to a plain "V15".
        const longer = `${key}${next}`;
        const rival = sameBrand.some((other) => other.row !== row && other.keys.some((k) => k.startsWith(longer)));
        if (rival) continue;
      }
      best = Math.max(best, key.length);
    }
  }
  return best;
}

/** The one row whose brand and model equal the query's, or null when none or several do. */
function matchStructured(index: readonly CatalogIndexRow[], brand: string, model: string): CatalogIndexRow | null {
  const bare = model.startsWith(brand) && model.length > brand.length ? model.slice(brand.length) : model;
  const hits = index.filter((row) => row.b === brand && (row.m === model || row.m === bare));
  return hits.length === 1 ? hits[0] : null;
}

/**
 * The row a text names. A row needs its brand in the text (or the query's brand,
 * or a product line only that brand sells) and one of its names as a run of words that is not followed by a word that
 * continues the model. The longest name wins; a tie between products returns null.
 */
function matchByText(index: readonly CatalogIndexRow[], tokens: readonly string[], brand: string): CatalogIndexRow | null {
  const runs = wordRuns(tokens);
  const byBrand = new Map<string, { row: CatalogIndexRow; keys: string[] }[]>();
  for (const row of index) {
    const list = byBrand.get(row.b) ?? [];
    list.push({ row, keys: nameKeys(row) });
    byBrand.set(row.b, list);
  }

  // A line only one maker sells stands in for that maker's name.
  const implied = new Set(tokens.map((token) => LINE_BRANDS[token]).filter(Boolean));

  const scored: { row: CatalogIndexRow; length: number }[] = [];
  for (const row of index) {
    if (!row.b) continue;
    if (brand ? row.b !== brand : !(runs.has(row.b) || implied.has(row.b))) continue;
    const length = longestNameMatch(row, tokens, runs, byBrand.get(row.b) ?? []);
    if (length > 0) scored.push({ row, length });
  }
  if (scored.length === 0) return null;

  const top = Math.max(...scored.map((hit) => hit.length));
  const winners = scored.filter((hit) => hit.length === top);
  return winners.length === 1 ? winners[0].row : null;
}

/**
 * The index row a question names, or null. A query with both brand and model is
 * decided by those two alone, so a model that is not in the catalog never falls
 * back to a text that names a different one. Otherwise the product and text are
 * matched as words, and a brand alone, or no brand, never matches.
 */
export function matchCatalog(index: readonly CatalogIndexRow[], query: CatalogQuery): CatalogIndexRow | null {
  const brand = normalizeIdentity(query.brand ?? '');
  const model = normalizeIdentity(query.model ?? '');
  if (brand && model) return matchStructured(index, brand, model);
  const tokens = tokenize(`${query.product ?? ''} ${query.text ?? ''}`);
  if (tokens.length === 0) return null;
  return matchByText(index, tokens, brand);
}

/** The first `limit` findings of a product, in their stored order (most serious first). A new array. */
export function pickFindings(product: CatalogProduct, limit: number): CatalogFinding[] {
  return product.findings.slice(0, Math.max(0, Math.floor(limit)));
}

/** The product a row names inside its loaded category, or null when the category is another one. */
export function findProduct(category: CatalogCategory, row: CatalogIndexRow): CatalogProduct | null {
  if (category.category !== row.c) return null;
  return category.products.find((product) => product.brand === row.b && product.model === row.m) ?? null;
}
