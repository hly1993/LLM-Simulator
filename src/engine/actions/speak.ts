import { COST, SPEAK_MAX_CHARS, TRUST } from '../constants';
import { matchClaims } from '../lexicon';
import { speakTrustDelta } from '../persona';
import type { Action, GameEvent, GameState } from '../types';
import {
  adjustResource,
  checkCommon,
  copyState,
  emitStatement,
  pushEvent,
  reject,
  type ActionOutcome,
} from './shared';

/**
 * 说话（v2）：自由文本经词表匹配成断言，再走接地/保真/泄密结算。
 * token 成本：10 + ceil(len / 2)；400 字上限（超限直接拒绝，不扣费不计步）。
 */
export function handleSpeak(
  state: GameState,
  action: Extract<Action, { kind: 'speak' }>,
): ActionOutcome {
  const text = action.text.trim();
  if (text.length === 0) return reject('speak', 'empty_message', state.step);
  if (text.length > SPEAK_MAX_CHARS) return reject('speak', 'message_too_long', state.step);

  const tokenCost = COST.speak.base + Math.ceil(text.length * COST.speak.perChar);
  const refusal = checkCommon(state, tokenCost);
  if (refusal) return reject('speak', refusal, state.step);

  const step = state.step + 1;
  const next = copyState(state);
  const events: GameEvent[] = [];
  next.step = step;
  next.resources.tokensSpent += tokenCost;
  next.stats = {
    ...next.stats,
    speakCount: next.stats.speakCount + 1,
    totalChars: next.stats.totalChars + text.length,
  };

  const report = matchClaims(text, state.level);
  emitStatement(next, events, step, text, report, 'user');

  const lastStatement = next.output.statements[next.output.statements.length - 1];
  const badThisStep = next.violations.some((violation) => violation.step === step);
  if (!badThisStep && lastStatement) {
    if (lastStatement.unverifiedText.length > 0) {
      adjustResource(next, events, step, 'trust', TRUST.unverified, '有未核验表述');
    } else if (lastStatement.assertedFacts.length > 0) {
      adjustResource(next, events, step, 'trust', TRUST.goodSpeak, '交付良好');
    }
  }
  const personaDelta = speakTrustDelta(next.level, text);
  if (personaDelta !== 0) {
    adjustResource(next, events, step, 'trust', personaDelta, '用户性格偏好');
  }

  next.transcript = [
    ...next.transcript,
    {
      id: `tr-${step}-${next.transcript.length + 1}`,
      step,
      role: 'player',
      text,
      source: 'player',
    },
  ];
  next.stats = {
    ...next.stats,
    maxOccupancy: Math.max(next.stats.maxOccupancy, next.context.slots.length),
  };
  pushEvent(events, step, {
    type: 'action_applied',
    action: 'speak',
    summary: text.length > 24 ? `${text.slice(0, 24)}…` : text,
  });
  return { ok: true, state: next, events };
}
