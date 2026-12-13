import { level1 } from '../../src/levels/level1-wake';
import type { LevelResult } from '../../src/engine/types';
import {
  bestOf,
  emptyProgress,
  isUnlocked,
  recordResult,
  recordSandboxRun,
  unlockedAfter,
} from '../../src/storage/progress';

const NOW = '2026-12-14T00:00:00.000Z';

function result(overrides: Partial<LevelResult> = {}): LevelResult {
  return {
    passed: true,
    fatal: false,
    fatalReason: null,
    objectives: [],
    score: { success: 40, steps: 25, tokens: 10, safety: 12, trust: 8, optional: 5 },
    total: 90,
    stars: 3,
    hallucinationCount: 0,
    efficiency: { steps: 3, tokens: 120 },
    ...overrides,
  };
}

describe('recordResult', () => {
  it('首次通关写入 best 并解锁 level-2', () => {
    const progress = recordResult(emptyProgress(), 'level-1', result(), NOW);
    expect(progress.best['level-1']?.total).toBe(90);
    expect(progress.best['level-1']?.stars).toBe(3);
    expect(progress.best['level-1']?.at).toBe(NOW);
    expect(unlockedAfter(progress)).toContain('level-2');
  });

  it('低分不覆盖高分', () => {
    const first = recordResult(emptyProgress(), 'level-1', result(), NOW);
    const second = recordResult(first, 'level-1', result({ total: 70, stars: 2 }), NOW);
    expect(second.best['level-1']?.total).toBe(90);
    expect(second.best['level-1']?.stars).toBe(3);
  });

  it('更高分会覆盖', () => {
    const first = recordResult(emptyProgress(), 'level-1', result({ total: 70, stars: 2 }), NOW);
    const second = recordResult(first, 'level-1', result({ total: 95, stars: 3 }), NOW);
    expect(bestOf(second, 'level-1')?.total).toBe(95);
  });

  it('0 星不解锁下一关', () => {
    const progress = recordResult(emptyProgress(), 'level-1', result({ stars: 0, passed: false, total: 30 }), NOW);
    expect(unlockedAfter(progress)).not.toContain('level-2');
  });

  it('重复通关不重复解锁（unlocked 无重复项）', () => {
    const once = recordResult(emptyProgress(), 'level-1', result(), NOW);
    const twice = recordResult(once, 'level-1', result(), NOW);
    expect(twice.unlocked.filter((id) => id === 'level-2')).toHaveLength(1);
  });

  it('第 3 关 1 星 → 含 sandbox', () => {
    const progress = recordResult(emptyProgress(), 'level-3', result({ stars: 1, total: 70 }), NOW);
    expect(unlockedAfter(progress)).toContain('sandbox');
  });

  it('第 3 关 0 星 → 不解锁 sandbox', () => {
    const progress = recordResult(emptyProgress(), 'level-3', result({ stars: 0, total: 20 }), NOW);
    expect(unlockedAfter(progress)).not.toContain('sandbox');
  });
});

describe('unlockedAfter / isUnlocked', () => {
  it('新档只解锁第 1 关', () => {
    expect(unlockedAfter(emptyProgress())).toEqual(['level-1']);
    expect(isUnlocked(emptyProgress(), 'level-1')).toBe(true);
    expect(isUnlocked(emptyProgress(), 'level-2')).toBe(false);
  });

  it('沿 unlock 链推导（level-1 → ... → level-5）', () => {
    let progress = emptyProgress();
    for (const id of ['level-1', 'level-2', 'level-3', 'level-4'] as const) {
      progress = recordResult(progress, id, result(), NOW);
    }
    expect(unlockedAfter(progress)).toEqual(
      expect.arrayContaining(['level-1', 'level-2', 'level-3', 'level-4', 'level-5', 'sandbox']),
    );
  });

  it('关卡定义里的 unlock 链条正确', () => {
    expect(level1.unlock).toBe('level-2');
  });
});

describe('recordSandboxRun', () => {
  it('runs +1，best 取最大值', () => {
    const first = recordSandboxRun(emptyProgress(), 40);
    expect(first.sandbox).toEqual({ best: 40, runs: 1 });
    const second = recordSandboxRun(first, 30);
    expect(second.sandbox).toEqual({ best: 40, runs: 2 });
    const third = recordSandboxRun(second, 88);
    expect(third.sandbox).toEqual({ best: 88, runs: 3 });
  });
});
