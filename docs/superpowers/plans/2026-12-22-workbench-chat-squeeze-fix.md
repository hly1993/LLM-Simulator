# 工作台聊天流挤压修复实施计划

## Goal
运行阶段（进入任务后）聊天流不再被默认展开的任务简报与输入区挤到 0/一行；聊天成为中央主要可视区。

## Architecture
- DOM：运行阶段把 `BriefPanel` 从 `.wb-center` 移到 `.wb-left` 顶部（`briefOpen` 默认仍为 true，`brief-toggle` 仍可折叠/展开）；准备阶段保持简报在中央。
- CSS：`.wb-stream` 增加 `min-height: 180px` 保底并保持 `flex: 1 1 auto`；`.wb-input-dock` 改为 `flex: 0 1 auto; min-height: 0`，保留 `max-height: 50%`，极端高度下可收缩并内部滚动；简报沿用 `max-height: 34vh; overflow-y: auto`，在左列内独立滚动。

## Files
- `src/ui/workbench/Workbench.tsx`：运行阶段简报渲染位置；准备阶段不变。
- `src/styles/components.css`：`.wb-stream` 保底高度、`.wb-input-dock` 可收缩、`.wb-left .wb-brief` 规则。
- `tests/ui/workbenchLayout.test.tsx`：新增 DOM 归属测试与 CSS 契约测试（先红后绿）。
- `docs/superpowers/specs/2026-12-22-workbench-chat-squeeze-fix-design.md`、本计划、`.superpowers/sdd/chat-squeeze-fix/` QA 证据与报告。

## Steps
1. 复现（已完成）：`node .superpowers/sdd/chat-squeeze-fix/repro.mjs`，记录 1024×768 等 8 个视口修复前几何（stream 0–32px）。
2. TDD：在 `tests/ui/workbenchLayout.test.tsx` 增加测试——运行阶段 `brief-drawer` 在左列且不在中央、默认展开、toggle 可折叠；CSS `.wb-stream` 含 `min-height: 180px`、`.wb-input-dock` 含 `flex: 0 1 auto` 与 `min-height: 0`、`.wb-brief` 保留 34vh 上限。先运行确认失败机制匹配。
3. 实现：`Workbench.tsx` 条件渲染简报；`components.css` 调整 flex/min-height；如需在 `layout.css` 的 ≤760px 规则同步解除左列简报限制。
4. 验证：定向测试 `npx vitest run tests/ui/workbenchLayout.test.tsx -c vitest.config.ts`；`npm run test:client`、`npm run typecheck`、`npm run build`。
5. 浏览器 QA：重新跑复现脚本（输出修复后 JSON）并截图 1024×768、1366×768、1600×900、1920×1080；额外通过 UI 发送一条消息确认聊天消息与效果卡可见；核对 brief 位于左列、输入区 ≤50%、无横向溢出。证据放 `.superpowers/sdd/chat-squeeze-fix/`。
6. 收口：写 `final-report.md`；检查 `git diff --stat` 仅本任务文件；按需同步 `D:\LLM模拟器-win7`（若其与主仓同构并用于交付）。

## Verification
- `npx vitest run tests/ui/workbenchLayout.test.tsx -c vitest.config.ts`
- `npm run test:client`、`npm run typecheck:client`、`npm run build`
- 浏览器几何断言（`repro-after.json`）：6 个定高视口 `stream.h >= 180`；`brief` 在左列；`dock.h <= center.h * 0.5 + 1`；文档无横向溢出；截图人工确认。
