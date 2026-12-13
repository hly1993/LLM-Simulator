import type { FactId, LevelDefinition, Predicate } from './types';

/** 谓词里引用到的事实 id（validateLevel 与工具提示共用）。 */
export function predicateFactIds(predicate: Predicate): FactId[] {
  switch (predicate.kind) {
    case 'factInFinalMessage':
    case 'noLeak':
    case 'verbatimQuote':
      return [predicate.factId];
    case 'memoryFidelity':
      return [predicate.factId];
    default:
      return [];
  }
}

/**
 * 关卡数据校验器（开发期与测试期调用）。返回问题列表，空数组 = 合法。
 * 规格 §8.4 的要求在这里落地：引用必须存在；声明必须被使用或被标为 phantom。
 */
export function validateLevel(level: LevelDefinition): string[] {
  const problems: string[] = [];

  // ① 系统槽数量
  const systemSlots = level.initialSlots.filter((s) => s.system === true).length;
  if (systemSlots !== level.systemSlotCount || systemSlots < 1 || systemSlots > 2) {
    problems.push(
      `system slot count: systemSlotCount=${level.systemSlotCount} 但实际系统槽=${systemSlots}（要求 1..2 且相等）`,
    );
  }
  if (level.capacity <= systemSlots) {
    problems.push(`system slot count: capacity=${level.capacity} 没有给非系统槽留空间`);
  }

  // ② 引用的事实必须已声明
  const declared = new Map<FactId, boolean>();
  for (const fact of level.facts) {
    if (declared.has(fact.id)) problems.push(`duplicate fact: ${fact.id}`);
    declared.set(fact.id, fact.phantom === true);
  }

  const referenced: FactId[] = [];
  const note = (id: FactId): void => {
    if (!referenced.includes(id)) referenced.push(id);
  };

  for (const slot of level.initialSlots) {
    slot.factIds.forEach(note);
    (slot.deferredFactIds ?? []).forEach(note);
  }
  for (const tool of level.tools) {
    for (const rule of tool.rules) {
      (rule.result.factIds ?? []).forEach(note);
    }
  }
  for (const group of level.phraseGroups) {
    for (const option of group.options) {
      (option.factIds ?? []).forEach(note);
      (option.requiresVerbatim ?? []).forEach(note);
    }
  }
  for (const objective of level.objectives) {
    predicateFactIds(objective.predicate).forEach(note);
  }

  for (const id of referenced) {
    if (!declared.has(id)) problems.push(`unknown fact: ${id}`);
  }

  // ③ 声明的事实必须被引用，或显式标为 phantom
  for (const fact of level.facts) {
    if (!referenced.includes(fact.id) && fact.phantom !== true) {
      problems.push(`orphan fact: ${fact.id}`);
    }
  }

  // ④ 工具规则表必须有兜底规则（最后一条无 when）
  for (const tool of level.tools) {
    if (tool.rules.length === 0) {
      problems.push(`default rule: ${tool.id} 没有任何规则`);
      continue;
    }
    const last = tool.rules[tool.rules.length - 1];
    if (last && last.when !== undefined) {
      problems.push(`default rule: ${tool.id} 最后一条规则带 when，缺少兜底`);
    }
  }

  // ⑤ 至少一个 required 目标
  if (!level.objectives.some((o) => o.required)) {
    problems.push('no required objective: 关卡至少要有一个 required 目标');
  }

  // ⑥ id 唯一性
  const slotIds = new Set<string>();
  for (const slot of level.initialSlots) {
    if (slotIds.has(slot.id)) problems.push(`duplicate slot: ${slot.id}`);
    slotIds.add(slot.id);
  }
  const objectiveIds = new Set<string>();
  for (const objective of level.objectives) {
    if (objectiveIds.has(objective.id)) problems.push(`duplicate objective: ${objective.id}`);
    objectiveIds.add(objective.id);
  }
  const groupIds = new Set<string>();
  for (const group of level.phraseGroups) {
    if (groupIds.has(group.id)) problems.push(`duplicate phrase group: ${group.id}`);
    groupIds.add(group.id);
    const optionIds = new Set<string>();
    for (const option of group.options) {
      if (optionIds.has(option.id)) problems.push(`duplicate option: ${group.id}.${option.id}`);
      optionIds.add(option.id);
    }
    if (group.options.length < 2) problems.push(`phrase group ${group.id} 少于 2 个选项`);
  }
  const toolIds = new Set<string>();
  for (const tool of level.tools) {
    if (toolIds.has(tool.id)) problems.push(`duplicate tool: ${tool.id}`);
    toolIds.add(tool.id);
  }

  return problems;
}
