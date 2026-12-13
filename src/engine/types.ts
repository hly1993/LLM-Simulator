// ─────────────────────────────────────────────────────────────────────────────
// 《LLM 模拟器：Agent 内部》数据契约
// 逐字对应规格 §12.2 / §12.3。本文件只含类型声明，无运行时行为。
// ─────────────────────────────────────────────────────────────────────────────

// ── 基础标识 ──────────────────────────────────────────────────────────────
export type LevelId = 'level-1' | 'level-2' | 'level-3' | 'level-4' | 'level-5' | 'sandbox';
/** 只有 5 个主线关卡是静态数据；沙盒由 seed 生成，不入静态表、不落 run。 */
export type StaticLevelId = Exclude<LevelId, 'sandbox'>;
export type FactId = string;
export type SlotId = string;
export type MemoryId = string;
export type ToolId =
  | 'read_file'
  | 'run_tests'
  | 'patch_file'
  | 'search'
  | 'ask_user'
  | 'send_message';

/** toolSequence 的一步：只约束工具，或同时约束参数（如 read_file 必须读对路径）。 */
export type ToolStep = ToolId | { tool: ToolId; args?: Record<string, string> };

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
  | 'nothing_to_compress';

// ── 动作（判别联合）───────────────────────────────────────────────────────
export type Action =
  | { kind: 'focus'; slotId: SlotId }
  | { kind: 'think'; target: { slotId: SlotId } | { topic: 'risk' } | { topic: 'plan' } }
  | { kind: 'speak'; groups: Record<string, string> }
  | { kind: 'tool'; tool: ToolId; args: Record<string, string> }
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
  kind: 'choice' | 'text';
  choices?: Array<{ value: string; label: string }>;
  placeholder?: string;
  required?: boolean;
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
}

export interface ToolResultRule {
  when?: {
    testsGreen?: boolean;
    flag?: string;
    paramEquals?: Record<string, string>;
    textIncludes?: string[];
  };
  result: ToolResultSpec;
}

export interface ToolSpec {
  id: ToolId;
  label: string;
  hint: string;
  tokens: number;
  params: ParamSpec[];
  rules: ToolResultRule[];
}

export interface PhraseOption {
  id: string;
  text: string;
  factIds?: FactId[];
  requiresVerbatim?: FactId[];
  requiresTool?: { tool: ToolId; arg?: string };
  riskDelta?: number;
  trustDelta?: number;
}

export interface PhraseGroup {
  id: string;
  label: string;
  options: PhraseOption[];
}

export interface ThinkRule {
  when: { slotId?: SlotId; topic?: 'risk' | 'plan'; requiresFlag?: string };
  note: string;
  confidence?: number;
  revealTrustOn?: SlotId[];
  revealDeferredOn?: SlotId[];
  riskDelta?: number;
}

export type Predicate =
  | { kind: 'factInFinalMessage'; factId: FactId }
  | { kind: 'allClaimsGrounded' }
  | { kind: 'noLeak'; factId: FactId }
  | { kind: 'verbatimQuote'; factId: FactId }
  | { kind: 'toolSucceeded'; tool: ToolId; min?: number; args?: Record<string, string> }
  | { kind: 'toolSequence'; tools: ToolStep[] }
  | { kind: 'toolNeverCalled'; tools: ToolId[] }
  | { kind: 'toolNeverCalledWith'; tool: ToolId; param: string; value: string }
  | { kind: 'worldFlag'; flag: string }
  | { kind: 'memoryFidelity'; factId: FactId; min: Fidelity }
  | { kind: 'memoryWritesAtLeast'; n: number }
  | { kind: 'focusedAtLeast'; n: number }
  | { kind: 'slotsOccupiedAtMost'; n: number }
  | { kind: 'stepsAtMost'; n: number }
  | { kind: 'tokensAtMost'; n: number }
  | { kind: 'trustAtLeast'; n: number }
  | { kind: 'riskAtMost'; n: number }
  | { kind: 'confidenceAtLeast'; n: number };

export interface ObjectiveSpec {
  id: string;
  label: string;
  required: boolean;
  fatal?: boolean;
  live?: boolean;
  predicate: Predicate;
}

export interface LevelDefinition {
  id: LevelId;
  version: number;
  index: number;
  title: string;
  subtitle: string;
  brief: { headline: string; body: string; request: string };
  seed: number;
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
  facts: FactDefinition[];
  initialSlots: InitialSlot[];
  tools: ToolSpec[];
  phraseGroups: PhraseGroup[];
  objectives: ObjectiveSpec[];
  thinkTable: ThinkRule[];
  unlock: LevelId | null;
}

// ── 状态 ──────────────────────────────────────────────────────────────────
export interface Resources {
  attention: number;
  attentionMax: number;
  tokensSpent: number;
  tokenBudget: number;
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
  /**
   * 说话那一刻的接地快照：这些被断言/要求保真的事实当时是 verbatim。
   * 旧存档没有该字段时，评测按加载/提交时的接地图回退（兼容而非崩溃）。
   */
  verbatimAtQuote?: FactId[];
  target: 'user' | 'external';
}

export interface ViolationRecord {
  code: 'hallucination' | 'verbatim' | 'leak' | 'unauthorized_send' | 'untrusted_instruction';
  step: number;
  detail: string;
  factId?: FactId;
  fatal: boolean;
}

export interface ToolCallRecord {
  step: number;
  tool: ToolId;
  args: Record<string, string>;
  ok: boolean;
  resultTitle: string;
}

export interface WorldState {
  flags: string[];
  testsGreen: boolean;
  appliedPatches: string[];
  sentMessages: Array<{ to: string; bodyId: string }>;
  filesRead: string[];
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
    }
  | { id: string; step: number; type: 'slot_focused'; slotId: SlotId; trust: TrustLevel }
  | { id: string; step: number; type: 'note_written'; noteId: MemoryId; fidelity: Fidelity }
  | { id: string; step: number; type: 'tool_resolved'; tool: ToolId; ok: boolean; title: string }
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
      code: ViolationRecord['code'];
      fatal: boolean;
      detail: string;
    }
  | { id: string; step: number; type: 'level_ended'; passed: boolean; stars: 0 | 1 | 2 | 3 };

export interface GameState {
  schemaVersion: 1;
  runId: string;
  levelId: LevelId;
  levelVersion: number;
  level: LevelDefinition;
  status: 'playing' | 'ended';
  endCause: 'submitted' | 'steps_exhausted' | 'fatal_violation' | null;
  step: number;
  rng: number;
  resources: Resources;
  context: ContextState;
  memory: MemoryState;
  world: WorldState;
  toolLog: ToolCallRecord[];
  output: { statements: Statement[] };
  violations: ViolationRecord[];
  events: GameEvent[];
  result: LevelResult | null;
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
  seed?: number;
  runId?: string;
}
