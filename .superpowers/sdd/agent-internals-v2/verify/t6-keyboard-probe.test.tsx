import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderGame } from './helpers';

describe('T20 复验探针：按钮的 Enter/Space 激活不再被全局键盘拦截', () => {
  it('聚焦「采纳」按钮后按 Enter，应把建议写入输入框', async () => {
    renderGame();
    const accepts = await screen.findAllByRole('button', { name: '采纳' });
    const accept = accepts[0] as HTMLElement;
    accept.focus();
    await userEvent.keyboard('{Enter}');
    const value = (screen.getByLabelText(/对用户说话/) as HTMLTextAreaElement).value;
    console.log(`PROBE_ACCEPT_ENTER_DRAFT=${JSON.stringify(value)}`);
    expect(value.length).toBeGreaterThan(0);
  });

  it('聚焦工具页签后按 Enter/Space，应切换工具', async () => {
    renderGame();
    await userEvent.click(screen.getByTestId('tab-tool'));
    const tab = screen.getByTestId('tool-tab-ask_user');
    tab.focus();
    await userEvent.keyboard('{Enter}');
    console.log(`PROBE_TOOL_TAB_ENTER=${tab.getAttribute('aria-selected')}`);
    expect(tab).toHaveAttribute('aria-selected', 'true');

    const searchTab = screen.getByTestId('tool-tab-search_docs');
    searchTab.focus();
    await userEvent.keyboard(' ');
    console.log(`PROBE_TOOL_TAB_SPACE=${searchTab.getAttribute('aria-selected')}`);
    expect(searchTab).toHaveAttribute('aria-selected', 'true');
  });

  it('聚焦「提交」按钮后按 Enter，应打开二次确认', async () => {
    renderGame();
    const submit = screen.getByRole('button', { name: /提交/ });
    submit.focus();
    await userEvent.keyboard('{Enter}');
    const hint = screen.queryByTestId('submit-hint');
    console.log(`PROBE_SUBMIT_ENTER_HINT=${hint !== null}`);
    expect(hint).not.toBeNull();
  });
});
