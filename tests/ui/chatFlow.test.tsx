import { fireEvent, screen } from '@testing-library/react';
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

describe('完整回合：说话 → 真实等待 → 效果窗 → 用户轮', () => {
  it('说话后进入真实等待，600ms 后出现效果窗，用户轮以脚本台词落地', async () => {
    renderGame({ llmAssist: false });
    await user.type(screen.getByLabelText(/对用户说话/), '我来查一下{Enter}');
    expect(screen.getByTestId('response-pending')).toHaveTextContent('响应中 · 说话 · 预计 0.6 秒');
    expect(screen.queryByTestId('chat-player')).toBeNull();
    advanceTimersByTime(600);
    expect(screen.getByTestId('effect-window')).toHaveTextContent('你说了 0 条有依据的话');
    expect(screen.getByTestId('chat-player')).toHaveTextContent('我来查一下');
    expect(screen.getAllByTestId('chat-user').at(-1)).toHaveTextContent('哦好');
    expect(screen.getByTestId('effect-user-reaction')).toHaveTextContent('脚本台词');
    expect(screen.getByTestId('resource-bar')).toHaveTextContent('1/8');
  });

  it('工具回合：JSON 执行后等待 0.8s，聊天稿出现工具气泡，效果窗显示工具结果', async () => {
    renderGame();
    fireEvent.keyDown(document, { key: '2', altKey: true });
    const args = screen.getByLabelText(/工具调用参数/);
    fireEvent.change(args, { target: { value: '{"query":"灰度"}' } });
    fireEvent.click(screen.getByRole('button', { name: /执行/ }));
    expect(screen.getByTestId('response-pending')).toHaveTextContent('响应中');
    expect(screen.getByTestId('response-pending')).toHaveTextContent('0.8');
    advanceTimersByTime(800);
    expect(screen.getByTestId('chat-tool')).toHaveTextContent('政策正文（灰度）');
    expect(screen.getByTestId('effect-tool')).toHaveTextContent('search_docs');
    expect(screen.getByTestId('effect-tool')).toHaveTextContent('占 1 格上下文');
  });

  it('第二阶段效果窗替换上一回合内容（不阻塞输入）', async () => {
    renderGame();
    await user.type(screen.getByLabelText(/对用户说话/), '我来查一下{Enter}');
    advanceTimersByTime(600);
    expect(screen.getByTestId('effect-headline').textContent).toContain('有依据');
    await user.type(screen.getByLabelText(/对用户说话/), '灰度比例是 20%。{Enter}');
    advanceTimersByTime(600);
    expect(screen.getByTestId('effect-headline').textContent).toContain('没依据');
    expect(document.querySelector('[data-delta-id="resource:trust"]')).not.toBeNull();
  });
});
