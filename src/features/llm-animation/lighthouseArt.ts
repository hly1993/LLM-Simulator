/**
 * 程序化「月夜灯塔」插画（640×360 逻辑坐标，完全确定性，不依赖随机/墙钟/网络）。
 * 供应用篇 01 幕图片与 03 幕 4×4 patch 切片使用。
 */
import { clamp, easeOutCubic, lerp, withAlpha } from '../animation-series/mechanism/kit';

const TWO_PI = Math.PI * 2;

interface Star {
  u: number;
  v: number;
  r: number;
  a: number;
  ph: number;
}

interface WaveLine {
  u: number;
  v: number;
  len: number;
  ph: number;
  a: number;
}

interface FoamLine {
  u: number;
  v: number;
  len: number;
  ph: number;
}

interface CloudBit {
  u: number;
  v: number;
  rx: number;
  ry: number;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const ART_GEOMETRY = (() => {
  const rngStars = mulberry32(0x51a7e1);
  const stars: Star[] = [];
  let guard = 0;
  while (stars.length < 36 && guard < 400) {
    guard += 1;
    const u = rngStars();
    const v = rngStars() * 0.58;
    const dx = (u - 0.8) * 16;
    const dy = (v - 0.2) * 9;
    if (Math.sqrt(dx * dx + dy * dy) < 1.25) continue;
    stars.push({
      u,
      v,
      r: 0.8 + rngStars() * 1.3,
      a: 0.16 + rngStars() * 0.34,
      ph: rngStars() * TWO_PI,
    });
  }
  const rngWaves = mulberry32(0x0cea11);
  const waves: WaveLine[] = [];
  for (let i = 0; i < 18; i += 1) {
    waves.push({
      u: rngWaves() * 0.9 + 0.02,
      v: 0.66 + rngWaves() * 0.29,
      len: 0.03 + rngWaves() * 0.07,
      ph: rngWaves() * TWO_PI,
      a: 0.22 + rngWaves() * 0.2,
    });
  }
  const rngFoam = mulberry32(0x0f0a3d);
  const foam: FoamLine[] = [];
  for (let i = 0; i < 6; i += 1) {
    foam.push({
      u: 0.12 + i * 0.075 + rngFoam() * 0.03,
      v: 0.8 + rngFoam() * 0.09,
      len: 0.025 + rngFoam() * 0.03,
      ph: rngFoam() * TWO_PI,
    });
  }
  const rngCloud = mulberry32(0xc10d51);
  const cloudBits: CloudBit[] = [];
  const cloudUs = [0.18, 0.44, 0.58];
  const cloudVs = [0.2, 0.14, 0.22];
  const cloudWs = [0.26, 0.34, 0.22];
  cloudUs.forEach((cu, ci) => {
    const cv = cloudVs[ci] ?? 0.2;
    const cw = cloudWs[ci] ?? 0.25;
    for (let k = 0; k < 3; k += 1) {
      cloudBits.push({
        u: cu + (rngCloud() - 0.5) * cw * 0.55,
        v: cv + (rngCloud() - 0.5) * 0.035,
        rx: cw * (0.34 + rngCloud() * 0.22),
        ry: 0.018 + rngCloud() * 0.012,
      });
    }
  });
  return { stars, waves, foam, cloudBits };
})();

const BEAM_BASE_ANGLE = Math.atan2((0.47 - 0.385) * 9, (1.0 - 0.37) * 16);
const RIDGE: ReadonlyArray<readonly [number, number]> = [
  [0.1, 0.905],
  [0.135, 0.835],
  [0.185, 0.858],
  [0.235, 0.792],
  [0.285, 0.828],
  [0.325, 0.874],
  [0.375, 0.812],
  [0.425, 0.86],
  [0.485, 0.84],
  [0.545, 0.878],
  [0.595, 0.858],
  [0.64, 0.905],
];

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

function drawGlow(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  color: string,
  alpha: number,
): void {
  if (alpha <= 0 || radius <= 0) return;
  ctx.save();
  const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius);
  gradient.addColorStop(0, withAlpha(color, alpha));
  gradient.addColorStop(0.45, withAlpha(color, alpha * 0.42));
  gradient.addColorStop(1, withAlpha(color, 0));
  ctx.fillStyle = gradient;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, TWO_PI);
  ctx.fill();
  ctx.restore();
}

export interface LighthouseArtOptions {
  /** 0..1 显影进度，默认 1。 */
  reveal?: number;
  /** 为 true 时关闭闪烁/波纹相位变化。 */
  reduced?: boolean;
  t?: number;
  beamAngle?: number;
}

/** 在当前 ctx 的 (x,y,w,h) 区域绘制月夜灯塔插画。 */
export function drawLighthouseArt(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  options: LighthouseArtOptions = {},
): void {
  const rev = clamp(options.reveal === undefined ? 1 : options.reveal, 0, 1);
  const reduced = Boolean(options.reduced);
  const tt = options.t === undefined || !Number.isFinite(options.t) ? 0 : options.t;
  const beamAngle = typeof options.beamAngle === 'number' ? options.beamAngle : BEAM_BASE_ANGLE;
  const U = (u: number): number => x + u * w;
  const V = (v: number): number => y + v * h;
  const seg = (a: number, b: number): number => easeOutCubic(clamp((rev - a) / (b - a), 0, 1));

  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();

  // 1. 夜空 + 星 + 远云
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
    const scale = w / 640;
    for (const star of ART_GEOMETRY.stars) {
      const tw = reduced ? 1 : 1 + 0.25 * Math.sin(2.1 * tt + star.ph + star.u * 9);
      const alpha = clamp(star.a * tw, 0, 1);
      ctx.fillStyle = withAlpha('#d7e3f4', alpha);
      ctx.beginPath();
      ctx.arc(U(star.u), V(star.v), star.r * scale, 0, TWO_PI);
      ctx.fill();
    }
    ctx.restore();

    ctx.save();
    ctx.globalAlpha = skyA;
    ctx.fillStyle = 'rgba(26,42,72,0.55)';
    for (const cloud of ART_GEOMETRY.cloudBits) {
      ctx.beginPath();
      ctx.ellipse(U(cloud.u), V(cloud.v), cloud.rx * w, cloud.ry * h, 0, 0, TWO_PI);
      ctx.fill();
    }
    ctx.restore();
  }

  // 2. 满月 + 月晕
  const moonA = seg(0.14, 0.34);
  if (moonA > 0) {
    const mx = U(0.8);
    const my = V(0.2);
    const mr = 0.065 * w;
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

  // 3. 海面 + 波纹 + 倒影
  const seaA = seg(0.34, 0.51);
  if (seaA > 0) {
    ctx.save();
    ctx.globalAlpha = seaA;
    const gSea = ctx.createLinearGradient(x, V(0.62), x, V(1));
    gSea.addColorStop(0, '#081226');
    gSea.addColorStop(1, '#0b1c38');
    ctx.fillStyle = gSea;
    ctx.fillRect(x, V(0.62), w, 0.38 * h + 1);
    ctx.strokeStyle = 'rgba(120,160,220,0.35)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x, V(0.62) + 0.5);
    ctx.lineTo(x + w, V(0.62) + 0.5);
    ctx.stroke();
    for (let i = 0; i < 9; i += 1) {
      const vv = 0.645 + i * 0.032;
      const wd = (0.085 - i * 0.006) * w;
      const uu = 0.8 + Math.sin(i * 2.3) * 0.012;
      ctx.fillStyle = `rgba(200,225,255,${(0.28 - i * 0.012).toFixed(3)})`;
      roundRectPath(ctx, U(uu) - wd / 2, V(vv), wd, Math.max(1.2, 0.009 * h), 1);
      ctx.fill();
    }
    const wavePhase = reduced ? 0 : tt * 0.55;
    for (const wave of ART_GEOMETRY.waves) {
      const len = wave.len * w;
      const x0 = U(wave.u);
      const y0 = V(wave.v);
      const amp = 0.0028 * h;
      ctx.strokeStyle = `rgba(70,120,180,${wave.a.toFixed(3)})`;
      ctx.lineWidth = Math.max(1, 0.0016 * w);
      ctx.beginPath();
      const segs = 8;
      for (let sIdx = 0; sIdx <= segs; sIdx += 1) {
        const px = x0 + (len * sIdx) / segs;
        const py = y0 + Math.sin(wavePhase + wave.ph + sIdx * 1.1) * amp;
        if (sIdx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  // 4. 礁石 + 浪花
  const reefA = seg(0.51, 0.71);
  if (reefA > 0) {
    ctx.save();
    ctx.globalAlpha = reefA;
    const first = RIDGE[0]!;
    ctx.beginPath();
    ctx.moveTo(U(first[0]), V(first[1]));
    for (let i = 1; i < RIDGE.length; i += 1) {
      const point = RIDGE[i]!;
      ctx.lineTo(U(point[0]), V(point[1]));
    }
    ctx.lineTo(U(0.64), V(1));
    ctx.lineTo(U(0.1), V(1));
    ctx.closePath();
    ctx.fillStyle = '#0c1526';
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(U(first[0]), V(first[1]));
    for (let i = 1; i < RIDGE.length; i += 1) {
      const point = RIDGE[i]!;
      ctx.lineTo(U(point[0]), V(point[1]));
    }
    ctx.strokeStyle = '#2b3f60';
    ctx.lineWidth = Math.max(1, 0.0018 * w);
    ctx.lineJoin = 'round';
    ctx.stroke();
    for (const foam of ART_GEOMETRY.foam) {
      const fl = foam.len * w;
      const fx = U(foam.u);
      const fy = V(foam.v);
      const shimmer = reduced ? 1 : 0.72 + 0.28 * Math.sin(tt * 1.7 + foam.ph);
      ctx.strokeStyle = `rgba(200,225,245,${(0.45 * shimmer).toFixed(3)})`;
      ctx.lineWidth = Math.max(1, 0.0022 * w);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(fx, fy);
      ctx.quadraticCurveTo(fx + fl * 0.5, fy - 0.008 * h, fx + fl, fy + 0.002 * h);
      ctx.stroke();
    }
    ctx.restore();
  }

  // 5. 灯塔
  const towerA = seg(0.71, 0.83);
  const galleryA = seg(0.81, 0.86);
  const lampA = seg(0.85, 0.89);
  const roofA = seg(0.89, 0.92);
  const haloA = seg(0.91, 0.94);
  const cx = U(0.37);
  const halfAt = (v: number): number => lerp(0.028, 0.048, (v - 0.44) / 0.4) * w;
  if (towerA > 0) {
    ctx.save();
    const topV = 0.84 - 0.4 * towerA;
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
    ctx.fillStyle = '#3b4a68';
    const bands: ReadonlyArray<readonly [number, number]> = [
      [0.56, 0.6],
      [0.72, 0.76],
    ];
    for (const band of bands) {
      const v0 = band[0];
      const v1 = band[1];
      ctx.beginPath();
      ctx.moveTo(cx - halfAt(v0), V(v0));
      ctx.lineTo(cx + halfAt(v0), V(v0));
      ctx.lineTo(cx + halfAt(v1), V(v1));
      ctx.lineTo(cx - halfAt(v1), V(v1));
      ctx.closePath();
      ctx.fill();
    }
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
    const lx0 = cx - 0.026 * w;
    const lw0 = 0.052 * w;
    const ly0 = V(0.36);
    const lh0 = V(0.44) - ly0;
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
    ctx.moveTo(lx0, ly0);
    ctx.lineTo(lx0, ly0 + lh0);
    ctx.moveTo(lx0 + lw0, ly0);
    ctx.lineTo(lx0 + lw0, ly0 + lh0);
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
    drawGlow(ctx, cx, V(0.385), 0.1 * w, '#f5a43c', 0.55);
    ctx.restore();
  }

  // 6. 光束 + 海面光斑 + 前景浪
  const beamA = seg(0.94, 1);
  if (beamA > 0) {
    const lx = U(0.37);
    const ly = V(0.385);
    const half = (4 * Math.PI) / 180;
    const a1 = beamAngle - half;
    const a2 = beamAngle + half;
    const endX = x + w;
    const len1 = (endX - lx) / Math.cos(a1);
    const len2 = (endX - lx) / Math.cos(a2);
    const ey1 = ly + len1 * Math.sin(a1);
    const ey2 = ly + len2 * Math.sin(a2);
    ctx.save();
    ctx.globalAlpha = beamA;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const outer = (7 * Math.PI) / 180;
    const o1 = beamAngle - outer;
    const o2 = beamAngle + outer;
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

    ctx.save();
    ctx.globalAlpha = beamA;
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = 'rgba(245,164,60,0.18)';
    ctx.beginPath();
    ctx.ellipse(U(0.7), V(0.69), 0.05 * w, 0.018 * w, 0, 0, TWO_PI);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,224,168,0.10)';
    ctx.beginPath();
    ctx.ellipse(U(0.7), V(0.69), 0.028 * w, 0.009 * w, 0, 0, TWO_PI);
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.globalAlpha = beamA;
    ctx.fillStyle = '#07101f';
    const wavePath = (base: number, amp: number, phase: number): void => {
      ctx.beginPath();
      ctx.moveTo(x, V(1));
      ctx.lineTo(x, V(base));
      const steps = 24;
      for (let i = 0; i <= steps; i += 1) {
        const u = i / steps;
        const vv =
          base + Math.sin(u * 7.5 + phase) * amp + Math.sin(u * 15.2 + phase * 1.7) * amp * 0.35;
        ctx.lineTo(U(u), V(vv));
      }
      ctx.lineTo(x + w, V(1));
      ctx.closePath();
      ctx.fill();
    };
    wavePath(0.945, 0.012, reduced ? 0.4 : tt * 0.25);
    wavePath(0.972, 0.008, reduced ? 2.0 : tt * 0.25 + 1.6);
    for (let i = 0; i < 4; i += 1) {
      const u0 = 0.05 + i * 0.24;
      ctx.strokeStyle = 'rgba(120,160,220,0.30)';
      ctx.lineWidth = Math.max(1, 0.0014 * w);
      ctx.beginPath();
      for (let sIdx = 0; sIdx <= 10; sIdx += 1) {
        const uu = u0 + (0.16 * sIdx) / 10;
        const vv = 0.955 + Math.sin((reduced ? 0 : tt * 0.4) + i * 1.3 + sIdx * 0.8) * 0.006;
        if (sIdx === 0) ctx.moveTo(U(uu), V(vv));
        else ctx.lineTo(U(uu), V(vv));
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  ctx.restore();
}
