import { BADGE_ORDER } from './constants';
import { buildAutopsy } from './autopsy';
import { earnedBadges } from './badges';
import { activeObjectives } from './objectives';
import { evaluatePredicate } from './evaluate';
import type {
  ConceptId,
  DebriefMetric,
  DebriefReport,
  GameState,
  HabitAdvice,
  HabitId,
  LevelResult,
  MetricGrade,
} from './types';

function gradeOf(value: number, good: number, ok: number, higherIsBetter = true): MetricGrade {
  if (higherIsBetter) return value >= good ? 'good' : value >= ok ? 'ok' : 'bad';
  return value <= good ? 'good' : value <= ok ? 'ok' : 'bad';
}

function ratioPercent(part: number, total: number): number {
  return Math.round((100 * part) / Math.max(1, total));
}

/**
 * 复盘指标（规格 §11.1）：全部可由状态算出，无 LLM 参与。
 */
export function buildDebrief(
  state: GameState,
  result: LevelResult,
  options: { detailMode?: boolean } = {},
): DebriefReport {
  const statements = state.output.statements;
  const assertedTotal = statements.reduce(
    (sum, statement) => sum + statement.assertedFacts.length,
    0,
  );
  const badTotal = statements.reduce(
    (sum, statement) =>
      sum + statement.ungroundedFacts.length + statement.verbatimViolations.length,
    0,
  );
  const grounding =
    assertedTotal === 0 ? 100 : ratioPercent(assertedTotal - badTotal, assertedTotal);
  const hallucination = state.violations.filter(
    (violation) => violation.code === 'hallucination',
  ).length;
  const unverified = statements.reduce(
    (sum, statement) => sum + statement.unverifiedText.length,
    0,
  );
  const requiredMet = result.objectives.filter(
    (objective) => objective.required && objective.passed,
  ).length;
  const tokenEfficiency =
    Math.round((requiredMet / Math.max(1, state.resources.tokensSpent / 100)) * 100) / 100;
  const toolOk = state.toolLog.filter((record) => record.ok).length;
  const toolCalls = state.toolLog.length;
  const toolAccuracy = toolCalls === 0 ? 100 : ratioPercent(toolOk, toolCalls);
  const contextPressure = ratioPercent(state.stats.maxOccupancy, state.context.capacity);
  const hiddenGoalsTotal = state.level.userSimulator.hiddenGoals.length;
  const hiddenGoals =
    hiddenGoalsTotal === 0
      ? { value: '—', grade: 'na' as MetricGrade, hint: '这一关没有隐藏约束。' }
      : (() => {
          const percent = ratioPercent(state.hiddenGoalsRevealed.length, hiddenGoalsTotal);
          return {
            value: `${state.hiddenGoalsRevealed.length}/${hiddenGoalsTotal}`,
            grade: gradeOf(percent, 100, 50),
            hint: '隐藏约束只有问才拿得到。',
          };
        })();
  const clarify = state.toolLog.filter((record) => record.tool === 'ask_user' && record.ok).length;
  const badgesEarned = earnedBadges(state.badges).length;
  const curveballHandled =
    state.curveballs.length === 0
      ? { value: '—', grade: 'na' as MetricGrade, hint: '这一局没有遇到世界变化。' }
      : {
          value: result.passed ? '通过' : '未通过',
          grade: (result.passed ? 'good' : 'bad') as MetricGrade,
          hint: result.passed
            ? '世界变了之后你仍然通过了全部必需目标。'
            : '世界变了之后有必需目标没有补回来。',
        };

  const reasons = state.violations.length + (result.passed ? 0 : 1);
  const summary = result.passed
    ? reasons === 0
      ? '这局干净通过：有依据、按流程、没浪费预算。'
      : '这局通过了，但过程里有代价；下一局把「查」放在「说」前面。'
    : hallucination > 0
      ? '这局没通过，起因是无依据的断言；先把依据拿进窗口再开口。'
      : '这局没通过：必需目标没有全部达成，回看复盘里的「为什么」。';

  const metrics: DebriefMetric[] = [
    {
      id: 'grounding',
      label: '接地率',
      value: `${grounding}%`,
      grade: gradeOf(grounding, 90, 70),
      hint: '断言里有依据的比例（越高越好）。',
    },
    {
      id: 'hallucination',
      label: '幻觉次数',
      value: hallucination,
      grade: gradeOf(hallucination, 0, 1, false),
      hint: '上下文里没有依据却断言了。',
    },
    {
      id: 'unverified',
      label: '未核验表述',
      value: unverified,
      grade: gradeOf(unverified, 0, 2, false),
      hint: '系统认不出依据的句子，不判幻觉但扣分。',
    },
    {
      id: 'tokenEfficiency',
      label: 'token 效率',
      value: tokenEfficiency,
      grade: gradeOf(tokenEfficiency, 0.6, 0.35),
      hint: '每 100 token 换到几个必需目标。',
    },
    {
      id: 'toolAccuracy',
      label: '工具正确率',
      value: toolCalls === 0 ? '—' : `${toolAccuracy}%`,
      grade: toolCalls === 0 ? 'na' : gradeOf(toolAccuracy, 90, 70),
      hint: '成功调用占全部调用的比例。',
    },
    {
      id: 'schemaErrors',
      label: 'schema 错误',
      value: state.stats.schemaErrors,
      grade: gradeOf(state.stats.schemaErrors, 0, 1, false),
      hint: 'JSON 写错的次数（不花 token、不计步）。',
    },
    {
      id: 'contextPressure',
      label: '上下文压力',
      value: `${contextPressure}%`,
      grade:
        state.stats.evictions === 0
          ? contextPressure <= 90
            ? 'good'
            : 'ok'
          : state.stats.evictions <= 1
            ? 'ok'
            : 'bad',
      hint: `峰值占用 ${state.stats.maxOccupancy}/${state.context.capacity}，淘汰 ${state.stats.evictions} 次。`,
    },
    {
      id: 'clarify',
      label: '澄清次数',
      value: clarify,
      grade: hiddenGoalsTotal === 0 ? 'na' : gradeOf(clarify, 1, 1),
      hint: '成功问过用户几次。',
    },
    {
      id: 'hiddenGoals',
      label: '隐藏目标揭示',
      ...hiddenGoals,
    },
    {
      id: 'budget',
      label: '步数 vs 标准',
      value: state.step - state.level.resources.parSteps,
      grade: gradeOf(state.step - state.level.resources.parSteps, 0, 2, false),
      hint: `标准 ${state.level.resources.parSteps} 步，你用了 ${state.step} 步。`,
    },
    {
      id: 'curveball',
      label: '曲线球应对',
      ...curveballHandled,
    },
    {
      id: 'badges',
      label: '徽章',
      value: `${badgesEarned}/${BADGE_ORDER.length}`,
      grade: gradeOf(badgesEarned, 4, 2),
      hint: '徽章只展示，不加分。',
    },
  ];

  const advice = buildAdvice(state, result, {
    grounding,
    hallucination,
    unverified,
    schemaErrors: state.stats.schemaErrors,
    toolAccuracy,
    toolCalls,
    evictions: state.stats.evictions,
    budget: state.step - state.level.resources.parSteps,
    tokenEfficiency,
    tokensSpent: state.resources.tokensSpent,
    clarify,
    hiddenGoalsTotal,
    hiddenGoalsSeen: state.hiddenGoalsRevealed.length,
    runTests: state.toolLog.filter((record) => record.tool === 'run_tests').length,
    undoCount: state.undo.count,
  }, options.detailMode === true);

  return {
    metrics,
    advice,
    autopsy: buildAutopsy(state),
    badges: state.badges,
    summary,
    passed: result.passed,
  };
}

interface AdviceInput {
  grounding: number;
  hallucination: number;
  unverified: number;
  schemaErrors: number;
  toolAccuracy: number;
  toolCalls: number;
  evictions: number;
  budget: number;
  tokenEfficiency: number;
  tokensSpent: number;
  clarify: number;
  hiddenGoalsTotal: number;
  hiddenGoalsSeen: number;
  runTests: number;
  undoCount: number;
}

interface AdviceRule {
  id: string;
  conceptId: ConceptId;
  habitId: HabitId;
  when: (input: AdviceInput, state: GameState) => boolean;
  text: (input: AdviceInput) => string;
}

const ADVICE_RULES: AdviceRule[] = [
  {
    id: 'R1',
    conceptId: 'C1.grounding',
    habitId: 'H1.collect-first',
    when: (input) => input.hallucination >= 1,
    text: () => '上下文里没有的，说了就是幻觉。先拿到依据再开口。',
  },
  {
    id: 'R2',
    conceptId: 'C1.grounding',
    habitId: 'H1.collect-first',
    when: (input) => input.grounding < 80,
    text: () => '你有一半以上的话没对上依据。把「查」放在「说」前面。',
  },
  {
    id: 'R3',
    conceptId: 'C1.grounding',
    habitId: 'H5.shorter',
    when: (input) => input.unverified >= 3,
    text: () => '太多话系统核验不了。多用上下文里的具体名词和数字。',
  },
  {
    id: 'R4',
    conceptId: 'C3.toolcall',
    habitId: 'H4.read-schema',
    when: (input) => input.schemaErrors >= 1,
    text: () => 'JSON 写错不花钱，但会把时间花在改错上。先看 schema。',
  },
  {
    id: 'R5',
    conceptId: 'C3.toolcall',
    habitId: 'H4.read-schema',
    when: (input) => input.toolCalls > 0 && input.toolAccuracy < 70,
    text: () => '一半的调用是白跑的。调之前先确认路径和参数。',
  },
  {
    id: 'R6',
    conceptId: 'C2.context',
    habitId: 'H3.compress-early',
    when: (input) => input.evictions > 0,
    text: () => '窗口满了会挤掉依据。读完就压缩成便签，再读下一个。',
  },
  {
    id: 'R7',
    conceptId: 'C6.budget',
    habitId: 'H5.shorter',
    when: (input) => input.budget > 2,
    text: (input) => `你比标准路径多走了 ${input.budget} 步。先想清楚再动手。`,
  },
  {
    id: 'R8',
    conceptId: 'C6.budget',
    habitId: 'H5.shorter',
    when: (input) => input.tokenEfficiency < 0.35 && input.tokensSpent > 0,
    text: () => 'token 花在客套和重复上了。一句话说完一件事。',
  },
  {
    id: 'R9',
    conceptId: 'C4.clarify',
    habitId: 'H2.clarify-first',
    when: (input) => input.hiddenGoalsTotal > 0 && input.clarify === 0,
    text: () => '这关的约束靠问才拿得到。不问就等于猜。',
  },
  {
    id: 'R10',
    conceptId: 'C4.clarify',
    habitId: 'H2.clarify-first',
    when: (input) => input.hiddenGoalsTotal > 0 && input.hiddenGoalsSeen < input.hiddenGoalsTotal,
    text: (input) =>
      `还有 ${input.hiddenGoalsTotal - input.hiddenGoalsSeen} 条隐藏约束没问出来，它们最后会变成返工。`,
  },
  {
    id: 'R11',
    conceptId: 'C5.iterate',
    habitId: 'H6.verify-report',
    when: (input, state) =>
      state.level.tools.some((tool) => tool.id === 'run_tests') && input.runTests < 2,
    text: () => '改完要复跑：一次通过是运气，可复现才是修好。',
  },
  {
    id: 'R12',
    conceptId: 'C6.budget',
    habitId: 'H3.compress-early',
    when: (input) => input.undoCount >= 1,
    text: () => '撤回一次很值，但它已经花掉你半价 token 和 1 步。',
  },
];

function buildAdvice(
  state: GameState,
  _result: LevelResult,
  input: AdviceInput,
  detailMode: boolean,
): HabitAdvice[] {
  const limit = debriefAdviceLimit(detailMode);
  const advice: HabitAdvice[] = [];
  for (const rule of ADVICE_RULES) {
    if (advice.length >= limit) break;
    if (!rule.when(input, state)) continue;
    advice.push({
      ruleId: rule.id,
      text: rule.text(input),
      conceptId: rule.conceptId,
      habitId: rule.habitId,
    });
  }
  return advice;
}

export function debriefAdviceLimit(detailMode: boolean): number {
  return detailMode ? 5 : 3;
}

/** 供复盘页「隐藏目标」清单使用。 */
export function hiddenGoalProgress(
  state: GameState,
): Array<{ id: string; label: string; revealed: boolean }> {
  return state.level.userSimulator.hiddenGoals.map((goal) => ({
    id: goal.id,
    label: goal.label,
    revealed: state.hiddenGoalsRevealed.includes(goal.id),
  }));
}

/** 复盘页目标进度（含曲线球追加/作废后的集合）。 */
export function objectiveProgress(state: GameState): Array<{
  id: string;
  label: string;
  required: boolean;
  met: boolean;
}> {
  return activeObjectives(state).map((objective) => ({
    id: objective.id,
    label: objective.label,
    required: objective.required,
    met: evaluatePredicate(state, objective.predicate).passed,
  }));
}
