import { fireEvent, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import {
  fixtureLevel,
  makeFileCards,
  makeGameState,
  makePlayingVm,
} from '../../src/ui/workbench/fixtures';
import type { GameView } from '../../src/engine/view';
import { actionTab, lastActionCall, renderWorkbench } from './workbenchHelpers';

function clickAction(kind: string): void {
  fireEvent.click(actionTab(kind));
}

const FLAG_VECTOR: Partial<GameView> = {
  vector: {
    available: true,
    indexedChunkIds: ['c1'],
    indexedSources: ['docs/policy-v2.md'],
    lastQuery: '发布政策',
    candidates: [
      {
        chunkId: 'c1',
        title: '发布政策 v2.1',
        source: 'docs/policy-v2.md',
        preview: '灰度比例 5%',
        score: 0.873,
        tokens: 12,
        viewed: false,
      },
    ],
    viewedChunkIds: [],
  },
};

describe('输入区：五动作编辑器切换（§6.2 / §8.4）', () => {
  it('5 个动作切换各自编辑器', () => {
    renderWorkbench();
    // 默认说话
    expect(screen.getByTestId('composer-input')).toBeInTheDocument();
    clickAction('focus');
    expect(screen.getByTestId('focus-execute')).toBeInTheDocument();
    expect(screen.queryByTestId('composer-input')).toBeNull();
    clickAction('think');
    expect(screen.getByTestId('execute-think')).toBeInTheDocument();
    clickAction('tool');
    expect(screen.getByTestId('tool-json-editor')).toBeInTheDocument();
    clickAction('memory');
    expect(screen.getByTestId('memory-editor')).toBeInTheDocument();
    clickAction('speak');
    expect(screen.getByTestId('composer-input')).toBeInTheDocument();
    expect(screen.getByTestId('tab-speak')).toBeInTheDocument();
    expect(screen.getByTestId('tab-tool')).toBeInTheDocument();
  });

  it('说话：发送构造 speak 动作，返回 true 清空草稿、返回 false 保留草稿', () => {
    const accepted = renderWorkbench(makePlayingVm(), {
      onAction: () => true,
    });
    const input = screen.getByTestId('composer-input');
    fireEvent.change(input, { target: { value: '夜间模式开关未绑定事件。' } });
    fireEvent.click(screen.getByRole('button', { name: /说出口/ }));
    expect(accepted.actions.onAction).toHaveBeenCalledWith({
      kind: 'speak',
      text: '夜间模式开关未绑定事件。',
    });
    expect((screen.getByTestId('composer-input') as HTMLTextAreaElement).value).toBe('');
    accepted.renderResult.unmount();

    const rejected = renderWorkbench(makePlayingVm(), { onAction: () => false });
    const input2 = screen.getByTestId('composer-input');
    fireEvent.change(input2, { target: { value: '保留草稿。' } });
    fireEvent.click(screen.getByRole('button', { name: /说出口/ }));
    expect(rejected.actions.onAction).toHaveBeenCalledWith({ kind: 'speak', text: '保留草稿。' });
    expect((screen.getByTestId('composer-input') as HTMLTextAreaElement).value).toBe('保留草稿。');
  });

  it('思考：选择主题并执行 think（走等待由容器处理）', () => {
    const { actions } = renderWorkbench();
    clickAction('think');
    fireEvent.click(screen.getByTestId('execute-think'));
    expect(actions.onAction).toHaveBeenCalledWith({ kind: 'think', target: { topic: 'plan' } });
    fireEvent.change(screen.getByTestId('think-topic'), { target: { value: 'risk' } });
    fireEvent.click(screen.getByTestId('execute-think'));
    expect(lastActionCall(actions)).toEqual({ kind: 'think', target: { topic: 'risk' } });
  });

  it('工具：只显示已挂载工具（含子 Agent 标记/成本/响应秒），执行调用 onAction', () => {
    const { actions } = renderWorkbench();
    clickAction('tool');
    const editor = screen.getByTestId('tool-json-editor');
    expect(within(editor).getByTestId('tool-tab-search_docs')).toBeInTheDocument();
    expect(within(editor).getByTestId('tool-tab-read_file')).toBeInTheDocument();
    expect(within(editor).getByTestId('tool-tab-code_subagent')).toBeInTheDocument();
    expect(within(editor).getByTestId('tool-tab-view_chunk')).toBeInTheDocument();
    expect(within(editor).queryByTestId('tool-tab-send_message')).toBeNull();
    expect(within(editor).queryByTestId('tool-tab-ask_user')).toBeNull();
    const subTab = within(editor).getByTestId('tool-tab-code_subagent');
    expect(subTab.textContent).toContain('代码子 Agent');
    expect(subTab.textContent).toContain('120');
    expect(subTab.textContent).toContain('3.0');
    expect(subTab.textContent).toContain('子 Agent');

    fireEvent.click(subTab);
    const args = screen.getByTestId('tool-args') as HTMLTextAreaElement;
    expect(args.value).toContain('request');
    fireEvent.change(args, { target: { value: '{"request":"诊断夜间模式开关"}' } });
    fireEvent.click(within(editor).getByRole('button', { name: /执行/ }));
    expect(actions.onAction).toHaveBeenCalledWith({
      kind: 'tool',
      tool: 'code_subagent',
      argsText: '{"request":"诊断夜间模式开关"}',
    });
  });

  it('工具：非法 JSON 时隐藏执行入口/禁用并显示行内错误', () => {
    renderWorkbench();
    clickAction('tool');
    fireEvent.change(screen.getByTestId('tool-args'), { target: { value: '{"request":}' } });
    expect(screen.getByTestId('tool-error')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /执行/ })).toBeDisabled();
  });

  it('工具：没有挂载工具时提示且不可执行', () => {
    const emptyLevel = fixtureLevel();
    const emptyState = makeGameState(emptyLevel, { mountedTools: [] });
    renderWorkbench(
      makePlayingVm({ level: emptyLevel, state: emptyState, mountedTools: [] }),
    );
    clickAction('tool');
    expect(screen.getByTestId('tool-empty').textContent).toContain('本局没有挂载工具');
    expect(screen.getByRole('button', { name: /执行/ })).toBeDisabled();
  });

  it('聚焦：点击槽卡切到聚焦模式并选中，执行调用 focus（即时）', () => {
    const { actions } = renderWorkbench();
    fireEvent.click(screen.getByTestId('slot-usr-1'));
    expect(actionTab('focus')).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByTestId('focus-selected').textContent).toContain('用户报告');
    fireEvent.click(screen.getByTestId('focus-execute'));
    expect(actions.onAction).toHaveBeenCalledWith({ kind: 'focus', slotId: 'usr-1' });

    fireEvent.change(screen.getByTestId('focus-slot-select'), { target: { value: 'mem-1' } });
    expect(screen.getByTestId('focus-selected').textContent).toContain('上次会话备忘');
    fireEvent.click(screen.getByTestId('focus-execute'));
    expect(lastActionCall(actions)).toEqual({ kind: 'focus', slotId: 'mem-1' });
  });

  it('记忆：勾选槽位并选择保真度，压缩/丢弃调用 memory 动作', () => {
    const { actions } = renderWorkbench();
    clickAction('memory');
    const editor = screen.getByTestId('memory-editor');
    fireEvent.click(within(editor).getByRole('checkbox', { name: /用户报告/ }));
    fireEvent.change(within(editor).getByRole('combobox'), { target: { value: 'summary' } });
    fireEvent.click(within(editor).getByRole('button', { name: '压缩为便签' }));
    expect(actions.onAction).toHaveBeenCalledWith({
      kind: 'memory',
      op: 'compress',
      slotIds: ['usr-1'],
      fidelity: 'summary',
    });

    // 压缩被接受后清空选择；重新勾选后丢弃。
    fireEvent.click(within(editor).getByRole('checkbox', { name: /用户报告/ }));
    fireEvent.click(within(editor).getByRole('button', { name: '直接丢弃' }));
    expect(lastActionCall(actions)).toEqual({
      kind: 'memory',
      op: 'drop',
      slotIds: ['usr-1'],
    });
  });

  it('记忆：onAction 返回 false 时保留选择与保真度', () => {
    renderWorkbench(makePlayingVm(), { onAction: () => false });
    clickAction('memory');
    const editor = screen.getByTestId('memory-editor');
    fireEvent.click(within(editor).getByRole('checkbox', { name: /用户报告/ }));
    fireEvent.click(within(editor).getByRole('button', { name: '压缩为便签' }));
    expect(within(editor).getByRole('checkbox', { name: /用户报告/ })).toBeChecked();
  });
});

describe('文件卡交互（§8.3 / §6.2）', () => {
  it('未读文件卡「读取」切到工具模式并预填 read_file 参数（不发送）', () => {
    const { actions } = renderWorkbench();
    fireEvent.click(screen.getByTestId('file-read-f-unread'));
    expect(actionTab('tool')).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByTestId('tool-tab-read_file')).toHaveAttribute('aria-selected', 'true');
    expect((screen.getByTestId('tool-args') as HTMLTextAreaElement).value).toContain(
      'docs/notes.md',
    );
    expect(actions.onAction).not.toHaveBeenCalled();
  });

  it('未挂载 read_file 时读取按钮禁用并显示原因', () => {
    const files = makeFileCards({
      enabled: false,
      disabledReason: '需要先挂载 read_file',
    });
    const { actions } = renderWorkbench(makePlayingVm({ files }));
    const read = screen.getByTestId('file-read-f-unread');
    expect(read).toBeDisabled();
    expect(screen.getByTestId('file-reason-f-unread').textContent).toContain(
      '需要先挂载 read_file',
    );
    fireEvent.click(read);
    expect(actions.onAction).not.toHaveBeenCalled();
    expect(actionTab('tool')).toHaveAttribute('aria-selected', 'false');
  });

  it('focus_slot 卡切到聚焦模式并选中对应槽位', () => {
    renderWorkbench();
    fireEvent.click(screen.getByTestId('file-action-f-resource'));
    expect(actionTab('focus')).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByTestId('focus-selected').textContent).toContain('用户报告');
  });

  it('locate_slot 仅高亮定位，不揭示槽位正文', () => {
    renderWorkbench();
    fireEvent.click(screen.getByTestId('file-action-f-read'));
    const slot = screen.getByTestId('slot-usr-1');
    expect(slot.className).toContain('slot--selected');
    expect(slot).toHaveAttribute('data-selected', 'true');
    expect(actionTab('speak')).toHaveAttribute('aria-selected', 'true');
    expect(document.body.textContent).not.toContain('用户正文：夜间模式开关点了没反应。');
  });

  it('知识源卡没有读取入口，并提示走 RAG；文件卡不渲染任何正文/预览字段', () => {
    renderWorkbench();
    const knowledge = screen.getByTestId('file-card-f-knowledge');
    expect(knowledge).toHaveAttribute('data-status', 'indexed');
    expect(knowledge.textContent).toContain('通过 build_index → vector_search → view_chunk 查看');
    expect(within(knowledge).queryByRole('button')).toBeNull();
    expect(screen.getByTestId('file-card-f-unread')).toHaveAttribute('data-status', 'unread');
    expect(screen.getByTestId('file-card-f-written')).toHaveAttribute('data-status', 'written');
    expect(screen.getByTestId('file-card-f-evicted')).toHaveAttribute('data-status', 'evicted');
    expect(screen.getByTestId('file-card-f-read')).toHaveAttribute('data-status', 'read');
    expect(screen.getByTestId('file-status-f-evicted').textContent).toContain(
      '内容已不在上下文',
    );
    expect(document.body.textContent).not.toContain('SECRET_FILE_BODY_SHOULD_NOT_LEAK_9b2c');
  });
});

describe('右列工具区（运行阶段只读，§8.5）', () => {
  it('运行阶段工具库只读：显示已挂载工具卡、子 Agent 标记、调用历史', () => {
    renderWorkbench();
    const panel = screen.getByTestId('tools-panel');
    expect(screen.getByTestId('tool-library-mode').textContent).toContain('只读');
    expect(within(panel).queryByTestId('mount-toggle-search_docs')).toBeNull();
    const mounted = screen.getByTestId('mounted-tool-code_subagent');
    expect(mounted.textContent).toContain('代码子 Agent');
    expect(mounted.textContent).toContain('子 Agent');
    expect(mounted.textContent).toContain('120');
    expect(mounted.textContent).toContain('3.0');
    expect(screen.getByTestId('tool-panel-history-0').textContent).toContain('search_docs');
    expect(screen.getByTestId('tool-panel-history-1').textContent).toContain('read_file');
  });

  it('「调用」按钮切到工具模式并填入示例参数（不执行）', () => {
    const { actions } = renderWorkbench();
    fireEvent.click(screen.getByTestId('tool-call-code_subagent'));
    expect(actionTab('tool')).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByTestId('tool-tab-code_subagent')).toHaveAttribute('aria-selected', 'true');
    expect((screen.getByTestId('tool-args') as HTMLTextAreaElement).value).toContain('request');
    expect(actions.onAction).not.toHaveBeenCalled();
  });

  it('L6 候选答案在右列，点击查看答案调用 view_chunk 工具动作', () => {
    const { actions } = renderWorkbench(
      makePlayingVm({ view: FLAG_VECTOR }),
    );
    const panel = screen.getByTestId('tools-panel');
    const candidates = within(panel).getByTestId('vector-candidates');
    expect(candidates).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('view-chunk-c1'));
    expect(actions.onAction).toHaveBeenCalledWith({
      kind: 'tool',
      tool: 'view_chunk',
      argsText: JSON.stringify({ chunkId: 'c1' }),
    });
  });

  it('未挂载 view_chunk 时候选答案查看按钮禁用并说明原因', () => {
    const level = fixtureLevel();
    const state = makeGameState(level, { mountedTools: ['search_docs'] });
    renderWorkbench(
      makePlayingVm({
        level,
        state,
        mountedTools: ['search_docs'],
        view: FLAG_VECTOR,
      }),
    );
    expect(screen.getByTestId('view-chunk-c1')).toBeDisabled();
    expect(screen.getByTestId('vector-disabled-reason').textContent).toContain('view_chunk');
  });
});

describe(' Token 上限与禁用原因（§6.2）', () => {
  it('tokenLimit 用尽：思考/说话/工具动作禁用并说明原因，聚焦仍可用', () => {
    const level = fixtureLevel();
    const state = makeGameState(level, {
      resources: {
        attention: 3,
        attentionMax: 4,
        tokensSpent: 70,
        tokenBudget: 260,
        tokenLimit: 70,
        confidence: 30,
        trust: 55,
        risk: 10,
      },
    });
    renderWorkbench(makePlayingVm({ level, state }));
    expect(actionTab('think')).toHaveAttribute('aria-disabled', 'true');
    expect(actionTab('speak')).toHaveAttribute('aria-disabled', 'true');
    expect(actionTab('tool')).toHaveAttribute('aria-disabled', 'true');
    expect(actionTab('focus')).toHaveAttribute('aria-disabled', 'false');
    fireEvent.click(actionTab('think'));
    expect(actionTab('think')).toHaveAttribute('aria-selected', 'false');
    expect(screen.getByTestId('composer-disabled-reason').textContent).toContain('token');
    clickAction('focus');
    expect(screen.getByTestId('focus-execute')).toBeInTheDocument();
    expect(actionTab('focus')).toHaveAttribute('aria-selected', 'true');
  });
});
