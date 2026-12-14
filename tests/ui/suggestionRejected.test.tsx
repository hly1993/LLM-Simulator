import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { SuggestionBar } from '../../src/ui/components/SuggestionBar';

const rejected = [
  { id: 'bad-1', text: '我编的那个事实成立。', factIds: ['owner.other'] },
];

describe('被拒建议（F-05，规格 §12.5）', () => {
  it('详细模式展示被拒建议文本与原因；紧凑模式隐藏', () => {
    const { rerender } = render(
      <SuggestionBar
        suggestions={[]}
        rejected={rejected}
        detailMode
        status="ready"
        source="script"
        onDismiss={vi.fn()}
      />,
    );
    const box = screen.getByTestId('suggestions-rejected');
    expect(box).toHaveTextContent('我编的那个事实成立。');
    expect(box).toHaveTextContent('原因：未命中任何已接地事实');
    expect(screen.getByTestId('rejected-suggestion-bad-1')).toBeInTheDocument();

    rerender(
      <SuggestionBar
        suggestions={[]}
        rejected={rejected}
        detailMode={false}
        status="ready"
        source="script"
        onDismiss={vi.fn()}
      />,
    );
    expect(screen.queryByTestId('suggestions-rejected')).toBeNull();
  });
});
