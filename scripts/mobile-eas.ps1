# Runs the EAS CLI from the mobile package. Temporary tools are used when present.
$ErrorActionPreference = 'Stop'
$easArguments = $args
$repositoryRoot = Split-Path -Parent $PSScriptRoot
$toolsRoot = Join-Path $repositoryRoot '.tmp\mobile-build-tools'
$portableNode = Get-ChildItem -LiteralPath $toolsRoot -Directory -Filter 'node-v*-win-x64' -ErrorAction SilentlyContinue |
  Where-Object { Test-Path (Join-Path $_.FullName 'node.exe') } |
  Sort-Object LastWriteTime -Descending | Select-Object -First 1
$portableCli = Join-Path $toolsRoot 'eas-cli\node_modules\eas-cli\bin\run'
$originalPath = $env:Path
Push-Location (Join-Path $repositoryRoot 'mobile')
try {
  if ($portableNode -and (Test-Path -LiteralPath $portableCli)) {
    $env:Path = $portableNode.FullName + ';' + $env:Path
    & (Join-Path $portableNode.FullName 'node.exe') $portableCli @easArguments
  } else {
    & npx.cmd --yes eas-cli@latest @easArguments
  }
  $easExitCode = $LASTEXITCODE
} finally {
  $env:Path = $originalPath
  Pop-Location
}
exit $easExitCode
