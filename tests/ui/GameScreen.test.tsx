import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { App } from '../../src/App';
import { applyAction, createGame } from '../../src/engine/engine';
import { level1 } from '../../src/levels/level1-qa';
import { habitById } from '../../src/levels/habits';
import { serializeRun } from '../../src/storage/save';
import {
  NOW,
  allUnlockedProgress,
  openLevelSelect,
  readSave,
  seedSave,
  startCurrentPrep,
  submitViaUi,
} from '../helpers/appHarness';
import { groundedL1State, renderGame } from './helpers';

describe('GameScreen（工作台容器）', () => {
  it('先进入准备阶段（不建局/不写 run），开始任务后三栏 + 聊天 + 输入 + 效果窗口齐备', () => {
    renderGame({ autoStart: false });
    const root = screen.getByTestId('workbench');
    expect(root).toHaveAttribute('data-phase', 'prep');
    expect(screen.getByTestId('prep-phase')).toBeInTheDocument();
    expect(screen.getByTestId('prep-locked-input')).toBeInTheDocument();
    expect(screen.getByTestId('pipeline-rail')).toBeInTheDocument();
    expect(screen.getByTestId('prep-brief')).toBeInTheDocument();
    expect(screen.getByTestId('chat')).toBeInTheDocument();
    expect(screen.getByTestId('start-mission')).toBeEnabled();
    expect(screen.queryByTestId('composer-input')).toBeNull();
    expect(screen.queryByTestId('effect-window')).toBeNull();

    fireEvent.click(screen.getByTestId('start-mission'));
    expect(screen.getByTestId('workbench')).toHaveAttribute('data-phase', 'playing');
    expect(screen.getByTestId('pipeline-rail')).toBeInTheDocument();
    expect(screen.getByTestId('chat')).toBeInTheDocument();
    expect(screen.getByTestId('effect-window')).toHaveTextContent('之前 → 之后');
    expect(screen.getByTestId('footer')).toBeInTheDocument();
    expect(screen.getByTestId('attribute-bar')).toBeInTheDocument();
    expect(screen.getByTestId('input-dock')).toBeInTheDocument();
    expect(screen.getByTestId('resource-bar')).toHaveTextContent('0/8');
  });

  it('概念卡首次强制出现，点「开始」后关闭并记录', async () => {
    const { props } = renderGame({ forcedConcept: true, autoStart: false });
    const dialog = screen.getByRole('dialog', { name: /接地/ });
    expect(dialog.tagName).toBe('DIALOG');
    expect(dialog).toHaveAttribute('open');
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(screen.getByRole('button', { name: '开始' })).toHaveFocus();
    await userEvent.click(screen.getByRole('button', { name: '开始' }));
    expect(screen.queryByTestId('concept-card')).toBeNull();
    expect(props.onConceptSeen).toHaveBeenCalled();
  });

  it('提交需二次确认，结算弹层打开并回调 onResult', async () => {
    const { onResult } = renderGame();
    await userEvent.click(screen.getByRole('button', { name: /提交 ▸/ }));
    expect(screen.getByTestId('submit-hint')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: '确认提交' }));
    expect(await screen.findByRole('dialog', { name: /交付/ })).toBeInTheDocument();
    expect(onResult).toHaveBeenCalled();
  });

  it('能从存档状态继续（初始 state 生效，直接进入运行阶段）', () => {
    const state = applyAction(createGame(level1), {
      kind: 'think',
      target: { topic: 'plan' },
    }).state;
    renderGame({ initialState: state });
    expect(screen.getByTestId('workbench')).toHaveAttribute('data-phase', 'playing');
    expect(screen.getByTestId('resource-bar')).toHaveTextContent('1/8');
  });

  it('沙盒信息条与「无尽夜班」轮次', () => {
    renderGame({ sandbox: { round: 0, runScore: 0, best: 88, status: 'active' } });
    expect(screen.getByTestId('sandbox-note')).toHaveTextContent(/第 1 轮/);
  });

  it('没有 LLM 客户端时输入建议仍可用（确定性本地候选）', async () => {
    renderGame({ client: null, llmAssist: false });
    const suggestions = await screen.findByTestId('suggestions');
    expect(suggestions.textContent).toContain('本地候选');
  });
});

describe('专家模式', () => {
  it('显示模式标签、不再压 6 格上下文并禁用撤回', () => {
    renderGame({ expertMode: true, modeLabel: '专家 · 无建议 / 禁撤回' });
    expect(screen.getByTestId('mode-label')).toHaveTextContent('专家 · 无建议 / 禁撤回');
    expect(screen.getByTestId('mode-label')).not.toHaveTextContent('6 格');
    // 玩家属性容量 10 起步；占用 = 初始槽 4 + 挂载工具 2。
    expect(screen.getByTestId('slot-count')).toHaveTextContent('/10');
    expect(screen.getByTestId('slot-count')).toHaveTextContent('6/10');
    expect(screen.getByTestId('undo-button')).toBeDisabled();
  });

  it('“无建议”标签下隐藏所有建议入口', async () => {
    renderGame({
      expertMode: true,
      llmAssist: true,
      client: null,
      modeLabel: '专家 · 无建议 / 禁撤回',
    });
    expect(screen.getByTestId('mode-label')).toHaveTextContent('无建议');
    expect(screen.queryByTestId('suggestions')).toBeNull();
    expect(screen.queryByRole('button', { name: '采纳' })).toBeNull();
    expect(screen.queryByRole('button', { name: '换一批' })).toBeNull();
    expect(screen.queryByRole('button', { name: /忽略建议/ })).toBeNull();
    expect(screen.getByLabelText(/对用户说话/)).toBeInTheDocument();
  });

  it('非专家模式仍展示离线本地候选建议（回归对照）', async () => {
    renderGame({
      expertMode: false,
      llmAssist: false,
      client: null,
      initialState: groundedL1State(),
    });
    expect(await screen.findByTestId('suggestions')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: '采纳' }).length).toBeGreaterThan(0);
  });
});

describe('快速模式与减少动效根节点标记', () => {
  it('reduceMotion 或 quickMode 时根节点同步 data-reduce-motion=true', () => {
    const reduced = renderGame({ reduceMotion: true });
    expect(document.querySelector('.game-layout')).toHaveAttribute('data-reduce-motion', 'true');
    reduced.renderResult.unmount();
    const quick = renderGame({ reduceMotion: false, quickMode: true });
    expect(document.querySelector('.game-layout')).toHaveAttribute('data-reduce-motion', 'true');
    expect(quick.renderResult.container.querySelector('.delta--animate')).toBeNull();
    quick.renderResult.unmount();
    renderGame({ reduceMotion: false, quickMode: false });
    expect(document.querySelector('.game-layout')).toHaveAttribute('data-reduce-motion', 'false');
  });
});

describe('App 级：非标准模式保留主线 run', () => {
  it('预置主线 run 后进入并退出专家与短训，save.run 与进入前完全一致', async () => {
    const mainlineState = applyAction(createGame(level1), {
      kind: 'think',
      target: { topic: 'plan' },
    }).state;
    const before = seedSave({
      progress: allUnlockedProgress({ seenConceptCards: ['level-1'] }),
      run: serializeRun(mainlineState, NOW),
    });
    render(<App />);
    openLevelSelect();

    fireEvent.click(screen.getByRole('button', { name: '专家模式' }));
    expect(screen.getByTestId('mode-label')).toHaveTextContent(/专家/);
    startCurrentPrep('all');
    submitViaUi();
    expect(await screen.findByTestId('mission-debrief')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '回大厅' }));
    await screen.findByTestId('level-select');
    expect(readSave().run).toEqual(before.run);
    expect(readSave().profile).toEqual(before.profile);
    expect(readSave().progress.best).toEqual(before.progress.best);

    fireEvent.click(screen.getByTestId('drill-eviction'));
    expect(screen.getByTestId('mode-label')).toHaveTextContent(/短训/);
    startCurrentPrep('all');
    submitViaUi();
    expect(await screen.findByTestId('mission-debrief')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '回大厅' }));
    await screen.findByTestId('level-select');
    expect(readSave().run).toEqual(before.run);
    expect(readSave().profile).toEqual(before.profile);
    expect(readSave().progress.best).toEqual(before.progress.best);
  });
});

describe('App 级：主线重试同步 habitAtStart', () => {
  it('结算提交新习惯→重试后提醒与上次承诺显示新习惯，下一局 habitHistory 记录一致', async () => {
    const OLD_HABIT = 'H7.reject-untrusted' as const;
    seedSave({
      progress: allUnlockedProgress({
        // 旧承诺来自另一关：本关结算面板仍可提交新习惯（committedHabitId 按关卡作用域）。
        habit: { id: OLD_HABIT, levelId: 'level-2', at: NOW },
        seenConceptCards: ['level-1'],
        habitHistory: [],
      }),
    });
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /开始主线任务/ }));
    startCurrentPrep('all');
    submitViaUi();
    expect(await screen.findByTestId('mission-debrief')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: '复盘' }));
    fireEvent.click(screen.getByRole('button', { name: '就这么改' }));
    const committed = readSave().progress.habit;
    expect(committed).not.toBeNull();
    expect(committed?.id).not.toBe(OLD_HABIT);
    const newHabit = habitById(committed!.id);
    expect(newHabit).not.toBeNull();
    if (!newHabit || !committed) return;

    fireEvent.click(screen.getByRole('button', { name: '重试' }));
    // 重试回到准备阶段；重新挂载后开始任务。
    expect(await screen.findByTestId('workbench')).toHaveAttribute('data-phase', 'prep');
    startCurrentPrep('all');
    expect(await screen.findByTestId('habit-reminder')).toHaveTextContent(
      `承诺：${newHabit.promise}`,
    );

    submitViaUi();
    expect(await screen.findByTestId('mission-debrief')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: '复盘' }));
    expect(screen.getByText(/上次承诺：/)).toHaveTextContent(
      `上次承诺：${newHabit.label}`,
    );
    fireEvent.click(screen.getByRole('button', { name: '回大厅' }));
    await screen.findByTestId('level-select');

    const history = readSave().progress.habitHistory;
    expect(history.length).toBeGreaterThanOrEqual(2);
    expect(history[0]).toMatchObject({ habitId: OLD_HABIT, levelId: 'level-2' });
    expect(history[history.length - 1]).toMatchObject({
      habitId: committed.id,
      levelId: 'level-1',
    });
    expect(readSave().progress.habit?.id).toBe(committed.id);
  });
});
