import cliSource from '../../native-host/cli.mjs?raw';
import installersSource from '../../native-host/installers.mjs?raw';
import krikoAgentHostSource from '../../native-host/kriko-agent-host.mjs?raw';
import nativeSource from '../../native-host/native.mjs?raw';
import protocolSource from '../../native-host/protocol.mjs?raw';
import runnerSource from '../../native-host/runner.mjs?raw';
import serverSource from '../../native-host/server.mjs?raw';
import installFormatSource from './install-format.ts?raw';

import { buildInstaller, type HostSource, type InstallPlatform } from './installer';
import { AGENT_FORMAT_SOURCES, AGENT_HOST_SOURCES } from './sources';

const texts: Record<string, string> = {
  'protocol.mjs': protocolSource,
  'runner.mjs': runnerSource,
  'native.mjs': nativeSource,
  'kriko-agent-host.mjs': krikoAgentHostSource,
  'server.mjs': serverSource,
  'installers.mjs': installersSource,
  'cli.mjs': cliSource,
  'install-format.ts': installFormatSource,
};

export function bundledSources(): HostSource[] {
  const runtime = AGENT_HOST_SOURCES.map((name) => ({ name, text: texts[name] }));
  const extra = AGENT_FORMAT_SOURCES.map((name) => ({ name, text: texts[name] }));
  return [...runtime, ...extra];
}

export function bundledInstaller(options: { extensionId: string; geckoId: string; platform: InstallPlatform; update: boolean }): string {
  return buildInstaller({ ...options, sources: bundledSources() });
}
