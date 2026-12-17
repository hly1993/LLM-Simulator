# Task 2 报告：严格类型动画控制器

- 执行人：Captain（inline）
- 日期：2026-12-16
- 结论：完成；`tests/features/llmAnimationController.test.ts` 与场景测试合计 39/39 通过；`npm run typecheck:client` 通过。

## 交付

- `src/features/llm-animation/controller.ts`
  - 导出 `ANIMATION_SPEEDS`、`AnimationInitialState`、`AnimationControllerOptions`、`AnimationController`、`createAnimationController`、`captionAt`、`clampTime`、`isAnimationSpeed`。
  - 仅依赖编译后的 `AnimationData`（不依赖 `window`/URL/全局句柄），可独立在 React 组件外测试。
  - 状态：`{ sceneId, sceneIndex, sceneNumber, sceneTitle, t, duration, playing, speed, reduced, sceneCount, totalDuration }`，`getState()` 返回冻结快照，不泄露内部可变状态。
  - 播放/暂停：`playing && !reduced` 初始化时立即启动唯一 rAF；`frame` 第一帧只建立时间基准，随后按 `dt = min(elapsed, 0.1s) × speed` 推进；自动跨幕、末幕结束后停在终态并回调 `onEnd`；`onRender`/`onSceneChange`/`onReducedChange` 回调。
  - 导航：`play / pause / toggle`（组件内使用）、`replay / next / prev / selectScene / goTo / setSpeed / setReduced / optIn / destroy`；导航到幕时重置 `t=0` 并停止；`goTo(scene, t)` 夹紧 `t` 到 `[0, duration]`；非法 scene/t、非法速度抛 `RangeError`。
  - reduced：初始静帧、不启动 rAF；`play()` 在 reduced 下 no-op；`optIn()` 从当前幕/当前 t 继续（幕末时非末幕进入下一幕 t=0，末幕回到 input t=0）；`setReduced(true)` 停止时钟并将 `playing` 置 false、保持当前 `t`（与 standalone v1 行为一致），`setReduced(false)` 不自动播放。
  - `destroy()` 取消 rAF、清理内部状态，幂等。
- `src/features/llm-animation/types.ts`：控制器使用的 `AnimationState`、`AnimationSpeed`、`SceneData` 等严格类型。
- `tests/features/llmAnimationController.test.ts`：覆盖初始化播放/暂停、rAF 唯一与取消、首帧基准与大 dt 钳制、自动跨幕/末幕 `onEnd`、暂停/重播/上下幕/选幕、`goTo` 钳制与 `RangeError`、速度循环与 `RangeError`、reduced 初始/optIn/幕末规则、`setReduced` 变化、`getState` 冻结快照、`destroy` 等。

## 验证

```powershell
npx vitest run tests/features/llmAnimationScenario.test.ts tests/features/llmAnimationController.test.ts --reporter=dot  # 2 files / 39 tests passed
npm run typecheck:client   # passed
```

## 遗留

- 无。控制器不涉及 DOM 与图片加载；组件层接入与生命周期在 Task 4 验收。
