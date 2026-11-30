import 'fake-indexeddb/auto';
import { describe, expect, it, vi } from 'vitest';

describe('the local database handle', () => {
  it('retries after a failed open instead of caching the failure', async () => {
    vi.resetModules();
    const { openDb: freshOpenDb } = await import('../src/storage/idb');
    let attempts = 0;
    const broken = {
      open: () => {
        attempts += 1;
        const request = {
          onupgradeneeded: null,
          onsuccess: null,
          onerror: null,
          error: new DOMException('The database was blocked.', 'InvalidStateError'),
          result: null,
          readyState: 'done',
          transaction: null,
          source: null,
          addEventListener: () => undefined,
          removeEventListener: () => undefined,
          dispatchEvent: () => false,
        } as unknown as IDBOpenDBRequest;
        setTimeout(() => request.onerror?.(new Event('error')), 0);
        return request;
      },
    } as unknown as IDBFactory;
    await expect(freshOpenDb(broken)).rejects.toThrow();
    const db = await freshOpenDb(indexedDB);
    expect(db.name).toBe('kriko');
    expect(attempts).toBe(1);
    db.close();
  });

  it('opens a fresh connection after a version change closes the old one', async () => {
    vi.resetModules();
    const { openDb: freshOpenDb } = await import('../src/storage/idb');
    const db = await freshOpenDb(indexedDB);
    const openSpy = vi.spyOn(indexedDB, 'open');
    openSpy.mockClear();
    db.onversionchange?.(new Event('versionchange') as IDBVersionChangeEvent);
    await freshOpenDb(indexedDB);
    expect(openSpy).toHaveBeenCalledTimes(1);
    openSpy.mockRestore();
  });
});
