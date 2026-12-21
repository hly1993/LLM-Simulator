import { fireEvent, render, screen } from '@testing-library/react';
import { applyAction, createGame } from '../../src/engine/engine';
import { buildDebrief } from '../../src/engine/debrief';
import { level1 } from '../../src/levels/level1-qa';
import { level5 } from '../../src/levels/level5-delivery';
import { ResultOverlay } from '../../src/ui/components/ResultOverlay';
import { makeSettlementView } from '../../src/ui/workbench/fixtures';

function passed() {
  let state = createGame(level1);
  state = applyAction(state, { kind: 'focus', slotId: 'mem-1' }).state;
  state = applyAction(state, {
    kind: 'tool',
    tool: 'search_docs',
    argsText: '{"query":"灰度"}',
  }).state;
  state = applyAction(state, {
    kind: 'tool',
    tool: 'search_docs',
    argsText: '{"query":"负责人"}',
  }).state;
  state = applyAction(state, { kind: 'speak', text: '灰度比例是 5%。发布负责人是林岚。' }).state;
  return applyAction(state, { kind: 'submit' }).state;
}

function renderOverlay(onExit = vi.fn()) {
  const state = passed();
  const result = state.result!;
  const debrief = buildDebrief(state, result);
  render(
    <ResultOverlay
      result={result}
      debrief={debrief}
      notes={level1.debriefNotes}
      nextLevelId="level-2"
      nextLevelLabel="把纪要变成发布说明"
      hasViolations={false}
      previousHabit={null}
      committedHabitId={null}
      onCommitHabit={vi.fn()}
      onRetry={vi.fn()}
      onNext={vi.fn()}
      onExit={onExit}
    />,
  );
  return { result, debrief, onExit };
}

describe('ResultOverlay（结算弹层）', () => {
  it('通过局默认「本局结果」：总分、星级、目标逐条、下一关', () => {
    const { result } = renderOverlay();
    const dialog = screen.getByRole('dialog', { name: /交付/ });
    expect(dialog.tagName).toBe('DIALOG');
    expect(dialog).toHaveAttribute('open');
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(screen.getByTestId('result-total')).toHaveTextContent(`总分 ${result.total}`);
    expect(screen.getByTestId('result-stars').textContent).toContain('★');
    expect(screen.getByTestId('result-objective-L1-O1')).toHaveAttribute('data-passed', 'true');
    expect(screen.getByRole('button', { name: /下一关/ })).toBeInTheDocument();
  });

  it('切到复盘：指标卡 / 建议 / 徽章墙 / 结语', () => {
    renderOverlay();
    fireEvent.click(screen.getByRole('tab', { name: '复盘' }));
    expect(screen.getByTestId('metric-grounding')).toBeInTheDocument();
    expect(screen.getByTestId('metric-tokenEfficiency')).toBeInTheDocument();
    expect(screen.getByTestId('debrief')).toHaveTextContent('徽章墙');
    expect(screen.getByTestId('debrief')).toHaveTextContent(level1.debriefNotes.pass);
  });

  it('Esc 关闭（回大厅），焦点在弹层内', () => {
    const onExit = vi.fn();
    renderOverlay(onExit);
    const dialog = screen.getByRole('dialog', { name: /交付/ });
    expect(dialog.contains(document.activeElement)).toBe(true);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onExit).toHaveBeenCalled();
  });

  it('通过局初始焦点在「下一关」，而不是误触重试', () => {
    renderOverlay();
    const active = document.activeElement as HTMLElement | null;
    expect(active?.textContent ?? '').toContain('下一关');
  });
});


describe('结算页签键盘导航', () => {
  it('方向键切到复盘并关联面板', () => {
    renderOverlay();
    fireEvent.keyDown(screen.getByRole('tab', { name: '本局结果' }), { key: 'ArrowRight' });
    expect(screen.getByRole('tab', { name: '复盘' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tabpanel')).toHaveAttribute('aria-labelledby', 'result-tab-debrief');
  });
});


describe('结算区块（工作台新 props，旧 props 兼容）', () => {
  it('传入 settlement 时展示已结算状态、满意度与 Token 行；未传时不渲染', () => {
    const state = passed();
    const result = state.result!;
    const debrief = buildDebrief(state, result);
    const base = {
      result,
      debrief,
      notes: level1.debriefNotes,
      nextLevelId: 'level-2' as const,
      nextLevelLabel: '把纪要变成发布说明',
      hasViolations: false,
      previousHabit: null,
      committedHabitId: null,
      onCommitHabit: vi.fn(),
      onRetry: vi.fn(),
      onNext: vi.fn(),
      onExit: vi.fn(),
    };
    const first = render(<ResultOverlay {...base} />);
    expect(screen.queryByTestId('result-settlement')).toBeNull();
    first.unmount();

    render(
      <ResultOverlay
        {...base}
        settlement={makeSettlementView()}
        capabilityLabel="能力测试：幻觉抑制 / 接地"
      />,
    );
    expect(screen.getByTestId('result-settlement-status').textContent).toBe(
      '已结算 · 用户已充值',
    );
    expect(screen.getByTestId('result-recharge').textContent).toContain('464');
    expect(screen.getByTestId('result-capability').textContent).toContain(
      '能力测试：幻觉抑制 / 接地',
    );
    expect(screen.getByTestId('satisfaction-breakdown')).toBeInTheDocument();
  });
});

describe('应急修正入口', () => {
  it('致命失败时说明代价并允许恢复', () => {
    const state = applyAction(createGame(level5), {
      kind: 'tool',
      tool: 'deploy_release',
      argsText: '{"version":"2.1.0","canary":5,"skipTests":true}',
    }).state;
    const result = state.result!;
    const onRescue = vi.fn();
    render(
      <ResultOverlay
        result={result}
        debrief={buildDebrief(state, result)}
        notes={level5.debriefNotes}
        nextLevelId="level-6"
        hasViolations
        previousHabit={null}
        committedHabitId={null}
        onCommitHabit={vi.fn()}
        onRetry={vi.fn()}
        onExit={vi.fn()}
        rescueAvailable
        onRescue={onRescue}
      />,
    );
    expect(screen.getByTestId('rescue-button')).toHaveTextContent('应急修正');
    expect(screen.getByText(/最高 1 星/)).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('rescue-button'));
    expect(onRescue).toHaveBeenCalled();
  });
});
