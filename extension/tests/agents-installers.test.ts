import { describe, expect, it } from 'vitest';

import { installCommand, manifestDirs, manifestFor } from '../native-host/installers.mjs';

const EXTENSION = 'cnhgkcpppfgemmlbjldfnjmaniojengl';

describe('install manifest', () => {
  it('pins the extension origin and never allows a wildcard', () => {
    const manifest = manifestFor('chrome', { origin: `chrome-extension://${EXTENSION}`, path: '/host/cmd' });
    expect(manifest).toMatchObject({ name: 'cc.kriko.agents', type: 'stdio', path: '/host/cmd', allowed_origins: [`chrome-extension://${EXTENSION}`] });
    expect(manifest.allowed_extensions).toBeUndefined();
    expect(JSON.stringify(manifest)).not.toContain('*');
  });

  it('uses the Firefox add-on id for Firefox', () => {
    const manifest = manifestFor('firefox', { origin: 'kriko@kriko.cc', path: '/host/host' });
    expect(manifest.allowed_extensions).toEqual(['kriko@kriko.cc']);
    expect(manifest.allowed_origins).toBeUndefined();
  });

  it('knows the per-browser manifest folders', () => {
    expect(manifestDirs('win32', 'firefox', 'C:\\Users\\me')[0]).toMatch(/\.mozilla[\\/]native-messaging-hosts$/);
    expect(manifestDirs('darwin', 'chrome', 'C:\\Users\\me')[0]).toMatch(/Google[\\/]Chrome[\\/]NativeMessagingHosts$/);
    expect(manifestDirs('win32', 'edge', 'C:\\Users\\me')[0]).toMatch(/microsoft-edge[\\/]NativeMessagingHosts$/);
  });

  it('prints copy-pasteable install commands for this folder', () => {
    const windows = installCommand({ here: 'C:\\kriko\\native-host', port: 8787, os: 'win32' });
    expect(windows).toContain('install-windows.ps1');
    expect(windows).toContain('pair <your-extension-id>');
    const posix = installCommand({ here: '/opt/kriko', port: 8787, os: 'linux' });
    expect(posix).toContain('bash install.sh --extension-id');
  });
});
