import { describe, expect, it } from 'vitest';

import type { Source } from '@engine/types';

import { answerHeading, productSources, showAnswerActions } from '../src/ui/answerMeta';

const source = (n: number, url: string, extra: Partial<Source> = {}): Source => ({
  n,
  url,
  title: `Source ${n}`,
  host: 'example.com',
  ...extra,
});

describe('answer heading', () => {
  it('keeps "Known problems" when the only product source is the page itself', () => {
    const sources = [
      source(1, 'https://www.reddit.com/r/headphones/comments/arctis/'),
      source(2, 'https://www.rtings.com/headphones/reviews/arctis'),
      source(3, 'https://www.trendyol.com/arctis-pro-wireless', {
        productCard: true,
        productName: 'Arctis Pro Wireless Headset, Black',
        productPrice: '$249.99',
      }),
    ];
    expect(answerHeading(sources, false)).toBe('Known problems');
    expect(answerHeading(sources, true)).toBe('Bilinen sorunlar');
  });

  it('says "Products found" when the answer stands behind two or more products', () => {
    const sources = [
      source(1, 'https://www.bestbuy.com/site/arctis-pro/654321.p', { productPrice: '$249.99', productName: 'Arctis Pro Wireless Headset' }),
      source(2, 'https://www.amazon.com/sony-wh-1000xm5/dp/B09XS7JWHH', { productPrice: '$329.99', productName: 'WH-1000XM5' }),
      source(3, 'https://www.reddit.com/r/headphones/comments/arctis/'),
    ];
    expect(answerHeading(sources, false)).toBe('Products found');
    expect(answerHeading(sources, true)).toBe('Bulunan ürünler');
  });

  it('counts one product once across duplicate sources', () => {
    const sources = [
      source(1, 'https://www.bestbuy.com/site/arctis-pro/654321.p', { productPrice: '$249.99' }),
      source(2, 'https://www.bestbuy.com/site/arctis-pro/654321.p?sku=654321', { productPrice: '$249.99' }),
    ];
    expect(productSources(sources)).toHaveLength(1);
    expect(answerHeading(sources, false)).toBe('Known problems');
  });

  it('handles no sources at all', () => {
    expect(answerHeading([], false)).toBe('Known problems');
    expect(answerHeading(undefined, true)).toBe('Bilinen sorunlar');
  });
});

describe('answer action row', () => {
  it('shows the actions for a finished answer', () => {
    expect(showAnswerActions({ pending: false, text: 'An answer.' })).toBe(true);
  });

  it('shows the actions for a failed turn with no text, so Regenerate is reachable', () => {
    expect(showAnswerActions({ pending: false, text: '', error: 'The model is temporarily unavailable.' })).toBe(true);
  });

  it('hides the actions while the turn is running', () => {
    expect(showAnswerActions({ pending: true, text: 'partial' })).toBe(false);
  });
});
