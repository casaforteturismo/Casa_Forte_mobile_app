param(
  [string]$StudioPath,
  [switch]$Live,
  [switch]$CheckOnly
)

$ErrorActionPreference = 'Stop'
$repositoryRoot = Split-Path -Parent $PSScriptRoot
$mobileRoot = Join-Path $repositoryRoot 'mobile'
$androidRoot = Join-Path $mobileRoot 'android'
$toolRoot = Join-Path $repositoryRoot '.tmp\android-tools'
$portableNode = Get-ChildItem -LiteralPath (Join-Path $repositoryRoot '.tmp\mobile-build-tools') -Directory -Filter 'node-v*-win-x64' -ErrorAction SilentlyContinue |
  Where-Object { Test-Path (Join-Path $_.FullName 'node.exe') } |
  Sort-Object LastWriteTime -Descending | Select-Object -First 1
$nodeCommand = Get-Command node.exe -ErrorAction SilentlyContinue
$nodePath = if ($nodeCommand) { $nodeCommand.Source } elseif ($portableNode) { Join-Path $portableNode.FullName 'node.exe' } else { $null }
if (-not $nodePath) { throw 'Node.js nao encontrado. Instale Node.js 22 LTS ou prepare o Node portatil do projeto.' }

if (-not $StudioPath) {
  $studioCandidates = @(
    (Join-Path $toolRoot 'android-studio\bin\studio64.exe'),
    (Join-Path $env:ProgramFiles 'Android\Android Studio\bin\studio64.exe'),
    (Join-Path $env:LOCALAPPDATA 'Programs\Android Studio\bin\studio64.exe')
  )
  $StudioPath = $studioCandidates | Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1
}
if (-not $StudioPath -or -not (Test-Path -LiteralPath $StudioPath)) { throw 'Android Studio nao encontrado. Use -StudioPath com o caminho de studio64.exe.' }
$studioRoot = Split-Path -Parent (Split-Path -Parent $StudioPath)
$sdkCandidates = @((Join-Path $toolRoot 'sdk'), $env:ANDROID_HOME, $env:ANDROID_SDK_ROOT, (Join-Path $env:LOCALAPPDATA 'Android\Sdk'))
$sdkRoot = $sdkCandidates | Where-Object { $_ -and (Test-Path (Join-Path $_ 'platform-tools\adb.exe')) } | Select-Object -First 1
if (-not $sdkRoot) { throw 'SDK Android incompleto: platform-tools/adb.exe nao encontrado.' }
if (-not (Test-Path (Join-Path $mobileRoot 'node_modules\expo\bin\cli'))) { throw 'Instale as dependencias de mobile antes de abrir o projeto.' }
Write-Output "Projeto: $androidRoot"
Write-Output "Android Studio: $StudioPath"
Write-Output "SDK: $sdkRoot"
Write-Output "Node: $nodePath"
Write-Output ('Modo: ' + $(if ($Live) { 'API configurada no ambiente' } else { 'demonstracao com dados ficticios' }))
if ($CheckOnly) { return }

$environmentNames = @('Path', 'JAVA_HOME', 'GRADLE_USER_HOME', 'ANDROID_HOME', 'ANDROID_SDK_ROOT', 'EXPO_PUBLIC_DEMO_MODE', 'EXPO_PUBLIC_AUTH_PROVIDER', 'EXPO_OFFLINE', 'STUDIO_PROPERTIES')
$previousEnvironment = @{}
foreach ($name in $environmentNames) { $previousEnvironment[$name] = [Environment]::GetEnvironmentVariable($name, 'Process') }
try {
  $env:Path = (Split-Path -Parent $nodePath) + ';' + (Join-Path $sdkRoot 'platform-tools') + ';' + $env:Path
  $compatibleJdk = Join-Path $toolRoot 'jdk21'
  $env:JAVA_HOME = $(if (Test-Path (Join-Path $compatibleJdk 'bin\java.exe')) { $compatibleJdk } else { Join-Path $studioRoot 'jbr' })
  $env:GRADLE_USER_HOME = Join-Path $toolRoot 'gradle-home'
  $env:ANDROID_HOME = $sdkRoot
  $env:ANDROID_SDK_ROOT = $sdkRoot
  $env:EXPO_PUBLIC_DEMO_MODE = $(if ($Live) { 'false' } else { 'true' })
  $env:EXPO_OFFLINE = '1'
  if (-not $Live) { $env:EXPO_PUBLIC_AUTH_PROVIDER = 'local' }
  $localProperties = 'sdk.dir=' + $sdkRoot.Replace('\', '/') + "`n"
  [System.IO.File]::WriteAllText((Join-Path $androidRoot 'local.properties'), $localProperties, [System.Text.UTF8Encoding]::new($false))
  New-Item -ItemType Directory -Force -Path $toolRoot | Out-Null

  $metroListeners = Get-NetTCPConnection -State Listen -LocalPort 8081 -ErrorAction SilentlyContinue
  if (-not $metroListeners) {
    $metroProcess = Start-Process -FilePath $nodePath -ArgumentList @('node_modules/expo/bin/cli', 'start', '--localhost', '--port', '8081') -WorkingDirectory $mobileRoot -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $toolRoot 'metro.stdout.log') -RedirectStandardError (Join-Path $toolRoot 'metro.stderr.log')
    [PSCustomObject]@{ pid = $metroProcess.Id; demo = -not $Live; port = 8081 } | ConvertTo-Json | Set-Content -Encoding UTF8 (Join-Path $toolRoot 'metro-session.json')
    Write-Output "Metro iniciado em localhost:8081 (PID $($metroProcess.Id))."
  } else {
    Write-Output 'Ja existe um servidor na porta 8081. Confira se ele usa o mesmo modo de testes.'
  }
  # Start the interactive IDE with the Node and SDK paths inherited by Gradle.
  Start-Process -FilePath $StudioPath -ArgumentList @('"' + $androidRoot + '"') -WorkingDirectory $androidRoot -WindowStyle Normal | Out-Null
} finally {
  foreach ($name in $environmentNames) { [Environment]::SetEnvironmentVariable($name, $previousEnvironment[$name], 'Process') }
}
