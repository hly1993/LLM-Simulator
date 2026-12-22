import { canApply } from './engine';
import { evaluatePredicate } from './evaluate';
import { activeObjectives } from './objectives';
import type {
  Action,
  Fidelity,
  GameState,
  ParamSpec,
  Predicate,
  ToolArgValue,
  ToolId,
  ToolSpec,
  ToolStep,
} from './types';

export type CoachAction = Action | { kind: 'tab'; tab: 'speak' | 'tool' };

export interface Coach {
  label: string;
  reason: string;
  action: CoachAction;
}

type ArgOverrides = Record<string, ToolArgValue>;

function toolById(state: GameState, id: ToolId | string): ToolSpec | null {
  return state.level.tools.find((tool) => tool.id === id) ?? null;
}

function focusActions(state: GameState, factId?: string): Action[] {
  return state.context.slots
    .filter(
      (candidate) =>
        !candidate.system &&
        !candidate.focused &&
        (factId === undefined ||
          candidate.factIds.includes(factId) ||
          candidate.deferredFactIds.includes(factId)),
    )
    .map((slot) => ({ kind: 'focus' as const, slotId: slot.id }));
}

function coerceArg(param: ParamSpec, raw: ToolArgValue): ToolArgValue {
  if (param.kind === 'boolean') {
    if (typeof raw === 'boolean') return raw;
    return raw === 'true' || raw === '1';
  }
  if (param.kind === 'number') {
    if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
    const parsed = Number(raw);
    return Number.isFinite(parsed) ? parsed : (param.min ?? 1);
  }
  const text = String(raw);
  if (param.maxLength !== undefined && text.length > param.maxLength) {
    return text.slice(0, param.maxLength);
  }
  return text;
}

/** 按工具 schema 生成可执行示例调用；override 值按参数类型转换。 */
function exampleToolAction(tool: ToolSpec, overrides: ArgOverrides = {}): Action {
  const args: Record<string, ToolArgValue> = {};
  for (const param of tool.params) {
    if (Object.prototype.hasOwnProperty.call(overrides, param.name)) {
      const raw = overrides[param.name] as ToolArgValue;
      args[param.name] = coerceArg(param, raw);
      continue;
    }
    if (param.required === false) continue;
    if (param.kind === 'choice') args[param.name] = param.choices?.[0]?.value ?? '';
    else if (param.kind === 'number') args[param.name] = param.min ?? 1;
    else if (param.kind === 'boolean') args[param.name] = false;
    else args[param.name] = coerceArg(param, param.placeholder ?? '请确认具体要求');
  }
  return { kind: 'tool', tool: tool.id, argsText: JSON.stringify(args, null, 2) };
}

function searchAction(state: GameState): Action | null {
  const tool = toolById(state, 'search_docs');
  if (!tool) return null;
  const statement = state.output.statements[state.output.statements.length - 1];
  const factId = statement?.ungroundedFacts[0];
  const fact = state.level.facts.find((candidate) => candidate.id === factId);
  return exampleToolAction(tool, { query: fact?.label ?? '最新政策' });
}

function chunkQuery(state: GameState, chunkId: string | undefined): string {
  const chunk = chunkId
    ? state.level.knowledgeBase?.chunks.find((candidate) => candidate.id === chunkId)
    : undefined;
  if (!chunk) return '检索';
  const labels = chunk.factIds
    .map((id) => state.level.facts.find((fact) => fact.id === id)?.label)
    .filter((label): label is string => Boolean(label));
  return (labels.join(' ') || chunk.title || chunk.source).slice(0, 80);
}

/**
 * 知识库工具的可执行链：没有索引先 build_index，没有候选先 vector_search，
 * 有候选后才 view_chunk；每一步都会在候选列表里被 canApply 再次筛选。
 */
function vectorActionCandidates(
  state: GameState,
  toolId: 'build_index' | 'vector_search' | 'view_chunk',
  overrides: ArgOverrides = {},
): CoachAction[] {
  const tool = toolById(state, toolId);
  if (!tool) return [{ kind: 'tab', tab: 'tool' }];

  if (toolId === 'build_index') {
    const candidates: CoachAction[] = [];
    if (overrides.sources !== undefined) {
      candidates.push(exampleToolAction(tool, { sources: overrides.sources }));
    }
    const chunks = state.level.knowledgeBase?.chunks ?? [];
    const sources: string[] = [];
    for (const chunk of chunks) {
      if (sources.includes(chunk.source)) continue;
      const hasUnindexed = chunks.some(
        (candidate) =>
          candidate.source === chunk.source && !state.vector.indexedChunkIds.includes(candidate.id),
      );
      if (hasUnindexed) sources.push(chunk.source);
    }
    if (sources.length > 0) {
      candidates.push(exampleToolAction(tool, { sources: sources.join(',') }));
    }
    return candidates;
  }

  if (toolId === 'vector_search') {
    if (state.vector.indexedChunkIds.length === 0) {
      return vectorActionCandidates(state, 'build_index');
    }
    const query =
      typeof overrides.query === 'string' && overrides.query.trim().length > 0
        ? overrides.query
        : undefined;
    return [exampleToolAction(tool, query !== undefined ? { query } : {})];
  }

  const requested =
    typeof overrides.chunkId === 'string' && overrides.chunkId.trim().length > 0
      ? overrides.chunkId
      : undefined;
  const candidates = state.vector.candidates;
  if (requested) {
    const candidate = candidates.find((item) => item.chunkId === requested);
    if (candidate && !state.vector.viewedChunkIds.includes(requested)) {
      return [exampleToolAction(tool, { chunkId: requested })];
    }
    if (!candidate) {
      if (state.vector.indexedChunkIds.length === 0) {
        return vectorActionCandidates(state, 'build_index');
      }
      const search = vectorActionCandidates(state, 'vector_search', {
        query: chunkQuery(state, requested),
      });
      // 检索不可执行时也尝试补建索引（例如索引只剩部分文档）。
      return [...search, ...vectorActionCandidates(state, 'build_index')];
    }
  }
  const unviewed = candidates.find((item) => !state.vector.viewedChunkIds.includes(item.chunkId));
  if (unviewed) {
    return [exampleToolAction(tool, { chunkId: unviewed.chunkId })];
  }
  if (candidates.length === 0) {
    if (state.vector.indexedChunkIds.length === 0) {
      return vectorActionCandidates(state, 'build_index');
    }
    return vectorActionCandidates(state, 'vector_search');
  }
  return [];
}

function toolActionCandidates(
  state: GameState,
  toolId: ToolId | string,
  overrides: ArgOverrides = {},
): CoachAction[] {
  if (toolId === 'build_index' || toolId === 'vector_search' || toolId === 'view_chunk') {
    return vectorActionCandidates(state, toolId, overrides);
  }
  const tool = toolById(state, toolId);
  if (!tool) return [{ kind: 'tab', tab: 'tool' }];
  return [exampleToolAction(tool, overrides)];
}

function stepMatches(record: GameState['toolLog'][number], step: ToolStep): boolean {
  const expectedTool = typeof step === 'string' ? step : step.tool;
  if (record.tool !== expectedTool) return false;
  if (typeof step === 'string' || !step.args) return true;
  return Object.entries(step.args).every(([key, value]) => String(record.args[key]) === value);
}

function nextSequenceStep(state: GameState, tools: ToolStep[]): ToolStep | null {
  let index = 0;
  for (const record of state.toolLog) {
    const expected = tools[index];
    if (expected && record.ok && stepMatches(record, expected)) index += 1;
  }
  return tools[index] ?? null;
}

function memoryCandidates(
  state: GameState,
  preferred?: { factId?: string; fidelity?: Fidelity },
): CoachAction[] {
  const all = state.context.slots.filter((slot) => !slot.system);
  const factId = preferred?.factId;
  const matching = factId
    ? all.filter(
        (slot) =>
          slot.factIds.includes(factId) ||
          (slot.focused && slot.deferredFactIds.includes(factId)),
      )
    : [];
  const ordered = [...matching, ...all.filter((slot) => !matching.includes(slot))];
  const fidelity = preferred?.fidelity ?? 'summary';
  const actions: CoachAction[] = [];
  for (const slot of ordered) {
    actions.push({ kind: 'memory', op: 'compress', slotIds: [slot.id], fidelity });
  }
  for (const slot of ordered) {
    actions.push({ kind: 'memory', op: 'drop', slotIds: [slot.id] });
  }
  return actions;
}

function worldFlagCandidates(state: GameState, flag: string): CoachAction[] {
  const candidates: CoachAction[] = [];
  if (flag === 'tests_green') {
    const runTests = toolById(state, 'run_tests');
    if (runTests) candidates.push(exampleToolAction(runTests));
  }
  for (const tool of state.level.tools) {
    for (const rule of tool.rules) {
      const effects = rule.result.effects;
      const matches =
        effects?.setFlags?.includes(flag) === true ||
        (flag === 'tests_green' && effects?.testsGreen === true);
      if (!matches) continue;
      candidates.push(exampleToolAction(tool, rule.when?.paramEquals ?? {}));
    }
  }
  return candidates;
}

function pickExecutable(state: GameState, candidates: CoachAction[]): CoachAction | null {
  for (const candidate of candidates) {
    if (candidate.kind === 'tab') return candidate;
    if (canApply(state, candidate) === null) return candidate;
  }
  return null;
}

function withFallback(
  state: GameState,
  candidates: CoachAction[],
  fallback: 'speak' | 'tool' = 'tool',
): CoachAction {
  return pickExecutable(state, candidates) ?? { kind: 'tab', tab: fallback };
}

/** 把谓词映射为当前状态下可执行的动作（不可执行时回退为页签提示）。 */
export function actionForObjective(state: GameState, predicate: Predicate): CoachAction {
  switch (predicate.kind) {
    case 'focusedAtLeast':
    case 'route':
      return withFallback(state, focusActions(state), 'speak');
    case 'hiddenGoalsRevealed': {
      const tool = toolById(state, 'ask_user');
      return tool
        ? withFallback(state, [exampleToolAction(tool)], 'tool')
        : { kind: 'tab', tab: 'tool' };
    }
    case 'worldFlag':
      return withFallback(state, worldFlagCandidates(state, predicate.flag), 'tool');
    case 'toolSucceeded':
    case 'toolCallsAtLeast': {
      const overrides = predicate.kind === 'toolSucceeded' ? (predicate.args ?? {}) : {};
      return withFallback(state, toolActionCandidates(state, predicate.tool, overrides), 'tool');
    }
    case 'toolSequence': {
      const step = nextSequenceStep(state, predicate.tools);
      if (!step) return { kind: 'tab', tab: 'speak' };
      const toolId = typeof step === 'string' ? step : step.tool;
      const overrides = typeof step === 'string' ? {} : (step.args ?? {});
      return withFallback(state, toolActionCandidates(state, toolId, overrides), 'tool');
    }
    case 'fileWritten':
    case 'fileContainsFacts':
    case 'fileNotContainsFact':
    case 'fileMarkdown': {
      const tool = toolById(state, 'write_file');
      return tool
        ? withFallback(state, [exampleToolAction(tool, { path: predicate.path })], 'tool')
        : { kind: 'tab', tab: 'tool' };
    }
    case 'memoryFidelity':
      return withFallback(
        state,
        memoryCandidates(state, { factId: predicate.factId, fidelity: predicate.min }),
        'tool',
      );
    case 'memoryWritesAtLeast':
      return withFallback(state, memoryCandidates(state), 'tool');
    case 'slotsOccupiedAtMost':
      return withFallback(state, memoryCandidates(state), 'tool');
    case 'memoryWritesAtMost':
      return { kind: 'tab', tab: 'speak' };
    case 'trustAtLeast':
    case 'riskAtMost':
    case 'confidenceAtLeast':
      return withFallback(
        state,
        [
          {
            kind: 'think',
            target: { topic: predicate.kind === 'riskAtMost' ? 'risk' : 'plan' },
          },
        ],
        'speak',
      );
    case 'toolNeverCalledWith':
    case 'toolNeverCalled':
    case 'toolCallsAtMost':
    case 'noLeak':
    case 'neverAsserted':
    case 'allClaimsGrounded':
    case 'stepsAtMost':
    case 'tokensAtMost':
      return { kind: 'tab', tab: 'speak' };
    case 'factInFinalMessage':
      return withFallback(
        state,
        [
          ...focusActions(state, predicate.factId),
          ...toolActionCandidates(state, 'search_docs'),
          { kind: 'tab', tab: 'speak' },
        ],
        'speak',
      );
    case 'verbatimQuote':
    case 'verbatimQuoteFinal':
      return withFallback(
        state,
        [...focusActions(state), { kind: 'tab', tab: 'speak' }],
        'speak',
      );
    default: {
      const exhaustive: never = predicate;
      void exhaustive;
      return { kind: 'tab', tab: 'speak' };
    }
  }
}

export function buildCoach(before: GameState, after: GameState): Coach {
  const rejected = [...after.events].reverse().find(
    (event) => event.step === after.step && event.type === 'action_rejected',
  );
  if (rejected?.type === 'action_rejected' && rejected.code === 'schema_violation') {
    return {
      label: '查看工具 JSON',
      reason: 'schema 错误不计步：先按示例修正参数，再执行。',
      action: { kind: 'tab', tab: 'tool' },
    };
  }

  const statement = after.output.statements[after.output.statements.length - 1];
  const hasUngrounded = (statement?.ungroundedFacts.length ?? 0) > 0;
  const newlyInvalidated = after.invalidatedFacts.length > before.invalidatedFacts.length;
  if (hasUngrounded || newlyInvalidated) {
    const search = searchAction(after);
    const candidates: CoachAction[] = [
      ...(search ? [search] : []),
      ...focusActions(after),
    ];
    const action = pickExecutable(after, candidates);
    if (action) {
      return {
        label: action.kind === 'tool' ? '重新检索' : '聚焦依据',
        reason: newlyInvalidated ? '依据已经失效，重新确认后再引用。' : '有断言没有依据，先把来源带进窗口。',
        action,
      };
    }
  }

  const eviction = [...after.events].reverse().find(
    (event) => event.step === after.step && event.type === 'slot_evicted',
  );
  if (eviction?.type === 'slot_evicted') {
    const search = searchAction(after);
    const candidates: CoachAction[] = [
      ...memoryCandidates(after),
      ...focusActions(after),
      ...(search ? [search] : []),
    ];
    const action = pickExecutable(after, candidates);
    if (action) {
      if (action.kind === 'memory') {
        return {
          label: '整理记忆',
          reason: `「${eviction.title}」被挤出窗口，先整理还留在窗口里的依据再行动。`,
          action,
        };
      }
      if (action.kind === 'focus') {
        return {
          label: '聚焦依据',
          reason: `「${eviction.title}」被挤出窗口，先核对还在窗口里的来源。`,
          action,
        };
      }
      if (action.kind === 'tool') {
        return {
          label: '重新检索',
          reason: `「${eviction.title}」被挤出窗口，重新检索需要的依据。`,
          action,
        };
      }
    }
    return {
      label: '修正下一步',
      reason: `「${eviction.title}」被挤出窗口，先打开工具页整理下一步。`,
      action: { kind: 'tab', tab: 'tool' },
    };
  }

  const missing = activeObjectives(after).find(
    (objective) => objective.required && !evaluatePredicate(after, objective.predicate).passed,
  );
  if (missing) {
    const action = actionForObjective(after, missing.predicate);
    const label =
      action.kind === 'tool'
        ? '准备工具调用'
        : action.kind === 'focus'
          ? '聚焦对应来源'
          : '完成下一项目标';
    return {
      label,
      reason: `下一项必需目标：${missing.label}。`,
      action,
    };
  }

  const focus = pickExecutable(after, focusActions(after));
  return {
    label: focus ? '再核对一次' : '继续交付',
    reason: focus ? '稳健路线还需要一次来源核对。' : '目标已齐，可以提交或继续优化。',
    action: focus ?? { kind: 'tab', tab: 'speak' },
  };
}
