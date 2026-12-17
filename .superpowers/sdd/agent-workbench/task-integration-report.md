# t6 任务报告：集成真实档案/引擎/关卡/UI，打通准备、等待、结算与恢复

- 任务：t6（integration-engineer，attempt 2 / `76938daf-b441-4571-a470-ba329a8c1008`）
- 依赖：t1 契约/计划、t2 档案/满意度/结算/存档 v3、t3 引擎挂载/Token/响应统计/子 Agent、t4 关卡能力/文件/子 Agent 数据、t5 工作台呈现层
- 状态：完成。`npm run test:client` 115 文件 / 1107 测试全绿；`npm run typecheck`（client+server）通过；`npm run test:server` 18 文件 / 180 测试全绿；`git diff --check` 通过；未 commit/push。

## 1. 交付文件（仅 t6 范围）

### 新建
- `src/ui/workbench/adapter.ts` — 领域→VM 纯适配：`missionCodeOf`、`buildPlayerAttributes`、`buildToolLibraryView`、`deriveFileCards`、`prepInitialSlotViews`、`buildPrepView`、`toSatisfactionBreakdownView`、`buildSettlementView`。
- `tests/ui/workbenchAdapter.test.ts`（15 用例）— 文件卡 9 种状态与无正文/无 preview/无 factIds 约束、工具库 campaign/practice 与子 Agent 条目、玩家属性/容量 10..16/Token 可用额/智力 clamp、准备视图超容与起始 Token 模式、结算视图 settled/failed/practice 精确文案与 null、满意度口径透传、结算幂等。
- `tests/ui/workbenchIntegration.test.tsx`（12 用例）— App 级准备/挂载/0 工具/超容防御/容量满禁用、未挂载工具引擎拒绝与无正文泄漏、真实等待状态机（0.6/0.9/0.8/1.0/1.5/3.0s，锁定/状态不变/焦点恢复/reduced-motion 与 quickMode 静态化）、退出/卸载取消不扣费、L3 工具与代码子 Agent（120 token/1 步/回显/不写世界/工具卡不淘汰）、RunSnapshot 恢复挂载/tokenLimit/context.capacity/响应统计并继续累计。
- `tests/ui/workbenchSettlement.test.tsx`（6 用例）— 主线首次合格结果产生即原子持久化 `progress+profile+run:null`（用例内用存档 run 快照独立重算期望值对账）、面板显示已保存值、刷新/点击下一关不双发、首次通关后重试/重进练习预算、主线失败不结算与重试仍 campaign、标准重玩练习不写 profile、专家/沙盒/每日/短训不写 profile。
- `tests/ui/workbenchModeRules.test.tsx`（6 用例）— 专家无 6 格上限/标签/禁建议禁撤回/不写进度档案；标准重玩练习例外可挂载未解锁工具、预算=建议预算、best 规则；沙盒/短训/今日挑战临时预算与练习展示；快速模式与标准等待/Token/满意度/结果一致；动画已看/概念卡已看刷新智力、应用篇不计、重置回 0 与默认档案；真实关卡能力标签在标题/关卡选择/工作台/结果呈现。

### 修改（接线与最小必要 UI 修补）
- `src/App.tsx` — 档案/存档 v3 载入保存、`intelligence/contextCapacity/REASONING_SPEED` 派生、模式判定（campaign/practice、`tokenLimit=wallet/budget`、`toolAccess`、`modeKind`）、`resultSettlement` 状态与 `settledRunIdRef` 幂等守卫、`handleResult` 立即结算（首次合格原子写 progress+profile+run:null；失败仅计算展示不写 profile、保留失败 pending；练习/专家/短训/沙盒/每日展示 practice 不写 profile）、`handleResultDecision` 保留既有进度/习惯/沙盒决策语义、`retryCurrent` 为所有模式提供重试（重新进入 prep）、`seenVersion` 智力刷新（`onAnimationSeen`/返回动画屏/`resetSave`/概念卡）、Title/LevelSelect `profileSummary`、专家模式标签 `专家 · 无建议 / 禁撤回`、`resetSave` 清 profile/动画已看/结算状态。
- `src/ui/screens/GameScreen.tsx` — 改为容器：`prep → playing` 两阶段（非 `initialState` 先准备、不建 `GameState`/不写 run/不扣 Token）；`onToggleMount` 用 `toggleMountTool`、`onStartMission` 用 `validateMountLoadout` + `createGame(level,{mountedTools,tokenLimit,contextCapacity:dynamicCapacity,expert})`；`initialState` 直接 playing；`PlayingGame` 持 `useGame`、真实等待状态机（`isDelayedAction`/`canApply`/`responseBaseSecondsForAction`/`waitSecondsForAction`、`setTimeout`、卸载清理与序号失效、等待中不改状态、拒绝即时记录不等待）、`onStateChange` effect 先于 `onResult` effect、`onResult` 只通知一次、结果/重试/下一关/退出/应急/放弃/习惯/动画回调；App 未传 `resultSettlement`（独立渲染/单测）时按纯函数派生展示用结算（不持久化）。
- `src/ui/hooks/useGame.ts` — `UseGameOptions` 增加 `mountedTools`/`tokenLimit`/`contextCapacity` 并在初始建局与 `reset` 透传 `CreateGameOptions`。
- `src/ui/workbench/Workbench.tsx`（最小呈现修补）— 输入区 `input-panel` 补回 `aria-labelledby={`input-tab-${tab}`}`（保留旧 A11y 页签关联行为）；顶栏恢复 `user-link-indicator`（保留开场“游戏屏与标题只留顶部状态指示、无 USER CAM”的既有行为）。
- `src/ui/workbench/ToolsPanel.tsx`（最小呈现修补）— 准备阶段容量已满（`remainingCapacity<=0`）时，未挂载且可挂载的工具勾选框禁用并显示“上下文已满：先卸载其他工具”（已挂载工具仍可卸载）；满足规格 §5.6“超出时不允许再挂载并给出明确原因”。
- `tests/helpers/appHarness.tsx` — `seedSave` 支持 `profile`；新增 `clearedBest`/`mountToolsForPrep`/`startMissionWithTools`/`startCurrentPrep`；`enterLevelFromMap` 适配准备阶段（关闭概念卡→默认挂全可挂工具→开始任务）；`performAction` 聚焦改为“点槽卡选中 + 执行聚焦”、延迟动作在 fake timers 下精确推进等待；`expectLevelBrief` 自动展开简报；`l5SaveWithPrereq` 预置 L1–L4 已通关以解锁 L5 工具并保持 L5 未通关（campaign）。
- `tests/setup.ts` — 为 `@testing-library/react` 的 `asyncWrapper` 提供最小 `jest.advanceTimersByTime` shim，使 `userEvent` 能在 vitest fake timers 下工作（不改变真实计时逻辑）。
- `tests/ui/helpers.tsx` — `renderGame` 适配容器新 props/默认 practice 工具访问/自动挂载并开始任务（可 `autoStart:false`/`mountTools` 控制）、导出 `mountToolsForPrep`/`startMissionWithTools`/`advanceResponse`/`advanceTimersByTime`。
- 旧测试迁移（保留全部既有行为覆盖，未删除测试文件/测试数量）：
  - `tests/ui/GameScreen.test.tsx`、`hud.test.tsx`、`appFlows.test.tsx`、`saveRoundTrip.test.tsx`、`habit.test.tsx`、`intro.test.tsx`、`memory.test.tsx` 适配新布局/准备流程/属性区/真实等待/立即结算。
  - `tests/ui/chatFlow.test.tsx`、`composer.test.tsx`、`badges.test.tsx`、`curveball.test.tsx`、`undo.test.tsx`、`noNetwork.test.tsx`、`detailMode.test.tsx`、`keyboard.test.tsx` 改为 fake timers（`userEvent.setup({delay:null})`）并在等待到点后断言；`gameAnimationOverlay.test.tsx` 适配重置后 prep 不写档（概念已看后写入 v3 存档）与今日挑战准备阶段。

## 2. 关键数据流与实现口径

### 2.1 模式与 Token（App）
- `isStaticMainline = playMode.kind==='standard' && !sandboxLevel`；`campaignPending = isStaticMainline && !isLevelCleared(progress, activeLevelId)`。
- `toolAccess = campaignPending ? 'campaign' : 'practice'`；`tokenLimit = campaignPending ? profile.tokenWallet : level.resources.tokenBudget`。
- `modeKind`：expert/drill/daily/sandbox/campaign/practice；专家标签 `专家 · 无建议 / 禁撤回`，不再压 6 格（`createGame` 仍由引擎 `expert` 仅禁撤回）。
- 智力 = `intelligence(progress)`（7 集已看 + 6 概念卡已看，应用篇不计）；`seenVersion` 在 `onAnimationSeen`/概念卡/返回动画屏/重置后触发重算；上下文容量 = `contextCapacity(progress)`（10+通关数，上限 16）；速度固定 `REASONING_SPEED=1.0`。

### 2.2 立即结算（App `handleResult`）
- 同一 `runId` 已在 `settledRunIdRef` 中 → 直接忽略（幂等，不覆盖面板/不写档）。
- 专家/短训：不写进度/档案，仅 `buildSettlementView({kind:'practice'})` 展示。
- campaign（标准未通关主线）：
  - `settleCampaignClear(...)`：`settled` → 单次 `persist({...current, savedAt: now, progress: outcome.progress, profile: outcome.profile, run: null})`，记 `settledRunIdRef=state.runId`，清 `pendingResultRef`，`setResultSettlement(buildSettlementView({kind:'campaign-settled', outcome, level, nextLevelLabel, tokensSpent: state.resources.tokensSpent}))`。
  - `not_qualified` → 不写 profile/progress；保留 `pendingResultRef`（决策时写 habitHistory/不写 best/清 run）；展示 `campaign-failed`（`未合格 · 本关不结算`，leftover/recharge/nextWallet/growth=null→UI 显示“—”）。
  - `already_cleared` 防御路径 → 展示 practice，保留既有 pending 决策。
- 非 campaign（标准重玩已通关/沙盒/每日）：展示 practice（`练习模式 · 不结算 Token`），保留既有 pending 决策/进度规则；任何路径都不写 profile。
- `handleStateChange`：仅标准模式且非 sandbox 写 run；已结算 runId 的后续状态写回被守卫跳过；`onStateChange` effect 先于 `onResult` effect，首次合格时先写 run 再被结算原子覆盖为 `run:null`。
- `retryCurrent`：standard→`startLevel(activeLevelId)`（首次通关后 progress 已合格 → 自动 practice，`tokenLimit=tokenBudget`；失败重试 progress 未合格 → 仍 campaign，`tokenLimit=profile.tokenWallet`）；sandbox→`startSandbox`；daily→`startDaily`；expert→`startExpert(activeLevelId)`；drill→`startDrill(scenario)`；全部经 `gameKey+1` 重挂载回到 prep。

### 2.3 准备/挂载（GameScreen 容器）
- 非 `initialState` 初始 `phase='prep'`、`mountedTools=[]`；不挂载 `PlayingGame`（不调用 `useGame`/`createGame`，不写 run/不扣 Token）。
- `onToggleMount` → `toggleMountTool`；`onStartMission` → `validateMountLoadout` 必须 ok，`dynamicCapacity=validation.dynamicCapacity`，进入 playing；`PlayingGame` 以 `{mountedTools, tokenLimit, contextCapacity: dynamicCapacity, expert}` 建局；`initialState`（继续上次）直接 playing 并使用存档 `state.mountedTools/tokenLimit/context.capacity`。
- `adapter.deriveFileCards` 严格按契约 §5.3：file/deliverable（written/read+locate_slot/evicted/未读 read_file/未挂载禁用原因/准备阶段禁用原因/未写）、knowledge（slotId 索引按资料槽位；source 知识源 indexed/viewed 由 vector 状态派生，无读取动作，note 提示 `build_index → vector_search → view_chunk`）、resource（focused/unread/evicted + focus_slot）；返回对象只有元数据/状态/动作，不含 body/preview/factIds；读回显定位通过最近成功 read_file toolLog 的 resultTitle+createdStep 在 context.slots 中匹配 `source==='tool'`。

### 2.4 真实等待状态机（GameScreen `PlayingGame`）
- `onAction(action)`：`waitingRef`/ended/`userTurnPending` → false；focus/memory/submit 即时 `game.act` 返回 ok；延迟动作先 `canApply`：
  - 非 null（schema/未知/未挂载/Token 不足等）→ 立即 `game.act(action)` 记录拒绝事件/toast（不等待、不计 response stats、不扣费）返回 false；
  - null → `baseSeconds=responseBaseSecondsForAction(action)`、`totalSeconds=waitSecondsForAction(action, speed)`、构造 `WaitingView`（speak=说话、think=思考、tool=`调用工具 · {TOOL_LABELS}`），`setTimeout(totalSeconds*1000)` 到点后 `gameRef.current.act(action)`；等待期间 `GameState` 不变。
- 卸载/退出/重试/重新挂载：cleanup `clearTimeout` + `seqRef++`，不应用、不扣费、不计步。`reduceMotion`/`quickMode` 只影响呈现（ResponsePending 静态条），不缩短 `totalSeconds`；焦点恢复由 Workbench 既有 waiting 边沿逻辑完成。
- `onResult`：`resultSent` ref 保证每个结果对象只通知一次 `props.onResult(result, state)`。

### 2.5 adapter 接口补充（仅新增可选字段，未改 t2/t3/t4 语义）
- `buildPlayerAttributes` 输入额外接受可选 `toolAccess`/`tokenLimit`，便于容器在 prep 与 App 判定保持一致（playing 仍以 `state.resources.tokenLimit` 为准，避免结算后 App 重渲染把当前局上限改掉）。
- `buildSettlementView` 的 `campaign-settled` 输入额外接受可选 `tokensSpent`（`outcome.satisfaction` 不含已用 Token；App 传入 `state.resources.tokensSpent`，缺省 0）。其余字段严格按契约 §7.5。
- `GameScreen` 独立渲染（`resultSettlement === undefined`）时用纯函数 `computeSatisfactionFromState` + `settleCampaignClear` 派生**仅展示**的结算视图（不持久化）；App 路径始终显式传 `resultSettlement`（初始 `null` 表示尚未计算）。
- 未改 `src/features/player-profile/**`、`src/storage/**`、`src/engine/**`、`src/levels/**` 任何文件。

## 3. 验证证据（实际运行）

在仓库根 `D:\LLM模拟器`（PowerShell）执行：

| 阶段 | 命令 | 结果 |
|---|---|---|
| 基线（接手时） | `npx vitest run -c vitest.config.ts --reporter=dot` | 退出码 1；`Test Files 19 failed | 92 passed (111)`，`Tests 112 failed | 956 passed (1068)`（旧测试按旧 GameScreen props/旧准备流程/同步动作断言失败）。 |
| 定向新测试 | `npx vitest run -c vitest.config.ts tests/ui/workbenchAdapter.test.ts tests/ui/workbenchIntegration.test.tsx tests/ui/workbenchSettlement.test.tsx tests/ui/workbenchModeRules.test.tsx --reporter=dot` | 退出码 0；4 文件 / 39 测试全部通过。 |
| 全量客户端 | `npm run test:client -- --reporter=dot` | 退出码 0；`Test Files 115 passed (115)`，`Tests 1107 passed (1107)`（旧 1068 条全部保留 + 新增 39 条）。 |
| 类型检查 | `npm run typecheck` | 退出码 0；client 与 server 均无错误。 |
| 服务端回归 | `npm run test:server -- --reporter=dot` | 退出码 0；`Test Files 18 passed (18)`，`Tests 180 passed (180)`。 |
| 空白检查 | `git diff --check -- src/App.tsx src/ui/screens/GameScreen.tsx src/ui/hooks/useGame.ts src/ui/workbench tests/helpers tests/setup.ts tests/ui` | 退出码 0，无输出。 |

关键验收覆盖（测试断言已锁定）：
- 准备/挂载：进入主线先 prep、`readSave().run===null`、`profile` 初始 `{500,null}`、初始槽无正文；挂载/卸载切换、容量满时其余工具禁用并显示“上下文已满：先卸载其他工具”、卸载后可挂、0 工具可开始；开始后 run 快照含 `mountedTools`、`context.capacity=容量-挂载数`、`tokenLimit=钱包`；未挂载但支持的工具引擎返回 `tool_unavailable` 且不扣费/不计步；初始槽 11>容量 10 的防御路径显示 `prep-capacity-warning` 并禁用开始。
- 文件区：未挂载 `read_file` 时 `file-read` 禁用原因、DOM 不含未聚焦正文（`决定二，回滚` 不出现）；L3 文件卡读取预填不发送、执行后 1.0s 等待、已读状态转 `locate_slot`；适配器覆盖 evicted/已写/知识源 indexed/viewed/资料 focused/evicted；所有卡片不含 body/preview/factIds。
- 真实等待：说话 0.6s、思考 0.9s、search_docs 0.8s、read_file 1.0s、run_tests 1.5s、code_subagent 3.0s；599/899/799/999/1499/2999ms 仍未应用且 `GameState`/存档 run 不变；到点才应用并写入响应统计；等待期间输入/动作/提交/撤回/槽位/工具执行锁定；完成焦点回 `composer-input`；reduced-motion/quickMode 进度静态但时长文案不变且不缩短；退出/卸载在等待中取消且不扣费/不计步/不写 transcript。
- 子 Agent：挂载后可调用，cost 120、计 1 步、3.0s、回显标题“子 Agent 诊断（候选）”入上下文与聊天、world 前后 JSON 完全一致、状态仍 playing/无 result 不自动通关；挂载工具固定卡在淘汰后仍全部存在，总占用按属性容量显示；可用 Token 500-220=280。
- 结算：首次合格立即保存（`best`/`unlocked`/`profile=leftover+recharge,lastSatisfaction`/`run:null`）；面板数字与用例独立按 run 快照重算的期望一致（满意度/5 分项/口径/已用/建议预算/节余/充值/下一关起始/钱包余额/成长/能力标签）；点击下一关/刷新不重复发放；首次合格后重试与重进进入练习（`tokenLimit=160`，钱包不变）；失败显示“未合格 · 本关不结算”与“—”、不写 profile/best/habitHistory、`run` 保留、重试仍 campaign `tokenLimit=700`；标准重玩/专家/沙盒/每日/短训均练习展示、不写 profile/lastSatisfaction。
- 智力/能力标签：清除动画已看后标题/工作台智力 0；仅应用篇旧键不计；看完第 1 集（关闭浮层回调 `onAnimationSeen`）智力 1；关闭概念卡智力 2 且存档写入 `seenConceptCards`；返回标题显示 2；重置后标记清除、智力 0、`Token 余额 500`、`上次满意度 —`；标题/关卡选择 6 关/工作台顶栏/结果弹层能力标签来自真实关卡数据。

## 4. 已知限制/说明（不阻塞）

1. 失败/练习结果默认打开“复盘”页签（沿用 t5 ResultOverlay 既有的 `!passed || hasViolations → debrief` 初始页签行为），结算区块位于“本局结果”页签；测试与 t5 `workbenchResult.test.tsx` 一致，切换页签即可看到满意度/“—”。如需失败时默认直接展示结算区块，可在 t9 评审后调整初始页签。
2. “超容禁用开始”在真实关卡数据下经 `toggleMountTool` 提前拒绝，正常交互不会进入 `overCapacity`；现已在准备阶段禁用满载后的未挂载工具并给出原因，同时保留防御性 `overCapacity` 警告/开始禁用（容器级自定义关卡测试覆盖）。
3. `tests/ui/*` 在真实计时用例（未使用 fake timers）会出现 t5 `Composer` 300ms 公告定时器触发的 React `act(...)` stderr 警告；不影响测试断言，属既有组件行为。
4. 真实浏览器布局/可视化与 1600×1000、1024×768 视口 QA 仍由 t7 执行。
5. 未修改受保护文件（`src/features/llm-animation/*`、`src/features/animation-series/*`、`standalone/`、`server/`、`shared/`、`tests/server/`、`package.json`/lock、`index.html`、`vite.config.ts`、既有 spec/plan），未新增依赖、未新增网络请求；工作树中既有的 animation-series 等未提交改动保持原样。
