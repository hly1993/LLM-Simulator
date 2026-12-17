// 第 07 集 · KV Cache 与自回归生成：机制示意图场景与确定性绘制。
// 只依赖共享机制原语；不读取随机数、墙钟、网络或存储。
import type { SeriesEpisode } from '../../types';
import {
  COLORS,
  arc,
  block,
  cacheGrid,
  clamp01,
  drawLabel,
  easeOutCubic,
  fadeIn,
  flowArrow,
  panel,
  progress01,
  pulse,
  tokenChip,
  windowEnvelope,
  withAlpha,
  type Tone,
} from '../kit';

const PROMPT = ['春', '风', '吹', '来'];
const OUTPUTS = ['花', '开', '满', '园'];
const LAYER_LABELS = ['L1', 'L2', 'L3', 'L4', 'L5', 'L6'];
const CACHE_COL_LABELS = ['春', '风', '吹', '来', 'O1', 'O2', 'O3', 'O4'];

// ---------------------------------------------------------------------------
// 1. prefill：提示词并行进入各层 → KV 网格逐列填充
// ---------------------------------------------------------------------------

function drawPrefill(ctx: CanvasRenderingContext2D, t: number): void {
  const gridX = 1080;
  const gridY = 320;
  const cellW = 30;
  const cellH = 32;
  const gapX = 6;
  const gapY = 7;
  const rowCenter = (row: number): number => gridY + row * (cellH + gapY) + cellH / 2;

  for (let i = 0; i < PROMPT.length; i += 1) {
    const alpha = fadeIn(t, 0.1 + i * 0.08, 0.35);
    if (alpha <= 0.01) continue;
    tokenChip(ctx, {
      x: 140 + i * 100,
      y: 196,
      w: 84,
      h: 64,
      label: PROMPT[i]!,
      sub: `P${i + 1}`,
      tone: 'text',
      labelSize: 26,
      subSize: 16,
      alpha,
      active: 0.6 * windowEnvelope(t, 0.6, 2.4, 0.25),
    });
  }

  const blockAlpha = fadeIn(t, 1.0, 0.45);
  if (blockAlpha > 0.01) {
    block(ctx, {
      x: 140,
      y: 344,
      w: 450,
      h: 96,
      label: '并行计算',
      sublabel: '预填充',
      tone: 'attention',
      labelSize: 28,
      sublabelSize: 18,
      alpha: blockAlpha,
      active: 0.35 + 0.25 * windowEnvelope(t, 2.5, 6.1, 0.3),
    });
  }

  // 4 条 token 通道同时下行（并行）
  const down = easeOutCubic(progress01(t, 0.6, 0.7));
  if (down > 0) {
    for (let i = 0; i < PROMPT.length; i += 1) {
      const cx = 140 + i * 100 + 42;
      const path = [{ x: cx, y: 264 }, { x: cx, y: 338 }];
      flowArrow(ctx, { points: path, tone: 'attention', width: 2.4, progress: down });
      if (down > 0.05 && down < 0.95) {
        pulse(ctx, { path, p: down, tone: 'attention', radius: 5, glow: 12 });
      }
    }
  }

  // 计算块 → 总线 → 6 层分支同时写入
  const feed = progress01(t, 1.3, 0.4);
  if (feed > 0) {
    flowArrow(ctx, { points: [{ x: 596, y: 392 }, { x: 680, y: 392 }], tone: 'attention', width: 2.4, progress: feed });
  }
  const bus = progress01(t, 1.5, 0.6);
  if (bus > 0) {
    flowArrow(ctx, {
      points: [{ x: 680, y: rowCenter(0) }, { x: 680, y: rowCenter(5) }],
      tone: 'attention',
      width: 2.2,
      progress: bus,
      arrow: false,
    });
  }
  const branches = easeOutCubic(progress01(t, 1.6, 0.8));
  if (branches > 0) {
    for (let row = 0; row < 6; row += 1) {
      const path = [{ x: 680, y: rowCenter(row) }, { x: 1040, y: rowCenter(row) }];
      flowArrow(ctx, { points: path, tone: 'attention', width: 2.2, progress: branches });
      if (branches > 0.05 && branches < 0.95) {
        pulse(ctx, { path, p: branches, tone: 'attention', radius: 5, glow: 12 });
      }
    }
  }

  // KV 网格：4 个提示词列逐列写入
  const fillProgress = progress01(t, 2.5, 3.6);
  const filledCols = Math.min(4, Math.floor(fillProgress * 4 + 1e-9));
  let newCol: number | null = null;
  let highlightRow: number | null = null;
  if (fillProgress > 0 && fillProgress < 1) {
    newCol = Math.min(3, Math.floor(fillProgress * 4 + 1e-9));
    highlightRow = Math.min(5, Math.floor(fillProgress * 6 + 1e-9));
  }
  const gridAlpha = fadeIn(t, 0.2, 0.45);
  if (gridAlpha > 0.01) {
    cacheGrid(ctx, {
      x: gridX,
      y: gridY,
      rows: 6,
      cols: 8,
      cellW,
      cellH,
      gapX,
      gapY,
      fill: 0.5 * fillProgress,
      fillOrder: 'column',
      defaultTone: 'output',
      newCol,
      newColStrength: 0.9,
      highlightRow,
      rowLabels: LAYER_LABELS,
      colLabels: CACHE_COL_LABELS,
      labelSize: 16,
      alpha: gridAlpha,
    });
    drawLabel(ctx, 'KV', gridX, 232, { size: 28, weight: 700, tone: 'output', alpha: gridAlpha });
    drawLabel(ctx, `列 ${filledCols}`, 1440, 232, {
      size: 24,
      weight: 700,
      tone: 'output',
      align: 'right',
      alpha: gridAlpha,
    });
  }
}

// ---------------------------------------------------------------------------
// 2. first-token：新查询读取已缓存各列 → 输出第一个新词元 → 追加新列
// ---------------------------------------------------------------------------

function drawFirstToken(ctx: CanvasRenderingContext2D, t: number): void {
  const gridX = 1080;
  const gridY = 320;
  const cellW = 30;
  const cellH = 32;
  const gapX = 6;
  const gapY = 7;
  const colCenter = (col: number): number => gridX + col * (cellW + gapX) + cellW / 2;

  for (let i = 0; i < PROMPT.length; i += 1) {
    const alpha = fadeIn(t, 0.1 + i * 0.07, 0.35);
    if (alpha <= 0.01) continue;
    tokenChip(ctx, {
      x: 110 + i * 90,
      y: 196,
      w: 76,
      h: 60,
      label: PROMPT[i]!,
      tone: 'text',
      dim: 0.55,
      labelSize: 24,
      alpha,
    });
  }

  const qAlpha = fadeIn(t, 0.7, 0.4);
  if (qAlpha > 0.01) {
    tokenChip(ctx, {
      x: 478,
      y: 188,
      w: 96,
      h: 76,
      label: 'Q',
      sub: '查询',
      tone: 'attention',
      labelSize: 30,
      subSize: 16,
      alpha: qAlpha,
      active: 0.45 + 0.35 * windowEnvelope(t, 0.9, 3.4, 0.3),
    });
  }

  // 新查询 → 已缓存 4 列的注意力弧线
  const weights = [0.9, 0.6, 0.45, 0.55];
  const bows = [-36, -66, -96, -126];
  for (let col = 0; col < 4; col += 1) {
    const progress = easeOutCubic(progress01(t, 3.4 + col * 0.3, 0.8));
    if (progress <= 0) continue;
    arc(ctx, {
      from: { x: 574, y: 240 },
      to: { x: colCenter(col), y: 318 },
      bow: bows[col]!,
      tone: 'attention',
      weight: weights[col]!,
      progress,
      glow: 6,
    });
  }

  const predict = progress01(t, 6.4, 0.5);
  if (predict > 0) {
    flowArrow(ctx, { points: [{ x: 526, y: 268 }, { x: 526, y: 366 }], tone: 'attention', width: 2.5, progress: predict });
  }
  const predLabel = fadeIn(t, 6.45, 0.3);
  if (predLabel > 0.01) {
    drawLabel(ctx, '预测', 548, 318, { size: 20, weight: 700, tone: 'attention', alpha: predLabel });
  }

  const outP = progress01(t, 6.4, 0.5);
  if (outP > 0) {
    const yOffset = -22 * (1 - easeOutCubic(outP));
    tokenChip(ctx, {
      x: 470,
      y: 372 + yOffset,
      w: 112,
      h: 80,
      label: '花',
      sub: 'O01',
      tone: 'output',
      labelSize: 34,
      subSize: 17,
      alpha: clamp01(outP * 2),
      active: 0.35 + 0.45 * outP,
    });
  }

  // 输出词元写入缓存新列（第 5 列）
  const colFill = progress01(t, 6.6, 2.0);
  const gridAlpha = fadeIn(t, 0.2, 0.4);
  if (gridAlpha > 0.01) {
    cacheGrid(ctx, {
      x: gridX,
      y: gridY,
      rows: 6,
      cols: 8,
      cellW,
      cellH,
      gapX,
      gapY,
      fill: 0.5 + 0.125 * colFill,
      fillOrder: 'column',
      defaultTone: 'output',
      newCol: 4,
      newColStrength: 0.35 + 0.55 * colFill,
      rowLabels: LAYER_LABELS,
      colLabels: CACHE_COL_LABELS,
      labelSize: 16,
      alpha: gridAlpha,
    });
    drawLabel(ctx, 'KV', gridX, 236, { size: 28, weight: 700, tone: 'output', alpha: gridAlpha });
    const oldReadout = 1 - progress01(t, 6.55, 0.3);
    if (oldReadout > 0.02) {
      drawLabel(ctx, '列 4', 1440, 236, {
        size: 24,
        weight: 700,
        tone: 'output',
        align: 'right',
        alpha: gridAlpha * oldReadout,
      });
    }
    const newReadout = fadeIn(t, 6.7, 0.4);
    if (newReadout > 0.01) {
      drawLabel(ctx, '列 5', 1440, 236, {
        size: 24,
        weight: 700,
        tone: 'output',
        align: 'right',
        alpha: gridAlpha * newReadout,
      });
    }
  }

  const link = progress01(t, 6.5, 0.7);
  if (link > 0) {
    flowArrow(ctx, {
      points: [{ x: 526, y: 458 }, { x: 526, y: 590 }, { x: colCenter(4), y: 590 }, { x: colCenter(4), y: 552 }],
      tone: 'attention',
      width: 2.4,
      progress: link,
      dashed: true,
    });
  }
  const newColLabel = fadeIn(t, 6.8, 0.3);
  if (newColLabel > 0.01) {
    drawLabel(ctx, '新列', colCenter(4) + 12, 570, { size: 20, weight: 700, tone: 'attention', alpha: newColLabel });
  }
}

// ---------------------------------------------------------------------------
// 3. cache-reuse：上一步输出回填为输入 → 旧列固定复用 → 只写新列
// ---------------------------------------------------------------------------

function drawCacheReuse(ctx: CanvasRenderingContext2D, t: number): void {
  const gridX = 1080;
  const gridY = 320;
  const cellW = 30;
  const cellH = 32;
  const gapX = 6;
  const gapY = 7;
  const colCenter = (col: number): number => gridX + col * (cellW + gapX) + cellW / 2;

  for (let i = 0; i < PROMPT.length; i += 1) {
    const alpha = fadeIn(t, 0.1 + i * 0.06, 0.32);
    if (alpha <= 0.01) continue;
    tokenChip(ctx, {
      x: 110 + i * 84,
      y: 196,
      w: 70,
      h: 58,
      label: PROMPT[i]!,
      tone: 'text',
      dim: 0.6,
      labelSize: 24,
      alpha,
    });
  }

  const seqFlower = fadeIn(t, 1.0, 0.4);
  if (seqFlower > 0.01) {
    tokenChip(ctx, {
      x: 444,
      y: 192,
      w: 88,
      h: 68,
      label: '花',
      sub: 'O01',
      tone: 'output',
      labelSize: 28,
      subSize: 16,
      alpha: seqFlower,
      active: 0.2 + 0.5 * windowEnvelope(t, 0.9, 2.2, 0.25),
    });
  }

  const qAlpha = fadeIn(t, 3.0, 0.4);
  if (qAlpha > 0.01) {
    tokenChip(ctx, {
      x: 544,
      y: 190,
      w: 90,
      h: 72,
      label: 'Q',
      sub: '复用',
      tone: 'attention',
      labelSize: 30,
      subSize: 16,
      alpha: qAlpha,
      active: 0.45 + 0.3 * windowEnvelope(t, 3.0, 5.8, 0.3),
    });
  }

  const outHead = fadeIn(t, 0.3, 0.35);
  if (outHead > 0.01) {
    drawLabel(ctx, '输出', 130, 486, { size: 20, weight: 600, tone: 'neutral', alpha: outHead });
  }
  const o01 = fadeIn(t, 0.2, 0.4);
  if (o01 > 0.01) {
    tokenChip(ctx, {
      x: 130,
      y: 520,
      w: 104,
      h: 64,
      label: '花',
      sub: 'O01',
      tone: 'output',
      labelSize: 28,
      subSize: 16,
      alpha: o01,
      active: 0.25 + 0.3 * windowEnvelope(t, 0.8, 2.0, 0.25),
    });
  }
  const o02P = progress01(t, 6.4, 0.5);
  if (o02P > 0) {
    const yOffset = -22 * (1 - easeOutCubic(o02P));
    tokenChip(ctx, {
      x: 250,
      y: 520 + yOffset,
      w: 104,
      h: 64,
      label: '开',
      sub: 'O02',
      tone: 'output',
      labelSize: 28,
      subSize: 16,
      alpha: clamp01(o02P * 2),
      active: 0.35 + 0.45 * o02P,
    });
  }

  // 上一步输出「花」回填为当前输入
  const fb = progress01(t, 0.8, 0.7);
  if (fb > 0) {
    flowArrow(ctx, {
      points: [{ x: 182, y: 516 }, { x: 182, y: 340 }, { x: 488, y: 340 }, { x: 488, y: 266 }],
      tone: 'output',
      width: 2.2,
      progress: fb,
      dashed: true,
    });
  }
  const inputLabel = fadeIn(t, 1.1, 0.3);
  if (inputLabel > 0.01) {
    drawLabel(ctx, '输入', 200, 320, { size: 20, weight: 700, tone: 'output', alpha: inputLabel });
  }

  // 新查询读取已缓存的 5 列
  const weights = [0.85, 0.6, 0.45, 0.5, 0.75];
  const bows = [-34, -62, -90, -118, -146];
  for (let col = 0; col < 5; col += 1) {
    const progress = easeOutCubic(progress01(t, 3.0 + col * 0.25, 0.7));
    if (progress <= 0) continue;
    arc(ctx, {
      from: { x: 636, y: 242 },
      to: { x: colCenter(col), y: 318 },
      bow: bows[col]!,
      tone: 'attention',
      weight: weights[col]!,
      progress,
      glow: 6,
    });
  }

  const colFill = progress01(t, 6.4, 2.0);
  const gridAlpha = fadeIn(t, 0.2, 0.4);
  if (gridAlpha > 0.01) {
    cacheGrid(ctx, {
      x: gridX,
      y: gridY,
      rows: 6,
      cols: 8,
      cellW,
      cellH,
      gapX,
      gapY,
      fill: 0.625 + 0.125 * colFill,
      fillOrder: 'column',
      defaultTone: 'output',
      newCol: 5,
      newColStrength: 0.35 + 0.55 * colFill,
      rowLabels: LAYER_LABELS,
      colLabels: CACHE_COL_LABELS,
      labelSize: 16,
      alpha: gridAlpha,
    });
    drawLabel(ctx, 'KV', gridX, 236, { size: 28, weight: 700, tone: 'output', alpha: gridAlpha });
    const reuse = fadeIn(t, 3.1, 0.35);
    if (reuse > 0.01) {
      drawLabel(ctx, '复用', 1132, 236, { size: 20, weight: 700, tone: 'value', alpha: gridAlpha * reuse });
    }
    drawLabel(ctx, '步 2', 1320, 236, { size: 22, weight: 700, tone: 'attention', align: 'right', alpha: gridAlpha });
    const oldReadout = 1 - progress01(t, 6.4, 0.3);
    if (oldReadout > 0.02) {
      drawLabel(ctx, '列 5', 1440, 236, {
        size: 24,
        weight: 700,
        tone: 'output',
        align: 'right',
        alpha: gridAlpha * oldReadout,
      });
    }
    const newReadout = fadeIn(t, 6.5, 0.4);
    if (newReadout > 0.01) {
      drawLabel(ctx, '列 6', 1440, 236, {
        size: 24,
        weight: 700,
        tone: 'output',
        align: 'right',
        alpha: gridAlpha * newReadout,
      });
    }
  }

  const link = progress01(t, 6.4, 0.7);
  if (link > 0) {
    flowArrow(ctx, {
      points: [{ x: 302, y: 588 }, { x: 302, y: 640 }, { x: colCenter(5), y: 640 }, { x: colCenter(5), y: 552 }],
      tone: 'attention',
      width: 2.4,
      progress: link,
      dashed: true,
    });
  }
  const onlyNew = fadeIn(t, 6.4, 0.35);
  if (onlyNew > 0.01) {
    drawLabel(ctx, '只写新列', 720, 618, { size: 22, weight: 700, tone: 'attention', align: 'center', alpha: onlyNew });
  }
}

// ---------------------------------------------------------------------------
// 4. recompute-vs-cache：无缓存每步重算整段历史 vs 缓存只追加 1 块
// ---------------------------------------------------------------------------

function drawRecomputeCompare(ctx: CanvasRenderingContext2D, t: number): void {
  const panelAlpha = fadeIn(t, 0.1, 0.45);
  if (panelAlpha > 0.01) {
    panel(ctx, {
      x: 110,
      y: 180,
      w: 680,
      h: 450,
      radius: 20,
      fill: withAlpha(COLORS.panel, 0.72),
      stroke: COLORS.line,
      alpha: panelAlpha,
    });
    panel(ctx, {
      x: 810,
      y: 180,
      w: 680,
      h: 450,
      radius: 20,
      fill: withAlpha(COLORS.panel, 0.72),
      stroke: COLORS.line,
      alpha: panelAlpha,
    });
    drawLabel(ctx, '无缓存', 150, 222, { size: 26, weight: 700, tone: 'risk', alpha: panelAlpha });
    drawLabel(ctx, '每步重算', 750, 222, { size: 18, weight: 600, tone: 'neutral', align: 'right', alpha: panelAlpha });
    drawLabel(ctx, 'KV 缓存', 850, 222, { size: 26, weight: 700, tone: 'output', alpha: panelAlpha });
    drawLabel(ctx, '只算新的', 1450, 222, { size: 18, weight: 600, tone: 'neutral', align: 'right', alpha: panelAlpha });
  }

  const rowCenters = [307, 387, 467];
  const cellW = 54;
  const cellH = 40;
  const stride = cellW + 8;
  const leftStarts = [0.5, 1.4, 2.3];
  const rightStarts = [3.4, 4.3, 5.2];

  for (let step = 0; step < 3; step += 1) {
    const rowY = rowCenters[step]! - cellH / 2;
    const labelA = fadeIn(t, 0.45 + step * 0.1, 0.3);
    if (labelA > 0.01) {
      drawLabel(ctx, `步 ${step + 1}`, 150, rowCenters[step]!, { size: 20, weight: 600, tone: 'neutral', alpha: labelA });
      drawLabel(ctx, `步 ${step + 1}`, 850, rowCenters[step]!, { size: 20, weight: 600, tone: 'neutral', alpha: labelA });
    }
    const total = 4 + step;
    for (let i = 0; i < total; i += 1) {
      const leftA = fadeIn(t, leftStarts[step]! + i * 0.06, 0.24);
      if (leftA > 0.01) {
        panel(ctx, {
          x: 220 + i * stride,
          y: rowY,
          w: cellW,
          h: cellH,
          radius: 8,
          fill: withAlpha(COLORS.risk, 0.22 + 0.2 * leftA),
          stroke: withAlpha(COLORS.risk, 0.8),
          lineWidth: 1.8,
          glow: 6 * leftA,
          alpha: leftA,
        });
      }
      const isNew = i === total - 1;
      if (isNew) {
        const newA = fadeIn(t, rightStarts[step]!, 0.3);
        if (newA > 0.01) {
          panel(ctx, {
            x: 920 + i * stride,
            y: rowY,
            w: cellW,
            h: cellH,
            radius: 8,
            fill: withAlpha(COLORS.attention, 0.36 + 0.24 * newA),
            stroke: withAlpha(COLORS.attention, 0.95),
            lineWidth: 2,
            glow: 10 * windowEnvelope(t, rightStarts[step]!, rightStarts[step]! + 0.8, 0.15) + 4,
            alpha: newA,
          });
        }
      } else {
        const cachedA = 0.62 * fadeIn(t, 3.2 + step * 0.08, 0.3);
        if (cachedA > 0.01) {
          panel(ctx, {
            x: 920 + i * stride,
            y: rowY,
            w: cellW,
            h: cellH,
            radius: 8,
            fill: withAlpha(COLORS.output, 0.1),
            stroke: withAlpha(COLORS.output, 0.35),
            lineWidth: 1.4,
            alpha: cachedA,
          });
        }
      }
    }
  }

  const totalsA = fadeIn(t, 6.4, 0.4);
  if (totalsA > 0.01) {
    drawLabel(ctx, '合计', 150, 550, { size: 18, weight: 600, tone: 'neutral', alpha: totalsA });
    drawLabel(ctx, '15 块', 230, 550, { size: 28, weight: 700, tone: 'risk', alpha: totalsA });
    drawLabel(ctx, '合计', 850, 550, { size: 18, weight: 600, tone: 'neutral', alpha: totalsA });
    drawLabel(ctx, '3 块', 930, 550, { size: 28, weight: 700, tone: 'output', alpha: totalsA });
  }

  const barsA = fadeIn(t, 6.4, 0.4);
  if (barsA > 0.01) {
    drawLabel(ctx, '计算量', 150, 648, { size: 22, weight: 700, tone: 'neutral', alpha: barsA });
    drawLabel(ctx, '无缓存', 150, 686, { size: 20, weight: 600, tone: 'risk', alpha: barsA });
    drawLabel(ctx, '有缓存', 150, 734, { size: 20, weight: 600, tone: 'output', alpha: barsA });
  }
  const barP = easeOutCubic(progress01(t, 6.4, 2.0));
  if (barP > 0) {
    const leftW = 15 * 46 * barP;
    const rightW = 3 * 46 * barP;
    if (leftW > 0) {
      panel(ctx, {
        x: 270,
        y: 674,
        w: leftW,
        h: 20,
        radius: 6,
        fill: withAlpha(COLORS.risk, 0.72),
        stroke: withAlpha(COLORS.risk, 0.95),
        lineWidth: 1.5,
      });
    }
    if (rightW > 0) {
      panel(ctx, {
        x: 270,
        y: 722,
        w: rightW,
        h: 20,
        radius: 6,
        fill: withAlpha(COLORS.output, 0.72),
        stroke: withAlpha(COLORS.output, 0.95),
        lineWidth: 1.5,
      });
    }
  }
  const x5 = fadeIn(t, 8.2, 0.4);
  if (x5 > 0.01) {
    drawLabel(ctx, '×5', 1010, 686, { size: 40, weight: 700, tone: 'attention', alpha: x5 });
  }
}

// ---------------------------------------------------------------------------
// 5. cache-growth：KV 网格逐列填满、输出串增长、注意力弧线与循环回环
// ---------------------------------------------------------------------------

function drawCacheGrowth(ctx: CanvasRenderingContext2D, t: number): void {
  const gridX = 1020;
  const gridY = 320;
  const cellW = 34;
  const cellH = 36;
  const gapX = 7;
  const gapY = 8;
  const colCenter = (col: number): number => gridX + col * (cellW + gapX) + cellW / 2;
  const stepStarts = [0.6, 2.15, 3.7, 5.25];
  const chipX = (index: number): number => 110 + index * 86;

  for (let i = 0; i < 4; i += 1) {
    const alpha = fadeIn(t, 0.1 + i * 0.06, 0.3);
    if (alpha <= 0.01) continue;
    tokenChip(ctx, {
      x: chipX(i),
      y: 196,
      w: 74,
      h: 58,
      label: PROMPT[i]!,
      tone: 'text',
      dim: 0.55,
      labelSize: 24,
      alpha,
    });
  }

  for (let step = 0; step < 4; step += 1) {
    const start = stepStarts[step]!;
    const outA = fadeIn(t, start + 0.35, 0.35);
    if (outA > 0.01) {
      tokenChip(ctx, {
        x: chipX(4 + step),
        y: 196,
        w: 74,
        h: 58,
        label: OUTPUTS[step]!,
        sub: `O0${step + 1}`,
        tone: 'output',
        labelSize: 24,
        subSize: 16,
        alpha: outA,
        active: 0.2 + 0.4 * windowEnvelope(t, start + 0.3, start + 1.35, 0.18),
      });
    }
    // 每一步的新查询读取当时全部已缓存列
    const env = windowEnvelope(t, start + 0.05, step === 3 ? 99 : start + 1.45, 0.16);
    if (env > 0.02) {
      const from = { x: chipX(4 + step) + 78, y: 225 };
      for (let col = 0; col < 4 + step; col += 1) {
        const progress = progress01(t, start + 0.05 + col * 0.035, 0.42);
        if (progress <= 0) continue;
        const bow = -28 - col * 17;
        const weight = 0.4 + (0.28 * ((col + step) % 3)) / 2;
        arc(ctx, {
          from,
          to: { x: colCenter(col), y: 318 },
          bow,
          tone: 'attention',
          weight,
          progress,
          alpha: env,
          glow: 5,
        });
      }
    }
  }

  const fillCols = 4 + stepStarts.reduce((sum, start) => sum + progress01(t, start + 0.65, 0.7), 0);
  const stepShown = Math.min(4, Math.max(1, Math.floor((t - 0.6) / 1.55) + 1));
  const colShown = Math.min(8, Math.floor(fillCols + 1e-9));
  const readoutA = fadeIn(t, 0.4, 0.35);
  if (readoutA > 0.01) {
    drawLabel(ctx, `步 ${stepShown}`, 150, 370, { size: 44, weight: 700, tone: 'attention', alpha: readoutA });
    drawLabel(ctx, `列 ${colShown}`, 150, 460, { size: 44, weight: 700, tone: 'output', alpha: readoutA });
  }

  let newCol: number | null = null;
  if (fillCols > 4.0001) newCol = Math.min(7, Math.floor(fillCols - 1e-6));
  const gridAlpha = fadeIn(t, 0.2, 0.4);
  if (gridAlpha > 0.01) {
    cacheGrid(ctx, {
      x: gridX,
      y: gridY,
      rows: 6,
      cols: 8,
      cellW,
      cellH,
      gapX,
      gapY,
      fill: fillCols / 8,
      fillOrder: 'column',
      defaultTone: 'output',
      newCol,
      newColStrength: 0.85,
      rowLabels: LAYER_LABELS,
      colLabels: CACHE_COL_LABELS,
      labelSize: 16,
      alpha: gridAlpha,
    });
    drawLabel(ctx, 'KV', gridX + 8 * (cellW + gapX) - gapX, 236, {
      size: 30,
      weight: 700,
      tone: 'output',
      align: 'right',
      alpha: gridAlpha,
    });
  }

  const loopA = progress01(t, 6.0, 0.7);
  if (loopA > 0) {
    arc(ctx, {
      from: { x: 900, y: 396 },
      to: { x: 900, y: 524 },
      control: { x: 984, y: 460 },
      tone: 'attention',
      lineWidth: 5,
      progress: loopA,
      glow: 8,
    });
  }
  const loopB = progress01(t, 6.35, 0.7);
  if (loopB > 0) {
    arc(ctx, {
      from: { x: 900, y: 524 },
      to: { x: 900, y: 396 },
      control: { x: 816, y: 460 },
      tone: 'output',
      lineWidth: 5,
      progress: loopB,
      glow: 8,
    });
  }
  const loopLabel = fadeIn(t, 6.2, 0.4);
  if (loopLabel > 0.01) {
    drawLabel(ctx, '循环', 900, 460, { size: 22, weight: 700, tone: 'attention', align: 'center', alpha: loopLabel });
  }
}

// ---------------------------------------------------------------------------
// 6. wrap-up：生成循环箭头环绕 KV 网格，图形收束
// ---------------------------------------------------------------------------

function drawGrandWrapUp(ctx: CanvasRenderingContext2D, t: number): void {
  const trackA = fadeIn(t, 0.35, 0.55);
  if (trackA > 0.01) {
    panel(ctx, {
      x: 520,
      y: 272,
      w: 560,
      h: 374,
      radius: 44,
      fill: 'none',
      stroke: withAlpha(COLORS.line, 0.95),
      lineWidth: 2,
      dashed: true,
      alpha: trackA,
    });
  }

  const gridAlpha = fadeIn(t, 0.15, 0.45);
  if (gridAlpha > 0.01) {
    cacheGrid(ctx, {
      x: 628,
      y: 320,
      rows: 6,
      cols: 8,
      cellW: 36,
      cellH: 38,
      gapX: 8,
      gapY: 9,
      fill: progress01(t, 0.25, 1.5),
      fillOrder: 'column',
      defaultTone: 'output',
      newCol: 7,
      newColStrength: 0.75,
      rowLabels: LAYER_LABELS,
      colLabels: CACHE_COL_LABELS,
      labelSize: 16,
      alpha: gridAlpha,
    });
    drawLabel(ctx, 'KV', 800, 222, { size: 30, weight: 700, tone: 'output', align: 'center', alpha: gridAlpha });
  }

  const arrows: ReadonlyArray<{
    points: Array<{ x: number; y: number }>;
    start: number;
    dur: number;
    tone: Tone;
  }> = [
    { points: [{ x: 568, y: 272 }, { x: 1032, y: 272 }], start: 1.2, dur: 0.4, tone: 'attention' },
    { points: [{ x: 1080, y: 320 }, { x: 1080, y: 600 }], start: 1.55, dur: 0.4, tone: 'attention' },
    { points: [{ x: 1032, y: 646 }, { x: 568, y: 646 }], start: 1.9, dur: 0.4, tone: 'output' },
    { points: [{ x: 520, y: 600 }, { x: 520, y: 320 }], start: 2.25, dur: 0.4, tone: 'output' },
  ];
  for (const arrow of arrows) {
    const p = progress01(t, arrow.start, arrow.dur);
    if (p > 0) {
      flowArrow(ctx, { points: arrow.points, tone: arrow.tone, width: 4, progress: p, glow: 7, arrowSize: 14 });
    }
  }

  const preA = fadeIn(t, 0.1, 0.45);
  if (preA > 0.01) {
    block(ctx, {
      x: 140,
      y: 328,
      w: 220,
      h: 72,
      label: '预填充',
      sublabel: '并行',
      tone: 'text',
      labelSize: 24,
      sublabelSize: 17,
      alpha: preA,
      active: 0.22 + 0.25 * windowEnvelope(t, 2.4, 4.0, 0.2),
    });
  }
  const decA = fadeIn(t, 0.35, 0.45);
  if (decA > 0.01) {
    block(ctx, {
      x: 140,
      y: 468,
      w: 220,
      h: 72,
      label: '解码',
      sublabel: '逐词',
      tone: 'attention',
      labelSize: 24,
      sublabelSize: 17,
      alpha: decA,
      active: 0.22 + 0.25 * windowEnvelope(t, 2.8, 4.2, 0.2),
    });
  }
  const preLink = progress01(t, 2.2, 0.4);
  if (preLink > 0) {
    flowArrow(ctx, { points: [{ x: 370, y: 364 }, { x: 508, y: 364 }], tone: 'text', width: 2.5, progress: preLink });
  }
  const decLink = progress01(t, 2.45, 0.4);
  if (decLink > 0) {
    flowArrow(ctx, { points: [{ x: 370, y: 504 }, { x: 508, y: 504 }], tone: 'attention', width: 2.5, progress: decLink });
  }

  const outHead = fadeIn(t, 1.4, 0.35);
  if (outHead > 0.01) {
    drawLabel(ctx, '输出', 1140, 302, { size: 20, weight: 600, tone: 'output', alpha: outHead });
  }
  for (let i = 0; i < OUTPUTS.length; i += 1) {
    const alpha = fadeIn(t, 1.4 + i * 0.28, 0.35);
    if (alpha <= 0.01) continue;
    tokenChip(ctx, {
      x: 1140 + i * 84,
      y: 338,
      w: 78,
      h: 56,
      label: OUTPUTS[i]!,
      sub: `O0${i + 1}`,
      tone: 'output',
      labelSize: 26,
      subSize: 16,
      alpha,
      active: 0.2 + 0.3 * windowEnvelope(t, 2.6 + i * 0.2, 3.0 + i * 0.2, 0.15),
    });
  }
  const outLink = progress01(t, 2.7, 0.4);
  if (outLink > 0) {
    flowArrow(ctx, { points: [{ x: 1090, y: 366 }, { x: 1132, y: 366 }], tone: 'output', width: 2.5, progress: outLink });
  }

  const stepA = fadeIn(t, 2.6, 0.4);
  if (stepA > 0.01) {
    drawLabel(ctx, '步 4', 1140, 470, { size: 34, weight: 700, tone: 'attention', alpha: stepA });
  }
  const colA = fadeIn(t, 2.9, 0.4);
  if (colA > 0.01) {
    drawLabel(ctx, '列 8', 1290, 470, { size: 34, weight: 700, tone: 'output', alpha: colA });
  }
}

// ---------------------------------------------------------------------------
// 分镜数据与绘制分派
// ---------------------------------------------------------------------------

const episode: SeriesEpisode = {
  order: 7,
  id: 'kv-cache-generation',
  title: 'KV Cache 与自回归生成：一个词一个词往外蹦',
  short: 'KV Cache',
  conceptTag: 'KV Cache 与自回归生成',
  tagline: '每次只预测下一个词元，缓存历史 Key/Value 避免重算。',
  keywords: ['KV Cache', '缓存', '自回归', 'Autoregressive', '预填充', '解码', '生成', 'Key', 'Value', '逐词'],
  duration: 54,
  scenes: [
    {
      id: 'prefill',
      title: '预填充',
      short: '预填充',
      duration: 9,
      visual: 'prefill',
      summary:
        '预填充阶段把提示词的每个词元并行送入每一层，一次算出各自的 Key/Value，并按列写入 KV 缓存网格，为后续逐词生成做好准备。',
      captions: [
        {
          from: 0,
          to: 2.5,
          text: '用户输入整段提示词，预填充把所有词元同时送入并行通道。',
          hot: true,
        },
        {
          from: 2.5,
          to: 6.1,
          text: '每一层并行算出各自的 Key 和 Value，同时逐列写入右侧的 KV 缓存网格。',
        },
        {
          from: 6.1,
          to: 9,
          text: '预填充结束时，提示词的 4 列已全部缓存好，后面只需逐词生成。',
        },
      ],
    },
    {
      id: 'first-token',
      title: '生成第一个新 token',
      short: '首词元',
      duration: 10,
      visual: 'first-token',
      summary:
        '生成第一个新 token 时，模型在序列末尾产生新查询，通过注意力弧线读取已缓存各列的 Key，预测出新词元「花」，并把它的 Key/Value 追加为缓存的新列。',
      captions: [
        {
          from: 0,
          to: 3.4,
          text: '生成第一个新 token 时，模型只在序列末尾产生一个新查询。',
        },
        {
          from: 3.4,
          to: 6.4,
          text: '注意力弧线从新查询连向已经缓存好的各列 Key，读出需要的信息。',
        },
        {
          from: 6.4,
          to: 10,
          text: '模型预测出第一个新词元「花」，同时把它的 Key/Value 追加成缓存的新列。',
        },
      ],
    },
    {
      id: 'cache-reuse',
      title: '循环与缓存复用',
      short: '复用',
      duration: 10,
      visual: 'cache-reuse',
      summary:
        '上一步输出的「花」被接回序列末尾成为新输入，新查询复用已缓存的历史 Key；缓存只写新列，把新词元「开」的 Key/Value 追加进去，输出行也随之增长。',
      captions: [
        {
          from: 0,
          to: 3.0,
          text: '上一步输出的「花」接回序列末尾，成为这一步的输入。',
        },
        {
          from: 3.0,
          to: 6.4,
          text: '新查询再次读取缓存中的历史 Key，旧列保持固定、不再重算。',
        },
        {
          from: 6.4,
          to: 10,
          text: '这一步只为新词元写一列缓存，同时预测出下一个词元「开」，输出行随之增长。',
        },
      ],
    },
    {
      id: 'recompute-vs-cache',
      title: '重算 vs 缓存',
      short: '对比',
      duration: 10,
      visual: 'recompute-vs-cache',
      summary:
        '对比无缓存与有缓存：无缓存时每步都要重算全部历史、计算量成倍增长；KV 缓存让历史 Key/Value 复用，每步只追加新词元的一小块计算，三步合计从 15 块降到 3 块。',
      captions: [
        {
          from: 0,
          to: 3.2,
          text: '如果没有缓存，每生成一个词元，都要把整段历史重新算一遍。',
        },
        {
          from: 3.2,
          to: 6.4,
          text: '有了 KV 缓存，历史 Key/Value 直接复用，每步只为新词元算一次。',
        },
        {
          from: 6.4,
          to: 10,
          text: '三步下来，无缓存重算要 15 块计算，带缓存只要 3 块，相差 5 倍。',
        },
      ],
    },
    {
      id: 'cache-growth',
      title: '缓存增长',
      short: '增长',
      duration: 9,
      visual: 'cache-growth',
      summary:
        '每生成一个词元，就把它的 Key/Value 追加成缓存网格的新一列，缓存列数与生成步数同步增长；新查询通过注意力弧线读取越来越长的缓存历史，形成自回归的生成循环。',
      captions: [
        {
          from: 0,
          to: 3.0,
          text: '每生成一个词元，模型就把它的 Key/Value 追加进缓存网格，列数随之加一。',
        },
        {
          from: 3.0,
          to: 6.0,
          text: '下一步的查询会读取全部缓存列，注意力弧线连向越来越长的历史。',
        },
        {
          from: 6.0,
          to: 9,
          text: '四步生成之后，缓存从 4 列增长到 8 列，步数与列数同步上升，循环往复。',
        },
      ],
    },
    {
      id: 'wrap-up',
      title: '收束',
      short: '收束',
      duration: 6,
      visual: 'wrap-up',
      summary:
        '收束：预填充并行写入 KV 缓存，解码逐词生成；每生成一个词元追加一列缓存，新查询复用全部历史 Key/Value，形成围绕 KV 缓存的生成循环。',
      captions: [
        {
          from: 0,
          to: 2.0,
          text: '把整个流程收束成一张图：预填充并行写入缓存，解码逐词前进。',
        },
        {
          from: 2.0,
          to: 4.0,
          text: '每生成一个词元，缓存就长一列，新查询继续读取全部历史。',
        },
        {
          from: 4.0,
          to: 6.0,
          text: '生成循环围着 KV 缓存转圈：历史只算一次，之后全程复用。',
        },
      ],
    },
  ],
  drawScene(ctx, { scene, t }) {
    switch (scene.visual) {
      case 'prefill':
        drawPrefill(ctx, t);
        break;
      case 'first-token':
        drawFirstToken(ctx, t);
        break;
      case 'cache-reuse':
        drawCacheReuse(ctx, t);
        break;
      case 'recompute-vs-cache':
        drawRecomputeCompare(ctx, t);
        break;
      case 'cache-growth':
        drawCacheGrowth(ctx, t);
        break;
      case 'wrap-up':
        drawGrandWrapUp(ctx, t);
        break;
      default:
        break;
    }
  },
};

export default episode;
