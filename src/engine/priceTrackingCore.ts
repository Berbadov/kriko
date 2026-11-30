import { isAccessoryTitle, namesProduct, sameVariant } from './productMentions';
import { priceFigures, type ProductMetadata } from './products';
import { looksLikeListingPage, looksUsed } from './listings';
import { priceFromText, visiblePrices } from './priceRead';
import { sourceKind } from './sourceRank';

export type SearchHit = { url: string; title: string; snippet: string; pageText: string };
/** One successful observation: when it was seen and the price it showed. */
export type PricePoint = { at: number; price: number };
/** Another shop's price for the same product, found by the watch's own search. */
export type SellerOffer = { store: string; url: string; price: number; currency: string; checkedAt: number };
export type PriceWatch = {
  id: string; url: string; name: string; currency: string; intervalHours: number;
  lastPrice: number | null; lastObservedAt: number | null; nextCheckAt: number;
  paused: boolean; lastError?: string;
  /** Successful observations, oldest first, at most HISTORY_LIMIT. Absent on rows saved before history existed. */
  history?: PricePoint[];
  /** Checks in a row that found no price. Absent when the last one did. Slows the schedule and spares the paid search. */
  misses?: number;
  /** When a check last saved a price different from the one before, up or down. Absent until one has. */
  changedAt?: number;
  /** Other shops' offers for the same product, cheapest first. Absent on rows saved before they were looked up. */
  sellers?: SellerOffer[];
  /** When the other shops were last looked up; one extra paid search a day is the most a check may add. */
  sellersCheckedAt?: number;
  /** The cheaper other-shop offer already announced, so the same news is not sent twice. */
  cheaperNotified?: { url: string; price: number };
};
/**
 * A watch is one page, or — with `url` empty — a product across the whole
 * market: the check searches the shops the search reaches and records the
 * best honest offer, wherever it sits today.
 */
/** A check that saved a lower price than the one before it. */
export type PriceDrop = { id: string; name: string; url: string; currency: string; previous: number; price: number; percent: number; at: number };
/** A check that saved a price different from the one before it, in either direction. */
export type PriceChange = { id: string; name: string; url: string; currency: string; previous: number; price: number; direction: 'up' | 'down'; at: number };
/**
 * A check that found another shop cheaper than the watched page, at a price
 * lower than any it announced before. `url` is that shop's page.
 */
export type CheaperOffer = { id: string; name: string; store: string; url: string; price: number; currency: string; at: number };
export type PriceSearch = (query: string) => Promise<{ hits: SearchHit[] }>;
/** A search's outcome as the providers report it, with the Kriko server's refusal code when there was one. */
export type WatchSearchOutcome = { hits: SearchHit[]; error: string; code?: string };

/**
 * The UTC day the Kriko server last said today's price-watch searches are used
 * (402 `watch_search_cap`). Until the day turns, watches skip the search and
 * rely on reading the page, which the server still allows. Never an error.
 */
let watchSearchCappedDay = '';
const utcDay = (at = Date.now()) => new Date(at).toISOString().slice(0, 10);

/** A watch's search, degrading quietly once the server's daily watch searches are used. */
export async function watchSearch(query: string, search: (query: string) => Promise<WatchSearchOutcome>, now = Date.now()): Promise<WatchSearchOutcome> {
  if (watchSearchCappedDay === utcDay(now)) return { hits: [], error: '' };
  const result = await search(query);
  if (result.code === 'watch_search_cap') {
    watchSearchCappedDay = utcDay(now);
    return { hits: [], error: '' };
  }
  return result;
}

/** Tests only: forget the capped day. */
export function resetWatchSearchCap(): void {
  watchSearchCappedDay = '';
}

export const VALID_INTERVALS = [1, 6, 12, 24, 72, 168] as const;
export const HISTORY_LIMIT = 120;
export const LOWEST_WINDOW_MS = 90 * 24 * 3600000;
/** Other shops kept for a watch; the cheapest are the ones worth showing. */
export const SELLERS_LIMIT = 5;
/**
 * The other-shop lookup buys one more paid watch search. Watch searches are
 * metered per day, so even an hourly watch may look only once a day: the extra
 * spend stays at one search per watch per day, the same daily floor a
 * whole-market watch already obeys.
 */
export const SELLERS_LOOKUP_MS = 24 * 3600000;

/**
 * A whole-market watch costs a paid search on every check and its answer moves
 * with whichever five shops the search returns, so checking it hourly buys
 * noise, not news. It is checked at most daily.
 */
export const GLOBAL_MIN_HOURS = 24;
/** Checks in a row with no price before the schedule slows and the paid search stops. */
export const MISS_LIMIT = 3;
const LONGEST_WAIT_HOURS = 168;

/** The intervals a watch may be set to: a market watch has no hourly or six-hourly. */
export function intervalOptions(global: boolean): readonly (typeof VALID_INTERVALS)[number][] {
  return global ? VALID_INTERVALS.filter(hours => hours >= GLOBAL_MIN_HOURS) : VALID_INTERVALS;
}

/** The interval a watch is really checked at: rows saved before the daily floor keep their value but obey it. */
export function effectiveHours(watch: Pick<PriceWatch, 'url' | 'intervalHours'>): number {
  return watch.url ? watch.intervalHours : Math.max(watch.intervalHours, GLOBAL_MIN_HOURS);
}

/**
 * Hours to wait after a check. Once a watch has found no price several times in
 * a row, each further miss doubles the wait, up to a week: a page that will not
 * give a price today is unlikely to give one an hour later.
 */
export function waitHours(hours: number, misses: number): number {
  if (misses < MISS_LIMIT) return hours;
  return Math.min(Math.max(hours, hours * 2 ** Math.min(misses - MISS_LIMIT + 1, 3)), Math.max(hours, LONGEST_WAIT_HOURS));
}

/** Phrases a shop uses when it cannot sell the product now. */
const SOLD_OUT = /\b(?:out of stock|sold out|currently unavailable|temporarily unavailable|no longer available|ausverkauft|épuisé|agotado|esaurito)\b|tükendi|stokta yok|stok yok|stoklarımızda yok/i;

/** Whether a search hit says the product cannot be bought. */
export function looksSoldOut(hit: Pick<SearchHit, 'title' | 'snippet' | 'pageText'>): boolean {
  return SOLD_OUT.test(`${hit.title}\n${hit.snippet}\n${hit.pageText}`);
}

/**
 * What a page's own structured data says, read straight from the phone: the
 * price in the watch's currency, or that the product is sold out. Null when it
 * says neither, or prices it in another currency (nothing is converted), and the
 * paid read is tried instead.
 */
export function directReading(metadata: ProductMetadata | null, currency: string): { price: number } | { soldOut: true } | null {
  if (!metadata) return null;
  if (metadata.inStock === false) return { soldOut: true };
  const figures = priceFigures(metadata.price);
  return figures && figures.currency === currency.toUpperCase() && figures.amount > 0 ? { price: figures.amount } : null;
}

export function isValidPriceWatch(value: unknown): value is PriceWatch {
  if (!value || typeof value !== 'object') return false;
  const w = value as Partial<PriceWatch>;
  // `url` is '' for a global watch (the market's price for a product name);
  // any other value must be a safe product page. `history` is optional and
  // never makes a row invalid: a damaged list is cleaned by `normalizeWatch`.
  return typeof w.id === 'string' && !!w.id && (w.url === '' || !!safeProductUrl(w.url || '')) && typeof w.name === 'string' && !!w.name.trim() &&
    typeof w.currency === 'string' && /^[A-Z]{3}$/.test(w.currency) && VALID_INTERVALS.includes(w.intervalHours as typeof VALID_INTERVALS[number]) &&
    (w.lastPrice === null || (typeof w.lastPrice === 'number' && Number.isFinite(w.lastPrice) && w.lastPrice > 0)) &&
    (w.lastObservedAt === null || (typeof w.lastObservedAt === 'number' && Number.isFinite(w.lastObservedAt) && w.lastObservedAt >= 0)) &&
    typeof w.nextCheckAt === 'number' && Number.isFinite(w.nextCheckAt) && w.nextCheckAt >= 0 && typeof w.paused === 'boolean' &&
    (w.lastError === undefined || typeof w.lastError === 'string');
}

export function isPricePoint(value: unknown): value is PricePoint {
  if (!value || typeof value !== 'object') return false;
  const p = value as Partial<PricePoint>;
  return typeof p.at === 'number' && Number.isFinite(p.at) && p.at >= 0 &&
    typeof p.price === 'number' && Number.isFinite(p.price) && p.price > 0;
}

/** The valid points of a saved list, oldest first, at most HISTORY_LIMIT of the newest. */
export function cleanHistory(value: unknown): PricePoint[] {
  if (!Array.isArray(value)) return [];
  return value.filter(isPricePoint).map(p => ({ at: p.at, price: p.price })).slice(-HISTORY_LIMIT);
}

export function appendPricePoint(history: PricePoint[] | undefined, point: PricePoint): PricePoint[] {
  return [...cleanHistory(history), point].slice(-HISTORY_LIMIT);
}

export function isSellerOffer(value: unknown): value is SellerOffer {
  if (!value || typeof value !== 'object') return false;
  const offer = value as Partial<SellerOffer>;
  return typeof offer.store === 'string' && Boolean(offer.store.trim()) &&
    typeof offer.url === 'string' && Boolean(safeProductUrl(offer.url)) &&
    typeof offer.price === 'number' && Number.isFinite(offer.price) && offer.price > 0 &&
    typeof offer.currency === 'string' && /^[A-Za-z]{3}$/.test(offer.currency) &&
    typeof offer.checkedAt === 'number' && Number.isFinite(offer.checkedAt) && offer.checkedAt >= 0;
}

/** The valid offers of a saved list, each store once at its lowest price, cheapest first, at most SELLERS_LIMIT. */
export function cleanSellers(value: unknown): SellerOffer[] {
  if (!Array.isArray(value)) return [];
  const found: SellerOffer[] = [];
  for (const raw of value) {
    if (!isSellerOffer(raw)) continue;
    const offer = { ...raw, store: raw.store.trim().slice(0, 80), url: safeProductUrl(raw.url), currency: raw.currency.toUpperCase() };
    const same = found.findIndex(item => item.store === offer.store);
    if (same < 0) found.push(offer);
    else if (offer.price < found[same].price) found[same] = offer;
  }
  return found.sort((a, b) => a.price - b.price || a.store.localeCompare(b.store)).slice(0, SELLERS_LIMIT);
}

/** The previously announced cheaper offer, or null when a saved one is damaged. */
function cleanCheaperNotified(value: unknown): { url: string; price: number } | null {
  if (!value || typeof value !== 'object') return null;
  const offer = value as { url?: unknown; price?: unknown };
  const url = typeof offer.url === 'string' ? safeProductUrl(offer.url) : '';
  if (!url || typeof offer.price !== 'number' || !Number.isFinite(offer.price) || offer.price <= 0) return null;
  return { url, price: offer.price };
}

/**
 * A row as it should be held in memory: its history and other shops cleaned,
 * and rows saved before either existed left as they are.
 */
export function normalizeWatch(watch: PriceWatch): PriceWatch {
  let row = watch.history === undefined ? watch : { ...watch, history: cleanHistory(watch.history) };
  if (row.sellers !== undefined) row = { ...row, sellers: cleanSellers(row.sellers) };
  if (row.cheaperNotified !== undefined) {
    const cheaper = cleanCheaperNotified(row.cheaperNotified);
    if (cheaper) row = { ...row, cheaperNotified: cheaper };
    else { const rest = { ...row }; delete rest.cheaperNotified; row = rest; }
  }
  if (row.sellersCheckedAt !== undefined && !(typeof row.sellersCheckedAt === 'number' && Number.isFinite(row.sellersCheckedAt) && row.sellersCheckedAt >= 0)) {
    const rest = { ...row };
    delete rest.sellersCheckedAt;
    row = rest;
  }
  if (row.changedAt === undefined || (typeof row.changedAt === 'number' && Number.isFinite(row.changedAt) && row.changedAt >= 0)) return row;
  const rest = { ...row };
  delete rest.changedAt;
  return rest;
}

/** Whether a watch's price changed after `seenAt`, the last time the reader opened the tracker. */
export function changedSince(watch: Pick<PriceWatch, 'changedAt'>, seenAt: number): boolean {
  return typeof watch.changedAt === 'number' && watch.changedAt > seenAt;
}

/** How many watches changed price since the reader last opened the tracker. */
export function unseenChanges(watches: readonly Pick<PriceWatch, 'changedAt'>[], seenAt: number): number {
  return watches.filter(watch => changedSince(watch, seenAt)).length;
}

/** The lowest point seen at or after `since`, or null when there is none. */
export function lowestSince(history: PricePoint[] | undefined, since: number): PricePoint | null {
  let lowest: PricePoint | null = null;
  for (const point of cleanHistory(history)) {
    if (point.at < since) continue;
    if (!lowest || point.price < lowest.price) lowest = point;
  }
  return lowest;
}

/** Whole percent off `previous` that `price` is; 0 when nothing fell. */
export function dropPercent(previous: number, price: number): number {
  return Math.round(((previous - price) / previous) * 100);
}

/** Serialize each storage read/modify/write, while leaving callers' network work outside. */
export function createSerializedWatchMutation(load: () => Promise<PriceWatch[]>, save: (rows: PriceWatch[]) => Promise<void>) {
  let tail: Promise<void> = Promise.resolve();
  return (update: (current: PriceWatch[]) => PriceWatch[]): Promise<PriceWatch[]> => {
    const operation = tail.then(async () => {
      const next = update(await load());
      await save(next);
      return next;
    });
    tail = operation.then(() => undefined, () => undefined);
    return operation;
  };
}

export function safeProductUrl(value: string): string {
  try {
    const url = new URL(value.trim()), host = url.hostname.toLowerCase();
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || !host.includes('.') || /^\d{1,3}(?:\.\d{1,3}){3}$/.test(host) || host.startsWith('[')) return '';
    url.hash = '';
    return url.toString().slice(0, 2048);
  } catch { return ''; }
}

/**
 * The one seller page to watch for a product the app already identified.
 *
 * A search's hits, in the order the search ranked them, and the first that is
 * a real shop page for this exact product: a shop (not a forum, a review or a
 * comparison site), not a category or search page, not an accessory, not a
 * used listing, not sold out, and naming the same variant. A page with no
 * price is still a product page; the watch reads its price on its first check.
 * Null when none qualifies, and the caller falls back to a name-only watch.
 */
export function sellerPageFor(hits: readonly SearchHit[], productName: string): string | null {
  for (const hit of hits) {
    const url = safeProductUrl(hit.url);
    if (!url) continue;
    if (sourceKind(url) !== 'shop') continue;
    if (looksLikeListingPage(hit.title, url)) continue;
    if (isAccessoryTitle(hit.title)) continue;
    if (looksUsed(`${hit.title}\n${hit.snippet}`)) continue;
    if (looksSoldOut(hit)) continue;
    if (!namesProduct(hit.title, productName)) continue;
    if (!sameVariant(hit.title, productName)) continue;
    return url;
  }
  return null;
}

/** Words that sell something beside the product; a title carrying one is not the product unless the watch's own name does. */
const OTHER_ACCESSORY = ['kilif', 'case', 'cover', 'sarj', 'charger', 'adapter', 'adaptor', 'yedek', 'spare', 'kayis', 'strap', 'compatible', 'uyumlu'];

/** Words a name has that tell one product from another by nothing. */
const NAME_FILLER = new Set([
  'the', 'and', 'for', 'with', 'this', 'that', 'from', 'new', 'buy', 'sale', 'price',
  've', 'ile', 'icin', 'bu', 'bir', 'veya', 'ama', 'en', 'olan', 'olarak',
]);

/** Text lowered with the Turkish letters folded, so "Kılıf" and "kilif" read the same. */
export function foldProductText(text: string): string {
  return text
    .replace(/İ/g, 'i').replace(/I/g, 'i').replace(/ı/g, 'i')
    .toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

/** The words a product is named by: folded, at least two characters, no filler. */
function productWords(text: string): string[] {
  return foldProductText(text).split(' ').filter(word => word.length >= 2 && !NAME_FILLER.has(word));
}

/** The accessory words a text carries, by their stem ("kılıfı" reads as "kilif"). */
function accessoryStems(text: string): Set<string> {
  const found = new Set<string>();
  for (const word of foldProductText(text).split(' ')) {
    for (const stem of OTHER_ACCESSORY) if (word === stem || word.startsWith(stem)) found.add(stem);
  }
  return found;
}

/** The host an offer is named by: its shop, without "www.". */
export function storeOf(url: string): string {
  try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return url; }
}

/**
 * Whether a search hit names the same product: every word of the watched name
 * is in its title, no variant word ("Pro", "128GB") is new, and no accessory
 * word appears unless the watch's own name has it.
 */
export function sameProductTitle(hitTitle: string, productName: string): boolean {
  const wanted = productWords(productName);
  if (!wanted.length) return false;
  const title = new Set(productWords(hitTitle));
  if (!wanted.every(word => title.has(word))) return false;
  const allowed = accessoryStems(productName);
  for (const stem of accessoryStems(hitTitle)) if (!allowed.has(stem)) return false;
  return sameVariant(hitTitle, productName);
}

/** The hits that may be another shop's page for the watched product, the watch's own shop left out. */
export function sellerCandidates(hits: readonly SearchHit[], watch: Pick<PriceWatch, 'url' | 'name'>): SearchHit[] {
  const own = storeOf(watch.url);
  const out: SearchHit[] = [];
  for (const hit of hits) {
    const url = safeProductUrl(hit.url);
    if (!url || storeOf(url) === own) continue;
    if (looksLikeListingPage(hit.title, url)) continue;
    if (looksUsed(`${hit.title}\n${hit.snippet}`)) continue;
    if (looksSoldOut(hit)) continue;
    if (!sameProductTitle(hit.title, watch.name)) continue;
    out.push({ ...hit, url });
  }
  return out;
}

/** A separator no price can span, so per-page matches never merge into one. */
const PAGE_BREAK = '\u0000';

/** One price-like run found in page text: the amount and where it sits. */
interface PriceRun { value: number; at: number; end: number }

/**
 * Every price-like run in `pageText`, in page order, as amounts in `currency`:
 * a mark beside an amount, with installments, unit prices and one end of a range
 * left out.
 */
export function collectPrices(pageText: string, currency: string): PriceRun[] {
  const code = currency.trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(code)) return [];
  return visiblePrices(pageText).filter((run) => run.currency === code).map(({ value, at, end }) => ({ value, at, end }));
}

/**
 * The price a page asks for its own product, from every price-like run in its
 * text. A real product page names its price more than once (buy box, title,
 * summary) while the prices around it — related products, headers — each sit
 * there once. So: one distinct amount is the price; otherwise an amount seen
 * strictly more often than any other is the price; a tie of singletons
 * ("was 60, now 40") is genuinely ambiguous and is not a price.
 */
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

export function explicitPrice(pageText: string, currency: string, lastPrice: number | null = null): number | null {
  return priceFromText(pageText, currency, lastPrice)?.value ?? null;
}

/** The hits that found this exact page again: same host and path, whatever the tracking query. */
function sameListing(hitUrl: string, url: string): boolean {
  const safe = safeProductUrl(url);
  const hit = safeProductUrl(hitUrl);
  if (!safe || !hit) return false;
  try {
    const a = new URL(safe), b = new URL(hit);
    return a.hostname.toLowerCase() === b.hostname.toLowerCase() &&
      a.pathname.replace(/\/$/, '') === b.pathname.replace(/\/$/, '');
  } catch { return false; }
}

export function matchingListingPrice(hits: SearchHit[], url: string, currency: string): number | null {
  if (!safeProductUrl(url)) return null;
  // Each hit is one page's text; the break keeps a run from spanning two hits.
  const text = hits.filter(hit => sameListing(hit.url, url) && hit.pageText.trim())
    .map(hit => hit.pageText).join(PAGE_BREAK);
  return text ? explicitPrice(text, currency) : null;
}

/** What one watch check ended as, as the core reports it. */
export type WatchCheckOutcome = 'unchanged' | 'price_drop' | 'failed';

/**
 * The market's price for a product with no page of its own: one search, read
 * in place. Only shop pages that name the product count — a page that does not
 * name it is someone else's product and never sets the price. The watch's
 * price is the lowest honest offer among them: what a drop alert hopes to see.
 * A run far under the pool's own median is another product (a case, a cable),
 * not an offer, and is put aside.
 */
export function marketPrice(hits: SearchHit[], currency: string, productName: string): number | null {
  // Search hits are already topical — the query was built from the name — so
  // a page names the product by its words, or by the name as a phrase ("Lamp",
  // "Philips Hue White Lamp"), or sells it (an accessory word says no).
  const fold = (text: string) => text.toLocaleLowerCase().replace(/\s+/g, ' ').trim();
  const wanted = fold(productName);
  const phraseIn = (haystack: string, needle: string) =>
    needle ? new RegExp(`(^|\\s)${needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(\\s|$)`, 'i').test(haystack) : false;
  const matching = hits.filter(hit => {
    const title = fold(hit.title);
    // A sold-out shop sets no price (nobody can buy at it), and a sibling model
    // ("Pro", "Max", another storage size) is not the product being watched.
    return !isAccessoryTitle(hit.title) && !looksSoldOut(hit) && sameVariant(hit.title, productName) &&
      (phraseIn(title, wanted) || phraseIn(wanted, title) || namesProduct(hit.title, productName));
  });
  if (!matching.length) return null;
  const runs = matching.flatMap(hit => collectPrices(hit.pageText.trim() || hit.snippet, currency));
  if (!runs.length) return null;
  const values = runs.map(run => run.value).sort((a, b) => a - b);
  const median = values[Math.floor((values.length - 1) / 2)];
  return values.find(value => value >= median * 0.25) ?? null;
}

export function createWatchChecker(deps: {
  load: () => Promise<PriceWatch[]>;
  save: (watches: PriceWatch[]) => Promise<void>;
  mutate?: (update: (current: PriceWatch[]) => PriceWatch[]) => Promise<PriceWatch[]>;
  read: (url: string) => Promise<string>;
  search: PriceSearch;
  /**
   * The page's own structured price and stock, read straight from the phone. It
   * costs no paid call, so it goes first; `read` and `search` are only for a page
   * that will not say.
   */
  direct?: (url: string) => Promise<ProductMetadata | null>;
  now?: () => number;
  /** Told about each check that saved a lower price. Runs after the save; its failure never undoes the save. */
  onDrop?: (drop: PriceDrop) => void;
  /** Told about each check that saved a different price, lower or higher. Runs after the save, like `onDrop`. */
  onChange?: (change: PriceChange) => void;
  /** Told when another shop is cheaper than the watched page at a price not announced before. */
  onCheaper?: (offer: CheaperOffer) => void;
  /** Told the outcome of each check that actually ran: a drop, a normal check, or a failure. */
  onCheck?: (outcome: WatchCheckOutcome) => void;
}) {
  const active = new Set<string>();
  return async (id: string): Promise<PriceWatch[]> => {
    if (active.has(id)) return deps.load();
    active.add(id);
    try {
      const watch = (await deps.load()).find(w => w.id === id);
      if (!watch) return deps.load();
      const now = deps.now ?? Date.now;
      const write = (update: (latest: PriceWatch[]) => PriceWatch[]): Promise<PriceWatch[]> => deps.mutate
        ? deps.mutate(update)
        : (async () => { const latest = update(await deps.load()); await deps.save(latest); return latest; })();
      // Each other shop's price: its structured data first (free), then the
      // hit's own text, which needs the watch's last price to read bare amounts.
      const readSellerOffers = async (hits: SearchHit[], target: PriceWatch, at: number): Promise<SellerOffer[]> => {
        const offers: SellerOffer[] = [];
        for (const hit of sellerCandidates(hits, target).slice(0, SELLERS_LIMIT)) {
          let price: number | null = null;
          try {
            const direct = directReading(await deps.direct?.(hit.url) ?? null, target.currency);
            if (direct && 'soldOut' in direct) continue;
            if (direct) price = direct.price;
          } catch { /* The hit's readable text is tried below. */ }
          if (price === null) price = explicitPrice(hit.pageText.trim() || hit.snippet, target.currency, target.lastPrice);
          if (price === null) continue;
          const offer: SellerOffer = { store: storeOf(hit.url), url: hit.url, price, currency: target.currency, checkedAt: at };
          const same = offers.findIndex(item => item.store === offer.store);
          if (same < 0) offers.push(offer);
          else if (offer.price < offers[same].price) offers[same] = offer;
        }
        return offers.sort((a, b) => a.price - b.price || a.store.localeCompare(b.store)).slice(0, SELLERS_LIMIT);
      };
      try {
        let price: number | null = null;
        let soldOut = false;
        if (watch.url) {
          // The free read first: the page's structured price, or its word that it is sold out.
          let free: ReturnType<typeof directReading> = null;
          try { free = directReading(await deps.direct?.(watch.url) ?? null, watch.currency); } catch { /* Fall through to the paid read. */ }
          if (free && 'price' in free) price = free.price;
          else if (free) soldOut = true;
          else {
            let body = '';
            try { body = await deps.read(watch.url); } catch { /* Search the exact URL result if direct reading is unavailable. */ }
            price = explicitPrice(body, watch.currency, watch.lastPrice);
            // A page that has already given nothing several times in a row will
            // not be helped by a paid search that costs as much as the read.
            if (price === null && (watch.misses ?? 0) < MISS_LIMIT) {
              const result = await deps.search(`site:${new URL(watch.url).hostname} ${watch.name} ${watch.currency} price`);
              price = matchingListingPrice(result.hits, watch.url, watch.currency);
            }
          }
        } else {
          // A global watch: the market's price for the product, from one search.
          const result = await deps.search(`${watch.name} ${watch.currency} price`);
          price = marketPrice(result.hits, watch.currency, watch.name);
        }
        // Other shops are one extra paid search, at most once a day. They are
        // news beside the watched page, never the check's own answer.
        let sellersLookedUp = false;
        let offers: SellerOffer[] | null = null;
        if (watch.url && !soldOut && price !== null && now() - (watch.sellersCheckedAt ?? 0) >= SELLERS_LOOKUP_MS) {
          try {
            const result = await deps.search(`${watch.name} ${watch.currency} price`);
            offers = await readSellerOffers(result.hits, watch, now());
            sellersLookedUp = true;
          } catch { /* The watched page's price is still the check's answer. */ }
        }
        const drops: PriceDrop[] = [];
        const changes: PriceChange[] = [];
        const cheaperAlerts: CheaperOffer[] = [];
        const update = (latest: PriceWatch[]) => latest.map(w => {
          if (w.id !== id) return w;
          const checkedAt = now();
          const hours = effectiveHours(w);
          const nextCheckAt = checkedAt + hours * 3600000;
          if (soldOut) {
            // Known, not a miss: the page answered. Its price is not an offer, so the last one stays.
            return { ...w, nextCheckAt, misses: undefined, lastError: 'Out of stock right now. The last price was kept.' };
          }
          if (price === null) {
            const misses = (w.misses ?? 0) + 1;
            return { ...w, misses, nextCheckAt: checkedAt + waitHours(hours, misses) * 3600000, lastError: watch.url
              ? 'No unambiguous explicit price found in the product page content.'
              : 'No price for this product was found in the shops the search reached.' };
          }
          if (w.lastPrice !== null && price < w.lastPrice) {
            drops.push({ id: w.id, name: w.name, url: w.url, currency: w.currency, previous: w.lastPrice, price, percent: dropPercent(w.lastPrice, price), at: checkedAt });
          }
          const changed = w.lastPrice !== null && price !== w.lastPrice;
          if (changed) {
            changes.push({ id: w.id, name: w.name, url: w.url, currency: w.currency, previous: w.lastPrice as number, price, direction: price < (w.lastPrice as number) ? 'down' : 'up', at: checkedAt });
          }
          const sellers = offers && offers.length ? offers : w.sellers;
          const best = sellers?.length ? sellers.reduce((low, offer) => (offer.price < low.price ? offer : low)) : null;
          let cheaperNotified = w.cheaperNotified;
          if (best && best.price < price && (!w.cheaperNotified || best.price < w.cheaperNotified.price)) {
            cheaperAlerts.push({ id: w.id, name: w.name, store: best.store, url: best.url, price: best.price, currency: w.currency, at: checkedAt });
            cheaperNotified = { url: best.url, price: best.price };
          }
          return {
            ...w, lastPrice: price, lastObservedAt: checkedAt, history: appendPricePoint(w.history, { at: checkedAt, price }), nextCheckAt, misses: undefined, lastError: undefined,
            ...(changed ? { changedAt: checkedAt } : {}),
            ...(sellersLookedUp ? { sellersCheckedAt: checkedAt } : {}),
            ...(sellers !== w.sellers ? { sellers } : {}),
            ...(cheaperNotified !== w.cheaperNotified ? { cheaperNotified } : {}),
          };
        });
        const rows = await write(update);
        for (const drop of drops) {
          try { deps.onDrop?.(drop); } catch { /* A failed alert never undoes a saved price. */ }
        }
        for (const change of changes) {
          try { deps.onChange?.(change); } catch { /* A listener's failure never undoes a saved price. */ }
        }
        for (const offer of cheaperAlerts) {
          try { deps.onCheaper?.(offer); } catch { /* A failed alert never undoes a saved price. */ }
        }
        try { deps.onCheck?.(drops.length ? 'price_drop' : 'unchanged'); } catch { /* A listener's failure is not the check's. */ }
        return rows;
      } catch {
        try { deps.onCheck?.('failed'); } catch { /* A listener's failure is not the check's. */ }
        return write(latest => latest.map(w => w.id === id ? { ...w, nextCheckAt: now() + effectiveHours(w) * 3600000, lastError: 'Check failed. The last valid observation was kept.' } : w));
      }
    } finally { active.delete(id); }
  };
}
