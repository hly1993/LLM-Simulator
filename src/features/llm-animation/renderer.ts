/**
 * 应用篇渲染器兼容转发层：旧调用方继续从 './renderer' 导入
 * RenderFrameOptions / AnimationRenderer / createAnimationRenderer。
 * 实际实现位于 './appGraphRenderer'（机制示意图版）。
 */
export type {
  AppRenderFrameOptions as RenderFrameOptions,
  AppGraphRenderer as AnimationRenderer,
} from './appGraphRenderer';
export { createAppGraphRenderer as createAnimationRenderer } from './appGraphRenderer';
