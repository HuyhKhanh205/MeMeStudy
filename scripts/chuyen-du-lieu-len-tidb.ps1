# Chép toàn bộ dữ liệu MariaDB ở máy (tài khoản, đề, câu hỏi, bài làm, lớp...) lên TiDB Cloud.
#
# Cách dùng (PowerShell, ở thư mục gốc repo):
#   .\scripts\chuyen-du-lieu-len-tidb.ps1 -TidbHost gateway01.ap-southeast-1.prod.aws.tidbcloud.com -TidbUser 'xxxxxxxx.root'
#   → script hỏi mật khẩu TiDB (không hiện, không lưu). Có thể đặt sẵn biến môi trường TIDB_PASSWORD.
#
# Tuỳ chọn:
#   -TidbDatabase memestudy      database đích trên TiDB (mặc định memestudy; tự tạo nếu chưa có)
#   -SourceDatabase memestudy    database nguồn ở máy (mặc định memestudy)
#   -Force                       ghi đè khi database đích đã có bảng (XOÁ dữ liệu đang có ở đích)
#   -NoTls -TidbPort 4000        chỉ dùng khi thử với TiDB chạy ở máy (Docker); TiDB Cloud bắt buộc TLS
#
# Mật khẩu MariaDB nguồn đọc từ backend/db.local.properties (db.password=...), không in ra màn hình.
# Kết nối TiDB Cloud dùng TLS và kiểm tra chứng chỉ máy chủ (--ssl-verify-server-cert).
# Chỉ ĐỌC database nguồn. File dump tạm (có mật khẩu đã mã hoá BCrypt) bị xoá khi xong.
param(
    [Parameter(Mandatory = $true)][string]$TidbHost,
    [Parameter(Mandatory = $true)][string]$TidbUser,
    [int]$TidbPort = 4000,
    [string]$TidbDatabase = 'memestudy',
    [string]$SourceDatabase = 'memestudy',
    [string]$SourceHost = 'localhost',
    [int]$SourcePort = 3306,
    [string]$SourceUser = 'root',
    [switch]$Force,
    [switch]$NoTls
)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot

# ---------- Công cụ MariaDB (mariadb-dump + mysql) ----------
$bin = Get-ChildItem 'C:\Program Files\MariaDB*\bin' -Directory -ErrorAction SilentlyContinue |
    Sort-Object FullName -Descending | Select-Object -First 1
if (-not $bin) { throw 'Không tìm thấy thư mục C:\Program Files\MariaDB*\bin (cần mariadb-dump.exe và mysql.exe).' }
$dumpExe = Join-Path $bin.FullName 'mariadb-dump.exe'
$mysqlExe = Join-Path $bin.FullName 'mysql.exe'

# ---------- Mật khẩu ----------
$props = Join-Path $root 'backend\db.local.properties'
$srcPass = ''
if (Test-Path $props) {
    $line = Get-Content $props -Encoding UTF8 | Where-Object { $_ -match '^\s*db\.password\s*=' } | Select-Object -First 1
    if ($line) { $srcPass = ($line -split '=', 2)[1].Trim() }
}
$dstPass = $env:TIDB_PASSWORD
if ($null -eq $dstPass) {
    $sec = Read-Host -AsSecureString "Mật khẩu TiDB của $TidbUser"
    $dstPass = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($sec))
}

$tlsArgs = @()
# TLS 1.2: mysql.exe của MariaDB trên Windows (Schannel) lỗi SEC_E_DECRYPT_FAILURE khi bắt tay TLS 1.3 với TiDB Cloud
if (-not $NoTls) { $tlsArgs = @('--ssl', '--ssl-verify-server-cert', '--tls-version=TLSv1.2') }

# Mật khẩu đưa cho mysql / mariadb-dump qua file tuỳ chọn tạm (không lộ trên dòng lệnh; mysql còn TẮT kiểm tra
# chứng chỉ TLS nếu mật khẩu chỉ nằm ở biến môi trường MYSQL_PWD). File bị xoá ngay sau mỗi lần gọi.
function New-OptFile([string]$user, [string]$pass) {
    $f = Join-Path ([IO.Path]::GetTempPath()) ("memestudy-my-{0}.cnf" -f [Guid]::NewGuid().ToString('N'))
    $esc = { param($v) '"' + ($v -replace '\\', '\\' -replace '"', '\"') + '"' }
    $txt = "[client]`nuser=" + (& $esc $user) + "`npassword=" + (& $esc $pass) + "`n"
    [IO.File]::WriteAllText($f, $txt, (New-Object Text.UTF8Encoding($false)))
    return $f
}
function Invoke-Native([string]$exe, [string]$user, [string]$pass, [string[]]$arguments) {
    $opt = New-OptFile $user $pass
    $errFile = "$opt.err"
    try {
        $ErrorActionPreference = 'Continue'
        $out = & $exe "--defaults-extra-file=$opt" @arguments 2> $errFile
        $code = $LASTEXITCODE
        $err = (Get-Content $errFile -ErrorAction SilentlyContinue | Where-Object { $_ -notmatch '^\s*WARNING:' }) -join "`n"
        if ($code -ne 0) { throw "$([IO.Path]::GetFileName($exe)) lỗi (mã $code): $err" }
        return $out
    } finally {
        Remove-Item $opt, $errFile -Force -ErrorAction SilentlyContinue
    }
}
function Invoke-Tidb([string]$query, [string]$db = '') {
    $a = @("--host=$TidbHost", "--port=$TidbPort", '--default-character-set=utf8mb4', '-N', '-B') + $tlsArgs
    if ($db) { $a += $db }
    return Invoke-Native $mysqlExe $TidbUser $dstPass ($a + @('-e', $query))
}
function Invoke-Source([string]$query) {
    return Invoke-Native $mysqlExe $SourceUser $srcPass @("--host=$SourceHost", "--port=$SourcePort", '-N', '-B', $SourceDatabase, '-e', $query)
}
function Get-Counts([scriptblock]$run, [string[]]$tables) {
    $h = @{}
    foreach ($t in $tables) { $h[$t] = [int](& $run "SELECT COUNT(*) FROM ``$t``") }
    return $h
}

# ---------- 1. Kiểm tra hai đầu ----------
Write-Host "== Nguồn: $SourceDatabase @ ${SourceHost}:$SourcePort" -ForegroundColor Cyan
$tables = @(Invoke-Source "SELECT table_name FROM information_schema.tables WHERE table_schema = DATABASE() AND table_type = 'BASE TABLE' AND table_name NOT LIKE 'zz_test_%' ORDER BY table_name")
if ($tables.Count -eq 0) { throw "Database nguồn '$SourceDatabase' không có bảng." }
Write-Host ("   {0} bảng" -f $tables.Count)

Write-Host "== Đích: $TidbDatabase @ ${TidbHost}:$TidbPort" -ForegroundColor Cyan
$ver = Invoke-Tidb 'SELECT VERSION()'
Write-Host "   $ver"
Invoke-Tidb "CREATE DATABASE IF NOT EXISTS ``$TidbDatabase`` DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci" | Out-Null
$existing = [int](Invoke-Tidb "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = '$TidbDatabase'")
if ($existing -gt 0 -and -not $Force) {
    throw "Database đích '$TidbDatabase' đã có $existing bảng. Chạy lại với -Force để GHI ĐÈ (dữ liệu đang có ở đích sẽ mất)."
}

# ---------- 2. Dump nguồn (chỉ đọc, một transaction nhất quán) ----------
$tmp = Join-Path ([IO.Path]::GetTempPath()) ("memestudy-tidb-{0}.sql" -f [Guid]::NewGuid().ToString('N'))
try {
    Write-Host '== Xuất dữ liệu từ MariaDB ...' -ForegroundColor Cyan
    $dumpArgs = @("--host=$SourceHost", "--port=$SourcePort",
        '--single-transaction', '--skip-lock-tables', '--skip-add-locks', '--no-tablespaces', '--skip-triggers',
        '--skip-comments', '--hex-blob', '--complete-insert', '--default-character-set=utf8mb4',
        '--net-buffer-length=1000000', "--result-file=$tmp", $SourceDatabase) + $tables
    Invoke-Native $dumpExe $SourceUser $srcPass $dumpArgs | Out-Null

    # ---------- 3. Sửa cú pháp riêng của MariaDB mà TiDB không hiểu ----------
    $sql = [IO.File]::ReadAllText($tmp, [Text.Encoding]::UTF8)
    $sql = [regex]::Replace($sql, '(?m)^/\*M!.*$\r?\n?', '')                    # dòng /*M!... (sandbox mode, note_verbosity)
    $sql = [regex]::Replace($sql, 'utf8mb4_uca1400_[a-z_]+', 'utf8mb4_unicode_ci') # collation mặc định của MariaDB 11+
    $sql = [regex]::Replace($sql, '\buca1400_[a-z_]+', 'utf8mb4_unicode_ci')
    [IO.File]::WriteAllText($tmp, $sql, (New-Object Text.UTF8Encoding($false)))
    Write-Host ("   {0:N0} KB" -f ((Get-Item $tmp).Length / 1KB))

    # ---------- 4. Nạp vào TiDB ----------
    Write-Host '== Nạp vào TiDB (có thể mất vài phút) ...' -ForegroundColor Cyan
    $src = $tmp.Replace('\', '/')
    Invoke-Tidb "SET FOREIGN_KEY_CHECKS = 0; source $src; SET FOREIGN_KEY_CHECKS = 1;" $TidbDatabase | Out-Null

    # ---------- 5. Đối chiếu số dòng ----------
    Write-Host '== Đối chiếu số dòng từng bảng' -ForegroundColor Cyan
    $a = Get-Counts { param($q) Invoke-Source $q } $tables
    $b = Get-Counts { param($q) Invoke-Tidb $q $TidbDatabase } $tables
    $bad = 0
    foreach ($t in $tables) {
        $ok = $a[$t] -eq $b[$t]
        if (-not $ok) { $bad++ }
        Write-Host ("   {0,-24} {1,6} → {2,6}  {3}" -f $t, $a[$t], $b[$t], $(if ($ok) { 'OK' } else { 'LỆCH' })) -ForegroundColor $(if ($ok) { 'Gray' } else { 'Red' })
    }
    if ($bad -gt 0) { throw "$bad bảng lệch số dòng." }
    Write-Host "== Xong: $($tables.Count) bảng đã chép lên TiDB, số dòng khớp." -ForegroundColor Green
} finally {
    Remove-Item $tmp -Force -ErrorAction SilentlyContinue
}
