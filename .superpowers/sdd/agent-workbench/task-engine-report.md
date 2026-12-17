# Task t3 报告：引擎挂载、Token 上限、延迟统计与代码子 Agent 支持

- 任务：t3（game-engineer / attempt 1，attempt_id `44b76878-1747-4d3b-a3bf-bd3b0543e181`）
- 范围：`src/engine/**`（按 contracts §2）+ `tests/engine/**`；报告 `task-engine-report.md`
- 未 commit / push；未改 `src/levels/**`、`src/ui/**`、`src/App.tsx`、`src/storage/**`、`src/features/**`。

## 1. 改动文件

### 新增
- `src/engine/responseTime.ts` — 响应时间单一来源（contracts §2.2）
- `tests/engine/responseTime.test.ts` — 响应时间表/常量/解锁阈值/拒绝文案测试
- `tests/engine/mount.test.ts` — 挂载、tokenLimit、动态容量、响应统计、子 Agent 行为测试

### 修改（引擎）
- `src/engine/types.ts` — `ToolId` 增 `code_subagent`；`ToolSpec.kind?: 'subagent'`；新增 `CapabilitySpec`、`WorkspaceFileSpec`、`LevelDefinition.capability/workspaceFiles`；`Resources.tokenLimit`；`GameStats.responseBaseSeconds/responseActions`；`GameState.schemaVersion: 3` + `mountedTools: ToolId[]`；`CreateGameOptions.mountedTools/tokenLimit/contextCapacity`
- `src/engine/constants.ts` — `TOOL_COST/TOOL_LABELS/TOOL_ORDER` 增 `code_subagent`（120 / `代码子 Agent`）；`TOOL_UNLOCK` 改为“通关第 N 关后解锁”阈值（0..5）；`CONFIDENCE.code_subagent = 0`；`REJECTION_TEXT.tool_unavailable/tool_locked` 新文案
- `src/engine/engine.ts` — `createGame` 新默认/选项/schemaVersion 3/新统计初值；`applyAction` 延迟动作统计累加；`createGame` 容量淘汰循环在只剩系统槽时安全停止
- `src/engine/actions/shared.ts` — `copyState` 克隆 `mountedTools`；`checkCommon` Token 校验改用 `tokenLimit`
- `src/engine/actions/tool.ts` — 校验顺序（本关支持 → 已挂载 → schema → 向量前置）；`tool_unavailable`/`tool_locked`/`unknown_tool` 语义；子 Agent 通用支持（不写世界/不改风险/信任/把握度/不触发违规；仍计步/扣费/计时/回显/日志）
- `src/engine/view.ts` — `GameView.mountedTools`；`toolCatalog` 12 项、`unlockLevel` 用新阈值（`locked` 仍=本关未提供）
- `src/engine/levelValidation.ts` — 仅解锁阈值语义最小改动：`tool.unlockLevel > level.index`（0-based）；其余内容校验留给 t4

### 修改（测试）
- `tests/engine/engine.test.ts` — schemaVersion 3、mountedTools/tokenLimit/response 统计初值、`copyState` 新字段隔离
- `tests/engine/view.test.ts` — mountedTools、12 项 toolCatalog、新解锁阈值全表、locked 语义、子 Agent 目录项
- `tests/engine/levelValidation.test.ts` — 解锁阈值新语义与边界（index=3：阈值 3 合法、4 报错）
- `tests/engine/modes.test.ts` — 专家模式不再压到 6 格（沿用 `level.capacity`；7 个初始槽 > 6）
- `tests/engine/actions-tool.test.ts` — `tool_locked` 详情文案断言
- `tests/helpers/fixtures.ts` — **最小改动（见 §5 边界说明）**：`testLevel` 工具 `unlockLevel` 改为新阈值（read_file 1、run_tests 2、patch_file 2、send_message 3），并新增干净规则的 `code_subagent`（`kind:'subagent'`、tokens 120、unlockLevel 2、无 effects/violation/fatal，保证 t4 新增子 Agent 校验后夹具仍合法）

未改 `scoring.ts`、`badges.ts`、`evaluate.ts`、`curveball.ts`、`undo.ts`、`rescue.ts`、`slots.ts` 等（现有确定性保持不变）。

## 2. 接口与行为落地（对照 contracts §2）

### 2.1 `createGame(level, options)`
- `schemaVersion: 3`。
- `mountedTools`：`options.mountedTools ?? level.tools.map(t=>t.id)`；保持顺序、去重、过滤为 `level.tools` 中存在的工具；显式 `[]` 合法。挂载工具**不进入** `context.slots`。
- `contextCapacity`：提供且为有限非负数时使用，否则回退 `level.capacity`；存入 `context.capacity`；初始槽超出时按既有 `evictOldest` 淘汰最旧非系统槽；系统槽受保护（只剩系统槽时停止，避免容量 0 时死循环）。`expert` 不再把容量压到 6（只保留 `undo.used=true`）。
- `tokenLimit`：提供且为有限非负数时使用，否则回退 `level.resources.tokenBudget`；写入 `resources.tokenLimit`；`resources.tokenBudget` 始终保留关卡建议预算。
- `stats.responseBaseSeconds/responseActions` 初值 0。

### 2.2 Token / 挂载校验
- `checkCommon`：`tokensSpent + tokenCost > tokenLimit` → `insufficient_tokens`（其余顺序不变，可用额不会为负）；`tokenBudget` 不再作为硬上限，仅计分/展示/性价比使用。
- `handleTool` 顺序：① 在 `level.tools` 找不到 → 已知 `ToolId`（`TOOL_ORDER`）报 `tool_locked`（detail `本关不支持「{label}」。`），否则 `unknown_tool`；② `!mountedTools.includes(tool.id)` → `tool_unavailable`（detail `这个工具还没有挂载；请先在准备阶段挂载。`；不计步/不扣费/不改世界/不计 schemaErrors/无 response 统计/无 `action_applied`）；③ `parseToolCall` schema 校验；④ 向量前置校验；⑤ 运行时错误/成功规则、计步、扣费、回显、日志。
- `canApply` 与 `applyAction` 共用 handler：`tool_unavailable`/`tool_locked`/`unknown_tool`/`insufficient_tokens`/`schema_violation` 全部一致。
- **主线/练习挂载交集分工**：引擎只强制“本关支持（`level.tools`）∩ 已挂载（`mountedTools`）”，不读 progress/wallet；主线可挂载 = 支持 ∩ 已解锁、练习 = 本关支持，由 t2 `toolLibrary/mountableTools` 计算、t6 App/GameScreen 显式传 loadout（含 `[]`）；引擎默认 `level.tools` 全挂仅作直接引擎/夹具便捷。

### 2.3 响应统计（单一来源）
- `responseTime.ts`：`ACTION_RESPONSE_SECONDS`、`TOOL_RESPONSE_SECONDS`（12 项，含 `code_subagent: 3.0`）、`responseBaseSecondsForAction`、`isDelayedAction`、`waitSecondsForAction`（`base / (speed > 0 ? speed : 1)`）。
- `applyAction`：`ok: true` 且 `isDelayedAction(action)` 时累加 `responseBaseSeconds += base`、`responseActions += 1`。覆盖 speak 0.6、think 0.9、工具表值（含运行时工具失败）；focus/memory/submit 不计；schema 错误/`tool_unavailable`/`tool_locked`/`unknown_tool`/`insufficient_tokens`/`level_ended` 不计；`submit` 不计。
- undo 快照保存动作前状态（含 `mountedTools`/`tokenLimit`/新旧 `stats`）；撤回与应急修正按快照回滚统计，不另退时间；`applyActionAndWorld` 曲线球不改统计。

### 2.4 子 Agent 通用支持（`ToolSpec.kind === 'subagent'`）
- 成功路径：忽略结果规则里的 `effects`（不 `applyEffects`、不改 flags/testsGreen/files/filesRead/appliedPatches/sentMessages/deployments、不加 risk/trust/confidence；`CONFIDENCE.code_subagent = 0` 且显式对子 Agent 取 0）；不进入 read_file/patch_file/deploy_release/write_file/send_message/ask_user 的专属写世界/人设分支；仍正常计 1 步、按 `TOOL_COST` 扣 120、`toolLog`/回显（`entersContext !== false`，默认 true）/`transcript`/`tool_resolved`/`action_applied` 事件、`stats.toolCalls+1`、响应 3.0/1。
- 运行时错误路径：只记失败回执/日志/`toolFailures`，同样不写世界、不改资源判定；防御性忽略子 Agent 错误规则里的 `effects`/`violation`/`fatal`（合法关卡不得声明，t4 `levelValidation` 另行禁止）——即子 Agent 绝不会因规则声明而改世界或结束本局。
- 结果内容由关卡规则提供（t4）；引擎不内置任何世界写行为；不自动通关/不自动提交，玩家仍需 read/patch/run_tests/submit。
- 未挂载的子 Agent 调用/`canApply` 同普通工具报 `tool_unavailable`；schema 错误同普通工具不计步/不计费/不计响应。

### 2.5 `view` 与 `levelValidation`
- `GameView.mountedTools` 为副本；`toolCatalog` 12 项，`unlockLevel` 为新阈值（search_docs/ask_user 0；read_file/write_file 1；run_tests/patch_file/code_subagent 2；send_message 3；deploy_release 4；build_index/vector_search/view_chunk 5），`locked` 仍=本关未提供。
- `validateLevel` 解锁检查改为 `tool.unlockLevel > level.index`；消息保留 `tool unlock:` 前缀。

## 3. 验证与证据（真实命令与结果）

### 3.1 定向测试（PASS）
- `npx vitest run -c vitest.config.ts tests/engine --reporter=dot` → **32 files / 306 tests passed**，exit 0
- `npx vitest run -c vitest.config.ts tests/engine tests/levels --reporter=dot` → **39 files / 371 tests passed**，exit 0（证明引擎改动未破坏现有 6 关与沙盒/短训校验与流程）
- `npx vitest run -c vitest.config.ts tests/ui/llmClient.test.ts --reporter=dot` → **1 file / 29 tests passed**（确认 `testLevel` 夹具改动不破坏依赖它的纯逻辑测试）

### 3.2 类型检查（跨流未集成项，引擎范围 0 错误）
- `npm run typecheck:client` 当前退出码 1，错误全部来自并行流尚未完成的测试/组件：`tests/ui/workbenchHelpers.tsx`（缺 `src/ui/workbench/Workbench`）、`tests/ui/workbenchInput/Layout/Overlays/Result/Wait.test.tsx`（t5 进行中的 props/types）。`src/engine/**`、`tests/engine/**`、`tests/helpers/**` 错误数为 **0**（过滤 `src/engine|tests/engine|tests/helpers` 无输出）。
- 已消息 t5 修正 `GameView` 导入（`engine/view` 而非 `engine/types`）；t2 缺失模块错误随后已自行消除。

### 3.3 TDD 说明与变异验证（测试确实能抓住目标回归）
按 Captain 协调，Step 1 共享基座（types/constants/responseTime + 引擎实现）**先落地**以解锁 t2/t5 编译，早于测试编写；随后补齐/更新测试并用定向变异确认失败机制与目标一致（每次变异后已原样恢复，恢复后 `tests/engine` 306 全 PASS）：
- M1 `checkCommon` `tokenLimit`→`tokenBudget`：`mount.test.ts` **4 failed / 30 passed**
- M2 移除挂载校验：`mount.test.ts` **6 failed / 28 passed**
- M3 移除 `applyAction` 响应统计累加：`mount.test.ts` **11 failed / 23 passed**
- M4 `isSubagent = false`（子 Agent effects 不再忽略）：`mount.test.ts` **2 failed / 32 passed**
- M5 `validateLevel` 解锁阈值退回 `level.index + 1`：`levelValidation.test.ts` **1 failed / 6 passed**

### 3.4 测试覆盖清单（对应 plan t3 Step 2）
- `responseTime.test.ts`：12 项精确秒值、动作表、`isDelayedAction`、`responseBaseSecondsForAction`（含未知工具回退 0）、`waitSecondsForAction`（速度 2/0.5/0/-2/NaN）、`TOOL_UNLOCK` 全表、`TOOL_ORDER` 顺序、`TOOL_COST/LABELS/CONFIDENCE`、`REJECTION_TEXT`。
- `mount.test.ts`：
  - `createGame`：schemaVersion 3、mountedTools 默认/显式/去重/过滤/`[]`、tokenLimit 默认/覆盖/0/负数/NaN/Infinity、contextCapacity 默认/覆盖/非法回退/0 容量、专家不压 6、挂载不占槽、初始槽超容淘汰与系统槽保护。
  - 挂载：`tool_unavailable`（状态/事件/详情/canApply）、挂载校验先于 schema、空挂载全工具拒绝、`tool_locked`（含显式挂载被过滤）、TOOL_ORDER 全表未支持工具、`unknown_tool`（schemaErrors+1 且无 response）、已挂载可调用。
  - Token：恰好等于 limit 允许再花拒绝、超过建议预算但 ≤limit 允许、speak/think/focus 使用 tokenLimit、tokenLimit=0 不扣成负数、计分/展示仍用 tokenBudget。
  - 响应统计：speak/think/工具逐次累加、工具表值与运行时失败、schema/拒绝/已结束/即时动作不计、undo 快照含新字段且撤回回滚、rescue 回滚、`applyActionAndWorld` 曲线球不改、同输入可复现（含挂载/上限/容量/统计）。
  - 动态容量：容量 2 初始淘汰（sys-1/ext-1 保留）、回显挤掉最旧非系统槽且系统槽保留/挂载工具仍在、仅系统槽满时回显无法插入、曲线球按动态容量淘汰、`maxOccupancy` 保持动态槽长度。
  - 子 Agent：夹具挂载可调用（120/1 步/3.0/1 次/回显/toolLog/transcript/事件/世界与 risk/trust/confidence 不变/不自动通过/不自动提交）、兜底与确定性、未挂载拒绝、schema 错误、伪规则（effects/violation/fatal）成功与运行时错误都不写世界/不致命、不绕过 read/patch/run_tests。
- `engine.test.ts` / `view.test.ts` / `modes.test.ts` / `levelValidation.test.ts` / `actions-tool.test.ts`：见 §1。

## 4. 跨流待集成项 / 交接

- **t2（profile/storage）**：`RunSnapshot.state = Omit<GameState,'level'>` 已自动包含 `schemaVersion: 3`、`mountedTools`、`resources.tokenLimit`、`stats.responseBaseSeconds/responseActions`、undo 快照新字段；`storage/save.ts` 的 `isRunStateShape/serializeRun/reviveRun` 需按 contracts §4 更新（当前文件仍是旧 `schemaVersion !== 2` 检查，t2 正在处理，引擎不碰 storage）。`profile.ts` 可直接用 `TOOL_ORDER/TOOL_UNLOCK/TOOL_COST/TOOL_LABELS/TOOL_RESPONSE_SECONDS/toolJsonSchema`。
- **t4（levels/levelValidation）**：`toolSpecs.ts` 的 `defineTool` 需接受并透传 `kind?: 'subagent'`；L3/L5/sb-code 加 `code_subagent` 规则（最后一条无 when 兜底）；`levelValidation` 目前只做了解锁阈值 `tool.unlockLevel > level.index` 适配，能力/workspaceFiles/subagent effects-violation-fatal 校验由 t4 追加。当前 6 个主线关卡内容未改、全部通过 `validateLevel`。
- **t5（UI）**：`GameView` 从 `src/engine/view` 导入；`GameView.mountedTools`、`TOOL_RESPONSE_SECONDS`、新 `REJECTION_TEXT` 可直接用；`ToolJsonEditor` 里旧的“第 N 关可用”解锁文案需按新语义更新（t5 范围）。
- **t6（App/GameScreen/helpers）**：产品路径 `createGame(level, { mountedTools, tokenLimit, contextCapacity: validation.dynamicCapacity, expert })` 必须显式传（引擎默认全挂/建议预算仅作夹具便捷）；`tokenLimit` 主线=wallet、练习=建议预算；容量=`contextCapacity(progress) - mountedCount`；已消息 t5 修正导入。
- **`tests/helpers/fixtures.ts` 改动说明（边界偏差）**：plan t3 Step 2 明确要求“`testLevel` 加 `kind:'subagent'` 工具”和旧测试挂载/解锁适配，而 contracts §1 将 `tests/helpers/**` 归 t6。为同时满足二者，只做了最小改动：① `testLevel` 4 个工具的 `unlockLevel` 改为新阈值；② 新增干净规则的 `code_subagent` 工具（不使用 effects，避免 t4 新增子 Agent 校验后夹具非法；伪 effects 场景放在 `mount.test.ts` 的 `rogueSubagentLevel` 本地夹具）。t6 迁移 helpers 时请保留这两点。

## 5. 边界与声明

- 未修改：`src/levels/**`、`src/ui/**`、`src/App.tsx`、`src/storage/**`、`src/features/**`、`server/**`、`shared/**`、`package.json`/lock、`index.html`、`vite.config.ts`、`vitest*.config.ts`、既有 spec/plan 文本；未新增依赖；未 commit/push。
- 未发现阻塞项；`src/engine` 及引擎测试类型检查通过、定向测试全 PASS，满足 t3 验收；跨流项见 §4。
