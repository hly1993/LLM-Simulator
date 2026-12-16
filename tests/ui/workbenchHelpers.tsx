import { render } from '@testing-library/react';
import { vi, type Mock } from 'vitest';
import { Workbench } from '../../src/ui/workbench/Workbench';
import {
  makePlayingVm,
  makeWorkbenchActions,
} from '../../src/ui/workbench/fixtures';
import type { WorkbenchActions, WorkbenchViewModel } from '../../src/ui/workbench/types';

type Mocked<F> = F extends (...args: infer A) => infer R ? Mock<(...args: A) => R> : never;

export type MockActions = {
  [K in keyof WorkbenchActions]: Mocked<WorkbenchActions[K]>;
};

/** 把 WorkbenchActions 的每个回调包成 vi.fn（保留 makeWorkbenchActions 的默认实现）。 */
export function mockActions(overrides: Partial<WorkbenchActions> = {}): MockActions {
  const base = makeWorkbenchActions();
  return {
    onStartMission: vi.fn(overrides.onStartMission ?? base.onStartMission),
    onToggleMount: vi.fn(overrides.onToggleMount ?? base.onToggleMount),
    onExitGame: vi.fn(overrides.onExitGame ?? base.onExitGame),
    onAction: vi.fn(overrides.onAction ?? base.onAction),
    onUndo: vi.fn(overrides.onUndo ?? base.onUndo),
    onToggleDetail: vi.fn(overrides.onToggleDetail ?? base.onToggleDetail),
    onConceptSeen: vi.fn(overrides.onConceptSeen ?? base.onConceptSeen),
    onAnimationSeen: vi.fn(overrides.onAnimationSeen ?? base.onAnimationSeen),
    onCommitHabit: vi.fn(overrides.onCommitHabit ?? base.onCommitHabit),
    onResultRescue: vi.fn(overrides.onResultRescue ?? base.onResultRescue),
    onResultDeclineRescue: vi.fn(
      overrides.onResultDeclineRescue ?? base.onResultDeclineRescue,
    ),
    onResultRetry: vi.fn(overrides.onResultRetry ?? base.onResultRetry),
    onResultExit: vi.fn(overrides.onResultExit ?? base.onResultExit),
    onResultNext: vi.fn(overrides.onResultNext ?? base.onResultNext),
  } as MockActions;
}

export interface RenderWorkbenchResult {
  vm: WorkbenchViewModel;
  actions: MockActions;
  renderResult: ReturnType<typeof render>;
  rerenderWith: (nextVm: WorkbenchViewModel) => void;
}

/** 渲染工作台呈现层（默认 playing fixture）。 */
export function renderWorkbench(
  vm: WorkbenchViewModel = makePlayingVm(),
  actionOverrides: Partial<WorkbenchActions> = {},
): RenderWorkbenchResult {
  const actions = mockActions(actionOverrides);
  const renderResult = render(<Workbench vm={vm} actions={actions} />);
  return {
    vm,
    actions,
    renderResult,
    rerenderWith(nextVm: WorkbenchViewModel) {
      renderResult.rerender(<Workbench vm={nextVm} actions={actions} />);
    },
  };
}

export function actionTab(kind: string): HTMLElement {
  const tab = document.getElementById(`action-tab-${kind}`);
  if (!tab) throw new Error(`action tab not found: ${kind}`);
  return tab;
}

export function lastActionCall(actions: MockActions): unknown {
  const calls = actions.onAction.mock.calls;
  if (calls.length === 0) throw new Error('onAction was not called');
  return calls[calls.length - 1]?.[0];
}
