import { join } from 'node:path';

import { NATIVE_HOST_NAME } from './protocol.mjs';

export const STORE_EXTENSION_IDS = ['bdifnaggafjokndlpjgmlfappcoehdjb'];
export const GECKO_ID = 'kriko@kriko.cc';
export const HOST_FILES = ['package.json', 'cli.mjs', 'installers.mjs', 'kriko-agent-host.mjs', 'native.mjs', 'protocol.mjs', 'runner.mjs', 'server.mjs'];

const DESCRIPTION = 'Kriko agent host: runs an installed AI agent for the Kriko extension.';
const WINDOWS_CHROMIUM = ['Google\\Chrome', 'Microsoft\\Edge', 'BraveSoftware\\Brave-Browser', 'Chromium', 'Vivaldi'];
const MAC_CHROMIUM = ['Google/Chrome', 'Microsoft Edge', 'BraveSoftware/Brave-Browser', 'Chromium', 'Vivaldi'];
const LINUX_CHROMIUM = ['google-chrome', 'microsoft-edge', 'BraveSoftware/Brave-Browser', 'chromium', 'vivaldi'];

export function isExtensionId(id) {
  return /^[a-p]{32}$/.test(id ?? '');
}

export function hostDir(home) {
  return join(home, '.kriko', 'agent-host');
}

export function manifestFor(browser, { origins, path }) {
  const base = { name: NATIVE_HOST_NAME, description: DESCRIPTION, path, type: 'stdio' };
  if (browser === 'firefox') return { ...base, allowed_extensions: [GECKO_ID] };
  return { ...base, allowed_origins: origins.map((id) => `chrome-extension://${id}/`) };
}

export function originsFrom(previous) {
  const listed = Array.isArray(previous?.allowed_origins) ? previous.allowed_origins : [];
  return listed.map((origin) => /^chrome-extension:\/\/([a-p]{32})\/?$/.exec(String(origin))?.[1]).filter(Boolean);
}

function shQuote(value) {
  return `'${String(value).replace(/'/g, "'\\''")}'`;
}

function launcher(os, dir, node) {
  if (os === 'win32') {
    if (/[%"\r\n]/.test(node)) throw new Error('Node executable path contains characters unsafe for a Windows launcher.');
    return { name: 'host-run.cmd', text: `@echo off\r\n"${node}" "%~dp0kriko-agent-host.mjs" %*\r\n` };
  }
  return { name: 'host-run.sh', text: `#!/bin/sh\nexec ${shQuote(node)} ${shQuote(join(dir, 'kriko-agent-host.mjs'))} "$@"\n` };
}

function manifestPaths(os, home) {
  if (os === 'darwin') {
    const support = join(home, 'Library', 'Application Support');
    return {
      chromium: MAC_CHROMIUM.map((app) => join(support, app, 'NativeMessagingHosts', `${NATIVE_HOST_NAME}.json`)),
      firefox: [join(support, 'Mozilla', 'NativeMessagingHosts', `${NATIVE_HOST_NAME}.json`)],
    };
  }
  return {
    chromium: LINUX_CHROMIUM.map((app) => join(home, '.config', app, 'NativeMessagingHosts', `${NATIVE_HOST_NAME}.json`)),
    firefox: [join(home, '.mozilla', 'native-messaging-hosts', `${NATIVE_HOST_NAME}.json`)],
  };
}

export function planInstall({ os, home, node, extensionIds = [], previous = null }) {
  const dir = hostDir(home);
  const origins = [...new Set([...STORE_EXTENSION_IDS, ...originsFrom(previous), ...extensionIds.filter(isExtensionId)])];
  const run = launcher(os, dir, node);
  const runPath = join(dir, run.name);
  const chromium = `${JSON.stringify(manifestFor('chrome', { origins, path: runPath }), null, 2)}\n`;
  const firefox = `${JSON.stringify(manifestFor('firefox', { origins, path: runPath }), null, 2)}\n`;
  const chromiumPath = join(dir, `${NATIVE_HOST_NAME}.json`);
  const firefoxPath = join(dir, `${NATIVE_HOST_NAME}.firefox.json`);
  const files = [{ path: runPath, text: run.text, mode: 0o755 }, { path: chromiumPath, text: chromium }, { path: firefoxPath, text: firefox }];
  const registry = [];
  if (os === 'win32') {
    for (const browser of WINDOWS_CHROMIUM) registry.push({ key: `HKCU\\Software\\${browser}\\NativeMessagingHosts\\${NATIVE_HOST_NAME}`, value: chromiumPath });
    registry.push({ key: `HKCU\\Software\\Mozilla\\NativeMessagingHosts\\${NATIVE_HOST_NAME}`, value: firefoxPath });
  } else {
    const paths = manifestPaths(os, home);
    for (const path of paths.chromium) files.push({ path, text: chromium });
    for (const path of paths.firefox) files.push({ path, text: firefox });
  }
  return { dir, origins, files, registry };
}

export function planUninstall({ os, home }) {
  const dir = hostDir(home);
  if (os === 'win32') {
    return {
      dir,
      files: [],
      registry: [...WINDOWS_CHROMIUM, 'Mozilla'].map((browser) => `HKCU\\Software\\${browser}\\NativeMessagingHosts\\${NATIVE_HOST_NAME}`),
    };
  }
  const paths = manifestPaths(os, home);
  return { dir, files: [...paths.chromium, ...paths.firefox], registry: [] };
}
