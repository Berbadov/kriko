import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { normalizeSettings } from '../src/storage/settings';

describe('neutrality structure', () => {
  const root = join(process.cwd(), 'src');
  const files = (dir: string): string[] => readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : /\.(ts|tsx)$/.test(name) ? [path] : [];
  });

  it('keeps affiliate code out of the engine bridge and history', () => {
    for (const file of files(join(root, 'ads'))) {
      const source = readFileSync(file, 'utf8');
      expect(source).not.toMatch(/from ['"][^'"]*(engine-bridge|engine\/|threads|history|ChatView)/);
    }
  });

  it('keeps the turn bridge free of any affiliate import', () => {
    const turn = readFileSync(join(root, 'engine-bridge', 'turn.ts'), 'utf8');
    const chromeTurn = readFileSync(join(root, 'engine-bridge', 'chrome-turn.ts'), 'utf8');
    expect(turn).not.toMatch(/from ['"][^'"]*ads/);
    expect(chromeTurn).not.toMatch(/from ['"][^'"]*ads/);
  });

  it('does not let source ranking see affiliate data', () => {
    const deps = readFileSync(join(root, 'engine-bridge', 'deps.ts'), 'utf8');
    expect(deps).not.toMatch(/ads|affiliate/i);
  });

  it('keeps the affiliate rules out of the shared engine and the retrieval bridge', () => {
    const engine = join(process.cwd(), '..', 'src', 'engine');
    for (const file of [...files(engine), join(root, 'engine-bridge', 'retrieval.ts'), join(root, 'engine-bridge', 'deps.ts')]) {
      const source = readFileSync(file, 'utf8');
      expect(source, file).not.toMatch(/from ['"][^'"]*(affiliate|\/ads\b)/);
    }
  });
});

describe('settings normalization', () => {
  it('returns the safe defaults for junk', () => {
    const settings = normalizeSettings({ route: 'paid', currency: 'XXX', own: { apiKey: 42 } });
    expect(settings.route).toBe('kriko');
    expect(settings.currency).toBe('EUR');
    expect(settings.own.apiKey).toBe('');
    expect(settings.telemetry).toEqual({ usage: false, content: false });
    expect(settings.firstRun).toBe(true);
  });

  it('tolerates settings stored by an older version that had an ads key', () => {
    const settings = normalizeSettings({ ads: { enabled: true }, route: 'kriko' });
    expect(settings).not.toHaveProperty('ads');
    expect(settings.route).toBe('kriko');
  });

  it('keeps valid choices and strips content consent without usage consent', () => {
    const settings = normalizeSettings({
      firstRun: false,
      language: 'tr',
      currency: 'TRY',
      surface: 'sidepanel',
      route: 'own',
      own: { provider: 'anthropic', apiKey: 'sk-ant', model: '', baseUrl: '' },
      search: { provider: 'brave', apiKey: 'brave-key', backup: 'tavily', backupApiKey: 'tvly-key' },
      nudge: { global: false, anySite: true, sitesOff: ['WWW.Trendyol.com', ''] },
      telemetry: { usage: false, content: true },
    });
    expect(settings).toMatchObject({
      firstRun: false,
      language: 'tr',
      currency: 'TRY',
      surface: 'sidepanel',
      route: 'own',
      own: { provider: 'anthropic', apiKey: 'sk-ant', model: 'claude-sonnet-4-5' },
      search: { provider: 'brave', apiKey: 'brave-key', backup: 'tavily', backupApiKey: 'tvly-key' },
      nudge: { global: false, anySite: true, sitesOff: ['www.trendyol.com'] },
      telemetry: { usage: false, content: false },
    });
  });
});
