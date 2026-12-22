import { applyAction, createGame } from '../../src/engine/engine';
import type { LevelResult } from '../../src/engine/types';
import { level1 } from '../../src/levels/level1-qa';
import {
  currentHabit,
  hasSeenConcept,
  isUnlocked,
  markConceptSeen,
  recordDailyScore,
  recordDrillScore,
  recordEarnedBadges,
  recordExpertScore,
  recordResult,
  recordSandboxRun,
  setHabitCommitment,
  unlockedAfter,
} from '../../src/storage/progress';
import { emptyProgress } from '../../src/storage/save';

const NOW = '2026-12-14T00:00:00.000Z';

function result(total = 80, stars: 0 | 1 | 2 | 3 = 2): LevelResult {
  return {
    passed: stars >= 1,
    fatal: false,
    fatalReason: null,
    objectives: [],
    score: { success: 40, steps: 20, tokens: 10, safety: 10, trust: 5, optional: 5 },
    total,
    stars,
    hallucinationCount: 0,
    efficiency: { steps: 4, tokens: 120 },
  };
}

function failedResult(total = 95, stars: 0 | 1 | 2 | 3 = 0): LevelResult {
  return {
    ...result(total, stars),
    passed: false,
    fatal: true,
    fatalReason: 'hallucination',
  };
}

describe('进度与解锁', () => {
  it('≥1 星解锁下一关；L3 ≥1 星解锁沙盒', () => {
    let progress = emptyProgress();
    expect(isUnlocked(progress, 'level-2')).toBe(false);
    progress = recordResult(progress, 'level-1', result(), NOW);
    expect(progress.unlocked).toContain('level-2');
    progress = recordResult(progress, 'level-2', result(), NOW);
    progress = recordResult(progress, 'level-3', result(), NOW);
    expect(unlockedAfter(progress)).toEqual(
      expect.arrayContaining(['level-1', 'level-2', 'level-3', 'level-4', 'sandbox']),
    );
  });

  it('最佳成绩只保留更高总分', () => {
    let progress = recordResult(emptyProgress(), 'level-1', result(90, 3), NOW);
    progress = recordResult(progress, 'level-1', result(70, 2), NOW);
    expect(progress.best['level-1']?.total).toBe(90);
    progress = recordResult(progress, 'level-1', result(95, 3), NOW);
    expect(progress.best['level-1']?.total).toBe(95);
  });

  it('失败成绩不写入最佳成绩、不解锁下一关', () => {
    const progress = recordResult(emptyProgress(), 'level-1', failedResult(95, 0), NOW);
    expect(progress.best['level-1']).toBeUndefined();
    expect(progress.unlocked).not.toContain('level-2');
    expect(unlockedAfter(progress)).not.toContain('level-2');
  });

  it('0 星成绩（即使 passed）不写入最佳成绩、不解锁', () => {
    const zeroStar: LevelResult = { ...result(90, 0), passed: true };
    const progress = recordResult(emptyProgress(), 'level-1', zeroStar, NOW);
    expect(progress.best['level-1']).toBeUndefined();
    expect(progress.unlocked).not.toContain('level-2');
  });

  it('失败高分不阻止后续通过成绩成为最佳；通过成绩覆盖较低总分', () => {
    let progress = recordResult(emptyProgress(), 'level-1', failedResult(95, 0), NOW);
    expect(progress.best['level-1']).toBeUndefined();

    progress = recordResult(progress, 'level-1', result(70, 1), NOW);
    expect(progress.best['level-1']).toMatchObject({ total: 70, stars: 1 });
    expect(progress.unlocked).toContain('level-2');

    // 后续失败成绩（哪怕总分更高）也不能覆盖已有的通过成绩。
    progress = recordResult(progress, 'level-1', failedResult(99, 0), NOW);
    expect(progress.best['level-1']).toMatchObject({ total: 70, stars: 1 });

    // 通过成绩取更高总分。
    progress = recordResult(progress, 'level-1', result(88, 2), NOW);
    expect(progress.best['level-1']).toMatchObject({ total: 88, stars: 2 });
    progress = recordResult(progress, 'level-1', result(60, 1), NOW);
    expect(progress.best['level-1']).toMatchObject({ total: 88, stars: 2 });
  });

  it('第 5 关 ≥1 星解锁第 6 关', () => {
    const progress = recordResult(emptyProgress(), 'level-5', result(), NOW);
    expect(unlockedAfter(progress)).toContain('level-6');
  });

  it('沙盒累计最高分与局数', () => {
    const progress = recordSandboxRun(recordSandboxRun(emptyProgress(), 80), 120);
    expect(progress.sandbox).toEqual({ best: 120, runs: 2 });
  });
});

describe('教学进度（v2 新增字段）', () => {
  it('seenConceptCards：记录 / 去重判断', () => {
    const progress = markConceptSeen(emptyProgress(), 'level-1');
    expect(hasSeenConcept(progress, 'level-1')).toBe(true);
    expect(hasSeenConcept(progress, 'level-2')).toBe(false);
    expect(markConceptSeen(progress, 'level-1')).toBe(progress);
  });

  it('habit：写入 / 读取 / 清空（跳过）', () => {
    const committed = setHabitCommitment(emptyProgress(), {
      id: 'H1.collect-first',
      levelId: 'level-1',
      at: NOW,
    });
    expect(currentHabit(committed)?.id).toBe('H1.collect-first');
    const cleared = setHabitCommitment(committed, null);
    expect(currentHabit(cleared)).toBeNull();
  });
});

describe('长期记录：徽章与挑战模式', () => {
  it('徽章跨局收藏：只记仍获得的徽章，首次时间不被覆盖；丢失的不记', () => {
    const badges = [
      { id: 'zero-hallucination', earnedAtStep: 2, lostAtStep: null, reason: 'ok' },
      { id: 'clean-context', earnedAtStep: 1, lostAtStep: 3, reason: '失去' },
    ] as unknown as Parameters<typeof recordEarnedBadges>[1];
    const first = recordEarnedBadges(emptyProgress(), badges, NOW);
    expect(first.badges).toEqual({ 'zero-hallucination': NOW });
    const second = recordEarnedBadges(first, badges, '2026-12-15T00:00:00.000Z');
    expect(second).toBe(first);
    expect(second.badges?.['zero-hallucination']).toBe(NOW);
  });

  it('专家/短训/每日记录：只保留更高分，短训累计次数，每日按日期累计', () => {
    let progress = recordExpertScore(emptyProgress(), 'level-1', result(80, 2));
    progress = recordExpertScore(progress, 'level-1', result(70, 2));
    progress = recordExpertScore(progress, 'level-1', failedResult(99, 0));
    expect(progress.challenge?.expertBest?.['level-1']).toBe(80);

    progress = recordDrillScore(progress, 'stale', result(82, 2));
    progress = recordDrillScore(progress, 'stale', result(90, 3));
    progress = recordDrillScore(progress, 'stale', failedResult(95, 0));
    expect(progress.challenge?.drillBest?.stale).toBe(90);
    expect(progress.challenge?.drillRuns?.stale).toBe(3);

    progress = recordDailyScore(progress, '20261221', result(78, 2));
    progress = recordDailyScore(progress, '20261221', failedResult(99, 0));
    expect(progress.challenge?.daily).toEqual([
      { date: '20261221', runs: 2, best: 78, completed: true },
    ]);
    expect(progress.challenge?.dailyCompleted).toBe(1);
  });

  it('每日已完成总天数持久累计：超过 14 天裁剪窗口后不倒退也不封顶 14', () => {
    let progress = emptyProgress();
    for (let day = 1; day <= 20; day += 1) {
      const date = `202701${String(day).padStart(2, '0')}`;
      progress = recordDailyScore(progress, date, failedResult(50, 0));
      expect(progress.challenge.dailyCompleted).toBe(day - 1);
      progress = recordDailyScore(progress, date, result(80, 2));
      expect(progress.challenge.dailyCompleted).toBe(day);
    }
    expect(progress.challenge.daily).toHaveLength(14);
    expect(progress.challenge.dailyCompleted).toBe(20);
  });
});


describe('习惯历史', () => {
  it('结算评估上一局承诺并保留最近 6 条', () => {
    const committed = setHabitCommitment(emptyProgress(), {
      id: 'H1.collect-first',
      levelId: 'level-1',
      at: NOW,
    });
    let passing = applyAction(createGame(level1), { kind: 'focus', slotId: 'mem-1' }).state;
    passing = applyAction(passing, { kind: 'speak', text: '灰度比例是 5%。' }).state;
    passing = applyAction(passing, { kind: 'submit' }).state;
    const first = recordResult(committed, 'level-1', result(), '2026-12-14T01:00:00.000Z', passing);
    expect(first.habitHistory[0]).toMatchObject({
      habitId: 'H1.collect-first',
      levelId: 'level-1',
      achieved: true,
      at: '2026-12-14T01:00:00.000Z',
    });

    let progress = first;
    for (let index = 0; index < 7; index += 1) {
      const failed = applyAction(createGame(level1), { kind: 'submit' }).state;
      progress = recordResult(progress, 'level-1', result(), `2026-12-14T02:0${index}:00.000Z`, failed);
    }
    expect(progress.habitHistory).toHaveLength(6);
    expect(progress.habitHistory[0]?.achieved).toBe(false);
    expect(progress.habitHistory.at(-1)?.achieved).toBe(false);
  });
});
