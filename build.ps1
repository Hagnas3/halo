# Builds Halo on Windows. Needs Flutter, plus Visual Studio with "Desktop
# development with C++". Add -Apk to build the phone app too (Android SDK).
#   powershell -ExecutionPolicy Bypass -File build.ps1
param([switch]$Apk)
$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
$out = Join-Path $root 'dist'
New-Item -ItemType Directory -Force $out | Out-Null

function Run { param([string]$exe, [string[]]$rest) & $exe @rest; if ($LASTEXITCODE -ne 0) { throw "$exe $rest failed" } }

if (Get-Command go -ErrorAction SilentlyContinue) {
  Push-Location "$root\host"
  try { Run go @('build', '-trimpath', '-ldflags', '-s -w', '-o', "$out\halo-host.exe", '.') } finally { Pop-Location }
  # The game window. Halo works without it and then shows no card for it.
  Push-Location "$root\game"
  try { Run go @('build', '-trimpath', '-ldflags', '-s -w -H=windowsgui', '-o', "$out\Gravelight.exe", '.') } finally { Pop-Location }
} elseif (-not (Test-Path "$out\halo-host.exe")) { throw 'dist\halo-host.exe is missing, and Go is not installed to build it.' }

Push-Location "$root\app"
try {
  Run flutter @('pub', 'get')
  Run flutter @('build', 'windows', '--release')
  $pc = "$out\Halo for Windows"
  New-Item -ItemType Directory -Force $pc | Out-Null
  Copy-Item -Recurse -Force 'build\windows\x64\runner\Release\*' $pc
  Copy-Item -Force "$out\halo-host.exe" $pc
  if (Test-Path "$out\Gravelight.exe") { Copy-Item -Force "$out\Gravelight.exe" $pc }
  if ($Apk) {
    Run flutter @('build', 'apk', '--release')
    Copy-Item -Force 'build\app\outputs\flutter-apk\app-release.apk' "$out\Halo.apk"
  }
} finally { Pop-Location }
Write-Host "Done. Open '$pc\HaloApp.exe' on this PC."
