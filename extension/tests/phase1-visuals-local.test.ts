import { afterEach, describe, expect, it, vi } from 'vitest';

import { parseAnswerVisualSegments, repairVisualJson } from '../src/ui/Answer';
import { hasOwnKey, hasSearchKey, normalizeSettings } from '../src/storage/settings';
import { DEFAULT_MAGNET_URL } from '../src/providers/types';
import { magnetHealth, magnetSearch } from '../src/search/adapters';

describe('visual card parsing and citation repair', () => {
  it('repairs markdown-linkified cites arrays inside kriko fences', () => {
    const sample = [
      '```kriko',
      '{"type":"verdict","title":"Aula F75 (75%, Graywood switch)","level":"caution","score":72,"line":"Fiyatının üstünde his veren bir klavye, ama şans işi."}',
      '```',
      '```kriko',
      '{"type":"issues","items":[',
      '{"name":"Yazılımdan sonra klavye kilitlenmesi","severity":"high","frequency":"common","cost":"Firmware kurulumu","cites":[1]},',
      '{"name":"Kablosuzda gecikme ve uyku modu","severity":"low","frequency":"common","cost":"USB uzatma","cites":[\\[3\\]](https://teamplush.by/product/aula-f75/errors/)[4]},',
      '{"name":"Yazılımın cilasız olması","severity":"low","frequency":"common","cost":"—","cites":[5][\\[6\\]](https://me.ign.com/en/epomaker-x-aula-f75-wireless-mechanical-keyboard/216573/review/epomaker-x-aula-f75-wireless-mechanical-keyboard-review)}',
      ']}',
      '```',
    ].join('\n');

    const segments = parseAnswerVisualSegments(sample);
    expect(segments).toHaveLength(2);
    expect(segments[0]).toMatchObject({
      kind: 'visual',
      visual: { type: 'verdict', level: 'caution', score: 72 },
    });
    expect(segments[1]).toMatchObject({
      kind: 'visual',
      visual: { type: 'issues' },
    });

    if (segments[1]?.kind === 'visual' && segments[1].visual.type === 'issues') {
      expect(segments[1].visual.items[0].cites).toEqual([1]);
      expect(segments[1].visual.items[1].cites).toEqual([3, 4]);
      expect(segments[1].visual.items[2].cites).toEqual([5, 6]);
    }
  });

  it('ignores non-citation numbers inside URLs during repair', () => {
    const raw = '{"type":"issues","items":[{"name":"Test","severity":"low","cites":[\\[2\\]](https://example.com/v2/999/item)[7]}]}';
    const repaired = repairVisualJson(raw);
    expect(repaired).toContain('"cites":[2,7]');
  });
});

describe('local LLM, transparency and magnet settings', () => {
  it('normalizes panel transparency and local/magnet provider settings', () => {
    const next = normalizeSettings({
      transparency: 'glass',
      own: { provider: 'ollama', apiKey: '', model: 'llama3.1:8b', baseUrl: '' },
      search: { provider: 'magnet', apiKey: '', backup: 'kriko', backupApiKey: '', magnetUrl: 'http://127.0.0.1:8000/', magnetLog: true },
    });

    expect(next.transparency).toBe('glass');
    expect(hasOwnKey(next)).toBe(true);
    expect(hasSearchKey(next)).toBe(true);
    expect(next.search.magnetUrl).toBe('http://127.0.0.1:8000/');
    expect(next.search.magnetLog).toBe(true);
  });

  it('defaults transparency to subtle and magnet URL to local port 8000', () => {
    const next = normalizeSettings({});
    expect(next.transparency).toBe('subtle');
    expect(next.search.magnetUrl).toBe(DEFAULT_MAGNET_URL);
    expect(next.search.magnetLog).toBe(false);
  });
});

describe('kriko-magnet HTTP client', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('sends opt-in X-Kriko-Log header and parses Magnet results', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({
        results: [
          {
            url: 'https://example.com/aula-f75',
            domain: 'example.com',
            title: 'Aula F75 Long Term Review',
            snippet: 'Firmware lockup fix',
            clean_markdown: 'Full markdown body',
          },
        ],
      }), { status: 200, headers: { 'Content-Type': 'application/json' } }),
    );
    vi.stubGlobal('fetch', fetchMock);

    const outcome = await magnetSearch('aula f75 issues', 6, 'http://127.0.0.1:8000/', true);
    expect(outcome.error).toBe('');
    expect(outcome.hits).toEqual([
      {
        title: 'Aula F75 Long Term Review',
        url: 'https://example.com/aula-f75',
        snippet: 'Firmware lockup fix',
        pageText: 'Full markdown body',
      },
    ]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('http://127.0.0.1:8000/search');
    expect((init.headers as Record<string, string>)['X-Kriko-Log']).toBe('on');
  });

  it('checks Magnet health cleanly', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ ok: true, status: 'ready' }), { status: 200 }),
    ));
    const status = await magnetHealth('http://127.0.0.1:8000');
    expect(status.ok).toBe(true);
  });
});
