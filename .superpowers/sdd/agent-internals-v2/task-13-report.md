# t13 实施报告：战术终端 HUD + 首次启动第一人称开场

- 任务：`t13`（implementation）· 执行者：`game-engineer` · attempt：`1c925cd5-e94b-4393-972a-e1b9e985ae23`
- 日期：2026-12-14（Asia/Shanghai）· 工作目录 `D:\LLM模拟器` · headless Edge `Edg/159.0.4402.55`
- 结论：**Part A（深空战术终端 HUD）与 Part B（首次启动第一人称开场）均完成；未改玩法/状态与存档 schema/计分/关卡数据/LLM 调用/依赖/服务端；客户端 57 files / 356 tests 全绿；typecheck 0；build 0；t12 原有 84 项浏览器探针全绿；新增 headless Edge 视觉探针 22/22、截图 15 张 + reduced-motion 截图 1 张；无 JS 异常/控制台错误。**

> “现有 325 测试”指合同写作时的基线；实际接单时仓库为 t11/t14 后的 **337** 条。本任务保持全部既有测试通过并新增 19 条（2 个新文件 + effectWindow 1 条断言），收口 **356** 条。

---

## 1. 改造清单

### 新增

| 文件 | 作用 |
|---|---|
| `src/storage/intro.ts` | 独立首次启动标记 `llm-agent-sim/intro-seen`（`hasSeenIntro` / `markIntroSeen`），**不进存档 schema** |
| `src/ui/components/UserScene.tsx` | 纯 SVG 第一人称场景：昏暗房间、用户剪影、桌沿键盘、双手、屏幕光晕/扫描线；`typing`/`reducedMotion`/`compact` |
| `src/ui/components/IntroSequence.tsx` | 开场时间轴、黑屏自检、打字回显、AGENT CORE BOOT、收拢动画、SKIP/Esc/点击跳过、reduced-motion 静态模式 |
| `src/ui/components/UserCam.tsx` | 主界面左上角常驻 USER CAM（纯展示，`pointer-events:none`，无 focusable） |
| `tests/ui/intro.test.tsx` | 8 条：首次播放/标记、二次不播、重看、SKIP/Esc/点击、时间轴、reduced（存档偏好 + OS media）、USER CAM 不可聚焦、开场中 Esc 关闭 MISSION BRIEF |
| `tests/ui/hud.test.tsx` | 11 条：状态条/代号/读数/状态灯、数据弹仓/实体键、ANOMALY/REWIND/COMMENDATIONS、低资源警示、MISSION BRIEF、作战地图、JSON 高亮、MISSION DEBRIEF、失败盖章、全息窗 |
| `.superpowers/sdd/agent-internals-v2/verify/visual.mjs` | headless Edge + CDP 视觉探针（1280/1024 截图、无横向滚动、无异常、Escape-during-intro、OS reduced-motion） |
| `.superpowers/sdd/agent-internals-v2/visual/` | 15 张截图 + reduced 截图 + `visual-report.json` + 门禁/探针日志 |
| `.superpowers/sdd/agent-internals-v2/task-13-report.md` | 本报告 |

### 修改

- `src/App.tsx`：开场状态与标记、重看入口、USER CAM、把 Intro 放在内容之后（避免卸载开场时 fragment 位移导致主界面重挂载）。
- `src/storage/keys.ts` 未改（标记在 `intro.ts`，与 `SAVE_KEY` 分离）。
- `src/ui/screens/TitleScreen.tsx`：AGENT OS 状态行、HUD 标题排版、`重看开场`（`data-testid="replay-intro"`；放在 `.title__toggles`，保持 `.title__actions` 仍为 4 个入口）。
- `src/ui/screens/LevelSelectScreen.tsx`：作战地图容器/连接线/任务节点（代号、LED、锁定红字），保留 `.level-card`/`best-*`/按钮语义。
- `src/ui/screens/GameScreen.tsx`：AGENT OS 状态条（`data-testid="agent-os-status"`、`mission-code`、`hud-telemetry`、`os-status-led`）、低资源/失败/目标完成提示（`hud-alerts`，只读 view）、MISSION BRIEF 传参、ResultOverlay 传 `reduceMotion`。
- `src/ui/components/ConceptCard.tsx`：升级为 **MISSION BRIEF**（代号 / OBJECTIVE / THREAT / TOOLKIT / PROTOCOL / DEPLOY / 跳过）；保留焦点、焦点陷阱、Esc、`role=dialog`；`开始` 保持 `aria-label="开始"`。
- `ActionDeck`：图标、编号、热键、选中光束、按下反馈、禁用机械锁 `▩` + 原因。
- `SlotCard` / `SlotGrid`：序号 `#01`、来源、token、信任 LED、系统槽 `▩ 固定`；弹仓容器 `data-testid="slot-bay"`；淘汰残影。
- `ChatPanel`：`TERMINAL // 对话`、RX/TX 帧数、扫描进入。
- `Composer`：终端提示符 `>`（`composer__prompt`），输入/断言预览行为不变。
- `SuggestionBar`：`PREDICTIVE MODULE // 建议`（采纳/编辑/忽略逻辑未改）。
- `ToolJsonEditor`：只读语法着色层（行号、key/string/number/boolean 色）、错误行高亮 `json-error-line`；`parseToolCall` 校验/执行链路完全未改。
- `EffectWindow`：`HOLO // 本回合效果`、切角/扫描/全息边、Delta 箭头+色条（`data-holo="true"`）。
- `ResultOverlay`：`MISSION DEBRIEF` 抬头、大号 RATING、`PASS/FAIL` 盖章、装饰数字滚动（`data-testid="debrief-roll"`，静态 `result-total` 不变）、`NEXT MISSION` 标签；全部使用 `LevelResult`/`DebriefReport` 真实数据。
- `BadgeStrip` / `BriefPanel` / `MemoryPanel` / `PipelineRail` / `CurveballBanner` / `UndoButton`：COMMENDATIONS 徽章条、MISSION/CACHE 标题、ANOMALY/REWIND 标签；语义与 aria 保留。
- `tests/setup.ts`：每个用例前默认写入 intro 标记（既有 App 级测试不受开场干扰）；开场测试自行移除。
- `tests/ui/effectWindow.test.tsx`：补 `data-holo` 断言。
- `src/styles/base.css` / `layout.css` / `components.css`：HUD 主题与动效（详见 §3、§4）；同时修复 `#root > *` 强设 `position:relative` 覆盖 `position:fixed` 的问题（导致 USER CAM 占位、开场非全屏）。

### 未改

`server/`、`shared/`、`scripts/`、`tests/server/`、`package.json`、`package-lock.json`、`vite.config.ts`、`vitest*.config.ts`、`tsconfig*.json`、`docs/`、`README.md`、`.gitignore`、`index.html`、`dist/`（构建产物）。无新增依赖、无外部图片/视频/字体；所有场景为 SVG/CSS。

---

## 2. Part A：深空战术终端 HUD

### 2.1 全局框架

- 近黑冷底 `#04070d` + 22px 细网格 + 顶部冷光 + 固定扫描线/暗角（`body::before/after`，pointer-events:none，不参与 Tab）。
- `.panel` / `.hud-bar` / `.overlay__panel` 统一 `clip-path` 切角、1px 发光边框、内侧角标、标题条扫描纹。
- 语义色保持：琥珀=注意力（debt/attention/selected）、青=输出（token/chat player/current stage）、紫=上下文（slots/memory/suggestions/progress）、红=风险（stale/locked/error/autopsy）、绿=信任（trust/badges/PASS）。
- 状态灯：`hud-led--nominal/critical/anomaly/fatal/complete`，颜色 + `aria-label` 文本双通道。

### 2.2 游戏化节点（全部只读既有 view/result）

- **AGENT OS 状态条**：品牌、`OP-01/OP-SBX` 代号、步骤/TKN/ATT 小读数、状态灯；1280/1024 截图见 `visual/game-*.png`。
- **MISSION BRIEF**：`OP-XX`、OBJECTIVE（目标+概念）、THREAT（反例）、TOOLKIT（本关工具）、PROTOCOL、预计时长；`开始 · DEPLOY` + `跳过简报`；扫描进入（280ms steps）。
- **作战地图**：`ops-map` 节点网格 + 虚线航线 + 解锁绿 LED/锁定红 LED、锁定红字；保留 `.level-card`、`best-*`、禁用语义。截图 `levels-1280/1024.png`。
- **实体动作键**：5 个 `role=tab`，编号 kbd、图标、标签、描述、选中琥珀光束、`:active` 1px 下压、禁用斜纹 + `▩` 锁 + 原因。
- **数据弹仓**：`slot-bay`、`#01` 序号、来源、token、信任 LED、系统 `▩ 固定`；失效-红色虚线、淘汰 `slot-ghost` 240ms 残影。
- **ANOMALY / REWIND / 勋章 / 承诺**：ANOMALY 标签保留原文“有变化要来了”；REWIND 标签保留“撤回一步”；COMMENDATIONS 8 徽章；`habit` 承诺卡（斜纹/紫边/选中态）。
- **MISSION DEBRIEF**：大号评级（S/A/B/C/F 按 `result.total`/`passed`）、星级、旋转 `PASS/FAIL` 盖章（240ms）、`LIVE` 数字滚动（300ms，reduced 直接终值）、指标矩阵、验尸档案（红边/证据/建议）、徽章墙、习惯承诺、`NEXT MISSION`。
- **低资源/致命/完成 HUD 警示**：`hud-alerts`（固定右上、pointer-events:none）按 `attention=0`、token≥85%、risk≥70、`ended+passed/failed`、required objectives 全达成显示；不写状态。

### 2.3 终端 / 全息质感

- 聊天 `TERMINAL` 头部 + RX/TX 帧数 + 带角色色边的扫描进入。
- 输入终端提示符 `>`；建议模块 `PREDICTIVE MODULE`（采纳/编辑/忽略/换一批逻辑未改）。
- JSON：只读语法层（`json-syntax`）+ 行号 + 错误行 `json-error-line`（JSON.parse 无 position 时高亮最后一行）；textarea 仍是唯一输入源，校验/执行按钮逻辑未改（新增测试确认 `json_parse`/`tool-parse-ok` 行为）。
- 效果窗：全息渐变+扫描纹，`delta` 每行左色条+方向箭头+数值，`HOLO` 头部。

---

## 3. Part B：首次启动第一人称开场

### 3.1 分镜时间轴（非 reduced，总 8.6s，落在 8–12s）

| 时间 | 画面 | 实现 |
|---|---|---|
| 0.0–1.0s | 黑屏自检：`AGENT INTERNALS 2.0 // BOOT`、`USER LINK: SEARCHING…`、右下 SKIP | `.intro__boot` + flicker |
| 1.0–1.5s | 切第一人称：显示器内部看向桌前，昏暗房间、屏幕光、用户剪影/上半身、桌沿键盘、双手 | `UserScene`（纯 SVG，无外部素材） |
| 1.5–4.5s | 用户打字：手指/键盘机械动画、逐字 `帮我看看这份发布说明，今晚要上线`、HUD `USER LINK / INBOUND / 信号条 / NOISE` | CSS typewriter（steps 18）+ `UserScene--typing` |
| 4.5–5.5s | 用户停手看向屏幕；`AGENT CORE BOOT` 64% 进度条；镜头拉远感 | `.intro__core` + 场景过渡 |
| 5.5–7.5s | 整个第一人称画面缩小平移，收进左上角 USER CAM；标题/主界面从暗场显现 | `.intro__scene` transform 900ms + `.intro--collapse` 背景透明 |
| 7.5–8.6s | 收拢保持、主界面可交互、结束写标记 | `.intro--hold` → `onFinish` |
| 8.6s | Intro 卸载，USER CAM 常驻左上角 | App `finishIntro` |

- 跳过：`SKIP`、`Esc`、点击开场任意处；均只结算一次并写标记。
- 重看：标题页 `重看开场`（`data-testid="replay-intro"`），不重新写/清标记。
- 标记键：**`llm-agent-sim/intro-seen`**（`src/storage/intro.ts`），独立于 `llm-agent-sim/save`；存档 schema 未动。
- USER CAM：固定左上 150×112（≤1100px 126×94），`pointer-events:none`，内部无 button/a/input/textarea/select/[tabindex]；游戏布局/标题布局预留 116–126px 顶部安全带，静止状态不遮挡标题/操作，不阻断 Tab/键盘。
- 首次启动时即使玩家用脚本/键盘绕过遮罩进入关卡，Esc 也会同时关闭 MISSION BRIEF 与开场（见 `visual.escapeDuringIntroClosesBrief`）；开场状态更新延后到当前事件之后，避免对话框监听器被卸载。

### 3.2 reduced-motion

- 双层判定：存档偏好 `prefs.reduceMotion` **或** OS `matchMedia('(prefers-reduced-motion: reduce)')`。
- 静态构图（无推拉/打字/缩放），700ms 后直接进主界面；`data-phase="static"`、`data-reduced="true"`、底部 `REDUCED MOTION // STATIC LINK`。
- 全局 CSS `@media (prefers-reduced-motion: reduce)` 关掉扫描/闪烁/收拢/打字/数字滚动/面板进入等非必要动画；`base.css` 全局兜底把动画/过渡压到 0.01ms。
- 真实 Edge 证据：`Emulation.setEmulatedMedia` 设 reduce → `matches=true, phase=static, reduced=true`，900ms 内结束并写标记；截图 `visual/intro-reduced-1280.png`；单测 `OS 级 prefers-reduced-motion 也走静态短开场`。

---

## 4. 动效清单与可访问性

| 动效 | 时长 | 备注 |
|---|---|---|
| 面板进入 `hud-panel-in` | 160–280ms | 缩放 4px + clip 展开，无果冻 |
| 按钮 hover/active | 120–140ms | 1px 下压/边框发光 |
| 槽弹出/淘汰残影 | 180–240ms | `slot-ghost` |
| 状态灯/当前管线 | 1.6–2.6s steps | 机械阶跃，非呼吸漂浮 |
| 盖章 `hud-stamp-in` | 240ms | 旋转 -6°→-3° |
| 数字滚动 | 300ms | 装饰层，静态总分仍可读 |
| 开场收拢 | 900ms | 仅首次开场；reduced 关闭 |

- `:focus-visible`：2px 琥珀 + 3px offset + 4px 光晕；所有可交互元素保留原生焦点；`ConceptCard`/`ResultOverlay` 焦点陷阱未改。
- 颜色不单独承载：状态灯带 `aria-label`，信任/锁定/徽章/Delta 均有文本（可信/待核实/不可信、锁、已获得/已失去、↑↓→+数值）。
- reduced-motion 下：扫描线/闪烁/选光束/收拢/打字/滚动全部关闭或静态。
- 1280/1024 无横向滚动（实测 `scrollWidth ≤ clientWidth`：1280→1265/1265，1024→1024/1024 或 1009/1009）。

---

## 5. 测试与证据

### 5.1 门禁（真实输出，日志 `.superpowers/sdd/agent-internals-v2/visual/`）

```text
$ npm run test:client
Test Files  57 passed (57)
     Tests  356 passed (356)        # 基线 337 + 19（intro 8、hud 11、effect holo 1；含 1 条既有文件补断言）
exit 0                                # visual/client-tests.log

$ npm run typecheck:client
> tsc -p tsconfig.json --noEmit      （无输出）exit 0   # visual/typecheck.log

$ npm run build:client
✓ 115 modules transformed
dist/index.html                   0.59 kB
dist/assets/index-D-mb2JwN.css   63.21 kB │ gzip: 12.35 kB
dist/assets/index-DpkjO76p.js    358.45 kB │ gzip: 118.59 kB
✓ built in 684ms                     exit 0            # visual/build.log
```

### 5.2 回归探针

- t12 原有 `verify/ui.mjs preview`：**84/84 通过**（标题 4 入口、v1 迁移、坏档、MISSION BRIEF Esc、工具锁定/schema 错误、曲线球、详细模式、习惯同局/下局、结算、验尸、徽章、无外部请求、无控制台异常）。日志 `visual/t12-ui-preview.log`。
- `verify/engine.ts`：**244/244**（纯视觉改动未触引擎；日志 `visual/engine.log`）。
- 新增 `verify/visual.mjs`：**22/22**，含：
  - `visual.noOverflow.1280-levels/1280-game`（1265/1265）、`1024-title`（1024/1024）、`1024-levels`、`1024-game`（1009/1009）；
  - `visual.hudStatus / slotBay / actionKeys / effectHolo / debriefRating / debriefStamp / debriefWall / userCamPresent / titleStatus / opsNodes`；
  - `visual.noExceptions=[]`、`visual.noConsoleErrors=[]`；资源错误仅 `favicon.ico` 与无 key 的 `/api/health`（预期回退，非 JS 错误）；
  - `visual.escapeDuringIntroClosesBrief/Intro`、`visual.reducedMotionStaticIntro/FinishesFast`。
  - 输出 `visual/visual-report.json`、完整日志 `visual/visual-run.log`。
- 既有 `tests/ui/*` 全部保持：焦点、键盘 1–5/Alt+1/2/Alt+D/u/s/?、数据 testid、aria 标签。

### 5.3 截图（`.superpowers/sdd/agent-internals-v2/visual/`）

| 文件 | 内容 |
|---|---|
| `intro-boot-1280.png` | 0.0s 黑屏自检 |
| `intro-typing-1280.png` | 第一人称 + 剪影/键盘 + 打字/信号 HUD |
| `intro-collapse-1280.png` | 收拢瞬间（画面缩向左上，标题显现） |
| `intro-reduced-1280.png` | OS reduced-motion 静态构图 |
| `title-1280.png` / `title-1024.png` | 标题 HUD + 重看入口 |
| `user-cam-1280.png` / `user-cam-1024.png` | USER CAM 元素级截图 |
| `levels-1280.png` / `levels-1024.png` | 作战地图/锁定节点/沙盒 |
| `mission-brief-1280.png` | MISSION BRIEF 全貌 |
| `game-1280.png` / `game-1024.png` | AGENT OS 条/弹仓/动作键/简报 |
| `effect-1280.png` | 全息效果窗 Delta |
| `result-1280.png` / `debrief-1280.png` | MISSION DEBRIEF 评级/盖章/指标/验尸/徽章 |

---

## 6. 验收映射（按合同 9 条顺序）

| # | 验收 | 状态 | 证据 |
|---|---|---|---|
| 1 | 全局 HUD：AGENT OS 状态条、切角面板、角标/状态灯、网格/扫描线/暗角；1280/1024 无横向滚动，信息层级/对比度可读 | ✅ | `src/styles/*`；`GameScreen` 状态条；`visual.hudStatus/slotBay/actionKeys`；`visual.noOverflow.*` 实测 1265/1265、1024/1024、1009/1009；截图 title/levels/game |
| 2 | 游戏化节点：MISSION BRIEF、作战地图、实体动作键、数据弹仓、ANOMALY、REWIND、MISSION DEBRIEF（评级/星级/盖章/数字滚动/徽章墙/验尸档案）使用真实 view 数据 | ✅ | `ConceptCard`/`LevelSelectScreen`/`ActionDeck`/`SlotCard`/`ResultOverlay`/`DebriefPanel`；`tests/ui/hud.test.tsx` 11 条；`visual.mission-brief/result/debrief` 截图 |
| 3 | 聊天/输入/JSON/效果窗有终端或全息质感；建议与错误行高亮不改变校验、采纳、回退逻辑 | ✅ | `ChatPanel`/`Composer`/`SuggestionBar`/`ToolJsonEditor`/`EffectWindow`；JSON 测试断言错误行高亮 + 原 `tool-error`/`tool-parse-ok`；356 测试 + t12 84 项覆盖建议采纳/编辑/忽略/回退 |
| 4 | 开场：黑屏自检 → 第一人称剪影/双手打字 → 拉远 → 缩到左上角 USER CAM → 主界面展开，8–12s；SVG/CSS 无外部素材 | ✅ | `IntroSequence`/`UserScene` 时间轴 8.6s；`tests/ui/intro.test.tsx` 时间轴测试；截图 intro-*；无外部 URL/字体/图片 |
| 5 | 开场行为：首次播放并写独立标记；二次不播；标题可重看；SKIP/Esc/点击可跳过；reduced 无推拉/打字/缩放；USER CAM 不遮挡操作/不阻断 Tab | ✅ | 标记键 `llm-agent-sim/intro-seen`；intro 测试 8 条；`UserCam` 无 focusable + pointer-events:none + 布局安全带；`visual.escapeDuringIntro*`、`reducedMotion*` |
| 6 | 动效 120–300ms 机械感，无漂浮/果冻/大位移；reduced 关闭非必要动画；focus-visible 清晰；颜色不单独承载 | ✅ | §4 清单；`base.css` reduced 全局兜底 + 组件 media query；`:focus-visible` 2px+offset；状态/信任/Delta 均带文本 |
| 7 | 未改变玩法/状态/存档 schema/计分/关卡/LLM 调用；未改 server/shared/scripts/package/vite/tsconfig/docs/README/.gitignore；未新增依赖；data-testid/aria/键盘路径保留 | ✅ | 仅 `src/`（含 styles、ui、storage/intro）、`tests/`、`.superpowers/`；`git status` 中 server/shared/index.html/package 等 mtime 均早于本任务；无新依赖；t12 UI 84/84 + 356 测试证明行为路径保留；engine 244/244 |
| 8 | 现有 325 客户端测试全绿（仅允许呈现相关断言）；新增测试覆盖首次/跳过/标记/重看/reduced/USER CAM 与视觉关键节点；三闸真实通过 | ✅ | 实际基线 337 → 356；新增 19 条（intro 8、hud 11、effect 1）；356/356、typecheck 0、build 0；无行为断言放宽 |
| 9 | headless Edge 1280/1024 截取标题/关卡选择/游戏/效果窗/结算/开场/收拢/USER CAM，无控制台错误；截图存 visual/；报告含改造清单/分镜/标记键/证据/未覆盖 | ✅ | `verify/visual.mjs` 22/22；15+1 张截图；`noExceptions/noConsoleErrors` 空；本报告 §1/§3/§5/§7 |

---

## 7. 未覆盖 / 已知边界

1. 视觉截图以 **第 1 关** 为主线（game/effect/debrief）；L2–L5 与沙盒复用同一组件，未逐关截图。MISSION BRIEF 只截了 L1。
2. 重新开场只在 1280 下截了 boot/typing/collapse/reduced；1024 未单独重放开场（1024 截了标题/关卡/游戏/USER CAM）。
3. 人工审美/视觉语义抽查、0.5 秒可读性盲测、动效晕眩评估未做（t4 §13 延续项）；自动探针只验证可见节点、无横向滚动、无异常与控制台错误。
4. 游戏屏在 1280×900 下内容密（约 1550px 高）会纵向滚动；只保证无横向滚动。USER CAM 固定左上且 `pointer-events:none`，静止画面不压住标题/操作；页面纵向滚动时内容会从其下方经过（视觉叠层不可避免），但不拦截点击/Tab。
5. reduced-motion 由 CDP `Emulation.setEmulatedMedia` + 单测覆盖；未在真实 OS 辅助功能设置下人工体验。
6. 开场无音效（`prefs.sound` 未接开场），无字幕/语音；未做 1024 以下移动端（保持原 `viewport-warning`）。
7. 真实 key 的 LLM 路径、L2–L5 全鼠标流程、沙盒 seed 穷举不在本任务范围（未改这些代码）。
8. `visual.mjs` 的 `/api/health` 404 与 favicon 缺失是无服务端 preview 的预期资源错误，已单独记录；JS 异常/其他 console error 为 0。
