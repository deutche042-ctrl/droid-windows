# Stage the pinned portable Node runtime + Pi Agent for Tauri resources.
# Build-time only; runs on GitHub-hosted Windows CI, never on the user's PC.
$ErrorActionPreference = 'Stop'

$repoRoot = Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $repoRoot

$nodeVersion = '26.15.1'
$nodeZipName = "node-v$nodeVersion-win-x64.zip"
$nodeUrl = "https://nodejs.org/dist/v$nodeVersion/$nodeZipName"
$expectedSha256 = 'd2547f11d5f9b9d227c73ae32ce7c47ea9acfdf1fe77421268909c5e0c37de1e'

$piRoot = Join-Path $repoRoot 'pi-runtime'
$nodeDir = Join-Path $piRoot 'node'
$stagingDir = Join-Path $piRoot '.staging'
$resourcesDir = Join-Path $repoRoot 'resources\pi-runtime'

if (-not (Test-Path -LiteralPath (Join-Path $piRoot 'package.json') -PathType Leaf)) { throw 'pi-runtime/package.json is missing.' }
if (-not (Test-Path -LiteralPath (Join-Path $piRoot 'package-lock.json') -PathType Leaf)) { throw 'pi-runtime/package-lock.json is missing.' }
if (-not (Test-Path -LiteralPath (Join-Path $piRoot 'adapter\adapter.js') -PathType Leaf)) { throw 'pi-runtime/adapter/adapter.js is missing.' }
if (-not (Test-Path -LiteralPath (Join-Path $piRoot 'adapter\provider.js') -PathType Leaf)) { throw 'pi-runtime/adapter/provider.js is missing.' }
if (-not (Test-Path -LiteralPath (Join-Path $piRoot 'adapter\droid-broker.ts') -PathType Leaf)) { throw 'pi-runtime/adapter/droid-broker.ts is missing.' }

New-Item -ItemType Directory -Force -Path $nodeDir, $stagingDir | Out-Null

$zipPath = Join-Path $stagingDir $nodeZipName
if (-not (Test-Path -LiteralPath $zipPath -PathType Leaf)) {
  Write-Host "Downloading Node.js $nodeVersion Windows x64..."
  Invoke-WebRequest -Uri $nodeUrl -OutFile $zipPath -UseBasicParsing
}
$actualSha256 = (Get-FileHash -LiteralPath $zipPath -Algorithm SHA256).Hash.ToLowerInvariant()
if ($actualSha256 -ne $expectedSha256) {
  throw "Node.js zip SHA-256 mismatch: expected $expectedSha256, got $actualSha256"
}

$extractDir = Join-Path $stagingDir 'node-extract'
if (Test-Path -LiteralPath $extractDir) { Remove-Item -LiteralPath $extractDir -Recurse -Force }
Expand-Archive -LiteralPath $zipPath -DestinationPath $extractDir -Force
$nodeExe = Get-ChildItem -LiteralPath $extractDir -Recurse -File -Filter 'node.exe' | Select-Object -First 1
if ($null -eq $nodeExe) { throw 'node.exe was not found in the Node.js zip.' }
Copy-Item -LiteralPath $nodeExe.FullName -Destination (Join-Path $nodeDir 'node.exe') -Force
$nodeLicense = Join-Path $nodeExe.DirectoryName 'LICENSE'
if (Test-Path -LiteralPath $nodeLicense -PathType Leaf) {
  Copy-Item -LiteralPath $nodeLicense -Destination (Join-Path $nodeDir 'LICENSE') -Force
}

Write-Host 'Installing locked Pi Agent dependencies for staging...'
npm ci --prefix pi-runtime --omit=dev --ignore-scripts --no-audit --no-fund
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
$piPackageJson = Join-Path $piRoot 'node_modules\@earendil-works\pi-coding-agent\package.json'
if (-not (Test-Path -LiteralPath $piPackageJson -PathType Leaf)) { throw 'Pi Agent package was not installed by npm ci.' }

if (Test-Path -LiteralPath $resourcesDir) { Remove-Item -LiteralPath $resourcesDir -Recurse -Force }
New-Item -ItemType Directory -Force -Path $resourcesDir, (Join-Path $resourcesDir 'node'), (Join-Path $resourcesDir 'adapter'), (Join-Path $resourcesDir 'node_modules'), (Join-Path $resourcesDir 'licenses') | Out-Null

Copy-Item -LiteralPath (Join-Path $nodeDir 'node.exe') -Destination (Join-Path $resourcesDir 'node\node.exe') -Force
if (Test-Path -LiteralPath (Join-Path $nodeDir 'LICENSE') -PathType Leaf) {
  Copy-Item -LiteralPath (Join-Path $nodeDir 'LICENSE') -Destination (Join-Path $resourcesDir 'licenses\Node-LICENSE.txt') -Force
}
Copy-Item -LiteralPath (Join-Path $piRoot 'adapter\adapter.js') -Destination (Join-Path $resourcesDir 'adapter\adapter.js') -Force
Copy-Item -LiteralPath (Join-Path $piRoot 'adapter\provider.js') -Destination (Join-Path $resourcesDir 'adapter\provider.js') -Force
Copy-Item -LiteralPath (Join-Path $piRoot 'adapter\droid-broker.ts') -Destination (Join-Path $resourcesDir 'adapter\droid-broker.ts') -Force
Copy-Item -Path (Join-Path $piRoot 'node_modules\*') -Destination (Join-Path $resourcesDir 'node_modules') -Recurse -Force

$piLicense = Join-Path $piRoot 'node_modules\@earendil-works\pi-coding-agent\LICENSE'
if (Test-Path -LiteralPath $piLicense -PathType Leaf) {
  Copy-Item -LiteralPath $piLicense -Destination (Join-Path $resourcesDir 'licenses\Pi-LICENSE.txt') -Force
}

$required = @(
  (Join-Path $resourcesDir 'node\node.exe'),
  (Join-Path $resourcesDir 'node_modules\@earendil-works\pi-coding-agent\package.json'),
  (Join-Path $resourcesDir 'adapter\adapter.js'),
  (Join-Path $resourcesDir 'adapter\provider.js'),
  (Join-Path $resourcesDir 'adapter\droid-broker.ts')
)
foreach ($file in $required) {
  if (-not (Test-Path -LiteralPath $file -PathType Leaf)) { throw "Required staged runtime file is missing: $file" }
}

Write-Host "Staged Pi runtime at $resourcesDir"
