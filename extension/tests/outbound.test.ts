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

  it('unwraps a redirect around the real product page', () => {
    const cleaned = cleanOutboundUrl('https://tracking.example/r?url=https%3A%2F%2Fshop.example%2Fp%3Futm_source%3Dx');
    expect(cleaned).toBe('https://shop.example/p');
  });

  it('leaves an unreadable address as it came', () => {
    expect(cleanOutboundUrl('not a url')).toBe('not a url');
  });
});
