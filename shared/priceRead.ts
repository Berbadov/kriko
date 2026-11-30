/**
 * The shop-page price reader, shared by the phone and the Kriko server.
 *
 * Reading one price from a shop page's HTML without a DOM, so a stylistic
 * change in the markup does not hide it: structured data (JSON-LD, microdata,
 * OpenGraph, data attributes) first, then the page's own visible text with
 * struck-out, installment and unit prices put aside.
 *
 * A page that does not state one clear price gives none: a card or a watch is
 * never built on a guess, and the caller may fall back to a paid read.
 */

export type PriceConfidence = 'high' | 'medium';
export type PriceSource = 'json-ld' | 'microdata' | 'opengraph' | 'attribute' | 'embedded-json' | 'text';

export interface PagePrice {
  amount: number;
  /** ISO code, from the page's own currency mark. */
  currency: string;
  /** `high` for machine-readable data, `medium` for one clear amount in the text. */
  confidence: PriceConfidence;
  source: PriceSource;
  /** The amount as the page wrote it, for display beside the currency. */
  raw?: string;
}

/** One amount read from page text, with the currency mark that named it. */
export interface TextPrice {
  value: number;
  at: number;
  end: number;
  currency: string;
  /** True when the mark came before the amount ("TL 6 taksit"): a count, not a price. */
  preceded?: boolean;
}

const CODES = ['TRY', 'USD', 'EUR', 'GBP', 'JPY', 'CHF', 'CAD', 'AUD', 'INR', 'KRW', 'CNY', 'RUB', 'SEK', 'NOK', 'DKK', 'PLN', 'BRL', 'AZN'];

/** Currency marks, longest first so "US$" is not read as "$". */
const SYMBOLS: [string, string][] = [
  ['US$', 'USD'], ['CA$', 'CAD'], ['AU$', 'AUD'], ['C$', 'CAD'], ['A$', 'AUD'],
  ['₺', 'TRY'], ['₼', 'AZN'], ['€', 'EUR'], ['£', 'GBP'], ['¥', 'JPY'], ['₹', 'INR'], ['₩', 'KRW'], ['₽', 'RUB'], ['$', 'USD'],
];

const NAMED_ENTITIES: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0', thinsp: '\u2009', ensp: '\u2002',
  emsp: '\u2003', narrowsp: '\u202f', rsquo: '\u2019', ndash: '\u2013', mdash: '\u2014', euro: '€', pound: '£', yen: '¥',
};

function safePoint(value: number): string {
  return value > 0 && value <= 0x10ffff && !(value >= 0xd800 && value <= 0xdfff) ? String.fromCodePoint(value) : '\uFFFD';
}

/** The text of a page with its entities decoded, so `&nbsp;` separates like a space. */
export function decodeEntities(value: string): string {
  return value.replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (whole, body: string) => {
    if (body.startsWith('#x') || body.startsWith('#X')) return safePoint(parseInt(body.slice(2), 16));
    if (body.startsWith('#')) return safePoint(Number(body.slice(1)));
    return NAMED_ENTITIES[body.toLowerCase()] ?? whole;
  });
}

/** The value of one attribute in a tag, entities decoded. */
export function attribute(tag: string, name: string): string {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = tag.match(new RegExp(`\\b${escaped}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i'));
  return decodeEntities(match?.[1] ?? match?.[2] ?? match?.[3] ?? '');
}

/** The ISO currency a text names, by its code or its symbol; '' when it names none. */
export function currencyFromText(text: string): string {
  for (const [symbol, code] of SYMBOLS) if (text.includes(symbol)) return code;
  const upper = text.toUpperCase();
  for (const code of CODES) if (new RegExp(`(^|[^A-Z])${code}([^A-Z]|$)`).test(upper)) return code;
  if (/(^|[^A-Za-z])TL([^A-Za-z]|$)/.test(text)) return 'TRY';
  return '';
}

/**
 * The number in a price as shops write it: "1499.90", "1.499,90", "1,499.90",
 * "1 499", "1'499,90". Null when the digits do not read as one amount.
 */
export function parsePriceAmount(text: string): number | null {
  const raw = text.replace(/[\s\u00a0\u2007\u2009\u202f\u2019']/g, '').replace(/[^\d.,]/g, '');
  if (!/\d/.test(raw)) return null;
  const lastDot = raw.lastIndexOf('.');
  const lastComma = raw.lastIndexOf(',');
  let plain: string;
  if (lastDot >= 0 && lastComma >= 0) {
    const decimal = lastDot > lastComma ? '.' : ',';
    const group = decimal === '.' ? ',' : '.';
    const tail = raw.length - Math.max(lastDot, lastComma) - 1;
    if (tail < 1 || tail > 2) return null;
    plain = raw.split(group).join('').replace(decimal, '.');
  } else if (lastDot >= 0 || lastComma >= 0) {
    const mark = lastDot >= 0 ? '.' : ',';
    const parts = raw.split(mark);
    const tail = parts[parts.length - 1];
    // "1.499" and "1.499.000" are thousands; "19.99" and "1499,9" are decimals.
    plain = parts.length > 2 || (tail.length === 3 && parts[0].length >= 1 && parts[0].length <= 3 && parts[0] !== '0')
      ? parts.join('')
      : `${parts.slice(0, -1).join('')}.${tail}`;
  } else {
    plain = raw;
  }
  const amount = Number(plain);
  return Number.isFinite(amount) && amount > 0 ? amount : null;
}

/** Text with entities decoded, link targets and URLs dropped, the spaces inside split-up numbers joined, and runs of space collapsed. */
export function normalizePriceText(text: string): string {
  return decodeEntities(text)
    .replace(/<[^>]*>/g, ' ')
    // A link's target is markup, not words: an image's base64 can hold "36TL8".
    .replace(/\]\([^)\s]*\)/g, '] ')
    .replace(/\b(?:https?:\/\/|www\.)[^\s)<>"']+/gi, ' ')
    // The same for a base64 blob that arrives without its link wrapper.
    .replace(/[A-Za-z0-9+/]{80,}={0,2}/g, ' ')
    .replace(/[\u00a0\u2002\u2003\u2007\u2009\u202f]/g, ' ')
    // A price split by markup ("<span>16</span><span>.99</span>") is one amount.
    .replace(/(\d)\s+([.,])\s*(\d)/g, '$1$2$3')
    .replace(/(\d)([.,])\s+(\d)/g, '$1$2$3')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Elements whose whole content is not the price the page asks now. */
const OLD_PRICE_LABEL = 'old[-_ ]*(?:price|fiyat)|(?:price|fiyat)[-_ ]*old|was[-_ ]*price|price[-_ ]*was|strike[-_ ]*through|line[-_ ]*through|crossed[-_ ]*out|eski[-_ ]*fiyat|liste[-_ ]*fiyat|list[-_ ]*price|price[-_ ]*before|before[-_ ]*price';
const OLD_PRICE_ELEMENT = new RegExp(
  `<([a-z][a-z0-9]*)\\b[^>]*(?:class|id)\\s*=\\s*(?:"[^"]*(?:${OLD_PRICE_LABEL})[^"]*"|'[^']*(?:${OLD_PRICE_LABEL})[^']*'|[^\\s>]*(?:${OLD_PRICE_LABEL})[^\\s>]*)[^>]*>[\\s\\S]*?<\\/\\1\\s*>`,
  'gi',
);

/** The page's visible text: scripts, styled-out old prices and struck text removed, split spans joined. */
export function visiblePriceText(html: string): string {
  const text = html.slice(0, 1_000_000)
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(script|style|noscript|template|svg|iframe|object|head)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, ' ')
    .replace(/<(del|s|strike)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, ' ')
    .replace(OLD_PRICE_ELEMENT, ' ');
  return normalizePriceText(text);
}

/** What labels an amount as one installment rather than the price: "12 x", "aylık", "taksit", "183,25 x 12". */
const INSTALLMENT_BEFORE = /(?:\d{1,2}\s*[x×]\s*|\b(?:taksit(?:li)?|installments?|monthly|aylık|ayda)\b[\s:]*)$/iu;
const INSTALLMENT_AFTER = /^[ \t]*(?:[x×]\s*\d|\btaksitle\b)/iu;
/** An installment count sitting between two currency marks ("TL 6 taksit 366,67 TL"). */
const INSTALLMENT_COUNT = /^[ \t]*(?:[x×]\s*\d|\b(?:taksit|aylık|ay|months?|monthly|installments?)\b)/iu;

/** The text right after a price, with a currency mark it already carries taken off. */
function afterPrice(text: string, end: number): string {
  return text.slice(end, end + 32)
    .replace(/^[ \t]*/, '')
    .replace(/^(?:US\$|CA\$|AU\$|C\$|A\$|₺|₼|€|£|¥|₹|₩|₽|\$|TRY|USD|EUR|GBP|JPY|CHF|CAD|AUD|INR|KRW|CNY|RUB|TL)/i, '')
    .replace(/^[ \t]*/, '');
}

/** Whether an amount is written as one installment. */
export function isInstallmentPrice(text: string, at: number, end: number, betweenMarks = false): boolean {
  return INSTALLMENT_BEFORE.test(text.slice(Math.max(0, at - 40), at)) ||
    (betweenMarks ? INSTALLMENT_COUNT : INSTALLMENT_AFTER).test(afterPrice(text, end));
}

/** What labels an amount as a unit price ("birim fiyat", "kg", "per litre"). */
const UNIT_BEFORE = /\b(?:birim\s*fiyat[ıi]?|unit\s*price|price\s*per|per\s+(?:kg|kilo|litre|liter|piece|unit|metre|meter))\s*[:=]?\s*$/iu;
const UNIT_AFTER = /^(?:\/\s*(?:kg|kilo|lt|litre|liter|ml|cl|m|m2|m²|adet|piece|unit|gram|gr|each)\b|(?:per|başına)\s+(?:kg|litre|liter|piece|unit)\b)/iu;

/** Whether an amount is a price per kilo, litre, piece or the like. */
export function isUnitPrice(text: string, at: number, end: number): boolean {
  return UNIT_BEFORE.test(text.slice(Math.max(0, at - 32), at)) || UNIT_AFTER.test(afterPrice(text, end));
}

/** What says an amount is shown without tax, beside the amount with it. */
const VAT_EXCLUDED = /(?:kdv\s*hariç|kdv\s*haric|hariç\s*kdv|excluding\s*vat|excl\.?\s*vat|plus\s*vat|without\s*vat|ohne\s*mwst|zzgl\.?\s*mwst)[^0-9A-ZÇĞİÖŞÜçğıöşü€₺$]{0,24}$/iu;
const VAT_EXCLUDED_AFTER = /^[ \t]*(?:kdv\s*hariç|kdv\s*haric|excluding\s*vat|excl\.?\s*vat|plus\s*vat|without\s*vat|ohne\s*mwst|zzgl\.?\s*mwst)/iu;

function isVatExcluded(text: string, at: number, end: number): boolean {
  return VAT_EXCLUDED.test(text.slice(Math.max(0, at - 48), at)) || VAT_EXCLUDED_AFTER.test(text.slice(end, end + 24));
}

/** Whether two amounts are the two ends of one range, which is not one price. */
export function isRangePrice(text: string, at: number, end: number): boolean {
  const before = text.slice(Math.max(0, at - 20), at);
  const after = text.slice(end, end + 20);
  return /(?:\d|TL|₺|€|\$)\s*(?:-|–|—|\.\.)\s*$/i.test(before) || /^\s*(?:-|–|—|\.\.)\s*(?:TL|₺|€|\$)?\s*\d/i.test(after);
}

const AMOUNT = '\\d{1,3}(?:[ .,\u00a0\u202f]\\d{3})+(?:[.,]\\d{1,2})?|\\d+(?:[.,]\\d{1,2})?';
const MARKER = `(?:US\\$|CA\\$|AU\\$|C\\$|A\\$|₺|₼|€|£|¥|₹|₩|₽|\\$|(?<![A-Za-z])(?:${CODES.join('|')})(?![A-Za-z])|(?<![A-Za-z])TL(?![A-Za-z]))`;
const MARKER_BEFORE = new RegExp(`(${MARKER})\\s*(${AMOUNT})`, 'giu');
// The "2" of "Buds2 EUR 95" belongs to the name, not to a price.
const MARKER_AFTER = new RegExp(`(?<![\\p{L}\\p{N}])(${AMOUNT})\\s*(${MARKER})`, 'giu');

/**
 * Every amount in a text that a currency mark stands beside, in page order.
 * Amounts without a mark, and amounts that are installments, unit prices or
 * one end of a range, are left out.
 */
export function visiblePrices(input: string): TextPrice[] {
  const text = normalizePriceText(input);
  const found: TextPrice[] = [];
  for (const match of text.matchAll(MARKER_BEFORE)) {
    const currency = currencyFromText(match[1]);
    const at = (match.index ?? 0) + match[0].length - match[2].length;
    const value = parsePriceAmount(match[2]);
    if (currency && value !== null) found.push({ value, at, end: at + match[2].length, currency, preceded: true });
  }
  for (const match of text.matchAll(MARKER_AFTER)) {
    const currency = currencyFromText(match[2]);
    const at = match.index ?? 0;
    const value = parsePriceAmount(match[1]);
    // The run takes its trailing mark with it, so the text after it is what follows the price.
    if (currency && value !== null) found.push({ value, at, end: at + match[0].length, currency });
  }
  const unique: TextPrice[] = [];
  for (const run of found.sort((a, b) => a.at - b.at || b.end - a.end)) {
    const last = unique[unique.length - 1];
    // "2.500 TL 2.200 TL" reads the same printed amount twice.
    if (last && last.value === run.value && run.at < last.end) { last.end = Math.max(last.end, run.end); continue; }
    if (!isInstallmentPrice(text, run.at, run.end, run.preceded) && !isUnitPrice(text, run.at, run.end) && !isRangePrice(text, run.at, run.end)) unique.push(run);
  }
  return unique;
}

/** What may sit between a struck-out price and the sale price after it: a discount, a word like "now", punctuation. */
const SALE_GAP = /^[\s\p{P}\p{S}]*(?:(?:indirim(?:li)?|indirimde|off|save|sale|now|simdi|şimdi|yerine|only|sadece|discount)[\s\p{P}\p{S}]*)*$/iu;

/**
 * A sale shows the old price struck out right before the new one, and page text
 * loses the strike: a higher amount followed closely by a lower one is that
 * pair, and the higher one was the price before the sale.
 */
export function withoutStruckPrices(runs: TextPrice[], text: string): TextPrice[] {
  const struck = new Set<TextPrice>();
  for (let i = 0; i + 1 < runs.length; i++) {
    const old = runs[i];
    const sale = runs[i + 1];
    if (old.value <= sale.value || sale.value < old.value * 0.3) continue;
    // A campaign threshold or coupon after the amount is not the price it fell to.
    if (isNotPriceLabel(text, sale.at, sale.end) || isVatExcluded(text, sale.at, sale.end)) continue;
    if (sale.at - old.end > 40) continue;
    const gap = text.slice(old.end, Math.max(old.end, sale.at))
      .replace(new RegExp(MARKER, 'gi'), ' ')
      .replace(/%\s*\d{1,2}|-?\d{1,2}\s*%/g, ' ');
    if (SALE_GAP.test(gap)) struck.add(old);
  }
  return struck.size ? runs.filter((run) => !struck.has(run)) : runs;
}

/** The one amount a page asks for its product: the only one, or the one seen more than any other. */
export function decidePrice(runs: readonly { value: number }[]): number | null {
  if (!runs.length) return null;
  const counts = new Map<number, number>();
  for (const run of runs) counts.set(run.value, (counts.get(run.value) ?? 0) + 1);
  if (counts.size === 1) return runs[0].value;
  let best: { value: number; count: number } | null = null;
  let tied = false;
  for (const [value, count] of counts) {
    if (!best || count > best.count) { best = { value, count }; tied = false; }
    else if (count === best.count) tied = true;
  }
  return best && !tied && best.count > 1 ? best.value : null;
}

/** What says an amount is a shopping-bag saving, not the price ("Kazancınız", "You save"). */
const SAVING_BEFORE = /\b(?:kazanc[ıi]n[ıi]z|kazan[çc]|tasarruf(?:unuz)?|you\s+save|savings?|save|ersparnis)\b[\s:]*$/iu;
/** What says an amount is a spending floor for a gift or free shipping, not a product's price. */
const SHIPPING_AFTER = /^[ \t]*(?:TL|₺|TRY|EUR|USD|€|\$)?[ \t]*(?:ve\s+)?(?:üzeri|üzerinde|and\s+above|and\s+over|or\s+more|over)\b/iu;
const SHIPPING_NEAR = /\b(?:kargo|kargoda|teslimat|shipping|delivery|lieferung|versand|hediye|gift|alışveriş|promosyon|indirim)\b/iu;
/** What says an amount is a coupon, cart or bundle total, not the price on the product page. */
const COUPON_AFTER = /^[ \t]*(?:kupon|çek|puan|coupon|voucher|credit)\b/iu;
const TOTAL_AFTER = /^[ \t]*(?:toplam|toplamı|tutar|total|bundle|paket)\b/iu;
/** A price shown only to a cart ("Sepette 499 TL"), not the price the page lists. */
const CART_BEFORE = /\b(?:sepette|sepetteki|sepete\s+özel|cart\s+price|in\s+cart)\b[\s:!]*$/iu;
/** Words of credit, installment and basket-threshold boilerplate that repeat a page's footer. */
const GIFT_NEAR = /\b(?:değerinde|kupon|çek|puan|alt\s+limit|hediye|paracık)\b/iu;

/** Whether an amount is a free-shipping or gift threshold, or a saving beside the price. */
function isNotPriceLabel(text: string, at: number, end: number): boolean {
  if (SAVING_BEFORE.test(text.slice(Math.max(0, at - 32), at))) return true;
  if (COUPON_AFTER.test(text.slice(end, end + 16)) || TOTAL_AFTER.test(text.slice(end, end + 16))) return true;
  if (GIFT_NEAR.test(text.slice(Math.max(0, at - 40), at)) || GIFT_NEAR.test(text.slice(end, end + 40).split(/\d/)[0])) return true;
  if (!SHIPPING_AFTER.test(text.slice(end, end + 24))) return false;
  const near = text.slice(Math.max(0, at - 80), end + 60);
  return SHIPPING_NEAR.test(near);
}

/** Whether an amount is written as the price a cart shows ("Sepette 2.250 TL"). */
function isCartPrice(text: string, at: number): boolean {
  return CART_BEFORE.test(text.slice(Math.max(0, at - 32), at));
}

/** A number a page prints without its currency mark ("2500 2200"). */
const BARE_NUMBER = /(?<![\p{L}\p{N}.,])(\d{1,3}(?:[.,\u00a0\u202f ]\d{3})+(?:[.,]\d{1,2})?|\d+(?:[.,]\d{1,2})?)(?![\p{L}\p{N}])/gu;

/** What sits beside a buy button, and so beside the price the page asks now. */
const BUY_NEAR = /\b(?:sepete\s+ekle|sepete\s+eklendi|hemen\s+al|şimdi\s+al|satın\s+al|add\s+to\s+(?:cart|basket|bag)|buy\s+now)\b/giu;
/** What says the product is in stock, the other half of a buy box. */
const STOCK_NEAR = /\b(?:stokta(?:\s+var)?|in\s+stock|available)\b/giu;
/** What says an amount is another variant's or another seller's offer, a "from" price, or a cart-only price. */
const OFFER_BEFORE = /(?:tasarruf(?:\s*(?:la|ile|u|unuz))?|kazan[çc]|indirim(?:\s*(?:li|le|i))?|yüzde\s*%?\s*\d{1,2}\s*|%\s*\d{1,2}\s*|sepette(?:ki)?|cart\s+price)\s*$/iu;
const FROM_AFTER = /^[ \t]*(?:(?:fiyattan|fiyatından|itibaren|başlayan|den\s+başlayan|dan\s+başlayan)|starting\s+(?:at|from)|from)\b/iu;

/**
 * When a page's text names several amounts equally often, the one nearest the
 * buy box is the price it asks. An amount beside a discount, a cart-only offer
 * or a "from" price is not that price; when two amounts sit equally close the
 * page is ambiguous and gives none.
 */
export function buyBoxPrice(runs: readonly TextPrice[], text: string): TextPrice | null {
  const positions = (pattern: RegExp): number[] => [...text.matchAll(pattern)].map((match) => match.index ?? 0);
  for (const phrases of [positions(BUY_NEAR), positions(STOCK_NEAR)]) {
    if (!phrases.length) continue;
    const scored = runs
      .filter((run) => !OFFER_BEFORE.test(text.slice(Math.max(0, run.at - 120), run.at)) && !FROM_AFTER.test(text.slice(run.end, run.end + 120)))
      // A buy button follows its price; a shortcut or menu before it does not count.
      .map((run) => ({ run, distance: Math.min(...phrases.map((at) => at - run.end).filter((gap) => gap >= 0)) }))
      .filter((item) => Number.isFinite(item.distance) && item.distance <= 160);
    if (!scored.length) continue;
    scored.sort((a, b) => a.distance - b.distance);
    if (scored[1] && scored[1].distance === scored[0].distance) return null;
    return scored[0].run;
  }
  return null;
}

/**
 * The price a page asks, read from its text: its marked amounts, with struck,
 * installment, unit, saving, shipping-threshold and tax-excluded ones put aside,
 * else the one the buy box sits beside, else - beside the price the watch last
 * saw - its bare amounts close enough to be the same product.
 */
export function priceFromText(input: string, currency: string, lastPrice: number | null = null): TextPrice | null {
  const code = currency.trim().toUpperCase();
  const text = normalizePriceText(input);
  const all = visiblePrices(text).filter((run) => !code || run.currency === code);
  const included = all.filter((run) => !isVatExcluded(text, run.at, run.end) && !isNotPriceLabel(text, run.at, run.end));
  // A cart-only price is the product's price when it is the only one the page states.
  const listed = included.filter((run) => !isCartPrice(text, run.at));
  const runs = withoutStruckPrices(listed.length ? listed : included.length ? included : all, text);
  const decided = decidePrice(runs);
  if (decided !== null) {
    const run = runs.find((item) => item.value === decided);
    return run ? { ...run, currency: run.currency || code } : null;
  }
  const anchored = buyBoxPrice(runs, text);
  if (anchored) return { ...anchored, currency: anchored.currency || code };
  if (lastPrice === null || !(lastPrice > 0)) return null;
  // The page's own marks were unreadable or absent: its bare amounts are the
  // price only beside the watch's last one, and the later of them is what it asks now.
  const marked = visiblePrices(text);
  const bare: TextPrice[] = [];
  for (const match of text.matchAll(BARE_NUMBER)) {
    const at = match.index ?? 0;
    const end = at + match[0].length;
    if (marked.some((run) => at < run.end && run.at < end)) continue;
    const value = parsePriceAmount(match[0]);
    if (value === null || value < lastPrice * 0.3 || value > lastPrice * 3) continue;
    if (isInstallmentPrice(text, at, end) || isUnitPrice(text, at, end) || isRangePrice(text, at, end)) continue;
    if (isNotPriceLabel(text, at, end) || isVatExcluded(text, at, end)) continue;
    bare.push({ value, at, end, currency: code });
  }
  return bare.length ? bare[bare.length - 1] : null;
}

/** One offer's price, from the structured data a page writes for machines. */
interface OfferPrice { amount: number; currency: string; raw: string; inStock?: boolean }

/** The price specification an offer keeps one or more of ("unit", "strikethrough"). */
function specifications(row: Record<string, unknown>): Record<string, unknown>[] {
  const value = row.priceSpecification;
  const list = Array.isArray(value) ? value : value === undefined ? [] : [value];
  return list.filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object');
}

function currencyValue(row: Record<string, unknown>): string {
  for (const value of [row.priceCurrency, row.currency, ...specifications(row).map((spec) => spec.priceCurrency)]) {
    if (typeof value !== 'string' || !value.trim()) continue;
    const code = currencyFromText(value.trim());
    if (code) return code;
  }
  return '';
}

/** Whether a specification is the price before a sale ("StrikethroughPrice", "ListPrice"), not the one asked. */
function isStruckPrice(row: Record<string, unknown>): boolean {
  return /strikethrough|list[-_]?price|msrp|rrp|was[-_]?price|old[-_]?price/.test(String(row.priceType ?? '').toLowerCase());
}

function offerFrom(row: Record<string, unknown>): OfferPrice | null {
  if (isStruckPrice(row)) return null;
  const named = specifications(row).find((spec) => !isStruckPrice(spec));
  const price = row.price ?? row.lowPrice ?? named?.price;
  if (typeof price !== 'number' && typeof price !== 'string') return null;
  const raw = String(price).trim();
  const amount = parsePriceAmount(raw);
  if (amount === null) return null;
  const currency = currencyValue(row) || currencyFromText(raw);
  if (!currency) return null;
  const availability = typeof row.availability === 'string' ? row.availability.toLowerCase().replace(/[^a-z]/g, '') : '';
  return { amount, currency, raw: raw.replace(/[^\d.,]/g, ''), inStock: availability ? /instock|limited|preorder|backorder|available/.test(availability) : undefined };
}

/** The product and offer nodes of every JSON-LD block, in page order. */
function jsonLdOffers(html: string): OfferPrice[] {
  const prices: OfferPrice[] = [];
  const walkProduct = (value: unknown) => {
    if (Array.isArray(value)) { value.forEach(walkProduct); return; }
    if (!value || typeof value !== 'object') return;
    const row = value as Record<string, unknown>;
    const flatten = (item: unknown): unknown[] => (Array.isArray(item) ? item.flatMap(flatten) : [item]);
    for (const key of ['offers', 'priceSpecification']) {
      for (const item of flatten(row[key])) {
        if (!item || typeof item !== 'object') continue;
        const offer = offerFrom(item as Record<string, unknown>);
        if (offer) {
          prices.push(offer);
          continue;
        }
        // An AggregateOffer keeps its offer list one level down.
        for (const inner of flatten((item as Record<string, unknown>).offers)) {
          if (!inner || typeof inner !== 'object') continue;
          const found = offerFrom(inner as Record<string, unknown>);
          if (found) prices.push(found);
        }
      }
    }
  };
  const walk = (value: unknown) => {
    if (Array.isArray(value)) { value.forEach(walk); return; }
    if (!value || typeof value !== 'object') return;
    const row = value as Record<string, unknown>;
    const type = String(row['@type'] ?? '').toLowerCase();
    if (type.includes('product')) walkProduct(row);
    // A shop may wrap its product in a BuyAction (MediaMarkt) or an ItemPage, or
    // list its variants under a ProductGroup (ikas).
    for (const key of ['@graph', 'mainEntity', 'object', 'itemOffered', 'hasVariant']) if (row[key]) walk(row[key]);
  };
  for (const block of html.matchAll(/<script\b[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script\s*>/gi)) {
    try { walk(JSON.parse(block[1])); } catch { /* malformed or untrusted page metadata */ }
  }
  return prices;
}

/** One price from the JSON-LD offers: in stock first, then the lowest (a range's "from"). */
function pickOffer(offers: OfferPrice[]): PagePrice | null {
  if (!offers.length) return null;
  const byCurrency = new Map<string, OfferPrice[]>();
  for (const offer of offers) byCurrency.set(offer.currency, [...(byCurrency.get(offer.currency) ?? []), offer]);
  const rows = [...byCurrency.values()].sort((a, b) => b.length - a.length)[0];
  if (!rows) return null;
  const available = rows.filter((offer) => offer.inStock === true);
  const pool = available.length ? available : rows;
  const cheapest = pool.reduce((low, offer) => (offer.amount < low.amount ? offer : low));
  return { amount: cheapest.amount, currency: cheapest.currency, confidence: 'high', source: 'json-ld', raw: cheapest.raw || undefined };
}

/** The one price several marks agree on, or null when they disagree. */
function solePrice(found: PagePrice[]): PagePrice | null {
  if (!found.length) return null;
  const decided = found.every((item) => item.amount === found[0].amount && item.currency === found[0].currency)
    ? found[0].amount
    : decidePrice(found.map((item) => ({ value: item.amount })));
  return decided === null ? null : found.find((item) => item.amount === decided) ?? null;
}

/** A price from an itemprop="price" element's content attribute or text. */
function microdataPrice(html: string): PagePrice | null {
  const currencyMark = /<[^>]*itemprop\s*=\s*["']?priceCurrency["']?[^>]*>/i.exec(html)?.[0] ?? '';
  const pageCurrency = attribute(currencyMark, 'content') || currencyFromText(html);
  const found: PagePrice[] = [];
  for (const tag of html.matchAll(/<[a-z][a-z0-9]*\b[^>]*itemprop\s*=\s*["']?(?:price|lowPrice)["']?[^>]*>/gi)) {
    const marked = attribute(tag[0], 'content') || attribute(tag[0], 'value');
    const near = marked || normalizePriceText(html.slice((tag.index ?? 0) + tag[0].length, (tag.index ?? 0) + tag[0].length + 120)).split(' ')[0];
    const amount = parsePriceAmount(near);
    if (amount === null) continue;
    const currency = currencyFromText(marked) || currencyFromText(near) || pageCurrency;
    if (!currency) continue;
    found.push({ amount, currency, confidence: 'high', source: 'microdata', raw: near.replace(/[^\d.,]/g, '') });
  }
  return solePrice(found);
}

/** A price from the social tags shops write for sharing (OpenGraph, product:price). */
function metaPrice(html: string): PagePrice | null {
  let amount = '';
  let currency = '';
  for (const tag of html.match(/<meta\b[^>]*>/gi) ?? []) {
    const key = (attribute(tag, 'property') || attribute(tag, 'name')).toLowerCase();
    if (!amount && ['product:price:amount', 'og:price:amount'].includes(key)) amount = attribute(tag, 'content').slice(0, 40);
    if (!currency && ['product:price:currency', 'og:price:currency'].includes(key)) currency = attribute(tag, 'content').slice(0, 8);
  }
  if (!amount) return null;
  const value = parsePriceAmount(amount);
  if (value === null) return null;
  const code = currencyFromText(currency) || currencyFromText(amount) || currencyFromText(html);
  if (!code) return null;
  return { amount: value, currency: code, confidence: 'high', source: 'opengraph', raw: amount.replace(/[^\d.,]/g, '') };
}

/** A price a page keeps in an attribute for its own script to render (data-price). */
function attributePrice(html: string): PagePrice | null {
  const values: PagePrice[] = [];
  for (const tag of html.matchAll(/<[a-z][a-z0-9]*\b[^>]*\bdata-(?:product-)?(?:price|fiyat)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))[^>]*>/gi)) {
    const raw = (tag[1] ?? tag[2] ?? tag[3] ?? '').trim();
    const amount = parsePriceAmount(raw);
    if (amount === null) continue;
    // The attribute must name its currency itself: the page's first mark can be another product's.
    const currency = currencyFromText(attribute(tag[0], 'data-currency')) || currencyFromText(attribute(tag[0], 'data-price-currency')) ||
      currencyFromText(raw);
    if (!currency) continue;
    values.push({ amount, currency, confidence: 'medium', source: 'attribute', raw: raw.replace(/[^\d.,]/g, '') });
  }
  return solePrice(values);
}

/** Classes a page puts on the one element it shows the price to pay in ("priceToPay", "core-price"). */
const PRICE_BLOCK_CLASS = /(?:price[-_]?to[-_]?pay|apex[-_]?pricetopay|core[-_]?price|product[-_]?price|price[-_]?current|sale[-_]?price)/i;

/**
 * A price from the element a page marks as its price block, read from the
 * block's first few hundred characters. The block carries the price twice
 * (visible and for a screen reader); one distinct amount is the price, and a
 * block naming two amounts is a sale pair the other readers already handle.
 */
function priceBlockPrice(html: string): PagePrice | null {
  const found: PagePrice[] = [];
  for (const tag of html.matchAll(/<[a-z][a-z0-9]*\b[^>]*class\s*=\s*(?:"([^"]*)"|'([^']*)')[^>]*>/gi)) {
    if (!PRICE_BLOCK_CLASS.test(tag[1] ?? tag[2] ?? '')) continue;
    const at = (tag.index ?? 0) + tag[0].length;
    const text = normalizePriceText(html.slice(at, at + 500));
    const runs = visiblePrices(text);
    if (!runs.length) continue;
    const decided = decidePrice(runs);
    if (decided === null) continue;
    const run = runs.find((item) => item.value === decided);
    if (!run) continue;
    found.push({ amount: run.value, currency: run.currency, confidence: 'medium', source: 'text', raw: String(run.value) });
  }
  return solePrice(found);
}

/**
 * A price the page keeps in its own script for the browser to render
 * ("displayPrice":"1.599 TL"), which a page without server-rendered markup
 * would otherwise show only after its script runs.
 */
function embeddedJsonPrice(html: string): PagePrice | null {  const found: PagePrice[] = [];
  for (const block of html.matchAll(/<script\b(?![^>]*ld\+json)[^>]*>([\s\S]*?)<\/script\s*>/gi)) {
    const body = block[1];
    if (!/"[a-z0-9_-]*(?:price|fiyat)[a-z0-9_-]*"\s*:/i.test(body)) continue;
    for (const match of body.matchAll(/"[a-z0-9_-]*(?:price|fiyat)[a-z0-9_-]*"\s*:\s*(?:"([^"]{1,40})"|(-?\d{1,9}(?:\.\d{1,4})?))/gi)) {
      const raw = (match[1] ?? match[2] ?? '').trim();
      if (!raw) continue;
      const amount = parsePriceAmount(raw);
      if (amount === null) continue;
      const near = body.slice(Math.max(0, (match.index ?? 0) - 160), (match.index ?? 0) + 200);
      const code = currencyFromText(raw) || near.match(/"(?:currency|priceCurrency)"\s*:\s*"([A-Za-z]{3})"/i)?.[1]?.toUpperCase() || '';
      if (!/^[A-Z]{3}$/.test(code)) continue;
      found.push({ amount, currency: code, confidence: 'medium', source: 'embedded-json', raw: raw.replace(/[^\d.,]/g, '') });
    }
  }
  return solePrice(found);
}

/**
 * The price one shop page asks for its product, or null when it states none
 * clearly. Structured data outranks a script's own price, which outranks the
 * visible text; a struck-out, installment, unit or range amount is never the price.
 */
export function extractPagePrice(html: string): PagePrice | null {
  if (!html.trim()) return null;
  const bounded = html.slice(0, 1_000_000);
  const structured = pickOffer(jsonLdOffers(bounded)) ?? microdataPrice(bounded) ?? metaPrice(bounded);
  if (structured) return structured;
  const fromAttributes = attributePrice(bounded);
  if (fromAttributes) return fromAttributes;
  const fromScript = embeddedJsonPrice(bounded);
  if (fromScript) return fromScript;
  const fromBlock = priceBlockPrice(bounded);
  if (fromBlock) return fromBlock;
  const text = visiblePriceText(bounded);
  const run = priceFromText(text, '');
  return run ? { amount: run.value, currency: run.currency, confidence: 'medium', source: 'text' } : null;
}

/**
 * A price a gateway reported as JSON: `{ amount, currency, confidence?, source? }`.
 * Anything else - a string, a missing amount, a currency that is not a code -
 * is no price, so a malformed response never becomes a saved observation.
 */
export function pagePriceFrom(value: unknown): PagePrice | null {
  if (!value || typeof value !== 'object') return null;
  const row = value as Record<string, unknown>;
  const amount = typeof row.amount === 'number' ? row.amount : parsePriceAmount(String(row.amount ?? ''));
  if (amount === null || !Number.isFinite(amount) || amount <= 0) return null;
  const currency = typeof row.currency === 'string' ? row.currency.trim().toUpperCase() : '';
  if (!/^[A-Z]{3}$/.test(currency)) return null;
  const confidence = row.confidence === 'medium' ? 'medium' : 'high';
  const source = typeof row.source === 'string' && ['json-ld', 'microdata', 'opengraph', 'attribute', 'embedded-json', 'text'].includes(row.source)
    ? row.source as PriceSource
    : 'text';
  const raw = typeof row.raw === 'string' && row.raw.trim() ? row.raw.trim().slice(0, 32) : undefined;
  return { amount, currency, confidence, source, ...(raw ? { raw } : {}) };
}
