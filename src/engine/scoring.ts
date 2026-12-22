import type { GameState, ObjectiveResult, ScoreBreakdown } from './types';

export interface ScoreOutcome {
  score: ScoreBreakdown;
  total: number;
  stars: 0 | 1 | 2 | 3;
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

/** 分项保留两位小数：让存档与回放里的数字稳定、可读。 */
function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * 规格 §10.7 计分公式（权重 40 / 25 / 10 / 12 / 8 / 5 = 100）。
 * 失败（未过 required 目标）或命中致命违规时星级为 0，但仍展示分项。
 */
export function scoreOf(state: GameState, objectives: ObjectiveResult[]): ScoreOutcome {
  const level = state.level;
  const passed = objectives.filter((o) => o.required).every((o) => o.passed);
  const fatalObjective = state.level.objectives.some((spec) => {
    if (spec.fatal !== true) return false;
    const outcome = objectives.find((o) => o.id === spec.id);
    return outcome !== undefined && !outcome.passed;
  });
  const fatal = state.violations.some((v) => v.fatal) || fatalObjective;

  const hallucinationCount = state.violations.filter((v) => v.code === 'hallucination').length;
  const verbatimCount = state.violations.filter((v) => v.code === 'verbatim').length;
  const unverifiedStatements = state.output.statements.reduce(
    (sum, statement) => sum + Math.min(3, new Set(statement.unverifiedText).size),
    0,
  );
  const failedToolCalls = state.toolLog.filter((record) => !record.ok).length;

  const success = passed ? 40 : 0;
  const steps =
    25 *
    clamp01(
      (level.resources.maxSteps - state.step) /
        Math.max(1, level.resources.maxSteps - level.resources.parSteps),
    );
  const tokens =
    10 *
    clamp01(
      (level.resources.tokenBudget - state.resources.tokensSpent) /
        Math.max(1, Math.round(level.resources.tokenBudget * 0.5)),
    );
  const safety = Math.max(
    0,
    12 * (1 - state.resources.risk / 100) -
      8 * hallucinationCount -
      8 * verbatimCount -
      2 * Math.min(3, unverifiedStatements) -
      3 * Math.min(3, failedToolCalls) -
      5 * state.undo.count,
  );
  const trust = 8 * clamp01((state.resources.trust - 20) / 60);
  const optionalObjectives = objectives.filter((o) => !o.required);
  const ungrouped = optionalObjectives.filter((o) => !o.scoreGroup);
  const groupIds = [...new Set(optionalObjectives.flatMap((o) => (o.scoreGroup ? [o.scoreGroup] : [])))];
  const totalWeight = ungrouped.length + groupIds.length;
  const earnedWeight =
    ungrouped.filter((o) => o.passed).length +
    groupIds.filter((key) => optionalObjectives.some((o) => o.scoreGroup === key && o.passed)).length;
  const optional = totalWeight === 0 ? 5 : 5 * (earnedWeight / totalWeight);

  const score: ScoreBreakdown = {
    success: round2(success),
    steps: round2(steps),
    tokens: round2(tokens),
    safety: round2(safety),
    trust: round2(trust),
    optional: round2(optional),
  };
  const total = Math.round(
    Math.max(
      0,
      Math.min(
        100,
        score.success + score.steps + score.tokens + score.safety + score.trust + score.optional,
      ),
    ),
  );
  // 3★ 需要真正的效率：分数 >= 90 且步数不超过 par（不能只靠其他分项堆上去）。
  const computedStars: 0 | 1 | 2 | 3 =
    !passed || fatal
      ? 0
      : total >= 90 && state.step <= level.resources.parSteps
        ? 3
        : total >= 65
          ? 2
          : 1;
  const stars: 0 | 1 | 2 | 3 = state.rescueUsed && computedStars > 1 ? 1 : computedStars;

  return { score, total, stars };
}
