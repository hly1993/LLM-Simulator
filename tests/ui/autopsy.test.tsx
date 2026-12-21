import { fireEvent, render, screen } from '@testing-library/react';
import { applyAction, createGame } from '../../src/engine/engine';
import { buildDebrief } from '../../src/engine/debrief';
import { level1 } from '../../src/levels/level1-qa';
import { ResultOverlay } from '../../src/ui/components/ResultOverlay';

function failedState() {
  let state = createGame(level1);
  state = applyAction(state, { kind: 'speak', text: '灰度比例是 20%。' }).state;
  return applyAction(state, { kind: 'submit' }).state;
}

function missedObjectiveState() {
  let state = createGame(level1);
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

function passedState() {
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

function renderResult(state: ReturnType<typeof failedState>) {
  const result = state.result!;
  const debrief = buildDebrief(state, result);
  const onExit = vi.fn();
  render(
    <ResultOverlay
      result={result}
      debrief={debrief}
      notes={level1.debriefNotes}
      nextLevelId="level-2"
      hasViolations={state.violations.length > 0}
      previousHabit={null}
      committedHabitId={null}
      onCommitHabit={vi.fn()}
      onRetry={vi.fn()}
      onNext={vi.fn()}
      onExit={onExit}
    />,
  );
  return { debrief, onExit };
}

describe('失败验尸 UI（A3）', () => {
  it('失败时逐条卡片：原话 / 事实 / 依据在哪 / 建议', () => {
    renderResult(failedState());
    fireEvent.click(screen.getByRole('tab', { name: '复盘' }));
    const autopsy = screen.getByTestId('autopsy');
    expect(autopsy).toHaveTextContent('失败验尸');
    expect(autopsy).toHaveTextContent('灰度比例是 20%');
    expect(autopsy).toHaveTextContent('建议：');
    expect(screen.getByTestId('autopsy-0')).toHaveTextContent('依据');
  });

  it('passed 且零违规 → 不渲染验尸', () => {
    renderResult(passedState());
    fireEvent.click(screen.getByRole('tab', { name: '复盘' }));
    expect(screen.queryByTestId('autopsy')).toBeNull();
  });
});


describe('目标缺失复盘', () => {
  it('未聚焦旧记忆时显示目标缺失和对应建议，不归因为凭印象', () => {
    renderResult(missedObjectiveState());
    fireEvent.click(screen.getByRole('tab', { name: '复盘' }));
    expect(screen.getByTestId('autopsy-0')).toHaveTextContent('目标未达成');
    expect(screen.getByTestId('autopsy-0')).toHaveTextContent('类型：必需目标未完成');
    expect(screen.getByTestId('autopsy-0')).not.toHaveTextContent('凭印象');
    expect(screen.getByText(/先完成必需目标/)).toBeInTheDocument();
    expect(screen.queryByText('这一局没有需要改的地方。')).toBeNull();
  });
});
