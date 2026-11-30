import type { RawPageSnapshot } from './product';

/**
 * Runs in the active tab through `scripting.executeScript`, so it must be
 * self-contained: no imports, no closures over extension code.
 */
export function extractPageSnapshot(): RawPageSnapshot {
  const jsonLd: unknown[] = [];
  for (const script of Array.from(document.querySelectorAll('script[type="application/ld+json"]'))) {
    const text = (script.textContent || '').trim();
    if (!text) continue;
    try {
      jsonLd.push(JSON.parse(text));
    } catch {
      // A malformed block is the page's problem; other blocks may still parse.
    }
  }
  const meta: Record<string, string> = {};
  const wanted = [
    'og:type',
    'og:title',
    'og:url',
    'og:image',
    'product:brand',
    'product:price:amount',
    'product:price:currency',
    'product:availability',
    'product:retailer_item_id',
  ];
  for (const name of wanted) {
    const element = document.querySelector(`meta[property="${name}"], meta[name="${name}"]`);
    const content = element?.getAttribute('content')?.trim();
    if (content) meta[name] = content;
  }
  return {
    url: location.href,
    title: document.title.trim(),
    jsonLd,
    meta,
    text: (document.body?.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 20_000),
  };
}
