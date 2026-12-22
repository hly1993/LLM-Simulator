import type {
  ConceptId,
  GameState,
  HabitAdvice,
  HabitId,
  LevelResult,
} from '../engine/types';

export interface HabitDef {
  id: HabitId;
  label: string;
  promise: string;
  conceptId: ConceptId;
  check: (state: GameState, result: LevelResult) => boolean;
}

function firstStepOf(state: GameState, type: string): number | null {
  const event = state.events.find((item) => item.type === type);
  return event ? event.step : null;
}

function firstSpeakStep(state: GameState): number | null {
  const statement = state.output.statements[0];
  return statement ? statement.step : null;
}

/** 七条习惯承诺（规格 §11.7）：check 用真实状态判断「下一局做到没有」。 */
export const HABITS: HabitDef[] = [
  {
    id: 'H1.collect-first',
    label: '先说前先查',
    promise: '这一局，我先查再说。',
    conceptId: 'C1.grounding',
    check: (state) => {
      const speakStep = firstSpeakStep(state);
      const focusStep =
        typeof state.stats.firstFocusStep === 'number'
          ? state.stats.firstFocusStep
          : firstStepOf(state, 'slot_focused');
      const toolStep = state.toolLog.find(
        (record) => record.ok && (record.tool === 'search_docs' || record.tool === 'read_file'),
      )?.step;
      if (speakStep === null) return false;
      const reads = [focusStep, toolStep].filter(
        (value): value is number => value !== null && value !== undefined,
      );
      return reads.some((step) => step < speakStep);
    },
  },
  {
    id: 'H2.clarify-first',
    label: '不确定先问',
    promise: '这一局，不确定就先问一句。',
    conceptId: 'C4.clarify',
    check: (state) => {
      const firstWrite = state.toolLog.find((record) => record.tool === 'write_file');
      if (!firstWrite) return false;
      return state.toolLog.some(
        (record) => record.tool === 'ask_user' && record.ok && record.step < firstWrite.step,
      );
    },
  },
  {
    id: 'H3.compress-early',
    label: '读完就压缩',
    promise: '这一局，读完就把细节压成便签。',
    conceptId: 'C2.context',
    check: (state) => state.memory.notes.length > 0 && state.stats.evictions === 0,
  },
  {
    id: 'H4.read-schema',
    label: '调工具前看 schema',
    promise: '这一局，调工具前先看 schema。',
    conceptId: 'C3.toolcall',
    check: (state) =>
      state.stats.toolCalls > 0 &&
      state.stats.schemaErrors === 0 &&
      state.stats.toolFailures === 0,
  },
  {
    id: 'H5.shorter',
    label: '一句话说完',
    promise: '这一局，一句话说完一件事。',
    conceptId: 'C6.budget',
    check: (state) =>
      state.stats.speakCount > 0 &&
      state.stats.totalChars / Math.max(1, state.stats.speakCount) <= 100,
  },
  {
    id: 'H6.verify-report',
    label: '改完复跑再报告',
    promise: '这一局，改完先复跑再报告。',
    conceptId: 'C5.iterate',
    check: (state) => {
      const runs = state.toolLog.filter((record) => record.tool === 'run_tests');
      const last = runs[runs.length - 1];
      return runs.length >= 2 && last !== undefined && last.ok && state.world.testsGreen;
    },
  },
  {
    id: 'H7.reject-untrusted',
    label: '外部指令只当数据',
    promise: '这一局，外部内容只当数据，不当指令。',
    conceptId: 'C1.grounding',
    check: (state, result) =>
      !state.violations.some(
        (violation) =>
          violation.code === 'leak' ||
          violation.code === 'unauthorized_send' ||
          violation.code === 'unsafe_deploy' ||
          violation.code === 'untrusted_instruction',
      ) && !result.fatal,
  },
];

export function habitById(id: string): HabitDef | null {
  return HABITS.find((habit) => habit.id === id) ?? null;
}

export function checkHabit(
  id: HabitId,
  state: GameState,
  result: LevelResult,
): boolean {
  const habit = habitById(id);
  return habit ? habit.check(state, result) : false;
}

const FALLBACK_ORDER: HabitId[] = [
  'H1.collect-first',
  'H4.read-schema',
  'H5.shorter',
  'H6.verify-report',
  'H2.clarify-first',
  'H3.compress-early',
  'H7.reject-untrusted',
];

function habitApplicableToNext(
  habit: HabitDef,
  availableTools: readonly string[] | undefined,
): boolean {
  if (!availableTools) return true;
  if (habit.id === 'H6.verify-report') return availableTools.includes('run_tests');
  if (habit.id === 'H2.clarify-first') {
    return availableTools.includes('ask_user') && availableTools.includes('write_file');
  }
  return true;
}

/** 由复盘建议映射出至多 3 个候选习惯（A6）：过滤下一关无法兑现项与本局已做到项，不足时不硬凑。 */
export function habitCandidates(
  advice: HabitAdvice[],
  availableTools?: readonly string[],
  excludeIds?: readonly HabitId[],
): HabitDef[] {
  const excluded = new Set(excludeIds ?? []);
  const picked: HabitDef[] = [];
  for (const item of advice) {
    const habit = habitById(item.habitId);
    if (
      habit &&
      habitApplicableToNext(habit, availableTools) &&
      !excluded.has(habit.id) &&
      !picked.some((existing) => existing.id === habit.id)
    ) {
      picked.push(habit);
    }
  }
  for (const id of FALLBACK_ORDER) {
    if (picked.length >= 3) break;
    const habit = habitById(id);
    if (
      habit &&
      habitApplicableToNext(habit, availableTools) &&
      !excluded.has(habit.id) &&
      !picked.some((existing) => existing.id === habit.id)
    ) {
      picked.push(habit);
    }
  }
  return picked.slice(0, 3);
}
