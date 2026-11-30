import { describe, expect, it } from 'vitest';

import { suggestionsFor } from '../src/ui/suggestions';

describe('composer suggestions from the engine', () => {
  it('offers catalog completions for a typed product', () => {
    const items = suggestionsFor('iphon', 'en', []);
    expect(items.length).toBeGreaterThan(0);
    expect(items.some((item) => /iphone/i.test(item.text))).toBe(true);
  });

  it('offers a Kriko question for a known product', () => {
    const items = suggestionsFor('samsung galaxy a55', 'tr', []);
    expect(items.some((item) => item.kind === 'kriko')).toBe(true);
  });

  it('offers the reader’s own past question', () => {
    const items = suggestionsFor('galaxy', 'en', [
      { id: '1', role: 'user', text: 'galaxy a55 battery drain', createdAt: Date.now() },
    ]);
    expect(items.some((item) => item.kind === 'history')).toBe(true);
  });

  it('is empty for an empty input', () => {
    expect(suggestionsFor('', 'en', [])).toEqual([]);
  });
});
