const DB_NAME = 'kriko';
const DB_VERSION = 1;

export const STORES = ['kv', 'threads', 'vault', 'photos', 'catalog'] as const;
export type StoreName = (typeof STORES)[number];

let open: Promise<IDBDatabase> | null = null;

export function openDb(factory: IDBFactory = indexedDB): Promise<IDBDatabase> {
  if (open) return open;
  open = new Promise((resolve, reject) => {
    const request = factory.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      for (const store of STORES) {
        if (!db.objectStoreNames.contains(store)) db.createObjectStore(store);
      }
    };
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => {
        open = null;
        db.close();
      };
      db.onclose = () => {
        open = null;
      };
      resolve(db);
    };
    request.onblocked = () => {
      open = null;
      reject(new Error('The local database upgrade was blocked.'));
    };
    request.onerror = () => {
      open = null;
      reject(request.error ?? new Error('The local database could not be opened.'));
    };
  });
  return open;
}

function requestValue<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('The local database request failed.'));
  });
}

export async function idbGet<T>(store: StoreName, key: IDBValidKey): Promise<T | undefined> {
  const db = await openDb();
  const tx = db.transaction(store, 'readonly');
  return requestValue(tx.objectStore(store).get(key) as IDBRequest<T | undefined>);
}

export async function idbPut(store: StoreName, key: IDBValidKey, value: unknown): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(store, 'readwrite');
  tx.objectStore(store).put(value, key);
  await transactionDone(tx);
}

export async function idbDelete(store: StoreName, key: IDBValidKey): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(store, 'readwrite');
  tx.objectStore(store).delete(key);
  await transactionDone(tx);
}

export async function idbGetAll<T>(store: StoreName): Promise<T[]> {
  const db = await openDb();
  const tx = db.transaction(store, 'readonly');
  return requestValue(tx.objectStore(store).getAll() as IDBRequest<T[]>);
}

export async function idbClear(store: StoreName): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(store, 'readwrite');
  tx.objectStore(store).clear();
  await transactionDone(tx);
}

function transactionDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('The local database write failed.'));
    tx.onabort = () => reject(tx.error ?? new Error('The local database write was aborted.'));
  });
}
