import { describe, expect, it } from 'vitest';

import { buildInstaller, HOST_SOURCE_NAMES, type HostSource } from '../src/agents/installer';
import { payloadOf } from './installer-payload';

const SOURCES: HostSource[] = [{ name: 'example.mjs', text: 'export const hello = 1;\n' }];
const ID = 'a'.repeat(32);

function decode(script: string) {
  return JSON.parse(Buffer.from(payloadOf(script).replace(/\s/g, ''), 'base64').toString('utf8')) as { sources: HostSource[]; platform: string };
}

describe('installer source injection', () => {
  it('embeds exactly the sources it is given', () => {
    for (const platform of ['windows', 'mac', 'linux'] as const) {
      const payload = decode(buildInstaller({ extensionId: ID, geckoId: 'kriko@kriko.cc', platform, update: false, sources: SOURCES }));
      expect(payload.sources.slice(0, SOURCES.length)).toEqual(SOURCES);
      expect(payload.sources.length).toBe(SOURCES.length + (platform === 'windows' ? 1 : 0));
      expect(payload.platform).toBeUndefined();
    }
  });

  it('knows which host files exist on disk', () => {
    expect(HOST_SOURCE_NAMES).toContain('kriko-agent-host.mjs');
    expect(HOST_SOURCE_NAMES).toContain('native.mjs');
  });
});
