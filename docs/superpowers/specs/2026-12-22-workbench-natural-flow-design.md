# 工作台自然高度整页滚动修复（显示不全收口）

- 日期：2026-12-22
- 触发：用户反馈「仍然存在显示不全的情况，比如图上」，截图约 1072×879 CSS（1608×1318 @1.5）运行阶段调用工具后。
- 现状（当前 dist 在 Edge headless/CDP 实测，`repro-before.json`）：
  - 工作台 `.game-layout.workbench` 固定 `height: 100vh; overflow: hidden`，中央列 `.wb-stream`（聊天/徽章/效果卡）与 `.wb-input-dock`（动作台 + 编辑器）在剩余高度里互相挤压，各子项还能被 flex 压缩或被 `max-height + overflow-y: auto` 内部滚动裁切。
  - 实测 1072×879、1286×1054、1366×768、1440×900、1600×1000、1920×1080 全部存在：
    - `.badges` 自然高度 30px 被压成 14px（`clientH 12 / scrollH 30`）→ 徽章条只显示一半；
    - `.wb-stream` 自身滚动到 `scrollTop = scrollHeight`（内容 510–523px，可视 269–444px）→ 聊天面板被顶出可视区（1286×1054 仅 40%，1072×879 为 0%），徽章/效果卡在折线处被截半；
    - `.wb-input-dock` 被 `max-height: 50%` + 收缩压到 232–372px（自然内容 460–475px）→ 内部滚动；等待结束焦点回 `textarea` 时浏览器又把 dock 滚到 9–167px，动作台（可见度 0）或状态行/执行按钮（可见度 0）被滚出；
    - `.wb-brief` 受 `max-height: 34vh` 内部滚动（自然 484–550px，可视 261–367px）→ 10 条目标只露 5 条左右；与 `.wb-left` 外层滚动叠加成双滚动条；
    - `.wb-context .slot-grid__list` 受 34vh 内部滚动 → 槽位卡被截。
  - 根因：把「聊天流 + 徽章 + 效果卡 + 完整输入编辑器 + 左列简报/文件/上下文」硬塞进一屏 100vh，并用嵌套的内部滚动框/可收缩 flex 子项做妥协；2026-12-17 的 `max-height: 760px` 整页滚动阈值太低（用户内容高度约 879px 仍走固定视口），且 1080p 下同样压扁徽章条。
- 目标：
  1. 任何视口高度下，工作台各区块按内容自然高度完整布局，不再被 flex 压缩或被内部滚动框截断；总高度超出视口时整页纵向滚动（页面单一滚动条），所有内容可滚动到达。
  2. 运行/准备阶段一致：聊天（全部消息）、徽章条、效果卡、输入区（动作台 + 完整编辑器 + 状态 + 执行按钮 + 最近调用）、左列（完整简报与 10 条目标 + 文件 + 全部槽位/记忆）、右列工具区都不裁切；<1024px 静态提示提示不变。
  3. 动作完成后滚动到新效果卡/响应中提示；首次进入/焦点回到编辑器时不抢滚动（`focus({ preventScroll: true })`）。
  4. 不改业务逻辑、数据、可达性、动画或其他页面。
- 实现：
  - `src/styles/layout.css`：`.game-layout.workbench` 改为 `min-height: 100vh; height: auto; overflow: visible`，移除各列 `overflow-y: auto / overflow: hidden`；删除 `@media (max-height: 760px)` 特例（自然高度已是默认）。
  - `src/styles/components.css`：`.wb-stream` / `.wb-stream .chat` / `.wb-stream .chat__list` / `.wb-input-dock` / `.wb-prep` 均 `flex: 0 0 auto`，取消内部 `max-height` 与 `overflow-y: auto`；`.wb-brief` 取消 `34vh` 内部滚动；`.wb-context .slot-grid__list` 取消 `34vh` 内部滚动；移除 `max-width: 1279px` 下 `.wb-input-dock { max-height: 50% }`。
  - `src/ui/workbench/Workbench.tsx`：新响应/新效果出现时 `scrollIntoView({ block: 'start' })` 到响应中条或效果卡（首次挂载不滚动；若流仍是滚动容器则保持 `scrollTop = scrollHeight`）；等待结束焦点回编辑器改为 `focus({ preventScroll: true })`。
  - `tests/ui/workbenchLayout.test.tsx`：CSS 契约改为自然高度/整页滚动；新增「新响应/新效果滚动到对应卡片、进入不自动滚动、焦点不滚动页面」「进入关卡/阶段切换回到页面顶部」行为测试（先红后绿）。
- 连带修复（逐页游玩确认时发现，整页可滚动后暴露）：
  - `.overlay__panel` 被 HUD 面板规则设成 `position: relative`，模态 `<dialog>` 因此随文档滚动漂移（页面滚到 300px 时结算弹层 y 从 67 → -233；概念卡 y 从 141 → -59），且 dialog 继承 UA `CanvasText` 在 color-scheme 未生效时会变成黑字。修复：`dialog.overlay__panel, dialog.help--modal { position: fixed; inset: 0; margin: auto; color: var(--c-text); }`，快捷键帮助弹层同时恢复水平/垂直居中。
  - 进入关卡/阶段切换（准备→运行）时页面滚回顶部（`.documentElement.scrollTop = 0`）。
  - 结算弹层打开时不再滚动背后的工作台（避免「下一关」沿用被滚走的页面位置）。
- 验收：
  - 浏览器（Edge headless/CDP）在 1072×879、1286×1054、1366×768、1440×900、1600×1000、1920×1080、1024×768、2560×1440：所有被测元素无祖先 overflow 裁切（`visFrac = 1`）、无横向溢出；`.wb-stream`/`.chat`/`.chat__list`/`.badges`/`.effect`/`.wb-input-dock`/`.wb-brief`/slot 列表 `scrollH == clientH`（不再有内部滚动裁切）。
  - 执行工具后页面自动滚动：效果卡顶部进入视口（`inView = 1`）；1072×879 / 1286×1054 / 1440×900 / 1600×1000 / 1920×1080 / 2560×1440 下效果卡与输入区（含状态行、执行按钮、最近调用）完整可见（`inView = 1`）；1366×768 / 1024×768 下通过整页滚动可达。
  - 玩家流程逐页走查（`playthrough.mjs`，全新存档）：开场 → 标题 → 关卡选择 → 概念卡 → 准备（挂载两件工具）→ 运行初始 → 聚焦观察 → 调用工具（灰度）→ 快捷键帮助（滚动状态）→ 调用工具（负责人）→ 说话（草稿/断言预览/效果/用户回复）→ 提交 → 结算（本局结果上/下）→ 复盘（上/下）→ 下一关概念卡 → 第 2 关准备；1072×879@1.5 与 1600×1000@1 全部通过，除结算/复盘弹层的 `.overlay__body` 有意滚动外无任何裁切；模态框在页面滚动 200–300px 时位置不变（fixed 居中）。
  - `test:client`（1321）、`typecheck`、`npm run build` 通过；Win7 仓同步并重建 `dist/` + `dist-win7.zip`，单文件构建复跑同一玩家流程通过。
