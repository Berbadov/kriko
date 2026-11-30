import type { ComparePayload } from './payload';
import type { CompareItem } from './store';

/** The panel's product list, shaped for the popup window and its window plan. */
export function comparePayloadFor(items: readonly CompareItem[], title: string): ComparePayload {
  return {
    title,
    products: items.map((item) => ({
      title: item.title,
      price: item.price ?? '',
      currency: item.currency ?? '',
      host: item.host ?? '',
      url: item.url,
      ...(item.criteria?.length ? { criteria: item.criteria } : {}),
    })),
    brands: [],
    category: '',
  };
}
