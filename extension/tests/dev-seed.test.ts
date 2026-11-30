import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';

import { openAIRequestBody } from '../src/providers/openai';
import { OWN_PROVIDER_BASE_URL, OWN_PROVIDER_MODELS, OWN_PROVIDER_DEFAULT_MODEL } from '../src/providers/types';
import { normalizeSettings } from '../src/storage/settings';
import { searchWithFallback } from '../src/engine-bridge/retrieval';
import { assertStoreBuildAllowed } from '../src/dev/guard';

describe('NVIDIA preset', () => {
  it('is an OpenAI-compatible provider with the Bolt model by default', () => {
    const settings = normalizeSettings({ own: { provider: 'nvidia', apiKey: 'nv-test' } });
    expect(settings.own.provider).toBe('nvidia');
    expect(settings.own.model).toBe('nvidia/nemotron-3.5-bolt-e4b');
    expect(OWN_PROVIDER_DEFAULT_MODEL.nvidia).toBe('nvidia/nemotron-3.5-bolt-e4b');
    expect(OWN_PROVIDER_BASE_URL.nvidia).toBe('https://integrate.api.nvidia.com/v1');
    expect(OWN_PROVIDER_MODELS.nvidia?.map((model) => model.id)).toEqual([
      'nvidia/nemotron-3.5-bolt-e4b',
      'nvidia/nemotron-3.5-lightning-30b-a3b',
    ]);
  });

  it('sends the NVIDIA model through the shared OpenAI-shaped body', () => {
    const body = openAIRequestBody({
      apiKey: 'k',
      messages: [{ role: 'user', content: 'hi' }],
      tools: [],
      requireTools: false,
      timeoutMs: 1000,
    }, 'nvidia/nemotron-3.5-lightning-30b-a3b');
    expect(body).toMatchObject({ model: 'nvidia/nemotron-3.5-lightning-30b-a3b', stream: true });
  });

  it('requires the first tool call from Nemotron Bolt', () => {
    const body = openAIRequestBody({
      apiKey: 'k',
      messages: [{ role: 'user', content: 'hi' }],
      tools: [{ type: 'function', function: { name: 'search' } }],
      requireTools: false,
      timeoutMs: 1000,
    }, 'nvidia/nemotron-3.5-bolt-e4b');
    expect(body.tool_choice).toBe('required');
  });
});

describe('search fallback', () => {
  const hit = { url: 'https://example.com', title: 'Example', snippet: 'x', pageText: 'x' };

  it('keeps a successful primary result and never calls the backup', async () => {
    const backup = vi.fn();
    const result = await searchWithFallback(async () => ({ hits: [hit], error: '' }), backup);
    expect(result.hits).toEqual([hit]);
    expect(backup).not.toHaveBeenCalled();
  });

  it('tries the backup once when the primary errors, including a 429', async () => {
    const backup = vi.fn().mockResolvedValue({ hits: [hit], error: '' });
    const result = await searchWithFallback(async () => ({ hits: [], error: 'The search provider answered 429.' }), backup);
    expect(result.hits).toEqual([hit]);
    expect(backup).toHaveBeenCalledTimes(1);
  });

  it('tries the backup when the primary returns no results', async () => {
    const backup = vi.fn().mockResolvedValue({ hits: [hit], error: '' });
    const result = await searchWithFallback(async () => ({ hits: [], error: '' }), backup);
    expect(result.hits).toEqual([hit]);
    expect(backup).toHaveBeenCalledTimes(1);
  });
});

describe('seed guard', () => {
  const start = () => {
    const dir = mkdtempSync(join(tmpdir(), 'kriko-seed-'));
    mkdirSync(join(dir, '.output', 'chrome-mv3-dev-seed'), { recursive: true });
    return dir;
  };

  it('refuses a store build or zip while a seeded output exists', () => {
    const dir = start();
    writeFileSync(join(dir, '.output', 'chrome-mv3-dev-seed', '.kriko-dev-seed'), '');
    expect(() => assertStoreBuildAllowed('zip', 'production', true)).toThrow(/seed is present/i);
    expect(() => assertStoreBuildAllowed('build', 'production', true)).toThrow(/seed is present/i);
    expect(() => assertStoreBuildAllowed('build', 'dev-seed', true)).not.toThrow();
    rmSync(dir, { recursive: true, force: true });
  });

  it('normal builds carry no seed module', () => {
    for (const target of ['chrome-mv3', 'edge-mv3', 'firefox-mv3']) {
      const dir = join(process.cwd(), '.output', target);
      if (!existsSync(dir)) continue;
      const manifest = readFileSync(join(dir, 'manifest.json'), 'utf8');
      expect(manifest).not.toContain('__krikoDevSeed');
      for (const file of ['background.js']) {
        if (existsSync(join(dir, file))) expect(readFileSync(join(dir, file), 'utf8')).not.toContain('__krikoDevSeed');
      }
    }
  });

  it('the store version is 0.7.0', () => {
    const pkg = JSON.parse(readFileSync(join(process.cwd(), 'package.json'), 'utf8')) as { version: string };
    expect(pkg.version).toBe('0.7.0');
  });
});
