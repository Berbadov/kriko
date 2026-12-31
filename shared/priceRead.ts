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

const CODES = [
  'TRY', 'USD', 'EUR', 'GBP', 'JPY', 'CHF', 'CAD', 'AUD', 'NZD', 'SGD', 'HKD',
  'MXN', 'INR', 'KRW', 'CNY', 'TWD', 'THB', 'MYR', 'IDR', 'PHP', 'RUB', 'UAH',
  'KZT', 'SEK', 'NOK', 'DKK', 'PLN', 'CZK', 'HUF', 'RON', 'BGN', 'BRL', 'ZAR',
  'ILS', 'AED', 'SAR', 'AZN',
];

const DOLLAR_CURRENCIES = new Set(['USD', 'CAD', 'AUD', 'NZD', 'SGD', 'HKD', 'MXN', 'TWD']);
const KRONA_CURRENCIES = new Set(['SEK', 'NOK', 'DKK', 'ISK']);

/** Explicit currency marks, longest first so "US$" / "CA$" / "HK$" are not read as bare "$". */
const SYMBOLS: [string, string][] = [
  ['Mex$', 'MXN'], ['US$', 'USD'], ['CA$', 'CAD'], ['AU$', 'AUD'], ['NZ$', 'NZD'],
  ['HK$', 'HKD'], ['NT$', 'TWD'], ['MX$', 'MXN'], ['C$', 'CAD'], ['A$', 'AUD'],
  ['S$', 'SGD'], ['R$', 'BRL'],
  ['₺', 'TRY'], ['₼', 'AZN'], ['€', 'EUR'], ['£', 'GBP'], ['₹', 'INR'],
  ['₩', 'KRW'], ['₽', 'RUB'], ['zł', 'PLN'], ['Kč', 'CZK'], ['Ft', 'HUF'],
  ['₪', 'ILS'], ['₴', 'UAH'], ['₸', 'KZT'], ['₱', 'PHP'], ['฿', 'THB'],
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
export function currencyFromText(text: string, currencyHint = ''): string {
  const hint = currencyHint.trim().toUpperCase();
  for (const [symbol, code] of SYMBOLS) if (text.includes(symbol)) return code;
  const upper = text.toUpperCase();
  for (const code of CODES) if (new RegExp(`(^|[^A-Z])${code}([^A-Z]|$)`).test(upper)) return code;
  if (/(^|[^A-Za-z])TL([^A-Za-z]|$)/.test(text)) return 'TRY';
  if (text.includes('¥')) return hint === 'CNY' ? 'CNY' : 'JPY';
  if (text.includes('$')) return DOLLAR_CURRENCIES.has(hint) ? hint : 'USD';
  if (/(?:^|[^A-Za-z])kr\.?(?:$|[^A-Za-z])/i.test(text) && KRONA_CURRENCIES.has(hint)) return hint;
  if (/(?:^|[^A-Za-z])Fr\.?(?:$|[^A-Za-z])/.test(text) && (!hint || hint === 'CHF')) return 'CHF';
  if (/(?:^|[^A-Za-z])RM(?:$|[^A-Za-z\d])/.test(text) && hint === 'MYR') return 'MYR';
  if (/(?:^|[^A-Za-z])lei(?:$|[^A-Za-z])/i.test(text) && hint === 'RON') return 'RON';
  return '';
}

/**
 * The number in a price as shops write it: "1499.90", "1.499,90", "1,499.90",
 * "1 499", "1'499,90". Null when the digits do not read as one amount.
 */
export function parsePriceAmount(text: string): number | null {
  const trimmed = text.trim();
  if (/^[-−]\s*\d|[^\d.,\s\u00a0\u2007\u2009\u202f\u2019'][-−]\s*\d/.test(trimmed)) return null;
  const raw = trimmed.replace(/[\s\u00a0\u2007\u2009\u202f\u2019']/g, '').replace(/[^\d.,]/g, '');
  if (!/\d/.test(raw)) return null;
  const lastDot = raw.lastIndexOf('.');
  const lastComma = raw.lastIndexOf(',');
  let plain: string;
  if (lastDot >= 0 && lastComma >= 0) {
    const decimal = lastDot > lastComma ? '.' : ',';
    const group = decimal === '.' ? ',' : '.';
    const intPart = raw.slice(0, Math.max(lastDot, lastComma));
    const tail = raw.slice(Math.max(lastDot, lastComma) + 1);
    if (tail.length < 1 || tail.length > 3 || intPart.includes(decimal)) return null;
    const groups = intPart.split(group);
    if (groups.length > 1 && (groups[0].length < 1 || groups[0].length > 3 || groups[0] === '0' || groups.slice(1).some((g) => g.length !== 3))) {
      return null;
    }
    plain = `${groups.join('')}.${tail}`;
  } else if (lastDot >= 0 || lastComma >= 0) {
    const mark = lastDot >= 0 ? '.' : ',';
    const parts = raw.split(mark);
    const tail = parts[parts.length - 1];
    if (parts.length > 2) {
      if (parts[0].length < 1 || parts[0].length > 3 || parts[0] === '0' || parts.slice(1).some((g) => g.length !== 3)) {
        return null;
      }
      plain = parts.join('');
    } else if (tail.length === 3 && parts[0].length >= 1 && parts[0].length <= 3 && parts[0] !== '0') {
      // "1.499" and "1,499" are thousands.
      plain = parts.join('');
    } else {
      if (tail.length === 0) return null;
      plain = `${parts[0]}.${tail}`;
    }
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
    .replace(/(\d)[\u00a0\u2007\u2009\u202f](?=\d{3}(?!\d))/g, '$1\u202f')
    .replace(/[\u00a0\u2002\u2003\u2007\u2009]/g, ' ')
    .replace(/\u202f(?!\d{3}(?!\d))/g, ' ')
    // Search providers send pages as Markdown: "4\.274 _,00 TL_" is the amount 4.274,00.
    .replace(/\\([\\`*_{}[\]()#+\-.!,])/g, '$1')
    .replace(/[*_]+(?=[\d.,])/g, '')
    .replace(/([\d.,])[*_]+/g, '$1')
    // A price split by markup ("<span>16</span><span>.99</span>") is one amount.
    .replace(/(\d)[ \t]+([.,])[ \t]*(\d)/g, '$1$2$3')
    .replace(/(\d)([.,])[ \t]+(\d)/g, '$1$2$3')
    .replace(/[ \t\r\n\f\v]+/g, ' ')
    .trim();
}

/** Elements whose whole content is not the price the page asks now. */
const OLD_PRICE_LABEL = 'old[-_ ]*(?:price|fiyat)|(?:price|fiyat)[-_ ]*old|was[-_ ]*price|price[-_ ]*was|strike[-_ ]*through|line[-_ ]*through|crossed[-_ ]*out|eski[-_ ]*fiyat|liste[-_ ]*fiyat|list[-_ ]*price|price[-_ ]*before|before[-_ ]*price|a-text-price|compare[-_ ]*(?:at[-_ ]*)?price|regular[-_ ]*price|uvp|prix[-_ ]*barre|precio[-_ ]*anterior';
const OLD_PRICE_ELEMENT = new RegExp(
  `<([a-z][a-z0-9]*)\\b[^>]*(?:class|id)\\s*=\\s*(?:"[^"]*(?:${OLD_PRICE_LABEL})[^"]*"|'[^']*(?:${OLD_PRICE_LABEL})[^']*'|[^\\s>]*(?:${OLD_PRICE_LABEL})[^\\s>]*)[^>]*>[\\s\\S]*?<\\/\\1\\s*>`,
  'gi',
);

/** The page's visible text: scripts, styled-out old prices and struck text removed, split spans joined. */
export function visiblePriceText(html: string): string {
  const text = html.slice(0, 1_000_000)
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(script|style|noscript|template|svg|iframe|object|head|nav|footer|select)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, ' ')
    .replace(/<(del|s|strike)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, ' ')
    .replace(OLD_PRICE_ELEMENT, ' ');
  return normalizePriceText(text);
}

/** What labels an amount as one installment rather than the price: "12 x", "aylık", "taksit", "183,25 x 12". */
const INSTALLMENT_BEFORE = /(?:\d{1,2}\s*[x×]\s*|\b(?:taksit(?:li)?|installments?|monthly|aylık|ayda|per\s+month|pro\s+monat|par\s+mois|al\s+mes(?:e)?)\b[\s:]*)$/iu;
const INSTALLMENT_AFTER = /^[ \t]*(?:[x×]\s*\d|\btaksitle\b|\/\s*(?:mo(?:nth)?|monat|mois|mes)\b|(?:per\s+month|pro\s+monat|par\s+mois|al\s+mes(?:e)?|a\s+month)\b)/iu;
/** An installment count sitting between two currency marks ("TL 6 taksit 366,67 TL"). */
const INSTALLMENT_COUNT = /^[ \t]*(?:[x×]\s*\d|\b(?:taksit|aylık|ay|months?|monthly|installments?)\b)/iu;

/** The text right after a price, with a currency mark it already carries taken off. */
function afterPrice(text: string, end: number): string {
  return text.slice(end, end + 32)
    .replace(/^[ \t]*/, '')
    .replace(new RegExp(`^(?:Mex\\$|US\\$|CA\\$|AU\\$|NZ\\$|HK\\$|NT\\$|MX\\$|C\\$|A\\$|S\\$|R\\$|₺|₼|€|£|¥|₹|₩|₽|zł|Kč|Ft|₪|₴|₸|₱|฿|\\$|kr\\.?|Fr\\.?|${CODES.join('|')}|TL)`, 'i'), '')
    .replace(/^[ \t]*/, '');
}

/** Whether an amount is written as one installment. */
export function isInstallmentPrice(text: string, at: number, end: number, betweenMarks = false): boolean {
  const after = afterPrice(text, end);
  return INSTALLMENT_BEFORE.test(text.slice(Math.max(0, at - 40), at)) ||
    INSTALLMENT_AFTER.test(after) ||
    (betweenMarks && INSTALLMENT_COUNT.test(after));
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

const AMOUNT = '\\d{1,3}(?:[.,\u00a0\u202f\']\\d{3})+(?:[.,]\\d{1,2})?|\\d+(?:[.,]\\d{1,2})?';
const MARKER = `(?:Mex\\$|US\\$|CA\\$|AU\\$|NZ\\$|HK\\$|NT\\$|MX\\$|C\\$|A\\$|S\\$|R\\$|₺|₼|€|£|¥|₹|₩|₽|zł|Kč|Ft|₪|₴|₸|₱|฿|\\$|(?<![A-Za-z])(?:${CODES.join('|')})(?![A-Za-z])|(?<![A-Za-z])TL(?![A-Za-z])|(?<![A-Za-z])kr\\.?(?![A-Za-z])|(?<![A-Za-z])Fr\\.?(?![A-Za-z])|(?<![A-Za-z])lei(?![A-Za-z]))`;
// A tyre's "TL 104V" is tubeless with load index 104, and "₺ 215/40R18" is a size after
// another price: an amount glued to a letter or to "/<digit>" is a code, not a price.
const MARKER_BEFORE = new RegExp(`(${MARKER})\\s*(${AMOUNT})(?![\\p{L}\\p{N}]|\\/\\d)`, 'giu');
// The "2" of "Buds2 EUR 95" belongs to the name, not to a price, and a run
// inside a longer number ("12.345.678") is not one amount.
const MARKER_AFTER = new RegExp(`(?<![\\p{L}\\p{N}.,])(${AMOUNT})\\s*(${MARKER})`, 'giu');

const SPACE_GROUP_CURRENCIES = new Set(['SEK', 'NOK', 'DKK', 'CHF', 'PLN', 'CZK', 'HUF', 'RON', 'UAH', 'RUB', 'KZT', 'BGN', 'ZAR']);

/**
 * Every amount in a text that a currency mark stands beside, in page order.
 * Amounts without a mark, and amounts that are installments, unit prices or
 * one end of a range, are left out.
 */
export function visiblePrices(input: string, currencyHint = ''): TextPrice[] {
  const text = normalizePriceText(input);
  const found: TextPrice[] = [];
  for (const match of text.matchAll(MARKER_BEFORE)) {
    const currency = currencyFromText(match[1], currencyHint);
    let rawAmount = match[2];
    if (rawAmount.includes(' ') && currency && !SPACE_GROUP_CURRENCIES.has(currency)) {
      rawAmount = rawAmount.split(' ')[0];
    }
    const at = (match.index ?? 0) + match[0].indexOf(rawAmount);
    const value = parsePriceAmount(rawAmount);
    if (currency && value !== null) found.push({ value, at, end: at + rawAmount.length, currency, preceded: true });
  }
  for (const match of text.matchAll(MARKER_AFTER)) {
    const currency = currencyFromText(match[2], currencyHint);
    let rawAmount = match[1];
    let offset = 0;
    if (rawAmount.includes(' ') && currency && !SPACE_GROUP_CURRENCIES.has(currency)) {
      const cut = rawAmount.lastIndexOf(' ') + 1;
      rawAmount = rawAmount.slice(cut);
      offset = cut;
    }
    const at = (match.index ?? 0) + offset;
    const value = parsePriceAmount(rawAmount);
    // The run takes its trailing mark with it, so the text after it is what follows the price.
    if (currency && value !== null) found.push({ value, at, end: (match.index ?? 0) + match[0].length, currency });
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
const SALE_GAP = /^[\s\p{P}\p{S}]*(?:(?:indirim(?:li)?|indirimde|off|save|sale|now|simdi|şimdi|yerine|only|sadece|discount|sepette|sepetteki|sepete\s+özel|cart\s+price|in\s+cart)[\s\p{P}\p{S}]*)*$/iu;

/**
 * A sale shows the old price struck out beside the new one, and page text
 * loses the strike: two amounts close together with only a discount word
 * between them are that pair, and the higher one was the price before the sale.
 * Shops also print the price you pay first and the list price after it
 * ("Sepette 1.010,55 TL 1.122,83 TL"); there the higher one is the list price.
 */
export function withoutStruckPrices(runs: TextPrice[], text: string): TextPrice[] {
  const struck = new Set<TextPrice>();
  for (let i = 0; i + 1 < runs.length; i++) {
    const first = runs[i];
    const second = runs[i + 1];
    if (first.value === second.value) continue;
    const high = first.value > second.value ? first : second;
    const low = first.value > second.value ? second : first;
    // A run far under or far over the other is another product, not the same one on sale.
    if (high.value > low.value * 3) continue;
    // A campaign threshold or coupon after the amount is not the price it fell to.
    if (isNotPriceLabel(text, low.at, low.end) || isVatExcluded(text, low.at, low.end)) continue;
    if (second.at - first.end > 40) continue;
    const gap = text.slice(first.end, Math.max(first.end, second.at))
      .replace(new RegExp(MARKER, 'gi'), ' ')
      .replace(/%\s*\d{1,2}|-?\d{1,2}\s*%/g, ' ');
    if (!SALE_GAP.test(gap)) continue;
    // The higher amount is the list price only when the page marks the other as the price to pay.
    if (high === first || isCartPrice(text, low.at) || OFFER_BEFORE.test(text.slice(Math.max(0, low.at - 120), low.at))) struck.add(high);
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
const SAVING_BEFORE = /\b(?:kazanc[ıi]n[ıi]z|kazan[çc]|tasarruf(?:unuz)?|you\s+save|savings?|save|ersparnis|sparen\s+sie|vous\s+économisez|ahorra|risparmi|bespaar)\b[\s:]*$/iu;
/** What says an amount is a spending floor for free shipping or a gift ("2.000 TL üzeri"), not a product's price. */
const FLOOR_AFTER = /^[ \t]*(?:TL|₺|TRY|EUR|USD|GBP|CAD|AUD|CHF|SEK|NOK|DKK|PLN|CZK|HUF|RON|€|\$|£|kr|Kč|Ft|lei)?[ \t]*(?:ve\s+)?(?:üzeri|üzerinde|and\s+above|and\s+over|or\s+more)\b/iu;
/** A floor named before its amount ("orders over $100", "alışverişlerde 500 TL"). */
const FLOOR_BEFORE = /\b(?:orders?|purchases?|spend(?:ing)?|sipariş\p{L}*|alışveriş\p{L}*|bestellungen?)\s+(?:of\s+|over\s+|above\s+|üzeri\s+)$/iu;
/** Weaker floor words: they name a floor only beside a shipping or delivery word. */
const SHIPPING_AFTER = /^[ \t]*(?:TL|₺|TRY|EUR|USD|GBP|CAD|AUD|CHF|SEK|NOK|DKK|PLN|CZK|HUF|RON|€|\$|£|kr|Kč|Ft|lei)?[ \t]*(?:over|ab|et\s+plus)\b/iu;
const SHIPPING_NEAR = /\b(?:kargo|kargoda|teslimat|shipping|delivery|lieferung|versand|livraison|envío|spedizione|hediye|gift|alışveriş|promosyon|indirim|free\s+(?:shipping|delivery)|kostenloser\s+versand|livraison\s+gratuite)\b/iu;
/** What says an amount is a coupon, cart or bundle total, not the price on the product page. */
const COUPON_AFTER = /^[ \t]*(?:kupon|çek|puan|coupon|voucher|credit)\b/iu;
const TOTAL_AFTER = /^[ \t]*(?:toplam|toplamı|tutar|total|bundle|paket)\b/iu;
/** A price shown only to a cart ("Sepette 499 TL"), not the price the page lists. */
const CART_BEFORE = /\b(?:sepette|sepetteki|sepete\s+özel|cart\s+price|in\s+cart)\b[\s:!]*$/iu;
/** Words of credit, installment and basket-threshold boilerplate that repeat a page's footer. */
const GIFT_NEAR = /\b(?:değerinde|kupon|çek|puan|alt\s+limit|hediye|paracık)\b/iu;
/** A gift label names the amount after it only with punctuation between them, not a product name. */
const GIFT_BEFORE = /\b(?:değerinde|kupon|çek|puan|alt\s+limit|hediye|paracık)\b[^\p{L}\p{N}]{0,12}$/iu;

/** Budget/category filter labels beside an amount ("Under $10", "25.000 TL altı"). */
const BUDGET_FILTER_BEFORE = /\b(?:under|below|less\s+than|up\s+to|unter|moins\s+de)\s*$/iu;
const BUDGET_FILTER_AFTER = /^[ \t]*(?:TL|₺|TRY|EUR|USD|GBP|CZK|HUF|RON|€|\$|£|Kč|Ft|lei)?[ \t]*(?:altı|altında)(?![\p{L}\p{N}])/iu;
/** Legal or average-cost disclaimers that are not an offer price. */
const DISCLAIMER_BEFORE = /\b(?:haftungsausschluss|disclaimer|durchschnittliche\s+kostenbetrag|average\s+cost)\b[^.]{0,40}$/iu;

/** Whether an amount is a free-shipping or gift threshold, or a saving beside the price. */
function isNotPriceLabel(text: string, at: number, end: number): boolean {
  if (SAVING_BEFORE.test(text.slice(Math.max(0, at - 32), at))) return true;
  if (COUPON_AFTER.test(text.slice(end, end + 16)) || TOTAL_AFTER.test(text.slice(end, end + 16))) return true;
  if (GIFT_BEFORE.test(text.slice(Math.max(0, at - 40), at)) || GIFT_NEAR.test(text.slice(end, end + 40).split(/\d/)[0])) return true;
  if (FLOOR_AFTER.test(text.slice(end, end + 24))) return true;
  if (BUDGET_FILTER_AFTER.test(text.slice(end, end + 24))) return true;
  const beforeNoMark = text.slice(Math.max(0, at - 48), at).replace(/[\s₺€$£¥₹]+$/, '');
  if (BUDGET_FILTER_BEFORE.test(beforeNoMark)) return true;
  if (DISCLAIMER_BEFORE.test(beforeNoMark)) return true;
  // A mark between the floor word and the amount ("orders over $100") is not part of the label.
  if (FLOOR_BEFORE.test(text.slice(Math.max(0, at - 48), at).replace(/[\s₺€$£¥₹]+$/, ' '))) return true;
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
const BUY_NEAR = /\b(?:sepete\s+ekle|sepete\s+eklendi|hemen\s+al|şimdi\s+al|satın\s+al|add\s+to\s+(?:cart|basket|bag)|buy\s+now|in\s+den\s+(?:einkaufswagen|warenkorb)|jetzt\s+kaufen|ajouter\s+au\s+panier|acheter(?:\s+maintenant)?|añadir\s+al\s+carrito|comprar\s+ahora|aggiungi\s+al\s+carrello|acquista\s+ora|in\s+winkelwagen|dodaj\s+do\s+koszyka|adicionar\s+ao\s+carrinho)\b/giu;
/** What says the product is in stock, the other half of a buy box. */
const STOCK_NEAR = /\b(?:stokta(?:\s+var)?|in\s+stock|available|auf\s+lager|sofort\s+lieferbar|en\s+stock|disponible|disponibile|op\s+voorraad|w\s+magazynie|em\s+estoque)\b/giu;
/** Words of delivery: "Shipping available" states a delivery, not a buy box. */
const DELIVERY_NEAR = /\b(?:shipping|delivery|kargo|teslimat|lieferung|versand|livraison|envío|spedizione|dostawa)\b/iu;
/** What says an amount is another variant's or another seller's offer, a "from" price, or a cart-only price. */
const OFFER_BEFORE = /(?:tasarruf(?:\s*(?:la|ile|u|unuz))?|kazan[çc]|indirim(?:\s*(?:li|le|i))?|yüzde\s*%?\s*\d{1,2}\s*|%\s*\d{1,2}\s*|sepette(?:ki)?|cart\s+price)\s*$/iu;
const FROM_AFTER = /^[ \t]*(?:(?:fiyattan|fiyatından|itibaren|başlayan|['’]?(?:den|dan|ten|tan)\s+başl[ıi]yor|['’]?(?:den|dan|ten|tan)\s+başlayan)|starting\s+(?:at|from)|from)\b/iu;

/**
 * When a page's text names several amounts equally often, the one nearest the
 * buy box is the price it asks. An amount beside a discount, a cart-only offer
 * or a "from" price is not that price; when two amounts sit equally close the
 * page is ambiguous and gives none.
 */
export function buyBoxPrice(runs: readonly TextPrice[], text: string): TextPrice | null {
  const positions = (pattern: RegExp): number[] => [...text.matchAll(pattern)].map((match) => match.index ?? 0);
  // "Shipping available" states a delivery, not the product being in stock.
  const stockAt = positions(STOCK_NEAR).filter((at) => !DELIVERY_NEAR.test(text.slice(Math.max(0, at - 32), at)));
  for (const phrases of [positions(BUY_NEAR), stockAt]) {
    if (!phrases.length) continue;
    // A buy button follows its price; only fall back to prices immediately after it when none precede it.
    const eligible = runs.filter(
      (run) => !OFFER_BEFORE.test(text.slice(Math.max(0, run.at - 120), run.at)) && !FROM_AFTER.test(text.slice(run.end, run.end + 120)),
    );
    const beforeScored = eligible
      .map((run) => ({ run, distance: Math.min(...phrases.map((at) => at - run.end).filter((gap) => gap >= 0)) }))
      .filter((item) => Number.isFinite(item.distance) && item.distance <= 400);
    const scored = beforeScored.length
      ? beforeScored
      : eligible
          .map((run) => ({ run, distance: Math.min(...phrases.map((at) => run.at - at).filter((gap) => gap >= 0 && gap <= 120)) }))
          .filter((item) => Number.isFinite(item.distance));
    if (!scored.length) continue;
    scored.sort((a, b) => a.distance - b.distance);
    if (scored[1] && scored[1].distance === scored[0].distance) return null;
    return scored[0].run;
  }
  return null;
}

/**
 * The page text one read looks at. The phone and the gateway use this same
 * window, so one page cannot give a price on the phone and none on the server.
 * The buy box and the offer block sit near the top; a longer read costs the
 * gateway's Durable Object and finds nothing more.
 */
export const PRICE_TEXT_CHARS = 40_000;

/**
 * The price a page asks, read from its text: its marked amounts, with struck,
 * installment, unit, saving, shipping-threshold and tax-excluded ones put aside,
 * else the one the buy box sits beside, else - beside the price the watch last
 * saw - its bare amounts close enough to be the same product.
 */
export function priceFromText(input: string, currency: string, lastPrice: number | null = null): TextPrice | null {
  const code = currency.trim().toUpperCase();
  const text = normalizePriceText(input.slice(0, PRICE_TEXT_CHARS));
  const all = visiblePrices(text, code).filter((run) => !code || run.currency === code);
  // A threshold, a saving or a coupon is never a price, also when the page states nothing else.
  const stated = all.filter((run) => !isNotPriceLabel(text, run.at, run.end));
  const net = stated.filter((run) => !isVatExcluded(text, run.at, run.end));
  const priced = withoutStruckPrices(net.length ? net : stated, text);
  // A cart-only price undercuts the listed one; a cart amount above a listed one is another product's.
  let lowestPlain = 0;
  let plainSeen = false;
  for (const run of priced) {
    if (isCartPrice(text, run.at)) continue;
    if (!plainSeen || run.value < lowestPlain) lowestPlain = run.value;
    plainSeen = true;
  }
  const runs = plainSeen ? priced.filter((run) => !isCartPrice(text, run.at) || run.value >= lowestPlain) : priced;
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

function isUnitSpecification(row: Record<string, unknown>): boolean {
  return Boolean(row.referenceQuantity) || (typeof row.unitCode === 'string' && row.unitCode.trim() !== '');
}

function isSaleSpecification(row: Record<string, unknown>): boolean {
  return /sale[-_]?price|discounted/i.test(String(row.priceType ?? ''));
}

function offerFrom(row: Record<string, unknown>): OfferPrice | null {
  if (isStruckPrice(row) || isUnitSpecification(row)) return null;
  const specs = specifications(row).filter((spec) => !isStruckPrice(spec) && !isUnitSpecification(spec));
  const saleSpec = specs.find(isSaleSpecification);
  const named = saleSpec ?? specs[0];
  const price = saleSpec?.price ?? row.price ?? row.lowPrice ?? named?.price;
  if (typeof price !== 'number' && typeof price !== 'string') return null;
  const raw = String(price).trim();
  const amount = parsePriceAmount(raw);
  if (amount === null) return null;
  const currency = currencyValue(row) || currencyFromText(raw);
  if (!currency) return null;
  const availability = typeof row.availability === 'string' ? row.availability.toLowerCase().replace(/[^a-z]/g, '') : '';
  const inStock = !availability
    ? undefined
    : /outofstock|soldout|discontinued|unavailable|notavailable|oos/.test(availability)
      ? false
      : /instock|limited|preorder|backorder|available/.test(availability);
  return { amount, currency, raw: raw.replace(/[^\d.,]/g, ''), inStock };
}

function parseJsonLdBlock(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    const cleaned = raw
      .replace(/^\s*<!--|--\s*>\s*$/g, '')
      .replace(/[\u0000-\u001F]+/g, ' ')
      .trim();
    return JSON.parse(cleaned);
  }
}

/** The product and offer nodes of every JSON-LD block, preferring primary Product over carousel ItemLists. */
function jsonLdOffers(html: string): OfferPrice[] {
  const primaryPrices: OfferPrice[] = [];
  const listPrices: OfferPrice[] = [];
  const walkProduct = (value: unknown, target: OfferPrice[]) => {
    if (Array.isArray(value)) { value.forEach((v) => walkProduct(v, target)); return; }
    if (!value || typeof value !== 'object') return;
    const row = value as Record<string, unknown>;
    const flatten = (item: unknown): unknown[] => (Array.isArray(item) ? item.flatMap(flatten) : [item]);
    for (const key of ['offers', 'priceSpecification']) {
      for (const item of flatten(row[key])) {
        if (!item || typeof item !== 'object') continue;
        const offer = offerFrom(item as Record<string, unknown>);
        if (offer) {
          target.push(offer);
          continue;
        }
        // An AggregateOffer keeps its offer list one level down.
        for (const inner of flatten((item as Record<string, unknown>).offers)) {
          if (!inner || typeof inner !== 'object') continue;
          const found = offerFrom(inner as Record<string, unknown>);
          if (found) target.push(found);
        }
      }
    }
  };
  const walk = (value: unknown, inList = false) => {
    if (Array.isArray(value)) { value.forEach((v) => walk(v, inList)); return; }
    if (!value || typeof value !== 'object') return;
    const row = value as Record<string, unknown>;
    const type = String(row['@type'] ?? '').toLowerCase();
    const nextInList = inList || type.includes('itemlist');
    if (type.includes('product')) walkProduct(row, nextInList ? listPrices : primaryPrices);
    for (const key of ['@graph', 'mainEntity', 'object', 'itemOffered', 'hasVariant']) {
      if (row[key]) walk(row[key], nextInList);
    }
    if (nextInList && row.itemListElement) walk(row.itemListElement, true);
  };
  for (const block of html.matchAll(/<script\b[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script\s*>/gi)) {
    try { walk(parseJsonLdBlock(block[1])); } catch { /* malformed or untrusted page metadata */ }
  }
  return primaryPrices.length ? primaryPrices : listPrices;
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

/** A price from the social tags shops write for sharing (OpenGraph, product:price, Twitter cards). */
function metaPrice(html: string): PagePrice | null {
  let saleAmount = '';
  let saleCurrency = '';
  let amount = '';
  let currency = '';
  let twitterLabel = '';
  let twitterData = '';
  for (const tag of html.match(/<meta\b[^>]*>/gi) ?? []) {
    const key = (attribute(tag, 'property') || attribute(tag, 'name')).toLowerCase();
    const content = attribute(tag, 'content');
    if (!saleAmount && ['product:sale_price:amount', 'og:product:sale_price:amount'].includes(key)) saleAmount = content.slice(0, 40);
    if (!saleCurrency && ['product:sale_price:currency', 'og:product:sale_price:currency'].includes(key)) saleCurrency = content.slice(0, 8);
    if (!amount && ['product:price:amount', 'og:price:amount', 'og:product:price:amount'].includes(key)) amount = content.slice(0, 40);
    if (!currency && ['product:price:currency', 'og:price:currency', 'og:product:price:currency'].includes(key)) currency = content.slice(0, 8);
    if (!twitterLabel && key === 'twitter:label1') twitterLabel = content.trim().toLowerCase();
    if (!twitterData && key === 'twitter:data1') twitterData = content.slice(0, 40);
  }
  const pickedAmount = saleAmount || amount || (/^(?:price|fiyat|preis|prix)$/i.test(twitterLabel) ? twitterData : '');
  const pickedCurrency = saleCurrency || currency;
  if (!pickedAmount) return null;
  const value = parsePriceAmount(pickedAmount);
  if (value === null) return null;
  const code = currencyFromText(pickedCurrency) || currencyFromText(pickedAmount) || currencyFromText(html);
  if (!code) return null;
  return { amount: value, currency: code, confidence: 'high', source: 'opengraph', raw: pickedAmount.replace(/[^\d.,]/g, '') };
}

/** A price a page keeps in an attribute for its own script to render (data-price, data-sale-price, etc.). */
function attributePrice(html: string): PagePrice | null {
  const values: PagePrice[] = [];
  for (const tag of html.matchAll(/<[a-z][a-z0-9]*\b[^>]*\bdata-(?:product-|sale-|selling-|current-|final-)?(?:price|fiyat)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))[^>]*>/gi)) {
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

/** Classes a page puts on the one element it shows the price to pay in ("priceToPay", "prc-dsc", "core-price"). */
const PRICE_BLOCK_CLASS = /(?:price[-_]?to[-_]?pay|apex[-_]?pricetopay|core[-_]?price|product[-_]?price|price[-_]?current|current[-_]?price|sale[-_]?price|selling[-_]?price|final[-_]?price|offer[-_]?price|main[-_]?price|checkout[-_]?price|markup[-_]?price|branded[-_]?price|product[-_]?list__price|prc[-_]?dsc|prc[-_]?slg|prc[-_]?last|new[-_]?price|\ba-price(?![-_]))/i;

/**
 * A price from the element a page marks as its price block, read from the
 * block's first few hundred characters. Discounted pairs inside the block have
 * the struck-out old price removed first so sale cards still resolve cleanly.
 */
function priceBlockPrice(html: string, currencyHint = ''): PagePrice | null {
  const found: PagePrice[] = [];
  for (const tag of html.matchAll(/<[a-z][a-z0-9]*\b[^>]*class\s*=\s*(?:"([^"]*)"|'([^']*)')[^>]*>/gi)) {
    const cls = tag[1] ?? tag[2] ?? '';
    if (!PRICE_BLOCK_CLASS.test(cls) || /a-text-price/i.test(cls)) continue;
    const at = (tag.index ?? 0) + tag[0].length;
    const text = normalizePriceText(html.slice(at, at + 500));
    const rawRuns = visiblePrices(text, currencyHint);
    const runs = withoutStruckPrices(rawRuns, text);
    if (!runs.length) continue;
    const decided = decidePrice(runs);
    if (decided === null) continue;
    const run = runs.find((item) => item.value === decided);
    if (!run) continue;
    found.push({ amount: run.value, currency: run.currency, confidence: 'medium', source: 'text', raw: String(run.value) });
  }
  return solePrice(found);
}

/** Embedded JSON keys that are NOT the current checkout price (old/list/shipping/installment/coupon/range). */
const IGNORED_JSON_PRICE_KEY = /(?:old|orig(?:inal)?|list|market|compare|was|strike|before|eski|liste|shipping|delivery|cargo|kargo|installment|taksit|monthly|aylik|coupon|kupon|discount(?:Amount|Value)?|saving|min|max|high|retail|msrp|rrp|tax|vat|kdv|bundle|total|cart|sepet)/i;
/** Embedded JSON keys that explicitly name the active selling price. */
const PRIMARY_JSON_PRICE_KEY = /(?:selling|discounted|sale|current|final|offer|buybox|display|priceToPay|checkout|discountedPrice|sellingPrice|salePrice|currentPrice|finalPrice|formattedCurrentPrice)/i;

function nextDataProductRoots(html: string): Record<string, unknown>[] {
  const nextMatch = html.match(/<script\b[^>]*id\s*=\s*["']__NEXT_DATA__["'][^>]*>([\s\S]*?)<\/script\s*>/i);
  if (!nextMatch) return [];
  try {
    const parsed = JSON.parse(nextMatch[1]) as { props?: { pageProps?: Record<string, unknown> } };
    const pageProps = parsed?.props?.pageProps;
    if (!pageProps || typeof pageProps !== 'object') return [];
    return [
      pageProps.product,
      pageProps.productDetail,
      (pageProps.initialState as Record<string, unknown> | undefined)?.product,
      (pageProps.data as Record<string, unknown> | undefined)?.product,
    ].filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object');
  } catch {
    return [];
  }
}

function nextDataProductPrice(html: string, currencyHint = ''): PagePrice | null {
  for (const root of nextDataProductRoots(html)) {
    const found = scanJsonBodyForPrice(JSON.stringify(root), currencyHint);
    if (found) return found;
  }
  return null;
}

function scanJsonBodyForPrice(body: string, currencyHint = ''): PagePrice | null {
  const primary: PagePrice[] = [];
  const fallback: PagePrice[] = [];
  const hint = currencyHint.trim().toUpperCase();
  const pageCurrency = currencyFromText(body.slice(0, 6_000), hint);
  const currencyNear = (near: string, raw: string, isPrimary: boolean): string => {
    const direct = currencyFromText(raw, hint);
    if (direct) return direct;
    const m = near.match(/"(?:currency|priceCurrency|currencyCode|currency_code)"\s*:\s*"([^"]{1,8})"/i);
    if (m) {
      const code = currencyFromText(m[1], hint);
      if (code) return code;
    }
    if (isPrimary && /^[A-Z]{3}$/.test(hint) && (!pageCurrency || pageCurrency === hint)) return hint;
    return '';
  };

  // Shopify variant objects store bare integer prices in cents (e.g. "price": 1999 beside "compare_at_price").
  const isShopifyCents = (near: string, raw: string) =>
    /^\d+$/.test(raw) && /"(?:compare_at_price|inventory_quantity|grams|requires_shipping)"/i.test(near);

  // 1. Scalar price fields: "sellingPrice": 13499 or "displayPrice": "1.599 TL"
  for (const match of body.matchAll(/"([a-z0-9_-]*(?:price|fiyat)[a-z0-9_-]*)"\s*:\s*(?:"([^"]{1,40})"|(\d{1,9}(?:\.\d{1,4})?))/gi)) {
    const key = match[1];
    if (IGNORED_JSON_PRICE_KEY.test(key) && !PRIMARY_JSON_PRICE_KEY.test(key)) continue;
    const raw = (match[2] ?? match[3] ?? '').trim();
    if (!raw) continue;
    const near = body.slice(Math.max(0, (match.index ?? 0) - 200), (match.index ?? 0) + 240);
    if (isShopifyCents(near, raw)) continue;
    const amount = parsePriceAmount(raw);
    if (amount === null) continue;
    const isPrimary = PRIMARY_JSON_PRICE_KEY.test(key);
    const code = currencyNear(near, raw, isPrimary);
    if (!/^[A-Z]{3}$/.test(code)) continue;
    const entry: PagePrice = { amount, currency: code, confidence: 'medium', source: 'embedded-json', raw: raw.replace(/[^\d.,]/g, '') };
    if (isPrimary) primary.push(entry);
    else fallback.push(entry);
  }

  // 2. Nested object price fields (Trendyol / Shopify / Next.js): "sellingPrice": {"value": 13499, "text": "13.499 TL"}
  for (const match of body.matchAll(/"([a-z0-9_-]*(?:price|fiyat)[a-z0-9_-]*)"\s*:\s*\{([^{}]{1,260})\}/gi)) {
    const key = match[1];
    if (IGNORED_JSON_PRICE_KEY.test(key) && !PRIMARY_JSON_PRICE_KEY.test(key)) continue;
    const inner = match[2];
    const textVal = inner.match(/"(?:text|formatted|display|formattedValue)"\s*:\s*"([^"]{1,40})"/i)?.[1] ?? '';
    const numVal = inner.match(/"(?:value|amount|price|raw)"\s*:\s*(?:"([^"]{1,30})"|(\d{1,9}(?:\.\d{1,4})?))/i);
    const raw = (numVal?.[1] ?? numVal?.[2] ?? textVal).trim();
    if (!raw) continue;
    const amount = parsePriceAmount(raw);
    if (amount === null) continue;
    const near = body.slice(Math.max(0, (match.index ?? 0) - 180), (match.index ?? 0) + inner.length + 220);
    const isPrimary = PRIMARY_JSON_PRICE_KEY.test(key);
    const code = currencyNear(inner, textVal || raw, isPrimary) || currencyNear(near, raw, isPrimary);
    if (!/^[A-Z]{3}$/.test(code)) continue;
    const entry: PagePrice = { amount, currency: code, confidence: 'medium', source: 'embedded-json', raw: raw.replace(/[^\d.,]/g, '') };
    if (isPrimary) primary.push(entry);
    else fallback.push(entry);
  }
  return solePrice(primary) ?? solePrice(fallback);
}

/**
 * A price the page keeps in its own script for the browser to render
 * (`__NEXT_DATA__`, Next.js RSC `self.__next_f.push`, or Trendyol/Hepsiburada objects).
 */
function embeddedJsonPrice(html: string, currencyHint = ''): PagePrice | null {
  const fromNext = nextDataProductPrice(html, currencyHint);
  if (fromNext) return fromNext;
  const primary: PagePrice[] = [];
  const fallback: PagePrice[] = [];

  for (const block of html.matchAll(/<script\b(?![^>]*ld\+json)[^>]*>([\s\S]*?)<\/script\s*>/gi)) {
    let body = block[1];
    if (body.includes('__next_f.push') && body.includes('\\"')) {
      body = body.replace(/\\"/g, '"');
    }
    if (!/"[a-z0-9_-]*(?:price|fiyat)[a-z0-9_-]*"\s*:/i.test(body)) continue;
    const found = scanJsonBodyForPrice(body, currencyHint);
    if (found) {
      if (found.confidence === 'high') primary.push(found);
      else fallback.push(found);
    }
  }
  return solePrice(primary) ?? solePrice(fallback);
}

/** Extract metadata/script blocks from up to 3.5 MB so footer JSON-LD and __NEXT_DATA__ survive. */
function metadataSlice(html: string): string {
  if (html.length <= 1_000_000) return html;
  const bounded = html.slice(0, 3_500_000);
  const head = bounded.slice(0, 1_000_000);
  const tailScripts = bounded.slice(1_000_000).match(/<script\b[^>]*(?:ld\+json|__NEXT_DATA__|__next_f)[^>]*>[\s\S]*?<\/script\s*>/gi) ?? [];
  return tailScripts.length ? `${head}\n${tailScripts.join('\n')}` : head;
}

export function isStructuredOutOfStock(html: string): boolean {
  if (!html.trim()) return false;
  const bounded = metadataSlice(html);
  const offers = jsonLdOffers(bounded);
  const stockKnown = offers.filter((o) => o.inStock !== undefined);
  if (stockKnown.length > 0) return stockKnown.every((o) => o.inStock === false);
  for (const tag of bounded.match(/<meta\b[^>]*>/gi) ?? []) {
    const key = (attribute(tag, 'property') || attribute(tag, 'name')).toLowerCase();
    if (key === 'product:availability' || key === 'og:availability') {
      const val = attribute(tag, 'content').toLowerCase().replace(/[^a-z]/g, '');
      if (/outofstock|soldout|discontinued|unavailable|oos/.test(val)) return true;
      if (/instock|available|preorder/.test(val)) return false;
    }
  }
  return false;
}

/**
 * The price one shop page asks for its product, or null when it states none
 * clearly. Structured data outranks a script's own price, which outranks the
 * visible text; a struck-out, installment, unit or range amount is never the price.
 */
export function extractPagePrice(html: string, currencyHint = ''): PagePrice | null {
  if (!html.trim()) return null;
  const bounded = metadataSlice(html);
  const structured = pickOffer(jsonLdOffers(bounded)) ?? microdataPrice(bounded) ?? metaPrice(bounded);
  if (structured) return structured;
  const fromAttributes = attributePrice(bounded);
  if (fromAttributes) return fromAttributes;
  const fromScript = embeddedJsonPrice(bounded, currencyHint);
  if (fromScript) return fromScript;
  const bodyBounded = html.slice(0, 1_000_000);
  const fromBlock = priceBlockPrice(bodyBounded, currencyHint);
  if (fromBlock) return fromBlock;
  const text = visiblePriceText(bodyBounded);
  const run = priceFromText(text, currencyHint);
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

/* ------------------------------------------------------------- stock -- */

const STOCK_OUT = /outofstock|soldout|discontinued|oos|unavailable|notavailable/;
const STOCK_IN = /instock|limitedavailability|preorder|presale|backorder|onlineonly|instoreonly/;

/** The availability values a page's markup states: schema.org offers, microdata and product meta tags. */
function markedAvailability(html: string): string[] {
  const found: string[] = [];
  for (const match of html.matchAll(/"availability"\s*:\s*"([^"]{1,80})"/gi)) found.push(match[1]);
  for (const tag of html.matchAll(/<(?:link|meta|span|div)\b[^>]*itemprop\s*=\s*["']?availability["']?[^>]*>/gi)) {
    found.push(attribute(tag[0], 'href') || attribute(tag[0], 'content'));
  }
  for (const tag of html.matchAll(/<meta\b[^>]*(?:property|name)\s*=\s*["'](?:product|og):availability["'][^>]*>/gi)) {
    found.push(attribute(tag[0], 'content'));
  }
  return found.map((value) => value.toLowerCase().replace(/[^a-z]/g, '')).filter(Boolean);
}

/** Fold Turkish İ/I/ı onto ASCII i so uppercase badges ("TÜKENMİŞ", "SATIŞ YOK") match reliably. */
function foldTurkishI(text: string): string {
  return text.replace(/[İIı]/g, 'i').toLowerCase();
}

/** A sold-out line in the buy box, in the languages Kriko's markets read (after `foldTurkishI`). */
const SOLD_OUT_TEXT = /(?<![\p{L}])(?:currently unavailable|temporarily (?:out of stock|unavailable)|out of stock online|out of stock|sold out online|sold out|no longer available|discontinued|şu anda mevcut değil|geçici olarak (?:stokta yok|temin edilemiyor)|stokta bulunmamaktadir|stokta bulunmuyor|stokta yok|stoklarimizda yok|temin edilememektedir|temin edilemiyor|satişta değil|satiş yok|tükenmiştir|tükenmiş|tükendi|baskisi yok|derzeit nicht verfügbar|nicht auf lager|ausverkauft|actuellement indisponible|rupture de stock|épuisé|agotado|sin stock|no disponible|esaurito|non disponibile|uitverkocht|niet op voorraad|wyprzedane|brak w magazynie|esgotado|indisponível|在庫切れ)(?![\p{L}])/iu;

/** A live buy button: a page that still sells the product shows one (after `foldTurkishI`). */
const BUY_TEXT = /(?<![\p{L}])(?:add to (?:cart|basket|bag)|buy now|sepete ekle|hemen al|şimdi al|in den (?:einkaufswagen|warenkorb)|jetzt kaufen|ajouter au panier|acheter(?:\s+maintenant)?|añadir al carrito|comprar ahora|aggiungi al carrello|acquista ora|in winkelwagen|dodaj do koszyka|adicionar ao carrinho|カートに入れる)(?![\p{L}])(?!\s*(?:shift|alt|ctrl|cmd|⌘|⇧)\s*\+)/iu;

/** How much of the visible text is the product's own buy box; recommendations and footers sit below. */
const STOCK_TEXT_CHARS = 8_000;

/**
 * Fallback structural stock signals when JSON-LD and OpenGraph availability are absent:
 * Amazon buy-box availability/outOfStock divs (without an add-to-cart button) and __NEXT_DATA__ product flags.
 */
function embeddedStock(html: string): boolean | undefined {
  if (!/\bid\s*=\s*["']add-to-cart-button["']/i.test(html)) {
    if (/<div\b[^>]*\bid\s*=\s*["']outOfStock["']/i.test(html)) return false;
    for (const match of html.matchAll(/<div\b[^>]*\bid\s*=\s*["']availability["'][^>]*>([\s\S]{0,500})/gi)) {
      if (SOLD_OUT_TEXT.test(foldTurkishI(normalizePriceText(match[1])))) return false;
    }
  }
  for (const root of nextDataProductRoots(html)) {
    if (root.inStock === false || root.isOutOfStock === true || root.outOfStock === true ||
        root.soldOut === true || root.sellable === false || root.isBuyable === false) {
      return false;
    }
    if (root.inStock === true || root.sellable === true || root.isBuyable === true) {
      return true;
    }
  }
  return undefined;
}

/**
 * Whether the page still sells the product: true, false, or undefined when it
 * does not say. Machine-readable availability decides first (any in-stock
 * offer means it sells). Next come buy-box DOM / __NEXT_DATA__ flags, and then
 * visible text near the top unless a buy button sits before or right beside it.
 */
export function pageInStock(html: string, text: string): boolean | undefined {
  if (html.trim()) {
    const bounded = metadataSlice(html);
    const marked = markedAvailability(bounded);
    if (marked.some((value) => STOCK_IN.test(value))) return true;
    if (marked.some((value) => STOCK_OUT.test(value))) return false;
    const embedded = embeddedStock(bounded);
    if (embedded !== undefined) return embedded;
  }
  const head = foldTurkishI(text.slice(0, STOCK_TEXT_CHARS));
  const oosMatch = SOLD_OUT_TEXT.exec(head);
  if (!oosMatch) return undefined;
  const oosIdx = oosMatch.index;
  const buyIndices = [...head.matchAll(new RegExp(BUY_TEXT.source, 'giu'))].map((match) => match.index ?? 0);
  if (!buyIndices.length) return false;
  // A buy button before or right next to the notice means another variant still sells; a distant button is another card.
  return buyIndices.some((idx) => idx < oosIdx || idx - oosIdx <= 400) ? undefined : false;
}
