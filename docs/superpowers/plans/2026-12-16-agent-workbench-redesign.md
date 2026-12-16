# Agent 工作台重构 Implementation Plan（聊天中心工作台 + 玩家成长 + 工具挂载/子 Agent + Token/满意度经济 + 存档 v3）

> **For agentic workers:** REQUIRED SUB-SKILL: Use subagent-driven-development (recommended) or executing-plans to implement this plan task-by-task. Steps use checkbox (`[ ]` / `[x]`) syntax for tracking. 跨模块接口、类型签名、文件归属与测试钩子以 `.superpowers/sdd/agent-workbench/contracts.md` 为准；本计划写任务步骤、顺序与验证命令。

**Goal:** 按已批准设计规格 `docs/superpowers/specs/2026-12-16-agent-workbench-redesign-design.md` 完成 Agent 工作台完整玩法 + 界面重构：聊天中心工作台、跨关玩家属性（上下文/固定推理速度/智力/共享 Token 钱包）、工具挂载与代码子 Agent、真实响应等待、每关满意度与用户充值、主线首次合格通关立即幂等结算、存档 v3 迁移、关卡能力化，并保证既有动画/概念卡/编辑上传/自动浮层/确定性评测/模式规则/撤销/应急等不回归。

**Architecture:** 保留确定性引擎（`evaluate`/谓词/事实/目标/计分/曲线球）与既有六关内容，增量扩展：`src/features/player-profile/**` 纯函数（档案派生、满意度、充值、结算）；`src/storage/save.ts` v3；`src/engine/**` 挂载校验/`tokenLimit`/动态上下文容量/响应统计/`code_subagent` 通用支持；`src/levels/**` 能力标签、`workspaceFiles` 与 L3/L5/sb-code 子 Agent 规则；UI 改为聊天中心三栏+底部属性区的工作台（`src/ui/workbench/**` 纯呈现 + `GameScreen`/`App` 容器接线）；真实等待由 UI 层 `setTimeout` 状态机实现，等待时长与结算统计共用 `src/engine/responseTime.ts` 单一来源；主线首次合格通关在结果产生时立即单次原子保存 `progress` + `profile`。

**Tech Stack:** React 18、Vite 6、TypeScript 5.7 strict（`noUncheckedIndexedAccess`/`noUnusedLocals`/`noUnusedParameters`）、原生 CSS（Chrome/Edge ≥109、Firefox ≥115，无 `color-mix`/`:has`/`@container`/`oklch`/`light-dark`）、Vitest 4 + jsdom（fake timers 用于真实等待）、既有 Canvas mock。**不新增依赖**。

**Spec:** `docs/superpowers/specs/2026-12-16-agent-workbench-redesign-design.md`（含 builder-check 后的 §4/§6.2/§6.4/§6.5/§6.6/§9.1/AC-WB-08..10 更新）。

**Contracts:** `.superpowers/sdd/agent-workbench/contracts.md`（类型签名、文件归属、数据流、测试钩子、每任务命令、验收映射）。

## Global Constraints

- **不新增依赖/构建步骤**；不改 `package.json`、`package-lock.json`、`index.html`、`vite.config.ts`、`vitest*.config.ts`。
- **受保护文件不改**：`src/features/llm-animation/*`、`src/features/animation-series/*`（只允许只读导入 `clearedStoryLevelCount`、`SERIES_EPISODES` 等；不改内容/播放器/行为）、`standalone/` 产品文件（t7 可改 `standalone/README.md`）、`server/`、`shared/`、`tests/server/`、`.env*`、既有 spec/plan 文本（含本轮设计规格本身；除 t1 新建 plan/contracts/report）。
- **不改用户已确认选择**：真实等待+可见进度；共享钱包+满意度充值；子 Agent 可挂载专业工具且只返回结果/候选；每关结算一次满意度；推理速度固定 1.0x；第一波仅代码子 Agent；界面+完整玩法重构一起做。builder-check 3 项（首次合格结果产生即幂等保存、满意度质量口径、所有结束状态展示）按 spec §6.6 执行。若实现中发现需要改变，只能回报 Captain，不能自行改。
- **测试先行（TDD）**：每个任务先写失败测试并确认失败原因与目标一致，再写最小实现；禁止永真断言。无法自动化的布局/打包用可复现手工步骤（t7 真实浏览器 QA）替代。
- **文件范围纪律**：各任务只写 contracts §1 归属范围；跨流接口补充先消息 Captain/architect；不顺手重构无关代码；不加静默 except/棘轮；最终 `git status`/`git diff --name-only` 仅任务范围（保留工作树既有未提交的 animation-series 改动，不回滚）。
- **不 commit、不 push**；沿用当前未提交工作树；各任务报告写入 `.superpowers/sdd/agent-workbench/`。
- 测试默认 `tests/setup.ts` 把动画 7 集与本篇标记为已看（智力的已看标记测试需显式清除/设置）；真实浏览器 QA 使用干净 localStorage。
- 命令在仓库根 `D:\LLM模拟器` 用 PowerShell 执行；`npx vitest run -c vitest.config.ts <paths> --reporter=dot` 用于定向客户端测试。

## Review Focus

- **立即结算与幂等（builder-check）**：主线首次合格结果产生即原子写 `progress`+`profile`+`run:null`；结果面板显示已保存值；重复渲染/点击/刷新不双发；首次通关后重试进入练习（预算=`tokenBudget`、钱包不变）；失败/重试/退出不改钱包；失败/练习不写 `profile`；标准重玩/沙盒/每日/专家/短训不刷 Token/满意度；结果面板失败/练习文案与 `—` 正确。
- **满意度口径（builder-check）**：所有结束状态计算并展示；`unverifiedStatements` 按每条 statement 去重封顶 3 再累计；`fatalIndicator = result.fatal ? 1 : 0`；`hallucinationCount = result.hallucinationCount`；确定性公式/权重/四舍五入/范围 0–100；充值 `round(300+2.0×satisfaction)`。
- **挂载与容量**：准备阶段每件占 1 格；`initialSlots.length+mounted<=属性容量`；开始后固定；未挂载调用被引擎拒绝（`tool_unavailable`）且 UI 不提供入口；工具卡固定占位不淘汰；重试/重进可重挂；RunSnapshot 恢复挂载/tokenLimit/统计一致；练习=本关支持全部，主线=支持∩已解锁；专家不再压 6 格。
- **真实等待**：仅通过前置校验的 speak/think/tool/subagent 进入等待；等待时长=`base/reasoningSpeed`；期间锁定输入/动作/提交/撤回/工具/记忆且 `GameState` 不变；完成才应用；拒绝/schema/Token 不足不等待；卸载/退出/重试取消不扣费；reduced-motion/quickMode 只静态化进度不缩短；假时钟测试覆盖；子 Agent 3.0s/120 token/1 步且不写世界。
- **文件区不绕过读取成本**：未读/未聚焦正文不可见（文件卡不含 body/preview/factIds）；`read_file` 未挂载时禁用并说明；已读/被挤出/已写/知识源索引状态正确；L6 只走 RAG；SlotCard 聚焦才展示正文。
- **存档 v3**：新存档/重置 profile 初始 {500,null}；v2→v3 保留 progress/prefs/概念卡/习惯并丢弃旧 run；v1 链式迁移+备份；坏档/缺字段安全；新 GameState/RunSnapshot 字段序列化往返；不因迁移/恢复重复结算。
- **界面与可访问性**：1600×1000 与 1024×768 无横向溢出、侧栏内部滚动、聊天中心唯一 `main`、左右 `aside`、底部属性区常显、5 动作在输入区、提交在顶栏；等待 `role="status"`/`aria-live`；键盘 1–5/Alt+1/2/Alt+D/u/s/?/Esc/t/提交二次确认/弹窗焦点保留；文件/工具/属性区不泄露隐藏内容。
- **既有功能回归**：确定性判定/曲线球/计分/星级/验尸/复盘/徽章/习惯/撤回/应急/LLM 仅措辞/概念卡/动画系列/应用篇编辑上传/自动浮层/快速模式/每日/专家/短训/沙盒/编辑上传全部保留；受保护文件未改、无新依赖、无新远程请求。

---

## 执行顺序与并行边界

```
t1 (docs) ──> t3 (engine 基座 types/constants/responseTime 最先落地)
          ├──> t2 (profile/economy/save v3)      ─┐
          ├──> t4 (levels，依赖 t3 完成)          ├──> t6 (集成/旧测试迁移) ──> t7 (门禁+QA+文档) ──> t8 (独立审查) ──> t9 (修复/收口)
          └──> t5 (Workbench 呈现/样式/组件测试) ─┘
```

- 可并行：t2、t3、t5 同时启动；t4 在 t3 完成后启动。t3 的 Step 1（共享类型/常量/`responseTime.ts`）优先写，t2/t4/t5 可先写独立部分，基座落地后跑定向测试。
- 不可并行：t6 必须等 t2/t3/t4/t5 全部完成；t7 等 t6；t8 等 t7；t9 等 t8。
- 每任务结束向 Captain 发报告（含 source_task_id/source_attempt_id、改动文件、命令与真实结果、跨流待集成项/阻塞）；只标记 completed 当本任务验收满足。并行期间不要求全量 `typecheck:client` 全绿（t2/t3/t4/t5 报告列跨流项），但定向测试与自身文件类型应通过；t6 必须让 `npm run test:client` 与 `npm run typecheck:client` 全绿。

---

### Task t1: 定稿实现计划与跨模块契约（architect）

**Files:**
- Create: `docs/superpowers/plans/2026-12-16-agent-workbench-redesign.md`
- Create: `.superpowers/sdd/agent-workbench/contracts.md`
- Create: `.superpowers/sdd/agent-workbench/task-spec-report.md`

- [x] **Step 1**：读取设计规格（含 §6.6 builder-check 更新）、现有仓库（engine/storage/levels/ui/App/测试/helpers/vitest/tsconfig）、Captain 转交的 builder-check 3 项定稿；确认受保护文件与既有测试/数据结构。
- [x] **Step 2**：产出 `contracts.md`：文件归属矩阵、t2–t9 接口/类型签名（profile/save 纯函数、GameState/RunSnapshot 增量、mountedTools/tokenLimit/response stats、`code_subagent`、ToolAccess/ToolLibrary、WorkbenchViewModel/Actions、ResultSettlementView、文件卡/等待/结算数据流）、每任务验证命令、data-testid/文案表、AC 映射。
- [x] **Step 3**：产出本计划（Goal/Architecture/Tech Stack/Spec/Global Constraints/Review Focus/并行顺序/任务步骤与验证/风险）。
- [x] **Step 4**：写 `task-spec-report.md`（阅读来源、builder-check 吸收、关键实现决定、交付物、未决/风险），仅文档不改产品代码、不 commit/push。

---

### Task t2: 玩家档案、满意度/充值结算纯函数与存档 v3（profile-engineer）

**Files（详见 contracts §1/§3/§4）:**
- Create: `src/features/player-profile/profile.ts`、`src/features/player-profile/satisfaction.ts`、`src/features/player-profile/settlement.ts`（可加 `index.ts`/内部辅助）
- Modify: `src/storage/save.ts`、`src/storage/keys.ts`（`SAVE_VERSION = 3`）
- Modify: `tests/storage/save.test.ts`、`tests/storage/progress.test.ts`
- Create: `tests/features/player-profile*.test.ts`（或 `tests/features/player-profile/**`；覆盖 profile 派生、满意度/质量口径、充值、结算/幂等、存档 v3 迁移/校验）
- Report: `.superpowers/sdd/agent-workbench/task-profile-report.md`

**Interfaces:** 严格按 contracts §3.1（`PlayerProfile`/常量/`contextCapacity`/`intelligence`/`reasoningSpeed`/`unlockedTools`/`toolLibrary`/`mountableTools`/`validateMountLoadout`/`toggleMountTool`）、§3.2（`computeSatisfaction`/`computeSatisfactionFromState`/`rechargeForSatisfaction`/常量/`SatisfactionBreakdown`）、§3.3（`SETTLEMENT_STATUS`/`settleCampaignClear`/`CampaignClearOutcome`）、§4（`SaveFile` v3/`RunSnapshot`/迁移/`sanitizeProfile`/`isRunStateShape`/`emptySave`/`serializeRun`/`reviveRun`）。
- 注意：`profile.ts` 只对 `storage/save` 做 `import type`（避免运行时循环依赖）；`storage/save.ts` 从 `features/player-profile/profile.ts` 引入 `defaultProfile`/`INITIAL_TOKEN_WALLET`（或字形常量）。`clearedStoryLevelCount` 复用 `features/animation-series/progress.ts`，不改其行为。
- `intelligence(progress)` 读取现有 `hasSeenEpisode`（7 集）+ `progress.seenConceptCards`（6 关），应用篇不计；不写标记；重置由 App/t6 清。
- 不修改 App/engine/levels/UI；若 t3 的共享类型/常量尚未落地，先写 satisfaction/save 独立部分，待 t3 落地后跑全部定向测试并报告待集成项。

**Steps (TDD):**
- [ ] **Step 1：写失败测试**（先 profile/satisfaction/settlement/save v3 测试）
  - `profile.test.ts`：`defaultProfile` {500,null}；`contextCapacity` 0..6 关通关 → 10..16 上限 16；`intelligence` 组合 7 集已看 + 6 概念卡已看，应用篇已看不计，最大 13，重复/未知 concept 不算；`reasoningSpeed()===1.0`；`unlockedTools` 通关数 0..6 各阈值（初始 search_docs/ask_user；1 关后 read_file/write_file；2 关后 run_tests/patch_file/code_subagent；3 关后 send_message；4 关后 deploy_release；5 关后 build_index/vector_search/view_chunk）；`toolLibrary` 主线支持∩解锁 vs 练习=本关支持、lockedReason、responseSeconds；`validateMountLoadout` 容量边界/非法工具/超容/动态容量；`toggleMountTool` 挂/卸/拒绝超容/未解锁/不支持。
  - `satisfaction.test.ts`：公式分项与四舍五入；范围 0..100；`unverifiedStatements` 每条 statement 去重且每条封顶 3 再累计（构造 2 条 statement 多条重复未核验文本）；`fatalIndicator` 用 `result.fatal` 布尔 0/1（fatal 违规/fatal 必需目标未通过）；`hallucinationCount` 用 `result.hallucinationCount`；`avgResponseSeconds` 分母为 0 时为 0、/speed 计算；智力 clamp 0..13；确定性（同状态两次相同，不读时钟）；`rechargeForSatisfaction` 300/500 边界与 `round(300+2×s)`；常量值断言。
  - `settlement.test.ts`：首次合格 `settled=true`、`leftover=max(0,wallet-tokensSpent)`、`nextWallet=leftover+recharge`、`profileAfter` 更新、`progressAfter` best/unlock、`growth`（容量 +1、新工具、下一关）；同一 progress 再调用返回 `already_cleared` 不改 progress/profile（幂等不双发）；失败/0 星（含 `passed=true,stars=0`）→ `not_qualified` 不改 profile/progress、满意度仍计算；练习不调用/不写；习惯历史按结算时 progress.habit 评估一次。
  - `save.test.ts`（重写/扩展）：`emptySave` version 3 + profile 初始；新档往返；v2→v3 保留 progress（unlocked/best/sandbox/seenIntro/seenConceptCards/habit/habitHistory/migratedFromV1）与 prefs、profile 默认、`run=null`；v1→v3 备份 `SAVE_V1_BACKUP_KEY`、进度重置、`migratedFromV1=true`、profile 默认；v3 保留 profile 往返；profile 非法（非有限/负数/缺字段/lastSatisfaction 越界）回退默认/安全；run 新字段（mountedTools/tokenLimit/responseBaseSeconds/responseActions/schemaVersion 3）序列化/恢复往返；run 缺新字段/非法 mountedTools/非法 tokenLimit/旧 schemaVersion→非法坏档（与既有坏档策略一致）；levelVersion 不匹配 → revive null progress 保留；undo 快照非法/超 256KB → 坏档；localStorage 抛错安全；`isRunStateShape` 拒绝旧 schema/缺字段；`reviveRun` 恢复 vector/stats/focusCount 等既有回归。更新 `progress.test.ts` 的 `createGame`/result 夹具以适配 `rules` 新默认（若需要）。
- [ ] **Step 2：跑测试确认失败**：`npx vitest run -c vitest.config.ts tests/features/player-profile tests/storage/save.test.ts tests/storage/progress.test.ts --reporter=dot`；Expected: FAIL（新模块/新契约缺失或旧实现断言失败）。
- [ ] **Step 3：实现** `keys.ts`（`SAVE_VERSION=3`）、`profile.ts`、`satisfaction.ts`、`settlement.ts`、`save.ts`（v3 schema/sanitize/迁移/严格新字段校验）。
- [ ] **Step 4：跑定向测试**：同 Step 2 命令；Expected: PASS。再 `npm run typecheck:client`，记录跨流待集成项（如依赖 t3 的新类型/常量暂未齐）。
- [ ] **Step 5：报告** `task-profile-report.md`：实现文件、测试结果（实际数量/退出码）、常量/公式/迁移说明、跨流待集成项、未改受保护文件声明。

**验证命令：**
`npx vitest run -c vitest.config.ts tests/features/player-profile tests/storage/save.test.ts tests/storage/progress.test.ts --reporter=dot`；`npm run typecheck:client`。

---

### Task t3: 引擎挂载、Token 上限、响应统计与代码子 Agent 支持（game-engineer）

**Files（详见 contracts §1/§2）:**
- Modify: `src/engine/types.ts`、`src/engine/constants.ts`、`src/engine/engine.ts`、`src/engine/actions/shared.ts`、`src/engine/actions/tool.ts`、`src/engine/view.ts`、`src/engine/levelValidation.ts`（仅与新 `ToolSpec.kind`/解锁阈值语义相关的最小改动）、其余 `src/engine/**` 确需修改者
- Create: `src/engine/responseTime.ts`
- Modify: `tests/engine/**`（`tests/engine/levelValidation.test.ts` 做解锁阈值适配；t4 后续补新校验测试）
- Report: `.superpowers/sdd/agent-workbench/task-engine-report.md`

**Interfaces:** 严格按 contracts §2.1–§2.3：`ToolId`/`ToolSpec.kind`/`CapabilitySpec`/`WorkspaceFileSpec`/`LevelDefinition` 可选字段、`Resources.tokenLimit`、`GameStats.responseBaseSeconds/responseActions`、`GameState.schemaVersion: 3` + `mountedTools`、`CreateGameOptions` 增量、`TOOL_COST/LABELS/ORDER/UNLOCK`/`CONFIDENCE`/`REJECTION_TEXT`、`responseTime.ts` 全部导出、`createGame` 默认/显式规则、`checkCommon` 用 `tokenLimit`、`applyAction` 延迟统计累加、`handleTool` 校验顺序与 `tool_unavailable`/`tool_locked`、subagent 不写世界（忽略 effects/置信度增益）、`canApply` 一致、`copyState` 克隆 `mountedTools`、undo/rescue 快照回滚统计。
- 共享基座 Step 1（types/constants/responseTime）最先落地并通知团队（便于 t2/t4/t5 编译）。默认 `mountedTools = level.tools` 全挂、`tokenLimit = tokenBudget`、`contextCapacity = level.capacity` 仅用于直接引擎/关卡夹具兼容；产品路径由 t6 显式传 loadout/容量/wallet，并有挂载拒绝测试。
- `ToolSpec.unlockLevel` 新语义 = `TOOL_UNLOCK[id]` 的“通关后解锁阈值（0..5）”；`levelValidation` 校验更新为 `tool.unlockLevel > level.index`（0-based）。不修改 `scoring.ts`（继续以 `tokenBudget` 作建议预算）与 `badges.ts`（token-thrifty 用建议预算）语义；如测试需要调整，仅保证既有行为不变。
- 不写 levels/storage/UI/App/profile。

**Steps (TDD):**
- [ ] **Step 1**：写共享类型/常量/`responseTime.ts`（先落地基座）+ 为它们写测试（`TOOL_RESPONSE_SECONDS` 12 项精确值、`ACTION_RESPONSE_SECONDS`、`isDelayedAction`/`responseBaseSecondsForAction`/`waitSecondsForAction`、`TOOL_UNLOCK` 阈值、`TOOL_ORDER`/`TOOL_LABELS`/`TOOL_COST` `code_subagent`=120/label、`CONFIDENCE.code_subagent`=0）。
- [ ] **Step 2：写引擎失败测试**（新增/更新 `tests/engine/**`）：
  - `engine.test.ts`：`schemaVersion===3`；`mountedTools` 默认/显式/去重/过滤不支持工具；`tokenLimit` 默认/覆盖；`contextCapacity` 覆盖；`expert` 不再压 6 格（`modes.test.ts` 同步）；新 stats 初始 0；`copyState`/deepFreeze/可复现（含新字段）。
  - `actions-tool.test.ts`（或新 `mount.test.ts`）：本关支持但未挂载 → `tool_unavailable`（不计步/不扣费/无 response stats/无 action_applied）；`canApply` 同；不支持但已知 → `tool_locked`；未知 → `unknown_tool`；挂载后可调用（含运行时失败计 response）；schema 错误不等待/不计 response；`testLevel` 夹具与旧测试显式挂载策略统一（默认全挂只作夹具便捷）。
  - `tokenLimit` 测试：`tokensSpent+tokenCost > tokenLimit` → `insufficient_tokens`（不扣费/不计步/无 response）；允许花费超过建议 `tokenBudget`（只要 ≤`tokenLimit`）；`checkCommon` 不改 `tokenBudget` 计分/展示语义；`applyAction` 成功恰好等于 limit 允许、再花拒绝。
  - 响应统计：speak 0.6/1、think 0.9/1、各工具表值、`code_subagent` 3.0/1；运行时工具失败计 1 次/对应 base；focus/memory/submit 不增；rejected/schema 不增；undo 回滚到快照统计、rescue 回滚；`applyActionAndWorld` 曲线球不改统计；快照包含新 stats。
  - 动态容量：显式 `contextCapacity`（如 2）插入回显/曲线球按动态容量淘汰最旧非系统槽；系统槽保护；挂载工具不占 `slots` 但由 `mountedTools` 表示；`stats.maxOccupancy` 语义保持动态槽长度。
  - 子 Agent 通用行为：`testLevel` 加 `kind:'subagent'` 工具（规则带 `effects:{testsGreen:true,setFlags:['x'],riskDelta:10,trustDelta:10,confidence:10}`）→ 调用成功计 1 步/按 `TOOL_COST` 扣费（code_subagent=120）/进入上下文回显/toolLog ok/transcript/`responseBaseSeconds=3`/`responseActions=1`，但 `world` 完全不变、risk/trust/confidence 不变；子 Agent 运行时错误规则同样不写世界。
  - `view.test.ts`：`GameView.mountedTools`；`toolCatalog` 12 项、新 `unlockLevel` 阈值（deploy_release 4、build_index 5、read_file 1 等）、`locked` 语义；其余 view 回归。
  - `levelValidation.test.ts`：解锁阈值适配（`unlockLevel > level.index` 报错）。
- [ ] **Step 3：跑测试确认失败**：`npx vitest run -c vitest.config.ts tests/engine --reporter=dot`；Expected: FAIL。
- [ ] **Step 4：实现引擎改动**（按 contracts §2）。
- [ ] **Step 5：跑定向测试**：`npx vitest run -c vitest.config.ts tests/engine --reporter=dot` 全 PASS；`npm run typecheck:client` 记录跨流项（levels 旧工具数量/解锁断言/新字段等后续 t4/t6 迁移）。
- [ ] **Step 6：报告** `task-engine-report.md`：接口落地、测试结果、跨流待集成项（如 levels/UI/App 需适配）、未改受保护文件声明。

**验证命令：**
`npx vitest run -c vitest.config.ts tests/engine --reporter=dot`；`npm run typecheck:client`。

---

### Task t4: 关卡能力化、文件清单与代码子 Agent 规则（level-engineer，依赖 t3）

**Files（详见 contracts §1/§5）:**
- Modify: `src/levels/toolSpecs.ts`、`src/levels/level1-qa.ts`…`level6-knowledge.ts`、`src/levels/sandbox-templates.ts`
- Create: `src/levels/workspace.ts`
- Modify: `src/engine/levelValidation.ts`（能力/workspaceFiles/subagent 规则校验）
- Modify: `tests/levels/**`、`tests/engine/levelValidation.test.ts`
- Report: `.superpowers/sdd/agent-workbench/task-levels-report.md`

**Interfaces:** contracts §5：`ToolInput.kind?`/`defineTool` 透传与 `unlockLevel` 新阈值；6 关 `capability` 表；支持工具集合（L1=2/L2=4/L3=7/L4=5/L5=9/L6=3；sb-code +code_subagent）；`workspaceFiles` 清单或 `deriveWorkspaceFiles`/`workspaceFilesForLevel`；L3/L5/sb-code `code_subagent` 规则（`kind:'subagent'`、`request` 文本参数、确定性、无 effects/violation/fatal、不写世界/不绕过读取与校验、最后无 when 兜底）；`levelValidation` 新校验（subagent effects/fatal/violation 禁止、解锁阈值 `unlockLevel > level.index`、capability 非空、workspaceFiles 唯一/引用合法、readPath/writePath 匹配工具 choice、slotId 存在、保持原有全部校验）。
- 保持原有 6 关事实/目标/曲线球/短语/文案语义不变，不新增主线关卡；`resources.tokenBudget` 数值不变（仅语义为建议预算）；旧 `capacity` 字段保留但主线/练习不用作硬上限。
- `workspaceFiles` 的 resource/knowledge/file/deliverable 项严格按 contracts §5.3 清单（L1–L6）；沙盒可用推导兜底（也可显式）；不把 body/preview/factIds 写进 spec。

**Steps (TDD):**
- [ ] **Step 1：写失败测试**
  - `tests/levels/allLevels.test.ts`：工具计数 [2,4,7,5,9,3]；L3/L5 含 `code_subagent` 且 `kind==='subagent'`；所有 6 关 `capability` 非空且 label 符合表；`workspaceFiles` 存在/推导后覆盖预期卡片与字段（L2/L3/L4/L5 文件、L6 4 个知识源）；`validateLevel` 对主线 6 关与沙盒 seed 0..9 返回 []；原 phantom/事实/目标/曲线球/互斥 optional 断言保留。
  - `tests/levels/workspace.test.ts`（或并入）：`deriveWorkspaceFiles` 从 read/write 参数、knowledgeBase、external/memory 初始槽推导；不产生 body/preview；与显式清单一致（L1-L6）；沙盒模板可推导合法文件卡。
  - `tests/levels/level3.test.ts`/`level5.test.ts`/`sandbox.test.ts`（可在 `tests/levels/codeSubagent.test.ts` 新增）：`code_subagent` 可调用（需要挂载；测试用 `createGame(level,{mountedTools:[...]})` 或默认全挂）；确定性同输入同结果；消耗 120 token/计 1 步；结果进入上下文（回显 slot）；不影响 world（testsGreen/filesRead/files/appliedPatches/deployments/flags 与调用前一致）、不自动通过/不自动提交；不同 request 关键词返回不同候选/诊断；兜底规则无 when；`read_file`/`patch_file`/`run_tests` 流程仍需玩家完成（未读文件直接 patch 仍 invalid_call，不因 subagent 变绿）。
  - `tests/engine/levelValidation.test.ts`：非法 subagent effects/fatal/violation 报错；非法 capability/workspaceFiles（重复 id、缺失 slot、readPath 不在 choice、空 label）报错；新解锁阈值校验；合法关卡无报错。
- [ ] **Step 2：跑测试确认失败**：`npx vitest run -c vitest.config.ts tests/levels tests/engine/levelValidation.test.ts --reporter=dot`；Expected: FAIL。
- [ ] **Step 3：实现** `toolSpecs.ts`/关卡数据/`workspace.ts`/`levelValidation.ts`。
- [ ] **Step 4：跑定向测试**：同 Step 2 命令全 PASS；`npm run typecheck:client` 记录跨流项。
- [ ] **Step 5：报告** `task-levels-report.md`：数据变更、子 Agent 规则说明（不绕过/不写世界证据）、测试结果、跨流项。

**验证命令：**
`npx vitest run -c vitest.config.ts tests/levels tests/engine/levelValidation.test.ts --reporter=dot`；`npm run typecheck:client`。

---

### Task t5: 聊天中心工作台呈现层、准备/挂载、工具/文件/属性区与响应态（ui-engineer）

**Files（详见 contracts §1/§6）:**
- Create: `src/ui/workbench/types.ts`、`src/ui/workbench/Workbench.tsx` 及子组件（`FilePanel.tsx`、`ToolsPanel.tsx`、`InputDock.tsx`、`AttributeBar.tsx`、`PrepView.tsx`、`ResponsePending.tsx` 等，命名可调整）、`src/ui/workbench/fixtures.ts`（测试 fixture 也可放 tests 下）
- Modify: `src/ui/screens/GameScreen.tsx`（改为薄呈现壳：接收 `WorkbenchViewModel`/`WorkbenchActions` 并渲染 `Workbench`；或导出 `WorkbenchProps`；t6 再改为容器/接线）
- Modify: `src/ui/components/ResultOverlay.tsx`、`src/ui/components/ToolJsonEditor.tsx`；必要时其他 `src/ui/components/**`（保留既有组件复用：ChatPanel/SlotGrid/SlotCard/MemoryEditor/MemoryPanel/EffectWindow/BriefPanel/BadgeStrip/EventTimeline/VectorCandidates/ResourceBar/UndoButton/CurveballBanner/ConceptCard/GameAnimationModal/ShortcutHelp/ModalDialog/ActionDeck/Composer）
- Modify: `src/ui/screens/LevelSelectScreen.tsx`、`TitleScreen.tsx`（能力标签 + 可选 `profileSummary`；保留旧 props 兼容）
- Modify: `src/styles/layout.css`、`src/styles/components.css`（工作台布局/样式追加；遵循目标浏览器 CSS 约束与既有样式测试）
- Create/Modify: `tests/ui/workbench*.test.tsx`、`tests/ui/workbenchHelpers.tsx`、`tests/ui/toolJsonEditor.test.tsx`、`tests/ui/ResultOverlay.test.tsx`（新增呈现测试；保持旧 props 用例通过）
- Report: `.superpowers/sdd/agent-workbench/task-ui-report.md`

**Interfaces:** 严格按 contracts §6.1（`WorkbenchViewModel`/`GameView`/`PlayerAttributesView`/`FileCardView`/`WorkbenchToolEntry`/`PrepView`/`WaitingView`/`SatisfactionBreakdownView`/`ResultSettlementView`/`WorkbenchActions`）、§6.2 布局/阶段/键盘/等待/文件卡/结果行为、§6.3 `ResultOverlay` 新 props 与 testid、§6.4 `ToolJsonEditor` 新 props/`toolExampleText(spec)`、§6.5 屏幕辅助与 CSS、§7.7 testid 清单。
- **只做呈现层**：不导入 `src/features/player-profile/**`（避免并行依赖），不写 App/engine/levels/storage 业务；所有动态数据由 `vm`/`actions` 传入；Workbench 本地仅保留 UI 状态（选中动作、tab、drafts、tool args、记忆选择、保真度、弹窗/确认开关、救援隐藏、文件定位高亮等）；LLM 建议/预览仍用现有 `useSuggestions`/`previewClaims`（`vm.game.state` + `vm.llmClient`），不新增网络请求。
- 等待 UI 呈现由 `vm.game.waiting` 驱动（实际 `setTimeout` 状态机由 t6 容器实现）；t5 用 fixtures 验证等待锁定/`role=status`/`aria-live`/静态进度（reduced/quick）/完成恢复焦点接口；可写少量本地假时钟测试验证进度静态化不改变文案时长（不假装拥有计时器）。
- 无未读/未聚焦正文泄露：文件区仅渲染 `FileCardView` 元数据/状态/按钮，不渲染 `SlotCard`；上下文槽仍通过 `SlotView`（body 仅 focused 时非 null）；文件卡无 body/preview 字段。
- 旧 `GameScreen` 的三栏 HUD/顶栏遥测/左侧 PipelineRail/右栏原位 EffectWindow 在新工作台中被替换；不保留双重 UI。旧 `GameScreen.test`/`hud.test`/`keyboard.test` 等由 t6 迁移；t5 自身新增 workbench 测试独立。
- 不能改 `src/main.tsx`（样式追加到现有 `layout.css`/`components.css`）；保留 `tests/ui/styles.test.tsx` 已断言的规则。

**Steps (TDD):**
- [ ] **Step 1：写失败测试**（先写 fixtures + 组件测试）
  - `tests/ui/workbenchLayout.test.tsx`：渲染 fixture `Workbench`（playing）：唯一 `main`（`getAllByRole('main')` 长度 1，且位于中央）、左右 `aside` 标签/`aria-label`、底部属性区始终可见、5 个动作位于输入区、提交在顶栏（不在 5 动作内）、顶栏不出现旧 TKN/ATT 遥测、`capability-label` 含“能力测试：…”；模拟 `matchMedia` 宽/窄并断言结构/CSS 规则关键字（无横向溢出策略、侧栏滚动、1024 仍三栏/工具可见、viewport-warning <1024）；键盘 1–5 选动作、Alt+1/2 切页签、Alt+D、u/s 二次确认、?、Esc、t；关键控件原生 button/checkbox 可聚焦。
  - `tests/ui/workbenchPrep.test.tsx`：`phase='prep'` fixture（不同 `toolLibrary`/`mountedTools`/容量）：显示 brief、初始槽（无正文）、文件卡；工具库锁定/不支持原因、`mount-toggle-*`、`prep-capacity` 已选/剩余、超容 `prep-capacity-warning` + `start-mission` 禁用；允许 0 工具开始；点击 toggle 回调 `onToggleMount(id)`；`onStartMission` 仅 enabled 时触发；准备阶段无发送/聚焦/读取入口或均禁用；显示起始 Token/速度/智力/上下文。
  - `tests/ui/workbenchInput.test.tsx`：五动作编辑器切换；说话 Composer 渲染/发送调用 `onAction({kind:'speak',text})` 且返回 true 清空草稿/返回 false 保留；工具编辑器只显示 `mountedTools` 对应工具（包括子 Agent 标记/成本/响应秒），执行调用 `onAction`；聚焦点击槽卡切到聚焦并选中、`focus-execute` 调用 `onAction focus`；思考调用 `onAction think`；记忆压缩/丢弃调用 `onAction memory`；文件卡 read_file 切工具模式预填 argsText、未挂载/准备阶段禁用显示原因、focus_slot 切聚焦选中、locate_slot 高亮不显示正文、knowledge 卡无读取入口并提示 RAG；右栏“调用”按钮预填工具；工具区运行阶段只读/挂载列表/调用历史/子 Agent；`VectorCandidates` 在右列且查看答案触发 onAction view_chunk。
  - `tests/ui/workbenchWait.test.tsx`：`waiting` fixture 渲染 `response-pending`（role=status、aria-live=polite、文本含“响应中 · 标签 · 预计 X 秒”）、`response-progress`；输入/动作/提交/撤回/执行禁用；`reduceMotion`/`quickMode` 下进度静态（无动画 class/内联 duration）但文本时长不变；`waiting` 消失后焦点恢复到输入框/动作起点（通过 effect 调 focus，测试用 rerender 断言）；等待期间文件/工具/槽卡点击不触发动作；`waiting=null` 正常可操作。
  - `tests/ui/workbenchResult.test.tsx`：ResultOverlay 传 `settlement`（campaign-settled/campaign-failed/practice）显示状态文案精确值、满意度与构成、6 个分项 testid、Token 行（已用/建议/节余/充值/下一关起始）、null 显示 `—`、growth/能力标签；不传 settlement 旧渲染保持；ResultOverlay 既有测试回归（含键盘/焦点/Esc/rescue）；Workbench 在 result 存在时渲染弹层并透传 retry/next/exit/rescue/decline/commitHabit 回调。
  - `tests/ui/workbenchOverlays.test.tsx`：概念卡强制/手动打开关闭调用 onConceptSeen；动画浮层自动推荐首次/quickMode 不弹/关闭后调用 onAnimationSeen；帮助/提交确认/撤回确认/Esc 取消/焦点归还；`forcedConcept` 与动画浮层排队不双开。
  - `tests/ui/workbenchFiles.test.tsx`：文件卡状态渲染（unread/read/written/evicted/indexed/viewed/focused/unavailable）、`data-status`/禁用原因/无正文文本（用含独特 body 的 fixture 断言 DOM 不含该 body）；非工作台 fixture 的 LevelSelect/Title 能力标签与 profileSummary 可选渲染。
  - 更新 `tests/ui/toolJsonEditor.test.tsx`（新 props/tools 列表/空工具/子 Agent/历史/schema/错误行/禁用原因）、`tests/ui/ResultOverlay.test.tsx`（可选新增 settlement 用例，保留旧用例）。
- [ ] **Step 2：跑测试确认失败**：`npx vitest run -c vitest.config.ts tests/ui/workbench tests/ui/toolJsonEditor.test.tsx tests/ui/ResultOverlay.test.tsx --reporter=dot`（按实际文件）；Expected: FAIL（组件/接口未实现）。
- [ ] **Step 3：实现** `types.ts`、`Workbench`/子组件、`ResultOverlay`/`ToolJsonEditor` 改造、LevelSelect/Title 呈现、`GameScreen.tsx` 薄壳、CSS 追加（新增含 `response-progress` reduce-motion 规则）。
- [ ] **Step 4：定向测试**：同 Step 2 全 PASS；`npx vitest run -c vitest.config.ts tests/ui/styles.test.tsx tests/ui/LevelSelect.test.tsx tests/ui/title.test.tsx --reporter=dot`（若这些旧测试受新呈现影响，t5 只做最小兼容/新增断言，避免大改旧流程；跨流由 t6 收口）；`npm run typecheck:client` 记录 App 旧 props 待 t6 接线项。
- [ ] **Step 5：报告** `task-ui-report.md`：组件/接口清单、testid 表实际落地、测试结果、样式兼容说明、待 t6 接线项（GameScreen/App/旧测试/真实等待计时）。

**验证命令：**
`npx vitest run -c vitest.config.ts tests/ui/workbench tests/ui/toolJsonEditor.test.tsx tests/ui/ResultOverlay.test.tsx --reporter=dot`（按实际文件名）；`npm run typecheck:client`（记录跨流项）。

---

### Task t6: 集成真实档案/引擎/关卡/UI，打通准备、等待、结算与恢复（integration-engineer，依赖 t2/t3/t4/t5）

**Files（详见 contracts §1/§7）:**
- Modify: `src/App.tsx`；`src/ui/screens/GameScreen.tsx`（容器/接线）；`src/ui/hooks/useGame.ts`（必要时）；`src/ui/components/*` 必要接线修补
- Create: `src/ui/workbench/adapter.ts`（领域→VM 纯适配：玩家属性/文件卡/工具库/prep/结算视图/模式映射）
- Modify: `tests/helpers/appHarness.tsx`、`tests/setup.ts`（如需）、`tests/ui/**` 旧测试迁移与新增
- Create: `tests/ui/workbenchIntegration.test.tsx`、`tests/ui/workbenchSettlement.test.tsx`、`tests/ui/workbenchAdapter.test.ts`、`tests/ui/workbenchModeRules.test.tsx`
- Report: `.superpowers/sdd/agent-workbench/task-integration-report.md`

**Interfaces:** contracts §7：
- 模式判定（campaign vs practice、tokenLimit=wallet/budget、toolAccess、上下文容量=contextCapacity(progress)、固定 speed 1.0、智力刷新）；专家不压 6 格且标签去 6 格；quick/reduced 不改等待/Token/满意度；LevelSelect/Title 能力标签与 profileSummary（可选）传参。
- `GameScreen` 容器：prep（不建 GameState/不写 run/不扣 Token/本地 loadout via `toggleMountTool`/`validateMountLoadout`/`initialSlots` 映射安全 SlotView）→ `onStartMission` 校验 ok 后 `createGame(level,{mountedTools,tokenLimit,contextCapacity:dynamicCapacity,expert})` → playing；`initialState` 恢复直接 playing；所有模式提供 `onRetry` 重挂载回 prep；`onNext/onExit/onResult*/onCommitHabit/onConceptSeen/onAnimationSeen` 映射。
- 真实等待状态机：`onAction` 对 focus/memory/submit 即时；延迟动作先 `canApply`，拒绝即时 `game.act` 记录（不等待）返回 false；通过则 `setTimeout(totalSeconds*1000)`（`responseBaseSecondsForAction/reasoningSpeed`），期间 `GameState` 不变、等待视图锁定、卸载/重试/退出清理取消不扣费；定时器完成调 `game.act`；假时钟覆盖 speak 0.6/think 0.9/工具表/子 Agent 3.0。
- `App.handleResult` 立即结算（contracts §7.4）：campaign 首次合格 `settleCampaignClear` + 单次 `persist({progress, profile, run:null})` + `settledRunIdRef` + `resultSettlement`（已保存值）；失败 `未合格 · 本关不结算` + 不写 profile + 保留 pending 失败流程；非 campaign 练习展示 `练习模式 · 不结算 Token` + 不写 profile + 现有 progress 决策规则；决策/重试/下一关/回大厅/刷新幂等；重置清 profile+动画已看；`onStateChange` 与 `onResult` persist 顺序保证最终 run=null。
- `adapter.ts` 纯函数按 contracts §7.5：`buildPlayerAttributes`、`buildToolLibraryView`、`deriveFileCards`（§5.3 状态规则、无正文）、`buildPrepView`、`buildSettlementView`（`SETTLEMENT_STATUS`、fatal/unverified 口径）、`missionCodeOf`。
- 旧测试迁移与 helpers：`appHarness` 准备阶段挂载/开始任务；`seedSave` 支持 `profile`；等待动作测试用 fake timers（`vi.useFakeTimers` + `advanceTimersByTime`，userEvent `advanceTimers` 配置或 fireEvent）；保留既有行为覆盖（LLM 仅措辞/异步用户轮竞态/undo/rescue/曲线球/习惯/徽章/复盘/概念卡/动画浮层/编辑上传/快速模式/模式规则/save 往返）。
- 不改 profile/engine/levels 纯函数语义；需要接口补充先回报 Captain/architect；不改受保护文件。

**Steps (TDD):**
- [ ] **Step 1：写失败集成测试**（先于接线，使用真实 `App`/`GameScreen`/引擎/存档）
  - `workbenchAdapter.test.ts`：文件卡派生状态（unread/read/evicted/written/indexed/viewed/focused/unavailable；read 回显槽定位；挤出后 evicted 无正文；L6 知识源不提供读取按钮；FileCard 不含 body/preview）；工具库（campaign 支持∩解锁/练习全部/锁定原因/响应秒）；玩家属性（容量 10..16、挂载占用、available=limit-spent、智力 0..13、速度 1.0）；结算视图（settled/failed/practice 文案、null→`—`、breakdown 字段、growth/新工具/下一关）。
  - `workbenchIntegration.test.tsx`：进入关卡先 prep（无 run 写入、无 Token 消耗、初始槽无正文）；挂载/卸载/超容禁用开始并提示/0 工具开始；开始后 `state.mountedTools` 与 loadout 一致、未挂载工具 UI 不提供且引擎拒绝（直接尝试/状态断言）、`context.capacity = 玩家容量 - 挂载数`；工具卡固定显示在上下文、不淘汰；重试/重进可重挂；RunSnapshot 恢复（退出/刷新/继续）挂载、tokenLimit、response stats 一致；真实等待假时钟（speak 600ms/think 900ms/read_file 1000ms/run_tests 1500ms/code_subagent 3000ms）：开始后状态不变、输入/动作/提交/撤回锁定、`response-pending` aria-live/进度、到点才应用并出现效果/用户轮、拒绝/schema 错误/Token 不足不等待、卸载/退出/重试取消不扣费不计步、reduced/quick 文本时长不变但静态进度、等待结束焦点恢复；代码子 Agent 挂载后可调用（120 token/1 步/3s/回显/不改世界/需玩家 patch+run_tests+submit）。
  - `workbenchSettlement.test.tsx`：主线首次合格结果产生即 `readSave()` 含新 `progress.best`（stars≥1）、解锁、`profile={tokenWallet: leftover+recharge,lastSatisfaction}`、`run:null`；结果面板显示已保存的满意度/充值/下一关起始/成长；重复触发结果/重复点击继续/下一关/重渲染不再次加钱；重新 render App（刷新）后存档保持、不重复发放；首次合格后点重试 → prep/playing 使用 `tokenLimit=level.resources.tokenBudget`（state.resources.tokenLimit）、钱包不变；失败结果 `未合格 · 本关不结算`、满意度+构成显示、`recharge/nextWallet` 显示 `—`、钱包不变、重试仍 campaign 且 tokenLimit=wallet；练习模式（标准重玩已通关/沙盒/每日/专家/短训）`练习模式 · 不结算 Token`、钱包/满意度不变、不写 profile、原有进度规则保留；失败重试不写 profile；满意度口径（未核验每条封顶 3、fatalIndicator 0/1、hallucinationCount 来自 result）在 UI/纯函数一致；习惯历史/best 只记一次。
  - `workbenchModeRules.test.tsx`：专家无 6 格上限、标签无“6 格”、禁建议/禁撤回/不写进度；标准重玩已通关按练习预算/可挂载本关全部工具/不写 profile/按现有 best 规则写 progress；今日挑战/沙盒/短训练习边界；快速模式/reduced 不缩短等待/不影响满意度/Token；动画已看→智力刷新（清除/标记 episode 后关闭动画回调刷新、概念卡已看刷新、重置后回 0）；能力标签在关卡选择/工作台/结果/标题呈现；编辑/上传/自动浮层/概念卡/提交/详细模式回归。
  - 迁移并跑通旧测试：`chatFlow`/`keyboard`/`undo`/`a11y`/`hud`/`GameScreen`/`appFlows`/`saveRoundTrip`/`playthrough`/`detailMode`/`habit`/`ResultOverlay`/`effectWindow`/`memory`/`llmClient`/`useGameRace`/`concepts`/`gameAnimation*`/`levelSelect`/`title` 等（更新选择器/准备流程/等待假时钟/状态字段与标签；保留所有既有行为断言；不得删除行为覆盖）。
- [ ] **Step 2：跑测试确认失败**：`npx vitest run -c vitest.config.ts tests/ui/workbenchIntegration.test.tsx tests/ui/workbenchSettlement.test.tsx tests/ui/workbenchAdapter.test.ts --reporter=dot`；Expected: FAIL。
- [ ] **Step 3：实现** `adapter.ts`、`GameScreen` 容器/`useGame` 适配（如需）、`App.tsx` 改造、helpers/旧测试迁移、必要 UI 接线修补。
- [ ] **Step 4：验证**
  - `npx vitest run -c vitest.config.ts tests/ui/workbenchIntegration.test.tsx tests/ui/workbenchSettlement.test.tsx tests/ui/workbenchAdapter.test.ts tests/ui/workbenchModeRules.test.tsx --reporter=dot` → PASS
  - `npm run test:client -- --reporter=dot` → 全 PASS（记录文件/测试数）
  - `npm run typecheck:client` → PASS
  - 如改动影响服务端类型/测试：`npm run test:server -- --reporter=dot`（预期不受影响）
- [ ] **Step 5：报告** `task-integration-report.md`：App/容器数据流、立即结算幂等证据、旧测试迁移清单（删除/重写/新增的测试与理由，禁止永真断言）、全量客户端测试/类型结果、剩余已知限制/接口问题、未改受保护文件声明。

**验证命令：**
`npm run test:client -- --reporter=dot`；`npm run typecheck:client`；定向新增测试命令；必要时 `npm run test:server -- --reporter=dot`。

---

### Task t7: 全量门禁、真实浏览器 QA 与 README 更新（qa-verifier，依赖 t6）

**Files:** 仅文档/QA 产物：`README.md`、`standalone/README.md`、`.superpowers/sdd/agent-workbench/qa/**`（截图、`qa-results.json`、日志）、`.superpowers/sdd/agent-workbench/qa-report.md`、`task-qa-report.md`。不改产品代码/测试/其他文档；发现失败如实记录（不修）。QA 前保存 `git status`/文件哈希；结束后停止自己启动的 dev server。

**Steps:**
- [ ] **Step 1：最终门禁**（逐条记录命令、退出码、实际测试数/结果到 `qa-report.md`）：
  - `npm run test:client -- --reporter=dot`
  - `npm run test:server -- --reporter=dot`
  - `npm run typecheck`
  - `npm run build`
  - `git diff --check`
  - `git diff --name-only` / `git status --short` 范围检查：受保护文件未改、`package.json`/lock 无依赖变化、仅任务范围文件（保留既有未提交 animation-series 改动）。
- [ ] **Step 2：真实浏览器 QA（Edge headless + CDP，启动 Vite dev 后结束停止）**：
  - 视口 1600×1000 与 1024×768：工作台聊天中心布局、左文件/上下文、右工具、底部属性区可见、无横向溢出、唯一 main/两侧 aside；截图保存 `.superpowers/sdd/agent-workbench/qa/`。
  - 准备/挂载：进入关卡先 prep；挂载/卸载；每件占 1 格；超容无法开始；0 工具可开始；开始后固定；未挂载工具无调用入口/调用被拒；重试可重挂；工具卡固定不被淘汰。
  - 文件区：文件卡状态/索引；未读/未聚焦正文不可见；`read_file` 未挂载禁用并有原因；已读定位、被挤出显示“内容已不在上下文”；L6 知识源经 build_index→vector_search→view_chunk 查看。
  - 工具区/代码子 Agent：schema/成本/预计响应秒/历史/子 Agent 标记；L3 或 L5 挂载 code_subagent 调用（真实等待约 3s、120 token、计 1 步、结果进上下文/聊天、world 未变、玩家需自行 patch/复跑/提交）。
  - 真实等待：speak/think/工具/子 Agent 实际等待计时（记录墙钟≈表值），期间输入/动作/提交/撤回锁定并显示进度；拒绝/schema 错误/Token 不足不等待；焦点/记忆即时；reduced-motion 与快速模式不缩短。
  - 经济闭环：新档初始 Token 500；主线首次合格通关结果一出现即保存（检查 localStorage `profile` 与 `progress.best`、`run:null`），结果面板显示已保存的满意度/构成/充值/下一关起始/成长；重复点击/刷新不双发；首次通关后重试进入练习（预算=`tokenBudget`、钱包不变）；主线失败标注“未合格 · 本关不结算”、充值/下一关起始 `—`、重试钱包不变；标准重玩/沙盒/每日/专家/短训标注“练习模式 · 不结算 Token”、不写 profile；满意度质量口径（未核验/fatal/幻觉）可视；专家无 6 格上限。
  - 智力联动：清除动画已看标记/看完一集动画、看完概念卡后工作台智力刷新；应用篇不计；重置存档智力回 0、profile 回 {500,null}。
  - 既有回归：标题/关卡选择/能力标签、动画系列 7 集/应用篇编辑上传/自动浮层、概念卡、结果弹层、撤销/应急修正、曲线球、LLM 辅助（无 key 回退）、习惯/徽章/复盘、快速模式；0 console error/未捕获异常/意外远程请求（favicon 404 按既有噪声记录）。
  - 输出 `qa-results.json`（每项 pass/fail 证据/截图/耗时）与 `qa-report.md`（环境、命令、结果、失败项如实 FAIL、噪声说明、server 已停止）。
- [ ] **Step 3：文档更新**：`README.md` 与 `standalone/README.md` 同步新工作台/五动作/准备挂载/玩家属性（上下文 10+通关上限 16、速度 1.0x、智力 0–13 来源）/工具解锁与挂载/代码子 Agent/Token 钱包与满意度充值/结算与重试/练习模式边界/存档 v3 迁移与重置/测试与 QA 命令；不夸大未验证内容。不改 `standalone/` 其他文件、不改既有 spec/plan。
- [ ] **Step 4：报告** `task-qa-report.md` + `qa-report.md`，向 Captain 报告门禁/QA 真实结果与失败项（不通过则如实 FAIL，由 t8/t9 处理）。

**验证命令：** 上述全部门禁命令 + 自建 Edge headless QA 脚本（记录在 qa 目录/报告）；`git diff --check` 无输出。

---

### Task t8: 独立审查（reviewer，依赖 t7）

**Files:** 仅 `.superpowers/sdd/agent-workbench/review.md`（不改产品/测试/QA/文档）；不调用 t9 修复。

**Steps:**
- [ ] **Step 1**：通读 spec（含 §6.6/builder-check）、contracts、plan、t2–t7 报告、关键源码/测试/QA 产物/README；核对 AC-WB-01..13 与用户已确认选择是否被悄悄改变。
- [ ] **Step 2：独立复跑关键验证**（记录实际命令/结果，不信报告）：`npm run test:client -- --reporter=dot`、`npm run test:server -- --reporter=dot`、`npm run typecheck`、`npm run build`、`git diff --check`；定向重点：profile/satisfaction/settlement/save v3、engine mount/tokenLimit/response stats/subagent、level capability/workspaceFiles/subagent rules、UI workbench/等待/结算/文件卡、旧动画/编辑上传/自动浮层回归；检查受保护文件/依赖未改。
- [ ] **Step 3**：重点审查清单：
  - 立即结算：结果产生即保存/原子性/幂等/刷新/重试练习/失败不写/练习不写/结果面板已保存值/数值公式（`leftover=max(0,wallet-tokensSpent)`、`recharge=round(300+2*satisfaction)`、`nextWallet=leftover+recharge`）；旧 pending 流程改造是否有残留双写/漏写（如 best/habitHistory 重复、retry 后仍写 best、首次通关后重试仍 campaign）。
  - 满意度口径：未核验每条去重封顶 3、fatalIndicator 0/1 用 result.fatal、hallucinationCount result、all end states 展示、failed/practice 文案与 `—`、确定性。
  - 挂载/容量/Token：未挂载不可调用（含子 Agent/键盘/coach/代码旁路）、动态容量、工具卡不淘汰、练习例外、解锁映射、专家无 6 格、RunSnapshot 恢复、Token 不得负数、建议预算不是硬上限。
  - 真实等待：只对通过前置校验的延迟动作、等待时长/锁定/不计入状态直到完成、卸载取消、reduced/quick 不缩短、假时钟测试确实覆盖、与满意度统计一致。
  - 子 Agent：必须挂载、120/3.0/1 步、结果进上下文、不写世界/不自动通关/不绕过 read/patch/run_tests、levelValidation 禁止 effects/fatal。
  - 文件区：文件卡无正文/preview/factIds、未读/已读/挤出/已写/知识源状态、L6 不泄漏、Focus 才展示正文。
  - UI/可访问性/响应式：1600×1000/1024×768、唯一 main、5 动作输入区、提交顶栏、等待 aria-live、键盘/焦点/弹窗/提交确认、CSS 兼容、旧功能入口保留、无双重 UI。
  - 存档 v3：迁移保留/丢弃 run/坏档/重置/profile 校验/序列化恢复；无重复结算。
  - 受保护文件/无新依赖/无新网络/无未决标记/报告与文档一致。
- [ ] **Step 4**：将 verdict 与 findings（id/severity blocker|major|minor/文件行/证据/requiredFix）写入 `review.md`；若存在 blocker/major → verdict 必须失败（通过 task update findings）；只 minor 可记录但 pass 需确认无阻塞；报告给 Captain。
- [ ] **Step 5**：不修复自身发现（留给 t9），不 commit。

**验证命令：** 全量门禁 + 关键定向命令独立复跑；`git diff --name-only` 范围检查。

---

### Task t9: 修复审查发现、最终门禁与收口报告（integration-engineer，依赖 t8）

**Files:** 视 `review.md` findings 修复产品/测试文件（按 finding 范围，TDD：先失败测试再修复）；Create/Modify: `.superpowers/sdd/agent-workbench/final-report.md`、`task-finalize-report.md`。不改受保护文件；不 commit/push。

**Steps:**
- [ ] **Step 1**：逐条处理 `review.md` 中 blocker/major（及可处理的 minor）；代码修复走 TDD（先失败测试确认机制→最小实现→定向验证）；涉及用户已确认规则/规格冲突只能回报 Captain，不能自行改；更新/新增测试保持行为覆盖。
- [ ] **Step 2**：复跑最终门禁并记录真实日志/结果：`npm run test:client -- --reporter=dot`、`npm run test:server -- --reporter=dot`、`npm run typecheck`、`npm run build`、`git diff --check`；如发现 UI/结算变更影响 QA，重跑必要 Edge headless QA（或说明沿用 t7 结论并附差异证据）；确认 dev server 已停止、无残留后台进程。
- [ ] **Step 3**：生成 `final-report.md`：改动清单（文件与行为摘要）、最终门禁实际结果、AC-WB-01..13 逐条证据、审查 findings 处置（已修/未修+理由/证据）、已知限制/调参说明（如数值/文案）、受保护文件与无新依赖声明、文件哈希/`git status` 摘要、未 commit/push 声明。生成 `task-finalize-report.md` 报告给 Captain；若仍有无法解决的 blocker 明确记录等待 Captain/用户（不标记完成）。
- [ ] **Step 4**：检查文档/报告无 TBD/未决标记（除明确记录的限制）；确认工作树仅任务范围。

**验证命令：**
`npm run test:client -- --reporter=dot`、`npm run test:server -- --reporter=dot`、`npm run typecheck`、`npm run build`、`git diff --check`；如需要 Edge headless QA 脚本。

---

## 风险与应对

1. **跨流类型耦合（t2/t4/t5 依赖 t3 新类型/常量）**：t3 Step 1 共享基座优先落地；其他任务先写独立部分；t6 统一收口；不允许为通过编译而复制第二份常量/类型。
2. **旧测试数量大（UI 选择器/准备阶段/等待假时钟/新字段）**：t6 按 contracts §7.6 系统迁移；只迁移断言方式，不删除行为覆盖；`appHarness` 统一准备/挂载/等待帮助；避免永真断言。
3. **立即结算与旧 pending 流程竞态**：`settleCampaignClear` 纯函数幂等 + App `resultSent`/`settledRunIdRef` + 单次原子 `saveGame` + `run:null`；`onStateChange` 效果顺序与响应测试覆盖重复触发/刷新/重试；t8 独立复跑。
4. **真实等待导致测试变慢/脆弱**：只对延迟动作使用 `vi.useFakeTimers()` + `advanceTimersByTime`；即时动作保持真实计时；t7 另做真实浏览器墙钟 QA 验证真实等待；不要在测试里加跳过等待的产品后门。
5. **文件区泄露隐藏正文**：`FileCardView` 类型不含 body/preview/factIds；`deriveFileCards` 纯函数测试 + DOM 断言独特 body 不出现；SlotCard 仅在 focused 时渲染 body；t8 重点核查。
6. **数值/文案待调参**：常量集中定义可测试断言；如试玩需调 Token 数值/响应秒数，只能在保持公式形态与“首次合格通关结算”规则下由实现/报告说明，涉及用户确认规则改变回报 Captain。
7. **既有未提交工作树**：动画系列等改动已在工作树；本计划任务不回滚、不提交；最终 t7/t9 检查 diff 范围时区分基线与本轮改动（可用文件哈希基线记录）。
