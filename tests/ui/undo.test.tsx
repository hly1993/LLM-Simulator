import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderGame } from './helpers';

describe('撤回一步 UI（A5）', () => {
  it('第一步不可撤回，并说明原因', () => {
    renderGame();
    const button = screen.getByTestId('undo-button');
    expect(button).toBeDisabled();
    expect(button.getAttribute('title')).toContain('第一步');
  });

  it('确认文案含退回 token 数；撤回后 UI 与状态一致，且只能用一次', async () => {
    renderGame();
    await userEvent.type(screen.getByLabelText(/对用户说话/), '灰度比例是 5%。{Enter}');
    expect(screen.getByTestId('chat-player')).toBeInTheDocument();
    await userEvent.click(screen.getByTestId('undo-button'));
    const confirm = screen.getByTestId('undo-confirm');
    expect(confirm.textContent).toMatch(/退回一半 token（−\d+）/);
    await userEvent.click(screen.getByRole('button', { name: '确认撤回' }));
    expect(screen.queryByTestId('chat-player')).toBeNull();
    expect(screen.getByTestId('effect-undo')).toHaveTextContent('撤回');
    expect(screen.getByTestId('undo-button')).toBeDisabled();
    expect(screen.getByTestId('undo-button').getAttribute('title')).toContain('只能撤回一次');
  });

  it('取消确认不会撤回', async () => {
    renderGame();
    await userEvent.type(screen.getByLabelText(/对用户说话/), '我来查一下{Enter}');
    await userEvent.click(screen.getByTestId('undo-button'));
    await userEvent.click(screen.getByRole('button', { name: '取消' }));
    expect(screen.getByTestId('chat-player')).toBeInTheDocument();
  });
});
