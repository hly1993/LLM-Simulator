# Task 2 报告：实现独立单文件多模态 LLM 推理动画

- 任务：t2 [build] 实现独立单文件多模态 LLM 推理动画
- 执行人：animation-engineer（attempt 1，attempt_id `f5e13695-7424-4d7a-966b-cc9891e6ed17`）
- 日期：2026-12-16
- 结论：已完成并自测通过。交付 `standalone/llm-process-animation.html`、`standalone/README.md` 与本报告 + 35 张 QA 截图；未修改任何游戏源码、既有 spec/plan 文档或测试。

## 1. 交付物清单

| 文件 / 目录 | 说明 |
|---|---|
| `standalone/llm-process-animation.html` | 单文件自包含动画（177,125 bytes ≤ 300 KB）：7 幕、程序化月夜灯塔插画、离屏 4×4 切片、Canvas 2D 1600×900 逻辑舞台 + DPR 自适应、完整 DOM 壳与控件、键盘、速度、分幕、reduced-motion、URL 参数、`window.__LLM_ANIM__` 只读调试句柄；零外链、零第三方库、零网络请求 |
| `standalone/README.md` | 12 章节说明：简介与示意声明、打开方式（含系统减弱动态提示）、7 幕表、操作与键盘、数据口径、无障碍与 reduced-motion、URL 参数与示例、调试句柄与 DOM 状态、实现结构与规格坐标适配记录、已知限制、本轮不接游戏、后续 iframe / 抽组件路线与接口草案；附录含验证与截图证据说明 |
| `.superpowers/sdd/llm-multimodal-animation/task-2-report.md` | 本报告 |
| `.superpowers/sdd/llm-multimodal-animation/shots/*.png` | 35 张截图证据（1600×1000 舞台/步骤帧 22 张、完整页面壳 2 张（1600×1320 与 1024×1000）、1024×768 视口 6 张、减弱动态 5 张（含 1 张 1600×1320 完整壳）） |

改动范围核对（`git status --short`）：仅 `standalone/`（新增）与设计任务留下的 `docs/superpowers/{specs,plans}/2026-12-16-llm-multimodal-animation*.md`；`src/`、`server/`、`shared/`、`package.json`、`package-lock.json`、`index.html`、`vite.config.ts`、`tests/`、`dist/`、既有 docs 的 `git diff --stat` 为空；`.superpowers/` 被 `.gitignore` 忽略。

## 2. 实现摘要

### 2.1 单文件结构（严格按规格 §10 的 [A]–[F] 分区）

- `[A] DATA`：读取 `<script id="llm-anim-data" type="application/json">`（逐值等于 spec §7.7，Node 深比较结果 `true`），`deepFreeze`，启动执行 10 组 `assertInvariants`（数量、文本拼接/合并覆盖、patch 行列与图像 token 对应、序列顺序与唯一性、模板/文本位置、输出拼接与 17 字符、注意力权重和/精度/降序/因果、预填充与解码等式、场景/时长 108/字幕首尾相接、qa 映射）；失败时 `console.error` 并抛 `LLM_ANIM_DATA_INVALID`。调色板 `C`（与 `tokens.css` 对齐并新增 `--c-image-token: #7ce38b`）、字体栈 `FONT`、`SPEEDS`、token 索引 `TOKENS`、序列 `SEQ_TOKENS`。
- `[B] DRAW UTILS`：`mulberry32`、缓动/窗口函数、`withAlpha/mixHex`、`roundRectPath/fillRound`、`drawGlow`、`drawCornerBrackets`、`drawTypeToken`、字距文字/自适应字号/文字绘制工具。
- `[C] ILLUSTRATION`：`drawLighthouse(ctx,x,y,w,h,reveal,opts)`（夜空渐变+36 种子星、远云、满月+月晕、海面+18 波纹+9 段月光倒影、礁石剪影+6 条浪花、灯塔（梯形塔身+双环带、廊台、灯室+高光、塔顶、光晕）、±4° 扇形琥珀光束（基线指向 (1.0,0.47)，`beamAngle=base+6°·sin(0.9(t−7))`）、海面光斑、前景双层波浪剪影+4 条浪线；`reveal` 6 段阈值 0–0.14/0.14–0.34/0.34–0.51/0.51–0.71/0.71–0.94/0.94–1.0）；`makeArtCanvas()` 640×360 离屏静态插画；`makeBackgroundCanvas()` 40px 网格+顶部冷光+径向渐隐+暗角；36 个固定种子星尘 `DUST`。
- `[D] SCENE RENDERERS`：`drawBackground`（L0 + 幽灵幕号）、`drawStageChrome`（眉题/标题/SCENE/示意徽标/底栏进度与固定文案 + L3 8s 扫描线）、7 个纯函数渲染器 `renderInput/renderTokenize/renderVision/renderFuse/renderPrefill/renderDecode/renderOutput` 与 `getDecodeFrame(t)`（06 幕唯一时间真相）。
- `[E] CONTROLLER`：`createController({data,onRender})`，状态 `{sceneIndex,t,playing,speed,reduced}`；`parseQuery` 严格实现 §8.4 优先级；rAF 时钟 `dt=min(dt,0.1)×speed`、跨幕循环扣除、末幕钳制并停止；`play/pause/goTo/setSpeed/next/prev/replay/selectScene/setReduced/getState/getCaption`；`goTo` 非法幕/非整数/非法 t 抛 `RangeError`；`getState` 返回冻结新对象。
- `[F] SHELL`：DOM 查询、`render()` 流水线（重置 transform/alpha/composite/lineDash → 背景 → 场景 → chrome → DOM 同步）、`ResizeObserver` + `window.resize` + DPR（≤2）、字幕/标题/摘要/画布 `aria-label` 仅在变化时写、`#app` 6 个 `data-*` 同步、按钮/键盘事件、`matchMedia` 监听、`window.__LLM_ANIM__ = Object.freeze({version,goTo,play,pause,setSpeed,getState})`。IIFE + 严格模式，除句柄外无全局泄漏。

### 2.2 七幕实现要点

- **01 input（10s）**：左文字卡（640×300，紫色角标，提示词 14 字 × 0.14s 逐字打出+闪烁光标）、右 16:9 图像框（薄荷绿角标、实时 `drawLighthouse` 分段显现、7s 后光束随 t 摆动、右下角标“程序绘制 · 月夜灯塔”）、两条二次贝塞尔连线 7.0–8.2s 自源端绘制（之后流光点）、8.2s 胶囊亮起与光晕脉冲、8.4–9.0s 双模态角标闪烁、9–10s 终态。
- **02 tokenize（14s）**：14 字符格错峰出现；3 次合并在 `[2.0,3.2)`/`[4.4,5.6)`/`[6.8,8.0)`：琥珀描边高亮 0.3s → 字符副本向中间收拢淡出 0.4s（原格降为 35%）→ 紫色括线生长 + token 格弹出（T01 槽 1 / T05 槽 5 / T09 槽 9）；其余 8 个 token 8.0–9.0s 每 0.08s 错峰落位；9.0–9.4s 统计条淡入、9.4–10.6s “11 文本 token”脉冲为紫色；右上步骤标签按时间窗逐字切换。
- **03 vision（16s）**：左 640×360 插画 + 4×4 网格；竖/横分割线 0.4–1.2s 画出；2.0–6.8s 行优先高亮窗（每 0.3s 一块，琥珀 2px 描边+20% 内发光+标签提亮，左下动态标签显示 P0k 语义）；7.0–7.8s 切片分离（内缩 3px、露出 6px 缝隙、网格线淡出）；7.8–9.0s 连线/管线箱淡入并薄荷绿脉冲；10.0–12.88s 编码流水（每 0.18s 一块）：左块薄荷绿脉冲 → 光点沿网格→ViT→投影层→token 网格路径流动 → 右格在该块窗口末弹入缩略图（`drawImage(art, col·160, row·90, 160, 90, …)`）+ ID；13.0–14.0s 真实模型注脚高亮；终态 16 个图像 token 全亮。
- **04 fuse（12s）**：来源区（11 文本 chip 两排、模板 chip S01/S02、16 图像小格）自左向右淡入；29 槽 S01→T01–T11→I01–I16→S02 依序沿二次贝塞尔飞入（S01 2.0–2.35；T_k 2.4+0.18(k−1) 飞 0.30s；I_k 4.6+0.13(k−1) 飞 0.26s；S02 6.70–7.00），落位闪光；来源 chip 离开后降为 35%；位置号 1–29 与 4 个分组括线；29 个嵌入向量条 7.2+0.06j 错峰生长；9.6s 等式淡入；10.0–11.2s 高亮带扫过 29 槽且 `29 tokens` 下方琥珀下划线生长（终态保留）。
- **05 prefill（18s）**：顶部 29 紧凑格；2.0–2.6s 29 条通道同时点亮（0.22→0.75）；3.0–9.0s 波前自 y=274 以 75px/s 下移到 724，层 i 激活窗 `[3+(i−1),4+(i−1))`（琥珀底/边框/标签/L 行标签 + 层内 0.5s 横向扫描线）；KV 按 `t_fill(i,j)=3+(i−1)+(j−1)/29` 填充（新格 0.15s 亮度衰减），`n = 实际已填格数`，读数 `KV n / 174`（t≥9.0 转薄荷绿并 0.4s 光晕）；10.0s 缓存说明淡入；12.0–12.8s 对比条淡入（左 chip 12.8–13.4 琥珀闪、右 chip 13.4–14.0 青色闪；右侧 12 段串行条逐步点亮、当前模拟段琥珀）；15.5s 位置 29 琥珀框 + 右上预测提示；17.0 与 18.0 同为终态。
- **06 decode（24s）**：`getDecodeFrame(t)` 严格按公式输出 `mode/step/off/sub/generated/kvCount/query`；每步 5 子拍：查询环脉冲与箱 A、弧/环按权重降序 0.35+0.04k 错峰生长（easeOutCubic 按弧长截取，自注意力画 25px 圆环+权重标签，弧线走 y∈[232,300] 走廊、控制点按规格三种情形）、焦点列表逐行填入（0.03k）、小地图命中 patch 琥珀描边（`2+6w`）与光晕（`12+40w`）、箱 B 三态（打分中/预测/输出）、输出槽落位弹入、KV 读数（d 子拍 `before → anim 格` 递增）、进度条 12 段、回答句拼接；12 步后终态：12 槽全满、`输出：O12「。」`、KV `246 格`、`解码完成 · 12 步串行`、无弧线/圆环；准备态（t<1.5）按规格空态。
- **07 output（14s）**：12 个输出 token 以 46px 700 青色排成一句并整体居中（token 间 12px）、ID 错峰淡入、整句括线 3.2–4.0s 画出、`12 个 token → 17 个字符 → 1 句回答` 标签 + 4.0–4.6s 句子柔光、两张问答回看卡（5.0 / 6.2 + O01–O05 / O07–O11 青色下划线）、4 个统计块 7.5/8.2/8.9/9.6 依次淡入（主读数为终值 + 0.4s 高亮/上移）、10.5–11.2s 流程链淡入；11.2–14.0s 终态。

### 2.3 关键实现决策

1. **确定性**：不使用 `Math.random`、`Date.now`、`new Date()`；所有装饰运动为 `t` 的纯函数 + 固定种子 PRNG；暂停帧稳定（CDP 对比画布 dataURL 两次一致）；`render()` 入口重置 `globalAlpha/globalCompositeOperation/lineDash`，杜绝跨帧状态泄漏。
2. **唯一时间真相**：06 幕所有面板（输出行、回答句、步读数、箱 A/B、进度条、焦点列表、小地图、KV 读数、弧/环与权重标签）全部读取同一个 `getDecodeFrame(t)` 返回值；05 幕 KV 读数由同一 `t_fill` 循环统计。
3. **性能**：背景/暗角/插画切片走离屏缓存；每帧星尘 ≤ 36；rAF 仅在 `playing && !reduced` 时运行（暂停时实测 450ms 内 0 次 rAF 调度；播放时 450ms 内 29 次）。
4. **规格坐标的最小几何适配**（详见 README §9.1，摘要见第 3 节）：设计规格中有若干绝对坐标彼此冲突（会重叠），实现按“语义/文案/读数/节拍不变、只做最小避让”原则处理并记录，供 QA 与后续回写规格参考。

## 3. 与设计规格的坐标/文案适配（13 处，均为避让重叠或文本超宽）

| 幕 | 规格 | 采用 | 原因 |
|---|---|---|---|
| 01 | 图像框下方说明位于连线上层 | 同位置加 93% 深色垫底并画在连线之后 | 薄荷绿连线会穿过说明文字 |
| 04 | 3 条嵌入色带各 0.55 透明 | 3 条 16×8 色带、间隔 1、总高 26；透明度 0.55/0.47/0.39 | 让 3 条色带读作一根向量条 |
| 05 | 波前起点 y=268 | y=274，75 px/s，终点仍 724 | 原起点穿过流程标签 (168,268) |
| 05 | KV 面板下部留白 | 增加列类型图例与“一行 = 一层 · 一列 = 一个 token”辅助注记 | 帮助读 6×29 网格，不新增数据口径 |
| 06 | 输入行 29 槽 w=44/gap=4/pitch=48（终点 1494） | w=36/gap=3/pitch=39（x=106..1234，ID 仍 18px）；锚点 `x_i=106+39(i−1)+18` | 原输入行与右侧面板 `x=1260..1536` 重叠 234px |
| 06 | `输出（已生成 n / 12）` 在 (106,286) | 顶部与输入标签同行右对齐 (1234,146) | 原位置在注意力走廊内，与输出目标权重标签/圆环标签重叠 |
| 06 | 自注意力圆环权重标签 (cx+30,316) | 圆环正上方 (cx,286) | 原位置覆盖下一个输出槽左上角 |
| 06 | 输出目标权重标签基线 288；相邻标签 ±12 交替 | 输出目标基线 284；输入行相邻仅向下 +12、输出行相邻仅向上 −12 | 避免压住槽顶锚点（4px）与相邻 token 行 |
| 06 | 焦点列表行距 34（基线 232+34k） | 行距 33（基线 232+33k） | 为 7 行焦点列表与两行小地图标签留间距 |
| 06 | `STEP 03 / 12` | `STEP 03/12` | 与 20px 标题在 276px 面板内宽下仅差 6.8px，去空格后留 13px |
| 06 | 小地图单行标签 (1272,474)、地图 y=488..682 | 两行标签 462/484、地图 y=502..696 | 单行实测 300.6px 超出 252px 面板内宽 |
| 06 | 焦点条起点 x=1404 | x=1400（条宽仍 88） | 与右对齐权重数字留间距 |
| 06 | KV 副读 `每步 +6 格（6 层 × 1 token）` | `每步 +6 格（6 层×1 token）` | 18px 实测 266.3px 超 252px 内宽；去空格后 246.6px |

其余坐标、节拍、文案、读数与规范 JSON 逐值按规格；`#llm-anim-data` 与 spec §7.7 深比较为 `true`。

## 4. 关键环境发现：本机默认 `prefers-reduced-motion: reduce`

- 实测本机 Windows 设置 `SPI_GETCLIENTAREAANIMATION = False`（系统“动画效果”关闭），因此本机 Edge（headless 与普通模式）对 `matchMedia('(prefers-reduced-motion: reduce)').matches` 返回 **true**；用 `--force-prefers-reduced-motion=no-preference` 等开关也无法覆盖。
- 这与设计阶段报告“临时 HTML 实测 matchMedia 由 false 变 true”不一致（设计阶段读数有误）。页面实现严格按 spec §8.4/§9.2：**缺省跟随系统媒体查询**，所以本机无参数或仅带 `scene/t/paused` 的 URL 会进入减弱动态模式（`data-reduced="true"`、`?scene=decode&t=7.35&paused=1` 会得到 `data-t="7.35"` 但 `playing=false, reduced=true`，且 `?scene=prefill&paused=1` 得到 `t=18.00` 的终态帧）。
- 处理方式：
  1. 不修改规格行为（不引入浏览器嗅探或特殊绕过）。
  2. 所有**正常模式**自测/截图 URL 显式加 `reduced=0`；`?reduced=0` 的语义已实现为“覆盖系统偏好”，且仅带 `?reduced=0` 时按无行为参数处理为自动播放。
  3. 在 README 第 2/6/7/8 节与附录醒目标注；后续 QA 在正常模式 URL 中保留 `reduced=0`，并用 `reduced=1`（或本机默认）验证 reduced 行为。
- 给 QA 的确定性对照（正常模式，本机需带 `reduced=0`）：
  - `?reduced=0&scene=decode&t=7.35&paused=1` → `data-scene-id="decode"`、`data-scene-index="6"`、`data-t="7.35"`、`data-playing="false"`、`data-speed="1"`、`data-reduced="false"`、标题 `06 · 自回归解码`、字幕第 4 步。
  - `?reduced=0&scene=prefill&t=5.5&paused=1` → KV `73 / 174`。
  - `?reduced=1&scene=decode` → `data-t="24.00"`、`data-reduced="true"`、`#btn-play` 带 `disabled`、`#reduced-hint` 无 `hidden`、标题同。
  - `?reduced=1&scene=decode&t=5` / `t=5.75` → 186 格静态帧 / 第 3 步 b 全部弧环。
  - 无参数 + 本机 Edge（系统 reduce）→ 第 1 幕 `data-t="10.00"`、`data-reduced="true"`，与 `--force-prefers-reduced-motion` 结果相同。

## 5. 自测命令与结果

### 5.1 静态检查（V1）与规范 JSON

```powershell
$p='standalone\llm-process-animation.html'
$bad = Select-String -Path $p -Pattern 'https?://|<link\b|@import|@font-face|fetch\(|XMLHttpRequest|WebSocket|EventSource|new Image\(|Math\.random|Date\.now|new Date\(|\bsrc\s*=|<img\b|<video\b|<audio\b|<iframe\b' -AllMatches
if ($bad) { $bad | ForEach-Object { "$($_.LineNumber): $($_.Line.Trim())" } } else { 'OK: no external refs / nondeterministic APIs' }
node -e '...解析 #llm-anim-data、打印计数与权重和...'
```

结果：

- `OK: no external refs / nondeterministic APIs`（0 命中）。
- 额外检索 `\burl\(|innerHTML|eval\(|new Function|document\.write|localStorage|sessionStorage|console\.log`：0 命中。
- `{"text":11,"patches":16,"seq":29,"out":12,"attn":12,"sums":["1.00","1.00",…,"1.00"]}`（12 行均为 1.00）。
- 嵌入 JSON 与 spec §7.7 JSON 深比较：`true`。
- 单文件大小：`177125` 字节（≤ 307200 字节 / 300 KB）。
- `standalone/` 下仅 `llm-process-animation.html` 与 `README.md`。
- 画布内文字字号扫描：所有 `text()`/`setFont()` 逻辑字号 ≥ 18px（DOM 控件按规格 12–17px）。
- `git status --short`：仅 `?? docs/superpowers/plans/…`、`?? docs/superpowers/specs/…`、`?? standalone/`；`git diff --stat -- src server shared package.json package-lock.json index.html vite.config.ts tests dist docs/superpowers/specs docs/superpowers/plans` 无输出。

### 5.2 复制到其他目录加载（AC-ROB-02）

把 HTML 复制到 `%TEMP%\llm anim copy\copy.html`（含空格目录），Edge `--headless=new --dump-dom "${copyUri}?reduced=0&scene=fuse&t=11.5&paused=1"` 得到：

`<div id="app" data-scene-id="fuse" data-scene-index="4" data-t="11.50" data-playing="false" data-speed="1" data-reduced="false">`

### 5.3 CDP 自动化冒烟（Edge headless，临时脚本在 `$env:TEMP`，不入库）

- 主脚本 `$env:TEMP\llm-anim-cdp.mjs`：**109 项全部 PASS，0 FAIL，exit 0**。覆盖：
  - 句柄冻结/方法/`version`、快照 11 字段与冻结、`goTo`（id 与数字、暂停、钳制、RangeError ×7：未知 id/0/1.5/NaN/Infinity/字符串 t/非法速度/字符串速度/3）、`getState` 深拷贝语义、`setSpeed` 与 `data-speed`。
  - `#app` 6 个 `data-*`、标题/计数/字幕/摘要/画布 aria、tab `aria-current`、prev/next 禁用态、按钮文案与 aria。
  - 播放：跨幕自动推进（1.5× 450ms 至 tokenize t≈0.575）、暂停冻结、幕末 play 进入下一幕、结束态按钮显示“重播”且 `play()` 重播、从 output 13.85s 播放到 `t=14` 自动停止并置结束态 UI、tab/prev/next/replay 点击、播放中切幕保持播放、速度按钮循环 `1→1.5→2→0.5→1`。
  - 键盘（CDP Input 真实按键）：`ArrowRight/ArrowLeft`、`Ctrl+ArrowRight` 不拦截、`Space` 播放/暂停、`R` 重播、聚焦 `#btn-play` 按 Space 只切换一次（无双重触发）、聚焦速度按钮按 `R` 仍重播、聚焦临时 `input` 按 `R` 不触发。
  - 画布：暂停 250ms 两次 `toDataURL` 完全一致；1024×768 视口 canvas 与帧尺寸同步且无横向滚动（scrollWidth 1009 ≤ 1024）、恢复 1600×1000 DPR=2 时 canvas=3074×1729、切换视口保持 `decode t=7.35`。
  - 快速切幕：连按 8 次 →/← 到边界即停。
  - URL：9 组正常模式用例（含大小写键名/值、非法 scene 回退、t 钳制、`paused=0`、仅 `?reduced=0` 自动播放）、系统 reduce 缺省用例、9 组 reduced 用例、`play()`/Space 在 reduced 下无效、播放禁用+hint、CSS 过渡 0s、reduced 7 个分幕全部终态、媒体查询 `change` 切换（no-preference 播放中 → reduce 暂停并禁用 → 回 no-preference 保持暂停同幕同 t）、`?reduced=0` 覆盖系统 reduce。
  - 网络：`Network.requestWillBeSent` 中无 `http/https/ws` 请求；无 console error、无未捕获异常。
- 补充脚本 `$env:TEMP\llm-anim-extra.mjs`：**8 项全部 PASS，exit 0**。覆盖：全局隔离（`DATA/RAW_DATA/SCENE_RENDERERS/controller/drawLighthouse/createController/assertInvariants` 均不在 `window` 上，仅 `window.__LLM_ANIM__`）；句柄键集合恰为 `getState,goTo,pause,play,setSpeed,version`；7 幕 ×（t=0 / 中点 / duration）共 21 组字幕与标题/时长全部匹配；暂停时 450ms 内 rAF 调度 0 次；播放时 450ms 内 rAF 调度 29 次；正常播放 1.5s 仍留在第 1 幕（t≈1.5，不跳幕）；无 console error。

### 5.4 截图命令（Edge headless）

```powershell
$edge = 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'
$uri = ([System.Uri](Resolve-Path 'standalone\llm-process-animation.html').Path).AbsoluteUri
& $edge --headless=new --disable-gpu --hide-scrollbars --no-first-run `
  --user-data-dir="$env:TEMP\edge-llm-shots4" --window-size=1600,1000 --virtual-time-budget=1600 `
  --screenshot="$PWD\.superpowers\sdd\llm-multimodal-animation\shots\s06-step6.png" `
  "${uri}?reduced=0&scene=decode&t=11.25&paused=1"
```

- 全部 35 张均由本机 Edge `159.0.4402.55` 生成成功、时间戳已更新（`UPDATED=35 FAILED=`）。
- 正常模式 URL 均带 `reduced=0`；减弱动态使用 `reduced=1` 或 `--force-prefers-reduced-motion`，另 `reduced-frame.png` / `reduced-frame-full.png` 使用无参数 + `--force-prefers-reduced-motion`。

## 6. 截图证据清单（`shots/`）

| 文件 | URL 参数 | 视口 | 检查点 |
|---|---|---|---|
| `s01-mid.png` | `reduced=0&scene=input&t=5.3&paused=1` | 1600×1000 | 提示词打完；插画 reveal=0.575（夜空/满月/海面/礁石阶段，灯塔尚未出现，按规格公式）；连线未出现 |
| `s01-lighthouse.png` | `reduced=0&scene=input&t=6.5&paused=1` | 1600×1000 | reveal=0.875：灯塔塔身/廊台/灯室/塔顶显现，光晕/光束/前景尚未出现（补充检查，覆盖计划文案中的“灯塔阶段”） |
| `s01-end.png` | `reduced=0&scene=input&t=9.6&paused=1` | 1600×1000 | 完整插画+光束（正常模式光束角随 t 偏移）、两连接线、流光点、胶囊亮起、角标、底栏 |
| `s02-mid.png` | `reduced=0&scene=tokenize&t=6.0&paused=1` | 1600×1000 | 合并 #2 完成态：T01/T05 已落位、字符 1–2/6–7 降 35% + 紫色括线、右上 `BPE 合并 #2/3 完成`、其余 9 个空槽虚线 |
| `s02-end.png` | `reduced=0&scene=tokenize&t=12.5&paused=1` | 1600×1000 | 11 token 全在、3 对合并括线、统计条 `14 → 3 → 11`、示意说明 |
| `s03-mid.png` | `reduced=0&scene=vision&t=4.6&paused=1` | 1600×1000 | 4×4 网格、分割线、P09 琥珀高亮、左下动态标签 `P09 · 礁石左缘·浪花`、管线箱与空 token 槽 |
| `s03-encode.png` | `reduced=0&scene=vision&t=11.5&paused=1` | 1600×1000 | 切片分离；P09 薄荷绿脉冲；光点+尾迹在 ViT 左上；I01–I08 已填入缩略图；`编码中：P09 → I09` |
| `s03-end.png` | `reduced=0&scene=vision&t=14.5&paused=1` | 1600×1000 | 16 个图像 token 全亮、缩略图与 patch 一一对应、`4×4 = 16 个 patch`、示意注脚 |
| `s03-end-1024.png` | 同上 | 1024×768 | 1024 下网格/管线/16 token 无重叠、文字可读 |
| `s04-mid.png` | `reduced=0&scene=fuse&t=5.2&paused=1` | 1600×1000 | 飞行中：S01、T01–T11、I01–I03 已落位，I04 闪光，I05 带尾迹飞行；来源 chip 降透明；位置号/括线就位 |
| `s04-end.png` | `reduced=0&scene=fuse&t=11.5&paused=1` | 1600×1000 | 29 槽全满（S01+T01–T11+I01–I16+S02）、位置号 1–29、4 个括线、29 个嵌入条、等式+琥珀下划线、副行 |
| `s05-mid.png` | `reduced=0&scene=prefill&t=5.5&paused=1` | 1600×1000 | 波前在 L3、L3 激活（琥珀带/扫描线/标签）、KV 读数 **73 / 174**、L1/L2 全满 + L3 前 15 格、29 通道线+顶端亮点、并行徽标 |
| `s05-end.png` | `reduced=0&scene=prefill&t=17.0&paused=1` | 1600×1000 | KV `174 / 174` 薄荷绿、6 行 29 列全满、缓存说明、列类型图例、对比条两 chip（29 圆点 / 12 段）、位置 29 琥珀框与预测提示、通道衰减 |
| `s05-end-1024.png` | 同上 | 1024×768 | 1024 下流程区与 KV 面板不重叠、读数可读、无横向滚动 |
| `s06-intro.png` | `reduced=0&scene=decode&t=0.8&paused=1` | 1600×1000 | 准备态：输出行 12 空槽、回答空、`步 00 / 12`、`STEP 00/12`、箱 A `输入：S02 <\|assistant\|>`、箱 B `等待第 1 步`、KV `174 格`、进度全暗、无弧线 |
| `s06-step1.png` | `reduced=0&scene=decode&t=2.10&paused=1` | 1600×1000 | 第 1 步 b：query S02 查询环、5 条弧指向 I10/I06/I14/I09/T02、权重 `.36/.26/.18/.12/.08`、焦点列表 5 行、小地图 P06/P09/P10/P14 亮起、箱 B `打分中…`、KV 174 |
| `s06-step2d.png` | `reduced=0&scene=decode&t=4.70&paused=1` | 1600×1000 | 第 2 步 d：O02 落位（弹入+光晕）、回答 `灯塔立`、已生成 2/12、进度 2 青、KV `180 → 185 格` 递增中、O01 自注意力圆环、箱 B `预测：O02「立」` |
| `s06-step4.png` | `reduced=0&scene=decode&t=7.35&paused=1` | 1600×1000 | 第 4 步 b：generated=3、KV 192、query O03、目标 I13/I14/I09/O03(圆环)/O01、回答 `灯塔立在`、箱 B `打分中…`、小地图 P09/P13/P14 |
| `s06-step6.png` | `reduced=0&scene=decode&t=11.25&paused=1` | 1600×1000 | 第 6 步 c：generated=5、KV 204、6 目标、箱 B 实线 `预测：O06「，」`、O06 槽青色实线预告、回答 `灯塔立在礁石上`、进度 5 青+6 琥珀 |
| `s06-step6-1024.png` | 同上 | 1024×768 | 1024 下输入行/输出行/右面板不重叠、权重与 ID 可读 |
| `s06-step9.png` | `reduced=0&scene=decode&t=16.20&paused=1` | 1600×1000 | 第 9 步 b：generated=8、KV 222、query O08、目标 I06/I07/I11/T07/O07、回答至 `…塔顶的` |
| `s06-step12.png` | `reduced=0&scene=decode&t=21.60&paused=1` | 1600×1000 | 第 12 步 b：generated=11、KV 240、query O11、7 目标（含 O11 圆环）、回答缺句号、7 行焦点列表与两行小地图标签无碰叠 |
| `s06-end.png` | `reduced=0&scene=decode&t=23.0&paused=1` | 1600×1000 | 终态：12 槽全满、完整回答句、`步 12 / 12`、KV `246 格`、进度 12 青、无弧线、`解码完成 · 12 步串行`、箱 A `输入：O11「夜海」`、箱 B `输出：O12「。」` |
| `s06-end-1024.png` | 同上 | 1024×768 | 1024 解码终态清晰、无裁切 |
| `s07-mid.png` | `reduced=0&scene=output&t=6.6&paused=1` | 1600×1000 | 回答句完整、ID、括线与标签、左卡已现与 O01–O05 下划线、右卡淡入中与 O07–O11 下划线 |
| `s07-end.png` | `reduced=0&scene=output&t=13.5&paused=1` | 1600×1000 | 四统计块（29 tokens / 1 次前向 / 12 步 / 246 格 KV）、流程链、两卡、收束字幕 |
| `s07-end-1024.png` | 同上 | 1024×768 | 1024 下 4 统计块/流程链/卡片完整、无横向滚动 |
| `s01-end-1024.png` | `reduced=0&scene=input&t=9.6&paused=1` | 1024×768 | 1024 下文字卡/图像框不重叠、提示词完整、字幕换行不溢出 |
| `shell-1600.png` | `reduced=0&scene=input&t=9.6&paused=1` | 1600×1320 | 完整页面壳：顶栏、舞台、字幕条、7 分幕、5 控件 + 时间读数；正常模式播放按钮可用、无减弱提示 |
| `shell-1024.png` | 同上 | 1024×1000 | 1024 页面壳无横向滚动、分幕/控件单行容纳、字幕完整 |
| `reduced-decode.png` | `reduced=1&scene=decode` | 1600×1000 | 完整终态帧（t=24）：同 `s06-end` 的内容，无扫描线/弧线 |
| `reduced-decode-t5.png` | `reduced=1&scene=decode&t=5` | 1600×1000 | 第 3 步 a 起点静态帧：query O02 环、generated=2、KV 186、无弧线、箱 B `打分中…`、回答 `灯塔立`、焦点列表空 |
| `reduced-decode-t575.png` | `reduced=1&scene=decode&t=5.75` | 1600×1000 | 第 3 步 b 静态帧：4 条弧/环（O01 弧 `.30`、O02 自环 `.28`、I14 `.26`、I13 `.16`）满显、KV 186、回答 `灯塔立`、箱 B `打分中…` |
| `reduced-frame.png` | 无参数 + `--force-prefers-reduced-motion`（本机系统 reduce 缺省同效） | 1600×1000 | `data-reduced="true"`、`data-playing="false"`、`data-t="10.00"`；第 1 幕终态静帧；进度线满格青色、无扫描线 |
| `reduced-frame-full.png` | 同上 | 1600×1320 | 完整壳下的减弱动态：播放按钮禁用、`减弱动态：仅手动分幕` 可见、时间读数 `10.0 / 10.0 s` |

> 说明：计划中的 1600×1000 舞台截图因页面总高度（顶栏 + 1552×873 舞台 + 字幕 + 分幕 + 控件）超过 1000px，字幕条下缘会被视口裁切；完整页面壳见 `shell-1600.png` / `shell-1024.png`，减弱动态禁用态见 `reduced-frame-full.png`。`s01-mid` 在 t=5.3 时为礁石阶段（reveal=0.575），计划文字称“灯塔阶段”与规格 `reveal=(t−3)/4` 不符；已按规格实现并补 `s01-lighthouse.png`（t=6.5）覆盖灯塔显现阶段。

## 7. 逐张目检与修复记录

已用 `read_image` 实际查看全部关键截图：`s01-mid`、`s01-lighthouse`、`s01-end`、`s02-mid`、`s02-end`、`s03-mid`、`s03-encode`、`s03-end`、`s03-end-1024`、`s04-mid`、`s04-end`、`s05-mid`、`s05-end`、`s05-end-1024`、`s06-intro`、`s06-step1`、`s06-step2d`、`s06-step4`、`s06-step6`、`s06-step6-1024`、`s06-step9`、`s06-step12`、`s06-end`、`s07-mid`、`s07-end`、`s07-end-1024`、`s01-end-1024`、`shell-1600`、`shell-1024`、`reduced-decode-t5`、`reduced-decode-t575`、`reduced-frame`、`reduced-frame-full`。发现并修复的问题：

1. **`setLineDash` 跨绘制泄漏（严重）**：06 幕输出行空槽 `ctx.setLineDash([5,4])` 未包在 `save/restore` 中，导致后续弧线、焦点条、进度条、小地图边框全部变成虚线。修复：所有 `setLineDash` 都用 `save/restore` 包裹（含箱 B 虚线边框），并在 `render()` 入口重置 `lineDash/globalAlpha/composite`。重截后弧线为平滑实线带光晕。
2. **06 幕输出计数标签与权重标签/弧线重叠**：`输出（已生成 n / 12）` 原在 (106,286)，被 O01/O02 权重标签覆盖；移至顶部与输入标签同行右对齐 (1234,146)，并删除旧位置。
3. **06 幕输入行与右侧面板重叠**：输入行 29 槽按原规格会压进面板 234px；改为 36×72、gap 3、pitch 39，终点 x=1234。
4. **06 幕自注意力圆环标签覆盖下一输出槽**：改为圆环正上方 (cx,286)；第 12 步与 O10 标签无碰叠，圆环与 `.12` 标签清晰。
5. **06 幕相邻权重标签偏移压住 token 行**：改为输入行仅向下 +12、输出行仅向上 −12；输出目标基线 284（不再压住槽顶端点）。
6. **06 幕焦点列表第 7 行与两行小地图标签偏挤**：行距 34→33；小地图标签拆两行并下移地图到 502..696；重截 `s06-step12` 后间距正常。
7. **01 幕薄荷绿连线穿过图像框下方说明**：将说明文字加 93% 深色垫底并移到连线之后绘制；裁切放大核对后文字完整、连线在文字板后断开。
8. **05 幕波前起点穿过流程标签**：波前起点 268→274；重截 `s05-mid` 后标签与波前分离。
9. **04 幕嵌入色带观感像三个分离小方块**：改为 16×8×3、间隔 1 的连续向量条；重截 `s04-end` 后更清晰。
10. **06 幕标题与 STEP 文本相碰、KV 副读超宽、小地图标签单行超宽**：按实测字宽分别改为 `STEP 03/12`、`每步 +6 格（6 层×1 token）`、两行小地图标签；重截确认无溢出。
11. **正常模式截图被系统 reduce 干扰**：首次 `shell-1600` 截图出现禁用播放按钮与“减弱动态”提示，排查为本机系统 reduce 默认（见第 4 节）；正常模式全部改用 `reduced=0` 重截，并补充 `reduced-frame-full.png` 作为禁用态证据。

## 8. 遗留问题与已知限制

- **系统减弱动态环境**：见第 4 节。非代码缺陷，但会影响本机直接双击打开时的默认体验（进入减弱动态模式）。README 已在“打开方式”、URL 示例、调试接口与已知限制中四处提示；后续 QA 与演示若需自动播放/动效，请在 URL 加 `reduced=0`，或在系统设置中开启动画效果。是否调整规格默认值（例如对 `?reduced=0` 以外的场景改默认）应由 captain/设计方决策，本任务未擅自偏离规格。
- **规格坐标适配**：第 3 节与 README §9.1 记录的 13 处几何/文案微调（主因是设计规格原坐标之间存在遮挡，如 06 幕输入行与面板重叠、输出标签与走廊权重标签重叠），均保持语义、数量、节拍与读数不变。建议设计方后续把这些适配回写进 spec，避免 QA 按原坐标逐像素对照时产生歧义；QA 请按“元素齐全、无重叠、数值/状态正确”判定。
- **截图视口裁切**：1600×1000 下页面壳底部超出视口；完整壳与控件态由 `shell-1600.png`、`shell-1024.png`、`reduced-frame-full.png` 覆盖。
- **计划中的 01 幕中段检查点**：按规格公式 t=5.3 尚未出现灯塔（reveal=0.575 < 0.71），已新增 `s01-lighthouse.png`（t=6.5）覆盖灯塔显现阶段；不修改 `s01-mid` 的时间。
- **功能范围**：无 `postMessage`（规格列为后续路线，README 已给出草案）；无音频/导出/多语言；1024px 以下不做手机布局；无真实模型接入。
- 未发现其他未解决问题；CDP 冒烟与静态检查全部通过，无 console error。

## 9. 下游提示

- **QA（t3）**：正常模式 URL 一律加 `reduced=0`（本机默认 reduce）；推荐确定性检查点：
  - `?reduced=0&scene=prefill&t=5.5&paused=1` → KV `73 / 174`；
  - `?reduced=0&scene=decode&t=7.35&paused=1` → 第 4 步 b、generated=3、KV 192、回答 `灯塔立在`、`data-t="7.35"`；
  - `?reduced=0&scene=decode&t=11.25&paused=1` → 第 6 步 c、箱 B `预测：O06「，」`、KV 204；
  - `?reduced=0&scene=decode&t=4.70&paused=1` → 第 2 步 d、KV `180 → 185 格`；
  - `?reduced=1&scene=decode` → t=24.00 终态；`?reduced=1&scene=decode&t=5` / `t=5.75` → 186 格 / 第 3 步 b 弧环满显；
  - 无参数 + 本机 Edge → reduced 缺省（t=10.00，`data-reduced="true"`），与 `--force-prefers-reduced-motion` 等效。
- **README / 嵌入路线（后续任务）**：README §9.1 的坐标适配与 §12 的 iframe / React 组件草案已写实；后续若需要 `postMessage`，按 README §12.1 草案实现并在 iframe 中保留 `reduced=0` 入口。
- **临时脚本**：`$env:TEMP\llm-anim-cdp.mjs`、`$env:TEMP\llm-anim-extra.mjs`、`$env:TEMP\llm-build.ps1` 与各分片文件仅用于构建/自测，未进入仓库；交付 HTML 为最终单文件。
