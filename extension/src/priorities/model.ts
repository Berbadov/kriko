import { browser } from 'wxt/browser';

export type PriorityKey = 'safety' | 'repair' | 'quiet' | 'resale' | 'price';

export type PriorityLevel = 0 | 1 | 2;

export interface Priority {
  key: PriorityKey;
  en: string;
  tr: string;
  hintEn: string;
  hintTr: string;
  level: PriorityLevel;
}

const STORE = 'kriko.priorities.v1';

export const DEFAULT_PRIORITIES: Priority[] = [
  { key: 'safety', en: 'Safety', tr: 'Güvenlik', hintEn: 'Recalls, fire, injury', hintTr: 'Geri çağırma, yangın, yaralanma', level: 1 },
  { key: 'repair', en: 'Repairability', tr: 'Tamir edilebilirlik', hintEn: 'Parts, service, manuals', hintTr: 'Parça, servis, kılavuz', level: 1 },
  { key: 'quiet', en: 'Quietness', tr: 'Sessizlik', hintEn: 'Noise in daily use', hintTr: 'Günlük kullanımda gürültü', level: 1 },
  { key: 'resale', en: 'Resale value', tr: 'İkinci el değeri', hintEn: 'What it holds', hintTr: 'Ne kadarını korur', level: 1 },
  { key: 'price', en: 'Price', tr: 'Fiyat', hintEn: 'What it costs', hintTr: 'Ne kadara mal olur', level: 1 },
];

export function normalizePriorities(raw: unknown): Priority[] {
  const map = new Map<string, PriorityLevel>();
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as Record<string, unknown>;
      const level = rec.level;
      if (typeof rec.key === 'string' && (level === 0 || level === 1 || level === 2)) {
        map.set(rec.key, level);
      }
    }
  }
  return DEFAULT_PRIORITIES.map((priority) => ({
    ...priority,
    level: map.get(priority.key) ?? priority.level,
  }));
}

export async function loadPriorities(): Promise<Priority[]> {
  try {
    const stored = await browser.storage.local.get(STORE);
    return normalizePriorities(stored[STORE]);
  } catch {
    return DEFAULT_PRIORITIES.map((priority) => ({ ...priority }));
  }
}

export async function savePriorities(priorities: readonly Priority[]): Promise<Priority[]> {
  const normalized = normalizePriorities(priorities);
  await browser.storage.local.set({ [STORE]: normalized }).catch(() => undefined);
  return normalized;
}

export function orderedPriorities(priorities: readonly Priority[]): Priority[] {
  return [...priorities].sort((a, b) => b.level - a.level);
}

export function prioritySummary(priorities: readonly Priority[], language: 'en' | 'tr'): string {
  const names = priorities
    .filter((priority) => priority.level === 2)
    .map((priority) => (language === 'tr' ? priority.tr : priority.en));
  if (!names.length) return language === 'tr' ? 'Sıralama dengeli' : 'Balanced ranking';
  return names.join(' · ');
}
