import type { PageProduct } from '../page/product';
import type { KPlanItem } from '../page/kbutton';

/** A pressed product as the panel's page card expects it. */
export function productForKey(item: KPlanItem): PageProduct {
  return {
    url: item.url,
    host: item.host,
    title: item.title,
    brand: item.brand,
    model: '',
    price: item.price,
    currency: item.currency,
    imageUrl: '',
    inStock: null,
    specs: [],
    detectedBy: 'jsonld',
  };
}

export function questionFor(title: string, tr: boolean): string {
  return tr
    ? `${title} alınır mı? Bilinen sorunları neler?`
    : `Should I buy the ${title}? What is known to go wrong?`;
}
