import { fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { advanceTimersByTime, groundedL1State, renderGame } from './helpers';

function input(): HTMLTextAreaElement {
  return screen.getByLabelText(/对用户说话/) as HTMLTextAreaElement;
}

let user: ReturnType<typeof userEvent.setup>;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  user = userEvent.setup({ delay: null });
});
afterEach(() => {
  vi.useRealTimers();
});

describe('聊天式输入（Composer）', () => {
  it('实时显示识别到的断言与接地状态', async () => {
    renderGame();
    await user.type(input(), '灰度比例是 5%。');
    expect(screen.getByTestId('claim-preview')).toHaveTextContent('识别为');
    const claim = screen.getByTestId('claim-policy.canary');
    expect(claim).toHaveTextContent('灰度比例是 5%');
    expect(claim).toHaveAttribute('data-ground', 'none');
  });

  it('未匹配文本显示「未核验」而不是断言', async () => {
    renderGame();
    await user.type(input(), '大概是 30% 左右吧');
    expect(screen.getByTestId('claim-unverified')).toHaveTextContent('未核验');
  });

  it('Enter 发送、Shift+Enter 换行、空输入不可发送', async () => {
    renderGame();
    expect(screen.getByRole('button', { name: /说出口/ })).toBeDisabled();
    await user.type(input(), '我来查一下{Shift>}{Enter}{/Shift}还有');
    expect(input().value).toContain('\n');
    await user.type(input(), '{Enter}');
    advanceTimersByTime(600);
    expect(screen.getByTestId('chat-player')).toHaveTextContent('我来查一下');
    expect(input().value).toBe('');
    expect(screen.getByTestId('resource-bar')).toHaveTextContent('1/8');
  });

  it('点参考句插入到光标处（不覆盖已有内容）', async () => {
    renderGame();
    await user.type(input(), '先说一句。');
    const palette = screen.getByLabelText('参考句');
    const chip = within(palette).getByRole('button', { name: /插入参考句：灰度比例是 20%/ });
    await user.click(chip);
    expect(input().value).toBe('先说一句。灰度比例是 20%。');
  });

  it('建议可采纳 / 编辑 / 忽略（离线本地候选）', async () => {
    renderGame({ llmAssist: false, initialState: groundedL1State() });
    const suggestions = await screen.findByTestId('suggestions');
    const acceptButtons = await within(suggestions).findAllByRole('button', { name: '采纳' });
    await user.click(acceptButtons[0]!);
    expect(input().value.length).toBeGreaterThan(0);

    const editButtons = await screen.findAllByRole('button', { name: '编辑' });
    await user.click(editButtons[0]!);
    expect(input().value.length).toBeGreaterThan(0);

    const dismissBefore = within(suggestions).getAllByRole('button', { name: /忽略建议/ });
    const countBefore = dismissBefore.length;
    await user.click(dismissBefore[0]!);
    expect(within(suggestions).queryAllByRole('button', { name: /忽略建议/ })).toHaveLength(
      countBefore - 1,
    );
  });

  it('输入框有 400 字上限', () => {
    renderGame();
    expect(input()).toHaveAttribute('maxlength', '400');
  });
});

describe('输入纠错帮助', () => {
  it('已识别但无依据时提示先找来源', () => {
    renderGame();
    fireEvent.change(screen.getByLabelText(/对用户说话/), { target: { value: '灰度比例是 20%。' } });
    expect(screen.getByTestId('draft-feedback')).toHaveTextContent('没有依据');
    expect(screen.getByTestId('draft-feedback')).toHaveTextContent('检索或聚焦');
  });

  it('未覆盖表达提示换用上下文词语', () => {
    renderGame();
    fireEvent.change(screen.getByLabelText(/对用户说话/), { target: { value: '这是一个陌生的说法。' } });
    expect(screen.getByTestId('draft-feedback')).toHaveTextContent('词表未覆盖');
    expect(screen.getByTestId('draft-feedback')).toHaveTextContent('具体名词');
  });
});
