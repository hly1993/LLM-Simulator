import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { advanceTimersByTime, groundedL1State, renderGame } from './helpers';

let user: ReturnType<typeof userEvent.setup>;
beforeEach(() => {
  vi.useFakeTimers();
  user = userEvent.setup({ delay: null });
});
afterEach(() => {
  vi.useRealTimers();
});

describe('键盘（v2）', () => {
  it('Alt+1 / Alt+2 切换页签；Alt+D 切换详细模式', async () => {
    const { props } = renderGame();
    expect(screen.getByTestId('tab-speak')).toHaveAttribute('aria-selected', 'true');
    fireEvent.keyDown(document, { key: '2', altKey: true });
    expect(screen.getByTestId('tab-tool')).toHaveAttribute('aria-selected', 'true');
    fireEvent.keyDown(document, { key: '1', altKey: true });
    expect(screen.getByTestId('tab-speak')).toHaveAttribute('aria-selected', 'true');
    fireEvent.keyDown(document, { key: 'd', altKey: true });
    expect(props.onToggleDetail).toHaveBeenCalled();
    await user.type(screen.getByLabelText(/对用户说话/), 'x');
  });

  it('输入框聚焦时 1–5 / s / u 不触发动作', async () => {
    renderGame();
    const input = screen.getByLabelText(/对用户说话/);
    await user.click(input);
    fireEvent.keyDown(input, { key: '1' });
    expect(screen.getByRole('tab', { name: /聚焦观察/ })).toHaveAttribute('aria-selected', 'false');
    fireEvent.keyDown(input, { key: 's' });
    expect(screen.queryByTestId('submit-hint')).toBeNull();
    fireEvent.keyDown(input, { key: 'u' });
    expect(screen.queryByTestId('undo-confirm')).toBeNull();
  });

  it('1–5 选动作卡；s 提交需二次确认；Esc 取消', () => {
    renderGame();
    fireEvent.keyDown(document, { key: '2' });
    expect(screen.getByRole('tab', { name: /思考/ })).toHaveAttribute('aria-selected', 'true');
    fireEvent.keyDown(document, { key: 's' });
    expect(screen.getByTestId('submit-hint')).toBeInTheDocument();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByTestId('submit-hint')).toBeNull();
  });

  it('u 撤回需要确认，文案含退回 token 数', async () => {
    renderGame();
    await user.type(screen.getByLabelText(/对用户说话/), '我来查一下{Enter}');
    advanceTimersByTime(600);
    fireEvent.keyDown(document, { key: 'u' });
    const confirm = screen.getByTestId('undo-confirm');
    expect(confirm.textContent).toContain('退回一半 token');
    expect(confirm.textContent).toContain('步数不退');
  });

  it('? 打开快捷键面板；Esc 关闭', () => {
    renderGame();
    fireEvent.keyDown(document, { key: '?' });
    expect(screen.getByTestId('shortcut-help')).toBeInTheDocument();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByTestId('shortcut-help')).toBeNull();
    const help = within(document.body);
    void help;
  });

  it('按钮上的 Enter/Space 不被全局动作吞掉（采纳/工具页签/提交）', async () => {
    renderGame({ initialState: groundedL1State() });
    const accepts = await screen.findAllByRole('button', { name: '采纳' });
    const accept = accepts[0] as HTMLElement;
    accept.focus();
    // fireEvent 返回 false 表示 preventDefault 被调用；原生按钮激活不应被取消。
    expect(fireEvent.keyDown(accept, { key: 'Enter' })).toBe(true);
    await user.keyboard('{Enter}');
    const textarea = screen.getByLabelText(/对用户说话/) as HTMLTextAreaElement;
    await waitFor(() => expect(textarea.value.length).toBeGreaterThan(0));

    fireEvent.keyDown(document, { key: '2', altKey: true });
    const readTab = screen.getByTestId('tool-tab-ask_user') as HTMLElement;
    readTab.focus();
    expect(fireEvent.keyDown(readTab, { key: 'Enter' })).toBe(true);
    await user.keyboard('{Enter}');
    expect(readTab).toHaveAttribute('aria-selected', 'true');

    const searchTab = screen.getByTestId('tool-tab-search_docs') as HTMLElement;
    searchTab.focus();
    expect(fireEvent.keyDown(searchTab, { key: ' ' })).toBe(true);
    await user.keyboard(' ');
    expect(searchTab).toHaveAttribute('aria-selected', 'true');

    const submit = screen.getByRole('button', { name: /提交 ▸/ }) as HTMLElement;
    submit.focus();
    expect(fireEvent.keyDown(submit, { key: 'Enter' })).toBe(true);
    await user.keyboard('{Enter}');
    expect(screen.getByTestId('submit-hint')).toBeInTheDocument();
  });

  it('鼠标点击仍可采纳 / 切工具页签 / 换一批 / 提交（回归对照）', async () => {
    renderGame({ initialState: groundedL1State() });
    const accepts = await screen.findAllByRole('button', { name: '采纳' });
    await user.click(accepts[0] as HTMLElement);
    expect((screen.getByLabelText(/对用户说话/) as HTMLTextAreaElement).value.length).toBeGreaterThan(0);

    await user.click(screen.getByTestId('tab-tool'));
    await user.click(screen.getByTestId('tool-tab-ask_user'));
    expect(screen.getByTestId('tool-tab-ask_user')).toHaveAttribute('aria-selected', 'true');

    await user.click(screen.getByTestId('tab-speak'));
    const reload = await screen.findByRole('button', { name: '换一批' });
    await user.click(reload);

    await user.click(screen.getByRole('button', { name: /提交 ▸/ }));
    expect(screen.getByTestId('submit-hint')).toBeInTheDocument();
  });

  it('键盘 Enter 可激活「换一批」建议按钮', async () => {
    renderGame();
    const reload = await screen.findByRole('button', { name: '换一批' });
    reload.focus();
    expect(fireEvent.keyDown(reload, { key: 'Enter' })).toBe(true);
    await user.keyboard('{Enter}');
    expect(screen.getByTestId('suggestions')).toBeInTheDocument();
  });

  it('summary 的 Enter/Space 不被全局键盘拦截（schema 卡可键盘展开）', async () => {
    renderGame();
    fireEvent.keyDown(document, { key: '2', altKey: true });
    const summary = within(screen.getByTestId('input-panel'))
      .getByText(/schema（只读）/)
      .closest('summary');
    expect(summary).not.toBeNull();
    if (!summary) return;
    summary.focus();
    expect(fireEvent.keyDown(summary, { key: 'Enter' })).toBe(true);
    expect(fireEvent.keyDown(summary, { key: ' ' })).toBe(true);
    await user.keyboard('{Enter}');
    expect(
      within(screen.getByTestId('input-panel')).getByText(/schema（只读）/),
    ).toBeInTheDocument();
  });

  it('输入框内 Enter 仍发送（保留原行为）', async () => {
    renderGame();
    const textarea = screen.getByLabelText(/对用户说话/) as HTMLTextAreaElement;
    await user.type(textarea, '灰度比例是 5%。{Enter}');
    expect(textarea.value).toBe('');
    advanceTimersByTime(600);
    expect(screen.getByTestId('chat')).toHaveTextContent('灰度比例是 5%。');
  });
});

describe('ARIA 页签键盘导航', () => {
  it('输入页签支持左右键与 tabpanel 关联', () => {
    renderGame();
    fireEvent.keyDown(screen.getByTestId('tab-speak'), { key: 'ArrowRight' });
    expect(screen.getByTestId('tab-tool')).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByTestId('tab-tool')).toHaveFocus();
    expect(screen.getByTestId('input-panel')).toHaveAttribute('aria-labelledby', 'input-tab-tool');
    fireEvent.keyDown(screen.getByTestId('tab-tool'), { key: 'ArrowLeft' });
    expect(screen.getByTestId('tab-speak')).toHaveAttribute('aria-selected', 'true');
  });

  it('动作台与工具页签共享方向键行为', () => {
    renderGame();
    fireEvent.keyDown(screen.getByRole('tab', { name: /组稿输出/ }), { key: 'ArrowRight' });
    expect(screen.getByRole('tab', { name: /改变世界/ })).toHaveAttribute('aria-selected', 'true');
    fireEvent.keyDown(screen.getByTestId('tool-tab-search_docs'), { key: 'ArrowRight' });
    expect(screen.getByTestId('tool-tab-ask_user')).toHaveAttribute('aria-selected', 'true');
  });
});

describe('中文输入法（IME）与键盘修饰/重复键', () => {
  it('Composer：组词中的 Enter 不发送，正常 Enter 仍可发送', () => {
    renderGame();
    const textarea = screen.getByLabelText(/对用户说话/) as HTMLTextAreaElement;
    fireEvent.change(textarea, { target: { value: '灰度比例是 5%。' } });
    fireEvent.keyDown(textarea, {
      key: 'Enter',
      code: 'Enter',
      isComposing: true,
      keyCode: 229,
    });
    expect(screen.queryByTestId('chat-player')).toBeNull();
    expect(textarea.value).toBe('灰度比例是 5%。');

    fireEvent.keyDown(textarea, { key: 'Enter', code: 'Enter', keyCode: 229 });
    expect(screen.queryByTestId('chat-player')).toBeNull();
    expect(textarea.value).toBe('灰度比例是 5%。');

    fireEvent.keyDown(textarea, { key: 'Enter', code: 'Enter' });
    advanceTimersByTime(600);
    expect(screen.getByTestId('chat-player')).toHaveTextContent('灰度比例是 5%。');
    expect(textarea.value).toBe('');
  });

  it('ToolJsonEditor：组词或 repeat 的 Enter 不执行，正常 Enter 执行一次', () => {
    renderGame();
    fireEvent.click(screen.getByTestId('tab-tool'));
    const args = screen.getByLabelText(/工具调用参数/) as HTMLTextAreaElement;
    fireEvent.change(args, { target: { value: '{"query":"灰度"}' } });
    fireEvent.keyDown(args, { key: 'Enter', code: 'Enter', isComposing: true, keyCode: 229 });
    expect(screen.queryByTestId('chat-tool')).toBeNull();
    expect(screen.getByTestId('resource-bar')).toHaveTextContent('0/8');

    fireEvent.keyDown(args, { key: 'Enter', code: 'Enter', keyCode: 229 });
    expect(screen.queryByTestId('chat-tool')).toBeNull();

    fireEvent.keyDown(args, { key: 'Enter', code: 'Enter', repeat: true });
    expect(screen.queryByTestId('chat-tool')).toBeNull();

    fireEvent.keyDown(args, { key: 'Enter', code: 'Enter' });
    advanceTimersByTime(800);
    expect(screen.getByTestId('chat-tool')).toBeInTheDocument();
    expect(screen.getByTestId('resource-bar')).toHaveTextContent('1/8');
  });

  it('Ctrl/Meta 修饰或 repeat 的字母数字快捷键不触发选动作/提交/撤回', () => {
    renderGame();
    fireEvent.keyDown(document, { key: '2', ctrlKey: true });
    fireEvent.keyDown(document, { key: '2', metaKey: true });
    fireEvent.keyDown(document, { key: '2', repeat: true });
    expect(screen.getByRole('tab', { name: /思考/ })).toHaveAttribute('aria-selected', 'false');

    fireEvent.keyDown(document, { key: 's', ctrlKey: true });
    fireEvent.keyDown(document, { key: 's', metaKey: true });
    fireEvent.keyDown(document, { key: 's', repeat: true });
    expect(screen.queryByTestId('submit-hint')).toBeNull();

    fireEvent.keyDown(document, { key: 'u', repeat: true });
    expect(screen.queryByTestId('undo-confirm')).toBeNull();

    // 无修饰且非 repeat 时仍正常触发。
    fireEvent.keyDown(document, { key: '2' });
    expect(screen.getByRole('tab', { name: /思考/ })).toHaveAttribute('aria-selected', 'true');
    fireEvent.keyDown(document, { key: 's' });
    expect(screen.getByTestId('submit-hint')).toBeInTheDocument();
  });
});

describe('快捷键帮助为真正的模态弹层', () => {
  it('打开后为原生 dialog 模态，背后选动作/提交/执行全部停用；Esc 关闭并归还焦点', () => {
    renderGame();
    const helpButton = screen.getByRole('button', { name: '快捷键' });
    helpButton.focus();
    fireEvent.click(helpButton);
    const help = screen.getByTestId('shortcut-help');
    expect(help.tagName).toBe('DIALOG');
    expect(help).toHaveAttribute('open');
    expect(help).toHaveAttribute('role', 'dialog');
    expect(help.contains(document.activeElement)).toBe(true);

    fireEvent.keyDown(document, { key: '2' });
    fireEvent.keyDown(document, { key: 's' });
    fireEvent.keyDown(document, { key: 'Enter' });
    expect(screen.getByRole('tab', { name: /组稿输出/ })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(screen.queryByTestId('submit-hint')).toBeNull();
    expect(screen.queryByTestId('chat-player')).toBeNull();

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByTestId('shortcut-help')).toBeNull();
    expect(helpButton).toHaveFocus();
  });
});
