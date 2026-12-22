import { fireEvent, render, screen } from '@testing-library/react';
import type { Mock } from 'vitest';
import type { HabitId } from '../../src/engine/types';
import { createGame } from '../../src/engine/engine';
import { buildDebrief } from '../../src/engine/debrief';
import { level1 } from '../../src/levels/level1-qa';
import { ResultOverlay } from '../../src/ui/components/ResultOverlay';
import { App } from '../../src/App';
import { SAVE_KEY } from '../../src/storage/keys';
import { renderGame } from './helpers';
import { closeConceptIfOpen, startMissionWithTools } from '../helpers/appHarness';

function debriefOf(state = createGame(level1)) {
  const result = state.result ?? {
    passed: false,
    fatal: false,
    fatalReason: 'objective_failed' as const,
    objectives: [],
    score: { success: 0, steps: 0, tokens: 0, safety: 0, trust: 0, optional: 0 },
    total: 0,
    stars: 0 as const,
    hallucinationCount: 0,
    efficiency: { steps: 0, tokens: 0 },
  };
  return buildDebrief(state, result);
}

function renderDebriefScreen(options: {
  previousHabit?: { label: string; promise: string; achieved: boolean } | null;
  committedHabitId?: null;
  onCommitHabit?: Mock<(id: HabitId | null) => void>;
} = {}) {
  const state = createGame(level1);
  const debrief = debriefOf(state);
  const onCommitHabit = options.onCommitHabit ?? vi.fn<(id: HabitId | null) => void>();
  render(
    <ResultOverlay
      result={{
        passed: false,
        fatal: false,
        fatalReason: 'objective_failed',
        objectives: [
          { id: 'O1', label: '目标', required: true, passed: false, detail: '未达成' },
        ],
        score: { success: 0, steps: 10, tokens: 5, safety: 8, trust: 4, optional: 0 },
        total: 27,
        stars: 0,
        hallucinationCount: 0,
        efficiency: { steps: 0, tokens: 0 },
      }}
      debrief={debrief}
      notes={level1.debriefNotes}
      nextLevelId={null}
      hasViolations
      previousHabit={options.previousHabit ?? null}
      committedHabitId={options.committedHabitId ?? null}
      onCommitHabit={onCommitHabit}
      onRetry={vi.fn()}
      onExit={vi.fn()}
    />,
  );
  fireEvent.click(screen.getByRole('tab', { name: '复盘' }));
  return { onCommitHabit, debrief };
}

describe('下次改一个习惯（A6）', () => {
  it('承诺候选 2–3 个，选择后写入；也可以跳过', () => {
    const { onCommitHabit } = renderDebriefScreen();
    const panel = screen.getByTestId('habit-commit');
    expect(panel.querySelectorAll('input[type="radio"]').length).toBeGreaterThanOrEqual(2);
    expect(panel.querySelectorAll('input[type="radio"]').length).toBeLessThanOrEqual(3);
    fireEvent.click(screen.getByRole('button', { name: '就这么改' }));
    expect(onCommitHabit).toHaveBeenCalledTimes(1);
    expect(typeof onCommitHabit.mock.calls[0]?.[0]).toBe('string');
  });

  it('这次不改 → 传 null；已承诺时显示已记下', () => {
    const first = renderDebriefScreen();
    fireEvent.click(screen.getByRole('button', { name: '这次不改' }));
    expect(first.onCommitHabit).toHaveBeenCalledWith(null);
  });

  it('下一局开场提醒与「上次承诺：做到 / 没做到」', () => {
    renderGame({
      habitReminder: { label: '先查后说', promise: '这一局，我先查再说。' },
    });
    expect(screen.getByTestId('habit-reminder')).toHaveTextContent('这一局，我先查再说');

    renderDebriefScreen({
      previousHabit: { label: '先查后说', promise: '这一局，我先查再说。', achieved: true },
    });
    expect(screen.getByText(/上次承诺：先查后说 — 做到/)).toBeInTheDocument();
  });

  it('承诺不改变分数：结算总分只来自结果对象', () => {
    renderDebriefScreen();
    expect(screen.getByTestId('result-total')).toHaveTextContent('总分 27');
  });
});

describe('F-02：同一结算里提交承诺后不再显示「上次承诺」', () => {
  function enterLevel(): void {
    fireEvent.click(screen.getByRole('button', { name: /开始主线任务/ }));
    closeConceptIfOpen();
    startMissionWithTools('all');
  }
  function submitNow(): void {
    fireEvent.click(screen.getByRole('button', { name: /提交 ▸/ }));
    fireEvent.click(screen.getByRole('button', { name: '确认提交' }));
  }

  it('提交习惯承诺当页不出现「上次承诺」；存档、下局提醒、下局结算仍正常', async () => {
    render(<App />);
    enterLevel();
    submitNow();
    expect(await screen.findByRole('dialog', { name: /交付/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: '复盘' }));
    const commit = await screen.findByRole('button', { name: '就这么改' });
    fireEvent.click(commit);

    expect(document.querySelector('.debrief__habit-check')).toBeNull();
    expect(screen.queryByText(/上次承诺/)).toBeNull();
    const raw = JSON.parse(window.localStorage.getItem(SAVE_KEY) ?? '{}') as {
      progress?: { habit?: { id?: string } | null };
    };
    expect(typeof raw.progress?.habit?.id).toBe('string');

    fireEvent.click(screen.getByRole('button', { name: '回大厅' }));
    fireEvent.click(await screen.findByRole('button', { name: /值班问答/ }));
    closeConceptIfOpen();
    startMissionWithTools('all');
    expect(await screen.findByTestId('habit-reminder')).toHaveTextContent('承诺：');

    submitNow();
    expect(await screen.findByRole('dialog', { name: /交付/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: '复盘' }));
    const nextGameLine = await screen.findByText(/上次承诺：/);
    expect(nextGameLine.textContent).toMatch(/上次承诺：.+ — (做到|没做到)/);
  });
});
