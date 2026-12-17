# Task 3 报告：GameScreen 自动/手动浮层集成、概念卡排队、键盘隔离、重置存档标记

- 日期：2026-12-16
- 结论：完成；`tests/ui/gameAnimationOverlay.test.tsx` 12/12 通过（独立审查后补 3 项：已结算存档不自动弹、quickMode 手动关闭写标记、reduced opt-in 不写回偏好，并加强焦点归还/键盘 `1`/Space 不关闭断言）；与 modal/GameScreen/appFlows 合计 42/42 通过；全量客户端 84 files / 679 tests 通过；`npm run typecheck:client` 通过。

## 交付

- `src/ui/screens/GameScreen.tsx`
  - import `hasSeenGameAnimation` / `markGameAnimationSeen` 与 `GameAnimationModal`。
  - 挂载时一次判定：`initialAutoOpen = view.result === null && !quickMode && !hasSeenGameAnimation()`（恢复已结算存档时不自动弹，避免与结算层叠加）；`animationOpen` 初始等于它；`conceptOpen` 初始 `forcedConcept && !initialAutoOpen`；`pendingConcept` 初始 `forcedConcept && initialAutoOpen`。
  - `useKeyboard enabled` 增加 `!animationOpen`（浮层打开时 `1–5`/`s`/`?`/Esc 等游戏快捷键全部停用）。
  - `openGameAnimation()`：关闭 help/concept 防叠加并打开浮层；`closeGameAnimation()`：关闭浮层、`markGameAnimationSeen()`、若 `pendingConcept` 则打开概念卡（之后按原 `onConceptSeen` 流程）。
  - 右侧 `.brief-actions` 新增「推理动画」按钮（`data-testid="open-game-animation"`）；`GameScreen` render 末尾条件渲染 `<GameAnimationModal onClose={closeGameAnimation} reduced={reduceMotion} />`。
  - 不新增 props、不改变引擎/存档逻辑，不卸载 GameScreen。
- `src/App.tsx`
  - import `clearGameAnimationSeen`；`resetSave()` 在 `clearSave()` 后调用 `clearGameAnimationSeen()`（重置存档后新存档可再次看到自动浮层）。
- `tests/ui/gameAnimationOverlay.test.tsx`（9 项）
  - 首次进入：自动浮层出现、不同时出现概念卡、显示时不写标记；关闭后写标记、显示概念卡；点「开始」触发 `onConceptSeen`；重新挂载不自动弹。
  - 已看时直接显示概念卡。
  - quickMode 跳过自动且不写标记；关闭 quickMode 后首次进入弹浮层；`quickToggle` 状态在 QA 中验证。
  - Esc 关闭自动浮层同样写标记并继续概念卡。
  - 手动入口打开同一浮层、预设切猫从头播放、输入草稿保留、无编辑/上传入口、关闭后可重开；不触发 `onExit`/`onResult`。
  - 浮层打开时 `s`/`?` 不触发 submit-hint / shortcut-help，关闭后 `?` 恢复打开帮助。
  - reduceMotion=true 时浮层静帧/无 rAF/「播放动效」可点，点击后播放。
  - App 今日挑战（非持久化模式）：自动浮层关闭后仍在同一局、输入草稿保留、存档 JSON 不被浮层改写且不含 marker。
  - 标题页重置存档清除 marker；重置后「进入运行时」再次自动弹浮层。
  - 恢复已结算存档（`initialState` 为带 `result` 的终局状态）：不自动弹浮层、结算弹层正常显示、marker 保持为空。

## 验证

```powershell
npx vitest run tests/ui/gameAnimationOverlay.test.tsx tests/ui/GameAnimationModal.test.tsx tests/ui/GameScreen.test.tsx tests/ui/appFlows.test.tsx --reporter=dot   # 4 files / 42 tests passed
npm run test:client -- --reporter=dot   # 84 files / 679 tests passed
npm run typecheck:client   # passed
```

说明：测试 setup 默认 marker 已看，因此既有 GameScreen/App 流程测试不出现自动浮层；新测试显式移除 marker。新增 App 测试与既有 GameScreen 测试一样存在 React `act(...)` 警告（GameScreen 内部异步用户回合更新），不影响断言通过。

## 遗留

- 真实浏览器 QA、文档、独立审查与收口见 Task 4。
