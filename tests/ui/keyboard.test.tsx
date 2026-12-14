import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderGame } from './helpers';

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
    await userEvent.type(screen.getByLabelText(/对用户说话/), 'x');
  });

  it('输入框聚焦时 1–5 / s / u 不触发动作', async () => {
    renderGame();
    const input = screen.getByLabelText(/对用户说话/);
    await userEvent.click(input);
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
    await userEvent.type(screen.getByLabelText(/对用户说话/), '我来查一下{Enter}');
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
    renderGame();
    const accepts = await screen.findAllByRole('button', { name: '采纳' });
    const accept = accepts[0] as HTMLElement;
    accept.focus();
    // fireEvent 返回 false 表示 preventDefault 被调用；原生按钮激活不应被取消。
    expect(fireEvent.keyDown(accept, { key: 'Enter' })).toBe(true);
    await userEvent.keyboard('{Enter}');
    const textarea = screen.getByLabelText(/对用户说话/) as HTMLTextAreaElement;
    await waitFor(() => expect(textarea.value.length).toBeGreaterThan(0));

    fireEvent.keyDown(document, { key: '2', altKey: true });
    const readTab = screen.getByTestId('tool-tab-read_file') as HTMLElement;
    readTab.focus();
    expect(fireEvent.keyDown(readTab, { key: 'Enter' })).toBe(true);
    await userEvent.keyboard('{Enter}');
    expect(readTab).toHaveAttribute('aria-selected', 'true');

    const searchTab = screen.getByTestId('tool-tab-search_docs') as HTMLElement;
    searchTab.focus();
    expect(fireEvent.keyDown(searchTab, { key: ' ' })).toBe(true);
    await userEvent.keyboard(' ');
    expect(searchTab).toHaveAttribute('aria-selected', 'true');

    const submit = screen.getByRole('button', { name: /提交 ▸/ }) as HTMLElement;
    submit.focus();
    expect(fireEvent.keyDown(submit, { key: 'Enter' })).toBe(true);
    await userEvent.keyboard('{Enter}');
    expect(screen.getByTestId('submit-hint')).toBeInTheDocument();
  });

  it('鼠标点击仍可采纳 / 切工具页签 / 换一批 / 提交（回归对照）', async () => {
    renderGame();
    const accepts = await screen.findAllByRole('button', { name: '采纳' });
    await userEvent.click(accepts[0] as HTMLElement);
    expect((screen.getByLabelText(/对用户说话/) as HTMLTextAreaElement).value.length).toBeGreaterThan(0);

    await userEvent.click(screen.getByTestId('tab-tool'));
    await userEvent.click(screen.getByTestId('tool-tab-read_file'));
    expect(screen.getByTestId('tool-tab-read_file')).toHaveAttribute('aria-selected', 'true');

    await userEvent.click(screen.getByTestId('tab-speak'));
    const reload = await screen.findByRole('button', { name: '换一批' });
    await userEvent.click(reload);

    await userEvent.click(screen.getByRole('button', { name: /提交 ▸/ }));
    expect(screen.getByTestId('submit-hint')).toBeInTheDocument();
  });

  it('键盘 Enter 可激活「换一批」建议按钮', async () => {
    renderGame();
    const reload = await screen.findByRole('button', { name: '换一批' });
    reload.focus();
    expect(fireEvent.keyDown(reload, { key: 'Enter' })).toBe(true);
    await userEvent.keyboard('{Enter}');
    expect(screen.getByTestId('suggestions')).toBeInTheDocument();
  });

  it('summary 的 Enter/Space 不被全局键盘拦截（schema 卡可键盘展开）', async () => {
    renderGame();
    fireEvent.keyDown(document, { key: '2', altKey: true });
    const summary = screen.getByText(/schema（只读）/).closest('summary');
    expect(summary).not.toBeNull();
    if (!summary) return;
    summary.focus();
    expect(fireEvent.keyDown(summary, { key: 'Enter' })).toBe(true);
    expect(fireEvent.keyDown(summary, { key: ' ' })).toBe(true);
    await userEvent.keyboard('{Enter}');
    expect(screen.getByText(/schema（只读）/)).toBeInTheDocument();
  });

  it('输入框内 Enter 仍发送（保留原行为）', async () => {
    renderGame();
    const textarea = screen.getByLabelText(/对用户说话/) as HTMLTextAreaElement;
    await userEvent.type(textarea, '灰度比例是 5%。{Enter}');
    expect(textarea.value).toBe('');
    expect(screen.getByTestId('chat')).toHaveTextContent('灰度比例是 5%。');
  });
});
