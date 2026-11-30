import { describe, expect, it, vi } from 'vitest';

import { currencyFromLocales, detectLanguage } from '../src/i18n/resolve';
import { askModeOf } from '../src/ui/modes';

describe('first-run language', () => {
  it('is Turkish only when Turkish is first', () => {
    expect(detectLanguage(['tr-TR', 'en-US'])).toBe('tr');
    expect(detectLanguage(['en-US', 'tr-TR'])).toBe('en');
    expect(detectLanguage(['de-DE', 'tr'])).toBe('en');
    expect(detectLanguage([])).toBe('en');
  });
});

describe('first-run currency', () => {
  it('follows the browser locales', () => {
    expect(currencyFromLocales(['tr-TR', 'en-US'])).toBe('TRY');
    expect(currencyFromLocales(['de-DE'])).toBe('EUR');
    expect(currencyFromLocales(['en-GB'])).toBe('GBP');
    expect(currencyFromLocales(['ja-JP'])).toBe('JPY');
  });

  it('returns null when no locale names a supported currency', () => {
    expect(currencyFromLocales(['xx-YY'])).toBeNull();
    expect(currencyFromLocales([])).toBeNull();
  });

  it('falls back to the gateway country when the browser has no currency', async () => {
    const { regionCurrency } = await import('../src/i18n/resolve');
    const fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ country: 'TR' }) });
    vi.stubGlobal('fetch', fetch);
    expect(await regionCurrency('https://api.kriko.cc/')).toBe('TRY');
    expect(fetch.mock.calls[0][0]).toBe('https://api.kriko.cc/v1/region');
    vi.unstubAllGlobals();
  });
});

describe('composer modes', () => {
  it('keeps Auto as the engine now understands it', () => {
    expect(askModeOf('auto')).toBe('auto');
    expect(askModeOf('find')).toBe('find');
    expect(askModeOf('shops')).toBe('shops');
  });
});
