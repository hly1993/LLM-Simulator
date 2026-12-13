import { fireEvent, render, screen } from '@testing-library/react';
import { ActionDeck } from '../../src/ui/components/ActionDeck';

describe('ActionDeck', () => {
  it('渲染 5 张卡且带数字键徽标 1..5', () => {
    render(<ActionDeck selected={null} disabled={{}} onSelect={() => undefined} />);
    const tabs = screen.getAllByRole('tab');
    expect(tabs).toHaveLength(5);
    ['1', '2', '3', '4', '5'].forEach((digit) => {
      expect(screen.getByText(digit)).toBeInTheDocument();
    });
  });

  it('点击卡片触发 onSelect 且选中态用 aria-selected 表达', () => {
    const onSelect = vi.fn();
    render(<ActionDeck selected="speak" disabled={{}} onSelect={onSelect} />);
    const speak = screen.getByRole('tab', { name: /说话/ });
    expect(speak).toHaveAttribute('aria-selected', 'true');
    fireEvent.click(screen.getByRole('tab', { name: /工具/ }));
    expect(onSelect).toHaveBeenCalledWith('tool');
  });

  it('禁用卡不可点击且显示原因', () => {
    const onSelect = vi.fn();
    render(
      <ActionDeck
        selected={null}
        disabled={{ tool: 'token 预算不够执行这个动作。' }}
        onSelect={onSelect}
      />,
    );
    const tool = screen.getByRole('tab', { name: /工具/ });
    expect(tool).toHaveAttribute('aria-disabled', 'true');
    expect(tool.textContent).toContain('token 预算不够');
    fireEvent.click(tool);
    expect(onSelect).not.toHaveBeenCalled();
  });
});
