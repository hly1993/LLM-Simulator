/** 机制示意图共享设计 token：画布/舞台/调色板/缓动/短标签绘制（1600×900 逻辑坐标）。 */

export const CANVAS_W = 1600;
export const CANVAS_H = 900;
export const STAGE = { x: 80, y: 144, w: 1440, h: 648, right: 1520, bottom: 792 } as const;
/** 画布内容文本单次 fillText 的最大 code point 数（短标签规则）。 */
export const CANVAS_TEXT_MAX_CODEPOINTS = 20;
export const FONT_STACK =
  '"Cascadia Mono", "JetBrains Mono", "IBM Plex Mono", Consolas, ui-monospace, SFMono-Regular, Menlo, "Noto Sans Mono CJK SC", "Microsoft YaHei", monospace';

export const COLORS = {
  void: '#060910',
  bg: '#0a0f1c',
  panel: '#0e1526',
  panel2: '#121b30',
  grid: '#16213a',
  line: '#1e2c4a',
  lineSoft: '#16223a',
  text: '#d7e3f4',
  textDim: '#8598b8',
  textFaint: '#56657f',
  context: '#a98bfa', // 紫：文本/上下文
  attention: '#f5a43c', // 琥珀：注意力/当前操作
  output: '#46d6e4', // 青：输出
  image: '#7ce38b', // 绿：图像
  trust: '#63d6a4', // 值/稳定（V、残差等）
  risk: '#ff5c57',
} as const;

export type Tone = 'neutral' | 'text' | 'attention' | 'output' | 'value' | 'image' | 'risk';

const TONE_COLORS: Record<Tone, string> = {
  neutral: COLORS.textDim,
  text: COLORS.context,
  attention: COLORS.attention,
  output: COLORS.output,
  value: COLORS.trust,
  image: COLORS.image,
  risk: COLORS.risk,
};

export function toneColor(tone: Tone): string {
  return TONE_COLORS[tone] ?? COLORS.text;
}

function parseHex(hex: string): [number, number, number] | null {
  if (typeof hex !== 'string') return null;
  const raw = hex.trim().replace(/^#/, '');
  if (raw.length === 3) {
    const r = parseInt(raw[0]! + raw[0]!, 16);
    const g = parseInt(raw[1]! + raw[1]!, 16);
    const b = parseInt(raw[2]! + raw[2]!, 16);
    if ([r, g, b].some((value) => Number.isNaN(value))) return null;
    return [r, g, b];
  }
  if (!/^[0-9a-fA-F]{6}$/u.test(raw)) return null;
  return [
    parseInt(raw.slice(0, 2), 16),
    parseInt(raw.slice(2, 4), 16),
    parseInt(raw.slice(4, 6), 16),
  ];
}

export function withAlpha(hex: string, alpha: number): string {
  const rgb = parseHex(hex);
  if (!rgb) return hex;
  return `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${clamp(alpha, 0, 1).toFixed(4)})`;
}

export function mixHex(from: string, to: string, t: number): string {
  const a = parseHex(from);
  const b = parseHex(to);
  if (!a || !b) return t < 0.5 ? from : to;
  const p = clamp(t, 0, 1);
  const channel = (index: number): string => {
    const value = Math.round(a[index]! + (b[index]! - a[index]!) * p);
    return Math.min(255, Math.max(0, value)).toString(16).padStart(2, '0');
  };
  return `#${channel(0)}${channel(1)}${channel(2)}`;
}

export function clamp(value: number, min: number, max: number): number {
  if (Number.isNaN(value)) return min;
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

export function clamp01(value: number): number {
  return clamp(value, 0, 1);
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function easeOutCubic(p: number): number {
  const q = 1 - clamp01(p);
  return 1 - q * q * q;
}

export function easeInOutCubic(p: number): number {
  const q = clamp01(p);
  if (q < 0.5) return 4 * q * q * q;
  return 1 - Math.pow(-2 * q + 2, 3) / 2;
}

/** 自 start 起 duration 秒内 0→1（easeOutCubic，钳制）。 */
export function fadeIn(t: number, start: number, duration: number): number {
  if (duration <= 0) return t >= start ? 1 : 0;
  return easeOutCubic(clamp((t - start) / duration, 0, 1));
}

/** 线性进度 clamp((t-start)/duration, 0, 1)。 */
export function progress01(t: number, start: number, duration: number): number {
  if (duration <= 0) return t >= start ? 1 : 0;
  return clamp01((t - start) / duration);
}

/** [start, end] 内为 1、两端各 fade 秒过渡的窗口包络（默认 fade=0.25）。 */
export function windowEnvelope(t: number, start: number, end: number, fade = 0.25): number {
  if (!Number.isFinite(t) || !Number.isFinite(start) || !Number.isFinite(end)) return 0;
  if (end <= start) return 0;
  if (fade <= 0) return t >= start && t <= end ? 1 : 0;
  return Math.min(clamp01((t - start) / fade), clamp01((end - t) / fade));
}

/** 确定性周期脉冲 0..1（0.5 - 0.5*cos(2π(t/period)+phase)）；reduced 终态不依赖它。 */
export function pulse01(t: number, period: number, phase = 0): number {
  if (!(period > 0) || !Number.isFinite(period)) return 0;
  return 0.5 - 0.5 * Math.cos((2 * Math.PI * t) / period + phase);
}

export interface LabelOptions {
  size?: number; // 默认 20
  weight?: number; // 默认 600
  tone?: Tone; // 默认 'text'
  color?: string; // 覆盖 tone
  align?: 'left' | 'center' | 'right'; // 默认 'left'
  baseline?: 'top' | 'middle' | 'alphabetic' | 'bottom'; // 默认 'middle'
  alpha?: number;
  maxWidth?: number; // 可用宽度上限；缺省按 align + 安全区计算
  minSize?: number; // 默认 16
}

export interface LabelRect {
  x: number; // 文本实际左边界
  y: number; // 文本锚点 y
  w: number;
  h: number; // 约等于 size
  size: number;
  text: string;
}

export interface FittedLabel {
  text: string;
  size: number;
  width: number;
}

const ELLIPSIS = '…';
const MIN_CONTENT_FONT = 16;

function fontOf(size: number, weight: number): string {
  return `${weight} ${size}px ${FONT_STACK}`;
}

function measureLabelWidth(
  ctx: CanvasRenderingContext2D,
  text: string,
  size: number,
  weight: number,
): number {
  if (text.length === 0) return 0;
  ctx.save();
  ctx.font = fontOf(size, weight);
  const width = ctx.measureText(text).width;
  ctx.restore();
  return width;
}

/** 按对齐方式计算临时 x 在安全区 [80,1520] 内的可用文本宽度。 */
export function labelSafeWidth(x: number, align: 'left' | 'center' | 'right'): number {
  if (align === 'center') return Math.max(0, 2 * Math.min(x - STAGE.x, STAGE.right - x));
  if (align === 'right') return Math.max(0, x - STAGE.x);
  return Math.max(0, STAGE.right - x);
}

/**
 * 单行短标签适配：在 [minSize, size] 内逐级缩小字号（内容字号下限 16），
 * 缩到最小字号仍超宽时按可用宽度截断并追加 `…`（含 `…` 的测量宽度不超过 maxWidth）。
 */
export function fitLabelText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  startSize: number,
  minSize: number,
  weight: number,
): FittedLabel {
  const safeMax = Number.isFinite(maxWidth) ? Math.max(0, maxWidth) : 0;
  const start = Math.max(
    MIN_CONTENT_FONT,
    Number.isFinite(startSize) ? startSize : 20,
  );
  const floor = Math.min(start, Math.max(MIN_CONTENT_FONT, Number.isFinite(minSize) ? minSize : 16));
  let size = start;
  let width = measureLabelWidth(ctx, text, size, weight);
  while (width > safeMax && size > floor) {
    size -= 1;
    width = measureLabelWidth(ctx, text, size, weight);
  }
  if (width <= safeMax) return { text, size, width };
  if (safeMax <= 0) return { text: '', size, width: 0 };
  const ellipsisWidth = measureLabelWidth(ctx, ELLIPSIS, size, weight);
  if (ellipsisWidth > safeMax) return { text: '', size, width: 0 };
  const chars = Array.from(text);
  let low = 0;
  let high = chars.length;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    const candidate = `${chars.slice(0, mid).join('')}${ELLIPSIS}`;
    if (measureLabelWidth(ctx, candidate, size, weight) <= safeMax) low = mid;
    else high = mid - 1;
  }
  let count = low;
  let truncated = `${chars.slice(0, count).join('')}${ELLIPSIS}`;
  let truncatedWidth = measureLabelWidth(ctx, truncated, size, weight);
  while (count > 0 && truncatedWidth > safeMax) {
    count -= 1;
    truncated = `${chars.slice(0, count).join('')}${ELLIPSIS}`;
    truncatedWidth = measureLabelWidth(ctx, truncated, size, weight);
  }
  return { text: truncated, size, width: truncatedWidth };
}

export function drawLabel(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  options: LabelOptions = {},
): LabelRect {
  const align = options.align ?? 'left';
  const weight = Number.isFinite(options.weight) ? (options.weight as number) : 600;
  const requestedSize = Number.isFinite(options.size) ? (options.size as number) : 20;
  const requestedMin = Number.isFinite(options.minSize) ? (options.minSize as number) : 16;
  const safe = labelSafeWidth(x, align);
  const maxWidth =
    options.maxWidth === undefined
      ? safe
      : Math.min(Math.max(0, Number.isFinite(options.maxWidth) ? options.maxWidth : 0), safe);
  const fitted = fitLabelText(ctx, String(text ?? ''), maxWidth, requestedSize, requestedMin, weight);
  const baseline = options.baseline ?? 'middle';
  const leftBase =
    align === 'center' ? x - fitted.width / 2 : align === 'right' ? x - fitted.width : x;
  if (fitted.text.length === 0) {
    return { x: leftBase, y, w: 0, h: fitted.size, size: fitted.size, text: '' };
  }
  ctx.save();
  ctx.font = fontOf(fitted.size, weight);
  ctx.fillStyle = options.color ?? toneColor(options.tone ?? 'text');
  ctx.textAlign = align === 'center' ? 'center' : align === 'right' ? 'right' : 'left';
  ctx.textBaseline = baseline;
  if (options.alpha !== undefined && Number.isFinite(options.alpha)) {
    ctx.globalAlpha = clamp01(ctx.globalAlpha * clamp01(options.alpha));
  }
  ctx.fillText(fitted.text, x, y);
  ctx.restore();
  return {
    x: leftBase,
    y,
    w: fitted.width,
    h: fitted.size,
    size: fitted.size,
    text: fitted.text,
  };
}
