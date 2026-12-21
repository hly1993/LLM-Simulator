import { fireEvent, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import {
  fixtureLevel,
  fixtureTools,
  makePrepVm,
} from '../../src/ui/workbench/fixtures';
import { renderWorkbench } from './workbenchHelpers';

describe('准备阶段：简报、初始上下文与文件区（§6.2 / §8.7）', () => {
  it('中央显示简报（默认展开、可折叠），左列显示初始槽与文件卡且不泄露正文', () => {
    const { actions } = renderWorkbench(makePrepVm());
    expect(screen.getByTestId('prep-phase')).toBeInTheDocument();
    expect(screen.getByTestId('prep-brief').textContent).toContain('夜间模式开关失效');
    expect(screen.getByTestId('brief').textContent).toContain('请定位问题、修复并让测试通过。');
    expect(screen.getByTestId('slot-usr-1')).toBeInTheDocument();
    expect(screen.getByTestId('slot-count').textContent).toBe('5/10');
    expect(screen.getByTestId('files-panel')).toBeInTheDocument();
    expect(document.body.textContent).not.toContain('SECRET_BODY_SHOULD_NOT_LEAK_7f3a');
    expect(screen.getByTestId('brief').textContent).toContain('目标');
    expect(screen.getByTestId('goal-list')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('brief-toggle'));
    expect(screen.queryByTestId('brief')).toBeNull();
    fireEvent.click(screen.getByTestId('brief-toggle'));
    expect(screen.getByTestId('brief')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('exit-button'));
    expect(actions.onExitGame).toHaveBeenCalled();
  });

  it('准备阶段不提供可发送输入/动作；提交与撤回禁用；文件读取/聚焦禁用并说明原因', () => {
    renderWorkbench(makePrepVm());
    expect(screen.queryByTestId('action-deck')).toBeNull();
    expect(screen.queryByTestId('composer-input')).toBeNull();
    expect(screen.queryByTestId('focus-execute')).toBeNull();
    expect(screen.getByTestId('submit-button')).toBeDisabled();
    expect(screen.getByTestId('undo-button')).toBeDisabled();
    const read = screen.getByTestId('file-read-f-unread');
    expect(read).toBeDisabled();
    expect(screen.getByTestId('file-reason-f-unread').textContent).toContain('准备阶段不可读取');
    const focus = screen.getByTestId('file-action-f-resource');
    expect(focus).toBeDisabled();
    expect(screen.getByTestId('file-reason-f-resource').textContent).toContain('准备阶段不可聚焦');
    // 准备阶段点击槽卡不进入聚焦编辑器。
    fireEvent.click(screen.getByTestId('slot-usr-1'));
    expect(screen.queryByTestId('focus-execute')).toBeNull();
  });
});

describe('准备阶段：工具库挂载与容量（§5.6 / §6.2）', () => {
  it('工具库显示成本/响应秒/schema/子 Agent 标记，可挂载项提供复选框并回调 onToggleMount', () => {
    const { actions } = renderWorkbench(
      makePrepVm({ mountedTools: ['search_docs'], lockedTools: ['read_file'] }),
    );
    const panel = screen.getByTestId('tools-panel');
    expect(screen.getByTestId('tool-library-locked-group')).toBeInTheDocument();
    expect(screen.getByTestId('tool-library-mode').textContent).toContain('准备');
    const item = screen.getByTestId('tool-library-item-code_subagent');
    expect(item.textContent).toContain('代码子 Agent');
    expect(item.textContent).toContain('子 Agent');
    expect(item.textContent).toContain('120');
    expect(item.textContent).toContain('3.0');
    expect(item.querySelector('details')).not.toBeNull();
    expect(screen.getByTestId('tool-library-item-search_docs').textContent).toContain('30');

    const searchToggle = screen.getByTestId('mount-toggle-search_docs');
    expect(searchToggle.tagName).toBe('INPUT');
    expect(searchToggle).toHaveAttribute('type', 'checkbox');
    expect(searchToggle).toBeChecked();
    expect(searchToggle.getAttribute('aria-label')).toContain('检索知识库');
    expect(searchToggle.getAttribute('aria-label')).toContain('30');
    expect(searchToggle.getAttribute('aria-label')).toContain('0.8');

    const runToggle = screen.getByTestId('mount-toggle-run_tests');
    expect(runToggle).not.toBeChecked();
    fireEvent.click(runToggle);
    expect(actions.onToggleMount).toHaveBeenCalledWith('run_tests');

    // 主线未解锁：显示锁定原因且不可挂载。
    const locked = screen.getByTestId('tool-library-locked-read_file');
    expect(locked.textContent).toContain('通关第 1 关后解锁');
    const lockedToggle = screen.getByTestId('mount-toggle-read_file');
    expect(lockedToggle).toBeDisabled();
    fireEvent.click(lockedToggle);
    expect(actions.onToggleMount).toHaveBeenCalledTimes(1);
    expect(actions.onToggleMount).not.toHaveBeenCalledWith('read_file');
    expect(panel).toBeInTheDocument();
  });

  it('本关不支持的工具显示不支持原因且不可挂载', () => {
    const level = fixtureLevel({
      tools: fixtureTools().filter((tool) => tool.id === 'search_docs' || tool.id === 'read_file'),
    });
    renderWorkbench(makePrepVm({ level, mountedTools: [] }));
    const locked = screen.getByTestId('tool-library-locked-send_message');
    expect(locked.textContent).toContain('本关不支持该工具');
    expect(screen.getByTestId('mount-toggle-send_message')).toBeDisabled();
  });

  it('容量摘要、起始 Token、速度、知识收藏与开始任务按钮；主线 0 工具禁用并说明原因', () => {
    renderWorkbench(
      makePrepVm({
        mountedTools: [],
        startEnabled: false,
        startDisabledReason: '主线至少挂载 1 件工具后再开始任务',
      }),
    );
    expect(screen.getByTestId('prep-capacity').textContent).toContain('已选 0');
    expect(screen.getByTestId('prep-capacity').textContent).toContain('剩余 6');
    expect(screen.getByTestId('prep-token-start').textContent).toContain('500');
    expect(screen.getByTestId('prep-token-start').textContent).toContain('钱包');
    expect(screen.getByTestId('prep-speed').textContent).toContain('1.0x');
    expect(screen.getByTestId('prep-intelligence').textContent).toContain('5/13');
    const start = screen.getByTestId('start-mission');
    expect(start).toHaveTextContent('开始任务');
    expect(start).toBeDisabled();
    expect(screen.getByTestId('prep-start-reason').textContent).toContain('至少挂载 1 件工具');
    expect(screen.queryByTestId('prep-capacity-warning')).toBeNull();
  });

  it('练习模式预算：起始 Token 显示建议预算而非钱包', () => {
    renderWorkbench(
      makePrepVm({ mountedTools: [], tokenMode: 'budget', tokenStart: 260, tokenWallet: 500 }),
    );
    const tokenStart = screen.getByTestId('prep-token-start');
    expect(tokenStart.textContent).toContain('260');
    expect(tokenStart.textContent).toContain('建议预算');
    expect(tokenStart.textContent).toContain('500');
  });

  it('超容：显示 role=alert 警告、开始任务禁用并显示原因、点击不触发', () => {
    const tools = fixtureTools().slice(0, 7).map((tool) => tool.id);
    const { actions } = renderWorkbench(
      makePrepVm({
        capacity: 10,
        mountedTools: tools,
        initialSlotCount: 4,
      }),
    );
    expect(screen.getByTestId('prep-capacity').textContent).toContain('已选 7');
    expect(screen.getByTestId('prep-capacity').textContent).toContain('超出 1');
    const warning = screen.getByTestId('prep-capacity-warning');
    expect(warning).toHaveAttribute('role', 'alert');
    expect(warning.textContent).toContain('初始 4');
    expect(warning.textContent).toContain('已挂载 7');
    const start = screen.getByTestId('start-mission');
    expect(start).toBeDisabled();
    expect(screen.getByTestId('prep-start-reason').textContent).toContain('超出容量');
    fireEvent.click(start);
    expect(actions.onStartMission).not.toHaveBeenCalled();
  });

  it('挂载工具固定卡显示在左列上下文区（占 1 格、不可淘汰）', () => {
    renderWorkbench(makePrepVm({ mountedTools: ['search_docs', 'code_subagent'] }));
    const left = screen.getByTestId('workbench-left');
    const card = within(left).getByTestId('mounted-tool-card-search_docs');
    expect(card.textContent).toContain('检索知识库');
    expect(card.textContent).toContain('占 1 格');
    const sub = within(left).getByTestId('mounted-tool-card-code_subagent');
    expect(sub.textContent).toContain('代码子 Agent');
    expect(screen.getByTestId('slot-count').textContent).toBe('6/10');
  });
});
