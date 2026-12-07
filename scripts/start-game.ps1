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

function Test-GameServer {
  try {
    $res = Invoke-WebRequest -Uri "http://127.0.0.1:$port/" -UseBasicParsing -TimeoutSec 2
    return $res.StatusCode -eq 200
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
if (-not (Test-GameServer)) {
  Write-Host '正在启动服务端...' -ForegroundColor Yellow
  $nodeProc = Start-Process -FilePath 'node' -ArgumentList 'server.js' -NoNewWindow -PassThru
  for ($i = 0; $i -lt 40; $i++) {
    Start-Sleep -Milliseconds 250
    if (Test-GameServer) { break }
  }
}

if (-not (Test-GameServer)) {
  Write-Host '服务启动失败：请检查 3000 端口是否被其它程序占用。' -ForegroundColor Red
  if ($nodeProc) { Stop-Process -Id $nodeProc.Id -Force -ErrorAction SilentlyContinue }
  exit 1
}

if ($Ip) {
  $lanIp = $Ip
} else {
  $options = @(Get-AddressOptions)
  if ($options.Count -eq 0) {
    Write-Host '未检测到局域网 IPv4 地址，只能在本机访问。' -ForegroundColor Yellow
    $lanIp = 'localhost'
  } elseif ($options.Count -eq 1) {
    $lanIp = $options[0].IPAddress
  } else {
    Write-Host '检测到多个可用地址，请选择要发给朋友的那个：' -ForegroundColor Yellow
    for ($i = 0; $i -lt $options.Count; $i++) {
      Write-Host ("  [{0}] {1}  {2}" -f ($i + 1), $options[$i].Alias, $options[$i].IPAddress)
    }
    $answer = Read-Host '输入序号后回车（默认 1）'
    $index = 1
    if ($answer -match '^\s*\d+\s*$') { $index = [int]$answer }
    if ($index -lt 1 -or $index -gt $options.Count) { $index = 1 }
    $lanIp = $options[$index - 1].IPAddress
  }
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
if ($nodeProc) {
  Write-Host ' 按 Ctrl+C 或关闭此窗口即可停止服务。' -ForegroundColor Gray
} else {
  Write-Host ' 检测到服务已在运行；关闭窗口不会停止它。' -ForegroundColor Gray
}
Write-Host ''

if (-not $NoBrowser) {
  Start-Process -FilePath 'explorer.exe' -ArgumentList $lanUrl
}

if ($nodeProc) {
  Wait-Process -Id $nodeProc.Id
} else {
  Read-Host '按回车关闭此窗口' | Out-Null
}
