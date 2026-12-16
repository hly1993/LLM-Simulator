import { isAnimationSpeed } from '../llm-animation/controller';
import type { AnimationSpeed } from '../llm-animation/types';
import type { ConceptSceneData, ConceptSceneId, ConceptTimeline } from './types';

export interface ConceptInitialState {
  sceneIndex: number;
  t: number;
  playing: boolean;
  speed: AnimationSpeed;
  reduced: boolean;
}

export interface ConceptControllerOptions {
  timeline: ConceptTimeline;
  initial: ConceptInitialState;
  onRender: () => void;
  onSceneChange?: (sceneId: ConceptSceneId) => void;
  onReducedChange?: (reduced: boolean) => void;
  onEnd?: () => void;
}

export interface ConceptAnimationState {
  sceneId: ConceptSceneId;
  sceneIndex: number;
  sceneNumber: number;
  sceneTitle: string;
  t: number;
  duration: number;
  playing: boolean;
  speed: AnimationSpeed;
  reduced: boolean;
  sceneCount: number;
  totalDuration: number;
}

export interface ConceptController {
  getState(): ConceptAnimationState;
  getScene(): ConceptSceneData;
  getCaption(): string;
  play(): ConceptAnimationState;
  pause(): ConceptAnimationState;
  toggle(): ConceptAnimationState;
  replay(): ConceptAnimationState;
  next(): ConceptAnimationState;
  prev(): ConceptAnimationState;
  selectScene(scene: ConceptSceneId | number): ConceptAnimationState;
  goTo(scene: ConceptSceneId | number, t?: number): ConceptAnimationState;
  setSpeed(speed: AnimationSpeed): ConceptAnimationState;
  setReduced(reduced: boolean): ConceptAnimationState;
  optIn(): ConceptAnimationState;
  destroy(): void;
}

function clampTime(t: number, duration: number): number {
  if (!Number.isFinite(t)) return 0;
  return Math.min(Math.max(t, 0), duration);
}

/** 当前幕在 t 时刻显示的字幕：区间左闭右开；t >= duration 取最后一条；空缺回退最后一条/空串。 */
export function conceptCaptionAt(scene: ConceptSceneData, t: number): string {
  const captions = scene.captions;
  const last = captions[captions.length - 1];
  if (!last) return '';
  if (t >= scene.duration) return last.text;
  for (const caption of captions) {
    if (t >= caption.from && t < caption.to) return caption.text;
  }
  return last.text;
}

/**
 * 无 DOM 依赖的概念短片控制器：时钟（rAF）、自动跨幕、按幕导航、速度与 reduced / opt-in。
 * 语义与既有 7 幕动画控制器一致；初始 `playing && !reduced` 时立即启动唯一 rAF 循环。
 */
export function createConceptController(options: ConceptControllerOptions): ConceptController {
  const { timeline, initial, onRender, onSceneChange, onReducedChange, onEnd } = options;
  const scenes = timeline.scenes;
  const firstScene = scenes[0]!;
  const lastScene = scenes[scenes.length - 1]!;

  const initialReduced = Boolean(initial.reduced);
  const initialIndex = Number.isFinite(initial.sceneIndex)
    ? Math.min(Math.max(Math.trunc(initial.sceneIndex), 0), scenes.length - 1)
    : 0;
  const initialScene = scenes[initialIndex] ?? firstScene;
  // reduced 初始默认停在首幕终态（t = duration）；显式给出的正数初始时间（如测试/定位）仍被保留。
  const reducedStart =
    Number.isFinite(initial.t) && initial.t > 0 ? initial.t : initialScene.duration;
  const state = {
    sceneIndex: initialIndex,
    t: initialReduced
      ? clampTime(reducedStart, initialScene.duration)
      : clampTime(Number.isFinite(initial.t) ? initial.t : 0, initialScene.duration),
    playing: Boolean(initial.playing) && !initialReduced,
    speed: isAnimationSpeed(initial.speed) ? initial.speed : (1 as AnimationSpeed),
    reduced: initialReduced,
  };
  let rafId: number | null = null;
  let lastTs: number | null = null;
  let destroyed = false;

  function getScene(): ConceptSceneData {
    return scenes[state.sceneIndex] ?? firstScene;
  }

  function getState(): ConceptAnimationState {
    const scene = getScene();
    return Object.freeze({
      sceneId: scene.id,
      sceneIndex: state.sceneIndex,
      sceneNumber: scene.number,
      sceneTitle: scene.title,
      t: state.t,
      duration: scene.duration,
      playing: state.playing,
      speed: state.speed,
      reduced: state.reduced,
      sceneCount: scenes.length,
      totalDuration: timeline.totalDuration,
    });
  }

  function emitSceneChange(): void {
    onSceneChange?.(getScene().id);
  }

  function stopClock(): void {
    if (rafId !== null) {
      if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(rafId);
      rafId = null;
    }
    lastTs = null;
  }

  function schedule(): void {
    if (destroyed || rafId !== null) return;
    if (typeof requestAnimationFrame !== 'function') return;
    rafId = requestAnimationFrame(frame);
  }

  /** 返回 true 表示本次推进让播放到达末幕终态。 */
  function advance(dt: number): boolean {
    let remaining = dt;
    let guard = 0;
    while (guard < 64) {
      guard += 1;
      const scene = getScene();
      const duration = scene.duration;
      if (remaining <= 0) return false;
      if (state.t + remaining < duration) {
        state.t += remaining;
        return false;
      }
      remaining -= Math.max(0, duration - state.t);
      if (state.sceneIndex < scenes.length - 1) {
        state.sceneIndex += 1;
        state.t = 0;
        emitSceneChange();
        if (remaining <= 0) return false;
      } else {
        state.t = duration;
        state.playing = false;
        lastTs = null;
        return true;
      }
    }
    // 极端保护：钳制到末幕终态。
    const previousIndex = state.sceneIndex;
    state.sceneIndex = scenes.length - 1;
    state.t = lastScene.duration;
    state.playing = false;
    lastTs = null;
    if (previousIndex !== state.sceneIndex) emitSceneChange();
    return true;
  }

  function frame(ts: number): void {
    rafId = null;
    if (destroyed || !state.playing || state.reduced) {
      lastTs = null;
      return;
    }
    if (lastTs === null) {
      lastTs = ts;
      schedule();
      return;
    }
    let dt = (ts - lastTs) / 1000;
    if (!Number.isFinite(dt) || dt < 0) dt = 0;
    dt = Math.min(dt, 0.1) * state.speed;
    lastTs = ts;
    const ended = advance(dt);
    if (state.playing) schedule();
    else lastTs = null;
    onRender();
    if (ended) onEnd?.();
  }

  function resolveSceneIndex(scene: ConceptSceneId | number): number {
    if (typeof scene === 'number') {
      if (!Number.isFinite(scene) || !Number.isInteger(scene) || scene < 1 || scene > scenes.length) {
        throw new RangeError(`LLM_ANIM: scene 必须为幕 id 或 1–${scenes.length} 的整数`);
      }
      return scene - 1;
    }
    if (typeof scene === 'string') {
      const index = scenes.findIndex((item) => item.id === scene);
      if (index >= 0) return index;
    }
    throw new RangeError(`LLM_ANIM: 未知的 scene：${String(scene)}`);
  }

  function goTo(scene: ConceptSceneId | number, t?: number): ConceptAnimationState {
    const index = resolveSceneIndex(scene);
    const tt = t === undefined ? 0 : t;
    if (typeof tt !== 'number' || !Number.isFinite(tt)) {
      throw new RangeError('LLM_ANIM: t 必须为有限数');
    }
    const target = scenes[index];
    if (!target) throw new RangeError('LLM_ANIM: 未知的 scene');
    const previousIndex = state.sceneIndex;
    stopClock();
    state.playing = false;
    state.sceneIndex = index;
    state.t = clampTime(tt, target.duration);
    if (previousIndex !== index) emitSceneChange();
    onRender();
    return getState();
  }

  function play(): ConceptAnimationState {
    if (state.reduced) return getState();
    if (state.playing) {
      if (rafId === null) {
        lastTs = null;
        schedule();
        onRender();
      }
      return getState();
    }
    const lastIndex = scenes.length - 1;
    const current = getScene();
    if (state.sceneIndex === lastIndex && state.t >= current.duration - 1e-9) {
      state.sceneIndex = 0;
      state.t = 0;
      emitSceneChange();
    } else if (state.t >= current.duration - 1e-9) {
      state.sceneIndex += 1;
      state.t = 0;
      emitSceneChange();
    }
    state.playing = true;
    lastTs = null;
    schedule();
    onRender();
    return getState();
  }

  function pause(): ConceptAnimationState {
    stopClock();
    state.playing = false;
    onRender();
    return getState();
  }

  function toggle(): ConceptAnimationState {
    if (state.reduced) return getState();
    if (state.playing) return pause();
    return play();
  }

  function navTo(index: number): ConceptAnimationState {
    if (index < 0 || index >= scenes.length) return getState();
    const target = scenes[index];
    if (!target) return getState();
    const wasPlaying = state.playing;
    const previousIndex = state.sceneIndex;
    stopClock();
    state.sceneIndex = index;
    if (state.reduced) {
      state.t = target.duration;
      state.playing = false;
    } else {
      state.t = 0;
      state.playing = wasPlaying;
      if (wasPlaying) {
        lastTs = null;
        schedule();
      }
    }
    if (previousIndex !== index) emitSceneChange();
    onRender();
    return getState();
  }

  function next(): ConceptAnimationState {
    if (state.sceneIndex >= scenes.length - 1) return getState();
    return navTo(state.sceneIndex + 1);
  }

  function prev(): ConceptAnimationState {
    if (state.sceneIndex <= 0) return getState();
    return navTo(state.sceneIndex - 1);
  }

  function selectScene(scene: ConceptSceneId | number): ConceptAnimationState {
    return navTo(resolveSceneIndex(scene));
  }

  function replay(): ConceptAnimationState {
    stopClock();
    const previousIndex = state.sceneIndex;
    state.sceneIndex = 0;
    if (state.reduced) {
      state.t = firstScene.duration;
      state.playing = false;
    } else {
      state.t = 0;
      state.playing = true;
      lastTs = null;
      schedule();
    }
    if (previousIndex !== 0) emitSceneChange();
    onRender();
    return getState();
  }

  function setSpeed(speed: AnimationSpeed): ConceptAnimationState {
    if (!isAnimationSpeed(speed)) {
      throw new RangeError('LLM_ANIM: speed 必须为 0.5、1、1.5 或 2');
    }
    state.speed = speed;
    onRender();
    return getState();
  }

  function setReduced(reduced: boolean): ConceptAnimationState {
    const next = Boolean(reduced);
    const changed = next !== state.reduced;
    state.reduced = next;
    if (next) {
      stopClock();
      state.playing = false;
    }
    if (changed) onReducedChange?.(next);
    onRender();
    return getState();
  }

  function optIn(): ConceptAnimationState {
    if (!state.reduced) return getState();
    state.reduced = false;
    const current = getScene();
    const wasAtEnd = state.t >= current.duration - 1e-9;
    let sceneChanged = false;
    if (wasAtEnd) {
      if (state.sceneIndex === scenes.length - 1) {
        if (state.sceneIndex !== 0) sceneChanged = true;
        state.sceneIndex = 0;
      } else {
        state.sceneIndex += 1;
        sceneChanged = true;
      }
      state.t = 0;
    }
    stopClock();
    state.playing = true;
    lastTs = null;
    schedule();
    onReducedChange?.(false);
    if (sceneChanged) emitSceneChange();
    onRender();
    return getState();
  }

  function destroy(): void {
    destroyed = true;
    stopClock();
    state.playing = false;
  }

  if (state.playing && !state.reduced) {
    lastTs = null;
    schedule();
  }

  return {
    getState,
    getScene,
    getCaption: () => conceptCaptionAt(getScene(), state.t),
    play,
    pause,
    toggle,
    replay,
    next,
    prev,
    selectScene,
    goTo,
    setSpeed,
    setReduced,
    optIn,
    destroy,
  };
}
