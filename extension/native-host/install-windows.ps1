param(
  [Parameter(Mandatory = $true)][ValidatePattern('^[a-p]{32}$')][string]$ExtensionId,
  [string]$Browser = 'Chrome',
  [string]$HostName = 'cc.kriko.agents',
  [string]$NodePath = ''
)

$ErrorActionPreference = 'Stop'
$here = $PSScriptRoot
if (-not $NodePath) {
  $node = Get-Command node -ErrorAction SilentlyContinue
  if ($node) { $NodePath = $node.Source }
}
if (-not $NodePath -or -not (Test-Path $NodePath)) {
  throw 'Node.js was not found. Install Node 20 or newer, or pass -NodePath "C:\Program Files\nodejs\node.exe".'
}

$cmd = Join-Path $here 'kriko-agent-host.cmd'
$hostEntry = Join-Path $here 'kriko-agent-host.mjs'
if (-not (Test-Path $hostEntry)) { throw "kriko-agent-host.mjs is missing next to this script ($here)." }
@"
@echo off
"$NodePath" "%~dp0kriko-agent-host.mjs" %*
"@ | Set-Content -Path $cmd -Encoding ASCII

$isFirefox = $Browser -eq 'Firefox'
$origin = if ($isFirefox) { 'kriko@kriko.cc' } else { "chrome-extension://$ExtensionId" }
$manifest = [ordered]@{
  name        = $HostName
  description = 'Kriko agent host: runs an installed AI agent for the Kriko extension.'
  path        = $cmd
  type        = 'stdio'
}
if ($isFirefox) { $manifest.allowed_extensions = @($origin) } else { $manifest.allowed_origins = @($origin) }
$manifestPath = Join-Path $here "$HostName-$($Browser.ToLower()).json"
$manifest | ConvertTo-Json -Depth 4 | Set-Content -Path $manifestPath -Encoding UTF8

$registryPath = "HKCU:\Software\$Browser\NativeMessagingHosts\$HostName"
New-Item -Path $registryPath -Force | Out-Null
Set-ItemProperty -Path $registryPath -Name '(default)' -Value $manifestPath

if ($Browser -eq 'Chrome') {
  Set-Content -Path (Join-Path $here 'chrome.id') -Value $ExtensionId -NoNewline -Encoding ASCII
  $configFile = Join-Path $env:USERPROFILE '.kriko\agents.config.json'
  New-Item -Path (Split-Path $configFile) -ItemType Directory -Force | Out-Null
  $existing = @()
  if (Test-Path $configFile) {
    $parsed = Get-Content $configFile -Raw | ConvertFrom-Json
    if ($parsed.extensions) { $existing = @($parsed.extensions) }
  }
  $ids = @($existing + $ExtensionId | Select-Object -Unique)
  $origins = @($ids | ForEach-Object { "chrome-extension://$_" })
  [ordered]@{ origins = $origins } | ConvertTo-Json | Set-Content -Path $configFile -Encoding UTF8
}

Write-Host "Installed $HostName for $Browser."
Write-Host "  manifest: $manifestPath"
Write-Host "  registry: $registryPath"
Write-Host "Run the HTTP bridge with: node `"$(Join-Path $here 'cli.mjs')`" serve"
