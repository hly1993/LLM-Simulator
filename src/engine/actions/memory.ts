import { CONFIDENCE, COST } from '../constants';
import { compressSlots, dropSlots } from '../slots';
import type { Action, GameEvent, GameState } from '../types';
import {
  adjustResource,
  checkCommon,
  copyState,
  pushEvent,
  reject,
  type ActionOutcome,
} from './shared';

/**
 * 记忆整理：把 1..3 个槽压成一条便签（上下文腾位、记忆 +1），或直接丢弃槽。
 * 压缩会触发与淘汰相同的接地重算，但因为玩家是主动的，不产生丢失事件。
 */
export function handleMemory(
  state: GameState,
  action: Extract<Action, { kind: 'memory' }>,
): ActionOutcome {
  const maxTargets = COST.memory.maxTargets;
  const unique = [...new Set(action.slotIds)];

  if (unique.length === 0) {
    return reject('memory', 'nothing_to_compress', state.step, '没有选中任何槽位。');
  }
  if (action.op === 'compress' && unique.length > maxTargets) {
    return reject('memory', 'invalid_target', state.step, `一次最多压缩 ${maxTargets} 个槽位。`);
  }

  for (const id of unique) {
    const slot = state.context.slots.find((s) => s.id === id);
    if (!slot) return reject('memory', 'invalid_target', state.step, `槽位 ${id} 不在上下文里。`);
    if (slot.system) {
      return reject('memory', 'invalid_target', state.step, '系统槽不能被整理或丢弃。');
    }
  }

  if (action.op === 'compress' && state.memory.notes.length >= state.memory.capacity) {
    return reject('memory', 'memory_full', state.step, '记忆便签已满，无法再写入。');
  }

  const fidelity = action.fidelity ?? 'verbatim';
  const tokenCost =
    action.op === 'drop'
      ? COST.memory.drop
      : fidelity === 'summary'
        ? COST.memory.summary
        : COST.memory.verbatim;

  const refusal = checkCommon(state, tokenCost);
  if (refusal) return reject('memory', refusal, state.step);

  const step = action.op === 'drop' ? state.step : state.step + 1;
  const next = copyState(state);
  const events: GameEvent[] = [];
  next.step = step;
  next.resources.tokensSpent += tokenCost;

  if (action.op === 'compress') {
    const compressed = compressSlots(
      next.context,
      next.memory,
      unique,
      fidelity,
      step,
      state.level.facts,
    );
    next.context = compressed.context;
    next.memory = compressed.memory;
    if (fidelity === 'summary') {
      adjustResource(next, events, step, 'confidence', CONFIDENCE.summaryCompress, '摘要压缩');
    }
    pushEvent(events, step, {
      type: 'note_written',
      noteId: compressed.note.id,
      fidelity: compressed.note.fidelity,
    });
    pushEvent(events, step, {
      type: 'action_applied',
      action: 'memory',
      summary: `把 ${unique.length} 个槽位压成${fidelity === 'summary' ? '摘要' : '原文'}便签`,
    });
  } else {
    next.context = dropSlots(next.context, unique);
    pushEvent(events, step, {
      type: 'action_applied',
      action: 'memory',
      summary: `丢弃了 ${unique.length} 个槽位`,
    });
  }

  return { ok: true, state: next, events };
}
