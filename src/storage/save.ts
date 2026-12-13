import type { GameState, LevelDefinition, LevelId, StaticLevelId } from '../engine/types';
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
  if (isRecord(run)) {
    const state = run.state;
    if (isRecord(state) && typeof run.levelId === 'string' && typeof run.levelVersion === 'number') {
      normalizedRun = {
        runId: typeof run.runId === 'string' ? run.runId : '',
        levelId: run.levelId as StaticLevelId,
        levelVersion: run.levelVersion,
        savedAt: typeof run.savedAt === 'string' ? run.savedAt : now,
        state: state as unknown as RunSnapshot['state'],
      };
    }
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
  // 类型上沙盒局不会落 run；这里保留运行时兜底（旧存档 / 手改存档可能带 sandbox）。
  if ((snapshot.levelId as string) === 'sandbox') return null;
  const level = levels[snapshot.levelId];
  if (!level) return null;
  if (snapshot.levelVersion !== level.version) return null;
  const state = snapshot.state;
  if (!state || state.schemaVersion !== 1) return null;
  return { ...state, level };
}
