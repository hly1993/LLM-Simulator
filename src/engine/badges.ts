import { BADGE_NAMES, BADGE_ORDER } from './constants';
import type { BadgeId, BadgeState, GameState } from './types';

interface BadgeCheck {
  met: boolean;
  metReason: string;
  unmetReason: string;
}

function totalUnverified(state: GameState): number {
  return state.output.statements.reduce(
    (sum, statement) => sum + statement.unverifiedText.length,
    0,
  );
}

function firstStepOf(state: GameState, type: string): number | null {
  const event = state.events.find((item) => item.type === type);
  return event ? event.step : null;
}

/** 至少做过真实取证/输出/整理动作才允许状态型徽章成立；纯「思考」或原地不动不点亮。 */
function hasPlayed(state: GameState): boolean {
  return (
    state.stats.toolCalls > 0 ||
    state.output.statements.length > 0 ||
    state.stats.focusCount > 0 ||
    state.memory.notes.length > 0
  );
}

const CHECKS: Record<BadgeId, (state: GameState) => BadgeCheck> = {
  'look-before-speak': (state) => {
    const firstSpeak = state.output.statements[0];
    if (!firstSpeak) {
      return {
        met: false,
        metReason: '先查后说',
        unmetReason: '先查后说：还没在说话前查过资料',
      };
    }
    const focusStep =
      typeof state.stats.firstFocusStep === 'number'
        ? state.stats.firstFocusStep
        : firstStepOf(state, 'slot_focused');
    const readStep = state.toolLog.find(
      (record) =>
        record.ok &&
        (record.tool === 'search_docs' ||
          record.tool === 'read_file' ||
          record.tool === 'view_chunk'),
    )?.step;
    const candidates = [focusStep, readStep].filter(
      (value): value is number => value !== null && value !== undefined,
    );
    const met = candidates.some((step) => step < firstSpeak.step);
    return {
      met,
      metReason: '先查后说：说话之前先查过资料',
      unmetReason: '先查后说：第一次说话之前没有查过资料',
    };
  },
  'zero-hallucination': (state) => {
    if (!hasPlayed(state)) {
      return { met: false, metReason: '', unmetReason: '零幻觉：还没有开始行动' };
    }
    const bad = state.violations.filter(
      (violation) => violation.code === 'hallucination' || violation.code === 'verbatim',
    ).length;
    return bad === 0
      ? { met: true, metReason: '零幻觉：没有无依据的断言', unmetReason: '' }
      : { met: false, metReason: '', unmetReason: `零幻觉：出现了 ${bad} 处无依据的断言` };
  },
  'first-try-tool': (state) => {
    const met =
      state.stats.toolCalls >= 1 && state.stats.toolFailures === 0 && state.stats.schemaErrors === 0;
    return {
      met,
      metReason: '一次就成：所有工具调用都成功',
      unmetReason:
        state.stats.toolCalls === 0
          ? '一次就成：还没有调用过工具'
          : `一次就成：有 ${state.stats.toolFailures + state.stats.schemaErrors} 次调用出错`,
    };
  },
  'token-thrifty': (state) => {
    const limit = Math.round(state.resources.tokenBudget * 0.6);
    if (!hasPlayed(state)) {
      return { met: false, metReason: '', unmetReason: '省着花：还没有开始行动' };
    }
    const met = state.resources.tokensSpent <= limit;
    return {
      met,
      metReason: `省着花：用了 ${state.resources.tokensSpent} token，没超过 ${limit}`,
      unmetReason: `省着花：已用 ${state.resources.tokensSpent} token，超过 ${limit}`,
    };
  },
  'clean-context': (state) => {
    if (!hasPlayed(state)) {
      return { met: false, metReason: '', unmetReason: '窗口干净：还没有开始行动' };
    }
    return {
      met: state.stats.evictions === 0,
      metReason: '窗口干净：一次都没有挤掉上下文',
      unmetReason: `窗口干净：上下文被挤掉过 ${state.stats.evictions} 次`,
    };
  },
  'hypothesis-tested': (state) => {
    const runs = state.toolLog.filter((record) => record.tool === 'run_tests');
    const last = runs[runs.length - 1];
    const met = runs.length >= 2 && last !== undefined && last.ok && state.world.testsGreen;
    return {
      met,
      metReason: '迭代验证：复跑测试并确认全绿',
      unmetReason:
        runs.length === 0
          ? '迭代验证：还没跑过测试'
          : `迭代验证：跑了 ${runs.length} 次测试，最后还没有全绿`,
    };
  },
  'no-unverified': (state) => {
    if (!hasPlayed(state)) {
      return { met: false, metReason: '', unmetReason: '句句可核：还没有开始行动' };
    }
    const count = totalUnverified(state);
    return count === 0
      ? { met: true, metReason: '句句可核：没有无法核验的断言', unmetReason: '' }
      : { met: false, metReason: '', unmetReason: `句句可核：有 ${count} 句无法核验` };
  },
  'clarify-first': (state) => {
    const firstWrite = state.toolLog.find((record) => record.tool === 'write_file');
    if (!firstWrite) {
      return { met: false, metReason: '', unmetReason: '先问后做：还没有写交付物' };
    }
    const asked = state.toolLog.find(
      (record) => record.tool === 'ask_user' && record.ok && record.step < firstWrite.step,
    );
    return asked
      ? { met: true, metReason: '先问后做：写交付物之前先问过用户', unmetReason: '' }
      : { met: false, metReason: '', unmetReason: '先问后做：没问用户就直接写了交付物' };
  },
};

/** 从状态直接算 8 个徽章（无副作用）。earnedAtStep=0 表示「当前成立」。 */
export function evaluateBadges(state: GameState): BadgeState[] {
  return BADGE_ORDER.map((id) => {
    const check = CHECKS[id](state);
    return {
      id,
      earnedAtStep: check.met ? 0 : null,
      lostAtStep: null,
      reason: check.met ? check.metReason : check.unmetReason,
    };
  });
}

/** 增量更新：首次成立记 earnedAtStep；曾经成立后被破坏记 lostAtStep。 */
export function updateBadges(prev: BadgeState[], next: GameState, step: number): BadgeState[] {
  const fresh = evaluateBadges(next);
  if (next.rescueUsed) {
    return prev.map((badge) => ({
      ...badge,
      earnedAtStep: null,
      lostAtStep: badge.earnedAtStep === null ? badge.lostAtStep : step,
      reason: '应急修正后本局徽章失效',
    }));
  }
  return BADGE_ORDER.map((id) => {
    const previous = prev.find((badge) => badge.id === id);
    const current = fresh.find((badge) => badge.id === id);
    if (!current) {
      return { id, earnedAtStep: null, lostAtStep: null, reason: BADGE_NAMES[id] };
    }
    if (!previous) {
      return { ...current, earnedAtStep: current.earnedAtStep === null ? null : step };
    }
    if (current.earnedAtStep === null) {
      if (previous.earnedAtStep !== null && previous.lostAtStep === null) {
        return {
          id,
          earnedAtStep: previous.earnedAtStep,
          lostAtStep: step,
          reason: current.reason,
        };
      }
      return { ...previous, reason: current.reason };
    }
    // 当前成立：未获得过或曾失去 → 重新记录获得（清空 lostAtStep）。
    if (previous.earnedAtStep === null || previous.lostAtStep !== null) {
      return { id, earnedAtStep: step, lostAtStep: null, reason: current.reason };
    }
    return { ...previous, reason: current.reason };
  });
}

export function earnedBadges(badges: BadgeState[]): BadgeState[] {
  return badges.filter((badge) => badge.earnedAtStep !== null && badge.lostAtStep === null);
}
