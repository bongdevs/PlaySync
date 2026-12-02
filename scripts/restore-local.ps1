param(
  [Parameter(Mandatory = $true)][string]$BackupDirectory,
  [string]$TargetDatabase = 'playsync_restore_test',
  [switch]$ConfirmRestore
)

$ErrorActionPreference = 'Stop'
if (-not $ConfirmRestore) { throw 'Pass -ConfirmRestore after verifying the target database name.' }
if ($TargetDatabase -notmatch '^playsync_[a-z0-9_]+$' -or $TargetDatabase -eq 'playsync') {
  throw 'Restore target must be a separate playsync_* database and cannot be playsync.'
}

$bundle = [System.IO.Path]::GetFullPath($BackupDirectory)
$databaseFile = Join-Path $bundle 'playsync.dump'
$manifestFile = Join-Path $bundle 'manifest.json'
if (-not (Test-Path -LiteralPath $databaseFile) -or -not (Test-Path -LiteralPath $manifestFile)) {
  throw 'The backup bundle is incomplete.'
}

$manifest = Get-Content -LiteralPath $manifestFile -Raw | ConvertFrom-Json
$databaseHash = (Get-FileHash -LiteralPath $databaseFile -Algorithm SHA256).Hash.ToLowerInvariant()
$expected = ($manifest | Where-Object { $_.file -eq 'playsync.dump' }).sha256
if ($databaseHash -ne $expected) { throw 'Database backup checksum verification failed.' }

docker compose exec -T postgres dropdb -U playsync --if-exists $TargetDatabase
if ($LASTEXITCODE -ne 0) { throw 'Could not prepare the restore target.' }
docker compose exec -T postgres createdb -U playsync $TargetDatabase
if ($LASTEXITCODE -ne 0) { throw 'Could not create the restore target.' }
$processInfo = [System.Diagnostics.ProcessStartInfo]::new()
$processInfo.FileName = 'docker'
$processInfo.Arguments = "compose exec -T postgres pg_restore -U playsync -d $TargetDatabase --no-owner --no-acl"
$processInfo.UseShellExecute = $false
$processInfo.RedirectStandardInput = $true
$process = [System.Diagnostics.Process]::Start($processInfo)
$stream = [System.IO.File]::OpenRead($databaseFile)
$restoreExitCode = 1
try {
  $stream.CopyTo($process.StandardInput.BaseStream)
  $process.StandardInput.Close()
  $process.WaitForExit()
  $restoreExitCode = $process.ExitCode
} finally {
  $stream.Dispose()
  $process.Dispose()
}
if ($restoreExitCode -ne 0) { throw 'PostgreSQL restore failed.' }

$tableCount = docker compose exec -T postgres psql -U playsync -d $TargetDatabase -Atc "select count(*) from information_schema.tables where table_schema='public';"
if ($LASTEXITCODE -ne 0 -or [int]$tableCount -lt 1) { throw 'Restore verification found no application tables.' }
Write-Output "Restore verified in separate database '$TargetDatabase' with $tableCount public tables."
