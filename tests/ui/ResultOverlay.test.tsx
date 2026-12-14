import { fireEvent, render, screen } from '@testing-library/react';
import { applyAction, createGame } from '../../src/engine/engine';
import { buildDebrief } from '../../src/engine/debrief';
import { level1 } from '../../src/levels/level1-qa';
import { ResultOverlay } from '../../src/ui/components/ResultOverlay';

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
    expect(screen.getByRole('dialog', { name: /交付/ })).toHaveAttribute('aria-modal', 'true');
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
});
