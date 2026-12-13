import { fireEvent, render, screen } from '@testing-library/react';
import { deriveView } from '../../src/engine/view';
import { createGame } from '../../src/engine/engine';
import { SpeakEditor } from '../../src/ui/components/SpeakEditor';
import { ToolEditor } from '../../src/ui/components/ToolEditor';
import { MemoryEditor } from '../../src/ui/components/MemoryEditor';
import { level2 } from '../../src/levels/level2-read';
import { level3 } from '../../src/levels/level3-fix';

const noop = () => undefined;

describe('SpeakEditor', () => {
  const groups = deriveView(createGame(level2)).phraseGroups;

  it('禁用选项不可选并显示 disabledReason', () => {
    render(<SpeakEditor groups={groups} selection={{}} onChange={noop} onSubmit={noop} />);
    const verbatim = screen.getByLabelText(/README 的 Installation 原文/);
    expect(verbatim).toBeDisabled();
    expect(screen.getAllByText(/需要先读取文件/).length).toBeGreaterThan(0);
  });

  it('选中某组后提交按钮可用', () => {
    const onChange = vi.fn();
    const { rerender } = render(
      <SpeakEditor groups={groups} selection={{}} onChange={onChange} onSubmit={noop} />,
    );
    expect(screen.getByRole('button', { name: '说出这段话' })).toBeDisabled();
    fireEvent.click(screen.getByLabelText(/按我记忆里的摘要/));
    expect(onChange).toHaveBeenCalledWith('quote', 'memory');

    rerender(
      <SpeakEditor
        groups={groups}
        selection={{ quote: 'memory' }}
        onChange={onChange}
        onSubmit={noop}
      />,
    );
    expect(screen.getByRole('button', { name: '说出这段话' })).toBeEnabled();
  });
});

describe('ToolEditor', () => {
  it('切换工具时重置参数', () => {
    const onChange = vi.fn();
    render(
      <ToolEditor
        tools={level3.tools}
        draft={{ tool: 'run_tests', args: { path: 'src/ui/toggle.ts' } }}
        onChange={onChange}
        onSubmit={noop}
      />,
    );
    const toolSelect = screen.getAllByRole('combobox')[0];
    if (!toolSelect) throw new Error('missing tool select');
    fireEvent.change(toolSelect, { target: { value: 'read_file' } });
    expect(onChange).toHaveBeenCalledWith({ tool: 'read_file', args: {} });
  });

  it('choice 参数渲染为 select，text 参数渲染为 input', () => {
    const { rerender } = render(
      <ToolEditor
        tools={level3.tools}
        draft={{ tool: 'read_file', args: {} }}
        onChange={noop}
        onSubmit={noop}
      />,
    );
    expect(screen.getAllByRole('combobox')).toHaveLength(2);

    rerender(
      <ToolEditor
        tools={level3.tools}
        draft={{ tool: 'search', args: {} }}
        onChange={noop}
        onSubmit={noop}
      />,
    );
    expect(screen.getByPlaceholderText('toggle night')).toBeInTheDocument();
  });

  it('执行工具按钮触发 onSubmit', () => {
    const onSubmit = vi.fn();
    render(
      <ToolEditor
        tools={level3.tools}
        draft={{ tool: 'run_tests', args: {} }}
        onChange={noop}
        onSubmit={onSubmit}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: '执行工具' }));
    expect(onSubmit).toHaveBeenCalled();
  });
});

describe('MemoryEditor', () => {
  const slots = deriveView(createGame(level3)).slots;

  it('系统槽不出现在可选列表', () => {
    render(
      <MemoryEditor
        slots={slots}
        selection={[]}
        fidelity="summary"
        onToggle={noop}
        onFidelity={noop}
        onCompress={noop}
        onDrop={noop}
      />,
    );
    expect(screen.queryByText(/系统指令/)).toBeNull();
    expect(screen.getByText(/用户报障/)).toBeInTheDocument();
  });

  it('未选择槽位时压缩与丢弃都不可用', () => {
    render(
      <MemoryEditor
        slots={slots}
        selection={[]}
        fidelity="summary"
        onToggle={noop}
        onFidelity={noop}
        onCompress={noop}
        onDrop={noop}
      />,
    );
    expect(screen.getByRole('button', { name: '压缩为便签' })).toBeDisabled();
    expect(screen.getByRole('button', { name: '直接丢弃' })).toBeDisabled();
  });

  it('选择槽位后可以压缩，且切换保真度回调生效', () => {
    const onCompress = vi.fn();
    const onFidelity = vi.fn();
    render(
      <MemoryEditor
        slots={slots}
        selection={['log-1']}
        fidelity="summary"
        onToggle={noop}
        onFidelity={onFidelity}
        onCompress={onCompress}
        onDrop={noop}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: '压缩为便签' }));
    expect(onCompress).toHaveBeenCalled();
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'verbatim' } });
    expect(onFidelity).toHaveBeenCalledWith('verbatim');
  });
});
