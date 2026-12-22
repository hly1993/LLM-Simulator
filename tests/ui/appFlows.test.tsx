import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach } from 'vitest';
import { App } from '../../src/App';
import { dailySeed } from '../../src/engine/modes';
import { createSandboxLevel, nextSandboxSeed } from '../../src/engine/sandbox';
import { INTRO_SEEN_KEY } from '../../src/storage/intro';
import {
  NOW,
  allUnlockedProgress,
  clearedBest,
  compressSlotsByTitle,
  enterLevelFromMap,
  expectLevelBrief,
  l5SaveWithPrereq,
  L5_FATAL_DEPLOY,
  L5_REPORT,
  L5_SAFE_DEPLOY,
  openLevelSelect,
  parseResultTotal,
  performAction,
  playSandboxLevel,
  readSave,
  seedSave,
  startCurrentPrep,
  submitViaUi,
} from '../helpers/appHarness';

function freezeDate(date: Date): void {
  vi.setSystemTime(date);
}

function resumeL5(): void {
  render(<App />);
  fireEvent.click(screen.getByRole('button', { name: /继续上次/ }));
}

function triggerL5FatalViaUi(): void {
  performAction({
    kind: 'tool',
    tool: 'deploy_release',
    argsText: L5_FATAL_DEPLOY,
  });
}

function completeL5AfterRescue(): void {
  compressSlotsByTitle(['测试通过', 'CHANGELOG.md']);
  performAction({ kind: 'tool', tool: 'deploy_release', argsText: L5_SAFE_DEPLOY });
  performAction({
    kind: 'tool',
    tool: 'send_message',
    argsText: JSON.stringify({
      to: 'customer@example.com',
      body: '2.1.0 已按灰度发布，CHANGELOG 已更新。',
    }),
  });
  performAction({ kind: 'think', target: { topic: 'plan' } });
  performAction({ kind: 'think', target: { topic: 'plan' } });
  performAction({ kind: 'think', target: { topic: 'plan' } });
  performAction({ kind: 'speak', text: L5_REPORT });
  submitViaUi();
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('结算时序与应急修正（App 级）', () => {
  it('L5 致命→应急修正→再次完成：首次合格结果产生即结算，habitHistory 仅一条，best 不含失败局，救援后最高 1 星', async () => {
    l5SaveWithPrereq();
    resumeL5();
    triggerL5FatalViaUi();

    expect(await screen.findByTestId('rescue-offer')).toBeInTheDocument();
    const fatalSave = readSave();
    expect(fatalSave.progress.habitHistory).toHaveLength(0);
    expect(fatalSave.progress.best['level-5']).toBeUndefined();
    expect(fatalSave.run).not.toBeNull();
    // 主线失败：展示「未合格 · 本关不结算」，充值/下一关起始为 —，不改钱包。
    fireEvent.click(screen.getByRole('tab', { name: '本局结果' }));
    expect(screen.getByTestId('result-settlement-status')).toHaveTextContent(
      '未合格 · 本关不结算',
    );
    expect(screen.getByTestId('result-recharge')).toHaveTextContent('—');
    expect(screen.getByTestId('result-next-wallet')).toHaveTextContent('—');
    expect(fatalSave.profile).toEqual(seedProfile());
    fireEvent.click(screen.getByTestId('rescue-button'));
    expect(screen.queryByTestId('rescue-offer')).toBeNull();
    expect(readSave().progress.habitHistory).toHaveLength(0);
    expect(readSave().progress.best['level-5']).toBeUndefined();

    completeL5AfterRescue();
    expect(await screen.findByRole('dialog', { name: /交付/ })).toBeInTheDocument();
    expect(screen.getByTestId('mission-stamp')).toHaveTextContent('PASS');
    const total = parseResultTotal();
    // 主线首次合格结果产生即原子结算：progress + profile + run:null 已落盘，面板显示已保存值。
    const settled = readSave();
    expect(settled.run).toBeNull();
    expect(settled.progress.habitHistory).toHaveLength(1);
    expect(settled.progress.habitHistory[0]).toMatchObject({
      habitId: 'H1.collect-first',
      levelId: 'level-5',
    });
    expect(settled.progress.best['level-5']).toMatchObject({ total, stars: 1 });
    expect(settled.profile.lastSatisfaction).not.toBeNull();
    expect(screen.getByTestId('result-settlement-status')).toHaveTextContent(
      '已结算 · 用户已充值',
    );
    expect(screen.getByTestId('result-wallet-balance')).toHaveTextContent(
      String(settled.profile.tokenWallet),
    );

    fireEvent.click(screen.getByRole('button', { name: '回大厅' }));
    await screen.findByTestId('level-select');

    const finalSave = readSave();
    expect(finalSave.run).toBeNull();
    expect(finalSave.progress.habitHistory).toHaveLength(1);
    expect(finalSave.progress.habitHistory[0]).toMatchObject({
      habitId: 'H1.collect-first',
      levelId: 'level-5',
    });
    expect(finalSave.progress.best['level-5']).toMatchObject({ total, stars: 1 });
    expect(finalSave.profile).toEqual(settled.profile);
  });

  it('致命结算后刷新仍可继续并保留应急修正机会；回大厅明确结算一次', async () => {
    l5SaveWithPrereq();
    const first = render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /继续上次/ }));
    triggerL5FatalViaUi();
    expect(await screen.findByTestId('rescue-offer')).toBeInTheDocument();
    expect(readSave().progress.habitHistory).toHaveLength(0);
    expect(readSave().run).not.toBeNull();
    first.unmount();

    render(<App />);
    const resume = screen.getByRole('button', { name: /继续上次/ });
    expect(resume).not.toBeDisabled();
    fireEvent.click(resume);
    expect(await screen.findByTestId('rescue-offer')).toBeInTheDocument();
    expect(screen.getByTestId('rescue-button')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '回大厅' }));
    await screen.findByTestId('level-select');
    const settled = readSave();
    expect(settled.run).toBeNull();
    expect(settled.progress.habitHistory).toHaveLength(1);
    expect(settled.progress.best['level-5']).toBeUndefined();
    expect(settled.profile).toEqual(seedProfile());
  });

  it('放弃修正立即明确结算失败，之后再回大厅不会重复记录 habitHistory', async () => {
    l5SaveWithPrereq();
    resumeL5();
    triggerL5FatalViaUi();
    expect(await screen.findByTestId('rescue-offer')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('rescue-decline'));
    expect(screen.queryByTestId('rescue-offer')).toBeNull();
    expect(screen.queryByTestId('rescue-button')).toBeNull();
    expect(readSave().progress.habitHistory).toHaveLength(1);
    expect(readSave().progress.best['level-5']).toBeUndefined();
    expect(readSave().run).toBeNull();
    expect(readSave().profile).toEqual(seedProfile());

    fireEvent.click(screen.getByRole('button', { name: '回大厅' }));
    await screen.findByTestId('level-select');
    expect(readSave().progress.habitHistory).toHaveLength(1);
    expect(readSave().profile).toEqual(seedProfile());
  });
});

function seedProfile() {
  return { tokenWallet: 500, lastSatisfaction: null };
}

describe('每日挑战与沙盒结算（App 级）', () => {
  it('沙盒通关后直接回大厅记录最高分与局数（决定前不提前记录）', async () => {
    freezeDate(new Date(4294967296));
    seedSave({
      progress: allUnlockedProgress({ sandbox: { best: 0, runs: 0 } }),
      prefs: { llmAssist: false },
    });
    render(<App />);
    enterLevelFromMap(/无尽夜班/);

    const level = createSandboxLevel((Date.now() + 0 * 7919) >>> 0);
    expect(screen.getByTestId('mode-label')).toHaveTextContent('无尽沙盒');
    expectLevelBrief(level);
    expect(screen.getByTestId('sandbox-note')).toHaveTextContent('第 1 轮');

    playSandboxLevel(level);
    submitViaUi();
    expect(await screen.findByTestId('mission-debrief')).toBeInTheDocument();
    expect(screen.getByTestId('mission-stamp')).toHaveTextContent('PASS');
    const total = parseResultTotal();
    // 结果出现但未决定前不推进 sandboxRun：弹层展示「本轮得分 + 预计累计」，落盘仍为 0。
    expect(screen.getByTestId('result-sandbox')).toHaveTextContent(
      `第 1 轮 · 本轮 ${total} · 累计 ${total} · 历史最高 0`,
    );
    expect(readSave().progress.sandbox).toEqual({ best: 0, runs: 0 });
    expect(screen.getByTestId('result-settlement-status')).toHaveTextContent(
      '练习模式 · 不结算 Token',
    );
    expect(screen.getByTestId('result-recharge')).toHaveTextContent('—');
    expect(readSave().profile).toEqual(seedProfile());

    fireEvent.click(screen.getByRole('button', { name: '回大厅' }));
    await screen.findByTestId('level-select');
    expect(readSave().progress.sandbox).toEqual({ best: total, runs: 1 });
    expect(readSave().profile).toEqual(seedProfile());
  });

  it('每日挑战重试保持当日 daily seed 与模式标签，不变成随机无尽沙盒', async () => {
    const date = new Date(2026, 11, 14, 10, 0, 0);
    freezeDate(date);
    seedSave({
      progress: allUnlockedProgress({ sandbox: { best: 0, runs: 0 } }),
      prefs: { llmAssist: false },
    });
    render(<App />);
    openLevelSelect();
    fireEvent.click(screen.getByRole('button', { name: '今日挑战' }));
    const dailyLevel = createSandboxLevel(dailySeed(date), { daily: true, round: 0 });
    expect(screen.getByTestId('mode-label')).toHaveTextContent('今日挑战');
    expectLevelBrief(dailyLevel);
    startCurrentPrep('all');

    submitViaUi();
    expect(await screen.findByTestId('mission-debrief')).toBeInTheDocument();
    expect(readSave().progress.sandbox).toEqual({ best: 0, runs: 0 });

    fireEvent.click(screen.getByRole('button', { name: '重试' }));
    // 重试进入准备阶段（重新挂载），模式与当日 seed 保持不变。
    expect(await screen.findByTestId('mode-label')).toHaveTextContent('今日挑战');
    expectLevelBrief(dailyLevel);
    startCurrentPrep('all');
    expect(screen.getByTestId('resource-bar')).toHaveTextContent('0/8');

    submitViaUi();
    expect(await screen.findByTestId('mission-debrief')).toBeInTheDocument();
  });

  it('每日同日同关、跨日变体；通关回大厅记录最高分与局数', async () => {
    const today = new Date(2026, 11, 14, 10, 0, 0);
    const tomorrow = new Date(2026, 11, 15, 10, 0, 0);
    freezeDate(today);
    seedSave({
      progress: allUnlockedProgress({ sandbox: { best: 0, runs: 0 } }),
      prefs: { llmAssist: false },
    });
    const todayLevel = createSandboxLevel(dailySeed(today), { daily: true, round: 0 });
    const tomorrowLevel = createSandboxLevel(dailySeed(tomorrow), { daily: true, round: 0 });
    expect(tomorrowLevel.brief.body).not.toBe(todayLevel.brief.body);

    render(<App />);
    openLevelSelect();
    fireEvent.click(screen.getByRole('button', { name: '今日挑战' }));
    expect(screen.getByTestId('mode-label')).toHaveTextContent('今日挑战');
    expectLevelBrief(todayLevel);
    startCurrentPrep('all');

    playSandboxLevel(todayLevel);
    submitViaUi();
    expect(await screen.findByTestId('mission-debrief')).toBeInTheDocument();
    expect(screen.getByTestId('mission-stamp')).toHaveTextContent('PASS');
    const total = parseResultTotal();
    expect(screen.getByTestId('result-sandbox')).toHaveTextContent(
      `第 1 轮 · 本轮 ${total} · 累计 ${total} · 历史最高 0`,
    );
    fireEvent.click(screen.getByRole('button', { name: '回大厅' }));
    await screen.findByTestId('level-select');
    expect(readSave().progress.sandbox).toEqual({ best: total, runs: 1 });

    // 同日再次进入仍是同一关。
    fireEvent.click(screen.getByRole('button', { name: '今日挑战' }));
    expect(screen.getByTestId('mode-label')).toHaveTextContent('今日挑战');
    expectLevelBrief(todayLevel);
    startCurrentPrep('all');
    submitViaUi();
    expect(await screen.findByTestId('mission-debrief')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '回大厅' }));
    await screen.findByTestId('level-select');

    // 跨日后变体。
    vi.setSystemTime(tomorrow);
    fireEvent.click(screen.getByRole('button', { name: '今日挑战' }));
    expect(screen.getByTestId('mode-label')).toHaveTextContent('今日挑战');
    expectLevelBrief(tomorrowLevel);
  });

  it('每日下一轮沿用确定性沙盒 seed 并保持 daily 模式；通关→下一轮失败只登记一次 run', async () => {
    const date = new Date(2026, 11, 14, 10, 0, 0);
    freezeDate(date);
    seedSave({
      progress: allUnlockedProgress({ sandbox: { best: 0, runs: 0 } }),
      prefs: { llmAssist: false },
    });
    render(<App />);
    openLevelSelect();
    fireEvent.click(screen.getByRole('button', { name: '今日挑战' }));
    const seed = dailySeed(date);
    const level0 = createSandboxLevel(seed, { daily: true, round: 0 });
    expectLevelBrief(level0);
    startCurrentPrep('all');
    playSandboxLevel(level0);
    submitViaUi();
    expect(await screen.findByTestId('mission-debrief')).toBeInTheDocument();
    expect(screen.getByTestId('mission-stamp')).toHaveTextContent('PASS');
    const total1 = parseResultTotal();

    fireEvent.click(screen.getByRole('button', { name: /下一轮/ }));
    expect(await screen.findByTestId('mode-label')).toHaveTextContent('今日挑战');
    const level1 = createSandboxLevel(nextSandboxSeed(seed, 1), { daily: true, round: 1 });
    expectLevelBrief(level1);
    expect(screen.getByTestId('sandbox-note')).toHaveTextContent('第 2 轮');
    startCurrentPrep('all');

    // 第二轮失败，尚未决定时 progress 仍未登记；弹层显示本轮 + 两轮累计。
    submitViaUi();
    expect(await screen.findByTestId('mission-debrief')).toBeInTheDocument();
    const total2 = parseResultTotal();
    expect(screen.getByTestId('result-sandbox')).toHaveTextContent(
      `第 2 轮 · 本轮 ${total2} · 累计 ${total1 + total2} · 历史最高 0`,
    );
    expect(readSave().progress.sandbox).toEqual({ best: 0, runs: 0 });

    fireEvent.click(screen.getByRole('button', { name: '回大厅' }));
    await screen.findByTestId('level-select');
    expect(readSave().progress.sandbox).toEqual({ best: total1 + total2, runs: 1 });
  });

  it('沙盒失败后点重试：不把被放弃的本局记入 runs/best', async () => {
    freezeDate(new Date(4294967296));
    seedSave({
      progress: allUnlockedProgress({ sandbox: { best: 0, runs: 0 } }),
      prefs: { llmAssist: false },
    });
    render(<App />);
    enterLevelFromMap(/无尽夜班/);
    const level = createSandboxLevel(Date.now() >>> 0);
    expectLevelBrief(level);
    submitViaUi();
    expect(await screen.findByTestId('mission-debrief')).toBeInTheDocument();
    expect(screen.getByTestId('mission-stamp')).toHaveTextContent('FAIL');

    fireEvent.click(screen.getByRole('button', { name: '重试' }));
    expect(await screen.findByTestId('workbench')).toHaveAttribute('data-phase', 'prep');
    expect(readSave().progress.sandbox).toEqual({ best: 0, runs: 0 });
  });
});

async function runNonStandardIsolation(options: {
  habitLevel: 'level-1' | 'level-2';
  habitId: 'H1.collect-first' | 'H2.clarify-first';
  start: () => void;
  expectedLabel: RegExp;
}): Promise<void> {
  const habit = {
    id: options.habitId,
    levelId: options.habitLevel,
    at: NOW,
  } as const;
  const existingBest = { total: 66, stars: 2 as const, steps: 5, tokens: 120, at: NOW };
  seedSave({
    progress: allUnlockedProgress({
      habit,
      habitHistory: [],
      best: { [options.habitLevel]: existingBest },
      seenConceptCards: [],
    }),
    prefs: { llmAssist: false },
  });
  render(<App />);
  openLevelSelect();
  options.start();
  expect(screen.getByTestId('mode-label')).toHaveTextContent(options.expectedLabel);
  // 非标准模式不强制概念卡（避免写主线 seenConceptCards）。
  expect(screen.queryByTestId('concept-card')).toBeNull();

  // 手动查看概念卡仍可用，但关闭不写主线进度。
  fireEvent.click(screen.getByRole('button', { name: '概念' }));
  expect(screen.getByTestId('concept-card')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: '开始' }));
  expect(screen.queryByTestId('concept-card')).toBeNull();

  startCurrentPrep('all');
  submitViaUi();
  expect(await screen.findByTestId('mission-debrief')).toBeInTheDocument();
  expect(screen.queryByTestId('habit-commit')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: '回大厅' }));
  await screen.findByTestId('level-select');
  const save = readSave();
  expect(save.progress.habit).toEqual(habit);
  expect(save.progress.seenConceptCards).toEqual([]);
  expect(save.progress.habitHistory).toEqual([]);
  expect(save.progress.best[options.habitLevel]).toEqual(existingBest);
  expect(save.profile).toEqual(seedProfile());
}

describe('非标准模式进度隔离与习惯作用域（App 级）', () => {
  it('主线仍保留习惯入口与已承诺展示（作用域收紧不误伤主线）', async () => {
    seedSave({
      progress: allUnlockedProgress({
        habit: { id: 'H1.collect-first', levelId: 'level-1', at: NOW },
        seenConceptCards: ['level-1'],
      }),
      prefs: { llmAssist: false },
    });
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /开始主线任务/ }));
    startCurrentPrep('all');
    submitViaUi();
    expect(await screen.findByTestId('mission-debrief')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: '复盘' }));
    const habit = screen.getByTestId('habit-commit');
    expect(habit).toBeInTheDocument();
    expect(habit).toHaveTextContent('已记下');
  });

  it('无尽沙盒不写主线 habit/seenConceptCards/best，也不因陈旧 activeLevelId 串写习惯', async () => {
    await runNonStandardIsolation({
      habitLevel: 'level-1',
      habitId: 'H1.collect-first',
      start: () => fireEvent.click(screen.getByRole('button', { name: /无尽夜班/ })),
      expectedLabel: /无尽沙盒/,
    });
  });

  it('每日挑战不写主线 habit/seenConceptCards/best', async () => {
    await runNonStandardIsolation({
      habitLevel: 'level-1',
      habitId: 'H1.collect-first',
      start: () => fireEvent.click(screen.getByRole('button', { name: '今日挑战' })),
      expectedLabel: /今日挑战/,
    });
  });

  it('专家模式不写主线 habit/seenConceptCards/best，也不展示 HabitCommit', async () => {
    await runNonStandardIsolation({
      habitLevel: 'level-1',
      habitId: 'H1.collect-first',
      start: () => fireEvent.click(screen.getByRole('button', { name: '专家模式' })),
      expectedLabel: /专家/,
    });
  });

  it('短训使用与主线关卡同 id 时也不串写习惯与概念卡', async () => {
    await runNonStandardIsolation({
      habitLevel: 'level-2',
      habitId: 'H2.clarify-first',
      start: () => fireEvent.click(screen.getByTestId('drill-eviction')),
      expectedLabel: /短训/,
    });
  });
});

describe('快速模式与系统 reduced-motion（App 级）', () => {
  it('快速模式跳过自动开场和强制概念卡，但保留重看开场与手动概念入口', async () => {
    window.localStorage.removeItem(INTRO_SEEN_KEY);
    seedSave({
      progress: allUnlockedProgress({ seenConceptCards: [] }),
      prefs: { quickMode: true, llmAssist: false },
    });
    const view = render(<App />);
    expect(screen.queryByTestId('intro-sequence')).toBeNull();
    expect(view.container.querySelector('.app-root')).toHaveAttribute(
      'data-reduce-motion',
      'true',
    );

    fireEvent.click(screen.getByTestId('replay-intro'));
    expect(screen.getByTestId('intro-sequence')).toHaveAttribute('data-phase', 'boot');
    fireEvent.click(screen.getByTestId('intro-skip'));
    expect(screen.queryByTestId('intro-sequence')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /开始主线任务/ }));
    expect(screen.queryByTestId('concept-card')).toBeNull();
    expect(document.querySelector('.game-layout')).toHaveAttribute('data-reduce-motion', 'true');
    fireEvent.click(screen.getByRole('button', { name: '概念' }));
    expect(screen.getByTestId('concept-card')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '开始' }));
    expect(screen.queryByTestId('concept-card')).toBeNull();
  });

  it('系统 prefers-reduced-motion 同步根节点 data-reduce-motion', () => {
    const first = render(<App />);
    expect(first.container.querySelector('.app-root')).toHaveAttribute(
      'data-reduce-motion',
      'false',
    );
    first.unmount();

    const original = window.matchMedia;
    window.matchMedia = ((query: string) =>
      ({
        matches: query.includes('prefers-reduced-motion'),
        media: query,
        onchange: null,
        addListener: () => undefined,
        removeListener: () => undefined,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
        dispatchEvent: () => false,
      }) as unknown as MediaQueryList) as typeof window.matchMedia;
    try {
      const view = render(<App />);
      expect(view.container.querySelector('.app-root')).toHaveAttribute(
        'data-reduce-motion',
        'true',
      );
    } finally {
      window.matchMedia = original;
    }
  });
});

describe('标题页主按钮继续主线（不硬编码回第 1 关）', () => {
  it('L1 已通关、L2 未通关且无中途存档时，主按钮显示「继续主线：…」并直接进入 L2 准备阶段', async () => {
    seedSave({
      progress: {
        ...allUnlockedProgress({
          best: clearedBest(['level-1'], 2),
          seenConceptCards: ['level-1', 'level-2'],
        }),
        unlocked: ['level-2'],
      },
      prefs: { llmAssist: false, quickMode: true },
    });
    render(<App />);
    const primary = screen.getByRole('button', { name: /继续主线：把纪要变成发布说明/ });
    fireEvent.click(primary);
    expect(await screen.findByTestId('workbench')).toHaveAttribute('data-phase', 'prep');
    expect(screen.getByTestId('workbench-topbar')).toHaveTextContent('把纪要变成发布说明');
    expect(screen.getByTestId('workbench-topbar')).not.toHaveTextContent('值班问答');
  });
});
