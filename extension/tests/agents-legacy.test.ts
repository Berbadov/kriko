import { describe, expect, it, vi } from 'vitest';

import { runOnNativeHost, runOnServer, testAgentHost } from '../src/providers/legacy';

type Listener = (value: unknown) => void;

const request = { agent: 'claude' as const, prompt: 'What breaks?', system: 'You are Kriko.', model: '' };

function nativePort() {
  const listeners: Listener[] = [];
  const closes: Array<() => void> = [];
  return {
    port: {
      postMessage: (value: unknown) => {
        const id = (value as { id: string }).id;
        setTimeout(() => {
          listeners.forEach((listener) => listener({ type: 'event', id, kind: 'text', text: 'PO' }));
          listeners.forEach((listener) => listener({ type: 'result', id, ok: true, text: 'PONG' }));
        }, 0);
      },
      disconnect: () => closes.forEach((listener) => listener()),
      onMessage: { addListener: (listener: Listener) => listeners.push(listener) },
      onDisconnect: { addListener: (listener: () => void) => closes.push(listener) },
    },
    drop: () => closes.forEach((listener) => listener()),
  };
}

describe('optional native host path', () => {
  it('streams and returns the answer', async () => {
    const deltas: string[] = [];
    const outcome = await runOnNativeHost({ connectNative: () => nativePort().port }, request, (delta) => deltas.push(delta));
    expect(outcome).toEqual({ ok: true, via: 'native', text: 'PONG' });
    expect(deltas).toEqual(['PO']);
  });

  it('reports not-installed when there is no native messaging', async () => {
    expect(await runOnNativeHost({}, request, () => undefined)).toMatchObject({ ok: false, reason: 'not-installed' });
  });
});

describe('optional HTTP bridge path', () => {
  it('refuses anything but loopback and asks for origin permission first', async () => {
    expect(await runOnServer({ permissions: { contains: async () => true } }, 'http://192.168.1.9:8787', request, () => undefined)).toMatchObject({ ok: false, reason: 'unreachable' });
    expect(await runOnServer({ permissions: { contains: async () => false } }, 'http://127.0.0.1:8787', request, () => undefined)).toMatchObject({ ok: false, reason: 'no-origin' });
  });

  it('says plainly when it is not paired', async () => {
    const outcome = await runOnServer({ permissions: { contains: async () => true } }, 'http://127.0.0.1:8787', request, () => undefined);
    expect(outcome).toMatchObject({ ok: false, reason: 'no-token' });
  });

  it('falls back from the native host to the bridge without hanging', async () => {
    const started = Date.now();
    const outcome = await testAgentHost({ permissions: { contains: async () => false } }, 'claude');
    expect(outcome.ok).toBe(false);
    expect(Date.now() - started).toBeLessThan(10_000);
    vi.useRealTimers();
  }, 20_000);
});
