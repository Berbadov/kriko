import { browser } from 'wxt/browser';

import { AGENT_SERVER_URL, NATIVE_HOST_NAME, type AgentId } from './agent';
import type { AgentRequest, BrowserApis, HostOutcome } from './agents';

// Advanced fallback only: the side panel talks to the host through the
// background service worker. These paths exist for headless doubles and for
// the optional localhost bridge explained in native-host/README.md.

const MAX_REPLY_CHARS = 200_000;

export const PAIRING_KEY = 'kriko.agents.v1';

export function nativeMessageOf(request: AgentRequest, id: string): Record<string, unknown> {
  return {
    type: 'run',
    id,
    agent: request.agent,
    prompt: request.prompt.slice(0, 60_000),
    system: request.system.slice(0, 2000),
    model: request.model.slice(0, 200),
    timeoutMs: Math.min(request.timeoutMs ?? 180_000, 600_000),
  };
}

export async function runOnNativeHost(
  apis: BrowserApis,
  request: AgentRequest,
  onText: (delta: string) => void,
  signal?: AbortSignal,
): Promise<HostOutcome> {
  const connectNative = apis.runtime?.connectNative?.bind(apis.runtime) ?? apis.connectNative?.bind(apis);
  if (!connectNative) return { ok: false, reason: 'not-installed', error: 'This browser has no native messaging.' };
  let port: ReturnType<NonNullable<BrowserApis['connectNative']>>;
  try {
    port = connectNative(NATIVE_HOST_NAME);
  } catch {
    return { ok: false, reason: 'not-installed', error: `The Kriko agent host (${NATIVE_HOST_NAME}) is not installed. Run the setup command in Settings → Agents.` };
  }
  const id = crypto.randomUUID();
  const timeoutMs = request.timeoutMs ?? 180_000;
  return new Promise<HostOutcome>((resolve) => {
    let settled = false;
    let length = 0;
    const finish = (outcome: HostOutcome) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal?.removeEventListener('abort', abort);
      try {
        port.disconnect();
      } catch {
        // The host already closed the port.
      }
      resolve(outcome);
    };
    const abort = () => {
      try {
        port.postMessage({ type: 'cancel', id });
      } catch {
        // Disconnecting ends the run anyway.
      }
      finish({ ok: false, reason: 'unreachable', error: 'Stopped.' });
    };
    const timer = setTimeout(() => finish({ ok: false, reason: 'failed', error: 'The agent host did not answer in time.' }), timeoutMs + 5000);
    signal?.addEventListener('abort', abort, { once: true });
    port.onDisconnect.addListener(() => {
      const message = apis.runtime?.lastError?.message;
      finish({
        ok: false,
        reason: message ? 'not-installed' : 'unreachable',
        error: message ? `The Kriko agent host refused the connection (${message}).` : 'The agent host stopped responding.',
      });
    });
    port.onMessage.addListener((raw) => {
      const message = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
      if (message.type === 'event' && message.id === id && message.kind === 'text' && typeof message.text === 'string') {
        length += message.text.length;
        if (length <= MAX_REPLY_CHARS) onText(message.text);
        return;
      }
      if (message.type === 'result' && message.id === id) {
        finish(message.ok === true && typeof message.text === 'string' ? { ok: true, via: 'native', text: message.text } : { ok: false, reason: 'failed', error: String(message.error ?? 'The agent returned no answer.') });
        return;
      }
      if (message.type === 'error') finish({ ok: false, reason: 'failed', error: String(message.error ?? 'The agent host rejected the message.') });
    });
    try {
      port.postMessage(nativeMessageOf(request, id));
    } catch {
      finish({ ok: false, reason: 'not-installed', error: 'The agent host is not running.' });
    }
  });
}

export async function runOnServer(
  apis: BrowserApis,
  baseUrl: string,
  request: AgentRequest,
  onText: (delta: string) => void,
  signal?: AbortSignal,
): Promise<HostOutcome> {
  let base: URL;
  try {
    base = new URL(baseUrl);
  } catch {
    return { ok: false, reason: 'unreachable', error: 'The agent bridge address is not a valid URL.' };
  }
  if (base.hostname !== '127.0.0.1' && base.hostname !== 'localhost') {
    return { ok: false, reason: 'unreachable', error: 'The agent bridge must be a loopback address (127.0.0.1).' };
  }
  const granted = await apis.permissions?.contains({ origins: [`http://${base.hostname}/*`] }).catch(() => false);
  if (!granted) return { ok: false, reason: 'no-origin', error: 'Access to the local agent bridge needs host permission.' };
  const ownOrigin = apis.runtime?.getURL ? new URL(apis.runtime.getURL('')).origin : '';
  let token: string;
  try {
    token = (await browser.storage.local.get(PAIRING_KEY))[PAIRING_KEY] as string ?? '';
  } catch {
    token = '';
  }
  if (!token) return { ok: false, reason: 'no-token', error: 'The optional bridge is not paired. Pair it with: node native-host/cli.mjs pair <id>.' };
  try {
    const response = await fetch(`${base.origin}/v1/run`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: ownOrigin, authorization: `Bearer ${token}` },
      body: JSON.stringify({ type: 'run', agent: request.agent, prompt: request.prompt, system: request.system, model: request.model, timeoutMs: request.timeoutMs ?? 180_000 }),
      signal,
    });
    if (response.status === 401) return { ok: false, reason: 'no-token', error: 'The agent bridge does not accept this extension. Pair it again with cli.mjs.' };
    if (response.status === 403) return { ok: false, reason: 'no-token', error: 'The agent bridge refused this page origin.' };
    if (!response.ok || !response.body) return { ok: false, reason: 'failed', error: `The agent bridge answered ${response.status}.` };
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let text = '';
    let length = 0;
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let cut = buffer.indexOf('\n\n');
      while (cut >= 0) {
        const frame = buffer.slice(0, cut);
        buffer = buffer.slice(cut + 2);
        cut = buffer.indexOf('\n\n');
        if (!frame.startsWith('data: ')) continue;
        let event: Record<string, unknown>;
        try {
          event = JSON.parse(frame.slice(6));
        } catch {
          continue;
        }
        if (event.type === 'event' && event.kind === 'text' && typeof event.text === 'string') {
          length += event.text.length;
          if (length <= MAX_REPLY_CHARS) {
            text += event.text;
            onText(event.text);
          }
        }
        if (event.type === 'result') {
          return event.ok === true && typeof event.text === 'string' ? { ok: true, via: 'http', text: event.text } : { ok: false, reason: 'failed', error: String(event.error ?? 'The agent returned no answer.') };
        }
      }
    }
    return text.trim() ? { ok: true, via: 'http', text } : { ok: false, reason: 'failed', error: 'The agent bridge closed before answering.' };
  } catch {
    if (signal?.aborted) return { ok: false, reason: 'unreachable', error: 'Stopped.' };
    return { ok: false, reason: 'unreachable', error: `The agent bridge is not reachable at ${base.origin}. Start it with: node native-host/cli.mjs serve.` };
  }
}

export async function runOnAgentHost(
  apis: BrowserApis,
  request: AgentRequest,
  options: { serverUrl?: string; onText?: (delta: string) => void; signal?: AbortSignal } = {},
): Promise<HostOutcome> {
  const onText = options.onText ?? (() => undefined);
  if (options.serverUrl?.trim()) return runOnServer(apis, options.serverUrl.trim(), request, onText, options.signal);
  const native = await runOnNativeHost(apis, request, onText, options.signal);
  if (native.ok || native.reason === 'failed' || options.signal?.aborted) return native;
  const http = await runOnServer(apis, AGENT_SERVER_URL, request, onText, options.signal);
  return http.ok || http.reason !== 'unreachable' ? http : { ...http, error: `${native.error} ${http.error}` };
}

export async function pairWithServer(serverUrl: string, token: string): Promise<{ id: string; agents: Array<{ agent: string; found: boolean; version: string }> }> {
  let base: URL;
  try {
    base = new URL(serverUrl || AGENT_SERVER_URL);
  } catch {
    throw new Error('The agent bridge address is not a valid URL.');
  }
  if (base.hostname !== '127.0.0.1' && base.hostname !== 'localhost') {
    throw new Error('The agent bridge must be a loopback address (127.0.0.1).');
  }
  const ownOrigin = new URL(browser.runtime.getURL('')).origin;
  const response = await fetch(`${base.origin}/v1/pair`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: ownOrigin },
    body: JSON.stringify({ token: token.trim() }),
  });
  const body = await response.json().catch(() => ({})) as Record<string, unknown>;
  if (!response.ok || body.ok !== true) throw new Error(String(body.error ?? `The agent bridge answered ${response.status}.`));
  await browser.storage.local.set({ [PAIRING_KEY]: token.trim() });
  const agents = Array.isArray(body.agents) ? body.agents as Array<{ agent: string; found: boolean; version: string }> : [];
  return { id: String(body.extensionId ?? ''), agents };
}

export async function testAgentHost(apis: BrowserApis, agent: AgentId, serverUrl = ''): Promise<HostOutcome> {
  return runOnAgentHost(apis, { agent, prompt: 'Reply with exactly: OK', system: '', model: '', timeoutMs: 90_000 }, { serverUrl });
}
