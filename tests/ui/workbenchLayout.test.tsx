/// <reference types="node" />
import { fireEvent, screen, within } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { makePlayingVm, makePrepVm } from '../../src/ui/workbench/fixtures';
import { actionTab, renderWorkbench } from './workbenchHelpers';

const readCss = (name: string): string =>
  readFileSync(resolve(process.cwd(), 'src/styles', name), 'utf8');
const layoutCss = readCss('layout.css');
const componentsCss = readCss('components.css');

function blockOf(css: string, selector: string): string {
  const index = css.indexOf(selector);
  if (index < 0) throw new Error(`selector not found: ${selector}`);
  const open = css.indexOf('{', index);
  const close = css.indexOf('}', open);
  if (open < 0 || close < 0) throw new Error(`block not closed: ${selector}`);
  return css.slice(open + 1, close);
}

describe('工作台布局（AC-WB-01）', () => {
  it('聊天居中：唯一 main、左右 aside、底部属性区、顶栏与能力标签', () => {
    renderWorkbench();
    const main = screen.getAllByRole('main');
    expect(main).toHaveLength(1);
    expect(main[0]).toBe(screen.getByTestId('workbench-center'));
    expect(main[0]?.tagName).toBe('MAIN');

    const left = screen.getByTestId('workbench-left');
    const right = screen.getByTestId('tools-panel');
    expect(left.tagName).toBe('ASIDE');
    expect(right.tagName).toBe('ASIDE');
    expect(left).toHaveAttribute('aria-label', '文件与上下文');
    expect(right).toHaveAttribute('aria-label', '工具');
    expect(screen.getByRole('complementary', { name: '文件与上下文' })).toBe(left);
    expect(screen.getByRole('complementary', { name: '工具' })).toBe(right);

    const footer = screen.getByTestId('footer');
    expect(footer.tagName).toBe('FOOTER');
    expect(footer).toHaveAttribute('aria-label', '属性');
    expect(screen.getByTestId('attribute-bar')).toBeInTheDocument();
    expect(within(footer).getByTestId('resource-bar')).toBeInTheDocument();

    const root = screen.getByTestId('workbench');
    expect(root).toHaveAttribute('data-phase', 'playing');
    expect(root).toHaveAttribute('data-reduce-motion', 'false');

    const topbar = screen.getByTestId('workbench-topbar');
    expect(within(topbar).getByTestId('capability-label').textContent).toContain(
      '能力测试：工具调用 / 迭代验证',
    );
    expect(topbar.textContent).toContain('把红变绿');
    expect(topbar.textContent).not.toMatch(/TKN|ATT/);
    expect(screen.queryByTestId('hud-telemetry')).toBeNull();
    expect(screen.getByTestId('viewport-warning').textContent).toContain('1024');
  });

  it('5 个动作位于输入区，提交位于顶栏且不属于 5 动作', () => {
    renderWorkbench();
    const center = screen.getByTestId('workbench-center');
    const dock = screen.getByTestId('input-dock');
    expect(center.contains(dock)).toBe(true);
    const deck = screen.getByTestId('action-deck');
    expect(dock.contains(deck)).toBe(true);
    const tabs = within(deck).getAllByRole('tab');
    expect(tabs).toHaveLength(5);
    for (const tab of tabs) expect(tab.tagName).toBe('BUTTON');

    const topbar = screen.getByTestId('workbench-topbar');
    const submit = screen.getByTestId('submit-button');
    expect(topbar.contains(submit)).toBe(true);
    expect(dock.contains(submit)).toBe(false);
    expect(within(deck).queryByTestId('submit-button')).toBeNull();
  });

  it('底部属性区展示玩家属性：上下文占用/速度/智力/Token/上次满意度', () => {
    const vm = makePlayingVm({
      player: {
        contextCapacity: 12,
        contextUsed: 9,
        mountedCount: 4,
        reasoningSpeed: 1,
        intelligence: 6,
        maxIntelligence: 13,
        tokenWallet: 700,
        tokenLimit: 700,
        tokensAvailable: 620,
        suggestedBudget: 260,
        lastSatisfaction: 83,
      },
    });
    renderWorkbench(vm);
    expect(screen.getByTestId('context-usage').textContent).toContain('9/12');
    expect(screen.getByTestId('player-speed').textContent).toContain('1.0x');
    expect(screen.getByTestId('player-intelligence').textContent).toContain('6/13');
    const token = screen.getByTestId('player-token').textContent ?? '';
    expect(token).toContain('700');
    expect(token).toContain('620');
    expect(token).toContain('260');
    expect(screen.getByTestId('player-last-satisfaction').textContent).toContain('83');
  });

  it('上次满意度为空时显示破折号；prep 阶段属性区同样常显', () => {
    renderWorkbench(makePrepVm());
    expect(screen.getByTestId('workbench')).toHaveAttribute('data-phase', 'prep');
    expect(screen.getByTestId('player-last-satisfaction').textContent).toContain('—');
    expect(screen.getByTestId('attribute-bar')).toBeInTheDocument();
    expect(screen.getByTestId('context-usage').textContent).toContain('5/10');
  });

  it('数据减少动效：reduceMotion 或 quickMode 写入根节点 data-reduce-motion', () => {
    const reduced = renderWorkbench(makePlayingVm({ reduceMotion: true }));
    expect(screen.getByTestId('workbench')).toHaveAttribute('data-reduce-motion', 'true');
    reduced.renderResult.unmount();
    renderWorkbench(makePlayingVm({ quickMode: true }));
    expect(screen.getByTestId('workbench')).toHaveAttribute('data-reduce-motion', 'true');
  });
});

describe('工作台响应式与样式契约（1600×1000 / 1024×768）', () => {
  it('三栏网格 + 底部全宽，侧栏内部滚动、无横向溢出策略', () => {
    const root = blockOf(layoutCss, '.game-layout.workbench {');
    expect(root).toMatch(
      /grid-template-columns:\s*minmax\(220px,\s*20%\)\s+minmax\(0,\s*1fr\)\s+minmax\(220px,\s*22%\)/,
    );
    expect(root).toMatch(/grid-template-areas:\s*'top top top'\s*'left center right'\s*'foot foot foot'/);
    expect(root).toContain('height: 100vh');
    expect(root).toContain('overflow: hidden');

    const left = blockOf(layoutCss, '.wb-left {');
    expect(left).toContain('overflow-y: auto');
    expect(left).toContain('min-height: 0');
    const right = blockOf(layoutCss, '.wb-right {');
    expect(right).toContain('overflow-y: auto');
    expect(right).toContain('min-height: 0');
    const center = blockOf(layoutCss, '.wb-center {');
    expect(center).toContain('min-width: 0');
    expect(center).toContain('min-height: 0');

    // 1024–1279px 仍保持三栏可读（不隐藏工具区）。
    const narrow = layoutCss.slice(layoutCss.indexOf('@media (max-width: 1279px)'));
    expect(narrow).toMatch(
      /\.game-layout\.workbench\s*\{[^}]*grid-template-columns:\s*minmax\([^)]*\)\s+minmax\(0,\s*1fr\)\s+minmax\(/,
    );
    expect(layoutCss).toContain('@media (max-width: 1023px)');
    expect(layoutCss).toMatch(/\.viewport-warning\s*\{[\s\S]*?display:\s*none/);
  });

  it('响应等待进度条有动画与 reduced-motion/快速模式静态化规则', () => {
    expect(componentsCss).toContain('.wb-response__bar--animated');
    expect(componentsCss).toMatch(/@keyframes wb-response-grow/);
    expect(componentsCss).toMatch(
      /\[data-reduce-motion='true'\]\s+\.wb-response__bar--animated\s*\{[^}]*animation:\s*none/,
    );
    expect(componentsCss).toMatch(
      /@media \(prefers-reduced-motion: reduce\)\s*\{[\s\S]*?\.wb-response__bar--animated\s*\{[^}]*animation:\s*none/,
    );
  });

  it('矮视口允许整页滚动，输入区最多占中央 50%，不裁切聊天流', () => {
    // 输入区不能再用 58vh/52vh 把聊天流挤到不可见。
    expect(componentsCss).toMatch(/\.wb-input-dock\s*\{[^}]*max-height:\s*50%/s);
    expect(componentsCss).not.toMatch(/\.wb-input-dock\s*\{[^}]*max-height:\s*(?:58|52)vh/s);

    const shortIndex = layoutCss.indexOf('@media (max-height: 760px)');
    expect(shortIndex).toBeGreaterThanOrEqual(0);
    const short = layoutCss.slice(shortIndex);
    expect(short).toMatch(/\.game-layout\.workbench\s*\{[^}]*height:\s*auto/s);
    expect(short).toMatch(/\.game-layout\.workbench\s*\{[^}]*overflow:\s*visible/s);
    expect(short).toMatch(/\.game-layout\.workbench \.wb-center\s*\{[^}]*overflow:\s*visible/s);
    expect(short).toMatch(/\.game-layout\.workbench \.wb-stream\s*\{[^}]*overflow-y:\s*visible/s);
    expect(short).toMatch(/\.game-layout\.workbench \.wb-input-dock\s*\{[^}]*max-height:\s*none/s);
  });

  it('运行阶段任务简报默认展开在左列，不占用中央聊天列高度', () => {
    renderWorkbench();
    const center = screen.getByTestId('workbench-center');
    const left = screen.getByTestId('workbench-left');
    const brief = screen.getByTestId('brief-drawer');
    expect(left.contains(brief)).toBe(true);
    expect(center.contains(brief)).toBe(false);
    expect(within(brief).getByTestId('goal-list')).toBeInTheDocument();
    expect(center.contains(screen.getByTestId('chat'))).toBe(true);
    expect(center.contains(screen.getByTestId('input-dock'))).toBe(true);

    fireEvent.click(screen.getByTestId('brief-toggle'));
    expect(screen.queryByTestId('brief-drawer')).toBeNull();
    fireEvent.click(screen.getByTestId('brief-toggle'));
    expect(screen.getByTestId('brief-drawer')).toBeInTheDocument();
  });

  it('聊天流有保底可视高度，输入区可收缩，简报高度仍受 34vh 限制', () => {
    const stream = blockOf(componentsCss, '.wb-stream {');
    expect(stream).toContain('min-height: 180px');
    const dock = blockOf(componentsCss, '.wb-input-dock {');
    expect(dock).toMatch(/flex:\s*0 1 auto/);
    expect(dock).toContain('min-height: 0');
    expect(dock).toContain('max-height: 50%');
    const brief = blockOf(componentsCss, '.wb-brief {');
    expect(brief).toContain('max-height: 34vh');
    expect(brief).toContain('overflow-y: auto');
  });

  it('窄屏 matchMedia 下结构仍保留唯一 main 与左右工具区', () => {
    const original = window.matchMedia;
    window.matchMedia = ((query: string) => ({
      matches: /1279|1023/.test(query),
      media: query,
      onchange: null,
      addListener: () => undefined,
      removeListener: () => undefined,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      dispatchEvent: () => false,
    })) as typeof window.matchMedia;
    try {
      renderWorkbench();
      expect(screen.getAllByRole('main')).toHaveLength(1);
      expect(screen.getByTestId('tools-panel').tagName).toBe('ASIDE');
      expect(screen.getByTestId('workbench-left').tagName).toBe('ASIDE');
      expect(screen.getByTestId('workbench').className).toContain('game-layout');
      expect(screen.getByTestId('workbench').className).toContain('workbench');
    } finally {
      window.matchMedia = original;
    }
  });
});

describe('工作台键盘与焦点（AC-WB-01 / §6.2）', () => {
  it('数字键 1–5 切换动作，动作入口为原生 button 且无正 tabindex', () => {
    renderWorkbench();
    fireEvent.keyDown(document.body, { key: '1' });
    expect(actionTab('focus')).toHaveAttribute('aria-selected', 'true');
    fireEvent.keyDown(document.body, { key: '2' });
    expect(actionTab('think')).toHaveAttribute('aria-selected', 'true');
    fireEvent.keyDown(document.body, { key: '3' });
    expect(actionTab('speak')).toHaveAttribute('aria-selected', 'true');
    fireEvent.keyDown(document.body, { key: '4' });
    expect(actionTab('tool')).toHaveAttribute('aria-selected', 'true');
    fireEvent.keyDown(document.body, { key: '5' });
    expect(actionTab('memory')).toHaveAttribute('aria-selected', 'true');

    const tabs = within(screen.getByTestId('action-deck')).getAllByRole('tab');
    for (const tab of tabs) {
      expect(tab.tagName).toBe('BUTTON');
      expect(tab.tabIndex).toBeLessThanOrEqual(0);
    }
    for (const element of Array.from(document.querySelectorAll('[tabindex]'))) {
      expect(Number(element.getAttribute('tabindex'))).toBeLessThanOrEqual(0);
    }
  });

  it('Alt+1/Alt+2 切说话/工具页签，Alt+D 切详细模式', () => {
    const { actions } = renderWorkbench();
    fireEvent.keyDown(document.body, { key: '4' });
    fireEvent.keyDown(document.body, { key: '1', altKey: true });
    expect(actionTab('speak')).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByTestId('tab-speak')).toBeInTheDocument();
    fireEvent.keyDown(document.body, { key: '2', altKey: true });
    expect(actionTab('tool')).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByTestId('tab-tool')).toHaveAttribute('aria-selected', 'true');
    fireEvent.keyDown(document.body, { key: 'd', altKey: true });
    expect(actions.onToggleDetail).toHaveBeenCalled();
  });

  it('s 提交二次确认、Esc 取消；确认后调用 onAction submit', () => {
    const { actions } = renderWorkbench();
    fireEvent.keyDown(document.body, { key: 's' });
    expect(screen.getByTestId('submit-hint')).toBeInTheDocument();
    expect(screen.getByTestId('confirm-submit')).toBeInTheDocument();
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(screen.queryByTestId('submit-hint')).toBeNull();
    fireEvent.keyDown(document.body, { key: 's' });
    fireEvent.click(screen.getByTestId('confirm-submit'));
    expect(actions.onAction).toHaveBeenCalledWith({ kind: 'submit' });
    expect(screen.queryByTestId('submit-hint')).toBeNull();
  });

  it('u 撤回二次确认（可撤销时）、Esc 取消、确认后调用 onUndo', () => {
    const vm = makePlayingVm({ game: { undoCheck: { ok: true } } });
    const { actions } = renderWorkbench(vm);
    fireEvent.keyDown(document.body, { key: 'u' });
    expect(screen.getByTestId('undo-confirm')).toBeInTheDocument();
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(screen.queryByTestId('undo-confirm')).toBeNull();
    fireEvent.keyDown(document.body, { key: 'u' });
    fireEvent.click(screen.getByRole('button', { name: '确认撤回' }));
    expect(actions.onUndo).toHaveBeenCalled();
  });

  it('? 打开/关闭帮助，t 聚焦底部属性区，Esc 取消当前动作选择', () => {
    renderWorkbench();
    fireEvent.keyDown(document.body, { key: '?' });
    expect(screen.getByTestId('shortcut-help')).toBeInTheDocument();
    fireEvent.keyDown(document.body, { key: '?' });
    expect(screen.queryByTestId('shortcut-help')).toBeNull();

    fireEvent.click(screen.getByTestId('help-button'));
    expect(screen.getByTestId('shortcut-help')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '关闭' }));
    expect(screen.queryByTestId('shortcut-help')).toBeNull();

    fireEvent.keyDown(document.body, { key: 't' });
    expect(screen.getByTestId('footer')).toHaveFocus();

    fireEvent.keyDown(document.body, { key: '3' });
    expect(actionTab('speak')).toHaveAttribute('aria-selected', 'true');
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(actionTab('speak')).toHaveAttribute('aria-selected', 'false');
    expect(actionTab('focus')).toHaveAttribute('aria-selected', 'false');
  });

  it('等待中键盘动作/提交/撤回被禁用', () => {
    const vm = makePlayingVm({
      game: {
        waiting: {
          actionKind: 'think',
          label: '思考',
          baseSeconds: 0.9,
          totalSeconds: 0.9,
        },
        undoCheck: { ok: true },
      },
    });
    const { actions } = renderWorkbench(vm);
    fireEvent.keyDown(document.body, { key: '4' });
    expect(actionTab('speak')).toHaveAttribute('aria-selected', 'true');
    expect(actionTab('tool')).toHaveAttribute('aria-selected', 'false');
    fireEvent.keyDown(document.body, { key: 's' });
    expect(screen.queryByTestId('submit-hint')).toBeNull();
    fireEvent.keyDown(document.body, { key: 'u' });
    expect(screen.queryByTestId('undo-confirm')).toBeNull();
    expect(actions.onAction).not.toHaveBeenCalled();
    expect(actions.onUndo).not.toHaveBeenCalled();
  });
});
