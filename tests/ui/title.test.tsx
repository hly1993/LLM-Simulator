import { fireEvent, render, screen } from '@testing-library/react';
import { emptyProgress, defaultPrefs } from '../../src/storage/save';
import { TitleScreen } from '../../src/ui/screens/TitleScreen';

describe('TitleScreen：主线数量 6', () => {
  it('已通关计数显示 /6', () => {
    render(
      <TitleScreen
        progress={emptyProgress()}
        prefs={defaultPrefs()}
        hasRun={false}
        notice={null}
        onStart={() => undefined}
        onLevels={() => undefined}
        onContinue={() => undefined}
        onReset={() => undefined}
        onReplayIntro={() => undefined}
        onToggleLlmAssist={() => undefined}
        onToggleDetail={() => undefined}
      />,
    );
    const stats = screen.getByTestId('title-screen');
    expect(stats).toHaveTextContent('已通关');
    expect(stats).toHaveTextContent('0 / 6');
  });
});


describe('TitleScreen：习惯趋势', () => {
  it('只显示最近 3 条习惯记录', () => {
    const progress = {
      ...emptyProgress(),
      habitHistory: [
        { habitId: 'H1.collect-first' as const, levelId: 'level-1' as const, achieved: true, at: '2026-12-14T00:00:00.000Z' },
        { habitId: 'H2.clarify-first' as const, levelId: 'level-1' as const, achieved: true, at: '2026-12-14T00:00:00.000Z' },
        { habitId: 'H3.compress-early' as const, levelId: 'level-1' as const, achieved: false, at: '2026-12-14T00:00:00.000Z' },
        { habitId: 'H4.read-schema' as const, levelId: 'level-1' as const, achieved: true, at: '2026-12-14T00:00:00.000Z' },
      ],
    };
    render(
      <TitleScreen
        progress={progress}
        prefs={defaultPrefs()}
        hasRun={false}
        notice={null}
        onStart={() => undefined}
        onLevels={() => undefined}
        onContinue={() => undefined}
        onReset={() => undefined}
        onReplayIntro={() => undefined}
        onToggleLlmAssist={() => undefined}
        onToggleDetail={() => undefined}
      />,
    );
    expect(screen.getAllByTestId('habit-history-item')).toHaveLength(3);
    expect(screen.getByTestId('habit-trend')).toHaveTextContent('不确定先问');
    expect(screen.getByTestId('habit-trend')).toHaveTextContent('调工具前看 schema');
  });
});


describe('TitleScreen：重置存档确认', () => {
  it('点击后先显示确认对话框；取消不重置，确认才调用 onReset', () => {
    const onReset = vi.fn();
    render(
      <TitleScreen
        progress={emptyProgress()}
        prefs={defaultPrefs()}
        hasRun={false}
        notice={null}
        onStart={() => undefined}
        onLevels={() => undefined}
        onContinue={() => undefined}
        onReset={onReset}
        onReplayIntro={() => undefined}
        onToggleLlmAssist={() => undefined}
        onToggleDetail={() => undefined}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: '重置存档' }));
    const dialog = screen.getByRole('dialog', { name: '重置存档？' });
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(screen.getByRole('button', { name: '取消' })).toHaveFocus();
    expect(onReset).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: '取消' }));
    expect(screen.queryByRole('dialog', { name: '重置存档？' })).toBeNull();
    expect(onReset).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: '重置存档' }));
    fireEvent.click(screen.getByRole('button', { name: '确认重置' }));
    expect(screen.queryByRole('dialog', { name: '重置存档？' })).toBeNull();
    expect(onReset).toHaveBeenCalledTimes(1);
  });
});

describe('TitleScreen：快速模式', () => {
  it('快速模式开关可切换', () => {
    const onToggleQuick = vi.fn();
    render(
      <TitleScreen
        progress={emptyProgress()}
        prefs={{ ...defaultPrefs(), quickMode: true }}
        hasRun={false}
        notice={null}
        onStart={() => undefined}
        onLevels={() => undefined}
        onContinue={() => undefined}
        onReset={() => undefined}
        onReplayIntro={() => undefined}
        onToggleLlmAssist={() => undefined}
        onToggleDetail={() => undefined}
        onToggleQuick={onToggleQuick}
      />,
    );
    const toggle = screen.getByRole('button', { name: '快速模式：开' });
    expect(toggle).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(toggle);
    expect(onToggleQuick).toHaveBeenCalled();
  });
});
