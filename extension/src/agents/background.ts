import { AGENTS_CHANNEL, type AgentInfo, type AgentsPortCommand, type AgentsPortEvent, type DetectReply } from '../lib/agents-protocol';
import { AGENT_IDS, NATIVE_HOST_NAME } from '../providers/agent';
import { nativeMessageOf } from '../providers/legacy';
import type { BrowserApis } from '../providers/agents';

const RUN_TIMEOUT_MS = 180_000;

const MAX_REPLY_CHARS = 200_000;

export interface BackgroundApis extends BrowserApis {
  runtime: {
    id?: string;
    lastError?: { message?: string };
    getURL(path: string): string;
    sendMessage?(message: unknown): Promise<unknown>;
    connect?: (info?: { name?: string }) => RuntimePortLike;
    connectNative?: (name: string) => NativeHostPort;
    onConnect: { addListener(listener: (port: RuntimePortLike, sender?: SenderLike) => void): void };
  };
  connect?: (info?: { name?: string }) => RuntimePortLike;
}

export interface NativeHostPort {
  error?: { message?: string };
  postMessage(message: unknown): void;
  disconnect(): void;
  onMessage: { addListener(listener: (message: unknown) => void): void };
  onDisconnect: { addListener(listener: () => void): void };
}

const BROWSERS = globalThis as unknown as {
  browser?: BackgroundApis & { runtime?: { lastError?: { message?: string }; connectNative?: (name: string) => NativeHostPort } };
  chrome?: { runtime?: { lastError?: { message?: string }; connectNative?: (name: string) => NativeHostPort } };
};

function hasNativeHost(apis: BackgroundApis): boolean {
  return Boolean(
    apis.runtime?.connectNative
    || apis.connectNative
    || BROWSERS.chrome?.runtime?.connectNative
    || BROWSERS.browser?.runtime?.connectNative,
  );
}

function connectHost(apis: BackgroundApis): NativeHostPort | undefined {
  if (apis.runtime?.connectNative) return apis.runtime.connectNative(NATIVE_HOST_NAME);
  if (apis.connectNative) return apis.connectNative(NATIVE_HOST_NAME);
  for (const api of [BROWSERS.chrome, BROWSERS.browser]) {
    if (api?.runtime?.connectNative) return api.runtime.connectNative(NATIVE_HOST_NAME);
  }
  return undefined;
}

interface RuntimePortLike {
  name?: string;
  sender?: SenderLike;
  postMessage(message: unknown): void;
  disconnect(): void;
  onMessage: { addListener(listener: (message: unknown) => void): void };
  onDisconnect: { addListener(listener: () => void): void };
}

export interface SenderLike {
  id?: string;
  url?: string;
  origin?: string;
  tab?: { id?: number };
  frameId?: number;
}

export function ownContext(apis: BackgroundApis, sender: SenderLike | undefined): boolean {
  if (!sender) return false;
  const self = apis.runtime.id;
  if (!self) return false;
  if (sender.id !== undefined && sender.id !== self) return false;
  const rawBase = apis.runtime.getURL?.('') ?? '';
  const prefixes = new Set<string>();
  const origins = new Set<string>();
  if (/^(chrome|moz)-extension:\/\/[^/]+\/?/i.test(rawBase)) {
    const normalized = rawBase.endsWith('/') ? rawBase : `${rawBase}/`;
    prefixes.add(normalized);
    origins.add(normalized.slice(0, -1));
  } else {
    prefixes.add(`chrome-extension://${self}/`);
    prefixes.add(`moz-extension://${self}/`);
    origins.add(`chrome-extension://${self}`);
    origins.add(`moz-extension://${self}`);
  }
  const url = sender.url ?? '';
  for (const prefix of prefixes) if (url.startsWith(prefix)) return true;
  if (typeof sender.origin === 'string' && origins.has(sender.origin)) return true;
  return false;
}

export function disconnectReason(host?: NativeHostPort): string {
  const message = host?.error?.message
    ?? BROWSERS.chrome?.runtime?.lastError?.message
    ?? BROWSERS.browser?.runtime?.lastError?.message
    ?? '';
  if (/not found/i.test(message)) return '';
  if (/forbidden/i.test(message)) return 'The helper is installed but does not allow this copy of Kriko yet. Run the command above again.';
  return 'The agent host closed the connection. Run the command above again.';
}

export async function detectThroughHost(apis: BackgroundApis): Promise<DetectReply> {
  if (!hasNativeHost(apis)) {
    return { state: 'not-installed', error: 'This browser has no native messaging.' };
  }
  let host: NativeHostPort | undefined;
  try {
    host = connectHost(apis);
  } catch (error) {
    const detail = error instanceof Error && error.message ? ` (${error.message})` : '';
    return { state: 'not-installed', error: `The Kriko agent host is not installed${detail}.` };
  }
  if (!host) return { state: 'not-installed', error: 'The Kriko agent host is not installed.' };
  return new Promise<DetectReply>((resolve) => {
    let settled = false;
    const finish = (reply: DetectReply) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        host.disconnect();
      } catch {
        // The host already closed.
      }
      resolve(reply);
    };
    const timer = setTimeout(() => finish({ state: 'not-installed', error: 'The agent host did not answer in time.' }), 20_000);
    host.onDisconnect.addListener(() => finish({ state: 'not-installed', error: disconnectReason(host) }));
    host.onMessage.addListener((raw) => {
      const message = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
      if (message.type === 'list' && Array.isArray(message.agents)) {
        const agents = (message.agents as AgentInfo[]).filter((item) => typeof item?.agent === 'string' && AGENT_IDS.includes(item.agent as never));
        finish({ state: 'ok', agents });
      }
      if (message.type === 'error') {
        finish({ state: 'not-installed', error: String(message.error ?? 'The agent host rejected the request.') });
      }
    });
    try {
      host.postMessage({ type: 'list' });
    } catch {
      finish({ state: 'not-installed', error: 'The agent host could not be started.' });
    }
  });
}

function clampTimeout(raw: unknown): number {
  const num = Number(raw);
  if (!Number.isFinite(num) || num <= 0) return RUN_TIMEOUT_MS;
  return Math.max(1_000, Math.min(Math.floor(num), RUN_TIMEOUT_MS));
}

export function runThroughHost(
  apis: BackgroundApis,
  port: RuntimePortLike,
  raw: unknown,
  activeRuns?: Map<string, () => void>,
): void {
  const request = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  if (request.type !== 'agents:run' || typeof request.id !== 'string' || typeof request.agent !== 'string' || typeof request.prompt !== 'string') {
    port.postMessage({ id: String(request.id ?? ''), kind: 'result', ok: false, text: 'Invalid run request.' });
    return;
  }
  if (!hasNativeHost(apis)) {
    port.postMessage({ id: request.id, kind: 'result', ok: false, reason: 'not-installed', text: 'This browser has no native messaging.' });
    return;
  }
  let host: NativeHostPort | undefined;
  try {
    host = connectHost(apis);
  } catch {
    port.postMessage({ id: request.id, kind: 'result', ok: false, reason: 'not-installed', text: 'The Kriko agent host is not installed. Run the setup command in Settings → Agents.' });
    return;
  }
  if (!host) {
    port.postMessage({ id: request.id, kind: 'result', ok: false, reason: 'not-installed', text: 'The Kriko agent host is not installed. Run the setup command in Settings → Agents.' });
    return;
  }
  const wireId = `${request.id.slice(0, 30)}-${crypto.randomUUID().slice(0, 8)}`.replace(/[^A-Za-z0-9._-]/g, '');
  const runId = request.id;
  const timeoutMs = clampTimeout(request.timeoutMs);
  const send = (event: AgentsPortEvent) => {
    try {
      port.postMessage(event);
    } catch {
      // The panel closed; the disconnect listener stops the run.
    }
  };
  send({ id: runId, kind: 'status', text: 'Starting.' });
  let settled = false;
  let length = 0;
  const finish = (event: AgentsPortEvent) => {
    if (settled) return;
    settled = true;
    activeRuns?.delete(runId);
    clearTimeout(timer);
    send(event);
    try {
      host.disconnect();
    } catch {
      // Already closed.
    }
    if (!activeRuns || activeRuns.size === 0) {
      try {
        port.disconnect();
      } catch {
        // The panel is gone.
      }
    }
  };
  const cancel = () => {
    try {
      host.postMessage({ type: 'cancel', id: wireId });
    } catch {
      // The port is gone; disconnecting ends the run.
    }
    finish({ id: runId, kind: 'result', ok: false, text: 'Stopped.' });
  };
  activeRuns?.set(runId, cancel);
  const timer = setTimeout(() => {
    try {
      host.postMessage({ type: 'cancel', id: wireId });
    } catch {
      // Disconnecting below ends it.
    }
    finish({ id: runId, kind: 'result', ok: false, text: 'The agent took too long and was stopped.' });
  }, timeoutMs + 5000);
  host.onDisconnect.addListener(() => {
    const detail = disconnectReason(host);
    finish({ id: runId, kind: 'result', ok: false, reason: 'not-installed', text: detail || 'The agent host stopped. Run the setup command in Settings → Agents again.' });
  });
  host.onMessage.addListener((message) => {
    const value = message && typeof message === 'object' ? (message as Record<string, unknown>) : {};
    if (value.type === 'error' && (!value.id || value.id === wireId)) {
      finish({ id: runId, kind: 'result', ok: false, text: String(value.error ?? 'The agent host rejected the request.') });
      return;
    }
    if (value.id !== wireId) return;
    if (value.type === 'event' && value.kind === 'text' && typeof value.text === 'string') {
      length += value.text.length;
      if (length <= MAX_REPLY_CHARS) send({ id: runId, kind: 'text', text: value.text });
      return;
    }
    if (value.type === 'result') {
      const ok = value.ok === true && typeof value.text === 'string';
      finish({ id: runId, kind: 'result', ok, text: ok ? String(value.text) : String(value.error ?? 'The agent returned no answer.') });
    }
  });
  port.onDisconnect.addListener(() => {
    if (settled) return;
    activeRuns?.delete(runId);
    try {
      host.postMessage({ type: 'cancel', id: wireId });
      host.disconnect();
    } catch {
      // Nothing left to stop.
    }
    settled = true;
    clearTimeout(timer);
  });
  if (!activeRuns) {
    port.onMessage.addListener((command) => {
      const value = command && typeof command === 'object' ? (command as AgentsPortCommand) : ({} as AgentsPortCommand);
      if (value.type === 'agents:cancel' && (!value.id || value.id === runId)) cancel();
    });
  }
  try {
    host.postMessage(nativeMessageOf({ agent: request.agent as never, prompt: request.prompt, system: String(request.system ?? ''), model: String(request.model ?? ''), timeoutMs }, wireId));
  } catch {
    finish({ id: runId, kind: 'result', ok: false, reason: 'not-installed', text: 'The agent host is not running.' });
  }
}

export function installAgentHandlers(apis: BackgroundApis): void {
  apis.runtime.onConnect.addListener((port, sender) => {
    if (port?.name !== AGENTS_CHANNEL) return;
    if (!ownContext(apis, port.sender ?? sender)) {
      port.postMessage({ id: '', kind: 'result', ok: false, text: 'Only Kriko can run an agent.' });
      port.disconnect();
      return;
    }
    const activeRuns = new Map<string, () => void>();
    port.onMessage.addListener((message) => {
      const value = message && typeof message === 'object' ? (message as AgentsPortCommand) : ({} as AgentsPortCommand);
      if (value.type === 'agents:cancel') {
        activeRuns.get(value.id)?.();
        return;
      }
      runThroughHost(apis, port, message, activeRuns);
    });
  });
}

export async function answerAgentMessage(apis: BackgroundApis, raw: unknown, sender: SenderLike | undefined): Promise<unknown> {
  const message = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  if (message.type !== 'agents:detect') return undefined;
  if (!ownContext(apis, sender)) return { ok: false, state: 'not-installed', error: 'Only Kriko can ask for the agent host.' };
  return detectThroughHost(apis);
}
