# Stops the dedicated TransitFlow MySQL 8.0 instance on port 3307.
$ErrorActionPreference = "Stop"

$baseDir = Join-Path $env:LOCALAPPDATA "TransitFlow"
$iniPath = Join-Path $baseDir "my.ini"
$port = 3307

$mysqladminCandidates = @(
  "C:\Program Files\MySQL\MySQL Server 8.0\bin\mysqladmin.exe",
  "C:\Program Files\MySQL\MySQL Server 8.4\bin\mysqladmin.exe",
  "C:\Program Files\MySQL\MySQL Server 9.0\bin\mysqladmin.exe"
)
$mysqladmin = $mysqladminCandidates | Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $mysqladmin) {
  $command = Get-Command mysqladmin -ErrorAction SilentlyContinue
  if ($command) { $mysqladmin = $command.Source }
}

if (Test-Path $iniPath) {
  if ($mysqladmin) {
    Write-Host "Requesting a graceful MySQL shutdown…"
    & $mysqladmin --defaults-file=$iniPath --user=root shutdown 2>$null
    if ($LASTEXITCODE -eq 0) {
      Write-Host "TransitFlow MySQL stopped."
      exit 0
    }
  }
}

$processes = Get-CimInstance Win32_Process -Filter "name='mysqld.exe'" |
  Where-Object { $_.CommandLine -like "*TransitFlow*" -or $_.CommandLine -like "*$iniPath*" }
if (-not $processes) {
  Write-Host "No TransitFlow MySQL process is running on port $port."
  exit 0
}

foreach ($process in $processes) {
  Stop-Process -Id $process.ProcessId -Force -ErrorAction SilentlyContinue
}
Write-Host "TransitFlow MySQL stopped."
