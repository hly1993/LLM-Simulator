import { fireEvent, render, screen } from '@testing-library/react';
import { LevelSelectScreen } from '../../src/ui/screens/LevelSelectScreen';
import { emptyProgress, recordResult } from '../../src/storage/progress';
import type { LevelResult } from '../../src/engine/types';

const NOW = '2026-12-14T00:00:00.000Z';

function result(overrides: Partial<LevelResult> = {}): LevelResult {
  return {
    passed: true,
    fatal: false,
    fatalReason: null,
    objectives: [],
    score: { success: 40, steps: 25, tokens: 10, safety: 12, trust: 8, optional: 5 },
    total: 92,
    stars: 3,
    hallucinationCount: 0,
    efficiency: { steps: 3, tokens: 120 },
    ...overrides,
  };
}

describe('LevelSelectScreen', () => {
  it('未解锁关卡禁用并显示锁态', () => {
    const onPick = vi.fn();
    render(
      <LevelSelectScreen
        progress={emptyProgress()}
        sandboxBest={0}
        onPick={onPick}
        onBack={() => undefined}
      />,
    );
    const locked = screen.getByRole('button', { name: /把纪要变成发布说明/ });
    expect(locked).toBeDisabled();
    expect(locked.textContent).toContain('锁');
    fireEvent.click(locked);
    expect(onPick).not.toHaveBeenCalled();
  });

  it('解锁后下一关可点', () => {
    const progress = recordResult(emptyProgress(), 'level-1', result(), NOW);
    const onPick = vi.fn();
    render(
      <LevelSelectScreen progress={progress} sandboxBest={0} onPick={onPick} onBack={() => undefined} />,
    );
    const next = screen.getByRole('button', { name: /把纪要变成发布说明/ });
    expect(next).not.toBeDisabled();
    fireEvent.click(next);
    expect(onPick).toHaveBeenCalledWith('level-2');
  });

  it('沙盒在第 3 关拿到 1 星后解锁', () => {
    const progress = recordResult(emptyProgress(), 'level-3', result({ stars: 1 }), NOW);
    render(
      <LevelSelectScreen progress={progress} sandboxBest={40} onPick={() => undefined} onBack={() => undefined} />,
    );
    const sandbox = screen.getByRole('button', { name: /无尽夜班/ });
    expect(sandbox).not.toBeDisabled();
    expect(sandbox.textContent).toContain('40');
  });

  it('展示最佳成绩星级', () => {
    const progress = recordResult(emptyProgress(), 'level-1', result(), NOW);
    render(
      <LevelSelectScreen progress={progress} sandboxBest={0} onPick={() => undefined} onBack={() => undefined} />,
    );
    expect(screen.getByTestId('best-level-1').textContent).toContain('★★★');
  });

  it('地图显示 6 个主线节点与 /6 通行计数', () => {
    render(
      <LevelSelectScreen
        progress={emptyProgress()}
        sandboxBest={0}
        onPick={() => undefined}
        onBack={() => undefined}
      />,
    );
    expect(screen.getByTestId('level-select')).toHaveTextContent('六个真实任务');
    expect(screen.getByTestId('level-select')).toHaveTextContent('CLEARANCE 1/6');
    expect(document.querySelectorAll('[data-node^="level-"]')).toHaveLength(6);
    const sixth = screen.getByRole('button', { name: /知识库/ });
    expect(sixth).toBeDisabled();
    expect(sixth.textContent).toContain('锁定');
  });

  it('第 5 关拿到 1 星后第 6 关解锁并可点', () => {
    let progress = emptyProgress();
    for (const id of ['level-1', 'level-2', 'level-3', 'level-4', 'level-5'] as const) {
      progress = recordResult(progress, id, result({ stars: 1 }), NOW);
    }
    const onPick = vi.fn();
    render(
      <LevelSelectScreen progress={progress} sandboxBest={0} onPick={onPick} onBack={() => undefined} />,
    );
    const sixth = screen.getByRole('button', { name: /知识库/ });
    expect(sixth).not.toBeDisabled();
    fireEvent.click(sixth);
    expect(onPick).toHaveBeenCalledWith('level-6');
  });
});


describe('挑战与短训入口', () => {
  it('今日挑战、专家关卡选择和四类短训都能触发', () => {
    const onDaily = vi.fn();
    const onExpert = vi.fn();
    const onDrill = vi.fn();
    render(
      <LevelSelectScreen
        progress={emptyProgress()}
        sandboxBest={0}
        onPick={vi.fn()}
        onBack={vi.fn()}
        onDaily={onDaily}
        onExpert={onExpert}
        onDrill={onDrill}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: '今日挑战' }));
    expect(onDaily).toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: '专家模式' }));
    expect(onExpert).toHaveBeenCalledWith('level-1');
    for (const scenario of ['stale', 'eviction', 'schema', 'untrusted'] as const) {
      fireEvent.click(screen.getByTestId(`drill-${scenario}`));
      expect(onDrill).toHaveBeenCalledWith(scenario);
    }
  });
});
