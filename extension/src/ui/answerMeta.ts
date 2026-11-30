import type { Source } from '@engine/types';

/** One page's identity: its host and path, so tracking queries stay the same page. */
function pageKey(url: string): string {
  try {
    const parsed = new URL(url);
    return `${parsed.hostname}${parsed.pathname.replace(/\/$/, '')}`;
  } catch {
    return url;
  }
}

/** The product pages the answer stands behind: one per product, in source order. */
export function productSources(sources: readonly Source[] | undefined): Source[] {
  const out: Source[] = [];
  const seen = new Set<string>();
  for (const source of sources ?? []) {
    if (!source.productName && !source.productPrice) continue;
    const key = pageKey(source.url || source.productName || source.title);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(source);
  }
  return out;
}

/**
 * The heading above an answer. "Products found" is for an answer that presents
 * products — two or more. One card is the page's own product standing behind a
 * known-problems check, not a listing.
 */
export function answerHeading(sources: readonly Source[] | undefined, tr: boolean): string {
  return productSources(sources).length >= 2
    ? (tr ? 'Bulunan ürünler' : 'Products found')
    : (tr ? 'Bilinen sorunlar' : 'Known problems');
}

/** The answer's action row: a failed turn (no text, an error) still offers Report and Regenerate. */
export function showAnswerActions(message: { pending?: boolean; text?: string; error?: string }): boolean {
  return !message.pending && Boolean(message.text || message.error);
}
