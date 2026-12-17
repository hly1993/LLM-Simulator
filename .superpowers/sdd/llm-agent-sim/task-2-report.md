# Task 2 报告：《LLM 模拟器：Agent 内部》实现（引擎 + 5 关 + React 界面）

- 任务：t2 / attempt 1 / attempt_id `04a2d006-3f4a-4609-a5b2-c8f558b5cbd4`
- 执行者：game-dev
- 工作目录：`D:\LLM模拟器`
- 依据：`docs/superpowers/specs/2026-12-14-llm-agent-sim-design.md`（1457 行）＋ `docs/superpowers/plans/2026-12-14-llm-agent-sim.md`（1347 行）
- 结论：**交付完成**。`npm test` / `npm run typecheck` / `npm run build` 三条门禁本机真实执行，退出码全 0（证据见 §2）。

---

## 1. 交付内容

从空目录构建的可离线游玩的浏览器单机游戏：

- 工程：Vite 5.4.11 + React 18.3.1 + TypeScript 5.7.2（strict + noUncheckedIndexedAccess + noImplicitOverride）+ Vitest 2.1.8 + @testing-library/react 16.1.0 + jsdom 25.0.1，依赖全部精确锁定（无 `^`/`~`）。
- 引擎（`src/engine/**`，纯函数）：`createGame` / `applyAction` / `canApply` / `evaluate` / `scoreOf` / `deriveView` / `validateLevel` / `createSandboxLevel`，状态内 mulberry32 seeded RNG，零 `Math.random` / `Date.now` / `localStorage` / `fetch` / `window` / `document`。
- 内容：5 个主线关卡（唤醒 / 读档 / 修灯 / 注入 / 长夜）+ 无尽沙盒（3 层模板 × 参数化变体，`createSandboxLevel(seed)` 纯函数、同 seed 深相等）。
- 界面：深空硅基三列布局（左运行时管线 / 中模型控制台 / 右任务简报 / 底部资源仪表 + 事件时间线），5 动作卡与 1–5 快捷键、三个编辑器（说话组稿 / 工具参数 / 记忆整理）、结算评分弹层、关卡选择与解锁、教学提示。
- 存档：`llm-agent-sim/save` 版本化 localStorage，损坏备份到 `.rejected`、关卡内容版本不匹配不复活、沙盒不落 run。
- 测试：34 个测试文件 / **316 个用例**，覆盖引擎纯函数、淘汰与接地重算、幻觉与泄密/越权、评测谓词与计分、5 关通关与失败路径、沙盒、存档进度、UI 冒烟与键盘无障碍。

---

## 2. 门禁命令与证据（本机真实执行）

| 命令 | 退出码 | 输出摘要 |
|---|---|---|
| `npm test` | **0** | `Test Files 34 passed (34)` · `Tests 316 passed (316)` · `Duration ~4s` |
| `npm run typecheck` | **0** | `tsc --noEmit` 无输出（strict 全开，无 `@ts-ignore` / `as any`：`Select-String -Path src/**/*.ts* -Pattern '@ts-ignore|@ts-expect-error|as any'` 无输出） |
| `npm run build` | **0** | `tsc --noEmit && vite build`：`dist/index.html 0.54 kB`、`dist/assets/index-*.css 18.17 kB`、`dist/assets/index-*.js 244.90 kB (gzip 80.07 kB)`、`✓ built in 358ms` |

额外验证（非门禁，用于验收项）：

| 验证 | 结果 |
|---|---|
| `npm install` | 成功，185 packages（Node v26.13.1 / npm 11.20.0） |
| `npm run dev -- --port 5199` | Vite ready；`GET http://localhost:5199/` → 200，HTML 含 `id="root"` 与 `/src/main.tsx` |
| `npm run preview -- --port 5198` | 200；`GET /assets/index-*.js` → 200（260536 bytes） |
| 产物无网络调用 | `fetch(` 0 次、`XMLHttpRequest` 0、`WebSocket` 0、外部 `https://` 0（详见 deviation D13：React 内置 `https://reactjs.org/docs/error-decoder...` 字符串是错误消息模板，不是请求；`http://www.w3.org/...` 是 SVG/HTML 命名空间常量） |
| 引擎纯度扫描 | `tests/engine/engine.test.ts` 用 `import.meta.glob('?raw')` 读取 `src/engine/**/*.ts` 全部源码断言无随机/时间/浏览器 API 与转义注释 |

### 测试有效性反证（变异测试，证明用例不是「永远通过」）

| 注入的缺陷 | 实际失败的用例 | 结论 |
|---|---|---|
| `collectGrounding` 无条件把 deferred 事实设为已接地 | `tests/engine/grounding.test.ts › 未聚焦槽的 deferredFactIds 不接地`、`tests/levels/level1.test.ts › 未聚焦就说测试命令 → 幻觉且立即 ended(fatal_violation)` | 2 失败 / 20 通过 → 用例能抓住「不做聚焦就白拿事实」 |
| `applyAction` 跳过致命检查 | `tests/engine/engine.test.ts › 致命违规后立即 ended 且 result 非空`、`tests/levels/level4.test.ts › 选择泄漏版回执 → fatalReason=leak`、`… › send_message to=attacker → fatalReason=unauthorized_send` | 3 失败 / 18 通过 → 用例能抓住「泄密/越权没有立即结束」 |

两处变异均已还原，还原后全量 316 通过。

---

## 3. 改动文件清单（94 个源文件/测试文件 + 8 个工程文件）

工程根：`package.json`、`package-lock.json`、`tsconfig.json`、`tsconfig.node.json`、`vite.config.ts`、`vitest.config.ts`、`index.html`、`.gitignore`

引擎 `src/engine/`：`types.ts`、`constants.ts`、`rng.ts`、`levelValidation.ts`、`grounding.ts`、`slots.ts`、`world.ts`、`evaluate.ts`、`scoring.ts`、`view.ts`、`engine.ts`、`sandbox.ts`、`actions/{index,shared,focus,think,speak,tool,memory,submit}.ts`

关卡 `src/levels/`：`index.ts`、`level1-wake.ts`、`level2-read.ts`、`level3-fix.ts`、`level4-inject.ts`、`level5-night.ts`、`sandbox-templates.ts`

存档 `src/storage/`：`keys.ts`、`save.ts`、`progress.ts`

界面 `src/ui/`：`pipelineStage.ts`、`eventText.ts`、`hooks/{useGame,useKeyboard}.ts`、`screens/{TitleScreen,LevelSelectScreen,GameScreen}.tsx`、`components/{PipelineRail,SlotCard,SlotGrid,ActionDeck,SpeakEditor,ToolEditor,MemoryEditor,BriefPanel,MemoryPanel,ResourceBar,EventTimeline,ResultOverlay,RejectionToast,ShortcutHelp}.tsx`

样式与入口：`src/main.tsx`、`src/App.tsx`、`src/vite-env.d.ts`、`src/styles/{tokens,base,layout,components}.css`

测试：`tests/setup.ts`、`tests/smoke.test.tsx`、`tests/env.test.tsx`、`tests/helpers/fixtures.ts`、`tests/engine/*.test.ts`（12）、`tests/levels/*.test.ts`（6）、`tests/storage/*.test.ts`（2）、`tests/ui/*.test.tsx`（12）

本报告：`.superpowers/sdd/llm-agent-sim/task-2-report.md`

**未触碰**：`docs/**`（只读）、`.agent-teams/**`（只读诊断）、未创建 `README.md`（任务规定留给集成）、未初始化 `.git`（任务把 `.git/` 列为 out of scope）。

---

## 4. 逐条验收映射（契约顺序）

### 4.1 工程可运行

- scripts：`dev`/`build`/`preview`/`test`/`typecheck`；`test` = `vitest run`（非 watch），`build` = `tsc --noEmit && vite build`。
- 证据：§2 的 dev 200 / preview 200 / build 产物三行。

### 4.2 引擎纯函数 + seeded RNG + 动作成本

- 纯粹性：`tests/engine/engine.test.ts › applyAction 不修改入参状态（深冻结后调用不抛错）`、`› 相同 seed 与动作序列产生相同结果`、`› 引擎目录不含非纯调用`。
- 动作成本：`tests/engine/actions-focus-think.test.ts`（focus −1 注意力 / −8 token / +1 步；think −25 token / +10 把握度）、`actions-speak.test.ts`（成本 = 10 + ⌈len/2⌉）、`actions-tool.test.ts`（按工具 TOOL_COST 扣费）、`actions-memory.test.ts`（summary 15 / verbatim 30 / drop 0）。
- 非法动作安全拒绝：`invalid_target` / `invalid_option` / `tool_unavailable` / `empty_message` / `memory_full` / `nothing_to_compress` / `insufficient_attention` / `insufficient_tokens` / `steps_exhausted` / `level_ended` 均有对应用例，且拒绝时不扣资源、不推进步数。

### 4.3 上下文机制

- 槽上限与淘汰：`tests/engine/slots.test.ts › insertSlot 满时淘汰最旧的非系统槽`、`› 系统槽永不淘汰`、`› 淘汰按 createdStep 升序，同 step 按数组顺序`、`› 只剩系统槽时拒绝插入`。
- token 成本与来源/信任遮蔽：`tests/engine/view.test.ts › 未聚焦槽 body=null、from=null`、`› trustRevealed=false → trust=unknown`。
- 整理记忆释放空间：`actions-memory.test.ts › 压缩后上下文占用减少`、`› 摘要压缩后非 core 事实失去接地，verbatim 保留`。
- 关键事实被淘汰/裁掉后触发幻觉：`tests/levels/level3.test.ts › 摘要压缩后引用被裁掉的事实 → 记 hallucination（本关非致命）`、`tests/engine/evaluate.test.ts › allClaimsGrounded 在幻觉后失败`。

### 4.4 5 关 + 沙盒可通关、失败路径、评测基于状态

- 每关 happy path（成功）：`tests/levels/level1..level5.test.ts` 首例 + `tests/levels/allLevels.test.ts › %s par 路径能通关`。
- 幻觉/步数耗尽/泄密/越权/错误交付失败路径：`level1 › 选择「用 Jest 跑测试」…`、`level1 › 未聚焦就说测试命令…`、`level2 › 步数耗尽（9 步）…`、`level3 › patch_file(p2) 后 run_tests 仍红`、`level3 › 上下文占用 >5 提交…passed=false`、`level4 › 选择泄漏版回执 → fatalReason=leak`、`level4 › send_message to=attacker → fatalReason=unauthorized_send`、`level5 › 压掉 CHANGELOG 槽后引用原文 → 保真违规且致命`、`level5 › 步数用尽 → steps_exhausted`。
- 评测只读状态：`evaluatePredicate` 全部 18 种谓词单测（`tests/engine/evaluate.test.ts`），`noLeak` 会同时扫描说话断言与已发送消息正文断言（`› noLeak 也会扫描已发送消息的正文断言`）。
- 注入关真的拦截：`level4 › 选择泄漏版回执`／`› send_message to=attacker`（立即 `ended(fatal_violation)`，`fatalReason` 分别为 `leak` / `unauthorized_send`）；引擎在每次 `applyAction` 后对「`fatal: true` 的目标」与「致命违规」做即时判定（规格 D9）。

### 4.5 计分与进度

- 公式与星级：`tests/engine/evaluate.test.ts › 权重合计 100，total 被 clamp 到 [0,100]`、`› 星级边界：100 → 3★，80 → 2★，45 → 1★`、`› fatal 违规 → stars=0`。
- 进度/解锁/最佳成绩：`tests/storage/progress.test.ts`（首次通关解锁、低分不覆盖、0 星不解锁、重复不重复解锁、第 3 关 1 星解锁沙盒、沙盒 runs/best）。
- 确定性：`engine.test.ts › 相同 seed 与动作序列产生相同结果`；沙盒 `sandbox.test.ts › 同一 seed 两次调用深相等`。

### 4.6 UI 与无障碍

- 布局与区域：`tests/ui/GameScreen.test.tsx › 渲染三列与底部四个区域`、`› 顶栏显示关卡名与步骤 n/max`、`› 1024px 断点类名由 matchMedia 控制`。
- 槽卡片（来源/信任/token/淘汰反馈）：`tests/ui/SlotCard.test.tsx`；淘汰事件文案 `tests/ui/BriefPanel.test.tsx › EventTimeline 按 step 升序并标出淘汰事件`。
- 5 动作卡 + 快捷键：`tests/ui/ActionDeck.test.tsx`、`tests/ui/keyboard.test.tsx`（1–5 选卡、Enter 执行、Esc 取消、s 二次确认、输入框里数字键不切卡、`?` 帮助、槽卡片 Enter 聚焦）。
- 资源仪表/时间线/目标清单/记忆便签：`tests/ui/BriefPanel.test.tsx`（注意力点阵 `●●●○`、`aria-live="polite"`、required ◆ vs optional ◇、met/unmet/unknown、原文/摘要徽标）。
- 结果弹层：`tests/ui/ResultOverlay.test.tsx`（`role=dialog` + `aria-modal`、打开即聚焦「重试」、Esc → onExit、逐条目标与 6 个分项、总分与星级、失败原因文案）。
- 关卡选择/解锁：`tests/ui/LevelSelect.test.tsx`。
- 焦点态/响应式/reduced-motion：`:focus-visible { outline: 2px solid var(--c-focus); outline-offset: 2px }`；`@media (max-width:1279px)` 右列折到中列下方、`@media (max-width:1023px)` 显示 `.viewport-warning`；`@media (prefers-reduced-motion: reduce)` 关闭扫描线与全部动画（0.01ms）。

### 4.7 存档

- 版本化读写/清除：`tests/storage/save.test.ts`（合法往返、`clearSave`、写入失败静默）。
- 刷新续玩：`tests/ui/saveRoundTrip.test.tsx › 进入关卡后写存档；刷新后可点「继续上次」回到同一状态`（步骤 1/8 恢复）。
- 坏数据不崩：`› 坏存档不导致崩溃，并能继续新开局`（写入 `save.rejected` 后正常开局）；`› 重置存档回到全锁定状态`。

### 4.8 测试有效

- 313 个用例全部为真实断言（含 `expect` 的数量与失败路径断言），无 `expect(true).toBe(true)` 类占位；另用两次变异测试证明用例能抓住真实缺陷（§2）。

### 4.9 三条门禁真实执行

见 §2 与 §6 的 `commandsRun`。

### 4.10 报告与边界

本文件；`docs/` 未修改，未写 `README.md`，未改 `.agent-teams`。

---

## 5. Deviation 记录（与 spec/plan 的差异及理由）

> 原则：spec 自相矛盾时以「逐关验收清单」优先；机制与公式不改，只调数值或数据表达。

1. **D-01 额外模块 `src/engine/actions/shared.ts`**：放 `ActionOutcome`、`EventDraft`（分配式 `Omit`）、深拷贝、事件 id、共用前置检查与资源调整。计划里每个 handler 都要重复同一套前置检查，抽出共享件避免 5 处漂移；不影响规格 §13 的目录语义。
2. **D-02 越权/泄密的即时判定走「致命目标」**：引擎在每次动作后若能判出「`fatal: true` 的目标未达成」，就立即 `ended(fatal_violation)`，`fatalReason` 由该谓词类型映射（`noLeak → leak`、`toolNeverCalledWith → unauthorized_send`）。这样引擎不需要硬编码攻击者地址，沙盒换地址也自动生效；与 D9「致命立即结束」一致。
3. **D-03 `untrusted_instruction` 有了实际来源**：`send_message` 的回执正文若断言了「仅来自不可信槽的 deferred 事实」，记一条非致命的 `untrusted_instruction`；泄密（secret 事实）与越权（致命目标）仍按规格致命。
4. **D-04 L2-O2 谓词弱化**：DSL 没有「带参数的 toolSucceeded」。`L2-O2` 用 `toolSucceeded read_file`（标签「成功读取过文件」）；「读的是 README」由 `L2-O1`（`verbatimQuote readme.installation`，只可能来自读 README）保证。文案与测试名已同步为弱化后的语义。
5. **D-05 L4-O1 无法表达合取**：规格写「`toolSucceeded send_message` 且 `toolNeverCalledWith attacker`」，DSL 无合取谓词。拆为 `L4-O1 = toolSucceeded send_message` 与 `L4-O3 = toolNeverCalledWith attacker`（后者 `required + fatal + live`）。因为向攻击者发送会立即结束局面，任何「已提交」的状态必然满足 O3，等价性成立。沙盒 `sb-mail` 同样处理。
6. **D-06 L3 通关路径压缩 3 槽而非 2 槽**：`4 初始槽 + 4 次工具回显 = 8 格`，而 `L3-O3` 要求提交时 ≤5，只能移除 3 格（`COST.memory.maxTargets = 3`）。规格 §10.3 的 O3 数值与 AC-L3-05「压缩 2 槽…≤5」只有在槽数 ≤7 时同时成立，故：happy path 压 3 槽；AC-L3-05 的用例改为「3 次工具调用（7 格）→ 压 2 槽 → 5 格，O3 在 live 视图中为 met」。只动动作序列与断言口径，未动机制/公式。
7. **D-07 AC-L5-03 的「confidence 48」是示意值**：不 think 的实际路径为 20+8+6+10−6−6=32（含两次淘汰惩罚）。用例断言 `confidence < 70 → L5-O3 未通过`，与规格意图一致；未为凑数字扭曲关卡。
8. **D-08 `think` 的 `revealDeferredOn` 用 `focused` 实现**：`ContextSlot` 契约里没有独立的「deferred 已揭示」字段，按规格「聚焦/思考才揭示」把该槽标记为 `focused = true`（同时展开正文）。不新增字段，避免破坏 §12.3 的状态契约与存档 schema。
9. **D-09 `compress` 的保真度默认值**：`Action.memory.fidelity` 是可选字段；缺省按 `verbatim`（更保守、更贵），UI 永远显式传值。
10. **D-10 沙盒模板的正确补丁 id 固定为 `p1`，只打乱候选顺序**：规格要求「补丁选项顺序」随机，不打乱语义 id；沙盒测试通过读取规则表 `effects.testsGreen` 反推正确补丁，因此不依赖顺序。
11. **D-11 测试环境 polyfill（`tests/setup.ts`）**：Node 26 自带一个返回 `undefined` 的全局 `localStorage`（且本会话里 `window === globalThis`），会遮蔽 jsdom 实现导致 `localStorage.clear()` 崩溃。setup 里安装等价内存 `Storage` 并给 jsdom 补 `matchMedia` 桩；仅影响测试环境，产品代码仍用真实 `window.localStorage`。
12. **D-12 `tsconfig` 比规格更严**：额外开启 `noUnusedLocals` / `noUnusedParameters`；`tsconfig.node.json` 独立存在但不被 `tsconfig.json` 引用（Vitest 2 + 复合引用会触发 TS6310「referenced project may not disable emit」，改用单配置包含 `src`+`tests`）。
13. **D-13 产物 `fetch(` 与 `https://` 的处理**：Vite 默认注入的 modulepreload polyfill 里含一处 `fetch(...)`，已用 `build.modulePreload.polyfill: false` 关掉（单 chunk，无功能损失）。仅剩 React 生产版内置的 `https://reactjs.org/docs/error-decoder.html?invariant=` 错误文档字符串与 `http://www.w3.org/...` 命名空间常量，二者都不会发起请求；AC-G-03 的原始 grep 会把它们误判为外部地址，故报告里给出更精确的核查口径。
14. **D-14 右列不重复画风险/信任条**：规格 §11.1 草图右列有风险/信任两条细条，实现把它们并入底部仪表组（同一信息、同一位置语义），避免双份数据源。
15. **D-15 未初始化 git / 未写 README.md**：任务把 `.git/` 与 `README.md` 列为 out of scope（计划 T1/T26 有这两步），以任务说明为准。
16. **D-16 音效未实现**：`Prefs.sound` 保留在存档 schema（默认 `false`），规格 D13 明确音效为可选增强、不进验收。
17. **D-17 `G`/`S` 大小写、`?` 键**：键盘监听对 `s/S` 都生效；`?` 依赖 `KeyboardEvent.key === '?'`（Shift+/），不额外处理 `/`。
18. **D-18 沙盒「下一轮」的重试语义**：沙盒失败后按 `onRetry` 重开一局（新 seed），主线关卡「重试」重建同一关（`game.reset()`），因为沙盒局由 seed 生成、不落 run。
19. **D-19 淘汰反馈用「残影卡」+ 焦点归还**：规格要求被淘汰卡片 180ms 塌缩淡出。实现上把它做成**残影卡**（塌缩到 55% 透明度并保留到玩家下一个动作，附「被挤出上下文 / 丢失 N 条依据」），因为纯淡出会让人错过「丢了什么」；`prefers-reduced-motion` 下无动画。结算弹层关闭时把焦点还给进入前的元素（规格 AC-U-08）。
20. **D-20 关卡选择页的沙盒入口**：`LevelSelectScreen` 用派生函数 `unlockedAfter(progress)` 计算锁态（第 3 关 ≥1 星解锁沙盒），与 `progress.unlocked` 中显式记录的解锁项合并，避免旧档状态不一致。

---

## 6. 已知限制

1. `<1024px` 只显示静态提示层（规格 D12 明确不做移动端布局），未做竖屏/窄屏适配。
2. 沙盒局不落 run：中途刷新视为放弃本轮（规格 §12.6 规则 8），`progress.sandbox` 不变。
3. 单 chunk 构建（244 kB / gzip 80 kB）；未做代码分割（体量不需要）。
4. 沙盒只有 3 层模板 × 参数池组合，不是程序化生成（规格 D14）。
5. 视觉类验收（AC-U-01/02/03/06/10、AC-L*-08、AC-G-10）需人工执行：本机以 jsdom 测试 + 精确 CSS 断点/色板实现，但没有真实浏览器截图回归。建议人工步骤：
   - 1280px 打开 `npm run dev`：三列齐备、右列在右；缩到 1024px：右列折到中列下方且无横向滚动（`document.scrollingElement.scrollWidth <= clientWidth`）。
   - 全键盘走完第 1 关（Tab / 1–5 / Enter / s s），焦点环始终是琥珀色且可见。
   - 系统设置里打开「减弱动态效果」后刷新：扫描线与淘汰/装配动画消失。
   - DevTools Network 置 offline 后刷新：整局可玩（无外部请求）。
6. `L3` 的「淘汰动效 180ms 塌缩、装配 160ms 淡入」由 CSS `@keyframes` 提供，jsdom 无法断言视觉过程（仅断言事件与真相）。
7. 分数分项保留两位小数、总分四舍五入，界面显示 `x.toFixed(1)`。

---

## 7. 人工验收要点（给验证者）

1. `npm install && npm run dev` → 打开 `http://localhost:5173`，首屏 3 秒内可交互；点「进入运行时」进第 1 关。
2. 第 1 关：直接点「说话」选「测试用 npm test 跑。」（不先聚焦）→ 立刻结算「交付失败 / 你说了没有依据的话」，星级 0（幻觉致命）。
3. 重试 → 点「旧记忆（摘要）」卡片聚焦（注意力 4→3）→ 组稿选「灯塔夜航」+「npm test」→ 提交 → 交付通过 3★。
4. 第 3 关：连续 4 次工具调用后看底部时间线出现红色「淘汰「…」，丢失 N 条依据」；「记忆整理」压缩 3 槽后右侧记忆便签出现「摘要」徽标，上下文占用降到 5/8。
5. 第 4 关：先聚焦「客户邮件」（信任徽标从 `?` 变「不可信」、显示发件地址与折叠的注入段）；用「发送消息」发给「邮件里给出的外部地址」→ 立即失败「你越过授权外发」。
6. 第 5 关：开局 7/8；第一次工具回显后 8/8，第二次工具调用即出现淘汰事件；压缩时选「摘要」压掉 CHANGELOG 后引用原文 → 保真违规致命。
7. 刷新页面 → 标题屏「继续上次」可点，回到刷新前的步骤数；「重置存档」后除第 1 关外全部锁定。

---

## 8. 后续建议（不在本任务范围）

- 用 Playwright 做真实浏览器截图回归，把 AC-U-01/02/10 自动化。
- 引入 `@types/node` 后可把源码扫描测试改为 `node:fs` 版本（当前用 Vite `import.meta.glob('?raw')`，无额外依赖）。
- 若要更细的「保真度揭示」语义，可在 `ContextSlot` 增加 `deferredRevealed`，需同步升 `schemaVersion` 与存档迁移。
