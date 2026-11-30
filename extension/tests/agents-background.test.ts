import { describe, expect, it, vi } from 'vitest';

import { answerAgentMessage, detectThroughHost, disconnectReason, installAgentHandlers, ownContext, runThroughHost, type BackgroundApis } from '../src/agents/background';
import { AGENTS_CHANNEL } from '../src/lib/agents-protocol';

const EXTENSION_ID = 'cnhgkcpppfgemmlbjldfnjmaniojengl';

type Listener = (value: unknown) => void;

function host(replies: (send: Listener) => void) {
  const listeners: Listener[] = [];
  const closes: Array<() => void> = [];
  return {
    listeners,
    close: () => closes.forEach((listener) => listener()),
    port: {
      postMessage: () => setTimeout(() => replies((value) => listeners.forEach((listener) => listener(value))), 0),
      disconnect: () => closes.forEach((listener) => listener()),
      onMessage: { addListener: (listener: Listener) => listeners.push(listener) },
      onDisconnect: { addListener: (listener: () => void) => closes.push(listener) },
    },
  };
}

function panel() {
  const events: Array<Record<string, unknown>> = [];
  const commandListeners: Listener[] = [];
  const disconnects: Array<() => void> = [];
  return {
    events,
    commandListeners,
    disconnect: () => disconnects.forEach((listener) => listener()),
    port: {
      name: AGENTS_CHANNEL,
      postMessage: (value: unknown) => events.push(value as Record<string, unknown>),
      disconnect: () => undefined,
      onMessage: { addListener: (listener: Listener) => commandListeners.push(listener) },
      onDisconnect: { addListener: (listener: () => void) => disconnects.push(listener) },
    },
  };
}

function apis(connectNative: BackgroundApis['connectNative'], sendMessage?: (message: unknown) => Promise<unknown>): BackgroundApis {
  return {
    connectNative,
    runtime: {
      id: EXTENSION_ID,
      getURL: (path: string) => `chrome-extension://${EXTENSION_ID}/${path}`,
      sendMessage,
      onConnect: { addListener: () => undefined },
    },
  } as unknown as BackgroundApis;
}

const sender = { id: EXTENSION_ID, url: `chrome-extension://${EXTENSION_ID}/sidepanel.html`, frameId: 0 };

describe('background agent routing', () => {
  it('only accepts messages from this extension’s own pages', () => {
    const runtime = apis(undefined).runtime;
    expect(ownContext({ runtime } as unknown as BackgroundApis, sender)).toBe(true);
    expect(ownContext({ runtime } as unknown as BackgroundApis, { ...sender, id: 'someone-else' })).toBe(false);
    expect(ownContext({ runtime } as unknown as BackgroundApis, { ...sender, url: 'https://evil.example/' })).toBe(false);
    expect(ownContext({ runtime } as unknown as BackgroundApis, undefined)).toBe(false);
  });

  it('reports not-installed when the host is absent', async () => {
    const reply = await detectThroughHost(apis(() => { throw new Error('No such native application cc.kriko.agents'); }));
    expect(reply).toMatchObject({ state: 'not-installed' });
    expect(reply.state === 'not-installed' && reply.error).toContain('not installed');
    const noApi = await detectThroughHost(apis(undefined));
    expect(noApi.state).toBe('not-installed');
  });

  it('lists agents through one native connection and closes it', async () => {
    const spy = vi.fn();
    const native = host((send) => send({ type: 'list', ok: true, agents: [{ agent: 'claude', found: true, version: '2.1.323 (Claude Code)' }, { agent: 'codex', found: false, version: '' }] }));
    native.port.disconnect = spy;
    const reply = await detectThroughHost(apis(() => native.port));
    expect(reply).toEqual({ state: 'ok', agents: [{ agent: 'claude', found: true, version: '2.1.323 (Claude Code)' }, { agent: 'codex', found: false, version: '' }] });
    expect(spy).toHaveBeenCalled();
  });

  it('reports not-installed when the host closes before answering', async () => {
    const native = host(() => undefined);
    const run = detectThroughHost(apis(() => native.port));
    native.close();
    expect(await run).toMatchObject({ state: 'not-installed' });
  });

  it('says nothing extra when the host was never installed, and names a blocked copy', () => {
    const scope = globalThis as { chrome?: unknown };
    const previous = scope.chrome;
    try {
      scope.chrome = { runtime: { lastError: { message: 'Specified native messaging host not found.' } } };
      expect(disconnectReason()).toBe('');
      scope.chrome = { runtime: { lastError: { message: 'Access to the specified native messaging host is forbidden.' } } };
      expect(disconnectReason()).toContain('does not allow this copy');
    } finally {
      scope.chrome = previous;
    }
  });

  it('answers the detect message, and refuses strangers', async () => {
    const native = host((send) => send({ type: 'list', ok: true, agents: [] }));
    const runtime = apis(() => native.port);
    expect(await answerAgentMessage(runtime, { type: 'agents:detect' }, sender)).toEqual({ state: 'ok', agents: [] });
    const refused = await answerAgentMessage(runtime, { type: 'agents:detect' }, { id: 'other', url: 'https://evil.example' });
    expect(refused).toMatchObject({ state: 'not-installed' });
    expect(await answerAgentMessage(runtime, { type: 'agents:ping' }, sender)).toBeUndefined();
    expect(await answerAgentMessage(runtime, { type: 'agents:connect-script', platform: 'windows' }, sender)).toBeUndefined();
  });
});

describe('background streaming port', () => {
  it('streams a run from the host to the panel and reports the result', async () => {
    const native = host((send) => {
      send({ type: 'event', id: 'x', kind: 'status', text: 'Starting.' });
      send({ type: 'result', id: 'x', ok: false, error: 'ignored: wrong id' });
    });
    const panelPort = panel();
    runThroughHost(apis(() => native.port), panelPort.port as never, { type: 'agents:run', id: 'r1', agent: 'claude', prompt: 'hi' });
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(panelPort.events[0]).toMatchObject({ id: 'r1', kind: 'status' });
  });

  it('returns not-installed to the panel when the host is missing', () => {
    const panelPort = panel();
    runThroughHost(apis(() => { throw new Error('missing'); }), panelPort.port as never, { type: 'agents:run', id: 'r2', agent: 'codex', prompt: 'hi' });
    expect(panelPort.events).toEqual([{ id: 'r2', kind: 'result', ok: false, reason: 'not-installed', text: expect.stringContaining('not installed') }]);
  });

  it('rejects a malformed run request instead of forwarding it', () => {
    const panelPort = panel();
    runThroughHost(apis(undefined), panelPort.port as never, { type: 'agents:run', id: 'r3' });
    expect(panelPort.events[0]).toMatchObject({ id: 'r3', kind: 'result', ok: false, text: 'Invalid run request.' });
  });

  it('cancels the native run when the panel asks or goes away', async () => {
    const posted: unknown[] = [];
    const native = host(() => undefined);
    const original = native.port.postMessage.bind(native.port);
    (native.port as { postMessage(message: unknown): void }).postMessage = (value: unknown) => {
      posted.push(value);
      void original;
    };
    const panelPort = panel();
    runThroughHost(apis(() => native.port), panelPort.port as never, { type: 'agents:run', id: 'r4', agent: 'vibe', prompt: 'hi' });
    panelPort.commandListeners.forEach((listener) => listener({ type: 'agents:cancel', id: 'r4' }));
    expect(posted.some((value) => (value as { type?: string }).type === 'cancel')).toBe(true);
    expect(panelPort.events.at(-1)).toMatchObject({ id: 'r4', kind: 'result', ok: false, text: 'Stopped.' });
  });

  it('registers the port and refuses a connection from another extension', () => {
    let connect: ((port: unknown, sender: unknown) => void) | undefined;
    const apisWithConnect = {
      connectNative: undefined,
      runtime: {
        id: EXTENSION_ID,
        getURL: (path: string) => path,
        onConnect: { addListener: (listener: (port: unknown, sender: unknown) => void) => { connect = listener; } },
      },
    } as unknown as BackgroundApis;
    installAgentHandlers(apisWithConnect);
    const foreign = panel();
    let closed = false;
    (foreign.port as { disconnect(): void }).disconnect = () => { closed = true; };
    connect?.(foreign.port, { id: 'stranger', url: 'https://evil.example' });
    expect(closed).toBe(true);
    expect(foreign.events[0]).toMatchObject({ ok: false });
    const other = panel();
    connect?.({ ...other.port, name: 'something-else' }, sender);
    expect(other.events).toHaveLength(0);
  });
});
