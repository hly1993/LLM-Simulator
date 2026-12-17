# Task 4 报告：React 组件、handle 与组件样式

- 执行人：Captain（inline）
- 日期：2026-12-16
- 结论：完成；Task 4 完成时组件测试 15/15 通过、与场景/控制器/渲染器合计 61/61 通过；Task 6 按独立审查补测后组件 21/21、新增 5 个测试文件合计 85/85 通过（最终门禁见 `final-report.md`）；`npm run typecheck:client` 通过。

## 交付

- `src/features/llm-animation/LlmProcessAnimation.tsx`
  - 公开 `LlmProcessAnimation`（`forwardRef<LlmProcessAnimationHandle, LlmProcessAnimationProps>`），默认场景 `DEFAULT_SCENARIO`（月夜灯塔）；`compileScenario` 失败时渲染 `role="alert"` 中文错误面板（`data-testid="llm-anim-error"`）。
  - 外层编译 + 内层 `AnimationPlayer`（按 `showChrome/showHeader` key 重置）；`handle` 提供 `getState/getData/goTo/play/pause/replay/next/prev/selectScene/setSpeed/optIn`；`getState` 返回冻结快照，`getData` 返回 `compileScenario` 递归冻结的只读数据（尝试篡改抛 `TypeError`），`goTo`/`setSpeed` 非法参数抛 `RangeError`。
  - props：`scenario/autoplay/speed/startScene/startTime/reduced/showChrome/showHeader/headingLevel/className/onSceneChange/onReducedChange/onEnd`；场景标题默认 `h2`（可配 `h3`）。
  - 画布：Canvas 2D 1600×900 逻辑坐标、DPR≤2、ResizeObserver + window resize 重绘、离屏 artCanvas 准备（lighthouse 同步程序绘制；src 用 Image 加载后 cover 到 640×360；失败/加载中显示占位图 + `role="status"` 可读提示，stale onload 丢弃；无 2D context 时降级不抛错）。
  - 命令式 DOM 同步（标题/字幕/摘要/计数器/tab `aria-current`/按钮文案/aria/time/hint/按钮禁用/根 `data-*`）+ `useLayoutEffect` 每次渲染调用同步：写入前比较**实际 DOM 值**与目标值（不使用内部缓存/force 参数），React 重渲染覆盖初始 JSX 时可补齐，同时相同字幕文本不重写（保护 `aria-live`，有 MutationObserver 测试）。
  - 重要修正：上一幕/下一幕的 `disabled` 与 tab `aria-current` 走 React state（`currentSceneIndex`），因为 React 合成事件以 VDOM props 判断 disabled；纯命令式 disabled 会导致 React 不派发点击（已由测试复现并修复）。
  - reduced：`reduced` prop 或系统 `prefers-reduced-motion`（未传时监听 media change）→ 初始静帧、无 rAF、按钮文案「播放动效」可点、提示可见；仅按钮点击/原生激活调用 `optIn`；handle `play()` 与 body Space 在 reduced 下 no-op；`playButtonContent` 四态 `playing/paused/ended/reduced`。
  - 键盘（仅 `showChrome` 时绑定）：仅当焦点在组件内部或 `body`/`documentElement` 时生效；外部任何可聚焦元素（输入控件、role 型控件、带 `tabIndex` 容器）一律不拦截；组件内原生交互元素上的 Space 不拦截（由原生激活处理）；Space 播放/暂停、←/→ 切幕、R 重播；`isComposing` 与修饰键忽略；`showChrome=false` 不绑定快捷键。
  - 生命周期：`data` 变化时清理旧 controller（取消 rAF、移除监听/ResizeObserver、丢弃过期图片加载）再重建；`reduced`/`speed` prop 变化通过独立 effect 同步；卸载清理全部资源。
  - 对父组件重渲染的鲁棒性：`useLayoutEffect` 每次渲染后按实际 DOM 值补齐同步，确保父组件因编辑器/其他状态重渲染时不会让已推进的帧（t、字幕、按钮状态等）回退。
  - 暂停在起点提示由 renderer 按 `!reduced && !playing && t===0` 绘制，根节点同步 `data-pause-hint`。
- `src/styles/llm-animation.css`：组件全部样式迁移为 `.llm-anim__*` 前缀类（不与游戏全局类冲突）；包含四态播放按钮、紧凑媒体查询、`data-reduced` 与媒体查询过渡关闭、错误面板、图片提示、sr-only；全部使用 `tokens.css` 变量，新增 `--c-image-token` 仅用于组件。
- `src/styles/tokens.css`：新增 `--c-image-token: #7ce38b`（不覆盖既有 token）。
- `src/main.tsx`：引入 `./styles/llm-animation.css`。
- 测试：`tests/ui/llmAnimation.test.tsx`（Task 4 时 15 项；Task 6 补测后 21 项）+ 修正 `tests/helpers/canvasMock.ts`（多 canvas 复用 context、记录 fillText、近似字宽）。

## 验证

```powershell
npx vitest run tests/features/llmAnimationScenario.test.ts tests/features/llmAnimationController.test.ts tests/features/llmAnimationRenderer.test.ts tests/ui/llmAnimation.test.tsx tests/ui/llmAnimationScreen.test.tsx --reporter=dot  # 最终 5 files / 85 tests passed
npm run typecheck:client   # passed
```

- 组件测试覆盖：默认渲染+可访问属性+7 分幕/5 控件；初始暂停与起点提示；分幕/上下幕/方向键；Space/点击首次即暂停/R 重播/速度循环；handle API（含 `getData` 递归冻结与篡改失败）与 RangeError；showHeader/headingLevel/showChrome；外部输入/role 型控件/非交互可聚焦容器/原生按钮聚焦隔离；autoplay 推进与卸载取消 rAF；末幕结束→重播；reduced 初始/显式 opt-in/从当前 t 续播/prop 变化/系统 matchMedia 初始与 `change` 事件；scenario 切换（灯塔→橘猫→自定义 7 token 99.25s）与旧帧/旧 rAF 失效验证；图片加载失败降级提示；父组件重渲染不改写同值字幕；非法 scenario 错误面板。
- 测试全部在 jsdom + Canvas mock 下运行；真实浏览器视觉与截图验收在 Task 6 完成。

## 遗留

- 真实浏览器 Canvas 渲染、图片加载（cat SVG data URL / 上传 PNG）、布局适配见 `qa-report.md` 与 `qa/` 证据（Task 6 已完成）。
- 当前无遗留；新增样式静态断言与全量回归见 `final-report.md`。
