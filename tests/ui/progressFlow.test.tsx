import { fireEvent, render, screen } from '@testing-library/react';
import { App } from '../../src/App';
import { SAVE_KEY } from '../../src/storage/keys';

function playLevelOneThroughUi(): void {
  fireEvent.click(screen.getByRole('button', { name: /进入运行时/ }));
  fireEvent.click(screen.getByTestId('slot-mem-1'));
  fireEvent.click(screen.getByRole('tab', { name: /说话/ }));
  fireEvent.click(screen.getByLabelText(/这个项目叫「灯塔夜航」/));
  fireEvent.click(screen.getByLabelText(/测试用 npm test 跑/));
  fireEvent.click(screen.getByRole('button', { name: '说出这段话' }));
  fireEvent.click(screen.getByRole('button', { name: /提交/ }));
  fireEvent.click(screen.getByRole('button', { name: /确认提交/ }));
}

describe('进度闭环（App 级）', () => {
  it('通关第 1 关 → 结算 → 下一关 → 解锁第 2 关并写入最佳成绩', () => {
    const { unmount } = render(<App />);
    playLevelOneThroughUi();

    const dialog = screen.getByRole('dialog');
    expect(dialog.textContent).toContain('交付通过');

    fireEvent.click(screen.getByRole('button', { name: /下一关/ }));
    expect(screen.getByText('读档')).toBeInTheDocument();
    unmount();

    const raw = window.localStorage.getItem(SAVE_KEY) ?? '{}';
    const save = JSON.parse(raw) as {
      progress: { best: Record<string, { stars: number; total: number }>; unlocked: string[] };
      run: unknown;
    };
    expect(save.progress.best['level-1']?.stars).toBeGreaterThanOrEqual(1);
    expect(save.progress.unlocked).toContain('level-2');
    expect(save.run).not.toBeNull();
  });

  it('失败（幻觉）也会写入进度但不解锁下一关', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /进入运行时/ }));
    fireEvent.click(screen.getByRole('tab', { name: /说话/ }));
    fireEvent.click(screen.getByLabelText(/测试用 Jest 跑/));
    fireEvent.click(screen.getByRole('button', { name: '说出这段话' }));

    const dialog = screen.getByRole('dialog');
    expect(dialog.textContent).toContain('交付失败');
    expect(dialog.textContent).toContain('你说了没有依据的话');
    expect(screen.queryByRole('button', { name: /下一关/ })).toBeNull();

    const raw = window.localStorage.getItem(SAVE_KEY) ?? '{}';
    const save = JSON.parse(raw) as { progress: { unlocked: string[]; best: Record<string, unknown> } };
    expect(save.progress.unlocked).not.toContain('level-2');
    expect(save.progress.best['level-1']).toBeDefined();
  });
});
