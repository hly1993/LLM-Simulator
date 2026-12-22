import { describe, expect, it, vi } from 'vitest';
import type { GameState, LevelResult, Statement } from '../../../src/engine/types';
import {
  LATENCY_REFERENCE_SECONDS,
  MAX_INTELLIGENCE,
  RECHARGE_BASE,
  RECHARGE_PER_SATISFACTION,
  SATISFACTION_WEIGHTS,
  computeSatisfaction,
  computeSatisfactionFromState,
  rechargeForSatisfaction,
  type SatisfactionInput,
} from '../../../src/features/player-profile/satisfaction';

function input(overrides: Partial<SatisfactionInput> = {}): SatisfactionInput {
  return {
    passed: true,
    steps: 8,
    maxSteps: 12,
    parSteps: 8,
    avgResponseSeconds: 0,
    trust: 80,
    confidence: 80,
    risk: 20,
    hallucinationCount: 0,
    unverifiedStatements: 0,
    fatalIndicator: 0,
    ...overrides,
  };
}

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
    efficiency: { steps: 8, tokens: 120 },
    ...overrides,
  };
}

function statementOf(unverifiedText: string[]): Statement {
  return {
    id: 'st-1',
    step: 1,
    text: 'text',
    assertedFacts: [],
    ungroundedFacts: [],
    verbatimViolations: [],
    unverifiedText,
    deniedFacts: [],
    matchedEntryIds: [],
    target: 'user',
  };
}

function stateOf(overrides: {
  step?: number;
  maxSteps?: number;
  parSteps?: number;
  trust?: number;
  confidence?: number;
  risk?: number;
  tokensSpent?: number;
  responseBaseSeconds?: number;
  responseActions?: number;
  toolNames?: GameState['toolLog'][number]['tool'][];
  statements?: Statement[];
} = {}): GameState {
  return {
    step: overrides.step ?? 8,
    level: {
      resources: {
        maxSteps: overrides.maxSteps ?? 12,
        parSteps: overrides.parSteps ?? 8,
      },
    },
    resources: {
      trust: overrides.trust ?? 80,
      confidence: overrides.confidence ?? 80,
      risk: overrides.risk ?? 20,
      tokensSpent: overrides.tokensSpent ?? 120,
    },
    stats: {
      responseBaseSeconds: overrides.responseBaseSeconds ?? 0,
      responseActions: overrides.responseActions ?? 0,
    },
    toolLog: (overrides.toolNames ?? []).map((tool, index) => ({
      step: index + 1,
      tool,
      args: {},
      ok: true,
      resultTitle: tool,
      enteredContext: true,
    })),
    output: { statements: overrides.statements ?? [] },
  } as unknown as GameState;
}

describe('满意度常量与充值公式', () => {
  it('权重/基准/充值常量按规格集中定义', () => {
    expect(SATISFACTION_WEIGHTS).toEqual({
      passed: 40,
      steps: 25,
      latency: 15,
      quality: 20,
    });
    expect(RECHARGE_BASE).toBe(120);
    expect(RECHARGE_PER_SATISFACTION).toBe(0.5);
    expect(LATENCY_REFERENCE_SECONDS).toBe(3.0);
    expect(MAX_INTELLIGENCE).toBe(13);
  });

  it('rechargeForSatisfaction = round(120 + 0.5 × satisfaction)', () => {
    expect(rechargeForSatisfaction(0)).toBe(120);
    expect(rechargeForSatisfaction(100)).toBe(170);
    expect(rechargeForSatisfaction(50)).toBe(145);
    expect(rechargeForSatisfaction(78)).toBe(159);
    expect(rechargeForSatisfaction(99)).toBe(170);
    expect(rechargeForSatisfaction(33.3)).toBe(137);
    expect(rechargeForSatisfaction(50.25)).toBe(145);
  });
});

describe('computeSatisfaction 公式与分项', () => {
  it('四项分项、效率值、四舍五入与总分（质量含把握度）', () => {
    const breakdown = computeSatisfaction(
      input({
        passed: true,
        steps: 8,
        maxSteps: 12,
        parSteps: 8,
        avgResponseSeconds: 0,
        trust: 80,
        confidence: 80,
        risk: 20,
      }),
    );
    expect(breakdown.stepsEff).toBe(1);
    expect(breakdown.latencyEff).toBe(1);
    expect(breakdown.qualityEff).toBeCloseTo(0.8, 10);
    expect(breakdown.successPoints).toBe(40);
    expect(breakdown.stepsPoints).toBe(25);
    expect(breakdown.latencyPoints).toBe(15);
    expect(breakdown.qualityPoints).toBeCloseTo(16, 10);
    expect(breakdown.satisfaction).toBe(96);
    expect(breakdown).toMatchObject({
      passed: true,
      steps: 8,
      maxSteps: 12,
      parSteps: 8,
      avgResponseSeconds: 0,
      trust: 80,
      confidence: 80,
      risk: 20,
      hallucinationCount: 0,
      unverifiedStatements: 0,
      fatalIndicator: 0,
    });
  });

  it('质量分项直接随把握度变化', () => {
    const low = computeSatisfaction(input({ confidence: 20 }));
    const high = computeSatisfaction(input({ confidence: 80 }));
    expect(high.qualityEff).toBeGreaterThan(low.qualityEff);
    expect(high.satisfaction).toBeGreaterThan(low.satisfaction);
  });

  it('失败 + 步数过半 + 延迟 + 质量惩罚逐项计算', () => {
    const breakdown = computeSatisfaction(
      input({
        passed: false,
        steps: 10,
        maxSteps: 12,
        parSteps: 8,
        avgResponseSeconds: 1.5,
        trust: 50,
        confidence: 50,
        risk: 50,
        hallucinationCount: 1,
        unverifiedStatements: 2,
        fatalIndicator: 1,
      }),
    );
    expect(breakdown.stepsEff).toBeCloseTo(0.5, 10);
    expect(breakdown.latencyEff).toBeCloseTo(0.5, 10);
    expect(breakdown.qualityEff).toBeCloseTo(0, 10);
    expect(breakdown.successPoints).toBe(0);
    expect(breakdown.stepsPoints).toBeCloseTo(12.5, 10);
    expect(breakdown.latencyPoints).toBeCloseTo(7.5, 10);
    expect(breakdown.qualityPoints).toBeCloseTo(0, 10);
    // 0 + 12.5 + 7.5 + 0 = 20
    expect(breakdown.satisfaction).toBe(20);
  });

  it('效率值 clamp01 边界', () => {
    const early = computeSatisfaction(input({ steps: 4, maxSteps: 12, parSteps: 8 }));
    expect(early.stepsEff).toBe(1);
    const late = computeSatisfaction(input({ steps: 15, maxSteps: 12, parSteps: 8 }));
    expect(late.stepsEff).toBe(0);
    const atPar = computeSatisfaction(input({ steps: 8, maxSteps: 12, parSteps: 8 }));
    expect(atPar.stepsEff).toBe(1);
    const flat = computeSatisfaction(input({ steps: 7, maxSteps: 8, parSteps: 8 }));
    expect(flat.stepsEff).toBe(1);
    const beyond = computeSatisfaction(input({ steps: 9, maxSteps: 8, parSteps: 8 }));
    expect(beyond.stepsEff).toBe(0);

    expect(computeSatisfaction(input({ avgResponseSeconds: 3 })).latencyEff).toBe(0);
    expect(computeSatisfaction(input({ avgResponseSeconds: 4.5 })).latencyEff).toBe(0);
    expect(computeSatisfaction(input({ avgResponseSeconds: -1 })).latencyEff).toBe(1);
  });

  it('质量分项 clamp01：满信任满把握零风险封顶 1，差质量高惩罚下限 0', () => {
    const best = computeSatisfaction(input({ trust: 100, confidence: 100, risk: 0 }));
    expect(best.qualityEff).toBe(1);
    expect(best.qualityPoints).toBe(20);

    const worst = computeSatisfaction(
      input({
        trust: 0,
        confidence: 0,
        risk: 100,
        hallucinationCount: 5,
        unverifiedStatements: 10,
        fatalIndicator: 1,
      }),
    );
    expect(worst.qualityEff).toBe(0);
    expect(worst.qualityPoints).toBe(0);
  });

  it('总分 clamp 到 0..100', () => {
    const max = computeSatisfaction(
      input({
        passed: true,
        steps: 8,
        maxSteps: 12,
        parSteps: 8,
        avgResponseSeconds: 0,
        trust: 100,
        confidence: 100,
        risk: 0,
      }),
    );
    expect(max.satisfaction).toBe(100);

    const min = computeSatisfaction(
      input({
        passed: false,
        steps: 12,
        maxSteps: 12,
        parSteps: 8,
        avgResponseSeconds: 3,
        trust: 0,
        risk: 100,
        hallucinationCount: 1,
        unverifiedStatements: 1,
        fatalIndicator: 1,
      }),
    );
    expect(min.satisfaction).toBe(0);
  });

  it('确定性：相同输入相同结果，不修改输入也不读时钟/随机数', () => {
    const original = input({ passed: false, steps: 9, avgResponseSeconds: 0.9 });
    const snapshot = { ...original };
    const first = computeSatisfaction(original);
    const second = computeSatisfaction(original);
    expect(first).toEqual(second);
    expect(original).toEqual(snapshot);

    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date('2030-01-01T00:00:00.000Z'));
      expect(computeSatisfaction(original)).toEqual(first);
      vi.setSystemTime(new Date('2001-01-01T00:00:00.000Z'));
      expect(computeSatisfaction(original)).toEqual(first);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('computeSatisfactionFromState 口径', () => {
  it('从状态/结果取值：步数、信任/把握/风险、通关、幻觉、fatal', () => {
    const breakdown = computeSatisfactionFromState({
      state: stateOf({
        step: 4,
        maxSteps: 12,
        parSteps: 4,
        trust: 80,
        confidence: 80,
        risk: 20,
        responseBaseSeconds: 3,
        responseActions: 2,
      }),
      result: resultOf({ passed: true, fatal: false, hallucinationCount: 0 }),
    });
    expect(breakdown.passed).toBe(true);
    expect(breakdown.steps).toBe(4);
    expect(breakdown.maxSteps).toBe(12);
    expect(breakdown.parSteps).toBe(4);
    expect(breakdown.trust).toBe(80);
    expect(breakdown.confidence).toBe(80);
    expect(breakdown.risk).toBe(20);
    expect(breakdown.hallucinationCount).toBe(0);
    expect(breakdown.fatalIndicator).toBe(0);
    expect(breakdown.unverifiedStatements).toBe(0);
    expect(breakdown.avgResponseSeconds).toBeCloseTo(1.5, 10);
    expect(breakdown.stepsEff).toBeCloseTo(1, 10);
    expect(breakdown.latencyEff).toBeCloseTo(0.5, 10);
    expect(breakdown.qualityEff).toBeCloseTo(0.8, 10);
    // 40 + 25 + 7.5 + 16 = 88.5 → 89
    expect(breakdown.satisfaction).toBe(89);
  });

  it('fatalIndicator 取 result.fatal 布尔（0/1），hallucinationCount 取 result.hallucinationCount', () => {
    const breakdown = computeSatisfactionFromState({
      state: stateOf({ trust: 80, confidence: 80, risk: 20 }),
      result: resultOf({
        passed: false,
        fatal: true,
        fatalReason: 'hallucination',
        hallucinationCount: 2,
      }),
    });
    expect(breakdown.passed).toBe(false);
    expect(breakdown.fatalIndicator).toBe(1);
    expect(breakdown.hallucinationCount).toBe(2);
    expect(breakdown.successPoints).toBe(0);
    // 0.8 - 0.15*2 - 0.25 = 0.25
    expect(breakdown.qualityEff).toBeCloseTo(0.25, 10);
    expect(breakdown.qualityPoints).toBeCloseTo(5, 10);
  });

  it('未核验陈述：每条 statement 去重后封顶 3 再累计', () => {
    const statements = [
      statementOf(['a', 'a', 'b', 'c', 'd']),
      statementOf(['x']),
      statementOf([]),
      statementOf(['a', 'a', 'a', 'a']),
      statementOf(['p', 'q', 'r']),
    ];
    const breakdown = computeSatisfactionFromState({
      state: stateOf({ trust: 80, confidence: 80, risk: 20, statements }),
      result: resultOf({ passed: true, fatal: false, hallucinationCount: 0 }),
    });
    expect(breakdown.unverifiedStatements).toBe(3 + 1 + 0 + 1 + 3);
    // 0.8 - 0.05 * 8 = 0.4
    expect(breakdown.qualityEff).toBeCloseTo(0.4, 10);
    expect(breakdown.qualityPoints).toBeCloseTo(8, 10);
  });

  it('无生成类动作时延迟效率取中性 0.5（不白送满分）', () => {
    const breakdown = computeSatisfactionFromState({
      state: stateOf({ responseBaseSeconds: 5, responseActions: 0 }),
      result: resultOf(),
    });
    expect(breakdown.avgResponseSeconds).toBeCloseTo(1.5, 10);
    expect(breakdown.latencyEff).toBe(0.5);
  });

  it('工具查询耗时不参与生成均时：说话 0.6s 不被 read_file 1.0s 平均拉低或拉高', () => {
    const breakdown = computeSatisfactionFromState({
      state: stateOf({
        responseBaseSeconds: 0.6 + 1.0,
        responseActions: 2,
        toolNames: ['read_file'],
      }),
      result: resultOf(),
    });
    expect(breakdown.avgResponseSeconds).toBeCloseTo(0.6, 10);
    expect(breakdown.latencyEff).toBeCloseTo(0.8, 10);
  });

  it('reasoningSpeed 缺省 1.0；显式速度按 base/speed/actions 计算', () => {
    const state = stateOf({ responseBaseSeconds: 3.6, responseActions: 2 });
    const normal = computeSatisfactionFromState({
      state,
      result: resultOf(),
    });
    expect(normal.avgResponseSeconds).toBeCloseTo(1.8, 10);
    expect(normal.latencyEff).toBeCloseTo(0.4, 10);

    const fast = computeSatisfactionFromState({
      state,
      result: resultOf(),
      reasoningSpeed: 2,
    });
    expect(fast.avgResponseSeconds).toBeCloseTo(0.9, 10);
    expect(fast.latencyEff).toBeCloseTo(0.7, 10);
    expect(fast.satisfaction).toBeGreaterThan(normal.satisfaction);
  });

  it('知识收藏不进入满意度输入与输出', () => {
    const breakdown = computeSatisfactionFromState({
      state: stateOf(),
      result: resultOf(),
    });
    expect('intelligence' in breakdown).toBe(false);
  });

  it('确定性：同一状态两次调用结果一致', () => {
    const state = stateOf({
      responseBaseSeconds: 2.4,
      responseActions: 3,
      statements: [statementOf(['u1', 'u1', 'u2'])],
    });
    const result = resultOf({ passed: false, fatal: true, hallucinationCount: 1 });
    const first = computeSatisfactionFromState({ state, result });
    const second = computeSatisfactionFromState({ state, result });
    expect(first).toEqual(second);
    expect(first.fatalIndicator).toBe(1);
    expect(first.unverifiedStatements).toBe(2);
    expect(first.hallucinationCount).toBe(1);
  });
});
