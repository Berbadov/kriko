import { describe, expect, it } from 'vitest';

import { preferredPageRead } from '../src/ui/pageRead';

const read = (over: Record<string, unknown> = {}) => ({
  product: null,
  url: 'https://www.trendyol.com/listing',
  title: 'GPUs',
  ...over,
});

describe('panel page read', () => {
  it('keeps a pending handoff product over a later ambient page read', () => {
    const handed = read({
      product: { title: 'Arc A770 Graphics Card', url: 'https://www.trendyol.com/arc-a770-p-11', host: 'trendyol.com' },
      url: 'https://www.trendyol.com/arc-a770-p-11',
      title: 'Arc A770 Graphics Card',
    });
    const ambient = read();
    expect(preferredPageRead(handed, ambient)).toBe(handed);
  });

  it('takes the ambient read when the panel has no product yet', () => {
    const ambient = read({
      product: { title: 'Arctis Pro Wireless Headset, Black', url: 'https://www.trendyol.com/arctis-pro-wireless', host: 'trendyol.com' },
    });
    expect(preferredPageRead(null, ambient)).toBe(ambient);
    expect(preferredPageRead(read(), ambient)).toBe(ambient);
  });
});
