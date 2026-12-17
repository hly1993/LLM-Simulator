/** 机制动画通用渲染框架：清屏/背景/chrome → 舞台裁剪 → 每集 drawScene → 暂停提示。 */
import { buildConceptTimeline } from '../timeline';
import type { ConceptSceneData, ConceptTimeline, SeriesEpisode } from '../types';
import {
  drawMechanismBackground,
  drawMechanismChrome,
  drawMechanismPauseHint,
} from './chrome';
import { CANVAS_H, CANVAS_W, COLORS, STAGE, clamp } from './theme';

export interface MechanismRenderFrameOptions {
  sceneId: string;
  sceneIndex: number;
  /** 幕内秒（会被钳制到 [0, scene.duration]）。 */
  t: number;
  reduced: boolean;
  showPauseHint?: boolean;
}

export interface MechanismRenderer {
  /** 在已设置为 1600×900 逻辑坐标变换的 ctx 上绘制一帧。 */
  drawFrame(ctx: CanvasRenderingContext2D, options: MechanismRenderFrameOptions): void;
}

function resolveSceneIndex(
  scenes: readonly ConceptSceneData[],
  sceneId: string,
  sceneIndex: number,
): number {
  const byId = scenes.findIndex((scene) => scene.id === sceneId);
  if (byId >= 0) return byId;
  const raw = Number.isFinite(sceneIndex) ? Math.trunc(sceneIndex) : 0;
  return Math.min(Math.max(raw, 0), Math.max(scenes.length - 1, 0));
}

export function createMechanismRenderer(
  episode: SeriesEpisode,
  timeline?: ConceptTimeline,
): MechanismRenderer {
  const resolvedTimeline = timeline ?? buildConceptTimeline(episode);
  const scenes = resolvedTimeline.scenes;
  return {
    drawFrame(ctx: CanvasRenderingContext2D, options: MechanismRenderFrameOptions): void {
      const sceneIndex = resolveSceneIndex(scenes, options.sceneId, options.sceneIndex);
      const scene = scenes[sceneIndex];

      ctx.save();
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
      ctx.shadowBlur = 0;
      ctx.shadowColor = 'transparent';
      ctx.setLineDash([]);
      ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);
      ctx.fillStyle = COLORS.void;
      ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

      if (!scene) {
        if (options.showPauseHint) drawMechanismPauseHint(ctx);
        ctx.restore();
        return;
      }

      const rawT = Number.isFinite(options.t) ? options.t : 0;
      const t = clamp(rawT, 0, scene.duration);
      const reduced = Boolean(options.reduced);

      drawMechanismBackground(ctx, t, reduced);
      drawMechanismChrome(ctx, resolvedTimeline, scene, t);

      // 舞台安全区裁剪：x∈[80,1520], y∈[144,792]
      ctx.save();
      ctx.beginPath();
      ctx.rect(STAGE.x, STAGE.y, STAGE.w, STAGE.h);
      ctx.clip();
      // 内容绘制默认值（每集 drawScene 仍应自清理状态）
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
      ctx.shadowBlur = 0;
      ctx.shadowColor = 'transparent';
      ctx.setLineDash([]);
      ctx.fillStyle = COLORS.text;
      ctx.strokeStyle = COLORS.line;
      ctx.lineWidth = 2;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      if (typeof episode.drawScene === 'function') {
        episode.drawScene(ctx, {
          scene,
          sceneIndex,
          sceneCount: scenes.length,
          t,
          duration: scene.duration,
          reduced,
        });
      }
      ctx.restore();

      if (options.showPauseHint) drawMechanismPauseHint(ctx);
      ctx.restore();
    },
  };
}
