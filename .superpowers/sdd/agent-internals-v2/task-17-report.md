# t17 实施报告：开场 v2（全屏沉浸 / 18–24s / 无常驻 USER CAM）

- 任务：`t17`（implementation）· 执行者：`game-engineer` · attempt：`20826435-b9ee-4987-9508-10b094ad48b9`
- 日期：2026-12-14（Asia/Shanghai）· 工作目录 `D:\LLM模拟器`
- 结论：**开场从 8.6s 居中小框重做为 23s 全屏第一人称；USER CAM 常驻覆盖层删除，改为标题/游戏顶栏的 `USER LINK ●` 不占位指示；主布局回收 t13 为 CAM 预留的 116/126px padding；视频素材缺失时回退全屏 SVG/CSS。客户端 59 files / 369 tests、typecheck 0、build 0；intro-v2 视觉探针 26/26；旧 HUD 视觉 23/23、t12 UI 84/84、engine 244/244 均通过。**

---

## 1. 全屏开场（Part 1）

### 1.1 分镜（非 reduced，总 23s，落在 18–24s）

| 时间 | 画面 | 实现 |
|---|---|---|
| 0–2s | 黑屏自检：`AGENT INTERNALS 2.0 // BOOT` / `USER LINK: SEARCHING…` | `.intro__boot` 全屏居中文本（无取景框） |
| 2–4s | 用户入座/前倾，画面从暗到亮 | `.intro__scene` 全屏 + `intro-seat-bright` 2s（opacity/brightness） |
| 4–11s | 两段打字 + 停顿/修改：`帮我看看这份发布说明，今晚要上线` → `改一下：今晚 20:00 前，负责人是谁？` | 两条 `intro__typed-line`，CSS typewriter；第二段延迟 3s；手/键机械动画 |
| 11–13s | 停手看向屏幕 | `phase=look`，场景轻微 1.025 推近 |
| 13–15s | `AGENT CORE BOOT` 进度 | `.intro__core` 64% 进度条 |
| 15–18s | 镜头缓慢拉远/推近切换 | `phase=pan`，场景 1.075 scale |
| 18–20s | 画面缩小并停靠左上（仅过渡缩略，2s） | `phase=dock`，scene 缩到左上（约 205×144），HUD/文字淡出 |
| 20–23s | 主界面 HUD/标题/操作区展开 | `phase=reveal`，缩略淡出、overlay 透明；t17 时 reveal 层仍拦截点击（F-18-01，t23 已改为 pointer-events:none） |
| 23s | Intro 卸载 | 只写首次标记，无常驻窗口 |

- `SKIP`、`Esc`、点击任意处随时跳过；跳过/结束只结算一次并写 `llm-agent-sim/intro-seen`。
- `prefers-reduced-motion`（存档偏好或 OS media）：**全屏静态构图 ~1.2s** 短淡入后进主界面；无推拉/打字/缩放。
- HUD 只在四角：`USER LINK/STATE`（左上）、`SIGNAL/NOISE + 时间码`（右上）、`REC/CAM`（左下）、`AGENT OS/时间码`（右下）；终端输入回显在画面下缘，不压主体。

### 1.2 全屏实现

- `src/ui/components/IntroSequence.tsx`：`IntroPhase` 扩为 `boot/seat/typing/look/core/pan/dock/reveal/static`；23s 时间轴；两段台词；角落 HUD；视频探测/回退。
- `.intro__scene`：`position:absolute; inset:0; width:100vw; height:100vh`；`UserScene` SVG 加 `preserveAspectRatio="xMidYMid slice"`，铺满视口（不再 `min(780px)` 居中小框、无边框/clip 取景框）。
- 场景层次：房间网格、屏幕径向光、用户剪影/肩/双臂、键盘/双手、扫描线/暗角；`typing` 时手/键短促机械动画；`pan`/`dock` 用 transform 做机械式镜头。
- 截图：`intro-v2-boot-1280.png`、`intro-v2-seat-1280.png`、`intro-v2-typing-1280.png`、`intro-v2-look-1280.png`、`intro-v2-core-1280.png`、`intro-v2-pan-1280.png`、`intro-v2-dock-1280.png`、`intro-v2-fullscreen-1024.png`。

### 1.3 视频素材 / 回退

- 当前仓库**没有** `public/intro/first-person.mp4`（`public/` 为空），因此实际运行走**全屏 SVG/CSS fallback**，视觉探针 `introV2.svgFallbackWhenNoVideo` 通过。
- 代码已支持视频：mount 时 `HEAD /intro/first-person.mp4`，仅当 200 + `content-type: video/*` 才渲染 `<video data-testid="intro-video" autoPlay muted playsInline>`；缺失/加载失败/onError 自动回退 SVG。UI/文字不烧进视频。使用 HEAD 而非 `<video>` 直接加载，避免素材缺失时控制台资源错误。
- 未新增素材/依赖；若后续放入 10–15s 视频，会自然落在 2–18s 的画面段（自检 0–2、收拢 18–23）。

---

## 2. USER CAM 不再挤布局（Part 2）

### 2.1 收成什么

- **删除** `src/ui/components/UserCam.tsx`（不再渲染任何 `user-cam` 覆盖层）。
- 停靠过渡（18–20s）只保留约 2s 的缩略画面；`reveal` 淡出，intro 23s 卸载后**没有任何常驻窗口**。
- 状态指示改为**不占布局**的顶部胶囊：
  - 游戏屏 AGENT OS 状态条：`USER LINK ●`（`data-testid="user-link-indicator"`，role=status，带 `user-link-indicator__dot`）；
  - 标题屏状态行：`USER LINK ●`（同一 testid）；
  - 不新增独立窗口、不覆盖标题/按钮/上下文槽，不阻断 Tab/键盘。

### 2.2 布局回收

- `src/styles/layout.css`：
  - `.game-layout` 顶部 padding 从 `116px` 恢复为 `var(--sp-3)`（12px）；顶部状态条 y≈12（视觉探针 `introV2.noCamGameAndLayoutReclaimed`）。
  - `.screen` 顶部 padding 从 `126px` 恢复为 `var(--sp-5)`（24px）；标题状态行 y≈192（垂直居中，不是 CAM 挤压）。
- 删除不再使用的 `.user-cam*` CSS；`.user-link-indicator` 使用内联胶囊，不改变任何页面网格/列宽。
- 布局对比：
  - t13：左上有固定 150×112 摄像头 + 游戏/标题顶部预留 116/126px；
  - t17：无固定窗口、无预留带，游戏顶栏 y=12，关卡/游戏/标题内容回到原始布局。
- 截图：`intro-v2-title-1280.png`、`intro-v2-title-1024.png`、`intro-v2-levels-1280.png`、`intro-v2-game-1280.png`、`intro-v2-game-1024.png`。

---

## 3. 测试与证据

### 3.1 单元/组件测试

`tests/ui/intro.test.tsx` 重写为 8 条：
- 首次播放/SKIP 写标记/进入标题，**无常驻 USER CAM**，标题有 `USER LINK` 指示；
- 二次不播、重看开场；
- Esc/点击跳过；
- 游戏屏与标题只留状态指示，`queryByTestId('user-cam') === null`；
- 开场中进入关卡，Esc 仍关 MISSION BRIEF；
- 非 reduced 时间轴 23s：boot→seat→typing（两段台词）→look→core→pan→dock→reveal→finish；无 `.intro__viewport` 居中小框；
- 存档/OS reduced：全屏静态、~1.2s 直进，无 dock/推拉；
- `INTRO_TOTAL_MS` 断言在 18000–24000。

```text
$ npm run test:client
Test Files  59 passed (59)
     Tests  369 passed (369)        # t19 后基线；开场测试替换为 v2 但仍 8 条
exit 0                              # logs/t17-client.log

$ npm run typecheck:client
> tsc -p tsconfig.json --noEmit    （无输出）exit 0   # logs/t17-typecheck.log

$ npm run build:client
✓ built in 748ms
dist/assets/index-DdC-zdce.css   68.11 kB │ gzip: 13.19 kB
dist/assets/index-Bd2CO09Q.js   361.97 kB │ gzip: 119.66 kB
exit 0                              # logs/t17-build.log
```

### 3.2 视觉探针（新增 `verify/intro-v2.mjs`，headless Edge）

**26/26 PASS**（日志 `logs/t17-intro-v2.log`、`visual/intro-v2-report.json`）：
- `introV2.bootBlack`、`seatFullscreen`（1280×900 scene=1280×900）、`noCenteredFrame`、`typingFullscreen`、`typingTwoSegments`、`cornerHud`、`svgFallbackWhenNoVideo`；
- `fullscreen1024`（1024×800 scene=1024×800）；
- `cameraMove`、`dockThumbnail`（缩略约 205×144，x/y<200，仅过渡）；
- `noPersistentCamTitle`（cam=false、indicator=1、fixedOverlays=0）、`titleNotPushed`（无 126px padding）、`noCamLevels`、`noCamGameAndLayoutReclaimed`（topY=12、padTop=12px）；
- `noOverflow` 1280/1024 title/levels/game（1280：1280/1280 或 1265/1265；1024：1024/1024 或 1009/1009）；
- `reducedStaticFullscreen`（phase=static、full=true、transform=none）、`reducedFinishes`；
- `noExceptions=[]`、`noConsoleErrors=[]`；资源错误仅 favicon / 无 key `/api/health`（视频 HEAD 404 不产生控制台错误）。

### 3.3 回归

- `verify/visual.mjs`（t13 HUD/布局探针）已更新为 t17 语义：跳过开场、检查 `USER LINK` 指示且无 `user-cam`、游戏 topbar 不再被 CAM 挤压；**23/23 PASS**（`logs/t17-visual-hud.log`）。
- `verify/ui.mjs preview` **84/84**（`logs/t17-ui-preview.log`）；`verify/engine.ts` **244/244**（`logs/t17-engine.log`，玩法/计分未变）。

---

## 4. 变更文件

**产品**：
- `src/App.tsx`（移除 UserCam）
- `src/ui/components/IntroSequence.tsx`（全屏 v2 时间轴/视频探测/四角 HUD/两段台词）
- `src/ui/components/UserScene.tsx`（`preserveAspectRatio="xMidYMid slice"`）
- `src/ui/components/UserCam.tsx`（**删除**）
- `src/ui/screens/GameScreen.tsx`（USER LINK 状态指示）
- `src/ui/screens/TitleScreen.tsx`（USER LINK 状态指示、去掉 aria-hidden）
- `src/styles/layout.css`（回收 116/126px 预留）
- `src/styles/components.css`（全屏开场 v2 样式、删除 user-cam 样式、指示胶囊）

**测试/探针**：
- `tests/ui/intro.test.tsx`（重写 8 条）
- `.superpowers/sdd/agent-internals-v2/verify/intro-v2.mjs`（新增）
- `.superpowers/sdd/agent-internals-v2/verify/visual.mjs`（更新为无 CAM 语义）
- `.superpowers/sdd/agent-internals-v2/task-17-report.md`
- `visual/intro-v2-*.png`（14 张）、`visual/intro-v2-report.json`、`logs/t17-*.log`

未修改：`server/`、`shared/`、`scripts/`、`tests/server/`、`package*.json`、`vite.config.ts`、`vitest*.config.ts`、`tsconfig*.json`、`docs/`、`README.md`、`.gitignore`、`index.html`、`dist/`（构建产物）。无新增依赖/外部素材；`public/intro/` 为空，因此无视频文件。

---

## 5. 验收映射（按合同 8 条顺序）

| # | 验收 | 状态 | 证据 |
|---|---|---|---|
| 1 | 全屏沉浸：画面铺满视口、不再居中小框；剪影/双手/键盘/桌面占主体；HUD 只在四角不挡主体；若存在 mp4 全屏使用（muted/autoplay/playsinline/onError 回退），UI 不烧进视频 | ✅ | `IntroSequence`/`UserScene`/CSS；`introV2.seatFullscreen/typingFullscreen/fullscreen1024/noCenteredFrame/cornerHud`；视频 HEAD+onError fallback；当前无 mp4 → `svgFallbackWhenNoVideo` 通过；截图 intro-v2-* |
| 2 | 时长 18–24s：自检/入座/两段打字停顿/看屏幕/CORE BOOT/镜头/停靠/展开；视频 10–15s 可嵌入；SKIP/Esc/点击可跳过 | ✅ | 23s 时间轴（INTRO_TOTAL_MS=23000）；intro 测试逐段断言；`introV2.typingTwoSegments/cameraMove/dockThumbnail`；SKIP/Esc/点击测试 |
| 3 | USER CAM 不挤布局：停靠后最多 1.5–2s 过渡缩略，然后收成状态指示或淡出；无常驻 150×112；不遮挡/平移标题/按钮/上下文槽；关卡/游戏不得被挤 | ✅ | 删除 UserCam 组件；dock 仅 18–20s 缩略；23s 后无 `user-cam`；title/game `user-link-indicator`；layout padding 恢复；`introV2.noPersistentCamTitle/noCamLevels/noCamGameAndLayoutReclaimed`；截图 title/game/levels |
| 4 | 首次标记/二次不播/重看/SKIP 写标记/reduced-motion 静态直进；reduced 无推拉/打字/缩放 | ✅ | intro 测试 8 条；INTRO_REDUCED_MS=1200；`introV2.reducedStaticFullscreen/reducedFinishes`；标记键 `llm-agent-sim/intro-seen` 不变 |
| 5 | 1280/1024 无横向滚动；focus-visible；不阻断 Tab/键盘；主布局未被 CAM 挤压/平移；现有 356 测试全绿；新增测试覆盖全屏/无小框/无覆盖层/布局不被占用/视频缺失回退 | ✅ | 369 tests；`noOverflow.*` 实测；focus-visible/键盘沿用 t19；intro 测试无 cam/无 viewport；`svgFallbackWhenNoVideo`；布局 topY=12/padTop=12px |
| 6 | 若提供 mp4/webm + cover.webp：全屏 muted/autoplay/playsinline；缺失/onError 回退仍全屏；素材放 public/intro/，无新依赖 | ✅（按“若提供”） | 当前无素材，走 SVG 回退；代码支持 HEAD 探测 + video onError；未新增依赖/素材 |
| 7 | headless Edge 1280/1024 检查全屏、无小框、无横向滚动、主界面未被 CAM 占用；截图 intro-v2-*.png；无控制台错误 | ✅ | `intro-v2.mjs` 26/26；14 张截图；noExceptions/noConsoleErrors；资源错误仅 favicon/api |
| 8 | 未改玩法/状态/存档 schema/计分/关卡/LLM；未改 server/shared/scripts/package/vite/tsconfig/docs/README/.gitignore；无新依赖；三闸真实通过；报告含分镜/布局对比/素材回退/未覆盖 | ✅ | 仅 src/ui、styles、tests、.superpowers、public（无文件）；engine 244/244；t12 UI 84/84；build/typecheck/test 日志；本报告 |

---

## 6. 未覆盖 / 已知边界

1. **视频分支未端到端**：仓库没有 `public/intro/first-person.mp4` / `.webm` / `cover.webp`，因此实际只验证了全屏 SVG 回退；视频 `<video>` 路径仅代码 + onError 逻辑，未在真实素材上跑。若后续放入素材，建议再跑一次 `intro-v2.mjs`（应出现 `intro-v2…video` 且仍全屏）。
2. **人工审美/沉浸度**：未做真人 3 人观看/0.5s 可读性/晕眩评估；自动探针只验证构图尺寸、四角 HUD、无小框、无覆盖层、无滚动。
3. **1024 开场**只截了 typing 全屏 + 收拢后的 title/game；未逐帧截 1024 的 dock/reveal。
4. **视频音频**：无音频要求，视频 muted；未做声音。
5. **Safari/Firefox** 未测；`env(safe-area-inset-*)` 仅作兼容写法，未在 iOS 实机验证。
6. **旧 t13 视觉探针**已改为 t17 语义（跳过开场、USER LINK 指示、无 cam），历史 t13 截图 `intro-*` 保留但不再重新生成；t17 证据以 `intro-v2-*` 为准。
