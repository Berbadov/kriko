import { afterEach, describe, expect, it, vi } from 'vitest';

import { retrievalDependencies } from '../src/engine-bridge/retrieval';
import { DEFAULT_SETTINGS } from '../src/providers/types';

const session = { token: 'tok', userId: 'u', plan: 'free', quota: null, signedInWith: [] as string[], at: Date.now() };

function hangingFetch() {
  return vi.fn((_url: string | URL | Request, init?: RequestInit) => new Promise<Response>((_resolve, reject) => {
    init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
  }));
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('page reading', () => {
  it('gives up on a silent page instead of hanging the check', async () => {
    vi.useFakeTimers();
    const fetch = hangingFetch();
    vi.stubGlobal('fetch', fetch);
    const deps = retrievalDependencies({ ...DEFAULT_SETTINGS, search: { ...DEFAULT_SETTINGS.search, provider: 'brave', apiKey: 'k' } }, session);
    const outcome = deps.fetch('https://shop.example/p/1', { url: '', key: '' });
    await vi.advanceTimersByTimeAsync(12_500);
    expect(await outcome).toMatchObject({ error: expect.any(String) });
    expect(fetch).toHaveBeenCalledOnce();
  });

  it('refuses to fetch loopback, private, credentialled and non-http addresses', async () => {
    const fetch = vi.fn(async () => new Response('<title>x</title>hello', { status: 200 }));
    vi.stubGlobal('fetch', fetch);
    const deps = retrievalDependencies({ ...DEFAULT_SETTINGS, search: { ...DEFAULT_SETTINGS.search, provider: 'brave', apiKey: 'k' } }, session);
    for (const url of [
      'http://127.0.0.1:8787/v1/ping',
      'http://localhost:8000/search',
      'http://169.254.169.254/latest/meta-data',
      'http://192.168.1.1/admin',
      'http://10.0.0.2/x',
      'http://172.16.0.1/x',
      'file:///etc/hosts',
      'ftp://shop.example/p',
      'https://user:pass@shop.example/p',
      'not a url',
    ]) {
      const outcome = await deps.fetch(url, { url: '', key: '' });
      expect(outcome.error).toContain('not a readable page address');
      expect(fetch).not.toHaveBeenCalled();
    }
    const good = await deps.fetch('https://shop.example/p/1', { url: '', key: '' });
    expect(good.error).toBe('');
    expect(fetch).toHaveBeenCalledOnce();
  });

  it('keeps working when the caller passes no signal at all', async () => {
    const fetch = vi.fn(async () => new Response('<title>t</title><p>4.990 TL</p>', { status: 200 }));
    vi.stubGlobal('fetch', fetch);
    const deps = retrievalDependencies({ ...DEFAULT_SETTINGS, search: { ...DEFAULT_SETTINGS.search, provider: 'brave', apiKey: 'k' } }, session);
    const outcome = await deps.fetch('https://shop.example/p/1', { url: '', key: '' });
    expect(outcome.error).toBe('');
    expect(outcome.pageText).toContain('4.990');
  });
});
