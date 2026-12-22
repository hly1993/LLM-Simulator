import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearAllAnimationSeen,
  hasSeenEpisode,
  hasSeenGameAnimation,
} from '../../src/storage/gameAnimationSeen';
import { makePlayingVm, makePrepVm } from './fixtures';
import { LEVELS } from '../../src/levels';
import { installCanvasMock, type CanvasMockHandle } from '../helpers/canvasMock';
import { renderWorkbench } from './workbenchHelpers';

let canvasMock: CanvasMockHandle;
type Frame = (ts: number) => void;

beforeEach(() => {
  canvasMock = installCanvasMock();
  vi.stubGlobal('requestAnimationFrame', (_cb: Frame): number => 1);
  vi.stubGlobal('cancelAnimationFrame', (_id: number): void => undefined);
});

afterEach(() => {
  cleanup();
  canvasMock.restore();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('概念卡与动画浮层（§6.2 / §8.8）', () => {
  it('强制概念卡：打开→关闭调用 onConceptSeen；手动「概念」入口可再次打开', () => {
    const { actions } = renderWorkbench(makePlayingVm({ forcedConcept: true }));
    expect(screen.getByTestId('concept-card')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '开始' }));
    expect(screen.queryByTestId('concept-card')).toBeNull();
    expect(actions.onConceptSeen).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: '概念' }));
    expect(screen.getByTestId('concept-card')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '跳过简报' }));
    expect(actions.onConceptSeen).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: '概念' }));
    fireEvent.click(screen.getByRole('button', { name: '开始' }));
    expect(actions.onConceptSeen).toHaveBeenCalledTimes(2);
  });

  it('不再自动弹动画浮层；手动打开后未播完就关闭不写已看', async () => {
    clearAllAnimationSeen();
    const { actions } = renderWorkbench(makePlayingVm());
    expect(screen.queryByTestId('game-animation-modal')).toBeNull();
    fireEvent.click(screen.getByTestId('open-game-animation'));
    expect(await screen.findByTestId('game-animation-modal')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('game-animation-close'));
    expect(screen.queryByTestId('game-animation-modal')).toBeNull();
    expect(hasSeenEpisode('attention')).toBe(false);
    expect(hasSeenGameAnimation()).toBe(false);
    expect(actions.onAnimationSeen).not.toHaveBeenCalled();
    expect(screen.queryByTestId('concept-card')).toBeNull();
  });

  it('quickMode 不自动弹出动画浮层，也不写已看标记', () => {
    clearAllAnimationSeen();
    const { actions } = renderWorkbench(makePlayingVm({ quickMode: true }));
    expect(screen.queryByTestId('game-animation-modal')).toBeNull();
    expect(hasSeenEpisode('attention')).toBe(false);
    expect(hasSeenGameAnimation()).toBe(false);
    expect(actions.onAnimationSeen).not.toHaveBeenCalled();
  });

  it('forcedConcept 直接显示概念卡，不自动叠动画浮层', async () => {
    clearAllAnimationSeen();
    const { actions } = renderWorkbench(makePlayingVm({ forcedConcept: true }));
    expect(screen.getByTestId('concept-card')).toBeInTheDocument();
    expect(screen.queryByTestId('game-animation-modal')).toBeNull();
    expect(actions.onAnimationSeen).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: '开始' }));
    expect(actions.onConceptSeen).toHaveBeenCalled();
  });

  it('手动「推理动画」入口打开浮层；未播完关闭不调用 onAnimationSeen', async () => {
    clearAllAnimationSeen();
    const { actions } = renderWorkbench(makePlayingVm());
    expect(screen.queryByTestId('game-animation-modal')).toBeNull();
    fireEvent.click(screen.getByTestId('open-game-animation'));
    expect(await screen.findByTestId('game-animation-modal')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('game-animation-close'));
    expect(screen.queryByTestId('game-animation-modal')).toBeNull();
    expect(actions.onAnimationSeen).not.toHaveBeenCalled();
    expect(hasSeenGameAnimation() || hasSeenEpisode('attention')).toBe(false);
  });
});

describe('帮助、提交确认、撤回确认与时间线抽屉（§6.2）', () => {
  it('帮助打开/关闭并把焦点还给入口；打开时全局快捷键停用', () => {
    renderWorkbench();
    const help = screen.getByTestId('help-button');
    help.focus();
    fireEvent.click(help);
    expect(screen.getByTestId('shortcut-help')).toBeInTheDocument();
    fireEvent.keyDown(document.body, { key: '2' });
    expect(document.getElementById('action-tab-think')).toHaveAttribute('aria-selected', 'false');
    fireEvent.click(screen.getByRole('button', { name: '关闭' }));
    expect(screen.queryByTestId('shortcut-help')).toBeNull();
    expect(help).toHaveFocus();
  });

  it('提交二次确认：取消/再次点击/Esc 都能取消，确认后调用 onAction submit', () => {
    const { actions } = renderWorkbench();
    fireEvent.click(screen.getByTestId('submit-button'));
    expect(screen.getByTestId('submit-hint')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '取消' }));
    expect(screen.queryByTestId('submit-hint')).toBeNull();
    fireEvent.click(screen.getByTestId('submit-button'));
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(screen.queryByTestId('submit-hint')).toBeNull();
    fireEvent.click(screen.getByTestId('submit-button'));
    fireEvent.click(screen.getByTestId('confirm-submit'));
    expect(actions.onAction).toHaveBeenCalledWith({ kind: 'submit' });
  });

  it('撤回二次确认：取消不触发，确认后调用 onUndo；不可撤回时按钮禁用', () => {
    const blocked = renderWorkbench(makePlayingVm());
    expect(screen.getByTestId('undo-button')).toBeDisabled();
    blocked.renderResult.unmount();

    const vm = makePlayingVm({ game: { undoCheck: { ok: true } } });
    const { actions } = renderWorkbench(vm);
    fireEvent.click(screen.getByTestId('undo-button'));
    expect(screen.getByTestId('undo-confirm')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '取消' }));
    expect(screen.queryByTestId('undo-confirm')).toBeNull();
    expect(actions.onUndo).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId('undo-button'));
    fireEvent.click(screen.getByRole('button', { name: '确认撤回' }));
    expect(actions.onUndo).toHaveBeenCalled();
  });

  it('详细模式入口调用 onToggleDetail；事件时间线抽屉可展开/收起', () => {
    const { actions } = renderWorkbench();
    fireEvent.click(screen.getByTestId('detail-toggle'));
    expect(actions.onToggleDetail).toHaveBeenCalled();
    expect(screen.queryByTestId('timeline-drawer')).toBeNull();
    fireEvent.click(screen.getByTestId('timeline-toggle'));
    const drawer = screen.getByTestId('timeline-drawer');
    expect(drawer).toBeInTheDocument();
    expect(screen.getByTestId('timeline')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('timeline-toggle'));
    expect(screen.queryByTestId('timeline-drawer')).toBeNull();
  });
});

describe('概念卡 TOOLKIT 区块', () => {
  it('准备阶段未挂载任何工具时也列出本关可用工具，practice 不重复出现两遍', () => {
    const vm = makePrepVm({ mountedTools: [], forcedConcept: true, level: LEVELS['level-1'] });
    renderWorkbench(vm);
    const toolkit = screen.getByTestId('brief-toolkit');
    expect(toolkit.querySelectorAll('.concept__tool').length).toBe(2);
    const parts = (toolkit.textContent ?? '').split(vm.level.conceptCard.practice);
    expect(parts.length - 1).toBe(1);
  });
});
