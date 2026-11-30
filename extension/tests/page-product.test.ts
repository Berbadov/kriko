import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { isProductPage, readProduct, type RawPageSnapshot } from '../src/page/product';

function jsonFixture(name: string): unknown[] {
  const parsed = JSON.parse(readFileSync(join(process.cwd(), 'tests', 'fixtures', name), 'utf8')) as unknown;
  return Array.isArray(parsed) ? parsed : [parsed];
}

function snapshot(jsonLd: unknown[], meta: Record<string, string> = {}): RawPageSnapshot {
  return {
    url: 'https://www.trendyol.com/samsung/galaxy-a55-5g-128-gb-p-123456789',
    title: 'Samsung Galaxy A55 5G',
    jsonLd,
    meta,
    text: '',
  };
}

describe('product page detection', () => {
  it('reads a Turkish retailer Product block', () => {
    const product = readProduct(snapshot(jsonFixture('trendyol-product.json')));
    expect(product).not.toBeNull();
    expect(product).toMatchObject({
      title: 'Samsung Galaxy A55 5G 128 GB Akıllı Telefon',
      brand: 'Samsung',
      model: 'SM-A556E',
      price: '18999.00',
      currency: 'TRY',
      inStock: true,
      detectedBy: 'jsonld',
      host: 'trendyol.com',
    });
    expect(product?.specs).toContain('Pil: 5000 mAh');
  });

  it('reads an EU retailer Product inside @graph, including out of stock', () => {
    const product = readProduct({
      ...snapshot(jsonFixture('mediamarkt-product.json')),
      url: 'https://www.mediamarkt.de/de/product/_bosch-wgk252z0tr-1234567.html',
    });
    expect(product).toMatchObject({
      brand: 'Bosch',
      model: 'WGK252Z0TR',
      price: '749.00',
      currency: 'EUR',
      inStock: false,
      detectedBy: 'jsonld',
      host: 'mediamarkt.de',
    });
  });

  it('falls back to Open Graph product metadata', () => {
    const product = readProduct(snapshot([], {
      'og:type': 'product',
      'og:title': 'Dyson AM05 Hot + Cool',
      'og:url': 'https://www.otto.de/p/dyson-am05-123456',
      'product:price:amount': '299.99',
      'product:price:currency': 'EUR',
      'product:brand': 'Dyson',
    }));
    expect(product).toMatchObject({ title: 'Dyson AM05 Hot + Cool', price: '299.99', currency: 'EUR', detectedBy: 'opengraph' });
    expect(product?.host).toBe('otto.de');
  });

  it('does not treat an article as a product', () => {
    const page = snapshot([{ '@type': 'NewsArticle', headline: 'A laptop review' }], { 'og:type': 'article' });
    expect(readProduct(page)).toBeNull();
    expect(isProductPage(page)).toBe(false);
  });

  it('ignores a malformed block and reads the next one', () => {
    const product = readProduct(snapshot([{}, ...jsonFixture('trendyol-product.json')]));
    expect(product?.brand).toBe('Samsung');
  });
});
