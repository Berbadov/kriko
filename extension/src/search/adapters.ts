import { browser } from 'wxt/browser';
import type { SearchHit, SearchOutcome } from '@engine/providers';
import { rankHits } from '@engine/sourceRank';

import { probe } from '../magnet/client';

const TIMEOUT_MS = 12_000;
const MAGNET_SEARCH_TIMEOUT_MS = 20_000;

async function post(
  url: string,
  headers: Record<string, string>,
  body: unknown,
  signal?: AbortSignal,
  timeoutMs = TIMEOUT_MS,
): Promise<Record<string, unknown>> {
  if (signal?.aborted) throw new Error('The search was cancelled.');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const onAbort = () => controller.abort();
  signal?.addEventListener('abort', onAbort, { once: true });
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    if (!response.ok) throw new Error(`The search provider answered ${response.status}.`);
    const parsed = await response.json();
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }
}

async function get(
  url: string,
  headers: Record<string, string>,
  signal?: AbortSignal,
  timeoutMs = TIMEOUT_MS,
): Promise<Record<string, unknown>> {
  if (signal?.aborted) throw new Error('The search was cancelled.');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const onAbort = () => controller.abort();
  signal?.addEventListener('abort', onAbort, { once: true });
  try {
    const response = await fetch(url, { headers, signal: controller.signal });
    if (!response.ok) throw new Error(`The search provider answered ${response.status}.`);
    const parsed = await response.json();
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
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

export async function tavilySearch(query: string, count: number, key: string, signal?: AbortSignal): Promise<SearchOutcome> {
  try {
    const data = await post('https://api.tavily.com/search', {}, {
      api_key: key,
      query,
      max_results: Math.max(1, Math.min(count, 8)),
      include_raw_content: true,
      search_depth: 'advanced',
    }, signal);
    const hits = rows(data.results)
      .map((row) => hit(text(row.url), text(row.title), text(row.content), text(row.raw_content) || text(row.content)))
      .filter((row): row is SearchHit => row !== null);
    return { hits: rankHits(query, hits), error: '' };
  } catch (error) {
    return { hits: [], error: messageOf(error) };
  }
}

export async function braveSearch(query: string, count: number, key: string, signal?: AbortSignal): Promise<SearchOutcome> {
  try {
    const url = `https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(query)}&count=${Math.max(1, Math.min(count, 20))}`;
    const data = await get(url, { 'X-Subscription-Token': key, Accept: 'application/json' }, signal);
    const hits = rows((data.web as Record<string, unknown> | undefined)?.results)
      .map((row) => hit(text(row.url), text(row.title), text(row.description), ''))
      .filter((row): row is SearchHit => row !== null);
    return { hits: rankHits(query, hits), error: '' };
  } catch (error) {
    return { hits: [], error: messageOf(error) };
  }
}

export async function linkupSearch(query: string, count: number, key: string, signal?: AbortSignal): Promise<SearchOutcome> {
  try {
    const data = await post('https://api.linkup.so/v1/search', { Authorization: `Bearer ${key}` }, {
      q: query,
      depth: 'fast',
      outputType: 'searchResults',
      maxResults: Math.max(1, Math.min(count, 8)),
    }, signal);
    const hits = rows(data.results)
      .map((row) => hit(text(row.url), text(row.name) || text(row.title), text(row.content), text(row.content)))
      .filter((row): row is SearchHit => row !== null);
    return { hits: rankHits(query, hits), error: '' };
  } catch (error) {
    return { hits: [], error: messageOf(error) };
  }
}

export async function exaSearch(query: string, count: number, key: string, signal?: AbortSignal): Promise<SearchOutcome> {
  try {
    const data = await post('https://api.exa.ai/search', { 'x-api-key': key }, {
      query,
      numResults: Math.max(1, Math.min(count, 10)),
      contents: { text: { maxCharacters: 4000 } },
    }, signal);
    const hits = rows(data.results)
      .map((row) => hit(text(row.url), text(row.title), text(row.text) || text(row.summary), text(row.text)))
      .filter((row): row is SearchHit => row !== null);
    return { hits: rankHits(query, hits), error: '' };
  } catch (error) {
    return { hits: [], error: messageOf(error) };
  }
}

export async function appendMagnetLog(entry: {
  at: number;
  query: string;
  count: number;
  ms: number;
  error?: string;
}): Promise<void> {
  try {
    const key = 'kriko.magnetLog.v1';
    const stored = (await browser?.storage?.local?.get?.(key)) as Record<string, unknown> | undefined;
    const prev = Array.isArray(stored?.[key]) ? stored[key] : [];
    const next = [entry, ...prev].slice(0, 100);
    await browser?.storage?.local?.set?.({ [key]: next });
  } catch {
    // Logging is best-effort and local-only.
  }
}

export async function magnetHealth(baseUrl: string): Promise<{ ok: boolean; detail: string }> {
  const status = await probe(baseUrl);
  return status.ok ? { ok: true, detail: status.detail } : { ok: false, detail: status.detail };
}

export async function magnetSearch(
  query: string,
  count: number,
  baseUrl = 'http://127.0.0.1:8000',
  optInLog = false,
  signal?: AbortSignal,
): Promise<SearchOutcome> {
  const root = baseUrl.trim().replace(/\/+$/, '') || 'http://127.0.0.1:8000';
  const started = Date.now();
  try {
    const data = await post(`${root}/search`, {
      'X-Kriko-Log': optInLog ? 'on' : 'off',
    }, {
      query,
      k: Math.max(1, Math.min(count, 8)),
      fetch: true,
      budget_ms: 14_000,
    }, signal, MAGNET_SEARCH_TIMEOUT_MS);
    const hits = rows(data.results)
      .map((row) => hit(
        text(row.url),
        text(row.title) || text(row.domain),
        text(row.snippet) || text(row.clean_markdown),
        text(row.clean_markdown) || text(row.snippet),
      ))
      .filter((row): row is SearchHit => row !== null);
    if (optInLog) await appendMagnetLog({ at: started, query, count: hits.length, ms: Date.now() - started });
    return { hits: rankHits(query, hits), error: '' };
  } catch (error) {
    if (optInLog) await appendMagnetLog({ at: started, query, count: 0, ms: Date.now() - started, error: messageOf(error) });
    return { hits: [], error: messageOf(error) };
  }
}

function messageOf(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  return 'The search provider could not be reached.';
}
