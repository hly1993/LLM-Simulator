import '@testing-library/jest-dom/vitest';
import { configure } from '@testing-library/react';
import { afterEach, beforeEach, vi } from 'vitest';
import { INTRO_SEEN_KEY } from '../src/storage/intro';
import { GAME_ANIMATION_SEEN_KEY, seriesEpisodeSeenKey } from '../src/storage/gameAnimationSeen';
import { SERIES_EPISODE_IDS } from '../src/features/animation-series/types';

// 动态导入的动画 chunk 在并行全量测试冷启动时可能超过默认 1s。
configure({ asyncUtilTimeout: 5000 });

// @testing-library/react 的 asyncWrapper 会等待一个 setTimeout(0)，且只在检测到
// jest 假定时器时自动推进；为 vitest 假定时器提供最小 jest shim，避免 userEvent 挂起。
if (typeof (globalThis as { jest?: unknown }).jest === 'undefined') {
  Object.defineProperty(globalThis, 'jest', {
    configurable: true,
    writable: true,
    value: {
      advanceTimersByTime: (ms: number): void => {
        vi.advanceTimersByTime(ms);
      },
    },
  });
}

/**
 * Node 26 自带一个「需要 --localstorage-file 才可用」的全局 localStorage，
 * 它会遮蔽 jsdom 的实现（此时 window === globalThis），导致测试里读写存档失败。
 * 这里换成等价的内存 Storage，语义与浏览器 localStorage 一致。
 */
function createMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length(): number {
      return map.size;
    },
    clear(): void {
      map.clear();
    },
    getItem(key: string): string | null {
      const value = map.get(String(key));
      return value === undefined ? null : value;
    },
    key(index: number): string | null {
      const keys = [...map.keys()];
      return keys[index] ?? null;
    },
    removeItem(key: string): void {
      map.delete(String(key));
    },
    setItem(key: string, value: string): void {
      map.set(String(key), String(value));
    },
  };
}

Object.defineProperty(globalThis, 'localStorage', {
  value: createMemoryStorage(),
  configurable: true,
  writable: true,
});

// jsdom 25 没有 matchMedia：给一个可被各用例覆写的桩，默认宽屏。
if (typeof window !== 'undefined' && typeof window.matchMedia !== 'function') {
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: (query: string): MediaQueryList => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: () => undefined,
      removeListener: () => undefined,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      dispatchEvent: () => false,
    }),
  });
}

if (typeof window !== 'undefined' && 'HTMLDialogElement' in window) {
  Object.defineProperties(window.HTMLDialogElement.prototype, {
    showModal: {
      configurable: true,
      writable: true,
      value(this: HTMLDialogElement): void {
        this.setAttribute('open', '');
      },
    },
    close: {
      configurable: true,
      writable: true,
      value(this: HTMLDialogElement): void {
        this.removeAttribute('open');
      },
    },
  });
}

if (typeof document !== 'undefined') {
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    const dialog = document.querySelector('dialog[open]');
    dialog?.dispatchEvent(new Event('cancel', { bubbles: true, cancelable: true }));
  });
}

// 规格 §12.6 规则 7：每个用例后清空 localStorage，保证存档测试互不污染。
afterEach(() => {
  window.localStorage.clear();
});

// 首次启动开场/游戏内动画默认标记为已看过；相关测试自行移除对应键来复现「首次」。
// 系列短片默认 7 集都已看 + 应用篇旧键已看，使既有游戏/App 测试不会自动弹出系列推荐浮层；
// 需要复现「首次」的测试显式调用 clearAllAnimationSeen() 清除 8 个键。
beforeEach(() => {
  window.localStorage.setItem(INTRO_SEEN_KEY, '1');
  window.localStorage.setItem(GAME_ANIMATION_SEEN_KEY, '1');
  for (const id of SERIES_EPISODE_IDS) {
    window.localStorage.setItem(seriesEpisodeSeenKey(id), '1');
  }
});
