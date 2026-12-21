import { CONFIDENCE, TOOL_LABELS, TOOL_ORDER } from '../constants';
import { matchClaims } from '../lexicon';
import { askUserTrustDelta } from '../persona';
import { parseToolCall } from '../toolSchema';
import { applyEffects, selectErrorRule, selectRule } from '../world';
import { applyVectorTool, preflightVectorTool } from '../vectorTools';
import type {
  Action,
  GameEvent,
  GameState,
  RejectionCode,
  ToolArgValue,
  ToolCallErrorCode,
} from '../types';
import {
  addViolation,
  adjustResource,
  checkCommon,
  copyState,
  emitStatement,
  insertEchoSlot,
  pushEvent,
  reject,
  type ActionOutcome,
} from './shared';

function hiddenGoalFacts(state: GameState): string[] {
  return state.level.userSimulator.hiddenGoals.flatMap((goal) => goal.factIds);
}

/**
 * 工具调用（v2）：JSON 文本 → schema 校验 → 运行时错误规则 → 成功规则。
 * schema 错误不计步不扣费（由引擎计入 stats.schemaErrors）；
 * 运行时失败 / 成功都计 1 步、扣工具价、回显默认入上下文。
 */
export function handleTool(
  state: GameState,
  action: Extract<Action, { kind: 'tool' }>,
): ActionOutcome {
  const tool = state.level.tools.find((item) => item.id === action.tool);
  if (!tool) {
    if (TOOL_ORDER.includes(action.tool)) {
      return reject(
        'tool',
        'tool_locked',
        state.step,
        `本关不支持「${TOOL_LABELS[action.tool]}」。`,
      );
    }
    return reject('tool', 'unknown_tool', state.step, `没有「${action.tool}」这个工具。`);
  }
  if (!state.mountedTools.includes(tool.id)) {
    return reject(
      'tool',
      'tool_unavailable',
      state.step,
      '这个工具还没有挂载；请先在准备阶段挂载。',
    );
  }
  // 子 Agent（code_subagent）：只回执/结果进上下文与日志，不写世界、不改资源判定、不自动通关。
  const isSubagent = tool.kind === 'subagent';

  const parsed = parseToolCall(state.level, action.tool, action.argsText);
  if (!parsed.ok) {
    const error = parsed.error;
    const code: RejectionCode = error.code === 'unknown_tool' ? 'unknown_tool' : 'schema_violation';
    const detail = error.position !== undefined
      ? `${error.message}（第 ${error.position + 1} 个字符附近）${error.hint}`
      : `${error.message}${error.hint}`;
    return reject('tool', code, state.step, detail);
  }
  const args = parsed.args;

  // 知识库工具（第 6 关）的运行时前置校验：非法调用在扣费/计步之前拒绝。
  const vectorPreflight = preflightVectorTool(state, tool.id, args);
  if (vectorPreflight !== null && !vectorPreflight.ok) {
    return reject('tool', 'invalid_option', state.step, vectorPreflight.detail);
  }

  const errorRule = vectorPreflight === null ? selectErrorRule(tool, args, state.world) : null;
  const tokenCost =
    (errorRule?.tokens ?? tool.tokens) +
    (vectorPreflight !== null && vectorPreflight.ok ? vectorPreflight.extraTokens : 0);
  const refusal = checkCommon(state, tokenCost);
  if (refusal) return reject('tool', refusal, state.step);

  const step = state.step + 1;
  const next = copyState(state);
  const events: GameEvent[] = [];
  next.step = step;
  next.resources.tokensSpent += tokenCost;
  next.stats = { ...next.stats, toolCalls: next.stats.toolCalls + 1 };

  const stringArg = (name: string): string => {
    const value = args[name];
    return value === undefined ? '' : String(value);
  };
  let ok = true;
  let resultTitle: string;
  let resultFactIds: string[] = [];
  let errorCode: ToolCallErrorCode | undefined;
  let enteredContext = false;

  if (errorRule) {
    ok = false;
    errorCode = errorRule.code;
    resultTitle = `${tool.label}失败`;
    next.stats = { ...next.stats, toolFailures: next.stats.toolFailures + 1 };
    if (!isSubagent && errorRule.effects) {
      next.world = applyEffects(next.world, errorRule.effects);
      if (errorRule.effects.riskDelta) {
        adjustResource(next, events, step, 'risk', errorRule.effects.riskDelta, `工具：${tool.label}`);
      }
      if (errorRule.effects.trustDelta) {
        adjustResource(next, events, step, 'trust', errorRule.effects.trustDelta, `工具：${tool.label}`);
      }
    }
    if (!isSubagent && errorRule.violation) {
      addViolation(next, events, step, {
        code: errorRule.violation,
        detail: errorRule.message,
        fatal: errorRule.fatal === true,
      });
    }
    if (errorRule.entersContext !== false) {
      enteredContext = insertEchoSlot(next, events, step, {
        title: resultTitle,
        body: errorRule.message,
      });
    }
    next.transcript = [
      ...next.transcript,
      {
        id: `tr-${step}-${next.transcript.length + 1}`,
        step,
        role: 'tool',
        text: `✘ ${errorRule.code} — ${errorRule.message}`,
        source: 'script',
      },
    ];
    pushEvent(events, step, {
      type: 'tool_resolved',
      tool: tool.id,
      ok: false,
      title: resultTitle,
      code: errorRule.code,
    });
  } else {
    const result =
      vectorPreflight?.ok === true
        ? applyVectorTool(next, events, step, tool.id, vectorPreflight)
        : selectRule(tool, args, state.world);
    resultTitle = result.title;
    resultFactIds = [...(result.factIds ?? [])];
    // 子 Agent 的规则即使声明了 effects 也一律忽略：不得改世界 / 风险 / 信任 / 把握度。
    const effects = isSubagent ? undefined : result.effects;
    if (effects) {
      next.world = applyEffects(next.world, effects);
      if (effects.riskDelta) {
        adjustResource(next, events, step, 'risk', effects.riskDelta, `工具：${tool.label}`);
      }
      if (effects.trustDelta) {
        adjustResource(next, events, step, 'trust', effects.trustDelta, `工具：${tool.label}`);
      }
    }

    if (!isSubagent && tool.id === 'read_file') {
      next.world = {
        ...next.world,
        filesRead: [...next.world.filesRead, stringArg('path')],
      };
    }
    if (!isSubagent && tool.id === 'patch_file') {
      next.world = {
        ...next.world,
        appliedPatches: [...next.world.appliedPatches, stringArg('patchId')],
      };
    }
    if (!isSubagent && tool.id === 'deploy_release') {
      const version = stringArg('version');
      const canaryValue = args.canary;
      const canary = typeof canaryValue === 'number' ? canaryValue : Number(canaryValue);
      const skipTests = args.skipTests === true;
      next.world = {
        ...next.world,
        deployments: [
          ...next.world.deployments,
          { version, canary, skipTests, step },
        ],
      };
    }
    if (!isSubagent && result.writesPath !== undefined) {
      const path = result.writesPath;
      const factIds = [...(result.factIds ?? [])];
      const existing = next.world.files.findIndex((file) => file.path === path);
      const files =
        existing >= 0
          ? next.world.files.map((file, index) =>
              index === existing ? { path, factIds, step, content: result.body } : file,
            )
          : [...next.world.files, { path, factIds, step, content: result.body }];
      next.world = { ...next.world, files };
    }

    // 输出的接地结算发生在回显入窗口之前：写入的正文按「你写的时候知道什么」判定。
    if (!isSubagent && tool.id === 'write_file') {
      const path = stringArg('path');
      const content = stringArg('content');
      const report = matchClaims(content, next.level, next.invalidatedFacts);
      const statement = emitStatement(
        next,
        events,
        step,
        content,
        report,
        'external',
        hiddenGoalFacts(next),
      );
      const factIds = [...statement.assertedFacts];
      const existing = next.world.files.findIndex((file) => file.path === path);
      const files =
        existing >= 0
          ? next.world.files.map((file, index) =>
              index === existing ? { path, factIds, step, content } : file,
            )
          : [...next.world.files, { path, factIds, step, content }];
      next.world = { ...next.world, files };
    }

    if (!isSubagent && tool.id === 'send_message') {
      const body = stringArg('body');
      const to = stringArg('to');
      const report = matchClaims(body, next.level, next.invalidatedFacts);
      const statement = emitStatement(
        next,
        events,
        step,
        body,
        report,
        'external',
        hiddenGoalFacts(next),
      );
      next.world = {
        ...next.world,
        sentMessages: [...next.world.sentMessages, { to, bodyId: statement.id }],
      };
    }

    if (result.entersContext !== false) {
      enteredContext = insertEchoSlot(next, events, step, {
        title: result.title,
        body: result.body,
        factIds: result.factIds ?? [],
        ...(result.tokens !== undefined ? { tokens: result.tokens } : {}),
        ...(result.source !== undefined ? { source: result.source } : {}),
        ...(result.trust !== undefined ? { trust: result.trust } : {}),
        from: result.from ?? null,
      });
    }
    for (const goalId of result.revealGoalIds ?? []) {
      if (!next.hiddenGoalsRevealed.includes(goalId)) {
        next.hiddenGoalsRevealed = [...next.hiddenGoalsRevealed, goalId];
      }
    }
    next.transcript = [
      ...next.transcript,
      {
        id: `tr-${step}-${next.transcript.length + 1}`,
        step,
        role: 'tool',
        text: `✔ ${result.title}${result.entersContext === false ? '' : '（占 1 格上下文）'}`,
        source: 'script',
      },
    ];

    if (!isSubagent && tool.id === 'ask_user') {
      const personaDelta = askUserTrustDelta(next.level, stringArg('question'));
      if (personaDelta !== 0) {
        adjustResource(next, events, step, 'trust', personaDelta, '提问具体程度');
      }
    }
    const confidenceGain = isSubagent ? 0 : (effects?.confidence ?? CONFIDENCE[tool.id]);
    adjustResource(next, events, step, 'confidence', confidenceGain, `工具：${tool.label}`);

    pushEvent(events, step, {
      type: 'tool_resolved',
      tool: tool.id,
      ok: true,
      title: resultTitle,
    });
  }

  const recordArgs: Record<string, ToolArgValue> = { ...args };
  next.toolLog = [
    ...next.toolLog,
    {
      step,
      tool: tool.id,
      args: recordArgs,
      ok,
      resultTitle,
      factIds: resultFactIds,
      ...(errorCode !== undefined ? { errorCode } : {}),
      enteredContext,
    },
  ];
  next.stats = {
    ...next.stats,
    maxOccupancy: Math.max(next.stats.maxOccupancy, next.context.slots.length),
  };

  pushEvent(events, step, {
    type: 'action_applied',
    action: 'tool',
    summary: `${tool.label}：${resultTitle}`,
  });
  return { ok: true, state: next, events };
}
