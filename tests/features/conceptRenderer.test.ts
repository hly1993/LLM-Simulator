import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cwd } from 'node:process';
import { describe, expect, it } from 'vitest';
import { createConceptRenderer } from '../../src/features/animation-series/conceptRenderer';
import { SERIES_EPISODES } from '../../src/features/animation-series/episodes';
import { buildConceptTimeline } from '../../src/features/animation-series/timeline';
import type {
  ConceptSceneId,
  ConceptTimeline,
  SeriesEpisode,
} from '../../src/features/animation-series/types';
import { asCanvasContext, createMockContext } from '../helpers/canvasMock';

function draw(
  timeline: ConceptTimeline,
  sceneId: ConceptSceneId,
  t: number,
  options: { reduced?: boolean; showPauseHint?: boolean } = {},
): string[] {
  const renderer = createConceptRenderer(timeline);
  const ctx = createMockContext();
  const sceneIndex = timeline.scenes.findIndex((scene) => scene.id === sceneId);
  renderer.drawFrame(asCanvasContext(ctx), {
    sceneId,
    sceneIndex,
    t,
    reduced: Boolean(options.reduced),
    showPauseHint: options.showPauseHint,
  });
  return ctx.__texts;
}

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

const SAFE_LEFT = 80;
const SAFE_RIGHT = 1520;

interface RecordedText {
  text: string;
  x: number;
  y: number;
  align: string;
  size: number;
  width: number;
  left: number;
  right: number;
}

/** 在 mock context 上记录每次 fillText 的文本、字号、测量宽度、绘制位置与对齐方式。 */
function createRecordingContext(): { ctx: CanvasRenderingContext2D; records: RecordedText[] } {
  const mock = createMockContext();
  const records: RecordedText[] = [];
  const originalFillText = mock.fillText;
  mock.fillText = (text: string, x?: number, y?: number): void => {
    const drawX = x ?? 0;
    const drawY = y ?? 0;
    const sizeMatch = /(\d+(?:\.\d+)?)px/u.exec(mock.font);
    const size = sizeMatch && sizeMatch[1] ? Number(sizeMatch[1]) : 0;
    const width = mock.measureText(String(text)).width;
    const align = mock.textAlign;
    const left =
      align === 'center'
        ? drawX - width / 2
        : align === 'right' || align === 'end'
          ? drawX - width
          : drawX;
    records.push({
      text: String(text),
      x: drawX,
      y: drawY,
      align,
      size,
      width,
      left,
      right: left + width,
    });
    originalFillText(text, drawX, drawY);
  };
  return { ctx: asCanvasContext(mock), records };
}

const LONG_SEGMENT = '位置编码与注意力机制 Positional Encoding Attention ';
const longText = (marker: string): string => `${marker}${LONG_SEGMENT.repeat(8)}`;

const longEpisode: SeriesEpisode = {
  order: 5,
  id: 'positional-encoding',
  title: longText('LONGEPISODETITLE-'),
  short: '超长夹具短标签',
  conceptTag: longText('LONGCONCEPT-'),
  tagline: '长文本夹具简介',
  keywords: ['夹具', '长文本'],
  duration: 30,
  script: {
    hook: {
      kicker: longText('LONGKICKER-'),
      title: longText('LONGTITLE-'),
      question: longText('LONGQUESTION-'),
      tags: [longText('LONGTAG0-'), longText('LONGTAG1-')],
    },
    breakdown: {
      title: longText('LONGBREAKTITLE-'),
      steps: [
        { label: longText('LONGSTEP0-'), detail: longText('LONGDETAIL0-'), tone: 'attention' },
        { label: longText('LONGSTEP1-'), detail: longText('LONGDETAIL1-'), tone: 'text' },
        { label: longText('LONGSTEP2-'), detail: longText('LONGDETAIL2-'), tone: 'value' },
      ],
    },
    contrast: {
      title: longText('LONGCONTRASTTITLE-'),
      badLabel: longText('LONGBADLABEL-'),
      badItems: [longText('LONGBADITEM0-'), longText('LONGBADITEM1-')],
      goodLabel: longText('LONGGOODLABEL-'),
      goodItems: [longText('LONGGOODITEM0-'), longText('LONGGOODITEM1-')],
    },
    takeaway: {
      title: longText('LONGTAKETITLE-'),
      line: longText('LONGLINE-'),
      bullets: [longText('LONGBULLET0-'), longText('LONGBULLET1-'), longText('LONGBULLET2-')],
      conceptTag: longText('LONGTAKECONCEPT-'),
      callout: longText('LONGCALLOUT-'),
    },
  },
};

describe('createConceptRenderer：7 集 × 4 幕绘制', () => {
  it('每集每幕在 [0, duration/2, duration] 及 reduced 下绘制不抛错', () => {
    for (const episode of SERIES_EPISODES) {
      const timeline = buildConceptTimeline(episode);
      const renderer = createConceptRenderer(timeline);
      expect(() => {
        timeline.scenes.forEach((scene, sceneIndex) => {
          for (const t of [0, scene.duration / 2, scene.duration]) {
            for (const reduced of [false, true]) {
              renderer.drawFrame(asCanvasContext(createMockContext()), {
                sceneId: scene.id,
                sceneIndex,
                t,
                reduced,
              });
            }
          }
        });
      }).not.toThrow();
    }
  });

  it('终态文本含顶部集数/概念标签/幕指示/底部教学声明与各幕关键字段', () => {
    for (const episode of SERIES_EPISODES) {
      const timeline = buildConceptTimeline(episode);
      const script = episode.script;
      for (const scene of timeline.scenes) {
        const texts = draw(timeline, scene.id, scene.duration);
        const all = texts.join('\n');
        expect(texts).toContain(`LLM 基础概念 · ${pad2(episode.order)} / 07`);
        expect(texts).toContain(episode.conceptTag);
        expect(texts).toContain(scene.title);
        expect(texts).toContain(`${pad2(scene.number)} / 04 · ${scene.short}`);
        expect(all).toContain('教学示意 · 非真实模型参数 · 每个短片只讲一个概念');
        if (scene.id === 'hook') {
          expect(texts).toContain(script.hook.kicker);
          expect(texts).toContain(script.hook.question);
          expect(texts).toContain(script.hook.tags[0]);
          expect(texts).toContain(script.hook.tags[1]);
        } else if (scene.id === 'breakdown') {
          for (const step of script.breakdown.steps) {
            expect(texts).toContain(step.label);
            expect(texts).toContain(step.detail);
          }
        } else if (scene.id === 'contrast') {
          expect(texts).toContain(script.contrast.badLabel);
          expect(texts).toContain(script.contrast.goodLabel);
          for (const item of script.contrast.badItems) {
            expect(texts).toContain(item);
          }
          for (const item of script.contrast.goodItems) {
            expect(texts).toContain(item);
          }
        } else {
          const takeaway = script.takeaway;
          expect(texts).toContain(takeaway.line);
          for (const bullet of takeaway.bullets) {
            expect(texts).toContain(bullet);
          }
          expect(texts).toContain(takeaway.callout);
          expect(texts.filter((text) => text === episode.conceptTag).length).toBeGreaterThanOrEqual(2);
        }
      }
    }
  });

  it('暂停提示只在 showPauseHint 为真时绘制', () => {
    const timeline = buildConceptTimeline(SERIES_EPISODES[0]);
    const withHint = draw(timeline, 'hook', 0, { showPauseHint: true });
    expect(withHint).toContain('已暂停 · 按空格或点播放继续');
    const without = draw(timeline, 'hook', 0);
    expect(without).not.toContain('已暂停 · 按空格或点播放继续');
    expect(without.join('\n')).not.toContain('已暂停');
    const reduced = draw(timeline, 'hook', 6, { reduced: true, showPauseHint: false });
    expect(reduced.join('\n')).not.toContain('已暂停');
    const hintedAtEnd = draw(timeline, 'hook', 6, { showPauseHint: true });
    expect(hintedAtEnd).toContain('已暂停 · 按空格或点播放继续');
  });

  it('reduced 终态与普通终态文本一致；同一输入重复绘制确定性', () => {
    for (const episode of SERIES_EPISODES) {
      const timeline = buildConceptTimeline(episode);
      for (const scene of timeline.scenes) {
        const normal = draw(timeline, scene.id, scene.duration);
        const reduced = draw(timeline, scene.id, scene.duration, { reduced: true });
        expect(reduced).toEqual(normal);
        expect(draw(timeline, scene.id, scene.duration)).toEqual(normal);
        const mid = draw(timeline, scene.id, scene.duration / 2);
        expect(draw(timeline, scene.id, scene.duration / 2)).toEqual(mid);
      }
    }
  });

  it('不同幕的时间线内容不同时绘制文本随之变化（不硬编码具体剧集文案）', () => {
    const original = buildConceptTimeline(SERIES_EPISODES[0]);
    const custom: ConceptTimeline = {
      ...original,
      episodeId: SERIES_EPISODES[1].id,
      order: 2,
      conceptTag: '自定义概念标签',
      scenes: [
        {
          ...original.scenes[0],
          title: '自定义引入标题',
          captions: [
            { from: 0, to: 2.5, text: '#09 · 自定义：自定义核心问题？', hot: true },
            { from: 2.5, to: 4.5, text: '本集只讲一个概念：自定义概念标签。' },
            { from: 4.5, to: 6, text: '关键词：标签一 / 标签二。' },
          ],
          summary: '自定义摘要',
        },
        original.scenes[1],
        original.scenes[2],
        original.scenes[3],
      ],
    };
    const all = draw(custom, 'hook', 6).join('\n');
    expect(all).toContain('LLM 基础概念 · 02 / 07');
    expect(all).toContain('自定义概念标签');
    expect(all).toContain('自定义引入标题');
    expect(all).toContain('#09 · 自定义');
    expect(all).toContain('自定义核心问题？');
    expect(all).toContain('标签一 / 标签二');
    expect(all).not.toContain('自定义摘要');
  });

  it('t 越界/非法按 [0, duration] 处理且不抛错', () => {
    const timeline = buildConceptTimeline(SERIES_EPISODES[0]);
    expect(() => draw(timeline, 'hook', -5)).not.toThrow();
    expect(() => draw(timeline, 'hook', 999)).not.toThrow();
    expect(() => draw(timeline, 'hook', Number.NaN)).not.toThrow();
    expect(draw(timeline, 'hook', 999)).toEqual(draw(timeline, 'hook', 6));
    expect(draw(timeline, 'hook', -5)).toEqual(draw(timeline, 'hook', 0));
    expect(draw(timeline, 'hook', Number.NaN)).toEqual(draw(timeline, 'hook', 0));
  });

  it('固定 7 集数据不触发截断：所有文本完整绘制且位于安全区 [80,1520]', () => {
    for (const episode of SERIES_EPISODES) {
      const timeline = buildConceptTimeline(episode);
      const renderer = createConceptRenderer(timeline);
      for (const scene of timeline.scenes) {
        const sceneIndex = timeline.scenes.findIndex((item) => item.id === scene.id);
        const recording = createRecordingContext();
        expect(() => {
          renderer.drawFrame(recording.ctx, {
            sceneId: scene.id,
            sceneIndex,
            t: scene.duration,
            reduced: false,
          });
        }).not.toThrow();
        expect(recording.records.length).toBeGreaterThan(0);
        for (const record of recording.records) {
          expect(record.text, `${episode.id}/${scene.id} 不应截断`).not.toContain('…');
          expect(record.text).not.toContain('\n');
          expect(record.left).toBeGreaterThanOrEqual(SAFE_LEFT - 1e-6);
          expect(record.right).toBeLessThanOrEqual(SAFE_RIGHT + 1e-6);
        }
      }
    }
  });

  it('长文本夹具：4 幕单行不换行、缩到最小字号仍超宽时截断加 …、所有文本不越出 [80,1520]', () => {
    const timeline = buildConceptTimeline(longEpisode);
    const renderer = createConceptRenderer(timeline);
    const allRecords: RecordedText[] = [];
    for (const scene of timeline.scenes) {
      const sceneIndex = timeline.scenes.findIndex((item) => item.id === scene.id);
      const recording = createRecordingContext();
      expect(() => {
        renderer.drawFrame(recording.ctx, {
          sceneId: scene.id,
          sceneIndex,
          t: scene.duration,
          reduced: false,
        });
      }).not.toThrow();
      expect(recording.records.length).toBeGreaterThan(0);
      for (const record of recording.records) {
        expect(record.text, `${scene.id} 单行绘制不应包含换行`).not.toContain('\n');
        expect(Number.isFinite(record.width)).toBe(true);
        expect(record.width).toBeGreaterThanOrEqual(0);
        expect(record.left, `${scene.id} 左越界: ${record.text}`).toBeGreaterThanOrEqual(
          SAFE_LEFT - 1e-6,
        );
        expect(record.right, `${scene.id} 右越界: ${record.text}`).toBeLessThanOrEqual(
          SAFE_RIGHT + 1e-6,
        );
      }
      allRecords.push(...recording.records);
    }

    // 至少一段在最小字号仍超宽后按可用宽度截断并追加 …。
    const truncated = allRecords.filter((record) => record.text.endsWith('…'));
    expect(truncated.length).toBeGreaterThan(0);

    // 不折行：长字段各自只绘制一次（单次 fillText），截断后仍以 … 结尾，不拆成多行。
    const singleLineMarkers = [
      'LONGKICKER-',
      'LONGQUESTION-',
      'LONGDETAIL0-',
      'LONGBADLABEL-',
      'LONGBADITEM0-',
      'LONGLINE-',
      'LONGBULLET0-',
      'LONGCALLOUT-',
    ];
    for (const marker of singleLineMarkers) {
      const matched = allRecords.filter((record) => record.text.startsWith(marker));
      expect(matched, `${marker} 应单行绘制一次`).toHaveLength(1);
      expect(matched[0]?.text.endsWith('…'), `${marker} 应被截断并以 … 结尾`).toBe(true);
    }

    // 最小字号行为：问题缩到 28、步骤详情/对比条目/呼应缩到 16、关键句缩到 32 后仍超宽，截断加 …。
    const question = allRecords.find((record) => record.text.startsWith('LONGQUESTION-'));
    expect(question).toMatchObject({ size: 28 });
    expect(question?.text.endsWith('…')).toBe(true);
    expect(question?.text.length).toBeLessThan(longEpisode.script.hook.question.length);
    expect(allRecords.some((record) => record.text.includes(longEpisode.script.hook.question))).toBe(
      false,
    );
    expect(question?.right).toBeLessThanOrEqual(SAFE_RIGHT + 1e-6);

    const detail = allRecords.find((record) => record.text.startsWith('LONGDETAIL0-'));
    expect(detail).toMatchObject({ size: 16 });
    expect(detail?.text.endsWith('…')).toBe(true);

    const item = allRecords.find((record) => record.text.startsWith('LONGBADITEM0-'));
    expect(item).toMatchObject({ size: 16 });
    expect(item?.text.endsWith('…')).toBe(true);

    const line = allRecords.find((record) => record.text.startsWith('LONGLINE-'));
    expect(line).toMatchObject({ size: 32 });
    expect(line?.text.endsWith('…')).toBe(true);

    const callout = allRecords.find((record) => record.text.startsWith('LONGCALLOUT-'));
    expect(callout).toMatchObject({ size: 16 });
    expect(callout?.text.endsWith('…')).toBe(true);
  });
});

describe('动画系列模块静态约束', () => {
  it('不含随机/墙钟/本地存储/网络调用', () => {
    function collectFiles(dir: string): string[] {
      const out: string[] = [];
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const full = join(dir, entry.name);
        if (entry.isDirectory()) out.push(...collectFiles(full));
        else if (entry.name.endsWith('.ts') || entry.name.endsWith('.tsx')) out.push(full);
      }
      return out;
    }
    const root = join(cwd(), 'src', 'features', 'animation-series');
    const files = collectFiles(root);
    expect(files.length).toBeGreaterThanOrEqual(13);
    const forbidden = [
      'Math.random',
      'Date.now',
      'new Date(',
      'localStorage',
      'sessionStorage',
      'fetch(',
      'XMLHttpRequest',
      'WebSocket',
    ];
    for (const file of files) {
      const source = readFileSync(file, 'utf8');
      for (const token of forbidden) {
        expect(source.includes(token), `${file} 不应包含 ${token}`).toBe(false);
      }
    }
  });
});
