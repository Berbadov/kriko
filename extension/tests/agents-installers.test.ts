import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { GECKO_ID, HOST_FILES, manifestFor, planInstall, planUninstall, STORE_EXTENSION_IDS } from '../native-host/installers.mjs';

const STORE = STORE_EXTENSION_IDS[0];
const DEV = 'cnhgkcpppfgemmlbjldfnjmaniojengl';
const HOST = `${process.cwd().replace(/\\/g, '/')}/native-host/`;

describe('install plan', () => {
  it('always allows the store extension and never a wildcard', () => {
    const manifest = manifestFor('chrome', { origins: [STORE], path: '/host/run' });
    expect(manifest).toMatchObject({ name: 'cc.kriko.agents', type: 'stdio', path: '/host/run', allowed_origins: [`chrome-extension://${STORE}/`] });
    expect(manifest.allowed_extensions).toBeUndefined();
    expect(JSON.stringify(manifest)).not.toContain('*');
    expect(manifestFor('firefox', { origins: [STORE], path: '/h' })).toMatchObject({ allowed_extensions: [GECKO_ID] });
  });

  it('registers every Chromium browser and Firefox per user on Windows', () => {
    const plan = planInstall({ os: 'win32', home: 'C:\\Users\\me', node: 'C:\\node\\node.exe', extensionIds: [DEV] });
    expect(plan.origins).toEqual([STORE, DEV]);
    expect(plan.registry.map((entry) => entry.key)).toEqual([
      'HKCU\\Software\\Google\\Chrome\\NativeMessagingHosts\\cc.kriko.agents',
      'HKCU\\Software\\Microsoft\\Edge\\NativeMessagingHosts\\cc.kriko.agents',
      'HKCU\\Software\\BraveSoftware\\Brave-Browser\\NativeMessagingHosts\\cc.kriko.agents',
      'HKCU\\Software\\Chromium\\NativeMessagingHosts\\cc.kriko.agents',
      'HKCU\\Software\\Vivaldi\\NativeMessagingHosts\\cc.kriko.agents',
      'HKCU\\Software\\Mozilla\\NativeMessagingHosts\\cc.kriko.agents',
    ]);
    const run = plan.files.find((file) => file.path.endsWith('host-run.cmd'));
    expect(run?.text).toBe('@echo off\r\n"C:\\node\\node.exe" "%~dp0kriko-agent-host.mjs" %*\r\n');
    expect(plan.files.every((file) => file.path.startsWith(plan.dir))).toBe(true);
  });

  it('writes manifests into each browser folder on macOS and Linux', () => {
    const mac = planInstall({ os: 'darwin', home: '/Users/me', node: '/usr/local/bin/node' });
    expect(mac.registry).toEqual([]);
    expect(mac.files.map((file) => file.path.replace(/\\/g, '/'))).toContain('/Users/me/Library/Application Support/Google/Chrome/NativeMessagingHosts/cc.kriko.agents.json');
    expect(mac.files.map((file) => file.path.replace(/\\/g, '/'))).toContain('/Users/me/Library/Application Support/Mozilla/NativeMessagingHosts/cc.kriko.agents.json');
    const linux = planInstall({ os: 'linux', home: '/home/me', node: '/usr/bin/node' });
    expect(linux.files.map((file) => file.path.replace(/\\/g, '/'))).toContain('/home/me/.mozilla/native-messaging-hosts/cc.kriko.agents.json');
    expect(linux.files.find((file) => file.path.endsWith('host-run.sh'))).toMatchObject({ mode: 0o755 });
  });

  it('keeps ids allowed by an earlier install and drops junk', () => {
    const previous = { allowed_origins: [`chrome-extension://${DEV}/`, 'chrome-extension://*/', 'https://evil.example/'] };
    expect(planInstall({ os: 'linux', home: '/h', node: 'node', previous, extensionIds: ['bad'] }).origins).toEqual([STORE, DEV]);
  });

  it('removes what it installed', () => {
    expect(planUninstall({ os: 'win32', home: 'C:\\Users\\me' }).registry).toHaveLength(6);
    expect(planUninstall({ os: 'linux', home: '/home/me' }).files.length).toBeGreaterThan(5);
  });

  it('copies exactly the files the package ships', () => {
    const pkg = JSON.parse(readFileSync(`${HOST}package.json`, 'utf8')) as { files: string[]; bin: Record<string, string> };
    expect([...pkg.files, 'package.json'].sort()).toEqual([...HOST_FILES].sort());
    expect(pkg.bin['kriko-agent-host']).toBe('cli.mjs');
  });
});
