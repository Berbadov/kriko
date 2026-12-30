import { describe, expect, it, vi } from 'vitest';
import { browser } from 'wxt/browser';

import { affiliateRule } from '../../shared/affiliate';
import { marketFrom } from '../../src/engine/market';
import { fitResearchRequest } from '../../src/engine/requestBudget';
import { buildKeys } from '../src/engine-bridge/deps';
import { retrievalDependencies } from '../src/engine-bridge/retrieval';
import { quotaLabel, signInWithGoogle } from '../src/engine-bridge/session';
import { normalizePriorities, orderedPriorities } from '../src/priorities/model';
import { googleBody } from '../src/providers/google';
import { discoverLocalModels } from '../src/providers/local';
import { openAIComplete } from '../src/providers/openai';
import { originPatternOf, requiredOriginsFor } from '../src/providers/permissions';
import { DEFAULT_SETTINGS } from '../src/providers/types';
import { applySourceRules, normalizeHost } from '../src/sources/model';
import { normalizeSettings } from '../src/storage/settings';
import { consent, flush, record } from '../src/telemetry/share';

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

describe('K2 security, routing, and provider fixes', () => {
  it('omits ports in host permission patterns', () => {
    expect(originPatternOf('http://127.0.0.1:8000/search')).toBe('http://127.0.0.1/*');
    expect(originPatternOf('https://proxy.example.com:8443/v1')).toBe('https://proxy.example.com/*');
  });

  it('rejects credentials and invalid hostnames in affiliate templateHost', () => {
    expect(affiliateRule({ host: 'shop.example', template: 'https://user:pass@go.example/r?u={url}' })).toBeNull();
    expect(affiliateRule({ host: 'shop.example', template: 'https://127.0.0.1/r?u={url}' })).toBeNull();
    expect(affiliateRule({ host: 'shop.example', template: 'https://go.example/r?u={url}' })).not.toBeNull();
  });

  it('validates gateway protocol and allows loopback http only for dev', () => {
    expect(normalizeSettings({ gateway: 'http://evil.example' }).gateway).toBe(DEFAULT_SETTINGS.gateway);
    expect(normalizeSettings({ gateway: 'https://user:pass@api.kriko.cc' }).gateway).toBe(DEFAULT_SETTINGS.gateway);
    expect(normalizeSettings({ gateway: 'http://127.0.0.1:8787' }).gateway).toBe('http://127.0.0.1:8787');
    expect(normalizeSettings({ gateway: 'https://gateway.example.com' }).gateway).toBe('https://gateway.example.com');
  });

  it('keeps buildKeys mistral field empty when own provider is not mistral', () => {
    const settings = normalizeSettings({
      route: 'own',
      own: { provider: 'openai', apiKey: 'sk-openai-secret', model: 'gpt-4o-mini', baseUrl: '' },
    });
    expect(buildKeys(settings, null).mistral).toBe('');
    const mistral = normalizeSettings({
      route: 'own',
      own: { provider: 'mistral', apiKey: 'sk-mistral-secret', model: 'mistral-small-latest', baseUrl: '' },
    });
    expect(buildKeys(mistral, null).mistral).toBe('sk-mistral-secret');
  });

  it('accepts bare 2-letter locale codes in marketFrom', () => {
    expect(marketFrom('', 'tr').country).toBe('TR');
    expect(marketFrom('', 'en-GB').country).toBe('GB');
  });

  it('uses singular quota labels for 1 remaining check or question', () => {
    expect(quotaLabel({ questionsLeft: 1, questionsLimit: 5, spendUsd: 0, limitUsd: 1, resetsAt: '' }, 'en'))
      .toBe('About 1 question left today');
    expect(quotaLabel({ questionsLeft: 1, questionsLimit: 5, spendUsd: 0, limitUsd: 0, resetsAt: '', period: 'month' }, 'en'))
      .toBe('1 check left');
  });

  it('terminates requestBudget step 4 cleanly when tool_calls dominate token count', () => {
    const messages: Array<Record<string, unknown>> = [
      { role: 'system', content: 'sys' },
      { role: 'assistant', content: 'x', tool_calls: [{ id: '1', type: 'function', function: { name: 'f', arguments: 'a'.repeat(500) } }] },
      { role: 'user', content: 'q' },
    ];
    const outcome = fitResearchRequest(messages, 20);
    expect(outcome.before).toBeGreaterThan(20);
  });

  it('falls back to /api/tags when Ollama /v1/models returns an empty list', async () => {
    vi.stubGlobal('fetch', vi.fn(async (input: string | URL | Request) => {
      const url = String(input);
      if (url.endsWith('/v1/models')) return new Response(JSON.stringify({ data: [] }), { status: 200 });
      if (url.endsWith('/api/tags')) return new Response(JSON.stringify({ models: [{ name: 'qwen2.5:7b' }] }), { status: 200 });
      return new Response('', { status: 404 });
    }));
    try {
      const found = await discoverLocalModels('ollama', 'http://127.0.0.1:11434/v1');
      expect(found).toEqual({ ok: true, models: ['qwen2.5:7b'] });
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('merges consecutive parallel functionResponse tool messages into one user turn for Google', () => {
    const body = googleBody({
      apiKey: 'k',
      requireTools: false,
      timeoutMs: 5000,
      messages: [
        { role: 'user', content: 'compare A and B' },
        {
          role: 'assistant',
          content: '',
          tool_calls: [
            { id: 'c1', type: 'function', function: { name: 'search_web', arguments: '{"q":"A"}' } },
            { id: 'c2', type: 'function', function: { name: 'search_web', arguments: '{"q":"B"}' } },
          ],
        },
        { role: 'tool', tool_call_id: 'c1', content: '{"ok":true}' },
        { role: 'tool', tool_call_id: 'c2', content: '{"ok":false}' },
      ],
      tools: [],
    }, 'gemini-2.5-flash');
    const contents = body.contents as Array<{ role: string; parts: unknown[] }>;
    expect(contents).toHaveLength(3);
    expect(contents[2].role).toBe('user');
    expect(contents[2].parts).toHaveLength(2);
  });

  it('maps undefined OpenAI tool call arguments to empty string instead of quoted empty string', async () => {
    const complete = openAIComplete({
      chat: {
        completions: {
          create: async () => (async function* () {
            yield {
              choices: [{
                delta: {
                  tool_calls: [{ index: 0, id: 'call_1', function: { name: 'ping' } }],
                },
              }],
            };
          })(),
        },
      },
    }, 'gpt-4o-mini');
    const result = await complete({
      apiKey: 'k',
      requireTools: false,
      timeoutMs: 5000,
      messages: [{ role: 'user', content: 'hi' }],
      tools: [],
    });
    expect(result.toolCalls[0]?.arguments).toBe('');
  });

  it('supports backup=kriko, blocks IPv6/CGNAT and unsafe redirects, and avoids probing local Magnet twice', async () => {
    const called: string[] = [];
    vi.stubGlobal('XMLHttpRequest', undefined);
    vi.stubGlobal('fetch', vi.fn(async (input: string | URL | Request) => {
      const url = String(input);
      called.push(url);
      if (url.includes('api.tavily.com/search')) return new Response('err', { status: 500 });
      if (url.includes('api.kriko.cc/v1/search')) {
        return new Response(
          JSON.stringify({ results: [{ url: 'https://example.org/ok', title: 'Kriko Backup', content: 'ok' }] }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      if (url.includes('public.example/redirect')) {
        return new Response(null, { status: 302, headers: { location: 'http://100.64.0.1/secret' } });
      }
      if (url.includes('127.0.0.1:8000/health')) {
        return new Response(JSON.stringify({ ok: false }), { status: 503 });
      }
      return new Response('', { status: 404 });
    }));
    try {
      const settings = normalizeSettings({
        search: { provider: 'tavily', apiKey: 'tv-1', backup: 'kriko', backupApiKey: '' },
      });
      const session = { token: 'tok', userId: 'u1', plan: 'free', quota: null, signedInWith: [], at: Date.now() };
      const deps = retrievalDependencies(settings, session);
      const outcome = await deps.search('test', 3, undefined);
      expect(outcome.hits[0]?.title).toBe('Kriko Backup');

      const directDeps = retrievalDependencies(
        normalizeSettings({ search: { provider: 'brave', apiKey: 'bv-1' } }),
        null,
      );
      const ipv6 = await directDeps.fetch('http://[::ffff:127.0.0.1]/admin', undefined);
      expect(ipv6.error).toContain('not a readable');
      const cgnat = await directDeps.fetch('http://100.64.0.1/admin', undefined);
      expect(cgnat.error).toContain('not a readable');
      const redir = await directDeps.fetch('https://public.example/redirect', undefined);
      expect(redir.error).toContain('redirect');

      called.length = 0;
      const magnetSettings = normalizeSettings({ search: { provider: 'magnet', magnetUrl: 'http://127.0.0.1:8000' } });
      await retrievalDependencies(magnetSettings, null).search('kettle', 3, undefined);
      expect(called.filter((u) => u.includes('/health'))).toHaveLength(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('sends opt-out consent POST and drops non-transient 400 telemetry batches', async () => {
    const calls: Array<{ url: string; body: string }> = [];
    vi.stubGlobal('fetch', vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      calls.push({ url, body: String(init?.body ?? '') });
      if (url.endsWith('/v1/consent')) return new Response(JSON.stringify({ consent: { usage: false, content: false, version: '2026-11' } }), { status: 200 });
      return new Response(JSON.stringify({ error: { message: 'bad batch' } }), { status: 400 });
    }));
    try {
      const session = { token: 'tok', userId: 'u1', plan: 'free', quota: null, signedInWith: [], at: Date.now() };
      const ok = await consent(DEFAULT_SETTINGS, session, false, false);
      expect(ok).toBe(true);
      expect(calls[0]?.url).toContain('/v1/consent');

      const optedIn = normalizeSettings({ telemetry: { usage: true, content: false } });
      record({ type: 'app_open', at: new Date().toISOString() });
      await flush(optedIn, session, '1.0.0');
      const telemetryCallsAfterFirst = calls.filter((c) => c.url.endsWith('/v1/telemetry')).length;
      expect(telemetryCallsAfterFirst).toBe(1);
      await flush(optedIn, session, '1.0.0');
      expect(calls.filter((c) => c.url.endsWith('/v1/telemetry')).length).toBe(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('verifies OIDC state and JWT nonce in signInWithGoogle', async () => {
    const fake = browser as unknown as Record<string, any>;
    const prevIdentity = fake.identity;
    let capturedUrl = '';
    fake.identity = {
      getRedirectURL: () => 'https://ext.chromiumapp.org/',
      launchWebAuthFlow: async ({ url }: { url: string }) => {
        capturedUrl = url;
        const parsed = new URL(url);
        const state = parsed.searchParams.get('state') ?? '';
        const payload = btoa(JSON.stringify({ nonce: 'wrong-nonce' })).replace(/=+$/, '');
        return `https://ext.chromiumapp.org/#id_token=a.${payload}.c&state=${state}`;
      },
    };
    try {
      await expect(signInWithGoogle(DEFAULT_SETTINGS, 'client-123')).rejects.toThrow(/nonce/i);
      expect(new URL(capturedUrl).searchParams.get('state')).toBeTruthy();

      fake.identity.launchWebAuthFlow = async () => 'https://ext.chromiumapp.org/#id_token=a.b.c&state=tampered';
      await expect(signInWithGoogle(DEFAULT_SETTINGS, 'client-123')).rejects.toThrow(/state/i);
    } finally {
      fake.identity = prevIdentity;
    }
  });
});
