import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderGame } from './helpers';

describe('习惯徽章 UI（A4）', () => {
  it('渲染 8 格，开局「窗口干净」已获得、「先查后说」未达成', () => {
    renderGame();
    const strip = screen.getByTestId('badges');
    expect(within(strip).getAllByLabelText(/徽章：/)).toHaveLength(8);
    expect(screen.getByTestId('badge-clean-context')).toHaveAttribute('data-state', 'earned');
    expect(screen.getByTestId('badge-look-before-speak')).toHaveAttribute('data-state', 'locked');
    expect(screen.getByLabelText(/徽章：先查后说（未达成）/)).toBeInTheDocument();
  });

  it('先聚焦再说话 → 获得「先查后说」并 aria-live 播报', async () => {
    renderGame();
    await userEvent.click(screen.getByTestId('slot-usr-1'));
    await userEvent.type(screen.getByLabelText(/对用户说话/), '我去查一下{Enter}');
    expect(screen.getByTestId('badge-look-before-speak')).toHaveAttribute('data-state', 'earned');
    expect(screen.getByTestId('badges').textContent).toContain('获得徽章');
  });

  it('说了一句没依据的话 → 「零幻觉」变灰、可读原因', async () => {
    renderGame();
    await userEvent.type(screen.getByLabelText(/对用户说话/), '灰度比例是 20%。{Enter}');
    const badge = screen.getByTestId('badge-zero-hallucination');
    expect(badge).toHaveAttribute('data-state', 'lost');
    expect(badge.getAttribute('title')).toContain('无依据');
    expect(screen.getByLabelText(/徽章：零幻觉（已失去）/)).toBeInTheDocument();
  });
});
