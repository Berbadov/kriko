export const PAYLOAD_VAR = 'KRIKO_PAYLOAD_BASE64';

export const WINDOWS_CHROMIUM = ['Google\\Chrome', 'Microsoft\\Edge', 'BraveSoftware\\Brave-Browser', 'Chromium', 'Vivaldi'];

export const POSIX_HOSTS = {
  mac: [
    { dir: 'Google/Chrome', allowed: 'allowed_origins', origin: 'chrome' },
    { dir: 'Microsoft Edge', allowed: 'allowed_origins', origin: 'chrome' },
    { dir: 'BraveSoftware/Brave-Browser', allowed: 'allowed_origins', origin: 'chrome' },
    { dir: 'Chromium', allowed: 'allowed_origins', origin: 'chrome' },
    { dir: 'Vivaldi', allowed: 'allowed_origins', origin: 'chrome' },
    { dir: 'Mozilla', allowed: 'allowed_extensions', origin: 'firefox' },
  ],
  linux: [
    { dir: '.config/google-chrome', allowed: 'allowed_origins', origin: 'chrome' },
    { dir: '.config/microsoft-edge', allowed: 'allowed_origins', origin: 'chrome' },
    { dir: '.config/BraveSoftware/Brave-Browser', allowed: 'allowed_origins', origin: 'chrome' },
    { dir: '.config/chromium', allowed: 'allowed_origins', origin: 'chrome' },
    { dir: '.config/vivaldi', allowed: 'allowed_origins', origin: 'chrome' },
    { dir: '.mozilla', allowed: 'allowed_extensions', origin: 'firefox' },
  ],
};

export function uninstallerFor(platform: 'windows' | 'mac' | 'linux'): string {
  const host = 'cc.kriko.agents';
  if (platform === 'windows') {
    const reg = '"%SystemRoot%\\System32\\reg.exe"';
    return [
      '@echo off',
      ...WINDOWS_CHROMIUM.map((browser) => `${reg} delete "HKCU\\Software\\${browser}\\NativeMessagingHosts\\${host}" /f >nul 2>nul`),
      'rmdir /s /q "%USERPROFILE%\\.kriko\\agent-host" >nul 2>nul',
      'echo Kriko agent host removed.',
      'exit /b 0',
      '',
    ].join('\n').replace(/\n/g, '\r\n');
  }
  const dirs = [...POSIX_HOSTS.mac, ...POSIX_HOSTS.linux].map((item) => (item.dir === 'Mozilla'
    ? '"$HOME/Library/Application Support/Mozilla"'
    : item.dir.startsWith('.')
      ? `"$HOME/${item.dir}"`
      : `"$HOME/Library/Application Support/${item.dir}"`));
  return [
    platform === 'mac' ? '#!/bin/bash' : '#!/bin/sh',
    `for dir in ${[...new Set(dirs)].join(' ')}; do`,
    `  rm -f "$dir/NativeMessagingHosts/${host}.json" "$dir/native-messaging-hosts/${host}.json"`,
    'done',
    'rm -rf "$HOME/.kriko/agent-host"',
    'echo "Kriko agent host removed."',
    '',
  ].join('\n');
}
