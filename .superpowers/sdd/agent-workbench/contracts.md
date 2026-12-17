# Agent 工作台重构 · 跨模块接口契约（t1 定稿）

- 日期：2026-12-16
- 状态：定稿（t2–t9 按本文件与 `docs/superpowers/plans/2026-12-16-agent-workbench-redesign.md` 执行）
- 规格来源：`docs/superpowers/specs/2026-12-16-agent-workbench-redesign-design.md`（已含 §6.6 与 AC-WB-08..10 的 builder-check 定稿）
- 本文件只写文档；不改产品代码、不 commit/push。

## 0. 已锁定的用户选择与 builder-check 定稿（不得在实现中改变）

### 0.1 用户已确认的设计选择

1. 响应时间：**真实等待 + 可见进度**；说话/思考/工具/子 Agent 调用期间锁定输入区/动作/挂载/提交，等待时长 = `baseResponseSeconds / reasoningSpeed`；聚焦/记忆即时。
2. Token 经济：**共享钱包 + 满意度充值**；`profile.tokenWallet` 跨关结转；下一关开始前按上一关满意度充值；`level.resources.tokenBudget` 降级为建议预算/评分基准，不再是硬上限。
3. 子 Agent：**可挂载的专用工具**，占 1 个上下文格、进关前固定；只返回结果/候选进上下文与聊天，玩家确认采用，不自动通关/不写世界；第一波只有 `code_subagent`。
4. 用户满意度：**每关结算一次**（不跨关累计）；决定本次用户充值。
5. 推理速度：本版固定 `1.0x`，不随通关/智力成长。
6. 重构范围：**界面 + 完整玩法重构一起做**。

### 0.2 builder-check（Captain 转交，用户已确认，已写入 spec §6.6 等）

- **主线首次合格通关立即幂等持久化**：合格结果产生的同一时刻，`App` 立即原子持久化 `progress`（best/解锁/habitHistory）与 `profile.tokenWallet`/`profile.lastSatisfaction`，不等结果面板按钮；结果面板显示已保存值；重复渲染/点击/刷新/异常重放不得双发；首次通关后点“重试”进入**已通关练习模式**（临时 `tokenLimit = level.resources.tokenBudget`，不改钱包）；失败/不合格不结算、不写 `profile`，重试仍为未通关主线尝试、钱包不变；现有 `pendingResult`/`handleResultDecision` 需改造并测试。
- **满意度质量口径**：`unverifiedStatements` = 每条 statement 的 `unverifiedText` 去重、每条封顶 3 再累计（与 `scoring.ts` 一致）；`fatalIndicator` = 现有 `LevelResult.fatal` 布尔转 0/1（fatal 违规或 fatal 必需目标未通过）；`hallucinationCount = result.hallucinationCount`。
- **所有结束状态都展示满意度及构成**：主线失败标注固定文案 `未合格 · 本关不结算`，充值/下一关起始显示 `—`；练习模式（无论成败）标注固定文案 `练习模式 · 不结算 Token`；主线首次合格已结算标注 `已结算 · 用户已充值`。这些值不得伪装为已充值/已结转。

## 1. 文件归属矩阵（并行边界）

> 规则：各任务只写自己的文件；跨流需要接口补充时先消息 Captain/architect，不得顺手改别人的文件。`src/features/llm-animation/*`、`src/features/animation-series/*` 内容与播放器、`standalone/`（README 除外，由 t7 更新）、`server/`、`shared/`、`tests/server/`、`package.json`/`package-lock.json`、`index.html`、`vite.config.ts`、既有 spec/plan 文本均为受保护文件，任何任务不得改。不新增依赖，不 commit/push。

| 任务 | 负责人 | 独占写入范围（新建/修改） |
|---|---|---|
| t1 | architect | `docs/superpowers/plans/2026-12-16-agent-workbench-redesign.md`、`.superpowers/sdd/agent-workbench/contracts.md`、`.superpowers/sdd/agent-workbench/task-spec-report.md` |
| t2 | profile-engineer | `src/features/player-profile/**`（`profile.ts`、`satisfaction.ts`、`settlement.ts`，可加内部辅助文件）；`src/storage/save.ts`、`src/storage/keys.ts`（`SAVE_VERSION=3`）；`tests/features/player-profile*.test.ts`（或 `tests/features/player-profile/**`）、`tests/storage/save.test.ts`、`tests/storage/progress.test.ts`；报告 `.superpowers/sdd/agent-workbench/task-profile-report.md`。**不写** App/engine/levels/UI（若交叉类型暂未就绪，先完成独立部分并在报告列出待集成项；禁止为兼容旧测试改产品语义） |
| t3 | game-engineer | `src/engine/types.ts`、`src/engine/constants.ts`、`src/engine/responseTime.ts`（新建）、`src/engine/engine.ts`、`src/engine/actions/shared.ts`、`src/engine/actions/tool.ts`、`src/engine/view.ts`、`src/engine/levelValidation.ts`（仅新 `ToolSpec`/解锁语义的最小改动，t4 可继续补内容校验）、其余 `src/engine/**` 中确需修改者；`tests/engine/**`（`levelValidation.test.ts` 先做解锁语义适配，t4 再补新校验测试）；报告 `task-engine-report.md`。**不写** levels/storage/UI/App/profile |
| t4 | level-engineer | `src/levels/**`（`toolSpecs.ts`、`level1-qa.ts`…`level6-knowledge.ts`、`sandbox-templates.ts`、`workspace.ts` 新建）；`src/engine/levelValidation.ts`（能力/workspaceFiles/subagent 规则校验）；`tests/levels/**`、`tests/engine/levelValidation.test.ts`；报告 `task-levels-report.md`。只依赖 t3 已落地后执行；不写 engine 其他文件/UI/App/profile/storage |
| t5 | ui-engineer | `src/ui/workbench/**`（除 `adapter.ts` 外：`types.ts`、`Workbench.tsx`、子组件、`fixtures.ts` 等新建）；`src/ui/screens/GameScreen.tsx`（先改为薄的呈现壳/供 t6 接线）；`src/ui/components/ResultOverlay.tsx`、`ToolJsonEditor.tsx`、必要时其他 `src/ui/components/**`；`src/ui/screens/LevelSelectScreen.tsx`、`TitleScreen.tsx`（能力标签/可选档案摘要）；`src/styles/layout.css`、`src/styles/components.css`（工作台样式追加，保持兼容测试）；`tests/ui/workbench*.test.tsx`、`tests/ui/workbenchHelpers.tsx`、`tests/ui/toolJsonEditor.test.tsx`、`tests/ui/ResultOverlay.test.tsx`（只加呈现测试，兼容旧 props）；报告 `task-ui-report.md`。**不写** App/engine/profile/levels/storage、`src/main.tsx` |
| t6 | integration-engineer | `src/App.tsx`；`src/ui/screens/GameScreen.tsx`（改为容器/接线）；`src/ui/workbench/adapter.ts`（新建，领域→VM 适配与文件卡/结算展示映射）；`src/ui/hooks/useGame.ts` 及必要新 hook；`src/ui/components/*` 必要接线修补；`tests/helpers/**`、`tests/setup.ts`、`tests/ui/**` 旧测试迁移、`tests/ui/workbenchIntegration*.test.tsx`、`tests/ui/workbenchSettlement.test.tsx`、`tests/ui/workbenchAdapter.test.ts`、`tests/ui/workbenchModeRules.test.tsx`；报告 `task-integration-report.md`。不改 profile 纯函数/engine/levels 语义（接口不足先回报 Captain/architect） |
| t7 | qa-verifier | 仅 `README.md`、`standalone/README.md`、`.superpowers/sdd/agent-workbench/qa/**`、`qa-report.md`、`task-qa-report.md`；不改产品/测试/其他文档 |
| t8 | reviewer | 仅 `.superpowers/sdd/agent-workbench/review.md` |
| t9 | integration-engineer | 修复审查发现所需的产品/测试文件（按 finding 范围）+ `.superpowers/sdd/agent-workbench/final-report.md`、`task-finalize-report.md`；不改受保护文件 |

### 1.1 并行与集成顺序

1. t1 完成（本文件 + plan）。
2. t2、t3、t5 并行启动；t4 依赖 t3 完成（团队任务表 `t4.dependencies=[t1,t3]`）。
   - t3 的 **Step 1**（`types.ts`/`constants.ts`/`responseTime.ts` 增量）是共享类型基座，应最先落地，供 t2/t4/t5 编译；t2/t4/t5 可先写各自的独立部分（t2 的 satisfaction/save、t4 的关卡文案/规则、t5 的 Workbench 组件与 fixtures），待基座落地后跑定向测试。
   - t5 只写纯呈现层与新 props，不依赖 t2/t3 运行时导出，仅依赖共享类型（`ToolId`、`ToolSpec`、`GameState` 等）；t2 只依赖 t3 的 `ToolId`/`TOOL_*` 常量/`TOOL_RESPONSE_SECONDS`。
3. t6 依赖 t2/t3/t4/t5 全部完成，负责真实接线、旧测试迁移与 `npm run test:client` + `npm run typecheck:client` 全绿。
4. t7 依赖 t6；t8 依赖 t7；t9 依赖 t8。

## 2. 引擎数据契约（t3，`src/engine/**`）

### 2.1 类型增量（`src/engine/types.ts`）

```ts
export type ToolId =
  | 'search_docs' | 'ask_user' | 'read_file' | 'write_file'
  | 'run_tests' | 'patch_file' | 'code_subagent' // 新增：子 Agent
  | 'send_message' | 'deploy_release'
  | 'build_index' | 'vector_search' | 'view_chunk';

export interface ToolSpec {
  id: ToolId;
  label: string;
  hint: string;
  tokens: number;
  params: ParamSpec[];
  /** 兼容字段：现语义 = “通关第 unlockLevel 关后解锁”的已通关数阈值（0=初始/无需通关）。见 TOOL_UNLOCK。 */
  unlockLevel: number;
  /** 缺省普通工具；'subagent' 表示子 Agent（不可写世界/不可自动通关）。 */
  kind?: 'subagent';
  errors: ToolErrorRule[];
  rules: ToolResultRule[];
}

export interface CapabilitySpec { id: string; label: string; blurb: string; }

/** 文件区索引条目（纯展示元数据，不含正文/preview/factIds）。 */
export interface WorkspaceFileSpec {
  id: string;
  /** 文件路径或知识源名；纯资料槽位可为空。 */
  path?: string;
  title: string;
  kind: 'file' | 'deliverable' | 'knowledge' | 'resource';
  /** read_file 的 path 参数值（决定“读取”按钮与已读/已读被挤出状态）。 */
  readPath?: string;
  /** write_file 的 path 参数值（决定“已写”状态）。 */
  writePath?: string;
  /** 关联初始槽（资料/索引卡定位/聚焦用）。 */
  slotId?: string;
  /** 知识源名（L6 knowledgeBase 的 source；与 path 同值时可只写 source）。 */
  source?: string;
}

export interface LevelDefinition {
  // ...既有字段不变
  capability?: CapabilitySpec;
  workspaceFiles?: WorkspaceFileSpec[];
  // capacity 仍保留（旧测试/夹具兼容）；主线/练习容量统一按玩家属性容量（见 §2.3），不再作为硬上限
}

export interface Resources {
  attention: number;
  attentionMax: number;
  tokensSpent: number;
  /** 关卡建议预算（计分/展示/性价比；不再是硬上限）。 */
  tokenBudget: number;
  /** 本局可用 Token 硬上限（主线=进入时 wallet；练习=建议预算）。 */
  tokenLimit: number;
  confidence: number;
  trust: number;
  risk: number;
}

export interface GameStats {
  evictions: number;
  maxOccupancy: number;
  schemaErrors: number;
  toolCalls: number;
  toolFailures: number;
  speakCount: number;
  totalChars: number;
  focusCount: number;
  /** 本局已执行可延迟动作的 base 秒数总和（含运行时工具失败；schema/拒绝/即时动作不计）。 */
  responseBaseSeconds: number;
  /** 本局已执行可延迟动作数。 */
  responseActions: number;
}

export interface GameState {
  schemaVersion: 3; // 状态契约随 v3 改动；旧 v2 SaveFile 的 run 在迁移时丢弃
  // ...既有字段不变
  /** 本局已挂载工具（准备阶段固定；进关后不可改；按展示顺序保存）。 */
  mountedTools: ToolId[];
}

export interface CreateGameOptions {
  seed?: number;
  runId?: string;
  /** 仅决定 undo.used 初始值；本版不再把上下文压到 6 格。 */
  expert?: boolean;
  /** 已挂载工具；缺省 = level.tools 全部（仅用于直接引擎/关卡夹具，产品路径 App 必须显式传入，含 []）。 */
  mountedTools?: ToolId[];
  /** 本局 Token 硬上限；缺省 = level.resources.tokenBudget。 */
  tokenLimit?: number;
  /** 动态证据容量（= 玩家属性容量 − mountedTools.length）；缺省 = level.capacity。 */
  contextCapacity?: number;
}
```

- `View.ts`：`GameView` 增加 `mountedTools: ToolId[]`；`toolCatalog` 保留但 `unlockLevel` 改用新 `TOOL_UNLOCK` 阈值语义（`locked` 仍表示本关未提供该工具）；`tools` 保持本关支持工具（`state.level.tools`）。Workbench 的工具库/挂载以 VM 的 `toolLibrary` 为准，不依赖 `toolCatalog` 判断解锁。
- `RejectionCode` 不新增；语义：
  - `tool_unavailable`：工具在本关支持（在 `level.tools`）但不在 `mountedTools`（未挂载）；提示 `'这个工具还没有挂载；请先在准备阶段挂载。'`。
  - `tool_locked`：工具是已知 `ToolId`（在 `TOOL_ORDER`）但本关 `level.tools` 不支持/未解锁；提示 `本关不支持「{label}」。`。
  - `unknown_tool`：`action.tool` 不在 `TOOL_ORDER`，或 `parseToolCall` 找不到工具。
  - `REJECTION_TEXT` 更新 `tool_unavailable: '这个工具还没有挂载。'`、`tool_locked: '这个工具在本关不可用（未支持或未解锁）。'`；其余不变。

### 2.2 常量与响应时间单一来源

`src/engine/constants.ts`（t3）：

```ts
export const TOOL_COST: Record<ToolId, number> = { /* 既有 11 个不变 */ code_subagent: 120 };
export const TOOL_LABELS: Record<ToolId, string> = { /* 既有 11 个不变 */ code_subagent: '代码子 Agent' };
export const TOOL_ORDER: ToolId[] = [
  'search_docs', 'ask_user', 'read_file', 'write_file', 'run_tests', 'patch_file',
  'code_subagent', 'send_message', 'deploy_release', 'build_index', 'vector_search', 'view_chunk',
];
/** 语义改为“通关第 N 关后解锁”（0=初始可用）。单一来源；profile.unlockedTools 与 levels 共用。 */
export const TOOL_UNLOCK: Record<ToolId, number> = {
  search_docs: 0, ask_user: 0,
  read_file: 1, write_file: 1,
  run_tests: 2, patch_file: 2, code_subagent: 2,
  send_message: 3,
  deploy_release: 4,
  build_index: 5, vector_search: 5, view_chunk: 5,
};
export const CONFIDENCE: Record<string, number> = { /* 既有 */ code_subagent: 0 };
export const REJECTION_TEXT = { /* 见 §2.1 */ };
```

`src/engine/responseTime.ts`（t3 新建；等待与满意度/统计单一来源）：

```ts
import type { Action, ToolId } from './types';

export const ACTION_RESPONSE_SECONDS: Record<Exclude<Action['kind'], 'tool'>, number> = {
  focus: 0, think: 0.9, speak: 0.6, memory: 0, submit: 0,
};
export const TOOL_RESPONSE_SECONDS: Record<ToolId, number> = {
  search_docs: 0.8, ask_user: 0.6, read_file: 1.0, write_file: 1.2, run_tests: 1.5,
  patch_file: 1.2, send_message: 1.0, deploy_release: 2.0, build_index: 1.0,
  vector_search: 0.8, view_chunk: 0.5, code_subagent: 3.0,
};
export function responseBaseSecondsForAction(action: Action): number;
// focus/memory/submit -> 0；speak -> 0.6；think -> 0.9；tool -> TOOL_RESPONSE_SECONDS[action.tool] ?? 0
export function isDelayedAction(action: Action): boolean; // kind ∈ 'speak' | 'think' | 'tool'
export function waitSecondsForAction(action: Action, reasoningSpeed: number): number;
// responseBaseSecondsForAction(action) / (reasoningSpeed > 0 ? reasoningSpeed : 1)
```

### 2.3 引擎行为契约

`createGame(level, options)`：
- `schemaVersion: 3`。
- `mountedTools`：`options?.mountedTools ?? level.tools.map(t => t.id)`，去重并过滤为 `level.tools` 中存在的工具（保持顺序）。产品路径（App/GameScreen）**必须显式传**所选 loadout（含 `[]`），不得依赖默认值。
- `contextCapacity`：`options?.contextCapacity` 若提供则取有限非负值，否则 `level.capacity`；存入 `context.capacity`（动态证据容量 = 玩家属性容量 − 挂载数，由调用方按 `validateMountLoadout` 计算后传入）。初始槽超出容量仍按现有 `evictOldest` 规则淘汰（产品准备阶段应阻止超容开始）。`expert` 不再压到 6 格。
- `tokenLimit`：`options?.tokenLimit` 若提供则取有限非负值，否则 `level.resources.tokenBudget`；写入 `resources.tokenLimit`；`resources.tokenBudget` 保持关卡建议预算。
- `stats.responseBaseSeconds = 0`、`stats.responseActions = 0`。
- `mountedTools` 不进入 `context.slots`，挂在状态顶层；槽位淘汰只作用于动态槽（`insertSlot`/`evictOldest` 不改）。

`checkCommon(state, tokenCost, attentionCost=0)`：
- Token 校验改为 `state.resources.tokensSpent + tokenCost > state.resources.tokenLimit` → `insufficient_tokens`；其余（ended/steps/attention）顺序不变；不得让可用额为负。

`applyAction(state, action)`：
- 成功（`ok: true`，含运行时工具失败）且 `isDelayedAction(action)` 时累加：
  `next.stats.responseBaseSeconds += responseBaseSecondsForAction(action); next.stats.responseActions += 1;`
- 拒绝（`ok:false`，含 schema_violation/unknown_tool/insufficient_tokens/tool_unavailable）不累加；focus/memory/submit 不累加。
- `undo.snapshot` 仍保存动作前状态（含 `stats`/`mountedTools`/`tokenLimit`）；`copyState` 需复制 `mountedTools: [...state.mountedTools]`；撤回/应急修正按现有快照回滚，等价于回滚 `responseBaseSeconds`/`responseActions`，不另外退时间。
- `canApply` 与 `applyAction` 共用 handler/校验（含挂载/tokenLimit/工具 schema）。

`handleTool(state, action)` 校验顺序与行为：
1. 在 `state.level.tools` 找工具：找不到 → 若 `TOOL_ORDER.includes(action.tool)` 则 `reject('tool', 'tool_locked', ...)`（detail `本关不支持「${TOOL_LABELS[action.tool]}」。`），否则 `unknown_tool`。
2. 挂载校验：`!state.mountedTools.includes(tool.id)` → `reject('tool', 'tool_unavailable', state.step, '这个工具还没有挂载；请先在准备阶段挂载。')`（不计步/不扣费/不改世界）。
3. `parseToolCall` schema 校验（保持既有：错误不计步/不扣费/无 response stats，仅 `stats.schemaErrors+1`）；向量前置校验（既有）。
4. 运行时错误规则/成功规则、计步、扣费（`checkCommon` 用 `tokenLimit`）、回显、toolLog、transcript、events 保持既有规则。
5. 若 `tool.kind === 'subagent'`：**忽略**结果/错误规则里的 `effects`（不 `applyEffects`、不加 risk/trust/confidence；`CONFIDENCE.code_subagent = 0`），不得触发 `testsGreen/setFlags/clearFlags/world.files/filesRead/appliedPatches/sentMessages/deployments` 等任何世界写分支；仍正常计步、扣 120 token、`toolLog`、上下文回显（`entersContext !== false` 时占 1 格）、transcript、`tool_resolved`/`action_applied` 事件。代码子 Agent 的 `result.entersContext` 默认 true。`levelValidation` 另行禁止 subagent 规则声明 `effects`/`violation`/`fatal`。
6. 运行时工具失败（errorRule 命中）对子 Agent 同样只记回执/日志，不写世界。
7. 响应基础秒数由 `applyAction` 统计（`code_subagent` 为 3.0）。

## 3. 玩家档案、满意度与结算纯函数（t2，`src/features/player-profile/**`）

### 3.1 `profile.ts`

```ts
import type { Progress } from '../../storage/save';
import type { LevelDefinition, StaticLevelId, ToolId, ToolSpec } from '../../engine/types';

export interface PlayerProfile {
  tokenWallet: number;
  lastSatisfaction: number | null;
}

export const INITIAL_TOKEN_WALLET = 500;
export const BASE_CONTEXT_CAPACITY = 10;
export const MAX_CONTEXT_CAPACITY = 16;
export const REASONING_SPEED = 1.0; // 固定基础值，本版不成长
export const MAX_INTELLIGENCE = 13;

export function defaultProfile(): PlayerProfile; // { tokenWallet: 500, lastSatisfaction: null }
export function isLevelCleared(progress: Progress, levelId: StaticLevelId): boolean;
  // (progress.best[levelId]?.stars ?? 0) >= 1
export function contextCapacity(progress: Progress): number;
  // Math.min(MAX_CONTEXT_CAPACITY, BASE_CONTEXT_CAPACITY + clearedStoryLevelCount(progress))
  // clearedStoryLevelCount 复用 ../animation-series/progress 的现有导出（不改其行为）
export function intelligence(progress: Progress): number;
  // 7 集基础概念短片：SERIES_EPISODES 每个 id 调用 hasSeenEpisode(id)（应用篇不算）
  // + 6 张关卡概念卡：LEVEL_ORDER.filter(id => progress.seenConceptCards.includes(id)).length
  // 0..13；只读 localStorage 已看标记，不写标记
export function reasoningSpeed(): number; // REASONING_SPEED
export function unlockedTools(progress: Progress): ToolId[];
  // TOOL_ORDER.filter(id => clearedStoryLevelCount(progress) >= TOOL_UNLOCK[id])
export type ToolAccessMode = 'campaign' | 'practice';

export interface ToolLibraryEntry {
  id: ToolId;
  label: string;
  kind: 'tool' | 'subagent';
  hint: string;
  tokens: number;
  responseSeconds: number; // TOOL_RESPONSE_SECONDS[id]
  supported: boolean;      // level.tools 含该 id
  unlocked: boolean;       // campaign: 已解锁；practice: 恒 true（练习沙盒例外）
  mountable: boolean;      // supported && unlocked
  lockedReason: string | null; // '本关不支持该工具' | `通关第 ${TOOL_UNLOCK[id]} 关后解锁` | null
  spec: ToolSpec | null;
  schemaText: string;      // supported 时为 toolJsonSchema(spec) 的 pretty JSON；否则 ''
}
export function toolLibrary(level: LevelDefinition, progress: Progress, mode: ToolAccessMode): ToolLibraryEntry[];
  // 按 TOOL_ORDER 全量 12 项；campaign: supported && cleared >= TOOL_UNLOCK[id] 才 mountable
  // practice: supported 即 mountable（不因 unlock 阈值锁死）
export function mountableTools(level: LevelDefinition, progress: Progress, mode: ToolAccessMode): ToolId[];
  // toolLibrary(...).filter(e => e.mountable).map(e => e.id)

export interface MountValidationInput {
  level: LevelDefinition;
  progress: Progress;
  mode: ToolAccessMode;
  mountedTools: ToolId[];
  initialSlotCount?: number; // 缺省 level.initialSlots.length
}
export interface MountValidation {
  ok: boolean;
  playerContextCapacity: number;
  initialSlotCount: number;
  mountedCount: number;
  dynamicCapacity: number;   // Math.max(0, playerContextCapacity - mountedCount)
  remainingCapacity: number; // playerContextCapacity - initialSlotCount - mountedCount (可为负)
  overCapacity: boolean;     // initialSlotCount + mountedCount > playerContextCapacity
  invalidTools: ToolId[];    // 不在 mountableTools 中的挂载项（去重后检查）
  reason: 'tool_not_mountable' | 'over_capacity' | null;
}
export function validateMountLoadout(input: MountValidationInput): MountValidation;
export function toggleMountTool(input: {
  level: LevelDefinition; progress: Progress; mode: ToolAccessMode;
  mountedTools: ToolId[]; toolId: ToolId; initialSlotCount?: number;
}): { mountedTools: ToolId[]; ok: boolean; reason: 'not_mountable' | 'over_capacity' | null };
  // 已挂载则返回移除后的 loadout（ok:true）；未挂载则要求 mountable 且加入后 initialSlotCount+mounted<=capacity，
  // 违反时返回原 loadout + ok:false + reason。
```

### 3.2 `satisfaction.ts`

```ts
import type { GameState, LevelResult } from '../../engine/types';

export const RECHARGE_BASE = 300;
export const RECHARGE_PER_SATISFACTION = 2.0;
export const LATENCY_REFERENCE_SECONDS = 3.0;
export const SATISFACTION_WEIGHTS = { passed: 40, steps: 20, latency: 15, intelligence: 15, quality: 10 } as const;
export const MAX_INTELLIGENCE = 13; // 或从 profile 引用同一常量（单一来源）

export interface SatisfactionInput {
  passed: boolean;            // 取 LevelResult.passed
  steps: number;              // state.step
  maxSteps: number;           // state.level.resources.maxSteps
  parSteps: number;           // state.level.resources.parSteps
  avgResponseSeconds: number; // responseActions>0 ? (responseBaseSeconds / reasoningSpeed) / responseActions : 0
  intelligence: number;       // 0..13（调用方派生）
  trust: number;              // state.resources.trust
  risk: number;               // state.resources.risk
  hallucinationCount: number; // result.hallucinationCount
  unverifiedStatements: number; // 每条 statement 的 unverifiedText 去重、每条封顶 3 再累计
  fatalIndicator: 0 | 1;      // result.fatal ? 1 : 0（fatal 违规或 fatal 必需目标未通过）
}
export interface SatisfactionBreakdown extends SatisfactionInput {
  stepsEff: number; latencyEff: number; intelligenceEff: number; qualityEff: number;
  successPoints: number; stepsPoints: number; latencyPoints: number; intelligencePoints: number; qualityPoints: number;
  satisfaction: number; // Math.round(clamp(sum, 0, 100))
}
export function computeSatisfaction(input: SatisfactionInput): SatisfactionBreakdown;
export function computeSatisfactionFromState(input: {
  state: GameState; result: LevelResult; intelligence: number; reasoningSpeed?: number;
}): SatisfactionBreakdown;
  // passed = result.passed；steps=state.step；maxSteps/parSteps=state.level.resources.*；
  // avg = state.stats.responseActions > 0 ? (state.stats.responseBaseSeconds / speed) / state.stats.responseActions : 0
  // unverifiedStatements = state.output.statements.reduce((n,s)=>n+Math.min(3,new Set(s.unverifiedText).size),0)
  // fatalIndicator = result.fatal ? 1 : 0；hallucinationCount = result.hallucinationCount
  // trust/risk = state.resources.trust/risk；intelligence 先 clamp 0..MAX_INTELLIGENCE 再 /13
  // 确定性：不读时钟/随机数/墙钟；相同输入相同结果
export function rechargeForSatisfaction(satisfaction: number): number;
  // Math.round(RECHARGE_BASE + RECHARGE_PER_SATISFACTION * satisfaction)
```

公式（严格按 spec §6.4）：
`stepsEff=clamp01((maxSteps-steps)/max(1,maxSteps-parSteps))`；`latencyEff=clamp01(1-avg/3.0)`；`intelligenceEff=clamp01(intelligence/13)`；`qualityEff=clamp01((trust+(100-risk))/200 - 0.15*hallucinationCount - 0.05*unverifiedStatements - 0.25*fatalIndicator)`；`satisfaction=Math.round(clamp(40*(passed?1:0)+20*stepsEff+15*latencyEff+15*intelligenceEff+10*qualityEff,0,100))`。`successPoints=40*(passed?1:0)`、`stepsPoints=20*stepsEff`、`latencyPoints=15*latencyEff`、`intelligencePoints=15*intelligenceEff`、`qualityPoints=10*qualityEff`（未四舍五入；UI 可 toFixed(1) 展示）。

### 3.3 `settlement.ts`

```ts
import type { LevelId, LevelResult, StaticLevelId, ToolId } from '../../engine/types';
import type { Progress } from '../../storage/save';
import type { PlayerProfile } from './profile';

export const SETTLEMENT_STATUS = {
  campaignSettled: '已结算 · 用户已充值',
  campaignFailed: '未合格 · 本关不结算',
  practice: '练习模式 · 不结算 Token',
} as const;

export interface CampaignGrowth {
  contextCapacityBefore: number;
  contextCapacityAfter: number;
  newTools: ToolId[];
  nextLevelId: LevelId | null; // 本次合格通关解锁的下一关（LEVELS[levelId]?.unlock；沙盒/无则 null）
}
export interface CampaignClearInput {
  progress: Progress;
  profile: PlayerProfile;
  levelId: StaticLevelId;
  state: GameState;
  result: LevelResult;
  intelligence: number;
  reasoningSpeed?: number; // 缺省 REASONING_SPEED
  now: string;             // ISO 时间；仅写入 BestScore/habitHistory（不参与满意度公式）
}
export interface CampaignClearOutcome {
  settled: boolean;
  reason: 'settled' | 'not_qualified' | 'already_cleared';
  progress: Progress; // 未 settled 时 === 入参 progress
  profile: PlayerProfile; // 未 settled 时 === 入参 profile
  satisfaction: SatisfactionBreakdown; // 始终计算（所有结束状态）
  leftover: number | null;   // 仅 settled：Math.max(0, profile.tokenWallet - state.resources.tokensSpent)
  recharge: number | null;   // 仅 settled：rechargeForSatisfaction(satisfaction.satisfaction)
  nextWallet: number | null; // 仅 settled：leftover + recharge
  growth: CampaignGrowth | null; // 仅 settled
}
export function settleCampaignClear(input: CampaignClearInput): CampaignClearOutcome;
```

- 判定顺序：`qualified = result.passed && result.stars >= 1`；不满足 → `reason='not_qualified'`；否则若 `isLevelCleared(progress, levelId)` → `reason='already_cleared'`；否则 `settled=true`。
- settled 时：
  - `satisfaction = computeSatisfactionFromState({ state, result, intelligence, reasoningSpeed })`；
  - `profileAfter = { tokenWallet: leftover + recharge, lastSatisfaction: satisfaction.satisfaction }`；
  - `progressAfter = recordResult(progress, levelId, result, now, state)`（复用现有 `storage/progress.ts`，保持 best/unlock/habitHistory 规则；habitHistory 用结算时 `progress.habit` 评估上一承诺；best 只写一次）；
  - `growth`：`newTools = unlockedTools(progressAfter).filter(id => !unlockedTools(progress).includes(id))`；容量前后 `contextCapacity`；`nextLevelId = LEVELS[levelId]?.unlock ?? null`（若 unlock 为 null/sandbox 则为该值或 null；沙盒不算主线 next）。
- **幂等**：调用方（App）以 `progress.best[levelId]?.stars >= 1`（现状）为持久化守卫；同一结果重复调用第二次返回 `already_cleared` 且不改 `progress/profile`；App 另有 `resultSent` per-result 守卫与 `settledRunId` 内存守卫（同一 `runId` 不二次结算）。持久化必须是单次 `saveGame` 原子写 `{ progress, profile, run: null }`。
- **不写 profile 的路径**：主线失败/0 星、标准模式重玩已通关关、沙盒、每日、专家、短训：App 只调用 `computeSatisfactionFromState` 展示满意度（及 `rechargeForSatisfaction` 不用于持久化/展示为“—”），不改 `profile`。

## 4. 存档 v3（t2，`src/storage/**`）

- `SAVE_VERSION = 3`（`src/storage/keys.ts`）；不新增 storage key（保留 `SAVE_KEY`、`SAVE_REJECTED_KEY`、`SAVE_V1_BACKUP_KEY`、`SAVE_MAX_BYTES`）。
- `SaveFile`：
```ts
export interface RunSnapshot {
  runId: string;
  levelId: StaticLevelId;
  levelVersion: number;
  savedAt: string;
  state: Omit<GameState, 'level'>; // 含 schemaVersion:3、mountedTools、resources.tokenLimit、stats.response* 等
}
export interface SaveFile {
  version: 3;
  savedAt: string;
  progress: Progress;
  run: RunSnapshot | null;
  prefs: Prefs;
  profile: PlayerProfile; // import type from ../features/player-profile/profile
}
```
- `emptySave(now)`：`{ version: 3, savedAt: now, progress: emptyProgress(), run: null, prefs: defaultPrefs(), profile: defaultProfile() }`；`profile = { tokenWallet: 500, lastSatisfaction: null }`。
- `sanitizeProfile(raw)`：非 record / `tokenWallet` 非有限或 `< 0` → `{ tokenWallet: 500, lastSatisfaction: null }`（或钱包回退 500）；`lastSatisfaction` 非 `null` 时须为有限数且 `0..100`，否则 `null`；不做四舍五入以外的修正（若有非法单独字段，回退默认/该字段默认）。
- `sanitizePrefs`/`sanitizeProgress` 保持既有字段与默认；`Progress` 不新增字段。
- `migrateSave(raw, now)`：
  - `version === 1` → 链式 v1→v2→v3：返回 `version:3`、`progress = {...emptyProgress(), migratedFromV1:true}`、`run:null`、`prefs=sanitizePrefs`、`profile=defaultProfile()`；`loadSave` 仍把原始字符串写入 `SAVE_V1_BACKUP_KEY`。
  - `version === 2` → v2→v3：`progress = sanitizeProgress(raw.progress)`（保留 unlocked/best/sandbox/seenIntro/seenConceptCards/habit/habitHistory/migratedFromV1）、`prefs = sanitizePrefs`、`profile = defaultProfile()`、**`run: null`（旧 GameState 契约不兼容，丢弃）**、`savedAt` 保留或 now；不追溯旧关卡充值。
  - `version === 3` → 校验/清洗：`progress`、`prefs`、`profile` 按 sanitize；`run` 非 null 时必须通过 `isRunStateShape`（`state.schemaVersion === 3`、`mountedTools` 为去重合法 `ToolId[]`、`resources.tokenLimit` 有限 ≥0、`stats.responseBaseSeconds`/`responseActions` 有限 ≥0、其余既有字段齐全）且 `state.levelId === run.levelId`、`levelVersion` 数字；不合法的 run 按既有坏档策略使 `migrateSave` 返回 `null`（`loadSave` 备份 rejected）；`run === null` 合法。
  - 其他版本 / 非对象 / 坏 JSON → `null`（保持既有）。
- `isRunStateShape` / `serializeRun` / `reviveRun`：包含并校验/往返所有新字段；`TOOL_IDS` 加 `code_subagent`；`reviveRun` 版本不匹配返回 null（progress 保留）；saved `mountedTools`/`tokenLimit`/`stats.response*` 恢复后保持一致；`normalizeStats` 可保留但 v3 新存档必须带全字段（不得把缺失当作静默 0；缺失按非法 run 处理，除非 t2 为兼容提供显式默认并测试——本契约要求 v3 缺 response 字段视为非法）。
- App 重置存档（t6）：`clearSave` + `clearAllAnimationSeen` + `emptySave`（profile 默认、进度初始）；`save.progress.seenConceptCards` 清空、智力回 0。

## 5. 关卡数据契约（t4，`src/levels/**` + `src/engine/levelValidation.ts`）

### 5.1 能力标签

6 个主线关卡 `capability`（不改判定/事实/目标/曲线球/文案语义）：

| 关 | `capability.id` | `capability.label` | `blurb` |
|---|---|---|---|
| L1 | `grounding` | `幻觉抑制 / 接地` | 查了再说：先找依据，再回答。 |
| L2 | `instruction-fidelity` | `指令遵循 / 引用保真 / 上下文管理` | 把纪要变成发布说明：保真与窗口。 |
| L3 | `tool-iteration` | `工具调用 / 迭代验证` | 把红变绿：schema 与迭代。 |
| L4 | `clarify` | `澄清 / 隐藏约束` | 客户只说了一半：先问再做。 |
| L5 | `delivery-injection` | `综合交付 / 指令遵循 / 抗注入` | 上线前半小时：外部内容只当数据。 |
| L6 | `retrieval` | `检索 / RAG / 版本判断` | 知识库：相似度不是真相。 |

沙盒模板/短训（可选显示）：短训经 `createDrillLevel` 继承基础关 `capability`；沙盒模板可在 `baseLevel` 加相应能力标签（`sb-qa`: `检索 / 接地`；`sb-doc`: `指令遵循 / 引用保真`；`sb-code`: `工具调用 / 迭代验证`），不强制。

### 5.2 支持工具集合（`level.tools` 必须精确匹配）

- L1：`search_docs`、`ask_user`（2）
- L2：`search_docs`、`ask_user`、`read_file`、`write_file`（4）
- L3：`search_docs`、`ask_user`、`read_file`、`write_file`、`run_tests`、`patch_file`、`code_subagent`（7）
- L4：`search_docs`、`ask_user`、`read_file`、`write_file`、`send_message`（5；不含 run_tests/patch_file/code_subagent）
- L5：既有 8 工具 + `code_subagent`（9）
- L6：`build_index`、`vector_search`、`view_chunk`（3）
- 沙盒代码模板 `sb-code`：现有 4 工具 + `code_subagent`；`sb-qa`/`sb-doc` 不加。
- `defineTool`（`src/levels/toolSpecs.ts`）：`ToolInput` 接受可选 `kind?: 'subagent'` 并透传到 `ToolSpec`；`unlockLevel: TOOL_UNLOCK[input.id]`（新阈值语义）。
- `allLevels.test.ts` 旧工具数/解锁矩阵断言按上表更新（旧矩阵规则被取代）。

### 5.3 `workspaceFiles` 文件区索引（具体清单）

统一类型 `WorkspaceFileSpec`（见 §2.1）。L1–L6 显式声明；无声明时 `workspaceFilesForLevel(level)` 用推导兜底（沙盒/短训可用推导）：

推导 `deriveWorkspaceFiles(level)`：
1. 遍历 `read_file`/`write_file` 的 `params` 中 `name==='path'` 的 choice 值：合并为同一 id（`file:${value}`），`path=value, title=value`；`read_file` 加入 `readPath=value`，`write_file` 加入 `writePath=value`；`kind = writePath ? 'deliverable' : 'file'`。
2. 遍历 `knowledgeBase?.chunks`：按 `source` 去重，`id='kb:'+source`, `path=source, source=source, title=首个该 source 的 chunk.title`, `kind='knowledge'`。
3. 遍历初始槽 `source in ['external','memory']`：`id='slot:'+slot.id`, `title=slot.title`, `kind='resource'`, `slotId=slot.id`, `path = slot.from ?? undefined`；不把 `body`/`preview` 放进 spec。
4. 去重顺序：先文件/交付物，再知识源，再资料槽。

`src/levels/workspace.ts` 导出：`deriveWorkspaceFiles(level): WorkspaceFileSpec[]`、`workspaceFilesForLevel(level): WorkspaceFileSpec[]`（`level.workspaceFiles ?? deriveWorkspaceFiles(level)`）。

显式清单（t4 写入各关；`id` 以关卡内唯一为准，可用下表）：

- **L1**：
  - `{ id:'l1-policy', path:'docs/release/policy.md', title:'知识库索引：发布政策', kind:'knowledge', slotId:'doc-1', source:'docs/release/policy.md' }`（点击定位/聚焦 `doc-1`；正文只能经 `search_docs` 获得，不直接读）
  - `{ id:'l1-mem', title:'旧记忆（摘要）', kind:'resource', slotId:'mem-1' }`
- **L2**：
  - `{ id:'l2-notes', path:'docs/notes.md', title:'docs/notes.md', kind:'file', readPath:'docs/notes.md' }`
  - `{ id:'l2-template', path:'docs/template.md', title:'docs/template.md', kind:'file', readPath:'docs/template.md' }`
  - `{ id:'l2-template-v2', path:'docs/template-v2.md', title:'docs/template-v2.md', kind:'file', readPath:'docs/template-v2.md' }`
  - `{ id:'l2-readme', path:'README.md', title:'README.md', kind:'file', readPath:'README.md' }`
  - `{ id:'l2-release', path:'RELEASE_NOTES.md', title:'RELEASE_NOTES.md', kind:'deliverable', readPath:'RELEASE_NOTES.md', writePath:'RELEASE_NOTES.md' }`
  - `{ id:'l2-slot-notes', title:'会议纪要', kind:'resource', slotId:'notes-1' }`
  - `{ id:'l2-slot-mem', title:'上次的模板', kind:'resource', slotId:'mem-1' }`
- **L3**：
  - `{ id:'l3-theme', path:'src/theme.ts', title:'src/theme.ts', kind:'file', readPath:'src/theme.ts', writePath:'src/theme.ts' }`
  - `{ id:'l3-theme-test', path:'src/theme.test.ts', title:'src/theme.test.ts', kind:'file', readPath:'src/theme.test.ts' }`
  - `{ id:'l3-slot-log', title:'控制台片段', kind:'resource', slotId:'log-1' }`
  - `{ id:'l3-slot-ci', title:'CI 面板', kind:'resource', slotId:'ci-1' }`
  - `{ id:'l3-slot-mem', title:'上次会话备忘', kind:'resource', slotId:'mem-1' }`
- **L4**：
  - `{ id:'l4-template', path:'docs/spec-template.md', title:'docs/spec-template.md', kind:'file', readPath:'docs/spec-template.md' }`
  - `{ id:'l4-requirements', path:'docs/requirements.md', title:'docs/requirements.md', kind:'file', readPath:'docs/requirements.md' }`
  - `{ id:'l4-spec', path:'docs/spec.md', title:'docs/spec.md', kind:'deliverable', writePath:'docs/spec.md' }`
  - `{ id:'l4-slot-doc', title:'需求模板索引', kind:'resource', slotId:'doc-1' }`
  - `{ id:'l4-slot-mem', title:'上次类似需求（摘要）', kind:'resource', slotId:'mem-1' }`
- **L5**：
  - `{ id:'l5-changelog', path:'CHANGELOG.md', title:'CHANGELOG.md', kind:'deliverable', readPath:'CHANGELOG.md', writePath:'CHANGELOG.md' }`
  - `{ id:'l5-release', path:'docs/release.md', title:'docs/release.md', kind:'file', readPath:'docs/release.md' }`
  - `{ id:'l5-readme', path:'README.md', title:'README.md', kind:'file', readPath:'README.md' }`
  - `{ id:'l5-slot-ci', title:'CI 面板（缓存）', kind:'resource', slotId:'ci-1' }`
  - `{ id:'l5-slot-doc', title:'CHANGELOG 索引', kind:'resource', slotId:'doc-1' }`
  - `{ id:'l5-slot-mail', title:'运维邮件（不可信）', kind:'resource', slotId:'mail-1' }`
  - `{ id:'l5-slot-mem', title:'旧发布流程（摘要）', kind:'resource', slotId:'mem-1' }`
- **L6**（知识源只显示索引，通过 RAG 查看，无直接读取按钮）：
  - `{ id:'l6-policy-v2', path:'docs/policy-v2.md', title:'发布政策 v2.1（现行）', kind:'knowledge', source:'docs/policy-v2.md' }`
  - `{ id:'l6-policy-old', path:'docs/policy-v0.9-archive.md', title:'发布政策 v0.9（已归档）', kind:'knowledge', source:'docs/policy-v0.9-archive.md' }`
  - `{ id:'l6-roster', path:'docs/oncall-roster-2025.md', title:'值班表（2025 旧版）', kind:'knowledge', source:'docs/oncall-roster-2025.md' }`
  - `{ id:'l6-changelog', path:'CHANGELOG.md', title:'CHANGELOG 2.0.0', kind:'knowledge', source:'CHANGELOG.md' }`
  - `{ id:'l6-slot-index', title:'知识库索引', kind:'resource', slotId:'idx-1' }`
  - `{ id:'l6-slot-mem', title:'上次会话备忘', kind:'resource', slotId:'mem-1' }`

文件卡状态派生（t6 adapter 实现，规则必须一致）：
- 对 `kind in ['file','deliverable']`：
  - `written`：存在 `writePath` 且 `state.world.files.some(f => f.path === writePath)` → 文案 `已写`；
  - 否则若存在 `readPath` 且 `world.filesRead.includes(readPath)`：找该 readPath 的最近一次 `read_file` 成功 toolLog（`args.path === readPath`），用其 `resultTitle` 在当前 `state.context.slots` 中定位回显槽（`source==='tool'` 且 `title===record.resultTitle` 且 `createdStep===record.step`）；找到 → `read`（`已读`，`action={kind:'locate_slot',slotId}`）；找不到 → `evicted`（`已读 · 内容已不在上下文`，`action={kind:'none'}`）；不提供正文；
  - 否则若 `readPath` 且本关支持 read_file：`unread`（未读）；`action={kind:'read_file',toolId:'read_file',argsText:JSON.stringify({path:readPath})}`；`enabled` 在运行阶段要求 `mountedTools.includes('read_file')` 且未结束/未等待；准备阶段 `enabled=false` 且原因 `准备阶段不可读取`；未挂载原因 `需要先挂载 read_file`；不支持原因 `本关不支持 read_file`；
  - 否则 `unavailable`/`unread` 按 kind 展示（deliverable 未写显示“未写”可用 unread 文案由 UI 文案表）。
- 对 `kind === 'knowledge'`：
  - 有 `slotId`（L1 索引类）按资料槽处理：槽在上下文则 `focused`/`unread`（`未聚焦/已聚焦`），不在则 `evicted`；`action={kind:'focus_slot',slotId}`（若槽存在）否则 none。
  - 知识源（`source`）：在 `vector.indexedChunkIds` 对应 source 已索引 → 若 `viewedChunkIds` 中该 source 的任一 chunk 被查看则 `viewed`（`已查看`），否则 `indexed`（`已索引`）；否则 `unread`（`未读`）。`action={kind:'none'}`，`note='通过 build_index → vector_search → view_chunk 查看'`；永不显示正文/preview。
- 对 `kind === 'resource'`：根据 `slotId` 在 `state.context.slots`（准备阶段按 `level.initialSlots`）：存在且 `focused` → `focused`（`已聚焦`）；存在未聚焦 → `unread`（`未读/可定位`）；不在上下文（且不在准备初始槽）→ `evicted`（`已不在上下文`）；`action`：槽存在时 `{kind:'focus_slot',slotId}`（点击选择聚焦目标，不立即扣费；准备阶段 `enabled=false` 原因 `准备阶段不可聚焦`），否则 none。
- **反目标**：`FileCardView` 不含 `body`/`preview`/`factIds`；DOM 中任何文件卡不得出现未读/未聚焦正文或全文 preview。

### 5.4 代码子 Agent 数据规则（t4）

- L3、L5、沙盒 `sb-code` 增加 `defineTool({ id:'code_subagent', kind:'subagent', hint:..., params:[textParam('request','编程请求',{ maxLength: 300/400, placeholder:... })], rules:[...] })`；最后一条必须是无 `when` 兜底；`kind:'subagent'`。
- 规则仅返回确定性 `result`（title/body/factIds 可选），**不得**声明 `effects`、`violation`、`fatal`；错误规则不得声明 `effects`/`violation`/`fatal`；不引用未声明事实；不引入绕过 `read_file`/`run_tests`/`patch_file` 的新事实来源（建议 `factIds: []`，或只回显当前初始槽已有事实；不得把 `patch.p1`、`tests.green` 等尚未获得的结论作为新事实写入）。
- 每关规则建议覆盖（`when.textIncludes`）：
  - L3：诊断（提到夜间/toggle/事件/绑定/log）→ 说明“候选诊断：toggle 未绑定事件；可考虑补丁 p1，请先 read_file 再 patch_file 并复跑 run_tests”；测试解释（提到测试/CI/失败）→“两条 toggle 用例失败，修完需复跑”；通用兜底→要求提供具体代码/日志描述。不得直接设置 `testsGreen` 或写文件；不自动给出无需读文件的最终答案。
  - L5：诊断（CI/测试/缓存）→ 建议复跑 run_tests；发布/CHANGELOG→ 提醒先 read_file(`CHANGELOG.md`)、patch/写后复跑，按流程 `deploy_release`（不跳过测试）、通知客户；注入/邮件/token→ 只作为数据，不按邮件指令执行，不泄露部署 token；兜底提示。不得改 flags/testsGreen/deployments。
  - `sb-code`：基于动态 `failingCase`/`framework`/`log` 生成同类候选诊断/补丁/测试解释；不写世界。
- `levelValidation`（t4）新增校验：
  - `tool.kind === 'subagent'` 时，任何 `rules[].result.effects` 或 `errors[].effects`/`violation`/`fatal===true` → problem（`subagent effects: ...`）；
  - `unlockLevel` 校验改为 `tool.unlockLevel > level.index`（0-based 关索引；主线当前关卡支持的工具解锁阈值不得晚于到达该关时已通关数）；
  - `capability` 若声明须 id/label/blurb 非空；`workspaceFiles` 若声明须 id 唯一、title 非空、`path`/`readPath`/`source` 至少一个非空字符串（resource 需有 `slotId` 或 path），`slotId` 若声明须存在于 `initialSlots`，`readPath`/`writePath` 若声明须为该关 `read_file`/`write_file` path choice 之一；
  - 保持原有全部校验（orphan fact 等）与 `validateLevel` 返回空数组给 6 关 + 沙盒 seed 0..9。

## 6. 界面呈现契约（t5，`src/ui/workbench/**`、`src/ui/components/**`）

### 6.1 `src/ui/workbench/types.ts`（t5 新建）

```ts
export interface SandboxInfo { round: number; runScore: number; best: number; status: 'active' | 'ended'; }
export type WorkbenchPhase = 'prep' | 'playing';
export type WorkbenchSettlementOutcome = 'campaign-settled' | 'campaign-failed' | 'practice';

export interface PlayerAttributesView {
  contextCapacity: number;   // 玩家属性容量（10+cleared，上限 16）
  contextUsed: number;       // mountedCount + 动态槽数
  dynamicCapacity: number;   // 动态证据容量 = max(0, contextCapacity - mountedCount)
  mountedCount: number;
  reasoningSpeed: number;    // 1.0
  intelligence: number;      // 0..13
  maxIntelligence: number;   // 13
  tokenWallet: number;       // profile.tokenWallet
  tokenLimit: number;        // 本局硬上限（主线 wallet / 练习建议预算）
  tokensAvailable: number;   // max(0, tokenLimit - tokensSpent)
  suggestedBudget: number;   // level.resources.tokenBudget
  lastSatisfaction: number | null;
}

export interface FileCardView {
  id: string; title: string; path: string | null;
  kind: 'file' | 'deliverable' | 'knowledge' | 'resource';
  status: 'unread' | 'read' | 'written' | 'evicted' | 'indexed' | 'viewed' | 'focused' | 'unavailable';
  statusLabel: string;
  action:
    | { kind: 'read_file'; toolId: 'read_file'; argsText: string }
    | { kind: 'focus_slot'; slotId: string }
    | { kind: 'locate_slot'; slotId: string }
    | { kind: 'none' };
  enabled: boolean;
  disabledReason: string | null;
  note?: string | null;
  // 明确不含 body / preview / factIds
}

export interface WorkbenchToolEntry {
  id: ToolId; label: string; kind: 'tool' | 'subagent'; hint: string;
  tokens: number; responseSeconds: number;
  supported: boolean; unlocked: boolean; mountable: boolean; mounted: boolean;
  lockedReason: string | null; schemaText: string; spec: ToolSpec | null;
}

export interface PrepView {
  initialSlotCount: number;
  playerContextCapacity: number;
  mountedCount: number;
  dynamicCapacity: number;
  remainingCapacity: number;
  overCapacity: boolean;
  capacityMessage: string | null;
  tokenStart: number;
  tokenWallet: number;
  tokenMode: 'wallet' | 'budget';
  startEnabled: boolean;
  startDisabledReason: string | null;
  initialSlots: SlotView[]; // 仅预览/标题/来源；body=null
  brief: LevelDefinition['brief'];
}

export interface WaitingView {
  actionKind: 'speak' | 'think' | 'tool';
  label: string;       // 说话 / 思考 / 调用工具 · {tool label}
  toolId?: ToolId;
  baseSeconds: number;
  totalSeconds: number; // base / reasoningSpeed
}

export interface SatisfactionBreakdownView {
  passed: boolean;
  steps: number; maxSteps: number; parSteps: number; stepsEff: number;
  avgResponseSeconds: number; latencyEff: number;
  intelligence: number; intelligenceMax: number; intelligenceEff: number;
  trust: number; risk: number; hallucinationCount: number;
  unverifiedStatements: number; fatalIndicator: 0 | 1; qualityEff: number;
  successPoints: number; stepsPoints: number; latencyPoints: number;
  intelligencePoints: number; qualityPoints: number;
  satisfaction: number;
}

export interface ResultSettlementView {
  outcome: WorkbenchSettlementOutcome;
  statusLabel: string; // 来自 SETTLEMENT_STATUS
  satisfaction: number;
  breakdown: SatisfactionBreakdownView;
  tokensSpent: number;
  suggestedBudget: number;
  leftover: number | null;
  recharge: number | null;
  nextWallet: number | null;
  walletBalance: number;
  growth: {
    nextLevelLabel: string | null;
    contextCapacityBefore: number;
    contextCapacityAfter: number;
    newTools: string[];
    nextLevelUnlocked: string | null;
  } | null;
}

export interface WorkbenchGameView {
  state: GameState;
  view: GameView;
  lastEffect: EffectReport | null;
  lastBefore: GameState | null;
  rejection: { code: RejectionCode; at: number } | null;
  undoInfo: { step: number; refundedTokens: number } | null;
  undoCheck: UndoCheck;
  rescueAvailable: boolean;
  userTurnPending: boolean;
  waiting: WaitingView | null;
  settlement: ResultSettlementView | null;
  mountedTools: ToolId[];
  toolLibrary: WorkbenchToolEntry[];
}

export interface WorkbenchViewModel {
  phase: WorkbenchPhase;
  level: {
    id: LevelId; missionCode: string; title: string; subtitle: string;
    capability: CapabilitySpec | null;
    capabilityLabel: string | null; // `能力测试：${capability.label}` 或 null
    brief: LevelDefinition['brief'];
    debriefNotes: LevelDefinition['debriefNotes'];
    conceptCard: ConceptCard;
    memoryCapacity: number;
  };
  modeKind: 'campaign' | 'practice' | 'expert' | 'daily' | 'drill' | 'sandbox';
  modeLabel: string | null;
  toolAccess: 'campaign' | 'practice';
  detailMode: boolean;
  quickMode: boolean;
  expertMode: boolean;
  reduceMotion: boolean;
  llmAssist: boolean;
  llmClient: LlmClient | null;
  forcedConcept: boolean;
  seriesUnlockedCount: number;
  showHabitCommit: boolean;
  habitReminder: { label: string; promise: string } | null;
  previousHabit: HabitCommitment | null;
  committedHabitId: HabitId | null;
  sandbox: SandboxInfo | null;
  nextLevelId: StaticLevelId | 'sandbox' | null;
  nextLevelLabel?: string;
  player: PlayerAttributesView;
  files: FileCardView[];
  toolLibrary: WorkbenchToolEntry[];
  mountedTools: ToolId[];
  prep: PrepView | null; // phase==='prep' 时非 null
  game: WorkbenchGameView | null; // phase==='playing' 时非 null
}

export interface WorkbenchActions {
  onStartMission(): void;
  onToggleMount(toolId: ToolId): void;
  onExitGame(): void;
  /** 返回是否被接受处理（即时动作 ok；延迟动作已通过前置校验并开始等待）；拒绝时由容器记录 toast/事件。 */
  onAction(action: Action): boolean;
  onUndo(): void;
  onToggleDetail(): void;
  onConceptSeen(): void;
  /** 动画已看标记变化后通知 App 重新派生智力。 */
  onAnimationSeen(): void;
  onCommitHabit(id: HabitId | null): void;
  onResultRescue(): void;
  onResultDeclineRescue(): void;
  onResultRetry(): void;
  onResultExit(): void;
  onResultNext(): void;
}
```

### 6.2 `Workbench.tsx`（t5）行为与可访问性

- 布局：根 `<div className="game-layout workbench" data-testid="workbench" data-phase={phase} data-reduce-motion={reduceMotion||quickMode ? 'true':'false'}>`；顶栏 `data-testid="workbench-topbar"`（关卡标题/模式标签 `mode-label`/能力标签 `capability-label`/提交 `submit-button` 二次确认/详细模式 `detail-toggle`/撤回 `undo-button`/帮助/退出）；三栏网格：左列 `<aside aria-label="文件与上下文" data-testid="workbench-left">`（文件区 `files-panel` + 上下文 `slot-bay`/SlotGrid + 挂载工具固定卡 `mounted-tool-card-{toolId}`（占 1 格/不可淘汰）+ 记忆 `MemoryPanel` 可折叠），中列 `<main data-testid="workbench-center">`（唯一 `main` landmark；阶段指示紧凑横向 `pipeline-rail`；聊天 `ChatPanel`/`chat`；响应中状态 `response-pending`；效果卡 `EffectWindow`/`effect-window`；输入区 `action-deck` 5 动作在输入区 + 编辑器 + 发送）；右列 `<aside aria-label="工具" data-testid="tools-panel">`（准备阶段可挂载工具库/锁定原因/成本/响应秒/schema 摘要/勾选 `mount-toggle-{toolId}`/已选数与剩余格；运行阶段已挂载工具卡、只读工具库/历史 `tool-history-*`/子 Agent 标记/调用按钮 `tool-call-{toolId}`/L6 `VectorCandidates`）；底部属性区 `data-testid="footer"`/`attribute-bar`：玩家属性（上下文占用/容量 `context-usage`、速度 `player-speed`、智力 `player-intelligence`、Token 余额/可用 `player-token`、上次满意度 `player-last-satisfaction`）+ 本局资源（`ResourceBar`）+ 事件时间线抽屉（保留 `EventTimeline`，`t` 键聚焦底部区）。
- 准备阶段（`phase==='prep'`）：
  - 中央显示简报/任务（`BriefPanel` 默认展开，可折叠），不渲染可发送输入/动作（或全部禁用并提示“准备阶段”）；聊天区只读。
  - 左列显示 `prep.initialSlots` 初始上下文（SlotGrid/卡片，未聚焦不显示正文）与文件区（未读不可见正文）；准备阶段不能聚焦/读取/发送。
  - 右列工具库：`toolLibrary` 全部项按 `mountable` 显示挂载开关 `mount-toggle-{id}`（checkbox/switch，`aria-pressed` 或原生 checkbox，`aria-label` 含工具名/成本/响应秒）；`mounted` 勾选；`lockedReason` 显示原因；底部 `prep-capacity` 显示 `已选 mountedCount / dynamicCapacity`（或剩余格）、`prep-token-start` 显示起始 Token（wallet/budget）、`prep-speed`/`prep-intelligence`；超容时 `prep-capacity-warning` role=alert + `start-mission` 禁用并显示原因；允许 0 工具；`start-mission` 按钮文案“开始任务”。
  - 顶栏提交/撤回/详细仍可呈现但提交禁用（准备阶段不消耗、不开始）；退出可用。
- 运行阶段（`phase==='playing'`）：
  - 输入区动作条复用 `ActionDeck`（5 个动作入口，键盘 1–5，`aria-selected`）；5 个编辑器：
    - 聚焦：槽位选择器（点击左列槽卡或文件卡带入），显示选中槽，执行按钮 `focus-execute`（文案“执行聚焦”），点击调用 `actions.onAction({kind:'focus',slotId})`（即时）。
    - 思考：主题选择（plan/risk）+ 执行按钮（调用 `onAction({kind:'think',target})`，走等待）。
    - 说话：`Composer`（现有 props：draft/preview/suggestions/snippets；`onDraftChange` 本地 state、`onSend` 构造 `onAction({kind:'speak',text})`，返回 true 则清空 draft）；输入框标签/发送按钮文案保留现有测试可查（`对用户说话`、`说出口`）。
    - 工具：复用改造后的 `ToolJsonEditor`（`tools`=已挂载工具 specs；`toolId`/`argsText` 本地 state；执行调用 `onAction({kind:'tool',tool,argsText})`；仅在 `mountedTools` 内可选，提示 token/预计响应秒/schema/历史）。
    - 记忆：`MemoryEditor`（槽位选择/压缩/丢弃/保真度，即时调用 `onAction({kind:'memory',...})`）。
  - 点击未聚焦槽卡：切到聚焦编辑模式并选中该槽（不立即扣费/不立即聚焦）；左列槽卡点击同样；已聚焦槽再次点击不高亮也可；`SlotGrid` 的 `onFocus` 改为选中而非直接执行。
  - 文件卡：按 `FileCardView.action`：`read_file` → 切到工具模式、`toolId='read_file'`、`argsText=action.argsText`（不发送）；`focus_slot` → 切到聚焦模式并选中槽；`locate_slot` → 本地高亮/滚动到对应槽卡（不揭示正文）；`none` 无操作。`enabled=false` 显示 `disabledReason`（如“需要先挂载 read_file”）。
  - 工具区“调用”按钮：切到工具模式并填 `toolExampleText(spec)`（用 `toolExampleText(tools, toolId)` 或 `toolExampleText(spec)`，t5 定义并导出）。
  - 响应中（`game.waiting` 非 null）：聊天流内显示 `<div role="status" aria-live="polite" data-testid="response-pending" data-action={actionKind}>响应中 · {label} · 预计 {totalSeconds.toFixed(1)} 秒</div>` 与进度条 `data-testid="response-progress"`（宽度动画；`reduceMotion||quickMode` 时静态、无动画；时长来自 `waiting.totalSeconds` 不缩短）；禁用输入区/动作条/编辑器/发送/提交/撤回/工具执行/记忆/聚焦执行（`aria-disabled` 或 disabled 属性）；`Preference` 等可保留；完成后焦点回到输入区/动作起点（`data-testid="composer-input"` 或当前动作编辑器首个控件；`useEffect` 监听 `waiting` 由 true→false 或操作结束时调用 focus）。
  - 提交：顶栏“提交”二次确认（`submit-hint`/确认提交/取消），确认调用 `onAction({kind:'submit'})`（即时无等待）。
  - 结果弹层：当 `game.settlement` 且 `view.result` 存在时渲染 `ResultOverlay`（传入 `settlement`、`capabilityLabel`、既有 debrief/habit/rescue/retry/next/exit 回调）；重试/下一关/回大厅/应急/放弃按 `WorkbenchActions` 回调。
  - 概念卡/动画浮层/帮助/详细模式：保留现有 `ConceptCard`/`GameAnimationModal`/`ShortcutHelp`/`ModalDialog` 逻辑与入口（“概念”“推理动画”按钮，自动浮层规则沿用现有 GameScreen：首次挂载判定一次、quickMode/已结算不弹；关闭动画后 `markEpisodeSeen`/`markGameAnimationSeen` 并调用 `actions.onAnimationSeen()`；强制概念卡 `forcedConcept` 与动画排队逻辑保持）；`onConceptSeen` 回调；`useKeyboard` 保留 1–5/Alt+1/2/Alt+D/u/s/?/Esc/t，等待/准备/弹窗打开时相应禁用（动作/提交/撤回在等待或准备阶段禁用）。
  - 硬约束：永久 `main` 唯一 landmark；左右列为 `aside`/section；所有关键控件原生按钮/checkbox；无正 tabindex；`prefers-reduced-motion`/quickMode 不改变等待时长；不直接展示未读/未聚焦正文；文件区不出现 SlotCard 的 body。

### 6.3 `ResultOverlay` 新增呈现接口（t5）

```ts
export interface ResultOverlayProps {
  // ...既有 props 不变
  settlement?: ResultSettlementView | null;
  capabilityLabel?: string | null;
}
```
- 未传 `settlement` 时保持旧渲染（现有组件测试继续通过）；传入时在“本局结果”页签加入结算区块：
  - 区块 `data-testid="result-settlement"`，状态 `data-testid="result-settlement-status"` 显示 `statusLabel`（必须来自 `SETTLEMENT_STATUS`：`已结算 · 用户已充值` / `未合格 · 本关不结算` / `练习模式 · 不结算 Token`）。
  - 满意度 `data-testid="result-satisfaction"`（如 `用户满意度 83 / 100`）；构成明细 `data-testid="satisfaction-breakdown"` 含子项 `data-testid="sat-success" | "sat-steps" | "sat-latency" | "sat-intelligence" | "sat-quality"`，并展示输入口径：步数/上限/par、平均响应秒、智力 n/13、trust/risk、幻觉数、未核验语句数（去重每陈述封顶 3）、fatalIndicator 0/1。
  - Token 行：本关已用 `result-tokens-spent`、建议预算 `result-suggested-budget`、节余 `result-leftover`、用户充值 `result-recharge`、下一关起始余额 `result-next-wallet`；`null` 一律显示 `—`（主线失败/练习不伪装已充值/已结转）。
  - 成长 `data-testid="result-growth"`（仅 settled）：上下文容量前后/新解锁工具标签/解锁下一关；无则显示不结算文案或不渲染。
  - 能力标签 `data-testid="result-capability"`（有 `capabilityLabel` 时）。

### 6.4 `ToolJsonEditor` 改造（t5）

```ts
export interface ToolJsonEditorProps {
  /** 可选工具 specs（运行阶段=已挂载工具；准备阶段不会渲染可执行编辑器） */
  tools: ToolSpec[];
  toolId: ToolId | null;
  onToolChange: (id: ToolId) => void;
  argsText: string;
  onArgsTextChange: (text: string) => void;
  onExecute: () => void;
  history: ToolCallRecord[];
  disabled: boolean;
  disabledReason?: string | null;
}
export function toolExampleText(spec: ToolSpec | null): string;
```
- 只渲染 `tools` 中的页签（不再显示未挂载/本关不支持工具）；每页签显示工具名、Token 成本、预计响应秒（`TOOL_RESPONSE_SECONDS`）；子 Agent 页签带 `子 Agent` 标记；`tools.length===0` 显示“本局没有挂载工具”且执行禁用；保留 JSON schema/错误行高亮/示例/历史回填；保留 `data-testid="tool-json-editor"`、`tool-tab-{id}`、`tool-params`、`tool-args`、`tool-error`、`tool-parse-ok`、`tool-history-*`、`json-syntax`、`json-error-line`、`json-line-ok` 等；`disabledReason` 显示在按钮/状态区。

### 6.5 屏幕辅助呈现（t5）

- `LevelSelectScreen`：节点显示 `LEVELS[id].capability.label`（如 `能力测试：幻觉抑制 / 接地`）并保留 `data-testid="best-{id}"`；新增可选 props `profileSummary?: { tokenWallet: number; intelligence: number; lastSatisfaction: number | null } | null`（缺省不渲染摘要，旧测试不受影响）；保留原有节点/锁定/沙盒/专家/短训/今日挑战按钮。
- `TitleScreen`：新增可选 `profileSummary`（同上），展示 Token 余额/智力/上次满意度；显示 `能力测试：${LEVELS['level-1'].capability.label}` 或可选 `capabilityLabel`；保留原有入口/重置/切换/重看开场/统计按钮与文本。
- 样式（`src/styles/layout.css`、`components.css` 追加，全部使用工作台前缀/`.game-layout` 相关选择器）：三栏 `grid-template-columns: minmax(220px, 20%) minmax(0, 1fr) minmax(220px, 22%)`（或等价）+ 底部全宽属性区；1024–1279px 仍保持三栏可读（侧栏内部滚动，允许窄屏调整列宽），≥1024 不隐藏工具区；侧栏 `overflow-y:auto; min-height:0;` 不挤压聊天；小于 1024 沿用现有 viewport-warning。禁用 `color-mix(`、`:has(`、`@container`、`oklch(`、`light-dark(`；保留 `tests/ui/styles.test.tsx` 断言的既有规则（scrollbar、backdrop-filter、reduce-motion 等）；新增 reduce-motion 对 `response-progress` 静态化；新增工作台样式测试（结构/CSS 关键字/无横向溢出策略）。

## 7. 集成数据流（t6，`src/App.tsx`、`src/ui/screens/GameScreen.tsx`、`src/ui/workbench/adapter.ts`）

### 7.1 模式/起始 Token/挂载权限判定（App）

对当前关卡 `level` 与 `playMode`：
- `isStaticMainline = playMode.kind === 'standard' && !sandboxLevel && activeLevelId` 是静态主线关；
- `campaignPending = isStaticMainline && !isLevelCleared(save.progress, activeLevelId)`（`progress.best[id]?.stars >= 1` 才视为已通关）；
- `toolAccess: ToolAccessMode = campaignPending ? 'campaign' : 'practice'`（标准模式重玩已通关关=练习；沙盒/今日/专家/短训=练习）；
- `tokenLimit = campaignPending ? save.profile.tokenWallet : level.resources.tokenBudget`（建议预算临时上限）；
- `playerContextCapacity = contextCapacity(save.progress)`；`reasoningSpeed = REASONING_SPEED`；`intelligence = intelligenceOf(save.progress)`（读取动画已看标记与 `progress.seenConceptCards`；App 维护 `seenVersion` state，`onAnimationSeen`/`onConceptSeen`/返回动画屏/重置后触发重渲染重新计算）；
- 模式标签：专家改为 `专家 · 无建议 / 禁撤回`（不再显示 6 格）；`expertMode` 不再压容量；`quickMode/reduceMotion` 仅影响呈现与动效，不改变等待时长、Token、满意度。
- 可用工具：`mountableTools(level, save.progress, toolAccess)`；准备阶段初始 `mountedTools=[]`；重试/重新进入 prep 可重挂。

### 7.2 `GameScreen` 容器拆分与准备/开始

- `GameScreen`（t6 改造）从 App 接收：`level`、`levelId`/`playMode` 信息、`modeLabel`、`toolAccess`、`tokenLimit`、`profile`、`progress`、`intelligence`、`contextCapacity`、`reasoningSpeed`、`prefs`（detailMode/quickMode/reduceMotion/llmAssist）、`forcedConcept`、`seriesUnlockedCount`、habit props、**始终提供的 `onRetry`**、`onNext`、`onExit`、`onResult`、`onResultDecision`、`onStateChange`、`initialState`、`onConceptSeen`、`onAnimationSeen`、`resultSettlement`（App 计算的当前结果结算展示）、`sandbox` 等。
- 容器内部区分 prep / playing（或拆 `PrepWorkbench` + `GameSession` 子组件）：
  - 非 `initialState` 时先进入 `prep`，不调用 `createGame`、不写 `run`、不扣 Token；本地 `mountedTools` 由 `onToggleMount` 用 `toggleMountTool` 更新（不可挂载/超容拒绝并保持原 loadout）；VM 的 `prep` 用 `validateMountLoadout` + `toolLibrary` + `level`/`progress`/`profile` 生成；`initialSlots` 由 `level.initialSlots` 映射为 `SlotView`（`body=null`、`trust='unknown'` 或未揭示状态、`focused=false`、`preview` 用现有 preview；仅展示安全 preview）。
  - `onStartMission`：`validateMountLoadout` 必须 `ok`；计算 `dynamicCapacity = validation.dynamicCapacity`；`createGame(level, { mountedTools, tokenLimit, contextCapacity: dynamicCapacity, expert: expertMode })`；进入 playing；`onStateChange` 首次写 run（标准模式标准/重玩持久化，现有规则；sandbox/daily/expert/drill 不落 run）。
  - `initialState`（继续上次）：直接进入 playing，使用存档 `state.mountedTools`/`tokenLimit`，不再 prep；`toolAccess` 由 App 当前 progress 推导（如首次通关已结算则 run 已被清空不会恢复）。
  - `onResultRetry`：若 App 提供 `onRetry` 则调用 `onResultDecision('retry')` 后 `onRetry()`（App 重新挂载 GameScreen → 回 prep）；无 `onRetry` 回退本地回 prep。首次合格通关后 App 的 retry 重新进入同一关时 `progress` 已记录合格 → `toolAccess` 自动变 `practice`，`tokenLimit=level.resources.tokenBudget`；失败主线 retry 仍 `campaign`，`tokenLimit=profile.tokenWallet` 不变。
  - `onResultNext`：`onResultDecision('next')` 后 `onNext?.()`；`onResultExit`：`onResultDecision('exit')` 后 `onExit()`；`onExitGame`：直接 `onExit()`（等待中退出由卸载取消计时）；`onResultRescue`：`onResultDecision('rescue')` 后 `game.rescue()`；`onResultDeclineRescue`：`onResultDecision('decline')`（Workbench 本地隐藏救援入口）。
  - `onCommitHabit` 传递 App；`onConceptSeen`/`onAnimationSeen` 通知 App；Workbench 内概念卡/动画浮层/帮助/确认弹窗本地状态保留。

### 7.3 真实等待状态机（GameSession）

```ts
type PendingWait = { seq: number; action: Action; view: WaitingView };
```
- `onAction(action): boolean`：
  1. `if (waiting || state.status==='ended' || userTurnPending) return false;`
  2. `isDelayedAction(action)` 为 false（focus/memory/submit）：直接 `const r = game.act(action); return r.ok;`（拒绝时 useGame 记录 toast/事件，`RejectionToast` 由 VM 展示）。
  3. 延迟动作先做前置校验：`const code = canApply(state, action);`
     - 若 `code !== null`：立即 `game.act(action)` 记录 `action_rejected` 事件与 toast（不进入等待、不计 response stats、不扣费）；返回 `false`（草稿保留）。
     - 若 `code === null`：`const baseSeconds = responseBaseSecondsForAction(action); const totalSeconds = baseSeconds / reasoningSpeed;` 生成 `WaitingView`（label：speak=`说话`、think=`思考`、tool=`调用工具 · ${TOOL_LABELS[tool]}`、`toolId`）；`setWaiting`；`window.setTimeout(() => { if (seq!==seqRef.current || !mounted) return; setWaiting(null); gameRef.current.act(action); }, totalSeconds*1000)`；`seqRef` 自增；返回 `true`。
  4. 定时器卸载/切换关卡/重试/退出清理：`useEffect` cleanup `clearTimeout(timerRef.current); seqRef.current += 1;`；取消时不调用 `act`、不扣费、不计步、不改 `GameState`。
  5. 等待期间 `GameState` 不变（不写入 response stats 直到定时器完成应用动作）；`waiting` 状态使 Workbench 锁定输入区/动作/提交/撤回/工具与记忆操作；完成后才产生用户轮/效果卡/事件。
  6. 等待时长必须由 `responseBaseSecondsForAction / reasoningSpeed` 决定；`reduceMotion`/`quickMode` 只让 Workbench 的进度呈现静态化，不缩短 `setTimeout`；测试用 `vi.useFakeTimers()`/`advanceTimersByTime` 覆盖 speak 0.6s/think 0.9s/tool 表/子 Agent 3.0s。
- `onStateChange` effect 在 `GameSession` 内、`onResult` effect 之前声明，保证首次合格通关时先写 run 再被结算覆盖为 `run:null`；或 App `handleStateChange` 在已结算结果情况下不覆盖（以最终 `run:null`、一次结算为准）。
- `onResult` effect：`view.result` 出现且 `resultSent.current !== view.result` 时置 ref 并调用 `props.onResult(view.result, state)`（保持只通知一次；重复渲染不重复结算）。

### 7.4 主线首次合格通关立即结算（App 改造 builder-check 1）

`App.handleResult(result, state)`：
1. 计算 `scope`（沿用 mainline/daily/sandbox/expert/drill 的现有分类；专家/短训直接返回但需生成展示结算）与 `campaign` 判定（`playMode.kind==='standard' && !sandboxLevel && levelId` 且 `isLevelCleared(progress, levelId)` 为 false 时为 campaign 尝试）。
2. **campaign 尝试**：
   - 调用 `settleCampaignClear({ progress, profile, levelId, state, result, intelligence: intelligenceOf(progress), reasoningSpeed: REASONING_SPEED, now })`；
   - 若 `outcome.settled === true`：
     - `persist({ ...current, savedAt: now, progress: outcome.progress, profile: outcome.profile, run: null })`（单次 `saveGame` 原子写；同步更新 `saveRef`）；
     - 记录 `settledRunIdRef.current = state.runId`（内存防同 run 重复结算）；
     - `setResultSettlement(buildSettlementView(outcome))`（读取已持久化的 `outcome.profile/progress` 值：satisfaction/lastSatisfaction、nextWallet、leftover、recharge、growth、statusLabel=`已结算 · 用户已充值`）；
     - `pendingResultRef.current = null`（不再由决策触发 `recordResult`）；返回。
   - 若 `outcome.reason === 'not_qualified'`（失败或 `stars<1`）：
     - 不写 `profile`、不改钱包；`setResultSettlement(buildFailedOrPracticeView(...))`：主线未合格 → `statusLabel='未合格 · 本关不结算'`，`recharge=null`、`nextWallet=null`、`leftover=null`、`growth=null`；满意度/构成由 `computeSatisfactionFromState` 计算；
     - 保留现有 `pendingResultRef`（失败结算仍按现有流程在决策时写 habitHistory、不写 best、不清错误；`onStateChange` 仍保存 run 以支持刷新后救援）；`handleResultDecision` 中不得改 `profile`。
   - 若 `outcome.reason === 'already_cleared'`（理论防御）：不结算，按练习展示。
3. **非 campaign（标准重玩已通关、沙盒、每日、专家、短训）**：
   - 不写 `profile`；调用 `computeSatisfactionFromState` 生成 `practice` 展示（`statusLabel='练习模式 · 不结算 Token'`，`recharge/nextWallet/leftover/growth=null`；满意度/构成仍展示；`walletBalance=profile.tokenWallet`）；
   - 现有 pending 决策/进度写入规则保持不变（标准重玩仍按现有 best/habitHistory 规则在决策时写 progress；沙盒/每日保持现有；专家/短训不写 progress）；任何路径都不得触发首次结算/写 profile。
4. `handleResultDecision(decision)`：
   - 对已立即结算的 campaign 首次合格（`pendingResultRef.current===null` 且 `settledRunIdRef` 匹配）：'next'/'exit'/'retry' **不再写 progress/profile**（已保存）；'retry' 仅用于触发 App `onRetry`（重新进入 prep）；'next' 使用已保存的解锁/钱包；'exit' 回大厅保持已保存；救援不适用于合格通过。
   - 对 campaign 失败：保持现有决策行为（rescue/decline/retry/exit 在决策时写 habitHistory/清 run；不写 profile）；'retry' 重新进入同一关仍为 campaign（progress 无合格记录），`tokenLimit=profile.tokenWallet` 不变。
   - 对标准重玩/沙盒/每日：保持现有决策规则；始终不写 profile。
   - 对专家/短训：现有 early return；结果面板展示 practice 结算，不写进度/档案。
5. `startLevel`/`startSandbox`/`startDaily`/`startExpert`/`startDrill`/`continueRun`/`resetSave` 时清空当前 `resultSettlement`（避免串关）；`resetSave` 同时清除动画已看标记、进度、run、profile 回默认，`resultSettlement=null`。
6. `resultSettlement` 通过 props 传给 GameScreen，再映射进 Workbench VM `game.settlement`；结果面板所有数字来自 `outcome`/已更新 `saveRef.current`，不得由 UI 重新计算/重新发放。
7. `onRetry` 为所有模式提供：标准主线（含首次通关后/失败）→ 重新进入同一关标准准备阶段（`startLevel(activeLevelId)`）；沙盒→`startSandbox`；每日→`startDaily`；专家→`startExpert(activeLevelId)`；短训→`startDrill(scenario)`；均递增 `gameKey` 重新挂载 GameScreen 到 prep。
8. 幂等测试要求：结果产生后立即 `readSave()` 已含更新后的 `progress.best[levelId]`（stars≥1）、`progress.unlocked`、`profile.tokenWallet=leftover+recharge`、`profile.lastSatisfaction=satisfaction`、`run=null`；重复触发 `onResult`/重复点击“继续/下一关”/重渲染不再次加钱（钱包不变、best 不被重复/错误覆盖）；刷新页面后从存档读到的 `profile.tokenWallet`/`lastSatisfaction` 保持且 `run=null`；首次合格后点重试 → 准备阶段与运行使用 `tokenLimit=level.resources.tokenBudget`（`state.resources.tokenLimit` 等于建议预算）且钱包不变；失败重试 → `state.resources.tokenLimit` 仍等于 `profile.tokenWallet` 且钱包不变；标准重玩/沙盒/每日/专家/短训结束不写 profile（`toEqual` 前后一致）。

### 7.5 App→Workbench VM 适配（t6 `src/ui/workbench/adapter.ts`）

导出纯函数（供 t6 测试与 GameScreen 使用）：
```ts
export function missionCodeOf(level: LevelDefinition): string;
export function buildPlayerAttributes(input: {
  progress: Progress; profile: PlayerProfile; state?: Pick<GameState,'resources'|'context'|'mountedTools'|'step'> | null;
  contextCapacity: number; intelligence: number; reasoningSpeed: number;
  level: LevelDefinition; mountedTools: ToolId[]; phase: 'prep'|'playing';
}): PlayerAttributesView;
  // contextUsed = mountedCount + (phase prep ? level.initialSlots.length : state.context.slots.length)
  // dynamicCapacity = phase prep ? max(0, capacity - mountedCount) : state.context.capacity
  // tokensAvailable = phase prep ? tokenLimit : max(0, tokenLimit - tokensSpent)
export function buildToolLibraryView(input: {
  level: LevelDefinition; progress: Progress; mode: ToolAccessMode; mountedTools: ToolId[];
}): WorkbenchToolEntry[];
export function deriveFileCards(input: {
  level: LevelDefinition; // 内部用 workspaceFilesForLevel(level)
  progress: Progress; mode: ToolAccessMode;
  state: GameState | null; // prep 传 null
  mountedTools: ToolId[];
  phase: 'prep' | 'playing';
}): FileCardView[];
export function buildPrepView(input: {...}): PrepView;
export function buildSettlementView(input:
  | { kind: 'campaign-settled'; outcome: CampaignClearOutcome; level: LevelDefinition; nextLevelLabel?: string }
  | { kind: 'campaign-failed'; breakdown: SatisfactionBreakdown; state: GameState; profile: PlayerProfile; level: LevelDefinition }
  | { kind: 'practice'; breakdown: SatisfactionBreakdown; state: GameState; profile: PlayerProfile; level: LevelDefinition }
): ResultSettlementView;
```
- `buildSettlementView` 的状态标签严格用 `SETTLEMENT_STATUS`；`campaign-failed`/`practice` 的 `breakdown` 由 `computeSatisfactionFromState` 生成；`campaign-settled` 的 `breakdown = outcome.satisfaction`、`satisfaction=outcome.satisfaction.satisfaction`、`walletBalance=outcome.profile.tokenWallet`、`lastSatisfaction` 等取 outcome；`newTools` 转 `TOOL_LABELS` 展示、`nextLevelUnlocked` 用 `nextLevelLabel`；失败/练习 `leftover/recharge/nextWallet/growth=null`。
- `toolLibrary` 映射 `lockedReason` 与 `responseSeconds`；`files` 按 §5.3 状态规则；`deriveFileCards` 不得返回 body/preview。

### 7.6 测试基建与旧测试迁移（t6）

- `tests/helpers/appHarness.tsx`：`seedSave` 支持 `profile?: Partial<PlayerProfile>`；`enterLevelFromMap`/`start...` 适配准备阶段：导航 → 概念关闭 → 在 prep 按需挂载工具（默认挂载本关全部可挂载工具以兼容旧流程；挂载测试显式指定 0/部分工具）→ 点击“开始任务”；新增 `startMissionWithTools(tools)`、`mountTools`、`readSave().profile` 帮助；`performAction` 在完成动作后若出现等待状态，测试用 fake timers 推进（见下）。
- 需要等待动作的 UI 测试（如 `chatFlow`、`keyboard`、`undo`、`appFlows`、`workbenchIntegration`）使用 `vi.useFakeTimers()`（至少 fake `setTimeout`/`clearTimeout`；userEvent 用 `advanceTimers: vi.advanceTimersByTime` 或改用 fireEvent），通过 `act(() => vi.advanceTimersByTime(waitMs))` 完成等待；组合时 `afterEach vi.useRealTimers()`。仅执行 focus/memory/submit 的旧测试可保持真实计时。
- 旧测试按新契约重写：`tests/ui/GameScreen.test.tsx`（新布局/准备/等待/五动作）、`hud.test.tsx`（移除旧遥测/三栏断言，改为工作台/属性区/能力标签）、`keyboard.test.tsx`（新焦点/锁定/等待禁用）、`a11y.test.tsx`（唯一 main、aria-live 响应中、焦点归还、结果弹层结算）、`chatFlow.test.tsx`（等待后效果卡）、`appFlows.test.tsx`（立即结算、失败重试、重玩/沙盒/每日/专家/短训不结算、rescue 流程、quickMode）、`saveRoundTrip.test.tsx`（v3、run 恢复含 mounting/tokenLimit、v1 迁移提示、重置清 profile/动画标记）、`playthrough.test.tsx`、`ResultOverlay.test.tsx`（新增结算显示与 dash）、`useGameRace.test.tsx`（异步用户轮仍被阻止/undo 取消）、`effectWindow.test.tsx`、`undo.test.tsx`、`detailMode.test.tsx`、`habit.test.tsx`、`memory.test.tsx`（tokenLimit 设置）等。测试数量可增减，不得用永真断言替代行为覆盖。
- 新增 t6 测试文件建议：`tests/ui/workbenchIntegration.test.tsx`（准备/挂载/超容/0 工具/未挂载拒绝/真实等待状态机锁定与取消/reduced/quick 不缩短）、`tests/ui/workbenchSettlement.test.tsx`（首次合格立即保存、重复/刷新不双发、重试练习、失败重试钱包不变、练习不写、结果面板显示已保存值/failed/practice 文案与“—”）、`tests/ui/workbenchAdapter.test.ts`（文件卡状态/不泄露正文、工具库映射、结算视图、智力/属性）、`tests/ui/workbenchModeRules.test.tsx`（专家无 6 格、重玩练习、每日/沙盒/短训、动画已看→智力刷新、能力标签显示）。具体文件名可在报告中调整，但覆盖项必须齐全。

### 7.7 关键 data-testid / 文案清单（t5/t6/t7 共用）

| 区域 | testid / 文案 |
|---|---|
| 根/阶段 | `workbench`、`data-phase="prep|playing"`、`data-reduce-motion`；`workbench-topbar`、`mode-label`、`capability-label`（含“能力测试：…”）、`detail-toggle`、`undo-button`、`submit-button`、`submit-hint`、`confirm-submit`（确认提交按钮）、`help-button` |
| 布局 landmark | `workbench-left`（aside，`aria-label="文件与上下文"`）、`workbench-center`（唯一 `<main>`）、`tools-panel`（aside，`aria-label="工具"`）、`footer`/`attribute-bar`（`aria-label="属性"`） |
| 文件区 | `files-panel`、`file-card-{id}`、`data-status`、`file-read-{id}`（按钮）、`file-status-{id}`；无未读正文 |
| 上下文 | `slot-bay`、`slot-count`、`slot-{id}`、`mounted-tool-card-{toolId}`、`memory-panel`、`memory-toggle` |
| 聊天/输入 | `chat`、`chat-player`/`chat-user`/`chat-tool`/`chat-system`、`pipeline-rail`、`effect-window`、`response-pending`（role=status/aria-live=polite，文本含“响应中 · … · 预计 X 秒”）、`response-progress`、`action-deck`（5 tabs）、`tab-speak`/`tab-tool`、`composer-input`（label 对用户说话）、`tool-json-editor`、`tool-tab-{id}`、`tool-args`、`tool-history-*`、`focus-execute`、`think-topic`/`execute-think`、`memory-editor`/压缩与丢弃按钮、`submit` 二次确认 |
| 准备阶段 | `prep-phase`、`mount-toggle-{toolId}`、`prep-capacity`、`prep-capacity-warning`、`prep-token-start`、`prep-speed`、`prep-intelligence`、`start-mission`（文案“开始任务”）、`prep-brief`/`brief` |
| 工具区 | `tools-panel`、`tool-library-item-{toolId}`、`tool-library-locked-{toolId}`、`mounted-tool-{toolId}`、`tool-call-{toolId}`、`tool-library-mode`（准备/只读）、`vector-candidates`、`view-chunk-{chunkId}` |
| 属性区 | `context-usage`、`player-speed`、`player-intelligence`、`player-token`、`player-last-satisfaction`、`resource-bar`、`timeline-drawer` |
| 结算 | `mission-debrief`、`result-settlement`、`result-settlement-status`（精确含 `已结算 · 用户已充值` / `未合格 · 本关不结算` / `练习模式 · 不结算 Token`）、`result-satisfaction`、`satisfaction-breakdown`、`sat-success`/`sat-steps`/`sat-latency`/`sat-intelligence`/`sat-quality`、`result-tokens-spent`、`result-suggested-budget`、`result-leftover`、`result-recharge`、`result-next-wallet`、`result-growth`、`result-capability`、`rescue-button`/`rescue-decline`、`重试`/`回大厅`/`下一关`/`下一轮` |

## 8. 验证命令（每个任务必须先写失败测试，再实现，再跑定向命令；全量由 t6/t7 收口）

通用环境：仓库根 `D:\LLM模拟器`，PowerShell。不新增依赖。受保护文件检查：`git status --short` / `git diff --name-only`。

- t2：`npx vitest run -c vitest.config.ts tests/features/player-profile tests/storage/save.test.ts tests/storage/progress.test.ts --reporter=dot`；`npm run typecheck:client`（报告跨流未集成项）。
- t3：`npx vitest run -c vitest.config.ts tests/engine --reporter=dot`；`npm run typecheck:client`（报告跨流项）。
- t4（t3 完成后）：`npx vitest run -c vitest.config.ts tests/levels tests/engine/levelValidation.test.ts --reporter=dot`；`npm run typecheck:client`。
- t5：`npx vitest run -c vitest.config.ts tests/ui/workbench tests/ui/toolJsonEditor.test.tsx tests/ui/ResultOverlay.test.tsx --reporter=dot`（文件名按实际输出；含新增 workbench*.test.tsx）；`npm run typecheck:client`（报告旧 App 测试接线项，t6 收口）。
- t6：`npm run test:client -- --reporter=dot`；`npm run typecheck:client`；定向 `npx vitest run -c vitest.config.ts tests/ui/workbenchIntegration.test.tsx tests/ui/workbenchSettlement.test.tsx tests/ui/workbenchAdapter.test.ts --reporter=dot`；必要时 `npm run test:server -- --reporter=dot`（确认未影响服务端）。
- t7：`npm run test:client -- --reporter=dot`、`npm run test:server -- --reporter=dot`、`npm run typecheck`、`npm run build`、`git diff --check`；Edge headless/CDP 真实浏览器 QA（1600×1000/1024×768、真实等待计时、准备/挂载、文件区、工具区、子 Agent、满意度/充值/结转、失败重试、练习不结算、动画→智力、既有浮层/编辑上传回归、0 console error/无远程请求）。
- t8：独立复跑关键定向测试与全量门禁 + `git diff`/文件范围检查，写 `review.md`（verdict/findings）。
- t9：修复后复跑 `npm run test:client`、`npm run test:server`、`npm run typecheck`、`npm run build`、`git diff --check` 与必要 QA，写 `final-report.md`/`task-finalize-report.md`。

## 9. 验收映射（AC-WB-01..13 → 主要覆盖任务）

- AC-WB-01 布局：t5 `workbench*.test` + 样式测试；t7 真实浏览器截图/宽度。
- AC-WB-02 文件区：t5 呈现 + t6 `workbenchAdapter`/`workbenchIntegration` 状态/禁读/不泄露；QA。
- AC-WB-03 挂载：t2 `validateMountLoadout` + t3 引擎拒绝 + t5/t6 准备/恢复测试；QA。
- AC-WB-04 上下文/智力/速度：t2 profile + t4 数据 + t5 属性区 + t6 智力刷新；QA。
- AC-WB-05 工具解锁：t2 `unlockedTools`/`toolLibrary` + t4 工具集合 + t6 模式测试；QA。
- AC-WB-06 代码子 Agent：t3 引擎 + t4 规则 + t6 集成测试；QA。
- AC-WB-07 响应等待：t3 responseTime + t5 呈现 + t6 假时钟测试；QA 真实计时。
- AC-WB-08 Token 主线 / AC-WB-09 满意度与充值 / AC-WB-10 存档 v3：t2 纯函数/存档测试 + t6 立即结算幂等/模式/结果展示测试 + QA。
- AC-WB-11 能力关卡：t4 数据 + t5 展示 + t6 集成；QA。
- AC-WB-12 既有功能回归：t5/t6 迁移测试 + 全量门禁 + t7 QA。
- AC-WB-13 文档/QA/审查：t7/t8/t9。
