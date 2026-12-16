import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createAnimationRenderer } from '../../src/features/llm-animation/renderer';
import { compileScenario } from '../../src/features/llm-animation/scenario';
import { CAT_SCENARIO, LIGHTHOUSE_SCENARIO } from '../../src/features/llm-animation/presets';
import type { AnimationData, LlmAnimationScenario } from '../../src/features/llm-animation/types';
import {
  asCanvasContext,
  createMockContext,
  installCanvasMock,
  type CanvasMockHandle,
} from '../helpers/canvasMock';

let canvasMock: CanvasMockHandle;

beforeEach(() => {
  canvasMock = installCanvasMock();
});

afterEach(() => {
  canvasMock.restore();
});

function compileOk(scenario: LlmAnimationScenario): AnimationData {
  const result = compileScenario(scenario);
  if (!result.ok) throw new Error(result.errors.join('\n'));
  return result.data;
}

function renderAllFrames(
  data: AnimationData,
  options: { includeBoundaries?: boolean; reduced?: boolean; pauseHint?: boolean; artCanvas?: HTMLCanvasElement | null } = {},
): string[] {
  const renderer = createAnimationRenderer(data);
  const ctx = createMockContext();
  const canvas = asCanvasContext(ctx);
  const art =
    options.artCanvas === undefined
      ? data.image.kind === 'lighthouse'
        ? renderer.makeLighthouseArtCanvas()
        : document.createElement('canvas')
      : options.artCanvas;
  data.scenes.forEach((scene, sceneIndex) => {
    const times = options.includeBoundaries
      ? [0, scene.duration / 2, scene.duration]
      : [scene.duration * 0.45, scene.duration];
    times.forEach((t) => {
      renderer.drawFrame(canvas, {
        sceneId: scene.id,
        sceneIndex,
        t,
        reduced: Boolean(options.reduced),
        artCanvas: art,
        showPauseHint: Boolean(options.pauseHint) && sceneIndex === 0 && t === 0,
      });
    });
  });
  return ctx.__texts;
}

function renderSceneAt(data: AnimationData, sceneId: AnimationData['scenes'][number]['id'], t: number): string[] {
  const renderer = createAnimationRenderer(data);
  const ctx = createMockContext();
  const sceneIndex = data.scenes.findIndex((scene) => scene.id === sceneId);
  const art =
    data.image.kind === 'lighthouse'
      ? renderer.makeLighthouseArtCanvas()
      : document.createElement('canvas');
  renderer.drawFrame(asCanvasContext(ctx), {
    sceneId,
    sceneIndex,
    t,
    reduced: false,
    artCanvas: art,
  });
  return ctx.__texts;
}

describe('createAnimationRenderer：默认月夜灯塔数据', () => {
  it('7 幕在各关键时间点绘制不抛错，关键读数保持 v1 口径', () => {
    const data = compileOk(LIGHTHOUSE_SCENARIO);
    const texts = [
      ...renderAllFrames(data, { includeBoundaries: true }),
      ...renderSceneAt(data, 'tokenize', 3.0),
      ...renderSceneAt(data, 'tokenize', 11.5),
      ...renderSceneAt(data, 'vision', 4.5),
    ];
    const all = texts.join('\n');
    expect(all).toContain('双模态输入');
    expect(all).toContain('文本分词');
    expect(all).toContain('BPE 合并 #1/3：「这」+「张」→「这张」');
    expect(all).toContain('14 字符 → 3 次合并 → 11 个文本 token');
    expect(all).toContain('KV 174 / 174');
    expect(all).toContain('已缓存的输入 · 29 tokens');
    expect(all).toContain('输出（已生成 12 / 12）');
    expect(all).toContain('解码完成 · 12 步串行');
    expect(all).toContain('12 个 token → 17 个字符 → 1 句回答');
    expect(all).toContain('输入 → 分词 11 → 切块 16 → 合流 29 → 预填充 ×1 → 解码 ×12 → 还原 1 句');
    // 默认场景的问答卡与自定义补丁语义
    expect(all).toContain('问：这张图里有什么？');
    expect(all).toContain('答：灯塔立在礁石上');
    expect(all).toContain('P09 · 礁石左缘·浪花');
  });

  it('预填充中间态：t=5.5 时读数为 KV 73 / 174', () => {
    const data = compileOk(LIGHTHOUSE_SCENARIO);
    const renderer = createAnimationRenderer(data);
    const ctx = createMockContext();
    const sceneIndex = data.scenes.findIndex((scene) => scene.id === 'prefill');
    renderer.drawFrame(asCanvasContext(ctx), {
      sceneId: 'prefill',
      sceneIndex,
      t: 5.5,
      reduced: false,
      artCanvas: null,
    });
    expect(ctx.__texts).toContain('KV 73 / 174');
    expect(ctx.__texts).not.toContain('KV 174 / 174');
  });

  it('reduced 渲染终态不抛错；暂停提示只在显式要求时绘制', () => {
    const data = compileOk(LIGHTHOUSE_SCENARIO);
    const renderer = createAnimationRenderer(data);
    const ctx = createMockContext();
    renderer.drawFrame(asCanvasContext(ctx), {
      sceneId: 'input',
      sceneIndex: 0,
      t: 0,
      reduced: false,
      artCanvas: null,
      showPauseHint: true,
    });
    expect(ctx.__texts).toContain('已暂停在起点 · 按空格或点击「播放」开始');
    const ctx2 = createMockContext();
    renderer.drawFrame(asCanvasContext(ctx2), {
      sceneId: 'decode',
      sceneIndex: 5,
      t: data.scenes[5]?.duration ?? 24,
      reduced: true,
      artCanvas: null,
    });
    expect(ctx2.__texts).not.toContain('已暂停在起点 · 按空格或点击「播放」开始');
    expect(ctx2.__texts.join('\n')).toContain('解码完成 · 12 步串行');
  });
});

describe('createAnimationRenderer：动态场景绘制', () => {
  it('自定义文案的读数、图表与 QA 卡随数据变化，并清理旧数字', () => {
    const data = compileOk({
      prompt: '请描述图片的主要内容',
      answer: '一只橘猫趴在窗台上。',
      image: { kind: 'src', src: 'data:image/png;base64,AAAA', name: 'my-photo.png' },
    });
    const renderer = createAnimationRenderer(data);
    const ctx = createMockContext();
    const art = document.createElement('canvas');
    data.scenes.forEach((scene, sceneIndex) => {
      renderer.drawFrame(asCanvasContext(ctx), {
        sceneId: scene.id,
        sceneIndex,
        t: scene.duration,
        reduced: false,
        artCanvas: art,
      });
    });
    const all = [...ctx.__texts, ...renderSceneAt(data, 'tokenize', 11.5)].join('\n');
    expect(all).toContain('文本 token · 7 个');
    expect(all).toContain('原始文本 · 10 个字符');
    expect(all).toContain('10 字符 → 3 次合并 → 7 个文本 token');
    expect(all).toContain('7 文本');
    expect(all).toContain('25 tokens');
    expect(all).toContain('KV 150 / 150');
    expect(all).toContain('已缓存的输入 · 25 tokens');
    expect(all).toContain('输出（已生成 7 / 7）');
    expect(all).toContain('解码完成 · 7 步串行');
    expect(all).toContain('7 个 token → 10 个字符 → 1 句回答');
    expect(all).toContain('192 格 KV');
    expect(all).toContain('输出 7 tokens · 10 字');
    expect(all).toContain('问：请描述图片的主要内容');
    expect(all).toContain('答：一只橘猫趴在窗台上。');
    expect(all).toContain('输入 → 分词 7 → 切块 16 → 合流 25 → 预填充 ×1 → 解码 ×7 → 还原 1 句');
    expect(all).toContain('图像 · my-photo');
    expect(all).not.toContain('KV 174 / 174');
    expect(all).not.toContain('12 个 token → 17 个字符');
    expect(all).not.toContain('月夜灯塔');
    expect(all).not.toContain('11 个文本 token');
  });

  it('橘猫预设：内置图片/补丁标签进入绘制，KV 168→240、输入 28 tokens', () => {
    const data = compileOk(CAT_SCENARIO);
    const texts = renderAllFrames(data, { includeBoundaries: true });
    const all = texts.join('\n');
    expect(all).toContain('文本 token · 10 个');
    expect(all).toContain('10 文本');
    expect(all).toContain('28 tokens');
    expect(all).toContain('KV 168 / 168');
    expect(all).toContain('已缓存的输入 · 28 tokens');
    expect(all).toContain('解码完成 · 12 步串行');
    expect(all).toContain('240 格 KV');
    expect(all).toContain('问：窗台上有什么？它在看什么？');
    expect(all).toContain('答：一只橘猫趴在窗台，望着窗外的满月。');
    expect(all).toContain('图像 · 窗台上的橘猫');
    expect(all).not.toContain('月夜灯塔');
  });

  it('自定义图片在 artCanvas 尚未就绪（null）时绘制不抛错', () => {
    const data = compileOk({
      prompt: '图',
      answer: '猫',
      image: { kind: 'src', src: 'data:image/png;base64,AAAA' },
    });
    expect(() => renderAllFrames(data, { includeBoundaries: true, artCanvas: null })).not.toThrow();
  });

  it('12 字/12 token 与 1 token 边界均不抛错', () => {
    const maxData = compileOk({
      prompt: '甲乙丙丁戊己庚辛壬癸子丑', // 12 字符无词典词 → 需 1 次补充合并 → 11 tokens（N=29）
      answer: '灯塔立在礁石上，塔顶的光扫过夜海。',
    });
    const maxTexts = renderAllFrames(maxData, { includeBoundaries: true });
    expect(maxTexts.join('\n')).toContain('KV 174 / 174');
    const oneData = compileOk({
      prompt: '图',
      answer: '猫',
    });
    const oneTexts = renderAllFrames(oneData, { includeBoundaries: true });
    const all = oneTexts.join('\n');
    expect(all).toContain('已缓存的输入 · 19 tokens');
    expect(all).toContain('KV 114 / 114');
    expect(all).toContain('解码完成 · 1 步串行');
    expect(all).toContain('O·01「猫」');
    expect(all).toContain('120 格 KV');
    expect(all).toContain('19 tokens');
  });
});
