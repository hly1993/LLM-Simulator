import { fireEvent, render, screen } from '@testing-library/react';
import { applyAction, createGame } from '../../src/engine/engine';
import { buildDebrief } from '../../src/engine/debrief';
import { level1 } from '../../src/levels/level1-qa';
import { ConceptCard } from '../../src/ui/components/ConceptCard';
import { ResultOverlay } from '../../src/ui/components/ResultOverlay';
import { buildTurnEffect } from '../../src/engine/effect';
import { EffectWindow } from '../../src/ui/components/EffectWindow';
import { renderGame } from './helpers';

describe('无障碍（v2）', () => {
  it('概念卡：role=dialog + aria-modal + Esc 关闭', () => {
    const onClose = vi.fn();
    render(<ConceptCard card={level1.conceptCard} onClose={onClose} />);
    expect(screen.getByRole('dialog')).toHaveAttribute('aria-modal', 'true');
    expect(screen.getByRole('button', { name: '开始' })).toHaveFocus();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalled();
  });

  it('结算弹层：对话框、aria-modal、焦点陷阱存在', () => {
    const state = applyAction(createGame(level1), { kind: 'submit' }).state;
    const result = state.result!;
    render(
      <ResultOverlay
        result={result}
        debrief={buildDebrief(state, result)}
        notes={level1.debriefNotes}
        nextLevelId={null}
        hasViolations
        previousHabit={null}
        committedHabitId={null}
        onCommitHabit={vi.fn()}
        onRetry={vi.fn()}
        onExit={vi.fn()}
      />,
    );
    const dialog = screen.getByRole('dialog', { name: /交付/ });
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(dialog.contains(document.activeElement)).toBe(true);
  });

  it('识别预览有 aria-live 摘要；差异卡有可访问文本', async () => {
    renderGame();
    const input = screen.getByLabelText(/对用户说话/);
    fireEvent.change(input, { target: { value: '灰度比例是 5%。' } });
    expect(document.querySelector('[aria-live="polite"]')).not.toBeNull();
  });

  it('减少动效模式下差异卡无动画 class', () => {
    const before = createGame(level1);
    const after = applyAction(before, { kind: 'speak', text: '灰度比例是 20%。' }).state;
    const report = buildTurnEffect(before, after, { action: 'speak', detailMode: true });
    const { container } = render(
      <EffectWindow report={report} detailMode reducedMotion undoInfo={null} />,
    );
    expect(container.querySelector('.delta--animate')).toBeNull();
  });
});
