import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createAnimationController,
  type AnimationController,
  type AnimationControllerOptions,
  type AnimationInitialState,
} from '../../src/features/llm-animation/controller';
import { compileScenario } from '../../src/features/llm-animation/scenario';
import { LIGHTHOUSE_SCENARIO } from '../../src/features/llm-animation/presets';
import type { AnimationData } from '../../src/features/llm-animation/types';

function compileOk(): AnimationData {
  const result = compileScenario(LIGHTHOUSE_SCENARIO);
  if (!result.ok) throw new Error(result.errors.join('\n'));
  return result.data;
}

const data = compileOk();

const defaultInitial: AnimationInitialState = {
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
let lastHandles: AnimationController | null;

beforeEach(() => {
  queue = new Map();
  nextFrameId = 1;
  cancelledIds = [];
  lastHandles = null;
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
  lastHandles?.destroy();
  vi.unstubAllGlobals();
});

function makeController(overrides: Partial<AnimationControllerOptions> = {}, initial: Partial<AnimationInitialState> = {}): AnimationController {
  const onRender = overrides.onRender ?? vi.fn();
  const controller = createAnimationController({
    data,
    initial: { ...defaultInitial, ...initial },
    onRender,
    ...overrides,
  });
  lastHandles = controller;
  return controller;
}

/** 执行队列中当前所有帧回调（按插入顺序），返回执行后新排队的数量。 */
function runFrames(ts: number): number {
  const callbacks = Array.from(queue.values());
  queue.clear();
  callbacks.forEach((cb) => cb(ts));
  return queue.size;
}

describe('createAnimationController：播放时钟', () => {
  it('初始 playing=true 时立即调度且只有一个 rAF；帧推进受 0.1s 上限约束', () => {
    const onRender = vi.fn();
    const controller = makeController({ onRender }, { playing: true });
    expect(queue.size).toBe(1);

    // 第一帧只建立时间基准，不推进；随后每帧最多推进 0.1s。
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
  });

  it('第一次点击（pause）立即停在当前 t，play 恢复且不产生双循环', () => {
    const controller = makeController({}, { playing: true });
    runFrames(0);
    runFrames(100);
    const t1 = controller.getState().t;
    controller.pause();
    expect(controller.getState().playing).toBe(false);
    expect(queue.size).toBe(0);
    runFrames(200);
    expect(controller.getState().t).toBe(t1);

    controller.play();
    expect(controller.getState().playing).toBe(true);
    expect(queue.size).toBe(1);
    controller.play(); // 已播放，不重复调度
    expect(queue.size).toBe(1);
    runFrames(300);
    runFrames(400);
    expect(controller.getState().t).toBeGreaterThan(t1);
    expect(queue.size).toBe(1);
  });

  it('速度只接受 0.5/1/1.5/2，并影响推进；非法值抛 RangeError', () => {
    const controller = makeController({}, { playing: true });
    runFrames(0);
    controller.setSpeed(2);
    runFrames(100);
    expect(controller.getState().t).toBeCloseTo(0.2, 9);
    controller.setSpeed(0.5);
    runFrames(200);
    expect(controller.getState().t).toBeCloseTo(0.25, 9);
    for (const bad of [0, 3, -1, Number.NaN, '1', null, undefined]) {
      expect(() => controller.setSpeed(bad as never)).toThrow(RangeError);
    }
    expect(controller.getState().speed).toBe(0.5);
  });

  it('暂停时不再有 rAF；play 后只有一个循环；destroy 取消帧且不再回调', () => {
    const onRender = vi.fn();
    const controller = makeController({ onRender }, { playing: true });
    controller.pause();
    const renders = onRender.mock.calls.length;
    const stale = queue.size;
    expect(stale).toBe(0);
    expect(renders).toBeGreaterThanOrEqual(1);
    controller.destroy();
    expect(controller.getState().playing).toBe(false);
    expect(queue.size).toBe(0);
    // 即使手动调用被取消的帧，也不应再渲染或推进
    runFrames(9999);
    expect(controller.getState().t).toBe(0);
    expect(cancelledIds.length).toBeGreaterThanOrEqual(0);
  });
});

describe('createAnimationController：幕导航与边界', () => {
  it('next/prev/selectScene：正常模式保持播放态，暂停时保持暂停', () => {
    const onSceneChange = vi.fn();
    const controller = makeController({ onSceneChange });
    controller.next();
    expect(controller.getState().sceneId).toBe('tokenize');
    expect(controller.getState().t).toBe(0);
    expect(controller.getState().playing).toBe(false);
    expect(onSceneChange).toHaveBeenLastCalledWith('tokenize');

    controller.next();
    controller.prev();
    expect(controller.getState().sceneId).toBe('tokenize');
    controller.play();
    controller.next();
    expect(controller.getState().sceneId).toBe('vision');
    expect(controller.getState().t).toBe(0);
    expect(controller.getState().playing).toBe(true);
    expect(queue.size).toBe(1);

    controller.selectScene(7);
    expect(controller.getState().sceneId).toBe('output');
    expect(controller.next().sceneId).toBe('output'); // 末幕不越界
    controller.selectScene('input');
    expect(controller.prev().sceneId).toBe('input'); // 首幕不越界
    expect(() => controller.selectScene(8)).toThrow(RangeError);
    expect(() => controller.selectScene('nope' as never)).toThrow(RangeError);
  });

  it('reduced 模式下切幕显示目标幕终态且保持暂停；replay 回第 1 幕终态', () => {
    const controller = makeController({}, { reduced: true, playing: false, t: 10 });
    controller.next();
    expect(controller.getState()).toMatchObject({ sceneId: 'tokenize', t: 14, playing: false, reduced: true });
    controller.prev();
    expect(controller.getState()).toMatchObject({ sceneId: 'input', t: 10, playing: false });
    controller.selectScene('decode');
    expect(controller.getState()).toMatchObject({ sceneId: 'decode', t: 24, playing: false, reduced: true });
    controller.replay();
    expect(controller.getState()).toMatchObject({ sceneId: 'input', t: 10, playing: false, reduced: true });
    expect(queue.size).toBe(0);
  });

  it('普通 replay 回到第 1 幕播放；已结束的 play 也按重播处理', () => {
    const onSceneChange = vi.fn();
    const controller = makeController({ onSceneChange }, { playing: true, sceneIndex: 4, t: 3 });
    controller.replay();
    expect(controller.getState()).toMatchObject({ sceneId: 'input', t: 0, playing: true });
    expect(onSceneChange).toHaveBeenLastCalledWith('input');

    controller.pause();
    controller.goTo('output', 14);
    expect(controller.getState()).toMatchObject({ sceneId: 'output', t: 14, playing: false });
    controller.play();
    expect(controller.getState()).toMatchObject({ sceneId: 'input', t: 0, playing: true });
    expect(onSceneChange).toHaveBeenLastCalledWith('input');
    expect(queue.size).toBe(1);
  });

  it('暂停在非末幕末尾时 play 进入下一幕 t=0 播放；跨幕不跳幕并回调', () => {
    const onSceneChange = vi.fn();
    const controller = makeController({ onSceneChange });
    controller.goTo('prefill', 18);
    expect(controller.getState()).toMatchObject({ sceneId: 'prefill', t: 18, playing: false });
    controller.play();
    expect(controller.getState()).toMatchObject({ sceneId: 'decode', t: 0, playing: true });
    expect(onSceneChange).toHaveBeenLastCalledWith('decode');

    controller.pause();
    controller.goTo('decode', 24);
    controller.play();
    expect(controller.getState().sceneId).toBe('output');
    expect(queue.size).toBe(1);
  });

  it('自动跨幕：跨入下一幕不跳幕并回调；到达末幕终态触发 onEnd 一次且无残留 rAF', () => {
    const onSceneChange = vi.fn();
    const onEnd = vi.fn();
    const controller = makeController({ onSceneChange, onEnd }, { playing: true });
    controller.goTo('decode', 23.95);
    controller.play();
    expect(queue.size).toBe(1);
    runFrames(0);
    runFrames(100);
    expect(controller.getState().sceneId).toBe('output');
    expect(controller.getState().playing).toBe(true);
    expect(controller.getState().t).toBeGreaterThan(0);
    expect(controller.getState().t).toBeLessThan(0.2);
    expect(onSceneChange).toHaveBeenLastCalledWith('output');

    controller.pause();
    controller.goTo('output', 13.95);
    controller.play();
    runFrames(0);
    runFrames(100);
    expect(controller.getState()).toMatchObject({ sceneId: 'output', t: 14, playing: false });
    expect(onEnd).toHaveBeenCalledTimes(1);
    expect(queue.size).toBe(0);
    runFrames(200);
    expect(onEnd).toHaveBeenCalledTimes(1);
  });

  it('goTo：校验参数、钳制 t、暂停并渲染；非法值抛 RangeError', () => {
    const onRender = vi.fn();
    const controller = makeController({ onRender }, { playing: true });
    runFrames(0);
    controller.goTo('decode', 7.35);
    expect(controller.getState()).toMatchObject({
      sceneId: 'decode',
      sceneIndex: 5,
      sceneNumber: 6,
      sceneTitle: '自回归解码',
      t: 7.35,
      duration: 24,
      playing: false,
      speed: 1,
      reduced: false,
      sceneCount: 7,
      totalDuration: 108,
    });
    expect(queue.size).toBe(0);
    controller.goTo('prefill', -3);
    expect(controller.getState().t).toBe(0);
    controller.goTo(5, 999);
    expect(controller.getState().t).toBe(18);
    controller.goTo('output');
    expect(controller.getState().t).toBe(0);

    for (const bad of ['nope', 0, 8, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() => controller.goTo(bad as never)).toThrow(RangeError);
    }
    for (const badT of [Number.NaN, Number.POSITIVE_INFINITY, '5' as never]) {
      expect(() => controller.goTo('decode', badT)).toThrow(RangeError);
    }
    expect(controller.getState().sceneId).toBe('output');
  });

  it('getState 返回冻结快照，外部修改不影响内部；getCaption 按时间取字幕并在终态取最后一条', () => {
    const controller = makeController();
    const snap = controller.getState();
    expect(Object.isFrozen(snap)).toBe(true);
    expect(() => {
      (snap as { t: number }).t = 99;
    }).toThrow(TypeError);
    controller.goTo('decode', 7.35);
    expect(controller.getCaption()).toContain('第 4 步');
    controller.goTo('decode', 24);
    expect(controller.getCaption()).toContain('12 步、每步 1 个 token');
    controller.goTo('output', 14);
    expect(controller.getCaption()).toContain('分词—切块—合流');
  });
});

describe('createAnimationController：reduced 与显式 opt-in', () => {
  it('reduced 下 play 无效；setReduced(true) 停止时钟并暂停；setReduced(false) 不自动播放', () => {
    const onReducedChange = vi.fn();
    const controller = makeController({ onReducedChange }, { playing: true });
    runFrames(0);
    controller.setReduced(true);
    expect(controller.getState()).toMatchObject({ reduced: true, playing: false });
    expect(queue.size).toBe(0);
    expect(onReducedChange).toHaveBeenLastCalledWith(true);
    controller.play();
    expect(controller.getState().playing).toBe(false);
    expect(queue.size).toBe(0);
    controller.setReduced(false);
    expect(controller.getState()).toMatchObject({ reduced: false, playing: false });
    expect(queue.size).toBe(0);
    expect(onReducedChange).toHaveBeenLastCalledWith(false);
  });

  it('optIn：从当前幕/时间继续播放并仅回调一次；从幕末退出时进入下一幕；末幕回第 1 幕；不重复启动', () => {
    const onReducedChange = vi.fn();
    const onSceneChange = vi.fn();
    const controller = makeController(
      { onReducedChange, onSceneChange },
      { reduced: true, playing: false, sceneIndex: 5, t: 5 },
    );
    expect(queue.size).toBe(0);
    controller.play();
    expect(controller.getState().playing).toBe(false);
    controller.optIn();
    expect(controller.getState()).toMatchObject({
      sceneId: 'decode',
      t: 5,
      playing: true,
      reduced: false,
    });
    expect(queue.size).toBe(1);
    expect(onReducedChange).toHaveBeenLastCalledWith(false);
    controller.optIn(); // 已退出 reduced，不应产生第二个循环
    expect(queue.size).toBe(1);

    controller.setReduced(true);
    controller.goTo('decode', 24);
    controller.optIn();
    expect(controller.getState()).toMatchObject({ sceneId: 'output', t: 0, playing: true, reduced: false });
    expect(onSceneChange).toHaveBeenLastCalledWith('output');

    controller.setReduced(true);
    controller.goTo('output', 14);
    controller.optIn();
    expect(controller.getState()).toMatchObject({ sceneId: 'input', t: 0, playing: true, reduced: false });
    expect(onSceneChange).toHaveBeenLastCalledWith('input');
  });
});

describe('createAnimationController：动态数据时长', () => {
  it('使用编译后的动态时长（7 token 回答 → decode 15.25s，总时长 99.25s）', () => {
    const custom = compileScenario({
      prompt: '请描述图片的主要内容',
      answer: '一只橘猫趴在窗台上。',
    });
    if (!custom.ok) throw new Error(custom.errors.join('; '));
    const controller = createAnimationController({
      data: custom.data,
      initial: { ...defaultInitial, sceneIndex: 5, t: 14.5, playing: true },
      onRender: vi.fn(),
    });
    lastHandles = controller;
    runFrames(0);
    runFrames(100);
    expect(controller.getState().sceneId).toBe('decode');
    expect(controller.getState().t).toBeCloseTo(14.6, 9);
    expect(controller.getState().duration).toBeCloseTo(15.25, 9);
    expect(controller.getState().totalDuration).toBeCloseTo(99.25, 9);
    controller.pause();
    controller.goTo('decode', 15.25);
    controller.play();
    runFrames(0);
    runFrames(100);
    expect(controller.getState()).toMatchObject({ sceneId: 'output', playing: true });
  });

  it('初始快照被外部篡改不影响内部状态；非法初始被钳制', () => {
    const controller = makeController({}, { sceneIndex: 5, t: 999, playing: false });
    expect(controller.getState()).toMatchObject({ sceneId: 'decode', t: 24 });
    controller.goTo('decode', -1);
    expect(controller.getState().t).toBe(0);
  });
});
