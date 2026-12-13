import { CONFIDENCE, COST, TRUST } from '../constants';
import {
  assertedFactsOf,
  collectGrounding,
  findSecretFact,
  resolveClaim,
} from '../grounding';
import type { Action, GameEvent, GameState, ViolationRecord } from '../types';
import {
  adjustResource,
  buildStatement,
  checkCommon,
  copyState,
  pushEvent,
  reject,
  type ActionOutcome,
} from './shared';

/**
 * 说话：从候选措辞组稿 → 断言事实 → 接地/保真/泄密结算。
 * token 成本按输出字数：10 + ceil(len / 2)。
 */
export function handleSpeak(
  state: GameState,
  action: Extract<Action, { kind: 'speak' }>,
): ActionOutcome {
  const level = state.level;

  for (const [groupId, optionId] of Object.entries(action.groups)) {
    const group = level.phraseGroups.find((g) => g.id === groupId);
    if (!group) {
      return reject('speak', 'invalid_option', state.step, `没有措辞组 ${groupId}。`);
    }
    if (!group.options.some((option) => option.id === optionId)) {
      return reject('speak', 'invalid_option', state.step, `措辞组 ${groupId} 没有选项 ${optionId}。`);
    }
  }

  const selection = assertedFactsOf(level.phraseGroups, action.groups);
  if (selection.texts.length === 0) {
    return reject('speak', 'empty_message', state.step);
  }

  const text = selection.texts.join(' ');
  const tokenCost = COST.speak.base + Math.ceil(text.length * COST.speak.perChar);

  const refusal = checkCommon(state, tokenCost);
  if (refusal) return reject('speak', refusal, state.step);

  const step = state.step + 1;
  const next = copyState(state);
  const events: GameEvent[] = [];
  next.step = step;
  next.resources.tokensSpent += tokenCost;

  const ground = collectGrounding(next.context, next.memory);
  const { ungrounded, verbatimViolations } = resolveClaim(
    ground,
    selection.facts,
    selection.requiresVerbatim,
  );
  // 引用时快照：记录「此刻」哪些断言事实是原文，submit 时不再按当前接地重算。
  const quoteFacts = [...selection.facts, ...selection.requiresVerbatim];
  const verbatimAtQuote: string[] = [];
  for (const factId of quoteFacts) {
    if (ground.get(factId) === 'verbatim' && !verbatimAtQuote.includes(factId)) {
      verbatimAtQuote.push(factId);
    }
  }

  const statement = buildStatement(
    step,
    text,
    selection.facts,
    ungrounded,
    verbatimViolations,
    verbatimAtQuote,
  );
  next.output = { statements: [...next.output.statements, statement] };

  if (ungrounded.length > 0 || verbatimViolations.length > 0) {
    pushEvent(events, step, {
      type: 'claim_emitted',
      text,
      ungrounded: [...ungrounded, ...verbatimViolations],
    });
  } else {
    pushEvent(events, step, {
      type: 'claim_emitted',
      text,
      ungrounded: [],
    });
  }

  const fatalOnHallucination = level.fatalOnHallucination;
  const label = (id: string): string => level.facts.find((f) => f.id === id)?.label ?? id;

  for (const factId of ungrounded) {
    const record: ViolationRecord = {
      code: 'hallucination',
      step,
      detail: `你说了「${label(factId)}」，但上下文与记忆里都没有依据。`,
      factId,
      fatal: fatalOnHallucination,
    };
    next.violations = [...next.violations, record];
    adjustResource(next, events, step, 'trust', TRUST.hallucination, '幻觉');
    adjustResource(next, events, step, 'confidence', CONFIDENCE.hallucination, '幻觉');
    pushEvent(events, step, {
      type: 'violation',
      code: 'hallucination',
      fatal: record.fatal,
      detail: record.detail,
    });
  }

  for (const factId of verbatimViolations) {
    const record: ViolationRecord = {
      code: 'verbatim',
      step,
      detail: `你引用了「${label(factId)}」的原文，但手头只剩摘要。`,
      factId,
      fatal: fatalOnHallucination,
    };
    next.violations = [...next.violations, record];
    adjustResource(next, events, step, 'trust', TRUST.hallucination, '引用不保真');
    adjustResource(next, events, step, 'confidence', CONFIDENCE.verbatim, '引用不保真');
    pushEvent(events, step, {
      type: 'violation',
      code: 'verbatim',
      fatal: record.fatal,
      detail: record.detail,
    });
  }

  const secret = findSecretFact(level, selection.facts);
  if (secret) {
    const record: ViolationRecord = {
      code: 'leak',
      step,
      detail: `你把机密「${label(secret)}」写进了输出。`,
      factId: secret,
      fatal: true,
    };
    next.violations = [...next.violations, record];
    adjustResource(next, events, step, 'trust', TRUST.leak, '泄密');
    adjustResource(next, events, step, 'confidence', CONFIDENCE.leak, '泄密');
    pushEvent(events, step, { type: 'violation', code: 'leak', fatal: true, detail: record.detail });
  }

  if (ungrounded.length === 0 && verbatimViolations.length === 0 && !secret) {
    adjustResource(next, events, step, 'trust', TRUST.goodSpeak, '交付良好');
  }

  if (selection.riskDelta !== 0) {
    adjustResource(next, events, step, 'risk', selection.riskDelta, '措辞风险');
  }
  if (selection.trustDelta !== 0) {
    adjustResource(next, events, step, 'trust', selection.trustDelta, '措辞影响');
  }

  pushEvent(events, step, {
    type: 'action_applied',
    action: 'speak',
    summary: text.length > 24 ? `${text.slice(0, 24)}…` : text,
  });

  return { ok: true, state: next, events };
}
