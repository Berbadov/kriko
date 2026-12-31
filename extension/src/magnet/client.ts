import type { SearchHit, SearchOutcome } from '@engine/providers';
import { rankHits } from '@engine/sourceRank';

import { appendMagnetLog } from '../search/adapters';

export const MAGNET_DEFAULT_URL = 'http://127.0.0.1:8000';

export type MagnetErrorCode = 'not_running' | 'unauthorized' | 'timeout' | 'bad_endpoint' | 'http' | 'bad_response';

export class MagnetError extends Error {
  readonly code: MagnetErrorCode;
  readonly status: number;

  constructor(code: MagnetErrorCode, message: string, status = 0) {
    super(message);
    this.name = 'MagnetError';
    this.code = code;
    this.status = status;
  }
}

export interface MagnetEndpoint {
  baseUrl: string;
  token: string;
}

export interface MagnetHealth {
  ok: boolean;
  detail: string;
  error: MagnetErrorCode | '';
}

const HEALTH_TIMEOUT_MS = 2_000;
const HEALTH_CACHE_MS = 15_000;
const SEARCH_TIMEOUT_MS = 30_000;

const healthCache = new Map<string, { at: number; value: MagnetHealth }>();

export function nonLoopbackPattern(url: string): string | null {
  try {
    const parsed = new URL(url.trim());
    if (parsed.protocol !== 'https:' || isLoopbackHost(parsed.hostname)) return null;
    return `${parsed.origin}/*`;
  } catch {
    return null;
  }
}

export function isLoopbackHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  return host === 'localhost' || host.endsWith('.localhost') || host === '::1' || /^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(host);
}

function parse(baseUrl: string): URL {
  let url: URL;
  try {
    url = new URL(baseUrl.trim());
  } catch {
    throw new MagnetError('bad_endpoint', 'The Magnet address is not a valid URL.');
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new MagnetError('bad_endpoint', 'The Magnet address must start with http:// or https://.');
  }
  if (url.protocol === 'http:' && !isLoopbackHost(url.hostname)) {
    throw new MagnetError('bad_endpoint', 'A hosted Magnet address must use https.');
  }
  url.search = '';
  url.hash = '';
  url.pathname = url.pathname.replace(/\/+$/, '');
  return url;
}

function originOf(url: URL): string {
  return `${url.origin}${url.pathname.replace(/\/+$/, '')}`;
}

export function onDeviceEndpoint(url = MAGNET_DEFAULT_URL): string | null {
  try {
    const parsed = parse(url);
    return parsed.protocol === 'http:' && isLoopbackHost(parsed.hostname) ? originOf(parsed) : null;
  } catch {
    return null;
  }
}

export function hostedEndpoint(url: string): string | null {
  try {
    return originOf(parse(url));
  } catch {
    return null;
  }
}

function headersOf(endpoint: MagnetEndpoint, baseUrl: string): Record<string, string> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  const token = endpoint.token.trim();
  if (token && endpoint.baseUrl.replace(/\/+$/, '') === baseUrl) headers.Authorization = `Bearer ${token}`;
  return headers;
}

function timeout(): MagnetError {
  return new MagnetError('timeout', 'Magnet did not answer in time.');
}

async function request(url: string, init: RequestInit, timeoutMs: number, signal?: AbortSignal): Promise<Response> {
  if (signal?.aborted) throw timeout();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const onAbort = () => controller.abort();
  signal?.addEventListener('abort', onAbort, { once: true });
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (error) {
    if (controller.signal.aborted || (error instanceof Error && error.name === 'AbortError')) throw timeout();
    throw new MagnetError('not_running', error instanceof Error && error.message ? error.message : 'Magnet could not be reached.');
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }
}

function mapStatus(status: number): MagnetError {
  if (status === 401 || status === 403) return new MagnetError('unauthorized', 'Magnet rejected the token.', status);
  if (status === 408 || status === 504) return timeout();
  return new MagnetError('http', `Magnet answered ${status}.`, status);
}

async function readJson(response: Response): Promise<Record<string, unknown>> {
  try {
    const parsed = await response.json();
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') throw timeout();
    throw new MagnetError('bad_response', 'Magnet answered with something other than JSON.');
  }
}

export async function probe(baseUrl: string, token = '', signal?: AbortSignal): Promise<MagnetHealth> {
  const base = hostedEndpoint(baseUrl);
  if (!base) {
    try {
      parse(baseUrl);
    } catch (error) {
      return { ok: false, detail: error instanceof Error ? error.message : 'Invalid Magnet address.', error: 'bad_endpoint' };
    }
    return { ok: false, detail: 'This address is not allowed for Magnet.', error: 'bad_endpoint' };
  }
  try {
    const response = await request(`${base}/health`, { headers: headersOf({ baseUrl: base, token }, base) }, HEALTH_TIMEOUT_MS, signal);
    if (!response.ok) {
      const mapped = mapStatus(response.status);
      return { ok: false, detail: mapped.message, error: mapped.code };
    }
    const body = await readJson(response);
    const pages = Number((body.index as Record<string, unknown> | undefined)?.pages ?? body.pages ?? 0);
    return {
      ok: body.ok !== false,
      detail: pages > 0 ? `${pages} pages indexed` : 'Connected',
      error: '',
    };
  } catch (error) {
    const mapped = error instanceof MagnetError ? error : new MagnetError('not_running', 'Magnet could not be reached.');
    return { ok: false, detail: mapped.message, error: mapped.code };
  }
}

export async function health(baseUrl: string, token = '', maxAgeMs = HEALTH_CACHE_MS): Promise<MagnetHealth> {
  const key = `${baseUrl.replace(/\/+$/, '')}\u0000${token ? 'token' : 'anon'}`;
  const cached = healthCache.get(key);
  if (cached && Date.now() - cached.at < maxAgeMs) return cached.value;
  const value = await probe(baseUrl, token);
  healthCache.set(key, { at: Date.now(), value });
  return value;
}

export function forgetHealth(): void {
  healthCache.clear();
}

export interface MagnetSearchOptions {
  query: string;
  count: number;
  onDeviceUrl?: string;
  hostedUrl?: string;
  token?: string;
  log?: boolean;
  signal?: AbortSignal;
}

/** On-device first, then the user's hosted Magnet; null when neither answers. Errors survive for the caller. */
export async function searchMagnet(options: MagnetSearchOptions): Promise<SearchOutcome | null> {
  const candidates: MagnetEndpoint[] = [];
  const local = onDeviceEndpoint(options.onDeviceUrl);
  const hosted = options.hostedUrl ? hostedEndpoint(options.hostedUrl) : null;
  if (local) candidates.push({ baseUrl: local, token: '' });
  if (hosted) candidates.push({ baseUrl: hosted, token: options.token ?? '' });
  const errors: string[] = [];
  for (const candidate of candidates) {
    const status = await health(candidate.baseUrl, candidate.token);
    if (!status.ok) {
      errors.push(status.detail);
      continue;
    }
    try {
      const outcome = await runSearch(options.query, options.count, candidate, Boolean(options.log), options.signal);
      if (outcome.error) errors.push(outcome.error);
      if (!outcome.error || outcome.hits.length > 0) return outcome;
    } catch (error) {
      errors.push(messageOf(error));
    }
  }
  return errors.length ? { hits: [], error: errors.join(' ') } : null;
}

async function runSearch(query: string, count: number, endpoint: MagnetEndpoint, log: boolean, signal?: AbortSignal): Promise<SearchOutcome> {
  const started = Date.now();
  try {
    const response = await request(`${endpoint.baseUrl}/search`, {
      method: 'POST',
      headers: { ...headersOf(endpoint, endpoint.baseUrl), 'X-Kriko-Log': log ? 'on' : 'off' },
      body: JSON.stringify({ query, k: Math.max(1, Math.min(count, 8)), fetch: true, budget_ms: 14_000 }),
    }, SEARCH_TIMEOUT_MS, signal);
    if (!response.ok) throw mapStatus(response.status);
    const data = await readJson(response);
    const hits = rows(data.results)
      .map((row) => hit(
        text(row.url),
        text(row.title) || text(row.domain),
        text(row.snippet) || text(row.clean_markdown),
        text(row.clean_markdown) || text(row.snippet),
      ))
      .filter((row): row is SearchHit => row !== null);
    if (log) await appendMagnetLog({ at: started, query, count: hits.length, ms: Date.now() - started });
    return { hits: rankHits(query, hits), error: '' };
  } catch (error) {
    const mapped = error instanceof MagnetError ? error : new MagnetError('not_running', messageOf(error));
    if (log) await appendMagnetLog({ at: started, query, count: 0, ms: Date.now() - started, error: mapped.message });
    return { hits: [], error: mapped.message };
  }
}

function rows(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value) ? value.filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object') : [];
}

function text(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function hit(url: string, title: string, snippet: string, pageText: string): SearchHit | null {
  if (!/^https?:\/\//i.test(url)) return null;
  return {
    url: url.slice(0, 2048),
    title: title.slice(0, 500),
    snippet: snippet.replace(/\s+/g, ' ').trim().slice(0, 600),
    pageText: pageText.slice(0, 4000),
  };
}

function messageOf(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  return 'The search provider could not be reached.';
}
