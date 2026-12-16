import { describe, expect, it } from 'vitest';
import {
  clearedStoryLevelCount,
  isEpisodeUnlocked,
  nextRecommendedEpisodeId,
  unlockHint,
  unlockedEpisodeCount,
} from '../../src/features/animation-series/progress';
import { emptyProgress, type BestScore, type Progress } from '../../src/storage/save';

const stars = (n: 0 | 1 | 2 | 3): BestScore => ({
  total: n * 10,
  stars: n,
  steps: 1,
  tokens: 1,
  at: '2026-12-16T00:00:00.000Z',
});

describe('解锁进度：clearedStoryLevelCount / unlockedEpisodeCount / isEpisodeUnlocked / unlockHint', () => {
  it('无通关只解锁第 1 集；每通关一个剧情关多解锁一集；0 星/失败不计', () => {
    const empty: Progress = { ...emptyProgress() };
    expect(clearedStoryLevelCount(empty)).toBe(0);
    expect(unlockedEpisodeCount(empty)).toBe(1);
    expect(isEpisodeUnlocked({ order: 1 }, empty)).toBe(true);
    expect(isEpisodeUnlocked({ order: 2 }, empty)).toBe(false);
    expect(unlockHint({ order: 1 })).toBeNull();
    expect(unlockHint({ order: 2 })).toBe('通关第 1 关解锁');
    expect(unlockHint({ order: 7 })).toBe('通关第 6 关解锁');

    const one: Progress = { ...empty, best: { 'level-1': stars(1) } };
    expect(clearedStoryLevelCount(one)).toBe(1);
    expect(unlockedEpisodeCount(one)).toBe(2);
    expect(isEpisodeUnlocked({ order: 2 }, one)).toBe(true);
    expect(isEpisodeUnlocked({ order: 3 }, one)).toBe(false);

    const zero: Progress = { ...empty, best: { 'level-1': stars(0) } };
    expect(clearedStoryLevelCount(zero)).toBe(0);
    expect(unlockedEpisodeCount(zero)).toBe(1);

    const all: Progress = {
      ...empty,
      best: Object.fromEntries(
        ['level-1', 'level-2', 'level-3', 'level-4', 'level-5', 'level-6'].map((id) => [id, stars(2)]),
      ),
    };
    expect(clearedStoryLevelCount(all)).toBe(6);
    expect(unlockedEpisodeCount(all)).toBe(7);
    expect(isEpisodeUnlocked({ order: 7 }, all)).toBe(true);
  });

  it('按通关剧情关数量解锁：跳关种子也只按数量计，不读取 progress.unlocked', () => {
    const skipped: Progress = {
      ...emptyProgress(),
      best: { 'level-2': stars(3) },
      unlocked: ['level-1', 'level-2', 'level-3', 'level-4', 'level-5', 'level-6'],
    };
    expect(clearedStoryLevelCount(skipped)).toBe(1);
    expect(unlockedEpisodeCount(skipped)).toBe(2);
    expect(isEpisodeUnlocked({ order: 2 }, skipped)).toBe(true);
    expect(isEpisodeUnlocked({ order: 3 }, skipped)).toBe(false);

    const zeroAndOne: Progress = {
      ...emptyProgress(),
      best: { 'level-1': stars(0), 'level-2': stars(0), 'level-3': stars(1) },
    };
    expect(clearedStoryLevelCount(zeroAndOne)).toBe(1);
    expect(unlockedEpisodeCount(zeroAndOne)).toBe(2);
  });

  it('unlockHint 按 order 生成固定文案', () => {
    expect(unlockHint({ order: 1 })).toBeNull();
    const expected: Record<number, string> = {
      2: '通关第 1 关解锁',
      3: '通关第 2 关解锁',
      4: '通关第 3 关解锁',
      5: '通关第 4 关解锁',
      6: '通关第 5 关解锁',
      7: '通关第 6 关解锁',
    };
    for (const [order, hint] of Object.entries(expected)) {
      expect(unlockHint({ order: Number(order) as 2 | 3 | 4 | 5 | 6 | 7 })).toBe(hint);
    }
  });
});

describe('推荐：nextRecommendedEpisodeId', () => {
  it('推荐下一个已解锁且未看的剧集，无则 null；锁定集不参与', () => {
    expect(nextRecommendedEpisodeId(1, () => false)).toBe('attention');
    expect(nextRecommendedEpisodeId(1, (id) => id === 'attention')).toBeNull();
    expect(nextRecommendedEpisodeId(2, (id) => id === 'attention')).toBe('self-attention');
    expect(nextRecommendedEpisodeId(7, (id) => id === 'attention' || id === 'self-attention')).toBe(
      'transformer',
    );
    const calls: string[] = [];
    nextRecommendedEpisodeId(1, (id) => {
      calls.push(id);
      return true;
    });
    expect(calls).toEqual(['attention']);
    expect(nextRecommendedEpisodeId(7, () => true)).toBeNull();
  });

  it('只对已解锁剧集调用 hasSeen，并在找到首个未看后立即停止', () => {
    const calls: string[] = [];
    const result = nextRecommendedEpisodeId(2, (id) => {
      calls.push(id);
      return id === 'attention';
    });
    expect(result).toBe('self-attention');
    expect(calls).toEqual(['attention', 'self-attention']);

    const lockedCalls: string[] = [];
    const none = nextRecommendedEpisodeId(3, (id) => {
      lockedCalls.push(id);
      return true;
    });
    expect(none).toBeNull();
    expect(lockedCalls).toEqual(['attention', 'self-attention', 'transformer']);
  });

  it('边界：unlockedCount 为 0 时无推荐；大于 7 时最多检查 7 集', () => {
    expect(nextRecommendedEpisodeId(0, () => false)).toBeNull();
    expect(nextRecommendedEpisodeId(99, () => false)).toBe('attention');
    const calls: string[] = [];
    expect(
      nextRecommendedEpisodeId(99, (id) => {
        calls.push(id);
        return true;
      }),
    ).toBeNull();
    expect(calls).toHaveLength(7);
  });
});
