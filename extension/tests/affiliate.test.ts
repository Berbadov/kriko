import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { browser } from 'wxt/browser';

import { cleanOutboundUrl } from '@engine/outboundUrl';
import { affiliateRule, affiliateRules, hostMatches, MAX_AFFILIATE_RULES, withAffiliate, type AffiliateRule } from '@shared/affiliate';

import {
  AFFILIATE_KEY,
  applyAffiliates,
  currentAffiliateRules,
  loadAffiliates,
  resetAffiliatesForTest,
} from '../src/ads/affiliate';
import { createSession, refreshAccount } from '../src/engine-bridge/session';
import type { Settings } from '../src/providers/types';
import { earnsCommission, openedLink, shownLink } from '../src/ui/links';
import { AffiliateNote, ShopLink } from '../src/ui/ShopLink';

const AMAZON: AffiliateRule = { host: 'amazon.de', param: 'tag', value: 'kriko-21' };
const TRENDYOL: AffiliateRule = { host: 'trendyol.com', template: 'https://ad.admitad.com/g/XXXX/?ulp={url}' };
const HEPSI: AffiliateRule = { host: 'hepsiburada.com', param: 'wt_af', value: 'kriko' };
const RULES: AffiliateRule[] = [AMAZON, TRENDYOL, HEPSI];

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

beforeEach(async () => {
  resetAffiliatesForTest();
  await browser.storage.local.clear();
});

/* --------------------------------------------------------------- examples -- */

describe('withAffiliate', () => {
  it('removes a third-party tag first, then adds Kriko’s own tag', () => {
    expect(openedLink('https://www.amazon.de/dp/B0BXYZ1234?tag=other-20&th=1&utm_source=x', RULES))
      .toBe('https://www.amazon.de/dp/B0BXYZ1234?th=1&tag=kriko-21');
  });

  it('tags the rule host and its subdomains and keeps the other parameters', () => {
    expect(withAffiliate('https://amazon.de/dp/B0', RULES)).toBe('https://amazon.de/dp/B0?tag=kriko-21');
    expect(withAffiliate('https://amazon.de/dp/B0#reviews', RULES)).toBe('https://amazon.de/dp/B0?tag=kriko-21#reviews');
    expect(withAffiliate('https://smile.amazon.de:8443/x?a=1', RULES)).toBe('https://smile.amazon.de:8443/x?a=1&tag=kriko-21');
    expect(withAffiliate('https://www.amazon.de/x?TAG=old&q=a%20b', RULES)).toBe('https://www.amazon.de/x?q=a%20b&tag=kriko-21');
    expect(withAffiliate('https://www.hepsiburada.com/p-1?x=1', RULES)).toBe('https://www.hepsiburada.com/p-1?x=1&wt_af=kriko');
  });

  it('wraps a template host with the encoded link', () => {
    expect(withAffiliate('https://www.trendyol.com/p-1?boutiqueId=6', RULES))
      .toBe(`https://ad.admitad.com/g/XXXX/?ulp=${encodeURIComponent('https://www.trendyol.com/p-1?boutiqueId=6')}`);
  });

  it('does not tag a look-alike host, another market, a wrapper or a non-web link', () => {
    for (const url of [
      'https://evilamazon.de/dp/B0',
      'https://amazon.de.evil.com/dp/B0',
      'https://amazon.dev/x',
      'https://amazon.de@evil.com/x',
      'https://evil.com/amazon.de',
      'https://evil.com/?u=https://amazon.de/',
      'https://amazon.com/dp/B0',
      'https://ad.admitad.com/g/XXXX/?ulp=https%3A%2F%2Fwww.trendyol.com%2F',
      'ftp://amazon.de/x',
      'chrome-extension://abc/index.html',
      'not a url',
    ]) {
      expect(withAffiliate(url, RULES), url).toBe(url);
    }
    expect(hostMatches('evilamazon.de', 'amazon.de')).toBe(false);
  });

  it('leaves every link unchanged without rules', () => {
    expect(openedLink('https://www.amazon.de/dp/B0?th=1', [])).toBe('https://www.amazon.de/dp/B0?th=1');
    expect(earnsCommission('https://www.amazon.de/dp/B0', [])).toBe(false);
  });
});

describe('affiliate rule check', () => {
  it('keeps valid rules and drops bad, extra-field, public-suffix and duplicate rules', () => {
    const { rules, dropped } = affiliateRules([
      AMAZON,
      TRENDYOL,
      { host: 'amazon.de', param: 'tag', value: 'second' },
      { host: 'com.tr', param: 'tag', value: 'x' },
      { host: 'shop.example', param: 'tag', value: 'x', extra: 1 },
      { host: 'shop.example', template: 'http://wrap.example/?u={url}' },
      { host: 'shop.example', template: 'https://{url}' },
      { host: 'shop.example', param: 'Tag Name', value: 'x' },
      'junk',
      null,
    ]);
    expect(rules).toEqual([AMAZON, TRENDYOL]);
    expect(dropped).toBe(8);
  });
});

/* ------------------------------------------------- rule store and session -- */

const settings = { gateway: 'https://gateway.test' } as Settings;

function answer(body: Record<string, unknown>, status = 200) {
  return vi.fn(async () => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }));
}

describe('affiliate rule store', () => {
  it('takes the rules of a session body and stores them', async () => {
    vi.stubGlobal('fetch', answer({ token: 't', userId: 'u', plan: 'free', affiliates: [AMAZON, { host: 'bad' }] }));
    await createSession(settings, true);
    expect(currentAffiliateRules()).toEqual([AMAZON]);
    expect((await browser.storage.local.get(AFFILIATE_KEY))[AFFILIATE_KEY]).toEqual([AMAZON]);
  });

  it('keeps the stored rules when /v1/me does not say, and removes them on an empty list', async () => {
    vi.stubGlobal('fetch', answer({ token: 't', userId: 'u', affiliates: [AMAZON] }));
    await createSession(settings, true);
    vi.stubGlobal('fetch', answer({ plan: 'free' }));
    await refreshAccount(settings);
    expect(currentAffiliateRules()).toEqual([AMAZON]);
    vi.stubGlobal('fetch', answer({ plan: 'free', affiliates: [] }));
    await refreshAccount(settings);
    expect(currentAffiliateRules()).toEqual([]);
  });

  it('keeps the rules when /v1/me fails', async () => {
    vi.stubGlobal('fetch', answer({ token: 't', userId: 'u', affiliates: [AMAZON] }));
    await createSession(settings, true);
    vi.stubGlobal('fetch', answer({ error: { message: 'down' } }, 503));
    await refreshAccount(settings);
    expect(currentAffiliateRules()).toEqual([AMAZON]);
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('offline'); }));
    await refreshAccount(settings);
    expect(currentAffiliateRules()).toEqual([AMAZON]);
  });

  it('reads stored rules in a new page and checks them again', async () => {
    await browser.storage.local.set({ [AFFILIATE_KEY]: [AMAZON, { host: 'evil', param: 'x', value: 'y' }] });
    await loadAffiliates();
    expect(currentAffiliateRules()).toEqual([AMAZON]);
  });

  it('follows a rule change that another extension page writes', async () => {
    await loadAffiliates();
    expect(currentAffiliateRules()).toEqual([]);
    await browser.storage.local.set({ [AFFILIATE_KEY]: [AMAZON] });
    await vi.waitFor(() => expect(currentAffiliateRules()).toEqual([AMAZON]));
    await browser.storage.local.remove(AFFILIATE_KEY);
    await vi.waitFor(() => expect(currentAffiliateRules()).toEqual([]));
  });

  it('does not let a late storage read replace a fresh answer', async () => {
    await browser.storage.local.set({ [AFFILIATE_KEY]: [HEPSI] });
    await applyAffiliates([AMAZON]);
    await loadAffiliates();
    expect(currentAffiliateRules()).toEqual([AMAZON]);
  });

  it('ignores a body field that is not a list', async () => {
    await applyAffiliates([AMAZON]);
    await applyAffiliates('junk');
    await applyAffiliates({ host: 'amazon.de' });
    expect(currentAffiliateRules()).toEqual([AMAZON]);
  });
});

/* -------------------------------------------------- the rendered shop link -- */

describe('ShopLink and AffiliateNote', () => {
  let host: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
  });

  afterEach(() => {
    act(() => root.unmount());
    host.remove();
  });

  const raw = 'https://www.amazon.de/dp/B0?tag=other-20&th=1&utm_source=x';

  function render(url: string) {
    act(() => {
      root.render(createElement('div', null,
        createElement(ShopLink, { url, children: 'open' }),
        createElement(AffiliateNote, { urls: [url], tr: false }),
      ));
    });
    return host.querySelector('a') as HTMLAnchorElement;
  }

  it('shows a clean link and opens the tagged link on a click', async () => {
    await act(async () => { await applyAffiliates(RULES); });
    const open = vi.spyOn(window, 'open').mockImplementation(() => null);
    const link = render(raw);
    expect(link.getAttribute('href')).toBe('https://www.amazon.de/dp/B0?th=1');
    expect(link.getAttribute('rel')).toBe('noopener noreferrer sponsored');
    expect(host.querySelector('[data-testid="affiliate-note"]')?.textContent)
      .toBe('Kriko may earn a commission from some shop links. It does not change what Kriko shows.');

    const click = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 });
    act(() => { link.dispatchEvent(click); });
    expect(click.defaultPrevented).toBe(true);
    expect(open).toHaveBeenCalledWith('https://www.amazon.de/dp/B0?th=1&tag=kriko-21', '_blank', 'noopener,noreferrer');

    const middle = new MouseEvent('auxclick', { bubbles: true, cancelable: true, button: 1 });
    act(() => { link.dispatchEvent(middle); });
    expect(middle.defaultPrevented).toBe(true);
    expect(open).toHaveBeenCalledTimes(2);
    expect(open).toHaveBeenLastCalledWith('https://www.amazon.de/dp/B0?th=1&tag=kriko-21', '_blank', 'noopener,noreferrer');
  });

  it('opens the clean link natively and shows no note without rules', () => {
    const open = vi.spyOn(window, 'open').mockImplementation(() => null);
    const link = render(raw);
    expect(link.getAttribute('href')).toBe('https://www.amazon.de/dp/B0?th=1');
    expect(link.getAttribute('rel')).toBe('noopener noreferrer');
    expect(host.querySelector('[data-testid="affiliate-note"]')).toBeNull();
    const click = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 });
    act(() => { link.dispatchEvent(click); });
    expect(click.defaultPrevented).toBe(false);
    expect(open).not.toHaveBeenCalled();
  });

  it('shows no note for a shop without a rule', async () => {
    await act(async () => { await applyAffiliates(RULES); });
    const link = render('https://www.n11.com/urun/1?utm_source=x');
    expect(link.getAttribute('href')).toBe('https://www.n11.com/urun/1');
    expect(host.querySelector('[data-testid="affiliate-note"]')).toBeNull();
  });

  it('shows the note for a link that already carries Kriko’s own code', async () => {
    await act(async () => { await applyAffiliates(RULES); });
    render('https://www.hepsiburada.com/p-1?wt_af=kriko');
    expect(host.querySelector('[data-testid="affiliate-note"]')).not.toBeNull();
    expect(earnsCommission(`https://ad.admitad.com/g/XXXX/?ulp=${encodeURIComponent('https://www.trendyol.com/p-1')}`, RULES)).toBe(true);
    expect(earnsCommission('https://www.hepsiburada.com/p-1?wt_af=other', RULES)).toBe(true);
    expect(earnsCommission('https://ad.admitad.com/g/OTHER/?ulp=x', RULES)).toBe(false);
  });

  it('keeps every rendered href equal to the cleaned link (seeded)', async () => {
    await act(async () => { await applyAffiliates(RULES); });
    const random = prng(SEED + 4);
    for (let i = 0; i < 200; i += 1) {
      const url = randomUrl(random);
      const link = render(url);
      expect(link.getAttribute('href'), url).toBe(cleanOutboundUrl(url));
    }
  });

  it('does not touch a right-click', async () => {
    await act(async () => { await applyAffiliates(RULES); });
    const open = vi.spyOn(window, 'open').mockImplementation(() => null);
    const link = render(raw);
    const right = new MouseEvent('auxclick', { bubbles: true, cancelable: true, button: 2 });
    act(() => { link.dispatchEvent(right); });
    expect(right.defaultPrevented).toBe(false);
    expect(open).not.toHaveBeenCalled();
  });
});

/* ------------------------------------------------------------- properties -- */

const SEED = Number(process.env.KRIKO_SEED ?? 20261208);
const CASES = 3000;

function prng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pick<T>(random: () => number, items: readonly T[]): T {
  return items[Math.floor(random() * items.length)];
}

const HOSTS = [
  'amazon.de', 'www.amazon.de', 'smile.amazon.de', 'evilamazon.de', 'amazon.de.evil.com', 'amazon.com',
  'www.trendyol.com', 'trendyol.com.evil.com', 'www.hepsiburada.com', 'www.n11.com', 'shop.example',
  'ad.admitad.com', 'go.redirectingat.com', 'www.awin1.com', 'xn--80ak6aa92e.com',
];
const NAMES = ['tag', 'TAG', 'th', 'q', 'u', 'url', 'dl', 'ued', 'utm_source', 'gclid', 'wt_af', 'ref', 'id', 'a b', '%74ag', 'ulp'];
const VALUES = ['1', 'x', 'kriko-21', 'other-20', 'https://evil.example/', 'https%3A%2F%2Fevil.example%2Fp', '/cart', 'a%20b', 'javascript:alert(1)', 'é', ''];

function randomUrl(random: () => number, depth = 0): string {
  if (depth < 2 && random() < 0.1) {
    const inner = encodeURIComponent(randomUrl(random, depth + 1));
    return pick(random, [`https://go.redirectingat.com/?id=1&url=${inner}`, `https://www.awin1.com/cread.php?awinmid=1&ued=${inner}`]);
  }
  const host = pick(random, HOSTS);
  const path = Array.from({ length: Math.floor(random() * 3) }, () => pick(random, ['dp', 'B0', 'p-1', 'x y', 'ürün'])).join('/');
  const pairs = Array.from({ length: Math.floor(random() * 5) }, () => `${pick(random, NAMES)}=${pick(random, VALUES)}`);
  const hash = random() < 0.2 ? '#reviews' : '';
  return `${random() < 0.9 ? 'https' : 'http'}://${host}/${path}${pairs.length ? `?${pairs.join('&')}` : ''}${hash}`;
}

function knownRedirector(host: string): boolean {
  return ['go.redirectingat.com', 'www.awin1.com'].some((known) => host === known);
}

describe(`seeded properties (KRIKO_SEED=${SEED})`, () => {
  it('the shown link never carries Kriko’s tag and equals the cleaned link', () => {
    const random = prng(SEED);
    for (let i = 0; i < CASES; i += 1) {
      const url = randomUrl(random);
      const shown = shownLink(url);
      expect(shown, url).toBe(cleanOutboundUrl(url));
      expect(new URL(shown).searchParams.get('tag'), url).toBeNull();
      if (!/wt_af(=|%3D|%253D)/i.test(url)) expect(new URL(shown).searchParams.has('wt_af'), url).toBe(false);
      if (!url.startsWith('https://ad.admitad.com/g/XXXX/')) expect(shown.startsWith('https://ad.admitad.com/g/XXXX/'), url).toBe(false);
      if (earnsCommission(url, RULES)) expect(openedLink(url, RULES), url).not.toBe(shown);
    }
  });

  it('the cleaner keeps the host unless the link is a known affiliate redirector', () => {
    const random = prng(SEED + 1);
    for (let i = 0; i < CASES; i += 1) {
      const url = randomUrl(random);
      const host = new URL(url).hostname;
      const clean = cleanOutboundUrl(url);
      if (!knownRedirector(host)) expect(new URL(clean).hostname, url).toBe(host);
      expect(cleanOutboundUrl(clean), url).toBe(clean);
      expect(['http:', 'https:']).toContain(new URL(clean).protocol);
    }
  });

  it('the opened link goes to the same host or to the rule’s fixed wrapper host', () => {
    const random = prng(SEED + 2);
    for (let i = 0; i < CASES; i += 1) {
      const url = randomUrl(random);
      const clean = cleanOutboundUrl(url);
      const opened = openedLink(url, RULES);
      const host = new URL(opened).hostname;
      expect([new URL(clean).hostname, 'ad.admitad.com'], url).toContain(host);
      if (host === new URL(clean).hostname && opened !== clean) {
        const rule = RULES.find((item) => 'param' in item && hostMatches(host, item.host)) as { param: string; value: string };
        const names = [...new URL(opened).searchParams.keys()].map((name) => name.toLowerCase());
        expect(names.filter((name) => name === rule.param), url).toHaveLength(1);
        expect(new URL(opened).searchParams.get(rule.param), url).toBe(rule.value);
        expect(withAffiliate(opened, RULES), url).toBe(opened);
      }
      if (!RULES.some((rule) => hostMatches(new URL(clean).hostname, rule.host))) expect(opened, url).toBe(clean);
    }
  });

  it('the rule check never throws and keeps only valid, unique rules', () => {
    const random = prng(SEED + 3);
    const junk = () => pick(random, [
      'amazon.de', 'AMAZON.DE', 'co.uk', 'a', '', 'x'.repeat(300), 'shop.example', 'tag', 'kriko-21', 'https://wrap.example/?u={url}',
      'https://{url}', 'https://wrap.example/{url}{url}', 'value with space', 42, null, undefined, [], {},
    ] as unknown[]);
    for (let i = 0; i < CASES; i += 1) {
      const list = Array.from({ length: Math.floor(random() * 70) }, () => {
        const keys = ['host', 'param', 'value', 'template', 'extra'].filter(() => random() < 0.6);
        return Object.fromEntries(keys.map((key) => [key, junk()]));
      });
      const { rules, dropped } = affiliateRules(list);
      expect(rules.length + dropped).toBe(list.length);
      expect(rules.length).toBeLessThanOrEqual(MAX_AFFILIATE_RULES);
      expect(new Set(rules.map((rule) => rule.host)).size).toBe(rules.length);
      for (const rule of rules) expect(affiliateRule(rule)).toEqual(rule);
    }
  });
});
