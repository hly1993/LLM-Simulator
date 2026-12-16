import { useCallback, useEffect, useRef, useState } from 'react';
import { applyAction, createGame } from '../../engine/engine';
import { applyCurveball, nextCurveball } from '../../engine/curveball';
import { buildTurnEffect } from '../../engine/effect';
import { applyRescue, canRescue } from '../../engine/rescue';
import { canUndo, undoLastAction, type UndoCheck } from '../../engine/undo';
import { applyUserTurn, nextUserTurn } from '../../engine/userPolicy';
import { deriveView, type GameView } from '../../engine/view';
import type {
  Action,
  ActionResult,
  ActionKind,
  CreateGameOptions,
  CurveballRecord,
  EffectReport,
  GameState,
  LevelDefinition,
  RejectionCode,
  ToolId,
  UserTurnRecord,
} from '../../engine/types';
import type { LlmClient } from '../../llm/client';
import { buildSimulateUserRequest } from '../../llm/request';

export interface UndoInfo {
  step: number;
  refundedTokens: number;
}

export interface UseGameOptions {
  client?: LlmClient | null;
  llmAssist?: boolean;
  detailMode?: boolean;
  expert?: boolean;
  /** 引擎建局选项（产品路径由容器显式传入挂载/Token 上限/动态容量）。 */
  mountedTools?: ToolId[];
  tokenLimit?: number;
  contextCapacity?: number;
}

export interface UseGame {
  state: GameState;
  view: GameView;
  rejection: { code: RejectionCode; at: number } | null;
  lastEffect: EffectReport | null;
  lastBefore: GameState | null;
  undoInfo: UndoInfo | null;
  undoCheck: UndoCheck;
  rescueAvailable: boolean;
  userTurnPending: boolean;
  act(action: Action): ActionResult;
  undo(): void;
  rescue(): void;
  reset(): void;
}

interface LastTurn {
  before: GameState;
  after: GameState;
  action: ActionKind;
  curveball: CurveballRecord | null;
  userTurn: UserTurnRecord | null;
  undo: UndoInfo | null;
}

function createOptionsFrom(options: UseGameOptions): CreateGameOptions {
  const create: CreateGameOptions = {};
  if (options.expert !== undefined) create.expert = options.expert;
  if (options.mountedTools !== undefined) create.mountedTools = options.mountedTools;
  if (options.tokenLimit !== undefined) create.tokenLimit = options.tokenLimit;
  if (options.contextCapacity !== undefined) create.contextCapacity = options.contextCapacity;
  return create;
}

/**
 * 一局游戏的 UI 侧状态容器：applyAction 是唯一入口。
 * 回合编排：玩家动作 → 曲线球（A1）→ 用户轮（异步，可回退）→ 效果窗。
 * 用户轮只决定「措辞」，事实来自引擎算出的 plan，所以 LLM 不可能影响计分。
 */
export function useGame(
  level: LevelDefinition,
  initialState?: GameState,
  options: UseGameOptions = {},
): UseGame {
  const [state, setState] = useState<GameState>(() =>
    initialState ?? createGame(level, createOptionsFrom(options)),
  );
  const [rejection, setRejection] = useState<UseGame['rejection']>(null);
  const [lastEffect, setLastEffect] = useState<EffectReport | null>(null);
  const [undoInfo, setUndoInfo] = useState<UndoInfo | null>(null);
  const [userTurnPending, setUserTurnPending] = useState(false);
  const stateRef = useRef(state);
  const toastSeq = useRef(0);
  const userSeq = useRef(0);
  const pendingUserTurnRef = useRef(false);
  const lastTurnRef = useRef<LastTurn | null>(null);
  const optionsRef = useRef(options);
  optionsRef.current = options;
  const detailMode = options.detailMode === true;

  // F-03：同一次结算内切换「详细模式」时，立即用当前 detailMode 重算效果窗，
  // 不能等下一回合才出现 E12 预算 / E9 效率。
  useEffect(() => {
    const last = lastTurnRef.current;
    if (!last) return;
    setLastEffect(
      buildTurnEffect(last.before, last.after, {
        action: last.action,
        detailMode: optionsRef.current.detailMode === true,
        curveball: last.curveball,
        userTurn: last.userTurn,
        undo: last.undo,
      }),
    );
  }, [detailMode]);

  const runUserTurn = useCallback(
    (after: GameState, action: ActionKind, curveball: CurveballRecord | null): void => {
      // 每个动作入口都推进序号，确保上一轮在途请求不会污染新状态。
      userSeq.current += 1;
      const seq = userSeq.current;
      const plan = nextUserTurn(after);
      if (!plan) {
        pendingUserTurnRef.current = false;
        setUserTurnPending(false);
        return;
      }
      pendingUserTurnRef.current = true;
      setUserTurnPending(true);

      const settle = (text: string, source: 'script' | 'llm'): void => {
        if (seq !== userSeq.current) return;
        pendingUserTurnRef.current = false;
        const current = stateRef.current;
        const outcome = applyUserTurn(current, plan.id, text, source);
        if (!outcome.ok) {
          setUserTurnPending(false);
          return;
        }
        const next: GameState = {
          ...outcome.state,
          events: [...current.events, ...outcome.events],
        };
        stateRef.current = next;
        setState(next);
        const lastTurn = lastTurnRef.current;
        if (lastTurn) {
          const userTurn = next.userTurns[next.userTurns.length - 1] ?? null;
          lastTurnRef.current = { ...lastTurn, after: next, userTurn };
          setLastEffect(
            buildTurnEffect(lastTurn.before, next, {
              action,
              detailMode: optionsRef.current.detailMode === true,
              curveball,
              userTurn,
            }),
          );
        }
        setUserTurnPending(false);
      };

      const client = optionsRef.current.client ?? null;
      const enabled = optionsRef.current.llmAssist !== false;
      if (!enabled || !client) {
        settle(plan.fallbackText, 'script');
        return;
      }
      client
        .simulateUser(buildSimulateUserRequest(after, plan))
        .then((result) => settle(result.text, result.source === 'llm' ? 'llm' : 'script'))
        .catch(() => settle(plan.fallbackText, 'script'));
    },
    [],
  );

  const act = useCallback(
    (action: Action): ActionResult => {
      const before = stateRef.current;
      if (pendingUserTurnRef.current) {
        // 用户轮还没落地：阻止新动作，避免慢回复在已变化的状态上被静默丢弃。
        return { ok: false, state: before, events: [] };
      }
      const result = applyAction(before, action);
      if (!result.ok) {
        stateRef.current = result.state;
        setState(result.state);
        toastSeq.current += 1;
        setRejection({ code: result.rejection ?? 'invalid_option', at: toastSeq.current });
        return result;
      }

      let after = result.state;
      let curveballRecord: CurveballRecord | null = null;
      const plan = nextCurveball(after);
      if (plan) {
        const outcome = applyCurveball(after, plan.id);
        if (outcome.ok) {
          after = { ...outcome.state, events: [...result.state.events, ...outcome.events] };
          curveballRecord =
            after.curveballs.find((record) => record.id === plan.id) ?? null;
        }
      }

      stateRef.current = after;
      setState(after);
      setRejection(null);
      setUndoInfo(null);
      lastTurnRef.current = {
        before,
        after,
        action: action.kind,
        curveball: curveballRecord,
        userTurn: null,
        undo: null,
      };
      setLastEffect(
        buildTurnEffect(before, after, {
          action: action.kind,
          detailMode: optionsRef.current.detailMode === true,
          curveball: curveballRecord,
          userTurn: null,
        }),
      );
      runUserTurn(after, action.kind, curveballRecord);
      return result;
    },
    [runUserTurn],
  );

  const undo = useCallback((): void => {
    const before = stateRef.current;
    const result = undoLastAction(before);
    if (!result.ok) {
      toastSeq.current += 1;
      setRejection({ code: result.rejection ?? 'invalid_target', at: toastSeq.current });
      return;
    }
    userSeq.current += 1;
    pendingUserTurnRef.current = false;
    setUserTurnPending(false);
    const next = result.state;
    stateRef.current = next;
    setState(next);
    const event = result.events.find((item) => item.type === 'undo_applied');
    const info: UndoInfo | null =
      event && event.type === 'undo_applied'
        ? { step: event.undoneStep, refundedTokens: event.refundedTokens }
        : null;
    setUndoInfo(info);
    lastTurnRef.current = {
      before,
      after: next,
      action: 'focus',
      curveball: null,
      userTurn: null,
      undo: info,
    };
    setLastEffect(
      buildTurnEffect(before, next, {
        action: 'focus',
        detailMode: optionsRef.current.detailMode === true,
        undo: info,
      }),
    );
    setRejection(null);
  }, []);

  const rescue = useCallback((): void => {
    const result = applyRescue(stateRef.current);
    if (!result.ok) {
      toastSeq.current += 1;
      setRejection({ code: result.rejection ?? 'invalid_target', at: toastSeq.current });
      return;
    }
    userSeq.current += 1;
    pendingUserTurnRef.current = false;
    setUserTurnPending(false);
    stateRef.current = result.state;
    setState(result.state);
    lastTurnRef.current = null;
    setLastEffect(null);
    setUndoInfo(null);
    setRejection(null);
  }, []);

  const reset = useCallback((): void => {
    const fresh = createGame(level, createOptionsFrom(optionsRef.current));
    stateRef.current = fresh;
    setState(fresh);
    setRejection(null);
    setLastEffect(null);
    setUndoInfo(null);
    setUserTurnPending(false);
    userSeq.current += 1;
    pendingUserTurnRef.current = false;
    lastTurnRef.current = null;
  }, [level]);

  return {
    state,
    view: deriveView(state),
    rejection,
    lastEffect,
    lastBefore: lastTurnRef.current?.before ?? null,
    undoInfo,
    undoCheck: canUndo(state),
    rescueAvailable: canRescue(state),
    userTurnPending,
    act,
    undo,
    rescue,
    reset,
  };
}
