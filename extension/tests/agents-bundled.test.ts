import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { bundledSources } from '../src/agents/bundled';
import { AGENT_HOST_SOURCES } from '../src/agents/sources';

const HOST_DIR = `${process.cwd().replace(/\\/g, '/')}/native-host/`;

describe('host files embedded in the extension', () => {
  it('embeds every runtime file verbatim, with no collisions', () => {
    const sources = bundledSources().filter((source) => (AGENT_HOST_SOURCES as readonly string[]).includes(source.name));
    expect(sources.map((source) => source.name)).toEqual([...AGENT_HOST_SOURCES]);
    for (const source of sources) {
      expect(source.text, source.name).toBe(readFileSync(`${HOST_DIR}${source.name}`, 'utf8'));
    }
  });

  it('ships the current cli with prepare, and the format helpers', () => {
    const cli = bundledSources().find((source) => source.name === 'cli.mjs');
    expect(cli?.text).toContain('async function prepare()');
    expect(bundledSources().some((source) => source.name === 'install-format.ts')).toBe(true);
  });
});
