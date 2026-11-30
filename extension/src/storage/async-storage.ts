import { idbClear, idbDelete, idbGet, idbPut, openDb } from './idb';

const STORE = 'kv';

async function getItem(key: string): Promise<string | null> {
  const value = await idbGet<string>(STORE, key);
  return value ?? null;
}

async function setItem(key: string, value: string): Promise<void> {
  await idbPut(STORE, key, value);
}

async function removeItem(key: string): Promise<void> {
  await idbDelete(STORE, key);
}

async function mergeItem(key: string, value: string): Promise<void> {
  const current = await getItem(key);
  if (!current) return setItem(key, value);
  try {
    const merged = { ...JSON.parse(current), ...JSON.parse(value) };
    await setItem(key, JSON.stringify(merged));
  } catch {
    return setItem(key, value);
  }
}

async function getAllKeys(): Promise<string[]> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readonly');
    const request = tx.objectStore(STORE).getAllKeys();
    request.onsuccess = () => resolve(request.result.filter((key): key is string => typeof key === 'string'));
    request.onerror = () => reject(request.error ?? new Error('The local database request failed.'));
  });
}

async function multiGet(keys: readonly string[]): Promise<Array<[string, string | null]>> {
  const values = await Promise.all(keys.map(async (key) => [key, await getItem(key)] as [string, string | null]));
  return values;
}

async function multiSet(entries: ReadonlyArray<[string, string]>): Promise<void> {
  await Promise.all(entries.map(([key, value]) => setItem(key, value)));
}

async function multiRemove(keys: readonly string[]): Promise<void> {
  await Promise.all(keys.map((key) => removeItem(key)));
}

async function clear(): Promise<void> {
  await idbClear(STORE);
}

const AsyncStorage = {
  getItem,
  setItem,
  removeItem,
  mergeItem,
  getAllKeys,
  multiGet,
  multiSet,
  multiRemove,
  clear,
  flushGetRequests: async (): Promise<void> => undefined,
};

export { getItem, setItem, removeItem, mergeItem, getAllKeys, multiGet, multiSet, multiRemove, clear };
export default AsyncStorage;
