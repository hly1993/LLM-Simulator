# T5 审阅：服务端 LLM 层变异自查（临时副本，不改仓库）
# 用法：pwsh -File .superpowers/sdd/agent-internals-v2/verify/t5-mutation.ps1
# 方法：把仓库复制到 $env:TEMP\t5-mut（node_modules 用目录联接），逐个变异 → 跑定向测试 →
#       断言测试失败（exit != 0）→ 用备份还原并核对文件哈希。仓库文件全程只读。
$ErrorActionPreference = 'Stop'

$repo = 'D:\LLM模拟器'
$tmp = Join-Path $env:TEMP 't5-mut'
$logDir = Join-Path $repo '.superpowers\sdd\agent-internals-v2\logs'
if (!(Test-Path $tmp)) { throw "缺少临时副本 $tmp，请先创建" }

$mutations = @(
  @{ Id = 'M01-编造数字检查'; File = 'server/validate.ts'
     Old = @'
  const knownNumbers = numbersFromLabels(request.facts.map((fact) => fact.label));
  for (const match of text.match(/\d{2,}/g) ?? []) {
    if (!knownNumbers.has(match)) return { ok: false, reason: 'fabricated_number' };
  }
'@
     New = '  // MUTATION: 编造数字检查被移除'
     Tests = @('tests/server/schema.test.ts', 'tests/server/simulateUser.test.ts') }

  @{ Id = 'M02-禁用词检查'; File = 'server/validate.ts'
     Old = '  if (hasBannedContent(text)) return { ok: false, reason: ''banned'' };'
     New = '  // MUTATION: 禁用词检查被移除'
     Tests = @('tests/server/schema.test.ts', 'tests/server/simulateUser.test.ts') }

  @{ Id = 'M03-URL检查'; File = 'server/validate.ts'
     Old = '  if (URL_RE.test(text)) return { ok: false, reason: ''url'' };'
     New = '  // MUTATION: URL 检查被移除'
     Tests = @('tests/server/schema.test.ts') }

  @{ Id = 'M04-输入总字符上限'; File = 'server/validate.ts'
     Old = '  if (totalStringChars(parsed.data) > maxInputChars) {'
     New = '  if (false && totalStringChars(parsed.data) > maxInputChars) {'
     Tests = @('tests/server/schema.test.ts') }

  @{ Id = 'M05-factId白名单'; File = 'server/validate.ts'
     Old = '    if (factIds.some((factId) => !labelsById.has(factId))) continue;'
     New = '    // MUTATION: factId 越界不丢弃'
     Tests = @('tests/server/suggestReply.test.ts', 'tests/server/schema.test.ts') }

  @{ Id = 'M06-label子串接地'; File = 'server/validate.ts'
     Old = '    const grounded = factIds.some((factId) => sharesLabelFragment(text, labelsById.get(factId) ?? ''''));
    if (!grounded) continue;'
     New = '    const grounded = true; // MUTATION: 不再要求 label 子串'
     Tests = @('tests/server/schema.test.ts', 'tests/server/suggestReply.test.ts') }

  @{ Id = 'M07-回退台词'; File = 'server/fallback.ts'
     Old = '    clampText(request.plan.fallbackText, maxChars) || clampText(EMPTY_FALLBACK_TEXT, maxChars);'
     New = '    clampText(''固定回退台词'', maxChars) || clampText(EMPTY_FALLBACK_TEXT, maxChars);'
     Tests = @('tests/server/fallback.test.ts', 'tests/server/simulateUser.test.ts') }

  @{ Id = 'M08-回退建议不接地'; File = 'server/fallback.ts'
     Old = '  const text = clampText(template(clampText(label, Math.max(2, limit - 12))), limit);'
     New = '  const text = clampText(''这是没有事实依据的建议内容'', limit);'
     Tests = @('tests/server/fallback.test.ts') }

  @{ Id = 'M09-provider重试'; File = 'server/provider.ts'
     Old = '  const attemptsTotal = 1 + Math.max(0, env.maxRetries);'
     New = '  const attemptsTotal = 1; // MUTATION: 不再重试'
     Tests = @('tests/server/provider.test.ts') }

  @{ Id = 'M10-无key跳过网络'; File = 'server/provider.ts'
     Old = '      if (!configured) {'
     New = '      if (false && !configured) {'
     Tests = @('tests/server/provider.test.ts') }

  @{ Id = 'M11-超时机制'; File = 'server/provider.ts'
     Old = '      }, timeoutMs);'
     New = '      }, timeoutMs * 1000); // MUTATION: 超时被放大 1000 倍'
     Tests = @('tests/server/provider.test.ts') }

  @{ Id = 'M12-prompt转义'; File = 'server/prompts.ts'
     Old = @'
  return String(value ?? '')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
'@
     New = '  return String(value ?? ''''); // MUTATION: 不做转义'
     Tests = @('tests/server/prompts.test.ts', 'tests/server/simulateUser.test.ts') }

  @{ Id = 'M13-只发plan事实'; File = 'server/prompts.ts'
     Old = @'
  const selectedFacts = request.plan.factIds
    .map((id) => factsById.get(id))
    .filter((fact): fact is { id: string; label: string } => Boolean(fact));
'@
     New = '  const selectedFacts = request.facts; // MUTATION: 发送全部事实（含隐藏事实）'
     Tests = @('tests/server/prompts.test.ts') }

  @{ Id = 'M14-请求schema严格'; File = 'shared/api.ts'
     Old = @'
    tone: z.string().max(40).optional(),
  })
  .strict();

const FactSchema
'@
     New = @'
    tone: z.string().max(40).optional(),
  });

const FactSchema
'@
     Tests = @('tests/server/schema.test.ts') }

  @{ Id = 'M15-health只回主机名'; File = 'server/routes.ts'
     Old = '    return new URL(baseUrl).hostname;'
     New = '    return baseUrl; // MUTATION: 回显完整 base URL'
     Tests = @('tests/server/health.test.ts') }

  @{ Id = 'M16-限流'; File = 'server/limits.ts'
     Old = '      if (list.length >= max) {'
     New = '      if (false && list.length >= max) { // MUTATION: 不限流'
     Tests = @('tests/server/ratelimit.test.ts') }

  @{ Id = 'M17-body上限413'; File = 'server/http.ts'
     Old = '      if (Buffer.byteLength(bodyText, ''utf8'') > MAX_BODY_BYTES) {'
     New = '      if (false && Buffer.byteLength(bodyText, ''utf8'') > MAX_BODY_BYTES) {'
     Tests = @('tests/server/http.test.ts') }

  @{ Id = 'M18-响应schema严格'; File = 'shared/api.ts'
     Old = @'
      model: z.string().min(1),
      latencyMs: z.number().int().min(0),
    })
    .strict(),
  z
    .object({
      ok: z.literal(false),
      source: z.literal('fallback'),
      text: z.string().min(1).max(MAX_TEXT_CHARS),
'@
     New = @'
      model: z.string().min(1),
      latencyMs: z.number().int().min(0),
    }),
  z
    .object({
      ok: z.literal(false),
      source: z.literal('fallback'),
      text: z.string().min(1).max(MAX_TEXT_CHARS),
'@
     Tests = @('tests/server/contract.test.ts') }
)

function Run-Tests([string[]]$tests) {
  Push-Location $tmp
  try {
    $cmdArgs = @('node', 'node_modules/vitest/vitest.mjs', 'run', '-c', 'vitest.server.config.ts') + $tests
    $output = & $cmdArgs[0] $cmdArgs[1..($cmdArgs.Length - 1)] 2>&1
    $code = $LASTEXITCODE
    return @{ Code = $code; Output = ($output -join "`n") }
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
    continue
  }
  $mutated = $original.Replace($m.Old, $m.New)
  [System.IO.File]::WriteAllText($target, $mutated, (New-Object System.Text.UTF8Encoding($false)))
  $run = Run-Tests $m.Tests
  $text = $run.Output
  $failLine = ([regex]::Matches($text, 'Tests\s+[0-9]+ failed[^\r\n]*') | Select-Object -Last 1).Value
  if (-not $failLine) { $failLine = ([regex]::Matches($text, 'Tests\s+[0-9]+ passed[^\r\n]*') | Select-Object -Last 1).Value }
  $failedNames = ([regex]::Matches($text, '(?m)^\s*[×x]\s+([^\r\n]+)') | ForEach-Object { $_.Groups[1].Value.Trim() } | Select-Object -First 3) -join ' | '
  $rows += [pscustomobject]@{
    Id = $m.Id; Status = $(if ($run.Code -ne 0) { 'KILLED' } else { 'SURVIVED' }); Exit = $run.Code; Evidence = "$failLine :: $failedNames"
  }
  Copy-Item $backup $target -Force
  Remove-Item $backup -Force
}

$rows | Format-Table -AutoSize -Wrap | Out-String -Width 240 | Write-Output
$csv = $rows | ConvertTo-Csv -NoTypeInformation
$csv | Set-Content (Join-Path $logDir 'review-t5-mutations.csv') -Encoding UTF8
$rows | ForEach-Object { "[$($_.Status)] $($_.Id) exit=$($_.Exit) $($_.Evidence)" } |
  Set-Content (Join-Path $logDir 'review-t5-mutations.log') -Encoding UTF8
