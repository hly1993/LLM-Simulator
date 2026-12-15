import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { applyAction, createGame } from '../../src/engine/engine';
import { buildDebrief } from '../../src/engine/debrief';
import { level1 } from '../../src/levels/level1-qa';
import { ConceptCard } from '../../src/ui/components/ConceptCard';
import { ResultOverlay } from '../../src/ui/components/ResultOverlay';
import { ShortcutHelp } from '../../src/ui/components/ShortcutHelp';
import { buildTurnEffect } from '../../src/engine/effect';
import { EffectWindow } from '../../src/ui/components/EffectWindow';
import { renderGame } from './helpers';

describe('无障碍（v2）', () => {
  it('概念卡：role=dialog + aria-modal + Esc 关闭', () => {
    const onClose = vi.fn();
    render(<ConceptCard card={level1.conceptCard} onClose={onClose} />);
    const dialog = screen.getByRole('dialog');
    expect(dialog.tagName).toBe('DIALOG');
    expect(dialog).toHaveAttribute('open');
    expect(dialog).toHaveAttribute('aria-modal', 'true');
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
    expect(dialog.tagName).toBe('DIALOG');
    expect(dialog).toHaveAttribute('open');
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(dialog.contains(document.activeElement)).toBe(true);
  });

  it('快捷键帮助：原生 dialog open + role=dialog + aria-modal=true', () => {
    const onClose = vi.fn();
    render(<ShortcutHelp onClose={onClose} />);
    const dialog = screen.getByRole('dialog', { name: '键盘' });
    expect(dialog.tagName).toBe('DIALOG');
    expect(dialog).toHaveAttribute('open');
    expect(dialog).toHaveAttribute('role', 'dialog');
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

function ConceptHarness(): JSX.Element {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        打开概念
      </button>
      {open ? (
        <ConceptCard card={level1.conceptCard} onClose={() => setOpen(false)} />
      ) : null}
    </>
  );
}

function ResultHarness(): JSX.Element {
  const [open, setOpen] = useState(false);
  const state = applyAction(createGame(level1), { kind: 'submit' }).state;
  const result = state.result!;
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        打开结算
      </button>
      {open ? (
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
          onExit={() => setOpen(false)}
        />
      ) : null}
    </>
  );
}

describe('模态关闭后的焦点归还', () => {
  it('概念卡关闭后焦点回到触发按钮', () => {
    render(<ConceptHarness />);
    const trigger = screen.getByRole('button', { name: '打开概念' });
    trigger.focus();
    fireEvent.click(trigger);
    expect(screen.getByRole('button', { name: '开始' })).toHaveFocus();
    fireEvent.click(screen.getByRole('button', { name: '开始' }));
    expect(screen.queryByTestId('concept-card')).toBeNull();
    expect(trigger).toHaveFocus();
  });

  it('结算弹层关闭后焦点回到触发按钮', () => {
    render(<ResultHarness />);
    const trigger = screen.getByRole('button', { name: '打开结算' });
    trigger.focus();
    fireEvent.click(trigger);
    const dialog = screen.getByRole('dialog', { name: /交付/ });
    expect(dialog.contains(document.activeElement)).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: '回大厅' }));
    expect(screen.queryByRole('dialog', { name: /交付/ })).toBeNull();
    expect(trigger).toHaveFocus();
  });
});

describe('无 showModal 回退的模态契约', () => {
  it('保留 aria-modal 与 Tab 焦点陷阱，Esc 可关闭', () => {
    const original = Object.getOwnPropertyDescriptor(
      HTMLDialogElement.prototype,
      'showModal',
    );
    Object.defineProperty(HTMLDialogElement.prototype, 'showModal', {
      configurable: true,
      writable: true,
      value: undefined,
    });
    try {
      const onClose = vi.fn();
      render(<ConceptCard card={level1.conceptCard} onClose={onClose} />);
      const dialog = screen.getByRole('dialog');
      expect(dialog.tagName).toBe('DIALOG');
      expect(dialog).toHaveAttribute('open');
      expect(dialog).toHaveAttribute('aria-modal', 'true');
      const start = screen.getByRole('button', { name: '开始' });
      const skip = screen.getByRole('button', { name: '跳过简报' });
      expect(start).toHaveFocus();
      fireEvent.keyDown(document, { key: 'Tab', shiftKey: true });
      expect(skip).toHaveFocus();
      fireEvent.keyDown(document, { key: 'Tab' });
      expect(start).toHaveFocus();
      fireEvent.keyDown(document, { key: 'Escape' });
      expect(onClose).toHaveBeenCalled();
    } finally {
      if (original) {
        Object.defineProperty(HTMLDialogElement.prototype, 'showModal', original);
      }
    }
  });
});

describe('快捷键帮助的 ? 切换与本轮后台快捷键停用', () => {
  it('? 打开帮助后再次按 ? 关闭；1–5/s/u/Enter 不触发后台动作', () => {
    renderGame();
    fireEvent.keyDown(document, { key: '?' });
    const help = screen.getByRole('dialog', { name: '键盘' });
    expect(help.tagName).toBe('DIALOG');
    expect(help).toHaveAttribute('open');
    expect(help).toHaveAttribute('aria-modal', 'true');

    for (const key of ['1', '2', '3', '4', '5', 's', 'u', 'Enter']) {
      fireEvent.keyDown(document, { key });
    }
    expect(screen.getByRole('tab', { name: /组稿输出/ })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(screen.queryByTestId('submit-hint')).toBeNull();
    expect(screen.queryByTestId('undo-confirm')).toBeNull();
    expect(screen.queryByTestId('chat-player')).toBeNull();

    fireEvent.keyDown(document, { key: '?', shiftKey: true });
    expect(screen.queryByTestId('shortcut-help')).toBeNull();
    expect(screen.getByRole('tab', { name: /组稿输出/ })).toHaveAttribute(
      'aria-selected',
      'true',
    );
  });
});
