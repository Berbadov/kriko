import { describe, expect, it } from 'vitest';

import { cleanOutboundUrl } from '@engine/outboundUrl';

describe('cleanOutboundUrl from the engine', () => {
  it('removes campaign and affiliate parameters, keeping the product parameters', () => {
    const cleaned = cleanOutboundUrl(
      'https://www.trendyol.com/apple/iphone-15-128-gb-p-123?boutiqueId=61&merchantId=118&utm_source=x&utm_medium=y&tag=kriko-21&aff_id=9&gclid=abc#reviews',
    );
    expect(cleaned).toBe('https://www.trendyol.com/apple/iphone-15-128-gb-p-123?boutiqueId=61&merchantId=118#reviews');
  });

  it('removes network identifiers from EU shops', () => {
    const cleaned = cleanOutboundUrl(
      'https://www.idealo.de/preisvergleich/OffersOfProduct/2021.html?awc=123&ref=home&utm_campaign=spring',
    );
    expect(cleaned).toBe('https://www.idealo.de/preisvergleich/OffersOfProduct/2021.html');
  });

  it('unwraps a known affiliate redirector around the real product page', () => {
    expect(cleanOutboundUrl('https://go.redirectingat.com/?id=1&url=https%3A%2F%2Fshop.example%2Fp%3Futm_source%3Dx'))
      .toBe('https://shop.example/p');
    expect(cleanOutboundUrl('https://www.awin1.com/cread.php?awinmid=1&ued=https%3A%2F%2Fshop.example%2Fq'))
      .toBe('https://shop.example/q');
  });

  it('unwraps a redirector inside another redirector, and stays stable', () => {
    const nested = 'https://go.redirectingat.com/?url=https%3A%2F%2Fwww.awin1.com%2Fcread.php%3Fued%3Dhttps%253A%252F%252Fshop.example%252Fp';
    expect(cleanOutboundUrl(nested)).toBe('https://shop.example/p');
    expect(cleanOutboundUrl(cleanOutboundUrl(nested))).toBe('https://shop.example/p');
  });

  it('does not follow a redirect parameter on a shop or any other unknown host', () => {
    expect(cleanOutboundUrl('https://www.trendyol.com/p-1?u=https%3A%2F%2Fevil.example%2F'))
      .toBe('https://www.trendyol.com/p-1?u=https%3A%2F%2Fevil.example%2F');
    expect(cleanOutboundUrl('https://tracking.example/r?url=https%3A%2F%2Fevil.example%2Fp'))
      .toBe('https://tracking.example/r?url=https%3A%2F%2Fevil.example%2Fp');
    expect(cleanOutboundUrl('https://shop.example/go?dl=https://evil.example/login'))
      .toBe('https://shop.example/go?dl=https://evil.example/login');
  });

  it('keeps a shop parameter that only looks like a redirect', () => {
    expect(cleanOutboundUrl('https://www.amazon.de/s?k=tv&url=search-alias%3Daps'))
      .toBe('https://www.amazon.de/s?k=tv&url=search-alias%3Daps');
    expect(cleanOutboundUrl('https://shop.example/p?target=/cart'))
      .toBe('https://shop.example/p?target=/cart');
  });

  it('follows only an absolute http or https target, also on a known redirector', () => {
    expect(cleanOutboundUrl('https://www.awin1.com/cread.php?ued=%2Fother')).toBe('https://www.awin1.com/cread.php?ued=%2Fother');
    expect(cleanOutboundUrl('https://www.awin1.com/cread.php?ued=javascript%3Aalert(1)')).toBe('https://www.awin1.com/cread.php?ued=javascript%3Aalert(1)');
  });

  it('leaves an unreadable address as it came', () => {
    expect(cleanOutboundUrl('not a url')).toBe('not a url');
  });
});
