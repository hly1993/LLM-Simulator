import { useCallback, useRef, useState } from 'react';
import { applyAction, createGame } from '../../engine/engine';
import { deriveView, type GameView } from '../../engine/view';
import type { Action, ActionResult, GameState, LevelDefinition, RejectionCode } from '../../engine/types';

export interface UseGame {
  state: GameState;
  view: GameView;
  rejection: { code: RejectionCode; at: number } | null;
  act(action: Action): ActionResult;
  reset(): void;
}

/**
 * 一局游戏的 UI 侧状态容器：applyAction 是唯一入口。
 * 用 ref 持有最新状态，保证同一 tick 内连续 act 不会读到旧状态。
 */
export function useGame(level: LevelDefinition, initialState?: GameState): UseGame {
  const [state, setState] = useState<GameState>(() => initialState ?? createGame(level));
  const [rejection, setRejection] = useState<UseGame['rejection']>(null);
  const stateRef = useRef(state);
  const toastSeq = useRef(0);

  const act = useCallback((action: Action): ActionResult => {
    const result = applyAction(stateRef.current, action);
    stateRef.current = result.state;
    setState(result.state);
    if (result.ok) {
      setRejection(null);
    } else {
      toastSeq.current += 1;
      setRejection({ code: result.rejection ?? 'invalid_option', at: toastSeq.current });
    }
    return result;
  }, []);

  const reset = useCallback(() => {
    const fresh = createGame(level);
    stateRef.current = fresh;
    setState(fresh);
    setRejection(null);
  }, [level]);

  return { state, view: deriveView(state), rejection, act, reset };
}
