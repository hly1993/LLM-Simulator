# 工作台自然高度整页滚动修复实施计划

## Goal
工作台在任意视口高度下按内容自然高度完整渲染，取消固定 100vh 视口内的嵌套内部滚动与 flex 压缩裁切；超出视口时整页纵向滚动。

## Architecture
- CSS：`.game-layout.workbench` 改 `min-height: 100vh; height: auto; overflow: visible`；左/中/右列去掉 `overflow-y: auto / overflow: hidden`；`.wb-stream` / `.chat` / `.chat__list` / `.wb-input-dock` / `.wb-brief` / `.wb-context .slot-grid__list` / `.wb-prep` 全部自然高度（`flex: 0 0 auto`，无内部 `max-height` / `overflow-y: auto`）；删除 `max-height: 760px` 特例与 `max-width: 1279px` 下输入区 50% 上限。
- TSX：`Workbench.tsx` 在 `lastEffect / waiting / userTurnPending / result` 变化时滚动到响应中条或效果卡（首次挂载不滚动），焦点回编辑器用 `focus({ preventScroll: true })`。

## Files
- `src/styles/layout.css`、`src/styles/components.css`
- `src/ui/workbench/Workbench.tsx`
- `tests/ui/workbenchLayout.test.tsx`（先红后绿）
- `README.md` / Win7 仓 `README-win7.md`、`README.md`
- 本 spec / 计划 / `.superpowers/sdd/workbench-natural-flow/` QA 证据与报告

## Steps
1. 复现（已完成）：`node .superpowers/sdd/workbench-natural-flow/repro.mjs --dpr=1 --vp=1072x879,1286x1054,1600x1000,1920x1080,1366x768,1440x900,1024x768,2560x1440`，记录修复前 `qa-summary.json` 的 before（徽章 30→14px、stream/dock/brief 内部滚动与裁切）。
2. TDD：更新 `tests/ui/workbenchLayout.test.tsx` 的 CSS 契约并新增滚动/焦点行为测试，运行确认失败（3 条红）。
3. 实现：改 `layout.css`、`components.css`、`Workbench.tsx`；定向测试转绿。
4. 验证：`npm run test:client`、`npm run typecheck`、`npm run build`；浏览器 QA 跑 `repro.mjs` 输出 `qa-summary.json` 与截图（1072×879 @1 与 @1.5、1600×1000、1920×1080 等），断言无祖先裁切、无横向溢出、效果卡与输入区进入视口。
4b. 玩家流程逐页走查：`node .superpowers/sdd/workbench-natural-flow/playthrough.mjs --vp=1072x879 --dpr=1.5`（及 1600×1000@1），全新存档逐页操作并截图：开场、标题、关卡选择、概念卡、准备、运行初始、聚焦、工具×2、快捷键帮助（滚动状态）、说话草稿/效果/用户回复、提交、结算本局结果上/下、复盘上/下、下一关概念卡、第 2 关准备。期间发现并修复：页面可滚动后模态框随文档漂移/继承 UA 黑字（`dialog.overlay__panel, dialog.help--modal { position: fixed; inset: 0; margin: auto; color: var(--c-text); }`）、阶段切换未回顶、结算时背景误滚动；并补对应测试。
5. 同步 Win7 仓：复制修改的源码/测试/文档，更新 README-win7.md，`npm run test:client`、`npm run typecheck:client`、`npm run build:win7`，重建并校验 `dist-win7.zip`，复跑同一玩家流程确认单文件构建一致。
6. 收口：写 `.superpowers/sdd/workbench-natural-flow/final-report.md`；检查 `git diff --stat` 仅本任务相关文件。

## Verification
- `npx vitest run tests/ui/workbenchLayout.test.tsx -c vitest.config.ts`
- `npm run test:client`、`npm run typecheck`、`npm run build`
- `node .superpowers/sdd/workbench-natural-flow/repro.mjs --out=repro-after.json --dpr=1 --vp=...`：`clippedByAncestors = none`、`doc[0] <= viewport width`、afterAction `effect.inViewFrac = 1`。
- Win7 仓 `build:win7` + zip 3 条目哈希校验。
