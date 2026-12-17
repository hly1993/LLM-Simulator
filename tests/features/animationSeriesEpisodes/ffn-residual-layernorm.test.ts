import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cwd } from 'node:process';
import { describe, expect, it } from 'vitest';
import shim from '../../../src/features/animation-series/episodes/ffn-residual-layernorm';
import episode from '../../../src/features/animation-series/mechanism/episodes/ffn-residual-layernorm';
import { SERIES_EPISODES } from '../../../src/features/animation-series/episodes';
import { filterSeriesEpisodes } from '../../../src/features/animation-series/search';
import { buildConceptTimeline, validateMechanismEpisode } from '../../../src/features/animation-series/timeline';
import {
  forbiddenApiViolations,
  nonTextOpSummary,
  probeSceneDraw,
  textPolicyViolations,
} from '../../helpers/mechanismProbe';

const EXPECTED_SCENES: ReadonlyArray<[string, string, string, number, string]> = [
  ['enter-sublayer', '进入子层', '进入', 8, 'enter-sublayer'],
  ['layernorm-dist', 'LayerNorm', '归一化', 10, 'layernorm-dist'],
  ['ffn-expand', 'FFN 展宽收缩', 'FFN', 9, 'ffn-expand'],
  ['residual-merge', '残差汇合', '残差汇合', 9, 'residual-merge'],
  ['stability-compare', '有无稳定器', '对比', 9, 'stability-compare'],
  ['wrap-up', '收束', '收束', 7, 'wrap-up'],
];

const SOURCE = readFileSync(
  join(cwd(), 'src', 'features', 'animation-series', 'mechanism', 'episodes', 'ffn-residual-layernorm.ts'),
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

const SCENE_TERMINAL_LABELS: Record<string, readonly string[]> = {
  'enter-sublayer': ['x', 'Attention', '自注意力', 'Attn(x)', '旁路', '+'],
  'layernorm-dist': ['x', 'LN(x)', 'LayerNorm', 'μ', 'σ'],
  'ffn-expand': ['x', 'FFN', 'y', '展宽', '收缩'],
  'residual-merge': ['x', 'FFN', 'MLP', '旁路', '⊕', 'LN', 'LayerNorm', 'y', '下一层'],
  'stability-compare': [
    '无残差',
    '无 LayerNorm',
    '有残差+LN',
    '衰减',
    '范围',
    '漂出',
    '稳定',
    'L1',
    'L5',
    'μ',
  ],
  'wrap-up': ['x', 'Attn', 'LN', 'FFN', '⊕', '旁路', 'y'],
};

const REQUIRED_TERMS = [
  '子层',
  'Attention',
  'LayerNorm',
  '均值',
  '方差',
  '展宽',
  '收缩',
  '激活',
  '残差',
  '旁路',
  '⊕',
  '相加',
  '稳定',
  '对比',
  'FFN',
  'LN',
  'Attn',
];

describe('第 06 集 前馈·残差·层归一化：元数据锁定', () => {
  it('元数据沿用旧值，duration 为 52，注册表第 6 项即本集', () => {
    expect(episode.order).toBe(6);
    expect(episode.id).toBe('ffn-residual-layernorm');
    expect(episode.duration).toBe(52);
    expect(episode.title).toBe('前馈网络、残差与层归一化：每层的加工与稳定器');
    expect(episode.short).toBe('前馈与残差');
    expect(episode.conceptTag).toBe('前馈网络 · 残差 · LayerNorm');
    expect(episode.tagline).toBe('FFN 加工每个位置，残差与 LayerNorm 让深层网络稳得住。');
    expect([...episode.keywords]).toEqual([
      '前馈网络',
      'FFN',
      'MLP',
      '残差',
      'Residual',
      '层归一化',
      'LayerNorm',
      '归一化',
      '稳定训练',
    ]);
    expect(SERIES_EPISODES[5]).toBe(episode);
    expect(shim).toBe(episode);
    expect(SERIES_EPISODES.filter((item) => item.id === 'ffn-residual-layernorm')).toHaveLength(1);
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

describe('第 06 集 前馈·残差·层归一化：场景表与时间线', () => {
  it('6 镜 52s，场景表逐项等于契约 §5 锁定值', () => {
    expect(episode.scenes).toHaveLength(6);
    expect(
      episode.scenes.map((scene) => [scene.id, scene.title, scene.short, scene.duration, scene.visual]),
    ).toEqual(EXPECTED_SCENES.map((row) => [...row]));
    expect(episode.scenes.reduce((sum, scene) => sum + scene.duration, 0)).toBe(52);
    expect(episode.duration).toBe(52);
  });

  it('validateMechanismEpisode 返回空数组；时间线 totalDuration 为 52、number 为 1..6、两次构建深相等', () => {
    expect(validateMechanismEpisode(episode)).toEqual([]);
    const timeline = buildConceptTimeline(episode);
    expect(timeline.episodeId).toBe('ffn-residual-layernorm');
    expect(timeline.order).toBe(6);
    expect(timeline.title).toBe(episode.title);
    expect(timeline.short).toBe(episode.short);
    expect(timeline.conceptTag).toBe(episode.conceptTag);
    expect(timeline.totalDuration).toBe(52);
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

describe('第 06 集 前馈·残差·层归一化：逐景机制画面', () => {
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

  it('enter-sublayer / residual-merge / wrap-up：⊕ 相加节点与残差旁路短标签出现', () => {
    const merge = probeAt('residual-merge', 9);
    expect(countLabel(merge.texts, '⊕')).toBeGreaterThanOrEqual(1);
    expect(hasLabel(merge.texts, '旁路')).toBe(true);
    const wrap = probeAt('wrap-up', 7);
    expect(countLabel(wrap.texts, '⊕')).toBeGreaterThanOrEqual(2);
    expect(countLabel(wrap.texts, 'LN')).toBeGreaterThanOrEqual(2);
    expect(countLabel(wrap.texts, '旁路')).toBeGreaterThanOrEqual(2);
  });

  it('layernorm-dist：分布柱与 μ/σ 指针在归一化后变化（终态与中段不同）', () => {
    const mid = probeAt('layernorm-dist', 10 * 0.65);
    const end = probeAt('layernorm-dist', 10);
    expect(mid.nonTextDigest).not.toBe(end.nonTextDigest);
    expect(hasLabel(end.texts, 'μ')).toBe(true);
    expect(hasLabel(end.texts, 'σ')).toBe(true);
  });

  it('stability-compare：三个对比面板与衰减/漂出/稳定短标签在终态同时存在', () => {
    const end = probeAt('stability-compare', 9);
    for (const label of ['无残差', '无 LayerNorm', '有残差+LN', '衰减', '漂出', '稳定']) {
      expect(hasLabel(end.texts, label), `缺少「${label}」`).toBe(true);
    }
  });
});

describe('第 06 集 前馈·残差·层归一化：静态约束与搜索', () => {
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

  it('搜索兼容：残差/LayerNorm/FFN/层归一化/Residual/FFN LayerNorm 命中本集', () => {
    expect(filterSeriesEpisodes('残差').map((item) => item.id)).toContain('ffn-residual-layernorm');
    expect(filterSeriesEpisodes('LayerNorm').map((item) => item.id)).toContain(
      'ffn-residual-layernorm',
    );
    expect(filterSeriesEpisodes('FFN').map((item) => item.id)).toContain('ffn-residual-layernorm');
    expect(filterSeriesEpisodes('层归一化').map((item) => item.id)).toContain(
      'ffn-residual-layernorm',
    );
    expect(filterSeriesEpisodes('Residual').map((item) => item.id)).toContain(
      'ffn-residual-layernorm',
    );
    expect(filterSeriesEpisodes('FFN LayerNorm').map((item) => item.id)).toContain(
      'ffn-residual-layernorm',
    );
  });
});
