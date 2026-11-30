/**
 * The K beside a product name: take the product from a page the reader can see,
 * and decide where one button goes.
 *
 * Detection is local and reads no network: JSON-LD `Product`/`Offer` nodes and
 * product links give the names, and each name is matched against the text the
 * page already shows. Nothing here touches the network, so the same pass runs
 * on a product page and on every card of a listing.
 */

export const K_PRODUCT_CAP = 60;
const MIN_NAME = 3;

export interface KProduct {
  title: string;
  url: string;
  host: string;
  price: string;
  currency: string;
  brand: string;
}

export interface KPlanItem {
  key: string;
  title: string;
  url: string;
  price: string;
  currency: string;
  brand: string;
  host: string;
}

export type KPlan =
  | { kind: 'button'; product: KPlanItem; element: HTMLElement }
  | { kind: 'full' }
  | { kind: 'none' };

export interface KNudgeSettings {
  global: boolean;
  anySite: boolean;
  sitesOff: readonly string[];
}

export function fold(value: string): string {
  return value
    .toLocaleLowerCase('en')
    .replace(/[ıİ]/g, 'i')
    .replace(/[şŞ]/g, 's')
    .replace(/[ğĞ]/g, 'g')
    .replace(/[üÜ]/g, 'u')
    .replace(/[öÖ]/g, 'o')
    .replace(/[çÇ]/g, 'c')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

export function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

export function productKey(title: string, url: string): string {
  const name = fold(title);
  if (name.length >= MIN_NAME) return name;
  try {
    const parsed = new URL(url);
    return `${parsed.hostname}${parsed.pathname}`;
  } catch {
    return name || title.trim();
  }
}

export function isSameSite(url: string, host: string): boolean {
  const parsed = hostOf(url);
  const bare = host.toLowerCase().replace(/^www\./, '');
  return Boolean(parsed) && (parsed === bare || parsed.endsWith(`.${bare}`));
}

/** `null` when the page has been told to leave Kriko alone. */
export function kGate(settings: KNudgeSettings, host: string, retailer: boolean): 'on' | 'off' | 'dismissed' | null {
  if (!host) return null;
  if (!settings.global) return 'off';
  if (settings.sitesOff.some((site) => hostOf(`https://${site}`) === host.toLowerCase())) return 'dismissed';
  return settings.anySite || retailer ? 'on' : 'off';
}

export function readJsonLd(root: ParentNode): unknown[] {
  const blocks: unknown[] = [];
  for (const script of Array.from(root.querySelectorAll('script[type="application/ld+json"]'))) {
    const text = (script.textContent ?? '').trim();
    if (!text) continue;
    try {
      blocks.push(JSON.parse(text));
    } catch {
      // A malformed block is the page's problem; other blocks may still parse.
    }
  }
  return blocks;
}

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

function textOf(value: unknown): string {
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  if (Array.isArray(value)) return textOf(value[0]);
  const node = record(value);
  return node ? textOf(node.name) || textOf(node.value) || textOf(node['@id']) : '';
}

function hasType(node: Record<string, unknown>, name: string): boolean {
  const raw = node['@type'];
  const list = Array.isArray(raw) ? raw : [raw];
  return list.some((type) => typeof type === 'string' && type.toLowerCase() === name.toLowerCase());
}

function walk(value: unknown, out: Record<string, unknown>[]): void {
  if (Array.isArray(value)) {
    for (const item of value) walk(item, out);
    return;
  }
  const node = record(value);
  if (!node) return;
  out.push(node);
  for (const nested of [node['@graph'], node.mainEntity, node.itemListElement, node.item]) {
    if (nested !== undefined) walk(nested, out);
  }
}

function offerOf(node: Record<string, unknown>): Record<string, unknown> | null {
  const offers = Array.isArray(node.offers) ? node.offers : [node.offers];
  for (const raw of offers) {
    const offer = record(raw);
    if (!offer) continue;
    if (hasType(offer, 'Offer') || offer.price !== undefined || offer.lowPrice !== undefined) return offer;
    const nested = record(offer.offers);
    if (nested) return nested;
  }
  return null;
}

function productOf(node: Record<string, unknown>): KProduct | null {
  if (!hasType(node, 'Product') && !hasType(node, 'ProductGroup') && !hasType(node, 'IndividualProduct')) return null;
  const title = textOf(node.name) || textOf(node.headline);
  if (!title) return null;
  const offer = offerOf(node);
  const url = textOf(node.url) || textOf(offer?.url);
  const low = textOf(offer?.lowPrice);
  const high = textOf(offer?.highPrice);
  return {
    title,
    url,
    host: hostOf(url),
    price: textOf(offer?.price) || (low ? (high && high !== low ? `${low}–${high}` : low) : ''),
    currency: textOf(offer?.priceCurrency).toUpperCase(),
    brand: textOf(node.brand) || textOf(node.manufacturer),
  };
}

const PRODUCT_LINK = /(\/(p|dp|product|urun|product-detail|itm)\/|-p-|\.html$)/i;

/**
 * Every product shape on the page: JSON-LD `Product` nodes, item lists, and
 * product links, in document order. A JSON-LD product without its own URL takes
 * the page address.
 */
export function productPlans(jsonLd: readonly unknown[], root: ParentNode, pageUrl: string): KProduct[] {
  const nodes: Record<string, unknown>[] = [];
  for (const value of jsonLd) walk(value, nodes);
  const found: KProduct[] = [];
  const seen = new Set<string>();
  const push = (product: KProduct) => {
    if (product.title.length < MIN_NAME) return;
    const key = productKey(product.title, product.url);
    if (seen.has(key)) return;
    seen.add(key);
    found.push(product);
  };
  for (const node of nodes) {
    if (hasType(node, 'ItemList')) {
      const elements = node.itemListElement;
      for (const raw of Array.isArray(elements) ? elements : [elements]) {
        const entry = record(raw);
        const item = entry ? record(entry.item) ?? entry : null;
        const title = item ? textOf(item.name) : '';
        const url = item ? textOf(item.url) || textOf(item['@id']) : '';
        if (title && url) push({ title, url, host: hostOf(url), price: '', currency: '', brand: '' });
      }
      continue;
    }
    const product = productOf(node);
    if (!product) continue;
    const url = product.url || pageUrl;
    push({ ...product, url, host: product.host || hostOf(url) });
  }
  for (const anchor of Array.from(root.querySelectorAll<HTMLAnchorElement>('a[href]'))) {
    const href = anchor.getAttribute('href') ?? '';
    if (!PRODUCT_LINK.test(href)) continue;
    const title = (anchor.getAttribute('title') || anchor.textContent || '').replace(/\s+/g, ' ').trim();
    if (title.length < MIN_NAME || title.length > 300) continue;
    let url: string;
    try {
      url = new URL(href, anchor.baseURI || pageUrl).toString();
    } catch {
      continue;
    }
    push({ title, url, host: hostOf(url), price: '', currency: '', brand: '' });
  }
  return found;
}

function words(value: string): string[] {
  return fold(value).split(' ').filter((word) => word.length > 1);
}

/** The element whose own text is closest to one product name, inside `scope`. */
export function findNameElement(scope: ParentNode, product: KProduct): HTMLElement | null {
  const name = fold(product.title);
  const wanted = words(product.title);
  if (!name || !wanted.length) return null;
  let best: { element: HTMLElement; score: number } | null = null;
  for (const element of Array.from(scope.querySelectorAll<HTMLElement>('a,h1,h2,h3,h4,[itemprop="name"],[data-testid*="name" i]'))) {
    if (element.closest('[data-kriko-k]')) continue;
    const own = fold((element.textContent ?? '').replace(/\s+/g, ' ').slice(0, 400));
    if (!own) continue;
    if (own === name) return element;
    const hits = wanted.filter((word) => own.includes(word)).length;
    if (hits / wanted.length < 0.7) continue;
    const score = Math.abs(own.length - name.length);
    if (!best || score < best.score) best = { element, score };
  }
  if (best) return best.element;
  const own = fold(((scope as HTMLElement).textContent ?? '').replace(/\s+/g, ' '));
  return own.includes(name) && scope instanceof HTMLElement ? scope : null;
}

/** The card around a name: a list item, a product card, a link, or the name. */
export function cardOf(element: HTMLElement): HTMLElement {
  return (
    element.closest<HTMLElement>('li,[role="listitem"],[data-testid*="product" i],[class*="product-card" i]')
    ?? element.closest<HTMLElement>('a')
    ?? element
  );
}

export interface KScanInput {
  jsonLd: readonly unknown[];
  root: ParentNode;
  pageUrl: string;
  /** Keys already placed, already pressed, or that found no element. */
  placed: ReadonlySet<string>;
  cap: number;
}

/** Where the next button goes, or why this pass places none. */
export function nextPlan(input: KScanInput): KPlan {
  if (input.placed.size >= input.cap) return { kind: 'full' };
  const targets: Array<{ product: KProduct; element: HTMLElement }> = [];
  for (const product of productPlans(input.jsonLd, input.root, input.pageUrl)) {
    const key = productKey(product.title, product.url);
    if (input.placed.has(key)) continue;
    const element = findNameElement(input.root, product);
    if (!element) continue;
    targets.push({ product, element });
  }
  const next = targets[0];
  if (!next) return { kind: 'none' };
  return {
    kind: 'button',
    product: {
      key: productKey(next.product.title, next.product.url),
      ...next.product,
    },
    element: next.element,
  };
}

type Language = 'en' | 'tr';

const TILE = '<svg viewBox="0 0 32 32" width="20" height="20" aria-hidden="true"><defs><linearGradient id="kriko-k-bag" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#9AAEEF"/><stop offset="1" stop-color="#4F68C0"/></linearGradient></defs><path d="M10 12 V8.5 a6 6 0 0 1 12 0 V12" fill="none" stroke="url(#kriko-k-bag)" stroke-width="3" stroke-linecap="round"/><rect x="2" y="10" width="28" height="20" rx="5" fill="url(#kriko-k-bag)"/><g stroke="#fff" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" fill="none"><path d="M12 15 V25"/><path d="M21 15 L13.5 20.5"/><path d="M16 19 L21.5 25"/></g></svg>';

const K_STYLE = `
  :host { all: initial; display: inline-flex; }
  .k {
    box-sizing: border-box; width: 24px; height: 24px; padding: 2px; flex: none;
    display: inline-flex; align-items: center; justify-content: center;
    border: 1px solid rgba(11,16,32,.22); border-radius: 7px; background: #F4F3EE;
    cursor: pointer; vertical-align: middle;
    box-shadow: 0 1px 3px rgba(0,0,0,.18);
  }
  .k:hover { background: #FFFFFF; }
  .k:focus-visible { outline: 2px solid #FFC27A; outline-offset: 2px; }
  .k[aria-busy="true"] { opacity: .6; cursor: progress; }
  .k svg { display: block; }
  [data-saved] .k { border-color: #0B1020; }
`;

export function createKButton(
  product: KPlanItem,
  language: Language,
  onPress: () => void,
  saved = false,
  css = '',
): HTMLElement {
  const tr = language === 'tr';
  const host = document.createElement('span');
  host.dataset.krikoK = product.key;
  host.style.cssText = 'display:inline-flex;align-items:center;margin:0 0 0 6px;padding:0;vertical-align:middle;';
  const shadow = host.attachShadow({ mode: 'open' });
  const style = document.createElement('style');
  style.textContent = K_STYLE + css;
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'k';
  button.innerHTML = TILE;
  const name = product.title.slice(0, 120);
  button.setAttribute('aria-label', tr ? `Kriko ile kontrol et: ${name}` : `Check with Kriko: ${name}`);
  button.title = tr ? 'Kontrol et ve hatırla' : 'Check and remember';
  button.addEventListener('click', (event) => {
    event.preventDefault();
    event.stopPropagation();
    onPress();
  });
  shadow.append(style, button);
  markKButton(host, saved);
  return host;
}

export function markKButton(host: HTMLElement, saved: boolean, label?: string): void {
  const button = host.shadowRoot?.querySelector<HTMLButtonElement>('.k');
  if (!button) return;
  button.removeAttribute('aria-busy');
  if (saved) button.setAttribute('data-saved', '1');
  else button.removeAttribute('data-saved');
  button.setAttribute('aria-pressed', saved ? 'true' : 'false');
  if (label) button.setAttribute('aria-label', label);
}

export interface KMountOptions {
  host: string;
  language: Language;
  cap?: number;
  root?: ParentNode;
  remember: (product: KPlanItem) => void | Promise<unknown>;
  /** Keys already in the reader's memory when the page loaded. */
  remembered: Set<string>;
  isAllowed?: () => boolean;
  /** What a press must do first: open the panel on this exact product. */
  onPress?: (product: KPlanItem) => void;
  /** The page's own K rules (the fill state) come from here. */
  css?: string;
}

export interface KWatcher {
  stop(): void;
  refresh(): void;
}

/**
 * Places one button at a time, each before the next observer pass. The page is
 * never laid out differently: a button is a shadow host inserted after the
 * name element, and `display:inline` hosts leave the flow intact.
 */
export function mountKButtons(options: KMountOptions): KWatcher {
  const root = options.root ?? document;
  const cap = options.cap ?? K_PRODUCT_CAP;
  const placed = new Set<string>();
  const pressed = new Set<string>();
  const missing = new Set<string>();
  const intervals: number[] = [];
  let stopped = false;
  let running = false;
  let queued = false;

  const press = async (product: KPlanItem) => {
    if (pressed.has(product.key)) return;
    pressed.add(product.key);
    options.onPress?.(product);
    const hosts = Array.from(root.querySelectorAll<HTMLElement>('[data-kriko-k]')).filter((host) => host.dataset.krikoK === product.key);
    for (const host of hosts) host.shadowRoot?.querySelector('.k')?.setAttribute('aria-busy', 'true');
    const saved = options.language === 'tr' ? 'Kriko ile kontrol edildi ve hatırlandı' : 'Checked with Kriko and remembered';
    try {
      await options.remember(product);
    } catch {
      pressed.delete(product.key);
    }
    for (const host of hosts) {
      markKButton(host, true, `${saved}: ${product.title.slice(0, 120)}`);
    }
  };

  const pass = () => {
    if (stopped || !(options.isAllowed?.() ?? true)) return;
    const pageUrl = document.location?.href ?? '';
    const connected = new Set(Array.from(root.querySelectorAll<HTMLElement>('[data-kriko-k]')).map((host) => host.dataset.krikoK ?? ''));
    for (const key of placed) if (!connected.has(key)) placed.delete(key);
    const jsonLd = readJsonLd(root);
    const inserted: HTMLElement[] = [];
    while (true) {
      const plan = nextPlan({
        jsonLd,
        root,
        pageUrl,
        placed: new Set([...placed, ...pressed, ...missing]),
        cap,
      });
      if (plan.kind !== 'button') {
        for (const product of productPlans(jsonLd, root, pageUrl)) missing.add(productKey(product.title, product.url));
        return;
      }
      placed.add(plan.product.key);
      const product = plan.product;
      const host = createKButton(product, options.language, () => void press(product), pressed.has(product.key) || options.remembered.has(product.key));
      cardOf(plan.element).insertAdjacentElement('afterend', host);
      inserted.push(host);
      if (placed.size >= cap) break;
    }
    for (const host of inserted) if (!host.isConnected) placed.delete(host.dataset.krikoK ?? '');
  };

  const run = () => {
    if (stopped) return;
    if (running) {
      queued = true;
      return;
    }
    running = true;
    try {
      pass();
    } finally {
      running = false;
      if (queued) {
        queued = false;
        run();
      }
    }
  };

  let timer: ReturnType<typeof setTimeout> | null = null;
  const observer = new MutationObserver(() => {
    if (timer) return;
    timer = setTimeout(() => {
      timer = null;
      run();
    }, 120);
  });
  if (!stopped) {
    run();
    observer.observe(root, { childList: true, subtree: true, characterData: true });
    intervals.push(window.setInterval(run, document.visibilityState === 'hidden' ? 4000 : 1200));
  }

  return {
    stop() {
      stopped = true;
      observer.disconnect();
      if (timer) clearTimeout(timer);
      for (const id of intervals) clearInterval(id);
      intervals.length = 0;
      for (const host of Array.from(root.querySelectorAll('[data-kriko-k]'))) host.remove();
    },
    refresh: run,
  };
}
