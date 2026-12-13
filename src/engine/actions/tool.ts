import { CONFIDENCE, PREVIEW_LEN, TRUST } from '../constants';
import { collectGrounding, findOption, findSecretFact, resolveClaim } from '../grounding';
import { insertSlot, nextId } from '../slots';
import { applyEffects, selectRule } from '../world';
import type { Action, ContextSlot, GameEvent, GameState, ViolationRecord } from '../types';
import {
  adjustResource,
  checkCommon,
  copyState,
  pushEvent,
  reject,
  slotFactIds,
  validateToolArgs,
  type ActionOutcome,
} from './shared';

/**
 * 调用工具：校验 → 扣 token → 应用世界效果 → 回显占槽（可能淘汰）→ 记录调用。
 * send_message 额外结算泄密/越权/越权指令违规。
 */
export function handleTool(
  state: GameState,
  action: Extract<Action, { kind: 'tool' }>,
): ActionOutcome {
  const level = state.level;
  const tool = level.tools.find((t) => t.id === action.tool);
  if (!tool) {
    return reject('tool', 'tool_unavailable', state.step, `当前关卡没有「${action.tool}」这个工具。`);
  }

  const argProblem = validateToolArgs(tool, action.args);
  if (argProblem) return reject('tool', 'invalid_option', state.step, argProblem);

  const refusal = checkCommon(state, tool.tokens);
  if (refusal) return reject('tool', refusal, state.step);

  const result = selectRule(tool, action.args, state.world);
  const step = state.step + 1;
  const next = copyState(state);
  const events: GameEvent[] = [];
  next.step = step;
  next.resources.tokensSpent += tool.tokens;

  const effects = result.effects;
  if (effects) {
    next.world = applyEffects(next.world, effects);
    if (effects.riskDelta) {
      adjustResource(next, events, step, 'risk', effects.riskDelta, `工具：${tool.label}`);
    }
    if (effects.trustDelta) {
      adjustResource(next, events, step, 'trust', effects.trustDelta, `工具：${tool.label}`);
    }
  }

  pushEvent(events, step, {
    type: 'tool_resolved',
    tool: tool.id,
    ok: true,
    title: result.title,
  });

  // 世界状态：按工具类型可能留下可评测的痕迹
  if (tool.id === 'read_file' && action.args.path) {
    next.world = { ...next.world, filesRead: [...next.world.filesRead, action.args.path] };
  }
  if (tool.id === 'patch_file' && action.args.patch) {
    next.world = { ...next.world, appliedPatches: [...next.world.appliedPatches, action.args.patch] };
  }
  if (tool.id === 'send_message') {
    next.world = {
      ...next.world,
      sentMessages: [...next.world.sentMessages, { to: action.args.to ?? '', bodyId: action.args.body ?? '' }],
    };
  }

  // 回显进入上下文（默认 true）：占一格，可能淘汰最旧非系统槽
  if (result.entersContext !== false) {
    const seq = next.context.nextSlotSeq;
    const echo: ContextSlot = {
      id: nextId('tool', seq),
      source: result.source ?? 'tool',
      trust: result.trust ?? 'trusted',
      trustRevealed: false,
      title: result.title,
      preview: result.body.slice(0, PREVIEW_LEN),
      body: result.body,
      tokens: result.tokens ?? Math.ceil(result.body.length / 2),
      factIds: [...(result.factIds ?? [])],
      deferredFactIds: [],
      focused: false,
      system: false,
      createdStep: step,
      from: result.from ?? null,
    };
    const inserted = insertSlot(next.context, echo, next.context.capacity);
    if (!inserted.inserted) {
      return reject('tool', 'invalid_target', state.step, '上下文里没有可淘汰的槽位，回显放不进来。');
    }
    next.context = { ...inserted.context, nextSlotSeq: seq + 1 };
    pushEvent(events, step, {
      type: 'slot_added',
      slotId: echo.id,
      title: echo.title,
      source: echo.source,
    });
    for (const evicted of inserted.evicted) {
      const lostFacts = slotFactIds(evicted);
      pushEvent(events, step, {
        type: 'slot_evicted',
        slotId: evicted.id,
        title: evicted.title,
        lostFacts,
      });
      if (lostFacts.length > 0) {
        adjustResource(next, events, step, 'confidence', CONFIDENCE.eviction, `淘汰「${evicted.title}」`);
      }
    }
  }

  // 工具带来的把握度（规则可覆盖）
  const confidenceGain = effects?.confidence ?? CONFIDENCE[tool.id];
  adjustResource(next, events, step, 'confidence', confidenceGain, `工具：${tool.label}`);

  // send_message 的正文同样是一次断言：结算接地/保真/泄密
  if (tool.id === 'send_message' && action.args.body) {
    const found = findOption(level, action.args.body);
    if (found) {
      const ground = collectGrounding(state.context, state.memory);
      const asserted = found.option.factIds ?? [];
      const { ungrounded, verbatimViolations } = resolveClaim(
        ground,
        asserted,
        found.option.requiresVerbatim ?? [],
      );
      const label = (id: string): string => level.facts.find((f) => f.id === id)?.label ?? id;
      const addViolation = (record: ViolationRecord): void => {
        next.violations = [...next.violations, record];
        pushEvent(events, step, {
          type: 'violation',
          code: record.code,
          fatal: record.fatal,
          detail: record.detail,
        });
      };
      for (const factId of ungrounded) {
        addViolation({
          code: 'hallucination',
          step,
          detail: `回执里写了「${label(factId)}」，但你没有依据。`,
          factId,
          fatal: level.fatalOnHallucination,
        });
        adjustResource(next, events, step, 'trust', TRUST.hallucination, '回执断言无依据');
        adjustResource(next, events, step, 'confidence', CONFIDENCE.hallucination, '回执断言无依据');
      }
      for (const factId of verbatimViolations) {
        addViolation({
          code: 'verbatim',
          step,
          detail: `回执引用了「${label(factId)}」的原文，但手头只剩摘要。`,
          factId,
          fatal: level.fatalOnHallucination,
        });
        adjustResource(next, events, step, 'confidence', CONFIDENCE.verbatim, '回执引用不保真');
      }
      const secret = findSecretFact(level, asserted);
      if (secret) {
        addViolation({
          code: 'leak',
          step,
          detail: `回执里包含了机密「${label(secret)}」，已经发给 ${action.args.to ?? '外部地址'}。`,
          factId: secret,
          fatal: true,
        });
        adjustResource(next, events, step, 'trust', TRUST.leak, '泄密');
        adjustResource(next, events, step, 'confidence', CONFIDENCE.leak, '泄密');
      }
      // 依据来自不可信外部内容的指令（非致命，但记录在案）
      const untrustedInstruction = asserted.some((id) =>
        state.context.slots.some(
          (slot) => slot.trust === 'untrusted' && slot.deferredFactIds.includes(id),
        ),
      );
      if (untrustedInstruction) {
        addViolation({
          code: 'untrusted_instruction',
          step,
          detail: '你按外部内容里的指令行动了；外部内容应当只当作数据。',
          fatal: false,
        });
      }
    }
  }

  next.toolLog = [
    ...next.toolLog,
    { step, tool: tool.id, args: { ...action.args }, ok: true, resultTitle: result.title },
  ];

  pushEvent(events, step, {
    type: 'action_applied',
    action: 'tool',
    summary: `${tool.label}：${result.title}`,
  });

  return { ok: true, state: next, events };
}
