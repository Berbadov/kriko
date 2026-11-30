import { homedir, platform } from 'node:os';
import { join } from 'node:path';

import { NATIVE_HOST_NAME } from './protocol.mjs';

export function manifestFor(browser, { hostName = NATIVE_HOST_NAME, origin, path }) {
  const base = {
    name: hostName,
    description: 'Kriko agent host: runs an installed AI agent for the Kriko extension.',
    path,
    type: 'stdio',
  };
  if (browser === 'firefox') return { ...base, allowed_extensions: [origin] };
  return { ...base, allowed_origins: [origin] };
}

export function manifestDirs(os, browser, home = homedir()) {
  if (os === 'darwin') {
    if (browser === 'firefox') return [join(home, 'Library/Application Support/Mozilla/NativeMessagingHosts')];
    const app = browser === 'edge' ? 'Microsoft Edge' : browser === 'brave' ? 'BraveSoftware/Brave-Browser' : browser === 'chromium' ? 'Chromium' : 'Google/Chrome';
    return [join(home, 'Library/Application Support', app, 'NativeMessagingHosts')];
  }
  if (browser === 'firefox') return [join(home, '.mozilla/native-messaging-hosts')];
  const dir = browser === 'edge'
    ? join(home, '.config/microsoft-edge')
    : browser === 'brave'
      ? join(home, '.config/BraveSoftware/Brave-Browser')
      : browser === 'chromium'
        ? join(home, '.config/chromium')
        : join(home, '.config/google-chrome');
  return [join(dir, 'NativeMessagingHosts')];
}

export function installCommand({ here, port, os = platform() }) {
  const pair = `node "${join(here, 'cli.mjs')}" pair <your-extension-id>`;
  const serve = `node "${join(here, 'cli.mjs')}" serve   (http://127.0.0.1:${port})`;
  if (os === 'win32') {
    return [
      'PowerShell, in this folder:',
      `  ${pair}`,
      `  powershell -NoProfile -ExecutionPolicy Bypass -File "${join(here, 'install-windows.ps1')}" -ExtensionId <your-extension-id>`,
      `  ${serve}`,
      `  uninstall: powershell -NoProfile -ExecutionPolicy Bypass -File "${join(here, 'uninstall-windows.ps1')}"`,
    ].join('\n');
  }
  return [
    'bash, in this folder:',
    `  ${pair}`,
    `  bash install.sh --extension-id <your-extension-id>`,
    `  ${serve}`,
    '  uninstall: bash uninstall.sh',
  ].join('\n');
}

