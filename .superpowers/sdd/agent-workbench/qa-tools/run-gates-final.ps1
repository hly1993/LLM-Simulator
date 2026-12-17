param(
  [string]$Root = 'D:\LLM模拟器'
)
$ErrorActionPreference = 'Continue'
Set-Location $Root
$qa = Join-Path $Root '.superpowers\sdd\agent-workbench\qa'
$tmp = Join-Path $qa 'tmp'
New-Item -ItemType Directory -Force -Path $qa, $tmp | Out-Null

function Invoke-Gate {
  param([string]$Name, [string]$Command, [string]$LogName)
  $log = Join-Path $qa $LogName
  $sw = [System.Diagnostics.Stopwatch]::StartNew()
  $full = "$Command; exit `$LASTEXITCODE"
  $output = & pwsh -NoProfile -Command $full 2>&1 | Out-String
  $code = $LASTEXITCODE
  $sw.Stop()
  $output | Set-Content -Path $log -Encoding utf8
  $head = "GATE $Name | exit=$code | seconds=$([math]::Round($sw.Elapsed.TotalSeconds,1)) | log=$LogName"
  Write-Output $head
  return [pscustomobject]@{ name = $Name; command = $Command; exitCode = $code; seconds = [math]::Round($sw.Elapsed.TotalSeconds,1); log = $LogName }
}

$results = @()
$results += Invoke-Gate -Name 'test:client' -Command 'npm run test:client -- --reporter=dot' -LogName 'gate-test-client.log'
$results += Invoke-Gate -Name 'test:server' -Command 'npm run test:server -- --reporter=dot' -LogName 'gate-test-server.log'
$results += Invoke-Gate -Name 'typecheck' -Command 'npm run typecheck' -LogName 'gate-typecheck.log'
$results += Invoke-Gate -Name 'build-default-env' -Command 'npm run build' -LogName 'gate-build.log'
$buildRedirectCmd = "`$env:TEMP='$tmp'; `$env:TMP='$tmp'; npm run build"
$results += Invoke-Gate -Name 'build-temp-redirected' -Command $buildRedirectCmd -LogName 'gate-build-temp-redirect.log'
$results += Invoke-Gate -Name 'git-diff-check' -Command 'git diff --check' -LogName 'gate-diff-check.log'

& git status --short | Set-Content -Path (Join-Path $qa 'final-git-status.txt') -Encoding utf8
& git diff --name-only | Set-Content -Path (Join-Path $qa 'final-git-diff-names.txt') -Encoding utf8
Get-ChildItem (Join-Path $Root 'dist') -Recurse -File | Select-Object FullName, Length | Format-Table -AutoSize | Out-String | Set-Content -Path (Join-Path $qa 'dist-manifest.txt') -Encoding utf8

$meta = [pscustomobject]@{
  generatedAt = (Get-Date).ToString('o')
  node = (node --version)
  npm = (npm --version)
  environmentNote = 'npm run build 在默认 TEMP（C:\Users\Administrator\AppData\Local\Temp）下因 esbuild Go 进程清理临时输出文件被拒绝（remove ...esbuild-...: Access is denied）而失败；同一命令将 TEMP/TMP 指向工作区目录后成功（tsc --noEmit 与 vite build 通过，dist 产物生成）。该失败在改动前/后均可在默认 TEMP 复现，属本机环境问题，非 TS/Vite/产品代码错误。'
  results = $results
}
$meta | ConvertTo-Json -Depth 6 | Set-Content -Path (Join-Path $qa 'gate-results.json') -Encoding utf8
Remove-Item $tmp -Recurse -Force -ErrorAction SilentlyContinue
Write-Output '=== FINAL GATES DONE ==='
$results | Format-Table -AutoSize | Out-String | Write-Output
