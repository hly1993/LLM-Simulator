import { fireEvent, render, screen } from '@testing-library/react';
import { GameScreen } from '../../src/ui/screens/GameScreen';
import { level1 } from '../../src/levels/level1-wake';

function renderGame() {
  const onExit = vi.fn();
  const onResult = vi.fn();
  const utils = render(<GameScreen level={level1} onExit={onExit} onResult={onResult} />);
  return { ...utils, onExit, onResult };
}

describe('GameScreen', () => {
  it('渲染三列与底部四个区域', () => {
    renderGame();
    expect(screen.getByTestId('pipeline-rail')).toBeInTheDocument();
    expect(screen.getByTestId('console')).toBeInTheDocument();
    expect(screen.getByTestId('brief')).toBeInTheDocument();
    expect(screen.getByTestId('footer')).toBeInTheDocument();
    expect(screen.getByTestId('viewport-warning')).toBeInTheDocument();
  });

  it('顶栏显示关卡名与步骤 n/max', () => {
    renderGame();
    expect(screen.getByText('唤醒')).toBeInTheDocument();
    expect(screen.getByText(/步骤 0\/8/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /提交/ })).toBeInTheDocument();
  });

  it('1024px 断点类名由 matchMedia 控制', () => {
    const original = window.matchMedia;
    window.matchMedia = ((query: string) => ({
      matches: true,
      media: query,
      onchange: null,
      addListener: () => undefined,
      removeListener: () => undefined,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia;
    const { container } = renderGame();
    expect(container.querySelector('.game-layout')?.className).toContain('game-layout--compact');
    window.matchMedia = original;
  });

  it('槽卡片 aria-pressed 反映聚焦态，资源变化有 aria-live', () => {
    renderGame();
    const slot = screen.getByTestId('slot-mem-1');
    expect(slot).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(slot);
    expect(screen.getByTestId('slot-mem-1')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('resource-bar')).toHaveAttribute('aria-live', 'polite');
  });

  it('执行动作后步骤与时间线更新', () => {
    renderGame();
    fireEvent.click(screen.getByRole('tab', { name: /思考/ }));
    fireEvent.click(screen.getByRole('button', { name: /执行/ }));
    expect(screen.getByText(/步骤 1\/8/)).toBeInTheDocument();
    expect(screen.getByTestId('timeline').textContent).toContain('步骤 1');
  });

  it('提交后弹出结算弹层并回调 onResult', () => {
    const { onResult } = renderGame();
    fireEvent.click(screen.getByRole('button', { name: /提交/ }));
    fireEvent.click(screen.getByRole('button', { name: /确认提交/ }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(onResult).toHaveBeenCalledTimes(1);
  });

  it('提供教学目标提示', () => {
    renderGame();
    expect(screen.getByTestId('tutorial-hint').textContent).toContain('聚焦');
  });
});
