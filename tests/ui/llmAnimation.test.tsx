import { createRef, type RefObject } from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LlmProcessAnimation } from '../../src/features/llm-animation/LlmProcessAnimation';
import { CAT_SCENARIO, LIGHTHOUSE_SCENARIO } from '../../src/features/llm-animation/presets';
import type {
  LlmAnimationScenario,
  LlmProcessAnimationHandle,
} from '../../src/features/llm-animation/types';
import { installCanvasMock, type CanvasMockHandle } from '../helpers/canvasMock';

let canvasMock: CanvasMockHandle;
type Frame = (ts: number) => void;
let frameQueue: Map<number, Frame>;
let nextFrameId: number;

beforeEach(() => {
  canvasMock = installCanvasMock();
  frameQueue = new Map();
  nextFrameId = 1;
  vi.stubGlobal('requestAnimationFrame', (cb: Frame): number => {
    const id = nextFrameId;
    nextFrameId += 1;
    frameQueue.set(id, cb);
    return id;
  });
  vi.stubGlobal('cancelAnimationFrame', (id: number): void => {
    frameQueue.delete(id);
  });
});

afterEach(() => {
  cleanup();
  canvasMock.restore();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function runFrame(ts: number): void {
  const cbs = Array.from(frameQueue.values());
  frameQueue.clear();
  act(() => {
    cbs.forEach((cb) => cb(ts));
  });
}

function advanceFrames(startTs: number, count: number): number {
  let ts = startTs;
  for (let i = 0; i < count; i += 1) {
    runFrame(ts);
    ts += 100;
  }
  return ts;
}

function rootEl(): HTMLElement {
  return screen.getByTestId('llm-anim');
}

function actCall<T>(fn: () => T): T {
  let result: T | undefined;
  act(() => {
    result = fn();
  });
  return result as T;
}

function makeHandleRef(): RefObject<LlmProcessAnimationHandle> {
  return createRef<LlmProcessAnimationHandle>();
}

describe('LlmProcessAnimation：默认渲染与静态壳', () => {
  it('渲染默认灯塔场景、画布可访问属性、7 个分幕与 5 个控制按钮；未 autoplay 时暂停在起点', () => {
    render(<LlmProcessAnimation />);
    const root = rootEl();
    expect(root).toHaveAttribute('data-scene-id', 'input');
    expect(root).toHaveAttribute('data-scene-index', '1');
    expect(root).toHaveAttribute('data-t', '0.00');
    expect(root).toHaveAttribute('data-playing', 'false');
    expect(root).toHaveAttribute('data-speed', '1');
    expect(root).toHaveAttribute('data-reduced', 'false');
    expect(root).toHaveAttribute('data-pause-hint', 'true');
    expect(frameQueue.size).toBe(0);

    const canvas = screen.getByTestId('llm-anim-canvas');
    expect(canvas.tagName).toBe('CANVAS');
    expect(canvas).toHaveAttribute('role', 'img');
    expect(canvas).toHaveAttribute('aria-label', '第 1 幕 双模态输入 示意画面');
    const describedBy = (canvas.getAttribute('aria-describedby') ?? '').split(/\s+/).filter(Boolean);
    expect(describedBy).toHaveLength(2);
    const summary = document.getElementById(describedBy[0] ?? '');
    const caption = document.getElementById(describedBy[1] ?? '');
    expect(summary).not.toBeNull();
    expect(caption).not.toBeNull();
    expect(summary?.textContent).toContain('月夜灯塔');
    expect(summary?.textContent).toContain('这张图里有什么？光从哪里来？');
    expect(caption?.textContent).toBe('一次图文问答，模型同时收到两样东西：一段文字，一张图片。');
    expect(caption).toHaveAttribute('aria-live', 'polite');
    expect(caption).toHaveAttribute('aria-atomic', 'true');

    const title = screen.getByRole('heading', { level: 2 });
    expect(title).toHaveTextContent('01 · 双模态输入');
    expect(screen.getByTestId('llm-anim-scene-counter')).toHaveTextContent('01 / 07');

    const tabs = screen.getAllByRole('button', { name: /^跳到第 / });
    expect(tabs).toHaveLength(7);
    expect(tabs[0]).toHaveAttribute('aria-current', 'step');
    expect(tabs[1]).not.toHaveAttribute('aria-current');

    expect(screen.getByRole('button', { name: '开始播放（空格）' })).toHaveTextContent('播放');
    expect(screen.getByRole('button', { name: '上一幕（←）' })).toBeDisabled();
    expect(screen.getByRole('button', { name: '下一幕（→）' })).toBeEnabled();
    expect(screen.getByRole('button', { name: '重播（R）' })).toBeEnabled();
    expect(screen.getByRole('button', { name: '播放速度 1 倍，点击切换为 1.5 倍' })).toHaveTextContent('速度 ×1');
    expect(screen.getByText('0.0 / 10.0 s')).toBeInTheDocument();
    const hint = screen.getByText('减弱动态：手动分幕 · 可点播放动效');
    expect(hint).not.toBeVisible();

    const ctx = canvasMock.getContextFor(canvas as HTMLCanvasElement);
    expect(ctx.__texts).toContain('已暂停在起点 · 按空格或点击「播放」开始');
  });

  it('分幕按钮/上一幕/下一幕/键盘方向键切换场景；字幕、标题、摘要、aria-current 同步', () => {
    render(<LlmProcessAnimation />);
    fireEvent.click(screen.getByRole('button', { name: '跳到第 2 幕：文本分词' }));
    expect(rootEl()).toHaveAttribute('data-scene-id', 'tokenize');
    expect(rootEl()).toHaveAttribute('data-t', '0.00');
    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('02 · 文本分词');
    expect(screen.getByTestId('llm-anim-caption')).toHaveTextContent('第一步是分词');
    expect(screen.getByTestId('llm-anim-summary')).toHaveTextContent('第 2 幕 文本分词');
    expect(screen.getByTestId('llm-anim-canvas')).toHaveAttribute('aria-label', '第 2 幕 文本分词 示意画面');
    expect(screen.getByRole('button', { name: '跳到第 2 幕：文本分词' })).toHaveAttribute('aria-current', 'step');
    expect(screen.getByRole('button', { name: '跳到第 1 幕：双模态输入' })).not.toHaveAttribute('aria-current');
    expect(rootEl()).toHaveAttribute('data-pause-hint', 'true');

    fireEvent.click(screen.getByRole('button', { name: '下一幕（→）' }));
    expect(rootEl()).toHaveAttribute('data-scene-id', 'vision');
    fireEvent.click(screen.getByRole('button', { name: '上一幕（←）' }));
    expect(rootEl()).toHaveAttribute('data-scene-id', 'tokenize');

    fireEvent.keyDown(document.body, { key: 'ArrowRight' });
    expect(rootEl()).toHaveAttribute('data-scene-id', 'vision');
    fireEvent.keyDown(document.body, { key: 'ArrowLeft' });
    expect(rootEl()).toHaveAttribute('data-scene-id', 'tokenize');

    fireEvent.click(screen.getByRole('button', { name: '跳到第 7 幕：输出还原' }));
    expect(screen.getByRole('button', { name: '下一幕（→）' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: '跳到第 1 幕：双模态输入' }));
    expect(screen.getByRole('button', { name: '上一幕（←）' })).toBeDisabled();
    expect(frameQueue.size).toBe(0);
  });

  it('键盘 Space 播放/暂停、R 重播；按钮首次点击即暂停；速度循环 0.5→1.5→2→1', () => {
    render(<LlmProcessAnimation />);
    expect(frameQueue.size).toBe(0);

    fireEvent.keyDown(document.body, { key: ' ' });
    expect(rootEl()).toHaveAttribute('data-playing', 'true');
    expect(screen.getByRole('button', { name: '暂停播放（空格）' })).toHaveTextContent('暂停');
    expect(frameQueue.size).toBe(1);

    advanceFrames(0, 2); // baseline + 0.1s
    expect(rootEl()).toHaveAttribute('data-t', '0.10');
    expect(rootEl()).toHaveAttribute('data-pause-hint', 'false');
    expect(screen.getByText('0.1 / 10.0 s')).toBeInTheDocument();

    // 第一次点击按钮就暂停（不再需要二次点击）
    fireEvent.click(screen.getByRole('button', { name: '暂停播放（空格）' }));
    expect(rootEl()).toHaveAttribute('data-playing', 'false');
    expect(screen.getByRole('button', { name: '开始播放（空格）' })).toHaveTextContent('播放');
    expect(frameQueue.size).toBe(0);
    const frozenT = rootEl().getAttribute('data-t');
    advanceFrames(1000, 2);
    expect(rootEl().getAttribute('data-t')).toBe(frozenT);

    fireEvent.keyDown(document.body, { key: ' ' });
    expect(rootEl()).toHaveAttribute('data-playing', 'true');
    fireEvent.keyDown(document.body, { key: ' ' });
    expect(rootEl()).toHaveAttribute('data-playing', 'false');

    // R 重播
    fireEvent.keyDown(document.body, { key: 'ArrowRight' });
    fireEvent.keyDown(document.body, { key: 'ArrowRight' });
    expect(rootEl()).toHaveAttribute('data-scene-id', 'vision');
    fireEvent.keyDown(document.body, { key: 'r' });
    expect(rootEl()).toHaveAttribute('data-scene-id', 'input');
    expect(rootEl()).toHaveAttribute('data-playing', 'true');
    expect(rootEl()).toHaveAttribute('data-t', '0.00');
    expect(frameQueue.size).toBe(1);
    fireEvent.click(screen.getByRole('button', { name: '暂停播放（空格）' }));

    // 速度循环
    fireEvent.click(screen.getByRole('button', { name: '播放速度 1 倍，点击切换为 1.5 倍' }));
    expect(rootEl()).toHaveAttribute('data-speed', '1.5');
    fireEvent.click(screen.getByRole('button', { name: '播放速度 1.5 倍，点击切换为 2 倍' }));
    expect(rootEl()).toHaveAttribute('data-speed', '2');
    fireEvent.click(screen.getByRole('button', { name: '播放速度 2 倍，点击切换为 0.5 倍' }));
    expect(rootEl()).toHaveAttribute('data-speed', '0.5');
    fireEvent.click(screen.getByRole('button', { name: '播放速度 0.5 倍，点击切换为 1 倍' }));
    expect(rootEl()).toHaveAttribute('data-speed', '1');
  });

  it('handle：goTo/getState/getData/setSpeed/play/pause 与非法参数 RangeError', () => {
    const ref = makeHandleRef();
    render(<LlmProcessAnimation ref={ref} />);
    const handle = ref.current;
    expect(handle).not.toBeNull();
    if (!handle) return;

    const initial = handle.getState();
    expect(initial).toMatchObject({
      sceneId: 'input', sceneIndex: 0, sceneNumber: 1, t: 0, duration: 10,
      playing: false, speed: 1, reduced: false, sceneCount: 7, totalDuration: 108,
    });
    expect(Object.isFrozen(initial)).toBe(true);
    expect(handle.getData().meta.prompt).toBe(LIGHTHOUSE_SCENARIO.prompt);
    expect(handle.getData().scenes).toHaveLength(7);
    const data = handle.getData();
    expect(Object.isFrozen(data)).toBe(true);
    expect(Object.isFrozen(data.meta)).toBe(true);
    expect(Object.isFrozen(data.scenes)).toBe(true);
    expect(Object.isFrozen(data.scenes[0])).toBe(true);
    expect(Object.isFrozen(data.textTokens)).toBe(true);
    expect(Object.isFrozen(data.attention)).toBe(true);
    const tampered = data as unknown as { meta: { prompt: string } };
    expect(() => {
      tampered.meta.prompt = '被篡改';
    }).toThrow(TypeError);
    expect(handle.getData().meta.prompt).toBe(LIGHTHOUSE_SCENARIO.prompt);

    const snap = actCall(() => handle.goTo('decode', 7.35));
    expect(snap).toMatchObject({ sceneId: 'decode', t: 7.35, playing: false });
    expect(rootEl()).toHaveAttribute('data-t', '7.35');
    expect(rootEl()).toHaveAttribute('data-scene-id', 'decode');
    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('06 · 自回归解码');
    expect(rootEl()).toHaveAttribute('data-pause-hint', 'false');
    expect(actCall(() => handle.goTo(2, 999)).t).toBe(14);
    expect(actCall(() => handle.goTo('input', -3)).t).toBe(0);
    expect(rootEl()).toHaveAttribute('data-pause-hint', 'true');

    expect(() => handle.goTo('nope' as never)).toThrow(RangeError);
    expect(() => handle.goTo(8)).toThrow(RangeError);
    expect(() => handle.goTo('decode', Number.NaN)).toThrow(RangeError);
    expect(() => handle.setSpeed(3 as never)).toThrow(RangeError);

    actCall(() => handle.setSpeed(2));
    expect(rootEl()).toHaveAttribute('data-speed', '2');
    actCall(() => handle.play());
    expect(rootEl()).toHaveAttribute('data-playing', 'true');
    expect(frameQueue.size).toBe(1);
    actCall(() => handle.pause());
    expect(rootEl()).toHaveAttribute('data-playing', 'false');
    expect(frameQueue.size).toBe(0);
    actCall(() => handle.setSpeed(1.5));
    actCall(() => handle.goTo('decode', 23));
    actCall(() => handle.play());
    advanceFrames(0, 8); // baseline + 7 帧 × 0.15s = 1.05s → 跨入 output
    expect(handle.getState().sceneId).toBe('output');
    expect(handle.getState().playing).toBe(true);
    expect(handle.getState().t).toBeGreaterThan(0);
    expect(handle.getState().t).toBeLessThan(0.2);
  });

  it('showHeader=false 隐藏品牌顶栏；headingLevel=3 使用 h3；showChrome=false 只保留画布与读屏摘要', () => {
    const { rerender } = render(
      <LlmProcessAnimation showHeader={false} headingLevel={3} />,
    );
    expect(screen.queryByText('LLM INTERNALS · VISUAL EXPLAINER')).toBeNull();
    expect(screen.getByRole('heading', { level: 3 })).toHaveTextContent('01 · 双模态输入');
    expect(screen.queryByRole('heading', { level: 2 })).toBeNull();

    rerender(<LlmProcessAnimation showChrome={false} showHeader={false} />);
    expect(screen.queryByRole('button', { name: /跳到第 / })).toBeNull();
    expect(screen.queryByRole('button', { name: /播放（空格）/ })).toBeNull();
    expect(screen.getByTestId('llm-anim-canvas')).toBeInTheDocument();
    expect(screen.getByTestId('llm-anim-summary')).toHaveTextContent('月夜灯塔');
    expect(document.querySelector('[aria-live="polite"]')).not.toBeNull();

    // 不绑定全局快捷键
    fireEvent.keyDown(document.body, { key: 'ArrowRight' });
    fireEvent.keyDown(document.body, { key: ' ' });
    expect(rootEl()).toHaveAttribute('data-scene-id', 'input');
    expect(rootEl()).toHaveAttribute('data-playing', 'false');
    expect(frameQueue.size).toBe(0);
  });

  it('外部输入控件聚焦时不拦截方向键、空格与 R', () => {
    render(
      <div>
        <input data-testid="external-input" />
        <LlmProcessAnimation />
      </div>,
    );
    const input = screen.getByTestId('external-input');
    fireEvent.keyDown(input, { key: 'ArrowRight' });
    fireEvent.keyDown(input, { key: ' ' });
    fireEvent.keyDown(input, { key: 'r' });
    expect(rootEl()).toHaveAttribute('data-scene-id', 'input');
    expect(rootEl()).toHaveAttribute('data-playing', 'false');
    expect(frameQueue.size).toBe(0);
    fireEvent.keyDown(document.body, { key: 'ArrowRight' });
    expect(rootEl()).toHaveAttribute('data-scene-id', 'tokenize');
  });

  it('外部 role 型控件、tabIndex=-1 容器与原生按钮聚焦时不拦截快捷键', () => {
    render(
      <div>
        <div role="button" tabIndex={0} data-testid="external-role-button">
          role button
        </div>
        <section tabIndex={-1} data-testid="external-panel">
          panel
        </section>
        <button type="button" data-testid="external-native-button">
          native
        </button>
        <LlmProcessAnimation />
      </div>,
    );
    const roleButton = screen.getByTestId('external-role-button');
    expect(fireEvent.keyDown(roleButton, { key: 'ArrowRight' })).toBe(true);
    expect(fireEvent.keyDown(roleButton, { key: ' ' })).toBe(true);
    expect(fireEvent.keyDown(roleButton, { key: 'r' })).toBe(true);
    expect(rootEl()).toHaveAttribute('data-scene-id', 'input');
    expect(rootEl()).toHaveAttribute('data-playing', 'false');
    expect(frameQueue.size).toBe(0);

    const panel = screen.getByTestId('external-panel');
    expect(fireEvent.keyDown(panel, { key: 'ArrowRight' })).toBe(true);
    expect(rootEl()).toHaveAttribute('data-scene-id', 'input');

    const nativeButton = screen.getByTestId('external-native-button');
    expect(fireEvent.keyDown(nativeButton, { key: ' ' })).toBe(true);
    expect(rootEl()).toHaveAttribute('data-playing', 'false');
    expect(frameQueue.size).toBe(0);

    // body 上仍然生效
    fireEvent.keyDown(document.body, { key: 'ArrowRight' });
    expect(rootEl()).toHaveAttribute('data-scene-id', 'tokenize');
  });
});

describe('LlmProcessAnimation：autoplay 与卸载清理', () => {
  it('autoplay 启动唯一 rAF 循环并推进；卸载时取消 rAF', () => {
    const ref = makeHandleRef();
    const view = render(<LlmProcessAnimation autoplay ref={ref} />);
    const root = rootEl();
    expect(root).toHaveAttribute('data-playing', 'true');
    expect(frameQueue.size).toBe(1);

    advanceFrames(0, 3); // baseline + 0.2s
    expect(root.getAttribute('data-t')).toBe('0.20');
    expect(screen.getByText('0.2 / 10.0 s')).toBeInTheDocument();
    expect(root).toHaveAttribute('data-playing', 'true');
    expect(screen.getByRole('button', { name: '暂停播放（空格）' })).toBeInTheDocument();

    view.unmount();
    expect(frameQueue.size).toBe(0);
    expect(() => advanceFrames(1000, 2)).not.toThrow();
    expect(ref.current).toBeNull();
  });

  it('到达末幕终态后停止 rAF 并显示重播；再次播放回到开头', () => {
    const ref = makeHandleRef();
    render(<LlmProcessAnimation ref={ref} startScene="output" startTime={13.95} autoplay />);
    const handle = ref.current;
    expect(handle).not.toBeNull();
    if (!handle) return;
    expect(rootEl()).toHaveAttribute('data-scene-id', 'output');
    advanceFrames(0, 3); // baseline + 0.2s → 终点
    expect(handle.getState()).toMatchObject({ sceneId: 'output', t: 14, playing: false });
    expect(rootEl()).toHaveAttribute('data-playing', 'false');
    expect(screen.getByRole('button', { name: '重播（空格）' })).toHaveTextContent('重播');
    expect(frameQueue.size).toBe(0);
    fireEvent.click(screen.getByRole('button', { name: '重播（空格）' }));
    expect(rootEl()).toHaveAttribute('data-scene-id', 'input');
    expect(rootEl()).toHaveAttribute('data-playing', 'true');
    expect(rootEl()).toHaveAttribute('data-t', '0.00');
    expect(frameQueue.size).toBe(1);
  });
});

describe('LlmProcessAnimation：reduced 显式 opt-in', () => {
  it('reduced 初始：终态静帧、无 rAF、按钮可点；play()/body Space no-op；点击按钮才 opt-in 并播放', () => {
    const ref = makeHandleRef();
    render(<LlmProcessAnimation ref={ref} reduced autoplay />);
    const root = rootEl();
    expect(root).toHaveAttribute('data-reduced', 'true');
    expect(root).toHaveAttribute('data-playing', 'false');
    expect(root).toHaveAttribute('data-t', '10.00');
    expect(root).toHaveAttribute('data-pause-hint', 'false');
    expect(frameQueue.size).toBe(0);
    const playButton = screen.getByRole('button', { name: '播放动效（覆盖减弱动态偏好）' });
    expect(playButton).toHaveTextContent('播放动效');
    expect(playButton).toBeEnabled();
    expect(playButton).toHaveAttribute('data-mode', 'reduced');
    const hint = screen.getByText('减弱动态：手动分幕 · 可点播放动效');
    expect(hint).toBeVisible();

    // 程序化 play() 与 body Space 在 reduced 下不绕过偏好
    ref.current?.play();
    expect(root).toHaveAttribute('data-playing', 'false');
    expect(root).toHaveAttribute('data-reduced', 'true');
    expect(frameQueue.size).toBe(0);
    fireEvent.keyDown(document.body, { key: ' ' });
    expect(root).toHaveAttribute('data-playing', 'false');
    expect(frameQueue.size).toBe(0);

    // 画布不应显示「已暂停在起点」提示
    const ctx = canvasMock.getContextFor(screen.getByTestId('llm-anim-canvas') as HTMLCanvasElement);
    expect(ctx.__texts.join('\n')).not.toContain('已暂停在起点');

    // 真实点击 → 退出 reduced；当前在 input 幕末（非末幕）→ 进入 tokenize 播放
    fireEvent.click(playButton);
    expect(root).toHaveAttribute('data-reduced', 'false');
    expect(root).toHaveAttribute('data-playing', 'true');
    expect(root).toHaveAttribute('data-scene-id', 'tokenize');
    expect(root).toHaveAttribute('data-t', '0.00');
    expect(screen.getByRole('button', { name: '暂停播放（空格）' })).toHaveTextContent('暂停');
    expect(screen.queryByText('减弱动态：手动分幕 · 可点播放动效')).not.toBeVisible();
    expect(frameQueue.size).toBe(1);
    advanceFrames(0, 2);
    expect(root.getAttribute('data-t')).toBe('0.10');
  });

  it('reduced 显式时间/场景：点击播放从当前幕当前 t 继续', () => {
    render(<LlmProcessAnimation reduced startScene="decode" startTime={5} />);
    expect(rootEl()).toHaveAttribute('data-scene-id', 'decode');
    expect(rootEl()).toHaveAttribute('data-t', '5.00');
    fireEvent.click(screen.getByRole('button', { name: '播放动效（覆盖减弱动态偏好）' }));
    expect(rootEl()).toHaveAttribute('data-reduced', 'false');
    expect(rootEl()).toHaveAttribute('data-scene-id', 'decode');
    expect(rootEl()).toHaveAttribute('data-playing', 'true');
    advanceFrames(0, 3);
    expect(Number(rootEl().getAttribute('data-t'))).toBeGreaterThan(5.15);
  });

  it('reduced 属性变化：切到 reduced 暂停并停止时钟，切回不自动播放', () => {
    const { rerender } = render(<LlmProcessAnimation autoplay />);
    advanceFrames(0, 3);
    expect(rootEl().getAttribute('data-t')).toBe('0.20');
    expect(frameQueue.size).toBe(1);
    rerender(<LlmProcessAnimation reduced autoplay />);
    expect(rootEl()).toHaveAttribute('data-reduced', 'true');
    expect(rootEl()).toHaveAttribute('data-playing', 'false');
    expect(frameQueue.size).toBe(0);
    expect(screen.getByRole('button', { name: '播放动效（覆盖减弱动态偏好）' })).toBeEnabled();
    expect(screen.getByText('减弱动态：手动分幕 · 可点播放动效')).toBeVisible();
    rerender(<LlmProcessAnimation autoplay />);
    expect(rootEl()).toHaveAttribute('data-reduced', 'false');
    expect(rootEl()).toHaveAttribute('data-playing', 'false');
    expect(screen.getByRole('button', { name: '开始播放（空格）' })).toBeInTheDocument();
    expect(frameQueue.size).toBe(0);
  });

  it('未传 reduced 时跟随系统 prefers-reduced-motion', () => {
    const listeners: Array<(event: { matches: boolean }) => void> = [];
    const original = window.matchMedia;
    window.matchMedia = ((query: string): MediaQueryList => ({
      matches: query.includes('prefers-reduced-motion'),
      media: query,
      onchange: null,
      addListener: () => undefined,
      removeListener: () => undefined,
      addEventListener: (_type: string, listener: EventListenerOrEventListenerObject) => {
        if (typeof listener === 'function') {
          listeners.push(listener as unknown as (event: { matches: boolean }) => void);
        }
      },
      removeEventListener: () => undefined,
      dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia;
    try {
      render(<LlmProcessAnimation autoplay />);
      expect(rootEl()).toHaveAttribute('data-reduced', 'true');
      expect(rootEl()).toHaveAttribute('data-playing', 'false');
      expect(frameQueue.size).toBe(0);
    } finally {
      window.matchMedia = original;
    }
  });

  it('未传 reduced 时响应系统媒体查询 change：进入 reduced 停表，退出不自动播放', () => {
    const listeners: Array<(event: { matches: boolean }) => void> = [];
    let systemReduced = false;
    const original = window.matchMedia;
    window.matchMedia = ((query: string): MediaQueryList => ({
      get matches() {
        return query.includes('prefers-reduced-motion') ? systemReduced : false;
      },
      media: query,
      onchange: null,
      addListener: () => undefined,
      removeListener: () => undefined,
      addEventListener: (_type: string, listener: EventListenerOrEventListenerObject) => {
        if (typeof listener === 'function') {
          listeners.push(listener as unknown as (event: { matches: boolean }) => void);
        }
      },
      removeEventListener: () => undefined,
      dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia;
    try {
      render(<LlmProcessAnimation autoplay />);
      expect(rootEl()).toHaveAttribute('data-reduced', 'false');
      expect(rootEl()).toHaveAttribute('data-playing', 'true');
      expect(frameQueue.size).toBe(1);
      expect(listeners.length).toBeGreaterThan(0);

      act(() => {
        systemReduced = true;
        listeners.forEach((listener) => listener({ matches: true }));
      });
      expect(rootEl()).toHaveAttribute('data-reduced', 'true');
      expect(rootEl()).toHaveAttribute('data-playing', 'false');
      expect(frameQueue.size).toBe(0);

      act(() => {
        systemReduced = false;
        listeners.forEach((listener) => listener({ matches: false }));
      });
      expect(rootEl()).toHaveAttribute('data-reduced', 'false');
      expect(rootEl()).toHaveAttribute('data-playing', 'false');
      expect(frameQueue.size).toBe(0);
    } finally {
      window.matchMedia = original;
    }
  });
});

describe('LlmProcessAnimation：动态场景与错误处理', () => {
  it('scenario 变化时重建数据、摘要、时长与字体/标题；动态短回答时长 99.25s', () => {
    const ref = makeHandleRef();
    const custom: LlmAnimationScenario = {
      prompt: '请描述图片的主要内容',
      answer: '一只橘猫趴在窗台上。',
    };
    const { rerender } = render(<LlmProcessAnimation ref={ref} scenario={LIGHTHOUSE_SCENARIO} />);
    expect(screen.getByTestId('llm-anim-summary')).toHaveTextContent('月夜灯塔');
    expect(ref.current?.getState().totalDuration).toBe(108);

    rerender(<LlmProcessAnimation ref={ref} scenario={CAT_SCENARIO} />);
    expect(screen.getByTestId('llm-anim-summary')).toHaveTextContent('窗台上的橘猫');
    expect(screen.getByTestId('llm-anim-summary')).toHaveTextContent('窗台上有什么？它在看什么？');
    expect(screen.getByTestId('llm-anim-caption')).toHaveTextContent('一次图文问答');
    expect(ref.current?.getData().meta.prompt).toBe(CAT_SCENARIO.prompt);
    expect(ref.current?.getData().textTokens).toHaveLength(10);
    expect(ref.current?.getState().totalDuration).toBe(108);

    rerender(<LlmProcessAnimation ref={ref} scenario={custom} />);
    const handle = ref.current;
    expect(handle).not.toBeNull();
    if (!handle) return;
    expect(handle.getData().outputTokens).toHaveLength(7);
    expect(handle.getState().totalDuration).toBeCloseTo(99.25, 9);
    expect(screen.getByTestId('llm-anim-summary')).toHaveTextContent('请描述图片的主要内容');
    expect(screen.getByTestId('llm-anim-summary')).toHaveTextContent('第 1 幕 双模态输入');
    expect(screen.getByTestId('llm-anim-canvas')).toHaveAttribute('aria-label', '第 1 幕 双模态输入 示意画面');
    actCall(() => handle.goTo('decode', 15.25));
    expect(rootEl()).toHaveAttribute('data-t', '15.25');
    expect(screen.getByTestId('llm-anim-summary')).toHaveTextContent('共 7 步');
    expect(screen.getByTestId('llm-anim-summary')).toHaveTextContent('KV 由 150 格增至 192 格');
    actCall(() => handle.goTo('output', 14));
    expect(screen.getByTestId('llm-anim-summary')).toHaveTextContent('共 10 个字符');
  });

  it('scenario 变化会取消旧 rAF；旧帧失效且不驱动新场景', () => {
    const ref = makeHandleRef();
    const { rerender } = render(<LlmProcessAnimation ref={ref} autoplay />);
    expect(frameQueue.size).toBe(1);
    const oldCallback = Array.from(frameQueue.values())[0] as Frame;
    const cancelSpy = vi.fn((id: number): void => {
      frameQueue.delete(id);
    });
    vi.stubGlobal('cancelAnimationFrame', cancelSpy);
    rerender(<LlmProcessAnimation ref={ref} autoplay scenario={CAT_SCENARIO} />);
    // 旧 controller.destroy 取消旧帧；新 controller 启动一帧
    expect(cancelSpy).toHaveBeenCalled();
    expect(frameQueue.size).toBe(1);
    expect(ref.current?.getState().sceneId).toBe('input');
    expect(ref.current?.getState().t).toBe(0);

    // 过期旧帧回调被调用时不得推进/改画新场景，也不得重新调度
    act(() => {
      oldCallback(5000);
    });
    expect(ref.current?.getState().t).toBe(0);
    expect(rootEl().getAttribute('data-t')).toBe('0.00');
    expect(frameQueue.size).toBe(1);

    // 新 controller 的帧仍正常推进
    const next = frameQueue.values().next().value as Frame | undefined;
    if (next) next(0);
    const next2 = Array.from(frameQueue.values())[0];
    if (next2) next2(100);
    expect(rootEl().getAttribute('data-t')).toBe('0.10');
    expect(rootEl()).toHaveAttribute('data-scene-id', 'input');
  });

  it('非法 scenario 显示可读错误面板而不抛错', () => {
    render(<LlmProcessAnimation scenario={{ prompt: '', answer: '猫' }} />);
    const alert = screen.getByTestId('llm-anim-error');
    expect(alert).toHaveAttribute('role', 'alert');
    expect(alert).toHaveTextContent('提问不能为空');
    expect(screen.queryByTestId('llm-anim-canvas')).toBeNull();
  });

  it('自定义图片加载失败时显示可读降级提示，不抛错且控件仍可用', async () => {
    class FailingImage {
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      decoding = '';
      set src(_value: string) {
        queueMicrotask(() => this.onerror?.());
      }
    }
    vi.stubGlobal('Image', FailingImage as unknown as typeof Image);
    render(
      <LlmProcessAnimation
        scenario={{
          prompt: '图',
          answer: '猫',
          image: { kind: 'src', src: 'data:image/png;base64,AAAA', name: '坏图' },
        }}
      />,
    );
    const notice = screen.getByTestId('llm-anim-image-notice');
    expect(notice).not.toBeVisible();
    await act(async () => {
      await Promise.resolve();
    });
    expect(notice).toBeVisible();
    expect(notice).toHaveTextContent('图片加载失败，已使用占位图。');
    expect(rootEl()).toHaveAttribute('data-scene-id', 'input');
    expect(screen.getByRole('button', { name: '开始播放（空格）' })).toBeEnabled();
  });
});

describe('LlmProcessAnimation：handle.optIn 与回调', () => {
  it('handle.optIn 退出 reduced 并播放，通知 onReducedChange 与 onSceneChange', () => {
    const ref = makeHandleRef();
    const onReducedChange = vi.fn();
    const onSceneChange = vi.fn();
    render(
      <LlmProcessAnimation
        ref={ref}
        reduced
        autoplay
        onReducedChange={onReducedChange}
        onSceneChange={onSceneChange}
      />,
    );
    expect(rootEl()).toHaveAttribute('data-reduced', 'true');
    expect(rootEl()).toHaveAttribute('data-playing', 'false');
    actCall(() => ref.current?.optIn());
    expect(rootEl()).toHaveAttribute('data-reduced', 'false');
    expect(rootEl()).toHaveAttribute('data-playing', 'true');
    expect(onReducedChange).toHaveBeenCalledWith(false);
    expect(onSceneChange).toHaveBeenCalledWith('tokenize');
    expect(frameQueue.size).toBe(1);
  });

  it('onSceneChange 随切幕触发；到达末幕终点时 onEnd 只触发一次', () => {
    const ref = makeHandleRef();
    const onSceneChange = vi.fn();
    const onEnd = vi.fn();
    const { unmount } = render(
      <LlmProcessAnimation ref={ref} onSceneChange={onSceneChange} onEnd={onEnd} />,
    );
    actCall(() => ref.current?.next());
    expect(onSceneChange).toHaveBeenLastCalledWith('tokenize');
    actCall(() => ref.current?.selectScene('output'));
    expect(onSceneChange).toHaveBeenLastCalledWith('output');
    unmount();

    render(
      <LlmProcessAnimation
        autoplay
        startScene="output"
        startTime={13.95}
        onEnd={onEnd}
      />,
    );
    advanceFrames(0, 4);
    expect(onEnd).toHaveBeenCalledTimes(1);
    expect(rootEl()).toHaveAttribute('data-playing', 'false');
    expect(frameQueue.size).toBe(0);
  });

  it('父组件重渲染且动画状态已推进时不改写同值字幕（保护 aria-live）', async () => {
    const { rerender } = render(<LlmProcessAnimation />);
    const caption = screen.getByTestId('llm-anim-caption');
    const mutations: MutationRecord[] = [];
    const observer = new MutationObserver((records) => {
      mutations.push(...records);
    });
    observer.observe(caption, { childList: true, characterData: true, subtree: true });
    await act(async () => {
      rerender(<LlmProcessAnimation />);
      await Promise.resolve();
    });
    expect(mutations).toHaveLength(0);
    observer.disconnect();
  });
});
