import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { BadgeStrip } from '../../src/ui/components/BadgeStrip';
import type { BadgeState } from '../../src/engine/types';
import { advanceTimersByTime, renderGame } from './helpers';

let user: ReturnType<typeof userEvent.setup>;
beforeEach(() => {
  vi.useFakeTimers();
  user = userEvent.setup({ delay: null });
});
afterEach(() => {
  vi.useRealTimers();
});

describe('习惯徽章 UI（A4）', () => {
  it('渲染 8 格，开局所有徽章均为未达成（不白送「窗口干净」）', () => {
    renderGame();
    const strip = screen.getByTestId('badges');
    expect(within(strip).getAllByLabelText(/徽章：/)).toHaveLength(8);
    expect(screen.getByTestId('badge-clean-context')).toHaveAttribute('data-state', 'locked');
    expect(screen.getByTestId('badge-look-before-speak')).toHaveAttribute('data-state', 'locked');
    expect(screen.getByLabelText(/徽章：先查后说（未达成）/)).toBeInTheDocument();
  });

  it('挂载时已成立的徽章不会立刻播报「获得徽章」', () => {
    const badges: BadgeState[] = [
      { id: 'clean-context', earnedAtStep: 0, lostAtStep: null, reason: '窗口干净' },
    ];
    render(<BadgeStrip badges={badges} />);
    expect(screen.getByTestId('badges').textContent).not.toContain('获得徽章');
  });

  it('先聚焦再说话 → 获得「先查后说」并 aria-live 播报', async () => {
    renderGame();
    fireEvent.click(screen.getByTestId('slot-usr-1'));
    fireEvent.click(screen.getByTestId('focus-execute'));
    fireEvent.click(document.getElementById('action-tab-speak')!);
    await user.type(screen.getByLabelText(/对用户说话/), '我去查一下{Enter}');
    advanceTimersByTime(600);
    expect(screen.getByTestId('badge-look-before-speak')).toHaveAttribute('data-state', 'earned');
    expect(screen.getByTestId('badges').textContent).toContain('获得徽章');
  });

  it('开局第一句就没依据 → 「零幻觉」不成立、可读原因', async () => {
    renderGame();
    await user.type(screen.getByLabelText(/对用户说话/), '灰度比例是 20%。{Enter}');
    advanceTimersByTime(600);
    const badge = screen.getByTestId('badge-zero-hallucination');
    expect(badge).toHaveAttribute('data-state', 'locked');
    expect(badge.getAttribute('title')).toContain('无依据');
    expect(screen.getByLabelText(/徽章：零幻觉（未达成）/)).toBeInTheDocument();
  });
});
