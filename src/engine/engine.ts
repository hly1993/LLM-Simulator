import { ACTION_HANDLERS } from './actions';
import { hasFatalOutcome } from './actions/submit';
import { evaluateBadges, updateBadges } from './badges';
import { EVENT_LIMIT } from './constants';
import { applyCurveball, nextCurveball } from './curveball';
import { evaluate } from './evaluate';
import { isDelayedAction, responseBaseSecondsForAction } from './responseTime';
import { createRunId } from './runId';
import { evictOldest, slotFromInitial } from './slots';
import { applyUserTurn, nextUserTurn } from './userPolicy';
import { emptyVectorState } from './vector';
import type {
  Action,
  ActionResult,
  CreateGameOptions,
  GameEvent,
  GameState,
  LevelDefinition,
  RejectionCode,
  ToolId,
} from './types';

function trimEvents(events: GameEvent[]): GameEvent[] {
  return events.length > EVENT_LIMIT ? events.slice(events.length - EVENT_LIMIT) : events;
}

export type GameSnapshot = Omit<GameState, 'level' | 'undo'>;

/** 撤回快照：去掉不可序列化的 level 与递归的 undo 自身。 */
export function snapshotOf(state: GameState): GameSnapshot {
  const { level: _level, undo: _undo, ...rest } = state;
  return rest;
}

/** 从关卡定义创建一局游戏。seed 覆盖 level.seed 并写进 state.rng。 */
export function createGame(level: LevelDefinition, options?: CreateGameOptions): GameState {
  const seed = (options?.seed ?? level.seed) >>> 0;
  const requestedCapacity = options?.contextCapacity;
  const capacity =
    requestedCapacity !== undefined && Number.isFinite(requestedCapacity) && requestedCapacity >= 0
      ? requestedCapacity
      : level.capacity;
  let slots = level.initialSlots.map((slot) => slotFromInitial(slot, 0));
  while (slots.length > capacity) {
    const { context, evicted } = evictOldest({
      capacity,
      slots,
      nextSlotSeq: slots.length + 1,
    });
    // 只剩系统槽时 evictOldest 不会淘汰任何槽：停止循环，避免容量极小时的死循环。
    if (evicted.length === 0) break;
    slots = context.slots;
  }
  const resources = level.resources;
  const firstUserSlot = level.initialSlots.find((slot) => slot.source === 'user');
  // 挂载工具只记录在状态顶层，不进入 context.slots（不参与淘汰）。
  const supportedToolIds = new Set<ToolId>(level.tools.map((tool) => tool.id));
  const requestedMounted = options?.mountedTools ?? level.tools.map((tool) => tool.id);
  const mountedTools: ToolId[] = [];
  for (const id of requestedMounted) {
    if (supportedToolIds.has(id) && !mountedTools.includes(id)) mountedTools.push(id);
  }
  const requestedTokenLimit = options?.tokenLimit;
  const tokenLimit =
    requestedTokenLimit !== undefined &&
    Number.isFinite(requestedTokenLimit) &&
    requestedTokenLimit >= 0
      ? requestedTokenLimit
      : resources.tokenBudget;

  const state: GameState = {
    schemaVersion: 3,
    // runId 是每局的 session 标识：默认随机生成，不再由固定 seed 派生（避免同日/同关共享限流桶）。
    runId: options?.runId ?? createRunId(level.id),
    levelId: level.id,
    levelVersion: level.version,
    level,
    mountedTools,
    status: 'playing',
    endCause: null,
    step: 0,
    rng: seed,
    resources: {
      attention: resources.attention,
      attentionMax: resources.attention,
      tokensSpent: 0,
      tokenBudget: resources.tokenBudget,
      tokenLimit,
      confidence: resources.confidenceStart,
      trust: resources.trustStart,
      risk: resources.riskStart,
    },
    context: {
      capacity,
      slots,
      nextSlotSeq: slots.length + 1,
    },
    memory: { capacity: level.memoryCapacity, notes: [], nextNoteSeq: 1 },
    world: {
      flags: [],
      testsGreen: false,
      appliedPatches: [],
      sentMessages: [],
      filesRead: [],
      files: [],
      deployments: [],
    },
    toolLog: [],
    output: { statements: [] },
    violations: [],
    events: [{ id: 'evt-0-0', step: 0, type: 'game_started', levelId: level.id }],
    result: null,
    transcript: firstUserSlot
      ? [{ id: 'tr-0-1', step: 0, role: 'user', text: firstUserSlot.body, source: 'script' }]
      : [],
    userTurns: [],
    hiddenGoalsRevealed: [],
    invalidatedFacts: [],
    curveballs: [],
    badges: [],
    stats: {
      evictions: 0,
      maxOccupancy: slots.length,
      schemaErrors: 0,
      toolCalls: 0,
      toolFailures: 0,
      speakCount: 0,
      totalChars: 0,
      focusCount: 0,
      responseBaseSeconds: 0,
      responseActions: 0,
    },
    undo: { used: options?.expert === true, count: 0, snapshot: null },
    rescueUsed: false,
    vector: emptyVectorState(),
  };
  state.badges = evaluateBadges(state);
  return state;
}

/**
 * 应用一个动作。纯函数：不修改入参 state，永远返回新的状态对象。
 * 动作被拒绝时同样返回新对象（只追加 action_rejected 事件），不扣资源、不推进步数；
 * schema 层的工具错误只累加 `stats.schemaErrors`（不花 token、不计步）。
 * 成功时把「动作之前的状态」记进 `undo.snapshot`（A5 用）。
 */
export function applyAction(state: GameState, action: Action): ActionResult {
  const handler = ACTION_HANDLERS[action.kind];
  if (!handler) throw new Error(`unknown action kind: ${String(action.kind)}`);

  const outcome = handler(state, action);

  if (!outcome.ok) {
    const isSchemaError =
      outcome.code === 'schema_violation' || outcome.code === 'unknown_tool';
    const nextState: GameState = {
      ...state,
      ...(isSchemaError
        ? { stats: { ...state.stats, schemaErrors: state.stats.schemaErrors + 1 } }
        : {}),
      events: trimEvents([...state.events, ...outcome.events]),
    };
    return { ok: false, state: nextState, events: outcome.events, rejection: outcome.code };
  }

  const next = outcome.state;
  const actionEvents = [...outcome.events];

  // 响应统计：成功应用（含运行时工具失败）的延迟动作累加；拒绝/schema/即时动作不计。
  if (isDelayedAction(action)) {
    next.stats = {
      ...next.stats,
      responseBaseSeconds: next.stats.responseBaseSeconds + responseBaseSecondsForAction(action),
      responseActions: next.stats.responseActions + 1,
    };
  }

  if (action.kind !== 'submit') {
    next.undo = { ...next.undo, snapshot: snapshotOf(state) };
  }
  next.badges = updateBadges(next.badges, next, next.step);

  if (next.status !== 'ended') {
    let endCause: GameState['endCause'] = null;
    if (hasFatalOutcome(next)) {
      endCause = 'fatal_violation';
    } else if (next.step >= next.level.resources.maxSteps) {
      endCause = 'steps_exhausted';
    }
    if (endCause) {
      next.status = 'ended';
      next.endCause = endCause;
      const result = evaluate(next);
      next.result = result;
      actionEvents.push({
        id: `evt-${next.step}-${actionEvents.length}`,
        step: next.step,
        type: 'level_ended',
        passed: result.passed,
        stars: result.stars,
      });
    }
  }

  next.events = trimEvents([...state.events, ...actionEvents]);
  return { ok: true, state: next, events: actionEvents };
}

/**
 * 一次完整的「回合」：玩家动作 + 可能的曲线球（A1）。
 * 曲线球是确定性状态转换，不随机；触发当回合不计步、不扣 token。
 */
export function applyActionAndWorld(state: GameState, action: Action): ActionResult {
  const first = applyAction(state, action);
  if (!first.ok) return first;
  const plan = nextCurveball(first.state);
  if (!plan) return first;
  const outcome = applyCurveball(first.state, plan.id);
  if (!outcome.ok) return first;
  const next = outcome.state;
  next.events = trimEvents([...first.state.events, ...outcome.events]);
  return { ok: true, state: next, events: [...first.events, ...outcome.events] };
}

/**
 * 试算动作是否可执行（UI 用来禁用卡片/按钮）。
 * 与 applyAction 共用同一套 handler，避免两处校验逻辑漂移。
 */
export function canApply(state: GameState, action: Action): RejectionCode | null {
  const handler = ACTION_HANDLERS[action.kind];
  if (!handler) return 'invalid_option';
  try {
    const outcome = handler(state, action);
    return outcome.ok ? null : outcome.code;
  } catch {
    return 'invalid_option';
  }
}

export { applyUserTurn, nextUserTurn, applyCurveball, nextCurveball };
