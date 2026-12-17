/**
 * 第 06 集 · 前馈网络、残差与层归一化（6 镜 52s）。
 * 机制示意图主体：进入子层（Attention + 旁路）、LayerNorm 分布归一（直方图 + μ/σ 指针）、
 * FFN 展宽→激活→收缩（20 根隐藏维度柱）、残差汇合（旁路弧线 + ⊕ + LN + 向上流出）、
 * 有无稳定器对比（无残差衰减 / 无 LayerNorm 漂出 / 有残差+LN 稳定）、收束（x → Attn → ⊕ → LN → FFN → ⊕ → LN）。
 * 画布只留短标签/数字/符号；无随机/墙钟/网络/存储；绘制只依赖 t 与 reduced（reduced 只冻结装饰脉冲）。
 */
import type { SeriesEpisode } from '../../types';
import {
  COLORS,
  arcPointAt,
  block,
  clamp01,
  drawLabel,
  easeInOutCubic,
  easeOutCubic,
  fadeIn,
  flowArrow,
  histogram,
  lerp,
  mixHex,
  nodeGraph,
  panel,
  progress01,
  pulse,
  pulse01,
  residualLane,
  ring,
  toneColor,
  vectorBar,
  windowEnvelope,
  withAlpha,
  type Point,
  type Tone,
} from '../kit';

function pulseOnArc(
  ctx: CanvasRenderingContext2D,
  from: Point,
  control: Point,
  to: Point,
  p: number,
  tone: Tone,
  radius = 6,
  alpha = 1,
): void {
  const pos = arcPointAt(from, control, to, p);
  ctx.save();
  ctx.globalAlpha = clamp01(ctx.globalAlpha * alpha);
  ctx.beginPath();
  ctx.arc(pos.x, pos.y, radius * 2.1, 0, Math.PI * 2);
  ctx.fillStyle = withAlpha(toneColor(tone), 0.22);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(pos.x, pos.y, radius, 0, Math.PI * 2);
  ctx.fillStyle = toneColor(tone);
  ctx.fill();
  ctx.restore();
}

/** 扇出/扇入连线：每根线按各自 progress 从起点生长到目标。 */
function drawFanLines(
  ctx: CanvasRenderingContext2D,
  from: Point,
  targets: readonly Point[],
  progresses: readonly number[],
  color: string,
  width: number,
  alpha: number,
): void {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.globalAlpha = clamp01(ctx.globalAlpha * clamp01(alpha));
  for (let i = 0; i < targets.length; i += 1) {
    const target = targets[i];
    const p = clamp01(progresses[i] ?? 0);
    if (!target || p <= 0) continue;
    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    ctx.lineTo(lerp(from.x, target.x, p), lerp(from.y, target.y, p));
    ctx.stroke();
  }
  ctx.restore();
}

// ---------------------------------------------------------------------------
// 01 进入子层：向量条进入 Attention，输出向量与旁路原始向量等待相加
// ---------------------------------------------------------------------------

const SUB_IN = [0.6, 0.75, 0.5, 0.8, 0.55, 0.7, 0.45, 0.85, 0.6, 0.5];
const SUB_OUT = [0.35, 0.65, 0.55, 0.75, 0.4, 0.7, 0.5, 0.8, 0.45, 0.6];
const SUB_TOP_ROUTE: readonly Point[] = [
  { x: 1227, y: 308 },
  { x: 1340, y: 308 },
  { x: 1340, y: 444 },
  { x: 1391, y: 449 },
];
const SUB_BOTTOM_ROUTE: readonly Point[] = [
  { x: 1227, y: 642 },
  { x: 1340, y: 642 },
  { x: 1340, y: 468 },
  { x: 1391, y: 463 },
];

function drawEnterSublayer(ctx: CanvasRenderingContext2D, t: number, reduced: boolean): void {
  // 输入向量条 x。
  vectorBar(ctx, {
    x: 140,
    y: 432,
    values: SUB_IN,
    cellW: 20,
    cellH: 48,
    gap: 3,
    tone: 'text',
    reveal: progress01(t, 0.1, 0.8),
  });
  drawLabel(ctx, 'x', 140, 400, { align: 'left', size: 22, weight: 700, tone: 'text' });

  // 输入 → Attention。
  flowArrow(ctx, {
    points: [{ x: 367, y: 456 }, { x: 636, y: 456 }],
    tone: 'text',
    width: 2.5,
    progress: progress01(t, 0.8, 0.7),
    alpha: t >= 0.8 ? 1 : 0,
  });
  const enterP = reduced ? 1 : progress01(t, 1.2, 1.2);
  if (enterP > 0) {
    pulse(ctx, {
      path: [{ x: 367, y: 456 }, { x: 660, y: 456 }],
      p: enterP,
      tone: 'attention',
      radius: 6,
      trail: 0.1,
    });
  }

  // Attention 图形块。
  block(ctx, {
    x: 660,
    y: 408,
    w: 280,
    h: 96,
    label: 'Attention',
    sublabel: '自注意力',
    tone: 'attention',
    active: windowEnvelope(t, 1.4, 2.6, 0.25),
    alpha: fadeIn(t, 0.9, 0.5),
    labelSize: 28,
    sublabelSize: 16,
  });

  // 输出路径：Attention → 顶部输出向量条。
  flowArrow(ctx, {
    points: [
      { x: 940, y: 456 },
      { x: 1000, y: 456 },
      { x: 1000, y: 308 },
      { x: 1016, y: 308 },
    ],
    tone: 'output',
    width: 2.5,
    progress: progress01(t, 2.4, 1.0),
    alpha: t >= 2.4 ? 1 : 0,
  });
  drawLabel(ctx, 'Attn(x)', 1020, 256, { align: 'left', size: 20, weight: 700, tone: 'output', alpha: fadeIn(t, 2.6, 0.4) });
  vectorBar(ctx, {
    x: 1020,
    y: 286,
    values: SUB_OUT,
    cellW: 18,
    cellH: 44,
    gap: 3,
    tone: 'output',
    reveal: progress01(t, 3.0, 1.2),
  });

  // 残差旁路：原始输入沿弧线绕过 Attention，到达旁路向量条。
  const laneP = progress01(t, 2.6, 1.4);
  if (laneP > 0) {
    residualLane(ctx, {
      from: { x: 600, y: 456 },
      to: { x: 1016, y: 642 },
      bow: 100,
      tone: 'value',
      weight: 3,
      progress: laneP,
      glow: 4,
    });
    drawLabel(ctx, '旁路', 808, 560, { align: 'center', size: 18, weight: 700, tone: 'value', alpha: laneP });
  }
  drawLabel(ctx, 'x', 1020, 590, { align: 'left', size: 20, weight: 700, tone: 'value', alpha: fadeIn(t, 3.4, 0.4) });
  vectorBar(ctx, {
    x: 1020,
    y: 620,
    values: SUB_IN,
    cellW: 18,
    cellH: 44,
    gap: 3,
    tone: 'value',
    reveal: progress01(t, 3.6, 1.2),
  });

  // 两个向量各自走向相加节点（等待相加）。
  const topRouteP = progress01(t, 4.6, 0.9);
  flowArrow(ctx, {
    points: SUB_TOP_ROUTE,
    tone: 'output',
    width: 2.5,
    progress: topRouteP,
    alpha: t >= 4.6 ? 1 : 0,
  });
  const bottomRouteP = progress01(t, 5.0, 0.9);
  flowArrow(ctx, {
    points: SUB_BOTTOM_ROUTE,
    tone: 'value',
    width: 2.5,
    progress: bottomRouteP,
    alpha: t >= 5.0 ? 1 : 0,
  });

  const plusAlpha = fadeIn(t, 5.6, 0.5);
  const plusActive = clamp01(plusAlpha * (0.45 + 0.55 * pulse01(t, 0.9)));
  nodeGraph(ctx, {
    nodes: [
      {
        id: 'plus',
        label: '+',
        x: 1420,
        y: 456,
        r: 28,
        tone: 'attention',
        alpha: plusAlpha,
        active: plusActive,
      },
    ],
    labelSize: 28,
  });

  // 两路数据包同时抵达相加节点前。
  const topPulseP = reduced ? 1 : progress01(t, 5.8, 0.9);
  if (topPulseP > 0) {
    pulse(ctx, { path: SUB_TOP_ROUTE, p: topPulseP, tone: 'output', radius: 6, trail: 0.14 });
  }
  const bottomPulseP = reduced ? 1 : progress01(t, 6.1, 0.9);
  if (bottomPulseP > 0) {
    pulse(ctx, { path: SUB_BOTTOM_ROUTE, p: bottomPulseP, tone: 'value', radius: 6, trail: 0.14 });
  }
}

// ---------------------------------------------------------------------------
// 02 LayerNorm：直方图分布 + μ/σ 指针移动 + 柱形聚拢到标准范围 + 向量重着色
// ---------------------------------------------------------------------------

const LN_RAW = [0.92, 0.86, 0.8, 0.76, 0.7, 0.66, 0.6, 0.56, 0.5, 0.46];
const LN_NORM = [0.28, 0.55, 0.7, 0.5, 0.82, 0.62, 0.38, 0.76, 0.46, 0.64];
const LN_SKEW = [0.06, 0.1, 0.16, 0.24, 0.36, 0.56, 0.8, 0.96, 0.84, 0.58];
const LN_CENTERED = [0.08, 0.14, 0.26, 0.52, 0.84, 0.96, 0.8, 0.52, 0.26, 0.12];
const LN_PATH: readonly Point[] = [
  { x: 357, y: 460 },
  { x: 1000, y: 460 },
  { x: 1260, y: 460 },
  { x: 1487, y: 460 },
];

function drawLayerNormDist(ctx: CanvasRenderingContext2D, t: number, reduced: boolean): void {
  // 归一化前向量条 x。
  vectorBar(ctx, {
    x: 130,
    y: 434,
    values: LN_RAW,
    cellW: 20,
    cellH: 52,
    gap: 3,
    tone: 'attention',
    reveal: progress01(t, 0.1, 0.8),
  });
  drawLabel(ctx, 'x', 130, 402, { align: 'left', size: 20, weight: 700, tone: 'text' });

  flowArrow(ctx, {
    points: [{ x: 357, y: 460 }, { x: 436, y: 460 }],
    tone: 'text',
    width: 2.5,
    progress: progress01(t, 0.7, 0.6),
    alpha: t >= 0.7 ? 1 : 0,
  });

  // 数值分布：偏斜 → 居中；μ/σ 指针随之移动，标准范围色带出现。
  const morph = easeInOutCubic(progress01(t, 2.6, 4.0));
  const bars: number[] = [];
  for (let i = 0; i < LN_SKEW.length; i += 1) {
    bars.push(lerp(LN_SKEW[i] ?? 0, LN_CENTERED[i] ?? 0, morph));
  }
  const mu = lerp(0.74, 0.5, morph);
  const sigma = lerp(0.9, 0.63, morph);
  histogram(ctx, {
    x: 440,
    y: 320,
    w: 560,
    h: 240,
    bars,
    tone: morph < 0.5 ? 'attention' : 'output',
    reveal: progress01(t, 0.8, 1.4),
    markers: [
      { value: mu, label: 'μ', tone: 'attention' },
      { value: sigma, label: 'σ', tone: 'text' },
    ],
    highlightRange: t >= 4.6 ? { from: 0.34, to: 0.66 } : null,
  });

  // 分布 → LayerNorm 块。
  flowArrow(ctx, {
    points: [{ x: 1000, y: 460 }, { x: 1036, y: 460 }],
    tone: 'text',
    width: 2.5,
    progress: progress01(t, 2.2, 0.6),
    alpha: t >= 2.2 ? 1 : 0,
  });
  block(ctx, {
    x: 1040,
    y: 425,
    w: 180,
    h: 70,
    label: 'LayerNorm',
    tone: 'attention',
    active: windowEnvelope(t, 2.2, 6.4, 0.3) * 0.9,
    alpha: fadeIn(t, 2.0, 0.5),
    labelSize: 22,
  });

  // LayerNorm 输出 → 重新着色的归一化向量条 LN(x)。
  flowArrow(ctx, {
    points: [{ x: 1220, y: 460 }, { x: 1256, y: 460 }],
    tone: 'value',
    width: 2.5,
    progress: progress01(t, 5.2, 0.6),
    alpha: t >= 5.2 ? 1 : 0,
  });
  vectorBar(ctx, {
    x: 1260,
    y: 434,
    values: LN_NORM,
    cellW: 20,
    cellH: 52,
    gap: 3,
    tone: 'value',
    reveal: progress01(t, 5.4, 1.4),
  });
  drawLabel(ctx, 'LN(x)', 1260, 402, { align: 'left', size: 20, weight: 700, tone: 'value', alpha: fadeIn(t, 5.4, 0.4) });

  const flowP = reduced ? 1 : progress01(t, 1.6, 5.0);
  if (flowP > 0) {
    pulse(ctx, { path: LN_PATH, p: flowP, tone: 'attention', radius: 6, trail: 0.06 });
  }
}

// ---------------------------------------------------------------------------
// 03 FFN 展宽收缩：向量 → 20 根隐藏维度柱（激活压低/点亮）→ 收缩回原宽度
// ---------------------------------------------------------------------------

const EXP_IN = [0.4, 0.7, 0.5, 0.85, 0.35, 0.65, 0.45, 0.9, 0.55, 0.3];
const EXP_OUT = [0.3, 0.62, 0.42, 0.8, 0.28, 0.7, 0.48, 0.85, 0.52, 0.36];
const EXP_HIDDEN = [
  0.3, 0.62, 0.48, 0.82, 0.25, 0.7, 0.4, 0.9, 0.55, 0.34, 0.76, 0.45, 0.88, 0.28, 0.6, 0.38, 0.72,
  0.5, 0.85, 0.33,
];
const EXP_COUNT = 20;
const EXP_X0 = 470;
const EXP_BAR_W = 26;
const EXP_STEP = 34;
const EXP_BASE = 600;
const EXP_MAX_H = 250;

function drawFfnExpand(ctx: CanvasRenderingContext2D, t: number): void {
  const targets: Point[] = [];
  const fanOut: number[] = [];
  const fanIn: number[] = [];
  for (let j = 0; j < EXP_COUNT; j += 1) {
    targets.push({ x: EXP_X0 + j * EXP_STEP + EXP_BAR_W / 2, y: EXP_BASE });
    fanOut.push(progress01(t, 0.7 + j * 0.04, 0.5));
    fanIn.push(progress01(t, 5.0 + j * 0.04, 0.5));
  }

  // 输入向量条 x。
  vectorBar(ctx, {
    x: 130,
    y: 560,
    values: EXP_IN,
    cellW: 20,
    cellH: 48,
    gap: 3,
    tone: 'text',
    reveal: progress01(t, 0.1, 0.8),
  });
  drawLabel(ctx, 'x', 130, 530, { align: 'left', size: 20, weight: 700, tone: 'text' });
  drawLabel(ctx, 'FFN', 806, 318, { align: 'center', size: 32, weight: 700, tone: 'attention', alpha: fadeIn(t, 0.5, 0.4) });
  drawLabel(ctx, '展宽', 400, 545, { align: 'left', size: 18, weight: 700, tone: 'neutral', alpha: fadeIn(t, 0.7, 0.4) });
  drawLabel(ctx, '收缩', 1248, 545, { align: 'right', size: 18, weight: 700, tone: 'neutral', alpha: fadeIn(t, 5.0, 0.4) });

  // 扇出线：向量 → 各隐藏维度柱。
  drawFanLines(ctx, { x: 380, y: 584 }, targets, fanOut, withAlpha(COLORS.textDim, 0.5), 1.2, 1);

  // 隐藏维度柱：先长大，再经激活压低/点亮。
  for (let j = 0; j < EXP_COUNT; j += 1) {
    const raw = EXP_HIDDEN[j] ?? 0;
    const activated = raw >= 0.6;
    const target = activated ? Math.min(1, raw + 0.08) : raw * 0.35;
    const act = easeInOutCubic(clamp01((t - 2.6 - j * 0.04) / 0.8));
    const grow = easeOutCubic(clamp01((t - 0.6 - j * 0.05) / 0.7));
    const height = clamp01(lerp(raw, target, act) * grow);
    if (height <= 0.001) continue;
    const barH = height * EXP_MAX_H;
    const bx = EXP_X0 + j * EXP_STEP;
    const by = EXP_BASE - barH;
    ctx.save();
    if (activated && act > 0.3) {
      ctx.shadowColor = withAlpha(COLORS.attention, 0.5);
      ctx.shadowBlur = 12 * act;
    }
    ctx.fillStyle = activated
      ? mixHex(COLORS.panel, COLORS.attention, 0.25 + 0.65 * height)
      : mixHex(COLORS.panel, COLORS.textDim, 0.2 + 0.4 * height);
    ctx.fillRect(bx, by, EXP_BAR_W, barH);
    ctx.restore();
  }

  // 基线。
  ctx.save();
  ctx.strokeStyle = withAlpha(COLORS.line, 0.9);
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(EXP_X0 - 6, EXP_BASE);
  ctx.lineTo(EXP_X0 + (EXP_COUNT - 1) * EXP_STEP + EXP_BAR_W + 6, EXP_BASE);
  ctx.stroke();
  ctx.restore();

  // 扇入线：隐藏维度柱 → 收缩后的输出向量条。
  drawFanLines(ctx, { x: 1250, y: 584 }, targets, fanIn, withAlpha(COLORS.output, 0.4), 1.2, 1);

  // 输出向量条 y。
  vectorBar(ctx, {
    x: 1260,
    y: 560,
    values: EXP_OUT,
    cellW: 20,
    cellH: 48,
    gap: 3,
    tone: 'output',
    reveal: progress01(t, 5.4, 1.4),
  });
  drawLabel(ctx, 'y', 1260, 530, { align: 'left', size: 20, weight: 700, tone: 'output', alpha: fadeIn(t, 5.4, 0.4) });
}

// ---------------------------------------------------------------------------
// 04 残差汇合：旁路弧线绕过 FFN → ⊕ 相加 → LayerNorm → 输出向上流出
// ---------------------------------------------------------------------------

const MERGE_IN = [0.45, 0.7, 0.5, 0.8, 0.35, 0.65, 0.45, 0.85, 0.55, 0.4];
const MERGE_OUT = [0.4, 0.65, 0.5, 0.78, 0.35, 0.6, 0.45, 0.82, 0.5, 0.45];

function drawResidualMerge(ctx: CanvasRenderingContext2D, t: number, reduced: boolean): void {
  // 输入向量 x。
  vectorBar(ctx, {
    x: 120,
    y: 406,
    values: MERGE_IN,
    cellW: 18,
    cellH: 48,
    gap: 3,
    tone: 'text',
    reveal: progress01(t, 0.1, 0.8),
  });
  drawLabel(ctx, 'x', 120, 376, { align: 'left', size: 20, weight: 700, tone: 'text' });

  // 主路箭头 x → FFN。
  flowArrow(ctx, {
    points: [{ x: 327, y: 430 }, { x: 556, y: 430 }],
    tone: 'text',
    width: 3,
    progress: progress01(t, 0.5, 0.8),
    alpha: t >= 0.5 ? 1 : 0,
  });

  // FFN 图形块。
  block(ctx, {
    x: 560,
    y: 370,
    w: 280,
    h: 120,
    label: 'FFN',
    sublabel: 'MLP',
    tone: 'output',
    active: windowEnvelope(t, 1.8, 3.4, 0.3),
    alpha: fadeIn(t, 0.9, 0.5),
    labelSize: 30,
  });

  // 残差旁路：绕过 FFN，在 ⊕ 节点前结束。
  const laneP = progress01(t, 1.2, 1.5);
  let laneGeom: { start: Point; control: Point; end: Point } | null = null;
  if (laneP > 0) {
    laneGeom = residualLane(ctx, {
      from: { x: 430, y: 430 },
      to: { x: 960, y: 430 },
      bow: -170,
      tone: 'value',
      weight: 3,
      progress: laneP,
      plus: true,
      plusRadius: 26,
      glow: 4,
    });
    ctx.save();
    ctx.globalAlpha = clamp01(ctx.globalAlpha * laneP);
    ctx.beginPath();
    ctx.arc(430, 430, 5, 0, Math.PI * 2);
    ctx.fillStyle = toneColor('value');
    ctx.fill();
    ctx.restore();
  }
  drawLabel(ctx, '旁路', 695, 304, { align: 'center', size: 18, weight: 700, tone: 'value', alpha: laneP });

  // FFN 输出 → ⊕。
  flowArrow(ctx, {
    points: [{ x: 840, y: 430 }, { x: 926, y: 430 }],
    tone: 'output',
    width: 3,
    progress: progress01(t, 2.4, 0.8),
    alpha: t >= 2.4 ? 1 : 0,
  });

  // 两路数据包在 ⊕ 处汇合。
  const mainP = reduced ? 1 : progress01(t, 3.4, 1.6);
  if (mainP > 0) {
    pulse(ctx, {
      path: [{ x: 327, y: 430 }, { x: 840, y: 430 }, { x: 926, y: 430 }],
      p: mainP,
      tone: 'output',
      radius: 6,
      trail: 0.1,
    });
  }
  const resP = reduced ? 1 : progress01(t, 3.6, 1.6);
  if (resP > 0 && laneGeom) {
    pulseOnArc(ctx, laneGeom.start, laneGeom.control, laneGeom.end, resP, 'value', 6, 1 - 0.75 * clamp01((resP - 0.88) / 0.12));
  }
  const ringP = windowEnvelope(t, 4.8, 6.4, 0.25);
  if (ringP > 0) {
    ring(ctx, { cx: 960, cy: 430, radius: 34, tone: 'attention', weight: 0.45, progress: ringP });
  }

  // ⊕ → LayerNorm。
  flowArrow(ctx, {
    points: [{ x: 986, y: 430 }, { x: 1080, y: 430 }],
    tone: 'value',
    width: 2.5,
    progress: progress01(t, 5.0, 0.6),
    alpha: t >= 5.0 ? 1 : 0,
  });
  block(ctx, {
    x: 1084,
    y: 395,
    w: 180,
    h: 70,
    label: 'LN',
    sublabel: 'LayerNorm',
    tone: 'attention',
    active: windowEnvelope(t, 5.8, 7.4, 0.25),
    alpha: fadeIn(t, 5.2, 0.5),
    labelSize: 26,
    sublabelSize: 16,
  });

  // LayerNorm → 输出向量 y，再向上流向下一层。
  flowArrow(ctx, {
    points: [{ x: 1264, y: 430 }, { x: 1312, y: 430 }],
    tone: 'output',
    width: 2.5,
    progress: progress01(t, 6.0, 0.6),
    alpha: t >= 6.0 ? 1 : 0,
  });
  vectorBar(ctx, {
    x: 1316,
    y: 408,
    values: MERGE_OUT,
    cellW: 16,
    cellH: 44,
    gap: 3,
    tone: 'output',
    reveal: progress01(t, 6.2, 1.0),
  });
  drawLabel(ctx, 'y', 1316, 378, { align: 'left', size: 20, weight: 700, tone: 'output', alpha: fadeIn(t, 6.2, 0.4) });
  flowArrow(ctx, {
    points: [{ x: 1409, y: 404 }, { x: 1409, y: 340 }],
    tone: 'output',
    width: 2.5,
    progress: progress01(t, 6.8, 0.8),
    alpha: t >= 6.8 ? 1 : 0,
  });
  drawLabel(ctx, '下一层', 1409, 314, { align: 'center', size: 18, weight: 700, tone: 'output', alpha: fadeIn(t, 6.8, 0.4) });
  const outP = reduced ? 1 : progress01(t, 7.2, 1.0);
  if (outP > 0) {
    pulse(ctx, { path: [{ x: 1409, y: 430 }, { x: 1409, y: 340 }], p: outP, tone: 'output', radius: 6, trail: 0.14 });
  }
}

// ---------------------------------------------------------------------------
// 05 有无稳定器：三面板对比（无残差衰减 / 无 LayerNorm 漂出 / 有残差+LN 稳定）
// ---------------------------------------------------------------------------

const STAB_A_YS = [330, 408, 486, 564, 642];
const STAB_A_ALPHAS = [1, 0.85, 0.7, 0.55, 0.4];
const STAB_A_WIDTHS = [7, 5, 3.2, 1.8];
const STAB_A_SEG_ALPHAS = [1, 0.78, 0.55, 0.32];
const STAB_B_BASE = [0.15, 0.22, 0.32, 0.45, 0.55, 0.6, 0.52, 0.38, 0.26, 0.18];
const STAB_C_YS = [300, 348, 396, 444];
const STAB_C_BARS = [0.1, 0.2, 0.42, 0.74, 0.92, 0.88, 0.66, 0.4, 0.2, 0.1];

function drawStabilityCompare(ctx: CanvasRenderingContext2D, t: number, reduced: boolean): void {
  const panelA = fadeIn(t, 0.1, 0.5);
  const panelB = fadeIn(t, 0.3, 0.5);
  const panelC = fadeIn(t, 0.5, 0.5);
  panel(ctx, { x: 110, y: 210, w: 450, h: 500, tone: 'risk', radius: 18, alpha: panelA, lineWidth: 1.5 });
  panel(ctx, { x: 575, y: 210, w: 450, h: 500, tone: 'risk', radius: 18, alpha: panelB, lineWidth: 1.5 });
  panel(ctx, { x: 1040, y: 210, w: 450, h: 500, tone: 'value', radius: 18, alpha: panelC, lineWidth: 1.5 });
  drawLabel(ctx, '无残差', 335, 250, { align: 'center', size: 26, weight: 700, tone: 'risk', alpha: panelA });
  drawLabel(ctx, '无 LayerNorm', 800, 250, { align: 'center', size: 24, weight: 700, tone: 'risk', alpha: panelB });
  drawLabel(ctx, '有残差+LN', 1265, 250, { align: 'center', size: 24, weight: 700, tone: 'value', alpha: panelC });

  // 面板 A：无残差 → 信号沿层变暗、变细。
  nodeGraph(ctx, {
    nodes: STAB_A_YS.map((y, i) => ({
      id: `a-${i}`,
      label: `L${i + 1}`,
      x: 335,
      y,
      r: 22,
      tone: 'text' as Tone,
      alpha: panelA * (STAB_A_ALPHAS[i] ?? 1),
    })),
    labelSize: 16,
  });
  for (let i = 0; i < STAB_A_YS.length - 1; i += 1) {
    const y0 = (STAB_A_YS[i] ?? 330) + 22;
    const y1 = (STAB_A_YS[i + 1] ?? 408) - 22;
    const p = progress01(t, 0.8 + i * 0.35, 0.5);
    flowArrow(ctx, {
      points: [{ x: 335, y: y0 }, { x: 335, y: y1 }],
      tone: 'text',
      width: STAB_A_WIDTHS[i] ?? 2,
      progress: p,
      alpha: panelA * (STAB_A_SEG_ALPHAS[i] ?? 0.5),
    });
  }
  drawLabel(ctx, '衰减', 335, 688, { align: 'center', size: 18, weight: 700, tone: 'risk', alpha: panelA });
  const aPulseP = reduced ? 1 : progress01(t, 1.2, 4.6);
  if (aPulseP > 0) {
    pulse(ctx, {
      path: [{ x: 335, y: 330 }, { x: 335, y: 642 }],
      p: aPulseP,
      tone: 'text',
      radius: 5,
      trail: 0.1,
      alpha: 1 - 0.7 * aPulseP,
    });
  }

  // 面板 B：无 LayerNorm → 数值尺度漂出安全范围。
  drawLabel(ctx, '漂出', 800, 304, { align: 'center', size: 20, weight: 700, tone: 'risk', alpha: panelB });
  const drift = easeInOutCubic(progress01(t, 1.8, 4.6));
  const bBars: number[] = [];
  for (let i = 0; i < STAB_B_BASE.length; i += 1) {
    const base = STAB_B_BASE[i] ?? 0;
    bBars.push(clamp01(base * (1 + 2.6 * drift) + 0.25 * drift * (base > 0.3 ? 1 : 0.4)));
  }
  histogram(ctx, {
    x: 630,
    y: 330,
    w: 340,
    h: 270,
    bars: bBars,
    tone: 'risk',
    reveal: progress01(t, 1.0, 1.2),
    alpha: panelB,
  });
  panel(ctx, {
    x: 630,
    y: 420,
    w: 340,
    h: 100,
    fill: withAlpha(COLORS.trust, 0.12),
    stroke: withAlpha(COLORS.trust, 0.6),
    radius: 12,
    dashed: true,
    alpha: panelB,
  });
  drawLabel(ctx, '范围', 982, 470, { align: 'left', size: 18, weight: 700, tone: 'value', alpha: panelB });

  // 面板 C：有残差 + LN → 信号稳定、柱形居中在标准范围。
  nodeGraph(ctx, {
    nodes: STAB_C_YS.map((y, i) => ({
      id: `c-${i}`,
      label: `L${i + 1}`,
      x: 1265,
      y,
      r: 18,
      tone: 'value' as Tone,
      alpha: panelC,
    })),
    labelSize: 16,
  });
  for (let i = 0; i < STAB_C_YS.length - 1; i += 1) {
    const y0 = (STAB_C_YS[i] ?? 300) + 18;
    const y1 = (STAB_C_YS[i + 1] ?? 348) - 18;
    const p = progress01(t, 0.8 + i * 0.25, 0.4);
    flowArrow(ctx, {
      points: [{ x: 1265, y: y0 }, { x: 1265, y: y1 }],
      tone: 'value',
      width: 5,
      progress: p,
      alpha: panelC * 0.95,
    });
  }
  drawLabel(ctx, '稳定', 1265, 688, { align: 'center', size: 18, weight: 700, tone: 'value', alpha: panelC });
  histogram(ctx, {
    x: 1110,
    y: 500,
    w: 310,
    h: 150,
    bars: STAB_C_BARS,
    tone: 'output',
    reveal: progress01(t, 1.2, 1.6),
    alpha: panelC,
    highlightRange: { from: 0.34, to: 0.66 },
    markers: [{ value: 0.5, label: 'μ', tone: 'value' }],
  });
  const cPulseP = reduced ? 1 : progress01(t, 1.0, 4.0);
  if (cPulseP > 0) {
    pulse(ctx, {
      path: [{ x: 1265, y: 300 }, { x: 1265, y: 444 }],
      p: cPulseP,
      tone: 'value',
      radius: 5,
      trail: 0.12,
    });
  }
}

// ---------------------------------------------------------------------------
// 06 收束：x → Attn → ⊕ → LN → FFN → ⊕ → LN 图形链路 + 两条残差弧线
// ---------------------------------------------------------------------------

const STAB_WRAP_IN = [0.5, 0.75, 0.45, 0.8, 0.55, 0.65];
const STAB_WRAP_OUT = [0.4, 0.65, 0.5, 0.75, 0.45, 0.6];

function drawStabilityWrap(ctx: CanvasRenderingContext2D, t: number, reduced: boolean): void {
  // 输入向量 x。
  vectorBar(ctx, {
    x: 110,
    y: 406,
    values: STAB_WRAP_IN,
    cellW: 16,
    cellH: 48,
    gap: 3,
    tone: 'text',
    reveal: progress01(t, 0.1, 0.7),
  });
  drawLabel(ctx, 'x', 110, 376, { align: 'left', size: 20, weight: 700, tone: 'text' });

  // 图形积木：Attn → LN → FFN → LN。
  block(ctx, {
    x: 270,
    y: 396,
    w: 160,
    h: 68,
    label: 'Attn',
    tone: 'attention',
    active: windowEnvelope(t, 0.9, 1.7, 0.2),
    alpha: fadeIn(t, 0.5, 0.4),
    labelSize: 26,
  });
  block(ctx, {
    x: 560,
    y: 396,
    w: 120,
    h: 68,
    label: 'LN',
    tone: 'attention',
    active: windowEnvelope(t, 1.6, 2.4, 0.2),
    alpha: fadeIn(t, 1.2, 0.4),
    labelSize: 26,
  });
  block(ctx, {
    x: 730,
    y: 396,
    w: 160,
    h: 68,
    label: 'FFN',
    tone: 'output',
    active: windowEnvelope(t, 2.2, 3.0, 0.2),
    alpha: fadeIn(t, 1.6, 0.4),
    labelSize: 26,
  });
  block(ctx, {
    x: 1020,
    y: 396,
    w: 140,
    h: 68,
    label: 'LN',
    tone: 'attention',
    active: windowEnvelope(t, 3.0, 3.8, 0.2),
    alpha: fadeIn(t, 2.4, 0.4),
    labelSize: 26,
  });

  // 主路箭头。
  const arrows: Array<{ points: readonly Point[]; tone: Tone; start: number; dur: number }> = [
    { points: [{ x: 221, y: 430 }, { x: 266, y: 430 }], tone: 'text', start: 0.5, dur: 0.5 },
    { points: [{ x: 430, y: 430 }, { x: 474, y: 430 }], tone: 'attention', start: 1.0, dur: 0.5 },
    { points: [{ x: 524, y: 430 }, { x: 556, y: 430 }], tone: 'value', start: 1.4, dur: 0.4 },
    { points: [{ x: 680, y: 430 }, { x: 726, y: 430 }], tone: 'value', start: 1.8, dur: 0.4 },
    { points: [{ x: 890, y: 430 }, { x: 934, y: 430 }], tone: 'output', start: 2.4, dur: 0.4 },
    { points: [{ x: 984, y: 430 }, { x: 1016, y: 430 }], tone: 'value', start: 2.8, dur: 0.4 },
    { points: [{ x: 1160, y: 430 }, { x: 1216, y: 430 }], tone: 'output', start: 3.4, dur: 0.4 },
  ];
  for (const arrow of arrows) {
    const p = progress01(t, arrow.start, arrow.dur);
    flowArrow(ctx, {
      points: arrow.points,
      tone: arrow.tone,
      width: 2.5,
      progress: p,
      alpha: t >= arrow.start ? 1 : 0,
    });
  }

  // 残差旁路 1：绕过 Attn，在 ⊕ 节点汇合。
  const lane1P = progress01(t, 0.8, 1.2);
  let lane1Geom: { start: Point; control: Point; end: Point } | null = null;
  if (lane1P > 0) {
    lane1Geom = residualLane(ctx, {
      from: { x: 245, y: 430 },
      to: { x: 500, y: 430 },
      bow: -250,
      tone: 'value',
      weight: 2.5,
      progress: lane1P,
      plus: true,
      plusRadius: 24,
      glow: 3,
    });
  }
  drawLabel(ctx, '旁路', 372, 272, { align: 'center', size: 18, weight: 700, tone: 'value', alpha: lane1P });

  // 残差旁路 2：绕过 FFN，在 ⊕ 节点汇合。
  const lane2P = progress01(t, 1.9, 1.2);
  let lane2Geom: { start: Point; control: Point; end: Point } | null = null;
  if (lane2P > 0) {
    lane2Geom = residualLane(ctx, {
      from: { x: 695, y: 430 },
      to: { x: 960, y: 430 },
      bow: -200,
      tone: 'value',
      weight: 2.5,
      progress: lane2P,
      plus: true,
      plusRadius: 24,
      glow: 3,
    });
  }
  drawLabel(ctx, '旁路', 827, 300, { align: 'center', size: 18, weight: 700, tone: 'value', alpha: lane2P });

  // 输出向量 y。
  vectorBar(ctx, {
    x: 1220,
    y: 406,
    values: STAB_WRAP_OUT,
    cellW: 16,
    cellH: 48,
    gap: 3,
    tone: 'output',
    reveal: progress01(t, 3.6, 1.0),
  });
  drawLabel(ctx, 'y', 1220, 376, { align: 'left', size: 20, weight: 700, tone: 'output', alpha: fadeIn(t, 3.6, 0.4) });

  // 主路与旁路数据脉冲。
  const mainP = reduced ? 1 : progress01(t, 1.2, 4.0);
  if (mainP > 0) {
    pulse(ctx, {
      path: [{ x: 190, y: 430 }, { x: 560, y: 430 }, { x: 860, y: 430 }, { x: 1110, y: 430 }, { x: 1280, y: 430 }],
      p: mainP,
      tone: 'attention',
      radius: 6,
      trail: 0.08,
    });
  }
  const res1P = reduced ? 1 : progress01(t, 1.4, 2.0);
  if (res1P > 0 && lane1Geom) {
    pulseOnArc(ctx, lane1Geom.start, lane1Geom.control, lane1Geom.end, res1P, 'value', 5, 1 - 0.75 * clamp01((res1P - 0.88) / 0.12));
  }
  const res2P = reduced ? 1 : progress01(t, 2.6, 2.0);
  if (res2P > 0 && lane2Geom) {
    pulseOnArc(ctx, lane2Geom.start, lane2Geom.control, lane2Geom.end, res2P, 'value', 5, 1 - 0.75 * clamp01((res2P - 0.88) / 0.12));
  }
}

const episode: SeriesEpisode = {
  order: 6,
  id: 'ffn-residual-layernorm',
  title: '前馈网络、残差与层归一化：每层的加工与稳定器',
  short: '前馈与残差',
  conceptTag: '前馈网络 · 残差 · LayerNorm',
  tagline: 'FFN 加工每个位置，残差与 LayerNorm 让深层网络稳得住。',
  keywords: ['前馈网络', 'FFN', 'MLP', '残差', 'Residual', '层归一化', 'LayerNorm', '归一化', '稳定训练'],
  duration: 52,
  scenes: [
    {
      id: 'enter-sublayer',
      title: '进入子层',
      short: '进入',
      duration: 8,
      visual: 'enter-sublayer',
      summary:
        '一个 token 向量条进入 Attention 子层，子层输出新向量；原始向量沿旁路保留下来，两者在相加节点前等待相加。',
      captions: [
        { from: 0, to: 2.4, text: '一个词元的向量条进入 Attention 子层，子层读出上下文并输出新向量。', hot: true },
        { from: 2.4, to: 5.0, text: 'Attention 的输出向量走向相加节点，同时原始向量沿旁路绕过子层。' },
        { from: 5.0, to: 8, text: '输出向量与旁路原始向量在相加节点前汇合，等待相加。' },
      ],
    },
    {
      id: 'layernorm-dist',
      title: 'LayerNorm',
      short: '归一化',
      duration: 10,
      visual: 'layernorm-dist',
      summary:
        'LayerNorm 按位置统计向量数值的均值 μ 与标准差 σ，减去均值并除以标准差，让均值归零、方差归一，分布聚拢到标准范围，向量条随后重新着色。',
      captions: [
        { from: 0, to: 2.4, text: 'LayerNorm 先看这个向量的数值分布，算出均值 μ 和标准差 σ。', hot: true },
        { from: 2.4, to: 5.2, text: '减去均值把分布中心拉回零点，再除以标准差把尺度归一。' },
        { from: 5.2, to: 7.4, text: '柱形逐渐聚拢到标准范围内，均值指针归零、方差指针归一。' },
        { from: 7.4, to: 10, text: '向量条按归一化后的数值重新着色，数值回到稳定区间。' },
      ],
    },
    {
      id: 'ffn-expand',
      title: 'FFN 展宽收缩',
      short: 'FFN',
      duration: 9,
      visual: 'ffn-expand',
      summary: 'FFN 把向量展宽到高维隐藏层，经激活函数压低或点亮各隐藏维度柱，再收缩回原宽度输出加工结果。',
      captions: [
        { from: 0, to: 2.8, text: '向量进入 FFN，先横向展宽成多条隐藏维度柱。', hot: true },
        { from: 2.8, to: 5.4, text: '激活函数压低一部分柱子，只点亮被激活的隐藏维度。' },
        { from: 5.4, to: 9, text: '再收缩回原来的宽度，输出加工后的向量。' },
      ],
    },
    {
      id: 'residual-merge',
      title: '残差汇合',
      short: '残差汇合',
      duration: 9,
      visual: 'residual-merge',
      summary:
        '在残差汇合处，原始向量沿弧线绕过 FFN，与 FFN 输出在 ⊕ 节点相加，再经过一次 LayerNorm，最后输出向量向上流出。',
      captions: [
        { from: 0, to: 2.6, text: '原始向量沿残差旁路的弧线绕过 FFN，FFN 只负责加工主路。', hot: true },
        { from: 2.6, to: 5.2, text: 'FFN 的输出与旁路原始向量在 ⊕ 节点相加。' },
        { from: 5.2, to: 7.2, text: '相加结果再送进 LayerNorm 归一化，随后输出向量向上流出。' },
        { from: 7.2, to: 9, text: '残差保住原信息，LayerNorm 稳住数值尺度。' },
      ],
    },
    {
      id: 'stability-compare',
      title: '有无稳定器',
      short: '对比',
      duration: 9,
      visual: 'stability-compare',
      summary:
        '对比三个小面板：无残差时信号沿层衰减变暗，无 LayerNorm 时数值尺度漂出边界，有残差加 LayerNorm 时信号稳定、柱形居中。',
      captions: [
        { from: 0, to: 3.0, text: '左边没有残差：信号沿层越传越细、越传越暗。', hot: true },
        { from: 3.0, to: 6.0, text: '中间没有 LayerNorm：数值尺度越漂越大，冲出安全范围。' },
        { from: 6.0, to: 9, text: '右边同时有残差和 LayerNorm：信号稳定，柱形保持在范围内、居中。' },
      ],
    },
    {
      id: 'wrap-up',
      title: '收束',
      short: '收束',
      duration: 7,
      visual: 'wrap-up',
      summary:
        '收束成一条完整子层路径：x 经过 Attn、残差相加与 LayerNorm，再经过 FFN、残差相加与第二次 LayerNorm 得到输出 y，两条残差弧线持续保留。',
      captions: [
        { from: 0, to: 2.4, text: '整条子层链路收束成一条路径：x 经 Attn、相加和 LN，再进入 FFN。', hot: true },
        { from: 2.4, to: 4.6, text: '两个残差旁路持续保留，分别绕过 Attn 与 FFN，在 ⊕ 节点汇合。' },
        { from: 4.6, to: 7, text: '输出再经一次 LN 归一化得到 y，这条 x → Attn → ⊕ → LN → FFN → ⊕ → LN 的路径记住即可。' },
      ],
    },
  ],
  drawScene(ctx, { scene, t, reduced }) {
    switch (scene.visual) {
      case 'enter-sublayer':
        drawEnterSublayer(ctx, t, reduced);
        break;
      case 'layernorm-dist':
        drawLayerNormDist(ctx, t, reduced);
        break;
      case 'ffn-expand':
        drawFfnExpand(ctx, t);
        break;
      case 'residual-merge':
        drawResidualMerge(ctx, t, reduced);
        break;
      case 'stability-compare':
        drawStabilityCompare(ctx, t, reduced);
        break;
      case 'wrap-up':
        drawStabilityWrap(ctx, t, reduced);
        break;
      default:
        break;
    }
  },
};

export default episode;
