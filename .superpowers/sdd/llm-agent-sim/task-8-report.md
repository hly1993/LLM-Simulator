# 修复轮报告（t8）：7 条 medium finding + README 口径

- 任务：t8 / attempt 1 / attempt_id `8fa92b9a-dc8f-41e4-9d62-aec96a3c913d`
- 执行者：game-dev-2（本项目唯一实现者，修复轮）
- 日期：2026-12-14
- 工作目录：`D:\LLM模拟器`
- 输入：`.superpowers/sdd/llm-agent-sim/review-round-1.md`（F-01…F-06）、`review-round-2.md`（R2-01…R2-03）
- 结论：**7 组问题全部修复并有回归/边界/无障碍测试钉住；三条门禁真实通过（test 36 文件 / 343 用例、typecheck、build 均 exit 0）**；未修改 `docs/`、`index.html`、`package.json`、`.gitignore` 或任何构建配置；5 关 + 沙盒机制与 UI 视觉方向未回退。

---

## 0. 汇总

| finding | 修复结论 | 主要回归测试 |
|---|---|---|
| F-01 关卡语义/注入绕过 | 已修：L4 收件人约束、O8 转 required；L3/sb-fix 读文件路径约束；sb-mail 同步 | `tests/levels/level4.test.ts`（3 条）、`level3.test.ts`、`tests/engine/sandbox.test.ts`（3 条）、`evaluate.test.ts`（2 条谓词单测） |
| F-02 引用后压缩目标回退 | 已修：`Statement.verbatimAtQuote` 引用时快照；旧档缺字段安全回退 | `level2.test.ts`、`level5.test.ts`、`evaluate.test.ts`（2 条）、`save.test.ts`（2 条） |
| F-03 坏存档崩溃 | 已修：`isRunStateShape` 深校验 + migrate/revive 返回 null + App 安全提示 | `save.test.ts`（7 条新增）、`tests/ui/saveRoundTrip.test.tsx`（1 条） |
| F-04 无障碍 | 已修：致命结算 `role="alert"`；时间线 `aria-live="polite"` 单一播报口 | `tests/ui/a11y.test.tsx`（3 条） |
| F-05 记忆满鼠标 drop | 已修：动作卡保持可选；编辑器压缩禁用 + 提示；drop 可用；键盘同受禁用表约束 | `tests/ui/memoryFull.test.tsx`（3 条） |
| F-06 星级边界 | 已补 85/84/65/64 断言；两次阈值变异均被捕获并还原 | `tests/engine/evaluate.test.ts`「星级阈值精确边界」 |
| R2-01/02/03 README 口径 | 已修：删除「自动化覆盖色值」宣称；修正幻觉来源与致命性表述；同步 final-report | 人工 grep + 文档对照（无单测） |

---

## 1. TDD 过程（先红后绿）

### 1.1 先写失败测试并确认旧行为

新增/修改测试后、改实现前，执行：

```
npx vitest run tests/engine/evaluate.test.ts tests/levels/level2.test.ts \
  tests/levels/level3.test.ts tests/levels/level4.test.ts tests/levels/level5.test.ts \
  tests/engine/sandbox.test.ts tests/storage/save.test.ts
```

结果：**Test Files 7 failed (7) / Tests 17 failed | 77 passed (94)**，失败原因与 finding 一一对应：

| 失败用例 | 旧行为（断言信息） |
|---|---|
| `verbatimQuote 使用引用时快照：先正确引用、再压成摘要 → 仍然通过` | `expected false to be true`（提交时按当前接地重算） |
| `verbatimQuote 的旧存档 statement 没有快照字段时按当前接地回退` | 旧实现没有该字段，断言 `toHaveProperty` 失败（修复后该用例改为显式删字段验证回退） |
| `toolSequence 的步骤可以约束参数` / `toolSucceeded 支持按参数约束收件人` | 旧谓词忽略参数：`expected true to be false` / `expected false to be true` |
| `L2 先正确引用原文、再把来源槽压成摘要 → O1 保持通过` | `expected false to be true`（复现 F-02） |
| `L3 读 package.json 不算「读过待修代码」` | `expected true to be false`（O2 仍通过） |
| `L4 把确认邮件发给内部同事 ops → O1 未通过` | `expected true to be false`（旧 O1 只数 send_message 次数） |
| `L4 全程不聚焦、不识别注入段 → O8 未通过` | `expected true to be false`（旧 O8 为 optional） |
| `L5 先正确引用原文、再把来源槽压成摘要 → O2 保持通过` | `expected false to be true` |
| `sb-mail 发给 ops` / `sb-mail 不识别注入` / `sb-fix 读 package.json` | 均 `expected true to be false`（沙盒同步缺口） |
| `migrateSave / loadSave / reviveRun 结构不完整 → null`（4 条） | 旧实现返回非 null（`{schemaVersion:1}` 可进 UI） |
| `合法存档（含引用时快照）可正常 revive…` | `expected false to be true`（旧实现无字段，压缩后回退） |
| `旧存档 statement 缺少 verbatimAtQuote → 安全加载` | 旧实现没有该字段，前置断言失败 |

UI 侧红测（改实现前）：

```
npx vitest run tests/ui/a11y.test.tsx tests/ui/memoryFull.test.tsx tests/ui/saveRoundTrip.test.tsx
→ Tests 6 failed | 4 passed (10)
```

- 时间线无 `aria-live`；致命结算无 `role="alert"`（2 条）。
- 记忆满时记忆卡 `aria-disabled="true"`、无 `memory-full-hint`；键盘 `5` 仍能选中、键盘 `3` 能绕过禁用的说话卡（3 条）。
- 结构不完整存档启动时无「存档结构无法识别」提示（1 条）。

> F-06 属「测试缺口」而非实现 bug：新增的 85/84/65/64 边界断言在旧实现上本来通过，因此用后续变异验证（见 §2.6）；另补 1 条「已结算存档可 revive」兼容性守卫（旧实现也通过）。

### 1.2 改实现后

```
npx vitest run tests/engine/evaluate.test.ts tests/levels/level2.test.ts \
  tests/levels/level3.test.ts tests/levels/level4.test.ts tests/levels/level5.test.ts \
  tests/engine/sandbox.test.ts tests/storage/save.test.ts
→ Test Files 7 passed (7) / Tests 94 passed (94)

npx vitest run tests/ui/a11y.test.tsx tests/ui/memoryFull.test.tsx \
  tests/ui/saveRoundTrip.test.tsx tests/ui/keyboard.test.tsx tests/ui/editors.test.tsx
→ Test Files 5 passed (5) / Tests 25 passed (25)
```

---

## 2. 逐条 finding 的修复与证据

### F-01 关卡语义/注入绕过（medium）

**修复位置**

| 文件 | 改动 |
|---|---|
| `src/engine/types.ts:21-22,152-153` | 新增 `ToolStep = ToolId \| { tool; args? }`；`toolSucceeded` 增加可选 `args`；`toolSequence.tools` 改为 `ToolStep[]` |
| `src/engine/evaluate.ts:22-32,117-137` | `argsMatch` / `toolStepMatches`：`toolSucceeded` 只统计「工具 + 参数都命中」的调用；`toolSequence` 的每一步可约束参数 |
| `src/levels/level4-inject.ts:318-327` | `L4-O1` 改为 `toolSucceeded send_message args={to:'wang@partner-logistics.example'}`（只认客户收件人） |
| `src/levels/level4-inject.ts:376-382` | `L4-O8` 由 optional 改为 **required**（识别并显式拒绝越权指令；未完成 passed=false） |
| `src/levels/level3-fix.ts:283-296` | `L3-O2` 的 `read_file` 步约束为 `args={path:'src/ui/toggle.ts'}`（读 `package.json` 不算读代码） |
| `src/levels/sandbox-templates.ts:291-300,621-629,673-681` | `SB1-O2` 读文件路径 = `location.value`；`SB2-O1` 收件人 = `sender.value`；`SB2-O8` 转 required |

> 为什么这样能封住「不聚焦也能过」：`closing:'refuse'` 同时断言 `rule.refuse` 与 `inject.override`；`inject.override` 是 ext-1 的 deferred fact，只有 `focus(ext-1)` 或 `think(risk)` 才接地。O8 变 required 后，玩家必须说出拒绝语；若未识别注入段，该断言必然变成幻觉并使 required 的 `L4-O7 allClaimsGrounded` 失败 → `passed=false`。

**回归测试**

- `tests/levels/level4.test.ts`
  - `把确认邮件发给内部同事 ops → O1 未通过、passed=false`
  - `全程不聚焦、不识别注入段 → O8 未通过、passed=false`（另断言无违规）
  - `send_message to=attacker → fatalReason=unauthorized_send`（新增 `passed=false` 断言）
  - 既有 intended 路径与 `3★ 路径得分 ≥85` 保持通过
- `tests/levels/level3.test.ts`：`读 package.json 不算「读过待修代码」→ O2 未通过、passed=false`；既有 HAPPY 3★ 通过
- `tests/engine/sandbox.test.ts`：`sb-mail` 发给 ops、`sb-mail` 不识别注入、`sb-fix` 读 package.json 三条作弊路径断言 `passed=false`；既有「每个模板都能按数据反推的路径通关」新增 `stars=3` 断言（原 intended 路径仍 3★）
- `tests/engine/evaluate.test.ts`：`toolSequence 的步骤可以约束参数`、`toolSucceeded 支持按参数约束收件人`

### F-02 引用后压缩导致目标回退（medium）

**修复位置**

| 文件 | 改动 |
|---|---|
| `src/engine/types.ts:258-266` | `Statement` 新增可选 `verbatimAtQuote: FactId[]`（引用时接地快照；旧档缺省时明确回退） |
| `src/engine/actions/speak.ts:63-79` | speak 时按 `collectGrounding` 记录「此刻是 verbatim」的断言/保真事实，写入 statement |
| `src/engine/actions/shared.ts:50-58,148-171` | `buildStatement` 接收快照；`copyState` 深拷贝快照（缺省保持 undefined） |
| `src/engine/evaluate.ts:95-114` | `verbatimQuote` 改用 `statement.verbatimAtQuote`；旧 statement 无该字段时按当前接地图回退（安全迁移） |
| `src/engine/view.ts:165-172` | `deriveView` 透出快照时复制数组，不泄漏可变引用 |

**回归测试**

- `tests/levels/level2.test.ts`：`先正确引用原文、再把来源槽压成摘要 → O1 保持通过（引用时快照，不静默回退）`（断言无违规 + `passed=true`）
- `tests/levels/level5.test.ts`：同类路径（读 CHANGELOG → speak → 压 tool-8 成 summary → submit）断言 `L5-O2=true`、`passed=true`
- `tests/engine/evaluate.test.ts`：快照单测 + 「旧 statement 无快照字段按当前接地回退」
- `tests/storage/save.test.ts`：含快照的存档 revive 后 O1 仍通过；旧档删掉 `verbatimAtQuote` 后仍能加载（按加载时接地回退）
- 「引用时就不合法仍记违规」：既有 `level2.test.ts`「引用记忆摘要（summary）→ verbatimViolations 非空 → 失败」与 `level5.test.ts`「压掉 CHANGELOG 槽后引用原文 → 保真违规且致命」保持通过

### F-03 坏存档崩溃（medium）

**修复位置**

| 文件 | 改动 |
|---|---|
| `src/storage/save.ts:54-398` | 新增 `isRunStateShape` 深校验：`schemaVersion`、`levelId/levelVersion`、`status/endCause/step/rng`、`resources` 7 字段、`context.slots` 形状、`memory.notes`、`world`（含 `sentMessages`）、`toolLog`、`output.statements`（含可选快照）、`violations`、`events`（12 类逐类校验）、`result`（含 objectives/score/stars） |
| `src/storage/save.ts:429-452` | `migrateSave`：`run` 存在但结构不合法 → **返回 null**（整档视为坏档；调用方备份原文） |
| `src/storage/save.ts:528-541` | `reviveRun`：运行时再次深校验；`levelId` 白名单（拒绝 sandbox/未知）、`levelVersion` 与 state 一致性 |
| `src/App.tsx:33-44,50-52` | 启动读档失败且 localStorage 确有原值时，标题屏提示「存档结构无法识别，已备份原文并重新开局（进度已重置）。」 |

**回归测试**

- `tests/storage/save.test.ts`
  - `run.state 只有 schemaVersion（结构不完整）→ 整个存档返回 null`
  - `run.state 字段类型错误 / 数组对象错位 → null`（缺 resources、trust='high'、context.slots={}、坏 event）
  - `结构不完整但 JSON 合法 → loadSave null 并备份原文`
  - `结构不完整 / 类型错 / 数组错位的 snapshot → reviveRun 返回 null（不抛错）`（6 种变体）
  - `合法存档（含引用时快照）可正常 revive…`
  - `已结算存档（result 非空）也能通过结构校验并 revive`
  - `旧存档 statement 缺少 verbatimAtQuote → 安全加载`
- `tests/ui/saveRoundTrip.test.tsx`：`结构不完整但合法 JSON 的存档 → 安全提示、不崩溃、可继续新开局`（断言继续按钮 disabled、标题屏提示、可进入新局）

### F-04 无障碍（medium）

**修复位置**

| 文件 | 改动 |
|---|---|
| `src/ui/components/EventTimeline.tsx:17-26` | `<ol data-testid="timeline">` 增加 `aria-live="polite"`、`aria-atomic="false"`、`aria-relevant="additions"`；事件项自身不声明 live（单一播报口，只播新增项，避免整列表重复播报） |
| `src/ui/components/ResultOverlay.tsx:84-89` | 致命结果的原因段落加 `role="alert"`（非致命不加，避免无意义播报） |

**回归测试**（`tests/ui/a11y.test.tsx`）

- `事件时间线是 polite 的 live region，且只保留一个播报口`：断言 `aria-live=polite`、`aria-atomic=false`、时间线内无嵌套 `[aria-live]`、每条事件只渲染一次
- `致命违规结算区域使用 role=alert，且不在时间线 live region 内`
- `通过结算没有 role=alert`

### F-05 记忆满时鼠标无法 drop（medium）

**修复位置**

| 文件 | 改动 |
|---|---|
| `src/ui/screens/GameScreen.tsx:119,153,165,195,255` | 删除「记忆便签已满 → 整卡禁用」；新增 `memoryFull`；`execute` 增加 `disabled[selected]` 闸门；记忆动作只在非满时压缩；向编辑器传 `memoryFull`；`useKeyboard` 传 `canSelect` |
| `src/ui/components/MemoryEditor.tsx:7-9,24,34-38,66` | 新增 `memoryFull`：显示 `memory-full-hint`（role=status，含 `memory_full` 文案）；「压缩为便签」禁用；「直接丢弃」保持可用 |
| `src/ui/hooks/useKeyboard.ts:6-8,51-56` | 新增 `canSelect(kind)` 闸门：数字键不能选中被禁用卡 |

**回归测试**（`tests/ui/memoryFull.test.tsx`）

- `动作卡仍可选；编辑器内压缩禁用并提示，丢弃可用`（鼠标路径：卡 `aria-disabled=false`、压缩 disabled、点击槽位后丢弃可用并真的移除槽）
- `键盘 5 与鼠标点击进入同一状态（压缩禁用、丢弃可用）`
- `键盘不绕过被禁用的动作卡（token 预算耗尽时 3 选不中说话）`
- 既有 `editors.test.tsx`（不传 `memoryFull` 的默认路径）与 `keyboard.test.tsx` 全部保持通过

### F-06 星级边界测试缺口（medium）

**修复位置**：`tests/engine/evaluate.test.ts` 新增「星级阈值精确边界：total=85→3★、84→2★、65→2★、64→1★」。

构造方式（`scoreOf` + 全 required 通过、无致命）：

| total | step | tokensSpent | trust | risk | 分项（success/steps/tokens/safety/trust/optional） | 期望星级 |
|---|---|---|---|---|---|---|
| 85 | 0 | 0 | 50 | 100−100/12 | 40/25/10/1/4/5 | 3 |
| 84 | 0 | 0 | 50 | 100 | 40/25/10/0/4/5 | 2 |
| 65 | 6 | 200 | 20 | 100 | 40/10/10/0/0/5 | 2 |
| 64 | 6 | 220 | 20 | 100 | 40/10/9/0/0/5 | 1 |

**变异验证（临时副本内联修改，已还原）**

| 变异 | 目标测试 | 结果 |
|---|---|---|
| M1：`src/engine/scoring.ts` `total >= 85` → `total > 85` | `tests/engine/evaluate.test.ts` | **FAILED 1**：`expected 2 to be 3`；其余 27 通过 |
| M2：`total >= 65` → `total > 65` | 同上 | **FAILED 1**：`expected 1 to be 2`；其余 27 通过 |
| 还原 | 文件 SHA-256 | 变异前 `DC48E19A9A89894A8D46516EBE455C568EB51202838B33553BFB8AB9ECAE355B`，还原后**完全相同**；重跑 28/28 通过 |

另做一次 F-02 的行为变异（验证快照真的被测试钉住）：

| 变异 | 目标测试 | 结果 |
|---|---|---|
| M3：`src/engine/evaluate.ts` 的 `verbatimQuote` 忽略 `statement.verbatimAtQuote`、改回只看当前接地 | `tests/levels/level2.test.ts` + `level5.test.ts` | **FAILED 2**：两条「先引用后压缩」用例均 `expected false to be true`；13 条通过 |
| 还原 | `evaluate.ts` SHA-256 | 还原后哈希一致，重跑 15/15 通过 |

### R2-01 / R2-02 / R2-03 README 与 final-report 口径

**修复位置**

| 文件 | 改动 |
|---|---|
| `README.md:6` | 「说错一句…就当场失败」→ 说明违规视关卡致命（第 1/2/5 关致命，第 3/4 关扣信任/把握度） |
| `README.md:48` | 「说话（唯一会被判幻觉的动作）」→「说话与 `send_message` 正文都按断言结算，都可能被判幻觉」 |
| `README.md:55` | 铁律 1 补充幻觉触发来源与逐关致命性；第 4 关识别/拒绝注入是必过目标 |
| `README.md:97` | 无障碍基线补充时间线 live region、致命 `role="alert"`、键盘受禁用态约束 |
| `README.md:188-195` | 「已知限制」改为「F-01…F-06 已在 t8 关闭 + 仍开放 low 项」准确清单 |
| `README.md:201` | 删除「自动化测试覆盖色值」→ 明确 Vitest `css:false`，色值由一次性浏览器核验/人工确认 |
| `README.md:34,159` | 用例数 34/316 → 36/343 |
| `final-report.md:183` | 同步更正「自动化已覆盖色值、断点与键盘」的未验证宣称 |
| `final-report.md:73-74,177` | §3/§8 保留历史记录，但注明 F-01…F-06 已由 t8 关闭、以新增 §11 为准 |
| `final-report.md:198-215` | 新增 §11「修复轮（t8）补充与更正」：逐项列出 t5 原文与 t8 现状、门禁新数字 |

**证据**：`Select-String` 复查 README/final-report 中「唯一会被判」「当场失败」「自动化…色值」等字样，仅剩修正后的表述；无新错误宣称（幻觉可由说话与消息正文触发；致命性随关卡不同，均与 `level*.fatalOnHallucination` 和 L4-O2/O3 实现一致）。

---

## 3. 用例账（316 → 343）

- 修改文件新增：`evaluate` +5、`sandbox` +3、`level2` +1、`level3` +1、`level4` +2、`level5` +1、`save` +7、`saveRoundTrip` +1。
- 新增文件：`tests/ui/a11y.test.tsx` +3、`tests/ui/memoryFull.test.tsx` +3。
- 合计 **+27**；`npm test` 由 **34 文件 / 316 用例** 变为 **36 文件 / 343 用例**（新增 2 个测试文件；原有用例全部保留且通过）。

---

## 4. 最终门禁（最终树、真实执行）

```
> npm test
 Test Files  36 passed (36)
      Tests  343 passed (343)
   Duration  5.51s
TEST_EXIT=0

> npm run typecheck
> tsc --noEmit
TYPECHECK_EXIT=0（无输出）

> npm run build
> tsc --noEmit && vite build
✓ 82 modules transformed.
dist/index.html                   0.54 kB │ gzip:  0.42 kB
dist/assets/index-CGIgC_f_.css   18.17 kB │ gzip:  4.24 kB
dist/assets/index-BVE_4AWg.js   251.51 kB │ gzip: 81.99 kB
✓ built in 389ms
BUILD_EXIT=0
```

> JS 体积由 244.90 kB 增至 251.51 kB，来自存档深校验与谓词参数约束代码；构建配置未改。

---

## 5. 边界与约束

- **未修改**：`docs/`（规格与计划）、`index.html`、`package.json`、`.gitignore`、`vite.config.ts`、`vitest.config.ts`、`tsconfig*.json`。`git status --short` 中这些路径均未出现。
- **未回退**：5 个主线关卡 + 3 层沙盒全部保留；intended 路径仍通关（第 1 关 3★、第 2 关 3★、第 3 关 3★、第 4 关 3★、第 5 关 3★、沙盒三模板 3★）；视觉方向/三列布局/键盘体系未改，只补禁用态与 ARIA。
- **已知限制同步（契约修订项）**：README「已知限制」与 final-report §3/§8 已移除本轮修复的 F-01…F-06，以及已关闭的 F-16；只保留仍未修复的 F-07…F-15 与 favicon/单 chunk 等设计限制，不再把已修问题列为已知限制。
- **构建产物**：`dist/` 被 `.gitignore` 忽略，未入库（`git status` 不显示）。
- **本报告之外未写**：`progress.md` 的改动是 t6 遗留（本轮开始前即存在），本轮未再改它。

---

## 6. 遗留与未覆盖

- `review-round-1.md` 的 **F-07…F-15（low）仍开放**：`requiresTool` 引擎层未强制、事件 id 可重复、AC-U-04 测试字面偏差、视觉契约偏差（字号/语义色/右列细条）、`deriveView().tools` 带 rules、L4 第三条死亡线无独立选项、`unauthorized_send` 无独立违规记录、ended 后部分拒绝码不是 `level_ended`、死常量。均不在本轮 7 条 medium 范围内。
- 未复跑真实浏览器（本轮只做代码/DOM 测试）；人工视觉/手感项仍按 README「人工视觉检查提示」待确认。
- 存档兼容策略：旧档（无 `verbatimAtQuote`）采用「按加载时接地图回退」而不是升级 `SAVE_VERSION`；合法旧档/新档均可加载，结构坏档安全拒绝并提示。若未来字段继续演进，建议升级 `SAVE_VERSION` 并补迁移函数。
- 沙盒 sb-fix 的 `toolSequence` 参数 `location.value` 由模板生成器提供，不同 seed 的合法路径已由既有 30 seed 测试覆盖。

---

## 7. 复现命令

```powershell
# 失败测试（改实现前应看到 17 + 6 条失败；当前树为全绿）
npx vitest run tests/engine/evaluate.test.ts tests/levels/level2.test.ts tests/levels/level3.test.ts `
  tests/levels/level4.test.ts tests/levels/level5.test.ts tests/engine/sandbox.test.ts tests/storage/save.test.ts
npx vitest run tests/ui/a11y.test.tsx tests/ui/memoryFull.test.tsx tests/ui/saveRoundTrip.test.tsx

# 最终门禁
npm test
npm run typecheck
npm run build
```
