import 'fake-indexeddb/auto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  findNameElement,
  fold,
  K_PRODUCT_CAP,
  kGate,
  mountKButtons,
  nextPlan,
  productKey,
  productPlans,
  readJsonLd,
} from '../src/page/kbutton';
import { rememberedKeys, rememberProduct, readRemembered } from '../src/storage/remembered';
import { idbPut } from '../src/storage/idb';

const MAIN_TITLE = 'Bosch WGK252Z0TR Serie 6 Waschmaschine Frontlader 10 kg';
const MAIN_URL = 'https://www.mediamarkt.de/de/product/_bosch-wgk252z0tr-1234567.html';

function fixtures(name: string): unknown[] {
  const parsed = JSON.parse(readFileSync(join(process.cwd(), 'tests', 'fixtures', name), 'utf8')) as unknown;
  return Array.isArray(parsed) ? parsed : [parsed];
}

function productPage(): HTMLElement {
  const script = document.createElement('script');
  script.type = 'application/ld+json';
  script.textContent = JSON.stringify(fixtures('mediamarkt-product.json'));
  document.head.append(script);
  const main = document.createElement('main');
  main.innerHTML = `<h1>${MAIN_TITLE}</h1>`;
  document.body.append(main);
  return main;
}

function listing(count: number): void {
  const items = Array.from({ length: count }, (_, index) => ({
    '@type': 'ListItem',
    position: index + 1,
    item: { '@type': 'Product', name: `Testkamera ${index + 1}`, url: `https://www.idealo.de/preisvergleich/OffersOfProduct/${index + 1}.html` },
  }));
  const script = document.createElement('script');
  script.type = 'application/ld+json';
  script.textContent = JSON.stringify({ '@type': 'ItemList', itemListElement: items });
  document.head.append(script);
  const list = document.createElement('ul');
  list.innerHTML = Array.from({ length: count }, (_, index) => `<li><a href="https://www.idealo.de/preisvergleich/OffersOfProduct/${index + 1}.html">Testkamera ${index + 1}</a></li>`).join('');
  document.body.append(list);
}

function settle(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

describe('the K beside a product name', () => {
  let watcher: ReturnType<typeof mountKButtons> | null = null;

  beforeEach(() => {
    document.head.innerHTML = '';
    document.body.innerHTML = '';
  });

  afterEach(() => {
    watcher?.stop();
    watcher = null;
  });

  it('finds the main product name on a product page', () => {
    const main = productPage();
    const plans = productPlans(readJsonLd(document), main, location.href);
    expect(plans.map((plan) => plan.title)).toContain(MAIN_TITLE);
    const plan = nextPlan({ jsonLd: readJsonLd(document), root: main, pageUrl: location.href, placed: new Set(), cap: K_PRODUCT_CAP });
    expect(plan.kind).toBe('button');
    if (plan.kind !== 'button') return;
    expect(plan.element.tagName).toBe('H1');
    expect(plan.product.host).toBe('mediamarkt.de');
    expect(plan.product.currency).toBe('EUR');
  });

  it('places one button per listing card and stops at the cap', () => {
    listing(K_PRODUCT_CAP + 10);
    watcher = mountKButtons({ host: 'idealo.de', language: 'en', remembered: new Set(), remember: () => undefined });
    const placed = Array.from(document.querySelectorAll('[data-kriko-k]'));
    expect(placed.length).toBe(K_PRODUCT_CAP);
    expect(new Set(placed.map((node) => node.getAttribute('data-kriko-k'))).size).toBe(K_PRODUCT_CAP);
    for (const node of placed) {
      expect(node.parentElement?.tagName).toBe('LI');
      expect(node.previousElementSibling?.tagName).toBe('A');
    }
    watcher.stop();
    expect(document.querySelectorAll('[data-kriko-k]').length).toBe(0);
  });

  it('adds the cards an infinite scroll brings, never repeating a name', async () => {
    listing(2);
    watcher = mountKButtons({ host: 'idealo.de', language: 'en', remembered: new Set(), remember: () => undefined });
    expect(document.querySelectorAll('[data-kriko-k]').length).toBe(2);
    document.querySelector('script[type="application/ld+json"]')!.textContent = JSON.stringify({
      '@type': 'ItemList',
      itemListElement: [1, 2, 3].map((n) => ({
        '@type': 'ListItem',
        position: n,
        item: { '@type': 'Product', name: `Testkamera ${n}`, url: `https://www.idealo.de/preisvergleich/OffersOfProduct/${n}.html` },
      })),
    });
    document.querySelector('ul')!.insertAdjacentHTML('beforeend', '<li><a href="https://www.idealo.de/preisvergleich/OffersOfProduct/3.html">Testkamera 3</a></li>');
    await vi.waitFor(() => expect(document.querySelectorAll('[data-kriko-k]').length).toBe(3));
    expect(new Set(Array.from(document.querySelectorAll('[data-kriko-k]')).map((node) => node.getAttribute('data-kriko-k'))).size).toBe(3);
  });

  it('a press saves the product once and fills the button', async () => {
    productPage();
    const remember = vi.fn(async (_product: { title: string; key: string }) => undefined);
    watcher = mountKButtons({ host: 'mediamarkt.de', language: 'en', remembered: new Set(), remember });
    const host = document.querySelector<HTMLElement>('[data-kriko-k]')!;
    const button = host.shadowRoot!.querySelector<HTMLButtonElement>('.k')!;
    expect(button.getAttribute('aria-label')).toBe(`Check with Kriko: ${MAIN_TITLE}`);
    expect(button.getAttribute('aria-pressed')).toBe('false');
    button.click();
    await vi.waitFor(() => expect(button.getAttribute('aria-pressed')).toBe('true'));
    expect(remember).toHaveBeenCalledTimes(1);
    expect(remember.mock.calls[0][0]).toMatchObject({ title: MAIN_TITLE, key: productKey(MAIN_TITLE, MAIN_URL) });
    button.click();
    await settle();
    expect(remember).toHaveBeenCalledTimes(1);
  });

  it('a remembered product starts filled', () => {
    productPage();
    const remembered = new Set([productKey(MAIN_TITLE, MAIN_URL)]);
    watcher = mountKButtons({ host: 'mediamarkt.de', language: 'en', remembered, remember: () => undefined });
    const button = document.querySelector('[data-kriko-k]')!.shadowRoot!.querySelector('button');
    expect(button?.getAttribute('aria-pressed')).toBe('true');
  });

  it('stops placing once the page is no longer allowed', () => {
    productPage();
    let allowed = true;
    watcher = mountKButtons({ host: 'mediamarkt.de', language: 'en', remembered: new Set(), remember: () => undefined, isAllowed: () => allowed });
    expect(document.querySelectorAll('[data-kriko-k]').length).toBe(1);
    allowed = false;
    document.querySelector('[data-kriko-k]')?.remove();
    watcher.refresh();
    expect(document.querySelectorAll('[data-kriko-k]').length).toBe(0);
  });
});

describe('where the K may appear', () => {
  const settings = { global: true, anySite: false, sitesOff: [] as string[] };

  it('follows the nudge switch, the any-site switch and the per-site dismiss', () => {
    expect(kGate(settings, 'example.com', false)).toBe('off');
    expect(kGate({ ...settings, anySite: true }, 'example.com', false)).toBe('on');
    expect(kGate(settings, 'trendyol.com', true)).toBe('on');
    expect(kGate({ ...settings, global: false }, 'trendyol.com', true)).toBe('off');
    expect(kGate({ ...settings, sitesOff: ['www.trendyol.com'] }, 'trendyol.com', true)).toBe('dismissed');
    expect(kGate(settings, '', true)).toBeNull();
  });
});

describe('product keys', () => {
  it('folds Turkish letters and spacing', () => {
    expect(fold('Şarjlı Süpürge  ÇOK İyi')).toBe('sarjli supurge cok iyi');
    expect(productKey('Şarjlı Süpürge', 'https://example.com/p/1')).toBe(productKey('sarjli  supurge', 'https://example.com/p/2'));
  });

  it('falls back to the address for an unnamed product', () => {
    expect(productKey('', 'https://example.com/p/abc')).toBe('example.com/p/abc');
  });

  it('uses the page address for a product block without its own url', () => {
    const root = document.createElement('main');
    const plans = productPlans([{ '@type': 'Product', name: 'Silent Kimlik' }], root, 'https://shop.example.com/x');
    expect(plans[0].url).toBe('https://shop.example.com/x');
    expect(findNameElement(root, plans[0])).toBeNull();
  });
});

describe('the remembered products', () => {
  it('moves a second press to the front instead of duplicating it', async () => {
    await idbPut('kv', 'kriko.remember.v1', []);
    const row = { key: 'a', title: 'Fırın A', url: 'https://a.example/p', host: 'a.example', price: '', currency: '', brand: '' };
    await rememberProduct(row);
    await rememberProduct({ ...row, key: 'b', title: 'Fırın B', url: 'https://b.example/p', host: 'b.example' });
    await rememberProduct(row);
    const rows = await readRemembered();
    expect(rows.map((entry) => entry.key)).toEqual(['a', 'b']);
    expect(await rememberedKeys()).toEqual(new Set(['a', 'b']));
  });
});
