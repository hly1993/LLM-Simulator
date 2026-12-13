import { fireEvent, render, screen } from '@testing-library/react';
import { applyAction, createGame } from '../../src/engine/engine';
import { evaluate } from '../../src/engine/evaluate';
import { level1 } from '../../src/levels/level1-wake';
import { ResultOverlay } from '../../src/ui/components/ResultOverlay';
import type { Action, GameState } from '../../src/engine/types';

function play(actions: Action[]): GameState {
  return actions.reduce((state, action) => applyAction(state, action).state, createGame(level1));
}

const passedState = play([
  { kind: 'focus', slotId: 'mem-1' },
  { kind: 'speak', groups: { name: 'ok', tests: 'ok', closing: 'ask' } },
]);

describe('ResultOverlay', () => {
  const handlers = () => ({ onRetry: vi.fn(), onNext: vi.fn(), onExit: vi.fn() });

  it('role=dialog + aria-modal，打开后焦点在「重试」', () => {
    const h = handlers();
    render(
      <ResultOverlay
        result={evaluate(passedState)}
        nextLevelId="level-2"
        nextLevelLabel="读档"
        {...h}
      />,
    );
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(screen.getByRole('button', { name: '重试' })).toHaveFocus();
  });

  it('Esc 触发 onExit', () => {
    const h = handlers();
    render(<ResultOverlay result={evaluate(passedState)} nextLevelId="level-2" {...h} />);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(h.onExit).toHaveBeenCalled();
  });

  it('逐条列出目标，失败项 detail 非空', () => {
    const failed = play([{ kind: 'focus', slotId: 'mem-1' }, { kind: 'submit' }]);
    render(<ResultOverlay result={evaluate(failed)} nextLevelId="level-2" {...handlers()} />);
    expect(screen.getByText('说出项目名')).toBeInTheDocument();
    const item = screen.getByTestId('result-objective-L1-O1');
    expect(item.getAttribute('data-passed')).toBe('false');
    expect(item.textContent?.length).toBeGreaterThan(6);
  });

  it('分项显示 6 个得分条与总分、星级', () => {
    const result = evaluate(passedState);
    const { container } = render(
      <ResultOverlay result={result} nextLevelId="level-2" {...handlers()} />,
    );
    expect(container.querySelectorAll('[data-score-part]')).toHaveLength(6);
    expect(screen.getByTestId('result-total').textContent).toContain(String(result.total));
    expect(screen.getByTestId('result-stars').textContent).toContain('★'.repeat(result.stars));
  });

  it('通过时提供「下一关」，失败时只提供重试', () => {
    const h = handlers();
    const { unmount } = render(
      <ResultOverlay result={evaluate(passedState)} nextLevelId="level-2" {...h} />,
    );
    expect(screen.getByRole('button', { name: /下一关/ })).toBeInTheDocument();
    unmount();
    const failed = play([{ kind: 'submit' }]);
    render(<ResultOverlay result={evaluate(failed)} nextLevelId="level-2" {...handlers()} />);
    expect(screen.queryByRole('button', { name: /下一关/ })).toBeNull();
  });
});
