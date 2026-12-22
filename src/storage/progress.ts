import type { GameState, HabitId, LevelId, LevelResult, StaticLevelId } from '../engine/types';
import type { DrillScenario } from '../engine/modes';
import { checkHabit } from '../levels/habits';
import { LEVELS, LEVEL_ORDER } from '../levels';
import type { BestScore, HabitCommitment, Progress } from './save';
import { emptyProgress } from './save';

export { emptyProgress };

/**
 * 记录一关的结算：只有通过且 ≥1 星的成绩才写入最佳成绩并解锁下一关；
 * 失败 / 0 星结算既不进 best，也不会阻止之后较低总分的通过成绩覆盖。
 */
export function recordResult(
  progress: Progress,
  levelId: StaticLevelId,
  result: LevelResult,
  now: string,
  state?: GameState,
): Progress {
  const previous = progress.best[levelId];
  const best: BestScore = {
    total: result.total,
    stars: result.stars,
    steps: result.efficiency.steps,
    tokens: result.efficiency.tokens,
    at: now,
  };
  const eligible = result.passed && result.stars >= 1;
  const keepBest = eligible && (!previous || best.total > previous.total);

  const unlocked = new Set<LevelId>(progress.unlocked);
  if (eligible) {
    const next = LEVELS[levelId]?.unlock;
    if (next) unlocked.add(next);
  }

  const habitHistory = [...progress.habitHistory];
  if (state && progress.habit) {
    habitHistory.push({
      habitId: progress.habit.id,
      levelId: progress.habit.levelId,
      achieved: checkHabit(progress.habit.id, state, result),
      at: now,
    });
  }
  return {
    ...progress,
    unlocked: [...unlocked],
    best: keepBest ? { ...progress.best, [levelId]: best } : { ...progress.best },
    habitHistory: habitHistory.slice(-6),
  };
}

/** 沙盒：只累计最高分与局数（无星级）。 */
export function recordSandboxRun(progress: Progress, runScore: number): Progress {
  return {
    ...progress,
    sandbox: {
      best: Math.max(progress.sandbox.best, runScore),
      runs: progress.sandbox.runs + 1,
    },
  };
}

/**
 * 由最佳成绩推导当前可进入的关卡：
 * 起始解锁第 1 关；某关 ≥1 星则解锁它的 unlock 目标；第 3 关 ≥1 星额外解锁沙盒。
 */
export function unlockedAfter(progress: Progress): LevelId[] {
  const unlocked = new Set<LevelId>(['level-1', ...progress.unlocked]);
  for (const id of LEVEL_ORDER) {
    const stars = progress.best[id]?.stars ?? 0;
    if (stars >= 1) {
      const next = LEVELS[id]?.unlock;
      if (next) unlocked.add(next);
    }
  }
  const thirdStars = progress.best['level-3']?.stars ?? 0;
  if (thirdStars >= 1) unlocked.add('sandbox');
  return [...unlocked];
}

export function bestOf(progress: Progress, levelId: StaticLevelId): BestScore | null {
  return progress.best[levelId] ?? null;
}

export function isUnlocked(progress: Progress, levelId: LevelId): boolean {
  return unlockedAfter(progress).includes(levelId);
}

/** 记录已看过概念卡（只用于「首次强制」，玩家可随时重看）。 */
export function markConceptSeen(progress: Progress, levelId: StaticLevelId): Progress {
  if (progress.seenConceptCards.includes(levelId)) return progress;
  return { ...progress, seenConceptCards: [...progress.seenConceptCards, levelId] };
}

export function hasSeenConcept(progress: Progress, levelId: StaticLevelId): boolean {
  return progress.seenConceptCards.includes(levelId);
}

/** A6：写下「下次改一个习惯」；传 null = 这次不改。 */
export function setHabitCommitment(
  progress: Progress,
  habit: { id: HabitId; levelId: StaticLevelId; at: string } | null,
): Progress {
  return { ...progress, habit };
}

export function currentHabit(progress: Progress): HabitCommitment | null {
  return progress.habit;
}

/** 把本局仍处于“已获得”状态的徽章写入长期收藏（首次获得时间不覆盖）。 */
export function recordEarnedBadges(
  progress: Progress,
  badges: GameState['badges'],
  now: string,
): Progress {
  const current = progress.badges;
  let changed = false;
  const next = { ...current };
  for (const badge of badges) {
    if (badge.earnedAtStep !== null && badge.lostAtStep === null && next[badge.id] === undefined) {
      next[badge.id] = now;
      changed = true;
    }
  }
  return changed ? { ...progress, badges: next } : progress;
}

export function recordExpertScore(
  progress: Progress,
  levelId: StaticLevelId,
  result: LevelResult,
): Progress {
  if (!result.passed) return progress;
  const challenge = progress.challenge;
  const expertBest = { ...challenge.expertBest };
  const previous = expertBest[levelId] ?? 0;
  if (result.total <= previous) return progress;
  expertBest[levelId] = result.total;
  return { ...progress, challenge: { ...challenge, expertBest } };
}

export function recordDrillScore(
  progress: Progress,
  scenario: DrillScenario,
  result: LevelResult,
): Progress {
  const challenge = progress.challenge;
  const drillBest = { ...challenge.drillBest };
  const drillRuns = { ...challenge.drillRuns };
  drillRuns[scenario] = (drillRuns[scenario] ?? 0) + 1;
  if (result.passed && result.total > (drillBest[scenario] ?? 0)) {
    drillBest[scenario] = result.total;
  }
  return { ...progress, challenge: { ...challenge, drillBest, drillRuns } };
}

export function dailyDateKey(date: Date): string {
  return `${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, '0')}${String(
    date.getDate(),
  ).padStart(2, '0')}`;
}

/** 每日挑战记录：按本地日期累计 runs/best，并标记当日是否通关。 */
export function recordDailyScore(
  progress: Progress,
  dateKey: string,
  result: LevelResult,
): Progress {
  const challenge = progress.challenge;
  const daily = [...challenge.daily];
  const index = daily.findIndex((item) => item.date === dateKey);
  const alreadyCompleted = index >= 0 && daily[index]?.completed === true;
  if (index >= 0) {
    const existing = daily[index]!;
    daily[index] = {
      ...existing,
      runs: existing.runs + 1,
      best: Math.max(existing.best, result.passed ? result.total : 0),
      completed: existing.completed || result.passed,
    };
  } else {
    daily.push({
      date: dateKey,
      runs: 1,
      best: result.passed ? result.total : 0,
      completed: result.passed,
    });
  }
  const dailyCompleted = challenge.dailyCompleted + (!alreadyCompleted && result.passed ? 1 : 0);
  return { ...progress, challenge: { ...challenge, daily: daily.slice(-14), dailyCompleted } };
}
