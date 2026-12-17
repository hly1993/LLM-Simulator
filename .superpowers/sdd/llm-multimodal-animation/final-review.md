# Task 5 报告：设计终验（对照规格签核与发布结论）

- 任务：t5 `[final-review]` 设计终验：对照规格签核并给出发布结论
- 执行人：motion-designer（视觉动效设计与终验；attempt 1，attempt_id `77c338fc-4161-47a0-85ba-74806c6fc629`）
- 日期：2026-12-16
- 复核对象：`standalone/llm-process-animation.html`（185,214 bytes）、`standalone/README.md`（60,219 bytes）、`docs/superpowers/specs/2026-12-16-llm-multimodal-animation-design.md`（已按 Captain 授权回写，见 §10）、`task-3-report.md`、`task-4-report.md`、`docs/superpowers/plans/2026-12-16-llm-multimodal-animation.md`
- t5 独立证据目录：`.superpowers/sdd/llm-multimodal-animation/final/`（`review-evidence.json` + 新截图/放大图/iframe 冒烟图）
- **最终发布结论：PASS WITH MINOR**（50/50 条 AC 通过；t3 的 blocker F-01 与 F-02～F-05 全部关闭；无 blocker、无 major；剩余 4 项 minor 为观感/工具提示类，不影响功能、科学口径或验收，见 §12）
- t6 交叉说明：截至本报告定稿，`task-6-report.md` 尚未产出（`qa-final/` 目录已出现，说明 qa-verifier 正在独立复验）；按 Captain 指示，本报告不等待、不阻塞，结论完全基于 t5 独立重截与 CDP 证据。若 t6 后续发现新 blocker，由 Captain 整合处理。

---

## 1. 总体评价

- **科学口径与数据**：`#llm-anim-data` 与 spec §7.7 在回写后再次深比较为 `true`；14 字符 → 3 次合并 → 11 文本 token、4×4=16 patch ↔ 16 图像 token、2+11+16=29、6×29=174、12 步解码每步 +6 格 KV → 246、输出 12 token / 17 字、注意力 12 行权重和均 1.00 且全满足因果，页面读数、字幕、时间函数与数据一致。示意声明（顶栏、每幕底栏、01 角标、03 注脚、05 箱体/通道注记、07 字幕、README）齐全。
- **视觉与叙事**：“深空硅基”暗场质感成立：等宽字、细网格、扫描线、星尘粒子、光晕与幽灵幕号层次清晰；7 幕按“输入 → 分词 → 切块编码 → 合流 → 预填充 → 解码 → 还原”推进，BPE 合并、4×4 切片缩略图、29 槽合流与嵌入条、6 层并行波前与 KV 逐行填充、注意力走廊弧/自注意力圆环/逐 token 增长、输出句成形与复盘都一眼可读且节奏完整。月夜灯塔插画（星点、满月+月晕、海面波纹与倒影、礁石、塔基/塔身/灯室/塔顶、琥珀光束与海面落点、浪花）与 16 个 patch 语义一一对应。
- **交互与无障碍**：F-01 修复后初始自动播放真实推进（no-preference 无参数 1.1s 后 `t≈1.37`、rAF 67 次），首次点击/首次空格即暂停；reduced 初始尊重偏好（无自动播放、无 rAF、手动分幕终态），`#btn-play` 作为“播放动效”显式 opt-in 入口工作正确且不可被程序化 `play()`/body Space 绕过；暂停起点提示、7 个 `data-*` 状态属性、ARIA 摘要与 live 区域、键盘 Space/Enter/←/→/R、焦点样式均符合修订后的规格。
- **视口与工程**：1600×1000 与 1024×768 整壳一屏（`scrollHeight = innerHeight`、12 按钮全在视口内、`scrollY=0` 真实点击有效、39 条字幕恒 74/70px 最多 2 行无裁切）；1600×1320 保留 1552×873 大屏舞台；1024×700 优雅退化无横向溢出。单文件零外链、零远程请求、零 console error/未捕获异常；`file://`、含空格路径复制、iframe `file://` 嵌入均实测可用；未改动任何游戏源码。
- **嵌入准备**：README 12 章节 + 附录完整；iframe 路线已在 `file://` 临时父页实测加载并正确渲染；组件抽取路线给出数据/绘制/控制器/壳迁移步骤、React props/handle（含 `optIn`）与测试建议；调试句柄方法名与未来 handle 一致，本轮不接游戏、不改源码。

---

## 2. 复核方法与独立证据

1. **文档与实现审阅**：通读 spec/plan、task-3、task-4、README 全文，审阅 HTML 中 `[B]` 输出 ID 辅助、`[E]` 控制器（`init/play/optIn/setReduced/navTo/frame`）与 `[F]` 壳（`drawPauseHint/fitShellToViewport/updateShell/render/事件/调试句柄`）。
2. **独立静态与数据检查**（t5 自写命令）：
   - 外链/非确定性 API 扫描 0 命中；HTML 体积 185,214 bytes（≤ 307,200）；`standalone/` 仅 HTML 与 README；README/HTML 未决标记扫描 0 命中；README 13 个 `##` 标题（12 章 + 附录 A）；无“本机默认 reduce=true”绝对句（仅历史观测与条件式说明）。
   - 自写 Node 脚本将 `#llm-anim-data` 与 spec §7.7 键排序后深比较：`true`；计数 14/11/16/16/29/12/12/7，总时长 108；注意力 12 行权重和均 1.00；输出句 17 字符。
   - `git status --short` 仅 3 项未跟踪：design spec、plan、`standalone/`；`git diff --stat` 对 `src/ server/ shared/ package.json package-lock.json index.html vite.config.ts tests/ dist/` 为空。
3. **t5 独立 CDP 套件**（临时脚本 `$env:TEMP\llm-t5-review.mjs`，未入库；结果 `final/review-evidence.json`）：真实 Edge headless + CDP，`Emulation.setEmulatedMedia` 模拟 `no-preference`/`reduce`，`Emulation.setDeviceMetricsOverride` 覆盖 7 种视口，`Input.dispatchMouseEvent`/`Input.dispatchKeyEvent` 真实点击与按键，包装 `requestAnimationFrame` 计数。**92/92 PASS，0 console error，0 未捕获异常，0 个 http(s)/ws 远程请求**。关键子项见 §4–§8。
4. **独立重截**：Edge CLI（`?reduced=0` 显式正常模式）截 25 张 1600×1000（f-01…f-25）、10 张 1024×768 / 1600×1320（f-30…f-39）、2 张 2×（3200×2000）放大源图与 5 张裁切放大图；CDP 实时截 11 张交互帧（`shot-01`…`shot-11`，含自动播放、reduced 初始/opt-in 后、暂停起点、整壳 1600/1024/1320、reduced 1024）；另 `iframe-embed-smoke.png`。逐张用 `read_image` 审阅（见 §6、§12）。
5. **专项冒烟**：`file://` iframe 嵌入（临时父页）、含空格临时路径复制加载（`?reduced=0&scene=prefill&t=5.5&paused=1` → `prefill t=5.50 reduced=false`）、Edge `--force-prefers-reduced-motion` 无参数打开（`reduced=true, input t=10.00, playing=false, 按钮 播放动效`）。

---

## 3. t3 QA Findings 关闭核验（F-01…F-05）

| ID | 原严重度 | t3 摘要 | t5 独立复核证据 | 结论 |
|---|---|---|---|---|
| F-01 | blocker | 初始自动播放标记 `playing=true` 但未启动 rAF，`t` 冻结、首次点击/空格反而暂停、`play()` 无效 | no-preference 无参数打开 1.1s 后 `t=1.3667, playing=true, rAF=67`；`?reduced=0` 1.0s 后 `t>0.55`；`?reduced=0&scene=prefill&paused=0` 0.8s 后 `t>0.4`；首次真实点击 → `playing=false`（`t=1.3833` 冻结）；首次 body Space → 暂停；`?reduced=0&scene=decode&t=23.8&paused=0` 0.65s 后跨入 `output t≈0.4` 不跳幕；6 个幕边界自动跨幕全部通过；`play()` 补启后重复调用 500ms 推进 0.25–0.85（单循环）；末幕结束 `t=14, playing=false`、按钮“重播”、随后 420ms rAF=0；点击“重播”回到 `input` 播放 | **已关闭** |
| F-02 | minor（文档） | README/task-2 称“本机默认 reduce=true”，与 QA 实测不符 | README §2/§7/§8/§10/附录 A 全部条件式（初始模式以运行时 `matchMedia`/`data-reduced` 为准；自动化显式 `reduced=0/1`）；无绝对断言；历史观测与 t2 结论被明确标注为历史/已被修订；本机默认实测 no-preference，`--force-prefers-reduced-motion` 与 CDP 模拟 reduce 均进入 reduced 初始 | **已关闭** |
| F-03 | minor（UX） | 暂停中切幕/方向键落 `t=0` 空白首帧 | `?reduced=0&scene=decode&paused=1`（`data-pause-hint=true`，截图 `f-20`/`shot-05` 胶囊提示位于 (800,556) 不遮挡）；`input` 暂停起点同样显示（`f-21`）；播放后、暂停在 `t>0`、`?reduced=1&scene=decode&t=0` 均 `false`；暂停中点击 `下一幕` → `fuse t=0, playing=false, data-pause-hint=true`；1024×768 截图 `f-37` 提示清晰可读；状态机未变 | **已关闭** |
| F-04 | minor（首屏） | 1600×1000 页面高 1182 字幕被折线截断、控件需下滚；1024×768 需下滚约 90px | 1600×1000：`scrollH=1000, scrollW=1600, scrollY=0`，舞台 1328×747（16:9），字幕 74px 1 行无溢出，12 按钮全在视口（最大 bottom 983.6），真实点击 `下一幕` 生效且 `scrollY=0`；1024×768：`scrollH=768, scrollW=1024`，舞台 987×555，字幕 70px，12 按钮 bottom ≤ 754，真实点击 `下一幕` 与分幕 `预填充` 生效且 `scrollY=0`；39 条字幕在 1024×768 高度恒 70px、最多 2 行、溢出 0、页面高恒 768；1600×1320 舞台 1552×873；1920×1080 舞台 1470×827 一屏；1024×700 舞台 900×506、页面高 717、无横向溢出；1600×1000 ↔ 1024×768 往返保持 `decode t=7.35`；新截图 f-02/f-30/f-31/f-32/f-33/f-34/f-36/f-37/f-38/f-39 与 `shot-07/08/09` 均无裁切/重叠 | **已关闭** |
| F-05 | minor（可读性） | 画布 `O01` 与 `001` 难辨 | 画布统一 `O·01`–`O·12`：输出行 12 槽、焦点列表输出目标、箱 A/B、07 句下 12 ID 与问答卡第 3 行；2× 放大裁切 `zoom-decode-output/focus/boxes`、`zoom-output-sentence/cards` 中 `O·01` 与 `0` 清晰可辨、全部一致、无溢出；数据块与 spec §7.7 深比较仍 `true`，`#scene-summary`、字幕、句柄数据仍 `O01`–`O12` | **已关闭** |

- **关于旧 QA 套件 RED-01**：`qa-tools/qa-suite.mjs` 中要求 reduced 下 `#btn-play` 禁用/旧提示文案的断言，已被 Captain 2026-12-16 的 reduced 显式 opt-in 决议取代；t4 副本 59/60 的唯一失败属于旧断言失效，t5 已按新行为独立验证（§4），**不构成缺陷或回归**；待 t6 更新断言后复核。

---

## 4. Captain 决议逐项复核

### 4.1 F-01 自动播放与时钟

| 检查 | t5 结果 |
|---|---|
| 模拟 no-preference，无参数打开 | `t=1.3667, playing=true, reduced=false, rAF=67`；按钮“暂停” |
| 模拟 reduce，无参数打开 | `input t=10, playing=false, reduced=true`；450ms 内 rAF=0 |
| `?reduced=0`（在模拟 reduce 下） | 覆盖系统偏好：`reduced=false, playing=true, t>0.45` |
| `?reduced=0&scene=prefill&paused=0` | `prefill t≈0.8, playing=true` |
| 首次真实点击 `#btn-play`（自动播放中） | `playing=false`，`t` 冻结在 1.38；非“先暂停再点才播” |
| 首次 body Space（新开自动播放） | 直接暂停，`t` 冻结；再次 Space 恢复播放 |
| `window.__LLM_ANIM__.play()`（暂停状态） | 补启并推进；播放中重复调用 500ms 推进 0.25–0.85（无第二循环） |
| 跨幕 | decode `t=23.8` 播放 0.65s 后进入 `output t≈0.4` 播放；6 个幕边界逐一自动跨幕通过 |
| 结束态 | `output t=14, playing=false`，按钮“重播”；随后 420ms rAF=0；点击“重播”→ `input` 播放 |

### 4.2 reduced 显式 opt-in

| 场景 | 初始 | 用户激活 `#btn-play` 后 |
|---|---|---|
| 模拟 reduce 无参数 | `input t=10` 静帧、`playing=false`、rAF=0、按钮 `播放动效` 可用、aria `播放动效（覆盖减弱动态偏好）`、提示 `减弱动态：手动分幕 · 可点播放动效` | 真实点击 → `reduced=false, data-reduced=false, html data-reduced=false`、`playing=true`、`tokenize t≈0.5`、按钮“暂停”、提示隐藏；再点击正常暂停/恢复 |
| `?reduced=1&scene=decode` | `decode t=24` 静帧、按钮“播放动效” | 点击 → `output` 播放（幕末非末幕进下一幕 `t=0`）；聚焦按钮 Space → 同样 opt-in 成功 |
| `?reduced=1&scene=output` | `output t=14` 静帧 | 点击 → `input` 播放（末幕按重播）；聚焦按钮 Enter → 同样 opt-in 成功 |
| `?reduced=1&scene=decode&t=5` | `decode t=5` 静态帧 | 点击 → 从 5 继续播放（0.35s 后 `t>5.15`） |
| reduced 下手动分幕/上一幕/下一幕/重播 | 各幕终态静帧、reduced 保持、按钮仍“播放动效” | 不退出 reduced |
| `window.__LLM_ANIM__.play()`（reduced） | 返回原状态：`reduced=true, playing=false, t=10`，rAF 仍 0 | — |
| body 全局 Space（reduced） | no-op：状态与 rAF 不变 | — |
| 刷新 | 再次无参数打开恢复 `reduced=true, input t=10, playing=false`（不持久化） | — |
| 媒体查询 no-preference→reduce | 正在播放 0.7s 后被暂停、`reduced=true`、按钮“播放动效”、提示可见 | 点击 → `reduced=false, playing=true` 继续播放 |
| `?reduced=0`（模拟系统 reduce） | `reduced=false` 自动播放；`?reduced=0&scene=input&paused=1` 正常模式暂停 `t=0` 且 `data-pause-hint=true` | — |
| `?reduced=1&scene=decode&t=5.75` | 静态第 3 步 b 子拍（4 条弧/环满显、generated=2、KV=186、回答“灯塔立”），420ms 内 rAF=0 | — |
| 句柄不含 `optIn` | `window.__LLM_ANIM__` 仅 `version/goTo/play/pause/setSpeed/getState` 且冻结 | — |

### 4.3 F-03 暂停在起点提示

- 正常暂停 `t=0`（decode / input）→ `data-pause-hint=true` 且截图可见胶囊提示；播放后 → `false`；暂停在 `t=5` → `false`；reduced `t=0` → `false`；暂停中 `下一幕` 落 `fuse t=0` → `true`；`?paused=0` 自动播放 → `false`。提示位置 (800,556) 在 1600×1000 与 1024×768 均不遮挡任何内容（`f-20`、`f-21`、`f-37`、`shot-05`）。

### 4.4 F-04 视口适配

见 §3 F-04 与 §2 证据；额外复核：`fitShellToViewport()` 计算使用固定 1680 上限、`#app` 与舞台同宽居中；`ResizeObserver` 仅重绘、`window.resize` 重算适配；缩放往返保持 `decode t=7.35`（舞台宽 987↔1328）；1024×768 reduced 初始整壳一屏且“播放动效”可点（`shot-11`/`f-38`）。

### 4.5 F-05 输出 ID 显示

见 §3 F-05；放大核对：06 输出槽 12 个 `O·01`–`O·12`、焦点列表 `O·01「灯塔」`、`O·03「在」`、`O·11「夜海」`、箱 A `输入：O·03「在」`/`O·05「上」`/终态 `O·11「夜海」`、箱 B `预测：O·06「，」`/终态 `输出：O·12「。」`、07 句下 12 个 `O·01`–`O·12` 与问答卡 `O·01 灯塔 · … · O·05 上` / `O·07 塔顶 · … · O·11 夜海`；均清晰、不溢出。

### 4.6 F-02 文档环境说明

README 条件式说明完整且与运行时一致；无“本机默认 reduce=true”绝对句；reduced 默认/opt-in 与自动化提示（`reduced=0`/`reduced=1`）完整；`?reduced=1` 动作示例与实现一致；历史观测与 t2 结论已标注。

---

## 5. 新旧截图对比结论

| 维度 | t3 QA 旧截图 | t5 独立新截图 | 结论 |
|---|---|---|---|
| 1600×1000 首屏（F-04） | 页面高 1182，字幕条被视口底边截断、分幕/控件在首屏外 | `f-14`/`shot-07`：舞台 1328×747 + 字幕 74px + 7 分幕 + 5 控件 + 时间读数全部在 1000px 内，无裁切 | 已修复且观感更完整 |
| 1024×768（F-04） | 页面高 858，需下滚约 90px | `f-30`…`f-38`、`shot-08`：页面高 768，舞台 987×555，字幕最多 2 行不溢出，按钮全可见 | 已修复 |
| 大屏 1600×1320 | 旧布局 1552×873 | `f-39`：保持 1552×873 满宽舞台，12 按钮可见 | 无回归 |
| 初始自动播放（F-01） | 空白首帧/`t=0.00` 冻结、按钮显示“暂停” | `shot-01`：1.1s 后 input 播放中（提示词已打出、星尘/插画推进）；`shot-03`：opt-in 后 tokenize 播放中 | 已修复 |
| reduced（Captain 变更） | 旧 QA 为“播放禁用/仅手动分幕” | `shot-02`/`f-22`/`f-38`：终态静帧 + 进度线青色满格 + 按钮「播放动效」可点 + 提示「减弱动态：手动分幕 · 可点播放动效」；`shot-03`：opt-in 后进入 02 幕播放 | 已按新决议实现 |
| 暂停起点（F-03） | 空白舞台仅 chrome，易误判故障 | `shot-05`/`f-20`/`f-21`/`f-37`：胶囊提示居中偏下、不遮挡 | 已修复 |
| 输出 ID（F-05） | `O01` 与 `001` 难辨 | `zoom-decode-output/focus/boxes`、`zoom-output-sentence/cards`：`O·01` 清晰可辨 | 已修复 |
| 7 幕内容终态 | 旧布局下 13 处几何适配 | 新布局下 7 幕关键帧全部逐张目检：元素齐全、无重叠、读数正确（详见 §6） | 无回归 |

- **截图工具注意（M-01）**：t5 用 Edge CLI `--screenshot --virtual-time-budget` 重截时，个别帧（`f-08`、`f-09`、`f-12`、`f-18`、`f-22` 等 CLI 图）出现「01 输入」仍带琥珀边框的假象（初始 HTML 的 `aria-current` 经 0.15s CSS 过渡切换，虚拟时间截图偶发冻结在过渡中间）。t5 用 CDP 实时探测与 `Page.captureScreenshot` 复核：`?reduced=0&scene=fuse&t=11.5&paused=1` 与 `?reduced=0&scene=decode&t=0.8&paused=1` 的每个 tab `aria-current` 仅 1 个且计算样式仅当前 tab 为琥珀；`diag-tabs-live-fuse.png`、`diag-tabs-live-intro.png` 显示正确单高亮；`shot-07-shell-1600x1000.png`（CDP 实时 capture）与 CLI `f-14` 的 SHA-256 完全一致（`e35d08b5…`）。因此该假象只存在于部分 CLI 虚拟时间截图，不是运行时缺陷；建议 QA/后续截图优先用 CDP 实时截图，或先断言 `aria-current` 唯一性。

---

## 6. 7 幕逐幕视觉与科学口径审阅（基于新截图逐张 `read_image`）

| 幕 | 审阅截图 | 结论 |
|---|---|---|
| 01 输入 | `f-01`（中段 5.3s）、`f-02`（终态 9.6s）、`f-31`/`shot-06`（1024 / 暂停起点）、`shot-02`/`f-25`（reduced 终态） | 文字卡逐字打完、插画分段显现（光束、满月、倒影、礁石、灯塔、浪花齐全）；两连接线、胶囊亮起；说明文字垫底不被连线干扰；提示词与 14 字符说明正确 |
| 02 分词 | `f-03`（合并 #2 完成 6.0s）、`f-04`（终态 12.5s） | 14 字符行、3 处合并括号与降透明、T01–T11 全部 ID 与 token、统计 `14 → 3 → 11`、示意说明；右上动态步骤标签与节拍一致 |
| 03 切块与视觉编码 | `f-05`（编号 P09@4.6s）、`f-06`（编码 P09→I09@11.5s）、`f-07`（终态 14.5s）、`f-32`（1024） | 4×4 网格与 P01–P16 标签语义对应画面（P06 灯室、P10 塔身、P14 塔基、P04 满月、P07/P08 光束、P11 光斑等）；ViT 与投影箱、连线、16 个带切片缩略图的 I01–I16；注脚完整 |
| 04 合流 | `f-08`（飞入中 5.2s）、`f-09`（终态 11.5s） | 29 槽顺序 S01+T01–T11+I01–I16+S02、位置号 1–29、四段分组括线、29 个嵌入条、等式 `2 模板 + 11 文本 + 16 图像 = 29 tokens` 与下划线、来源 chip 降透明；无重叠 |
| 05 预填充 | `f-10`（5.5s）、`f-11`（终态 17.0s）、`f-33`（1024）、`f-10` 放大 | `t=5.5` 读数 `KV 73 / 174` 且 L1–L2 全满 + L3 前 15 格，与 `t_fill` 公式一致；L3 激活高亮与波前；终态 `174 / 174` 薄荷绿、缓存说明、列类型图例与辅助注记、对比条两 chip、位置 29 高亮与预测提示；无重叠（说明文字被通道线穿过的观感见 M-02） |
| 06 解码 | `f-12`（准备态 0.8s）、`f-13`（步 1 b）、`f-14`/`shot-07`（步 4 b，1600/1320）、`f-15`/`f-34`（步 6 c，1600/1024）、`f-16`（步 12 b）、`f-17`/`f-22`/`f-35`/`f-38`（终态 1600/1024/reduced）、`f-23`（reduced t=5）、`f-24`（reduced t=5.75） | 步 1：S02 环 + 5 弧指向 I10/I06/I14/I09/T02、焦点列表与权重条、小地图 P06/P09/P10/P14 亮起、KV 174；步 4：generated=3、KV 192、query O03 圆环、回答“灯塔立在”；步 6：generated=5、KV 204、箱 B `预测：O·06「，」`、6 目标；步 12：generated=11、KV 240、7 目标（含 O·11 圆环）、回答缺句号；终态：12 槽全满、完整回答句、`步 12 / 12`、KV 246 格、进度全青、焦点列表替换为“解码完成 · 12 步串行”、无弧线；准备态与 reduced `t=5`（第 3 步 a 起点、KV 186）、`t=5.75`（4 条弧/环满显）均与 §6.6 时间函数一致；弧线全部走两行之间走廊、不遮 ID；数据 ID 与画布 `O·01` 一致映射 |
| 07 输出 | `f-18`（6.6s）、`f-19`（终态 13.5s）、`f-36`（1024）、`zoom-output-sentence/cards` | 12 token 拼成完整 17 字回答句、12 个 `O·01`–`O·12` 标签、括线与 `12 个 token → 17 个字符 → 1 句回答`、两张问答卡（左 O01–O05、右 O07–O11 下划线）、四统计块（29 tokens / 1 次前向 / 12 步 / 246 格 KV）、流程链、示意字幕；1024 下完整可读 |

---

## 7. 数据自洽核验（t5 独立复算）

| 项 | 结果 |
|---|---|
| 规范 JSON 与实现深比较 | `true`（t5 自写脚本，回写 spec 前后各验证一次） |
| E1 14 字符 − 3 合并 = 11 文本 token（T01 这张、T05 什么、T09 哪里） | 通过；字符覆盖 1..14 无重复 |
| E2 4×4=16 patch ↔ I01–I16 位置 13–28 | 通过；row/col 行优先 |
| E3 2 模板 + 11 文本 + 16 图像 = 29（S01 位置 1、S02 位置 29） | 通过；`sequence` 长度 29 |
| E4 6 层 × 29 = 174；`t=5.5` 画面读数 73/174 与公式一致 | 通过 |
| E5/E7 12 步 × 1 token；每步 +6 格 KV；终态 246 格 | 通过；画面终态 `246 格`；步 4/6/12 的 KV 192/204/240 与 `174+6×generated` 一致 |
| E6/E8 第 s 步历史 29+(s−1)；12 行目标均属输入 29 或 `O01..O_{s−1}` | 通过；无未来 token；自注意力目标画圆环 |
| E9 每步权重和 1.00（精度 0.01，降序） | 12 行全部通过 |
| 输出句 12 token 拼接 = `灯塔立在礁石上，塔顶的光扫过夜海。`（17 字） | 通过；07 画面与数据一致 |
| 7 幕时长 10/14/16/12/18/24/14 = 108 | 通过；6 个幕边界自动跨幕均通过 |
| 示意声明 | 顶栏徽标、每幕底栏、01 角标、03 注脚、05 箱体/通道注记、07 字幕与 README 全部存在且逐字一致 |

---

## 8. 交互 / 无障碍 / reduced / 视口 / 零外链 / file:// 复核

- **句柄与 URL**：冻结句柄仅 5 方法 + `version`；`goTo` 数字/ID 均可、非法幕/非法 t/非法速度均抛 `RangeError`；`getState` 深拷贝/冻结（修改返回值不影响内部）；`?reduced=0&scene=nope&t=-5&paused=1` → `input t=0` 暂停；`?scene=decode&t=999` → `t=24.00`；`data-*` 7 属性（含 `data-pause-hint`）与状态一致。
- **键盘**：body Space 切换播放/暂停（暂停后恢复），焦点按钮原生激活不双重触发，ArrowRight 切幕，R 重播，修饰键不拦截（代码审阅 + CDP 真实按键）；reduced 下聚焦 `#btn-play` 的 Space 与 Enter 均触发 opt-in；body Space 为 no-op。
- **ARIA**：canvas `role="img"` + 随幕 `aria-label` + `aria-describedby` 关联 `#scene-summary`/`#caption-text`；切幕摘要更新（如 fuse → `第 4 幕` 开头）；`aria-current="step"` 仅当前分幕（CDP 计算样式核验）；`#caption-text` 仅在幕/节拍切换时更新；`#reduced-hint` 文案与显示条件正确。
- **reduced**：初始不自动播放、无 rAF、扫描线/粒子/光束/星点静止（截图对比 reduced 与正常模式画面：reduced 终态进度线青色、无扫描线）；CSS 过渡通过 `html[data-reduced="true"]` 与媒体查询关闭，opt-in 后 `html[data-reduced="false"]` 恢复；不显示暂停起点提示。
- **零外链 / file:// / 复制**：静态扫描 0 命中；CDP 网络域 0 个 http(s)/ws 请求；`file://` 直接加载；复制 HTML 到 `$env:TEMP\llm anim t5 copy\copy of anim.html` 后 `?reduced=0&scene=prefill&t=5.5&paused=1` 加载成功（`prefill t=5.50 reduced=false`）；`iframe` `file://` 嵌入冒烟通过（`iframe-embed-smoke.png`，iframe 内页面壳自动适配 16:9 并正常显示第 6 幕 7.35s 画面与控件）。
- **无 console error / 未捕获异常**：CDP 套件全程监听 Runtime/Log，0 条错误、0 个异常。

---

## 9. README 与嵌入路线评价

- **README 完备性**：13 个 `##`（12 章 + 附录 A），截图/证据索引、自测命令、环境条件式说明、按钮四态表、暂停起点提示、reduced 初始与 opt-in、URL 示例表（正常模式示例显式 `reduced=0`）、`window.__LLM_ANIM__` 与 7 个 `data-*`、实现结构、§9.1 适配记录（含 t4 新增行）、已知限制（含旧截图说明、d 子拍 KV 中间值、更矮视口滚动 px）、不接游戏声明、两条嵌入路线与接口一致性全部与代码/规格一致；无未决标记。
- **路线 A（iframe）可执行性**：README 示例使用 `?reduced=0&scene=input&paused=1`；t5 实测 `file://` 父页 iframe 引用 `?reduced=0&scene=decode&t=7.35&paused=1` 可加载并渲染完整壳（`iframe-embed-smoke.png`），无需服务器；注意事项覆盖焦点按键、自动播放与静帧参数、opt-in 与父页面强制 `reduced=0`、未来 `postMessage`（含 `optIn` 命令与来源校验）。
- **路线 B（抽组件）可执行性**：迁移数据/绘制/控制器/React 包装四步明确；`createController` 已含 `optIn/selectScene/setReduced/destroy`（README/规格一致）；props 与 handle（含 `startTime`、`onReducedChange`、`optIn`）、`showChrome` 下需提供等价 opt-in 入口、样式隔离与 Vitest 测试建议完整；`fitShellToViewport`/`drawPauseHint`/`outId/outDisplay` 迁移点已列出。本轮未接游戏，`src/server/shared/package.json/tests` 无改动（git 证据）。

---

## 10. Spec 回写记录（t5 执行，Captain 授权）

> 原则：规范 JSON（§7.7）与 7 幕科学口径（§3、§6 节拍/文案/读数、§7.1–§7.6 数据值）零改动；既有 AC 编号稳定，修订受影响 AC 并新增 6 条；历史设计基线保留在正文，最终以附录 A 与就地修订为准。

| 位置 | 变更 |
|---|---|
| 文档头 | 状态改为“已定稿；实现修订已回写（附录 A）”，新增修订记录（t1→t2→t4→t5）与不变项声明 |
| §5.2 画布与缩放 | 新增“视口自适应整壳（附录 A.3）”要点（`fitShellToViewport`、紧凑媒体查询、大屏/矮屏策略、DPR 监听） |
| §5.3 页面壳 | 字幕行高/最小高度按紧凑样式与实际（74/70px、最多 2 行）更新 |
| §5.4 | 标题与内容改为最终视口适配规范：1600×1000 与 1024×768 整壳一屏，含 t5 实测表（1600×1320、1920×1080、1024×700 等）与缩放保持状态 |
| §6 前言与 §6.1/6.5/6.6/6.7 | 前言声明坐标以附录 A.5 为准；01/05/06/07 加实现注记（文字垫底、波前 y=274、KV 图例、06 输入行与标签/列表/小地图/权重间隙/KV 副读/输出 ID、07 输出 ID 显示）；弧线走廊公式输入行锚点按 `x_i=106+39(i−1)+18` |
| §7.4 | 输出 token 表下新增显示约定（数据 `O01`–`O12` 不变，仅画布显示 `O·01`–`O·12`） |
| §8.2 / 8.2.1 / 8.2.2 | 按钮表更新为四态（含 reduced「播放动效」opt-in 与提示文案/速度说明）；新增“暂停在起点提示”与“reduced 显式 opt-in”两小节 |
| §8.3 | Space 行更新 reduced 行为（聚焦 `#btn-play` 原生激活 opt-in，body Space no-op）；新增 Enter 行；R 行补 reduced 语义 |
| §8.4 | `reduced` 参数改为“只决定初始模式”；初始化步骤 3/4 补充 rAF 启动、opt-in、不持久化；示例表新增 `?reduced=0`、`?reduced=1` 行 |
| §8.5 | `play()` 行更新（补启单循环、reduced no-op、不得绕过偏好）；补版本与“句柄不含 optIn”说明 |
| §8.6 | 新增 `data-pause-hint` 行；说明 `data-reduced` 随 opt-in 变 false、`#btn-play[data-mode]` 四态 |
| §9.1 | 控制按钮（不禁用、播放动效、提示文案）、非颜色冗余（`O·01`、暂停提示与 `data-pause-hint`）更新 |
| §9.2 | 重写为“初始 reduced 行为 + 显式 opt-in”规范（含媒体查询切换、no-op 入口、不持久化） |
| §10.1 / 10.4 | 文件骨架注释补 `outId/outDisplay`、`setReduced/optIn`、`init/play` 补启、`fitShellToViewport/drawPauseHint`、7 个 `data-*` 与启动顺序；体积注明约 185 KB |
| §11.2 / 11.3 / 11.4 | iframe 示例改带 `reduced=0`、补自动播放/opt-in/焦点/实测注意；`postMessage` 草案加 `optIn`；组件迁移补 `optIn/fitShellToViewport/drawPauseHint/outId` 与 props/handle；README 章节清单更新为 12 章 + 附录及新增内容 |
| §12 AC | 修订 12 条（AC-DEL-05、AC-VIS-05、AC-INT-01/02/03/04/06、AC-A11Y-03、AC-API-02/03/04、AC-ROB-01）；新增 6 条（AC-DEL-07、AC-VIS-08、AC-INT-07/08/09、AC-A11Y-06）；共 50 条（DEL 7、SCI 10、VIS 8、INT 9、A11Y 6、API 6、ROB 3、EMB 1） |
| §13 | 决策记录新增 5 行（reduced opt-in、暂停起点提示、视口适配、输出 ID、几何适配）；风险 3 更新为实测 74/70px；新增风险 6（截图工具假象 M-01） |
| 附录 A（新增） | A.1 修订清单与依据；A.2 reduced opt-in 规范（含按钮四态表、禁止绕过、不持久化、媒体查询、t5 证据）；A.3 F-03/F-04 与 F-01 补充（算法与实测）；A.4 F-05 显示规范与放大证据；A.5 几何/文案适配总表（替代正文冲突坐标）；A.6 F-02 环境说明修订；A.7 AC 修订对照与最终 50 条计数；A.8 回写后自洽复验 |

- 回写后复验：AC 提取 50 条（DEL 7 / SCI 10 / VIS 8 / INT 9 / A11Y 6 / API 6 / ROB 3 / EMB 1）；spec 与实现深度 JSON 比较仍为 `true`；spec 未决标记扫描 0 命中；spec 物理行数 1426。

---

## 11. 最终 AC 逐条结论（50 条）

> 原有 44 条编号保持不变（其中 12 条按 t4 决议修订后判定），新增 6 条续编；全部基于 t5 独立证据判定。

### 11.1 交付与约束（7）

- [x] **AC-DEL-01** Pass — `standalone/` 仅 `llm-process-animation.html`（185,214 B）与 `README.md`（60,219 B）；无第三方库/构建依赖。
- [x] **AC-DEL-02** Pass — V1 扫描 0 命中；CDP 网络域 0 个 http(s)/ws 请求；`file://` 加载无外部资源。
- [x] **AC-DEL-03** Pass — `git status` 仅三处新增（spec、plan、standalone/）；受保护路径 `git diff --stat` 为空。
- [x] **AC-DEL-04** Pass — `file://` 完整播放（CDP 自动播放/跨幕/结束验证）；0 console error、0 未捕获异常。
- [x] **AC-DEL-05** Pass — README 12 章 + 附录齐全，含嵌入路线/接口草案（含 `optIn`）、已知限制、示意声明、reduced opt-in、视口表与 §9.1 适配记录。
- [x] **AC-DEL-06** Pass — spec/plan/README 与 t5 报告未决标记扫描 0 命中（t2/t3/t4 历史报告已由 t3/t4 自检确认）。
- [x] **AC-DEL-07** Pass — README 环境说明条件式，无绝对“本机默认 reduce=true”；与实测（no-preference、`--force-prefers-reduced-motion`、CDP 模拟 reduce）一致。

### 11.2 科学口径与数据自洽（10）

- [x] **AC-SCI-01** Pass — JSON 合法；`textTokens` 11、拼接等于提示词、3 处合并（T01/T05/T09）覆盖 14 字符。
- [x] **AC-SCI-02** Pass — `patches` 16 行优先、row/col 正确、`semantic` 不重复；`imageTokens` 16 与之一一对应且位置 13–28。
- [x] **AC-SCI-03** Pass — 模板 2 项（S01 位置 1、S02 位置 29）；`sequence` 29 且顺序正确。
- [x] **AC-SCI-04** Pass — `outputTokens` 12 项步号 1–12、拼接 17 字输出句。
- [x] **AC-SCI-05** Pass — `attention` 12 行权重和均 1.00（误差 < 1e-9）、两位小数、降序、无重复；query/target 规则一致。
- [x] **AC-SCI-06** Pass — 目标均属已存在 token（无未来 token）；自身目标在 06 画面中为圆环（`f-14` O·03、`f-16` O·11、`f-24` O·02；`f-13` 第 1 步无自身目标）。
- [x] **AC-SCI-07** Pass — 6×29=174；层窗 `[3+(i−1),4+(i−1))`；`f-10`（t=5.5）读数 73/174 且填充格一致；`f-11`（t=17.0）`174 / 174`。
- [x] **AC-SCI-08** Pass — 12 步、步长 1.75s、起点 1.5s；步 1/4/6/9/12 画面 generated、KV、query、预测与公式一致；终态 KV 246。
- [x] **AC-SCI-09** Pass — 示意声明逐字出现在顶栏、每幕底栏、01 角标、03 注脚、05 箱体/通道注记、07 字幕与 README，并写明真实模型 14/16px 小块与更大层数/维度。
- [x] **AC-SCI-10** Pass — 7 幕顺序/主题正确；05 幕 29 条并行通道 + 1 次前向对比条，06 幕 12 步逐 token 串行节奏形成清晰对比。

### 11.3 视觉与美术（8）

- [x] **AC-VIS-01** Pass — 语义色与规格一致（#060910 / #d7e3f4 / #a98bfa / #7ce38b / #f5a43c / #46d6e4），无串用；token 类型另由 ID 前缀区分。
- [x] **AC-VIS-02** Pass — 深空硅基气质成立：暗场、等宽字、细网格、扫描线、粒子、光晕、幽灵幕号、角标；无白色卡片/廉价渐变/玻璃拟态/emoji/图标库；非通用仪表盘。
- [x] **AC-VIS-03** Pass — 画布逻辑 1600×900；1600×1000 舞台 1328×747、1024×768 舞台 987×555、1600×1320 舞台 1552×873，均 16:9 等比；DPR 适配（t4 记录 DPR2 canvas=frame×2，代码 `resolution` 监听复核）。
- [x] **AC-VIS-04** Pass — 月夜灯塔程序绘制元素齐全（星点、满月月晕、海面波纹倒影、礁石、塔基/塔身/灯室/塔顶、琥珀光束与海面落点、浪花）；与 P01–P16 语义对应（`f-02`、`f-05`–`f-07`、`f-32`）。
- [x] **AC-VIS-05** Pass — 按附录 A.5 布局，逐张目检 7 幕关键帧无重叠/裁切/文字溢出；弧线在走廊带、权重标签垫底、安全区完整。
- [x] **AC-VIS-06** Pass — 每幕入场/关键动作/保持节拍完整，终态稳定；缓动与光效服务信息；细节（幽灵幕号、角标、引导线、进度线）形成电影感。
- [x] **AC-VIS-07** Pass — 关键动作明显且好看：BPE 合并、4×4 切片与编码流水、29 槽飞入与嵌入条、6 层并行波前与 KV 逐行填充、注意力弧/圆环与逐 token 增长、输出句成形与复盘（`f-01`–`f-19`）。
- [x] **AC-VIS-08** Pass — 画布输出 ID 统一 `O·01`–`O·12`（06 输出槽/焦点列表/箱 A/B；07 句下与问答卡）；放大图清晰可辨、不溢出；数据/ARIA/字幕仍 `O01`–`O12`，JSON 深比较 `true`（`zoom-*`、`f-14`–`f-19`）。

### 11.4 交互与键盘（9）

- [x] **AC-INT-01** Pass — no-preference 无参数自动播放 1.1s 后 `t≈1.37`；`?reduced=0`、`paused=0` 推进；结束态 `output t=14, playing=false`、按钮“重播”，420ms 内 rAF=0。
- [x] **AC-INT-02** Pass — 控件全部可用；首/末幕 prev/next 禁用；`#btn-play` 四态（播放/暂停/重播/播放动效）与切幕/重播规则符合 §8.2。
- [x] **AC-INT-03** Pass — Space/Enter/←/→/R 行为符合 §8.3；焦点按钮原生激活不双重触发；reduced 下聚焦按钮 Space/Enter 触发 opt-in，body Space no-op。
- [x] **AC-INT-04** Pass — 切幕/重播：正常模式目标幕 t=0 保持播放态；reduced 目标幕 t=duration 暂停且不退出 reduced（CDP 手动分幕/next/prev/replay 验证）。
- [x] **AC-INT-05** Pass — 代码全局 `:focus-visible` 2px 琥珀轮廓 + 2px offset；DOM 顺序 tabs→play→prev→next→replay→speed（结构审阅）。
- [x] **AC-INT-06** Pass — 1024×768：页面高 768、宽 1024，12 按钮 bottom ≤ 754，真实点击 `下一幕`/分幕 `预填充` 生效且 `scrollY=0`；字幕 70px 恒定、39 条最多 2 行无溢出（CDP 遍历全部字幕）；无重叠。
- [x] **AC-INT-07** Pass — F-01：默认/`?reduced=0`/`paused=0` 自动推进；首次点击/首次 Space 即暂停；`play()` 补启单循环；6 个幕边界自动跨幕；结束停止无 rAF 残留（§4.1）。
- [x] **AC-INT-08** Pass — F-03：正常暂停 `t=0` 显示提示且 `data-pause-hint=true`；播放、`t>0`、reduced `t=0` 均 false；提示不遮挡（`f-20`/`f-21`/`f-37`/`shot-05`）。
- [x] **AC-INT-09** Pass — F-04：1600×1000 / 1024×768 / 1600×1320 / 1920×1080 / 1024×700 全量实测符合 §5.4 表；缩放往返保持 `decode t=7.35`；README 视口表一致（§3、§4.4）。

### 11.5 无障碍与 reduced-motion（6）

- [x] **AC-A11Y-01** Pass — canvas `role="img"`、随幕 `aria-label`（含“第 N 幕 标题 示意画面”）、`aria-describedby="scene-summary caption-text"`；`#scene-summary` 切幕更新为 §7.6 摘要；`<canvas>` 内含降级文本。
- [x] **AC-A11Y-02** Pass — 全部控件原生 `<button type="button">` 且有中文 `aria-label`；分幕 `aria-current="step"` 唯一；字幕 `aria-live="polite" aria-atomic="true"` 仅节拍切换更新；`#app` 7 个 `data-*` 同步。
- [x] **AC-A11Y-03** Pass — reduced 初始：无自动播放、无 rAF、手动分幕终态、显式 t 静态帧、装饰静止、CSS 过渡关闭；`#btn-play` 不禁用，文案「播放动效」、提示「减弱动态：手动分幕 · 可点播放动效」（`shot-02`、`f-22`、`f-23`、`f-24`、`f-38`）。
- [x] **AC-A11Y-04** Pass — 色板对比度符合 §9.3；t5 截图目检说明文字可读、未用极弱色承载必读信息。
- [x] **AC-A11Y-05** Pass — `lang="zh-CN"`；唯一 `h1` 为 `#scene-title`；token 类型/当前步/完成状态由 ID 前缀、描边、文字读数与颜色共同编码。
- [x] **AC-A11Y-06** Pass — 仅 `#btn-play` 真实激活（点击/触屏/聚焦 Space/Enter）触发 opt-in；`data-reduced=false`、html 同步、从当前幕/时间播放（decode 幕末→output、output 末幕→input、t=5 续播）；`play()`/body Space no-op；刷新恢复；媒体查询切换；不写 URL/不持久化（§4.2）。

### 11.6 URL、调试句柄与自动化（6）

- [x] **AC-API-01** Pass — `?reduced=0&scene=decode&t=7.35&paused=1` → `data-t="7.35"` 暂停；`scene=nope&t=-5` → input t=0；`t=999` → t=24.00；正常 `?scene=x` 无 t → t=0 暂停；reduced 无 t → t=duration。
- [x] **AC-API-02** Pass — `?reduced=1` 初始减弱动态；`?reduced=0` 覆盖模拟系统 reduce 并自动播放；缺省跟随媒体查询（no-preference/reduce 模拟两路均验证）；reduced+显式 t 静态帧；opt-in 见 AC-A11Y-06。
- [x] **AC-API-03** Pass — 冻结句柄仅 5 方法 + `version`；`goTo` id/1–7 均可用并暂停；未知幕/`t=NaN`/`speed=3` 抛 `RangeError`；`getState` 冻结/深拷贝且字段固定；reduced 下 `play()` no-op；正常 `play()` 可补启单循环；无 `optIn`。
- [x] **AC-API-04** Pass — `#app` 的 `data-scene-id / data-scene-index / data-t / data-playing / data-speed / data-reduced / data-pause-hint` 实测与状态一致（如 clamp 后 `decode,6,24.00,false,1,false,false`）。
- [x] **AC-API-05** Pass — 无 `Math.random`/墙钟 API（静态扫描 0 命中）；相同 URL 两次 CLI 截图 SHA-256 一致（`f-14`=CDP `shot-07`=`e35d08b5…`）；暂停帧不随时间变化（CDP 250ms 冻结校验）。
- [x] **AC-API-06** Pass — 0 console error/未捕获异常；启动断言通过；结束态与 reduced 状态下 rAF 计数 0。

### 11.7 健壮性与性能（3）

- [x] **AC-ROB-01** Pass — 1× 播放流畅（t4 与 t5 rAF 采样正常）；1600×1000 ↔ 1024×768 往返保持 `decode t=7.35`、舞台 987↔1328；DPR 监听代码复核；`f-39` 大屏舞台正常。
- [x] **AC-ROB-02** Pass — 185,214 bytes（≤ 300 KB）；复制到含空格临时路径可运行并正确渲染。
- [x] **AC-ROB-03** Pass — 代码审阅 `advance()` 循环消耗剩余时间、`dt` 上限 0.1s、`rafId` 单循环守卫；CDP 跨幕/暂停恢复/6 边界/结束态测试通过（快速连按/后台恢复由 t3/t4 套件与实现逻辑共同保障）。

### 11.8 嵌入准备（1）

- [x] **AC-EMB-01** Pass — README 明确本轮不接游戏；两条路线可执行（iframe `file://` 冒烟通过；组件迁移步骤/props/handle/测试建议完整）；单文件分层与句柄方法名同未来 handle 一致；`git diff` 证明未改游戏源码。

**汇总：50 / 50 Pass。**

---

## 12. 剩余 minor（不影响发布，建议后续可选打磨）

| ID | 严重度 | 描述 | 证据 | 建议（不阻塞发布） |
|---|---|---|---|---|
| M-01 | minor（工具/截图） | 部分 Edge CLI `--screenshot --virtual-time-budget` 截图会冻结初始 tab 过渡，使「01 输入」与当前分幕同时出现琥珀边框；实时会话与 CDP 截图正确（`aria-current` 唯一、计算样式仅当前 tab 高亮） | 对比 `f-09`（CLI，双高亮假象）与 `diag-tabs-live-fuse.png`/`shot-07`（CDP 正确）；`f-14` 与 CDP `shot-07` 哈希一致 | QA/后续截图使用 CDP 实时 `Page.captureScreenshot`，或在 CLI 截图前校验 `aria-current` 唯一性；长期可在实现中移除 `.scene-tab` 过渡或让首屏不依赖初始 `aria-current`（本轮不改实现） |
| M-02 | minor（观感） | 05 幕说明文字 `29 条并行通道 · 一次前向穿过 6 层（示意）` 被 29 条竖直通道线从字形背后穿过，1600 下仍可读、1024 下略显杂 | `diag-prefill-label.png`（`f-10` 局部） | 后续可选：给说明文字加深色底垫，或将通道线起点下移到标签基线以下 |
| M-03 | minor（观感） | 06 幕第 12 步焦点列表 7 行占满时，末行 `T10「来」` 与下方 `图像记忆 · 16 patch` 标签间距很小（仅约 2–4 CSS px，无重叠） | `f-16`、`diag-step12-panel.png` | 后续可选：把列表行距略减至 32 或下移小地图标签 6px，或仅第 12 步把行距压缩 2px |
| M-04 | minor（证据卫生） | 历史 `qa/`、`shots/` 截图与 `task-2-report.md` 含有旧 reduced 禁用态/旧布局/旧环境结论（“本机默认 reduce=true”）；当前交付以 `polish/`、`final/`、README 与附录 A 为准 | task-4 报告 §4/§10、README §10.10、spec 附录 A.6 | 由 qa-verifier（t6）更新断言并补充新证据；历史报告保留作为审计轨迹，无需改旧文件 |

- 说明：1024×768 画布内部分 18px 逻辑字在 0.617× 下约 11px 物理像素，属“示意动画”在紧凑视口下的已知最小可读边界；关键内容（标题、token 文本、ID、读数、字幕）经截图目检可读，README §10 已列为已知限制，不计为缺陷。

---

## 13. 复核命令与证据索引

### 13.1 关键命令（PowerShell，仓库根目录）

```powershell
# 1) 静态扫描（外链/非确定性 API）与体积
Select-String -Path 'standalone\llm-process-animation.html' -Pattern 'https?://|<link\b|@import|@font-face|fetch\(|XMLHttpRequest|WebSocket|EventSource|new Image\(|Math\.random|Date\.now|new Date\(|\bsrc\s*=|<img\b|<video\b|<audio\b|<iframe\b' -AllMatches
(Get-Item 'standalone\llm-process-animation.html').Length   # 185214

# 2) 规范 JSON 与 spec §7.7 深比较 + 计数 + 注意力权重和（t5 自写脚本，临时目录）
node "$env:TEMP\t5-data-check.cjs"
#   输出：json deep equal: true；counts 14/11/16/16/29/12/12/7/108；attention sums ok: true；17 字符输出句

# 3) 独立 CDP 套件（t5 自写，临时脚本 + 临时 profile）
#   启动 Edge --headless=new --remote-debugging-port=9445 --remote-allow-origins=* 后：
node "$env:TEMP\llm-t5-review.mjs" 9445 "<file:///.../llm-process-animation.html>" "<.../final/review-evidence.json>"
#   输出：TOTAL 92, PASS 92, FAIL 0

# 4) 确定性截图与放大源图
#   Edge CLI：?reduced=0&scene=<id>&t=<秒>&paused=1，--window-size=1600,1000 与 1024,768，--virtual-time-budget=1600
#   2× 源图：追加 --force-device-scale-factor=2（3200×2000），再用 System.Drawing 裁切

# 5) 系统级 reduced（无参数）
#   Edge CLI：--force-prefers-reduced-motion 打开无参数 URL → data-reduced="true"、data-t="10.00"、data-playing="false"、按钮「播放动效」

# 6) 范围核对
git status --short
git diff --stat -- src server shared package.json package-lock.json index.html vite.config.ts tests dist
```

### 13.2 证据文件

- `final/review-evidence.json`：t5 独立 CDP 套件 92 项结果（含 F-01、reduced opt-in、F-03、F-04 多视口、API 回归、网络/console/异常 0 记录）。
- `final/shot-01-f01-autoplay.png`、`shot-02-reduced-initial.png`、`shot-03-reduced-after-optin.png`、`shot-04-reduced-t575.png`、`shot-05-paused-start-decode.png`、`shot-06-paused-start-input.png`、`shot-07-shell-1600x1000.png`、`shot-08-shell-1024x768.png`、`shot-09-shell-1600x1320.png`、`shot-10-graceful-1024x700.png`、`shot-11-reduced-initial-1024x768.png`：CDP 实时交互证据截图。
- `final/f-01`…`f-25`（1600×1000 各幕中段/终态、暂停起点、reduced 初始/t=5/t=5.75、OS reduce 无参数）、`f-30`…`f-39`（1024×768 全壳与关键幕、1600×1320 大屏）、`z-decode-step6-2x.png`/`z-output-end-2x.png`（2× 源图）、`zoom-decode-output/focus/boxes.png` 与 `zoom-output-sentence/cards.png`（O·01 放大证据）、`diag-*.png`（M-01/M-02/M-03 诊断裁切）、`live-fuse-end.png`/`live-decode-intro.png`（CDP 实时校正）。
- `final/iframe-embed-smoke.png`：`file://` 临时父页 iframe 嵌入冒烟截图。
- `docs/superpowers/specs/2026-12-16-llm-multimodal-animation-design.md`：已回写的 spec（附录 A）。
- 历史证据：`task-3-report.md`、`task-4-report.md`、`polish/`（66 张 + JSON）、`qa/`（t3 历史）。

---

## 14. 签核

- **F-01（blocker）**：已关闭。
- **F-02 / F-03 / F-04 / F-05（minor）**：全部关闭。
- **Captain t4 决议（F-01、reduced 显式 opt-in、F-03、F-04、F-05、F-02）**：逐项独立复核通过（§3、§4）。
- **Spec 回写**：已完成（§10、附录 A），规范 JSON 与 7 幕科学口径未改，AC 编号稳定并扩至 50 条且全部通过。
- **嵌入路线**：可执行（iframe 实测通过；抽组件步骤/接口/测试建议完整）；未改游戏源码。
- **最终发布结论：PASS WITH MINOR**（无 blocker/major；剩余 4 项 minor 见 §12）。建议 Captain 在整合 t6 独立复验报告后正式发布；本报告结论不依赖 t6，若 t6 出现新的 blocker 证据，以 Captain 整合结论为准。

— motion-designer，2026-12-16
