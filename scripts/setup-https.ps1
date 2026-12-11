param(
    [switch]$Force
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$certDir = Join-Path $root "certs"
$caKey = Join-Path $certDir "ca-key.pem"
$caCert = Join-Path $certDir "transitflow-ca.crt"
$serverKey = Join-Path $certDir "dev-key.pem"
$serverCert = Join-Path $certDir "dev-cert.pem"
$csr = Join-Path $certDir "dev.csr"
$san = Join-Path $certDir "san.cnf"

$openssl = (Get-Command openssl -ErrorAction SilentlyContinue).Source
if (-not $openssl) {
    $candidates = @(
        "C:\Program Files\Git\ucrt64\bin\openssl.exe",
        "C:\Program Files\Git\mingw64\bin\openssl.exe",
        "C:\Program Files\OpenSSL-Win64\bin\openssl.exe"
    )
    $openssl = $candidates | Where-Object { Test-Path $_ } | Select-Object -First 1
}
if (-not $openssl) {
    throw "OpenSSL was not found. Install Git for Windows or OpenSSL, then run this script again."
}

$lanIp = (Get-NetIPConfiguration |
    Where-Object { $_.IPv4DefaultGateway -ne $null -and $_.NetAdapter.Status -eq "Up" } |
    Select-Object -First 1).IPv4Address.IPAddress
if (-not $lanIp) { $lanIp = "127.0.0.1" }

New-Item -ItemType Directory -Force -Path $certDir | Out-Null

if ((Test-Path $serverCert) -and (Test-Path $serverKey) -and (Test-Path $caCert) -and -not $Force) {
    Write-Host "HTTPS certificates already exist in $certDir"
    Write-Host "Run  npm run https:setup -- -Force  to regenerate them for a new LAN IP."
    Write-Host "Open https://${lanIp}:3443 after restarting the server."
    exit 0
}

function Invoke-OpenSsl {
    param([string[]]$Arguments)
    & $openssl @Arguments
    if ($LASTEXITCODE -ne 0) {
        throw "OpenSSL failed with exit code $LASTEXITCODE"
    }
}

Write-Host "Creating a local Waypoint certificate authority..."
Invoke-OpenSsl @("genrsa", "-out", $caKey, "2048")
Invoke-OpenSsl @("req", "-x509", "-new", "-nodes", "-key", $caKey, "-sha256", "-days", "3650", "-subj", "/CN=Waypoint Local CA", "-out", $caCert)

Write-Host "Creating a server certificate for localhost and $lanIp..."
Invoke-OpenSsl @("genrsa", "-out", $serverKey, "2048")
Invoke-OpenSsl @("req", "-new", "-key", $serverKey, "-subj", "/CN=Waypoint WMS", "-out", $csr)

@"
[req]
distinguished_name = req_distinguished_name
[req_distinguished_name]
[v3_req]
subjectAltName = @alt_names
extendedKeyUsage = serverAuth
[alt_names]
DNS.1 = localhost
IP.1 = 127.0.0.1
IP.2 = $lanIp
"@ | Set-Content -LiteralPath $san -Encoding ASCII

Invoke-OpenSsl @("x509", "-req", "-in", $csr, "-CA", $caCert, "-CAkey", $caKey, "-CAcreateserial", "-out", $serverCert, "-days", "825", "-sha256", "-extfile", $san, "-extensions", "v3_req")

Remove-Item $csr, $san, (Join-Path $certDir "transitflow-ca.srl") -Force -ErrorAction SilentlyContinue

Write-Host ""
Write-Host "HTTPS certificates are ready."
Write-Host "  CA certificate:     $caCert"
Write-Host "  Server certificate: $serverCert"
Write-Host "  Private key:        $serverKey"
Write-Host ""
Write-Host "1. Restart the app with: npm start"
Write-Host "2. On this PC, trust the CA once (optional for the browser):"
Write-Host "   certutil -addstore -user Root `"$caCert`""
Write-Host "3. On the phone, install $caCert as a trusted CA certificate."
Write-Host "4. Open https://${lanIp}:3443"
Write-Host ""
Write-Host "Camera scanning, device GPS and full PWA installation now work on the phone."
