import { ACTION_HANDLERS } from './actions';
import { hasFatalOutcome } from './actions/submit';
import { EVENT_LIMIT } from './constants';
import { evaluate } from './evaluate';
import { slotFromInitial } from './slots';
import type {
  Action,
  ActionResult,
  CreateGameOptions,
  GameEvent,
  GameState,
  LevelDefinition,
  RejectionCode,
} from './types';

function trimEvents(events: GameEvent[]): GameEvent[] {
  return events.length > EVENT_LIMIT ? events.slice(events.length - EVENT_LIMIT) : events;
}

/** 从关卡定义创建一局游戏。seed 覆盖 level.seed 并写进 state.rng。 */
export function createGame(level: LevelDefinition, options?: CreateGameOptions): GameState {
  const seed = (options?.seed ?? level.seed) >>> 0;
  const slots = level.initialSlots.map((slot) => slotFromInitial(slot, 0));
  const resources = level.resources;

  return {
    schemaVersion: 1,
    runId: options?.runId ?? `${level.id}-${seed}`,
    levelId: level.id,
    levelVersion: level.version,
    level,
    status: 'playing',
    endCause: null,
    step: 0,
    rng: seed,
    resources: {
      attention: resources.attention,
      attentionMax: resources.attention,
      tokensSpent: 0,
      tokenBudget: resources.tokenBudget,
      confidence: resources.confidenceStart,
      trust: resources.trustStart,
      risk: resources.riskStart,
    },
    context: {
      capacity: level.capacity,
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
    },
    toolLog: [],
    output: { statements: [] },
    violations: [],
    events: [{ id: 'evt-0-0', step: 0, type: 'game_started', levelId: level.id }],
    result: null,
  };
}

/**
 * 应用一个动作。纯函数：不修改入参 state，永远返回新的状态对象。
 * 动作被拒绝时同样返回新对象（只追加 action_rejected 事件），不扣资源、不推进步数。
 */
export function applyAction(state: GameState, action: Action): ActionResult {
  const handler = ACTION_HANDLERS[action.kind];
  if (!handler) throw new Error(`unknown action kind: ${String(action.kind)}`);

  const outcome = handler(state, action);

  if (!outcome.ok) {
    const nextState: GameState = {
      ...state,
      events: trimEvents([...state.events, ...outcome.events]),
    };
    return { ok: false, state: nextState, events: outcome.events, rejection: outcome.code };
  }

  const next = outcome.state;
  const actionEvents = [...outcome.events];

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
