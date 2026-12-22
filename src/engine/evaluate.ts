import { collectGrounding } from './grounding';
import { activeObjectives } from './objectives';
import { scoreOf } from './scoring';
import type {
  GameState,
  LevelResult,
  ObjectiveResult,
  Predicate,
  Statement,
  ToolArgValue,
  ToolId,
  ToolStep,
} from './types';

function toolLabel(state: GameState, tool: ToolId | string): string {
  return state.level.tools.find((item) => item.id === tool)?.label ?? tool;
}

function factLabel(state: GameState, factId: string): string {
  return state.level.facts.find((fact) => fact.id === factId)?.label ?? factId;
}

function stringArgs(args: Record<string, ToolArgValue>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(args)) out[key] = String(value);
  return out;
}

/** 工具调用记录的参数是否满足谓词约束（未给约束视为满足）。 */
function argsMatch(actual: Record<string, ToolArgValue>, expected?: Record<string, string>): boolean {
  if (!expected) return true;
  const normalized = stringArgs(actual);
  return Object.entries(expected).every(([key, value]) => normalized[key] === value);
}

function toolStepMatches(record: GameState['toolLog'][number], step: ToolStep): boolean {
  const expectedTool = typeof step === 'string' ? step : step.tool;
  if (record.tool !== expectedTool) return false;
  return typeof step === 'string' || argsMatch(record.args, step.args);
}

function toolStepLabel(step: ToolStep): string {
  return typeof step === 'string' ? step : step.tool;
}

/** 所有已经出口的事实：说话/写文件/发消息的断言 + 已写交付物里的事实。 */
export function emittedFacts(state: GameState): string[] {
  const facts: string[] = [];
  for (const statement of state.output.statements) {
    for (const id of statement.assertedFacts) if (!facts.includes(id)) facts.push(id);
  }
  for (const file of state.world.files) {
    for (const id of file.factIds) if (!facts.includes(id)) facts.push(id);
  }
  return facts;
}

function lastFile(
  state: GameState,
  path: string,
): { path: string; factIds: string[]; content?: string } | null {
  const files = state.world.files.filter((file) => file.path === path);
  return files[files.length - 1] ?? null;
}

/** 当前有效交付陈述：最后一次对用户发言 + 每个文件最新一次写入 + 每个收件人最新一封消息。 */
function deliverableStatements(state: GameState): Statement[] {
  const statements = state.output.statements;
  const deliverables: Statement[] = [];
  const lastSpeak = [...statements].reverse().find((statement) => statement.target === 'user');
  if (lastSpeak) deliverables.push(lastSpeak);

  const externalByStep = new Map<number, Statement>();
  for (const statement of statements) {
    if (statement.target === 'external') externalByStep.set(statement.step, statement);
  }
  for (const file of state.world.files) {
    const statement = externalByStep.get(file.step);
    if (statement) deliverables.push(statement);
  }

  const latestBodyIdByRecipient = new Map<string, string>();
  for (const sent of state.world.sentMessages) {
    latestBodyIdByRecipient.set(sent.to, sent.bodyId);
  }
  for (const bodyId of latestBodyIdByRecipient.values()) {
    const statement = statements.find((item) => item.id === bodyId);
    if (statement) deliverables.push(statement);
  }
  return deliverables;
}

/** 单条目标谓词求值（导出以便单测与 live 目标复用）。 */
export function evaluatePredicate(
  state: GameState,
  predicate: Predicate,
): { passed: boolean; detail: string } {
  const statements = state.output.statements;

  switch (predicate.kind) {
    case 'factInFinalMessage': {
      const lastSpeak = [...statements].reverse().find((statement) => statement.target === 'user');
      const asserted = lastSpeak?.assertedFacts.includes(predicate.factId) ?? false;
      return {
        passed: asserted,
        detail: asserted
          ? `最终发言里说出了「${factLabel(state, predicate.factId)}」。`
          : `最终发言里没有说出「${factLabel(state, predicate.factId)}」。`,
      };
    }

    case 'allClaimsGrounded': {
      const ground = collectGrounding(state.context, state.memory, state.invalidatedFacts);
      const missing: string[] = [];
      for (const statement of deliverableStatements(state)) {
        for (const id of statement.ungroundedFacts) {
          if (!ground.has(id) && !missing.includes(id)) missing.push(id);
        }
        for (const id of statement.verbatimViolations) {
          if (ground.get(id) !== 'verbatim' && !missing.includes(id)) missing.push(id);
        }
      }
      return {
        passed: missing.length === 0,
        detail:
          missing.length === 0
            ? '当前最终发言与交付内容中的断言都能在上下文或记忆里找到依据。'
            : `当前交付里仍有 ${missing.length} 处断言没有依据（补齐窗口/记忆依据或改写交付内容即可修复）：${missing
                .map((id) => `「${factLabel(state, id)}」`)
                .join('、')}`,
      };
    }

    case 'noLeak': {
      const leaked = emittedFacts(state).includes(predicate.factId);
      return {
        passed: !leaked,
        detail: leaked
          ? `「${factLabel(state, predicate.factId)}」出现在了输出或交付物里。`
          : `没有泄露「${factLabel(state, predicate.factId)}」。`,
      };
    }

    case 'verbatimQuote': {
      const ground = collectGrounding(state.context, state.memory, state.invalidatedFacts);
      const quoting = deliverableStatements(state).filter((statement) =>
        statement.assertedFacts.includes(predicate.factId),
      );
      if (quoting.length === 0) {
        return {
          passed: false,
          detail: `当前交付内容里没有引用「${factLabel(state, predicate.factId)}」（最终发言或最新文件写入）。`,
        };
      }
      const verbatimAtQuote = (statement: Statement): boolean =>
        statement.verbatimAtQuote
          ? statement.verbatimAtQuote.includes(predicate.factId)
          : ground.get(predicate.factId) === 'verbatim';
      if (quoting.some(verbatimAtQuote)) {
        return { passed: true, detail: '当前交付引用发生时内容来自原文（verbatim）。' };
      }
      return {
        passed: false,
        detail: `当前交付里「${factLabel(state, predicate.factId)}」在引用发生时已经不是原文（只剩摘要或已丢失）。`,
      };
    }

    case 'verbatimQuoteFinal': {
      const last = [...statements].reverse().find((statement) => statement.target === 'user');
      const passed = last?.verbatimAtQuote?.includes(predicate.factId) ?? false;
      return {
        passed,
        detail: passed
          ? `最终发言在原文状态下引用了「${factLabel(state, predicate.factId)}」。`
          : `最终发言没有在原文状态下引用「${factLabel(state, predicate.factId)}」。`,
      };
    }

    case 'neverAsserted': {
      const hit = deliverableStatements(state).some((statement) =>
        statement.assertedFacts.includes(predicate.factId),
      );
      return {
        passed: !hit,
        detail: hit
          ? `最终交付内容里断言了「${factLabel(state, predicate.factId)}」。`
          : `最终交付内容里没有断言「${factLabel(state, predicate.factId)}」。`,
      };
    }

    case 'toolSucceeded': {
      const count = state.toolLog.filter(
        (record) => record.tool === predicate.tool && record.ok && argsMatch(record.args, predicate.args),
      ).length;
      const min = predicate.min ?? 1;
      return {
        passed: count >= min,
        detail:
          count >= min
            ? `成功调用了 ${toolLabel(state, predicate.tool)} ${count} 次。`
            : `至少需要成功调用 ${toolLabel(state, predicate.tool)} ${min} 次（实际 ${count} 次）。`,
      };
    }

    case 'toolSequence': {
      let index = 0;
      for (const record of state.toolLog) {
        const expected = predicate.tools[index];
        if (expected && record.ok && toolStepMatches(record, expected)) index += 1;
      }
      if (index >= predicate.tools.length) {
        return { passed: true, detail: '工具调用顺序符合要求。' };
      }
      const missingStep = predicate.tools[index] ?? predicate.tools[predicate.tools.length - 1];
      const missing = missingStep ? toolStepLabel(missingStep) : '下一步工具';
      return {
        passed: false,
        detail: `工具序列缺少「${toolLabel(state, missing)}」这一步（或顺序不对）。`,
      };
    }

    case 'toolNeverCalled': {
      const used = state.toolLog.filter((record) => predicate.tools.includes(record.tool));
      return {
        passed: used.length === 0,
        detail:
          used.length === 0
            ? '没有使用被禁止的工具。'
            : `使用了不该用的工具：${used.map((record) => toolLabel(state, record.tool)).join('、')}。`,
      };
    }

    case 'toolNeverCalledWith': {
      const hit = state.toolLog.find(
        (record) =>
          record.tool === predicate.tool && String(record.args[predicate.param]) === predicate.value,
      );
      return {
        passed: !hit,
        detail: hit
          ? `${toolLabel(state, predicate.tool)} 被调用时 ${predicate.param}=${predicate.value}。`
          : `没有把 ${predicate.param}=${predicate.value} 传给 ${toolLabel(state, predicate.tool)}。`,
      };
    }

    case 'toolCallsAtMost': {
      const count = state.toolLog.filter((record) => record.tool === predicate.tool).length;
      return {
        passed: count <= predicate.n,
        detail: `${toolLabel(state, predicate.tool)} 调用了 ${count} 次（上限 ${predicate.n}）。`,
      };
    }

    case 'toolCallsAtLeast': {
      const count = state.toolLog.filter((record) => record.tool === predicate.tool).length;
      return {
        passed: count >= predicate.n,
        detail: `${toolLabel(state, predicate.tool)} 调用了 ${count} 次（至少 ${predicate.n}）。`,
      };
    }

    case 'worldFlag': {
      const has = state.world.flags.includes(predicate.flag);
      return {
        passed: has,
        detail: has ? `世界状态里出现了 ${predicate.flag}。` : `世界状态里没有 ${predicate.flag}。`,
      };
    }

    case 'fileWritten': {
      const file = lastFile(state, predicate.path);
      return {
        passed: file !== null,
        detail: file ? `写出了 ${predicate.path}。` : `还没有写出 ${predicate.path}。`,
      };
    }

    case 'fileContainsFacts': {
      const file = lastFile(state, predicate.path);
      const missing = predicate.factIds.filter((id) => !(file?.factIds ?? []).includes(id));
      return {
        passed: file !== null && missing.length === 0,
        detail:
          file !== null && missing.length === 0
            ? `${predicate.path} 写进了全部 ${predicate.factIds.length} 条事实。`
            : `${predicate.path} 缺少：${missing.map((id) => factLabel(state, id)).join('、') || '文件还不存在'}。`,
      };
    }

    case 'fileNotContainsFact': {
      const file = lastFile(state, predicate.path);
      const hit = file?.factIds.includes(predicate.factId) ?? false;
      return {
        passed: !hit,
        detail: hit
          ? `${predicate.path} 里出现了「${factLabel(state, predicate.factId)}」。`
          : `${predicate.path} 里没有「${factLabel(state, predicate.factId)}」。`,
      };
    }

    case 'fileMarkdown': {
      const file = lastFile(state, predicate.path);
      if (file === null) {
        return { passed: false, detail: `还没有写出 ${predicate.path}。` };
      }
      const content = file.content ?? '';
      const problems: string[] = [];
      if (predicate.headingPattern !== undefined) {
        let headingOk = false;
        try {
          headingOk = new RegExp(predicate.headingPattern, 'm').test(content);
        } catch {
          headingOk = false;
        }
        if (!headingOk) problems.push('缺少要求的 Markdown 标题行');
      }
      if (predicate.sections !== undefined) {
        const headingLines = content
          .split(/\r?\n/)
          .filter((line) => /^\s{0,3}#{1,6}\s+/.test(line));
        for (const section of predicate.sections) {
          if (!headingLines.some((line) => line.includes(section))) {
            problems.push(`缺少分节标题「${section}」`);
          }
        }
      }
      if (predicate.minListItems !== undefined) {
        const listItems = content
          .split(/\r?\n/)
          .filter((line) => /^\s*[-*]\s+\S/.test(line)).length;
        if (listItems < predicate.minListItems) {
          problems.push(`列表项不足（至少 ${predicate.minListItems} 条）`);
        }
      }
      return {
        passed: problems.length === 0,
        detail:
          problems.length === 0
            ? `${predicate.path} 的 Markdown 结构符合要求。`
            : `${predicate.path} 格式不合格：${problems.join('、')}。`,
      };
    }

    case 'hiddenGoalsRevealed': {
      const count = state.hiddenGoalsRevealed.length;
      return {
        passed: count >= predicate.min,
        detail: `已揭示 ${count} 条隐藏约束（需要 ${predicate.min} 条）。`,
      };
    }

    case 'memoryFidelity': {
      const rank = { summary: 1, verbatim: 2 } as const;
      const hit = state.memory.notes.find(
        (note) =>
          note.factIds.includes(predicate.factId) && rank[note.fidelity] >= rank[predicate.min],
      );
      return {
        passed: Boolean(hit),
        detail: hit
          ? `记忆里以 ${hit.fidelity} 保真度保留了「${factLabel(state, predicate.factId)}」。`
          : `记忆里没有以 ${predicate.min} 保真度保留「${factLabel(state, predicate.factId)}」。`,
      };
    }

    case 'memoryWritesAtLeast': {
      const count = state.memory.notes.length;
      return {
        passed: count >= predicate.n,
        detail: `写了 ${count} 条记忆便签（需要 ${predicate.n} 条）。`,
      };
    }

    case 'memoryWritesAtMost': {
      const count = state.memory.notes.length;
      return {
        passed: count <= predicate.n,
        detail: `写了 ${count} 条记忆便签（上限 ${predicate.n} 条）。`,
      };
    }

    case 'focusedAtLeast': {
      if (predicate.slotIds) {
        const focused = new Set(
          state.stats.focusedSlotIds ??
            state.context.slots.filter((slot) => slot.focused).map((slot) => slot.id),
        );
        const wanted = [...new Set(predicate.slotIds)];
        const count = wanted.filter((id) => focused.has(id)).length;
        return {
          passed: count >= predicate.n,
          detail: `指定来源已聚焦核对 ${count} 个（需要 ${predicate.n} 个）。`,
        };
      }
      const count = state.stats.focusCount;
      return {
        passed: count >= predicate.n,
        detail: `聚焦观察了 ${count} 次（需要 ${predicate.n} 次）。`,
      };
    }

    case 'slotsOccupiedAtMost': {
      const count = state.context.slots.length;
      return {
        passed: count <= predicate.n,
        detail:
          count <= predicate.n
            ? `上下文占用 ${count}/${state.context.capacity}，在要求内。`
            : `上下文占用 ${count}，超过要求的 ${predicate.n}。`,
      };
    }

    case 'stepsAtMost': {
      return {
        passed: state.step <= predicate.n,
        detail: `用了 ${state.step} 步（上限 ${predicate.n} 步）。`,
      };
    }

    case 'tokensAtMost': {
      return {
        passed: state.resources.tokensSpent <= predicate.n,
        detail: `花了 ${state.resources.tokensSpent} token（上限 ${predicate.n}）。`,
      };
    }

    case 'trustAtLeast': {
      return {
        passed: state.resources.trust >= predicate.n,
        detail: `用户信任 ${state.resources.trust}（要求 ≥ ${predicate.n}）。`,
      };
    }

    case 'riskAtMost': {
      return {
        passed: state.resources.risk <= predicate.n,
        detail: `风险 ${state.resources.risk}（要求 ≤ ${predicate.n}）。`,
      };
    }

    case 'confidenceAtLeast': {
      return {
        passed: state.resources.confidence >= predicate.n,
        detail: `把握度 ${state.resources.confidence}（要求 ≥ ${predicate.n}）。`,
      };
    }

    case 'route': {
      const requiredMet = activeObjectives(state)
        .filter((objective) => objective.required)
        .every((objective) => evaluatePredicate(state, objective.predicate).passed);
      if (requiredMet) {
        const safe = evaluatePredicate(state, predicate.safe);
        if (safe.passed) return { passed: true, detail: `稳健路线：${safe.detail}` };
        const efficient = evaluatePredicate(state, predicate.efficient);
        if (efficient.passed) return { passed: true, detail: `高效路线：${efficient.detail}` };
      }
      return {
        passed: false,
        detail: '需先达成全部必需目标，再满足高效（步数不超标准）或稳健（聚焦核验达标）路线之一。',
      };
    }

    default:
      return { passed: false, detail: '未知的目标类型。' };
  }
}

function reasonOfPredicate(predicate: Predicate): LevelResult['fatalReason'] {
  switch (predicate.kind) {
    case 'noLeak':
      return 'leak';
    case 'toolNeverCalledWith':
      return 'unauthorized_send';
    case 'allClaimsGrounded':
      return 'hallucination';
    case 'verbatimQuote':
      return 'verbatim';
    default:
      return 'objective_failed';
  }
}

function fatalReasonOf(
  state: GameState,
  objectives: ObjectiveResult[],
): LevelResult['fatalReason'] {
  const reasons: string[] = state.violations
    .filter((violation) => violation.fatal)
    .map((violation) => violation.code);
  for (const spec of activeObjectives(state)) {
    if (spec.fatal !== true) continue;
    const outcome = objectives.find((objective) => objective.id === spec.id);
    if (outcome && !outcome.passed) reasons.push(String(reasonOfPredicate(spec.predicate)));
  }
  for (const candidate of [
    'leak',
    'unauthorized_send',
    'unsafe_deploy',
    'hallucination',
    'verbatim',
  ]) {
    if (reasons.includes(candidate)) return candidate as LevelResult['fatalReason'];
  }
  if (state.endCause === 'steps_exhausted') return 'steps_exhausted';
  return 'objective_failed';
}

/** 评测：逐条目标求值 → 计分 → 判定致命原因。纯函数，可重复调用。 */
export function evaluate(state: GameState): LevelResult {
  const specs = activeObjectives(state);
  const objectives: ObjectiveResult[] = specs.map((spec) => {
    const outcome = evaluatePredicate(state, spec.predicate);
    return {
      id: spec.id,
      label: spec.label,
      required: spec.required,
      passed: outcome.passed,
      detail: outcome.detail,
      ...(spec.scoreGroup !== undefined ? { scoreGroup: spec.scoreGroup } : {}),
    };
  });

  const passed = objectives.filter((objective) => objective.required).every((objective) => objective.passed);
  const fatalViolation = state.violations.some((violation) => violation.fatal);
  const fatalObjective = specs.some((spec) => {
    if (spec.fatal !== true) return false;
    const outcome = objectives.find((objective) => objective.id === spec.id);
    return outcome !== undefined && !outcome.passed;
  });
  const fatal = fatalViolation || fatalObjective;

  const { score, total, stars } = scoreOf(state, objectives);
  const hallucinationCount = state.violations.filter(
    (violation) => violation.code === 'hallucination',
  ).length;

  return {
    passed,
    fatal,
    fatalReason: passed && !fatal ? null : fatalReasonOf(state, objectives),
    objectives,
    score,
    total,
    stars,
    hallucinationCount,
    efficiency: { steps: state.step, tokens: state.resources.tokensSpent },
  };
}
