# Task t5 报告：聊天中心工作台 UI、准备/挂载、文件/工具/属性区与响应态

- 任务：t5（ui-engineer），attempt 1，attempt_id `d79cfc64-7bc3-4c23-993b-a5532fea941d`
- 日期：2026-12-16
- 依据：`docs/superpowers/specs/2026-12-16-agent-workbench-redesign-design.md` §8、`.superpowers/sdd/agent-workbench/contracts.md` §6/§7.7、`docs/superpowers/plans/2026-12-16-agent-workbench-redesign.md` t5
- 状态：完成（TDD 先红后绿；未 commit/push；未新增依赖；未改受保护文件）

## 1. 交付物（仅任务范围文件）

### 新建（`src/ui/workbench/`）
- `types.ts`：严格按 contracts §6.1 的 `WorkbenchViewModel` / `WorkbenchGameView` / `WorkbenchToolEntry` / `FileCardView` / `PrepView` / `WaitingView` / `SatisfactionBreakdownView` / `ResultSettlementView` / `PlayerAttributesView` / `WorkbenchActions` 等类型契约（`GameView`/`SlotView` 来自 `src/engine/view`，`UndoCheck` 来自 `src/engine/undo`）。
- `fixtures.ts`：纯数据夹具工厂（不读写存储、不依赖 App/容器、不导入 `player-profile`）：
  - `fixtureLevel()` / `fixtureTools()`（12 工具含 `code_subagent`、capability、workspace 文件、初始槽含唯一未聚焦正文标记）
  - `makeGameState()` / `makeView()` / `makeLevelResult()` / `makeEndedState()`（v3 schema、mountedTools、tokenLimit、response 统计）
  - `makeToolLibrary()` / `makeFileCards()` / `makeWaiting()` / `makePlayer()`
  - `makePlayingVm()` / `makePrepVm()`（支持 `reduceMotion`/`quickMode`/`forcedConcept`/`seriesUnlockedCount` 等选项）
  - `makeBreakdown()` / `makeSettlementView()` / `makeFailedSettlementView()` / `makePracticeSettlementView()`（固定文案：`已结算 · 用户已充值` / `未合格 · 本关不结算` / `练习模式 · 不结算 Token`）
  - `makeWorkbenchActions()`（默认 no-op 实现）
- `Workbench.tsx`：聊天中心工作台呈现层（props `{ vm, actions }`，导出 `WorkbenchProps`）。不导入 `src/features/player-profile/**`。
- `FilePanel.tsx`：左列文件区（仅 `FileCardView` 元数据/状态/动作，无正文/preview）。
- `ToolsPanel.tsx`：右列工具区（准备阶段可挂载 / 运行阶段只读、调用历史、子 Agent 标记、L6 候选答案）。
- `AttributeBar.tsx`：底部属性区（玩家属性 + `ResourceBar` + 可展开事件时间线抽屉）。
- `ResponsePending.tsx`：真实等待的可见进度（`role=status` / `aria-live=polite` / 进度条；静态化开关）。

### 修改（呈现层，保持旧组件兼容）
- `src/ui/screens/GameScreen.tsx`：改为薄呈现壳（`GameScreenProps = { vm, actions }` → `<Workbench/>`），供 t6 改为容器/接线。
- `src/ui/screens/LevelSelectScreen.tsx`：节点显示 `能力测试：${LEVELS[id].capability.label}`（能力存在时，`data-testid="capability-{id}"`），新增可选 `profileSummary`（`data-testid="profile-summary"`，缺省不渲染），保留全部既有入口与 `best-{id}`。
- `src/ui/screens/TitleScreen.tsx`：新增可选 `profileSummary` 与 `capabilityLabel`（缺省取 `LEVELS['level-1'].capability`，`data-testid="title-capability"`）；原入口/重置/开关/重看开场/统计文本保留；顶栏旧 `8-SLOT CONTEXT` 文案按新属性改为 `CONTEXT 10–16`（无旧测试依赖该字符串）。
- `src/ui/components/ToolJsonEditor.tsx`：按 contracts §6.4 重写为新 props（`tools/toolId/onToolChange/argsText/onArgsTextChange/onExecute/history/disabled/disabledReason`）与 `toolExampleText(spec: ToolSpec | null)`；只渲染已挂载工具页签、显示成本/预计响应秒（`TOOL_RESPONSE_SECONDS`）/子 Agent 标记；无挂载工具时显示“本局没有挂载工具”且执行禁用；保留 schema/参数表/行内错误/示例/历史回填及全部既有 testid；`disabledReason` 显示在状态区并禁用输入/按钮。
- `src/ui/components/ResultOverlay.tsx`：新增可选 `settlement?: ResultSettlementView | null`、`capabilityLabel?: string | null`；未传时旧渲染不变；传入时在“本局结果”页签渲染结算区块（状态/满意度/5 分项与口径/Token 行 null→`—`/成长/能力标签）。
- `src/ui/components/SlotCard.tsx`：新增可选 `disabled`、`selected`（`data-selected`、`slot--selected`/`slot--locked`）。
- `src/ui/components/SlotGrid.tsx`：新增可选 `mountedTools`（固定挂载卡 `mounted-tool-card-{id}`，占 1 格不可淘汰）、`usage`（总占用/属性容量）、`selectedSlotId`、`locked`；默认行为不变（旧组件测试通过）。
- `src/ui/components/MemoryEditor.tsx`：加 `data-testid="memory-editor"` 与可选 `locked`（等待期间禁用复选框/下拉/按钮）。
- `src/ui/components/Composer.tsx`：textarea 加 `data-testid="composer-input"`、`disabled`、`aria-disabled`（等待/禁用真正禁用输入区）。
- `src/ui/components/BriefPanel.tsx`：`objectives` 改为可选（缺省 `[]`，空时不渲染目标列表），供准备阶段简报复用。
- `src/ui/components/UndoButton.tsx`：新增可选 `lockedReason`（准备/等待阶段覆盖禁用原因）。
- `src/ui/components/ConceptCard.tsx`：新增可选 `toolLabels`（工作台没有完整 `LevelDefinition` 时展示已挂载工具名），旧 `level` 用法兼容。
- `src/styles/layout.css`：追加工作台三栏+底部全宽网格（`grid-template-columns: minmax(220px, 20%) minmax(0, 1fr) minmax(220px, 22%)`、高度锁定 100vh、侧栏内部滚动）、1024–1279px 仍三栏、<1024px 沿用 viewport-warning 的单列兜底。
- `src/styles/components.css`：追加工作台组件样式、响应进度条动画 `@keyframes wb-response-grow`、`[data-reduce-motion='true']` 与 `@media (prefers-reduced-motion: reduce)` 下 `.wb-response__bar--animated` 静态化规则、结算区块、能力/档案摘要样式。未使用 `color-mix(` / `:has(` / `@container` / `oklch(` / `light-dark(`；保留既有 `styles.test.tsx` 断言的规则。

### 测试（`tests/ui/`）
- 新建 `workbenchHelpers.tsx`（`mockActions`、`renderWorkbench`、`actionTab`、`lastActionCall`）。
- 新建 `workbenchLayout.test.tsx`（9 用例）：唯一 `main`/左右 `aside`/底部属性区、5 动作在输入区、提交在顶栏且非动作、无旧 TKN/ATT 遥测、能力标签、属性文案、reduceMotion/quickMode 根标记、三栏/窄屏 CSS 关键字与 `<1024` warning、窄屏 matchMedia 结构、键盘 1–5/Alt+1/2/Alt+D/s+Esc/u+Esc/?/t/Esc、等待中键盘锁定、原生按钮/无正 tabindex。
- 新建 `workbenchPrep.test.tsx`（7 用例）：简报展开/折叠、初始槽（无正文）、文件卡、无发送/动作入口、提交/撤回/读取/聚焦禁用及原因、工具库锁定/不支持原因、成本/响应秒/schema/子 Agent 标记、`mount-toggle` 回调与锁定不可挂载、`prep-capacity`/起始 Token（钱包/预算）/速度/智力、0 工具可开始、超容 `role=alert` + 开始禁用 + 不触发、挂载固定卡。
- 新建 `workbenchInput.test.tsx`（14 用例）：5 动作编辑器切换、说话 accepted true 清空/false 保留、思考 topic、工具仅已挂载+子 Agent/成本/响应秒、非法 JSON 禁用、0 工具提示、聚焦点击槽卡/选择器/执行、记忆压缩/丢弃/保真度/拒绝保留、文件卡读取预填不发送/禁用原因/focus_slot/locate_slot 高亮不泄正文/知识源无读取入口+RAG 提示、运行阶段工具只读/调用预填/历史、L6 候选答案 `view_chunk` 与未挂载禁用、tokenLimit 用尽禁用原因。
- 新建 `workbenchWait.test.tsx`（8 用例）：`response-pending` 精确文案/role/aria-live/data-action、进度条动画与时长、speak/think 标签、等待锁定动作/输入/提交/撤回/槽卡/文件/工具调用、工具/聚焦/记忆编辑器锁定与原因、reduceMotion/quickMode 静态进度且文本时长不变、waiting 消失焦点恢复（说话→`composer-input`、思考→`think-topic`）、waiting=null 恢复。
- 新建 `workbenchResult.test.tsx`（7 用例）：`ResultOverlay` 未传 settlement 旧渲染、campaign-settled 状态/满意度 82/100/5 分项数值/口径文本/Token 行/成长/能力标签、campaign-failed 固定文案与 `—`/无成长、practice 固定文案与 `—`；Workbench 渲染弹层并透传 retry/next/exit/commitHabit、致命失败 rescue/decline 与隐藏救援入口。
- 新建 `workbenchOverlays.test.tsx`（9 用例，含 canvas mock）：强制概念卡关闭回调/手动概念；动画自动推荐首次不写已看/关闭写已看并回调 `onAnimationSeen`；quickMode 不弹不写；`forcedConcept` 与动画排队不双开；手动推理动画入口；帮助开关与焦点归还/打开时快捷键停用；提交确认取消/Esc/确认；撤回确认取消/确认；详细模式与时间线抽屉。
- 新建 `workbenchFiles.test.tsx`（6 用例）：FileCardView 无 body/preview/factIds、9 种状态与标签、DOM 无未聚焦槽位/隐藏正文；LevelSelect/Title 能力标签与 `profileSummary`（可选/缺省）、旧 props 兼容。
- 更新 `toolJsonEditor.test.tsx`（13 用例）：新签名 `toolExampleText(spec|null)`、只渲染已挂载页签、成本/响应秒/子 Agent 标记、空工具提示与禁用执行、JSON 解析/错误行/示例/历史回填/参数表/disabled 原因/未挂载 toolId。
- 更新 `ResultOverlay.test.tsx`：保留全部旧 props 用例，新增 settlement 呈现与未传不渲染用例。

## 2. testid / 文案实际落地清单

| 区域 | 实际落地 |
|---|---|
| 根/阶段 | `workbench`（class `game-layout workbench`，`data-phase`、`data-reduce-motion`）、`workbench-topbar`、`exit-button`、`mission-code`、`mode-label`、`capability-label`、`sandbox-note`、`detail-toggle`、`undo-button`、`help-button`、`submit-button`/`submit-hint`/`confirm-submit`（提交二次确认） |
| 布局 landmark | `workbench-left`（`aside aria-label="文件与上下文"`）、`workbench-center`（唯一 `<main>`）、`tools-panel`（`aside aria-label="工具"`）、`footer`（`aria-label="属性"`）/`attribute-bar` |
| 文件区 | `files-panel`、`file-card-{id}`、`data-status`/`data-kind`、`file-status-{id}`、`file-read-{id}`（read_file）、`file-action-{id}`（focus_slot/locate_slot）、`file-reason-{id}`（disabledReason，含 unavailable/准备阶段/未挂载）、`files-empty`；无任何 body/preview/factIds 渲染 |
| 上下文 | `slot-bay`、`slot-count`（总占用=挂载数+动态槽 / 属性容量）、`slot-{id}`、`mounted-tool-card-{toolId}`（固定卡，文案含“占 1 格 · 不可淘汰”）、`memory-panel`、`memory-toggle` |
| 聊天/输入 | `chat`、`chat-player`/`chat-user`/`chat-tool`/`chat-system`、`pipeline-rail`、`effect-window`、`response-pending`（role=status/aria-live=polite，文案精确 `响应中 · {label} · 预计 X 秒`）、`response-progress`、`action-deck`（5 tabs）、`tab-speak`/`tab-tool`、`composer-input`、`tool-json-editor`、`tool-tab-{id}`、`tool-args`、`tool-error`/`tool-parse-ok`/`tool-history-*`、`focus-execute`/`focus-slot-select`/`focus-selected`、`think-topic`/`execute-think`、`memory-editor`/压缩为便签/直接丢弃、`input-dock`、`editor-empty` |
| 准备阶段 | `prep-phase`、`prep-brief`/`brief`、`brief-toggle`、`prep-hint`、`prep-locked-input`、`mount-toggle-{toolId}`（原生 checkbox，aria-label 含工具名/成本/响应秒/锁定原因）、`prep-capacity`（已选/动态容量/剩余/超出）、`prep-capacity-warning`（role=alert）、`prep-token-start`（钱包/建议预算 + 钱包）、`prep-speed`、`prep-intelligence`、`start-mission`（“开始任务”）、`prep-start-reason` |
| 工具区 | `tool-library-mode`（`准备阶段 · 可挂载` / `运行阶段 · 只读`）、`tool-library-item-{id}`、`tool-library-locked-{id}`、`mounted-tool-{id}`、`tool-call-{id}`、`subagent-tag-{id}`、`tool-library-readonly`、`tool-panel-history-{index}`、`tool-history-empty`、`vector-candidates`、`view-chunk-{chunkId}`、`vector-disabled-reason`、`mounted-tools-empty` |
| 属性区 | `context-usage`、`player-speed`、`player-intelligence`、`player-token`、`player-last-satisfaction`、`resource-bar`（playing）/`resource-bar-empty`（prep）、`timeline-toggle`、`timeline-drawer`（展开时含 `EventTimeline` 的 `timeline`） |
| 结算/弹层 | `mission-debrief`、`result-settlement`、`result-settlement-status`（`settlement.statusLabel`）、`result-satisfaction`、`satisfaction-breakdown`、`sat-success`/`sat-steps`/`sat-latency`/`sat-intelligence`/`sat-quality`、`result-tokens-spent`、`result-suggested-budget`、`result-leftover`、`result-recharge`、`result-next-wallet`、`result-wallet-balance`、`result-growth`、`result-capability`、`rescue-button`/`rescue-decline`、`concept-card`、`game-animation-modal`/`open-game-animation`、`shortcut-help`、`rejection-toast` |
| 屏幕辅助 | `capability-{id}`（LevelSelect 节点）、`title-capability`、`profile-summary`（LevelSelect/Title，可选） |

## 3. 行为与呈现要点

- **聊天居中**：DOM 顺序为顶栏 → 左 `aside` → 中央 `<main>`（阶段指示/简报/聊天流/效果卡/响应中/输入区）→ 右 `aside`（工具区）→ 底 `footer`；`ActionDeck` 5 个动作与所有编辑器位于 `input-dock`，`提交` 仅顶栏。
- **准备/挂载**：同一工作台 `phase='prep'`；无 `ActionDeck`/Composer/focus-execute；文件卡与槽卡禁用；`start-mission` 由 `prep.startEnabled` 控制并二次守卫；`onToggleMount` 仅 `mountable` 项触发。挂载固定卡始终渲染在左列上下文区顶部（与动态槽共同计数，不参与淘汰）。
- **文件区**：`FilePanel` 只消费 `FileCardView`；`read_file` 动作切工具模式并预填 `argsText`（不发送）；`focus_slot` 切聚焦编辑器并选中；`locate_slot` 仅高亮 `SlotCard`（`slot--selected`/`data-selected`）不揭示正文；知识源无按钮并提示 RAG。
- **等待响应**：`waiting` 非空时 `lockReason='等待响应中…'`，动作条/编辑器/发送/提交/撤回/槽卡/文件卡/工具调用/候选答案全部禁用，键盘动作/提交/撤回/切换页签同样禁用；进度条动画时长来自 `waiting.totalSeconds`（`reduceMotion||quickMode` 时输出 `--static` 且无内联 animation-duration，文案时长不变）；`waiting` 由 true→false 时按当前动作把焦点还给 `composer-input`/`tool-args`/`think-topic`/`focus-slot-select`/记忆编辑器首个控件。
- **效果卡/阶段/徽章/曲线球**：`EffectWindow` 内嵌聊天流；`PipelineRail` 紧凑横向置于 `pipeline-rail`；`BadgeStrip`/`CurveballBanner` 在聊天流/输入上方；`EventTimeline` 在底部抽屉，`t` 键展开抽屉并聚焦 `footer`。
- **概念卡/动画**：`forcedConcept` 与自动推荐动画排队不双开；自动推荐仅首次挂载判定（`quickMode`/已有结果不弹且不写已看）；关闭动画按 `markEpisodeSeen`/`markGameAnimationSeen` 写入并调用 `actions.onAnimationSeen()`；概念卡关闭调用 `actions.onConceptSeen()`。
- **结果弹层**：仅当 `game.settlement` 且 `view.result` 存在时渲染 `ResultOverlay`；`debrief` 用既有 `buildDebrief(state, result, {detailMode})`；`previousHabit` 用既有 `habitById/checkHabit`；回调按 `WorkbenchActions` 透传；`capabilityLabel` 同时来自 VM。
- **LLM/预览**：说话编辑器挂载时才调用 `useSuggestions` + `previewClaims`（仅用 `vm.game.state` 与 `vm.llmClient`，不新增网络请求）；专家模式 `showSuggestions=false`。

## 4. 验证结果（实际命令与输出）

在仓库根 `D:\LLM模拟器`（Windows PowerShell）执行：

1. **先红（TDD Step 2）**：`npx vitest run -c vitest.config.ts tests/ui/workbench tests/ui/toolJsonEditor.test.tsx tests/ui/ResultOverlay.test.tsx --reporter=dot`
   - 结果：`Test Files 9 failed (9)`，`Tests 11 failed | 5 passed (16)`（Workbench 模块缺失、`ToolJsonEditor` 仍为旧 props/旧 `toolExampleText` 签名等，失败原因与目标一致），exit code 1。
2. **后绿（定向验证，契约 t5 命令）**：`npx vitest run -c vitest.config.ts tests/ui/workbench tests/ui/toolJsonEditor.test.tsx tests/ui/ResultOverlay.test.tsx --reporter=dot`
   - 结果：`Test Files 9 passed (9)`，`Tests 86 passed (86)`，exit code 0。
3. **样式/屏幕回归**：`npx vitest run -c vitest.config.ts tests/ui/styles.test.tsx tests/ui/LevelSelect.test.tsx tests/ui/title.test.tsx --reporter=dot`
   - 结果：`Test Files 3 passed (3)`，`Tests 18 passed (18)`，exit code 0。
4. **组件兼容回归**：`npx vitest run -c vitest.config.ts tests/ui/SlotCard.test.tsx tests/ui/BriefPanel.test.tsx tests/ui/ActionDeck.test.tsx tests/ui/PipelineRail.test.tsx tests/ui/styles.test.tsx tests/ui/LevelSelect.test.tsx tests/ui/title.test.tsx tests/ui/workbench tests/ui/toolJsonEditor.test.tsx tests/ui/ResultOverlay.test.tsx --reporter=dot`
   - 结果：除 `VectorCandidates.test.tsx` 中 2 个旧的 `GameScreen` 集成用例（旧 GameScreen props，属 t6 迁移）外全部通过（`Tests 120 passed | 2 failed`）；直接组件测试 `SlotCard/BriefPanel/ActionDeck/PipelineRail/styles/LevelSelect/title` 均通过。
5. **类型检查**：`npm run typecheck:client`
   - 本任务所有文件（`src/ui/workbench/**`、`src/ui/components/**`、`src/ui/screens/**`、`tests/ui/workbench*`、`tests/ui/toolJsonEditor.test.tsx`、`tests/ui/ResultOverlay.test.tsx`）**0 错误**。
   - 剩余错误均为 t6 负责的旧接线/旧测试迁移项：`src/App.tsx`（仍按旧 props 渲染 `GameScreen`）x1；`tests/ui/{chatFlow,composer,detailMode,gameAnimationOverlay,GameScreen,habit,helpers,hud,keyboard,memory,noNetwork,playthrough,VectorCandidates}` 使用旧 `GameScreenProps`/旧 `ToolJsonEditor level` props（共 49 条，见 `git`/typecheck 输出）。
6. `git diff --check -- src/ui src/styles tests/ui`：无输出（无空白错误）。
7. 未 commit/push；未改 `package.json`/lock、`src/App.tsx`、engine/levels/storage/profile、`src/main.tsx`、`server/`、`shared/`、受保护动画文件。

## 5. 样式兼容说明

- 仅在 `src/styles/layout.css`、`src/styles/components.css` 末尾追加工作台规则；所有新选择器使用 `wb-`/`workbench`/`.game-layout.workbench` 前缀，未改既有规则文本。
- CSS 兼容约束：无 `color-mix(`、`:has(`、`@container`、`oklch(`、`light-dark(`（`tests/ui/styles.test.tsx` 通过）；保留 `scrollbar-width` 与 `::-webkit-scrollbar`、`-webkit-backdrop-filter`、`[data-reduce-motion='true']`、`@media (prefers-reduced-motion: reduce)` 既有规则。
- 工作台三栏在 1024–1279px 仍保持三列（列宽收窄、侧栏内部纵向滚动），`<1024px` 沿用既有 `.viewport-warning` 覆盖提示；无横向溢出的样式策略：根 `height:100vh; overflow:hidden`，侧栏 `min-width:0; overflow-x:hidden; overflow-y:auto`，聊天流/输入区内部滚动，长文本 `overflow-wrap:anywhere`，schema `pre` 限高滚动。
- 新增 reduced-motion/快速模式静态化：`.wb-response__bar--animated` 在 `[data-reduce-motion='true']` 与 `@media (prefers-reduced-motion: reduce)` 下 `animation: none !important; width: 100%`。

## 6. 待 t6 接线项（跨流）

1. **GameScreen 容器/App**：`src/App.tsx` 仍向 `GameScreen` 传旧 props；t6 需改为容器（读取 `WorkbenchViewModel/WorkbenchActions` 或由 GameScreen 容器构造）并按 contracts §7.2/§7.3/§7.4 接线：
   - prep → playing（`onStartMission` 校验 + `createGame(level,{mountedTools,tokenLimit,contextCapacity,expert})`）、`onToggleMount` 用 `toggleMountTool`；
   - 真实等待状态机（`waiting` 由 t6 的 `setTimeout` 产生，`onAction` 返回是否接受；`waiting.totalSeconds = baseSpeed/speed`）；等待结束调用 `game.act`；
   - `adapter.ts` 产出 `files`（按 contracts §5.3 状态规则，禁用原因/read_file/focus_slot/locate_slot）、`toolLibrary`（campaign/practice）、`prep`、`player`、`settlement` 与 `level` 元数据（`capabilityLabel`、`conceptCard`、`debriefNotes`）；
   - `onResultRetry/Next/Exit/Rescue/DeclineRescue` 的决策与幂等保存（契约 §7.4）；
   - 动画关闭的 `markEpisodeSeen`/`markGameAnimationSeen` 现在在 `Workbench.closeGameAnimation` 内执行并随后调用 `onAnimationSeen()`；如果 t6 希望由容器统一写存储，可调整回调（当前行为已与旧 GameScreen 一致）。
2. **旧测试迁移**：以下测试仍按旧 `GameScreen` props/旧 `ToolJsonEditor level` props 编写，t6 按 contracts §7.6 重写/迁移（`GameScreen.test`、`hud`、`keyboard`、`a11y`、`chatFlow`、`appFlows`、`saveRoundTrip`、`playthrough`、`effectWindow`、`undo`、`detailMode`、`habit`、`memory`、`composer`、`noNetwork`、`gameAnimationOverlay`、`VectorCandidates` 的 GameScreen 集成段、`tests/ui/helpers.tsx` 等）。
3. **t4 关卡能力/文件数据**：`LevelSelectScreen`/`TitleScreen` 的能力标签在真实数据中依赖 t4 给 6 关写入 `capability`；本任务测试用 `vi.mock('../../src/levels')` 注入能力标签验证呈现逻辑，t6 集成测试应使用真实关卡数据断言。
4. **等待/准备阶段真实计时**：t5 只呈现 `vm.game.waiting` 驱动 UI；`setTimeout` 状态机与 `GameState` 不变性、卸载取消、假时钟推进由 t6 的 `GameSession` 实现并测试。
5. **真实等待进度动画时长**：`ResponsePending` 内联 `animationDuration = waiting.totalSeconds + 's'`；t6 需保证 `waiting.totalSeconds` 来自 `responseBaseSecondsForAction/reasoningSpeed`（单一来源），不要在容器里另行缩短。
6. **初始 `selected/tab` 行为**：Workbench 默认选中 `speak`；`Alt+1/2` 在说话/工具间切换并同步动作条选中；如 t6 需要"准备阶段进入时无选中动作"或其它默认值，可调整 Workbench 初值或通过后续需求提出。
7. **`Workbench` 并不负责**：`prep` 初始状态 → `createGame`、持久化、idempotent 结算、存档迁移/恢复（均 t6）。

## 7. 未决/风险

- 无阻塞项。风险点：
  - 1024×768 实际视觉（三栏 + 底部属性区 + 弹层）需 t7 真实浏览器 QA 确认；当前仅 jsdom 结构/CSS 关键字断言。
  - 旧测试在 t6 迁移前会因 `GameScreenProps`/`ToolJsonEditorProps` 变更而失败/类型报错（预期，已列清单）。
  - `TitleScreen` 顶栏旧文案 `8-SLOT CONTEXT` 改为 `CONTEXT 10–16`（与新上下文属性一致；无旧测试依赖）。
  - `ToolJsonEditor` 空工具/未挂载工具时仍渲染禁用的“执行”按钮（满足“执行禁用”），但无输入框；如 t6 期望不同可调整。
