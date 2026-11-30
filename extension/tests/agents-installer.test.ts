import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import {
  base64Of,
  buildInstaller,
  commandOf,
  HOST_SOURCE_NAMES,
  INSTALLER_FILE,
  isValidExtensionId,
  isValidGeckoId,
  otherPlatforms,
  POSIX_HOSTS,
  WINDOWS_CHROMIUM,
  type HostSource,
  type InstallPlatform,
} from '../src/agents/installer';
import { payloadOf } from './installer-payload';

const ID = 'cnhgkcpppfgemmlbjldfnjmaniojengl';
const GECKO = 'kriko@kriko.cc';
const HOST_DIR = `${process.cwd().replace(/\\/g, '/')}/native-host/`;
const sources: HostSource[] = HOST_SOURCE_NAMES.map((name) => ({ name, text: readFileSync(`${HOST_DIR}${name}`, 'utf8') }));

const make = (platform: InstallPlatform, update = false) => buildInstaller({ extensionId: ID, geckoId: GECKO, platform, update, sources });

function decode(script: string) {
  return JSON.parse(Buffer.from(payloadOf(script).replace(/\s/g, ''), 'base64').toString('utf8')) as {
    extensionId: string;
    geckoId: string;
    hostName: string;
    browsers: string[];
    sources: Array<{ name: string; text: string }>;
  };
}

describe('one-file installer', () => {
  it('carries the exact extension and Firefox ids', () => {
    for (const platform of ['windows', 'mac', 'linux'] as const) {
      const decoded = decode(make(platform));
      expect(decoded.extensionId).toBe(ID);
      expect(decoded.geckoId).toBe(GECKO);
      expect(decoded.hostName).toBe('cc.kriko.agents');
    }
  });

  it('embeds every host file and the payload round-trips to the sources on disk', () => {
    expect(sources.map((source) => source.name)).toEqual([...HOST_SOURCE_NAMES]);
    for (const platform of ['windows', 'mac', 'linux'] as const) {
      const decoded = decode(make(platform));
      for (const source of sources) {
        const embedded = decoded.sources.find((item) => item.name === source.name);
        expect(embedded?.text).toBe(source.text);
        expect(base64Of(embedded!.text)).toBe(base64Of(readFileSync(`${HOST_DIR}${source.name}`, 'utf8')));
      }
    }
  });

  it('never carries an absolute machine path', () => {
    for (const platform of ['windows', 'mac', 'linux'] as const) {
      const script = make(platform);
      expect(script).not.toMatch(/[A-Za-z]:\\Users\\/);
      expect(script).not.toMatch(/\/home\/[a-z]/);
      expect(script).not.toContain('Program Files');
    }
  });

  it('writes the right header per platform', () => {
    const windows = make('windows');
    expect(windows.startsWith('@echo off\r\n')).toBe(true);
    expect(windows).toContain('powershell -NoProfile -ExecutionPolicy Bypass -NoLogo -Command');
    expect(windows).toContain('%~f0');
    expect(windows.split('\r\n').every((line) => line.length < 8191)).toBe(true);
    expect(windows).not.toMatch(/(?<!\r)\n/);
    expect(make('mac').startsWith('#!/bin/bash\n')).toBe(true);
    expect(make('linux').startsWith('#!/bin/sh\n')).toBe(true);
    for (const script of [make('mac'), make('linux')]) {
      expect(script).toContain('https://nodejs.org');
      expect(script).toContain('-ge 20');
      expect(script).not.toContain('\r');
      expect(script.split('\n').filter((line) => line.startsWith('set KRIKO_PAYLOAD_BASE64=')).length).toBeGreaterThan(1);
    }
  });

  it('registers every Chromium browser it knows, plus Firefox on unix', () => {
    const decoded = decode(make('windows'));
    expect(decoded.browsers).toEqual(WINDOWS_CHROMIUM);
    expect(decoded.browsers).toEqual(expect.arrayContaining(['Google\\Chrome', 'Microsoft\\Edge', 'BraveSoftware\\Brave-Browser', 'Chromium', 'Vivaldi']));
    expect(POSIX_HOSTS.mac.map((host: { dir: string }) => host.dir)).toEqual(['Google/Chrome', 'Microsoft Edge', 'BraveSoftware/Brave-Browser', 'Chromium', 'Vivaldi', 'Mozilla']);
    expect(POSIX_HOSTS.linux.map((host: { dir: string }) => host.dir)).toEqual(['.config/google-chrome', '.config/microsoft-edge', '.config/BraveSoftware/Brave-Browser', '.config/chromium', '.config/vivaldi', '.mozilla']);
    for (const platform of ['mac', 'linux'] as const) {
      const script = make(platform);
      expect(script).toContain('allowed_origins');
      expect(script).toContain('allowed_extensions');
      expect(script).toContain('NativeMessagingHosts');
      expect(script).toContain('native-messaging-hosts');
    }
  });

  it('pins the Chrome origin with the trailing slash Chrome requires', () => {
    expect(make('windows')).toContain("'chrome-extension://' + $d.extensionId + '/'");
    expect(make('mac')).toContain("'chrome-extension://' + d.extensionId + '/'");
  });

  it('is idempotent: re-running the same installer changes nothing', () => {
    expect(make('linux')).toBe(make('linux', true));
  });

  it('rejects ids that are not real extension or add-on ids', () => {
    expect(isValidExtensionId(ID)).toBe(true);
    expect(isValidExtensionId('__MSG_@@extension_id__')).toBe(false);
    expect(isValidExtensionId('../evil')).toBe(false);
    expect(isValidGeckoId(GECKO)).toBe(true);
    expect(isValidGeckoId('not an id')).toBe(false);
    expect(() => buildInstaller({ extensionId: 'bad', geckoId: GECKO, platform: 'linux', update: false, sources })).toThrow();
    expect(() => buildInstaller({ extensionId: ID, geckoId: GECKO, platform: 'linux', update: false, sources: [] })).toThrow();
  });

  it('names the files and the command the help text promises', () => {
    expect(INSTALLER_FILE).toEqual({ windows: 'kriko-connect.cmd', mac: 'kriko-connect.command', linux: 'kriko-connect.sh' });
    expect(commandOf('mac')).toBe('bash kriko-connect.command');
    expect(otherPlatforms('windows')).toEqual(['mac', 'linux']);
  });
});
