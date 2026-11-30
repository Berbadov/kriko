import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { signInMagnetToken, signOutMagnet, loadMagnetAccount } from '../src/account/magnet';
import {
  forgetHealth,
  health,
  hostedEndpoint,
  MagnetError,
  onDeviceEndpoint,
  probe,
  searchMagnet,
} from '../src/magnet/client';
import { retrievalDependencies } from '../src/engine-bridge/retrieval';
import { flush, record } from '../src/telemetry/share';
import { turnTelemetryEvent } from '@engine/telemetry';
import { normalizeSettings } from '../src/storage/settings';

const TOKEN = 'tok-secret-1';
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const answered = (results: unknown[] = []) => json({ ok: true, results });

function routes(table: Record<string, () => Response | Promise<Response>>) {
  const calls: Array<{ url: string; init: RequestInit }> = [];
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = String(input);
    calls.push({ url, init });
    const key = Object.keys(table).find((fragment) => url.includes(fragment));
    if (!key) throw new TypeError('fetch failed');
    return table[key]();
  });
  vi.stubGlobal('fetch', fetchMock);
  return calls;
}

const headersAt = (calls: Array<{ url: string; init: RequestInit }>, fragment: string) =>
  calls.filter((call) => call.url.includes(fragment)).map((call) => (call.init.headers ?? {}) as Record<string, string>);

beforeEach(() => {
  forgetHealth();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('magnet endpoints', () => {
  it('accepts only loopback for the on-device address', () => {
    expect(onDeviceEndpoint('http://127.0.0.1:8000')).toBe('http://127.0.0.1:8000');
    expect(onDeviceEndpoint('http://localhost:8000/')).toBe('http://localhost:8000');
    expect(onDeviceEndpoint('http://[::1]:8000')).toBe('http://[::1]:8000');
    expect(onDeviceEndpoint('http://192.168.1.20:8000')).toBeNull();
    expect(onDeviceEndpoint('https://magnet.example.com')).toBeNull();
  });

  it('requires https for a hosted address, https or loopback passes', () => {
    expect(hostedEndpoint('https://magnet.example.com/search/')).toBe('https://magnet.example.com/search');
    expect(hostedEndpoint('http://127.0.0.1:8000')).toBe('http://127.0.0.1:8000');
    expect(hostedEndpoint('http://magnet.example.com')).toBeNull();
    expect(hostedEndpoint('ftp://magnet.example.com')).toBeNull();
    expect(hostedEndpoint('not a url')).toBeNull();
  });
});

describe('magnet endpoint selection', () => {
  it('queries the on-device instance first and never asks the hosted one', async () => {
    const calls = routes({
      '127.0.0.1:8000/health': () => json({ ok: true, index: { pages: 12 } }),
      '127.0.0.1:8000/search': () => answered([{ url: 'https://example.com/aula', title: 'Aula F75 review', snippet: 'a', clean_markdown: 'body' }]),
      'magnet.example.com': () => answered([{ url: 'https://hosted.example/aula', title: 'Aula F75 hosted' }]),
    });
    const outcome = await searchMagnet({
      query: 'aula f75',
      count: 3,
      onDeviceUrl: 'http://127.0.0.1:8000',
      hostedUrl: 'https://magnet.example.com',
      token: TOKEN,
    });
    expect(outcome?.hits.map((hit) => hit.url)).toEqual(['https://example.com/aula']);
    expect(calls.some((call) => call.url.includes('magnet.example.com'))).toBe(false);
    expect(outcome?.hits[0].pageText).toBe('body');
  });

  it('falls through to the hosted address with the bearer only there', async () => {
    const calls = routes({
      '127.0.0.1:8000/health': () => { throw new TypeError('fetch failed'); },
      'magnet.example.com/health': () => json({ ok: true }),
      'magnet.example.com/search': () => answered([{ url: 'https://hosted.example/aula', title: 'Aula F75', snippet: 'b' }]),
    });
    const outcome = await searchMagnet({
      query: 'aula f75',
      count: 3,
      onDeviceUrl: 'http://127.0.0.1:8000',
      hostedUrl: 'https://magnet.example.com',
      token: TOKEN,
    });
    expect(outcome?.hits.map((hit) => hit.url)).toEqual(['https://hosted.example/aula']);
    expect(headersAt(calls, '127.0.0.1:8000').every((headers) => headers.Authorization === undefined)).toBe(true);
    expect(headersAt(calls, 'magnet.example.com').every((headers) => headers.Authorization === `Bearer ${TOKEN}`)).toBe(true);
  });

  it('reports both endpoints when neither answers, so the fallback provider can run', async () => {
    routes({});
    const outcome = await searchMagnet({
      query: 'q',
      count: 3,
      onDeviceUrl: 'http://127.0.0.1:8000',
      hostedUrl: 'https://magnet.example.com',
      token: TOKEN,
    });
    expect(outcome?.hits).toEqual([]);
    expect(outcome?.error).toMatch(/fetch failed.*fetch failed/);
  });

  it('always tries the on-device instance before any hosted one', async () => {
    const calls = routes({
      'magnet.kriko.cc/health': () => json({ ok: true }),
      'magnet.kriko.cc/search': () => answered([{ url: 'https://example.com/aula', title: 'Aula F75 hosted' }]),
      '127.0.0.1:8000/health': () => json({ ok: true }),
      '127.0.0.1:8000/search': () => answered([{ url: 'https://example.com/aula', title: 'Aula F75 local' }]),
    });
    const outcome = await searchMagnet({ query: 'aula f75', count: 3, onDeviceUrl: 'http://127.0.0.1:8000', hostedUrl: 'https://magnet.kriko.cc', token: TOKEN });
    expect(outcome?.hits[0].title).toBe('Aula F75 local');
    expect(calls.some((call) => call.url.includes('magnet.kriko.cc'))).toBe(false);
  });

  it('maps an unauthorized hosted answer to a typed error', async () => {
    routes({
      'magnet.example.com/health': () => json({ ok: true }),
      'magnet.example.com/search': () => json({ error: 'token' }, 401),
    });
    const outcome = await searchMagnet({ query: 'q', count: 3, hostedUrl: 'https://magnet.example.com', token: 'bad' });
    expect(outcome?.hits).toEqual([]);
    expect(outcome?.error).toMatch(/rejected the token/i);
  });

  it('keeps the existing backup search working when magnet is the primary', async () => {
    const calls = routes({
      'api.tavily.com': () => json({ results: [{ url: 'https://example.com/backup', title: 'Backup', content: 'fallback text' }] }),
    });
    const settings = normalizeSettings({
      search: { provider: 'magnet', apiKey: '', backup: 'tavily', backupApiKey: 'tvly', magnetUrl: 'http://127.0.0.1:8000' },
    });
    const deps = retrievalDependencies(settings, null);
    const outcome = await deps.search('aula f75', 3, { url: '', key: '' });
    expect(outcome.hits.map((hit) => hit.url)).toEqual(['https://example.com/backup']);
    expect(calls.some((call) => call.url.includes('127.0.0.1:8000'))).toBe(true);
    expect(calls.some((call) => call.url.includes('tavily'))).toBe(true);
  });
});

describe('magnet health probe', () => {
  it('caches the result briefly instead of probing every call', async () => {
    const calls = routes({ '127.0.0.1:8000/health': () => json({ ok: true, index: { pages: 5 } }) });
    expect((await health('http://127.0.0.1:8000')).detail).toBe('5 pages indexed');
    expect((await health('http://127.0.0.1:8000')).ok).toBe(true);
    expect(calls).toHaveLength(1);
    expect((await health('http://127.0.0.1:8000', '', 0)).ok).toBe(true);
    expect(calls).toHaveLength(2);
  });

  it('maps unreachable, disallowed and bad-address health answers', async () => {
    routes({ 'magnet.example.com/health': () => json({}, 401) });
    expect(await probe('https://magnet.example.com', 'x')).toMatchObject({ ok: false, error: 'unauthorized' });
    expect(await probe('http://192.168.1.2:8000')).toMatchObject({ ok: false, error: 'bad_endpoint' });
    expect(await probe('http://magnet.example.com')).toMatchObject({ ok: false, error: 'bad_endpoint' });
    expect(await probe('http://127.0.0.1:8000')).toMatchObject({ ok: false, error: 'not_running' });
    expect(await probe('nonsense')).toMatchObject({ ok: false, error: 'bad_endpoint' });
  });
});

describe('magnet errors', () => {
  it('reports a non-JSON search answer as a bad response, not a crash', async () => {
    routes({
      '127.0.0.1:8000/health': () => json({ ok: true }),
      '127.0.0.1:8000/search': () => new Response('<html>', { status: 200 }),
    });
    const outcome = await searchMagnet({ query: 'q', count: 3, onDeviceUrl: 'http://127.0.0.1:8000' });
    expect(outcome).toEqual({ hits: [], error: 'Magnet answered with something other than JSON.' });
  });

  it('treats an aborted request as a timeout', async () => {
    const abort = new DOMException('Aborted', 'AbortError');
    vi.stubGlobal('fetch', vi.fn(async (_url: string, init: RequestInit) => {
      const signal = init.signal as AbortSignal;
      return new Promise((_resolve, reject) => signal.addEventListener('abort', () => reject(abort)));
    }));
    expect(await probe('http://127.0.0.1:8000')).toMatchObject({ ok: false, error: 'timeout' });
    expect(await searchMagnet({ query: 'q', count: 3, onDeviceUrl: 'http://127.0.0.1:8000' })).toEqual({ hits: [], error: 'Magnet did not answer in time.' });
    expect(new MagnetError('timeout', 'x').code).toBe('timeout');
  });
});

describe('optional token account', () => {
  it('signs in, refuses plain http for a hosted address and clears the token on sign-out', async () => {
    await expect(signInMagnetToken(TOKEN, 'http://magnet.example.com')).rejects.toThrow(/https/);
    const account = await signInMagnetToken(` ${TOKEN} `, 'https://magnet.example.com');
    expect(account.token).toBe(TOKEN);
    expect((await loadMagnetAccount())?.token).toBe(TOKEN);
    await signOutMagnet();
    expect(await loadMagnetAccount()).toBeNull();
    expect(JSON.stringify(await browser.storage.local.get(null))).not.toContain(TOKEN);
  });

  it('never writes the token into a turn log or a telemetry payload', async () => {
    await signInMagnetToken(TOKEN, 'https://magnet.example.com');
    const settings = normalizeSettings({ search: { provider: 'magnet', magnetLog: true } });
    routes({
      '127.0.0.1:8000/health': () => json({ ok: false }, 503),
      'magnet.example.com/health': () => json({ ok: true }),
      'magnet.example.com/search': () => json({ error: 'boom' }, 500),
    });
    await retrievalDependencies(settings, null, 'research', [], { token: TOKEN, hostedUrl: 'https://magnet.example.com', at: Date.now() })
      .search('q', 3, { url: '', key: '' });
    const log = (await browser.storage.local.get('kriko.magnetLog.v1'))['kriko.magnetLog.v1'];
    expect(log).toHaveLength(1);
    expect(JSON.stringify(log)).not.toContain(TOKEN);
    const account = (await browser.storage.local.get('kriko.magnet.account.v1'))['kriko.magnet.account.v1'];
    expect(account).toMatchObject({ token: TOKEN });

    const event = turnTelemetryEvent({
      question: 'q',
      answer: '',
      error: 'Magnet rejected the token.',
      errorCode: 'unauthorized',
      stopped: false,
      route: 'research',
      escalated: false,
      fromScreenshot: false,
      searches: 1,
      fetches: 0,
      sources: 0,
      latencyMs: 10,
      firstTokenMs: null,
    });
    record(event);
    const telemetry = routes({ 'api.kriko.cc/v1/telemetry': () => new Response('', { status: 204 }) });
    await flush({ ...settings, gateway: 'https://api.kriko.cc', telemetry: { usage: true, content: false } }, { token: 'session-token', userId: 'u', plan: 'free', quota: null, signedInWith: [], at: 0 }, '0.0.0');
    for (const call of telemetry) {
      expect(call.url).toContain('api.kriko.cc');
      expect(JSON.stringify(call.init)).not.toContain(TOKEN);
    }
  });
});
