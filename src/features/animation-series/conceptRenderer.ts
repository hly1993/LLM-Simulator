import { SERIES_EPISODES } from './episodes';
import type {
  ConceptSceneData,
  ConceptSceneId,
  ConceptTimeline,
  ConceptTone,
} from './types';

export interface ConceptRenderFrameOptions {
  sceneId: ConceptSceneId;
  sceneIndex: number; // 0..3
  t: number; // 秒，[0, scene.duration]
  reduced: boolean;
  showPauseHint?: boolean;
}

export interface ConceptRenderer {
  /** 在已设置为 1600×900 逻辑坐标变换的 ctx 上绘制一帧。 */
  drawFrame(ctx: CanvasRenderingContext2D, options: ConceptRenderFrameOptions): void;
}

const W = 1600;
const H = 900;
const SAFE_X = 80;
const RIGHT_X = W - SAFE_X;
const FONT =
  '"Cascadia Mono", "JetBrains Mono", "IBM Plex Mono", Consolas, ui-monospace, SFMono-Regular, Menlo, "Noto Sans Mono CJK SC", "Microsoft YaHei", monospace';

const COLOR = {
  bg: '#0a0f1c',
  panel: '#0e1526',
  panel2: '#121b30',
  grid: '#16213a',
  line: '#1e2c4a',
  lineSoft: '#16223a',
  text: '#d7e3f4',
  textDim: '#8598b8',
  textFaint: '#56657f',
  attention: '#f5a43c',
  output: '#46d6e4',
  context: '#a98bfa',
  risk: '#ff5c57',
  trust: '#63d6a4',
} as const;

/** 步骤 tone → 既有语义色（neutral/text/attention/output/value）。 */
const TONE_COLOR: Record<ConceptTone, string> = {
  neutral: COLOR.textDim,
  text: COLOR.context,
  attention: COLOR.attention,
  output: COLOR.output,
  value: COLOR.trust,
};

const FALLBACK_TONES: [ConceptTone, ConceptTone, ConceptTone] = ['neutral', 'text', 'attention'];

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

function clamp(value: number, lo: number, hi: number): number {
  if (value < lo) return lo;
  if (value > hi) return hi;
  return value;
}

function easeOutCubic(p: number): number {
  const q = 1 - clamp(p, 0, 1);
  return 1 - q * q * q;
}

/** 淡入窗口 [start, start + duration)，之后保持 1。 */
function fade(t: number, start: number, duration: number): number {
  return easeOutCubic(clamp((t - start) / duration, 0, 1));
}

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const raw = hex.replace('#', '');
  const value = parseInt(raw, 16);
  return { r: (value >> 16) & 255, g: (value >> 8) & 255, b: value & 255 };
}

function withAlpha(hex: string, alpha: number): string {
  const { r, g, b } = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${clamp(alpha, 0, 1).toFixed(4)})`;
}

function setFont(ctx: CanvasRenderingContext2D, size: number, weight: number): void {
  ctx.font = `${weight} ${size}px ${FONT}`;
}

function measureWidth(ctx: CanvasRenderingContext2D, text: string, size: number, weight: number): number {
  ctx.save();
  setFont(ctx, size, weight);
  const width = ctx.measureText(text).width;
  ctx.restore();
  return width;
}

const ELLIPSIS = '…';

interface FittedLine {
  text: string;
  size: number;
  width: number;
}

/**
 * 单行安全区适配：超宽时在 [minSize, startSize] 内逐级缩小字号；
 * 缩到最小字号仍超宽时按可用宽度截断并追加 `…`（含 `…` 的测量宽度不超过 maxWidth）。
 * 不换行、不把一段文案拆成多次 fillText；固定 7 集数据不触发截断。
 */
function fitLine(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  startSize: number,
  minSize: number,
  weight: number,
): FittedLine {
  const maxW = Math.max(0, maxWidth);
  const start = Math.max(1, startSize);
  const floor = Math.min(start, Math.max(1, minSize));
  let size = start;
  let width = measureWidth(ctx, text, size, weight);
  while (width > maxW && size > floor) {
    size -= 1;
    width = measureWidth(ctx, text, size, weight);
  }
  if (width <= maxW) {
    return { text, size, width };
  }
  // 最小字号仍超宽：按可用宽度截断并追加省略号（二分查找最长可行前缀）。
  const ellipsisWidth = measureWidth(ctx, ELLIPSIS, size, weight);
  if (ellipsisWidth > maxW) {
    return { text: '', size, width: 0 };
  }
  const chars = Array.from(text);
  let low = 0;
  let high = chars.length;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    const candidate = `${chars.slice(0, mid).join('')}${ELLIPSIS}`;
    if (measureWidth(ctx, candidate, size, weight) <= maxW) low = mid;
    else high = mid - 1;
  }
  let count = low;
  let truncated = `${chars.slice(0, count).join('')}${ELLIPSIS}`;
  let truncatedWidth = measureWidth(ctx, truncated, size, weight);
  while (count > 0 && truncatedWidth > maxW) {
    count -= 1;
    truncated = `${chars.slice(0, count).join('')}${ELLIPSIS}`;
    truncatedWidth = measureWidth(ctx, truncated, size, weight);
  }
  return { text: truncated, size, width: truncatedWidth };
}

/** 按对齐方式计算 x 在安全区 [SAFE_X, RIGHT_X] 内的最大可用文本宽度。 */
function safeAvailableWidth(x: number, align: CanvasTextAlign): number {
  if (align === 'center') return Math.max(0, 2 * Math.min(x - SAFE_X, RIGHT_X - x));
  if (align === 'right' || align === 'end') return Math.max(0, x - SAFE_X);
  return Math.max(0, RIGHT_X - x);
}

interface TextOptions {
  size: number;
  weight?: number;
  color?: string;
  align?: CanvasTextAlign;
  baseline?: CanvasTextBaseline;
  alpha?: number;
  shadow?: string;
}

function drawText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  options: TextOptions,
): void {
  const align = options.align ?? 'left';
  const weight = options.weight ?? 500;
  // 兜底：即使调用方未预先适配，也保证单行文本落在安全区内（缩字号/截断加 …）。
  const fitted = fitLine(
    ctx,
    text,
    safeAvailableWidth(x, align),
    options.size,
    options.size,
    weight,
  );
  if (fitted.text.length === 0 && text.length > 0) return;
  ctx.save();
  setFont(ctx, fitted.size, weight);
  ctx.fillStyle = options.color ?? COLOR.text;
  ctx.textAlign = align;
  ctx.textBaseline = options.baseline ?? 'alphabetic';
  if (options.alpha !== undefined) {
    ctx.globalAlpha = clamp(ctx.globalAlpha * clamp(options.alpha, 0, 1), 0, 1);
  }
  if (options.shadow) {
    ctx.shadowColor = options.shadow;
    ctx.shadowBlur = 14;
  }
  ctx.fillText(fitted.text, x, y);
  ctx.restore();
}

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number,
): void {
  const rr = Math.max(0, Math.min(radius, Math.abs(w) / 2, Math.abs(h) / 2));
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  ctx.lineTo(x + rr, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
  ctx.lineTo(x, y + rr);
  ctx.quadraticCurveTo(x, y, x + rr, y);
  ctx.closePath();
}

function fillRoundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number,
  fill: string | null,
  stroke?: string,
  lineWidth?: number,
): void {
  roundRectPath(ctx, x, y, w, h, radius);
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lineWidth ?? 1;
    ctx.stroke();
  }
}

function withSceneAlpha(ctx: CanvasRenderingContext2D, alpha: number, fn: () => void): void {
  ctx.save();
  ctx.globalAlpha = clamp(ctx.globalAlpha * clamp(alpha, 0, 1), 0, 1);
  fn();
  ctx.restore();
}

/** 按固定模板解析时间线字幕中的结构化关键文本（不依赖剧集脚本对象）。 */
function splitFirst(text: string, separator: string): [string, string] {
  const index = text.indexOf(separator);
  if (index < 0) return [text, ''];
  return [text.slice(0, index), text.slice(index + separator.length)];
}

function splitList(body: string): string[] {
  const trimmed = body.endsWith('。') ? body.slice(0, -1) : body;
  if (trimmed.length === 0) return [];
  return trimmed.split('；');
}

interface HookCopy {
  kicker: string;
  question: string;
  tagsLine: string;
}

function parseHookCopy(scene: ConceptSceneData): HookCopy {
  const first = scene.captions[0]?.text ?? scene.title;
  const [kicker, question] = splitFirst(first, '：');
  return {
    kicker,
    question: question.length > 0 ? question : first,
    tagsLine: scene.captions[2]?.text ?? '',
  };
}

interface BreakdownCopy {
  label: string;
  detail: string;
}

function parseBreakdownCopy(scene: ConceptSceneData): [BreakdownCopy, BreakdownCopy, BreakdownCopy] {
  const rows: BreakdownCopy[] = [];
  for (let i = 0; i < 3; i += 1) {
    const raw = scene.captions[i]?.text ?? '';
    const prefix = `${i + 1}. `;
    const body = raw.startsWith(prefix) ? raw.slice(prefix.length) : raw;
    const [label, detail] = splitFirst(body, '：');
    rows.push({ label, detail });
  }
  return [rows[0] ?? { label: '', detail: '' }, rows[1] ?? { label: '', detail: '' }, rows[2] ?? { label: '', detail: '' }];
}

interface ContrastCopy {
  badLabel: string;
  badItems: string[];
  goodLabel: string;
  goodItems: string[];
}

function parseContrastCopy(scene: ConceptSceneData): ContrastCopy {
  const [badLabel, badBody] = splitFirst(scene.captions[0]?.text ?? '', '：');
  const [goodLabel, goodBody] = splitFirst(scene.captions[1]?.text ?? '', '：');
  return {
    badLabel,
    badItems: splitList(badBody),
    goodLabel,
    goodItems: splitList(goodBody),
  };
}

interface TakeawayCopy {
  line: string;
  bullets: string[];
  callout: string;
}

const BULLETS_PREFIX = '记住三点：';

function parseTakeawayCopy(scene: ConceptSceneData): TakeawayCopy {
  const line = scene.captions[0]?.text ?? '';
  const bulletsText = scene.captions[1]?.text ?? '';
  const bulletsBody = bulletsText.startsWith(BULLETS_PREFIX)
    ? bulletsText.slice(BULLETS_PREFIX.length)
    : bulletsText;
  const callout = scene.captions[2]?.text ?? '';
  return { line, bullets: splitList(bulletsBody), callout };
}

function lookupTones(timeline: ConceptTimeline): [ConceptTone, ConceptTone, ConceptTone] {
  const registered = SERIES_EPISODES.find((episode) => episode.id === timeline.episodeId);
  const steps = registered?.script.breakdown.steps;
  if (!steps) return FALLBACK_TONES;
  return [steps[0].tone, steps[1].tone, steps[2].tone];
}

/**
 * hook 的两个标签在时间线字幕里以 `关键词：tag0 / tag1。` 合并存储；
 * 当时间线与注册表剧集一致时取回两个原始标签分别绘制（不改变 timeline 数据）。
 */
function resolveHookTags(timeline: ConceptTimeline): [string, string] | null {
  const registered = SERIES_EPISODES.find((episode) => episode.id === timeline.episodeId);
  if (!registered) return null;
  const tags = registered.script.hook.tags;
  const expected = `关键词：${tags[0]} / ${tags[1]}。`;
  const hookScene = timeline.scenes.find((scene) => scene.id === 'hook');
  if (hookScene?.captions[2]?.text !== expected) return null;
  return [tags[0], tags[1]];
}

function resolveScene(
  timeline: ConceptTimeline,
  sceneId: ConceptSceneId,
  sceneIndex: number,
): ConceptSceneData {
  const byId = timeline.scenes.find((scene) => scene.id === sceneId);
  if (byId) return byId;
  const index = clamp(Math.trunc(Number.isFinite(sceneIndex) ? sceneIndex : 0), 0, timeline.scenes.length - 1);
  return timeline.scenes[index] ?? timeline.scenes[0];
}

function drawBackground(ctx: CanvasRenderingContext2D, t: number, reduced: boolean): void {
  ctx.fillStyle = COLOR.bg;
  ctx.fillRect(0, 0, W, H);

  // 顶部信息带
  ctx.fillStyle = 'rgba(14, 21, 38, 0.85)';
  ctx.fillRect(0, 0, W, 132);

  // 网格
  ctx.strokeStyle = 'rgba(22, 33, 58, 0.55)';
  ctx.lineWidth = 1;
  for (let x = 0; x <= W; x += 80) {
    ctx.beginPath();
    ctx.moveTo(x + 0.5, 0);
    ctx.lineTo(x + 0.5, H);
    ctx.stroke();
  }
  for (let y = 0; y <= H; y += 80) {
    ctx.beginPath();
    ctx.moveTo(0, y + 0.5);
    ctx.lineTo(W, y + 0.5);
    ctx.stroke();
  }

  // 角落柔光
  const glowA = ctx.createRadialGradient(1380, 110, 0, 1380, 110, 560);
  glowA.addColorStop(0, withAlpha(COLOR.attention, 0.1));
  glowA.addColorStop(1, withAlpha(COLOR.attention, 0));
  ctx.fillStyle = glowA;
  ctx.fillRect(0, 0, W, H);
  const glowB = ctx.createRadialGradient(160, 800, 0, 160, 800, 520);
  glowB.addColorStop(0, withAlpha(COLOR.context, 0.08));
  glowB.addColorStop(1, withAlpha(COLOR.context, 0));
  ctx.fillStyle = glowB;
  ctx.fillRect(0, 0, W, H);

  // 仅非 reduced 才绘制随时间移动的扫描线（确定性，不使用随机或墙钟）。
  if (!reduced) {
    const y = ((t * 90) % (H + 80)) - 40;
    const scan = ctx.createLinearGradient(0, y - 36, 0, y + 36);
    scan.addColorStop(0, withAlpha(COLOR.output, 0));
    scan.addColorStop(0.5, withAlpha(COLOR.output, 0.06));
    scan.addColorStop(1, withAlpha(COLOR.output, 0));
    ctx.fillStyle = scan;
    ctx.fillRect(0, y - 36, W, 72);
  }
}

function drawChrome(
  ctx: CanvasRenderingContext2D,
  timeline: ConceptTimeline,
  scene: ConceptSceneData,
  t: number,
): void {
  // 顶部左侧：集数 + 概念标签
  ctx.fillStyle = COLOR.attention;
  ctx.fillRect(SAFE_X, 46, 6, 26);
  drawText(ctx, `LLM 基础概念 · ${pad2(timeline.order)} / 07`, SAFE_X + 22, 68, {
    size: 24,
    weight: 600,
    color: COLOR.textDim,
  });
  drawText(ctx, timeline.conceptTag, SAFE_X, 106, {
    size: 22,
    weight: 500,
    color: COLOR.context,
  });

  // 顶部右侧：幕指示
  drawText(ctx, `${pad2(scene.number)} / 04 · ${scene.short}`, RIGHT_X, 68, {
    size: 24,
    weight: 600,
    color: COLOR.textDim,
    align: 'right',
  });

  // 分隔线
  ctx.strokeStyle = COLOR.lineSoft;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(SAFE_X, 126);
  ctx.lineTo(RIGHT_X, 126);
  ctx.stroke();

  // 底部全局 30s 进度条
  const durations = timeline.scenes.map((item) => item.duration);
  const before = durations.slice(0, scene.number - 1).reduce((sum, value) => sum + value, 0);
  const elapsed = before + clamp(t, 0, scene.duration);
  const ratio = clamp(elapsed / timeline.totalDuration, 0, 1);
  const barY = 812;
  const barH = 8;
  const barW = RIGHT_X - SAFE_X;
  fillRoundRect(ctx, SAFE_X, barY, barW, barH, 4, 'rgba(30, 44, 74, 0.95)');
  if (ratio > 0) {
    fillRoundRect(ctx, SAFE_X, barY, Math.max(barW * ratio, 8), barH, 4, COLOR.attention);
  }
  let acc = 0;
  for (const duration of durations.slice(0, -1)) {
    acc += duration;
    const x = SAFE_X + barW * (acc / timeline.totalDuration);
    ctx.fillStyle = COLOR.bg;
    ctx.fillRect(x - 1, barY - 3, 2, barH + 6);
  }

  // 底部教学声明
  drawText(ctx, '教学示意 · 非真实模型参数 · 每个短片只讲一个概念', W / 2, 858, {
    size: 20,
    weight: 500,
    color: COLOR.textFaint,
    align: 'center',
  });
}

function drawPauseHint(ctx: CanvasRenderingContext2D): void {
  const text = '已暂停 · 按空格或点播放继续';
  const size = 24;
  const fitted = fitLine(ctx, text, RIGHT_X - SAFE_X - 64, size, size, 600);
  const pillW = fitted.width + 64;
  const pillH = 48;
  const x = (W - pillW) / 2;
  const y = 736;
  fillRoundRect(ctx, x, y, pillW, pillH, pillH / 2, COLOR.panel2, withAlpha(COLOR.attention, 0.75), 2);
  drawText(ctx, fitted.text, W / 2, y + pillH / 2, {
    size: fitted.size,
    weight: 600,
    color: COLOR.text,
    align: 'center',
    baseline: 'middle',
  });
}

function drawHook(
  ctx: CanvasRenderingContext2D,
  scene: ConceptSceneData,
  t: number,
  tagPair: [string, string] | null,
): void {
  const { kicker, question, tagsLine } = parseHookCopy(scene);

  // 右侧装饰：同心圆与淡问号
  ctx.save();
  ctx.strokeStyle = withAlpha(COLOR.attention, 0.16);
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(1270, 430, 200, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = withAlpha(COLOR.context, 0.14);
  ctx.beginPath();
  ctx.arc(1270, 430, 290, 0, Math.PI * 2);
  ctx.stroke();
  drawText(ctx, '?', 1270, 530, {
    size: 260,
    weight: 800,
    color: 'rgba(215, 227, 244, 0.06)',
    align: 'center',
  });
  ctx.restore();

  // kicker：0–0.9s
  const pKicker = fade(t, 0, 0.9);
  withSceneAlpha(ctx, pKicker, () => {
    ctx.save();
    ctx.translate(0, (1 - pKicker) * 16);
    drawText(ctx, kicker, SAFE_X, 212, { size: 30, weight: 700, color: COLOR.attention });
    ctx.restore();
  });

  // 大标题：0.6–1.8s
  const pTitle = fade(t, 0.6, 1.2);
  withSceneAlpha(ctx, pTitle, () => {
    ctx.save();
    ctx.translate(0, (1 - pTitle) * 18);
    const fitted = fitLine(ctx, scene.title, 1400, 86, 40, 800);
    drawText(ctx, fitted.text, SAFE_X, 334, { size: fitted.size, weight: 800, color: COLOR.text });
    ctx.restore();
  });

  // 核心问题：1.6–3.0s
  const pQuestion = fade(t, 1.6, 1.4);
  withSceneAlpha(ctx, pQuestion, () => {
    ctx.save();
    ctx.translate(0, (1 - pQuestion) * 16);
    ctx.fillStyle = COLOR.attention;
    ctx.fillRect(SAFE_X, 410, 6, 68);
    const fitted = fitLine(ctx, question, 1360, 50, 28, 600);
    drawText(ctx, fitted.text, SAFE_X + 28, 464, {
      size: fitted.size,
      weight: 600,
      color: COLOR.text,
    });
    ctx.restore();
  });

  // 标签行：2.8–4.2s（注册表剧集两个标签依次出现；自定义时间线回退为整行标签文案）
  if (tagPair) {
    // 两个标签并排：每个文本最多 644px，两枚药丸 + 间距在 [100, 1520] 内不越界。
    const tagTextMaxWidth = 644;
    let cursor = 100;
    for (let index = 0; index < tagPair.length; index += 1) {
      const tag = tagPair[index] ?? '';
      const progress = fade(t, 2.8 + index * 0.25, 1.1);
      const fitted = fitLine(ctx, tag, tagTextMaxWidth, 30, 18, 600);
      const pillW = fitted.width + 56;
      const x = cursor;
      cursor += pillW + 20;
      withSceneAlpha(ctx, progress, () => {
        ctx.save();
        ctx.translate(0, (1 - progress) * 14);
        fillRoundRect(ctx, x, 556, pillW, 58, 14, COLOR.panel2, withAlpha(COLOR.context, 0.6), 2);
        drawText(ctx, fitted.text, x + 28, 556 + 29, {
          size: fitted.size,
          weight: 600,
          color: COLOR.context,
          baseline: 'middle',
        });
        ctx.restore();
      });
    }
  } else if (tagsLine.length > 0) {
    const pTags = fade(t, 2.8, 1.4);
    withSceneAlpha(ctx, pTags, () => {
      ctx.save();
      ctx.translate(0, (1 - pTags) * 14);
      const fitted = fitLine(ctx, tagsLine, 1320, 30, 20, 600);
      const pillW = Math.min(fitted.width + 56, RIGHT_X - 100);
      fillRoundRect(ctx, 100, 556, pillW, 58, 14, COLOR.panel2, withAlpha(COLOR.context, 0.6), 2);
      drawText(ctx, fitted.text, 128, 556 + 29, {
        size: fitted.size,
        weight: 600,
        color: COLOR.context,
        baseline: 'middle',
      });
      ctx.restore();
    });
  }
}

const BREAKDOWN_STARTS = [0, 3.4, 6.7] as const;
const CARD_X = 100;
const CARD_W = 1400;
const CARD_H = 140;
const CARD_YS = [236, 400, 564] as const;

function drawBreakdown(
  ctx: CanvasRenderingContext2D,
  scene: ConceptSceneData,
  t: number,
  tones: [ConceptTone, ConceptTone, ConceptTone],
): void {
  const titleFitted = fitLine(ctx, scene.title, 1400, 50, 30, 700);
  drawText(ctx, titleFitted.text, CARD_X, 194, {
    size: titleFitted.size,
    weight: 700,
    color: COLOR.text,
  });

  const rows = parseBreakdownCopy(scene);
  let current = 0;
  for (let i = 0; i < BREAKDOWN_STARTS.length; i += 1) {
    if (t >= (BREAKDOWN_STARTS[i] ?? 0)) current = i;
  }

  for (let i = 0; i < rows.length; i += 1) {
    const row = rows[i];
    const tone = tones[i] ?? 'neutral';
    const start = BREAKDOWN_STARTS[i] ?? 0;
    const y = CARD_YS[i] ?? 0;
    if (!row) continue;
    const accent = TONE_COLOR[tone];
    const p = easeOutCubic(clamp((t - start) / 0.45, 0, 1));
    const active = i === current;
    withSceneAlpha(ctx, p, () => {
      ctx.save();
      ctx.translate(0, (1 - p) * 22);
      fillRoundRect(
        ctx,
        CARD_X,
        y,
        CARD_W,
        CARD_H,
        16,
        active ? COLOR.panel2 : COLOR.panel,
        active ? accent : COLOR.line,
        active ? 2 : 1,
      );
      fillRoundRect(ctx, CARD_X, y, 10, CARD_H, 5, accent);
      drawText(ctx, pad2(i + 1), 140, y + CARD_H / 2, {
        size: 44,
        weight: 800,
        color: accent,
        baseline: 'middle',
      });
      const labelFitted = fitLine(ctx, row.label, 1180, 38, 22, 700);
      drawText(ctx, labelFitted.text, 250, y + 58, {
        size: labelFitted.size,
        weight: 700,
        color: COLOR.text,
      });
      const detailFitted = fitLine(ctx, row.detail, 1180, 27, 16, 500);
      drawText(ctx, detailFitted.text, 250, y + 108, {
        size: detailFitted.size,
        weight: 500,
        color: COLOR.textDim,
      });
      ctx.restore();
    });
  }

  // 卡片之间的连接箭头
  for (let i = 0; i < CARD_YS.length - 1; i += 1) {
    const y = (CARD_YS[i] ?? 0) + CARD_H + 3;
    ctx.fillStyle = COLOR.line;
    ctx.beginPath();
    ctx.moveTo(162, y);
    ctx.lineTo(178, y);
    ctx.lineTo(170, y + 13);
    ctx.closePath();
    ctx.fill();
  }
}

const CONTRAST_TOP = 236;
const CONTRAST_H = 470;
const CONTRAST_COL_W = 660;
const CONTRAST_LEFT_X = 100;
const CONTRAST_RIGHT_X = 840;

function drawContrastColumn(
  ctx: CanvasRenderingContext2D,
  x: number,
  progress: number,
  label: string,
  items: string[],
  color: string,
): void {
  withSceneAlpha(ctx, progress, () => {
    ctx.save();
    ctx.translate(0, (1 - progress) * 20);
    fillRoundRect(ctx, x, CONTRAST_TOP, CONTRAST_COL_W, CONTRAST_H, 18, COLOR.panel, withAlpha(color, 0.7), 2);
    fillRoundRect(ctx, x + 28, CONTRAST_TOP + 28, 8, 44, 4, color);
    const labelFitted = fitLine(ctx, label, CONTRAST_COL_W - 110, 40, 24, 700);
    drawText(ctx, labelFitted.text, x + 54, CONTRAST_TOP + 64, {
      size: labelFitted.size,
      weight: 700,
      color,
    });
    ctx.strokeStyle = withAlpha(color, 0.28);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x + 32, CONTRAST_TOP + 108);
    ctx.lineTo(x + CONTRAST_COL_W - 32, CONTRAST_TOP + 108);
    ctx.stroke();
    items.forEach((item, index) => {
      const cy = CONTRAST_TOP + 170 + index * 96;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(x + 48, cy - 10, 8, 0, Math.PI * 2);
      ctx.fill();
      const itemFitted = fitLine(ctx, item, CONTRAST_COL_W - 124, 30, 16, 500);
      drawText(ctx, itemFitted.text, x + 78, cy, {
        size: itemFitted.size,
        weight: 500,
        color: COLOR.text,
      });
    });
    ctx.restore();
  });
}

function drawContrast(ctx: CanvasRenderingContext2D, scene: ConceptSceneData, t: number): void {
  const titleFitted = fitLine(ctx, scene.title, 1400, 50, 30, 700);
  drawText(ctx, titleFitted.text, CONTRAST_LEFT_X, 194, {
    size: titleFitted.size,
    weight: 700,
    color: COLOR.text,
  });

  const copy = parseContrastCopy(scene);
  // bad 列 0–2.6s；good 列 2.6–5.2s；t ≥ 5.2 后两列完整可见。
  const badProgress = easeOutCubic(clamp(t / 2.6, 0, 1));
  const goodProgress = easeOutCubic(clamp((t - 2.6) / 2.6, 0, 1));
  drawContrastColumn(ctx, CONTRAST_LEFT_X, badProgress, copy.badLabel, copy.badItems, COLOR.risk);
  drawContrastColumn(ctx, CONTRAST_RIGHT_X, goodProgress, copy.goodLabel, copy.goodItems, COLOR.trust);

  drawText(ctx, 'VS', W / 2, CONTRAST_TOP + CONTRAST_H / 2, {
    size: 30,
    weight: 800,
    color: COLOR.textFaint,
    align: 'center',
    baseline: 'middle',
    alpha: Math.max(badProgress, goodProgress),
  });
}

function drawTakeaway(
  ctx: CanvasRenderingContext2D,
  scene: ConceptSceneData,
  t: number,
  conceptTag: string,
): void {
  const titleFitted = fitLine(ctx, scene.title, 1400, 50, 30, 700);
  drawText(ctx, titleFitted.text, SAFE_X + 20, 194, {
    size: titleFitted.size,
    weight: 700,
    color: COLOR.text,
  });

  const { line, bullets, callout } = parseTakeawayCopy(scene);

  // 关键句：0–1.8s
  const lineProgress = fade(t, 0, 1.8);
  withSceneAlpha(ctx, lineProgress, () => {
    ctx.save();
    ctx.translate(0, (1 - lineProgress) * 16);
    ctx.fillStyle = COLOR.attention;
    ctx.fillRect(SAFE_X, 268, 8, 82);
    const lineFitted = fitLine(ctx, line, 1360, 58, 32, 800);
    drawText(ctx, lineFitted.text, SAFE_X + 32, 334, {
      size: lineFitted.size,
      weight: 800,
      color: COLOR.text,
    });
    ctx.restore();
  });

  // 3 条要点：1.8–3.8s
  bullets.forEach((bullet, index) => {
    const start = 1.8 + index * 0.4;
    const progress = fade(t, start, 0.8);
    const y = 432 + index * 58;
    withSceneAlpha(ctx, progress, () => {
      ctx.save();
      ctx.translate((1 - progress) * 14, 0);
      ctx.fillStyle = COLOR.context;
      ctx.beginPath();
      ctx.arc(116, y - 10, 8, 0, Math.PI * 2);
      ctx.fill();
      const bulletFitted = fitLine(ctx, bullet, 1320, 30, 16, 500);
      drawText(ctx, bulletFitted.text, 148, y, {
        size: bulletFitted.size,
        weight: 500,
        color: COLOR.text,
      });
      ctx.restore();
    });
  });

  // conceptTag 与 callout 条：3.8–5.4s
  const tailProgress = fade(t, 3.8, 1.6);
  withSceneAlpha(ctx, tailProgress, () => {
    ctx.save();
    ctx.translate(0, (1 - tailProgress) * 14);
    drawText(ctx, conceptTag, SAFE_X + 20, 628, { size: 30, weight: 700, color: COLOR.attention });
    fillRoundRect(ctx, SAFE_X + 20, 648, 1400, 56, 12, COLOR.panel2, withAlpha(COLOR.attention, 0.5), 1);
    const calloutFitted = fitLine(ctx, callout, 1300, 30, 16, 500);
    drawText(ctx, calloutFitted.text, SAFE_X + 44, 676, {
      size: calloutFitted.size,
      weight: 500,
      color: COLOR.text,
      baseline: 'middle',
    });
    ctx.restore();
  });
}

export function createConceptRenderer(timeline: ConceptTimeline): ConceptRenderer {
  const tones = lookupTones(timeline);
  const hookTags = resolveHookTags(timeline);
  return {
    drawFrame(ctx: CanvasRenderingContext2D, options: ConceptRenderFrameOptions): void {
      const scene = resolveScene(timeline, options.sceneId, options.sceneIndex);
      const rawT = Number.isFinite(options.t) ? options.t : 0;
      const t = clamp(rawT, 0, scene.duration);
      const reduced = Boolean(options.reduced);

      ctx.save();
      ctx.globalAlpha = 1;
      ctx.shadowBlur = 0;
      ctx.shadowColor = 'transparent';
      ctx.setLineDash([]);
      ctx.clearRect(0, 0, W, H);

      drawBackground(ctx, t, reduced);
      drawChrome(ctx, timeline, scene, t);

      switch (scene.id) {
        case 'hook':
          drawHook(ctx, scene, t, hookTags);
          break;
        case 'breakdown':
          drawBreakdown(ctx, scene, t, tones);
          break;
        case 'contrast':
          drawContrast(ctx, scene, t);
          break;
        case 'takeaway':
          drawTakeaway(ctx, scene, t, timeline.conceptTag);
          break;
      }

      if (options.showPauseHint) drawPauseHint(ctx);
      ctx.restore();
    },
  };
}
