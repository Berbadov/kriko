/**
 * A product named in the answer, matched to the page that proved it.
 *
 * The agent writes its sources as citation tags ("the Lamp costs 49 € [2]"),
 * and its product cards carry the page's own title and host. A block of the
 * answer that cites a product page — or names the page's product in its own
 * words — earns that product standing right beside the sentence, instead of
 * every card piling up at the answer's end (the source list stays there).
 *
 * Pure text in, sources out: no React here, so the offline suite can prove
 * the matching.
 */

import type { Source } from './types';

/** The words a sentence is built from and never names a product by. */
const STOP = new Set([
  'the', 'and', 'for', 'with', 'this', 'that', 'from', 'has', 'have', 'was', 'were', 'are',
  'its', 'his', 'her', 'their', 'your', 'you', 'but', 'not', 'out', 'per', 'all', 'any',
  'price', 'cost', 'costs', 'buy', 'sale', 'new', 'used', 'review', 'reviews', 'product',
  'about', 'into', 'over', 'under', 'more', 'less', 'than', 'when', 'while', 'also',
  've', 'ile', 'için', 'bu', 'bir', 'veya', 'ama', 'daha', 'çok', 'en', 'olan', 'olarak',
]);

/** A word worth naming a product by: long enough, and not a word every sentence has. */
export function significantWords(text: string): string[] {
  return text
    .toLocaleLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, ' ')
    .split(/\s+/)
    .filter((word) => word.length >= 3 && !STOP.has(word) && !/^\d+$/.test(word));
}

/** Words that make one product a different one beside its sibling: "Buds2" and "Buds2 Pro". */
const VARIANT = new Set([
  'pro', 'plus', 'max', 'ultra', 'mini', 'lite', 'se', 'fe', 'xl', 'air', 'neo', 'gt', 'turbo', 'slim',
]);

const STORAGE = /^\d{2,4}(gb|tb)$/;

function variantTokens(text: string): Set<string> {
  const out = new Set<string>();
  for (const token of text.toLocaleLowerCase().split(/[^\p{L}\p{N}]+/u)) {
    if (VARIANT.has(token) || STORAGE.test(token)) out.add(token);
  }
  return out;
}

/**
 * Whether two names are the same variant. A variant word ("Pro", "Max", "Lite")
 * on one side and not the other is a different product; a storage size
 * ("128GB") only differs when both sides state one.
 */
export function sameVariant(a: string, b: string): boolean {
  const x = variantTokens(a);
  const y = variantTokens(b);
  const storage = (set: Set<string>) => [...set].some((token) => STORAGE.test(token));
  for (const token of x) if (!y.has(token) && (VARIANT.has(token) || storage(y))) return false;
  for (const token of y) if (!x.has(token) && (VARIANT.has(token) || storage(x))) return false;
  return true;
}

/** The model codes in a text: words with both a letter and a digit, like "wh-1000xm5". */
function modelCodes(words: readonly string[]): string[] {
  return words.filter((word) => word.length >= 3 && /\d/.test(word) && /\p{L}/u.test(word));
}

/** Spec words that carry a digit yet name no product: "IPX4", "500mah", "20w". */
const SPEC_WORD = /^(?:ipx?\d+|\d+(?:gb|tb|mah|hz|w|mp|mm|cm|ml|l)|usbc?\d*|bt\d+|v\d+)$/;

/**
 * The model codes a name carries ("stn-28", "wh-1000xm5", "tws30"), hyphens
 * dropped so "WH1000XM5" and "WH-1000XM5" are one. Specs ("IPX4", "256GB")
 * are not codes.
 */
export function productCodes(text: string): Set<string> {
  const codes = new Set<string>();
  for (const word of significantWords(text)) {
    if (/\d/.test(word) && /\p{L}/u.test(word) && !SPEC_WORD.test(word)) codes.add(word.replace(/-/g, ''));
  }
  return codes;
}

/** A card the answer may stand beside: a product page that is there to buy. */
function isCard(source: Source): boolean {
  return Boolean(source.productCard || source.productPrice) && source.productInStock !== false;
}

/**
 * The product a block of the answer is about, or null when no card is
 * certain. A wrong chip is worse than none: it names one product and opens
 * another. So the block's own words come first, the citation number is trusted
 * only when the words do not contradict it, and a shop's name alone picks a
 * card only when the shop has one.
 */
export function mentionedSource(block: string, sources: readonly Source[]): Source | null {
  const cards = sources.filter(isCard);
  if (!cards.length) return null;

  const words = significantWords(block);
  const cited: number[] = [];
  for (const match of block.matchAll(/\[(\d{1,2})\]/g)) cited.push(Number(match[1]));

  // A word every card shares ("bluetooth", "kulaklık", "IPX4") says what kind of thing
  // the page is, not which one, so it never ties a sentence to a card. Only words
  // that tell this card from the others count, and a model code always does.
  const labels = cards.map((source) => [...new Set(significantWords(`${source.productName ?? ''} ${source.title}`))]);
  const frequency = new Map<string, number>();
  for (const label of labels) for (const word of label) frequency.set(word, (frequency.get(word) ?? 0) + 1);
  const tells = (word: string) =>
    !SPEC_WORD.test(word) &&
    (cards.length === 1 || frequency.get(word) === 1 || (/\d/.test(word) && /\p{L}/u.test(word)));

  const rated = cards.map((source, index) => {
    const label = `${source.productName ?? ''} ${source.title}`;
    const title = labels[index].filter(tells);
    const hits = title.filter((word) => words.includes(word));
    // The product's own words ("the WH-1000XM5 wins on noise"): two significant
    // words of the title, or one when it is a model code with a digit in it.
    const named = (hits.some((word) => /\d/.test(word)) || hits.length >= 2) && sameVariant(block, label);
    const score = title.length ? hits.length + hits.length / title.length : 0;
    return { source, title, named, score, cited: cited.includes(source.n) };
  });
  const best = (rows: typeof rated) => rows.reduce<(typeof rated)[number] | null>(
    (top, row) => (!top || row.score > top.score ? row : top), null);

  // Named and cited: nothing disagrees.
  const both = best(rated.filter((row) => row.named && row.cited));
  if (both) return both.source;
  // Named only: the sentence says which product it means, whatever number it cites.
  const named = best(rated.filter((row) => row.named));
  if (named) return named.source;

  // Cited only: the citation is trusted when the sentence has at least a word of
  // the cited page's title in it, and names no model code that title lacks. A
  // model cites loosely ("Stylish Benetton collab [1]" under another product),
  // and a chip that shares nothing with its sentence is a product the sentence
  // is not about.
  const codes = modelCodes(words);
  for (const number of cited) {
    const row = rated.find((item) => item.source.n === number);
    if (!row) continue;
    if (!row.title.some((word) => words.includes(word))) continue;
    if (codes.length && !codes.some((code) => row.title.includes(code))) continue;
    return row.source;
  }

  // The page's own host, named in words ("on hepsiburada.com"): only when it
  // is the one card from that shop, never the first of several.
  const lower = block.toLocaleLowerCase();
  const byHost = cards.filter((source) => source.host && lower.includes(source.host.toLowerCase()));
  return byHost.length === 1 ? byHost[0] : null;
}

/**
 * The product beside each block of an answer, each product once: the first
 * block that earns it. The same chip under every bullet of one product is
 * noise, and under a bullet of another it reads as that product's.
 */
export function mentionsInOrder(blocks: readonly string[], sources: readonly Source[]): (Source | null)[] {
  const shown = new Set<string>();
  return blocks.map((block) => {
    const found = block ? mentionedSource(block, sources) : null;
    if (!found || shown.has(found.url)) return null;
    shown.add(found.url);
    return found;
  });
}

/** Whether a shop page names the product: two of its words, or one model code. */
export function namesProduct(hitTitle: string, productName: string): boolean {
  const title = significantWords(productName);
  if (!title.length) return false;
  const words = significantWords(hitTitle);
  const shared = title.filter((word) => words.includes(word));
  return shared.length >= 2 || (shared.length === 1 && /\d/.test(shared[0]));
}

/** Words that name a thing beside the product, never the product itself. */
const ACCESSORY = /\b(case|cover|bag|pouch|cable|charger|stand|mount|filter|skin|strap|holder|sleeve|kilif|kılıf|kablo|şarj|aparat|aksesuar|etui)\b/i;

/** Whether a page's title names a thing beside the product, not the product. */
export function isAccessoryTitle(title: string): boolean {
  return ACCESSORY.test(title);
}
