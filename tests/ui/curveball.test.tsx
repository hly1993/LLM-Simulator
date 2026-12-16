import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { advanceTimersByTime, renderGame } from './helpers';

let user: ReturnType<typeof userEvent.setup>;
beforeEach(() => {
  vi.useFakeTimers();
  user = userEvent.setup({ delay: null });
});
afterEach(() => {
  vi.useRealTimers();
});

async function speak(text: string): Promise<void> {
  await user.type(screen.getByLabelText(/对用户说话/), `${text}{Enter}`);
  advanceTimersByTime(600);
}

describe('曲线球 UI（A1）', () => {
  it('预警行 → 触发琥珀系统气泡 → 过期槽角标 → 效果窗一行', async () => {
    renderGame();
    await speak('我来查一下');
    expect(screen.queryByTestId('curveball-warn')).toBeNull();
    await speak('我再查一下');
    expect(screen.getByTestId('curveball-warn')).toHaveTextContent('有变化要来了');
    await speak('还在查');
    expect(screen.getByTestId('chat-system')).toHaveTextContent('世界变了');
    const slot = screen.getByTestId('slot-doc-1');
    expect(slot).toHaveAttribute('data-stale', 'true');
    expect(slot).toHaveTextContent('已过期');
    expect(slot).toHaveAttribute('aria-label', expect.stringContaining('已过期'));
    expect(screen.getByTestId('effect-curveball')).toHaveTextContent('世界变了');
  });

  it('预警可以手动关闭', async () => {
    renderGame();
    await speak('我来查一下');
    await speak('我再查一下');
    await user.click(screen.getByRole('button', { name: '知道了' }));
    expect(screen.queryByTestId('curveball-warn')).toBeNull();
  });
});
