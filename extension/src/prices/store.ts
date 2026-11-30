import {
  effectiveHours,
  isValidPriceWatch,
  normalizeWatch,
  safeProductUrl,
  type PriceWatch,
} from '@engine/priceTrackingCore';

import AsyncStorage from '../storage/async-storage';

const KEY = '@kriko/price-watches-v1';

let queue: Promise<unknown> = Promise.resolve();

export async function loadWatches(): Promise<PriceWatch[]> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    const parsed = JSON.parse(raw || '[]');
    return Array.isArray(parsed) ? parsed.filter(isValidPriceWatch).map(normalizeWatch) : [];
  } catch {
    return [];
  }
}

async function save(watches: PriceWatch[]): Promise<void> {
  await AsyncStorage.setItem(KEY, JSON.stringify(watches));
}

export function saveWatches(watches: PriceWatch[]): Promise<void> {
  return save(watches);
}

function mutate(change: (watches: PriceWatch[]) => PriceWatch[]): Promise<PriceWatch[]> {
  const next = queue.then(async () => {
    const watches = await loadWatches();
    const changed = change(watches);
    await save(changed);
    return changed;
  });
  queue = next.catch(() => undefined);
  return next;
}

export function mutateWatches(change: (watches: PriceWatch[]) => PriceWatch[]): Promise<PriceWatch[]> {
  return mutate(change);
}

export function addWatch(input: {
  url?: string;
  name: string;
  currency: string;
  intervalHours: number;
}): Promise<PriceWatch[]> {
  const name = input.name.trim();
  const currency = input.currency.trim().toUpperCase();
  if (!name || !/^[A-Z]{3}$/.test(currency)) return Promise.reject(new Error('A product name and currency are required.'));
  const url = input.url ? safeProductUrl(input.url) : '';
  const intervals = [1, 6, 12, 24, 72, 168];
  const intervalHours = intervals.includes(input.intervalHours) ? input.intervalHours : 24;
  const now = Date.now();
  return mutate((watches) => {
    if (url && watches.some((watch) => watch.url === url)) throw new Error('This product is already tracked.');
    if (!url && watches.some((watch) => !watch.url && watch.currency === currency && watch.name.toLocaleLowerCase() === name.toLocaleLowerCase())) {
      throw new Error('This product is already tracked.');
    }
    const watch: PriceWatch = {
      id: `${now}-${Math.random().toString(36).slice(2)}`,
      url,
      name,
      currency,
      intervalHours: effectiveHours({ url, intervalHours }) as PriceWatch['intervalHours'],
      lastPrice: null,
      lastObservedAt: null,
      nextCheckAt: now,
      paused: false,
    };
    return [watch, ...watches];
  });
}

export function removeWatch(id: string): Promise<PriceWatch[]> {
  return mutate((watches) => watches.filter((watch) => watch.id !== id));
}

export function updateWatch(id: string, patch: Partial<Pick<PriceWatch, 'paused' | 'intervalHours'>>): Promise<PriceWatch[]> {
  return mutate((watches) => watches.map((watch) => {
    if (watch.id !== id) return watch;
    const next = { ...watch, ...patch };
    return patch.intervalHours
      ? { ...next, intervalHours: effectiveHours(next) as PriceWatch['intervalHours'], nextCheckAt: Date.now() + effectiveHours(next) * 3_600_000 }
      : next;
  }));
}

export function dueWatches(watches: readonly PriceWatch[], now = Date.now()): PriceWatch[] {
  return watches.filter((watch) => !watch.paused && watch.nextCheckAt <= now);
}
