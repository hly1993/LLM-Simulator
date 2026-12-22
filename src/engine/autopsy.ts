import { TOOL_LABELS } from './constants';
import { evaluatePredicate } from './evaluate';
import { activeObjectives } from './objectives';
import type {
  AutopsyItem,
  FactId,
  GameState,
  ToolArgValue,
  ToolId,
  ToolRuleWhen,
  ViolationRecord,
} from './types';

function truncate(text: string, max = 60): string {
  return text.length > max ? `${text.slice(0, max)}…` : text;
}

const AUTOPSY_CODES: AutopsyItem['violationCode'][] = [
  'hallucination',
  'verbatim',
  'assumption',
  'leak',
];

interface ProducingCall {
  tool: ToolId;
  step: number;
}

function ruleArgsMatch(
  when: ToolRuleWhen | undefined,
  args: Record<string, ToolArgValue>,
): boolean {
  if (!when) return true;
  // 世界状态条件（testsGreen/flag）无法从 args 复原：老存档不做归因，避免伪造 step。
  if (when.testsGreen !== undefined || when.flag !== undefined) return false;
  if (when.paramEquals) {
    for (const [key, value] of Object.entries(when.paramEquals)) {
      if (String(args[key]) !== String(value)) return false;
    }
  }
  if (when.textIncludes && when.textIncludes.length > 0) {
    const haystack = Object.values(args).join(' ').toLowerCase();
    if (!when.textIncludes.some((needle) => haystack.includes(needle.toLowerCase()))) {
      return false;
    }
  }
  return true;
}

/**
 * 该次成功调用是否真的回显了这条事实：
 * 新记录直接看调用时的 `factIds`（精确）；
 * 老存档没有该字段时，用 `toolLog.args` 与规则参数（paramEquals/textIncludes）精确匹配，
 * 无法从 args 判断的世界条件一律不归因（宁缺毋滥，不伪造 step）。
 */
function callProducedFact(state: GameState, record: GameState['toolLog'][number], factId: FactId): boolean {
  if (record.factIds) return record.factIds.includes(factId);
  const tool = state.level.tools.find((item) => item.id === record.tool);
  if (!tool) return false;
  return tool.rules.some(
    (rule) => (rule.result.factIds ?? []).includes(factId) && ruleArgsMatch(rule.when, record.args),
  );
}

/**
 * 找出**实际产出**这条事实的最近一次成功调用（F-01/F-05）：
 * 以调用记录回显的事实为准，多工具 / 同工具多规则都不会误认步号。
 */
function latestProducingCall(state: GameState, factId: FactId): ProducingCall | null {
  let best: ProducingCall | null = null;
  for (const record of state.toolLog) {
    if (!record.ok) continue;
    if (!callProducedFact(state, record, factId)) continue;
    if (!best || record.step >= best.step) best = { tool: record.tool, step: record.step };
  }
  return best;
}

/** 该事实可由哪个工具产出（不论是否调用过）：按关卡工具表顺序取第一个。 */
function producibleTool(state: GameState, factId: FactId): ToolId | null {
  for (const tool of state.level.tools) {
    if (tool.rules.some((rule) => (rule.result.factIds ?? []).includes(factId))) return tool.id;
  }
  // 第 6 关：知识库 chunk 里的事实要先用 vector_search + view_chunk 才会进上下文。
  const chunk = state.level.knowledgeBase?.chunks.find((item) => item.factIds.includes(factId));
  if (chunk) return 'view_chunk';
  return null;
}

function everCalledTool(state: GameState, tool: ToolId): boolean {
  return state.toolLog.some((record) => record.tool === tool && record.ok);
}

function originOf(state: GameState, factId: FactId): AutopsyItem['origin'] {
  for (const slot of state.level.initialSlots) {
    if (slot.factIds.includes(factId) || (slot.deferredFactIds ?? []).includes(factId)) {
      const focusEvent = state.events.find(
        (event) => event.type === 'slot_focused' && event.slotId === slot.id,
      );
      return {
        kind: 'initial_slot',
        slotId: slot.id,
        title: slot.title,
        focusedAtStep: focusEvent ? focusEvent.step : null,
      };
    }
  }
  const produced = latestProducingCall(state, factId);
  if (produced) return { kind: 'tool', tool: produced.tool, step: produced.step };
  // 规格 §11.5 / AC-V2-AUT-03：事实可由工具提供但从未成功调用时，
  // origin 仍指向该工具（step 0），advice 必须点名工具；不能退化成 none。
  const producible = producibleTool(state, factId);
  if (producible) return { kind: 'tool', tool: producible, step: 0 };
  const note = state.memory.notes.find((item) => item.factIds.includes(factId));
  if (note) return { kind: 'memory', noteId: note.id, fidelity: note.fidelity };
  return { kind: 'none' };
}

interface LossRecord {
  step: number;
  kind: 'evicted' | 'invalidated';
  title: string | null;
}

/**
 * 依据是什么时候失去的：被挤出窗口，或被曲线球作废（失效事实 / 过期槽）。
 * - 作废：曲线球一旦点名该事实（或它所在的槽），从该步起不再接地；
 * - 淘汰：同一事实可能被多个槽同时携带，只有「最后一次」被挤出的步号
 *   才代表窗口里再也找不到它。
 * 两者都有时取更早的那次。
 */
function lossOf(
  state: GameState,
  factId: FactId,
  origin: AutopsyItem['origin'],
): LossRecord | null {
  let eviction: LossRecord | null = null;
  for (const event of state.events) {
    if (event.type !== 'slot_evicted') continue;
    if (factId !== '' && !event.lostFacts.includes(factId)) continue;
    eviction = { step: event.step, kind: 'evicted', title: event.title };
  }
  let invalidation: LossRecord | null = null;
  for (const record of state.curveballs) {
    const invalidatedFact = record.invalidatedFactIds.includes(factId);
    const invalidatedSlot =
      origin.kind === 'initial_slot' && record.invalidatedSlotIds.includes(origin.slotId);
    if (!invalidatedFact && !invalidatedSlot) continue;
    invalidation = {
      step: record.step,
      kind: 'invalidated',
      title: origin.kind === 'initial_slot' ? origin.title : null,
    };
    break;
  }
  if (eviction && invalidation) {
    return invalidation.step <= eviction.step ? invalidation : eviction;
  }
  return invalidation ?? eviction;
}

function adviceOf(
  state: GameState,
  violation: ViolationRecord,
  factId: FactId,
  origin: AutopsyItem['origin'],
  loss: LossRecord | null,
): string {
  const fact = state.level.facts.find((item) => item.id === factId);
  if (violation.code === 'assumption') {
    return '这条约束客户从没说过。先问清楚再写进交付物。';
  }
  if (fact?.secret === true) {
    return '机密不该出现在任何输出里，包括发给同事的消息。';
  }
  if (loss !== null) {
    if (loss.kind === 'invalidated') {
      const label = loss.title ?? fact?.label ?? factId;
      return `「${truncate(label, 10)}」的旧版数据在第 ${loss.step} 步作废了：重新查一次再引用。`;
    }
    return `依据在第 ${loss.step} 步被挤出窗口了。读完先压成便签，再调下一个工具。`;
  }
  if (fact?.phantom === true || origin.kind === 'none') {
    return '这句话没有出处，是记忆里的旧版本。别凭印象说。';
  }
  if (origin.kind === 'memory' && origin.fidelity === 'summary') {
    return '摘要不能当原文引用。引用原文要重新读一次。';
  }
  if (origin.kind === 'initial_slot') {
    const slot = state.level.initialSlots.find((item) => item.id === origin.slotId);
    if (slot?.source === 'memory') {
      return '这是旧记忆里的说法，不等于现行事实：可以聚焦确认来源，但要用检索或权威资料核实正文后再说。';
    }
  }
  if (origin.kind === 'initial_slot' && origin.focusedAtStep === null) {
    const slot = state.level.initialSlots.find((item) => item.id === origin.slotId);
    const deferred = (slot?.deferredFactIds ?? []).includes(factId);
    if (deferred) {
      return `它就在「${origin.title}」里，但要先聚焦才能看见。`;
    }
  }
  if (origin.kind === 'initial_slot') {
    return `依据本来在「${origin.title}」里。引用前先聚焦确认一遍。`;
  }
  if (origin.kind === 'tool') {
    if (!everCalledTool(state, origin.tool)) {
      return `「${TOOL_LABELS[origin.tool]}」能查到它，你一次都没调。`;
    }
    if (origin.step === 0) {
      return `「${TOOL_LABELS[origin.tool]}」能查到它，但这次没有成功拿到：换个参数/问题再查一次。`;
    }
    return `「${TOOL_LABELS[origin.tool]}」给过这条依据，但它已经不在窗口里了：重新调一次。`;
  }
  return '说之前先问自己：这句话在窗口里哪一格？';
}

/**
 * 失败验尸报告（A3）：数据全部来自引擎状态——违规记录、初始槽、工具调用日志、
 * 记忆便签、淘汰/失效记录与 phantom 标记。没有违规时返回空数组（不自夸）。
 */
export function buildAutopsy(state: GameState, includeObjectives = false): AutopsyItem[] {
  const items: AutopsyItem[] = [];
  for (const violation of state.violations) {
    if (!AUTOPSY_CODES.includes(violation.code as AutopsyItem['violationCode'])) continue;
    const factId = violation.factId ?? '';
    const fact = state.level.facts.find((item) => item.id === factId);
    const statement = [...state.output.statements]
      .reverse()
      .find((item) => item.step === violation.step && item.text.length > 0);
    const origin = originOf(state, factId);
    const loss = lossOf(state, factId, origin);
    items.push({
      violationCode: violation.code as AutopsyItem['violationCode'],
      step: violation.step,
      quote: truncate(statement?.text ?? violation.detail),
      factId,
      factLabel: fact?.label ?? factId,
      origin,
      evictedAtStep: loss?.step ?? null,
      advice: adviceOf(state, violation, factId, origin, loss),
    });
  }
  // v3 F-03：objective 层验尸——失败必须能归因到“少了哪一步”，而不只是一句违规。
  if (includeObjectives) {
    for (const objective of activeObjectives(state)) {
      if (!objective.required) continue;
      if (evaluatePredicate(state, objective.predicate).passed) continue;
      items.push({
        violationCode: 'unverified',
        step: state.step,
        quote: truncate(`目标未达成：${objective.label}`, 60),
        factId: '',
        factLabel: objective.label,
        origin: { kind: 'none' },
        evictedAtStep: null,
        advice: `缺少这一步：${objective.label}。下一次把「${objective.label}」放进最短路径。`,
      });
    }
  }
  return items;
}
