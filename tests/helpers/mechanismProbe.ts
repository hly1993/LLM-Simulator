/**
 * 机制画面测试探针：逐景/整帧绘制录制、非文本操作摘要、文字规则与禁止 API 扫描。
 * 供共享测试、各集作者测试、应用篇测试与集成测试复用（只读夹具，不依赖各集最终画面）。
 */
import { createMechanismRenderer } from '../../src/features/animation-series/mechanism/renderer';
import {
  CANVAS_TEXT_MAX_CODEPOINTS,
  STAGE,
} from '../../src/features/animation-series/mechanism/theme';
import { buildConceptTimeline } from '../../src/features/animation-series/timeline';
import type { ConceptSceneData, SeriesEpisode } from '../../src/features/animation-series/types';
import {
  asCanvasContext,
  createMockContext,
  type MockContext2D,
  type MockTextRecord,
} from './canvasMock';

export interface MechanismFrameProbe {
  texts: string[];
  textRecords: MockTextRecord[];
  nonTextOps: string[];
  nonTextDigest: string;
}

function toProbe(ctx: MockContext2D): MechanismFrameProbe {
  const texts = [...ctx.__texts];
  const textRecords = ctx.__textRecords.map((record) => ({ ...record }));
  const nonTextOps = [...ctx.__nonTextOps];
  return { texts, textRecords, nonTextOps, nonTextDigest: nonTextDigest(nonTextOps) };
}

/**
 * 直接调用 episode.drawScene（不带 chrome/背景），用于逐景内容/文字规则/时间变化检查。
 * `scene` 取自 buildConceptTimeline(episode).scenes[i]（含 number）；sceneIndex 缺省按该 scene 在 episode.scenes 的下标。
 */
export function probeSceneDraw(
  episode: SeriesEpisode,
  scene: ConceptSceneData,
  t: number,
  options: { reduced?: boolean; sceneIndex?: number } = {},
): MechanismFrameProbe {
  const ctx = createMockContext();
  let sceneIndex = options.sceneIndex;
  if (sceneIndex === undefined) {
    const found = episode.scenes.findIndex((item) => item.id === scene.id);
    sceneIndex = found >= 0 ? found : 0;
  }
  episode.drawScene(asCanvasContext(ctx), {
    scene,
    sceneIndex,
    sceneCount: episode.scenes.length,
    t,
    duration: scene.duration,
    reduced: Boolean(options.reduced),
  });
  return toProbe(ctx);
}

/** 通过 createMechanismRenderer 绘制整帧（含 chrome），用于 chrome/整帧/暂停提示检查。 */
export function probeMechanismFrame(
  episode: SeriesEpisode,
  sceneIndex: number,
  t: number,
  options: { reduced?: boolean; showPauseHint?: boolean } = {},
): MechanismFrameProbe {
  const timeline = buildConceptTimeline(episode);
  const raw = Number.isFinite(sceneIndex) ? Math.trunc(sceneIndex) : 0;
  const index = Math.min(Math.max(raw, 0), Math.max(timeline.scenes.length - 1, 0));
  const scene = timeline.scenes[index];
  const renderer = createMechanismRenderer(episode, timeline);
  const ctx = createMockContext();
  renderer.drawFrame(asCanvasContext(ctx), {
    sceneId: scene?.id ?? '',
    sceneIndex: index,
    t,
    reduced: Boolean(options.reduced),
    showPauseHint: Boolean(options.showPauseHint),
  });
  return toProbe(ctx);
}

/** 非文本操作序列的确定性摘要（长度 + FNV-1a 32 位哈希）。 */
export function nonTextDigest(ops: readonly string[]): string {
  let hash = 0x811c9dc5;
  for (const op of ops) {
    for (let i = 0; i < op.length; i += 1) {
      hash ^= op.charCodeAt(i);
      hash = Math.imul(hash, 0x01000193) >>> 0;
    }
    hash ^= 10;
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return `${ops.length}:${hash.toString(16).padStart(8, '0')}`;
}

function textLeftOf(record: MockTextRecord): number {
  if (record.align === 'center') return record.x - record.width / 2;
  if (record.align === 'right' || record.align === 'end') return record.x - record.width;
  return record.x;
}

/**
 * 返回违规描述列表（空数组=通过）：单行、≤20 code point、不含 。！？；\n、无 …、字号≥16、锚点与整体宽度在安全区。
 * 可传 allowTexts 跳过 chrome 固定文案（整帧检查时使用）。
 */
export function textPolicyViolations(
  records: readonly MockTextRecord[],
  options: { allowTexts?: readonly string[] } = {},
): string[] {
  const allow = new Set(options.allowTexts ?? []);
  const violations: string[] = [];
  for (const record of records) {
    const raw = String(record.text);
    const trimmed = raw.trim();
    if (trimmed.length === 0) continue;
    if (allow.has(raw) || allow.has(trimmed)) continue;
    const label = `“${trimmed}”`;
    const count = Array.from(trimmed).length;
    if (count > CANVAS_TEXT_MAX_CODEPOINTS) {
      violations.push(`${label} 超过 ${CANVAS_TEXT_MAX_CODEPOINTS} code point（${count}）`);
    }
    if (/[。！？；\n\r]/u.test(raw)) {
      violations.push(`${label} 含句级标点或换行`);
    }
    if (raw.includes('…')) {
      violations.push(`${label} 含截断省略号`);
    }
    if (!(record.fontSize >= 16)) {
      violations.push(`${label} 字号小于 16（${record.fontSize}）`);
    }
    const left = textLeftOf(record);
    const right = left + record.width;
    if (record.x < STAGE.x - 1e-6 || record.x > STAGE.right + 1e-6) {
      violations.push(`${label} 锚点 x=${record.x.toFixed(2)} 超出安全区`);
    }
    if (record.y < STAGE.y - 1e-6 || record.y > STAGE.bottom + 1e-6) {
      violations.push(`${label} 锚点 y=${record.y.toFixed(2)} 超出安全区`);
    }
    if (left < STAGE.x - 1e-6 || right > STAGE.right + 1e-6) {
      violations.push(`${label} 整体宽度 [${left.toFixed(2)}, ${right.toFixed(2)}] 超出安全区`);
    }
  }
  return violations;
}

/** 返回源码中禁止 API 的命中列表；mode='episode'（默认）禁止 rAF。 */
export function forbiddenApiViolations(
  source: string,
  options: { allowRaf?: boolean } = {},
): string[] {
  const checks: Array<[string, RegExp]> = [
    ['Math.random', /Math\s*\.\s*random\b/],
    ['Date.now', /Date\s*\.\s*now\b/],
    ['new Date(', /new\s+Date\s*\(/],
    ['performance.now', /performance\s*\.\s*now\b/],
    ['fetch', /\bfetch\s*\(/],
    ['XMLHttpRequest', /\bXMLHttpRequest\b/],
    ['localStorage', /\blocalStorage\b/],
    ['sessionStorage', /\bsessionStorage\b/],
    ['setTimeout', /\bsetTimeout\s*\(/],
    ['setInterval', /\bsetInterval\s*\(/],
    ['WebSocket', /\bWebSocket\b/],
  ];
  if (!options.allowRaf) {
    checks.push(['requestAnimationFrame', /\brequestAnimationFrame\s*\(/]);
    checks.push(['cancelAnimationFrame', /\bcancelAnimationFrame\s*\(/]);
  }
  return checks.filter(([, pattern]) => pattern.test(source)).map(([name]) => name);
}

/** 非文本操作分类计数（至少 3 类）与最小 20 条断言辅助。 */
export function nonTextOpSummary(ops: readonly string[]): { count: number; kinds: string[] } {
  const kinds: string[] = [];
  for (const op of ops) {
    const kind = op.split(':')[0] ?? op;
    if (kind.length > 0 && !kinds.includes(kind)) kinds.push(kind);
  }
  return { count: ops.length, kinds };
}
