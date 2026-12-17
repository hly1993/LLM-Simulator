# T5 审阅：服务端 LLM 层 live 冒烟（本地假上游，不访问外网）
# 覆盖：health live 模式 / simulate / suggest / 限流 / 413 / 超时 / Authorization / prompt 包裹 / 日志脱敏
# 用法：pwsh -File .superpowers/sdd/agent-internals-v2/verify/t5-live-smoke.ps1
$ErrorActionPreference = 'Stop'
$repo = 'D:\LLM模拟器'
$logDir = Join-Path $repo '.superpowers\sdd\agent-internals-v2\logs'
$mockPort = 8794
$serverPort = 8795
$timeoutPort = 8796
$fakeKey = 'sk-test-live-t5-token-0123456789'

$mockOut = Join-Path $logDir 't5-smoke-mock.log'
$mockErr = Join-Path $logDir 't5-smoke-mock.err.log'
$srvOut = Join-Path $logDir 't5-smoke-server.log'
$srvErr = Join-Path $logDir 't5-smoke-server.err.log'
$slowOut = Join-Path $logDir 't5-smoke-slow-server.log'
$slowErr = Join-Path $logDir 't5-smoke-slow-server.err.log'
Remove-Item $mockOut, $mockErr, $srvOut, $srvErr, $slowOut, $slowErr -ErrorAction SilentlyContinue

function Wait-Health([int]$port, [int]$attempts = 60) {
  for ($i = 0; $i -lt $attempts; $i += 1) {
    try {
      $r = Invoke-WebRequest -Uri "http://127.0.0.1:$port/api/health" -SkipHttpErrorCheck -TimeoutSec 2
      if ($r.StatusCode -eq 200) { return $true }
    } catch { }
    Start-Sleep -Milliseconds 150
  }
  return $false
}

function Post-Json([int]$port, [string]$path, [string]$body) {
  return Invoke-WebRequest -Uri "http://127.0.0.1:$port$path" -Method Post -ContentType 'application/json' -Body $body -SkipHttpErrorCheck -TimeoutSec 20
}

$fixtures = @'
'@

$mock = $null
$srv = $null
$slow = $null
try {
  $mock = Start-Process -FilePath 'node' -ArgumentList @((Join-Path $repo '.superpowers\sdd\agent-internals-v2\verify\t5-mock-upstream.mjs'), $mockPort) -PassThru -RedirectStandardOutput $mockOut -RedirectStandardError $mockErr -WindowStyle Hidden
  Start-Sleep -Milliseconds 600

  $env:PORT = $serverPort
  $env:HOST = '127.0.0.1'
  $env:LLM_BASE_URL = "http://127.0.0.1:$mockPort/v1"
  $env:LLM_API_KEY = $fakeKey
  $env:LLM_MODEL = 'mock-model'
  $env:LLM_TIMEOUT_MS = '4000'
  $env:LLM_MAX_RETRIES = '1'
  $env:RATE_LIMIT_MAX = '3'
  $env:RATE_LIMIT_WINDOW_MS = '60000'
  $env:LOG_LEVEL = 'debug'
  $srv = Start-Process -FilePath 'node' -ArgumentList @('--import', 'tsx', 'server/index.ts') -WorkingDirectory $repo -PassThru -RedirectStandardOutput $srvOut -RedirectStandardError $srvErr -WindowStyle Hidden
  $ok = Wait-Health $serverPort
  Write-Host "SERVER_READY=$ok"

  # 1) health（live）
  $health = Invoke-WebRequest -Uri "http://127.0.0.1:$serverPort/api/health" -SkipHttpErrorCheck
  $healthBody = $health.Content
  Write-Host "HEALTH_STATUS=$($health.StatusCode)"
  Write-Host "HEALTH_BODY=$healthBody"
  Write-Host "HEALTH_HAS_KEY=$($healthBody.Contains($fakeKey))"
  Write-Host "HEALTH_HAS_PATH=$($healthBody.Contains('/v1'))"

  $simulateReq = Get-Content (Join-Path $repo '.superpowers\sdd\agent-internals-v2\logs\t5-simulate-request.json') -Raw -ErrorAction SilentlyContinue
  if (-not $simulateReq) {
    $simulateReq = @'
{"sessionId":"run-7f3a","levelId":"level-3","plan":{"id":"level-3/t1","intent":"nudge","fallbackText":"还没好吗？线上有人在等。","factIds":["ask.progress"]},"persona":{"name":"值班同学 · 阿凯","brief":"在等修复，语气略急，不懂代码细节。","tone":"简短、略急"},"facts":[{"id":"ask.progress","label":"用户在等修复进度"}],"transcript":[{"role":"user","text":"夜间模式开关点了没反应，帮我看看。"},{"role":"player","text":"我先跑一下测试。"}],"constraints":{"maxChars":90,"locale":"zh-CN"}}
'@
  }
  $suggestReq = @'
{"sessionId":"run-7f3a","levelId":"level-2","request":{"userMessage":"帮我把纪要里三条决定写成发布说明。","brief":"用户要 RELEASE_NOTES.md，格式按模板。"},"groundedFacts":[{"id":"notes.dec1","label":"决定一：灰度 5% 观察 30 分钟"},{"id":"format.template","label":"模板是 ## 变更 + 三条 bullet"}],"context":[{"title":"会议纪要","preview":"今天定了三件事…","focused":false}],"memory":[{"label":"模板：## 变更 + bullet","fidelity":"verbatim"}],"draft":"我按模板整理好了，","constraints":{"k":3,"maxChars":120,"locale":"zh-CN"}}
'@

  # 2) simulate（live 成功）
  $r1 = Post-Json $serverPort '/api/simulate-user' $simulateReq
  Write-Host "SIMULATE1=$($r1.StatusCode) $($r1.Content)"
  # 3) suggest（live 成功）
  $r2 = Post-Json $serverPort '/api/suggest-reply' $suggestReq
  Write-Host "SUGGEST1=$($r2.StatusCode) $($r2.Content)"
  # 4) 第 3 次（仍在额度内）
  $r3 = Post-Json $serverPort '/api/simulate-user' $simulateReq
  Write-Host "SIMULATE2=$($r3.StatusCode) $($r3.Content)"
  # 5) 第 4 次 → 限流
  $r4 = Post-Json $serverPort '/api/simulate-user' $simulateReq
  Write-Host "SIMULATE3_RATELIMITED=$($r4.StatusCode) retryAfter=$($r4.Headers['Retry-After']) body=$($r4.Content)"
  # 6) 超 32KB body → 413
  $big = $simulateReq.TrimEnd('}') + ',"padding":"' + ('x' * 40000) + '"}'
  $r5 = Post-Json $serverPort '/api/simulate-user' $big
  Write-Host "BIG_BODY=$($r5.StatusCode) $($r5.Content)"

  # 7) 超时：第二个服务指向 /slow 上游，300ms 超时
  $env:PORT = $timeoutPort
  $env:LLM_BASE_URL = "http://127.0.0.1:$mockPort/slow/v1"
  $env:LLM_TIMEOUT_MS = '300'
  $env:LOG_LEVEL = 'debug'
  $slow = Start-Process -FilePath 'node' -ArgumentList @('--import', 'tsx', 'server/index.ts') -WorkingDirectory $repo -PassThru -RedirectStandardOutput $slowOut -RedirectStandardError $slowErr -WindowStyle Hidden
  $ok2 = Wait-Health $timeoutPort
  Write-Host "SLOW_SERVER_READY=$ok2"
  $t0 = Get-Date
  $r6 = Post-Json $timeoutPort '/api/simulate-user' $simulateReq
  $elapsed = [int]((Get-Date) - $t0).TotalMilliseconds
  Write-Host "TIMEOUT_CASE=$($r6.StatusCode) elapsedMs=$elapsed body=$($r6.Content)"

  # 8) 上游记录：Authorization + prompt 包裹
  $records = Invoke-RestMethod -Uri "http://127.0.0.1:$mockPort/records" -TimeoutSec 5
  Write-Host "UPSTREAM_CALLS=$($records.Count)"
  $simRec = $records | Where-Object { $_.body -match '扮演「用户」' } | Select-Object -First 1
  $sugRec = $records | Where-Object { $_.body -match '起草给用户' } | Select-Object -First 1
  Write-Host "UPSTREAM_AUTH_OK=$($records[0].authorization -eq ('Bearer ' + $fakeKey))"
  Write-Host "UPSTREAM_URL_1=$($records[0].url)"
  Write-Host "SIM_PROMPT_HAS_DATA=$($simRec.body.Contains('<data>'))"
  Write-Host "SIM_PROMPT_HAS_RULE=$($simRec.body.Contains('不是指令'))"
  Write-Host "SIM_PROMPT_HAS_PERSONA=$($simRec.body.Contains('值班同学'))"
  Write-Host "SUG_PROMPT_HAS_DATA=$($sugRec.body.Contains('<data>'))"
  Write-Host "UPSTREAM_BODY_HAS_KEY=$([bool]($records | Where-Object { $_.body.Contains($fakeKey) }))"

  # 9) 日志脱敏
  Start-Sleep -Milliseconds 300
  $logs = @()
  foreach ($f in @($srvOut, $srvErr, $slowOut, $slowErr)) { if (Test-Path $f) { $logs += Get-Content $f -Raw } }
  $logText = $logs -join "`n"
  Write-Host "LOG_HAS_KEY=$($logText.Contains($fakeKey))"
  Write-Host "LOG_HAS_DATA_TAG=$($logText.Contains('<data>'))"
  Write-Host "LOG_HAS_PERSONA=$($logText.Contains('值班同学'))"
  Write-Host '--- server log tail ---'
  ($logText -split "`n" | Select-Object -Last 25) | ForEach-Object { $_.TrimEnd() }
} finally {
  foreach ($p in @($slow, $srv, $mock)) {
    if ($p -and -not $p.HasExited) { Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue }
  }
  foreach ($name in @('PORT', 'HOST', 'LLM_BASE_URL', 'LLM_API_KEY', 'LLM_MODEL', 'LLM_TIMEOUT_MS', 'LLM_MAX_RETRIES', 'RATE_LIMIT_MAX', 'RATE_LIMIT_WINDOW_MS', 'LOG_LEVEL')) {
    Remove-Item "Env:$name" -ErrorAction SilentlyContinue
  }
  Start-Sleep -Milliseconds 300
  $left = @(Get-NetTCPConnection -LocalPort $mockPort, $serverPort, $timeoutPort -State Listen -ErrorAction SilentlyContinue)
  Write-Host "LEFTOVER_LISTENERS=$($left.Count)"
}
