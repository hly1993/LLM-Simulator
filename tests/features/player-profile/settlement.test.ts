import { describe, expect, it } from 'vitest';
import type { GameState, LevelResult, Statement, StaticLevelId } from '../../../src/engine/types';
import { LEVELS, LEVEL_ORDER } from '../../../src/levels';
import { emptyProgress, type Progress } from '../../../src/storage/save';
import { setHabitCommitment } from '../../../src/storage/progress';
import type { PlayerProfile } from '../../../src/features/player-profile/profile';
import { campaignTokenLimit } from '../../../src/features/player-profile/profile';
import {
  SETTLEMENT_STATUS,
  settleCampaignClear,
  type CampaignClearInput,
} from '../../../src/features/player-profile/settlement';
import { computeSatisfactionFromState } from '../../../src/features/player-profile/satisfaction';

const NOW = '2026-12-16T01:02:03.000Z';

function resultOf(overrides: Partial<LevelResult> = {}): LevelResult {
  return {
    passed: true,
    fatal: false,
    fatalReason: null,
    objectives: [],
    score: { success: 40, steps: 20, tokens: 10, safety: 10, trust: 5, optional: 5 },
    total: 80,
    stars: 2,
    hallucinationCount: 0,
    efficiency: { steps: 5, tokens: 120 },
    ...overrides,
  };
}

function statementOf(unverifiedText: string): Statement {
  return {
    id: 'st-1',
    step: 2,
    text: 'text',
    assertedFacts: [],
    ungroundedFacts: [],
    verbatimViolations: [],
    unverifiedText: [unverifiedText],
    deniedFacts: [],
    matchedEntryIds: [],
    target: 'user',
  };
}

function stateFor(
  levelId: StaticLevelId,
  overrides: {
    step?: number;
    tokensSpent?: number;
    trust?: number;
    risk?: number;
    responseBaseSeconds?: number;
    responseActions?: number;
    evictions?: number;
    statements?: Statement[];
  } = {},
): GameState {
  const chapter = LEVELS[levelId];
  return {
    levelId,
    step: overrides.step ?? 5,
    level: chapter,
    resources: {
      attention: 1,
      attentionMax: 1,
      tokensSpent: overrides.tokensSpent ?? 120,
      tokenBudget: chapter.resources.tokenBudget,
      tokenLimit: 500,
      confidence: 70,
      trust: overrides.trust ?? 80,
      risk: overrides.risk ?? 10,
    },
    stats: {
      evictions: overrides.evictions ?? 0,
      maxOccupancy: 1,
      schemaErrors: 0,
      toolCalls: 0,
      toolFailures: 0,
      speakCount: 0,
      totalChars: 0,
      focusCount: 0,
      responseBaseSeconds: overrides.responseBaseSeconds ?? 1.8,
      responseActions: overrides.responseActions ?? 2,
    },
    memory: { capacity: 3, nextNoteSeq: 1, notes: [] },
    toolLog: [],
    output: { statements: overrides.statements ?? [] },
  } as unknown as GameState;
}

function progressWithCleared(count: number): Progress {
  const progress = emptyProgress();
  for (const id of LEVEL_ORDER.slice(0, count)) {
    progress.best[id] = { total: 70, stars: 2, steps: 4, tokens: 80, at: NOW };
    const next = LEVELS[id].unlock;
    if (next && next !== 'sandbox' && !progress.unlocked.includes(next)) {
      progress.unlocked.push(next);
    }
  }
  return progress;
}

describe('结算状态文案常量', () => {
  it('三种结束状态使用固定文案', () => {
    expect(SETTLEMENT_STATUS).toEqual({
      campaignSettled: '已结算 · 用户已充值',
      campaignFailed: '未合格 · 本关不结算',
      practice: '练习模式 · 不结算 Token',
    });
  });
});

describe('主线首次合格通关结算 settleCampaignClear', () => {
  it('首次合格：节余 + 充值 = 下一关起始；写入 best/解锁/成长/满意度；不改入参', () => {
    const progress = emptyProgress();
    const profile: PlayerProfile = { tokenWallet: 500, lastSatisfaction: null };
    const progressBefore = JSON.parse(JSON.stringify(progress)) as Progress;
    const profileBefore = { ...profile };
    const state = stateFor('level-1', {
      step: 5,
      tokensSpent: 120,
      trust: 80,
      risk: 10,
      responseBaseSeconds: 1.8,
      responseActions: 2,
    });
    const result = resultOf({ passed: true, stars: 2, total: 80 });
    const input: CampaignClearInput = {
      progress,
      profile,
      levelId: 'level-1',
      state,
      result,
      now: NOW,
    };

    const outcome = settleCampaignClear(input);
    expect(outcome.settled).toBe(true);
    expect(outcome.reason).toBe('settled');
    // 40 + 15(stepsEff 0.6) + 10.5(latencyEff 0.7) + 16(qualityEff 0.8) = 81.5 → 82
    expect(outcome.satisfaction.satisfaction).toBe(82);
    expect(outcome.satisfaction).toEqual(
      computeSatisfactionFromState({ state, result}),
    );
    expect(outcome.leftover).toBe(380);
    expect(outcome.recharge).toBe(161);
    expect(outcome.advanceRepaid).toBe(0);
    expect(outcome.nextWallet).toBe(541);
    expect(outcome.profile).toEqual({ tokenWallet: 541, lastSatisfaction: 82 });
    expect(outcome.profile).not.toBe(profile);
    expect(outcome.progress).not.toBe(progress);
    expect(outcome.progress.best['level-1']).toEqual({
      total: 80,
      stars: 2,
      steps: 5,
      tokens: 120,
      at: NOW,
    });
    expect(outcome.progress.unlocked).toContain('level-2');
    expect(outcome.growth).toEqual({
      contextCapacityBefore: 10,
      contextCapacityAfter: 11,
      newTools: ['read_file', 'write_file'],
      nextLevelId: 'level-2',
    });

    // 入参未被修改
    expect(progress).toEqual(progressBefore);
    expect(profile).toEqual(profileBefore);

    // 相同输入重复调用结果确定一致
    expect(settleCampaignClear(input)).toEqual(outcome);
  });

  it('幂等：同一结果/已通关进度再次调用返回 already_cleared，不改 progress/profile、不双发', () => {
    const state = stateFor('level-1');
    const result = resultOf({ passed: true, stars: 2, total: 80 });
    const first = settleCampaignClear({
      progress: emptyProgress(),
      profile: { tokenWallet: 500, lastSatisfaction: null },
      levelId: 'level-1',
      state,
      result,
      now: NOW,
    });
    expect(first.settled).toBe(true);

    const second = settleCampaignClear({
      progress: first.progress,
      profile: first.profile,
      levelId: 'level-1',
      state,
      result,
      now: NOW,
    });
    expect(second.settled).toBe(false);
    expect(second.reason).toBe('already_cleared');
    expect(second.progress).toBe(first.progress);
    expect(second.profile).toBe(first.profile);
    expect(second.leftover).toBeNull();
    expect(second.recharge).toBeNull();
    expect(second.nextWallet).toBeNull();
    expect(second.growth).toBeNull();
    expect(second.satisfaction.satisfaction).toBe(82);

    // 再次以更高分通关也不重复发放、不覆盖已保存最佳成绩
    const again = settleCampaignClear({
      progress: first.progress,
      profile: first.profile,
      levelId: 'level-1',
      state,
      result: resultOf({ passed: true, stars: 3, total: 96 }),
      now: '2026-12-16T02:00:00.000Z',
    });
    expect(again.reason).toBe('already_cleared');
    expect(again.progress.best['level-1']?.total).toBe(80);
    expect(again.profile.tokenWallet).toBe(541);
    expect(again.profile.lastSatisfaction).toBe(82);
  });

  it('钱包不足花用时记预支并从充值归还：leftover + recharge − advanceRepaid = nextWallet', () => {
    const outcome = settleCampaignClear({
      progress: emptyProgress(),
      profile: { tokenWallet: 50, lastSatisfaction: null },
      levelId: 'level-1',
      state: stateFor('level-1', { step: 5, tokensSpent: 120 }),
      result: resultOf({ passed: true, stars: 2 }),
      now: NOW,
    });
    expect(outcome.settled).toBe(true);
    expect(outcome.leftover).toBe(0);
    expect(outcome.recharge).toBe(161);
    expect(outcome.advanceRepaid).toBe(70);
    expect(outcome.nextWallet).toBe(91);
    expect(outcome.profile).toEqual({ tokenWallet: 91, lastSatisfaction: 82 });
  });

  it('保底预支不是免费印钞：钱包 100 用保底额度花 280 → 充值抵预支后 nextWallet 归零而非反增', () => {
    expect(campaignTokenLimit(LEVELS['level-4'], 100)).toBe(294);
    const outcome = settleCampaignClear({
      progress: emptyProgress(),
      profile: { tokenWallet: 100, lastSatisfaction: null },
      levelId: 'level-4',
      state: stateFor('level-4', { step: 5, tokensSpent: 280 }),
      result: resultOf({ passed: true, stars: 1 }),
      now: NOW,
    });
    expect(outcome.settled).toBe(true);
    expect(outcome.satisfaction.satisfaction).toBe(92);
    expect(outcome.leftover).toBe(0);
    expect(outcome.recharge).toBe(166);
    expect(outcome.advanceRepaid).toBe(166);
    expect(outcome.nextWallet).toBe(0);
  });

  it('主线失败/非合格：返回 not_qualified，不改 progress/profile，仍计算满意度与口径', () => {
    const progress = emptyProgress();
    const profile: PlayerProfile = { tokenWallet: 500, lastSatisfaction: null };
    const state = stateFor('level-1', {
      step: 5,
      tokensSpent: 120,
      trust: 40,
      risk: 60,
      responseBaseSeconds: 1.8,
      responseActions: 2,
      statements: [statementOf('u1')],
    });
    const result = resultOf({
      passed: false,
      fatal: true,
      fatalReason: 'hallucination',
      stars: 0,
      hallucinationCount: 2,
    });
    const outcome = settleCampaignClear({
      progress,
      profile,
      levelId: 'level-1',
      state,
      result,
      now: NOW,
    });
    expect(outcome.settled).toBe(false);
    expect(outcome.reason).toBe('not_qualified');
    expect(outcome.progress).toBe(progress);
    expect(outcome.profile).toBe(profile);
    expect(outcome.leftover).toBeNull();
    expect(outcome.recharge).toBeNull();
    expect(outcome.advanceRepaid).toBeNull();
    expect(outcome.nextWallet).toBeNull();
    expect(outcome.growth).toBeNull();
    expect(outcome.satisfaction.passed).toBe(false);
    expect(outcome.satisfaction.fatalIndicator).toBe(1);
    expect(outcome.satisfaction.hallucinationCount).toBe(2);
    expect(outcome.satisfaction.unverifiedStatements).toBe(1);
    // qualityEff = 0.5 - (0.3 + 0.05 + 0.25) < 0 → clamp 0；总分 = 15 + 10.5 = 25.5 → 26
    expect(outcome.satisfaction.qualityEff).toBe(0);
    expect(outcome.satisfaction.satisfaction).toBe(26);
    expect(outcome.satisfaction).toEqual(
      computeSatisfactionFromState({ state, result}),
    );
    expect(progress).toEqual(emptyProgress());
    expect(profile).toEqual({ tokenWallet: 500, lastSatisfaction: null });
  });

  it('passed=true 但 stars=0 或 passed=false 但 stars≥1 都不合格', () => {
    const base = {
      progress: emptyProgress(),
      profile: { tokenWallet: 500, lastSatisfaction: null },
      levelId: 'level-1' as const,
      state: stateFor('level-1'),
      now: NOW,
    };
    const zeroStar = settleCampaignClear({
      ...base,
      result: resultOf({ passed: true, stars: 0 }),
    });
    expect(zeroStar.settled).toBe(false);
    expect(zeroStar.reason).toBe('not_qualified');
    expect(zeroStar.satisfaction.passed).toBe(true);
    expect(zeroStar.satisfaction.successPoints).toBe(40);
    expect(zeroStar.profile).toBe(base.profile);

    const failedWithStars = settleCampaignClear({
      ...base,
      result: resultOf({ passed: false, stars: 2 }),
    });
    expect(failedWithStars.settled).toBe(false);
    expect(failedWithStars.reason).toBe('not_qualified');
    expect(failedWithStars.satisfaction.passed).toBe(false);
    expect(failedWithStars.satisfaction.successPoints).toBe(0);
  });

  it('习惯历史在结算时按当前 progress.habit 评估一次；重复调用不再追加', () => {
    const committed = setHabitCommitment(emptyProgress(), {
      id: 'H3.compress-early',
      levelId: 'level-1',
      at: NOW,
    });
    const state = {
      ...stateFor('level-1', { evictions: 0 }),
      memory: {
        capacity: 3,
        nextNoteSeq: 2,
        notes: [
          {
            id: 'mem-1',
            label: '记忆整理：会议纪要',
            fidelity: 'summary',
            factIds: [],
            tokens: 15,
            createdStep: 1,
          },
        ],
      },
    } as unknown as GameState;
    const result = resultOf({ passed: true, stars: 2 });
    const outcome = settleCampaignClear({
      progress: committed,
      profile: { tokenWallet: 500, lastSatisfaction: null },
      levelId: 'level-1',
      state,
      result,
      now: NOW,
    });
    expect(outcome.settled).toBe(true);
    expect(outcome.progress.habitHistory).toEqual([
      { habitId: 'H3.compress-early', levelId: 'level-1', achieved: true, at: NOW },
    ]);
    expect(outcome.progress.habit).toEqual(committed.habit);

    const repeated = settleCampaignClear({
      progress: outcome.progress,
      profile: outcome.profile,
      levelId: 'level-1',
      state,
      result,
      now: NOW,
    });
    expect(repeated.reason).toBe('already_cleared');
    expect(outcome.progress.habitHistory).toHaveLength(1);

    const missed = settleCampaignClear({
      progress: committed,
      profile: { tokenWallet: 500, lastSatisfaction: null },
      levelId: 'level-1',
      state: stateFor('level-1', { evictions: 1 }),
      result,
      now: NOW,
    });
    expect(missed.progress.habitHistory[0]).toMatchObject({
      habitId: 'H3.compress-early',
      achieved: false,
    });
  });

  it('第 5 关结算：容量 14→15、解锁 L6 与三件检索工具', () => {
    const progress = progressWithCleared(4);
    expect(progress.best['level-5']).toBeUndefined();
    const state = stateFor('level-5', {
      step: 10,
      tokensSpent: 300,
      trust: 70,
      risk: 20,
      responseBaseSeconds: 3,
      responseActions: 2,
    });
    const outcome = settleCampaignClear({
      progress,
      profile: { tokenWallet: 1000, lastSatisfaction: 60 },
      levelId: 'level-5',
      state,
      result: resultOf({ passed: true, stars: 3, total: 90 }),
      now: NOW,
    });
    expect(outcome.settled).toBe(true);
    // stepsEff=(14-10)/(14-6)=0.5；latencyEff=1-1.5/3=0.5；quality=(70+80)/200=0.75
    // 40 + 12.5 + 7.5 + 15 = 75
    expect(outcome.satisfaction.satisfaction).toBe(75);
    expect(outcome.leftover).toBe(700);
    expect(outcome.recharge).toBe(158);
    expect(outcome.nextWallet).toBe(858);
    expect(outcome.profile).toEqual({ tokenWallet: 858, lastSatisfaction: 75 });
    expect(outcome.progress.unlocked).toContain('level-6');
    expect(outcome.progress.best['level-5']?.stars).toBe(3);
    expect(outcome.growth).toEqual({
      contextCapacityBefore: 14,
      contextCapacityAfter: 15,
      newTools: ['build_index', 'vector_search', 'view_chunk'],
      nextLevelId: 'level-6',
    });
  });

  it('第 6 关结算：容量封顶 16、无新工具、无下一关', () => {
    const progress = progressWithCleared(5);
    const state = stateFor('level-6', {
      step: 6,
      tokensSpent: 200,
      trust: 90,
      risk: 5,
      responseBaseSeconds: 0,
      responseActions: 0,
    });
    const outcome = settleCampaignClear({
      progress,
      profile: { tokenWallet: 700, lastSatisfaction: 50 },
      levelId: 'level-6',
      state,
      result: resultOf({ passed: true, stars: 3, total: 94 }),
      now: NOW,
    });
    expect(outcome.settled).toBe(true);
    // 40 + 18.75(stepsEff 0.75) + 7.5(latencyEff 0.5 中性) + 17(qualityEff 0.85) = 83.25 → 83
    expect(outcome.satisfaction.satisfaction).toBe(83);
    expect(outcome.leftover).toBe(500);
    expect(outcome.recharge).toBe(162);
    expect(outcome.nextWallet).toBe(662);
    expect(outcome.growth).toEqual({
      contextCapacityBefore: 15,
      contextCapacityAfter: 16,
      newTools: [],
      nextLevelId: null,
    });
  });

  it('显式 reasoningSpeed 参与平均响应时间与满意度（缺省 1.0）', () => {
    const state = stateFor('level-1', {
      step: 5,
      tokensSpent: 120,
      responseBaseSeconds: 3.6,
      responseActions: 2,
    });
    const result = resultOf({ passed: true, stars: 2 });
    const normal = settleCampaignClear({
      progress: emptyProgress(),
      profile: { tokenWallet: 500, lastSatisfaction: null },
      levelId: 'level-1',
      state,
      result,
      now: NOW,
    });
    expect(normal.satisfaction.avgResponseSeconds).toBeCloseTo(1.8, 10);
    const fast = settleCampaignClear({
      progress: emptyProgress(),
      profile: { tokenWallet: 500, lastSatisfaction: null },
      levelId: 'level-1',
      state,
      result,
      reasoningSpeed: 2,
      now: NOW,
    });
    expect(fast.satisfaction.avgResponseSeconds).toBeCloseTo(0.9, 10);
    expect(fast.satisfaction.satisfaction).toBeGreaterThan(normal.satisfaction.satisfaction);
    expect(fast.nextWallet).toBe(380 + fast.recharge!);
  });
});
