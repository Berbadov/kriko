import { matchCatalog } from '@engine/catalog';

import { CATALOG_INDEX, productFor } from '../catalog/loader';
import type { CompareItem, Criterion } from './store';

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

export async function enrichCompareItem(item: CompareItem, language: 'en' | 'tr'): Promise<CompareItem> {
  if (item.criteria?.length) return item;
  const row = matchCatalog(CATALOG_INDEX, { text: item.title });
  if (!row) return item;
  const product = await productFor(row).catch(() => null);
  if (!product?.findings?.length) return item;
  const criteria: Criterion[] = product.findings.slice(0, 6).map((finding) => ({
    label: finding.title[language] || finding.title.en,
    value: finding.body[language] || finding.body.en,
    sourceHost: hostOf(finding.url),
    sourceUrl: finding.url,
  }));
  return { ...item, criteria };
}
