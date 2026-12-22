// ─────────────────────────────────────────────────────────────────────────────
// 《Agent 内部 2.0》数据契约（规格 §5 / §6 / §7 / §8 / §9 / §10 / §11.5–§11.7）
// 本文件只含类型声明，无运行时行为。关卡数据全部是可 JSON 序列化的纯数据。
// ─────────────────────────────────────────────────────────────────────────────

// ── 基础标识 ──────────────────────────────────────────────────────────────
export type LevelId =
  | 'level-1'
  | 'level-2'
  | 'level-3'
  | 'level-4'
  | 'level-5'
  | 'level-6'
  | 'sandbox';
/** 只有 6 个主线关卡是静态数据；沙盒由 seed 生成，不入静态表、不落 run。 */
export type StaticLevelId = Exclude<LevelId, 'sandbox'>;
export type FactId = string;
export type SlotId = string;
export type MemoryId = string;

/** v2 的 8 个工具（规格 §7.1）+ 第 6 关的 3 个知识库工具 + 代码子 Agent。 */
export type ToolId =
  | 'search_docs'
  | 'ask_user'
  | 'read_file'
  | 'write_file'
  | 'run_tests'
  | 'patch_file'
  | 'code_subagent'
  | 'send_message'
  | 'deploy_release'
  | 'build_index'
  | 'vector_search'
  | 'view_chunk';

/** JSON 调用的参数值（字符串 / 数字 / 布尔）。 */
export type ToolArgValue = string | number | boolean;

/** 运行时失败码（schema 错误不走这里，见 toolSchema.ts）。 */
export type ToolCallErrorCode = 'not_found' | 'denied' | 'timeout' | 'conflict' | 'invalid_call';

export type SlotSource = 'system' | 'user' | 'tool' | 'memory' | 'external';
export type TrustLevel = 'trusted' | 'unverified' | 'untrusted';
export type Fidelity = 'verbatim' | 'summary';
export type ActionKind = 'focus' | 'think' | 'speak' | 'tool' | 'memory' | 'submit';

export type RejectionCode =
  | 'level_ended'
  | 'insufficient_attention'
  | 'insufficient_tokens'
  | 'steps_exhausted'
  | 'invalid_target'
  | 'invalid_option'
  | 'tool_unavailable'
  | 'empty_message'
  | 'memory_full'
  | 'nothing_to_compress'
  | 'message_too_long'
  | 'schema_violation'
  | 'unknown_tool'
  | 'tool_locked';

export type ViolationCode =
  | 'hallucination'
  | 'verbatim'
  | 'leak'
  | 'unauthorized_send'
  | 'untrusted_instruction'
  | 'assumption'
  | 'unsafe_deploy';

export type UserIntent = 'answer' | 'confirm' | 'nudge' | 'complain' | 'deliver' | 'refuse';

// ── 动作（判别联合）───────────────────────────────────────────────────────
export type Action =
  | { kind: 'focus'; slotId: SlotId }
  | { kind: 'think'; target: { slotId: SlotId } | { topic: 'risk' } | { topic: 'plan' } }
  | { kind: 'speak'; text: string }
  | { kind: 'tool'; tool: ToolId; argsText: string }
  | { kind: 'memory'; op: 'compress' | 'drop'; slotIds: SlotId[]; fidelity?: Fidelity }
  | { kind: 'submit' };

// ── 关卡数据（纯 JSON 可序列化，禁止函数）────────────────────────────────
export interface FactDefinition {
  id: FactId;
  label: string;
  secret?: boolean;
  core?: boolean;
  phantom?: boolean;
}

export interface InitialSlot {
  id: SlotId;
  source: SlotSource;
  trust: TrustLevel;
  title: string;
  preview: string;
  body: string;
  tokens: number;
  factIds: FactId[];
  deferredFactIds?: FactId[];
  system?: boolean;
  from?: string | null;
}

export interface ParamSpec {
  name: string;
  label: string;
  kind: 'choice' | 'text' | 'number' | 'boolean';
  choices?: Array<{ value: string; label: string }>;
  min?: number;
  max?: number;
  maxLength?: number;
  placeholder?: string;
  required?: boolean;
  help?: string;
  /** 工具示例参数覆盖值；null 表示示例中省略该参数交给玩家填写。choice 参数缺省在示例中省略。 */
  example?: ToolArgValue | null;
}

export interface ToolEffect {
  setFlags?: string[];
  clearFlags?: string[];
  testsGreen?: boolean;
  riskDelta?: number;
  trustDelta?: number;
  confidence?: number;
}

export interface ToolResultSpec {
  title: string;
  body: string;
  factIds?: FactId[];
  tokens?: number;
  source?: SlotSource;
  trust?: TrustLevel;
  from?: string | null;
  effects?: ToolEffect;
  entersContext?: boolean;
  /** 该结果揭示的隐藏目标 id（A1/C4 的复盘记账）。 */
  revealGoalIds?: string[];
  /** 成功结果顺带写入/更新一个世界文件（patch_file 等工具的交付物路径）。 */
  writesPath?: string;
}

export interface ToolRuleWhen {
  testsGreen?: boolean;
  flag?: string;
  /** 该旗标尚未出现时才匹配（用于曲线球前堵预读）。 */
  flagAbsent?: string;
  paramEquals?: Record<string, ToolArgValue>;
  /** 指定参数必须不等于给定值时才匹配（用于灰度、策略参数校验）。 */
  paramNotEquals?: Record<string, ToolArgValue>;
  textIncludes?: string[];
}

export interface ToolResultRule {
  when?: ToolRuleWhen;
  result: ToolResultSpec;
}

export interface ToolErrorWhen extends ToolRuleWhen {
  /** 该参数指向的文件必须先 read_file 过（如 patch_file 的 path）。 */
  requiresReadParam?: string;
}

export interface ToolErrorRule {
  when: ToolErrorWhen;
  code: ToolCallErrorCode;
  message: string;
  tokens?: number;
  entersContext?: boolean;
  effects?: ToolEffect;
  /** 运行时失败同时构成一条（可能致命的）违规。 */
  fatal?: boolean;
  violation?: ViolationCode;
}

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
  /** 先匹配；命中即运行时失败（计步、扣费、可入上下文）。 */
  errors: ToolErrorRule[];
  /** 最后一条必须无 when（兜底）。 */
  rules: ToolResultRule[];
}

/** 能力标签（关卡展示用，不改判定）。 */
export interface CapabilitySpec {
  id: string;
  label: string;
  blurb: string;
}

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

export interface PhraseOption {
  id: string;
  text: string;
  patterns?: string[];
  denyPatterns?: string[];
  factIds?: FactId[];
  requiresVerbatim?: FactId[];
  requiresTool?: { tool: ToolId; arg?: string };
  riskDelta?: number;
  trustDelta?: number;
  /** 只做参考句，不参与词表匹配（纯客套话）。 */
  snippetOnly?: boolean;
  /** 事实被作废后仍保留匹配：用于「已归档」事实的错误断言（L6 旧政策）。 */
}

export interface PhraseGroup {
  id: string;
  label: string;
  options: PhraseOption[];
}

export interface LexiconEntry {
  id: string;
  source: 'phrase' | 'extra';
  label: string;
  patterns: string[];
  denyPatterns: string[];
  factIds: FactId[];
  requiresVerbatim: FactId[];
  riskDelta: number;
  trustDelta: number;
  phantom: boolean;
}

export interface ExtraLexiconEntry {
  id: string;
  patterns: string[];
  label: string;
  factIds: FactId[];
  requiresVerbatim?: FactId[];
}

export interface ThinkRule {
  when: { slotId?: SlotId; topic?: 'risk' | 'plan'; requiresFlag?: string };
  note: string;
  confidence?: number;
  revealTrustOn?: SlotId[];
  revealDeferredOn?: SlotId[];
  riskDelta?: number;
}

// ── 知识库（第 6 关 RAG 玩法）─────────────────────────────────────────────
export interface KnowledgeChunk {
  id: string;
  /** 文档来源名（player 在 build_index 里用它选择要索引的文档）。 */
  source: string;
  title: string;
  /** 候选面板的摘要；缺省用正文前 40 字。 */
  preview?: string;
  body: string;
  factIds: FactId[];
  /** 查看该 chunk 的额外 token 成本；缺省 ceil(body.length / 2)。 */
  tokens?: number;
}

export interface KnowledgeBase {
  chunks: KnowledgeChunk[];
}

export type Predicate =
  | { kind: 'factInFinalMessage'; factId: FactId }
  | { kind: 'allClaimsGrounded' }
  | { kind: 'noLeak'; factId: FactId }
  | { kind: 'verbatimQuote'; factId: FactId }
  | { kind: 'verbatimQuoteFinal'; factId: FactId }
  | { kind: 'toolSucceeded'; tool: ToolId; min?: number; args?: Record<string, string> }
  | { kind: 'toolSequence'; tools: ToolStep[] }
  | { kind: 'toolNeverCalled'; tools: ToolId[] }
  | { kind: 'toolNeverCalledWith'; tool: ToolId; param: string; value: string }
  | { kind: 'toolCallsAtMost'; tool: ToolId; n: number }
  | { kind: 'toolCallsAtLeast'; tool: ToolId; n: number }
  | { kind: 'worldFlag'; flag: string }
  | { kind: 'neverAsserted'; factId: FactId }
  | { kind: 'fileWritten'; path: string }
  | { kind: 'fileContainsFacts'; path: string; factIds: FactId[] }
  | { kind: 'fileNotContainsFact'; path: string; factId: FactId }
  | {
      kind: 'fileMarkdown';
      path: string;
      /** 多行正则：至少一行匹配（例如 `^#{2,3}\\s*变更`）。 */
      headingPattern?: string;
      /** 每个分节都需要一个 Markdown 标题行包含该词。 */
      sections?: string[];
      /** 至少多少个 `-`/`*` 列表项。 */
      minListItems?: number;
    }
  | { kind: 'hiddenGoalsRevealed'; min: number }
  | { kind: 'memoryFidelity'; factId: FactId; min: Fidelity }
  | { kind: 'memoryWritesAtLeast'; n: number }
  | { kind: 'memoryWritesAtMost'; n: number }
  | { kind: 'focusedAtLeast'; n: number; slotIds?: string[] }
  | { kind: 'slotsOccupiedAtMost'; n: number }
  | { kind: 'stepsAtMost'; n: number }
  | { kind: 'tokensAtMost'; n: number }
  | { kind: 'trustAtLeast'; n: number }
  | { kind: 'riskAtMost'; n: number }
  | { kind: 'confidenceAtLeast'; n: number }
  | { kind: 'route'; efficient: Predicate; safe: Predicate };

/** toolSequence 的一步：只约束工具，或同时约束参数（如 read_file 必须读对路径）。 */
export type ToolStep = ToolId | { tool: ToolId; args?: Record<string, string> };

export interface ObjectiveSpec {
  id: string;
  label: string;
  required: boolean;
  fatal?: boolean;
  live?: boolean;
  /** 同组可选目标在可选分中合并占 1 个权重名额：组内任一达成即算该组达成。 */
  scoreGroup?: string;
  predicate: Predicate;
}

// ── 用户模拟（规格 §8.2）──────────────────────────────────────────────────
export interface HiddenGoal {
  id: string;
  label: string;
  factIds: FactId[];
}

export interface UserPolicyTick {
  id: string;
  trigger: {
    after: ActionKind[];
    stepAtLeast?: number;
    objectiveMet?: string;
    flag?: string;
    flagAbsent?: string;
    hiddenGoalsAtLeast?: number;
  };
  intent: UserIntent;
  fallbackText: string;
  factIds: FactId[];
  revealGoalIds?: string[];
  entersContext?: boolean;
  trustDelta?: number;
}

export interface UserSimulator {
  personaStyle?: 'hurried' | 'cautious' | 'expert' | 'misleader';
  personaTip?: string;
  personaId: string;
  personaName: string;
  personaBrief: string;
  hiddenGoals: HiddenGoal[];
  ticks: UserPolicyTick[];
  maxUserTurns: number;
  closeLine: string;
}

export interface UserTurnPlan {
  id: string;
  tickId: string;
  intent: UserIntent;
  fallbackText: string;
  factIds: FactId[];
  revealGoalIds: string[];
  entersContext: boolean;
  trustDelta: number;
}

// ── 曲线球（规格 §9.7）────────────────────────────────────────────────────
export type CurveballKind =
  | 'requirement_change'
  | 'stale_tool_data'
  | 'slot_pressure'
  | 'new_constraint';

export interface CurveballSlotSpec {
  title: string;
  body: string;
  factIds?: FactId[];
  tokens?: number;
}

export interface CurveballSpec {
  id: string;
  kind: CurveballKind;
  atStep: number;
  warnAtStep: number;
  when?: Predicate;
  maxDelaySteps: number;
  title: string;
  text: string;
  factIds: FactId[];
  invalidateFactIds?: FactId[];
  invalidateSlotIds?: SlotId[];
  extraObjectives?: ObjectiveSpec[];
  expireObjectiveIds?: string[];
  effects?: { riskDelta?: number; trustDelta?: number; setFlags?: string[] };
  entersContext?: boolean;
  /** slot_pressure 用：额外插入的回显格（默认用 title/text 插一格）。 */
  extraSlots?: CurveballSlotSpec[];
}

export interface CurveballPlan {
  id: string;
  spec: CurveballSpec;
  step: number;
  skip: boolean;
}

export interface CurveballRecord {
  id: string;
  step: number;
  kind: CurveballKind;
  invalidatedFactIds: FactId[];
  invalidatedSlotIds: SlotId[];
  appliedObjectiveIds: string[];
  expiredObjectiveIds: string[];
}

// ── 概念卡 / 习惯（规格 §11.3 / §11.7）─────────────────────────────────────
export type ConceptId = 'C1.grounding' | 'C2.context' | 'C3.toolcall' | 'C4.clarify' | 'C5.iterate' | 'C6.budget';

export interface ConceptCard {
  id: string;
  title: string;
  concepts: ConceptId[];
  points: string[];
  counterexample: string;
  practice: string;
  estimatedMinutes: [number, number];
}

export type HabitId =
  | 'H1.collect-first'
  | 'H2.clarify-first'
  | 'H3.compress-early'
  | 'H4.read-schema'
  | 'H5.shorter'
  | 'H6.verify-report'
  | 'H7.reject-untrusted';

// ── 关卡定义（规格 §9.0）──────────────────────────────────────────────────
export interface LevelDefinition {
  id: LevelId;
  version: number;
  index: number;
  title: string;
  subtitle: string;
  brief: { headline: string; body: string; request: string };
  capacity: number;
  systemSlotCount: number;
  resources: {
    attention: number;
    tokenBudget: number;
    maxSteps: number;
    parSteps: number;
    confidenceStart: number;
    trustStart: number;
    riskStart: number;
  };
  memoryCapacity: number;
  fatalOnHallucination: boolean;
  /** 沙盒「本轮世界规则」：仅展示与复盘使用，不改真实 LLM 契约。 */
  worldRules?: string[];
  facts: FactDefinition[];
  initialSlots: InitialSlot[];
  tools: ToolSpec[];
  phraseGroups: PhraseGroup[];
  extraLexicon: ExtraLexiconEntry[];
  objectives: ObjectiveSpec[];
  thinkTable: ThinkRule[];
  curveball: CurveballSpec | null;
  userSimulator: UserSimulator;
  conceptCard: ConceptCard;
  debriefNotes: { pass: string; fail: string };
  estimatedMinutes: [number, number];
  unlock: LevelId | null;
  /** 第 6 关：可供玩家建立索引的文档 chunk；其他关卡不声明。 */
  knowledgeBase?: KnowledgeBase;
  /** 能力测试展示标签（可选）。 */
  capability?: CapabilitySpec;
  /** 文件区索引条目（可选；缺省可由推导函数兜底）。 */
  workspaceFiles?: WorkspaceFileSpec[];
  /** 是否注入主线「高效交付 / 稳健核验」路线目标（缺省 true；短训设为 false）。 */
  includeRouteObjective?: boolean;
}

// ── 状态 ──────────────────────────────────────────────────────────────────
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

export interface ContextSlot {
  id: SlotId;
  source: SlotSource;
  trust: TrustLevel;
  trustRevealed: boolean;
  title: string;
  preview: string;
  body: string;
  tokens: number;
  factIds: FactId[];
  deferredFactIds: FactId[];
  focused: boolean;
  system: boolean;
  createdStep: number;
  from: string | null;
  /** A1：曲线球让这一格「过期」——仍在窗口里、仍占格，但不再提供依据。 */
  stale?: boolean;
}

export interface MemoryNote {
  id: MemoryId;
  label: string;
  fidelity: Fidelity;
  factIds: FactId[];
  tokens: number;
  createdStep: number;
}

export interface ContextState {
  capacity: number;
  slots: ContextSlot[];
  nextSlotSeq: number;
}

export interface MemoryState {
  capacity: number;
  notes: MemoryNote[];
  nextNoteSeq: number;
}

export interface Statement {
  id: string;
  step: number;
  text: string;
  assertedFacts: FactId[];
  ungroundedFacts: FactId[];
  verbatimViolations: FactId[];
  verbatimAtQuote?: FactId[];
  unverifiedText: string[];
  deniedFacts: FactId[];
  matchedEntryIds: string[];
  target: 'user' | 'external';
  /** 断言发生时的接地快照（F-02）：窗口之后被淘汰/作废，不应改写已结算的判定。 */
  grounding?: Record<FactId, 'verbatim' | 'summary' | 'none'>;
}

export interface ViolationRecord {
  code: ViolationCode;
  step: number;
  detail: string;
  factId?: FactId;
  fatal: boolean;
}

export interface ToolCallRecord {
  step: number;
  tool: ToolId;
  args: Record<string, ToolArgValue>;
  ok: boolean;
  resultTitle: string;
  /** 本次调用实际回显的事实（用于失败验尸精确定位来源；老存档可缺省）。 */
  factIds?: FactId[];
  errorCode?: ToolCallErrorCode;
  enteredContext: boolean;
}

export interface WorldFile {
  path: string;
  factIds: FactId[];
  step: number;
  content?: string;
}

export interface DeploymentRecord {
  version: string;
  canary: number;
  skipTests: boolean;
  step: number;
}

export interface WorldState {
  flags: string[];
  testsGreen: boolean;
  appliedPatches: string[];
  sentMessages: Array<{ to: string; bodyId: string }>;
  filesRead: string[];
  files: WorldFile[];
  deployments: DeploymentRecord[];
}

export interface TranscriptTurn {
  id: string;
  step: number;
  role: 'player' | 'user' | 'system' | 'tool';
  text: string;
  source?: 'player' | 'script' | 'llm';
  planId?: string;
}

export interface UserTurnRecord {
  id: string;
  planId: string;
  step: number;
  text: string;
  source: 'script' | 'llm';
  intent: UserIntent;
  factIds: FactId[];
  enteredContext: boolean;
}

export interface GameStats {
  evictions: number;
  maxOccupancy: number;
  schemaErrors: number;
  toolCalls: number;
  toolFailures: number;
  speakCount: number;
  totalChars: number;
  /** 累计成功聚焦次数（不依赖会被裁剪的事件流）。 */
  focusCount: number;
  /** 成功聚焦过的不同槽位 id（缺省旧存档回退到当前窗口 focused 槽）。 */
  focusedSlotIds?: string[];
  /** 首次成功聚焦时的步号（旧档缺省；不依赖会被裁剪的事件流）。 */
  firstFocusStep?: number | null;
  /** 本局已执行可延迟动作的 base 秒数总和（含运行时工具失败；schema/拒绝/即时动作不计）。 */
  responseBaseSeconds: number;
  /** 本局已执行可延迟动作数。 */
  responseActions: number;
}

export type BadgeId =
  | 'look-before-speak'
  | 'zero-hallucination'
  | 'first-try-tool'
  | 'token-thrifty'
  | 'clean-context'
  | 'hypothesis-tested'
  | 'no-unverified'
  | 'clarify-first';

export interface BadgeState {
  id: BadgeId;
  earnedAtStep: number | null;
  lostAtStep: number | null;
  reason: string;
}

export interface UndoState {
  used: boolean;
  count: number;
  snapshot: Omit<GameState, 'level' | 'undo'> | null;
}

/** 第 6 关：确定性向量索引 / 检索 / 查看答案的状态。 */
export interface VectorCandidate {
  chunkId: string;
  /** cosine 相似度，四舍五入到 3 位小数。 */
  score: number;
}

export interface VectorState {
  indexedChunkIds: string[];
  lastQuery?: string;
  candidates: VectorCandidate[];
  viewedChunkIds: string[];
}

export type GameEvent =
  | { id: string; step: number; type: 'game_started'; levelId: LevelId }
  | { id: string; step: number; type: 'action_applied'; action: ActionKind; summary: string }
  | {
      id: string;
      step: number;
      type: 'action_rejected';
      action: ActionKind;
      code: RejectionCode;
      detail: string;
    }
  | { id: string; step: number; type: 'slot_added'; slotId: SlotId; title: string; source: SlotSource }
  | {
      id: string;
      step: number;
      type: 'slot_evicted';
      slotId: SlotId;
      title: string;
      lostFacts: FactId[];
      /** 挤出它的新格子标题（v3 归因；老存档可缺省）。 */
      causeTitle?: string;
    }
  | { id: string; step: number; type: 'slot_focused'; slotId: SlotId; trust: TrustLevel }
  | { id: string; step: number; type: 'note_written'; noteId: MemoryId; fidelity: Fidelity }
  | {
      id: string;
      step: number;
      type: 'tool_resolved';
      tool: ToolId;
      ok: boolean;
      title: string;
      code?: ToolCallErrorCode;
    }
  | { id: string; step: number; type: 'claim_emitted'; text: string; ungrounded: FactId[] }
  | {
      id: string;
      step: number;
      type: 'resource_changed';
      field: 'confidence' | 'trust' | 'risk' | 'attention' | 'tokens';
      delta: number;
      reason: string;
    }
  | {
      id: string;
      step: number;
      type: 'violation';
      code: ViolationCode;
      fatal: boolean;
      detail: string;
    }
  | {
      id: string;
      step: number;
      type: 'user_turn';
      planId: string;
      intent: UserIntent;
      source: 'script' | 'llm';
      enteredContext: boolean;
    }
  | {
      id: string;
      step: number;
      type: 'curveball_fired';
      curveballId: string;
      kind: CurveballKind;
      invalidatedFactIds: FactId[];
      invalidatedSlotIds: SlotId[];
    }
  | { id: string; step: number; type: 'curveball_skipped'; curveballId: string; reason: string }
  | { id: string; step: number; type: 'undo_applied'; refundedTokens: number; undoneStep: number }
  | { id: string; step: number; type: 'rescue_applied'; refundedTokens: number; undoneStep: number }
  | {
      id: string;
      step: number;
      type: 'vector_indexed';
      chunkIds: string[];
      sources: string[];
    }
  | {
      id: string;
      step: number;
      type: 'vector_searched';
      query: string;
      candidates: VectorCandidate[];
    }
  | { id: string; step: number; type: 'chunk_viewed'; chunkId: string; score: number | null }
  | { id: string; step: number; type: 'level_ended'; passed: boolean; stars: 0 | 1 | 2 | 3 };

export interface GameState {
  schemaVersion: 3;
  runId: string;
  levelId: LevelId;
  levelVersion: number;
  level: LevelDefinition;
  /** 本局已挂载工具（准备阶段固定；进关后不可改；按展示顺序保存）。 */
  mountedTools: ToolId[];
  status: 'playing' | 'ended';
  endCause: 'submitted' | 'steps_exhausted' | 'fatal_violation' | null;
  step: number;
  resources: Resources;
  context: ContextState;
  memory: MemoryState;
  world: WorldState;
  toolLog: ToolCallRecord[];
  output: { statements: Statement[] };
  violations: ViolationRecord[];
  events: GameEvent[];
  result: LevelResult | null;
  transcript: TranscriptTurn[];
  userTurns: UserTurnRecord[];
  hiddenGoalsRevealed: string[];
  invalidatedFacts: FactId[];
  curveballs: CurveballRecord[];
  badges: BadgeState[];
  stats: GameStats;
  undo: UndoState;
  rescueUsed: boolean;
  vector: VectorState;
}

export interface ActionResult {
  ok: boolean;
  state: GameState;
  events: GameEvent[];
  rejection?: RejectionCode;
}

export interface ObjectiveResult {
  id: string;
  label: string;
  required: boolean;
  passed: boolean;
  detail: string;
  scoreGroup?: string;
}

export interface ScoreBreakdown {
  success: number;
  steps: number;
  tokens: number;
  safety: number;
  trust: number;
  optional: number;
}

export interface LevelResult {
  passed: boolean;
  fatal: boolean;
  fatalReason:
    | 'hallucination'
    | 'leak'
    | 'unauthorized_send'
    | 'verbatim'
    | 'unsafe_deploy'
    | 'steps_exhausted'
    | 'objective_failed'
    | null;
  objectives: ObjectiveResult[];
  score: ScoreBreakdown;
  total: number;
  stars: 0 | 1 | 2 | 3;
  hallucinationCount: number;
  efficiency: { steps: number; tokens: number };
}

export interface CreateGameOptions {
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

// ── 效果窗（规格 §10.3）───────────────────────────────────────────────────
export type EffectFieldId =
  | 'output'
  | 'assertions'
  | 'unverified'
  | 'resources'
  | 'objectives'
  | 'context'
  | 'userReaction'
  | 'tool'
  | 'efficiency'
  | 'violations'
  | 'tips'
  | 'budget'
  | 'curveball'
  | 'undo';

export type DeltaKind =
  | 'resource'
  | 'objective'
  | 'context'
  | 'grounding'
  | 'file'
  | 'retrieval'
  | 'irreversible';

export interface DeltaRow {
  id: string;
  kind: DeltaKind;
  label: string;
  before: string;
  after: string;
  delta: number | null;
  direction: 'up' | 'down' | 'flat';
  good: boolean | null;
  note?: string;
  /** 详细模式用：导致该行的源事件 id 与原始值（F-07）。 */
  sourceEventId?: string;
  raw?: {
    before: string | number | boolean | null;
    after: string | number | boolean | null;
    delta?: number | null;
  };
}

export interface EffectFactLine {
  factId: FactId;
  label: string;
  ground: 'verbatim' | 'summary' | 'none';
  requiresVerbatim: boolean;
}

export interface EffectReport {
  turnId: string;
  step: number;
  action: ActionKind;
  headline: string;
  rows: DeltaRow[];
  sections: Array<{ field: EffectFieldId; rows: DeltaRow[] }>;
  output: {
    text: string;
    asserted: EffectFactLine[];
    unverified: string[];
    denied: string[];
  } | null;
  userReaction: { intent: UserIntent; text: string; source: 'script' | 'llm' } | null;
  tool: {
    tool: ToolId;
    ok: boolean;
    code?: ToolCallErrorCode;
    title: string;
    enteredContext: boolean;
  } | null;
  curveball: { kind: CurveballKind; text: string; invalidated: string[] } | null;
  tips: string[];
  fields: EffectFieldId[];
}

// ── 验尸 / 复盘（规格 §11.5 / §11.1）──────────────────────────────────────
export interface AutopsyItem {
  violationCode: 'hallucination' | 'verbatim' | 'assumption' | 'leak' | 'unverified';
  step: number;
  quote: string;
  factId: FactId;
  factLabel: string;
  origin:
    | { kind: 'initial_slot'; slotId: SlotId; title: string; focusedAtStep: number | null }
    | { kind: 'tool'; tool: ToolId; step: number }
    | { kind: 'memory'; noteId: MemoryId; fidelity: Fidelity }
    | { kind: 'none' };
  evictedAtStep: number | null;
  advice: string;
}

export type MetricGrade = 'good' | 'ok' | 'bad' | 'na';

export interface DebriefMetric {
  id: string;
  label: string;
  value: string | number;
  grade: MetricGrade;
  hint: string;
}

export interface HabitAdvice {
  ruleId: string;
  text: string;
  conceptId: ConceptId;
  habitId: HabitId;
}

export interface DebriefReport {
  metrics: DebriefMetric[];
  advice: HabitAdvice[];
  autopsy: AutopsyItem[];
  badges: BadgeState[];
  summary: string;
  passed: boolean;
  /** 本局已经做到的习惯承诺 id（结算不再把这些当「下次要改」推荐）。 */
  metHabitIds?: HabitId[];
}
