import { fireEvent, render, screen } from '@testing-library/react';
import { GameScreen } from '../../src/ui/screens/GameScreen';
import { level1 } from '../../src/levels/level1-wake';
import type { LevelResult } from '../../src/engine/types';

const noop = () => undefined;

describe('通过 UI 打通第 1 关', () => {
  it('聚焦记忆 → 组稿说话 → 提交 → 结算通过', () => {
    const onResult = vi.fn<(result: LevelResult) => void>();
    render(<GameScreen level={level1} onExit={noop} onResult={onResult} />);

    fireEvent.click(screen.getByTestId('slot-mem-1'));
    expect(screen.getByText(/步骤 1\/8/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: /说话/ }));
    fireEvent.click(screen.getByLabelText(/这个项目叫「灯塔夜航」/));
    fireEvent.click(screen.getByLabelText(/测试用 npm test 跑/));
    fireEvent.click(screen.getByRole('button', { name: '说出这段话' }));
    expect(screen.getByText(/步骤 2\/8/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /提交/ }));
    fireEvent.click(screen.getByRole('button', { name: /确认提交/ }));

    const dialog = screen.getByRole('dialog');
    expect(dialog.textContent).toContain('交付通过');
    expect(dialog.textContent).toContain('说出项目名');
    expect(onResult).toHaveBeenCalledTimes(1);
    expect(onResult.mock.calls[0]?.[0].passed).toBe(true);
  });
});
