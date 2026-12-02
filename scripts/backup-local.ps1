param(
  [string]$Destination = "./storage/backups"
)

$ErrorActionPreference = 'Stop'
$backupRoot = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot "../$Destination"))
$allowedRoot = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../storage'))
if (-not $backupRoot.StartsWith($allowedRoot, [System.StringComparison]::OrdinalIgnoreCase)) {
  throw "Backup destination must be inside $allowedRoot"
}

$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$bundle = Join-Path $backupRoot $stamp
New-Item -ItemType Directory -Path $bundle -Force | Out-Null

$databaseFile = Join-Path $bundle 'playsync.dump'
$processInfo = [System.Diagnostics.ProcessStartInfo]::new()
$processInfo.FileName = 'docker'
$processInfo.Arguments = 'compose exec -T postgres pg_dump -U playsync -d playsync -Fc --no-owner --no-acl'
$processInfo.UseShellExecute = $false
$processInfo.RedirectStandardOutput = $true
$process = [System.Diagnostics.Process]::Start($processInfo)
$stream = [System.IO.File]::Create($databaseFile)
$backupExitCode = 1
try {
  $process.StandardOutput.BaseStream.CopyTo($stream)
  $process.WaitForExit()
  $backupExitCode = $process.ExitCode
} finally {
  $stream.Dispose()
  $process.Dispose()
}
if ($backupExitCode -ne 0) { throw 'PostgreSQL backup failed.' }

$assetRoot = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../storage/uploads'))
if (Test-Path -LiteralPath $assetRoot) {
  Compress-Archive -Path (Join-Path $assetRoot '*') -DestinationPath (Join-Path $bundle 'assets.zip') -Force
}

Get-ChildItem -LiteralPath $bundle -File | Get-FileHash -Algorithm SHA256 |
  Select-Object @{Name='file';Expression={$_.Path | Split-Path -Leaf}}, @{Name='sha256';Expression={$_.Hash.ToLowerInvariant()}} |
  ConvertTo-Json | Set-Content -LiteralPath (Join-Path $bundle 'manifest.json') -Encoding utf8

Write-Output "Backup created: $bundle"
