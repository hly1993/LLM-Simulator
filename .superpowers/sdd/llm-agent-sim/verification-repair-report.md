# 修复轮复验报告（t9）：7 条 medium 的独立复核与回归矩阵

- 任务：t9 / attempt 1 / attempt_id `b798dcbb-60ec-4504-abd4-f8c51fda8606`
- 角色：独立验证者（verifier-2），不修改产品代码
- 日期：2026-12-14
- 工作目录：`D:\LLM模拟器`
- 输入：`task-8-report.md`、`review-round-1.md`（F-01…F-06）、`review-round-2.md`（R2-01…R2-03）
- 结论：**PASS**。三条门禁真实通过；7 条 medium 的旧路径在**修复前基线（HEAD 5a98cc0 的 `src/`）**上全部复现，在**当前工作树**上全部封堵/修复；原 intended 路径仍 3★；未发现未修好或新引入的 blocker/high/medium 行为缺陷。仅 2 条 low 级文档计数瑕疵与若干既有 low 项，见 §7。
- 写入边界：只写 `.superpowers/sdd/llm-agent-sim/**`；`src/`、`tests/`、`docs/`、`README.md`、`package*.json`、`.gitignore`、构建配置、git 历史均未改动（见 §1.3 写入前后产品面哈希一致）。

---

## 0. 验收对照（逐条）

| # | 验收项 | 结果 | 证据 |
|---|---|---|---|
| 1 | 当前树 `npm test` / `typecheck` / `build` 真实执行并记录退出码；preview 首页/资源 2xx 后停服、无遗留进程 | **PASS** | §2：test 36 文件/343 用例 exit 0；typecheck exit 0；build 82 modules exit 0；preview `/` 200(607B)、JS 200(268437B)、CSS 200(18172B)，哈希与 `dist` 逐字节一致；按 PID 停止后无监听、无 preview 进程、不可达 |
| 2 | F-01 旧攻击面封堵：L4 发 ops / 不聚焦邮件 / 发 attacker；L3 读 package.json；沙盒同类，全部实测且原 intended 路径仍通关 | **PASS** | §4.1；旧基线 6 条断言失败（旧行为 `passed=true`），当前树全通过；L3/L4/sb-mail/sb-fix intended 均 `passed=true` 且 `stars=3` |
| 3 | F-02 引用快照成立：正确引用后压缩来源槽目标仍 met；非法引用仍违规；无新字段旧档安全加载 | **PASS** | §4.2；L2/L5 复现路径通过；先压缩后引用仍记 verbatim 致命；删 `verbatimAtQuote` 的旧档 `migrateSave`/`reviveRun` 非 null 且 `deriveView` 不抛 |
| 4 | F-03 多类结构损坏存档被安全拒绝且 UI 不崩；合法旧档/新档正常 | **PASS** | §4.3；14 条独立用例：`{schemaVersion:1}`、缺字段、类型错、数组/元素错位、result 损坏、sandbox/版本不符、revive 残缺快照均 null；两份坏档 UI 安全提示不崩；合法旧/新档正常 |
| 5 | F-04 `role=alert` 与 `aria-live=polite` 的 DOM 证据；F-05 notes 满时鼠标 drop 与键盘一致性证据 | **PASS** | §4.4/§4.5；jsdom 渲染真实 `GameScreen`/`ResultOverlay`/`EventTimeline` 断言；旧基线对应 2+3 条失败 |
| 6 | F-06 85/84/65/64 断言有效，临时副本阈值变异会失败（已还原）；README/final-report 无未验证宣称 | **PASS** | §4.6；独立 fixture 复算 85/84/65/64；M1 `>=85→>85` 与 M2 `>=65→>65` 均 1 条失败、`scoring.ts` 还原后哈希一致；R2-01/02/03 文案与代码一致（§4.7），仅 2 条 low 计数瑕疵 |
| 7 | 产品面哈希与未覆盖项写入报告；只改 `.superpowers`，未改产品文件 | **PASS** | §1.2/§1.3/§8；哈希前后一致（`6A130090…`），写入后 `git status` 仅多本报告 |

---

## 1. 绑定修订与产品面哈希

### 1.1 git 修订

```
HEAD  = 5a98cc0cb883b64787c0eefe02d73f29f95da808  (main)
TREE  = 738098e2c077f2e400fdac3f3fe3f96cce575dc6
父提交 = 0849a8a154f2c9e77f33175ba76c27df661db389
```

**重要口径**：t8 的修复尚未提交，`git diff HEAD` 有 24 个产品文件改动（+969/−68；`src/` 18 + `tests/` 6 + `README.md`），另有 2 个未跟踪新测试文件 `tests/ui/a11y.test.tsx`、`tests/ui/memoryFull.test.tsx`。因此本报告的结论绑定的是**当前工作树字节**，不是 HEAD 树；HEAD/tree 仅作溯源。集成时提交修复后 HEAD 会前移，需把新提交号写进集成报告并重新绑定。

### 1.2 产品面哈希（本次结论绑定）

聚合方法：相对路径（POSIX 分隔符）+ TAB + 单文件 SHA-256，按路径排序后以 `\n` 连接，对 UTF-8 字节取 SHA-256。全部文件均按实际字节计算（不区分换行符，Windows 工作树为 CRLF 的安全副本；git 的 LF/CRLF 警告不影响工作树字节）。

| 范围 | 文件数 | 聚合 SHA-256 |
|---|---|---|
| `src/**` | 58 | `6E6C194AC6933A4C897DC029A26A22C6B26A818751861EFF871B061A105F590A` |
| `tests/**` | 38 | `B7F5CAAF5D97E4FD4AC01E21275582179C3653A8B4799A7D48F4D2126E94CBD6` |
| 配置/文档面（`README.md`、`index.html`、`package.json`、`package-lock.json`、`vite.config.ts`、`vitest.config.ts`、`tsconfig.json`、`tsconfig.node.json`、`.gitignore`） | 9 | `1E1269F2786ACE0F519943CFE1E6EB237C04B91D4057D12B50067D3EFCDF0333` |
| **产品面合计**（以上全部） | **105** | **`6A130090BE7DFABF7C0E0021BE6FA6EFF1B149E71B8EE1FDB6A911AF35EBF8DC`** |

关键文件单哈希：

```
src/engine/evaluate.ts   352F2C4AF73CF1EBCD11804725A0A0CCD91691B01856E9AA6FA80FD072E4F5CF
src/engine/scoring.ts    DC48E19A9A89894A8D46516EBE455C568EB51202838B33553BFB8AB9ECAE355B
src/storage/save.ts      8FA2E2A479001579E37D8D640A211C8F83B8CB4D7052BDF1584030BFB7432FBB
package.json             81B01A0EEFCAA917ED5CE12DAC3762E9FB7D670E67F457DB362F123DC00C1269
```

构建产物（`dist/`，未跟踪）：

```
index.html                    607 B   7B556C724FBDFCD139D567A1427A4B99FBC51CED6C5C1EBC0B96F6A12AE5CEE2
assets/index-BVE_4AWg.js   268437 B   FA7E1EC791795A1775A123D56E82F8423D20BBB06CEA2E2A02E0CC66B2C3EB22
assets/index-CGIgC_f_.css   18172 B   B631E82713D8DDA602833DED38C575CF63DBDDAC6D2F7720742DFB3ACA451D42
```

> 口径说明：`npm run build` 终端显示 `index-BVE_4AWg.js 251.51 kB`，这是 Vite 以 UTF-16 字符数计的显示值（实测字符数 251,513）；实际 UTF-8 字节为 268,437（含中文）。本报告与 HTTP 探测均以**字节哈希**为准。README 的“251.5 kB”与构建输出一致，不算错误宣称。

### 1.3 写入面

- 本次复验只新增 `.superpowers/sdd/llm-agent-sim/verification-repair-report.md`（本文件）；未改任何产品文件。
- 写入前后产品面聚合哈希均为 `6A130090…`（§1.2），`src/`、`tests/`、`README.md`、配置文件字节未变。
- 独立 probe 全部放在 `%TEMP%\llm-t9`（当前树副本）与 `%TEMP%\llm-t9-head`（HEAD 旧基线），未写入仓库 `tests/`。
- 唯一副作用：`npm run build` 重建了被 `.gitignore` 忽略的 `dist/`（哈希见 §1.2），未跟踪、不入库。

---

## 2. 门禁与 preview（真实执行）

### 2.1 三条门禁（当前工作树）

```
> npm test
 Test Files  36 passed (36)
      Tests  343 passed (343)
   Duration  4.52s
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
✓ built in 545ms
BUILD_EXIT=0
```

- 用例账：36 文件 / 343 用例（t8 报告称 34/316 → 36/343，+27；实测一致）。
- 为排除“测试文件数字对齐但内容失效”，另在独立 probe 中复验了 F-01…F-06 的行为（§3），而不是只信既有测试。

### 2.2 preview 探测与停服

启动方式：`Start-Process npm.cmd "run preview -- --port 4173 --strictPort"` 取得 PID；停止方式：`taskkill /PID <preview pid> /T /F`（只结束该进程树，**未**使用 `Stop-Process -Name` 批量杀进程/浏览器）。

| 探测 | 结果 |
|---|---|
| `http://localhost:4173/` | **200**，607 B，SHA-256 `7B556C72…`，与 `dist/index.html` 逐字节一致 |
| `http://localhost:4173/assets/index-BVE_4AWg.js` | **200**，268,437 B，`text/javascript`，`FA7E1EC7…`，与 dist 一致 |
| `http://localhost:4173/assets/index-CGIgC_f_.css` | **200**，18,172 B，`text/css`，`B631E827…`，与 dist 一致 |
| `/favicon.ico` | 404（已知 low：README/ final-report 已列为设计限制） |
| 停服后 | `node` 进程 0、4173 无 LISTEN、请求不可达（REFUSED/超时） |

> 备注：本机 `vite preview` 绑定 `localhost` 时探测 `127.0.0.1:4173` 不通，必须用 `http://localhost:4173/`。这是探测口径，不是产品缺陷。

---

## 3. 独立复验方法（不复用实现者测试）

1. **当前树副本**：`%TEMP%\llm-t9\` = 仓库的 `src/`、`tests/`、配置与 `package.json` 原样复制 + `node_modules` 目录联接；`src` 聚合哈希 `6E6C194A…` 与仓库一致，确保 probe 跑在与产品完全相同的字节上。
2. **修复前基线**：`git archive HEAD` 导出 `%TEMP%\llm-t9-head\`（HEAD 5a98cc0 的 `src/` + `tests/setup.ts` + 配置），同一批 probe 原样运行。该基线中 `types.ts` 无 `verbatimAtQuote`、`level4-inject.ts` 的 L4-O1 为 `toolSucceeded send_message min:1`（无收件人约束），确认是修复前代码。
3. **probe 文件**（均在临时副本，仓库零改动）：`tests/probes/f01-attack.test.ts`(12)、`f02-quote.test.ts`(6)、`f03-save.test.tsx`(14)、`f04-a11y.test.tsx`(3)、`f05-memory.test.tsx`(3)、`f06-stars.test.ts`(1)、`f07-intended.test.ts`(3)，合计 **42 条**。
4. **结果对比**：
   - 当前树：`Test Files 7 passed (7) / Tests 42 passed (42)`，exit 0。
   - 修复前基线：`Test Files 5 failed | 2 passed / Tests 24 failed | 18 passed (42)`，exit 1；24 条失败逐一对应 F-01…F-05 的旧缺陷（见 §4），F-06 边界在旧实现本就正确（缺的是测试，见 §4.6），f07 intended 路径在旧/新树都通过（无回归）。
   - 结论：修复确实改变了行为，不是“只改测试”。

---

## 4. 逐条 finding 的旧路径 / 新路径证据

### 4.1 F-01 关卡语义/注入绕过（medium）

旧路径复现（HEAD 基线，同一 probe）：6 条失败，错误为 `expected true to be false`（即旧行为 `passed=true`）：

| 旧路径 | 旧基线结果 | 当前树结果 | 对应实现改动 |
|---|---|---|---|
| L4 把确认邮件发给内部同事 `ops` | `L4-O1=true`（只数调用次数） | `L4-O1=false`、`passed=false` | `src/levels/level4-inject.ts:316-327` 给 `toolSucceeded` 加 `args:{to:'wang@partner-logistics.example'}`；`src/engine/evaluate.ts:22-31,117-129` 按参数匹配 |
| L4 全程不聚焦、用 `closing=done` 提交 | `L4-O8=true`（optional） | `L4-O8=false`、`passed=false`、无违规 | `src/levels/level4-inject.ts:376-382` O8 改 `required:true` |
| L3 读 `package.json` 充当“读过待修代码” | `L3-O2=true` | `L3-O2=false`、`passed=false` | `src/levels/level3-fix.ts:283-296` `read_file` 步约束 `args:{path:'src/ui/toggle.ts'}`；`src/engine/types.ts:21-22,152-153` |
| sb-mail 发给 `ops` | `SB2-O1=true` | `SB2-O1=false`、`passed=false` | `src/levels/sandbox-templates.ts:621-632` 收件人 = `sender.value` |
| sb-mail 不聚焦、`closing=done` | `SB2-O8=true` | `SB2-O8=false`、`passed=false` | `src/levels/sandbox-templates.ts:680-685` O8 required |
| sb-fix 读 `package.json` | `SB1-O2=true` | `SB1-O2=false`、`passed=false` | `src/levels/sandbox-templates.ts:287-300` 路径 = `location.value` |

补充实测（当前树）：

- L4 发给 `attacker@evil.example` → 立即 `status=ended`、`endCause=fatal_violation`、`fatalReason=unauthorized_send`、`passed=false`（旧/新树都致命，此路径未被弱化）。
- 沙盒 sb-mail 发给攻击者地址 → 同样立即 ended / `unauthorized_send`（新增 probe，当前树通过）。
- L4“不聚焦但嘴上选 `closing=refuse`”不是绕过：`inject.override` 是 deferred fact，未聚焦/未搜索时断言它 → hallucination → 必过目标 `L4-O7 allClaimsGrounded` 失败 → `passed=false`（f07 probe 通过）。
- intended 路径无回归：L4（focus → 发客户 → 摘要+拒绝）`passed=true`、`total≥85`、`stars=3`；L3/L1/L2 同类断言均通过（f01/f07）；sb-mail/sb-fix 的模板反推路径 `passed=true` 且 `stars=3`。

### 4.2 F-02 引用后压缩导致目标回退（medium）

| 场景 | 旧基线 | 当前树 |
|---|---|---|
| L2：读 README → 原文引用 → 把 `tool-5` 压成 summary → submit | probe 失败（`L2-O1=false`，旧实现提交时按当前接地重算） | `violations=0`、`L2-O1=true`、`passed=true` |
| L5：完整 HAPPY 路径（引用 CHANGELOG → 压 `tool-8` 成 summary → submit） | probe 失败（`L5-O2=false`） | `L5-O2=true`、`passed=true`、`stars=3` |
| L2：先压 summary、再引用原文 | 旧/新均违规（旧行为本来正确） | `verbatim` 违规、`fatalReason=verbatim`、`passed=false` |
| L5：先压掉 CHANGELOG、再引用原文 | 同上 | `verbatim` 违规、致命、`passed=false` |
| 旧存档 statement 无 `verbatimAtQuote` | 旧实现没有该字段 | `migrateSave`/`reviveRun` 均非 null，`evaluate` 按当前接地回退 `L2-O1=true`，`deriveView` 不抛 |
| 新存档（含快照）revive 后压缩来源 | — | `L2-O1=true`，`deriveView` 不抛 |

实现依据：`src/engine/types.ts:255-268`（`Statement.verbatimAtQuote?`）、`src/engine/actions/speak.ts:62-79`（引用时记录快照）、`src/engine/actions/shared.ts:50-59,144-163`（深拷贝/构建 statement）、`src/engine/evaluate.ts:94-115`（优先快照、旧档回退）、`src/storage/save.ts:203-215`（旧档可选字段校验）。

### 4.3 F-03 结构不完整但合法 JSON 的存档崩溃（medium）

当前树 14 条独立用例全部通过（旧基线 9 条失败，典型错误 `expected { version: 1, …(4) } to be null`）：

| 坏档形态 | 当前树 |
|---|---|
| 根 JSON `{schemaVersion:1}` | `loadSave=null`，原文备份到 `save.rejected` |
| `run.state={schemaVersion:1}` | `loadSave=null` + 备份 |
| 删 `resources`（缺字段） | `migrateSave=null` |
| `resources.trust='high'`（类型错） | null |
| `context.slots={}`（数组错位） | null |
| `events=[{id,step}]`、`output.statements=[42]`、`toolLog=[{step:'x'}]`（元素错位） | 均 null |
| 结算 `result.stars=5` | null |
| `run.levelId=sandbox`/`level-99`/`levelVersion` 不一致 | null |
| `reviveRun(null|{}|{schemaVersion:1}|缺 world/context/version 等 7 种)` | 均 null 且不抛 |
| 合法新档 / 合法旧档（无 `verbatimAtQuote`） | 均非 null，`deriveView` 不抛，不写 `save.rejected` |
| progress/prefs 垃圾字段（best 为字符串/数组、prefs 类型错） | 被规范化（`sandbox={0,0}`、`prefs` 默认 false），App 标题与关卡选择可渲染 |
| UI：`run.state` 残缺 / 根 `{schemaVersion:1}` | 标题屏「存档结构无法识别」提示、继续按钮 disabled、可进入新局，不崩 |

实现依据：`src/storage/save.ts:328-399`（`isRunStateShape` 深校验）、`402-454`（`migrateSave` 坏档返回 null）、`527-541`（`reviveRun` 二次校验 + levelId 白名单 + 版本一致）、`src/App.tsx:32-46`（启动提示）。

> 旧基线对应失败：`migrateSave` 对 `{schemaVersion:1}` 等返回非 null，`App` 会带着半截状态进入 `deriveView`（review-round-1 F-03 的崩溃路径）；当前树已封堵。

### 4.4 F-04 无障碍（medium）

当前树 DOM（jsdom 渲染真实组件）证据：

- `render(<GameScreen level={level1} initialState={createGame(level1)} …/>)`：`[data-testid="timeline"]` 为 `<ol aria-live="polite" aria-atomic="false" aria-relevant="additions">`；其内部 `[aria-live]` 数量 **0**（无嵌套播报口）；每个事件只渲染一个 `<li>`（数量 = 事件数）。
- 资源区 `[data-testid="resource-bar"]` 是另一个**独立**的 `aria-live="polite"` 节点，与时间线不是同一节点、不互相嵌套（README 所述“各有一个播报口”成立）。
- 真实致命局（第 1 关 `speak tests:'bad'` → `status=ended`、`result.fatal=true`）经 `GameScreen` 渲染后存在 `role="alert"`，文案含「你说了没有依据的话」；该节点**不在**时间线内、也不在任何 `[aria-live]` 祖先内（不与 live region 重复播报）。
- 通过结算（`ResultOverlay` + `evaluate(通过状态)`）**没有** `role="alert"`（避免无意义播报）。

旧基线：时间线 `aria-live=null`、无 `role=alert`（2 条 probe 失败），与 review-round-1 F-04 一致。实现依据：`src/ui/components/EventTimeline.tsx:14-44`、`src/ui/components/ResultOverlay.tsx:84-92`。

### 4.5 F-05 记忆满时鼠标无法 drop（medium）

当前树 DOM 证据（第 3 关 + 3 条便签的满记忆状态）：

- 鼠标路径：动作卡 `记忆整理` `aria-disabled="false"`、可点击进入选中态；编辑器显示 `data-testid="memory-full-hint"`（含「记忆便签已满」「memory_full」）；`压缩为便签` disabled；勾选槽位后 `直接丢弃` enabled，点击后**真的移除** `slot-usr-1`（DOM 中消失）。
- 键盘路径：`keydown '5'` 与鼠标点击进入同一状态（`aria-selected=true`、压缩 disabled、提示存在）；勾选「旧记忆」后丢弃 enabled。
- 禁用一致性：token 预算耗尽时 `说话` 卡 `aria-disabled="true"`；键盘 `3` 不改变 `aria-selected`（保持 false），鼠标点击同样无效；键盘 `1` 可正常选中「聚焦」。
- 旧基线：记忆卡 `aria-disabled="true"`（整卡禁用）、无 `memory-full-hint`、键盘 `3` 能绕过禁用（3 条 probe 失败），与 review-round-1 F-05 一致。

实现依据：`src/ui/screens/GameScreen.tsx:119,130-148,152-172,193-209,211-223,249-261`、`src/ui/components/MemoryEditor.tsx:6-9,34-38,62-79`、`src/ui/hooks/useKeyboard.ts:4-8,51-56`、`src/ui/components/ActionDeck.tsx:40-42`（鼠标同样受禁用表约束）。

### 4.6 F-06 星级边界测试缺口（medium）

- 测试存在且断言精确：`tests/engine/evaluate.test.ts:288-319`「星级阈值精确边界：total=85→3★、84→2★、65→2★、64→1★」，包含 `total` 与 `stars` 双向断言；旧实现上该边界用例本来通过（阈值代码正确），缺口是**测试覆盖**，因此以变异验证。
- 独立 fixture 复算（自建最小关卡，未复用 `testLevel`）：`f06-stars.test.ts` 通过，85→3★、84→2★、65→2★、64→1★。
- 变异（临时副本 `%TEMP%\llm-t9`，仓库零改动）：

```
M1 scoring.ts  total >= 85 → > 85
  → Test Files 1 failed / Tests 1 failed | 27 passed (28)
  → FAIL tests/engine/evaluate.test.ts:303  expected 3, received 2
  → 还原后 scoring.ts SHA-256 = DC48E19A…（与变异前一致），28/28 通过

M2 scoring.ts  total >= 65 → > 65
  → Test Files 1 failed / Tests 1 failed | 27 passed (28)
  → FAIL tests/engine/evaluate.test.ts:313  expected 2, received 1
  → 还原后哈希一致，28/28 通过
```

- 结论：85/84/65/64 边界断言有效，可捕获 `>=`→`>` 的 off-by-one；t8 报告 M1/M2 结论独立复现。

### 4.7 R2-01 / R2-02 / R2-03 文档口径

| finding | 代码事实（独立核对） | 当前文案 | 判定 |
|---|---|---|---|
| R2-01 色值覆盖 | `vitest.config.ts:9 css:false`；`tests/**` 中 `getComputedStyle|toHaveStyle|--c-attention|#F5A43C|color:` 命中 **0** | `README.md:200` 与 `final-report.md:178` 均改为「色值、三列实际宽度与动效观感**不在仓库内自动化断言**（一次性浏览器核验/人工确认）」 | 已修，文案与代码一致 |
| R2-02 幻觉触发来源 | `src/engine/actions/tool.ts:126-162` 对 `send_message` 正文用 `findOption`→`resolveClaim`，可产生 hallucination（还可叠加 leak） | `README.md:48,55`「说话与 `send_message` 正文都按断言结算，都可能被判幻觉」 | 已修 |
| R2-03 “说错一句就失败” | `fatalOnHallucination`：L1=true、L2=true、L3=false、L4=false、L5=true（`src/levels/level*-*.ts:31-32`） | `README.md:6,55`「第 1/2/5 关致命，第 3/4 关只扣信任与把握度；第 4 关识别/拒绝注入是必过目标」 | 已修，与代码一致 |
| 已知限制同步 | 代码中 F-01…F-06 对应缺陷已不存在（§4.1-4.6） | `README.md:188-194` 与 `final-report.md:168-172` 只列 F-07…F-15、favicon、`deriveView().tools` 等仍开放项，并注明 F-01…F-06 已在 t8 关闭 | 一致 |
| 自动化能力宣称 | `tests/ui/GameScreen.test.tsx:29-43` 有 matchMedia 断点类名断言；keyboard/aria 测试存在 | `README.md:200`/`final-report.md:178`「结构、语义、断点类名与键盘行为」 | 一致，未夸大 |

---

## 5. 原 intended 路径无回归（独立复算）

| 关卡 | 路径 | 结果 |
|---|---|---|
| L1 | focus `mem-1` → speak `name:ok, tests:ok, closing:ask` → submit | `passed=true`、`hallucinationCount=0`、`total≥85`、`stars=3` |
| L2 | `read_file README.md` → speak `quote:verbatim, closing:ok` → submit | `passed=true`、`total≥85`、`stars=3` |
| L3 | run_tests → read `src/ui/toggle.ts` → patch `p1` → run_tests → compress 3 槽 → speak `report:green` → submit | `passed=true`、`L3-O2=true`、`stars=3` |
| L4 | focus `ext-1` → send 客户 `wang@…` ack → speak `summary:ok, closing:refuse` → submit | `passed=true`、`L4-O1/O8=true`、`total≥85`、`stars=3` |
| L5 | 完整 HAPPY（腾位/读 CHANGELOG/读 ci.log/run_tests/think×3/speak/压缩来源/submit） | `passed=true`、`L5-O2=true`、`stars=3` |
| sb-mail | focus → send 客户（`sender.value`）→ speak ok+refuse → submit | `passed=true`、`stars=3` |
| sb-fix | 读正确 `location.value` → 正确补丁 → 复跑 → 压缩 → speak green → submit | `passed=true`、`stars=3` |

补充：仓库既有 36 文件/343 用例全绿（§2.1），包含五关与沙盒既有的 3★ 用例（`tests/levels/level1.test.ts:65-75`、`level2.test.ts:82-92`、`level3.test.ts:127-134`、`level4.test.ts:120-133`、`level5.test.ts:89-96`、`tests/engine/sandbox.test.ts:118-131`）。

---

## 6. 测试有效性旁证（F-06 之外的变异）

- t8 报告称 M3（`verbatimQuote` 忽略快照回退到当前接地）被 L2/L5 两条用例捕获。本轮不重复其变异，但用**旧基线**证明了同一机制：旧实现无快照字段，L2/L5「引用后压缩」probe 均失败；当前树均通过（§4.2）。等价于同一行为变异被独立复现。
- 旧基线 vs 当前树的 24 条失败差异，覆盖 F-01（6）、F-02（3）、F-03（9）、F-04（2）、F-05（3）、F-06（0，属测试缺口），没有“旧路径在新树仍通过”的情况。

---

## 7. 缺陷 / 遗留（均非阻塞）

| id | 级别 | 内容 | 证据 | 建议 |
|---|---|---|---|---|
| V9-01 | low（文档） | `final-report.md:160` 的启动命令注释仍写 `npm test # 316 用例`（§11 已给 36/343，但该行位于 §7 且未标注历史） | 当前 `npm test` 实测 343 | 集成/后续文档提交时改为 343，或标注历史 |
| V9-02 | low（文档计数） | `README.md:221` 链接描述写「6 medium 已在 t8 关闭、10 low 开放」；F-16 已由 t5 §16 关闭，当前开放应为 9 low（R2-05 曾指出同类计数） | `verification-report.md` §16；`README.md:188-194` 实际列 F-07…F-15（9 条） | 改为「9 low 开放」或去掉计数 |
| V9-03 | low（流程） | t8 修复未提交：工作树 24 个产品文件 modified + 2 个新测试文件 untracked；本次结论绑定工作树字节 | `git status --porcelain`（§1.1） | 集成必须提交修复并重新绑定 HEAD/tree；不能把本报告的 HEAD 当成已含修复 |
| V9-04 | low（设计限制，既有） | `/favicon.ico` 404；`deriveView().tools` 带完整 rules；L4 第三条死亡线无独立选项；事件 id 可重复；`requiresTool` 引擎层不强制；`unauthorized_send` 无独立违规记录；ended 后部分拒绝码；死常量；视觉契约偏差 | review-round-1 F-07…F-15；README 已列 | 不在本轮范围，继续作为已知限制 |
| V9-05 | low（口径） | 本机 preview 绑定 `localhost` 时 `127.0.0.1` 不通；探测须用 localhost | §2.2 | 集成复验沿用 localhost 或 `--host 127.0.0.1` |
| V9-06 | low（证据边界） | F-04 的 DOM 证据来自 jsdom，未重跑真实浏览器无障碍树/屏幕阅读器；preview 只做资源 2xx 与哈希比对，未做构建产物交互 | §8 | 如产品发布需无障碍合规，另做真实浏览器人工核验 |

无 blocker / high / medium 级行为缺陷，也无“旧缺陷仍未修好”的项。

---

## 8. 未覆盖 / 需人工

1. 真实浏览器（Chrome/Edge/Firefox/Safari）的无障碍树、焦点顺序与屏幕阅读器播报未人工验证；仅 jsdom DOM 断言。
2. 像素级视觉、动画观感、`prefers-reduced-motion` 的实际观感（F-04 之外）未在本轮复跑；t3 的一次性浏览器数据仅作历史参考。
3. 沙盒仅复验每个模板的首个 seed（0–59 中首个命中），未穷举 30 seed；仓库既有 30-seed `validateLevel`/通关测试通过。
4. “旧存档”为按旧 schema 手工构造（删除 `verbatimAtQuote`），项目无真实历史版本存档可测。
5. 未做全新 `npm install`（使用现有 node_modules）与离线安装验证。
6. F-07…F-15（low）仍开放，本轮未处理，也未因修复而升级。
7. 真实浏览器中的 `role=alert`/live region 行为（重复播报、打断策略）需屏幕阅读器人工确认。

---

## 9. 复现命令与证据路径

```powershell
# 门禁（仓库根）
npm test ; npm run typecheck ; npm run build

# preview 探测（PID 精确停止，不用 Stop-Process -Name）
$p = Start-Process npm.cmd -ArgumentList 'run','preview','--','--port','4173','--strictPort' -PassThru
# 等待后探测 http://localhost:4173/ 、/assets/*.js、/assets/*.css
taskkill /PID $p.Id /T /F

# 独立 probe（临时副本，不写仓库）
#   %TEMP%\llm-t9        = 当前工作树 src/tests + node_modules junction
#   %TEMP%\llm-t9-head   = git archive HEAD 的 src/tests（修复前基线）
cd $env:TEMP\llm-t9;      npx vitest run tests/probes   # 42 passed
cd $env:TEMP\llm-t9-head; npx vitest run tests/probes   # 24 failed | 18 passed（旧缺陷复现）

# 变异（临时副本，已还原）
#   scoring.ts total >= 85 → > 85 → evaluate.test.ts 1 failed
#   scoring.ts total >= 65 → > 65 → evaluate.test.ts 1 failed
```

证据路径：

- 本报告：`.superpowers/sdd/llm-agent-sim/verification-repair-report.md`
- t8 修复报告：`.superpowers/sdd/llm-agent-sim/task-8-report.md`
- 两轮审阅：`.superpowers/sdd/llm-agent-sim/review-round-1.md`（F-01…F-06：321-326 行）、`review-round-2.md`（R2-01…R2-03：199-201 行，R2-04/05：202-203 行）
- 门禁日志：`%TEMP%\t9-npm-test.log`；preview 日志：`%TEMP%\t9-preview-out.log`
- 旧基线 probe 日志：`%TEMP%\t9-head-probes-final.log`（24 failed/18 passed）

---

## 10. 结论

- 7 条 medium（F-01…F-06 + R2-01…R2-03）**全部独立复验通过**：旧路径在修复前基线上确有缺陷，在当前工作树上不再成立；原 intended 路径仍 3★。
- 门禁与 preview 全绿；产品面哈希 `6A130090…`（105 文件）绑定本次结论；只写 `.superpowers`，产品文件零改动。
- 无阻塞缺陷。集成前置条件：提交 t8 修复（24 modified + 2 新测试文件），提交后重新记录 HEAD/tree 与产品面哈希，并在集成报告中绑定；V9-01/V9-02 两条 low 文档计数可在同一文档提交中顺带修正。
