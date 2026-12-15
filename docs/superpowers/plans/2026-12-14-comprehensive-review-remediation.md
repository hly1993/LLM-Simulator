# 全面审阅修复 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 按审阅顺序修复 API 安全、LLM 接地、引擎规则、依赖、UI、复盘、计分、事件和部署问题。

**Architecture:** 保留现有纯函数引擎、Node 原生 HTTP、React 和 API 信封。每项在既有文件内做最小修改，只有四处复用的弹层/页签行为可以提取共享组件。

**Tech Stack:** TypeScript strict、React 18、Node ≥20.6、Zod、Vitest、Vite、原生 dialog/CSS。

**Spec:** `docs/superpowers/specs/2026-12-14-comprehensive-review-remediation-design.md`

## Global Constraints

- 每项先证明新增回归测试失败，再实现并证明同一测试通过。
- 不引入运行时框架、UI 库或状态库；依赖精确锁版本，不使用 `^`/`~`。
- 保留确定性计分、离线回退、现有六关和 API 成功/回退结构。
- 不执行真实付费 LLM 请求或 ECS 部署，不创建提交或推送。

## Review Focus

- 恶意网页发送 simple POST：应被同源和 JSON 内容类型检查拒绝（Task 1）。
- 正确事实与虚构内容混合：整条建议应拒绝（Task 2）。
- 失效事实再次断言：应计为幻觉（Task 3）。
- 弹层打开和页签键盘导航：后台不可聚焦，方向键选择正确（Task 6）。
- 事件裁剪与多次错误：当回合效果及计分上限仍正确（Tasks 8、9）。

---

### Task 1: API 同源、内容类型与双层限流

**Files:**
- Modify: `server/http.ts`, `server/limits.ts`, `server/routes.ts`, `shared/api.ts`
- Test: `tests/server/http.test.ts`, `tests/server/ratelimit.test.ts`

**Interfaces:**
- Produces: `rateLimitBuckets(sessionId?: string, remoteAddress?: string): string[]`；POST 仍使用现有响应信封，非法请求返回 4xx + `bad_request`。

- [ ] **Step 1: 写失败测试**

```ts
it('拒绝跨站 simple POST 与非 JSON Content-Type', async () => {
  const { app } = await makeApp({ env: { llmKey: 'sk-test' } });
  const cross = await app.fetch('/api/simulate-user', {
    method: 'POST', headers: { origin: 'https://evil.example', host: '127.0.0.1:8787', 'content-type': 'text/plain' },
    body: JSON.stringify(sampleSimulateUserRequest()),
  });
  expect(cross.status).toBe(403);
});
```

增加轮换会话仍受同 IP 限制、不同 IP 独立、桶数达到 `maxBuckets` 后新桶被拒的用例。

- [ ] **Step 2: 验证失败**

Run: `npm run test:server -- tests/server/http.test.ts tests/server/ratelimit.test.ts`
Expected: 跨站请求仍进入路由，轮换会话获得新桶。

- [ ] **Step 3: 实现**

```ts
export function rateLimitBuckets(sessionId?: string, remoteAddress?: string): string[] {
  const ip = `ip:${bucketKey(undefined, remoteAddress)}`;
  const session = (sessionId ?? '').trim();
  return session ? [ip, `session:${session}`] : [ip];
}
```

在路由依次检查 IP/会话桶；在 HTTP POST 入口验证 `application/json`、`Sec-Fetch-Site` 与 `Origin`/`Host`。`createRateLimiter` 增加 `maxBuckets = 5000`，先清过期桶，再拒绝新桶。

- [ ] **Step 4: 验证通过**

Run: `npm run test:server -- tests/server/http.test.ts tests/server/ratelimit.test.ts tests/server/security.test.ts`
Expected: 全部通过，正常同源与无浏览器头 CLI 请求保持成功。

### Task 2: LLM 输出与客户端建议接地

**Files:**
- Modify: `server/validate.ts`, `shared/api.ts`, `src/llm/contract.ts`, `src/llm/request.ts`
- Test: `tests/server/schema.test.ts`, `tests/ui/llmClient.test.ts`, `tests/ui/suggestions.test.tsx`

**Interfaces:**
- Consumes: `matchClaims(text, level, invalidatedFacts)` 与 `collectGrounding(...)`。
- Produces: 混合虚构内容的建议进入 `rejected`，golden 成功响应只含已提供事实。

- [ ] **Step 1: 写失败测试**

```ts
expect(validateUserOutput({ text: '灰度比例是9%。' }, requestWithFivePercent).ok).toBe(false);
expect(validateSuggestionOutput({ suggestions: [{ id: 's1', text: '灰度999%，模板已确认', factIds: ['format.template'] }] }, request).ok).toBe(false);
expect(curateSuggestions([{ id: 'mixed', text: '核心事实成立。灰度比例是999%。', factIds: ['f.core'] }], state).accepted).toEqual([]);
```

- [ ] **Step 2: 验证失败**

Run: `npm run test:server -- tests/server/schema.test.ts && npm run test:client -- tests/ui/llmClient.test.ts`
Expected: 三类虚构内容被接受。

- [ ] **Step 3: 实现**

```ts
const groundedByLexicon = report.assertedFacts.length > 0 &&
  report.unverifiedText.length === 0 &&
  report.assertedFacts.every((id) => ground.has(id) && suggestion.factIds.includes(id)) &&
  suggestion.factIds.every((id) => ground.has(id));
```

用户和建议数字正则改为 `\d+`；建议数字只从其 `factIds` 对应标签收集。golden 第一条建议改为仅包含 `notes.dec1` 的文本。

- [ ] **Step 4: 验证通过**

Run: `npm run test:server -- tests/server/schema.test.ts tests/server/contract.test.ts && npm run test:client -- tests/ui/llmClient.test.ts tests/ui/suggestions.test.tsx`
Expected: 全部通过，合法自然措辞和本地标签候选仍可用。

### Task 3: 失效事实仍按幻觉处理

**Files:**
- Modify: `src/engine/lexicon.ts`
- Test: `tests/engine/curveball.test.ts`, `tests/engine/lexicon.test.ts`

**Interfaces:**
- Consumes: `collectGrounding(..., invalidatedFacts)`；不改变 `ClaimReport`。

- [ ] **Step 1: 写失败测试**

```ts
const spoken = applyAction(curvedState, { kind: 'speak', text: '用户说过那个事实。' });
expect(spoken.state.violations.map((item) => item.code)).toContain('hallucination');
expect(spoken.state.output.statements.at(-1)?.assertedFacts).toContain('f.user');
```

- [ ] **Step 2: 验证失败**

Run: `npm run test:client -- tests/engine/curveball.test.ts`
Expected: `violations` 为空，断言被过滤。

- [ ] **Step 3: 实现**

删除 `buildLexicon` 按 `invalidatedFacts` 过滤条目的逻辑；保留参数供调用兼容，并在函数内不再消费它，或同步移除全部调用参数。保留最长模式优先和 `keepWhenInvalidated` 数据以处理新旧模板。

- [ ] **Step 4: 验证通过**

Run: `npm run test:client -- tests/engine/curveball.test.ts tests/engine/lexicon.test.ts tests/engine/grounding.test.ts`
Expected: 失效后断言为幻觉，新模板仍只匹配新事实。

### Task 4: 升级依赖并清理审计

**Files:**
- Modify: `package.json`, `package-lock.json`, `server/validate.ts`（仅 Zod 4 错误码兼容需要时）

**Interfaces:**
- Consumes: 现有 Zod schemas 与 Vitest 配置。
- Produces: 精确锁定且审计清理的依赖树。

- [ ] **Step 1: 记录失败基线**

Run: `npm audit --json` 与 `npm audit --omit=dev --json`
Expected: 全量 7 项、生产 1 项漏洞。

- [ ] **Step 2: 升级**

```bash
npm install --save-exact zod@4.6.7
npm install --save-dev --save-exact vite@6.4.4 vitest@4.1.12 tsx@4.23.16
npm install
```

按 npm peer 提示只调整必要插件版本，不手写锁文件。

- [ ] **Step 3: 验证兼容与审计**

Run: `npm run typecheck && npm test && npm run build && npm audit && npm audit --omit=dev`
Expected: 类型、测试、构建通过；若审计仍有公告，选择兼容的已修复版本重跑。

### Task 5: 健康检查失败可恢复

**Files:**
- Modify: `src/llm/client.ts`
- Test: `tests/ui/llmClient.test.ts`

**Interfaces:**
- Produces: `health()` 失败后允许重新探测，成功结果继续缓存。

- [ ] **Step 1: 写失败测试**

```ts
const first = await client.simulateUser(request);
const second = await client.simulateUser(request);
expect(second.source).toBe('llm');
expect(healthCalls).toBe(2);
```

fake fetch 第一次 health 抛错，第二次返回 live。

- [ ] **Step 2: 验证失败**

Run: `npm run test:client -- tests/ui/llmClient.test.ts`
Expected: 第二次仍为 script，`healthCalls=1`。

- [ ] **Step 3: 实现**

在 health Promise 内判定 `enabled`；fallback 时把 `healthCache` 设为 `null`，避免旧 Promise 清理新缓存可用 `pending === healthCache` 身份判断。

- [ ] **Step 4: 验证通过**

Run: `npm run test:client -- tests/ui/llmClient.test.ts tests/ui/suggestions.test.tsx`
Expected: 服务恢复后进入 LLM，成功健康结果不重复请求。

### Task 6: 原生弹层与可键盘操作页签

**Files:**
- Create: `src/ui/components/ModalDialog.tsx`, `src/ui/components/TabList.tsx`
- Modify: `ConceptCard.tsx`, `ResultOverlay.tsx`, `GameScreen.tsx`, `ToolJsonEditor.tsx`, `ActionDeck.tsx`, `tests/setup.ts`
- Test: `tests/ui/a11y.test.tsx`, `tests/ui/keyboard.test.tsx`, `tests/ui/ResultOverlay.test.tsx`

**Interfaces:**
- Produces: `ModalDialog({ labelledBy, onClose, children, className })`；`TabList({ idPrefix, label, tabs, selected, onSelect, className })`。

- [ ] **Step 1: 写失败测试**

```ts
fireEvent.keyDown(screen.getByRole('tab', { name: /说话/ }), { key: 'ArrowRight' });
expect(screen.getByRole('tab', { name: /工具 JSON/ })).toHaveAttribute('aria-selected', 'true');
expect(screen.getByRole('tabpanel')).toHaveAttribute('aria-labelledby', expect.stringContaining('tool'));
```

概念卡和结算断言使用原生 `dialog`、打开时 `open=true`、Esc 调用关闭。

- [ ] **Step 2: 验证失败**

Run: `npm run test:client -- tests/ui/a11y.test.tsx tests/ui/keyboard.test.tsx`
Expected: 自定义 div 弹层与无方向键页签失败。

- [ ] **Step 3: 实现**

`ModalDialog.showModal()` 打开，监听 `cancel` 并调用 `onClose`；jsdom 在 setup 中补 `showModal/close`。`TabList` 使用 roving tabindex，支持 Left/Right/Home/End，选中项 `tabIndex=0`，关联 `tabpanel`；锁定工具不激活。

- [ ] **Step 4: 验证通过**

Run: `npm run test:client -- tests/ui/a11y.test.tsx tests/ui/keyboard.test.tsx tests/ui/ResultOverlay.test.tsx tests/ui/toolJsonEditor.test.tsx tests/ui/ActionDeck.test.tsx`
Expected: 全部通过，原快捷键、鼠标和焦点归还保持。

### Task 7: 复盘目标缺失与建议文案

**Files:**
- Modify: `src/engine/autopsy.ts`, `src/engine/debrief.ts`, `src/ui/components/AutopsyList.tsx`, `src/ui/components/DebriefPanel.tsx`, `src/levels/habits.ts`
- Test: `tests/engine/autopsy.test.ts`, `tests/engine/debrief.test.ts`, `tests/ui/autopsy.test.tsx`

**Interfaces:**
- Produces: 目标缺失使用明确文案；失败时至少一条相关建议。

- [ ] **Step 1: 写失败测试**

```ts
expect(screen.getByTestId('autopsy-0')).toHaveTextContent('目标未达成');
expect(screen.getByTestId('autopsy-0')).not.toHaveTextContent('凭印象');
expect(screen.getByText(/先核对|需要改|完成目标/)).toBeInTheDocument();
```

使用第一关完成检索和回答、但未聚焦旧记忆的失败状态。

- [ ] **Step 2: 验证失败**

Run: `npm run test:client -- tests/ui/autopsy.test.tsx tests/engine/debrief.test.ts`
Expected: 显示“凭印象”和“没有需要改的地方”。

- [ ] **Step 3: 实现**

目标级 `AutopsyItem` 在 UI 显示“必需目标未完成”，不显示事实来源。`buildAdvice` 在无规则命中且 `!result.passed` 时，从第一个失败必需目标生成 `H1.collect-first` 或对应概念建议；空建议提示仅在 `result.passed` 时显示。

- [ ] **Step 4: 验证通过**

Run: `npm run test:client -- tests/engine/autopsy.test.ts tests/engine/debrief.test.ts tests/ui/autopsy.test.tsx tests/ui/ResultOverlay.test.tsx`
Expected: 失败原因与建议一致，干净通过不生成验尸。

### Task 8: 计分去重与扣分上限

**Files:**
- Modify: `src/engine/scoring.ts`
- Test: `tests/engine/evaluate.test.ts`

**Interfaces:**
- Produces: 未核验扣分 ≤6，失败工具扣分 ≤9。

- [ ] **Step 1: 写失败测试**

```ts
expect(evaluate(fourUnverifiedStatements).score.safety).toBe(6);
expect(evaluate(fourFailedTools).score.safety).toBe(3);
```

- [ ] **Step 2: 验证失败**

Run: `npm run test:client -- tests/engine/evaluate.test.ts`
Expected: 实际分别为 4 和 0。

- [ ] **Step 3: 实现**

```ts
const unverifiedStatements = state.output.statements.reduce(
  (sum, statement) => sum + Math.min(3, new Set(statement.unverifiedText).size), 0,
);
const unverifiedPenalty = 2 * Math.min(3, unverifiedStatements);
const failedToolPenalty = 3 * Math.min(3, failedToolCalls);
```

- [ ] **Step 4: 验证通过**

Run: `npm run test:client -- tests/engine/evaluate.test.ts tests/engine/debrief.test.ts`
Expected: 既有单条计分和新增上限全部通过。

### Task 9: 事件裁剪后的效果窗

**Files:**
- Modify: `src/engine/effect.ts`
- Test: `tests/engine/effect.test.ts`

**Interfaces:**
- Produces: `newEventsOf` 在 200 条事件后仍返回本回合事件。

- [ ] **Step 1: 写失败测试**

```ts
const report = buildTurnEffect(trimmedBefore, trimmedAfter, { action: 'tool', detailMode: false });
expect(report.rows.some((row) => row.id === 'context:occupancy')).toBe(true);
expect(report.tips.some((tip) => tip.includes('被挤出窗口'))).toBe(true);
```

`trimmedBefore.events` 填 200 条，之后执行一次触发淘汰的检索。

- [ ] **Step 2: 验证失败**

Run: `npm run test:client -- tests/engine/effect.test.ts`
Expected: 上下文行与提示缺失。

- [ ] **Step 3: 实现**

```ts
function newEventsOf(before: GameState, after: GameState): GameEvent[] {
  return after.events.filter((event) => !before.events.includes(event));
}
```

删除按索引判断的 `isNewEvent`。

- [ ] **Step 4: 验证通过**

Run: `npm run test:client -- tests/engine/effect.test.ts tests/ui/effectWindow.test.tsx`
Expected: 普通回合与裁剪后回合都正确。

### Task 10: 部署暂存、保留配置与失败回滚

**Files:**
- Modify: `deploy/cloud/deploy.sh`, `deploy/cloud/README.md`
- Test: `tests/server/package.test.ts`

**Interfaces:**
- Produces: `.env` 不由发布包管理；发布先校验再替换，健康检查失败恢复旧应用。

- [ ] **Step 1: 写失败测试**

```ts
const script = readRepoFile('deploy/cloud/deploy.sh');
expect(script).not.toMatch(/rm -rf[^\n]*\$BASE\/\.env/);
expect(script).toContain('mktemp -d');
expect(script).toContain('dist.previous');
```

- [ ] **Step 2: 验证失败与语法基线**

Run: `npm run test:server -- tests/server/package.test.ts && bash -n deploy/cloud/deploy.sh`
Expected: 暂存/回滚断言失败，原脚本语法基线可解析。

- [ ] **Step 3: 实现**

用 `mktemp -d` 解包，校验 `dist/index.html`、服务与 Nginx 文件；`$BASE/.env` 始终保留并设 640。新应用以 `.new` 准备，旧应用移到 `.previous` 后切换；健康失败时恢复并重启。README 写明先预置 `.env` 再执行脚本。

- [ ] **Step 4: 验证通过**

Run: `npm run test:server -- tests/server/package.test.ts && bash -n deploy/cloud/deploy.sh`
Expected: 全部通过，无真实服务器命令执行。

### 最终验证

- [ ] 运行 `npm test`、`npm run typecheck`、`npm run build`。
- [ ] 运行全量和生产 `npm audit`。
- [ ] 用 `llmKey: ''` 的生产服务完成标题、概念卡、工具、说话、提交、复盘和键盘页签浏览器流程。
- [ ] 检查 `git diff --check` 与 `git status`，删除本批临时文件。
