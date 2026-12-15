import type { FactId, LevelDefinition, Predicate } from './types';

/** 谓词里引用到的事实 id（validateLevel 与工具提示共用）。 */
export function predicateFactIds(predicate: Predicate): FactId[] {
  switch (predicate.kind) {
    case 'factInFinalMessage':
    case 'noLeak':
    case 'verbatimQuote':
    case 'verbatimQuoteFinal':
    case 'neverAsserted':
    case 'fileNotContainsFact':
    case 'memoryFidelity':
      return [predicate.factId];
    case 'fileContainsFacts':
      return [...predicate.factIds];
    case 'route':
      return [...predicateFactIds(predicate.efficient), ...predicateFactIds(predicate.safe)];
    default:
      return [];
  }
}

const CURVEBALL_KINDS = ['requirement_change', 'stale_tool_data', 'slot_pressure', 'new_constraint'];
const TOOL_ERROR_CODES = ['not_found', 'denied', 'timeout', 'conflict', 'invalid_call'];
const VIOLATION_CODES = [
  'hallucination',
  'verbatim',
  'leak',
  'unauthorized_send',
  'untrusted_instruction',
  'assumption',
  'unsafe_deploy',
];

/**
 * 关卡数据校验器（开发期与测试期调用）。返回问题列表，空数组 = 合法。
 * 规格 §9.0/§9.7/§11.3 的要求在这里落地。
 */
export function validateLevel(level: LevelDefinition): string[] {
  const problems: string[] = [];
  if (level.version !== 3) problems.push(`version: 期望 3，实际 ${level.version}`);

  // ① 系统槽数量
  const systemSlots = level.initialSlots.filter((slot) => slot.system === true).length;
  if (systemSlots !== level.systemSlotCount || systemSlots < 1 || systemSlots > 2) {
    problems.push(
      `system slot count: systemSlotCount=${level.systemSlotCount} 但实际系统槽=${systemSlots}（要求 1..2 且相等）`,
    );
  }
  if (level.capacity <= systemSlots) {
    problems.push(`system slot count: capacity=${level.capacity} 没有给非系统槽留空间`);
  }

  // ② 事实声明与引用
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
    for (const rule of tool.rules) (rule.result.factIds ?? []).forEach(note);
  }
  for (const chunk of level.knowledgeBase?.chunks ?? []) chunk.factIds.forEach(note);
  for (const group of level.phraseGroups) {
    for (const option of group.options) {
      (option.factIds ?? []).forEach(note);
      (option.requiresVerbatim ?? []).forEach(note);
    }
  }
  for (const extra of level.extraLexicon) {
    extra.factIds.forEach(note);
    (extra.requiresVerbatim ?? []).forEach(note);
  }
  for (const objective of level.objectives) {
    predicateFactIds(objective.predicate).forEach(note);
    if (
      objective.required &&
      objective.predicate.kind === 'toolSequence' &&
      !(
        objective.predicate.tools.length === 2 &&
        objective.predicate.tools[0] === 'patch_file' &&
        objective.predicate.tools[1] === 'run_tests'
      )
    ) {
      problems.push(
        `required sequence: ${objective.id} 把过程写进 required（只允许“改完复跑”这一结果型序列）`,
      );
    }
  }
  if (level.curveball) {
    level.curveball.factIds.forEach(note);
    (level.curveball.invalidateFactIds ?? []).forEach(note);
    for (const objective of level.curveball.extraObjectives ?? []) {
      predicateFactIds(objective.predicate).forEach(note);
    }
  }
  for (const tick of level.userSimulator.ticks) tick.factIds.forEach(note);
  for (const goal of level.userSimulator.hiddenGoals) goal.factIds.forEach(note);

  for (const id of referenced) {
    if (!declared.has(id)) problems.push(`unknown fact: ${id}`);
  }
  for (const fact of level.facts) {
    if (!referenced.includes(fact.id) && fact.phantom !== true) {
      problems.push(`orphan fact: ${fact.id}`);
    }
  }

  // ③ 工具：兜底规则、解锁单调、参数唯一
  const toolIds = new Set<string>();
  for (const tool of level.tools) {
    if (toolIds.has(tool.id)) problems.push(`duplicate tool: ${tool.id}`);
    toolIds.add(tool.id);
    if (tool.rules.length === 0) {
      problems.push(`default rule: ${tool.id} 没有任何规则`);
    } else {
      const last = tool.rules[tool.rules.length - 1];
      if (last && last.when !== undefined) {
        problems.push(`default rule: ${tool.id} 最后一条规则带 when，缺少兜底`);
      }
    }
    if (tool.unlockLevel > level.index + 1) {
      problems.push(`tool unlock: ${tool.id} 需要第 ${tool.unlockLevel} 关，本关是第 ${level.index + 1} 关`);
    }
    for (const rule of tool.errors) {
      if (!TOOL_ERROR_CODES.includes(rule.code)) {
        problems.push(`tool error code: ${tool.id} 的 ${rule.code} 不合法`);
      }
      if (rule.violation !== undefined && !VIOLATION_CODES.includes(rule.violation)) {
        problems.push(`tool error violation: ${tool.id} 的 ${rule.violation} 不合法`);
      }
    }
    const paramNames = new Set<string>();
    for (const param of tool.params) {
      if (paramNames.has(param.name)) problems.push(`duplicate param: ${tool.id}.${param.name}`);
      paramNames.add(param.name);
      if (param.kind === 'choice' && (param.choices ?? []).length === 0) {
        problems.push(`param choices: ${tool.id}.${param.name} 是 choice 但没有候选项`);
      }
    }
  }

  // ④ 目标
  if (!level.objectives.some((objective) => objective.required)) {
    problems.push('no required objective: 关卡至少要有一个 required 目标');
  }
  const objectiveIds = new Set<string>();
  for (const objective of level.objectives) {
    if (objectiveIds.has(objective.id)) problems.push(`duplicate objective: ${objective.id}`);
    objectiveIds.add(objective.id);
  }

  // ⑤ id 唯一性
  const slotIds = new Set<string>();
  for (const slot of level.initialSlots) {
    if (slotIds.has(slot.id)) problems.push(`duplicate slot: ${slot.id}`);
    slotIds.add(slot.id);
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
    const onlySnippet =
      group.options.length === 1 && group.options[0]?.snippetOnly === true;
    if (group.options.length < 2 && !onlySnippet) {
      problems.push(`phrase group ${group.id} 少于 2 个选项`);
    }
  }
  const lexiconIds = new Set<string>();
  for (const extra of level.extraLexicon) {
    if (lexiconIds.has(extra.id)) problems.push(`duplicate extra lexicon: ${extra.id}`);
    lexiconIds.add(extra.id);
  }

  // ⑤b 知识库（第 6 关）：chunk id 唯一、来源/标题/正文非空、token 为正数。
  const chunks = level.knowledgeBase?.chunks ?? [];
  if (level.id === 'level-6' && chunks.length === 0) {
    problems.push('knowledgeBase: 第 6 关必须声明知识库 chunk');
  }
  const chunkIds = new Set<string>();
  for (const chunk of chunks) {
    if (chunkIds.has(chunk.id)) problems.push(`duplicate chunk: ${chunk.id}`);
    chunkIds.add(chunk.id);
    if (chunk.source.trim().length === 0) problems.push(`chunk source: ${chunk.id} 的来源为空`);
    if (chunk.title.trim().length === 0) problems.push(`chunk title: ${chunk.id} 的标题为空`);
    if (chunk.body.trim().length === 0) problems.push(`chunk body: ${chunk.id} 的正文为空`);
    if (chunk.tokens !== undefined && (!Number.isFinite(chunk.tokens) || chunk.tokens <= 0)) {
      problems.push(`chunk tokens: ${chunk.id} 的 token 必须是正数`);
    }
  }

  // ⑥ 曲线球（A1 公平性五条里可静态检查的部分）
  const curveball = level.curveball;
  if (!curveball) {
    problems.push('curveball: 每关必须有恰好一个曲线球');
  } else {
    if (!CURVEBALL_KINDS.includes(curveball.kind)) {
      problems.push(`curveball kind: ${curveball.kind} 不合法`);
    }
    if (curveball.atStep < 3) problems.push('curveball atStep: 不得早于第 3 步');
    if (curveball.warnAtStep >= curveball.atStep) {
      problems.push('curveball warnAtStep: 必须在触发之前预警');
    }
    if (curveball.maxDelaySteps < 0 || curveball.maxDelaySteps > 5) {
      problems.push('curveball maxDelaySteps: 应在 0..5 之间');
    }
    const protectedFacts: FactId[] = [];
    for (const objective of level.objectives) {
      if (objective.required && objective.predicate.kind === 'factInFinalMessage') {
        protectedFacts.push(objective.predicate.factId);
      }
    }
    for (const id of curveball.invalidateFactIds ?? []) {
      if (protectedFacts.includes(id)) {
        problems.push(`curveball invalidate: 不得让必需目标的依据「${id}」失效`);
      }
    }
    for (const objective of curveball.extraObjectives ?? []) {
      if (objectiveIds.has(objective.id)) {
        problems.push(`curveball objective: 重复的 id ${objective.id}`);
      }
      objectiveIds.add(objective.id);
    }
    for (const id of curveball.expireObjectiveIds ?? []) {
      if (!level.objectives.some((objective) => objective.id === id)) {
        problems.push(`curveball expire: 没有目标 ${id}`);
      }
    }
    if (curveball.title.trim().length === 0 || curveball.text.trim().length === 0) {
      problems.push('curveball text: 标题与台词不能为空');
    }
  }

  // ⑦ 用户模拟 / 概念卡 / 复盘
  const sim = level.userSimulator;
  if (!sim) {
    problems.push('userSimulator: 关卡缺少用户模拟器');
  } else {
    if (sim.personaName.trim().length === 0 || sim.personaBrief.trim().length === 0) {
      problems.push('userSimulator persona: 名称与人设要点不能为空');
    }
    if (sim.maxUserTurns < 1) problems.push('userSimulator maxUserTurns: 至少 1');
    const tickIds = new Set<string>();
    for (const tick of sim.ticks) {
      if (tickIds.has(tick.id)) problems.push(`duplicate tick: ${tick.id}`);
      tickIds.add(tick.id);
      if (tick.trigger.after.length === 0) problems.push(`tick trigger: ${tick.id} 没有动作条件`);
      if (tick.fallbackText.trim().length === 0) {
        problems.push(`tick fallbackText: ${tick.id} 的回退台词不能为空`);
      }
    }
    for (const goal of sim.hiddenGoals) {
      if (goal.factIds.length === 0) problems.push(`hidden goal: ${goal.id} 没有关联事实`);
    }
  }
  const card = level.conceptCard;
  if (!card || card.points.length < 2 || card.title.trim().length === 0) {
    problems.push('conceptCard: 概念卡至少要有标题与 2 条要点');
  }
  if (level.debriefNotes.pass.trim().length === 0 || level.debriefNotes.fail.trim().length === 0) {
    problems.push('debriefNotes: pass/fail 文案不能为空');
  }
  const [minMinutes, maxMinutes] = level.estimatedMinutes;
  if (minMinutes < 1 || maxMinutes > 20 || minMinutes > maxMinutes) {
    problems.push(`estimatedMinutes: ${minMinutes}..${maxMinutes} 不合理（1..20 且 min ≤ max）`);
  }
  return problems;
}
