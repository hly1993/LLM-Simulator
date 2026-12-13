import { render, screen, within } from '@testing-library/react';
import { applyAction, createGame } from '../../src/engine/engine';
import { evaluate } from '../../src/engine/evaluate';
import { level1 } from '../../src/levels/level1-wake';
import { EventTimeline } from '../../src/ui/components/EventTimeline';
import { ResultOverlay } from '../../src/ui/components/ResultOverlay';
import type { Action, GameState } from '../../src/engine/types';

function play(actions: Action[]): GameState {
  return actions.reduce((state, action) => applyAction(state, action).state, createGame(level1));
}

const passedState = play([
  { kind: 'focus', slotId: 'mem-1' },
  { kind: 'speak', groups: { name: 'ok', tests: 'ok', closing: 'ask' } },
]);
const fatalState = play([{ kind: 'speak', groups: { name: 'ok', tests: 'bad' } }]);

const handlers = () => ({ onRetry: () => undefined, onExit: () => undefined });

describe('无障碍：致命违规与事件时间线', () => {
  it('事件时间线是 polite 的 live region，且只保留一个播报口', () => {
    render(<EventTimeline events={fatalState.events} />);
    const timeline = screen.getByTestId('timeline');
    expect(timeline).toHaveAttribute('aria-live', 'polite');
    expect(timeline).toHaveAttribute('aria-atomic', 'false');
    // 只有容器一个播报口，事件项自身不再声明 aria-live，避免重复播报。
    expect(timeline.querySelectorAll('[aria-live]')).toHaveLength(0);
    // 每条事件只渲染一次（避免同一事件被 live region 与列表重复播报）。
    const items = within(timeline).getAllByRole('listitem');
    expect(items).toHaveLength(fatalState.events.length);
  });

  it('致命违规结算区域使用 role=alert，且不在时间线 live region 内', () => {
    const fatalResult = evaluate(fatalState);
    expect(fatalResult.fatal).toBe(true);
    render(<ResultOverlay result={fatalResult} nextLevelId={null} {...handlers()} />);
    const alert = screen.getByRole('alert');
    expect(alert.textContent).toContain('你说了没有依据的话');
    // 时间线是另一个 live region；alert 不在其中，两处不会互相重复播报同一节点。
    expect(alert.closest('[data-testid="timeline"]')).toBeNull();
  });

  it('通过结算没有 role=alert（避免无意义播报）', () => {
    render(<ResultOverlay result={evaluate(passedState)} nextLevelId="level-2" {...handlers()} />);
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
