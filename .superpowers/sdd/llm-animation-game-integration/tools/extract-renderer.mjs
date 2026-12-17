import { readFileSync, writeFileSync } from 'node:fs';

const html = readFileSync('standalone/llm-process-animation.html', 'utf8');
const lines = html.split(/\r?\n/);

function sliceLines(startLine, endLine) {
  return lines.slice(startLine - 1, endLine).join('\n');
}

const setup = sliceLines(598, 633);
const rendererCode = sliceLines(635, 3576);

const pauseStart = html.indexOf('  function drawPauseHint(ctx) {');
const pauseEndMarker = '  // F-04：视口适配';
const pauseEnd = html.indexOf(pauseEndMarker, pauseStart);
if (pauseStart < 0 || pauseEnd < 0) throw new Error('drawPauseHint markers not found');
const pauseCode = html.slice(pauseStart, pauseEnd).replace(/\s+$/, '');

const header = `// @ts-nocheck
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
`;

const footer = `
  // ---------- 暂停在起点提示（仅正常模式且暂停在 t=0 时由调用方要求绘制）----------
  ${pauseCode.trim().replace(/^/gm, '  ')}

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
`;

const content = `${header}${setup}\n\n${rendererCode}\n${footer}`;
writeFileSync('src/features/llm-animation/renderer.ts', content, 'utf8');
console.log('renderer bytes', Buffer.byteLength(content), 'lines', content.split(/\r?\n/).length);
