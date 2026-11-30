import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Plugin } from 'vite';

import { AGENT_FORMAT_SOURCES, AGENT_HOST_SOURCES } from './sources';

const HOST_DIR = fileURLToPath(new URL('../../native-host/', import.meta.url));
const AGENT_DIR = fileURLToPath(new URL('.', import.meta.url));

const FILES: Record<string, string> = {
  ...Object.fromEntries([...AGENT_HOST_SOURCES].map((name) => [`${HOST_DIR}${name}`, name])),
  ...Object.fromEntries([...AGENT_FORMAT_SOURCES].map((name) => [`${AGENT_DIR}${name}`, name])),
};

const PREFIX = '\0kriko-raw:';

export function rawAgentHostSources(): Plugin {
  return {
    name: 'kriko-raw-agent-host',
    enforce: 'pre',
    resolveId(source) {
      if (!source.endsWith('?raw')) return null;
      const file = source.slice(0, -4);
      const fromHost = /(?:\.\.\/native-host|^\.\/)([^/]+)$/.exec(file) && source.includes('/native-host/')
        ? `${HOST_DIR}${file.replace(/^.*\//, '')}`
        : `${AGENT_DIR}${file.replace(/^.*\//, '')}`;
      return FILES[fromHost] ? `${PREFIX}${fromHost}` : null;
    },
    load(id) {
      if (!id.startsWith(PREFIX)) return null;
      return `export default ${JSON.stringify(readFileSync(id.slice(PREFIX.length), 'utf8'))};`;
    },
  };
}
