import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { applyAction, createGame } from '../../src/engine/engine';
import { level1 } from '../../src/levels/level1-qa';
import { renderGame } from './helpers';

describe('GameScreen（v2）', () => {
  it('三列骨架 + 聊天 + 输入 + 效果窗占位齐备', () => {
    renderGame();
    expect(screen.getByTestId('pipeline-rail')).toBeInTheDocument();
    expect(screen.getByTestId('console')).toBeInTheDocument();
    expect(screen.getByTestId('brief')).toBeInTheDocument();
    expect(screen.getByTestId('chat')).toBeInTheDocument();
    expect(screen.getByTestId('effect-window')).toHaveTextContent('之前 → 之后');
    expect(screen.getByTestId('footer')).toBeInTheDocument();
    expect(screen.getByText(/步骤 0\/8/)).toBeInTheDocument();
  });

  it('概念卡首次强制出现，点「开始」后关闭并记录', async () => {
    const { props } = renderGame({ forcedConcept: true });
    const dialog = screen.getByRole('dialog', { name: /接地/ });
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

  it('能从存档状态继续（初始 state 生效）', () => {
    const state = applyAction(createGame(level1), {
      kind: 'think',
      target: { topic: 'plan' },
    }).state;
    renderGame({ initialState: state });
    expect(screen.getByText(/步骤 1\/8/)).toBeInTheDocument();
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
