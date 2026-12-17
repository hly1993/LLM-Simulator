// 第 01 集 · 注意力机制（6 镜 / 53s 机制示意图）。
// 只依赖 '../../types' 类型与 '../kit' 原语；不读取随机数、墙钟、网络或存储。
// drawScene 只画舞台内主体机制图（Q/K/V、Q·K 分数、3×3 矩阵、softmax 权重、V 加权汇合、公式积木）；
// 句级解释全部在字幕（captions）与隐藏摘要（summary）中，画布只留短标签、数字与符号。
import type { SeriesEpisode } from '../../types';
import {
  COLORS,
  arc,
  arcControlPoint,
  arcPointAt,
  block,
  clamp01,
  codeLabel,
  drawLabel,
  fadeIn,
  flowArrow,
  histogram,
  matrixGrid,
  mixHex,
  nodeGraph,
  panel,
  progress01,
  pulse,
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

const TOKENS = ['猫', '追', '狗'] as const;
const TOKEN_TONES: readonly Tone[] = ['text', 'attention', 'output'];
const TOKEN_CENTERS = [400, 800, 1200] as const;
const QKV_LABELS = ['Q', 'K', 'V'] as const;
const QKV_TONES: readonly Tone[] = ['attention', 'output', 'value'];
const QKV_VALUES: readonly (readonly (readonly number[])[])[] = [
  [
    [0.25, 0.7, 0.45, 0.9, 0.3, 0.65],
    [0.85, 0.4, 0.75, 0.2, 0.95, 0.55],
    [0.35, 0.6, 0.9, 0.5, 0.25, 0.8],
  ],
  [
    [0.8, 0.35, 0.6, 0.25, 0.9, 0.45],
    [0.3, 0.85, 0.5, 0.75, 0.2, 0.95],
    [0.7, 0.45, 0.3, 0.85, 0.6, 0.2],
  ],
  [
    [0.55, 0.9, 0.3, 0.7, 0.4, 0.85],
    [0.4, 0.65, 0.95, 0.3, 0.8, 0.5],
    [0.9, 0.25, 0.6, 0.45, 0.75, 0.35],
  ],
];

const Q_VALUES = [0.8, 0.35, 0.9, 0.5, 0.75, 0.45, 0.95, 0.3] as const;
const K_VALUES: readonly (readonly number[])[] = [
  [0.75, 0.5, 0.65, 0.4, 0.85, 0.55, 0.35, 0.7],
  [0.3, 0.8, 0.45, 0.6, 0.25, 0.7, 0.9, 0.4],
  [0.6, 0.35, 0.85, 0.55, 0.45, 0.8, 0.3, 0.65],
];
const SCORE_VALUES = [0.85, 0.28, 0.56] as const;
const SCORE_LABELS = ['2.1', '0.7', '1.4'] as const;
const ATTENTION_WEIGHTS = [0.57, 0.14, 0.29] as const;
const WEIGHT_LABELS = ['0.57', '0.14', '0.29'] as const;

const SCORE_MATRIX: readonly (readonly number[])[] = [
  [1.8, 0.6, 0.9],
  [2.1, 0.7, 1.4],
  [0.5, 1.9, 1.1],
];
const SCORE_MATRIX_NORM: readonly (readonly number[])[] = SCORE_MATRIX.map((row) =>
  row.map((value) => value / 2.2),
);
const WEIGHT_ROW = [0.57, 0.14, 0.29] as const;
const WEIGHT_CELL_LABELS: readonly (readonly string[])[] = [['0.57', '0.14', '0.29']];
const WEIGHT_TONES: readonly Tone[] = ['attention', 'output', 'value'];

const V_VALUES: readonly (readonly number[])[] = [
  [0.55, 0.9, 0.3, 0.7, 0.4, 0.85],
  [0.4, 0.65, 0.95, 0.3, 0.8, 0.5],
  [0.9, 0.25, 0.6, 0.45, 0.75, 0.35],
];
const NEW_TOKEN_VALUES = [0.8, 0.35, 0.65, 0.9, 0.45, 0.75, 0.3, 0.85] as const;

const UNIFORM_OUTPUT = [0.42, 0.38, 0.44, 0.4, 0.41, 0.39] as const;
const FOCUSED_OUTPUT = [0.92, 0.12, 0.8, 0.25, 0.95, 0.1] as const;
const FOCUSED_TONES: readonly Tone[] = ['attention', 'output', 'image', 'value', 'text', 'attention'];
const UNIFORM_WEIGHTS = [0.33, 0.33, 0.33] as const;

// ---------------------------------------------------------------------------
// 1. 词元与 Q/K/V：三个 token 块 + 每个向上伸出 Q/K/V 三组向量条逐格点亮
// ---------------------------------------------------------------------------
function drawTokensQkv(ctx: CanvasRenderingContext2D, t: number, reduced: boolean): void {
  drawLabel(ctx, '词元 → Q · K · V', 800, 206, {
    align: 'center',
    size: 26,
    weight: 700,
    tone: 'neutral',
    alpha: fadeIn(t, 0.2, 0.5),
  });
  const barW = 6 * 16 + 5 * 3;
  TOKENS.forEach((token, i) => {
    const cx = TOKEN_CENTERS[i] ?? 800;
    const tone = TOKEN_TONES[i] ?? 'text';
    const chipActive = reduced ? 0.25 : 0.25 + 0.2 * pulse01(t, 2.4, i * 0.6);
    tokenChip(ctx, {
      x: cx,
      y: 652,
      anchor: 'center',
      w: 132,
      h: 64,
      label: token,
      sub: `T0${i + 1}`,
      tone,
      active: chipActive,
      alpha: fadeIn(t, 0.1 + i * 0.25, 0.5),
      labelSize: 28,
      subSize: 16,
    });
    flowArrow(ctx, {
      points: [
        { x: cx, y: 618 },
        { x: cx, y: 414 },
      ],
      tone: 'neutral',
      width: 2,
      alpha: 0.75,
      progress: progress01(t, 1.1 + i * 0.2, 0.5),
      arrowSize: 10,
    });
    for (let r = 0; r < 3; r += 1) {
      const rowStart = (r === 0 ? 1.6 : r === 1 ? 4.0 : 6.6) + i * 0.22;
      const reveal = progress01(t, rowStart, 2.2);
      const top = 300 + r * 40;
      const left = cx - barW / 2;
      vectorBar(ctx, {
        x: left,
        y: top,
        values: QKV_VALUES[r]?.[i] ?? [],
        cellW: 16,
        cellH: 28,
        gap: 3,
        tone: QKV_TONES[r] ?? 'text',
        reveal,
        highlightIndex: reveal > 0 && reveal < 1 ? Math.min(5, Math.floor(reveal * 6)) : null,
      });
      drawLabel(ctx, QKV_LABELS[r] ?? '', left - 12, top + 14, {
        align: 'right',
        size: 22,
        weight: 800,
        tone: QKV_TONES[r] ?? 'text',
        alpha: fadeIn(t, rowStart, 0.3),
      });
    }
  });
}

// ---------------------------------------------------------------------------
// 2. Q 与 K 打分：追 的 Q 依次扫过三个 K，分数落入分数带，弧线首次出现
// ---------------------------------------------------------------------------
function drawQkScores(ctx: CanvasRenderingContext2D, t: number, reduced: boolean): void {
  // 左：追 的 Q 向量
  tokenChip(ctx, {
    x: 250,
    y: 196,
    anchor: 'center',
    w: 110,
    h: 54,
    label: '追',
    tone: 'attention',
    active: 0.55,
    labelSize: 26,
  });
  flowArrow(ctx, {
    points: [
      { x: 250, y: 226 },
      { x: 250, y: 262 },
    ],
    tone: 'attention',
    width: 2.2,
    progress: progress01(t, 0.2, 0.5),
    arrowSize: 10,
  });
  const qReveal = progress01(t, 0.3, 0.9);
  vectorBar(ctx, {
    x: 250,
    y: 294,
    anchor: 'center',
    values: Q_VALUES,
    cellW: 24,
    cellH: 44,
    gap: 3,
    tone: 'attention',
    reveal: qReveal,
    highlightIndex: qReveal > 0 && qReveal < 1 ? Math.min(7, Math.floor(qReveal * 8)) : null,
  });
  drawLabel(ctx, 'Q', 131, 294, {
    align: 'right',
    size: 28,
    weight: 800,
    tone: 'attention',
    alpha: fadeIn(t, 0.25, 0.3),
  });

  // 中：三个 K 向量依次被扫描
  const kCenters = [250, 330, 410] as const;
  const kBarW = 8 * 24 + 7 * 3;
  TOKENS.forEach((token, i) => {
    const cy = kCenters[i] ?? 330;
    const reveal = progress01(t, 0.4 + i * 0.18, 1.0);
    const scanStart = 1.0 + i * 1.6;
    const scanP = progress01(t, scanStart, 1.4);
    const scanning = scanP > 0 && scanP < 1;
    drawLabel(ctx, token, 600, cy, {
      align: 'right',
      size: 24,
      weight: 700,
      tone: TOKEN_TONES[i] ?? 'text',
    });
    drawLabel(ctx, 'K', 640, cy, { align: 'left', size: 24, weight: 800, tone: 'output' });
    if (scanning) {
      panel(ctx, {
        x: 668,
        y: cy - 26,
        w: kBarW + 26,
        h: 52,
        fill: 'none',
        stroke: withAlpha(COLORS.attention, 0.85),
        lineWidth: 2,
        radius: 10,
        glow: reduced ? 0 : 10,
      });
    }
    vectorBar(ctx, {
      x: 680,
      y: cy - 18,
      values: K_VALUES[i] ?? [],
      cellW: 24,
      cellH: 36,
      gap: 3,
      tone: 'output',
      reveal,
      highlightIndex: scanning ? Math.min(7, Math.floor(scanP * 8)) : null,
    });
    if (scanning) {
      const beamX = 680 + scanP * kBarW - 3;
      panel(ctx, {
        x: beamX,
        y: cy - 24,
        w: 6,
        h: 48,
        fill: withAlpha(COLORS.attention, 0.85),
        stroke: 'none',
        radius: 3,
      });
    }
  });

  // 右：Q·K 分数带
  drawLabel(ctx, 'Q·K', 1020, 240, { align: 'left', size: 24, weight: 700, tone: 'neutral' });
  const scoreEnds = [2.4, 4.0, 5.6] as const;
  for (let i = 0; i < 3; i += 1) {
    const x = 1020 + i * 130;
    const scoreEnd = scoreEnds[i] ?? 2.4;
    histogram(ctx, {
      x,
      y: 266,
      w: 110,
      h: 140,
      bars: [SCORE_VALUES[i] ?? 0],
      tone: 'attention',
      reveal: progress01(t, scoreEnd, 0.5),
      barGap: 0,
    });
    drawLabel(ctx, SCORE_LABELS[i] ?? '', x + 55, 430, {
      align: 'center',
      size: 24,
      weight: 800,
      tone: 'attention',
      alpha: fadeIn(t, scoreEnd, 0.3),
    });
    drawLabel(ctx, TOKENS[i] ?? '', x + 55, 462, {
      align: 'center',
      size: 18,
      weight: 600,
      tone: 'neutral',
      alpha: fadeIn(t, 0.5 + i * 0.15, 0.3),
    });
  }

  // 下：追 指向三个来源的注意力弧线（粗细 = 归一化权重）
  tokenChip(ctx, {
    x: 800,
    y: 650,
    anchor: 'center',
    w: 110,
    h: 58,
    label: '追',
    tone: 'attention',
    active: 0.5,
    labelSize: 26,
  });
  tokenChip(ctx, {
    x: 560,
    y: 650,
    anchor: 'center',
    w: 110,
    h: 58,
    label: '猫',
    tone: 'text',
    active: 0.2,
    labelSize: 26,
  });
  tokenChip(ctx, {
    x: 1040,
    y: 650,
    anchor: 'center',
    w: 110,
    h: 58,
    label: '狗',
    tone: 'output',
    active: 0.2,
    labelSize: 26,
  });
  const arcProgress = (index: number): number => progress01(t, 5.4 + index * 0.25, 1.0);
  arc(ctx, {
    from: { x: 800, y: 620 },
    to: { x: 560, y: 620 },
    bow: -130,
    tone: 'attention',
    weight: ATTENTION_WEIGHTS[0] ?? 0.3,
    progress: arcProgress(0),
    label: WEIGHT_LABELS[0] ?? '',
    labelTone: 'attention',
    labelSize: 20,
    labelOffset: 16,
    glow: reduced ? 0 : 6,
  });
  arc(ctx, {
    from: { x: 800, y: 620 },
    to: { x: 1040, y: 620 },
    bow: -130,
    tone: 'attention',
    weight: ATTENTION_WEIGHTS[2] ?? 0.3,
    progress: arcProgress(2),
    label: WEIGHT_LABELS[2] ?? '',
    labelTone: 'attention',
    labelSize: 20,
    labelOffset: 16,
    glow: reduced ? 0 : 6,
  });
  const selfProgress = arcProgress(1);
  ring(ctx, {
    cx: 800,
    cy: 650,
    radius: 72,
    tone: 'attention',
    weight: ATTENTION_WEIGHTS[1] ?? 0.14,
    progress: selfProgress,
    glow: reduced ? 0 : 6,
  });
  if (selfProgress > 0.35) {
    drawLabel(ctx, WEIGHT_LABELS[1] ?? '', 800, 562, {
      align: 'center',
      size: 20,
      weight: 700,
      tone: 'attention',
      alpha: clamp01((selfProgress - 0.35) / 0.3),
    });
  }
}

// ---------------------------------------------------------------------------
// 3. softmax 权重：3×3 分数矩阵 → 选中追行 → 经 softmax 曲线归一 → 权重合计 1.00
// ---------------------------------------------------------------------------
function drawSoftmaxWeights(ctx: CanvasRenderingContext2D, t: number, reduced: boolean): void {
  const rowReveal = progress01(t, 0.1, 1.1);
  let selectedRow = 1;
  if (windowEnvelope(t, 6.8, 7.8, 0.25) > 0.5) selectedRow = 0;
  else if (windowEnvelope(t, 7.9, 8.9, 0.25) > 0.5) selectedRow = 2;

  drawLabel(ctx, '分数', 300, 298, { align: 'left', size: 22, weight: 700, tone: 'neutral' });
  drawLabel(ctx, '3×3', 520, 298, { align: 'right', size: 20, weight: 600, tone: 'neutral' });
  matrixGrid(ctx, {
    x: 300,
    y: 340,
    values: SCORE_MATRIX_NORM,
    cellW: 68,
    cellH: 56,
    gap: 8,
    rowLabels: TOKENS,
    colLabels: TOKENS,
    tone: 'attention',
    labelSize: 20,
    rowReveal,
    highlightRow: t >= 1.2 ? selectedRow : null,
  });

  // 从选中行流向权重区的脉冲通道
  const flowPath: Point[] = [
    { x: 536, y: 432 },
    { x: 700, y: 432 },
    { x: 860, y: 432 },
    { x: 968, y: 432 },
  ];
  flowArrow(ctx, {
    points: flowPath,
    tone: 'attention',
    width: 2.5,
    progress: progress01(t, 1.4, 0.8),
    glow: 6,
  });
  if (!reduced && t >= 2.6) {
    pulse(ctx, {
      path: flowPath,
      p: ((t - 2.6) / 1.6) % 1,
      tone: 'attention',
      radius: 6,
      trail: 0.16,
      glow: 14,
    });
  }

  // softmax 标签与归一化曲线
  const softmaxActive = windowEnvelope(t, 2.6, 5.6, 0.25);
  codeLabel(ctx, {
    x: 740,
    y: 228,
    text: 'softmax',
    size: 32,
    tone: 'attention',
    pill: true,
    active: softmaxActive,
  });
  panel(ctx, {
    x: 600,
    y: 262,
    w: 280,
    h: 106,
    fill: withAlpha(COLORS.panel, 0.8),
    stroke: withAlpha(COLORS.line, 0.95),
    radius: 14,
  });
  const curveP = progress01(t, 2.8, 1.8);
  const x0 = 622;
  const x1 = 858;
  const yBase = 352;
  const yTop = 280;
  ctx.save();
  ctx.strokeStyle = withAlpha(COLORS.line, 0.9);
  ctx.lineWidth = 1.2;
  ctx.setLineDash([4, 5]);
  ctx.beginPath();
  ctx.moveTo(x0, yBase);
  ctx.lineTo(x1, yBase);
  ctx.stroke();
  ctx.setLineDash([]);
  if (curveP > 0) {
    const samples = Math.max(2, Math.round(40 * curveP));
    ctx.beginPath();
    ctx.moveTo(x0, yBase);
    for (let k = 1; k <= samples; k += 1) {
      const u = (k / samples) * curveP;
      ctx.lineTo(x0 + (x1 - x0) * u, yBase - Math.pow(u, 2.4) * (yBase - yTop));
    }
    ctx.strokeStyle = COLORS.attention;
    ctx.lineWidth = 3;
    ctx.lineJoin = 'round';
    ctx.stroke();
  }
  ctx.restore();

  // 权重三格
  drawLabel(ctx, '权重', 980, 298, { align: 'left', size: 22, weight: 700, tone: 'attention' });
  matrixGrid(ctx, {
    x: 980,
    y: 340,
    values: [WEIGHT_ROW],
    cellW: 110,
    cellH: 84,
    gap: 16,
    colLabels: TOKENS,
    cellLabels: WEIGHT_CELL_LABELS,
    tone: 'attention',
    labelSize: 24,
    colReveal: progress01(t, 2.9, 2.5),
  });

  // 权重堆叠条 + 合计 1.00
  const innerW = 362;
  panel(ctx, {
    x: 980,
    y: 470,
    w: innerW,
    h: 24,
    fill: withAlpha(COLORS.panel, 0.9),
    stroke: withAlpha(COLORS.line, 0.9),
    radius: 12,
  });
  const barGrowth = progress01(t, 5.2, 1.6);
  ctx.save();
  let segX = 980;
  for (let i = 0; i < WEIGHT_ROW.length; i += 1) {
    const weight = WEIGHT_ROW[i] ?? 0;
    const segW = innerW * weight * barGrowth;
    if (segW > 0.5) {
      ctx.fillStyle = toneColor(WEIGHT_TONES[i] ?? 'attention');
      ctx.fillRect(segX + 2, 473, Math.max(0, segW - 4), 18);
    }
    segX += innerW * weight;
  }
  ctx.restore();
  drawLabel(ctx, 'Σ = 1.00', 1161, 524, {
    align: 'center',
    size: 28,
    weight: 800,
    tone: 'attention',
    alpha: fadeIn(t, 5.6, 0.4),
  });
}

// ---------------------------------------------------------------------------
// 4. V 的加权汇合：权重粗细弧线 + 三条 V 沿弧线流入混合节点 + 新追向量逐维生成
// ---------------------------------------------------------------------------
function drawWeightedSum(ctx: CanvasRenderingContext2D, t: number, reduced: boolean): void {
  const oldFade = progress01(t, 6.8, 1.8);
  const vWidth = 6 * 22 + 5 * 3;
  const sources: readonly Point[] = [
    { x: 400, y: 336 },
    { x: 800, y: 336 },
    { x: 1200, y: 336 },
  ];
  const ends: readonly Point[] = [
    { x: 754, y: 498 },
    { x: 800, y: 470 },
    { x: 846, y: 498 },
  ];
  const controls: readonly Point[] = [
    { x: 520, y: 430 },
    { x: 880, y: 404 },
    { x: 1080, y: 430 },
  ];
  TOKEN_CENTERS.forEach((cx, i) => {
    const tone = TOKEN_TONES[i] ?? 'text';
    const dim = i === 1 ? oldFade : 0;
    tokenChip(ctx, {
      x: cx,
      y: 196,
      anchor: 'center',
      w: 110,
      h: 56,
      label: TOKENS[i] ?? '',
      tone,
      active: i === 1 ? 0.6 : 0.2,
      dim,
      alpha: fadeIn(t, 0.05 + i * 0.12, 0.35),
      labelSize: 26,
    });
    flowArrow(ctx, {
      points: [
        { x: cx, y: 226 },
        { x: cx, y: 290 },
      ],
      tone: 'value',
      width: 2,
      alpha: 0.75 * (1 - 0.65 * dim),
      progress: progress01(t, 0.2 + i * 0.12, 0.4),
      arrowSize: 10,
    });
    const reveal = progress01(t, 0.2 + i * 0.18, 0.9);
    const left = cx - vWidth / 2;
    vectorBar(ctx, {
      x: left,
      y: 296,
      values: V_VALUES[i] ?? [],
      cellW: 22,
      cellH: 36,
      gap: 3,
      tone: 'value',
      reveal,
      dim,
      highlightIndex: reveal > 0 && reveal < 1 ? Math.min(5, Math.floor(reveal * 6)) : null,
    });
    drawLabel(ctx, 'V', left - 12, 314, {
      align: 'right',
      size: 24,
      weight: 800,
      tone: 'value',
      alpha: fadeIn(t, 0.3 + i * 0.15, 0.3) * (1 - 0.65 * dim),
    });
  });

  for (let i = 0; i < 3; i += 1) {
    const geo = arc(ctx, {
      from: sources[i] ?? { x: 800, y: 336 },
      to: ends[i] ?? { x: 800, y: 470 },
      control: controls[i],
      tone: 'attention',
      weight: ATTENTION_WEIGHTS[i] ?? 0.3,
      progress: progress01(t, 0.6 + i * 0.15, 0.9),
      label: WEIGHT_LABELS[i] ?? '',
      labelTone: 'attention',
      labelSize: 20,
      labelOffset: 16,
      glow: 6,
    });
    if (!reduced && t >= 2.4 && t <= 5.6) {
      const path: Point[] = [];
      for (let k = 0; k <= 18; k += 1) {
        path.push(arcPointAt(geo.start, geo.control, geo.end, k / 18));
      }
      pulse(ctx, {
        path,
        p: ((t - 2.4) / 1.4 + i / 3) % 1,
        tone: 'value',
        radius: 7,
        trail: 0.18,
        glow: 14,
      });
    }
  }

  const mixEnvelope = windowEnvelope(t, 2.4, 5.6, 0.4);
  nodeGraph(ctx, {
    nodes: [
      {
        id: 'mix',
        label: 'Σ',
        sub: 'mix',
        x: 800,
        y: 520,
        r: 46,
        tone: 'attention',
        active: 0.3 + 0.6 * mixEnvelope,
        alpha: fadeIn(t, 0.4, 0.5),
      },
    ],
    labelSize: 30,
  });

  flowArrow(ctx, {
    points: [
      { x: 800, y: 598 },
      { x: 800, y: 640 },
    ],
    tone: 'attention',
    width: 3,
    progress: progress01(t, 5.4, 0.5),
    glow: 6,
  });
  const newReveal = progress01(t, 5.6, 2.6);
  const newLeft = 800 - (8 * 26 + 7 * 3) / 2;
  vectorBar(ctx, {
    x: newLeft,
    y: 648,
    values: NEW_TOKEN_VALUES,
    cellW: 26,
    cellH: 48,
    gap: 3,
    tone: 'attention',
    reveal: newReveal,
    highlightIndex: newReveal > 0 && newReveal < 1 ? Math.min(7, Math.floor(newReveal * 8)) : null,
  });
  drawLabel(ctx, '追′', newLeft - 14, 672, {
    align: 'right',
    size: 28,
    weight: 800,
    tone: 'attention',
    alpha: fadeIn(t, 5.5, 0.3),
  });
}

// ---------------------------------------------------------------------------
// 5. 平均 vs 重点：并排小面板（均匀权重→模糊灰向量；注意力权重→清晰彩色向量）
// ---------------------------------------------------------------------------
function drawUniformVsAttention(ctx: CanvasRenderingContext2D, t: number, reduced: boolean): void {
  const panels = [
    { x: 140, y: 200, label: '均匀', tone: 'neutral' as Tone, isAttention: false },
    { x: 840, y: 200, label: '注意力', tone: 'attention' as Tone, isAttention: true },
  ];
  const sourceRows = [270, 340, 410] as const;
  panels.forEach((p) => {
    const isAttention = p.isAttention;
    const start = isAttention ? 2.6 : 0.2;
    const highlight = isAttention ? fadeIn(t, 6.0, 0.4) : 0;
    panel(ctx, {
      x: p.x,
      y: p.y,
      w: 620,
      h: 440,
      radius: 22,
      fill: withAlpha(COLORS.panel, 0.8),
      stroke: isAttention
        ? withAlpha(mixHex(COLORS.line, COLORS.attention, 0.5 * highlight), 0.95)
        : withAlpha(COLORS.line, 0.95),
      lineWidth: 1.5 + highlight,
    });
    if (highlight > 0) {
      panel(ctx, {
        x: p.x - 10,
        y: p.y - 10,
        w: 640,
        h: 460,
        fill: 'none',
        stroke: withAlpha(COLORS.attention, 0.85),
        lineWidth: 3,
        radius: 28,
        glow: 16 + (reduced ? 0 : 4 * pulse01(t, 1.6)),
        alpha: highlight,
      });
    }
    for (let i = 0; i < 3; i += 1) {
      const y = sourceRows[i] ?? 270;
      const barReveal = progress01(t, start + i * 0.12, 0.55);
      vectorBar(ctx, {
        x: p.x + 100,
        y,
        values: V_VALUES[i] ?? [],
        cellW: 20,
        cellH: 32,
        gap: 3,
        tone: 'value',
        reveal: barReveal,
        highlightIndex: barReveal > 0 && barReveal < 1 ? Math.min(4, Math.floor(barReveal * 5)) : null,
      });
      drawLabel(ctx, TOKENS[i] ?? '', p.x + 88, y + 16, {
        align: 'right',
        size: 20,
        weight: 700,
        tone: TOKEN_TONES[i] ?? 'text',
        alpha: fadeIn(t, start + i * 0.1, 0.3),
      });
      const from = { x: p.x + 214, y: y + 16 };
      const target = { x: p.x + 388, y: 344 + i * 12 };
      const weights = isAttention ? ATTENTION_WEIGHTS : UNIFORM_WEIGHTS;
      arc(ctx, {
        from,
        to: target,
        control: arcControlPoint(from, target, (i - 1) * 26),
        tone: isAttention ? 'attention' : 'neutral',
        weight: weights[i] ?? 0.33,
        progress: progress01(t, (isAttention ? 2.8 : 0.6) + i * 0.15, 0.6),
        alpha: isAttention ? 1 : 0.75,
      });
    }
    const outX = p.x + 390;
    const outY = 332;
    if (!isAttention) {
      const reveal = progress01(t, 1.4, 1.2);
      if (reveal > 0) {
        panel(ctx, {
          x: outX - 14,
          y: outY - 14,
          w: 192,
          h: 76,
          radius: 24,
          fill: withAlpha(COLORS.textDim, 0.08 * reveal),
          stroke: 'none',
        });
        panel(ctx, {
          x: outX - 6,
          y: outY - 8,
          w: 176,
          h: 64,
          radius: 20,
          fill: withAlpha(COLORS.textDim, 0.1 * reveal),
          stroke: 'none',
        });
      }
      vectorBar(ctx, {
        x: outX,
        y: outY,
        values: UNIFORM_OUTPUT,
        cellW: 24,
        cellH: 48,
        gap: 4,
        tone: 'neutral',
        reveal,
      });
    } else {
      const outReveal = progress01(t, 4.2, 1.8);
      for (let d = 0; d < FOCUSED_OUTPUT.length; d += 1) {
        const cellP = clamp01(outReveal * FOCUSED_OUTPUT.length - d);
        if (cellP <= 0) continue;
        vectorBar(ctx, {
          x: outX + d * 28,
          y: outY,
          values: [FOCUSED_OUTPUT[d] ?? 0],
          cellW: 24,
          cellH: 48,
          gap: 0,
          tone: FOCUSED_TONES[d] ?? 'attention',
          reveal: 1,
          alpha: cellP,
        });
      }
      if (outReveal > 0) {
        panel(ctx, {
          x: outX - 10,
          y: outY - 10,
          w: 184,
          h: 68,
          radius: 16,
          fill: 'none',
          stroke: withAlpha(COLORS.attention, 0.7),
          lineWidth: 2,
          glow: 10,
          alpha: outReveal,
        });
      }
    }
    drawLabel(ctx, 'V′', outX, outY - 26, {
      align: 'left',
      size: 20,
      weight: 700,
      tone: isAttention ? 'attention' : 'neutral',
      alpha: fadeIn(t, start, 0.3),
    });
    drawLabel(ctx, p.label, p.x + 310, 692, {
      align: 'center',
      size: 30,
      weight: 800,
      tone: p.tone,
      alpha: fadeIn(t, start, 0.4),
    });
  });
}

// ---------------------------------------------------------------------------
// 6. 动作公式：QKᵀ → softmax → ×V 三个积木依次点亮 + 数据脉冲 + 收束框
// ---------------------------------------------------------------------------
function drawAttentionFormula(ctx: CanvasRenderingContext2D, t: number, reduced: boolean): void {
  const settle = fadeIn(t, 5.0, 0.5);
  const activeQk = Math.max(windowEnvelope(t, 0.5, 1.8, 0.2), 0.35 * settle);
  const activeSoft = Math.max(windowEnvelope(t, 1.8, 3.4, 0.2), 0.35 * settle);
  const activeV = Math.max(windowEnvelope(t, 3.4, 5.0, 0.2), 0.35 * settle);
  const drawPulseIf = (path: Point[], p: number, tone: Tone): void => {
    if (reduced) return;
    if (p <= 0 || p >= 1) return;
    pulse(ctx, { path, p, tone, radius: 6, trail: 0.2, glow: 14 });
  };
  if (t >= 5.0) {
    panel(ctx, {
      x: 260,
      y: 200,
      w: 1070,
      h: 470,
      fill: 'none',
      stroke: withAlpha(COLORS.attention, 0.5),
      lineWidth: 2,
      radius: 28,
      glow: 10,
      alpha: settle,
    });
  }

  // 输入 Q / K
  vectorBar(ctx, {
    x: 300,
    y: 228,
    values: [0.8, 0.35, 0.9, 0.5, 0.75],
    cellW: 14,
    cellH: 28,
    gap: 3,
    tone: 'attention',
    reveal: progress01(t, 0.1, 0.5),
  });
  vectorBar(ctx, {
    x: 430,
    y: 228,
    values: [0.3, 0.8, 0.45, 0.6, 0.25],
    cellW: 14,
    cellH: 28,
    gap: 3,
    tone: 'output',
    reveal: progress01(t, 0.15, 0.5),
  });
  drawLabel(ctx, 'Q', 286, 242, { align: 'right', size: 22, weight: 800, tone: 'attention' });
  drawLabel(ctx, 'K', 526, 242, { align: 'left', size: 22, weight: 800, tone: 'output' });
  const qPath: Point[] = [
    { x: 341, y: 260 },
    { x: 341, y: 326 },
    { x: 376, y: 354 },
  ];
  const kPath: Point[] = [
    { x: 471, y: 260 },
    { x: 471, y: 326 },
    { x: 444, y: 354 },
  ];
  flowArrow(ctx, {
    points: qPath,
    tone: 'attention',
    width: 2.2,
    progress: progress01(t, 0.3, 0.5),
    arrowSize: 10,
  });
  flowArrow(ctx, {
    points: kPath,
    tone: 'output',
    width: 2.2,
    progress: progress01(t, 0.35, 0.5),
    arrowSize: 10,
  });
  drawPulseIf(qPath, progress01(t, 0.7, 0.8), 'attention');
  drawPulseIf(kPath, progress01(t, 0.75, 0.8), 'output');

  // 三个图形积木
  block(ctx, {
    x: 300,
    y: 360,
    w: 220,
    h: 110,
    label: 'QKᵀ',
    tone: 'attention',
    active: activeQk,
    labelSize: 36,
  });
  block(ctx, {
    x: 690,
    y: 360,
    w: 220,
    h: 110,
    label: 'softmax',
    tone: 'output',
    active: activeSoft,
    labelSize: 34,
  });
  block(ctx, {
    x: 1060,
    y: 360,
    w: 220,
    h: 110,
    label: '×V',
    tone: 'value',
    active: activeV,
    labelSize: 36,
  });

  const path12: Point[] = [
    { x: 522, y: 415 },
    { x: 688, y: 415 },
  ];
  const path23: Point[] = [
    { x: 912, y: 415 },
    { x: 1058, y: 415 },
  ];
  flowArrow(ctx, {
    points: path12,
    tone: 'text',
    width: 3,
    progress: progress01(t, 1.6, 0.5),
    arrowSize: 12,
  });
  flowArrow(ctx, {
    points: path23,
    tone: 'text',
    width: 3,
    progress: progress01(t, 3.2, 0.5),
    arrowSize: 12,
  });
  drawPulseIf(path12, progress01(t, 1.9, 0.8), 'output');
  drawPulseIf(path23, progress01(t, 3.0, 0.8), 'attention');

  // 输入 V 与输出向量
  vectorBar(ctx, {
    x: 1170,
    y: 250,
    anchor: 'center',
    values: [0.55, 0.9, 0.3, 0.7, 0.4],
    cellW: 14,
    cellH: 28,
    gap: 3,
    tone: 'value',
    reveal: progress01(t, 0.2, 0.5),
  });
  drawLabel(ctx, 'V', 1118, 250, { align: 'right', size: 22, weight: 800, tone: 'value' });
  const vPath: Point[] = [
    { x: 1170, y: 268 },
    { x: 1170, y: 354 },
  ];
  flowArrow(ctx, {
    points: vPath,
    tone: 'value',
    width: 2.2,
    progress: progress01(t, 3.2, 0.5),
    arrowSize: 10,
  });
  drawPulseIf(vPath, progress01(t, 3.3, 0.8), 'value');

  const outPath: Point[] = [
    { x: 1170, y: 472 },
    { x: 1170, y: 576 },
  ];
  flowArrow(ctx, {
    points: outPath,
    tone: 'output',
    width: 3,
    progress: progress01(t, 4.4, 0.5),
    arrowSize: 12,
  });
  drawPulseIf(outPath, progress01(t, 4.5, 0.8), 'output');
  const outReveal = progress01(t, 4.8, 1.2);
  vectorBar(ctx, {
    x: 1170,
    y: 600,
    anchor: 'center',
    values: [0.6, 0.85, 0.4, 0.9, 0.55, 0.75],
    cellW: 24,
    cellH: 40,
    gap: 3,
    tone: 'output',
    reveal: outReveal,
    highlightIndex: outReveal > 0 && outReveal < 1 ? Math.min(5, Math.floor(outReveal * 6)) : null,
  });
  drawLabel(ctx, '输出', 1262, 620, {
    align: 'left',
    size: 22,
    weight: 700,
    tone: 'output',
    alpha: fadeIn(t, 4.4, 0.3),
  });
}

const episode: SeriesEpisode = {
  order: 1,
  id: 'attention',
  title: '注意力机制：模型如何“看重点”',
  short: '注意力',
  conceptTag: '注意力机制 · Attention',
  tagline: '按相关度打分，再对信息加权求和。',
  keywords: ['注意力', 'Attention', 'Query', 'Key', 'Value', 'softmax', '权重', '加权求和', '看重点'],
  duration: 53,
  scenes: [
    {
      id: 'tokens-qkv',
      title: '词元与 Q/K/V',
      short: '词元',
      duration: 10,
      visual: 'tokens-qkv',
      summary:
        '「猫」「追」「狗」三个词元先各自投影出三组向量：Q（查询）、K（键）和 V（值）。Q 与 K 用来计算相关度分数，V 承载将被加权汇合的内容。',
      captions: [
        {
          from: 0,
          to: 1.8,
          text: '先把句子切成词元：猫、追、狗，排成一行；每个词元都会投影出三组向量。',
          hot: true,
        },
        {
          from: 1.8,
          to: 4.2,
          text: '先看 Q：每个词元向上伸出一根查询向量 Q，告诉别的词「我想找什么」。',
        },
        {
          from: 4.2,
          to: 6.8,
          text: '再看 K：键向量 K 像每个词的标签，等着被别的 Q 拿来打分。',
        },
        {
          from: 6.8,
          to: 10,
          text: '最后是 V：值向量 V 承载真正要被取走并汇总的信息；三组向量逐格点亮。',
        },
      ],
    },
    {
      id: 'qk-scores',
      title: 'Q 与 K 打分',
      short: '打分',
      duration: 9,
      visual: 'qk-scores',
      summary:
        '用「追」的 Q 向量逐个与「猫」「追」「狗」的 K 向量做点积，得到 2.1、0.7、1.4 三个分数；分数落进分数带，并以弧线粗细表示相关度。',
      captions: [
        {
          from: 0,
          to: 2.4,
          text: '取「追」的 Q 向量，依次和每个词的 K 向量做点积，得到相关度分数。',
          hot: true,
        },
        {
          from: 2.4,
          to: 4.2,
          text: 'Q 与「猫」的 K 点积得到 2.1 分，Q 与「追」的 K 得到 0.7 分。',
        },
        {
          from: 4.2,
          to: 6.0,
          text: '再扫到「狗」的 K，得到 1.4 分：分数越高，说明这对词越相关。',
        },
        {
          from: 6.0,
          to: 9,
          text: '分数变成弧线的粗细：分数越高，从「追」连向那个词的注意力弧线就越粗。',
        },
      ],
    },
    {
      id: 'softmax-weights',
      title: 'softmax 权重',
      short: '权重',
      duration: 10,
      visual: 'softmax-weights',
      summary:
        '3×3 分数矩阵逐行经 softmax 归一成注意力权重；「追」这一行变成 0.57、0.14、0.29，合计 1.00，其他行也会各自归一化。',
      captions: [
        {
          from: 0,
          to: 2.6,
          text: '把每个词对全句的分数排成矩阵，就得到一张 3×3 的分数矩阵；每一行对应一个词的打分。',
          hot: true,
        },
        {
          from: 2.6,
          to: 5.6,
          text: '选中「追」这一行，让三个分数经过 softmax：数值被压进 0 到 1，并且全部加起来等于 1。',
        },
        {
          from: 5.6,
          to: 7.0,
          text: '归一化后得到注意力权重 0.57、0.14、0.29，合计 1.00，权重越大分到的注意力越多。',
        },
        {
          from: 7.0,
          to: 10,
          text: '其余两行也会各自做 softmax，这里让它们短暂点亮，说明每一行都是一次权重分配。',
        },
      ],
    },
    {
      id: 'weighted-sum',
      title: 'V 的加权汇合',
      short: '汇合',
      duration: 9,
      visual: 'weighted-sum',
      summary:
        '以注意力权重为粗细的三条弧线，把三个来源的 V 向量送入混合节点；加权求和后逐维生成带上下文的新「追」向量，旧向量淡出。',
      captions: [
        {
          from: 0,
          to: 2.4,
          text: '接下来用权重去汇合 V：权重决定每条信息通道的粗细，0.57、0.14、0.29 各走各的弧线。',
          hot: true,
        },
        {
          from: 2.4,
          to: 5.6,
          text: '三条 V 向量沿着各自的弧线流入混合节点，权重越高的来源，贡献越大。',
        },
        {
          from: 5.6,
          to: 9,
          text: '混合节点把三份信息加权求和，逐维生成新的「追」向量，旧向量随之淡出。',
        },
      ],
    },
    {
      id: 'uniform-vs-attention',
      title: '平均 vs 重点',
      short: '对比',
      duration: 8,
      visual: 'uniform-vs-attention',
      summary:
        '并排对比：均匀权重把三份 V 平均混合成模糊的灰色向量；注意力权重按相关度加权混合，得到清晰鲜明的向量。',
      captions: [
        {
          from: 0,
          to: 2.6,
          text: '如果对三个词一视同仁、平均分配权重，混合出来的向量会灰扑扑、抓不住重点。',
          hot: true,
        },
        {
          from: 2.6,
          to: 6.0,
          text: '换成分级的注意力权重，同样的三份 V 被按重点重新汇合，得到的向量更清晰、更有区分度。',
        },
        {
          from: 6.0,
          to: 8,
          text: '左边是均匀平均，右边是按相关度加权：注意力让模型知道该重点看谁。',
        },
      ],
    },
    {
      id: 'attention-formula',
      title: '动作公式',
      short: '公式',
      duration: 7,
      visual: 'attention-formula',
      summary:
        '注意力公式的动作顺序：QKᵀ 计算分数，softmax 归一成权重，再乘以 V 得到加权输出；三个图形积木依次点亮收束。',
      captions: [
        {
          from: 0,
          to: 1.8,
          text: '把整个过程压缩成一行动作：先用 Q 和 K 的转置矩阵相乘打分，得到 QKᵀ。',
          hot: true,
        },
        {
          from: 1.8,
          to: 3.4,
          text: '再用 softmax 把分数变成权重，最后乘上 V：权重决定每个 V 出多少力。',
        },
        {
          from: 3.4,
          to: 5.0,
          text: '乘以 V 后得到加权输出，数据脉冲从 Q、K 流经权重，最后汇入输出向量。',
        },
        {
          from: 5.0,
          to: 7,
          text: 'QKᵀ → softmax → ×V，三个积木依次点亮并收束：注意力就是对 V 按相关度加权求和。',
        },
      ],
    },
  ],
  drawScene(ctx, { scene, t, reduced }) {
    switch (scene.visual) {
      case 'tokens-qkv':
        drawTokensQkv(ctx, t, reduced);
        break;
      case 'qk-scores':
        drawQkScores(ctx, t, reduced);
        break;
      case 'softmax-weights':
        drawSoftmaxWeights(ctx, t, reduced);
        break;
      case 'weighted-sum':
        drawWeightedSum(ctx, t, reduced);
        break;
      case 'uniform-vs-attention':
        drawUniformVsAttention(ctx, t, reduced);
        break;
      case 'attention-formula':
        drawAttentionFormula(ctx, t, reduced);
        break;
      default:
        drawLabel(ctx, '—', 800, 468, { align: 'center', size: 32, weight: 700, tone: 'neutral' });
        break;
    }
  },
};

export default episode;
