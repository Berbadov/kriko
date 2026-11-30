import { matchCatalog } from '@engine/catalog';import type { CatalogIndexRow } from '@engine/catalog';
import type { Source } from '@engine/types';

import rawIndex from '../../../src/catalog/index.json';

const INDEX = rawIndex as CatalogIndexRow[];

export interface AnswerContext {
  category: string;
  brands: string[];
}

export function contextForAnswer(question: string, sources: readonly Pick<Source, 'title' | 'productName' | 'url'>[], catalogIndex: readonly CatalogIndexRow[] = INDEX): AnswerContext {
  const brands = new Set<string>();
  let category = '';
  const candidates = [question, ...sources.flatMap((source) => [source.productName ?? '', source.title])];
  for (const text of candidates) {
    if (!text) continue;
    const row = matchCatalog(catalogIndex, { text });
    if (!row) continue;
    brands.add(row.b);
    if (!category) category = row.c;
  }
  return { category, brands: [...brands].slice(0, 8) };
}
