import { createElement, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ANIMATION_SPEEDS, isAnimationSpeed } from '../llm-animation/controller';
import type { AnimationSpeed } from '../llm-animation/types';
import {
  conceptCaptionAt,
  createConceptController,
  type ConceptAnimationState,
  type ConceptController,
} from './conceptController';
import { createMechanismRenderer } from './mechanism/renderer';
import { buildConceptTimeline } from './timeline';
import type { ConceptSceneId, ConceptTimeline, SeriesEpisode } from './types';

function pad2(num: number): string {
  return String(num).padStart(2, '0');
}

function formatSpeedLabel(speed: AnimationSpeed): string {
  return String(speed);
}

function speedAriaLabel(speed: AnimationSpeed): string {
  const index = ANIMATION_SPEEDS.indexOf(speed);
  const next = ANIMATION_SPEEDS[(index + 1) % ANIMATION_SPEEDS.length] ?? 1;
  return `播放速度 ${formatSpeedLabel(speed)} 倍，点击切换为 ${formatSpeedLabel(next)} 倍`;
}

function getSystemReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function sceneTitleOf(scene: { number: number; title: string }): string {
  return `${pad2(scene.number)} · ${scene.title}`;
}

function playButtonContent(state: {
  playing: boolean;
  reduced: boolean;
  sceneIndex: number;
  sceneCount: number;
  t: number;
  duration: number;
}): { label: string; aria: string; mode: 'playing' | 'paused' | 'ended' | 'reduced' } {
  if (state.reduced) {
    return { label: '播放动效', aria: '播放动效（覆盖减弱动态偏好）', mode: 'reduced' };
  }
  const atEnd = state.sceneIndex === state.sceneCount - 1 && state.t >= state.duration - 1e-9;
  if (state.playing) return { label: '暂停', aria: '暂停播放（空格）', mode: 'playing' };
  if (atEnd) return { label: '重播', aria: '重播（空格）', mode: 'ended' };
  return { label: '播放', aria: '开始播放（空格）', mode: 'paused' };
}

function isTypingElement(el: Element | null): boolean {
  if (!el) return false;
  const tag = el.tagName.toLowerCase();
  return (
    tag === 'input' ||
    tag === 'select' ||
    tag === 'textarea' ||
    (el as HTMLElement).isContentEditable === true
  );
}

function isInteractiveElement(el: Element | null): boolean {
  if (!el) return false;
  if (isTypingElement(el)) return true;
  const tag = el.tagName.toLowerCase();
  return (
    tag === 'button' ||
    tag === 'a' ||
    tag === 'summary' ||
    (el as HTMLElement).isContentEditable === true
  );
}

export interface ConceptEpisodePlayerProps {
  episode: SeriesEpisode;
  /** 是否自动从头播放（reduced 模式下仍为静帧，需用户显式 opt-in）。默认 false。 */
  autoplay?: boolean;
  speed?: AnimationSpeed;
  /** 缺省跟随系统 prefers-reduced-motion；传入布尔值时由宿主决定初始减弱动态状态。 */
  reduced?: boolean;
  /** 场景标题的标题级别，默认 2（嵌入带页面 h1/h2 的宿主时使用）。 */
  headingLevel?: 2 | 3;
  className?: string;
  onSceneChange?: (sceneId: ConceptSceneId) => void;
  onReducedChange?: (reduced: boolean) => void;
  onEnd?: () => void;
}

interface ConceptInitialConfig {
  sceneIndex: number;
  t: number;
  playing: boolean;
  speed: AnimationSpeed;
  reduced: boolean;
}

function resolveInitialConfig(
  timeline: ConceptTimeline,
  props: Pick<ConceptEpisodePlayerProps, 'autoplay' | 'reduced' | 'speed'>,
): ConceptInitialConfig {
  const reduced = props.reduced ?? getSystemReducedMotion();
  const firstScene = timeline.scenes[0];
  const speed = isAnimationSpeed(props.speed) ? props.speed : (1 as AnimationSpeed);
  return {
    sceneIndex: 0,
    t: reduced ? (firstScene?.duration ?? 0) : 0,
    playing: Boolean(props.autoplay) && !reduced,
    speed,
    reduced,
  };
}

export function ConceptEpisodePlayer({
  episode,
  autoplay = false,
  speed = 1,
  reduced,
  headingLevel = 2,
  className,
  onSceneChange,
  onReducedChange,
  onEnd,
}: ConceptEpisodePlayerProps): JSX.Element {
  const ids = useId();
  const summaryId = `${ids}-summary`;
  const captionId = `${ids}-caption`;
  const timeline = useMemo(() => buildConceptTimeline(episode), [episode]);

  const initial = useMemo(
    () => resolveInitialConfig(timeline, { autoplay, reduced, speed }),
    // 仅用于首帧/重建时的初始渲染；后续 props 变化由 effect 处理。
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [timeline],
  );
  const initialScene = timeline.scenes[initial.sceneIndex] ?? timeline.scenes[0]!;
  // 合成事件对 <button disabled> 使用 VDOM props 判断是否派发点击，因此分幕索引走 React state。
  const [currentSceneIndex, setCurrentSceneIndex] = useState(initial.sceneIndex);
  const initialCaption = conceptCaptionAt(initialScene, initial.t);
  const initialPlay = playButtonContent({
    playing: initial.playing,
    reduced: initial.reduced,
    sceneIndex: initial.sceneIndex,
    sceneCount: timeline.scenes.length,
    t: initial.t,
    duration: initialScene.duration,
  });
  const initialPauseHint = !initial.reduced && !initial.playing && initial.t === 0;

  const rootRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const captionRef = useRef<HTMLParagraphElement>(null);
  const counterRef = useRef<HTMLSpanElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const summaryRef = useRef<HTMLDivElement>(null);
  const playRef = useRef<HTMLButtonElement>(null);
  const prevRef = useRef<HTMLButtonElement>(null);
  const nextRef = useRef<HTMLButtonElement>(null);
  const replayRef = useRef<HTMLButtonElement>(null);
  const speedRef = useRef<HTMLButtonElement>(null);
  const timeRef = useRef<HTMLSpanElement>(null);
  const hintRef = useRef<HTMLSpanElement>(null);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const controllerRef = useRef<ConceptController | null>(null);
  const renderNowRef = useRef<(() => void) | null>(null);
  const callbacksRef = useRef({ onSceneChange, onReducedChange, onEnd });
  callbacksRef.current = { onSceneChange, onReducedChange, onEnd };

  // 父组件重渲染可能把命令式更新的文本/属性复原为 JSX 初始值；每次渲染后按实际状态补齐
  // （相同值不重写，避免无谓触发字幕 aria-live）。
  useLayoutEffect(() => {
    renderNowRef.current?.();
  });

  // 主生命周期：剧集（时间线）变化时重建 renderer/controller/画布资源与事件监听。
  useEffect(() => {
    const root = rootRef.current;
    const canvas = canvasRef.current;
    if (!root || !canvas) return undefined;
    const rootEl: HTMLDivElement = root;
    const canvasEl: HTMLCanvasElement = canvas;

    let ctx: CanvasRenderingContext2D | null = null;
    try {
      ctx = canvasEl.getContext('2d');
    } catch {
      ctx = null;
    }

    const timelineNow = timeline;
    const scenesNow = timelineNow.scenes;
    const initialNow = resolveInitialConfig(timelineNow, { autoplay, reduced, speed });
    const renderer = createMechanismRenderer(episode, timelineNow);

    const controller = createConceptController({
      timeline: timelineNow,
      initial: {
        sceneIndex: initialNow.sceneIndex,
        t: initialNow.t,
        playing: initialNow.playing,
        speed: initialNow.speed,
        reduced: initialNow.reduced,
      },
      onRender: () => renderNow(),
      onSceneChange: (sceneId) => {
        const nextIndex = scenesNow.findIndex((scene) => scene.id === sceneId);
        if (nextIndex >= 0) setCurrentSceneIndex(nextIndex);
        callbacksRef.current.onSceneChange?.(sceneId);
      },
      onReducedChange: (value) => callbacksRef.current.onReducedChange?.(value),
      onEnd: () => callbacksRef.current.onEnd?.(),
    });
    controllerRef.current = controller;
    setCurrentSceneIndex(initialNow.sceneIndex);

    // 以实际 DOM 值判断是否变化：既能在 React 重渲染覆盖后补齐，又不重写相同文本（保护 aria-live）。
    function setAttr(el: Element | null, name: string, value: string): void {
      if (!el || el.getAttribute(name) === value) return;
      el.setAttribute(name, value);
    }

    function setText(el: Element | null, value: string): void {
      if (!el || el.textContent === value) return;
      el.textContent = value;
    }

    function setHidden(el: HTMLElement | null, value: boolean): void {
      if (!el || el.hidden === value) return;
      el.hidden = value;
    }

    function setDisabled(el: HTMLButtonElement | null, value: boolean): void {
      if (!el || el.disabled === value) return;
      el.disabled = value;
    }

    function syncDom(st: ConceptAnimationState): void {
      const scene = scenesNow[st.sceneIndex] ?? scenesNow[0]!;
      setAttr(rootEl, 'data-scene-id', st.sceneId);
      setAttr(rootEl, 'data-scene-index', String(st.sceneIndex + 1));
      setAttr(rootEl, 'data-t', st.t.toFixed(2));
      setAttr(rootEl, 'data-playing', st.playing ? 'true' : 'false');
      setAttr(rootEl, 'data-speed', String(st.speed));
      setAttr(rootEl, 'data-reduced', st.reduced ? 'true' : 'false');
      const pauseHint = !st.reduced && !st.playing && st.t === 0;
      setAttr(rootEl, 'data-pause-hint', pauseHint ? 'true' : 'false');

      setText(counterRef.current, `${pad2(scene.number)} / ${pad2(st.sceneCount)}`);
      setText(titleRef.current, sceneTitleOf(scene));
      setText(captionRef.current, conceptCaptionAt(scene, st.t));
      setText(summaryRef.current, scene.summary);
      setAttr(canvasEl, 'aria-label', `第 ${st.sceneNumber} 幕 ${st.sceneTitle} 示意画面`);

      for (let i = 0; i < scenesNow.length; i += 1) {
        const tab = tabRefs.current[i] ?? null;
        if (!tab) continue;
        if (i === st.sceneIndex) setAttr(tab, 'aria-current', 'step');
        else if (tab.hasAttribute('aria-current')) tab.removeAttribute('aria-current');
      }
      const play = playButtonContent(st);
      setAttr(playRef.current, 'data-mode', play.mode);
      setText(playRef.current, play.label);
      setAttr(playRef.current, 'aria-label', play.aria);
      setDisabled(prevRef.current, st.sceneIndex === 0);
      setDisabled(nextRef.current, st.sceneIndex === st.sceneCount - 1);
      setText(speedRef.current, `速度 ×${formatSpeedLabel(st.speed)}`);
      setAttr(speedRef.current, 'aria-label', speedAriaLabel(st.speed));
      setText(timeRef.current, `${st.t.toFixed(1)} / ${st.duration.toFixed(1)} s`);
      setHidden(hintRef.current, !st.reduced);
    }

    function drawStage(st: ConceptAnimationState): void {
      if (!ctx) return;
      const frame = frameRef.current;
      const rect = frame ? frame.getBoundingClientRect() : null;
      const dpr = Math.min(typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1, 2);
      let cw = 1600;
      let ch = 900;
      if (rect && rect.width > 0 && rect.height > 0) {
        cw = Math.max(1, Math.round(rect.width * dpr));
        ch = Math.max(1, Math.round(rect.height * dpr));
      }
      if (canvasEl.width !== cw || canvasEl.height !== ch) {
        canvasEl.width = cw;
        canvasEl.height = ch;
      }
      ctx.setTransform(cw / 1600, 0, 0, ch / 900, 0, 0);
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
      ctx.setLineDash([]);
      ctx.clearRect(0, 0, 1600, 900);
      renderer.drawFrame(ctx, {
        sceneId: st.sceneId,
        sceneIndex: st.sceneIndex,
        t: st.t,
        reduced: st.reduced,
        showPauseHint: !st.reduced && !st.playing && st.t === 0,
      });
    }

    function renderNow(): void {
      const active = controllerRef.current;
      if (!active) return;
      const st = active.getState();
      drawStage(st);
      syncDom(st);
    }
    renderNowRef.current = renderNow;

    // 键盘快捷键：仅焦点在组件内或 body 时生效；输入控件与原生交互元素不拦截。
    function onKeyDown(ev: KeyboardEvent): void {
      if (ev.isComposing) return;
      if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
      const target = ev.target instanceof Element ? ev.target : null;
      const owned = target ? rootEl.contains(target) : false;
      if (target && !owned && target !== document.body && target !== document.documentElement) {
        // 外部任何可聚焦元素（原生控件、role 型控件、tabIndex=-1 容器等）都不拦截。
        return;
      }
      if (isTypingElement(target)) return;
      const activeController = controllerRef.current;
      if (!activeController) return;
      const key = ev.key;
      if (key === ' ' || key === 'Spacebar' || ev.code === 'Space') {
        if (isInteractiveElement(target)) return;
        if (ev.repeat) {
          ev.preventDefault();
          return;
        }
        ev.preventDefault();
        const st = activeController.getState();
        if (st.reduced) return;
        if (st.playing) activeController.pause();
        else activeController.play();
        return;
      }
      if (key === 'ArrowLeft') {
        ev.preventDefault();
        activeController.prev();
        return;
      }
      if (key === 'ArrowRight') {
        ev.preventDefault();
        activeController.next();
        return;
      }
      if (key === 'r' || key === 'R') {
        if (ev.repeat) return;
        activeController.replay();
      }
    }

    function onWindowResize(): void {
      renderNow();
    }

    document.addEventListener('keydown', onKeyDown, false);
    window.addEventListener('resize', onWindowResize, false);
    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(() => {
        renderNow();
      });
      if (frameRef.current) resizeObserver.observe(frameRef.current);
    }

    renderNow();

    return () => {
      renderNowRef.current = null;
      controllerRef.current = null;
      document.removeEventListener('keydown', onKeyDown, false);
      window.removeEventListener('resize', onWindowResize, false);
      resizeObserver?.disconnect();
      controller.destroy();
    };
    // 仅剧集时间线变化时重建；reduced、speed 等后续变化在独立 effect 中同步。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [timeline]);

  // reduced 属性变化 / 未指定时跟随系统媒体查询。
  useEffect(() => {
    const controller = controllerRef.current;
    if (!controller) return undefined;
    const target = reduced === undefined ? getSystemReducedMotion() : reduced;
    if (controller.getState().reduced !== target) controller.setReduced(target);
    if (reduced !== undefined) return undefined;
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return undefined;
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = (event: MediaQueryListEvent): void => {
      controllerRef.current?.setReduced(Boolean(event.matches));
    };
    if (typeof query.addEventListener === 'function') query.addEventListener('change', onChange);
    else if (typeof query.addListener === 'function') query.addListener(onChange);
    return () => {
      if (typeof query.removeEventListener === 'function') query.removeEventListener('change', onChange);
      else if (typeof query.removeListener === 'function') query.removeListener(onChange);
    };
  }, [reduced, timeline]);

  // speed 属性变化。
  useEffect(() => {
    const controller = controllerRef.current;
    if (!controller || !isAnimationSpeed(speed)) return;
    if (controller.getState().speed !== speed) controller.setSpeed(speed);
  }, [speed, timeline]);

  const handlePlayClick = (): void => {
    const controller = controllerRef.current;
    if (!controller) return;
    const st = controller.getState();
    if (st.reduced) {
      controller.optIn();
      return;
    }
    if (st.playing) controller.pause();
    else controller.play();
  };

  const handleSpeedClick = (): void => {
    const controller = controllerRef.current;
    if (!controller) return;
    const current = controller.getState().speed;
    const index = ANIMATION_SPEEDS.indexOf(current);
    const next = ANIMATION_SPEEDS[(index + 1) % ANIMATION_SPEEDS.length] ?? 1;
    controller.setSpeed(next);
  };

  const HeadingTag = headingLevel === 3 ? 'h3' : 'h2';

  return (
    <div
      ref={rootRef}
      className={`llm-anim llm-anim--concept${className ? ` ${className}` : ''}`}
      data-testid="llm-anim"
      data-anim-kind="concept"
      data-episode-id={episode.id}
      data-scene-id={initialScene.id}
      data-scene-index={initial.sceneIndex + 1}
      data-t={initial.t.toFixed(2)}
      data-playing={initial.playing ? 'true' : 'false'}
      data-speed={String(initial.speed)}
      data-reduced={initial.reduced ? 'true' : 'false'}
      data-pause-hint={initialPauseHint ? 'true' : 'false'}
      tabIndex={-1}
    >
      <div className="llm-anim__main">
        <section
          ref={frameRef}
          className="llm-anim__stage-frame"
          aria-label="动画舞台"
          onPointerDown={() => {
            rootRef.current?.focus({ preventScroll: true });
          }}
        >
          <canvas
            ref={canvasRef}
            className="llm-anim__stage"
            data-testid="concept-anim-canvas"
            width={1600}
            height={900}
            role="img"
            aria-label={`第 ${initialScene.number} 幕 ${initialScene.title} 示意画面`}
            aria-describedby={`${summaryId} ${captionId}`}
          >
            {`第 ${initialScene.number} 幕 ${initialScene.title}：${initialScene.summary}`}
          </canvas>
        </section>
        <section className="llm-anim__caption-bar" aria-label="当前幕讲解">
          <div className="llm-anim__caption-meta">
            <span
              className="llm-anim__scene-counter"
              ref={counterRef}
              data-testid="concept-anim-scene-counter"
            >
              {`${pad2(initialScene.number)} / ${pad2(timeline.scenes.length)}`}
            </span>
            {createElement(
              HeadingTag,
              {
                ref: titleRef,
                id: `${ids}-title`,
                className: 'llm-anim__scene-title',
                'data-testid': 'concept-anim-scene-title',
              },
              sceneTitleOf(initialScene),
            )}
          </div>
          <p
            id={captionId}
            ref={captionRef}
            className="llm-anim__caption-text"
            aria-live="polite"
            aria-atomic="true"
            data-testid="concept-anim-caption"
          >
            {initialCaption}
          </p>
        </section>
        <nav className="llm-anim__scene-tabs" aria-label="分幕跳转">
          {timeline.scenes.map((scene, index) => (
            <button
              key={scene.id}
              type="button"
              ref={(el) => {
                tabRefs.current[index] = el;
              }}
              className="llm-anim__scene-tab"
              data-scene={scene.id}
              aria-label={`跳到第 ${index + 1} 幕：${scene.title}`}
              aria-current={index === currentSceneIndex ? 'step' : undefined}
              onClick={() => controllerRef.current?.selectScene(scene.id)}
            >
              <span className="llm-anim__tab-num" aria-hidden="true">
                {pad2(index + 1)}
              </span>
              <span>{scene.short}</span>
            </button>
          ))}
        </nav>
        <div className="llm-anim__controls" role="group" aria-label="播放控制">
          <button
            ref={playRef}
            type="button"
            className="llm-anim__play"
            data-mode={initialPlay.mode}
            aria-label={initialPlay.aria}
            onClick={handlePlayClick}
          >
            {initialPlay.label}
          </button>
          <button
            ref={prevRef}
            type="button"
            className="llm-anim__control-btn"
            aria-label="上一幕（←）"
            disabled={currentSceneIndex === 0}
            onClick={() => controllerRef.current?.prev()}
          >
            上一幕
          </button>
          <button
            ref={nextRef}
            type="button"
            className="llm-anim__control-btn"
            aria-label="下一幕（→）"
            disabled={currentSceneIndex === timeline.scenes.length - 1}
            onClick={() => controllerRef.current?.next()}
          >
            下一幕
          </button>
          <button
            ref={replayRef}
            type="button"
            className="llm-anim__control-btn"
            aria-label="重播（R）"
            onClick={() => controllerRef.current?.replay()}
          >
            重播
          </button>
          <button
            ref={speedRef}
            type="button"
            className="llm-anim__control-btn"
            aria-label={speedAriaLabel(initial.speed)}
            onClick={handleSpeedClick}
          >
            {`速度 ×${formatSpeedLabel(initial.speed)}`}
          </button>
          <span ref={timeRef} className="llm-anim__time-readout" aria-hidden="true">
            {`${initial.t.toFixed(1)} / ${initialScene.duration.toFixed(1)} s`}
          </span>
          <span ref={hintRef} className="llm-anim__reduced-hint" hidden={!initial.reduced}>
            减弱动态：手动分幕 · 可点播放动效
          </span>
        </div>
        <div
          id={summaryId}
          ref={summaryRef}
          className="llm-anim__sr-only"
          aria-live="off"
          data-testid="concept-anim-summary"
        >
          {initialScene.summary}
        </div>
      </div>
    </div>
  );
}
