
import { PAYLOAD_VAR, POSIX_HOSTS, WINDOWS_CHROMIUM, uninstallerFor } from './install-format';

export { PAYLOAD_VAR, WINDOWS_CHROMIUM, POSIX_HOSTS, uninstallerFor } from './install-format';

export type InstallPlatform = 'windows' | 'mac' | 'linux';

export interface HostSource {
  name: string;
  text: string;
}

export interface InstallerOptions {
  extensionId: string;
  geckoId: string;
  platform: InstallPlatform;
  update: boolean;
}

export const HOST_SOURCE_NAMES = ['protocol.mjs', 'runner.mjs', 'native.mjs', 'kriko-agent-host.mjs', 'server.mjs', 'installers.mjs'] as const;

export const INSTALLER_FILE: Record<InstallPlatform, string> = {
  windows: 'kriko-connect.cmd',
  mac: 'kriko-connect.command',
  linux: 'kriko-connect.sh',
};

export function isValidExtensionId(id: string): boolean {
  return /^[a-p]{32}$/.test(id);
}

export function isValidGeckoId(id: string): boolean {
  return /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+$/.test(id);
}

export function base64Of(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

export function commandOf(platform: InstallPlatform): string {
  return platform === 'windows' ? './kriko-connect.cmd' : platform === 'mac' ? 'bash kriko-connect.command' : 'bash kriko-connect.sh';
}

export function otherPlatforms(platform: InstallPlatform): InstallPlatform[] {
  return (['windows', 'mac', 'linux'] as const).filter((item) => item !== platform);
}

export function payloadOf(input: Pick<InstallerOptions, 'extensionId' | 'geckoId'>, sources: readonly HostSource[]): string {
  return base64Of(JSON.stringify({
    format: 'kriko-agent-host/1',
    extensionId: input.extensionId,
    geckoId: input.geckoId,
    hostName: 'cc.kriko.agents',
    browsers: WINDOWS_CHROMIUM,
    sources,
  }));
}

export function payloadLines(payload: string, width = 4000): string[] {
  return payload.match(new RegExp(`.{1,${width}}`, 'g')) ?? [];
}

export function buildInstaller(options: InstallerOptions & { sources: readonly HostSource[] }): string {
  if (!isValidExtensionId(options.extensionId)) throw new Error('The extension id is missing or not 32 letters.');
  if (!isValidGeckoId(options.geckoId)) throw new Error('The Firefox add-on id is missing.');
  if (!options.sources.length) throw new Error('The host files are missing from the installer.');
  if (options.platform === 'windows') {
    const withUninstaller = [...options.sources, { name: 'uninstall.cmd', text: uninstallerFor('windows') }];
    return windowsScript(payloadOf(options, withUninstaller)).replace(/\r?\n/g, '\r\n');
  }
  const payload = payloadOf(options, options.sources);
  return posixScript(options.platform, payload);
}

const POWER_SHELL = [
  "$ErrorActionPreference = 'Stop'",
  'try {',
  "$payload = ''",
  "$lines = [IO.File]::ReadAllLines('%~f0')",
  "$head = 'set KRIKO_PAYLOAD_BASE64='",
  'foreach ($line in $lines) { if ($line.StartsWith($head)) { $payload += $line.Substring($head.Length).Trim() } }',
  "if (-not $payload) { throw 'This installer is damaged. Download it again from Kriko.' }",
  '$d = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($payload)) | ConvertFrom-Json',
  "$dir = [IO.Path]::Combine($env:USERPROFILE, '.kriko', 'agent-host')",
  'New-Item -ItemType Directory -Force -Path $dir | Out-Null',
  'foreach ($f in $d.sources) { [IO.File]::WriteAllText([IO.Path]::Combine($dir, $f.name), $f.text, (New-Object Text.UTF8Encoding($false))) }',
  '$node = Get-Command node -ErrorAction SilentlyContinue',
  '$ok = $false',
  'if ($node) { $major = [string](& $node.Source -p \'Number(process.versions.node.split(String.fromCharCode(46))[0])\'); $ok = $major -match \'^\\d+$\' -and [int]$major -ge 20 }',
  'if (-not $ok) {',
  "  Write-Host 'Kriko needs Node.js 20 or newer to run the helper. Opening nodejs.org...'",
  "  Start-Process 'https://nodejs.org'",
  "  Write-Host 'Install Node.js, then run this file again.'",
  '} else {',
  "  $run = [IO.Path]::Combine($dir, 'host-run.cmd')",
  '  $nodeLine = [char]34 + $node.Source + [char]34 + \' \' + [char]34 + [IO.Path]::Combine($dir, \'kriko-agent-host.mjs\') + [char]34 + \' %*\'',
  '  [IO.File]::WriteAllText($run, ((@(\'@echo off\', $nodeLine)) -join [char]13 + [char]10), (New-Object Text.UTF8Encoding($false)))',
  '  foreach ($b in $d.browsers) {',
  "    $mf = [IO.Path]::Combine($dir, (($b.Replace('\\', '-')) + '.json'))",
  "    $entry = [ordered]@{ name = $d.hostName; description = 'Kriko agent host'; path = $run; type = 'stdio'; allowed_origins = @(('chrome-extension://' + $d.extensionId + '/')); allowed_extensions = @($d.geckoId) }",
  '    [IO.File]::WriteAllText($mf, ($entry | ConvertTo-Json), (New-Object Text.UTF8Encoding($false)))',
  "    $key = ('HKCU:\\Software\\' + $b + '\\NativeMessagingHosts\\' + $d.hostName)",
  '    New-Item -Path $key -Force | Out-Null',
  "    [Microsoft.Win32.Registry]::SetValue($key.Replace('HKCU:', 'HKEY_CURRENT_USER'), '', $mf, [Microsoft.Win32.RegistryValueKind]::String)",
  '  }',
  "  Write-Host ''",
  "  Write-Host 'Connected. Return to your browser.'",
  "  Write-Host ('Host installed in ' + $dir)",
  '}',
  '} catch {',
  "  Write-Host ('Kriko could not finish the install: ' + $_.Exception.Message)",
  '}',
].join('; ');

function windowsScript(payload: string): string {
  const lines = [
    '@echo off',
    'rem Kriko agent host installer.',
    `powershell -NoProfile -ExecutionPolicy Bypass -NoLogo -Command "${POWER_SHELL}"`,
    'echo.',
    'echo Press any key to close this window.',
    'pause >nul',
    'exit /b 0',
  ];
  for (const chunk of payloadLines(payload)) lines.push(`set ${PAYLOAD_VAR}=${chunk}`);
  return lines.join('\n');
}

const POSIX_NODE_CHECK = [
  "NODE_OK=''",
  'kriko_node() {',
  '  for candidate in node /usr/local/bin/node /opt/homebrew/bin/node "$HOME/.volta/bin/node"; do',
  '    if command -v "$candidate" >/dev/null 2>&1; then',
  '      major=$("$candidate" -p "Number(process.versions.node.split(\'.\')[0])" 2>/dev/null || echo 0)',
  '      if [ "${major:-0}" -ge 20 ] 2>/dev/null; then NODE_OK="$candidate"; return 0; fi',
  '    fi',
  '  done',
  '  return 1',
  '}',
  'if ! kriko_node; then',
  '  echo "Kriko needs Node.js 20 or newer to run the helper. Opening nodejs.org..."',
  '  if [ "$(uname -s)" = "Darwin" ]; then open "https://nodejs.org" >/dev/null 2>&1 || true; else xdg-open "https://nodejs.org" >/dev/null 2>&1 || true; fi',
  '  echo "Install Node.js, then run this file again."',
  '  exit 1',
  'fi',
].join('\n');

const POSIX_INSTALL = [
  "const fs = require('node:fs');",
  "const path = require('node:path');",
  "const os = require('node:os');",
  "const d = JSON.parse(Buffer.from(process.argv[2], 'base64').toString('utf8'));",
  'const hosts = JSON.parse(process.argv[4]);',
  'const base = os.homedir();',
  "const dir = path.join(base, '.kriko', 'agent-host');",
  'fs.mkdirSync(dir, { recursive: true });',
  'for (const f of d.sources) fs.writeFileSync(path.join(dir, f.name), f.text);',
  "const run = path.join(dir, 'host-run.sh');",
  'fs.writeFileSync(run, "#!/bin/sh\\nexec \\"" + process.argv[3] + "\\" \\"" + path.join(dir, "kriko-agent-host.mjs") + "\\" \\"$@\\"\\n", { mode: 0o755 });',
  'const paths = [];',
  'for (const host of hosts) {',
  "  const root = host.dir === 'Mozilla' ? path.join(base, 'Library/Application Support/Mozilla') : host.dir.startsWith('.') ? path.join(base, host.dir) : path.join(base, 'Library/Application Support', host.dir);",
  "  const target = path.join(root, host.origin === 'firefox' ? 'native-messaging-hosts' : 'NativeMessagingHosts');",
  '  fs.mkdirSync(target, { recursive: true });',
  "  const origin = host.origin === 'firefox' ? d.geckoId : 'chrome-extension://' + d.extensionId + '/';",
  "  const file = path.join(target, d.hostName + '.json');",
  "  fs.writeFileSync(file, JSON.stringify({ name: d.hostName, description: 'Kriko agent host', path: run, type: 'stdio', [host.allowed]: [origin] }, null, 2) + '\\n');",
  '  paths.push(file);',
  '}',
  "const uninstall = ['#!/bin/sh', ...paths.map((file) => 'rm -f \"' + file + '\"'), 'rm -rf \"' + dir + '\"', 'echo \"Kriko agent host removed.\"', ''].join('\\n');",
  "fs.writeFileSync(path.join(dir, 'uninstall.sh'), uninstall, { mode: 0o755 });",
  "console.log('');",
  "console.log('Connected. Return to your browser.');",
  "console.log('Host installed in ' + dir);",
].join('\n');

function posixScript(platform: 'mac' | 'linux', payload: string): string {
  const shebang = platform === 'mac' ? '#!/bin/bash' : '#!/bin/sh';
  const lines = [
    shebang,
    '# Kriko agent host installer.',
    '',
    POSIX_NODE_CHECK,
    `PAYLOAD=$(grep "^set ${PAYLOAD_VAR}=" "$0" | cut -d= -f2- | tr -d '\\n\\r')`,
    `HOSTS='${JSON.stringify(POSIX_HOSTS[platform])}'`,
    '"$NODE_OK" -e "$(cat <<\'KRIKO_SCRIPT_EOF\'',
    POSIX_INSTALL,
    'KRIKO_SCRIPT_EOF',
    ')" "$PAYLOAD" "$NODE_OK" "$HOSTS"',
    'status=$?',
    'echo ""',
    'printf "Press Return to close this window."',
    'read -r _ || true',
    'exit "$status"',
  ];
  for (const chunk of payloadLines(payload)) lines.push(`set ${PAYLOAD_VAR}=${chunk}`);
  return `${lines.join('\n')}\n`;
}
