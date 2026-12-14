import type { LevelResult } from '../../src/engine/types';
import {
  currentHabit,
  hasSeenConcept,
  isUnlocked,
  markConceptSeen,
  recordResult,
  recordSandboxRun,
  setHabitCommitment,
  unlockedAfter,
} from '../../src/storage/progress';
import { emptyProgress } from '../../src/storage/save';

const NOW = '2026-12-14T00:00:00.000Z';

function result(total = 80, stars: 0 | 1 | 2 | 3 = 2): LevelResult {
  return {
    passed: true,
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
