import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { buildDebrief } from '../../src/engine/debrief';
import type { GameState } from '../../src/engine/types';
import { ResultOverlay } from '../../src/ui/components/ResultOverlay';
import {
  fixtureLevel,
  makeEndedState,
  makeFailedSettlementView,
  makePracticeSettlementView,
  makeSettlementView,
} from './fixtures';
import type {
  ResultSettlementView,
  WorkbenchActions,
} from '../../src/ui/workbench/types';
import { makePlayingVm } from './fixtures';
import type { WorkbenchViewModel } from '../../src/ui/workbench/types';
import { renderWorkbench } from './workbenchHelpers';

interface OverlayFixture {
  onExit: ReturnType<typeof vi.fn>;
  onRetry: ReturnType<typeof vi.fn>;
  onNext: ReturnType<typeof vi.fn>;
  onCommitHabit: ReturnType<typeof vi.fn>;
  state: GameState;
}

function renderOverlay(options: {
  state?: GameState;
  settlement?: ResultSettlementView | null;
  capabilityLabel?: string | null;
} = {}): OverlayFixture {
  const state = options.state ?? makeEndedState();
  const result = state.result!;
  const debrief = buildDebrief(state, result);
  const onExit = vi.fn();
  const onRetry = vi.fn();
  const onNext = vi.fn();
  const onCommitHabit = vi.fn();
  render(
    <ResultOverlay
      result={result}
      debrief={debrief}
      notes={fixtureLevel().debriefNotes}
      nextLevelId="level-4"
      nextLevelLabel="上线前半小时"
      hasViolations={false}
      previousHabit={null}
      committedHabitId={null}
      onCommitHabit={onCommitHabit}
      onRetry={onRetry}
      onNext={onNext}
      onExit={onExit}
      settlement={options.settlement}
      capabilityLabel={options.capabilityLabel}
    />,
  );
  return { onExit, onRetry, onNext, onCommitHabit, state };
}

function openResultTab(): void {
  fireEvent.click(screen.getByRole('tab', { name: '本局结果' }));
}

describe('ResultOverlay：结算区块呈现（§6.3）', () => {
  it('未传 settlement 时保持旧渲染（无 result-settlement）', () => {
    renderOverlay();
    expect(screen.queryByTestId('result-settlement')).toBeNull();
    expect(screen.getByTestId('result-total').textContent).toContain('总分');
  });

  it('主线首次合格已结算：状态文案、满意度与 4 个分项、口径、Token 行与成长', () => {
    renderOverlay({
      settlement: makeSettlementView(),
      capabilityLabel: '能力测试：工具调用 / 迭代验证',
    });
    const block = screen.getByTestId('result-settlement');
    expect(within(block).getByTestId('result-settlement-status').textContent).toBe(
      '已结算 · 用户已充值',
    );
    expect(screen.getByTestId('result-satisfaction').textContent).toContain('用户满意度 89 / 100');
    const breakdown = screen.getByTestId('satisfaction-breakdown');
    expect(breakdown).toBeInTheDocument();
    for (const id of ['sat-success', 'sat-steps', 'sat-latency', 'sat-quality']) {
      expect(screen.getByTestId(id).textContent?.trim().length).toBeGreaterThan(0);
    }
    expect(screen.getByTestId('sat-success').textContent).toContain('40.0');
    expect(screen.getByTestId('sat-steps').textContent).toContain('25.0');
    expect(screen.getByTestId('sat-latency').textContent).toContain('9.5');
    expect(screen.getByTestId('sat-quality').textContent).toContain('14.0');
    const breakdownText = breakdown.textContent ?? '';
    expect(breakdownText).toContain('4 / 8');
    expect(breakdownText).toContain('标准 4 步');
    expect(breakdownText).toContain('1.10');
    expect(breakdownText).toContain('62');
    expect(breakdownText).toContain('12');
    expect(breakdownText).toContain('幻觉 0');
    expect(breakdownText).toContain('未核验 2');
    expect(breakdownText).toContain('致命 无');
    expect(
      breakdown.querySelector('.satisfaction-breakdown__inputs')?.getAttribute('title'),
    ).toContain('去重');

    expect(screen.getByTestId('result-tokens-spent').textContent).toContain('180');
    expect(screen.getByTestId('result-suggested-budget').textContent).toContain('260');
    expect(screen.getByTestId('result-leftover').textContent).toContain('320');
    expect(screen.getByTestId('result-recharge').textContent).toContain('464');
    expect(screen.getByTestId('result-next-wallet').textContent).toContain('784');
    expect(screen.getByTestId('result-wallet-formula').textContent).toContain(
      '节余 + 充值 − 归还预支 = 下一关起始余额',
    );

    const growth = screen.getByTestId('result-growth');
    expect(growth.textContent).toContain('10 → 11');
    expect(growth.textContent).toContain('读取文件');
    expect(growth.textContent).toContain('上线前半小时');
    expect(screen.getByTestId('result-capability').textContent).toContain(
      '能力测试：工具调用 / 迭代验证',
    );
  });

  it('主线失败：固定文案「未合格 · 本关不结算」，充值/结余/下一关起始为 —，无成长区块', () => {
    const state = makeEndedState({
      result: {
        passed: false,
        fatal: false,
        fatalReason: 'objective_failed',
        stars: 0,
        total: 38,
      },
    });
    renderOverlay({ state, settlement: makeFailedSettlementView() });
    openResultTab();
    expect(screen.getByTestId('result-settlement-status').textContent).toBe(
      '未合格 · 本关不结算',
    );
    expect(screen.getByTestId('result-satisfaction').textContent).toContain('48');
    expect(screen.getByTestId('result-leftover').textContent).toBe('—');
    expect(screen.getByTestId('result-recharge').textContent).toBe('—');
    expect(screen.getByTestId('result-next-wallet').textContent).toBe('—');
    expect(screen.queryByTestId('result-growth')).toBeNull();
    expect(screen.queryByTestId('result-capability')).toBeNull();
  });

  it('练习模式：固定文案「练习模式 · 不结算 Token」，不伪装已充值', () => {
    const state = makeEndedState({
      result: { passed: false, fatal: false, fatalReason: null, stars: 0, total: 50 },
    });
    renderOverlay({ state, settlement: makePracticeSettlementView() });
    openResultTab();
    expect(screen.getByTestId('result-settlement-status').textContent).toBe(
      '练习模式 · 不结算 Token',
    );
    expect(screen.getByTestId('result-satisfaction').textContent).toContain('52');
    expect(screen.getByTestId('result-leftover').textContent).toBe('—');
    expect(screen.getByTestId('result-recharge').textContent).toBe('—');
    expect(screen.getByTestId('result-next-wallet').textContent).toBe('—');
    expect(screen.queryByTestId('result-growth')).toBeNull();
  });
});

describe('Workbench：结果弹层与回调透传（§6.2）', () => {
  it('settlement + view.result 时渲染 ResultOverlay，并透传 retry/next/exit/commitHabit', () => {
    const ended = makeEndedState();
    const vm: WorkbenchViewModel = makePlayingVm({
      state: ended,
      game: { settlement: makeSettlementView() },
    });
    const overrides: Partial<WorkbenchActions> = {
      onResultRetry: vi.fn(),
      onResultNext: vi.fn(),
      onResultExit: vi.fn(),
      onCommitHabit: vi.fn(),
    };
    const { actions } = renderWorkbench(vm, overrides);
    const dialog = screen.getByTestId('mission-debrief');
    expect(dialog).toHaveAttribute('open');
    expect(within(dialog).getByTestId('result-settlement-status').textContent).toBe(
      '已结算 · 用户已充值',
    );
    fireEvent.click(within(dialog).getByRole('button', { name: '重试' }));
    expect(actions.onResultRetry).toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole('button', { name: /下一关/ }));
    expect(actions.onResultNext).toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole('button', { name: '回大厅' }));
    expect(actions.onResultExit).toHaveBeenCalled();

    fireEvent.click(within(dialog).getByRole('tab', { name: '复盘' }));
    fireEvent.click(within(dialog).getByRole('button', { name: '就这么改' }));
    expect(actions.onCommitHabit).toHaveBeenCalled();
  });

  it('致命失败：透传应急修正/放弃修正回调，放弃后隐藏救援入口', () => {
    const fatal = makeEndedState({
      result: {
        passed: false,
        fatal: true,
        fatalReason: 'unsafe_deploy',
        stars: 0,
        total: 20,
      },
    });
    const vm = makePlayingVm({
      state: fatal,
      game: { settlement: makeFailedSettlementView(), rescueAvailable: true },
    });
    const overrides: Partial<WorkbenchActions> = {
      onResultRescue: vi.fn(),
      onResultDeclineRescue: vi.fn(),
    };
    const { actions } = renderWorkbench(vm, overrides);
    fireEvent.click(screen.getByTestId('rescue-button'));
    expect(actions.onResultRescue).toHaveBeenCalled();
    fireEvent.click(screen.getByTestId('rescue-decline'));
    expect(actions.onResultDeclineRescue).toHaveBeenCalled();
    expect(screen.queryByTestId('rescue-offer')).toBeNull();
  });
});
