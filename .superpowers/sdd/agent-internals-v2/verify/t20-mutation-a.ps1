# T6 审阅：客户端关键行为变异自查（临时副本，不改仓库）
# 用法：pwsh -File .superpowers/sdd/agent-internals-v2/verify/t6-mutation.ps1
$ErrorActionPreference = 'Stop'
$repo = 'D:\LLM模拟器'
$tmp = Join-Path $env:TEMP 't20-mut'
$logDir = Join-Path $repo '.superpowers\sdd\agent-internals-v2\logs'
if (!(Test-Path $tmp)) { throw "缺少临时副本 $tmp" }

$mutations = @(
  @{ Id='M01-接地跳过stale'; File='src/engine/grounding.ts'
     Old='    if (slot.stale === true) continue;'
     New='    // MUTATION: stale 槽仍然接地'
     Tests=@('tests/engine/grounding.test.ts','tests/engine/curveball.test.ts') }
  @{ Id='M02-幻觉判定'; File='src/engine/actions/shared.ts'
     Old='  const ungrounded = report.assertedFacts.filter((id) => !ground.has(id));'
     New='  const ungrounded: string[] = []; // MUTATION: 不再判无依据'
     Tests=@('tests/engine/actions-speak.test.ts') }
  @{ Id='M03-工具未知参数'; File='src/engine/toolSchema.ts'
     Old='    if (!tool.params.some((param) => param.name === key)) {'
     New='    if (false && !tool.params.some((param) => param.name === key)) {'
     Tests=@('tests/engine/toolSchema.test.ts') }
  @{ Id='M04-锁定工具'; File='src/engine/actions/tool.ts'
     Old='      return reject(
        ''tool'',
        ''tool_locked'',
        state.step,
        `「${TOOL_LABELS[action.tool]}」要到第 ${unlock} 关才解锁。`,
      );'
     New='      return reject(''tool'', ''unknown_tool'', state.step, `「${TOOL_LABELS[action.tool]}」不存在。`); // MUTATION'
     Tests=@('tests/engine/actions-tool.test.ts','tests/levels/allLevels.test.ts') }
  @{ Id='M05-schema错误计步'; File='src/engine/engine.ts'
     Old='      outcome.code === ''schema_violation'' || outcome.code === ''unknown_tool'';'
     New='      false; // MUTATION: schema 错误计入其它统计'
     Tests=@('tests/engine/actions-tool.test.ts','tests/engine/toolSchema.test.ts') }
  @{ Id='M06-建议回退'; File='src/ui/hooks/useSuggestions.ts'
     Old='      .catch(() => {
        if (currentSeq !== seq.current) return;
        local();
      });'
     New='      .catch(() => {
        if (currentSeq !== seq.current) return;
        setStatus(''ready''); // MUTATION: 抛错后不给本地候选
      });'
     Tests=@('tests/ui/suggestions.test.tsx') }
  @{ Id='M07-撤回全退token'; File='src/engine/undo.ts'
     Old='  const refund = Math.max(0, Math.floor(delta / 2));'
     New='  const refund = Math.max(0, delta); // MUTATION: token 全退'
     Tests=@('tests/engine/undo.test.ts') }
  @{ Id='M08-曲线球预警'; File='src/engine/curveball.ts'
     Old='  if (state.step < spec.warnAtStep) return ''none'';'
     New='  // MUTATION: 没有预警阶段'
     Tests=@('tests/engine/curveball.test.ts','tests/levels/level1.test.ts') }
  @{ Id='M09-v1迁移'; File='src/storage/save.ts'
     Old='  if (raw.version === 1) return migrateV1toV2(raw, now);'
     New='  // MUTATION: v1 不再迁移'
     Tests=@('tests/storage/save.test.ts','tests/ui/saveRoundTrip.test.tsx') }
  @{ Id='M10-效果窗delta'; File='src/engine/effect.ts'
     Old='    const delta = rawAfter - rawBefore;'
     New='    const delta = 0; // MUTATION: 不按真实状态差'
     Tests=@('tests/engine/effect.test.ts','tests/ui/effectWindow.test.tsx') }
  @{ Id='M11-建议二次接地'; File='src/llm/request.ts'
     Old='    if (grounded) accepted.push(suggestion);
    else rejected.push(suggestion);'
     New='    accepted.push(suggestion); // MUTATION: 不做二次接地
    void rejected;'
     Tests=@('tests/ui/suggestions.test.tsx','tests/ui/llmClient.test.ts') }
  @{ Id='M12-打字未核验'; File='src/engine/lexicon.ts'
     Old='    if (hasClue) unverifiedText.push(trimmed);'
     New='    // MUTATION: 不记未核验'
     Tests=@('tests/engine/actions-speak.test.ts','tests/engine/lexicon.test.ts') }
  @{ Id='M13-LLM不参与计分'; File='src/engine/userPolicy.ts'
     Old='  next.transcript = [
    ...next.transcript,'
     New='  if (source === ''llm'') {
    next.resources = { ...next.resources, tokensSpent: next.resources.tokensSpent + text.length };
  }
  next.transcript = [
    ...next.transcript,'
     Tests=@('tests/ui/llmClient.test.ts') }
  @{ Id='M14-徽章真实计算'; File='src/engine/badges.ts'
     Old='    const bad = state.violations.filter(
      (violation) => violation.code === ''hallucination'' || violation.code === ''verbatim'',
    ).length;'
     New='    const bad = 0; // MUTATION: 零幻觉恒成立'
     Tests=@('tests/engine/badges.test.ts','tests/ui/badges.test.tsx') }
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
$rows | ForEach-Object { "[$($_.Status)] $($_.Id) exit=$($_.Exit) $($_.Evidence)" } | Set-Content (Join-Path $logDir 'review-t20-mutations-a.log') -Encoding UTF8
($rows | ConvertTo-Csv -NoTypeInformation) | Set-Content (Join-Path $logDir 'review-t20-mutations-a.csv') -Encoding UTF8
