import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  conceptCaptionAt,
  createConceptController,
  type ConceptController,
  type ConceptControllerOptions,
  type ConceptInitialState,
} from '../../src/features/animation-series/conceptController';
import { SERIES_EPISODES } from '../../src/features/animation-series/episodes';
import { buildConceptTimeline } from '../../src/features/animation-series/timeline';
import type { ConceptSceneData } from '../../src/features/animation-series/types';

const timeline = buildConceptTimeline(SERIES_EPISODES[0]);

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
): ConceptController {
  const controller = createConceptController({
    timeline,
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
});

describe('createConceptController：跨幕、终点与导航', () => {
  it('跨幕重置 t=0 并触发 onSceneChange；到达末幕终点停止时钟、onEnd 只触发一次', () => {
    const onSceneChange = vi.fn();
    const onEnd = vi.fn();
    const controller = makeController({ onSceneChange, onEnd });
    controller.goTo('hook', 5.95);
    controller.play();
    expect(queue.size).toBe(1);
    runFrames(0);
    runFrames(100);
    expect(controller.getState().sceneId).toBe('breakdown');
    expect(controller.getState().playing).toBe(true);
    expect(controller.getState().t).toBeCloseTo(0.05, 9);
    expect(onSceneChange).toHaveBeenLastCalledWith('breakdown');

    controller.pause();
    controller.goTo('contrast', 7.95);
    controller.play();
    runFrames(0);
    runFrames(100);
    expect(controller.getState().sceneId).toBe('takeaway');
    expect(controller.getState().t).toBeCloseTo(0.05, 9);
    expect(onSceneChange).toHaveBeenLastCalledWith('takeaway');

    controller.pause();
    controller.goTo('takeaway', 5.95);
    controller.play();
    runFrames(0);
    runFrames(100);
    expect(controller.getState()).toMatchObject({ sceneId: 'takeaway', t: 6, playing: false });
    expect(onEnd).toHaveBeenCalledTimes(1);
    expect(queue.size).toBe(0);
    runFrames(200);
    expect(onEnd).toHaveBeenCalledTimes(1);
  });

  it('play() 在末幕终点从头重播；在非末幕终点进入下一幕 t=0 播放', () => {
    const onSceneChange = vi.fn();
    const controller = makeController({ onSceneChange });
    controller.goTo('takeaway', 6);
    controller.play();
    expect(controller.getState()).toMatchObject({ sceneId: 'hook', t: 0, playing: true });
    expect(onSceneChange).toHaveBeenLastCalledWith('hook');
    expect(queue.size).toBe(1);

    controller.pause();
    controller.goTo('hook', 6);
    controller.play();
    expect(controller.getState()).toMatchObject({ sceneId: 'breakdown', t: 0, playing: true });
    expect(onSceneChange).toHaveBeenLastCalledWith('breakdown');
    expect(queue.size).toBe(1);
  });

  it('next/prev/selectScene：暂停时落 t=0，播放时保持播放；reduced 下切幕落目标幕终态', () => {
    const onSceneChange = vi.fn();
    const controller = makeController({ onSceneChange });
    controller.next();
    expect(controller.getState()).toMatchObject({
      sceneId: 'breakdown',
      sceneIndex: 1,
      sceneNumber: 2,
      t: 0,
      playing: false,
    });
    expect(onSceneChange).toHaveBeenLastCalledWith('breakdown');
    controller.prev();
    expect(controller.getState().sceneId).toBe('hook');
    controller.prev();
    expect(controller.getState().sceneId).toBe('hook');
    controller.next();
    controller.next();
    controller.next();
    expect(controller.getState().sceneId).toBe('takeaway');
    controller.next();
    expect(controller.getState().sceneId).toBe('takeaway');

    controller.selectScene('contrast');
    expect(controller.getState()).toMatchObject({
      sceneId: 'contrast',
      sceneIndex: 2,
      sceneNumber: 3,
      t: 0,
      playing: false,
      duration: 8,
    });
    expect(onSceneChange).toHaveBeenLastCalledWith('contrast');

    controller.play();
    controller.next();
    expect(controller.getState()).toMatchObject({ sceneId: 'takeaway', t: 0, playing: true });
    expect(queue.size).toBe(1);
    controller.pause();
    controller.next();
    expect(controller.getState().sceneId).toBe('takeaway');
    expect(() => controller.selectScene(5)).toThrow(RangeError);
    expect(() => controller.selectScene(0)).toThrow(RangeError);
    expect(() => controller.selectScene('nope' as never)).toThrow(RangeError);
    controller.selectScene(4);
    expect(controller.getState().sceneId).toBe('takeaway');

    const reduced = makeController({}, { reduced: true, playing: false });
    expect(reduced.getState()).toMatchObject({ sceneId: 'hook', t: 6, playing: false, reduced: true });
    reduced.next();
    expect(reduced.getState()).toMatchObject({ sceneId: 'breakdown', t: 10, playing: false, reduced: true });
    reduced.prev();
    expect(reduced.getState()).toMatchObject({ sceneId: 'hook', t: 6, playing: false });
    reduced.selectScene('contrast');
    expect(reduced.getState()).toMatchObject({ sceneId: 'contrast', t: 8, playing: false });
    reduced.selectScene(4);
    expect(reduced.getState()).toMatchObject({ sceneId: 'takeaway', t: 6, playing: false });
    reduced.replay();
    expect(reduced.getState()).toMatchObject({ sceneId: 'hook', t: 6, playing: false, reduced: true });
    expect(queue.size).toBe(0);
  });

  it('普通 replay 回到第 1 幕播放；goTo 校验参数、钳制 t 并暂停', () => {
    const onSceneChange = vi.fn();
    const controller = makeController({ onSceneChange }, { playing: true });
    runFrames(0);
    controller.goTo('contrast', 3.5);
    expect(controller.getState()).toEqual({
      sceneId: 'contrast',
      sceneIndex: 2,
      sceneNumber: 3,
      sceneTitle: timeline.scenes[2].title,
      t: 3.5,
      duration: 8,
      playing: false,
      speed: 1,
      reduced: false,
      sceneCount: 4,
      totalDuration: 30,
    });
    expect(queue.size).toBe(0);

    controller.goTo('hook', -3);
    expect(controller.getState().t).toBe(0);
    controller.goTo(2, 999);
    expect(controller.getState()).toMatchObject({ sceneId: 'breakdown', t: 10 });
    controller.goTo('takeaway');
    expect(controller.getState().t).toBe(0);

    for (const bad of ['nope', 0, 5, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() => controller.goTo(bad as never)).toThrow(RangeError);
    }
    for (const badT of [Number.NaN, Number.POSITIVE_INFINITY, '5' as never]) {
      expect(() => controller.goTo('takeaway', badT)).toThrow(RangeError);
    }
    expect(controller.getState().sceneId).toBe('takeaway');

    controller.play();
    controller.goTo('takeaway', 3);
    controller.play();
    controller.pause();
    controller.replay();
    expect(controller.getState()).toMatchObject({ sceneId: 'hook', t: 0, playing: true });
    expect(onSceneChange).toHaveBeenLastCalledWith('hook');
    expect(queue.size).toBe(1);
  });

  it('getState 返回冻结快照；getCaption 按时间取字幕并在终态取最后一条', () => {
    const controller = makeController();
    const snap = controller.getState();
    expect(Object.isFrozen(snap)).toBe(true);
    expect(() => {
      (snap as { t: number }).t = 99;
    }).toThrow(TypeError);
    const contrast = timeline.scenes[2];
    controller.goTo('contrast', 0);
    expect(controller.getCaption()).toBe(contrast.captions[0]?.text);
    controller.goTo('contrast', 4);
    expect(controller.getCaption()).toBe(contrast.captions[1]?.text);
    controller.goTo('contrast', 8);
    expect(controller.getCaption()).toBe(contrast.captions[1]?.text);
  });

  it('非法初始被钳制到合法范围', () => {
    const controller = makeController({}, { sceneIndex: 99, t: 999, playing: false });
    expect(controller.getState()).toMatchObject({ sceneId: 'takeaway', sceneIndex: 3, t: 6 });
    const negative = makeController({}, { sceneIndex: -5, t: -10, playing: false });
    expect(negative.getState()).toMatchObject({ sceneId: 'hook', sceneIndex: 0, t: 0 });
  });
});

describe('createConceptController：reduced 与显式 opt-in', () => {
  it('reduced 初始：t 为首幕终态、playing=false、无 rAF；play/toggle no-op', () => {
    const controller = makeController({}, { reduced: true, playing: true });
    expect(controller.getState()).toMatchObject({
      sceneId: 'hook',
      t: 6,
      playing: false,
      reduced: true,
    });
    expect(queue.size).toBe(0);
    controller.play();
    expect(controller.getState()).toMatchObject({ playing: false, reduced: true, t: 6 });
    controller.toggle();
    expect(controller.getState()).toMatchObject({ playing: false, reduced: true, t: 6 });
    expect(queue.size).toBe(0);

    const initial: ConceptInitialState = {
      sceneIndex: 0,
      t: 6,
      playing: false,
      speed: 1,
      reduced: true,
    };
    const explicit = makeController({}, initial);
    expect(explicit.getState()).toMatchObject({ t: 6, playing: false, reduced: true });
  });

  it('optIn 退出 reduced 并开始播放；从幕末前进/末幕回第 1 幕；不重复启动', () => {
    const onReducedChange = vi.fn();
    const onSceneChange = vi.fn();
    const controller = makeController({ onReducedChange, onSceneChange }, { reduced: true, playing: true });
    controller.optIn();
    expect(controller.getState()).toMatchObject({
      sceneId: 'breakdown',
      t: 0,
      playing: true,
      reduced: false,
    });
    expect(onReducedChange).toHaveBeenLastCalledWith(false);
    expect(onSceneChange).toHaveBeenLastCalledWith('breakdown');
    expect(queue.size).toBe(1);
    controller.optIn();
    expect(queue.size).toBe(1);

    controller.setReduced(true);
    controller.goTo('takeaway', 6);
    controller.optIn();
    expect(controller.getState()).toMatchObject({ sceneId: 'hook', t: 0, playing: true, reduced: false });
    expect(onSceneChange).toHaveBeenLastCalledWith('hook');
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
      sceneId: 'contrast',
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

describe('conceptCaptionAt', () => {
  const breakdown = timeline.scenes[1];

  it('区间左闭右开；t >= duration 取最后一条', () => {
    expect(conceptCaptionAt(breakdown, 0)).toBe(breakdown.captions[0]?.text);
    expect(conceptCaptionAt(breakdown, 3.39)).toBe(breakdown.captions[0]?.text);
    expect(conceptCaptionAt(breakdown, 3.4)).toBe(breakdown.captions[1]?.text);
    expect(conceptCaptionAt(breakdown, 6.69)).toBe(breakdown.captions[1]?.text);
    expect(conceptCaptionAt(breakdown, 6.7)).toBe(breakdown.captions[2]?.text);
    expect(conceptCaptionAt(breakdown, 9.99)).toBe(breakdown.captions[2]?.text);
    expect(conceptCaptionAt(breakdown, 10)).toBe(breakdown.captions[2]?.text);
    expect(conceptCaptionAt(breakdown, 999)).toBe(breakdown.captions[2]?.text);
  });

  it('区间空缺时回退最后一条；无字幕返回空串', () => {
    const gapScene: ConceptSceneData = {
      ...breakdown,
      duration: 5,
      captions: [
        { from: 0, to: 1, text: 'A' },
        { from: 2, to: 3, text: 'B' },
      ],
    };
    expect(conceptCaptionAt(gapScene, 0.5)).toBe('A');
    expect(conceptCaptionAt(gapScene, 1.5)).toBe('B');
    expect(conceptCaptionAt(gapScene, 4.5)).toBe('B');
    const emptyScene: ConceptSceneData = { ...breakdown, captions: [] };
    expect(conceptCaptionAt(emptyScene, 0)).toBe('');
    expect(conceptCaptionAt(emptyScene, 99)).toBe('');
  });
});
