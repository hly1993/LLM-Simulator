import type {
  BadgeId,
  GameState,
  HabitId,
  LevelDefinition,
  LevelId,
  StaticLevelId,
  ToolId,
} from '../engine/types';
import type { DrillScenario } from '../engine/modes';
import { BADGE_ORDER } from '../engine/constants';
import { HABITS } from '../levels/habits';
import { normalizeVectorState } from '../engine/vector';
import {
  defaultProfile,
  INITIAL_TOKEN_WALLET,
  type PlayerProfile,
} from '../features/player-profile/profile';
import {
  SAVE_KEY,
  SAVE_MAX_BYTES,
  SAVE_REJECTED_KEY,
  SAVE_REJECTED_RUN_KEY,
  SAVE_V1_BACKUP_KEY,
  SAVE_VERSION,
} from './keys';

export interface Prefs {
  sound: boolean;
  reduceMotion: boolean;
  /** 新：详细模式开关（效果窗全字段） */
  detailMode: boolean;
  /** 新：是否启用真实 LLM 建议/用户台词（false = 纯离线） */
  llmAssist: boolean;
  /** 快速模式：跳过重复引导并精简效果窗。 */
  quickMode: boolean;
}

export interface BestScore {
  total: number;
  stars: 0 | 1 | 2 | 3;
  steps: number;
  tokens: number;
  at: string;
}

export interface HabitCommitment {
  id: HabitId;
  levelId: StaticLevelId;
  at: string;
}

export interface HabitHistoryRecord {
  habitId: HabitId;
  levelId: StaticLevelId;
  achieved: boolean;
  at: string;
}

export interface Progress {
  unlocked: LevelId[];
  best: Partial<Record<StaticLevelId, BestScore>>;
  sandbox: { best: number; runs: number };
  seenIntro: boolean;
  seenConceptCards: string[];
  habit: HabitCommitment | null;
  habitHistory: HabitHistoryRecord[];
  migratedFromV1: boolean;
  /** 跨局徽章收藏：首次获得时间（ISO）。 */
  badges: Partial<Record<BadgeId, string>>;
  /** 专家 / 短训 / 每日的轻量记录。 */
  challenge: {
    expertBest: Partial<Record<StaticLevelId, number>>;
    drillBest: Partial<Record<DrillScenario, number>>;
    drillRuns: Partial<Record<DrillScenario, number>>;
    daily: Array<{ date: string; runs: number; best: number; completed: boolean }>;
    /** 历史累计每日挑战通关天数（不受 daily 明细只留 14 条影响）。 */
    dailyCompleted: number;
  };
}

export interface RunSnapshot {
  runId: string;
  levelId: StaticLevelId;
  levelVersion: number;
  savedAt: string;
  /** 关卡内容指纹：关卡数据变化后旧 run 不再兼容（旧档缺省时容忍）。 */
  levelFingerprint?: string;
  state: Omit<GameState, 'level'>;
}

export interface SaveFile {
  version: 3;
  savedAt: string;
  progress: Progress;
  run: RunSnapshot | null;
  prefs: Prefs;
  profile: PlayerProfile;
}

const STATIC_LEVEL_IDS: StaticLevelId[] = [
  'level-1',
  'level-2',
  'level-3',
  'level-4',
  'level-5',
  'level-6',
];
const LEVEL_IDS: LevelId[] = [...STATIC_LEVEL_IDS, 'sandbox'];
const TOOL_IDS: ToolId[] = [
  'search_docs',
  'ask_user',
  'read_file',
  'write_file',
  'run_tests',
  'patch_file',
  'code_subagent',
  'send_message',
  'deploy_release',
  'build_index',
  'vector_search',
  'view_chunk',
];
const SLOT_SOURCES = ['system', 'user', 'tool', 'memory', 'external'];
const TRUST_LEVELS = ['trusted', 'unverified', 'untrusted'];
const FIDELITIES = ['verbatim', 'summary'];
const ACTION_KINDS = ['focus', 'think', 'speak', 'tool', 'memory', 'submit'];
const USER_INTENTS = ['answer', 'confirm', 'nudge', 'complain', 'deliver', 'refuse'];
const CURVEBALL_KINDS = ['requirement_change', 'stale_tool_data', 'slot_pressure', 'new_constraint'];
const BADGE_IDS: BadgeId[] = [
  'look-before-speak',
  'zero-hallucination',
  'first-try-tool',
  'token-thrifty',
  'clean-context',
  'hypothesis-tested',
  'no-unverified',
  'clarify-first',
];
const HABIT_IDS: HabitId[] = HABITS.map((habit) => habit.id);
const REJECTION_CODES = [
  'level_ended',
  'insufficient_attention',
  'insufficient_tokens',
  'steps_exhausted',
  'invalid_target',
  'invalid_option',
  'tool_unavailable',
  'empty_message',
  'memory_full',
  'nothing_to_compress',
  'message_too_long',
  'schema_violation',
  'unknown_tool',
  'tool_locked',
];
const VIOLATION_CODES = [
  'hallucination',
  'verbatim',
  'leak',
  'unauthorized_send',
  'untrusted_instruction',
  'assumption',
  'unsafe_deploy',
];
const FATAL_REASONS = [
  'hallucination',
  'leak',
  'unauthorized_send',
  'verbatim',
  'unsafe_deploy',
  'steps_exhausted',
  'objective_failed',
];
const EVENT_TYPES = [
  'game_started',
  'action_applied',
  'action_rejected',
  'slot_added',
  'slot_evicted',
  'slot_focused',
  'note_written',
  'tool_resolved',
  'claim_emitted',
  'resource_changed',
  'violation',
  'user_turn',
  'curveball_fired',
  'curveball_skipped',
  'undo_applied',
  'rescue_applied',
  'vector_indexed',
  'vector_searched',
  'chunk_viewed',
  'level_ended',
];

export function emptyProgress(): Progress {
  return {
    unlocked: ['level-1'],
    best: {},
    sandbox: { best: 0, runs: 0 },
    seenIntro: false,
    seenConceptCards: [],
    habit: null,
    habitHistory: [],
    migratedFromV1: false,
    badges: {},
    challenge: { expertBest: {}, drillBest: {}, drillRuns: {}, daily: [], dailyCompleted: 0 },
  };
}

export function defaultPrefs(): Prefs {
  return { sound: false, reduceMotion: false, detailMode: false, llmAssist: true, quickMode: false };
}

export function emptySave(now: string): SaveFile {
  return {
    version: SAVE_VERSION,
    savedAt: now,
    progress: emptyProgress(),
    run: null,
    prefs: defaultPrefs(),
    profile: defaultProfile(),
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string');
}

function isArgValueRecord(value: unknown): value is Record<string, string | number | boolean> {
  if (!isRecord(value)) return false;
  return Object.values(value).every(
    (item) => typeof item === 'string' || typeof item === 'number' || typeof item === 'boolean',
  );
}

function isOneOf(value: unknown, allowed: readonly string[]): value is string {
  return typeof value === 'string' && allowed.includes(value);
}

function isStaticLevelId(value: unknown): value is StaticLevelId {
  return typeof value === 'string' && (STATIC_LEVEL_IDS as readonly string[]).includes(value);
}

function isLevelId(value: unknown): value is LevelId {
  return typeof value === 'string' && (LEVEL_IDS as readonly string[]).includes(value);
}

function isSlotShape(value: unknown): boolean {
  if (!isRecord(value)) return false;
  return (
    typeof value.id === 'string' &&
    isOneOf(value.source, SLOT_SOURCES) &&
    isOneOf(value.trust, TRUST_LEVELS) &&
    typeof value.trustRevealed === 'boolean' &&
    typeof value.title === 'string' &&
    typeof value.preview === 'string' &&
    typeof value.body === 'string' &&
    isNumber(value.tokens) &&
    isStringArray(value.factIds) &&
    isStringArray(value.deferredFactIds) &&
    typeof value.focused === 'boolean' &&
    typeof value.system === 'boolean' &&
    isNumber(value.createdStep) &&
    (value.from === null || typeof value.from === 'string') &&
    (value.stale === undefined || typeof value.stale === 'boolean')
  );
}

function isNoteShape(value: unknown): boolean {
  if (!isRecord(value)) return false;
  return (
    typeof value.id === 'string' &&
    typeof value.label === 'string' &&
    isOneOf(value.fidelity, FIDELITIES) &&
    isStringArray(value.factIds) &&
    isNumber(value.tokens) &&
    isNumber(value.createdStep)
  );
}

function isWorldShape(value: unknown): boolean {
  if (!isRecord(value)) return false;
  if (
    !isStringArray(value.flags) ||
    typeof value.testsGreen !== 'boolean' ||
    !isStringArray(value.appliedPatches) ||
    !Array.isArray(value.sentMessages) ||
    !value.sentMessages.every(
      (message) =>
        isRecord(message) && typeof message.to === 'string' && typeof message.bodyId === 'string',
    ) ||
    !isStringArray(value.filesRead)
  ) {
    return false;
  }
  if (
    !Array.isArray(value.files) ||
    !value.files.every(
      (file) =>
        isRecord(file) &&
        typeof file.path === 'string' &&
        isStringArray(file.factIds) &&
        isNumber(file.step),
    )
  ) {
    return false;
  }
  return (
    Array.isArray(value.deployments) &&
    value.deployments.every(
      (deployment) =>
        isRecord(deployment) &&
        typeof deployment.version === 'string' &&
        isNumber(deployment.canary) &&
        typeof deployment.skipTests === 'boolean' &&
        isNumber(deployment.step),
    )
  );
}

function isToolCallShape(value: unknown): boolean {
  if (!isRecord(value)) return false;
  return (
    isNumber(value.step) &&
    isOneOf(value.tool, TOOL_IDS) &&
    isArgValueRecord(value.args) &&
    typeof value.ok === 'boolean' &&
    typeof value.resultTitle === 'string' &&
    (value.factIds === undefined || isStringArray(value.factIds)) &&
    (value.errorCode === undefined ||
      isOneOf(value.errorCode, ['not_found', 'denied', 'timeout', 'conflict', 'invalid_call'])) &&
    typeof value.enteredContext === 'boolean'
  );
}

function isStatementShape(value: unknown): boolean {
  if (!isRecord(value)) return false;
  return (
    typeof value.id === 'string' &&
    isNumber(value.step) &&
    typeof value.text === 'string' &&
    isStringArray(value.assertedFacts) &&
    isStringArray(value.ungroundedFacts) &&
    isStringArray(value.verbatimViolations) &&
    (value.verbatimAtQuote === undefined || isStringArray(value.verbatimAtQuote)) &&
    (value.grounding === undefined || isGroundingSnapshot(value.grounding)) &&
    isStringArray(value.unverifiedText) &&
    isStringArray(value.deniedFacts) &&
    isStringArray(value.matchedEntryIds) &&
    (value.target === 'user' || value.target === 'external')
  );
}

function isGroundingSnapshot(value: unknown): boolean {
  if (!isRecord(value)) return false;
  return Object.values(value).every(
    (level) => level === 'verbatim' || level === 'summary' || level === 'none',
  );
}

function isViolationShape(value: unknown): boolean {
  if (!isRecord(value)) return false;
  return (
    isOneOf(value.code, VIOLATION_CODES) &&
    isNumber(value.step) &&
    typeof value.detail === 'string' &&
    (value.factId === undefined || typeof value.factId === 'string') &&
    typeof value.fatal === 'boolean'
  );
}

function isResultShape(value: unknown): boolean {
  if (!isRecord(value)) return false;
  if (typeof value.passed !== 'boolean' || typeof value.fatal !== 'boolean') return false;
  if (!(value.fatalReason === null || isOneOf(value.fatalReason, FATAL_REASONS))) return false;
  if (!Array.isArray(value.objectives)) return false;
  for (const objective of value.objectives) {
    if (
      !isRecord(objective) ||
      typeof objective.id !== 'string' ||
      typeof objective.label !== 'string' ||
      typeof objective.required !== 'boolean' ||
      typeof objective.passed !== 'boolean' ||
      typeof objective.detail !== 'string'
    ) {
      return false;
    }
  }
  if (!isRecord(value.score)) return false;
  for (const key of ['success', 'steps', 'tokens', 'safety', 'trust', 'optional']) {
    if (!isNumber(value.score[key])) return false;
  }
  if (!isNumber(value.total)) return false;
  if (typeof value.stars !== 'number' || ![0, 1, 2, 3].includes(value.stars)) return false;
  if (!isNumber(value.hallucinationCount)) return false;
  return (
    isRecord(value.efficiency) &&
    isNumber(value.efficiency.steps) &&
    isNumber(value.efficiency.tokens)
  );
}

function isEventShape(value: unknown): boolean {
  if (!isRecord(value)) return false;
  if (typeof value.id !== 'string' || !isNumber(value.step)) return false;
  if (!isOneOf(value.type, EVENT_TYPES)) return false;
  switch (value.type) {
    case 'game_started':
      return isLevelId(value.levelId);
    case 'action_applied':
      return isOneOf(value.action, ACTION_KINDS) && typeof value.summary === 'string';
    case 'action_rejected':
      return (
        isOneOf(value.action, ACTION_KINDS) &&
        isOneOf(value.code, REJECTION_CODES) &&
        typeof value.detail === 'string'
      );
    case 'slot_added':
      return (
        typeof value.slotId === 'string' &&
        typeof value.title === 'string' &&
        isOneOf(value.source, SLOT_SOURCES)
      );
    case 'slot_evicted':
      return (
        typeof value.slotId === 'string' &&
        typeof value.title === 'string' &&
        isStringArray(value.lostFacts)
      );
    case 'slot_focused':
      return typeof value.slotId === 'string' && isOneOf(value.trust, TRUST_LEVELS);
    case 'note_written':
      return typeof value.noteId === 'string' && isOneOf(value.fidelity, FIDELITIES);
    case 'tool_resolved':
      return (
        isOneOf(value.tool, TOOL_IDS) &&
        typeof value.ok === 'boolean' &&
        typeof value.title === 'string' &&
        (value.code === undefined ||
          isOneOf(value.code, ['not_found', 'denied', 'timeout', 'conflict', 'invalid_call']))
      );
    case 'claim_emitted':
      return typeof value.text === 'string' && isStringArray(value.ungrounded);
    case 'resource_changed':
      return (
        isOneOf(value.field, ['confidence', 'trust', 'risk', 'attention', 'tokens']) &&
        isNumber(value.delta) &&
        typeof value.reason === 'string'
      );
    case 'violation':
      return (
        isOneOf(value.code, VIOLATION_CODES) &&
        typeof value.fatal === 'boolean' &&
        typeof value.detail === 'string'
      );
    case 'user_turn':
      return (
        typeof value.planId === 'string' &&
        isOneOf(value.intent, USER_INTENTS) &&
        (value.source === 'script' || value.source === 'llm') &&
        typeof value.enteredContext === 'boolean'
      );
    case 'curveball_fired':
      return (
        typeof value.curveballId === 'string' &&
        isOneOf(value.kind, CURVEBALL_KINDS) &&
        isStringArray(value.invalidatedFactIds) &&
        isStringArray(value.invalidatedSlotIds)
      );
    case 'curveball_skipped':
      return typeof value.curveballId === 'string' && typeof value.reason === 'string';
    case 'undo_applied':
    case 'rescue_applied':
      return isNumber(value.refundedTokens) && isNumber(value.undoneStep);
    case 'vector_indexed':
      return isStringArray(value.chunkIds) && isStringArray(value.sources);
    case 'vector_searched':
      return (
        typeof value.query === 'string' &&
        Array.isArray(value.candidates) &&
        value.candidates.every(
          (candidate) =>
            isRecord(candidate) &&
            typeof candidate.chunkId === 'string' &&
            isNumber(candidate.score),
        )
      );
    case 'chunk_viewed':
      return (
        typeof value.chunkId === 'string' &&
        (value.score === null || isNumber(value.score))
      );
    case 'level_ended':
      return (
        typeof value.passed === 'boolean' &&
        typeof value.stars === 'number' &&
        [0, 1, 2, 3].includes(value.stars)
      );
    default:
      return false;
  }
}

function isTranscriptShape(value: unknown): boolean {
  if (!isRecord(value)) return false;
  return (
    typeof value.id === 'string' &&
    isNumber(value.step) &&
    isOneOf(value.role, ['player', 'user', 'system', 'tool']) &&
    typeof value.text === 'string' &&
    (value.source === undefined || isOneOf(value.source, ['player', 'script', 'llm'])) &&
    (value.planId === undefined || typeof value.planId === 'string')
  );
}

function isUserTurnShape(value: unknown): boolean {
  if (!isRecord(value)) return false;
  return (
    typeof value.id === 'string' &&
    typeof value.planId === 'string' &&
    isNumber(value.step) &&
    typeof value.text === 'string' &&
    (value.source === 'script' || value.source === 'llm') &&
    isOneOf(value.intent, USER_INTENTS) &&
    isStringArray(value.factIds) &&
    typeof value.enteredContext === 'boolean'
  );
}

function isCurveballRecordShape(value: unknown): boolean {
  if (!isRecord(value)) return false;
  return (
    typeof value.id === 'string' &&
    isNumber(value.step) &&
    isOneOf(value.kind, CURVEBALL_KINDS) &&
    isStringArray(value.invalidatedFactIds) &&
    isStringArray(value.invalidatedSlotIds) &&
    isStringArray(value.appliedObjectiveIds) &&
    isStringArray(value.expiredObjectiveIds)
  );
}

function isBadgeShape(value: unknown): boolean {
  if (!isRecord(value)) return false;
  return (
    isOneOf(value.id, BADGE_IDS) &&
    (value.earnedAtStep === null || isNumber(value.earnedAtStep)) &&
    (value.lostAtStep === null || isNumber(value.lostAtStep)) &&
    typeof value.reason === 'string'
  );
}

function isStatsShape(value: unknown): boolean {
  if (!isRecord(value)) return false;
  const requiredFields = [
    'evictions',
    'maxOccupancy',
    'schemaErrors',
    'toolCalls',
    'toolFailures',
    'speakCount',
    'totalChars',
    'focusCount',
  ];
  if (!requiredFields.every((key) => isNumber(value[key]))) return false;
  // v3 起响应统计是必填字段：缺失/非法按坏 run 处理，不做静默 0 兼容。
  if (
    !(
      isNumber(value.responseBaseSeconds) &&
      value.responseBaseSeconds >= 0 &&
      isNumber(value.responseActions) &&
      value.responseActions >= 0
    )
  ) {
    return false;
  }
  return (
    (value.firstFocusStep === undefined ||
      value.firstFocusStep === null ||
      isNumber(value.firstFocusStep)) &&
    (value.focusedSlotIds === undefined || isStringArray(value.focusedSlotIds))
  );
}

function isMountedToolsShape(value: unknown): value is ToolId[] {
  if (!Array.isArray(value)) return false;
  if (
    !value.every(
      (item) => typeof item === 'string' && (TOOL_IDS as readonly string[]).includes(item),
    )
  ) {
    return false;
  }
  return new Set(value).size === value.length;
}

function isVectorShape(value: unknown): boolean {
  if (!isRecord(value)) return false;
  return (
    isStringArray(value.indexedChunkIds) &&
    (value.lastQuery === undefined || typeof value.lastQuery === 'string') &&
    Array.isArray(value.candidates) &&
    value.candidates.every(
      (candidate) =>
        isRecord(candidate) &&
        typeof candidate.chunkId === 'string' &&
        isNumber(candidate.score),
    ) &&
    isStringArray(value.viewedChunkIds)
  );
}

interface StateCheckOptions {
  requireUndo: boolean;
  depth: number;
}

function isStateFields(state: Record<string, unknown>, options: StateCheckOptions): boolean {
  if (state.schemaVersion !== 3) return false;
  if (typeof state.runId !== 'string') return false;
  if (!isLevelId(state.levelId)) return false;
  if (!isNumber(state.levelVersion)) return false;
  if (!isMountedToolsShape(state.mountedTools)) return false;
  if (state.status !== 'playing' && state.status !== 'ended') return false;
  if (
    !(
      state.endCause === null ||
      state.endCause === 'submitted' ||
      state.endCause === 'steps_exhausted' ||
      state.endCause === 'fatal_violation'
    )
  ) {
    return false;
  }
  if (!isNumber(state.step)) return false;
  if (options.requireUndo && 'level' in state) return false;

  const resources = state.resources;
  if (!isRecord(resources)) return false;
  for (const key of [
    'attention',
    'attentionMax',
    'tokensSpent',
    'tokenBudget',
    'confidence',
    'trust',
    'risk',
  ]) {
    if (!isNumber(resources[key])) return false;
  }
  if (!isNumber(resources.tokenLimit) || resources.tokenLimit < 0) return false;

  const context = state.context;
  if (
    !isRecord(context) ||
    !isNumber(context.capacity) ||
    !isNumber(context.nextSlotSeq) ||
    !Array.isArray(context.slots) ||
    !context.slots.every(isSlotShape)
  ) {
    return false;
  }

  const memory = state.memory;
  if (
    !isRecord(memory) ||
    !isNumber(memory.capacity) ||
    !isNumber(memory.nextNoteSeq) ||
    !Array.isArray(memory.notes) ||
    !memory.notes.every(isNoteShape)
  ) {
    return false;
  }

  if (!isWorldShape(state.world)) return false;
  if (!Array.isArray(state.toolLog) || !state.toolLog.every(isToolCallShape)) return false;

  const output = state.output;
  if (
    !isRecord(output) ||
    !Array.isArray(output.statements) ||
    !output.statements.every(isStatementShape)
  ) {
    return false;
  }
  if (!Array.isArray(state.violations) || !state.violations.every(isViolationShape)) return false;
  if (!Array.isArray(state.events) || !state.events.every(isEventShape)) return false;
  if (state.result !== null && !isResultShape(state.result)) return false;

  if (!Array.isArray(state.transcript) || !state.transcript.every(isTranscriptShape)) return false;
  if (!Array.isArray(state.userTurns) || !state.userTurns.every(isUserTurnShape)) return false;
  if (!isStringArray(state.hiddenGoalsRevealed)) return false;
  if (!isStringArray(state.invalidatedFacts)) return false;
  if (!Array.isArray(state.curveballs) || !state.curveballs.every(isCurveballRecordShape)) {
    return false;
  }
  if (!Array.isArray(state.badges) || !state.badges.every(isBadgeShape)) return false;
  if (!isStatsShape(state.stats)) return false;
  if (typeof state.rescueUsed !== 'boolean') return false;
  if (!isVectorShape(state.vector)) return false;

  const undo = state.undo;
  if (options.requireUndo) {
    if (!isRecord(undo)) return false;
    if (typeof undo.used !== 'boolean' || !isNumber(undo.count)) return false;
    if (undo.snapshot === null) return true;
    if (options.depth > 0) return false;
    return isSnapshotShape(undo.snapshot);
  }
  if ('undo' in state) return false;
  return true;
}

function isSnapshotShape(value: unknown): boolean {
  if (!isRecord(value)) return false;
  if ('level' in value) return false;
  return isStateFields(value, { requireUndo: false, depth: 1 });
}

export function isRunStateShape(state: unknown): state is RunSnapshot['state'] {
  if (!isRecord(state)) return false;
  if ('level' in state) return false;
  return isStateFields(state, { requireUndo: true, depth: 0 });
}

function sanitizeBest(value: unknown): Partial<Record<StaticLevelId, BestScore>> {
  const best: Partial<Record<StaticLevelId, BestScore>> = {};
  if (!isRecord(value)) return best;
  for (const id of STATIC_LEVEL_IDS) {
    const entry = value[id];
    if (!isRecord(entry)) continue;
    if (!isNumber(entry.total) || !isNumber(entry.steps) || !isNumber(entry.tokens)) continue;
    if (typeof entry.stars !== 'number' || ![0, 1, 2, 3].includes(entry.stars)) continue;
    if (typeof entry.at !== 'string') continue;
    best[id] = {
      total: entry.total,
      stars: entry.stars as 0 | 1 | 2 | 3,
      steps: entry.steps,
      tokens: entry.tokens,
      at: entry.at,
    };
  }
  return best;
}

function sanitizeHabit(value: unknown): HabitCommitment | null {
  if (!isRecord(value)) return null;
  if (typeof value.id !== 'string' || !HABIT_IDS.includes(value.id as HabitId)) return null;
  if (!isStaticLevelId(value.levelId)) return null;
  if (typeof value.at !== 'string') return null;
  return { id: value.id as HabitId, levelId: value.levelId, at: value.at };
}

function sanitizeHabitHistory(value: unknown): HabitHistoryRecord[] {
  if (!Array.isArray(value)) return [];
  return value.filter((entry): entry is HabitHistoryRecord => {
    if (!isRecord(entry)) return false;
    return (
      typeof entry.habitId === 'string' &&
      HABIT_IDS.includes(entry.habitId as HabitId) &&
      isStaticLevelId(entry.levelId) &&
      typeof entry.achieved === 'boolean' &&
      typeof entry.at === 'string'
    );
  }).slice(-6);
}

function sanitizeProgress(value: unknown): Progress {
  const base = emptyProgress();
  if (!isRecord(value)) return base;
  const unlocked = Array.isArray(value.unlocked)
    ? (value.unlocked.filter((id): id is LevelId => isLevelId(id)) as LevelId[])
    : base.unlocked;
  const conceptCards = Array.isArray(value.seenConceptCards)
    ? [...new Set(value.seenConceptCards.filter((id): id is string => typeof id === 'string'))]
    : [];
  const sandbox = isRecord(value.sandbox)
    ? {
        best: isNumber(value.sandbox.best) ? value.sandbox.best : 0,
        runs: isNumber(value.sandbox.runs) ? value.sandbox.runs : 0,
      }
    : base.sandbox;
  const badges: Partial<Record<BadgeId, string>> = {};
  if (isRecord(value.badges)) {
    for (const id of BADGE_ORDER) {
      const at = value.badges[id];
      if (typeof at === 'string') badges[id] = at;
    }
  }
  const challenge = sanitizeChallenge(value.challenge);
  return {
    unlocked: unlocked.length > 0 ? unlocked : base.unlocked,
    best: sanitizeBest(value.best),
    sandbox,
    seenIntro: value.seenIntro === true,
    seenConceptCards: conceptCards,
    habit: sanitizeHabit(value.habit),
    habitHistory: sanitizeHabitHistory(value.habitHistory),
    migratedFromV1: value.migratedFromV1 === true,
    badges,
    challenge,
  };
}

function sanitizeChallenge(value: unknown): Progress['challenge'] {
  const empty: NonNullable<Progress['challenge']> = {
    expertBest: {},
    drillBest: {},
    drillRuns: {},
    daily: [],
    dailyCompleted: 0,
  };
  if (!isRecord(value)) return empty;
  const expertBest: Partial<Record<StaticLevelId, number>> = {};
  if (isRecord(value.expertBest)) {
    for (const id of STATIC_LEVEL_IDS) {
      const score = value.expertBest[id];
      if (isNumber(score) && score >= 0) expertBest[id] = score;
    }
  }
  const drillBest: Partial<Record<DrillScenario, number>> = {};
  const drillRuns: Partial<Record<DrillScenario, number>> = {};
  const drills = ['stale', 'eviction', 'schema', 'untrusted'] as const;
  if (isRecord(value.drillBest)) {
    for (const id of drills) {
      const score = value.drillBest[id];
      if (isNumber(score) && score >= 0) drillBest[id] = score;
    }
  }
  if (isRecord(value.drillRuns)) {
    for (const id of drills) {
      const runs = value.drillRuns[id];
      if (isNumber(runs) && runs >= 0) drillRuns[id] = Math.trunc(runs);
    }
  }
  const daily = Array.isArray(value.daily)
    ? value.daily
        .filter(
          (entry): entry is { date: string; runs: number; best: number; completed: boolean } =>
            isRecord(entry) &&
            typeof entry.date === 'string' &&
            isNumber(entry.runs) &&
            isNumber(entry.best),
        )
        .map((entry) => ({
          date: entry.date,
          runs: Math.max(0, Math.trunc(entry.runs)),
          best: Math.max(0, entry.best),
          completed: entry.completed === true,
        }))
        .slice(-14)
    : [];
  const completedInWindow = daily.filter((entry) => entry.completed).length;
  const dailyCompleted =
    isNumber(value.dailyCompleted) && value.dailyCompleted >= 0
      ? Math.max(Math.trunc(value.dailyCompleted), completedInWindow)
      : completedInWindow;
  return { expertBest, drillBest, drillRuns, daily, dailyCompleted };
}

function sanitizePrefs(value: unknown): Prefs {
  const prefs = isRecord(value) ? value : {};
  return {
    sound: prefs.sound === true,
    reduceMotion: prefs.reduceMotion === true,
    detailMode: prefs.detailMode === true,
    llmAssist: prefs.llmAssist !== false,
    quickMode: prefs.quickMode === true,
  };
}

/**
 * 清洗 PlayerProfile：钱包缺失/非有限/负数回退 500；lastSatisfaction 须为 null
 * 或 0..100 的有限数，否则回退 null（非法字段单独回退，合法字段保留）。
 */
export function sanitizeProfile(value: unknown): PlayerProfile {
  if (!isRecord(value)) return defaultProfile();
  const tokenWallet =
    isNumber(value.tokenWallet) && value.tokenWallet >= 0
      ? value.tokenWallet
      : INITIAL_TOKEN_WALLET;
  const lastSatisfaction =
    value.lastSatisfaction === null || value.lastSatisfaction === undefined
      ? null
      : isNumber(value.lastSatisfaction) &&
          value.lastSatisfaction >= 0 &&
          value.lastSatisfaction <= 100
        ? value.lastSatisfaction
        : null;
  return { tokenWallet, lastSatisfaction };
}

/** v1 → v2：备份原档（在 loadSave 里做）、保留 prefs、重置进度、丢弃 run。 */
function migrateV1toV2Record(raw: unknown, now: string): Record<string, unknown> {
  const record = isRecord(raw) ? raw : {};
  return {
    version: 2,
    savedAt: typeof record.savedAt === 'string' ? record.savedAt : now,
    progress: { ...emptyProgress(), migratedFromV1: true },
    run: null,
    prefs: sanitizePrefs(record.prefs),
  };
}

/**
 * v2 → v3：保留 progress（含习惯/概念卡/sandbox 等）与 prefs，初始化 profile；
 * 旧 run 的 GameState 契约（v2）与 v3 不兼容，直接丢弃；不追溯旧关卡充值。
 */
function migrateV2toV3(raw: Record<string, unknown>, now: string): SaveFile {
  return {
    version: SAVE_VERSION,
    savedAt: typeof raw.savedAt === 'string' ? raw.savedAt : now,
    progress: sanitizeProgress(raw.progress),
    run: null,
    prefs: sanitizePrefs(raw.prefs),
    profile: defaultProfile(),
  };
}

function isRescuableEndedState(state: RunSnapshot['state']): boolean {
  return (
    state.status === 'ended' &&
    state.endCause === 'fatal_violation' &&
    !state.rescueUsed &&
    state.undo.snapshot !== null
  );
}

function isPersistableRunState(state: RunSnapshot['state']): boolean {
  if (state.levelId === 'sandbox') return false;
  return state.status === 'playing' || isRescuableEndedState(state);
}

/** 版本白名单 + 结构校验；不合法返回 null（调用方决定是否备份原值）。 */
export function migrateSave(raw: unknown, now: string): SaveFile | null {
  if (!isRecord(raw)) return null;
  if (raw.version === 1) return migrateV2toV3(migrateV1toV2Record(raw, now), now);
  if (raw.version === 2) return migrateV2toV3(raw, now);
  if (raw.version !== 3) return null;

  const run = raw.run;
  let normalizedRun: RunSnapshot | null = null;
  if (run !== undefined && run !== null && isRecord(run)) {
    const state = run.state;
    if (
      isStaticLevelId(run.levelId) &&
      isNumber(run.levelVersion) &&
      isRunStateShape(state) &&
      state.levelId === run.levelId &&
      isPersistableRunState(state)
    ) {
      normalizedRun = {
        runId: typeof run.runId === 'string' ? run.runId : '',
        levelId: run.levelId,
        levelVersion: run.levelVersion,
        savedAt: typeof run.savedAt === 'string' ? run.savedAt : now,
        ...(typeof run.levelFingerprint === 'string' && run.levelFingerprint.length > 0
          ? { levelFingerprint: run.levelFingerprint }
          : {}),
        state,
      };
    }
  }

  return {
    version: 3,
    savedAt: typeof raw.savedAt === 'string' ? raw.savedAt : now,
    progress: sanitizeProgress(raw.progress),
    run: normalizedRun,
    prefs: sanitizePrefs(raw.prefs),
    profile: sanitizeProfile(raw.profile),
  };
}

function writeQuietly(storage: Storage, key: string, raw: string): void {
  try {
    storage.setItem(key, raw);
  } catch {
    // 隐私模式 / 配额不足：静默降级，不影响开局。
  }
}

/** 读取存档；解析或校验失败时备份原值并返回 null（游戏用空存档开局）。 */
export function loadSave(storage: Storage): SaveFile | null {
  let raw: string | null = null;
  try {
    raw = storage.getItem(SAVE_KEY);
  } catch {
    return null;
  }
  if (raw === null) return null;
  if (raw.length > SAVE_MAX_BYTES) {
    writeQuietly(storage, SAVE_REJECTED_KEY, raw);
    return null;
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    writeQuietly(storage, SAVE_REJECTED_KEY, raw);
    return null;
  }
  if (isRecord(parsed) && parsed.version === 1) {
    writeQuietly(storage, SAVE_V1_BACKUP_KEY, raw);
  }
  const migrated = migrateSave(parsed, new Date().toISOString());
  if (!migrated) {
    writeQuietly(storage, SAVE_REJECTED_KEY, raw);
    return null;
  }
  if (
    isRecord(parsed) &&
    parsed.version === 3 &&
    parsed.run !== undefined &&
    parsed.run !== null &&
    migrated.run === null
  ) {
    try {
      writeQuietly(storage, SAVE_REJECTED_RUN_KEY, JSON.stringify(parsed.run));
    } catch {
      // run 内含环或不可序列化字段时放弃备份，仍保留已清洗的 progress/profile。
    }
  }
  return migrated;
}

/** 写入存档；配额 / 隐私模式失败时静默降级到内存态。 */
export function saveGame(storage: Storage, file: SaveFile): void {
  try {
    const raw = JSON.stringify(file);
    if (raw.length > SAVE_MAX_BYTES) return;
    storage.setItem(SAVE_KEY, raw);
  } catch {
    // 忽略写入失败：游戏继续可玩，只是刷新后回到关卡选择。
  }
}

export function clearSave(storage: Storage): void {
  try {
    storage.removeItem(SAVE_KEY);
    storage.removeItem(SAVE_REJECTED_KEY);
  } catch {
    // 忽略
  }
}

/** 关卡数据指纹（FNV-1a）：关卡内容变更后旧 run 失效，避免新关卡定义套用旧进度。 */
function levelFingerprintOf(level: LevelDefinition): string {
  const text = JSON.stringify(level);
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return `lv3-${(hash >>> 0).toString(16).padStart(8, '0')}`;
}

/**
 * 只有 6 个主线关卡能落 run（沙盒由 seed 生成，无法静态复装配）。
 * 进行中的局与「可应急修正的致命结束」允许持久化；其他已结束状态（提交/步数耗尽/已救援）不落盘。
 */
export function canPersistRun(state: GameState): boolean {
  if (state.levelId === 'sandbox') return false;
  if (state.status === 'playing') return true;
  return isRescuableEndedState(state);
}

export function serializeRun(state: GameState, now: string): RunSnapshot {
  if (state.levelId === 'sandbox') {
    throw new Error('sandbox runs are not persisted');
  }
  if (!canPersistRun(state)) {
    throw new Error('run is not persistable');
  }
  const { level, ...rest } = state;
  return {
    runId: state.runId,
    levelId: state.levelId,
    levelVersion: state.levelVersion,
    savedAt: now,
    levelFingerprint: levelFingerprintOf(level),
    state: rest,
  };
}

/** 用当前关卡内容重新装配存档里的状态；版本或内容指纹不一致视为不兼容。 */
export function reviveRun(
  snapshot: RunSnapshot,
  levels: Record<StaticLevelId, LevelDefinition>,
): GameState | null {
  if (!isRecord(snapshot)) return null;
  if (!isStaticLevelId(snapshot.levelId)) return null;
  const level = levels[snapshot.levelId];
  if (!level) return null;
  if (!isNumber(snapshot.levelVersion) || snapshot.levelVersion !== level.version) return null;
  if (
    snapshot.levelFingerprint !== undefined &&
    snapshot.levelFingerprint !== levelFingerprintOf(level)
  ) {
    return null;
  }
  const state = snapshot.state;
  if (!isRunStateShape(state)) return null;
  if (state.levelId !== snapshot.levelId || state.levelVersion !== snapshot.levelVersion) return null;
  if (state.status !== 'playing' && !isRescuableEndedState(state)) return null;
  return {
    ...state,
    level,
    rescueUsed: state.rescueUsed ?? false,
    vector: normalizeVectorState(state.vector),
  };
}
