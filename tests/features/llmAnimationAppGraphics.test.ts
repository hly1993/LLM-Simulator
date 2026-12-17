import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cwd } from 'node:process';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createAppGraphRenderer } from '../../src/features/llm-animation/appGraphRenderer';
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

const CUSTOM_SHORT: LlmAnimationScenario = {
  prompt: '请描述图片的主要内容',
  answer: '一只橘猫趴在窗台上。',
  image: { kind: 'src', src: 'data:image/png;base64,AAAA', name: 'my-photo.png' },
};

const ONE_TOKEN: LlmAnimationScenario = { prompt: '图', answer: '猫' };

const PUNCT_LONG_LABELS: LlmAnimationScenario = {
  prompt: '你好！世界？',
  answer: '一只猫。',
  image: {
    kind: 'src',
    src: 'data:image/png;base64,AAAA',
    name: '长名字。测试图片名字超过十二个字符?.png',
  },
  patchLabels: Array.from({ length: 16 }, (_, index) => `补丁${index + 1}。很长的标签内容用于验证截断规则`),
};

const DATASETS: Array<{ name: string; scenario: LlmAnimationScenario }> = [
  { name: '月夜灯塔', scenario: LIGHTHOUSE_SCENARIO },
  { name: '橘猫窗台', scenario: CAT_SCENARIO },
  { name: '自定义短文案', scenario: CUSTOM_SHORT },
  { name: '单 token 边界', scenario: ONE_TOKEN },
  { name: '标点与超长标签边界', scenario: PUNCT_LONG_LABELS },
];

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

/** 与渲染器一致的动态短标签规范化（测试侧独立实现，用于计算期望文本）。 */
function safeText(raw: string, max: number): string {
  const mapped = raw
    .replace(/[\r\n\t]+/gu, ' ')
    .replace(/…/gu, '..')
    .replace(/。/gu, '.')
    .replace(/！/gu, '!')
    .replace(/？/gu, '?')
    .replace(/；/gu, ';')
    .trim();
  const chars = Array.from(mapped);
  if (chars.length === 0) return '·';
  return chars.length <= max ? mapped : chars.slice(0, max).join('');
}

function outId(id: string): string {
  return /^O\d{2}$/u.test(id) ? `O·${id.slice(1)}` : id;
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
  const renderer = createAppGraphRenderer(data);
  const art =
    data.image.kind === 'lighthouse' ? renderer.makeLighthouseArtCanvas() : makeMockCanvas();
  const probe = (sceneId: SceneId, t: number, options: ProbeOptions = {}): FrameProbe => {
    const ctx: MockContext2D = createMockContext();
    const sceneIndex = data.scenes.findIndex((scene) => scene.id === sceneId);
    renderer.drawFrame(asCanvasContext(ctx), {
      sceneId,
      sceneIndex,
      t,
      reduced: Boolean(options.reduced),
      artCanvas: options.artCanvas === undefined ? art : options.artCanvas,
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

function expectedFilledAt(data: AnimationData, t: number): number {
  const P = data.prefill;
  const layers = P.layers;
  const tokens = P.tokens;
  let count = 0;
  for (let layer = 0; layer < layers; layer += 1) {
    for (let token = 0; token < tokens; token += 1) {
      const threshold = P.waveStart + layer * P.layerSpan + (token / tokens) * P.layerSpan;
      if (t >= threshold) count += 1;
    }
  }
  return count;
}

describe('createAppGraphRenderer：转发层与输出一致性', () => {
  it('renderer.ts 转发层与 appGraphRenderer 为同一实现，渲染输出一致', () => {
    expect(createAnimationRenderer).toBe(createAppGraphRenderer);
    const data = compileOk(LIGHTHOUSE_SCENARIO);
    const a = createAppGraphRenderer(data);
    const b = createAnimationRenderer(data);
    const ctxA = createMockContext();
    const ctxB = createMockContext();
    const artA = a.makeLighthouseArtCanvas();
    const artB = b.makeLighthouseArtCanvas();
    const sceneIndex = data.scenes.findIndex((scene) => scene.id === 'prefill');
    for (const renderer of [
      { renderer: a, ctx: ctxA, art: artA },
      { renderer: b, ctx: ctxB, art: artB },
    ]) {
      renderer.renderer.drawFrame(asCanvasContext(renderer.ctx), {
        sceneId: 'prefill',
        sceneIndex,
        t: 5.5,
        reduced: false,
        artCanvas: renderer.art,
      });
    }
    expect(ctxB.__texts).toEqual(ctxA.__texts);
    expect(ctxB.__nonTextOps).toEqual(ctxA.__nonTextOps);
  });
});

describe('createAppGraphRenderer：数据驱动与动态读数', () => {
  for (const { name, scenario } of DATASETS) {
    it(`${name}：7 幕终态短标签/统计/KV/输出/问答流随编译数据变化`, () => {
      const { data, probe } = setup(scenario);
      const k = data.textTokens.length;
      const n = data.sequence.length;
      const m = data.outputTokens.length;
      const mergeCount = data.textTokens.filter((token) => token.merge !== null).length;
      const charTotal = data.promptChars.length;
      const templateCount = data.templateTokens.length;
      const imageCount = data.imageTokens.length;
      const kvAfter = data.decode.kvAfterPrefill;
      const kvFinal = data.decode.kvFinal;

      const texts: string[] = [];
      for (const scene of data.scenes) {
        texts.push(...probe(scene.id, scene.duration).texts);
      }
      const joined = texts.join('\n');

      // 01 input
      expect(texts).toContain(`字符 ${charTotal}`);
      expect(texts).toContain('TEXT + IMAGE');
      expect(texts).toContain(`图像 · ${safeText(data.meta.imageName, 12)}`);
      expect(texts).toContain(`P09 ${safeText(data.patches[8]!.short, 14)}`);

      // 02 tokenize
      expect(texts).toContain(`字符 ${charTotal}`);
      expect(texts).toContain(`合并 ${mergeCount}`);
      expect(texts).toContain(`token ${k}`);
      for (const token of data.textTokens) {
        expect(texts).toContain(token.id);
        expect(texts).toContain(safeText(token.text, 2));
      }

      // 03 vision
      expect(texts).toContain('ViT');
      expect(texts).toContain('投影');
      expect(texts).toContain(`${imageCount} 图像 token`);
      expect(texts).toContain(`P16 ${safeText(data.patches[15]!.short, 14)}`);
      for (const imageToken of data.imageTokens) {
        expect(texts).toContain(imageToken.id);
      }

      // 04 fuse
      expect(texts).toContain(
        `${templateCount} + ${k} + ${imageCount} = ${n}`,
      );
      expect(texts).toContain(`模板 ${templateCount}`);
      expect(texts).toContain(`文本 ${k}`);
      expect(texts).toContain(`图像 ${imageCount}`);
      expect(texts).toContain(`= ${n}`);
      expect(texts).toContain('嵌入向量');
      for (const id of data.sequence) {
        expect(texts).toContain(id);
      }

      // 05 prefill
      expect(texts).toContain(`${n} tokens`);
      expect(texts).toContain(`6 层 × ${n} = ${kvAfter} 格`);
      expect(texts).toContain(`KV ${kvAfter} / ${kvAfter}`);
      expect(texts).toContain('并行 1 次');
      expect(texts).toContain(`串行 ${n} 次`);
      expect(texts).toContain('已缓存 · 解码复用');
      const prefillMid = probe('prefill', 5.5);
      expect(prefillMid.texts).toContain(
        `KV ${expectedFilledAt(data, 5.5)} / ${data.prefill.kvCells}`,
      );

      // 06 decode
      expect(texts).toContain(`输入 · ${n} tokens`);
      expect(texts).toContain(`输出 ${m} / ${m}`);
      expect(texts).toContain(`步 ${m} / ${m}`);
      expect(texts).toContain(`KV ${kvFinal} / ${kvFinal}`);
      expect(texts).toContain(`6 层 × ${n + m} token`);
      expect(texts).toContain(`每步 +${data.decode.kvPerStep} 格`);
      expect(texts).toContain('解码完成');
      for (const token of data.outputTokens) {
        expect(texts).toContain(outId(token.id));
      }
      const lastOut = data.outputTokens[m - 1]!;
      expect(texts).toContain(`预测 ${outId(lastOut.id)}「${safeText(lastOut.text, 6)}」`);
      if (m > 1) {
        const prevOut = data.outputTokens[m - 2]!;
        expect(texts).toContain(`输入 ${outId(prevOut.id)}「${safeText(prevOut.text, 6)}」`);
      } else {
        expect(texts).toContain('输入 S02');
      }
      const lastRow = data.attention[m - 1];
      for (const target of lastRow?.targets ?? []) {
        expect(texts).toContain(target.weight.toFixed(2).replace(/^0/, ''));
      }

      // 07 output
      expect(texts).toContain('输出 token');
      expect(texts).toContain(`${m} token`);
      expect(texts).toContain('问');
      expect(texts).toContain('答');
      for (const token of data.outputTokens) {
        expect(texts).toContain(safeText(token.text, 6));
      }
      const answerTokenTexts = data.qa
        .flatMap((card) => card.tokens)
        .map((id) => data.outputTokens.find((token) => token.id === id))
        .filter((token): token is NonNullable<typeof token> => Boolean(token))
        .map((token) => safeText(token.text, 6));
      for (const answerText of answerTokenTexts) {
        expect(texts).toContain(answerText);
      }
      if (data.qa.length <= 1) {
        for (const token of data.textTokens) {
          expect(texts).toContain(safeText(token.text, 2));
        }
      }
      expect(texts).toContain(`输入 ${n} token`);
      expect(texts).toContain('预填充 ×1');
      expect(texts).toContain(`解码 ×${m}`);
      expect(texts).toContain(`KV ${kvFinal}`);

      // 完整问句/答句/长复盘句不上画布
      for (const scene of data.scenes) {
        expect(texts).not.toContain(scene.summary);
        for (const caption of scene.captions) {
          expect(texts).not.toContain(caption.text);
        }
      }
      for (const card of data.qa) {
        if (Array.from(card.question).length >= 3) expect(joined).not.toContain(card.question);
        if (Array.from(card.answer).length >= 3) expect(joined).not.toContain(card.answer);
      }
      expect(joined).not.toContain('一次请求');
      expect(joined).not.toContain('BPE 合并');
      expect(joined).not.toContain('回答（逐 token 增长）');
    });
  }

  it('回答长度动态影响解码步数、KV 终值与总时长', () => {
    const one = compileOk(ONE_TOKEN);
    const lighthouse = compileOk(LIGHTHOUSE_SCENARIO);
    const custom = compileOk(CUSTOM_SHORT);
    expect(lighthouse.decode.steps).toBe(12);
    expect(lighthouse.decode.kvFinal).toBe(246);
    expect(lighthouse.meta.totalDuration).toBe(108);
    expect(custom.decode.steps).toBe(7);
    expect(custom.decode.kvFinal).toBe(192);
    expect(custom.meta.totalDuration).toBeCloseTo(99.25, 9);
    expect(one.decode.steps).toBe(1);
    expect(one.decode.kvFinal).toBe(120);
    expect(one.meta.totalDuration).toBeCloseTo(88.75, 9);
    expect(one.scenes.find((scene) => scene.id === 'decode')!.duration).toBeCloseTo(4.75, 9);

    const oneTexts = setup(ONE_TOKEN);
    const decodeTerminal = oneTexts.probe('decode', 4.75).texts;
    expect(decodeTerminal).toContain('步 1 / 1');
    expect(decodeTerminal).toContain('KV 120 / 120');
    expect(decodeTerminal).not.toContain('KV 246 / 246');
    expect(decodeTerminal).not.toContain('步 12 / 12');
  });
});

describe('createAppGraphRenderer：文字规则、图形变化与 reduced 终态', () => {
  it('全部数据集在 7 幕 0.25/0.65/1.0 采样满足文字规则（短标签、无句级标点、无省略号、字号≥16、安全区）', () => {
    for (const { scenario } of DATASETS) {
      const { data, probe } = setup(scenario);
      const allow = chromeAllowlist(data);
      for (const scene of data.scenes) {
        for (const ratio of [0.25, 0.65, 1]) {
          const frame = probe(scene.id, scene.duration * ratio);
          expect(textPolicyViolations(frame.records, { allowTexts: allow })).toEqual([]);
          expect(frame.texts.some((text) => text.includes('…'))).toBe(false);
          expect(frame.records.some((record) => /[。！？；\n\r]/u.test(record.text))).toBe(false);
        }
      }
    }
  });

  it('超长 patch/图片名被规范化为短标签且不含句级标点（PUNCT 边界）', () => {
    const { data, probe } = setup(PUNCT_LONG_LABELS);
    const input = probe('input', data.scenes[0]!.duration);
    const vision = probe('vision', data.scenes[2]!.duration);
    expect(input.texts).toContain(`P09 ${safeText(data.patches[8]!.short, 14)}`);
    expect(vision.texts).toContain(`P16 ${safeText(data.patches[15]!.short, 14)}`);
    const joined = [...input.texts, ...vision.texts].join('\n');
    expect(joined).not.toContain('。');
    expect(joined).not.toContain('…');
    // 提问/回答中的标点以短符号呈现，不出现整句
    expect(input.texts).toContain('!');
    expect(input.texts).toContain('?');
    expect(joined).not.toContain('你好！世界？');
    expect(joined).not.toContain('一只猫。');
  });

  it('7 幕以图形为主体且随时间变化，终态非文本操作 ≥20 且 ≥3 类', () => {
    for (const scenario of [LIGHTHOUSE_SCENARIO, CAT_SCENARIO, CUSTOM_SHORT]) {
      const { data, probe } = setup(scenario);
      for (const scene of data.scenes) {
        const early = probe(scene.id, scene.duration * 0.25);
        const middle = probe(scene.id, scene.duration * 0.65);
        const terminal = probe(scene.id, scene.duration);
        const summary = nonTextOpSummary(terminal.nonTextOps);
        expect(summary.count).toBeGreaterThanOrEqual(20);
        expect(summary.kinds.length).toBeGreaterThanOrEqual(3);
        expect(new Set([early.digest, middle.digest, terminal.digest]).size).toBeGreaterThanOrEqual(2);
        expect(early.digest).not.toBe(terminal.digest);
      }
    }
  });

  it('reduced 终态文本完整且与普通终态一致（不改变终态内容）', () => {
    for (const scenario of [LIGHTHOUSE_SCENARIO, PUNCT_LONG_LABELS]) {
      const { data, probe } = setup(scenario);
      for (const scene of data.scenes) {
        const normal = probe(scene.id, scene.duration, { reduced: false });
        const reduced = probe(scene.id, scene.duration, { reduced: true });
        expect(reduced.texts).toEqual(normal.texts);
        const summary = nonTextOpSummary(reduced.nonTextOps);
        expect(summary.count).toBeGreaterThanOrEqual(20);
        expect(summary.kinds.length).toBeGreaterThanOrEqual(3);
      }
      const decodeScene = data.scenes.find((scene) => scene.id === 'decode')!;
      const reducedDecode = probe('decode', decodeScene.duration, { reduced: true });
      expect(reducedDecode.texts).toContain('解码完成');
      expect(reducedDecode.texts).toContain(
        `KV ${data.decode.kvFinal} / ${data.decode.kvFinal}`,
      );
    }
  });

  it('相同输入（不同数据）重复绘制完全确定，不同数据产生不同画面/文本', () => {
    const lighthouse = setup(LIGHTHOUSE_SCENARIO);
    const cat = setup(CAT_SCENARIO);
    for (const [sceneId, t] of [
      ['decode', lighthouse.data.scenes[5]!.duration],
      ['output', lighthouse.data.scenes[6]!.duration],
      ['prefill', 5.5],
    ] as Array<[SceneId, number]>) {
      const a = lighthouse.probe(sceneId, t);
      const b = lighthouse.probe(sceneId, t);
      expect(b.texts).toEqual(a.texts);
      expect(b.records).toEqual(a.records);
      expect(b.nonTextOps).toEqual(a.nonTextOps);
    }
    const lhTerminal = lighthouse.probe('decode', lighthouse.data.scenes[5]!.duration);
    const catTerminal = cat.probe('decode', cat.data.scenes[5]!.duration);
    expect(lhTerminal.texts.join('\n')).not.toEqual(catTerminal.texts.join('\n'));
    expect(lhTerminal.digest).not.toBe(catTerminal.digest);
  });
});

describe('应用篇渲染器静态扫描（数据驱动）', () => {
  const root = cwd();
  const files = ['appGraphRenderer.ts', 'renderer.ts', 'lighthouseArt.ts'].map((name) =>
    join(root, 'src', 'features', 'llm-animation', name),
  );

  it('无随机/墙钟/网络/存储/定时器/rAF、无 @ts-nocheck，且不复用旧文字卡长句', () => {
    for (const file of files) {
      const source = readFileSync(file, 'utf8');
      expect(forbiddenApiViolations(source)).toEqual([]);
      expect(source).not.toContain('@ts-nocheck');
      expect(source).not.toContain('@ts-ignore');
    }
    const appSource = readFileSync(files[0]!, 'utf8');
    expect(appSource).not.toContain('captions');
    expect(appSource).not.toContain('summary');
    for (const legacy of [
      'BPE 合并',
      '一次请求',
      '回答（逐 token 增长）',
      'KV Cache · 键值缓存',
      '已缓存的输入 ·',
      '解码完成 ·',
    ]) {
      expect(appSource).not.toContain(legacy);
    }
    const forwarding = readFileSync(files[1]!, 'utf8');
    expect(forwarding).toContain('createAppGraphRenderer as createAnimationRenderer');
    expect(forwarding).not.toContain('function createAnimationRenderer(data');
  });
});
