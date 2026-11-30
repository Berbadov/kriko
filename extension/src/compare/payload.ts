import { cleanOutboundUrl } from '@engine/outboundUrl';

export interface CompareProduct {
  title: string;
  price: string;
  currency: string;
  host: string;
  url: string;
  imageUrl?: string;
  criteria?: Array<{ label: string; value: string; sourceHost?: string; sourceUrl?: string }>;
}

export interface ComparePayload {
  title: string;
  products: CompareProduct[];
  brands: string[];
  category: string;
  sourceCount?: number;
}

export function compareFromSources(
  sources: ReadonlyArray<{ title: string; url: string; host: string; productPrice?: string; productName?: string; productImageUrl?: string }>,
  context: { category: string; brands: string[] },
): ComparePayload | null {
  const products: CompareProduct[] = [];
  const seen = new Set<string>();
  for (const source of sources) {
    if (!source.url) continue;
    const url = cleanOutboundUrl(source.url);
    if (!url || seen.has(url)) continue;
    seen.add(url);
    products.push({
      title: source.productName || source.title,
      price: source.productPrice || '',
      currency: '',
      host: source.host,
      url,
      ...(source.productImageUrl ? { imageUrl: source.productImageUrl } : {}),
    });
    if (products.length === 3) break;
  }
  if (products.length < 2) return null;
  return {
    title: products.map((product) => product.title).join(' · '),
    products,
    brands: context.brands,
    category: context.category,
    sourceCount: sources.length,
  };
}
