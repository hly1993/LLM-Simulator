// 第 04 集 · 词元与嵌入：机制示意图场景与确定性绘制。
// 只依赖共享机制原语；不读取随机数、墙钟、网络或存储。
import type { SeriesEpisode } from '../../types';
import {
  COLORS,
  clamp01,
  codeLabel,
  drawLabel,
  easeInOutCubic,
  easeOutCubic,
  fadeIn,
  flowArrow,
  lerp,
  matrixGrid,
  panel,
  progress01,
  pulse,
  tokenChip,
  vectorBar,
  vectorStack,
  windowEnvelope,
  withAlpha,
  type Tone,
} from '../kit';

/** 确定性伪随机样式数值矩阵（纯函数，无随机数/墙钟）。 */
function seededMatrix(rows: number, cols: number, seed: number): number[][] {
  const out: number[][] = [];
  for (let r = 0; r < rows; r += 1) {
    const row: number[] = [];
    for (let c = 0; c < cols; c += 1) {
      const value = 0.5 + 0.42 * Math.sin(seed + r * 1.37 + c * 0.71);
      row.push(Math.round(clamp01(value) * 100) / 100);
    }
    out.push(row);
  }
  return out;
}

// ---------------------------------------------------------------------------
// 1. text-to-tokens：字符块 → BPE 合并 → 词元块与编号
// ---------------------------------------------------------------------------

const CHARS = ['小', '猫', '追', '小', '狗'];
const CHAR_X = [220, 332, 444, 556, 668];
const CHAR_Y = 200;
const CHAR_W = 88;
const CHAR_H = 80;

interface TokenSpec {
  label: string;
  sub: string;
  x: number;
  w: number;
  tone: Tone;
  appear: number;
  step: string;
  rowCenter: number;
}

const TOKENS: readonly TokenSpec[] = [
  { label: '小猫', sub: 'T01', x: 240, w: 160, tone: 'text', appear: 2.0, step: '合并 1', rowCenter: 314 },
  { label: '追', sub: 'T02', x: 414, w: 140, tone: 'attention', appear: 3.0, step: '单字', rowCenter: 408 },
  { label: '小狗', sub: 'T03', x: 568, w: 160, tone: 'output', appear: 4.0, step: '合并 2', rowCenter: 502 },
];

function drawTextToTokens(ctx: CanvasRenderingContext2D, t: number): void {
  drawLabel(ctx, '字符', 120, 240, { size: 22, weight: 700, tone: 'neutral', alpha: fadeIn(t, 0.1, 0.3) });

  for (let i = 0; i < CHARS.length; i += 1) {
    const alpha = fadeIn(t, 0.15 + i * 0.28, 0.35);
    if (alpha <= 0.01) continue;
    const mergeAt = i <= 1 ? 2.55 : i === 2 ? 3.55 : 4.55;
    const dim = 0.85 * fadeIn(t, mergeAt, 0.4);
    tokenChip(ctx, {
      x: CHAR_X[i]!,
      y: CHAR_Y,
      w: CHAR_W,
      h: CHAR_H,
      label: CHARS[i]!,
      tone: 'text',
      labelSize: 36,
      radius: 14,
      alpha,
      dim,
    });
  }

  const pair1 = windowEnvelope(t, 1.35, 2.95, 0.25);
  if (pair1 > 0.01) {
    panel(ctx, {
      x: 210,
      y: 190,
      w: 220,
      h: 100,
      fill: 'none',
      stroke: withAlpha(COLORS.attention, 0.9),
      lineWidth: 2.6,
      radius: 18,
      glow: 12,
      alpha: pair1,
    });
    drawLabel(ctx, '合并 1', 320, 170, { size: 20, weight: 700, tone: 'attention', align: 'center', alpha: pair1 });
  }
  const pair2 = windowEnvelope(t, 3.35, 4.95, 0.25);
  if (pair2 > 0.01) {
    panel(ctx, {
      x: 546,
      y: 190,
      w: 220,
      h: 100,
      fill: 'none',
      stroke: withAlpha(COLORS.attention, 0.9),
      lineWidth: 2.6,
      radius: 18,
      glow: 12,
      alpha: pair2,
    });
    drawLabel(ctx, '合并 2', 656, 170, { size: 20, weight: 700, tone: 'attention', align: 'center', alpha: pair2 });
  }

  const arrow1 = progress01(t, 1.75, 0.5);
  if (arrow1 > 0) {
    flowArrow(ctx, { points: [{ x: 320, y: 294 }, { x: 320, y: 420 }], tone: 'attention', width: 2.4, progress: arrow1 });
  }
  const arrowMid = progress01(t, 2.8, 0.45);
  if (arrowMid > 0) {
    flowArrow(ctx, { points: [{ x: 486, y: 294 }, { x: 486, y: 420 }], tone: 'neutral', width: 2.4, progress: arrowMid });
  }
  const arrow2 = progress01(t, 3.75, 0.5);
  if (arrow2 > 0) {
    flowArrow(ctx, { points: [{ x: 656, y: 294 }, { x: 656, y: 420 }], tone: 'attention', width: 2.4, progress: arrow2 });
  }

  for (let i = 0; i < TOKENS.length; i += 1) {
    const token = TOKENS[i]!;
    const alpha = fadeIn(t, token.appear, 0.45);
    if (alpha <= 0.01) continue;
    const active = windowEnvelope(t, 5.7 + i * 0.7, 6.35 + i * 0.7, 0.15);
    tokenChip(ctx, {
      x: token.x,
      y: 430,
      w: token.w,
      h: 84,
      label: token.label,
      sub: token.sub,
      tone: token.tone,
      labelSize: 30,
      subSize: 18,
      radius: 14,
      alpha,
      active,
    });
  }

  const panelAlpha = fadeIn(t, 0.25, 0.6);
  if (panelAlpha > 0.01) {
    panel(ctx, {
      x: 860,
      y: 190,
      w: 620,
      h: 410,
      radius: 18,
      fill: withAlpha(COLORS.panel, 0.82),
      stroke: COLORS.line,
      alpha: panelAlpha,
    });
    drawLabel(ctx, 'BPE', 890, 234, { size: 28, weight: 700, tone: 'attention', alpha: panelAlpha });
    drawLabel(ctx, '词表 ID', 1450, 234, { size: 20, weight: 600, tone: 'neutral', align: 'right', alpha: panelAlpha });
  }

  for (let i = 0; i < TOKENS.length; i += 1) {
    const token = TOKENS[i]!;
    const rowAlpha = fadeIn(t, 2.4 + i * 0.85, 0.45);
    if (rowAlpha <= 0.01) continue;
    const active = windowEnvelope(t, 5.7 + i * 0.7, 6.35 + i * 0.7, 0.15);
    const cy = token.rowCenter;
    tokenChip(ctx, {
      x: 890,
      y: cy - 28,
      w: 130,
      h: 56,
      label: token.label,
      tone: token.tone,
      labelSize: 26,
      alpha: rowAlpha,
      active,
    });
    flowArrow(ctx, { points: [{ x: 1032, y: cy }, { x: 1136, y: cy }], tone: 'neutral', width: 2.2, alpha: rowAlpha });
    tokenChip(ctx, {
      x: 1150,
      y: cy - 26,
      w: 104,
      h: 52,
      label: token.sub,
      tone: 'attention',
      labelSize: 24,
      alpha: rowAlpha,
      active,
    });
    drawLabel(ctx, token.step, 1310, cy, { size: 20, weight: 600, tone: 'neutral', alpha: rowAlpha });
  }
}

// ---------------------------------------------------------------------------
// 2. embedding-lookup：嵌入表按行号高亮 → 抽出整行 → 展开为向量条
// ---------------------------------------------------------------------------

const TABLE_VALUES = seededMatrix(8, 10, 0.7);
const TABLE_ROWS = ['T01', 'T02', 'T03', 'T04', 'T05', 'T06', 'T07', 'T08'];
const TABLE_COLS = ['d1', 'd2', 'd3', 'd4', 'd5', 'd6', 'd7', 'd8', 'd9', 'd10'];
const EXTRACT_DUR = 2.2;

interface LookupSpec {
  label: string;
  sub: string;
  tone: Tone;
  row: number;
  chipY: number;
  barY: number;
  start: number;
}

const LOOKUPS: readonly LookupSpec[] = [
  { label: '小猫', sub: 'T01', tone: 'text', row: 0, chipY: 286, barY: 293, start: 0.9 },
  { label: '追', sub: 'T02', tone: 'attention', row: 1, chipY: 420, barY: 427, start: 3.4 },
  { label: '小狗', sub: 'T03', tone: 'output', row: 2, chipY: 554, barY: 561, start: 6.0 },
];

function drawEmbeddingLookup(ctx: CanvasRenderingContext2D, t: number): void {
  const tableAlpha = fadeIn(t, 0.15, 0.55);
  drawLabel(ctx, '嵌入表', 210, 196, { size: 28, weight: 700, tone: 'text', alpha: tableAlpha });
  drawLabel(ctx, 'd_model = 10', 1490, 196, {
    size: 22,
    weight: 700,
    tone: 'output',
    align: 'right',
    alpha: fadeIn(t, 0.5, 0.5),
  });
  drawLabel(ctx, '向量', 1210, 252, { size: 20, weight: 600, tone: 'output', alpha: fadeIn(t, 0.6, 0.5) });

  let activeRow: number | null = null;
  for (const item of LOOKUPS) {
    const p = progress01(t, item.start, EXTRACT_DUR);
    if (p > 0.02 && p < 0.72) activeRow = item.row;
  }

  const layout = matrixGrid(ctx, {
    x: 210,
    y: 260,
    values: TABLE_VALUES,
    cellW: 68,
    cellH: 42,
    gap: 8,
    tone: 'attention',
    rowReveal: progress01(t, 0.15, 0.6),
    colReveal: progress01(t, 0.15, 0.6),
    rowLabels: TABLE_ROWS,
    colLabels: TABLE_COLS,
    labelSize: 16,
    highlightRow: activeRow,
    alpha: tableAlpha,
  });

  for (const item of LOOKUPS) {
    const started = fadeIn(t, item.start + 0.05, 0.3);
    if (started <= 0.01) continue;
    const first = layout.cellRect(item.row, 0);
    const last = layout.cellRect(item.row, 9);
    panel(ctx, {
      x: first.x - 4,
      y: first.y - 4,
      w: last.x + last.w - first.x + 8,
      h: first.h + 8,
      fill: 'none',
      stroke: withAlpha(COLORS.attention, 0.5),
      lineWidth: 2,
      radius: 8,
      alpha: started,
    });
  }

  for (const item of LOOKUPS) {
    const p = progress01(t, item.start, EXTRACT_DUR);
    const values = TABLE_VALUES[item.row]!;
    const rowY = 260 + item.row * 50;
    const moveP = easeInOutCubic(clamp01((p - 0.12) / 0.55));
    if (moveP > 0 && moveP < 1) {
      vectorBar(ctx, {
        x: lerp(210, 1210, moveP),
        y: lerp(rowY, item.barY, moveP),
        values,
        cellW: lerp(68, 24, moveP),
        cellH: lerp(42, 40, moveP),
        gap: lerp(8, 4, moveP),
        tone: item.tone,
      });
    }
    const chipAlpha = fadeIn(t, item.start + 1.15, 0.4);
    if (chipAlpha > 0.01) {
      tokenChip(ctx, {
        x: 1030,
        y: item.chipY,
        w: 150,
        h: 54,
        label: item.label,
        sub: item.sub,
        tone: item.tone,
        labelSize: 26,
        subSize: 16,
        alpha: chipAlpha,
        active: windowEnvelope(t, item.start + 0.9, item.start + 1.8, 0.2),
      });
    }
    const reveal = progress01(t, item.start + 1.35, 0.45);
    if (reveal > 0) {
      vectorBar(ctx, {
        x: 1210,
        y: item.barY,
        values,
        cellW: 24,
        cellH: 40,
        gap: 4,
        tone: item.tone,
        reveal,
      });
    }
  }
}

// ---------------------------------------------------------------------------
// 3. vector-space：向量落点、相似靠近连线、成簇与相似度读数
// ---------------------------------------------------------------------------

interface SpacePoint {
  label: string;
  tone: Tone;
  start: { x: number; y: number };
  end: { x: number; y: number };
  labelDy: number;
  moveStart: number;
  moveDur: number;
  appear: number;
  color: string;
}

const SPACE_POINTS: readonly SpacePoint[] = [
  {
    label: '你好',
    tone: 'text',
    start: { x: 360, y: 280 },
    end: { x: 600, y: 350 },
    labelDy: -34,
    moveStart: 0.8,
    moveDur: 2.6,
    appear: 0.2,
    color: COLORS.context,
  },
  {
    label: '您好',
    tone: 'text',
    start: { x: 1040, y: 280 },
    end: { x: 700, y: 410 },
    labelDy: 32,
    moveStart: 0.8,
    moveDur: 2.6,
    appear: 0.35,
    color: COLORS.context,
  },
  {
    label: '猫',
    tone: 'image',
    start: { x: 380, y: 620 },
    end: { x: 880, y: 540 },
    labelDy: -34,
    moveStart: 4.2,
    moveDur: 2.4,
    appear: 0.5,
    color: COLORS.image,
  },
  {
    label: '狗',
    tone: 'image',
    start: { x: 1080, y: 640 },
    end: { x: 960, y: 590 },
    labelDy: 32,
    moveStart: 4.2,
    moveDur: 2.4,
    appear: 0.65,
    color: COLORS.image,
  },
];

interface ReadoutSpec {
  pair: string;
  endValue: number;
  start: number;
  dur: number;
  rowY: number;
  tone: Tone;
}

const READOUTS: readonly ReadoutSpec[] = [
  { pair: '你好·您好', endValue: 0.92, start: 3.4, dur: 0.9, rowY: 300, tone: 'attention' },
  { pair: '猫·狗', endValue: 0.86, start: 6.6, dur: 0.8, rowY: 380, tone: 'image' },
  { pair: '你好·猫', endValue: 0.12, start: 7.0, dur: 0.8, rowY: 460, tone: 'neutral' },
];

function spacePosition(point: SpacePoint, t: number): { x: number; y: number; alpha: number } {
  const alpha = fadeIn(t, point.appear, 0.4);
  const move = easeInOutCubic(progress01(t, point.moveStart, point.moveDur));
  return {
    x: lerp(point.start.x, point.end.x, move),
    y: lerp(point.start.y, point.end.y, move),
    alpha,
  };
}

function drawClusterRing(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  color: string,
  progress: number,
): void {
  if (progress <= 0) return;
  const scale = easeOutCubic(progress);
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx * scale, ry * scale, 0, 0, Math.PI * 2);
  ctx.strokeStyle = withAlpha(color, 0.5 * Math.min(1, progress * 2));
  ctx.lineWidth = 2;
  ctx.setLineDash([9, 7]);
  ctx.stroke();
  ctx.restore();
}

function drawVectorSpace(ctx: CanvasRenderingContext2D, t: number): void {
  const panelAlpha = fadeIn(t, 0.1, 0.5);
  drawLabel(ctx, '向量空间', 200, 170, { size: 28, weight: 700, tone: 'text', alpha: panelAlpha });
  panel(ctx, {
    x: 200,
    y: 200,
    w: 960,
    h: 500,
    radius: 20,
    fill: withAlpha(COLORS.panel, 0.62),
    stroke: COLORS.line,
    alpha: panelAlpha,
  });

  if (panelAlpha > 0.01) {
    ctx.save();
    ctx.globalAlpha = 0.55 * panelAlpha;
    ctx.strokeStyle = withAlpha(COLORS.grid, 0.9);
    ctx.lineWidth = 1;
    for (let gx = 320; gx < 1160; gx += 120) {
      ctx.beginPath();
      ctx.moveTo(gx, 210);
      ctx.lineTo(gx, 690);
      ctx.stroke();
    }
    for (let gy = 320; gy < 700; gy += 120) {
      ctx.beginPath();
      ctx.moveTo(210, gy);
      ctx.lineTo(1150, gy);
      ctx.stroke();
    }
    ctx.restore();
  }

  const axesP = progress01(t, 0.2, 0.7);
  if (axesP > 0) {
    flowArrow(ctx, { points: [{ x: 240, y: 660 }, { x: 1120, y: 660 }], tone: 'neutral', width: 2, progress: axesP });
    flowArrow(ctx, { points: [{ x: 240, y: 660 }, { x: 240, y: 230 }], tone: 'neutral', width: 2, progress: axesP });
    drawLabel(ctx, 'x1', 1132, 660, { size: 18, weight: 600, tone: 'neutral', alpha: axesP });
    drawLabel(ctx, 'x2', 254, 228, { size: 18, weight: 600, tone: 'neutral', alpha: axesP });
  }

  const pos = SPACE_POINTS.map((point) => spacePosition(point, t));

  for (let i = 0; i < SPACE_POINTS.length; i += 1) {
    const p = pos[i]!;
    if (p.alpha <= 0.01) continue;
    flowArrow(ctx, {
      points: [{ x: 240, y: 660 }, { x: p.x, y: p.y }],
      tone: 'neutral',
      width: 1.4,
      arrow: false,
      alpha: 0.33 * p.alpha,
    });
  }

  const conn1 = progress01(t, 3.4, 0.6);
  if (conn1 > 0) {
    const a = pos[0]!;
    const b = pos[1]!;
    flowArrow(ctx, {
      points: [{ x: a.x, y: a.y }, { x: b.x, y: b.y }],
      tone: 'attention',
      width: 3,
      arrow: false,
      progress: conn1,
    });
    if (conn1 >= 1) {
      codeLabel(ctx, {
        x: (a.x + b.x) / 2 - 6,
        y: (a.y + b.y) / 2 + 14,
        text: '近',
        size: 18,
        tone: 'attention',
        pill: true,
      });
    }
  }
  const conn2 = progress01(t, 6.6, 0.6);
  if (conn2 > 0) {
    const a = pos[2]!;
    const b = pos[3]!;
    flowArrow(ctx, {
      points: [{ x: a.x, y: a.y }, { x: b.x, y: b.y }],
      tone: 'image',
      width: 3,
      arrow: false,
      progress: conn2,
    });
    if (conn2 >= 1) {
      codeLabel(ctx, {
        x: (a.x + b.x) / 2 - 6,
        y: (a.y + b.y) / 2 + 14,
        text: '近',
        size: 18,
        tone: 'image',
        pill: true,
      });
    }
  }
  const cross = progress01(t, 6.9, 0.7);
  if (cross > 0) {
    const a = pos[1]!;
    const b = pos[2]!;
    flowArrow(ctx, {
      points: [{ x: a.x, y: a.y }, { x: b.x, y: b.y }],
      tone: 'neutral',
      width: 2,
      arrow: false,
      dashed: true,
      progress: cross,
    });
    if (cross >= 1) {
      codeLabel(ctx, {
        x: (a.x + b.x) / 2 + 2,
        y: (a.y + b.y) / 2 + 34,
        text: '远',
        size: 18,
        tone: 'neutral',
        pill: true,
      });
    }
  }

  drawClusterRing(ctx, 650, 380, 125, 95, COLORS.context, progress01(t, 7.0, 0.6));
  drawClusterRing(ctx, 920, 565, 110, 78, COLORS.image, progress01(t, 7.1, 0.6));

  for (let i = 0; i < SPACE_POINTS.length; i += 1) {
    const point = SPACE_POINTS[i]!;
    const p = pos[i]!;
    if (p.alpha <= 0.01) continue;
    ctx.save();
    ctx.globalAlpha = p.alpha;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 13, 0, Math.PI * 2);
    ctx.fillStyle = withAlpha(point.color, 0.24);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(p.x, p.y, 9, 0, Math.PI * 2);
    ctx.fillStyle = point.color;
    ctx.fill();
    ctx.strokeStyle = withAlpha(point.color, 0.9);
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();
    drawLabel(ctx, point.label, p.x, p.y + point.labelDy, {
      size: 22,
      weight: 700,
      tone: point.tone,
      align: 'center',
      alpha: p.alpha,
    });
  }

  const rp = fadeIn(t, 0.5, 0.5);
  if (rp > 0.01) {
    panel(ctx, {
      x: 1200,
      y: 200,
      w: 300,
      h: 360,
      radius: 18,
      fill: withAlpha(COLORS.panel, 0.82),
      stroke: COLORS.line,
      alpha: rp,
    });
    drawLabel(ctx, 'cos', 1228, 242, { size: 24, weight: 700, tone: 'attention', alpha: rp });
    drawLabel(ctx, '相似度', 1470, 242, { size: 18, weight: 600, tone: 'neutral', align: 'right', alpha: rp });
  }

  for (let i = 0; i < READOUTS.length; i += 1) {
    const item = READOUTS[i]!;
    const rowAlpha = fadeIn(t, 0.8 + i * 0.15, 0.4);
    if (rowAlpha <= 0.01) continue;
    const value = item.endValue * progress01(t, item.start, item.dur);
    const color = item.tone === 'attention' ? COLORS.attention : item.tone === 'image' ? COLORS.image : COLORS.textDim;
    drawLabel(ctx, item.pair, 1228, item.rowY, { size: 20, weight: 600, tone: 'neutral', alpha: rowAlpha });
    drawLabel(ctx, value.toFixed(2), 1472, item.rowY, {
      size: 26,
      weight: 700,
      color,
      align: 'right',
      alpha: rowAlpha,
    });
    if (value > 0.001) {
      panel(ctx, {
        x: 1228,
        y: item.rowY + 20,
        w: 220 * value,
        h: 10,
        radius: 5,
        fill: withAlpha(color, 0.68),
        stroke: 'none',
        alpha: rowAlpha,
      });
    }
  }
}

// ---------------------------------------------------------------------------
// 4. sequence-matrix：向量条排成序列矩阵、高亮同一列坐标、标注 d_model
// ---------------------------------------------------------------------------

const SEQ_TOKENS: ReadonlyArray<{ label: string; sub: string; tone: Tone }> = [
  { label: '小猫', sub: 'T01', tone: 'text' },
  { label: '追', sub: 'T02', tone: 'attention' },
  { label: '小狗', sub: 'T03', tone: 'output' },
];
const SEQ_VALUES = seededMatrix(3, 10, 1.9);
const SEQ_COL_LABELS = ['d1', 'd2', 'd3', 'd4', 'd5', 'd6', 'd7', 'd8', 'd9', 'd10'];
const MATRIX_X = 430;
const MATRIX_Y = 310;
const MATRIX_CELL_W = 62;
const MATRIX_CELL_H = 66;
const MATRIX_GAP = 8;
const ROW_STRIDE = MATRIX_CELL_H + MATRIX_GAP;
const HIGHLIGHT_COL = 3;

function drawSequenceMatrix(ctx: CanvasRenderingContext2D, t: number): void {
  drawLabel(ctx, '序列矩阵', 120, 196, { size: 28, weight: 700, tone: 'text', alpha: fadeIn(t, 0.1, 0.4) });

  const highlightOn = t >= 3.8;
  const layout = matrixGrid(ctx, {
    x: MATRIX_X,
    y: MATRIX_Y,
    values: SEQ_VALUES,
    cellW: MATRIX_CELL_W,
    cellH: MATRIX_CELL_H,
    gap: MATRIX_GAP,
    tone: 'attention',
    rowReveal: progress01(t, 0.6, 3.0),
    colLabels: SEQ_COL_LABELS,
    labelSize: 16,
    showRowLabels: false,
    rowLabels: null,
    highlightCol: highlightOn ? HIGHLIGHT_COL : null,
    alpha: fadeIn(t, 0.2, 0.4),
  });

  for (let i = 0; i < SEQ_TOKENS.length; i += 1) {
    const token = SEQ_TOKENS[i]!;
    const cy = MATRIX_Y + i * ROW_STRIDE + MATRIX_CELL_H / 2;
    const chipAlpha = fadeIn(t, 0.4 + i * 0.95, 0.4);
    if (chipAlpha > 0.01) {
      tokenChip(ctx, {
        x: 120,
        y: cy - 29,
        w: 170,
        h: 58,
        label: token.label,
        sub: token.sub,
        tone: token.tone,
        labelSize: 24,
        subSize: 16,
        alpha: chipAlpha,
        active: windowEnvelope(t, 3.8 + i * 0.25, 4.8 + i * 0.25, 0.2),
      });
    }
    const arrowP = progress01(t, 0.6 + i * 0.95, 0.5);
    if (arrowP > 0) {
      flowArrow(ctx, {
        points: [{ x: 298, y: cy }, { x: 414, y: cy }],
        tone: 'neutral',
        width: 2.2,
        progress: arrowP,
      });
    }
  }

  const dimArrow = progress01(t, 5.7, 0.5);
  if (dimArrow > 0) {
    flowArrow(ctx, {
      points: [
        { x: MATRIX_X, y: 262 },
        { x: MATRIX_X + 10 * MATRIX_CELL_W + 9 * MATRIX_GAP, y: 262 },
      ],
      tone: 'output',
      width: 2.2,
      progress: dimArrow,
    });
  }
  const dimLabel = fadeIn(t, 5.8, 0.4);
  if (dimLabel > 0.01) {
    drawLabel(ctx, 'd_model = 10', 776, 236, {
      size: 22,
      weight: 700,
      tone: 'output',
      align: 'center',
      alpha: dimLabel,
    });
  }

  const rp = fadeIn(t, 3.7, 0.45);
  if (rp > 0.01) {
    panel(ctx, {
      x: 1160,
      y: 200,
      w: 340,
      h: 460,
      radius: 18,
      fill: withAlpha(COLORS.panel, 0.82),
      stroke: COLORS.line,
      alpha: rp,
    });
    drawLabel(ctx, '同一个坐标', 1330, 242, {
      size: 24,
      weight: 700,
      tone: 'attention',
      align: 'center',
      alpha: fadeIn(t, 3.8, 0.4),
    });
  }

  const callout = progress01(t, 3.9, 0.8);
  if (callout > 0) {
    const colCell = layout.cellRect(2, HIGHLIGHT_COL);
    flowArrow(ctx, {
      points: [
        { x: colCell.x + colCell.w / 2, y: colCell.y + colCell.h + 6 },
        { x: colCell.x + colCell.w / 2, y: 600 },
        { x: 1338, y: 600 },
        { x: 1338, y: 556 },
      ],
      tone: 'attention',
      width: 2.4,
      progress: callout,
    });
  }

  if (t > 4.2) {
    const colValues = SEQ_VALUES.map((row) => row[HIGHLIGHT_COL] ?? 0);
    vectorStack(ctx, {
      x: 1312,
      y: 330,
      rows: SEQ_TOKENS.map((token, index) => ({
        values: [colValues[index] ?? 0],
        tone: token.tone,
        label: token.sub,
        reveal: progress01(t, 4.2 + index * 0.35, 0.45),
      })),
      cellW: 56,
      cellH: 48,
      gap: 6,
      rowGap: 14,
      labelSize: 16,
      labelGap: 12,
    });
  }

  const d4 = fadeIn(t, 5.2, 0.4);
  if (d4 > 0.01) {
    drawLabel(ctx, 'd4', 1338, 536, { size: 22, weight: 700, tone: 'attention', align: 'center', alpha: d4 });
  }
}

// ---------------------------------------------------------------------------
// 5. wrap-up：文字 → ID → 向量 → 序列矩阵 的图形链路收束
// ---------------------------------------------------------------------------

const WRAP_VALUES = seededMatrix(3, 8, 1.9);
const WRAP_ROWS = [360, 452, 544];

function drawWrapUp(ctx: CanvasRenderingContext2D, t: number): void {
  const headings: ReadonlyArray<{ text: string; x: number; tone: Tone; at: number }> = [
    { text: '文字', x: 190, tone: 'text', at: 0.15 },
    { text: 'ID', x: 460, tone: 'attention', at: 1.3 },
    { text: '向量', x: 808, tone: 'output', at: 2.4 },
    { text: '序列矩阵', x: 1257, tone: 'text', at: 4.6 },
  ];
  for (const heading of headings) {
    const alpha = fadeIn(t, heading.at, 0.4);
    if (alpha > 0.01) {
      drawLabel(ctx, heading.text, heading.x, 270, {
        size: 24,
        weight: 700,
        tone: heading.tone,
        align: 'center',
        alpha,
      });
    }
  }

  for (let i = 0; i < SEQ_TOKENS.length; i += 1) {
    const token = SEQ_TOKENS[i]!;
    const cy = WRAP_ROWS[i]!;
    const textA = fadeIn(t, 0.1 + i * 0.12, 0.4);
    if (textA > 0.01) {
      tokenChip(ctx, {
        x: 110,
        y: cy - 32,
        w: 160,
        h: 64,
        label: token.label,
        tone: 'text',
        labelSize: 26,
        alpha: textA,
        active: windowEnvelope(t, 6.2, 6.8, 0.15),
      });
    }
    const idA = fadeIn(t, 1.3 + i * 0.1, 0.4);
    if (idA > 0.01) {
      tokenChip(ctx, {
        x: 390,
        y: cy - 32,
        w: 140,
        h: 64,
        label: token.sub,
        tone: 'attention',
        labelSize: 26,
        alpha: idA,
        active: windowEnvelope(t, 6.5, 7.1, 0.15),
      });
    }
    const barA = fadeIn(t, 2.4, 0.3);
    if (barA > 0.01) {
      vectorBar(ctx, {
        x: 680,
        y: cy - 22,
        values: SEQ_VALUES[i]!,
        cellW: 22,
        cellH: 44,
        gap: 4,
        tone: token.tone,
        reveal: progress01(t, 2.4 + i * 0.35, 1.0),
        alpha: barA,
      });
    }
  }

  const matrixAlpha = fadeIn(t, 4.6, 0.4);
  if (matrixAlpha > 0.01) {
    matrixGrid(ctx, {
      x: 1060,
      y: 359,
      values: WRAP_VALUES,
      cellW: 44,
      cellH: 58,
      gap: 6,
      tone: 'attention',
      rowReveal: progress01(t, 4.6, 1.5),
      showRowLabels: false,
      rowLabels: null,
      showColLabels: false,
      colLabels: null,
      alpha: matrixAlpha,
    });
  }

  const links: ReadonlyArray<{ points: Array<{ x: number; y: number }>; start: number; dur: number; tone: Tone }> = [
    { points: [{ x: 280, y: 452 }, { x: 380, y: 452 }], start: 0.9, dur: 0.6, tone: 'text' },
    { points: [{ x: 540, y: 452 }, { x: 670, y: 452 }], start: 2.0, dur: 0.7, tone: 'attention' },
    { points: [{ x: 946, y: 452 }, { x: 1050, y: 452 }], start: 4.0, dur: 0.7, tone: 'output' },
  ];
  for (const link of links) {
    const p = progress01(t, link.start, link.dur);
    if (p <= 0) continue;
    flowArrow(ctx, { points: link.points, tone: link.tone, width: 2.6, progress: p });
    if (p > 0.05 && p < 0.95) {
      pulse(ctx, { path: link.points, p, tone: link.tone, radius: 6, glow: 14 });
    }
  }

  const dModel = fadeIn(t, 3.4, 0.4);
  if (dModel > 0.01) {
    drawLabel(ctx, 'd_model', 808, 592, { size: 20, weight: 700, tone: 'output', align: 'center', alpha: dModel });
  }

  const stageBoxes: ReadonlyArray<{ x: number; y: number; w: number; h: number }> = [
    { x: 95, y: 300, w: 190, h: 300 },
    { x: 375, y: 300, w: 170, h: 300 },
    { x: 660, y: 300, w: 296, h: 300 },
    { x: 1045, y: 320, w: 424, h: 240 },
  ];
  for (let i = 0; i < stageBoxes.length; i += 1) {
    const env = windowEnvelope(t, 6.2 + i * 0.32, 6.75 + i * 0.32, 0.12);
    if (env <= 0.01) continue;
    const box = stageBoxes[i]!;
    panel(ctx, {
      x: box.x,
      y: box.y,
      w: box.w,
      h: box.h,
      fill: 'none',
      stroke: withAlpha(COLORS.attention, 0.85),
      lineWidth: 2.4,
      radius: 18,
      glow: 10,
      alpha: env,
    });
  }
}

// ---------------------------------------------------------------------------
// 分镜数据与绘制分派
// ---------------------------------------------------------------------------

const episode: SeriesEpisode = {
  order: 4,
  id: 'tokens-embeddings',
  title: '词元与嵌入：文字怎样变成向量',
  short: '词元与嵌入',
  conceptTag: '词元与嵌入 · Tokens & Embeddings',
  tagline: '先切成词元，再查表变成可计算的向量。',
  keywords: ['词元', 'Token', '分词', 'BPE', '嵌入', 'Embedding', '向量', '词表', 'ID'],
  duration: 47,
  scenes: [
    {
      id: 'text-to-tokens',
      title: '从文字到词元',
      short: '分词',
      duration: 10,
      visual: 'text-to-tokens',
      summary:
        '分词是第一步：分词器把句子拆成字符，再按 BPE 规则把常见的相邻字符合并成更大的词元，每个词元在词表里对应一个整数编号（如 T01、T02、T03）。',
      captions: [
        {
          from: 0,
          to: 2.8,
          text: '文字先被切成一个个字符，再按 BPE 规则把常连在一起的字符合并。',
          hot: true,
        },
        {
          from: 2.8,
          to: 5.6,
          text: '「小」「猫」合并成词元「小猫」，「小」「狗」合并成「小狗」，「追」自成一个词元。',
        },
        {
          from: 5.6,
          to: 10,
          text: '每个词元在词表里都有一个编号：T01、T02、T03；模型真正看到的是这些 ID。',
        },
      ],
    },
    {
      id: 'embedding-lookup',
      title: '查嵌入表',
      short: '查表',
      duration: 10,
      visual: 'embedding-lookup',
      summary:
        '查表时用词表编号定位嵌入表的行，把整行取出来作为词元向量；对序列里的每个词元重复查表，得到长度均为 d_model 的向量。',
      captions: [
        {
          from: 0,
          to: 3.4,
          text: '每个词元在词表里都有一个整数编号，比如 T01、T02、T03；这个编号就是它在嵌入表里的行号。',
        },
        {
          from: 3.4,
          to: 6.0,
          text: '拿着编号去嵌入表查表：把对应的那一行整行取出来，展开成一条向量。',
        },
        {
          from: 6.0,
          to: 10,
          text: '对每个词元重复查表，T01、T02、T03 各得到一条向量，每条的维度都是 d_model。',
        },
      ],
    },
    {
      id: 'vector-space',
      title: '向量空间',
      short: '向量空间',
      duration: 10,
      visual: 'vector-space',
      summary:
        '每个词元的向量都落在向量空间里的一个点上；语义相近的词元向量彼此靠近并聚类成簇，「你好」与「您好」靠近、「猫」与「狗」成簇，余弦相似度 cos 用来衡量远近。',
      captions: [
        {
          from: 0,
          to: 3.4,
          text: '每个词元查表得到的向量，都落在向量空间里的一个点上。',
        },
        {
          from: 3.4,
          to: 7.0,
          text: '意思相近的词，向量也靠得近：比如「你好」和「您好」几乎挨在一起，相似度很高。',
        },
        {
          from: 7.0,
          to: 10,
          text: '「猫」和「狗」聚成另一簇；距离越近，余弦相似度 cos 越高，越远则越低。',
        },
      ],
    },
    {
      id: 'sequence-matrix',
      title: '序列矩阵',
      short: '序列矩阵',
      duration: 9,
      visual: 'sequence-matrix',
      summary:
        '把序列里每个词元的向量按行排成序列矩阵：行对应词元位置，列对应向量维度，同一列代表同一个坐标，矩阵的列数就是 d_model。',
      captions: [
        {
          from: 0,
          to: 3.8,
          text: '每个词元查表得到的向量，按顺序一行行排起来，就组成序列矩阵。',
        },
        {
          from: 3.8,
          to: 6.0,
          text: '每一行是一个词元，每一列是一个维度，从 d1 一直排到 d10。',
        },
        {
          from: 6.0,
          to: 9,
          text: '同一列是所有词元在同一个坐标上的取值；d_model 表示每个词元向量的维度数。',
        },
      ],
    },
    {
      id: 'wrap-up',
      title: '收束',
      short: '收束',
      duration: 8,
      visual: 'wrap-up',
      summary:
        '从文字到词元、从编号到向量，再到序列矩阵：分词、查嵌入表与排成矩阵三步，把一串文字变成模型可以计算的数字矩阵。',
      captions: [
        {
          from: 0,
          to: 2.8,
          text: '回顾这条链路：文字先被分词器切成词元，并各有一个编号。',
        },
        {
          from: 2.8,
          to: 5.4,
          text: '再用编号去查嵌入表，每个词元得到一条向量，维度是 d_model。',
        },
        {
          from: 5.4,
          to: 8,
          text: '把序列里所有向量排成序列矩阵，模型就有了可以计算的输入。',
        },
      ],
    },
  ],
  drawScene(ctx, { scene, t }) {
    switch (scene.visual) {
      case 'text-to-tokens':
        drawTextToTokens(ctx, t);
        break;
      case 'embedding-lookup':
        drawEmbeddingLookup(ctx, t);
        break;
      case 'vector-space':
        drawVectorSpace(ctx, t);
        break;
      case 'sequence-matrix':
        drawSequenceMatrix(ctx, t);
        break;
      case 'wrap-up':
        drawWrapUp(ctx, t);
        break;
      default:
        break;
    }
  },
};

export default episode;
