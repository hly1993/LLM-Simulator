# Task 4 报告：修复 QA 发现并完成视觉与体验打磨（含 reduced 显式 opt-in）

- 任务：t4 `[polish]` 修复 QA 发现并完成视觉与体验打磨
- 执行人：animation-engineer（attempt 1，attempt_id `6f20976f-6b2c-44d9-bb13-b0dfaefe6386`）
- 日期：2026-12-16
- 依据：`task-3-report.md`（F-01…F-05 与可选建议）、Captain 对 t3 QA 的处置决定（F-01 必修、F-02 文档、F-03 提示、F-04 方案 A、F-05 必修可读性、reduced 显式 opt-in 范围变更）
- 结论：**全部 blocker/major/minor 已处理（F-01～F-05 全部修复），Captain 的 reduced 显式 opt-in 已实现并通过自动化与截图验证；无未修的 QA 发现项。** 未修改游戏源码、spec/plan、QA 原报告与脚本、task-1/2 报告。

## 1. 最终改动文件清单

| 文件/目录 | 动作 | 说明 |
|---|---|---|
| `standalone/llm-process-animation.html` | 修改 | 185,214 bytes（原 177,125）；F-01 自动播放修复、reduced opt-in、F-03 暂停起点提示、F-04 视口自适应整壳、F-05 输出 ID `O·01`、06 权重标签间距 3→6px、DPR 监听等；仍单文件零外链、零随机/墙钟 API、`file://` 可运行 |
| `standalone/README.md` | 修改 | 60,219 bytes；F-02 环境说明改为条件式；同步 reduced 显式 opt-in、F-03/F-04/F-05、视口适配表、兼容矩阵、URL/opt-in 示例、已知限制、嵌入说明与验证证据；无未决标记 |
| `.superpowers/sdd/llm-multimodal-animation/task-4-report.md` | 新增 | 本报告 |
| `.superpowers/sdd/llm-multimodal-animation/polish/*.png` + `interactive-evidence.json` | 新增 | 66 张 PNG（44 确定性 URL 截图 + 16 CDP 交互证据截图 + 6 局部放大）+ 交互状态 JSON |

未修改：`src/`、`server/`、`shared/`、`package.json`、`package-lock.json`、`index.html`、`vite.config.ts`、`tests/`、`dist/`、`docs/superpowers/specs|plans/`、`.superpowers/sdd/llm-multimodal-animation/{task-1,task-2,task-3}-report.md`、`qa/`、`qa-tools/`、`shots/`。`git status --short` 仍仅 `?? docs/.../spec`、`?? docs/.../plan`、`?? standalone/`；对受保护路径的 `git diff --stat` 为空。

## 2. Findings 对照表（F-01 → F-05 + Captain opt-in）

| ID | 严重度 | 处置 | 修复内容 | 证据（截图 / 测试） |
|---|---|---|---|---|
| F-01 | blocker | **已修复** | `createController.init()` 在 `state.playing && !state.reduced` 时置 `lastTs=null` 并调用 `schedule()`（`schedule` 自带 `rafId===null` 守卫，只起一个循环）；`play()` 在 `state.playing===true` 但 `rafId===null && !reduced` 时防御性补 `schedule()` 并 `onRender()`；不改变 reduced / 结束态既有语义 | 自动化：t4 套件 F-01 共 17 项全部 PASS（`?reduced=0` 自动推进并在 1.15s 后 t≈1.2、首次点击即暂停、首次空格即暂停、`?reduced=0&scene=prefill&paused=0` 自动推进、decode 23.8→output 自动跨幕不跳幕、`__LLM_ANIM__.play()` 单循环 rAF 计数 15–42/500ms、暂停后 `play()` 单循环、6 个幕边界自动跨幕、结束 t=14 停止/按钮“重播”/rAF 残留 0、默认打开 no-preference 自动播放、默认打开 reduce 保持静帧不调度 rAF）；历史 QA 套件复制运行 URL-03/04/11 均转 Pass；截图 `polish/f01-autoplay-reduced0-1600x1000.png`、`f01-first-click-paused-1600x1000.png`、`f01-prefill-paused0-1600x1000.png`、`f01-decode-to-output-1600x1000.png`、`f01-default-autoplay-1600x1000.png` 与 `polish/interactive-evidence.json` |
| F-02 | minor（文档） | **已修复** | README §2/§7/§8/§10/附录 A 全部改为条件式：初始模式由运行时 `matchMedia`/`data-reduced` 决定；删去“本机自动化环境默认 reduce=true”的绝对句；记录 t2 曾测得 true、t3 QA 测得 false、t4 自测时系统动画设置已为开启（`SPI_GETCLIENTAREAANIMATION=True`、Edge 默认 `no-preference`）；与 reduced opt-in 统一改写；明确自动化正常模式显式 `reduced=0`、减弱动态显式 `reduced=1` | README 全文核查（无绝对句）；`static-qa` 复制运行 ST-13/ST-14 通过（README 12 章节齐全、无未决标记）；t2 报告原文未改，本报告说明其第 4 节环境结论已被修订 |
| F-03 | minor（UX） | **已修复（按 Captain 决议）** | 保持“暂停切幕不自动播放、落 t=0”状态机；在 `render()` 中仅当 `!reduced && !playing && t===0` 时于舞台内 (800,556) 绘制胶囊提示「已暂停在起点 · 按空格或点击「播放」开始」（带播放图标、琥珀描边、光晕；不遮挡任何 t=0 元素）；`#app` 同步机检标记 `data-pause-hint="true"/"false"`；播放开始或暂停在 t>0 不显示；reduced 不显示；README §4.3/§8/§9.1/§10 说明 | 自动化 F-03 共 12 项 PASS（decode t=0 有提示、播放后消失、暂停在 t>0 无提示、暂停中点分幕/方向键/`?paused=1` 落 t=0 有提示、`?reduced=1` 即使 t=0 也无提示、`?paused=0` 自动播放无提示、暂停帧确定性）；截图 `polish/paused-start-{input,vision,fuse,prefill,decode,output}-1600x1000.png`、`paused-start-prefill-1024x768.png`、`paused-start-decode-1024x768.png`（逐张目检，提示位于舞台中央偏下、不遮挡内容） |
| F-04 | minor（首屏） | **已修复（按 Captain 方案 A）** | 新增 `fitShellToViewport()`：按外壳（顶栏/字幕/分幕/控件+内边距）高度计算可容纳完整壳的最大舞台宽（≤1600），令 `#app` 宽 = 舞台宽 + 内边距，舞台/字幕/分幕/控件同宽居中；`@media (max-height:1080px)` 与 `@media (max-width:1100px)` 压缩外壳间距与控件高度（不缩小字号；≤1100 隐藏 brand-kicker；字幕最小高 74/70px、`.scene-tab` 高 32、`.controls button` 高 34）；外壳最小 900 宽，更矮视口优雅退化纵向滚动；窗口 resize 时重算并重绘；逻辑画布仍 1600×900、不改数据/坐标；README §3/§9.1/§10 更新（删除“1600×1000 需滚动/裁切”的旧限制） | 实测（CDP/QA 脚本）：**1600×1000** scrollH=1000、stage 73–820（1328×747）、caption 828–902（74px）、tabs 910–942、controls 950–984、12 个按钮全部在视口内、真实鼠标点击无需滚动；**1024×768** scrollH=768、stage 45–600（987×555）、caption 606–676（70px）、tabs 682–714、controls 720–754、`scrollY=0` 下真实点击“下一幕”与“预填充”Tab 生效；**1600×1320** 仍 1552×873 满宽舞台；**1920×1080**、**1366×768** 一屏；**1024×700** 舞台 900×506、页面高 717（仅 17px 纵向滚动，无横向溢出）；**1280×720** 页面高 757（37px 滚动）；39 条字幕在 1600×1000 恒 74px、在 1024×768 恒 70px，最多 2 行、0 裁切、切幕不抖动；DPR=2 canvas=frame×2；截图 `polish/shell-normal-1600x1000.png`、`shell-normal-1024x768.png`、`shell-normal-1600x1320.png`、`shell-1024x700-graceful.png` 及各幕 1600×1000/1024×768 新布局截图（逐张查看文字可读、无重叠/裁切） |
| F-05 | minor（可读性） | **已修复** | 新增 `outId(k)`/`outDisplay(id)`：画布中全部输出 ID 显示为 `O·01`–`O·12`（数据、ARIA 摘要、调试句柄仍为 `O01`–`O12`）；覆盖 06 输出行 12 槽、焦点列表（短名起始 x 1308→1320、最大宽 88→72，`「灯塔」` 等 4 字仍完整）、箱 A/箱 B（`输入：O·03「在」`、`预测：O·06「，」`、`输出：O·12「。」`）、07 句下 12 个 ID 与问答卡第 3 行；README 第 1/5/9.1/10 节注明；放大核对 1600/1024 不溢出 | 放大截图 `polish/zoom-oid-decode-output-1600x1000.png`、`zoom-oid-decode-focus-1600x1000.png`、`zoom-oid-output-sentence-1600x1000.png`、`zoom-oid-output-card-1600x1000.png`、`zoom-oid-decode-output-1024x768.png`、`zoom-oid-decode-focus-1024x768.png`；全帧 `polish/s06-*.png`、`s07-*.png`、`shell-normal-1024x768.png`（目检 `O·01` 清晰可辨，与 `0` 不再混淆）；`#llm-anim-data` 与 spec §7.7 深比较仍为 `true` |
| Captain 范围变更：reduced 显式 opt-in | 范围变更 | **已完成** | 初始 reduced 仍不自动播放、无 rAF、无环境运动、手动分幕终态、`data-reduced="true"`；`#btn-play` 不再禁用：文案 `播放动效`、`aria-label="播放动效（覆盖减弱动态偏好）"`、`data-mode="reduced"`；提示文案 `减弱动态：手动分幕 · 可点播放动效`；仅按钮真实激活（点击/触屏、聚焦后 Enter/Space 原生激活）调用 `controller.optIn()`：本会话 `reduced=false`、`#app[data-reduced="false"]`、`html[data-reduced="false"]`，从当前幕当前 t 开始播放（t 在幕末：非末幕进入下一幕 t=0 播放；末幕回第 1 幕 t=0 播放）；`window.__LLM_ANIM__.play()` 与 body 全局 Space 在 reduced 下仍为 no-op；媒体查询切 reduce 仍暂停/停止 rAF 并回到可 opt-in 的 reduced 状态；`?reduced=1` 只决定初始状态；不写 URL、不持久化；README §1/2/4/6/7/8/9/10/11/12 同步 | 自动化（t4 套件 25 项 opt-in/媒体查询/reduced 回归全部 PASS，含 AC-API-02 的 `?reduced=0` 覆盖系统 reduce 验证）：`?reduced=1&scene=decode` 初始 t=24 reduced、按钮 播放动效 enabled、手动 Tab 仍终态；真实鼠标点击 → reduced=false、scene output 播放、hint 隐藏、按钮 暂停；点击暂停后按钮恢复 播放；`?reduced=1` 默认 input t=10 点击 → tokenize 播放；`?reduced=1&scene=output` 点击 → input 重播；`?reduced=1&scene=decode&t=5` 点击 → decode 5.xx 续播；聚焦按钮后原生 Space 与 Enter 均 opt-in 并播放；`play()`/body Space 在 reduced 下 no-op；`goTo` 静态帧/分幕/上一幕/下一幕/重播仍为终态；媒体查询 no-preference 自动播放 → reduce 暂停且按钮 opt-in → 点击 opt-in 成功播放 → no-pref/reduce 再次切换重新进入 reduced；`?reduced=0` 覆盖模拟系统 reduce（正常静态与自动播放两种）；截图 `polish/reduced-initial-decode-1600x1000.png`、`reduced-initial-decode-1024x768.png`、`reduced-initial-default-1600x1000.png`、`reduced-optin-before-decode-1600x1000.png`、`reduced-optin-after-decode-1600x1000.png`、`reduced-optin-t5-before/after-1600x1000.png`、`reduced-optin-output-before/replay-1600x1000.png`、`reduced-optin-default-before/after-1024x768.png`、`reduced-default-initial/after-optin-1600x1000.png`、`reduced-decode-t575-1600x1000.png` 与 `interactive-evidence.json` |
| QA 可选：06 权重标签最小间隙 | 可选 | **已做** | `placeLabels()` 对相邻标签（中心距 39px）各向外挪 2px：标签盒间隙由 3px 提到 6px（如步 1 的 I09/I10、步 4 的 I13/I14）；仍保留 gap<40 时的上下错位备用逻辑（输入只向下、输出只向上） | 截图 `polish/shell-normal-1600x1000.png`（步 4 `.32/.30` 间隙清晰）、`s06-step1-1600x1000.png`、放大核对 |
| QA 可选：reduced 下速度按钮 | 可选 | **保留可用并说明** | 速度按钮在 reduced 下可点击，用于 opt-in 后的播放速度；不改变静帧；README §4.1/§6.2/§10 说明 | README；不影响 statictest |
| QA 可选：暂停在 d 子拍的 KV 中间读数 | 可选 | **文档说明** | README §5.3/§10 注明 `204 → 209 格` 为 d 子拍递增中间值，恢复播放继续到完成值 210/终态 246 | README |
| QA 可选：设计回写 spec | 后续 | 不属 t4 范围 | 本报告 §2/§8 与 README §9.1 已列出全部坐标/行为适配，供 t5 设计终验回写 spec | 本报告、README §9.1 |

**未修项：无**（QA 的 5 条 finding 与 Captain 决议全部落地；仅“设计回写 spec / QA 脚本断言更新”属于 t5/QA 职责，已在下方注明）。

## 3. F-01 根因与回归结果

- 根因与 QA 报告一致：`init()` 只赋值 `state.playing = cfg.playing` 未启动 rAF；`play()` 在 `state.playing === true` 时早退，于是“已标记播放但无循环”的状态没有任何恢复入口。手动点击两次后才真正播放。
- 修复（`[E] CONTROLLER`）：
  1. `init()` 末尾：`if (state.playing && !state.reduced) { lastTs = null; schedule(); }`；
  2. `play()` 开头：`if (state.playing) { if (rafId === null) { lastTs = null; schedule(); onRender(); } return getState(); }`；
  3. `schedule()` 的 `rafId === null` 守卫保证只有一个循环；`optIn()` 复用同一时钟与 `stopClock()`；未改 `frame()` 的 `dt` 上限、跨幕循环、末幕停止逻辑。
- 回归结果（真实时间 + CDP 模拟媒体查询，全部 PASS）：
  - 模拟系统 `no-preference`、无参数打开：1.2s 后 `input t≈1.25 playing=true`、按钮 `暂停`；**首次** body Space → 暂停，再次 Space → 播放；**首次**点击 `#btn-play` → 暂停（不再需要第二次点击）。
  - 模拟系统 `reduce`、无参数打开：`input t=10` 静帧、`playing=false`、`reduced=true`、按钮 `播放动效` 可用、提示可见、500ms 内 rAF 0 次；`play()` 与 body Space no-op；点击「播放动效」→ `tokenize t≈0.4` 播放、`data-reduced=false`、提示隐藏、按钮 `暂停`。
  - `?reduced=0`：1.15s 后 `input t≈1.2 playing=true`；`?reduced=0&scene=prefill&paused=0`：0.85s 后 `t≈0.8`；`?reduced=0&scene=decode&t=23.8&paused=0`：0.65s 后跨入 `output t≈0.4 playing=true`（不跳幕）。
  - `__LLM_ANIM__.play()` 对初始化即播放状态调用不会产生第二循环（500ms rAF 计数 15–42）；暂停后再 `play()` 只启动一个循环。
  - 6 个幕边界逐一从 `duration−0.06s` 播放，均在 230ms 后进入下一幕播放（无跳幕）；末幕从 13.8s 播放到 `output t=14` 自动停止、按钮 `重播`、随后 420ms rAF 计数 0；`play()` 回第 1 幕播放。
  - 历史 QA 套件复制运行（只读原 QA 文件，输出写临时目录）：URL-03/04/11 三项由 Fail 转 Pass；全套 59/60，唯一失败为 RED-01（旧断言要求 reduced 下禁用按钮/文案“播放”，已被 Captain t4 范围变更取代，见 §5）。

## 4. F-02 文档修订与环境事实

- 事实经过：t2 自测期间系统 `SPI_GETCLIENTAREAANIMATION=False`、Edge 默认 `reduce=true`；t3 QA 干净 headless 会话实测 `reduce=false`；t4 自测时再次查询 `SPI_GETCLIENTAREAANIMATION=True`，Edge 默认 `no-preference`。结论：`prefers-reduced-motion` 取决于系统会话状态，任何“本机默认 = X”的写法都不准确。
- README 修订：§2「初始模式由 prefers-reduced-motion 决定（以运行时 data-reduced 为准）」条件式说明 + 历史观测参考；§7 示例表同时给出正常模式（显式 `reduced=0`）与 reduced/opt-in 示例；§8 自动化提示条件式；§10 第 2/10 条更新；附录 A 更新截图与验证方式。
- `task-2-report.md` 未修改（超出 t4 范围）；其第 4 节环境结论以本报告与 README 为准。
- 自动化补充：t4 套件用 `Emulation.setEmulatedMedia` 分别模拟 `no-preference` 与 `reduce` 验证无参数打开的两条路径，以及 `?reduced=0` 在模拟系统 reduce 下覆盖系统偏好（补上 QA §9.3 指出的验证盲区）。

## 5. Reduced 显式 opt-in（Captain 范围变更）实现与验收

- 控制层（`[E]`）：新增 `optIn()`，仅当 `state.reduced===true` 时生效：`state.reduced=false` → 若 `t >= 当前幕时长−1e-9` 则末幕回第 1 幕 `t=0`、非末幕进入下一幕 `t=0`，否则保持当前 `t` → `stopClock(); state.playing=true; lastTs=null; schedule(); onRender()`。`play()` 的 `if (state.reduced) return getState()` 保持不变；全局 Space 处理器的 `if (st.reduced) return` 保持不变；`goTo` 在 reduced 下仍渲染静态帧且不退出 reduced。
- 界面层（`[F]`）：`updateShell` 中 reduced 分支 `mode='reduced', label='播放动效', aria='播放动效（覆盖减弱动态偏好）', disabled=false`；`#btn-play` 点击处理器 `if (st.reduced) { controller.optIn(); return; }`；`#reduced-hint` 静态文案更新为 `减弱动态：手动分幕 · 可点播放动效`；CSS `#btn-play[data-mode="reduced"]` 琥珀边框保持可点击观感。原生按钮在聚焦后按 Enter/Space 会触发 `click` → 同一点击路径（CDP 真实按键验证 Space 与 Enter 各只触发 1 次 click）。
- 状态矩阵（实测）：

| 初始/场景 | 初始状态 | 激活「播放动效」后 |
|---|---|---|
| 系统 reduce，无参数 | input `t=10` 静帧、reduced=true、playing=false、按钮 播放动效、提示可见 | 02 tokenize `t=0` 播放、reduced=false、data-reduced=false、html[data-reduced]=false、按钮 暂停、提示隐藏 |
| `?reduced=1&scene=decode`（t=24 幕末） | decode `t=24` 静帧 | 07 output `t=0` 播放（非末幕，按播放规则进入下一幕） |
| `?reduced=1&scene=output`（末幕终态） | output `t=14` 静帧 | 01 input `t=0` 播放（重播规则） |
| `?reduced=1&scene=decode&t=5` | decode `t=5` 静态帧（第 3 步 a 起点） | decode 从 5.x 继续播放 |
| `?reduced=1&scene=decode&t=21.6` | decode `t=21.6` 静态帧（第 12 步 b） | 从 21.6 继续播放；22.5–24.0 为 decode 终态保持，24.0 进入 output |
| reduced 下手动分幕/上一幕/下一幕/重播 | 各幕终态静帧、reduced 保持、按钮仍 播放动效 | 不改变 reduced 状态 |
| 正常播放中媒体查询变 reduce | 立即暂停、停止 rAF、reduced=true、按钮 播放动效 可点、data-reduced=true | 点击可再次 opt-in（本会话 override）并从当前幕当前 t 播放 |
| opt-in 后媒体查询再变 reduce | 暂停并重新进入 reduced，按钮 播放动效 可点 | 再点击 opt-in |
| opt-in 后按钮行为 | 按钮恢复 暂停/播放，正常切换 | — |

- 不修改 URL、不使用存储、刷新后仍按系统偏好/URL 决定；`?reduced=1` 只决定初始状态。
- **Captain 注记（2026-12-16，依据 t6 F-06）**：上表 `t=21.6` 行的跨幕时刻原写“22.5s 后跨入 output”，实际 22.5–24.0 为 decode 终态保持段，24.0 才进入 07 output；已按事实修正，实现与数据未变。README §7 同项已同步修正。

## 6. F-04 视口适配实现细节与复测

- 实现：CSS 媒体查询（`max-height:1080px` 缩减 `#app` 上下 padding 12/14、`.topbar` 间距、`.caption-bar` padding 10/9 与 min-height 74、line-height 1.5、`.scene-tab` 高 32、`.controls button` 高 34；`max-width:1100px` 隐藏 `.brand-kicker`、`.brand-title` 20px、badge padding 3/8、caption padding 8/7 与 min-height 70、line-height 1.45、tab 高 32、controls 34 等；不改变任何字号规格，除窄屏隐藏 kicker）。`fitShellToViewport()` 迭代：`app.style.maxWidth = min(1680, cand + padX)` → 量 `chromeH = app.scrollHeight − frameH` → `availH = vh − chromeH − 2` → `cand = min(1600, 可用宽度, max(minFit, availH×16/9))`，`minFit = 可用宽度≥900 ? 900 : 320`，收敛后写入；使用固定 1680 上限（不读回 inline 值，避免迭代收缩）；启动时调用一次 + 首帧 rAF 再补一次 + window resize 时重算；`ResizeObserver(frame)` 继续只重绘；`watchDpr()` 监听 resolution 变化并在 `syncCanvasSize` 中按新 DPR 重设画布。
- 实测（Edge headless CDP，`--hide-scrollbars`；与 QA 脚本副本一致）：

| 视口 | innerH | scrollW×scrollH | 舞台显示（frame） | 字幕条 | 分幕 / 控件纵坐标 | 12 按钮均在视口内 |
|---|---|---|---|---|---|---|
| 1600×1000 | 1000 | 1600×1000 | 1328×747 @ (136, 72.6) | 828–902（74px） | 910–942 / 950–984 | 是（max bottom 984） |
| 1024×768 | 768 | 1024×768 | 987×555 @ (18.5, 44.8) | 606–676（70px） | 682–714 / 720–754 | 是（max bottom 754） |
| 1600×1320 | 1320 | 1600×1320 | 1552×873 @ (24, 84.6) | 970–1054（84px） | 1066–1102 / 1112–1150 | 是（满宽舞台保持） |
| 1920×1080 | 1080 | 1920×1080 | 1470×827 | 907–981 | 989–1021 / 1029–1063 | 是 |
| 1366×768 | 768 | 1366×768 | 916×515 | 596–670 | 678–710 / 718–752 | 是 |
| 1024×700（更矮） | 700 | 1024×717 | 900×506 | 557–627 | 633–665 / 671–705 | 页面可纵向滚动约 17px；无横向溢出 |
| 1280×720（更矮） | 720 | 1280×757 | 900×506 | 587–661 | 669–701 / 709–743 | 页面可纵向滚动约 37px；无横向溢出 |

- 字幕稳定：39 条字幕在 1600×1000 高度恒 74px、在 1024×768 恒 70px，最多 2 行、`scrollHeight > clientHeight` 溢出计数 0、最长字幕时 `scrollHeight ≤ innerH`、`scrollWidth ≤ innerW`。
- 首屏可点击（真实鼠标 `Input.dispatchMouseEvent`，不滚动）：1600×1000 `#btn-next` 与分幕 Tab 生效；1024×768 `#btn-next` 与“预填充”Tab 生效，QA 脚本副本 `realClick1024` 记录 `scrollY=0`；命中测试 `elementFromPoint` 命中按钮。
- 缩放在 1600×1000 ↔ 1024×768 往返：保持 decode `t=7.35` 不变、舞台宽度 1328↔987、DPR=2 时 canvas = frame×2（加载与 resize 后均同步）。
- 逻辑坐标与画面：canvas 内部仍按 1600×900 变换；所有场景截图在新舞台尺寸下无重叠/裁切（逐张目检 `polish/s*-1600x1000.png`、`polish/s06-step12-1024x768.png` 等）；确定性截图哈希在 1600×1000 与 1024×768 稳定。
- 与 QA 套件关系：QA `qa-extra.mjs` 副本测得 fold 1600×1000 `scrollH=1000`、1024×768 `scrollH=768`、`realClick1024.scrollY=0`、caption1024 恒 70px；`qa-suite.mjs` 的 ROB-06 为信息性检查（无滚动断言，通过）。**t4 在自己的 CDP 套件中新增了 ROB-06/首屏可点击的强制断言**；QA `qa-tools/` 属 QA 资产未改，建议 QA/t5 复跑时把 ROB-06 升级为 `scrollH ≤ innerH` 与按钮可见断言（现实现已满足）。

## 7. F-05 输出 ID 显示为 `O·01`

- 数据不变：`#llm-anim-data` 与 spec §7.7 深比较 `true`；`#scene-summary` 仍使用 O01–O12；`window.__LLM_ANIM__` 不暴露画布文案。
- 画布覆盖点（代码审阅 + 截图核对）：
  - `renderDecode`：输出行 12 槽 `outId(k)` → `O·01`…`O·12`；焦点列表 `outDisplay(tg.id)` → 输出目标显示 `O·03`、`O·11` 等；箱 A `outId(step−1)`/`outId(11)`；箱 B `预测/输出：O·s`；`getDecodeFrame` 与弧线/小地图逻辑仍使用原始 ID。
  - `renderOutput`：句下 12 个 ID `outDisplay(tokens[i].id)`；问答卡第 3 行 `outDisplay(id) + ' ' + text`（`O·01 灯塔 · O·02 立 · …`）。
  - 焦点列表布局：短名起始 x 1308→1320、最大宽度 88→72（`「灯塔」「扫过」「夜海」` 4 字 72px 恰好容纳）；权重条起点 1400、权重数字右对齐 1524 不变。
  - 07 句下 ID 居中于各 token（3 字符→4 字符，单字 token 宽 46px 仍可容纳 43.2px 的 `O·01`，相邻 ID 间距 ≥14.8px）；问答卡第 3 行宽 +54px 仍在卡内（左侧约 695<770、右侧约 1373<1430 逻辑坐标；1024 等比缩放后不溢出）。
- 证据：`polish/zoom-oid-*.png`（1600×1000 与 1024×768 局部放大）、`polish/s06-step6-1600x1000.png`、`s06-step12-1600x1000.png`、`s06-end-1600x1000.png`、`s07-end-1600x1000.png`、`s07-end-1024x768.png`。

## 8. 视觉与体验打磨（任务要求项）

- **首屏与构图**：整壳按视口自适应并同宽居中（F-04），1600×1000 下完整页面壳（舞台 + 字幕 + 分幕 + 控件）首次打开即全部可见、真实鼠标可点；1024×768 同样一屏；1600×1320 保持满宽舞台。
- **暂停体验**：起点暂停提示（F-03）解决“空白首帧像故障”的误解；其他暂停帧不变。
- **可读性**：输出 ID `O·01`（F-05）；06 权重标签盒间隙 3→6px；1024×768 下舞台由旧 976×549 略增至 987×555（字幕条 70px、按钮 32/34px 仍满足可点击尺寸 ≥30px）。
- **层次与一致性**：所有场景在紧凑外壳下重截并逐张核对：标题/眉题/徽标/幽灵幕号/底栏位置不变；自动播放/opt-in 后按钮状态与提示文案一致；无重叠、无裁切、无横向溢出。
- **未做的视觉改动及理由**：未改插画/场景内部构图与配色（QA 目检与 AC-VIS-01..07 均通过，风险收益比低）；未改数据/文案/节拍；未改输出句与卡片内容；未禁用 reduced 下速度按钮（opt-in 后有效，已文档说明）。

## 9. 复测结果汇总

### 9.1 静态与数据（命令 + 结果）

- V1 外链/随机 API 正则扫描：`OK: no external refs / nondeterministic APIs`（0 命中）；额外 `url(|innerHTML|eval(|new Function|document.write|storage|console.log`：0 命中。
- `#llm-anim-data` 与 spec §7.7 JSON 深比较：`true`；计数 11/16/29/12/12；文件大小 **185,214 bytes**（≤ 307,200）。
- `standalone/` 仅 `README.md`（60,219 bytes）与 `llm-process-animation.html`；README 未决标记扫描 0 命中。
- `git status --short` 仅 3 项 `??`（design spec/plan、standalone/）；受保护路径 `git diff --stat` 为空。
- 复制到 `%TEMP%\llm anim t4 copy\copy of anim.html`（含空格）后 `file://...?reduced=0&scene=prefill&t=5.5&paused=1` 加载成功：`data-scene-id="prefill"`、`data-t="5.50"`、`data-playing="false"`、`data-reduced="false"`。

### 9.2 自动化套件

| 套件 | 结果 | 说明 |
|---|---|---|
| t4 自建 CDP 套件 `llm-t4-verify.mjs`（临时脚本） | **98/98 PASS，0 FAIL，exit 0** | A. F-01 自动播放/时钟（17 项）；B. reduced opt-in + 媒体查询 + `?reduced=0` 覆盖（25 项）；C. F-03 起点提示（12 项）与正常回归（18 项）；D. F-04 多视口整壳/字幕稳定/真实点击/缩放/DPR（23 项）；E. 无外网请求、无 console error、无未捕获异常（3 项） |
| QA `static-qa.mjs` 的临时副本（输出写 `%TEMP%`，未改 QA 原件） | **18/18 PASS** | JSON 深比较、零外链、固定文案、骨架、README 12 章、无未决标记、git 状态等全部通过 |
| QA `qa-suite.mjs` 的临时副本 | **59/60 PASS** | 唯一 FAIL 为 RED-01（旧断言要求 `?reduced=1` 播放按钮禁用、文案“播放”、aria“减弱动态模式下仅手动分幕”），与 Captain t4 批准的新 reduced opt-in 行为冲突，属预期（需 QA/t5 更新该断言）；F-01 的 URL-03/04/11 均已转 PASS；其余 59 项（URL/RED 其他/INT/KBD/API/A11Y/ROB）全部通过，无 console error/异常、0 远程请求 |
| QA `qa-extra.mjs` 的临时副本 | 通过（信息性） | `caption1024`：min=max=70px、maxLines=2、clipped=0、scrollW=1024；`realClick1024`：nextButton top 720/bottom 754（<768）、点击后 output t=0、`scrollY=0`、点“预填充”Tab 生效；`reduced1024`：控件全部在视口内、无重叠、`playDisabled=false`（新行为）、hint 可见；`fold`：1600×1000 scrollH=1000（stage 73–820/caption 828–902/tabs 910–942/controls 950–984）；1024×768 scrollH=768（stage 45–600/caption 606–676/tabs 682–714/controls 720–754） |
| QA `qa-live.mjs` 的临时副本 | 符合预期 | 字幕 mutation：250ms→1000ms 跨节拍仅 1 次，标题/摘要 0 次，data-t 每帧更新；媒体查询：no-preference（标签 播放、提示隐藏、transition 0.15s）→ 模拟 reduce（reduced=true、标签 播放动效、按钮 enabled、hint 可见、html=true、transition 0s）→ `play()` in reduced no-op → 回 no-preference（标签 播放、hint 隐藏、html=false、transition 恢复、保持暂停不自动播放） |
| 本任务截图 | 66 张 PNG + `interactive-evidence.json` | 全部由本机 Edge 159.0.4402.55 headless 生成；`polish/` 已逐张目检关键帧（完整壳 1600/1024/1320、7 幕关键帧、暂停提示 6 幕、opt-in 前后、F-01 自动播放、`O·01` 放大） |

- 说明：QA 的 `qa-tools/` 脚本与 `task-3-report.md` 未被修改；上述 QA 脚本均在 `%TEMP%\qa-tools-t4\` 副本上运行、结果写临时目录，仅用于回归对照。QA 若复跑原套件，RED-01 等依赖旧 reduced 禁用文案的断言需按 Captain t4 决议更新（这是行为变更，不是回归）。

## 10. 遗留问题与后续

1. **QA 脚本断言更新（QA/t5）**：`qa-tools/qa-suite.mjs` 的 RED-01（及任何断言 reduced 下 `#btn-play` 禁用/旧提示文案的项）需按 Captain t4 范围变更更新为：`#btn-play` 可用、文案 `播放动效`、aria `播放动效（覆盖减弱动态偏好）`、`#reduced-hint` 文案 `减弱动态：手动分幕 · 可点播放动效`、无 rAF 仍成立、点击真实 opt-in 后 `data-reduced=false` 并播放；建议同时把 ROB-06 升级为 `scrollH ≤ innerH` 与按钮可见断言（当前实现已满足）。QA 的旧截图（reduced 禁用态）可由 t4 `polish/` 补充/替代。
2. **设计终验回写 spec（t5）**：以下 t4 变更需回写规格——reduced 显式 opt-in（原“播放禁用/不可覆盖”条款）、`#reduced-hint` 新文案、F-03 起点暂停提示（画布 + `data-pause-hint`）、F-04 视口自适应整壳（紧凑媒体查询与 `fitShellToViewport`、各视口尺寸/最小外壳宽）、F-05 输出显示 `O·01`（数据仍 O01–O12）、06 权重标签 ±2px 间隙与短名 1320/72、t2 的 13 处几何适配。
3. **已知限制**：更矮视口（如 1024×700、1280×720）按 900 最小外壳宽退化滚动（约 17/37px）；1024 以下手机布局不在范围；系统 `prefers-reduced-motion` 值随环境变化，以 `data-reduced` 为准（README §2/§10）。
4. **版本**：`window.__LLM_ANIM__.version` 保持 `1.0.0`（未破坏 API 契约；行为变更以 README/本报告为准）。

## 11. 截图证据索引（`polish/`）

- 完整壳：`shell-normal-1600x1000.png`、`shell-normal-1024x768.png`、`shell-normal-1600x1320.png`、`shell-1024x700-graceful.png`。
- 7 幕 1600×1000：`s01-mid-1600x1000.png`、`s01-end-1600x1000.png`、`s02-mid-1600x1000.png`、`s02-end-1600x1000.png`、`s03-mid-1600x1000.png`、`s03-encode-1600x1000.png`、`s03-end-1600x1000.png`、`s04-mid-1600x1000.png`、`s04-end-1600x1000.png`、`s05-mid-1600x1000.png`、`s05-end-1600x1000.png`、`s06-intro-1600x1000.png`、`s06-step1-1600x1000.png`、`s06-step4-1600x1000.png`、`s06-step6-1600x1000.png`、`s06-step12-1600x1000.png`、`s06-end-1600x1000.png`、`s07-mid-1600x1000.png`、`s07-end-1600x1000.png`。
- 1024×768：`s01-end-1024x768.png`、`s03-end-1024x768.png`、`s04-end-1024x768.png`、`s05-end-1024x768.png`、`s06-step6-1024x768.png`、`s06-step12-1024x768.png`、`s06-end-1024x768.png`、`s07-end-1024x768.png`。
- 暂停起点提示：`paused-start-input-1600x1000.png`、`paused-start-vision-1600x1000.png`、`paused-start-fuse-1600x1000.png`、`paused-start-prefill-1600x1000.png`、`paused-start-decode-1600x1000.png`、`paused-start-output-1600x1000.png`、`paused-start-prefill-1024x768.png`、`paused-start-decode-1024x768.png`。
- 减弱动态初始：`reduced-initial-decode-1600x1000.png`、`reduced-initial-decode-1024x768.png`、`reduced-initial-default-1600x1000.png`、`reduced-decode-t575-1600x1000.png`、`reduced-output-end-1024x768.png`。
- Opt-in 交互（CDP）：`reduced-optin-before-decode-1600x1000.png`、`reduced-optin-after-decode-1600x1000.png`、`reduced-optin-after-decode-paused-1600x1000.png`、`reduced-optin-t5-before-1600x1000.png`、`reduced-optin-t5-after-1600x1000.png`、`reduced-optin-output-before-1600x1000.png`、`reduced-optin-output-replay-1600x1000.png`、`reduced-optin-default-before-1024x768.png`、`reduced-optin-default-after-1024x768.png`、`reduced-default-initial-1600x1000.png`、`reduced-default-after-optin-1600x1000.png`。
- F-01 自动播放（CDP）：`f01-autoplay-reduced0-1600x1000.png`、`f01-first-click-paused-1600x1000.png`、`f01-prefill-paused0-1600x1000.png`、`f01-decode-to-output-1600x1000.png`、`f01-default-autoplay-1600x1000.png`。
- F-05 放大：`zoom-oid-decode-output-1600x1000.png`、`zoom-oid-decode-focus-1600x1000.png`、`zoom-oid-output-sentence-1600x1000.png`、`zoom-oid-output-card-1600x1000.png`、`zoom-oid-decode-output-1024x768.png`、`zoom-oid-decode-focus-1024x768.png`。
- 交互状态汇总：`polish/interactive-evidence.json`（F-01 自动播放/首次点击暂停、默认 no-preference 自动播放、默认 reduce 初始与 opt-in、decode/t=5/output 的 opt-in 前后状态，`consoleErrors: []`）。
