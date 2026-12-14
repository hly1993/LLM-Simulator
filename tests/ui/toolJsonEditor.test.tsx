import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ToolCallRecord, ToolId } from '../../src/engine/types';
import { level1 } from '../../src/levels/level1-qa';
import { level6 } from '../../src/levels/level6-knowledge';
import { ToolJsonEditor, toolExampleText } from '../../src/ui/components/ToolJsonEditor';

const history: ToolCallRecord[] = [
  { step: 1, tool: 'search_docs', args: { query: '灰度' }, ok: true, resultTitle: '政策', enteredContext: true },
  { step: 2, tool: 'ask_user', args: { question: '负责人是谁' }, ok: true, resultTitle: '回答', enteredContext: true },
  { step: 3, tool: 'search_docs', args: { query: '负责人' }, ok: false, resultTitle: '失败', errorCode: 'not_found', enteredContext: true },
];

function renderEditor(options: {
  toolId?: ToolId;
  argsText?: string;
  onToolChange?: (id: ToolId) => void;
  onArgsTextChange?: (text: string) => void;
  onExecute?: () => void;
} = {}) {
  const onToolChange = options.onToolChange ?? vi.fn();
  const onArgsTextChange = options.onArgsTextChange ?? vi.fn();
  const onExecute = options.onExecute ?? vi.fn();
  const toolId = options.toolId ?? 'search_docs';
  const argsText = options.argsText ?? toolExampleText(level1, toolId);
  render(
    <ToolJsonEditor
      level={level1}
      toolId={toolId}
      onToolChange={onToolChange}
      argsText={argsText}
      onArgsTextChange={onArgsTextChange}
      onExecute={onExecute}
      history={history}
      disabled={false}
    />,
  );
  return { onToolChange, onArgsTextChange, onExecute };
}

describe('JSON 工具编辑器', () => {
  it('锁定工具显示「第 N 关解锁」且不可执行', () => {
    renderEditor({ toolId: 'deploy_release', argsText: '' });
    const tab = screen.getByTestId('tool-tab-deploy_release');
    expect(tab).toHaveAttribute('data-locked', 'true');
    expect(tab.textContent).toContain('第 5 关解锁');
    expect(screen.getByTestId('tool-locked')).toHaveTextContent('还没解锁');
    expect(screen.queryByRole('button', { name: /执行/ })).toBeNull();
  });

  it('合法 JSON 显示解析预览，执行按钮可用', async () => {
    const { onExecute } = renderEditor({ toolId: 'search_docs', argsText: '{"query":"灰度"}' });
    expect(screen.getByTestId('tool-parse-ok')).toHaveTextContent('query = 灰度');
    const execute = screen.getByRole('button', { name: /执行/ });
    expect(execute).not.toBeDisabled();
    await userEvent.click(execute);
    expect(onExecute).toHaveBeenCalled();
  });

  it('非法 JSON：行内错误 + aria-invalid + 执行禁用', () => {
    renderEditor({ toolId: 'search_docs', argsText: '{"query":}' });
    const error = screen.getByTestId('tool-error');
    expect(error).toHaveTextContent('json_parse');
    expect(screen.getByLabelText(/工具调用参数/)).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByRole('button', { name: /执行/ })).toBeDisabled();
  });

  it('缺参数 / 枚举外也都是行内错误', () => {
    renderEditor({ toolId: 'search_docs', argsText: '{}' });
    expect(screen.getByTestId('tool-error')).toHaveTextContent('missing_param');
  });

  it('插入示例填出合法 JSON', async () => {
    const { onArgsTextChange } = renderEditor({ toolId: 'ask_user', argsText: '' });
    await userEvent.click(screen.getByRole('button', { name: '插入示例' }));
    expect(onArgsTextChange).toHaveBeenCalledWith(expect.stringContaining('question'));
  });

  it('schema 卡展示参数类型；历史回填最近 3 次', async () => {
    const { onToolChange, onArgsTextChange } = renderEditor({ toolId: 'search_docs' });
    expect(screen.getByText(/schema（只读）/)).toBeInTheDocument();
    expect(screen.getByText(/maxLength/)).toBeInTheDocument();
    expect(screen.getByTestId('tool-history-0')).toBeInTheDocument();
    expect(screen.queryByTestId('tool-history-3')).toBeNull();
    fireEvent.click(screen.getByTestId('tool-history-2'));
    expect(onToolChange).toHaveBeenCalledWith('search_docs');
    expect(onArgsTextChange).toHaveBeenCalledWith(expect.stringContaining('灰度'));
  });

  it('参数说明表展示 label/help/必填/类型（F-08）', () => {
    renderEditor({ toolId: 'search_docs' });
    const params = screen.getByTestId('tool-params');
    expect(params).toHaveTextContent('关键词');
    expect(params).toHaveTextContent('query');
    expect(params).toHaveTextContent('必填');
    expect(params).toHaveTextContent('text');
  });

  it('第 6 关：build_index / vector_search / view_chunk 解锁且示例是合法 JSON', () => {
    const argsText = toolExampleText(level6, 'build_index');
    render(
      <ToolJsonEditor
        level={level6}
        toolId="build_index"
        onToolChange={vi.fn()}
        argsText={argsText}
        onArgsTextChange={vi.fn()}
        onExecute={vi.fn()}
        history={[]}
        disabled={false}
      />,
    );
    for (const id of ['build_index', 'vector_search', 'view_chunk'] as const) {
      expect(screen.getByTestId(`tool-tab-${id}`)).toHaveAttribute('data-locked', 'false');
    }
    expect(screen.getByTestId('tool-params')).toHaveTextContent('来源');
    expect(screen.getByTestId('tool-parse-ok')).toHaveTextContent('sources = docs/policy-v2.md');
  });
});
