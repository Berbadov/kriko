import { describe, expect, it } from 'vitest';

import { normalizeSettings } from '../src/storage/settings';

describe('settings normalization', () => {
  it('keeps a currency the picker offers and resets an unknown one', () => {
    expect(normalizeSettings({ currency: 'TRY' }).currency).toBe('TRY');
    expect(normalizeSettings({ currency: 'EUR' }).currency).toBe('EUR');
    expect(normalizeSettings({ currency: 'bucks' }).currency).toBe('EUR');
    expect(normalizeSettings({ currency: 978 }).currency).toBe('EUR');
    expect(normalizeSettings({}).currency).toBe('EUR');
  });

  it('matches every currency the first-run picker can store', async () => {
    const { CURRENCIES } = await import('@engine/currency');
    for (const currency of CURRENCIES) {
      expect(normalizeSettings({ currency }).currency).toBe(currency);
    }
  });

  it('normalizes the nudge list and telemetry gating', () => {
    const settings = normalizeSettings({
      nudge: { global: true, anySite: true, sitesOff: ['WWW.Shop.example', '', '  ', 'other.example'] },
      telemetry: { usage: true, content: true },
    });
    expect(settings.nudge.sitesOff).toEqual(['www.shop.example', 'other.example']);
    expect(settings.telemetry).toEqual({ usage: true, content: true });
    expect(normalizeSettings({ telemetry: { usage: false, content: true } }).telemetry.content).toBe(false);
  });

  it('falls back to defaults for broken shapes', () => {
    const settings = normalizeSettings({ route: 'nonsense', nudge: 'x', own: 'x', search: 'x', telemetry: 'x', ads: 'x', agent: 'x' });
    expect(settings.route).toBe('kriko');
    expect(settings.nudge).toEqual({ global: true, sitesOff: [], anySite: false });
    expect(settings.own.provider).toBe('openai');
    expect(settings.search.provider).toBe('kriko');
  });
});
