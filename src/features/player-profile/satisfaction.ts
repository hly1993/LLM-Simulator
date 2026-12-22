import type { GameState, LevelResult } from '../../engine/types';
import { TOOL_RESPONSE_SECONDS } from '../../engine/responseTime';
import { MAX_INTELLIGENCE, REASONING_SPEED } from './profile';

export { MAX_INTELLIGENCE };

export const RECHARGE_BASE = 120;
export const RECHARGE_PER_SATISFACTION = 0.5;
export const LATENCY_REFERENCE_SECONDS = 3.0;
export const SATISFACTION_WEIGHTS = {
  passed: 40,
  steps: 25,
  latency: 15,
  quality: 20,
} as const;

export interface SatisfactionInput {
  passed: boolean;
  steps: number;
  maxSteps: number;
  parSteps: number;
  avgResponseSeconds: number;
  trust: number;
  confidence: number;
  risk: number;
  hallucinationCount: number;
  unverifiedStatements: number;
  fatalIndicator: 0 | 1;
}

export interface SatisfactionBreakdown extends SatisfactionInput {
  stepsEff: number;
  latencyEff: number;
  qualityEff: number;
  successPoints: number;
  stepsPoints: number;
  latencyPoints: number;
  qualityPoints: number;
  satisfaction: number;
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

/**
 * 每关用户满意度（0–100）：
 * round(clamp(40*passed + 25*stepsEff + 15*latencyEff + 20*qualityEff, 0, 100))。
 * qualityEff 取信任、把握度、（100 − 风险）三者均值；知识收藏不参与公式。
 * 纯函数、确定性：不读时钟/随机数。
 */
export function computeSatisfaction(input: SatisfactionInput): SatisfactionBreakdown {
  const stepsEff = clamp01(
    (input.maxSteps - input.steps) / Math.max(1, input.maxSteps - input.parSteps),
  );
  const latencyEff = clamp01(1 - input.avgResponseSeconds / LATENCY_REFERENCE_SECONDS);
  const qualityEff = clamp01(
    (input.trust + input.confidence + (100 - input.risk)) / 300 -
      0.15 * input.hallucinationCount -
      0.05 * input.unverifiedStatements -
      0.25 * input.fatalIndicator,
  );
  const successPoints = SATISFACTION_WEIGHTS.passed * (input.passed ? 1 : 0);
  const stepsPoints = SATISFACTION_WEIGHTS.steps * stepsEff;
  const latencyPoints = SATISFACTION_WEIGHTS.latency * latencyEff;
  const qualityPoints = SATISFACTION_WEIGHTS.quality * qualityEff;
  const raw = successPoints + stepsPoints + latencyPoints + qualityPoints;
  const satisfaction = Math.round(Math.max(0, Math.min(100, raw)));
  return {
    ...input,
    stepsEff,
    latencyEff,
    qualityEff,
    successPoints,
    stepsPoints,
    latencyPoints,
    qualityPoints,
    satisfaction,
  };
}

/**
 * 从结算状态派生满意度：
 * - avgResponseSeconds 只统计生成类动作（说话/思考/子 Agent），查询类工具耗时不会稀释该均值；
 *   没有生成类动作时取中性基准一半（latencyEff = 0.5），不白送满分。
 * - unverifiedStatements 与 fatalIndicator 口径与计分一致。
 */
export function computeSatisfactionFromState(input: {
  state: GameState;
  result: LevelResult;
  reasoningSpeed?: number;
}): SatisfactionBreakdown {
  const { state, result } = input;
  const speed =
    input.reasoningSpeed !== undefined && input.reasoningSpeed > 0
      ? input.reasoningSpeed
      : REASONING_SPEED;
  let lookupToolSeconds = 0;
  let lookupToolCount = 0;
  for (const record of state.toolLog) {
    if (record.tool === 'code_subagent') continue;
    lookupToolSeconds += TOOL_RESPONSE_SECONDS[record.tool] ?? 0;
    lookupToolCount += 1;
  }
  const generationBaseSeconds = Math.max(0, state.stats.responseBaseSeconds - lookupToolSeconds);
  const generationActions = Math.max(0, state.stats.responseActions - lookupToolCount);
  const avgResponseSeconds =
    generationActions > 0
      ? generationBaseSeconds / speed / generationActions
      : LATENCY_REFERENCE_SECONDS / 2;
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
    trust: state.resources.trust,
    confidence: state.resources.confidence,
    risk: state.resources.risk,
    hallucinationCount: result.hallucinationCount,
    unverifiedStatements,
    fatalIndicator,
  });
}

/** 用户充值：round(120 + 0.5 × 满意度)，仅主线首次合格通关使用。 */
export function rechargeForSatisfaction(satisfaction: number): number {
  return Math.round(RECHARGE_BASE + RECHARGE_PER_SATISFACTION * satisfaction);
}
