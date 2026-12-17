// 第 05 集 · 位置编码（5 镜 / 46s 机制示意图）。
// 只依赖 '../../types' 类型与 '../kit' 原语；不读取随机数、墙钟、网络或存储。
// drawScene 只画舞台内主体机制图（无序词袋、位置波与相位盘、逐格相加、顺序恢复、收束对比）；
// 句级解释全部在字幕（captions）与隐藏摘要（summary）中，画布只留短标签、数字与符号。
import type { SeriesEpisode } from '../../types';
import {
  COLORS,
  arc,
  clamp01,
  codeLabel,
  drawLabel,
  easeInOutCubic,
  fadeIn,
  flowArrow,
  lerp,
  nodeGraph,
  panel,
  progress01,
  pulse01,
  tokenChip,
  toneColor,
  vectorBar,
  windowEnvelope,
  withAlpha,
  type Tone,
} from '../kit';

const TOKENS = ['猫', '追', '狗'] as const;
const OUT_TOKENS = ['狗', '追', '猫'] as const;
const ROW_TONES: readonly Tone[] = ['attention', 'output', 'image', 'value'];
const WAVE_CYCLES = [1, 2, 3, 4] as const;
const PALETTE: readonly Tone[] = ['attention', 'output', 'image', 'value', 'text', 'attention', 'output', 'image'];

function tokenTone(token: string): Tone {
  if (token === '猫') return 'text';
  if (token === '追') return 'attention';
  return 'output';
}

function waveVector(cycles: number, dims: number): number[] {
  const values: number[] = [];
  for (let d = 0; d < dims; d += 1) {
    values.push(clamp01((Math.sin(2 * Math.PI * cycles * ((d + 0.5) / dims)) + 1) / 2));
  }
  return values;
}
const WAVE_VECTORS: readonly (readonly number[])[] = WAVE_CYCLES.map((cycles) => waveVector(cycles, 8));

function positionVector(pos: number, dims: number): number[] {
  const values: number[] = [];
  for (let d = 0; d < dims; d += 1) {
    const freq = 0.75 + d * 0.45;
    values.push(clamp01((Math.sin(pos * freq + d * 0.6) + 1) / 2));
  }
  return values;
}
const EMB_VALUES = [0.74, 0.28, 0.56, 0.22, 0.82, 0.36, 0.62, 0.44] as const;
const POS0 = positionVector(0, 8);
const POS2 = positionVector(2, 8);
const SUM0: readonly number[] = EMB_VALUES.map((value, d) => clamp01((value + (POS0[d] ?? 0)) / 2));
const SUM2: readonly number[] = EMB_VALUES.map((value, d) => clamp01((value + (POS2[d] ?? 0)) / 2));

interface WeightedArc {
  from: number;
  to: number;
  weight: number;
}

const LEFT_ARCS: readonly WeightedArc[] = [
  { from: 0, to: 1, weight: 0.75 },
  { from: 0, to: 2, weight: 0.5 },
  { from: 1, to: 0, weight: 0.3 },
  { from: 1, to: 2, weight: 0.65 },
  { from: 2, to: 0, weight: 0.2 },
  { from: 2, to: 1, weight: 0.45 },
];
const RIGHT_ARCS: readonly WeightedArc[] = [
  { from: 0, to: 1, weight: 0.7 },
  { from: 0, to: 2, weight: 0.55 },
  { from: 1, to: 0, weight: 0.35 },
  { from: 1, to: 2, weight: 0.4 },
  { from: 2, to: 0, weight: 0.18 },
  { from: 2, to: 1, weight: 0.22 },
];
const LEFT_TOKENS = ['猫', '追', '狗'] as const;
const RIGHT_TOKENS = ['狗', '追', '猫'] as const;
const LEFT_OUT = [0.85, 0.25, 0.7, 0.4, 0.9, 0.2, 0.6, 0.75] as const;
const RIGHT_OUT = [0.3, 0.85, 0.2, 0.7, 0.35, 0.9, 0.45, 0.15] as const;
const WRAP_OUT = [0.8, 0.35, 0.7, 0.45, 0.9, 0.3] as const;
const WRAP_POS0 = [0.85, 0.3, 0.7, 0.45, 0.9, 0.25] as const;
const WRAP_POS2 = [0.35, 0.8, 0.25, 0.75, 0.35, 0.9] as const;

// ---------------------------------------------------------------------------
// 1. 顺序丢失：左右两句的注意力弧线与权重完全相同 → 词元飞入同一个无序词袋
// ---------------------------------------------------------------------------
function drawOrderLost(ctx: CanvasRenderingContext2D, t: number): void {
  const leftCenters = [280, 460, 640] as const;
  const rightCenters = [960, 1140, 1320] as const;
  const pairs: readonly (readonly [number, number, number])[] = [
    [0, 1, 0.6],
    [1, 2, 0.35],
    [0, 2, 0.5],
  ];
  const arcAlpha = 1 - progress01(t, 4.2, 0.9);
  const leftFly = easeInOutCubic(progress01(t, 4.2, 1.9));
  const rightFly = easeInOutCubic(progress01(t, 4.9, 1.9));
  const bagAppear = fadeIn(t, 3.8, 0.4);
  const bagLabel = fadeIn(t, 6.5, 0.4);
  const sides = [
    { centers: leftCenters, tokens: TOKENS, slotOffset: 0 },
    { centers: rightCenters, tokens: OUT_TOKENS, slotOffset: 1 },
  ];

  panel(ctx, {
    x: 480,
    y: 548,
    w: 640,
    h: 178,
    radius: 26,
    fill: withAlpha(COLORS.panel, 0.75 * bagAppear),
    stroke: withAlpha(COLORS.attention, 0.55),
    lineWidth: 2,
    dashed: true,
    alpha: bagAppear,
  });
  drawLabel(ctx, '无序词袋', 800, 584, {
    align: 'center',
    size: 26,
    weight: 800,
    tone: 'attention',
    alpha: bagLabel,
  });

  if (arcAlpha > 0) {
    sides.forEach((side, sIdx) => {
      pairs.forEach((pair, pIdx) => {
        const i = pair[0];
        const j = pair[1];
        const weight = pair[2];
        const fromCx = side.centers[i] ?? 0;
        const toCx = side.centers[j] ?? 0;
        arc(ctx, {
          from: { x: fromCx, y: 314 },
          to: { x: toCx, y: 314 },
          bow: 90 + 36 * (j - i),
          tone: 'attention',
          weight,
          progress: progress01(t, 0.8 + (sIdx * 3 + pIdx) * 0.2, 1.0),
          alpha: 0.85 * arcAlpha,
          label: weight.toFixed(2),
          labelTone: 'attention',
          labelSize: 20,
          labelOffset: 14,
        });
      });
    });
  }

  sides.forEach((side, sIdx) => {
    const fly = sIdx === 0 ? leftFly : rightFly;
    side.tokens.forEach((token, i) => {
      const homeCx = side.centers[i] ?? 0;
      const slot = i * 2 + side.slotOffset;
      const slotCx = 560 + slot * 80;
      const x = lerp(homeCx, slotCx, fly);
      const y = lerp(280, 648, fly);
      const w = lerp(110, 68, fly);
      const h = lerp(58, 44, fly);
      tokenChip(ctx, {
        x,
        y,
        anchor: 'center',
        w,
        h,
        label: token,
        tone: tokenTone(token),
        active: fly > 0.5 ? 0.1 : 0.25,
        alpha: fadeIn(t, 0.05 + sIdx * 0.15 + i * 0.1, 0.3),
        labelSize: Math.round(lerp(26, 22, fly)),
      });
    });
  });
}

// ---------------------------------------------------------------------------
// 2. 位置波：位置 0/1/2/3 四条不同频率正弦波 + 相位圆盘旋转 + 沿维度展开成位置向量条
// ---------------------------------------------------------------------------
function drawPositionWaves(ctx: CanvasRenderingContext2D, t: number, reduced: boolean): void {
  const waveX0 = 240;
  const waveX1 = 700;
  const baseYs = [280, 390, 500, 610] as const;
  const amp = 36;
  const cursorU = progress01(t, 2.8, 3.0);
  drawLabel(ctx, 'sin', 240, 200, { align: 'left', size: 24, weight: 800, tone: 'attention' });
  drawLabel(ctx, '位置', 780, 210, { align: 'left', size: 22, weight: 700, tone: 'neutral' });

  for (let p = 0; p < 4; p += 1) {
    const baseY = baseYs[p] ?? 280;
    const tone = ROW_TONES[p] ?? 'attention';
    const cycles = WAVE_CYCLES[p] ?? 1;
    const color = toneColor(tone);
    drawLabel(ctx, String(p), 200, baseY, {
      align: 'right',
      size: 28,
      weight: 800,
      tone,
      alpha: fadeIn(t, 0.1 + p * 0.1, 0.3),
    });
    ctx.save();
    ctx.setLineDash([4, 6]);
    ctx.strokeStyle = withAlpha(COLORS.line, 0.95);
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(waveX0, baseY);
    ctx.lineTo(waveX1, baseY);
    ctx.stroke();
    ctx.setLineDash([]);
    const reveal = progress01(t, 0.4 + p * 0.55, 1.6);
    if (reveal > 0) {
      const total = 64;
      const drawn = Math.max(2, Math.round(total * reveal));
      ctx.beginPath();
      for (let k = 0; k <= drawn; k += 1) {
        const u = k / total;
        const x = waveX0 + (waveX1 - waveX0) * u;
        const y = baseY - Math.sin(2 * Math.PI * cycles * u) * amp;
        if (k === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = color;
      ctx.lineWidth = 3;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.shadowColor = reduced ? 'transparent' : withAlpha(color, 0.6);
      ctx.shadowBlur = reduced ? 0 : 8;
      ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.shadowColor = 'transparent';
    }
    ctx.restore();

    const highlightIndex = !reduced && t >= 6.0 ? Math.floor(((t - 6.0) * 1.6) % 8) : null;
    vectorBar(ctx, {
      x: 780,
      y: baseY - 20,
      values: WAVE_VECTORS[p] ?? [],
      cellW: 22,
      cellH: 40,
      gap: 4,
      tone,
      reveal: cursorU,
      highlightIndex,
    });
  }

  if (cursorU > 0 && cursorU < 1) {
    const cx = waveX0 + (waveX1 - waveX0) * cursorU;
    ctx.save();
    ctx.strokeStyle = withAlpha(COLORS.attention, 0.85);
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 5]);
    ctx.beginPath();
    ctx.moveTo(cx, 236);
    ctx.lineTo(cx, 656);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.arc(cx, 236, 5, 0, Math.PI * 2);
    ctx.fillStyle = COLORS.attention;
    ctx.fill();
    ctx.restore();
  }

  const discCx = 1210;
  const discCy = 360;
  const discR = 84;
  drawLabel(ctx, '相位', discCx, 248, { align: 'center', size: 22, weight: 700, tone: 'neutral' });
  drawLabel(ctx, 'cos', discCx, 470, { align: 'center', size: 22, weight: 700, tone: 'output' });
  ctx.save();
  ctx.beginPath();
  ctx.arc(discCx, discCy, discR, 0, Math.PI * 2);
  ctx.fillStyle = withAlpha(COLORS.panel, 0.85);
  ctx.fill();
  ctx.strokeStyle = withAlpha(COLORS.output, 0.8);
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.setLineDash([4, 5]);
  ctx.strokeStyle = withAlpha(COLORS.line, 0.95);
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(discCx - discR, discCy);
  ctx.lineTo(discCx + discR, discCy);
  ctx.moveTo(discCx, discCy - discR);
  ctx.lineTo(discCx, discCy + discR);
  ctx.stroke();
  ctx.setLineDash([]);
  for (let k = 0; k < 12; k += 1) {
    const a = (k * Math.PI) / 6;
    ctx.beginPath();
    ctx.moveTo(discCx + Math.cos(a) * (discR - 8), discCy + Math.sin(a) * (discR - 8));
    ctx.lineTo(discCx + Math.cos(a) * discR, discCy + Math.sin(a) * discR);
    ctx.strokeStyle = withAlpha(COLORS.output, 0.5);
    ctx.lineWidth = 1.2;
    ctx.stroke();
  }
  const angle = -Math.PI / 2 + t * 0.7;
  const tipX = discCx + Math.cos(angle) * 68;
  const tipY = discCy + Math.sin(angle) * 68;
  ctx.strokeStyle = COLORS.attention;
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(discCx, discCy);
  ctx.lineTo(tipX, tipY);
  ctx.stroke();
  ctx.setLineDash([4, 5]);
  ctx.strokeStyle = withAlpha(COLORS.attention, 0.6);
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(tipX, tipY);
  ctx.lineTo(tipX, discCy);
  ctx.lineTo(discCx, tipY);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.beginPath();
  ctx.arc(tipX, tipY, 7, 0, Math.PI * 2);
  ctx.fillStyle = COLORS.attention;
  ctx.fill();
  ctx.beginPath();
  ctx.arc(discCx, discCy, 4, 0, Math.PI * 2);
  ctx.fillStyle = COLORS.text;
  ctx.fill();
  ctx.restore();
}

// ---------------------------------------------------------------------------
// 3. 加到词元上：位置向量条 + 词元嵌入向量条逐格相加（+ 节点），灰条由灰变彩，
//    同一个「猫」在位置 0 与位置 2 得到不同向量（= / ≠ 对比）
// ---------------------------------------------------------------------------
function drawAddPosition(ctx: CanvasRenderingContext2D, t: number, reduced: boolean): void {
  const rows = [
    { rowY: 310, posLabel: '0', pos: POS0, sum: SUM0, start: 0.2, addStart: 1.2 },
    { rowY: 590, posLabel: '2', pos: POS2, sum: SUM2, start: 2.8, addStart: 3.8 },
  ];
  const scanActive = t >= 6.0 && !reduced;
  const scanIndex = scanActive ? Math.floor(((t - 6.0) * 2.2) % 8) : null;
  rows.forEach((row) => {
    const { rowY, posLabel, pos, sum, start, addStart } = row;
    const inputReveal = progress01(t, start, 0.8);
    const posReveal = progress01(t, start + 0.2, 0.8);
    const addProgress = progress01(t, addStart, 1.8);
    const activeCell = addProgress > 0 && addProgress < 1 ? Math.min(7, Math.floor(addProgress * 8)) : null;
    tokenChip(ctx, {
      x: 130,
      y: rowY - 28,
      w: 96,
      h: 56,
      label: '猫',
      tone: 'text',
      active: 0.2,
      alpha: fadeIn(t, start, 0.3),
      labelSize: 26,
    });
    codeLabel(ctx, {
      x: 178,
      y: rowY + 50,
      text: posLabel,
      size: 22,
      tone: 'attention',
      pill: true,
      active: 0.4,
    });
    drawLabel(ctx, '嵌入', 290, rowY - 60, {
      align: 'left',
      size: 20,
      weight: 700,
      tone: 'neutral',
      baseline: 'bottom',
      alpha: fadeIn(t, start, 0.3),
    });
    vectorBar(ctx, {
      x: 290,
      y: rowY - 52,
      values: EMB_VALUES,
      cellW: 22,
      cellH: 40,
      gap: 4,
      tone: 'text',
      reveal: inputReveal,
      highlightIndex: inputReveal > 0 && inputReveal < 1 ? Math.min(7, Math.floor(inputReveal * 8)) : null,
    });
    drawLabel(ctx, '位置', 290, rowY + 12, {
      align: 'left',
      size: 20,
      weight: 700,
      tone: 'neutral',
      baseline: 'bottom',
      alpha: fadeIn(t, start + 0.2, 0.3),
    });
    vectorBar(ctx, {
      x: 290,
      y: rowY + 22,
      values: pos,
      cellW: 22,
      cellH: 40,
      gap: 4,
      tone: 'value',
      reveal: posReveal,
      highlightIndex: posReveal > 0 && posReveal < 1 ? Math.min(7, Math.floor(posReveal * 8)) : null,
    });
    nodeGraph(ctx, {
      nodes: [
        {
          id: 'plus',
          label: '+',
          x: 580,
          y: rowY + 5,
          r: 28,
          tone: 'attention',
          active: 0.25 + 0.5 * windowEnvelope(t, addStart, addStart + 1.8, 0.25),
          alpha: fadeIn(t, start, 0.3),
        },
      ],
      labelSize: 28,
    });
    flowArrow(ctx, {
      points: [
        { x: 500, y: rowY - 32 },
        { x: 534, y: rowY - 32 },
        { x: 556, y: rowY - 8 },
      ],
      tone: 'text',
      width: 2.2,
      progress: progress01(t, start + 0.3, 0.4),
      arrowSize: 9,
    });
    flowArrow(ctx, {
      points: [
        { x: 500, y: rowY + 42 },
        { x: 534, y: rowY + 42 },
        { x: 556, y: rowY + 18 },
      ],
      tone: 'value',
      width: 2.2,
      progress: progress01(t, start + 0.3, 0.4),
      arrowSize: 9,
    });
    flowArrow(ctx, {
      points: [
        { x: 610, y: rowY + 5 },
        { x: 646, y: rowY + 5 },
      ],
      tone: 'attention',
      width: 2.5,
      progress: progress01(t, addStart, 0.3),
      arrowSize: 10,
    });
    drawLabel(ctx, '相加', 650, rowY - 22, {
      align: 'left',
      size: 20,
      weight: 700,
      tone: 'neutral',
      baseline: 'bottom',
      alpha: fadeIn(t, start, 0.3),
    });
    vectorBar(ctx, {
      x: 650,
      y: rowY - 15,
      values: sum.map((value) => 0.22 + value * 0.26),
      cellW: 22,
      cellH: 40,
      gap: 4,
      tone: 'neutral',
      highlightIndex: activeCell ?? scanIndex,
      highlightAlpha: 0.9,
    });
    for (let d = 0; d < sum.length; d += 1) {
      const added = clamp01(addProgress * 8 - d);
      if (added <= 0) continue;
      vectorBar(ctx, {
        x: 650 + d * 26,
        y: rowY - 15,
        values: [sum[d] ?? 0],
        cellW: 22,
        cellH: 40,
        gap: 0,
        tone: PALETTE[d] ?? 'attention',
        reveal: 1,
        alpha: added,
      });
    }
  });
  if (t >= 6.0) {
    codeLabel(ctx, { x: 392, y: 455, text: '=', size: 40, tone: 'neutral', pill: true, active: 0 });
    codeLabel(ctx, { x: 752, y: 455, text: '≠', size: 40, tone: 'attention', pill: true, active: 0.6 });
  }
}

// ---------------------------------------------------------------------------
// 4. 顺序恢复：回到两个句子，弧线权重因位置叠加出现差异（猫 在前/后粗细不同），
//    两个输出向量分叉（≠）
// ---------------------------------------------------------------------------
function drawOrderRestored(ctx: CanvasRenderingContext2D, t: number, reduced: boolean): void {
  const panels = [
    { x: 100, tokens: LEFT_TOKENS, arcs: LEFT_ARCS, output: LEFT_OUT, tone: 'attention' as Tone },
    { x: 840, tokens: RIGHT_TOKENS, arcs: RIGHT_ARCS, output: RIGHT_OUT, tone: 'output' as Tone },
  ];
  const catEmphasis = windowEnvelope(t, 3.2, 4.6, 0.3);
  panels.forEach((panelSpec, pIdx) => {
    const centerX = panelSpec.x + 330;
    const centers = [centerX - 160, centerX, centerX + 160] as const;
    panel(ctx, {
      x: panelSpec.x,
      y: 190,
      w: 660,
      h: 560,
      radius: 24,
      fill: withAlpha(COLORS.panel, 0.55),
      stroke: withAlpha(COLORS.line, 0.95),
      lineWidth: 1.5,
    });
    panelSpec.arcs.forEach((rel, k) => {
      const fromCx = centers[rel.from] ?? centerX;
      const toCx = centers[rel.to] ?? centerX;
      const dist = Math.abs(rel.to - rel.from);
      const involvesCat = (panelSpec.tokens[rel.from] ?? '') === '猫';
      arc(ctx, {
        from: { x: fromCx, y: 331 },
        to: { x: toCx, y: 331 },
        bow: rel.to > rel.from ? -(58 + 22 * dist) : -(100 + 22 * dist),
        tone: 'attention',
        weight: rel.weight * (1 + 0.15 * (involvesCat ? catEmphasis : 0)),
        progress: progress01(t, 0.6 + (pIdx * 6 + k) * 0.12, 0.8),
        alpha: 0.9,
        label: rel.weight.toFixed(2),
        labelTone: involvesCat ? 'attention' : 'neutral',
        labelSize: 20,
        labelOffset: 14,
        glow: !reduced && involvesCat ? 12 * catEmphasis : 0,
      });
    });
    panelSpec.tokens.forEach((token, i) => {
      const cx = centers[i] ?? centerX;
      const involvesCat = token === '猫';
      const active = involvesCat && catEmphasis > 0 ? 0.35 + 0.5 * catEmphasis : 0.25;
      tokenChip(ctx, {
        x: cx,
        y: 360,
        anchor: 'center',
        w: 96,
        h: 54,
        label: token,
        tone: tokenTone(token),
        active,
        alpha: fadeIn(t, 0.05 + pIdx * 0.1 + i * 0.08, 0.3),
        labelSize: 26,
      });
      drawLabel(ctx, String(i), cx, 412, {
        align: 'center',
        size: 20,
        weight: 700,
        tone: 'neutral',
        alpha: fadeIn(t, 0.6 + i * 0.08, 0.3),
      });
      if (involvesCat && catEmphasis > 0) {
        panel(ctx, {
          x: cx - 58,
          y: 327,
          w: 116,
          h: 66,
          fill: 'none',
          stroke: withAlpha(COLORS.attention, 0.9),
          lineWidth: 2.5,
          radius: 16,
          glow: reduced ? 0 : 14,
          alpha: catEmphasis,
        });
      }
    });
    nodeGraph(ctx, {
      nodes: [
        {
          id: 'mix',
          label: 'Σ',
          x: centerX,
          y: 500,
          r: 28,
          tone: 'attention',
          active: 0.25 + 0.5 * windowEnvelope(t, 4.6, 6.4, 0.3),
          alpha: fadeIn(t, 4.2, 0.4),
        },
      ],
      labelSize: 26,
    });
    for (let i = 0; i < 3; i += 1) {
      const cx = centers[i] ?? centerX;
      flowArrow(ctx, {
        points: [
          { x: cx, y: 391 },
          { x: cx, y: 452 },
          { x: centerX + (i - 1) * 24, y: 470 },
        ],
        tone: tokenTone(panelSpec.tokens[i] ?? ''),
        width: 2.2,
        alpha: 0.8,
        progress: progress01(t, 4.6 + i * 0.08, 0.5),
        arrowSize: 10,
      });
    }
    flowArrow(ctx, {
      points: [
        { x: centerX, y: 530 },
        { x: centerX, y: 596 },
      ],
      tone: 'attention',
      width: 3,
      progress: progress01(t, 5.0, 0.4),
      arrowSize: 11,
    });
    const outLeft = centerX - 98.5;
    drawLabel(ctx, '输出', outLeft, 592, {
      align: 'left',
      size: 20,
      weight: 700,
      tone: 'neutral',
      baseline: 'bottom',
      alpha: fadeIn(t, 5.0, 0.3),
    });
    const outReveal = progress01(t, 5.0, 1.8);
    vectorBar(ctx, {
      x: outLeft,
      y: 600,
      values: panelSpec.output,
      cellW: 22,
      cellH: 46,
      gap: 3,
      tone: panelSpec.tone,
      reveal: outReveal,
      highlightIndex: outReveal > 0 && outReveal < 1 ? Math.min(7, Math.floor(outReveal * 8)) : null,
    });
  });
  if (t >= 7.0) {
    codeLabel(ctx, { x: 800, y: 640, text: '≠', size: 42, tone: 'risk', pill: true, active: 0.6 });
  }
}

// ---------------------------------------------------------------------------
// 5. 收束：单词元 + 位置波 → 有序向量；位置 0 与位置 2 的位置块前后对比
// ---------------------------------------------------------------------------
function drawWrapUp(ctx: CanvasRenderingContext2D, t: number, reduced: boolean): void {
  // Section A：猫 + 位置波 → +
  panel(ctx, {
    x: 100,
    y: 240,
    w: 560,
    h: 450,
    radius: 24,
    fill: withAlpha(COLORS.panel, 0.6),
    stroke: withAlpha(COLORS.line, 0.95),
  });
  tokenChip(ctx, {
    x: 150,
    y: 290,
    w: 96,
    h: 52,
    label: '猫',
    tone: 'text',
    active: 0.25,
    alpha: fadeIn(t, 0.1, 0.3),
    labelSize: 26,
  });
  panel(ctx, {
    x: 130,
    y: 370,
    w: 160,
    h: 90,
    radius: 16,
    fill: withAlpha(COLORS.panel2, 0.85),
    stroke: withAlpha(COLORS.attention, 0.55),
  });
  drawLabel(ctx, 'sin', 130, 362, {
    align: 'left',
    size: 20,
    weight: 700,
    tone: 'attention',
    baseline: 'bottom',
    alpha: fadeIn(t, 0.2, 0.3),
  });
  const waveReveal = progress01(t, 0.3, 0.8);
  if (waveReveal > 0) {
    ctx.save();
    ctx.beginPath();
    const total = 32;
    const drawn = Math.max(2, Math.round(total * waveReveal));
    for (let k = 0; k <= drawn; k += 1) {
      const u = k / total;
      const x = 144 + 132 * u;
      const y = 415 - Math.sin(2 * Math.PI * 2 * u + 0.5) * 24;
      if (k === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = COLORS.attention;
    ctx.lineWidth = 3;
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.restore();
  }
  nodeGraph(ctx, {
    nodes: [
      {
        id: 'plus',
        label: '+',
        x: 380,
        y: 370,
        r: 26,
        tone: 'attention',
        active: reduced ? 0.4 : 0.3 + 0.25 * pulse01(t, 1.4),
        alpha: fadeIn(t, 0.5, 0.3),
      },
    ],
    labelSize: 28,
  });
  flowArrow(ctx, {
    points: [
      { x: 246, y: 336 },
      { x: 326, y: 336 },
      { x: 358, y: 356 },
    ],
    tone: 'text',
    width: 2.2,
    progress: progress01(t, 0.6, 0.4),
    arrowSize: 9,
  });
  flowArrow(ctx, {
    points: [
      { x: 292, y: 415 },
      { x: 332, y: 415 },
      { x: 358, y: 386 },
    ],
    tone: 'attention',
    width: 2.2,
    progress: progress01(t, 0.6, 0.4),
    arrowSize: 9,
  });
  flowArrow(ctx, {
    points: [
      { x: 408, y: 370 },
      { x: 426, y: 370 },
    ],
    tone: 'attention',
    width: 2.5,
    progress: progress01(t, 0.9, 0.3),
    arrowSize: 10,
  });
  const outReveal = progress01(t, 1.0, 1.4);
  for (let d = 0; d < WRAP_OUT.length; d += 1) {
    const cellP = clamp01(outReveal * WRAP_OUT.length - d);
    if (cellP <= 0) continue;
    vectorBar(ctx, {
      x: 430 + d * 23,
      y: 349,
      values: [WRAP_OUT[d] ?? 0],
      cellW: 20,
      cellH: 42,
      gap: 0,
      tone: PALETTE[d] ?? 'attention',
      reveal: 1,
      alpha: cellP,
    });
  }
  drawLabel(ctx, '有序', 430, 440, {
    align: 'left',
    size: 22,
    weight: 700,
    tone: 'output',
    alpha: fadeIn(t, 1.0, 0.3),
  });

  // Section B：位置 0 / 位置 2 的位置块前后对比
  const specs = [
    { x: 680, posLabel: '0', start: 0.9, waveStart: 1.4, vecStart: 2.4, values: WRAP_POS0, tone: 'output' as Tone },
    { x: 1110, posLabel: '2', start: 1.1, waveStart: 2.8, vecStart: 3.8, values: WRAP_POS2, tone: 'image' as Tone },
  ];
  specs.forEach((spec, pIdx) => {
    const px = spec.x;
    const center = px + 195;
    panel(ctx, {
      x: px,
      y: 240,
      w: 390,
      h: 450,
      radius: 24,
      fill: withAlpha(COLORS.panel, 0.6),
      stroke: withAlpha(COLORS.line, 0.95),
      alpha: fadeIn(t, 0.8 + pIdx * 0.2, 0.4),
    });
    codeLabel(ctx, {
      x: center,
      y: 292,
      text: spec.posLabel,
      size: 28,
      tone: 'attention',
      pill: true,
      active: 0.4,
    });
    tokenChip(ctx, {
      x: center,
      y: 360,
      anchor: 'center',
      w: 92,
      h: 52,
      label: '猫',
      tone: 'text',
      active: 0.25,
      alpha: fadeIn(t, spec.start, 0.3),
      labelSize: 26,
    });
    const waveRevealB = progress01(t, spec.waveStart, 0.8);
    if (waveRevealB > 0) {
      const cycles = pIdx === 0 ? 1 : 2.5;
      ctx.save();
      ctx.beginPath();
      const total = 40;
      const drawn = Math.max(2, Math.round(total * waveRevealB));
      for (let k = 0; k <= drawn; k += 1) {
        const u = k / total;
        const x = px + 50 + 290 * u;
        const y = 460 - Math.sin(2 * Math.PI * cycles * u) * 26;
        if (k === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = toneColor(spec.tone);
      ctx.lineWidth = 3;
      ctx.lineJoin = 'round';
      ctx.stroke();
      ctx.restore();
    }
    flowArrow(ctx, {
      points: [
        { x: center, y: 494 },
        { x: center, y: 550 },
      ],
      tone: 'attention',
      width: 2.5,
      progress: progress01(t, spec.waveStart + 0.8, 0.4),
      arrowSize: 10,
    });
    const vecReveal = progress01(t, spec.vecStart, 1.4);
    for (let d = 0; d < spec.values.length; d += 1) {
      const cellP = clamp01(vecReveal * spec.values.length - d);
      if (cellP <= 0) continue;
      vectorBar(ctx, {
        x: center - 76 + d * 26,
        y: 560,
        values: [spec.values[d] ?? 0],
        cellW: 22,
        cellH: 44,
        gap: 0,
        tone: PALETTE[d] ?? 'attention',
        reveal: 1,
        alpha: cellP,
      });
    }
  });
  if (t >= 5.0) {
    codeLabel(ctx, { x: 1090, y: 470, text: '≠', size: 36, tone: 'risk', pill: false, active: 0 });
  }
}

const episode: SeriesEpisode = {
  order: 5,
  id: 'positional-encoding',
  title: '位置编码：词序从哪里来',
  short: '位置编码',
  conceptTag: '位置编码 · Positional Encoding',
  tagline: '注意力不分先后，位置编码把“第几个”写进向量。',
  keywords: ['位置编码', 'Positional Encoding', '位置', '顺序', '词序', 'RoPE', '旋转位置编码', '正弦'],
  duration: 46,
  scenes: [
    {
      id: 'order-lost',
      title: '顺序丢失',
      short: '失序',
      duration: 9,
      visual: 'order-lost',
      summary:
        '「猫追狗」和「狗追猫」两侧的注意力弧线与权重完全相同；注意力不区分先后，两个句子等于被装进同一个无序词袋。',
      captions: [
        {
          from: 0,
          to: 2.6,
          text: '左边是「猫追狗」，右边是「狗追猫」；只靠注意力打分，两侧的弧线和权重完全一样。',
          hot: true,
        },
        {
          from: 2.6,
          to: 4.4,
          text: '同一组权重、同样的颜色，交换词序后注意力看到的画面没有变化。',
        },
        {
          from: 4.4,
          to: 9,
          text: '因为注意力本身不分先后，两个句子被装进同一个无序词袋，顺序信息丢失了。',
        },
      ],
    },
    {
      id: 'position-waves',
      title: '位置波',
      short: '位置波',
      duration: 10,
      visual: 'position-waves',
      summary:
        '位置 0、1、2、3 对应不同频率的正弦波，相位圆盘随动画旋转；沿维度展开后，每条波形变成一条位置向量条。',
      captions: [
        {
          from: 0,
          to: 2.8,
          text: '为了补回顺序，给每个位置准备一条不同频率的正弦波：位置 0、1、2、3 依次登场。',
          hot: true,
        },
        {
          from: 2.8,
          to: 6.0,
          text: '右侧的相位圆盘不断旋转，表示位置不同、相位就不同；sin 与 cos 交替给出坐标。',
        },
        {
          from: 6.0,
          to: 10,
          text: '沿着维度取样，每条波形就展开成一条位置向量条：位置不同，向量也不同。',
        },
      ],
    },
    {
      id: 'add-position',
      title: '加到词元上',
      short: '相加',
      duration: 10,
      visual: 'add-position',
      summary:
        '位置向量与词元嵌入逐格相加，相加后的向量条由灰变彩；同一个「猫」在位置 0 和位置 2 得到不同的位置向量与不同的相加结果。',
      captions: [
        {
          from: 0,
          to: 1.2,
          text: '把位置向量加到词元嵌入上：先看同一个词「猫」在位置 0 的嵌入向量与位置向量。',
          hot: true,
        },
        {
          from: 1.2,
          to: 3.2,
          text: '逐格相加，相加后的向量条由灰变彩，位置信息就写进了词元表示。',
        },
        {
          from: 3.2,
          to: 6.0,
          text: '再看同一个「猫」出现在位置 2：嵌入相同，但位置向量不同，逐格相加后的结果也不同。',
        },
        {
          from: 6.0,
          to: 10,
          text: '左边的嵌入相同，右边的结果不同：相同词在不同位置得到不同向量，顺序因此可被区分。',
        },
      ],
    },
    {
      id: 'order-restored',
      title: '顺序恢复',
      short: '恢复',
      duration: 10,
      visual: 'order-restored',
      summary:
        '叠加位置编码后，两个句子的注意力弧线出现差异，「猫」在前与在后对应不同弧线宽度；两个输出向量分叉，顺序被恢复。',
      captions: [
        {
          from: 0,
          to: 3.2,
          text: '加上位置编码后再算注意力：同样两个句子，弧线的粗细开始因位置而不同。',
          hot: true,
        },
        {
          from: 3.2,
          to: 6.6,
          text: '「猫」在前和在后的弧线权重不一样，位置信息改变了词与词之间的相关度。',
        },
        {
          from: 6.6,
          to: 10,
          text: '两个句子的输出向量随之分叉：现在「猫追狗」和「狗追猫」不再是同一袋词。',
        },
      ],
    },
    {
      id: 'wrap-up',
      title: '收束',
      short: '收束',
      duration: 7,
      visual: 'wrap-up',
      summary:
        '单个词元与位置波相加成为有序向量；同一个词在位置 0 和位置 2 的位置块前后对比不同。除正弦位置编码外，RoPE（旋转位置编码）也是常见做法。',
      captions: [
        {
          from: 0,
          to: 2.4,
          text: '收束一下：一个词元加上它所在位置的位置波，就得到一条带顺序的有序向量。',
          hot: true,
        },
        {
          from: 2.4,
          to: 4.8,
          text: '同一个词放在位置 0 和位置 2，位置波不同，结果向量也不同，前后位置因此可区分。',
        },
        {
          from: 4.8,
          to: 7,
          text: '除了正弦位置编码，RoPE（旋转位置编码）等做法也会把位置写进表示，让注意力重新感知顺序。',
        },
      ],
    },
  ],
  drawScene(ctx, { scene, t, reduced }) {
    switch (scene.visual) {
      case 'order-lost':
        drawOrderLost(ctx, t);
        break;
      case 'position-waves':
        drawPositionWaves(ctx, t, reduced);
        break;
      case 'add-position':
        drawAddPosition(ctx, t, reduced);
        break;
      case 'order-restored':
        drawOrderRestored(ctx, t, reduced);
        break;
      case 'wrap-up':
        drawWrapUp(ctx, t, reduced);
        break;
      default:
        drawLabel(ctx, '—', 800, 468, { align: 'center', size: 32, weight: 700, tone: 'neutral' });
        break;
    }
  },
};

export default episode;
