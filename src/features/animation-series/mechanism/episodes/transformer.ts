/**
 * 第 03 集 · Transformer 架构（6 镜 53s）。
 * 机制示意图主体：输入层（词元→嵌入向量 + 位置波纹）、单 Block（Attention→Add & Norm→FFN→Add & Norm，
 * 两条残差旁路与数据包）、6 层堆叠塔（L1..L6 逐层上升）、输出头（Linear→logits→softmax→概率→下一 token）、
 * 全景（词元→位置→N× Block→Linear→概率，脉冲走全链路）、收束（层塔 + 主路径 + 下一个词元）。
 * 画布只留短标签/数字/符号；无随机/墙钟/网络/存储；绘制只依赖 t 与 reduced（reduced 只冻结装饰脉冲）。
 */
import type { SeriesEpisode } from '../../types';
import {
  arcPointAt,
  block,
  clamp01,
  codeLabel,
  drawLabel,
  easeInOutCubic,
  easeOutCubic,
  fadeIn,
  flowArrow,
  histogram,
  layerStack,
  lerp,
  nodeGraph,
  progress01,
  pulse,
  residualLane,
  tokenChip,
  toneColor,
  vectorBar,
  windowEnvelope,
  withAlpha,
  type Point,
  type Tone,
} from '../kit';

const TOKEN_LABELS = ['猫', '追', '狗'] as const;

function pulseOnArc(
  ctx: CanvasRenderingContext2D,
  from: Point,
  control: Point,
  to: Point,
  p: number,
  tone: Tone,
  radius = 5,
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

/** 细波纹（位置编码示意）：progress 控制自左向右绘制长度。 */
function drawWave(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  halfW: number,
  amp: number,
  phase: number,
  cycles: number,
  progress: number,
  color: string,
  alpha = 1,
): void {
  const p = clamp01(progress);
  if (p <= 0) return;
  const steps = 32;
  const startX = cx - halfW;
  ctx.save();
  ctx.globalAlpha = clamp01(ctx.globalAlpha * clamp01(alpha));
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(startX, cy + Math.sin(phase) * amp);
  const last = Math.max(1, Math.round(steps * p));
  for (let i = 1; i <= last; i += 1) {
    const u = i / steps;
    const x = startX + 2 * halfW * u;
    const y = cy + Math.sin(phase + u * Math.PI * 2 * cycles) * amp;
    ctx.lineTo(x, y);
  }
  ctx.stroke();
  ctx.restore();
}

// ---------------------------------------------------------------------------
// 01 输入层：词元自底部进入 → 嵌入向量条 → 位置波纹叠加 → 序列排成一行
// ---------------------------------------------------------------------------

const INPUT_EMBED: readonly (readonly number[])[] = [
  [0.85, 0.6, 0.35, 0.7, 0.45, 0.9, 0.3, 0.55, 0.75, 0.4],
  [0.5, 0.8, 0.6, 0.35, 0.9, 0.45, 0.7, 0.3, 0.85, 0.55],
  [0.65, 0.4, 0.85, 0.55, 0.3, 0.75, 0.9, 0.5, 0.35, 0.7],
];
const INPUT_COLUMNS = [560, 800, 1040] as const;
const WAVE_PHASES = [0.2, 0.9, 1.6] as const;

function drawInputLayer(ctx: CanvasRenderingContext2D, t: number, reduced: boolean): void {
  drawLabel(ctx, '嵌入', 420, 536, { align: 'right', size: 22, weight: 700, tone: 'neutral' });
  drawLabel(ctx, '位置', 420, 432, { align: 'right', size: 22, weight: 700, tone: 'neutral' });
  drawLabel(ctx, 'x', 420, 237, { align: 'right', size: 24, weight: 700, tone: 'output' });

  const plusNodes: Array<{
    id: string;
    label: string;
    x: number;
    y: number;
    r: number;
    tone: Tone;
    alpha: number;
  }> = [];

  for (let j = 0; j < 3; j += 1) {
    const cx = INPUT_COLUMNS[j] ?? 800;
    const embed = INPUT_EMBED[j] ?? [];
    const enter = easeOutCubic(clamp01((t - 0.15 - j * 0.25) / 1.2));
    const tokenAlpha = clamp01((t - 0.15 - j * 0.25) / 0.5);

    // 1) 词元块自底部滑入。
    tokenChip(ctx, {
      x: cx,
      y: lerp(764, 716, enter),
      anchor: 'center',
      label: TOKEN_LABELS[j] ?? '',
      w: 104,
      h: 56,
      tone: 'text',
      alpha: tokenAlpha,
    });

    // 2) 词元 → 嵌入向量条。
    const arrowP = progress01(t, 2.4 + j * 0.2, 0.7);
    flowArrow(ctx, {
      points: [{ x: cx, y: 686 }, { x: cx, y: 564 }],
      tone: 'text',
      width: 2.5,
      progress: arrowP,
      alpha: arrowP > 0 ? 1 : 0,
    });

    vectorBar(ctx, {
      x: cx,
      y: 536,
      anchor: 'center',
      values: embed,
      cellW: 20,
      cellH: 48,
      gap: 3,
      tone: 'text',
      reveal: progress01(t, 2.5 + j * 0.25, 1.2),
    });

    // 3) 位置编码细波纹叠加。
    const waveP = progress01(t, 4.6 + j * 0.25, 1.1);
    if (waveP > 0) {
      drawWave(ctx, cx, 432, 100, 16, WAVE_PHASES[j] ?? 0, 4, waveP, toneColor('attention'), 1);
    }

    plusNodes.push({
      id: `plus-${j}`,
      label: '+',
      x: cx,
      y: 484,
      r: 20,
      tone: 'value',
      alpha: fadeIn(t, 5.8 + j * 0.1, 0.4),
    });

    // 4) 相加后得到带位置的向量，排成一行准备向上。
    const resArrowP = progress01(t, 6.6 + j * 0.2, 0.7);
    flowArrow(ctx, {
      points: [{ x: cx, y: 462 }, { x: cx, y: 264 }],
      tone: 'value',
      width: 2.2,
      progress: resArrowP,
      alpha: resArrowP > 0 ? 1 : 0,
    });

    const wavePhase = WAVE_PHASES[j] ?? 0;
    const resultValues: number[] = [];
    for (let d = 0; d < 10; d += 1) {
      const base = embed[d] ?? 0;
      const wave = clamp01(0.5 + 0.5 * Math.sin(wavePhase + (d / 10) * Math.PI * 2 * 4));
      resultValues.push(clamp01(base * 0.62 + wave * 0.38));
    }
    vectorBar(ctx, {
      x: cx,
      y: 237,
      anchor: 'center',
      values: resultValues,
      cellW: 20,
      cellH: 46,
      gap: 3,
      tone: 'output',
      reveal: progress01(t, 6.7 + j * 0.2, 1.2),
    });
  }

  nodeGraph(ctx, { nodes: plusNodes, labelSize: 24 });

  // 5) 准备向上：顶部上箭头 + 数据脉冲。
  const topP = progress01(t, 7.9, 0.9);
  flowArrow(ctx, {
    points: [{ x: 800, y: 212 }, { x: 800, y: 170 }],
    tone: 'output',
    width: 3,
    progress: topP,
    alpha: topP > 0 ? 1 : 0,
  });
  const upPulse = reduced ? 1 : progress01(t, 7.9, 1.0);
  if (upPulse > 0) {
    pulse(ctx, {
      path: [{ x: 800, y: 262 }, { x: 800, y: 168 }],
      p: upPulse,
      tone: 'output',
      radius: 6,
      trail: 0.16,
    });
  }
}

// ---------------------------------------------------------------------------
// 02 一个 Block：Attention → Add & Norm → FFN → Add & Norm + 两条残差旁路
// ---------------------------------------------------------------------------

const BLOCK_IN = [0.3, 0.55, 0.4, 0.7, 0.25, 0.6, 0.45, 0.8, 0.35, 0.5];
const BLOCK_OUT = [0.45, 0.6, 0.5, 0.75, 0.4, 0.65, 0.55, 0.85, 0.5, 0.6];

function drawTransformerBlock(ctx: CanvasRenderingContext2D, t: number, reduced: boolean): void {
  const cx = 560;

  // 输入 / 输出向量条。
  vectorBar(ctx, {
    x: cx,
    y: 712,
    anchor: 'center',
    values: BLOCK_IN,
    cellW: 20,
    cellH: 44,
    gap: 3,
    tone: 'text',
    reveal: progress01(t, 0.1, 0.7),
  });
  drawLabel(ctx, 'x', 440, 712, { align: 'right', size: 24, weight: 700, tone: 'text' });
  vectorBar(ctx, {
    x: cx,
    y: 198,
    anchor: 'center',
    values: BLOCK_OUT,
    cellW: 20,
    cellH: 44,
    gap: 3,
    tone: 'output',
    reveal: progress01(t, 7.6, 1.0),
  });
  drawLabel(ctx, 'y', 440, 198, { align: 'right', size: 24, weight: 700, tone: 'output' });

  // 四个图形积木（自下而上：Attention → Add & Norm → FFN → Add & Norm）。
  block(ctx, {
    x: 380,
    y: 468,
    w: 360,
    h: 64,
    label: 'Add & Norm',
    tone: 'value',
    active: windowEnvelope(t, 2.4, 4.8, 0.25),
    alpha: fadeIn(t, 1.1, 0.5),
    labelSize: 26,
  });
  block(ctx, {
    x: 380,
    y: 360,
    w: 360,
    h: 64,
    label: 'FFN',
    tone: 'output',
    active: windowEnvelope(t, 5.0, 6.4, 0.25),
    alpha: fadeIn(t, 1.4, 0.5),
    labelSize: 26,
  });
  block(ctx, {
    x: 380,
    y: 252,
    w: 360,
    h: 64,
    label: 'Add & Norm',
    tone: 'value',
    active: windowEnvelope(t, 6.4, 7.5, 0.25),
    alpha: fadeIn(t, 1.7, 0.5),
    labelSize: 26,
  });
  block(ctx, {
    x: 380,
    y: 576,
    w: 360,
    h: 64,
    label: 'Attention',
    tone: 'attention',
    active: windowEnvelope(t, 0.9, 2.3, 0.25),
    alpha: fadeIn(t, 0.8, 0.5),
    labelSize: 26,
  });

  // 主路箭头。
  const a1 = progress01(t, 0.4, 0.6);
  const a2 = progress01(t, 2.0, 0.4);
  const a3 = progress01(t, 4.6, 0.4);
  const a4 = progress01(t, 6.0, 0.4);
  const a5 = progress01(t, 7.2, 0.4);
  flowArrow(ctx, { points: [{ x: cx, y: 688 }, { x: cx, y: 644 }], tone: 'text', width: 3, progress: a1, alpha: a1 > 0 ? 1 : 0 });
  flowArrow(ctx, { points: [{ x: cx, y: 574 }, { x: cx, y: 536 }], tone: 'attention', width: 3, progress: a2, alpha: a2 > 0 ? 1 : 0 });
  flowArrow(ctx, { points: [{ x: cx, y: 466 }, { x: cx, y: 428 }], tone: 'value', width: 3, progress: a3, alpha: a3 > 0 ? 1 : 0 });
  flowArrow(ctx, { points: [{ x: cx, y: 358 }, { x: cx, y: 320 }], tone: 'output', width: 3, progress: a4, alpha: a4 > 0 ? 1 : 0 });
  flowArrow(ctx, { points: [{ x: cx, y: 250 }, { x: cx, y: 224 }], tone: 'value', width: 3, progress: a5, alpha: a5 > 0 ? 1 : 0 });

  // 残差旁路 1：输入 x → Add & Norm #1 右侧 ⊕。
  const lane1P = progress01(t, 2.4, 1.4);
  const lane1Alpha = lane1P > 0 ? 1 : 0;
  const lane1 = residualLane(ctx, {
    from: { x: 680, y: 712 },
    to: { x: 800, y: 500 },
    bow: 90,
    tone: 'value',
    weight: 3,
    progress: lane1P,
    plus: true,
    plusRadius: 22,
    alpha: lane1Alpha,
    glow: 6,
  });
  flowArrow(ctx, {
    points: [{ x: 778, y: 500 }, { x: 744, y: 500 }],
    tone: 'value',
    width: 2.5,
    progress: lane1P,
    alpha: lane1Alpha,
  });
  if (lane1Alpha > 0.01) {
    drawLabel(ctx, '旁路', 884, 590, { align: 'left', size: 18, weight: 700, tone: 'value', alpha: lane1Alpha });
  }

  // 残差旁路 2：Add & Norm #1 输出 → 绕过 FFN → Add & Norm #2 右侧 ⊕。
  const lane2P = progress01(t, 5.0, 1.4);
  const lane2Alpha = lane2P > 0 ? 1 : 0;
  flowArrow(ctx, {
    points: [{ x: cx, y: 448 }, { x: 690, y: 448 }],
    tone: 'value',
    width: 2.2,
    progress: lane2P,
    alpha: lane2Alpha,
    arrow: false,
  });
  const lane2 = residualLane(ctx, {
    from: { x: 690, y: 448 },
    to: { x: 800, y: 284 },
    bow: 90,
    tone: 'value',
    weight: 3,
    progress: lane2P,
    plus: true,
    plusRadius: 22,
    alpha: lane2Alpha,
    glow: 6,
  });
  flowArrow(ctx, {
    points: [{ x: 778, y: 284 }, { x: 744, y: 284 }],
    tone: 'value',
    width: 2.5,
    progress: lane2P,
    alpha: lane2Alpha,
  });
  if (lane2Alpha > 0.01) {
    drawLabel(ctx, '旁路', 884, 360, { align: 'left', size: 18, weight: 700, tone: 'value', alpha: lane2Alpha });
  }

  // 数据包：主路与两条旁路。
  const mainP = reduced ? 1 : progress01(t, 7.8, 1.8);
  if (mainP > 0) {
    pulse(ctx, {
      path: [
        { x: cx, y: 688 },
        { x: cx, y: 500 },
        { x: cx, y: 392 },
        { x: cx, y: 284 },
        { x: cx, y: 224 },
      ],
      p: mainP,
      tone: 'attention',
      radius: 6,
      trail: 0.1,
    });
  }
  const res1P = reduced ? 1 : progress01(t, 7.8, 1.8);
  if (res1P > 0 && lane1Alpha > 0) {
    pulseOnArc(ctx, lane1.start, lane1.control, lane1.end, res1P, 'value', 5, 1 - 0.75 * clamp01((res1P - 0.88) / 0.12));
  }
  const res2P = reduced ? 1 : progress01(t, 7.8, 1.8);
  if (res2P > 0 && lane2Alpha > 0) {
    pulseOnArc(ctx, lane2.start, lane2.control, lane2.end, res2P, 'value', 5, 1 - 0.75 * clamp01((res2P - 0.88) / 0.12));
  }
}

// ---------------------------------------------------------------------------
// 03 层堆叠：6 层示意塔 + 同一组向量逐层上升 + 层间上升箭头
// ---------------------------------------------------------------------------

const STACK_LAYERS = 6;
const LAYER_VALUES: readonly (readonly number[])[] = [
  [0.3, 0.55, 0.4, 0.7, 0.25, 0.6, 0.45, 0.8, 0.35, 0.5],
  [0.35, 0.5, 0.55, 0.65, 0.35, 0.7, 0.4, 0.75, 0.45, 0.55],
  [0.5, 0.6, 0.45, 0.75, 0.4, 0.65, 0.5, 0.85, 0.4, 0.6],
  [0.4, 0.7, 0.55, 0.8, 0.45, 0.6, 0.55, 0.75, 0.5, 0.65],
  [0.55, 0.65, 0.5, 0.85, 0.4, 0.75, 0.6, 0.8, 0.5, 0.7],
  [0.6, 0.75, 0.55, 0.9, 0.45, 0.7, 0.6, 0.85, 0.55, 0.65],
];

function layerValuesAt(progress: number): number[] {
  const scaled = clamp01(progress) * (STACK_LAYERS - 1);
  const lower = Math.min(STACK_LAYERS - 1, Math.floor(scaled));
  const upper = Math.min(STACK_LAYERS - 1, lower + 1);
  const f = scaled - lower;
  const from = LAYER_VALUES[lower] ?? [];
  const to = LAYER_VALUES[upper] ?? [];
  const out: number[] = [];
  for (let j = 0; j < 10; j += 1) out.push(lerp(from[j] ?? 0, to[j] ?? 0, f));
  return out;
}

function drawLayerStack(ctx: CanvasRenderingContext2D, t: number): void {
  const asc = easeInOutCubic(progress01(t, 2.6, 4.6));
  const reveal = progress01(t, 0.4,2.0);
  const activeLayer = Math.min(STACK_LAYERS - 1, Math.floor(asc * (STACK_LAYERS - 1) + 0.0001));
  const activeStrength = 0.25 + 0.55 * fadeIn(t, 0.5, 0.8);

  const stack = layerStack(ctx, {
    x: 640,
    y: 200,
    w: 420,
    h: 520,
    layers: STACK_LAYERS,
    gap: 12,
    labels: ['L1', 'L2', 'L3', 'L4', 'L5', 'L6'],
    sublabel: 'Block',
    tone: 'text',
    activeLayer,
    activeStrength,
    reveal,
    labelSize: 20,
    labelWidth: 70,
    labelSide: 'left',
  });

  const topBlock = stack.blocks[stack.blocks.length - 1];
  const topCenter = topBlock ? topBlock.y + topBlock.h / 2 : 238;
  const barY = lerp(726, topCenter, asc);
  const barReveal = progress01(t, 0.4, 0.8);

  vectorBar(ctx, {
    x: 300,
    y: barY,
    values: layerValuesAt(asc),
    cellW: 18,
    cellH: 36,
    gap: 3,
    tone: 'output',
    reveal: barReveal,
  });
  drawLabel(ctx, 'x', 284, barY, { align: 'right', size: 22, weight: 700, tone: 'text', alpha: barReveal });

  // 当前向量 → 当前层。
  flowArrow(ctx, {
    points: [{ x: 512, y: barY }, { x: 636, y: barY }],
    tone: 'value',
    width: 2.2,
    progress: progress01(t, 1.0, 0.5),
    alpha: barReveal,
  });

  // 层间上升箭头（右侧括号链）。
  for (let i = 0; i < STACK_LAYERS - 1; i += 1) {
    const lower = stack.blocks[i];
    const upper = stack.blocks[i + 1];
    if (!lower || !upper) continue;
    const y0 = lower.y + lower.h / 2;
    const y1 = upper.y + upper.h / 2;
    const p = progress01(t, 1.6 + i * 0.6, 0.8);
    flowArrow(ctx, {
      points: [
        { x: 1076, y: y0 },
        { x: 1112, y: y0 },
        { x: 1112, y: y1 },
        { x: 1076, y: y1 },
      ],
      tone: 'attention',
      width: 2.2,
      progress: p,
      alpha: p > 0 ? 1 : 0,
    });
  }
  drawLabel(ctx, '6 层', 1160, 238, { align: 'left', size: 28, weight: 700, tone: 'attention' });
}

// ---------------------------------------------------------------------------
// 04 输出头：顶层向量 → Linear → logits 柱 → softmax → 概率柱 → 下一 token
// ---------------------------------------------------------------------------

const HEAD_TOP = [0.5, 0.7, 0.45, 0.8, 0.55, 0.65, 0.4, 0.75, 0.6, 0.5];
const LOGITS_BARS = [0.34, 0.58, 0.22, 0.82, 0.5, 0.3, 0.68, 0.42];
const PROBS_BARS = [0.08, 0.16, 0.03, 0.42, 0.12, 0.05, 0.1, 0.04];
const HEAD_PATH: readonly Point[] = [
  { x: 540, y: 450 },
  { x: 870, y: 450 },
  { x: 960, y: 450 },
  { x: 1240, y: 450 },
  { x: 1300, y: 450 },
];

function drawOutputHead(ctx: CanvasRenderingContext2D, t: number, reduced: boolean): void {
  // 顶层向量条。
  vectorBar(ctx, {
    x: 176,
    y: 450,
    anchor: 'center',
    values: HEAD_TOP,
    cellW: 16,
    cellH: 48,
    gap: 3,
    tone: 'text',
    reveal: progress01(t, 0.1, 0.9),
  });
  drawLabel(ctx, 'x', 120, 396, { align: 'left', size: 22, weight: 700, tone: 'text' });

  flowArrow(ctx, {
    points: [{ x: 286, y: 450 }, { x: 356, y: 450 }],
    tone: 'text',
    width: 2.5,
    progress: progress01(t, 1.0, 0.7),
    alpha: t >= 1.0 ? 1 : 0,
  });

  // Linear 投影块。
  block(ctx, {
    x: 360,
    y: 412,
    w: 180,
    h: 76,
    label: 'Linear',
    tone: 'attention',
    active: windowEnvelope(t, 1.4, 2.4, 0.25),
    alpha: fadeIn(t, 0.7, 0.5),
    labelSize: 26,
  });
  flowArrow(ctx, {
    points: [{ x: 540, y: 450 }, { x: 584, y: 450 }],
    tone: 'attention',
    width: 2.5,
    progress: progress01(t, 1.8, 0.6),
    alpha: t >= 1.8 ? 1 : 0,
  });

  // logits 柱。
  drawLabel(ctx, 'logits', 590, 324, { align: 'left', size: 22, weight: 700, tone: 'attention', alpha: fadeIn(t, 1.6, 0.4) });
  histogram(ctx, {
    x: 590,
    y: 350,
    w: 280,
    h: 200,
    bars: LOGITS_BARS,
    tone: 'attention',
    reveal: progress01(t, 1.8, 2.2),
  });

  // softmax 归一化。
  codeLabel(ctx, {
    x: 900,
    y: 324,
    text: 'softmax',
    size: 20,
    tone: 'attention',
    active: 0.85 * fadeIn(t, 4.4, 0.5),
    maxWidth: 120,
  });
  flowArrow(ctx, {
    points: [{ x: 870, y: 450 }, { x: 950, y: 450 }],
    tone: 'attention',
    width: 3,
    progress: progress01(t, 4.4, 0.8),
    alpha: t >= 4.4 ? 1 : 0,
    glow: 6,
  });

  // 概率分布柱：最高的一根被标出。
  drawLabel(ctx, '概率', 960, 324, { align: 'left', size: 22, weight: 700, tone: 'output', alpha: fadeIn(t, 4.6, 0.4) });
  const probReveal = progress01(t, 5.0, 1.6);
  histogram(ctx, {
    x: 960,
    y: 350,
    w: 280,
    h: 200,
    bars: PROBS_BARS,
    tone: 'output',
    reveal: probReveal,
    markers: t >= 6.2 ? [{ value: 0.437, label: '最高', tone: 'attention' }] : [],
  });
  flowArrow(ctx, {
    points: [{ x: 1240, y: 450 }, { x: 1304, y: 450 }],
    tone: 'output',
    width: 2.5,
    progress: progress01(t, 6.6, 0.6),
    alpha: t >= 6.6 ? 1 : 0,
  });

  // 下一 token 点亮。
  const tokenAlpha = fadeIn(t, 6.6, 0.4);
  drawLabel(ctx, '下一 token', 1366, 382, { align: 'center', size: 18, weight: 700, tone: 'output', alpha: tokenAlpha });
  tokenChip(ctx, {
    x: 1366,
    y: 450,
    anchor: 'center',
    label: '猫',
    w: 116,
    h: 64,
    tone: 'output',
    active: 0.25 + 0.75 * fadeIn(t, 6.8, 0.5),
    alpha: tokenAlpha,
    labelSize: 30,
  });

  // 数据脉冲沿投影链路流动。
  const flowP = reduced ? 1 : progress01(t, 3.0, 4.4);
  if (flowP > 0) {
    pulse(ctx, { path: HEAD_PATH, p: flowP, tone: 'attention', radius: 6, trail: 0.08 });
  }
}

// ---------------------------------------------------------------------------
// 05 全景：词元 → 位置叠加 → N× Block → Linear → 概率；脉冲走全链路
// ---------------------------------------------------------------------------

const OVERVIEW_TOKENS = ['猫', '追', '狗'] as const;
const OVERVIEW_PROBS = [0.08, 0.16, 0.03, 0.42, 0.12, 0.05, 0.1, 0.04];
const OVERVIEW_PATH: readonly Point[] = [
  { x: 190, y: 448 },
  { x: 350, y: 448 },
  { x: 450, y: 448 },
  { x: 630, y: 448 },
  { x: 830, y: 448 },
  { x: 1111, y: 448 },
  { x: 1380, y: 448 },
];

function drawOverview(ctx: CanvasRenderingContext2D, t: number, reduced: boolean): void {
  const flowP = reduced ? 1 : progress01(t, 5.0, 3.6);

  // 输入词元列。
  drawLabel(ctx, '词元', 140, 330, { align: 'left', size: 20, weight: 700, tone: 'neutral' });
  OVERVIEW_TOKENS.forEach((label, j) => {
    tokenChip(ctx, {
      x: 140,
      y: 362 + j * 60,
      label,
      w: 100,
      h: 52,
      tone: 'text',
      alpha: fadeIn(t, 0.2 + j * 0.15, 0.5),
    });
  });

  // 位置叠加节点 + 位置波。
  const posAlpha = fadeIn(t, 0.6, 0.5);
  nodeGraph(ctx, {
    nodes: [{ id: 'pos', label: '+', x: 350, y: 448, r: 26, tone: 'value', alpha: posAlpha }],
    labelSize: 28,
  });
  const waveP = progress01(t, 0.8, 0.9);
  drawWave(ctx, 350, 398, 34, 10, 0.6, 2, waveP, toneColor('attention'), posAlpha);
  drawLabel(ctx, '位置', 350, 496, { align: 'center', size: 18, weight: 700, tone: 'neutral', alpha: posAlpha });

  flowArrow(ctx, {
    points: [{ x: 240, y: 448 }, { x: 316, y: 448 }],
    tone: 'text',
    width: 2.5,
    progress: progress01(t, 0.9, 0.6),
    alpha: t >= 0.9 ? 1 : 0,
  });
  flowArrow(ctx, {
    points: [{ x: 376, y: 448 }, { x: 446, y: 448 }],
    tone: 'text',
    width: 2.5,
    progress: progress01(t, 1.3, 0.6),
    alpha: t >= 1.3 ? 1 : 0,
  });

  // N× Block 塔（6 层示意）+ 括号与 N× 标签。
  const activeLayer = Math.min(5, Math.floor(clamp01(flowP) * 5.999));
  layerStack(ctx, {
    x: 450,
    y: 280,
    w: 180,
    h: 340,
    layers: 6,
    gap: 8,
    labels: ['L1', 'L2', 'L3', 'L4', 'L5', 'L6'],
    labelSide: 'inside',
    labelSize: 18,
    tone: 'text',
    activeLayer,
    activeStrength: flowP > 0 ? 0.75 : 0,
    reveal: progress01(t, 1.0, 1.6),
  });
  drawLabel(ctx, 'Block', 540, 250, { align: 'center', size: 22, weight: 700, tone: 'text', alpha: fadeIn(t, 1.0, 0.4) });
  flowArrow(ctx, {
    points: [
      { x: 450, y: 632 },
      { x: 450, y: 640 },
      { x: 630, y: 640 },
      { x: 630, y: 632 },
    ],
    tone: 'attention',
    width: 2,
    progress: progress01(t, 1.6, 0.8),
    alpha: t >= 1.6 ? 1 : 0,
    arrow: false,
  });
  drawLabel(ctx, 'N×', 540, 668, { align: 'center', size: 28, weight: 700, tone: 'attention', alpha: fadeIn(t, 1.8, 0.4) });

  // Linear 投影。
  flowArrow(ctx, {
    points: [{ x: 630, y: 448 }, { x: 756, y: 448 }],
    tone: 'text',
    width: 2.5,
    progress: progress01(t, 2.0, 0.6),
    alpha: t >= 2.0 ? 1 : 0,
  });
  block(ctx, {
    x: 760,
    y: 414,
    w: 140,
    h: 68,
    label: 'Linear',
    tone: 'attention',
    active: windowEnvelope(t, 2.8, 4.6, 0.25),
    alpha: fadeIn(t, 1.8, 0.5),
    labelSize: 24,
  });
  flowArrow(ctx, {
    points: [{ x: 900, y: 448 }, { x: 976, y: 448 }],
    tone: 'attention',
    width: 2.5,
    progress: progress01(t, 2.4, 0.6),
    alpha: t >= 2.4 ? 1 : 0,
  });

  // 概率分布柱。
  drawLabel(ctx, '概率', 980, 314, { align: 'left', size: 22, weight: 700, tone: 'output', alpha: fadeIn(t, 2.8, 0.4) });
  const probReveal = progress01(t, 2.8, 2.2);
  histogram(ctx, {
    x: 980,
    y: 340,
    w: 300,
    h: 220,
    bars: OVERVIEW_PROBS,
    tone: 'output',
    reveal: probReveal,
    markers: probReveal >= 1 ? [{ value: 0.437, label: '最高', tone: 'attention' }] : [],
  });
  flowArrow(ctx, {
    points: [{ x: 1280, y: 448 }, { x: 1326, y: 448 }],
    tone: 'output',
    width: 2.5,
    progress: progress01(t, 5.0, 0.5),
    alpha: t >= 5.0 ? 1 : 0,
  });

  // 选中的下一个词元。
  const chipAlpha = fadeIn(t, 5.0, 0.5);
  tokenChip(ctx, {
    x: 1380,
    y: 448,
    anchor: 'center',
    label: '猫',
    w: 100,
    h: 64,
    tone: 'output',
    active: 0.25 + 0.75 * fadeIn(t, 5.0, 0.6),
    alpha: chipAlpha,
    labelSize: 28,
  });
  drawLabel(ctx, '下一', 1380, 388, { align: 'center', size: 18, weight: 700, tone: 'output', alpha: chipAlpha });

  // 脉冲沿全链路走一遍。
  if (flowP > 0) {
    pulse(ctx, { path: OVERVIEW_PATH, p: flowP, tone: 'attention', radius: 7, trail: 0.08 });
  }
}

// ---------------------------------------------------------------------------
// 06 收束：层塔 + 主路径图标化收束，旁边出现下一个词元
// ---------------------------------------------------------------------------

const WRAP_IN = [0.5, 0.75, 0.45, 0.8, 0.55, 0.65];
const WRAP_IN_PATH: readonly Point[] = [
  { x: 337, y: 710 },
  { x: 500, y: 710 },
  { x: 500, y: 650 },
  { x: 670, y: 650 },
  { x: 670, y: 628 },
];
const WRAP_OUT_PATH: readonly Point[] = [
  { x: 670, y: 220 },
  { x: 670, y: 178 },
  { x: 940, y: 178 },
  { x: 940, y: 334 },
  { x: 976, y: 334 },
];

function drawWrapUp(ctx: CanvasRenderingContext2D, t: number, reduced: boolean): void {
  // 输入向量 x。
  vectorBar(ctx, {
    x: 150,
    y: 710,
    anchor: 'center',
    values: WRAP_IN,
    cellW: 16,
    cellH: 40,
    gap: 3,
    tone: 'text',
    reveal: progress01(t, 0.1, 0.8),
  });
  drawLabel(ctx, 'x', 150, 662, { align: 'left', size: 22, weight: 700, tone: 'text' });

  // 输入路径进入塔底。
  flowArrow(ctx, {
    points: WRAP_IN_PATH,
    tone: 'text',
    width: 2.5,
    progress: progress01(t, 0.8, 0.8),
    alpha: t >= 0.8 ? 1 : 0,
  });

  // 6 层塔。
  const sweep = progress01(t, 2.0, 1.8);
  const activeLayer = Math.min(5, Math.floor(sweep * 5.999));
  layerStack(ctx, {
    x: 520,
    y: 220,
    w: 300,
    h: 400,
    layers: 6,
    gap: 10,
    labels: ['L1', 'L2', 'L3', 'L4', 'L5', 'L6'],
    sublabel: 'Block',
    labelSide: 'left',
    labelWidth: 54,
    labelSize: 18,
    tone: 'text',
    activeLayer: t >= 2.0 ? activeLayer : null,
    activeStrength: 0.8,
    reveal: progress01(t, 0.6, 1.6),
  });
  drawLabel(ctx, '6 层', 508, 196, { align: 'right', size: 24, weight: 700, tone: 'attention', alpha: fadeIn(t, 0.6, 0.4) });

  // 右侧 N× 括号。
  flowArrow(ctx, {
    points: [
      { x: 836, y: 220 },
      { x: 856, y: 220 },
      { x: 856, y: 620 },
      { x: 836, y: 620 },
    ],
    tone: 'attention',
    width: 2,
    progress: progress01(t, 1.4, 0.8),
    alpha: t >= 1.4 ? 1 : 0,
    arrow: false,
  });
  drawLabel(ctx, 'N×', 880, 420, { align: 'left', size: 32, weight: 700, tone: 'attention', alpha: fadeIn(t, 1.6, 0.4) });

  // 塔顶输出 → Linear → 下一个词元。
  flowArrow(ctx, {
    points: WRAP_OUT_PATH,
    tone: 'output',
    width: 2.5,
    progress: progress01(t, 4.0, 1.2),
    alpha: t >= 4.0 ? 1 : 0,
  });
  block(ctx, {
    x: 980,
    y: 300,
    w: 160,
    h: 68,
    label: 'Linear',
    tone: 'attention',
    active: 0.8 * windowEnvelope(t, 5.0, 6.2, 0.2),
    alpha: fadeIn(t, 4.6, 0.5),
    labelSize: 24,
  });
  flowArrow(ctx, {
    points: [{ x: 1140, y: 334 }, { x: 1256, y: 334 }],
    tone: 'output',
    width: 2.5,
    progress: progress01(t, 5.4, 0.6),
    alpha: t >= 5.4 ? 1 : 0,
  });
  const chipAlpha = fadeIn(t, 5.6, 0.4);
  drawLabel(ctx, '下一 token', 1320, 280, { align: 'center', size: 18, weight: 700, tone: 'output', alpha: chipAlpha });
  tokenChip(ctx, {
    x: 1320,
    y: 334,
    anchor: 'center',
    label: '猫',
    w: 128,
    h: 72,
    tone: 'output',
    active: 0.25 + 0.75 * fadeIn(t, 5.8, 0.5),
    alpha: chipAlpha,
    labelSize: 32,
  });

  // 数据脉冲：输入路径与输出路径。
  const inP = reduced ? 1 : progress01(t, 1.2, 1.4);
  if (inP > 0) {
    pulse(ctx, { path: WRAP_IN_PATH, p: inP, tone: 'value', radius: 6, trail: 0.1 });
  }
  const outP = reduced ? 1 : progress01(t, 4.4, 1.0);
  if (outP > 0) {
    pulse(ctx, { path: WRAP_OUT_PATH, p: outP, tone: 'output', radius: 6, trail: 0.1 });
  }
}

const episode: SeriesEpisode = {
  order: 3,
  id: 'transformer',
  title: 'Transformer 架构：一层层堆起来的积木',
  short: 'Transformer',
  conceptTag: 'Transformer 架构 · Architecture',
  tagline: '嵌入、注意力、前馈、残差与归一化如何堆成 N 层。',
  keywords: [
    'Transformer',
    '架构',
    '编码器',
    '解码器',
    '注意力',
    'Attention',
    '前馈网络',
    '残差',
    '层归一化',
    '堆叠',
  ],
  duration: 53,
  scenes: [
    {
      id: 'input-layer',
      title: '输入层',
      short: '输入',
      duration: 9,
      visual: 'input-layer',
      summary:
        '输入层把词元变成嵌入向量，并用位置编码以细波纹叠加位置信息，形成排成一行的输入序列，准备向上进入 Transformer Block。',
      captions: [
        { from: 0, to: 2.4, text: '词元「猫」「追」「狗」从底部依次进入输入层。', hot: true },
        { from: 2.4, to: 4.6, text: '每个词元查表变成一条嵌入向量，同行排好。' },
        { from: 4.6, to: 6.6, text: '位置编码以细波纹叠加到每条嵌入向量上，标注先后顺序。' },
        { from: 6.6, to: 9, text: '带位置的向量排成一行，准备送进第一个 Transformer Block。' },
      ],
    },
    {
      id: 'transformer-block',
      title: '一个 Block',
      short: '块内部',
      duration: 10,
      visual: 'transformer-block',
      summary:
        '一个 Transformer Block 由 Attention、Add & Norm、FFN、Add & Norm 依次组成，两条残差旁路把子层输入直接送到相加节点，数据沿主路和旁路并行流动。',
      captions: [
        { from: 0, to: 2.4, text: '推近一个 Block：输入向量先进入 Attention 子层，混合上下文信息。', hot: true },
        { from: 2.4, to: 5.0, text: 'Attention 的输出和原始输入在 Add & Norm 相加并归一化。' },
        { from: 5.0, to: 7.6, text: '接着进入 FFN 子层做非线性加工，再与它的输入相加并归一化。' },
        { from: 7.6, to: 10, text: '两条残差旁路绕过子层，数据包同时沿主路和旁路流动。' },
      ],
    },
    {
      id: 'layer-stack',
      title: '堆叠',
      short: '堆叠',
      duration: 9,
      visual: 'layer-stack',
      summary:
        '多个相同的 Block 逐层堆叠成 6 层塔，同一组向量沿上升箭头逐层穿过 L1 到 L6，在每一层被重新加工。',
      captions: [
        { from: 0, to: 2.6, text: '同样的 Block 逐层堆叠成 6 层示意塔，层间用上升箭头连接。', hot: true },
        { from: 2.6, to: 5.4, text: '同一组向量从 L1 开始逐层上升。' },
        { from: 5.4, to: 9, text: '每穿过一层 Block 都被重新变换一次，直到顶层 L6。' },
      ],
    },
    {
      id: 'output-head',
      title: '输出头',
      short: '输出头',
      duration: 9,
      visual: 'output-head',
      summary:
        '顶层向量经 Linear 投影成 logits，再经 softmax 变成概率分布，最高概率对应的词元被点亮为下一个 token。',
      captions: [
        { from: 0, to: 2.4, text: '顶层向量进入 Linear 投影块，映射到词表大小的打分。', hot: true },
        { from: 2.4, to: 4.8, text: 'Linear 输出一排 logits，每个分数对应一个候选词元。' },
        { from: 4.8, to: 6.8, text: 'logits 经 softmax 变成概率分布，最高的一根柱子被标出。' },
        { from: 6.8, to: 9, text: '概率最高的词元「猫」被点亮，成为下一个 token。' },
      ],
    },
    {
      id: 'overview',
      title: '全景',
      short: '全景',
      duration: 9,
      visual: 'overview',
      summary:
        '全景把输入词元、位置叠加、N× Block 堆叠、Linear 投影和概率输出连成一条链路，脉冲沿全链路走一遍，括号标出可重复堆叠的 Block。',
      captions: [
        { from: 0, to: 2.4, text: '缩小成完整结构图：词元先叠加位置，再送进重复堆叠的 N× Block。', hot: true },
        { from: 2.4, to: 5.0, text: '经过 N× Block 后，Linear 把向量投影成词表打分。' },
        { from: 5.0, to: 9, text: '脉冲沿全链路走一遍，概率最高的词元「猫」亮起，括号标出重复堆叠。' },
      ],
    },
    {
      id: 'wrap-up',
      title: '收束',
      short: '收束',
      duration: 7,
      visual: 'wrap-up',
      summary:
        '收束回顾：输入向量进入 6 层堆叠的 Block 塔，经 N× Block 加工后流向 Linear，最终选出下一个词元「猫」。',
      captions: [
        { from: 0, to: 2.4, text: '收束成一条主路径：向量从底部进入 6 层堆叠的 Block 塔。', hot: true },
        { from: 2.4, to: 4.4, text: '经过 N× Block 逐层加工后，向量从塔顶流出并向上送。' },
        { from: 4.4, to: 7, text: 'Linear 把它变成概率并选出下一个 token「猫」，整个架构收束。' },
      ],
    },
  ],
  drawScene(ctx, { scene, t, reduced }) {
    switch (scene.visual) {
      case 'input-layer':
        drawInputLayer(ctx, t, reduced);
        break;
      case 'transformer-block':
        drawTransformerBlock(ctx, t, reduced);
        break;
      case 'layer-stack':
        drawLayerStack(ctx, t);
        break;
      case 'output-head':
        drawOutputHead(ctx, t, reduced);
        break;
      case 'overview':
        drawOverview(ctx, t, reduced);
        break;
      case 'wrap-up':
        drawWrapUp(ctx, t, reduced);
        break;
      default:
        break;
    }
  },
};

export default episode;
