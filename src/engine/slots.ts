import { COST } from './constants';
import type {
  ContextSlot,
  ContextState,
  FactDefinition,
  Fidelity,
  InitialSlot,
  MemoryNote,
  MemoryState,
  SlotId,
} from './types';

/** 生成 `tool-3` 这类确定性 id。 */
export function nextId(prefix: string, seq: number): string {
  return `${prefix}-${seq}`;
}

/** 初始槽 → 运行期槽（createdStep 用于淘汰排序）。 */
export function slotFromInitial(init: InitialSlot, step: number): ContextSlot {
  return {
    id: init.id,
    source: init.source,
    trust: init.trust,
    trustRevealed: false,
    title: init.title,
    preview: init.preview,
    body: init.body,
    tokens: init.tokens,
    factIds: [...init.factIds],
    deferredFactIds: [...(init.deferredFactIds ?? [])],
    focused: false,
    system: init.system === true,
    createdStep: step,
    from: init.from ?? null,
    stale: false,
  };
}

/**
 * 淘汰最旧的非系统槽：createdStep 最小；同 step 按数组顺序（稳定）。
 * 上下文里没有可淘汰的槽时返回 evicted = []。
 */
export function evictOldest(context: ContextState): {
  context: ContextState;
  evicted: ContextSlot[];
} {
  let index = -1;
  let bestStep = Number.POSITIVE_INFINITY;
  for (let i = 0; i < context.slots.length; i += 1) {
    const slot = context.slots[i] as ContextSlot;
    if (slot.system) continue;
    if (slot.createdStep < bestStep) {
      bestStep = slot.createdStep;
      index = i;
    }
  }
  if (index < 0) {
    return { context: { ...context, slots: [...context.slots] }, evicted: [] };
  }
  const evicted = context.slots[index] as ContextSlot;
  const slots = context.slots.filter((_, i) => i !== index);
  return { context: { ...context, slots }, evicted: [evicted] };
}

/** 插入槽位；超出容量时按规则淘汰最旧非系统槽。 */
export function insertSlot(
  context: ContextState,
  slot: ContextSlot,
  capacity: number,
): { context: ContextState; evicted: ContextSlot[]; inserted: boolean } {
  let slots = [...context.slots, slot];
  const evicted: ContextSlot[] = [];
  while (slots.length > capacity) {
    // 淘汰最旧的非系统槽，但绝不淘汰刚插入的这一格（否则等于插入失败）
    let index = -1;
    let bestStep = Number.POSITIVE_INFINITY;
    for (let i = 0; i < slots.length; i += 1) {
      const candidate = slots[i] as ContextSlot;
      if (candidate.system || candidate.id === slot.id) continue;
      if (candidate.createdStep < bestStep) {
        bestStep = candidate.createdStep;
        index = i;
      }
    }
    if (index < 0) {
      return { context: { ...context, slots: [...context.slots] }, evicted, inserted: false };
    }
    evicted.push(slots[index] as ContextSlot);
    slots = slots.filter((_, i) => i !== index);
  }
  return { context: { ...context, slots }, evicted, inserted: true };
}

/** 聚焦：标记 focused 与 trustRevealed，返回新 context 与该槽。 */
export function focusSlot(
  context: ContextState,
  slotId: SlotId,
): { context: ContextState; slot: ContextSlot } {
  const index = context.slots.findIndex((s) => s.id === slotId);
  if (index < 0) throw new Error('slot not found');
  const target = context.slots[index] as ContextSlot;
  const updated: ContextSlot = { ...target, focused: true, trustRevealed: true };
  const slots = context.slots.map((s, i) => (i === index ? updated : s));
  return { context: { ...context, slots }, slot: updated };
}

/**
 * 把 1..3 个上下文槽压成一条记忆便签：
 * - summary 只保留 core 事实（deferred 仅在已聚焦时算作已知内容）；
 * - verbatim 保留全部事实；
 * - 上下文减少 n 格，记忆 +1 条。
 */
export function compressSlots(
  context: ContextState,
  memory: MemoryState,
  slotIds: SlotId[],
  fidelity: Fidelity,
  step: number,
  facts: FactDefinition[],
): { context: ContextState; memory: MemoryState; note: MemoryNote } {
  if (memory.notes.length >= memory.capacity) throw new Error('memory full');
  const unique = [...new Set(slotIds)];
  if (unique.length === 0) throw new Error('nothing to compress');
  if (unique.length > COST.memory.maxTargets) throw new Error('too many targets');

  const targets = unique.map((id) => {
    const slot = context.slots.find((s) => s.id === id);
    if (!slot) throw new Error('slot not found');
    if (slot.system) throw new Error('cannot compress system slot');
    return slot;
  });

  const collected: string[] = [];
  for (const slot of targets) {
    for (const id of slot.factIds) if (!collected.includes(id)) collected.push(id);
    if (slot.focused) {
      for (const id of slot.deferredFactIds) if (!collected.includes(id)) collected.push(id);
    }
  }

  const kept =
    fidelity === 'summary'
      ? collected.filter((id) => facts.find((f) => f.id === id)?.core === true)
      : collected;

  const note: MemoryNote = {
    id: nextId('mem', memory.nextNoteSeq),
    label: `记忆整理：${targets.map((s) => s.title).join(' / ')}`,
    fidelity,
    factIds: kept,
    tokens: fidelity === 'summary' ? COST.memory.summary : COST.memory.verbatim,
    createdStep: step,
  };

  const remaining = context.slots.filter((s) => !unique.includes(s.id));
  return {
    context: { ...context, slots: remaining },
    memory: {
      ...memory,
      notes: [...memory.notes, note],
      nextNoteSeq: memory.nextNoteSeq + 1,
    },
    note,
  };
}

/** 直接丢弃指定槽（不留便签）；系统槽不可丢弃。 */
export function dropSlots(context: ContextState, slotIds: SlotId[]): ContextState {
  const unique = [...new Set(slotIds)];
  for (const id of unique) {
    const slot = context.slots.find((s) => s.id === id);
    if (!slot) throw new Error('slot not found');
    if (slot.system) throw new Error('cannot drop system slot');
  }
  return { ...context, slots: context.slots.filter((s) => !unique.includes(s.id)) };
}
