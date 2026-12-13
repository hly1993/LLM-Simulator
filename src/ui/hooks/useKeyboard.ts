import { useEffect, useRef } from 'react';
import type { ActionKind } from '../../engine/types';

export interface UseKeyboardOptions {
  enabled?: boolean;
  /** 选中前的额外闸门：被禁用的动作卡不允许通过键盘绕过。 */
  canSelect?: (kind: ActionKind) => boolean;
  onSelect: (kind: ActionKind) => void;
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
 * 全局键盘：1–5 选动作、Enter/空格执行、s 提交（二次确认）、? 帮助、Esc 取消。
 * 焦点在输入控件里时只放行 Escape（规格 §11.7）。
 */
export function useKeyboard(options: UseKeyboardOptions): void {
  const latest = useRef(options);
  latest.current = options;

  useEffect(() => {
    const handler = (event: KeyboardEvent): void => {
      const opts = latest.current;
      if (opts.enabled === false) return;
      const target = event.target as HTMLElement | null;

      if (event.key === 'Escape') {
        opts.onEscape();
        return;
      }
      if (isTextEntry(event.target)) return;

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
      if (event.key === 't' || event.key === 'T') {
        opts.onTimeline?.();
        return;
      }
      if (event.key === 'Enter' || event.key === ' ') {
        // 槽卡片上的 Enter 归卡片自己处理（聚焦该槽），这里不抢。
        if (typeof target?.closest === 'function' && target.closest('[data-slot-card]')) return;
        event.preventDefault();
        opts.onExecute();
      }
    };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, []);
}
