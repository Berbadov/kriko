export interface RawPageSnapshot {
  url: string;
  title: string;
  jsonLd: unknown[];
  meta: Record<string, string>;
  text: string;
}

export interface PageProduct {
  url: string;
  host: string;
  title: string;
  brand: string;
  model: string;
  price: string;
  currency: string;
  imageUrl: string;
  inStock: boolean | null;
  specs: string[];
  detectedBy: 'jsonld' | 'opengraph';
}

type Json = Record<string, unknown>;

function record(value: unknown): Json | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Json) : null;
}

function strings(value: unknown): string[] {
  if (typeof value === 'string') return [value];
  if (Array.isArray(value)) return value.flatMap(strings);
  const object = record(value);
  if (object) {
    const name = string(object.name) || string(object['@id']);
    return name ? [name] : [];
  }
  return [];
}

function string(value: unknown): string {
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  const object = record(value);
  return object ? string(object.name) || string(object.value) || string(object.text) : '';
}

function typesOf(node: Json): string[] {
  const raw = node['@type'];
  return (Array.isArray(raw) ? raw : [raw]).filter((type): type is string => typeof type === 'string');
}

function hasType(node: Json, name: string): boolean {
  return typesOf(node).some((type) => type.toLowerCase() === name.toLowerCase());
}

function flatten(value: unknown, out: Json[]): void {
  if (Array.isArray(value)) {
    for (const item of value) flatten(item, out);
    return;
  }
  const node = record(value);
  if (!node) return;
  out.push(node);
  if (node['@graph']) flatten(node['@graph'], out);
  if (node.mainEntity) flatten(node.mainEntity, out);
  if (node.itemListElement) flatten(node.itemListElement, out);
  if (node.item) flatten(node.item, out);
}

function offerOf(node: Json): Json | null {
  const offers = node.offers;
  const list = Array.isArray(offers) ? offers : [offers];
  for (const raw of list) {
    const offer = record(raw);
    if (!offer) continue;
    if (hasType(offer, 'Offer') || offer.price !== undefined || offer.lowPrice !== undefined) return offer;
    const nested = record(offer.offers);
    if (nested) return nested;
  }
  return null;
}

function availabilityOf(offer: Json | null): boolean | null {
  const value = string(offer?.availability).toLowerCase();
  if (!value) return null;
  if (value.includes('outofstock') || value.includes('soldout') || value.includes('discontinued')) return false;
  if (value.includes('instock') || value.includes('limitedavailability') || value.includes('onlineonly')) return true;
  return null;
}

function specsOf(node: Json): string[] {
  const rows: string[] = [];
  const props = node.additionalProperty;
  for (const raw of Array.isArray(props) ? props : [props]) {
    const prop = record(raw);
    if (!prop) continue;
    const name = string(prop.name);
    const value = string(prop.value);
    if (name && value) rows.push(`${name}: ${value}`);
  }
  return rows.slice(0, 20);
}

function productOf(node: Json): PageProduct | null {
  if (!hasType(node, 'Product') && !hasType(node, 'ProductGroup') && !hasType(node, 'IndividualProduct')) return null;
  const title = string(node.name) || string(node.headline);
  if (!title) return null;
  const offer = offerOf(node);
  const brand = strings(node.brand)[0] ?? string(node.manufacturer);
  const model = string(node.model) || string(node.sku) || string(node.mpn) || string(node.gtin13);
  const low = string(offer?.lowPrice);
  const high = string(offer?.highPrice);
  const price = string(offer?.price) || (low ? (high && high !== low ? `${low}–${high}` : low) : '');
  const currency = string(offer?.priceCurrency).toUpperCase();
  const image = strings(node.image)[0] ?? string(node.thumbnailUrl);
  return {
    url: string(node.url) || string(offer?.url),
    host: '',
    title,
    brand,
    model,
    price,
    currency,
    imageUrl: image,
    inStock: availabilityOf(offer),
    specs: specsOf(node),
    detectedBy: 'jsonld',
  };
}

function fromJsonLd(snapshot: RawPageSnapshot): PageProduct | null {
  const nodes: Json[] = [];
  for (const value of snapshot.jsonLd) flatten(value, nodes);
  for (const node of nodes) {
    const product = productOf(node);
    if (product) return product;
  }
  return null;
}

function fromOpenGraph(snapshot: RawPageSnapshot): PageProduct | null {
  if (snapshot.meta['og:type']?.toLowerCase() !== 'product') return null;
  const title = snapshot.meta['og:title'] || snapshot.title;
  if (!title) return null;
  return {
    url: snapshot.meta['og:url'] || snapshot.url,
    host: '',
    title,
    brand: snapshot.meta['product:brand'] || '',
    model: snapshot.meta['product:retailer_item_id'] || '',
    price: snapshot.meta['product:price:amount'] || '',
    currency: (snapshot.meta['product:price:currency'] || '').toUpperCase(),
    imageUrl: snapshot.meta['og:image'] || '',
    inStock: snapshot.meta['product:availability']
      ? !/out of stock|sold out/i.test(snapshot.meta['product:availability'])
      : null,
    specs: [],
    detectedBy: 'opengraph',
  };
}

function finalize(product: PageProduct, snapshot: RawPageSnapshot): PageProduct {
  const url = product.url || snapshot.url;
  let host = '';
  try {
    host = new URL(url).hostname.replace(/^www\./, '');
  } catch {
    // The snapshot URL is not usable; the product still carries its own title.
  }
  return { ...product, url, host };
}

export function readProduct(snapshot: RawPageSnapshot): PageProduct | null {
  const product = fromJsonLd(snapshot) ?? fromOpenGraph(snapshot);
  return product ? finalize(product, snapshot) : null;
}

export function isProductPage(snapshot: RawPageSnapshot): boolean {
  return readProduct(snapshot) !== null;
}
