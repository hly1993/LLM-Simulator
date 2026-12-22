import {
  createElement,
  forwardRef,
  useEffect,
  useId,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ForwardedRef,
} from 'react';
import {
  ANIMATION_SPEEDS,
  captionAt,
  clampTime,
  createAnimationController,
  isAnimationSpeed,
  type AnimationController,
  type AnimationInitialState,
} from './controller';
import { DEFAULT_SCENARIO } from './presets';
import {
  createAppGraphRenderer as createAnimationRenderer,
  type AppGraphRenderer as AnimationRenderer,
} from './appGraphRenderer';
import { compileScenario } from './scenario';
import type {
  AnimationData,
  AnimationSpeed,
  AnimationState,
  LlmAnimationScenario,
  LlmProcessAnimationHandle,
  LlmProcessAnimationProps,
  SceneData,
  SceneId,
} from './types';

function pad2(num: number): string {
  return String(num).padStart(2, '0');
}

function formatDurationNumber(value: number): string {
  return Number.isInteger(value) ? String(value) : String(Math.round(value * 100) / 100);
}

function formatSpeedLabel(speed: AnimationSpeed): string {
  return String(speed);
}

function getSystemReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

interface InitialConfig extends AnimationInitialState {
  scene: SceneData;
}

function resolveInitialConfig(
  data: AnimationData,
  props: Pick<LlmProcessAnimationProps, 'autoplay' | 'reduced' | 'speed' | 'startScene' | 'startTime'>,
): InitialConfig {
  const reduced = props.reduced ?? getSystemReducedMotion();
  const requestedIndex = props.startScene
    ? data.scenes.findIndex((scene) => scene.id === props.startScene)
    : 0;
  const sceneIndex = requestedIndex >= 0 ? requestedIndex : 0;
  const scene = data.scenes[sceneIndex] ?? data.scenes[0]!;
  const startTime = props.startTime;
  const t =
    typeof startTime === 'number' && Number.isFinite(startTime)
      ? clampTime(startTime, scene.duration)
      : reduced
        ? scene.duration
        : 0;
  const speed = isAnimationSpeed(props.speed) ? props.speed : (1 as AnimationSpeed);
  return {
    sceneIndex,
    t,
    playing: Boolean(props.autoplay) && !reduced,
    speed,
    reduced,
    scene,
  };
}

function sceneTitleOf(scene: SceneData): string {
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
  return tag === 'input' || tag === 'select' || tag === 'textarea' || (el as HTMLElement).isContentEditable === true;
}

function isInteractiveElement(el: Element | null): boolean {
  if (!el) return false;
  if (isTypingElement(el)) return true;
  const tag = el.tagName.toLowerCase();
  return tag === 'button' || tag === 'a' || tag === 'summary' || (el as HTMLElement).isContentEditable === true;
}

function isSpaceEventTarget(el: Element | null): boolean {
  return isInteractiveElement(el);
}

interface AnimationErrorProps {
  errors: string[];
  className?: string;
}

function AnimationError({ errors, className }: AnimationErrorProps): JSX.Element {
  return (
    <div
      className={`llm-anim llm-anim--error${className ? ` ${className}` : ''}`}
      role="alert"
      data-testid="llm-anim-error"
    >
      <p className="llm-anim__error-title">动画无法生成</p>
      <ul className="llm-anim__error-list">
        {errors.map((error) => (
          <li key={error}>{error}</li>
        ))}
      </ul>
    </div>
  );
}

interface AnimationPlayerProps extends LlmProcessAnimationProps {
  data: AnimationData;
  handleRef?: ForwardedRef<LlmProcessAnimationHandle>;
}

function AnimationPlayer({
  data,
  autoplay = false,
  speed = 1,
  startScene,
  startTime,
  reduced,
  showChrome = true,
  showHeader = true,
  headingLevel = 2,
  className,
  onSceneChange,
  onReducedChange,
  onEnd,
  handleRef,
}: AnimationPlayerProps): JSX.Element {
  const ids = useId();
  const summaryId = `${ids}-summary`;
  const captionId = `${ids}-caption`;

  const initial = useMemo(
    () => resolveInitialConfig(data, { autoplay, reduced, speed, startScene, startTime }),
    // 仅用于首帧/重建时的初始渲染；后续 props 变化由 effect 处理。
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [data],
  );
  const initialScene = initial.scene;
  // React 的合成事件对 <button disabled> 使用 VDOM props 判断是否派发点击；
  // 因此上一幕/下一幕的 disabled 与分幕 aria-current 必须走 React state，不能用命令式 DOM 更新代替。
  const [currentSceneIndex, setCurrentSceneIndex] = useState(initial.sceneIndex);
  const initialCaption = captionAt(initialScene, initial.t);
  const initialPlay = playButtonContent({
    playing: initial.playing,
    reduced: initial.reduced,
    sceneIndex: initial.sceneIndex,
    sceneCount: data.scenes.length,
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
  const noticeRef = useRef<HTMLParagraphElement>(null);
  const playRef = useRef<HTMLButtonElement>(null);
  const prevRef = useRef<HTMLButtonElement>(null);
  const nextRef = useRef<HTMLButtonElement>(null);
  const replayRef = useRef<HTMLButtonElement>(null);
  const speedRef = useRef<HTMLButtonElement>(null);
  const timeRef = useRef<HTMLSpanElement>(null);
  const hintRef = useRef<HTMLSpanElement>(null);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const controllerRef = useRef<AnimationController | null>(null);
  const rendererRef = useRef<AnimationRenderer | null>(null);
  const artCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const renderNowRef = useRef<(() => void) | null>(null);
  const callbacksRef = useRef({ onSceneChange, onReducedChange, onEnd });
  callbacksRef.current = { onSceneChange, onReducedChange, onEnd };

  const needController = (): AnimationController => {
    const controller = controllerRef.current;
    if (!controller) throw new Error('LLM_ANIM: 控制器尚未就绪');
    return controller;
  };

  const handleApi = useMemo<LlmProcessAnimationHandle>(
    () => ({
      getState: () => needController().getState(),
      getData: () => data,
      goTo: (scene, t) => needController().goTo(scene, t),
      play: () => needController().play(),
      pause: () => needController().pause(),
      replay: () => needController().replay(),
      next: () => needController().next(),
      prev: () => needController().prev(),
      selectScene: (scene) => needController().selectScene(scene),
      setSpeed: (value) => needController().setSpeed(value),
      optIn: () => needController().optIn(),
    }),
    [data],
  );
  useImperativeHandle(handleRef ?? undefined, () => handleApi, [handleApi]);

  // 父组件重渲染可能把命令式更新的文本/属性复原为 JSX 初始值；每次渲染后按实际 DOM 值补齐
  // （相同值不重写，避免无谓触发字幕 aria-live）。
  useLayoutEffect(() => {
    renderNowRef.current?.();
  });

  // 主生命周期：场景数据变化或 showChrome 变化时重建 renderer/controller/画布资源与事件监听。
  useEffect(() => {
    const root = rootRef.current;
    const canvas = canvasRef.current;
    if (!root || !canvas) return undefined;
    const rootEl: HTMLDivElement = root;
    const canvasEl: HTMLCanvasElement = canvas;

    let ctx: CanvasRenderingContext2D | null = null;
    try {
      ctx = canvas.getContext('2d');
    } catch {
      ctx = null;
    }

    const dataNow = data;
    const initialNow = resolveInitialConfig(dataNow, {
      autoplay,
      reduced,
      speed,
      startScene,
      startTime,
    });
    const renderer = createAnimationRenderer(dataNow);
    rendererRef.current = renderer;
    artCanvasRef.current = null;

    let disposed = false;
    let loadToken = 0;
    let noticeMessage: string | null = null;

    function applyNotice(): void {
      const el = noticeRef.current;
      if (!el) return;
      if (noticeMessage) {
        el.hidden = false;
        el.textContent = noticeMessage;
      } else {
        el.hidden = true;
        el.textContent = '';
      }
    }

    function showNotice(message: string | null): void {
      noticeMessage = message;
      applyNotice();
    }

    const controller = createAnimationController({
      data: dataNow,
      initial: {
        sceneIndex: initialNow.sceneIndex,
        t: initialNow.t,
        playing: initialNow.playing,
        speed: initialNow.speed,
        reduced: initialNow.reduced,
      },
      onRender: () => renderNow(),
      onSceneChange: (sceneId) => {
        const nextIndex = dataNow.scenes.findIndex((scene) => scene.id === sceneId);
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

    function syncDom(st: AnimationState): void {
      const scene = dataNow.scenes[st.sceneIndex] ?? initialScene;
      setAttr(root, 'data-scene-id', st.sceneId);
      setAttr(root, 'data-scene-index', String(st.sceneIndex + 1));
      setAttr(root, 'data-t', st.t.toFixed(2));
      setAttr(root, 'data-playing', st.playing ? 'true' : 'false');
      setAttr(root, 'data-speed', String(st.speed));
      setAttr(root, 'data-reduced', st.reduced ? 'true' : 'false');
      const pauseHint = !st.reduced && !st.playing && st.t === 0;
      setAttr(root, 'data-pause-hint', pauseHint ? 'true' : 'false');

      setText(counterRef.current, `${pad2(scene.number)} / ${pad2(st.sceneCount)}`);
      setText(titleRef.current, sceneTitleOf(scene));
      setText(captionRef.current, captionAt(scene, st.t));
      setText(summaryRef.current, scene.summary);
      setAttr(canvas, 'aria-label', `第 ${st.sceneNumber} 幕 ${st.sceneTitle} 示意画面`);

      if (showChrome) {
        for (let i = 0; i < dataNow.scenes.length; i += 1) {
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
        const nextSpeed = ANIMATION_SPEEDS[(ANIMATION_SPEEDS.indexOf(st.speed) + 1) % ANIMATION_SPEEDS.length] ?? 1;
        setText(speedRef.current, `速度 ×${formatSpeedLabel(st.speed)}`);
        setAttr(
          speedRef.current,
          'aria-label',
          `播放速度 ${formatSpeedLabel(st.speed)} 倍，点击切换为 ${formatSpeedLabel(nextSpeed)} 倍`,
        );
        setText(timeRef.current, `${st.t.toFixed(1)} / ${st.duration.toFixed(1)} s`);
        setHidden(hintRef.current, !st.reduced);
      }
    }

    function drawStage(st: AnimationState): void {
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
        artCanvas: artCanvasRef.current,
        showPauseHint: !st.reduced && !st.playing && st.t === 0,
      });
    }

    function renderNow(): void {
      const active = controllerRef.current;
      if (!active) return;
      const st = active.getState();
      drawStage(st);
      syncDom(st);
      applyNotice();
    }
    renderNowRef.current = renderNow;

    function makePlaceholder(): HTMLCanvasElement {
      const cv = document.createElement('canvas');
      cv.width = 640;
      cv.height = 360;
      const c = cv.getContext('2d');
      if (c) {
        c.fillStyle = '#0b1426';
        c.fillRect(0, 0, 640, 360);
        c.strokeStyle = 'rgba(124,227,139,0.16)';
        c.lineWidth = 1;
        c.strokeRect(24.5, 24.5, 591, 311);
        c.fillStyle = 'rgba(215,227,244,0.35)';
        c.font = '20px monospace';
        c.textAlign = 'center';
        c.fillText('图像准备中…', 320, 188);
      }
      return cv;
    }

    function drawCover(target: CanvasRenderingContext2D, image: HTMLImageElement): void {
      const iw = image.naturalWidth || image.width || 640;
      const ih = image.naturalHeight || image.height || 360;
      const scale = Math.max(640 / iw, 360 / ih);
      const dw = iw * scale;
      const dh = ih * scale;
      target.drawImage(image, (640 - dw) / 2, (360 - dh) / 2, dw, dh);
    }

    function prepareArtwork(): void {
      if (dataNow.image.kind === 'lighthouse') {
        const art = renderer.makeLighthouseArtCanvas();
        artCanvasRef.current = art ?? makePlaceholder();
        renderNow();
        return;
      }
      const placeholder = makePlaceholder();
      artCanvasRef.current = placeholder;
      renderNow();
      if (typeof Image === 'undefined') {
        showNotice('当前环境不支持加载图片，已使用占位图。');
        return;
      }
      const token = ++loadToken;
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => {
        if (disposed || token !== loadToken) return;
        const cv = document.createElement('canvas');
        cv.width = 640;
        cv.height = 360;
        const c = cv.getContext('2d');
        if (c) {
          drawCover(c, img);
          artCanvasRef.current = cv;
        }
        showNotice(null);
        renderNow();
      };
      img.onerror = () => {
        if (disposed || token !== loadToken) return;
        showNotice('图片加载失败，已使用占位图。');
        renderNow();
      };
      try {
        img.src = dataNow.image.src;
      } catch {
        if (!disposed && token === loadToken) {
          showNotice('图片地址无效，已使用占位图。');
          renderNow();
        }
      }
    }

    // 键盘快捷键（仅 showChrome 时绑定；仅焦点在组件内或 body 时生效；输入控件与原生交互元素不拦截）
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
        if (isSpaceEventTarget(target)) return;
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

    if (showChrome) {
      document.addEventListener('keydown', onKeyDown, false);
    }
    window.addEventListener('resize', onWindowResize, false);
    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(() => {
        renderNow();
      });
      if (frameRef.current) resizeObserver.observe(frameRef.current);
    }

    prepareArtwork();
    renderNow();

    return () => {
      disposed = true;
      loadToken += 1;
      renderNowRef.current = null;
      controllerRef.current = null;
      rendererRef.current = null;
      artCanvasRef.current = null;
      document.removeEventListener('keydown', onKeyDown, false);
      window.removeEventListener('resize', onWindowResize, false);
      resizeObserver?.disconnect();
      controller.destroy();
    };
    // 仅 data / showChrome 变化时重建；reduced、speed 等后续变化在独立 effect 中同步。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, showChrome]);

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
  }, [reduced, data]);

  // speed 属性变化。
  useEffect(() => {
    const controller = controllerRef.current;
    if (!controller || !isAnimationSpeed(speed)) return;
    if (controller.getState().speed !== speed) controller.setSpeed(speed);
  }, [speed, data]);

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
  const totalSeconds = formatDurationNumber(data.meta.totalDuration);

  return (
    <div
      ref={rootRef}
      className={`llm-anim${className ? ` ${className}` : ''}`}
      data-testid="llm-anim"
      data-scene-id={initialScene.id}
      data-scene-index={initial.sceneIndex + 1}
      data-t={initial.t.toFixed(2)}
      data-playing={initial.playing ? 'true' : 'false'}
      data-speed={String(initial.speed)}
      data-reduced={initial.reduced ? 'true' : 'false'}
      data-pause-hint={initialPauseHint ? 'true' : 'false'}
      tabIndex={-1}
    >
      {showHeader ? (
        <header className="llm-anim__topbar">
          <div className="llm-anim__brand">
            <span className="llm-anim__brand-kicker">LLM INTERNALS · VISUAL EXPLAINER</span>
            <div className="llm-anim__brand-title">{data.meta.title}</div>
          </div>
          <div className="llm-anim__top-badges">
            <span className="llm-anim__badge">示意演示 · 非真实模型数据</span>
            <span className="llm-anim__badge">
              7 幕 · {totalSeconds} 秒
            </span>
          </div>
        </header>
      ) : null}
      <main className="llm-anim__main">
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
            data-testid="llm-anim-canvas"
            width={1600}
            height={900}
            role="img"
            aria-label={`第 ${initialScene.number} 幕 ${initialScene.title} 示意画面`}
            aria-describedby={`${summaryId} ${captionId}`}
          >
            {`第 ${initialScene.number} 幕 ${initialScene.title}：${initialScene.summary}`}
          </canvas>
        </section>
        {showChrome ? (
          <section className="llm-anim__caption-bar" aria-label="当前幕讲解">
            <div className="llm-anim__caption-meta">
              <span className="llm-anim__scene-counter" ref={counterRef} data-testid="llm-anim-scene-counter">
                {`${pad2(initialScene.number)} / ${pad2(data.scenes.length)}`}
              </span>
              {createElement(
                HeadingTag,
                {
                  ref: titleRef,
                  id: `${ids}-title`,
                  className: 'llm-anim__scene-title',
                  'data-testid': 'llm-anim-scene-title',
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
              data-testid="llm-anim-caption"
            >
              {initialCaption}
            </p>
          </section>
        ) : (
          <p
            id={captionId}
            ref={captionRef}
            className="llm-anim__sr-only"
            aria-live="polite"
            aria-atomic="true"
          >
            {initialCaption}
          </p>
        )}
        {showChrome ? (
          <>
            <nav className="llm-anim__scene-tabs" aria-label="分幕跳转">
              {data.scenes.map((scene, index) => (
                <button
                  key={scene.id}
                  type="button"
                  ref={(el) => {
                    tabRefs.current[index] = el;
                  }}
                  className="llm-anim__scene-tab"
                  data-scene={scene.id}
                  aria-label={`跳到第 ${numberLabel(index + 1)} 幕：${scene.title}`}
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
                disabled={currentSceneIndex === data.scenes.length - 1}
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
                aria-label={`播放速度 ${formatSpeedLabel(initial.speed)} 倍，点击切换为 ${formatSpeedLabel(
                  ANIMATION_SPEEDS[(ANIMATION_SPEEDS.indexOf(initial.speed) + 1) % ANIMATION_SPEEDS.length] ?? 1,
                )} 倍`}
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
          </>
        ) : null}
        <p
          ref={noticeRef}
          className="llm-anim__image-notice"
          role="status"
          data-testid="llm-anim-image-notice"
          hidden
        />
        <div
          id={summaryId}
          ref={summaryRef}
          className="llm-anim__sr-only"
          aria-live="off"
          data-testid="llm-anim-summary"
        >
          {initialScene.summary}
        </div>
      </main>
    </div>
  );
}

/** 小工具：数字 1..7 → 中文可读的“第 N 幕”标签使用阿拉伯数字，统一保留。 */
function numberLabel(n: number): string {
  return String(n);
}

export const LlmProcessAnimation = forwardRef<LlmProcessAnimationHandle, LlmProcessAnimationProps>(
  function LlmProcessAnimation(props, ref): JSX.Element {
    const { scenario = DEFAULT_SCENARIO, ...rest } = props;
    const compiled = useMemo(() => compileScenario(scenario as LlmAnimationScenario), [scenario]);
    if (!compiled.ok) {
      return <AnimationError errors={compiled.errors} className={props.className} />;
    }
    const key = `${props.showChrome === false ? 'bare' : 'chrome'}:${props.showHeader === false ? 'nohead' : 'head'}`;
    return <AnimationPlayer key={key} {...rest} data={compiled.data} handleRef={ref} />;
  },
);

LlmProcessAnimation.displayName = 'LlmProcessAnimation';

/** 供测试/宿主在需要时直接获取默认场景的编译结果（不参与组件内部状态）。 */
export function getDefaultAnimationData(): AnimationData {
  const compiled = compileScenario(DEFAULT_SCENARIO);
  if (!compiled.ok) throw new Error(compiled.errors.join('; '));
  return compiled.data;
}

export type { AnimationData, AnimationSpeed, AnimationState, LlmAnimationScenario, SceneId };
