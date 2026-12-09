param(
  [switch]$NoBrowser,
  [int]$Port = 18080,
  [string]$Ip = '',
  [string]$PublicIp = ''
)

$ErrorActionPreference = 'Stop'
try {
  [Console]::OutputEncoding = [System.Text.UTF8Encoding]::new()
  $OutputEncoding = [System.Text.UTF8Encoding]::new()
} catch {}
try {
  [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
} catch {}

$repoRoot = Split-Path -Parent $PSScriptRoot
$gameDir = Join-Path $repoRoot 'MFL-html-main'
$port = $Port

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
        if ($_.IPAddress -like '192.168.*') { 0 }
        elseif ($_.IPAddress -like '10.*') { 1 }
        elseif ($_.IPAddress -match '^172\.(1[6-9]|2[0-9]|3[01])\.') { 2 }
        elseif ($_.IPAddress -like '100.*') { 3 }
        else { 4 }
      } })
}

function Get-PublicIp {
  $urls = @(
    'https://myip.ipip.net',
    'https://api.ipify.org',
    'https://ifconfig.me/ip',
    'https://ipinfo.io/ip'
  )
  foreach ($url in $urls) {
    try {
      $request = [System.Net.WebRequest]::Create($url)
      $request.Proxy = $null
      $request.Timeout = 5000
      $response = $request.GetResponse()
      try {
        $reader = New-Object System.IO.StreamReader($response.GetResponseStream())
        $text = $reader.ReadToEnd()
      } finally {
        $response.Close()
      }
      if ($text -match '(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})') {
        $candidate = $matches[1]
        if ($candidate -notmatch '^(10\.|127\.|169\.254\.|192\.168\.|172\.(1[6-9]|2[0-9]|3[01])\.)') {
          return $candidate
        }
      }
    } catch {}
  }
  return ''
}

function Ensure-FirewallRule {
  $name = "DDZ 斗地主端口 $port (TCP-In)"
  try {
    $existing = Get-NetFirewallRule -DisplayName $name -ErrorAction SilentlyContinue
    if ($existing) { return 'exists' }
    New-NetFirewallRule -DisplayName $name -Direction Inbound -Action Allow -Protocol TCP -LocalPort $port -Profile Any -ErrorAction Stop | Out-Null
    return 'created'
  } catch {
    return 'failed'
  }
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
$env:PORT = "$port"

$nodeProc = $null
if (Test-GamePort) {
  Write-Host "检测到 $port 端口已有服务在运行，直接使用。" -ForegroundColor Yellow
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
  Write-Host "服务启动失败：$port 端口未就绪。" -ForegroundColor Red
  if ($nodeProc -and $nodeProc.HasExited) {
    Write-Host "Node 已退出，退出码：$($nodeProc.ExitCode)" -ForegroundColor Red
  }
  if ($nodeProc -and -not $nodeProc.HasExited) {
    Stop-Process -Id $nodeProc.Id -Force -ErrorAction SilentlyContinue
  }
  Write-Host "请检查是否有其它程序占用 $port 端口后重试。" -ForegroundColor Red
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

if ($PublicIp) {
  $publicIp = $PublicIp
} else {
  Write-Host '正在检测公网 IP...' -ForegroundColor DarkGray
  $publicIp = Get-PublicIp
}

if ($publicIp) {
  $friendUrl = "http://${publicIp}:$port/"
} else {
  $friendUrl = ''
}

Write-Host ''
Write-Host '============================================' -ForegroundColor Green
Write-Host ' 斗地主联机服务已启动' -ForegroundColor Green
Write-Host " 本机访问：  http://localhost:$port/" -ForegroundColor Green
if ($friendUrl) {
  Write-Host " 发给朋友：  $friendUrl" -ForegroundColor Green
  Write-Host " 端口映射：  公网 $port -> $lanIp`:$port（需在路由器设置）" -ForegroundColor DarkGray
} else {
  Write-Host ' 未检测到公网 IP：目前只能局域网访问。' -ForegroundColor Yellow
  Write-Host ' 请确认路由器已做端口转发，或重新运行并指定 -PublicIp 你的公网IP' -ForegroundColor Yellow
}
if ($options.Count -gt 0) {
  Write-Host ' 局域网地址：' -ForegroundColor DarkGray
  foreach ($item in $options) {
    Write-Host ("   - {0}  http://{1}:{2}/" -f $item.Alias, $item.IPAddress, $port) -ForegroundColor DarkGray
  }
}
Write-Host '============================================' -ForegroundColor Green
Write-Host ' 进入页面后点「创建 / 加入」，' -ForegroundColor Gray
Write-Host ' 再点右上角「复制邀请链接」发给朋友（链接自带公网地址和房间码）。' -ForegroundColor Gray
if ($nodeProc) {
  Write-Host ' 按 Ctrl+C 或关闭此窗口即可停止服务。' -ForegroundColor Gray
} else {
  Write-Host ' 该服务不是本窗口启动的，关闭窗口不会停止它。' -ForegroundColor Gray
}
Write-Host ''

$firewall = Ensure-FirewallRule
if ($firewall -eq 'created') {
  Write-Host "已添加 Windows 防火墙入站规则（TCP $port）。" -ForegroundColor Yellow
} elseif ($firewall -eq 'failed') {
  Write-Host '未能自动添加防火墙规则（需要管理员权限）。' -ForegroundColor Yellow
  Write-Host '请以管理员身份运行 PowerShell 执行：' -ForegroundColor Yellow
  Write-Host "  New-NetFirewallRule -DisplayName 'DDZ 斗地主端口 $port (TCP-In)' -Direction Inbound -Action Allow -Protocol TCP -LocalPort $port" -ForegroundColor Yellow
}

if ($friendUrl) {
  Write-Host ' 提示：公网 IP 可能随拨号变化，IP 变了需要把新地址重新发给朋友。' -ForegroundColor DarkGray
  Write-Host ' 长期使用可在路由器/电脑上配置 DDNS（如腾讯云 DNSPod）。' -ForegroundColor DarkGray
  Write-Host ''
}

if (-not $NoBrowser) {
  $openUrl = $lanUrl
  if ($friendUrl) {
    $encoded = [uri]::EscapeDataString($friendUrl)
    $openUrl = "http://localhost:$port/?shareBase=$encoded"
  }
  try {
    Start-Process $openUrl
  } catch {
    Start-Process -FilePath 'explorer.exe' -ArgumentList $openUrl
  }
}

if ($nodeProc) {
  Wait-Process -Id $nodeProc.Id
}
