import { useEffect, useRef } from 'react';
import type { ActionKind } from '../../engine/types';

export interface UseKeyboardOptions {
  enabled?: boolean;
  canSelect?: (kind: ActionKind) => boolean;
  onSelect: (kind: ActionKind) => void;
  onTab?: (tab: 'speak' | 'tool') => void;
  onToggleDetail?: () => void;
  onUndo?: () => void;
  onExecute: () => void;
  onSubmit: () => void;
  onToggleHelp: () => void;
  onEscape: () => void;
  onTimeline?: () => void;
}

const KIND_BY_KEY: Record<string, ActionKind> = {
  '1': 'focus',
  '2': 'think',
  '3': 'speak',
  '4': 'tool',
  '5': 'memory',
};

function isTextEntry(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el) return false;
  const tag = el.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable === true;
}

/**
 * Enter/Space 的原生激活目标：按钮、链接、表单控件、ARIA 控件、可编辑区。
 * 这些元素必须先让浏览器自己处理，全局 onExecute 只能在 body/非交互目标上兜底，
 * 否则会吞掉「采纳 / 工具页签 / 提交」等按钮的键盘激活（F-01）。
 */
function isInteractiveTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el || typeof el.closest !== 'function') return false;
  return Boolean(
    el.closest(
      'button, a, input, textarea, select, summary, dialog, [role="button"], [role="tab"], [role="link"], [role="checkbox"], [role="switch"], [role="radio"], [role="menuitem"], [role="option"], [role="slider"], [role="spinbutton"], [role="combobox"], [role="treeitem"], [contenteditable=""], [contenteditable="true"], [role="dialog"]',
    ),
  );
}

/**
 * 全局键盘（规格 §14.8）：1–5 选动作、Alt+1/2 切页签、Alt+D 详细、u 撤回、
 * s 提交（二次确认）、? 帮助、Esc 取消。焦点在输入控件里时只放行 Esc 与 Alt 组合。
 */
export function useKeyboard(options: UseKeyboardOptions): void {
  const latest = useRef(options);
  latest.current = options;

  useEffect(() => {
    const handler = (event: KeyboardEvent): void => {
      const opts = latest.current;
      if (opts.enabled === false) return;
      if (event.isComposing || event.keyCode === 229) return;
      if (event.repeat) return;
      if (event.ctrlKey || event.metaKey) return;
      const target = event.target as HTMLElement | null;

      if (event.altKey && (event.key === '1' || event.key === '2')) {
        event.preventDefault();
        opts.onTab?.(event.key === '1' ? 'speak' : 'tool');
        return;
      }
      if (event.altKey && (event.key === 'd' || event.key === 'D')) {
        event.preventDefault();
        opts.onToggleDetail?.();
        return;
      }
      if (event.key === 'Escape') {
        opts.onEscape();
        return;
      }
      if (isTextEntry(target)) return;

      const kind = KIND_BY_KEY[event.key];
      if (kind) {
        event.preventDefault();
        if (opts.canSelect && !opts.canSelect(kind)) return;
        opts.onSelect(kind);
        return;
      }
      if (event.key === '?') {
        event.preventDefault();
        opts.onToggleHelp();
        return;
      }
      if (event.key === 's' || event.key === 'S') {
        event.preventDefault();
        opts.onSubmit();
        return;
      }
      if (event.key === 'u' || event.key === 'U') {
        event.preventDefault();
        opts.onUndo?.();
        return;
      }
      if (event.key === 't' || event.key === 'T') {
        opts.onTimeline?.();
        return;
      }
      if (event.key === 'Enter' || event.key === ' ') {
        // 交互目标与 dialog 内交给浏览器原生行为；Space 因此也不会吞页面滚动。
        if (isInteractiveTarget(target)) return;
        event.preventDefault();
        opts.onExecute();
      }
    };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, []);
}
