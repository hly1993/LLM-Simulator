# Agent 工作台重构 · 独立审查报告（t8）

- 任务：t8（reviewer，attempt 1 / `7a9f9b55-9db0-4dd6-93f3-3110f9429df4`）
- 审查对象：`docs/superpowers/specs/2026-12-16-agent-workbench-redesign-design.md`（AC-WB-01..13）、`docs/superpowers/plans/2026-12-16-agent-workbench-redesign.md`、`.superpowers/sdd/agent-workbench/contracts.md`、t2–t7 实现/测试/QA/文档
- 审查方式：未参与实现；逐条读规格/契约/关键源码/关键测试/QA 证据与截图，独立复跑定向与全量测试、双 project typecheck、server 测试、构建与 diff 检查、文件范围/受保护文件/产出一致性核对
- 结论：**verdict = pass**（blocker 0 / major 0；4 项 minor：3 项文档/QA 报告笔误或计数不一致 + 1 项本机环境项，均非产品代码缺陷，不阻断验收）
- 纪律：本任务只写本文件；未改产品/测试/QA/文档；未 commit/push

---

## 1. 独立复跑证据（本人在 `D:\LLM模拟器` 实际执行）

| # | 命令 | 退出码 | 结果（本人观察） | 时间 |
|---|---|---:|---|---|
| 1 | `npm run test:client -- --reporter=dot` | 0 | `Test Files 115 passed (115)`；`Tests 1107 passed (1107)` | 2026-12-16 21:48 |
| 2 | `npm run typecheck` | 0 | `typecheck:client` + `typecheck:server` 均 0 错误 | 21:48 |
| 3 | `npm run test:server -- --reporter=dot` | 0 | `Test Files 18 passed (18)`；`Tests 180 passed (180)` | 21:48 |
| 4 | `npx vitest run -c vitest.config.ts tests/features/player-profile tests/ui/workbenchSettlement.test.tsx tests/ui/workbenchIntegration.test.tsx tests/ui/workbenchWait.test.tsx tests/ui/workbenchModeRules.test.tsx tests/engine/mount.test.ts tests/levels/codeSubagent.test.ts tests/storage/save.test.ts --reporter=dot` | 0 | `Test Files 10 passed (10)`；`Tests 175 passed (175)`（关键定向：档案/满意度/结算、首次合格立即结算、准备/挂载/等待、模式边界、子 Agent、存档 v3） | 21:53 |
| 5 | `git diff --check` | 0 | 无输出 | 21:50 |
| 6 | `npm run build`（默认 TEMP） | **1**（环境） | `tsc --noEmit` 通过、`✓ 162 modules transformed` 后在 `vite:esbuild-transpile` 报 `remove C:\Users\Administrator\AppData\Local\Temp\esbuild-...: Access is denied`（与 t7 记录一致，本人复现） | 21:51 |
| 7 | `$env:TEMP=<工作区临时目录>; $env:TMP=<同>; npm run build` | 0 | `162 modules transformed`；`dist/index.html 0.68 kB`、`dist/assets/index-BmSBuJHm.css 104.29 kB`、`dist/assets/index-Di6Z9vLw.js 697.64 kB`，`✓ built in 1.20s`；产物路径/字节数与 `qa/dist-manifest.txt` 一致 | 21:56 |
| 8 | 纯 esbuild 大输入最小复现（不涉及产品代码）：`node -e` 对 `renderer.ts+scenario.ts` 文本执行 `esbuild.transform` | — | 报 `remove C:\Users\Administrator\AppData\Local\Temp\esbuild-...: Access is denied`（独立佐证为 esbuild 清理自身临时文件的本机环境问题） | 21:51 |

补充核对（读文件/命令）：

- 工作树 `git status --porcelain`（107 行）与 `qa/pre-qa-git-status.txt` **逐行一致**；无 tracked 测试文件被删除（`git diff --diff-filter=D` 0 项）；测试中无 `.skip/.only/.todo`；新增/修改均在契约 §1 归属范围内。
- 受保护文件：`package.json`/lock、`index.html`、`vite.config.ts`、`server/`、`shared/`、`tests/server/`、`src/features/llm-animation/*`、`src/features/animation-series/*`、`standalone/llm-process-animation.html` 相对 HEAD 无改动；`standalone/llm-process-animation.html` mtime 09:59（早于本任务 16:55 启动），`standalone/README.md` 由 t7 于 21:44 更新（契约允许）；`src/main.tsx`/`tokens.css` 的唯一改动（`llm-animation.css` 引入 / `--c-image-token`）来自 10:28 的前序动画任务。唯一在前序未提交动画文件中被修改的是 `tests/ui/gameAnimationOverlay.test.tsx`（t6 于 21:02 为准备阶段/重置流程适配，属 `tests/ui/**` 且已在 t6 报告披露）。
- 未新增依赖、未新增 storage key（`SAVE_KEY`/`SAVE_REJECTED_KEY`/`SAVE_V1_BACKUP_KEY`/`SAVE_MAX_BYTES` 不变；`SAVE_VERSION=3`）。

---

## 2. AC-WB-01..13 逐条核对

> 证据缩写：`profile`=`src/features/player-profile/profile.ts`，`satisfaction`=`satisfaction.ts`，`settlement`=`settlement.ts`，`adapter`=`src/ui/workbench/adapter.ts`，`Workbench`=`src/ui/workbench/Workbench.tsx`，`GameScreen`=`src/ui/screens/GameScreen.tsx`，`App`=`src/App.tsx`。

### AC-WB-01 布局（1600×1000 / 1024×768、唯一 main、5 动作在输入区、键盘）— PASS

- 实现：`Workbench.tsx` 根 `div.game-layout.workbench`（`data-testid="workbench"`、`data-phase`、`data-reduce-motion`）；左 `<aside aria-label="文件与上下文" data-testid="workbench-left">`、中 `<main data-testid="workbench-center">`（游戏屏唯一 `<main>`）、右 `<aside aria-label="工具" data-testid="tools-panel">`、底部 `<footer aria-label="属性" data-testid="footer">`（`AttributeBar`）；5 个动作（ActionDeck）位于 `wb-input-dock`，提交在顶栏（`submit-button` + `submit-hint`/`confirm-submit` 二次确认）。全仓库无正 `tabIndex`；关键控件为原生 button/checkbox。
- 样式：`src/styles/layout.css` 新增 `.game-layout.workbench` 三栏 `minmax(220px,20%) minmax(0,1fr) minmax(220px,22%)` + 底部全宽 + 侧栏 `overflow-y:auto/min-height:0`；1024–1279 仍三栏；<1024 仅 viewport-warning；未使用 `color-mix(`/`:has(`/`@container`/`oklch(`/`light-dark(`；`--c-image-token` 为前序动画任务改动。
- 测试/QA：`tests/ui/workbenchLayout.test.tsx`（14 例：唯一 main/两侧 aside/属性区/5 动作/提交不在 5 动作/无正 tabindex/键盘 1–5、Alt+1/2、Alt+D、s/Enter、u、?、t/Esc/等待禁用）、`tests/ui/workbenchWait.test.tsx`（8 例）、`tests/ui/keyboard.test.tsx` 迁移；QA 场景 A09/A43 与截图 `06-playing-1600x1000.png`、`11-practice-1024x768.png`、`25-l5-prep-1024x768.png`；几何测量无横向溢出。本人目视 `06`/`11`/`24` 截图确认三栏+底部属性区+5 动作+聊天主面成立。

### AC-WB-02 文件区（状态/索引、不免费看正文、禁读原因、L6 RAG）— PASS

- 实现：`adapter.deriveFileCards`（L148-403）只输出元数据/状态/动作（无 `body`/`preview`/`factIds`），按契约 §5.3 派生 `unread/read/written/evicted/indexed/viewed/focused/unavailable`；`read` 通过最近成功 `read_file` toolLog 的 `resultTitle+step` 匹配 `context.slots`，找不到即 `已读 · 内容已不在上下文`；未挂载给出 `需要先挂载 read_file`、准备阶段 `准备阶段不可读取`；L6 知识源仅索引、无读取按钮、note 指向 `build_index → vector_search → view_chunk`。`FilePanel.tsx` 只渲染 title/path/status/note/按钮，不渲染任何正文。
- 测试/QA：`tests/ui/workbenchFiles.test.tsx`（6 例）、`workbenchAdapter.test.ts`（15 例含 evicted/已写/知识源/无 body/preview/factIds）、`workbenchInput.test.tsx` 文件卡交互、`workbenchIntegration.test.tsx`（未挂载禁读 + DOM 无正文）；QA 场景 A08/A21/A22、D10–D17、E03–E04、G03–G07 与截图 `18-l3-evictions`、`19-l2-0tools`、`22/23-l6`。

### AC-WB-03 挂载（准备、占格、容量、固定、未挂载不可调用、重试可重挂、恢复一致）— PASS

- 实现：`profile.validateMountLoadout/toggleMountTool`（L151-207）校验 `initialSlotCount+mountedCount ≤ contextCapacity` 与可挂载性；`GameScreen` `phase: prep→playing`（L514-559）：prep 不创建 `GameState`/不写 run/不扣 Token，`onStartMission` 用 `validateMountLoadout` + `createGame(level,{mountedTools,tokenLimit,contextCapacity:dynamicCapacity,expert})`；`initialState` 直接 playing 并沿用快照；`toggleMountTool` 在容量满/不可挂载时拒绝并保留原 loadout；`ToolsPanel` 容量满禁用未挂载工具并提示 `上下文已满：先卸载其他工具`，保留防御性 `prep-capacity-warning`/禁用开始。引擎 `handleTool` 在 `level.tools` 找不到 → `tool_locked`；找到但未挂载 → `tool_unavailable`（`tool.ts` L40-61），均不计步/不扣费/不计 response stats。
- 测试/QA：`tests/features/player-profile/profile.test.ts`（24 例）、`tests/engine/mount.test.ts`（34 例）、`workbenchIntegration.test.tsx`（准备/0 工具/容量满/超容防御/未挂载拒绝/RunSnapshot 恢复）、`workbenchPrep.test.tsx`（8 例）；QA 场景 A03–A11、D01–D08、H、截图 `04/05`、`15`、`24`；RunSnapshot 往返含 `mountedTools/context.capacity/tokenLimit`（`tests/storage/save.test.ts`）。

### AC-WB-04 上下文/智力/速度（10+通关数上限 16、1.0x、智力 0–13、被挤出不可找回）— PASS

- 实现：`profile.contextCapacity` = `min(16, 10 + clearedStoryLevelCount)`；`intelligence` = 7 集 `SERIES_EPISODES` 已看 + `LEVEL_ORDER` 与 `seenConceptCards` 交集，应用篇不计，只读不写；`REASONING_SPEED = 1.0`；`unlockedTools` 用新阈值语义。`App.tsx` 以 `seenVersion` 在 `onAnimationSeen`/概念卡/返回动画屏/重置后重算；`Workbench` `AttributeBar` 显示 `上下文 x/y`、`推理速度 1.0x`、`智力 n/13`。挤出内容不进入文件卡/属性区。
- 测试/QA：`profile.test.ts`、`workbenchModeRules.test.tsx`（动画/概念卡/应用篇/重置→智力刷新）、`workbenchAdapter.test.ts`、`workbenchSettlement.test.tsx`（`contextCapacity 10→11`）；QA 场景 A/F：新档 0 → 关闭动画 1 → 概念卡 2 → 第 2 集 3 → L2 概念卡 4，应用篇旧键不计，重置回 0，智力 2/13/4/13/13 均实测；`seenConceptCards`/`profile` 重置正确。

### AC-WB-05 工具解锁（映射、支持集合、主线交集 vs 练习例外、子 Agent、锁定提示）— PASS

- 实现：`constants.ts` `TOOL_UNLOCK` = {search_docs:0, ask_user:0, read_file:1, write_file:1, run_tests:2, patch_file:2, code_subagent:2, send_message:3, deploy_release:4, build_index:5, vector_search:5, view_chunk:5}；`TOOL_ORDER` 12 项含 `code_subagent`；`TOOL_COST.code_subagent=120`、`TOOL_LABELS.code_subagent='代码子 Agent'`、`CONFIDENCE.code_subagent=0`；`profile.toolLibrary` campaign=支持∩已解锁、practice=支持即可挂载，已解锁但本关不支持/未解锁原因分别给出 `本关不支持该工具` / `通关第 N 关后解锁`。关卡数据实测支持集合：L1=2、L2=4、L3=7、L4=5、L5=9、L6=3；L4 无 run_tests/patch_file/code_subagent；sb-code 含 code_subagent，sb-qa/sb-doc 不含（本人用 tsx 打印 `createSandboxLevel(0..2)` 工具表核对）。
- 测试/QA：`tests/levels/allLevels.test.ts`（新支持集合/解锁矩阵/能力标签/workspaceFiles/sandbox）、`profile.test.ts`、`workbenchPrep.test.tsx`、`workbenchModeRules.test.tsx`（重玩练习例外可挂未解锁工具）、`tests/engine/responseTime.test.ts`、QA 场景 A09b/D01/E05/H。

### AC-WB-06 代码子 Agent（仅挂载可调、120T/3.0s/1 步、候选进上下文/聊天、不改世界/不自动通关、无网络/随机）— PASS

- 实现：`types.ToolSpec.kind?:'subagent'`；L3/L5/sb-code 的 `code_subagent` 均 `kind:'subagent'`、参数 `request` 文本、最后一条无 `when` 兜底、规则无 `effects`/`violation`/`fatal`、无 `factIds`/`revealGoalIds`；`handleTool` 对 `isSubagent` 忽略成功/错误规则的 `effects`、`violation`、写世界分支（read_file/patch_file/deploy_release/write_file/send_message）与 confidence（`tool.ts` L104-124、L149-271）；`applyAction` 对延迟动作累加 `responseBaseSeconds/responseActions`（`engine.ts` L169-176）；`levelValidation` 新增 subagent effects/violation/fatal 校验（L154-170）；`TOOL_RESPONSE_SECONDS.code_subagent=3.0`；不写世界、不结束、无 RNG/网络。
- 测试/QA：`tests/engine/mount.test.ts`（含"即使规则声明 effects/violation/fatal 也不写世界/不改判定/不结束"、"运行时错误规则同样不写世界"、"不绕过流程"）、`tests/levels/codeSubagent.test.ts`（11 例：数据结构/未挂载拒绝/120T/1 步/3.0s/回显/不改世界/确定性/关卡规则/L3 仍需真实流程通关/注入只当数据/sb-code 动态文案）、`workbenchIntegration.test.tsx`（挂载后调用：world JSON 前后一致、status playing、result null、回显/日志/Token 220）；QA 场景 D09：模拟 3008ms、120 token、1 步、world 不变、不自动通关，`prep` 可挂载 7 项、子 Agent 标记。

### AC-WB-07 响应等待（真实等待=base/speed、即时动作不等待、锁定/进度/状态、拒绝不等待、卸载清理、reduced/quick 不缩短、假时钟）— PASS

- 实现：`responseTime.ts` 单一来源（`ACTION_RESPONSE_SECONDS`/`TOOL_RESPONSE_SECONDS`/`responseBaseSecondsForAction`/`isDelayedAction`/`waitSecondsForAction`，speed 非法按 1）；`GameScreen.PlayingGame`（L291-353）`onAction`: waiting/ended/userTurnPending 拒绝 → 即时动作直接 `act` → 延迟动作先 `canApply`，拒绝即调 `act` 记录但不等待、返回 false；通过则 `setTimeout(totalSeconds*1000)`，到点 `gameRef.current.act(action)`；`seqRef` + cleanup 取消；等待期 `GameState` 不变。`Workbench` 以 `interactive = playing && waiting===null && !ended && !userTurnPending` 锁定动作页签/编辑器/提交/撤回/槽卡/文件卡/工具调用/候选答案/键盘；`ResponsePending` 为 `role="status" aria-live="polite"` + 进度条（`animationDuration=totalSeconds`）；`reduceMotion||quickMode` 输出 `--static` 且无内联时长；CSS 有 `[data-reduce-motion='true']` 与 `prefers-reduced-motion` 静态化；完成焦点回当前编辑器首控件。
- 测试/QA：`tests/engine/responseTime.test.ts`（10 例）、`mount.test.ts` 响应统计（成功含运行时失败累加、schema/拒绝/已结束/即时不计、undo/rescue 回滚、曲线球不计）、`workbenchWait.test.tsx`（8 例）、`workbenchIntegration.test.tsx`（假时钟 599/899/799/999/1499/2999ms 边界、`GameState`/存档 run 不变、锁定、焦点恢复、reduced/quick 静态且不缩短、退出/卸载取消不扣费不计步）；QA 实测墙钟：search_docs 804/809ms、说话 624ms、思考 905ms、code_subagent 3008ms、read_file 1017ms（reduced）/1015ms、build_index 1007ms、vector_search 814ms、view_chunk 513ms、快速模式说话 604ms、schema/Token 拒绝无等待。

### AC-WB-08 Token 主线（初始 500、可用额不为负、结果产生即幂等持久化、下一关=节余+充值、面板已存值、刷新不丢、通关后重试练习、失败/重试/退出不改钱包、练习临时预算、重复不刷）— PASS

- 实现：`profile.INITIAL_TOKEN_WALLET=500`；`resources.tokenLimit`（主线=进入时 wallet；练习=建议预算）；`shared.checkCommon` 用 `tokensSpent+cost > tokenLimit` → `insufficient_tokens`；`settleCampaignClear`（`settlement.ts` L63-131）`qualified = passed && stars>=1`、`isLevelCleared` 时 `already_cleared`、否则 `leftover=max(0,wallet-spent)`、`recharge=round(300+2*sat)`、`nextWallet=leftover+recharge`、`recordResult(progress,...)` 写 best/解锁/habitHistory、`growth`；`App.handleResult`（L318-460）：同 `runId` 已结算直接忽略；campaign 首次合格 → 单次 `persist({progress, profile, run:null})` + `settledRunIdRef=state.runId` + `pendingResultRef=null` + 面板取 outcome 值；`not_qualified` → 不写 profile/best、保留失败 pending、展示 `campaign-failed`；`already_cleared` 防御 → 练习展示；非 campaign（标准重玩/沙盒/每日）→ practice 展示，不写 profile，保留既有 best/habit 决策规则；专家/短训提前返回只展示 practice、不写进度/档案；`handleStateChange` 跳过已结算 runId 的 run 写回；`retryCurrent` 全模式重进 prep；`resetSave` 清存档+动画已看键+profile 默认。
- 测试/QA：`settlement.test.ts`（10 例，含幂等/0 下限/不合格/容量/无下一关）、`tests/ui/workbenchSettlement.test.tsx`（6 例：结果即原子保存且与用 run 快照独立重算值对账、面板已存值、刷新/点击下一关不双发、首次通关后重试/重进 → `tokenLimit=160` 建议预算且钱包不变、失败 `未合格 · 本关不结算`/钱包 700 不变/重试仍 campaign `tokenLimit=700`、标准重玩练习预算 160 且 best 按既有规则更新、沙盒/每日/专家/短训不写 profile）、`workbenchModeRules.test.tsx`（专家/重玩/每日/沙盒/短训/快速模式）；QA 场景 A（`profile={840,76}`、`best 82/2星`、`run:null`、重试 160/钱包 840 不变、L2 起始 840）、B（失败 700 不变/不写 best/重试仍 700）、C（练习模式全套 `—`/钱包 900 不变）、J（v2 迁移不重写）；未发现刷取路径（已通关重玩/失败/专家/短训/沙盒/每日均不写 profile）。

### AC-WB-09 满意度/充值（所有结束状态计算展示、公式与口径、范围、确定性、仅首次合格写入、失败/练习固定文案与“—”）— PASS

- 实现：`satisfaction.ts` 严格实现 §6.4：`stepsEff=clamp01((maxSteps-steps)/max(1,maxSteps-parSteps))`、`latencyEff=clamp01(1-avg/3.0)`、`intelligenceEff=clamp01(intel/13)`、`qualityEff=clamp01((trust+(100-risk))/200 - 0.15*hallucinationCount - 0.05*unverifiedStatements - 0.25*fatalIndicator)`、`satisfaction=round(clamp(40*passed+20*stepsEff+15*latencyEff+15*intelligenceEff+10*qualityEff,0,100))`、`recharge=round(300+2.0*sat)`；`computeSatisfactionFromState`：`avg=(responseBaseSeconds/speed)/responseActions`（actions=0 记 0）、`unverifiedStatements = Σ min(3, new Set(statement.unverifiedText).size)`、`fatalIndicator = result.fatal ? 1 : 0`、`hallucinationCount=result.hallucinationCount`、智力先 clamp 0..13；不读时钟/随机。`settlement.SETTLEMENT_STATUS` 三个固定文案；`adapter.buildSettlementView` 标签严格来自该常量，失败/练习 `leftover/recharge/nextWallet/growth=null`；`ResultOverlay.tsx`（约 L210-305）在「本局结果」页签呈现状态/满意度/5 分项/口径输入/已用/建议预算/节余/充值/下一关起始/Token 余额/成长/能力标签，`null` 显示 `—`。
- 测试/QA：`satisfaction.test.ts`（15 例，含权重常量、逐项公式、clamp、确定性、`fatalIndicator`/`hallucinationCount` 取值、未核验去重封顶 3、速度缺省/显式、智力 clamp）、`settlement.test.ts`（固定文案/首次合格/幂等/不合格/习惯/容量）、`tests/ui/workbenchResult.test.tsx`（6 例）、`tests/ui/ResultOverlay.test.tsx`（旧渲染兼容 + 结算区块）；QA 实测首次合格 76/100（40.0+16.0+11.1+2.3+6.6=76.0，充值 452、节余 388、下一关 840），失败 42/100 且 `—`/钱包不变，练习全部 `练习模式 · 不结算 Token`；本人独立按截图/证据复核公式数值一致。

### AC-WB-10 存档 v3（新档/重置、v2→v3/v1 链式、坏档安全、旧 run 策略、恢复、立即保存/重复不双发/刷新不丢/失败练习不写）— PASS

- 实现：`keys.SAVE_VERSION=3`；`SaveFile.profile`；`emptySave` 初始 `{500,null}`；`sanitizeProfile`（L796-810）：非 record→默认，wallet 非有限/负→500，lastSatisfaction 仅 null 或 0..100 有限数；`migrateSave`（L841-873）：v1→`migrateV1toV2Record`(version 2)→`migrateV2toV3` 链式（v1 仍由 `loadSave` 写 `SAVE_V1_BACKUP_KEY`），v2→v3 保留 `progress`（best/unlocked/sandbox/seenIntro/seenConceptCards/habit/habitHistory/migratedFromV1）/`prefs`、`profile=defaultProfile()`、`run:null`（旧 run 丢弃），v3 严格校验 run（`isRunStateShape`：`schemaVersion===3`、`mountedTools` 去重合法、`tokenLimit` 有限≥0、`stats.responseBaseSeconds/responseActions` 有限≥0、`focusCount` 必填；`rescueUsed`/`vector` 必填；`state.levelId===run.levelId`；非法→`null` 由 `loadSave` 备份 rejected）；`reviveRun` 版本不匹配返回 null 保留 progress；`TOOL_IDS` 含 `code_subagent`；`normalizeStats` 静默补 0 已移除（v3 缺失即非法）。
- 测试/QA：`tests/storage/save.test.ts`（v3 往返/profile 边界/run 新字段/`isRunStateShape` 拒绝项/undo 快照/code_subagent/v3 run 非法→loadSave null+rejected/v2→v3 保留与丢弃/v1 链式/未知版本/坏 JSON/清洗/写入抛错）、`tests/ui/saveRoundTrip.test.tsx` 迁移；QA 场景 J：真实 v2 存档加载后保留 L1 通关/解锁/概念卡、`profile` 初始、旧 run 丢弃（继续上次禁用）、不自动写回、偏好变更后写回 v3；`workbenchSettlement.test.tsx` 覆盖"结果产生即保存/刷新不丢/重复点击下一关不双发/重试练习/失败不写/练习不写"。

### AC-WB-11 能力关卡（6 关能力标签、判定/目标内容不回归、L3/L5 子 Agent、结果/关卡选择显示）— PASS

- 实现：L1–L6 `capability` 与契约表逐字一致（`allLevels.test.ts` 逐字段锁定）；`workspaceFiles` L1–L6 按契约清单；`defineTool` 透传 `kind`；沙盒模板（`sb-qa`/`sb-doc`/`sb-code`）带能力标签，仅 sb-code 加 `code_subagent`；原事实/目标/曲线球/文案未改（`git diff` 仅新增能力/文件清单/子 Agent 工具块与相关类型/校验）。
- 测试/QA：`allLevels.test.ts`（能力标签/workspaceFiles 精确快照/无 body-preview-factIds/L6 四知识源/沙盒模板/覆盖 read/write/knowledge 来源/validateLevel 6 关+10 seed）、`workbenchModeRules.test.tsx`（标题/关卡选择/工作台/结果能力标签来自真实数据）、`workbenchFiles.test.tsx`（LevelSelect/Title 能力标签）；QA 场景 A03/A37/F 与截图 01/12/20。

### AC-WB-12 既有功能回归（动画/应用篇/自动浮层/概念卡/编辑上传/撤回/应急/曲线球/LLM assist/模式/习惯/徽章/复盘；受保护文件未改、无新依赖）— PASS

- 全量 115 文件/1107 测试（旧测试文件 0 删除、无 skip/only）；`tests/ui/gameAnimationOverlay.test.tsx`、`llmAnimation*.test`、`conceptEpisodePlayer.test`、`gameAnimationSeries*`、`rescue`/`undo`/`curveball`/`habit`/`badges`/`detailMode`/`noNetwork` 等均在套件内通过；`tests/engine` 纯函数检查（引擎目录无 `Date`/`Math.random`）保持；受保护文件核对见 §1；无新依赖（`package.json` 未改）。
- QA 场景 F：系列主页 7 集（新档 1 解锁/6 锁定）、应用篇旧键、编辑器空提问校验+恢复、本地 PNG 上传 data URL 预览、生成并播放、重开保留、返回标题旧键不计智力、重置清 8 键并刷新保持；场景 B 撤回退一半 token/步数不退/每局一次/响应统计回滚；A34 复盘/习惯；GLOBAL 0 console error/0 exception/0 外部请求。

### AC-WB-13 文档/QA/审查（全量 client/server、双 typecheck、build、diff-check；Edge 真实浏览器 QA 覆盖；独立审查；final-report）— PASS（附环境说明）

- client/server/typecheck/diff-check 本人独立通过（§1 表 1–4、5）；build 在 TEMP 重定向后通过（表 7），默认 TEMP 失败为本机 esbuild 临时文件清理权限环境项（表 6/8，详见 §3 F-01）。
- 真实浏览器 QA：`qa/qa-results.json` 138 项全部 `pass:true`（按 `area` 字段统计：A 50 / B 13 / C 14 / D 19 / E 8 / F 9 / G 8 / H 6 / I 3 / J 8，合计 138；其中 J 的 8 项已含 `J.scenario` 与 5 项 `GLOBAL.*`，后者 `area` 字段为 `J`），25 张截图；`meta.events`: consoleErrors 0、exceptions 0、nonFaviconLogErrors 0、externalRequests 0、apiRequests 1（仅场景 I 本地拦截 `/api/health`，intercepted 1、unfulfilled 0）、favicon 404 ×13（既有噪声）。本人检查了 `qa-results.json` 的汇总/关键证据与 `06-playing-1600x1000.png`、`08-result-settlement-1600x1000.png`、`11-practice-1024x768.png`、`24-l5-prep-capacity-full-1600x1000.png` 四张截图，内容与报告/实现一致（760 分项数值、840/452/388、L5 容量满禁用与原因、1024 三栏无溢出）。
- 文档：`README.md` 新增工作台章节（布局/准备挂载/属性/子 Agent/真实等待/Token·满意度/存档 v3，并更新玩法/工具矩阵/专家/作用域/快速/键盘/响应式/已知限制），`standalone/README.md` 更新摘要；与实现核对基本一致（见 §3 F-02/F-03/F-04 的文档小偏差）。`final-report.md` 属 t9 范围，尚未生成（t9 依赖本审查，正常）。

---

## 3. Findings（review findings）

### 汇总

- blocker：0
- major：0
- minor：4

### F-01（minor，环境项 / 非产品缺陷，需发布/t9 复核）默认 TEMP 下 `npm run build` 退出 1，且失败前会清空 `dist/`

- 证据：本人独立运行 `npm run build`（默认 `TEMP=C:\Users\Administrator\AppData\Local\Temp`）退出 1：`tsc --noEmit` 通过、`✓ 162 modules transformed` 后 `[vite:esbuild-transpile] remove ...\Temp\esbuild-...: Access is denied`；同一命令将 `TEMP`/`TMP` 重定向到工作区目录后退出 0 并产出 `dist/index.html`（681 B）、`dist/assets/index-BmSBuJHm.css`（104285 B）、`dist/assets/index-Di6Z9vLw.js`（697635 B），与 `qa/dist-manifest.txt` 一致；纯 esbuild 大输入 `transform`（不涉及产品代码）独立复现同一 `Access is denied`。另观察到：默认 TEMP 的失败构建发生在 `emptyOutDir` 之后，会把 `dist/index.html`/`dist/assets/*` 清掉只剩 public 资源（`dist/intro/first-person.mp4`）——本人复现后已用 TEMP 重定向重新构建恢复原产物（与 manifest 一致）。
- 影响：AC-WB-13 的 build 门禁在**本机默认 TEMP**下不绿；不是 TS/Vite 配置/产品代码缺陷（`qa/gate-build.log`、`gate-build-temp-redirect.log` 与本人复现一致）。
- requiredFix（不涉及产品代码）：t9/发布流程在默认构建前显式将 `TEMP`/`TMP` 指向可写目录（或修复本机 Temp 目录/esbuild 清理权限）后再跑 `npm run build`，并在最终报告中保留默认环境失败 + 重定向成功的对照与 dist 产物清单；不要因此修改 `vite.config.ts`/依赖；避免把默认 TEMP 失败构建作为最后一次构建（否则 `dist/` 会被清空）。

### F-02（minor，QA 报告笔误）`qa-report.md` §4.2 的步数与实际证据不一致

- 证据：`qa-report.md` §4.2 写"`步数 5 / 8（par 3）`"；但同节的步数分项 16.0/20 只在 `steps=4` 时成立（`(8-4)/max(1,8-3)=0.8→16.0`），`qa-results.json` A32 的 `actualParts.inputs` 与截图 `08-result-settlement-1600x1000.png` 均为"`步数 4 / 8（par 3）`"，结算落盘 `best.steps=4`。
- 影响：仅 QA 叙述笔误，不影响产品/测试/结论。
- requiredFix：t9 将 `qa-report.md` §4.2 的"步数 5 / 8"更正为"步数 4 / 8"（或删去该重复描述），与 A32 证据/截图保持一致。

### F-03（minor，README 文档精度）README 工具矩阵对沙盒 `search_docs` 的描述略宽

- 证据：`README.md`「工具解锁与每关支持矩阵」行 "`search_docs` / `ask_user` | 0（初始） | L1–L5 + 沙盒问答/文档/代码模板"。实际 `createSandboxLevel(0/1/2)` 工具表（本人 tsx 核对）：sb-qa=`search_docs,ask_user`；sb-doc=`read_file,write_file,search_docs,ask_user`；sb-code=`run_tests,read_file,patch_file,code_subagent,ask_user`（sb-code **不含** `search_docs`，但含 `ask_user`）。
- 影响：仅文档精度；关卡数据/挂载/测试均正确（`code_subagent`/`run_tests`/`patch_file` 行描述正确）。
- requiredFix：t9 调整 README 该行措辞，例如拆开说明 `search_docs`（L1–L5 + sb-qa/sb-doc）与 `ask_user`（L1–L5 + 全部沙盒模板）。

### F-04（minor，QA 报告计数不一致）`qa-report.md` §4 场景表把 GLOBAL 5 项与 J(8) 重复计数

- 证据：`qa-report.md` §4 表格列出 J 场景 8 项 + GLOBAL 5 项，各场景行相加为 50+13+14+19+8+9+8+6+3+8+5=143，与同报告/`qa-results.json` 的 138 不一致；`qa-results.json` 按 `area` 字段统计为 A=50,B=13,C=14,D=19,E=8,F=9,G=8,H=6,I=3,J=8（合计 138），5 项 `GLOBAL.*` 的 `area` 为 `J`，已包含在 J=8（J01、J02、J.scenario + 5 项 GLOBAL）内。`meta.summary.total=138/passed=138` 正确。
- 影响：仅报告表格计数口径问题；QA 实际 138 项全部通过，产品/测试不受影响。
- requiredFix：t9 在 `qa-report.md` §4 将 GLOBAL 行标注为“含在 J 的 8 项内（area=J）”，或调整 J 行计数为 3（J01/J02/J.scenario）+ GLOBAL 5 并保持合计 138。

---

## 4. 非阻塞观察（不要求修复，供 t9/后续参考）

1. **失败/有违规结果默认打开「复盘」页签**：结算区块（`未合格 · 本关不结算`、`—`、满意度/构成）位于「本局结果」页签，需切换页签查看。规格/契约仅要求"结果面板展示"并要求区块位于「本局结果」页签，未规定默认页签；t6/t7 已如实记录，测试与 QA 均覆盖切换后展示。若产品希望失败时首屏即见结算，可在 t9 作为可选 UX 调整（非验收阻断）。
2. **等待期间「概念 / 推理动画 / 详细 / 帮助 / 退出」未锁定**：等待锁定覆盖了动作页签、编辑器、发送、提交、撤回、槽卡、文件卡、工具调用/候选答案（AC-WB-07 与 §8.8 要求项全部满足）；但顶栏的辅助浮层入口在等待中仍可点开（计时继续，到点在后台应用动作）。不绕过 Token/步数/schema/等待，也不产生重复提交；若希望"等待中完全只读"，可在后续把这些入口一并禁用。
3. **子 Agent 规则的 `result.revealGoalIds` 未在引擎/校验层忽略**：引擎已忽略子 Agent 的 `effects`/`violation`/`fatal` 并禁止写世界/自动通关；当前 L3/L5/sb-code 规则均无 `factIds`、`revealGoalIds`、`entersContext:false`（已核对），`levelValidation` 按契约 §5.4 只校验 effects/violation/fatal。未来若新增子 Agent 规则，建议避免 `revealGoalIds`（或后续在 levelValidation/引擎白名单化），不属于本轮验收缺陷。
4. **L5 首次到达时 7 初始槽 + 9 支持工具 > 容量 14**：玩家最多挂 7 件，需放弃 2 件（可放弃 search_docs/ask_user/code_subagent/patch_file/write_file 等）；必需工具 read_file/run_tests/deploy_release 可同时挂载，关卡仍可通关（QA 场景 H 实测容量满禁用与卸载后可挂）。这是属性容量/初始槽设计的自然结果（spec §5.2/§5.6 允许 0..N 件），不是缺陷。
5. **`qa-report.md` §1 已如实披露探索阶段探针曾触发一次 `/api/health` + `/api/suggest-reply`**：最终 QA 运行 `apiRequests=1`（仅本地拦截 health）、`unfulfilledApiRequests=0`、`externalRequests=0`，无未拦截 API/远程请求；属 QA 过程记录，不涉及产品代码。

---

## 5. 范围与纪律核对（t8）

- 本人只创建/写入本文件 `.superpowers/sdd/agent-workbench/review.md`；未修改任何产品/测试/QA/文档文件；未 commit/push。
- 复跑期间产生的临时日志（`review-run-*.log`、`node_modules/.cache/review-*`）已删除；`dist/` 已按 TEMP 重定向构建恢复为与 `qa/dist-manifest.txt` 一致的内容；`git status --porcelain` 与 `qa/pre-qa-git-status.txt` 逐行一致。
- 未发现受保护文件被本任务改动、未发现新依赖、未发现测试被删除或 skip/only、未发现"永真"断言替代既有行为覆盖（`tests/ui/toolJsonEditor.test.tsx`/`ResultOverlay.test.tsx` 的改写对应契约新 props，旧 props 兼容与既有行为断言保留；`tests/storage/save.test.ts` 按 v3 契约重写，旧 v1/v2 安全语义保留）。

## 6. 结论

按 AC-WB-01..13 与 contracts 核对：玩家档案/派生、工具挂载与上下文容量、Token 钱包与首次合格立即幂等结算（防刷取/失败重试/练习模式）、满意度公式与充值（质量口径/文案/`—`）、真实等待（假时钟 + 真实浏览器计时）、代码子 Agent（挂载可用、120T/3.0s/1 步、候选不自动通关）、存档 v3 迁移/恢复、文件区不绕过读取、聊天中心 UI 与 1600×1000/1024×768 布局/可访问性、既有动画/编辑上传/浮层/撤回/应急/曲线球/模式回归均满足规格；全量 client 115 文件/1107 测试、server 18 文件/180 测试、双 project typecheck、`git diff --check` 独立复跑通过，真实浏览器 QA 138/138 PASS。

**独立审查 verdict：PASS**。4 项 minor 为 QA 报告笔误/计数不一致（F-02、F-03、F-04 文档）与本机默认 TEMP 的 esbuild 环境项（F-01，非产品缺陷，TEMP 重定向构建成功且产物与 manifest 一致），均不阻断验收；请 t9 按 F-01 的发布注意事项重跑最终 build 并顺手修正 F-02/F-03/F-04 文档，再出 `final-report.md`。
