# 路线 B：多模态推理动画接入游戏 + 动态文案/图片 设计规格

- 文档类型：设计规格（design spec）
- 日期：2026-12-16
- 状态：已定稿（Captain 直接实施；按项目流程先 spec/plan 后 TDD）
- 上游：`docs/superpowers/specs/2026-12-16-llm-multimodal-animation-design.md`（独立单文件动画 v1）与 `standalone/README.md` §12.2 路线 B 草案
- 用户需求：直接采用路线 B（抽成游戏内 React 组件），并且**文案和图片最好可以动态变化**；不再用 iframe，不改游戏既有玩法与存档。

---

## 1. 目标

| # | 目标 | 可见证据 |
|---|---|---|
| G1 | 把独立动画的核心能力以**原生 React 组件**接入游戏：无 iframe、无全局 `window.__LLM_ANIM__` 污染，可从标题页/关卡选择进入专用「推理动画」屏 | 游戏内可从标题页/关卡选择打开动画屏；`.llm-anim` 为唯一根类，不新增全局名称 |
| G2 | 动画成为**数据驱动**：提示词、回答、图片可运行时替换，token 数/序列长度/KV 格数/解码步数/总时长/字幕/图表读数全部随之重算 | 编译 2 个预设 + 自定义文本/图片场景；页面读数自洽 |
| G3 | 保留默认「月夜灯塔」既有观感与教学语义（7 幕、108s、29 tokens、174→246 KV、12 步、原手写字幕/注意力/双问答卡） | 默认场景与 v1 的文案/数据口径一致回归测试 + 浏览器截图 |
| G4 | 游戏内可**编辑文案与图片**：预设切换、修改提问/回答、上传本地图片、校验并应用，应用后从头播放 | 「编辑文案与图片」面板；错误提示；应用后动画内容更新 |
| G5 | 嵌入接口完备：`ref` 句柄、`autoplay/speed/startScene/startTime/reduced/showChrome/showHeader` props、`onSceneChange/onReducedChange/onEnd` 回调；reduced-motion 语义与 v1 一致（初始静帧 + 显式「播放动效」opt-in） | 组件测试 + 类型导出；README 记录 API |
| G6 | 不回归既有游戏：`src` 既有引擎/服务/存档/UI 行为不变；现有测试、双 project typecheck、build 全绿；零新增依赖、零网络请求 | `npm test`、`npm run typecheck`、`npm run build` 通过；`git diff` 审查 |

### 非目标

- 不实现真实模型推理或真实 BPE/ViT；所有分词、注意力权重仍是**教学示意**。默认场景的手写注意力保留，自定义场景使用确定性示意权重。
- 文案容量有上限：提问 **1–14 个非空白字符**；回答 **1–24 个非空白字符且不超过 12 个 token**。超限明确拒绝并提示，不做自动截断。
- 不把动画嵌入具体关卡流程（GameScreen/EffectWindow）；本轮只提供独立动画屏与可复用组件，后续可由游戏其他界面调用。
- 不做文案/图片持久化到存档；刷新后回到默认场景。不引入远程图片 URL 拉取或网络请求；上传只读本地文件（FileReader data URL）。
- 不改 `standalone/llm-process-animation.html` 的运行时行为；仅在 README/文档中标明路线 B 已在游戏内落地。
- 不引入新依赖（无动画库、图标库、测试库、图像库）。

---

## 2. 关键决策

1. **渲染器迁移策略**：把独立 HTML 的 Canvas 绘制代码（绘制工具、灯塔插画、7 幕渲染）抽成 `src/features/llm-animation/renderer.ts` 的 `createAnimationRenderer(data)` 工厂（闭包持有场景数据），保留原有像素级坐标与视觉；该内部文件允许 `// @ts-nocheck`（迁移边界，公开 API/数据/控制器/UI 全部严格类型），以避免 2000+ 行图形代码在本次改动中大规模改写引入视觉回归。后续可单独做类型化重构。
2. **数据驱动 + 手写默认**：
   - 编译器 `compileScenario(scenario)` 把 `{prompt, answer, image, imageName?, patchLabels?}` 编译为统一 `AnimationData`：文本/图像/模板 token、序列、注意力、7 幕时间线、动态字幕、隐藏摘要、QA 卡、统计与图表读数。
   - 默认「月夜灯塔」场景在编译结果上叠加 **authored 脚本**（v1 原始字幕、摘要、12 步手写注意力、两张问答卡、16 个 patch 语义标签），保持 v1 的叙事与语义对应。
   - 自定义场景使用自动生成的字幕与确定性注意力（示意）；图片可用 `{kind:'lighthouse'}` 程序绘制，或 `{kind:'src', src, alt?, name?}`（data URL/本地相对路径由宿主提供）。
3. **动态容量与布局**：`k` = 文本 token 数（1–11），`N = k + 18` = 输入 token 数（19–29），`M` = 输出 token 数（1–12）。7 幕布局在现有 1600×900 坐标框架内参数化：
   - 场景 01：提示词/字符/token 计数动态；`lighthouse` 保留原分段显影，`src` 图片按 16:9 框 cover 展示并做扫描显影。
   - 场景 02：字符行居中（n≤14）、token 行居中（k≤11）；合并 0–3 次（词典二字词优先，必要时补充相邻合并以满足 k≤11）；节拍固定（合并槽 2.0/4.4/6.8 起，8.0s 起非合并 token 落位，9.0s 后统计条）。
   - 场景 03：4×4=16 patch 固定；图片来自渲染器预先烘焙的 640×360 画布；patch 语义标签来自数据（默认灯塔手写；自定义可用 `patchLabels` 或 `R1C1` 风格通用标签）；文本/图像计数动态。
   - 场景 04：N 个序列槽在 x∈[106,1494] 内按 `w=44,h=72,gap=4` 居中排布（N=29 时与原坐标完全一致）；来源 chip、飞行时序、位置号、分组括线、嵌入条、等式与副行全部按 k/N 生成。
   - 场景 05：输入条与通道按 N 在固定跨度内重排（N=29 时与原坐标一致）；KV 网格 6 行 × N 列，格宽/居中自适应；`KV filled / 6N`、波前、图例、对比条（N 点 / M 段）动态；预填充时长固定 18s。
   - 场景 06：输入行 N 槽在 x=106..1234 跨度内重排（N=29 时 pitch=39 与原坐标一致）；输出行/进度条/句子/焦点/小地图/KV 读数按 M 生成；每步子拍仍为 1.75s，`start=1.5`，终态保持 1.5s，因此 `decodeDuration = 3 + 1.75×M`、`terminalFrom = 1.5 + 1.75×M`；12 步时与原 24s / 22.5s 完全一致。支持 M=1（此时终态查询输入为 S02）。
   - 场景 07：句子字号自适应（≤46px，超过安全宽度缩小，最低 28px）；ID 字号随主字号缩放；转换标签、统计块、流程链、字幕全部动态；2 张问答卡（authored 默认）或 1 张通栏卡（自定义场景，内容 = 提问 + 回答 + 全部输出 token ID）。
   - 顶部 badge 显示实际总时长（默认 108s）；`总时长 = 84 + (3 + 1.75×M) = 87 + 1.75×M` 秒。
4. **动态分词规则（教学示意）**：
   - 文本按 Unicode code point 拆分（`Array.from`），禁止空白字符；提问去首尾空白后 1–14 字符，回答 1–24 字符。
   - 词典为确定性二字词集合（保持默认场景结果不变：`这张/什么/哪里`；`灯塔/礁石/塔顶/扫过/夜海`；另含 `一只/橘猫/窗台/窗外/满月` 等常用词）。从左到右贪心匹配不重叠的二字词。
   - 提问：最多 3 次合并；先词典合并（≤3），若 token 数 >11 再从左到右补充合并相邻单字对，直到 k≤11 或合并数=3；因字符数≤14，最终必满足 k≤11。每个合并 token 记录 `chars` 范围与 merge 序号（按 token 顺序 1..m）。
   - 回答：先词典合并，若 token 数 >12 再补充合并相邻单字对直到 ≤12；仍 >12 时报错「回答过长」。token 文本最多 2 字符，从而 12 token 时字符数 ≤24。
   - 所有 token 文本按原顺序拼接必须等于输入文本；每个文本 token 的 `chars` 区间连续且覆盖全部字符。
   - ID/位置：`S01`=位置 1；文本 `T01..Tk`=位置 2..k+1；图像 `I01..I16`=位置 k+2..k+17；`S02`=位置 k+18=N。输出 token `O01..O{M}`，步骤 1..M。
5. **动态注意力生成（自定义场景）**：
   - 每步 `s`（1..M）目标数 4–7：`count = 4 + (s % 4)`（4..7）。
   - 包含来源：图像 token 2–4 个、文本 token 0–2 个、先前输出 token（`s>1` 时至少包含上一步输出 `O{s-1}`；可能再加 `O{s-2}`）；不引用未来输出；step 1 不含任何输出目标。
   - 目标顺序与选择由稳定字符串哈希（`token.text + prompt + step`）决定；权重按目标个数取固定递减模板（4 项 `[36,28,22,14]`、5 项 `[32,26,18,14,10]`、6 项 `[28,22,18,14,10,8]`、7 项 `[26,20,16,14,10,8,6]` / 100），按权重降序排列；权重和恰为 1.00。
   - 因果约束：目标 ∈ 输入 29 个 token（实际 N 个）∪ `O01..O{s-1}`；不重复；`step s` 的查询为 `s=1 ? S02 : O{s-1}`。
   - 默认场景保留 v1 手写 12 步注意力表（必须通过同一组因果/权重和/降序校验）；若 authored 数据不合法则编译失败（测试发现）。
6. **字幕与隐藏摘要**：
   - 生成的 7 幕字幕/摘要按 §3 模板渲染（含实际 prompt/answer/imageName/token 数和合并描述）；默认场景使用 v1 手写字幕与摘要（`authored` 覆盖）。
   - 每幕字幕必须从 0 连续覆盖到 `duration`（左闭右开，最后一条到 duration）；解码幕字幕 = 准备态 1 条 + M 条步骤字幕 + 1 条终态保持字幕。
   - 隐藏摘要 `#scene-summary` 每幕随数据更新；字幕容器 `aria-live="polite" aria-atomic="true"`，仅幕/节拍切换时改文本。
7. **游戏内动态编辑**：
   - 独立屏 `LlmAnimationScreen`（由 App 的 `screen: 'animation'` 渲染）。顶部栏：返回按钮、标题（唯一 `h1`）、两个预设按钮（月夜灯塔 / 橘猫窗台）、「编辑文案与图片」切换按钮。
   - 编辑器在顶部栏下方、动画播放器上方，点击切换展开；字段：用户提问（单行）、模型回答（单行）、本地图片上传（`<input type="file" accept="image/*">`，FileReader → data URL；>5MB 或非图片报错）、当前图片来源提示与重置（用当前预设/已应用场景的图片）。实时字符计数；校验不通过时显示 `role="alert"` 错误并禁用「生成并播放」。
   - 「生成并播放」：若草稿与预设完全一致则复用预设（保留手写内容）；否则编译自定义场景；成功则关闭编辑器、递增播放 key（从头播放）、更新状态提示并滚动回播放器（可选）。「取消」放弃草稿。预设按钮点击立即应用该预设并从头播放，同时关闭编辑器/同步草稿。
   - 图片上限：提示「仅使用本地图片，不会上传网络」。`imageName` 取预设名或上传文件名（去扩展名，最多 12 个字符）；`imageName` 为空回退「上传图片」。
   - 验证错误中文文案集中、明确：空提问/空回答/含空白/提问超 14 字/回答超 24 字/回答 token 超 12/图片类型或大小不符/图片读取失败。
8. **组件接口**：
   - `LlmProcessAnimation`（`forwardRef<LlmProcessAnimationHandle, LlmProcessAnimationProps>`）：
     - props：`scenario?: LlmAnimationScenario`（默认月夜灯塔）、`autoplay?: boolean`（默认 false）、`speed?: AnimationSpeed`（默认 1）、`startScene?: SceneId`、`startTime?: number`、`reduced?: boolean`（缺省跟随 `prefers-reduced-motion`）、`showChrome?: boolean`（默认 true；false 时只保留舞台与读屏摘要，不绑定快捷键，不渲染字幕条/分幕/控制）、`showHeader?: boolean`（默认 true）、`headingLevel?: 2 | 3`（场景标题默认 h2）、`className?: string`、`onSceneChange?`、`onReducedChange?`、`onEnd?`。
     - handle：`getState(): LlmAnimationState`（`{sceneId, sceneIndex, sceneNumber, sceneTitle, t, duration, playing, speed, reduced, sceneCount, totalDuration}` 冻结快照）、`goTo(scene, t=0)`、`play()`、`pause()`、`replay()`、`next()`、`prev()`、`selectScene(id)`、`setSpeed(n)`、`optIn()`（仅 exposed handle 供宿主控制；reduced 下程序化 `play()` 仍 no-op，`optIn()` 语义等于点击「播放动效」）、`getData()`（返回编译后的只读数据，供测试/宿主读取）。
     - 行为继承 v1 的关键契约：初始 `autoplay && !reduced` 自动播放并真正启动 rAF（F-01 回归）；暂停时切幕落 `t=0`（reduced 下落终态）；暂停在起点显示画布提示；reduced 初始静帧、无 rAF、播放按钮文案「播放动效」可点、`#btn-play` 真实激活才 optIn；程序化 `play()`/body 全局 Space 在 reduced 下 no-op；`?` 语义不适用（组件不使用 URL）；速度仅接受 `0.5|1|1.5|2`，非法抛 `RangeError`；`goTo` 非法 scene/t 抛 `RangeError`；组件卸载/场景数据变化取消 rAF 与监听。
     - DOM 状态属性在组件根节点：`data-scene-id / data-scene-index / data-t / data-playing / data-speed / data-reduced / data-pause-hint`。
     - 键盘仅当焦点位于组件内部或 body，且非输入控件/外部交互元素时生效：Space 播放/暂停（原生按钮不拦截）、←/→ 切幕、R 重播、reduced 下聚焦播放按钮原生激活 opt-in、body Space no-op。
     - 场景数据变化（scenario prop 或编译结果变化）时销毁旧控制器、以初始 props 重置状态、重建渲染器与画布资源；`rev` 强制的重播由外层 key 或重新挂载实现。
   - 样式：CSS 写入 `src/styles/llm-animation.css` 并在 `main.tsx` 引入；全部选择器以 `.llm-anim` 前缀命名（屏幕以 `.llm-anim-screen` 前缀）；颜色复用 `tokens.css` 变量并新增 `--c-image-token: #7ce38b`；不使用 `color-mix()`、`:has()`、容器查询、oklch/light-dark；Chrome 109/Firefox 115 兼容；舞台 16:9、Canvas 逻辑 1600×900、DPR≤2。
9. **游戏内入口与布局**：
   - `TitleScreen` 新增可选 prop `onOpenAnimation?()`，在动作区渲染「推理动画」按钮（`data-testid="open-llm-animation"`）；`LevelSelectScreen` 新增可选 prop 并在头部渲染同名按钮；未传 prop 时既有测试与布局不变。
   - `App`：`Screen` 增加 `'animation'`；记录 `animationReturn`（title/levels）；标题页与关卡选择均可进入；返回时回到来源屏；不写存档、不触发 `recordResult`/`handleResult`；打开动画不调用 `acknowledgeMigration`（避免查看动画改动存档）。
    - `LlmAnimationScreen` props：`onBack: () => void`、`backLabel?: string`、`reduced?: boolean`（来自 App 的 `systemReduceMotion || save.prefs.reduceMotion`）。屏幕根 `data-testid="llm-animation-screen"`，只用页面唯一 `h1` 作页面标题，组件场景标题为 `h2`。
    - 屏幕布局：`.llm-anim-screen` 最大宽 1680 居中，顶栏（返回/标题/预设/编辑）高度约 52；播放器宽度 `min(100%, 1600px, (100vh - 340px)×16/9)`，使 1600×1000/1024×768 在编辑器关闭时（含应用状态行）播放器 + 字幕 + 分幕 + 控制一屏可见（真实浏览器实测两视口及 1024 带状态行 `scrollHeight === viewport` 且无横向溢出）；`<1100px` 顶栏换行、按钮可压缩；移动端（<1024）不在保证范围但不得横向溢出。
    - 动画组件默认 `autoplay`（屏幕传 `autoplay` 为 true，reduced 下仍由 optIn 控制）、`speed=1`、`showHeader=false`、`showChrome=true`；屏幕给组件传 `reduced={reduced}`。应用新场景/预设时提高 React key 以从头播放。
   - 预设场景：
     - `lighthouse`：`prompt=这张图里有什么？光从哪里来？`，`answer=灯塔立在礁石上，塔顶的光扫过夜海。`，`image={kind:'lighthouse'}`，`imageName=月夜灯塔`，手写脚本（v1）。
     - `cat`：`prompt=窗台上有什么？它在看什么？`，`answer=一只橘猫趴在窗台，望着窗外的满月。`，`image={kind:'src', src: data:image/svg+xml,… 程序内置 SVG 插画, alt/name:'窗台上的橘猫'}`，自定义 16 个 patch 短标签（夜空/月亮/窗框…），自动生成字幕与注意力。
   - 图片加载：组件按场景图片类型准备 `640×360` 画布：`lighthouse` 用渲染器 `makeArtCanvas()` 同步生成；`src` 用 `new Image()` 异步加载（data URL/相对资源），以 cover 方式绘制后触发重绘；加载中绘制暗色占位（不得抛错）；失败时用占位图并保留可访问错误提示（`role="status"` 或可读文本），不阻塞控件；`decode`/`onload` 清理，场景切换时取消过期加载结果。
10. **默认场景与 v1 的差异（明确列出）**：
    - 游戏内组件不再暴露 `window.__LLM_ANIM__`、不解析 URL 查询参数；控制改由 React handle 与 props。
    - 组件默认 `autoplay=false`（由宿主决定；动画屏传 true）。
    - 顶部品牌/徽标可由 `showHeader` 隐藏（动画屏隐藏，由屏幕头部承担标题）；场景标题为 `h2`（屏幕 `h1`）。
    - 默认场景读取的 authored 数据（字幕、摘要、注意力、QA 卡、patch 语义）逐值来自 v1；其余运行时逻辑按本规格 2.3–2.8 参数化。
    - 动画屏播放器宽度由页面 CSS 约束以容纳完整壳；不再使用独立页的 `fitShellToViewport` 全局方案。

---

## 3. 生成字幕/摘要模板（自定义场景）

> 空格与标点按中文习惯；`k` 文本 token 数、`N=k+18`、`M` 输出 token 数、`p=prompt`、`a=answer`、`imageName`、`q=stripEndPunctuation(outputSentence)`、`chars=Array.from(a).length`。`mergeDesc` 为合并列表按 `「x」+「y」→「xy」` 连接（无合并时为空）；`queryLabel/O{...}` 使用数据中的 token 文本；`topTarget` 为 attention 该步权重最高的目标标签（`ID「文字」`，输出 ID 用 `O·01` 样式）。

- **01 input** summary：`第 1 幕 双模态输入：文字输入为「${p}」，图像输入为「${imageName}」。两者将进入同一个模型。`
  - [0,3] 一次图文问答，模型同时收到两样东西：一段文字，一张图片。
  - [3,7] 文字是「p」，图片是「imageName」——后面所有 token 都从它们来。
  - [7,10] 模型不会直接读字或看图：接下来先把它俩拆成基本单元——文本 token 和图像 patch。
- **02 tokenize** summary：`第 2 幕 文本分词：${charCount} 个字符经过 ${m} 次示意合并，得到 ${k} 个文本 token，编号 T01 至 T${pad2(k)}，依次为 ${textTokens.map(t=>t.text).join('、')}。`
  - [0,2] 第一步是分词：模型按词表里的编号认识文字，而不是按整句话。
  - [2,8] 若 m>0：`分词器（BPE 示意）把相邻字符合并：${mergeDesc}，共 ${m} 次，${charCount} 个字符得到 ${k} 个文本 token。`；若 m=0：`这段文本无需合并：${charCount} 个字符逐个成为 ${k} 个文本 token（分词规则为示意）。`
  - [8,11] 每个 token 拿到一个稳定编号 T01–T${pad2(k)}，顺序就是原句顺序；真实分词器词表约十万级，这里只是示意。
  - [11,14] 记住这 ${k} 个编号——它们马上要变成向量，和 16 个图像 token 一起排队。
- **03 vision** summary：`第 3 幕 图像切块与视觉编码：${imageName}被切成 4×4 共 16 个 patch，编号 P01 至 P16，经 ViT 与投影层示意后得到 16 个图像 token，编号 I01 至 I16。`
  - [0,2.5] 图片不能逐字读。模型先把「imageName」切成同样大小的小块，每一块叫一个 patch。
  - [2.5,7] 4×4 网格把画面分成 16 个 patch，按从左到右、从上到下编号 P01–P16；真实模型每块只有 14 或 16 像素见方，会有成百上千块，这里是示意。
  - [7,13] 每个 patch 经过视觉编码器（ViT 示意）和投影层，变成和文本同维度的向量——也就是 16 个图像 token I01–I16。
  - [13,16] 现在图有 16 个图像 token、文字有 ${k} 个文本 token；还差 2 个模板 token，它们就能排进同一条序列。
- **04 fuse** summary：`第 4 幕 嵌入合流：2 个模板 token、${k} 个文本 token、16 个图像 token 共 ${N} 个 token 按顺序排成一条序列：S01、T01 至 T${pad2(k)}、I01 至 I16、S02，每个 token 对应一个嵌入向量。`
  - [0,2] 现在把两种模态排进同一条序列。先加 2 个模板 token：S01 标记「用户输入开始」，S02 标记「轮到助手回答」。
  - [2,7] 排队顺序是：S01 → ${k} 个文本 token（T01–T${pad2(k)}）→ 16 个图像 token（I01–I16）→ S02。
  - [7,10] 每个 token 都查表转成嵌入向量（维度为示意）。在模型眼里，文字和图像现在是同一种东西：一串向量。
  - [10,12] 数一数：2 + ${k} + 16 = ${N} 个 token。接下来进入预填充。
- **05 prefill** summary：`第 5 幕 预填充：${N} 个 token 一次并行通过 6 层示意网络，KV Cache 逐层填满，6 层 × ${N} = ${kvAfter} 格；随后将用最后一个位置预测第一个回答 token。`
  - [0,2.5] 进入预填充：${N} 个 token 已经就位，模型要一次把它们都「读进去」。
  - [2.5,9] 关键在并行：${N} 个 token 同时进入第 1 层，一起穿过 6 层示意网络——只做 1 次前向，而不是 ${N} 次。
  - [9,12] 每过一层，这一层为 ${N} 个 token 各存一份 Key 和 Value：6 层 × ${N} = ${kvAfter} 格 KV Cache 全部填满。
  - [12,15.5] 对比一下：预填充是 ${N} 个 token 并行，1 次前向；下一幕的解码是每个新 token 单独 1 次前向，只能串行。
  - [15.5,18] 最后一个位置（第 ${N} 个 token，S02）的输出，将用来预测回答的第 1 个 token。
- **06 decode** summary：`第 6 幕 自回归解码：共 ${M} 步，每步输入上一步的 token，注意已缓存的输入与先前输出，生成 1 个新 token 并写入 6 格 KV；输出依次为 ${outputs.join('、')}，KV 由 ${kvAfter} 格增至 ${kvFinal} 格。`
  - [0,1.5] 解码开始：模型每步只新增 1 个 token。上一步生成的 token，就是下一步的输入。
  - 每步 s：窗口 `[1.5+(s-1)*1.75, 1.5+s*1.75)`；文本：`第 ${s} 步：输入 ${queryLabel}；注意力聚焦 ${topTarget} 等 ${targetCount} 个位置，预测 O${pad2(s)}「${outText}」。`
  - 终态保持：`[terminalFrom, duration)`：`${M} 步、每步 1 个 token：KV Cache 从 ${kvAfter} 格涨到 ${kvFinal} 格（每步 +6 格），历史从不重算。`
- **07 output** summary：`第 7 幕 输出还原：${M} 个输出 token 还原为句子「${a}」，共 ${chars} 个字符。复盘：输入 ${N} 个 token，预填充 1 次前向 6 层 ${kvAfter} 格 KV，解码 ${M} 步新增 ${kvFinal-kvAfter} 格 KV 共 ${kvFinal} 格。本动画为示意。`
  - [0,2] 最后一步：把 ${M} 个输出 token 按顺序拼回去，还原成一句人能读懂的答案。
  - [2,5] 「${a}」——${M} 个 token、${chars} 个字。
  - [5,7.5] 回看问题：「${p}」；回答：${a}
  - [7.5,12] 复盘一次问答：输入 ${N} 个 token；预填充 1 次并行前向填满 ${kvAfter} 格 KV；解码 ${M} 步，每步 1 个 token、只读缓存、只新增 6 格 KV，共 ${kvFinal} 格。
  - [12,14] 这是示意动画，不是真实模型参数；记住的是流程：分词—切块—合流—预填充—解码—还原。

> 注：`q`/`qFrame` 模板不再用于自定义字幕；默认场景的手写字幕保持 v1 原文。生成字幕的各条与时长必须连续覆盖每幕：01 [0,10]、02 [0,14]、03 [0,16]、04 [0,12]、05 [0,18]、06 [0,dur]、07 [0,14]。

---

## 4. 库与文件清单

| 路径 | 动作 | 说明 |
|---|---|---|
| `src/features/llm-animation/types.ts` | Create | 场景/数据/状态/句柄/组件 props/编译结果类型 |
| `src/features/llm-animation/tokenize.ts` | Create | 词典、示意分词、合并/校验工具 |
| `src/features/llm-animation/scenario.ts` | Create | `compileScenario`、注意力生成、字幕/摘要/场景时间线生成、校验 |
| `src/features/llm-animation/lighthouseAuthored.ts` | Create | 默认灯塔手写内容（字幕/摘要/注意力/QA/补丁标签） |
| `src/features/llm-animation/presets.ts` | Create | 灯塔/橘猫预设（含内置 SVG data URL 与 patch 标签） |
| `src/features/llm-animation/controller.ts` | Create | 严格类型的时间/状态控制器（rAF、按幕导航、optIn、导航 API） |
| `src/features/llm-animation/renderer.ts` | Create | 从独立 HTML 迁移的 Canvas 渲染器工厂（`// @ts-nocheck` 迁移边界；动态布局改造） |
| `src/features/llm-animation/LlmProcessAnimation.tsx` | Create | React 组件 + handle + 画布/图片加载/键盘/reduced |
| `src/ui/screens/LlmAnimationScreen.tsx` | Create | 游戏内动画屏 + 预设/编辑面板/图片上传/校验 |
| `src/styles/llm-animation.css` | Create | 组件/屏幕全部样式（前缀隔离、tokens 化、兼容目标浏览器） |
| `src/ui/screens/TitleScreen.tsx` | Modify | 可选 `onOpenAnimation` + 按钮 |
| `src/ui/screens/LevelSelectScreen.tsx` | Modify | 可选 `onOpenAnimation` + 头部按钮 |
| `src/App.tsx` | Modify | `animation` 屏与返回来源；打开/返回不写存档 |
| `src/styles/tokens.css` | Modify | 新增 `--c-image-token: #7ce38b` |
| `src/main.tsx` | Modify | 引入 `llm-animation.css` |
| `tests/features/llmAnimationScenario.test.ts` | Create | 编译器/分词/动态场景测试 |
| `tests/features/llmAnimationController.test.ts` | Create | 控制器/时序/optIn 测试 |
| `tests/ui/llmAnimation.test.tsx` | Create | 组件 DOM/交互/动态场景/句柄/reduced 测试 |
| `tests/ui/llmAnimationScreen.test.tsx` | Create | 屏幕/预设/编辑器/上传/App 入口流测试 |
| `tests/helpers/canvasMock.ts` | Create | jsdom Canvas 2D mock 辅助 |
| `README.md`、`standalone/README.md` | Modify | 说明游戏内入口、动态编辑、组件 API 与路线 B 已落地 |
| `docs/superpowers/plans/2026-12-16-llm-animation-game-integration.md` | Create | 实现计划 |
| `.superpowers/sdd/llm-animation-game-integration/` | Create | 各任务报告、审查与验收证据 |

---

## 5. 验收标准（AC）

- **AC-DEL-01** `[机检]` 不新增运行时依赖/构建步骤；`package.json` 依赖不变；不改 `standalone/llm-process-animation.html` 的运行时行为；不改既有服务端/引擎语义。
- **AC-DATA-01** `[机检]` 默认灯塔场景编译结果：prompt 14 字符、文本 token 11、图像 token 16、模板 2、序列 29、输出 token 12、总时长 108、7 幕时长 `[10,14,16,12,18,24,14]`；文本 token 拼接、输出 token 拼接与原 v1 一致；注意力 12 步与 v1 权重一致且通过因果/权重和/降序校验；patch 语义与 v1 一致；QA 2 卡。
- **AC-DATA-02** `[机检]` 自定义文本场景：`k≤11`、`N=k+18`、`M≤12`、每步权重和=1.00、降序、因果、目标不重复、目标数 4–7；`decode.duration=3+1.75M`；`prefill.kvCells=6N`；`decode.kvAfterPrefill=6N`、`kvFinal=6N+6M`；字幕连续覆盖每幕；token 拼接严格等于 prompt/answer；所有 ID 前缀与 position 合法。
- **AC-DATA-03** `[机检]` 校验拒绝并给出中文错误：空/仅空白 prompt、prompt>14、prompt 含空白、空/仅空白 answer、answer 含空白、answer>24 字或 token>12；合法最短/最长边界可通过（1 字符/14 字符/1 token/12 token）。
- **AC-DATA-04** `[机检]` 分词词典合并与补充合并符合 §2.4；至少覆盖「14 字符无词典词 → 3 次补充合并 → 11 token」「回答 10 字 → 7 token」「橘猫预设文本」三个用例。
- **AC-IMG-01** `[机检+人工]` `{kind:'lighthouse'}` 使用程序绘制灯塔图与手写 patch 标签；`{kind:'src'}` 场景图进入 4×4 切块与场景 01/03；自定义图片加载失败不抛异常并有可见/可读降级；`imageName` 清洗与回退正确。
- **AC-COMP-01** `[机检]` 组件可渲染默认场景；画布有 `role="img"`、`aria-label` 随幕更新并通过 `aria-describedby` 关联摘要与字幕；场景标题层级为 `h2`（可配 `headingLevel`）；根节点 7 个 `data-*` 与状态同步。
- **AC-COMP-02** `[机检]` 控制：播放/暂停、首次点击立即暂停、上一幕/下一幕、7 个分幕按钮、重播、速度循环 0.5/1/1.5/2、进度时间读数、键盘 Space/←/→/R（输入控件/外部交互元素不拦截）、`goTo` 非法参数抛 `RangeError`、`setSpeed` 非法抛 `RangeError`、handle `getState/getData` 正确且冻结/快照不影响内部。
- **AC-COMP-03** `[机检+人工]` reduced：初始 `reduced=true` 无自动播放/无 rAF、显示终态静帧、「播放动效」按钮可点、`hint` 可见；仅点击/聚焦按钮 Enter/Space 原生激活可 `optIn` 并播放；handle `play()` 与 body 全局 Space 在 reduced 下 no-op；`optIn()` 从当前幕/时间继续（幕末/末幕规则与 v1 一致）；媒体查询/`reduced` prop 变化正确；CSS 过渡关闭。
- **AC-COMP-04** `[机检]` 暂停在起点提示：正常模式 `!playing && t===0` 时绘制提示并设 `data-pause-hint=true`；播放/暂停 t>0/reduced 下不绘制。
- **AC-COMP-05** `[机检]` 初始 `autoplay=true` 且非 reduced 时自动播放真实推进；结束态停末幕并置按钮「重播」、无 rAF 残留；组件卸载/场景切换后旧 rAF 取消、旧图片 onload 不写入新场景。
- **AC-UI-01** `[机检+人工]` 标题页与关卡选择显示「推理动画」入口（`data-testid="open-llm-animation"`）；进入后显示动画屏（唯一 `h1` = 页面标题）；返回回到来源屏；不修改 localStorage 存档/进度/当前 run。
- **AC-UI-02** `[机检+人工]` 动画屏预设：点击「月夜灯塔」/「橘猫窗台」更新场景（保留/展示对应 prompt/answer/imageName/计数）并从头播放；editor 打开时点击预设会同步草稿并关闭编辑器。
- **AC-UI-03** `[机检+人工]` 编辑器：提问/回答字段实时计数；空白/超长/含空白/回答 token 超限时显示中文错误并禁用「生成并播放」；合法修改后点击「生成并播放」→ 关闭编辑器、动画从头播放且摘要/字幕/计数反映新内容（如 7 token 回答总时长 99.25s、解码 7 步）；「取消」不应用；输入框焦点/快捷键不冲突。
- **AC-UI-04** `[机检+人工]` 本地图片上传：`input[type=file]` 选择图片后显示文件名/预览；点击「生成并播放」后场景摘要/字幕/imageName 使用新图片名；非图片/超过 5MB 显示中文错误；全程无网络请求。
- **AC-A11Y-01** `[机检]` 全屏 Tab 顺序与焦点可见；按钮均原生 button 且中文 aria-label/名称；分幕按钮仅当前项 `aria-current="step"`；字幕 `aria-live="polite"` 且仅在节拍切换时更新；编辑器字段 label 关联、错误 `role="alert"`、焦点管理合理；对比度沿用 tokens。
- **AC-A11Y-02** `[人工]` 场景标题/字幕/关键读数在 1600 逻辑宽下清晰；1024 宽屏和 1600×1000 下动画屏无横向溢出、控件可操作、该屏播放器（编辑器关闭时）主要区域在首屏可用；无元素重叠/裁切（在动态改变 token 数量与图片后仍成立）。
- **AC-CSS-01** `[机检]` 新 CSS 不含 `color-mix(`、`:has(`、`@container`、`oklch(`、`light-dark(`；组件/屏幕样式均以 `.llm-anim`/`.llm-anim-screen` 前缀作用域；未覆盖全局 `.topbar`、`.btn` 等既有类；`tokens.css` 新增 `--c-image-token` 不覆盖既有变量。
- **AC-ROB-01** `[机检]` 同一 `(scenario, sceneId, t, reduced)` 两次渲染无随机/墙钟依赖（静态扫描 renderer/scenario/controller 无 `Math.random`/`Date.now`/`new Date(`）；连续快速切幕、速度非法、超长等待（大 dt）不卡死/不跳幕；t 钳制在 `[0,duration]`。
- **AC-DOC-01** `[机检]` `README.md` 与 `standalone/README.md` 反映路线 B 已落地：游戏内入口、动态编辑限制、组件导入/API 示例、与独立文件的关系；新 spec/plan 写入 `docs/superpowers/`；SDD 报告/独立审查写入 `.superpowers/sdd/llm-animation-game-integration/`，全部无未决标记。
- **AC-REG-01** `[机检]` 既有客户端测试、服务端测试、双 project `typecheck`、`npm run build` 全部通过；`git diff` 不触碰 `server/`、`shared/`、`tests/server/`、`.env*`、`package-lock.json` 与既有 spec/plan 文件。

---

## 6. 验证方式

- 单元/组件测试：`npm run test:client`（新增 5 个测试文件：场景编译、控制器、渲染器冒烟、组件、动画屏/入口；jsdom + Canvas mock）。
- 类型/构建：`npm run typecheck:client`、`npm run build:client`；整体 `npm test`、`npm run typecheck`、`npm run build`。
- 真实浏览器（本机 Microsoft Edge headless + CDP）：启动 `npm run dev:client -- --host 127.0.0.1 --port 5173`（或使用现有 dev 脚本），从标题页点击「推理动画」进入；截取默认灯塔各幕关键帧、1024×768、reduced 初始/opt-in 后、编辑器打开、橘猫预设、自定义文案 + 本地上传图片应用后、返回标题；逐张 `read_image` 目检。另用 CDP 验证控制台零错误、零远程请求（图片为 data URL，无网络）。
- 独立审查：由未参与实现的 subagent 按 AC 清单审查 diff/测试/截图，报告写入 `.superpowers/sdd/llm-animation-game-integration/review.md`；Captain 逐条处置后收口。

---

## 7. 最终实现差异与落地记录（2026-12-16）

- 动画屏「减弱动态」prop 最终命名 `reduced`（与组件同名）；App 传入 `systemReduceMotion || save.prefs.reduceMotion`，组件在未传时自身监听 `prefers-reduced-motion`。
- 播放器宽度采用 `min(100%, 1600px, calc((100vh - 340px) * 16 / 9))`；实测 1600×1000 与 1024×768（含应用预设后的状态行）编辑器关闭时整屏一屏可见（`scrollHeight === viewport`、无横向滚动），编辑器展开时纵向滚动、无横向溢出。
- 组件根节点固定 7 个 `data-*` 状态属性；上一幕/下一幕 `disabled` 与分幕 `aria-current` 由 React state 驱动（React 合成事件以 VDOM `disabled` 决定是否派发点击，纯命令式 DOM 更新会导致第一次边界切换后点击失效，已修复并加测试）。
- 组件 DOM 同步按实际 DOM 值比较（而非仅内部缓存）：父组件重渲染覆盖初始 JSX 时可补齐；相同字幕文本不重写，避免无关重渲染触发 `aria-live`；已加 MutationObserver 形式测试。
- 场景标题、字幕、摘要与绘图完全由编译后的 `data` 驱动；自定义场景（含上传图片）在真实浏览器中验证了 2 个预设、7 token 自定义回答、1-token 最短回答、25 token 输入（N=25）与橘猫预设（N=28）的动态布局。
- 测试文件共 5 个新增：`tests/features/llmAnimationScenario.test.ts`、`tests/features/llmAnimationController.test.ts`、`tests/features/llmAnimationRenderer.test.ts`、`tests/ui/llmAnimation.test.tsx`、`tests/ui/llmAnimationScreen.test.tsx`（另加 `tests/helpers/canvasMock.ts`）。组件 21 项、屏幕/入口 17 项、场景/控制器/渲染器合计 47 项（新增共 85 项）；全量客户端 81 files / 661 项、服务端 18 files / 180 项通过（最终门禁命令见 `final-report.md`）。
- 浏览器 QA（Edge headless + CDP）：`qa-results.json` 与 `dynamic-results.json` 记录 0 console error、0 未捕获异常、0 远程请求、进入/离开动画屏不改存档；截图 32 张（主流程 `qa/00`–`23` + `20b`，动态 `24`–`30`；两份 JSON 的 `screenshots` 分别列出主流程 25 个、动态 7 个文件名）覆盖标题入口、默认 7 幕、编辑器/校验/自定义应用、橘猫、本地上传、1024×768 初始/带状态行/编辑器、reduced 初始与 opt-in、动态 tokenize/vision/fuse/prefill、橘猫解码与 1-token 边界。dev 环境 `/favicon.ico` 的 404 为仓库原有（`index.html` 无 favicon），与动画代码无关。
- 独立审查（`review.md`）后修订（2026-12-16）：分词单字判断改为基于 code point 的 `segment.chars.length === 1`（emoji/非 BMP 合法 14 字提问、24 字回答通过并加边界测试）；键盘监听仅当焦点在组件内或 `body` 时生效（外部 role 型控件、`tabIndex` 容器、原生按钮均不拦截）；`compileScenario` 递归冻结结果，`handle.getData()` 为只读（篡改抛 `TypeError`）；补测旧场景帧失效、媒体查询 `change`、FileReader 失败/过期竞态、回答 token 超限与外部可聚焦控件隔离；布局改为 `100vh - 340px` 使状态行出现后仍一屏可见。
- 已知实现细节：`renderer.ts` 顶部 `// @ts-nocheck` 为迁移边界；公开 API / 数据 / 控制器 / UI / 测试严格类型。未新增 barrel 文件，README 示例直接引用各模块路径。未修改 `standalone/llm-process-animation.html`、`server/`、`shared/`、既有 spec/plan 或依赖文件。
