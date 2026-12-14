import { render, screen } from '@testing-library/react';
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
