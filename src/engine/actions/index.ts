import type { Action, ActionKind, GameState } from '../types';
import { handleFocus } from './focus';
import { handleMemory } from './memory';
import { handleSpeak } from './speak';
import { handleSubmit } from './submit';
import { handleThink } from './think';
import { handleTool } from './tool';
import type { ActionOutcome } from './shared';

export type ActionHandler = (state: GameState, action: Action) => ActionOutcome;

function asFocus(state: GameState, action: Action): ActionOutcome {
  if (action.kind !== 'focus') throw new Error('action kind mismatch: focus');
  return handleFocus(state, action);
}

function asThink(state: GameState, action: Action): ActionOutcome {
  if (action.kind !== 'think') throw new Error('action kind mismatch: think');
  return handleThink(state, action);
}

function asSpeak(state: GameState, action: Action): ActionOutcome {
  if (action.kind !== 'speak') throw new Error('action kind mismatch: speak');
  return handleSpeak(state, action);
}

function asTool(state: GameState, action: Action): ActionOutcome {
  if (action.kind !== 'tool') throw new Error('action kind mismatch: tool');
  return handleTool(state, action);
}

function asMemory(state: GameState, action: Action): ActionOutcome {
  if (action.kind !== 'memory') throw new Error('action kind mismatch: memory');
  return handleMemory(state, action);
}

function asSubmit(state: GameState, action: Action): ActionOutcome {
  if (action.kind !== 'submit') throw new Error('action kind mismatch: submit');
  return handleSubmit(state);
}

export const ACTION_HANDLERS: Record<ActionKind, ActionHandler> = {
  focus: asFocus,
  think: asThink,
  speak: asSpeak,
  tool: asTool,
  memory: asMemory,
  submit: asSubmit,
};
