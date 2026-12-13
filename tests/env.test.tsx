import { describe, expect, it } from 'vitest';

describe('jsdom 环境自检', () => {
  it('window / document / localStorage 都可用', () => {
    expect(typeof window).toBe('object');
    expect(typeof document.createElement).toBe('function');
    window.localStorage.setItem('probe', '1');
    expect(window.localStorage.getItem('probe')).toBe('1');
    window.localStorage.clear();
  });

  it('matchMedia 可被 stub', () => {
    expect(typeof window.matchMedia).toBe('function');
  });
});
