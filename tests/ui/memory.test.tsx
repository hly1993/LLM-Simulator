import { fireEvent, screen } from '@testing-library/react';
import { canApply, createGame } from '../../src/engine/engine';
import { testLevel } from '../helpers/fixtures';
import { advanceTimersByTime, renderGame } from './helpers';

function checkboxByTitle(title: string): HTMLInputElement | undefined {
  return screen
    .getAllByRole('checkbox')
    .find((box) => box.closest('label')?.textContent?.startsWith(title)) as
    | HTMLInputElement
    | undefined;
}

function selectMemoryAction(): void {
  const tab = document.getElementById('action-tab-memory');
  if (!tab) throw new Error('memory action tab missing');
  fireEvent.click(tab);
}

describe('记忆选择失效与禁用原因', () => {
  it('槽位被淘汰后自动过滤 memorySel，压缩不再 invalid_target 且成功后清空选择', () => {
    vi.useFakeTimers();
    try {
      const level = testLevel({ capacity: 5 });
      renderGame({ level, llmAssist: false, client: null });

      selectMemoryAction();
      const userBox = checkboxByTitle('用户');
      const extBox = checkboxByTitle('外部内容');
      expect(userBox).toBeDefined();
      expect(extBox).toBeDefined();
      fireEvent.click(userBox!);
      fireEvent.click(extBox!);
      expect(checkboxByTitle('用户')?.checked).toBe(true);
      expect(checkboxByTitle('外部内容')?.checked).toBe(true);

      // 执行一次工具（并触发用户轮）插入 2 格：动态容量 = 玩家容量 10 - 挂载 5 = 5，淘汰最旧的 usr-1。
      fireEvent.click(document.getElementById('action-tab-tool')!);
      fireEvent.change(screen.getByTestId('tool-args'), {
        target: { value: JSON.stringify({ path: 'x.md' }) },
      });
      fireEvent.click(screen.getByRole('button', { name: /执行/ }));
      advanceTimersByTime(1000);
      expect(screen.queryByTestId('rejection-toast')).toBeNull();
      expect(screen.queryByTestId('slot-usr-1')).toBeNull();
      expect(screen.getByTestId('slot-mem-1')).toBeInTheDocument();
      expect(screen.getByTestId('slot-ext-1')).toBeInTheDocument();

      selectMemoryAction();
      expect(checkboxByTitle('用户')).toBeUndefined();
      expect(checkboxByTitle('外部内容')?.checked).toBe(true);
      expect(screen.getByRole('button', { name: '压缩为便签' })).not.toBeDisabled();
      fireEvent.click(screen.getByRole('button', { name: '压缩为便签' }));
      expect(screen.queryByTestId('rejection-toast')).toBeNull();
      expect(document.querySelectorAll('[data-testid^="note-"]').length).toBe(1);
      expect(screen.getByRole('button', { name: '压缩为便签' })).toBeDisabled();
    } finally {
      vi.useRealTimers();
    }
  });

  it('压缩成功后选择清空；已结束/记忆满等禁用状态与引擎一致', () => {
    renderGame();
    selectMemoryAction();
    fireEvent.click(checkboxByTitle('知识库索引')!);
    fireEvent.click(checkboxByTitle('旧记忆（摘要）')!);
    expect(screen.getByRole('button', { name: '压缩为便签' })).not.toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: '压缩为便签' }));
    expect(screen.queryByTestId('rejection-toast')).toBeNull();
    expect(screen.getByRole('button', { name: '压缩为便签' })).toBeDisabled();
    const remaining = screen.getAllByRole('checkbox') as HTMLInputElement[];
    expect(remaining.some((box) => box.checked)).toBe(false);
  });

  it('思考按钮禁用与 ActionDeck 使用同一原因，并阻止无效执行', () => {
    const base = testLevel();
    const level = testLevel({
      resources: { ...base.resources, tokenBudget: 30 },
    });
    renderGame({ level, llmAssist: false, client: null });
    const thinkTab = document.getElementById('action-tab-think');
    expect(thinkTab).not.toBeNull();
    fireEvent.click(thinkTab!);
    const execute = screen.getByRole('button', { name: '执行思考' });
    expect(execute).not.toBeDisabled();

    // 聚焦花 8 token 后，8 + 25 > 30：思考动作禁用并给出同一原因（ActionDeck 标签展示）。
    fireEvent.click(screen.getByTestId('slot-mem-1'));
    fireEvent.click(screen.getByTestId('focus-execute'));
    const reason = 'token 预算不够思考。';
    const disabledThinkTab = document.getElementById('action-tab-think');
    expect(disabledThinkTab).toHaveAttribute('aria-disabled', 'true');
    expect(disabledThinkTab?.textContent).toContain(reason);
    // 禁用动作不可再被选中/执行。
    fireEvent.click(disabledThinkTab!);
    expect(document.getElementById('action-tab-think')).toHaveAttribute('aria-selected', 'false');
    fireEvent.keyDown(document, { key: '2' });
    expect(document.getElementById('action-tab-think')).toHaveAttribute('aria-selected', 'false');
  });

  it('说话按钮禁用原因与 ActionDeck/Composer 一致', () => {
    const base = testLevel();
    const level = testLevel({
      resources: { ...base.resources, tokenBudget: 5 },
    });
    renderGame({ level, llmAssist: false, client: null });
    const reason = 'token 预算不够说话。';
    expect(screen.getByTestId('composer-disabled-reason')).toHaveTextContent(reason);
    expect(screen.getByRole('button', { name: /说出口/ })).toBeDisabled();
    expect(document.getElementById('action-tab-speak')?.textContent).toContain(reason);
    expect(document.getElementById('action-tab-speak')).toHaveAttribute('aria-disabled', 'true');
  });

  it('记忆压缩按引擎可执行性禁用：预算不足只禁压缩、仍允许免费丢弃', () => {
    const base = testLevel();
    const level = testLevel({
      resources: { ...base.resources, tokenBudget: 10 },
    });
    renderGame({ level, llmAssist: false, client: null });
    selectMemoryAction();
    fireEvent.click(checkboxByTitle('用户')!);
    expect(canApply(createGame(level), { kind: 'memory', op: 'compress', slotIds: ['usr-1'], fidelity: 'verbatim' })).toBe(
      'insufficient_tokens',
    );
    expect(screen.getByRole('button', { name: '压缩为便签' })).toBeDisabled();
    expect(screen.getByTestId('memory-compress-reason')).toHaveTextContent(
      'token 预算不够执行这个动作。',
    );
    expect(screen.getByRole('button', { name: '直接丢弃' })).not.toBeDisabled();
  });
});
