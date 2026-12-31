import {
  fetchPage,
  fetchRoute,
  newTurnId,
  searchRoute,
  searchWeb,
  type Route,
  type RouteKind,
  type SearchOutcome,
} from '@engine/providers';

import type { MagnetAccount } from '../account/magnet';
import { searchMagnet } from '../magnet/client';
import type { Settings } from '../providers/types';
import { DEFAULT_MAGNET_URL } from '../providers/types';
import { braveSearch, exaSearch, linkupSearch, tavilySearch } from '../search/adapters';
import { applySourceRules, type SourceRule } from '../sources/model';
import type { StoredSession } from './session';

export function searchAccess(settings: Settings, session: StoredSession | null): boolean {
  return settings.search.provider !== 'kriko' || Boolean(session?.token);
}

function gatewayTurnId(): string {
  return newTurnId();
}

async function runSearch(
  provider: Settings['search']['provider'],
  key: string,
  query: string,
  count: number,
  signal: AbortSignal | undefined,
  settings: Settings,
  account: MagnetAccount | null = null,
): Promise<SearchOutcome> {
  if (provider === 'magnet') {
    const localUrl = settings.search.magnetUrl || DEFAULT_MAGNET_URL;
    const outcome = await searchMagnet({
      query,
      count,
      onDeviceUrl: localUrl,
      hostedUrl: account?.hostedUrl || undefined,
      token: account?.token,
      log: Boolean(settings.search.magnetLog),
      signal,
    });
    return outcome ?? { hits: [], error: 'Kriko Magnet is not running on this device and no hosted address answers.' };
  }
  if (!key.trim()) return { hits: [], error: 'Add a search key in Kriko settings.' };
  const trimmed = key.trim();
  if (provider === 'tavily') return tavilySearch(query, count, trimmed, signal);
  if (provider === 'brave') return braveSearch(query, count, trimmed, signal);
  if (provider === 'linkup') return linkupSearch(query, count, trimmed, signal);
  if (provider === 'exa') return exaSearch(query, count, trimmed, signal);
  return { hits: [], error: 'This search provider has no key.' };
}

/** Runs the backup once when the primary errors, is rate-limited or finds nothing. */
export async function searchWithFallback(
  primary: () => Promise<SearchOutcome>,
  backup: (() => Promise<SearchOutcome>) | null,
): Promise<SearchOutcome> {
  const first = await primary();
  if (!backup || (first.hits.length > 0 && !first.error)) return first;
  const second = await backup();
  return second.hits.length > 0 || !second.error ? second : { ...second, error: second.error || first.error };
}

function isRoute(value: unknown): value is Route {
  return Boolean(value && typeof value === 'object' && typeof (value as Route).url === 'string' && typeof (value as Route).key === 'string');
}

async function searchWithKriko(
  query: string,
  count: number,
  incomingRoute: unknown,
  signal: AbortSignal | undefined,
  settings: Settings,
  session: StoredSession | null,
  turn: string,
  kind: RouteKind,
): Promise<SearchOutcome> {
  if (isRoute(incomingRoute) && incomingRoute.url && incomingRoute.key) {
    return searchWeb(query, count, incomingRoute, signal);
  }
  if (!session?.token) return { hits: [], error: 'Kriko search needs a Kriko session. Sign in or add a search key.' };
  const route = searchRoute({ gateway: settings.gateway, mistral: session.token }, turn, kind);
  return searchWeb(query, count, route, signal);
}

async function searchWith(
  query: string,
  count: number,
  incomingRoute: unknown,
  signal: AbortSignal | undefined,
  settings: Settings,
  session: StoredSession | null,
  turn: string,
  kind: RouteKind,
  rules: readonly SourceRule[] = [],
  account: MagnetAccount | null = null,
): Promise<SearchOutcome> {
  const provider = settings.search.provider;
  let outcome: SearchOutcome;
  if (provider === 'kriko') {
    outcome = await searchWithKriko(query, count, incomingRoute, signal, settings, session, turn, kind);
  } else {
    const primary = () => runSearch(provider, settings.search.apiKey, query, count, signal, settings, account);
    const backupProvider = settings.search.backup;
    const backup = !backupProvider || backupProvider === provider
      ? null
      : backupProvider === 'kriko'
        ? () => searchWithKriko(query, count, incomingRoute, signal, settings, session, turn, kind)
        : () => runSearch(backupProvider, settings.search.backupApiKey, query, count, signal, settings, account);
    outcome = backup ? await searchWithFallback(primary, backup) : await primary();
  }
  if (!rules.length || !outcome.hits.length) return outcome;
  return { ...outcome, hits: applySourceRules(outcome.hits, rules) };
}

function stripHtml(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

const READ_TIMEOUT_MS = 12_000;
const MAX_REDIRECTS = 5;

/** A fetch signal combining the caller's signal with a timeout, so a silent server cannot hang a check. */
function readSignal(signal: AbortSignal | undefined, ms: number): { signal: AbortSignal; done(): void } {
  const controller = new AbortController();
  if (signal?.aborted) {
    controller.abort();
    return { signal: controller.signal, done: () => undefined };
  }
  const timer = setTimeout(() => controller.abort(), ms);
  const onAbort = () => controller.abort();
  signal?.addEventListener('abort', onAbort, { once: true });
  return {
    signal: controller.signal,
    done: () => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
    },
  };
}

/** A public http(s) page address; loopback, private, CGNAT, IPv6 literals, credentials and other schemes are refused. */
function readablePageUrl(value: string): string {
  try {
    const parsed = new URL(value.trim());
    const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
    if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password) return '';
    if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.includes(':')) return '';
    if (/^127\./.test(host) || /^0\./.test(host) || /^169\.254\./.test(host) || /^10\./.test(host) || /^192\.168\./.test(host) || /^172\.(1[6-9]|2\d|3[01])\./.test(host) || /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(host)) return '';
    return parsed.toString();
  } catch {
    return '';
  }
}

async function directRead(rawUrl: string, signal?: AbortSignal): Promise<{ title: string; pageText: string; error: string }> {
  let current = readablePageUrl(rawUrl);
  if (!current) return { title: '', pageText: '', error: 'That is not a readable page address.' };
  const read = readSignal(signal, READ_TIMEOUT_MS);
  try {
    let response: Response | null = null;
    for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
      response = await fetch(current, { signal: read.signal, redirect: 'manual' });
      if (response.status >= 300 && response.status < 400) {
        const location = response.headers?.get?.('location');
        if (!location) return { title: '', pageText: '', error: `The page answered ${response.status}.` };
        if (hop === MAX_REDIRECTS) return { title: '', pageText: '', error: 'The page redirected too many times.' };
        const next = readablePageUrl(new URL(location, current).toString());
        if (!next) return { title: '', pageText: '', error: 'That redirect target is not a readable page address.' };
        current = next;
        continue;
      }
      break;
    }
    if (!response) return { title: '', pageText: '', error: 'The page could not be read from the browser.' };
    if (response.url && !readablePageUrl(response.url)) {
      return { title: '', pageText: '', error: 'That redirect target is not a readable page address.' };
    }
    if (!response.ok) return { title: '', pageText: '', error: `The page answered ${response.status}.` };
    const html = await response.text();
    const title = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]?.trim() ?? '';
    const pageText = stripHtml(html).slice(0, 4000);
    if (!pageText) return { title: '', pageText: '', error: 'The page returned no readable text.' };
    return { title, pageText, error: '' };
  } catch {
    return { title: '', pageText: '', error: 'The page could not be read from the browser.' };
  } finally {
    read.done();
  }
}

async function readWith(
  url: string,
  incomingRoute: unknown,
  signal: AbortSignal | undefined,
  settings: Settings,
  session: StoredSession | null,
  turn: string,
  kind: RouteKind,
): Promise<{ title: string; pageText: string; error: string }> {
  const provider = settings.search.provider;
  const read = readSignal(signal, READ_TIMEOUT_MS);
  try {
    if (provider === 'kriko') {
      if (isRoute(incomingRoute) && incomingRoute.url && incomingRoute.key) {
        return await fetchPage(url, incomingRoute, read.signal);
      }
      if (!session?.token) return { title: '', pageText: '', error: 'Kriko page reading needs a Kriko session.' };
      return await fetchPage(url, fetchRoute({ gateway: settings.gateway, mistral: session.token }, turn, kind), read.signal);
    }
    const key = settings.search.apiKey.trim();
    if (provider === 'linkup' && key) {
      const response = await fetch('https://api.linkup.so/v1/fetch', {
        method: 'POST',
        headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ url }),
        signal: read.signal,
      });
      if (!response.ok) return { title: '', pageText: '', error: `The page reader answered ${response.status}.` };
      const body = await response.json() as Record<string, unknown>;
      const markdown = typeof body.markdown === 'string' ? body.markdown : typeof body.content === 'string' ? body.content : '';
      return { title: typeof body.title === 'string' ? body.title : '', pageText: markdown.slice(0, 4000), error: '' };
    }
    if (provider === 'tavily' && key) {
      const response = await fetch('https://api.tavily.com/extract', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ api_key: key, urls: [url] }),
        signal: read.signal,
      });
      if (!response.ok) return { title: '', pageText: '', error: `The page reader answered ${response.status}.` };
      const body = await response.json() as Record<string, unknown>;
      const first = Array.isArray(body.results) ? body.results[0] as Record<string, unknown> : null;
      return {
        title: '',
        pageText: typeof first?.raw_content === 'string' ? first.raw_content.slice(0, 4000) : '',
        error: '',
      };
    }
    if (provider === 'exa' && key) {
      const response = await fetch('https://api.exa.ai/contents', {
        method: 'POST',
        headers: { 'x-api-key': key, 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids: [url], text: { maxCharacters: 4000 } }),
        signal: read.signal,
      });
      if (!response.ok) return { title: '', pageText: '', error: `The page reader answered ${response.status}.` };
      const body = await response.json() as Record<string, unknown>;
      const first = Array.isArray(body.results) ? body.results[0] as Record<string, unknown> : null;
      return {
        title: typeof first?.title === 'string' ? first.title : '',
        pageText: typeof first?.text === 'string' ? first.text.slice(0, 4000) : '',
        error: '',
      };
    }
    return await directRead(url, read.signal);
  } catch {
    return { title: '', pageText: '', error: 'The page could not be read.' };
  } finally {
    read.done();
  }
}

/** Search and page reading alone: the service worker can price-check without loading a model SDK. */
export function retrievalDependencies(
  settings: Settings,
  session: StoredSession | null,
  kind: RouteKind = 'research',
  rules: readonly SourceRule[] = [],
  account: MagnetAccount | null = null,
) {
  const turn = gatewayTurnId();
  return {
    turn,
    search: (query: string, count: number, route: unknown, signal?: AbortSignal) =>
      searchWith(query, count, route, signal, settings, session, turn, kind, rules, account),
    fetch: (url: string, route: unknown, signal?: AbortSignal) =>
      readWith(url, route, signal, settings, session, turn, kind),
  };
}
