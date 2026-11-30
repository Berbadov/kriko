import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { sponsorEligible } from '../src/ads/eligibility';
import { fetchSponsor } from '../src/ads/provider';
import { normalizeSettings } from '../src/storage/settings';

const ad = (headline: string, extra: Partial<{ content: string; cta: string; campaignType: string; link: string; linkDomain: string }> = {}) => ({
  id: '1',
  headline,
  content: extra.content ?? '',
  cta: extra.cta ?? '',
  link: extra.link ?? 'https://server.ethicalads.io/click/1',
  linkDomain: extra.linkDomain ?? 'ethicalads.io',
  viewUrl: 'https://server.ethicalads.io/proxy/view/1',
  campaignType: extra.campaignType ?? 'paid',
});

describe('sponsor eligibility', () => {
  it('shows nothing when the answer context is unknown', () => {
    expect(sponsorEligible(ad('A new mattress'), { category: '', brands: [] })).toBe(false);
  });

  it('shows an unrelated sponsor beside a known product', () => {
    expect(sponsorEligible(ad('A new mattress'), { category: 'smartphones', brands: ['samsung'] })).toBe(true);
  });

  it('never shows a sponsor that names the brand or category being discussed', () => {
    expect(sponsorEligible(ad('Samsung cases and chargers'), { category: 'smartphones', brands: ['samsung'] })).toBe(false);
    expect(sponsorEligible(ad('Best smartphones of the year'), { category: 'smartphones', brands: ['samsung'] })).toBe(false);
    expect(sponsorEligible(ad('Laptop sleeves'), { category: 'laptops', brands: [] })).toBe(false);
  });

  it('is case and Turkish-letter tolerant', () => {
    expect(sponsorEligible(ad('SAMSUNG yedek parça'), { category: 'smartphones', brands: ['Samsung'] })).toBe(false);
  });
});

describe('sponsor gateway', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('makes no request without a session token', async () => {
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    expect(await fetchSponsor('https://api.kriko.cc', '', ['smartphones'], 'en')).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('posts the keywords and language to the gateway and maps the ad', async () => {
    const calls: Array<{ url: string; init: RequestInit }> = [];
    const fetch = vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
      calls.push({ url: String(input), init });
      return new Response(JSON.stringify({
        id: 'ad-1',
        headline: 'A new mattress',
        content: 'Sleep well',
        cta: 'See the deals',
        link: 'https://server.ethicalads.io/click/1',
        linkDomain: 'mattress.example',
        viewUrl: 'https://server.ethicalads.io/proxy/view/1',
        campaignType: 'paid',
      }), { status: 200 });
    });
    vi.stubGlobal('fetch', fetch);
    const ad = await fetchSponsor('https://api.kriko.cc/', 'tok', ['smartphones', '', 'chairs'], 'tr');
    expect(ad).toMatchObject({
      id: 'ad-1',
      headline: 'A new mattress',
      content: 'Sleep well',
      cta: 'See the deals',
      link: 'https://server.ethicalads.io/click/1',
      linkDomain: 'mattress.example',
      viewUrl: 'https://server.ethicalads.io/proxy/view/1',
      campaignType: 'paid',
    });
    const { url, init } = calls[0];
    expect(url).toBe('https://api.kriko.cc/v1/sponsor');
    expect(init.method).toBe('POST');
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer tok');
    expect(JSON.parse(String(init.body))).toEqual({ keywords: ['smartphones', 'chairs'], language: 'tr' });
  });

  it('returns null when the gateway answers 204 or fails', async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockRejectedValueOnce(new Error('down'));
    vi.stubGlobal('fetch', fetch);
    expect(await fetchSponsor('https://api.kriko.cc', 'tok', [], 'en')).toBeNull();
    expect(await fetchSponsor('https://api.kriko.cc', 'tok', [], 'en')).toBeNull();
  });

  it('rejects links that are not https on ethicalads.io', async () => {
    const body = (link: string, viewUrl: string) => new Response(JSON.stringify({
      id: 'ad-1', headline: 'h', content: 'c', cta: '', link, linkDomain: 'x.example', viewUrl, campaignType: 'paid',
    }), { status: 200 });
    const fetch = vi.fn()
      .mockResolvedValueOnce(body('http://server.ethicalads.io/click/1', 'https://server.ethicalads.io/proxy/view/1'))
      .mockResolvedValueOnce(body('https://evil.example/click', 'https://server.ethicalads.io/proxy/view/1'))
      .mockResolvedValueOnce(body('https://server.ethicalads.io/click/1', 'https://evil.example/view'));
    vi.stubGlobal('fetch', fetch);
    expect(await fetchSponsor('https://api.kriko.cc', 'tok', [], 'en')).toBeNull();
    expect(await fetchSponsor('https://api.kriko.cc', 'tok', [], 'en')).toBeNull();
    expect(await fetchSponsor('https://api.kriko.cc', 'tok', [], 'en')).toBeNull();
  });
});

describe('neutrality structure', () => {
  const root = join(process.cwd(), 'src');
  const files = (dir: string): string[] => readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : /\.(ts|tsx)$/.test(name) ? [path] : [];
  });

  it('keeps ad code out of the engine bridge and history', () => {
    for (const file of files(join(root, 'ads'))) {
      const source = readFileSync(file, 'utf8');
      expect(source).not.toMatch(/from ['"][^'"]*(engine-bridge|engine\/|threads|history|ChatView)/);
    }
  });

  it('keeps the turn bridge free of any ad import', () => {
    const turn = readFileSync(join(root, 'engine-bridge', 'turn.ts'), 'utf8');
    const chromeTurn = readFileSync(join(root, 'engine-bridge', 'chrome-turn.ts'), 'utf8');
    expect(turn).not.toMatch(/from ['"][^'"]*ads/);
    expect(chromeTurn).not.toMatch(/from ['"][^'"]*ads/);
  });

  it('does not let source ranking see sponsor data', () => {
    const deps = readFileSync(join(root, 'engine-bridge', 'deps.ts'), 'utf8');
    expect(deps).not.toMatch(/ads|Sponsor/);
  });
});

describe('settings normalization', () => {
  it('returns the safe defaults for junk', () => {
    const settings = normalizeSettings({ route: 'paid', currency: 'XXX', own: { apiKey: 42 } });
    expect(settings.route).toBe('kriko');
    expect(settings.currency).toBe('EUR');
    expect(settings.own.apiKey).toBe('');
    expect(settings.telemetry).toEqual({ usage: false, content: false });
    expect(settings.firstRun).toBe(true);
  });

  it('tolerates a stored publisher id from older versions', () => {
    const settings = normalizeSettings({ ads: { publisherId: 'eth-pub-1' }, route: 'kriko' });
    expect(settings).not.toHaveProperty('ads');
    expect(settings.route).toBe('kriko');
  });

  it('keeps valid choices and strips content consent without usage consent', () => {
    const settings = normalizeSettings({
      firstRun: false,
      language: 'tr',
      currency: 'TRY',
      surface: 'sidepanel',
      route: 'own',
      own: { provider: 'anthropic', apiKey: 'sk-ant', model: '', baseUrl: '' },
      search: { provider: 'brave', apiKey: 'brave-key', backup: 'tavily', backupApiKey: 'tvly-key' },
      nudge: { global: false, anySite: true, sitesOff: ['WWW.Trendyol.com', ''] },
      telemetry: { usage: false, content: true },
    });
    expect(settings).toMatchObject({
      firstRun: false,
      language: 'tr',
      currency: 'TRY',
      surface: 'sidepanel',
      route: 'own',
      own: { provider: 'anthropic', apiKey: 'sk-ant', model: 'claude-sonnet-4-5' },
      search: { provider: 'brave', apiKey: 'brave-key', backup: 'tavily', backupApiKey: 'tvly-key' },
      nudge: { global: false, anySite: true, sitesOff: ['www.trendyol.com'] },
      telemetry: { usage: false, content: false },
    });
  });
});
