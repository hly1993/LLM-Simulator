import { render } from '@testing-library/react';
import type { ComponentProps } from 'react';
import type { GameState, LevelResult } from '../../src/engine/types';
import { localSuggestions, type LlmClient } from '../../src/llm/client';
import { level1 } from '../../src/levels/level1-qa';
import { GameScreen } from '../../src/ui/screens/GameScreen';

export function fakeClient(overrides: Partial<LlmClient> = {}): LlmClient {
  return {
    health: async () => ({ enabled: false, mode: 'fallback' }),
    simulateUser: async (request) => ({
      text: request.plan.fallbackText,
      source: 'script',
      code: 'no_key',
    }),
    suggestReply: async (request) => ({
      suggestions: localSuggestions(request),
      source: 'script',
    }),
    ...overrides,
  };
}

type GameProps = ComponentProps<typeof GameScreen>;

export interface RenderGameResult {
  props: GameProps;
  onResult: ReturnType<typeof vi.fn>;
  onExit: ReturnType<typeof vi.fn>;
  renderResult: ReturnType<typeof render>;
}

export function renderGame(overrides: Partial<GameProps> = {}): RenderGameResult {
  const onResult = vi.fn((_result: LevelResult, _state: GameState) => undefined);
  const onExit = vi.fn();
  const props: GameProps = {
    level: level1,
    detailMode: false,
    onToggleDetail: vi.fn(),
    reduceMotion: false,
    llmAssist: false,
    client: null,
    forcedConcept: false,
    habitReminder: null,
    previousHabit: null,
    committedHabitId: null,
    onConceptSeen: vi.fn(),
    onCommitHabit: vi.fn(),
    onExit,
    onResult,
    ...overrides,
  };
  const renderResult = render(<GameScreen {...props} />);
  return { props, onResult, onExit, renderResult };
}
