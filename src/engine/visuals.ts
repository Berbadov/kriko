/**
 * The visual block language an answer can carry.
 *
 * Prose alone reads as a wall on a phone. The agent may therefore place a
 * fenced block whose language is `kriko` and whose body is one JSON object
 * naming a small visual type: a verdict gauge, a severity list, a comparison,
 * a price range, pros and cons, a timeline, a spec grid or product cards.
 *
 * Everything here is pure text in, plain objects out: no React Native import,
 * so the offline suite can prove the parser, the caps and the plain-text
 * reduction that copy, share, history and voice all read.
 *
 *   ```kriko
 *   {"type":"verdict","title":"Dualogic clutch","level":"caution","score":55,"line":"Budget for a rebuild."}
 *   ```
 *
 * A block that is malformed, of an unknown type, or larger than a small cap is
 * dropped: the prose around it stays, and the reader never sees JSON.
 */

import type { Source } from './types';

export type VisualLevel = 'good' | 'caution' | 'avoid' | 'unknown';
export type IssueSeverity = 'high' | 'medium' | 'low';
export type IssueFrequency = 'common' | 'some' | 'rare';

export interface VerdictVisual {
  type: 'verdict';
  title: string;
  level: VisualLevel;
  score?: number;
  line: string;
}

export interface IssueItem {
  name: string;
  severity: IssueSeverity;
  frequency?: IssueFrequency;
  cost?: string;
  cites?: number[];
}

export interface IssuesVisual {
  type: 'issues';
  items: IssueItem[];
}

export interface CompareRow {
  label: string;
  values: (string | number)[];
  better?: 'higher' | 'lower';
}

export interface CompareVisual {
  type: 'compare';
  items: string[];
  rows: CompareRow[];
}

export interface PricePoint {
  amount: number;
  label: string;
}

export interface PriceVisual {
  type: 'price';
  currency: string;
  low: number;
  typical: number;
  high: number;
  points?: PricePoint[];
}

export interface ProsConsVisual {
  type: 'proscons';
  pros: string[];
  cons: string[];
}

export interface TimelineItem {
  when: string;
  what: string;
}

export interface TimelineVisual {
  type: 'timeline';
  items: TimelineItem[];
}

export interface SpecItem {
  label: string;
  value: string;
}

export interface SpecsVisual {
  type: 'specs';
  rows: SpecItem[];
}

export interface ProductItem {
  name: string;
  price?: string;
  shop?: string;
  url?: string;
  why: string;
}

export interface ProductsVisual {
  type: 'products';
  items: ProductItem[];
}

/** Cards for places a `find_places` lookup returned: only their source numbers travel. */
export interface PlacesVisual {
  type: 'places';
  cites: number[];
}

export type Visual =
  | PlacesVisual
  | VerdictVisual
  | IssuesVisual
  | CompareVisual
  | PriceVisual
  | ProsConsVisual
  | TimelineVisual
  | SpecsVisual
  | ProductsVisual;

export const VISUAL_TYPES = [
  'verdict',
  'issues',
  'compare',
  'price',
  'proscons',
  'timeline',
  'specs',
  'products',
  'places',
] as const;

/** One block may not carry more than this many characters of JSON. */
export const MAX_BLOCK_CHARS = 6000;
/** At most this many visual blocks are drawn from one answer. */
export const MAX_VISUALS = 6;

const MAX_STRING = 400;
const MAX_ITEMS = 8;

/**
 * A fence line that opens a block: ```kriko, or any other language label. A
 * label other than `kriko` is only used when its body really is a visual's
 * JSON object: the model sometimes writes ```json, and a reader must never see
 * that JSON as prose.
 */
const OPEN_FENCE = /^[ \t]*```+[ \t]*([A-Za-z0-9_+-]+)[ \t]*$/;
/** A closing fence line: three or more backticks and nothing else. */
const CLOSE_FENCE = /^[ \t]*```+[ \t]*$/;

export interface VisualFence {
  /** Offset of the opening fence line. */
  start: number;
  /** Offset just past the closing fence line, or the end of the text. */
  end: number;
  bodyStart: number;
  bodyEnd: number;
  closed: boolean;
}

/** Every `kriko` fence in the answer, with offsets, closed or not. */
export function scanVisualFences(source: string): VisualFence[] {
  const fences: VisualFence[] = [];
  let index = 0;
  let open: { start: number; bodyStart: number; own: boolean } | null = null;
  while (index <= source.length) {
    const newline = source.indexOf('\n', index);
    const lineEnd = newline === -1 ? source.length : newline;
    const line = source.slice(index, lineEnd).replace(/\r$/, '');
    if (!open) {
      const opener = OPEN_FENCE.exec(line);
      if (opener) {
        open = {
          start: index,
          bodyStart: newline === -1 ? source.length : newline + 1,
          own: opener[1].toLowerCase() === 'kriko',
        };
      }
    } else if (CLOSE_FENCE.test(line)) {
      // A fence of another label counts only when it really holds a visual.
      if (open.own || parseVisualBlock(source.slice(open.bodyStart, index))) {
        fences.push({ start: open.start, end: lineEnd, bodyStart: open.bodyStart, bodyEnd: index, closed: true });
      }
      open = null;
    }
    if (newline === -1) break;
    index = newline + 1;
  }
  if (open) {
    // Still arriving: a `kriko` fence is a block; another label is one only
    // when it has already begun an object, so prose is never swallowed.
    const body = source.slice(open.bodyStart);
    if (open.own || body.trimStart().startsWith('{')) {
      fences.push({
        start: open.start,
        end: source.length,
        bodyStart: open.bodyStart,
        bodyEnd: source.length,
        closed: false,
      });
    }
  }
  return fences;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function textOf(value: unknown, max = MAX_STRING): string | undefined {
  if (typeof value !== 'string') return undefined;
  const text = value.replace(/\s+/g, ' ').trim();
  return text ? text.slice(0, max) : undefined;
}

function numberOf(value: unknown, min: number, max: number): number | undefined {
  const number = typeof value === 'number'
    ? value
    : typeof value === 'string'
      ? numericValue(value)
      : null;
  if (number === null || !Number.isFinite(number) || number < min || number > max) return undefined;
  return number;
}

function citesOf(value: unknown): number[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const numbers: number[] = [];
  for (const entry of value.slice(0, MAX_ITEMS)) {
    const number = typeof entry === 'number' ? entry : NaN;
    if (Number.isInteger(number) && number > 0 && number < 1000 && !numbers.includes(number)) {
      numbers.push(number);
    }
  }
  return numbers.length ? numbers : undefined;
}

/** A page-like URL only: a listing must open something, not a scheme or a word. */
function urlOf(value: unknown): string | undefined {
  const text = textOf(value, 300);
  return text && /^https?:\/\/[^\s]+$/i.test(text) ? text : undefined;
}

function levelOf(value: unknown): VisualLevel {
  return value === 'good' || value === 'caution' || value === 'avoid' ? value : 'unknown';
}

function severityOf(value: unknown): IssueSeverity | undefined {
  return value === 'high' || value === 'medium' || value === 'low' ? value : undefined;
}

function frequencyOf(value: unknown): IssueFrequency | undefined {
  return value === 'common' || value === 'some' || value === 'rare' ? value : undefined;
}

function listOf(value: unknown, max: number): unknown[] {
  return Array.isArray(value) ? value.slice(0, max) : [];
}

function stringsOf(value: unknown, max: number): string[] {
  const out: string[] = [];
  for (const entry of listOf(value, max)) {
    const text = textOf(entry);
    if (text) out.push(text);
  }
  return out;
}

function verdictOf(raw: Record<string, unknown>): VerdictVisual | null {
  const title = textOf(raw.title, 140);
  if (!title) return null;
  const score = numberOf(raw.score, 0, 100);
  return {
    type: 'verdict',
    title,
    level: levelOf(raw.level),
    ...(score === undefined ? {} : { score: Math.round(score) }),
    line: textOf(raw.line, 320) ?? '',
  };
}

function issuesOf(raw: Record<string, unknown>): IssuesVisual | null {
  const items: IssueItem[] = [];
  for (const entry of listOf(raw.items, 10)) {
    if (!isRecord(entry)) continue;
    const name = textOf(entry.name, 160);
    const severity = severityOf(entry.severity);
    if (!name || !severity) continue;
    items.push({
      name,
      severity,
      ...(frequencyOf(entry.frequency) ? { frequency: frequencyOf(entry.frequency) } : {}),
      ...(textOf(entry.cost, 60) ? { cost: textOf(entry.cost, 60) } : {}),
      ...(citesOf(entry.cites) ? { cites: citesOf(entry.cites) } : {}),
    });
  }
  return items.length ? { type: 'issues', items } : null;
}

function compareOf(raw: Record<string, unknown>): CompareVisual | null {
  const items = stringsOf(raw.items, 6);
  if (items.length < 2) return null;
  const rows: CompareRow[] = [];
  for (const entry of listOf(raw.rows, 12)) {
    if (!isRecord(entry)) continue;
    const label = textOf(entry.label, 80);
    if (!label) continue;
    const rawValues = listOf(entry.values, items.length);
    const values: (string | number)[] = items.map((_, column) => {
      const value = rawValues[column];
      if (typeof value === 'number' && Number.isFinite(value)) return value;
      if (typeof value === 'string') return value.replace(/\s+/g, ' ').trim().slice(0, 60);
      return '';
    });
    if (values.every((value) => value === '')) continue;
    const better = entry.better === 'higher' || entry.better === 'lower' ? entry.better : undefined;
    rows.push({ label, values, ...(better ? { better } : {}) });
  }
  return rows.length ? { type: 'compare', items, rows } : null;
}

function priceOf(raw: Record<string, unknown>): PriceVisual | null {
  const low = numberOf(raw.low, 0, 1_000_000_000);
  const high = numberOf(raw.high, 0, 1_000_000_000);
  if (low === undefined || high === undefined || high < low) return null;
  const typical = numberOf(raw.typical, 0, 1_000_000_000) ?? low;
  const points: PricePoint[] = [];
  for (const entry of listOf(raw.points, 8)) {
    if (!isRecord(entry)) continue;
    const amount = numberOf(entry.amount, 0, 1_000_000_000);
    const label = textOf(entry.label, 60);
    if (amount === undefined || !label) continue;
    points.push({ amount, label });
  }
  return {
    type: 'price',
    currency: textOf(raw.currency, 8) ?? '',
    low,
    typical: Math.min(high, Math.max(low, typical)),
    high,
    ...(points.length ? { points } : {}),
  };
}

function prosConsOf(raw: Record<string, unknown>): ProsConsVisual | null {
  const pros = stringsOf(raw.pros, 8);
  const cons = stringsOf(raw.cons, 8);
  return pros.length || cons.length ? { type: 'proscons', pros, cons } : null;
}

function timelineOf(raw: Record<string, unknown>): TimelineVisual | null {
  const items: TimelineItem[] = [];
  for (const entry of listOf(raw.items, 12)) {
    if (!isRecord(entry)) continue;
    const when = textOf(entry.when, 60);
    const what = textOf(entry.what, 320);
    if (when && what) items.push({ when, what });
  }
  return items.length ? { type: 'timeline', items } : null;
}

function specsOf(raw: Record<string, unknown>): SpecsVisual | null {
  const rows: SpecItem[] = [];
  for (const entry of listOf(raw.rows, 16)) {
    if (!isRecord(entry)) continue;
    const label = textOf(entry.label, 60);
    const value = textOf(entry.value, 160);
    if (label && value) rows.push({ label, value });
  }
  return rows.length ? { type: 'specs', rows } : null;
}

function productsOf(raw: Record<string, unknown>): ProductsVisual | null {
  const items: ProductItem[] = [];
  for (const entry of listOf(raw.items, 6)) {
    if (!isRecord(entry)) continue;
    const name = textOf(entry.name, 160);
    const url = urlOf(entry.url);
    if (!name || !url) continue;
    items.push({
      name,
      url,
      why: textOf(entry.why, 240) ?? '',
      ...(textOf(entry.price, 60) ? { price: textOf(entry.price, 60) } : {}),
      ...(textOf(entry.shop, 60) ? { shop: textOf(entry.shop, 60) } : {}),
    });
  }
  return items.length ? { type: 'products', items } : null;
}

function placesOf(raw: Record<string, unknown>): PlacesVisual | null {
  const cites = citesOf(raw.cites);
  return cites ? { type: 'places', cites } : null;
}

/** One JSON body as a visual, or null when it is not one this app draws. */
export function parseVisualBlock(body: string): Visual | null {
  const trimmed = body.trim();
  if (!trimmed || trimmed.length > MAX_BLOCK_CHARS) return null;
  let raw: unknown;
  try {
    raw = JSON.parse(trimmed);
  } catch {
    return null;
  }
  if (!isRecord(raw) || typeof raw.type !== 'string') return null;
  switch (raw.type) {
    case 'verdict': return verdictOf(raw);
    case 'issues': return issuesOf(raw);
    case 'compare': return compareOf(raw);
    case 'price': return priceOf(raw);
    case 'proscons': return prosConsOf(raw);
    case 'timeline': return timelineOf(raw);
    case 'specs': return specsOf(raw);
    case 'products': return productsOf(raw);
    case 'places': return placesOf(raw);
    default: return null;
  }
}

/** A run of the answer: prose, one drawn block, or a block still arriving. */
export type AnswerSegment =
  | { kind: 'prose'; text: string }
  | { kind: 'visual'; visual: Visual }
  | { kind: 'pending' };

/**
 * Split an answer into prose and visual segments. Prose is left exactly as
 * written so Markdown's own parser sees the same text it always did. A block
 * that does not parse leaves no trace; an unfinished fence at the end of a
 * streaming answer becomes one `pending` segment for the skeleton.
 */
export function parseAnswerSegments(source: string, maxVisuals = MAX_VISUALS): AnswerSegment[] {
  const fences = scanVisualFences(source);
  if (!fences.length) return source.trim() ? [{ kind: 'prose', text: source }] : [];

  const out: AnswerSegment[] = [];
  const addProse = (text: string) => {
    if (text.trim()) out.push({ kind: 'prose', text });
  };
  let cursor = 0;
  let drawn = 0;
  for (const fence of fences) {
    addProse(source.slice(cursor, fence.start));
    cursor = fence.end;
    if (!fence.closed) {
      out.push({ kind: 'pending' });
      continue;
    }
    if (drawn >= maxVisuals) continue;
    const visual = parseVisualBlock(source.slice(fence.bodyStart, fence.bodyEnd));
    if (!visual) continue;
    drawn += 1;
    out.push({ kind: 'visual', visual });
  }
  addProse(source.slice(cursor));
  return out;
}

/** The answer without its visual fences: what the prose actually says. */
export function proseWithoutVisuals(source: string): string {
  const fences = scanVisualFences(source);
  if (!fences.length) return source;
  const parts: string[] = [];
  let cursor = 0;
  for (const fence of fences) {
    parts.push(source.slice(cursor, fence.start));
    cursor = fence.end;
  }
  parts.push(source.slice(cursor));
  return parts.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

/**
 * Hold each fence behind a token, so the answer's chatty clean-up can run on
 * the prose alone and the blocks come back byte for byte.
 */
export function holdVisualFences(source: string): { text: string; restore: (value: string) => string } {
  const fences = scanVisualFences(source);
  if (!fences.length) return { text: source, restore: (value) => value };
  let text = '';
  let cursor = 0;
  fences.forEach((fence, index) => {
    text += `${source.slice(cursor, fence.start)}\u0000KRIKO${index}\u0000`;
    cursor = fence.end;
  });
  text += source.slice(cursor);
  return {
    text,
    restore: (value) => value.replace(/\u0000KRIKO(\d+)\u0000/g, (_, index: string) => {
      const fence = fences[Number(index)];
      return fence ? source.slice(fence.start, fence.end) : '';
    }),
  };
}

/* ---------------------------------------------------------------- citations -- */

function bracketNumbers(text: string, out: number[]): void {
  for (const match of text.matchAll(/\[([0-9][0-9\s,–-]*)\]/g)) {
    for (const part of match[1].split(',')) {
      const token = part.trim();
      const range = /^(\d{1,3})\s*[–-]\s*(\d{1,3})$/.exec(token);
      if (range) {
        for (let n = Number(range[1]); n <= Number(range[2]); n += 1) out.push(n);
      } else if (/^\d{1,3}$/.test(token)) {
        out.push(Number(token));
      }
    }
  }
}

function stringsIn(value: unknown, out: string[]): void {
  if (typeof value === 'string') out.push(value);
  else if (Array.isArray(value)) for (const entry of value) stringsIn(entry, out);
  else if (isRecord(value)) for (const entry of Object.values(value)) stringsIn(entry, out);
}

function citesIn(value: unknown, out: number[]): void {
  if (Array.isArray(value)) {
    for (const entry of value) citesIn(entry, out);
    return;
  }
  if (!isRecord(value)) return;
  for (const [key, entry] of Object.entries(value)) {
    if (key === 'cites' && Array.isArray(entry)) {
      for (const number of entry) {
        if (typeof number === 'number' && Number.isInteger(number) && number > 0 && number < 1000) {
          out.push(number);
        }
      }
    } else {
      citesIn(entry, out);
    }
  }
}

/**
 * The source numbers a visual block cites, from its `cites` arrays and any
 * `[n]` marker inside its strings. Numeric comparison values are numbers, not
 * citations, so they are never counted here.
 */
export function visualCiteNumbers(source: string): number[] {
  const numbers: number[] = [];
  for (const fence of scanVisualFences(source)) {
    if (!fence.closed) continue;
    const body = source.slice(fence.bodyStart, fence.bodyEnd);
    if (body.length > MAX_BLOCK_CHARS) continue;
    let raw: unknown;
    try {
      raw = JSON.parse(body.trim());
    } catch {
      continue;
    }
    if (!isRecord(raw) || typeof raw.type !== 'string') continue;
    const strings: string[] = [];
    stringsIn(raw, strings);
    for (const text of strings) bracketNumbers(text, numbers);
    citesIn(raw, numbers);
  }
  return [...new Set(numbers)];
}

/* --------------------------------------------------------------- plain text -- */

const LEVEL_WORD: Record<VisualLevel, string> = {
  good: 'Good',
  caution: 'Caution',
  avoid: 'Avoid',
  unknown: 'Unknown',
};

const SEVERITY_WORD: Record<IssueSeverity, string> = {
  high: 'High',
  medium: 'Medium',
  low: 'Low',
};

const FREQUENCY_WORD: Record<IssueFrequency, string> = {
  common: 'common',
  some: 'some',
  rare: 'rare',
};

function citeSuffix(cites?: number[]): string {
  return cites?.length ? ` [${cites.join(', ')}]` : '';
}

/** One visual as the words a copy, a share card, a history row or a voice can carry. */
export function visualToPlainText(visual: Visual): string {
  switch (visual.type) {
    case 'verdict': {
      const score = visual.score === undefined ? '' : ` ${visual.score}/100`;
      return `Verdict: ${LEVEL_WORD[visual.level]}${score}. ${visual.title}${visual.line ? ` — ${visual.line}` : ''}`;
    }
    case 'issues':
      return visual.items
        .map((item) => {
          const frequency = item.frequency ? `, ${FREQUENCY_WORD[item.frequency]}` : '';
          const cost = item.cost ? `, ${item.cost}` : '';
          return `- ${SEVERITY_WORD[item.severity]}${frequency}: ${item.name}${cost}${citeSuffix(item.cites)}`;
        })
        .join('\n');
    case 'compare':
      return [
        `Compare: ${visual.items.join(' vs ')}`,
        ...visual.rows.map((row) => {
          const winner = row.better ? bestColumn(row) : -1;
          const cells = visual.items.map((item, column) => {
            const value = row.values[column] ?? '';
            return `${item} ${value}${column === winner ? ' (best)' : ''}`;
          });
          return `- ${row.label}: ${cells.join('; ')}`;
        }),
      ].join('\n');
    case 'price': {
      const money = (amount: number) => formatMoney(amount, visual.currency);
      const points = visual.points?.length
        ? `. ${visual.points.map((point) => `${point.label} ${money(point.amount)}`).join('; ')}`
        : '';
      return `Price: ${money(visual.low)}–${money(visual.high)}, typically ${money(visual.typical)}${points}`;
    }
    case 'proscons':
      return [
        visual.pros.length ? `Pros: ${visual.pros.join('; ')}` : '',
        visual.cons.length ? `Cons: ${visual.cons.join('; ')}` : '',
      ].filter(Boolean).join('\n');
    case 'timeline':
      return visual.items.map((item) => `- ${item.when}: ${item.what}`).join('\n');
    case 'specs':
      return visual.rows.map((row) => `- ${row.label}: ${row.value}`).join('\n');
    case 'products':
      return visual.items
        .map((item) => {
          const price = item.price ? ` (${item.price})` : '';
          const shop = item.shop ? ` at ${item.shop}` : '';
          return `- ${item.name}${price}${shop}${item.why ? `: ${item.why}` : ''}`;
        })
        .join('\n');
    case 'places':
      return `Places:${citeSuffix(visual.cites)}`;
    default:
      return '';
  }
}

/** The answer with every block reduced to its readable summary. */
export function visualsToPlainText(source: string): string {
  const fences = scanVisualFences(source);
  if (!fences.length) return source;
  const parts: string[] = [];
  let cursor = 0;
  for (const fence of fences) {
    parts.push(source.slice(cursor, fence.start));
    cursor = fence.end;
    if (!fence.closed) continue;
    const visual = parseVisualBlock(source.slice(fence.bodyStart, fence.bodyEnd));
    if (visual) parts.push(visualToPlainText(visual));
  }
  parts.push(source.slice(cursor));
  return parts.filter((part) => part.trim()).join('\n\n');
}

/* ------------------------------------------------------------------ helpers -- */

/** A numeric cell, or null for a cell the row cannot measure. */
export function numericValue(value: string | number | undefined): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value !== 'string') return null;
  const match = /^\s*(?:(?:Mex|US|CA|AU|NZ|HK|NT|MX|C|A|S|R)?\$|[₺₼€£¥₹₩₽₪₴₸₱฿]|zł|Kč|Ft|TRY|USD|EUR|GBP|TL|[~≈])?\s*([\-−]?\d+(?:[.,]\d+)*)/i.exec(value);
  if (!match) return null;
  const raw = match[1].replace('−', '-');
  const negative = raw.startsWith('-');
  const token = negative ? raw.slice(1) : raw;
  const lastDot = token.lastIndexOf('.');
  const lastComma = token.lastIndexOf(',');
  let plain: string;
  if (lastDot >= 0 && lastComma >= 0) {
    const decimal = lastDot > lastComma ? '.' : ',';
    const group = decimal === '.' ? ',' : '.';
    const intPart = token.slice(0, Math.max(lastDot, lastComma));
    const tail = token.slice(Math.max(lastDot, lastComma) + 1);
    if (!tail || intPart.includes(decimal)) return null;
    const groups = intPart.split(group);
    if (groups.length > 1 && (groups[0].length < 1 || groups[0].length > 3 || groups[0] === '0' || groups.slice(1).some((g) => g.length !== 3))) {
      return null;
    }
    plain = `${groups.join('')}.${tail}`;
  } else if (lastDot >= 0 || lastComma >= 0) {
    const mark = lastDot >= 0 ? '.' : ',';
    const parts = token.split(mark);
    const tail = parts[parts.length - 1];
    if (parts.length > 2) {
      if (parts[0].length < 1 || parts[0].length > 3 || parts[0] === '0' || parts.slice(1).some((g) => g.length !== 3)) {
        return null;
      }
      plain = parts.join('');
    } else if (tail.length === 3 && parts[0].length >= 1 && parts[0].length <= 3 && parts[0] !== '0') {
      plain = parts.join('');
    } else {
      plain = `${parts[0]}.${tail}`;
    }
  } else {
    plain = token;
  }
  const number = Number(negative ? `-${plain}` : plain);
  return Number.isFinite(number) ? number : null;
}

/** The column a `better` row favours, or -1 when the values do not compare. */
export function bestColumn(row: CompareRow): number {
  if (!row.better) return -1;
  const values = row.values.map(numericValue);
  const usable = values.filter((value): value is number => value !== null);
  if (usable.length < 2) return -1;
  const target = row.better === 'higher' ? Math.max(...usable) : Math.min(...usable);
  return values.findIndex((value) => value === target);
}

/** An amount with its currency: "€399", "1,299 TRY". */
export function formatMoney(amount: number, currency: string): string {
  const digits = Math.abs(amount) >= 100 ? Math.round(amount) : Math.round(amount * 100) / 100;
  const [whole, fraction] = String(digits).split('.');
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const number = fraction ? `${grouped}.${fraction}` : grouped;
  if (!currency) return number;
  return /^[^A-Za-z]{1,3}$/.test(currency) ? `${currency}${number}` : `${number} ${currency}`;
}

/* ------------------------------------------------------------------ products -- */

function pageKey(url: string): string {
  return url.trim().toLowerCase().replace(/#.*$/, '').replace(/\/+$/, '');
}

function pathKey(url: string): string {
  return pageKey(url).replace(/[?#].*$/, '').replace(/^https?:\/\//, '');
}

/**
 * The source a product card may stand on. A listing is never shown without the
 * page the turn actually read: the URLs must name the same page, allowing only
 * for a trailing slash, a fragment or a tracking query.
 */
export function sourceForProduct(item: ProductItem, sources: readonly Source[] | undefined): Source | null {
  if (!item.url || !sources?.length) return null;
  const key = pageKey(item.url);
  const path = pathKey(item.url);
  for (const source of sources) {
    if (pageKey(source.url) === key || pathKey(source.url) === path) return source;
  }
  return null;
}

/** The product cards that have a matching source, in the order the model wrote them. */
export function sourcedProducts(
  visual: ProductsVisual,
  sources: readonly Source[] | undefined,
): { item: ProductItem; source: Source }[] {
  const out: { item: ProductItem; source: Source }[] = [];
  for (const item of visual.items) {
    const source = sourceForProduct(item, sources);
    if (source) out.push({ item, source });
  }
  return out;
}

/** The sources a places block cites that carry a place, in the order written, at most six. */
export function sourcedPlaces(visual: PlacesVisual, sources: readonly Source[] | undefined): Source[] {
  const out: Source[] = [];
  for (const n of visual.cites) {
    const source = sources?.find((entry) => entry.n === n && entry.place);
    if (source && !out.includes(source)) out.push(source);
    if (out.length === 6) break;
  }
  return out;
}

/**
 * An answer that cites places a lookup returned but drew no card for them gets
 * one, so the reader still has Call and Directions when the model forgot the
 * block. An answer that already draws a card, or cites no place, is unchanged.
 */
export function withPlacesCard(answer: string, sources: readonly Source[]): string {
  const placeNumbers = new Set(sources.filter((source) => source.place).map((source) => source.n));
  if (!placeNumbers.size) return answer;
  const drawn = parseAnswerSegments(answer).some(
    (segment) => segment.kind === 'visual' && segment.visual.type === 'places' && sourcedPlaces(segment.visual, sources).length > 0,
  );
  if (drawn) return answer;
  const cited: number[] = [];
  bracketNumbers(proseWithoutVisuals(answer), cited);
  const cites = [...new Set(cited)].filter((n) => placeNumbers.has(n)).slice(0, 6);
  if (!cites.length) return answer;
  return `${answer.trimEnd()}\n\n\`\`\`kriko\n${JSON.stringify({ type: 'places', cites })}\n\`\`\``;
}

/** A short figure rides beside an issue's name; a sentence gets its own line. */
export const longCost = (cost: string): boolean => cost.length > 14 || /\s\S+\s\S+\s/.test(cost);
