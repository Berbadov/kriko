/**
 * What the composer offers while the reader is typing: their own past
 * questions, products the bundled catalog already knows, and the Kriko question
 * each product invites.
 *
 * The catalog is prepared once into sorted prefix lists, so a keystroke is a
 * binary search and a short walk instead of a scan or a request. Matching folds
 * Turkish letters and accents but never guesses: a token must be a prefix of a
 * known token, and a model number may be typed without its spaces, so a typo
 * finds nothing rather than the wrong product.
 */

import { normalizeIdentity, type CatalogIndexRow } from './catalog';

export type SuggestionKind = 'history' | 'catalog' | 'kriko';

/** The ask mode a template implies, for Auto mode. */
export type SuggestionMode = 'find' | 'alternative' | 'research';

/**
 * One completion. `match` holds the ranges of `text` the typed input matched,
 * so the renderer can keep the typed part normal and set the completion bold.
 */
export type Suggestion = {
  text: string;
  kind: SuggestionKind;
  match: [number, number][];
  mode?: SuggestionMode;
};

/** A past question and when it was asked. */
export type SuggestHistory = { text: string; at: number };

export type SuggestContext = {
  language: 'tr' | 'en';
  history: SuggestHistory[];
  limit?: number;
};

export type Suggester = {
  suggest(input: string, ctx: SuggestContext): Suggestion[];
};

const DEFAULT_LIMIT = 6;
const MAX_LIMIT = 6;
const MAX_HISTORY = 2;
const MAX_INPUT = 80;
const MAX_PHRASE_TOKENS = 5;
const MAX_RUN_TOKENS = 6;

/** Turkish letters NFKD does not reduce to a plain letter. */
const TURKISH_FOLD: Readonly<Record<string, string>> = {
  'ı': 'i', 'İ': 'i', 'ş': 's', 'Ş': 's', 'ç': 'c', 'Ç': 'c',
  'ğ': 'g', 'Ğ': 'g', 'ö': 'o', 'Ö': 'o', 'ü': 'u', 'Ü': 'u',
};

/** Words that mean the reader is already writing a question, not a product name. */
const QUESTION_WORDS = new Set([
  'what', 'which', 'why', 'where', 'when', 'who', 'whose', 'how', 'is', 'are', 'was',
  'were', 'do', 'does', 'did', 'can', 'could', 'should', 'would', 'will', 'the', 'a', 'an',
  'and', 'or', 'for', 'with', 'about', 'my', 'i', 'best', 'vs', 'versus',
  'ne', 'hangi', 'neden', 'niye', 'nasil', 'nasıl', 'nerede', 'nereden', 'kim',
  'mi', 'mı', 'mu', 'mü', 've', 'ile', 'bir', 'bu', 'şu', 'su', 'için', 'icin', 'en',
  'iyi', 'alınır', 'alinir', 'sorun', 'sorunlar', 'sorunları', 'sorunlari', 'fiyat',
  'fiyatı', 'fiyati', 'ucuz', 'tavsiye', 'öneri', 'oneri', 'karşılaştır', 'karsilastir',
  'alternatif', 'alternatifleri',
]);

/** Lowercase with Turkish letters and accents folded to their ASCII roots. */
function fold(text: string): string {
  return text
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .replace(/[ıİşŞçÇğĞöÖüÜ]/gu, (char) => TURKISH_FOLD[char] ?? char)
    .toLowerCase();
}

type Token = { text: string; start: number; end: number };
type SearchToken = { text: string; start: number | null; end: number | null };
type Match = { quality: number; ranges: [number, number][] };
type CatalogHit = Match & { id: number; exact: boolean };
type Phrase = { text: string; ranges: [number, number][] };

/** The words of a text, folded, each with its range in the original text. */
function tokensOf(raw: string): Token[] {
  const tokens: Token[] = [];
  for (const found of raw.matchAll(/[\p{L}\p{N}]+/gu)) {
    const start = found.index ?? 0;
    tokens.push({ text: fold(found[0]), start, end: start + found[0].length });
  }
  return tokens;
}

/** The names a row can be found by: its label, model and aliases, with and without the brand. */
function identityKeys(row: CatalogIndexRow): string[] {
  const brand = normalizeIdentity(row.b ?? '');
  const keys = new Set<string>();
  for (const name of [row.l, row.m, ...(row.a ?? [])]) {
    if (typeof name !== 'string') continue;
    const full = normalizeIdentity(name);
    if (full.length < 2) continue;
    keys.add(full);
    if (brand && full.startsWith(brand)) {
      const bare = full.slice(brand.length);
      if (bare.length >= 2) keys.add(bare);
    }
  }
  return [...keys];
}

type Prepared = {
  id: number;
  text: string;
  search: SearchToken[];
  keys: string[];
  brand: string;
  category: string;
  findings: number;
  order: number;
};

type TokenEntry = { token: string; ids: number[] };
type RunEntry = { run: string; id: number; start: number | null; end: number | null };

type Built = {
  candidates: Prepared[];
  tokenIndex: TokenEntry[];
  runIndex: RunEntry[];
  membersByCategory: Map<string, number[]>;
};

function compareText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function lowerBound<T>(list: readonly T[], key: string, read: (value: T) => string): number {
  let low = 0;
  let high = list.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (compareText(read(list[middle]), key) < 0) low = middle + 1;
    else high = middle;
  }
  return low;
}

/** Every entry whose key starts with the prefix, in sorted order. */
function entriesWithPrefix<T>(list: readonly T[], prefix: string, read: (value: T) => string): T[] {
  const out: T[] = [];
  for (let index = lowerBound(list, prefix, read); index < list.length; index += 1) {
    if (!read(list[index]).startsWith(prefix)) break;
    out.push(list[index]);
  }
  return out;
}

function addRun(runs: Map<string, RunEntry>, entry: RunEntry): void {
  const mapKey = `${entry.id}:${entry.run}`;
  const existing = runs.get(mapKey);
  if (!existing) {
    runs.set(mapKey, entry);
  } else if (existing.start === null && entry.start !== null) {
    runs.set(mapKey, entry);
  }
}

/** The compact word runs of a candidate, used when a model is typed without its spaces. */
function addRuns(
  runs: Map<string, RunEntry>,
  id: number,
  tokens: readonly Token[],
  display: boolean,
): void {
  for (let start = 0; start < tokens.length; start += 1) {
    let run = '';
    const stop = Math.min(tokens.length, start + MAX_RUN_TOKENS);
    for (let end = start; end < stop; end += 1) {
      run += tokens[end].text;
      if (end === start) continue;
      addRun(runs, {
        run,
        id,
        start: display ? tokens[start].start : null,
        end: display ? tokens[end].end : null,
      });
    }
  }
}

function build(index: readonly CatalogIndexRow[]): Built {
  const candidates: Prepared[] = [];
  const runs = new Map<string, RunEntry>();
  const seen = new Set<string>();

  for (const row of index) {
    const text = (row.l ?? '').trim();
    if (!text) continue;
    const identity = normalizeIdentity(text);
    if (!identity || seen.has(identity)) continue;
    seen.add(identity);

    const labelTokens = tokensOf(text);
    if (labelTokens.length === 0) continue;
    const id = candidates.length;
    const search: SearchToken[] = labelTokens.map((token) => ({
      text: token.text,
      start: token.start,
      end: token.end,
    }));
    const aliases = [row.m, ...(row.a ?? [])].filter(
      (name): name is string => typeof name === 'string' && name.trim().length > 0,
    );
    addRuns(runs, id, labelTokens, true);
    for (const alias of aliases) {
      const aliasTokens = tokensOf(alias);
      addRuns(runs, id, aliasTokens, false);
      for (const token of aliasTokens) {
        search.push({ text: token.text, start: null, end: null });
      }
    }

    candidates.push({
      id,
      text,
      search,
      keys: identityKeys(row),
      brand: normalizeIdentity(row.b ?? ''),
      category: row.c ?? '',
      findings: Number.isFinite(row.n) ? row.n : 0,
      order: id,
    });
  }

  const postings = new Map<string, number[]>();
  const membersByCategory = new Map<string, number[]>();

  for (const candidate of candidates) {
    const seenTokens = new Set<string>();
    for (const token of candidate.search) {
      if (seenTokens.has(token.text)) continue;
      seenTokens.add(token.text);
      const list = postings.get(token.text);
      if (list) list.push(candidate.id);
      else postings.set(token.text, [candidate.id]);
    }

    const members = membersByCategory.get(candidate.category);
    if (members) members.push(candidate.id);
    else membersByCategory.set(candidate.category, [candidate.id]);
  }

  const tokenIndex = [...postings.entries()]
    .map(([token, ids]) => ({ token, ids }))
    .sort((a, b) => compareText(a.token, b.token));
  const runIndex = [...runs.values()].sort(
    (a, b) => compareText(a.run, b.run) || a.id - b.id || (a.start ?? -1) - (b.start ?? -1),
  );

  return { candidates, tokenIndex, runIndex, membersByCategory };
}

function mergeRanges(ranges: readonly [number, number][]): [number, number][] {
  const sorted = ranges.map(([start, end]): [number, number] => [start, end]);
  sorted.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const out: [number, number][] = [];
  for (const range of sorted) {
    const last = out[out.length - 1];
    if (last && range[0] <= last[1]) last[1] = Math.max(last[1], range[1]);
    else out.push(range);
  }
  return out;
}

/**
 * How well the typed tokens match a candidate's tokens. Every typed token must
 * prefix a later candidate token, so the input can stop anywhere but cannot
 * skip a word or misspell one.
 */
function matchTokens(query: readonly string[], tokens: readonly SearchToken[]): Match | null {
  let cursor = 0;
  let total = 0;
  let first = -1;
  let previous = -1;
  let adjacent = 0;
  const ranges: [number, number][] = [];

  for (const wanted of query) {
    let found = -1;
    for (let index = cursor; index < tokens.length; index += 1) {
      if (tokens[index].text.startsWith(wanted)) {
        found = index;
        break;
      }
    }
    if (found < 0) return null;

    const token = tokens[found];
    if (first < 0) first = found;
    if (previous >= 0 && found === previous + 1) adjacent += 1;
    previous = found;
    total += wanted === token.text ? 1 : 0.6 + 0.4 * (wanted.length / token.text.length);
    if (token.start !== null && token.end !== null) ranges.push([token.start, token.end]);
    cursor = found + 1;
  }

  let quality = total / query.length;
  if (first === 0) quality += 0.06;
  if (adjacent === query.length - 1) quality += 0.04;
  return { quality: Math.min(1, quality), ranges: mergeRanges(ranges) };
}

/** A compact run that starts with the typed text, for model numbers typed without spaces. */
function matchCompactRun(tokens: readonly Token[], compact: string): Match | null {
  for (let start = 0; start < tokens.length; start += 1) {
    let run = '';
    let end = start;
    for (; end < tokens.length && run.length < compact.length; end += 1) run += tokens[end].text;
    if (!run.startsWith(compact)) continue;
    const last = Math.max(start, end - 1);
    return {
      quality: 0.55 + 0.45 * Math.min(1, compact.length / run.length),
      ranges: [[tokens[start].start, tokens[last].end]],
    };
  }
  return null;
}

function findCatalog(
  built: Built,
  query: readonly string[],
  compact: string,
  inputIdentity: string,
): CatalogHit[] {
  const hits = new Map<number, Match>();
  const first = query[0];

  for (const entry of entriesWithPrefix(built.tokenIndex, first, (value) => value.token)) {
    for (const id of entry.ids) {
      if (hits.has(id)) continue;
      const found = matchTokens(query, built.candidates[id].search);
      if (found) hits.set(id, found);
    }
  }

  if (compact.length >= 2) {
    for (const entry of entriesWithPrefix(built.runIndex, compact, (value) => value.run)) {
      const quality = 0.55 + 0.45 * Math.min(1, compact.length / entry.run.length);
      const ranges: [number, number][] =
        entry.start !== null && entry.end !== null ? [[entry.start, entry.end]] : [];
      const current = hits.get(entry.id);
      if (!current) hits.set(entry.id, { quality, ranges });
      else if (current.ranges.length === 0 && ranges.length > 0) current.ranges = ranges;
    }
  }

  return [...hits.entries()]
    .map(([id, match]) => ({
      id,
      quality: match.quality,
      ranges: match.ranges,
      exact: inputIdentity.length > 0 && built.candidates[id].keys.includes(inputIdentity),
    }))
    .sort(
      (a, b) =>
        Number(b.exact) - Number(a.exact) ||
        b.quality - a.quality ||
        built.candidates[b.id].findings - built.candidates[a.id].findings ||
        built.candidates[a.id].order - built.candidates[b.id].order,
    );
}

function findHistory(
  history: readonly SuggestHistory[],
  query: readonly string[],
  compact: string,
  inputIdentity: string,
  limit: number,
): Suggestion[] {
  const sorted = history
    .map((entry, index) => ({ entry, index }))
    .sort((a, b) => b.entry.at - a.entry.at || a.index - b.index);

  const seen = new Set<string>();
  const ranked: { text: string; match: Match; position: number; at: number; order: number }[] = [];
  let position = 0;

  for (const { entry, index } of sorted) {
    const text = entry.text.trim();
    if (!text) continue;
    const identity = normalizeIdentity(text);
    if (!identity || identity === inputIdentity || seen.has(identity)) continue;
    seen.add(identity);
    const tokens = tokensOf(text);
    if (tokens.length === 0) continue;
    const itemPosition = position;
    position += 1;
    const match = matchTokens(query, tokens) ?? matchCompactRun(tokens, compact);
    if (!match) continue;
    ranked.push({ text, match, position: itemPosition, at: entry.at, order: index });
  }

  const total = Math.max(1, position);
  return ranked
    .map((item) => {
      const recency = 1 - item.position / (2 * total);
      return { ...item, score: item.match.quality * recency };
    })
    .sort(
      (a, b) =>
        b.score - a.score ||
        b.at - a.at ||
        a.order - b.order,
    )
    .slice(0, Math.max(0, limit))
    .map((item) => ({ text: item.text, kind: 'history', match: item.match.ranges }));
}

/**
 * The one product a typed prefix has resolved to, or null while it is still
 * ambiguous. An exact name key wins over a prefix; a single catalog match wins
 * on its own; several prefix matches stay ambiguous.
 */
function resolveProduct(built: Built, hits: readonly CatalogHit[], inputIdentity: string): number | null {
  const exact = hits.filter((hit) => built.candidates[hit.id].keys.includes(inputIdentity));
  const exactIds = new Set(exact.map((hit) => hit.id));
  if (exact.length > 0 && exactIds.size === 1) return exact[0].id;
  if (hits.length === 1) return hits[0].id;
  return null;
}

/** The product the templates should name, with the ranges of the typed input inside it. */
function catalogPhrase(built: Built, hits: readonly CatalogHit[], id: number): Phrase {
  const hit = hits.find((item) => item.id === id);
  return { text: built.candidates[id].text, ranges: hit ? hit.ranges : [] };
}

/** A typed product phrase, its first letter in sentence case. */
function typedPhrase(input: string): Phrase {
  const clean = input.replace(/[?!.,;:]+$/g, '').replace(/\s+/g, ' ').trim();
  const text = clean ? clean[0].toUpperCase() + clean.slice(1) : clean;
  return { text, ranges: text ? [[0, text.length]] : [] };
}

/** Whether the typed phrase is a product name enough for question templates. */
function isProductPhrase(input: string, tokens: readonly string[]): boolean {
  if (tokens.length === 0 || tokens.length > MAX_PHRASE_TOKENS) return false;
  if (/[?!.]$/.test(input)) return false;
  if (tokens.some((token) => QUESTION_WORDS.has(token))) return false;
  if (tokens.length === 1) {
    const token = tokens[0];
    return token.length >= 3 && /\p{L}/u.test(token) && /\d/.test(token);
  }
  return tokens.some((token) => /\d/.test(token));
}

/** A rival in the same category, preferring another brand and then more findings. */
function siblingOf(built: Built, id: number): string | null {
  const self = built.candidates[id];
  if (!self.category) return null;
  const peers = built.membersByCategory.get(self.category) ?? [];
  let best: Prepared | null = null;

  for (const peerId of peers) {
    if (peerId === id) continue;
    const peer = built.candidates[peerId];
    if (!best) {
      best = peer;
      continue;
    }
    const peerIsOtherBrand = peer.brand !== self.brand;
    const bestIsOtherBrand = best.brand !== self.brand;
    if (peerIsOtherBrand !== bestIsOtherBrand) {
      if (peerIsOtherBrand) best = peer;
      continue;
    }
    if (peer.findings > best.findings) best = peer;
    else if (peer.findings === best.findings && peer.order < best.order) best = peer;
  }

  return best ? best.text : null;
}

function buildTemplates(phrase: Phrase, sibling: string | null, language: 'tr' | 'en'): Suggestion[] {
  const parts: { prefix: string; suffix: string; mode: SuggestionMode }[] =
    language === 'tr'
      ? [
          { prefix: '', suffix: ' kronik sorunlar', mode: 'research' },
          { prefix: '', suffix: ' alınır mı', mode: 'research' },
          { prefix: '', suffix: ' ikinci el nelere dikkat', mode: 'research' },
          { prefix: '', suffix: ' alternatifleri', mode: 'alternative' },
          ...(sibling ? [{ prefix: '', suffix: ` vs ${sibling}`, mode: 'alternative' as const }] : []),
          { prefix: '', suffix: ' geri çağırma', mode: 'research' },
        ]
      : [
          { prefix: '', suffix: ' known problems', mode: 'research' },
          { prefix: 'Is the ', suffix: ' worth it', mode: 'research' },
          { prefix: '', suffix: ' used buying checklist', mode: 'research' },
          { prefix: '', suffix: ' alternatives', mode: 'alternative' },
          ...(sibling ? [{ prefix: '', suffix: ` vs ${sibling}`, mode: 'alternative' as const }] : []),
          { prefix: '', suffix: ' recall', mode: 'research' },
        ];

  return parts.map((part) => ({
    text: `${part.prefix}${phrase.text}${part.suffix}`,
    kind: 'kriko',
    match: phrase.ranges.map(
      ([start, end]): [number, number] => [start + part.prefix.length, end + part.prefix.length],
    ),
    mode: part.mode,
  }));
}

export function createSuggester(catalogIndex: readonly CatalogIndexRow[]): Suggester {
  const built = build(catalogIndex);

  return {
    suggest(input: string, ctx: SuggestContext): Suggestion[] {
      if (typeof input !== 'string' || input.length > MAX_INPUT || input.includes('://')) return [];
      const query = input.trim();
      if (query.length < 2) return [];

      const queryTokens = tokensOf(query).map((token) => token.text);
      if (queryTokens.length === 0) return [];
      if (queryTokens.length === 1 && queryTokens[0].length < 2) return [];

      const limit = Math.min(
        MAX_LIMIT,
        Math.max(0, Math.floor(ctx.limit ?? DEFAULT_LIMIT)),
      );
      if (limit === 0) return [];

      const compact = queryTokens.join('');
      const inputIdentity = normalizeIdentity(query);
      const language = ctx.language === 'tr' ? 'tr' : 'en';

      const history = findHistory(ctx.history ?? [], queryTokens, compact, inputIdentity, limit);
      const catalog = findCatalog(built, queryTokens, compact, inputIdentity);
      const productId = resolveProduct(built, catalog, inputIdentity);

      let phrase: Phrase | null = null;
      if (productId !== null) phrase = catalogPhrase(built, catalog, productId);
      else if (isProductPhrase(query, queryTokens)) phrase = typedPhrase(query);

      const sibling = productId !== null ? siblingOf(built, productId) : null;
      const templates = phrase ? buildTemplates(phrase, sibling, language) : [];

      const out: Suggestion[] = [];
      const seen = new Set<string>();
      const push = (suggestion: Suggestion): boolean => {
        const identity = normalizeIdentity(suggestion.text);
        if (!identity || identity === inputIdentity || seen.has(identity)) return false;
        seen.add(identity);
        out.push(suggestion);
        return true;
      };

      const visibleCatalog = catalog.some(
        (hit) => normalizeIdentity(built.candidates[hit.id].text) !== inputIdentity,
      );
      const historyLimit = visibleCatalog || templates.length > 0
        ? Math.min(MAX_HISTORY, limit)
        : limit;
      let historyUsed = 0;
      for (const suggestion of history) {
        if (historyUsed >= historyLimit || out.length >= limit) break;
        if (push(suggestion)) historyUsed += 1;
      }
      for (const hit of catalog) {
        if (out.length >= limit) break;
        push({ text: built.candidates[hit.id].text, kind: 'catalog', match: hit.ranges });
      }
      for (const suggestion of templates) {
        if (out.length >= limit) break;
        push(suggestion);
      }

      return out;
    },
  };
}
