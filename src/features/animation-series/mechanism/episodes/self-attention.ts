// 第 02 集 · 自注意力与多头注意力（6 镜 / 53s 机制示意图）。
// 只依赖 '../../types' 类型与 '../kit' 原语；不读取随机数、墙钟、网络或存储。
// drawScene 只画舞台内主体机制图（全连接弧线、5×5 分数矩阵、三头拆分、concat/投影、并行关系、小结）；
// 句级解释全部在字幕（captions）与隐藏摘要（summary）中，画布只留短标签、数字与符号。
import type { SeriesEpisode } from '../../types';
import {
  COLORS,
  arc,
  block,
  codeLabel,
  drawLabel,
  fadeIn,
  flowArrow,
  matrixGrid,
  mixHex,
  panel,
  progress01,
  pulse01,
  ring,
  tokenChip,
  toneColor,
  vectorBar,
  windowEnvelope,
  withAlpha,
  type Point,
  type Tone,
} from '../kit';

const TOKENS = ['猫', '追', '狗', '在', '跑'] as const;
const TOKEN_TONES: readonly Tone[] = ['text', 'attention', 'output', 'image', 'value'];
const HEAD_TONES: readonly Tone[] = ['attention', 'output', 'image'];
const HEAD_LABELS = ['head 1', 'head 2', 'head 3'] as const;

interface Relation {
  from: number;
  to: number;
  weight: number;
}

// 三个头各自的关系模式：相邻词 / 动作搭配 / 远距离指代。
const HEAD_RELATIONS: readonly (readonly Relation[])[] = [
  [
    { from: 0, to: 1, weight: 0.8 },
    { from: 1, to: 0, weight: 0.5 },
    { from: 1, to: 2, weight: 0.8 },
    { from: 2, to: 1, weight: 0.5 },
    { from: 2, to: 3, weight: 0.8 },
    { from: 3, to: 2, weight: 0.5 },
    { from: 3, to: 4, weight: 0.8 },
    { from: 4, to: 3, weight: 0.5 },
  ],
  [
    { from: 0, to: 1, weight: 0.85 },
    { from: 1, to: 2, weight: 0.9 },
    { from: 1, to: 4, weight: 0.75 },
    { from: 3, to: 4, weight: 0.8 },
    { from: 4, to: 3, weight: 0.4 },
  ],
  [
    { from: 0, to: 2, weight: 0.85 },
    { from: 2, to: 0, weight: 0.7 },
    { from: 0, to: 4, weight: 0.65 },
    { from: 4, to: 0, weight: 0.55 },
    { from: 2, to: 4, weight: 0.6 },
  ],
];

const ATTENTION_MATRIX: readonly (readonly number[])[] = [
  [0.35, 0.85, 0.25, 0.15, 0.2],
  [0.7, 0.3, 0.9, 0.2, 0.5],
  [0.2, 0.8, 0.3, 0.75, 0.25],
  [0.15, 0.25, 0.7, 0.35, 0.85],
  [0.25, 0.6, 0.3, 0.8, 0.4],
];

const HEAD_OUTPUT_VALUES: readonly (readonly number[])[] = [
  [0.85, 0.35, 0.7, 0.5],
  [0.3, 0.9, 0.45, 0.75],
  [0.65, 0.5, 0.95, 0.25],
];
const MERGED_VALUES = [0.85, 0.35, 0.7, 0.5, 0.3, 0.9, 0.45, 0.75, 0.65, 0.5, 0.95, 0.25] as const;
const PROJECTED_VALUES = [0.55, 0.8, 0.35, 0.9, 0.6, 0.75] as const;

const CONTEXT_VECTORS: readonly (readonly number[])[] = [
  [0.8, 0.45, 0.65, 0.35, 0.75, 0.5],
  [0.6, 0.85, 0.4, 0.7, 0.55, 0.9],
  [0.7, 0.5, 0.9, 0.45, 0.65, 0.8],
  [0.45, 0.7, 0.55, 0.85, 0.4, 0.6],
  [0.75, 0.4, 0.8, 0.6, 0.95, 0.5],
];
const CONTEXT_TONES: readonly Tone[] = ['attention', 'output', 'image', 'value', 'text'];

// ---------------------------------------------------------------------------
// 1. 全连接：5 个词元 + 每个向其他词元发弧线 + 自环；整张网络逐源出现后逐词扫亮
// ---------------------------------------------------------------------------
function drawFullConnect(ctx: CanvasRenderingContext2D, t: number, reduced: boolean): void {
  const centers = [280, 540, 800, 1060, 1320] as const;
  const sweepIndex = t >= 4.2 && t < 8.2 ? Math.min(4, Math.floor((t - 4.2) / 0.8)) : -1;
  drawLabel(ctx, '自注意力', 800, 190, {
    align: 'center',
    size: 30,
    weight: 800,
    tone: 'text',
    alpha: fadeIn(t, 0.1, 0.4),
  });
  for (let i = 0; i < 5; i += 1) {
    const cx = centers[i] ?? 800;
    const sourceReveal = progress01(t, 0.8 + i * 0.45, 1.1);
    const active = sweepIndex === i;
    ring(ctx, {
      cx,
      cy: 600,
      radius: 76,
      tone: TOKEN_TONES[i] ?? 'text',
      weight: 0.22 + (active ? 0.3 : 0),
      progress: sourceReveal,
      alpha: 0.85,
      dashed: true,
      glow: !reduced && active ? 10 : 0,
    });
    for (let j = 0; j < 5; j += 1) {
      if (j === i) continue;
      const cxTo = centers[j] ?? 800;
      const dist = Math.abs(j - i);
      const weight = 0.22 + 0.03 * dist + (active ? 0.38 : 0);
      if (j > i) {
        arc(ctx, {
          from: { x: cx, y: 566 },
          to: { x: cxTo, y: 566 },
          bow: -(50 + 34 * dist),
          tone: TOKEN_TONES[i] ?? 'text',
          weight,
          progress: sourceReveal,
          alpha: active ? 1 : 0.72,
          glow: !reduced && active ? 10 : 0,
        });
      } else {
        arc(ctx, {
          from: { x: cx, y: 634 },
          to: { x: cxTo, y: 634 },
          bow: 44 + 26 * dist,
          tone: TOKEN_TONES[i] ?? 'text',
          weight,
          progress: sourceReveal,
          alpha: active ? 1 : 0.72,
          glow: !reduced && active ? 10 : 0,
        });
      }
    }
  }
  for (let i = 0; i < 5; i += 1) {
    const cx = centers[i] ?? 800;
    const sweepActive = sweepIndex === i;
    const chipActive = sweepActive
      ? 0.85
      : reduced
        ? 0.2
        : 0.2 + 0.12 * pulse01(t, 2.2, i * 0.5);
    tokenChip(ctx, {
      x: cx,
      y: 600,
      anchor: 'center',
      w: 110,
      h: 60,
      label: TOKENS[i] ?? '',
      tone: TOKEN_TONES[i] ?? 'text',
      active: chipActive,
      alpha: fadeIn(t, 0.05 + i * 0.12, 0.35),
      labelSize: 26,
    });
    if (sweepActive) {
      panel(ctx, {
        x: cx - 66,
        y: 562,
        w: 132,
        h: 76,
        fill: 'none',
        stroke: withAlpha(COLORS.attention, 0.85),
        lineWidth: 2.5,
        radius: 18,
        glow: reduced ? 0 : 14,
      });
    }
  }
}

// ---------------------------------------------------------------------------
// 2. 矩阵：5×5 注意力矩阵逐行点亮；高亮行 ↔ 对应词元发出的弧线同步加粗
// ---------------------------------------------------------------------------
function drawScoreMatrix(ctx: CanvasRenderingContext2D, t: number, reduced: boolean): void {
  const centers = [800, 950, 1100, 1250, 1400] as const;
  const activeRow = t < 2.4 ? -1 : Math.min(4, Math.floor((t - 2.4) / 1.3));
  drawLabel(ctx, '5×5', 180, 268, { align: 'left', size: 24, weight: 700, tone: 'neutral' });
  matrixGrid(ctx, {
    x: 180,
    y: 310,
    values: ATTENTION_MATRIX,
    cellW: 54,
    cellH: 46,
    gap: 6,
    rowLabels: TOKENS,
    colLabels: TOKENS,
    tone: 'attention',
    labelSize: 20,
    rowReveal: progress01(t, 0.2, 2.2),
    highlightRow: activeRow >= 0 ? activeRow : null,
  });
  for (let i = 0; i < 5; i += 1) {
    const cx = centers[i] ?? 800;
    const sourceProgress = progress01(t, 0.5 + i * 0.1, 0.9);
    const isActive = activeRow === i;
    for (let j = 0; j < 5; j += 1) {
      if (j === i) continue;
      const cxTo = centers[j] ?? 800;
      const dist = Math.abs(j - i);
      const value = ATTENTION_MATRIX[i]?.[j] ?? 0.2;
      const weight = isActive ? 0.55 + 0.6 * value : 0.12 + 0.45 * value;
      arc(ctx, {
        from: { x: cx, y: 534 },
        to: { x: cxTo, y: 534 },
        bow: j > i ? -(30 + 20 * dist) : -(58 + 20 * dist),
        tone: isActive ? 'attention' : 'neutral',
        weight,
        progress: sourceProgress,
        alpha: isActive ? 1 : activeRow >= 0 ? 0.28 : 0.6,
        glow: !reduced && isActive ? 10 : 0,
      });
    }
  }
  for (let i = 0; i < 5; i += 1) {
    const cx = centers[i] ?? 800;
    const isActive = activeRow === i;
    tokenChip(ctx, {
      x: cx,
      y: 560,
      anchor: 'center',
      w: 76,
      h: 48,
      label: TOKENS[i] ?? '',
      tone: TOKEN_TONES[i] ?? 'text',
      active: isActive ? 0.85 : 0.15,
      alpha: fadeIn(t, 0.1 + i * 0.08, 0.3),
      labelSize: 22,
    });
    if (isActive) {
      panel(ctx, {
        x: cx - 46,
        y: 530,
        w: 92,
        h: 60,
        fill: 'none',
        stroke: withAlpha(COLORS.attention, 0.85),
        lineWidth: 2.5,
        radius: 16,
        glow: reduced ? 0 : 12,
      });
    }
  }
}

// ---------------------------------------------------------------------------
// 3. 拆分多头：5×5 矩阵分裂成 3 条平行 head 通道，各画不同模式弧线，三色区分
// ---------------------------------------------------------------------------
function drawMultiHeadSplit(ctx: CanvasRenderingContext2D, t: number, reduced: boolean): void {
  const panelXs = [120, 590, 1060] as const;
  const headFocus = [
    windowEnvelope(t, 6.4, 7.4, 0.15),
    windowEnvelope(t, 7.4, 8.4, 0.15),
    windowEnvelope(t, 8.4, 9.5, 0.15),
  ];
  const focusAny = Math.max(headFocus[0] ?? 0, headFocus[1] ?? 0, headFocus[2] ?? 0);

  drawLabel(ctx, '5×5', 707, 204, { align: 'left', size: 22, weight: 700, tone: 'neutral' });
  matrixGrid(ctx, {
    x: 707,
    y: 250,
    values: ATTENTION_MATRIX,
    cellW: 34,
    cellH: 28,
    gap: 4,
    rowLabels: TOKENS,
    colLabels: TOKENS,
    tone: 'attention',
    labelSize: 16,
    rowReveal: progress01(t, 0.1, 0.8),
    colReveal: progress01(t, 0.1, 0.8),
  });

  for (let h = 0; h < 3; h += 1) {
    const px = panelXs[h] ?? 120;
    const centerX = px + 210;
    const path: Point[] =
      h === 1
        ? [
            { x: 800, y: 410 },
            { x: 800, y: 466 },
          ]
        : [
            { x: 800, y: 410 },
            { x: 800, y: 436 },
            { x: centerX, y: 436 },
            { x: centerX, y: 466 },
          ];
    flowArrow(ctx, {
      points: path,
      tone: HEAD_TONES[h] ?? 'attention',
      width: 2.5,
      progress: progress01(t, 1.0 + h * 0.12, 0.9),
      arrowSize: 11,
      glow: reduced ? 0 : 4,
    });
  }

  for (let h = 0; h < 3; h += 1) {
    const px = panelXs[h] ?? 120;
    const focus = headFocus[h] ?? 0;
    const tone = HEAD_TONES[h] ?? 'attention';
    const baseColor = toneColor(tone);
    const centers = [px + 60, px + 135, px + 210, px + 285, px + 360] as const;
    panel(ctx, {
      x: px,
      y: 470,
      w: 420,
      h: 280,
      radius: 18,
      fill: withAlpha(COLORS.panel, 0.82),
      stroke: withAlpha(mixHex(baseColor, COLORS.attention, focus * 0.5), 0.45 + 0.45 * focus),
      lineWidth: 1.5 + focus,
      glow: reduced ? 0 : 12 * focus,
    });
    codeLabel(ctx, {
      x: px + 210,
      y: 502,
      text: HEAD_LABELS[h] ?? '',
      size: 24,
      tone,
      pill: true,
      active: focus,
    });
    for (let i = 0; i < 5; i += 1) {
      const cx = centers[i] ?? px + 210;
      tokenChip(ctx, {
        x: cx,
        y: 666,
        anchor: 'center',
        w: 64,
        h: 40,
        label: TOKENS[i] ?? '',
        tone: TOKEN_TONES[i] ?? 'text',
        active: focus > 0 ? 0.15 + 0.4 * focus : 0.2,
        alpha: fadeIn(t, 1.8 + h * 0.2, 0.4),
        labelSize: 20,
      });
    }
    const relations = HEAD_RELATIONS[h] ?? [];
    for (let r = 0; r < relations.length; r += 1) {
      const rel = relations[r];
      if (!rel) continue;
      const fromCx = centers[rel.from] ?? px + 210;
      const toCx = centers[rel.to] ?? px + 210;
      const dist = Math.abs(rel.to - rel.from);
      arc(ctx, {
        from: { x: fromCx, y: 644 },
        to: { x: toCx, y: 644 },
        bow: -(26 + 16 * dist),
        tone,
        weight: rel.weight * (focusAny > 0 ? 0.65 + 0.55 * focus : 0.85),
        progress: progress01(t, 2.4 + h * 1.2 + r * 0.08, 1.0),
        alpha: focusAny > 0 ? 0.4 + 0.6 * focus : 0.9,
        glow: reduced ? 0 : 10 * focus,
      });
    }
  }
}

// ---------------------------------------------------------------------------
// 4. 每头的输出：三组输出向量生长 → concat 拼成长向量 → 投影收束回原维度 d
// ---------------------------------------------------------------------------
function drawHeadOutputs(ctx: CanvasRenderingContext2D, t: number, reduced: boolean): void {
  const rowYs = [280, 360, 440] as const;
  const rowCenters = [300, 380, 460] as const;
  for (let h = 0; h < 3; h += 1) {
    const y = rowYs[h] ?? 280;
    const cy = rowCenters[h] ?? 380;
    const tone = HEAD_TONES[h] ?? 'attention';
    drawLabel(ctx, HEAD_LABELS[h] ?? '', 266, cy, {
      align: 'right',
      size: 22,
      weight: 800,
      tone,
      alpha: fadeIn(t, 0.2 + h * 0.1, 0.3),
    });
    const reveal = progress01(t, 0.3 + h * 0.35, 1.3);
    vectorBar(ctx, {
      x: 280,
      y,
      values: HEAD_OUTPUT_VALUES[h] ?? [],
      cellW: 28,
      cellH: 40,
      gap: 3,
      tone,
      reveal,
      highlightIndex: reveal > 0 && reveal < 1 ? Math.min(3, Math.floor(reveal * 4)) : null,
    });
    flowArrow(ctx, {
      points: [
        { x: 404, y: cy },
        { x: 482, y: cy },
        { x: 548, y: 380 },
      ],
      tone,
      width: 2.5,
      progress: progress01(t, 2.2 + h * 0.1, 0.6),
      arrowSize: 11,
    });
  }

  block(ctx, {
    x: 620,
    y: 380,
    w: 140,
    h: 64,
    anchor: 'center',
    label: 'concat',
    tone: 'attention',
    active: windowEnvelope(t, 2.8, 4.2, 0.2),
    labelSize: 26,
  });

  const groupXs = [760, 860, 960] as const;
  for (let g = 0; g < 3; g += 1) {
    const reveal = progress01(t, 3.2 + g * 0.45, 0.9);
    vectorBar(ctx, {
      x: groupXs[g] ?? 760,
      y: 356,
      values: HEAD_OUTPUT_VALUES[g] ?? [],
      cellW: 22,
      cellH: 48,
      gap: 3,
      tone: HEAD_TONES[g] ?? 'attention',
      reveal,
      highlightIndex: reveal > 0 && reveal < 1 ? Math.min(3, Math.floor(reveal * 4)) : null,
    });
  }
  drawLabel(ctx, '3d', 760, 336, {
    align: 'left',
    size: 20,
    weight: 700,
    tone: 'neutral',
    alpha: fadeIn(t, 3.0, 0.3),
  });
  flowArrow(ctx, {
    points: [
      { x: 692, y: 380 },
      { x: 756, y: 380 },
    ],
    tone: 'attention',
    width: 2.5,
    progress: progress01(t, 3.0, 0.3),
    arrowSize: 11,
  });
  flowArrow(ctx, {
    points: [
      { x: 1059, y: 380 },
      { x: 1098, y: 380 },
    ],
    tone: 'attention',
    width: 2.5,
    progress: progress01(t, 4.9, 0.3),
    arrowSize: 11,
  });

  block(ctx, {
    x: 1165,
    y: 380,
    w: 130,
    h: 64,
    anchor: 'center',
    label: '投影',
    tone: 'output',
    active: windowEnvelope(t, 5.2, 6.4, 0.25),
    labelSize: 26,
  });
  flowArrow(ctx, {
    points: [
      { x: 1232, y: 380 },
      { x: 1261, y: 380 },
    ],
    tone: 'output',
    width: 2.5,
    progress: progress01(t, 5.7, 0.3),
    arrowSize: 11,
  });

  drawLabel(ctx, 'd', 1265, 336, {
    align: 'left',
    size: 20,
    weight: 700,
    tone: 'neutral',
    alpha: fadeIn(t, 5.8, 0.3),
  });
  const outReveal = progress01(t, 5.9, 1.5);
  vectorBar(ctx, {
    x: 1265,
    y: 358,
    values: PROJECTED_VALUES,
    cellW: 22,
    cellH: 44,
    gap: 3,
    tone: 'output',
    reveal: outReveal,
    highlightIndex: outReveal > 0 && outReveal < 1 ? Math.min(5, Math.floor(outReveal * 6)) : null,
  });
  drawLabel(ctx, '输出', 1424, 380, {
    align: 'left',
    size: 20,
    weight: 700,
    tone: 'output',
    alpha: fadeIn(t, 5.8, 0.3),
  });
  if (t >= 7.4) {
    panel(ctx, {
      x: 1255,
      y: 350,
      w: 167,
      h: 60,
      fill: 'none',
      stroke: withAlpha(COLORS.output, 0.8),
      lineWidth: 2.5,
      radius: 14,
      glow: reduced ? 0 : 14,
      alpha: fadeIn(t, 7.4, 0.4),
    });
  }
}

// ---------------------------------------------------------------------------
// 5. 并行看关系：同一句原文叠加三色弧线网络，镜头逐个高亮 head，最后词元块变为上下文彩色块
// ---------------------------------------------------------------------------
function drawParallelRelations(ctx: CanvasRenderingContext2D, t: number, reduced: boolean): void {
  const centers = [340, 560, 780, 1000, 1220] as const;
  let focus = -1;
  if (t < 2.8) focus = 0;
  else if (t < 5.0) focus = 1;
  else if (t < 7.2) focus = 2;

  for (let h = 0; h < 3; h += 1) {
    codeLabel(ctx, {
      x: 140 + h * 150,
      y: 182,
      text: HEAD_LABELS[h] ?? '',
      size: 20,
      tone: HEAD_TONES[h] ?? 'attention',
      align: 'left',
      pill: true,
      active: focus === h ? 1 : 0,
    });
  }

  for (let h = 0; h < 3; h += 1) {
    const tone = HEAD_TONES[h] ?? 'attention';
    const relations = HEAD_RELATIONS[h] ?? [];
    for (let r = 0; r < relations.length; r += 1) {
      const rel = relations[r];
      if (!rel) continue;
      const fromCx = centers[rel.from] ?? 780;
      const toCx = centers[rel.to] ?? 780;
      const dist = Math.abs(rel.to - rel.from);
      const emphasis = focus === -1 ? 1 : focus === h ? 1 : 0.3;
      const weight = rel.weight * (focus === -1 ? 0.85 : focus === h ? 1.15 : 0.55);
      arc(ctx, {
        from: { x: fromCx, y: 558 },
        to: { x: toCx, y: 558 },
        bow: -(50 + 26 * dist + h * 64),
        tone,
        weight,
        progress: progress01(t, 0.5 + h * 0.7 + r * 0.05, 1.1),
        alpha: emphasis,
        glow: !reduced && focus === h ? 10 : 0,
      });
    }
  }

  const contextMix = progress01(t, 7.2, 1.0);
  for (let i = 0; i < 5; i += 1) {
    const cx = centers[i] ?? 780;
    const chipActive = focus === i ? 0.85 : reduced ? 0.2 : 0.2 + 0.1 * pulse01(t, 2.0, i * 0.4);
    tokenChip(ctx, {
      x: cx,
      y: 590,
      anchor: 'center',
      w: 100,
      h: 58,
      label: TOKENS[i] ?? '',
      tone: TOKEN_TONES[i] ?? 'text',
      active: chipActive,
      alpha: fadeIn(t, 0.1 + i * 0.1, 0.35),
      labelSize: 26,
    });
    if (contextMix > 0.05) {
      panel(ctx, {
        x: cx - 58,
        y: 553,
        w: 116,
        h: 74,
        radius: 18,
        fill: 'none',
        stroke: withAlpha(toneColor(CONTEXT_TONES[i] ?? 'attention'), 0.85),
        lineWidth: 2.5,
        glow: reduced ? 0 : 12,
        alpha: contextMix,
      });
      vectorBar(ctx, {
        x: cx,
        y: 664,
        anchor: 'center',
        values: CONTEXT_VECTORS[i] ?? [],
        cellW: 12,
        cellH: 18,
        gap: 3,
        tone: CONTEXT_TONES[i] ?? 'attention',
        reveal: contextMix,
      });
    }
  }
}

// ---------------------------------------------------------------------------
// 6. 小结：词元序列 + 多组并行小弧线 + 各头输出经 concat 合并成上下文向量
// ---------------------------------------------------------------------------
function drawSummary(ctx: CanvasRenderingContext2D, t: number, reduced: boolean): void {
  const centers = [230, 440, 650, 860, 1070] as const;
  for (let h = 0; h < 3; h += 1) {
    const tone = HEAD_TONES[h] ?? 'attention';
    const relations = HEAD_RELATIONS[h] ?? [];
    for (let r = 0; r < relations.length; r += 1) {
      const rel = relations[r];
      if (!rel) continue;
      const fromCx = centers[rel.from] ?? 650;
      const toCx = centers[rel.to] ?? 650;
      const dist = Math.abs(rel.to - rel.from);
      arc(ctx, {
        from: { x: fromCx, y: 608 },
        to: { x: toCx, y: 608 },
        bow: -(40 + 24 * dist + h * 34),
        tone,
        weight: rel.weight * 0.8,
        progress: progress01(t, 0.4 + h * 0.5 + r * 0.06, 1.0),
        alpha: 0.85,
      });
    }
  }
  for (let i = 0; i < 5; i += 1) {
    const cx = centers[i] ?? 650;
    tokenChip(ctx, {
      x: cx,
      y: 640,
      anchor: 'center',
      w: 88,
      h: 56,
      label: TOKENS[i] ?? '',
      tone: TOKEN_TONES[i] ?? 'text',
      active: 0.2,
      alpha: fadeIn(t, 0.05 + i * 0.08, 0.3),
      labelSize: 24,
    });
  }

  const settle = fadeIn(t, 6.0, 0.5);
  const laneYs = [270, 340, 410] as const;
  for (let h = 0; h < 3; h += 1) {
    const y = laneYs[h] ?? 270;
    const tone = HEAD_TONES[h] ?? 'attention';
    drawLabel(ctx, HEAD_LABELS[h] ?? '', 1200, y - 20, {
      align: 'left',
      size: 16,
      weight: 700,
      tone,
      alpha: fadeIn(t, 0.8 + h * 0.1, 0.3),
    });
    vectorBar(ctx, {
      x: 1200,
      y,
      values: HEAD_OUTPUT_VALUES[h] ?? [],
      cellW: 22,
      cellH: 30,
      gap: 3,
      tone,
      reveal: progress01(t, 1.0 + h * 0.25, 1.0),
    });
    flowArrow(ctx, {
      points: [
        { x: 1301, y: y + 15 },
        { x: 1313, y: 380 },
      ],
      tone,
      width: 2.2,
      progress: progress01(t, 2.8 + h * 0.12, 0.6),
      arrowSize: 10,
    });
  }

  block(ctx, {
    x: 1380,
    y: 380,
    w: 130,
    h: 60,
    anchor: 'center',
    label: 'concat',
    tone: 'attention',
    active: Math.max(windowEnvelope(t, 3.4, 4.6, 0.2), 0.3 * settle),
    labelSize: 22,
  });
  flowArrow(ctx, {
    points: [
      { x: 1380, y: 412 },
      { x: 1379, y: 556 },
    ],
    tone: 'attention',
    width: 3,
    progress: progress01(t, 4.2, 0.5),
    arrowSize: 12,
  });
  const mergedReveal = progress01(t, 4.4, 1.8);
  vectorBar(ctx, {
    x: 1260,
    y: 560,
    values: MERGED_VALUES,
    cellW: 18,
    cellH: 36,
    gap: 2,
    tone: 'output',
    reveal: mergedReveal,
    highlightIndex: mergedReveal > 0 && mergedReveal < 1 ? Math.min(11, Math.floor(mergedReveal * 12)) : null,
  });
  drawLabel(ctx, '上下文', 1260, 538, {
    align: 'left',
    size: 20,
    weight: 700,
    tone: 'output',
    alpha: fadeIn(t, 5.6, 0.3),
  });
  if (t >= 6.0) {
    panel(ctx, {
      x: 130,
      y: 240,
      w: 1380,
      h: 470,
      fill: 'none',
      stroke: withAlpha(COLORS.attention, 0.4),
      lineWidth: 2,
      radius: 28,
      glow: reduced ? 0 : 10,
      alpha: settle,
    });
  }
}

const episode: SeriesEpisode = {
  order: 2,
  id: 'self-attention',
  title: '自注意力与多头注意力：词与词互相打分',
  short: '自注意力',
  conceptTag: '自注意力与多头注意力 · Self-Attention & Multi-Head',
  tagline: '同一句话里词与词互相关注，多组头并行看不同关系。',
  keywords: ['自注意力', 'Self-Attention', '多头', 'Multi-Head', 'Q K V', '并行的头', '关系'],
  duration: 53,
  scenes: [
    {
      id: 'full-connect',
      title: '全连接',
      short: '全连接',
      duration: 9,
      visual: 'full-connect',
      summary:
        '五个词元「猫」「追」「狗」「在」「跑」排成一行，每个词元都向其他词元发出弧线并带有自环，整张自注意力网络同时出现，形成全连接。',
      captions: [
        {
          from: 0,
          to: 1.8,
          text: '把「猫追狗在跑」五个词元排成一行，准备好让它们互相打分。',
          hot: true,
        },
        {
          from: 1.8,
          to: 4.2,
          text: '每个词元都向其他词元发出弧线，也给自己画一个环，五乘五条联系全部出现。',
        },
        {
          from: 4.2,
          to: 9,
          text: '弧线逐词扫过：整张自注意力网络是全连接的，每个词都能直接看到其余所有词。',
        },
      ],
    },
    {
      id: 'score-matrix',
      title: '矩阵',
      short: '矩阵',
      duration: 9,
      visual: 'score-matrix',
      summary:
        '5×5 注意力矩阵逐行点亮，一行代表一个词对全句的打分；某行高亮时，该词元发出的弧线同步加粗，矩阵与弧线一一对应。',
      captions: [
        {
          from: 0,
          to: 2.6,
          text: '把这五个词两两打分排成表格，就得到一张 5×5 的注意力分数矩阵，颜色越亮分数越高。',
          hot: true,
        },
        {
          from: 2.6,
          to: 5.2,
          text: '矩阵逐行点亮：高亮某一行时，对应词元向其他词元发出的弧线会同步加粗。',
        },
        {
          from: 5.2,
          to: 9,
          text: '一行就是一个查询词对全句的打分；矩阵的行与弧线一一对应，说明同一句话里词与词在互相打分。',
        },
      ],
    },
    {
      id: 'multi-head-split',
      title: '拆分多头',
      short: '分头',
      duration: 10,
      visual: 'multi-head-split',
      summary:
        '分数矩阵被拆成三条平行的 head 通道：head 1 看相邻词、head 2 看动作搭配、head 3 看远距离关系，三种颜色画出不同模式的弧线。',
      captions: [
        {
          from: 0,
          to: 2.4,
          text: '把同一张 5×5 分数矩阵拆成三条平行的 head 通道，每个头都有自己的一套 Q、K、V 投影。',
          hot: true,
        },
        {
          from: 2.4,
          to: 6.2,
          text: 'head 1 偏爱相邻词，head 2 关注动作搭配，head 3 盯住远距离的指代，三种颜色画出不同模式的弧线。',
        },
        {
          from: 6.2,
          to: 10,
          text: '三个头同时计算、各看一种关系：这就是多头注意力，把不同的关系模式并行拆开、分别计算。',
        },
      ],
    },
    {
      id: 'head-outputs',
      title: '每头的输出',
      short: '合并',
      duration: 9,
      visual: 'head-outputs',
      summary:
        '三个头各自产生输出向量，经 concat 节点拼接成三倍长的向量，再经过投影收束回原来的维度 d。',
      captions: [
        {
          from: 0,
          to: 2.4,
          text: '三个头各自算完，得到三组输出向量，它们拼在一起就能取长补短。',
          hot: true,
        },
        {
          from: 2.4,
          to: 4.8,
          text: '把三组输出送进 concat 节点首尾拼接，得到一条三倍长的向量。',
        },
        {
          from: 4.8,
          to: 7.0,
          text: '再经过一层投影，把长向量收束回原来的维度 d，方便下一层继续处理。',
        },
        {
          from: 7.0,
          to: 9,
          text: '输出向量回到原维度，里面已经混合了三个头看到的关系。',
        },
      ],
    },
    {
      id: 'parallel-relations',
      title: '并行看关系',
      short: '并行',
      duration: 9,
      visual: 'parallel-relations',
      summary:
        '同一句原文上方同时叠加三色弧线网络，镜头依次高亮 head 1、head 2、head 3；最后词元块更新为带上下文的彩色块。',
      captions: [
        {
          from: 0,
          to: 2.8,
          text: '回到同一句原文，三个头同时在句子上画弧线；先看 head 1 的相邻词网络。',
          hot: true,
        },
        {
          from: 2.8,
          to: 5.0,
          text: '镜头切到 head 2：同一批词元，另一种关系被加粗，主谓与动作搭配浮现出来。',
        },
        {
          from: 5.0,
          to: 7.2,
          text: '再切到 head 3：远距离的指代关系被连起来，三个头看到的重点并不相同。',
        },
        {
          from: 7.2,
          to: 9,
          text: '三层弧线叠加后，每个词元块都更新成带上下文的彩色块，融合了多种关系。',
        },
      ],
    },
    {
      id: 'summary',
      title: '小结',
      short: '小结',
      duration: 7,
      visual: 'summary',
      summary:
        '词元序列上并行画出多组小弧线，各头输出经 concat 合并成更长的上下文向量；自注意力让词与词互相关注，多头让多种关系并行可见。',
      captions: [
        {
          from: 0,
          to: 2.6,
          text: '小结一下：同一句词元序列上，多头并行画出多组弧线，各自捕捉不同关系。',
          hot: true,
        },
        {
          from: 2.6,
          to: 4.6,
          text: '每个头输出一组向量，经过 concat 节点合并成一条更长的向量。',
        },
        {
          from: 4.6,
          to: 7,
          text: '多头注意力的要点：同一序列、多组视角并行计算，再拼接合并，让每个词都带上丰富的上下文。',
        },
      ],
    },
  ],
  drawScene(ctx, { scene, t, reduced }) {
    switch (scene.visual) {
      case 'full-connect':
        drawFullConnect(ctx, t, reduced);
        break;
      case 'score-matrix':
        drawScoreMatrix(ctx, t, reduced);
        break;
      case 'multi-head-split':
        drawMultiHeadSplit(ctx, t, reduced);
        break;
      case 'head-outputs':
        drawHeadOutputs(ctx, t, reduced);
        break;
      case 'parallel-relations':
        drawParallelRelations(ctx, t, reduced);
        break;
      case 'summary':
        drawSummary(ctx, t, reduced);
        break;
      default:
        drawLabel(ctx, '—', 800, 468, { align: 'center', size: 32, weight: 700, tone: 'neutral' });
        break;
    }
  },
};

export default episode;
