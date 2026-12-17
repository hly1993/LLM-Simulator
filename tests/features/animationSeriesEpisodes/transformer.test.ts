import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cwd } from 'node:process';
import { describe, expect, it } from 'vitest';
import shim from '../../../src/features/animation-series/episodes/transformer';
import episode from '../../../src/features/animation-series/mechanism/episodes/transformer';
import { SERIES_EPISODES } from '../../../src/features/animation-series/episodes';
import { filterSeriesEpisodes } from '../../../src/features/animation-series/search';
import { STAGE } from '../../../src/features/animation-series/mechanism/theme';
import { buildConceptTimeline, validateMechanismEpisode } from '../../../src/features/animation-series/timeline';
import {
  forbiddenApiViolations,
  nonTextOpSummary,
  probeSceneDraw,
  textPolicyViolations,
} from '../../helpers/mechanismProbe';
import type { MechanismFrameProbe } from '../../helpers/mechanismProbe';

const EXPECTED_SCENES: ReadonlyArray<[string, string, string, number, string]> = [
  ['input-layer', '输入层', '输入', 9, 'input-layer'],
  ['transformer-block', '一个 Block', '块内部', 10, 'transformer-block'],
  ['layer-stack', '堆叠', '堆叠', 9, 'layer-stack'],
  ['output-head', '输出头', '输出头', 9, 'output-head'],
  ['overview', '全景', '全景', 9, 'overview'],
  ['wrap-up', '收束', '收束', 7, 'wrap-up'],
];

const SOURCE = readFileSync(
  join(cwd(), 'src', 'features', 'animation-series', 'mechanism', 'episodes', 'transformer.ts'),
  'utf8',
);

function sceneOf(sceneId: string) {
  const scene = buildConceptTimeline(episode).scenes.find((item) => item.id === sceneId);
  if (!scene) throw new Error(`未知场景 ${sceneId}`);
  return scene;
}

function probeAt(sceneId: string, t: number, reduced = false) {
  return probeSceneDraw(episode, sceneOf(sceneId), t, { reduced });
}

function hasLabel(texts: readonly string[], label: string): boolean {
  const target = label.trim().toLowerCase();
  return texts.some((text) => text.trim().toLowerCase() === target);
}

function countLabel(texts: readonly string[], label: string): number {
  const target = label.trim().toLowerCase();
  return texts.filter((text) => text.trim().toLowerCase() === target).length;
}

/** 解析非文本绘制操作中的坐标，校验全部位于舞台安全区内（防 F-01 回归）。 */
function nonTextBoundsViolations(ops: readonly string[]): string[] {
  const violations: string[] = [];
  const check = (op: string, label: string, x: number, y: number): void => {
    if (
      !Number.isFinite(x) ||
      !Number.isFinite(y) ||
      x < STAGE.x - 0.01 ||
      x > STAGE.right + 0.01 ||
      y < STAGE.y - 0.01 ||
      y > STAGE.bottom + 0.01
    ) {
      violations.push(`${op} ${label}=(${x.toFixed(2)}, ${y.toFixed(2)}) 越出安全区`);
    }
  };
  for (const op of ops) {
    const colon = op.indexOf(':');
    const kind = colon >= 0 ? op.slice(0, colon) : op;
    const rest = colon >= 0 ? op.slice(colon + 1) : '';
    if (kind === 'fill' || kind === 'stroke' || kind === 'setLineDash') continue;
    const parts = rest.split(',').map((part) => Number(part));
    if (kind === 'moveTo' || kind === 'lineTo') {
      check(op, kind, parts[0] ?? Number.NaN, parts[1] ?? Number.NaN);
    } else if (kind === 'quadraticCurveTo') {
      check(op, 'cp', parts[0] ?? Number.NaN, parts[1] ?? Number.NaN);
      check(op, 'end', parts[2] ?? Number.NaN, parts[3] ?? Number.NaN);
    } else if (kind === 'bezierCurveTo') {
      check(op, 'cp1', parts[0] ?? Number.NaN, parts[1] ?? Number.NaN);
      check(op, 'cp2', parts[2] ?? Number.NaN, parts[3] ?? Number.NaN);
      check(op, 'end', parts[4] ?? Number.NaN, parts[5] ?? Number.NaN);
    } else if (kind === 'fillRect' || kind === 'strokeRect' || kind === 'rect') {
      const x0 = parts[0] ?? Number.NaN;
      const y0 = parts[1] ?? Number.NaN;
      const x1 = parts[2] ?? Number.NaN;
      const y1 = parts[3] ?? Number.NaN;
      check(op, `${kind}-min`, x0, y0);
      check(op, `${kind}-max`, x1, y1);
    } else if (kind === 'arc') {
      const cx = parts[0] ?? Number.NaN;
      const cy = parts[1] ?? Number.NaN;
      const r = parts[2] ?? Number.NaN;
      check(op, 'arc-min', cx - r, cy - r);
      check(op, 'arc-max', cx + r, cy + r);
    } else if (kind === 'ellipse') {
      const cx = parts[0] ?? Number.NaN;
      const cy = parts[1] ?? Number.NaN;
      const rx = parts[2] ?? Number.NaN;
      const ry = parts[3] ?? Number.NaN;
      check(op, 'ellipse-min', cx - rx, cy - ry);
      check(op, 'ellipse-max', cx + rx, cy + ry);
    } else if (kind === 'drawImage') {
      const x = parts[0] ?? Number.NaN;
      const y = parts[1] ?? Number.NaN;
      const w = parts[2] ?? Number.NaN;
      const h = parts[3] ?? Number.NaN;
      check(op, 'drawImage', x, y);
      check(op, 'drawImage', x + w, y + h);
    }
  }
  return violations;
}

const SCENE_TERMINAL_LABELS: Record<string, readonly string[]> = {
  'input-layer': ['猫', '追', '狗', '嵌入', '位置', '+', 'x'],
  'transformer-block': ['Attention', 'Add & Norm', 'FFN', 'x', 'y', '⊕', '旁路'],
  'layer-stack': ['L1', 'L2', 'L3', 'L4', 'L5', 'L6', 'Block', '6 层', 'x'],
  'output-head': ['Linear', 'logits', 'softmax', '概率', '最高', '猫', '下一 token'],
  overview: ['词元', '位置', '+', 'Block', 'N×', 'Linear', '概率', '最高', '猫', '追', '狗'],
  'wrap-up': ['x', '6 层', 'N×', 'L1', 'L6', 'Block', 'Linear', '下一 token', '猫'],
};

const REQUIRED_TERMS = [
  '嵌入',
  '位置编码',
  'Attention',
  'Add & Norm',
  'FFN',
  '残差',
  '堆叠',
  '6 层',
  'Linear',
  'logits',
  'softmax',
  '概率',
  'N×',
  '收束',
];

describe('第 03 集 Transformer 架构：元数据锁定', () => {
  it('元数据沿用旧值（含中文引号），duration 为 53，注册表第 3 项即本集', () => {
    expect(episode.order).toBe(3);
    expect(episode.id).toBe('transformer');
    expect(episode.duration).toBe(53);
    expect(episode.title).toBe('Transformer 架构：一层层堆起来的积木');
    expect(episode.short).toBe('Transformer');
    expect(episode.conceptTag).toBe('Transformer 架构 · Architecture');
    expect(episode.tagline).toBe('嵌入、注意力、前馈、残差与归一化如何堆成 N 层。');
    expect([...episode.keywords]).toEqual([
      'Transformer',
      '架构',
      '编码器',
      '解码器',
      '注意力',
      'Attention',
      '前馈网络',
      '残差',
      '层归一化',
      '堆叠',
    ]);
    expect(SERIES_EPISODES[2]).toBe(episode);
    expect(shim).toBe(episode);
    expect(SERIES_EPISODES.filter((item) => item.id === 'transformer')).toHaveLength(1);
  });

  it('源文件已整文件替换：无占位标记，仅导入 ../../types 与 ../kit', () => {
    for (const marker of ['占位', '待绘制', 'TODO', '@ts-nocheck']) {
      expect(SOURCE.includes(marker), `不应包含 ${marker}`).toBe(false);
    }
    const imports = [...SOURCE.matchAll(/from\s+'([^']+)'/gu)].map((match) => match[1]);
    expect(imports.length).toBeGreaterThanOrEqual(1);
    for (const specifier of imports) {
      expect(specifier === '../../types' || specifier === '../kit', `非法导入 ${specifier}`).toBe(true);
    }
    expect(SOURCE).toContain('export default episode');
  });
});

describe('第 03 集 Transformer 架构：场景表与时间线', () => {
  it('6 镜 53s，场景表逐项等于契约 §5 锁定值', () => {
    expect(episode.scenes).toHaveLength(6);
    expect(
      episode.scenes.map((scene) => [scene.id, scene.title, scene.short, scene.duration, scene.visual]),
    ).toEqual(EXPECTED_SCENES.map((row) => [...row]));
    expect(episode.scenes.reduce((sum, scene) => sum + scene.duration, 0)).toBe(53);
    expect(episode.duration).toBe(53);
  });

  it('validateMechanismEpisode 返回空数组；时间线 totalDuration 为 53、number 为 1..6、两次构建深相等', () => {
    expect(validateMechanismEpisode(episode)).toEqual([]);
    const timeline = buildConceptTimeline(episode);
    expect(timeline.episodeId).toBe('transformer');
    expect(timeline.order).toBe(3);
    expect(timeline.title).toBe(episode.title);
    expect(timeline.conceptTag).toBe(episode.conceptTag);
    expect(timeline.totalDuration).toBe(53);
    expect(timeline.scenes.map((scene) => scene.number)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(timeline.scenes.map((scene) => scene.id)).toEqual(EXPECTED_SCENES.map((row) => row[0]));
    expect(buildConceptTimeline(episode)).toEqual(timeline);
  });

  it('每景 2–4 条字幕连续覆盖 [0, duration)，摘要非空', () => {
    for (const scene of buildConceptTimeline(episode).scenes) {
      expect(scene.summary.trim().length, scene.id).toBeGreaterThan(0);
      expect(scene.captions.length, scene.id).toBeGreaterThanOrEqual(2);
      expect(scene.captions.length, scene.id).toBeLessThanOrEqual(4);
      expect(scene.captions[0]?.from, scene.id).toBe(0);
      expect(scene.captions[scene.captions.length - 1]?.to, scene.id).toBe(scene.duration);
      scene.captions.forEach((caption, index) => {
        expect(caption.to, `${scene.id}#${index}`).toBeGreaterThan(caption.from);
        expect(caption.text.trim().length, `${scene.id}#${index}`).toBeGreaterThan(0);
        if (index > 0) {
          expect(scene.captions[index - 1]?.to, `${scene.id}#${index}`).toBe(caption.from);
        }
      });
    }
  });

  it('全部字幕与摘要合起来覆盖核心机制术语', () => {
    const corpus = buildConceptTimeline(episode)
      .scenes.map((scene) => `${scene.summary}\n${scene.captions.map((caption) => caption.text).join('\n')}`)
      .join('\n')
      .toLowerCase();
    for (const term of REQUIRED_TERMS) {
      expect(corpus, `缺少术语 ${term}`).toContain(term.toLowerCase());
    }
  });
});

describe('第 03 集 Transformer 架构：逐景机制画面', () => {
  for (const [sceneId] of EXPECTED_SCENES) {
    describe(`场景 ${sceneId}`, () => {
      const scene = sceneOf(sceneId);
      const duration = scene.duration;

      it('终态：非文本操作 ≥20 且 ≥3 类图元、文字规则/安全区通过、无省略号、无字幕/摘要整句', () => {
        const probe = probeAt(sceneId, duration);
        const summary = nonTextOpSummary(probe.nonTextOps);
        expect(summary.count, `${sceneId} 非文本操作数`).toBeGreaterThanOrEqual(20);
        expect(summary.kinds.length, `${sceneId} 图元类别`).toBeGreaterThanOrEqual(3);
        expect(textPolicyViolations(probe.textRecords), `${sceneId} 文字规则`).toEqual([]);
        for (const record of probe.textRecords) {
          expect(record.text, `${sceneId} 不应截断`).not.toContain('…');
        }
        for (const caption of scene.captions) {
          expect(probe.texts, `${sceneId} 字幕不得整句上画布`).not.toContain(caption.text);
        }
        expect(probe.texts, `${sceneId} 摘要不得上画布`).not.toContain(scene.summary);
        expect(probe.texts.join('\n'), `${sceneId} 摘要不得上画布`).not.toContain(scene.summary);
      });

      it('终态出现契约关键短标签', () => {
        const probe = probeAt(sceneId, duration);
        for (const label of SCENE_TERMINAL_LABELS[sceneId] ?? []) {
          expect(hasLabel(probe.texts, label), `${sceneId} 缺少短标签「${label}」`).toBe(true);
        }
      });

      it('随时间变化：25%/65%/终态三处非文本操作摘要两两不同', () => {
        const early = probeAt(sceneId, duration * 0.25);
        const mid = probeAt(sceneId, duration * 0.65);
        const end = probeAt(sceneId, duration);
        expect(early.nonTextDigest, `${sceneId} 25% vs 65%`).not.toBe(mid.nonTextDigest);
        expect(mid.nonTextDigest, `${sceneId} 65% vs 终态`).not.toBe(end.nonTextDigest);
        expect(early.nonTextDigest, `${sceneId} 25% vs 终态`).not.toBe(end.nonTextDigest);
      });

      it('同输入二次绘制完全确定', () => {
        const a = probeAt(sceneId, duration * 0.65);
        const b = probeAt(sceneId, duration * 0.65);
        expect(b.texts).toEqual(a.texts);
        expect(b.textRecords).toEqual(a.textRecords);
        expect(b.nonTextOps).toEqual(a.nonTextOps);
      });

      it('reduced 终态与普通终态内容一致并保留全部必读短标签', () => {
        const normal = probeAt(sceneId, duration, false);
        const reduced = probeAt(sceneId, duration, true);
        expect(reduced.texts).toEqual(normal.texts);
        expect(reduced.nonTextOps).toEqual(normal.nonTextOps);
        expect(textPolicyViolations(reduced.textRecords)).toEqual([]);
        for (const label of SCENE_TERMINAL_LABELS[sceneId] ?? []) {
          expect(hasLabel(reduced.texts, label), `${sceneId} reduced 缺少「${label}」`).toBe(true);
        }
      });

      it('t=0 与幕内中段可安全绘制且文字规则通过', () => {
        for (const t of [0, duration * 0.5]) {
          const probe = probeAt(sceneId, t);
          expect(probe.nonTextDigest.length, `${sceneId} t=${t}`).toBeGreaterThan(0);
          expect(textPolicyViolations(probe.textRecords), `${sceneId} t=${t}`).toEqual([]);
          for (const record of probe.textRecords) {
            expect(record.text, `${sceneId} t=${t} 不应截断`).not.toContain('…');
          }
        }
      });
    });
  }

  it('transformer-block：Add & Norm 出现两次、两个 ⊕ 相加节点、两条残差旁路', () => {
    const probe = probeAt('transformer-block', 10);
    expect(countLabel(probe.texts, 'Add & Norm')).toBeGreaterThanOrEqual(2);
    expect(countLabel(probe.texts, '⊕')).toBeGreaterThanOrEqual(2);
  });

  it('output-head：全部非文本绘制位于舞台安全区内（顶部 10 维向量条不被裁切）', () => {
    for (const t of [0, 2.25, 5.4, 9]) {
      const probe = probeAt('output-head', t);
      expect(nonTextBoundsViolations(probe.nonTextOps), `output-head t=${t}`).toEqual([]);
    }
  });

  it('transformer-block：两条残差旁路按字幕节拍出现（旁路 1 ≥2.4s，旁路 2 ≥5.0s）', () => {
    const lane1 = (probe: MechanismFrameProbe): boolean =>
      probe.textRecords.some((record) => record.text === '旁路' && Math.abs(record.y - 590) < 1 && record.alpha > 0.02);
    const lane2 = (probe: MechanismFrameProbe): boolean =>
      probe.textRecords.some((record) => record.text === '旁路' && Math.abs(record.y - 360) < 1 && record.alpha > 0.02);
    expect(lane1(probeAt('transformer-block', 2.3))).toBe(false);
    expect(lane1(probeAt('transformer-block', 2.5))).toBe(true);
    expect(lane2(probeAt('transformer-block', 4.5))).toBe(false);
    expect(lane2(probeAt('transformer-block', 5.1))).toBe(true);
  });

  it('input-layer / overview：词元与结果向量条随场景推进显现', () => {
    const early = probeAt('input-layer', 9 * 0.25);
    const end = probeAt('input-layer', 9);
    expect(nonTextOpSummary(end.nonTextOps).count).toBeGreaterThan(
      nonTextOpSummary(early.nonTextOps).count,
    );
    const overviewEnd = probeAt('overview', 9);
    for (const token of ['猫', '追', '狗']) {
      expect(hasLabel(overviewEnd.texts, token), `overview 缺少词元 ${token}`).toBe(true);
    }
    // 输入词元「猫」与最终选出的下一个「猫」共两次出现。
    expect(countLabel(overviewEnd.texts, '猫')).toBeGreaterThanOrEqual(2);
  });
});

describe('第 03 集 Transformer 架构：静态约束与搜索', () => {
  it('源码不含随机/墙钟/网络/存储/定时器/rAF 与旧四幕模板标记', () => {
    expect(forbiddenApiViolations(SOURCE)).toEqual([]);
    const legacy = [
      /CONCEPT_SCENE_IDS/,
      /CONCEPT_SCENE_DURATIONS/,
      /CONCEPT_TOTAL_DURATION/,
      /\bConceptTone\b/,
      /\bConceptStep\b/,
      /\bConceptEpisodeScript\b/,
      /['"](?:hook|breakdown|contrast|takeaway)['"]/,
      /\bscript\s*:/,
    ];
    for (const pattern of legacy) {
      expect(pattern.test(SOURCE), `命中旧模板标记 ${String(pattern)}`).toBe(false);
    }
    expect(SOURCE).not.toMatch(/from\s+'\.\.\/episodes\//u);
    expect(SOURCE).not.toMatch(/from\s+'\.\/[^']+\.ts'/u);
  });

  it('搜索兼容：Transformer 唯一命中本集，架构/注意力/残差/堆叠/03 均命中', () => {
    expect(filterSeriesEpisodes('Transformer').map((item) => item.id)).toEqual(['transformer']);
    expect(filterSeriesEpisodes('transformer').map((item) => item.id)).toEqual(['transformer']);
    expect(filterSeriesEpisodes('TRANSFORMER').map((item) => item.id)).toEqual(['transformer']);
    expect(filterSeriesEpisodes('Transformer 架构').map((item) => item.id)).toEqual(['transformer']);
    expect(filterSeriesEpisodes('架构').map((item) => item.id)).toContain('transformer');
    expect(filterSeriesEpisodes('注意力').map((item) => item.id)).toContain('transformer');
    expect(filterSeriesEpisodes('残差').map((item) => item.id)).toContain('transformer');
    expect(filterSeriesEpisodes('堆叠').map((item) => item.id)).toContain('transformer');
    expect(filterSeriesEpisodes('03').map((item) => item.id)).toContain('transformer');
  });
});
