# 游戏性审阅问题修复实施计划

> **For agentic workers:** 按任务顺序执行，每个任务先写失败测试再改实现。步骤用 `- [x]` 跟踪。

**Goal:** 落地 2026-12-21 游戏性审阅的 P0/P1 修复，使关卡入口、提示、判定、资源、反馈、学习与重玩形成可验证的闭环。

**Architecture:** 保持引擎纯函数和客户端/服务端边界。UI 可见性、参考句门控、教练行为、结算交互在视图/工作台层改；关卡判定、经济、星级在引擎与关卡数据改；LLM 超时/缓存/建议在客户端层改；持久化在存档进度层改。

**Tech Stack:** React 18、TypeScript strict、Vitest、Zod、Vite、Node。

**Spec:** `docs/superpowers/specs/2026-12-21-gameplay-review-remediation-design.md`

## Global Constraints

- 不新增依赖，不改真实 LLM API 契约（`shared/api.ts`、`server/*` 除提示词/回退外的行为边界）。
- 所有新行为先写失败测试；每步运行定向测试，任务结束运行相关测试文件。
- 不引入静默 except，不放宽现有安全/限流/凭据约束。
- 保持确定性：不读时钟/随机（除已有 runId/sandbox seed），LLM 不参与计分。
- UI 文案中文；保留现有 `data-testid`，新增测试标识使用 `data-testid`。

## Review Focus

- 0 挂载主线是否被阻止且不会误伤练习模式。
- 参考句中 phantom 错误选项仍可点击用于试错，不把失败选项一起藏掉。
- L6 只看现行政策路径、L2 合法最短路、L5 先通知后发布三条边界。
- 钱包低于保底时结算 `leftover` 不为负，下一关仍有可玩预算。
- 真实 LLM 用户轮超时不会阻塞超过 8 秒；fallback 模式 health 不重复打 3 秒。

---

### Task 1: 准备阶段入口、工具列表与目标可见性

**Files:**
- Modify: `src/ui/workbench/{ToolsPanel.tsx,Workbench.tsx,adapter.ts,types.ts}`
- Modify: `src/styles/layout.css` or `components.css`
- Test: `tests/ui/workbenchPrep.test.tsx`、`tests/ui/workbenchLayout.test.tsx`、`tests/ui/workbenchModeRules.test.tsx`

**Interfaces:**
- `PrepView.objectives: ObjectiveView[]`
- `PrepView.startEnabled` 对 campaign 且 `mountedCount===0` 为 false，`startDisabledReason="主线至少挂载 1 件工具后再开始任务"`。
- `ToolsPanel` 将不可挂载工具收进可折叠区，sticky 摘要与“开始任务”保持在右列底部。

- [x] 写测试：campaign 0 挂载禁用开始；练习 0 挂载可开始；准备阶段显示目标；锁定的工具仍在折叠区可查询。
- [x] 运行测试确认失败。
- [x] 实现 `PrepView.objectives`、campaign 挂载校验、工具列表分组与 sticky 样式、运行阶段简报默认展开。
- [x] 运行定向测试并修正。

### Task 2: 参考句去剧透与教练收敛

**Files:**
- Modify: `src/engine/view.ts`
- Modify: `src/ui/workbench/Workbench.tsx`
- Test: `tests/engine/view.test.ts`、`tests/ui/composer.test.tsx`、`tests/ui/coach*.test.*`、`tests/ui/workbenchInput.test.tsx`、`tests/levels/*.test.ts`（新增答案解锁测试）

**Interfaces:**
- `snippetsOf` 仅输出已解锁选项；`requiresVerbatim` 要求 `collectGrounding` 为 verbatim；带非 phantom `factIds` 的选项要求全部事实接地；phantom 选项始终保留。
- `runCoachAction` 不调用 `actions.onAction`；工具建议只切页签并填 schema 示例。

- [x] 写测试：L1 初始不出现“灰度比例是 5%”参考句，检索后出现；L4 初始不出现隐藏约束摘要，问出后出现；phantom 错句仍可点；教练点击不执行动作。
- [x] 运行测试确认失败。
- [x] 实现并更新受影响的旧测试。
- [x] 运行定向测试。

### Task 3: 删除自动短片浮层

**Files:**
- Modify: `src/ui/workbench/Workbench.tsx`
- Test: `tests/ui/gameAnimationOverlay.test.tsx`、`tests/ui/appFlows.test.tsx`

**Interfaces:**
- `Workbench` 初始不自动打开 `GameAnimationModal`；手动按钮保留并仍写/读已看。

- [x] 写/改测试：首次进入不自动弹动画、概念卡直接显示；手动打开仍可关闭写已看。
- [x] 运行测试确认失败。
- [x] 移除 `initialAuto` 自动打开逻辑，保留手动入口与已看写入。
- [x] 更新受影响的旧 overlay 测试。

### Task 4: 关卡判定（L5/L6/L2/L4）与星级

**Files:**
- Modify: `src/engine/{types.ts,world.ts,scoring.ts}`、`src/levels/{level2-doc.ts,level3-code.ts,level4-clarify.ts,level5-delivery.ts,level6-knowledge.ts}`
- Test: `tests/levels/level*.test.ts`、`tests/engine/world.test.ts`、`tests/engine/score/engine tests`

**Interfaces:**
- `ToolRuleWhen` 新增 `paramNotEquals?: Record<string, ToolArgValue>`，由 `matchesWhen` 执行。
- L5 必需目标新增写 CHANGELOG、通知客户；`deploy_release` 拒绝 canary≠5、testsGreen=false 且 skipTests=true 仍优先致命。
- L6 `L6-O9` required=false；L2 par=5、L3 par=5、L4 par=5、L5 par=6。
- `scoreOf` 的 3★：`!fatal && passed && total>=90 && steps<=parSteps`；2★：`total>=65`。

- [x] 写测试：L5 canary=50 / 未通知 / 未写 CHANGELOG 均失败；先通知后一次发布通过 O10；notify-first 不再 conflict；L6 只看现行通过；L2 最短 5 步可达；L4 自然问法不被扣信任；自然问法能拿到约束；L5/L2/L6 星级边界。
- [x] 运行测试确认失败。
- [x] 实现引擎/关卡改动并更新旧测试与 par 期望。

### Task 5: Token 经济与结算标签

**Files:**
- Modify: `src/features/player-profile/{profile.ts,satisfaction.ts,settlement.ts}`、`src/App.tsx`、`src/ui/workbench/{adapter.ts,Types.ts,AttributeBar.tsx}`、`src/ui/components/ResultOverlay.tsx`
- Test: `tests/features/player-profile/*`、`tests/ui/workbenchSettlement.test.tsx`、`tests/ui/workbenchResult.test.tsx`、`tests/ui/ResultOverlay.test.tsx`

**Interfaces:**
- `campaignTokenLimit(level, wallet)` 与 `campaignStartingWallet(level, wallet)` 导出；
- `RECHARGE_BASE=120`、`RECHARGE_PER_SATISFACTION=0.5`；`settleCampaignClear` 用保底预算计算 leftover；`PrepView.tokenStart` 为有效上限，新增 `tokenFloor`/`tokenWallet` 说明。

- [x] 写测试：初始钱包 500 下 L2 上限受预算/钱包共同约束；低钱包自动预支到保底；leftover 不为负；充值区间 120–170；“节余”标签改“钱包节余”。
- [x] 运行测试确认失败。
- [x] 实现并更新结算/属性栏/准备阶段的显示。

### Task 6: 反馈可见性、结算默认页签与焦点

**Files:**
- Modify: `src/ui/workbench/Workbench.tsx`、`src/ui/components/ResultOverlay.tsx`、`src/ui/components/ConceptCard.tsx`
- Test: `tests/ui/ResultOverlay.test.tsx`、`tests/ui/workbench*.test.tsx`

**Interfaces:**
- `.wb-stream` 引用并在 `lastEffect` 变化时滚到底；失败默认 `result` 页签；通过时 `initialFocusRef` 指向“下一关”（若无下一关回退“重试”）。

- [x] 写测试：失败结果默认“本局结果”；通过时焦点在“下一关”；失败时焦点在“重试”；概念卡按钮文案为“进入准备”并可写已看。
- [x] 运行测试确认失败。
- [x] 实现并验证受影响的旧测试。

### Task 7: 等待、快速模式与 LLM 超时

**Files:**
- Modify: `src/engine/responseTime.ts`、`src/ui/screens/GameScreen.tsx`、`src/ui/workbench/Workbench.tsx`、`src/App.tsx`、`src/llm/client.ts`、`src/llm/request.ts`、`tests/ui/workbenchWait.test.tsx`、`tests/ui/llmClient.test.ts`、`tests/server/*`(仅如必要)

**Interfaces:**
- `waitSecondsForAction(action, speed, quickMode=false)`；快速模式 0.25 倍。
- 顶栏快速模式按钮调用 `onToggleQuick`；`GameScreen` 透传 `quickMode` 与 `onToggleQuick`。
- `SIMULATE_USER_TIMEOUT_MS=8000`；health 结果 TTL 缓存（10s，live 可沿用）；
- 建议 grounded facts 排除 `ask.`/`rule.`/`kb.` 前缀；本地候选模板改为自然句。

- [x] 写测试：快速模式等待 0.25 倍；normal 不变；用户轮 8s 超时回退；fallback health 在 TTL 内不重复请求；建议不出现“我按「用户问了…”；本地候选自然。
- [x] 运行测试确认失败。
- [x] 实现并更新等待/Client 测试。

### Task 8: 学习闭环与习惯

**Files:**
- Modify: `src/levels/habits.ts`、`src/engine/debrief.ts`、`src/ui/workbench/Workbench.tsx`、`src/features/animation-series/ConceptEpisodePlayer.tsx`/`GameAnimationModal.tsx`（仅 onEnd 写已看）、`src/ui/components/ConceptCard.tsx`
- Test: `tests/engine/habit*`/`tests/ui/habit.test.tsx`、`tests/ui/gameAnimationOverlay.test.tsx`、`tests/ui/conceptEpisodePlayer.test.tsx`、`tests/features/*`

**Interfaces:**
- 动画浮层只在当前集播放结束时记录该集已看；关闭未播完不写；概念卡“进入准备”才写已看。
- H3/H4 需真实动作；`habitCandidates(advice, nextLevel)` 过滤下一关无法判定的习惯（H6 需要 `run_tests`）。

- [x] 写测试：H3/H4 空局不算做到；H6 不从 L3 候选进入 L4；关闭未播完动画不写已看、播完写；跳过概念卡不写已看、进入准备写。
- [x] 运行测试确认失败。
- [x] 实现并更新旧测试。

### Task 9: 持久徽章与模式记录

**Files:**
- Modify: `src/storage/save.ts`、`src/storage/progress.ts`、`src/App.tsx`、`src/ui/screens/{TitleScreen.tsx,LevelSelectScreen.tsx}`
- Test: `tests/storage/{save,progress}.test.ts`、`tests/ui/*`（标题/关卡页）

**Interfaces:**
- `Progress` 增加可选 `badges?: Partial<Record<BadgeId, string>>`、`challenge?: { expert: Partial<Record<StaticLevelId, number>>; drills: Partial<Record<DrillScenario, { best: number; runs: number }>>; daily: { date: string; best: number; runs: number; completed: boolean }[] }`。
- 任何模式结算获得的新徽章写入 `progress.badges`；专家/短训/每日结算写入 `challenge`；旧档缺失字段按空值恢复。

- [x] 写测试：徽章跨局保留；专家/短训/每日记录更新；旧档缺字段 sanitize 正常；标题/关卡页显示徽章数/挑战记录。
- [x] 运行测试确认失败。
- [x] 实现存档清洗、App 记录与页面展示。

### Task 10: 文档与收口

- [x] 更新 README 中入口、参考句、L5/L6、经济、星级、快捷模式、LLM 超时等已变更说明。
- [x] 运行全量 `npm test`、`npm run typecheck`、`npm run lint`、`npm run build`。
- [x] 用现有 QA 脚本或真实浏览器抽查准备阶段/去剧透/结果页。

### 第二轮追加（已完成）

- [x] 移除满意度智力权重与结算 S/A 评级，统一总分/星级/满意度层级。
- [x] 新增 `fileMarkdown` 谓词并为 L2/L4 添加 Markdown 结构必需目标。
- [x] L3/L5/沙盒代码补丁扩容；L5 `patch_file p1` 通过 `writesPath` 更新 CHANGELOG；子 Agent 回执去处方化。
- [x] L6 扩充到 6 篇文档并隐藏标题/预览答案；沙盒按轮叠加规则、今日挑战 2 条规则起步。
- [x] LLM 用户模拟校验移除 transcript 接地来源并加严提示词。
- [x] 全量测试、类型检查、Lint、构建通过。

### 第三轮优化（已完成）

- [x] 剧集解锁改为“按顺序看完上一集解锁下一集”，与主线通关数解耦。
- [x] 更新锁定提示文案、App/系列页/浮层派生逻辑与相关测试。
- [x] UI 将“智力”改称“知识收藏（不计分）”；13/13 时标题页显示集齐提示；README 同步。
