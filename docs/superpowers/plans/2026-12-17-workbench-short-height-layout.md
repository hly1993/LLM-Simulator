# 工作台矮视口修复实施计划

## Goal
修复低浏览器内容高度下中央聊天/效果流高度被输入区挤占、元素不可见的问题。

## Files
- `src/styles/components.css`（`wb-input-dock` 最大高度改为中央高度 50%；窄屏覆盖同步）
- `src/styles/layout.css`（新增 `@media (max-height: 760px)`：工作台自然高度、页面滚动、解除中心/流/输入区 overflow 裁切）
- `tests/ui/workbenchLayout.test.tsx`（静态 CSS 契约：矮视口滚动规则 + 输入区 ≤50%）
- 同步 `D:\LLM模拟器-win7` 对应文件；重建主仓 dist 与 Win7 dist/zip；补充 QA 证据与报告（`.superpowers/sdd/workbench-height-fix/`）

## Steps
1. 本地 Chromium 多视口复现并记录挤压数据（已完成：1024×637 stream 29px；1280×637 stream 2px；1366×650 stream 8px；1024×768 stream 92px；输入区 331–514px）。
2. TDD：先在 `tests/ui/workbenchLayout.test.tsx` 加静态契约测试（预期先红）：`@media (max-height: 760px)` 下 `.game-layout.workbench` height auto/overflow visible、中心/流/输入区解除裁切；`.wb-input-dock` 基线与窄屏规则 `max-height: 50%`。
3. CSS 改动（layout.css、components.css）；同步 Win7 仓。
4. 主仓 build 后用 Chromium CDP 复测上述视口：截图、`.wb-stream`/`.wb-input-dock` 几何、y 过界元素、无横向溢出；重点 1024×637、1280×637、1366×650、1024×768、1600×900。
5. Win7 仓库运行 `build:win7`；复制到 Win7 QiAnXin（Chromium 102）CDP 实测 file:// 下 1024×637（含通过窗口加宽/调试端口或设备模拟）与默认窗口：截图确认聊天/输入可见、整页可滚；必要时用实际 QiAnXin 窗口宽度≥1024 进行测试。
6. 收紧测试/类型/build；重打包 `dist-win7.zip`（3 条目哈希）；同步文档；清理 Win7 临时进程/目录；写 `.superpowers/sdd/workbench-height-fix/final-report.md`；不 commit/push。

## Verification
- `npm run test:client`（主仓+Win7）、`npm run typecheck:client`、主仓 `npm run build`、Win7 `npm run build:win7`。
- 浏览器几何断言：矮视口 `doc.scrollHeight > innerHeight` 且 `.wb-stream` 高度 ≥ 140；常规视口 `.wb-input-dock` ≤ `.wb-center` 高度的 50% + 1，`.wb-stream` ≥ ~45% 中央高度；无横向溢出。
- 截图证据：`1024x637-playing-after.png`、`1280x637-playing-after.png`、`1024x768-playing-after.png`、`1600x900-playing-after.png`。
