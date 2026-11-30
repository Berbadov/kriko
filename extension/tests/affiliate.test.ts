import { describe, expect, it } from 'vitest';

import { affiliateUrl, type AffiliateConfig } from '../src/ads/affiliate';

const config: AffiliateConfig = {
  amazon: { 'amazon.com': 'kriko-20', 'amazon.com.tr': 'kriko-21' },
  deeplink: { 'trendyol.com': 'https://ad.admitad.com/g/XXXX/?ulp=', 'hepsiburada.com': 'https://ad.admitad.com/g/YYYY/?ulp=' },
};

const untouched = (url: string) => expect(affiliateUrl(url, config)).toEqual({ url, affiliate: false });

describe('affiliate url', () => {
  it('leaves every link unchanged when no affiliate config exists', () => {
    const empty: AffiliateConfig = { amazon: {}, deeplink: {} };
    const url = 'https://www.amazon.com/dp/B0BIX00001?color=black';
    expect(affiliateUrl(url, empty)).toEqual({ url, affiliate: false });
  });

  it('adds the Associates tag to an Amazon host and its subdomains', () => {
    expect(affiliateUrl('https://www.amazon.com/dp/B0BIX00001', config))
      .toEqual({ url: 'https://www.amazon.com/dp/B0BIX00001?tag=kriko-20', affiliate: true });
    expect(affiliateUrl('https://amazon.com.tr/dp/B0BIX00002', config))
      .toEqual({ url: 'https://amazon.com.tr/dp/B0BIX00002?tag=kriko-21', affiliate: true });
    expect(affiliateUrl('https://smile.amazon.com/dp/B0BIX00001?a=1', config).url)
      .toContain('tag=kriko-20');
  });

  it('keeps every existing parameter and its order', () => {
    expect(affiliateUrl('https://www.amazon.com/dp/B0BIX00001?color=black&size=m', config).url)
      .toEqual('https://www.amazon.com/dp/B0BIX00001?color=black&size=m&tag=kriko-20');
  });

  it('wraps a deeplink retailer in the configured prefix with the encoded product URL', () => {
    const result = affiliateUrl('https://www.trendyol.com/brand/product-p-1234?x=1', config);
    expect(result.affiliate).toBe(true);
    expect(result.url.startsWith('https://ad.admitad.com/g/XXXX/?ulp=')).toBe(true);
    expect(decodeURIComponent(result.url.split('ulp=')[1]))
      .toEqual('https://www.trendyol.com/brand/product-p-1234?x=1');
  });

  it('never touches a second retailer without a configured host', () => {
    untouched('https://www.n11.com/urun/1234');
    untouched('https://example.com/page');
  });

  it('never touches a URL that already carries affiliate parameters', () => {
    untouched('https://www.amazon.com/dp/B0BIX00001?tag=other-20');
    untouched('https://www.amazon.com/dp/B0BIX00001?ascsubtag=abc');
    untouched('https://www.amazon.com/dp/B0BIX00001?aff_id=77');
    untouched('https://www.amazon.com/dp/B0BIX00001?linkcode=ll1');
    untouched('https://www.amazon.com/dp/B0BIX00001?irclickid=abc');
    untouched('https://www.amazon.com/dp/B0BIX00001?admitad=1');
    untouched('https://www.amazon.com/dp/B0BIX00001?utm_source=admitad');
    untouched('https://ad.admitad.com/g/XXXX/?ulp=https%3A%2F%2Fwww.trendyol.com%2Fp-1234');
  });

  it('passes a plain utm_source through to be tagged', () => {
    expect(affiliateUrl('https://www.amazon.com/dp/B0BIX00001?utm_source=newsletter', config).url)
      .toContain('tag=kriko-20');
  });

  it('leaves non-http schemes and broken input unchanged', () => {
    untouched('ftp://www.amazon.com/dp/B0BIX00001');
    untouched('chrome-extension://abc/index.html');
    untouched('not a url');
  });

  it('ignores blank or malformed config entries', () => {
    const messy: AffiliateConfig = { amazon: { '': 'x', 'amazon.de': '  ' }, deeplink: { 'hepsiburada.com': '' } };
    expect(affiliateUrl('https://www.amazon.de/dp/B0BIX00001', messy))
      .toEqual({ url: 'https://www.amazon.de/dp/B0BIX00001', affiliate: false });
    expect(affiliateUrl('https://www.hepsiburada.com/p-1', messy))
      .toEqual({ url: 'https://www.hepsiburada.com/p-1', affiliate: false });
  });
});
