# t14 修复报告：审查 F-01/F-02（系列主页 1600×1000 首屏与系列浮层初始可见性）

- 任务：t14（attempt 1，attempt_id `631f6f16-80dd-424a-a62e-14de1c7b49d8`）
- 负责人：integration-engineer
- 日期：2026-12-16
- 依据：`.superpowers/sdd/animation-series/review.md` F-01/F-02 requiredFix；spec §5.1/§5.2/AC-SER-13
- 范围：仅改 `src/ui/**`、`src/styles/llm-animation.css`、`tests/ui/**` 相关文件；未改共享引擎/`episodes`/受保护文件/QA 脚本/README/spec；未 commit/push。

## 1. 根本原因与修复

### F-01 系列主页 1600×1000 首屏

- **根因**：`.llm-anim-series__player { width: min(100%, 1600px); }` 覆盖了原 `.llm-anim-screen__player` 的 `calc((100vh - 340px) * 16 / 9)` 高度适配，1600 宽下画布拉到 1552×873，导致 `scrollH=1472`，字幕条/分幕/播放控件落在首屏外。同时系列页的顶栏/搜索/目录/应用篇/详情区未压缩，即使恢复旧公式（画布 660 高）首屏仍放不下。
- **修复**：
  1. `LlmAnimationScreen` 主容器新增 `llm-anim-series` 类；CSS 中系列页紧凑化：`padding: 8px 24px 10px`、`gap: 6px`，标题/副标题/进度、搜索输入（28px）、7 集卡片（单行紧凑网格：编号+短标签+30 秒+状态一行、锁定提示第二行）、应用篇入口（内联小按钮）、详情元信息（标题/概念标签/简介/固定提示一行 wrap）全部压缩。
  2. 系列页与浮层内播放器 chrome 紧凑化（限定作用域）：字幕条 `min-height: 46px`、分幕 tab `26px`、控制条按钮 `28px`、字号/间距同步收紧；未改动旧 `src/features/llm-animation` 组件或全局 `.llm-anim__*` 规则在其他页面的语义。
  3. `.llm-anim-series__player` 恢复基于视口高度的 16:9 宽度约束：`width: min(100%, 1600px, calc((100vh - 410px) * 16 / 9))`（1600×1000 下画布 1049×590）；`@media (max-width: 1199px), (max-height: 899px)` 下恢复 `width: min(100%, 1600px)`，保证 1024×768 以整宽画布+纵向滚动呈现，无横向溢出。
  4. 编辑器打开时页面自然高于视口，允许纵向滚动（符合 spec §5.1「编辑器打开时允许纵向滚动」）。

### F-02 系列浮层初始可见性

- **根因**：浮层内容高度（1600×1000 约 1079px、1024×768 约 959px）超过 `max-height: 92vh`（918/705px）；打开/切集后焦点落在 `.llm-anim__play`，浏览器自动把 dialog 滚动到播放按钮，导致 header/当前集/关闭/搜索被滚出视口。
- **修复**：
  1. `GameAnimationModal` 将 header + picker（标题/当前集/关闭/搜索/chips/应用篇）包入 `.llm-anim-game__top`；CSS 设 `position: sticky; top: 0; z-index: 3; background: var(--c-panel)`，即使极端情况发生内部滚动也保持顶部控件可见。
  2. 浮层紧凑化：dialog `padding: 0 12px 10px; gap: 6px`；header 标题行内联（17px 标题 + 当前集行）；picker 紧凑（搜索输入 28px、chips 10px/紧凑内边距、锁定提示第二行）；`.llm-anim-game-modal .llm-anim__*` 使用与系列页一致的紧凑 chrome（字幕条 46px、tab 26px、控制按钮 28px）。
  3. `.llm-anim-game__player` 宽度改为 `min(100%, 1120px, calc((92vh - 410px) * 16 / 9))`，内容整体压缩到 `max-height: 92vh` 内（1600×1000 浮层内容 819px ≤ 920px；1024×768 615px ≤ 707px）；保留 `overflow-y: auto` 作为内部滚动兜底。
  4. 行为不变：焦点仍在打开/切集/切预设后落到 `.llm-anim__play`；切换剧集/app 预设、关闭/Esc 回传当前 id、搜索与键盘隔离均未改动（原 UI 测试与新增布局结构测试全部通过）。

## 2. 变更文件（仅任务范围）

| 文件 | 改动 |
|---|---|
| `src/ui/screens/LlmAnimationScreen.tsx` | `<main>` 增加 `llm-anim-series` 类（供系列页紧凑布局作用域） |
| `src/ui/components/GameAnimationModal.tsx` | header + picker 包入 `.llm-anim-game__top`（不改变 testid/role/文案/焦点逻辑） |
| `src/styles/llm-animation.css` | `.llm-anim-series__player` 恢复 100vh 高度约束 + ≤1199px/≤899px 全宽媒体规则；`.llm-anim-game__player` 改用 `92vh` 高度约束；新增系列页紧凑布局、系列/浮层紧凑播放器 chrome、`.llm-anim-game__top` sticky 等规则（全部 `.llm-anim*` 作用域，无禁用特性） |
| `tests/ui/llmAnimationScreen.test.tsx` | 默认态断言主容器含 `llm-anim-series`；新增 F-01 首屏布局规则静态测试（紧凑 padding/gap、100vh 约束公式、媒体回退、紧凑 chrome、详情行内布局/卡片网格）；修正选择器扫描器忽略含逗号的 at-rule 头部 |
| `tests/ui/GameAnimationModal.test.tsx` | 新增 2 条 F-02 测试：`.llm-anim-game__top` 包含标题/当前集/关闭/搜索/7 chips/应用篇且不含播放器、焦点仍在播放按钮；CSS sticky/背景/92vh 约束/overflow-y 兜底规则静态断言 |

未改：`src/features/animation-series/**`、`src/features/llm-animation/**`、`src/ui/screens/GameScreen.tsx`、`src/App.tsx`、`tests/ui/gameAnimationOverlay.test.tsx`、`tests/setup.ts`、QA 脚本/README/spec。

## 3. TDD 与验证

### 3.1 TDD 红/绿

- 新增/更新布局测试后、实现前：`npx vitest run tests/ui/llmAnimationScreen.test.tsx tests/ui/GameAnimationModal.test.tsx --reporter=dot` → **4 failed | 37 passed (41)**，失败即缺失 `llm-anim-series` 类、缺失 `.llm-anim-game__top` 与对应 CSS 规则（与 F-01/F-02 修复目标一致）。
- 实现后定向 UI 测试：`npx vitest run tests/ui/llmAnimationScreen.test.tsx tests/ui/GameAnimationModal.test.tsx tests/ui/gameAnimationOverlay.test.tsx --reporter=dot` → **3 files / 60 tests passed**（llmAnimationScreen 29 + GameAnimationModal 12 + gameAnimationOverlay 19）。

### 3.2 真实浏览器布局实测（Edge headless + CDP，临时脚本，不改 QA 产物）

临时脚本（位于系统临时目录，不进入仓库）启动 `npm run dev:client -- --host 127.0.0.1 --port 5173`，Edge headless 通过 CDP 在 1600×1000 与 1024×768 下测量初始态（不手动滚动、不重置 scrollTop）：

| 场景 | 视口 | 页面 scrollH / scrollW | 关键测量（初始状态） | 结论 |
|---|---|---|---|---|
| 系列主页概念默认态（7 集含锁定提示） | 1600×1000 | 1000 / 1600 | 目录 y107–145、播放器 y207–909、字幕/分幕/控件 y881–909、页脚 y915–932；无横向溢出 | **全部首屏内（scrollHeight==innerHeight）** |
| 系列主页应用篇（编辑器关闭） | 1600×1000 | 1000 / 1600 | 播放器 y222–924、控件 y896–924、页脚 y930–946 | **全部首屏内** |
| 系列主页全部解锁+已看 | 1600×1000 | 1000 / 1600 | 播放器 y195–897、控件 y869–897、页脚 y903–920 | **全部首屏内** |
| 系列主页应用篇（编辑器打开） | 1600×1000 | 1114 / 1600 | — | 允许纵向滚动、无横向溢出 |
| 系列主页默认态 | 1024×768 | 944 / 1024 | 画布宽 976；播放器 y250–911 | 允许纵向滚动、无横向溢出 |
| 浮层初始打开（概念第 1 集） | 1600×1000 | 文档 1600×1460；dialog y90–910（h819）、`scrollTop=0`、scrollH=clientH=819、scrollW=clientW=1178 | top（标题/当前集/关闭/搜索/chips/应用篇）y91–252、画布 y258–768、控件/播放 y852–880；focus=`llm-anim__play` | **close/search/chips/play 全部在视口内，无内部滚动** |
| 浮层初始打开（切到应用篇） | 1600×1000 | 同上 | 同上；焦点仍在 `.llm-anim__play` | **通过** |
| 浮层初始打开（概念第 1 集） | 1024×768 | dialog y76–692（h615）、scrollH=clientH=615、scrollW=clientW=961 | top y77–244（chips 两行）、画布 y250–547、控件/播放 y634–662；focus=`llm-anim__play` | **close/search/chips/play 全部在视口内，无内部滚动** |
| 浮层初始打开（切到应用篇） | 1024×768 | 同上 | 同上；焦点仍在 `.llm-anim__play` | **通过** |

> 说明：临时 Vite dev server 在测量完成后因工作区中一个无关临时目录（`src/features/animation-series/.conceptRenderer.ts.*.tmpdir`）的 EBUSY watcher 错误退出；测量数据在此之前已完整输出，端口 5173/9432 已释放，无残留进程。该临时目录当前已不存在，与本次改动无关。

### 3.3 门禁命令

| 命令 | 结果 |
|---|---|
| `npx vitest run tests/ui/llmAnimationScreen.test.tsx tests/ui/GameAnimationModal.test.tsx tests/ui/gameAnimationOverlay.test.tsx --reporter=dot` | **3 files / 60 tests passed**，exit 0 |
| `npm run test:client -- --reporter=dot` | **97 files / 836 tests passed**，exit 0（含既有全量 UI/动画回归） |
| `npm run typecheck:client` | 通过（`tsc -p tsconfig.json --noEmit`，无错误输出） |
| `git status --short -- <本任务文件>` | 本任务仅触及上述 5 个文件（工作树中相关文件为既有 untracked）；未改共享引擎/episodes/受保护文件/QA/README/spec |
| 行尾空白/未决标记扫描（`[ \t]+$`/`TBD`/`待定`） | 修改文件中无匹配 |

## 4. 交接给 re-QA（t4）与复审（t5）

- **F-03 相关 QA 脚本更新（不在本任务权限内）**：
  1. 系列主页 1600×1000 增加首屏断言：`document.documentElement.scrollHeight <= innerHeight + 1`（当前实测 1000），或至少 `playRect.bottom <= innerH` 且 header/search/catalog/app/detail/canvas/caption/tabs/controls 均 `y>=0 && bottom<=innerH`。
  2. 浮层初始态断言不要先 `scrollTop=0` 或基于旧滚动位置；直接检查初始打开时 `close/search/chips/app/play` 的 `x>=0, y>=0, right<=innerW, bottom<=innerH`（当前实测全部满足，`modal.scrollTop===0`）。
  3. 旧检查 `modal1024: dialog 允许内部纵向滚动（内容高于可视区）` 已过时：修复后浮层内容在 1600×1000（819≤920）与 1024×768（615≤707）均完整容纳、无内部滚动；建议替换为「初始打开时标题/当前集/关闭/搜索/chips/播放控件均在视口内且不需滚动」。
  4. 截图 `01-*`/`17-*`/`18-*`/`33-*`/`34-*` 将呈新紧凑布局（浮层上下控件同屏）；现有检查 `series: 1600×1000 无横向溢出`、`auto[*]`、`modal1024` 等仍会通过，其余观测字段（`fixedNote` 等）未变。
- **其它 finding**：README 快速模式表述（F-04）、渲染器换行（F-05）、嵌套 main（F-06）及 QA 报告/README 观察项更新不属本任务范围，请由对应修复任务处理。
- 未 commit、未 push。
