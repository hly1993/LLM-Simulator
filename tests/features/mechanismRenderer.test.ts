import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cwd } from 'node:process';
import { describe, expect, it } from 'vitest';
import { createConceptRenderer } from '../../src/features/animation-series/conceptRenderer';
import { SERIES_EPISODES } from '../../src/features/animation-series/episodes';
import {
  createMechanismRenderer,
} from '../../src/features/animation-series/mechanism/renderer';
import { buildConceptTimeline } from '../../src/features/animation-series/timeline';
import type {
  MechanismDrawScene,
  MechanismScene,
  MechanismSceneDrawArgs,
  SeriesEpisode,
} from '../../src/features/animation-series/types';
import {
  asCanvasContext,
  createMockContext,
  type MockTextRecord,
} from '../helpers/canvasMock';
import {
  forbiddenApiViolations,
  nonTextOpSummary,
  probeMechanismFrame,
  textPolicyViolations,
} from '../helpers/mechanismProbe';

function makeScenes(count: number, duration = 9): MechanismScene[] {
  return Array.from({ length: count }, (_, index) => ({
    id: `s${index + 1}`,
    title: `夹具场景标题${index + 1}`,
    short: `镜${index + 1}`,
    duration,
    visual: `s${index + 1}`,
    summary: `第 ${index + 1} 幕摘要。`,
    captions: [
      { from: 0, to: duration / 2, text: `第 ${index + 1} 幕前半字幕。` },
      { from: duration / 2, to: duration, text: `第 ${index + 1} 幕后半字幕。` },
    ],
  }));
}

const markerDraw: MechanismDrawScene = (ctx) => {
  ctx.fillStyle = '#7ce38b';
  ctx.fillRect(200, 300, 40, 20);
};

function makeEpisode(count: number, overrides: Partial<SeriesEpisode> = {}): SeriesEpisode {
  const scenes = makeScenes(count);
  return {
    order: 3,
    id: 'transformer',
    title: '夹具标题',
    short: '夹具短标签',
    conceptTag: '夹具概念 · Fixture',
    tagline: '夹具简介',
    keywords: ['夹具'],
    duration: scenes.reduce((sum, scene) => sum + scene.duration, 0),
    scenes,
    drawScene: markerDraw,
    ...overrides,
  };
}

function textLeft(record: MockTextRecord): number {
  if (record.align === 'center') return record.x - record.width / 2;
  if (record.align === 'right' || record.align === 'end') return record.x - record.width;
  return record.x;
}

const PAUSE_HINT = '已暂停 · 按空格或点播放继续';
const DISCLAIMER = '教学示意 · 非真实模型参数 · 每个短片只讲一个概念';

describe('createMechanismRenderer：chrome 与整帧', () => {
  it('6 景夹具：页眉/集数/概念标签/右上幕指示/底部声明与分段进度条', () => {
    const episode = makeEpisode(6);
    const probe = probeMechanismFrame(episode, 2, 0);
    expect(probe.texts).toContain('LLM 基础概念 · 03 / 07');
    expect(probe.texts).toContain('夹具概念 · Fixture');
    expect(probe.texts).toContain('03 / 06 · 镜3');
    expect(probe.texts).toContain(DISCLAIMER);
    expect(probe.texts).not.toContain(PAUSE_HINT);
    // 分段进度条：5 个场景分隔（fillRect 2px × 14px，位于 y 809–823）。
    const separators = probe.nonTextOps.filter((op) => {
      const match = /^fillRect:([^,]+),([^,]+),([^,]+),([^,]+)$/u.exec(op);
      if (!match) return false;
      const x0 = Number(match[1]);
      const y0 = Number(match[2]);
      const x1 = Number(match[3]);
      const y1 = Number(match[4]);
      return y0 === 809 && y1 === 823 && x1 - x0 === 2;
    });
    expect(separators).toHaveLength(5);
    const xs = separators.map((op) => Number(op.split(',')[0]?.split(':')[1]));
    // 6 × 9s = 54s：场景边界 9/18/27/36/45s → x = 320/560/800/1040/1280，分隔线左缘 x-1。
    expect(xs.map((x) => Number(x.toFixed(2)))).toEqual([319, 559, 799, 1039, 1279]);
    expect(probe.nonTextOps.some((op) => op.startsWith('fill:'))).toBe(true);
  });

  it('5 景夹具：场景计数 NN / 05，进度分隔 4 处', () => {
    const episode = makeEpisode(5);
    const probe = probeMechanismFrame(episode, 0, 0);
    expect(probe.texts).toContain('01 / 05 · 镜1');
    const separators = probe.nonTextOps.filter((op) => {
      const match = /^fillRect:([^,]+),([^,]+),([^,]+),([^,]+)$/u.exec(op);
      if (!match) return false;
      return Number(match[2]) === 809 && Number(match[4]) === 823 && Number(match[3]) - Number(match[1]) === 2;
    });
    expect(separators).toHaveLength(4);
  });

  it('暂停提示只在 showPauseHint 为真时绘制（y≈736 药丸）；reduced/无提示时不出现', () => {
    const episode = makeEpisode(6);
    const withHint = probeMechanismFrame(episode, 0, 0, { showPauseHint: true });
    expect(withHint.texts).toContain(PAUSE_HINT);
    const hintRecord = withHint.textRecords.find((record) => record.text === PAUSE_HINT);
    expect(hintRecord?.y).toBeCloseTo(760, 9);
    expect(hintRecord?.fontSize).toBe(24);
    expect(hintRecord?.align).toBe('center');

    const without = probeMechanismFrame(episode, 0, 0);
    expect(without.texts).not.toContain(PAUSE_HINT);
    expect(without.texts.join('\n')).not.toContain('已暂停');
    const reduced = probeMechanismFrame(episode, 0, 9, {
      reduced: true,
      showPauseHint: false,
    });
    expect(reduced.texts.join('\n')).not.toContain('已暂停');
    const hintedAtEnd = probeMechanismFrame(episode, 5, 9, { showPauseHint: true });
    expect(hintedAtEnd.texts).toContain(PAUSE_HINT);
  });

  it('reduced 关闭扫描线装饰，其余文本与普通帧一致；同输入两次绘制完全确定', () => {
    const episode = makeEpisode(6);
    const normal = probeMechanismFrame(episode, 1, 4);
    const normalAgain = probeMechanismFrame(episode, 1, 4);
    expect(normalAgain.texts).toEqual(normal.texts);
    expect(normalAgain.textRecords).toEqual(normal.textRecords);
    expect(normalAgain.nonTextOps).toEqual(normal.nonTextOps);
    expect(normal.texts).toEqual(probeMechanismFrame(episode, 1, 4, { reduced: true }).texts);
    const reduced = probeMechanismFrame(episode, 1, 4, { reduced: true });
    expect(normal.nonTextOps.length).toBeGreaterThan(reduced.nonTextOps.length);
    // 扫描线是随时间移动的全宽渐变条（fillRect 0..1600），reduced 下不出现。
    const fullWidth = (ops: string[]): string[] =>
      ops.filter((op) => /^fillRect:0\.00,-?[\d.]+,1600\.00,-?[\d.]+$/u.test(op));
    expect(fullWidth(normal.nonTextOps).length).toBe(fullWidth(reduced.nonTextOps).length + 1);
    const otherAtTime = probeMechanismFrame(episode, 1, 5);
    expect(otherAtTime.texts).toEqual(normal.texts);
    expect(otherAtTime.nonTextOps).not.toEqual(normal.nonTextOps);
  });

  it('舞台裁剪：drawScene 在 clip(80,144,1440,648) 之后执行，暂停提示在裁剪恢复后绘制', () => {
    const order: string[] = [];
    const drawScene: MechanismDrawScene = (ctx) => {
      order.push('drawScene');
      ctx.fillRect(200, 300, 40, 20);
    };
    const episode = makeEpisode(6, { drawScene });
    const renderer = createMechanismRenderer(episode);
    const ctx = createMockContext();
    renderer.drawFrame(asCanvasContext(ctx), {
      sceneId: 's1',
      sceneIndex: 0,
      t: 1,
      reduced: false,
      showPauseHint: true,
    });
    expect(order).toEqual(['drawScene']);
    const ops = ctx.__nonTextOps;
    const clipRectIndex = ops.findIndex((op) => op === 'rect:80.00,144.00,1520.00,792.00');
    const clipIndex = ops.findIndex((op) => op === 'clip:80.00,144.00');
    const markerIndex = ops.findIndex((op) => op === 'fillRect:200.00,300.00,240.00,320.00');
    expect(clipRectIndex).toBeGreaterThanOrEqual(0);
    expect(clipIndex).toBeGreaterThan(clipRectIndex);
    expect(markerIndex).toBeGreaterThan(clipIndex);
    // 暂停提示（药丸）绘制在裁剪恢复之后。
    const hintText = ctx.__textRecords.find((record) => record.text === PAUSE_HINT);
    expect(hintText).toBeDefined();
    expect(ops.slice(markerIndex + 1).some((op) => op.startsWith('quadraticCurveTo:'))).toBe(true);
  });

  it('ctx 状态在绘制后被清理/恢复（alpha、合成、阴影、虚线、字体与变换）', () => {
    const episode = makeEpisode(6);
    const renderer = createMechanismRenderer(episode);
    const ctx = createMockContext();
    ctx.globalAlpha = 0.75;
    ctx.fillStyle = '#123456';
    ctx.strokeStyle = '#654321';
    ctx.lineWidth = 5;
    ctx.font = '700 18px mono';
    ctx.shadowBlur = 3;
    ctx.shadowColor = '#ffffff';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'top';
    renderer.drawFrame(asCanvasContext(ctx), {
      sceneId: 's2',
      sceneIndex: 1,
      t: 2,
      reduced: false,
    });
    expect(ctx.globalAlpha).toBe(0.75);
    expect(ctx.fillStyle).toBe('#123456');
    expect(ctx.strokeStyle).toBe('#654321');
    expect(ctx.lineWidth).toBe(5);
    expect(ctx.font).toBe('700 18px mono');
    expect(ctx.shadowBlur).toBe(3);
    expect(ctx.shadowColor).toBe('#ffffff');
    expect(ctx.textAlign).toBe('right');
    expect(ctx.textBaseline).toBe('top');
    const saves = ctx.__ops.filter((op) => op === 'save').length;
    const restores = ctx.__ops.filter((op) => op === 'restore').length;
    expect(saves).toBe(restores);
    expect(saves).toBeGreaterThanOrEqual(2);
  });
});

describe('createMechanismRenderer：场景解析、t 钳制与 drawScene 入参', () => {
  it('优先按 sceneId 匹配；未知 id 按 sceneIndex 钳制；t 钳制到 [0,duration]；reduced 原样传入', () => {
    const calls: MechanismSceneDrawArgs[] = [];
    const drawScene: MechanismDrawScene = (_ctx, args) => {
      calls.push(args);
    };
    const episode = makeEpisode(6, { drawScene });
    const timeline = buildConceptTimeline(episode);
    const renderer = createMechanismRenderer(episode);

    const draw = (sceneId: string, sceneIndex: number, t: number, reduced = false): void => {
      renderer.drawFrame(asCanvasContext(createMockContext()), {
        sceneId,
        sceneIndex,
        t,
        reduced,
      });
    };

    draw('s4', 0, 3);
    expect(calls.at(-1)).toMatchObject({
      sceneIndex: 3,
      sceneCount: 6,
      t: 3,
      duration: 9,
      reduced: false,
    });
    expect(calls.at(-1)?.scene.number).toBe(4);
    expect(calls.at(-1)?.scene.id).toBe('s4');

    draw('unknown', 2, 1);
    expect(calls.at(-1)).toMatchObject({ sceneIndex: 2, sceneCount: 6 });
    expect(calls.at(-1)?.scene.id).toBe('s3');

    draw('unknown', 99, 1);
    expect(calls.at(-1)?.sceneIndex).toBe(5);
    expect(calls.at(-1)?.scene.id).toBe('s6');

    draw('unknown', -4, 1);
    expect(calls.at(-1)?.sceneIndex).toBe(0);

    draw('unknown', Number.NaN, 1);
    expect(calls.at(-1)?.sceneIndex).toBe(0);

    draw('s1', 0, 999);
    expect(calls.at(-1)?.t).toBe(9);
    draw('s1', 0, -5);
    expect(calls.at(-1)?.t).toBe(0);
    draw('s1', 0, Number.NaN);
    expect(calls.at(-1)?.t).toBe(0);
    draw('s1', 0, 2, true);
    expect(calls.at(-1)?.reduced).toBe(true);

    const args = calls.at(-1);
    expect(args?.scene).toEqual(timeline.scenes[0]);
    // 时间线场景对象不被 drawFrame 修改。
    expect(buildConceptTimeline(episode)).toEqual(timeline);
  });

  it('显式传入的 timeline 优先用于场景解析与进度条', () => {
    const episode = makeEpisode(6);
    const customTimeline = {
      ...buildConceptTimeline(episode),
      conceptTag: '自定义时间线概念',
    };
    const calls: MechanismSceneDrawArgs[] = [];
    const renderer = createMechanismRenderer(
      { ...episode, drawScene: (_ctx, args) => void calls.push(args) },
      customTimeline,
    );
    const ctx = createMockContext();
    renderer.drawFrame(asCanvasContext(ctx), {
      sceneId: 's2',
      sceneIndex: 0,
      t: 1,
      reduced: false,
    });
    expect(calls.at(-1)?.scene.id).toBe('s2');
    expect(ctx.__texts).toContain('自定义时间线概念');
  });

  it('conceptRenderer 为薄转发：与 createMechanismRenderer 输出逐项一致', () => {
    const episode = makeEpisode(6);
    const timeline = buildConceptTimeline(episode);
    const a = probeMechanismFrame(episode, 2, 4);
    const ctx = createMockContext();
    createConceptRenderer(episode, timeline).drawFrame(asCanvasContext(ctx), {
      sceneId: 's3',
      sceneIndex: 2,
      t: 4,
      reduced: false,
    });
    expect(ctx.__texts).toEqual(a.texts);
    expect(ctx.__textRecords).toEqual(a.textRecords);
    expect(ctx.__nonTextOps).toEqual(a.nonTextOps);
  });
});

describe('固定 7 集骨架：整帧 chrome 文本完整且不截断', () => {
  it('每集每幕终态：chrome 文案完整、无 …、所有文本位于 [80,1520]，无句级解释进入画布', () => {
    for (const episode of SERIES_EPISODES) {
      const timeline = buildConceptTimeline(episode);
      for (let index = 0; index < timeline.scenes.length; index += 1) {
        const scene = timeline.scenes[index];
        if (!scene) continue;
        const probe = probeMechanismFrame(episode, index, scene.duration);
        expect(probe.texts).toContain(`LLM 基础概念 · 0${episode.order} / 07`);
        expect(probe.texts).toContain(episode.conceptTag);
        expect(probe.texts).toContain(
          `${String(scene.number).padStart(2, '0')} / ${String(timeline.scenes.length).padStart(2, '0')} · ${scene.short}`,
        );
        expect(probe.texts).toContain(DISCLAIMER);
        for (const record of probe.textRecords) {
          expect(record.text, `${episode.id}/${scene.id} 不应截断`).not.toContain('…');
          expect(record.text).not.toContain('\n');
          const left = textLeft(record);
          expect(left, `${episode.id}/${scene.id} 左越界: ${record.text}`).toBeGreaterThanOrEqual(
            80 - 1e-6,
          );
          expect(
            left + record.width,
            `${episode.id}/${scene.id} 右越界: ${record.text}`,
          ).toBeLessThanOrEqual(1520 + 1e-6);
        }
        // 句级解释只在 DOM 字幕/摘要：画布文本不等于任何字幕/摘要，也不包含整句摘要。
        for (const caption of scene.captions) {
          expect(probe.texts).not.toContain(caption.text);
        }
        expect(probe.texts).not.toContain(scene.summary);
        expect(probe.texts.join('\n')).not.toContain(scene.summary);
      }
    }
  });

  it('每集骨架的 drawScene 通过内容文本规则/安全区（占位画面只含短标签）', () => {
    for (const episode of SERIES_EPISODES) {
      const timeline = buildConceptTimeline(episode);
      for (const scene of timeline.scenes) {
        const ctx = createMockContext();
        episode.drawScene(asCanvasContext(ctx), {
          scene,
          sceneIndex: timeline.scenes.indexOf(scene),
          sceneCount: timeline.scenes.length,
          t: scene.duration,
          duration: scene.duration,
          reduced: true,
        });
        expect(textPolicyViolations(ctx.__textRecords), `${episode.id}/${scene.id}`).toEqual([]);
        const summary = nonTextOpSummary(ctx.__nonTextOps);
        expect(summary.count, `${episode.id}/${scene.id}`).toBeGreaterThanOrEqual(8);
        expect(summary.kinds.length, `${episode.id}/${scene.id}`).toBeGreaterThanOrEqual(2);
      }
    }
  });
});

describe('动画系列模块静态约束（原 conceptRenderer.test.ts 迁移）', () => {
  function collectFiles(dir: string): string[] {
    const out: string[] = [];
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) out.push(...collectFiles(full));
      else if (entry.name.endsWith('.ts') || entry.name.endsWith('.tsx')) out.push(full);
    }
    return out;
  }

  it('src/features/animation-series/** 不含随机/墙钟/网络/存储；rAF 仅允许在 controller/player', () => {
    const root = join(cwd(), 'src', 'features', 'animation-series');
    const files = collectFiles(root);
    expect(files.length).toBeGreaterThanOrEqual(20);
    for (const file of files) {
      const source = readFileSync(file, 'utf8');
      const allowRaf =
        file.endsWith('conceptController.ts') || file.endsWith('ConceptEpisodePlayer.tsx');
      expect(forbiddenApiViolations(source, { allowRaf }), file).toEqual([]);
      expect(source.includes('@ts-nocheck'), file).toBe(false);
    }
  });

  it('旧四幕模板标记与旧类型/常量在 animation-series 源码中零残留', () => {
    const root = join(cwd(), 'src', 'features', 'animation-series');
    const files = collectFiles(root);
    const forbidden = [
      /CONCEPT_SCENE_IDS/,
      /CONCEPT_SCENE_DURATIONS/,
      /CONCEPT_TOTAL_DURATION/,
      /\bConceptTone\b/,
      /\bConceptStep\b/,
      /\bConceptEpisodeScript\b/,
      /['"](?:hook|breakdown|contrast|takeaway)['"]/,
      /\bscript\s*:/,
    ];
    for (const file of files) {
      // timeline.ts 的 LEGACY_SCENE_IDS 是校验拒绝清单（契约 §2.1 要求），不属于模板残留。
      const source = readFileSync(file, 'utf8').replace(
        /const LEGACY_SCENE_IDS = new Set\(\[[^\]]*\]\);/u,
        '',
      );
      for (const pattern of forbidden) {
        expect(pattern.test(source), `${file} 命中旧模板标记 ${String(pattern)}`).toBe(false);
      }
    }
  });
});
