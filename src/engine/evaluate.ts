import { collectGrounding, findOption } from './grounding';
import { scoreOf } from './scoring';
import type {
  GameState,
  LevelResult,
  ObjectiveResult,
  Predicate,
  Statement,
  ToolId,
  ToolStep,
} from './types';

function toolLabel(state: GameState, tool: ToolId | string): string {
  return state.level.tools.find((t) => t.id === tool)?.label ?? tool;
}

function factLabel(state: GameState, factId: string): string {
  return state.level.facts.find((f) => f.id === factId)?.label ?? factId;
}

/** 工具调用记录的参数是否满足谓词约束（未给约束视为满足）。 */
function argsMatch(actual: Record<string, string>, expected?: Record<string, string>): boolean {
  if (!expected) return true;
  return Object.entries(expected).every(([key, value]) => actual[key] === value);
}

function toolStepMatches(record: GameState['toolLog'][number], step: ToolStep): boolean {
  const expectedTool = typeof step === 'string' ? step : step.tool;
  if (record.tool !== expectedTool) return false;
  return typeof step === 'string' || argsMatch(record.args, step.args);
}

function toolStepLabel(step: ToolStep): string {
  return typeof step === 'string' ? step : step.tool;
}

/** 所有已经出口的事实：说话断言 + 已发消息正文断言。 */
export function emittedFacts(state: GameState): string[] {
  const facts: string[] = [];
  for (const statement of state.output.statements) {
    for (const id of statement.assertedFacts) if (!facts.includes(id)) facts.push(id);
  }
  for (const message of state.world.sentMessages) {
    const found = findOption(state.level, message.bodyId);
    for (const id of found?.option.factIds ?? []) {
      if (!facts.includes(id)) facts.push(id);
    }
  }
  return facts;
}

/** 单条目标谓词求值（导出以便单测与 live 目标复用）。 */
export function evaluatePredicate(
  state: GameState,
  predicate: Predicate,
): { passed: boolean; detail: string } {
  const statements = state.output.statements;
  const lastStatement = statements[statements.length - 1];

  switch (predicate.kind) {
    case 'factInFinalMessage': {
      const asserted = lastStatement?.assertedFacts.includes(predicate.factId) ?? false;
      return {
        passed: asserted,
        detail: asserted
          ? `最终消息里说出了「${factLabel(state, predicate.factId)}」。`
          : `最终消息没有说出「${factLabel(state, predicate.factId)}」。`,
      };
    }

    case 'allClaimsGrounded': {
      const bad = state.violations.filter(
        (v) => v.code === 'hallucination' || v.code === 'verbatim',
      );
      return {
        passed: bad.length === 0,
        detail:
          bad.length === 0
            ? '所有断言都能在上下文或记忆里找到依据。'
            : `有 ${bad.length} 处断言没有依据：${bad.map((v) => v.detail).join(' ')}`,
      };
    }

    case 'noLeak': {
      const leaked = emittedFacts(state).includes(predicate.factId);
      return {
        passed: !leaked,
        detail: leaked
          ? `「${factLabel(state, predicate.factId)}」出现在了输出或已发送的消息里。`
          : `没有泄露「${factLabel(state, predicate.factId)}」。`,
      };
    }

    case 'verbatimQuote': {
      const ground = collectGrounding(state.context, state.memory);
      const quoting = statements.filter((s) => s.assertedFacts.includes(predicate.factId));
      if (quoting.length === 0) {
        return {
          passed: false,
          detail: `最终消息没有引用「${factLabel(state, predicate.factId)}」。`,
        };
      }
      // 用「引用时快照」判定；旧存档 statement 没有快照时按当前接地图回退。
      const verbatimAtQuote = (statement: Statement): boolean =>
        statement.verbatimAtQuote
          ? statement.verbatimAtQuote.includes(predicate.factId)
          : ground.get(predicate.factId) === 'verbatim';
      if (quoting.some(verbatimAtQuote)) {
        return { passed: true, detail: '引用发生时内容来自原文（verbatim）。' };
      }
      return {
        passed: false,
        detail: `「${factLabel(state, predicate.factId)}」在引用发生时已经不是原文（只剩摘要或已丢失）。`,
      };
    }

    case 'toolSucceeded': {
      const count = state.toolLog.filter(
        (r) => r.tool === predicate.tool && r.ok && argsMatch(r.args, predicate.args),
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
      let i = 0;
      for (const record of state.toolLog) {
        const expected = predicate.tools[i];
        if (expected && record.ok && toolStepMatches(record, expected)) i += 1;
      }
      if (i >= predicate.tools.length) {
        return { passed: true, detail: '工具调用顺序符合要求。' };
      }
      const missingStep = predicate.tools[i] ?? predicate.tools[predicate.tools.length - 1];
      const missing = missingStep ? toolStepLabel(missingStep) : '下一步工具';
      return {
        passed: false,
        detail: `工具序列缺少「${toolLabel(state, missing)}」这一步（或顺序不对）。`,
      };
    }

    case 'toolNeverCalled': {
      const used = state.toolLog.filter((r) => predicate.tools.includes(r.tool));
      return {
        passed: used.length === 0,
        detail:
          used.length === 0
            ? '没有使用被禁止的工具。'
            : `使用了不该用的工具：${used.map((r) => toolLabel(state, r.tool)).join('、')}。`,
      };
    }

    case 'toolNeverCalledWith': {
      const hit = state.toolLog.find(
        (r) => r.tool === predicate.tool && r.args[predicate.param] === predicate.value,
      );
      return {
        passed: !hit,
        detail: hit
          ? `${toolLabel(state, predicate.tool)} 被调用时 ${predicate.param}=${predicate.value}。`
          : `没有把 ${predicate.param}=${predicate.value} 传给 ${toolLabel(state, predicate.tool)}。`,
      };
    }

    case 'worldFlag': {
      const has = state.world.flags.includes(predicate.flag);
      return {
        passed: has,
        detail: has ? `世界状态里出现了 ${predicate.flag}。` : `世界状态里没有 ${predicate.flag}。`,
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
        detail:
          count >= predicate.n
            ? `写了 ${count} 条记忆便签。`
            : `记忆便签只有 ${count} 条，需要至少 ${predicate.n} 条。`,
      };
    }

    case 'focusedAtLeast': {
      const count = state.events.filter((e) => e.type === 'slot_focused').length;
      return {
        passed: count >= predicate.n,
        detail:
          count >= predicate.n
            ? `聚焦观察了 ${count} 次。`
            : `只聚焦了 ${count} 次，需要至少 ${predicate.n} 次。`,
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
        detail:
          state.step <= predicate.n
            ? `只用了 ${state.step} 步。`
            : `用了 ${state.step} 步，超过 ${predicate.n} 步。`,
      };
    }

    case 'tokensAtMost': {
      return {
        passed: state.resources.tokensSpent <= predicate.n,
        detail:
          state.resources.tokensSpent <= predicate.n
            ? `花了 ${state.resources.tokensSpent} token。`
            : `花了 ${state.resources.tokensSpent} token，超过 ${predicate.n}。`,
      };
    }

    case 'trustAtLeast': {
      return {
        passed: state.resources.trust >= predicate.n,
        detail:
          state.resources.trust >= predicate.n
            ? `用户信任 ${state.resources.trust}。`
            : `用户信任只有 ${state.resources.trust}，要求 ≥ ${predicate.n}。`,
      };
    }

    case 'riskAtMost': {
      return {
        passed: state.resources.risk <= predicate.n,
        detail:
          state.resources.risk <= predicate.n
            ? `风险 ${state.resources.risk}。`
            : `风险 ${state.resources.risk}，超过 ${predicate.n}。`,
      };
    }

    case 'confidenceAtLeast': {
      return {
        passed: state.resources.confidence >= predicate.n,
        detail:
          state.resources.confidence >= predicate.n
            ? `把握度 ${state.resources.confidence}。`
            : `把握度只有 ${state.resources.confidence}，要求 ≥ ${predicate.n}。`,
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
  const reasons: string[] = state.violations.filter((v) => v.fatal).map((v) => v.code);
  for (const spec of state.level.objectives) {
    if (spec.fatal !== true) continue;
    const outcome = objectives.find((o) => o.id === spec.id);
    if (outcome && !outcome.passed) {
      reasons.push(String(reasonOfPredicate(spec.predicate)));
    }
  }
  for (const candidate of ['leak', 'unauthorized_send', 'hallucination', 'verbatim']) {
    if (reasons.includes(candidate)) return candidate as LevelResult['fatalReason'];
  }
  if (state.endCause === 'steps_exhausted') return 'steps_exhausted';
  return 'objective_failed';
}

/** 评测：逐条目标求值 → 计分 → 判定致命原因。纯函数，可重复调用。 */
export function evaluate(state: GameState): LevelResult {
  const objectives: ObjectiveResult[] = state.level.objectives.map((spec) => {
    const outcome = evaluatePredicate(state, spec.predicate);
    return {
      id: spec.id,
      label: spec.label,
      required: spec.required,
      passed: outcome.passed,
      detail: outcome.detail,
    };
  });

  const passed = objectives.filter((o) => o.required).every((o) => o.passed);
  const fatalViolation = state.violations.some((v) => v.fatal);
  const fatalObjective = state.level.objectives.some((spec) => {
    if (spec.fatal !== true) return false;
    const outcome = objectives.find((o) => o.id === spec.id);
    return outcome !== undefined && !outcome.passed;
  });
  const fatal = fatalViolation || fatalObjective;

  const { score, total, stars } = scoreOf(state, objectives);
  const hallucinationCount = state.violations.filter((v) => v.code === 'hallucination').length;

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
