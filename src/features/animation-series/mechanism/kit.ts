/**
 * 机制示意图共享图形原语（1600×900 逻辑坐标，确定性 Canvas 2D）。
 * 约定：x,y 默认是图形左上角，仅 block/tokenChip/vectorBar 支持 anchor:'center'；
 * matrixGrid/cacheGrid 的 x,y 是单元格网格左上角（标签画在网格外侧）。
 * 每个原语只依赖入参，save/restore 成对并恢复调用者 ctx 状态；所有文本经 drawLabel 短标签规则。
 */
import {
  COLORS,
  STAGE,
  clamp,
  clamp01,
  drawLabel,
  fitLabelText,
  labelSafeWidth,
  lerp,
  mixHex,
  toneColor,
  withAlpha,
  type LabelRect,
  type Tone,
} from './theme';

export * from './theme';

export interface Point {
  x: number;
  y: number;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

function enter(ctx: CanvasRenderingContext2D, alpha?: number, dim?: number): void {
  ctx.save();
  const a = alpha === undefined || !Number.isFinite(alpha) ? 1 : clamp01(alpha);
  const d = dim === undefined || !Number.isFinite(dim) ? 1 : 1 - 0.65 * clamp01(dim);
  ctx.globalAlpha = clamp01(ctx.globalAlpha * a * d);
  ctx.setLineDash([]);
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
  if (rr <= 0) {
    ctx.rect(x, y, w, h);
    return;
  }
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

function drawArrowHead(
  ctx: CanvasRenderingContext2D,
  tip: Point,
  direction: Point,
  size: number,
  color: string,
): void {
  const len = Math.hypot(direction.x, direction.y);
  if (!(len > 1e-6) || !(size > 0)) return;
  const ux = direction.x / len;
  const uy = direction.y / len;
  const baseX = tip.x - ux * size;
  const baseY = tip.y - uy * size;
  const half = size * 0.45;
  const px = -uy * half;
  const py = ux * half;
  ctx.beginPath();
  ctx.moveTo(tip.x, tip.y);
  ctx.lineTo(baseX + px, baseY + py);
  ctx.lineTo(baseX - px, baseY - py);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
}

function quadPoint(from: Point, control: Point, end: Point, p: number): Point {
  const q = clamp01(p);
  const mt = 1 - q;
  return {
    x: mt * mt * from.x + 2 * mt * q * control.x + q * q * end.x,
    y: mt * mt * from.y + 2 * mt * q * control.y + q * q * end.y,
  };
}

interface QuadraticSplit {
  control: Point;
  end: Point;
}

function splitQuadratic(
  from: Point,
  control: Point,
  end: Point,
  p: number,
): QuadraticSplit {
  const q = clamp01(p);
  return {
    control: { x: lerp(from.x, control.x, q), y: lerp(from.y, control.y, q) },
    end: quadPoint(from, control, end, q),
  };
}

export function pointOnPolyline(path: readonly Point[], p: number): Point {
  if (!path || path.length === 0) return { x: 0, y: 0 };
  const first = path[0]!;
  if (path.length === 1) return { x: first.x, y: first.y };
  const clamped = clamp01(p);
  const lengths: number[] = [];
  let total = 0;
  for (let i = 1; i < path.length; i += 1) {
    const a = path[i - 1]!;
    const b = path[i]!;
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    lengths.push(len);
    total += len;
  }
  if (!(total > 1e-9)) return { x: first.x, y: first.y };
  let target = total * clamped;
  for (let i = 0; i < lengths.length; i += 1) {
    const len = lengths[i]!;
    const a = path[i]!;
    const b = path[i + 1]!;
    if (target <= len || i === lengths.length - 1) {
      const t = len > 0 ? clamp01(target / len) : 0;
      return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
    }
    target -= len;
  }
  const last = path[path.length - 1]!;
  return { x: last.x, y: last.y };
}

/**
 * 二次曲线控制点：取中点；水平向连线（|dx| >= |dy|）加 (0, bow)（负值向上拱），
 * 垂直向连线加 (bow, 0)（正值向右拱）。
 */
export function arcControlPoint(from: Point, to: Point, bow = 0): Point {
  const mx = (from.x + to.x) / 2;
  const my = (from.y + to.y) / 2;
  if (Math.abs(to.x - from.x) >= Math.abs(to.y - from.y)) return { x: mx, y: my + bow };
  return { x: mx + bow, y: my };
}

export function arcPointAt(from: Point, control: Point, end: Point, p: number): Point {
  return quadPoint(from, control, end, p);
}

// ---------------------------------------------------------------------------
// 面板 / 积木 / token 块
// ---------------------------------------------------------------------------

export interface PanelOptions {
  x: number;
  y: number;
  w: number;
  h: number;
  fill?: string;
  stroke?: string;
  lineWidth?: number;
  radius?: number;
  tone?: Tone;
  alpha?: number;
  glow?: number;
  dashed?: boolean;
}

/** 圆角面板（不画文字）；返回绘制矩形。 */
export function panel(ctx: CanvasRenderingContext2D, options: PanelOptions): Rect {
  const { x, y, w, h } = options;
  const rect: Rect = { x, y, w, h };
  if (![x, y, w, h].every(Number.isFinite) || w <= 0 || h <= 0) return rect;
  const fill = options.fill ?? COLORS.panel;
  const stroke = options.stroke ?? (options.tone ? withAlpha(toneColor(options.tone), 0.55) : COLORS.line);
  const lineWidth = options.lineWidth ?? 1.5;
  enter(ctx, options.alpha);
  if ((options.glow ?? 0) > 0) {
    ctx.shadowColor = withAlpha(stroke, 0.6);
    ctx.shadowBlur = options.glow as number;
  }
  ctx.setLineDash(options.dashed ? [8, 6] : []);
  roundRectPath(ctx, x, y, w, h, options.radius ?? 16);
  if (fill !== 'none') {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke !== 'none' && lineWidth > 0) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  }
  ctx.restore();
  return rect;
}

export interface BlockOptions {
  x: number;
  y: number;
  w: number;
  h: number;
  label?: string;
  sublabel?: string;
  tone?: Tone;
  active?: number;
  alpha?: number;
  radius?: number;
  labelSize?: number;
  sublabelSize?: number;
  anchor?: 'left' | 'center';
  fill?: string;
  stroke?: string;
}

/** 带短标签的圆角积木块（Transformer Block / FFN / Add & Norm / Linear / softmax 节点等）。 */
export function block(ctx: CanvasRenderingContext2D, options: BlockOptions): Rect {
  const w = options.w;
  const h = options.h;
  let x = options.x;
  let y = options.y;
  if (options.anchor === 'center') {
    x -= w / 2;
    y -= h / 2;
  }
  const rect: Rect = { x, y, w, h };
  if (![x, y, w, h].every(Number.isFinite) || w <= 0 || h <= 0) return rect;
  const tone = options.tone ?? 'text';
  const base = toneColor(tone);
  const active = clamp01(options.active ?? 0);
  const fill = options.fill ?? mixHex(COLORS.panel, COLORS.attention, 0.18 * active);
  const stroke =
    options.stroke ?? withAlpha(mixHex(base, COLORS.attention, active), 0.6 + 0.3 * active);
  enter(ctx, options.alpha);
  if (active > 0) {
    ctx.shadowColor = withAlpha(COLORS.attention, 0.55 * active);
    ctx.shadowBlur = 18 * active;
  }
  roundRectPath(ctx, x, y, w, h, options.radius ?? 14);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.shadowColor = 'transparent';
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 1.8 + active;
  ctx.stroke();

  const hasLabel = typeof options.label === 'string' && options.label.length > 0;
  const hasSub = typeof options.sublabel === 'string' && options.sublabel.length > 0;
  const innerW = Math.max(0, w - 16);
  const cy = y + h / 2;
  if (hasLabel) {
    const size = options.labelSize ?? 24;
    const offset = hasSub ? -Math.min(11, h * 0.14) : 0;
    drawLabel(ctx, options.label as string, x + w / 2, cy + offset, {
      size,
      weight: 700,
      color: COLORS.text,
      align: 'center',
      baseline: 'middle',
      maxWidth: innerW,
    });
  }
  if (hasSub) {
    const subSize = options.sublabelSize ?? 16;
    const offset = hasLabel ? Math.min(18, h * 0.2) : 0;
    drawLabel(ctx, options.sublabel as string, x + w / 2, cy + offset, {
      size: subSize,
      weight: 500,
      color: withAlpha(base, 0.85),
      align: 'center',
      baseline: 'middle',
      maxWidth: innerW,
    });
  }
  ctx.restore();
  return rect;
}

export interface TokenChipOptions {
  x: number;
  y: number;
  label: string;
  sub?: string;
  w?: number;
  h?: number;
  tone?: Tone;
  active?: number;
  dim?: number;
  alpha?: number;
  anchor?: 'left' | 'center';
  radius?: number;
  labelSize?: number;
  subSize?: number;
  fill?: string;
  stroke?: string;
  textColor?: string;
}

/** token 块（如 [猫][追][狗]，可选小号编号 sub 如 T01）。 */
export function tokenChip(ctx: CanvasRenderingContext2D, options: TokenChipOptions): Rect {
  const w = options.w ?? 96;
  const h = options.h ?? 56;
  let x = options.x;
  let y = options.y;
  if (options.anchor === 'center') {
    x -= w / 2;
    y -= h / 2;
  }
  const rect: Rect = { x, y, w, h };
  if (![x, y, w, h].every(Number.isFinite) || w <= 0 || h <= 0) return rect;
  const tone = options.tone ?? 'text';
  const base = toneColor(tone);
  const active = clamp01(options.active ?? 0);
  const dim = clamp01(options.dim ?? 0);
  const fill = options.fill ?? mixHex(COLORS.panel2, base, 0.16 + 0.3 * active);
  const stroke = options.stroke ?? withAlpha(base, clamp01(0.5 + 0.45 * active));
  enter(ctx, options.alpha, dim);
  if (active > 0) {
    ctx.shadowColor = withAlpha(COLORS.attention, 0.55 * active);
    ctx.shadowBlur = 16 * active;
  }
  roundRectPath(ctx, x, y, w, h, options.radius ?? 12);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.shadowColor = 'transparent';
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 1.6 + active * 1.4;
  ctx.stroke();

  const hasSub = typeof options.sub === 'string' && options.sub.length > 0;
  const textColor = options.textColor ?? COLORS.text;
  if (hasSub) {
    drawLabel(ctx, options.sub as string, x + 8, y + 6, {
      size: options.subSize ?? 16,
      weight: 600,
      color: withAlpha(textColor, 0.72),
      align: 'left',
      baseline: 'top',
      maxWidth: Math.max(0, w - 14),
    });
    drawLabel(ctx, options.label, x + w / 2, y + h / 2 + 8, {
      size: options.labelSize ?? 24,
      weight: 700,
      color: textColor,
      align: 'center',
      baseline: 'middle',
      maxWidth: Math.max(0, w - 12),
    });
  } else {
    drawLabel(ctx, options.label, x + w / 2, y + h / 2, {
      size: options.labelSize ?? 24,
      weight: 700,
      color: textColor,
      align: 'center',
      baseline: 'middle',
      maxWidth: Math.max(0, w - 12),
    });
  }
  ctx.restore();
  return rect;
}

// ---------------------------------------------------------------------------
// 向量条 / 向量栈 / 矩阵 / 直方图 / 层堆叠
// ---------------------------------------------------------------------------

export interface VectorBarOptions {
  x: number;
  y: number;
  values: readonly number[];
  cellW?: number;
  cellH?: number;
  gap?: number;
  tone?: Tone;
  reveal?: number;
  highlightIndex?: number | null;
  highlightAlpha?: number;
  alpha?: number;
  dim?: number;
  radius?: number;
  anchor?: 'left' | 'center';
}

/** 向量条：每个单元格的强度映射为颜色深浅；reveal 从左到右显现。 */
export function vectorBar(ctx: CanvasRenderingContext2D, options: VectorBarOptions): Rect {
  const values = options.values ?? [];
  const cellW = options.cellW ?? 16;
  const cellH = options.cellH ?? 40;
  const gap = options.gap ?? 3;
  const n = values.length;
  const totalW = n === 0 ? 0 : n * cellW + (n - 1) * gap;
  let left = options.x;
  let top = options.y;
  if (options.anchor === 'center') {
    left = options.x - totalW / 2;
    top = options.y - cellH / 2;
  }
  const rect: Rect = { x: left, y: top, w: totalW, h: cellH };
  if (n === 0 || !(cellW > 0) || !(cellH > 0)) return rect;
  const tone = options.tone ?? 'text';
  const base = toneColor(tone);
  const radius = options.radius ?? 3;
  const reveal = clamp01(options.reveal ?? 1);
  const highlightIndex = options.highlightIndex ?? null;
  const highlightAlpha = clamp01(options.highlightAlpha ?? 1);
  enter(ctx, options.alpha, options.dim);
  const baseAlpha = ctx.globalAlpha;
  for (let i = 0; i < n; i += 1) {
    const p = clamp01(reveal * n - i);
    if (p <= 0) continue;
    const cx = left + i * (cellW + gap);
    const value = clamp01(values[i] ?? 0);
    ctx.globalAlpha = baseAlpha * p;
    roundRectPath(ctx, cx, top, cellW, cellH, radius);
    ctx.fillStyle = mixHex(COLORS.panel, base, 0.16 + 0.78 * value);
    ctx.fill();
    ctx.strokeStyle = withAlpha(base, 0.35);
    ctx.lineWidth = 1;
    ctx.stroke();
    if (highlightIndex === i && highlightAlpha > 0) {
      ctx.globalAlpha = baseAlpha * p * highlightAlpha;
      roundRectPath(ctx, cx - 2, top - 2, cellW + 4, cellH + 4, radius + 2);
      ctx.strokeStyle = COLORS.attention;
      ctx.lineWidth = 2.2;
      ctx.shadowColor = withAlpha(COLORS.attention, 0.7);
      ctx.shadowBlur = 10;
      ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.shadowColor = 'transparent';
    }
  }
  ctx.globalAlpha = baseAlpha;
  ctx.restore();
  return rect;
}

export interface VectorRow {
  values: readonly number[];
  tone?: Tone;
  label?: string;
  reveal?: number;
}

export interface VectorStackOptions {
  x: number;
  y: number;
  rows: readonly VectorRow[];
  cellW?: number;
  cellH?: number;
  gap?: number;
  rowGap?: number;
  reveal?: number;
  highlightRow?: number | null;
  highlightCell?: number | null;
  highlightAlpha?: number;
  alpha?: number;
  labels?: boolean;
  labelTone?: Tone;
  labelSize?: number;
  labelGap?: number;
}

/** 多行向量栈（如 Q/K/V 行）；左侧标签画在 x 左侧，返回每行几何。 */
export function vectorStack(ctx: CanvasRenderingContext2D, options: VectorStackOptions): Rect[] {
  const rows = options.rows ?? [];
  if (rows.length === 0) return [];
  const cellW = options.cellW ?? 16;
  const cellH = options.cellH ?? 30;
  const gap = options.gap ?? 3;
  const rowGap = options.rowGap ?? 10;
  const labels = options.labels ?? true;
  const labelTone = options.labelTone ?? 'neutral';
  const labelSize = options.labelSize ?? 18;
  const labelGap = options.labelGap ?? 12;
  const highlightRow = options.highlightRow ?? null;
  const highlightCell = options.highlightCell ?? null;
  const highlightAlpha = clamp01(options.highlightAlpha ?? 1);
  const rects: Rect[] = [];
  const maxCells = rows.reduce((max, row) => Math.max(max, row.values.length), 0);
  const totalW = maxCells === 0 ? 0 : maxCells * cellW + (maxCells - 1) * gap;
  const totalH = rows.length * cellH + (rows.length - 1) * rowGap;
  enter(ctx, options.alpha);
  const baseAlpha = ctx.globalAlpha;
  let y = options.y;
  for (const row of rows) {
    const rowReveal = row.reveal ?? options.reveal ?? 1;
    const rect = vectorBar(ctx, {
      x: options.x,
      y,
      values: row.values,
      cellW,
      cellH,
      gap,
      tone: row.tone ?? 'text',
      reveal: rowReveal,
    });
    rects.push(rect);
    if (labels && row.label) {
      ctx.globalAlpha = baseAlpha * clamp01(rowReveal);
      drawLabel(ctx, row.label, options.x - labelGap, y + cellH / 2, {
        size: labelSize,
        weight: 600,
        tone: labelTone,
        align: 'right',
        baseline: 'middle',
        maxWidth: Math.max(0, options.x - labelGap - STAGE.x),
      });
      ctx.globalAlpha = baseAlpha;
    }
    y += cellH + rowGap;
  }
  if (highlightCell !== null && highlightCell >= 0 && highlightCell < maxCells && totalW > 0) {
    const cx = options.x + highlightCell * (cellW + gap);
    ctx.globalAlpha = baseAlpha * highlightAlpha;
    roundRectPath(ctx, cx - 2, options.y - 2, cellW + 4, totalH + 4, 5);
    ctx.fillStyle = withAlpha(COLORS.attention, 0.14);
    ctx.fill();
    ctx.strokeStyle = withAlpha(COLORS.attention, 0.85);
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.globalAlpha = baseAlpha;
  }
  if (highlightRow !== null && highlightRow >= 0 && highlightRow < rows.length && totalW > 0) {
    const ry = options.y + highlightRow * (cellH + rowGap);
    ctx.globalAlpha = baseAlpha * highlightAlpha;
    roundRectPath(ctx, options.x - 3, ry - 3, totalW + 6, cellH + 6, 6);
    ctx.strokeStyle = COLORS.attention;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.globalAlpha = baseAlpha;
  }
  ctx.restore();
  return rects;
}

export interface MatrixGridOptions {
  x: number;
  y: number;
  values: readonly (readonly number[])[];
  cellW?: number;
  cellH?: number;
  gap?: number;
  tone?: Tone;
  lowColor?: string;
  highColor?: string;
  rowReveal?: number;
  colReveal?: number;
  rowLabels?: readonly string[] | null;
  colLabels?: readonly string[] | null;
  cellLabels?: readonly (readonly string[])[] | null;
  labelTone?: Tone;
  labelSize?: number;
  showRowLabels?: boolean;
  showColLabels?: boolean;
  highlightRow?: number | null;
  highlightCol?: number | null;
  focusCell?: { row: number; col: number; strength?: number } | null;
  alpha?: number;
  cellRadius?: number;
}

export interface MatrixGridLayout {
  x: number;
  y: number;
  cellW: number;
  cellH: number;
  gap: number;
  rows: number;
  cols: number;
  cellRect(row: number, col: number): Rect;
}

/** 分数/注意力/嵌入表热力矩阵；返回几何查询器（用于外部连线/弧线锚点）。 */
export function matrixGrid(ctx: CanvasRenderingContext2D, options: MatrixGridOptions): MatrixGridLayout {
  const cellW = options.cellW ?? 52;
  const cellH = options.cellH ?? 44;
  const gap = options.gap ?? 6;
  const values = options.values ?? [];
  const rows = values.length;
  const cols = values.reduce((max, row) => Math.max(max, row.length), 0);
  const layout: MatrixGridLayout = {
    x: options.x,
    y: options.y,
    cellW,
    cellH,
    gap,
    rows,
    cols,
    cellRect(row: number, col: number): Rect {
      return {
        x: options.x + col * (cellW + gap),
        y: options.y + row * (cellH + gap),
        w: cellW,
        h: cellH,
      };
    },
  };
  if (rows === 0 || cols === 0) return layout;
  const tone = options.tone ?? 'attention';
  const high = options.highColor ?? toneColor(tone);
  const low = options.lowColor ?? COLORS.panel;
  const rowReveal = clamp01(options.rowReveal ?? 1);
  const colReveal = clamp01(options.colReveal ?? 1);
  const showRowLabels = options.showRowLabels ?? true;
  const showColLabels = options.showColLabels ?? true;
  const labelTone = options.labelTone ?? 'text';
  const labelSize = options.labelSize ?? 18;
  const highlightRow = options.highlightRow ?? null;
  const highlightCol = options.highlightCol ?? null;
  const focusCell = options.focusCell ?? null;
  const cellRadius = options.cellRadius ?? 4;
  enter(ctx, options.alpha);
  const baseAlpha = ctx.globalAlpha;
  for (let r = 0; r < rows; r += 1) {
    const row = values[r] ?? [];
    const rowFactor = clamp01(rowReveal * rows - r);
    if (rowFactor <= 0) continue;
    for (let c = 0; c < cols; c += 1) {
      const colFactor = clamp01(colReveal * cols - c);
      const factor = Math.min(rowFactor, colFactor);
      if (factor <= 0) continue;
      const value = clamp01(row[c] ?? 0);
      const rect = layout.cellRect(r, c);
      ctx.globalAlpha = baseAlpha * factor;
      roundRectPath(ctx, rect.x, rect.y, rect.w, rect.h, cellRadius);
      ctx.fillStyle = mixHex(low, high, value);
      ctx.fill();
      ctx.strokeStyle = withAlpha(COLORS.void, 0.5);
      ctx.lineWidth = 1;
      ctx.stroke();
      const cellLabel = options.cellLabels?.[r]?.[c];
      if (cellLabel) {
        drawLabel(ctx, cellLabel, rect.x + rect.w / 2, rect.y + rect.h / 2, {
          size: labelSize,
          weight: 700,
          color: value > 0.55 ? COLORS.void : COLORS.text,
          align: 'center',
          baseline: 'middle',
          maxWidth: Math.max(0, rect.w - 6),
        });
      }
    }
  }
  if (showRowLabels && options.rowLabels) {
    for (let r = 0; r < rows; r += 1) {
      const text = options.rowLabels[r];
      if (!text) continue;
      const factor = clamp01(rowReveal * rows - r);
      if (factor <= 0) continue;
      const rect = layout.cellRect(r, 0);
      const rightX = options.x - 10;
      ctx.globalAlpha = baseAlpha * factor;
      drawLabel(ctx, text, rightX, rect.y + rect.h / 2, {
        size: labelSize,
        weight: 600,
        tone: labelTone,
        align: 'right',
        baseline: 'middle',
        maxWidth: Math.max(0, rightX - STAGE.x),
      });
    }
  }
  if (showColLabels && options.colLabels) {
    for (let c = 0; c < cols; c += 1) {
      const text = options.colLabels[c];
      if (!text) continue;
      const factor = clamp01(colReveal * cols - c);
      if (factor <= 0) continue;
      const rect = layout.cellRect(0, c);
      ctx.globalAlpha = baseAlpha * factor;
      drawLabel(ctx, text, rect.x + rect.w / 2, options.y - 8, {
        size: labelSize,
        weight: 600,
        tone: labelTone,
        align: 'center',
        baseline: 'bottom',
        maxWidth: Math.max(cellW, cellW + gap * 2),
      });
    }
  }
  ctx.globalAlpha = baseAlpha;
  if (highlightRow !== null && highlightRow >= 0 && highlightRow < rows) {
    const rr = layout.cellRect(highlightRow, 0);
    roundRectPath(
      ctx,
      rr.x - 3,
      rr.y - 3,
      cols * cellW + (cols - 1) * gap + 6,
      cellH + 6,
      cellRadius + 2,
    );
    ctx.strokeStyle = COLORS.attention;
    ctx.lineWidth = 2.2;
    ctx.stroke();
  }
  if (highlightCol !== null && highlightCol >= 0 && highlightCol < cols) {
    const cc = layout.cellRect(0, highlightCol);
    roundRectPath(
      ctx,
      cc.x - 3,
      cc.y - 3,
      cellW + 6,
      rows * cellH + (rows - 1) * gap + 6,
      cellRadius + 2,
    );
    ctx.strokeStyle = COLORS.output;
    ctx.lineWidth = 2.2;
    ctx.stroke();
  }
  if (
    focusCell &&
    focusCell.row >= 0 &&
    focusCell.row < rows &&
    focusCell.col >= 0 &&
    focusCell.col < cols
  ) {
    const strength =
      focusCell.strength === undefined ? 1 : clamp01(focusCell.strength);
    if (strength > 0) {
      const fr = layout.cellRect(focusCell.row, focusCell.col);
      ctx.globalAlpha = baseAlpha * strength;
      ctx.shadowColor = withAlpha(COLORS.attention, 0.8);
      ctx.shadowBlur = 14;
      roundRectPath(ctx, fr.x - 2, fr.y - 2, fr.w + 4, fr.h + 4, cellRadius + 2);
      ctx.strokeStyle = COLORS.attention;
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.shadowColor = 'transparent';
      ctx.globalAlpha = baseAlpha;
    }
  }
  ctx.restore();
  return layout;
}

export interface HistogramMarker {
  value: number;
  label?: string;
  tone?: Tone;
}

export interface HistogramOptions {
  x: number;
  y: number;
  w: number;
  h: number;
  bars: readonly number[];
  tone?: Tone;
  reveal?: number;
  alpha?: number;
  barGap?: number;
  highlightRange?: { from: number; to: number } | null;
  markers?: readonly HistogramMarker[];
}

/** 柱状分布直方图：reveal 自左向右生长；支持标准范围色带与均值/方差指针。 */
export function histogram(ctx: CanvasRenderingContext2D, options: HistogramOptions): Rect {
  const { x, y, w, h } = options;
  const rect: Rect = { x, y, w, h };
  if (![x, y, w, h].every(Number.isFinite) || w <= 0 || h <= 0) return rect;
  const tone = options.tone ?? 'text';
  const base = toneColor(tone);
  const reveal = clamp01(options.reveal ?? 1);
  const barGap = options.barGap ?? 3;
  const bars = options.bars ?? [];
  enter(ctx, options.alpha);
  roundRectPath(ctx, x, y, w, h, 10);
  ctx.fillStyle = withAlpha(COLORS.panel, 0.65);
  ctx.fill();
  ctx.strokeStyle = withAlpha(COLORS.line, 0.9);
  ctx.lineWidth = 1;
  ctx.stroke();

  if (options.highlightRange) {
    const from = clamp01(Math.min(options.highlightRange.from, options.highlightRange.to));
    const to = clamp01(Math.max(options.highlightRange.from, options.highlightRange.to));
    if (to > from) {
      const rx = x + w * from;
      const rw = w * (to - from);
      ctx.fillStyle = withAlpha(COLORS.trust, 0.14);
      ctx.fillRect(rx, y, rw, h);
      ctx.strokeStyle = withAlpha(COLORS.trust, 0.5);
      ctx.lineWidth = 1.2;
      ctx.setLineDash([6, 5]);
      ctx.beginPath();
      ctx.moveTo(rx, y);
      ctx.lineTo(rx, y + h);
      ctx.moveTo(rx + rw, y);
      ctx.lineTo(rx + rw, y + h);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  const n = bars.length;
  if (n > 0) {
    const slotW = (w - barGap * (n - 1)) / n;
    const barW = Math.max(1, slotW);
    for (let i = 0; i < n; i += 1) {
      const p = clamp01(reveal * n - i);
      if (p <= 0) continue;
      const value = clamp01(bars[i] ?? 0);
      const bx = x + i * (slotW + barGap);
      const barH = Math.max(0, value * h * p);
      if (barH <= 0) continue;
      ctx.fillStyle = mixHex(COLORS.panel2, base, 0.35 + 0.55 * value);
      ctx.fillRect(bx, y + h - barH, barW, barH);
    }
  }

  if (options.markers) {
    ctx.setLineDash([5, 4]);
    for (const marker of options.markers) {
      const value = clamp01(marker.value);
      const mx = x + w * value;
      const markerTone = marker.tone ?? 'attention';
      ctx.strokeStyle = withAlpha(toneColor(markerTone), 0.9);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(mx, y + 4);
      ctx.lineTo(mx, y + h - 2);
      ctx.stroke();
      ctx.setLineDash([5, 4]);
      if (marker.label) {
        drawLabel(ctx, marker.label, mx, y + 4, {
          size: 18,
          weight: 700,
          tone: markerTone,
          align: 'center',
          baseline: 'top',
          maxWidth: 120,
        });
      }
    }
    ctx.setLineDash([]);
  }
  ctx.restore();
  return rect;
}

export interface LayerStackOptions {
  x: number;
  y: number;
  w: number;
  h: number;
  layers: number;
  gap?: number;
  labels?: readonly string[] | null;
  sublabel?: string;
  tone?: Tone;
  activeLayer?: number | null;
  activeStrength?: number;
  reveal?: number;
  alpha?: number;
  radius?: number;
  labelSize?: number;
  labelTone?: Tone;
  labelSide?: 'left' | 'right' | 'inside';
  labelWidth?: number;
}

export interface LayerStackLayout {
  rect: Rect;
  blocks: Rect[];
}

/** 层堆栈：下标 0 = 最底层（靠近输入），reveal 自底向上显现。 */
export function layerStack(ctx: CanvasRenderingContext2D, options: LayerStackOptions): LayerStackLayout {
  const { x, y, w, h } = options;
  const rect: Rect = { x, y, w, h };
  const blocks: Rect[] = [];
  const count = Math.max(0, Math.floor(Number.isFinite(options.layers) ? options.layers : 0));
  if (count === 0 || !(w > 0) || !(h > 0)) return { rect, blocks };
  const gap = Math.max(0, options.gap ?? 10);
  const blockH = (h - gap * (count - 1)) / count;
  for (let i = 0; i < count; i += 1) {
    blocks.push({ x, y: y + h - (i + 1) * blockH - i * gap, w, h: blockH });
  }
  const tone = options.tone ?? 'text';
  const reveal = clamp01(options.reveal ?? 1);
  const activeLayer = options.activeLayer ?? null;
  const activeStrength =
    options.activeStrength === undefined ? 1 : clamp01(options.activeStrength);
  const labelSide = options.labelSide ?? 'left';
  const labelWidth = options.labelWidth ?? 64;
  const labelSize = options.labelSize ?? 18;
  const labelTone = options.labelTone ?? 'text';
  const innerW = Math.max(0, w - 12);
  enter(ctx, options.alpha);
  const baseAlpha = ctx.globalAlpha;
  for (let i = 0; i < count; i += 1) {
    const blockRect = blocks[i]!;
    const factor = clamp01(reveal * count - i);
    if (factor <= 0) continue;
    const active = activeLayer === i ? activeStrength : 0;
    const base = toneColor(tone);
    ctx.globalAlpha = baseAlpha * factor;
    roundRectPath(ctx, blockRect.x, blockRect.y, blockRect.w, blockRect.h, options.radius ?? 10);
    ctx.fillStyle = mixHex(COLORS.panel, COLORS.attention, 0.16 * active);
    ctx.fill();
    ctx.strokeStyle = withAlpha(mixHex(base, COLORS.attention, active), 0.5 + 0.35 * active);
    ctx.lineWidth = 1.6 + active * 1.2;
    if (active > 0) {
      ctx.shadowColor = withAlpha(COLORS.attention, 0.5 * active);
      ctx.shadowBlur = 14 * active;
    }
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.shadowColor = 'transparent';
    const cy = blockRect.y + blockRect.h / 2;
    const labelText = options.labels?.[i] ?? `L${i + 1}`;
    if (labelSide === 'inside') {
      if (options.sublabel) {
        drawLabel(ctx, labelText, blockRect.x + blockRect.w / 2, cy - 9, {
          size: labelSize,
          weight: 700,
          color: COLORS.text,
          align: 'center',
          baseline: 'middle',
          maxWidth: innerW,
        });
        drawLabel(ctx, options.sublabel, blockRect.x + blockRect.w / 2, cy + 12, {
          size: 16,
          weight: 500,
          color: withAlpha(COLORS.textDim, 0.9),
          align: 'center',
          baseline: 'middle',
          maxWidth: innerW,
        });
      } else {
        drawLabel(ctx, labelText, blockRect.x + blockRect.w / 2, cy, {
          size: labelSize,
          weight: 700,
          color: COLORS.text,
          align: 'center',
          baseline: 'middle',
          maxWidth: innerW,
        });
      }
    } else {
      const ax = labelSide === 'left' ? blockRect.x - 10 : blockRect.x + blockRect.w + 10;
      const align = labelSide === 'left' ? 'right' : 'left';
      drawLabel(ctx, labelText, ax, cy - (options.sublabel ? 8 : 0), {
        size: labelSize,
        weight: 700,
        tone: labelTone,
        align,
        baseline: 'middle',
        maxWidth: Math.max(0, labelWidth - 10),
      });
      if (options.sublabel) {
        drawLabel(ctx, options.sublabel, blockRect.x + blockRect.w / 2, cy, {
          size: 16,
          weight: 500,
          color: withAlpha(COLORS.textDim, 0.9),
          align: 'center',
          baseline: 'middle',
          maxWidth: innerW,
        });
      }
    }
  }
  ctx.restore();
  return { rect, blocks };
}

export interface CacheGridOptions {
  x: number;
  y: number;
  rows: number;
  cols: number;
  cellW?: number;
  cellH?: number;
  gapX?: number;
  gapY?: number;
  fill?: number;
  fillOrder?: 'column' | 'row';
  colTones?: readonly Tone[] | null;
  defaultTone?: Tone;
  newCol?: number | null;
  newColStrength?: number;
  highlightRow?: number | null;
  rowLabels?: readonly string[] | null;
  colLabels?: readonly string[] | null;
  labelEvery?: number;
  labelTone?: Tone;
  labelSize?: number;
  alpha?: number;
  cellRadius?: number;
}

export interface CacheGridLayout {
  x: number;
  y: number;
  cellW: number;
  cellH: number;
  gapX: number;
  gapY: number;
  rows: number;
  cols: number;
  filledCells: number;
  cellRect(row: number, col: number): Rect;
}

/** KV 缓存网格（层 × token 列）：按 fillOrder 连续填充，支持新列/行高亮与外侧行列标签。 */
export function cacheGrid(ctx: CanvasRenderingContext2D, options: CacheGridOptions): CacheGridLayout {
  const cellW = options.cellW ?? 11;
  const cellH = options.cellH ?? 26;
  const gapX = options.gapX ?? 2;
  const gapY = options.gapY ?? 6;
  const rows = Math.max(0, Math.floor(Number.isFinite(options.rows) ? options.rows : 0));
  const cols = Math.max(0, Math.floor(Number.isFinite(options.cols) ? options.cols : 0));
  const total = rows * cols;
  const fill = clamp01(options.fill ?? 1);
  const filledCells =
    total === 0 ? 0 : Math.min(total, Math.max(0, Math.floor(fill * total + 1e-9)));
  const layout: CacheGridLayout = {
    x: options.x,
    y: options.y,
    cellW,
    cellH,
    gapX,
    gapY,
    rows,
    cols,
    filledCells,
    cellRect(row: number, col: number): Rect {
      return {
        x: options.x + col * (cellW + gapX),
        y: options.y + row * (cellH + gapY),
        w: cellW,
        h: cellH,
      };
    },
  };
  if (total === 0) return layout;
  const fillOrder = options.fillOrder ?? 'column';
  const defaultTone = options.defaultTone ?? 'text';
  const labelEvery = Math.max(1, Math.floor(Number.isFinite(options.labelEvery) ? (options.labelEvery as number) : 1));
  const labelTone = options.labelTone ?? 'text';
  const labelSize = options.labelSize ?? 16;
  const cellRadius = options.cellRadius ?? 3;
  const newCol = options.newCol ?? null;
  const newColStrength = clamp01(options.newColStrength ?? 1);
  const highlightRow = options.highlightRow ?? null;
  const cellIndex = (row: number, col: number): number =>
    fillOrder === 'column' ? col * rows + row : row * cols + col;
  enter(ctx, options.alpha);
  const baseAlpha = ctx.globalAlpha;
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      const rect = layout.cellRect(r, c);
      const filled = cellIndex(r, c) < filledCells;
      const tone = options.colTones?.[c] ?? defaultTone;
      const base = toneColor(tone);
      roundRectPath(ctx, rect.x, rect.y, rect.w, rect.h, cellRadius);
      if (filled) {
        const inNewCol = newCol === c;
        ctx.fillStyle = inNewCol
          ? mixHex(COLORS.panel2, COLORS.attention, 0.55 + 0.25 * newColStrength)
          : mixHex(COLORS.panel2, base, 0.72);
      } else {
        ctx.fillStyle = withAlpha(COLORS.panel, 0.85);
      }
      ctx.fill();
      ctx.strokeStyle = filled
        ? withAlpha(newCol === c ? COLORS.attention : base, 0.55)
        : withAlpha(COLORS.line, 0.7);
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  }
  if (options.rowLabels) {
    for (let r = 0; r < rows; r += 1) {
      const text = options.rowLabels[r];
      if (!text) continue;
      const rect = layout.cellRect(r, 0);
      const rightX = options.x - 8;
      drawLabel(ctx, text, rightX, rect.y + rect.h / 2, {
        size: labelSize,
        weight: 600,
        tone: labelTone,
        align: 'right',
        baseline: 'middle',
        maxWidth: Math.max(0, rightX - STAGE.x),
      });
    }
  }
  if (options.colLabels) {
    for (let c = 0; c < cols; c += 1) {
      if (c % labelEvery !== 0) continue;
      const text = options.colLabels[c];
      if (!text) continue;
      const rect = layout.cellRect(0, c);
      const spanW = labelEvery * cellW + (labelEvery - 1) * gapX;
      drawLabel(ctx, text, rect.x + rect.w / 2, options.y - 6, {
        size: labelSize,
        weight: 600,
        tone: labelTone,
        align: 'center',
        baseline: 'bottom',
        maxWidth: Math.max(cellW, spanW, 48),
      });
    }
  }
  if (newCol !== null && newCol >= 0 && newCol < cols && newColStrength > 0) {
    let hasFilled = false;
    for (let r = 0; r < rows; r += 1) {
      if (cellIndex(r, newCol) < filledCells) {
        hasFilled = true;
        break;
      }
    }
    if (hasFilled) {
      const first = layout.cellRect(0, newCol);
      const last = layout.cellRect(rows - 1, newCol);
      ctx.globalAlpha = baseAlpha * newColStrength;
      roundRectPath(
        ctx,
        first.x - 2,
        first.y - 3,
        first.w + 4,
        last.y + last.h - first.y + 6,
        5,
      );
      ctx.strokeStyle = COLORS.attention;
      ctx.lineWidth = 2;
      ctx.shadowColor = withAlpha(COLORS.attention, 0.7);
      ctx.shadowBlur = 10;
      ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.shadowColor = 'transparent';
      ctx.globalAlpha = baseAlpha;
    }
  }
  if (highlightRow !== null && highlightRow >= 0 && highlightRow < rows) {
    const first = layout.cellRect(highlightRow, 0);
    const last = layout.cellRect(highlightRow, cols - 1);
    roundRectPath(
      ctx,
      first.x - 2,
      first.y - 3,
      last.x + last.w - first.x + 4,
      first.h + 6,
      5,
    );
    ctx.strokeStyle = COLORS.output;
    ctx.lineWidth = 1.8;
    ctx.stroke();
  }
  ctx.restore();
  return layout;
}

// ---------------------------------------------------------------------------
// 弧线 / 残差旁路 / 环 / 箭头 / 脉冲
// ---------------------------------------------------------------------------

export interface CurveGeometry {
  start: Point;
  control: Point;
  end: Point;
}

export interface ResidualLaneOptions {
  from: Point;
  to: Point;
  control?: Point;
  bow?: number;
  tone?: Tone;
  color?: string;
  weight?: number;
  progress?: number;
  alpha?: number;
  dashed?: boolean;
  arrow?: boolean;
  glow?: number;
  plus?: boolean;
  plusLabel?: string;
  plusTone?: Tone;
  plusRadius?: number;
}

/** 残差旁路弧线（默认 bow=80）；plus 为 true 时在 to 处画 ⊕ 节点，曲线结束于节点边缘。 */
export function residualLane(ctx: CanvasRenderingContext2D, options: ResidualLaneOptions): CurveGeometry {
  const from = options.from;
  const to = options.to;
  const control = options.control ?? arcControlPoint(from, to, options.bow ?? 80);
  const plus = Boolean(options.plus);
  const plusRadius = Math.max(0, options.plusRadius ?? 22);
  let end = to;
  if (plus) {
    const dx = control.x - to.x;
    const dy = control.y - to.y;
    const len = Math.hypot(dx, dy);
    if (len > 1e-6) {
      end = { x: to.x + (dx / len) * plusRadius, y: to.y + (dy / len) * plusRadius };
    } else {
      const fdx = from.x - to.x;
      const fdy = from.y - to.y;
      const flen = Math.hypot(fdx, fdy);
      if (flen > 1e-6) {
        end = { x: to.x + (fdx / flen) * plusRadius, y: to.y + (fdy / flen) * plusRadius };
      }
    }
  }
  const geometry: CurveGeometry = { start: from, control, end };
  const tone = options.tone ?? 'value';
  const color = options.color ?? toneColor(tone);
  const lineWidth = options.weight ?? 2.5;
  const progress = clamp01(options.progress ?? 1);
  const dashed = Boolean(options.dashed);
  const arrow = options.arrow ?? true;
  const glow = options.glow ?? 0;
  const hasCurve = progress > 0 && (Math.abs(from.x - end.x) > 1e-9 || Math.abs(from.y - end.y) > 1e-9);
  if (!hasCurve && !plus) return geometry;
  enter(ctx, options.alpha);
  if (hasCurve) {
    ctx.strokeStyle = color;
    ctx.lineWidth = lineWidth;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.setLineDash(dashed ? [8, 6] : []);
    if (glow > 0) {
      ctx.shadowColor = withAlpha(color, 0.75);
      ctx.shadowBlur = glow;
    }
    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    if (progress >= 1) {
      ctx.quadraticCurveTo(control.x, control.y, end.x, end.y);
    } else {
      const split = splitQuadratic(from, control, end, progress);
      ctx.quadraticCurveTo(split.control.x, split.control.y, split.end.x, split.end.y);
    }
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.shadowColor = 'transparent';
    if (arrow && progress >= 1) {
      drawArrowHead(ctx, end, { x: end.x - control.x, y: end.y - control.y }, 12, color);
    }
  }
  if (plus) {
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.arc(to.x, to.y, plusRadius, 0, Math.PI * 2);
    ctx.fillStyle = mixHex(COLORS.panel, COLORS.attention, 0.18);
    ctx.shadowColor = withAlpha(COLORS.attention, 0.45);
    ctx.shadowBlur = 12;
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.shadowColor = 'transparent';
    ctx.strokeStyle = COLORS.attention;
    ctx.lineWidth = 2.2;
    ctx.stroke();
    const plusLabel = options.plusLabel ?? '⊕';
    drawLabel(ctx, plusLabel, to.x, to.y, {
      size: Math.max(16, plusRadius),
      weight: 700,
      tone: options.plusTone ?? 'value',
      align: 'center',
      baseline: 'middle',
      maxWidth: Math.max(0, plusRadius * 2 - 8),
    });
  }
  ctx.restore();
  return geometry;
}

export interface ArcOptions {
  from: Point;
  to: Point;
  control?: Point;
  bow?: number;
  tone?: Tone;
  color?: string;
  weight?: number;
  lineWidth?: number;
  alpha?: number;
  progress?: number;
  arrow?: boolean;
  arrowSize?: number;
  dashed?: boolean;
  glow?: number;
  label?: string;
  labelTone?: Tone;
  labelSize?: number;
  labelOffset?: number;
}

/** 注意力弧线（默认 bow=-60，weight 0..1 映射线宽 1.5 + 8.5*weight）。 */
export function arc(ctx: CanvasRenderingContext2D, options: ArcOptions): CurveGeometry {
  const from = options.from;
  const to = options.to;
  const control = options.control ?? arcControlPoint(from, to, options.bow ?? -60);
  const geometry: CurveGeometry = { start: from, control, end: to };
  const progress = clamp01(options.progress ?? 1);
  if (progress <= 0) return geometry;
  const tone = options.tone ?? 'attention';
  const color = options.color ?? toneColor(tone);
  const lineWidth = options.lineWidth ?? 1.5 + 8.5 * clamp01(options.weight ?? 0.3);
  enter(ctx, options.alpha);
  ctx.strokeStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.setLineDash(options.dashed ? [8, 6] : []);
  if ((options.glow ?? 0) > 0) {
    ctx.shadowColor = withAlpha(color, 0.75);
    ctx.shadowBlur = options.glow as number;
  }
  ctx.beginPath();
  ctx.moveTo(from.x, from.y);
  if (progress >= 1) {
    ctx.quadraticCurveTo(control.x, control.y, to.x, to.y);
  } else {
    const split = splitQuadratic(from, control, to, progress);
    ctx.quadraticCurveTo(split.control.x, split.control.y, split.end.x, split.end.y);
  }
  ctx.stroke();
  ctx.shadowBlur = 0;
  ctx.shadowColor = 'transparent';
  if ((options.arrow ?? true) && progress >= 1) {
    drawArrowHead(ctx, to, { x: to.x - control.x, y: to.y - control.y }, options.arrowSize ?? 12, color);
  }
  if (options.label) {
    const labelFade = clamp01((progress - 0.35) / 0.3);
    if (labelFade > 0) {
      const mid = arcPointAt(from, control, to, 0.5);
      const tx = to.x - from.x;
      const ty = to.y - from.y;
      const len = Math.hypot(tx, ty) || 1;
      const nx = -ty / len;
      const ny = tx / len;
      const offset = options.labelOffset ?? 14;
      drawLabel(ctx, options.label, mid.x + nx * offset, mid.y + ny * offset, {
        size: options.labelSize ?? 18,
        weight: 700,
        tone: options.labelTone ?? tone,
        align: 'center',
        baseline: 'middle',
        maxWidth: 160,
        alpha: labelFade,
      });
    }
  }
  ctx.restore();
  return geometry;
}

export interface RingOptions {
  cx: number;
  cy: number;
  radius: number;
  weight?: number;
  lineWidth?: number;
  tone?: Tone;
  color?: string;
  alpha?: number;
  progress?: number;
  dashed?: boolean;
  glow?: number;
  label?: string;
  labelTone?: Tone;
  labelSize?: number;
}

/** 自注意力环/权重环（查询=目标时替代退化弧线）。 */
export function ring(ctx: CanvasRenderingContext2D, options: RingOptions): void {
  const progress = clamp01(options.progress ?? 1);
  if (progress <= 0) return;
  const radius = Math.max(0, options.radius);
  if (!(radius > 0)) return;
  const tone = options.tone ?? 'attention';
  const color = options.color ?? toneColor(tone);
  const lineWidth =
    options.lineWidth ??
    (options.weight !== undefined ? 1.5 + 8.5 * clamp01(options.weight) : 3);
  enter(ctx, options.alpha);
  ctx.strokeStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.lineCap = 'round';
  ctx.setLineDash(options.dashed ? [8, 6] : []);
  if ((options.glow ?? 0) > 0) {
    ctx.shadowColor = withAlpha(color, 0.75);
    ctx.shadowBlur = options.glow as number;
  }
  ctx.beginPath();
  ctx.arc(options.cx, options.cy, radius, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * progress);
  ctx.stroke();
  ctx.shadowBlur = 0;
  ctx.shadowColor = 'transparent';
  if (options.label) {
    const fade = clamp01((progress - 0.2) / 0.3);
    if (fade > 0) {
      drawLabel(ctx, options.label, options.cx, options.cy, {
        size: options.labelSize ?? 18,
        weight: 700,
        tone: options.labelTone ?? tone,
        align: 'center',
        baseline: 'middle',
        maxWidth: Math.max(0, radius * 2 - 8),
        alpha: fade,
      });
    }
  }
  ctx.restore();
}

export interface FlowArrowOptions {
  points: readonly Point[];
  tone?: Tone;
  color?: string;
  width?: number;
  alpha?: number;
  progress?: number;
  arrow?: boolean;
  arrowSize?: number;
  dashed?: boolean;
  glow?: number;
}

/** 折线流程箭头；progress 沿路径流动绘制。 */
export function flowArrow(ctx: CanvasRenderingContext2D, options: FlowArrowOptions): void {
  const points = options.points;
  if (!points || points.length < 2) return;
  const progress = clamp01(options.progress ?? 1);
  if (progress <= 0) return;
  const lengths: number[] = [];
  let total = 0;
  for (let i = 1; i < points.length; i += 1) {
    const a = points[i - 1]!;
    const b = points[i]!;
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    lengths.push(len);
    total += len;
  }
  if (!(total > 1e-6)) return;
  const target = total * progress;
  let accumulated = 0;
  const drawn: Point[] = [points[0]!];
  let direction: Point = { x: 1, y: 0 };
  for (let i = 0; i < lengths.length; i += 1) {
    const segLen = lengths[i]!;
    const a = points[i]!;
    const b = points[i + 1]!;
    if (segLen <= 1e-9) continue;
    direction = { x: b.x - a.x, y: b.y - a.y };
    if (accumulated + segLen <= target + 1e-9) {
      accumulated += segLen;
      drawn.push(b);
      if (accumulated >= target - 1e-9) break;
    } else {
      const t = clamp01((target - accumulated) / segLen);
      drawn.push({ x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t) });
      accumulated = target;
      break;
    }
  }
  const tone = options.tone ?? 'text';
  const color = options.color ?? toneColor(tone);
  enter(ctx, options.alpha);
  ctx.strokeStyle = color;
  ctx.lineWidth = options.width ?? 2.5;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.setLineDash(options.dashed ? [8, 6] : []);
  if ((options.glow ?? 0) > 0) {
    ctx.shadowColor = withAlpha(color, 0.75);
    ctx.shadowBlur = options.glow as number;
  }
  ctx.beginPath();
  ctx.moveTo(drawn[0]!.x, drawn[0]!.y);
  for (let i = 1; i < drawn.length; i += 1) {
    ctx.lineTo(drawn[i]!.x, drawn[i]!.y);
  }
  ctx.stroke();
  ctx.shadowBlur = 0;
  ctx.shadowColor = 'transparent';
  if ((options.arrow ?? true) && progress >= 1) {
    drawArrowHead(ctx, points[points.length - 1]!, direction, options.arrowSize ?? 12, color);
  }
  ctx.restore();
}

export interface PulseOptions {
  path: readonly Point[];
  p: number;
  tone?: Tone;
  color?: string;
  radius?: number;
  alpha?: number;
  glow?: number;
  trail?: number;
}

/** 沿折线路径移动的数据脉冲（含可选拖尾），返回当前位置。 */
export function pulse(ctx: CanvasRenderingContext2D, options: PulseOptions): Point {
  const path = options.path ?? [];
  const p = clamp01(options.p ?? 0);
  const position = pointOnPolyline(path, p);
  if (path.length === 0) return position;
  const tone = options.tone ?? 'attention';
  const color = options.color ?? toneColor(tone);
  const radius = Math.max(0, options.radius ?? 6);
  const trail = options.trail === undefined ? 0.12 : clamp01(options.trail);
  const glow = options.glow === undefined ? 16 : Math.max(0, options.glow);
  enter(ctx, options.alpha);
  if (trail > 0 && p > 0 && radius > 0) {
    const from = Math.max(0, p - trail);
    const samples = 8;
    const first = pointOnPolyline(path, from);
    ctx.beginPath();
    ctx.moveTo(first.x, first.y);
    for (let i = 1; i <= samples; i += 1) {
      const q = from + ((p - from) * i) / samples;
      const pt = pointOnPolyline(path, q);
      ctx.lineTo(pt.x, pt.y);
    }
    ctx.strokeStyle = withAlpha(color, 0.45);
    ctx.lineWidth = Math.max(1, radius * 1.4);
    ctx.lineCap = 'round';
    ctx.setLineDash([]);
    ctx.stroke();
  }
  if (radius > 0) {
    if (glow > 0) {
      ctx.shadowColor = withAlpha(color, 0.85);
      ctx.shadowBlur = glow;
    }
    ctx.beginPath();
    ctx.arc(position.x, position.y, radius * 2.1, 0, Math.PI * 2);
    ctx.fillStyle = withAlpha(color, 0.22);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.shadowColor = 'transparent';
    ctx.beginPath();
    ctx.arc(position.x, position.y, radius, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
  }
  ctx.restore();
  return position;
}

// ---------------------------------------------------------------------------
// 节点图 / 代码标签
// ---------------------------------------------------------------------------

export interface GraphNode {
  id: string;
  label: string;
  x: number;
  y: number;
  tone?: Tone;
  active?: number;
  alpha?: number;
  r?: number;
  sub?: string;
}

export interface GraphEdge {
  from: string;
  to: string;
  weight?: number;
  tone?: Tone;
  progress?: number;
  bow?: number;
  control?: Point;
  arrow?: boolean;
  alpha?: number;
  label?: string;
}

export interface NodeGraphOptions {
  nodes: readonly GraphNode[];
  edges?: readonly GraphEdge[];
  alpha?: number;
  labelSize?: number;
}

/** 圆形节点 + 边（先画边再画节点）；返回各节点中心坐标。 */
export function nodeGraph(ctx: CanvasRenderingContext2D, options: NodeGraphOptions): Record<string, Point> {
  const centers: Record<string, Point> = {};
  for (const node of options.nodes ?? []) centers[node.id] = { x: node.x, y: node.y };
  if (Object.keys(centers).length === 0) return centers;
  enter(ctx, options.alpha);
  const baseAlpha = ctx.globalAlpha;
  for (const edge of options.edges ?? []) {
    const a = centers[edge.from];
    const b = centers[edge.to];
    if (!a || !b) continue;
    const progress = clamp01(edge.progress ?? 1);
    if (progress <= 0) continue;
    const tone = edge.tone ?? 'text';
    const color = toneColor(tone);
    const lineWidth = 1.5 + 8.5 * clamp01(edge.weight ?? 0.4);
    const control = edge.control ?? arcControlPoint(a, b, edge.bow ?? -40);
    ctx.globalAlpha = baseAlpha * clamp01(edge.alpha ?? 1);
    ctx.strokeStyle = color;
    ctx.lineWidth = lineWidth;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    if (progress >= 1) {
      ctx.quadraticCurveTo(control.x, control.y, b.x, b.y);
    } else {
      const split = splitQuadratic(a, control, b, progress);
      ctx.quadraticCurveTo(split.control.x, split.control.y, split.end.x, split.end.y);
    }
    ctx.stroke();
    if ((edge.arrow ?? true) && progress >= 1) {
      drawArrowHead(ctx, b, { x: b.x - control.x, y: b.y - control.y }, 11, color);
    }
    if (edge.label) {
      const mid = arcPointAt(a, control, b, 0.5);
      const tx = b.x - a.x;
      const ty = b.y - a.y;
      const len = Math.hypot(tx, ty) || 1;
      const nx = -ty / len;
      const ny = tx / len;
      drawLabel(ctx, edge.label, mid.x + nx * 16, mid.y + ny * 16, {
        size: 18,
        weight: 600,
        tone,
        align: 'center',
        baseline: 'middle',
        maxWidth: 140,
      });
    }
  }
  for (const node of options.nodes ?? []) {
    const tone = node.tone ?? 'text';
    const base = toneColor(tone);
    const active = clamp01(node.active ?? 0);
    const r = node.r ?? 30;
    ctx.globalAlpha = baseAlpha * clamp01(node.alpha ?? 1);
    ctx.beginPath();
    ctx.arc(node.x, node.y, r, 0, Math.PI * 2);
    ctx.fillStyle = mixHex(COLORS.panel2, base, 0.18 + 0.6 * active);
    if (active > 0) {
      ctx.shadowColor = withAlpha(COLORS.attention, 0.55 * active);
      ctx.shadowBlur = 16 * active;
    }
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.shadowColor = 'transparent';
    ctx.strokeStyle = withAlpha(base, 0.6 + 0.35 * active);
    ctx.lineWidth = 2 + active * 1.5;
    ctx.stroke();
    drawLabel(ctx, node.label, node.x, node.y, {
      size: options.labelSize ?? 18,
      weight: 700,
      color: COLORS.text,
      align: 'center',
      baseline: 'middle',
      // 节点圆较小时允许标签略超出圆外，避免常见短词（如 softmax / concat）被截断。
      maxWidth: Math.max(r * 2 - 8, 120),
    });
    if (node.sub) {
      drawLabel(ctx, node.sub, node.x, node.y + r + 8, {
        size: 16,
        weight: 500,
        tone: 'neutral',
        align: 'center',
        baseline: 'top',
        maxWidth: Math.max(0, r * 2 + 40),
      });
    }
  }
  ctx.restore();
  return centers;
}

export interface CodeLabelOptions {
  x: number;
  y: number;
  text: string;
  size?: number;
  weight?: number;
  tone?: Tone;
  color?: string;
  align?: 'left' | 'center' | 'right';
  baseline?: 'top' | 'middle' | 'alphabetic' | 'bottom';
  alpha?: number;
  pill?: boolean;
  active?: number;
  maxWidth?: number;
}

/** 代码/公式短标签（QKᵀ、softmax、×V 等），可带药丸底与高亮描边。 */
export function codeLabel(ctx: CanvasRenderingContext2D, options: CodeLabelOptions): LabelRect {
  const align = options.align ?? 'center';
  const weight = Number.isFinite(options.weight) ? (options.weight as number) : 700;
  const size = Number.isFinite(options.size) ? (options.size as number) : 24;
  const tone = options.tone ?? 'text';
  const color = options.color ?? toneColor(tone);
  const baseline = options.baseline ?? 'middle';
  const active = clamp01(options.active ?? 0);
  const pill = Boolean(options.pill) || active > 0;
  const safe = labelSafeWidth(options.x, align);
  const maxWidth =
    options.maxWidth === undefined
      ? safe
      : Math.min(Math.max(0, Number.isFinite(options.maxWidth) ? options.maxWidth : 0), safe);
  const fitted = fitLabelText(ctx, String(options.text ?? ''), maxWidth, size, 16, weight);
  const baseLeft =
    align === 'center' ? options.x - fitted.width / 2 : align === 'right' ? options.x - fitted.width : options.x;
  if (fitted.text.length === 0) {
    return { x: baseLeft, y: options.y, w: 0, h: fitted.size, size: fitted.size, text: '' };
  }
  if (!pill) {
    return drawLabel(ctx, options.text, options.x, options.y, {
      size,
      weight,
      tone,
      color: options.color,
      align,
      baseline,
      alpha: options.alpha,
      maxWidth: options.maxWidth,
    });
  }
  const padX = 16;
  const padY = 9;
  const pillW = fitted.width + padX * 2;
  const pillH = fitted.size + padY * 2;
  let pillX =
    align === 'center'
      ? options.x - pillW / 2
      : align === 'right'
        ? options.x - fitted.width - padX
        : options.x - padX;
  pillX = clamp(pillX, STAGE.x, Math.max(STAGE.x, STAGE.right - pillW));
  let pillY: number;
  if (baseline === 'middle') pillY = options.y - pillH / 2;
  else if (baseline === 'top') pillY = options.y - padY;
  else if (baseline === 'bottom') pillY = options.y - fitted.size - padY;
  else pillY = options.y - fitted.size * 0.8 - padY;
  enter(ctx, options.alpha);
  if (active > 0) {
    ctx.shadowColor = withAlpha(COLORS.attention, 0.6 * active);
    ctx.shadowBlur = 16 * active;
  }
  roundRectPath(ctx, pillX, pillY, pillW, pillH, pillH / 2);
  ctx.fillStyle = COLORS.panel2;
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.shadowColor = 'transparent';
  ctx.strokeStyle = withAlpha(mixHex(color, COLORS.attention, active), 0.55 + 0.35 * active);
  ctx.lineWidth = 1.5 + active;
  ctx.stroke();
  ctx.restore();
  return drawLabel(ctx, options.text, options.x, options.y, {
    size: fitted.size,
    weight,
    tone,
    color: options.color,
    align,
    baseline,
    alpha: options.alpha,
    maxWidth: options.maxWidth,
  });
}
