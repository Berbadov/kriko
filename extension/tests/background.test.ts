import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { browser } from 'wxt/browser';

import background from '../entrypoints/background';
import { handleRuntimeMessage, openPanel, runPriceChecks, syncAnySite } from '../entrypoints/background';

type AnyListener = (...args: any[]) => unknown;

function event() {
  const listeners: AnyListener[] = [];
  return {
    addListener: (fn: AnyListener) => listeners.push(fn),
    removeListener: (fn: AnyListener) => {
      const index = listeners.indexOf(fn);
      if (index >= 0) listeners.splice(index, 1);
    },
    fire: async (...args: unknown[]) => {
      for (const listener of [...listeners]) await listener(...args);
    },
  };
}

beforeEach(() => {
  const fake = browser as unknown as Record<string, any>;
  fake.commands = { onCommand: event() };
  fake.contextMenus = { onClicked: event(), create: vi.fn(async () => undefined), removeAll: vi.fn(async () => undefined) };
  fake.alarms = { onAlarm: event(), create: vi.fn(async () => undefined) };
  fake.permissions = { onAdded: event(), onRemoved: event(), contains: vi.fn(async () => true), request: vi.fn(async () => true) };
  fake.tabs = {
    onUpdated: event(),
    query: vi.fn(async () => [{ id: 7, windowId: 3 }]),
    get: vi.fn(async () => ({ id: 7, windowId: 3 })),
    sendMessage: vi.fn(async () => undefined),
    captureVisibleTab: vi.fn(async () => 'data:image/jpeg;base64,x'),
  };
  fake.scripting = {
    executeScript: vi.fn(async () => [{ result: null }]),
    getRegisteredContentScripts: vi.fn(async () => []),
    registerContentScripts: vi.fn(async () => undefined),
    unregisterContentScripts: vi.fn(async () => undefined),
  };
  fake.windows = { create: vi.fn(async () => ({ id: 9 })), update: vi.fn(async () => undefined) };
  fake.action = { onClicked: event(), setBadgeText: vi.fn(async () => undefined), setBadgeBackgroundColor: vi.fn(async () => undefined) };
  fake.runtime = {
    ...fake.runtime,
    id: 'test-extension-id',
    getManifest: vi.fn(() => ({ browser_specific_settings: { gecko: { id: 'kriko@kriko.cc' } } })),
    onInstalled: event(),
    onStartup: event(),
    onConnect: event(),
  };
  fake.runtime.onMessage = event();
  return browser.storage.local.remove(['kriko.settings.v1', 'kriko.pending.v1', 'kriko.session.v1']);
});

describe('background message routing', () => {
  it('refuses a message from another extension', () => {
    const responses: unknown[] = [];
    const outcome = handleRuntimeMessage({ type: 'page:open-panel', question: 'x' }, { id: 'another' }, (reply) => responses.push(reply));
    expect(outcome).toBeUndefined();
    expect(responses).toEqual([]);
  });

  it('ignores malformed messages instead of throwing', () => {
    const send = vi.fn();
    expect(handleRuntimeMessage(null, { id: 'test-extension-id' }, send)).toBeUndefined();
    expect(handleRuntimeMessage(7, { id: 'test-extension-id' }, send)).toBeUndefined();
    expect(handleRuntimeMessage({ nope: 1 }, { id: 'test-extension-id' }, send)).toBeUndefined();
    expect(handleRuntimeMessage({ type: 7 }, { id: 'test-extension-id' }, send)).toBeUndefined();
    expect(send).not.toHaveBeenCalled();
  });

  it('answers ping', () => {
    const responses: unknown[] = [];
    expect(handleRuntimeMessage({ type: 'ping' }, { id: 'test-extension-id' }, (reply) => { responses.push(reply); })).toBe(true);
    expect(responses[0]).toMatchObject({ ok: true });
  });

  it('keeps the answer channel open for async replies', () => {
    expect(handleRuntimeMessage({ type: 'page:read' }, { id: 'test-extension-id' }, () => undefined)).toBe(true);
    expect(handleRuntimeMessage({ type: 'compare:open', payload: {}, panelWidth: 400 }, { id: 'test-extension-id' }, () => undefined)).toBe(true);
  });

  it('stores a valid dismiss host lowercased and refuses a malformed one', async () => {
    handleRuntimeMessage({ type: 'nudge:dismiss', host: 'not a host' } as never, { id: 'test-extension-id' }, () => undefined);
    handleRuntimeMessage({ type: 'nudge:dismiss', host: '..' } as never, { id: 'test-extension-id' }, () => undefined);
    handleRuntimeMessage({ type: 'nudge:dismiss' } as never, { id: 'test-extension-id' }, () => undefined);
    await new Promise((resolve) => setTimeout(resolve, 0));
    const before = await browser.storage.local.get('kriko.settings.v1');
    expect(before['kriko.settings.v1']).toBeUndefined();

    handleRuntimeMessage({ type: 'nudge:dismiss', host: 'www.Shop.example' }, { id: 'test-extension-id' }, () => undefined);
    await new Promise((resolve) => setTimeout(resolve, 0));
    const stored = (await browser.storage.local.get('kriko.settings.v1'))['kriko.settings.v1'] as { nudge: { sitesOff: string[] } };
    expect(stored.nudge.sitesOff).toContain('shop.example');
  });

  it('ignores a k:open without a usable product and a page:open-panel without a question', () => {
    const send = vi.fn();
    expect(handleRuntimeMessage({ type: 'k:open' } as never, { id: 'test-extension-id' }, send)).toBeUndefined();
    expect(handleRuntimeMessage({ type: 'k:open', product: { title: 7 } } as never, { id: 'test-extension-id' }, send)).toBeUndefined();
    expect(handleRuntimeMessage({ type: 'page:open-panel', question: '   ' } as never, { id: 'test-extension-id' }, send)).toBeUndefined();
    expect(send).not.toHaveBeenCalled();
  });

  it('answers ping', () => {
    const responses: unknown[] = [];
    expect(handleRuntimeMessage({ type: 'ping' }, { id: 'test-extension-id' }, (reply) => { responses.push(reply); })).toBe(true);
    expect(responses[0]).toMatchObject({ ok: true });
  });

  it('keeps the answer channel open for async replies', () => {
    expect(handleRuntimeMessage({ type: 'page:read' }, { id: 'test-extension-id' }, () => undefined)).toBe(true);
    expect(handleRuntimeMessage({ type: 'compare:open', payload: {}, panelWidth: 400 }, { id: 'test-extension-id' }, () => undefined)).toBe(true);
  });
});

describe('background robustness', () => {
  it('registers the alarm and message listeners when the background starts', () => {
    background.main();
    const alarms = (browser.alarms as unknown as { onAlarm: ReturnType<typeof event> }).onAlarm;
    const messages = (browser.runtime as unknown as { onMessage: ReturnType<typeof event> }).onMessage;
    expect(alarms.addListener).toBeDefined();
    expect(messages.addListener).toBeDefined();
  });

  it('the alarm round does not leak a rejection when storage fails', async () => {
    background.main();
    const unhandled: unknown[] = [];
    const onUnhandled = (reason: unknown) => unhandled.push(reason);
    process.on('unhandledRejection', onUnhandled);
    try {
      vi.spyOn(browser.storage.local, 'get').mockRejectedValueOnce(new Error('storage gone'));
      const onAlarm = (browser.alarms as unknown as { onAlarm: ReturnType<typeof event> }).onAlarm;
      await onAlarm.fire({ name: 'kriko-price-check' });
      await new Promise((resolve) => setTimeout(resolve, 10));
      expect(unhandled).toEqual([]);
    } finally {
      process.off('unhandledRejection', onUnhandled);
    }
  });

  it('a price-check round survives failing storage', async () => {
    vi.spyOn(browser.storage.local, 'get').mockRejectedValueOnce(new Error('storage gone'));
    await expect(runPriceChecks()).resolves.toBeUndefined();
  });

  it('syncAnySite survives a failing scripting API', async () => {
    const scripting = browser.scripting as unknown as { getRegisteredContentScripts: () => Promise<never[]> };
    const original = scripting.getRegisteredContentScripts;
    scripting.getRegisteredContentScripts = async () => {
      throw new Error('context gone');
    };
    try {
      await expect(syncAnySite()).resolves.toBeUndefined();
    } finally {
      (browser.scripting as unknown as { getRegisteredContentScripts: () => Promise<never[]> }).getRegisteredContentScripts = original;
    }
  });

  it('openPanel resolves even when every surface refuses', async () => {
    const scripting = browser.scripting as unknown as { executeScript: (options: unknown) => Promise<unknown> };
    const originalScript = scripting.executeScript;
    scripting.executeScript = async () => {
      throw new Error('cannot inject');
    };
    const windows = browser.windows as unknown as { create: (options: unknown) => Promise<unknown> };
    const originalCreate = windows.create;
    windows.create = async () => {
      throw new Error('no windows');
    };
    try {
      await expect(openPanel(7, 'open')).resolves.toBeUndefined();
    } finally {
      windows.create = originalCreate;
      scripting.executeScript = originalScript;
    }
  });
});
