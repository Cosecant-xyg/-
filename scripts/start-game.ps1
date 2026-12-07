param(
  [switch]$NoBrowser,
  [string]$Ip = ''
)

$ErrorActionPreference = 'Stop'
try {
  [Console]::OutputEncoding = [System.Text.UTF8Encoding]::new()
  $OutputEncoding = [System.Text.UTF8Encoding]::new()
} catch {}

$repoRoot = Split-Path -Parent $PSScriptRoot
$gameDir = Join-Path $repoRoot 'MFL-html-main'
$port = 3000

function Test-GamePort {
  try {
    $client = New-Object System.Net.Sockets.TcpClient
    $result = $client.BeginConnect('127.0.0.1', $port, $null, $null)
    if (-not $result.AsyncWaitHandle.WaitOne(300)) {
      $client.Close()
      return $false
    }
    $client.EndConnect($result)
    $client.Close()
    return $true
  } catch {
    return $false
  }
}

function Get-AddressOptions {
  $seen = @{}
  $list = New-Object System.Collections.ArrayList
  Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue | ForEach-Object {
    $addr = $_.IPAddress
    if ($addr -eq '127.0.0.1') { return }
    if ($addr -like '169.254.*') { return }
    if ($addr -like '198.18.*' -or $addr -like '198.19.*') { return }
    if ($seen.ContainsKey($addr)) { return }
    $seen[$addr] = $true
    [void]$list.Add([pscustomobject]@{ Alias = $_.InterfaceAlias; IPAddress = $addr })
  }
  return @($list | Sort-Object @{ Expression = {
        if ($_.Alias -match 'Radmin') { 0 }
        elseif ($_.IPAddress -like '192.168.*') { 1 }
        elseif ($_.IPAddress -like '10.*') { 2 }
        elseif ($_.IPAddress -match '^172\.(1[6-9]|2[0-9]|3[01])\.') { 3 }
        else { 4 }
      } })
}

function Enable-RadminProxyBypass {
  $key = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Internet Settings'
  $current = (Get-ItemProperty -Path $key -Name ProxyOverride -ErrorAction SilentlyContinue).ProxyOverride
  if ($null -eq $current) { $current = '' }
  $parts = @($current -split ';' | ForEach-Object { $_.Trim() } | Where-Object { $_ })
  if ($parts | Where-Object { $_ -match '^26\.' }) { return $false }
  $parts += '26.*'
  Set-ItemProperty -Path $key -Name ProxyOverride -Value (($parts -join ';') + ';')
  $signature = '[DllImport("wininet.dll", SetLastError = true)] public static extern bool InternetSetOption(IntPtr hInternet, int dwOption, IntPtr lpBuffer, int dwBufferLength);'
  try {
    $winInet = Add-Type -MemberDefinition $signature -Name 'WinInetProxy' -Namespace 'DdzNative' -PassThru
  } catch {
    $winInet = [DdzNative.WinInetProxy]
  }
  [void]$winInet::InternetSetOption([IntPtr]::Zero, 39, [IntPtr]::Zero, 0)
  [void]$winInet::InternetSetOption([IntPtr]::Zero, 37, [IntPtr]::Zero, 0)
  return $true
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

$nodeProc = $null
if (Test-GamePort) {
  Write-Host '检测到 3000 端口已有服务在运行，直接使用。' -ForegroundColor Yellow
} else {
  Write-Host '正在启动服务端...' -ForegroundColor Yellow
  $nodeProc = Start-Process -FilePath 'node' -ArgumentList 'server.js' -NoNewWindow -PassThru
  for ($i = 0; $i -lt 50; $i++) {
    Start-Sleep -Milliseconds 200
    if (Test-GamePort) { break }
    if ($nodeProc.HasExited) { break }
  }
}

if (-not (Test-GamePort)) {
  Write-Host '服务启动失败：3000 端口未就绪。' -ForegroundColor Red
  if ($nodeProc -and $nodeProc.HasExited) {
    Write-Host "Node 已退出，退出码：$($nodeProc.ExitCode)" -ForegroundColor Red
  }
  if ($nodeProc -and -not $nodeProc.HasExited) {
    Stop-Process -Id $nodeProc.Id -Force -ErrorAction SilentlyContinue
  }
  Write-Host '请检查是否有其它程序占用 3000 端口后重试。' -ForegroundColor Red
  exit 1
}

$options = @(Get-AddressOptions)
if ($Ip) {
  $lanIp = $Ip
} elseif ($options.Count -gt 0) {
  $lanIp = $options[0].IPAddress
} else {
  $lanIp = 'localhost'
}

$lanUrl = "http://${lanIp}:$port/"

Write-Host ''
Write-Host '============================================' -ForegroundColor Green
Write-Host ' 斗地主局域网服务已启动' -ForegroundColor Green
Write-Host " 本机访问：  http://localhost:$port/" -ForegroundColor Green
Write-Host " 发给朋友：  $lanUrl" -ForegroundColor Green
if ($options.Count -gt 1) {
  Write-Host ' 其它可用地址：' -ForegroundColor DarkGray
  foreach ($item in $options | Where-Object { $_.IPAddress -ne $lanIp }) {
    Write-Host ("   - {0}  http://{1}:{2}/" -f $item.Alias, $item.IPAddress, $port) -ForegroundColor DarkGray
  }
}
Write-Host '============================================' -ForegroundColor Green
Write-Host ' 进入页面后点「创建 / 加入」，' -ForegroundColor Gray
Write-Host ' 再点右上角「复制邀请链接」发给朋友（链接自带房间码）。' -ForegroundColor Gray
if ($nodeProc) {
  Write-Host ' 按 Ctrl+C 或关闭此窗口即可停止服务。' -ForegroundColor Gray
} else {
  Write-Host ' 该服务不是本窗口启动的，关闭窗口不会停止它。' -ForegroundColor Gray
}
Write-Host ''

try {
  if (Enable-RadminProxyBypass) {
    Write-Host '已将 26.* 加入系统代理绕过列表（Radmin 网段）。' -ForegroundColor Yellow
  }
} catch {
  Write-Host "自动配置代理绕过失败：$($_.Exception.Message)" -ForegroundColor Yellow
  Write-Host '请在代理软件（Clash 等）的绕过列表手动加入 26.*' -ForegroundColor Yellow
}

if (-not $NoBrowser) {
  try {
    Start-Process $lanUrl
  } catch {
    Start-Process -FilePath 'explorer.exe' -ArgumentList $lanUrl
  }
}

if ($nodeProc) {
  Wait-Process -Id $nodeProc.Id
}
