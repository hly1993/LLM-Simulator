# T18 终审报告（客户端）：t17 开场 v2 全屏 / 23s 分镜 / USER CAM 撤除 + 整体回归

> 审阅者：`reviewer` · 任务：`t18`（review round 2，attempt 1）· 被审对象：`t17`（game-engineer，开场 v2）
> 基线：`review-task-3.md`（t6）、`review-task-3-round2.md`（t20，客户端 pass）、`task-17-report.md`、`task-13-report.md`（HUD）、`task-16-report.md`（LLM 不计分）
> **verdict = pass**（0 blocker / 0 high / 0 medium；1 条 low：reveal 阶段透明开场层仍拦截鼠标点击 3s，详见 F-18-01）。用户三点反馈（全屏沉浸 / 18–24s 分镜 / USER CAM 不挤布局）均真实解决；t13 HUD、t16 测试、F-01–F-05 修复无回退。

---

## 0. 字节绑定

| 项 | 值 |
|---|---|
| 产品面（194 文件：src/server/shared/tests/scripts + index.html/package*/vite/vitest/tsconfig*/.env.example/.gitignore/README） | `.superpowers/sdd/agent-internals-v2/review-t18-product.sha256` |
| 产品面聚合哈希 | `18e70358b48897967ad59d8ea811dbc87da7dd939573b95a0fcbefe9202ec7a9`（审阅结束复核 **0 变化**） |
| 客户端子面（156 文件：src/** + tests/**（不含 tests/server）+ index.html + README） | `.superpowers/sdd/agent-internals-v2/review-t18-client.sha256` |
| 客户端子面聚合哈希 | `f21474e9867f59b28dc8beb9182b9053d63034114f2fff094cd2367320582c33` |
| 相对 t20 的变更 | **删除 1**：`src/ui/components/UserCam.tsx`；**修改 8**：`src/App.tsx`、`src/styles/{components,layout}.css`、`src/ui/components/{IntroSequence,UserScene}.tsx`、`src/ui/screens/{GameScreen,TitleScreen}.tsx`、`tests/ui/intro.test.tsx`；新增 0；无其它产品/测试/文档改动 |
| 服务端层 | 与 t5 的 `review-t5-server-layer.sha256`（38 文件）**0 变化** → 未改 server/shared/scripts/package/vite/tsconfig/.env/.gitignore |
| 产品稳定性 | 最后产品 mtime 11:28:12；审阅 11:29–11:39 期间 0 产品变化（审阅者只写 `.superpowers/`） |

---

## 1. 用户三点反馈的独立验证

### 1.1 全屏沉浸（不再居中小框）—— **解决**

- **代码**：`IntroSequence.tsx:187-251` 的 `.intro__scene` 包住全屏 `intro__media`；`components.css:3940-3975` 新规则 `.intro__scene { position:absolute; inset:0; width:100vw; height:100vh }`、`.intro__media/.intro__video/.intro__fallback { inset:0; width/height:100% }`；`UserScene.tsx` 使用 `preserveAspectRatio="xMidYMid slice"`；不再有 `.intro__viewport` DOM（旧 CSS 残留但无 DOM）。
- **独立浏览器探针**（`verify/t18-intro-geometry.mjs`，真实 Edge + preview + CDP，39 项）：
  - typing 时 `scene` rect = **{x:0,y:0,w:1280,h:900}**；computed `position:absolute; width:1280px; height:900px; inset:0px`；
  - `UserScene` rect = {0,0,1280,900}，含 **13 个键帽 + 2 只手**；
  - 四角 HUD 实测：tl(28,24)、tr(right 1252,y24)、bl(y865)、br(right 1252,y850)；
  - `.intro__viewport` / `.intro__frame` 全程不存在；
  - 1024×800：scene rect = {0,0,1024,800}；
  - 截图 `visual/t18-intro-typing-1280.png`、`t18-intro-typing2-1280.png`、`t18-intro-typing-1024.png`：第一人称剪影/双手/键盘/桌面为主体，铺满视口，HUD 只在四角（人工目检）。
- t17 自带探针 `intro-v2.mjs` 26/26 复跑通过（seatFullscreen/typingFullscreen/fullscreen1024/noCenteredFrame）。

### 1.2 时长 18–24s + 完整分镜（不是只改计时器）—— **解决**

- **代码**：`INTRO_TOTAL_MS=23000`、`NON_REDUCED_STEPS` 为 2s/4s/11s/13s/15s/18s/20s；9 个 phase（boot/seat/typing/look/core/pan/dock/reveal/static）；`INTRO_TYPED_TEXT` + `INTRO_TYPED_TEXT_2` 两段；CSS `hud-typewriter`（第一段 2.2s，第二段 delay 3s + 2.4s）。
- **独立时间轴采样**（每 120ms，从 intro 出现计时）：
  ```
  boot=3ms  seat=2076  typing=4035  look=11038  core=13048
  pan=15043  dock=18031  reveal=20061  intro-gone=23056
  dock→reveal = 2030ms（≤2s 容差内）
  ```
- **两段打字 + 停顿**（CSS clip-path 实测）：
  - 6.35s：行1 `inset(0px 0% 0px 0px)`（已打完）、行2 `inset(0px 100% 0px 0px)`（尚未开始 → 停顿）；
  - 9.6s：两行都 `inset(0px 0% 0px 0px)`，截图 `t18-intro-typing2-1280.png` 可见两段完整文案；
  - 14s core 出现 `AGENT CORE BOOT`；17s pan transform≠none；19s dock 缩略 **~205×144 @ (7.6,10)**；20s reveal；23s 卸载。
- **SKIP/Esc/点击**：`IntroSequence` 的 SKIP 按钮、document Esc、根节点 onClick 三条路径；`intro.test.tsx` 覆盖；真实探针 Esc-during-intro 通过。
- 结论：不是「把计时器调长」，各阶段画面与 DOM 都真实存在。

### 1.3 USER CAM 不再挤布局 —— **解决**

- **删除常驻窗口**：`src/ui/components/UserCam.tsx` 已删除；`src/**`（含 CSS）中 `UserCam|user-cam` 引用 **0**；App 不再渲染 `<UserCam>`。
- **停靠过渡仅 2s**：设计 18–20s dock（CSS transition 1200ms），20–23s reveal 淡出；23s intro 卸载。实测 dock 出现 18031ms、reveal 20061ms、intro 卸载 23056ms；dock 缩略只在 18–20s 的过渡期。
- **不占布局/不遮挡**：
  - 标题：`.screen` padding-top 恢复 **24px**（非 126px），`.title__status` y=**192**、首个按钮 y=**454**；无 fixed overlay（探针过滤 pointer-events 后计数 0）；`USER LINK ●` 是标题状态行内联文本；
  - 游戏：`.game-layout` padding-top **12px**（非 116px），topbar y=**12**，`USER LINK` 指示在 topbar 内（`role=status`，非 fixed）；
  - 1280/1024 标题、关卡、游戏均无横向滚动（1280：1280/1280、1265/1265；1024：1024/1024、1009/1009）；
  - 截图：`t18-title-1280/1024.png`、`t18-levels-1280.png`、`t18-game-1280/1024.png`（标题/游戏左上无 CAM 窗口、无顶部黑带）。
- t17 自带 `introV2.noPersistentCamTitle/titleNotPushed/noCamLevels/noCamGameAndLayoutReclaimed` 复跑 26/26 通过。

---

## 2. 行为保持

| 项 | 证据 |
|---|---|
| 首次标记 / 二次不播 / 重看 | `tests/ui/intro.test.tsx` 8/8；`INTRO_SEEN_KEY` 独立键；「重看开场」入口 tests；产品未改 `storage/intro.ts` |
| SKIP/Esc/点击写标记 | 测试 + 真实探针（escapeDuringIntroClosesBrief/Intro） |
| reduced-motion（存档或 OS） | 全屏 static、`transform:none`、`INTRO_REDUCED_MS=1200`；我的探针实测 300ms 时 phase=static、rect=1280×900、transform none，随后 ~0.55s 内结束；截图 `t18-intro-reduced-1280.png`；OS media 单测 |
| 1280/1024 无横向滚动 | 我的探针与 `intro-v2.mjs`/`visual.mjs` 均 PASS |
| focus/Tab 不被阻断 | intro 结束后按 Tab → activeElement = BUTTON「进入运行时」，在 `.screen--title` 内；SKIP 按钮可聚焦；无焦点陷阱 |
| 现有 356 基线 | 实际 **59 files / 369 tests** 全绿（t19 后基线；t17 只替换 intro.test 8 条，未减其它用例） |
| 无控制台错误/异常 | 我的探针 `noExceptions=[]`、`noConsoleErrors=[]`；资源错误仅 favicon、无 key `/api/health`；视频 HEAD 404 未产生 console error |

---

## 3. 回归：t13 / t16 / F-01–F-05 / 玩法

| 项 | 结果与证据 |
|---|---|
| t13 HUD/布局 | 更新后的 `verify/visual.mjs` **23/23**（含 `hudStatus/slotBay/actionKeys/effectHolo/debriefRating/debriefStamp/debriefWall`），另 `tests/ui/hud.test.tsx` **11/11**；`ui.mjs preview` **84/84** |
| t16「LLM 不参与计分」 | `tests/ui/llmClient.test.ts` **13/13**（含真实深相等回归）；文件未被 t17 修改（产品 diff 只有 intro.test） |
| F-01–F-05 修复 | 相关文件（useKeyboard/effectGroundingSnapshot/suggestions 等）未被 t17 改动；定向 **41/41**（keyboard 9、llmClient 13、effectGrounding 1、suggestions 7、hud 11）；真实 keyboard CDP：F-01 相关 **7/7 PASS**（summary 项仍为 t20 已知 F-09 low，非回退） |
| 玩法/状态/计分/关卡/LLM | 产品 diff 仅 8 个 UI/样式文件 + 1 删除；engine 244/244、LLM client 34/34；存档 schema（v2/grounding 可选）未变；未改 `src/engine/**`、`src/levels/**`、`src/llm/**`、`src/storage/**` |
| 未改 server/package/vite/docs/README | 服务端层 38 文件 0 变化；README/index.html/package.json/vite.config/tsconfig/docs mtime 未变；无新依赖；无 `public/` 素材（空） |

---

## 4. 临时副本变异（`%TEMP%\t18-mut`，仓库未改）

| # | 变异 | 结果 |
|---|---|---|
| M18-A | IntroSequence 加回 `<div class="intro__viewport">`（全屏结构回退） | `tests/ui/intro.test.tsx` **1 failed**（时间轴用例的 `querySelector('.intro__viewport')===null` 断言） |
| M18-B | App 加回常驻 `<div data-testid="user-cam">`（CAM 常驻回退） | intro 测试 **2 failed**（SKIP 后无 CAM / 标题+游戏无 CAM） |
| M18-C | `INTRO_TOTAL_MS 23000 → 8600`（只改计时器） | intro 测试 **1 failed**（18000–24000 断言 + 阶段推进） |
| M18-D | CSS `.intro__scene` 从 `absolute/inset:0/100vw/100vh` 改成 `relative + width:min(780px,84vw)`（全屏→小框） | 临时副本 build 后跑我的浏览器几何探针：`typingSceneFullscreen`、`sceneCssFullscreen`、`userSceneCoversViewport`、`hudCorners`、`fullscreen1024`、`reducedStaticFullscreen` **6 项 FAIL**（基线 39/39 PASS）；随后还原 |
| 恢复后 | intro 测试 8/8、几何探针 39/39 | 仓库产品未改；临时副本 CSS/DOM 已还原 |

结论：新增结构断言与浏览器几何断言都能在「全屏→小框 / CAM 常驻 / 只改计时」下变红；不是自证式测试。

---

## 5. Findings（仅 1 条 low）

### F-18-01（low）reveal 阶段（20–23s）透明开场层仍拦截鼠标点击

- **problem**：`.intro--reveal` 只把背景设透明、场景淡出，但 `.intro` 仍是 `position:fixed; inset:0; z-index:200; pointer-events:auto`。真实浏览器探针在 21s 时取「进入运行时」按钮中心，`document.elementFromPoint` 返回 `intro-sequence`（不是按钮）；用 CDP 在该坐标点击会**结束开场但不激活按钮**（after click: intro=false, title=true, game=false）。23s 后同一坐标命中 BUTTON。即 20–23s 主界面虽已可见，鼠标点击被开场层吞掉；t17 报告第 22 行「主界面一直在背后可交互」不准确。
- **影响**：仅 3s 窗口且点击等价于「跳过开场」；不遮挡视觉、不影响键盘（Tab 可直接到标题按钮）、23s 后完全正常，故 low。
- **requiredFix**：在 `.intro--reveal` 上设 `pointer-events:none`（保留 `.intro__skip` 自身 `pointer-events:auto`），或把 reveal 缩短到 ≤1s / 提前卸载；同时更正 t17 报告该句。补一条真实浏览器断言（reveal 时 `elementFromPoint` 命中标题按钮或 `.intro` 为 none）。
- **file**：`src/styles/components.css:4020-4030`（`.intro--reveal`）；`src/ui/components/IntroSequence.tsx:164-175`

---

## 6. 观察项（非 finding）

- **O1** 旧 t13 开场 CSS 仍残留：`.intro__viewport`、`.intro--collapse/hold`、`.intro__typed-text` 等选择器无 DOM 使用；不影响功能，建议 v2.1 清理。
- **O2** 视频分支未端到端：仓库无 `public/intro/first-person.mp4`，只验证了 HEAD 404 → 全屏 SVG 回退；`<video muted/autoplay/playsInline/onError>` 仅代码审阅。
- **O3** 1024 只截了 typing 全屏与收拢后的 title/game；dock/reveal 未逐帧截图（t17 已声明）；几何探针已在 1024 验证全屏与布局。
- **O4** t20 残余 low 仍在：F-09 `isInteractiveTarget` 未含 `<summary>`（本次 keyboard CDP 仍 FAIL summary 项）、F-10 效果窗 objective 行无 sourceEventId；均与 t17 无关，不阻断 t7。
- **O5** dock 过渡视觉持续 ~2s（18–20s）+ reveal 淡出 700ms；USER CAM 组件已删除，若严格按「≤2s 过渡」口径，缩略在 20.7s 前仍可见；属过渡动画，非常驻窗口。
- **O6** 标题 `title__status` 不再 `aria-hidden`（t13 设置过），USER LINK 指示可被读屏读到；与无障碍目标一致。

---

## 7. 逐条验收（t18 契约）

| # | 验收 | 状态 | 证据 |
|---|---|---|---|
| 1 | 全屏沉浸真实成立：截图/代码证明第一人称铺满视口、无居中小框；剪影/双手/键盘/桌面为主体；HUD 不挡主体 | **passed** | §1.1；`t18-intro-typing-1280/1024.png`；rect=1280×900/1024×800；13 键帽+2 手；四角 HUD；no `.intro__viewport` |
| 2 | 18–24s 且分镜完整（入座/两段打字与停顿/看屏幕/BOOT/拉远/收拢/展开），不是只改计时；SKIP/Esc/点击可跳过 | **passed** | §1.2；时间轴 2.076/4.035/11.038/13.048/15.043/18.031/20.061/23.056s；两段+停顿；M18-C KILLED |
| 3 | USER CAM 不再挤布局：停靠 ≤1.5–2s 过渡、无常驻覆盖层/预留窗口/遮挡或平移标题/按钮/槽；1280/1024 关卡/游戏不被挤 | **passed** | §1.3；UserCam 删除；title pad 24/status 192；game pad 12/topY 12；无 fixed overlay；无横向滚动；M18-B/M18-D KILLED |
| 4 | 首次标记/二次不播/重看/SKIP 写标记/reduced 静态直进；1280/1024 无横向滚动；focus/Tab 不被阻断 | **passed** | §2；intro tests 8/8；reduced 实测；Tab 到「进入运行时」；无异常 |
| 5 | t13 HUD、t16 真实断言、F-01–F-05 无回退；未改玩法/状态/存档 schema/计分/关卡/LLM；未改 server/shared/package/vite/docs/README | **passed** | §3；视觉 23/23、hud 11、llmClient 13、定向 41；engine 244；服务端层 0；产品 diff 仅 8+1 文件 |
| 6 | 独立三闸通过；临时副本变异（全屏→小框、CAM→常驻）使测试失败并记录；视觉截图/几何证据充分 | **passed** | §4；M18-A/B/C/D；三闸 369/0/0；截图 14+8 张；几何探针 39/39 |
| 7 | 报告 review-final-client.md 存在并绑定产品面哈希；无 blocker/high 才 pass | **passed** | 本报告 §0；0 blocker/high/medium；1 条 low（F-18-01） |

**verdict = pass**。F-18-01 为 low（reveal 3s 点击穿透缺失），建议在 t7 前顺手修（`pointer-events:none` + 一条浏览器断言）或记录到 v2.1；不阻断 t7。

---

## 8. 未覆盖（如实声明）

1. 真实 key 的 LLM live 路径（人工项）仍未验证。
2. 人工审美/沉浸度/0.5s 可读性/晕眩评估未做；自动探针只验证几何、时间轴、HUD、无覆盖层、无滚动。
3. 视频分支（HEAD 探测、`<video>`）无真实素材，未端到端；仅代码 + 404 回退。
4. 1024 dock/reveal 未逐帧截图；只验证 typing 全屏与收拢后标题/游戏。
5. Safari/Firefox、iOS safe-area 实机、真实 OS 辅助功能体验未测。
6. 沙盒 seed 穷举、L2–L5 逐关截图仍为既有未覆盖项。

---

## 9. 证据索引

| 资产 | 说明 |
|---|---|
| `logs/review-t18-client-test.log` / `typecheck.log` / `build.log` | 369 tests / 0 / 0 |
| `logs/review-t18-engine.log` / `client-probe.log` | engine 244/244、LLM client 34/34 |
| `logs/review-t18-intro-v2.log` | t17 intro-v2 26/26 |
| `logs/review-t18-geometry.log` + `visual/t18-intro-typing*.png` / `t18-title/game/levels*.png` / `visual/t18-intro-geometry.json` | 独立几何/时间轴探针 39/39 + 截图 |
| `logs/review-t18-visual-hud.log` | 更新后 HUD 视觉探针 23/23 |
| `logs/review-t18-ui-preview.log` | 真实 Edge 全流程 84/84 |
| `logs/review-t18-keyboard-cdp.log` | F-01 相关 7/7 PASS（summary 为已知 F-09 low） |
| `logs/review-t18-reveal.log` | F-18-01：reveal 时 elementFromPoint 命中 intro；点击只结束开场 |
| `logs/review-t18-mutation-css.log` | M18-D：全屏→小框后浏览器探针 6 项 FAIL |
| `verify/t18-intro-geometry.mjs` / `t18-reveal-hit-probe.mjs` | 独立探针（只读运行） |
| `review-t18-product.sha256` / `review-t18-client.sha256` | 字节绑定清单 |
