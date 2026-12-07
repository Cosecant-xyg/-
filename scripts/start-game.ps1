param(
  [switch]$NoBrowser
)

$ErrorActionPreference = 'Stop'
try {
  [Console]::OutputEncoding = [System.Text.UTF8Encoding]::new()
  $OutputEncoding = [System.Text.UTF8Encoding]::new()
} catch {}

$repoRoot = Split-Path -Parent $PSScriptRoot
$gameDir = Join-Path $repoRoot 'MFL-html-main'
$port = 3000

function Test-GameServer {
  try {
    $res = Invoke-WebRequest -Uri "http://127.0.0.1:$port/" -UseBasicParsing -TimeoutSec 2
    return $res.StatusCode -eq 200
  } catch {
    return $false
  }
}

function Get-LanIp {
  $candidates = Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue | Where-Object {
    $_.IPAddress -notlike '127.*' -and
    $_.IPAddress -notlike '169.254.*' -and
    $_.IPAddress -notlike '198.18.*' -and
    $_.IPAddress -notlike '198.19.*' -and
    $_.InterfaceAlias -notmatch 'Meta|Radmin|VMware|VirtualBox|Loopback|Bluetooth|vEthernet|TAP|Tailscale|ZeroTier|WireGuard'
  }
  $ordered = $candidates | Sort-Object @{ Expression = {
      if ($_.IPAddress -like '192.168.*') { 0 }
      elseif ($_.IPAddress -like '10.*') { 1 }
      elseif ($_.IPAddress -match '^172\.(1[6-9]|2[0-9]|3[01])\.') { 2 }
      else { 3 }
    } }
  return ($ordered | Select-Object -First 1).IPAddress
}

if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
  $defaultNode = 'C:\Program Files\nodejs\node.exe'
  if (Test-Path $defaultNode) { $env:PATH = "C:\Program Files\nodejs;$env:PATH" }
}
if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
  Write-Host '未找到 Node.js，请先安装 Node.js 18+：https://nodejs.org/' -ForegroundColor Red
  exit 1
}

if (-not (Test-Path $gameDir)) {
  Write-Host "未找到主程序目录：$gameDir" -ForegroundColor Red
  exit 1
}

Set-Location -LiteralPath $gameDir

$started = $false
if (-not (Test-GameServer)) {
  Write-Host '正在启动服务端...' -ForegroundColor Yellow
  Start-Process -FilePath 'node' -ArgumentList 'server.js' -NoNewWindow
  for ($i = 0; $i -lt 40; $i++) {
    Start-Sleep -Milliseconds 250
    if (Test-GameServer) { $started = $true; break }
  }
}

if (-not (Test-GameServer)) {
  Write-Host '服务启动失败：请检查 3000 端口是否被其它程序占用。' -ForegroundColor Red
  exit 1
}

$lanIp = Get-LanIp
if (-not $lanIp) {
  Write-Host '未检测到局域网 IPv4 地址，只能在本机访问。' -ForegroundColor Yellow
  $lanIp = 'localhost'
}
$lanUrl = "http://${lanIp}:$port/"

Write-Host ''
Write-Host '============================================' -ForegroundColor Green
Write-Host ' 斗地主局域网服务已启动' -ForegroundColor Green
Write-Host " 本机访问：  http://localhost:$port/" -ForegroundColor Green
Write-Host " 发给朋友：  $lanUrl" -ForegroundColor Green
Write-Host '============================================' -ForegroundColor Green
Write-Host ' 进入页面后点「创建 / 加入」，' -ForegroundColor Gray
Write-Host ' 再点右上角「复制邀请链接」发给朋友（链接自带房间码）。' -ForegroundColor Gray
if ($started) {
  Write-Host ' 关闭此窗口即可停止服务。' -ForegroundColor Gray
} else {
  Write-Host ' 检测到服务已在运行；关闭窗口不会停止它。' -ForegroundColor Gray
}
Write-Host ''

if (-not $NoBrowser) {
  Start-Process $lanUrl
}

while ($true) { Start-Sleep -Seconds 3600 }
