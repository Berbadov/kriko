import { buildInstaller, isValidExtensionId, isValidGeckoId, type HostSource, type InstallPlatform } from './installer';
import { AGENTS_CHANNEL, type AgentInfo, type AgentsPortCommand, type AgentsPortEvent, type DetectReply } from '../lib/agents-protocol';
import { AGENT_IDS, NATIVE_HOST_NAME } from '../providers/agent';
import { nativeMessageOf } from '../providers/legacy';
import type { BrowserApis } from '../providers/agents';

const RUN_TIMEOUT_MS = 180_000;

const MAX_REPLY_CHARS = 200_000;

export interface BackgroundApis extends BrowserApis {
  runtime: {
    id?: string;
    getURL(path: string): string;
    sendMessage?(message: unknown): Promise<unknown>;
    onConnect: { addListener(listener: (port: RuntimePortLike, sender?: SenderLike) => void): void };
  };
  connect?: (info?: { name?: string }) => RuntimePortLike;
}

export interface NativeHostPort {
  postMessage(message: unknown): void;
  disconnect(): void;
  onMessage: { addListener(listener: (message: unknown) => void): void };
  onDisconnect: { addListener(listener: () => void): void };
}

const BROWSERS = globalThis as unknown as { browser?: BackgroundApis & { runtime?: { connectNative?: (name: string) => NativeHostPort; onMessage?: { addListener(listener: (raw: unknown, sender: SenderLike, sendResponse: (reply?: unknown) => void) => boolean | undefined): void } } }; chrome?: { runtime?: { connectNative?: (name: string) => NativeHostPort; onMessage?: { addListener(listener: (raw: unknown, sender: SenderLike, sendResponse: (reply?: unknown) => void) => boolean | undefined): void } } } };

function connectHost(apis: BackgroundApis): NativeHostPort | undefined {
  const fromApis = apis.connectNative ?? (apis.connect as ((info: { name: string }) => NativeHostPort) | undefined);
  if (fromApis) return fromApis.call(apis, { name: NATIVE_HOST_NAME } as never);
  for (const api of [BROWSERS.chrome, BROWSERS.browser] as Array<{ runtime?: { connectNative?: (name: string) => NativeHostPort } } | undefined>) {
    if (api?.runtime?.connectNative) return api.runtime.connectNative(NATIVE_HOST_NAME);
  }
  return undefined;
}

interface RuntimePortLike {
  name?: string;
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
  const self = apis.runtime.id;
  if (!self) return false;
  const prefix = `chrome-extension://${self}/`;
  const firefoxPrefix = `moz-extension://${self}/`;
  const fromUs = (candidate: SenderLike | undefined) => Boolean(candidate) && (candidate?.id === undefined || candidate.id === self) && (
    (candidate?.url ?? '').startsWith(prefix)
    || (candidate?.url ?? '').startsWith(firefoxPrefix)
    || (typeof candidate?.origin === 'string' && (candidate.origin === `chrome-extension://${self}` || candidate.origin === `moz-extension://${self}`))
  );
  return fromUs(sender);
}

interface HostPort {
  postMessage(message: unknown): void;
  disconnect(): void;
  onMessage: { addListener(listener: (message: unknown) => void): void };
  onDisconnect: { addListener(listener: () => void): void };
}

export async function detectThroughHost(apis: BackgroundApis): Promise<DetectReply> {
  if (!apis.connectNative && !apis.connect && !BROWSERS.chrome?.runtime?.connectNative && !BROWSERS.browser?.runtime?.connectNative) {
    return { state: 'not-installed', error: 'This browser has no native messaging.' };
  }
  let host: HostPort | undefined;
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
    host.onDisconnect.addListener(() => finish({ state: 'not-installed', error: 'The agent host closed the connection. Re-run the installer in Settings → Agents.' }));
    host.onMessage.addListener((raw) => {
      const message = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
      if (message.type === 'list' && Array.isArray(message.agents)) {
        const agents = (message.agents as AgentInfo[]).filter((item) => typeof item?.agent === 'string' && AGENT_IDS.includes(item.agent as never));
        finish({ state: 'ok', agents });
      }
    });
    try {
      host.postMessage({ type: 'list' });
    } catch {
      finish({ state: 'not-installed', error: 'The agent host could not be started.' });
    }
  });
}

export function runThroughHost(apis: BackgroundApis, port: RuntimePortLike, raw: unknown): void {
  const request = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  if (request.type !== 'agents:run' || typeof request.id !== 'string' || typeof request.agent !== 'string' || typeof request.prompt !== 'string') {
    port.postMessage({ id: String(request.id ?? ''), kind: 'result', ok: false, text: 'Invalid run request.' });
    return;
  }
  if (!apis.connectNative && !apis.connect && !BROWSERS.chrome?.runtime?.connectNative && !BROWSERS.browser?.runtime?.connectNative) {
    port.postMessage({ id: request.id, kind: 'result', ok: false, reason: 'not-installed', text: 'This browser has no native messaging.' });
    return;
  }
  let host: HostPort;
  try {
    host = connectHost(apis)!;
  } catch {
    port.postMessage({ id: request.id, kind: 'result', ok: false, reason: 'not-installed', text: 'The Kriko agent host is not installed. Click Connect agents in Settings → Agents.' });
    return;
  }
  const wireId = `${request.id.slice(0, 30)}-${crypto.randomUUID().slice(0, 8)}`.replace(/[^A-Za-z0-9._-]/g, '');
  const runId = request.id;
  const timeoutMs = Math.min(Number(request.timeoutMs) || RUN_TIMEOUT_MS, RUN_TIMEOUT_MS);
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
    clearTimeout(timer);
    send(event);
    try {
      host.disconnect();
    } catch {
      // Already closed.
    }
    try {
      port.disconnect();
    } catch {
      // The panel is gone.
    }
  };
  const timer = setTimeout(() => {
    try {
      host.postMessage({ type: 'cancel', id: wireId });
    } catch {
      // Disconnecting below ends it.
    }
    finish({ id: runId, kind: 'result', ok: false, text: 'The agent took too long and was stopped.' });
  }, timeoutMs + 5000);
  host.onDisconnect.addListener(() => finish({ id: runId, kind: 'result', ok: false, reason: 'not-installed', text: 'The agent host stopped. Re-run the installer in Settings → Agents.' }));
  host.onMessage.addListener((message) => {
    const value = message && typeof message === 'object' ? (message as Record<string, unknown>) : {};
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
    try {
      host.postMessage({ type: 'cancel', id: wireId });
      host.disconnect();
    } catch {
      // Nothing left to stop.
    }
    settled = true;
    clearTimeout(timer);
  });
  port.onMessage.addListener((command) => {
    const value = command && typeof command === 'object' ? (command as AgentsPortCommand) : ({} as AgentsPortCommand);
    if (value.type === 'agents:cancel') {
      try {
        host.postMessage({ type: 'cancel', id: wireId });
      } catch {
        // The port is gone; disconnecting ends the run.
      }
      finish({ id: runId, kind: 'result', ok: false, text: 'Stopped.' });
    }
  });
  try {
    host.postMessage(nativeMessageOf({ agent: request.agent as never, prompt: request.prompt, system: String(request.system ?? ''), model: String(request.model ?? ''), timeoutMs }, wireId));
  } catch {
    finish({ id: runId, kind: 'result', ok: false, reason: 'not-installed', text: 'The agent host is not running.' });
  }
}

export function buildConnectScript(apis: BackgroundApis, raw: unknown, geckoId: string, sources: readonly HostSource[]): { ok: true; script: string } | { ok: false; error: string } {
  const request = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const id = apis.runtime.id ?? '';
  const platform = request.platform as InstallPlatform;
  if (!isValidExtensionId(id)) return { ok: false, error: 'The extension id is missing.' };
  if (!['windows', 'mac', 'linux'].includes(platform)) return { ok: false, error: 'Unknown platform.' };
  if (!isValidGeckoId(geckoId)) return { ok: false, error: 'The Firefox add-on id is missing from the manifest.' };
  try {
    return { ok: true, script: buildInstaller({ extensionId: id, geckoId, platform, update: request.update === true, sources }) };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : 'The installer could not be built.' };
  }
}

export function installAgentHandlers(apis: BackgroundApis): void {
  apis.runtime.onConnect.addListener((port, sender) => {
    if (port?.name !== AGENTS_CHANNEL) return;
    if (!ownContext(apis, sender) && sender !== undefined) {
      port.postMessage({ id: '', kind: 'result', ok: false, text: 'Only Kriko can run an agent.' });
      port.disconnect();
      return;
    }
    port.onMessage.addListener((message) => runThroughHost(apis, port, message));
  });
}

export async function answerAgentMessage(apis: BackgroundApis, raw: unknown, sender: SenderLike | undefined, geckoId: string, sources: readonly HostSource[]): Promise<unknown> {
  const message = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  if (message.type !== 'agents:detect' && message.type !== 'agents:connect-script') return undefined;
  if (!ownContext(apis, sender)) return { ok: false, state: 'not-installed', error: 'Only Kriko can ask for the agent host.' };
  if (message.type === 'agents:connect-script') return buildConnectScript(apis, message, geckoId, sources);
  if (message.type === 'agents:detect') return detectThroughHost(apis);
  return undefined;
}
