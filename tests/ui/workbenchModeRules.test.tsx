import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { App } from '../../src/App';
import { LEVELS, LEVEL_ORDER } from '../../src/levels';
import {
  GAME_ANIMATION_SEEN_KEY,
  clearAllAnimationSeen,
} from '../../src/storage/gameAnimationSeen';
import { emptyProgress } from '../../src/storage/save';
import {
  allUnlockedProgress,
  clearedBest,
  openLevelSelect,
  performAction,
  readSave,
  seedSave,
  startCurrentPrep,
  submitViaUi,
} from '../helpers/appHarness';
import { installCanvasMock } from '../helpers/canvasMock';

function seedSeenL1(extra: {
  progress?: Partial<ReturnType<typeof emptyProgress>>;
  prefs?: Record<string, boolean>;
  profile?: { tokenWallet: number; lastSatisfaction: number | null };
} = {}) {
  seedSave({
    progress: { ...emptyProgress(), seenConceptCards: ['level-1'], ...extra.progress },
    prefs: { llmAssist: false, ...extra.prefs },
    profile: extra.profile ?? { tokenWallet: 500, lastSatisfaction: null },
  });
}

function winLevel1ViaUi(): void {
  performAction({ kind: 'focus', slotId: 'mem-1' });
  performAction({ kind: 'tool', tool: 'search_docs', argsText: '{"query":"灰度"}' });
  performAction({ kind: 'tool', tool: 'search_docs', argsText: '{"query":"负责人"}' });
  performAction({ kind: 'speak', text: '灰度比例是 5%。发布负责人是林岚。' });
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('模式规则（App 级）', () => {
  it('专家模式：紧 Token 预算（建议预算 80% = 128）、禁建议/禁撤回、不写进度与 profile', async () => {
    seedSeenL1({
      progress: { unlocked: [...LEVEL_ORDER], seenConceptCards: ['level-1'] },
      profile: { tokenWallet: 600, lastSatisfaction: 50 },
    });
    const before = JSON.stringify(readSave());
    render(<App />);
    openLevelSelect();
    fireEvent.click(screen.getByRole('button', { name: '专家模式' }));
    expect(screen.getByTestId('workbench')).toHaveAttribute('data-phase', 'prep');
    expect(screen.getByTestId('mode-label')).toHaveTextContent('专家 · 紧预算 / 无建议 / 禁撤回');
    expect(screen.getByTestId('mode-label')).not.toHaveTextContent('6 格');
    expect(screen.getByTestId('prep-token-start')).toHaveTextContent('专家紧预算');
    expect(screen.getByTestId('prep-token-start')).toHaveTextContent('起始 Token 128');
    expect(screen.getByTestId('prep-capacity')).toHaveTextContent('动态容量 8 格');
    startCurrentPrep('all');
    // 上下文容量为玩家属性 10（初始 4 槽 + 挂载 2 工具 = 6/10），不再是 6 格上限。
    expect(screen.getByTestId('slot-count')).toHaveTextContent('6/10');
    expect(screen.getByTestId('slot-count')).not.toHaveTextContent('/6');
    expect(screen.getByTestId('player-speed')).toHaveTextContent('1.0x');
    expect(screen.queryByTestId('suggestions')).toBeNull();
    expect(screen.queryByRole('button', { name: '采纳' })).toBeNull();
    expect(screen.getByTestId('undo-button')).toBeDisabled();

    submitViaUi();
    expect(await screen.findByTestId('mission-debrief')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: '本局结果' }));
    expect(screen.getByTestId('result-settlement-status')).toHaveTextContent(
      '练习模式 · 不结算 Token',
    );
    expect(screen.getByTestId('result-recharge')).toHaveTextContent('—');
    fireEvent.click(screen.getByRole('button', { name: '回大厅' }));
    await screen.findByTestId('level-select');
    const after = readSave();
    expect(JSON.stringify(after.run)).toBe(JSON.stringify(JSON.parse(before).run));
    expect(after.profile).toEqual(JSON.parse(before).profile);
    expect(after.progress.best).toEqual(JSON.parse(before).progress.best);
    expect(after.progress.unlocked).toEqual(JSON.parse(before).progress.unlocked);
  });

  it('标准重玩已通关关卡：练习例外可挂全部支持工具、预算=建议预算、不写 profile，best 保持原规则', async () => {
    const existingBest = clearedBest(['level-3'], 1);
    seedSave({
      progress: {
        ...emptyProgress(),
        unlocked: ['level-1', 'level-2', 'level-3'],
        best: existingBest,
        seenConceptCards: ['level-1', 'level-2', 'level-3'],
      },
      prefs: { llmAssist: false },
      profile: { tokenWallet: 777, lastSatisfaction: 88 },
    });
    render(<App />);
    openLevelSelect();
    fireEvent.click(screen.getByRole('button', { name: /把红变绿/ }));
    expect(screen.getByTestId('workbench')).toHaveAttribute('data-phase', 'prep');
    expect(screen.getByTestId('prep-token-start')).toHaveTextContent('建议预算');
    expect(screen.getByTestId('prep-token-start')).toHaveTextContent('起始 Token 600');
    expect(screen.getByTestId('prep-token-start')).toHaveTextContent('钱包 777');
    // 仅通关 1 关（L3 自身），run_tests/patch_file/code_subagent 未解锁；练习例外仍可挂载。
    for (const id of ['read_file', 'run_tests', 'patch_file', 'code_subagent']) {
      expect(screen.getByTestId(`mount-toggle-${id}`)).toBeEnabled();
    }
    for (const id of ['read_file', 'run_tests', 'code_subagent']) {
      fireEvent.click(screen.getByTestId(`mount-toggle-${id}`));
    }
    expect(screen.getByTestId('prep-capacity')).toHaveTextContent('已选 3 件');
    fireEvent.click(screen.getByTestId('start-mission'));
    const run = readSave().run!;
    expect(run.state.resources.tokenLimit).toBe(LEVELS['level-3'].resources.tokenBudget);
    expect(run.state.mountedTools).toEqual(['read_file', 'run_tests', 'code_subagent']);
    expect(readSave().profile).toEqual({ tokenWallet: 777, lastSatisfaction: 88 });

    submitViaUi();
    expect(await screen.findByTestId('mission-debrief')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: '本局结果' }));
    expect(screen.getByTestId('result-settlement-status')).toHaveTextContent(
      '练习模式 · 不结算 Token',
    );
    expect(screen.getByTestId('result-recharge')).toHaveTextContent('—');
    expect(readSave().profile).toEqual({ tokenWallet: 777, lastSatisfaction: 88 });
    fireEvent.click(screen.getByRole('button', { name: '回大厅' }));
    await screen.findByTestId('level-select');
    const finalSave = readSave();
    expect(finalSave.profile).toEqual({ tokenWallet: 777, lastSatisfaction: 88 });
    expect(finalSave.progress.best['level-3']).toEqual(existingBest['level-3']);
    expect(finalSave.run).toBeNull();
  });

  it('今日挑战 / 沙盒 / 短训：临时预算、练习展示、不写 profile', async () => {
    seedSave({
      progress: allUnlockedProgress({ sandbox: { best: 0, runs: 0 }, seenConceptCards: [] }),
      prefs: { llmAssist: false },
      profile: { tokenWallet: 555, lastSatisfaction: 44 },
    });
    render(<App />);
    openLevelSelect();

    // 无尽沙盒
    fireEvent.click(screen.getByRole('button', { name: /无尽夜班/ }));
    expect(screen.getByTestId('mode-label')).toHaveTextContent('无尽沙盒');
    expect(screen.getByTestId('prep-token-start')).toHaveTextContent('建议预算');
    startCurrentPrep('all');
    submitViaUi();
    expect(await screen.findByTestId('mission-debrief')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: '本局结果' }));
    expect(screen.getByTestId('result-settlement-status')).toHaveTextContent(
      '练习模式 · 不结算 Token',
    );
    expect(readSave().profile).toEqual({ tokenWallet: 555, lastSatisfaction: 44 });
    fireEvent.click(screen.getByRole('button', { name: '回大厅' }));
    await screen.findByTestId('level-select');

    // 短训
    fireEvent.click(screen.getByTestId('drill-eviction'));
    expect(screen.getByTestId('mode-label')).toHaveTextContent(/短训/);
    expect(screen.getByTestId('prep-token-start')).toHaveTextContent('建议预算');
    startCurrentPrep('all');
    submitViaUi();
    expect(await screen.findByTestId('mission-debrief')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: '本局结果' }));
    expect(screen.getByTestId('result-settlement-status')).toHaveTextContent(
      '练习模式 · 不结算 Token',
    );
    expect(readSave().profile).toEqual({ tokenWallet: 555, lastSatisfaction: 44 });
    fireEvent.click(screen.getByRole('button', { name: '回大厅' }));
    await screen.findByTestId('level-select');

    // 今日挑战
    fireEvent.click(screen.getByRole('button', { name: '今日挑战' }));
    expect(screen.getByTestId('mode-label')).toHaveTextContent('今日挑战');
    expect(screen.getByTestId('prep-token-start')).toHaveTextContent('建议预算');
    startCurrentPrep('all');
    submitViaUi();
    expect(await screen.findByTestId('mission-debrief')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: '本局结果' }));
    expect(screen.getByTestId('result-settlement-status')).toHaveTextContent(
      '练习模式 · 不结算 Token',
    );
    expect(readSave().profile).toEqual({ tokenWallet: 555, lastSatisfaction: 44 });
    expect(readSave().progress.best).toEqual({});
  });

  it('快速模式不改变等待时长、Token 或满意度结算（与标准结果一致）', async () => {
    async function runWin(quickMode: boolean) {
      seedSave({
        progress: { ...emptyProgress(), seenConceptCards: ['level-1'] },
        prefs: { llmAssist: false, quickMode },
        profile: { tokenWallet: 500, lastSatisfaction: null },
      });
      const view = render(<App />);
      fireEvent.click(screen.getByRole('button', { name: /开始主线任务/ }));
      startCurrentPrep('all');
      winLevel1ViaUi();
      submitViaUi();
      expect(await screen.findByTestId('result-settlement')).toBeInTheDocument();
      const resultTotal = screen.getByTestId('result-total').textContent ?? '';
      const satisfaction = screen.getByTestId('result-satisfaction').textContent ?? '';
      const tokensSpent = screen.getByTestId('result-tokens-spent').textContent ?? '';
      const save = readSave();
      const reduceAttr = view.container
        .querySelector('.app-root')
        ?.getAttribute('data-reduce-motion');
      view.unmount();
      return { save, resultTotal, satisfaction, tokensSpent, reduceAttr };
    }

    const normal = await runWin(false);
    const quick = await runWin(true);
    expect(quick.reduceAttr).toBe('true');
    expect(normal.reduceAttr).toBe('false');
    expect(quick.tokensSpent).toBe(normal.tokensSpent);
    expect(quick.satisfaction).toBe(normal.satisfaction);
    expect(quick.resultTotal).toBe(normal.resultTotal);
    expect(quick.save.profile).toEqual(normal.save.profile);
    const normalBest = { ...normal.save.progress.best['level-1']! };
    const quickBest = { ...quick.save.progress.best['level-1']! };
    delete (normalBest as { at?: string }).at;
    delete (quickBest as { at?: string }).at;
    expect(quickBest).toEqual(normalBest);
  });
});

describe('知识收藏联动与能力标签', () => {
  it('动画已看/概念卡已看刷新知识收藏；应用篇不计；重置后清标记回 0 且 profile 回默认', async () => {
    vi.useRealTimers();
    const canvasMock = installCanvasMock();
    try {
    clearAllAnimationSeen();
    // 只有应用篇旧键已看：不计入智力。
    window.localStorage.setItem(GAME_ANIMATION_SEEN_KEY, '1');
    seedSave({
      progress: { ...emptyProgress(), seenConceptCards: [] },
      prefs: { llmAssist: false },
      profile: { tokenWallet: 500, lastSatisfaction: null },
    });
    render(<App />);
    expect(screen.getByTestId('profile-summary')).toHaveTextContent('知识收藏 0/13');
    expect(screen.getByTestId('profile-summary')).toHaveTextContent('Token 余额 500');
    expect(screen.getByTestId('profile-summary')).toHaveTextContent('上次满意度 —');

    fireEvent.click(screen.getByRole('button', { name: /开始主线任务/ }));
    expect(screen.getByTestId('workbench')).toHaveAttribute('data-phase', 'prep');
    // 入场不再自动弹动画；概念卡直接出现，点「开始」才写入概念已看。
    expect(screen.queryByTestId('game-animation-modal')).toBeNull();
    expect(screen.getByTestId('concept-card')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '开始' }));
    // 概念卡已看写入 progress.seenConceptCards → 智力 1。
    expect(screen.getByTestId('prep-intelligence')).toHaveTextContent('知识收藏 1/13');
    expect(screen.getByTestId('player-intelligence')).toHaveTextContent('知识收藏 1/13');
    expect(readSave().progress.seenConceptCards).toEqual(['level-1']);

    // 返回标题 → 重置：清动画标记、profile 回默认、智力回 0。
    fireEvent.click(screen.getByTestId('exit-button'));
    await screen.findByTestId('level-select');
    fireEvent.click(screen.getByRole('button', { name: '返回标题' }));
    expect(screen.getByTestId('profile-summary')).toHaveTextContent('知识收藏 1/13');
    fireEvent.click(screen.getByRole('button', { name: '重置存档' }));
    fireEvent.click(screen.getByRole('button', { name: '确认重置' }));
    expect(screen.getByTestId('profile-summary')).toHaveTextContent('Token 余额 500');
    expect(screen.getByTestId('profile-summary')).toHaveTextContent('知识收藏 0/13');
    expect(screen.getByTestId('profile-summary')).toHaveTextContent('上次满意度 —');
    expect(window.localStorage.getItem(GAME_ANIMATION_SEEN_KEY)).toBeNull();
    } finally {
      canvasMock.restore();
    }
  });

  it('能力标签在标题页/关卡选择/工作台顶栏/结果弹层呈现真实关卡数据', async () => {
    seedSeenL1();
    render(<App />);
    expect(screen.getByTestId('title-capability')).toHaveTextContent(
      `能力测试：${LEVELS['level-1'].capability!.label}`,
    );
    openLevelSelect();
    for (const id of LEVEL_ORDER) {
      expect(screen.getByTestId(`capability-${id}`)).toHaveTextContent(
        `能力测试：${LEVELS[id].capability!.label}`,
      );
    }
    fireEvent.click(screen.getByRole('button', { name: /值班问答/ }));
    expect(screen.getByTestId('capability-label')).toHaveTextContent(
      '能力测试：幻觉抑制 / 接地',
    );
    startCurrentPrep('all');
    expect(screen.getByTestId('capability-label')).toHaveTextContent(
      '能力测试：幻觉抑制 / 接地',
    );
    submitViaUi();
    expect(await screen.findByTestId('mission-debrief')).toBeInTheDocument();
    expect(screen.getByTestId('result-capability')).toHaveTextContent(
      '能力测试：幻觉抑制 / 接地',
    );
  });
});
