import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';

import { sponsorEligible } from '../src/ads/eligibility';
import { fetchSponsor } from '../src/ads/provider';
import { normalizeSettings } from '../src/storage/settings';

const ad = (text: string, extra: Partial<{ campaign: string; keywords: string[] }> = {}) => ({
  id: '1',
  text,
  url: 'https://ads.example/click',
  image: '',
  campaign: extra.campaign ?? '',
  keywords: extra.keywords ?? [],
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

describe('publisher id', () => {
  it('renders nothing and makes no request while the id is empty', async () => {
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    expect(await fetchSponsor('', ['phones'])).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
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
