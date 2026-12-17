# t19 修复报告（repair-round-2）：F-01 ~ F-08

- 任务：`t19`（repair · round 2）· 执行者：`game-engineer` · attempt：`26b661b6-bfbf-4d18-beb3-3a819df0ae49`
- 日期：2026-12-14（Asia/Shanghai）· 工作目录 `D:\LLM模拟器`
- 依据：t6 审阅 `review-task-3.md`（F-01 high / F-02 medium / F-03–F-08 low）与 captain 优先级要求（F-01/F-02 必须，F-03–F-08 顺手修，不只加 DOM 断言）
- 结论：**8 条 findings 全部修复并补真实回归；F-01 用 headless Edge 复跑 t6 探针，3 个原 FAIL 全转 PASS（7/7）；F-02 新增断言接地快照并覆盖“回显淘汰来源槽”时序；客户端 59 files / 369 tests 全绿；typecheck 0；build 0；t12 UI 84/84、engine 244/244 无回归。**

---

## 1. 逐条修复

### F-01（high）Enter/Space 被全局键盘吞掉，按钮不可键盘激活

**文件**：`src/ui/hooks/useKeyboard.ts`
**修复**：Enter/Space 分支前新增 `isInteractiveTarget(target)`，排除：
`button, a, input, textarea, select, dialog, [role=button], [role=tab], [contenteditable=""], [contenteditable="true"], [role=dialog]`。
- 交互目标/对话框内直接 return，让浏览器原生激活按钮、链接、页签；不再 `preventDefault`、不再调用全局 `onExecute`。
- 只有 body/非交互目标才 `preventDefault + onExecute`；Space 因此不会吞掉按钮的原生行为/滚动。
- `isTextEntry` 仍在更早位置拦截 textarea/input 的普通键，保持「输入框内 Enter 由 Composer 发送」。
- 原有 Alt+1/2、Alt+D、Esc、1–5、s、u、?、t 路径不变。

**回归**（`tests/ui/keyboard.test.tsx` 新增 3 条）：
- 按钮上的 Enter/Space 不被取消（`fireEvent.keyDown` 返回 true）且真正激活：采纳建议、工具页签（Enter+Space）、提交按钮；实键盘 `userEvent.keyboard`。
- 鼠标对照：采纳 / 切工具页签 / 换一批 / 提交仍正常。
- 输入框内 Enter 仍发送（保留原行为）。
- **真实浏览器**：`verify/t6-keyboard-cdp.mjs`（headless Edge + preview + CDP 键盘事件）复跑：
  - 原 3 个 FAIL：`kb.enterActivatesAcceptButton`、`kb.enterActivatesToolTab`、`kb.spaceActivatesToolTab`、`kb.enterActivatesSubmitButton` → 全 PASS；
  - 鼠标对照 / textarea Enter / 无异常全 PASS，共 **7/7**。日志 `logs/t19-keyboard-cdp.log`、`logs/review-t6-keyboard-report.json`。

### F-02（medium）效果窗用 after 窗口重算接地，write/send 回显淘汰来源槽时误报“无依据”

**文件**：`src/engine/types.ts`、`src/engine/actions/shared.ts`、`src/engine/effect.ts`、`src/storage/save.ts`
**修复**：
- `Statement` 新增可选 `grounding: Record<FactId, 'verbatim'|'summary'|'none'>`；`emitStatement` 在**断言结算时**把每个断言/需原文事实的 `collectGrounding` 级别写入快照（此时回显尚未入窗口）。
- `copyState` 深拷贝该快照（不共享引用）。
- `buildTurnEffect` 的 `asserted[].ground` 优先读 `statement.grounding[factId]`，旧存档无该字段才回退 `collectGrounding(after)`；grounding 行与 T1 提示均使用同一快照，不再与 `violations` 矛盾。
- 存档 `isStatementShape` 可选校验 grounding（值只能是 verbatim/summary/none）；老档缺省仍合法。

**回归**：
- 新增 `tests/engine/effectGroundingSnapshot.test.ts`：L2 读 7 次占满窗口 → `write_file` 写入 `决定一：灰度 5% 观察 30 分钟`（回显淘汰 notes 来源槽）→ statement `ungroundedFacts=[]`、`violations=[]`；效果窗 `ground !== 'none'`、tips 不含「不在你的窗口里」。
- **修复前红**：`expected 'none' not to be 'none'`。修复后绿。
- `tests/storage/save.test.ts` 新增：grounding 随存档往返；老档删除该字段仍可迁移。

### F-03（low）“忽略建议”跨回合残留

**文件**：`src/ui/hooks/useSuggestions.ts`
**修复**：`requestKey` 变化时 `setDismissed([])`（新回合/撤回/上下文变化都清空），不再让固定 id（`local-1..3`/`s1..3`）永久隐藏下一回合的新内容。
**回归**：`tests/ui/suggestions.test.tsx` 新增「新回合会清空 dismissed」——忽略 `local-1` 后 step 变化，下一轮重新出现。**修复前红**：`expected ['local-2','local-3'] to include 'local-1'`。

### F-04（low）撤回后建议不刷新

**文件**：`src/ui/hooks/useSuggestions.ts`
**修复**：requestKey 纳入 `state.undo.count`、上下文槽 id/createdStep/stale、记忆便签 id/fidelity/fact 数、`invalidatedFacts`；撤回只回滚内容、不改 step，但现在会触发一次重新请求。
**回归**：`tests/ui/suggestions.test.tsx` 新增「撤回改变上下文后建议会重新请求」——search → undo，`suggestReply` 调用数 1→>1。**修复前红**：`expected 1 to be greater than 1`。

### F-05（low）被拒建议原因不可见

**文件**：`src/ui/hooks/useSuggestions.ts`（已有 rejected）、`SuggestionBar.tsx`、`Composer.tsx`、`GameScreen.tsx`
**修复**：详细模式下在建议区渲染 `suggestions__rejected`（`data-testid="suggestions-rejected"`）：被拒文本 + 原因「未命中任何已接地事实（采纳前二次校验）」；紧凑模式隐藏。默认仍不展示无依据建议，采纳/编辑/忽略逻辑不变。
**回归**：新增 `tests/ui/suggestionRejected.test.tsx`：详细模式显示文本/原因，紧凑模式隐藏。

### F-06（low）复盘建议详细模式 5 条未实现

**文件**：`src/engine/debrief.ts`、`src/ui/screens/GameScreen.tsx`
**修复**：`buildDebrief(state, result, { detailMode })` 透传；`buildAdvice` 删除硬编码 `detail=false`，改用 `debriefAdviceLimit(detailMode)`（3/5）；GameScreen 提交结算时传入当前 `detailMode`。
**回归**：`tests/engine/debrief.test.ts` 新增：同一状态紧凑 `advice.length=3`、详细 `=5` 且与 `debriefAdviceLimit(true)` 一致。

### F-07（low）效果窗详细模式缺源事件 id / 原始值

**文件**：`src/engine/types.ts`（`DeltaRow` 可选 `sourceEventId`/`raw`）、`src/engine/effect.ts`、`src/ui/components/EffectWindow.tsx`
**修复**：
- 资源行填 `sourceEventId=reasonEvent.id`、`raw={before,after,delta}`；上下文行填 slot_added/evicted 事件 id + 占用前后；objective 行填 raw 前后布尔；grounding 行填 raw 前后级别。
- 详细模式（`showDetails`）渲染 `delta__source`（`data-testid=delta-source-<id>`）：`源：evt-x · raw={...}`；紧凑模式不渲染。
**回归**：`tests/engine/effect.test.ts` 断言 trust 行有 sourceEventId/raw；`tests/ui/effectWindow.test.tsx` 断言详细模式渲染 `evt-` 与 `raw=`。

### F-08（low）工具 schema 卡缺参数说明

**文件**：`src/ui/components/ToolJsonEditor.tsx`
**修复**：采用验收允许的第二种方案（不改 `toolJsonSchema` 的既有精确形状），在 schema 卡下新增参数说明表 `data-testid="tool-params"`：每行参数名 / label / 类型（choice 展示可选值）/ 必填或可选 / `help`（如有）。
**回归**：`tests/ui/toolJsonEditor.test.tsx` 新增 search_docs 参数表断言（关键词、query、必填、text）。

---

## 2. 红→绿证据（修复前先测）

```text
# F-01（真实 Edge t6 探针，修复前）
FAIL kb.enterActivatesAcceptButton  {"enterDraft":""}
FAIL kb.enterActivatesToolTab       {"before":"false","after":"false"}
FAIL kb.spaceActivatesToolTab       {"spaceBefore":"false","spaceAfter":"false"}
FAIL kb.enterActivatesSubmitButton  {"submitHint":false}

# F-01 修复后（同一探针）
PASS kb.controlMouseAccept
PASS kb.enterActivatesAcceptButton
PASS kb.enterActivatesToolTab
PASS kb.spaceActivatesToolTab
PASS kb.enterActivatesSubmitButton
PASS kb.enterSendsInTextarea
PASS kb.noExceptions
→ 7/7，exit 0

# F-02 新增效果窗探针（修复前）
× 事实 notes.dec1 结算时有依据，效果窗不能显示 none: expected 'none' not to be 'none'

# F-03 跨回合 dismissed（修复前）
× expected [ 'local-2', 'local-3' ] to include 'local-1'

# F-04 撤回刷新（修复前）
× expected 1 to be greater than 1
```

修复后上述定向文件 **56/56** 通过；全量 **59 files / 369 tests**。

---

## 3. 门禁与回归探针

```text
$ npm run test:client
Test Files  59 passed (59)
     Tests  369 passed (369)        # 基线 356 + 13（keyboard 4、suggestions 2、F-02 1、F-05 1、F-06 1、F-07 2、F-08 1、save 1）
exit 0                              # logs/t19-client.log

$ npm run typecheck:client
> tsc -p tsconfig.json --noEmit    （无输出）exit 0   # logs/t19-typecheck.log

$ npm run build:client
✓ built in 739ms
dist/assets/index-Cd1VBLbs.css   64.52 kB │ gzip: 12.54 kB
dist/assets/index-DPKHD_5M.js   361.06 kB │ gzip: 119.31 kB
exit 0                              # logs/t19-build.log

$ node .superpowers/sdd/agent-internals-v2/verify/t6-keyboard-cdp.mjs
7/7 PASS，exit 0                    # logs/t19-keyboard-cdp.log

$ node .superpowers/sdd/agent-internals-v2/verify/ui.mjs preview
84/84 PASS，exit 0                  # logs/t19-ui-preview.log

$ npx tsx .superpowers/sdd/agent-internals-v2/verify/engine.ts
244/244 PASS，exit 0                # logs/t19-engine.log（玩法/计分未变）
```

---

## 4. 变更文件（全部在 src/、tests/、.superpowers）

**产品（13）**：
`src/ui/hooks/useKeyboard.ts`、`src/ui/hooks/useSuggestions.ts`、`src/ui/components/SuggestionBar.tsx`、`src/ui/components/Composer.tsx`、`src/ui/components/ToolJsonEditor.tsx`、`src/ui/components/EffectWindow.tsx`、`src/ui/screens/GameScreen.tsx`、`src/engine/types.ts`、`src/engine/actions/shared.ts`、`src/engine/effect.ts`、`src/engine/debrief.ts`、`src/storage/save.ts`、`src/styles/components.css`

**测试（9，含 2 新增）**：
`tests/ui/keyboard.test.tsx`、`tests/ui/suggestions.test.tsx`、`tests/ui/suggestionRejected.test.tsx`（新）、`tests/ui/effectWindow.test.tsx`、`tests/ui/toolJsonEditor.test.tsx`、`tests/engine/effectGroundingSnapshot.test.ts`（新）、`tests/engine/effect.test.ts`、`tests/engine/debrief.test.ts`、`tests/storage/save.test.ts`

**证据/报告**：`task-19-report.md`、`logs/t19-{client,typecheck,build,keyboard-cdp,ui-preview,engine}.log`、`logs/review-t6-keyboard-report.json`（探针重新生成）。

未修改：`server/`、`shared/`、`scripts/`、`tests/server/`、`package*.json`、`vite.config.ts`、`vitest*.config.ts`、`tsconfig*.json`、`docs/`、`README.md`、`.gitignore`、`index.html`（本轮开始后 mtime 均未变）。无新增依赖。

> 兼容性说明：`Statement.grounding` 是**可选**字段，存档 v2 schema 版本不变；老档缺省该字段仍可读并回退当前窗口计算。`DeltaRow.sourceEventId/raw` 只存在于运行时报告（不落盘）。

---

## 5. 验收映射（按合同 8 条顺序）

| # | 验收 | 状态 | 证据 |
|---|---|---|---|
| 1 | Enter/Space 前置排除 button/a/input/textarea/select/[role=button]/[role=tab]/[contenteditable]/dialog；只对 body/非交互执行；Space 仅在非交互 preventDefault；键盘/鼠标回归（采纳/工具页签/提交/换一批/Space），保留输入框 Enter 发送 | ✅ | `useKeyboard.ts` `isInteractiveTarget`；`keyboard.test.tsx` 3 条新增；真实 Edge `t6-keyboard-cdp` 7/7（3 原 FAIL 转 PASS）；textarea Enter 保留 |
| 2 | emitStatement 记录断言接地快照（新字段，save 可选校验）；effect asserted/T1 用快照；补窗口满 write 成功无违规、效果窗有依据且无 T1 的回归 | ✅ | `Statement.grounding` + `emitStatement` + effect 快照 + save 可选校验；`effectGroundingSnapshot.test.ts`；save 往返/老档测试；修复前红输出 |
| 3 | requestKey 变化清空 dismissed（或回合键+内容 hash）；补跨回合测试 | ✅ | `useSuggestions` requestKey effect；`suggestions.test.tsx` 跨回合；修复前红 |
| 4 | undo.count 或 context/memory/invalidatedFacts 版本纳入 requestKey；撤回后 reload；补测试 | ✅ | `useSuggestions` requestKey 纳入 undo.count/context/memory/invalidatedFacts；`suggestions.test.tsx` 撤回刷新；修复前红 |
| 5 | 详细模式展示 rejected（文本+原因），或草稿预览标注「无依据建议」；补组件测试 | ✅ | `SuggestionBar` rejected 区（详细模式）+ 原因；`suggestionRejected.test.tsx` |
| 6 | buildDebrief(state,result,{detailMode}) 透传 debriefAdviceLimit（3/5） | ✅ | `debrief.ts` options + `debriefAdviceLimit`；GameScreen 透传；`debrief.test.ts` 3 vs 5 |
| 7 | DeltaRow 可选 sourceEventId/raw，buildTurnEffect 填充，详细模式渲染 | ✅ | types/effect/EffectWindow；`effect.test.ts` + `effectWindow.test.tsx` |
| 8 | toolJsonSchema property description 或 schema 卡参数说明表；补组件断言 | ✅ | 采用参数说明表（label/类型/必填/help），不改 schema 精确形状；`toolJsonEditor.test.tsx` |

---

## 6. 未覆盖 / 已知边界

1. **F-01 Space 滚动**：验证了按钮上 Space 不被 `preventDefault` 且原生激活成功；未在真实浏览器测量整页像素滚动位移（headless 探针只做按钮激活）。dialog 内非交互目标的 Enter 已在代码排除，未单独造对话框空白区点击测试。
2. **F-02** 只回归了 `write_file` 淘汰来源槽的路径；`send_message` 共用 `emitStatement`，未单独构造淘汰场景。旧存档无 grounding 时仍回退当前窗口（设计如此，无法追溯历史）。
3. **F-03/F-04** 在 hook 层测试（不是完整跨回合 UI 截图）；F-05 的被拒原因目前是统一说明，不逐条列出未命中的 fact/label 差异。
4. **F-06** 详细模式 5 条在引擎测试覆盖，未单独用浏览器打开复盘并切详细模式验证 UI 条数。
5. **F-07** objective 行没有对应目标事件 id（引擎不产 objective 事件），只填 raw；资源/上下文/grounding 行有 sourceEventId。
6. **F-08** 选择在 UI 加参数说明表，而非改 `toolJsonSchema` 的 property description（避免破坏既有 schema 精确断言/服务端契约）；schema 卡仍展示原 JSON Schema。
7. 未测真实 LLM 网络/真实 key；所有建议回退与用户模拟仍走 mock/脚本。未改玩法/计分；engine 244/244 与 t12 UI 84/84 为回归证据。
