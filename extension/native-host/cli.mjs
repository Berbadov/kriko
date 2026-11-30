#!/usr/bin/env node
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';

const HOST_DIR = join(homedir(), '.kriko', 'agent-host');
const HOST_NAME = 'cc.kriko.agents';
const BROWSERS = ['Google\\Chrome', 'Microsoft\\Edge', 'BraveSoftware\\Brave-Browser', 'Chromium', 'Vivaldi'];
const args = process.argv.slice(2);
const command = args[0] ?? 'help';

const uninstallers = {
  'uninstall.cmd': [
    '@echo off',
    ...BROWSERS.map((browser) => `"%SystemRoot%\\System32\\reg.exe" delete "HKCU\\Software\\${browser}\\NativeMessagingHosts\\${HOST_NAME}" /f >nul 2>nul`),
    'rmdir /s /q "%USERPROFILE%\\.kriko\\agent-host" >nul 2>nul',
    'echo Kriko agent host removed.',
    'exit /b 0',
    '',
  ].join('\r\n'),
  'uninstall.sh': [
    '#!/bin/sh',
    'for dir in "$HOME/Library/Application Support/Google/Chrome" "$HOME/Library/Application Support/Microsoft Edge" "$HOME/Library/Application Support/BraveSoftware/Brave-Browser" "$HOME/Library/Application Support/Chromium" "$HOME/Library/Application Support/Vivaldi" "$HOME/Library/Application Support/Mozilla" "$HOME/.config/google-chrome" "$HOME/.config/microsoft-edge" "$HOME/.config/BraveSoftware/Brave-Browser" "$HOME/.config/chromium" "$HOME/.config/vivaldi" "$HOME/.mozilla"; do',
    `  rm -f "$dir/NativeMessagingHosts/${HOST_NAME}.json" "$dir/native-messaging-hosts/${HOST_NAME}.json"`,
    'done',
    'rm -rf "$HOME/.kriko/agent-host"',
    'echo "Kriko agent host removed."',
    '',
  ].join('\n'),
};

async function prepare() {
  await mkdir(HOST_DIR, { recursive: true });
  for (const [name, text] of Object.entries(uninstallers)) await writeFile(join(HOST_DIR, name), text);
  console.log(`Ready. Host installed in ${HOST_DIR}`);
}

async function ping() {
  const { handleMessage } = await import('./native.mjs');
  const running = new Map();
  const write = (value) => process.stdout.write(`${JSON.stringify(value)}\n`);
  await handleMessage(JSON.stringify({ type: 'ping' }), write, running);
  await handleMessage(JSON.stringify({ type: 'list' }), write, running);
}

async function status() {
  const { detect } = await import('./runner.mjs');
  const { agents } = await detect();
  for (const agent of agents) console.log(`${agent.found ? 'found  ' : 'missing'} ${agent.agent.padEnd(7)} ${agent.version}`);
}

async function pair(id) {
  if (!/^[a-p]{32}$/.test(id ?? '')) throw new Error('Pass the 32-letter extension id from the browser.');
  const file = join(homedir(), '.kriko', 'agents.config.json');
  let config = { origins: [] };
  try {
    config = JSON.parse(await readFile(file, 'utf8'));
  } catch {
    // First pairing writes a new file.
  }
  const origins = [...new Set([...(Array.isArray(config.origins) ? config.origins : []), `chrome-extension://${id}`])];
  await mkdir(dirname(file), { recursive: true, mode: 0o700 });
  await writeFile(file, `${JSON.stringify({ origins }, null, 2)}\n`, { mode: 0o600 });
  console.log(`Paired chrome-extension://${id} in ${file}`);
}

async function serve() {
  const { startServer } = await import('./server.mjs');
  const requested = Number(args[1]);
  const server = await startServer(Number.isInteger(requested) && requested > 0 ? { port: requested } : {});
  console.log(`Kriko optional bridge on http://127.0.0.1:${server.port}. Ctrl+C to stop.`);
  console.log('Pair it with: node cli.mjs pair <extension-id>');
}

async function native() {
  const { serveNativeMessaging } = await import('./native.mjs');
  serveNativeMessaging(process.stdin, process.stdout, { onIdle: () => process.exit(0) });
}

async function main() {
  if (command === 'prepare') return prepare();
  if (command === 'ping') return ping();
  if (command === 'status' || command === 'detect') return status();
  if (command === 'pair') return pair(args[1]);
  if (command === 'serve') return serve();
  if (command === 'native') return native();
  console.log('Usage: cli.mjs <prepare|ping|status|pair <extension-id>|serve [port]|native>');
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
