# Task 1 报告：多模态推理动画的视觉分镜、科学口径与实现规格/计划

- 任务：t1 [design] 产出多模态推理动画的视觉分镜、科学口径与实现规格/计划
- 执行人：motion-designer（attempt 1，attempt_id `4fc1857b-0e22-4d39-a49f-38284c11255c`）
- 日期：2026-12-16
- 结论：设计文档与实现计划已完成并自检通过；本轮为设计任务，未改动任何游戏源码；下游实现（t2）可据此直接开工。

## 1. 交付物

| 文件 | 内容 |
|---|---|
| `docs/superpowers/specs/2026-12-16-llm-multimodal-animation-design.md` | 设计规格：意图/边界/非目标；科学口径与示意声明；7 幕逐幕分镜（时间线、1600×900 坐标、节拍、字幕、终态）；完整数据表与规范 JSON；视觉 tokens/排版/插画规范；页面壳/响应式/1024 适配；交互/键盘/无障碍/reduced-motion；URL 参数与 `window.__LLM_ANIM__`；嵌入路线；44 条 AC；决策与风险。 |
| `docs/superpowers/plans/2026-12-16-llm-multimodal-animation.md` | 实现计划：Goal/Architecture/Tech Stack/Spec/Global Constraints/Review Focus；文件清单；验证模板 V1–V3；Task 1–6（单文件骨架与控制器 → 插画+场景 01–03 → 场景 04–05 → 场景 06 → 场景 07+全局打磨 → README+CDP 冒烟+最终验证与报告），每步含 Files/Interfaces/实现要点/验证命令/预期结果。 |
| `.superpowers/sdd/llm-multimodal-animation/task-1-report.md` | 本报告：设计摘要、验证证据、最终 AC 清单、下游提示。 |

未修改：`src/`、`server/`、`shared/`、`package.json`、`index.html`、`tests/`、既有 specs/plans、`dist/`、`.env*`。

## 2. 设计摘要

### 2.1 7 幕时间线（总长 108s）

| # | id | 标题 | 时长 | 核心内容 |
|---|---|---|---|---|
| 1 | `input` | 双模态输入 | 10s | 文字提示词逐字打出；程序绘制月夜灯塔（分段显现、光束轻摆）；两模态汇入胶囊 |
| 2 | `tokenize` | 文本分词 | 14s | 14 字符 → 3 次 BPE 示意合并（这张/什么/哪里）→ 11 文本 token T01–T11 |
| 3 | `vision` | 图像切块与视觉编码 | 16s | 4×4=16 patch 行优先编号 P01–P16；切离；经 ViT+投影层示意 → 16 图像 token I01–I16（带切片缩略图） |
| 4 | `fuse` | 嵌入合流 | 12s | S01 + T01–T11 + I01–I16 + S02 飞入 29 槽；29 个嵌入条；`2+11+16=29`；终段扫描 |
| 5 | `prefill` | 预填充 | 18s | 29 条并行通道一次前向穿过 6 层；波前 1s/层；KV 网格 6×29 逐层填满 174 格；并行 vs 串行对比条；位置 29 预测提示 |
| 6 | `decode` | 自回归解码 | 24s | 12 步 × 1.75s 串行；每步 5 子拍（查询/注意/预测/落位/保持）；注意力弧/自注意力圆环走走廊带；焦点列表+4×4 图像记忆中地图；KV 174→246；回答逐 token 增长 |
| 7 | `output` | 输出还原 | 14s | 12 token 拼成回答句（17 字）；两问映射卡；4 统计块复盘；流程链；示意声明 |

### 2.2 数据口径（规范值）

- 提示词：`这张图里有什么？光从哪里来？` → 14 个字符；合并 1：字 1–2→T01「这张」，合并 2：字 6–7→T05「什么」，合并 3：字 11–12→T09「哪里」；共 T01–T11 共 11 个文本 token。
- 模板：S01 `<|user|>` 位置 1；S02 `<|assistant|>` 位置 29。
- 图像：P01–P16 行优先 4×4 ↔ I01–I16 位置 13–28；每 patch 语义与短名见 spec §7.3。
- 序列：S01, T01–T11, I01–I16, S02 = 29 tokens。
- 预填充：6 层 × 29 = 174 格；层 i 激活窗 `[3+(i−1), 4+(i−1))`；填充时刻 `t_fill(i,j)=3+(i−1)+(j−1)/29`；`t=5.5` 时应为 73/174 格（L1、L2 全满 + L3 前 15 格）。
- 解码：12 步；`s = min(12, floor((t−1.5)/1.75)+1)`；子拍 a[0,.35) b[.35,.90) c[.90,1.35) d[1.35,1.60) e[1.60,1.75)；第 s 步可注意历史 29+(s−1) 个 token；每步 +6 格 KV；终态 246 格；输出 O01–O12，拼接为 `灯塔立在礁石上，塔顶的光扫过夜海。`（17 字符）。
- 注意力：12 行、每行权重和 1.00、按权重降序、目标均满足因果（仅输入 29 个或 O01..O_{s−1}）；自身目标画圆环；弧线全部走 y∈[232,300] 走廊带。
- 示意声明固定文案 7 处（顶栏徽标、底栏、01 角标、03 注脚、05 箱体/通道注记、07 字幕、README 章节）。

### 2.3 关键定稿（消除实现歧义）

1. **数据形态**：数据放进 `<script id="llm-anim-data" type="application/json">`，主脚本解析并深冻结，启动执行 10 组 `assertInvariants`；规范 JSON 与表格在 spec §7.7 / §7.1–§7.6 逐值一致（便于机检与未来抽组件）。
2. **单文件分层**：`[A] DATA` / `[B] DRAW UTILS` / `[C] ILLUSTRATION` / `[D] SCENE RENDERERS` / `[E] CONTROLLER` / `[F] SHELL`；画面是 `(sceneId, t, reduced)` 的纯函数，不用 `Math.random`/墙钟，暂停不跑 rAF。
3. **状态可机检**：`#app` 暴露 `data-scene-id / data-scene-index(1 起) / data-t(toFixed(2)) / data-playing / data-speed / data-reduced`；`html[data-reduced]` 供 CSS 关闭过渡。
4. **URL 初始化优先级**：reduced 无 `t` 且有 `scene` → `t=duration`（完整终态帧），无参数 → 第 1 幕 `t=10`，显式 `t` → 该时刻静态帧；正常模式含任一参数默认暂停（仅 `paused=0` 播放），无参数自动播放；非法 scene 回退 input，`t` 钳制到 `[0,duration]`。
5. **reduced-motion**：不自动播放、播放按钮禁用并显示“减弱动态：仅手动分幕”、无 rAF、扫描线不画、粒子/光束/星点静止、CSS 动画过渡关闭；手动分幕到终态帧；系统偏好与 `?reduced=1` 等效，`?reduced=0` 可覆盖。
6. **调试句柄**：`window.__LLM_ANIM__ = Object.freeze({ version:'1.0.0', goTo, play, pause, setSpeed, getState })`；`goTo` 接受 id 或 1–7 并暂停；非法幕/速度抛 `RangeError`；`getState` 返回固定字段快照（`sceneId, sceneIndex, sceneNumber, sceneTitle, t, duration, playing, speed, reduced, sceneCount:7, totalDuration:108`）。
7. **嵌入路线**：本轮不接游戏；README 写清 iframe（含未来 postMessage 草案）与抽组件（迁移步骤 + React props/handle 草案）两条路线；调试句柄方法名与未来组件 handle 一致。
8. **验证可执行性**：计划给出 V1 静态/JSON 自检、V2 Edge 截图、V3 `--dump-dom` 检查、Task 6 CDP 自动化冒烟脚本（normal/reduced 两模式，存 `$env:TEMP` 不入库）；本机 Edge 已确认支持 `--force-prefers-reduced-motion`（临时 HTML 实测 matchMedia 由 false 变 true）。

## 3. 设计阶段自检证据

| 检查 | 方法 | 结果 |
|---|---|---|
| 规范 JSON 可解析与计数 | Node 解析 spec §7.7 JSON 块并逐条断言 | 通过：promptChars 14、textTokens 11、patches 16、imageTokens 16、template 2、sequence 29、outputTokens 12、attention 12、scenes 7；提示词与输出句拼接一致；3 处合并覆盖 14 字符；输出句 17 字符；qa 拼接一致 |
| 注意力表 | JSON 与 §7.5 Markdown 表双重校验 | 通过：12 行，权重和均为 1.00（误差 < 1e-9），权重两位小数、降序、目标无重复；query/target 规则正确；所有目标满足因果；§7.5 表每行提取权重数 5,5,4,5,4,6,5,4,5,5,6,7，和均为 1.00 |
| 预填充/解码等式 | JSON 校验 + 分镜公式复核 | 通过：6×29=174；174+12×6=246；12 步字幕窗与 `1.5+(s−1)×1.75` 完全吻合；总时长 10+14+16+12+18+24+14=108 |
| 未决标记扫描 | 对 spec、plan 与本报告检索英文未决缩写与中文未决类字样 | 通过：三份文档均 0 命中 |
| AC 清单 | 从 spec §12 提取 `- [ ] **AC-…**` | 44 条：DEL 6、SCI 10、VIS 7、INT 6、A11Y 5、API 6、ROB 3、EMB 1；均标注 [机检]/[人工]/[机检+人工] |
| Edge 能力 | 临时 HTML 验证 `--force-prefers-reduced-motion` | 通过：默认 `REDUCED=false`，加开关后 `REDUCED=true` |
| 本轮改动范围 | `git status --short`（`.superpowers/` 被 `.gitignore` 忽略，报告不在 git 列表内） | 仅新增 `docs/superpowers/specs/2026-12-16-llm-multimodal-animation-design.md` 与 `docs/superpowers/plans/2026-12-16-llm-multimodal-animation.md`（git 状态两条 `??`）；另在 `.superpowers/sdd/llm-multimodal-animation/` 写入本报告；无游戏源码改动 |

> 说明：44 条 AC 是针对最终交付物（HTML + README）的验收标准；本轮设计任务只交付文档与计划，AC 的实现验证结果由 t2（实现自测）、t3（独立 QA）、t4（打磨）、t5（设计终验）逐条填写。

## 4. 最终 AC 清单（44 条，与 spec §12 一致）

- [ ] **AC-DEL-01** `[机检]` `standalone/llm-process-animation.html` 为单文件自包含产物；`standalone/` 下只有该 HTML 与 `README.md`；无第三方库/构建产物依赖。
- [ ] **AC-DEL-02** `[机检]` HTML 中不出现 `http://`、`https://`、`<link`、`@import`、`@font-face`、外链 `src=`、`fetch(`、`XMLHttpRequest`、`WebSocket`、`EventSource`、`new Image(`、`url(` 外链；运行时无外部网络请求。
- [ ] **AC-DEL-03** `[机检]` `git status` / `git diff` 证明未修改 `src/`、`server/`、`shared/`、`package.json`、`index.html`、`tests/`、既有 specs/plans 与 `dist/`。
- [ ] **AC-DEL-04** `[机检+人工]` `file://` 直接加载可完整播放；无 console error、无未捕获异常。
- [ ] **AC-DEL-05** `[机检]` `standalone/README.md` 覆盖 §11.4 的 12 个章节，含两条嵌入路线与接口草案、已知限制、示意声明。
- [ ] **AC-DEL-06** `[机检]` 交付文档（spec/plan/README/task 报告）不存在未决标记或空项：所有规范值、时间、文案、命令与预期结果均已写实，无未完成章节。
- [ ] **AC-SCI-01** `[机检]` `#llm-anim-data` 是合法 JSON；`textTokens` 11 项、按序拼接等于提示词、3 处合并（T01/T05/T09）覆盖全部 14 个字符。
- [ ] **AC-SCI-02** `[机检]` `patches` 16 项、行优先 P01–P16、row/col 与公式一致、`semantic` 非空不重复；`imageTokens` 16 项与 P01–P16 一一对应且位置 13–28。
- [ ] **AC-SCI-03** `[机检]` `templateTokens` 2 项（S01 位置 1、S02 位置 29）；`sequence` 长度 29 且顺序为 S01 + T01–T11 + I01–I16 + S02。
- [ ] **AC-SCI-04** `[机检]` `outputTokens` 12 项 O01–O12、步号 1–12、拼接等于规定输出句且为 17 个字符。
- [ ] **AC-SCI-05** `[机检]` `attention` 12 行，每行权重和 = 1.00（误差 < 1e-9）、权重两位正小数、按降序、目标不重复；query/target 与规则一致。
- [ ] **AC-SCI-06** `[机检]` 每步注意力目标均为已存在 token（输入 29 个或 `O01..O_{s−1}`），无未来 token；自身目标在画面中画为圆环而非退化弧。
- [ ] **AC-SCI-07** `[机检+人工]` 05 幕：6 层 × 29 = 174 格；层 i 激活窗 `[3+(i−1), 4+(i−1))`；`t≥9.0` 帧 KV 全满且读数为 `174 / 174`。
- [ ] **AC-SCI-08** `[机检+人工]` 06 幕：12 步、步长 1.75s、起点 1.5s；每步仅新增 1 个输出 token；KV 每步 +6 格，终态 246 格；第 s 步可注意历史为 29+(s−1) 个 token。
- [ ] **AC-SCI-09** `[人工]` 画面与 README 均明确“示意”：顶栏徽标、每幕底栏、03 幕注脚、05 幕箱体/通道注记、07 幕字幕、README 示意声明；并说明真实模型使用 14/16px 小块、层数/维度更大。
- [ ] **AC-SCI-10** `[人工]` 7 幕顺序与主题正确（输入→分词→切块与视觉编码→合流→预填充→解码→输出还原）；预填充“并行一次”与解码“串行 12 步”形成可感知对比。
- [ ] **AC-VIS-01** `[机检]` 语义色与规格一致：底 `#060910`、正文 `#d7e3f4`、文本 token `#a98bfa`、图像 token `#7ce38b`、注意力/当前步 `#f5a43c`、输出 `#46d6e4`；不存在语义色串用。
- [ ] **AC-VIS-02** `[人工]` 深空硅基气质成立：暗场、等宽字、细网格、扫描线、粒子/光晕、强层次；无白色卡片、廉价蓝紫渐变、玻璃拟态、emoji/图标库；非通用仪表盘观感。
- [ ] **AC-VIS-03** `[机检+人工]` 舞台逻辑尺寸 1600×900（16:9），canvas 随视口等比缩放、高 DPR 清晰、无拉伸/黑边/模糊文字。
- [ ] **AC-VIS-04** `[人工]` “月夜灯塔”为程序绘制，画面包含夜空星点、满月与月晕、海面波纹/倒影、礁石剪影、灯塔（塔基/塔身/灯室/塔顶）、琥珀光束与海面落点、前景浪花；与 16 个 patch 语义对应。
- [ ] **AC-VIS-05** `[人工]` 7 幕所有元素位于安全区内（x∈[64,1536]，y∈[140,824] 的内容区，底栏除外），无重叠、无裁切、无文字溢出；1600 宽下关键文字清晰可读。
- [ ] **AC-VIS-06** `[人工]` 每幕有完整节拍与终态：入场、关键动作、保持；缓动与光效服务信息；幽灵幕号、角标、引导线等细节形成电影感。
- [ ] **AC-VIS-07** `[人工]` 关键动作具冲击力且一眼可读：BPE 合并、4×4 切片与编码流水、29 槽合流与嵌入条、6 层并行波前与 KV 逐行填充、解码注意力弧与逐 token 增长、输出句成形与复盘。
- [ ] **AC-INT-01** `[机检+人工]` 正常模式无参数打开自动播放；第 7 幕播完后停在终态、`playing=false`、播放按钮显示“重播”。
- [ ] **AC-INT-02** `[机检]` 播放/暂停、上一幕/下一幕、重播、7 个分幕按钮、速度循环（0.5/1/1.5/2）全部可用；首幕“上一幕”与末幕“下一幕”禁用；切幕与重播规则符合 §8.2。
- [ ] **AC-INT-03** `[机检]` 键盘：Space 播放/暂停（焦点在按钮上时由原生激活且不双重触发）、←/→ 切幕、R 重播、修饰键不拦截、输入控件聚焦不触发。
- [ ] **AC-INT-04** `[机检]` 切幕/重播后状态符合 §8.2（正常模式目标幕 t=0 且保持播放态；reduced 模式目标幕 t=duration 且暂停）。
- [ ] **AC-INT-05** `[人工]` 所有控件 `:focus-visible` 琥珀 2px 轮廓清晰；Tab 顺序与 DOM 一致（分幕按钮→播放→上一幕→下一幕→重播→速度）。
- [ ] **AC-INT-06** `[机检+人工]` 1024×768 视口无横向滚动、无重叠溢出、字幕完整、字幕区高度不因切幕剧烈抖动、控件可点击。
- [ ] **AC-A11Y-01** `[机检]` `<canvas>` 有 `role="img"`、随幕更新的中文 `aria-label`，并经 `aria-describedby` 关联 `#scene-summary` 与 `#caption-text`；`#scene-summary` 每幕内容等于 §7.6 摘要。
- [ ] **AC-A11Y-02** `[机检]` 所有控件为原生 `<button type="button">`，有中文 `aria-label`；当前分幕按钮带 `aria-current="step"`；字幕区 `aria-live="polite" aria-atomic="true"` 且只在幕/节拍切换时更新；`#app` 的 `data-*` 同步。
- [ ] **AC-A11Y-03** `[机检+人工]` `prefers-reduced-motion: reduce` 或 `?reduced=1`：不自动播放、播放按钮禁用并显示 `减弱动态：仅手动分幕`、无 rAF、扫描线/粒子漂移/光束摆动/闪烁全部静止、CSS 动画与过渡关闭、手动分幕每幕显示完整终态帧、可浏览全部 7 幕、显式 `t` 渲染静态帧。
- [ ] **AC-A11Y-04** `[人工]` 对比度达标：正文与说明文字达到 §9.3 的比值；语义色文字在深底上可读；次要装饰不承载必读信息。
- [ ] **AC-A11Y-05** `[机检]` `lang="zh-CN"`；唯一 `h1` 为当前幕标题；token 类型/当前步/成功状态均有非颜色冗余编码（ID 前缀、形状、文字读数）。
- [ ] **AC-API-01** `[机检]` `?scene=<id>&t=<秒>&paused=1` 精确停在指定幕与时间（`#app[data-t]` 等于两位小数）；`t` 超界钳制；非法 scene 回退第 1 幕；`?scene=x` 无 t 时正常模式 `t=0` 暂停、reduced 模式 `t=duration`。
- [ ] **AC-API-02** `[机检]` `?reduced=1` 强制减弱动态、`?reduced=0` 强制关闭、缺省跟随系统媒体查询；reduced + 显式 `t` 渲染该时刻静态帧。
- [ ] **AC-API-03** `[机检]` `window.__LLM_ANIM__` 存在且被 `Object.freeze`；含 `version/goTo/play/pause/setSpeed/getState`；`goTo` 接受 id 或 1–7 并暂停；非法幕/速度抛 `RangeError`；`getState` 返回 §8.5 规定字段的冻结/深拷贝快照；`play()` 在 reduced 下无效。
- [ ] **AC-API-04** `[机检]` `#app` 上 `data-scene-id/scene-index/t/playing/speed/reduced` 与实际状态一致（`--dump-dom` 可验证）。
- [ ] **AC-API-05** `[机检]` 确定性：无 `Math.random`/墙钟参与画面；相同 `(scene, t, reduced)` 两次渲染结果一致；暂停帧不随时间变化；切幕/暂停/恢复不改变已确定画面。
- [ ] **AC-API-06** `[机检]` 无 console error；启动断言全部通过；暂停/结束时无 rAF 回调残留（无持续 CPU 占用）。
- [ ] **AC-ROB-01** `[人工]` 1× 速度全程播放流畅；窗口从 1600 缩到 1024 再放大，画布即时重绘、保持当前幕与时间、不模糊不变形。
- [ ] **AC-ROB-02** `[机检]` HTML 单文件大小 ≤ 300 KB；复制到任意目录仍可运行（无相对资源）。
- [ ] **AC-ROB-03** `[机检]` 连续快速按 `→`/`←`、长按方向键、跨越幕边界后暂停/恢复、切后台再回来（大 `dt`）均不跳幕、不卡死、状态一致。
- [ ] **AC-EMB-01** `[机检+人工]` README 明确本轮不接游戏；给出 iframe 与组件抽取两条路线、URL 参数、接口草案、迁移步骤与注意事项；单文件内数据/绘制/控制器/壳分层与调试句柄方法名和未来组件 handle 一致。

## 5. 给下游的提示

- **t2 实现者**：先通读 spec §7.7 与 §10.3；`#llm-anim-data` 必须逐值等于 §7.7；所有坐标/节拍/文案以 spec §6、§7、§8 为准。验证命令模板见 plan“验证模板 V1–V3”，CDP 冒烟脚本见 plan Task 6 Step 2（保存到 `$env:TEMP\llm-anim-cdp.mjs`，不进入仓库）。Edge 在 PowerShell 中会向 stderr 打印无害环境错误，`--dump-dom` 建议加 `2>&1` 后筛选。截图与报告放 `.superpowers/sdd/llm-multimodal-animation/` 的 `shots/` 与 `task-2-report.md`，不要改 spec/plan/游戏源码。
- **t3 QA**：以本报告第 4 节 AC 为清单逐条核验；可复用的确定性检查点：`?scene=prefill&t=5.5&paused=1` → KV 73/174；`?scene=decode&t=7.35&paused=1` → 第 4 步 b 子拍、generated=3、KV=192、回答句“灯塔立在”；`?scene=decode&t=11.25&paused=1` → 第 6 步 c 子拍、箱 B“预测：O06「，」”、KV=204；`?reduced=1&scene=decode` → t=24.00 终态静帧；`?reduced=1&scene=decode&t=5` → 第 3 步 a 起点（generated=2、KV=186）；`?reduced=1&scene=decode&t=5.75` → 第 3 步 b 子拍 4 条弧/环满显。系统级 reduced 可用 Edge `--force-prefers-reduced-motion`。
- **t4 打磨 / t5 终验**：不要修改 spec/plan 与既有 QA 报告；如规格需澄清由 captain 决策后追加说明，保持 AC 编号稳定。
