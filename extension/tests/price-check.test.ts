import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const checked: string[] = [];

vi.mock('@engine/priceTrackingCore', async (original) => ({
  ...(await original<typeof import('@engine/priceTrackingCore')>()),
  createWatchChecker: () => async (id: string) => {
    checked.push(id);
    return 'unchanged';
  },
}));
vi.mock('../src/engine-bridge/retrieval', () => ({
  retrievalDependencies: () => ({ fetch: vi.fn(), search: vi.fn() }),
}));

import { checkDueWatches } from '../src/prices/check';
import { addWatch, loadWatches, updateWatch } from '../src/prices/store';
import { normalizeSettings } from '../src/storage/settings';
import { clear } from '../src/storage/async-storage';

const settings = normalizeSettings({});

describe('checkDueWatches', () => {
  beforeEach(async () => {
    await clear();
    checked.length = 0;
  });

  it('checks only the watches it is asked about, even when others are due', async () => {
    await addWatch({ name: 'First', currency: 'USD', intervalHours: 24 });
    const watches = await addWatch({ name: 'Second', currency: 'USD', intervalHours: 24 });
    await checkDueWatches(settings, null, 'en', true, null, [watches[0].id]);
    expect(checked).toEqual([watches[0].id]);
  });

  it('checks every due watch when no ids are given, and skips paused ones', async () => {
    await addWatch({ name: 'First', currency: 'USD', intervalHours: 24 });
    const watches = await addWatch({ name: 'Second', currency: 'USD', intervalHours: 24 });
    await updateWatch(watches[1].id, { paused: true });
    await checkDueWatches(settings, null, 'en', true, null);
    const all = await loadWatches();
    expect(checked).toEqual(all.filter((watch) => !watch.paused).map((watch) => watch.id));
    expect(checked).not.toContain(watches[1].id);
  });

  it('checks a watch once while two rounds overlap', async () => {
    const watches = await addWatch({ name: 'Only', currency: 'USD', intervalHours: 24 });
    let release: (() => void) | undefined;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const slow = vi.fn(async (id: string) => {
      checked.push(id);
      await gate;
      return 'unchanged';
    });
    const core = await import('@engine/priceTrackingCore');
    const spy = vi.spyOn(core, 'createWatchChecker').mockReturnValue(slow as never);
    try {
      const first = checkDueWatches(settings, null, 'en', true, null);
      await vi.waitFor(() => expect(slow).toHaveBeenCalledTimes(1));
      const second = checkDueWatches(settings, null, 'en', true, null);
      await second;
      release?.();
      await Promise.all([first, second]);
      expect(checked).toEqual([watches[0].id]);
      expect(slow).toHaveBeenCalledTimes(1);
    } finally {
      spy.mockRestore();
    }
  });

  it('keeps checking when the notification permission cannot be read', async () => {
    const permissions = (browser as unknown as { permissions: { contains: (request: unknown) => Promise<boolean> } }).permissions;
    const original = permissions.contains;
    permissions.contains = async () => {
      throw new Error('no permission api');
    };
    const watches = await addWatch({ name: 'Notified', currency: 'USD', intervalHours: 24 });
    try {
      const next = await checkDueWatches(normalizeSettings({ notifications: true }), null, 'en', true, null, [watches[0].id]);
      expect(checked).toEqual([watches[0].id]);
      expect(next[0].id).toBe(watches[0].id);
    } finally {
      permissions.contains = original;
    }
  });
});
