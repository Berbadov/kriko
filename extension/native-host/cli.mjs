#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { copyFile, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { homedir, platform } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { HOST_FILES, isExtensionId, planInstall, planUninstall } from './installers.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const REG = join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'reg.exe');
const args = process.argv.slice(2);
const command = args[0] ?? 'help';

function extensionIdsOf(rest) {
  const ids = [];
  for (let index = 0; index < rest.length; index += 1) {
    const value = rest[index].startsWith('--extension-id=') ? rest[index].slice(15) : rest[index] === '--extension-id' ? rest[++index] : null;
    if (value === null) continue;
    if (!isExtensionId(value)) throw new Error(`Not an extension id: ${String(value).slice(0, 40)}`);
    ids.push(value);
  }
  return ids;
}

function reg(argv) {
  const run = spawnSync(REG, argv, { encoding: 'utf8', windowsHide: true });
  return run.status === 0;
}

async function install() {
  const os = platform();
  const home = homedir();
  if (Number(process.versions.node.split('.')[0]) < 20) throw new Error('Kriko needs Node.js 20 or newer.');
  const dir = join(home, '.kriko', 'agent-host');
  let previous = null;
  try {
    previous = JSON.parse(await readFile(join(dir, 'cc.kriko.agents.json'), 'utf8'));
  } catch {
    // First install.
  }
  const plan = planInstall({ os, home, node: process.execPath, extensionIds: extensionIdsOf(args.slice(1)), previous });
  await mkdir(plan.dir, { recursive: true });
  if (resolve(HERE) !== resolve(plan.dir)) {
    for (const name of HOST_FILES) await copyFile(join(HERE, name), join(plan.dir, name));
  }
  for (const file of plan.files) {
    await mkdir(dirname(file.path), { recursive: true });
    await writeFile(file.path, file.text, file.mode ? { mode: file.mode } : undefined);
  }
  for (const entry of plan.registry) {
    if (!reg(['add', entry.key, '/ve', '/t', 'REG_SZ', '/d', entry.value, '/f'])) throw new Error(`Could not write ${entry.key}.`);
  }
  console.log(`Kriko agent host installed in ${plan.dir}`);
  console.log(`Allowed extensions: ${plan.origins.join(', ')}`);
  await status();
  console.log('Return to your browser; Kriko connects on its own.');
}

async function uninstall() {
  const os = platform();
  const plan = planUninstall({ os, home: homedir() });
  for (const key of plan.registry) reg(['delete', key, '/f']);
  for (const file of plan.files) await rm(file, { force: true });
  await rm(plan.dir, { recursive: true, force: true });
  console.log('Kriko agent host removed.');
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
  const isChrome = /^[a-p]{32}$/.test(id ?? '');
  const isFirefox = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id ?? '');
  if (!isChrome && !isFirefox) throw new Error('Pass the 32-letter Chrome extension id or Firefox UUID from the browser.');
  const origin = isFirefox ? `moz-extension://${id}` : `chrome-extension://${id}`;
  const file = join(homedir(), '.kriko', 'agents.config.json');
  let config = { origins: [] };
  try {
    config = JSON.parse(await readFile(file, 'utf8'));
  } catch {
    // First pairing writes a new file.
  }
  const origins = [...new Set([...(Array.isArray(config.origins) ? config.origins : []), origin])];
  await mkdir(dirname(file), { recursive: true, mode: 0o700 });
  await writeFile(file, `${JSON.stringify({ origins }, null, 2)}\n`, { mode: 0o600 });
  console.log(`Paired ${origin} in ${file}`);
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
  if (command === 'install') return install();
  if (command === 'uninstall') return uninstall();
  if (command === 'ping') return ping();
  if (command === 'status' || command === 'detect') return status();
  if (command === 'pair') return pair(args[1]);
  if (command === 'serve') return serve();
  if (command === 'native') return native();
  console.log('Usage: kriko-agent-host <install [--extension-id <id>]|uninstall|status|ping|pair <extension-id>|serve [port]|native>');
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
