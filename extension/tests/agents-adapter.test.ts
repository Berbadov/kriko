import { describe, expect, it, vi } from 'vitest';
import { browser } from 'wxt/browser';

vi.mock('@engine/providers', async (importOriginal) => {
  const original = await importOriginal<Record<string, unknown>>();
  return {
    ...original,
    ProviderError: class ProviderError extends Error {
      status: number;
      constructor(status: number, message: string) {
        super(message);
        this.status = status;
      }
    },
  };
});

const { agentComplete, askWebSite, detectAgents, fetchConnectScript, isInstalled, platformOf, runOnHostPort } = await import('../src/providers/agents');

type Listener = (value: unknown) => void;

function portFor(onRun: (id: string, send: Listener) => void) {
  const listeners: Listener[] = [];
  const disconnects: Array<() => void> = [];
  return {
    port: {
      postMessage: (value: unknown) => {
        const message = value as { type?: string; id?: string };
        if (message.type === 'agents:run' && message.id) setTimeout(() => onRun(message.id!, (reply) => listeners.forEach((listener) => listener(reply))), 0);
      },
      disconnect: () => disconnects.forEach((listener) => listener()),
      onMessage: { addListener: (listener: Listener) => listeners.push(listener) },
      onDisconnect: { addListener: (listener: () => void) => disconnects.push(listener) },
    },
    drop: () => disconnects.forEach((listener) => listener()),
  };
}

const request = { agent: 'claude' as const, prompt: 'What breaks?', system: 'You are Kriko.', model: '' };

describe('agent adapter over the Kriko background', () => {
  it('streams text from the background and returns the final answer', async () => {
    const deltas: string[] = [];
    let sent = '';
    const { port } = portFor((id, send) => {
      send({ id: 'other', kind: 'text', text: 'ignored' });
      send({ id, kind: 'status', text: 'Starting.' });
      send({ id, kind: 'text', text: 'PO' });
      send({ id, kind: 'text', text: 'NG' });
      send({ id, kind: 'result', ok: true, text: 'PONG' });
    });
    const outcome = await runOnHostPort({ connect: () => port }, request, (delta) => {
      deltas.push(delta);
      sent += delta;
    });
    expect(outcome).toEqual({ ok: true, via: 'native', text: 'PONG' });
    expect(deltas).toEqual(['PO', 'NG']);
    expect(sent).toBe('PONG');
  });

  it('reports not-installed and the reason the background gave', async () => {
    const { port } = portFor((id, send) => send({ id, kind: 'result', ok: false, reason: 'not-installed', text: 'The Kriko agent host is not installed.' }));
    expect(await runOnHostPort({ connect: () => port }, request, () => undefined)).toEqual({ ok: false, reason: 'not-installed', error: 'The Kriko agent host is not installed.' });
    const { port: failing } = portFor((id, send) => send({ id, kind: 'result', ok: false, text: 'Claude Code is not logged in.' }));
    expect(await runOnHostPort({ connect: () => failing }, request, () => undefined)).toEqual({ ok: false, reason: 'failed', error: 'Claude Code is not logged in.' });
  });

  it('returns what arrived when the background drops the port', async () => {
    const dropper = portFor((id, send) => {
      send({ id, kind: 'text', text: 'partial' });
      setTimeout(() => dropper.drop(), 10);
    });
    const outcome = await runOnHostPort({ connect: () => dropper.port }, request, () => undefined);
    expect(outcome).toEqual({ ok: true, via: 'native', text: 'partial' });
  });

  it('fails cleanly when there is no background channel', async () => {
    expect(await runOnHostPort({}, request, () => undefined)).toMatchObject({ ok: false, reason: 'not-installed' });
  });

  it('turns a failed run into a provider error and refuses tool turns', async () => {
    const complete = agentComplete({}, { id: 'claude', model: '' });
    await expect(complete({ apiKey: '', messages: [{ role: 'user', content: 'hi' }], tools: [], requireTools: false, timeoutMs: 5000 } as never)).rejects.toThrow(/background/);
    await expect(complete({ apiKey: '', messages: [], tools: [{}], requireTools: true, timeoutMs: 5000 } as never)).rejects.toThrow(/search tools/);
  });

  it('detects through the background and stops waiting when it is silent', async () => {
    const reply = await detectAgents({ runtime: { sendMessage: vi.fn().mockResolvedValue({ state: 'ok', agents: [{ agent: 'vibe', found: true, version: 'vibe 3.1.0' }] }) } }, 2000);
    expect(reply.state).toBe('ok');
    expect(isInstalled(reply.state === 'ok' ? reply.agents : [])).toBe(true);
    const started = Date.now();
    const silent = await detectAgents({ runtime: { sendMessage: () => new Promise(() => undefined) } }, 50);
    expect(silent.state).toBe('not-installed');
    expect(Date.now() - started).toBeLessThan(2000);
  });

  it('builds the installer through the background and surfaces its error', async () => {
    expect(await fetchConnectScript({ runtime: { sendMessage: vi.fn().mockResolvedValue({ ok: true, script: '#!/bin/sh' }) } }, { platform: 'linux', update: false })).toBe('#!/bin/sh');
    await expect(fetchConnectScript({ runtime: { sendMessage: vi.fn().mockResolvedValue({ ok: false, error: 'Unknown platform.' }) } }, { platform: 'mac', update: false })).rejects.toThrow('Unknown platform.');
  });
});

describe('agent adapter: web chat route', () => {
  it('needs the site permission before it types anything', async () => {
    const sendMessage = vi.fn();
    const outcome = await askWebSite({ permissions: { contains: async () => false }, tabs: { query: async () => [], create: async () => ({ id: 1 }), sendMessage } }, 'gemini', 'hello');
    expect(outcome).toMatchObject({ ok: false, reason: 'no-origin' });
    expect(sendMessage).not.toHaveBeenCalled();
  });

  it('returns the chat answer and reports an unanswering tab', async () => {
    const ok = await askWebSite({
      permissions: { contains: async () => true },
      tabs: { query: async () => [{ id: 7, status: 'complete' }], create: async () => ({ id: 9 }), sendMessage: async () => ({ ok: true, text: 'hello back' }) },
    }, 'chatgpt', 'hello');
    expect(ok).toEqual({ ok: true, via: 'native', text: 'hello back' });
    const failed = await askWebSite({
      permissions: { contains: async () => true },
      tabs: { query: async () => [{ id: 7, status: 'complete' }], create: async () => ({ id: 9 }), sendMessage: async () => { throw new Error('No receiving end'); } },
    }, 'claude', 'hello');
    expect(failed).toMatchObject({ ok: false, reason: 'unreachable' });
  });

  it('knows the platform it is running on', () => {
    expect(['windows', 'mac', 'linux']).toContain(platformOf());
    expect(browser.runtime.id).toBeTruthy();
  });
});
