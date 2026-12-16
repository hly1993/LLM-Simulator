import { describe, expect, it, vi } from 'vitest';
import {
  GAME_ANIMATION_SEEN_KEY,
  SERIES_SEEN_PREFIX,
  clearAllAnimationSeen,
  clearEpisodeSeen,
  clearGameAnimationSeen,
  hasSeenEpisode,
  hasSeenGameAnimation,
  markEpisodeSeen,
  markGameAnimationSeen,
  seriesEpisodeSeenKey,
} from '../../src/storage/gameAnimationSeen';
import { SERIES_EPISODE_IDS } from '../../src/features/animation-series/types';

describe('gameAnimationSeen：独立的游戏内动画已看标记', () => {
  it('默认未看过；mark 写入独立 key 并返回 true；clear 清除', () => {
    window.localStorage.removeItem(GAME_ANIMATION_SEEN_KEY);
    expect(hasSeenGameAnimation()).toBe(false);
    expect(window.localStorage.getItem(GAME_ANIMATION_SEEN_KEY)).toBeNull();

    markGameAnimationSeen();
    expect(window.localStorage.getItem(GAME_ANIMATION_SEEN_KEY)).toBe('1');
    expect(hasSeenGameAnimation()).toBe(true);

    clearGameAnimationSeen();
    expect(window.localStorage.getItem(GAME_ANIMATION_SEEN_KEY)).toBeNull();
    expect(hasSeenGameAnimation()).toBe(false);
  });

  it('localStorage 读写抛错时降级为未看过且不抛错', () => {
    const getSpy = vi.spyOn(window.localStorage, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    expect(hasSeenGameAnimation()).toBe(false);
    getSpy.mockRestore();

    const setSpy = vi.spyOn(window.localStorage, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    expect(() => markGameAnimationSeen()).not.toThrow();
    setSpy.mockRestore();

    const removeSpy = vi.spyOn(window.localStorage, 'removeItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    expect(() => clearGameAnimationSeen()).not.toThrow();
    removeSpy.mockRestore();
  });
});

describe('gameAnimationSeen：按集已看键', () => {
  it('测试基建默认把 7 个按集键与旧键都设为已看', () => {
    expect(hasSeenGameAnimation()).toBe(true);
    for (const id of SERIES_EPISODE_IDS) {
      expect(hasSeenEpisode(id)).toBe(true);
      expect(window.localStorage.getItem(seriesEpisodeSeenKey(id))).toBe('1');
    }
    expect(SERIES_SEEN_PREFIX).toBe('llm-agent-sim/animation-series-seen/');
    expect(seriesEpisodeSeenKey('attention')).toBe('llm-agent-sim/animation-series-seen/attention');
    expect(seriesEpisodeSeenKey('kv-cache-generation')).toBe(
      'llm-agent-sim/animation-series-seen/kv-cache-generation',
    );
  });

  it('clearAllAnimationSeen 后全部未看；markEpisodeSeen 只写对应按集键且不写旧键', () => {
    clearAllAnimationSeen();
    for (const id of SERIES_EPISODE_IDS) {
      expect(hasSeenEpisode(id)).toBe(false);
      expect(window.localStorage.getItem(seriesEpisodeSeenKey(id))).toBeNull();
    }
    expect(hasSeenGameAnimation()).toBe(false);

    markEpisodeSeen('attention');
    expect(window.localStorage.getItem('llm-agent-sim/animation-series-seen/attention')).toBe('1');
    expect(hasSeenEpisode('attention')).toBe(true);
    expect(hasSeenEpisode('transformer')).toBe(false);
    expect(window.localStorage.getItem(GAME_ANIMATION_SEEN_KEY)).toBeNull();
    expect(hasSeenGameAnimation()).toBe(false);
  });

  it('旧键与按集键互相独立：只写旧键时 7 集均未看；只写按集键时旧键仍未看', () => {
    clearAllAnimationSeen();
    markGameAnimationSeen();
    expect(hasSeenGameAnimation()).toBe(true);
    for (const id of SERIES_EPISODE_IDS) {
      expect(hasSeenEpisode(id)).toBe(false);
    }

    clearAllAnimationSeen();
    markEpisodeSeen('attention');
    markEpisodeSeen('kv-cache-generation');
    expect(hasSeenEpisode('attention')).toBe(true);
    expect(hasSeenEpisode('kv-cache-generation')).toBe(true);
    expect(hasSeenEpisode('self-attention')).toBe(false);
    expect(hasSeenGameAnimation()).toBe(false);
    expect(window.localStorage.getItem(GAME_ANIMATION_SEEN_KEY)).toBeNull();
  });

  it('clearEpisodeSeen 只移除对应键；clearGameAnimationSeen 只移除旧键；clearAllAnimationSeen 全清', () => {
    clearAllAnimationSeen();
    markEpisodeSeen('attention');
    markEpisodeSeen('transformer');
    markGameAnimationSeen();

    clearEpisodeSeen('attention');
    expect(hasSeenEpisode('attention')).toBe(false);
    expect(hasSeenEpisode('transformer')).toBe(true);
    expect(hasSeenGameAnimation()).toBe(true);

    clearGameAnimationSeen();
    expect(hasSeenGameAnimation()).toBe(false);
    expect(hasSeenEpisode('transformer')).toBe(true);

    for (const id of SERIES_EPISODE_IDS) {
      markEpisodeSeen(id);
    }
    markGameAnimationSeen();
    clearAllAnimationSeen();
    expect(hasSeenGameAnimation()).toBe(false);
    for (const id of SERIES_EPISODE_IDS) {
      expect(hasSeenEpisode(id)).toBe(false);
      expect(window.localStorage.getItem(seriesEpisodeSeenKey(id))).toBeNull();
    }
    expect(window.localStorage.getItem(GAME_ANIMATION_SEEN_KEY)).toBeNull();
  });

  it('按集 localStorage 读写抛错时安全降级、不抛错', () => {
    clearAllAnimationSeen();
    const getSpy = vi.spyOn(window.localStorage, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    for (const id of SERIES_EPISODE_IDS) {
      expect(hasSeenEpisode(id)).toBe(false);
    }
    getSpy.mockRestore();

    const setSpy = vi.spyOn(window.localStorage, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    for (const id of SERIES_EPISODE_IDS) {
      expect(() => markEpisodeSeen(id)).not.toThrow();
    }
    setSpy.mockRestore();

    const removeSpy = vi.spyOn(window.localStorage, 'removeItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    for (const id of SERIES_EPISODE_IDS) {
      expect(() => clearEpisodeSeen(id)).not.toThrow();
    }
    expect(() => clearAllAnimationSeen()).not.toThrow();
    expect(() => clearGameAnimationSeen()).not.toThrow();
    removeSpy.mockRestore();
  });

  it('不写 SaveFile：仅操作独立的 localStorage 键', () => {
    const keysNow = (): Array<string | null> =>
      Array.from({ length: window.localStorage.length }, (_, i) => window.localStorage.key(i));
    clearAllAnimationSeen();
    const before = keysNow();
    markEpisodeSeen('attention');
    const added = keysNow().filter((key) => !before.includes(key));
    expect(added).toEqual(['llm-agent-sim/animation-series-seen/attention']);
    expect(keysNow().some((key) => (key ?? '').includes('save'))).toBe(false);
  });
});
