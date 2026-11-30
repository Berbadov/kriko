param()

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot

function Read-Secret([string]$Name) {
  foreach ($scope in @('Machine', 'User')) {
    $value = [Environment]::GetEnvironmentVariable($Name, $scope)
    if (-not [string]::IsNullOrWhiteSpace($value)) {
      return [pscustomobject]@{ Value = $value.Trim(); Scope = $scope }
    }
  }
  throw "$Name is not set in the Machine or User environment. Set it and run again."
}

# The current process can hold a stale environment; read both persistent scopes explicitly.
$nvidia = Read-Secret 'NVIDIA_API_KEY'
$linkup = Read-Secret 'LINKUP_API_KEY'
$tavily = Read-Secret 'TAVILY_API_KEY'
Write-Host "NVIDIA_API_KEY: set ($($nvidia.Scope))"
Write-Host "LINKUP_API_KEY: set ($($linkup.Scope))"
Write-Host "TAVILY_API_KEY: set ($($tavily.Scope))"

$seedPath = Join-Path $root 'src/dev/seed.generated.ts'
$output = Join-Path $root '.output/chrome-mv3-dev-seed'
$marker = Join-Path $output '.kriko-dev-seed'
$seed = [ordered]@{
  route  = 'own'
  own    = [ordered]@{
    provider = 'nvidia'
    apiKey   = $nvidia.Value
    model    = 'nvidia/nemotron-3.5-bolt-e4b'
  }
  search = [ordered]@{
    provider     = 'linkup'
    apiKey       = $linkup.Value
    backup       = 'tavily'
    backupApiKey = $tavily.Value
  }
} | ConvertTo-Json -Depth 6 -Compress

try {
  Set-Content -Path $seedPath -Value "export const DEV_SEED = $seed as const;`nexport const DEV_SEED_MARKER = 'KRikoDevSeedModule';`n(globalThis as { __krikoDevSeed?: boolean }).__krikoDevSeed = true;" -NoNewline -Encoding utf8
  Push-Location $root
  try {
    & bunx wxt build -m dev-seed
    if ($LASTEXITCODE -ne 0) { throw "wxt build -m dev-seed failed." }
  } finally {
    Pop-Location
  }
  if (-not (Test-Path (Join-Path $output 'manifest.json'))) {
    throw "Expected seeded build at $output. Check WXT's mode output folder."
  }
  New-Item -ItemType File -Force -Path $marker | Out-Null
  Write-Host "Load unpacked: $output"
} finally {
  Remove-Item -Path $seedPath -Force -ErrorAction SilentlyContinue
}
