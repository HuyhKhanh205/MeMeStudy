# Demo MeMeStudy online (máy tính + iPhone qua Safari).
#
# Backend phục vụ luôn bản web ở http://localhost:8080 (web và API cùng một địa chỉ),
# sau đó mở đường hầm miễn phí ở cửa sổ khác:  cloudflared tunnel --url http://localhost:8080
# → link https://....trycloudflare.com dùng trên iPhone / máy khác (hoặc cùng Wi-Fi: http://<IP máy>:8080).
#
# Cách dùng (PowerShell, ở thư mục gốc repo):
#   .\scripts\demo-online.ps1            # build web nếu chưa có, rồi chạy backend
#   .\scripts\demo-online.ps1 -Build     # build lại bản web (sau khi sửa code frontend)
#   .\scripts\demo-online.ps1 -Port 8081 # đổi cổng
#
# Cần: MariaDB đang chạy + backend/db.local.properties; backend đã biên dịch (target/classes + target/cp.txt).
param(
    [switch]$Build,
    [int]$Port = 8080
)
$ErrorActionPreference = 'Stop'

$root = Split-Path -Parent $PSScriptRoot
$fe = Join-Path $root 'frontend'
$be = Join-Path $root 'backend'
$dist = Join-Path $fe 'dist'

if ($Build -or -not (Test-Path (Join-Path $dist 'index.html'))) {
    Write-Host '== Build bản web vào frontend/dist ...' -ForegroundColor Cyan
    Push-Location $fe
    try {
        # Đường dẫn API tương đối: chạy được dưới mọi địa chỉ (localhost, ngrok...)
        $env:EXPO_PUBLIC_API_URL = '/api'
        $env:EXPO_PUBLIC_USE_MOCK = 'false'
        npx expo export --platform web --output-dir dist --clear
        if ($LASTEXITCODE -ne 0) { throw 'Build bản web bị lỗi.' }
    } finally {
        Pop-Location
    }
}

# Cổng đang có backend cũ chạy → backend mới không mở được cổng và app vẫn gọi bản cũ (thiếu API mới)
$busy = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
if ($busy) {
    $old = Get-Process -Id $busy.OwningProcess -ErrorAction SilentlyContinue
    Write-Host "Cổng $Port đang bị chiếm bởi tiến trình $($busy.OwningProcess) ($($old.ProcessName), chạy từ $($old.StartTime))." -ForegroundColor Red
    Write-Host "Đó thường là backend cũ. Tắt nó (Ctrl + C ở cửa sổ cũ, hoặc: Stop-Process -Id $($busy.OwningProcess)) rồi chạy lại script." -ForegroundColor Red
    exit 1
}

$classes = Join-Path $be 'target\classes'
$cpFile = Join-Path $be 'target\cp.txt'
if (-not (Test-Path (Join-Path $classes 'com\memestudy\backend\TomcatServer.class')) -or -not (Test-Path $cpFile)) {
    throw 'Chưa có backend đã biên dịch (backend/target/classes, backend/target/cp.txt). Hãy Build backend một lần trong IntelliJ.'
}

# Chế độ production: bắt buộc có database, không nhận token giả, khoá JWT riêng.
# Khoá JWT sinh ngẫu nhiên mỗi lần chạy → khởi động lại backend thì mọi người đăng nhập lại.
$env:APP_ENV = 'production'
$env:WEB_DIR = $dist
$env:PORT = "$Port"
if (-not $env:JWT_SECRET) {
    $bytes = New-Object byte[] 48
    [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
    $env:JWT_SECRET = [Convert]::ToBase64String($bytes)
}

$cp = "$classes;" + (Get-Content $cpFile -Raw).Trim()
Write-Host ''
Write-Host "== App web + API: http://localhost:$Port" -ForegroundColor Green
Write-Host "== Mở cửa sổ PowerShell khác và chạy:  cloudflared tunnel --url http://localhost:$Port" -ForegroundColor Yellow
Write-Host '   rồi mở link https://....trycloudflare.com trên iPhone (Safari) hoặc máy khác.'
Write-Host "   Cùng Wi-Fi thì mở thẳng: http://<IP máy tính>:$Port (xem IP bằng ipconfig)."

Write-Host '   Dừng: Ctrl + C.'
Write-Host ''
Push-Location $be
try {
    java "-Dfile.encoding=UTF-8" -cp $cp com.memestudy.backend.TomcatServer
} finally {
    Pop-Location
}
