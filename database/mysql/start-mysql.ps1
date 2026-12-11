# Starts the dedicated Waypoint MySQL 8.0 instance on port 3307.
# The instance lives outside the project so the repository stays portable.
$ErrorActionPreference = "Stop"

$baseDir = Join-Path $env:LOCALAPPDATA "TransitFlow"
$dataDir = Join-Path $baseDir "mysql-data"
$iniPath = Join-Path $baseDir "my.ini"
$port = 3307

$mysqldCandidates = @(
  "C:\Program Files\MySQL\MySQL Server 8.0\bin\mysqld.exe",
  "C:\Program Files\MySQL\MySQL Server 8.4\bin\mysqld.exe",
  "C:\Program Files\MySQL\MySQL Server 9.0\bin\mysqld.exe"
)
$mysqld = $mysqldCandidates | Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $mysqld) {
  $command = Get-Command mysqld -ErrorAction SilentlyContinue
  if ($command) { $mysqld = $command.Source }
}
if (-not $mysqld) {
  throw "MySQL Server (mysqld.exe) was not found. Install MySQL 8.0 or set MYSQL_HOME."
}

$basePath = Split-Path (Split-Path $mysqld -Parent) -Parent
New-Item -ItemType Directory -Force -Path $baseDir | Out-Null

if (-not (Test-Path $iniPath)) {
  @"
[mysqld]
basedir=$($basePath -replace '\\','/')
datadir=$($dataDir -replace '\\','/')
port=$port
bind-address=127.0.0.1
mysqlx=0
log-error=$((Join-Path $baseDir 'mysql-error.log') -replace '\\','/')
character-set-server=utf8mb4
collation-server=utf8mb4_unicode_ci

[client]
host=127.0.0.1
port=$port
user=root
"@ | Set-Content -Path $iniPath -Encoding ASCII
  Write-Host "Wrote $iniPath"
}

$listening = Test-NetConnection -ComputerName 127.0.0.1 -Port $port -InformationLevel Quiet -WarningAction SilentlyContinue
if ($listening) {
  Write-Host "TransitFlow MySQL is already running on 127.0.0.1:$port."
  exit 0
}

if (-not (Test-Path (Join-Path $dataDir "mysql"))) {
  Write-Host "Initialising a fresh MySQL data directory at $dataDir…"
  & $mysqld --defaults-file=$iniPath --initialize-insecure --console
  if ($LASTEXITCODE -ne 0) { throw "MySQL initialisation failed with exit code $LASTEXITCODE." }
}

Write-Host "Starting TransitFlow MySQL on 127.0.0.1:$port…"
Start-Process -FilePath $mysqld -ArgumentList "--defaults-file=$iniPath" -WindowStyle Hidden | Out-Null

$deadline = (Get-Date).AddSeconds(40)
while ((Get-Date) -lt $deadline) {
  Start-Sleep -Milliseconds 700
  if (Test-NetConnection -ComputerName 127.0.0.1 -Port $port -InformationLevel Quiet -WarningAction SilentlyContinue) {
    Write-Host "TransitFlow MySQL is ready on 127.0.0.1:$port."
    exit 0
  }
}

throw "MySQL did not start within 40 seconds. Check $baseDir\mysql-error.log."
