import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { TOOL_RESPONSE_SECONDS } from '../../src/engine/responseTime';
import { LEVELS } from '../../src/levels';
import type { ToolCallRecord, ToolId, ToolSpec } from '../../src/engine/types';
import { ToolJsonEditor, toolExampleText } from '../../src/ui/components/ToolJsonEditor';
import { fixtureTools } from './fixtures';

const allTools = fixtureTools();
const mountedTools = allTools.filter((tool) =>
  (['search_docs', 'read_file', 'code_subagent'] as ToolId[]).includes(tool.id),
);

const history: ToolCallRecord[] = [
  { step: 1, tool: 'search_docs', args: { query: '夜间模式' }, ok: true, resultTitle: '检索结果', enteredContext: true },
  { step: 2, tool: 'code_subagent', args: { request: '诊断' }, ok: true, resultTitle: '候选诊断', enteredContext: true },
  { step: 3, tool: 'read_file', args: { path: 'src/theme.ts' }, ok: false, resultTitle: '失败', errorCode: 'not_found', enteredContext: true },
];

function renderEditor(options: {
  tools?: ToolSpec[];
  toolId?: ToolId | null;
  argsText?: string;
  history?: ToolCallRecord[];
  disabled?: boolean;
  disabledReason?: string | null;
  onToolChange?: (id: ToolId) => void;
  onArgsTextChange?: (text: string) => void;
  onExecute?: () => void;
} = {}) {
  const tools = options.tools ?? mountedTools;
  const toolId = options.toolId === undefined ? 'search_docs' : options.toolId;
  const selected = tools.find((tool) => tool.id === toolId) ?? null;
  const argsText = options.argsText ?? toolExampleText(selected);
  const onToolChange = options.onToolChange ?? vi.fn();
  const onArgsTextChange = options.onArgsTextChange ?? vi.fn();
  const onExecute = options.onExecute ?? vi.fn();
  render(
    <ToolJsonEditor
      tools={tools}
      toolId={toolId}
      onToolChange={onToolChange}
      argsText={argsText}
      onArgsTextChange={onArgsTextChange}
      onExecute={onExecute}
      history={options.history ?? history}
      disabled={options.disabled ?? false}
      disabledReason={options.disabledReason ?? null}
    />,
  );
  return { onToolChange, onArgsTextChange, onExecute };
}

describe('toolExampleText（新签名）', () => {
  it('按 required 参数生成合法 JSON 示例；null 返回 {}', () => {
    const search = allTools.find((tool) => tool.id === 'search_docs') ?? null;
    expect(JSON.parse(toolExampleText(search))).toMatchObject({ query: '夜间模式' });
    const code = allTools.find((tool) => tool.id === 'code_subagent') ?? null;
    expect(JSON.parse(toolExampleText(code))).toHaveProperty('request');
    expect(toolExampleText(null)).toBe('{}');
  });

  it('不预填需要玩家判断的 choice 参数与关键答案参数（patchId / chunkId / sources 不送答案）', () => {
    const patch = LEVELS['level-3'].tools.find((tool) => tool.id === 'patch_file') ?? null;
    const patchArgs = JSON.parse(toolExampleText(patch));
    expect(patchArgs).toHaveProperty('path', 'src/theme.ts');
    expect(patchArgs).not.toHaveProperty('patchId');

    const view = LEVELS['level-6'].tools.find((tool) => tool.id === 'view_chunk') ?? null;
    expect(JSON.parse(toolExampleText(view))).not.toHaveProperty('chunkId');

    const index = LEVELS['level-6'].tools.find((tool) => tool.id === 'build_index') ?? null;
    expect(JSON.parse(toolExampleText(index)).sources).toBe(
      'docs/policy-faq.md,docs/announcement-template.md',
    );

    const deploy = LEVELS['level-5'].tools.find((tool) => tool.id === 'deploy_release') ?? null;
    expect(JSON.parse(toolExampleText(deploy))).toMatchObject({ canary: 5, skipTests: false });
  });
});

describe('JSON 工具编辑器（工作台新 props，§6.4）', () => {
  it('只渲染已挂载工具页签，并显示成本、响应秒与子 Agent 标记', () => {
    renderEditor();
    expect(screen.getByTestId('tool-tab-search_docs')).toBeInTheDocument();
    expect(screen.getByTestId('tool-tab-read_file')).toBeInTheDocument();
    expect(screen.getByTestId('tool-tab-code_subagent')).toBeInTheDocument();
    expect(screen.queryByTestId('tool-tab-send_message')).toBeNull();
    expect(screen.queryByTestId('tool-tab-deploy_release')).toBeNull();

    const searchTab = screen.getByTestId('tool-tab-search_docs');
    expect(searchTab.textContent).toContain('30T');
    expect(searchTab.textContent).toContain(`${TOOL_RESPONSE_SECONDS.search_docs.toFixed(1)}s`);
    const codeTab = screen.getByTestId('tool-tab-code_subagent');
    expect(codeTab.textContent).toContain('代码子 Agent');
    expect(codeTab.textContent).toContain('120T');
    expect(codeTab.textContent).toContain(`${TOOL_RESPONSE_SECONDS.code_subagent.toFixed(1)}s`);
    expect(within(codeTab).getByTestId('tool-subagent-badge').textContent).toContain('子 Agent');
    expect(searchTab.textContent).not.toContain('子 Agent');
  });

  it('没有挂载工具时显示提示、无页签且不可执行', () => {
    renderEditor({ tools: [], toolId: null, argsText: '' });
    expect(screen.getByTestId('tool-empty').textContent).toContain('本局没有挂载工具');
    expect(screen.queryByRole('tab')).toBeNull();
    expect(screen.getByRole('button', { name: /执行/ })).toBeDisabled();
    expect(screen.queryByLabelText(/工具调用参数/)).toBeNull();
  });

  it('合法 JSON 显示解析预览，执行按钮可用并可点击/回车执行', async () => {
    const { onExecute } = renderEditor({ argsText: '{"query":"夜间模式"}' });
    expect(screen.getByTestId('tool-parse-ok')).toHaveTextContent('query = 夜间模式');
    const execute = screen.getByRole('button', { name: /执行/ });
    expect(execute).not.toBeDisabled();
    await userEvent.click(execute);
    expect(onExecute).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(screen.getByTestId('tool-args'), { key: 'Enter' });
    expect(onExecute).toHaveBeenCalledTimes(2);
  });

  it('非法 JSON：行内错误 + aria-invalid + 执行禁用', () => {
    renderEditor({ argsText: '{"query":}' });
    const error = screen.getByTestId('tool-error');
    expect(error).toHaveTextContent('json_parse');
    expect(screen.getByLabelText(/工具调用参数/)).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByTestId('json-error-line')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /执行/ })).toBeDisabled();
  });

  it('缺参数/枚举外也是行内错误', () => {
    renderEditor({ argsText: '{}' });
    expect(screen.getByTestId('tool-error')).toHaveTextContent('missing_param');
    expect(screen.getByTestId('json-line-ok')).toBeInTheDocument();
  });

  it('切换页签回调 onToolChange；插入示例填出合法 JSON', async () => {
    const { onToolChange, onArgsTextChange } = renderEditor({ toolId: 'search_docs' });
    fireEvent.click(screen.getByTestId('tool-tab-code_subagent'));
    expect(onToolChange).toHaveBeenCalledWith('code_subagent');
    await userEvent.click(screen.getByRole('button', { name: '插入示例' }));
    expect(onArgsTextChange).toHaveBeenCalledWith(
      expect.stringContaining('"query"'),
    );
  });

  it('schema 卡、参数说明与历史回填最近 3 次', () => {
    const { onToolChange, onArgsTextChange } = renderEditor({ toolId: 'search_docs' });
    expect(screen.getByText(/schema（只读）/)).toBeInTheDocument();
    expect(screen.getByText(/maxLength/)).toBeInTheDocument();
    const params = screen.getByTestId('tool-params');
    expect(params).toHaveTextContent('关键词');
    expect(params).toHaveTextContent('query');
    expect(params).toHaveTextContent('必填');
    expect(params).toHaveTextContent('text');
    expect(within(screen.getByTestId('tool-params')).getByText('关键词')).toBeInTheDocument();
    expect(screen.getByTestId('tool-history-0')).toBeInTheDocument();
    expect(screen.getByTestId('tool-history-2')).toBeInTheDocument();
    expect(screen.queryByTestId('tool-history-3')).toBeNull();
    fireEvent.click(screen.getByTestId('tool-history-0'));
    expect(onToolChange).toHaveBeenCalledWith('read_file');
    expect(onArgsTextChange).toHaveBeenCalledWith(expect.stringContaining('src/theme.ts'));
  });

  it('disabled 时显示原因、输入与执行禁用', () => {
    const { onExecute } = renderEditor({
      disabled: true,
      disabledReason: '等待响应中…',
    });
    expect(screen.getByTestId('tool-disabled-reason').textContent).toContain('等待响应中');
    expect(screen.getByTestId('tool-args')).toBeDisabled();
    const execute = screen.getByRole('button', { name: /执行/ });
    expect(execute).toBeDisabled();
    fireEvent.click(execute);
    expect(onExecute).not.toHaveBeenCalled();
  });

  it('toolId 不在已挂载列表时不显示锁定页签，提示从已挂载工具中选择', () => {
    renderEditor({ toolId: 'deploy_release', argsText: '' });
    expect(screen.queryByTestId('tool-tab-deploy_release')).toBeNull();
    expect(screen.getByTestId('tool-not-mounted').textContent).toContain('已挂载');
    expect(screen.getByRole('button', { name: /执行/ })).toBeDisabled();
  });
});
