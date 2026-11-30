param(
  [Parameter(Mandatory = $true)][ValidatePattern('^[a-p]{32}$')][string]$ExtensionId,
  [string]$Browser = 'Chrome',
  [string]$HostName = 'cc.kriko.agents'
)

$ErrorActionPreference = 'Stop'
$here = $PSScriptRoot
$registryPath = "HKCU:\Software\$Browser\NativeMessagingHosts\$HostName"
if (Test-Path $registryPath) { Remove-Item -Path $registryPath -Recurse -Force }
$manifestPath = Join-Path $here "$HostName-$($Browser.ToLower()).json"
if (Test-Path $manifestPath) { Remove-Item -Path $manifestPath -Force }
if ($Browser -eq 'Chrome') {
  $idFile = Join-Path $here 'chrome.id'
  if (Test-Path $idFile) { Remove-Item -Path $idFile -Force }
  $configFile = Join-Path $env:USERPROFILE '.kriko\agents.config.json'
  if (Test-Path $configFile) {
    $parsed = Get-Content $configFile -Raw | ConvertFrom-Json
    $origins = @($parsed.origins | Where-Object { $_ -ne "chrome-extension://$ExtensionId" })
    [ordered]@{ origins = $origins } | ConvertTo-Json | Set-Content -Path $configFile -Encoding UTF8
  }
}
Write-Host "Removed $HostName for $Browser. Unpair the extension in ~/.kriko/agents.config.json if it is still listed."
