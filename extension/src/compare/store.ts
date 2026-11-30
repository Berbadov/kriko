import { browser } from 'wxt/browser';

const STORE = 'kriko.compare.items.v1';
const VERDICT_STORE = 'kriko.compare.verdict.v1';
export const COMPARE_LIMIT = 3;

export interface Criterion {
  label: string;
  value: string;
  score?: number;
  winner?: boolean;
  sourceHost?: string;
  sourceUrl?: string;
}

export interface CompareItem {
  id: string;
  title: string;
  price?: string;
  currency?: string;
  host?: string;
  url: string;
  criteria?: Criterion[];
  addedAt: number;
}

export interface CompareVerdict {
  winnerTitle: string;
  summary: string;
  at: number;
}

function clean(raw: unknown): CompareItem[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is CompareItem => Boolean(item) && typeof item === 'object' && typeof (item as CompareItem).title === 'string')
    .slice(0, COMPARE_LIMIT)
    .map((item) => ({
      id: String(item.id || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`),
      title: String(item.title).slice(0, 300),
      price: item.price ? String(item.price).slice(0, 40) : undefined,
      currency: item.currency ? String(item.currency).slice(0, 8) : undefined,
      host: item.host ? String(item.host).slice(0, 160) : undefined,
      url: String(item.url ?? '').slice(0, 1000),
      criteria: Array.isArray(item.criteria)
        ? item.criteria.slice(0, 12).map((row) => ({
          label: String(row.label ?? '').slice(0, 80),
          value: String(row.value ?? '').slice(0, 300),
          ...(typeof row.score === 'number' && Number.isFinite(row.score) ? { score: Math.max(0, Math.min(100, Math.round(row.score))) } : {}),
          ...(row.winner === true ? { winner: true } : {}),
          sourceHost: row.sourceHost ? String(row.sourceHost).slice(0, 160) : undefined,
          sourceUrl: row.sourceUrl ? String(row.sourceUrl).slice(0, 1000) : undefined,
        }))
        : undefined,
      addedAt: Number(item.addedAt) || Date.now(),
    }));
}

export async function loadCompareVerdict(): Promise<CompareVerdict | null> {
  const stored = await browser.storage.local.get(VERDICT_STORE).catch(() => ({})) as Record<string, unknown>;
  const raw = stored[VERDICT_STORE];
  if (!raw || typeof raw !== 'object') return null;
  const rec = raw as Record<string, unknown>;
  if (typeof rec.summary !== 'string' || !rec.summary.trim()) return null;
  return {
    winnerTitle: typeof rec.winnerTitle === 'string' ? rec.winnerTitle : '',
    summary: rec.summary,
    at: Number(rec.at) || Date.now(),
  };
}

export async function saveCompareVerdict(verdict: CompareVerdict | null): Promise<CompareVerdict | null> {
  if (!verdict) {
    await browser.storage.local.remove(VERDICT_STORE).catch(() => undefined);
    return null;
  }
  await browser.storage.local.set({ [VERDICT_STORE]: verdict });
  return verdict;
}

export async function writeCompareItems(items: CompareItem[]): Promise<CompareItem[]> {
  const cleaned = clean(items);
  await browser.storage.local.set({ [STORE]: cleaned });
  return cleaned;
}

export async function loadCompareItems(): Promise<CompareItem[]> {
  const stored = await browser.storage.local.get(STORE).catch(() => ({})) as Record<string, unknown>;
  return clean(stored[STORE]);
}

async function write(items: CompareItem[]): Promise<CompareItem[]> {
  await browser.storage.local.set({ [STORE]: clean(items) });
  return clean(items);
}

export function makeItem(input: Omit<CompareItem, 'id' | 'addedAt'>): CompareItem {
  return {
    ...input,
    id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
    addedAt: Date.now(),
  };
}

export async function addCompareItem(items: CompareItem[], item: CompareItem): Promise<CompareItem[]> {
  const existing = items.find((row) => row.url && row.url === item.url)
    ?? items.find((row) => row.title.toLowerCase() === item.title.toLowerCase());
  if (existing) return items;
  return write([...items, item].slice(0, COMPARE_LIMIT));
}

export async function removeCompareItem(items: CompareItem[], id: string): Promise<CompareItem[]> {
  return write(items.filter((item) => item.id !== id));
}

export async function moveCompareItem(items: CompareItem[], id: string, direction: -1 | 1): Promise<CompareItem[]> {
  const index = items.findIndex((item) => item.id === id);
  const target = index + direction;
  if (index < 0 || target < 0 || target >= items.length) return items;
  const next = [...items];
  [next[index], next[target]] = [next[target], next[index]];
  return write(next);
}

export async function clearCompareItems(): Promise<CompareItem[]> {
  return write([]);
}
