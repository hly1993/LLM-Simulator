import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ConceptEpisodePlayer } from '../../src/features/animation-series/ConceptEpisodePlayer';
import { SERIES_EPISODES } from '../../src/features/animation-series/episodes';
import { buildConceptTimeline, conceptCaptionAt } from '../../src/features/animation-series/timeline';
import { installCanvasMock, type CanvasMockHandle } from '../helpers/canvasMock';

const episode = SERIES_EPISODES[0];
const timeline = buildConceptTimeline(episode);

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

function canvasTexts(): string[] {
  const canvas = screen.getByTestId('concept-anim-canvas') as HTMLCanvasElement;
  return canvasMock.getContextFor(canvas).__texts;
}

describe('ConceptEpisodePlayer：默认渲染与静态壳（6 景机制分镜）', () => {
  it('渲染概念播放器结构、可访问属性与 6 个分幕；autoplay 唯一 rAF；无编辑/上传/预设', () => {
    render(<ConceptEpisodePlayer episode={episode} autoplay headingLevel={3} />);
    const root = rootEl();
    expect(root).toHaveAttribute('data-testid', 'llm-anim');
    expect(root).toHaveAttribute('data-anim-kind', 'concept');
    expect(root).toHaveAttribute('data-episode-id', 'attention');
    expect(root).toHaveAttribute('data-scene-id', 'tokens-qkv');
    expect(root).toHaveAttribute('data-scene-index', '1');
    expect(root).toHaveAttribute('data-t', '0.00');
    expect(root).toHaveAttribute('data-playing', 'true');
    expect(root).toHaveAttribute('data-speed', '1');
    expect(root).toHaveAttribute('data-reduced', 'false');
    expect(root).toHaveAttribute('data-pause-hint', 'false');
    expect(root).toHaveAttribute('tabindex', '-1');
    expect(root.className).toContain('llm-anim');
    expect(root.className).toContain('llm-anim--concept');
    expect(frameQueue.size).toBe(1);

    const scene0 = timeline.scenes[0]!;
    const canvas = screen.getByTestId('concept-anim-canvas');
    expect(canvas.tagName).toBe('CANVAS');
    expect(canvas).toHaveAttribute('role', 'img');
    expect(canvas).toHaveAttribute('aria-label', `第 1 幕 ${scene0.title} 示意画面`);
    const describedBy = (canvas.getAttribute('aria-describedby') ?? '').split(/\s+/).filter(Boolean);
    expect(describedBy).toHaveLength(2);
    const summary = document.getElementById(describedBy[0] ?? '');
    const caption = document.getElementById(describedBy[1] ?? '');
    expect(summary).toBe(screen.getByTestId('concept-anim-summary'));
    expect(caption).toBe(screen.getByTestId('concept-anim-caption'));
    expect(summary?.textContent).toBe(scene0.summary);
    expect(caption?.textContent).toBe(scene0.captions[0]?.text);
    expect(caption).toHaveAttribute('aria-live', 'polite');
    expect(caption).toHaveAttribute('aria-atomic', 'true');
    expect(summary).toHaveAttribute('aria-live', 'off');
    expect(canvas.textContent).toBe(`第 1 幕 ${scene0.title}：${scene0.summary}`);

    const title = screen.getByRole('heading', { level: 3 });
    expect(title).toHaveTextContent(`01 · ${scene0.title}`);
    expect(screen.queryByRole('heading', { level: 2 })).toBeNull();
    expect(screen.getByTestId('concept-anim-scene-counter')).toHaveTextContent('01 / 06');
    expect(screen.getByTestId('concept-anim-scene-title')).toBe(title);

    const tabs = screen.getAllByRole('button', { name: /^跳到第 / });
    expect(tabs).toHaveLength(6);
    expect(tabs.map((tab) => tab.getAttribute('data-scene'))).toEqual(
      timeline.scenes.map((scene) => scene.id),
    );
    expect(tabs[0]).toHaveAttribute('data-scene', 'tokens-qkv');
    expect(tabs[0]).toHaveAttribute('aria-current', 'step');
    expect(tabs[1]).not.toHaveAttribute('aria-current');
    expect(tabs[0]).toHaveTextContent('01');
    expect(tabs[0]).toHaveTextContent('词元');
    expect(tabs[1]).toHaveTextContent('02');
    expect(tabs[1]).toHaveTextContent('打分');
    expect(tabs[2]).toHaveTextContent('03');
    expect(tabs[2]).toHaveTextContent('权重');
    expect(tabs[3]).toHaveTextContent('04');
    expect(tabs[3]).toHaveTextContent('汇合');
    expect(tabs[4]).toHaveTextContent('05');
    expect(tabs[4]).toHaveTextContent('对比');
    expect(tabs[5]).toHaveTextContent('06');
    expect(tabs[5]).toHaveTextContent('公式');
    // 旧四幕分幕 id 不再出现。
    for (const legacyId of ['hook', 'breakdown', 'takeaway']) {
      expect(document.querySelector(`[data-scene="${legacyId}"]`)).toBeNull();
    }

    const playButton = screen.getByRole('button', { name: '暂停播放（空格）' });
    expect(playButton).toHaveTextContent('暂停');
    expect(playButton).toHaveAttribute('data-mode', 'playing');
    expect(playButton.className).toContain('llm-anim__play');
    expect(screen.getByRole('button', { name: '上一幕（←）' })).toBeDisabled();
    expect(screen.getByRole('button', { name: '下一幕（→）' })).toBeEnabled();
    expect(screen.getByRole('button', { name: '重播（R）' })).toBeEnabled();
    expect(screen.getByRole('button', { name: '播放速度 1 倍，点击切换为 1.5 倍' })).toHaveTextContent(
      '速度 ×1',
    );
    expect(screen.getByText('0.0 / 10.0 s')).toBeInTheDocument();
    const hint = screen.getByText('减弱动态：手动分幕 · 可点播放动效');
    expect(hint).not.toBeVisible();

    expect(screen.queryByTestId('llm-anim-editor')).toBeNull();
    expect(document.querySelector('input[type="file"]')).toBeNull();
    expect(screen.queryByText('LLM INTERNALS · VISUAL EXPLAINER')).toBeNull();
    expect(screen.queryByTestId('llm-anim-image-notice')).toBeNull();
    expect(screen.queryByTestId('llm-anim-preset-lighthouse')).toBeNull();

    const texts = canvasTexts();
    const all = texts.join('\n');
    expect(all).not.toContain('已暂停');
    expect(texts).toContain('LLM 基础概念 · 01 / 07');
    expect(texts).toContain(episode.conceptTag);
    // 说明句只进 DOM：画布不绘制整句字幕/摘要。
    expect(texts).not.toContain(scene0.captions[0]?.text);
    expect(texts).not.toContain(scene0.summary);
    expect(all).not.toContain('一句话记住');
  });

  it('className 追加到根节点；headingLevel 默认 2', () => {
    render(<ConceptEpisodePlayer episode={episode} className="extra-class" />);
    expect(rootEl().className).toBe('llm-anim llm-anim--concept extra-class');
    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent(
      `01 · ${timeline.scenes[0]!.title}`,
    );
  });

  it('嵌入页面时只存在单一 main landmark（播放器内部不再渲染 main）', () => {
    const view = render(
      <main data-testid="host-main">
        <ConceptEpisodePlayer episode={episode} headingLevel={3} />
      </main>,
    );
    expect(screen.getAllByRole('main')).toHaveLength(1);
    expect(screen.getByTestId('host-main')).toBeInTheDocument();
    expect(view.container.querySelectorAll('main')).toHaveLength(1);
    const inner = rootEl().querySelector('.llm-anim__main');
    expect(inner).not.toBeNull();
    expect(inner?.tagName).toBe('DIV');
    expect(rootEl().querySelector('main')).toBeNull();
    expect(rootEl().closest('main')).toBe(screen.getByTestId('host-main'));
  });

  it('暂停在起点：data-pause-hint 为 true 且画布绘制暂停提示；播放后提示属性变 false', () => {
    render(<ConceptEpisodePlayer episode={episode} />);
    const root = rootEl();
    expect(root).toHaveAttribute('data-playing', 'false');
    expect(root).toHaveAttribute('data-t', '0.00');
    expect(root).toHaveAttribute('data-pause-hint', 'true');
    expect(frameQueue.size).toBe(0);
    expect(screen.getByRole('button', { name: '开始播放（空格）' })).toHaveTextContent('播放');
    expect(canvasTexts()).toContain('已暂停 · 按空格或点播放继续');

    fireEvent.click(screen.getByRole('button', { name: '开始播放（空格）' }));
    expect(root).toHaveAttribute('data-playing', 'true');
    expect(root).toHaveAttribute('data-pause-hint', 'false');
    expect(frameQueue.size).toBe(1);
  });
});

describe('ConceptEpisodePlayer：控制、分幕与键盘', () => {
  it('分幕 tab / 上一幕 / 下一幕 / 方向键切幕；标题、字幕、摘要、aria-current、canvas aria-label 同步', () => {
    render(<ConceptEpisodePlayer episode={episode} headingLevel={3} />);
    const scene0 = timeline.scenes[0]!;
    const second = timeline.scenes[1]!;
    fireEvent.click(screen.getByRole('button', { name: `跳到第 2 幕：${second.title}` }));
    expect(rootEl()).toHaveAttribute('data-scene-id', 'qk-scores');
    expect(rootEl()).toHaveAttribute('data-scene-index', '2');
    expect(rootEl()).toHaveAttribute('data-t', '0.00');
    expect(rootEl()).toHaveAttribute('data-pause-hint', 'true');
    expect(screen.getByRole('heading', { level: 3 })).toHaveTextContent(`02 · ${second.title}`);
    expect(screen.getByTestId('concept-anim-scene-counter')).toHaveTextContent('02 / 06');
    expect(screen.getByTestId('concept-anim-caption')).toHaveTextContent(second.captions[0]?.text ?? '');
    expect(screen.getByTestId('concept-anim-summary')).toHaveTextContent(second.summary);
    expect(screen.getByTestId('concept-anim-canvas')).toHaveAttribute(
      'aria-label',
      `第 2 幕 ${second.title} 示意画面`,
    );
    expect(screen.getByRole('button', { name: `跳到第 2 幕：${second.title}` })).toHaveAttribute(
      'aria-current',
      'step',
    );
    expect(screen.getByRole('button', { name: `跳到第 1 幕：${scene0.title}` })).not.toHaveAttribute(
      'aria-current',
    );

    fireEvent.click(screen.getByRole('button', { name: '下一幕（→）' }));
    expect(rootEl()).toHaveAttribute('data-scene-id', 'softmax-weights');
    fireEvent.click(screen.getByRole('button', { name: '上一幕（←）' }));
    expect(rootEl()).toHaveAttribute('data-scene-id', 'qk-scores');
    fireEvent.keyDown(document.body, { key: 'ArrowRight' });
    expect(rootEl()).toHaveAttribute('data-scene-id', 'softmax-weights');
    fireEvent.keyDown(document.body, { key: 'ArrowLeft' });
    expect(rootEl()).toHaveAttribute('data-scene-id', 'qk-scores');

    const last = timeline.scenes[5]!;
    fireEvent.click(screen.getByRole('button', { name: `跳到第 6 幕：${last.title}` }));
    expect(rootEl()).toHaveAttribute('data-scene-id', 'attention-formula');
    expect(rootEl()).toHaveAttribute('data-scene-index', '6');
    expect(screen.getByTestId('concept-anim-scene-counter')).toHaveTextContent('06 / 06');
    expect(screen.getByRole('button', { name: '下一幕（→）' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: `跳到第 1 幕：${scene0.title}` }));
    expect(screen.getByRole('button', { name: '上一幕（←）' })).toBeDisabled();
    expect(frameQueue.size).toBe(0);
  });

  it('Space 播放/暂停、R 重播；暂停按钮首次点击即暂停；速度循环 1→1.5→2→0.5→1', () => {
    render(<ConceptEpisodePlayer episode={episode} />);
    expect(frameQueue.size).toBe(0);

    fireEvent.keyDown(document.body, { key: ' ' });
    expect(rootEl()).toHaveAttribute('data-playing', 'true');
    expect(screen.getByRole('button', { name: '暂停播放（空格）' })).toHaveTextContent('暂停');
    expect(frameQueue.size).toBe(1);

    advanceFrames(0, 2);
    expect(rootEl()).toHaveAttribute('data-t', '0.10');
    expect(rootEl()).toHaveAttribute('data-pause-hint', 'false');
    expect(screen.getByText('0.1 / 10.0 s')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '暂停播放（空格）' }));
    expect(rootEl()).toHaveAttribute('data-playing', 'false');
    expect(screen.getByRole('button', { name: '开始播放（空格）' })).toHaveTextContent('播放');
    expect(frameQueue.size).toBe(0);
    const frozenT = rootEl().getAttribute('data-t');
    advanceFrames(1000, 2);
    expect(rootEl().getAttribute('data-t')).toBe(frozenT);

    // repeat Space：preventDefault 且不切换
    expect(fireEvent.keyDown(document.body, { key: ' ', repeat: true })).toBe(false);
    expect(rootEl()).toHaveAttribute('data-playing', 'false');
    expect(frameQueue.size).toBe(0);

    fireEvent.keyDown(document.body, { key: ' ' });
    expect(rootEl()).toHaveAttribute('data-playing', 'true');
    fireEvent.keyDown(document.body, { key: ' ' });
    expect(rootEl()).toHaveAttribute('data-playing', 'false');

    fireEvent.keyDown(document.body, { key: 'ArrowRight' });
    fireEvent.keyDown(document.body, { key: 'ArrowRight' });
    expect(rootEl()).toHaveAttribute('data-scene-id', 'softmax-weights');
    fireEvent.keyDown(document.body, { key: 'r' });
    expect(rootEl()).toHaveAttribute('data-scene-id', 'tokens-qkv');
    expect(rootEl()).toHaveAttribute('data-playing', 'true');
    expect(rootEl()).toHaveAttribute('data-t', '0.00');
    expect(frameQueue.size).toBe(1);
    fireEvent.click(screen.getByRole('button', { name: '暂停播放（空格）' }));

    const speedChecks: Array<[string, string]> = [
      ['播放速度 1 倍，点击切换为 1.5 倍', '1.5'],
      ['播放速度 1.5 倍，点击切换为 2 倍', '2'],
      ['播放速度 2 倍，点击切换为 0.5 倍', '0.5'],
      ['播放速度 0.5 倍，点击切换为 1 倍', '1'],
    ];
    for (const [label, expected] of speedChecks) {
      const button = screen.getByRole('button', { name: label });
      fireEvent.click(button);
      expect(rootEl()).toHaveAttribute('data-speed', expected);
      expect(button).toHaveTextContent(`速度 ×${expected}`);
    }
    expect(frameQueue.size).toBe(0);
  });

  it('rAF 推进跨幕触发 onSceneChange；到末幕终点停止、onEnd 只触发一次、按钮变重播', () => {
    const onSceneChange = vi.fn();
    const onEnd = vi.fn();
    render(
      <ConceptEpisodePlayer
        episode={episode}
        autoplay
        speed={2}
        onSceneChange={onSceneChange}
        onEnd={onEnd}
      />,
    );
    expect(frameQueue.size).toBe(1);
    expect(rootEl()).toHaveAttribute('data-speed', '2');

    // 6 景 53s：首帧建立基准 + 265 帧 × 0.2s = 53s。
    advanceFrames(0, 266);
    expect(rootEl()).toHaveAttribute('data-scene-id', 'attention-formula');
    expect(rootEl()).toHaveAttribute('data-scene-index', '6');
    expect(rootEl()).toHaveAttribute('data-t', '7.00');
    expect(rootEl()).toHaveAttribute('data-playing', 'false');
    expect(onSceneChange.mock.calls.map((call) => call[0])).toEqual([
      'qk-scores',
      'softmax-weights',
      'weighted-sum',
      'uniform-vs-attention',
      'attention-formula',
    ]);
    expect(onEnd).toHaveBeenCalledTimes(1);
    expect(frameQueue.size).toBe(0);
    const playBtn = screen.getByRole('button', { name: '重播（空格）' });
    expect(playBtn).toHaveTextContent('重播');
    expect(playBtn).toHaveAttribute('data-mode', 'ended');

    runFrame(99999);
    expect(onEnd).toHaveBeenCalledTimes(1);
    expect(frameQueue.size).toBe(0);

    fireEvent.click(playBtn);
    expect(rootEl()).toHaveAttribute('data-scene-id', 'tokens-qkv');
    expect(rootEl()).toHaveAttribute('data-playing', 'true');
    expect(rootEl()).toHaveAttribute('data-t', '0.00');
    expect(frameQueue.size).toBe(1);
  });

  it('修饰键与输入法组合事件被忽略', () => {
    render(<ConceptEpisodePlayer episode={episode} />);
    fireEvent.keyDown(document.body, { key: ' ', ctrlKey: true });
    fireEvent.keyDown(document.body, { key: 'ArrowRight', metaKey: true });
    fireEvent.keyDown(document.body, { key: 'r', altKey: true });
    fireEvent.keyDown(document.body, { key: ' ', isComposing: true });
    expect(rootEl()).toHaveAttribute('data-scene-id', 'tokens-qkv');
    expect(rootEl()).toHaveAttribute('data-playing', 'false');
    expect(frameQueue.size).toBe(0);
  });

  it('焦点在外部输入/按钮时不拦截；组件内与 body 生效；原生播放按钮 Space 不被拦截', () => {
    render(
      <div>
        <input data-testid="external-input" />
        <button type="button" data-testid="external-button">
          external
        </button>
        <ConceptEpisodePlayer episode={episode} />
      </div>,
    );
    const input = screen.getByTestId('external-input');
    fireEvent.keyDown(input, { key: 'ArrowRight' });
    fireEvent.keyDown(input, { key: ' ' });
    fireEvent.keyDown(input, { key: 'r' });
    expect(rootEl()).toHaveAttribute('data-scene-id', 'tokens-qkv');
    expect(rootEl()).toHaveAttribute('data-playing', 'false');
    expect(frameQueue.size).toBe(0);

    const externalButton = screen.getByTestId('external-button');
    expect(fireEvent.keyDown(externalButton, { key: 'ArrowRight' })).toBe(true);
    expect(fireEvent.keyDown(externalButton, { key: ' ' })).toBe(true);
    expect(fireEvent.keyDown(externalButton, { key: 'r' })).toBe(true);
    expect(rootEl()).toHaveAttribute('data-scene-id', 'tokens-qkv');
    expect(rootEl()).toHaveAttribute('data-playing', 'false');
    expect(frameQueue.size).toBe(0);

    const playButton = screen.getByRole('button', { name: '开始播放（空格）' });
    expect(fireEvent.keyDown(playButton, { key: ' ' })).toBe(true);
    expect(rootEl()).toHaveAttribute('data-playing', 'false');
    expect(frameQueue.size).toBe(0);
    fireEvent.click(playButton);
    expect(rootEl()).toHaveAttribute('data-playing', 'true');
    expect(frameQueue.size).toBe(1);

    fireEvent.keyDown(screen.getByTestId('concept-anim-scene-title'), { key: 'ArrowRight' });
    expect(rootEl()).toHaveAttribute('data-scene-id', 'qk-scores');
    expect(rootEl()).toHaveAttribute('data-playing', 'true');

    fireEvent.keyDown(document.body, { key: ' ' });
    expect(rootEl()).toHaveAttribute('data-playing', 'false');
  });

  it('reduced 下原生播放按钮 Space 不触发，点击才 optIn', () => {
    render(<ConceptEpisodePlayer episode={episode} reduced />);
    const playButton = screen.getByRole('button', { name: '播放动效（覆盖减弱动态偏好）' });
    expect(fireEvent.keyDown(playButton, { key: ' ' })).toBe(true);
    expect(rootEl()).toHaveAttribute('data-reduced', 'true');
    expect(rootEl()).toHaveAttribute('data-playing', 'false');
    expect(frameQueue.size).toBe(0);
    fireEvent.click(playButton);
    expect(rootEl()).toHaveAttribute('data-reduced', 'false');
    expect(rootEl()).toHaveAttribute('data-playing', 'true');
    expect(frameQueue.size).toBe(1);
  });
});

describe('ConceptEpisodePlayer：reduced 显式 opt-in', () => {
  it('reduced 初始：终态静帧、无 rAF、播放动效按钮；body Space no-op；点击按钮才 opt-in 并播放', () => {
    const onReducedChange = vi.fn();
    render(
      <ConceptEpisodePlayer
        episode={episode}
        autoplay
        reduced
        headingLevel={3}
        onReducedChange={onReducedChange}
      />,
    );
    const root = rootEl();
    expect(root).toHaveAttribute('data-reduced', 'true');
    expect(root).toHaveAttribute('data-playing', 'false');
    expect(root).toHaveAttribute('data-t', '10.00');
    expect(root).toHaveAttribute('data-pause-hint', 'false');
    expect(frameQueue.size).toBe(0);
    const playButton = screen.getByRole('button', { name: '播放动效（覆盖减弱动态偏好）' });
    expect(playButton).toHaveTextContent('播放动效');
    expect(playButton).toHaveAttribute('data-mode', 'reduced');
    expect(screen.getByText('减弱动态：手动分幕 · 可点播放动效')).toBeVisible();
    const texts = canvasTexts();
    expect(texts.join('\n')).not.toContain('已暂停');
    expect(texts).toContain('LLM 基础概念 · 01 / 07');
    const scene0 = timeline.scenes[0]!;
    expect(texts).not.toContain(scene0.summary);

    fireEvent.keyDown(document.body, { key: ' ' });
    expect(root).toHaveAttribute('data-playing', 'false');
    expect(root).toHaveAttribute('data-reduced', 'true');
    expect(frameQueue.size).toBe(0);
    const storedBefore = window.localStorage.length;

    fireEvent.click(playButton);
    expect(root).toHaveAttribute('data-reduced', 'false');
    expect(root).toHaveAttribute('data-playing', 'true');
    expect(root).toHaveAttribute('data-scene-id', 'qk-scores');
    expect(root).toHaveAttribute('data-t', '0.00');
    expect(frameQueue.size).toBe(1);
    expect(onReducedChange).toHaveBeenLastCalledWith(false);
    expect(screen.queryByText('减弱动态：手动分幕 · 可点播放动效')).not.toBeVisible();
    expect(window.localStorage.length).toBe(storedBefore);
    advanceFrames(0, 2);
    expect(root.getAttribute('data-t')).toBe('0.10');
  });

  it('reduced 属性变化：切到 reduced 暂停并停钟，切回不自动播放；不写偏好/存储', () => {
    const { rerender } = render(<ConceptEpisodePlayer episode={episode} autoplay />);
    advanceFrames(0, 3);
    expect(rootEl().getAttribute('data-t')).toBe('0.20');
    expect(frameQueue.size).toBe(1);
    const before = window.localStorage.length;
    rerender(<ConceptEpisodePlayer episode={episode} autoplay reduced />);
    expect(rootEl()).toHaveAttribute('data-reduced', 'true');
    expect(rootEl()).toHaveAttribute('data-playing', 'false');
    expect(frameQueue.size).toBe(0);
    expect(screen.getByRole('button', { name: '播放动效（覆盖减弱动态偏好）' })).toBeEnabled();
    expect(screen.getByText('减弱动态：手动分幕 · 可点播放动效')).toBeVisible();
    rerender(<ConceptEpisodePlayer episode={episode} autoplay reduced={false} />);
    expect(rootEl()).toHaveAttribute('data-reduced', 'false');
    expect(rootEl()).toHaveAttribute('data-playing', 'false');
    expect(screen.getByRole('button', { name: '开始播放（空格）' })).toBeInTheDocument();
    expect(frameQueue.size).toBe(0);
    expect(window.localStorage.length).toBe(before);
  });

  it('未传 reduced 时跟随系统 prefers-reduced-motion 并响应 change', () => {
    const listeners: Array<(event: { matches: boolean }) => void> = [];
    let systemReduced = true;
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
      render(<ConceptEpisodePlayer episode={episode} autoplay />);
      expect(rootEl()).toHaveAttribute('data-reduced', 'true');
      expect(rootEl()).toHaveAttribute('data-playing', 'false');
      expect(rootEl()).toHaveAttribute('data-t', '10.00');
      expect(frameQueue.size).toBe(0);
      expect(listeners.length).toBeGreaterThan(0);

      act(() => {
        systemReduced = false;
        listeners.forEach((listener) => listener({ matches: false }));
      });
      expect(rootEl()).toHaveAttribute('data-reduced', 'false');
      expect(rootEl()).toHaveAttribute('data-playing', 'false');
      expect(frameQueue.size).toBe(0);

      act(() => {
        systemReduced = true;
        listeners.forEach((listener) => listener({ matches: true }));
      });
      expect(rootEl()).toHaveAttribute('data-reduced', 'true');
      expect(rootEl()).toHaveAttribute('data-playing', 'false');
      expect(frameQueue.size).toBe(0);
    } finally {
      window.matchMedia = original;
    }
  });
});

describe('ConceptEpisodePlayer：生命周期、切换与 aria-live', () => {
  it('卸载后取消 rAF、移除键盘监听且不再回调', () => {
    const onSceneChange = vi.fn();
    const onEnd = vi.fn();
    const view = render(
      <ConceptEpisodePlayer episode={episode} autoplay onSceneChange={onSceneChange} onEnd={onEnd} />,
    );
    expect(frameQueue.size).toBe(1);
    const stale = Array.from(frameQueue.values())[0] as Frame;
    view.unmount();
    expect(frameQueue.size).toBe(0);
    act(() => {
      stale(5000);
    });
    expect(onSceneChange).not.toHaveBeenCalled();
    expect(onEnd).not.toHaveBeenCalled();
    expect(frameQueue.size).toBe(0);
    fireEvent.keyDown(document.body, { key: 'ArrowRight' });
    fireEvent.keyDown(document.body, { key: ' ' });
    expect(frameQueue.size).toBe(0);
    expect(onSceneChange).not.toHaveBeenCalled();
    expect(onEnd).not.toHaveBeenCalled();
  });

  it('episode 变化重建控制器并从 t=0 开始；旧 rAF 取消且旧帧失效；speed prop 同步', () => {
    const first = SERIES_EPISODES[0];
    const second = SERIES_EPISODES[1];
    const secondTimeline = buildConceptTimeline(second);
    const { rerender } = render(<ConceptEpisodePlayer episode={first} autoplay />);
    advanceFrames(0, 3);
    expect(rootEl().getAttribute('data-t')).toBe('0.20');
    expect(rootEl()).toHaveAttribute('data-episode-id', 'attention');
    const oldCallback = Array.from(frameQueue.values())[0] as Frame;
    const cancelSpy = vi.fn((id: number): void => {
      frameQueue.delete(id);
    });
    vi.stubGlobal('cancelAnimationFrame', cancelSpy);

    rerender(<ConceptEpisodePlayer episode={second} autoplay />);
    expect(cancelSpy).toHaveBeenCalled();
    expect(rootEl()).toHaveAttribute('data-episode-id', 'self-attention');
    expect(rootEl()).toHaveAttribute('data-scene-id', 'full-connect');
    expect(rootEl()).toHaveAttribute('data-t', '0.00');
    expect(rootEl()).toHaveAttribute('data-playing', 'true');
    expect(frameQueue.size).toBe(1);
    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent(
      `01 · ${secondTimeline.scenes[0]!.title}`,
    );
    expect(screen.getByTestId('concept-anim-scene-counter')).toHaveTextContent('01 / 06');
    expect(screen.getByTestId('concept-anim-summary')).toHaveTextContent(
      secondTimeline.scenes[0]!.summary,
    );

    act(() => {
      oldCallback(5000);
    });
    expect(rootEl().getAttribute('data-t')).toBe('0.00');
    expect(frameQueue.size).toBe(1);
    advanceFrames(0, 2);
    expect(rootEl().getAttribute('data-t')).toBe('0.10');

    rerender(<ConceptEpisodePlayer episode={second} autoplay speed={2} />);
    expect(rootEl()).toHaveAttribute('data-speed', '2');
    expect(frameQueue.size).toBe(1);
    rerender(<ConceptEpisodePlayer episode={second} autoplay speed={0.5} />);
    expect(rootEl()).toHaveAttribute('data-speed', '0.5');
    expect(frameQueue.size).toBe(1);
  });

  it('父组件重渲染且动画状态已推进时不改写字幕（保护 aria-live）', async () => {
    const { rerender } = render(<ConceptEpisodePlayer episode={episode} autoplay />);
    // 首帧 + 51 × 0.1s = 5.1s。字幕期望值按真实剧集数据推导（不依赖任何固定分界）：
    // 用 conceptCaptionAt 取覆盖当前时刻的字幕条目，真实 E01 首景分界为 1.8/4.2/6.8s，5.1s 时位于第 3 条。
    advanceFrames(0, 52);
    const root = rootEl();
    expect(root).toHaveAttribute('data-t', '5.10');
    const advancedT = Number(root.getAttribute('data-t'));
    const scene0 = timeline.scenes[0]!;
    const expectedCaption = conceptCaptionAt(scene0, advancedT);
    expect(expectedCaption.length).toBeGreaterThan(0);
    expect(scene0.captions.find((item) => advancedT >= item.from && advancedT < item.to)?.text).toBe(
      expectedCaption,
    );
    const caption = screen.getByTestId('concept-anim-caption');
    expect(caption.textContent).toBe(expectedCaption);
    const mutations: MutationRecord[] = [];
    const observer = new MutationObserver((records) => {
      mutations.push(...records);
    });
    observer.observe(caption, { childList: true, characterData: true, subtree: true });
    await act(async () => {
      rerender(<ConceptEpisodePlayer episode={episode} autoplay />);
      await Promise.resolve();
    });
    expect(caption.textContent).toBe(expectedCaption);
    expect(mutations).toHaveLength(0);
    observer.disconnect();
  });
});
