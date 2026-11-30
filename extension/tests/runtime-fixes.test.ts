import { describe, expect, it, vi } from 'vitest';

import { retrievalDependencies } from '../src/engine-bridge/retrieval';
import { normalizePriorities, orderedPriorities } from '../src/priorities/model';
import { requiredOriginsFor } from '../src/providers/permissions';
import { DEFAULT_SETTINGS } from '../src/providers/types';
import { applySourceRules, normalizeHost } from '../src/sources/model';

describe('provider host permissions', () => {
  it('computes origins for own-key and search providers including custom base URLs', () => {
    expect(requiredOriginsFor({
      route: 'own',
      own: { provider: 'anthropic', apiKey: 'sk-ant', model: 'claude-sonnet-4-5', baseUrl: '' },
      search: { provider: 'tavily', apiKey: 'tvly-1', backup: 'brave', backupApiKey: 'brv-1' },
    })).toEqual([
      'https://api.anthropic.com/*',
      'https://api.tavily.com/*',
      'https://api.search.brave.com/*',
    ]);

    expect(requiredOriginsFor({
      route: 'own',
      own: { provider: 'openai', apiKey: 'sk-1', model: 'm', baseUrl: 'https://proxy.example.com/v1' },
      search: { provider: 'kriko', apiKey: '', backup: 'kriko', backupApiKey: '' },
    })).toEqual(['https://proxy.example.com/*']);

    expect(requiredOriginsFor(DEFAULT_SETTINGS)).toEqual([]);
  });
});

describe('source rules and priorities', () => {
  it('filters blocked domains and boosts preferred domains', () => {
    const hits = [
      { url: 'https://spam.example.com/a', title: 'Spam' },
      { url: 'https://www.reddit.com/r/phones/1', title: 'Reddit' },
      { url: 'https://www.rtings.com/headphones/reviews/a', title: 'RTINGS' },
    ];
    const ranked = applySourceRules(hits, [
      { host: 'spam.example.com', policy: 'block', note: { en: '', tr: '' } },
      { host: 'rtings.com', policy: 'boost', note: { en: '', tr: '' } },
    ]);
    expect(ranked.map((hit) => hit.title)).toEqual(['RTINGS', 'Reddit']);
    expect(normalizeHost('https://www.ConsumerReports.org/cars?x=1')).toBe('consumerreports.org');
    expect(normalizeHost('not a domain')).toBe('');
  });

  it('orders priorities by importance level descending', () => {
    const list = normalizePriorities([{ key: 'price', level: 2 }, { key: 'safety', level: 0 }]);
    const ordered = orderedPriorities(list);
    expect(ordered[0].key).toBe('price');
    expect(ordered.at(-1)?.key).toBe('safety');
  });
});

describe('hosted retrieval route preservation', () => {
  it('reuses the incoming runTurn route url and key instead of minting a second turn id', async () => {
    const fetched: Array<{ url: string; auth: string }> = [];
    vi.stubGlobal('XMLHttpRequest', undefined);
    vi.stubGlobal('fetch', vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const headers = new Headers(init?.headers);
      fetched.push({ url, auth: headers.get('Authorization') ?? '' });
      return new Response(JSON.stringify({
        results: [
          { url: 'https://blocked.example/1', name: 'Blocked', content: 'skip' },
          { url: 'https://www.rtings.com/test', name: 'RTINGS', content: 'lab test' },
          { url: 'https://example.org/review', name: 'Normal', content: 'review' },
        ],
      }), { status: 200, headers: { 'content-type': 'application/json' } });
    }));

    try {
      const deps = retrievalDependencies(
        DEFAULT_SETTINGS,
        { token: 'session-tok', userId: 'u1', plan: 'free', quota: null, signedInWith: [], at: Date.now() },
        'research',
        [
          { host: 'blocked.example', policy: 'block', note: { en: '', tr: '' } },
          { host: 'rtings.com', policy: 'boost', note: { en: '', tr: '' } },
        ],
      );

      const incomingRoute = {
        url: 'https://api.kriko.cc/v1/search?turn=sharedturn123&route=research',
        key: 'session-tok',
        headers: { 'Accept-Language': 'en' },
      };
      const outcome = await deps.search('Anker A1257', 3, incomingRoute);
      expect(fetched).toHaveLength(1);
      expect(fetched[0].url).toBe('https://api.kriko.cc/v1/search?turn=sharedturn123&route=research');
      expect(outcome.hits.map((hit) => hit.title)).toEqual(['RTINGS', 'Normal']);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
