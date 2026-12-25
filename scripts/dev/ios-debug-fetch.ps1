# 等 iOS Debug（dev build）在 GitHub 云端构建完成，并把未签名 IPA 自动下载到本地。
#
# 用法：
#   .\scripts\dev\ios-debug-fetch.ps1              # 等最近一次运行结束后下载
#   .\scripts\dev\ios-debug-fetch.ps1 -Trigger      # 先手动触发一次，再等它
#   .\scripts\dev\ios-debug-fetch.ps1 -Trigger -MetroHost 192.168.0.3
#   .\scripts\dev\ios-debug-fetch.ps1 -WaitMinutes 90
#
# 认证：优先环境变量 GH_TOKEN / GITHUB_TOKEN，否则用 git 凭据管理器里已登录的
# GitHub 凭据（git credential fill），不需要额外装 gh CLI。
#
# 产物目录：<仓库>\.artifacts\ios-debug\<run>-<sha>\（已在 .gitignore 里忽略，不入库）
# 注意：产物是**未签名** IPA，iOS 不能直接安装，需要用万能签 + 自有证书重签后再装。
# 包内 ip.txt 已由 workflow 写成 -MetroHost 指定的地址，装好打开即可连 Metro。

[CmdletBinding()]
param(
  [switch]$Trigger,
  [int]$WaitMinutes = 90,
  [string]$Repo = 'Daizhouhui/Kissly',
  [string]$Ref = 'dev',
  [string]$WorkflowFile = 'ios-debug.yml',
  [string]$MetroHost = ''
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

function Get-GitHubToken {
  if ($env:GH_TOKEN) { return $env:GH_TOKEN }
  if ($env:GITHUB_TOKEN) { return $env:GITHUB_TOKEN }
  $env:GIT_TERMINAL_PROMPT = '0'
  $raw = "protocol=https`nhost=github.com`n`n" | git credential fill 2>$null
  if ($LASTEXITCODE -ne 0) { throw '没有可用的 GitHub 凭据（git credential fill 失败），请设置 GH_TOKEN' }
  $line = $raw | Where-Object { $_ -like 'password=*' } | Select-Object -First 1
  if (-not $line) { throw 'git 凭据里没有 password/token' }
  return ($line -replace '^password=', '')
}

$token = Get-GitHubToken
$headers = @{
  Authorization          = "Bearer $token"
  Accept                 = 'application/vnd.github+json'
  'X-GitHub-Api-Version' = '2022-11-28'
  'User-Agent'           = 'kissly-ios-debug-fetch'
}
$api = "https://api.github.com/repos/$Repo"

$startedAt = (Get-Date).ToUniversalTime()

if ($Trigger) {
  Write-Host '触发 iOS Debug 构建…'
  $payload = @{ ref = $Ref }
  if ($MetroHost) { $payload.inputs = @{ metro_host = $MetroHost } }
  $body = $payload | ConvertTo-Json -Depth 5
  Invoke-RestMethod -Method Post -Uri "$api/actions/workflows/$WorkflowFile/dispatches" -Headers $headers -Body $body -ContentType 'application/json' | Out-Null
  Write-Host "已触发（metro_host=$($MetroHost ? $MetroHost : 'workflow 默认值')），等待 workflow 出现…"
  Start-Sleep -Seconds 8
}

# 找到目标 run：本文件最近一次运行
function Get-LatestRun {
  $runs = Invoke-RestMethod -Uri "$api/actions/workflows/$WorkflowFile/runs?per_page=10" -Headers $headers
  if (-not $runs.workflow_runs -or $runs.workflow_runs.Count -eq 0) { return $null }
  return $runs.workflow_runs | Sort-Object created_at -Descending | Select-Object -First 1
}

$run = $null
for ($i = 0; $i -lt 20; $i++) {
  $run = Get-LatestRun
  if ($run) { break }
  Start-Sleep -Seconds 10
}
if (-not $run) { throw '没有找到 ios-debug 的运行记录（workflow 是否已推送到默认分支？）' }

$runUrl = "https://github.com/$Repo/actions/runs/$($run.id)"
Write-Host "目标运行 #$($run.run_number)  status=$($run.status)  $runUrl"

$deadline = (Get-Date).AddMinutes($WaitMinutes)
while ($run.status -ne 'completed') {
  if ((Get-Date) -gt $deadline) {
    throw "等待超时（$WaitMinutes 分钟），运行仍在 $($run.status)。可在 $runUrl 查看进度"
  }
  Start-Sleep -Seconds 30
  $run = Invoke-RestMethod -Uri "$api/actions/runs/$($run.id)" -Headers $headers
  Write-Host ("[{0}] status={1} conclusion={2}" -f (Get-Date -Format HH:mm:ss), $run.status, $run.conclusion)
}

if ($run.conclusion -ne 'success') {
  throw "构建未成功：conclusion=$($run.conclusion)  $runUrl"
}

Write-Host '构建完成，开始下载产物…'
$artifacts = Invoke-RestMethod -Uri "$api/actions/runs/$($run.id)/artifacts" -Headers $headers
$artifact = $artifacts.artifacts | Where-Object { $_.name -eq 'kissly-ios-debug' } | Select-Object -First 1
if (-not $artifact) { throw "这次运行没有 kissly-ios-debug 产物：$runUrl" }

$sha = if ($run.head_sha) { $run.head_sha.Substring(0, 7) } else { 'unknown' }
$repoRoot = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
$outDir = Join-Path $repoRoot (".artifacts\ios-debug\{0}-{1}" -f $run.run_number, $sha)
New-Item -ItemType Directory -Path $outDir -Force | Out-Null
$zipPath = Join-Path $outDir 'kissly-ios-debug.zip'

Invoke-WebRequest -Uri "$api/actions/artifacts/$($artifact.id)/zip" -Headers $headers -OutFile $zipPath
Expand-Archive -Path $zipPath -DestinationPath $outDir -Force
Remove-Item $zipPath -Force

$ipa = Get-ChildItem $outDir -Recurse -Filter *.ipa | Select-Object -First 1
if (-not $ipa) { throw "解压后没有找到 .ipa：$outDir" }

Write-Host ''
Write-Host "IPA: $($ipa.FullName)"
Write-Host "大小: $([math]::Round($ipa.Length / 1MB, 1)) MB"
Write-Host "运行页: $runUrl"
Write-Host ''
Write-Host '下一步：未签名 IPA 不能直接安装，用你现有的签名方式（万能签 + 自有证书）重签后再装。'
Write-Host '包内 ip.txt 已指向开发机 Metro 地址，装好打开就会自动拉 bundle，不用再手动填。'
Write-Host '换网络后重新跑本脚本并带 -MetroHost <新IP>，用新包重签。'
Write-Host ''
Write-Host ($ipa.FullName)