/**
 * Which pages an answer actually used.
 *
 * A turn may read more pages than it cites: search results that only supplied
 * context, a fetched page the answer never leaned on. Those are not evidence for
 * anything the reader was told, so they are kept apart from the sources list.
 * The numbers stay as they were numbered for the model, so `[2]` in the answer
 * still points at source 2 even when source 1 was not cited.
 */

import { proseWithoutVisuals, visualCiteNumbers } from './visuals';
import type { Source } from './types';

/** The numbers an answer cites, from `[1]`, `[2][5]`, `[1, 3]` or `[1–3]`. */
export function citedSourceNumbers(answer: string): Set<number> {
  const numbers = new Set<number>();
  for (const match of proseWithoutVisuals(answer).matchAll(/\[([0-9][0-9\s,–-]*)\]/g)) {
    for (const part of match[1].split(',')) {
      const token = part.trim();
      const range = /^(\d{1,3})\s*[–-]\s*(\d{1,3})$/.exec(token);
      if (range) {
        for (let n = Number(range[1]); n <= Number(range[2]); n++) numbers.add(n);
      } else if (/^\d{1,3}$/.test(token)) {
        numbers.add(Number(token));
      }
    }
  }
  // A block cites through its `cites` arrays as well as any inline marker.
  for (const n of visualCiteNumbers(answer)) numbers.add(n);
  return numbers;
}

/**
 * Split the pages a turn read into the ones the answer cited and the rest.
 *
 * A product card is kept even without a citation: it is a listing the reader can
 * buy from, not background reading. When the answer cites nothing, every source
 * stays visible — the list must not vanish because the model forgot a marker.
 */
export function splitCitedSources(
  answer: string,
  sources: Source[],
): { cited: Source[]; uncited: Source[] } {
  const citedNumbers = citedSourceNumbers(answer);
  if (!citedNumbers.size) return { cited: sources, uncited: [] };
  const cited: Source[] = [];
  const uncited: Source[] = [];
  for (const source of sources) {
    if (citedNumbers.has(source.n) || source.productCard) cited.push(source);
    else uncited.push(source);
  }
  return { cited, uncited };
}
