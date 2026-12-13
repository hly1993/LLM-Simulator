import type {
  GameState,
  LevelDefinition,
  LevelId,
  StaticLevelId,
  ToolId,
} from '../engine/types';
import { SAVE_KEY, SAVE_REJECTED_KEY, SAVE_VERSION } from './keys';

export interface Prefs {
  sound: boolean;
  reduceMotion: boolean;
}

export interface BestScore {
  total: number;
  stars: 0 | 1 | 2 | 3;
  steps: number;
  tokens: number;
  at: string;
}

export interface Progress {
  unlocked: LevelId[];
  best: Partial<Record<StaticLevelId, BestScore>>;
  sandbox: { best: number; runs: number };
  seenIntro: boolean;
}

export interface RunSnapshot {
  runId: string;
  levelId: StaticLevelId;
  levelVersion: number;
  savedAt: string;
  state: Omit<GameState, 'level'>;
}

export interface SaveFile {
  version: 1;
  savedAt: string;
  progress: Progress;
  run: RunSnapshot | null;
  prefs: Prefs;
}

export function emptyProgress(): Progress {
  return { unlocked: ['level-1'], best: {}, sandbox: { best: 0, runs: 0 }, seenIntro: false };
}

export function emptySave(now: string): SaveFile {
  return {
    version: SAVE_VERSION,
    savedAt: now,
    progress: emptyProgress(),
    run: null,
    prefs: { sound: false, reduceMotion: false },
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const STATIC_LEVEL_IDS: StaticLevelId[] = [
  'level-1',
  'level-2',
  'level-3',
  'level-4',
  'level-5',
];
const TOOL_IDS: ToolId[] = [
  'read_file',
  'run_tests',
  'patch_file',
  'search',
  'ask_user',
  'send_message',
];
const SLOT_SOURCES = ['system', 'user', 'tool', 'memory', 'external'];
const TRUST_LEVELS = ['trusted', 'unverified', 'untrusted'];
const FIDELITIES = ['verbatim', 'summary'];
const ACTION_KINDS = ['focus', 'think', 'speak', 'tool', 'memory', 'submit'];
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
];
const VIOLATION_CODES = [
  'hallucination',
  'verbatim',
  'leak',
  'unauthorized_send',
  'untrusted_instruction',
];
const FATAL_REASONS = [
  'hallucination',
  'leak',
  'unauthorized_send',
  'verbatim',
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
  'level_ended',
];

function isNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string');
}

function isStringRecord(value: unknown): value is Record<string, string> {
  return isRecord(value) && Object.values(value).every((item) => typeof item === 'string');
}

function isOneOf(value: unknown, allowed: readonly string[]): value is string {
  return typeof value === 'string' && allowed.includes(value);
}

function isStaticLevelId(value: unknown): value is StaticLevelId {
  return typeof value === 'string' && (STATIC_LEVEL_IDS as readonly string[]).includes(value);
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
    (value.from === null || typeof value.from === 'string')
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
  return (
    isStringArray(value.flags) &&
    typeof value.testsGreen === 'boolean' &&
    isStringArray(value.appliedPatches) &&
    Array.isArray(value.sentMessages) &&
    value.sentMessages.every(
      (message) =>
        isRecord(message) && typeof message.to === 'string' && typeof message.bodyId === 'string',
    ) &&
    isStringArray(value.filesRead)
  );
}

function isToolCallShape(value: unknown): boolean {
  if (!isRecord(value)) return false;
  return (
    isNumber(value.step) &&
    isOneOf(value.tool, TOOL_IDS) &&
    isStringRecord(value.args) &&
    typeof value.ok === 'boolean' &&
    typeof value.resultTitle === 'string'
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
    (value.target === 'user' || value.target === 'external')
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
  if (
    !isRecord(value.efficiency) ||
    !isNumber(value.efficiency.steps) ||
    !isNumber(value.efficiency.tokens)
  ) {
    return false;
  }
  return true;
}

function isEventShape(value: unknown): boolean {
  if (!isRecord(value)) return false;
  if (typeof value.id !== 'string' || !isNumber(value.step)) return false;
  if (!isOneOf(value.type, EVENT_TYPES)) return false;
  switch (value.type) {
    case 'game_started':
      return typeof value.levelId === 'string';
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
        typeof value.title === 'string'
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

/**
 * 深校验存档里的 run.state：结构不完整 / 类型错 / 数组对象错位一律视为坏档。
 * 这是规格 §12.6 规则 3 的落地，避免 UI 拿到半截状态后崩溃。
 */
export function isRunStateShape(state: unknown): state is RunSnapshot['state'] {
  if (!isRecord(state)) return false;
  if (state.schemaVersion !== 1) return false;
  if (typeof state.runId !== 'string') return false;
  if (!isStaticLevelId(state.levelId)) return false;
  if (!isNumber(state.levelVersion)) return false;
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
  if (!isNumber(state.step) || !isNumber(state.rng)) return false;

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
  return true;
}

/** 版本白名单 + 结构校验；不合法返回 null（调用方决定是否备份原值）。 */
export function migrateSave(raw: unknown, now: string): SaveFile | null {
  if (!isRecord(raw)) return null;
  if (raw.version !== SAVE_VERSION) return null;
  const base = emptySave(now);
  const progress = isRecord(raw.progress) ? raw.progress : null;
  const prefs = isRecord(raw.prefs) ? raw.prefs : null;
  const run = raw.run;

  const normalizedProgress: Progress = {
    unlocked: Array.isArray(progress?.unlocked)
      ? (progress.unlocked.filter((id): id is LevelId => typeof id === 'string') as LevelId[])
      : base.progress.unlocked,
    best: isRecord(progress?.best) ? (progress.best as Progress['best']) : {},
    sandbox: isRecord(progress?.sandbox)
      ? {
          best: typeof progress.sandbox.best === 'number' ? progress.sandbox.best : 0,
          runs: typeof progress.sandbox.runs === 'number' ? progress.sandbox.runs : 0,
        }
      : { best: 0, runs: 0 },
    seenIntro: progress?.seenIntro === true,
  };

  const normalizedPrefs: Prefs = {
    sound: prefs?.sound === true,
    reduceMotion: prefs?.reduceMotion === true,
  };

  let normalizedRun: RunSnapshot | null = null;
  if (run !== undefined && run !== null) {
    // run 存在但结构不完整 → 整个存档视为坏档（由调用方备份原值并返回 null）。
    if (!isRecord(run)) return null;
    const state = run.state;
    if (!isStaticLevelId(run.levelId)) return null;
    if (!isNumber(run.levelVersion)) return null;
    if (!isRunStateShape(state)) return null;
    if (state.levelId !== run.levelId || state.levelVersion !== run.levelVersion) return null;
    normalizedRun = {
      runId: typeof run.runId === 'string' ? run.runId : '',
      levelId: run.levelId,
      levelVersion: run.levelVersion,
      savedAt: typeof run.savedAt === 'string' ? run.savedAt : now,
      state,
    };
  }

  return {
    version: SAVE_VERSION,
    savedAt: typeof raw.savedAt === 'string' ? raw.savedAt : now,
    progress: normalizedProgress,
    run: normalizedRun,
    prefs: normalizedPrefs,
  };
}

function backupRejected(storage: Storage, raw: string): void {
  try {
    storage.setItem(SAVE_REJECTED_KEY, raw);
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

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    backupRejected(storage, raw);
    return null;
  }
  const migrated = migrateSave(parsed, new Date().toISOString());
  if (!migrated) {
    backupRejected(storage, raw);
    return null;
  }
  return migrated;
}

/** 写入存档；配额 / 隐私模式失败时静默降级到内存态。 */
export function saveGame(storage: Storage, file: SaveFile): void {
  try {
    storage.setItem(SAVE_KEY, JSON.stringify(file));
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

/** 只有 5 个主线关卡能落 run（沙盒由 seed 生成，无法静态复装配）。 */
export function canPersistRun(state: GameState): boolean {
  return state.levelId !== 'sandbox';
}

export function serializeRun(state: GameState, now: string): RunSnapshot {
  if (state.levelId === 'sandbox') {
    throw new Error('sandbox runs are not persisted');
  }
  const { level: _level, ...rest } = state;
  return {
    runId: state.runId,
    levelId: state.levelId,
    levelVersion: state.levelVersion,
    savedAt: now,
    state: rest,
  };
}

/** 用当前关卡内容重新装配存档里的状态；版本不一致视为不兼容。 */
export function reviveRun(
  snapshot: RunSnapshot,
  levels: Record<StaticLevelId, LevelDefinition>,
): GameState | null {
  // 运行时兜底：手改存档 / 旧存档可能带 sandbox 或半截 state。
  if (!isRecord(snapshot)) return null;
  if (!isStaticLevelId(snapshot.levelId)) return null;
  const level = levels[snapshot.levelId];
  if (!level) return null;
  if (!isNumber(snapshot.levelVersion) || snapshot.levelVersion !== level.version) return null;
  const state = snapshot.state;
  if (!isRunStateShape(state)) return null;
  if (state.levelId !== snapshot.levelId || state.levelVersion !== snapshot.levelVersion) return null;
  return { ...state, level };
}
