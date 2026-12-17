# Task 2 报告：闯关动画浮层组件 `GameAnimationModal` + 样式 + 测试

- 日期：2026-12-16
- 结论：完成；`tests/ui/GameAnimationModal.test.tsx` 4/4 通过；与 `llmAnimationScreen.test.tsx` 合计 21/21 通过；`npm run typecheck:client` 通过。

## 交付

- `src/ui/components/GameAnimationModal.tsx`
  - `GameAnimationModalProps { onClose: () => void; reduced: boolean }`。
  - 使用既有 `ModalDialog`：`className="llm-anim-game-modal"`、`labelledBy="game-animation-title"`、`data-testid="game-animation-modal"`、关闭回调、`initialFocusRef=closeRef`。
  - 头部：kicker、`h2#game-animation-title`「推理动画：模型如何读懂一张图」、预设按钮（`game-animation-preset-lighthouse` / `game-animation-preset-cat`，`aria-pressed`）、「关闭并继续」按钮（`game-animation-close`）。
  - 内容：`<LlmProcessAnimation key={presetId} scenario={...} autoplay reduced={reduced} showHeader={false} showChrome headingLevel={3} />`；切换预设重挂载并从 t=0 播放；不渲染编辑/上传。
  - 焦点：挂载/切预设后把焦点移到 `.llm-anim__play`（fallback 关闭按钮），Space 不会误触发关闭按钮；动画内 Space/←/→/R 可用（测试验证）。
- `src/styles/llm-animation.css`
  - 追加 `.llm-anim-game-modal`、`.llm-anim-game__head/title-wrap/kicker/title/presets/preset/player/hint` 样式；全部 `.llm-anim-game*` 作用域；≤1100px 紧凑规则；无禁用 CSS 特性。
  - 弹窗宽 `min(1180px, 94vw)`、`max-height:92vh`、内部可滚动；播放器 `min(100%, 1120px, calc((100vh - 340px)*16/9))`（≤1100 用 `calc((100vh - 330px)*16/9)`）。
- `tests/ui/GameAnimationModal.test.tsx`
  - 默认灯塔/自动播放/焦点在暂停按钮/聚焦时 Space 不关闭浮层且保持播放/无编辑与上传入口；标题 h2 + 场景 h3。
  - 切橘猫后 `aria-pressed` 同步、摘要更新、`data-t=0.00`、rAF 仍为 1、焦点回到播放按钮。
  - reduced：`data-reduced=true`、静帧、无 rAF、「播放动效」可点；关闭按钮与 Esc 调 `onClose`。
  - 动画内键盘：body Space 暂停、播放按钮上 ArrowRight 切幕、R 重播。

## 验证

```powershell
npx vitest run tests/ui/GameAnimationModal.test.tsx tests/ui/llmAnimationScreen.test.tsx --reporter=dot   # 2 files / 21 tests passed
npm run typecheck:client   # passed
```

## 遗留

- 真实浏览器在弹窗内的布局与焦点由 Task 4 QA 验证（1600×1000 / 1024×768）。
