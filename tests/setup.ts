import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach } from 'vitest';
import { INTRO_SEEN_KEY } from '../src/storage/intro';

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

// 首次启动开场默认标记为已看过；开场相关测试自行移除该键来复现「首次」。
beforeEach(() => {
  window.localStorage.setItem(INTRO_SEEN_KEY, '1');
});
