import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cwd } from 'node:process';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createAnimationRenderer } from '../../src/features/llm-animation/renderer';
import { compileScenario } from '../../src/features/llm-animation/scenario';
import { CAT_SCENARIO, LIGHTHOUSE_SCENARIO } from '../../src/features/llm-animation/presets';
import type { AnimationData, LlmAnimationScenario, SceneId } from '../../src/features/llm-animation/types';
import {
  asCanvasContext,
  createMockContext,
  installCanvasMock,
  type CanvasMockHandle,
  type MockContext2D,
  type MockTextRecord,
} from '../helpers/canvasMock';
import {
  forbiddenApiViolations,
  nonTextDigest,
  nonTextOpSummary,
  textPolicyViolations,
} from '../helpers/mechanismProbe';

let canvasMock: CanvasMockHandle;

beforeEach(() => {
  canvasMock = installCanvasMock();
});

afterEach(() => {
  canvasMock.restore();
});

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

function compileOk(scenario: LlmAnimationScenario): AnimationData {
  const result = compileScenario(scenario);
  if (!result.ok) throw new Error(result.errors.join('\n'));
  return result.data;
}

function chromeAllowlist(data: AnimationData): string[] {
  const list = [
    data.meta.subtitle,
    data.meta.disclaimerShort,
    data.meta.disclaimerLong,
    'SPACE 播放/暂停 · ←/→ 切幕 · R 重播',
    '已暂停在起点 · 按空格或点击「播放」开始',
  ];
  for (const scene of data.scenes) {
    list.push(`${pad2(scene.number)} · ${scene.title}`);
    list.push(`SCENE ${pad2(scene.number)} / ${pad2(data.scenes.length)}`);
  }
  return list;
}

interface FrameProbe {
  texts: string[];
  records: MockTextRecord[];
  nonTextOps: string[];
  digest: string;
}

interface ProbeOptions {
  reduced?: boolean;
  artCanvas?: CanvasImageSource | null;
  showPauseHint?: boolean;
}

function makeMockCanvas(): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = 640;
  canvas.height = 360;
  return canvas;
}

function setup(scenario: LlmAnimationScenario) {
  const data = compileOk(scenario);
  const renderer = createAnimationRenderer(data);
  const art =
    data.image.kind === 'lighthouse' ? renderer.makeLighthouseArtCanvas() : makeMockCanvas();
  const probe = (sceneId: SceneId, t: number, options: ProbeOptions = {}): FrameProbe => {
    const ctx: MockContext2D = createMockContext();
    const sceneIndex = data.scenes.findIndex((scene) => scene.id === sceneId);
    const artCanvas = options.artCanvas === undefined ? art : options.artCanvas;
    renderer.drawFrame(asCanvasContext(ctx), {
      sceneId,
      sceneIndex,
      t,
      reduced: Boolean(options.reduced),
      artCanvas,
      showPauseHint: Boolean(options.showPauseHint),
    });
    const records = ctx.__textRecords.map((record) => ({ ...record }));
    const nonTextOps = [...ctx.__nonTextOps];
    return {
      texts: [...ctx.__texts],
      records,
      nonTextOps,
      digest: nonTextDigest(nonTextOps),
    };
  };
  return { data, renderer, art, probe };
}

function collectTerminalTexts(
  data: AnimationData,
  probe: (sceneId: SceneId, t: number, options?: ProbeOptions) => FrameProbe,
): string[] {
  const texts: string[] = [];
  for (const scene of data.scenes) {
    texts.push(...probe(scene.id, scene.duration).texts);
  }
  texts.push(...probe('tokenize', 3.0).texts);
  return texts;
}

describe('createAnimationRenderer：7 幕机制示意图（月夜灯塔）', () => {
  it('7 幕在起点/中段/终态绘制不抛错；终态图形量/时间变化/文字规则满足机制动画要求', () => {
    const { data, probe } = setup(LIGHTHOUSE_SCENARIO);
    const allow = chromeAllowlist(data);
    for (const scene of data.scenes) {
      const duration = scene.duration;
      const frames = [
        probe(scene.id, 0),
        probe(scene.id, duration * 0.25),
        probe(scene.id, duration * 0.65),
        probe(scene.id, duration),
      ];
      for (const frame of frames) {
        expect(textPolicyViolations(frame.records, { allowTexts: allow })).toEqual([]);
        expect(frame.texts.some((text) => text.includes('…'))).toBe(false);
      }
      const terminal = frames[3]!;
      const summary = nonTextOpSummary(terminal.nonTextOps);
      expect(summary.count).toBeGreaterThanOrEqual(20);
      expect(summary.kinds.length).toBeGreaterThanOrEqual(3);
      expect(frames[1]!.digest).not.toBe(terminal.digest);
    }
  });

  it('01 input：文本字符块 + 图像框 4×4 patch 网格 + 汇合胶囊；不画完整问句', () => {
    const { data, probe } = setup(LIGHTHOUSE_SCENARIO);
    const texts = probe('input', data.scenes[0]!.duration).texts;
    expect(texts).toContain('TEXT');
    expect(texts).toContain('图像 · 月夜灯塔');
    expect(texts).toContain('TEXT + IMAGE');
    expect(texts).toContain('字符 14');
    expect(texts).toContain('?');
    expect(texts).toContain('P01');
    expect(texts).toContain('P16');
    expect(texts).toContain('P09 礁石');
    expect(texts).not.toContain('这张图里有什么？光从哪里来？');
    expect(texts).not.toContain('这张图里有什么?光从哪里来?');
  });

  it('02 tokenize：字符合并为 token 块；步骤短标签与统计随数据变化', () => {
    const { data, probe } = setup(LIGHTHOUSE_SCENARIO);
    const terminal = probe('tokenize', data.scenes[1]!.duration);
    for (const text of ['字符 14', '合并 3', 'token 11', 'T01', 'T11', '这张', '哪里', '分词完成']) {
      expect(terminal.texts).toContain(text);
    }
    expect(terminal.texts.join('\n')).not.toContain('BPE 合并');
    const mid = probe('tokenize', 3.0);
    expect(mid.texts).toContain('合并 #1 「这」+「张」');
    expect(mid.texts).not.toContain('分词完成');
  });

  it('03 vision：4×4 patch 切片 → ViT/投影 → 16 个图像 token；动态 patch 短标签', () => {
    const { data, probe } = setup(LIGHTHOUSE_SCENARIO);
    const terminal = probe('vision', data.scenes[2]!.duration);
    for (const text of ['PATCH 4×4', 'P01', 'P16', 'ViT', '投影', 'I01', 'I16', '16 图像 token', 'P16 前浪']) {
      expect(terminal.texts).toContain(text);
    }
    const encoding = probe('vision', 8.0);
    expect(encoding.texts).toContain('I01');
    expect(encoding.texts).not.toContain('P16 前浪');
    expect(encoding.texts).toContain(`P03 ${data.patches[2]!.short}`);
    const scanning = probe('vision', 3.0);
    expect(scanning.texts).toContain(`P04 ${data.patches[3]!.short}`);
  });

  it('04 fuse：模板/文本/图像 token 落入同一序列行，嵌入向量条与计数短标签', () => {
    const { data, probe } = setup(LIGHTHOUSE_SCENARIO);
    const texts = probe('fuse', data.scenes[3]!.duration).texts;
    for (const text of [
      '2 + 11 + 16 = 29',
      'S01',
      'S02',
      'T01',
      'T11',
      'I01',
      'I16',
      '嵌入向量',
      '模板 2',
      '文本 11',
      '图像 16',
      '= 29',
    ]) {
      expect(texts).toContain(text);
    }
    expect(texts).not.toContain('29 个 token');
  });

  it('05 prefill：并行层带波前 + KV 网格逐层填满；t=5.5 中间态 KV 73 / 174', () => {
    const { data, probe } = setup(LIGHTHOUSE_SCENARIO);
    const mid = probe('prefill', 5.5);
    expect(mid.texts).toContain('KV 73 / 174');
    expect(mid.texts).not.toContain('KV 174 / 174');
    const terminal = probe('prefill', data.scenes[4]!.duration);
    for (const text of [
      '输入序列',
      '并行 · 1 次前向',
      '29 tokens',
      'KV Cache',
      '6 层 × 29 = 174 格',
      'KV 174 / 174',
      '并行 1 次',
      '串行 29 次',
      '已缓存 · 解码复用',
      'L1',
      'L6',
    ]) {
      expect(terminal.texts).toContain(text);
    }
  });

  it('06 decode：按 subBeats/stepSpan/terminalFrom 节拍推进步骤、KV、查询预测与注意力权重', () => {
    const { data, probe } = setup(LIGHTHOUSE_SCENARIO);
    const D = data.decode;
    const intro = probe('decode', 0);
    expect(intro.texts).toContain('步 0 / 12');
    expect(intro.texts).toContain(`KV ${D.kvAfterPrefill} / ${D.kvFinal}`);
    expect(intro.texts).toContain('输入 S02');
    expect(intro.texts).toContain('预测待定');
    expect(intro.texts).not.toContain('解码完成');
    expect(intro.texts).not.toContain('O·01');

    const step2Start = D.start + D.stepSpan;
    const step2Scored = probe('decode', step2Start + D.subBeats.c + 0.05);
    expect(step2Scored.texts).toContain('步 2 / 12');
    expect(step2Scored.texts).toContain('输入 O·01「灯塔」');
    expect(step2Scored.texts).toContain('预测 O·02「立」');
    expect(step2Scored.texts).toContain(`KV ${D.kvAfterPrefill + D.kvPerStep} / ${D.kvFinal}`);
    for (const weight of ['.42', '.24', '.14', '.12', '.08']) {
      expect(step2Scored.texts).toContain(weight);
    }
    expect(step2Scored.texts).toContain('输出 1 / 12');

    const step2Generated = probe('decode', step2Start + D.subBeats.d + 0.05);
    expect(step2Generated.texts).toContain('输出 2 / 12');
    expect(step2Generated.texts).toContain(`KV ${D.kvAfterPrefill + 2 * D.kvPerStep} / ${D.kvFinal}`);
    expect(step2Generated.texts).toContain('O·02');

    const terminal = probe('decode', data.scenes[5]!.duration);
    for (const text of [
      '步 12 / 12',
      'KV 246 / 246',
      '解码完成',
      '输入 O·11「夜海」',
      '预测 O·12「.」',
      'O·01',
      'O·12',
      '输出 12 / 12',
      'KV Cache',
      '6 层 × 41 token',
      '每步 +6 格',
    ]) {
      expect(terminal.texts).toContain(text);
    }
    const lastWeights = (data.attention[11]?.targets ?? []).map((target) =>
      target.weight.toFixed(2).replace(/^0/, ''),
    );
    for (const weight of lastWeights) {
      expect(terminal.texts).toContain(weight);
    }
    expect(terminal.texts.join('\n')).not.toContain('回答（逐 token 增长）');
  });

  it('07 output：输出 token 拼接行 + 图形化问答流 + 复盘短读数；不画完整问句/答句', () => {
    const { data, probe } = setup(LIGHTHOUSE_SCENARIO);
    const frame = probe('output', data.scenes[6]!.duration);
    for (const text of [
      '输出 token',
      '12 token',
      'O·01',
      'O·12',
      '灯塔',
      '礁石',
      '扫过',
      '夜海',
      '问',
      '答',
      '这张',
      '哪里',
      '光',
      '塔顶',
      '输入 29 token',
      '预填充 ×1',
      '解码 ×12',
      'KV 246',
    ]) {
      expect(frame.texts).toContain(text);
    }
    const joined = frame.texts.join('\n');
    expect(joined).not.toContain(LIGHTHOUSE_SCENARIO.prompt);
    expect(joined).not.toContain(LIGHTHOUSE_SCENARIO.answer);
    for (const card of data.qa) {
      expect(joined).not.toContain(card.question);
      expect(joined).not.toContain(card.answer);
    }
    for (const scene of data.scenes) {
      expect(frame.texts).not.toContain(scene.summary);
      for (const caption of scene.captions) {
        expect(frame.texts).not.toContain(caption.text);
      }
    }
  });
});

describe('createAnimationRenderer：动态数据与边界', () => {
  it('自定义文案与图片：token/序列/KV/步数/输出/问答读数随数据变化并清理旧数字', () => {
    const { data, probe } = setup({
      prompt: '请描述图片的主要内容',
      answer: '一只橘猫趴在窗台上。',
      image: { kind: 'src', src: 'data:image/png;base64,AAAA', name: 'my-photo.png' },
    });
    const texts = collectTerminalTexts(data, probe);
    for (const text of [
      '图像 · my-photo',
      '字符 10',
      '合并 3',
      'token 7',
      '2 + 7 + 16 = 25',
      '25 tokens',
      'KV 150 / 150',
      '步 7 / 7',
      'KV 192 / 192',
      '预测 O·07「.」',
      '输入 25 token',
      '预填充 ×1',
      '解码 ×7',
      'KV 192',
    ]) {
      expect(texts).toContain(text);
    }
    const joined = texts.join('\n');
    expect(joined).not.toContain('KV 174 / 174');
    expect(joined).not.toContain('2 + 11 + 16 = 29');
    expect(joined).not.toContain('解码 ×12');
    expect(joined).not.toContain('月夜灯塔');
    expect(joined).not.toContain('11 token');
  });

  it('橘猫预设：内置图片/补丁标签与 token/KV/输出/Q&A 读数进入绘制', () => {
    const { data, probe } = setup(CAT_SCENARIO);
    const texts = collectTerminalTexts(data, probe);
    for (const text of [
      '图像 · 窗台上的橘猫',
      '字符 13',
      '合并 3',
      'token 10',
      '2 + 10 + 16 = 28',
      '28 tokens',
      'KV 168 / 168',
      '步 12 / 12',
      'KV 240 / 240',
      '输入 28 token',
      '解码 ×12',
      'KV 240',
      'P09 木台',
      'P16 夜色',
      '一只',
      '橘猫',
      '满月',
    ]) {
      expect(texts).toContain(text);
    }
    expect(texts.join('\n')).not.toContain('月夜灯塔');
  });

  it('1 token / 1 步边界：短回答动态时长与读数不抛错', () => {
    const { data, probe } = setup({ prompt: '图', answer: '猫' });
    expect(data.meta.totalDuration).toBeCloseTo(88.75, 9);
    const texts = collectTerminalTexts(data, probe);
    for (const text of [
      '字符 1',
      '合并 0',
      'token 1',
      '2 + 1 + 16 = 19',
      '19 tokens',
      'KV 114 / 114',
      '步 1 / 1',
      'KV 120 / 120',
      '输入 S02',
      '预测 O·01「猫」',
      '输入 19 token',
      '预填充 ×1',
      '解码 ×1',
      'KV 120',
    ]) {
      expect(texts).toContain(text);
    }
    expect(texts.join('\n')).not.toContain('KV 174 / 174');
  });

  it('artCanvas=null 时安全降级占位且不抛错；makeLighthouseArtCanvas 生成 640×360 画布', () => {
    const custom = setup({
      prompt: '图',
      answer: '猫',
      image: { kind: 'src', src: 'data:image/png;base64,AAAA' },
    });
    for (const scene of custom.data.scenes) {
      for (const t of [0, scene.duration * 0.5, scene.duration]) {
        expect(() => custom.probe(scene.id, t, { artCanvas: null })).not.toThrow();
      }
    }
    const input = custom.probe('input', custom.data.scenes[0]!.duration, { artCanvas: null });
    expect(input.texts).toContain('图像占位');
    const lighthouse = setup(LIGHTHOUSE_SCENARIO);
    expect(() =>
      lighthouse.probe('input', lighthouse.data.scenes[0]!.duration, { artCanvas: null }),
    ).not.toThrow();
    const art = lighthouse.renderer.makeLighthouseArtCanvas();
    expect(art).not.toBeNull();
    expect(art?.width).toBe(640);
    expect(art?.height).toBe(360);
    const artCtx = canvasMock.getContextFor(art as HTMLCanvasElement);
    expect(artCtx.__nonTextOps.length).toBeGreaterThan(30);
  });

  it('reduced 终态文本与普通终态一致；暂停提示仅在 showPauseHint 时绘制', () => {
    const { data, probe } = setup(LIGHTHOUSE_SCENARIO);
    for (const scene of data.scenes) {
      const normal = probe(scene.id, scene.duration, { reduced: false });
      const reduced = probe(scene.id, scene.duration, { reduced: true });
      expect(reduced.texts).toEqual(normal.texts);
      expect(nonTextOpSummary(reduced.nonTextOps).count).toBeGreaterThanOrEqual(20);
    }
    const hint = probe('input', 0, { showPauseHint: true });
    expect(hint.texts).toContain('已暂停在起点 · 按空格或点击「播放」开始');
    const noHint = probe('input', 0, { showPauseHint: false });
    expect(noHint.texts).not.toContain('已暂停在起点 · 按空格或点击「播放」开始');
    const reducedTerminal = probe('decode', data.scenes[5]!.duration, { reduced: true });
    expect(reducedTerminal.texts).not.toContain('已暂停在起点 · 按空格或点击「播放」开始');
  });

  it('相同输入重复绘制完全确定（文本/文本记录/非文本操作一致）', () => {
    const { data, probe } = setup(LIGHTHOUSE_SCENARIO);
    const samples: Array<[SceneId, number]> = [
      ['input', 5.2],
      ['vision', 8.4],
      ['prefill', 5.5],
      ['decode', data.decode.start + 2 * data.decode.stepSpan + 1.0],
      ['output', 6.2],
    ];
    for (const [sceneId, t] of samples) {
      const first = probe(sceneId, t);
      const second = probe(sceneId, t);
      expect(second.texts).toEqual(first.texts);
      expect(second.records).toEqual(first.records);
      expect(second.nonTextOps).toEqual(first.nonTextOps);
    }
  });

  it('chrome 固定文案与页码存在，且不渲染旧文字卡长句', () => {
    const { data, probe } = setup(LIGHTHOUSE_SCENARIO);
    const frame = probe('input', 0);
    for (const text of [
      data.meta.subtitle,
      '01 · 双模态输入',
      'SCENE 01 / 07',
      data.meta.disclaimerShort,
      data.meta.disclaimerLong,
      'SPACE 播放/暂停 · ←/→ 切幕 · R 重播',
    ]) {
      expect(frame.texts).toContain(text);
    }
    const joined = collectTerminalTexts(data, probe).join('\n');
    for (const legacy of ['一次请求', 'BPE 合并', '回答（逐 token 增长）', 'KV Cache · 键值缓存']) {
      expect(joined).not.toContain(legacy);
    }
  });
});

describe('应用篇渲染器静态扫描', () => {
  const root = cwd();
  const appFile = join(root, 'src', 'features', 'llm-animation', 'appGraphRenderer.ts');
  const rendererFile = join(root, 'src', 'features', 'llm-animation', 'renderer.ts');
  const artFile = join(root, 'src', 'features', 'llm-animation', 'lighthouseArt.ts');

  it('新渲染文件无随机/墙钟/网络/存储/定时器/rAF 与 @ts-nocheck', () => {
    for (const file of [appFile, rendererFile, artFile]) {
      const source = readFileSync(file, 'utf8');
      expect(forbiddenApiViolations(source)).toEqual([]);
      expect(source).not.toContain('@ts-nocheck');
      expect(source).not.toContain('@ts-ignore');
    }
  });

  it('appGraphRenderer 不把说明句/旧文字卡搬上画布', () => {
    const source = readFileSync(appFile, 'utf8');
    expect(source).not.toContain('captions');
    expect(source).not.toContain('summary');
    for (const legacy of ['BPE 合并', '一次请求', '回答（逐 token 增长）', 'KV Cache · 键值缓存']) {
      expect(source).not.toContain(legacy);
    }
  });

  it('renderer.ts 为兼容转发层并保留原导出签名', () => {
    const forwarding = readFileSync(rendererFile, 'utf8');
    expect(forwarding).toContain("from './appGraphRenderer'");
    expect(forwarding).toContain('createAppGraphRenderer as createAnimationRenderer');
    expect(forwarding).toContain('AppRenderFrameOptions as RenderFrameOptions');
    expect(forwarding).toContain('AppGraphRenderer as AnimationRenderer');
    expect(forwarding.length).toBeLessThan(800);
    expect(forwarding).not.toContain('function createAnimationRenderer');
  });
});
