/**
 * Shops a reader can walk into, and what is known about them.
 *
 * Map providers give the places (Google Places and Yandex Geosearch, through
 * `mapProviders.ts`); web search adds the brand's own authorised-dealer pages;
 * a complaint search fills each top place's credibility. Prices on the map come
 * from online listings the turn already found, never from the shop card alone.
 *
 * All network access is injected: `map` and `search`. Nothing here throws, so a
 * dead provider costs a place row, not the reader's answer.
 */

import { getLanguage, type Language } from '../i18n';
import type { Place, PlaceCredibility, PlacesResult, PriceEstimate } from './places';
import { haversineM, sameShop, type GeocodeOutcome, type GeoPoint, type PlacesLookup } from './mapProviders';

export interface RetailerHit {
  url: string;
  title: string;
  snippet: string;
  pageText?: string;
}

export interface RetailerSearchOutcome {
  hits: RetailerHit[];
  error: string;
}

/** The turn's web search, with its query, result count and cancellation. */
export type RetailerSearch = (query: string, count: number, signal?: AbortSignal) => Promise<RetailerSearchOutcome>;

export interface RetailerListing {
  amount: number;
  currency: string;
  label: string;
  url?: string;
}

/** The two map calls the finder needs, bound to this turn's keys. */
export interface MapServices {
  search(query: string, center?: GeoPoint): Promise<PlacesLookup>;
  geocode(text: string): Promise<GeocodeOutcome>;
}

export interface FindRetailersInput {
  product: string;
  brand?: string;
  area: string;
  center?: GeoPoint;
  signal?: AbortSignal;
  search: RetailerSearch;
  currency?: string;
  listings?: readonly RetailerListing[];
  map?: MapServices;
}

export interface RetailerFindings extends PlacesResult {
  /** One line per provider that failed, for the turn's step log. */
  errors: string[];
  /** True when the gateway does not serve place search yet. */
  unavailable: boolean;
  /** Dealer pages the web search found, so the turn can number them as sources. */
  webHits: RetailerHit[];
}

function folded(value: string): string {
  return value
    .replace(/[İI]/g, 'i')
    .replace(/ı/g, 'i')
    .toLocaleLowerCase('en')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function normalisedName(value: string): string {
  return folded(value).replace(/[^a-z0-9]+/g, ' ').trim();
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

async function safeSearch(
  search: RetailerSearch,
  query: string,
  count: number,
  signal?: AbortSignal,
): Promise<RetailerSearchOutcome> {
  try {
    const found = await search(query, count, signal);
    return { hits: Array.isArray(found.hits) ? found.hits : [], error: found.error ?? '' };
  } catch {
    return { hits: [], error: signal?.aborted ? '' : 'the search service could not be reached' };
  }
}

/* ------------------------------------------------------------- web rows --- */

/** A brand's own dealer locator, not a random page that mentions the brand. */
function isDealerPage(hit: RetailerHit, brand: string): boolean {
  const text = folded(`${hit.title}\n${hit.snippet}\n${hit.pageText ?? ''}`);
  if (!text.includes(folded(brand))) return false;
  return /yetkili bayi|authorised dealer|authorized dealer|dealer locator|where to buy|nereden alinir|satis noktalar|bayi listesi|find a dealer|store locator/.test(text);
}

/** A street address starts here; the dealer's name sits before it. */
const ADDRESS_CUE = /\b(?:mah(?:allesi)?\.?|cad(?:desi)?\.?|sok(?:ak|aği)?\.?|bulvar[ıi]?|no[:.]?\s*\d+|sanayi|organize|plaza|street|st\.|road|rd\.|avenue|ave\.?|boulevard|blvd|suite|unit)\b/i;

interface DealerRow {
  name: string;
  address?: string;
}

function cleanName(value: string): string {
  return value
    .replace(/^\s*(?:[-*•●]|\d{1,2}[.)])\s*/, '')
    .replace(/[,\-–—:|]+$/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** One line of a dealer list: a shop name and, when the line carries it, an address. */
function dealerRow(line: string): DealerRow | null {
  const text = line.replace(/\s+/g, ' ').trim();
  if (text.length < 6 || text.length > 160) return null;
  if (/https?:\/\/|www\.|©|cookie|gizlilik/i.test(text)) return null;
  const cue = ADDRESS_CUE.exec(text);
  if (!cue) return null;
  // "Erenler Oto, Erenler Mah. …": the shop's name ends at the first comma,
  // before the address it sits in. Without a comma, the cue itself starts it.
  const comma = text.indexOf(',');
  const cut = comma >= 0 && comma < cue.index ? comma : cue.index;
  const name = cleanName(text.slice(0, cut));
  const address = text.slice(cut === comma ? comma + 1 : cut).trim();
  if (name.length < 2 || name.length > 60) return null;
  const words = name.split(/\s+/).filter(Boolean);
  if (!words.length || words.length > 6) return null;
  if (!/[A-Za-zÇĞİÖŞÜçğıöşü]/.test(name)) return null;
  // A heading that is only the brand and the word "dealers" names no shop.
  if (/^(?:yetkili bayiler|bayiler|our dealers|find a dealer|dealer locator)$/i.test(folded(name))) return null;
  return { name, address };
}

/** Dealer rows in one brand page: split on lines, pipes and middots. */
export function dealerRowsFrom(hit: RetailerHit, brand: string): DealerRow[] {
  const source = [hit.snippet, hit.pageText ?? ''].filter(Boolean).join('\n');
  const rows: DealerRow[] = [];
  const seen = new Set<string>();
  for (const line of source.split(/\r?\n|\s*[|•·]\s*/)) {
    const row = dealerRow(line);
    if (!row) continue;
    const key = normalisedName(row.name);
    if (!key || seen.has(key)) continue;
    if (key === normalisedName(brand) || key.includes(normalisedName(brand))) continue;
    seen.add(key);
    rows.push(row);
    if (rows.length >= 4) break;
  }
  return rows;
}

/* --------------------------------------------------------------- finder --- */

function townOf(address: string | undefined): string {
  if (!address) return '';
  const parts = address.split(',').map((part) => part.trim()).filter(Boolean);
  const withoutCountry = parts.filter((part) => !/^(?:türkiye|turkiye|turkey|tr)$/i.test(part));
  const nearby = withoutCountry.slice(-2);
  return nearby.join(', ');
}

function webPlace(hit: RetailerHit, row: DealerRow, index: number): Place {
  const key = normalisedName(row.name).replace(/\s+/g, '-') || `shop-${index}`;
  return {
    id: `web-${key}-${index}`,
    name: row.name,
    kind: 'Authorised dealer',
    glyph: 'storefront',
    ...(row.address ? { address: row.address } : {}),
    website: hit.url,
    authorised: true,
    source: 'web',
  };
}

/**
 * Physical shops for one question: map providers first, brand dealer pages
 * merged in, duplicates dropped, authorised and nearest first, at most six.
 */
export async function findRetailers(input: FindRetailersInput): Promise<RetailerFindings> {
  const language = getLanguage();
  const area = input.area.replace(/\s+/g, ' ').trim();
  const brand = (input.brand ?? '').replace(/\s+/g, ' ').trim();
  const product = (input.product ?? '').replace(/\s+/g, ' ').trim();
  const errors: string[] = [];
  const webHits: RetailerHit[] = [];
  let center = input.center;
  let located: PlacesResult['located'] = center ? 'device' : 'none';

  if (!center && area && input.map) {
    try {
      const geo = await input.map.geocode(area);
      if (geo.center) {
        center = geo.center;
        located = 'text';
      } else if (geo.error) {
        errors.push(geo.error);
      }
    } catch {
      errors.push('The map service could not be reached.');
    }
  }

  const queryText = [brand, product].filter(Boolean).join(' ').trim() || area || 'shop';
  const places: Place[] = [];
  let unavailable = false;
  if (input.map) {
    try {
      const found = await input.map.search(queryText, center);
      places.push(...found.places);
      errors.push(...found.errors);
      unavailable = found.unavailable;
    } catch {
      errors.push('The map service could not be reached.');
    }
  }

  if (brand && !(unavailable && !places.length)) {
    const query = language === 'tr'
      ? `${brand} yetkili bayi ${area}`.trim()
      : `${brand} authorised dealer ${area}`.trim();
    const found = await safeSearch(input.search, query, 5, input.signal);
    if (found.error) errors.push(found.error);
    for (const hit of found.hits) {
      if (!isDealerPage(hit, brand)) continue;
      webHits.push(hit);
      for (const row of dealerRowsFrom(hit, brand)) {
        const candidate = webPlace(hit, row, places.length);
        const known = places.find((place) => sameShop(place, candidate));
        if (known) {
          known.authorised = true;
          known.kind = 'Authorised dealer';
          known.address = known.address || candidate.address;
          known.website = known.website || candidate.website;
          continue;
        }
        places.push(candidate);
      }
    }
  }

  if (center) {
    for (const place of places) {
      if (place.distanceM === undefined) place.distanceM = haversineM(center, place);
    }
  }
  places.sort((a, b) => {
    if (Boolean(a.authorised) !== Boolean(b.authorised)) return a.authorised ? -1 : 1;
    const left = a.distanceM ?? Number.MAX_SAFE_INTEGER;
    const right = b.distanceM ?? Number.MAX_SAFE_INTEGER;
    if (left !== right) return left - right;
    return (b.rating?.value ?? 0) - (a.rating?.value ?? 0);
  });

  return {
    query: brand
      ? language === 'tr'
        ? `${brand} yetkili bayiler`
        : `${brand} authorised dealers`
      : queryText,
    area,
    ...(center ? { center } : {}),
    places: places.slice(0, 6),
    located,
    errors: [...new Set(errors.filter(Boolean))],
    unavailable,
    webHits,
  };
}

/* ---------------------------------------------------------------- price --- */

function percentile(sorted: readonly number[], fraction: number): number {
  if (sorted.length === 1) return sorted[0];
  const position = (sorted.length - 1) * fraction;
  const base = Math.floor(position);
  const rest = position - base;
  const next = sorted[Math.min(base + 1, sorted.length - 1)];
  return sorted[base] + (next - sorted[base]) * rest;
}

/**
 * The probable price from online listings in one currency: p25–p75 with the
 * median as the typical figure. Fewer than two usable samples is not an
 * estimate, and a listing beyond 1.5 IQR outside the middle is an outlier.
 */
export function estimatePrice(
  listings: readonly RetailerListing[] | undefined,
  currency: string,
): PriceEstimate | undefined {
  const wanted = (currency || 'TRY').toUpperCase();
  const samples = (listings ?? [])
    .filter((listing) => Number.isFinite(listing.amount) && listing.amount > 0)
    .filter((listing) => (listing.currency || wanted).toUpperCase() === wanted);
  if (samples.length < 2) return undefined;

  const amounts = samples.map((listing) => listing.amount).sort((a, b) => a - b);
  const q1 = percentile(amounts, 0.25);
  const q3 = percentile(amounts, 0.75);
  const spread = q3 - q1;
  const lowFence = q1 - 1.5 * spread;
  const highFence = q3 + 1.5 * spread;
  const kept = samples
    .filter((listing) => listing.amount >= lowFence && listing.amount <= highFence)
    .sort((a, b) => a.amount - b.amount);
  if (kept.length < 2) return undefined;

  const keptAmounts = kept.map((listing) => listing.amount);
  return {
    currency: wanted,
    low: Math.round(percentile(keptAmounts, 0.25)),
    typical: Math.round(percentile(keptAmounts, 0.5)),
    high: Math.round(percentile(keptAmounts, 0.75)),
    samples: kept.length,
    points: kept.map((listing) => ({
      amount: Math.round(listing.amount),
      label: listing.label,
      ...(listing.url ? { url: listing.url } : {}),
    })),
  };
}

/* ---------------------------------------------------------- credibility --- */

const WARNING_WORDS = /(?:scam|fraud|fraudulent|regulator|regulatory notice|para cezası|para cezasi|dolandırıcı|dolandirici|sahtekar|güvenilmez|guvenilmez|kapatıldı|kapatildi)/i;

function parseCount(raw: string): number | undefined {
  const text = raw.trim();
  if (/^\d{1,3}(?:[.,]\d{3})+$/.test(text)) return Number(text.replace(/[.,]/g, ''));
  const value = Number(text.replace(/[^\d]/g, ''));
  return Number.isFinite(value) && value > 0 ? value : undefined;
}

function ratingScore(value: number): number {
  if (value >= 4.5) return 22;
  if (value >= 4) return 12;
  if (value >= 3.5) return 0;
  if (value >= 3) return -8;
  return -18;
}

function complaintsScore(total: number, resolved: number | undefined): number {
  let score = total >= 20 ? -30 : total >= 10 ? -22 : total >= 3 ? -12 : -4;
  if (resolved !== undefined && total > 0) {
    const ratio = resolved / total;
    if (ratio >= 0.6) score += 10;
    else if (ratio >= 0.4) score += 4;
  }
  return score;
}

function ratedLine(value: number, count: number | undefined): string {
  const figure = Number.isInteger(value * 10) ? value.toFixed(1) : String(value);
  return count !== undefined && count > 0 ? `Rated ${figure} (${count} reviews)` : `Rated ${figure}`;
}

export interface CredibilityOptions {
  /** The district or city the shop is in; used in the complaint query. */
  town?: string;
  language?: Language;
  /** Number the hit as a source and return its cite number. */
  onSource?: (hit: RetailerHit) => number;
}

/**
 * What independent pages say about one shop: the map rating plus a complaint
 * search. Authorised on the brand list is the strongest positive signal; a
 * regulator notice or scam report is the strongest negative.
 */
export async function checkCredibility(
  place: Place,
  search: RetailerSearch,
  options: CredibilityOptions = {},
): Promise<PlaceCredibility> {
  const language = options.language ?? getLanguage();
  const town = (options.town ?? townOf(place.address)).trim();
  const reasons: string[] = [];
  const cites: number[] = [];
  let score = 50;
  let rating = place.rating
    ? { value: place.rating.value, ...(place.rating.count !== undefined ? { count: place.rating.count } : {}) }
    : undefined;
  let ratingUrl = '';
  let complaints: PlaceCredibility['complaints'];
  let warning = false;

  if (place.authorised) {
    reasons.push('Listed as an authorised dealer');
    score += 40;
  }
  if (rating) {
    reasons.push(ratedLine(rating.value, rating.count));
    score += ratingScore(rating.value);
  }

  const query = language === 'tr'
    ? `${place.name} ${town} şikayet`.trim()
    : `${place.name} ${town} reviews complaints`.trim();
  const found = await safeSearch(search, query, 3);
  for (const hit of found.hits) {
    const cite = options.onSource?.(hit);
    if (cite !== undefined) cites.push(cite);
  }

  const searchable = found.hits.map((hit) => `${hit.title}\n${hit.snippet}`);
  const complaintHit = found.hits.find((hit) => /(\d[\d.,]*)\s*(?:şikayet|sikayet|complaints?)/i.test(`${hit.title} ${hit.snippet}`));
  const complaintText = complaintHit ? `${complaintHit.title} ${complaintHit.snippet}` : '';
  const totalMatch = complaintText.match(/(\d[\d.,]*)\s*(?:şikayet|sikayet|complaints?)/i);
  const total = totalMatch ? parseCount(totalMatch[1]) : undefined;
  const resolvedMatch = complaintText.match(/(\d[\d.,]*)\s*(?:çözüldü|cozuldu|resolved)/i);
  const resolved = resolvedMatch ? parseCount(resolvedMatch[1]) : undefined;

  if (total !== undefined) {
    const onSikayetvar = complaintHit ? hostOf(complaintHit.url).includes('sikayetvar') : false;
    complaints = {
      total,
      ...(resolved !== undefined ? { resolved } : {}),
      ...(complaintHit ? { url: complaintHit.url } : {}),
    };
    const where = onSikayetvar ? 'Şikayetvar' : 'search results';
    reasons.push(resolved !== undefined
      ? `${total} complaints on ${where} · ${resolved} resolved`
      : `${total} complaints on ${where}`);
    score += complaintsScore(total, resolved);
    if (total >= 10 && (resolved ?? 0) < total / 2) warning = true;
  }

  if (!rating) {
    for (const hit of found.hits) {
      const match = `${hit.title} ${hit.snippet}`.match(/\b([1-5][.,]\d)\s*\(\s*(\d{1,6})\s*\)/);
      if (!match) continue;
      const value = Number(match[1].replace(',', '.'));
      const count = parseCount(match[2]);
      if (!Number.isFinite(value)) continue;
      rating = { value, ...(count !== undefined ? { count } : {}) };
      ratingUrl = hit.url;
      reasons.push(ratedLine(value, count));
      score += ratingScore(value);
      break;
    }
  }

  if (searchable.some((line) => WARNING_WORDS.test(line))) {
    warning = true;
    reasons.push('Regulator or scam reports in search results');
  }

  if (warning) score = Math.min(score, 30);
  score = Math.max(0, Math.min(100, Math.round(score)));
  const level: PlaceCredibility['level'] = warning
    ? 'warning'
    : reasons.length === 0
      ? 'unknown'
      : place.authorised || score >= 70
        ? 'trusted'
        : score >= 45
          ? 'mixed'
          : 'warning';

  return {
    level,
    score,
    reasons,
    ...(complaints ? { complaints } : {}),
    ...(rating ? { rating: { ...rating, ...(ratingUrl ? { url: ratingUrl } : {}) } } : {}),
    ...(cites.length ? { cites } : {}),
  };
}
