import { describe, expect, it } from 'vitest';

import { hostOf, hostPatterns, isRetailerHost, RETAILER_HOSTS } from '../src/page/retailer-hosts';

describe('retailer hosts', () => {
  it('matches curated shops and their subdomains', () => {
    expect(isRetailerHost('www.trendyol.com')).toBe(true);
    expect(isRetailerHost('hepsiburada.com')).toBe(true);
    expect(isRetailerHost('shop.amazon.de')).toBe(true);
    expect(isRetailerHost('idealo.co.uk')).toBe(true);
  });

  it('does not match unrelated hosts or lookalikes', () => {
    expect(isRetailerHost('example.com')).toBe(false);
    expect(isRetailerHost('nottrendyol.com')).toBe(false);
    expect(isRetailerHost('trendyol.com.evil.example')).toBe(false);
  });

  it('builds both apex and subdomain patterns', () => {
    const patterns = hostPatterns(['trendyol.com']);
    expect(patterns).toEqual(['https://trendyol.com/*', 'https://*.trendyol.com/*']);
  });

  it('lists the TR shops the nudge promises', () => {
    for (const host of ['trendyol.com', 'hepsiburada.com', 'n11.com', 'amazon.com.tr', 'akakce.com', 'cimri.com']) {
      expect(RETAILER_HOSTS).toContain(host);
    }
  });

  it('extracts a host without www', () => {
    expect(hostOf('https://www.hepsiburada.com/urun')).toBe('hepsiburada.com');
    expect(hostOf('not a url')).toBe('');
  });
});
