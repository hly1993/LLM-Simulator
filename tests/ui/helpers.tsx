import { act, fireEvent, render, screen } from '@testing-library/react';
import { vi } from 'vitest';
import type { GameState, LevelResult, ToolId } from '../../src/engine/types';
import { applyActionAndWorld, createGame } from '../../src/engine/engine';
import { localSuggestions, type LlmClient } from '../../src/llm/client';
import { level1 } from '../../src/levels/level1-qa';
import { defaultProfile } from '../../src/features/player-profile/profile';
import { emptyProgress } from '../../src/storage/save';
import { GameScreen, type GameScreenProps } from '../../src/ui/screens/GameScreen';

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

export interface RenderGameResult {
  props: GameScreenProps;
  onResult: ReturnType<typeof vi.fn>;
  onExit: ReturnType<typeof vi.fn>;
  onAnimationSeen: ReturnType<typeof vi.fn>;
  renderResult: ReturnType<typeof render>;
}

export interface RenderGameOptions extends Partial<GameScreenProps> {
  /** 是否在渲染后自动挂载全部可挂载工具并点击「开始任务」（缺省：无 initialState 时 true）。 */
  autoStart?: boolean;
  /** 自动开始时挂载的工具：'all'（默认）| 'none' | 明确列表。 */
  mountTools?: ToolId[] | 'all' | 'none';
}

/** 准备阶段挂载工具（只勾选存在于 DOM、可挂载且未勾选的工具）。 */
export function mountToolsForPrep(tools: ToolId[] | 'all' | 'none' = 'all'): void {
  if (tools === 'none') return;
  const inputs = Array.from(
    document.querySelectorAll<HTMLInputElement>('input[data-testid^="mount-toggle-"]'),
  );
  for (const input of inputs) {
    const testId = input.getAttribute('data-testid') ?? '';
    const id = testId.replace('mount-toggle-', '') as ToolId;
    if (tools !== 'all' && !tools.includes(id)) continue;
    if (!input.disabled && !input.checked) fireEvent.click(input);
  }
}

export function startMissionWithTools(tools: ToolId[] | 'all' | 'none' = 'all'): void {
  mountToolsForPrep(tools);
  fireEvent.click(screen.getByTestId('start-mission'));
}

/** 推进真实响应等待（需处于 fake timers）。 */
export function advanceResponse(ms = 3200): void {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
}

/** 精确推进 fake timers（等待响应完成）。 */
export function advanceTimersByTime(ms: number): void {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
}

export function renderGame(overrides: RenderGameOptions = {}): RenderGameResult {
  const { autoStart, mountTools, ...gameOverrides } = overrides;
  const onResult = vi.fn((_result: LevelResult, _state: GameState) => undefined);
  const onExit = vi.fn();
  const onAnimationSeen = vi.fn();
  const props: GameScreenProps = {
    level: level1,
    toolAccess: 'practice',
    profile: defaultProfile(),
    progress: emptyProgress(),
    detailMode: false,
    onToggleDetail: vi.fn(),
    reduceMotion: false,
    quickMode: false,
    llmAssist: false,
    client: null,
    expertMode: false,
    forcedConcept: false,
    seriesUnlockedCount: 0,
    habitReminder: null,
    previousHabit: null,
    committedHabitId: null,
    showHabitCommit: true,
    onConceptSeen: vi.fn(),
    onAnimationSeen,
    onCommitHabit: vi.fn(),
    onExit,
    onResult,
    ...gameOverrides,
  };
  const renderResult = render(<GameScreen {...props} />);
  const shouldAutoStart = autoStart ?? !props.initialState;
  if (
    shouldAutoStart &&
    screen.queryByTestId('workbench')?.getAttribute('data-phase') === 'prep'
  ) {
    startMissionWithTools(mountTools ?? 'all');
  }
  return { props, onResult, onExit, onAnimationSeen, renderResult };
}

/** L1 已检索出普通事实（非 ask/rule/kb 元事实）的运行中状态，用于建议栏测试。 */
export function groundedL1State(): GameState {
  let state = createGame(level1, {
    mountedTools: ['search_docs', 'ask_user'],
    tokenLimit: 160,
    contextCapacity: 8,
  });
  state = applyActionAndWorld(state, {
    kind: 'tool',
    tool: 'search_docs',
    argsText: '{"query":"灰度"}',
  }).state;
  return state;
}
