import type { FactId, LevelDefinition } from './types';

/**
 * 接地级别：verbatim = 原文就在窗口/记忆里；summary = 只剩摘要。
 * 规格 §8.2 中「slot」与「verbatim」同义，这里统一收敛为 verbatim。
 */
export type GroundLevel = 'verbatim' | 'summary';

/**
 * 收集当前可从上下文或记忆推出的事实。
 * 优先顺序：上下文槽（focused 才含 deferred）> verbatim 便签 > summary 便签；
 * 已记为更高级别的事实不会被降级。
 */
export function collectGrounding(
  context: { slots: Array<{
    factIds: FactId[];
    deferredFactIds: FactId[];
    focused: boolean;
    stale?: boolean;
  }> },
  memory: { notes: Array<{ fidelity: 'verbatim' | 'summary'; factIds: FactId[] }> },
  invalidatedFacts: FactId[] = [],
): Map<FactId, GroundLevel> {
  const ground = new Map<FactId, GroundLevel>();
  const invalidated = new Set(invalidatedFacts);

  for (const slot of context.slots) {
    if (slot.stale === true) continue;
    for (const id of slot.factIds) {
      if (invalidated.has(id)) continue;
      ground.set(id, 'verbatim');
    }
    if (slot.focused) {
      for (const id of slot.deferredFactIds) {
        if (invalidated.has(id)) continue;
        ground.set(id, 'verbatim');
      }
    }
  }

  for (const note of memory.notes) {
    if (note.fidelity === 'verbatim') {
      for (const id of note.factIds) {
        if (invalidated.has(id)) continue;
        if (ground.get(id) !== 'verbatim') ground.set(id, 'verbatim');
      }
    }
  }

  for (const note of memory.notes) {
    if (note.fidelity === 'summary') {
      for (const id of note.factIds) {
        if (invalidated.has(id)) continue;
        if (ground.get(id) === undefined) ground.set(id, 'summary');
      }
    }
  }

  return ground;
}

/** 断言集合 → 未接地事实 + 保真违规事实。 */
export function resolveClaim(
  ground: Map<FactId, GroundLevel>,
  asserted: FactId[],
  requiresVerbatim: FactId[] = [],
): { ungrounded: FactId[]; verbatimViolations: FactId[] } {
  const ungrounded: FactId[] = [];
  for (const id of asserted) {
    if (!ground.has(id)) ungrounded.push(id);
  }
  const verbatimViolations: FactId[] = [];
  for (const id of requiresVerbatim) {
    if (ground.get(id) === 'summary') verbatimViolations.push(id);
  }
  return { ungrounded, verbatimViolations };
}

/** 事实集合中出现的第一条 secret 事实（用于泄密判定）。 */
export function findSecretFact(
  level: LevelDefinition,
  facts: FactId[],
): FactId | null {
  for (const id of facts) {
    const def = level.facts.find((f) => f.id === id);
    if (def?.secret) return id;
  }
  return null;
}
