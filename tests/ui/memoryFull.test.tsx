import { fireEvent, render, screen } from '@testing-library/react';
import { createGame } from '../../src/engine/engine';
import { level1 } from '../../src/levels/level1-wake';
import { level3 } from '../../src/levels/level3-fix';
import { GameScreen } from '../../src/ui/screens/GameScreen';
import type { GameState } from '../../src/engine/types';

function fullMemoryState(): GameState {
  const base = createGame(level3);
  return {
    ...base,
    memory: {
      capacity: 3,
      nextNoteSeq: 4,
      notes: [
        { id: 'mem-1', label: '便签 1', fidelity: 'summary', factIds: ['ask.bug'], tokens: 15, createdStep: 1 },
        { id: 'mem-2', label: '便签 2', fidelity: 'verbatim', factIds: [], tokens: 30, createdStep: 2 },
        { id: 'mem-3', label: '便签 3', fidelity: 'summary', factIds: [], tokens: 15, createdStep: 3 },
      ],
    },
  };
}

function renderGame(state: GameState) {
  return render(
    <GameScreen
      level={level3}
      initialState={state}
      onExit={() => undefined}
      onResult={() => undefined}
    />,
  );
}

describe('记忆便签满时的鼠标 / 键盘路径', () => {
  it('动作卡仍可选；编辑器内压缩禁用并提示，丢弃可用', () => {
    renderGame(fullMemoryState());
    const deck = screen.getByRole('tab', { name: /记忆整理/ });
    expect(deck).toHaveAttribute('aria-disabled', 'false');
    fireEvent.click(deck);

    const compress = screen.getByRole('button', { name: '压缩为便签' });
    expect(compress).toBeDisabled();
    expect(screen.getByTestId('memory-full-hint').textContent).toContain('记忆便签已满');

    fireEvent.click(screen.getByLabelText(/用户报障/));
    expect(screen.getByRole('button', { name: '直接丢弃' })).toBeEnabled();
    fireEvent.click(screen.getByRole('button', { name: '直接丢弃' }));
    expect(screen.queryByTestId('slot-usr-1')).toBeNull();
  });

  it('键盘 5 与鼠标点击进入同一状态（压缩禁用、丢弃可用）', () => {
    renderGame(fullMemoryState());
    fireEvent.keyDown(document, { key: '5' });
    const deck = screen.getByRole('tab', { name: /记忆整理/ });
    expect(deck).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('button', { name: '压缩为便签' })).toBeDisabled();
    expect(screen.getByTestId('memory-full-hint')).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText(/旧记忆/));
    expect(screen.getByRole('button', { name: '直接丢弃' })).toBeEnabled();
  });

  it('键盘不绕过被禁用的动作卡（token 预算耗尽时 3 选不中说话）', () => {
    const spent = createGame(level1);
    spent.resources.tokensSpent = spent.resources.tokenBudget;
    render(
      <GameScreen
        level={level1}
        initialState={spent}
        onExit={() => undefined}
        onResult={() => undefined}
      />,
    );
    expect(screen.getByRole('tab', { name: /说话/ })).toHaveAttribute('aria-disabled', 'true');
    fireEvent.keyDown(document, { key: '3' });
    expect(screen.getByRole('tab', { name: /说话/ })).toHaveAttribute('aria-selected', 'false');
    fireEvent.keyDown(document, { key: '1' });
    expect(screen.getByRole('tab', { name: /聚焦/ })).toHaveAttribute('aria-selected', 'true');
  });
});
