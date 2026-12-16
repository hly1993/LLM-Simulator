// @ts-nocheck
/**
 * 多模态推理动画的 Canvas 渲染器。
 *
 * 迁移自 standalone/llm-process-animation.html 的 [B][C][D] 区间：
 * - 内部保留原 v1 的像素级坐标与绘制逻辑（迁移边界：因此文件以 @ts-nocheck 跳过语义类型检查，
 *   对外导出 interface 与工厂签名保持明确；数据由 @/features/llm-animation/scenario 的类型约束）；
 * - 所有与场景 token 数相关的循环/读数已按动态 AnimationData 参数化（N=输入 token 数、M=输出 token 数），
 *   N=29、M=12 时坐标与 v1 保持一致；
 * - 纯函数绘制：只读入参 data 与 (ctx, sceneId, t, reduced, artCanvas)，不使用随机/墙钟；
 * - artCanvas（640×360）由组件准备：lighthouse 由 makeLighthouseArtCanvas() 生成，src 由组件加载图片后 cover 绘制。
 */
import type { AnimationData, SceneId } from './types';

export interface RenderFrameOptions {
  sceneId: SceneId;
  sceneIndex: number;
  t: number;
  reduced: boolean;
  artCanvas: CanvasImageSource | null;
  showPauseHint?: boolean;
}

export interface AnimationRenderer {
  /** 在已设置为 1600×900 逻辑坐标变换的 ctx 上绘制一帧。 */
  drawFrame(ctx: CanvasRenderingContext2D, options: RenderFrameOptions): void;
  /** 生成 640×360 的程序化月夜灯塔插画画布（用于 01 幕的图片区域与 03 幕的 4×4 切块）。 */
  makeLighthouseArtCanvas(): HTMLCanvasElement | null;
}

export function createAnimationRenderer(data: AnimationData): AnimationRenderer {
  'use strict';
  const DATA = data;
  // 调色板与常量（与 CSS 变量一致；单文件内自持，不引用外部样式）
  const C = Object.freeze({
    voidC: '#060910', bg: '#0a0f1c', panel: '#0e1526', panel2: '#121b30', grid: '#16213a',
    line: '#1e2c4a', lineSoft: '#16223a', text: '#d7e3f4', textDim: '#8598b8', textFaint: '#56657f',
    textToken: '#a98bfa', imageToken: '#7ce38b', attention: '#f5a43c', output: '#46d6e4', risk: '#ff5c57'
  });
  const FONT = '"Cascadia Mono", "JetBrains Mono", "IBM Plex Mono", Consolas, ui-monospace, SFMono-Regular, Menlo, "Noto Sans Mono CJK SC", "Microsoft YaHei", monospace';
  const W = 1600;
  const H = 900;
  const SCENE_COUNT = DATA.scenes.length;
  const SPEEDS = [0.5, 1, 1.5, 2];
  const TWO_PI = Math.PI * 2;
  const pad2 = function (n) { return String(n).padStart(2, '0'); };

  // 统一的 token 索引（输入 29 + 输出 12）
  function buildTokenIndex(data) {
    const map = {};
    data.templateTokens.forEach(function (t) {
      map[t.id] = { id: t.id, type: 'template', position: t.position, text: t.text, label: t.label, short: t.label };
    });
    data.textTokens.forEach(function (t) {
      map[t.id] = { id: t.id, type: 'text', position: t.position, text: t.text, label: t.text, short: '「' + t.text + '」' };
    });
    data.imageTokens.forEach(function (t, k) {
      const p = data.patches[k];
      map[t.id] = { id: t.id, type: 'image', position: t.position, text: t.id, label: p.semantic, short: p.short, patch: t.patch, patchIndex: k };
    });
    data.outputTokens.forEach(function (t) {
      map[t.id] = { id: t.id, type: 'output', position: null, text: t.text, label: t.text, short: '「' + t.text + '」', step: t.step };
    });
    return map;
  }
  const TOKENS = buildTokenIndex(DATA);
  const SEQ_TOKENS = DATA.sequence.map(function (id) { return TOKENS[id]; });
  const TOKEN_BY_SCENE = {};
  DATA.scenes.forEach(function (sc, i) { TOKEN_BY_SCENE[sc.id] = i; });
  const TEXT_COUNT = DATA.textTokens.length;
  const OUTPUT_COUNT = DATA.outputTokens.length;
  const TOKEN_COUNT = DATA.sequence.length;
  const KV_AFTER = DATA.decode.kvAfterPrefill;
  const KV_FINAL = DATA.decode.kvFinal;

  // ===== [B] DRAW UTILS =====
  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0;
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function lerp(a, b, p) { return a + (b - a) * p; }
  function invLerp(a, b, v) { return b === a ? 0 : clamp((v - a) / (b - a), 0, 1); }
  function easeOutCubic(p) { p = clamp(p, 0, 1); const q = 1 - p; return 1 - q * q * q; }
  function easeInCubic(p) { p = clamp(p, 0, 1); return p * p * p; }
  function easeInOutCubic(p) { p = clamp(p, 0, 1); return p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2; }
  function easeOutQuad(p) { p = clamp(p, 0, 1); return 1 - (1 - p) * (1 - p); }
  function easeOutExpo(p) { p = clamp(p, 0, 1); return p >= 1 ? 1 : 1 - Math.pow(2, -10 * p); }
  // 进度窗口：t 在 [a,b) 内线性 0..1
  function win(t, a, b) {
    if (t <= a) return 0;
    if (t >= b) return 1;
    return (t - a) / (b - a);
  }
  // 淡入窗口 [a,a+dur)，之后保持 1
  function fadeIn(t, a, dur) { return easeOutCubic(clamp((t - a) / dur, 0, 1)); }
  // 单次脉冲：在 [a,b] 内 sin(πp)，区间外 0
  function pulseWin(t, a, b) {
    if (t <= a || t >= b) return 0;
    return Math.sin(Math.PI * (t - a) / (b - a));
  }
  function pulseSoft(x) { // 输入 0..1 之外的柔和亮度包络
    const p = clamp(x, 0, 1);
    return Math.sin(Math.PI * p);
  }

  function hexToRgb(hex) {
    let h = String(hex).replace('#', '');
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    const num = parseInt(h, 16);
    return { r: (num >> 16) & 255, g: (num >> 8) & 255, b: num & 255 };
  }
  function withAlpha(hex, a) {
    const c = hexToRgb(hex);
    return 'rgba(' + c.r + ',' + c.g + ',' + c.b + ',' + clamp(a, 0, 1).toFixed(4) + ')';
  }
  function mixHex(hexA, hexB, p) {
    const a = hexToRgb(hexA), b = hexToRgb(hexB), q = clamp(p, 0, 1);
    const r = Math.round(lerp(a.r, b.r, q)), g = Math.round(lerp(a.g, b.g, q)), bl = Math.round(lerp(a.b, b.b, q));
    return 'rgb(' + r + ',' + g + ',' + bl + ')';
  }
  function fontStr(size, weight) { return (weight || 500) + ' ' + size + 'px ' + FONT; }
  function setFont(ctx, size, weight) { ctx.font = fontStr(size, weight); }
  function measure(ctx, str, size, weight) {
    ctx.save();
    setFont(ctx, size, weight || 500);
    const w = ctx.measureText(str).width;
    ctx.restore();
    return w;
  }
  // 若超宽则等比缩小字号（不低于 minSize），返回最终字号
  function fittedSize(ctx, str, size, weight, maxWidth, minSize) {
    const ms = minSize || 10;
    let s = size;
    ctx.save();
    while (s > ms) {
      setFont(ctx, s, weight || 500);
      if (ctx.measureText(str).width <= maxWidth) break;
      s -= 0.5;
    }
    ctx.restore();
    return s;
  }
  function text(ctx, str, x, y, o) {
    const opts = o || {};
    ctx.save();
    setFont(ctx, opts.size || 18, opts.weight || 500);
    ctx.fillStyle = opts.color || C.text;
    ctx.textAlign = opts.align || 'left';
    ctx.textBaseline = opts.baseline || 'alphabetic';
    if (opts.alpha !== undefined && opts.alpha !== null) {
      ctx.globalAlpha = ctx.globalAlpha * clamp(opts.alpha, 0, 1);
    }
    if (opts.shadow) {
      ctx.shadowColor = opts.shadow;
      ctx.shadowBlur = opts.shadowBlur || 14;
    }
    ctx.fillText(str, x, y);
    ctx.restore();
  }
  // 带字距文字（返回总宽）
  function spacedWidth(ctx, str, spacing) {
    ctx.save();
    let w = 0;
    for (const ch of str) w += ctx.measureText(ch).width + spacing;
    ctx.restore();
    return w - spacing;
  }
  function drawSpaced(ctx, str, x, y, spacing, o) {
    const opts = o || {};
    ctx.save();
    setFont(ctx, opts.size || 18, opts.weight || 500);
    ctx.fillStyle = opts.color || C.text;
    ctx.textBaseline = opts.baseline || 'alphabetic';
    ctx.textAlign = 'left';
    const total = spacedWidth(ctx, str, spacing);
    let cx = x;
    if ((opts.align || 'left') === 'right') cx = x - total;
    else if (opts.align === 'center') cx = x - total / 2;
    if (opts.alpha !== undefined) ctx.globalAlpha = ctx.globalAlpha * clamp(opts.alpha, 0, 1);
    for (const ch of str) {
      ctx.fillText(ch, cx, y);
      cx += ctx.measureText(ch).width + spacing;
    }
    ctx.restore();
    return total;
  }
  function roundRectPath(ctx, x, y, w, h, r) {
    const rr = Math.max(0, Math.min(r || 0, Math.abs(w) / 2, Math.abs(h) / 2));
    ctx.beginPath();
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
  function roundRect(ctx, x, y, w, h, r) { roundRectPath(ctx, x, y, w, h, r); }
  function fillRound(ctx, x, y, w, h, r, fill, stroke, lw) {
    roundRectPath(ctx, x, y, w, h, r);
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw || 1; ctx.stroke(); }
  }
  function drawGlow(ctx, x, y, r, color, alpha) {
    if (alpha <= 0 || r <= 0) return;
    ctx.save();
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, withAlpha(color, alpha));
    g.addColorStop(0.45, withAlpha(color, alpha * 0.42));
    g.addColorStop(1, withAlpha(color, 0));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TWO_PI);
    ctx.fill();
    ctx.restore();
  }
  function drawCornerBrackets(ctx, x, y, w, h, color, size, lw) {
    const s = size || 12;
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = lw || 2;
    ctx.lineCap = 'butt';
    ctx.beginPath();
    ctx.moveTo(x, y + s); ctx.lineTo(x, y); ctx.lineTo(x + s, y);
    ctx.moveTo(x + w - s, y); ctx.lineTo(x + w, y); ctx.lineTo(x + w, y + s);
    ctx.moveTo(x + w, y + h - s); ctx.lineTo(x + w, y + h); ctx.lineTo(x + w - s, y + h);
    ctx.moveTo(x + s, y + h); ctx.lineTo(x, y + h); ctx.lineTo(x, y + h - s);
    ctx.stroke();
    ctx.restore();
  }
  function typeStyle(type) {
    switch (type) {
      case 'template': return { fill: C.panel2, stroke: withAlpha(C.textDim, 0.9), idColor: C.text, glow: C.textDim };
      case 'text': return { fill: withAlpha(C.textToken, 0.16), stroke: withAlpha(C.textToken, 0.75), idColor: C.textToken, glow: C.textToken };
      case 'image': return { fill: withAlpha(C.imageToken, 0.14), stroke: withAlpha(C.imageToken, 0.7), idColor: C.imageToken, glow: C.imageToken };
      case 'output': return { fill: withAlpha(C.output, 0.12), stroke: C.output, idColor: C.output, glow: C.output };
      default: return { fill: C.panel, stroke: C.line, idColor: C.text, glow: C.text };
    }
  }
  function tokenIdColor(type) {
    if (type === 'template') return C.text;
    if (type === 'text') return C.textToken;
    if (type === 'image') return C.imageToken;
    if (type === 'output') return C.output;
    return C.text;
  }
  // 输出 token 的画布显示形式：字母 O 与数字 0 在等宽字体中易混，统一在 O 后加间隔点显示为 O·01
  // 仅影响画布文案；规范 JSON、ARIA 摘要与调试句柄数据仍为 O01–O12。
  function outId(k) { return 'O·' + pad2(k); }
  function outDisplay(id) {
    const s = String(id);
    return s.charAt(0) === 'O' ? 'O·' + s.slice(1) : s;
  }
  // 通用 token 槽：type ∈ template|text|image|output；state ∈ filled|empty|preview|active
  function drawTypeToken(ctx, x, y, w, h, id, type, state, opts) {
    const o = opts || {};
    const st = typeStyle(type);
    const stt = state || 'filled';
    ctx.save();
    if (stt === 'empty') {
      roundRectPath(ctx, x, y, w, h, o.radius !== undefined ? o.radius : 3);
      ctx.fillStyle = o.emptyFill || 'rgba(12,19,34,0.35)';
      ctx.fill();
      ctx.setLineDash([4, 3]);
      ctx.strokeStyle = o.emptyStroke || 'rgba(86,101,127,0.42)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.restore();
      return;
    }
    if (stt === 'preview') {
      roundRectPath(ctx, x, y, w, h, o.radius !== undefined ? o.radius : 3);
      ctx.fillStyle = o.previewFill || withAlpha(st.glow, 0.06);
      ctx.fill();
      ctx.setLineDash([5, 3]);
      ctx.strokeStyle = o.previewStroke || st.glow;
      ctx.lineWidth = o.lineWidth || 1.5;
      ctx.stroke();
      ctx.restore();
      return;
    }
    roundRectPath(ctx, x, y, w, h, o.radius !== undefined ? o.radius : 3);
    ctx.fillStyle = st.fill;
    ctx.fill();
    if (stt === 'active') {
      ctx.strokeStyle = C.attention;
      ctx.lineWidth = 2;
      ctx.stroke();
    } else {
      ctx.strokeStyle = st.stroke;
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    if (id) {
      const fs = o.idSize || 18;
      setFont(ctx, fs, 600);
      ctx.fillStyle = st.idColor;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';
      ctx.fillText(id, x + w / 2, y + h / 2 + 6.5);
    }
    ctx.restore();
  }

  // ===== [C] ILLUSTRATION =====
  // 程序化“月夜灯塔”插画：drawLighthouse(ctx,x,y,w,h,reveal,opts)
  // opts = { reduced:boolean, beamAngle?:number, t?:number }
  const ART = (function () {
    const rngStars = mulberry32(0x51A7E1);
    const stars = [];
    let guard = 0;
    while (stars.length < 36 && guard < 400) {
      guard++;
      const u = rngStars();
      const v = rngStars() * 0.58;
      const dx = (u - 0.80) * 16, dy = (v - 0.20) * 9; // 以 16:9 比例度量，避开满月
      if (Math.sqrt(dx * dx + dy * dy) < 1.25) continue;
      stars.push({
        u: u, v: v,
        r: 0.8 + rngStars() * 1.3,
        a: 0.16 + rngStars() * 0.34,
        ph: rngStars() * TWO_PI,
        sp: 1.1 + rngStars() * 1.5
      });
    }
    const rngWaves = mulberry32(0x0CEA11);
    const waves = [];
    for (let i = 0; i < 18; i++) {
      waves.push({ u: rngWaves() * 0.9 + 0.02, v: 0.66 + rngWaves() * 0.29, len: 0.03 + rngWaves() * 0.07, ph: rngWaves() * TWO_PI, a: 0.22 + rngWaves() * 0.2 });
    }
    const rngFoam = mulberry32(0x0F0A3D);
    const foam = [];
    for (let i = 0; i < 6; i++) {
      foam.push({ u: 0.12 + i * 0.075 + rngFoam() * 0.03, v: 0.80 + rngFoam() * 0.09, len: 0.025 + rngFoam() * 0.03, ph: rngFoam() * TWO_PI });
    }
    const rngCloud = mulberry32(0xC10D51);
    const cloudBits = [];
    [0.18, 0.44, 0.58].forEach(function (cu, ci) {
      const cv = [0.20, 0.14, 0.22][ci];
      const cw = [0.26, 0.34, 0.22][ci];
      for (let k = 0; k < 3; k++) {
        cloudBits.push({
          u: cu + (rngCloud() - 0.5) * cw * 0.55,
          v: cv + (rngCloud() - 0.5) * 0.035,
          rx: cw * (0.34 + rngCloud() * 0.22),
          ry: 0.018 + rngCloud() * 0.012
        });
      }
    });
    return { stars: stars, waves: waves, foam: foam, cloudBits: cloudBits };
  })();
  const BEAM_BASE_ANGLE = Math.atan2((0.47 - 0.385) * 9, (1.0 - 0.37) * 16); // 指向 (1.0, 0.47) 的基线角
  function beamBaseAngle() { return BEAM_BASE_ANGLE; }
  function lighthouseBeamAngle(t, reduced) {
    if (reduced || t < 7) return BEAM_BASE_ANGLE;
    return BEAM_BASE_ANGLE + (6 * Math.PI / 180) * Math.sin(0.9 * (t - 7.0));
  }

  function drawLighthouse(ctx, x, y, w, h, reveal, opts) {
    const o = opts || {};
    const rev = clamp(reveal === undefined ? 1 : reveal, 0, 1);
    const reduced = !!o.reduced;
    const tt = (o.t === undefined || o.t === null) ? 0 : o.t;
    const beamAngle = (typeof o.beamAngle === 'number') ? o.beamAngle : BEAM_BASE_ANGLE;
    const U = function (u) { return x + u * w; };
    const V = function (v) { return y + v * h; };
    const seg = function (a, b) { return easeOutCubic(clamp((rev - a) / (b - a), 0, 1)); };

    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    ctx.clip();

    // 1. 夜空 + 星（0–0.14）
    const skyA = easeOutCubic(clamp(rev / 0.14, 0, 1));
    if (skyA > 0) {
      ctx.save();
      ctx.globalAlpha = skyA;
      const gSky = ctx.createLinearGradient(x, y, x, V(0.62));
      gSky.addColorStop(0, '#060910');
      gSky.addColorStop(0.62, '#0b1730');
      gSky.addColorStop(1, '#10233f');
      ctx.fillStyle = gSky;
      ctx.fillRect(x, y, w, 0.62 * h);
      // 星点
      const scale = w / 640;
      ART.stars.forEach(function (st) {
        const tw = reduced ? 1 : (1 + 0.25 * Math.sin(2.1 * tt + st.ph + st.u * 9));
        const alpha = clamp(st.a * tw, 0, 1);
        ctx.fillStyle = withAlpha('#d7e3f4', alpha);
        ctx.beginPath();
        ctx.arc(U(st.u), V(st.v), st.r * scale, 0, TWO_PI);
        ctx.fill();
      });
      ctx.restore();
    }

    // 远云（随夜空出现）
    if (skyA > 0) {
      ctx.save();
      ctx.globalAlpha = skyA;
      ctx.fillStyle = 'rgba(26,42,72,0.55)';
      ART.cloudBits.forEach(function (c) {
        ctx.beginPath();
        ctx.ellipse(U(c.u), V(c.v), c.rx * w, c.ry * h, 0, 0, TWO_PI);
        ctx.fill();
      });
      ctx.restore();
    }

    // 2. 满月 + 月晕（0.14–0.34）
    const moonA = seg(0.14, 0.34);
    if (moonA > 0) {
      const mx = U(0.80), my = V(0.20), mr = 0.065 * w;
      ctx.save();
      ctx.globalAlpha = moonA;
      const gHalo = ctx.createRadialGradient(mx, my, mr * 0.6, mx, my, mr * 3.2);
      gHalo.addColorStop(0, 'rgba(160,200,255,0.22)');
      gHalo.addColorStop(0.4, 'rgba(160,200,255,0.08)');
      gHalo.addColorStop(1, 'rgba(160,200,255,0)');
      ctx.fillStyle = gHalo;
      ctx.beginPath();
      ctx.arc(mx, my, mr * 3.2, 0, TWO_PI);
      ctx.fill();
      const gMoon = ctx.createRadialGradient(mx - mr * 0.25, my - mr * 0.25, mr * 0.1, mx, my, mr);
      gMoon.addColorStop(0, '#f4f8ff');
      gMoon.addColorStop(1, '#e8f1ff');
      ctx.fillStyle = gMoon;
      ctx.beginPath();
      ctx.arc(mx, my, mr, 0, TWO_PI);
      ctx.fill();
      ctx.strokeStyle = 'rgba(120,150,200,0.25)';
      ctx.lineWidth = Math.max(1, mr * 0.12);
      ctx.beginPath();
      ctx.arc(mx, my, mr * 0.82, -0.05 * Math.PI, 0.62 * Math.PI);
      ctx.stroke();
      ctx.restore();
    }

    // 3. 海面 + 波纹 + 倒影（0.34–0.51）
    const seaA = seg(0.34, 0.51);
    if (seaA > 0) {
      ctx.save();
      ctx.globalAlpha = seaA;
      const gSea = ctx.createLinearGradient(x, V(0.62), x, V(1));
      gSea.addColorStop(0, '#081226');
      gSea.addColorStop(1, '#0b1c38');
      ctx.fillStyle = gSea;
      ctx.fillRect(x, V(0.62), w, 0.38 * h + 1);
      // 海平线
      ctx.strokeStyle = 'rgba(120,160,220,0.35)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x, V(0.62) + 0.5);
      ctx.lineTo(x + w, V(0.62) + 0.5);
      ctx.stroke();
      // 月光倒影（9 段）
      for (let i = 0; i < 9; i++) {
        const vv = 0.645 + i * 0.032;
        const wd = (0.085 - i * 0.006) * w;
        const uu = 0.80 + Math.sin(i * 2.3) * 0.012;
        ctx.fillStyle = 'rgba(200,225,255,' + (0.28 - i * 0.012).toFixed(3) + ')';
        roundRectPath(ctx, U(uu) - wd / 2, V(vv), wd, Math.max(1.2, 0.009 * h), 1);
        ctx.fill();
      }
      // 18 条波纹
      const wavePhase = reduced ? 0 : tt * 0.55;
      ART.waves.forEach(function (wv) {
        const len = wv.len * w;
        const x0 = U(wv.u);
        const y0 = V(wv.v);
        const amp = 0.0028 * h;
        ctx.strokeStyle = 'rgba(70,120,180,' + wv.a.toFixed(3) + ')';
        ctx.lineWidth = Math.max(1, 0.0016 * w);
        ctx.beginPath();
        const segs = 8;
        for (let sIdx = 0; sIdx <= segs; sIdx++) {
          const px = x0 + (len * sIdx) / segs;
          const py = y0 + Math.sin(wavePhase + wv.ph + sIdx * 1.1) * amp;
          if (sIdx === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        }
        ctx.stroke();
      });
      ctx.restore();
    }

    // 4. 礁石 + 浪花（0.51–0.71）
    const reefA = seg(0.51, 0.71);
    if (reefA > 0) {
      const ridge = [
        [0.10, 0.905], [0.135, 0.835], [0.185, 0.858], [0.235, 0.792], [0.285, 0.828],
        [0.325, 0.874], [0.375, 0.812], [0.425, 0.860], [0.485, 0.840], [0.545, 0.878],
        [0.595, 0.858], [0.64, 0.905]
      ];
      ctx.save();
      ctx.globalAlpha = reefA;
      ctx.beginPath();
      ctx.moveTo(U(ridge[0][0]), V(ridge[0][1]));
      for (let i = 1; i < ridge.length; i++) ctx.lineTo(U(ridge[i][0]), V(ridge[i][1]));
      ctx.lineTo(U(0.64), V(1.0));
      ctx.lineTo(U(0.10), V(1.0));
      ctx.closePath();
      ctx.fillStyle = '#0c1526';
      ctx.fill();
      // 朝上月牙边线
      ctx.beginPath();
      ctx.moveTo(U(ridge[0][0]), V(ridge[0][1]));
      for (let i = 1; i < ridge.length; i++) ctx.lineTo(U(ridge[i][0]), V(ridge[i][1]));
      ctx.strokeStyle = '#2b3f60';
      ctx.lineWidth = Math.max(1, 0.0018 * w);
      ctx.lineJoin = 'round';
      ctx.stroke();
      // 浪花短白线
      ART.foam.forEach(function (f) {
        const fl = f.len * w;
        const fx = U(f.u), fy = V(f.v);
        const shimmer = reduced ? 1 : (0.72 + 0.28 * Math.sin(tt * 1.7 + f.ph));
        ctx.strokeStyle = 'rgba(200,225,245,' + (0.45 * shimmer).toFixed(3) + ')';
        ctx.lineWidth = Math.max(1, 0.0022 * w);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(fx, fy);
        ctx.quadraticCurveTo(fx + fl * 0.5, fy - 0.008 * h, fx + fl, fy + 0.002 * h);
        ctx.stroke();
      });
      ctx.restore();
    }

    // 5. 灯塔（0.71–0.94）：基座→塔身→廊台→灯室→塔顶→光晕
    const towerA = seg(0.71, 0.83);
    const galleryA = seg(0.81, 0.86);
    const lampA = seg(0.85, 0.89);
    const roofA = seg(0.89, 0.92);
    const haloA = seg(0.91, 0.94);
    const cx = U(0.37);
    const halfAt = function (v) { return lerp(0.028, 0.048, (v - 0.44) / 0.40) * w; };
    if (towerA > 0) {
      ctx.save();
      // 自下而上生长
      const topV = 0.84 - 0.40 * towerA;
      ctx.beginPath();
      ctx.rect(x, V(topV), w, V(0.84) - V(topV) + 1);
      ctx.clip();
      ctx.beginPath();
      ctx.moveTo(cx - 0.028 * w, V(0.44));
      ctx.lineTo(cx + 0.028 * w, V(0.44));
      ctx.lineTo(cx + 0.048 * w, V(0.84));
      ctx.lineTo(cx - 0.048 * w, V(0.84));
      ctx.closePath();
      const gTower = ctx.createLinearGradient(cx - 0.048 * w, 0, cx + 0.048 * w, 0);
      gTower.addColorStop(0, '#d7e3f4');
      gTower.addColorStop(0.55, '#b8c6dc');
      gTower.addColorStop(1, '#8fa0ba');
      ctx.fillStyle = gTower;
      ctx.fill();
      // 两条深色环带
      ctx.fillStyle = '#3b4a68';
      [[0.56, 0.60], [0.72, 0.76]].forEach(function (band) {
        const v0 = band[0], v1 = band[1];
        ctx.beginPath();
        ctx.moveTo(cx - halfAt(v0), V(v0));
        ctx.lineTo(cx + halfAt(v0), V(v0));
        ctx.lineTo(cx + halfAt(v1), V(v1));
        ctx.lineTo(cx - halfAt(v1), V(v1));
        ctx.closePath();
        ctx.fill();
      });
      // 右侧暗边
      ctx.strokeStyle = 'rgba(6,9,16,0.4)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(cx + 0.028 * w, V(0.44));
      ctx.lineTo(cx + 0.048 * w, V(0.84));
      ctx.stroke();
      ctx.restore();
    }
    if (galleryA > 0) {
      ctx.save();
      ctx.globalAlpha = galleryA;
      ctx.fillStyle = '#5a6b86';
      ctx.fillRect(cx - 0.0425 * w, V(0.44), 0.085 * w, 0.018 * h);
      ctx.strokeStyle = 'rgba(215,227,244,0.5)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(cx - 0.0425 * w, V(0.44) + 0.5);
      ctx.lineTo(cx + 0.0425 * w, V(0.44) + 0.5);
      ctx.stroke();
      ctx.restore();
    }
    if (lampA > 0) {
      ctx.save();
      ctx.globalAlpha = lampA;
      const lx0 = cx - 0.026 * w, lw0 = 0.052 * w;
      const ly0 = V(0.36), lh0 = V(0.44) - ly0;
      ctx.fillStyle = '#f5a43c';
      ctx.fillRect(lx0, ly0, lw0, lh0);
      const gLamp = ctx.createRadialGradient(cx, V(0.395), 0, cx, V(0.395), 0.032 * w);
      gLamp.addColorStop(0, '#ffe0a8');
      gLamp.addColorStop(0.55, 'rgba(255,224,168,0.65)');
      gLamp.addColorStop(1, 'rgba(255,224,168,0)');
      ctx.fillStyle = gLamp;
      ctx.fillRect(lx0, ly0, lw0, lh0);
      ctx.strokeStyle = '#3b4a68';
      ctx.lineWidth = Math.max(1.5, 0.004 * w);
      ctx.beginPath();
      ctx.moveTo(lx0, ly0); ctx.lineTo(lx0, ly0 + lh0);
      ctx.moveTo(lx0 + lw0, ly0); ctx.lineTo(lx0 + lw0, ly0 + lh0);
      ctx.stroke();
      ctx.restore();
    }
    if (roofA > 0) {
      ctx.save();
      ctx.globalAlpha = roofA;
      ctx.fillStyle = '#33415c';
      ctx.beginPath();
      ctx.moveTo(cx - 0.03 * w, V(0.36));
      ctx.lineTo(cx + 0.03 * w, V(0.36));
      ctx.lineTo(cx, V(0.31));
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#8598b8';
      ctx.beginPath();
      ctx.arc(cx, V(0.305), Math.max(1.2, 0.0035 * w), 0, TWO_PI);
      ctx.fill();
      ctx.restore();
    }
    if (haloA > 0) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = haloA;
      drawGlow(ctx, cx, V(0.385), 0.10 * w, '#f5a43c', 0.55);
      ctx.restore();
    }

    // 6. 光束 + 海面光斑 + 前景浪（0.94–1.0）
    const beamA = seg(0.94, 1.0);
    if (beamA > 0) {
      const lx = U(0.37), ly = V(0.385);
      const half = 4 * Math.PI / 180;
      const a1 = beamAngle - half, a2 = beamAngle + half;
      const endX = x + w;
      const len1 = (endX - lx) / Math.cos(a1);
      const len2 = (endX - lx) / Math.cos(a2);
      const ey1 = ly + len1 * Math.sin(a1);
      const ey2 = ly + len2 * Math.sin(a2);
      ctx.save();
      ctx.globalAlpha = beamA;
      // 外层柔光扇
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const outer = 7 * Math.PI / 180;
      const o1 = beamAngle - outer, o2 = beamAngle + outer;
      const oy1 = ly + ((endX - lx) / Math.cos(o1)) * Math.sin(o1);
      const oy2 = ly + ((endX - lx) / Math.cos(o2)) * Math.sin(o2);
      const gOuter = ctx.createLinearGradient(lx, ly, endX, ly + Math.tan(beamAngle) * (endX - lx));
      gOuter.addColorStop(0, 'rgba(245,164,60,0.16)');
      gOuter.addColorStop(0.5, 'rgba(245,164,60,0.07)');
      gOuter.addColorStop(1, 'rgba(245,164,60,0.015)');
      ctx.fillStyle = gOuter;
      ctx.beginPath();
      ctx.moveTo(lx, ly);
      ctx.lineTo(endX, oy1);
      ctx.lineTo(endX, oy2);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      // 主光束
      const gBeam = ctx.createLinearGradient(lx, ly, endX, ly + Math.tan(beamAngle) * (endX - lx));
      gBeam.addColorStop(0, 'rgba(245,164,60,0.42)');
      gBeam.addColorStop(0.45, 'rgba(245,164,60,0.2)');
      gBeam.addColorStop(1, 'rgba(245,164,60,0.03)');
      ctx.fillStyle = gBeam;
      ctx.beginPath();
      ctx.moveTo(lx, ly);
      ctx.lineTo(endX, ey1);
      ctx.lineTo(endX, ey2);
      ctx.closePath();
      ctx.fill();
      // 光束中轴细亮线
      const exM = endX;
      const eyM = ly + (exM - lx) * Math.tan(beamAngle);
      const gCore = ctx.createLinearGradient(lx, ly, exM, eyM);
      gCore.addColorStop(0, 'rgba(255,224,168,0.5)');
      gCore.addColorStop(1, 'rgba(255,224,168,0.04)');
      ctx.strokeStyle = gCore;
      ctx.lineWidth = Math.max(1.2, 0.0022 * w);
      ctx.beginPath();
      ctx.moveTo(lx, ly);
      ctx.lineTo(exM, eyM);
      ctx.stroke();
      ctx.restore();

      // 海面光斑
      ctx.save();
      ctx.globalAlpha = beamA;
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = 'rgba(245,164,60,0.18)';
      ctx.beginPath();
      ctx.ellipse(U(0.70), V(0.69), 0.05 * w, 0.018 * w, 0, 0, TWO_PI);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,224,168,0.10)';
      ctx.beginPath();
      ctx.ellipse(U(0.70), V(0.69), 0.028 * w, 0.009 * w, 0, 0, TWO_PI);
      ctx.fill();
      ctx.restore();

      // 前景深色波浪剪影与浪线
      ctx.save();
      ctx.globalAlpha = beamA;
      ctx.fillStyle = '#07101f';
      const wavePath = function (base, amp, phase) {
        ctx.beginPath();
        ctx.moveTo(x, V(1.0));
        ctx.lineTo(x, V(base));
        const steps = 24;
        for (let i = 0; i <= steps; i++) {
          const u = i / steps;
          const vv = base + Math.sin(u * 7.5 + phase) * amp + Math.sin(u * 15.2 + phase * 1.7) * amp * 0.35;
          ctx.lineTo(U(u), V(vv));
        }
        ctx.lineTo(x + w, V(1.0));
        ctx.closePath();
        ctx.fill();
      };
      wavePath(0.945, 0.012, reduced ? 0.4 : tt * 0.25);
      wavePath(0.972, 0.008, reduced ? 2.0 : tt * 0.25 + 1.6);
      // 4 条浪线
      for (let i = 0; i < 4; i++) {
        const u0 = 0.05 + i * 0.24;
        ctx.strokeStyle = 'rgba(120,160,220,0.30)';
        ctx.lineWidth = Math.max(1, 0.0014 * w);
        ctx.beginPath();
        for (let sIdx = 0; sIdx <= 10; sIdx++) {
          const uu = u0 + (0.16 * sIdx) / 10;
          const vv = 0.955 + Math.sin((reduced ? 0 : tt * 0.4) + i * 1.3 + sIdx * 0.8) * 0.006;
          if (sIdx === 0) ctx.moveTo(U(uu), V(vv)); else ctx.lineTo(U(uu), V(vv));
        }
        ctx.stroke();
      }
      ctx.restore();
    }
    ctx.restore();
  }

  let artCanvasCache = null;
  function makeArtCanvas() {
    const cv = document.createElement('canvas');
    cv.width = 640;
    cv.height = 360;
    const c = cv.getContext('2d');
    drawLighthouse(c, 0, 0, 640, 360, 1, { reduced: true, t: 0 });
    return cv;
  }
  // 背景静态底图（40px 网格 + 边缘径向渐隐 + 暗角），离屏缓存
  let bgCanvasCache = null;
  function makeBackgroundCanvas() {
    const cv = document.createElement('canvas');
    cv.width = W;
    cv.height = H;
    const c = cv.getContext('2d');
    c.fillStyle = C.voidC;
    c.fillRect(0, 0, W, H);
    c.strokeStyle = 'rgba(22,33,58,0.55)';
    c.lineWidth = 1;
    c.beginPath();
    for (let gx = 0; gx <= W; gx += 40) { c.moveTo(gx + 0.5, 0); c.lineTo(gx + 0.5, H); }
    for (let gy = 0; gy <= H; gy += 40) { c.moveTo(0, gy + 0.5); c.lineTo(W, gy + 0.5); }
    c.stroke();
    // 顶部冷光
    const gTop = c.createLinearGradient(0, 0, 0, 260);
    gTop.addColorStop(0, 'rgba(30,58,102,0.22)');
    gTop.addColorStop(1, 'rgba(6,9,16,0)');
    c.fillStyle = gTop;
    c.fillRect(0, 0, W, 260);
    // 网格边缘径向渐隐
    const gFade = c.createRadialGradient(W / 2, H / 2, 240, W / 2, H / 2, 980);
    gFade.addColorStop(0, 'rgba(6,9,16,0)');
    gFade.addColorStop(0.68, 'rgba(6,9,16,0.6)');
    gFade.addColorStop(1, 'rgba(6,9,16,0.94)');
    c.fillStyle = gFade;
    c.fillRect(0, 0, W, H);
    // 暗角
    const gVig = c.createRadialGradient(W / 2, H / 2, 360, W / 2, H / 2, 1010);
    gVig.addColorStop(0, 'rgba(0,0,0,0)');
    gVig.addColorStop(0.72, 'rgba(0,0,0,0.14)');
    gVig.addColorStop(1, 'rgba(0,0,0,0.35)');
    c.fillStyle = gVig;
    c.fillRect(0, 0, W, H);
    return cv;
  }
  const DUST = (function () {
    const rng = mulberry32(0x5EED1A);
    const arr = [];
    for (let i = 0; i < 36; i++) {
      arr.push({
        x: rng() * W, y: rng() * H,
        r: 1 + rng() * 1.4,
        a: 0.10 + rng() * 0.18,
        sp: 3 + rng() * 9,
        ph: rng() * TWO_PI,
        dx: (rng() - 0.5) * 10
      });
    }
    return arr;
  })();


  // ===== [D] SCENE RENDERERS =====
  // 通用：箭头、淡入滑动、分隔符
  function arrowHead(ctx, tipX, tipY, angle, size, color, alpha) {
    ctx.save();
    ctx.translate(tipX, tipY);
    ctx.rotate(angle);
    ctx.fillStyle = color;
    if (alpha !== undefined) ctx.globalAlpha = ctx.globalAlpha * clamp(alpha, 0, 1);
    const s = size || 8;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(-s, -s * 0.42);
    ctx.lineTo(-s * 0.72, 0);
    ctx.lineTo(-s, s * 0.42);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  function quadPoint(p0, c, p1, p) {
    const q = 1 - p;
    return { x: q * q * p0.x + 2 * q * p * c.x + p * p * p1.x, y: q * q * p0.y + 2 * q * p * c.y + p * p * p1.y };
  }
  function drawQuadPartial(ctx, p0, c, p1, p, color, lineWidth, alpha) {
    const pp = clamp(p, 0, 1);
    if (pp <= 0) return;
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = lineWidth;
    ctx.lineCap = 'round';
    if (alpha !== undefined) ctx.globalAlpha = ctx.globalAlpha * clamp(alpha, 0, 1);
    ctx.beginPath();
    ctx.moveTo(p0.x, p0.y);
    const steps = 28;
    for (let i = 1; i <= steps; i++) {
      const pt = quadPoint(p0, c, p1, (pp * i) / steps);
      ctx.lineTo(pt.x, pt.y);
    }
    ctx.stroke();
    ctx.restore();
  }
  // 沿折线取点（按弧长）
  function pathPointAt(points, q) {
    const qq = clamp(q, 0, 1);
    const lens = [];
    let total = 0;
    for (let i = 1; i < points.length; i++) {
      const dx = points[i].x - points[i - 1].x, dy = points[i].y - points[i - 1].y;
      const l = Math.hypot(dx, dy);
      lens.push(l);
      total += l;
    }
    if (total <= 0) return points[0];
    let d = qq * total;
    for (let i = 0; i < lens.length; i++) {
      if (d <= lens[i] || i === lens.length - 1) {
        const f = lens[i] > 0 ? clamp(d / lens[i], 0, 1) : 0;
        return { x: lerp(points[i].x, points[i + 1].x, f), y: lerp(points[i].y, points[i + 1].y, f) };
      }
      d -= lens[i];
    }
    return points[points.length - 1];
  }

  // ---------- 舞台背景（L0：底、网格、星尘、幽灵幕号）----------
  function drawBackground(ctx, scene, t, env) {
    if (!bgCanvasCache) bgCanvasCache = makeBackgroundCanvas();
    ctx.drawImage(bgCanvasCache, 0, 0, W, H);
    const tt = env.reduced ? 0 : t;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < DUST.length; i++) {
      const p = DUST[i];
      let yy = p.y - p.sp * tt;
      yy = ((yy % H) + H) % H;
      const xx = p.x + p.dx * Math.sin(0.35 * tt + p.ph);
      const tw = env.reduced ? 1 : (0.82 + 0.18 * Math.sin(0.9 * tt + p.ph * 1.3));
      ctx.fillStyle = withAlpha('#d7e3f4', p.a * tw);
      ctx.beginPath();
      ctx.arc(xx, yy, p.r, 0, TWO_PI);
      ctx.fill();
    }
    ctx.restore();
    // 幽灵幕号（L1 之下，不遮内容）
    ctx.save();
    setFont(ctx, 240, 800);
    ctx.fillStyle = 'rgba(215,227,244,0.045)';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(pad2(scene.number), 1536, 270);
    ctx.restore();
  }

  // ---------- 舞台 chrome（L2：眉题/标题/徽标/底栏 + L3 扫描线）----------
  function drawStageChrome(ctx, scene, t, env) {
    drawSpaced(ctx, DATA.meta.subtitle, 64, 54, 3, { size: 20, weight: 500, color: C.textDim });
    text(ctx, pad2(scene.number) + ' · ' + scene.title, 64, 104, { size: 44, weight: 700, color: C.text });
    drawSpaced(ctx, 'SCENE ' + pad2(scene.number) + ' / 07', 1536, 54, 2, { size: 20, weight: 500, color: C.textDim, align: 'right' });
    // 示意徽标
    setFont(ctx, 18, 500);
    const badgeW = ctx.measureText(DATA.meta.disclaimerShort).width + 28;
    const bx = 1536 - badgeW;
    fillRound(ctx, bx, 80, badgeW, 32, 3, C.panel, C.line, 1);
    text(ctx, DATA.meta.disclaimerShort, bx + 14, 103, { size: 18, weight: 500, color: C.textDim });
    // 底栏
    ctx.save();
    ctx.strokeStyle = C.lineSoft;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(64, 842.5);
    ctx.lineTo(1536, 842.5);
    ctx.stroke();
    const prog = clamp(scene.duration > 0 ? t / scene.duration : 0, 0, 1);
    const col = (env.reduced && prog >= 1) ? C.output : C.attention;
    if (prog > 0) {
      const hx = 64 + 1472 * prog;
      ctx.strokeStyle = col;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(64, 842.5);
      ctx.lineTo(hx, 842.5);
      ctx.stroke();
      if (prog < 1) {
        drawGlow(ctx, hx, 842.5, 16, col, 0.4);
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.arc(hx, 842.5, 3, 0, TWO_PI);
        ctx.fill();
      }
    }
    ctx.restore();
    text(ctx, DATA.meta.disclaimerLong, 64, 876, { size: 18, weight: 500, color: C.textDim });
    text(ctx, 'SPACE 播放/暂停 · ←/→ 切幕 · R 重播', 1536, 876, { size: 18, weight: 500, color: C.textDim, align: 'right' });
    // L3 氛围扫描线（每 8s 自上而下；reduced 不绘制）
    if (!env.reduced) {
      const sy = ((t % 8) / 8) * H;
      ctx.save();
      const g = ctx.createLinearGradient(0, sy - 12, 0, sy + 12);
      g.addColorStop(0, 'rgba(215,227,244,0)');
      g.addColorStop(0.5, 'rgba(215,227,244,0.03)');
      g.addColorStop(1, 'rgba(215,227,244,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, sy - 12, W, 24);
      ctx.fillStyle = 'rgba(215,227,244,0.06)';
      ctx.fillRect(0, sy, W, 1);
      ctx.restore();
    }
  }

  // ---------- 幕 01 input · 双模态输入（10s）----------
  const S01 = {
    card: { x: 88, y: 220, w: 640, h: 300 },
    frame: { x: 792, y: 176, w: 720, h: 405 },
    capsule: { x: 560, y: 690, w: 480, h: 60 },
    lineL: { p0: { x: 728, y: 370 }, c: { x: 826, y: 520 }, p1: { x: 800, y: 690 } },
    lineR: { p0: { x: 1152, y: 581 }, c: { x: 972, y: 648 }, p1: { x: 800, y: 690 } }
  };
  function renderInput(ctx, t, env) {
    const introA = fadeIn(t, 0.3, 0.7);
    const lift = (1 - introA) * 10;
    // ---- 左：文字输入卡 ----
    const card = S01.card;
    ctx.save();
    ctx.globalAlpha = introA;
    fillRound(ctx, card.x, card.y + lift, card.w, card.h, 3, C.panel, C.line, 1);
    drawCornerBrackets(ctx, card.x, card.y + lift, card.w, card.h, C.textToken, 12, 2);
    // 淡淡的网格线与内框装饰
    ctx.strokeStyle = 'rgba(30,44,74,0.55)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(card.x + 24, card.y + lift + 62);
    ctx.lineTo(card.x + card.w - 24, card.y + lift + 62);
    ctx.stroke();
    text(ctx, '文字输入 · TEXT', 112, 268 + lift, { size: 22, weight: 600, color: C.textToken });
    // 提示词逐字打出（最多 14 字 × 0.14s，1.0–3.0s）
    const promptChars = DATA.promptChars;
    let shown = 0;
    if (t >= 1.0) shown = Math.min(promptChars.length, Math.floor((t - 1.0) / 0.14) + 1);
    if (t >= 3.0) shown = promptChars.length;
    for (let i = 0; i < shown; i++) {
      text(ctx, promptChars[i], 112 + i * 40, 384 + lift, { size: 40, weight: 700, color: C.text });
    }
    // 光标（输入中闪烁；reduced 下静态）
    if (t >= 1.0 && t < 3.05) {
      const blink = env.reduced ? 0.85 : (0.35 + 0.55 * (0.5 + 0.5 * Math.sin(t * 16)));
      ctx.fillStyle = withAlpha(C.attention, blink);
      const cx = 112 + shown * 40 + 3;
      ctx.fillRect(Math.min(cx, 676), 384 + lift - 32, 3, 42);
      drawGlow(ctx, Math.min(cx, 676) + 1.5, 384 + lift - 12, 26, C.attention, 0.16 * blink);
    }
    text(ctx, promptChars.length + ' 个字符 · 稍后拆成 ' + DATA.textTokens.length + ' 个文本 token', 112, 456 + lift, { size: 20, weight: 500, color: C.textDim });
    ctx.restore();
    // ---- 右：图像输入框 + 插画（lighthouse 程序绘制 / src 由组件提供的 640×360 artCanvas）----
    const fr = S01.frame;
    const fy = fr.y + lift;
    ctx.save();
    ctx.globalAlpha = introA;
    ctx.fillStyle = '#060910';
    ctx.fillRect(fr.x, fy, fr.w, fr.h);
    const reveal = clamp((t - 3.0) / 4.0, 0, 1);
    const isLighthouse = DATA.image.kind === 'lighthouse';
    if (isLighthouse) {
      if (reveal > 0) {
        const beamAngle = lighthouseBeamAngle(t, env.reduced);
        drawLighthouse(ctx, fr.x, fy, fr.w, fr.h, reveal, { reduced: env.reduced, beamAngle: beamAngle, t: t });
      } else {
        // 未显影时的测光格线
        ctx.strokeStyle = 'rgba(124,227,139,0.08)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        for (let i = 1; i < 4; i++) {
          ctx.moveTo(fr.x + (fr.w * i) / 4 + 0.5, fy);
          ctx.lineTo(fr.x + (fr.w * i) / 4 + 0.5, fy + fr.h);
          ctx.moveTo(fr.x, fy + (fr.h * i) / 4 + 0.5);
          ctx.lineTo(fr.x + fr.w, fy + (fr.h * i) / 4 + 0.5);
        }
        ctx.stroke();
      }
    } else if (reveal > 0 && env.artCanvas) {
      // 自定义图片：从左到右扫描显影
      const wipeW = fr.w * reveal;
      ctx.save();
      ctx.beginPath();
      ctx.rect(fr.x, fy, wipeW, fr.h);
      ctx.clip();
      ctx.drawImage(env.artCanvas, fr.x, fy, fr.w, fr.h);
      ctx.restore();
      if (reveal < 1) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        drawGlow(ctx, fr.x + wipeW, fy + fr.h / 2, fr.h * 0.55, C.imageToken, 0.22);
        ctx.fillStyle = withAlpha('#d7f6e4', 0.85);
        ctx.fillRect(fr.x + wipeW - 1, fy, 2, fr.h);
        ctx.restore();
      }
    } else {
      // 未显影 / 图片加载中的测光格线
      ctx.strokeStyle = 'rgba(124,227,139,0.08)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let i = 1; i < 4; i++) {
        ctx.moveTo(fr.x + (fr.w * i) / 4 + 0.5, fy);
        ctx.lineTo(fr.x + (fr.w * i) / 4 + 0.5, fy + fr.h);
        ctx.moveTo(fr.x, fy + (fr.h * i) / 4 + 0.5);
        ctx.lineTo(fr.x + fr.w, fy + (fr.h * i) / 4 + 0.5);
      }
      ctx.stroke();
      if (!isLighthouse && reveal > 0) {
        text(ctx, '图片加载中…', fr.x + fr.w / 2, fy + fr.h / 2 + 8, { size: 24, weight: 600, color: C.textDim, align: 'center' });
      }
    }
    ctx.strokeStyle = 'rgba(124,227,139,0.45)';
    ctx.lineWidth = 1;
    ctx.strokeRect(fr.x + 0.5, fy + 0.5, fr.w - 1, fr.h - 1);
    drawCornerBrackets(ctx, fr.x, fy, fr.w, fr.h, C.imageToken, 12, 2);
    // 右下角角标（随前景显现）
    const badgeA = clamp((reveal - 0.86) / 0.1, 0, 1);
    if (badgeA > 0) {
      const btxt = (isLighthouse ? '程序绘制 · ' : '图像 · ') + DATA.meta.imageName;
      setFont(ctx, 18, 500);
      const bw = ctx.measureText(btxt).width;
      ctx.fillStyle = withAlpha('#060910', 0.6 * badgeA);
      roundRectPath(ctx, 1496 - bw - 8, 543 + lift, bw + 16, 26, 2);
      ctx.fill();
      ctx.save();
      ctx.globalAlpha = badgeA;
      text(ctx, btxt, 1496, 562 + lift, { size: 18, weight: 500, color: 'rgba(215,227,244,0.82)', align: 'right' });
      ctx.restore();
    }
    ctx.restore();
    // 标签（框上方；下方说明在连接线绘制之后叠加，避免连线穿过文字）
    ctx.save();
    ctx.globalAlpha = introA;
    text(ctx, '图像输入 · IMAGE', 792, 158 + lift, { size: 22, weight: 600, color: C.imageToken });
    ctx.restore();

    // ---- 汇流胶囊与两条连接线 ----
    const cap = S01.capsule;
    const capLit = easeOutCubic(clamp((t - 8.2) / 0.35, 0, 1));
    const extraPulse = t >= 8.2 ? Math.exp(-(t - 8.2) * 2.6) : 0;
    // 连接线进度（7.0–8.2）
    const lineP = easeOutCubic(clamp((t - 7.0) / 1.2, 0, 1));
    if (lineP > 0) {
      const lines = [
        { g: S01.lineL, color: C.textToken },
        { g: S01.lineR, color: C.imageToken }
      ];
      lines.forEach(function (ln) {
        ctx.save();
        ctx.shadowColor = withAlpha(ln.color, 0.45);
        ctx.shadowBlur = 10;
        drawQuadPartial(ctx, ln.g.p0, ln.g.c, ln.g.p1, lineP, ln.color, 1.6, 0.95);
        ctx.restore();
        // 源点
        ctx.fillStyle = ln.color;
        ctx.beginPath();
        ctx.arc(ln.g.p0.x, ln.g.p0.y, 3.2, 0, TWO_PI);
        ctx.fill();
        if (lineP >= 1) {
          ctx.beginPath();
          ctx.arc(ln.g.p1.x, ln.g.p1.y, 3, 0, TWO_PI);
          ctx.fill();
          // 流光点（非 reduced）
          if (!env.reduced) {
            for (let k = 0; k < 2; k++) {
              const ph = ((t - 8.2) * 0.7 + k * 0.5) % 1;
              const pt = quadPoint(ln.g.p0, ln.g.c, ln.g.p1, ph);
              const fa = Math.sin(Math.PI * ph);
              drawGlow(ctx, pt.x, pt.y, 16, ln.color, 0.4 * fa);
              ctx.fillStyle = withAlpha('#d7e3f4', 0.8 * fa);
              ctx.beginPath();
              ctx.arc(pt.x, pt.y, 2.4, 0, TWO_PI);
              ctx.fill();
            }
          }
        }
      });
    } else {
      // 仅显示源点
      ctx.fillStyle = withAlpha(C.textToken, 0.0);
      ctx.fillStyle = withAlpha(C.imageToken, 0.0);
    }
    // 胶囊光晕
    if (capLit > 0) {
      const strength = capLit * (0.5 + 0.5 * extraPulse);
      ctx.save();
      ctx.translate(800, 720);
      ctx.scale(1, 0.44);
      ctx.globalCompositeOperation = 'lighter';
      drawGlow(ctx, 0, 0, 340, C.attention, 0.24 * strength);
      ctx.restore();
    }
    // 胶囊主体
    if (introA > 0) {
      ctx.save();
      ctx.globalAlpha = introA;
      const borderCol = capLit > 0 ? withAlpha(C.attention, lerp(0.35, 0.95, capLit)) : withAlpha(C.attention, 0.3);
      roundRectPath(ctx, cap.x, cap.y, cap.w, cap.h, 30);
      ctx.fillStyle = capLit > 0 ? mixHex(C.bg, C.panel2, capLit) : C.bg;
      ctx.fill();
      ctx.strokeStyle = borderCol;
      ctx.lineWidth = 1 + (capLit > 0 ? 0.6 * capLit : 0) + extraPulse * 0.8;
      ctx.stroke();
      const txtCol = capLit > 0 ? mixHex(C.textDim, C.text, capLit) : C.textDim;
      text(ctx, '一次请求 · 文字 + 图像 → 模型', 800, 728, { size: 24, weight: 600, color: txtCol, align: 'center' });
      ctx.restore();
    }
    // 双模态角标闪烁（8.4–9.0）
    const flash = pulseWin(t, 8.4, 9.0);
    if (flash > 0) {
      ctx.save();
      ctx.shadowColor = C.textToken;
      ctx.shadowBlur = 18 * flash;
      drawCornerBrackets(ctx, card.x, card.y, card.w, card.h, mixHex(C.textToken, '#ffffff', 0.35 * flash), 12, 2 + 2 * flash);
      ctx.restore();
      ctx.save();
      ctx.shadowColor = C.imageToken;
      ctx.shadowBlur = 18 * flash;
      drawCornerBrackets(ctx, fr.x, fy, fr.w, fr.h, mixHex(C.imageToken, '#ffffff', 0.35 * flash), 12, 2 + 2 * flash);
      ctx.restore();
    }
    // 图像框下方说明（带深色垫底并置于连接线之上；连线从其背后穿过，不遮挡文字）
    if (introA > 0) {
      const capTxt = (isLighthouse ? '程序绘制插画「' + DATA.meta.imageName + '」' : '图像「' + DATA.meta.imageName + '」') + ' · 稍后切成 16 个 patch';
      setFont(ctx, 20, 500);
      const capW = ctx.measureText(capTxt).width;
      ctx.save();
      ctx.globalAlpha = introA;
      ctx.fillStyle = 'rgba(6,9,16,0.93)';
      roundRectPath(ctx, 792 - 8, 622 + lift - 19, capW + 16, 28, 3);
      ctx.fill();
      text(ctx, capTxt, 792, 622 + lift, { size: 20, weight: 500, color: C.textDim });
      ctx.restore();
    }
  }

  // ---------- 幕 02 tokenize · 文本分词（14s）----------
  const S02 = {
    charX: 287, charY: 226, charW: 64, charH: 72, charGap: 10, charPitch: 74,
    tokX: 114, tokY: 500, tokW: 112, tokH: 96, tokGap: 14, tokPitch: 126
  };
  const S02_MERGES = (function () {
    const starts = { 1: 2.0, 2: 4.4, 3: 6.8 };
    const list = [];
    DATA.textTokens.forEach(function (tk, idx) {
      if (tk.merge !== null && tk.merge !== undefined) {
        list.push({
          merge: tk.merge, tokenIndex: idx, slot: idx, text: tk.text,
          chars: tk.chars.map(function (c) { return c - 1; }),
          start: starts[tk.merge]
        });
      }
    });
    return list;
  })();
  const S02_SINGLES = (function () {
    const list = [];
    let order = 0;
    DATA.textTokens.forEach(function (tk, idx) {
      if (tk.merge === null || tk.merge === undefined) {
        list.push({ tokenIndex: idx, slot: idx, text: tk.text, charIndex: tk.chars[0] - 1, start: 8.0 + 0.08 * order });
        order++;
      }
    });
    return list;
  })();
  function s02StepLabel(t) {
    const mergeCount = S02_MERGES.length;
    const charTotal = DATA.promptChars.length;
    const tokenTotal = DATA.textTokens.length;
    const windows = [];
    for (let m = 1; m <= mergeCount; m++) {
      const start = 2.0 + (m - 1) * 2.4;
      const tk = S02_MERGES.find(function (item) { return item.merge === m; });
      let pairA = '', pairB = '', mergedText = '';
      if (tk) {
        const firstChar = tk.chars[0] !== undefined ? DATA.promptChars[tk.chars[0]] : '';
        const secondChar = tk.chars[1] !== undefined ? DATA.promptChars[tk.chars[1]] : '';
        pairA = firstChar || '';
        pairB = secondChar || '';
        mergedText = tk.text || '';
      }
      windows.push({ from: start, to: start + 1.2, text: 'BPE 合并 #' + m + '/' + mergeCount + '：「' + pairA + '」+「' + pairB + '」→「' + mergedText + '」', hot: true });
      if (m < mergeCount) {
        windows.push({ from: start + 1.2, to: start + 2.4, text: 'BPE 合并 #' + m + '/' + mergeCount + ' 完成', hot: false });
      }
    }
    if (mergeCount > 0) {
      const lastHotEnd = 2.0 + (mergeCount - 1) * 2.4 + 1.2;
      if (lastHotEnd < 8.0) {
        windows.push({ from: lastHotEnd, to: 8.0, text: 'BPE 合并 #' + mergeCount + '/' + mergeCount + ' 完成 · 余下字符逐个成 token', hot: false });
      }
      windows.push({ from: 8.0, to: 9.0, text: mergeCount === 3 ? 'BPE 合并 #3/3 完成 · 余下单字成 token' : '合并完成 · 其余 token 逐字落位', hot: false });
    } else {
      windows.push({ from: 2.0, to: 8.0, text: '无需合并：逐字成为文本 token', hot: false });
      windows.push({ from: 8.0, to: 9.0, text: '逐字落位到 token 卡', hot: false });
    }
    windows.push({ from: 9.0, to: 14.0, text: charTotal + ' 字符 → ' + mergeCount + ' 次合并 → ' + tokenTotal + ' 个文本 token', hot: false });
    for (let i = 0; i < windows.length; i++) {
      if (t >= windows[i].from && t < windows[i].to) return windows[i];
    }
    return null;
  }
  function renderTokenize(ctx, t, env) {
    const chars = DATA.promptChars;
    const charRowW = chars.length * S02.charW + Math.max(0, chars.length - 1) * S02.charGap;
    const charX0 = 800 - charRowW / 2;
    const tokenTotal = DATA.textTokens.length;
    const tokenRowW = tokenTotal * S02.tokW + Math.max(0, tokenTotal - 1) * S02.tokGap;
    const tokX0 = 800 - tokenRowW / 2;
    const labelA = fadeIn(t, 0, 0.4);
    ctx.save();
    ctx.globalAlpha = labelA;
    text(ctx, '原始文本 · ' + chars.length + ' 个字符', 88, 190, { size: 20, weight: 500, color: C.textDim });
    ctx.restore();
    // 右上动态步骤标签（逐字显示）
    const lab = s02StepLabel(t);
    if (lab) {
      const elapsed = t - lab.from;
      const shown = Math.min(lab.text.length, Math.floor(elapsed / 0.025) + 1);
      text(ctx, lab.text.slice(0, shown), 1512, 190, { size: 20, weight: 600, color: lab.hot ? C.attention : C.textDim, align: 'right' });
    }
    // 字符行
    const mergeByChar = {};
    S02_MERGES.forEach(function (m) {
      m.chars.forEach(function (ci) { mergeByChar[ci] = m; });
    });
    for (let i = 0; i < chars.length; i++) {
      const appear = easeOutCubic(clamp((t - i * 0.06) / 0.25, 0, 1));
      if (appear <= 0) continue;
      const cxp = charX0 + i * S02.charPitch;
      const cyp = S02.charY + (1 - appear) * 8;
      const ccx = cxp + S02.charW / 2;
      const m = mergeByChar[i];
      let baseAlpha = 1;
      let hi = 0;
      let poppedOut = false;
      if (m && t >= m.start) {
        const p = t - m.start;
        if (p < 0.3) {
          hi = 1;
        } else {
          hi = 1 - clamp((p - 0.3) / 0.14, 0, 1);
          baseAlpha = lerp(1, 0.35, easeInOutCubic(clamp((p - 0.3) / 0.4, 0, 1)));
          if (p >= 0.3 && p < 0.7) {
            // 字符向中间收拢并淡出（副本）
            const gp = easeInOutCubic((p - 0.3) / 0.4);
            const midX = charX0 + m.chars[0] * S02.charPitch + (m.chars[1] - m.chars[0]) * S02.charPitch / 2 + S02.charW / 2;
            const gx = lerp(ccx, midX, gp);
            const gy = S02.charY + S02.charH / 2;
            const sc = lerp(1, 0.7, gp);
            ctx.save();
            ctx.translate(gx, gy);
            ctx.scale(sc, sc);
            ctx.globalAlpha = (1 - gp) * 0.95;
            ctx.shadowColor = C.attention;
            ctx.shadowBlur = 16 * (1 - gp);
            setFont(ctx, 36, 700);
            ctx.fillStyle = C.text;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(chars[i], 0, 0);
            ctx.restore();
            poppedOut = true;
          }
        }
      }
      const a = appear * baseAlpha;
      ctx.save();
      ctx.globalAlpha = a;
      fillRound(ctx, cxp, cyp, S02.charW, S02.charH, 3, C.panel, C.line, 1);
      if (hi > 0) {
        ctx.save();
        ctx.shadowColor = withAlpha(C.attention, 0.7 * hi);
        ctx.shadowBlur = 18 * hi;
        roundRectPath(ctx, cxp, cyp, S02.charW, S02.charH, 3);
        ctx.fillStyle = withAlpha(C.attention, 0.10 * hi);
        ctx.fill();
        ctx.strokeStyle = withAlpha(C.attention, hi);
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.restore();
      }
      setFont(ctx, 36, 700);
      ctx.fillStyle = C.text;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(chars[i], ccx, cyp + S02.charH / 2 + 1);
      ctx.restore();
      if (!poppedOut) {
        // 序号
        ctx.save();
        ctx.globalAlpha = appear * (m && t >= m.start ? Math.max(0.45, baseAlpha) : 1);
        text(ctx, String(i + 1), ccx, 324, { size: 18, weight: 500, color: C.textDim, align: 'center' });
        ctx.restore();
      }
    }
    // 合并对下方紫色括线 + 括线引导
    S02_MERGES.forEach(function (m) {
      const p = t - m.start;
      if (p < 0.7) return;
      const bp = easeOutCubic(clamp((p - 0.7) / 0.3, 0, 1));
      const x1 = charX0 + m.chars[0] * S02.charPitch + 6;
      const x2 = charX0 + m.chars[1] * S02.charPitch + S02.charW - 6;
      const y = 344;
      ctx.save();
      ctx.strokeStyle = withAlpha(C.textToken, 0.9);
      ctx.lineWidth = 1.6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x1, y - 8);
      ctx.lineTo(x1, y);
      const xm = lerp(x1, x2, bp);
      ctx.lineTo(xm, y);
      if (bp > 0.97) {
        ctx.lineTo(x2, y);
        ctx.lineTo(x2, y - 8);
      }
      ctx.stroke();
      // 括线中央小菱形强调
      if (bp > 0.97) {
        const mx = (x1 + x2) / 2;
        ctx.fillStyle = withAlpha(C.textToken, 0.9);
        ctx.beginPath();
        ctx.moveTo(mx, y - 3);
        ctx.lineTo(mx + 4, y + 1);
        ctx.lineTo(mx, y + 5);
        ctx.lineTo(mx - 4, y + 1);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    });
    // 文本 token 行
    const rowLabelA = fadeIn(t, 0.2, 0.7);
    ctx.save();
    ctx.globalAlpha = rowLabelA;
    text(ctx, '文本 token · ' + tokenTotal + ' 个', tokX0, 472, { size: 20, weight: 500, color: C.textToken });
    ctx.restore();
    function fillStartOfSlot(slot) {
      for (let i = 0; i < S02_MERGES.length; i++) if (S02_MERGES[i].slot === slot) return S02_MERGES[i].start + 0.7;
      for (let i = 0; i < S02_SINGLES.length; i++) if (S02_SINGLES[i].slot === slot) return S02_SINGLES[i].start;
      return 9.0;
    }
    function popDurOfSlot(slot) {
      for (let i = 0; i < S02_MERGES.length; i++) if (S02_MERGES[i].slot === slot) return 0.42;
      return 0.3;
    }
    for (let j = 0; j < DATA.textTokens.length; j++) {
      const tk = DATA.textTokens[j];
      const x = tokX0 + j * S02.tokPitch;
      const y = S02.tokY;
      const slotA = fadeIn(t, 0.25 + j * 0.025, 0.45);
      if (slotA <= 0) continue;
      const fs = fillStartOfSlot(j);
      if (t < fs) {
        // 空槽
        ctx.save();
        ctx.globalAlpha = slotA;
        roundRectPath(ctx, x, y, S02.tokW, S02.tokH, 3);
        ctx.fillStyle = 'rgba(12,19,34,0.35)';
        ctx.fill();
        ctx.setLineDash([5, 4]);
        ctx.strokeStyle = withAlpha(C.textToken, 0.24);
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.restore();
        continue;
      }
      const popP = easeOutCubic(clamp((t - fs) / popDurOfSlot(j), 0, 1));
      const cx = x + S02.tokW / 2, cy = y + S02.tokH / 2;
      const sc = lerp(0.92, 1, popP);
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(sc, sc);
      ctx.translate(-cx, -cy);
      ctx.globalAlpha = popP;
      // 弹出光晕
      const flash = 1 - clamp((t - fs) / 0.5, 0, 1);
      if (flash > 0) drawGlow(ctx, cx, cy, 90, C.textToken, 0.26 * flash);
      fillRound(ctx, x, y, S02.tokW, S02.tokH, 3, C.panel, withAlpha(C.textToken, 0.55 + 0.35 * flash), 1);
      if (flash > 0) {
        roundRectPath(ctx, x, y, S02.tokW, S02.tokH, 3);
        ctx.strokeStyle = withAlpha(C.textToken, 0.65 * flash);
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
      text(ctx, tk.id, cx, 530, { size: 18, weight: 600, color: C.textToken, align: 'center' });
      text(ctx, tk.text, cx, 574, { size: 34, weight: 700, color: C.text, align: 'center' });
      ctx.restore();
    }
    // 底部统计条（9.0–9.4 淡入；9.4–10.6 高亮 11 文本 token）
    const statA = fadeIn(t, 9.0, 0.4);
    if (statA > 0) {
      const slide = (1 - statA) * 8;
      const hl = pulseWin(t, 9.4, 10.6);
      ctx.save();
      ctx.globalAlpha = statA;
      const groups = [
        { cx: 480, num: String(DATA.promptChars.length), label: '原始字符', color: C.text },
        { cx: 800, num: String(S02_MERGES.length), label: '次合并', color: C.text },
        { cx: 1120, num: String(DATA.textTokens.length), label: '文本 token', color: mixHex(C.text, C.textToken, hl) }
      ];
      groups.forEach(function (g) {
        if (g.cx === 1120 && hl > 0) drawGlow(ctx, g.cx, 690 + slide, 120, C.textToken, 0.18 * hl);
        text(ctx, g.num, g.cx, 702 + slide, { size: 40, weight: 700, color: g.color, align: 'center' });
        text(ctx, g.label, g.cx, 736 + slide, { size: 20, weight: 500, color: hl > 0 && g.cx === 1120 ? mixHex(C.textDim, C.text, hl) : C.textDim, align: 'center' });
      });
      text(ctx, '→', 640, 702 + slide, { size: 28, weight: 500, color: C.textDim, align: 'center' });
      text(ctx, '→', 960, 702 + slide, { size: 28, weight: 500, color: C.textDim, align: 'center' });
      ctx.restore();
      text(ctx, 'BPE 合并顺序为示意；真实分词器词表约 10 万级', 800, 796, { size: 18, weight: 500, color: C.textDim, align: 'center', alpha: statA });
    }
  }

  // ---------- 幕 03 vision · 图像切块与视觉编码（16s）----------
  const S03 = {
    gx: 88, gy: 176, gw: 640, gh: 360, pw: 160, ph: 90,
    vit: { x: 800, y: 200, w: 320, h: 112 },
    proj: { x: 1180, y: 200, w: 320, h: 112 },
    tgx: 1152, tgy: 400, cell: 84, gap: 12, pitch: 96
  };
  function s03TokenCell(k) {
    const col = k % 4, row = Math.floor(k / 4);
    return { x: S03.tgx + col * S03.pitch, y: S03.tgy + row * S03.pitch, col: col, row: row };
  }
  function s03DrawPipeBox(ctx, box, title, subtitle, alpha, bright, active) {
    ctx.save();
    ctx.globalAlpha = alpha;
    const liftY = (1 - alpha) * 8;
    const bx = box.x, by = box.y + liftY, bw = box.w, bh = box.h;
    if (bright > 0) drawGlow(ctx, bx + bw / 2, by + bh / 2, bw * 0.72, C.imageToken, 0.10 * bright);
    if (active > 0) drawGlow(ctx, bx + bw / 2, by + bh / 2, bw * 0.5, C.imageToken, 0.12 * active);
    fillRound(ctx, bx, by, bw, bh, 3, C.panel, bright > 0 ? mixHex(C.line, C.imageToken, 0.5 * bright) : C.line, 1 + bright * 0.6);
    drawCornerBrackets(ctx, bx, by, bw, bh, withAlpha(C.imageToken, 0.85), 12, 2);
    if (active > 0) {
      roundRectPath(ctx, bx, by, bw, bh, 3);
      ctx.strokeStyle = withAlpha(C.imageToken, 0.6 * active);
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
    text(ctx, title, bx + bw / 2, by + 48, { size: 24, weight: 700, color: C.text, align: 'center' });
    text(ctx, subtitle, bx + bw / 2, by + 82, { size: 18, weight: 500, color: C.textDim, align: 'center' });
    ctx.restore();
  }
  function renderVision(ctx, t, env) {
    const art = env.artCanvas;
    const introA = fadeIn(t, 0, 1.2);
    const sepP = easeInOutCubic(clamp((t - 7.0) / 0.8, 0, 1));
    const gridA = 1 - sepP;
    const inset = 3 * sepP;
    // 当前编号高亮 patch（2.0–6.8）
    let numK = -1, numHi = 0;
    if (t >= 2.0 && t < 6.8) {
      const k = Math.min(16, Math.floor((t - 2.0) / 0.3) + 1);
      const p = (t - (2.0 + 0.3 * (k - 1))) / 0.3;
      numK = k; numHi = pulseSoft(p);
    }
    // 当前编码 patch（10.0–12.88）
    let encK = -1, encP = 0;
    if (t >= 10.0 && t < 12.88) {
      const k = Math.min(16, Math.floor((t - 10.0) / 0.18) + 1);
      encK = k; encP = (t - (10.0 + 0.18 * (k - 1))) / 0.18;
    }
    // 左：4×4 插画网格
    ctx.save();
    ctx.globalAlpha = 1;
    ctx.fillStyle = 'rgba(6,9,16,0.88)';
    ctx.fillRect(S03.gx, S03.gy, S03.gw, S03.gh);
    for (let k = 0; k < 16; k++) {
      const col = k % 4, row = Math.floor(k / 4);
      const dx = S03.gx + col * S03.pw + inset;
      const dy = S03.gy + row * S03.ph + inset;
      const dw = S03.pw - 2 * inset;
      const dh = S03.ph - 2 * inset;
      ctx.save();
      ctx.globalAlpha = introA;
      if (art) {
        ctx.drawImage(art, col * 160, row * 90, 160, 90, dx, dy, dw, dh);
      } else {
        ctx.fillStyle = 'rgba(16,26,46,0.9)';
        ctx.fillRect(dx, dy, dw, dh);
      }
      ctx.restore();
      const isNum = (numK === k + 1), isEnc = (encK === k + 1);
      if ((isNum && numHi > 0) || (isEnc && encP >= 0 && encP < 1)) {
        const mintHi = isEnc ? pulseSoft(encP) : 0;
        const amberHi = isNum ? numHi : 0;
        ctx.save();
        if (amberHi > 0) {
          ctx.fillStyle = withAlpha(C.attention, 0.20 * amberHi);
          ctx.fillRect(dx, dy, dw, dh);
          ctx.save();
          ctx.shadowColor = withAlpha(C.attention, 0.8 * amberHi);
          ctx.shadowBlur = 18 * amberHi;
          ctx.strokeStyle = withAlpha(C.attention, amberHi);
          ctx.lineWidth = 2;
          ctx.strokeRect(dx + 1, dy + 1, dw - 2, dh - 2);
          ctx.restore();
        }
        if (mintHi > 0) {
          ctx.fillStyle = withAlpha(C.imageToken, 0.16 * mintHi);
          ctx.fillRect(dx, dy, dw, dh);
          ctx.save();
          ctx.shadowColor = withAlpha(C.imageToken, 0.85 * mintHi);
          ctx.shadowBlur = 22 * mintHi;
          ctx.strokeStyle = withAlpha(C.imageToken, 0.95 * mintHi);
          ctx.lineWidth = 2;
          ctx.strokeRect(dx + 1, dy + 1, dw - 2, dh - 2);
          ctx.restore();
        }
        ctx.restore();
      }
    }
    // 网格外框
    ctx.strokeStyle = 'rgba(215,227,244,0.28)';
    ctx.lineWidth = 1;
    ctx.strokeRect(S03.gx + 0.5, S03.gy + 0.5, S03.gw - 1, S03.gh - 1);
    // 分割线：4 竖（0.4–0.8）+ 4 横（0.8–1.2）
    if (gridA > 0) {
      ctx.save();
      ctx.strokeStyle = withAlpha('#d7e3f4', 0.35 * gridA);
      ctx.lineWidth = 1;
      for (let k = 1; k <= 4; k++) {
        const vp = easeOutCubic(clamp((t - (0.4 + 0.08 * (k - 1))) / 0.22, 0, 1));
        if (vp <= 0) continue;
        const x = S03.gx + k * S03.pw + 0.5;
        ctx.beginPath();
        ctx.moveTo(x, S03.gy);
        ctx.lineTo(x, S03.gy + S03.gh * vp);
        ctx.stroke();
      }
      for (let k = 1; k <= 4; k++) {
        const hp = easeOutCubic(clamp((t - (0.8 + 0.08 * (k - 1))) / 0.22, 0, 1));
        if (hp <= 0) continue;
        const y = S03.gy + k * S03.ph + 0.5;
        ctx.beginPath();
        ctx.moveTo(S03.gx, y);
        ctx.lineTo(S03.gx + S03.gw * hp, y);
        ctx.stroke();
      }
      ctx.restore();
    }
    // patch 标签
    const patchLabelA = fadeIn(t, 1.0, 0.7);
    if (patchLabelA > 0) {
      for (let k = 0; k < 16; k++) {
        const col = k % 4, row = Math.floor(k / 4);
        const x = S03.gx + col * S03.pw + inset;
        const y = S03.gy + row * S03.ph + inset;
        const p = DATA.patches[k];
        const isHi = (numK === k + 1 && numHi > 0.25) || (encK === k + 1);
        setFont(ctx, 18, 500);
        const tw = ctx.measureText(p.id).width;
        ctx.save();
        ctx.globalAlpha = patchLabelA;
        ctx.fillStyle = 'rgba(6,9,16,0.72)';
        roundRectPath(ctx, x + 4, y + 4, tw + 12, 26, 2);
        ctx.fill();
        text(ctx, p.id, x + 10, y + 24, { size: 18, weight: 700, color: isHi ? '#ffffff' : C.text });
        ctx.restore();
      }
    }
    // t=0 时 patch 标签与网格的渐变由 introA 控制；插画淡入
    // 左下说明
    const noteA = fadeIn(t, 0.6, 0.8);
    ctx.save();
    ctx.globalAlpha = noteA;
    text(ctx, 'P01–P16 · 行优先（左→右，上→下）', 88, 574, { size: 20, weight: 500, color: C.textDim });
    ctx.restore();
    // 动态选中标签
    let dynText = '4×4 = 16 个 patch';
    if (t >= 2.0 && t < 7.0) {
      const k = Math.min(16, Math.floor((t - 2.0) / 0.3) + 1);
      dynText = DATA.patches[k - 1].id + ' · ' + DATA.patches[k - 1].semantic;
    } else if (t >= 10.0 && t < 13.0) {
      const k = Math.min(16, Math.floor((t - 10.0) / 0.18) + 1);
      dynText = '编码中：P' + pad2(k) + ' → I' + pad2(k);
    }
    const dynA = fadeIn(t, 1.0, 0.6);
    if (dynA > 0) {
      ctx.save();
      ctx.globalAlpha = dynA;
      // 动态标签前的小标记
      ctx.fillStyle = withAlpha(C.imageToken, 0.9);
      ctx.fillRect(88, 592, 3, 22);
      text(ctx, dynText, 100, 610, { size: 24, weight: 700, color: C.imageToken });
      ctx.restore();
    }
    // 真实模型注脚（13.0–14.0 高亮一次）
    const note3A = fadeIn(t, 1.2, 0.8);
    if (note3A > 0) {
      const hl3 = pulseWin(t, 13.0, 14.0);
      text(ctx, '真实模型每块 14/16 像素见方，patch 数成百上千（示意）', 88, 646, { size: 18, weight: 500, color: mixHex(C.textDim, C.text, hl3), alpha: note3A });
    }
    // 右：管线箱与连线
    const pipeA = fadeIn(t, 1.0, 1.0);
    const readyBright = pulseSoft(clamp((t - 7.8) / 1.2, 0, 1));
    const connA = easeOutCubic(clamp((t - 7.8) / 0.6, 0, 1));
    // 编码光点路径与位置
    let dot = null;
    if (encK >= 1 && encP >= 0 && encP < 1) {
      const k = encK;
      const col = (k - 1) % 4, row = Math.floor((k - 1) / 4);
      const pcx = S03.gx + col * S03.pw + S03.pw / 2;
      const pcy = S03.gy + row * S03.ph + S03.ph / 2;
      const tc = s03TokenCell(k - 1);
      const pts = [
        { x: pcx, y: pcy },
        { x: 728, y: 356 },
        { x: 768, y: 300 },
        { x: 800, y: 256 },
        { x: 1120, y: 256 },
        { x: 1180, y: 256 },
        { x: 1340, y: 256 },
        { x: 1340, y: 312 },
        { x: 1340, y: 396 },
        { x: tc.x + S03.cell / 2, y: tc.y + S03.cell / 2 }
      ];
      const q = easeInOutCubic(clamp((encP - 0.04) / 0.62, 0, 1));
      if (encP >= 0.04 && encP <= 0.68) {
        const pt = pathPointAt(pts, q);
        const behind = pathPointAt(pts, Math.max(0, q - 0.035));
        const behind2 = pathPointAt(pts, Math.max(0, q - 0.07));
        dot = { x: pt.x, y: pt.y, behind: behind, behind2: behind2, q: q };
      }
    }
    const dotIn = function (box) {
      if (!dot) return 0;
      if (dot.x >= box.x - 6 && dot.x <= box.x + box.w + 6 && dot.y >= box.y - 6 && dot.y <= box.y + box.h + 6) return 1;
      return 0;
    };
    if (pipeA > 0) {
      s03DrawPipeBox(ctx, S03.vit, '视觉编码器 ViT', '（示意：1 段代替多层）', pipeA, readyBright, dotIn(S03.vit));
      s03DrawPipeBox(ctx, S03.proj, '线性投影层', '（示意）', pipeA, readyBright, dotIn(S03.proj));
    }
    // 箱间箭头
    if (pipeA > 0) {
      ctx.save();
      ctx.globalAlpha = pipeA;
      const aCol = readyBright > 0 ? mixHex(C.imageToken, '#ffffff', 0.2 * readyBright) : withAlpha(C.imageToken, 0.8);
      ctx.strokeStyle = aCol;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(1120, 256);
      ctx.lineTo(1172, 256);
      ctx.stroke();
      arrowHead(ctx, 1180, 256, 0, 9, aCol, 1);
      ctx.restore();
    }
    // 连线：网格 → ViT（贝塞尔），投影 → token 网格（竖直）
    if (connA > 0) {
      ctx.save();
      ctx.globalAlpha = connA;
      ctx.strokeStyle = withAlpha(C.imageToken, 0.85);
      ctx.lineWidth = 1.5;
      ctx.lineCap = 'round';
      const p0 = { x: 728, y: 356 }, c1 = { x: 758, y: 356 }, c2 = { x: 770, y: 300 }, p3 = { x: 800, y: 256 };
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      ctx.bezierCurveTo(c1.x, c1.y, c2.x, c2.y, p3.x, p3.y);
      ctx.stroke();
      const ang = Math.atan2(p3.y - c2.y, p3.x - c2.x);
      arrowHead(ctx, p3.x, p3.y, ang, 9, withAlpha(C.imageToken, 0.9), 1);
      // 竖直箭头
      ctx.beginPath();
      ctx.moveTo(1340, 312);
      ctx.lineTo(1340, 392);
      ctx.stroke();
      arrowHead(ctx, 1340, 396, Math.PI / 2, 9, withAlpha(C.imageToken, 0.9), 1);
      // 标签
      text(ctx, '16 patch → 16 图像 token', 1150, 366, { size: 22, weight: 700, color: C.imageToken, align: 'center' });
      ctx.restore();
    }
    // 右：4×4 图像 token 网格
    const slotA = fadeIn(t, 1.2, 0.8);
    if (slotA > 0) {
      for (let k = 0; k < 16; k++) {
        const c = s03TokenCell(k);
        const fillStart = 10.0 + 0.18 * k + 0.12;
        if (t < fillStart) {
          ctx.save();
          ctx.globalAlpha = slotA;
          roundRectPath(ctx, c.x, c.y, S03.cell, S03.cell, 3);
          ctx.fillStyle = 'rgba(12,19,34,0.3)';
          ctx.fill();
          ctx.setLineDash([5, 4]);
          ctx.strokeStyle = withAlpha(C.imageToken, 0.22);
          ctx.lineWidth = 1;
          ctx.stroke();
          ctx.restore();
        } else {
          const popP = easeOutCubic(clamp((t - fillStart) / 0.12, 0, 1));
          const cx = c.x + S03.cell / 2, cy = c.y + S03.cell / 2;
          const sc = lerp(0.86, 1, popP);
          ctx.save();
          ctx.translate(cx, cy);
          ctx.scale(sc, sc);
          ctx.translate(-cx, -cy);
          ctx.globalAlpha = popP;
          fillRound(ctx, c.x, c.y, S03.cell, S03.cell, 3, C.panel, withAlpha(C.imageToken, 0.55), 1);
          if (art) {
            ctx.drawImage(art, c.col * 160, c.row * 90, 160, 90, c.x + 8, c.y + 6, 68, 38);
          } else {
            ctx.fillStyle = '#0d172a';
            ctx.fillRect(c.x + 8, c.y + 6, 68, 38);
          }
          ctx.strokeStyle = 'rgba(215,227,244,0.18)';
          ctx.lineWidth = 1;
          ctx.strokeRect(c.x + 8.5, c.y + 6.5, 67, 37);
          text(ctx, 'I' + pad2(k + 1), cx, c.y + 72, { size: 20, weight: 600, color: C.imageToken, align: 'center' });
          ctx.restore();
          const flash = 1 - clamp((t - fillStart) / 0.35, 0, 1);
          if (flash > 0) {
            ctx.save();
            ctx.globalAlpha = flash * 0.8;
            ctx.shadowColor = C.imageToken;
            ctx.shadowBlur = 16 * flash;
            roundRectPath(ctx, c.x, c.y, S03.cell, S03.cell, 3);
            ctx.strokeStyle = withAlpha(C.imageToken, 0.8);
            ctx.lineWidth = 1.5;
            ctx.stroke();
            ctx.restore();
          }
        }
      }
      text(ctx, 'I01–I16 · 每个图像 token 对应一个 patch', 1338, 802, { size: 18, weight: 500, color: C.textDim, align: 'center', alpha: slotA });
    }
    // 编码流水光点
    if (dot) {
      ctx.save();
      drawGlow(ctx, dot.x, dot.y, 26, C.imageToken, 0.55);
      ctx.fillStyle = withAlpha(C.imageToken, 0.35);
      ctx.beginPath(); ctx.arc(dot.behind2.x, dot.behind2.y, 2.2, 0, TWO_PI); ctx.fill();
      ctx.fillStyle = withAlpha(C.imageToken, 0.55);
      ctx.beginPath(); ctx.arc(dot.behind.x, dot.behind.y, 3, 0, TWO_PI); ctx.fill();
      ctx.fillStyle = '#eafff0';
      ctx.beginPath(); ctx.arc(dot.x, dot.y, 4.4, 0, TWO_PI); ctx.fill();
      ctx.strokeStyle = withAlpha(C.imageToken, 0.9);
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(dot.x, dot.y, 7.5, 0, TWO_PI); ctx.stroke();
      ctx.restore();
    }
    // 右网格整体淡入（空槽在 slotA 中处理；编号高亮期间无其他）
  }


  // ---------- 幕 04 fuse · 嵌入合流（12s）----------
  const S04_SLOT_W = 44;
  const S04_SLOT_GAP = 4;
  const S04 = {
    slotX: 800 - (TOKEN_COUNT * S04_SLOT_W + Math.max(0, TOKEN_COUNT - 1) * S04_SLOT_GAP) / 2,
    slotY: 390, slotW: S04_SLOT_W, slotH: 72, pitch: S04_SLOT_W + S04_SLOT_GAP,
    barY: 560, barW: 16, barH: 26,
    textChipW: 44, textChipH: 36, textGap: 6
  };
  function s04SlotCenter(j) { return { x: S04.slotX + S04.pitch * j + S04.slotW / 2, y: S04.slotY + S04.slotH / 2 }; }
  function s04TextChipRect(k) { // k: 0..10
    const row = k < 6 ? 0 : 1;
    const col = k < 6 ? k : k - 6;
    return { x: 106 + 50 * col, y: row === 0 ? 180 : 224, w: 44, h: 36 };
  }
  function s04TemplateRect(idx) {
    return idx === 0 ? { x: 620, y: 180, w: 190, h: 44 } : { x: 620, y: 236, w: 210, h: 44 };
  }
  function s04ImageRect(k) { // k: 0..15
    const col = k % 4, row = Math.floor(k / 4);
    return { x: 1306 + col * 48, y: 180 + row * 28, w: 44, h: 24 };
  }
  const S04_FLIGHTS = (function () {
    const arr = [];
    // j=0 S01
    arr.push({ j: 0, token: TOKENS.S01, type: 'template', start: 2.0, dur: 0.35, src: s04TemplateRect(0), srcW: 190, srcH: 44 });
    // 文本 token（T01..T{k}）
    for (let k = 0; k < TEXT_COUNT; k++) {
      const r = s04TextChipRect(k);
      arr.push({ j: 1 + k, token: TOKENS['T' + pad2(k + 1)], type: 'text', start: 2.4 + 0.18 * k, dur: 0.30, src: r, srcW: r.w, srcH: r.h });
    }
    // 图像 token（I01..I16）
    for (let k = 0; k < 16; k++) {
      const r = s04ImageRect(k);
      arr.push({ j: 1 + TEXT_COUNT + k, token: TOKENS['I' + pad2(k + 1)], type: 'image', start: 4.6 + 0.13 * k, dur: 0.26, src: r, srcW: r.w, srcH: r.h });
    }
    // S02（最后一个槽）
    arr.push({ j: TOKEN_COUNT - 1, token: TOKENS.S02, type: 'template', start: 6.70, dur: 0.30, src: s04TemplateRect(1), srcW: 210, srcH: 44 });
    arr.forEach(function (f) {
      f.srcC = { x: f.src.x + f.src.w / 2, y: f.src.y + f.src.h / 2 };
      f.dstC = s04SlotCenter(f.j);
      const lift = 30 + Math.min(70, Math.abs(f.dstC.x - f.srcC.x) * 0.06);
      f.ctrl = { x: (f.srcC.x + f.dstC.x) / 2, y: Math.max(172, Math.min(f.srcC.y, f.dstC.y) - lift) };
      f.land = f.start + f.dur;
    });
    return arr;
  })();
  function renderFuse(ctx, t, env) {
    // ---- 来源区 ----
    const srcTextA = fadeIn(t, 0.2, 0.6);
    const srcTplA = fadeIn(t, 0.5, 0.6);
    const srcImgA = fadeIn(t, 0.8, 0.6);
    const slideA = function (a) { return (1 - a) * 8; };
    // 文本来源
    if (srcTextA > 0) {
      ctx.save();
      ctx.globalAlpha = srcTextA;
      const ly = 166 + slideA(srcTextA);
      text(ctx, TEXT_COUNT + ' 个文本 token', 106, ly, { size: 20, weight: 600, color: C.textToken });
      for (let k = 0; k < TEXT_COUNT; k++) {
        const f = S04_FLIGHTS[1 + k];
        const leave = clamp((t - f.start) / 0.12, 0, 1);
        const a = lerp(1, 0.35, leave);
        const r = s04TextChipRect(k);
        ctx.save();
        ctx.globalAlpha = srcTextA * a;
        fillRound(ctx, r.x, r.y + slideA(srcTextA), r.w, r.h, 3, withAlpha(C.textToken, 0.16), withAlpha(C.textToken, 0.65), 1);
        text(ctx, f.token.text, r.x + r.w / 2, r.y + slideA(srcTextA) + 23, { size: 20, weight: 700, color: C.text, align: 'center' });
        ctx.restore();
      }
      ctx.restore();
    }
    // 模板来源
    if (srcTplA > 0) {
      ctx.save();
      ctx.globalAlpha = srcTplA;
      const ly = 166 + slideA(srcTplA);
      text(ctx, '模板 token ×2', 620, ly, { size: 20, weight: 600, color: C.textDim });
      const tpls = [{ f: S04_FLIGHTS[0], r: s04TemplateRect(0) }, { f: S04_FLIGHTS[TOKEN_COUNT - 1], r: s04TemplateRect(1) }];
      tpls.forEach(function (it) {
        const leave = clamp((t - it.f.start) / 0.12, 0, 1);
        const a = lerp(1, 0.35, leave);
        const r = it.r;
        const yy = r.y + slideA(srcTplA);
        ctx.save();
        ctx.globalAlpha = srcTplA * a;
        fillRound(ctx, r.x, yy, r.w, r.h, 3, C.panel2, C.textDim, 1);
        const s = 'S' + pad2(it.f.j === 0 ? 1 : 2) + ' ' + it.f.token.text;
        const fs = fittedSize(ctx, s, 20, 600, r.w, 18);
        text(ctx, s, r.x + 12, yy + 28, { size: fs, weight: 600, color: C.text });
        ctx.restore();
      });
      ctx.restore();
    }
    // 图像来源
    if (srcImgA > 0) {
      ctx.save();
      ctx.globalAlpha = srcImgA;
      const dy = slideA(srcImgA);
      text(ctx, '16 个图像 token（I01–I16）', 1494, 166 + dy, { size: 20, weight: 600, color: C.imageToken, align: 'right' });
      for (let k = 0; k < 16; k++) {
        const f = S04_FLIGHTS[1 + TEXT_COUNT + k];
        const leave = clamp((t - f.start) / 0.12, 0, 1);
        const a = lerp(1, 0.35, leave);
        const r = s04ImageRect(k);
        ctx.save();
        ctx.globalAlpha = srcImgA * a;
        fillRound(ctx, r.x, r.y + dy, r.w, r.h, 2, withAlpha(C.imageToken, 0.16), withAlpha(C.imageToken, 0.6), 1);
        ctx.restore();
      }
      ctx.restore();
    }
    // ---- 序列槽 ----
    for (let j = 0; j < TOKEN_COUNT; j++) {
      const f = S04_FLIGHTS[j];
      const x = S04.slotX + S04.pitch * j;
      const y = S04.slotY;
      const slotA = fadeIn(t, 0.4 + j * 0.03, 0.45);
      if (slotA <= 0) continue;
      if (t >= f.land) {
        ctx.save();
        ctx.globalAlpha = slotA;
        drawTypeToken(ctx, x, y, S04.slotW, S04.slotH, f.token.id, f.token.type, 'filled');
        ctx.restore();
        const flash = 1 - clamp((t - f.land) / 0.2, 0, 1);
        if (flash > 0) {
          ctx.save();
          drawGlow(ctx, x + 22, y + 36, 48, f.token.type === 'text' ? C.textToken : (f.token.type === 'image' ? C.imageToken : C.textDim), 0.35 * flash);
          ctx.shadowColor = f.token.type === 'text' ? C.textToken : (f.token.type === 'image' ? C.imageToken : C.textDim);
          ctx.shadowBlur = 14 * flash;
          roundRectPath(ctx, x, y, S04.slotW, S04.slotH, 3);
          ctx.strokeStyle = withAlpha(f.token.type === 'text' ? C.textToken : (f.token.type === 'image' ? C.imageToken : '#d7e3f4'), 0.9 * flash);
          ctx.lineWidth = 1.6;
          ctx.stroke();
          ctx.restore();
        }
      } else if (t < f.start) {
        ctx.save();
        ctx.globalAlpha = slotA;
        roundRectPath(ctx, x, y, S04.slotW, S04.slotH, 3);
        ctx.fillStyle = 'rgba(12,19,34,0.28)';
        ctx.fill();
        ctx.setLineDash([4, 3]);
        ctx.strokeStyle = 'rgba(86,101,127,0.38)';
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.restore();
      }
    }
    // 位置号
    const numA = fadeIn(t, 0.8, 0.7);
    if (numA > 0) {
      ctx.save();
      ctx.globalAlpha = numA;
      for (let j = 0; j < TOKEN_COUNT; j++) {
        text(ctx, String(j + 1), S04.slotX + S04.pitch * j + S04.slotW / 2, 486, { size: 18, weight: 500, color: C.textDim, align: 'center' });
      }
      ctx.restore();
    }
    // 分组括线 + 标签
    const brA = fadeIn(t, 0.9, 0.7);
    if (brA > 0) {
      const slotX = S04.slotX, pitch = S04.pitch, sw = S04.slotW;
      const xOf = function (j) { return slotX + pitch * j; };
      const groups = [
        { x1: xOf(0), x2: xOf(0) + sw, label: '模板 S01' },
        { x1: xOf(1), x2: xOf(TEXT_COUNT) + sw, label: '文本 ' + TEXT_COUNT },
        { x1: xOf(TEXT_COUNT + 1), x2: xOf(TEXT_COUNT + 16) + sw, label: '图像 16' },
        { x1: xOf(TOKEN_COUNT - 1), x2: xOf(TOKEN_COUNT - 1) + sw, label: '模板 S02' }
      ];
      groups.forEach(function (g) { g.cx = (g.x1 + g.x2) / 2; });
      ctx.save();
      ctx.globalAlpha = brA;
      ctx.strokeStyle = 'rgba(133,152,184,0.55)';
      ctx.lineWidth = 1;
      groups.forEach(function (g) {
        ctx.beginPath();
        ctx.moveTo(g.x1, 502.5);
        ctx.lineTo(g.x2, 502.5);
        ctx.moveTo(g.x1 + 0.5, 502.5);
        ctx.lineTo(g.x1 + 0.5, 512);
        ctx.moveTo(g.x2 - 0.5, 502.5);
        ctx.lineTo(g.x2 - 0.5, 512);
        ctx.stroke();
        text(ctx, g.label, g.cx, 538, { size: 18, weight: 500, color: C.textDim, align: 'center' });
      });
      ctx.restore();
    }
    // ---- 飞行中的 token ----
    S04_FLIGHTS.forEach(function (f) {
      if (t < f.start || t >= f.land) return;
      const p = clamp((t - f.start) / f.dur, 0, 1);
      const ep = easeInOutCubic(p);
      const pos = quadPoint(f.srcC, f.ctrl, f.dstC, ep);
      const prevPos = quadPoint(f.srcC, f.ctrl, f.dstC, Math.max(0, ep - 0.06));
      const w = lerp(f.srcW, S04.slotW, p);
      const h = lerp(f.srcH, S04.slotH, p);
      const st = typeStyle(f.token.type);
      const col = f.token.type === 'text' ? C.textToken : (f.token.type === 'image' ? C.imageToken : C.textDim);
      ctx.save();
      // 尾迹
      ctx.strokeStyle = withAlpha(col, 0.35);
      ctx.lineWidth = 2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(prevPos.x, prevPos.y);
      ctx.lineTo(pos.x, pos.y);
      ctx.stroke();
      drawGlow(ctx, pos.x, pos.y, 46, col, 0.28);
      const x = pos.x - w / 2, y = pos.y - h / 2;
      roundRectPath(ctx, x, y, w, h, 3);
      ctx.fillStyle = st.fill;
      ctx.fill();
      ctx.strokeStyle = st.stroke;
      ctx.lineWidth = 1.2;
      ctx.stroke();
      const label = f.token.id;
      const fs = Math.min(20, Math.max(12, lerp(f.srcW >= 100 ? 18 : 18, 18, p)));
      setFont(ctx, fs, 600);
      ctx.fillStyle = st.idColor;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, pos.x, pos.y + 1);
      ctx.restore();
    });
    // ---- 嵌入向量条 ----
    const descA = fadeIn(t, 7.0, 0.6);
    if (descA > 0) {
      text(ctx, '每个 token 查表 → 嵌入向量（维度 d 为示意）', 106, 630, { size: 20, weight: 500, color: C.textDim, alpha: descA });
    }
    for (let j = 0; j < TOKEN_COUNT; j++) {
      const bp = easeOutCubic(clamp((t - (7.2 + 0.06 * j)) / 0.3, 0, 1));
      if (bp <= 0) continue;
      const tk = SEQ_TOKENS[j];
      const col = tk.type === 'template' ? C.textDim : (tk.type === 'text' ? C.textToken : C.imageToken);
      const cx = S04.slotX + S04.pitch * j + S04.slotW / 2;
      ctx.save();
      ctx.translate(cx, 573);
      ctx.scale(1, 0.2 + 0.8 * bp);
      ctx.globalAlpha = bp;
      // 3 条水平色带：每条高 8、间隔 1，总高 26
      for (let b = 0; b < 3; b++) {
        ctx.fillStyle = withAlpha(col, 0.55 - b * 0.08);
        roundRectPath(ctx, -8, -13 + b * 9, 16, 8, 1);
        ctx.fill();
      }
      ctx.restore();
    }
    // ---- 底部等式与副行 ----
    const eqA = fadeIn(t, 9.6, 0.4);
    if (eqA > 0) {
      const segs = [
        { s: '2 模板', color: C.text },
        { s: ' + ', color: C.textDim },
        { s: TEXT_COUNT + ' 文本', color: C.textToken },
        { s: ' + ', color: C.textDim },
        { s: '16 图像', color: C.imageToken },
        { s: ' = ', color: C.textDim },
        { s: TOKEN_COUNT + ' tokens', color: C.text }
      ];
      setFont(ctx, 38, 700);
      let total = 0;
      const widths = segs.map(function (sg) { const w = ctx.measureText(sg.s).width; total += w; return w; });
      let x = 800 - total / 2;
      const lastX = x + total - widths[widths.length - 1];
      ctx.save();
      ctx.globalAlpha = eqA;
      const lift = (1 - eqA) * 8;
      segs.forEach(function (sg, i) {
        text(ctx, sg.s, x, 700 + lift, { size: 38, weight: 700, color: sg.color });
        x += widths[i];
      });
      // 10.0–11.2 高亮带扫过 29 槽
      ctx.restore();
      // 下划线（10.0–11.2 生长，终态保留）
      const ulP = easeOutCubic(clamp((t - 10.0) / 1.2, 0, 1));
      if (ulP > 0) {
        ctx.save();
        ctx.globalAlpha = eqA;
        ctx.strokeStyle = C.attention;
        ctx.lineWidth = 3;
        ctx.lineCap = 'round';
        ctx.shadowColor = withAlpha(C.attention, 0.6);
        ctx.shadowBlur = 10;
        ctx.beginPath();
        ctx.moveTo(lastX, 716);
        ctx.lineTo(lastX + widths[widths.length - 1] * ulP, 716);
        ctx.stroke();
        ctx.restore();
      }
      text(ctx, '一条序列 · 位置 1 → ' + TOKEN_COUNT, 800, 740, { size: 20, weight: 500, color: C.textDim, align: 'center', alpha: eqA });
    }
    if (t > 10.0 && t < 11.2) {
      const sp = easeInOutCubic((t - 10.0) / 1.2);
      const cxb = lerp(76, 1524, sp);
      ctx.save();
      ctx.beginPath();
      ctx.rect(84, 380, 1432, 90);
      ctx.clip();
      const g = ctx.createLinearGradient(cxb - 30, 0, cxb + 30, 0);
      g.addColorStop(0, 'rgba(215,227,244,0)');
      g.addColorStop(0.5, 'rgba(215,227,244,0.16)');
      g.addColorStop(1, 'rgba(215,227,244,0)');
      ctx.fillStyle = g;
      ctx.fillRect(cxb - 30, 380, 60, 90);
      ctx.restore();
    }
  }

  // ---------- 幕 05 prefill · 预填充（18s）----------
  const S05 = {
    inX: 88, inY: 164, inW: 28, inH: 44, inPitch: 32,
    bandX: 168, bandW: 872, bandH: 52, layerY0: 280, layerPitch: 76,
    laneX0: 102, lanePitch: 32,
    waveY0: 274, waveY1: 724, waveStart: 3.0, waveSpan: 6.0
  };
  function s05CompactColors(type) {
    if (type === 'template') return { fill: C.panel2, stroke: C.textDim };
    if (type === 'text') return { fill: withAlpha(C.textToken, 0.16), stroke: withAlpha(C.textToken, 0.75) };
    return { fill: withAlpha(C.imageToken, 0.14), stroke: withAlpha(C.imageToken, 0.7) };
  }
  function renderPrefill(ctx, t, env) {
    const introA = fadeIn(t, 0.1, 0.9);
    const flowA = fadeIn(t, 0.4, 0.8);
    const badgeA = fadeIn(t, 0.8, 0.8);
    const panelA = fadeIn(t, 0.4, 0.9);
    const P = DATA.prefill;
    const N = TOKEN_COUNT;
    const inPitch = N > 1 ? (924 - S05.inW) / (N - 1) : 0;
    const lastCellX = S05.inX + (N - 1) * inPitch;
    const lanePitch = inPitch;
    const laneX0 = S05.inX + S05.inW / 2;
    const kvGap = 2;
    const kvCellW = Math.max(6, Math.min(16, Math.floor((376 - kvGap * (N - 1)) / N)));
    const kvTotalW = N * kvCellW + (N - 1) * kvGap;
    const kvX0 = 1140 + Math.floor((376 - kvTotalW) / 2);
    // ---- 顶部输入序列条 ----
    if (introA > 0) {
      ctx.save();
      ctx.globalAlpha = introA;
      text(ctx, '输入序列 · ' + N + ' tokens（颜色同 04 幕）', 88, 152, { size: 18, weight: 500, color: C.textDim });
      for (let j = 0; j < N; j++) {
        const tk = SEQ_TOKENS[j];
        const cols = s05CompactColors(tk.type);
        const x = S05.inX + inPitch * j;
        fillRound(ctx, x, S05.inY, S05.inW, S05.inH, 2, cols.fill, cols.stroke, 1);
      }
      ctx.restore();
    }
    // 最后一个位置（S02）高亮 + 预测提示（15.5 起）
    const hlA = fadeIn(t, 15.5, 0.5);
    if (hlA > 0) {
      ctx.save();
      ctx.globalAlpha = hlA;
      ctx.shadowColor = withAlpha(C.attention, 0.8);
      ctx.shadowBlur = 16;
      roundRectPath(ctx, lastCellX - 4, 158, S05.inW + 8, 56, 4);
      ctx.strokeStyle = C.attention;
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
      ctx.save();
      ctx.globalAlpha = hlA;
      drawGlow(ctx, lastCellX + S05.inW / 2, 186, 46, C.attention, 0.2);
      text(ctx, '位置 ' + N + '（S02）→ 预测第 1 个回答 token', lastCellX + S05.inW, 152, { size: 18, weight: 600, color: C.attention, align: 'right' });
      ctx.restore();
    }
    // ---- 并行徽标 ----
    if (badgeA > 0) {
      ctx.save();
      ctx.globalAlpha = badgeA;
      const waveActive = pulseSoft(clamp((t - 2.0) / 7.2, 0, 1));
      if (waveActive > 0) drawGlow(ctx, 916, 238, 130, C.attention, 0.10 * waveActive);
      fillRound(ctx, 820, 222, 192, 32, 3, 'rgba(245,164,60,0.10)', withAlpha(C.attention, 0.7), 1);
      text(ctx, '并行 · 1 次前向', 916, 245, { size: 20, weight: 600, color: C.attention, align: 'center' });
      ctx.restore();
    }
    // ---- 流程标签 ----
    if (flowA > 0) {
      text(ctx, N + ' 条并行通道 · 一次前向穿过 6 层（示意）', 168, 268, { size: 18, weight: 500, color: C.textDim, alpha: flowA });
      text(ctx, '6 层并行通道（示意）· ' + N + ' tokens 同时进入', 168, 744, { size: 18, weight: 500, color: C.textDim, alpha: flowA });
    }
    // ---- 6 条层带 ----
    for (let i = 0; i < 6; i++) {
      const ly = S05.layerY0 + i * S05.layerPitch;
      const lIntro = fadeIn(t, 0.5 + i * 0.08, 0.7);
      if (lIntro <= 0) continue;
      const winStart = 3.0 + i, winEnd = 4.0 + i;
      let act = 0;
      if (t >= winStart && t < winEnd) {
        act = clamp((t - winStart) / 0.08, 0, 1) * clamp((winEnd - t) / 0.08, 0, 1);
      }
      ctx.save();
      ctx.globalAlpha = lIntro;
      if (act > 0) drawGlow(ctx, S05.bandX + S05.bandW / 2, ly + S05.bandH / 2, S05.bandW * 0.55, C.attention, 0.08 * act);
      fillRound(ctx, S05.bandX, ly, S05.bandW, S05.bandH, 3, 'rgba(18,27,48,0.72)', mixHex(C.line, C.attention, 0.65 * act), 1 + 0.5 * act);
      if (act > 0) {
        roundRectPath(ctx, S05.bandX, ly, S05.bandW, S05.bandH, 3);
        ctx.fillStyle = withAlpha(C.attention, 0.16 * act);
        ctx.fill();
        // 内部横向扫描线（0.5s）
        const lp = clamp((t - winStart) / 0.5, 0, 1);
        if (lp < 1) {
          const sy = ly + 6 + lp * (S05.bandH - 12);
          ctx.save();
          ctx.shadowColor = withAlpha(C.attention, 0.9);
          ctx.shadowBlur = 14;
          const g = ctx.createLinearGradient(S05.bandX, 0, S05.bandX + S05.bandW, 0);
          g.addColorStop(0, withAlpha(C.attention, 0));
          g.addColorStop(0.15, withAlpha(C.attention, 0.85 * act * (1 - lp * 0.5)));
          g.addColorStop(0.85, withAlpha(C.attention, 0.85 * act * (1 - lp * 0.5)));
          g.addColorStop(1, withAlpha(C.attention, 0));
          ctx.strokeStyle = g;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(S05.bandX + 8, sy);
          ctx.lineTo(S05.bandX + S05.bandW - 8, sy);
          ctx.stroke();
          ctx.restore();
        }
      }
      // 层标签 L1..L6
      text(ctx, 'L' + (i + 1), 132, ly + 35, { size: 24, weight: 700, color: mixHex(C.textDim, C.attention, act), align: 'center', shadow: act > 0 ? withAlpha(C.attention, 0.8 * act) : null, shadowBlur: 12 });
      ctx.restore();
    }
    // ---- 29 条并行通道 ----
    let chAlpha;
    if (t < 2.0) chAlpha = 0.22 * flowA;
    else if (t < 2.6) chAlpha = lerp(0.22, 0.75, easeOutCubic((t - 2.0) / 0.6));
    else if (t < 9.6) chAlpha = 0.75;
    else if (t < 10.2) chAlpha = lerp(0.75, 0.22, easeInOutCubic((t - 9.6) / 0.6));
    else chAlpha = 0.22;
    if (chAlpha > 0) {
      ctx.save();
      ctx.lineWidth = 1.5;
      ctx.lineCap = 'butt';
      for (let j = 0; j < N; j++) {
        const tk = SEQ_TOKENS[j];
        const col = tk.type === 'template' ? C.textDim : (tk.type === 'text' ? C.textToken : C.imageToken);
        const x = laneX0 + lanePitch * j + 0.5;
        ctx.strokeStyle = withAlpha(col, chAlpha);
        ctx.beginPath();
        ctx.moveTo(x, 208);
        ctx.lineTo(x, 712);
        ctx.stroke();
      }
      ctx.restore();
      // 通道顶端亮点
      const lit = clamp((chAlpha - 0.22) / 0.53, 0, 1);
      if (lit > 0) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        for (let j = 0; j < N; j++) {
          const tk = SEQ_TOKENS[j];
          const col = tk.type === 'template' ? C.textDim : (tk.type === 'text' ? C.textToken : C.imageToken);
          const x = laneX0 + lanePitch * j + 0.5;
          drawGlow(ctx, x, 212, 12, col, 0.45 * lit);
          ctx.fillStyle = withAlpha(col, 0.9 * lit);
          ctx.beginPath();
          ctx.arc(x, 212, 2.2, 0, TWO_PI);
          ctx.fill();
        }
        ctx.restore();
      }
    }
    // ---- 激活波前（3.0–9.0）----
    if (t >= 2.6 && t <= 9.15) {
      const envA = clamp(Math.min((t - 2.6) / 0.4, (9.15 - t) / 0.15), 0, 1);
      let wy;
      if (t < 3.0) wy = S05.waveY0;
      else wy = S05.waveY0 + (t - 3.0) * 75;
      wy = Math.min(wy, S05.waveY1);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = envA;
      // 水平光带（高 10px）
      const gb = ctx.createLinearGradient(0, wy - 5, 0, wy + 5);
      gb.addColorStop(0, 'rgba(245,164,60,0)');
      gb.addColorStop(0.5, 'rgba(245,164,60,0.42)');
      gb.addColorStop(1, 'rgba(245,164,60,0)');
      ctx.fillStyle = gb;
      ctx.fillRect(168, wy - 5, 872, 10);
      // 亮线
      ctx.shadowColor = 'rgba(255,205,130,0.9)';
      ctx.shadowBlur = 16;
      ctx.strokeStyle = 'rgba(255,214,150,0.85)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(176, wy);
      ctx.lineTo(1032, wy);
      ctx.stroke();
      // 两端三角
      ctx.fillStyle = 'rgba(255,214,150,0.9)';
      ctx.beginPath();
      ctx.moveTo(168, wy); ctx.lineTo(178, wy - 4); ctx.lineTo(178, wy + 4); ctx.closePath(); ctx.fill();
      ctx.beginPath();
      ctx.moveTo(1040, wy); ctx.lineTo(1030, wy - 4); ctx.lineTo(1030, wy + 4); ctx.closePath(); ctx.fill();
      ctx.restore();
    }
    // ---- KV Cache 面板 ----
    // 统计已填格数（唯一真相）
    let filledCount = 0;
    if (t >= 3.0) {
      for (let i = 0; i < 6; i++) {
        for (let j = 0; j < N; j++) {
          if (t >= 3.0 + i + j / N) filledCount++;
        }
      }
    }
    if (panelA > 0) {
      ctx.save();
      ctx.globalAlpha = panelA;
      fillRound(ctx, 1088, 170, 448, 642, 3, 'rgba(10,15,28,0.6)', C.lineSoft, 1);
      drawCornerBrackets(ctx, 1088, 170, 448, 642, withAlpha(C.imageToken, 0.35), 12, 2);
      text(ctx, 'KV Cache · 键值缓存', 1100, 200, { size: 24, weight: 700, color: C.text });
      text(ctx, '6 层 × ' + N + ' token = ' + (6 * N) + ' 格', 1100, 232, { size: 18, weight: 500, color: C.textDim });
      // 网格（6 行 × N 列，列宽/居中自适应）
      for (let i = 0; i < 6; i++) {
        const rowWinAct = (t >= 3.0 + i && t < 4.0 + i) ? clamp((t - (3.0 + i)) / 0.08, 0, 1) * clamp(((4.0 + i) - t) / 0.08, 0, 1) : 0;
        for (let j = 0; j < N; j++) {
          const tk = SEQ_TOKENS[j];
          const col = tk.type === 'template' ? '#8598b8' : (tk.type === 'text' ? C.textToken : C.imageToken);
          const x = kvX0 + j * (kvCellW + kvGap);
          const y = 264 + i * 38;
          const tFill = 3.0 + i + j / N;
          if (t >= tFill) {
            ctx.fillStyle = withAlpha(col, 0.85);
            ctx.fillRect(x, y, kvCellW, 30);
            const age = t - tFill;
            if (age < 0.15) {
              ctx.save();
              ctx.globalCompositeOperation = 'lighter';
              ctx.fillStyle = withAlpha(col, 0.6 * (1 - age / 0.15));
              ctx.fillRect(x, y, kvCellW, 30);
              ctx.restore();
            }
          } else {
            ctx.fillStyle = '#0c1322';
            ctx.fillRect(x, y, kvCellW, 30);
            ctx.strokeStyle = '#16223a';
            ctx.lineWidth = 1;
            ctx.strokeRect(x + 0.5, y + 0.5, kvCellW - 1, 29);
          }
        }
        // 行标签
        text(ctx, 'L' + (i + 1), 1128, 284 + i * 38, { size: 18, weight: 500, color: mixHex(C.textDim, C.attention, rowWinAct), align: 'right' });
      }
      // 读数
      const done = t >= 9.0;
      const readCol = done ? C.imageToken : C.text;
      if (done) {
        const gp = clamp((t - 9.0) / 0.4, 0, 1);
        if (gp < 1) {
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          drawGlow(ctx, 1328, 544, 170, C.imageToken, 0.22 * (1 - gp));
          ctx.restore();
        }
      }
      text(ctx, 'KV ' + filledCount + ' / ' + (6 * N), 1328, 560, { size: 42, weight: 700, color: readCol, align: 'center', shadow: done ? withAlpha(C.imageToken, 0.45) : null, shadowBlur: 14 });
      text(ctx, '每层 ' + N + ' 格 · 6 层 = ' + (6 * N) + ' 格', 1328, 596, { size: 18, weight: 500, color: C.textDim, align: 'center' });
      const cacheA = fadeIn(t, 10.0, 0.6);
      if (cacheA > 0) {
        text(ctx, '已缓存 → 解码时直接复用，不再重算', 1328, 630, { size: 18, weight: 500, color: C.imageToken, align: 'center', alpha: cacheA });
      }
      // 底部列类型图例
      const legend = [
        { color: '#8598b8', label: '模板列' },
        { color: C.textToken, label: '文本列' },
        { color: C.imageToken, label: '图像列' }
      ];
      let lx = 1100;
      legend.forEach(function (lg) {
        ctx.fillStyle = withAlpha(lg.color, 0.85);
        roundRectPath(ctx, lx, 692, 12, 12, 2);
        ctx.fill();
        text(ctx, lg.label, lx + 20, 704, { size: 18, weight: 500, color: C.textDim });
        lx += 20 + measure(ctx, lg.label, 18, 500) + 26;
      });
      text(ctx, '一行 = 一层 · 一列 = 一个 token', 1100, 744, { size: 18, weight: 500, color: C.textDim });
      ctx.restore();
    }
    // ---- 底部对比条（12.0–12.8 淡入）----
    const barA = fadeIn(t, 12.0, 0.8);
    if (barA > 0) {
      const dy = (1 - barA) * 6;
      const flashL = pulseWin(t, 12.8, 13.4);
      const flashR = pulseWin(t, 13.4, 14.0);
      ctx.save();
      ctx.globalAlpha = barA;
      // 左 chip：预填充
      if (flashL > 0) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        drawGlow(ctx, 322, 783 + dy, 240, C.attention, 0.14 * flashL);
        ctx.restore();
      }
      fillRound(ctx, 88, 754 + dy, 468, 58, 3, C.panel, mixHex(C.line, C.attention, flashL), 1 + flashL);
      const dotsStartX = 322 - ((N - 1) * 15) / 2;
      for (let k = 0; k < N; k++) {
        const tk = SEQ_TOKENS[k];
        const col = tk.type === 'template' ? '#8598b8' : (tk.type === 'text' ? C.textToken : C.imageToken);
        ctx.fillStyle = withAlpha(col, 0.9);
        ctx.beginPath();
        ctx.arc(dotsStartX + k * 15, 770 + dy, 2.2, 0, TWO_PI);
        ctx.fill();
      }
      text(ctx, '预填充：' + N + ' token 并行 · 1 次前向', 322, 798 + dy, { size: 20, weight: 600, color: C.text, align: 'center' });
      // 右 chip：解码
      if (flashR > 0) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        drawGlow(ctx, 806, 783 + dy, 240, C.output, 0.14 * flashR);
        ctx.restore();
      }
      fillRound(ctx, 572, 754 + dy, 468, 58, 3, C.panel, mixHex(C.line, C.output, flashR), 1 + flashR);
      const comp = t >= 12.0 ? clamp(Math.floor((t - 12.0) / 0.06) + 1, 0, OUTPUT_COUNT) : 0;
      const segStartX = 806 - ((OUTPUT_COUNT * 30 - 6) / 2);
      for (let k = 0; k < OUTPUT_COUNT; k++) {
        const sx = segStartX + k * 30;
        let fill, stroke;
        if (k < comp - 1) { fill = C.output; stroke = C.output; }
        else if (k === comp - 1) { fill = C.attention; stroke = C.attention; }
        else { fill = '#0e1626'; stroke = C.lineSoft; }
        fillRound(ctx, sx, 766 + dy, 24, 8, 1, fill, stroke, 1);
      }
      text(ctx, '解码：每步 1 token · ' + OUTPUT_COUNT + ' 步串行', 806, 798 + dy, { size: 20, weight: 600, color: C.text, align: 'center' });
      ctx.restore();
    }
  }


  // ---------- 幕 06 decode · 自回归解码（24s）----------
  const S06 = {
    inX: 106, inY: 160, inW: 36, inH: 72,
    inPitch: TOKEN_COUNT > 1 ? (1234 - 106 - 36) / (TOKEN_COUNT - 1) : 39,
    outX: 106, outY: 300, outW: 84, outH: 68, outPitch: 94,
    panel: { x: 1260, y: 170, w: 276, h: 642 },
    termFrom: DATA.decode.terminalFrom
  };
  function s06InCenter(pos) { return { x: S06.inX + (pos - 1) * S06.inPitch + S06.inW / 2, y: S06.inY + S06.inH / 2 }; }
  function s06InBottom(pos) { return { x: s06InCenter(pos).x, y: S06.inY + S06.inH }; }
  function s06OutCenter(k) { return { x: S06.outX + (k - 1) * S06.outPitch + S06.outW / 2, y: S06.outY + S06.outH / 2 }; }
  function s06OutTop(k) { return { x: s06OutCenter(k).x, y: S06.outY }; }
  function getDecodeFrame(t) {
    const D = DATA.decode;
    if (t >= S06.termFrom) {
      const terminalQuery = D.steps > 1 ? DATA.outputTokens[D.steps - 2].id : 'S02';
      return { mode: 'terminal', step: D.steps, off: D.subBeats.end, sub: 'end', generated: D.steps, kvCount: D.kvFinal, query: terminalQuery };
    }
    if (t < D.start) {
      return { mode: 'intro', step: 0, off: 0, sub: 'pre', generated: 0, kvCount: D.kvAfterPrefill, query: 'S02' };
    }
    const s = Math.min(D.steps, Math.floor((t - D.start) / D.stepSpan) + 1);
    const off = t - (D.start + (s - 1) * D.stepSpan);
    const sub = off < 0.35 ? 'a' : (off < 0.90 ? 'b' : (off < 1.35 ? 'c' : (off < 1.60 ? 'd' : 'e')));
    const generated = (sub === 'd' || sub === 'e') ? s : s - 1;
    const kvCount = D.kvAfterPrefill + D.kvPerStep * generated;
    const query = s === 1 ? 'S02' : DATA.outputTokens[s - 2].id;
    return { mode: 'step', step: s, off: off, sub: sub, generated: generated, kvCount: kvCount, query: query };
  }
  function fmtWeight(w) { return w.toFixed(2).replace(/^0/, ''); }
  function strokePartialQuad(ctx, p0, c, p1, g, color, lw, alpha, shadow) {
    if (g <= 0) return null;
    const N = 36;
    const pts = [];
    let total = 0;
    for (let i = 0; i <= N; i++) {
      const pt = quadPoint(p0, c, p1, i / N);
      if (i > 0) total += Math.hypot(pt.x - pts[i - 1].x, pt.y - pts[i - 1].y);
      pts.push(pt);
    }
    const target = total * clamp(g, 0, 1);
    let acc = 0;
    let tip = pts[0];
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = lw;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.globalAlpha = ctx.globalAlpha * clamp(alpha, 0, 1);
    if (shadow !== false) {
      ctx.shadowColor = withAlpha(C.attention, 0.5 * clamp(alpha, 0, 1));
      ctx.shadowBlur = 8;
    }
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i <= N; i++) {
      const seg = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
      if (acc + seg >= target) {
        const f = seg > 0 ? (target - acc) / seg : 0;
        tip = { x: lerp(pts[i - 1].x, pts[i].x, f), y: lerp(pts[i - 1].y, pts[i].y, f) };
        ctx.lineTo(tip.x, tip.y);
        break;
      }
      acc += seg;
      ctx.lineTo(pts[i].x, pts[i].y);
      tip = pts[i];
    }
    ctx.stroke();
    ctx.restore();
    return tip;
  }
  function renderDecode(ctx, t, env) {
    const D = DATA.decode;
    const fr = getDecodeFrame(t);
    const mode = fr.mode, step = fr.step, off = fr.off, sub = fr.sub, generated = fr.generated, query = fr.query;
    const fadeE = (mode === 'step' && sub === 'e') ? 1 - clamp((off - 1.60) / 0.15, 0, 1) : 1;
    const isStep = mode === 'step';
    // ============ 顶部输入序列（已缓存）============
    text(ctx, '已缓存的输入 · ' + TOKEN_COUNT + ' tokens', S06.inX, 146, { size: 18, weight: 500, color: C.textDim });
    for (let p = 1; p <= TOKEN_COUNT; p++) {
      const tk = SEQ_TOKENS[p - 1];
      const x = S06.inX + (p - 1) * S06.inPitch;
      ctx.save();
      drawTypeToken(ctx, x, S06.inY, S06.inW, S06.inH, tk.id, tk.type, 'filled', { radius: 2 });
      ctx.restore();
    }
    // 输出计数与输入标签同一行、靠右对齐（避让输出行上方用于注意力弧/权重标签的走廊）
    text(ctx, '输出（已生成 ' + generated + ' / ' + OUTPUT_COUNT + '）', 1234, 146, { size: 18, weight: 500, color: C.textDim, align: 'right' });
    // ============ 输出行 ============
    for (let k = 1; k <= OUTPUT_COUNT; k++) {
      const x = S06.outX + (k - 1) * S06.outPitch;
      const y = S06.outY;
      const cx = x + S06.outW / 2;
      if (k <= generated) {
        const age = isStep && k === step ? (off - 1.35) : 1;
        const popP = isStep && k === step ? easeOutCubic(clamp(age / 0.2, 0, 1)) : 1;
        const flash = isStep && k === step ? 1 - clamp(age / 0.35, 0, 1) : 0;
        ctx.save();
        ctx.translate(cx, y + S06.outH / 2);
        ctx.scale(lerp(0.9, 1, popP), lerp(0.9, 1, popP));
        ctx.translate(-cx, -(y + S06.outH / 2));
        if (flash > 0) drawGlow(ctx, cx, y + S06.outH / 2, 64, C.output, 0.32 * flash);
        fillRound(ctx, x, y, S06.outW, S06.outH, 3, withAlpha(C.output, 0.12), C.output, 1 + flash * 0.6);
        text(ctx, outId(k), cx, y + 24, { size: 18, weight: 600, color: C.output, align: 'center' });
        text(ctx, DATA.outputTokens[k - 1].text, cx, y + 54, { size: 26, weight: 700, color: C.output, align: 'center' });
        ctx.restore();
      } else if (isStep && k === step && (sub === 'a' || sub === 'b')) {
        // 查询子拍：琥珀虚线预告
        const qp = sub === 'a' ? pulseSoft(off / 0.35) : 0;
        ctx.save();
        roundRectPath(ctx, x, y, S06.outW, S06.outH, 3);
        ctx.fillStyle = withAlpha(C.attention, 0.05 + 0.04 * qp);
        ctx.fill();
        ctx.setLineDash([6, 4]);
        ctx.strokeStyle = withAlpha(C.attention, 0.7 + 0.3 * qp);
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.restore();
      } else if (isStep && k === step && sub === 'c') {
        // 预测子拍：青色实线预告（不写文本）
        ctx.save();
        roundRectPath(ctx, x, y, S06.outW, S06.outH, 3);
        ctx.fillStyle = withAlpha(C.output, 0.05);
        ctx.fill();
        ctx.strokeStyle = C.output;
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.restore();
      } else {
        ctx.save();
        roundRectPath(ctx, x, y, S06.outW, S06.outH, 3);
        ctx.fillStyle = 'rgba(12,19,34,0.25)';
        ctx.fill();
        ctx.setLineDash([5, 4]);
        ctx.strokeStyle = 'rgba(70,214,228,0.35)';
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.restore();
      }
    }
    // ============ 输出句区 ============
    text(ctx, '回答（逐 token 增长）', 106, 414, { size: 18, weight: 500, color: C.textDim });
    const sentence = DATA.outputTokens.slice(0, generated).map(function (o) { return o.text; }).join('');
    if (sentence) {
      text(ctx, sentence, 106, 456, { size: 34, weight: 700, color: C.output });
    }
    // ============ 步骤大读数 ============
    (function () {
      const size = 52, weight = 700;
      const p1 = '步 ';
      const p2 = pad2(step);
      const p3 = ' / ' + D.steps;
      setFont(ctx, size, weight);
      const w1 = ctx.measureText(p1).width, w2 = ctx.measureText(p2).width;
      text(ctx, p1, 106, 592, { size: size, weight: weight, color: C.text });
      text(ctx, p2, 106 + w1, 592, { size: size, weight: weight, color: C.attention });
      text(ctx, p3, 106 + w1 + w2, 592, { size: size, weight: weight, color: C.text });
    })();
    // ============ 查询 / 预测双箱 ============
    const boxA = { x: 106, y: 620, w: 380, h: 72 };
    const boxB = { x: 566, y: 620, w: 380, h: 72 };
    // 箱 A
    const qBorder = isStep && sub === 'a' ? pulseSoft(off / 0.35) : 0;
    fillRound(ctx, boxA.x, boxA.y, boxA.w, boxA.h, 3, C.panel, qBorder > 0 ? mixHex(C.line, C.attention, 0.6 * qBorder) : C.line, 1);
    let prefixA, valueA, valueAColor;
    if (mode === 'intro') {
      prefixA = '输入：'; valueA = 'S02 <|assistant|>'; valueAColor = C.textDim;
    } else if (mode === 'terminal') {
      const lastOut = DATA.outputTokens[D.steps - 2];
      prefixA = '输入：';
      valueA = D.steps > 1 && lastOut ? outId(D.steps - 1) + '「' + lastOut.text + '」' : 'S02 <|assistant|>';
      valueAColor = C.text;
    } else {
      prefixA = '输入：';
      valueA = step === 1 ? 'S02 <|assistant|>' : outId(step - 1) + '「' + DATA.outputTokens[step - 2].text + '」';
      valueAColor = C.text;
    }
    (function () {
      setFont(ctx, 24, 600);
      const wp = ctx.measureText(prefixA).width, wv = ctx.measureText(valueA).width;
      const startX = boxA.x + boxA.w / 2 - (wp + wv) / 2;
      text(ctx, prefixA, startX, 664, { size: 24, weight: 600, color: C.textDim });
      text(ctx, valueA, startX + wp, 664, { size: 24, weight: 600, color: valueAColor });
    })();
    // 箭头（b 子拍：琥珀渐变流动点）
    const arrowY = 656;
    if (isStep && sub === 'b') {
      const ga = ctx.createLinearGradient(486, 0, 566, 0);
      ga.addColorStop(0, withAlpha(C.attention, 0.35));
      ga.addColorStop(0.5, withAlpha(C.attention, 0.9));
      ga.addColorStop(1, withAlpha(C.attention, 0.35));
      ctx.save();
      ctx.strokeStyle = ga;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(486, arrowY);
      ctx.lineTo(558, arrowY);
      ctx.stroke();
      arrowHead(ctx, 566, arrowY, 0, 10, C.attention, 1);
      for (let k = 0; k < 3; k++) {
        const ph = ((off - 0.35) * 1.8 + k / 3) % 1;
        const px = 490 + ph * 68;
        drawGlow(ctx, px, arrowY, 14, C.attention, 0.6 * Math.sin(Math.PI * ph));
        ctx.fillStyle = withAlpha('#ffe0a8', 0.9 * Math.sin(Math.PI * ph));
        ctx.beginPath();
        ctx.arc(px, arrowY, 2.6, 0, TWO_PI);
        ctx.fill();
      }
      ctx.restore();
    } else {
      ctx.save();
      ctx.strokeStyle = C.line;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(486, arrowY);
      ctx.lineTo(558, arrowY);
      ctx.stroke();
      arrowHead(ctx, 566, arrowY, 0, 9, C.line, 1);
      ctx.restore();
    }
    // 箱 B
    const bDashed = mode === 'intro' || (isStep && (sub === 'a' || sub === 'b'));
    const bSolid = (isStep && (sub === 'c' || sub === 'd' || sub === 'e')) || mode === 'terminal';
    roundRectPath(ctx, boxB.x, boxB.y, boxB.w, boxB.h, 3);
    ctx.fillStyle = C.panel;
    ctx.fill();
    if (bDashed) {
      ctx.save();
      ctx.setLineDash([5, 4]);
      ctx.strokeStyle = 'rgba(133,152,184,0.55)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.restore();
    } else {
      ctx.save();
      ctx.shadowColor = withAlpha(C.output, 0.45);
      ctx.shadowBlur = 12;
      ctx.strokeStyle = C.output;
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.restore();
    }
    let prefixB, valueB, valueBColor;
    if (mode === 'intro') {
      prefixB = ''; valueB = '等待第 1 步'; valueBColor = C.textDim;
    } else if (mode === 'terminal') {
      const lastToken = DATA.outputTokens[D.steps - 1];
      prefixB = '输出：'; valueB = outId(D.steps) + '「' + (lastToken ? lastToken.text : '') + '」'; valueBColor = C.output;
    } else if (sub === 'a' || sub === 'b') {
      prefixB = ''; valueB = '打分中…'; valueBColor = C.textDim;
    } else {
      prefixB = '预测：'; valueB = outId(step) + '「' + DATA.outputTokens[step - 1].text + '」'; valueBColor = C.output;
    }
    (function () {
      setFont(ctx, 24, 600);
      const wp = prefixB ? ctx.measureText(prefixB).width : 0;
      const wv = ctx.measureText(valueB).width;
      const startX = boxB.x + boxB.w / 2 - (wp + wv) / 2;
      if (prefixB) text(ctx, prefixB, startX, 664, { size: 24, weight: 600, color: bDashed ? C.textDim : C.output });
      text(ctx, valueB, startX + wp, 664, { size: 24, weight: 600, color: valueBColor });
    })();
    // ============ 解码进度条 ============
    text(ctx, '解码进度 · 每步 1 个 token', 106, 748, { size: 18, weight: 500, color: C.textDim });
    for (let k = 1; k <= OUTPUT_COUNT; k++) {
      const x = 106 + (k - 1) * 94;
      const y = 762;
      if (k <= generated) {
        fillRound(ctx, x, y, 84, 10, 2, C.output, C.output, 1);
      } else if (isStep && k === step) {
        ctx.save();
        ctx.shadowColor = withAlpha(C.attention, 0.7);
        ctx.shadowBlur = 10;
        fillRound(ctx, x, y, 84, 10, 2, C.attention, C.attention, 1);
        ctx.restore();
      } else {
        fillRound(ctx, x, y, 84, 10, 2, '#0e1626', C.lineSoft, 1);
      }
    }
    // ============ 右侧面板 ============
    const PN = S06.panel;
    fillRound(ctx, PN.x, PN.y, PN.w, PN.h, 3, 'rgba(10,15,28,0.6)', C.lineSoft, 1);
    text(ctx, '本步注意力焦点', 1272, 198, { size: 20, weight: 600, color: C.textDim });
    text(ctx, 'STEP ' + pad2(step) + '/' + pad2(D.steps), 1524, 198, { size: 18, weight: 600, color: C.attention, align: 'right' });
    const targets = isStep ? DATA.attention[step - 1].targets : null;
    // ---- 焦点列表 ----
    if (mode === 'terminal') {
      text(ctx, '解码完成 · ' + D.steps + ' 步串行', 1272, 250, { size: 20, weight: 500, color: C.textDim });
    } else if (isStep && sub !== 'a') {
      for (let k = 0; k < targets.length; k++) {
        const tg = targets[k];
        const tAppear = 0.35 + 0.03 * k;
        const rowA = easeOutCubic(clamp((off - tAppear) / 0.12, 0, 1));
        if (rowA <= 0) continue;
        const tk = TOKENS[tg.id];
        const baseY = 232 + 33 * k;
        const dxIn = (1 - rowA) * 6;
        ctx.save();
        ctx.globalAlpha = rowA;
        // ID（输出 token 以 O·01 形式显示，避免与数字 0 混淆）
        text(ctx, outDisplay(tg.id), 1272 + dxIn, baseY, { size: 18, weight: 600, color: tokenIdColor(tk.type) });
        // 语义短名（输出 ID 多一个间隔点后短名起始右移到 1320，宽度 72 仍可容纳「灯塔」「扫过」等四字）
        const shortSize = fittedSize(ctx, tk.short, 18, 500, 72, 18);
        text(ctx, tk.short, 1320 + dxIn, baseY, { size: shortSize, weight: 500, color: C.textDim });
        // 权重条
        const barW = 88 * Math.min(tg.weight / 0.55, 1);
        fillRound(ctx, 1400, baseY - 11, 88, 8, 1, withAlpha(C.attention, 0.12), null, 0);
        fillRound(ctx, 1400, baseY - 11, Math.max(2, barW * easeOutCubic(clamp((off - tAppear) / 0.25, 0, 1))), 8, 1, C.attention, null, 0);
        // 权重数字
        text(ctx, fmtWeight(tg.weight), 1524, baseY, { size: 18, weight: 600, color: C.attention, align: 'right' });
        ctx.restore();
      }
    }
    // ---- 图像记忆小地图 ----
    text(ctx, '图像记忆 · 16 patch', 1272, 462, { size: 18, weight: 500, color: C.textDim });
    text(ctx, '（KV 已缓存）', 1272, 484, { size: 18, weight: 500, color: C.textDim });
    const patchHi = {};
    if (isStep && off >= 0.35) {
      for (let k = 0; k < targets.length; k++) {
        const tg = targets[k];
        const tk = TOKENS[tg.id];
        if (tk.type !== 'image') continue;
        const tAppear = 0.35 + 0.04 * k;
        const grow = easeOutCubic(clamp((off - tAppear) / 0.25, 0, 1)) * fadeE;
        if (grow > 0) patchHi[tk.patchIndex] = { weight: tg.weight, g: grow };
      }
    }
    for (let k = 0; k < 16; k++) {
      const col = k % 4, row = Math.floor(k / 4);
      const x = 1272 + col * 50, y = 502 + row * 50;
      const cx = x + 22, cy = y + 22;
      const hi = patchHi[k];
      if (hi) drawGlow(ctx, cx, cy, 12 + 40 * hi.weight, C.attention, 0.32 * hi.g);
      fillRound(ctx, x, y, 44, 44, 3, withAlpha(C.imageToken, 0.10 + (hi ? 0.05 * hi.g : 0)), withAlpha(C.imageToken, 0.35), 1);
      if (hi) {
        const alpha = Math.min(1, 0.35 + 1.2 * hi.weight) * hi.g;
        ctx.save();
        ctx.shadowColor = withAlpha(C.attention, 0.8 * hi.g);
        ctx.shadowBlur = 14 * hi.g;
        roundRectPath(ctx, x, y, 44, 44, 3);
        ctx.strokeStyle = withAlpha(C.attention, alpha);
        ctx.lineWidth = 2 + 6 * hi.weight;
        ctx.stroke();
        ctx.restore();
      }
      text(ctx, DATA.patches[k].id, cx, y + 27, { size: 18, weight: 600, color: hi && hi.g > 0.5 ? '#ffffff' : C.imageToken, align: 'center' });
    }
    // ---- KV 计数 ----
    text(ctx, 'KV Cache 已缓存', 1272, 716, { size: 18, weight: 500, color: C.textDim });
    let kvText;
    if (mode === 'intro') kvText = D.kvAfterPrefill + ' 格';
    else if (mode === 'terminal') kvText = D.kvFinal + ' 格';
    else if (sub === 'd') {
      const before = D.kvAfterPrefill + D.kvPerStep * (step - 1);
      const animP = easeOutCubic(clamp((off - 1.35) / 0.25, 0, 1));
      const animVal = Math.round(before + D.kvPerStep * animP);
      kvText = before + ' → ' + animVal + ' 格';
    } else if (sub === 'e') kvText = (D.kvAfterPrefill + D.kvPerStep * step) + ' 格';
    else kvText = (D.kvAfterPrefill + D.kvPerStep * (step - 1)) + ' 格';
    text(ctx, kvText, 1272, 758, { size: 30, weight: 700, color: C.text });
    text(ctx, '每步 +6 格（6 层×1 token）', 1272, 792, { size: 18, weight: 500, color: C.textDim });

    // ============ 注意力走廊：查询环、弧线、自注意力圆环、权重标签 ============
    if (isStep) {
      // 查询槽圆环（a 脉冲，b–e 保持并在 e 渐隐）
      const qIsInput = step === 1;
      const qCenter = qIsInput ? { x: s06InCenter(TOKEN_COUNT).x, y: 196 } : { x: s06OutCenter(step - 1).x, y: 334 };
      let qR, qA, qLW;
      if (off < 0.35) {
        const qp = off / 0.35;
        qR = 25 + 7 * Math.sin(Math.PI * qp);
        qA = 0.9;
        qLW = 2.6;
      } else {
        qR = 25;
        qA = 0.72 * fadeE;
        qLW = 2.2;
      }
      if (qA > 0) {
        // a 子拍为脉冲查询环；b 起保留较淡的查询环，若同槽为自注意力目标则由更粗的加权圆环覆盖其上
        const underSelf = off >= 0.35 && targets.some(function (tg) { return tg.id === query; });
        const drawA = underSelf ? qA * 0.6 : qA;
        if (off < 0.35) drawGlow(ctx, qCenter.x, qCenter.y, qR + 12, C.attention, 0.22 * qA);
        ctx.save();
        ctx.strokeStyle = withAlpha(C.attention, drawA);
        ctx.lineWidth = underSelf ? 1.6 : qLW;
        ctx.beginPath();
        ctx.arc(qCenter.x, qCenter.y, qR, 0, TWO_PI);
        ctx.stroke();
        ctx.restore();
      }
      if (off >= 0.35) {
        const items = [];
        const labelGroups = { in: [], out: [] };
        for (let k = 0; k < targets.length; k++) {
          const tg = targets[k];
          const tk = TOKENS[tg.id];
          const isSelf = (tg.id === query);
          const g = easeOutCubic(clamp((off - (0.35 + 0.04 * k)) / 0.25, 0, 1));
          if (g <= 0) continue;
          const alpha = (0.30 + 0.65 * tg.weight) * fadeE * clamp(g * 1.35, 0, 1);
          const lw = 1.5 + 4.5 * tg.weight;
          if (isSelf) {
            // 自注意力圆环（槽位中心）
            const c = s06OutCenter(tk.step);
            items.push({ kind: 'ring', weight: tg.weight, g: g, lw: 3 + 4 * tg.weight, color: withAlpha(C.attention, (0.45 + 0.55 * tg.weight) * fadeE * clamp(g * 1.25, 0, 1)), center: c, rawAlpha: (0.45 + 0.55 * tg.weight) * fadeE * clamp(g * 1.25, 0, 1), token: tk });
            // 圆环标签：置于圆环正上方走廊内，避免压到右侧相邻输出槽（规格坐标 cx+30 会覆盖下一槽左上角）
            items.push({ kind: 'ringlabel', weight: tg.weight, g: g, x: c.x, y: 286 });
          } else {
            // 弧线
            let p0, p1, ctrl, side;
            const dx = (tk.type === 'output') ? (s06OutCenter(tk.step).x - (step === 1 ? s06InCenter(TOKEN_COUNT).x : s06OutCenter(step - 1).x)) : (s06InCenter(tk.position).x - (step === 1 ? s06InCenter(TOKEN_COUNT).x : s06OutCenter(step - 1).x));
            if (tk.type === 'output') {
              p1 = s06OutTop(tk.step); side = 'out';
            } else {
              p1 = s06InBottom(tk.position); side = 'in';
            }
            if (step === 1) {
              p0 = s06InBottom(TOKEN_COUNT);
              ctrl = { x: (p0.x + p1.x) / 2, y: 232 + 34 + Math.min(0.04 * Math.abs(p1.x - p0.x), 22) };
            } else {
              p0 = s06OutTop(step - 1);
              if (side === 'in') ctrl = { x: (p0.x + p1.x) / 2, y: 246 + Math.min(0.04 * Math.abs(p1.x - p0.x), 12) };
              else ctrl = { x: (p0.x + p1.x) / 2, y: 300 - 20 - Math.min(0.05 * Math.abs(p1.x - p0.x), 26) };
            }
            items.push({ kind: 'arc', weight: tg.weight, g: g, lw: lw, alpha: alpha, p0: p0, ctrl: ctrl, p1: p1, side: side, rawAlpha: (0.30 + 0.65 * tg.weight) * fadeE });
            labelGroups[side].push({ x: p1.x, weight: tg.weight, g: g, fadeE: fadeE });
          }
        }
        // 弧线按权重升序绘制（最重最后）
        items.filter(function (it) { return it.kind === 'arc'; }).sort(function (a, b) { return a.weight - b.weight; }).forEach(function (it) {
          const a = it.rawAlpha * clamp(it.g * 1.35, 0, 1);
          // 起点与末端 4px 实心圆点
          ctx.save();
          ctx.fillStyle = withAlpha(C.attention, a);
          ctx.beginPath();
          ctx.arc(it.p0.x, it.p0.y, 4, 0, TWO_PI);
          ctx.fill();
          ctx.restore();
          const tip = strokePartialQuad(ctx, it.p0, it.ctrl, it.p1, it.g, C.attention, it.lw, a, true);
          if (tip) {
            ctx.save();
            ctx.fillStyle = withAlpha(C.attention, a);
            ctx.beginPath();
            ctx.arc(tip.x, tip.y, 4, 0, TWO_PI);
            ctx.fill();
            ctx.restore();
            // 弧线末端的微光
            if (it.g < 1) drawGlow(ctx, tip.x, tip.y, 18, C.attention, 0.35 * a);
          }
        });
        // 自注意力圆环（按权重升序）
        items.filter(function (it) { return it.kind === 'ring'; }).sort(function (a, b) { return a.weight - b.weight; }).forEach(function (it) {
          const c = it.center;
          const rawA = it.rawAlpha;
          ctx.save();
          drawGlow(ctx, c.x, c.y, 52, C.attention, 0.28 * clamp(it.g, 0, 1) * fadeE);
          ctx.strokeStyle = withAlpha(C.attention, rawA);
          ctx.lineWidth = it.lw;
          ctx.shadowColor = withAlpha(C.attention, 0.7 * rawA);
          ctx.shadowBlur = 12;
          ctx.beginPath();
          ctx.arc(c.x, c.y, 25, -Math.PI / 2, -Math.PI / 2 + TWO_PI * clamp(it.g, 0, 1));
          ctx.stroke();
          ctx.restore();
        });
        // 权重标签
        function drawWeightLabel(cx, cy, w, g, fade) {
          if (g <= 0) return;
          ctx.save();
          ctx.globalAlpha = clamp(g * 1.3, 0, 1) * fade;
          fillRound(ctx, cx - 18, cy - 11, 36, 22, 2, 'rgba(6,9,16,0.82)', withAlpha(C.attention, 0.35), 1);
          text(ctx, fmtWeight(w), cx, cy + 1, { size: 18, weight: 600, color: C.attention, align: 'center', baseline: 'middle' });
          ctx.restore();
        }
        function placeLabels(group, baseY, dir) {
          if (!group.length) return;
          const sorted = group.slice().sort(function (a, b) { return a.x - b.x; });
          const n = sorted.length;
          const xOff = new Array(n).fill(0);
          const yOff = new Array(n).fill(0);
          let chainIdx = 0;
          for (let i = 0; i < n; i++) {
            const gap = i === 0 ? 999 : sorted[i].x - sorted[i - 1].x;
            if (i > 0 && gap < 44) {
              // 相邻标签盒（宽 36）间距不足时各向外挪 2px：相邻 39px 的情形由 3px 提到 6px 间隙
              xOff[i] += 2;
              xOff[i - 1] -= 2;
            }
            if (i > 0 && gap < 40) {
              // 仍可能重叠的标签按输入/输出行方向交替错开 12px（输入只向下、输出只向上，避免压 token 行）
              chainIdx++;
              if (chainIdx % 2 === 1) yOff[i] = dir * 12;
            } else {
              chainIdx = 0;
            }
          }
          for (let i = 0; i < n; i++) {
            drawWeightLabel(sorted[i].x + xOff[i], baseY + yOff[i], sorted[i].weight, sorted[i].g, sorted[i].fadeE);
          }
        }
        placeLabels(labelGroups.in, 250, 1);
        placeLabels(labelGroups.out, 284, -1);
        items.filter(function (it) { return it.kind === 'ringlabel'; }).forEach(function (it) {
          drawWeightLabel(it.x, it.y, it.weight, it.g, fadeE);
        });
      }
    }
  }


  // ---------- 幕 07 output · 输出还原（14s）----------
  function qaIndexRange(qa) {
    const indices = [];
    qa.tokens.forEach(function (id) {
      for (let i = 0; i < DATA.outputTokens.length; i++) {
        if (DATA.outputTokens[i].id === id) { indices.push(i); return; }
      }
    });
    if (!indices.length) return null;
    return { from: Math.min.apply(null, indices), to: Math.max.apply(null, indices) };
  }
  function renderOutput(ctx, t, env) {
    const tokens = DATA.outputTokens;
    const tokenCount = tokens.length;
    const answer = DATA.meta.outputSentence;
    const answerChars = Array.from(answer).length;
    const maxRowW = 1260;
    let fontSize = 46;
    let gap = 12;
    let widths = [];
    let total = 0;
    for (;;) {
      setFont(ctx, fontSize, 700);
      widths = tokens.map(function (tk) { return ctx.measureText(tk.text).width; });
      gap = Math.max(6, Math.round(fontSize * 0.26));
      total = widths.reduce(function (a, b) { return a + b; }, 0) + gap * Math.max(0, tokenCount - 1);
      if (total <= maxRowW || fontSize <= 28) break;
      fontSize -= 2;
    }
    const idSize = Math.max(12, Math.min(18, Math.round(fontSize * 0.39)));
    const startX = 800 - total / 2;
    const pos = [];
    let cursor = startX;
    for (let i = 0; i < tokenCount; i++) {
      pos.push({ x: cursor, w: widths[i], cx: cursor + widths[i] / 2 });
      cursor += widths[i] + gap;
    }
    // 句子柔光（4.0–4.6）
    const soft = pulseWin(t, 4.0, 4.6);
    if (soft > 0) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.translate(800, 282);
      ctx.scale(1, 0.16);
      drawGlow(ctx, 0, 0, 520, C.output, 0.22 * soft);
      ctx.restore();
    }
    // 回答句 token（0.2 + 0.13k，持续 0.35s，淡入 + 上移 10px）
    for (let i = 0; i < tokenCount; i++) {
      const a = easeOutCubic(clamp((t - (0.2 + 0.13 * i)) / 0.35, 0, 1));
      if (a <= 0) continue;
      text(ctx, tokens[i].text, pos[i].x, 300 + (1 - a) * 10, { size: fontSize, weight: 700, color: C.output, alpha: a });
    }
    // ID 标签（2.2 起错峰 0.05s，0.25s 淡入）
    for (let i = 0; i < tokenCount; i++) {
      const idA = fadeIn(t, 2.2 + 0.05 * i, 0.25);
      if (idA <= 0) continue;
      text(ctx, outDisplay(tokens[i].id), pos[i].cx, 340, { size: idSize, weight: 500, color: C.textDim, align: 'center', alpha: idA });
    }
    // 整句括线（3.2–4.0）
    const bp = easeOutCubic(clamp((t - 3.2) / 0.8, 0, 1));
    if (bp > 0) {
      const x1 = startX - 6, x2 = startX + total + 6;
      const xe = lerp(x1, x2, bp);
      ctx.save();
      ctx.strokeStyle = withAlpha(C.output, 0.85);
      ctx.lineWidth = 1.5;
      ctx.lineCap = 'round';
      ctx.shadowColor = withAlpha(C.output, 0.5);
      ctx.shadowBlur = 8;
      ctx.beginPath();
      ctx.moveTo(x1, 362);
      ctx.lineTo(x1, 368);
      const xm = Math.min(xe, x2 - 6);
      ctx.lineTo(xm, 368);
      if (bp > 0.97) {
        ctx.lineTo(x2, 368);
        ctx.lineTo(x2, 362);
      } else {
        ctx.lineTo(xe, 368);
        ctx.lineTo(xe, 363);
      }
      ctx.stroke();
      ctx.restore();
    }
    // 转换标签（4.0–4.6 淡入）
    const cvA = fadeIn(t, 4.0, 0.6);
    if (cvA > 0) {
      text(ctx, tokenCount + ' 个 token → ' + answerChars + ' 个字符 → 1 句回答', 800, 406, { size: 24, weight: 600, color: C.text, align: 'center', alpha: cvA });
    }
    // 回答句短下划线：范围来自每张问答卡的 token 列表
    const qaCards = DATA.qa || [];
    const qaRanges = qaCards.map(qaIndexRange);
    function drawUnderline(range, progress) {
      if (!range || progress <= 0) return;
      const fromPos = pos[range.from];
      const toPos = pos[range.to];
      if (!fromPos || !toPos) return;
      const x1 = fromPos.x, x2 = toPos.x + toPos.w;
      ctx.save();
      ctx.strokeStyle = C.output;
      ctx.lineWidth = 3;
      ctx.lineCap = 'round';
      ctx.shadowColor = withAlpha(C.output, 0.65);
      ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.moveTo(x1, 314);
      ctx.lineTo(lerp(x1, x2, progress), 314);
      ctx.stroke();
      ctx.restore();
    }
    drawUnderline(qaRanges[0], easeOutCubic(clamp((t - 5.0) / 0.7, 0, 1)));
    if (qaCards.length > 1) {
      drawUnderline(qaRanges[1], easeOutCubic(clamp((t - 6.2) / 0.7, 0, 1)));
    }
    // 问答回看卡片：authored 2 张（各 600 宽）或自定义 1 张通栏（1260 宽）
    function drawQaCard(x, qa, alpha, cardW) {
      if (!qa || alpha <= 0) return;
      const y = 470 + (1 - alpha) * 8;
      ctx.save();
      ctx.globalAlpha = alpha;
      fillRound(ctx, x, y, cardW, 122, 3, C.panel, C.line, 1);
      // 左上角问号角标（紫），右下角答号角标（青）
      ctx.strokeStyle = C.textToken;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x, y + 12); ctx.lineTo(x, y); ctx.lineTo(x + 12, y);
      ctx.stroke();
      ctx.strokeStyle = C.output;
      ctx.beginPath();
      ctx.moveTo(x + cardW - 12, y + 122); ctx.lineTo(x + cardW, y + 122); ctx.lineTo(x + cardW, y + 122 - 12);
      ctx.stroke();
      const qText = '问：' + qa.question;
      const aText = '答：' + qa.answer;
      const qSize = fittedSize(ctx, qText, 24, 600, cardW - 56, 18);
      const aSize = fittedSize(ctx, aText, 28, 700, cardW - 56, 20);
      text(ctx, qText, x + 28, y + 40, { size: qSize, weight: 600, color: C.textToken });
      text(ctx, aText, x + 28, y + 84, { size: aSize, weight: 700, color: C.text });
      const line3 = qa.tokens.map(function (id) { return outDisplay(id) + ' ' + (TOKENS[id] ? TOKENS[id].text : ''); }).join(' · ');
      const lineSize = fittedSize(ctx, line3, 18, 500, cardW - 56, 13);
      text(ctx, line3, x + 28, y + 112, { size: lineSize, weight: 500, color: C.textDim });
      ctx.restore();
    }
    if (qaCards.length >= 2) {
      drawQaCard(170, qaCards[0], fadeIn(t, 5.0, 1.2), 600);
      drawQaCard(830, qaCards[1], fadeIn(t, 6.2, 1.0), 600);
    } else if (qaCards.length === 1) {
      drawQaCard(170, qaCards[0], fadeIn(t, 5.0, 1.2), 1260);
    }
    // 数据复盘 4 个统计块
    const kvPerStep = DATA.decode.kvPerStep;
    const stats = [
      { label: '输入 tokens', main: TOKEN_COUNT + ' tokens', sub: '2 模板 + ' + TEXT_COUNT + ' 文本 + 16 图像' },
      { label: '预填充（并行）', main: '1 次前向', sub: '6 层 · 填满 KV ' + KV_AFTER + ' 格' },
      { label: '解码（串行）', main: OUTPUT_COUNT + ' 步', sub: '每步 1 token · 新增 KV ' + kvPerStep + ' 格' },
      { label: 'KV 总量 / 输出', main: KV_FINAL + ' 格 KV', sub: '输出 ' + OUTPUT_COUNT + ' tokens · ' + answerChars + ' 字' }
    ];
    for (let i = 0; i < stats.length; i++) {
      const st = stats[i];
      const s0 = 7.5 + i * 0.7;
      const a = fadeIn(t, s0, 0.4);
      if (a <= 0) continue;
      const x = 150 + i * 328;
      const y = 636 + (1 - a) * 8;
      const fl = 1 - clamp((t - s0) / 0.4, 0, 1);
      ctx.save();
      ctx.globalAlpha = a;
      fillRound(ctx, x, y, 316, 108, 3, C.panel, mixHex(C.line, C.text, 0.35 * fl), 1);
      text(ctx, st.label, x + 18, y + 28, { size: 18, weight: 500, color: C.textDim });
      text(ctx, st.main, x + 18, y + 66, { size: 30, weight: 700, color: C.text, shadow: fl > 0 ? withAlpha(C.text, 0.55 * fl) : null, shadowBlur: 12 });
      text(ctx, st.sub, x + 18, y + 94, { size: 18, weight: 500, color: C.textDim });
      ctx.restore();
    }
    // 流程链
    const chA = fadeIn(t, 10.5, 0.7);
    if (chA > 0) {
      text(ctx, '输入 → 分词 ' + TEXT_COUNT + ' → 切块 16 → 合流 ' + TOKEN_COUNT + ' → 预填充 ×1 → 解码 ×' + OUTPUT_COUNT + ' → 还原 1 句', 800, 788, { size: 20, weight: 600, color: C.textDim, align: 'center', alpha: chA });
    }
  }

  // 场景渲染器注册表
  const SCENE_RENDERERS = {
    input: renderInput,
    tokenize: renderTokenize,
    vision: renderVision,
    fuse: renderFuse,
    prefill: renderPrefill,
    decode: renderDecode,
    output: renderOutput
  };

  // ---------- 暂停在起点提示（仅正常模式且暂停在 t=0 时由调用方要求绘制）----------
    function drawPauseHint(ctx) {
      const label = '已暂停在起点 · 按空格或点击「播放」开始';
      ctx.save();
      setFont(ctx, 22, 600);
      const tw = ctx.measureText(label).width;
      const h = 48;
      const w = tw + 84;
      const cx = 800, cy = 556;
      const x = cx - w / 2, y = cy - h / 2;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      drawGlow(ctx, cx, cy, w * 0.62, C.attention, 0.10);
      ctx.restore();
      fillRound(ctx, x, y, w, h, 24, 'rgba(6,9,16,0.9)', withAlpha(C.attention, 0.7), 1);
      // 播放图标
      ctx.fillStyle = withAlpha(C.attention, 0.16);
      ctx.beginPath();
      ctx.arc(x + 30, cy, 13, 0, TWO_PI);
      ctx.fill();
      ctx.fillStyle = C.attention;
      ctx.beginPath();
      ctx.moveTo(x + 25.5, cy - 6.5);
      ctx.lineTo(x + 36, cy);
      ctx.lineTo(x + 25.5, cy + 6.5);
      ctx.closePath();
      ctx.fill();
      text(ctx, label, x + 54, cy + 7, { size: 22, weight: 600, color: C.text });
      ctx.restore();
    }

  function drawFrame(ctx, options) {
    const scene = DATA.scenes[options.sceneIndex];
    if (!scene) return;
    const env = {
      reduced: !!options.reduced,
      artCanvas: options.artCanvas || null,
      fontsReady: true,
      width: W,
      height: H,
      imageKind: DATA.image ? DATA.image.kind : 'lighthouse'
    };
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    if (ctx.setLineDash) ctx.setLineDash([]);
    drawBackground(ctx, scene, options.t, env);
    const renderer = SCENE_RENDERERS[scene.id];
    if (renderer) renderer(ctx, options.t, env);
    if (options.showPauseHint) drawPauseHint(ctx);
    drawStageChrome(ctx, scene, options.t, env);
  }

  return {
    drawFrame: drawFrame,
    makeLighthouseArtCanvas: function () {
      try {
        return makeArtCanvas();
      } catch (err) {
        return null;
      }
    }
  };
}
