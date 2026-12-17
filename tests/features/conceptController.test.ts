import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  conceptCaptionAt,
  createConceptController,
  type ConceptController,
  type ConceptControllerOptions,
  type ConceptInitialState,
} from '../../src/features/animation-series/conceptController';
import { SERIES_EPISODES } from '../../src/features/animation-series/episodes';
import {
  buildConceptTimeline,
  conceptCaptionAt as timelineCaptionAt,
} from '../../src/features/animation-series/timeline';
import type { ConceptSceneData, ConceptTimeline } from '../../src/features/animation-series/types';

// E01 骨架（6 景 53s）与 E04 骨架（5 景 47s）本测试只依赖锁定的场景 id/时长/字幕结构，不依赖画面内容。
const timeline: ConceptTimeline = buildConceptTimeline(SERIES_EPISODES[0]);
const timeline5: ConceptTimeline = buildConceptTimeline(SERIES_EPISODES[3]);

const defaultInitial: ConceptInitialState = {
  sceneIndex: 0,
  t: 0,
  playing: false,
  speed: 1,
  reduced: false,
};

type Frame = (ts: number) => void;
let queue: Map<number, Frame>;
let nextFrameId: number;
let cancelledIds: number[];
let handles: ConceptController[];

beforeEach(() => {
  queue = new Map();
  nextFrameId = 1;
  cancelledIds = [];
  handles = [];
  vi.stubGlobal('requestAnimationFrame', (cb: Frame): number => {
    const id = nextFrameId;
    nextFrameId += 1;
    queue.set(id, cb);
    return id;
  });
  vi.stubGlobal('cancelAnimationFrame', (id: number): void => {
    cancelledIds.push(id);
    queue.delete(id);
  });
});

afterEach(() => {
  handles.forEach((controller) => controller.destroy());
  vi.unstubAllGlobals();
});

function makeController(
  overrides: Partial<ConceptControllerOptions> = {},
  initial: Partial<ConceptInitialState> = {},
  useTimeline: ConceptTimeline = timeline,
): ConceptController {
  const controller = createConceptController({
    timeline: useTimeline,
    initial: { ...defaultInitial, ...initial },
    onRender: overrides.onRender ?? vi.fn(),
    ...overrides,
  });
  handles.push(controller);
  return controller;
}

/** 执行队列中当前所有帧回调（按插入顺序），返回执行后新排队的数量。 */
function runFrames(ts: number): number {
  const callbacks = Array.from(queue.values());
  queue.clear();
  callbacks.forEach((cb) => cb(ts));
  return queue.size;
}

describe('时间线夹具：6 景 53s 与 5 景 47s', () => {
  it('锁定场景 id/时长/数量/总长', () => {
    expect(timeline.scenes.map((scene) => scene.id)).toEqual([
      'tokens-qkv',
      'qk-scores',
      'softmax-weights',
      'weighted-sum',
      'uniform-vs-attention',
      'attention-formula',
    ]);
    expect(timeline.scenes.map((scene) => scene.duration)).toEqual([10, 9, 10, 9, 8, 7]);
    expect(timeline.scenes.map((scene) => scene.number)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(timeline.totalDuration).toBe(53);
    expect(timeline5.scenes.map((scene) => scene.id)).toEqual([
      'text-to-tokens',
      'embedding-lookup',
      'vector-space',
      'sequence-matrix',
      'wrap-up',
    ]);
    expect(timeline5.scenes.map((scene) => scene.duration)).toEqual([10, 10, 10, 9, 8]);
    expect(timeline5.totalDuration).toBe(47);
  });
});

describe('createConceptController：播放时钟', () => {
  it('初始 playing=true 立即调度唯一 rAF；首帧只建立基准；每帧最多推进 0.1×speed', () => {
    const onRender = vi.fn();
    const controller = makeController({ onRender }, { playing: true });
    expect(queue.size).toBe(1);

    runFrames(1000);
    expect(controller.getState().t).toBe(0);
    runFrames(1100);
    expect(controller.getState().t).toBeCloseTo(0.1, 9);
    runFrames(1200);
    expect(controller.getState().t).toBeCloseTo(0.2, 9);
    runFrames(20000); // 大幅跳跃只前进 0.1s
    expect(controller.getState().t).toBeCloseTo(0.3, 9);
    expect(controller.getState().playing).toBe(true);
    expect(queue.size).toBe(1);
    expect(onRender).toHaveBeenCalled();

    controller.setSpeed(2);
    runFrames(20100);
    expect(controller.getState().t).toBeCloseTo(0.5, 9);
    controller.setSpeed(0.5);
    runFrames(20200);
    expect(controller.getState().t).toBeCloseTo(0.55, 9);
  });

  it('pause 立即停在当前 t；play 恢复且不产生双循环；setSpeed 非法抛 RangeError', () => {
    const controller = makeController({}, { playing: true });
    runFrames(0);
    runFrames(100);
    const t1 = controller.getState().t;
    expect(t1).toBeCloseTo(0.1, 9);
    controller.pause();
    expect(controller.getState().playing).toBe(false);
    expect(queue.size).toBe(0);
    runFrames(200);
    expect(controller.getState().t).toBe(t1);

    controller.play();
    expect(controller.getState().playing).toBe(true);
    expect(queue.size).toBe(1);
    controller.play();
    expect(queue.size).toBe(1);
    runFrames(300);
    runFrames(400);
    expect(controller.getState().t).toBeGreaterThan(t1);
    expect(queue.size).toBe(1);

    controller.setSpeed(2);
    const before = controller.getState().t;
    runFrames(500);
    expect(controller.getState().t).toBeCloseTo(before + 0.2, 9);
    for (const bad of [0, 3, -1, Number.NaN, '1', null, undefined]) {
      expect(() => controller.setSpeed(bad as never)).toThrow(RangeError);
    }
    expect(controller.getState().speed).toBe(2);
  });

  it('destroy 停钟、暂停且不再回调；被取消的旧帧回调不再推进或渲染', () => {
    const onRender = vi.fn();
    const controller = makeController({ onRender }, { playing: true });
    runFrames(0);
    const stale = Array.from(queue.values())[0] as Frame;
    const rendersBefore = onRender.mock.calls.length;
    controller.destroy();
    expect(controller.getState().playing).toBe(false);
    expect(queue.size).toBe(0);
    expect(cancelledIds.length).toBeGreaterThanOrEqual(1);
    stale(9999);
    runFrames(10000);
    expect(controller.getState().t).toBe(0);
    expect(onRender.mock.calls.length).toBe(rendersBefore);
    expect(queue.size).toBe(0);
  });

  it('5 景时间线：任意场景数均按幕推进（跨 4 次进入末幕 wrap-up）', () => {
    const onSceneChange = vi.fn();
    const controller = makeController({ onSceneChange }, {}, timeline5);
    expect(controller.getState().sceneCount).toBe(5);
    expect(controller.getState().totalDuration).toBe(47);
    for (let i = 0; i < 4; i += 1) controller.next();
    expect(controller.getState()).toMatchObject({ sceneId: 'wrap-up', sceneIndex: 4, sceneNumber: 5 });
    expect(controller.getState().duration).toBe(8);
    expect(onSceneChange.mock.calls.map((call) => call[0])).toEqual([
      'embedding-lookup',
      'vector-space',
      'sequence-matrix',
      'wrap-up',
    ]);
    controller.next();
    expect(controller.getState().sceneId).toBe('wrap-up');
    controller.goTo('wrap-up', 7.95);
    controller.play();
    runFrames(0);
    runFrames(100);
    expect(controller.getState()).toMatchObject({ sceneId: 'wrap-up', t: 8, playing: false });
  });
});

describe('createConceptController：跨幕、终点与导航', () => {
  it('跨幕重置 t=0 并触发 onSceneChange；到达末幕终点停止时钟、onEnd 只触发一次', () => {
    const onSceneChange = vi.fn();
    const onEnd = vi.fn();
    const controller = makeController({ onSceneChange, onEnd });
    controller.goTo('tokens-qkv', 9.95);
    controller.play();
    expect(queue.size).toBe(1);
    runFrames(0);
    runFrames(100);
    expect(controller.getState().sceneId).toBe('qk-scores');
    expect(controller.getState().playing).toBe(true);
    expect(controller.getState().t).toBeCloseTo(0.05, 9);
    expect(onSceneChange).toHaveBeenLastCalledWith('qk-scores');

    controller.pause();
    controller.goTo('softmax-weights', 9.95);
    controller.play();
    runFrames(0);
    runFrames(100);
    expect(controller.getState().sceneId).toBe('weighted-sum');
    expect(controller.getState().t).toBeCloseTo(0.05, 9);
    expect(onSceneChange).toHaveBeenLastCalledWith('weighted-sum');

    controller.pause();
    controller.goTo('attention-formula', 6.95);
    controller.play();
    runFrames(0);
    runFrames(100);
    expect(controller.getState()).toMatchObject({
      sceneId: 'attention-formula',
      t: 7,
      playing: false,
    });
    expect(onEnd).toHaveBeenCalledTimes(1);
    expect(queue.size).toBe(0);
    runFrames(200);
    expect(onEnd).toHaveBeenCalledTimes(1);
  });

  it('play() 在末幕终点从头重播；在非末幕终点进入下一幕 t=0 播放', () => {
    const onSceneChange = vi.fn();
    const controller = makeController({ onSceneChange });
    controller.goTo('attention-formula', 7);
    controller.play();
    expect(controller.getState()).toMatchObject({ sceneId: 'tokens-qkv', t: 0, playing: true });
    expect(onSceneChange).toHaveBeenLastCalledWith('tokens-qkv');
    expect(queue.size).toBe(1);

    controller.pause();
    controller.goTo('tokens-qkv', 10);
    controller.play();
    expect(controller.getState()).toMatchObject({ sceneId: 'qk-scores', t: 0, playing: true });
    expect(onSceneChange).toHaveBeenLastCalledWith('qk-scores');
    expect(queue.size).toBe(1);
  });

  it('next/prev/selectScene：暂停时落 t=0，播放时保持播放；reduced 下切幕落目标幕终态', () => {
    const onSceneChange = vi.fn();
    const controller = makeController({ onSceneChange });
    controller.next();
    expect(controller.getState()).toMatchObject({
      sceneId: 'qk-scores',
      sceneIndex: 1,
      sceneNumber: 2,
      t: 0,
      playing: false,
      duration: 9,
    });
    expect(onSceneChange).toHaveBeenLastCalledWith('qk-scores');
    controller.prev();
    expect(controller.getState().sceneId).toBe('tokens-qkv');
    controller.prev();
    expect(controller.getState().sceneId).toBe('tokens-qkv');
    for (let i = 0; i < 8; i += 1) controller.next();
    expect(controller.getState().sceneId).toBe('attention-formula');
    controller.next();
    expect(controller.getState().sceneId).toBe('attention-formula');

    controller.selectScene('softmax-weights');
    expect(controller.getState()).toMatchObject({
      sceneId: 'softmax-weights',
      sceneIndex: 2,
      sceneNumber: 3,
      t: 0,
      playing: false,
      duration: 10,
    });
    expect(onSceneChange).toHaveBeenLastCalledWith('softmax-weights');

    controller.play();
    controller.next();
    expect(controller.getState()).toMatchObject({ sceneId: 'weighted-sum', t: 0, playing: true });
    expect(queue.size).toBe(1);
    controller.pause();
    controller.next();
    expect(controller.getState().sceneId).toBe('uniform-vs-attention');
    expect(() => controller.selectScene(7)).toThrow(RangeError);
    expect(() => controller.selectScene(0)).toThrow(RangeError);
    expect(() => controller.selectScene('nope')).toThrow(RangeError);
    controller.selectScene(6);
    expect(controller.getState().sceneId).toBe('attention-formula');

    const reduced = makeController({}, { reduced: true, playing: false });
    expect(reduced.getState()).toMatchObject({
      sceneId: 'tokens-qkv',
      t: 10,
      playing: false,
      reduced: true,
    });
    reduced.next();
    expect(reduced.getState()).toMatchObject({
      sceneId: 'qk-scores',
      t: 9,
      playing: false,
      reduced: true,
    });
    reduced.prev();
    expect(reduced.getState()).toMatchObject({ sceneId: 'tokens-qkv', t: 10, playing: false });
    reduced.selectScene('softmax-weights');
    expect(reduced.getState()).toMatchObject({ sceneId: 'softmax-weights', t: 10, playing: false });
    reduced.selectScene(6);
    expect(reduced.getState()).toMatchObject({ sceneId: 'attention-formula', t: 7, playing: false });
    reduced.replay();
    expect(reduced.getState()).toMatchObject({ sceneId: 'tokens-qkv', t: 10, playing: false });
    expect(queue.size).toBe(0);
  });

  it('普通 replay 回到第 1 幕播放；goTo 校验参数、钳制 t 并暂停', () => {
    const onSceneChange = vi.fn();
    const controller = makeController({ onSceneChange }, { playing: true });
    runFrames(0);
    controller.goTo('softmax-weights', 3.5);
    expect(controller.getState()).toEqual({
      sceneId: 'softmax-weights',
      sceneIndex: 2,
      sceneNumber: 3,
      sceneTitle: timeline.scenes[2]?.title,
      t: 3.5,
      duration: 10,
      playing: false,
      speed: 1,
      reduced: false,
      sceneCount: 6,
      totalDuration: 53,
    });
    expect(queue.size).toBe(0);

    controller.goTo('tokens-qkv', -3);
    expect(controller.getState().t).toBe(0);
    controller.goTo(2, 999);
    expect(controller.getState()).toMatchObject({ sceneId: 'qk-scores', t: 9 });
    controller.goTo('attention-formula');
    expect(controller.getState().t).toBe(0);

    for (const bad of ['nope', 0, 7, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() => controller.goTo(bad as never)).toThrow(RangeError);
    }
    for (const badT of [Number.NaN, Number.POSITIVE_INFINITY, '5' as never]) {
      expect(() => controller.goTo('attention-formula', badT)).toThrow(RangeError);
    }
    expect(controller.getState().sceneId).toBe('attention-formula');

    controller.play();
    controller.goTo('attention-formula', 3);
    controller.play();
    controller.pause();
    controller.replay();
    expect(controller.getState()).toMatchObject({ sceneId: 'tokens-qkv', t: 0, playing: true });
    expect(onSceneChange).toHaveBeenLastCalledWith('tokens-qkv');
    expect(queue.size).toBe(1);
  });

  it('getState 返回冻结快照；getCaption 按时间取字幕并在终态取最后一条', () => {
    const controller = makeController();
    const snap = controller.getState();
    expect(Object.isFrozen(snap)).toBe(true);
    expect(() => {
      (snap as { t: number }).t = 99;
    }).toThrow(TypeError);

    const scene = timeline.scenes[2];
    expect(scene).toBeDefined();
    if (!scene) return;
    const first = scene.captions[0];
    const second = scene.captions[1];
    const last = scene.captions[scene.captions.length - 1];
    expect(first && second && last).toBeTruthy();
    controller.goTo(scene.id, first?.from ?? 0);
    expect(controller.getCaption()).toBe(first?.text);
    controller.goTo(scene.id, second?.from ?? 0);
    expect(controller.getCaption()).toBe(second?.text);
    controller.goTo(scene.id, scene.duration);
    expect(controller.getCaption()).toBe(last?.text);
  });

  it('非法初始被钳制到合法范围', () => {
    const controller = makeController({}, { sceneIndex: 99, t: 999, playing: false });
    expect(controller.getState()).toMatchObject({
      sceneId: 'attention-formula',
      sceneIndex: 5,
      t: 7,
    });
    const negative = makeController({}, { sceneIndex: -5, t: -10, playing: false });
    expect(negative.getState()).toMatchObject({ sceneId: 'tokens-qkv', sceneIndex: 0, t: 0 });
  });
});

describe('createConceptController：reduced 与显式 opt-in', () => {
  it('reduced 初始：t 为首幕终态、playing=false、无 rAF；play/toggle no-op', () => {
    const controller = makeController({}, { reduced: true, playing: true });
    expect(controller.getState()).toMatchObject({
      sceneId: 'tokens-qkv',
      t: 10,
      playing: false,
      reduced: true,
    });
    expect(queue.size).toBe(0);
    controller.play();
    expect(controller.getState()).toMatchObject({ playing: false, reduced: true, t: 10 });
    controller.toggle();
    expect(controller.getState()).toMatchObject({ playing: false, reduced: true, t: 10 });
    expect(queue.size).toBe(0);

    const initial: ConceptInitialState = {
      sceneIndex: 0,
      t: 10,
      playing: false,
      speed: 1,
      reduced: true,
    };
    const explicit = makeController({}, initial);
    expect(explicit.getState()).toMatchObject({ t: 10, playing: false, reduced: true });
  });

  it('optIn 退出 reduced 并开始播放；从幕末前进/末幕回第 1 幕；不重复启动', () => {
    const onReducedChange = vi.fn();
    const onSceneChange = vi.fn();
    const controller = makeController({ onReducedChange, onSceneChange }, { reduced: true, playing: true });
    controller.optIn();
    expect(controller.getState()).toMatchObject({
      sceneId: 'qk-scores',
      t: 0,
      playing: true,
      reduced: false,
    });
    expect(onReducedChange).toHaveBeenLastCalledWith(false);
    expect(onSceneChange).toHaveBeenLastCalledWith('qk-scores');
    expect(queue.size).toBe(1);
    controller.optIn();
    expect(queue.size).toBe(1);

    controller.setReduced(true);
    controller.goTo('attention-formula', 7);
    controller.optIn();
    expect(controller.getState()).toMatchObject({
      sceneId: 'tokens-qkv',
      t: 0,
      playing: true,
      reduced: false,
    });
    expect(onSceneChange).toHaveBeenLastCalledWith('tokens-qkv');
  });

  it('optIn 从当前幕中间继续播放并保持场景；setReduced(true) 停钟并暂停；setReduced(false) 不自动播放', () => {
    const onReducedChange = vi.fn();
    const onSceneChange = vi.fn();
    const controller = makeController(
      { onReducedChange, onSceneChange },
      { reduced: true, playing: false, sceneIndex: 2, t: 3 },
    );
    controller.optIn();
    expect(controller.getState()).toMatchObject({
      sceneId: 'softmax-weights',
      t: 3,
      playing: true,
      reduced: false,
    });
    expect(onSceneChange).not.toHaveBeenCalled();
    expect(onReducedChange).toHaveBeenLastCalledWith(false);
    expect(queue.size).toBe(1);

    controller.setReduced(true);
    expect(controller.getState()).toMatchObject({ reduced: true, playing: false });
    expect(queue.size).toBe(0);
    expect(onReducedChange).toHaveBeenLastCalledWith(true);
    controller.play();
    expect(controller.getState().playing).toBe(false);
    controller.setReduced(false);
    expect(controller.getState()).toMatchObject({ reduced: false, playing: false });
    expect(queue.size).toBe(0);
    expect(onReducedChange).toHaveBeenLastCalledWith(false);
  });
});

describe('conceptCaptionAt（timeline 导出并可由 conceptController 复用）', () => {
  const base = timeline.scenes[1] as ConceptSceneData;

  it('区间左闭右开；t >= duration 取最后一条', () => {
    const scene: ConceptSceneData = {
      ...base,
      duration: 5,
      captions: [
        { from: 0, to: 2, text: 'A' },
        { from: 2, to: 5, text: 'B' },
      ],
    };
    expect(timelineCaptionAt).toBe(conceptCaptionAt);
    expect(conceptCaptionAt(scene, 0)).toBe('A');
    expect(conceptCaptionAt(scene, 1.99)).toBe('A');
    expect(conceptCaptionAt(scene, 2)).toBe('B');
    expect(conceptCaptionAt(scene, 4.99)).toBe('B');
    expect(conceptCaptionAt(scene, 5)).toBe('B');
    expect(conceptCaptionAt(scene, 999)).toBe('B');
  });

  it('区间空缺时回退最后一条；无字幕返回空串', () => {
    const gapScene: ConceptSceneData = {
      ...base,
      duration: 5,
      captions: [
        { from: 0, to: 1, text: 'A' },
        { from: 2, to: 3, text: 'B' },
      ],
    };
    expect(conceptCaptionAt(gapScene, 0.5)).toBe('A');
    expect(conceptCaptionAt(gapScene, 1.5)).toBe('B');
    expect(conceptCaptionAt(gapScene, 4.5)).toBe('B');
    const emptyScene: ConceptSceneData = { ...base, captions: [] };
    expect(conceptCaptionAt(emptyScene, 0)).toBe('');
    expect(conceptCaptionAt(emptyScene, 99)).toBe('');
  });
});
