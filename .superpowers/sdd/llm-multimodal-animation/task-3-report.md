# Task 3 报告：独立 QA —— 逐幕视觉、科学口径、交互与约束验证

- 角色：qa-verifier（独立验证工程师，不修改 standalone 实现与设计文档）
- 任务：t3 `[independent-qa]`（attempt `c71e13e7-3b73-4f0b-a7fa-3c638cf305b1`）
- 验证时间：2026-12-16（Asia/Shanghai）
- 被验对象：`standalone/llm-process-animation.html`（177,125 bytes，未改动）、`standalone/README.md`、`docs/superpowers/specs/2026-12-16-llm-multimodal-animation-design.md`、`docs/superpowers/plans/2026-12-16-llm-multimodal-animation.md`
- 本任务新增文件仅位于 `.superpowers/sdd/llm-multimodal-animation/`：`task-3-report.md`、`qa/`（截图与 JSON 证据）、`qa-tools/`（一次性验证脚本）
- 环境：Windows；Microsoft Edge 159.0.4402.55（`C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe`，headless + CDP）；Node.js v26.13.1；`file://` 直接加载；无 Playwright/Puppeteer
- 验证方式：静态检查 + Edge headless/CDP 自动化（60 项功能/无障碍/健壮性检查、18 项静态检查、全流程 108s 时间加速播放、1024 布局补充检查、live-region/媒体查询补充检查）+ 50 张截图与 6 张局部放大图逐张 `read_image` 目检

---

## 0. 总体结论

**结论：视觉与科学口径质量高、数据完全自洽、交互/无障碍/URL/调试句柄基本符合规格；但存在 1 个阻断交付的初始自动播放缺陷（F-01），以及 1 处文档环境描述失实与 3 项 UX/可读性打磨项。修复 F-01 并更正文档后即可收口。**

- 44 条 AC：**42 条 Pass，2 条 Fail**（AC-INT-01、AC-DEL-04，均由 F-01 导致）。
- 自动化检查：功能套件 **57/60**（3 项失败全部是 F-01 的不同入口：`?paused=0`、`?reduced=0`、无参数默认打开）；静态检查 **18/18**；全流程 108s 手动启动后 7 幕全部正确播放并停在终态（输出还原 `t=14`、`playing=false`、按钮“重播”）；无 console error / 未捕获异常；运行期 **0 个 http/https/ws 请求**（全部 `file://`）。
- 逐张目检 21 张 1600×1000 场景帧（7 幕中段/终态，解码 6 个步骤/终态）、11 张 1024 相关、6 张 reduced 相关、12 张交互/页面壳/首屏证据、6 张放大核对：**未发现元素重叠、裁切、文字溢出或数值不一致**；`#llm-anim-data` 与 spec §7.7 深比较 `true`；计数等式（2+11+16=29、6×29=174、12 步、每步 +6、246、12 token/17 字）在数据、代码、画面三处一致；所有“示意”固定文案均出现。
- F-01 的严重度定为 **blocker**：本机当前 `prefers-reduced-motion: reduce = false`，双击/无参数打开会显示“暂停”按钮但画面永久停在 `00.00 s` 的空白首帧；`?reduced=0`、`?paused=0` 同样不动；第一次点击/空格反而变成暂停，需第二次点击才开始播放；`window.__LLM_ANIM__.play()` 也无法启动。根因是 `init()` 只设置 `playing=true` 而从未启动 rAF 循环（见 F-01 修复要求），修复量很小，但它是产品默认入口与 AC-INT-01 / AC-DEL-04 的直接失败项。

> 说明：Captain 已接受 t2 的 13 处坐标/文案几何适配，本报告按“元素齐全、无重叠/裁切、数值状态正确、语义可读”判定，不按原 spec 像素坐标逐值判失败；实测这些适配与 `README.md §9.1` 记录一致，未发现残留遮挡。

---

## 1. 问题清单（按严重度）

### F-01 · blocker · 初始自动播放不启动（rAF 循环未启动）

- **场景/位置**：所有应以 `playing=true` 初始化的正常模式加载：
  - 无参数（当系统/浏览器 `prefers-reduced-motion` 为 no-preference —— **本机 QA 实测即如此**）；
  - `?reduced=0`（仅 reduced 参数，规格定义为自动播放）；
  - `?reduced=0&scene=prefill&paused=0`（显式 `paused=0`）；
  - 同理会波及 iframe 默认 URL / `?reduced=0` 嵌入方式。
  - 代码位置：`standalone/llm-process-animation.html` `[E] CONTROLLER` 的 `init()`（3711–3720 行）与 `[F] SHELL` 启动段（3976–3982、4079–4082 行）。
- **现象与复现证据**：
  - `?reduced=0`：初始 `data-playing="true"`、`data-t="0.00"`、按钮“暂停”、`getState().playing=true`；等待 1.4 s 后仍 `t=0`（`qa/qa-suite-results.json` URL-04；`qa/cdp-probe.mjs` 输出）。
  - `?reduced=0&scene=prefill&paused=0`：同样 `playing=true`、`t` 0 → 0（URL-03）；首帧空白截图 `qa/paused0-frozen-prefill-1600x1320.png`（1.5 s 后 `data-t="0.00"`、按钮“暂停”）。
  - 无参数（本机 `matchMedia('(prefers-reduced-motion: reduce)').matches === false`）：`data-reduced="false"`、`playing=true`、`t=0.00` 永久不动（URL-11；`qa/playback-evidence.json` case A；`qa/default-open-frozen-1600x1320.png`，1.5 s 后仍是空白首帧 + “暂停”）。
  - 用户影响链（`playback-evidence.json` case C）：初始“暂停”状态点击第 1 次 → `playing=false`（仅按钮变“播放”，画面不动）；再等 0.6 s 仍 `t=0`；点击第 2 次才开始播放（0.65 s 后 `t=0.65`）。
  - 调试句柄也救不了（case D）：对冻结状态调用 `window.__LLM_ANIM__.play()` 后 0.6 s，`t` 仍为 0（`play()` 在 `state.playing` 已为 true 时直接早退，3736 行）。
  - 键盘首次按 `Space` 同样先变暂停、第二次才播放（与按钮同路径）。
- **根因**：`createController.init()` 只赋值 `state.playing = cfg.playing`，没有调用 `schedule()`；启动时只有 `render()` 与一次性的 `requestAnimationFrame(render)`，不驱动 `frame()` 时钟。`play()` 又在 `state.playing === true` 时早退，于是“已标记播放但没有循环”的死状态没有任何入口能恢复。
- **修复要求（必须）**：
  1. 在 `init()` 完成状态赋值后：若 `state.playing && !state.reduced`，令 `lastTs = null` 并调用 `schedule()`（仅启动一个 rAF 循环；`schedule()` 已有 `rafId === null` 守卫，重复调用安全）。
  2. 防御性同步：让 `play()` 在 `state.playing === true` 但 `rafId === null` 且 `!state.reduced` 时补 `schedule()`（避免未来任何初始化/媒体查询路径再进入“标记播放但无循环”）。
  3. 不得引入第二个循环；不得改变 reduced（`playing=false`、不调度 rAF）与结束时（`playing=false`、按钮“重播”）的既有行为。
  4. 回归测试（全部必须通过）：
     - `?reduced=0`：1.2 s 后 `data-playing="true"` 且 `data-t > 0.8`，场景仍为 input，按钮“暂停”；首次点击按钮 → 暂停；首次按 `Space` → 暂停。
     - `?reduced=0&scene=prefill&paused=0`：0.9 s 后 `t > 0.5`，`playing=true`。
     - `?reduced=0&scene=decode&t=23.8&paused=0`：自动跨幕进入 output 并继续播放，不跳幕。
     - 无参数（当 `matchMedia` 为 no-preference）：自动播放推进；当 `matchMedia` 为 reduce：维持“第 1 幕 t=10 静帧 + 播放禁用 + 提示可见”，不调度 rAF。
     - `window.__LLM_ANIM__.play()` 对初始化即播放的状态不再是无操作；暂停后 `play()` 只启动一个循环；全流程 108 s 结束停在 output `t=14`、`playing=false`、按钮“重播”且无 rAF 残留。
- **证据文件**：`qa/qa-suite-results.json`（URL-03/04/11）、`qa/playback-evidence.json`（A/B/C/D）、`qa/default-open-frozen-1600x1320.png`、`qa/paused0-frozen-prefill-1600x1320.png`、`qa/cdp-probe.mjs`、`qa/qa-playback.mjs`。
- **备注**：手动启动后的行为正常——全流程 108 s（时间加速）7 幕依次播放并停在终态（`qa/playback-evidence.json` case E；时间线按 10/14/16/12/18/24/14 比例推进，`reachedEnd=true`、`btnLabelAtEnd="重播"`、`qa/fullplay-ended-1600x1320.png`）。

### F-02 · minor（文档准确性，但与 F-01 叠加会误导分诊）· README / task-2 报告的“本机默认 reduced=true”已与本机现状不符

- **位置**：`standalone/README.md` 第 2 节“重要的环境提示”（50–56 行）、第 7 节示例说明（213 行）、第 8 节自动化提示（267 行）、附录 A（388 行）；`task-2-report.md` 第 4 节（67–80 行）与第 9 节。
- **证据**：QA 在干净的 Edge headless 会话中实测 `matchMedia('(prefers-reduced-motion: reduce)').matches === false`、`no-preference === true`（`qa-tools/cdp-mm-probe.mjs` 输出；`qa/playback-evidence.json` `prefersReducedMotion:false`；套件 URL-11/URL-12 亦如此）。同一台机器、同一 Edge 版本；可能与 t2 验证时的系统/启动参数/时刻不同，但文档把“本仓库自动化/本机默认 reduce=true”写成绝对事实，会误导使用与 QA：
  - 无参数直接双击当前实际进入的是**正常模式**（随后被 F-01 冻结），而不是文档所称的“减弱动态静帧（规格预期）”。
  - README 声称“正常模式测试请一律写 `reduced=0`”并非总是必要；反之在系统 no-preference 下无参数本应自动播放。
- **修复要求**：以 `matchMedia`/实际运行证据为准改写 README 第 2/7/8 节与附录 A，以及 task-2 报告或有 QA 附录说明：
  - 改成条件式表述（“若系统/浏览器报告 reduce，则……”），删去“本机自动化环境默认 reduce=true”这类绝对句；
  - 明确“无参数打开的行为取决于 `prefers-reduced-motion`；本机 QA 于 2026-12-16 实测为 no-preference→正常模式；是否进入 reduced 请以 `data-reduced` 为准”；
  - 与 t4 计划中的 reduced 默认行为变更（Captain 已告知将新增“reduced 默认不自动播放但可点击播放覆盖”）保持一致；t4 变更后须同步更新第 2/6/7/8 节及示例表。
- **备注**：页面实现本身按规格跟随媒体查询（URL-11/URL-12 通过；模拟 `no-preference→reduce→no-preference` 的监听行为正确，见 `qa/live-results.json`）；本条只针对文档准确性，不是运行时缺陷。

### F-03 · minor（UX，规格内行为）· 暂停状态下切幕/方向键落到 `t=0` 的空白首帧

- **位置**：正常模式暂停时点击分幕按钮 / `←`/`→` / `上一幕`/`下一幕`：按 spec §8.2 目标幕 `t=0` 且保持暂停，实现正确（INT-02/04、KBD-03）。
- **现象**：`?reduced=0&scene=decode&t=7.35&paused=1` → 点击“05 预填充”→ `t=0.00`，舞台仅有 chrome（标题/幽灵幕号/底栏），所有内容尚在淡入前（fadeIn 从 0.1–0.8 s 开始），按钮为“播放”；首次观看者容易误以为画面坏了。证据：`qa/int-switched-prefill-1600x1320.png`、`qa/paused0-frozen-prefill-1600x1320.png`、`qa/qa-shots.mjs` 对应动作。
- **修复要求（可选，由 Captain/设计决定）**：保持规格则建议在“暂停且 `t=0`”时于舞台中央或字幕区显示明确提示（如“已暂停 · 按空格 / 播放继续”），或暂停状态下切幕/切幕键自动开始播放（需同步改 spec §8.2、README、自动化断言）。与 t4 的 reduced 播放覆盖入口一并设计。此项不是 AC 失败。

### F-04 · minor（UX/首屏，Captain 关注点 3）· 完整页面壳（字幕/分幕/控件）在 1600×1000 与 1024×768 都需纵向滚动

- **实测**（`qa/extra-results.json`、`qa/qa-suite-results.json` ROB-06）：
  - `1600×1000`：`scrollHeight=1182`；舞台 `85–958`；字幕条 `970–1054`（**折线 1000 从字幕文字中间截断**，首屏只看到半行字幕）；分幕 `1066–1102`；控件 `1112–1150`。需下滚约 150 px 才能看到分幕/控件，约 54 px 才能看全字幕。
  - `1024×768`：`scrollHeight=858`；舞台 `85–634`；字幕 `646–730`（完整可见）；分幕 `742–778`（折线截掉底部 10 px）；控件 `788–826`。需下滚约 58–90 px 才能看到分幕/控件。
  - 对照：`1600×1320` 与 `1024×1000` 下完整壳一屏可见（`qa/shell-normal-1600x1320.png`、`qa/shell-normal-1024x1000.png`）。
- **判断**：**需要纵向滚动**才能看到完整页面壳；不影响功能（无横向滚动、无重叠、控件滚动后真实鼠标点击有效——`extra-results.json` `realClick1024`；空格/方向键/自动播放不依赖滚动），但**影响首次直接打开/演示观感**：1600×1000 是常见窗口，字幕被折线截断像被裁切，且看不到任何分幕/播放控件，首次使用者可能不知道可切幕/暂停。README §10 第 10 条已把“1600×1000 底部裁切”列为已知限制，但仅解释了截图，不足以作为演示体验的最终处理。
- **修复要求（建议 P1，由 Captain 定）**：
  - 方案 A（推荐）：在视口高度 ≤ 约 1050 px 时为舞台增加高度约束（例如 `.stage-frame { max-height: calc(100vh - 300px); }` 配合 `aspect-ratio` 居中/等比缩放），使 1600×1000 下字幕条完整、至少分幕与控制条可见；1024×768 下令分幕与控件进入首屏。
  - 方案 B：压缩顶栏/字幕/间距（顶栏上下留白、字幕条 padding、舞台与字幕间距）至 1600×1000 可容纳 `stage + caption + tabs + controls`（需约 180 px）。
  - 若维持现状：请在 README“已知限制”中明确写“首屏仅舞台，需滚动查看字幕/分幕/控件；演示前请最大化窗口至高度 ≥ 1182（1600 宽）”，并考虑加“向下滚动查看控件”的视觉提示。
  - 任何改动不得破坏 16:9 舞台、1024 无横向溢出、字幕条 84 px 稳定高度（当前 `1024` 下 39 条字幕全程 84 px、最多 2 行、0 裁切——`extra-results.json` `caption1024`）。

### F-05 · minor（可选打磨）· 输出 token ID “O01” 在现字体下与 “001” 几乎无法区分

- **位置**：06 幕输出槽/焦点列表、07 幕句下 ID 与问答卡第 3 行、解码箱 B 的 `O06「，」` 等（数据与源码均为正确的字母 `O` + 两位数字，非数据错误）。
- **证据**：`qa/zoom/oid-1024.png`、`qa/zoom/oid-s07.png`；网页使用系统等宽字体栈（实测 O 与 0 在画布中字宽相同、像素略有差异，18 px 下肉眼难辨）。由于 `I01`/`T01`/`S01` 形态不同，只有 `O`（输出）这一组容易误读为“001”；`07` 幕的“O01 灯塔”等行同理。
- **修复要求（可选）**：在不改数据的前提下降低歧义，例如：在画布字体栈中优先使用带斜杠/点零的字体（需实测本机可用）、或把输出 ID 渲染为 `O·01`/增加字母与数字间距/给 O 加轻微不同字重或颜色标识；或至少在 README 说明“输出 token 编号为字母 O（O01–O12）”。不影响 AC 与科学口径。

### 其他说明（非缺陷，建议设计回写 spec）

- 逐张目检确认 t2 的 13 处几何/文案适配与 README §9.1 一致，且解决了原 spec 坐标互相遮挡的问题（06 输入行 36×72/pitch 39、输出计数移至顶部右侧、圆环标签置上、焦点行距 33、小地图两行标签、`STEP 03/12`、`每步 +6 格（6 层×1 token）` 等）。建议设计方按 Captain 决议把这些适配回写 spec，避免后续按旧坐标复验产生歧义。
- 05 幕 KV 面板下部新增的列类型图例与“一行 = 一层 · 一列 = 一个 token”辅助注记不属于原 spec 构图，但语义与数据口径一致，目检无重叠，可接受。
- 06 幕权重标签在 `t=5.5`/步骤 1 的 I09/I10（`.12`/`.36`）两标签盒仅约 3 px 间隙，未重叠、可读；若后续想更宽松可把同排标签最小间距提到 ≥ 6 px（可选）。
- 减速/静态模式下 `#btn-speed` 仍可点击（速度对静帧无意义），非规格问题，可选在 reduced 下禁用或说明。
- `int-paused-decode` 截图显示暂停在步骤 6 d 子拍时读数停在 `204 → 209 格`（d 子拍 KV 递增动画的中间值，恢复播放后继续到 210/最终 246），符合 spec 时间函数；如担心暂停帧读数像“最终值”，可在 README 说明（可选）。

---

## 2. AC 逐条结论（44 条）

> 判定口径：`[机检]` 由 `qa-tools/static-qa.mjs`（18 项）与 `qa-tools/qa-suite.mjs`（60 项）等脚本独立判定；`[人工]` 由 50 张截图 + 6 张放大图逐张 `read_image` 目检 + 源码审阅判定；`[机检+人工]` 两者并证。

### 12.1 交付与约束

| AC | 结果 | 证据 / 说明 |
|---|---|---|
| AC-DEL-01 | **Pass** | ST-09：`standalone/` 仅 `README.md` + `llm-process-animation.html`（177,125 B ≤ 300 KB）；无构建产物/依赖。 |
| AC-DEL-02 | **Pass** | ST-10：26 组正则（http/https/`<link`/`@import`/`@font-face`/`src=`/`fetch(`/`XMLHttpRequest`/`WebSocket`/`EventSource`/`new Image(`/`url(`/`<img`/`<video`/`<audio`/`<iframe` 等）0 命中；ROB-11：全程 61 个请求协议仅 `file:`，0 个 http/https/ws。 |
| AC-DEL-03 | **Pass** | ST-16：`git status --short` 仅 `?? docs/.../spec`、`?? docs/.../plan`、`?? standalone/`；对 `src/server/shared/package.json/package-lock.json/index.html/vite.config.ts/tests/dist` 的 `git diff --stat` 为空、无 staged 改动。QA 未改任何被验文件。 |
| AC-DEL-04 | **Fail（受 F-01 影响）** | `file://` 直接加载成功、ROB-10 `consoleErrors=0 / exceptions=0`、手动开始后 108 s 全流程可完整播完（`playback-evidence.json` case E）；但直接加载（无参数 / `?reduced=0` / `paused=0`）不会自动播放，不满足“直接加载可完整播放”。修复 F-01 后应转 Pass。 |
| AC-DEL-05 | **Pass** | ST-13：README 12 个必备章节齐全（1 简介与示意声明/2 打开方式/3 七幕与总时长/4 操作与键盘/5 数据口径/6 无障碍与 reduced/7 URL/8 句柄与 DOM 状态/9 实现结构/10 已知限制/11 本轮不接游戏/12 后续嵌入路线），含 iframe、`LlmProcessAnimation` React 组件、`postMessage` 草案、迁移步骤、接口一致性。 |
| AC-DEL-06 | **Pass（附 F-02 文档更正项）** | ST-14：spec/plan/README/task-1/task-2 五份文档无 TODO/TBD/待定/占位等未决标记（仅 plan 中描述规则的“不写入任何未完成标记字样”一句被脚本按规则排除）。F-02 是环境描述过期，不属于未决标记。 |

### 12.2 科学口径与数据自洽

| AC | 结果 | 证据 / 说明 |
|---|---|---|
| AC-SCI-01 | **Pass** | ST-01：嵌入 JSON 合法且与 spec §7.7 `deepStrictEqual=true`；ST-02：14 个 `promptChars`、11 个文本 token 按序拼接 = 提示词、3 处合并（T01/T05/T09，merge 1/2/3）恰好覆盖字符 1–14 各一次。 |
| AC-SCI-02 | **Pass** | ST-03：16 个 patch 行优先 P01–P16、`row=floor(k/4)+1`、`col=k%4+1`、`semantic` 非空且不重复；16 个 imageToken 与 P 一一对应、位置 13–28。 |
| AC-SCI-03 | **Pass** | ST-04：模板 2 项（S01 位置 1、S02 位置 29，文本 `<\|user\|>` / `<\|assistant\|>`）；sequence 长度 29、顺序 S01 + T01–T11 + I01–I16 + S02、唯一。 |
| AC-SCI-04 | **Pass** | ST-05：输出 12 项 O01–O12、step 1–12、拼接 = `灯塔立在礁石上，塔顶的光扫过夜海。`、17 个字符。 |
| AC-SCI-05 | **Pass** | ST-06：12 行权重和逐行 1.00（误差 < 1e-9）、权重两位正小数、降序、目标不重复；query/target 规则逐行正确。 |
| AC-SCI-06 | **Pass** | ST-06：所有目标 ∈ 输入 29 个 ∪ `O01..O_{s−1}`，无未来 token；代码 `isSelf` 分支画 25 px 圆环（`renderDecode` 3262–3272、3317–3330）；截图 step3（reduced t=5.75，O02 环）、step4（O03 环）、step6（O05 环）、step12（O11 环）均见圆环 + 权重标签，无退化弧线。 |
| AC-SCI-07 | **Pass** | 代码 `renderPrefill` 2625–2801：层 i 激活窗 `[3+i,4+i)`、`t_fill=3+i+j/29`、读数由同一循环统计；`s05-mid-t5.5` 显示 KV **73/174**（L1/L2 各 29 + L3 前 15 = 73，与 README 校验点一致）；`s05-end-t17.0` 显示 **174/174** 薄荷绿、6 行全满、0.4 s 光晕后的稳定终态。 |
| AC-SCI-08 | **Pass** | ST-07：12 步、`start=1.5`、`stepSpan=1.75`、起点 1.5、终段 22.5；`getDecodeFrame` 唯一时间函数（2883–2898）与 spec 逐行等价；每步 +1 token（输出行/回答句/已生成计数同源）与每步 +6 KV（174→180…→246）在画面中同步：t=2.10 步 1/generated 0/KV 174；t=7.35 步 4/generated 3/KV 192；t=11.25 步 6/generated 5/KV 204；t=16.20 步 9/generated 8/KV 222；t=21.60 步 12/generated 11/KV 240；t=23.0 终态 12/KV 246。第 s 步可注意历史 29+(s−1)（如步 12 = 40 条：29 输入 + O01–O11）由 `targets` 数据与画面焦点列表印证（不出现未来 token）。 |
| AC-SCI-09 | **Pass** | ST-11：10 条固定示意文案逐字存在；截图可见：顶栏徽标（DOM 与画布右上）、每幕底栏长声明、01 幕“程序绘制 · 月夜灯塔”角标、03 幕注脚“真实模型每块 14/16 像素见方，patch 数成百上千（示意）”、03 管线箱“（示意：1 段代替多层）”“（示意）”、05 幕“6 层并行通道（示意）· 29 tokens 同时进入”、07 幕收束字幕（`int-last-scene-ended`、`reduced-tab-output` 底栏可见）；README §1 为示意声明章节并列出 10 项真实模型对照（含 14/16 px、层数/维度、KV 等）。 |
| AC-SCI-10 | **Pass** | 7 幕顺序/主题与 spec 一致（20 张场景帧 + 标题/字幕/摘要全量核对）；05 幕 29 条并行通道 + 波前 + “并行 · 1 次前向” + 底部“预填充: 29 token 并行 · 1 次前向 / 解码: 每步 1 token · 12 步串行”双 chip（`s05-mid/end`）与 06 幕 12 步串行节奏（`s06-step1/4/6/9/12/end`）形成清晰对比。 |

### 12.3 视觉与美术

| AC | 结果 | 证据 / 说明 |
|---|---|---|
| AC-VIS-01 | **Pass** | A11Y-04：CSS 变量逐值等于 spec（`--c-void #060910`、`--c-text #d7e3f4`、`--c-text-token #a98bfa`、`--c-image-token #7ce38b`、`--c-attention #f5a43c`、`--c-output #46d6e4` 等）；代码 `typeStyle/tokenIdColor` 按类型映射；截图语义色一致（紫=文本、绿=图像、琥珀=注意力/当前、青=输出）。未见语义色串用。 |
| AC-VIS-02 | **Pass** | 逐张目检：暗场 + 等宽字 + 细网格 + 幽灵幕号 + 星尘/光晕 + L 形角标 + 底栏进度线/扫描线；无白卡、无蓝紫渐变卡、无玻璃拟态、无 emoji/图标库；整体为“深空硅基机房横截面”，非通用仪表盘。 |
| AC-VIS-03 | **Pass** | ROB-03：1600×1000 下舞台 1552×873、1024×768 下 976×549，均 16:9；ROB-09 DPR=2 时画布 3104×1746（= frame×2）；canvas 尺寸与 frame 同步（`syncCanvasSize`）；截图文字清晰、无拉伸/黑边。 |
| AC-VIS-04 | **Pass** | `s01-mid`（reveal 0.575：夜空/星点/薄云/满月+月晕/海面波纹+倒影/礁石）、`s01-lighthouse`（灯塔塔基/塔身环带/廊台/灯室/塔顶显现）、`s01-end`（琥珀光束+海面落点+前景浪+角标）、`s03-end` 16 个缩略图与 4×4 网格对应（P04 满月、P06 灯室、P07 光束、P10 塔身、P11 光斑等）。 |
| AC-VIS-05 | **Pass（附 F-05 可读性备注）** | 50 张截图 + 6 张局部放大逐张检查：未发现重叠、裁切、文字溢出；1024 下 29 槽/权重标签/焦点列表/设备面板均无碰撞（`s04-end-1024`、`s06-step6-1024`、`s06-end-1024`）；06 走廊权重标签在 step1/4/6/12 放大核对无重叠（`.12/.36` 3 px 间隙、输入/输出标签仅上下错开且不压槽）；1600 宽关键文字清晰。O/0 字形歧义见 F-05（非重叠/非数据错误）。 |
| AC-VIS-06 | **Pass** | 代码各幕节拍与 spec §6 对齐（淡入/节拍窗/终态保持）；中段/终态截图显示入场、关键动作与保持态；幽灵幕号、四角角标、引导线、脉冲/光晕细节具备。QA 未录像，动态流畅度以 rAF 计数（60–62 次/秒）与代码审阅旁证。 |
| AC-VIS-07 | **Pass** | 关键动作可感知且一眼可读：BPE 合并（`s02-merge1`、`s02-mid`）、4×4 切片与编码流水（`s03-mid`、`s03-encode`）、29 槽合流与嵌入条（`s04-mid`、`s04-end`）、6 层并行波前与 KV 逐行填充（`s05-mid`、`s05-end`）、解码弧/环与逐 token 增长（`s06-step1/4/6/9/12/end`）、输出句成形与复盘（`s07-mid/end`）。 |

### 12.4 交互与键盘

| AC | 结果 | 证据 / 说明 |
|---|---|---|
| AC-INT-01 | **Fail（F-01）** | 正常模式无参数自动播放：当前本机 no-preference 下 `playing=true` 但 `t` 不推进（URL-11、playback A）；`?reduced=0`、`paused=0` 同样（URL-03/04）。**终态部分通过**：手动开始后时间加速走完 108 s，停在 output `t=14`、`playing=false`、按钮“重播”（playback E；`int-last-scene-ended-1600x1320.png`）。 |
| AC-INT-02 | **Pass** | INT-01…INT-10：播放/暂停、上一幕/下一幕（暂停与播放中）、重播、7 个分幕、速度循环 `1→1.5→2→0.5→1`（文案/aria/data-speed 同步，×2 实测约 2 倍推进）、首幕 prev/末幕 next 禁用、幕末/终态 play 规则；RED-04/05；API-05。 |
| AC-INT-03 | **Pass** | KBD-01…KBD-10：Space 在 body 切换、聚焦按钮时原生激活仅 1 次（click 计数=1）、←/→ 切幕、R 重播、Ctrl/Alt 修饰键不拦截、输入框聚焦时 R/Space 不触发、长按 Space 忽略 repeat、方向键允许 repeat、焦点在分幕按钮时 Space 触发原生切幕且不切换播放。 |
| AC-INT-04 | **Pass** | INT-02/03/04/05/06：正常模式切幕 t=0 且保持播放态（播放中切幕继续播放、暂停中切幕保持暂停）；RED-04/05：reduced 切幕/上一幕/下一幕/重播 → 目标幕 `t=duration`、暂停；KBD-10 同。 |
| AC-INT-05 | **Pass** | KBD-09：Tab 顺序 7 分幕 → 播放 → 上一幕 → 下一幕 → 重播 → 速度，全部 12 项 `:focus-visible` 命中且 `outline: solid 2px rgb(245,164,60)`、offset 2px；`int-focus-visible-1600x1320.png`（播放按钮）、`int-focus-tab-1600x1320.png`（05 预填充）。 |
| AC-INT-06 | **Pass（首屏纵向滚动见 F-04）** | ROB-03：1024×768 `scrollWidth=1024`（无横向溢出）；extra `caption1024`：39 条字幕全部 caption-bar 高 84 px、最多 2 行、0 裁切、`scrollWidth=1024`；`realClick1024`：滚动后真实鼠标点击“下一幕”与“05 预填充”Tab 生效；1024 各幕截图无重叠/溢出；控件可点击。分幕/控件需下滚约 90 px 才进入 768 高首屏（F-04，不违反本条字面要求）。 |

### 12.5 无障碍与 reduced-motion

| AC | 结果 | 证据 / 说明 |
|---|---|---|
| AC-A11Y-01 | **Pass** | A11Y-02：`<canvas role="img">`、`aria-describedby="scene-summary caption-text"`、降级文本非空；API-06 逐幕核对 `aria-label="第 N 幕 标题 示意画面"`、`#scene-summary` 与 spec §7.6 摘要逐字一致（7 幕）。 |
| AC-A11Y-02 | **Pass** | A11Y-03：12 个控件全部原生 `<button type="button">` 且有中文 `aria-label`；7 分幕 `aria-label="跳到第 N 幕：标题"`、仅当前幕 `aria-current="step"`；字幕 `aria-live="polite" aria-atomic="true"`；`live-results.json`：播放 0.25→1.0 s 跨一个字幕节拍，`#caption-text` 仅 1 次 mutation（节拍内 0 次），`#scene-title`/`#scene-summary` 0 次重写，`data-t` 每帧 61 次（预期）；`domSync` 在 URL/交互/API 测试中全部一致；`html[data-reduced]` 同步。 |
| AC-A11Y-03 | **Pass** | RED-01…RED-07：`?reduced=1` 不自动播放、`#btn-play` 原生 disabled、“减弱动态：仅手动分幕”可见、`html[data-reduced=true]`、CSS transition 0s、650 ms 内 rAF 调度 0 次、static t 不动；7 个分幕/prev/next/replay 均显示完整终态（t=duration）；显式 `?reduced=1&scene=decode&t=5` / `t=21.6` / `t=5.75` 渲染对应静态帧（`reduced-decode-t575` 显示步 3 b 的四条弧/环、KV 186、box B“打分中…”）；`play()`/Space 无效；系统媒体查询监听经 CDP 模拟 `no-preference→reduce→no-preference` 验证：切 reduce 立即暂停+禁用+提示+transition 0s，切回 no-preference 保持暂停、不自动播放、transition 恢复（`live-results.json`）；reduced 截图无扫描线、进度线满格转青。 |
| AC-A11Y-04 | **Pass** | A11Y-04 按 CSS 变量实算对比度：正文/底 15.35、弱文字/底 6.81、文本紫/底 7.36、图像绿/底 12.54、琥珀/底 9.73、青/底 11.38、正文/面板 14.02、弱文字/面板 6.22（全部 ≥ 4.5；与 spec §9.3 的近似值同量级）；目检深底语义色可读，`--c-text-faint` 不承载必读信息。 |
| AC-A11Y-05 | **Pass** | A11Y-01：`lang="zh-CN"`、charset UTF-8、viewport；全页唯一 `<h1>` = `#scene-title`（随幕更新）；截图中 token 类型由 ID 前缀（S/T/I/O）+ 位置 + 文字 + 颜色共同表达，当前步/焦点由描边+文字读数（步 06/12、STEP 06/12、进度条、KV 数字）冗余编码；“解码完成 · 12 步串行”同时有文字/进度满格/读数。 |

### 12.6 URL、调试句柄与自动化

| AC | 结果 | 证据 / 说明 |
|---|---|---|
| AC-API-01 | **Pass** | URL-01：`?reduced=0&scene=decode&t=7.35&paused=1` → decode、t=7.35、paused、`data-t="7.35"`、title/counter/caption/aria 精确；URL-05 非法 scene + 负 t → input t=0；URL-06 t=999 → t=24.00；URL-07 数字 scene=7；URL-08 大小写不敏感键/值；URL-09 非法 t → 0；URL-10 仅 t / 仅 paused；URL-02/12 `?scene=x` 正常模式 t=0 暂停；RED-02/03/04 reduced 下 `scene` 无 t → t=duration。 |
| AC-API-02 | **Pass** | URL-11 无参数跟随当前媒体查询（实测 no-preference → 正常模式）；URL-12 无 reduced 但有 scene/t/paused 仍跟随媒体查询（实测 no-preference → `reduced=false`、decode t=7.35 暂停）；RED-01/02/03/04 `?reduced=1` 强制减弱；`reduced=0` 覆盖系统（本机 no-preference 下无法直接以系统 reduce 反向验证覆盖，但代码路径 `urlReducedVal !== null` 明确；套件在 emulation reduce 环境下未测 `reduced=0` 覆盖，属验证盲区，建议 t4 补一条）；reduced+显式 t 渲染静态帧。 |
| AC-API-03 | **Pass** | API-01：句柄 `Object.freeze`、键 `getState,goTo,pause,play,setSpeed,version`、version `1.0.0`，无内部变量泄漏到 window；API-02：`goTo` id/数字、暂停、clamp、默认 t=0、返回快照并与 DOM 同步；API-03：12 个非法输入（未知 id、0、8、1.5、NaN、t=NaN/Infinity/字符串、speed 3/'1'/NaN/0.75）全部抛 `RangeError` 且状态不变；API-04：快照 11 字段、冻结、每次新对象、赋值不影响动画；API-05：`play()/pause()/setSpeed()` 返回快照、reduced `play()` 空操作、终态 `play()` 重播。 |
| AC-API-04 | **Pass** | `domSync` 断言贯穿 URL/交互/API 用例：`data-scene-id/scene-index/t/playing/speed/reduced` 与 `getState()` 一致（`data-t` 两位小数误差 ≤ 0.005），`html[data-reduced]` 同步；API-06 逐幕验证。 |
| AC-API-05 | **Pass** | ST-10：无 `Math.random`/`Date.now`/`new Date()`；ROB-01：暂停帧两次 `toDataURL` 完全一致、切幕再切回完全一致、重复渲染完全一致（dataURL 长 769,558，4 次全等）；说明装饰运动为 `t` 的纯函数 + 固定种子；切幕/暂停/恢复不改写已确定画面（ROB-01、INT 系列）。 |
| AC-API-06 | **Pass** | ROB-10：全程 console errors 0、未捕获异常 0；启动 10 组断言在每次加载运行且无报错；ROB-02：暂停 500 ms rAF 0 次、播放 1 s 61 次、暂停后 450 ms 0 次；结束态 rAF 独立复测 0 次/600 ms（`qa-tools/end-raf-probe.mjs`）。注：时间加速全流程结束时曾观测到 1 次已排队的一次性 rAF 回调，独立复测为 0，判定无循环残留。 |

### 12.7 健壮性与性能

| AC | 结果 | 证据 / 说明 |
|---|---|---|
| AC-ROB-01 | **Pass（动态流畅度为间接证据）** | ROB-02/ROB-07：1× 播放 1 s 内 61 次 rAF、t=1.02；ROB-03：1600×1000→1024×768→1600×1000 暂停时画布 1552×873→976×549→1552×873、幕/时间保持 7.35、无横向溢出；ROB-09：DPR2 下 3104×1746；ROB-01 帧确定性；时间加速全流程 108 s 无卡死。未做真实 108 s 逐帧录像，故“全程流畅”为代码+计数旁证。 |
| AC-ROB-02 | **Pass** | ST-09：177,125 B ≤ 300 KB；ROB-08：复制到 `%TEMP%\llm anim QA copy\copy of anim.html`（带空格路径）后 `file://` 加载并以 `?reduced=0&scene=prefill&t=5.5&paused=1` 精确进入 prefill t=5.50、canvas 正常，无相对资源。 |
| AC-ROB-03 | **Pass** | ROB-05：连按 `→`×12 / `←`×12 钳制在 output/input、不回绕、状态一致；KBD-06 长按方向键允许重复、长按 Space 忽略；INT-10 跨幕（decode 23.5→output）不跳幕；ROB-04 模拟单帧时间戳 +5 s：`dt` 上限生效，t 仅 20.12→20.58、仍在 decode 播放，无跳幕/卡死。 |

### 12.8 嵌入准备

| AC | 结果 | 证据 / 说明 |
|---|---|---|
| AC-EMB-01 | **Pass** | ST-12：单文件 6 个分区 `[A] DATA`→`[B] DRAW UTILS`→`[C] ILLUSTRATION`→`[D] SCENE RENDERERS`→`[E] CONTROLLER`→`[F] SHELL` 顺序完整、IIFE 严格模式、唯一 h1；ST-13/README §11–§12：明确本轮不接游戏、零改动游戏源码；iframe 路线（含 URL、注意事项、`postMessage` 草案、`event.source/origin` 校验）与 React 组件路线（数据/绘制/控制器迁移步骤、props、handle、测试建议、验收）；句柄 5 个方法名与未来组件 handle 一致，快照 11 字段固定，`#app` 6 个 data-* 可端到端断言。 |

**AC 汇总**：Pass **42** / Fail **2**（AC-DEL-04、AC-INT-01，均因 F-01）。

---

## 3. 科学口径与计数自洽核对（独立复算）

1. **数据层**：从 spec §7.7 提取 JSON 与 HTML `#llm-anim-data` `deepStrictEqual = true`（ST-01）。独立复算（不引用页面断言代码）：
   - 提示词 14 字符：`这张图里有什么？光从哪里来？`；11 个文本 token 拼接相等；3 处合并 T01/T05/T09 覆盖字符 1–14 连续无重无漏。
   - 4×4=16 patch，`row/col` 行优先；P_k↔I_k（位置 13+k）；`semantic` 16 项唯一。
   - 模板 2（S01=1、S02=29）；序列 29：S01 + T01–T11 + I01–I16 + S02。
   - 输出 12 token O01–O12、step 1–12、拼接 17 字符。
   - 注意力 12 行：每行权重和 = 1.00（逐行打印 `1.00`×12）、两位正小数、降序、id 唯一、目标 ⊆ 输入 29 ∪ 先前输出；语义锚点抽验通过（步 1 含 I10/I06/I14/I09；步 9 含 I06/I07/I11；步 11 含 I11/I12/I15/I16）。
   - 6×29=174；174+12×6=246；`start + 12×stepSpan = 22.5`；场景时长 10+14+16+12+18+24+14=108；39 条字幕首尾相接、覆盖 `[0,duration]`；qa 两问答案由 O01–O05 / O07–O11 拼接一致。
2. **代码/画面层**：
   - 05 幕：层激活窗、KV 填充公式与读数同源；t=5.5 → 73/174、t≥9 → 174/174（截图 + 代码）。
   - 06 幕：`getDecodeFrame(t)` 为唯一时间真相，面板/输出行/回答句/进度条/焦点列表/小地图/KV 全部读取同一 `fr`；6 个采样时刻（步 1 b、步 4 b、步 6 c、步 9 b、步 12 b、终态）读数与 expected 完全一致；自注意力圆环用于目标==查询（O02/O03/O05/O07/O09/O10/O11 对应步骤，截图见 3/4/6/12 步与 9 步），无退化弧线；焦点列表与 spec §7.5 权重逐值一致（步 1/4/6/9/12 及 reduced 步 3）。
   - 03 幕：16 个缩略图来自同一离屏 640×360 插画的 `col*160,row*90` 裁切（代码 `drawImage(art, col*160, row*90, 160, 90, ...)`），与 4×4 网格一一对应；截图缩略图语义与 P 标签匹配。
   - 04 幕：29 槽顺序与位置号 1–29、四段括线（模板 S01 1、文本 11、图像 16、模板 S02 29）、29 根嵌入条、等式 `2 模板 + 11 文本 + 16 图像 = 29 tokens` 与“一条序列 · 位置 1 → 29”。
   - 07 幕：12 输出槽/句/ID、`12 个 token → 17 个字符 → 1 句回答`、两问答卡（O01–O05 / O07–O11）、4 统计块（29 tokens / 1 次前向 / 12 步 / 246 格 KV / 输出 12 tokens·17 字）、流程链。
3. **示意声明**：10 条固定文案全部逐字存在（ST-11），页面可见位置与 README §1 均核对；03 幕注脚与管线箱副标题、05 幕通道注记、07 幕收束字幕在截图中可见。
4. **注意力/焦点引用**：数据层因果断言通过（ST-06）；画面层焦点列表/小地图/弧线目标只出现输入 29 或先前输出（截图核对步 1/3/4/6/9/12）；无未来 token。

---

## 4. 截图证据与逐张目检

### 4.1 截图生成方式

- 全部由本机 Edge 159.0.4402.55 headless + CDP（`qa-tools/qa-shots.mjs`、`qa-tools/qa-playback.mjs`、`qa-tools/qa-extra.mjs`）以确定性 URL/交互生成；正常模式 URL 一律显式 `reduced=0`，reduced 用 `reduced=1`。
- 文件一览（50 张 + 6 张局部放大）见 `qa/` 与 `qa/zoom/`；`qa/shots-manifest.json` 记录 46 张自动截图的 URL/视口/状态；`qa/playback-evidence.json`、`qa/extra-results.json` 记录 4 张追加证据截图对应状态（`default-open-frozen`、`paused0-frozen-prefill`、`fullplay-ended`、`reduced-shell-1024x1000`）。
- 逐张 `read_image` 检查项：构图/裁切、元素重叠、文字溢出、对比度、字号可读性、语义色、数值/ID 正确、示意文案、画面冲击力。

### 4.2 1600×1000 七幕中段/终态（21 张，全部目检通过）

| 文件 | 时刻 | 目检结论 |
|---|---|---|
| `s01-mid-t5.3.png` | 01 中段（reveal 0.575） | 提示词已完整打出；插画处于夜空/满月/海面/礁石阶段（灯塔尚未出现，符合 reveal 公式）；两卡与胶囊无重叠；无 beam/连线（未到节拍）。 |
| `s01-lighthouse-t6.5.png` | 01 灯塔显现（reveal 0.875） | 灯塔塔基/塔身环带/廊台/灯室/塔顶出现；“程序绘制 · 月夜灯塔”角标可见；无 beam/前景（未到 0.94 段）。 |
| `s01-end-t9.6.png` | 01 终态 | 完整插画 + 光束 + 海面落点 + 前景浪；紫/绿两条连接线汇入亮起胶囊；薄荷绿连线从说明文字深色垫底后方穿过，文字完整；角标/标签/底栏齐全。 |
| `s02-merge1-t2.9.png` | 02 合并 #1 | 字符 1–2 高亮/降透明 + 紫色括线；T01「这张」落槽；右上“BPE 合并 #1/3：「这」+「张」→「这张」”；其余槽虚线；无重叠。 |
| `s02-mid-t6.0.png` | 02 合并 #2 后 | T01/T05 就位；字符 1–2、6–7 降透明 + 括线；右上“#2/3 完成”；布局稳定。 |
| `s02-end-t12.5.png` | 02 终态 | 11 token 全亮（T01–T11 文本正确）；14 字符行含 3 对括线；统计 `14 → 3 → 11`；注脚“BPE 合并顺序为示意；真实分词器词表约 10 万级”；无溢出。 |
| `s03-mid-t4.6.png` | 03 编号中段 | 4×4 网格 P01–P16；P09 琥珀高亮；动态标签“P09 · 礁石左缘·浪花”；两管线箱与空 token 槽；注脚；无重叠。 |
| `s03-encode-t11.5.png` | 03 编码中段 | 切片分离（6 px 缝隙）；P09 薄荷绿脉冲；编码光点在 ViT 入口；“编码中：P09 → I09”；I01–I08 缩略图已填；无重叠。 |
| `s03-end-t14.5.png` | 03 终态 | 16 个图像 token（缩略图 + I01–I16）；缩略图与网格语义对应；`16 patch → 16 图像 token`、`4×4 = 16 个 patch`、真实模型注脚；管线箱“（示意：1 段代替多层）/（示意）”。 |
| `s04-mid-t5.2.png` | 04 落槽中段 | S01、T01–T11、I01–I03 已落槽；I04 带尾迹飞行；来源 chip 降透明；位置号 1–29；四段括线；无碰撞。 |
| `s04-end-t11.5.png` | 04 终态 | 29 槽全满（S01+T01–T11+I01–I16+S02）；位置号 1–29；四括线；29 根嵌入条（3 条色带连成向量条）；等式三段语义色 + `29 tokens` 琥珀下划线；副行；无重叠。 |
| `s05-mid-t5.5.png` | 05 层扫描中段 | 输入条 29 格；29 条并行通道；L3 激活（琥珀带 + 扫描线 + 标签）；KV 读数 **73/174**（L1/L2 全满 + L3 前 15 格）；“并行 · 1 次前向”徽标；无重叠。 |
| `s05-end-t17.0.png` | 05 终态 | KV **174/174** 薄荷绿、6 行 29 列全满；缓存说明；列类型图例；位置 29 琥珀框 + 预测提示；对比条两 chip（29 圆点 / 12 段，11 青 + 1 琥珀）；通道衰减；无重叠。 |
| `s06-step1-t2.10.png` | 06 步 1 b | S02 查询环；5 条弧指向 I10/I06/I14/I09/T02，权重 `.36/.26/.18/.12/.08`；焦点 5 行；小地图 P06/P09/P10/P14 亮；箱 A `输入：S02 <|assistant|>`、箱 B `打分中…`；KV 174；进度 1 段琥珀；标签盒紧邻不重叠（见 4.5 放大）。 |
| `s06-step4-t7.35.png` | 06 步 4 b | O01–O03 已生成、回答“灯塔立在”；查询 O03 圆环；目标 I13 .32 / I14 .30 / I09 .16 / O03 环 .12 / O01 .10；焦点 5 行；小地图 P09/P13/P14；KV 192；进度 3 青 + 1 琥珀；箱 B `打分中…`。 |
| `s06-step6-t11.25.png` | 06 步 6 c | generated=5、KV 204；6 目标 O01–O05 + T01；箱 B 青色实线 `预测：O06「，」`；输出第 6 槽青色实线预告（不写文本）；焦点 6 行；输入/输出权重标签上下错开不重叠（4.5 放大）。 |
| `s06-step9-t16.20.png` | 06 步 9 b | generated=8、KV 222；查询 O08 环；I06 .34 / I07 .24 / I11 .16 / T07 .14 / O07 .12；小地图 P06/P07/P11；回答“…塔顶的”。 |
| `s06-step12-t21.60.png` | 06 步 12 b | generated=11、KV 240；7 个目标（O01 .18 / O04 .16 / O07 .16 / O09 .16 / O10 .14 / O11 环 .12 / T10 .08）；焦点 7 行、末行与两行小地图标签间距正常；回答缺句号（待落位）；无重叠（4.5 放大）。 |
| `s06-end-t23.0.png` | 06 终态 | 12 槽全满、完整回答句；步 12/12；箱 A `输入：O11「夜海」`、箱 B `输出：O12「。」`；进度 12 段全青；KV **246 格**；焦点区“解码完成 · 12 步串行”；小地图无高亮；无弧/环。 |
| `s07-mid-t6.6.png` | 07 中段 | 青色回答句成句 + 12 个 ID；整句括线；`12 个 token → 17 个字符 → 1 句回答`；左卡完整、右卡淡入中（动画中间态）；O01–O05 / O07–O11 下划线；无重叠。 |
| `s07-end-t13.5.png` | 07 终态 | 回答句 + IDs + 括线；两张问答卡（问题/答案/ID 行正确）；4 统计块 `29 tokens / 1 次前向 / 12 步 / 246 格 KV` + 副读数；流程链；底栏示意声明。 |

### 4.3 1024×768 关键幕（8 张 + 1 张首屏证据 + 1 张 reduced 壳）

| 文件 | 目检结论 |
|---|---|
| `s01-end-1024x768.png` | 文字卡/图像框不重叠；提示词完整；连线和胶囊正常；字幕完整；分幕按钮在 768 折线处被截一半（F-04）。 |
| `s02-end-1024x768.png` | 14 字符、11 token、统计条、注脚完整；小字（注脚 11 px 物理）可读但偏小；无溢出。 |
| `s03-end-1024x768.png` | 4×4 网格、管线箱、16 token、注脚完整；`I01–I16` 可辨；字幕两行仍在 84 px 内。 |
| `s04-end-1024x768.png` | 29 槽（36×72）ID 可读；嵌入条、等式、副行完整；无重叠。 |
| `s05-end-1024x768.png` | 输入条、6 层、KV 面板、174/174、对比条、tip 完整；无重叠。 |
| `s06-step6-1024x768.png` | 输入行 29 槽、输出行、权重标签、右面板均不重叠；权重与 ID 偏小但可辨；字幕两行正常。 |
| `s06-end-1024x768.png` | 终态完整，无裁切；字幕两行 84 px。 |
| `s07-end-1024x768.png` | 回答句、两卡、4 统计块、流程链完整；可读。 |
| `viewport-1024x768-fold.png` | 折线在 768：分幕按钮底部被截、控件在首屏外（F-04）；无横向滚动。 |
| `shell-normal-1024x1000.png` | 完整页面壳：舞台、两行字幕、7 分幕、5 控件、时间读数全可见；无重叠/溢出。 |
| `reduced-shell-1024x1000.png`（补充） | reduced 完整壳：播放禁用、提示可见、控件无重叠、无横向溢出；`controls` 子项无碰撞（extra-results）。 |

### 4.4 reduced-motion（5 张 + 1 张交互态）

| 文件 | 目检结论 |
|---|---|
| `reduced-input-end-1600.png` | `?reduced=1` 第 1 幕 t=10 终态静帧；底栏进度线满格青色；无扫描线；示意文案齐全。 |
| `reduced-decode-t575-1600.png` | `?reduced=1&scene=decode&t=5.75` 第 3 步 b 静态帧：4 条弧/环满显（`.30/.28/.26/.16`）、焦点 4 行、KV 186、回答“灯塔立”、进度 2 青 + 第 3 段琥珀；证明显式 t 渲染静态帧。 |
| `reduced-decode-end-1600.png` | `?reduced=1&scene=decode` → t=24 终态：12 槽/完整回答/246/无弧线；进度满格青。 |
| `reduced-output-end-1600.png` | `?reduced=1&scene=output` → 07 终态静帧；进度青；无异常。 |
| `reduced-shell-1600x1320.png` | reduced 完整壳：播放按钮禁用（变暗）、`减弱动态：仅手动分幕` 提示可见、上一幕禁用；分幕/控件正常；无重叠。 |
| `reduced-tab-output-1600x1320.png`（交互） | reduced 下点击“07 输出”Tab → 直接显示 07 终态（t=14）；当前 Tab 高亮；下一步禁用；提示仍在。 |

### 4.5 页面壳、首屏与交互态（12 张）

| 文件 | 目检结论 |
|---|---|
| `viewport-1600x1000-fold.png` | 1600×1000 首屏：舞台完整，字幕条被折线从文字中间截断，分幕/控件不可见（F-04）。 |
| `shell-normal-1600x1320.png` | 正常模式完整壳：字幕、7 分幕、播放/上一幕（禁用）/下一幕/重播/速度 ×1/时间读数；布局干净无重叠。 |
| `shell-normal-fullpage.png` | 1600×1182 全页截图；内容同完整壳，无缺失。 |
| `int-paused-decode-1600x1320.png` | 实交互：播放 0.45 s 后再次点击暂停，停在 decode 11.7 s（步 6 d）；按钮“播放”；“204 → 209 格”为 d 子拍动画中间值（说明见 §1 其他说明）。 |
| `int-switched-prefill-1600x1320.png` | 实交互：暂停时点击“05 预填充”Tab → prefill t=0 暂停，舞台为空白首帧（F-03）；标题/字幕/Tab/按钮状态正确。 |
| `int-last-scene-ended-1600x1320.png` | 实交互：output 从 13.5 播放到 14.0 自动停止；按钮“重播”、下一幕禁用、时间 14.0/14.0；终态完整。 |
| `int-speed2-playing-1600x1320.png` | 实交互：速度切到 ×2 并播放中（decode 步 7、KV 210、时间 12.8、按钮“暂停”）；画面正确。 |
| `int-focus-visible-1600x1320.png` | 实交互：Tab×8 焦点落在 `#btn-play`，可见琥珀 2px 外轮廓（offset 2px）；按钮文案“播放”。 |
| `int-focus-tab-1600x1320.png` | 实交互：Tab×5 焦点落在“05 预填充”Tab，琥珀 2px 外轮廓；当前幕“06 解码”仍由 aria-current 边框标识。 |
| `default-open-frozen-1600x1320.png`（F-01 证据） | 无参数打开本机（no-preference）1.5 s 后：t=0.00、按钮“暂停”、舞台空白首帧、字幕为第 1 幕首条。 |
| `paused0-frozen-prefill-1600x1320.png`（F-01 证据） | `?reduced=0&scene=prefill&paused=0` 1.5 s 后仍 t=0.00、按钮“暂停”、空白首帧。 |
| `fullplay-ended-1600x1320.png`（全流程证据） | 时间加速 108 s 全流程结束态：output 14.0/14.0、按钮“重播”、下一幕禁用、终态画面完整。 |

### 4.6 局部放大核对（6 张）

| 文件 | 结论 |
|---|---|
| `zoom/corridor-step1.png` | 步 1 五个权重标签 `.08/.26/.12/.36/.18` 盒间最小约 3 px（I09/I10），无重叠、数字清晰。 |
| `zoom/corridor-step4.png` | 步 4 `.10/.12/.16/.32/.30` 无重叠；自注意力 O03 圆环与 `.12` 清晰。 |
| `zoom/corridor-step6.png` | 步 6 输入标签 `.10`（T01）在上、输出标签 `.24` 在下，垂直错开无重叠；`.24/.20/.18/.16/.12` 同排间距充足。 |
| `zoom/corridor-step12.png` | 步 12 `.08`（T10）与输出排 `.18/.16/.16/.16/.14/.12` 无重叠；圆环 O11 与 `.12` 清晰。 |
| `zoom/oid-1024.png` | 06 输出槽 ID 显示为“001/002…012”，字母 O 与数字 0 在现字体中形态几乎一致（F-05）。 |
| `zoom/oid-s07.png` | 07 句下 ID 同样呈“001…012”观感（F-05）；句子/括线正常。 |

---

## 5. 功能、交互、无障碍、URL、句柄、健壮性验证汇总

### 5.1 自动化结果总览（`qa/qa-suite-results.json`、`qa/static-qa-results.json`）

| 套件 | 结果 | 说明 |
|---|---|---|
| `static-qa.mjs`（ST-01…ST-18） | **18/18 Pass** | 规范 JSON 深比较、独立数据不变式、零外链/无随机 API、固定示意文案、骨架/分区、README 12 章、文档无未决标记、plan 任务/模板、git 状态、44 条 AC 清单、README URL 检查。 |
| `qa-suite.mjs`（URL/RED/INT/KBD/API/A11Y/ROB 共 60 项） | **57 Pass / 3 Fail** | 失败：URL-03（`paused=0` 不推进）、URL-04（`?reduced=0` 不推进）、URL-11（无参数默认不推进）——均为 F-01。其余 URL、reduced、交互、键盘、句柄、ARIA、对比度、确定性、rAF、缩放、性能、复制加载、DPR2、console/网络全部通过。 |
| `qa-playback.mjs` | 证据脚本 | A/B/C/D 复现 F-01；E 时间加速全流程 7 幕顺序正确、108 s 总时长比例正确、终态 `playing=false`/“重播”。 |
| `qa-extra.mjs` | 全部符合预期 | 1024 下 39 条字幕 caption-bar 恒 84 px/≤2 行/0 裁切；真实鼠标点击“下一幕”与“预填充”Tab 生效；reduced 1024 壳无溢出/无控件重叠；首屏折叠度量（F-04）。 |
| `qa-live.mjs` | 全部符合预期 | 字幕只在节拍边界更新（跨节拍 1 次 mutation、节拍内 0 次）；标题/摘要播放中 0 次重写；`data-t` 每帧更新；媒体查询 `no-preference→reduce→no-preference` 行为符合 §9.2（切 reduce 暂停/禁用/提示/transition 0s；切回保持暂停不自动播放）。 |
| 补充探针 `cdp-mm-probe.mjs`、`end-raf-probe.mjs` | 证据 | 本机无参数 `matchMedia reduce=false`；结束态 0 rAF/600 ms；`glyph-probe.mjs` 证明 O/0 字宽相同、像素略有差异（F-05 依据）。 |

### 5.2 关键交互用例结果（摘要）

- 初始/URL：`?reduced=0&scene=decode&t=7.35&paused=1` → decode 7.35 暂停、`data-t=7.35`、title `06 · 自回归解码`、caption 第 4 步、canvas aria `第 6 幕 自回归解码 示意画面`；非法 scene/负 t → input 0；t=999 → 24.00；`scene=7` → output；大小写不敏感；`t=abc` → 0；仅 `t=5` → input 5 暂停；仅 `paused=1` → input 0 暂停。**（F-01：`?reduced=0`、`paused=0`、无参数不推进。）**
- 暂停/恢复：暂停态点击播放 0.5 s 后 t 从 7.35→7.83，按钮“暂停”；再点暂停后 0.45 s 内 t 不变，按钮“播放”；aria 同步。
- 上/下一幕：暂停时切到 output t=0、next 禁用、aria-current 更新；播放中切幕保持播放且时间推进；跨幕（decode 23.5→output）不跳幕；幕末（decode 24）点击播放进入 output t=0 播放。
- 重播/结束：任意幕点击重播回 input 播放；output 13.8→14.0 自动停、按钮“重播”、再点从 input 重播；结束态 rAF 0。
- 分幕：暂停点击 Tab → t=0 暂停（F-03 的空白首帧）；播放中点击 Tab → t≈0 继续播放；reduced → 终态静帧。
- 速度：`1→1.5→2→0.5→1` 循环，文案/aria/data-speed 同步；×2 播放 0.6 s 推进约 1.23 s（约 2×）。
- 键盘：Space（body/按钮/分幕按钮）、←/→、R、修饰键、repeat、输入框聚焦、边界均已实测（KBD-01…10）。
- 句柄：`Object.freeze`、5 方法 + version；`goTo` 支持 id/数字/暂停/clamp/默认 t=0；12 组非法入参全部 `RangeError` 且状态不变；`getState` 11 字段冻结深拷贝；reduced 下 `play()` 空操作、`goTo` 可用；只有 `window.__LLM_ANIM__` 一个全局（内部名称均未泄漏）。
- 无障碍：ARIA/摘要/字幕/原生按钮/aria-current/focus-visible/对比度/唯一 h1/非颜色冗余编码均通过。
- 健壮性：暂停帧确定性（4 次 dataURL 相同）；暂停 0 rAF、播放 61 rAF/s、暂停后 0 rAF；1600→1024→1600 保持幕/时间、canvas 尺寸同步、无横向溢出；模拟 +5 s 帧跳变被 `dt` 上限吸收；连按方向键 12 次钳制不回绕；复制到含空格路径可运行；DPR2 清晰；全程 console error/异常 0、远程请求 0。
- 复制 file:// 加载：`%TEMP%\llm anim QA copy\copy of anim.html?reduced=0&scene=prefill&t=5.5&paused=1` 正常到 prefill 5.50。

---

## 6. 首屏可见性判断（Captain 关注点 3 专答）

- **结论：是，需要纵向滚动**；在 `1600×1000` 与 `1024×768` 下完整页面壳（字幕 + 分幕 + 控件）不能一屏看全。
- `1600×1000`：页面高 1182；字幕条 970–1054（被视口下沿从文字中间截断）；分幕 1066–1102；控件 1112–1150 → 下滚约 150 px 才能操作分幕/控件；首屏可见舞台、顶栏与半行字幕。
- `1024×768`：页面高 858；字幕完整 646–730；分幕 742–778（底部 10 px 被截）；控件 788–826 → 下滚约 90 px 才能看到完整分幕与控件。
- **影响**：不影响功能与可用性（无横向溢出；键盘快捷键与自动播放不依赖滚动；滚动后真实鼠标点击有效；README §10 已登记 1600×1000 截图裁切），但**影响首次直接打开/演示**：默认窗口下看不到控件，1600×1000 的字幕半截观感像故障；若演示者不熟悉快捷键、又未下滚，会误判没有分幕/暂停功能。
- **建议**：见 F-04（高度自适应舞台/压缩壳高/明确滚动提示三选一，建议 P1 在 polish 处理；或由 Captain 明确接受现状并在 README 写明演示窗口要求）。

---

## 7. 优点

1. **科学与数据严谨**：规范 JSON 与 spec 深比较逐值一致；独立复算全部等式通过；06 幕唯一时间函数让输出行/回答句/步读数/进度/KV/弧线/焦点列表严格同步；负例/因果约束全部满足；示意声明覆盖顶栏、底栏、01 角标、03 注脚/箱体、05 通道注记、07 字幕与 README。
2. **视觉完成度高**：深空硅基语言统一（暗场、等宽字、微网格、幽灵幕号、星尘、扫描线、L 形角标、细引导线）；程序化月夜灯塔插画完整且与 16 patch 语义吻合；29 槽合流、6 层并行波前 + KV 逐行点亮、解码走廊弧/环 + 权重标签 + 焦点/小地图的视觉叙事清晰，冲击力足；终态信息完整。
3. **交互与无障碍扎实**：原生按钮、完整 aria-label/aria-current/live/sr-only、focus-visible 统一；键盘语义与边界处理细致（不双重触发、修饰键、repeat、输入框）；字幕只在节拍切换写入（已用 MutationObserver 证实）；reduced 行为与媒体查询监听正确；CSS 变量/对比度全部达标。
4. **自动化契约友好**：`data-*` 与快照全同步、`window.__LLM_ANIM__` 冻结且方法语义完整、非法入参 `RangeError`、URL 优先级与 clamp 精确、`#llm-anim-data` 与内部断言便于回归。
5. **确定性与健壮性**：零随机/墙钟 API；暂停帧 dataURL 完全一致；暂停/结束无 rAF 循环；`dt` 上限防后台跳幕；缩放重绘保持状态；单文件 177 KB 复制即用、零外链零请求。
6. **文档与嵌入准备**：README 12 章+两路线+接口草案+已知限制完整；单文件六分区清晰；句柄方法名与未来组件 handle 对齐，便于后续接入游戏。

---

## 8. 可选打磨建议（按优先级）

- **P0（必须，修复 F-01）**：启动即播放时启动 rAF 循环 + `play()` 防御性补启；按 §1 回归清单验证；复测无参数（no-preference）与 `?reduced=0` / `paused=0`、首次点击/空格即暂停、`__LLM_ANIM__.play()` 有效、reduced 不受影响。
- **P1（文档，F-02）**：按 QA 实测改写 README/task-2 的环境默认 reduce 说明；与 t4 的 reduced 行为变更保持同步；示例统一注明“是否 reduced 以 `data-reduced` 为准”。
- **P1（首屏，F-04）**：视口高度 ≤ 约 1050 px 时限制舞台高度/压缩壳高，使 1600×1000 字幕完整可见、分幕与控件可及；1024×768 令分幕与控件进入首屏；或明确接受并在 README 写明演示窗口要求 + 添加滚动提示。需回归：16:9、无横向溢出、字幕 84 px 稳定、1024/1600 截图。
- **P2（暂停体验，F-03）**：暂停时切幕/方向键的空白首帧提示或自动播放（与 t4 的 reduced 播放覆盖入口一起设计，需同步文档与测试）。
- **P2（可读性，F-05）**：输出 ID 的 O/0 区分（字体或排版微调）；可在 README 注明“字母 O”。
- **P2（可选）**：reduced 下禁用/说明速度按钮；06 权重标签同排最小间距从 ~3 px 提到 ≥6 px；`int-paused` 的 `204 → 209 格` 中间读数可在 README 说明；设计方把 13 处适配回写 spec。
- **P3（可选）**：给正常模式 `output` 终态与 `int-last-scene-ended` 的进度线颜色保持统一（当前按 spec：正常模式琥珀、reduced 满格青——无需改，仅提示勿误判）。

---

## 9. QA 局限与说明

1. **动态观感**：未做屏幕录像；动画节奏/流畅度由源码节拍审阅 + 多个确定性时刻帧 + rAF 计数（60–62 次/秒）+ 时间加速全流程播放（108 s 内容 19 s 走完，7 幕按比例推进、无错误）综合判定。
2. **系统媒体查询现状**：QA 时本机 Edge headless 报告 `prefers-reduced-motion: reduce = false`（与 t2 报告相反）。因此“系统 reduce 时无参数 → 静帧”未能以真实系统开关复测，但 `?reduced=1` 全套行为、媒体查询模拟切换（`no-preference→reduce→no-preference`）均已验证；系统 reduce 为 true 时的无参数路径按代码与 URL-11 分支逻辑等价于 `?reduced=1`（`parseQuery` 中 `sysReduced` 为 true 且无显式 reduced 时 `reduced=true`、t=第 1 幕时长、playing=false）。
3. **AC-API-02 覆盖盲区**：在模拟系统 reduce=true 的条件下反向验证 `?reduced=0` 覆盖系统偏好及“URL 显式 reduced 时不监听媒体查询”未单独执行；代码路径简单明确，建议 t4 补一条自动化。
4. **坐标适配**：按 Captain 决议以“元素齐全/无重叠/数值正确/语义可读”为准；13 处适配已对照 README §9.1 核对一致，未按旧坐标逐值判错。
5. **边界与外部环境**：未测试 Firefox/Safari/真实触摸设备/1024 px 以下手机布局（规格非目标）；未验证真实 108 s 实时观看的体感流畅度；性能数据来自 headless 环境。
6. **未修改被验文件**：QA 仅新增 `.superpowers/sdd/llm-multimodal-animation/` 下报告、`qa/`、`qa-tools/`；`standalone/` 与 docs/spec/plan 未变（`git status` 仍仅三个未跟踪交付项）。

---

## 10. 证据索引与复现命令

### 10.1 文件索引

- 报告：`.superpowers/sdd/llm-multimodal-animation/task-3-report.md`（本文件）
- 截图：`.superpowers/sdd/llm-multimodal-animation/qa/*.png`（50 张，含 46 张自动截图 + 4 张补充证据）、`qa/zoom/*.png`（6 张放大）
- 结果数据：
  - `qa/static-qa-results.json`（18 项静态/数据检查）
  - `qa/qa-suite-results.json`（60 项 CDP 检查 + console/异常/网络统计）
  - `qa/shots-manifest.json`（46 张截图 URL/视口/状态）
  - `qa/playback-evidence.json`（F-01 证据 + 108 s 全流程时间线 + 结束时 rAF）
  - `qa/extra-results.json`（1024 字幕稳定性/真实点击/reduced 1024 壳/折叠度量）
  - `qa/live-results.json`（live-region 更新纪律 + 媒体查询监听）
- 脚本（一次性，仅位于 `qa-tools/`，未入库）：`static-qa.mjs`、`qa-suite.mjs`、`qa-shots.mjs`、`qa-playback.mjs`、`qa-extra.mjs`、`qa-live.mjs`、`cdp-probe.mjs`、`cdp-kbd-probe.mjs`、`cdp-mm-probe.mjs`、`end-raf-probe.mjs`、`glyph-probe.mjs`

### 10.2 复现命令（PowerShell，仓库根目录）

```powershell
# 1) 静态与数据检查（期望 TOTAL 18/18 passed）
node .superpowers\sdd\llm-multimodal-animation\qa-tools\static-qa.mjs

# 2) 功能/无障碍/URL/句柄/健壮性套件（期望 57/60，失败仅 URL-03/04/11；修复 F-01 后应为 60/60）
node .superpowers\sdd\llm-multimodal-animation\qa-tools\qa-suite.mjs

# 3) 截图（46 张，写入 qa/）
node .superpowers\sdd\llm-multimodal-animation\qa-tools\qa-shots.mjs

# 4) F-01 证据 + 108s 时间加速全流程（约 20-30s）
node .superpowers\sdd\llm-multimodal-animation\qa-tools\qa-playback.mjs

# 5) 1024 布局/字幕稳定性/真实鼠标点击/折叠度量 + reduced 1024 壳
node .superpowers\sdd\llm-multimodal-animation\qa-tools\qa-extra.mjs

# 6) live-region 更新纪律 + 媒体查询监听
node .superpowers\sdd\llm-multimodal-animation\qa-tools\qa-live.mjs

# 7) 环境/字形探针
node .superpowers\sdd\llm-multimodal-animation\qa-tools\cdp-mm-probe.mjs
node .superpowers\sdd\llm-multimodal-animation\qa-tools\end-raf-probe.mjs
node .superpowers\sdd\llm-multimodal-animation\qa-tools\glyph-probe.mjs
```

### 10.3 F-01 最小复现（供 polish 修复前确认）

```powershell
$edge = 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'
$uri  = ([System.Uri](Resolve-Path 'standalone\llm-process-animation.html').Path).AbsoluteUri
# 正常模式 URL 显式带 reduced=0；打开后等待 2 秒再读 DOM/画面：
& $edge --headless=new --disable-gpu --no-first-run --user-data-dir="$env:TEMP\edge-qa-f01" `
  --window-size=1600,1320 --virtual-time-budget=2500 --dump-dom "${uri}?reduced=0" 2>$null |
  Select-String -Pattern 'data-t="[^"]+"|data-playing="[^"]+"'
# 期望（修复后）：data-playing="true" 且 data-t 明显 > 0（2.5s 预算下约 2.xx）
# 现状：data-playing="true" 且 data-t="0.00"（除非用真实时间；--dump-dom 的 virtual-time-budget 对 rAF 时钟行为见上方 CDP 脚本结果）
```

> 注：因 `--dump-dom` 的虚拟时间与 rAF 交互在修复前后可能不同，**最终回归以 `qa-suite.mjs` 的 URL-03/04/11 与 `qa-playback.mjs` 为准**（使用真实 `setTimeout` 等待 + CDP 真实时间采样，已实测可稳定区分修复前后）。

---

**报告结束。** 本任务（QA 完整执行并留下可执行报告）完成；缺陷修复由后续 polish 任务负责。优先级：**F-01（blocker）→ F-02/F-04（P1）→ F-03/F-05（P2）**。
