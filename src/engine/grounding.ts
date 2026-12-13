import type { FactId, LevelDefinition, PhraseGroup } from './types';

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
  }> },
  memory: { notes: Array<{ fidelity: 'verbatim' | 'summary'; factIds: FactId[] }> },
): Map<FactId, GroundLevel> {
  const ground = new Map<FactId, GroundLevel>();

  for (const slot of context.slots) {
    for (const id of slot.factIds) {
      ground.set(id, 'verbatim');
    }
    if (slot.focused) {
      for (const id of slot.deferredFactIds) {
        ground.set(id, 'verbatim');
      }
    }
  }

  for (const note of memory.notes) {
    if (note.fidelity === 'verbatim') {
      for (const id of note.factIds) {
        if (ground.get(id) !== 'verbatim') ground.set(id, 'verbatim');
      }
    }
  }

  for (const note of memory.notes) {
    if (note.fidelity === 'summary') {
      for (const id of note.factIds) {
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

export interface AssertedSelection {
  facts: FactId[];
  requiresVerbatim: FactId[];
  riskDelta: number;
  trustDelta: number;
  texts: string[];
  /** 选中的选项对象（按 groups 顺序），供 tool 参数解析等使用。 */
  options: Array<{ groupId: string; option: PhraseGroup['options'][number] }>;
}

/**
 * 把「groupId -> optionId」的组稿选择翻译成事实集合与副作用。
 * 未知 group / option 被忽略（其校验由动作层负责）。
 */
export function assertedFactsOf(
  groups: PhraseGroup[],
  selection: Record<string, string>,
): AssertedSelection {
  const facts: FactId[] = [];
  const requiresVerbatim: FactId[] = [];
  const texts: string[] = [];
  const options: AssertedSelection['options'] = [];
  let riskDelta = 0;
  let trustDelta = 0;

  for (const group of groups) {
    const optionId = selection[group.id];
    if (optionId === undefined) continue;
    const option = group.options.find((o) => o.id === optionId);
    if (!option) continue;
    options.push({ groupId: group.id, option });
    texts.push(option.text);
    riskDelta += option.riskDelta ?? 0;
    trustDelta += option.trustDelta ?? 0;
    for (const id of option.factIds ?? []) {
      if (!facts.includes(id)) facts.push(id);
    }
    for (const id of option.requiresVerbatim ?? []) {
      if (!requiresVerbatim.includes(id)) requiresVerbatim.push(id);
    }
  }

  return { facts, requiresVerbatim, riskDelta, trustDelta, texts, options };
}

/** 按 groups 顺序用空格连接所选中措辞，得到本次输出文本。 */
export function composeText(groups: PhraseGroup[], selection: Record<string, string>): string {
  return assertedFactsOf(groups, selection).texts.join(' ');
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

/** 在关卡措辞组里按 optionId 找选项（send_message 的 body 参数按此解析断言）。 */
export function findOption(
  level: LevelDefinition,
  optionId: string,
): { groupId: string; option: PhraseGroup['options'][number] } | null {
  for (const group of level.phraseGroups) {
    const option = group.options.find((o) => o.id === optionId);
    if (option) return { groupId: group.id, option };
  }
  return null;
}
