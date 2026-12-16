import { fireEvent, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { makePlayingVm, makeWaiting } from '../../src/ui/workbench/fixtures';
import { actionTab, renderWorkbench } from './workbenchHelpers';

describe('响应等待：可见进度与无障碍（AC-WB-07 / §6.2）', () => {
  it('聊天流内显示 role=status / aria-live=polite 的响应中提示与进度条', () => {
    renderWorkbench(makePlayingVm({ game: { waiting: makeWaiting() } }));
    const pending = screen.getByTestId('response-pending');
    expect(pending).toHaveAttribute('role', 'status');
    expect(pending).toHaveAttribute('aria-live', 'polite');
    expect(pending).toHaveAttribute('data-action', 'tool');
    expect(pending.textContent).toBe('响应中 · 调用工具 · 代码子 Agent · 预计 3.0 秒');
    const center = screen.getByTestId('workbench-center');
    expect(center.contains(pending)).toBe(true);
    const progress = screen.getByTestId('response-progress');
    expect(progress.className).toContain('wb-response__bar--animated');
    expect(progress.style.animationDuration).toBe('3s');
  });

  it('说话 / 思考等待的标签与预计时长来自 waiting', () => {
    const speak = renderWorkbench(
      makePlayingVm({
        game: {
          waiting: {
            actionKind: 'speak',
            label: '说话',
            baseSeconds: 0.6,
            totalSeconds: 0.6,
          },
        },
      }),
    );
    expect(screen.getByTestId('response-pending').textContent).toBe(
      '响应中 · 说话 · 预计 0.6 秒',
    );
    expect(screen.getByTestId('response-pending')).toHaveAttribute('data-action', 'speak');
    speak.renderResult.unmount();

    renderWorkbench(
      makePlayingVm({
        game: {
          waiting: {
            actionKind: 'think',
            label: '思考',
            baseSeconds: 0.9,
            totalSeconds: 0.9,
          },
        },
      }),
    );
    expect(screen.getByTestId('response-pending').textContent).toBe(
      '响应中 · 思考 · 预计 0.9 秒',
    );
    expect(screen.getByTestId('response-progress').style.animationDuration).toBe('0.9s');
  });

  it('等待期间锁定动作、输入、提交、撤回、槽卡、文件与工具调用', () => {
    const vm = makePlayingVm({
      game: { waiting: makeWaiting(), undoCheck: { ok: true } },
    });
    const { actions } = renderWorkbench(vm);
    for (const kind of ['focus', 'think', 'speak', 'tool', 'memory']) {
      expect(actionTab(kind)).toHaveAttribute('aria-disabled', 'true');
    }
    fireEvent.click(actionTab('think'));
    expect(actionTab('think')).toHaveAttribute('aria-selected', 'false');

    expect(screen.getByTestId('composer-input')).toBeDisabled();
    expect(screen.getByTestId('composer-disabled-reason').textContent).toContain('等待');
    expect(screen.getByTestId('submit-button')).toBeDisabled();
    expect(screen.getByTestId('undo-button')).toBeDisabled();
    expect(screen.getByTestId('tool-call-read_file')).toBeDisabled();
    expect(screen.getByTestId('file-read-f-unread')).toBeDisabled();
    expect(screen.getByTestId('slot-usr-1')).toBeDisabled();

    fireEvent.click(screen.getByTestId('slot-usr-1'));
    expect(actionTab('focus')).toHaveAttribute('aria-selected', 'false');
    fireEvent.click(screen.getByTestId('tool-call-code_subagent'));
    expect(actionTab('tool')).toHaveAttribute('aria-selected', 'false');
    fireEvent.click(screen.getByTestId('file-read-f-unread'));
    expect(actionTab('tool')).toHaveAttribute('aria-selected', 'false');
    expect(actions.onAction).not.toHaveBeenCalled();
  });

  it('等待期间工具编辑器与聚焦编辑器禁用并给出原因', () => {
    const { actions, rerenderWith } = renderWorkbench(makePlayingVm());
    fireEvent.click(actionTab('tool'));
    expect(screen.getByTestId('tool-args')).not.toBeDisabled();
    rerenderWith(makePlayingVm({ game: { waiting: makeWaiting() } }));
    expect(screen.getByTestId('tool-args')).toBeDisabled();
    expect(screen.getByTestId('tool-disabled-reason').textContent).toContain('等待');
    fireEvent.click(screen.getByRole('button', { name: /执行/ }));
    expect(actions.onAction).not.toHaveBeenCalled();
    rerenderWith(makePlayingVm());
    expect(screen.getByTestId('tool-args')).not.toBeDisabled();

    fireEvent.click(screen.getByTestId('slot-usr-1'));
    expect(screen.getByTestId('focus-execute')).not.toBeDisabled();
    rerenderWith(makePlayingVm({ game: { waiting: makeWaiting() } }));
    expect(screen.getByTestId('focus-execute')).toBeDisabled();
    fireEvent.click(screen.getByTestId('focus-execute'));
    expect(actions.onAction).not.toHaveBeenCalled();
  });

  it('reduceMotion / quickMode：进度静态化、无动画 class 与内联时长，但文本时长不变', () => {
    const reduced = renderWorkbench(
      makePlayingVm({ reduceMotion: true, game: { waiting: makeWaiting() } }),
    );
    expect(screen.getByTestId('workbench')).toHaveAttribute('data-reduce-motion', 'true');
    const pending = screen.getByTestId('response-pending');
    expect(pending.textContent).toContain('预计 3.0 秒');
    const progress = screen.getByTestId('response-progress');
    expect(progress.className).not.toContain('--animated');
    expect(progress.className).toContain('--static');
    expect(progress.style.animationDuration).toBe('');
    reduced.renderResult.unmount();

    renderWorkbench(makePlayingVm({ quickMode: true, game: { waiting: makeWaiting() } }));
    expect(screen.getByTestId('response-pending').textContent).toContain('预计 3.0 秒');
    const quickProgress = screen.getByTestId('response-progress');
    expect(quickProgress.className).not.toContain('--animated');
    expect(quickProgress.className).toContain('--static');
    expect(quickProgress.style.animationDuration).toBe('');
  });

  it('waiting 消失后焦点恢复到当前编辑器首个控件（说话→输入框，思考→主题）', () => {
    const { rerenderWith } = renderWorkbench(makePlayingVm());
    rerenderWith(makePlayingVm({ game: { waiting: makeWaiting() } }));
    expect(screen.getByTestId('response-pending')).toBeInTheDocument();
    rerenderWith(makePlayingVm());
    expect(screen.queryByTestId('response-pending')).toBeNull();
    expect(screen.getByTestId('composer-input')).toHaveFocus();

    fireEvent.click(actionTab('think'));
    rerenderWith(makePlayingVm({ game: { waiting: makeWaiting() } }));
    rerenderWith(makePlayingVm());
    expect(screen.getByTestId('think-topic')).toHaveFocus();
  });

  it('等待期间记忆编辑器锁定（复选框/保真度/压缩/丢弃），结束后恢复', () => {
    const { actions, rerenderWith } = renderWorkbench(makePlayingVm());
    fireEvent.click(actionTab('memory'));
    const editor = screen.getByTestId('memory-editor');
    expect(screen.getByRole('checkbox', { name: /用户报告/ })).not.toBeDisabled();
    rerenderWith(makePlayingVm({ game: { waiting: makeWaiting() } }));
    expect(screen.getByRole('checkbox', { name: /用户报告/ })).toBeDisabled();
    expect(screen.getByRole('button', { name: '压缩为便签' })).toBeDisabled();
    expect(screen.getByRole('button', { name: '直接丢弃' })).toBeDisabled();
    expect(screen.getByTestId('memory-disabled-reason').textContent).toContain('等待');
    fireEvent.click(screen.getByRole('button', { name: '直接丢弃' }));
    expect(actions.onAction).not.toHaveBeenCalled();
    rerenderWith(makePlayingVm());
    expect(editor).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: /用户报告/ })).not.toBeDisabled();
  });

  it('waiting=null 时恢复正常操作', () => {
    renderWorkbench(makePlayingVm());
    expect(screen.queryByTestId('response-pending')).toBeNull();
    expect(actionTab('speak')).toHaveAttribute('aria-disabled', 'false');
    expect(screen.getByTestId('composer-input')).not.toBeDisabled();
    expect(screen.getByTestId('submit-button')).not.toBeDisabled();
    fireEvent.click(screen.getByTestId('slot-usr-1'));
    expect(actionTab('focus')).toHaveAttribute('aria-selected', 'true');
  });
});
