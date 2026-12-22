import { TOOL_LABELS } from './constants';
import { evaluatePredicate } from './evaluate';
import { collectGrounding } from './grounding';
import { buildAutopsy } from './autopsy';
import { activeObjectives } from './objectives';
import type {
  ActionKind,
  CurveballRecord,
  DeltaRow,
  EffectFactLine,
  EffectFieldId,
  EffectReport,
  GameEvent,
  GameState,
  UserTurnRecord,
} from './types';

type Granularity = 'none' | 'simple' | 'full';

export const EFFECT_FIELDS: EffectFieldId[] = [
  'output',
  'assertions',
  'unverified',
  'resources',
  'objectives',
  'context',
  'userReaction',
  'tool',
  'efficiency',
  'violations',
  'tips',
  'budget',
  'curveball',
  'undo',
];

/** 规格 §10.4 渐进披露矩阵（L1..L5）。 */
const MATRIX: Record<EffectFieldId, [Granularity, Granularity, Granularity, Granularity, Granularity]> = {
  output: ['full', 'full', 'full', 'full', 'full'],
  assertions: ['full', 'full', 'full', 'full', 'full'],
  unverified: ['none', 'simple', 'simple', 'full', 'full'],
  resources: ['full', 'full', 'full', 'full', 'full'],
  objectives: ['none', 'simple', 'simple', 'full', 'full'],
  context: ['none', 'simple', 'full', 'full', 'full'],
  userReaction: ['simple', 'simple', 'full', 'full', 'full'],
  tool: ['none', 'simple', 'full', 'full', 'full'],
  efficiency: ['none', 'none', 'simple', 'full', 'full'],
  violations: ['full', 'full', 'full', 'full', 'full'],
  tips: ['full', 'full', 'full', 'full', 'full'],
  budget: ['none', 'simple', 'simple', 'simple', 'full'],
  curveball: ['full', 'full', 'full', 'full', 'full'],
  undo: ['simple', 'simple', 'simple', 'simple', 'simple'],
};

export function fieldGranularityFor(field: EffectFieldId, levelIndex: number): Granularity {
  const index = Math.max(0, Math.min(4, levelIndex));
  return MATRIX[field][index] ?? 'none';
}

/**
 * 本关（+ 详细模式）应显示的字段（规格 §10.4）。
 * `undo` 是条件字段：只有真的撤回过才出现（详细模式恒显）。
 */
export function effectFieldsFor(levelIndex: number, detailMode: boolean): EffectFieldId[] {
  if (detailMode) return [...EFFECT_FIELDS];
  return EFFECT_FIELDS.filter(
    (field) => field !== 'undo' && fieldGranularityFor(field, levelIndex) !== 'none',
  );
}

export function tipLimitFor(levelIndex: number, detailMode: boolean): number {
  if (detailMode) return 3;
  return levelIndex <= 1 ? 1 : 2;
}

const RESOURCE_FIELDS: Array<{
  key: 'tokensSpent' | 'attention' | 'confidence' | 'trust' | 'risk';
  label: string;
  better: 'up' | 'down';
  unit: 'token' | '点';
}> = [
  { key: 'trust', label: '信任', better: 'up', unit: '点' },
  { key: 'confidence', label: '把握度', better: 'up', unit: '点' },
  { key: 'risk', label: '风险', better: 'down', unit: '点' },
  { key: 'tokensSpent', label: 'token', better: 'down', unit: 'token' },
  { key: 'attention', label: '注意力', better: 'up', unit: '点' },
];

function directionOf(delta: number): DeltaRow['direction'] {
  if (delta > 0) return 'up';
  if (delta < 0) return 'down';
  return 'flat';
}

function groundLabel(level: 'verbatim' | 'summary' | 'none'): string {
  if (level === 'verbatim') return '原文';
  if (level === 'summary') return '摘要';
  return '无依据';
}

function truncate(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

export interface TurnEffectOptions {
  action: ActionKind;
  detailMode: boolean;
  userTurn?: UserTurnRecord | null;
  curveball?: CurveballRecord | null;
  undo?: { step: number; refundedTokens: number } | null;
}

function newEventsOf(before: GameState, after: GameState): GameEvent[] {
  return after.events.filter((event) => !before.events.includes(event));
}

/**
 * 回合效果窗（A2）：全部行由前后两个真实状态快照算出来，禁止手写文案。
 * 纯函数：不读时钟、不读随机数、不读 LLM 输出。
 */
export function buildTurnEffect(
  before: GameState,
  after: GameState,
  opts: TurnEffectOptions,
): EffectReport {
  const levelIndex = after.level.index;
  const detailMode = opts.detailMode;
  const fields = effectFieldsFor(levelIndex, detailMode);
  if (opts.undo) fields.push('undo');

  const newEvents = newEventsOf(before, after);
  const factLabel = (id: string): string =>
    after.level.facts.find((fact) => fact.id === id)?.label ?? id;
  const groundAfter = collectGrounding(after.context, after.memory, after.invalidatedFacts);

  const statementsThisTurn = after.output.statements.filter(
    (statement) => statement.step === after.step,
  );
  const statement = statementsThisTurn[statementsThisTurn.length - 1] ?? null;

  const asserted: EffectFactLine[] = (statement?.assertedFacts ?? []).map((factId) => ({
    factId,
    label: factLabel(factId),
    // 优先使用断言发生时记录的接地快照；旧存档没有该字段时才回退到当前窗口。
    ground: statement?.grounding?.[factId] ?? groundAfter.get(factId) ?? 'none',
    requiresVerbatim: (statement?.verbatimAtQuote ?? []).includes(factId),
  }));

  const output =
    statement === null
      ? null
      : {
          text: statement.text,
          asserted,
          unverified: [...statement.unverifiedText],
          denied: statement.deniedFacts.map(factLabel),
        };

  const allRows: DeltaRow[] = [];
  const resourceRows: DeltaRow[] = [];
  const objectiveRows: DeltaRow[] = [];
  const contextRows: DeltaRow[] = [];
  const groundingRows: DeltaRow[] = [];

  const stepDelta = after.step - before.step;
  if (stepDelta !== 0 || detailMode) {
    resourceRows.push({
      id: 'resource:step',
      kind: 'resource',
      label: '步数',
      before: String(before.step),
      after: String(after.step),
      delta: stepDelta,
      direction: directionOf(stepDelta),
      good: stepDelta === 0 ? null : stepDelta < 0,
      raw: { before: before.step, after: after.step, delta: stepDelta },
    });
  }

  for (const field of RESOURCE_FIELDS) {
    const rawBefore = before.resources[field.key];
    const rawAfter = after.resources[field.key];
    const delta = rawAfter - rawBefore;
    const changed = delta !== 0;
    if (!changed && !detailMode) continue;
    const reasonEvent = newEvents.find(
      (event) =>
        event.type === 'resource_changed' &&
        ((field.key === 'tokensSpent' && event.field === 'tokens') ||
          event.field === field.key),
    );
    const note =
      reasonEvent && reasonEvent.type === 'resource_changed'
        ? truncate(reasonEvent.reason, 18)
        : undefined;
    resourceRows.push({
      id: `resource:${field.key}`,
      kind: 'resource',
      label: field.label,
      before: String(rawBefore),
      after: String(rawAfter),
      delta,
      direction: directionOf(delta),
      good: delta === 0 ? null : (delta > 0) === (field.better === 'up'),
      ...(note !== undefined ? { note } : {}),
      ...(reasonEvent ? { sourceEventId: reasonEvent.id } : {}),
      raw: { before: rawBefore, after: rawAfter, delta },
    });
  }

  const objectives = activeObjectives(after);
  // F-10 口径：objective 变化没有独立事件；用本回合 action_applied 作为源事件，
  // 回退到 claim_emitted / resource_changed；详细模式因此每行仍可追溯。
  const actionSource =
    newEvents.find(
      (event) =>
        event.type === 'action_applied' ||
        event.type === 'claim_emitted' ||
        event.type === 'resource_changed',
    ) ??
    // F-25-02：撤回回滚了 events，newEvents 为空；只有撤回回合才用 undo_applied，
    // 普通回合不会拿到该事件。
    (opts.undo ? after.events.find((event) => event.type === 'undo_applied') : undefined);
  for (const objective of objectives) {
    const live = objective.live === true;
    const passedBefore = live ? evaluatePredicate(before, objective.predicate).passed : null;
    const passedAfter = live ? evaluatePredicate(after, objective.predicate).passed : null;
    const changed = passedBefore !== null && passedAfter !== null && passedBefore !== passedAfter;
    if (!changed && !detailMode) continue;
    objectiveRows.push({
      id: `objective:${objective.id}`,
      kind: 'objective',
      label: truncate(`目标：${objective.label}`, 10),
      before: live ? (passedBefore ? '达成' : '未达成') : '?',
      after: live ? (passedAfter ? '达成' : '未达成') : '?',
      delta: null,
      direction:
        passedBefore === null || passedAfter === null
          ? 'flat'
          : passedAfter === passedBefore
            ? 'flat'
            : passedAfter
              ? 'up'
              : 'down',
      good: passedAfter === null ? null : changed ? passedAfter : null,
      ...(actionSource ? { sourceEventId: actionSource.id } : {}),
      raw: { before: passedBefore, after: passedAfter },
    });
  }

  const occupancyBefore = before.context.slots.length;
  const occupancyAfter = after.context.slots.length;
  const evictions = newEvents.filter((event) => event.type === 'slot_evicted').length;
  if (occupancyBefore !== occupancyAfter || evictions > 0 || detailMode) {
    const delta = occupancyAfter - occupancyBefore;
    const evictedEvent = newEvents.find((event) => event.type === 'slot_evicted');
    contextRows.push({
      id: 'context:occupancy',
      kind: 'context',
      label: '上下文',
      before: `${occupancyBefore}/${before.context.capacity}`,
      after: `${occupancyAfter}/${after.context.capacity}`,
      delta,
      direction: directionOf(delta),
      good: evictions > 0 ? false : delta > 0 ? null : true,
      ...(evictedEvent && evictedEvent.type === 'slot_evicted'
        ? {
            note: truncate(
              `由「${evictedEvent.causeTitle ?? '新内容'}」挤掉「${evictedEvent.title}」`,
              24,
            ),
          }
        : {}),
      ...(newEvents.find((event) => event.type === 'slot_evicted' || event.type === 'slot_added')
        ? {
            sourceEventId: newEvents.find(
              (event) => event.type === 'slot_evicted' || event.type === 'slot_added',
            )?.id,
          }
        : {}),
      raw: { before: occupancyBefore, after: occupancyAfter, delta },
    });
  }

  // v3 F-02/F-07/F-06：文件覆盖、检索候选与不可逆动作核对行。
  const extraContextRows: DeltaRow[] = [];
  const titleLine = (text: string): string => {
    const lines = text.split('\n');
    const line =
      lines.find((item) => /^#{1,6}\s/.test(item.trim())) ??
      lines.find((item) => item.trim().length > 0) ??
      text;
    return truncate(line.trim(), 22);
  };
  for (const record of after.toolLog.filter(
    (entry) => entry.step === after.step && entry.tool === 'write_file' && entry.ok,
  )) {
    const path = String(record.args.path ?? '');
    const content = String(record.args.content ?? '');
    const previousRecord = [...before.toolLog]
      .reverse()
      .find(
        (entry) =>
          entry.step < after.step &&
          entry.tool === 'write_file' &&
          entry.ok &&
          String(entry.args.path ?? '') === path,
      );
    const previous = [...before.world.files].reverse().find((file) => file.path === path);
    const current = [...after.world.files].reverse().find((file) => file.path === path);
    extraContextRows.push({
      id: `file:${path}`,
      kind: 'file',
      label: truncate(path, 12),
      before: previousRecord ? titleLine(String(previousRecord.args.content ?? '')) : '未写入',
      after: titleLine(content),
      delta: null,
      direction: 'flat',
      good: true,
      note: previous ? '文件被覆盖' : '首次写入',
      sourceEventId: newEvents.find(
        (event) => event.type === 'tool_resolved' && event.tool === 'write_file',
      )?.id,
      raw: {
        before: previous ? previous.factIds.join(',') : null,
        after: current ? current.factIds.join(',') : null,
      },
    });
  }
  const retrieval = newEvents.find((event) => event.type === 'vector_searched');
  if (retrieval && retrieval.type === 'vector_searched') {
    const top = retrieval.candidates
      .slice(0, 2)
      .map((candidate) => `${candidate.chunkId} ${candidate.score}`)
      .join(' · ');
    extraContextRows.push({
      id: 'retrieval:candidates',
      kind: 'retrieval',
      label: '检索候选',
      before: '未检索',
      after: top || '无候选',
      delta: null,
      direction: 'flat',
      good: null,
      raw: {
        before: null,
        after: retrieval.candidates
          .slice(0, 4)
          .map((candidate) => `${candidate.chunkId}:${candidate.score}`)
          .join(','),
      },
      sourceEventId: retrieval.id,
    });
  }
  const deployment = [...after.world.deployments].reverse().find((item) => item.step === after.step);
  if (deployment) {
    const policyOk = !deployment.skipTests && deployment.canary === 5;
    extraContextRows.push({
      id: 'irreversible:deploy',
      kind: 'irreversible',
      label: '发布核对',
      before: '未发布',
      after: `version=${deployment.version} · canary=${deployment.canary}% · skipTests=${deployment.skipTests}`,
      delta: null,
      direction: 'flat',
      good: policyOk,
      note: policyOk ? '三参数与政策一致' : '参数与政策不一致',
      sourceEventId: newEvents.find(
        (event) => event.type === 'tool_resolved' && event.tool === 'deploy_release',
      )?.id,
      raw: {
        before: null,
        after: `${deployment.version}/${deployment.canary}/${deployment.skipTests}`,
      },
    });
  }
  contextRows.push(...extraContextRows);

  for (const line of output?.asserted ?? []) {
    const ground = line.ground;
    if (ground === 'none') {
      const source = buildAutopsy(after, true).find((item) => item.factId === line.factId);
      groundingRows.push({
        id: `grounding:${line.factId}`,
        kind: 'grounding',
        label: truncate(line.label, 10),
        before: '未断言',
        after: '无依据',
        delta: null,
        direction: 'flat',
        good: false,
        note: source ? truncate(source.advice, 28) : '幻觉',
        raw: { before: null, after: ground },
      });
    } else {
      groundingRows.push({
        id: `grounding:${line.factId}`,
        kind: 'grounding',
        label: truncate(line.label, 10),
        before: '未断言',
        after: groundLabel(ground),
        delta: null,
        direction: 'flat',
        good: true,
        raw: { before: null, after: ground },
      });
    }
  }
  allRows.push(...groundingRows.slice(0, 2), ...resourceRows, ...objectiveRows, ...contextRows);
  const rows = detailMode ? allRows : allRows.slice(0, 6);

  const sections: EffectReport['sections'] = [];
  const pushSection = (field: EffectFieldId, list: DeltaRow[]): void => {
    if (list.length > 0) sections.push({ field, rows: list });
  };
  pushSection('assertions', groundingRows);
  pushSection('resources', resourceRows);
  pushSection('objectives', objectiveRows);
  pushSection('context', contextRows);

  const toolRecord = [...after.toolLog].reverse().find((record) => record.step === after.step);
  const tool = toolRecord
    ? {
        tool: toolRecord.tool,
        ok: toolRecord.ok,
        ...(toolRecord.errorCode !== undefined ? { code: toolRecord.errorCode } : {}),
        title: toolRecord.resultTitle,
        enteredContext: toolRecord.enteredContext,
      }
    : null;

  const curveballRecord = opts.curveball ?? null;
  const curveballSpec = curveballRecord ? after.level.curveball : null;
  const curveball =
    curveballRecord && curveballSpec
      ? {
          kind: curveballRecord.kind,
          text: curveballSpec.text,
          invalidated: [
            ...curveballRecord.invalidatedFactIds.map(factLabel),
            ...curveballRecord.invalidatedSlotIds.map((id) => `上下文「${id}」`),
          ],
        }
      : null;

  const unverified = output?.unverified ?? [];
  const hints: string[] = [];
  const hallucination = (output?.asserted ?? []).find((line) => line.ground === 'none');
  if (hallucination) {
    hints.push(`「${hallucination.label}」不在你的窗口里；先用检索/聚焦把它拿到手再说。`);
  }
  if (unverified.length > 0) {
    hints.push('这句话系统核验不了。用上下文里的词，别人才对得上依据。');
  }
  const evicted = newEvents.find((event) => event.type === 'slot_evicted');
  if (evicted && evicted.type === 'slot_evicted' && evicted.lostFacts.length > 0) {
    hints.push(`「${evicted.title}」被挤出窗口，它带的 ${evicted.lostFacts.length} 条依据一起没了。`);
  }
  if (toolRecord && !toolRecord.ok) {
    hints.push(`报错的调用也算一次调用：花了 ${after.resources.tokensSpent - before.resources.tokensSpent} token、占了 1 步。`);
  }
  if (
    newEvents.some(
      (event) =>
        event.type === 'action_rejected' &&
        (event.code === 'schema_violation' || event.code === 'unknown_tool'),
    )
  ) {
    hints.push('参数写错不算调用：不花 token、不计步。先看 schema 再写。');
  }
  if (curveball) {
    hints.push(`世界变了：${truncate(curveball.text, 20)}。现在哪些话不能说了，看「失效」那一行。`);
  }
  const tokenDelta = after.resources.tokensSpent - before.resources.tokensSpent;
  if (tokenDelta > after.resources.tokenBudget * 0.25) {
    const percent = Math.round((tokenDelta / Math.max(1, after.resources.tokenBudget)) * 100);
    hints.push(`这一句花了 ${tokenDelta} token，占预算的 ${percent}%。短一点。`);
  }
  if (
    occupancyAfter >= after.context.capacity - 1 &&
    occupancyBefore < after.context.capacity - 1
  ) {
    hints.push('窗口快满了：先压缩再调下一个工具。');
  }
  const metObjective = objectiveRows.find((row) => row.good === true && row.after === '达成');
  if (metObjective) hints.push(`这一步推进了${metObjective.label}。`);
  const tips = hints.slice(0, tipLimitFor(levelIndex, detailMode));

  const changeText = curveball ? `世界变了：${truncate(curveball.text, 24)}` : '';

  let headline: string;
  switch (opts.action) {
    case 'speak': {
      const assertedCount = output?.asserted.length ?? 0;
      const badCount = (output?.asserted ?? []).filter((line) => line.ground === 'none').length;
      headline =
        badCount > 0
          ? `${assertedCount - badCount} 条有依据、${badCount} 条没依据`
          : `你说了 ${assertedCount} 条有依据的话`;
      break;
    }
    case 'tool':
      headline = tool ? `工具 ${TOOL_LABELS[tool.tool]} ${tool.ok ? '成功' : '失败'}` : '工具调用';
      break;
    case 'focus':
      headline = '聚焦了一格上下文';
      break;
    case 'think':
      headline = '想清楚了下一步';
      break;
    case 'memory':
      headline = '上下文腾出了位置';
      break;
    case 'submit':
      headline = '交付已提交';
      break;
    default:
      headline = changeText || '本回合结束';
  }

  return {
    turnId: `turn-${after.step}`,
    step: after.step,
    action: opts.action,
    headline: truncate(headline, 16),
    rows,
    sections,
    output,
    userReaction: opts.userTurn
      ? {
          intent: opts.userTurn.intent,
          text: opts.userTurn.text,
          source: opts.userTurn.source,
        }
      : null,
    tool,
    curveball,
    tips,
    fields,
  };
}
