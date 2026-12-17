# T20 复验：针对 t6 findings 修复的「回退变异」——确认新回归测试能打红
# 用法：pwsh -File .superpowers/sdd/agent-internals-v2/verify/t20-mutation-b.ps1
$ErrorActionPreference = 'Stop'
$repo = 'D:\LLM模拟器'
$tmp = Join-Path $env:TEMP 't20-mut'
$logDir = Join-Path $repo '.superpowers\sdd\agent-internals-v2\logs'
if (!(Test-Path $tmp)) { throw "缺少临时副本 $tmp" }

$mutations = @(
  @{ Id='R01-F01键盘守卫回退'; File='src/ui/hooks/useKeyboard.ts'
     Old='        if (isInteractiveTarget(target)) return;'
     New='        // MUTATION: 不再排除交互目标（F-01 回退）'
     Tests=@('tests/ui/keyboard.test.tsx') }
  @{ Id='R02-F02接地快照回退'; File='src/engine/effect.ts'
     Old='    ground: statement?.grounding?.[factId] ?? groundAfter.get(factId) ?? ''none'','
     New='    ground: groundAfter.get(factId) ?? ''none'', // MUTATION: 不用快照（F-02 回退）'
     Tests=@('tests/engine/effectGroundingSnapshot.test.ts','tests/engine/effect.test.ts') }
  @{ Id='R03-F03清空dismissed回退'; File='src/ui/hooks/useSuggestions.ts'
     Old='  useEffect(() => {
    setDismissed([]);
  }, [requestKey]);'
     New='  // MUTATION: 不清空 dismissed（F-03 回退）'
     Tests=@('tests/ui/suggestions.test.tsx') }
  @{ Id='R04-F04撤回刷新回退'; File='src/ui/hooks/useSuggestions.ts'
     Old="  const requestKey = ``${state.step}:${state.userTurns.length}:${state.undo.count}:${contextKey}:${memoryKey}:${state.invalidatedFacts.join(',')}``;"
     New="  const requestKey = ``${state.step}:${state.userTurns.length}``; // MUTATION: 不含撤回/上下文（F-04 回退）"
     Tests=@('tests/ui/suggestions.test.tsx') }
  @{ Id='R05-F05被拒建议回退'; File='src/ui/components/SuggestionBar.tsx'
     Old='      {detailMode && rejected.length > 0 ? ('
     New='      {false && rejected.length > 0 ? ( // MUTATION: 不展示被拒建议（F-05 回退）'
     Tests=@('tests/ui/suggestionRejected.test.tsx') }
  @{ Id='R06-F06复盘5条回退'; File='src/engine/debrief.ts'
     Old='  const limit = debriefAdviceLimit(detailMode);'
     New='  const limit = 3; // MUTATION: 忽略 detailMode（F-06 回退）'
     Tests=@('tests/engine/debrief.test.ts') }
  @{ Id='R07-F07源事件id回退'; File='src/engine/effect.ts'
     Old='      ...(reasonEvent ? { sourceEventId: reasonEvent.id } : {}),'
     New='      // MUTATION: 不填 sourceEventId（F-07 回退）'
     Tests=@('tests/engine/effect.test.ts','tests/ui/effectWindow.test.tsx') }
  @{ Id='R08-F08参数说明回退'; File='src/ui/components/ToolJsonEditor.tsx'
     Old='          <div className="tool-editor__params" data-testid="tool-params">'
     New='          <div className="tool-editor__params" data-testid="tool-params-disabled"> <!-- MUTATION: F-08 回退 -->'
     Tests=@('tests/ui/toolJsonEditor.test.tsx') }
)

function Run-Tests([string[]]$tests) {
  Push-Location $tmp
  try {
    $cmdArgs = @('node', 'node_modules/vitest/vitest.mjs', 'run', '-c', 'vitest.config.ts') + $tests
    $output = & $cmdArgs[0] $cmdArgs[1..($cmdArgs.Length - 1)] 2>&1
    return @{ Code = $LASTEXITCODE; Output = ($output -join "`n") }
  } finally { Pop-Location }
}

$rows = @()
foreach ($m in $mutations) {
  $target = Join-Path $tmp ($m.File -replace '/', '\')
  $backup = "$target.mutbak"
  Copy-Item $target $backup -Force
  $original = [System.IO.File]::ReadAllText($target)
  if (-not $original.Contains($m.Old)) {
    $rows += [pscustomobject]@{ Id = $m.Id; Status = 'PATTERN-MISSING'; Exit = ''; Evidence = '' }
    Copy-Item $backup $target -Force
    Remove-Item $backup -Force
    continue
  }
  $mutated = $original.Replace($m.Old, $m.New)
  [System.IO.File]::WriteAllText($target, $mutated, (New-Object System.Text.UTF8Encoding($false)))
  $run = Run-Tests $m.Tests
  $text = $run.Output
  $failLine = ([regex]::Matches($text, 'Tests\s+[0-9]+ failed[^\r\n]*') | Select-Object -Last 1).Value
  if (-not $failLine) { $failLine = ([regex]::Matches($text, 'Tests\s+[0-9]+ passed[^\r\n]*') | Select-Object -Last 1).Value }
  $failedNames = ([regex]::Matches($text, '(?m)^\s*[×x]\s+([^\r\n]+)') | ForEach-Object { $_.Groups[1].Value.Trim() } | Select-Object -First 3) -join ' | '
  $rows += [pscustomobject]@{ Id = $m.Id; Status = $(if ($run.Code -ne 0) { 'KILLED' } else { 'SURVIVED' }); Exit = $run.Code; Evidence = "$failLine :: $failedNames" }
  Copy-Item $backup $target -Force
  Remove-Item $backup -Force
}

$rows | Format-Table -AutoSize -Wrap | Out-String -Width 240 | Write-Output
$rows | ForEach-Object { "[$($_.Status)] $($_.Id) exit=$($_.Exit) $($_.Evidence)" } | Set-Content (Join-Path $logDir 'review-t20-mutations-b.log') -Encoding UTF8
($rows | ConvertTo-Csv -NoTypeInformation) | Set-Content (Join-Path $logDir 'review-t20-mutations-b.csv') -Encoding UTF8
