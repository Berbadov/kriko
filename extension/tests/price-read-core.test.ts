import { describe, expect, it } from 'vitest';

import {
  extractPagePrice,
  pageInStock,
  parsePriceAmount,
  visiblePrices,
} from '../../shared/priceRead';
import { numericValue } from '../../src/engine/visuals';

describe('shared priceRead core hardening', () => {
  it('rejects negative numbers and malformed dotted groups', () => {
    expect(parsePriceAmount('-100')).toBeNull();
    expect(parsePriceAmount('−49.90')).toBeNull();
    expect(parsePriceAmount('$-20')).toBeNull();
    expect(parsePriceAmount('10.05.26')).toBeNull();
    expect(parsePriceAmount('1.22.333')).toBeNull();
    expect(parsePriceAmount('0.123.456')).toBeNull();
  });

  it('parses standard decimal and thousands formats', () => {
    expect(parsePriceAmount('1499.90')).toBe(1499.9);
    expect(parsePriceAmount('1.499,90')).toBe(1499.9);
    expect(parsePriceAmount('1,499.90')).toBe(1499.9);
    expect(parsePriceAmount('1.499')).toBe(1499);
    expect(parsePriceAmount("1'499,90")).toBe(1499.9);
  });

  it('does not merge a model number separated by an ASCII space into the price', () => {
    const prices = visiblePrices('iPhone 16 999 USD');
    expect(prices).toHaveLength(1);
    expect(prices[0]?.value).toBe(999);
    expect(prices[0]?.currency).toBe('USD');
  });

  it('supports CZK, HUF, and RON currencies', () => {
    expect(visiblePrices('2 490 Kč'.replace(' ', '\u00a0'))[0]).toMatchObject({ value: 2490, currency: 'CZK' });
    expect(visiblePrices('19 990 Ft'.replace(' ', '\u00a0'))[0]).toMatchObject({ value: 19990, currency: 'HUF' });
    expect(visiblePrices('1.299 RON')[0]).toMatchObject({ value: 1299, currency: 'RON' });
  });

  it('treats Unavailable and NotAvailable availability values as out of stock', () => {
    const html = `
      <script type="application/ld+json">
        {"@context":"https://schema.org","@type":"Product","name":"Kettle","offers":{"@type":"Offer","price":"49.99","priceCurrency":"EUR","availability":"https://schema.org/Unavailable"}}
      </script>
    `;
    expect(pageInStock(html, '')).toBe(false);
    expect(extractPagePrice(html)).toMatchObject({ amount: 49.99, currency: 'EUR' });

    const notAvail = html.replace('Unavailable', 'NotAvailable');
    expect(pageInStock(notAvail, '')).toBe(false);

    const inStock = html.replace('Unavailable', 'InStock');
    expect(pageInStock(inStock, '')).toBe(true);
  });
});

describe('visuals numericValue', () => {
  it('parses currency prefixes and European or US number formats', () => {
    expect(numericValue('1.299 TL')).toBe(1299);
    expect(numericValue('1.299,50')).toBe(1299.5);
    expect(numericValue('1,299.50')).toBe(1299.5);
    expect(numericValue('€399')).toBe(399);
    expect(numericValue('$1,299.99')).toBe(1299.99);
    expect(numericValue('Model 2')).toBeNull();
    expect(numericValue('10.05.26')).toBeNull();
  });
});
