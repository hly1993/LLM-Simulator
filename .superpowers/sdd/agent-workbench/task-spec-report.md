# t1 任务报告：定稿工作台重构实现计划与跨模块接口契约

- 任务：t1（architect）
- 日期：2026-12-16
- 状态：completed（仅文档，不改产品代码，不 commit/push）

## 1. 交付物

1. `docs/superpowers/plans/2026-12-16-agent-workbench-redesign.md`
   - Goal/Architecture/Tech Stack/Spec/Contracts/Global Constraints/Review Focus、并行边界与集成顺序、t2–t9 逐任务 Files/Interfaces/Steps（TDD 测试先行）/验证命令/预期结果、风险与应对。
2. `.superpowers/sdd/agent-workbench/contracts.md`
   - 用户已确认选择 + builder-check 3 项定稿；t2–t9 文件归属矩阵；引擎类型/常量/行为契约；`src/features/player-profile/**` 纯函数签名（profile/satisfaction/settlement）；存档 v3 迁移/校验契约；关卡能力/`workspaceFiles`/子 Agent 数据规则；`WorkbenchViewModel`/`WorkbenchActions`/`ResultSettlementView`/`ToolJsonEditor`/`ResultOverlay` 呈现契约；App/GameScreen 准备/挂载/等待/结算/恢复数据流与幂等设计；testid/文案清单；每任务验证命令；AC-WB-01..13 映射。
3. 本报告 `.superpowers/sdd/agent-workbench/task-spec-report.md`。

## 2. 阅读来源

- `docs/superpowers/specs/2026-12-16-agent-workbench-redesign-design.md`（已含 Captain 转交 builder-check 后更新的 §4/§6.2/§6.4/§6.5/§6.6/§9.1/AC-WB-08..10）。
- Captain 消息（2026-12-16）：builder-check 3 项用户确认定稿（立即幂等持久化、满意度质量口径、所有结束状态展示）。
- 现有仓库关键文件：`src/engine/{types,constants,engine,slots,actions/*,scoring,evaluate,view,toolSchema,modes,undo,rescue,levelValidation,curveball,effect,coach,sandbox}.ts`；`src/storage/{save,progress,keys,gameAnimationSeen}.ts`；`src/features/animation-series/progress.ts`、`episodes/index.ts`；`src/levels/{index,toolSpecs,level1..6,sandbox-templates,concepts}.ts`；`src/App.tsx`；`src/ui/screens/{GameScreen,LevelSelectScreen,TitleScreen}.tsx`；`src/ui/components/{ResultOverlay,ToolJsonEditor,Composer,ChatPanel,SlotGrid,SlotCard,EffectWindow,ActionDeck,MemoryEditor,MemoryPanel,VectorCandidates,BriefPanel,ResourceBar,UndoButton}.tsx`；`src/ui/hooks/{useGame,useKeyboard,useSuggestions}.ts`；`src/ui/claimsPreview.ts`；`src/styles/{main imports,layout,components,base}.css`；`tests/{setup,helpers/appHarness,helpers/fixtures}.ts(x)` 与 engine/storage/levels/ui 代表测试；`package.json`、`vitest*.config.ts`、`tsconfig.json`、既有 plan 格式（`2026-12-16-game-animation-auto-overlay.md`）。
- 现存工作树已有未提交改动（动画系列等）：未回滚、未修改。

## 3. builder-check 吸收结果

1. **立即幂等持久化**（spec §6.2/§6.6/§9.1/AC-WB-08/10）：
   - 契约定义 `settleCampaignClear` 纯函数（资格=`passed && stars>=1` 且 `best[levelId]?.stars<1`；返回 `settled/reason/profile/progress/satisfaction/leftover/recharge/nextWallet/growth`）与 `SETTLEMENT_STATUS`。
   - App `handleResult` 在结果产生时立即单次原子 `persist({progress, profile, run:null})`；`resultSent` + `settledRunIdRef` + progress best 守卫防重复；结果面板读取 `outcome`（已保存值）；首次通关后 `retry` 重新进入同一关时 `progress` 已合格 → 自动按练习模式（`tokenLimit=level.resources.tokenBudget`、不改钱包）；失败/不合格不写 profile、保留现有失败 `pendingResult`/rescue 流程；标准重玩/沙盒/每日/专家/短训保持现有进度规则且不写 profile。
   - 计划 t6 明确要求测试：结果产生即保存、刷新不丢、重复触发/点击/保存不双发、首次通关后重试练习、失败重试钱包不变、`next/exit` 使用已存值、只保存一次；t8 独立复核。
2. **满意度质量口径**：`computeSatisfactionFromState` 规定 `unverifiedStatements = Σ min(3, |unique(statement.unverifiedText)|)`（与 `scoring.ts` 一致）、`fatalIndicator = result.fatal ? 1 : 0`、`hallucinationCount = result.hallucinationCount`；契约/计划测试项与 UI 构成明细要求标注/锁定；公式/权重/四舍五入/0–100/充值 `round(300+2.0*satisfaction)` 与 spec §6.4 完全一致。
3. **所有结束状态展示**：`breakdown` 对所有结束状态计算；`campaign-failed` 固定文案 `未合格 · 本关不结算`、`recharge/nextWallet/leftover/growth=null` 且 UI 显示 `—`；`practice`（含标准重玩/沙盒/每日/专家/短训，无论成败）固定文案 `练习模式 · 不结算 Token`、不写 profile/不充值；`campaign-settled` 固定文案 `已结算 · 用户已充值` 且显示已保存的满意度/充值/下一关起始/成长。常量集中在 `SETTLEMENT_STATUS`，UI/testid/QA 共用。

## 4. 本计划在规格授权范围内做出的实现决定（未改变用户已确认规则）

1. **引擎默认值与严格性**：`createGame` 的 `mountedTools` 缺省=`level.tools` 全部、`tokenLimit` 缺省=`level.resources.tokenBudget`、`contextCapacity` 缺省=`level.capacity`，仅用于直接引擎/关卡夹具兼容；产品路径（App/GameScreen）**必须显式传入**所选 loadout（含 `[]`）、`tokenLimit`（wallet 或建议预算）与 `contextCapacity = 玩家容量 - 挂载数`。未挂载调用在引擎/`canApply` 层以 `tool_unavailable` 拒绝（有专门测试）。
2. **GameState `schemaVersion` 升到 3**：因 `mountedTools`/`resources.tokenLimit`/`stats.response*` 改变状态契约，旧 v2 SaveFile 的 run 在 v2→v3 迁移时丢弃；v3 run 严格校验新字段。`SaveFile.version=3`。
3. **拒绝码语义**：`tool_unavailable`=本关支持但未挂载；`tool_locked`=已知工具但本关不支持/未解锁；`unknown_tool`=未知工具。`REJECTION_TEXT` 同步更新。
4. **响应时间单一来源**：新建 `src/engine/responseTime.ts`（动作/工具表与 `responseBaseSecondsForAction`/`isDelayedAction`/`waitSecondsForAction`），引擎 `applyAction` 统计与 UI 等待/满意度共用；`applyAction` 在成功且延迟动作（含运行时工具失败）时累加 `stats.responseBaseSeconds/responseActions`，拒绝/schema/聚焦/记忆不计；undo/rescue 沿现有快照回滚。
5. **子 Agent 引擎防护**：`ToolSpec.kind='subagent'`；`handleTool` 对 subagent 忽略 effects/置信度增益（不写 world、不改 trust/risk/confidence），仍计步/扣 120 token/计 1 次 3.0s/回显上下文；`levelValidation` 禁止 subagent 规则声明 effects/violation/fatal；不自动通关/不绕过 read/patch/run_tests。
6. **工具解锁映射**：`TOOL_UNLOCK` 语义改为“通关第 N 关后解锁”的已通关数阈值（0=初始：search_docs/ask_user；1：read_file/write_file；2：run_tests/patch_file/code_subagent；3：send_message；4：deploy_release；5：build_index/vector_search/view_chunk），`unlockedTools` 在 profile 派生，`mountableTools` 主线=支持∩解锁、练习=本关支持；`ToolSpec.unlockLevel` 保留但按新阈值语义，`levelValidation` 改为 `unlockLevel > level.index` 报错。
7. **`workspaceFiles`**：显式 `WorkspaceFileSpec[]`（L1–L6 清单已写入 contracts §5.3，仅元数据无 body/preview/factIds）+ `src/levels/workspace.ts` 推导兜底（沙盒/短训）；文件卡状态派生规则（unread/read/evicted/written/indexed/viewed/focused/unavailable）由 t6 `deriveFileCards` 实现并测试，文件卡类型不含正文/preview。
8. **UI 分层**：t5 提供 `src/ui/workbench/**` 纯呈现（`WorkbenchViewModel` + `WorkbenchActions`，本地仅 UI 状态与既有预览/建议/键盘/弹层逻辑）+ `ResultOverlay` 可选 `settlement`、`ToolJsonEditor` 改为挂载工具列表、LevelSelect/Title 能力标签与可选档案摘要、样式追加到既有 CSS；`GameScreen` 先薄壳再由 t6 改为容器（prep/`GameSession` 拆分，真实等待 `setTimeout` 状态机在容器层，用假时钟测试）；t6 新增 `adapter.ts` 做领域→VM 映射；`App` 负责模式判定、立即结算持久化、结果结算视图与 `onRetry` 全模式重挂载。
9. **专家模式**：不再压到 6 格；模式标签改为 `专家 · 无建议 / 禁撤回`；`expert` 仅决定 `undo.used` 初始值。
10. **文件归属**：`src/engine/levelValidation.ts` 与 `tests/engine/levelValidation.test.ts` 由 t3 先做解锁阈值适配、t4 再补新校验；`src/ui/workbench/adapter.ts`、`GameScreen.tsx` 接线与旧 UI 测试由 t6 负责；成品 `GameScreen` 容器由 t6 完成。详见 contracts §1。

## 5. 验证与自查

- 已核对交付物存在：plan（`docs/superpowers/plans/2026-12-16-agent-workbench-redesign.md`）、契约（`.superpowers/sdd/agent-workbench/contracts.md`）、本报告。
- 本轮只写文档；未修改任何产品代码/测试/配置/受保护文件；未 commit/push。
- 未运行测试（文档任务；测试基线与命令已写入 plan/contracts，供 t2–t9 执行与 t6/t7/t8 复核）。
- 规格/契约一致性自查：builder-check 3 项已写入 contracts §0.2/§3.2/§3.3/§4/§7.4 与 plan t2/t6/t8；用户已确认的 7 项选择在 contracts §0.1 原样保留，无自行更改；参数常量（初始 500、充值 300+2.0×满意度、上下文 10+通关上限 16、code_subagent 120/3.0s、速度 1.0x、满意度权重 40/20/15/15/10、响应秒数表）与 spec 一致；未新增依赖；受保护文件列入 Global Constraints。

## 6. 给 Captain / 后续任务的重点提示

- **依赖耦合**：t2 的 `profile.ts`/`storage/save.ts` 与 t4/t5 依赖 t3 的共享引擎类型/常量（`ToolId code_subagent`、`TOOL_UNLOCK`、`TOOL_RESPONSE_SECONDS`、`resources.tokenLimit`、`stats.response*`、`mountedTools`、`CreateGameOptions`）。计划要求 t3 **Step 1**（`types.ts`/`constants.ts`/`responseTime.ts`）最先落地作为基座；t2/t4/t5 可先写独立部分，待基座落地后跑定向测试；t4 按任务表依赖 t3 完成后再启动。
- **t5/t6 衔接**：t5 的 `GameScreen.tsx` 只做薄呈现壳；t6 改为容器并新增 `adapter.ts`。旧 `hud.test`/`GameScreen.test`/`keyboard.test`/`appFlows` 等由 t6 迁移（t5 只负责新 workbench 测试与 ToolJsonEditor/ResultOverlay 组件测试；避免 t5 顺手改旧 App 流程）。
- **测试等待**：t6 对含延迟动作的 UI 测试使用 `vi.useFakeTimers` + `advanceTimersByTime`（userEvent 配 `advanceTimers` 或 fireEvent）；即时动作测试可保持真实计时；不得在测试/产品加跳过等待后门。`tests/setup.ts` 默认把 7 集动画标为已看，智力测试需显式清除/设置标记。
- **旧数值/文案**：专家旧测试断言“6 格/6 格标签”、旧工具解锁矩阵、旧 HUD 遥测测试需要按新契约重写；属预期迁移，不是回归。
- **无阻塞/无待用户决策项**：未发现需要改变用户已确认规则的情况；如实现中发现须变更，按规则只回报 Captain。
