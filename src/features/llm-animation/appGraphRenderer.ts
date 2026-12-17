/**
 * 应用篇「多模态读图」机制示意图渲染器（严格 TS，复用 animation-series/mechanism/kit 原语）。
 * 7 幕画面以图形为主：双模态输入 / 分词合并 / patch→视觉编码 / 序列合流 / 预填充+KV / 自回归解码 / 输出还原。
 * 说明句由播放器字幕条与隐藏摘要承载，画布只绘制短标签、token/patch 编号、动态数字与符号。
 * 仅依赖入参 data 与帧时间 t；无随机/墙钟/网络/存储/定时器/rAF，同输入输出确定。
 */
import {
  CANVAS_H,
  CANVAS_W,
  COLORS,
  FONT_STACK,
  STAGE,
  arc,
  block,
  cacheGrid,
  clamp,
  clamp01,
  codeLabel,
  drawLabel,
  easeInOutCubic,
  easeOutCubic,
  fadeIn,
  flowArrow,
  lerp,
  mixHex,
  panel,
  progress01,
  pulse,
  ring,
  tokenChip,
  toneColor,
  vectorBar,
  windowEnvelope,
  withAlpha,
  type Point,
  type Tone,
} from '../animation-series/mechanism/kit';
import type {
  AnimationData,
  AttentionStep,
  DecodeData,
  SceneData,
  SceneId,
  TextToken,
} from './types';
import { drawLighthouseArt } from './lighthouseArt';

export interface AppRenderFrameOptions {
  sceneId: SceneId;
  sceneIndex: number;
  t: number;
  reduced: boolean;
  artCanvas: CanvasImageSource | null;
  showPauseHint?: boolean;
}

export interface AppGraphRenderer {
  /** 在已设置为 1600×900 逻辑坐标变换的 ctx 上绘制一帧。 */
  drawFrame(ctx: CanvasRenderingContext2D, options: AppRenderFrameOptions): void;
  /** 生成 640×360 的程序化月夜灯塔插画（供 01 幕图片与 03 幕切片使用）；不可用时返回 null。 */
  makeLighthouseArtCanvas(): HTMLCanvasElement | null;
}

const PAUSE_HINT_TEXT = '已暂停在起点 · 按空格或点击「播放」开始';
const KEY_HINT_TEXT = 'SPACE 播放/暂停 · ←/→ 切幕 · R 重播';

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

/** 动态短标签规范化：单行、无句级标点、无省略号、限制 code point 上限（不产生 `…`）。 */
function shortLabel(raw: string, maxCodepoints: number): string {
  const mapped = String(raw ?? '')
    .replace(/[\r\n\t]+/gu, ' ')
    .replace(/…/gu, '..')
    .replace(/。/gu, '.')
    .replace(/！/gu, '!')
    .replace(/？/gu, '?')
    .replace(/；/gu, ';')
    .trim();
  const chars = Array.from(mapped);
  if (chars.length === 0) return '·';
  return chars.length <= maxCodepoints ? mapped : chars.slice(0, maxCodepoints).join('');
}

function measureLabelWidth(
  ctx: CanvasRenderingContext2D,
  text: string,
  size: number,
  weight: number,
): number {
  ctx.save();
  ctx.font = `${weight} ${size}px ${FONT_STACK}`;
  const width = ctx.measureText(text).width;
  ctx.restore();
  return width;
}

type TokenKind = 'template' | 'text' | 'image' | 'output' | 'unknown';

function tokenKind(id: string): TokenKind {
  const head = id.charAt(0);
  if (head === 'S') return 'template';
  if (head === 'T') return 'text';
  if (head === 'I') return 'image';
  if (head === 'O') return 'output';
  return 'unknown';
}

function tokenTone(kind: TokenKind): Tone {
  switch (kind) {
    case 'template':
      return 'neutral';
    case 'text':
      return 'text';
    case 'image':
      return 'image';
    case 'output':
      return 'output';
    default:
      return 'neutral';
  }
}

function tokenToneOfId(id: string): Tone {
  return tokenTone(tokenKind(id));
}

function outputId(id: string): string {
  return /^O\d{2}$/u.test(id) ? `O·${id.slice(1)}` : id;
}

function weightText(weight: number): string {
  return weight.toFixed(2).replace(/^0/, '');
}

function layerLabels(count: number): string[] {
  const total = Math.max(1, Math.floor(count));
  const out: string[] = [];
  for (let i = 0; i < total; i += 1) out.push(`L${i + 1}`);
  return out;
}

function outputTokenText(data: AnimationData, id: string): string | null {
  const token = data.outputTokens.find((item) => item.id === id);
  return token ? token.text : null;
}

function tokenVector(index: number): number[] {
  const values: number[] = [];
  for (let j = 0; j < 5; j += 1) {
    values.push(0.18 + (((index + 1) * 37 + (j + 1) * 53) % 79) / 100);
  }
  return values;
}

function fuseVector(index: number): number[] {
  const values: number[] = [];
  for (let j = 0; j < 4; j += 1) {
    values.push(0.2 + (((index + 1) * 29 + (j + 1) * 41) % 71) / 100);
  }
  return values;
}

// ---------------------------------------------------------------------------
// 背景 / chrome / 暂停提示（应用篇固定视觉语义）
// ---------------------------------------------------------------------------

function drawAppBackground(ctx: CanvasRenderingContext2D, t: number, reduced: boolean): void {
  ctx.fillStyle = COLORS.void;
  ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
  ctx.fillStyle = 'rgba(14, 21, 38, 0.82)';
  ctx.fillRect(0, 0, CANVAS_W, 126);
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
  const glowTop = ctx.createLinearGradient(0, 0, 0, 260);
  glowTop.addColorStop(0, 'rgba(30, 58, 102, 0.22)');
  glowTop.addColorStop(1, 'rgba(6, 9, 16, 0)');
  ctx.fillStyle = glowTop;
  ctx.fillRect(0, 0, CANVAS_W, 260);
  const glowRadial = ctx.createRadialGradient(
    CANVAS_W / 2,
    CANVAS_H / 2,
    240,
    CANVAS_W / 2,
    CANVAS_H / 2,
    980,
  );
  glowRadial.addColorStop(0, 'rgba(6, 9, 16, 0)');
  glowRadial.addColorStop(0.68, 'rgba(6, 9, 16, 0.6)');
  glowRadial.addColorStop(1, 'rgba(6, 9, 16, 0.94)');
  ctx.fillStyle = glowRadial;
  ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
  if (!reduced) {
    const sy = ((t * 90) % (CANVAS_H + 80)) - 40;
    const scan = ctx.createLinearGradient(0, sy - 36, 0, sy + 36);
    scan.addColorStop(0, withAlpha(COLORS.output, 0));
    scan.addColorStop(0.5, withAlpha(COLORS.output, 0.06));
    scan.addColorStop(1, withAlpha(COLORS.output, 0));
    ctx.fillStyle = scan;
    ctx.fillRect(0, sy - 36, CANVAS_W, 72);
  }
}

function drawAppChrome(
  ctx: CanvasRenderingContext2D,
  data: AnimationData,
  scene: SceneData,
  t: number,
  reduced: boolean,
): void {
  ctx.fillStyle = COLORS.attention;
  ctx.fillRect(64, 38, 6, 26);
  drawLabel(ctx, data.meta.subtitle, 84, 54, {
    size: 20,
    weight: 500,
    color: COLORS.textDim,
    baseline: 'middle',
    maxWidth: 1100,
  });
  drawLabel(ctx, `${pad2(scene.number)} · ${scene.title}`, 64, 104, {
    size: 44,
    weight: 700,
    color: COLORS.text,
    baseline: 'alphabetic',
    maxWidth: 1100,
  });
  drawLabel(ctx, `SCENE ${pad2(scene.number)} / ${pad2(data.scenes.length)}`, 1536, 54, {
    size: 20,
    weight: 500,
    color: COLORS.textDim,
    align: 'right',
    maxWidth: 420,
  });
  const badgeSize = 18;
  const badgeText = data.meta.disclaimerShort;
  const badgeW = measureLabelWidth(ctx, badgeText, badgeSize, 500) + 28;
  const badgeX = 1536 - badgeW;
  panel(ctx, {
    x: badgeX,
    y: 80,
    w: badgeW,
    h: 32,
    radius: 4,
    fill: COLORS.panel,
    stroke: COLORS.line,
    lineWidth: 1,
  });
  drawLabel(ctx, badgeText, badgeX + 14, 96, {
    size: badgeSize,
    weight: 500,
    color: COLORS.textDim,
    baseline: 'middle',
    maxWidth: badgeW - 20,
  });
  ctx.save();
  ctx.strokeStyle = COLORS.lineSoft;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(64, 842.5);
  ctx.lineTo(1536, 842.5);
  ctx.stroke();
  ctx.restore();
  const duration = Number.isFinite(scene.duration) && scene.duration > 0 ? scene.duration : 1;
  const prog = clamp01(clamp(t, 0, duration) / duration);
  const progressColor = reduced && prog >= 1 ? COLORS.output : COLORS.attention;
  if (prog > 0) {
    const barW = 1472;
    ctx.save();
    ctx.fillStyle = progressColor;
    ctx.fillRect(64, 841, barW * prog, 2);
    if (prog < 1) {
      ctx.beginPath();
      ctx.arc(64 + barW * prog, 842, 3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
  drawLabel(ctx, data.meta.disclaimerLong, 64, 876, {
    size: 18,
    weight: 500,
    color: COLORS.textDim,
    baseline: 'middle',
    maxWidth: 880,
  });
  drawLabel(ctx, KEY_HINT_TEXT, 1536, 876, {
    size: 18,
    weight: 500,
    color: COLORS.textDim,
    baseline: 'middle',
    align: 'right',
    maxWidth: 700,
  });
}

function drawAppPauseHint(ctx: CanvasRenderingContext2D): void {
  const size = 22;
  const weight = 600;
  const tw = measureLabelWidth(ctx, PAUSE_HINT_TEXT, size, weight);
  const pillW = tw + 84;
  const pillH = 48;
  const cx = CANVAS_W / 2;
  const cy = 556;
  const x = cx - pillW / 2;
  const y = cy - pillH / 2;
  panel(ctx, {
    x,
    y,
    w: pillW,
    h: pillH,
    radius: 24,
    fill: 'rgba(6, 9, 16, 0.9)',
    stroke: withAlpha(COLORS.attention, 0.7),
    lineWidth: 1,
    glow: 10,
  });
  ctx.save();
  ctx.fillStyle = withAlpha(COLORS.attention, 0.16);
  ctx.beginPath();
  ctx.arc(x + 30, cy, 13, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = COLORS.attention;
  ctx.beginPath();
  ctx.moveTo(x + 25.5, cy - 6.5);
  ctx.lineTo(x + 36, cy);
  ctx.lineTo(x + 25.5, cy + 6.5);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  drawLabel(ctx, PAUSE_HINT_TEXT, x + 54, cy, {
    size,
    weight,
    color: COLORS.text,
    baseline: 'middle',
    maxWidth: pillW - 64,
  });
}

// ---------------------------------------------------------------------------
// 01 input · 双模态输入
// ---------------------------------------------------------------------------

function drawInput(
  ctx: CanvasRenderingContext2D,
  data: AnimationData,
  t: number,
  reduced: boolean,
  artCanvas: CanvasImageSource | null,
): void {
  const intro = fadeIn(t, 0, 0.8);
  const lift = (1 - intro) * 8;
  const panelX = 120;
  const panelY = 232 + lift;
  const panelW = 520;
  const panelH = 260;
  panel(ctx, {
    x: panelX,
    y: panelY,
    w: panelW,
    h: panelH,
    radius: 16,
    fill: withAlpha(COLORS.panel, 0.92),
    stroke: withAlpha(COLORS.context, 0.5),
    lineWidth: 1.5,
    alpha: intro,
  });
  drawLabel(ctx, 'TEXT', panelX + 24, panelY + 28, {
    size: 20,
    weight: 700,
    tone: 'text',
    alpha: intro,
  });
  drawLabel(ctx, `字符 ${data.promptChars.length}`, panelX + panelW - 24, panelY + 28, {
    size: 18,
    weight: 600,
    tone: 'neutral',
    align: 'right',
    alpha: intro,
  });

  const chars = data.promptChars;
  const perRow = 9;
  const chipW = 44;
  const chipH = 46;
  const chipGap = 8;
  const shown =
    t >= 2.8 ? chars.length : t < 0.5 ? 0 : Math.min(chars.length, Math.floor((t - 0.5) / 0.16) + 1);
  for (let i = 0; i < chars.length; i += 1) {
    const row = Math.floor(i / perRow);
    const col = i % perRow;
    const appear = i < shown ? easeOutCubic(clamp01((t - (0.5 + i * 0.16)) / 0.22)) : 0;
    if (appear <= 0) continue;
    tokenChip(ctx, {
      x: panelX + 24 + col * (chipW + chipGap),
      y: panelY + 54 + row * (chipH + 12),
      w: chipW,
      h: chipH,
      label: shortLabel(chars[i] ?? '', 2),
      tone: 'text',
      alpha: appear,
      labelSize: 24,
      radius: 8,
    });
  }

  const frameX = 820;
  const frameY = 212 + lift;
  const frameW = 576;
  const frameH = 324;
  panel(ctx, {
    x: frameX,
    y: frameY,
    w: frameW,
    h: frameH,
    radius: 10,
    fill: COLORS.void,
    stroke: withAlpha(COLORS.image, 0.5),
    lineWidth: 1.5,
    alpha: intro,
  });
  drawLabel(ctx, `图像 · ${shortLabel(data.meta.imageName, 12)}`, frameX, frameY - 18, {
    size: 20,
    weight: 700,
    tone: 'image',
    alpha: intro,
    maxWidth: 640,
  });

  const reveal = easeOutCubic(progress01(t, 0.8, 2.2));
  if (artCanvas && reveal > 0) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(frameX + 2, frameY + 2, Math.max(0, (frameW - 4) * reveal), frameH - 4);
    ctx.clip();
    ctx.globalAlpha = 1;
    ctx.drawImage(artCanvas, frameX + 2, frameY + 2, frameW - 4, frameH - 4);
    ctx.restore();
  } else {
    ctx.save();
    ctx.fillStyle = withAlpha(COLORS.panel, 0.55);
    ctx.fillRect(frameX + 2, frameY + 2, frameW - 4, frameH - 4);
    ctx.strokeStyle = withAlpha(COLORS.image, 0.18);
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 1; i < 4; i += 1) {
      const gx = frameX + (frameW * i) / 4;
      const gy = frameY + (frameH * i) / 4;
      ctx.moveTo(gx, frameY + 2);
      ctx.lineTo(gx, frameY + frameH - 2);
      ctx.moveTo(frameX + 2, gy);
      ctx.lineTo(frameX + frameW - 2, gy);
    }
    ctx.stroke();
    ctx.restore();
    if (!artCanvas && reveal >= 0.5) {
      drawLabel(ctx, '图像占位', frameX + frameW / 2, frameY + frameH / 2, {
        size: 24,
        weight: 600,
        tone: 'neutral',
        align: 'center',
        alpha: intro,
      });
    }
  }

  const gridA = fadeIn(t, 2.2, 0.8);
  if (gridA > 0) {
    const patchW = (frameW - 4) / 4;
    const patchH = (frameH - 4) / 4;
    const scanIndex = t >= 4.0 && t < 9.2 ? Math.min(15, Math.floor((t - 4.0) / 0.325)) : -1;
    const activeIndex = t >= 9.2 ? 8 : scanIndex;
    const scanPulse = windowEnvelope(t, 4.0, 9.2, 0.2);
    for (let k = 0; k < 16; k += 1) {
      const col = k % 4;
      const row = Math.floor(k / 4);
      const px = frameX + 2 + col * patchW;
      const py = frameY + 2 + row * patchH;
      ctx.save();
      ctx.strokeStyle = withAlpha(COLORS.text, 0.28 * gridA);
      ctx.lineWidth = 1;
      ctx.strokeRect(px + 0.5, py + 0.5, patchW - 1, patchH - 1);
      if (activeIndex === k) {
        const strength = t >= 9.2 ? 1 : 0.65 + 0.35 * scanPulse;
        ctx.fillStyle = withAlpha(COLORS.attention, 0.16 * strength);
        ctx.fillRect(px + 1, py + 1, patchW - 2, patchH - 2);
        ctx.strokeStyle = withAlpha(COLORS.attention, 0.95);
        ctx.lineWidth = 2.5;
        ctx.strokeRect(px + 1.5, py + 1.5, patchW - 3, patchH - 3);
      }
      ctx.restore();
      const patch = data.patches[k];
      if (patch) {
        drawLabel(ctx, patch.id, px + 8, py + 14, {
          size: 16,
          weight: 700,
          color: COLORS.text,
          alpha: gridA * 0.92,
        });
      }
    }
    const detailPatch = data.patches[activeIndex];
    if (detailPatch) {
      drawLabel(ctx, `${detailPatch.id} ${shortLabel(detailPatch.short, 14)}`, frameX, frameY + frameH + 26, {
        size: 20,
        weight: 600,
        tone: 'attention',
        alpha: gridA,
        maxWidth: 680,
      });
    }
  }

  const lineP = easeOutCubic(progress01(t, 4.6, 1.4));
  const capLit = easeOutCubic(progress01(t, 6.0, 0.6));
  const leftPath: Point[] = [
    { x: 380, y: 492 },
    { x: 380, y: 600 },
    { x: 452, y: 664 },
    { x: 540, y: 672 },
  ];
  const rightPath: Point[] = [
    { x: 1200, y: 536 },
    { x: 1200, y: 600 },
    { x: 1060, y: 664 },
    { x: 1060, y: 672 },
  ];
  if (lineP > 0) {
    ctx.save();
    ctx.fillStyle = COLORS.context;
    ctx.beginPath();
    ctx.arc(leftPath[0]!.x, leftPath[0]!.y, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = COLORS.image;
    ctx.beginPath();
    ctx.arc(rightPath[0]!.x, rightPath[0]!.y, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    flowArrow(ctx, { points: leftPath, tone: 'text', width: 2.5, progress: lineP, arrowSize: 12 });
    flowArrow(ctx, { points: rightPath, tone: 'image', width: 2.5, progress: lineP, arrowSize: 12 });
    if (lineP >= 1 && !reduced) {
      const p = ((t - 6.0) / 2.4 + 1) % 1;
      pulse(ctx, { path: leftPath, p, tone: 'text', radius: 4, trail: 0.08, glow: 10 });
      pulse(ctx, { path: rightPath, p: (p + 0.5) % 1, tone: 'image', radius: 4, trail: 0.08, glow: 10 });
    }
  }
  const capsule = { x: 540, y: 640, w: 520, h: 64 };
  if (intro > 0) {
    panel(ctx, {
      x: capsule.x,
      y: capsule.y,
      w: capsule.w,
      h: capsule.h,
      radius: 32,
      fill: mixHex(COLORS.bg, COLORS.panel2, capLit),
      stroke: withAlpha(COLORS.attention, lerp(0.45, 0.95, capLit)),
      lineWidth: 1.5 + capLit,
      glow: 10 * capLit,
      alpha: intro,
    });
    drawLabel(ctx, 'TEXT + IMAGE', capsule.x + capsule.w / 2, capsule.y + capsule.h / 2, {
      size: 24,
      weight: 700,
      tone: capLit > 0.5 ? 'attention' : 'neutral',
      align: 'center',
      alpha: intro,
      maxWidth: capsule.w - 40,
    });
  }
}

// ---------------------------------------------------------------------------
// 02 tokenize · 文本分词
// ---------------------------------------------------------------------------

function drawTokenizeStepLabel(data: AnimationData, t: number, merges: readonly TextToken[]): string {
  const mergeCount = merges.length;
  if (t < 2.0) return '原始字符';
  if (mergeCount > 0) {
    for (let m = 1; m <= mergeCount; m += 1) {
      const start = 2.0 + (m - 1) * 2.0;
      const end = start + 2.0;
      if (t >= start && t < end) {
        if (t < start + 1.2) {
          const token = merges[m - 1];
          const first = token ? data.promptChars[(token.chars[0] ?? 1) - 1] ?? '' : '';
          const second = token ? data.promptChars[(token.chars[1] ?? 2) - 1] ?? '' : '';
          return shortLabel(`合并 #${m} 「${shortLabel(first, 1)}」+「${shortLabel(second, 1)}」`, 20);
        }
        return `合并 #${m} 完成`;
      }
    }
    if (t < 8.0) return '合并完成';
  } else if (t < 8.0) {
    return '无需合并';
  }
  if (t < 9.6) return 'token 落位';
  return '分词完成';
}

function drawTokenize(ctx: CanvasRenderingContext2D, data: AnimationData, t: number): void {
  const chars = data.promptChars;
  const tokens = data.textTokens;
  const k = tokens.length;
  const merges = tokens
    .filter((token) => token.merge !== null)
    .sort((a, b) => (a.merge ?? 0) - (b.merge ?? 0));
  const mergeCount = merges.length;
  const stepLabel = drawTokenizeStepLabel(data, t, merges);
  const hot = t >= 2.0 && t < 8.0;
  drawLabel(ctx, stepLabel, 1500, 180, {
    size: 20,
    weight: 700,
    tone: hot ? 'attention' : 'neutral',
    align: 'right',
    maxWidth: 620,
  });
  drawLabel(ctx, `字符 ${chars.length}`, 100, 180, {
    size: 20,
    weight: 600,
    tone: 'neutral',
  });

  const charW = 64;
  const charH = 72;
  const charGap = 10;
  const charRowW = chars.length * charW + Math.max(0, chars.length - 1) * charGap;
  const charX0 = 800 - charRowW / 2;
  const charY = 240;
  interface MergeInfo {
    merge: number;
    start: number;
  }
  const mergeOfChar = new Map<number, MergeInfo>();
  for (const token of tokens) {
    const merge = token.merge;
    if (merge === null) continue;
    for (const charNo of token.chars) {
      mergeOfChar.set(charNo - 1, { merge, start: 2.0 + (merge - 1) * 2.0 });
    }
  }
  for (let i = 0; i < chars.length; i += 1) {
    const appear = fadeIn(t, i * 0.05, 0.3);
    if (appear <= 0) continue;
    const info = mergeOfChar.get(i);
    let alpha = appear;
    let active = 0;
    if (info) {
      const p = t - info.start;
      if (p >= 0 && p < 0.35) active = 1 - p / 0.35;
      else if (p >= 0.35) alpha = appear * lerp(1, 0.32, easeInOutCubic(clamp01((p - 0.35) / 0.5)));
    }
    tokenChip(ctx, {
      x: charX0 + i * (charW + charGap),
      y: charY,
      w: charW,
      h: charH,
      label: shortLabel(chars[i] ?? '', 2),
      tone: 'text',
      alpha,
      active,
      labelSize: 24,
      radius: 10,
    });
  }

  const tokW = 96;
  const tokH = 64;
  const tokGap = 10;
  const tokRowW = k * tokW + Math.max(0, k - 1) * tokGap;
  const tokX0 = 800 - tokRowW / 2;
  const tokY = 492;
  let singleOrder = 0;
  tokens.forEach((token, index) => {
    const slotX = tokX0 + index * (tokW + tokGap);
    let appearTime = 0;
    let connector: Point[] | null = null;
    let connectorStart = 0;
    if (token.merge !== null) {
      const start = 2.0 + (token.merge - 1) * 2.0;
      appearTime = start + 0.55;
      const firstChar = token.chars[0] ?? 1;
      const secondChar = token.chars[1] ?? firstChar;
      const firstX = charX0 + (firstChar - 1) * (charW + charGap) + charW / 2;
      const secondX = charX0 + (secondChar - 1) * (charW + charGap) + charW / 2;
      connector = [
        { x: (firstX + secondX) / 2, y: charY + charH },
        { x: slotX + tokW / 2, y: tokY },
      ];
      connectorStart = start + 0.1;
    } else {
      appearTime = 8.0 + 0.08 * singleOrder;
      singleOrder += 1;
      const charNo = token.chars[0] ?? 1;
      const charCenterX = charX0 + (charNo - 1) * (charW + charGap) + charW / 2;
      connector = [
        { x: charCenterX, y: charY + charH },
        { x: slotX + tokW / 2, y: tokY },
      ];
      connectorStart = appearTime - 0.15;
    }
    const progress = easeOutCubic(progress01(t, connectorStart, 0.45));
    if (progress > 0) {
      flowArrow(ctx, {
        points: connector,
        tone: 'text',
        width: 2,
        progress,
        arrow: progress >= 1,
        arrowSize: 10,
        alpha: 0.7,
      });
    }
    const appear = easeOutCubic(clamp01((t - appearTime) / 0.3));
    if (appear <= 0) return;
    const active = clamp01(1 - clamp01((t - appearTime) / 0.9));
    tokenChip(ctx, {
      x: slotX,
      y: tokY,
      w: tokW,
      h: tokH,
      label: shortLabel(token.text, 8),
      sub: token.id,
      tone: 'text',
      alpha: appear,
      active,
      labelSize: 24,
      subSize: 16,
      radius: 12,
    });
  });

  const statsA = fadeIn(t, 0.2, 0.6);
  const stats: Array<{ label: string; tone: Tone }> = [
    { label: `字符 ${chars.length}`, tone: 'neutral' },
    { label: `合并 ${mergeCount}`, tone: 'attention' },
    { label: `token ${k}`, tone: 'text' },
  ];
  const statW = 220;
  const statH = 56;
  const statGap = 90;
  const totalStatW = stats.length * statW + (stats.length - 1) * statGap;
  const statX0 = 800 - totalStatW / 2;
  const statY = 676;
  stats.forEach((stat, index) => {
    const x = statX0 + index * (statW + statGap);
    block(ctx, {
      x,
      y: statY,
      w: statW,
      h: statH,
      label: stat.label,
      tone: stat.tone,
      labelSize: 24,
      radius: 12,
      alpha: statsA,
    });
    if (index < stats.length - 1) {
      flowArrow(ctx, {
        points: [
          { x: x + statW + 10, y: statY + statH / 2 },
          { x: x + statW + statGap - 10, y: statY + statH / 2 },
        ],
        tone: 'neutral',
        width: 2.2,
        progress: fadeIn(t, 9.4 + index * 0.25, 0.4),
        arrowSize: 10,
      });
    }
  });
}

// ---------------------------------------------------------------------------
// 03 vision · 图像切块与视觉编码
// ---------------------------------------------------------------------------

function drawVision(
  ctx: CanvasRenderingContext2D,
  data: AnimationData,
  t: number,
  artCanvas: CanvasImageSource | null,
): void {
  const patches = data.patches;
  const imageTokens = data.imageTokens;
  const intro = fadeIn(t, 0, 0.9);
  const gx = 120;
  const gy = 236;
  const gw = 576;
  const gh = 324;
  const cols = 4;
  const pw = gw / cols;
  const ph = gh / 4;
  let scanIdx = -1;
  let scanPulse = 0;
  if (t >= 2.0 && t < 6.8) {
    scanIdx = Math.min(15, Math.floor((t - 2.0) / 0.3));
    scanPulse = windowEnvelope(t, 2.0, 6.8, 0.15);
  }
  let encIdx = -1;
  let encP = 0;
  if (t >= 7.2 && t < 12.8) {
    encIdx = Math.min(15, Math.floor((t - 7.2) / 0.35));
    encP = clamp01((t - 7.2 - encIdx * 0.35) / 0.35);
  }
  const activeIdx = t >= 12.8 ? 15 : encIdx >= 0 ? encIdx : scanIdx;
  drawLabel(ctx, 'PATCH 4×4', gx, gy - 28, {
    size: 20,
    weight: 700,
    tone: 'image',
    alpha: intro,
  });

  ctx.save();
  ctx.beginPath();
  ctx.rect(gx, gy, gw, gh);
  ctx.clip();
  for (let k = 0; k < Math.min(16, patches.length); k += 1) {
    const col = k % cols;
    const row = Math.floor(k / cols);
    const cellX = gx + col * pw;
    const cellY = gy + row * ph;
    const dx = cellX + 2;
    const dy = cellY + 2;
    const dw = pw - 4;
    const dh = ph - 4;
    const appear = fadeIn(t, 0.1 + k * 0.04, 0.45);
    if (appear <= 0) continue;
    ctx.save();
    ctx.globalAlpha = appear;
    if (artCanvas) {
      ctx.drawImage(artCanvas, col * 160, row * 90, 160, 90, dx, dy, dw, dh);
    } else {
      ctx.fillStyle = mixHex(COLORS.panel, COLORS.image, 0.1 + (k % 4) * 0.04);
      ctx.fillRect(dx, dy, dw, dh);
    }
    ctx.restore();
    const isActive = activeIdx === k;
    const isEncoding = encIdx === k;
    ctx.save();
    ctx.strokeStyle = isActive ? withAlpha(COLORS.attention, 0.95) : withAlpha(COLORS.image, 0.25);
    ctx.lineWidth = isActive ? 2.5 : 1;
    ctx.strokeRect(dx + 0.5, dy + 0.5, dw - 1, dh - 1);
    if (isActive) {
      const strength = isEncoding ? 0.28 : 0.16 * (0.65 + 0.35 * scanPulse);
      ctx.fillStyle = withAlpha(isEncoding ? COLORS.image : COLORS.attention, strength);
      ctx.fillRect(dx + 1, dy + 1, dw - 2, dh - 2);
    }
    ctx.restore();
    const patch = patches[k];
    if (patch) {
      drawLabel(ctx, patch.id, dx + 8, dy + dh - 12, {
        size: 16,
        weight: 700,
        color: COLORS.text,
        alpha: appear,
      });
    }
  }
  ctx.restore();
  const detailPatch = patches[activeIdx];
  const detailText = detailPatch
    ? `${detailPatch.id} ${shortLabel(detailPatch.short, 14)}`
    : `${patches.length} patch`;
  drawLabel(ctx, detailText, gx, gy + gh + 34, {
    size: 20,
    weight: 600,
    tone: activeIdx >= 0 ? 'attention' : 'neutral',
    maxWidth: 680,
  });

  const tokenCols = 4;
  const cardW = 100;
  const cardH = 60;
  const cardGapX = 12;
  const cardGapY = 14;
  const tokenRows = Math.max(1, Math.ceil(imageTokens.length / tokenCols));
  const tokenTotalW = tokenCols * cardW + (tokenCols - 1) * cardGapX;
  const tokenX0 = 1470 - tokenTotalW;
  const tokenY0 = 232;
  const vitRect = { x: 760, y: 318, w: 150, h: 64 };
  const projRect = { x: 760, y: 430, w: 150, h: 64 };
  drawLabel(ctx, '图像编码', 835, 282, {
    size: 20,
    weight: 600,
    tone: 'image',
    align: 'center',
    alpha: intro,
  });
  flowArrow(ctx, {
    points: [
      { x: gx + gw + 6, y: gy + gh / 2 - 30 },
      { x: vitRect.x - 6, y: vitRect.y + vitRect.h / 2 },
    ],
    tone: 'image',
    width: 2.5,
    progress: easeOutCubic(progress01(t, 6.8, 0.5)),
    arrowSize: 12,
  });
  flowArrow(ctx, {
    points: [
      { x: vitRect.x + vitRect.w / 2, y: vitRect.y + vitRect.h + 4 },
      { x: projRect.x + projRect.w / 2, y: projRect.y - 4 },
    ],
    tone: 'image',
    width: 2.5,
    progress: easeOutCubic(progress01(t, 7.0, 0.4)),
    arrowSize: 12,
  });
  flowArrow(ctx, {
    points: [
      { x: projRect.x + projRect.w + 6, y: projRect.y + projRect.h / 2 },
      { x: 962, y: projRect.y + projRect.h / 2 },
      { x: 962, y: tokenY0 + 30 },
      { x: tokenX0 - 8, y: tokenY0 + 30 },
    ],
    tone: 'image',
    width: 2.5,
    progress: easeOutCubic(progress01(t, 7.0, 0.5)),
    arrowSize: 12,
  });
  const blockActive = encIdx >= 0 ? 0.35 + 0.65 * windowEnvelope(t, 7.2, 12.8, 0.2) : 0;
  block(ctx, {
    x: vitRect.x,
    y: vitRect.y,
    w: vitRect.w,
    h: vitRect.h,
    label: 'ViT',
    tone: 'image',
    active: blockActive,
    labelSize: 24,
    radius: 12,
    alpha: intro,
  });
  block(ctx, {
    x: projRect.x,
    y: projRect.y,
    w: projRect.w,
    h: projRect.h,
    label: '投影',
    tone: 'image',
    active: blockActive,
    labelSize: 24,
    radius: 12,
    alpha: intro,
  });

  for (let k = 0; k < imageTokens.length; k += 1) {
    const token = imageTokens[k];
    if (!token) continue;
    const col = k % tokenCols;
    const row = Math.floor(k / tokenCols);
    const x = tokenX0 + col * (cardW + cardGapX);
    const y = tokenY0 + row * (cardH + cardGapY);
    const cardVisible = fadeIn(t, 6.6, 0.5);
    if (cardVisible <= 0) continue;
    const appear = easeOutCubic(clamp01((t - (7.2 + k * 0.35 + 0.1)) / 0.25));
    const isActive = encIdx === k;
    panel(ctx, {
      x,
      y,
      w: cardW,
      h: cardH,
      radius: 10,
      fill: withAlpha(COLORS.panel, 0.8),
      stroke: isActive ? COLORS.attention : withAlpha(COLORS.image, 0.4),
      lineWidth: isActive ? 2 : 1,
      glow: isActive ? 8 : 0,
      alpha: cardVisible,
    });
    if (appear > 0) {
      drawLabel(ctx, token.id, x + cardW / 2, y + 18, {
        size: 18,
        weight: 700,
        tone: 'image',
        align: 'center',
        alpha: appear,
        maxWidth: cardW - 12,
      });
      vectorBar(ctx, {
        x: x + 16,
        y: y + 34,
        values: tokenVector(k),
        cellW: 12,
        cellH: 10,
        gap: 2,
        tone: 'image',
        reveal: appear,
        alpha: appear,
        radius: 2,
      });
    }
  }
  const tokenGridBottom = tokenY0 + tokenRows * cardH + (tokenRows - 1) * cardGapY;
  const tokenCountA = fadeIn(t, 12.4, 0.4);
  if (tokenCountA > 0) {
    drawLabel(ctx, `${imageTokens.length} 图像 token`, tokenX0, tokenGridBottom + 28, {
      size: 22,
      weight: 700,
      tone: 'image',
      alpha: tokenCountA,
      maxWidth: 440,
    });
  }

  if (encIdx >= 0) {
    const pcol = encIdx % cols;
    const prow = Math.floor(encIdx / cols);
    const tcol = encIdx % tokenCols;
    const trow = Math.floor(encIdx / tokenCols);
    const path: Point[] = [
      { x: gx + pcol * pw + pw / 2, y: gy + prow * ph + ph / 2 },
      { x: vitRect.x + vitRect.w / 2, y: vitRect.y + vitRect.h / 2 },
      { x: projRect.x + projRect.w / 2, y: projRect.y + projRect.h / 2 },
      {
        x: tokenX0 + tcol * (cardW + cardGapX) + cardW / 2,
        y: tokenY0 + trow * (cardH + cardGapY) + cardH / 2,
      },
    ];
    pulse(ctx, { path, p: encP, tone: 'image', radius: 5, trail: 0.1, glow: 12 });
  }
}

// ---------------------------------------------------------------------------
// 04 fuse · 嵌入合流
// ---------------------------------------------------------------------------

function drawFuse(ctx: CanvasRenderingContext2D, data: AnimationData, t: number): void {
  const sequence = data.sequence;
  const n = sequence.length;
  const tplCount = data.templateTokens.length;
  const textCount = data.textTokens.length;
  const imgCount = data.imageTokens.length;
  const intro = fadeIn(t, 0, 0.6);
  drawLabel(ctx, `${tplCount} + ${textCount} + ${imgCount} = ${n}`, 800, 206, {
    size: 28,
    weight: 700,
    tone: 'text',
    align: 'center',
    alpha: intro,
  });
  const gap = 5;
  const cellW = n > 0 ? clamp(Math.floor((1400 - gap * (n - 1)) / n), 40, 88) : 40;
  const totalW = n * cellW + Math.max(0, n - 1) * gap;
  const rowX = 800 - totalW / 2;
  const rowY = 360;
  const chipH = 58;
  panel(ctx, {
    x: rowX - 18,
    y: rowY - 14,
    w: totalW + 36,
    h: chipH + 28,
    radius: 18,
    fill: withAlpha(COLORS.panel, 0.65),
    stroke: COLORS.line,
    alpha: intro,
  });
  drawLabel(ctx, '嵌入向量', 800, 510, {
    size: 20,
    weight: 600,
    tone: 'neutral',
    align: 'center',
    alpha: fadeIn(t, 6.6, 0.5),
  });
  const flyStart = 0.6;
  const flyEnd = 6.0;
  const per = n > 1 ? (flyEnd - flyStart) / (n - 1) : 0;
  for (let i = 0; i < n; i += 1) {
    const id = sequence[i] ?? '';
    const kind = tokenKind(id);
    const tone = tokenTone(kind);
    const x = rowX + i * (cellW + gap);
    const arrive = flyStart + i * per;
    const p = easeOutCubic(clamp01((t - arrive) / 0.35));
    if (p <= 0) {
      panel(ctx, {
        x,
        y: rowY,
        w: cellW,
        h: chipH,
        radius: 10,
        fill: withAlpha(COLORS.panel, 0.35),
        stroke: withAlpha(COLORS.line, 0.8),
        lineWidth: 1,
        dashed: true,
        alpha: intro * 0.8,
      });
      continue;
    }
    const offsetY = (kind === 'template' ? -64 : kind === 'text' ? -88 : 72) * (1 - p);
    ctx.save();
    ctx.translate(0, offsetY);
    tokenChip(ctx, {
      x,
      y: rowY,
      w: cellW,
      h: chipH,
      label: id,
      tone,
      alpha: p,
      labelSize: cellW >= 56 ? 22 : 18,
      radius: 10,
    });
    ctx.restore();
    const vecStart = 7.0 + (n > 1 ? i * (2.4 / (n - 1)) : 0);
    const vReveal = clamp01((t - vecStart) / 0.5);
    if (vReveal > 0) {
      const vecCellW = 4;
      const vecGap = 1;
      const vecCount = 4;
      const vecW = vecCount * vecCellW + (vecCount - 1) * vecGap;
      vectorBar(ctx, {
        x: x + (cellW - vecW) / 2,
        y: 444,
        values: fuseVector(i),
        cellW: vecCellW,
        cellH: 38,
        gap: vecGap,
        tone,
        reveal: vReveal,
        radius: 1,
      });
    }
  }
  const legendA = fadeIn(t, 9.6, 0.6);
  if (legendA > 0) {
    drawLabel(ctx, `模板 ${tplCount}`, 440, 612, {
      size: 22,
      weight: 700,
      tone: 'neutral',
      align: 'center',
      alpha: legendA,
    });
    drawLabel(ctx, `文本 ${textCount}`, 690, 612, {
      size: 22,
      weight: 700,
      tone: 'text',
      align: 'center',
      alpha: legendA,
    });
    drawLabel(ctx, `图像 ${imgCount}`, 940, 612, {
      size: 22,
      weight: 700,
      tone: 'image',
      align: 'center',
      alpha: legendA,
    });
    drawLabel(ctx, `= ${n}`, 1190, 612, {
      size: 22,
      weight: 700,
      tone: 'attention',
      align: 'center',
      alpha: legendA,
    });
  }
}

// ---------------------------------------------------------------------------
// 05 prefill · 预填充
// ---------------------------------------------------------------------------

function drawPrefill(
  ctx: CanvasRenderingContext2D,
  data: AnimationData,
  t: number,
  reduced: boolean,
): void {
  const P = data.prefill;
  const layers = Math.max(1, Math.floor(P.layers));
  const N = Math.max(1, Math.floor(P.tokens));
  const totalCells = layers * N;
  const kvCells = P.kvCells > 0 ? Math.floor(P.kvCells) : totalCells;
  const layerSpan = P.layerSpan > 0 ? P.layerSpan : 1;
  const waveStart = P.waveStart;
  const waveSpan = P.waveSpan > 0 ? P.waveSpan : layers * layerSpan;
  const intro = fadeIn(t, 0.1, 0.8);
  drawLabel(ctx, '输入序列', 100, 176, {
    size: 20,
    weight: 600,
    tone: 'neutral',
    alpha: intro,
  });
  const waveEnv = windowEnvelope(t, waveStart - 0.2, waveStart + waveSpan + 0.3, 0.3);
  codeLabel(ctx, {
    x: 520,
    y: 176,
    text: '并行 · 1 次前向',
    size: 22,
    weight: 700,
    tone: 'attention',
    pill: true,
    active: reduced ? 0 : 0.4 + 0.6 * waveEnv,
    alpha: intro,
  });
  drawLabel(ctx, `${N} tokens`, 964, 176, {
    size: 20,
    weight: 700,
    tone: 'text',
    align: 'right',
    alpha: intro,
  });

  const stripX = 96;
  const stripY = 196;
  const stripW = 868;
  const stripH = 46;
  panel(ctx, {
    x: stripX,
    y: stripY,
    w: stripW,
    h: stripH,
    radius: 12,
    fill: withAlpha(COLORS.panel, 0.7),
    stroke: COLORS.line,
    alpha: intro,
  });
  const gap = 2;
  const innerW = stripW - 16;
  const stripCellW = N > 0 ? (innerW - gap * (N - 1)) / N : 0;
  for (let j = 0; j < N; j += 1) {
    const id = data.sequence[j] ?? '';
    const tone = tokenTone(tokenKind(id));
    panel(ctx, {
      x: stripX + 8 + j * (stripCellW + gap),
      y: stripY + 9,
      w: Math.max(2, stripCellW),
      h: 28,
      radius: 4,
      fill: withAlpha(toneColor(tone), 0.55),
      stroke: withAlpha(toneColor(tone), 0.85),
      lineWidth: 1,
      alpha: intro,
    });
  }

  let filledCount = 0;
  for (let layer = 0; layer < layers; layer += 1) {
    for (let token = 0; token < N; token += 1) {
      if (t >= waveStart + layer * layerSpan + (token / N) * layerSpan) filledCount += 1;
    }
  }
  filledCount = Math.min(filledCount, totalCells);

  let activeLayer: number | null = null;
  const bandX = 260;
  const bandW = 640;
  const bandY0 = 280;
  const bandH = 54;
  const bandGap = 12;
  const bandBottom = bandY0 + layers * bandH + (layers - 1) * bandGap;
  for (let layer = 0; layer < layers; layer += 1) {
    const layerStart = waveStart + layer * layerSpan;
    const activeWin = windowEnvelope(
      t,
      layerStart,
      layerStart + layerSpan,
      Math.min(0.18, layerSpan * 0.25),
    );
    if (activeWin > 0) activeLayer = layer;
    const y = bandY0 + layer * (bandH + bandGap);
    panel(ctx, {
      x: bandX,
      y,
      w: bandW,
      h: bandH,
      radius: 12,
      fill: mixHex(COLORS.panel, COLORS.panel2, 0.4 + 0.6 * activeWin),
      stroke: mixHex(COLORS.line, COLORS.attention, 0.2 + 0.7 * activeWin),
      lineWidth: 1.5 + activeWin,
      glow: 10 * activeWin,
      alpha: intro,
    });
    drawLabel(ctx, `L${layer + 1}`, bandX - 16, y + bandH / 2, {
      size: 20,
      weight: 700,
      color: mixHex(COLORS.textDim, COLORS.attention, activeWin),
      align: 'right',
      alpha: intro,
    });
    const tickX0 = bandX + 14;
    const tickAreaW = bandW - 28;
    const tickGap = 2;
    const tickW = (tickAreaW - tickGap * (N - 1)) / N;
    for (let token = 0; token < N; token += 1) {
      const id = data.sequence[token] ?? '';
      const tone = tokenTone(tokenKind(id));
      const filled = t >= waveStart + layer * layerSpan + (token / N) * layerSpan;
      panel(ctx, {
        x: tickX0 + token * (tickW + tickGap),
        y: y + 15,
        w: Math.max(1.5, tickW),
        h: bandH - 30,
        radius: 3,
        fill: withAlpha(toneColor(tone), filled ? 0.9 : 0.22),
        stroke: withAlpha(toneColor(tone), filled ? 0.8 : 0.3),
        lineWidth: 1,
        alpha: intro,
      });
    }
  }
  if (!reduced && waveSpan > 0 && t >= waveStart && t <= waveStart + waveSpan) {
    const wp = clamp01((t - waveStart) / waveSpan);
    const wy = lerp(bandY0, bandBottom, wp);
    const env = windowEnvelope(t, waveStart, waveStart + waveSpan, 0.25);
    ctx.save();
    ctx.globalAlpha = env;
    const bandGrad = ctx.createLinearGradient(0, wy - 6, 0, wy + 6);
    bandGrad.addColorStop(0, withAlpha(COLORS.attention, 0));
    bandGrad.addColorStop(0.5, withAlpha(COLORS.attention, 0.4));
    bandGrad.addColorStop(1, withAlpha(COLORS.attention, 0));
    ctx.fillStyle = bandGrad;
    ctx.fillRect(bandX - 8, wy - 12, bandW + 16, 24);
    ctx.strokeStyle = withAlpha(COLORS.attention, 0.85);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(bandX - 8, wy);
    ctx.lineTo(bandX + bandW + 8, wy);
    ctx.stroke();
    ctx.restore();
  }

  block(ctx, {
    x: 260,
    y: 690,
    w: 200,
    h: 48,
    label: '并行 1 次',
    tone: 'attention',
    active: 0.75 * waveEnv,
    labelSize: 22,
    radius: 10,
    alpha: intro,
  });
  block(ctx, {
    x: 500,
    y: 690,
    w: 200,
    h: 48,
    label: `串行 ${N} 次`,
    tone: 'neutral',
    labelSize: 22,
    radius: 10,
    alpha: intro,
  });

  const kvPanelX = 1000;
  const kvPanelY = 240;
  const kvPanelW = 480;
  const kvPanelH = 520;
  panel(ctx, {
    x: kvPanelX,
    y: kvPanelY,
    w: kvPanelW,
    h: kvPanelH,
    radius: 16,
    fill: withAlpha(COLORS.panel, 0.7),
    stroke: withAlpha(COLORS.image, 0.3),
    alpha: intro,
  });
  drawLabel(ctx, 'KV Cache', kvPanelX + 22, kvPanelY + 30, {
    size: 24,
    weight: 700,
    tone: 'text',
    alpha: intro,
  });
  drawLabel(ctx, `${layers} 层 × ${N} = ${kvCells} 格`, kvPanelX + 22, kvPanelY + 62, {
    size: 18,
    weight: 600,
    tone: 'neutral',
    alpha: intro,
  });
  const kvGapX = 2;
  const kvCellW = 11;
  const kvCellH = 30;
  const kvGapY = 6;
  const kvGridW = N * kvCellW + Math.max(0, N - 1) * kvGapX;
  const kvX = kvPanelX + 80;
  const kvY = kvPanelY + 110;
  const seqTones: Tone[] = [];
  for (let c = 0; c < N; c += 1) seqTones.push(tokenToneOfId(data.sequence[c] ?? ''));
  cacheGrid(ctx, {
    x: kvX,
    y: kvY,
    rows: layers,
    cols: N,
    cellW: kvCellW,
    cellH: kvCellH,
    gapX: kvGapX,
    gapY: kvGapY,
    fill: totalCells > 0 ? filledCount / totalCells : 1,
    fillOrder: 'row',
    colTones: seqTones,
    defaultTone: 'neutral',
    highlightRow: activeLayer,
    rowLabels: layerLabels(layers),
    labelSize: 16,
    labelTone: 'neutral',
    alpha: intro,
  });
  const kvCenter = kvX + kvGridW / 2;
  const done = filledCount >= totalCells;
  drawLabel(ctx, `KV ${Math.min(filledCount, kvCells)} / ${kvCells}`, kvCenter, 606, {
    size: 40,
    weight: 700,
    align: 'center',
    color: done ? COLORS.image : COLORS.text,
    alpha: intro,
    maxWidth: 440,
  });
  drawLabel(ctx, `${N} tokens`, kvCenter, 648, {
    size: 20,
    weight: 600,
    tone: 'neutral',
    align: 'center',
    alpha: intro,
    maxWidth: 440,
  });
  const cachedA = fadeIn(t, 10.0, 0.6);
  if (cachedA > 0) {
    drawLabel(ctx, '已缓存 · 解码复用', kvCenter, 684, {
      size: 20,
      weight: 700,
      tone: 'image',
      align: 'center',
      alpha: cachedA,
      maxWidth: 440,
    });
  }
  const legendItems: Array<{ label: string; tone: Tone; x: number }> = [
    { label: '模板', tone: 'neutral', x: 1052 },
    { label: '文本', tone: 'text', x: 1144 },
    { label: '图像', tone: 'image', x: 1236 },
  ];
  for (const item of legendItems) {
    panel(ctx, {
      x: item.x,
      y: 716,
      w: 12,
      h: 12,
      radius: 3,
      fill: withAlpha(toneColor(item.tone), 0.85),
      stroke: withAlpha(toneColor(item.tone), 0.95),
      lineWidth: 1,
      alpha: intro,
    });
    drawLabel(ctx, item.label, item.x + 18, 722, {
      size: 18,
      weight: 600,
      tone: 'neutral',
      alpha: intro,
    });
  }
}

// ---------------------------------------------------------------------------
// 06 decode · 自回归解码
// ---------------------------------------------------------------------------

function decodePhase(off: number, D: DecodeData): 'a' | 'b' | 'c' | 'd' | 'e' {
  if (off < D.subBeats.b) return 'a';
  if (off < D.subBeats.c) return 'b';
  if (off < D.subBeats.d) return 'c';
  if (off < D.subBeats.e) return 'd';
  return 'e';
}

interface SlotAnchor {
  point: Point;
  centerX: number;
  centerY: number;
  radius: number;
  kind: 'input' | 'output';
}

function drawDecode(
  ctx: CanvasRenderingContext2D,
  data: AnimationData,
  t: number,
  reduced: boolean,
): void {
  const D = data.decode;
  const layers = Math.max(1, Math.floor(data.prefill.layers));
  const N = data.prefill.tokens > 0 ? Math.floor(data.prefill.tokens) : data.sequence.length;
  const m = Math.max(0, Math.floor(D.steps));
  const stepSpan = D.stepSpan > 0 ? D.stepSpan : 1.75;
  const terminalFrom = D.terminalFrom > 0 ? D.terminalFrom : D.start + m * stepSpan;
  type Phase = 'pre' | 'a' | 'b' | 'c' | 'd' | 'e';
  let mode: 'intro' | 'step' | 'terminal' = 'intro';
  let step = 0;
  let off = 0;
  let phase: Phase = 'pre';
  let generated = 0;
  let attentionProgress = 0;
  if (t >= terminalFrom) {
    mode = 'terminal';
    step = m;
    off = D.subBeats.end;
    phase = 'e';
    generated = m;
    attentionProgress = 1;
  } else if (t >= D.start) {
    mode = 'step';
    step = Math.min(m, Math.floor((t - D.start) / stepSpan) + 1);
    off = t - (D.start + (step - 1) * stepSpan);
    phase = decodePhase(off, D);
    generated = phase === 'd' || phase === 'e' ? step : step - 1;
    attentionProgress =
      phase === 'a'
        ? 0
        : phase === 'b'
          ? easeOutCubic(clamp01((off - D.subBeats.b) / Math.max(0.001, D.subBeats.c - D.subBeats.b)))
          : 1;
  }
  generated = Math.max(0, Math.min(m, generated));
  const kvCount = Math.min(D.kvFinal, D.kvAfterPrefill + generated * D.kvPerStep);

  const rowAvailX = 100;
  const rowAvailW = 950;
  const sequenceCount = Math.max(1, data.sequence.length || N);
  const inGap = 3;
  const inW = clamp(
    Math.floor((rowAvailW - inGap * (sequenceCount - 1)) / sequenceCount),
    12,
    36,
  );
  const inTotalW = sequenceCount * inW + Math.max(0, sequenceCount - 1) * inGap;
  const inX0 = rowAvailX + (rowAvailW - inTotalW) / 2;
  const inY = 186;
  const inH = 34;
  const outGap = 6;
  const outCount = Math.max(1, m);
  const outW = clamp(Math.floor((rowAvailW - outGap * (outCount - 1)) / outCount), 44, 76);
  const outTotalW = m * outW + Math.max(0, m - 1) * outGap;
  const outX0 = rowAvailX + (rowAvailW - outTotalW) / 2;
  const outY = 338;
  const outH = 56;

  drawLabel(ctx, `输入 · ${N} tokens`, 100, 166, {
    size: 20,
    weight: 600,
    tone: 'neutral',
  });
  drawLabel(ctx, `输出 ${generated} / ${m}`, 1050, 166, {
    size: 20,
    weight: 600,
    tone: 'output',
    align: 'right',
  });
  for (let j = 0; j < sequenceCount; j += 1) {
    const id = data.sequence[j] ?? '';
    const tone = tokenTone(tokenKind(id));
    const x = inX0 + j * (inW + inGap);
    panel(ctx, {
      x,
      y: inY,
      w: inW,
      h: inH,
      radius: 5,
      fill: withAlpha(toneColor(tone), 0.5),
      stroke: withAlpha(toneColor(tone), 0.85),
      lineWidth: 1,
    });
    if (id.length > 0) {
      drawLabel(ctx, id, x + inW / 2, inY + inH / 2, {
        size: 16,
        weight: 600,
        color: COLORS.text,
        align: 'center',
      });
    }
  }
  for (let k = 0; k < m; k += 1) {
    const x = outX0 + k * (outW + outGap);
    const token = data.outputTokens[k];
    if (k < generated && token) {
      const isNew = mode === 'step' && k === step - 1 && (phase === 'd' || phase === 'e');
      const active = isNew && !reduced ? 1 : 0;
      tokenChip(ctx, {
        x,
        y: outY,
        w: outW,
        h: outH,
        label: shortLabel(token.text, 6),
        sub: outputId(token.id),
        tone: 'output',
        active,
        labelSize: outW >= 64 ? 24 : 22,
        subSize: 16,
        radius: 12,
      });
    } else if (mode === 'step' && k === step - 1 && (phase === 'a' || phase === 'b' || phase === 'c')) {
      const tone = phase === 'c' ? COLORS.output : COLORS.attention;
      panel(ctx, {
        x,
        y: outY,
        w: outW,
        h: outH,
        radius: 12,
        fill: withAlpha(tone, 0.06),
        stroke: withAlpha(tone, 0.75),
        lineWidth: 1.5,
        dashed: phase !== 'c',
      });
    } else {
      panel(ctx, {
        x,
        y: outY,
        w: outW,
        h: outH,
        radius: 12,
        fill: withAlpha(COLORS.panel, 0.3),
        stroke: withAlpha(COLORS.output, 0.28),
        lineWidth: 1,
        dashed: true,
      });
    }
  }

  const row: AttentionStep | undefined = step >= 1 ? data.attention[step - 1] : undefined;
  let queryId = 'S02';
  if (row && row.query) queryId = row.query;
  let queryDisplay = 'S02';
  if (queryId !== 'S02') {
    const text = outputTokenText(data, queryId);
    queryDisplay = text !== null ? `${outputId(queryId)}「${shortLabel(text, 6)}」` : shortLabel(queryId, 8);
  }
  const showPred =
    step >= 1 && (mode === 'terminal' || phase === 'c' || phase === 'd' || phase === 'e');
  let predDisplay = showPred ? '预测中' : '预测待定';
  if (showPred) {
    const predToken = data.outputTokens[step - 1];
    predDisplay = predToken
      ? `预测 ${outputId(predToken.id)}「${shortLabel(predToken.text, 6)}」`
      : '预测中';
  }
  const queryActive = mode === 'step' && (phase === 'a' || phase === 'b') ? 0.85 : 0;
  const predActive = mode === 'step' && (phase === 'c' || phase === 'd') ? 0.85 : 0;

  const resolveInputSlot = (id: string): SlotAnchor | null => {
    const idx = data.sequence.indexOf(id);
    if (idx < 0) return null;
    const cx = inX0 + idx * (inW + inGap) + inW / 2;
    return {
      point: { x: cx, y: inY + inH },
      centerX: cx,
      centerY: inY + inH / 2,
      radius: inH / 2 + 12,
      kind: 'input',
    };
  };
  const resolveOutputSlot = (id: string): SlotAnchor | null => {
    const idx = data.outputTokens.findIndex((token) => token.id === id);
    if (idx < 0) return null;
    const cx = outX0 + idx * (outW + outGap) + outW / 2;
    return {
      point: { x: cx, y: outY },
      centerX: cx,
      centerY: outY + outH / 2,
      radius: outH / 2 + 10,
      kind: 'output',
    };
  };
  const resolveSlot = (id: string): SlotAnchor | null => resolveInputSlot(id) ?? resolveOutputSlot(id);

  if (step >= 1 && row && attentionProgress > 0) {
    const querySlot = resolveSlot(queryId);
    const queryPoint: Point = querySlot
      ? querySlot.point
      : { x: inX0 + inTotalW - inW / 2, y: inY + inH };
    for (let idx = 0; idx < row.targets.length; idx += 1) {
      const target = row.targets[idx];
      if (!target) continue;
      const targetSlot = resolveSlot(target.id);
      if (!targetSlot) continue;
      const weight = clamp01(target.weight);
      if (target.id === queryId) {
        ring(ctx, {
          cx: targetSlot.centerX,
          cy: targetSlot.centerY,
          radius: targetSlot.radius,
          weight,
          tone: 'attention',
          progress: attentionProgress,
          glow: 8,
        });
        if (attentionProgress > 0.3) {
          drawLabel(ctx, weightText(target.weight), targetSlot.centerX, targetSlot.centerY - targetSlot.radius - 12, {
            size: 18,
            weight: 700,
            tone: 'attention',
            align: 'center',
            alpha: clamp01((attentionProgress - 0.3) / 0.3),
            maxWidth: 120,
          });
        }
        continue;
      }
      const from = querySlot ? querySlot.point : queryPoint;
      const to = targetSlot.point;
      const bothInput = querySlot?.kind === 'input' && targetSlot.kind === 'input';
      const bothOutput = querySlot?.kind === 'output' && targetSlot.kind === 'output';
      const bow = bothInput ? 56 : bothOutput ? -50 : 0;
      arc(ctx, {
        from,
        to,
        bow,
        tone: 'attention',
        weight,
        progress: attentionProgress,
        glow: 8,
        label: attentionProgress > 0.35 ? weightText(target.weight) : undefined,
        labelTone: 'attention',
        labelSize: 18,
        labelOffset: idx % 2 === 0 ? 12 : 20,
      });
    }
  }

  block(ctx, {
    x: 100,
    y: 452,
    w: 400,
    h: 56,
    label: `输入 ${queryDisplay}`,
    tone: 'text',
    active: queryActive,
    labelSize: 22,
    radius: 12,
  });
  block(ctx, {
    x: 560,
    y: 452,
    w: 420,
    h: 56,
    label: predDisplay,
    tone: 'output',
    active: predActive,
    labelSize: 22,
    radius: 12,
  });
  flowArrow(ctx, {
    points: [
      { x: 504, y: 480 },
      { x: 556, y: 480 },
    ],
    tone: 'attention',
    width: 2.4,
    progress: fadeIn(t, 0.3, 0.4),
    arrowSize: 10,
  });

  drawLabel(ctx, `步 ${step} / ${m}`, 100, 572, {
    size: 44,
    weight: 700,
    color: COLORS.text,
  });
  if (t >= terminalFrom) {
    drawLabel(ctx, '解码完成', 380, 572, {
      size: 24,
      weight: 700,
      tone: 'output',
      alpha: fadeIn(t, terminalFrom, 0.4),
    });
  }
  const laneX = 100;
  const laneY = 620;
  const laneW = 440;
  const laneH = 8;
  panel(ctx, {
    x: laneX,
    y: laneY,
    w: laneW,
    h: laneH,
    radius: 4,
    fill: withAlpha(COLORS.line, 0.8),
    stroke: COLORS.lineSoft,
    lineWidth: 1,
  });
  const stepProgress = clamp01((t - D.start) / Math.max(0.001, m * stepSpan));
  if (stepProgress > 0) {
    panel(ctx, {
      x: laneX,
      y: laneY,
      w: Math.max(8, laneW * stepProgress),
      h: laneH,
      radius: 4,
      fill: withAlpha(COLORS.attention, 0.9),
      stroke: 'none',
      lineWidth: 0,
    });
  }
  for (let k = 1; k < m; k += 1) {
    const tx = laneX + (laneW * k) / m;
    ctx.save();
    ctx.strokeStyle = COLORS.bg;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(tx, laneY - 2);
    ctx.lineTo(tx, laneY + laneH + 2);
    ctx.stroke();
    ctx.restore();
  }

  const kvPanelX = 1070;
  const kvPanelY = 170;
  const kvPanelW = 430;
  const kvPanelH = 590;
  panel(ctx, {
    x: kvPanelX,
    y: kvPanelY,
    w: kvPanelW,
    h: kvPanelH,
    radius: 16,
    fill: withAlpha(COLORS.panel, 0.7),
    stroke: withAlpha(COLORS.image, 0.3),
  });
  drawLabel(ctx, 'KV Cache', kvPanelX + 20, kvPanelY + 30, {
    size: 24,
    weight: 700,
    tone: 'text',
  });
  const cols = N + m;
  drawLabel(ctx, `${layers} 层 × ${cols} token`, kvPanelX + 20, kvPanelY + 62, {
    size: 18,
    weight: 600,
    tone: 'neutral',
  });
  const gapX = 2;
  const cellW = clamp(
    Math.floor((370 - gapX * Math.max(0, cols - 1)) / Math.max(1, cols)),
    5,
    16,
  );
  const cellH = 26;
  const gapY = 5;
  const gridX = 1120;
  const gridY = 288;
  const colTones: Tone[] = [];
  for (let c = 0; c < cols; c += 1) {
    if (c < N) colTones.push(tokenToneOfId(data.sequence[c] ?? ''));
    else colTones.push('output');
  }
  const totalGrid = layers * cols;
  const filledCells = Math.min(totalGrid, D.kvAfterPrefill + generated * D.kvPerStep);
  const gridFill = totalGrid > 0 ? clamp01(filledCells / totalGrid) : 0;
  const newCol = generated > 0 ? Math.min(cols - 1, N + generated - 1) : null;
  const newStrength =
    newCol === null ? 0 : mode === 'terminal' || phase === 'd' || phase === 'e' ? 1 : 0.45;
  cacheGrid(ctx, {
    x: gridX,
    y: gridY,
    rows: layers,
    cols,
    cellW,
    cellH,
    gapX,
    gapY,
    fill: gridFill,
    fillOrder: 'column',
    colTones,
    defaultTone: 'neutral',
    newCol,
    newColStrength: newStrength,
    rowLabels: layerLabels(layers),
    labelEvery: 1,
    labelSize: 16,
    labelTone: 'neutral',
  });
  const kvCenter = 1285;
  drawLabel(ctx, `KV ${kvCount} / ${D.kvFinal}`, kvCenter, 520, {
    size: 34,
    weight: 700,
    align: 'center',
    color: generated >= m ? COLORS.image : COLORS.text,
    maxWidth: 400,
  });
  drawLabel(ctx, `每步 +${D.kvPerStep} 格`, kvCenter, 562, {
    size: 18,
    weight: 600,
    tone: 'attention',
    align: 'center',
    maxWidth: 400,
  });
}

// ---------------------------------------------------------------------------
// 07 output · 输出还原
// ---------------------------------------------------------------------------

function questionTokensForCard(data: AnimationData, cardIndex: number): TextToken[] {
  const cards = data.qa;
  if (cards.length <= 1) return data.textTokens;
  const card = cards[cardIndex];
  if (!card) return data.textTokens;
  const question = card.question;
  let bestStart = -1;
  let bestLen = 0;
  let bestMatched = 0;
  for (let start = 0; start < data.textTokens.length; start += 1) {
    let acc = '';
    for (let end = start; end < data.textTokens.length; end += 1) {
      const token = data.textTokens[end];
      if (!token) break;
      acc += token.text;
      if (question.startsWith(acc)) {
        const matched = Array.from(acc).length;
        if (matched > bestMatched) {
          bestMatched = matched;
          bestStart = start;
          bestLen = end - start + 1;
        }
      } else if (acc.length > question.length + 2) {
        break;
      }
    }
  }
  if (bestStart >= 0 && bestLen > 0) return data.textTokens.slice(bestStart, bestStart + bestLen);
  return data.textTokens;
}

function drawQaTokenRow(
  ctx: CanvasRenderingContext2D,
  labels: readonly string[],
  x: number,
  y: number,
  availW: number,
  chipH: number,
  tone: Tone,
  alpha: number,
  t: number,
  startTime: number,
): void {
  const count = labels.length;
  if (count === 0) return;
  const gap = 3;
  const chipW = clamp(Math.floor((availW - gap * (count - 1)) / count), 44, 60);
  for (let i = 0; i < count; i += 1) {
    const appear = easeOutCubic(clamp01((t - (startTime + i * 0.05)) / 0.25));
    if (appear <= 0) continue;
    tokenChip(ctx, {
      x: x + i * (chipW + gap),
      y,
      w: chipW,
      h: chipH,
      label: shortLabel(labels[i] ?? '', 4),
      tone,
      alpha: alpha * appear,
      radius: 8,
      labelSize: chipH >= 40 ? 20 : 18,
    });
  }
}

function drawOutput(ctx: CanvasRenderingContext2D, data: AnimationData, t: number): void {
  const m = data.outputTokens.length;
  const N = data.prefill.tokens > 0 ? Math.floor(data.prefill.tokens) : data.sequence.length;
  const intro = fadeIn(t, 0, 0.6);
  const gap = 8;
  const chipW = m > 0 ? clamp(Math.floor((1400 - gap * (m - 1)) / m), 56, 96) : 56;
  const totalW = m * chipW + Math.max(0, m - 1) * gap;
  const rowX = 800 - totalW / 2;
  const rowY = 196;
  const chipH = 64;
  drawLabel(ctx, '输出 token', 100, 168, {
    size: 20,
    weight: 600,
    tone: 'neutral',
    alpha: intro,
  });
  drawLabel(ctx, `${m} token`, 1500, 168, {
    size: 20,
    weight: 600,
    tone: 'output',
    align: 'right',
    alpha: intro,
  });
  panel(ctx, {
    x: rowX - 14,
    y: rowY - 10,
    w: totalW + 28,
    h: chipH + 20,
    radius: 14,
    fill: withAlpha(COLORS.panel, 0.5),
    stroke: COLORS.line,
    alpha: intro,
  });
  const barY = rowY + chipH + 18;
  panel(ctx, {
    x: rowX,
    y: barY,
    w: totalW,
    h: 8,
    radius: 4,
    fill: withAlpha(COLORS.line, 0.7),
    stroke: 'none',
    lineWidth: 0,
    alpha: intro,
  });
  const assembleStart = 0.4;
  const assembleEnd = 3.0;
  const per = m > 1 ? (assembleEnd - assembleStart) / (m - 1) : 0;
  for (let i = 0; i < m; i += 1) {
    const token = data.outputTokens[i];
    if (!token) continue;
    const x = rowX + i * (chipW + gap);
    const arrive = assembleStart + i * per;
    const p = easeOutCubic(clamp01((t - arrive) / 0.35));
    if (p <= 0) {
      panel(ctx, {
        x,
        y: rowY,
        w: chipW,
        h: chipH,
        radius: 12,
        fill: withAlpha(COLORS.panel, 0.3),
        stroke: withAlpha(COLORS.line, 0.8),
        lineWidth: 1,
        dashed: true,
        alpha: intro * 0.8,
      });
      continue;
    }
    const active = t >= arrive && t < arrive + 1.15 ? clamp01(1 - (t - arrive) / 1.15) : 0;
    ctx.save();
    const midpointX = x + chipW / 2;
    const midpointY = rowY + chipH / 2;
    const scale = lerp(0.86, 1, p);
    ctx.translate(midpointX, midpointY);
    ctx.scale(scale, scale);
    ctx.translate(-midpointX, -midpointY);
    tokenChip(ctx, {
      x,
      y: rowY,
      w: chipW,
      h: chipH,
      label: shortLabel(token.text, 6),
      sub: outputId(token.id),
      tone: 'output',
      alpha: p,
      active,
      labelSize: 24,
      subSize: 16,
      radius: 12,
    });
    ctx.restore();
    panel(ctx, {
      x,
      y: barY,
      w: Math.max(4, chipW * p),
      h: 8,
      radius: 4,
      fill: withAlpha(COLORS.output, 0.85),
      stroke: 'none',
      lineWidth: 0,
      alpha: intro,
    });
  }

  const qa = data.qa;
  const qaCount = qa.length;
  if (qaCount > 0) {
    const areaX = 100;
    const areaW = 1400;
    const qaTop = 318;
    const singleRow = qaCount <= 2;
    const cols = singleRow ? Math.max(1, qaCount) : 2;
    const rows = singleRow ? 1 : Math.min(2, Math.ceil(qaCount / 2));
    const cardGapX = 16;
    const cardGapY = 10;
    const cardW = (areaW - cardGapX * (cols - 1)) / cols;
    const cardH = singleRow ? 164 : Math.floor((272 - cardGapY) / 2);
    const maxCards = cols * rows;
    const pad = singleRow ? 18 : 12;
    const badgeW = singleRow ? 44 : 36;
    const badgeH = singleRow ? 38 : 30;
    const chipH = singleRow ? 44 : 34;
    const qRowOffset = singleRow ? 20 : 10;
    const dividerOffset = singleRow ? 80 : 52;
    const aRowOffset = singleRow ? 98 : 64;
    const badgeSize = singleRow ? 20 : 18;
    const badgeGap = singleRow ? 10 : 8;
    const qaStart = 3.4;
    for (let ci = 0; ci < Math.min(qaCount, maxCards); ci += 1) {
      const card = qa[ci];
      if (!card) continue;
      const col = ci % cols;
      const rowIndex = Math.floor(ci / cols);
      const cardX = areaX + col * (cardW + cardGapX);
      const cardY = qaTop + rowIndex * (cardH + cardGapY);
      const cardAppear = fadeIn(t, qaStart + ci * 0.25, 0.5);
      if (cardAppear <= 0) continue;
      panel(ctx, {
        x: cardX,
        y: cardY,
        w: cardW,
        h: cardH,
        radius: 16,
        fill: withAlpha(COLORS.panel, 0.82),
        stroke: withAlpha(COLORS.context, 0.35),
        alpha: cardAppear,
      });
      const chipX = cardX + pad + badgeW + badgeGap;
      const chipAvailW = cardW - pad * 2 - badgeW - badgeGap;
      const qBadgeY = cardY + qRowOffset;
      panel(ctx, {
        x: cardX + pad,
        y: qBadgeY,
        w: badgeW,
        h: badgeH,
        radius: 8,
        fill: withAlpha(COLORS.context, 0.18),
        stroke: withAlpha(COLORS.context, 0.7),
        lineWidth: 1.5,
        alpha: cardAppear,
      });
      drawLabel(ctx, '问', cardX + pad + badgeW / 2, qBadgeY + badgeH / 2, {
        size: badgeSize,
        weight: 700,
        tone: 'text',
        align: 'center',
        alpha: cardAppear,
      });
      const qTokens = questionTokensForCard(data, ci);
      drawQaTokenRow(
        ctx,
        qTokens.map((token) => token.text),
        chipX,
        qBadgeY + (badgeH - chipH) / 2,
        chipAvailW,
        chipH,
        'text',
        cardAppear,
        t,
        qaStart + 0.4 + ci * 0.25,
      );
      ctx.save();
      ctx.strokeStyle = withAlpha(COLORS.line, 0.9);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(cardX + pad, cardY + dividerOffset);
      ctx.lineTo(cardX + cardW - pad, cardY + dividerOffset);
      ctx.stroke();
      ctx.restore();
      const aBadgeY = cardY + aRowOffset;
      panel(ctx, {
        x: cardX + pad,
        y: aBadgeY,
        w: badgeW,
        h: badgeH,
        radius: 8,
        fill: withAlpha(COLORS.output, 0.14),
        stroke: withAlpha(COLORS.output, 0.7),
        lineWidth: 1.5,
        alpha: cardAppear,
      });
      drawLabel(ctx, '答', cardX + pad + badgeW / 2, aBadgeY + badgeH / 2, {
        size: badgeSize,
        weight: 700,
        tone: 'output',
        align: 'center',
        alpha: cardAppear,
      });
      const answerLabels: string[] = [];
      for (const tokenId of card.tokens) {
        const text = outputTokenText(data, tokenId);
        if (text !== null) answerLabels.push(text);
      }
      drawQaTokenRow(
        ctx,
        answerLabels,
        chipX,
        aBadgeY + (badgeH - chipH) / 2,
        chipAvailW,
        chipH,
        'output',
        cardAppear,
        t,
        qaStart + 1.6 + ci * 0.25,
      );
    }
  }

  const blockY = 660;
  const blockH = 52;
  const blockW = 250;
  const blockGap = 38;
  const reviewItems: Array<{ label: string; tone: Tone }> = [
    { label: `输入 ${N} token`, tone: 'neutral' },
    { label: '预填充 ×1', tone: 'attention' },
    { label: `解码 ×${m}`, tone: 'output' },
    { label: `KV ${data.decode.kvFinal}`, tone: 'image' },
  ];
  const totalBlocksW = reviewItems.length * blockW + (reviewItems.length - 1) * blockGap;
  const bx0 = 800 - totalBlocksW / 2;
  const reviewLabelA = fadeIn(t, 8.8, 0.5);
  if (reviewLabelA > 0) {
    drawLabel(ctx, '复盘', bx0, 642, {
      size: 18,
      weight: 600,
      tone: 'neutral',
      alpha: reviewLabelA,
    });
  }
  reviewItems.forEach((item, index) => {
    const appearStart = 9.2 + index * 0.35;
    const appear = fadeIn(t, appearStart, 0.45);
    if (appear <= 0) return;
    const x = bx0 + index * (blockW + blockGap);
    const active = 0.7 * windowEnvelope(t, appearStart + 0.2, appearStart + 0.8, 0.2);
    block(ctx, {
      x,
      y: blockY,
      w: blockW,
      h: blockH,
      label: item.label,
      tone: item.tone,
      active,
      labelSize: 24,
      radius: 12,
      alpha: appear,
    });
    if (index < reviewItems.length - 1) {
      flowArrow(ctx, {
        points: [
          { x: x + blockW + 6, y: blockY + blockH / 2 },
          { x: x + blockW + blockGap - 6, y: blockY + blockH / 2 },
        ],
        tone: 'neutral',
        width: 2,
        progress: fadeIn(t, 9.5 + index * 0.35, 0.35),
        arrowSize: 10,
      });
    }
  });
}

// ---------------------------------------------------------------------------
// 工厂
// ---------------------------------------------------------------------------

export function createAppGraphRenderer(data: AnimationData): AppGraphRenderer {
  const scenes = data.scenes;

  function resolveScene(options: AppRenderFrameOptions): SceneData | null {
    if (scenes.length === 0) return null;
    if (options.sceneId) {
      const found = scenes.find((scene) => scene.id === options.sceneId);
      if (found) return found;
    }
    const rawIndex = Number.isFinite(options.sceneIndex) ? Math.trunc(options.sceneIndex) : 0;
    const index = clamp(rawIndex, 0, scenes.length - 1);
    return scenes[index] ?? null;
  }

  function drawFrame(ctx: CanvasRenderingContext2D, options: AppRenderFrameOptions): void {
    ctx.save();
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.shadowBlur = 0;
    ctx.shadowColor = 'transparent';
    ctx.setLineDash([]);
    const reduced = Boolean(options.reduced);
    const scene = resolveScene(options);
    if (!scene) {
      ctx.restore();
      return;
    }
    const duration = Number.isFinite(scene.duration) && scene.duration > 0 ? scene.duration : 1;
    const t = Number.isFinite(options.t) ? clamp(options.t, 0, duration) : 0;
    ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);
    drawAppBackground(ctx, t, reduced);
    ctx.save();
    ctx.beginPath();
    ctx.rect(STAGE.x, STAGE.y, STAGE.w, STAGE.h);
    ctx.clip();
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.shadowBlur = 0;
    ctx.shadowColor = 'transparent';
    ctx.setLineDash([]);
    switch (scene.id) {
      case 'input':
        drawInput(ctx, data, t, reduced, options.artCanvas ?? null);
        break;
      case 'tokenize':
        drawTokenize(ctx, data, t);
        break;
      case 'vision':
        drawVision(ctx, data, t, options.artCanvas ?? null);
        break;
      case 'fuse':
        drawFuse(ctx, data, t);
        break;
      case 'prefill':
        drawPrefill(ctx, data, t, reduced);
        break;
      case 'decode':
        drawDecode(ctx, data, t, reduced);
        break;
      case 'output':
        drawOutput(ctx, data, t);
        break;
      default:
        break;
    }
    ctx.restore();
    if (options.showPauseHint) drawAppPauseHint(ctx);
    drawAppChrome(ctx, data, scene, t, reduced);
    ctx.restore();
  }

  function makeLighthouseArtCanvas(): HTMLCanvasElement | null {
    try {
      if (typeof document === 'undefined') return null;
      const canvas = document.createElement('canvas');
      canvas.width = 640;
      canvas.height = 360;
      const artCtx = canvas.getContext('2d');
      if (!artCtx) return null;
      drawLighthouseArt(artCtx, 0, 0, 640, 360, { reveal: 1, reduced: true, t: 0 });
      return canvas;
    } catch {
      return null;
    }
  }

  return { drawFrame, makeLighthouseArtCanvas };
}
