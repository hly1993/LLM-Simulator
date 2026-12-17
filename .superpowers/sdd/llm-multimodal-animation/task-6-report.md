# Task 6 报告：QA 复验 —— t4 修复、reduced 显式 opt-in 与最终回归

- 角色：qa-verifier（独立复验，不修改 standalone/、README、spec/plan、task-3 原报告与旧 QA 原件）
- 任务：t6 `[qa-reverify]`（attempt `ac663b94-9f90-4fd2-a328-1cdb90dbf25e`）
- 复验时间：2026-12-16（Asia/Shanghai）
- 被验对象：`standalone/llm-process-animation.html`（185,214 bytes，t4 版）、`standalone/README.md`（60,219 bytes，t4 版）、`.superpowers/sdd/llm-multimodal-animation/task-4-report.md`、`polish/`（t4 证据，仅作参考）
- 验收口径：t6 任务书 + Captain 对 t3 QA 的处置决议（F-01 必修、F-02 文档、F-03 提示、F-04 方案 A、F-05 必修可读性、reduced 显式 opt-in 范围变更）；详见 `.agent-teams/.../team.json` 中 t4 acceptance criteria。
- 环境：Windows；Microsoft Edge 159.0.4402.55（headless + CDP）；Node.js v26.13.1；`file://` 直接加载；无 Playwright/Puppeteer
- 复验方法：**独立重写/更新 QA 断言**（不沿用 t4 自测脚本）——`qa-tools/final/` 下静态（15 项）、CDP 主套件（54 项）、视口/字幕/真实点击补充（extra）、默认打开 108 s 全流程时间加速（playback）、复制路径探针、synthetic-click 探针、67 张新截图 + 15 张局部放大逐张 `read_image` 目检
- 证据目录：`.superpowers/sdd/llm-multimodal-animation/qa-final/`（截图、zoom、6 份 JSON）、`qa-tools/final/`（脚本）
- 说明：原 `qa/`、`qa-tools/*.mjs`、`task-3-report.md` 保留作历史，未被修改（见 §7 核对）。

---

## 0. 结论

**结论：PASS WITH MINOR。**

- **实现层全部通过**：F-01、F-03、F-04、F-05 与 reduced 显式 opt-in 全部独立复验通过；F-02 文档条件式改写通过；回归（数据、视觉文案、无障碍/ARIA/live region、键盘、URL、句柄、确定性、零外链、file://、console/网络、范围）全部通过。
- **44 条 AC：44/44 满足当前契约**（其中 AC-A11Y-03 的“reduced 下播放按钮禁用”按 Captain 决议由“播放动效 opt-in”取代；AC-INT-01、AC-DEL-04 在 t3 因 F-01 失败，本次转 Pass；AC-API-02 的验证盲区（`?reduced=0` 覆盖系统 reduce）本次已补测通过）。
- **新增 1 条 minor（F-06，纯文档）**：README 第 271 行（`?reduced=1&scene=decode&t=21.6` 的 opt-in 示例）写“22.5s 处跨入 07 output 继续播放”与事实不符——decode 场景时长 24.0 s，22.5–24.0 是 decode 的终态保持段，24.0 才进入 output（实现正确；task-4 报告第 71 行有同样表述）。不影响运行时行为，列为 minor。
- **无 blocker、无 major、无回归**；另记录 3 条非缺陷观察（O-1…O-3，见 §3.2）。

| 项目 | 结果 | 摘要 |
|---|---|---|
| F-01 初始自动播放 | **Pass** | no-preference 模拟下无参数/`?reduced=0`/`paused=0` 均真实推进；首次点击/首次 Space 即暂停；decode 23.8 自动跨入 output；`play()` 不产生双循环、可补启；暂停/结束 rAF 残留 0；默认打开 108 s 自动走完停在 output t=14/“重播” |
| F-02 文档环境说明 | **Pass（附 F-06）** | README 改为条件式 + 历史观测；无“本机默认 reduce=true”绝对句；无未决标记；发现 1 处 opt-in 示例的跨幕时刻写错（F-06） |
| F-03 暂停起点提示 | **Pass** | 正常模式暂停 t=0（URL/切幕/方向键/上一幕下一幕/goTo(0)）显示提示并绘于画布，`#app[data-pause-hint]` 同步；播放后、暂停 t>0、reduced 均不显示 |
| F-04 视口自适应整壳 | **Pass** | 1600×1000 与 1024×768：scrollH==innerH、无横向溢出、完整壳与 12 按钮全部在首屏、真实鼠标点击 scrollY=0 有效；1600×1320 保持 1552×873；39 条字幕恒 74/70 px、0 裁切；更矮视口优雅退化如文档 |
| F-05 输出 ID O·01–O·12 | **Pass** | fillText 审计：06 输出槽/焦点列表/箱 A/B、07 句下 ID + 问答卡全部为 O·01–O·12，全场景无裸 O01–O12 绘制；数据仍 O01–O12，摘要/字幕/句柄未引入 O·；JSON 深比较 true；1600/1024 不溢出 |
| reduced 显式 opt-in | **Pass** | 初始仍静帧/无 rAF/手动分幕终态；按钮可用“播放动效”/aria 正确/提示可见；真实点击、聚焦后 Space、聚焦后 Enter 各只触发 1 次并 opt-in；decode 末段→output、output 末态→input 重播、t=5 续播、t=21.6 续播并跨入 output；opt-in 后 reduced=false/提示隐藏；`play()`/body Space no-op；`?reduced=0` 覆盖模拟 reduce；刷新不持久化、不写 URL；媒体查询切换暂停与再次 opt-in 正常；`?reduced=1` 只决定初始 |
| 回归 | **Pass** | 静态 15/15；主套件 54/54；console 0 / 异常 0 / 远程请求 0；file:// 与带空格复制路径可用；范围与旧 QA 原件完整性通过 |

---

## 1. 逐项对照（验收口径 1–7）

### 1.1 F-01 自动播放与时钟（验收口径 1）— **Pass**

| 检查 | 结果 | 证据 |
|---|---|---|
| 模拟 `no-preference`、无参数：真实自动播放推进 | Pass | `F01-01`：`matchMedia(reduce)=false`；初始 `input/playing=true/按钮 暂停`；1.25 s 后 `t≈1.45`（t0=0.20 因加载即开始推进）；`data-*` 同步 |
| 首次真实点击即暂停（无需二次点击） | Pass | `F01-01`：`realClick(#btn-play)` 后 `playing=false/按钮 播放`，0.35 s 内 t 冻结；截图 `f01-first-click-paused-1600x1000.png` |
| 首次 body Space 即暂停，再按恢复 | Pass | `F01-02`：t=0.53 暂停，冻结；再 Space 恢复（以状态/时间为证据，无需截图） |
| `?reduced=0` 自动播放 | Pass | `F01-03`：t 0.17→1.43；截图 `f01-reduced0-autoplay-1600x1000.png` |
| `?reduced=0&scene=prefill&paused=0` 推进 | Pass | `F01-04`：prefill t=1.13；截图 `f01-prefill-paused0-1600x1000.png` |
| 无 reduced 的 `?scene=prefill&paused=0`（no-preference）推进 | Pass | `F01-04`：reduced=false，t=0.98 |
| decode 末段 `t=23.8&paused=0` 自动跨入 output、不跳幕 | Pass | `F01-05`：1 s 后 `output t=0.97 playing=true`；截图 `f01-decode-to-output-1600x1000.png` |
| `__LLM_ANIM__.play()` 不对已播放状态产生双循环 | Pass | `F01-06`：对已播状态再调 `play()`，1 s rAF=61（单循环约 60）；t 正常推进 |
| 暂停后 rAF 残留 0；`play()` 可补启单循环 | Pass | `F01-06`：暂停后 500 ms rAF=0；`play()` 后 500 ms rAF=33，t 继续推进 |
| 结束态：output 13.6→14 停止、按钮“重播”、rAF 残留 0 | Pass | `F01-07`：t=14/playing=false/`重播`/aria 正确；结束 550 ms 内 rAF=0 |
| 暂停在 decode 幕末 + 播放 → 进入 output t=0 播放 | Pass | `F01-08`：output t=0.17 playing |
| 暂停/恢复按钮回归 | Pass | `F01-09`：7.35→7.85 后冻结 |
| **默认打开 108 s 全流程**（无参数 + 模拟 no-preference + 时间加速 6×） | Pass | `fullplay-results.json`：无任何交互自动播放；timeline `input@445 → tokenize@1954 → vision@4239 → fuse@6875 → prefill@8956 → decode@12187 → output@16157 → end@19241 ms`；`reachedEndNoInteraction=true`；终态 `output t=14, playing=false, 按钮 重播`；结束 650 ms rAF=0；console/异常/远程请求均 0 |

### 1.2 reduced 显式 opt-in（验收口径 2）— **Pass**（旧 RED-01 断言已按 Captain 决议更新，不作为缺陷）

| 检查 | 结果 | 证据 |
|---|---|---|
| `?reduced=1` 初始：不自动播放、无 rAF、t=10 静帧、`data-reduced=true`、提示可见、CSS 过渡 0s | Pass | `OPT-01`：`reduced=true/playing=false/t=10`；`#btn-play` **disabled=false**、文案 `播放动效`、aria `播放动效（覆盖减弱动态偏好）`、`data-mode=reduced`；hint 文案 `减弱动态：手动分幕 · 可点播放动效`；700 ms 内 rAF=0；transition 0s |
| 模拟系统 reduce、无参数：同样进入 reduced 初始 | Pass | `OPT-02`：`matchMedia(reduce)=true` → input t=10 静帧、按钮 播放动效、rAF=0 |
| 手动分幕/prev/next/replay 仍显示终态静帧且不 opt-in | Pass | `OPT-03`：7 幕分幕 t=10/14/16/12/18/24/14，reduced 保持、按钮仍 播放动效；prev/next/replay 终态 |
| 显式 t=5 / t=21.6 静态帧；`play()` 与 body Space 仍 no-op；R/→ 不退出 reduced | Pass | `OPT-04`、`OPT-12`：play()/Space 后 t=5 不变、reduced 保持；goTo 静态；`?reduced=1&scene=decode&t=0` 无 pause-hint、无提示文本 |
| **真实鼠标点击**「播放动效」：decode 幕末 t=24 → output t=0 播放 | Pass | `OPT-05`：`realClick('#btn-play')` 后 0.4 s `output t=0.47 playing/按钮 暂停/reduced=false/html=false/hint 隐藏`；`location.search` 不变；截图 `optin-before/after-decode-1600x1000.png` |
| 默认 input 幕末 t=10 → tokenize t=0 播放 | Pass | `OPT-06`：tokenize t=0.52；截图 `optin-default-before/after-1024x768.png` |
| 末幕 output t=14 → 回 input t=0 播放（重播规则） | Pass | `OPT-07`：input t=0.52；截图 `optin-output-replay-after-1600x1000.png` |
| 显式 t=5 从当前 t 继续 | Pass | `OPT-08`：decode t=5.58；截图 `optin-t5-after-1600x1000.png` |
| 显式 t=21.6 续播；22.5–24.0 终态保持仍在 decode，24.0 进入 output | Pass | `OPT-09`：opt-in 后 0.25 s t∈[21.6,22.4)；1.3 s 时仍 decode t≈22.6–23.3（playing）；再 1.6 s 后 `output t=0.57 playing`（跨幕时刻 = decode t 24.0） |
| 聚焦按钮后 **Space** / **Enter** 原生激活各只触发 1 次 click 并 opt-in | Pass | `OPT-10`：`window.__c=1`；reduced=false/playing=true/从 t=5 续播；截图 `optin-focus-before/after-space-1600x1000.png`（焦点环 + opt-in 后） |
| opt-in 后恢复正常暂停/播放与 body Space；reduced 保持 false | Pass | `OPT-11`：点击暂停 → 按钮 播放/paused/reduced=false；body Space 恢复播放；截图 `optin-paused-after-1600x1000.png` |
| **刷新不持久化、不写 URL** | Pass | `OPT-11`：`location.search` 仍为 `?reduced=1&scene=decode&t=5`；`Page.reload` 后回到 `reduced=true, decode, t=5, playing=false, 按钮 播放动效` |
| `?reduced=0` 覆盖模拟系统 reduce（自动播放 + paused 静态两种） | Pass | `OPT-13`：`?reduced=0` → reduced=false 自动推进；`?reduced=0&scene=decode&t=7.35&paused=1` → 正常模式 7.35 暂停、按钮 播放、hint 隐藏 |
| 媒体查询播放中切 reduce：暂停 + opt-in UI；点击可再次 opt-in；再次 reduce 再次暂停；回 no-preference 不自动播放 | Pass | `OPT-14`：`?paused=0`（无 reduced）播放中切 reduce → playing=false/播放动效/hint 可见/transition 0s；点击 opt-in 续播；再切 reduce → 暂停；再 opt-in 成功；切回 no-preference 后保持暂停；截图 `media-reduce-while-playing-1600x1000.png` |
| `?reduced=1` 只决定初始：opt-in 后媒体查询切 reduce 不重新进入 reduced | Pass | `OPT-15`：explicit URL 不挂媒体监听；opt-in 后切 reduce 仍 playing/reduced=false |
| reduced UI 文案/aria 一致；reduced 下画布不绘制暂停提示 | Pass | `OPT-16`：hint/按钮/aria 逐字匹配 README；fillText 日志无“已暂停在起点”；正常模式 hint 隐藏、按钮 播放 |
| 初始 reduced 下 rAF 调度 0 | Pass | `OPT-01/02`：700/600 ms 内 rAF=0 |

> 旧 t3 `RED-01` 曾断言“reduced 下按钮禁用、文案 播放、aria 减弱动态模式下仅手动分幕”——已被 Captain t4 范围变更取代；本次按新行为重写为 `OPT-01`（通过）。旧 `RED-06` 的 play()/body Space no-op 与显式 t 静态帧仍成立（`OPT-04/12`）。

### 1.3 F-03 暂停起点提示（验收口径 3）— **Pass**

| 检查 | 结果 | 证据 |
|---|---|---|
| 正常模式暂停 t=0（`?paused=1`）有提示，`#app[data-pause-hint=true]` | Pass | `F03-01`：`?reduced=0&scene=input&paused=1` → flag=true；fillText 日志含 `已暂停在起点 · 按空格或点击「播放」开始`；截图 `paused-start-input-1600x1000.png`、`paused-start-prefill-1600x1000.png`、`paused-start-prefill/decode-1024x768.png` |
| 提示位置不遮挡（逻辑 (800,556) 胶囊，t=0 空场中央；1024 下不碰步读数/等待箱） | Pass | 逐张目检：1600×1000 中央偏下；1024×768 位于步读数右侧、等待箱上方空白，不与任何元素重叠；`zoom-pause-hint-1600x1000.png`、`zoom-pause-hint-1024x768.png`（文案清晰） |
| 播放后 / 暂停在 t>0 消失 | Pass | `F03-02`：播放后 flag=false、fillText 无提示；暂停在 t=0.63 时仍 flag=false、无提示；截图 `paused-at-t7.35-no-hint-1600x1000.png`（与 t>0 静帧一致，无提示） |
| 暂停中点击分幕/方向键/下一幕 → t=0 有提示；flag 同步 | Pass | `F03-03`：tab→prefill t=0 flag=true 且画布绘制；ArrowRight/ArrowLeft、next 按钮 → t=0 flag=true；截图 `paused-hint-via-tab-switch-1024x768.png` |
| goTo(scene,0) 有提示；goTo(scene,t>0) 无；playing URL 无；**reduced 下即使 t=0 也不显示** | Pass | `F03-04`：goTo(vision,0) true；goTo(vision,3) false；`?reduced=1&scene=decode&t=0` flag=false 且无提示文本；`?reduced=0&scene=prefill&paused=0` 无提示；截图 `reduced-t0-no-pause-hint-1600x1000.png` |
| 结束态/幕末暂停无提示；状态流转 flag 一致 | Pass | `F03-05`：output t=14、decode t=24 均 false；input t=0 true → 播放 false → 暂停 t>0 false → replay 播放 false |
| 全 39 条字幕 goTo 巡检时 hint flag 与状态同源 | Pass | `REG-03`：t=0 时 true、t>0 与 duration 时 false |

### 1.4 F-04 视口自适应整壳（验收口径 4）— **Pass**

**1600×1000 / 1024×768（`F04-01/02`、`qa-extra-results.json`、截图）**

| 指标 | 1600×1000 | 1024×768 | 判定 |
|---|---|---|---|
| innerW×innerH | 1600×1000 | 1024×768 | — |
| scrollW×scrollH | 1600×1000 | 1024×768 | **scrollH==innerH、无横向溢出** |
| scrollY | 0 | 0 | 无滚动 |
| stage（frame） | 1328×747 @ (136,73) | 987×555 @ (19,45) | 16:9（比值误差 <0.02） |
| 字幕条 | 828–902（74 px） | 606–676（70 px） | 完整可见、不裁切 |
| 分幕 / 控件 | 910–942 / 950–984 | 682–714 / 720–754 | 均在首屏内 |
| 12 个按钮越出视口数 | 0 | 0 | 全部首屏可点 |
| 真实鼠标点击（`Input.dispatchMouseEvent`，`scrollY=0`） | `#btn-next`→output；prefill Tab→prefill；`elementFromPoint` 命中自身 | 同左 | **无需滚动即可点击** |
| 舞台/字幕/分幕/控件对齐 | 左 136 / 右 1464（同宽） | 左 19 / 右 1006（同宽） | 同宽居中 |

- **1600×1320**：stage `1552×873 @ (24,85)`，页面高 1320（满宽舞台保持；`F04-03`、`shell-normal-1600x1320.png` 与 t2/t3 同哈希 `62da02e5…`）。
- **其他视口实测**（`qa-extra-results.json` `viewportMatrix`，`--hide-scrollbars`）：1920×1080（1470×827，fit）、1366×768（916×515，fit）、1440×900 / 1600×900（1150×647，fit）、1024×700（900×506，scrollH=717，仅 17 px 纵向滚动，无横向溢出）、1280×720（900×506，scrollH=757，37 px 滚动）——与 README §3/§10 表一致，属“优雅退化”。
- **真实鼠标点击其他视口**（`realClicksOtherViewports`）：1920×1080、1366×768、1600×1320 均 `scrollY=0` 命中自身并切到 output。
- **39 条字幕稳定**（`captionStability`，goTo 每个字幕中点逐条测量）：1600×1000 全部 74.0 px（min=max=74，7 幕一致）、1024×768 全部 70.0 px；最多 2 行；`capBottom ≤ barBottom`、`scrollHeight ≤ clientHeight` 裁切计数 0；全程页面无溢出（scrollW≤innerW、scrollH≤innerH）；无高度抖动。
- **reduced 壳适配**（`reducedFit`）：1024×768 / 1600×1000 / 1600×1320 均整壳一屏、无越界按钮、hint 在视口内（1024 下 hint 位于 767–1005×723–751）。
- **缩放往返**（`REG-12`）：1600×1000→1024×768→1600×1000 暂停态 decode 7.35：状态/幕/时间保持；舞台 1328→987→1328；无溢出。
- **DPR=2**（`REG-11`）：canvas 2656×1494 = frame 1328×747 ×2；scrollH=1000；16:9。
- **非隐藏滚动条浏览器探针**（`realScrollbars`，不带 `--hide-scrollbars` 启动）：1600×1000、1024×768、1600×1320、1366×768 均 fits、真实点击 scrollY=0 生效；但 headless 的 `vScrollbar` 读数恒为 0（浏览器仍以 overlay 方式处理），**经典 Windows 滚动条占位宽度未被真实复现**（观察 O-2，风险低，因为目标视口下无滚动）。
- **逐张目检**：1600×1000 21 张场景帧 + 1024×768 9 张场景帧 + 各视口壳截图，新布局下无重叠/裁切/文字不可读；`O·` 显示见 F-05。

### 1.5 F-05 输出 ID `O·01`–`O·12`（验收口径 5）— **Pass**

- **画布 fillText 审计**（`Page.addScriptToEvaluateOnNewDocument` 记录全部 `fillText` 文本；`F05-02/03/04/05`）：
  - 06 终态（t=23.0）：输出行 12 个 `O·01`…`O·12` 全部绘制；箱 A 字符串 `O·11「夜海」`、箱 B `O·12「。」`；无任何裸 `O01`…`O12`；无 `^O\d{2}` 字符串。
  - 06 步 12 b（t=21.60）：输出槽已生成的 `O·01`…`O·11`；焦点列表输出目标 `O·01/O·04/O·07/O·09/O·10/O·11`；箱 A `O·11「夜海」`；箱 B `打分中…`；无裸 ID。
  - 07 终态（t=13.5）：句下 12 个 `O·01`…`O·12`；问答卡整行 `O·01 灯塔 · O·02 立 · O·03 在 · O·04 礁石 · O·05 上` 与 `O·07 塔顶 · O·08 的 · O·09 光 · O·10 扫过 · O·11 夜海`；无裸 ID。
  - 01–05 幕：无任何裸 `O01`–`O12` 绘制。
- **数据/ARIA 未变**（`F05-01`、`S01`）：`#llm-anim-data` `outputTokens` 仍 `O01`–`O12`，与 spec §7.7 `deepStrictEqual=true`；`#scene-summary`/`#caption-text` 不含 `O·`；`#scene-summary` 与 spec 摘要逐字一致；句柄不暴露画布文案（快照字段未变）。
- **布局不溢出**：measureText 审计 `O·01` 18px 宽 39.6 px ≤ 06 槽宽 84 px；07 单字 token 中心距 58 px > ID 宽 39.6 px（间隙 18.4 px）；焦点列表短名区 72 px（`fittedSize` 下限 18），4 字短名仍完整；`zoom-oid-decode-output/focus/box/output-sentence/output-card`（1600 与 1024 共 8 张放大）逐张目检：`O·01` 清晰可辨、无溢出、不压权重条/槽位。
- 截图：`s06-step6/step12/end`、`s07-end`（1600/1024）、`zoom-oid-*`。

### 1.6 F-02 README 一致性（验收口径 6）— **Pass（发现 1 处 minor：F-06）**

- `S08`：README 12 章齐全（`## 9. 实现结构（单文件分层）` 等 t4 标题已更新）；22 组 t4 关键字符串全部存在（播放动效、aria、hint、data-pause-hint、暂停起点文案、O·01/O·12、视口数字 1328×747/987×555/1600×1320、LlmProcessAnimation/postMessage/optIn、示意声明、108/174/246/17 等）。
- `S09`：无“本机默认 reduce=true”类绝对句；第 2 节标题为“初始模式由 `prefers-reduced-motion` 决定（以运行时 `data-reduced` 为准）”，含“历史观测参考”（t2 曾 true / t3 no-preference / t4 no-preference）与“请一律以页面运行时 data-reduced / matchMedia 结果为准”；自动化提示改为条件式。
- `S10`：spec/plan/README/task-1..4 共 7 份文档 0 个未决标记。
- `S15`：README 与代码中的 5 组行为字符串逐字一致。
- 实测与 README 数字对照：1600×1000（#app≈1376、舞台 1328×747、字幕 74、页高 1000）、1024×768（#app≈1019、舞台 987×555、字幕 70、页高 768）、1600×1320（1552×873）、1920×1080（1470×827）、1366×768（916×515）、1024×700（900×506、页高 717）、1280×720（900×506、页高 757）——**全部吻合**。
- **F-06（minor）**：README 第 271 行 `?reduced=1&scene=decode&t=21.6` 行写“从 t=21.6 播放，22.5s 处跨入 07 output 继续播放”——实际 22.5 s 是 decode 终态保持起点（`getDecodeFrame` `terminalFrom=22.5`），decode 场景时长为 24.0 s，跨入 output 发生在 decode t=24.0（`OPT-09` 实测 + spec §7.6 场景时长 + `fullplay` 时间线）。`task-4-report.md` 第 71 行有类似表述（“22.5s 后跨入 output”）。修正要求见 §3.1。
- 说明：`task-2-report.md` 第 4 节的历史环境结论未改（t4 报告 §4 已说明以 README/本报告为准）；不构成 t6 的文档一致性失败项，但建议在最终清理时附一句修订指引（可选）。

### 1.7 回归（验收口径 7）— **Pass**

| 回归域 | 结果 | 证据 |
|---|---|---|
| 数据自洽/规范 JSON | Pass | `S01/S02`：深比较 true；14→3→11、16/16、29、174、246、12/17、12 行注意力 1.00 + 因果、7 幕 39 字幕；`F05-01` 页面侧一致 |
| 视觉文案/示意声明 | Pass | `S05` 10 条固定文案逐字存在；截图可见顶栏/底栏/01 角标/03 注脚/05 注记/07 收束字幕 |
| 无障碍/ARIA/live region | Pass | `REG-07`：lang/h1/canvas role+describedby/summary sr-only/caption live/12 原生按钮/aria-current；`REG-09`：播放跨字幕节拍 `#caption-text` 仅 1 次 mutation（节拍内 0、title/summary 0 次未重写、data-t 每帧 15→63 次）；`REG-03` 39 条字幕 + 7 幕摘要/title/counter/canvas aria 全量逐字核对 |
| 键盘 | Pass | `REG-05`：body Space、聚焦按钮 Space 单次 click、←/→、R、修饰键不拦截、repeat 忽略、输入框忽略、首末边界；`REG-06`：12 焦点顺序 + focus-visible `solid 2px rgb(245,164,60) / 2px`；`OPT-10`：reduced 聚焦 Space/Enter opt-in |
| URL | Pass | `REG-01/02`：精确落点、title/counter/caption、非法 scene/负 t 回退、t=999→24、scene=7、大小写不敏感、非法 t→0、仅 t=5、scene 无 t 暂停（带 pause-hint）；`REG-03` goTo 全字幕 |
| 句柄 | Pass | `REG-04`：冻结、键 `getState,goTo,pause,play,setSpeed,version`、无 `optIn`/内部名泄漏、12 组非法入参 `RangeError` 且状态不变、快照 11 字段冻结/深拷贝；redacted 下 play() 空操作（`OPT-12`）、goTo 静态不退出 reduced；`version=1.0.0` 不变 |
| 确定性 | Pass | `REG-10`：暂停帧 dataURL 三次（含切幕再回）完全一致，长度 644,310；`REG-11` DPR2 canvas=frame×2；`REG-12` 缩放往返保持状态 |
| 零外链 / file:// / console / 网络 | Pass | `S04` 26 组正则 0 命中；`REG-15`：主套件 consoleErrors=0、exceptions=0、远程请求 0、83 个请求协议仅 file:；`copy-probe.json`：复制到带空格路径 `%TEMP%\llm anim QA final copy\copy of final anim.html` 以 `?reduced=0&scene=prefill&t=5.5&paused=1` 加载成功（prefill t=5.5、protocol file:、无错误） |
| 范围/完整性 | Pass | `S12`：git status 仅 3 项 `??`（design spec/plan、standalone/）；受保护路径 diff 空、无 staged；`S13`：task-3 报告、qa/ 50 张、qa-tools 顶层 mtime 均早于 task-4 报告（未被 t4 改动）；`S14`：HTML 185,214、README 60,219、polish 66 PNG + interactive-evidence.json 与 t4 报告一致；`S03`：standalone 仅 2 文件、≤300 KB |
| 44 条 AC（修订后） | 44/44 Pass | 分组：DEL 6/6（DEL-04 转 Pass）、SCI 10/10、VIS 7/7（VIS-05 因 O· 改善更稳）、INT 6/6（INT-01 转 Pass、INT-06 整壳一屏）、A11Y 5/5（A11Y-03 按 Captain opt-in 修订）、API 6/6（API-02 盲区已补测）、ROB 3/3、EMB 1/1 |

---

## 2. 执行过的检查与结果（计数 + 关键日志）

### 2.1 自动化脚本与结果

| 脚本（`qa-tools/final/`） | 结果 | 说明 |
|---|---|---|
| `static-qa-final.mjs` | **15/15 Pass** | S01 深比较 true；S02 全部数据不变式；S03 文件/大小；S04 零外链/随机 API 0 命中；S05 10 条示意文案；S06 骨架；S07 t4 14 个特性标记；S08 README 12 章+27 关键词；S09 无过期绝对句；S10 7 文档 0 未决；S11 plan/44 AC；S12 git 范围；S13 QA 原件未动；S14 体积一致；S15 5 组文档/代码字符串一致 |
| `qa-suite-final.mjs` | **54/54 Pass，0 Fail** | F01 9 项 + OPT 16 项 + F03 5 项 + F05 6 项 + F04 3 项 + REG 15 项；全程 consoleErrors=0、exceptions=0、remoteRequests=0、83 请求协议仅 file: |
| `qa-extra-final.mjs` | 全部符合预期 | 9 视口矩阵（7 fit + 2 优雅退化）；39 字幕在 1600×1000/1024×768 恒定 74/70 px、0 裁切、最多 2 行；3 个额外视口真实点击；reduced 3 视口整壳 fit；stage/caption/tabs/controls 左右对齐；非隐藏滚动条探针 4 视口 fit + 点击（vScrollbar 读数 0，见 O-2） |
| `qa-playback-final.mjs` | **Pass** | 默认打开（无参数、模拟 no-preference、rAF 累积偏移 +100 ms/帧≈6×）无交互走完 108 s：7 幕顺序/时长比例正确；终态 `output t=14, playing=false, 重播`；结束 650 ms rAF=0；`reachedEndNoInteraction=true`；console/异常/远程 0 |
| `copy-probe.mjs` | Pass | 带空格目录 + file:// 加载：prefill t=5.5、`reduced=false`、无错误 |
| `optin-synthetic-click-probe.mjs` | 观察（非缺陷） | 见 O-1 |
| `qa-shots-final.mjs` | **67 张截图** | 全部由 Edge 159 headless + CDP 生成；`shots-manifest.json` 记录 URL/视口/媒体模拟/状态 |
| 放大裁剪（PowerShell System.Drawing，仅工具步骤） | 15 张 | 存 `qa-final/zoom/` |

### 2.2 关键通过日志（摘录）

- `PASS F01-01 ... t0=0.20 t+1.25s=1.45 firstClickPaused=true frozenAt=1.48`
- `PASS F01-05 decode tail 23.8 with paused=0 auto-crosses into output without skipping :: decode 23.8 -> output t=0.97 playing`
- `PASS F01-06 ... rAF 1s=61; paused=0; play 500ms=33`
- `PASS F01-07 End state ... t=14, playing=false, 重播, rAF=0`
- `PASS OPT-01 ... t=10.00, btn=播放动效 enabled, aria ok, hint ok, rAF=0, transitions=0s`
- `PASS OPT-05 ... decode t=24 -> output t=0.47 playing; reduced=false; hint hidden; URL unchanged`
- `PASS OPT-09 ... decode 21.6 -> terminal hold inside decode -> output t=0.57 playing (crossing at decode t=24.0)`
- `PASS OPT-10 ... focused Space & Enter each opt-in with 1 click`
- `PASS OPT-11 ... post-opt-in normal controls; refresh -> reduced static (t=5, URL explicit), URL unchanged`
- `PASS OPT-14 ... playing->reduce pause at t=0.68->optIn->reduce pause->optIn; back no-preference no autoplay`
- `PASS F05-02 ... row 12 ids present; boxA=["O·11「夜海」"] boxB=["O·12「。」"]; bare ids=0`
- `PASS F05-04 ... sentence 12 ids + both card lines in O· form; bare ids=0`
- `PASS F05-06 ... 18px O·01=39.6px, O·11=39.6px; slot=84; 07 single-token pitch=58.0px > id width (gap 18.4px)`
- `PASS F04-01 ... stage 1328x747 @136,73; caption 828-902; tabs 910-942; controls 950-984; scrollH=1000; real clicks at scrollY=0 ok`
- `PASS F04-02 ... stage 987x555 @19,45; caption 606-676; tabs 682-714; controls 720-754; scrollH=768; real clicks scrollY=0 ok`
- `PASS REG-09 ... caption within-beat=0 cross-beat=1; title/summary=0; data-t 15->63`
- `PASS REG-12 ... frame 1328 -> 987 -> 1328; state t=7.35 preserved`
- `PASS REG-15 ... consoleErrors=0 exceptions=0 requests=83 protocols=file:`
- `fullplay: start input t=0.8 playing=true; timeline input@445 tokenize@1954 vision@4239 fuse@6875 prefill@8956 decode@12187 output@16157; end output t=14 playing=false btn=重播; rafAfterEnd650ms=0; wallMs=19241`
- `extra: captionStability 1600x1000:74-74 clipped=0 lines=2 equal=true | 1024x768:70-70 clipped=0 lines=2 equal=true`

### 2.3 本轮失败/异常日志

- **无测试失败**（最终运行 static 15/15、suite 54/54、fullplay/extra/copy 全部符合预期）。
- 调试过程中出现并已排除的**测试脚本自身**问题（非实现缺陷，记录备查）：
  1. `F01-05`/`OPT-09`/`OPT-11` 首轮失败源于复验脚本的旧假设：自动播放修复后 t 在读取前已推进（不再等于 23.8）；21.6 opt-in 后跨入 output 的时刻是 decode t=24.0（22.5 只是 decode 终态保持起点，非跨幕点）；`?reduced=1&scene=decode&t=5` 刷新后按 URL 回到 t=5 而非 24。已按实际规格修正断言后 54/54。
  2. `static-qa-final` S08 首轮因正则里 `**` 未转义报 `Nothing to repeat`，改为普通字符串匹配后通过。
- 另发现文档事实错误 1 条（F-06），见 §3.1。

---

## 3. 新发现问题与观察

### 3.1 F-06 · minor（文档事实错误，不影响实现）· README opt-in 示例把“跨入 output”时刻写成 22.5 s

- **位置**：`standalone/README.md` 第 271 行：`| ?reduced=1&scene=decode&t=21.6 | 第 6 幕，t=21.60 静态帧（第 12 步 b），减弱动态 | 从 t=21.6 播放，22.5s 处跨入 07 output 继续播放 |`；`task-4-report.md` 第 71 行“从 21.6 继续播放，22.5s 后跨入 output”有同样表述。
- **事实**：decode 场景时长 24.0 s（spec §7.6 与数据 `scenes[5].duration=24`）；`getDecodeFrame` 的 `terminalFrom=22.5` 只表示 22.5–24.0 渲染 decode 终态帧（“步 12/12、KV 246、无弧线”），**场景不会在 22.5 结束**；控制器在 t 达到 24.0 后才进入 07 output。
- **证据**：
  - `OPT-09`：`?reduced=1&scene=decode&t=21.6` 真实点击 opt-in 后 0.25 s `decode t∈[21.6,22.4)`；约 1.3 s 时仍 `decode t≈22.6–23.3, playing=true`（此时已是 decode 终态画面但仍在 decode）；约 2.4 s 后 `output t≈0.3, playing=true`（`decode 21.6 -> output t=0.57`，跨幕点 decode t=24.0）。
  - `fullplay-results.json`：decode→output 转场与 24 s 场景时长一致（10/14/16/12/18/24/14 比例）。
  - 代码：`getDecodeFrame` terminalFrom=22.5、`scenes[5].duration=24`、`advance()` 以 `scene.duration` 为跨幕阈值。
- **修复要求**：将 README 第 271 行改为类似“从 `t=21.6` 继续播放；`22.5–24.0` 为 decode 终态保持段，`24.0` 处进入 07 output 继续播放（`O·/t` 见 `qa-final/qa-suite-results.json` OPT-09）”；同步 task-4 报告第 71 行（或在 task-6/最终说明中注明以 README 为准）。仅改文案，不改实现、不改数据。
- **影响**：仅文档/演示预期；不影响 opt-in 与自动播放行为。列 minor，不改变 PASS WITH MINOR 结论。

### 3.2 观察（非缺陷，无需修复；供 Captain/设计终验参考）

- **O-1（synthetic click）**：`document.getElementById('btn-play').click()`（非用户手势的脚本 click）在 reduced 下也会走同一 click 处理器触发 opt-in（`optin-synthetic-click-probe.mjs`：reduced true/t=5 → reduced=false/playing=true/t≈5.42）。按 Captain 决议的明确契约，要求保持 no-op 的是程序化 `window.__LLM_ANIM__.play()` 与 body 全局 Space（二者均已验证 no-op）；按钮 click 是其 opt-in 入口。若希望更严格区分“真实用户激活”，可在按钮 click 处理器加 `event.isTrusted` 判断（会同时阻止脚本 `.click()`，但 CDP 真实鼠标/原生键盘激活仍为 trusted）；当前不属验收失败项。
- **O-2（经典滚动条）**：本机 Edge headless 即使不传 `--hide-scrollbars`，`window.innerWidth-innerWidth`/`clientWidth` 仍为 0（滚动条覆盖式/隐藏），无法复现经典 Windows 占位滚动条。目标视口 1600×1000、1024×768、1600×1320、1366×768 下页面本身不需要纵向滚动（scrollH==innerH），故触发滚动条占位的风险低；如后续出现“刚好差几像素”的环境，可考虑 fit 时预留 ~16 px 安全余量（建议，非必须）。
- **O-3（信息性）**：`?reduced=1&scene=decode&t=0` 初始画布在 t=0 依赖入场动画而几乎空白，只有 chrome + 播放动效 + hint（不显示暂停起点提示，符合“reduced 不显示”要求）；`media-reduce-while-playing` 切到 reduce 停在中途帧（t≈0.88 时卡片淡入中）显示 播放动效——两者都是“保持当前 t 的静态帧”的预期行为，用户可 opt-in 继续或手动分幕看终态；若设计终验希望更友好，可考虑在 reduced 中途停帧时显示“已暂停 · 可点播放动效”之类提示（可选，非本轮要求）。

---

## 4. 截图清单与逐张目检（67 张 + 15 张放大）

全部由 Edge 159 headless + CDP 生成于 `qa-final/`；已逐张 `read_image` 目检（67 张全看 + 15 张放大全看）。`shots-manifest.json` 记录 URL/视口/媒体模拟/动作/最终状态。

### 4.1 1600×1000 场景关键帧（22 张）+ 完整壳（1 张）——目检全部通过

| 文件 | 状态 | 目检要点 |
|---|---|---|
| `s01-mid-t5.3-1600x1000.png` | input t=5.3 暂停 | 提示词完整；插画 reveal 0.575（夜空/满月/海面/礁石，无灯塔/光束，符合节拍）；无重叠 |
| `s01-lighthouse-t6.5-1600x1000.png` | input t=6.5 | 灯塔塔身/灯室/塔顶显现；角标淡入；无光束（未到 0.94）；正常 |
| `s01-end-t9.6-1600x1000.png` | input t=9.6 | 完整插画+光束+海面光斑；两条连线汇入亮起胶囊；说明文字垫底完整；全壳可见 |
| `s02-merge1-t2.9-1600x1000.png` | tokenize 合并 #1 | 字符 1–2 高亮/降透明+紫括线；T01 落槽；右上 `BPE 合并 #1/3：「这」+「张」→「这张」`；干净 |
| `s02-mid-t6.0-1600x1000.png` | tokenize 合并 #2 后 | T01/T05 就位；两对括线；`#2/3 完成`；布局稳 |
| `s02-end-t12.5-1600x1000.png` | tokenize 终态 | 11 token、14 字符、`14 → 3 → 11`、示意注脚；无溢出 |
| `s03-mid-t4.6-1600x1000.png` | vision 编号中 | 4×4 网格 P01–P16；P09 琥珀高亮；动态标签；两管线箱+空槽；注脚 |
| `s03-encode-t11.5-1600x1000.png` | vision 编码中 | 切片分离；P09 薄荷绿脉冲；光点入 ViT；`编码中：P09 → I09`；I01–I08 缩略图 |
| `s03-end-t14.5-1600x1000.png` | vision 终态 | 16 个带缩略图 I01–I16；`16 patch → 16 图像 token`；16:9 网格与缩略图语义一致 |
| `s04-mid-t5.2-1600x1000.png` | fuse 落槽中 | S01/T01–T11/I01–I03 就位；I04 尾迹飞行；来源 chip 降透明；位置号/括线 |
| `s04-end-t11.5-1600x1000.png` | fuse 终态 | 29 槽全满；位置 1–29；四段括线；29 嵌入条；等式 `2 模板 + 11 文本 + 16 图像 = 29 tokens` + 下划线 |
| `s05-mid-t5.5-1600x1000.png` | prefill 层扫描中 | L3 激活；KV `73 / 174`（L1/L2 满+L3 15 格）；29 通道；并行徽标 |
| `s05-end-t17.0-1600x1000.png` | prefill 终态 | KV `174 / 174` 薄荷绿；6 行全满；位置 29 高亮+预测提示；对比 chip（29 圆点 / 12 段） |
| `s06-intro-t0.8-1600x1000.png` | decode 准备态 | 输出行 12 空槽、回答空、`步 00 / 12`、`STEP 00/12`、箱 A `输入：S02 <|assistant|>`、箱 B `等待第 1 步`、KV 174；无 pause hint（t>0） |
| `s06-step1-t2.10-1600x1000.png` | decode 步 1 b | 5 弧/权重 `.08/.26/.12/.36/.18`（间隙已加宽，放大核对无重叠）；焦点 5 行；小地图 P06/P09/P10/P14；KV 174 |
| `s06-step4-t7.35-1600x1000.png` | decode 步 4 b | O01–O03 已生成（`O·01`..）；查询 O03 环；I13/I14/I09/O03/O01；KV 192；小地图 P09/P13/P14 |
| `s06-step6-t11.25-1600x1000.png` | decode 步 6 c | `O·01`–`O·05` 输出槽；6 目标；箱 A `O·05「上」`、箱 B `预测：O·06「，」`；焦点 6 行；KV 204 |
| `s06-step9-t16.20-1600x1000.png` | decode 步 9 b | `O·` 槽；查询 O08 环；I06/I07/I11/T07/O07；焦点 5 行；KV 222 |
| `s06-step12-t21.60-1600x1000.png` | decode 步 12 b | 7 目标（含 O·11 自环）；焦点 7 行 `O·01/O·04/O·07/O·09/O·10/O·11/T10`；KV 240；`zoom-oid-decode-focus` 清晰无重叠 |
| `s06-end-t23.0-1600x1000.png` | decode 终态 | 12 槽全满 `O·01`–`O·12`；完整回答句；步 12/12；箱 A `O·11「夜海」`/箱 B `O·12「。」`；进度全青；KV 246；`解码完成 · 12 步串行`；无弧线 |
| `s07-mid-t6.6-1600x1000.png` | output 中段 | 句/ID/括线/转换标签完整；左卡完整、右卡淡入中；下划线 O01–O05/O07–O11；无重叠 |
| `s07-end-t13.5-1600x1000.png` | output 终态 | 句下 `O·01`–`O·12`；两卡（ID 行带 `O·`）；4 统计块；流程链；收束字幕；整壳可见 |
| `shell-normal-1600x1000.png` | input 9.6 暂停 | 完整壳：顶栏+舞台+字幕+7 分幕+5 控件+时间读数；全部首屏；无横向溢出 |

### 4.2 1024×768 关键帧（9 张）+ 完整壳（1 张）——目检全部通过

`s01-end`、`s02-end`、`s03-end`、`s04-end`、`s05-end`、`s06-step6`、`s06-step12`、`s06-end`、`s07-end`（均 `-1024x768`）与 `shell-normal-1024x768.png`：整壳一屏、无横向滚动；16:9 舞台；分幕/控件/时间读数完整；caption 最多 2 行且 70 px 稳定；`O·01`–`O·12` 在 1024 可辨；`s06-step12` 焦点 7 行不压小地图标签；`s07-end` 四统计块/流程链可读；无重叠/裁切/文字溢出。

### 4.3 其他视口（7 张）——通过

| 文件 | 目检结论 |
|---|---|
| `shell-normal-1600x1320.png` | 1552×873 满宽舞台保持（与 t2/t3 同哈希）；整壳可见；无回归 |
| `shell-1920x1080.png` | 1470×827 舞台，整壳一屏，居中 |
| `shell-1366x768.png` | 916×515 舞台，整壳一屏，caption 2 行 |
| `shell-1024x700-graceful.png` / `-fullpage.png` | 视口 700 时底部控件被折线截约 17 px，整页 717 px 可滚动看全（fullpage 显示 7 分幕+控件完整）；无横向溢出；与 README 一致 |
| `shell-1280x720-graceful.png` / `-fullpage.png` | 视口 720 时需滚约 37 px；整页 757 px，内容完整；无横向溢出 |

### 4.4 暂停起点提示（6 张）——通过

- `paused-start-input-1600x1000.png`、`paused-start-prefill-1600x1000.png`、`paused-start-prefill-1024x768.png`、`paused-start-decode-1024x768.png`：正常模式暂停 t=0，舞台中央/中下显示「已暂停在起点 · 按空格或点击「播放」开始」胶囊（播放图标+琥珀描边+光晕），不遮挡；`zoom-pause-hint-1600x1000.png`、`zoom-pause-hint-1024x768.png` 文案清晰。
- `paused-at-t7.35-no-hint-1600x1000.png`：暂停在 t=7.35 无提示（与常规步 4 帧一致）。
- `paused-hint-via-tab-switch-1024x768.png`：暂停中真实点击“05 预填充”→ t=0 并出现提示（文件名已由 `paused-no-hint-via-tab-switch…` 更正，避免歧义）。

### 4.5 reduced 初始（6 张）——通过

- `reduced-initial-default-1600x1000.png`：模拟系统 reduce、无参数 → input t=10 终态静帧；按钮 `▶ 播放动效`（琥珀边）、hint `减弱动态：手动分幕 · 可点播放动效`、进度线满格青；无 pause hint。
- `reduced-initial-decode-1600x1000.png` / `reduced-initial-decode-1024x768.png`：decode t=24 静帧；`O·` 完整；整壳一屏。
- `reduced-decode-t575-1600x1000.png`：显式 t=5.75 静态帧（步 3 b、4 弧/环、KV 186、`O·01/O·02`、进度 2 青+1 琥珀、hint/播放动效）。
- `reduced-output-end-1024x768.png`：07 终态静帧；hint 可见；整壳一屏。
- `reduced-t0-no-pause-hint-1600x1000.png`：reduced t=0 不显示暂停起点提示（符合要求）。

### 4.6 reduced opt-in 与媒体查询交互（10 张）——通过

| 文件 | 动作/状态 | 目检结论 |
|---|---|---|
| `optin-before-decode-1600x1000.png` | reduced decode t=24 | 按钮 播放动效 可用、hint 可见、`zoom-reduced-controls`（按钮+焦点/琥珀边）与 `zoom-reduced-hint` 文案清晰 |
| `optin-after-decode-1600x1000.png` | 真实鼠标点击后 ~0.5 s | 进入 output 播放（t≈0.97，句首正在成形）；按钮 暂停；hint 隐藏；Tab 07 当前；无 pause hint |
| `optin-t5-after-1600x1000.png` | `?reduced=1&scene=decode&t=5` 点击后 | decode t≈6.0 播放（步 3 b/后续）；按钮 暂停；reduced=false |
| `optin-output-replay-after-1600x1000.png` | `?reduced=1&scene=output` 点击后 | 回 input t≈0.8 播放；按钮 暂停；Tab 01 当前 |
| `optin-paused-after-1600x1000.png` | opt-in 后再点击暂停 | decode t≈5.45 暂停；按钮 播放；hint 保持隐藏；焦点环在按钮 |
| `optin-default-before-1024x768.png` | 模拟系统 reduce 无参数 1024 | input t=10 静帧；播放动效+hint；整壳一屏 |
| `optin-default-after-1024x768.png` | 真实点击后 | 02 tokenize t≈0.9 播放；按钮 暂停；hint 隐藏；整壳一屏 |
| `optin-focus-before-1600x1000.png` | Tab×8 聚焦 播放动效 | 按钮琥珀 focus-visible 2px 环清晰；选中可点 |
| `optin-focus-after-space-1600x1000.png` | 聚焦后 Space | opt-in 成功；output 播放 t≈0.8；按钮 暂停（带焦点环）；hint 隐藏 |
| `media-reduce-while-playing-1600x1000.png` | 播放中（t≈0.9）切模拟 reduce | 立即暂停；按钮 播放动效；hint 可见；进度线部分为琥珀；caption 正常；无 pause hint |

### 4.7 F-01 自动播放证据（5 张）——通过

- `f01-default-autoplay-1600x1000.png`：模拟 no-preference 无参数加载 1.3 s 后 → input t≈1.8、提示词逐字打到“有什”、按钮 暂停（自动播放中）。
- `f01-first-click-paused-1600x1000.png`：首次真实点击后 → t≈1.5 暂停、按钮 播放、无 pause hint（t>0）。
- `f01-prefill-paused0-1600x1000.png`：`?reduced=0&scene=prefill&paused=0` ~1 s → t≈1.65 播放（L1 尚未填充，KV 0/174 属波前前段）、按钮 暂停。
- `f01-decode-to-output-1600x1000.png`：`?reduced=0&scene=decode&t=23.8&paused=0` ~1 s → output t≈1.43 播放、句首成形、按钮 暂停。
- `f01-reduced0-autoplay-1600x1000.png`：`?reduced=0` ~1.3 s → input t≈1.88 播放、按钮 暂停。

### 4.8 O· 放大（15 张，`qa-final/zoom/`）——全部通过

- `zoom-oid-decode-output-1600x1000.png`（`O·01`–`O·12` 与文本）、`zoom-oid-decode-focus-1600x1000.png`（焦点 `O·01/O·04/O·07/O·09/O·10/O·11/T10` 与权重）、`zoom-oid-decode-box-1600x1000.png`（`输入：O·11「夜海」`/`输出：O·12「。」`）、`zoom-oid-output-sentence-1600x1000.png`（句下 `O·01`–`O·12`）、`zoom-oid-output-card-1600x1000.png`（两卡 ID 行）——`O·` 清晰可辨、与数字 0 不再混淆、无溢出/重叠。
- 1024 对应 4 张（decode output/focus、output sentence/card）：同样清晰可辨。
- `zoom-pause-hint-1600x1000.png`、`zoom-pause-hint-1024x768.png`：提示文案完整清晰。
- `zoom-corridor-step1-1600x1000.png`、`zoom-weight-gap-step4-1600x1000.png`：权重标签 `.12/.36`、`.32/.30` 间隙加宽后清晰分开（约 6 逻辑像素），无重叠。
- `zoom-reduced-controls-1600x1000.png`、`zoom-reduced-hint-1600x1000.png`：播放动效按钮与提示文案清晰。

---

## 5. 44 条 AC 对照（按 Captain 修订后的当前契约）

| 组 | 结果 | 说明 |
|---|---|---|
| AC-DEL-01…06（6） | **6/6 Pass** | 01 单文件/仅 2 文件/185,214 B；02 零外链；03 范围（git 仅 3 项）；04 file:// 直接加载可完整播放（**t3 Fail → 现 Pass**：无参数自动播放 + 全流程 108 s + console 0/异常 0）；05 README 12 章；06 文档无未决（F-06 为事实错误非未决标记） |
| AC-SCI-01…10（10） | **10/10 Pass** | 数据深比较 true + 全量不变式；画面/代码/数据三处一致（05 KV、06 时间函数、03 缩略图、04 序列）；示意声明 10 条；并行/串行对比 |
| AC-VIS-01…07（7） | **7/7 Pass** | 色板/对比度、深空气质、16:9/DPR2、插画与 patch、无重叠/裁切（新布局逐张目检）、节拍/终态、关键动作冲击力 |
| AC-INT-01…06（6） | **6/6 Pass** | INT-01 **t3 Fail → 现 Pass**（自动播放 + 终态 重播）；INT-02/03/04 交互/键盘/切幕规则；INT-05 焦点可见；INT-06 1024 无横向溢出/字幕 84→70 px 稳定/真实点击（纵向滚动已由 F-04 解决） |
| AC-A11Y-01…05（5） | **5/5 Pass（A11Y-03 按 Captain 修订）** | 画布 ARIA/摘要/字幕节拍更新/原生按钮/对比度/非颜色冗余；A11Y-03 的“reduced 不自动播放、无 rAF、手动终态、CSS 关闭、显式 t 静帧”全部保持，新增“播放动效 opt-in”替代“按钮禁用”，并按新契约验证 |
| AC-API-01…06（6） | **6/6 Pass** | URL 精确/回退/clamp；reduced=1/0/缺省（**API-02 盲区已补测**：模拟系统 reduce 下 `?reduced=0` 自动播放与静态均覆盖）；句柄冻结/方法/异常/快照；data-* 同步；确定性；无 console error/残留 rAF |
| AC-ROB-01…03（3） | **3/3 Pass** | rAF 节奏（1 s 61 次）、缩放往返保持状态并重算舞台、DPR2、≤300 KB、带空格路径可运行、连按/长按/跨幕/大 dt（动态流畅度为 rAF 计数 + 时间加速全流程旁证，未实机 108 s 逐帧观看；与 t3 同口径） |
| AC-EMB-01（1） | **1/1 Pass** | README 本轮不接游戏 + iframe/组件两路线 + optIn 草案 + 分层/句柄一致；单文件六分区未变 |
| **合计** | **44/44** | 无未关闭的 blocker/major；仅 F-06 minor 文档项 |

---

## 6. 优点（t4 修复与打磨确认）

1. **F-01 修复准确且防御充分**：`init()` 启动唯一 rAF；`play()` 在 `playing && rafId===null` 时补启；实测单循环（61 rAF/s）、首次点击/空格立即暂停、默认打开无交互 108 s 全流程正常。t3 的 blocker 已彻底关闭。
2. **reduced opt-in 设计克制**：保留初始静帧/无 rAF/手动分幕；仅按钮真实激活（点击、聚焦 Space/Enter）进入；`play()` 与 body Space 保持 no-op；URL 不写、刷新不持久化；媒体查询切 reduce 可再次 opt-in；`?reduced=1` 仅初始态。UI 文案/aria/提示完整且 README 逐节同步。
3. **F-04 视口方案效果显著**：1600×1000 与 1024×768 整壳一屏（舞台 1328×747 / 987×555），字幕 74/70 px 恒定不跳，12 按钮全部首屏且真实点击无需滚动；1600×1320 保持满宽；更矮视口按 900 最小外壳宽优雅退化（17/37 px 滚动）且文档数字与实测吻合。舞台、字幕、分幕、控件同宽对齐，观感完整。
4. **F-05 解决到位**：`O·01`–`O·12` 在 06/07 所有输出 ID 位置统一显示，fillText 审计证明无遗漏、无裸 ID；数据/摘要/句柄未受影响；1600/1024 均不溢出；`zoom-oid-*` 放大清晰。
5. **F-03 提示不破坏状态机**：仅在正常模式暂停 t=0 叠加绘制胶囊提示，不动切幕落 t=0 的规则；`data-pause-hint` 便于机检；位置在 1600/1024 都不遮挡；reduced 不出现。
6. **文档质量整体高**：README 条件式环境说明 + 历史观测 + 运行时 `data-reduced` 为准；行为/视口/ID/嵌入与实现一致；无未决标记；任务报告与证据齐全。

---

## 7. 范围与完整性核对

- `git status --short`：仅 `?? docs/superpowers/plans/2026-12-16-llm-multimodal-animation.md`、`?? docs/superpowers/specs/2026-12-16-llm-multimodal-animation-design.md`、`?? standalone/`；受保护路径 `git diff --stat` 为空、无 staged（`S12`）。
- 被验文件大小：`standalone/llm-process-animation.html` 185,214 B、`standalone/README.md` 60,219 B（与 t4 报告一致，QA 未改）；`standalone/` 仅 2 文件（`S03/S14`）。
- 旧 QA 原件未被修改：`task-3-report.md`、`qa/`（50 PNG）、`qa-tools/` 顶层脚本 mtime 均早于 `task-4-report.md`（`S13`）。
- 本轮新增仅：`.superpowers/sdd/llm-multimodal-animation/qa-tools/final/`（7 个脚本：`static-qa-final.mjs`、`qa-suite-final.mjs`、`qa-extra-final.mjs`、`qa-playback-final.mjs`、`qa-shots-final.mjs`、`copy-probe.mjs`、`optin-synthetic-click-probe.mjs`）、`qa-final/`（67 PNG + 15 zoom + 6 JSON）、`task-6-report.md`。未改 `standalone/`、README、spec/plan、task-1~4 报告与 `qa/`。
- 所有图形/文本证据均由本机 Edge headless + CDP 生成，无外网请求、无 console error/异常（主套件与全流程双重确认）。

---

## 8. 结论与建议

- **结论：PASS WITH MINOR**。t4 已关闭 t3 的 blocker（F-01）与全部 minor（F-02…F-05），Captain 的 reduced 显式 opt-in 与全部 t6 验收口径通过；无 blocker、无 major、无回归。
- **建议处理（非阻塞发布）**：
  1. **F-06（minor，文档）**：修正 README 第 271 行与 task-4 报告第 71 行对 `t=21.6` 跨幕时刻的表述（22.5–24.0 为 decode 终态保持，24.0 进入 output）。若由 t5 设计终验回写 spec/README，请顺带修复。
  2. **O-1（可选）**：若希望“仅真实用户激活”也排除脚本对 `#btn-play` 的 `.click()`，可在按钮 click 处理器加入 `event.isTrusted` 检查；当前契约下不要求。
  3. **O-2（可选）**：fitShellToViewport 可预留约 16 px 高度余量以适配经典滚动条环境（当前 headless 无法复现该差异；目标视口本身无滚动，风险低）。
  4. **t5 设计终验**：按 README §9.1/§9.2 与 t4 报告回写 spec（reduced opt-in、F-03 提示、F-04 视口/紧凑样式、F-05 `O·01` 画布显示、t2 的 13 处适配、22.5/24.0 跨幕表述）。
- **发布判断**：实现与文档（除上述 1 处 minor 文案）达到交付标准；F-06 可在最终提交前随手修正，不构成功能/验收阻断。

---

## 9. 证据索引与复现命令

### 9.1 证据文件（`.superpowers/sdd/llm-multimodal-animation/`）

- 本报告：`task-6-report.md`
- 截图：`qa-final/*.png`（67 张）、`qa-final/zoom/*.png`（15 张）、`qa-final/shots-manifest.json`
- 结果数据：
  - `qa-final/static-qa-results.json`（15 项静态/数据/范围/文档）
  - `qa-final/qa-suite-results.json`（54 项：F01/OPT/F03/F05/F04/REG + console/异常/网络计数）
  - `qa-final/qa-extra-results.json`（9 视口矩阵、39 字幕 ×2 视口稳定性、真实点击、reduced 适配、对齐、非隐藏滚动条探针）
  - `qa-final/fullplay-results.json`（默认打开 108 s 自动播放时间线/终态/rAF/错误）
  - `qa-final/copy-probe.json`（带空格路径 file:// 加载）
  - live-region 与媒体查询监听已并入主套件（`REG-09`、`OPT-14/15`），不再单独产出 `live-results.json`；t3 的 `qa/live-results.json` 保留作历史
- 脚本（`qa-tools/final/`，一次性、未污染实现）：`static-qa-final.mjs`、`qa-suite-final.mjs`、`qa-extra-final.mjs`、`qa-playback-final.mjs`、`qa-shots-final.mjs`、`copy-probe.mjs`、`optin-synthetic-click-probe.mjs`

### 9.2 复现命令（PowerShell，仓库根目录）

```powershell
# 1) 静态/数据/README/范围检查（期望 15/15）
node .superpowers\sdd\llm-multimodal-animation\qa-tools\final\static-qa-final.mjs

# 2) 主套件：F-01 / reduced opt-in / F-03 / F-05 / F-04 / 回归（期望 54/54，0 失败）
node .superpowers\sdd\llm-multimodal-animation\qa-tools\final\qa-suite-final.mjs

# 3) 视口矩阵 / 39 字幕稳定性 / 真实点击 / reduced 适配 / 滚动条探针
node .superpowers\sdd\llm-multimodal-animation\qa-tools\final\qa-extra-final.mjs

# 4) 默认打开 108 s 自动播放全流程（时间加速约 19 s，期望 reachedEndNoInteraction=true）
node .superpowers\sdd\llm-multimodal-animation\qa-tools\final\qa-playback-final.mjs

# 5) 67 张截图 + 清单（写入 qa-final/）
node .superpowers\sdd\llm-multimodal-animation\qa-tools\final\qa-shots-final.mjs

# 6) 带空格路径复制加载 / synthetic click 观察
node .superpowers\sdd\llm-multimodal-animation\qa-tools\final\copy-probe.mjs
node .superpowers\sdd\llm-multimodal-animation\qa-tools\final\optin-synthetic-click-probe.mjs
```

> 说明：`qa-shots-final.mjs` 生成的 67 张截图与 15 张放大图（`qa-final/zoom/`）为最终证据；放大图由 PowerShell `System.Drawing` 一次性裁剪生成（无图像库依赖）。`qa-extra-final.mjs` 的 9 视口矩阵基于 `--hide-scrollbars` 的 CDP 仿真；非隐藏滚动条探针为单独客户端（不传该参数），读数见 O-2。

---

**报告结束。**

**一句话结论：PASS WITH MINOR —— F-01…F-05 与 reduced opt-in 全部独立复验通过，44/44 AC 满足当前契约（静态 15/15、CDP 54/54、108 s 全流程通过、console/异常/远程 0）；唯一新增为文档 minor F-06（README t=21.6 示例把跨入 output 的时刻写为 22.5 s，实际 24.0 s），可在最终收口时随手修正，不阻断发布。**
