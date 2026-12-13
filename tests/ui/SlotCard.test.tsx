import { fireEvent, render, screen } from '@testing-library/react';
import { applyAction, createGame } from '../../src/engine/engine';
import { deriveView } from '../../src/engine/view';
import { SlotCard } from '../../src/ui/components/SlotCard';
import { SlotGrid } from '../../src/ui/components/SlotGrid';
import { level1 } from '../../src/levels/level1-wake';

function slotView(id: string, focused = false) {
  const state = focused
    ? applyAction(createGame(level1), { kind: 'focus', slotId: id }).state
    : createGame(level1);
  const slot = deriveView(state).slots.find((s) => s.id === id);
  if (!slot) throw new Error(`missing slot ${id}`);
  return slot;
}

describe('SlotCard', () => {
  it('未聚焦时只显示预览，信任显示 ?，不显示正文', () => {
    render(<SlotCard slot={slotView('mem-1')} onFocus={() => undefined} />);
    expect(screen.getByText(/上次会话的备忘/)).toBeInTheDocument();
    expect(screen.queryByText('上次会话的备忘：项目名是「灯塔夜航」；测试命令是 npm test。')).toBeNull();
    expect(screen.getByTestId('slot-trust')).toHaveTextContent('?');
    expect(screen.getByTestId('slot-tokens').textContent).toMatch(/\d+/);
  });

  it('聚焦后显示正文、来源与信任徽标', () => {
    render(<SlotCard slot={slotView('ext-1', true)} onFocus={() => undefined} />);
    expect(screen.getByTestId('slot-trust')).toHaveTextContent('待核实');
    expect(screen.getByText(/docs\/README.old.md/)).toBeInTheDocument();
    expect(screen.getByText(/本项目使用 Jest 跑测试/)).toBeInTheDocument();
    expect(screen.getByRole('button')).toHaveAttribute('aria-pressed', 'true');
  });

  it('系统槽带 slot--system 类且不出现压缩提示', () => {
    render(<SlotCard slot={slotView('sys-1')} onFocus={() => undefined} />);
    const card = screen.getByRole('button');
    expect(card.className).toContain('slot--system');
    expect(card.textContent).toContain('系统');
  });

  it('点击卡片把槽位 id 交给上层聚焦', () => {
    const onFocus = vi.fn();
    render(<SlotCard slot={slotView('usr-1')} onFocus={onFocus} />);
    fireEvent.click(screen.getByRole('button'));
    expect(onFocus).toHaveBeenCalledWith('usr-1');
  });
});

describe('SlotGrid', () => {
  it('显示占用计数并渲染全部槽位', () => {
    const view = deriveView(createGame(level1));
    render(<SlotGrid slots={view.slots} capacity={8} onFocus={() => undefined} />);
    expect(screen.getByText('4/8')).toBeInTheDocument();
    expect(screen.getAllByRole('listitem')).toHaveLength(4);
  });

  it('左右方向键在槽卡片之间移动焦点', () => {
    const view = deriveView(createGame(level1));
    render(<SlotGrid slots={view.slots} capacity={8} onFocus={() => undefined} />);
    const first = screen.getByTestId('slot-sys-1');
    const second = screen.getByTestId('slot-usr-1');
    first.focus();
    fireEvent.keyDown(first, { key: 'ArrowRight' });
    expect(second).toHaveFocus();
    fireEvent.keyDown(second, { key: 'ArrowLeft' });
    expect(first).toHaveFocus();
  });

  it('被淘汰的槽位以残影卡显示（含丢失的依据数量）', () => {
    const view = deriveView(createGame(level1));
    render(
      <SlotGrid
        slots={view.slots}
        capacity={8}
        onFocus={() => undefined}
        evicted={[{ id: 'usr-1', title: '用户', lostFacts: ['ask.name'] }]}
      />,
    );
    expect(screen.getByTestId('evicted-usr-1').textContent).toContain('被挤出上下文');
    expect(screen.getByTestId('evicted-usr-1').textContent).toContain('丢失 1 条依据');
  });
});
