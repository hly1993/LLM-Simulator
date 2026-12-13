import { fireEvent, render, screen } from '@testing-library/react';
import { GameScreen } from '../../src/ui/screens/GameScreen';
import { level1 } from '../../src/levels/level1-wake';

function renderGame() {
  render(<GameScreen level={level1} onExit={() => undefined} onResult={() => undefined} />);
}

const key = (k: string, target: HTMLElement | Document = document) =>
  fireEvent.keyDown(target, { key: k });

describe('keyboard', () => {
  it('按 2 选中思考卡，aria-selected 切换', () => {
    renderGame();
    key('2');
    expect(screen.getByRole('tab', { name: /思考/ })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: /聚焦/ })).toHaveAttribute('aria-selected', 'false');
  });

  it('Enter 执行当前动作（思考）→ 步骤推进', () => {
    renderGame();
    key('2');
    key('Enter');
    expect(screen.getByText(/步骤 1\/8/)).toBeInTheDocument();
  });

  it('Esc 取消选择', () => {
    renderGame();
    key('3');
    expect(screen.getByRole('tab', { name: /说话/ })).toHaveAttribute('aria-selected', 'true');
    key('Escape');
    expect(screen.getByRole('tab', { name: /说话/ })).toHaveAttribute('aria-selected', 'false');
  });

  it('按 s 第一次只提示「再按一次提交」，第二次提交', () => {
    renderGame();
    key('s');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByTestId('submit-hint').textContent).toContain('再按一次');
    key('s');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('文本输入框聚焦时数字键不切换动作', () => {
    renderGame();
    key('4');
    expect(screen.getByRole('tab', { name: /工具/ })).toHaveAttribute('aria-selected', 'true');
    const input = screen.getByPlaceholderText('测试怎么跑？');
    input.focus();
    key('3', input);
    expect(screen.getByRole('tab', { name: /工具/ })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: /说话/ })).toHaveAttribute('aria-selected', 'false');
  });

  it('? 切换快捷键面板', () => {
    renderGame();
    key('?');
    expect(screen.getByTestId('shortcut-help')).toBeInTheDocument();
    key('?');
    expect(screen.queryByTestId('shortcut-help')).toBeNull();
  });

  it('按 1 选中聚焦卡并在槽卡片上 Enter 聚焦该槽', () => {
    renderGame();
    key('1');
    const slot = screen.getByTestId('slot-usr-1');
    slot.focus();
    key('Enter', slot);
    expect(screen.getByTestId('slot-usr-1')).toHaveAttribute('aria-pressed', 'true');
  });
});
