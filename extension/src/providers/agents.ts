import { browser } from 'wxt/browser';

import { AGENTS_CHANNEL, type AgentsPortCommand, type AgentsPortEvent, type AgentInfo, type AgentsPortRequest, type DetectReply } from '../lib/agents-protocol';
import { AGENT_IDS, WEB_SITE_ORIGIN, type AgentId, type WebSite } from './agent';
import { assertNotAborted, completionOf, providerError, type CompleteFn } from './core';

export const AGENT_TIMEOUT_MS = 180_000;

const MAX_REPLY_CHARS = 200_000;

export const PAIRING_KEY = 'kriko.agents.v1';

const SYSTEM = [
  'You are Kriko, a check-before-you-buy assistant.',
  'Answer only from the evidence in this message. Never add a product fact, price, recall or fault from memory.',
  'Put the source number in square brackets beside every finding, for example [2].',
  'Say clearly when the evidence does not settle something.',
  'Keep the answer short and concrete, in the language of the question.',
].join(' ');

export interface AgentRequest {
  agent: AgentId;
  prompt: string;
  system: string;
  model: string;
  timeoutMs?: number;
}

interface NativePort {
  postMessage(message: unknown): void;
  disconnect(): void;
  onMessage: { addListener(listener: (message: unknown) => void): void; removeListener?(listener: (message: unknown) => void): void };
  onDisconnect: { addListener(listener: () => void): void; removeListener?(listener: () => void): void };
}

export interface BrowserApis {
  connectNative?: (name: string) => NativePort;
  connect?: (info?: { name?: string }) => RuntimePort;
  permissions?: { contains(permissions: { origins?: string[]; permissions?: string[] }): Promise<boolean> };
  runtime?: { lastError?: { message?: string }; getURL?(path: string): string; sendMessage?(message: unknown): Promise<unknown> };
  tabs?: {
    query(query: { url: string }): Promise<Array<{ id?: number; status?: string }>>;
    create(options: { url: string; active: boolean }): Promise<{ id?: number }>;
    sendMessage(tabId: number, message: unknown): Promise<unknown>;
  };
}

export interface RuntimePort {
  postMessage(message: unknown): void;
  disconnect(): void;
  onMessage: { addListener(listener: (message: unknown) => void): void };
  onDisconnect: { addListener(listener: () => void): void };
}

export type HostOutcome =
  | { ok: true; text: string; via: 'native' | 'http' }
  | { ok: false; error: string; reason: 'not-installed' | 'no-origin' | 'no-token' | 'unreachable' | 'failed' };

export function promptOf(messages: readonly Record<string, unknown>[]): { system: string; conversation: string } {
  let system = SYSTEM;
  let evidence = '';
  const lines: string[] = [];
  for (const message of messages) {
    const content = typeof message.content === 'string' ? message.content : '';
    if (!content) continue;
    if (message.role === 'system') {
      system += `\n\n${content.slice(0, 2000)}`;
      continue;
    }
    if (message.role === 'tool') {
      evidence += `${evidence ? '\n\n' : ''}${content}`;
      continue;
    }
    lines.push(`${message.role === 'assistant' ? 'Kriko' : 'Reader'}: ${content}`);
  }
  if (evidence) system += '\n\nRetrieved evidence is included at the top of the reader message; cite its bracketed numbers.';
  return { system: system.slice(0, 4000), conversation: `${evidence ? `${evidence}\n\n` : ''}${lines.join('\n\n')}` };
}

export function extensionIdFrom(url: string): string {
  return url.startsWith('chrome-extension://') || url.startsWith('moz-extension://') ? url.split('/')[2]?.split('?')[0] ?? '' : '';
}

export async function detectAgents(apis: BrowserApis, timeoutMs = 12_000): Promise<DetectReply> {
  const send = apis.runtime?.sendMessage;
  if (!send) return { state: 'not-installed', error: 'This browser cannot ask the Kriko agent host.' };
  const call = (send as (message: unknown) => Promise<unknown>).call(apis.runtime, { type: 'agents:detect' });
  return Promise.race([
    call.then((reply) => reply as DetectReply).catch((error: unknown) => ({
      state: 'not-installed' as const,
      error: error instanceof Error ? error.message : 'The Kriko agent host did not answer.',
    })),
    new Promise<DetectReply>((resolve) => setTimeout(() => resolve({ state: 'not-installed', error: 'The Kriko agent host did not answer in time.' }), timeoutMs)),
  ]);
}

export async function runOnHostPort(
  apis: BrowserApis,
  request: AgentRequest,
  onText: (delta: string) => void,
  signal?: AbortSignal,
): Promise<HostOutcome> {
  if (!apis.connect) return { ok: false, reason: 'not-installed', error: 'This browser cannot reach the Kriko background.' };
  let port: RuntimePort;
  try {
    port = apis.connect({ name: AGENTS_CHANNEL });
  } catch {
    return { ok: false, reason: 'not-installed', error: 'The Kriko background is not reachable. Reload the extension.' };
  }
  const id = crypto.randomUUID();
  const timeoutMs = request.timeoutMs ?? AGENT_TIMEOUT_MS;
  return new Promise<HostOutcome>((resolve) => {
    let settled = false;
    let length = 0;
    let text = '';
    const finish = (outcome: HostOutcome) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal?.removeEventListener('abort', abort);
      try {
        port.disconnect();
      } catch {
        // The background already closed the port.
      }
      resolve(outcome);
    };
    const abort = () => {
      try {
        port.postMessage({ type: 'agents:cancel', id } satisfies AgentsPortCommand);
      } catch {
        // Disconnecting cancels the run on the background side too.
      }
      finish({ ok: false, reason: 'unreachable', error: 'Stopped.' });
    };
    const timer = setTimeout(() => finish({ ok: false, reason: 'failed', error: 'The agent did not answer in time.' }), timeoutMs + 5000);
    signal?.addEventListener('abort', abort, { once: true });
    port.onDisconnect.addListener(() => {
      if (!settled && text.trim()) finish({ ok: true, via: 'native', text });
      else finish({ ok: false, reason: 'unreachable', error: 'The Kriko background stopped the run.' });
    });
    port.onMessage.addListener((raw) => {
      const message = raw && typeof raw === 'object' ? (raw as AgentsPortEvent & Record<string, unknown>) : ({} as AgentsPortEvent);
      if (message.id !== id) return;
      if (message.kind === 'text' && typeof message.text === 'string') {
        length += message.text.length;
        if (length <= MAX_REPLY_CHARS) {
          text += message.text;
          onText(message.text);
        }
        return;
      }
      if (message.kind === 'result') {
        finish(message.ok === true && typeof message.text === 'string'
          ? { ok: true, via: 'native', text: message.text }
          : { ok: false, reason: message.reason === 'not-installed' ? 'not-installed' : 'failed', error: String(message.text ?? 'The agent returned no answer.') });
      }
    });
    try {
      port.postMessage({ type: 'agents:run', id, agent: request.agent, prompt: request.prompt, system: request.system, model: request.model, timeoutMs } satisfies AgentsPortRequest);
    } catch {
      finish({ ok: false, reason: 'not-installed', error: 'The Kriko background is not reachable.' });
    }
  });
}

export function isInstalled(agents: readonly AgentInfo[]): boolean {
  return agents.some((agent) => agent.found);
}

export async function testAgent(apis: BrowserApis, agent: AgentId): Promise<HostOutcome> {
  return runOnHostPort(apis, { agent, prompt: 'Reply with exactly: OK', system: '', model: '', timeoutMs: 90_000 }, () => undefined);
}

export function agentComplete(apis: BrowserApis, settings: { id: AgentId; model: string }): CompleteFn {
  return async (request) => {
    assertNotAborted(request.signal);
    if (request.tools.length && request.requireTools) {
      throw providerError(new Error('The installed agent answers in one pass, over the evidence Kriko gathers; it cannot call Kriko’s search tools.'));
    }
    const { system, conversation } = promptOf(request.messages);
    let text = '';
    const outcome = await runOnHostPort(apis, { agent: settings.id, prompt: conversation, system, model: settings.model, timeoutMs: Math.min(request.timeoutMs || AGENT_TIMEOUT_MS, AGENT_TIMEOUT_MS) }, (delta) => {
      text += delta;
      request.onText?.(delta);
    }, request.signal).catch((error: unknown): HostOutcome => ({ ok: false, reason: 'failed', error: error instanceof Error ? error.message : 'The agent could not answer.' }));
    if (!outcome.ok) throw providerError(new Error(outcome.error));
    return completionOf({ text: outcome.text || text, finish: 'stop' });
  };
}

export interface ConnectInfo {
  platform: 'windows' | 'mac' | 'linux';
  update: boolean;
}

export async function fetchConnectScript(apis: BrowserApis, info: ConnectInfo): Promise<string> {
  const send = apis.runtime?.sendMessage;
  if (!send) throw new Error('This browser cannot build the installer.');
  const reply = await (send as (message: unknown) => Promise<unknown>).call(apis.runtime, { type: 'agents:connect-script', ...info }).catch((error: unknown) => ({
    ok: false as const,
    error: error instanceof Error ? error.message : 'The installer could not be built.',
  })) as { ok: boolean; script?: string; error?: string };
  if (!reply.ok || typeof reply.script !== 'string' || !reply.script) throw new Error(reply.error ?? 'The installer could not be built.');
  return reply.script;
}

export function platformOf(): ConnectInfo['platform'] {
  const agent = navigator.userAgent;
  const platform = (navigator as { userAgentData?: { platform?: string } }).userAgentData?.platform ?? navigator.platform ?? '';
  if (/Win/i.test(platform) || /Windows/i.test(agent)) return 'windows';
  if (/Mac/i.test(platform) || /Mac OS X/i.test(agent)) return 'mac';
  return 'linux';
}

export function downloadText(name: string, text: string, type: 'text/plain' | 'application/octet-stream' = 'text/plain'): void {
  const blob = new Blob([text], { type });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = name;
  anchor.rel = 'noopener';
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export function agentNotesOf(agents: readonly AgentInfo[]): AgentInfo[] {
  return AGENT_IDS.map((id) => agents.find((item) => item.agent === id) ?? { agent: id, found: false, version: '' });
}

export async function webSiteTab(apis: BrowserApis, site: WebSite): Promise<number | null> {
  const tabs = await apis.tabs?.query({ url: `${WEB_SITE_ORIGIN[site]}/*` }).catch(() => []) ?? [];
  const ready = tabs.find((tab) => tab.status === 'complete') ?? tabs[0];
  if (ready?.id !== undefined) return ready.id;
  const created = await apis.tabs?.create({ url: WEB_SITE_ORIGIN[site], active: true }).catch(() => null);
  return created?.id ?? null;
}

export async function askWebSite(
  apis: BrowserApis,
  site: WebSite,
  prompt: string,
  options: { onText?: (delta: string) => void; signal?: AbortSignal; timeoutMs?: number; system?: string } = {},
): Promise<HostOutcome> {
  const granted = await apis.permissions?.contains({ origins: [`${WEB_SITE_ORIGIN[site]}/*`] }).catch(() => false);
  if (!granted) return { ok: false, reason: 'no-origin', error: 'Kriko needs permission for this site before it can relay a question. Click Test to grant it.' };
  const tabId = await webSiteTab(apis, site);
  if (tabId === null) return { ok: false, reason: 'unreachable', error: 'The chat tab could not be opened.' };
  const message = { type: 'kriko:webai', op: 'ask', prompt: prompt.slice(0, 20_000), system: (options.system ?? '').slice(0, 4_000), timeoutMs: options.timeoutMs ?? 120_000 };
  let answer = await apis.tabs!.sendMessage(tabId, message).catch(() => null);
  if (answer === null) {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    answer = await apis.tabs!.sendMessage(tabId, message).catch(() => null);
  }
  return answer === null ? { ok: false, reason: 'unreachable', error: 'The chat tab did not answer. Reload it once and try again.' } : outcomeOf(answer, options.onText);
}

export function webChatComplete(site: WebSite): CompleteFn {
  return async (request) => {
    assertNotAborted(request.signal);
    if (request.tools.length && request.requireTools) {
      throw providerError(new Error('The web chat route answers in one pass; it cannot call Kriko’s search tools.'));
    }
    const asked = promptOf(request.messages);
    const outcome = await askWebSite(agentHostApis(), site, asked.conversation, { signal: request.signal, system: asked.system });
    if (!outcome.ok) throw providerError(new Error(outcome.error));
    request.onText?.(outcome.text);
    return completionOf({ text: outcome.text, finish: 'stop' });
  };
}

function outcomeOf(raw: unknown, onText?: (delta: string) => void): HostOutcome {
  const value = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  if (value.ok === true && typeof value.text === 'string') {
    onText?.(value.text);
    return { ok: true, via: 'native', text: value.text };
  }
  const reason = value.reason === 'no-origin' || value.reason === 'unreachable' ? value.reason : 'unreachable';
  return { ok: false, reason, error: String(value.error ?? 'The chat page answered nothing.') };
}

export function agentHostApis(): BrowserApis {
  return browser as unknown as BrowserApis;
}

export function isAgentId(value: unknown): value is AgentId {
  return (AGENT_IDS as readonly unknown[]).includes(value);
}
