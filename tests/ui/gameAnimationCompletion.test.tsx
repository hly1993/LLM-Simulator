import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../../src/features/animation-series/ConceptEpisodePlayer', () => ({
  ConceptEpisodePlayer: ({ onEnd }: { onEnd?: () => void }) => (
    <button type="button" onClick={() => onEnd?.()}>
      模拟播完
    </button>
  ),
}));

vi.mock('../../src/features/llm-animation/LlmProcessAnimation', () => ({
  LlmProcessAnimation: ({ onEnd }: { onEnd?: () => void }) => (
    <button type="button" onClick={() => onEnd?.()}>
      模拟应用篇播完
    </button>
  ),
}));

import { GameAnimationModal } from '../../src/ui/components/GameAnimationModal';

describe('动画浮层只在播放结束时才算已看', () => {
  it('未播完关闭：onClose 不带 completed 标记', () => {
    const onClose = vi.fn();
    render(
      <GameAnimationModal
        unlockedCount={1}
        initialEpisodeId="attention"
        reduced={false}
        onClose={onClose}
      />,
    );
    fireEvent.click(screen.getByTestId('game-animation-close'));
    expect(onClose).toHaveBeenCalledWith('attention');
  });

  it('播完再关闭：onClose 带 completed=true', () => {
    const onClose = vi.fn();
    render(
      <GameAnimationModal
        unlockedCount={1}
        initialEpisodeId="attention"
        reduced={false}
        onClose={onClose}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: '模拟播完' }));
    fireEvent.click(screen.getByTestId('game-animation-close'));
    expect(onClose).toHaveBeenCalledWith('attention', true);
  });

  it('切集后旧的完成状态失效', () => {
    const onClose = vi.fn();
    render(
      <GameAnimationModal
        unlockedCount={2}
        initialEpisodeId="attention"
        reduced={false}
        onClose={onClose}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: '模拟播完' }));
    fireEvent.click(screen.getByTestId('game-animation-episode-self-attention'));
    fireEvent.click(screen.getByTestId('game-animation-close'));
    expect(onClose).toHaveBeenCalledWith('self-attention');
  });
});
