import { attribute, extractPagePrice, parsePriceAmount } from './priceRead';

/** Source-bound product metadata. Image URLs are accepted only from the exact
 * merchant page (JSON-LD/OpenGraph) and must be absolute HTTPS URLs. */
export interface ProductMetadata {
  imageUrl?: string;
  price?: string;
  /** What the page itself calls the product: its structured name, else its social title. */
  name?: string;
  /** False when the page says the product is out of stock; true when it says it is in stock. */
  inStock?: boolean;
}

/** The number in a price as shops write it: "1499.90", "1.499,90", "1,499.90", "1 499". */
export function priceAmount(text: string): number | null {
  return parsePriceAmount(text);
}

/** The amount and currency of a price this module wrote ("TRY 1499.90"), or null. */
export function priceFigures(text: string | undefined): { amount: number; currency: string } | null {
  const match = (text ?? '').trim().match(/^([A-Za-z]{3})\s+(.+)$/);
  if (!match) return null;
  const amount = priceAmount(match[2]);
  return amount === null ? null : { amount, currency: match[1].toUpperCase() };
}

/**
 * What a schema.org availability value says: false for out of stock, sold out
 * or discontinued, true for in stock, limited, pre-order or back order,
 * undefined when it says nothing usable.
 */
export function stockFrom(value: unknown): boolean | undefined {
  if (typeof value !== 'string') return undefined;
  const text = value.toLowerCase().replace(/[^a-z]/g, '');
  if (!text) return undefined;
  if (/outofstock|soldout|discontinued|unavailable|oos/.test(text)) return false;
  if (/instock|limitedavailability|onlineonly|instoreonly|preorder|presale|backorder|available/.test(text)) return true;
  return undefined;
}

export function validHttpsUrl(value: unknown): string {
  if (typeof value !== 'string' || value.length > 2048) return '';
  try {
    const url = new URL(value.trim());
    const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, '');
    if (url.protocol !== 'https:' || !host || url.username || url.password ||
        host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') ||
        host === '::' || host === '::1' || (host.includes(':') && (host.startsWith('fc') || host.startsWith('fd') || host.startsWith('fe80:'))) ||
        /^127\./.test(host) || /^10\./.test(host) || /^192\.168\./.test(host) ||
        /^169\.254\./.test(host) || /^0\./.test(host) ||
        /^172\.(?:1[6-9]|2\d|3[01])\./.test(host)) return '';
    return url.toString();
  } catch { return ''; }
}

function productJsonLd(html: string): Record<string, unknown>[] {
  const products: Record<string, unknown>[] = [];
  for (const match of html.matchAll(/<script\b[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script\s*>/gi)) {
    try {
      const collect = (value: unknown) => {
        if (Array.isArray(value)) value.forEach(collect);
        else if (value && typeof value === 'object') {
          const row = value as Record<string, unknown>;
          if (String(row['@type'] ?? '').toLowerCase().includes('product')) products.push(row);
          if (row['@graph']) collect(row['@graph']);
          // A shop may wrap its product in a BuyAction or an ItemPage.
          for (const key of ['object', 'itemOffered', 'mainEntity']) if (row[key]) collect(row[key]);
        }
      };
      collect(JSON.parse(match[1]));
    } catch { /* malformed or untrusted page metadata */ }
  }
  return products;
}

export function parseProductMetadata(html: string, pageUrl?: string): ProductMetadata | null {
  const bounded = html.slice(0, 1_000_000);
  let image = '';
  let name = '';
  let stock: boolean | undefined;
  const imageUrl = (value: unknown) => {
    if (typeof value !== 'string' || value.includes('\uFFFD')) return '';
    const absolute = validHttpsUrl(value);
    if (absolute) return absolute;
    if (!pageUrl) return '';
    try {
      const resolved = new URL(value.trim(), pageUrl);
      return validHttpsUrl(resolved.toString());
    } catch { return ''; }
  };
  for (const tag of bounded.match(/<meta\b[^>]*>/gi) ?? []) {
    const key = (attribute(tag, 'property') || attribute(tag, 'name')).toLowerCase();
    if (!image && ['og:image', 'og:image:url', 'twitter:image'].includes(key)) image = imageUrl(attribute(tag, 'content'));
    if (!name && key === 'og:title') name = attribute(tag, 'content').trim().slice(0, 300);
    if (stock === undefined && ['product:availability', 'og:availability'].includes(key)) stock = stockFrom(attribute(tag, 'content'));
  }
  for (const row of productJsonLd(bounded)) {
    if (!image) {
      const candidate = row.image;
      const raw = typeof candidate === 'string' ? candidate
        : Array.isArray(candidate) ? candidate.find((item) => typeof item === 'string')
          : candidate && typeof candidate === 'object' ? (candidate as Record<string, unknown>).url : '';
      image = imageUrl(raw);
    }
    // The page's own name outranks its social title: it is the product's, not the page's.
    if (typeof row.name === 'string' && row.name.trim()) name = row.name.trim().slice(0, 300);
    const offerList = (Array.isArray(row.offers) ? row.offers : [row.offers])
      .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object');
    // One in-stock offer is enough; the product is out only when every offer says so.
    const seen = offerList.map((offer) => stockFrom(offer.availability)).filter((value) => value !== undefined);
    if (seen.length) stock = seen.some(Boolean);
  }
  // The page's own price, read from its structured data and then from its text.
  const priced = extractPagePrice(bounded);
  const price = priced ? `${priced.currency} ${priced.raw ?? priced.amount}` : '';
  // A page that has no picture can still say what it costs and whether it is there.
  if (!image && !price && stock === undefined) return null;
  return {
    ...(image ? { imageUrl: image } : {}),
    ...(price ? { price } : {}),
    ...(name ? { name } : {}),
    ...(stock !== undefined ? { inStock: stock } : {}),
  };
}

/** Fetch HTML only from the exact HTTPS search-result URL. Never follow a
 * cross-host redirect, cap bytes/time, and treat every returned field as untrusted. */
export async function fetchProductMetadata(pageUrl: string, signal?: AbortSignal): Promise<ProductMetadata | null> {
  const safe = validHttpsUrl(pageUrl);
  if (!safe || signal?.aborted || typeof XMLHttpRequest === 'undefined') return null;
  return new Promise((resolve) => {
    const xhr = new XMLHttpRequest();
    let settled = false;
    let timer: ReturnType<typeof setTimeout>;
    const finish = (value: ProductMetadata | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal?.removeEventListener('abort', abort);
      resolve(value);
    };
    const abort = () => { try { xhr.abort(); } catch { /* already complete */ } finish(null); };
    timer = setTimeout(abort, 4500);
    signal?.addEventListener('abort', abort, { once: true });
    try {
      xhr.open('GET', safe, true);
      xhr.timeout = 4500;
      xhr.setRequestHeader('Accept', 'text/html,application/xhtml+xml');
      xhr.onprogress = () => {
        try { if (xhr.responseText.length > 1_000_000) abort(); } catch { abort(); }
      };
      xhr.onerror = () => finish(null);
      xhr.ontimeout = () => finish(null);
      xhr.onabort = () => finish(null);
      xhr.onreadystatechange = () => {
        if (xhr.readyState !== 4 || settled) return;
        try {
          const finalUrl = validHttpsUrl(xhr.responseURL);
          const finalPage = finalUrl ? new URL(finalUrl) : null;
          const requestedPage = new URL(safe);
          const samePage = Boolean(finalPage && finalPage.hostname.toLowerCase() === requestedPage.hostname.toLowerCase() &&
            finalPage.pathname === requestedPage.pathname && finalPage.search === requestedPage.search);
          const contentType = xhr.getResponseHeader('content-type') ?? '';
          if (xhr.status < 200 || xhr.status >= 300 || !samePage ||
              !/^text\/html\b|^application\/xhtml\+xml\b/i.test(contentType) || xhr.responseText.length > 1_000_000) {
            finish(null);
            return;
          }
          finish(parseProductMetadata(xhr.responseText, safe));
        } catch { finish(null); }
      };
      xhr.send();
    } catch { finish(null); }
  });
}

