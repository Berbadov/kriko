import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { HOST_PACKAGE_URL, HOST_VERSION, installCommand, STORE_EXTENSION_ID, UNINSTALL_COMMAND } from '../src/agents/install';
import { explain } from '../native-host/runner.mjs';
import { STORE_EXTENSION_IDS } from '../native-host/installers.mjs';

describe('agent host setup command', () => {
  it('points at the released package of the version in the repo', () => {
    const pkg = JSON.parse(readFileSync('native-host/package.json', 'utf8')) as { name: string; version: string };
    expect(HOST_VERSION).toBe(pkg.version);
    expect(HOST_PACKAGE_URL).toBe(`https://github.com/Berbadov/kriko/releases/download/agent-host-v${pkg.version}/${pkg.name}-${pkg.version}.tgz`);
    expect(STORE_EXTENSION_IDS).toContain(STORE_EXTENSION_ID);
  });

  it('adds the extension id only for builds other than the store one', () => {
    expect(installCommand(STORE_EXTENSION_ID)).toBe(`npx ${HOST_PACKAGE_URL} install`);
    expect(installCommand('kriko@kriko.cc')).toBe(`npx ${HOST_PACKAGE_URL} install`);
    expect(installCommand('cnhgkcpppfgemmlbjldfnjmaniojengl')).toBe(`npx ${HOST_PACKAGE_URL} install --extension-id cnhgkcpppfgemmlbjldfnjmaniojengl`);
    expect(installCommand('x; rm -rf ~')).toBe(`npx ${HOST_PACKAGE_URL} install`);
    expect(UNINSTALL_COMMAND).toBe(`npx ${HOST_PACKAGE_URL} uninstall`);
  });

  it('turns sign-in failures into the command that fixes them', () => {
    expect(explain('codex', 'workspace routing discovery unauthorized (401)')).toBe('Codex CLI is not signed in. Run `codex login` in a terminal.');
    expect(explain('vibe', 'initialize failed: app-server closed')).toBe('initialize failed: app-server closed');
  });
});
