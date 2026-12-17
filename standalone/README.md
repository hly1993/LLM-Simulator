# 多模态大模型如何读懂一张图 · 独立单文件动画

> **全部动画总览页（2026-12-16，图形化重做后）**：`standalone/all-animations.html` 是可直接双击打开的单文件离线网页，一页集中展示 7 集 LLM 基础概念短片（每集 45–60 秒 · 5–6 镜机制示意图，实际 46–54 秒）与应用篇「多模态读图」的 2 个预设（共 9 个播放器）。默认暂停，提供「全部播放 / 全部暂停」，每个播放器保留分幕、字幕、速度与重播控件；点击某个播放器后键盘快捷键只作用于它。概念卡显示各集真实时长/幕数（数据推导），应用篇卡显示动态编译的幕数与时长。页面无外链、无网络请求、0 控制台错误。源码在 `standalone/all-animations.src/`，用 `node scripts/build-all-animations.mjs` 重新生成（CSS/JS 内联；本机需先把 TEMP/TMP 重定向到工作区）；原有 `standalone/llm-process-animation.html` 未修改。

- 交付文件：`standalone/llm-process-animation.html`（单文件、零外链、零第三方依赖、`file://` 直接打开可运行）
- 版本：`1.0.0`（2026-12-16 t4 打磨修订：F-01 自动播放修复、F-02 环境说明条件式改写、F-03 暂停起点提示、F-04 视口自适应整壳、F-05 输出 ID 显示为 `O·01`、减弱动态显式 opt-in「播放动效」）
- 设计规格：`docs/superpowers/specs/2026-12-16-llm-multimodal-animation-design.md`
- 实现计划：`docs/superpowers/plans/2026-12-16-llm-multimodal-animation.md`
- 自测与 QA 证据：`.superpowers/sdd/llm-multimodal-animation/task-2-report.md`、`task-3-report.md`、`task-4-report.md`；截图在 `shots/`（t2 历史）、`qa/`（t3 QA）、`polish/`（t4 最新）
- 独立版任务范围（2026-12-16 独立版交付时）：只交付独立演示与文档/QA；**没有修改游戏源码**（`src/`、`server/`、`shared/`、`package.json`、`index.html`、`tests/`、`dist/` 等均未改动），并为后续嵌入预留 URL 参数、只读调试句柄、纯 JSON 数据块与分层脚本结构。
- **路线 B 更新（2026-12-16）**：游戏内已提供原生 React 组件与专用动画屏（`src/features/llm-animation/`、`src/ui/screens/LlmAnimationScreen.tsx`，入口为标题页/关卡选择的「推理动画」按钮），支持运行时编辑文案与上传本地图片（仅本地、不持久化）。同日扩展：**每个存档首次进入关卡时自动叠加推理动画浮层**（播放 + 预设切换，可关闭并继续原局；每个存档一次，关闭/Esc 才写已看；`quickMode` 跳过自动且不写标记，手动观看关闭仍记为已看；重置存档清除），关卡侧栏另有「推理动画」手动重看按钮；不新增存档 schema，不卸载游戏状态。本独立文件未被修改，仍按本文档独立使用；游戏侧入口、动态编辑限制、组件 API 见 `README.md` 的「LLM 基础概念短片系列（推理动画）」、原路线 B 规格 `docs/superpowers/specs/2026-12-16-llm-animation-game-integration-design.md` 与增量规格 `docs/superpowers/specs/2026-12-16-game-animation-auto-overlay-design.md`；QA 截图与日志分别在 `.superpowers/sdd/llm-animation-game-integration/qa/` 与 `.superpowers/sdd/game-animation-auto-overlay/qa/`。
- **Agent 工作台重构（2026-12-16）**：游戏主线界面/玩法/经济/存档升级为聊天中心 Agent 工作台（左侧文件与上下文、中央聊天、右侧工具、底部属性区；5 个动作收进输入区；玩家属性：上下文 10+通关数上限 16、推理速度固定 1.0x、智力 0–13；工具挂载与代码子 Agent；共享 Token 钱包 + 满意度充值；存档 v3）。**本独立文件 `standalone/llm-process-animation.html` 未被修改**；系列 7 集概念短片、应用篇「多模态读图」与闯关自动浮层继续可用，智力只读取已看标记（应用篇不计）。游戏侧说明见 `README.md`「Agent 工作台重构」章节、设计规格 `docs/superpowers/specs/2026-12-16-agent-workbench-redesign-design.md`、QA 证据 `.superpowers/sdd/agent-workbench/qa/`。
- **LLM 基础概念短片系列（2026-12-16，历史版本；该版 7 集/30 秒/4 幕已由下一条「图形化动画重做」取代为 5–6 镜/45–60 秒机制示意图）**：游戏内「推理动画」入口升级为 **7 集 30 秒基础概念短片系列主页**（每集只讲一个基础概念，含注意力机制、Transformer 架构等；每集 4 幕共享模板、Canvas 1600×900 确定性渲染）；既有「多模态读图」7 幕 108 秒动画保留为系列内**独立应用篇**（不计入 7 集进度/解锁，保留全部预设/编辑/本地图片上传能力）。7 集按主线通关进度逐集解锁（第 1 集默认解锁；第 k 集需通关 `level-(k-1)`，`stars ≥ 1`）；已看按集记录在独立 localStorage 键 `llm-agent-sim/animation-series-seen/<id>`，旧键 `llm-agent-sim/game-animation-seen` 仅映射应用篇；系列主页与游戏内浮层均支持本地搜索（锁定集仍可见且禁用并显示解锁条件）、锁定提示与进度；游戏内自动浮层升级为按进度推荐「下一集已解锁未看」的概念短片（无推荐不弹，关闭才按当前展示剧集写已看，quickMode 跳过自动且不写，重置存档清除全部已看）。本独立文件未被修改，仍按本文档独立使用；系列设计规格 `docs/superpowers/specs/2026-12-16-animation-series-design.md`、计划 `docs/superpowers/plans/2026-12-16-animation-series.md`、QA 证据 `.superpowers/sdd/animation-series/qa/` 与 `.superpowers/sdd/animation-series/qa-report.md`。
- **图形化动画重做（2026-12-16，机制示意图版）**：7 集基础概念短片由 30 秒/4 幕动态文字卡重做为 **45–60 秒（实际 46–54 秒）、5–6 镜的机制示意图**（53/53/53/47/46/52/54 秒、6/6/6/5/5/6/6 镜；共享机制图形原语 `mechanism/theme+kit+chrome+renderer` 与每集 `mechanism/episodes/<id>.ts`；画布只留短标签/数字/符号，句级解释进入字幕条与隐藏摘要），系列页、游戏内浮层与「全部动画总览页」同步更新为真实时长/幕数与新图形；应用篇「多模态读图」画面同样改为图形优先的机制示意图（`appGraphRenderer.ts`，复用机制原语），保留 7 幕流程、月夜灯塔/橘猫窗台预设、动态编辑/本地图片上传与动态时长（默认 108 秒、7 token 99.25 秒、1 token 88.75 秒，不压入 45–60 秒）。**本独立文件 `standalone/llm-process-animation.html` 未被修改**；`standalone/all-animations.html` 已用 `node scripts/build-all-animations.mjs` 重建并与源码同步（414.2 KiB、无外链/无网络、`file://` 直接打开 9 播放器全部可播停）。设计规格 `docs/superpowers/specs/2026-12-16-graphical-animation-redesign-design.md`、计划 `docs/superpowers/plans/2026-12-16-graphical-animation-redesign.md`、跨流契约 `.superpowers/sdd/graphical-animation-redesign/contracts.md`、QA 证据 `.superpowers/sdd/graphical-animation-redesign/qa/`（`qa-results.json`、逐集/系列页/浮层/应用篇/总览页截图、门禁日志）与 `.superpowers/sdd/graphical-animation-redesign/qa-report.md`。

> 关于减弱动态的说明以本文第 2、6、7、8 节为准：页面遵循浏览器的 `prefers-reduced-motion`，同时提供一个**显式的「播放动效」opt-in 按钮**（仅用户点击或聚焦按钮后按 Enter/Space 才生效），程序化接口与全局空格键不会绕过该偏好。

---

## 1. 简介与示意声明

本动画以“月夜灯塔”图文问答为例，用 7 幕（总长 108 秒）演示一次多模态问答的完整流程：**双模态输入 → 文本分词 → 图像切块与视觉编码 → 嵌入合流 → 预填充（并行 + KV Cache）→ 自回归解码（逐 token 注意力）→ 输出还原**。视觉沿用游戏深空硅基语言：暗场、等宽字、细网格、扫描线、星尘与光晕；紫=文本 token，薄荷绿=图像 token，琥珀=注意力/当前焦点，青=输出。

> **示意声明（页面内固定文案，逐字使用）**
>
> - 顶栏徽标：`示意演示 · 非真实模型数据`
> - 舞台底栏：`示意动画 · 层数 / 维度 / patch 数 / 权重均为教学简化`
> - 01 幕图片框角标：`程序绘制 · 月夜灯塔`
> - 03 幕图像注脚：`真实模型每块 14/16 像素见方，patch 数成百上千（示意）`
> - 05 幕流程区：`6 层并行通道（示意）· 29 tokens 同时进入`；03 幕管线箱：`视觉编码器 ViT` + `（示意：1 段代替多层）`、`线性投影层` + `（示意）`
> - 07 幕收束字幕：`这是示意动画，不是真实模型参数；记住的是流程：分词—切块—合流—预填充—解码—还原。`
> - 本 README 第 1 节即示意声明章节。

### 真实模型 vs 本动画（逐条简化）

| 环节 | 真实多模态大模型（典型做法） | 本动画（示意） |
|---|---|---|
| 文本分词 | BPE / SentencePiece 等，词表约 10 万级；中文常被拆成字节或子词，不按“词”切 | 14 个字符经 3 次“高频字对合并”得到 11 个文本 token，合并顺序为教学简化 |
| 图像切块 | 每块 14×14 或 16×16 像素；一张图切成数百至上千块 | 整幅 16:9 插画做 4×4=16 块；patch 语义是画面区域而非像素块 |
| 视觉编码 | ViT / CLIP / SigLIP 等数十层 Transformer + 投影层 | “视觉编码器 ViT + 线性投影层”各画成 1 段管道，16 个 patch 一一对应 16 个图像 token |
| 模板 token | 聊天模板通常包含多个特殊 token（BOS、角色标记、分隔符等） | 只用 2 个：`S01 <\|user\|>` 与 `S02 <\|assistant\|>` |
| 层数与维度 | 数十层、隐藏维度数千 | 6 层示意网络；嵌入维度只画 3 条色带表示“有维度”，不标具体数值 |
| 注意力权重 | 每层每个头一个概率分布，数值由模型算出 | 每步给出 1 组归一化到 1.00 的示意权重，只表示“这一步最依赖谁” |
| KV Cache | 每层每 token 存 K/V 张量；预填充一次写入，解码逐步追加 | 用“格”可视化：6 层 × 29 token = 174 格；解码每步 +6 格，12 步后 246 格 |
| 停止条件 | 采样出 `<eos>` 或达到 `max_new_tokens` | 第 12 步生成句号 `O12「。」` 后即视为解码结束（示意约定） |
| 命中与采样 | 对全词表打分后采样/贪心 | 省略词表打分，只展示“预测 → argmax → 输出 token”的结果 |
| 插画 | 真实照片或用户上传图片 | 用 Canvas 2D 程序化绘制的“月夜灯塔”（零外链图片） |

> 输出 token 编号在数据、ARIA 摘要与调试句柄中均为字母 `O` + 两位数字（`O01`–`O12`）；由于等宽字体中字母 O 与数字 0 形状接近，**画布上的输出 ID 统一显示为 `O·01`–`O·12`**（06 幕输出槽、焦点列表、箱 A/箱 B，07 幕句下 ID 与问答卡 ID 行），数据与 ARIA 摘要不变。详见第 5.5 节。

---

## 2. 打开方式

1. 直接双击 `standalone/llm-process-animation.html`（或拖入浏览器窗口），地址栏以 `file:///` 开头即可运行。
2. 环境要求：现代 Microsoft Edge / Google Chrome / Firefox / Safari（需要 Canvas 2D 与 ES2020；不加载任何外部字体、图片、脚本、样式，不发起任何网络请求）。
3. 无需服务器、无需构建、无需安装依赖、无需联网；把 `llm-process-animation.html` 单独复制到任意目录（包括含空格或中文的路径）仍可运行。
4. 单文件体积约 185 KB（≤ 300 KB 约束）。

### 初始模式由 `prefers-reduced-motion` 决定（以运行时 `data-reduced` 为准）

页面按规范遵循浏览器的 `prefers-reduced-motion` 媒体查询；该值取决于操作系统“动画效果”开关、浏览器与会话状态，**不是固定值**：

- **系统/浏览器报告 no-preference**（例如 Windows 设置 → 辅助功能 → 视觉效果 → 动画效果 开启）：无参数或仅 `?reduced=0` 打开 → **正常模式**，自动播放，按钮显示 `暂停`。
- **系统/浏览器报告 reduce**（例如 Windows 关闭了动画效果），或 URL 显式 `?reduced=1`：**初始进入减弱动态模式**——不自动播放、不运行动画循环、不绘制扫描线/粒子漂移/光束摆动；手动点分幕显示各幕完整终态静帧；`#reduced-hint` 显示 `减弱动态：手动分幕 · 可点播放动效`。
- 减弱动态下 `#btn-play` **不禁用**：按钮显示 `▶ 播放动效`（`aria-label="播放动效（覆盖减弱动态偏好）"`）。**只有用户显式激活该按钮**（鼠标/触屏点击，或聚焦按钮后按 Enter/Space 的原生激活）才会**在本会话退出减弱动态**并开始播放；刷新后仍按系统偏好/URL 重新决定，不写 URL、不持久化。
- 想强制观看完整动效：URL 加 `reduced=0`（例如 `llm-process-animation.html?reduced=0`），或在系统里开启动画效果；想强制静帧演示：`?reduced=1`（仍可点「播放动效」覆盖）。
- 历史观测参考：t2 自测期间本机某会话曾测得 `reduce=true`（系统关闭动画效果）；t3 QA 于 2026-12-16 在干净 headless 会话实测 `no-preference`（无参数进入正常模式）；t4 自测时系统动画设置已为开启、默认 `no-preference`。**请一律以页面运行时 `data-reduced` / `matchMedia` 结果为准**；自动化如需确定性，正常模式显式带 `reduced=0`，减弱动态显式带 `reduced=1`。

---

## 3. 七幕与总时长

| # | id | 标题 | 时长 | 画面要点 | 终态关键读数 |
|---|---|---|---|---|---|
| 1 | `input` | 双模态输入 | 10s | 提示词逐字打出（14 字 × 0.14s）；程序绘制“月夜灯塔”分段显现（夜空星点→满月→海面→礁石→灯塔→光束）；两模态汇入胶囊 | 完整提示词、完整插画与光束、两条连接线、亮起的胶囊 |
| 2 | `tokenize` | 文本分词 | 14s | 14 字符格错峰出现；3 次 BPE 示意合并（`这+张`→T01、`什+么`→T05、`哪+里`→T09）；其余 8 个单字/标点落位 | 14 字符行（合并对降透明+紫色括线）、11 个 token、`14 字符 → 3 次合并 → 11 个文本 token` |
| 3 | `vision` | 图像切块与视觉编码 | 16s | 4×4 网格逐块行优先高亮 P01–P16；切片分离；16 个 patch 依次经 ViT + 投影层流入 16 个图像 token（带切片缩略图） | 4×4 网格与 P01–P16、两管线箱、16 个带缩略图的 I01–I16、`16 patch → 16 图像 token` |
| 4 | `fuse` | 嵌入合流 | 12s | S01、T01–T11、I01–I16、S02 依序飞入 29 槽（二次贝塞尔 + 落位闪光）；29 个嵌入向量条；末段高亮带扫过整条序列 | 29 槽全满、位置号 1–29、四段分组括线、29 个嵌入条、`2 模板 + 11 文本 + 16 图像 = 29 tokens` |
| 5 | `prefill` | 预填充 | 18s | 29 条并行通道同时点亮；波前 1s/层穿过 L1–L6；KV Cache 6×29 逐层逐列填充；并行 vs 串行对比条；位置 29 预测提示 | KV 全满 `174 / 174`（薄荷绿）、对比条两 chip、位置 29 高亮与预测提示 |
| 6 | `decode` | 自回归解码 | 24s | 12 步 × 1.75s 串行；每步 5 子拍（查询/注意/预测/落位/保持）；注意力弧与自注意力圆环走输入/输出行之间的走廊带；焦点列表、4×4 图像记忆小地图、KV 174→246、回答逐 token 增长（输出 ID 显示为 `O·01`…） | 12 输出槽全满、完整回答句、`步 12 / 12`、进度条 12 段全青、KV `246 格`、`解码完成 · 12 步串行` |
| 7 | `output` | 输出还原 | 14s | 12 个输出 token 排成一句并显示 `O·01`–`O·12`；整句括线与 `12 个 token → 17 个字符 → 1 句回答`；两张问答回看卡；4 个数据复盘统计块；流程链 | 完整青色回答句 + 12 ID、两张问答卡、`29 tokens / 1 次前向 / 12 步 / 246 格 KV`、流程链与收束字幕 |

总时长：10 + 14 + 16 + 12 + 18 + 24 + 14 = **108s**。顶栏徽标展示 `7 幕 · 108 秒`。

**视口适配（t4 / F-04）**：页面壳会按视口自动缩放，使舞台与字幕条、7 个分幕按钮、5 个控制按钮加时间读数在首屏完整可见、无需纵向/横向滚动：

| 视口 | 页面壳（`#app`）宽 | 舞台（frame）显示尺寸 | 页面高 | 说明 |
|---|---|---|---|---|
| `1600×1000` | 约 1376 px | 约 1328×747（16:9） | 1000 px | 整壳一屏；逻辑画布仍 1600×900，等比缩放 |
| `1024×768` | 约 1019 px | 约 987×555（16:9） | 768 px | 整壳一屏；字幕条 70 px 恒定、最多 2 行 |
| `1600×1320` | 1600 px | 1552×873（完整满宽） | 1320 px | 大屏保持原满宽舞台 |
| `1920×1080` / `1366×768` | 自适应 | 约 1470×827 / 916×515 | 一屏 | 整壳可见 |
| 更矮视口（如 `1024×700`） | 最小外壳宽 900 | 900×506 | 约 717 px | 优雅退化：保持 16:9 与无横向溢出，允许约 17px 纵向滚动 |

---

## 4. 操作与键盘

### 4.1 控件

| 控件 | ID / 选择器 | 行为 |
|---|---|---|
| 分幕按钮 ×7 | `.scene-tab[data-scene]`（input / tokenize / vision / fuse / prefill / decode / output） | 跳转目标幕：正常模式 `t=0` 且保持当前播放态；减弱动态模式 `t=目标幕时长`、暂停并显示完整终态帧。当前幕按钮带 `aria-current="step"` |
| 播放 / 暂停 / 播放动效 | `#btn-play` | 见下方状态表；减弱动态下按钮**可用**且文案为 `播放动效`，点击（或聚焦后 Enter/Space 原生激活）→ 本会话退出减弱动态并从当前幕当前 t 开始播放 |
| 上一幕 | `#btn-prev` | 目标幕 `sceneIndex−1`（规则同上）；首幕禁用 |
| 下一幕 | `#btn-next` | 目标幕 `sceneIndex+1`（规则同上）；末幕禁用 |
| 重播 | `#btn-replay` | 正常模式回第 1 幕 `t=0` 并播放；减弱动态模式回第 1 幕终态 `t=10`、暂停 |
| 速度 | `#btn-speed` | 循环 `0.5 → 1 → 1.5 → 2 → 0.5`（默认 1）；按钮显示 `速度 ×1`、`速度 ×1.5` 等；`aria-label` 形如 `播放速度 1 倍，点击切换为 1.5 倍`。减弱动态下仍可点击，用于 opt-in 后的播放速度 |
| 时间读数 | `#time-readout` | `aria-hidden="true"`，显示 `当前幕 t / duration s`（一位小数，如 `05.0 / 18.0 s`，整数部分两位补零） |
| 减弱动态提示 | `#reduced-hint` | 仅减弱动态模式显示：`减弱动态：手动分幕 · 可点播放动效` |

**`#btn-play` 四态**：

| 状态 | 文案 | `aria-label` | `data-mode` | 原生 `disabled` | 点击/原生激活行为 |
|---|---|---|---|---|---|
| 正常模式播放中 | `暂停` | `暂停播放（空格）` | `playing` | `false` | 暂停 |
| 正常模式暂停 | `播放` | `开始播放（空格）` | `paused` | `false` | 从当前 t 播放；若在某幕末尾（非末幕）进入下一幕 t=0 播放；末幕终态按重播规则回第 1 幕播放 |
| 正常模式结束态（末幕 `t=duration` 且暂停） | `重播` | `重播（空格）` | `ended` | `false` | 回第 1 幕 `t=0` 并播放 |
| 减弱动态（初始或媒体查询切回 reduce 时） | `播放动效` | `播放动效（覆盖减弱动态偏好）` | `reduced` | `false` | 本会话退出减弱动态（`#app[data-reduced="false"]`、`html[data-reduced="false"]`）并从当前幕当前 t 开始播放；若当前 t 已在幕末：非末幕进入下一幕 `t=0` 播放，末幕按重播规则回第 1 幕播放。`?reduced=1` 只决定初始状态，仍允许该按钮覆盖；不修改 URL、不持久化 |

### 4.2 键盘

| 键 | 行为 | 说明 |
|---|---|---|
| `Space` | 播放 / 暂停（等价点击 `#btn-play`） | 事件目标为 `button`/`a`/`input`/`select`/`textarea` 时不拦截，由原生激活处理，避免双重触发；其余目标 `preventDefault()` 后切换。**减弱动态下**：目标为 `#btn-play` 按钮时原生激活 → 触发「播放动效」opt-in；目标为页面其他位置时不拦截、不播放（no-op） |
| `Enter` | 聚焦 `#btn-play` 时原生激活 | 与点击等价：正常模式切换播放/重播；减弱动态下触发「播放动效」opt-in |
| `←` | 上一幕 | 无修饰键；首幕忽略；阻止页面横向滚动；减弱动态下仍为终态静帧切幕 |
| `→` | 下一幕 | 无修饰键；末幕忽略；减弱动态下仍为终态静帧切幕 |
| `R` / `r` | 重播 | 无修饰键；输入控件（`input`/`select`/`textarea`/可编辑元素）聚焦时不触发；正常模式回第 1 幕播放，减弱动态下回第 1 幕终态静帧（不退出 reduced） |
| `Tab` / `Shift+Tab` | 原生焦点移动 | 顺序：7 个分幕按钮 → 播放 → 上一幕 → 下一幕 → 重播 → 速度 |

- 带 `Ctrl` / `Meta` / `Alt` 修饰键的按键一律不拦截。
- `Space` 与 `R` 忽略长按重复（`event.repeat`）；`←` / `→` 允许长按连续切幕（到边界即停）。
- 所有控件为原生 `<button type="button">`；`document` 上统一监听 `keydown`。不自动聚焦任何按钮，点击画布或空白不抢焦点。

### 4.3 暂停在起点提示（t4 / F-03）

正常模式且暂停在 `t=0`（包括暂停中点分幕/方向键、`?paused=1` 落到起点、`goTo(scene, 0)`）时，舞台内中央偏下位置显示不遮挡的提示：**`已暂停在起点 · 按空格或点击「播放」开始`**（带播放图标与琥珀描边；`#app` 同时暴露 `data-pause-hint="true"` 供自动化检查）。播放开始后或暂停在 `t>0` 时不显示；减弱动态模式不显示该提示。状态机保持规格：暂停时切幕仍落到目标幕 `t=0` 且不自动播放。

---

## 5. 数据口径（页面、README 与规范 JSON 一致）

| 编号 | 等式 | 说明 |
|---|---|---|
| E1 | 14 字符 − 3 次合并 = 11 个文本 token | `这+张`→T01、`什+么`→T05、`哪+里`→T09；其余 8 个单字/标点各自成 token；T01–T11 顺序即原句顺序 |
| E2 | 4 × 4 = 16 个 patch = 16 个图像 token | P01–P16 行优先、左→右、上→下；P_k ↔ I_k 一一对应；位置 13 + k |
| E3 | 2 模板 + 11 文本 + 16 图像 = 29 tokens | 序列位置 1..29：S01、T01–T11、I01–I16、S02；S01 在位置 1，S02 在位置 29 |
| E4 | 6 层 × 29 token = 174 格 KV | 预填充一次写入；层 i 的 29 格在 1 秒内从左到右填满 |
| E5 | 12 步 × 1 token = 12 个输出 token | O01–O12 拼接为输出句，共 17 个字符 |
| E6 | 每步新增 KV = 6 层 × 1 token = 6 格 | 解码第 s 步结束时累计 KV = 174 + 6s |
| E7 | 解码结束 KV = 174 + 12 × 6 = 246 格 | 第 12 步输出的 O12 同样写入缓存 |
| E8 | 第 s 步可注意历史 = 29 + (s − 1) tokens | 输入 29 个 + 先前生成的 s−1 个；第 12 步为 40 |
| E9 | 每步注意力权重和 = 1.00 | 12 行全部按 0.01 精度求和为 100（误差 < 1e-9） |

### 5.1 固定示例

- 提示词：`这张图里有什么？光从哪里来？`（14 字符）
- 输出句：`灯塔立在礁石上，塔顶的光扫过夜海。`（17 字符；`O01 灯塔 / O02 立 / O03 在 / O04 礁石 / O05 上 / O06 ， / O07 塔顶 / O08 的 / O09 光 / O10 扫过 / O11 夜海 / O12 。`；画布显示 `O·01`–`O·12`）
- 图像 patch 语义：P01 星空·薄云 / P02 星空·远星 / P03 月晕·流云 / P04 满月·月轮 / P05 远雾·海平线 / P06 塔顶·灯室（光源）/ P07 主光束·穿云 / P08 光束末梢·夜云 / P09 礁石左缘·浪花 / P10 塔身·中段环带 / P11 海面·光束落点 / P12 夜海·波光 / P13 近岸礁石·白浪 / P14 塔基·礁石 / P15 近岸浪线 / P16 前景·深色海浪。

### 5.2 预填充时间函数（05 幕）

- 层 `i = 1..6` 激活窗：`[3 + (i − 1), 4 + (i − 1))` 秒；波前自 y=274 匀速下移到 y=724（75 px/s）。
- KV 格 `(i, j)` 填充时刻：`t_fill(i, j) = 3 + (i − 1) + (j − 1) / 29`；层 i 在 1 秒内从左到右填满该行 29 格。
- 大读数 `KV n / 174` 的 `n` 始终等于当前 `t` 下已填格数；`t ≥ 9.0` 时为 `174 / 174` 并转薄荷绿、做一次 0.4s 光晕脉冲。
- 校验点：`t = 5.5` 时 L1、L2 全满 + L3 前 15 格 = **73 / 174**。

### 5.3 解码时间函数（06 幕，唯一真相 `getDecodeFrame(t)`）

```
introEnd = 1.5; stepSpan = 1.75; steps = 12; terminalFrom = 22.5;
if t >= 22.5: 终态（step=12, generated=12, kvCount=246, 无弧线）
else if t < 1.5: 准备态（step=0, generated=0, kvCount=174, 无查询/弧线）
else:
  s = min(12, floor((t - 1.5) / 1.75) + 1)
  off = t - (1.5 + (s - 1) * 1.75)      // [0, 1.75)
  sub = off < 0.35 ? 'a' : off < 0.90 ? 'b' : off < 1.35 ? 'c' : off < 1.60 ? 'd' : 'e'
  generated = (sub === 'd' || sub === 'e') ? s : s - 1
  kvCount = 174 + 6 * generated
  query = s === 1 ? 'S02' : outputTokens[s - 2].id
```

| 子拍 | 区间（相对步起点） | 画面 |
|---|---|---|
| a 查询 | `[0, 0.35)` | 查询槽琥珀圆环脉冲（半径 25→32 再回）；箱 A 显示查询；输出第 s 槽琥珀虚线预告；步骤读数/进度条更新为第 s 步 |
| b 注意 | `[0.35, 0.90)` | 弧/环按权重降序错峰生长（起点 `0.35 + 0.04k`，时长 0.25s，easeOutCubic 按弧长截取）；焦点列表逐行填入（行延迟 0.03k）；小地图对应 patch 亮起琥珀描边+光晕；箱 B `打分中…`；箭头琥珀流动点 |
| c 预测 | `[0.90, 1.35)` | 箱 B 显示 `预测：O·s「文本」`（青色实线边框）；输出第 s 槽转青色实线预告（不写文本） |
| d 落位 | `[1.35, 1.60)` | 输出第 s 槽写入 ID 与文本；输出句追加；已生成 +1；KV 读数递增 `+6`；进度条第 s 段转青 |
| e 保持 | `[1.60, 1.75)` | 画面保持；弧/环渐隐至 0；下一步开始前切换 |

- 注意力目标只来自输入 29 个 token 与 `O01..O_{s−1}`；`目标 == 查询` 时画 25px 圆环（不做退化弧线）。12 行目标与权重见页面内 `#llm-anim-data` 的 `attention` 字段及设计规格 §7.5。
- 校验点：`t = 7.35` → 第 4 步 b 子拍、generated=3、KV 192、回答 `灯塔立在`；`t = 11.25` → 第 6 步 c 子拍、箱 B `预测：O·06「，」`、KV 204；`t = 5.0`（reduced 静态）→ 第 3 步 a 起点、generated=2、KV 186；`t = 5.75` → 第 3 步 b 子拍 4 条弧/环（O01 弧、O02 自注意力圆环、I14、I13）全部生长完成。
- 说明：d 子拍（1.35–1.60s）KV 主读数是 `before → anim 格` 的递增中间值（例如暂停在 d 子拍中段会看到 `204 → 209 格`），到 e 子拍显示完成值 `210 格`；恢复播放后继续推进到终态 246 格，属于设计的时间函数行为。

### 5.4 启动不变式断言

主脚本启动时对 `#llm-anim-data` 规范 JSON 逐条执行 10 组断言（数量、文本拼接与合并、patch 行列与图像 token 对应、序列顺序与唯一性、位置、输出拼接与 17 字符、注意力权重和/精度/降序/因果目标、预填充与解码等式、场景编号/时长和 108/字幕首尾相接、qa 映射）；失败时 `console.error` 并以 `LLM_ANIM_DATA_INVALID: …` 抛出 `Error`。正常运行时断言全部通过，无 console error。

### 5.5 输出 token 编号与画布显示

- `#llm-anim-data`、`#scene-summary`、`window.__LLM_ANIM__` 数据中输出 token 仍为 `O01`–`O12`（字母 `O` + 两位数字），与设计规格 §7.7 逐值一致。
- 画布中为避免与数字 `0` 混淆，所有输出 token ID 以 **`O·01`–`O·12`** 呈现（字母 `O` 与两位数字之间加间隔点 `·`）：06 幕输出行 12 槽、右侧「本步注意力焦点」列表中的输出目标、查询/预测箱 A 与箱 B（如 `输入：O·03「在」`、`预测：O·06「，」`、`输出：O·12「。」`）、07 幕回答句下方 12 个 ID 与问答卡第 3 行（`O·01 灯塔 · O·02 立 · …`）。模板 S/T/I 与图像 P/I 的显示不变。

---

## 6. 无障碍与 reduced-motion

### 6.1 语义与 ARIA

- `<html lang="zh-CN">`；页面唯一 `<h1>` 为 `#scene-title`（当前幕标题）。
- 画布：`role="img"`，`aria-label` 随切幕更新为 `第 N 幕 标题 示意画面`，`aria-describedby="scene-summary caption-text"`；`<canvas>` 内提供第 1 幕降级文本。
- `#scene-summary`：`.sr-only` 视觉隐藏（不是 `display:none`），切幕时写入该幕隐藏摘要（仍使用 `O01`–`O12` 数据文案）。
- `#caption-text`：`aria-live="polite" aria-atomic="true"`，只在幕或字幕节拍切换导致文本变化时才写 DOM（不按帧写）。
- 分幕按钮：原生 `<button type="button">`，`aria-label="跳到第 N 幕：标题"`；当前幕带 `aria-current="step"`，其余移除。
- 控制按钮：原生 `<button type="button">`，中文 `aria-label` 含快捷键提示；`disabled` 用原生属性（减弱动态下 `#btn-play` 不再禁用，文案/aria 明确为「播放动效」opt-in）；`#reduced-hint` 在减弱动态时移除 `hidden`。
- 非颜色冗余编码：token 类型同时由 ID 前缀（S/T/I/O，输出显示为 `O·01`）、位置、文字与颜色表达；焦点/当前步同时由描边、文字与读数表达；暂停在起点时有画布文字提示与 `data-pause-hint` 标记。
- 全局 `:focus-visible { outline: 2px solid var(--c-focus); outline-offset: 2px; }`（琥珀 2px 轮廓，2px 偏移）；没有无替代的 `outline:none`。

### 6.2 减弱动态（`prefers-reduced-motion: reduce` 或 `?reduced=1`）

判定：`reduced = URL 显式值（1/true 或 0/false） ?? matchMedia('(prefers-reduced-motion: reduce)').matches`。URL 未显式给 `reduced` 时监听媒体查询 `change` 事件。

**初始 reduced 行为（保留对偏好的尊重）：**

1. 不自动播放，`playing=false`，不运行 rAF 循环；`#app[data-reduced="true"]`、`html[data-reduced="true"]`。
2. 环境装饰运动关闭：不绘制扫描线；星尘静止于种子初始位置；灯塔光束固定基线角（`beamAngle` 不随 `t` 摆动）；星点不闪烁；CSS 动画/过渡通过 `html[data-reduced="true"] *` 与 `@media (prefers-reduced-motion: reduce)`（`html:not([data-reduced="false"])`）双重关闭，transition 计算值为 `0s`。
3. 手动分幕显示**完整终态帧**：首次加载（无显式 `t`）→ 第 1 幕 `t=10`；点击分幕/上一幕/下一幕/重播 → 目标幕 `t=duration`；URL 或 `goTo` 显式给出 `t` → 渲染该 `t` 的静态帧（所有按 `t` 计算的状态直接呈现，不做“补完”）。
4. 内容无删减：7 幕全部元素、字幕、摘要、键盘分幕与按钮分幕均可用；屏幕阅读器可读字幕与摘要。
5. 底栏进度线：正常模式统一用琥珀；减弱动态且当前幕到达终态（满格）时改用青色 `--c-output`。
6. 起点暂停提示（F-03）在 reduced 下不显示。

**显式 opt-in（t4 / Captain 批准的范围变更）：**

- 仅当用户显式激活 `#btn-play`（鼠标/触屏点击，或聚焦按钮后 Enter/Space 的原生激活）时，controller 才调用 `optIn()` **在本会话退出 reduced**：
  - `state.reduced = false`、`#app[data-reduced="false"]`、`html[data-reduced="false"]`（不再匹配 `html[data-reduced="true"]` 规则，CSS 过渡恢复）；
  - 从当前幕当前 `t` 开始播放（若 `t` 已在当前幕末尾：非末幕按播放规则进入下一幕 `t=0` 播放；末幕按重播规则回到第 1 幕 `t=0` 播放）；
  - `#reduced-hint` 隐藏，按钮恢复普通 `暂停`/`播放`/`重播` 行为；此后不再处于 reduced（除非媒体查询再次触发）。
- **不绕过用户偏好的入口**：程序化 `window.__LLM_ANIM__.play()` 在 reduced 下仍为空操作；页面 body 上的全局 `Space` 在 reduced 下仍为 no-op；`goTo` 仍渲染静态帧；`R` 回第 1 幕终态静帧；速度按钮可点击但只影响 opt-in 后的播放速度。只有 `#btn-play` 的真实用户激活可退出 reduced。
- `?reduced=1` 只决定初始状态，仍允许「播放动效」按钮覆盖；**不修改 URL 查询参数、不使用存储持久化**，刷新后仍按系统偏好/URL 决定。
- 媒体查询变化：系统切到 reduce 时，若页面由媒体查询驱动则立即暂停并停止 rAF，回到 reduced 状态（按钮保持可点击的「播放动效」opt-in 状态）；切回 no-preference 不自动播放、保持当前幕与时间（若用户已 opt-in 且正在播放，`setReduced(false)` 不改动播放状态）。

正常模式下 CSS 过渡只用于按钮 hover/focus 与状态切换，时长 ≤ 0.2s，不影响信息获取。

---

## 7. URL 参数

参数键名大小写不敏感；`scene` 的值转小写后匹配。播放过程中不回写 URL/history。

| 参数 | 取值 | 语义 |
|---|---|---|
| `scene` | 幕 id（`input`/`tokenize`/`vision`/`fuse`/`prefill`/`decode`/`output`，大小写不敏感）或 `1`–`7` | 初始幕；未知值回退第 1 幕 `input`，不报错 |
| `t` | 非负数（秒，可小数） | 初始幕内时间；非法/NaN 按 `0`；钳制到 `[0, 当前幕时长]` |
| `paused` | `1`/`true` 或 `0`/`false` | `1` 暂停；`0` 播放（仅在非减弱动态模式有效）；缺省时只要给了 `scene`/`t`/`paused` 之一就默认暂停 |
| `reduced` | `1`/`true` 或 `0`/`false` | **只决定初始模式**：`1` 强制初始减弱动态；`0` 强制关闭并覆盖系统偏好；缺省跟随 `matchMedia('(prefers-reduced-motion: reduce)')`。初始 reduced 后仍可通过「播放动效」按钮在本会话退出（不写回 URL） |

**初始化优先级（唯一规则）**

1. 解析 `reduced`：URL 显式值优先（`1/true/0/false`），否则跟随系统媒体查询。
2. `sceneIndex`：由 `scene` 解析，缺省 `0`（`input`）；非法值回退 `0`。
3. 若初始 `reduced === true`：`playing=false`；若提供 `t` → `t = clamp(parseT, 0, duration)`；否则若提供了 `scene` → `t = duration`；否则 `t = 第 1 幕时长 = 10`。
4. 若初始 `reduced === false`：若 URL 含 `scene`/`t`/`paused` 任一参数 → `playing = (paused === false)`（只有显式 `paused=0` 才播放，其余默认暂停）；否则（含仅 `?reduced=0` 或完全无参数且系统 no-preference）→ 第 1 幕、`t=0`、自动播放。初始化时若 `playing=true && !reduced` 会立即启动唯一 rAF 循环（t4 修复 F-01）。`t = clamp(parseT, 0, duration)`，未提供 `t` 时为 `0`。

**示例（正常模式示例均显式带 `reduced=0`，避免依赖系统动画设置）**

| URL | 初始结果 | 用户激活 `#btn-play` 后 |
|---|---|---|
| `?reduced=0` | 第 1 幕，`t=0`，正常模式，自动播放 | （已在播放）点击 → 暂停 |
| （无参数，系统 no-preference） | 第 1 幕，`t=0`，正常模式，自动播放 | （已在播放）点击 → 暂停 |
| （无参数，系统 reduce） | 第 1 幕，`t=10.00` 终态静帧，减弱动态 | `播放动效` → 进入 02 tokenize `t=0` 播放（当前 t 在幕末，非末幕） |
| `?reduced=1` | 第 1 幕，`t=10.00` 终态静帧，减弱动态 | 同上：进入 02 tokenize 播放 |
| `?reduced=1&scene=output` | 第 7 幕，`t=14.00` 终态静帧，减弱动态 | 末幕终态按重播规则 → 回到 01 input `t=0` 播放 |
| `?reduced=1&scene=decode&paused=1` | 第 6 幕，`t=24.00` 终态静帧，减弱动态 | 当前 t 在 decode 幕末（非末幕）→ 进入 07 output `t=0` 播放 |
| `?reduced=1&scene=decode&t=5&paused=1` | 第 6 幕，`t=5.00` 静态帧（第 3 步 a 起点），减弱动态 | 从 decode `t=5` 继续播放 |
| `?reduced=1&scene=decode&t=21.6` | 第 6 幕，`t=21.60` 静态帧（第 12 步 b），减弱动态 | 从 `t=21.6` 播放；`22.5–24.0` 为 decode 终态保持，`24.0` 进入 07 output 继续播放 |
| `?reduced=0&scene=decode&t=7.35&paused=1` | 第 6 幕，`t=7.35` 暂停（正常模式） | 从 `t=7.35` 播放 |
| `?reduced=0&scene=prefill&paused=1` | 第 5 幕，`t=0.00` 暂停（正常模式） | 从 `t=0` 播放 |
| `?reduced=0&scene=prefill&paused=0` | 第 5 幕，`t=0` 播放 | 点击 → 暂停 |
| `?reduced=0&scene=nope&t=-5&paused=1` | 第 1 幕，`t=0.00` 暂停 | 从 `t=0` 播放 |
| `?reduced=0&scene=decode&t=999&paused=1` | 第 6 幕，`t=24.00`（终态）暂停 | 末幕终态按重播规则 → 01 input 播放 |

---

## 8. `window.__LLM_ANIM__` 与 DOM 状态

页面唯一暴露的全局变量是 `window.__LLM_ANIM__`，且被 `Object.freeze`。主脚本包在 IIFE 内，其他变量不泄漏到 `window`。

| 方法 | 参数 | 行为与返回 |
|---|---|---|
| `goTo(scene, t = 0)` | `scene`：幕 id 字符串或数字 `1`–`7`；`t`：秒（默认 0） | 先暂停（`playing=false`），跳到目标幕并令 `t = clamp(t, 0, duration)`，立即渲染；返回最新状态快照。未知 scene、非 1–7 的非整数数字、`t` 非有限数均抛 `RangeError`。减弱动态模式下同样有效（渲染该 `t` 的静态帧，不退出 reduced） |
| `play()` | 无 | 正常模式等价点击播放（已结束则重播；暂停在某幕末尾则进入下一幕并播放；若已 `playing=true` 但 rAF 缺失会防御性补启唯一循环）；**减弱动态模式为空操作**（不绕过偏好，退出 reduced 仅能通过 `#btn-play` 的用户激活）；返回状态快照 |
| `pause()` | 无 | `playing=false`，停止 rAF 并清空时间戳；返回状态快照 |
| `setSpeed(speed)` | `0.5 | 1 | 1.5 | 2` | 设置速度并立即生效；其他值（含字符串、NaN、越界）抛 `RangeError`；返回状态快照 |
| `getState()` | 无 | 返回冻结的状态快照（每次新对象，修改它不影响动画） |

- 状态快照字段（固定）：`{ sceneId, sceneIndex, sceneNumber, sceneTitle, t, duration, playing, speed, reduced, sceneCount: 7, totalDuration: 108 }`；`sceneIndex` 为 0 起下标，`sceneNumber` 为 1 起幕号，`t` 为未四舍五入的秒数。用户通过「播放动效」opt-in 后，`reduced` 变为 `false`。
- `version` 为句柄属性 `'1.0.0'`，不在快照内。
- opt-in 不是句柄方法：`window.__LLM_ANIM__` 不提供绕过 reduced 偏好的入口；未来嵌入若需父页面控制，请使用 `reduced=0` 或路线 A 草案中的 `optIn` 命令（见第 12 节）。

```js
// 示例：跳到第 6 幕 7.35s 并读取状态
window.__LLM_ANIM__.goTo('decode', 7.35);
const s = window.__LLM_ANIM__.getState();
// => { sceneId: 'decode', sceneIndex: 5, sceneNumber: 6, sceneTitle: '自回归解码', t: 7.35, duration: 24, playing: false, reduced: false, speed: 1, sceneCount: 7, totalDuration: 108 }
```

`#app` 上的机检属性在每次 `render()` 后与实际状态同步（仅值变化时写）：

| 属性 | 示例 | 含义 |
|---|---|---|
| `data-scene-id` | `decode` | 当前幕 id |
| `data-scene-index` | `6` | 当前幕号（1 起） |
| `data-t` | `7.35` | 当前幕内时间，`toFixed(2)` |
| `data-playing` | `true` / `false` | 是否正在播放 |
| `data-speed` | `1` / `0.5` / `1.5` / `2` | 当前速度 |
| `data-reduced` | `true` / `false` | 当前是否处于减弱动态（opt-in 后为 `false`） |
| `data-pause-hint` | `true` / `false` | t4 新增机检标记：正常模式且暂停在 `t=0`（画布显示「已暂停在起点…」提示）时为 `true`，其余情形为 `false` |

- `document.documentElement` 同步 `data-reduced` 供 CSS 关闭过渡（opt-in 后为 `"false"`，不再匹配 `html[data-reduced="true"]`）。
- `#scene-title` 文本 = `0N · 标题`；`#scene-counter` 文本 = `0N / 07`；`#caption-text` = 当前字幕；`#scene-summary` = 当前幕隐藏摘要。
- `#btn-play` 状态表见第 4.1 节（`textContent`/`aria-label`/`data-mode`/`disabled`）。
- **自动化提示**：正常模式测试请把 URL 写成 `?reduced=0&scene=...&paused=1`（或 `?reduced=0` 自动播放）并断言 `data-reduced="false"`；减弱动态测试用 `?reduced=1` 并断言 `data-reduced="true"`、`#app[data-pause-hint="false"]`、`#btn-play` 可用且文案 `播放动效`；opt-in 测试需用真实点击或聚焦按钮后的 Enter/Space，断言 `data-reduced="false"`、`data-playing="true"`、提示隐藏；程序化 `play()` 与 body 全局 `Space` 在 reduced 下应保持 no-op 可单独断言。系统媒体查询缺省行为取决于运行环境（见第 2 节），可用 CDP `Emulation.setEmulatedMedia` 显式模拟 reduce / no-preference 验证。

---

## 9. 实现结构（单文件分层）

主脚本为单文件 IIFE（严格模式），按 6 个注释块组织：

| 块 | 内容 |
|---|---|
| `[A] DATA` | 读取 `#llm-anim-data`（`<script type="application/json">`，逐值等于设计规格 §7.7 的规范 JSON），`deepFreeze`，执行 10 组 `assertInvariants`；调色板 `C`、字体栈 `FONT`、`SPEEDS`、token 索引 `TOKENS`、序列 `SEQ_TOKENS` |
| `[B] DRAW UTILS` | `mulberry32`（固定种子 PRNG）、`clamp/lerp/easeOutCubic/easeInOutCubic/win/fadeIn/pulseWin`、`withAlpha/mixHex`、`roundRectPath/fillRound`、`drawGlow`、`drawCornerBrackets`、`drawTypeToken`、文字/字距/自适应字号工具；输出 ID 显示辅助 `outId(k)` / `outDisplay(id)`（`O01`→`O·01`，仅画布文案） |
| `[C] ILLUSTRATION` | 程序化“月夜灯塔” `drawLighthouse(ctx,x,y,w,h,reveal,opts)`（`opts={reduced, beamAngle, t}`）；离屏静态插画 `makeArtCanvas()`（640×360，`reveal=1, reduced=true`）供 03 幕切片与缩略图；离屏背景 `makeBackgroundCanvas()`（40px 网格/径向渐隐/暗角）；36 个固定种子星尘 `DUST` |
| `[D] SCENE RENDERERS` | `drawBackground`、`drawStageChrome`（L2 chrome + L3 扫描线）、7 个纯函数渲染器 `renderInput / renderTokenize / renderVision / renderFuse / renderPrefill / renderDecode / renderOutput`，注册到 `SCENE_RENDERERS`；`getDecodeFrame(t)` 为 06 幕唯一时间真相 |
| `[E] CONTROLLER` | `createController({ data, onRender })`：状态 `{sceneIndex,t,playing,speed,reduced}`、URL 解析 `parseQuery`、rAF 时钟（`dt = min(dt,0.1) × speed`，一帧可跨多幕；**`init()` 在 `playing && !reduced` 时调用 `schedule()`，`play()` 在 `playing && rafId===null` 时防御性补启且不产生第二循环**）、`init/goTo/play/pause/setSpeed/next/prev/replay/selectScene/setReduced/optIn/getState/getCaption/destroy` |
| `[F] SHELL` | DOM 查询、`render()` 流水线、`fitShellToViewport()`（F-04 视口适配：按外壳高度计算舞台宽度并让 `#app` 与舞台同宽居中）、`syncCanvasSize()` + DPR（≤2）+ `watchDpr()`、`drawPauseHint()`（F-03 画布提示）、字幕/标题/摘要/ARIA 更新、`data-*` 同步、按钮与键盘事件、`#btn-play` reduced opt-in 逻辑、`matchMedia` 监听、`window.__LLM_ANIM__` 冻结句柄、启动顺序（先 `fitShellToViewport()` 再 `render()`，首帧后再补算一次） |

**渲染流水线**：`render()` 读取控制器快照 → 同步画布尺寸（`canvas.width/height = round(帧尺寸 × dpr)`）→ `setTransform(canvas.width/1600, 0, 0, canvas.height/900, 0, 0)` 并重置 `globalAlpha/globalCompositeOperation/setLineDash` → 清屏 → `drawBackground`（L0 + 幽灵幕号）→ `SCENE_RENDERERS[id](ctx, t, env)`（L1）→ 若正常模式暂停在 `t=0` 则 `drawPauseHint` → `drawStageChrome`（L2 + 扫描线 L3）→ 同步 DOM。

- **纯函数画面**：每个场景渲染器只读 `ctx`、`t`、`env`、`DATA`；画面是 `(sceneId, t, reduced)` 的确定函数；不使用 `Math.random`、`Date.now`、`new Date()` 或真实时钟参与渲染；环境装饰运动是 `t` 的纯函数，`reduced` 时固定为初始值。
- **时钟**：仅当 `playing === true && !reduced` 时运行 rAF；`rAF` 由 `rafId` 守卫避免重复循环；初始化自动播放、用户在幕末/终态点击播放、opt-in 均会确保只启动一个循环；暂停/结束取消 rAF 并清空时间戳；暂停状态不调度 rAF。
- **画布尺寸**：`dpr = min(devicePixelRatio || 1, 2)`；逻辑坐标固定 1600×900；`ResizeObserver`（帧尺寸变化）、`window.resize`（含视口适配重算）、`resolution` 媒体查询监听（DPR 变化）都会重绘，不重置幕/时间/播放态；首帧尺寸为 0 时下一帧重试。
- **视口适配**：`fitShellToViewport()` 迭代计算：先按当前宽度测量外壳（顶栏/字幕/分幕/控件 + 内边距）高度，再求 `可用高度 × 16/9` 与 `1600`、可用宽度的最小值得到舞台宽度，把 `#app` 的 `max-width` 设为舞台宽 + 左右内边距（下限 900 外壳宽；窄于 900 的视口按内容宽处理）。CSS 在 `max-height: 1080px` 与 `max-width: 1100px` 下压缩外壳间距、控件高度（分幕 32px、控制按钮 34px、字幕最小高 74/70px、窄屏隐藏 brand-kicker），使 1600×1000 与 1024×768 完整页面壳一屏可见；`1600×1320` 等大屏保持 1552×873 舞台。舞台与字幕/分幕/控件同宽居中；逻辑画布仍 1600×900，仅等比缩放。更矮视口（可用高度不足）在 900 外壳宽处停止收缩并由页面自然纵向滚动（优雅退化，无横向溢出；例如 1024×700 页面高约 717px、1280×720 页面高约 757px）。
- **性能**：背景网格/暗角/插画切片走离屏缓存；每帧星尘 ≤ 36；画布每帧全量重绘但只做 Canvas 2D 基本图元；实测 1× 速度下 rAF 稳定调度（约 60fps）。
- **体积**：约 185 KB（≤ 300 KB）；无构建产物、无第三方库、无内联事件属性、无 `innerHTML`/`eval`。

### 9.1 规格坐标/行为适配记录（设计与 t4 修订）

t2 已按“保持语义、文案、读数与节拍不变，只做最小几何适配”处理设计规格中互相遮挡的坐标；t4 在 Captain 批准下修复 QA 发现并做体验打磨。后续修订规格时建议一并回写：

| 范围 | 规格/原实现 | 采用值 | 原因 |
|---|---|---|---|
| 01 | 图像框下方说明直接在连线上层 | 同位置加 93% 深色圆角垫底并置于连线之后 | 薄荷绿连线 `(1152,581)→(800,690)` 会穿过 `(792,622)` 的说明文字 |
| 04 | 嵌入向量条“3 条水平色带，透明度 0.55” | 3 条 16×8 色带、间隔 1、总高 26；透明度 0.55/0.47/0.39 | 使 3 条色带连成一根可读的“向量条” |
| 04 | 底部等式的 `+`、`=` 未指定颜色 | 运算符用 `--c-text-dim`，四个语义段颜色按规格 | 信息层次更清晰 |
| 05 | 波前起点 y=268 | 起点 y=274，速度 75 px/s，终点仍 724 | 原起点会穿过流程标签基线 `(168,268)` |
| 05 | KV 面板 y=630 以下空白 | 增加列类型图例（模板列/文本列/图像列）与辅助注记“一行 = 一层 · 一列 = 一个 token” | 帮助读者读懂 6×29 网格，不新增数据口径 |
| 06 | 输入行 `w=44, gap=4, pitch=48`，末槽 x=1450..1494 | `w=36, h=72, gap=3, pitch=39`，x=106..1234；槽 ID 仍 18px | 原输入行 29 槽会与右侧面板 `x=1260..1536` 重叠 234px；调整后锚点 `x_i=106+39(i−1)+18` |
| 06 | `输出（已生成 n / 12）` 在 `(106,286)` | 移至顶部与输入标签同行、右对齐 `(1234,146)` | 原位置位于注意力走廊，会与输出行目标权重标签（O01 x=148、O02 x=242 等）及圆环标签重叠 |
| 06 | 自注意力圆环权重标签 `(cx+30, 316)` | 圆环正上方 `(cx, 286)` | 原位置会覆盖下一个输出槽左上角（槽间距仅 10px） |
| 06 | 输出行目标权重标签基线 288、相邻标签上下交替 ±12 | 输出行目标基线 284；t4 起相邻标签（中心距 39px）各向外挪 2px（盒间隙 3→6px），仅在 gap<40 且仍可能相碰时备用上下偏移（输入只向下、输出只向上） | 288 会压住槽顶锚点 4px；`±2px` 使同排权重标签盒间隙达到 6px（QA 建议） |
| 06 | 焦点列表行高 32、基线 `232 + 34k` | 行距 33，基线 `232 + 33k` | 为两行小地图标签与 7 行焦点列表留出间距 |
| 06 | 右上 `STEP 03 / 12` | `STEP 03/12`（去斜杠两侧空格） | 18px 文本与 20px 标题 `本步注意力焦点` 在 276px 面板内宽下仅差 6.8px，去空格后留出 13px 间距 |
| 06 | 小地图单行标签 `(1272,474)`、地图 `y=488..682` | 标签两行：`图像记忆 · 16 patch`（462）、`（KV 已缓存）`（484）；地图 `y=502..696` | 单行文本实测 300.6px，超出 252px 面板内宽 |
| 06 | 焦点权重条起点 x=1404 | x=1400（条宽仍 88） | 避免条尾与右对齐权重数字（18px `.36` 约 32px）相碰 |
| 06 | KV 副读 `每步 +6 格（6 层 × 1 token）` | `每步 +6 格（6 层×1 token）` | 18px 文本宽 266.3px 超出 252px 面板内宽；去 × 两侧空格后 246.6px |
| 06/07（t4/F-05） | 输出 ID 画布显示 `O01` 等 | 统一显示为 `O·01`–`O·12`（06 输出槽、焦点列表、箱 A/B；07 句下 ID、问答卡 ID 行）；06 焦点列表短名起始 x 1308→1320、最大宽 88→72；07 句下 ID 仍 18px 居中，卡内 ID 行宽度增加约 54px 仍在卡内 | 等宽字体下 `O` 与数字 `0` 几乎同形（QA F-05）；数据、ARIA 摘要、调试句柄仍为 `O01`–`O12` |
| 06（t4/F-03） | 暂停在 `t=0` 时画面几乎空白 | 舞台内 `(800,556)` 叠加胶囊提示「已暂停在起点 · 按空格或点击「播放」开始」；`#app[data-pause-hint]` 同步；仅正常模式且暂停且 `t===0` 显示 | 暂停中切幕/`?paused=1` 落到起点易被误认为空白故障（QA F-03）；不改变状态机，不影响其他 `t` 与 reduced |
| 全局（t4/F-04） | `.stage-frame` 固定 `width:100%; max-width:1600px`；1600×1000 页面高 1182、1024×768 页面高 858 | 新增 `fitShellToViewport()` 与 `@media (max-height:1080px)` / `@media (max-width:1100px)` 紧凑样式：1600×1000 下 `#app`≈1376、舞台 1328×747、页面高 1000；1024×768 下 `#app`≈1019、舞台 987×555、页面高 768；1600×1320 仍 1600/1552×873；1920×1080、1366×768 一屏；1024×700（舞台 900×506、页面高约 717）与 1280×720（页面高约 757）等更矮视口在 900 外壳宽处停止收缩并允许纵向滚动 | QA F-04：首屏完整可见优先；逻辑画布仍 1600×900，16:9 等比缩放；字幕条高度在 1600×1000 恒 74px、1024×768 恒 70px（39 条字幕最多 2 行、0 裁切）；紧凑样式下 `.scene-tab` 高 32、`.controls button` 高 34、字幕 padding 缩减、≤1100 宽隐藏 brand-kicker |
| 行为（t4/Captain 决议） | reduced 下 `#btn-play` 禁用、不可覆盖 | reduced 下按钮可用、文案「播放动效」、aria「播放动效（覆盖减弱动态偏好）」；提示文案「减弱动态：手动分幕 · 可点播放动效」；仅按钮真实激活调用 `optIn()` 本会话退出 reduced；`play()`/body Space 仍 no-op；媒体查询切 reduce 仍暂停并回到可 opt-in 的 reduced 状态；不改 URL、不持久化 | Captain 2026-12-16 范围变更（原 spec 相关条款由 t5 设计终验回写修订）；t2 的 13 处几何适配保持不变，t4 仅新增上表标注 t4 的行 |

其余坐标、节拍、文案、读数与规范 JSON 均逐值按设计规格实现；`#llm-anim-data` 与规格 §7.7 完全一致。

---

## 10. 已知限制

1. **示意数据**：所有 token 数量、层数、维度、注意力权重、KV 格数均为教学简化，不代表任何真实模型的参数或输出；真实分词器/ViT/注意力计算未实现。
2. **减弱动态与系统设置**：页面遵循 `prefers-reduced-motion`。若系统/浏览器报告 reduce（如 Windows 关闭了动画效果），无参数或 `?reduced=1` 会以减弱动态模式启动（不自动播放、仅手动分幕终态静帧）；此时可点击 `#btn-play`「播放动效」在本会话显式退出并播放，或直接在 URL 加 `reduced=0`、在系统开启动画效果。初始模式取决于运行环境，请以 `data-reduced` 为准（第 2 节）。
3. **视口适配**：已为 1600×1000 与 1024×768 做整壳一屏适配，并保持 1600×1320 满宽舞台；更矮的视口（例如 1024×700、1280×720）会在最小外壳宽 900 处停止收缩，页面可能出现少量纵向滚动（分别约 17px、37px，无横向溢出）；1024px 以下手机布局不在保证范围内（等比缩小或自然换行，画布内字号随比例变小）。
4. **无音频/旁白/TTS**；无视频/GIF/图片导出；无多语言；无参数编辑器、模型选择器或上传真实图片功能。
5. **无 `postMessage` 运行时协议**：本轮只提供 URL 参数与只读调试句柄，iframe 的父页面控制协议列为后续路线（第 12 节草案，含 `optIn` 命令建议）。
6. **字体**：不加载外链字体，使用系统字体栈；不同操作系统/浏览器的中英文字形宽度略有差异，界面文字均预留了宽度余量，但极端缺失中日韩字体的环境可能出现字形回退。输出 token 在画布中以 `O·01` 形式显示以区别数字 0，数据与 ARIA 仍为 `O01`–`O12`。
7. **性能**：每帧整场景重绘（Canvas 2D），在逻辑 1600×900、DPR=2 下对低端设备可能有帧率压力；视口适配后舞台显示尺寸缩小可减轻光栅化负担，但画布内部分辨率按 DPR 同步缩放。不支持导出或离屏批量渲染。
8. **URL 与状态**：`scene` 只接受 7 个 id（大小写不敏感）或 `1`–`7`；其他值静默回退第 1 幕；播放中不回写 URL/history；刷新后回到 URL/系统偏好决定的初始状态（opt-in 不持久化）。
9. **数据修改**：规范 JSON 内嵌在 HTML 中；如修改数据须同步更新启动断言，并在多个位置保持计数自洽（14/3/11、16/16、29、174、12/246、17）。
10. **截图与文档**：`shots/` 为 t2 历史截图（当时的旧布局/旧 reduced 禁用态）；当前行为、布局与 `O·01` 显示以 `polish/`（t4）与 `qa/`（t3 历史 QA，其中 reduced 按钮禁用/提示文案的断言已被 Captain t4 范围变更取代）为准。1600×1000 与 1024×768 的完整壳现在可一屏截图，无需滚动或全页截图。
11. **减弱动态下其它控件**：`#btn-speed` 在 reduced 下仍可点击（用于 opt-in 后的播放速度，不改变静帧）；`R`/分幕/上一幕/下一幕在 reduced 下只切换终态静帧，不退出 reduced。
12. **暂停在 d 子拍的 KV 读数**：d 子拍中暂停会显示 `before → anim` 的中间值（如 `204 → 209 格`），这是时间函数的真实状态，恢复播放后继续到完成值（第 5.3 节）。

---

## 11. 独立文件与游戏接入状态

- 独立版任务（2026-12-16）交付了可独立复制的 `standalone/llm-process-animation.html` 与本说明；当时未修改游戏源码，历史记录见 `.superpowers/sdd/llm-multimodal-animation/`。
- **路线 B 已落地（2026-12-16）**：游戏内新增原生 React 组件（`src/features/llm-animation/LlmProcessAnimation.tsx` 等）与专用动画屏（`src/ui/screens/LlmAnimationScreen.tsx`），标题页/关卡选择均有「推理动画」入口；支持预设切换、编辑提问/回答、上传本地图片（`image/*`、≤5MB、只读本地、不写存档）。扩展：**每个存档首次进入任意模式关卡时，GameScreen 上方自动叠加推理动画浮层**（默认月夜灯塔、可切橘猫窗台；关闭/Esc 后继续原局并延后显示 MISSION BRIEF）；`quickMode` 跳过自动且不写标记（手动观看关闭仍记为已看）；已结算存档恢复时不自动弹；标题页「重置存档」清除标记；右侧信息栏「推理动画」按钮可手动重看；不丢沙盒/每日/专家/短训局内状态、不改 SaveFile schema。游戏侧说明见 `README.md` 的「LLM 基础概念短片系列（推理动画）」、设计规格 `docs/superpowers/specs/2026-12-16-llm-animation-game-integration-design.md`、增量规格 `docs/superpowers/specs/2026-12-16-game-animation-auto-overlay-design.md` 与 `.superpowers/sdd/game-animation-auto-overlay/`。
- **系列扩展已落地（2026-12-16；该次为 7 集 30 秒/4 幕版本，随后已图形化重做为 5–6 镜/45–60 秒机制示意图）**：上述入口/浮层进一步升级为「LLM 基础概念短片系列」（7 集 30 秒/4 幕固定内容）+ 独立「应用篇 · 多模态读图」（即本独立版对应的 7 幕多模态动画保持既有能力）；新增 `src/features/animation-series/`（共享模板时间线/控制器/1600×900 渲染器/概念播放器/7 集数据/解锁/搜索/按集已看），按通关进度逐集解锁、搜索与锁定提示、按集已看与旧键映射应用篇、自动推荐下一集已解锁未看短片；`SaveFile` schema、引擎、服务端与 standalone HTML 均未改动。设计与证据：`docs/superpowers/specs/2026-12-16-animation-series-design.md`、`docs/superpowers/plans/2026-12-16-animation-series.md`、`.superpowers/sdd/animation-series/qa/`。
- **图形化动画重做已落地（2026-12-16）**：7 集改为 5–6 镜/45–60 秒机制示意图（`mechanism/episodes/<id>.ts`；旧 `episodes/<id>.ts` 为一行转发 shim）；应用篇 7 幕渲染改为 `appGraphRenderer.ts` + `lighthouseArt.ts`（`renderer.ts` 保留兼容转发），数据管线/组件接口/动态编辑与上传/预设不变；`LlmAnimationScreen` 与 `GameAnimationModal` 改用真实时长/幕数，新增 `standalone/all-animations.html` 总览页（源码 `standalone/all-animations.src/`，构建脚本 `scripts/build-all-animations.mjs`）。**`standalone/llm-process-animation.html` 未修改**；`SaveFile` schema、引擎、服务端未改动。设计与证据：`docs/superpowers/specs/2026-12-16-graphical-animation-redesign-design.md`、`docs/superpowers/plans/2026-12-16-graphical-animation-redesign.md`、`.superpowers/sdd/graphical-animation-redesign/qa/` 与 `qa-report.md`。
- **Agent 工作台重构（2026-12-16）**：游戏主线进入聊天中心 Agent 工作台（`src/ui/workbench/` + `src/ui/screens/GameScreen.tsx` 容器，`src/App.tsx` 接线），新增玩家档案/满意度/结算（`src/features/player-profile/`）、工具挂载/Token 上限/真实等待/代码子 Agent（引擎 + `src/features/player-profile/`）、存档 v3 与关卡能力化；应用篇与 7 集短片的入口移至工作台顶栏「推理动画」按钮（`data-testid="open-game-animation"`），已看标记继续用于智力推导（应用篇不计）。独立 HTML 文件仍未被修改，仍是 iframe 路线（12.1）的交付物；游戏内路线 B 仍不加载本文件。
- 独立文件仍保持零外链、零依赖、`file://` 直接打开可用，是第 12.1 节 iframe 路线的交付物；游戏内路线 B **不加载**本文件。两者共享 v1 手写文案/注意力/补丁语义与视觉口径；独立文件继续保留 URL 参数、`window.__LLM_ANIM__` 与 `?reduced=` 语义，组件不使用这些全局或 URL 机制。
- 独立文件已为嵌入预留：URL 参数（初始幕/时间/暂停/减弱动态）、只读调试句柄、纯 JSON 数据块（`#llm-anim-data`）、纯函数渲染 `(ctx, t, env)`、页面壳 DOM 与控制器分离、`data-*` 状态属性（含 `data-pause-hint`）、独立 CSS 变量命名、无全局依赖、视口自适应外壳（嵌入容器保持 16:9 时舞台自动等比缩放并尽量容纳整壳；容器高度不足时舞台按容器宽显示、页面内部可滚动）。

---

## 12. 嵌入路线

### 12.1 路线 A：iframe 嵌入（低成本，建议先用）

```html
<iframe
  src="standalone/llm-process-animation.html?reduced=0&scene=input&paused=1"
  title="多模态大模型推理示意动画"
  loading="lazy"
  style="width:100%; max-width:1600px; aspect-ratio:16/9; border:1px solid #1e2c4a; border-radius:4px; background:#060910;"
></iframe>
```

- 优点：零改造、`file://` 或任意静态服务器均可；样式与脚本完全隔离；内置控件与键盘可用（焦点进入 iframe 后生效）。
- 注意事项：
  - 父页面不要在 iframe 获焦时拦截 `Space` / `←` / `→` / `R` / `Enter`；建议让用户在 iframe 内操作，或先以 `?paused=1` 起始，后续由父页面按钮通过 `postMessage` 控制。
  - **自动播放**：用 `?reduced=0` 可保证无论宿主系统动画设置如何都以正常模式打开并自动播放；默认 URL 则取决于宿主 `prefers-reduced-motion`。若需要静帧封面：`?reduced=1&scene=input` 或 `?reduced=0&scene=input&paused=1`。
  - 若使用 `?reduced=1` 或宿主系统为 reduce，iframe 内初始为减弱动态静帧，`#btn-play` 显示「播放动效」；用户在 iframe 内点击它可本会话退出 reduced 并播放（这是唯一的用户 opt-in 入口，程序化 `play()` 在 reduced 下不生效）。父页面如需强制动效，请在 iframe `src` 中显式带 `reduced=0`。
  - 尺寸保持 16:9：iframe 宽度 ≥ ~1024px 时页面壳可在一屏内适配；iframe 更小/更矮时舞台等比缩小、必要时内部滚动（已知限制）。
  - 若添加 `sandbox="allow-scripts"`，页面仍可运行（不访问父页面、不使用存储、不发起网络请求）。
- 未来 `postMessage` 协议草案（下一轮实现，本轮未实现）：
  - 子页 → 父页：`{ source: 'llm-anim', type: 'ready' }`；状态变化（切幕/播放态变化/reduced 变化/结束）时 `{ source: 'llm-anim', type: 'state', payload: snapshot }`（`snapshot` 字段同 `getState()`）。
  - 父页 → 子页：`{ target: 'llm-anim', type: 'command', command: 'goTo' | 'play' | 'pause' | 'setSpeed' | 'optIn', args: [ ] }`。语义与页面一致：`goTo` 静态跳转并暂停；`play` 在 reduced 下为空操作；**`optIn` 为父页面显式请求退出 reduced 并播放（等同于点击「播放动效」）**，由父页面自行决定是否暴露给用户；`setSpeed` 仅接受 0.5/1/1.5/2。
  - 校验：父页 `event.source === iframe.contentWindow`；`event.origin` 为 `'null'`（`file://`）或约定静态源；子页仅接受 `event.source === window.parent` 的消息。

### 12.2 路线 B：已由游戏内组件落地（2026-12-16）

- **落地文件**：`src/features/llm-animation/` 下 `types.ts`、`tokenize.ts`、`lighthouseAuthored.ts`、`presets.ts`、`scenario.ts`、`controller.ts`、`appGraphRenderer.ts`、`lighthouseArt.ts`、`renderer.ts`（兼容转发）、`LlmProcessAnimation.tsx`；动画屏 `src/ui/screens/LlmAnimationScreen.tsx`；样式 `src/styles/llm-animation.css`；游戏入口 `src/App.tsx`、`src/ui/screens/TitleScreen.tsx`、`src/ui/screens/LevelSelectScreen.tsx`。**LLM 基础概念短片系列（7 集固定分镜/5–6 幕机制示意图/概念播放器/解锁搜索已看）另在 `src/features/animation-series/`**（`mechanism/` 共享原语与每集模块），与上述应用篇（多模态读图）组件并存，详见 `README.md`、`docs/superpowers/specs/2026-12-16-graphical-animation-redesign-design.md`。
- **组件接口**：props `scenario? / autoplay? / speed? / startScene? / startTime? / reduced? / showChrome? / showHeader? / headingLevel? / className? / onSceneChange? / onReducedChange? / onEnd?`；handle `getState / getData / goTo / play / pause / replay / next / prev / selectScene / setSpeed / optIn`；`goTo` / `setSpeed` 非法参数抛 `RangeError`。完整示例与限制见游戏侧 `README.md`「多模态推理动画（游戏内）」及设计规格 §2.8。
- **数据与绘制**：`#llm-anim-data` 的手写内容迁为 `lighthouseAuthored.ts`；Canvas 7 幕绘制已重做为 `appGraphRenderer.ts`（严格 TypeScript，复用 `mechanism/theme.ts` + `mechanism/kit.ts` 的机制图形原语，按 k/N/M 参数化以支持动态场景；`renderer.ts` 仅保留兼容转发）；`lighthouseArt.ts` 负责程序化月夜灯塔插画；自定义场景由 `compileScenario` 生成示意分词、注意力、字幕、摘要与通用 QA 卡；默认灯塔预设保留 v1 手写内容。
- **与独立版差异**：组件默认 `autoplay=false`；无 URL 参数、无 `window.__LLM_ANIM__`；动画屏自带唯一 `h1`、隐藏组件品牌头，并新增预设/编辑/本地图片上传；闯关内另有一次性的自动浮层（仅播放/预设，无编辑/上传）与工作台顶栏「推理动画」手动重看入口；reduced 语义一致（初始静帧 + 按钮「播放动效」opt-in，程序化 `play()` 与 body Space 不绕过）；组件根节点沿用独立页 7 个 `data-*` 状态属性。
- **验收证据**：`.superpowers/sdd/llm-animation-game-integration/` 与 `.superpowers/sdd/game-animation-auto-overlay/`（task 报告、QA 截图/日志、独立审查、final report）；`npm test`、`npm run typecheck`、`npm run build` 全绿。

### 12.3 接口一致性

独立页 `window.__LLM_ANIM__` 的 5 个方法（`goTo / play / pause / setSpeed / getState`）与组件 handle 同名同义；组件 handle 额外提供 `replay / next / prev / selectScene / getData` 与 `optIn()`。独立页只有 `#btn-play` 的真实用户激活可退出 reduced；组件的 `optIn()` 供宿主/按钮调用，但 reduced 下程序化 `play()` 与全局 Space 仍为 no-op。状态快照字段固定为第 8 节的 11 个字段；独立页 `#app` 与组件根节点均有 7 个同名 `data-*` 属性（含 `data-pause-hint`），可直接用于端到端断言。iframe 路线无需修改本文件；路线 B 已落地，见 12.2。

---

## 附录 A：验证与 QA 证据（t4 更新）

- 路线 B（游戏内）验收证据（2026-12-16，独立文件未改动）：`.superpowers/sdd/llm-animation-game-integration/qa/`（标题页入口、默认 7 幕、编辑器、自定义文案、橘猫预设、本地图片上传、1024×768、reduced 初始/opt-in、1-token 边界等截图及 `qa-results.json` / `dynamic-results.json`）；闯关首次自动浮层、MISSION BRIEF 排队、手动重看、quickMode、重置存档、reduced、1024×768 证据在 `.superpowers/sdd/game-animation-auto-overlay/qa/`；任务报告、独立审查与收口见两个 SDD 目录。
- LLM 基础概念短片系列验收证据（2026-12-16，独立文件未改动）：`.superpowers/sdd/animation-series/qa/`（`qa-results.json` 198 项浏览器检查、39 张 1600×1000/1024×768 截图、全量门禁日志）与 `.superpowers/sdd/animation-series/qa-report.md` / `task-qa-report.md`；7 集内容与单集测试见 `src/features/animation-series/episodes/` 与 `tests/features/animationSeriesEpisodes/`。
- 图形化动画重做验收证据（2026-12-16，独立文件 `standalone/llm-process-animation.html` 未改动）：`.superpowers/sdd/graphical-animation-redesign/qa/`（`qa-results.json`、门禁日志、逐集 1600×1000 机制帧、系列页/浮层/应用篇/总览页 1600×1000 与 1024×768 截图）与 `.superpowers/sdd/graphical-animation-redesign/qa-report.md` / `task-qa-report.md`；7 集机制分镜与单集测试见 `src/features/animation-series/mechanism/episodes/` 与 `tests/features/animationSeriesEpisodes/`；总览页经 t10 修复后重建为 414.2 KiB / 424,172 字节（SHA-256 `228A0813…42F6D2`）且与源码构建哈希一致，独立审查与最终收口见 `.superpowers/sdd/graphical-animation-redesign/review.md`、`final-report.md`。
- Agent 工作台重构验收证据（2026-12-16，独立文件未改动）：`.superpowers/sdd/agent-workbench/qa/`（138 项真实浏览器检查、25 张 1600×1000/1024×768 截图、`qa-results.json`、门禁日志）与 `.superpowers/sdd/agent-workbench/qa-report.md`；7 集概念短片/应用篇/自动浮层在其中的场景 A/F 做了回归（系列主页 7 集目录、应用篇编辑与本地图片上传、自动浮层与概念卡排队、应用篇不计智力、重置清除已看键）。
- 最新截图目录：`.superpowers/sdd/llm-multimodal-animation/polish/`（66 张 PNG + `interactive-evidence.json`）：44 张确定性 URL 截图 + 16 张 CDP 交互证据截图 + 6 张局部放大图。
  - 完整壳：`shell-normal-1600x1000.png`、`shell-normal-1024x768.png`、`shell-normal-1600x1320.png`、`shell-1024x700-graceful.png`。
  - 7 幕中段/终态（1600×1000，新布局与 `O·01`）：`s01-mid-1600x1000.png`、`s01-end-1600x1000.png`、`s02-mid-1600x1000.png`、`s02-end-1600x1000.png`、`s03-mid-1600x1000.png`、`s03-encode-1600x1000.png`、`s03-end-1600x1000.png`、`s04-mid-1600x1000.png`、`s04-end-1600x1000.png`、`s05-mid-1600x1000.png`、`s05-end-1600x1000.png`、`s06-intro-1600x1000.png`、`s06-step1-1600x1000.png`、`s06-step4-1600x1000.png`、`s06-step6-1600x1000.png`、`s06-step12-1600x1000.png`、`s06-end-1600x1000.png`、`s07-mid-1600x1000.png`、`s07-end-1600x1000.png`。
  - 1024×768：`s01-end-1024x768.png`、`s03-end-1024x768.png`、`s04-end-1024x768.png`、`s05-end-1024x768.png`、`s06-step6-1024x768.png`、`s06-step12-1024x768.png`、`s06-end-1024x768.png`、`s07-end-1024x768.png`。
  - 暂停起点提示（F-03）：`paused-start-{input,vision,fuse,prefill,decode,output}-1600x1000.png`、`paused-start-prefill-1024x768.png`、`paused-start-decode-1024x768.png`。
  - 减弱动态初始 / opt-in：`reduced-initial-decode-1600x1000.png`、`reduced-initial-decode-1024x768.png`、`reduced-initial-default-1600x1000.png`、`reduced-decode-t575-1600x1000.png`、`reduced-output-end-1024x768.png`；CDP 交互：`reduced-optin-before-decode-1600x1000.png`、`reduced-optin-after-decode-1600x1000.png`、`reduced-optin-t5-before-1600x1000.png`、`reduced-optin-t5-after-1600x1000.png`、`reduced-optin-output-before-1600x1000.png`、`reduced-optin-output-replay-1600x1000.png`、`reduced-optin-default-before-1024x768.png`、`reduced-optin-default-after-1024x768.png`、`reduced-default-initial-1600x1000.png`、`reduced-default-after-optin-1600x1000.png`，状态见 `interactive-evidence.json`。
  - F-01 自动播放证据（CDP 实时）：`f01-autoplay-reduced0-1600x1000.png`、`f01-first-click-paused-1600x1000.png`、`f01-prefill-paused0-1600x1000.png`、`f01-decode-to-output-1600x1000.png`、`f01-default-autoplay-1600x1000.png`，状态见 `interactive-evidence.json`。
  - F-05 放大证据：`zoom-oid-decode-output-1600x1000.png`、`zoom-oid-decode-focus-1600x1000.png`、`zoom-oid-output-sentence-1600x1000.png`、`zoom-oid-output-card-1600x1000.png`、`zoom-oid-decode-output-1024x768.png`、`zoom-oid-decode-focus-1024x768.png`。
- 历史证据：`shots/`（t2 的 35 张，旧布局/旧 reduced 禁用态，仅作 t2 报告留档）、`qa/`（t3 QA 的 50 张 + 6 张放大，其中 reduced 禁用态/旧文案的断言已被 t4 Captain 决议取代）。
- 自测命令（PowerShell，仓库根目录）：

```powershell
# 静态与数据检查（零外链/零随机 API/JSON 与 spec §7.7 深比较/体积）
$p='standalone\llm-process-animation.html'
Select-String -Path $p -Pattern 'https?://|<link\b|@import|@font-face|fetch\(|XMLHttpRequest|WebSocket|EventSource|new Image\(|Math\.random|Date\.now|new Date\(|\bsrc\s*=|<img\b|<video\b|<audio\b|<iframe\b' -AllMatches
node -e 'const fs=require("fs");const d=JSON.parse(fs.readFileSync("standalone/llm-process-animation.html","utf8").match(/<script id="llm-anim-data" type="application\/json">([\s\S]*?)<\/script>/)[1]);console.log(d.textTokens.length,d.patches.length,d.sequence.length,d.outputTokens.length,d.attention.length)'
(Get-Item $p).Length

# 截图（确定性 URL 帧；正常模式显式 reduced=0）
$edge='C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'
$uri=([System.Uri](Resolve-Path 'standalone\llm-process-animation.html').Path).AbsoluteUri
& $edge --headless=new --disable-gpu --hide-scrollbars --no-first-run --user-data-dir="$env:TEMP\edge-polish" `
  --window-size=1600,1000 --virtual-time-budget=1600 `
  --screenshot="$PWD\.superpowers\sdd\llm-multimodal-animation\polish\shell-normal-1600x1000.png" `
  "${uri}?reduced=0&scene=decode&t=7.35&paused=1"
```

- t4 自动化（Edge headless + CDP，临时脚本不入库）：
  - `llm-t4-verify.mjs`：**98/98 PASS**（F-01 自动播放/首次点击即暂停/首次空格即暂停/`play()` 补启与单循环/6 个幕边界自动跨幕/结束态无 rAF 残留、默认打开 no-preference 与 reduce 两种模拟、`?reduced=1` 初始化与本次 opt-in（点击 / 聚焦 Space / 聚焦 Enter / decode→output / input→tokenize / output→input 重播 / decode t=5 续播）、`play()` 与 body Space 在 reduced 下 no-op、媒体查询切换与再次 reduce、`?reduced=0` 覆盖系统 reduce、F-03 提示标记与各场景、F-04 多视口整壳/按钮全部在视口内/真实鼠标点击/39 条字幕高度稳定/无横向溢出/DPR2/缩放往返保持状态、范围与句柄回归、键盘、速度、无外网请求、无 console error 与未捕获异常）。
  - 历史 t2 CDP 套件（`llm-anim-cdp.mjs` 109 项）已随行为变更更新为 t4 套件；t3 QA 的 `qa-suite.mjs` 中依赖旧 reduced 禁用/旧提示文案的断言需由 QA/t5 按 Captain 决议更新后复跑（t4 未修改 QA 脚本与报告）。
- `file://` 直接加载与复制到含空格目录均可运行；单文件约 185 KB；`#llm-anim-data` 与 spec §7.7 深比较 `true`；无 console error / 无未捕获异常 / 0 个 http(s)/ws 请求。
