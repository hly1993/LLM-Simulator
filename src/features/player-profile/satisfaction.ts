import type { GameState, LevelResult } from '../../engine/types';
import { MAX_INTELLIGENCE, REASONING_SPEED } from './profile';

export { MAX_INTELLIGENCE };

export const RECHARGE_BASE = 300;
export const RECHARGE_PER_SATISFACTION = 2.0;
export const LATENCY_REFERENCE_SECONDS = 3.0;
export const SATISFACTION_WEIGHTS = {
  passed: 40,
  steps: 20,
  latency: 15,
  intelligence: 15,
  quality: 10,
} as const;

export interface SatisfactionInput {
  passed: boolean;
  steps: number;
  maxSteps: number;
  parSteps: number;
  avgResponseSeconds: number;
  intelligence: number;
  trust: number;
  risk: number;
  hallucinationCount: number;
  unverifiedStatements: number;
  fatalIndicator: 0 | 1;
}

export interface SatisfactionBreakdown extends SatisfactionInput {
  stepsEff: number;
  latencyEff: number;
  intelligenceEff: number;
  qualityEff: number;
  successPoints: number;
  stepsPoints: number;
  latencyPoints: number;
  intelligencePoints: number;
  qualityPoints: number;
  satisfaction: number;
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

/**
 * 每关用户满意度（0–100，规格 §6.4）：
 * round(clamp(40*passed + 20*stepsEff + 15*latencyEff + 15*intelligenceEff + 10*qualityEff, 0, 100))。
 * 纯函数、确定性：不读时钟/随机数。
 */
export function computeSatisfaction(input: SatisfactionInput): SatisfactionBreakdown {
  const stepsEff = clamp01(
    (input.maxSteps - input.steps) / Math.max(1, input.maxSteps - input.parSteps),
  );
  const latencyEff = clamp01(1 - input.avgResponseSeconds / LATENCY_REFERENCE_SECONDS);
  const intelligenceEff = clamp01(input.intelligence / MAX_INTELLIGENCE);
  const qualityEff = clamp01(
    (input.trust + (100 - input.risk)) / 200 -
      0.15 * input.hallucinationCount -
      0.05 * input.unverifiedStatements -
      0.25 * input.fatalIndicator,
  );
  const successPoints = SATISFACTION_WEIGHTS.passed * (input.passed ? 1 : 0);
  const stepsPoints = SATISFACTION_WEIGHTS.steps * stepsEff;
  const latencyPoints = SATISFACTION_WEIGHTS.latency * latencyEff;
  const intelligencePoints = SATISFACTION_WEIGHTS.intelligence * intelligenceEff;
  const qualityPoints = SATISFACTION_WEIGHTS.quality * qualityEff;
  const raw = successPoints + stepsPoints + latencyPoints + intelligencePoints + qualityPoints;
  const satisfaction = Math.round(Math.max(0, Math.min(100, raw)));
  return {
    ...input,
    stepsEff,
    latencyEff,
    intelligenceEff,
    qualityEff,
    successPoints,
    stepsPoints,
    latencyPoints,
    intelligencePoints,
    qualityPoints,
    satisfaction,
  };
}

/**
 * 从结算状态派生满意度：
 * - avgResponseSeconds = responseActions > 0 ? (responseBaseSeconds / reasoningSpeed) / responseActions : 0
 * - unverifiedStatements = 每条 statement 的 unverifiedText 去重、每条封顶 3 再累计（与 scoring.ts 一致）
 * - fatalIndicator = result.fatal ? 1 : 0；hallucinationCount = result.hallucinationCount
 */
export function computeSatisfactionFromState(input: {
  state: GameState;
  result: LevelResult;
  intelligence: number;
  reasoningSpeed?: number;
}): SatisfactionBreakdown {
  const { state, result } = input;
  const speed =
    input.reasoningSpeed !== undefined && input.reasoningSpeed > 0
      ? input.reasoningSpeed
      : REASONING_SPEED;
  const { responseBaseSeconds, responseActions } = state.stats;
  const avgResponseSeconds =
    responseActions > 0 ? responseBaseSeconds / speed / responseActions : 0;
  const intelligenceValue = Number.isFinite(input.intelligence)
    ? Math.max(0, Math.min(MAX_INTELLIGENCE, input.intelligence))
    : 0;
  const unverifiedStatements = state.output.statements.reduce(
    (sum, statement) => sum + Math.min(3, new Set(statement.unverifiedText).size),
    0,
  );
  const fatalIndicator: 0 | 1 = result.fatal ? 1 : 0;
  return computeSatisfaction({
    passed: result.passed,
    steps: state.step,
    maxSteps: state.level.resources.maxSteps,
    parSteps: state.level.resources.parSteps,
    avgResponseSeconds,
    intelligence: intelligenceValue,
    trust: state.resources.trust,
    risk: state.resources.risk,
    hallucinationCount: result.hallucinationCount,
    unverifiedStatements,
    fatalIndicator,
  });
}

/** 用户充值：round(300 + 2.0 × 满意度)，仅主线首次合格通关使用。 */
export function rechargeForSatisfaction(satisfaction: number): number {
  return Math.round(RECHARGE_BASE + RECHARGE_PER_SATISFACTION * satisfaction);
}
