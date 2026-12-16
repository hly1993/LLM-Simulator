# 多模态大模型推理动画 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use subagent-driven-development (recommended) or executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 交付 `standalone/llm-process-animation.html`（单文件、零外链、`file://` 可运行的 7 幕“月夜灯塔”多模态推理示意动画，1600×900 舞台，完整交互/无障碍/URL/调试接口）与 `standalone/README.md`，不改游戏源码，并为后续嵌入预留清晰接口与说明。

**Architecture:** 单 HTML 文件内分 6 个注释区块：`[A] DATA`（`#llm-anim-data` 规范 JSON + 深冻结 + 启动不变式断言）、`[B] DRAW UTILS`、`[C] ILLUSTRATION`（程序化月夜灯塔 + 离屏切片）、`[D] SCENE RENDERERS`（7 个纯函数 `(ctx, t, env)`）、`[E] CONTROLLER`（状态机、时钟、导航、URL 解析）、`[F] SHELL`（DOM/键盘/缩放/无障碍/`window.__LLM_ANIM__`）。画面是 `(sceneId, t, reduced)` 的纯函数；Canvas 以 1600×900 逻辑坐标绘制并按 DPR 缩放；DOM 壳位于舞台下方。

**Tech Stack:** 原生 HTML5 + CSS3 + Canvas 2D + ES2020 JavaScript（IIFE，无任何第三方库/外链字体/外链图片/网络请求）；验证使用本机 Microsoft Edge headless（`--screenshot`、`--dump-dom`）、Node.js 26（数据断言与 CDP 冒烟，脚本仅放 `$env:TEMP`）。

**Spec:** `docs/superpowers/specs/2026-12-16-llm-multimodal-animation-design.md`（下文“§x.y”均指该文档章节；规范数据以 §7.7 JSON 为准）

## Global Constraints

- 仅创建/修改：`standalone/llm-process-animation.html`、`standalone/README.md`、`.superpowers/sdd/llm-multimodal-animation/` 下的 `task-2-report.md` 与 `shots/*.png`（QA 阶段另有 `qa/`、`task-3-report.md`、`qa-tools/`、`task-4-report.md`、`final-review.md`）。**禁止修改** `src/`、`server/`、`shared/`、`package.json`、`package-lock.json`、`index.html`、`vite.config.ts`、`tests/`、既有 `docs/superpowers/specs|plans` 文档、`dist/`、`.env*`。
- 不执行 `git commit` / `git push` / 依赖安装 / 构建（由 captain 统一收口）。
- 单文件零外链：不出现 `http://`、`https://`、`<link`、`@import`、`@font-face`、`src=` 外链、`fetch(`、`XMLHttpRequest`、`WebSocket`、`EventSource`、`new Image(`、`url(`（连注释里也不写这些字样，保证机检零误报）。
- 画面确定性：不使用 `Math.random`、`Date.now`、`new Date()` 参与渲染或状态；环境装饰用固定种子 PRNG（如 `mulberry32`）且运动是 `t` 的纯函数；暂停时不运行 rAF。
- 科学口径固定值：提示词 `这张图里有什么？光从哪里来？`（14 字符 → 3 次合并 → 11 文本 token T01–T11）；插画 4×4=16 patch（P01–P16）↔ 16 图像 token（I01–I16）；2 模板（S01 位置 1、S02 位置 29）+ 11 文本 + 16 图像 = 29 tokens；预填充 6 层 × 29 = 174 格 KV；解码 12 步（每步 1 token、+6 格 KV）→ 输出 O01–O12、终态 KV 246 格；输出句 `灯塔立在礁石上，塔顶的光扫过夜海。`（17 字符）；每步注意力权重和 = 1.00。
- 幕表固定：`input`(10s) / `tokenize`(14s) / `vision`(16s) / `fuse`(12s) / `prefill`(18s) / `decode`(24s) / `output`(14s)，总长 108s。
- 色板固定：底 `#060910`、正文 `#d7e3f4`、文本 token `#a98bfa`、图像 token `#7ce38b`、注意力/当前步/焦点 `#f5a43c`、输出 `#46d6e4`、弱文字 `#8598b8`；语义色不得串用。
- 舞台逻辑坐标 1600×900（16:9），内容安全区 `x∈[64,1536]`、`y∈[140,824]`；关键文字 ≥18px 逻辑像素；DOM 控件全部原生 `<button type="button">` 且中文 `aria-label`；`:focus-visible` 可见。
- 规范 JSON 必须与 spec §7.7 逐值一致；启动断言失败即抛错（正常情况不得触发）。
- 验证工具：`$edge = 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'`；`$uri = ([System.Uri](Resolve-Path 'standalone\llm-process-animation.html').Path).AbsoluteUri`；统一加 `--headless=new --disable-gpu --hide-scrollbars --no-first-run --user-data-dir="$env:TEMP\edge-llm-anim"`（截图再加 `--window-size=1600,1000`（或 `1024,768`）与 `--virtual-time-budget=1200`）。
- 文档（含本计划、README、报告）不得出现未决标记或空项；所有值、时间、文案、命令写实。

## Review Focus

1. **非法/越界 URL 参数**（`?scene=nope&t=-5&paused=1`、`?scene=decode&t=999&paused=1`、`?scene=prefill`）：应回退第 1 幕、钳制 `t` 到 `[0, 时长]`、无异常，且 `data-*` 与画面一致。→ Task 1 Step 6、Task 6 Step 2 覆盖。
2. **快速切幕/长按方向键/跨幕边界暂停恢复/后台回来大 `dt`**：不得重复启动 rAF、跳过整幕或让 `t` 越界；`dt` 上限 0.1s 并循环消耗剩余时间。→ Task 1 Step 4/6、Task 5 Step 3、Task 6 CDP 覆盖。
3. **焦点在控件上按 Space/←/→**：Space 应由原生按钮激活且不双重触发；全局 Space 仅在非交互目标上生效；修饰键与输入控件不拦截。→ Task 1 Step 5/6、Task 6 CDP 覆盖。
4. **reduced-motion + 显式 `t` / 系统偏好**（`?reduced=1&scene=decode&t=5`、`--force-prefers-reduced-motion` 无参数）：静帧渲染对应 `t`、无自动播放、播放按钮禁用且提示可见、无 rAF、手动分幕显示终态 `t=duration`。→ Task 1 Step 4/6、Task 5 Step 3、Task 6 CDP 覆盖。
5. **运行中缩放/DPR 变化与首屏字体未就绪**：从 1600 缩到 1024 再放大时保持当前幕与时间、按新尺寸重绘清晰、不拉伸；`ResizeObserver` 在 `DOMContentLoaded` 后触发一次首绘，避免 0 尺寸画布。→ Task 1 Step 4、Task 5 Step 2/3 覆盖。

---

## 文件清单

| 路径 | 动作 | 责任 |
|---|---|---|
| `standalone/llm-process-animation.html` | Create | Task 1–5 逐步写成；单文件交付物 |
| `standalone/README.md` | Create | Task 6；按 spec §11.4 12 章节编写 |
| `.superpowers/sdd/llm-multimodal-animation/shots/*.png` | Create | Task 1–6 验证截图（1600×1000、1024×768、reduced） |
| `.superpowers/sdd/llm-multimodal-animation/task-2-report.md` | Create | Task 6；实现摘要、自测命令、截图清单、遗留问题 |
| `docs/superpowers/specs/2026-12-16-llm-multimodal-animation-design.md` | Read-only | 设计规格（本计划唯一真相来源） |
| `src/styles/tokens.css` | Read-only | 仅对齐色板，不修改、不在 HTML 中引用 |
| `$env:TEMP\llm-anim-cdp.mjs` | 临时文件（不入库） | Task 6 CDP 冒烟脚本 |

## 验证模板（各 Task 引用）

**V1 静态与数据自检**

```powershell
$p='standalone\llm-process-animation.html'
$bad = Select-String -Path $p -Pattern 'https?://|<link\b|@import|@font-face|fetch\(|XMLHttpRequest|WebSocket|EventSource|new Image\(|Math\.random|Date\.now|new Date\(|\bsrc\s*=|<img\b|<video\b|<audio\b|<iframe\b' -AllMatches
if ($bad) { $bad | ForEach-Object { "$($_.LineNumber): $($_.Line.Trim())" } } else { 'OK: no external refs / nondeterministic APIs' }
node -e 'const fs=require("fs");const h=fs.readFileSync("standalone/llm-process-animation.html","utf8");const m=h.match(/<script id="llm-anim-data" type="application\/json">([\s\S]*?)<\/script>/);if(!m)throw new Error("data block missing");const d=JSON.parse(m[1]);console.log(JSON.stringify({text:d.textTokens.length,patches:d.patches.length,seq:d.sequence.length,out:d.outputTokens.length,attn:d.attention.length,sums:d.attention.map(r=>r.targets.reduce((a,t)=>a+t.weight,0).toFixed(2))}))'
```

预期：第一行输出 `OK: no external refs / nondeterministic APIs`；第二行输出 `{"text":11,"patches":16,"seq":29,"out":12,"attn":12,"sums":["1.00","1.00","1.00","1.00","1.00","1.00","1.00","1.00","1.00","1.00","1.00","1.00"]}`。

**V2 截图（Edge headless）**

```powershell
$edge='C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'
$uri=([System.Uri](Resolve-Path 'standalone\llm-process-animation.html').Path).AbsoluteUri
New-Item -ItemType Directory -Force -Path '.superpowers\sdd\llm-multimodal-animation\shots' | Out-Null
& $edge --headless=new --disable-gpu --hide-scrollbars --no-first-run --user-data-dir="$env:TEMP\edge-llm-anim" --window-size=1600,1000 --virtual-time-budget=1200 --screenshot="$PWD\.superpowers\sdd\llm-multimodal-animation\shots\s01-end.png" "${uri}?scene=input&t=9.5&paused=1"
```

随后用 `read_image` 逐张查看。1024 视口把 `--window-size=1600,1000` 换成 `--window-size=1024,768`。若 Edge 首次运行报 profile 占用，改用新的 `--user-data-dir="$env:TEMP\edge-llm-anim-2"`。预期：PNG 生成且尺寸非零；画面完整、无裁切/重叠/横向滚动（1024 图）。

**V3 DOM 状态检查（Edge `--dump-dom`）**

```powershell
$edge='C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'
$uri=([System.Uri](Resolve-Path 'standalone\llm-process-animation.html').Path).AbsoluteUri
& $edge --headless=new --disable-gpu --no-first-run --user-data-dir="$env:TEMP\edge-llm-anim" --virtual-time-budget=1200 --dump-dom "${uri}?scene=decode&t=7.35&paused=1" 2>&1 | Select-String -Pattern 'data-scene-id="[^"]+"|data-scene-index="[^"]+"|data-t="[^"]+"|data-playing="[^"]+"|data-reduced="[^"]+"|id="scene-title"[^>]*>[^<]+' -AllMatches | ForEach-Object { $_.Matches.Value } | Sort-Object -Unique
```

预期：输出包含 `data-scene-id="decode"`、`data-scene-index="6"`、`data-t="7.35"`、`data-playing="false"`、`data-reduced="false"`、`id="scene-title">06 · 自回归解码`。（Edge 的 stderr 会打印无害的环境错误行，命令中的 `2>&1` 用于稳定捕获 stdout；忽略这些非 DOM 行即可。）

---

### Task 1: 单文件骨架 — 页面壳、规范数据、控制器与调试句柄

**Files:**
- Create: `standalone/llm-process-animation.html`

**Interfaces:**
- Consumes: spec §4.1、§5.1–§5.4、§7.7、§8、§10。
- Produces（后续 Task 依赖，名称与签名固定）：
  - `#llm-anim-data`（`<script type="application/json">`，内容逐值等于 spec §7.7）。
  - `const DATA = deepFreeze(JSON.parse(document.getElementById('llm-anim-data').textContent))`；`function assertInvariants(data)`（spec §10.3 十条，失败 `console.error` 后抛出以 `LLM_ANIM_DATA_INVALID` 开头的 `Error`）。
  - 绘制工具：`mulberry32(seed) → () => number`、`clamp(v,a,b)`、`lerp(a,b,p)`、`easeOutCubic(p)`、`easeInOutCubic(p)`、`roundRect(ctx,x,y,w,h,r)`、`withAlpha(hex,a)`、`drawGlow(ctx,x,y,r,color,alpha)`、`drawCornerBrackets(ctx,x,y,w,h,color,size)`、`drawTypeToken(ctx,x,y,w,h,id,type,state)`（`type ∈ 'template'|'text'|'image'|'output'`，`state ∈ 'filled'|'empty'|'preview'|'active'`）。
  - 舞台：`drawBackground(ctx, scene, t, env)`、`drawStageChrome(ctx, scene, t, env)`、`const SCENE_RENDERERS = { input, tokenize, vision, fuse, prefill, decode, output }`，渲染器签名 `(ctx, t, env)`；`env = { reduced, artCanvas, width: 1600, height: 900 }`；`makeArtCanvas()` 在 Task 2 定义。
  - 控制器：`createController({ data, onRender })` 返回 `{ init, getState, goTo, play, pause, setSpeed, replay, next, prev, destroy }`；`goTo(sceneIdOrNumber, t=0)` 失败抛 `RangeError`。
  - 壳：`window.__LLM_ANIM__ = Object.freeze({ version:'1.0.0', goTo, play, pause, setSpeed, getState })`（是页面唯一全局）。
  - 固定 DOM ID：`#app`、`#stage`、`#scene-summary`、`#scene-counter`、`#scene-title`、`#caption-text`、`.scene-tab[data-scene]`、`#btn-play`、`#btn-prev`、`#btn-next`、`#btn-replay`、`#btn-speed`、`#time-readout`、`#reduced-hint`。

- [ ] **Step 1: 写 HTML 骨架、CSS 与页面壳 DOM**

  - 按 spec §5.1 写完整 DOM（`lang="zh-CN"`、meta、title；顶栏、`.stage-frame > canvas#stage`、`.caption-bar`、`.scene-tabs` 7 个按钮（01 输入 / 02 分词 / 03 视觉编码 / 04 合流 / 05 预填充 / 06 解码 / 07 输出）、`.controls` 5 个按钮 + `#time-readout` + hidden 的 `#reduced-hint`、`.sr-only#scene-summary`）。
  - CSS 按 spec §4.1 色板与 §5.3 写出全部变量、布局、`.sr-only`、`:focus-visible`、按钮禁用态、`html[data-reduced="true"] *, html[data-reduced="true"] *::before, html[data-reduced="true"] *::after { animation: none !important; transition: none !important; }` 及 `@media (prefers-reduced-motion: reduce)` 等价规则；`body` 24px 微网格；`.stage-frame` 16:9 + `max-width:1600px`。
  - 文件先留出 `[A]`–`[F]` 六个注释块与 `#llm-anim-data` 位置，不写入任何未完成标记字样。

- [ ] **Step 2: 嵌入规范 JSON 与不变式断言**

  - 把 spec §7.7 的 JSON 对象逐值复制进 `<script id="llm-anim-data" type="application/json">`（保持单行/多行不影响解析，字符串里不得出现 `</script>`；本数据不含）。
  - 在 `[A]` 实现深冻结与 `assertInvariants(data)`，逐条实现 spec §10.3 的 10 组断言（数量、拼接、合并、patch 行列与 imageTokens 对应、sequence 顺序、position、output 拼接与 17 字符、attention 的 query/target/权重和/降序/因果目标、prefill/decode 等式、scenes 连续字幕与时长和 108、qa 答案拼接）。
  - 启动时调用 `assertInvariants(DATA)`。

- [ ] **Step 3: 实现绘图工具、背景、舞台 chrome 与 7 个场景的最小渲染器**

  - `[B]` 实现 Interfaces 列出的工具函数；字体常量 `FONT = '"Cascadia Mono","JetBrains Mono","IBM Plex Mono",Consolas,"Noto Sans Mono CJK SC","Microsoft YaHei",monospace'`。
  - `drawBackground(ctx, scene, t, env)` 按 spec §4.3 L0/L3：底色、40px 网格（静态离屏缓存）、暗角、36 个固定种子粒子（位置/漂移为 `t` 纯函数；`t` 在 spec 中直接取幕内时间；reduced 时位置固定为 `t=0` 的种子位置）、扫描线（仅 `!reduced`，8s 周期，`opacity .06`）。
  - `drawStageChrome(ctx, scene, t, env)`：眉题 `MULTIMODAL INFERENCE · 示意动画`、标题 `0N · 幕标题`、右上 `SCENE 0N / 07` 与示意徽标、幽灵幕号（在内容层之下：可由 `drawBackground` 末尾绘制）、底栏分隔线/进度线/左右固定文案（spec §4.3 坐标）。
  - `SCENE_RENDERERS` 7 个键先注册为空函数（主渲染流水线统一调用 `drawBackground` 与 `drawStageChrome`），各幕具体图示在 Task 2–5 填入。

- [ ] **Step 4: 实现控制器 `[E]`**

  - 状态：`{ sceneIndex, t, playing, speed, reduced }`；常量 `SPEEDS = [0.5, 1, 1.5, 2]`、`DEFAULT_SPEED = 1`。
  - `parseUrl(search)` 严格按 spec §8.4 规则实现：scene id/1–7 解析（非法回退 0）、t 解析与钳制（NaN→0）、paused/reduced 布尔解析、初始化优先级 1–5。URL 含任一参数且非 reduced 时默认暂停（仅 `paused=0` 播放）；无参数且非 reduced 自动播放；reduced 无 `t` 且给 `scene` → `t=duration`，无参数 → 第 1 幕 `t=10`，给 `t` → 该 `t` 静态帧。
  - 时钟：`play()` 在 `!reduced` 且未播放时启动唯一 rAF 循环（`rafId` 守卫，禁止重复启动）；`frame(ts)` 计算 `dt = Math.min((ts - last)/1000, 0.1) * speed`，`last = ts`，`advance(dt)`：循环扣除当前幕剩余时长并推进下一幕，末幕到 `duration` 时 `t = duration, playing = false`；每帧调用 `onRender()`；`pause()` 取消 rAF 并 `last = null`。
  - 播放态边界规则按 spec §8.2：`play()` 在结束态（末幕 `t===duration`）→ 第 1 幕 `t=0, playing=true`；暂停在某幕末尾 `t===duration`（非末幕）→ 下一幕 `t=0` 播放；`replay()` 正常模式回第 1 幕 `t=0, playing=true`，reduced 回第 1 幕 `t=duration, playing=false`；`next()/prev()`/分幕跳转：正常模式目标幕 `t=0` 保持 `playing`，reduced 目标幕 `t=duration, playing=false`；末幕 `next`/首幕 `prev` 不动作；reduced 下 `play()` 为空操作。
  - `goTo(scene, t=0)`：暂停后跳转并渲染；`scene` 接受幕 id 或数字 1–7（非整数/越界/未知 id 抛 `RangeError`）；`t` 非有限数抛 `RangeError`，否则钳制 `[0, duration]`；返回 `getState()` 快照。
  - `setSpeed(n)`：仅接受 `0.5|1|1.5|2`（严格数值比较，其他含字符串/NaN 抛 `RangeError`）；返回快照。
  - `getState()`：返回新对象 `{ sceneId, sceneIndex, sceneNumber, sceneTitle, t, duration, playing, speed, reduced, sceneCount: 7, totalDuration: 108 }`（深拷贝语义，外部修改不影响内部）。
  - `getCaption(scene, t)`：按 spec §7.6 取 `from ≤ t < to` 的字幕，`t === duration` 取最后一条；`advance`/`goTo` 不直接写 DOM。
  - 媒体查询监听：URL 未显式给 `reduced` 时监听 `matchMedia('(prefers-reduced-motion: reduce)')` 的 `change`；切到 reduced 时立即 `pause()`、按钮禁用并渲染，切回正常模式不自动播放、保持当前幕与 `t`。

- [ ] **Step 5: 实现页面壳 `[F]` 与启动流程**

  - 渲染流水线 `render()`：
    1. 读取控制器状态与当前场景；
    2. 同步画布尺寸（`resize()` 只重设 `canvas.width/height`，绘制时 `ctx.setTransform(canvas.width/1600, 0, 0, canvas.height/900, 0, 0)`）；
    3. 清空并依次调用 `drawBackground` → `SCENE_RENDERERS[scene.id](ctx, t, env)` → `drawStageChrome`（背景负责幽灵幕号）；
    4. 更新 DOM：`#app` 的 `data-scene-id / data-scene-index（1 起）/ data-t（toFixed(2)）/ data-playing / data-speed / data-reduced`（仅在值变化时写）；`html[data-reduced]`；`#scene-counter`（`0N / 07`）；`#scene-title`（`0N · 标题`）；`#caption-text`（仅在文本变化时写）；`#scene-summary`（切幕时写 `scene.summary`）；`#stage` 的 `aria-label`（切幕时写 `第 N 幕 标题 示意画面`）；7 个 tab 的 `aria-current="step"` 仅当前幕有；`#btn-prev.disabled = sceneIndex === 0`、`#btn-next.disabled = sceneIndex === 6`；`#btn-play` 文案/`aria-label`/`disabled`（reduced 时 `disabled`、`aria-label="减弱动态模式下仅手动分幕"`；结束态 `重播`/`aria-label="重播（空格）"`；播放中 `暂停`/`aria-label="暂停播放（空格）"`；暂停未结束 `播放`/`aria-label="开始播放（空格）"`）；`#btn-speed` 文案 `速度 ×N` 与 `aria-label="播放速度 N 倍，点击切换为 M 倍"`；`#reduced-hint.hidden = !reduced`；`#time-readout` 文本 `${t.toFixed(1)} / ${duration.toFixed(1)} s`。
  - 事件绑定：分幕按钮点击、5 个控制按钮点击；`document.addEventListener('keydown', …)` 按 spec §8.3（Space 在事件目标为 `button/a/input/select/textarea` 时不拦截，否则 `preventDefault()` 切换播放；reduced 下 Space 无效；`ArrowLeft/ArrowRight` 无修饰键时切幕并 `preventDefault()`；`r/R` 重播；带 `ctrl/meta/alt` 不拦截；`event.repeat` 时忽略 Space 与 R；输入控件聚焦不触发）。
  - 尺寸：`ResizeObserver` 观察 `.stage-frame`（并在 `window.resize` 兜底），回调中重算 `canvas.width/height`（`dpr = Math.min(window.devicePixelRatio || 1, 2)`，宽高按 `rect.width*dpr`、`rect.height*dpr` 取整、最小 1）并立即 `render()`；启动时若 `rect.width === 0` 则在下一帧重试一次。
  - 启动：`assertInvariants` → 读 `location.search` → `controller.init()` → 绑定事件与观察器 → `resize()` → `render()`；最后定义 `window.__LLM_ANIM__`（方法内部捕获 controller，不暴露 state 引用）。

- [ ] **Step 6: 验证骨架（静态 + JSON + DOM 状态）**

  - 运行 V1（预期见模板）。
  - 运行 V3 检查 7 组 URL，逐条预期：

    | URL 参数 | 预期关键输出 |
    |---|---|
    | `?scene=decode&t=5&paused=1` | `data-scene-id="decode"`、`data-scene-index="6"`、`data-t="5.00"`、`data-playing="false"`、`data-speed="1"`、`data-reduced="false"`、标题 `06 · 自回归解码` |
    | `?scene=nope&t=-5&paused=1` | `data-scene-id="input"`、`data-t="0.00"`、`data-playing="false"` |
    | `?scene=decode&t=999&paused=1` | `data-scene-id="decode"`、`data-t="24.00"` |
    | `?scene=tokenize&t=5`（无 paused） | `data-scene-id="tokenize"`、`data-t="5.00"`、`data-playing="false"` |
    | `?paused=0` | `data-scene-id="input"`、`data-playing="true"` |
    | `?reduced=1&scene=output` | `data-scene-id="output"`、`data-t="14.00"`、`data-reduced="true"`、`data-playing="false"`；DOM 中 `id="btn-play"` 带 `disabled`、`id="reduced-hint"` 无 `hidden` |
    | `?scene=prefill&paused=1` | `data-scene-id="prefill"`、`data-t="0.00"` |

  - 运行 V2 截 `s00-shell-1600.png`（`?scene=input&t=9.5&paused=1`，1600×1000）与 `s00-shell-1024.png`（同 URL，1024×768），用 `read_image` 检查：顶栏/舞台/字幕/分幕/控件齐全，无横向滚动、无重叠、字幕完整。预期：两张均通过；若发现布局溢出，调整 CSS 后重截。

---

### Task 2: 程序化插画与场景 01–03（输入 / 分词 / 切块与视觉编码）

**Files:**
- Modify: `standalone/llm-process-animation.html`（`[B][C][D]` 中的插画与 `input`、`tokenize`、`vision` 渲染器）

**Interfaces:**
- Consumes: Task 1 的 `DATA`、绘图工具、`SCENE_RENDERERS` 注册点、`env`。
- Produces:
  - `drawLighthouse(ctx, x, y, w, h, reveal, opts)`，`opts = { reduced:boolean, beamAngle?:number }`（缺省按 spec §4.4 计算光束角）。
  - `makeArtCanvas()`：返回 640×360 离屏 canvas（`reveal=1`、`reduced=true`、固定光束角），懒创建并缓存在壳/渲染环境里；`env.artCanvas` 由壳传入。
  - `SCENE_RENDERERS.input`、`SCENE_RENDERERS.tokenize`、`SCENE_RENDERERS.vision`（纯函数 `(ctx, t, env)`，坐标与节拍严格按 spec §6.1–§6.3）。

- [ ] **Step 1: 实现 `drawLighthouse` 与 `makeArtCanvas`**

  - 按 spec §4.4 逐元素实现：夜空渐变、36 星点（种子固定，非 reduced 时按 `t` 闪烁；reduced 固定亮度）、远云、满月+月晕、海面+波纹+月光倒影、礁石剪影+浪花、灯塔（塔基/塔身梯形+双环带/廊台/灯室/塔顶/光晕）、光束（基线指向 `(1.0, 0.47)`，非 reduced 时 `beamAngle = base + 6°×sin(0.9×(t−7.0))`，`t<7` 或 reduced 用 base）、海面光斑、前景浪。
  - `reveal` 分段严格按 spec §4.4 的 6 段阈值（0–0.14、0.14–0.34、0.34–0.51、0.51–0.71、0.71–0.94、0.94–1.0），各段内用 `easeOutCubic` 或线性淡入；`reveal=1` 时全部元素以最终 alpha 绘制。
  - `makeArtCanvas()` 创建 640×360 离屏 canvas，调用 `drawLighthouse(offCtx, 0, 0, 640, 360, 1, { reduced: true })`。
  - 自检要点（用插画坐标对照 spec §7.3）：灯室在 (0.37w, 0.385h) 即 patch P06 内；塔身在 P10；塔基/礁石在 P14；满月在 P04；主光束穿过 P07/P08；海面光斑在 P11；礁石左缘 P09/P13；海面与浪线 P11/P12/P15/P16。

- [ ] **Step 2: 实现 `input` 渲染器（spec §6.1）**

  - 左文字卡、右图像框及角标、逐字打字（14 字 × 0.14s，1.0–3.0s）、插画 `reveal=(t−3)/4` 实时绘制（3.0–7.0s；7.0 后光束按 `t` 摆动；reduced 时固定角）、两条连接线（7.0–8.2）、胶囊亮起与角标闪烁（8.2–9.0）、9.0–10.0 保持终态。
  - 所有标签文案逐字用 spec §6.1 与 §3.2。

- [ ] **Step 3: 实现 `tokenize` 渲染器（spec §6.2）**

  - 字符行 14 格（位置/序号/字号）、文本 token 行 11 格、底部统计条、示意说明与右上动态步骤标签。
  - 节拍：字符错峰出现 `[0,1.4)`；合并 #1 `[2.0,3.2)`（字符 1–2 → T01）、#2 `[4.4,5.6)`（字符 6–7 → T05）、#3 `[6.8,8.0)`（字符 11–12 → T09）；未合并 8 个 token 于 `[8.0,9.0)` 错峰落位；统计条 `[9.0,11.0)` 淡入并高亮 `11 文本 token`；`[11.0,14.0)` 终态。
  - 合并对用琥珀描边（当前焦点），已合并字符留 35% 透明度 + 紫色括线；右上步骤标签按 spec 逐字切换。

- [ ] **Step 4: 实现 `vision` 渲染器（spec §6.3）**

  - 左 4×4 网格（640×360 区域，每格 160×90）绘制 `env.artCanvas`，网格线覆盖，patch 标签 `P01`–`P16` 带深色底垫；左下三行说明与动态选中标签；右管线两箱（ViT、线性投影层）+ 两段连线 + 标签 `16 patch → 16 图像 token`；右 4×4 token 网格（84×84，缩略图 68×38 来自 `drawImage(artCanvas, sx, sy, 160, 90, …)` + ID `I01`–`I16`）。
  - 节拍：网格线 `[0,2.0)` 画出；编号高亮窗 `[2.0+0.3(k−1), 2.0+0.3k)`（k=1..16），动态标签同步显示语义；`[7.0,10.0)` 7.0–7.8 切片分离、7.8–9.0 管线高亮出现；编码流水窗 `[10.0+0.18(k−1), 10.0+0.18k)`，左块脉冲 → 薄荷绿光点经管线 → 右侧第 k 槽弹入缩略图+ID；`[13.0,16.0)` 终态。

- [ ] **Step 5: 截图验证场景 01–03**

  - 用 V2 截以下图并逐张 `read_image` 检查（预期：元素齐全、无重叠/裁切、P06/P10/P14 画面与语义一致、16 张缩略图与 16 个 patch 切片一致、标签无溢出）：

    | 文件 | URL 参数 | 检查点 |
    |---|---|---|
    | `s01-mid.png` | `?scene=input&t=5.3&paused=1` | 插画显现到灯塔阶段、提示词已打完、连接线未出现 |
    | `s01-end.png` | `?scene=input&t=9.6&paused=1` | 完整插画+光束、两连接线、胶囊亮起、终态字幕 |
    | `s02-mid.png` | `?scene=tokenize&t=6.0&paused=1` | 合并 #2 完成态：T01/T05 已落位、字符 6–7 降透明、右上步骤标签为 `BPE 合并 #2/3 完成` |
    | `s02-end.png` | `?scene=tokenize&t=12.5&paused=1` | 11 token 全在、统计条高亮、示意说明可见 |
    | `s03-mid.png` | `?scene=vision&t=4.6&paused=1` | 4×4 网格、编号高亮到 P09 附近、左下动态语义 |
    | `s03-encode.png` | `?scene=vision&t=11.5&paused=1` | 管线高亮、部分图像 token 已生成、流水光点可见 |
    | `s03-end.png` | `?scene=vision&t=14.5&paused=1` | 16 图像 token 全亮、缩略图与 patch 对应、终态标签 |
    | `s03-end-1024.png` | 同 `s03-end`，`--window-size=1024,768` | 1024 宽下无横向滚动、文字可读、网格不重叠 |

  - 若有问题修复后重截，直到全部通过；同时复跑 V1 确认仍输出预期结果。

---

### Task 3: 场景 04 嵌入合流与场景 05 预填充

**Files:**
- Modify: `standalone/llm-process-animation.html`（`[D]` 中 `fuse`、`prefill` 渲染器）

**Interfaces:**
- Consumes: Task 1 的 `DATA`、绘图工具、`drawTypeToken`；seed 粒子与 chrome 流程不变。
- Produces: `SCENE_RENDERERS.fuse`、`SCENE_RENDERERS.prefill`（纯函数 `(ctx, t, env)`，严格按 spec §6.4–§6.5）。

- [ ] **Step 1: 实现 `fuse` 渲染器（spec §6.4）**

  - 顶部来源区（左文本 11 chip 两排、中模板 2 chip、右图像 4×4 小格）；29 槽（起始 x=106、pitch 48、w=44、h=72、y=390..462）；位置号 1..29；四个分组括线与标签；嵌入向量条（y=560..586）；说明文字与底部等式/副行。
  - 飞入时序按公式：S01 `[2.0,2.35]`；T_k 起点 `2.4+0.18(k−1)`、时长 0.30s；I_k 起点 `4.6+0.13(k−1)`、时长 0.26s；S02 `[6.70,7.00]`；曲线用二次贝塞尔，飞行期间绘制移动 chip，落位后槽填满并闪亮 0.15s；来源 chip 离开后降为 35% 透明。
  - 嵌入条：槽 j（0..28）起点 `7.2+0.06j`、持续 0.3s；等式 9.6 淡入；10.0–11.2 高亮带自左向右扫过 29 槽一次，`29 tokens` 加 3px 琥珀下划线；11.2–12.0 终态。

- [ ] **Step 2: 实现 `prefill` 渲染器（spec §6.5）**

  - 顶部 29 紧凑格（x=88..1012、y=164..208、pitch 32、w=28、h=44）；6 条层带（x=168..1040、h=52、y_i=280+(i−1)×76，L1..L6 标签在 x=132）；29 条竖直通道线；并行徽标（x 中心 916、y 中心 244 区域）与右上预测提示（15.5 后出现）；底部对比条两 chip。
  - 波前与层激活：波前 y 由 268→724 在 `[3.0,9.0]` 线性移动（每层 1s）；层 i 激活窗 `[3+(i−1), 4+(i−1))`（i=1..6），激活时层带/标签/行标签转琥珀调；2.0–3.0 29 条通道同时点亮（并行感）。
  - KV 面板（x=1088..1536）：网格起点 `(1140,264)`、cell `11×30`、列 pitch 13、行 pitch 38、行标签 x=1128 右对齐；单元格填充条件 `t >= 3.0+(i−1)+(j−1)/29`（i=1..6，j=1..29）；新填格 0.15s 亮度衰减；读数 `KV n / 174` 实时等于已填格数，`t≥9.0` 时 `174 / 174` 且转 `#7ce38b` 并 0.4s 光晕脉冲；10.0 起缓存说明淡入。
  - 对比条：12.0–12.8 淡入，12.8–13.4 左 chip 琥珀描边闪烁，13.4–14.0 右 chip 青描边闪烁；15.5–18.0 位置 29 琥珀框 + 提示淡入；17.0 后保持终态（注意 `t=17.5`、`t=18.0` 的终态一致）。

- [ ] **Step 3: 截图与计数验证**

  - 用 V2 截以下图并逐张 `read_image` 检查（预期：29 槽顺序与 ID 正确、29 个嵌入条齐全、无重叠；KV 网格 6×29=174 清晰可数、读数与填充一致；对比条文字完整）：

    | 文件 | URL 参数 | 检查点（预期） |
    |---|---|---|
    | `s04-mid.png` | `?scene=fuse&t=5.2&paused=1` | 飞行中：文本 token 已落位、图像 token 正在飞入；位置号/括线已就位 |
    | `s04-end.png` | `?scene=fuse&t=11.5&paused=1` | 29 槽全满（S01 + T01–T11 + I01–I16 + S02）、29 个嵌入条、等式 `2 + 11 + 16 = 29 tokens` 与副行可见 |
    | `s05-mid.png` | `?scene=prefill&t=5.5&paused=1` | 波前在 L3；KV 读数应为 **73 / 174**（L1、L2 各 29 格全满 + L3 前 15 格 = 73）；L4–L6 未激活；流程区有 29 条通道线 |
    | `s05-end.png` | `?scene=prefill&t=17.0&paused=1` | KV `174 / 174` 转薄荷绿、6 行 29 列全满、对比条两 chip 可见、位置 29 高亮与预测提示可见 |
    | `s05-end-1024.png` | 同 `s05-end`，`--window-size=1024,768` | 1024 宽下 KV 面板与流程区不重叠、无横向滚动、读数可读 |

  - V3 复核：`?scene=prefill&t=5.5&paused=1` 输出 `data-t="5.5"` 对应 `data-t="5.50"`、`data-scene-id="prefill"`；`?scene=fuse&t=11.5&paused=1` 输出 `data-t="11.50"`。
  - 若中段 KV 读数不是 73：按公式核对 `t_fill` 实现与读数统计（读数必须等于已填格数），修正后重截 `s05-mid.png`。

---

### Task 4: 场景 06 自回归解码

**Files:**
- Modify: `standalone/llm-process-animation.html`（`[D]` 中 `decode` 渲染器）

**Interfaces:**
- Consumes: Task 1 的 `DATA`（`attention`、`outputTokens`、`decode` 常量、`decode` 字幕）、绘图工具、`drawTypeToken`。
- Produces: `getDecodeFrame(t)`（或等价内部函数）与 `SCENE_RENDERERS.decode(ctx, t, env)`；步骤时间函数严格按 spec §6.6，子拍边界 `a:[0,0.35) b:[0.35,0.90) c:[0.90,1.35) d:[1.35,1.60) e:[1.60,1.75)`。

- [ ] **Step 1: 实现步骤解析与静态布局**

  - `getDecodeFrame(t)` 按 spec §6.6 公式返回 `{ mode:'intro'|'step'|'terminal', step, query, off, sub, generated, kvCount }`：
    - `t >= 22.5` → terminal（step=12, generated=12, kvCount=246, 无弧）；
    - `t < 1.5` → intro（step=0, generated=0, kvCount=174, 无查询/弧）；
    - 否则 `s = min(12, floor((t-1.5)/1.75)+1)`、`off = t - (1.5+(s-1)*1.75)`、`sub` 按 0.35/0.90/1.35/1.60 划分、`generated = (sub==='d'||sub==='e') ? s : s-1`、`kvCount = 174 + 6*generated`、`query = s===1 ? 'S02' : outputTokens[s-2].id`。
  - 静态布局按 spec §6.6：输入行 29 槽（x=106 起 pitch 48、y=160..232，含 ID 与类型色）、输出行 12 槽（x=106 起 pitch 94、y=300..368，已生成显示 ID+文本）、回答句区（基线 `(106,456)` 34px 青色）、步骤大读数（基线 `(106,592)` 52px）、查询/预测双箱（y=620..692；A x=106..486、箭头 486..566、B x=566..946）、进度条 12 段（y=762..772、pitch 94）、右侧面板（x=1260..1536：标题、STEP、焦点列表、4×4 小地图、KV 读数）。

- [ ] **Step 2: 实现子拍动画与注意力走廊弧线**

  - 子拍行为逐项按 spec §6.6 表格实现：a 查询槽琥珀环脉冲 + 箱 A 更新 + 输出槽预告；b 弧/环生长 + 焦点列表逐行填入 + 小地图光晕 + 箱 B `打分中…` + 箭头流动点；c 箱 B `预测：O_s「文本」` + 输出槽青色实线预告；d 写入输出槽与回答句 + KV +6 + 进度段转青；e 保持并让弧/环渐隐。
  - 弧线走廊规则（spec §6.6，全部落在 `y∈[232,300]`）：
    - 锚点：输入行槽底边中点 `(106+48(i−1)+22, 232)`；输出行槽顶边中点 `(106+94(k−1)+42, 300)`；
    - 起点：第 1 步 `(1472,232)`（S02）；第 s≥2 步输出行第 s−1 槽顶边；
    - 终点：输入行目标底边、输出行目标顶边；
    - 控制点：第 1 步 `((xq+xt)/2, 232+34+min(0.04|dx|,22))`；输出→输入 `((xq+xt)/2, 246+min(0.04|dx|,12))`；输出→输出 `((xq+xt)/2, 300−20−min(0.05|dx|,26))`；
    - 线宽 `1.5+4.5w`、alpha `0.30+0.65w`、起止 4px 圆点；按权重降序错峰：目标 k（按权重降序，0 起）起始 `off = 0.35+0.04k`，生长 0.25s，`easeOutCubic` 截取弧长；e 子拍 `1.60–1.75` 整体线性渐隐到 0；
    - 自身目标（ID == query，如第 2 步 O01）：以槽中心 (x, 334) 画半径 25 圆环，`lineWidth=3+4w`、alpha `0.45+0.55w`，权重标在 `(cx+30, 316)`；
    - 权重标签 `.26` 格式（去前导 0）：输入行目标在 `(xt, 250)`，输出行目标在 `(xt, 288)`，底垫 36×22 `rgba(6,9,16,0.82)`；相邻标签 x 间距 <40px 时上下交替偏移 12px。
  - 右侧焦点列表：行基线 `232+k×34`，按权重降序显示 `ID + 短名（DATA.patches[].short / 对 T/S/O 用其文本或标签） + 琥珀条(宽 88×w/0.55) + 权重`；小地图 4×4 patch 命中时按权重加琥珀描边/光晕；KV 读数显示 `174 → 180` 形式的当前步前→后（d 子拍递增；非 d 子拍显示已完成计数）；终态隐藏焦点列表，显示 `解码完成 · 12 步串行`。
  - 回答句 = `outputTokens.slice(0, generated).map(o => o.text).join('')`；进度条：已完成段青、当前步段琥珀（a–e 期间）、未来段暗；终态 12 段全青。

- [ ] **Step 3: 截图验证解码多步与终态**

  - 用 V2 截以下图并逐张 `read_image` 检查（预期见下表；弧线全部位于两行之间的走廊内、不遮 ID；权重标签清晰；自注意力画圆环）：

    | 文件 | URL 参数 | 预期（步/子拍、生成数、KV、焦点、句子） |
    |---|---|---|
    | `s06-intro.png` | `?scene=decode&t=0.8&paused=1` | 准备态（spec §6.6）：输出行全空、KV `174 格`、无弧线、`步 00 / 12` 与 `STEP 00 / 12`、箱 A `输入：S02 <\|assistant\|>`、箱 B `等待第 1 步`、焦点列表区域为空、字幕为解码开场 |
    | `s06-step1.png` | `?scene=decode&t=2.10&paused=1` | 第 1 步 b 子拍：query S02、generated 0、KV 174、5 条弧指向 I10/I06/I14/I09/T02、箱 A `输入：S02 <\|assistant\|>`、箱 B `打分中…`、小地图 P06/P09/P10/P14 亮起 |
    | `s06-step4.png` | `?scene=decode&t=7.35&paused=1` | 第 4 步 b 子拍：generated 3、KV 192、query O03、目标 I13/I14/I09/O03(圆环)/O01、回答句 `灯塔立在`、箱 B `打分中…` |
    | `s06-step6.png` | `?scene=decode&t=11.25&paused=1` | 第 6 步 c 子拍：generated 5、KV 204、6 个目标、箱 B `预测：O06「，」`、输出槽 O06 青框预告、回答句 `灯塔立在礁石上` |
    | `s06-step9.png` | `?scene=decode&t=16.20&paused=1` | 第 9 步 b 子拍：generated 8、KV 222、query O08、目标 I06/I07/I11/T07/O07、回答句至 `…塔顶的` |
    | `s06-step12.png` | `?scene=decode&t=21.60&paused=1` | 第 12 步 b 子拍：generated 11、KV 240、query O11、7 个目标（含 O11 圆环）、回答句缺句号 |
    | `s06-end.png` | `?scene=decode&t=23.0&paused=1` | 终态：12 槽全满、完整回答句、`步 12 / 12`、KV `246 格`、进度条全青、无弧线、焦点列表显示 `解码完成 · 12 步串行` |
    | `s06-step6-1024.png` | 同 `s06-step6`，`--window-size=1024,768` | 1024 宽下输入行/输出行/右侧面板不重叠、权重与 ID 可读、无横向滚动 |

  - V3 复核：`?scene=decode&t=7.35&paused=1` 输出 `data-t="7.35"` 与标题 `06 · 自回归解码`；`?scene=decode&t=24&paused=1` 输出 `data-t="24.00"` 且画面与 `t=23.0` 同为终态。
  - 若某帧 KV 读数与表不符，先核对 `generated` 与 `kvCount` 公式，再核对绘制端是否直接读取 `getDecodeFrame` 返回值（禁止各面板各自计算步数）。

---

### Task 5: 场景 07 输出还原与全局打磨

**Files:**
- Modify: `standalone/llm-process-animation.html`（`[D]` 中 `output` 渲染器与全局细节）

**Interfaces:**
- Consumes: 全部既有模块；`DATA.qa`、`DATA.outputTokens`、`DATA.scenes[6]`。
- Produces: `SCENE_RENDERERS.output(ctx, t, env)`；全 7 幕可完整播放/暂停/切幕/缩放/reduced。

- [ ] **Step 1: 实现 `output` 渲染器（spec §6.7）**

  - 回答句：12 token 顺序排布并整体居中于 x=800、基线 y=300（46px 700 `#46d6e4`，token 间 12px），每 token 下方 18px ID 标签（基线 y=340）；句下括线 y=368 与标签 `12 个 token → 17 个字符 → 1 句回答`（24px 600，基线 y=406）。
  - 问答卡（y=470..592：左 x=170..770、右 x=830..1430）三行文案逐字按 spec §6.7；复盘 4 个统计块（y=636..744，w=316、gap=12，x=150/478/806/1134）文案逐字按 spec §6.7 表格；流程链基线 `(800, 788)` 文案逐字按 spec §6.7。
  - 节拍：token 错峰出现 `0.2+0.13(k−1)`（持续 0.35s，2.0 完成）；ID 标签 2.2–3.0；括线 3.2–4.0 画出；标签 4.0–4.6 淡入 + 句子柔光 0.6s；左卡 5.0–6.2 与 O01–O05 青色下划线、右卡 6.2–7.2 与 O07–O11 下划线；统计块 7.5/8.2/8.9/9.6 依次淡入（每块 0.4s 数字滚动后停在终值）；流程链 10.5–11.2 淡入；11.2–14.0 终态。

- [ ] **Step 2: 全局打磨与细节核对**

  - 逐幕核对字幕时间窗（spec §7.6）与画面节拍一致；`t = duration` 时字幕取最后一条且画面为终态。
  - 核对幽灵幕号、底栏进度、扫描线、粒子不与内容文字冲突；核对 7 幕所有标签、读数、ID 与 spec 一致（尤其是 `29`、`174`、`246`、`12`、`17`、`11`、`16`、`2`）。
  - 核对 `html[data-reduced="true"]` 下 CSS 过渡/动画全部关闭、按钮焦点态清晰；核对 1024×768 与 1600×1000 下无横向滚动与重叠。
  - 若发现问题就地修复并记录到 `task-2-report.md`。

- [ ] **Step 3: 截图矩阵与 reduced/交互验证**

  - 用 V2 截以下图并逐张 `read_image` 检查：

    | 文件 | URL / 参数 | 窗口 | 检查点（预期） |
    |---|---|---|---|
    | `s07-mid.png` | `?scene=output&t=6.6&paused=1` | 1600×1000 | 回答句完整、括线标签、左卡已出、右卡淡入中、O07–O11 下划线出现 |
    | `s07-end.png` | `?scene=output&t=13.5&paused=1` | 1600×1000 | 四统计块（29 tokens / 1 次前向 / 12 步 / 246 格 KV）、流程链、两卡齐全，无重叠 |
    | `s01-end-1024.png` | `?scene=input&t=9.6&paused=1` | 1024×768 | 文字卡与图像框不重叠、提示词完整、字幕换行不溢出 |
    | `s06-end-1024.png` | `?scene=decode&t=23.0&paused=1` | 1024×768 | 解码终态在 1024 宽下清晰、无裁切 |
    | `s07-end-1024.png` | `?scene=output&t=13.5&paused=1` | 1024×768 | 4 统计块、流程链、卡片完整显示，无横向滚动 |
    | `reduced-decode.png` | `?reduced=1&scene=decode` | 1600×1000 | 完整终态帧（t=24）、无弧线/无扫描线、控件区可见禁用态（可选：确认禁用态在 DOM 中） |
    | `reduced-decode-t5.png` | `?reduced=1&scene=decode&t=5` | 1600×1000 | 静态第 3 步 a 子拍起点：`s=3, off=0, sub='a', generated=2`，KV 读数 186（174 + 2×6），query=O02 亮环、无弧线（弧线尚未开始）、箱 A `输入：O02「立」`、箱 B `打分中…`、回答句 `灯塔立`、字幕为第 3 步 |
    | `reduced-decode-t575.png` | `?reduced=1&scene=decode&t=5.75` | 1600×1000 | 静态第 3 步 b 子拍（`off=0.75`）：4 条弧/环全部生长完成（O01 弧、O02 自身圆环、I14、I13），generated=2、KV 186、回答句 `灯塔立`、箱 B `打分中…` |
    | `reduced-frame.png` | 无参数 + `--force-prefers-reduced-motion` | 1600×1000 | `data-reduced="true"`、`data-playing="false"`、`data-t="10.00"`（第 1 幕终态），播放按钮禁用且 `减弱动态：仅手动分幕` 可见（本机 Edge 已确认支持该开关） |

  - 说明：`?reduced=1&scene=decode&t=5` 在 `t=5.0` 恰为第 3 步起点（`off=0`，a 子拍），`generated=2`、KV=186、回答句 `灯塔立`、弧线未开始；`t=5.75` 为同一步 b 子拍中弧线全部生长完成后的静态帧（第 3 步目标按权重降序为 O01、O02、I14、I13，最晚一条在 `0.35+0.04×3+0.25=0.72` 完成，`0.75` 时全部满显且早于 c 子拍 0.90）。reduced 模式不对 `t` 做任何额外的“补完”处理，画面是 `(sceneId, t, reduced)` 的纯函数。
  - 截图后对 `s06-step6` 等之前任务截图抽查是否因全局改动回归；若有回归修复后重截。

---

### Task 6: README、最终验证与实现报告

**Files:**
- Create: `standalone/README.md`、`.superpowers/sdd/llm-multimodal-animation/task-2-report.md`
- 临时（不入库）：`$env:TEMP\llm-anim-cdp.mjs`
- 修改：`standalone/llm-process-animation.html`（仅修复最终验证发现的问题）

**Interfaces:**
- Consumes: 前 5 个 Task 的成品与 spec §11.4；CDP 冒烟脚本。
- Produces: README（12 章节）与 `task-2-report.md`（实现摘要、自测命令与输出、截图清单、遗留问题）。

- [ ] **Step 1: 编写 `standalone/README.md`**

  - 按 spec §11.4 的 12 个章节逐节写实：简介与示意声明；打开方式（双击 `file://`，现代 Edge/Chrome/Firefox/Safari；无需服务器/构建/网络）；7 幕与 108s 表；操作与键盘表（Space/←/→/R、速度循环 0.5→1→1.5→2→0.5）；数据口径（11+16+2=29、6×29=174、12 步、+6/步、246）；无障碍与 reduced-motion 行为（含 `?reduced=1` 与禁用播放按钮）；URL 参数表与示例（至少 6 个）；`window.__LLM_ANIM__` API、快照字段、`#app` 的 `data-*`；单文件分层结构；已知限制（示意参数、1024 以下未优化、无音频、reduced 下播放禁用等）；本轮不接游戏说明；后续嵌入路线 A（iframe 示例 + 注意事项 + 未来 postMessage 草案）与路线 B（抽组件迁移步骤 + React 组件 props/handle 草案 + 测试建议）。
  - 不得出现未决标记；接口名必须与 HTML 中实际实现一致。

- [ ] **Step 2: 编写并运行 CDP 自动化冒烟脚本（保存到 `$env:TEMP\llm-anim-cdp.mjs`，不进入仓库）**

  ```js
  // $env:TEMP\llm-anim-cdp.mjs
  // 用法：node llm-anim-cdp.mjs <port> <url> <mode: normal|reduced>
  const [port, url, mode] = process.argv.slice(2);
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  const page = list.find(t => t.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  const pending = new Map(); let seq = 0; const errors = [];
  ws.addEventListener('message', e => {
    const m = JSON.parse(e.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
    if (m.method === 'Runtime.exceptionThrown') errors.push('EXC ' + (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text));
    if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push('CONSOLE ' + m.params.args.map(a => a.value ?? a.description).join(' '));
  });
  await new Promise((res, rej) => { ws.addEventListener('open', res); ws.addEventListener('error', rej); });
  const send = (method, params = {}) => new Promise(res => { const id = ++seq; pending.set(id, res); ws.send(JSON.stringify({ id, method, params })); });
  const ev = async expr => {
    const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    if (r.result.exceptionDetails) throw new Error('eval: ' + expr + ' => ' + JSON.stringify(r.result.exceptionDetails));
    return r.result.result.value;
  };
  await send('Page.enable'); await send('Runtime.enable');
  await send('Page.navigate', { url });
  for (let i = 0; i < 60; i++) { if (await ev('document.readyState === "complete" && !!window.__LLM_ANIM__')) break; await sleep(100); }
  const out = []; let failed = 0;
  const check = (name, ok, extra = '') => { out.push((ok ? 'PASS ' : 'FAIL ') + name + (extra ? ' :: ' + extra : '')); if (!ok) failed++; };
  check('handle frozen', await ev('Object.isFrozen(window.__LLM_ANIM__)'));
  check('api methods', await ev('["goTo","play","pause","setSpeed","getState"].every(k => typeof window.__LLM_ANIM__[k] === "function")'));
  if (mode === 'normal') {
    const s = await ev('window.__LLM_ANIM__.goTo("decode", 7.35)');
    check('goTo decode 7.35 paused', s.sceneId === 'decode' && s.sceneNumber === 6 && Math.abs(s.t - 7.35) < 1e-9 && s.playing === false, JSON.stringify(s));
    check('dataset.t', (await ev('document.querySelector("#app").dataset.t')) === '7.35');
    check('caption step 4', (await ev('document.querySelector("#caption-text").textContent')).includes('第 4 步'));
    check('goTo(2,5)', (await ev('window.__LLM_ANIM__.goTo(2, 5)')).sceneId === 'tokenize');
    check('unknown scene RangeError', await ev('(()=>{try{window.__LLM_ANIM__.goTo(99);return false}catch(e){return e instanceof RangeError}})()'));
    check('bad speed RangeError', await ev('(()=>{try{window.__LLM_ANIM__.setSpeed(3);return false}catch(e){return e instanceof RangeError}})()'));
    check('setSpeed 1.5', (await ev('window.__LLM_ANIM__.setSpeed(1.5)')).speed === 1.5);
    check('clamp t=24', (await ev('window.__LLM_ANIM__.goTo("decode", 999)')).t === 24);
    await ev('window.__LLM_ANIM__.goTo("input", 9.9)');
    await ev('window.__LLM_ANIM__.play()');
    await sleep(500);
    const s2 = await ev('window.__LLM_ANIM__.getState()');
    check('play auto-advances', s2.sceneId === 'tokenize' && s2.playing === true, JSON.stringify(s2));
    await ev('window.__LLM_ANIM__.pause()');
    const p1 = await ev('window.__LLM_ANIM__.getState()'); await sleep(250);
    const p2 = await ev('window.__LLM_ANIM__.getState()');
    check('pause freezes t', p1.playing === false && p1.t === p2.t, `${p1.t}/${p2.t}`);
    await ev('window.__LLM_ANIM__.pause(); window.__LLM_ANIM__.goTo("vision", 3)');
    await ev('document.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }))');
    const k1 = await ev('window.__LLM_ANIM__.getState()');
    check('ArrowRight -> fuse', k1.sceneId === 'fuse', JSON.stringify(k1));
    await ev('document.dispatchEvent(new KeyboardEvent("keydown", { key: " ", code: "Space", bubbles: true }))');
    const k2 = await ev('window.__LLM_ANIM__.getState()');
    check('Space -> playing', k2.playing === true, JSON.stringify(k2));
    await ev('document.dispatchEvent(new KeyboardEvent("keydown", { key: " ", code: "Space", bubbles: true }))');
    const k3 = await ev('window.__LLM_ANIM__.getState()');
    check('Space again -> paused', k3.playing === false);
    await ev('document.dispatchEvent(new KeyboardEvent("keydown", { key: "r", bubbles: true }))');
    const k4 = await ev('window.__LLM_ANIM__.getState()');
    check('R -> replay', k4.sceneId === 'input' && k4.playing === true, JSON.stringify(k4));
    const snap = await ev('(()=>{const a=window.__LLM_ANIM__.getState(); a.sceneId="hacked"; return window.__LLM_ANIM__.getState().sceneId})()');
    check('getState returns copy', snap === 'input');
  } else {
    const s = await ev('window.__LLM_ANIM__.getState()');
    check('reduced initial terminal decode', s.reduced === true && s.playing === false && s.sceneId === 'decode' && s.t === 24, JSON.stringify(s));
    check('play disabled + hint', await ev('document.querySelector("#btn-play").disabled === true && document.querySelector("#reduced-hint").hidden === false'));
    check('play() no-op in reduced', (await ev('window.__LLM_ANIM__.play()')).playing === false);
    const s5 = await ev('window.__LLM_ANIM__.goTo("decode", 5)');
    check('goTo static frame t=5', s5.t === 5 && s5.playing === false);
    check('dataset.t 5.00', (await ev('document.querySelector("#app").dataset.t')) === '5.00');
    await ev('document.querySelector(".scene-tab[data-scene=\\"fuse\\"]").click()');
    const sf = await ev('window.__LLM_ANIM__.getState()');
    check('tab click -> fuse terminal', sf.sceneId === 'fuse' && sf.t === 12 && sf.playing === false, JSON.stringify(sf));
    check('aria-current step', (await ev('document.querySelector(".scene-tab[data-scene=\\"fuse\\"]").getAttribute("aria-current")')) === 'step');
    check('summary updated', (await ev('document.querySelector("#scene-summary").textContent')).startsWith('第 4 幕'));
    check('canvas role/aria', await ev('document.querySelector("#stage").getAttribute("role") === "img" && document.querySelector("#stage").getAttribute("aria-label").includes("第 4 幕")'));
  }
  check('no console errors', errors.length === 0, errors.join(' | '));
  console.log(out.join('\n'));
  if (failed || errors.length) process.exit(1);
  ```

  - 启动 Edge 并运行两种模式的命令：

    ```powershell
    $edge='C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'
    $uri=([System.Uri](Resolve-Path 'standalone\llm-process-animation.html').Path).AbsoluteUri
    $proc = Start-Process -FilePath $edge -ArgumentList '--headless=new','--disable-gpu','--remote-debugging-port=9333','--remote-allow-origins=*',"--user-data-dir=$env:TEMP\edge-llm-cdp",'about:blank' -PassThru
    Start-Sleep -Seconds 2
    node "$env:TEMP\llm-anim-cdp.mjs" 9333 "${uri}?scene=input&paused=1" normal
    node "$env:TEMP\llm-anim-cdp.mjs" 9333 "${uri}?reduced=1&scene=decode" reduced
    Stop-Process -Id $proc.Id -Force
    ```

  - 预期：normal 模式全部 `PASS`（包括 frozen handle、goTo/暂停/范围钳制/RangeError、自动跨幕、暂停冻结、键盘、getState 拷贝、无 console error）；reduced 模式全部 `PASS`（初始终态 `decode t=24`、播放禁用 + 提示、`play()` 无效、显式 `t=5` 静帧、分幕点击到 `fuse t=12`、`aria-current`、摘要与画布 aria 更新、无 console error）。若某条失败，修复实现后重跑直到全部 PASS。
  - 补充 DOM/URL 检查：复跑 V1 与 V3（`?scene=decode&t=7.35&paused=1` 等 3 组）确认未回归。

- [ ] **Step 3: 最终截图复核与报告**

  - 重新用 V2 截最终终态图（`s01-end`、`s02-end`、`s03-end`、`s04-end`、`s05-end`、`s06-end`、`s07-end`，均为 1600×1000）与 1024×768 关键幕（`s03-end-1024`、`s05-end-1024`、`s06-end-1024`、`s07-end-1024`），逐张 `read_image` 做最终目检，确认与 Task 2–5 的预期一致且无回归。
  - 对 `standalone/llm-process-animation.html` 运行最终静态检查（V1）与体积检查：`(Get-Item 'standalone\llm-process-animation.html').Length` 应 ≤ 307200 字节（300 KB）。
  - 运行 `git status --short` 并核对：仅出现 `standalone/`、`docs/superpowers/specs/2026-12-16-llm-multimodal-animation-design.md`、`docs/superpowers/plans/2026-12-16-llm-multimodal-animation.md`、`.superpowers/sdd/llm-multimodal-animation/` 下新增项；`src/`、`server/`、`shared/`、`package.json`、`tests/`、既有文档无改动。
  - 写 `.superpowers/sdd/llm-multimodal-animation/task-2-report.md`：实现摘要（7 幕与关键机制）、自测命令与输出摘要（V1、V3、CDP normal/reduced 结果、截图列表）、截图证据路径、已知限制与遗留问题（无则写“无”）、改动文件清单。完成后更新任务为 `completed` 并回报。
