/**
 * 首次启动开场标记：独立 localStorage 键（不进入存档 schema，不影响 v1/v2 迁移）。
 */
export const INTRO_SEEN_KEY = 'llm-agent-sim/intro-seen';

export function hasSeenIntro(): boolean {
  try {
    return window.localStorage.getItem(INTRO_SEEN_KEY) === '1';
  } catch {
    return false;
  }
}

export function markIntroSeen(): void {
  try {
    window.localStorage.setItem(INTRO_SEEN_KEY, '1');
  } catch {
    // 隐私模式：跳过开场也不影响游戏本体。
  }
}
