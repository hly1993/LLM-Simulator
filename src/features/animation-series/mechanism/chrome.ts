/** 机制动画共享 chrome：深空背景/网格/柔光/扫描线、页眉信息、分段进度条、底部声明与暂停提示。 */
import {
  CANVAS_H,
  CANVAS_W,
  COLORS,
  FONT_STACK,
  STAGE,
  clamp,
  fitLabelText,
  labelSafeWidth,
  withAlpha,
} from './theme';
import type { ConceptSceneData, ConceptTimeline } from '../types';

export const CHROME_DISCLAIMER = '教学示意 · 非真实模型参数 · 每个短片只讲一个概念';
export const CHROME_PAUSE_HINT = '已暂停 · 按空格或点播放继续';

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

export function chromeSeriesLabel(order: number): string {
  return `LLM 基础概念 · ${pad2(order)} / 07`;
}

export function chromeSceneLabel(sceneNumber: number, sceneCount: number, short: string): string {
  return `${pad2(sceneNumber)} / ${pad2(sceneCount)} · ${short}`;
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

function fillRoundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number,
  fill: string,
): void {
  roundRectPath(ctx, x, y, w, h, radius);
  ctx.fillStyle = fill;
  ctx.fill();
}

interface ChromeTextOptions {
  size: number;
  weight: number;
  color: string;
  align: 'left' | 'center' | 'right';
  baseline: 'top' | 'middle' | 'alphabetic' | 'bottom';
}

/** chrome 固定文案：在安全区横向宽度内可缩字号（下限 16），固定 7 集不触发截断。 */
function drawChromeText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  options: ChromeTextOptions,
): void {
  const maxWidth = labelSafeWidth(x, options.align);
  const fitted = fitLabelText(ctx, text, maxWidth, options.size, 16, options.weight);
  if (fitted.text.length === 0) return;
  ctx.save();
  ctx.font = `${options.weight} ${fitted.size}px ${FONT_STACK}`;
  ctx.fillStyle = options.color;
  ctx.textAlign = options.align === 'center' ? 'center' : options.align === 'right' ? 'right' : 'left';
  ctx.textBaseline = options.baseline;
  ctx.fillText(fitted.text, x, y);
  ctx.restore();
}

/** 深空底 + 80px 网格 + 径向柔光 +（非 reduced 的）确定性扫描线。 */
export function drawMechanismBackground(
  ctx: CanvasRenderingContext2D,
  t: number,
  reduced: boolean,
): void {
  ctx.fillStyle = COLORS.bg;
  ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

  // 顶部信息带（y 0–126）
  ctx.fillStyle = 'rgba(14, 21, 38, 0.85)';
  ctx.fillRect(0, 0, CANVAS_W, 126);

  // 80px 网格
  ctx.strokeStyle = 'rgba(22, 33, 58, 0.55)';
  ctx.lineWidth = 1;
  for (let x = 0; x <= CANVAS_W; x += 80) {
    ctx.beginPath();
    ctx.moveTo(x + 0.5, 0);
    ctx.lineTo(x + 0.5, CANVAS_H);
    ctx.stroke();
  }
  for (let y = 0; y <= CANVAS_H; y += 80) {
    ctx.beginPath();
    ctx.moveTo(0, y + 0.5);
    ctx.lineTo(CANVAS_W, y + 0.5);
    ctx.stroke();
  }

  // 角落柔光
  const glowA = ctx.createRadialGradient(1380, 110, 0, 1380, 110, 560);
  glowA.addColorStop(0, withAlpha(COLORS.attention, 0.1));
  glowA.addColorStop(1, withAlpha(COLORS.attention, 0));
  ctx.fillStyle = glowA;
  ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
  const glowB = ctx.createRadialGradient(160, 800, 0, 160, 800, 520);
  glowB.addColorStop(0, withAlpha(COLORS.context, 0.08));
  glowB.addColorStop(1, withAlpha(COLORS.context, 0));
  ctx.fillStyle = glowB;
  ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

  // 仅非 reduced 绘制随时间移动的扫描线（t 的确定性函数）。
  if (!reduced) {
    const y = ((t * 90) % (CANVAS_H + 80)) - 40;
    const scan = ctx.createLinearGradient(0, y - 36, 0, y + 36);
    scan.addColorStop(0, withAlpha(COLORS.output, 0));
    scan.addColorStop(0.5, withAlpha(COLORS.output, 0.06));
    scan.addColorStop(1, withAlpha(COLORS.output, 0));
    ctx.fillStyle = scan;
    ctx.fillRect(0, y - 36, CANVAS_W, 72);
  }
}

/** 页眉（集数/概念标签/右上幕指示）、分隔线、分段进度条与底部声明。 */
export function drawMechanismChrome(
  ctx: CanvasRenderingContext2D,
  timeline: ConceptTimeline,
  scene: ConceptSceneData,
  t: number,
): void {
  ctx.fillStyle = COLORS.attention;
  ctx.fillRect(STAGE.x, 46, 6, 26);
  drawChromeText(ctx, chromeSeriesLabel(timeline.order), STAGE.x + 22, 68, {
    size: 24,
    weight: 600,
    color: COLORS.textDim,
    align: 'left',
    baseline: 'alphabetic',
  });
  drawChromeText(ctx, timeline.conceptTag, STAGE.x, 106, {
    size: 22,
    weight: 500,
    color: COLORS.context,
    align: 'left',
    baseline: 'alphabetic',
  });
  drawChromeText(
    ctx,
    chromeSceneLabel(scene.number, timeline.scenes.length, scene.short),
    STAGE.right,
    68,
    {
      size: 24,
      weight: 600,
      color: COLORS.textDim,
      align: 'right',
      baseline: 'alphabetic',
    },
  );

  // 顶部信息带分隔线 y=126
  ctx.strokeStyle = COLORS.lineSoft;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(STAGE.x, 126);
  ctx.lineTo(STAGE.right, 126);
  ctx.stroke();

  // 全局进度条（按 totalDuration，场景交界处画分隔）
  const barY = 812;
  const barH = 8;
  const barW = STAGE.w;
  const total = timeline.totalDuration > 0 ? timeline.totalDuration : 1;
  let before = 0;
  for (const item of timeline.scenes) {
    if (item.number < scene.number) before += item.duration;
  }
  const elapsed = before + clamp(t, 0, scene.duration);
  const ratio = clamp(elapsed / total, 0, 1);
  fillRoundRect(ctx, STAGE.x, barY, barW, barH, 4, 'rgba(30, 44, 74, 0.95)');
  if (ratio > 0) {
    fillRoundRect(ctx, STAGE.x, barY, Math.max(barW * ratio, 8), barH, 4, COLORS.attention);
  }
  let acc = 0;
  for (const item of timeline.scenes.slice(0, -1)) {
    acc += item.duration;
    const x = STAGE.x + barW * (acc / total);
    ctx.fillStyle = COLORS.bg;
    ctx.fillRect(x - 1, barY - 3, 2, barH + 6);
  }

  // 底部教学声明
  drawChromeText(ctx, CHROME_DISCLAIMER, CANVAS_W / 2, 858, {
    size: 20,
    weight: 500,
    color: COLORS.textFaint,
    align: 'center',
    baseline: 'alphabetic',
  });
}

/** 已暂停提示（y≈736 药丸）。 */
export function drawMechanismPauseHint(ctx: CanvasRenderingContext2D): void {
  const size = 24;
  const weight = 600;
  const fitted = fitLabelText(ctx, CHROME_PAUSE_HINT, STAGE.w - 64, size, 16, weight);
  const pillW = fitted.width + 64;
  const pillH = 48;
  const x = (CANVAS_W - pillW) / 2;
  const y = 736;
  ctx.save();
  roundRectPath(ctx, x, y, pillW, pillH, pillH / 2);
  ctx.fillStyle = COLORS.panel2;
  ctx.fill();
  ctx.strokeStyle = withAlpha(COLORS.attention, 0.75);
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.font = `${weight} ${fitted.size}px ${FONT_STACK}`;
  ctx.fillStyle = COLORS.text;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(fitted.text, CANVAS_W / 2, y + pillH / 2);
  ctx.restore();
}
