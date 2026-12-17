# t2 任务报告：玩家档案、满意度/充值结算与存档 v3

- 任务：t2（profile-engineer，attempt 1 / `7d0e34a7-c283-4634-8c85-479680d0bbc2`）
- 依赖：t1 定稿契约；t3 Step 1 共享基座（`ToolId=code_subagent`、`TOOL_UNLOCK` 新语义、`TOOL_RESPONSE_SECONDS`、`GameState.schemaVersion=3`/`mountedTools`/`resources.tokenLimit`/`stats.response*`）已落地后完成全部实现与验证。
- 状态：完成（定向测试全绿；未 commit/push）。

## 1. 交付文件

新建：
- `src/features/player-profile/profile.ts` — `PlayerProfile`、常量、`defaultProfile`/`isLevelCleared`/`contextCapacity`/`intelligence`/`reasoningSpeed`/`unlockedTools`、`ToolLibraryEntry`/`toolLibrary`/`mountableTools`、`validateMountLoadout`/`toggleMountTool`。
- `src/features/player-profile/satisfaction.ts` — 满意度常量/权重、`computeSatisfaction`/`computeSatisfactionFromState`/`rechargeForSatisfaction`、`SatisfactionInput`/`SatisfactionBreakdown`（并 re-export `MAX_INTELLIGENCE`）。
- `src/features/player-profile/settlement.ts` — `SETTLEMENT_STATUS`、`CampaignGrowth`/`CampaignClearInput`/`CampaignClearOutcome`、`settleCampaignClear`。
- `tests/features/player-profile/profile.test.ts`（24 测试）
- `tests/features/player-profile/satisfaction.test.ts`（15 测试）
- `tests/features/player-profile/settlement.test.ts`（10 测试）

修改：
- `src/storage/keys.ts` — `SAVE_VERSION = 3`（未新增 key）。
- `src/storage/save.ts` — Save v3（`profile` 字段、`RunSnapshot` 新字段严格校验、`sanitizeProfile`、v1/v2→v3 链式迁移、v3 严格 run 校验；移除旧 `normalizeStats`/可选 v2 兼容）。
- `tests/storage/save.test.ts` — 按 v3 契约重写/扩展（35 测试）。
- `tests/storage/progress.test.ts` — **未改**：既有 10 测试在 t3 基座与 v3 存档下原样通过，无需夹具适配。

未改：App/engine/levels/UI/受保护文件/依赖/配置（见 §5）。

## 2. 实现摘要与已锁定口径

### 2.1 `profile.ts`
- 常量：`INITIAL_TOKEN_WALLET=500`、`BASE_CONTEXT_CAPACITY=10`、`MAX_CONTEXT_CAPACITY=16`、`REASONING_SPEED=1.0`、`MAX_INTELLIGENCE=13`；`defaultProfile() = { tokenWallet: 500, lastSatisfaction: null }`（每次新对象）。
- `isLevelCleared = (progress.best[levelId]?.stars ?? 0) >= 1`。
- `contextCapacity = min(16, 10 + clearedStoryLevelCount(progress))`（复用 `features/animation-series/progress` 的既有导出，未改其行为）。
- `intelligence` = `SERIES_EPISODES` 中 `hasSeenEpisode(id)` 的数量（7 集；应用篇 `multimodal` 不在其中）+ `LEVEL_ORDER.filter(id => progress.seenConceptCards.includes(id)).length`（6 张），结果 0..13；重复/未知概念卡与 `sandbox` 不计；只读 localStorage 标记、不写标记。
- `reasoningSpeed()` 返回固定 `REASONING_SPEED`。
- `unlockedTools` = `TOOL_ORDER.filter(id => cleared >= TOOL_UNLOCK[id])`（0 初始 `search_docs`/`ask_user`；1→`read_file`/`write_file`；2→`run_tests`/`patch_file`/`code_subagent`；3→`send_message`；4→`deploy_release`；5→`build_index`/`vector_search`/`view_chunk`）。
- `toolLibrary`：始终按 `TOOL_ORDER` 返回 12 项；`supported = level.tools 含该 id`；`unlocked = mode==='practice' ? true : cleared >= TOOL_UNLOCK[id]`；`mountable = supported && unlocked`；`lockedReason` 优先级：不支持→`本关不支持该工具`，未解锁→`通关第 ${TOOL_UNLOCK[id]} 关后解锁`，否则 `null`；`kind` 取 spec.kind（无 spec 时为 `'tool'`）；`tokens/label/hint` 支持时取 spec，不支持时回退 `TOOL_COST`/`TOOL_LABELS`/`''`；`responseSeconds = TOOL_RESPONSE_SECONDS[id]`；`schemaText = supported ? JSON.stringify(toolJsonSchema(spec), null, 2) : ''`（与旧 `ToolJsonEditor` 展示格式一致）。
- `validateMountLoadout`：挂载项先按首次出现去重；`mountedCount` 为去重后数量；`dynamicCapacity = max(0, 容量 - mountedCount)`；`remainingCapacity = 容量 - initialSlotCount - mountedCount`（可为负）；`overCapacity = initialSlotCount + mountedCount > 容量`；`invalidTools` 为去重后不在 `mountableTools` 的项；`reason` 优先 `tool_not_mountable`，其次 `over_capacity`，否则 `null`；`ok = reason===null`；`initialSlotCount` 缺省 `level.initialSlots.length`。
- `toggleMountTool`：已挂载→移除（去重后）`ok:true`；未挂载→要求 `mountable` 且 `initialSlotCount + 当前挂载数 + 1 <= 容量`，违规返回**原 loadout** + `ok:false` + `reason`；不修改入参数组。

### 2.2 `satisfaction.ts`
- 常量：`RECHARGE_BASE=300`、`RECHARGE_PER_SATISFACTION=2.0`、`LATENCY_REFERENCE_SECONDS=3.0`、`SATISFACTION_WEIGHTS={passed:40,steps:20,latency:15,intelligence:15,quality:10}`、`MAX_INTELLIGENCE=13`（单一来源在 `profile.ts`，此处 re-export）。
- 公式严格按 spec §6.4/契约 §3.2：`stepsEff=clamp01((maxSteps-steps)/max(1,maxSteps-parSteps))`、`latencyEff=clamp01(1-avg/3)`、`intelligenceEff=clamp01(intelligence/13)`、`qualityEff=clamp01((trust+(100-risk))/200 - 0.15*hallucinationCount - 0.05*unverifiedStatements - 0.25*fatalIndicator)`、`satisfaction=Math.round(clamp(点数之和,0,100))`；五个分项点数保留未四舍五入值。
- `computeSatisfactionFromState`：`passed=result.passed`、`steps=state.step`、`maxSteps/parSteps=state.level.resources.*`、`avg = responseActions>0 ? (responseBaseSeconds/speed)/responseActions : 0`（speed 缺省 `REASONING_SPEED`，非正/缺省按 1.0）、`intelligence` 先 clamp 0..13（非有限按 0）、`unverifiedStatements = statements.reduce((n,s)=>n+Math.min(3,new Set(s.unverifiedText).size),0)`（**每条去重、每条封顶 3 再累计**）、`fatalIndicator = result.fatal ? 1 : 0`、`hallucinationCount = result.hallucinationCount`、trust/risk 取 `state.resources`。确定性：不读时钟/随机数（测试用切换系统时间验证）。
- `rechargeForSatisfaction(s) = Math.round(300 + 2.0 * s)`。

### 2.3 `settlement.ts`
- `SETTLEMENT_STATUS` 精确文案：`campaignSettled='已结算 · 用户已充值'`、`campaignFailed='未合格 · 本关不结算'`、`practice='练习模式 · 不结算 Token'`。
- `settleCampaignClear`：
  1. 任意路径先计算 `satisfaction`（失败/不合格/已通关也计算，供面板展示构成）。
  2. `qualified = result.passed && result.stars >= 1`；不满足 → `reason='not_qualified'`，`progress/profile` 原引用返回，`leftover/recharge/nextWallet/growth=null`。
  3. `isLevelCleared(progress, levelId)` → `reason='already_cleared'`，同样不改 `progress/profile`、不双发（幂等；即使更高分再来也返回 `already_cleared`）。
  4. 首次合格 → `leftover = max(0, profile.tokenWallet - state.resources.tokensSpent)`；`recharge = rechargeForSatisfaction(satisfaction.satisfaction)`；`nextWallet = leftover + recharge`；`profileAfter = { tokenWallet: nextWallet, lastSatisfaction: satisfaction.satisfaction }`；`progressAfter = recordResult(progress, levelId, result, now, state)`（复用现有 best/解锁/habitHistory 规则，habitHistory 用结算时 `progress.habit` 评估一次）；`growth = { contextCapacityBefore, contextCapacityAfter, newTools: 结算后解锁工具 − 结算前解锁工具, nextLevelId: LEVELS[levelId]?.unlock ?? null }`。
- 不写 profile 的路径（主线失败/0 星/重玩/沙盒/每日/专家/短训/练习）由 App(t6) 只调用 `computeSatisfactionFromState` 展示；本模块不提供练习结算入口、不改任何全局状态。

### 2.4 存档 v3（`save.ts` / `keys.ts`）
- `SAVE_VERSION=3`；`SaveFile = { version: 3, savedAt, progress, run, prefs, profile }`；`emptySave(now)` 带 `profile: defaultProfile()`（`{500,null}`）；未新增 storage key；`SAVE_KEY/SAVE_REJECTED_KEY/SAVE_V1_BACKUP_KEY/SAVE_MAX_BYTES` 保留。
- `sanitizeProfile`（导出）：非 record → `{500,null}`；`tokenWallet` 非有限/负数/非数字 → 该字段回退 500；`lastSatisfaction` 为 null/undefined → null，否则须为有限数且 0..100，否则 null；合法字段保留、多余字段丢弃（字段级回退）。
- `migrateSave(raw, now)`：
  - 非对象/其他版本/坏 JSON → `null`（`loadSave` 写 `SAVE_REJECTED_KEY`、不覆盖原键；v1 仍先写 `SAVE_V1_BACKUP_KEY`）。
  - `version===1` → 内部 `v1→v2`（保留/清洗 prefs、进度重置为 `{...emptyProgress(), migratedFromV1:true}`、丢弃 run）→ `v2→v3` 链式，返回 `version:3`、`profile` 默认、`run:null`、savedAt 保留或 now。
  - `version===2` → `progress=sanitizeProgress`（保留 unlocked/best/sandbox/seenIntro/seenConceptCards/habit/habitHistory/migratedFromV1）、`prefs=sanitizePrefs`、`profile=defaultProfile()`、**`run:null`（旧 GameState 契约不兼容，直接丢弃、不校验旧 run）**、不追溯旧关卡充值。
  - `version===3` → progress/prefs/profile 清洗；`run` 为 null/缺省合法；非 null 时须为 record、`levelId` 为静态关、`levelVersion` 有限数字、`isRunStateShape(state)` 通过、`state.levelId === run.levelId`，否则 `migrateSave` 返回 `null`（坏档策略）。
- `isRunStateShape` / `isStateFields` 严格 v3：
  - `schemaVersion === 3`；`mountedTools` 必填且为**去重合法 `ToolId[]`**（`TOOL_IDS` 已含 `code_subagent`）；`resources.tokenLimit` 必填、有限且 `>= 0`；`stats` 必填全部既有字段（含 `focusCount`）+ `responseBaseSeconds`/`responseActions`（有限且 `>= 0`，**缺失/非法即坏 run，不做静默 0 兼容**）；`vector`、`rescueUsed` 必填；其余既有字段不变。
  - `undo.snapshot` 走同一 `isStateFields`：同样必须携带 `mountedTools`/`tokenLimit`/response 统计等新字段。
  - 旧 v2 的 `focusCount`/`vector` 缺省兼容逻辑已移除（v3 只要缺字段即非法；v2 存档的 run 在迁移时已整体丢弃，不影响开局）。
- `serializeRun` 原样携带全部新字段；`reviveRun` 校验后返回状态（保留 `mountedTools` 数组副本语义由新对象展开保证；`vector` 用既有 `normalizeVectorState` 归一化；版本不匹配返回 `null`，progress 保留）。

## 3. 验证证据（实际运行）

| 阶段 | 命令 | 结果 |
|---|---|---|
| TDD 红（实现前） | `npx vitest run -c vitest.config.ts tests/features/player-profile tests/storage/save.test.ts tests/storage/progress.test.ts --reporter=dot` | 退出码 1；`4 failed | 1 passed (5)`，`24 failed | 19 passed (43)`；失败原因与目标一致：新模块 `player-profile/*` 不存在、旧 save.ts 仍为 v2/无 profile/v2→v3 未实现。 |
| TDD 绿（实现后） | 同上 | 退出码 0；`5 passed (5)`，`94 passed (94)`：profile 24、satisfaction 15、settlement 10、save 35、progress 10（未改仍通过）。 |
| 回归（存档/动画进度邻接） | `npx vitest run -c vitest.config.ts tests/storage tests/features/animationSeriesProgress.test.ts tests/features/animationSeriesData.test.ts` | 退出码 0；`5 passed (5)`，`63 passed (63)`。 |
| 类型检查 | `npm run typecheck:client` | 退出码 1；共 19 条错误，**全部位于 t5 正在进行的 `tests/ui/**`**（`ResultOverlay.test.tsx`、`toolJsonEditor.test.tsx`、`workbench*.test.tsx`、`workbenchHelpers.tsx`）；t2 文件（`src/features/player-profile/**`、`src/storage/save.ts`、`src/storage/keys.ts`、`tests/features/player-profile/**`、`tests/storage/save.test.ts`）以及 App/engine/levels 均 0 错误。 |
| 空白/差异检查 | `git diff --check -- src/storage/keys.ts src/storage/save.ts tests/storage/save.test.ts` | 退出码 0，无输出。 |

覆盖要点（测试断言已锁定）：
- profile：常量/默认档案；容量 0..6 关与 0 星边界；智力 7 集 + 6 卡、应用篇不计、重复/未知/`sandbox` 不计、只读不写；解锁 0..6 关完整表与 `TOOL_UNLOCK`/`TOOL_ORDER` 一致性；`toolLibrary` 12 项顺序/字段/`code_subagent`（`kind:'subagent'`、120 token、3.0s、schemaText）、主线支持∩解锁 vs 练习例外、`lockedReason`；`validateMountLoadout` 容量边界/非法项/去重/动态容量/超容；`toggleMountTool` 挂/卸/拒绝/练习例外/边界/移除不受容量限制/不修改入参。
- satisfaction：常量与权重；分项/效率/四舍五入/范围 0..100 clamp；`clamp01` 各边界；质量惩罚与上下限；确定性与不读时钟；`FromState` 的全字段映射、`unverifiedStatements` 每条去重封顶 3（3+1+0+1+3=8）、`fatalIndicator` 取 `result.fatal`、`hallucinationCount` 取 `result.hallucinationCount`、无延迟动作 avg=0、`reasoningSpeed` 缺省/显式、智力 clamp、两次调用一致。
- settlement：三种状态文案；首次合格数值（满意度 78、节余 380、充值 456、下一关起始 836、best/解锁/成长）；入参不可变与确定；`already_cleared` 幂等原引用返回且不双发/不覆盖 best；钱包小于花费时 `leftover=0`；失败/0 星/`passed=false` 都 `not_qualified` 且仍计算满意度（含 fatal/hallucination/unverified 口径）；习惯历史只评估一次且重复调用不追加；L5 结算（容量 14→15、解锁 L6 与三件检索工具）；L6 结算（容量封顶 16、无新工具、`nextLevelId=null`）；显式 `reasoningSpeed`。
- save：`emptySave` v3 + profile 初始；v3 profile/prefs/进度往返；run 新字段（`schemaVersion 3`、`mountedTools`、`tokenLimit`、`context.capacity`、`responseBaseSeconds/Actions`、undo 快照）往返；`focusCount`/撤回快照统计往返；`toolLog.factIds`、`statement.grounding`、vector、runId 往返与旧可选字段缺省兼容；`code_subagent` 的 toolLog/事件合法；严格校验拒绝缺失/非法的 `mountedTools`/`tokenLimit`/response 统计/`focusCount`/`vector`/`rescueUsed`/undo 快照新字段/旧 `schemaVersion`/levelId 不一致/非法 run 结构；坏 run 经 `loadSave` 写 rejected 不覆盖原键；levelVersion 不匹配 → revive null 且 progress 保留；v2→v3 保留全部 progress/prefs/概念卡/习惯/`migratedFromV1`、profile 默认、run 丢弃（坏旧 run 也不阻断）；v1→v3 备份/重置/`migratedFromV1`/profile 默认；v3 profile 与 progress 清洗；256KB/坏 JSON/未知版本/非对象；localStorage 读写抛错安全。

## 4. 跨流待集成项（不阻塞 t2；交 t6/审查确认）

1. **t6 App 接线（核心）**：`App.tsx` 仍为旧 `pendingResult`/`handleResultDecision` 流程，尚未调用 `settleCampaignClear` 做“结果产生即原子保存 `{progress, profile, run:null}`”；失败/练习仍只展示满意度、不写 profile；需要接入 `SETTLEMENT_STATUS` 与 `computeSatisfactionFromState`/`rechargeForSatisfaction`（只用于展示或结算）、`settledRunId` 守卫与重试转练习。`resetSave` 已使用 `emptySave` + `clearAllAnimationSeen`，因此 profile 默认值重置已自动生效（但仍需 t6 确认/测试）。
2. **t6 UI adapter**：`buildSettlementView`/`buildToolLibraryView`/`buildPrepView`/`buildPlayerAttributes` 使用本次导出的 `toolLibrary`（`unlocked` 练习恒 true、`lockedReason` 文案）、`validateMountLoadout`（`dynamicCapacity`、`remainingCapacity` 可为负、`overCapacity`）、`settleCampaignClear`（`growth.nextLevelId`）、`SETTLEMENT_STATUS`、`SatisfactionBreakdown`。
3. **t4 关卡数据**：当前真实 L3/L5/sb-code 尚未加入 `code_subagent`（t4 范围）；t2 的 `toolLibrary`/子 Agent 条目测试使用合成关卡夹具，不依赖 t4 落地；t4 完成后真实关卡的解锁/挂载/子 Agent 条目由 t4/t6 测试覆盖。
4. **t5 进行中的 UI 类型错误**：`npm run typecheck:client` 的 19 条错误均来自 `tests/ui/**`（`workbench*.test.tsx`、`workbenchHelpers.tsx`、`toolJsonEditor.test.tsx`、`ResultOverlay.test.tsx`），属 t5/t6 范围；t2 文件与 App/engine/levels 无类型错误。
5. **t6 旧测试迁移**：原 `tests/storage/save.test.ts` 中依赖 v2 版本/旧 run 兼容/旧 `migrateV1toV2` 导出的断言已按 v3 契约重写；`migrateV1toV2` 不再是导出 API（v1→v3 链式由 `migrateSave` 内部完成）。`tests/helpers/appHarness.tsx` 的 `seedSave` 尚未支持 `profile` patch（t6 添加）。其他旧 UI 测试（`saveRoundTrip` 等）如断言 v2 版本需由 t6 迁移。
6. **未修改且无需修改**：未触碰 `src/App.tsx`（`SaveFile` 字面量仅通过 `emptySave` 构造、其余均为 spread，加入 `profile` 不破坏类型检查）；未触碰 `tests/storage/progress.test.ts`（原测试通过）。

## 5. 范围与纪律声明

- 仅新建/修改契约 §1 中 t2 归属文件：`src/features/player-profile/**`（3 个新建）、`src/storage/keys.ts`、`src/storage/save.ts`、`tests/features/player-profile/**`（3 个新建）、`tests/storage/save.test.ts`、本报告。
- 未修改 App/engine/levels/UI/受保护文件（`src/features/llm-animation/*`、`src/features/animation-series/*`、`standalone/`、`server/`、`shared/`、`tests/server/`、`package.json`/lock、`index.html`、`vite.config.ts`、既有 spec/plan 文本），未新增依赖，未 commit/push；保留了工作树中既有未提交的 animation-series 等改动。
- 未引入新 storage key、未新增远程请求、未改变用户已确认规则（立即幂等结算、满意度口径、固定速度 1.0、共享钱包、首次合格才结算）。
