import { render, screen } from '@testing-library/react';
import type { SlotView } from '../../src/engine/view';
import { SlotCard } from '../../src/ui/components/SlotCard';

function slotView(overrides: Partial<SlotView> = {}): SlotView {
  return {
    id: 'mem-1',
    source: 'memory',
    system: false,
    tokens: 10,
    title: '旧记忆',
    preview: '预览',
    body: null,
    trust: 'unknown',
    from: null,
    focused: false,
    stale: false,
    factLabels: [],
    ...overrides,
  };
}

describe('SlotCard（v2）', () => {
  it('未聚焦：遮蔽信任与正文', () => {
    render(<SlotCard slot={slotView()} onFocus={() => undefined} />);
    expect(screen.getByTestId('slot-trust')).toHaveTextContent('?');
    expect(screen.queryByText('正文')).toBeNull();
  });

  it('聚焦：揭示信任、正文与来源', () => {
    render(
      <SlotCard
        slot={slotView({ focused: true, trust: 'untrusted', body: '正文', from: 'mail@evil.example' })}
        onFocus={() => undefined}
      />,
    );
    expect(screen.getByTestId('slot-trust')).toHaveTextContent('不可信');
    expect(screen.getByText('正文')).toBeInTheDocument();
    expect(screen.getByText(/mail@evil.example/)).toBeInTheDocument();
  });

  it('过期槽：40% 透明 +「已过期」角标 + aria-label', () => {
    render(<SlotCard slot={slotView({ stale: true })} onFocus={() => undefined} />);
    const card = screen.getByTestId('slot-mem-1');
    expect(card).toHaveAttribute('data-stale', 'true');
    expect(card).toHaveTextContent('已过期');
    expect(card.getAttribute('aria-label')).toContain('已过期');
    expect(card.className).toContain('slot--stale');
  });
});
