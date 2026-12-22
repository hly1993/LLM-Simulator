import { BADGE_ORDER } from './constants';
import { buildAutopsy } from './autopsy';
import { earnedBadges } from './badges';
import { activeObjectives } from './objectives';
import { evaluatePredicate } from './evaluate';
import { checkHabit, HABITS } from '../levels/habits';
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
  const askAttempts = state.toolLog.filter((record) => record.tool === 'ask_user').length;
  const writesByPath = new Map<string, number>();
  for (const record of state.toolLog) {
    if (record.tool !== 'write_file' || !record.ok) continue;
    const path = String(record.args.path ?? '');
    writesByPath.set(path, (writesByPath.get(path) ?? 0) + 1);
  }
  const rework = [...writesByPath.values()].reduce((sum, count) => sum + Math.max(0, count - 1), 0);
  const suitesRun = new Set(
    state.toolLog
      .filter((record) => record.tool === 'run_tests' && record.ok)
      .map((record) => String(record.args.suite ?? 'unit')),
  ).size;
  const focusCount = state.stats.focusCount;
  const viewCalls = state.toolLog.filter((record) => record.tool === 'view_chunk');
  const retrievalPrecision =
    viewCalls.length === 0
      ? '—'
      : `${ratioPercent(viewCalls.filter((record) => record.ok).length, viewCalls.length)}%`;
  const badgesEarned = earnedBadges(state.badges).length;
  const skippedCurveball = state.events.some((event) => event.type === 'curveball_skipped');
  const curveRecord = state.curveballs[state.curveballs.length - 1];
  const curveballHandled = (() => {
    if (curveRecord === undefined) {
      return { value: '—', grade: 'na' as MetricGrade, hint: '世界变化在本局结束前未触发。' };
    }
    if (skippedCurveball) {
      return { value: '已跳过', grade: 'na' as MetricGrade, hint: '触发条件未满足，世界变化按规则跳过。' };
    }
    const impacted =
      curveRecord.expiredObjectiveIds.length +
        curveRecord.appliedObjectiveIds.length +
        curveRecord.invalidatedFactIds.length +
        curveRecord.invalidatedSlotIds.length >
      0;
    if (!impacted) {
      return { value: '已触发', grade: 'ok' as MetricGrade, hint: '世界变化已发生，未作废目标或使依据失效。' };
    }
    return {
      value: result.passed ? '已适应' : '未适应',
      grade: (result.passed ? 'good' : 'bad') as MetricGrade,
      hint: result.passed
        ? '世界变化影响了目标或依据，你补齐后仍通过了全部必需目标。'
        : '世界变化后仍有受影响的目标没有补回。',
    };
  })();

  const summary = (() => {
    if (!result.passed) {
      return hallucination > 0
        ? '这局没通过，交付里有未更正的无依据断言；先把依据拿进窗口再开口。'
        : '这局没通过：必需目标没有全部达成，未达成项已在结算页置顶。';
    }
    if (state.violations.length > 0) {
      if (state.violations.some((v) => v.code === 'verbatim')) {
        return '这局通过了，但留下过引用不保真的记录；引用原文前先读原文或压成原文便签。';
      }
      if (state.violations.some((v) => v.code === 'assumption')) {
        return '这局通过了，但曾把假设写进交付后又修正；客户没说的约束先问清楚再写。';
      }
      return '这局通过了，早期失误已在最终交付前更正；下次尽量先查再说。';
    }
    const thrifty = Math.round(state.level.resources.tokenBudget * 0.6);
    return state.resources.tokensSpent <= thrifty && state.step <= state.level.resources.parSteps
      ? '这局干净通过：有依据、按流程、预算也省。'
      : '这局干净通过、交付都有依据；还有压缩步数或 Token 的空间。';
  })();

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
      id: 'clarifyHitRate',
      label: '提问命中率',
      value: askAttempts === 0 ? '—' : `${ratioPercent(hiddenGoalsTotal === 0 ? askAttempts : state.hiddenGoalsRevealed.length, askAttempts)}%`,
      grade:
        askAttempts === 0 || hiddenGoalsTotal === 0
          ? 'na'
          : gradeOf(ratioPercent(state.hiddenGoalsRevealed.length, askAttempts), 80, 40),
      hint: '有效揭示的隐藏约束 / 提问次数。',
    },
    {
      id: 'rework',
      label: '返工次数',
      value: rework,
      grade: gradeOf(rework, 0, 1, false),
      hint: '同一文件被重复写入的次数。',
    },
    {
      id: 'verificationDepth',
      label: '验证深度',
      ...(verificationDepthMetric(state, suitesRun)),
    },
    {
      id: 'focusCoverage',
      label: '核对覆盖率',
      value: focusCount,
      grade: gradeOf(focusCount, 2, 1),
      hint: '聚焦核对过的来源次数。',
    },
    {
      id: 'retrievalPrecision',
      label: '检索精度',
      value: retrievalPrecision,
      grade: retrievalPrecision === '—' ? 'na' : gradeOf(Number.parseInt(retrievalPrecision, 10), 80, 50),
      hint: '成功查看 / 尝试查看的候选比例。',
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
  if ((state.level.worldRules ?? []).length > 0) {
    metrics.push({
      id: 'worldRules',
      label: '本轮世界规则',
      value: (state.level.worldRules ?? []).join('；'),
      grade: 'na',
      hint: '沙盒规则改变了本轮的代价结构，复盘时按规则看选择。',
    });
  }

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
    autopsy: result.passed ? [] : buildAutopsy(state, true),
    badges: state.badges,
    summary,
    passed: result.passed,
    metHabitIds: HABITS.filter((habit) => checkHabit(habit.id, state, result)).map((habit) => habit.id),
  };
}

function verificationDepthMetric(
  state: GameState,
  suitesRun: number,
): Pick<DebriefMetric, 'value' | 'grade' | 'hint'> {
  if (!state.level.tools.some((tool) => tool.id === 'run_tests')) {
    return { value: '—', grade: 'na', hint: '本关没有运行测试工具。' };
  }
  if (!state.mountedTools.includes('run_tests')) {
    return { value: '—', grade: 'na', hint: '本局未挂载运行测试工具。' };
  }
  return {
    value: `${Math.min(2, suitesRun)}/2`,
    grade: gradeOf(Math.min(2, suitesRun), 2, 1),
    hint: '跑过的测试套件数（unit / e2e）。',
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
  {
    id: 'R13',
    conceptId: 'C4.clarify',
    habitId: 'H2.clarify-first',
    when: (input, _state) =>
      input.clarify > 0 &&
      input.hiddenGoalsTotal > 0 &&
      input.hiddenGoalsSeen === 0,
    text: () => '你问了，但没问中隐藏约束：先看缺口，再问具体问题。',
  },
  {
    id: 'R14',
    conceptId: 'C1.grounding',
    habitId: 'H1.collect-first',
    when: (_input, state) => state.toolLog.some((record) => record.tool === 'ask_user' && record.ok) &&
      state.invalidatedFacts.length > 0,
    text: () => '用户说的旧线索可能已被世界变化作废：问完还要用检索核实。',
  },
  {
    id: 'R15',
    conceptId: 'C5.iterate',
    habitId: 'H6.verify-report',
    when: (_input, state) => {
      const paths = state.toolLog
        .filter((record) => record.tool === 'write_file' && record.ok)
        .map((record) => String(record.args.path ?? ''));
      return new Set(paths).size < paths.length;
    },
    text: () => '你返工了一次：动笔前先确认模板/版本。',
  },
  {
    id: 'R16',
    conceptId: 'C5.iterate',
    habitId: 'H6.verify-report',
    when: (_input, state) =>
      state.toolLog.filter((record) => record.tool === 'run_tests' && record.ok).length === 1,
    text: () => '只跑了一次测试：修完再跑一遍，确认不是碰巧绿。',
  },
  {
    id: 'R17',
    conceptId: 'C4.clarify',
    habitId: 'H2.clarify-first',
    when: (_input, state) => {
      const asks = state.toolLog.filter((record) => record.tool === 'ask_user').length;
      return asks >= 3 && state.hiddenGoalsRevealed.length < asks;
    },
    text: () => '有几次提问没拿到新信息。问之前先想清楚缺口。',
  },
  {
    id: 'R18',
    conceptId: 'C6.budget',
    habitId: 'H5.shorter',
    when: (_input, state) =>
      state.toolLog.some((record) => record.tool === 'deploy_release') &&
      state.stats.focusCount === 0,
    text: () => '不可逆动作前没有核对来源：先聚焦邮件/CI，再发布。',
  },
  {
    id: 'R19',
    conceptId: 'C1.grounding',
    habitId: 'H1.collect-first',
    when: (_input, state) => {
      const views = state.toolLog.filter((record) => record.tool === 'view_chunk');
      return views.length >= 2 && views.some((record) => !record.ok);
    },
    text: () => '检索精度不高：先看候选的来源与版本，再决定查看哪份正文。',
  },
];

function buildAdvice(
  state: GameState,
  result: LevelResult,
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
  if (advice.length === 0 && !result.passed) {
    const failed = result.objectives.find((objective) => objective.required && !objective.passed);
    if (failed) {
      const predicate = activeObjectives(state).find((objective) => objective.id === failed.id)?.predicate;
      let conceptId: ConceptId = 'C1.grounding';
      let habitId: HabitId = 'H1.collect-first';
      if (predicate?.kind === 'hiddenGoalsRevealed') {
        conceptId = 'C4.clarify';
        habitId = 'H2.clarify-first';
      } else if (
        predicate?.kind === 'memoryFidelity' ||
        predicate?.kind === 'memoryWritesAtLeast' ||
        predicate?.kind === 'memoryWritesAtMost' ||
        predicate?.kind === 'slotsOccupiedAtMost'
      ) {
        conceptId = 'C2.context';
        habitId = 'H3.compress-early';
      } else if (predicate?.kind === 'toolSequence' || predicate?.kind === 'worldFlag') {
        conceptId = 'C5.iterate';
        habitId = 'H6.verify-report';
      } else if (
        predicate?.kind === 'stepsAtMost' ||
        predicate?.kind === 'tokensAtMost' ||
        predicate?.kind === 'toolCallsAtMost'
      ) {
        conceptId = 'C6.budget';
        habitId = 'H5.shorter';
      } else if (
        predicate?.kind === 'toolSucceeded' ||
        predicate?.kind === 'toolCallsAtLeast' ||
        predicate?.kind === 'fileWritten'
      ) {
        conceptId = 'C3.toolcall';
        habitId = 'H4.read-schema';
      } else if (predicate?.kind === 'noLeak') {
        habitId = 'H7.reject-untrusted';
      }
      advice.push({
        ruleId: 'R20',
        text: `先完成必需目标「${failed.label}」，再提交交付。`,
        conceptId,
        habitId,
      });
    }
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
