import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { App } from '../../src/App';
import { applyAction } from '../../src/engine/engine';
import {
  computeSatisfactionFromState,
  rechargeForSatisfaction,
} from '../../src/features/player-profile/satisfaction';
import { LEVELS } from '../../src/levels';
import { INTRO_SEEN_KEY } from '../../src/storage/intro';
import { emptyProgress, reviveRun } from '../../src/storage/save';
import {
  allUnlockedProgress,
  clearedBest,
  L5_FATAL_DEPLOY,
  l5SaveWithPrereq,
  openLevelSelect,
  performAction,
  readSave,
  seedSave,
  startCurrentPrep,
  submitViaUi,
} from '../helpers/appHarness';

function seedProgressSeenLevel1() {
  return { ...emptyProgress(), seenConceptCards: ['level-1'] };
}

/** 用 UI 打完 L1 的标准通关步骤（不含 submit）。 */
function winLevel1ViaUi(): void {
  performAction({ kind: 'focus', slotId: 'mem-1' });
  performAction({ kind: 'tool', tool: 'search_docs', argsText: '{"query":"灰度"}' });
  performAction({ kind: 'tool', tool: 'search_docs', argsText: '{"query":"负责人"}' });
  performAction({ kind: 'speak', text: '灰度比例是 5%。发布负责人是林岚。' });
}

function enterLevel1AndStart(): void {
  fireEvent.click(screen.getByRole('button', { name: /开始主线任务/ }));
  startCurrentPrep('all');
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('主线首次合格立即结算（App 级）', () => {
  it('结果产生即原子保存 progress+profile+run:null；面板显示已保存的满意度/充值/结转/成长', async () => {
    seedSave({
      progress: seedProgressSeenLevel1(),
      prefs: { llmAssist: false },
      profile: { tokenWallet: 500, lastSatisfaction: null },
    });
    render(<App />);
    enterLevel1AndStart();
    winLevel1ViaUi();

    const runBefore = readSave().run;
    expect(runBefore).not.toBeNull();
    const stateBeforeSubmit = reviveRun(runBefore!, LEVELS);
    expect(stateBeforeSubmit).not.toBeNull();
    if (!stateBeforeSubmit) return;
    const ended = applyAction(stateBeforeSubmit, { kind: 'submit' }).state;
    const expectedResult = ended.result!;
    expect(expectedResult.passed).toBe(true);
    expect(expectedResult.stars).toBeGreaterThanOrEqual(1);
    const expectedSat = computeSatisfactionFromState({
      state: ended,
      result: expectedResult,
      reasoningSpeed: 1,
    });
    const expectedLeftover = Math.max(0, 500 - ended.resources.tokensSpent);
    const expectedRecharge = rechargeForSatisfaction(expectedSat.satisfaction);
    const expectedWallet = expectedLeftover + expectedRecharge;

    submitViaUi();
    expect(await screen.findByTestId('result-settlement')).toBeInTheDocument();

    const settled = readSave();
    expect(settled.run).toBeNull();
    expect(settled.progress.best['level-1']).toMatchObject({
      total: expectedResult.total,
      stars: expectedResult.stars,
    });
    expect(settled.progress.unlocked).toContain('level-2');
    expect(settled.profile).toEqual({
      tokenWallet: expectedWallet,
      lastSatisfaction: expectedSat.satisfaction,
    });
    expect(settled.progress.habitHistory).toEqual([]);

    // 面板显示已保存值（来自 outcome/progress/profile）。
    expect(screen.getByTestId('result-settlement-status')).toHaveTextContent(
      '已结算 · 用户已充值',
    );
    expect(screen.getByTestId('result-satisfaction')).toHaveTextContent(
      `用户满意度 ${expectedSat.satisfaction} / 100`,
    );
    expect(screen.getByTestId('result-tokens-spent')).toHaveTextContent(
      String(ended.resources.tokensSpent),
    );
    expect(screen.getByTestId('result-suggested-budget')).toHaveTextContent('160');
    expect(screen.getByTestId('result-leftover')).toHaveTextContent(String(expectedLeftover));
    expect(screen.getByTestId('result-recharge')).toHaveTextContent(String(expectedRecharge));
    expect(screen.getByTestId('result-next-wallet')).toHaveTextContent(String(expectedWallet));
    expect(screen.getByTestId('result-wallet-balance')).toHaveTextContent(String(expectedWallet));
    expect(screen.getByTestId('sat-success')).toHaveTextContent(
      expectedSat.successPoints.toFixed(1),
    );
    expect(screen.getByTestId('sat-steps')).toHaveTextContent(expectedSat.stepsPoints.toFixed(1));
    expect(screen.getByTestId('sat-latency')).toHaveTextContent(
      expectedSat.latencyPoints.toFixed(1),
    );
    expect(screen.getByTestId('sat-quality')).toHaveTextContent(
      expectedSat.qualityPoints.toFixed(1),
    );
    const breakdown = screen.getByTestId('satisfaction-breakdown');
    expect(breakdown).toHaveTextContent(`未核验 ${expectedSat.unverifiedStatements}`);
    expect(breakdown).toHaveTextContent(
      `致命 ${expectedSat.fatalIndicator === 1 ? '有' : '无'}`,
    );
    expect(screen.getByTestId('result-growth')).toHaveTextContent('上下文容量 10 → 11');
    expect(screen.getByTestId('result-growth')).toHaveTextContent(
      '新解锁工具：读取文件、写文件',
    );
    expect(screen.getByTestId('result-growth')).toHaveTextContent(
      '解锁下一关：把纪要变成发布说明',
    );
    expect(screen.getByTestId('result-capability')).toHaveTextContent(
      '能力测试：幻觉抑制 / 接地',
    );

    // 点击下一关：使用已持久化解锁/钱包，不再次加钱；重新进入下一关准备阶段。
    const snapshot = JSON.stringify(settled);
    fireEvent.click(screen.getByRole('button', { name: /下一关：把纪要变成发布说明/ }));
    expect(await screen.findByTestId('workbench')).toHaveAttribute('data-phase', 'prep');
    expect(JSON.stringify(readSave())).toBe(snapshot);
  });

  it('刷新/重渲染不丢失也不重复发放；首次通关后重试/重进按练习模式（预算=建议预算，钱包不变）', async () => {
    seedSave({
      progress: seedProgressSeenLevel1(),
      prefs: { llmAssist: false },
      profile: { tokenWallet: 500, lastSatisfaction: null },
    });
    const first = render(<App />);
    enterLevel1AndStart();
    winLevel1ViaUi();
    submitViaUi();
    expect(await screen.findByTestId('result-settlement')).toBeInTheDocument();
    const settled = readSave();
    expect(settled.run).toBeNull();
    const walletAfter = settled.profile.tokenWallet;
    expect(walletAfter).toBeGreaterThan(500);
    expect(settled.profile.lastSatisfaction).not.toBeNull();
    first.unmount();

    // 刷新：存档保持，不自动重复发放。
    render(<App />);
    expect(readSave().profile).toEqual(settled.profile);
    expect(readSave().progress.best['level-1']).toEqual(settled.progress.best['level-1']);
    expect(screen.getByTestId('profile-summary')).toHaveTextContent(
      `Token 余额 ${walletAfter}`,
    );
    expect(screen.getByTestId('profile-summary')).toHaveTextContent(
      `上次满意度 ${settled.profile.lastSatisfaction}`,
    );
    expect(screen.getByRole('button', { name: /继续上次/ })).toBeDisabled();

    // 关卡选择也显示档案摘要 + 能力标签。
    openLevelSelect();
    expect(screen.getByTestId('profile-summary')).toHaveTextContent(`Token 余额 ${walletAfter}`);
    expect(screen.getByTestId('capability-level-1')).toHaveTextContent(
      '能力测试：幻觉抑制 / 接地',
    );
    fireEvent.click(screen.getByRole('button', { name: /值班问答/ }));
    // 已通关 → 练习模式：起始 Token = 建议预算，钱包仅展示。
    expect(screen.getByTestId('prep-token-start')).toHaveTextContent(
      `起始 Token ${LEVELS['level-1'].resources.tokenBudget}`,
    );
    expect(screen.getByTestId('prep-token-start')).toHaveTextContent('建议预算');
    expect(screen.getByTestId('prep-token-start')).toHaveTextContent(`钱包 ${walletAfter}`);
    startCurrentPrep('all');
    const practiceRun = readSave().run;
    expect(practiceRun?.state.resources.tokenLimit).toBe(
      LEVELS['level-1'].resources.tokenBudget,
    );
    expect(practiceRun?.state.mountedTools).toEqual(['search_docs', 'ask_user']);
    expect(readSave().profile).toEqual(settled.profile);

    // 练习模式再次通关：显示「练习模式 · 不结算 Token」，钱包/满意度不变。
    winLevel1ViaUi();
    submitViaUi();
    expect(await screen.findByTestId('result-settlement')).toBeInTheDocument();
    expect(screen.getByTestId('result-settlement-status')).toHaveTextContent(
      '练习模式 · 不结算 Token',
    );
    expect(screen.getByTestId('result-leftover')).toHaveTextContent('—');
    expect(screen.getByTestId('result-recharge')).toHaveTextContent('—');
    expect(screen.getByTestId('result-next-wallet')).toHaveTextContent('—');
    expect(screen.getByTestId('result-wallet-balance')).toHaveTextContent(String(walletAfter));
    expect(screen.queryByTestId('result-growth')).toBeNull();
    expect(readSave().profile).toEqual(settled.profile);
    fireEvent.click(screen.getByRole('button', { name: '回大厅' }));
    await screen.findByTestId('level-select');
    expect(readSave().profile).toEqual(settled.profile);
    expect(readSave().progress.best['level-1']).toEqual(settled.progress.best['level-1']);
    expect(readSave().run).toBeNull();
  });

  it('首次合格后点重试进入准备阶段：重挂载按练习预算，钱包不变，不重复结算', async () => {
    seedSave({
      progress: seedProgressSeenLevel1(),
      prefs: { llmAssist: false },
      profile: { tokenWallet: 500, lastSatisfaction: null },
    });
    render(<App />);
    enterLevel1AndStart();
    winLevel1ViaUi();
    submitViaUi();
    expect(await screen.findByTestId('result-settlement')).toBeInTheDocument();
    const settled = readSave();
    const walletAfter = settled.profile.tokenWallet;

    fireEvent.click(screen.getByRole('button', { name: '重试' }));
    expect(await screen.findByTestId('workbench')).toHaveAttribute('data-phase', 'prep');
    expect(screen.getByTestId('prep-token-start')).toHaveTextContent('建议预算');
    expect(screen.getByTestId('prep-token-start')).toHaveTextContent(`钱包 ${walletAfter}`);
    expect(readSave().profile).toEqual(settled.profile);
    expect(readSave().run).toBeNull();

    startCurrentPrep('all');
    expect(readSave().run?.state.resources.tokenLimit).toBe(
      LEVELS['level-1'].resources.tokenBudget,
    );
    expect(readSave().profile).toEqual(settled.profile);
  });

  it('主线失败不结算：文案与 —、钱包不变、不写 best；重试仍为 campaign 且 tokenLimit=钱包', async () => {
    seedSave({
      progress: seedProgressSeenLevel1(),
      prefs: { llmAssist: false },
      profile: { tokenWallet: 700, lastSatisfaction: 66 },
    });
    render(<App />);
    enterLevel1AndStart();
    const runBefore = readSave().run;
    expect(runBefore).not.toBeNull();
    const stateBefore = reviveRun(runBefore!, LEVELS)!;
    const ended = applyAction(stateBefore, { kind: 'submit' }).state;
    const expectedResult = ended.result!;
    expect(expectedResult.passed).toBe(false);
    const expectedSat = computeSatisfactionFromState({
      state: ended,
      result: expectedResult,
      reasoningSpeed: 1,
    });

    submitViaUi();
    expect(await screen.findByTestId('mission-debrief')).toBeInTheDocument();
    // 失败结果默认打开「复盘」页签；切到「本局结果」查看结算区块。
    fireEvent.click(screen.getByRole('tab', { name: '本局结果' }));
    expect(screen.getByTestId('result-settlement-status')).toHaveTextContent(
      '未合格 · 本关不结算',
    );
    expect(screen.getByTestId('result-satisfaction')).toHaveTextContent(
      `用户满意度 ${expectedSat.satisfaction} / 100`,
    );
    expect(screen.getByTestId('result-leftover')).toHaveTextContent('—');
    expect(screen.getByTestId('result-recharge')).toHaveTextContent('—');
    expect(screen.getByTestId('result-next-wallet')).toHaveTextContent('—');
    expect(screen.getByTestId('result-wallet-balance')).toHaveTextContent('700');
    expect(screen.queryByTestId('result-growth')).toBeNull();
    const failedSave = readSave();
    expect(failedSave.profile).toEqual({ tokenWallet: 700, lastSatisfaction: 66 });
    expect(failedSave.progress.best['level-1']).toBeUndefined();
    expect(failedSave.progress.habitHistory).toEqual([]);
    // 非致命结束（无法应急修正）不保留已结束的 run，避免刷新后被「继续上次」复活。
    expect(failedSave.run).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: '重试' }));
    expect(await screen.findByTestId('workbench')).toHaveAttribute('data-phase', 'prep');
    // 未合格 → 仍是主线 campaign：起始 Token=min(建议预算, max(钱包, 保底))。
    expect(screen.getByTestId('prep-token-start')).toHaveTextContent('起始 Token 160');
    expect(screen.getByTestId('prep-token-start')).toHaveTextContent('钱包余额');
    expect(readSave().profile).toEqual({ tokenWallet: 700, lastSatisfaction: 66 });
    expect(readSave().progress.best['level-1']).toBeUndefined();
    expect(readSave().run).toBeNull();

    startCurrentPrep('all');
    expect(readSave().run?.state.resources.tokenLimit).toBe(160);
    expect(readSave().profile).toEqual({ tokenWallet: 700, lastSatisfaction: 66 });
  });

  it('标准模式重玩已通关关卡：练习预算、不写 profile/lastSatisfaction，仍按现有 best 规则写 progress', async () => {
    const existingBest = clearedBest(['level-1'], 1);
    seedSave({
      progress: {
        ...emptyProgress(),
        best: existingBest,
        seenConceptCards: ['level-1'],
      },
      prefs: { llmAssist: false },
      profile: { tokenWallet: 777, lastSatisfaction: 88 },
    });
    window.localStorage.setItem(INTRO_SEEN_KEY, '1');
    render(<App />);
    openLevelSelect();
    fireEvent.click(screen.getByRole('button', { name: /值班问答/ }));
    expect(screen.getByTestId('prep-token-start')).toHaveTextContent('建议预算');
    expect(screen.getByTestId('prep-token-start')).toHaveTextContent(`起始 Token 160`);
    expect(screen.getByTestId('prep-token-start')).toHaveTextContent('钱包 777');
    startCurrentPrep('all');
    expect(readSave().run?.state.resources.tokenLimit).toBe(160);

    winLevel1ViaUi();
    submitViaUi();
    expect(await screen.findByTestId('result-settlement')).toBeInTheDocument();
    expect(screen.getByTestId('result-settlement-status')).toHaveTextContent(
      '练习模式 · 不结算 Token',
    );
    expect(screen.getByTestId('result-leftover')).toHaveTextContent('—');
    expect(screen.getByTestId('result-recharge')).toHaveTextContent('—');
    expect(screen.getByTestId('result-next-wallet')).toHaveTextContent('—');
    expect(screen.getByTestId('result-wallet-balance')).toHaveTextContent('777');
    expect(screen.queryByTestId('result-growth')).toBeNull();
    expect(readSave().profile).toEqual({ tokenWallet: 777, lastSatisfaction: 88 });

    fireEvent.click(screen.getByRole('button', { name: '回大厅' }));
    await screen.findByTestId('level-select');
    const finalSave = readSave();
    expect(finalSave.profile).toEqual({ tokenWallet: 777, lastSatisfaction: 88 });
    expect(finalSave.run).toBeNull();
    // 练习通关按现有最佳成绩规则更新（总分高于旧记录时覆盖）。
    expect(finalSave.progress.best['level-1']?.total).toBeGreaterThan(existingBest['level-1']!.total);
    expect(finalSave.progress.best['level-1']?.stars).toBeGreaterThanOrEqual(1);
  });

  it('沙盒/每日/专家/短训：练习展示、不写 profile、不写满意度钱包', async () => {
    seedSave({
      progress: allUnlockedProgress({ sandbox: { best: 0, runs: 0 }, seenConceptCards: [] }),
      prefs: { llmAssist: false },
      profile: { tokenWallet: 555, lastSatisfaction: 44 },
    });
    render(<App />);
    openLevelSelect();
    fireEvent.click(screen.getByRole('button', { name: '专家模式' }));
    expect(screen.getByTestId('prep-token-start')).toHaveTextContent('专家紧预算');
    expect(screen.getByTestId('prep-token-start')).toHaveTextContent('起始 Token 128');
    startCurrentPrep('all');
    submitViaUi();
    expect(await screen.findByTestId('mission-debrief')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: '本局结果' }));
    expect(screen.getByTestId('result-settlement-status')).toHaveTextContent(
      '练习模式 · 不结算 Token',
    );
    expect(screen.getByTestId('result-next-wallet')).toHaveTextContent('—');
    fireEvent.click(screen.getByRole('button', { name: '回大厅' }));
    await screen.findByTestId('level-select');
    expect(readSave().profile).toEqual({ tokenWallet: 555, lastSatisfaction: 44 });
    expect(readSave().progress.best).toEqual({});
  });
});

describe('主线失败重试不扣钱包并保留上次挂载', () => {
  it('花费 30 Token 后失败重试：钱包不扣试错费，准备阶段保留上次挂载勾选', async () => {
    seedSave({
      progress: seedProgressSeenLevel1(),
      prefs: { llmAssist: false },
      profile: { tokenWallet: 500, lastSatisfaction: null },
    });
    render(<App />);
    enterLevel1AndStart();
    const mountedBefore = readSave().run!.state.mountedTools;
    expect(mountedBefore.length).toBeGreaterThan(0);
    performAction({ kind: 'tool', tool: 'search_docs', argsText: '{"query":"灰度"}' });
    expect(readSave().run?.state.resources.tokensSpent).toBe(30);
    submitViaUi();
    expect(await screen.findByTestId('mission-debrief')).toBeInTheDocument();
    expect(screen.getByTestId('retry-fee-note').textContent ?? '').not.toContain('10%');
    fireEvent.click(screen.getByRole('button', { name: '重试' }));
    expect(await screen.findByTestId('workbench')).toHaveAttribute('data-phase', 'prep');
    expect(readSave().profile).toEqual({ tokenWallet: 500, lastSatisfaction: null });
    for (const id of mountedBefore) {
      expect(screen.getByTestId(`mount-toggle-${id}`)).toBeChecked();
    }
  });

  it('失败后先点「放弃修正」再点「重试」或回大厅再进：钱包均不变（无绕过差异）', async () => {
    l5SaveWithPrereq();
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /继续上次/ }));
    const walletBefore = readSave().profile.tokenWallet;
    performAction({
      kind: 'tool',
      tool: 'deploy_release',
      argsText: L5_FATAL_DEPLOY,
    });
    expect(await screen.findByTestId('rescue-offer')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('rescue-decline'));
    expect(screen.queryByTestId('rescue-offer')).toBeNull();
    expect(readSave().profile.tokenWallet).toBe(walletBefore);
    expect(readSave().run).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: '重试' }));
    expect(await screen.findByTestId('workbench')).toHaveAttribute('data-phase', 'prep');
    expect(readSave().profile.tokenWallet).toBe(walletBefore);
  });
});
