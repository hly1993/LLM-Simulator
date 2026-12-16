# LLM 基础概念短片系列（7 集）+ 按通关进度逐集解锁 设计规格

- 文档类型：设计规格（design spec）
- 日期：2026-12-16
- 状态：已定稿，待实现
- 本规格**取代**同文件旧草稿（旧草稿按游戏六个概念 C1–C6 规划「推理动画系列」）；旧草稿中「多模态读图作为第 1 集」及对应解锁/已看设计全部作废。
- 上游（继续有效的约束）：
  - `docs/superpowers/specs/2026-12-16-llm-animation-game-integration-design.md`（路线 B：多模态 7 幕动画、动画屏、编辑器、入口）
  - `docs/superpowers/specs/2026-12-16-game-animation-auto-overlay-design.md`（闯关首次自动浮层、MISSION BRIEF 排队、手动重看、键盘隔离、每存档标记语义）
  - 本规格只覆盖与上述规格冲突的部分：标题页/关卡选择「推理动画」入口指向的页面内容、游戏内自动/手动浮层的推荐与解锁规则、已看标记的按集扩展。
- 用户目标：把游戏内推理动画扩展为「LLM 基础概念短片系列」——**一个短片只解释一个基础概念**，必须包含「注意力机制」与「Transformer 架构」；基于现有未提交的路线 B 单集动画与闯关自动浮层继续演进，不改坏既有功能。

## 1. 目标与背景

当前工作树（未提交）已有两套能力：

1. 一套固定 7 幕、108 秒的「多模态大模型如何读懂一张图」Canvas 动画（`src/features/llm-animation/`），带「月夜灯塔」「橘猫窗台」预设、文案编辑、本地图片上传；由标题页/关卡选择的「推理动画」入口打开 `LlmAnimationScreen`。
2. 闯关自动浮层 `GameAnimationModal`：每个存档首次进入任意模式关卡时自动展示上述多模态动画（可切预设，无编辑/上传），关闭后继续原局；侧栏有手动重看按钮；旧 `llm-agent-sim/game-animation-seen='1'` 标记控制是否自动出现。

本次把「推理动画」升级为 **LLM 基础概念短片系列**：7 个 30 秒概念短片，每集只讲一个基础概念；既有「多模态读图」动画改为系列内的**独立「应用篇」**保留全部能力；游戏内自动浮层改为按通关进度逐集推荐基础概念短片。系列内容固定为数据脚本，不逐集编写专属渲染器。

| # | 目标 | 可见证据 |
|---|---|---|
| G1 | 「推理动画」入口打开系列主页：展示系列标题、7 集基础概念短片目录（编号/短标签/时长/锁定/已看）与进度；既有「应用篇 · 多模态读图」作为独立入口保留完整功能 | 自动化测试 + 浏览器 QA |
| G2 | 固定 7 集、每集只讲一个基础概念，必须包含「注意力机制」（第 1 集）与「Transformer 架构」（第 3 集）；每集 4 幕 30 秒、Canvas 1600×900、确定性渲染 | 剧集数据/时间线/渲染器测试 |
| G3 | 共享 4 幕概念短片模板（引入 6s → 拆解 10s → 对比 8s → 总结 6s）：字幕连续覆盖、隐藏摘要完整、reduced/键盘/生命周期语义与既有动画一致 | 控制器/渲染器/播放器测试 |
| G4 | 按通关进度逐集硬解锁：第 1 集默认解锁；第 k 集（k=2..7）在通关剧情关 `level-(k-1)`（`best.stars ≥ 1`）后解锁；锁定集在系列页与浮层中禁用并显示解锁条件 | 解锁纯函数测试 + UI 测试 |
| G5 | 已看按集记录在独立 localStorage 键，不写 SaveFile；旧键 `llm-agent-sim/game-animation-seen='1'` 保留为「应用篇已看」标记；重置存档清除全部已看 | 存储/重置测试 |
| G6 | 系列页支持本地关键词搜索：过滤 7 集目录；锁定剧集在搜索结果中仍可见、禁用并显示解锁条件；搜索不改变解锁/已看/当前选中/播放 | 搜索纯函数测试 + 页面/浮层测试 |
| G7 | 游戏内自动浮层升级为系列浮层：非 quickMode、非恢复已结算存档时，自动展示「下一集已解锁且未看」的基础概念短片；没有可推荐剧集时不自动弹；关闭后把当前展示的剧集记为已看；有待展示 MISSION BRIEF 时仍等浮层关闭 | GameScreen/App 测试 + QA |
| G8 | 游戏内手动「推理动画」按钮打开同一系列浮层：可看已解锁剧集和「应用篇」；应用篇可切预设，概念集固定内容、无编辑/上传；关闭记录当前剧集已看；不丢非持久化模式状态 | GameScreen 测试 + QA |
| G9 | 不回归既有功能：既有「多模态读图」7 幕动画/预设/编辑/上传/自动浮层行为语义保留；现有全量测试、双 project typecheck、build 通过；不新增依赖；不改 SaveFile schema、引擎、服务端、standalone HTML、既有 spec/plan | `npm test`、`npm run typecheck`、`npm run build`、文件范围检查 |

### 非目标

- 不把「多模态读图」算作基础概念系列的一集：它覆盖多模态全流程而不是单一基础概念，只作为系列内独立「应用篇」存在。
- 不给 7 集概念短片提供文案编辑、图片上传或预设切换；这些只留在「应用篇」。
- 不做每集专属 Canvas 场景或独立渲染器；7 集共用 4 幕概念短片模板与同一渲染器。
- 不做搜索后端、搜索历史、URL 参数或跨刷新持久化；搜索纯内存、按当前输入即时过滤。
- 不把系列短片嵌入关卡效果窗、结算流程或常驻播放器；只在系列主页与 GameScreen 模态浮层中出现。
- 不修改 `src/features/llm-animation/*`（既有 7 幕引擎、组件、预设、控制器、渲染器、场景编译）与 `standalone/llm-process-animation.html`；不修改 `SaveFile`/`prefs` schema、存档迁移、引擎、LLM 客户端或服务端。
- 不新增加载/动画/搜索依赖；不使用外部图片、字体或网络请求。
- 不做配音/TTS/视频导出；不改变游戏 6 个剧情关自身的内容与解锁逻辑。
- 不把已看/解锁写入存档，也不从存档 `progress.unlocked` 数组反推剧集解锁（解锁只看 `progress.best` 的星级）。

## 2. 关键决策与方案对比

### 2.1 已确认决策

| 决策 | 结论 |
|---|---|
| 系列定位 | **LLM 基础概念短片系列**：7 集固定，每集只解释一个基础概念；包含注意力机制与 Transformer 架构 |
| 既有「多模态读图」定位 | **系列内独立「应用篇」**：单独入口，始终可看，不计入 7 集目录/解锁/进度；不是系列第 1 集 |
| 新剧集制作方式 | **共享 4 幕概念短片模板** + 每集固定结构化脚本（不逐集写专属绘制） |
| 解锁规则 | 按通关剧情关进度**逐集硬解锁**：第 1 集默认解锁，第 k 集需通关 `level-(k-1)`；锁定不可播放且显示解锁条件 |
| 已看规则 | 按集独立 localStorage 键；旧键映射「应用篇」；重置存档清除全部；不写 SaveFile |
| 入口 | 标题页/关卡选择保留单一「推理动画」入口（文案、`data-testid="open-llm-animation"` 不变），打开系列主页；应用篇在系列主页与浮层内各有独立入口 |
| 自动浮层 | 从「每存档一次的多模态动画」升级为「每次出现推荐下一集已解锁未看的概念短片」；无推荐不弹；应用篇不自动推荐 |
| 搜索 | 系列主页与游戏内浮层各有一个「搜索剧集」输入框；使用同一纯函数按标题/短标签/概念标签/简介/关键词过滤 7 集；锁定与已看状态在结果中保持 |
| 架构方案 A（选中） | 新增独立系列模块 `src/features/animation-series/` + 共享概念播放器；系列页/浮层按类型选用 `ConceptEpisodePlayer` 或既有 `LlmProcessAnimation`；解锁由 `Progress` 纯函数计算，已看由 localStorage 按集存储 |

- **方案 B（拒绝）**：把 7 个基础概念各写一套专属 Canvas 场景。视觉自由度最高，但每集独立设计/实现/QA，超出范围且内容与结构难统一。
- **方案 C（拒绝）**：复用既有 7 幕多模态模板改文案。结构语义不匹配（7 幕是图文问答流程，不是注意力/Transformer 等单一概念），会误导学习者。
- **方案 D（拒绝）**：把多模态动画作为第 1 集、7 个概念排 2–8 集。这样只有 6 个剧情关可映射 7 个解锁点，且违反「一个短片只解释一个基础概念」。
- **方案 E（拒绝）**：只做软推荐、不锁手动观看。用户要的是按通关进度逐集解锁的硬解锁（系列页与浮层均适用）。

## 3. 系列内容与剧集清单

### 3.1 系列元数据

```ts
export const SERIES_META = {
  id: 'llm-foundations',
  title: 'LLM 基础概念短片系列',
  subtitle: '7 集短片，每集只讲透一个基础概念',
  kicker: 'LLM FOUNDATIONS · 基础概念短片',
} as const;

export const APP_EPISODE = {
  id: 'multimodal',
  label: '应用篇 · 多模态读图',
  title: '多模态大模型如何读懂一张图',
  short: '多模态读图',
} as const;
```

- 入口按钮文案保持「推理动画」（标题页/关卡选择/游戏侧栏）；进入后为系列主页。
- 系列主页 `h1` = `SERIES_META.title`；选中剧集详情标题为 `h2`（应用篇为 `应用篇：多模态大模型如何读懂一张图`）；所有播放器内场景标题使用 `h3`（`headingLevel={3}`）。
- 游戏内浮层 `h2#game-animation-title` = `SERIES_META.title`（`ModalDialog` 的 `labelledBy` 指向它）。

### 3.2 固定七集目录（最终清单，不再变动）

| 集 | id | 标题 | 短标签 | 唯一概念（本集只讲这个） | 时长 | 解锁条件 |
|---|---|---|---|---|---|---|
| 01 | `attention` | 注意力机制：模型如何“看重点” | 注意力 | 注意力机制：相关度打分 → softmax 权重 → 对 Value 加权求和 | 30s | 默认解锁 |
| 02 | `self-attention` | 自注意力与多头注意力：词与词互相打分 | 自注意力 | 自注意力与多头注意力：同一序列内 Q/K/V 互相关注，多组头并行看不同关系 | 30s | 通关 `level-1` |
| 03 | `transformer` | Transformer 架构：一层层堆起来的积木 | Transformer | Transformer 架构：从词元到输出的整体数据流与 N 层堆叠 | 30s | 通关 `level-2` |
| 04 | `tokens-embeddings` | 词元与嵌入：文字怎样变成向量 | 词元与嵌入 | 词元与嵌入：文本切词元 → 词表 ID → 嵌入向量 | 30s | 通关 `level-3` |
| 05 | `positional-encoding` | 位置编码：词序从哪里来 | 位置编码 | 位置编码：把“第几个”的位置信息加进词元表示 | 30s | 通关 `level-4` |
| 06 | `ffn-residual-layernorm` | 前馈网络、残差与层归一化：每层的加工与稳定器 | 前馈与残差 | 子层内的加工与稳定：FFN 逐位置非线性加工、残差捷径、LayerNorm 稳定数值 | 30s | 通关 `level-5` |
| 07 | `kv-cache-generation` | KV Cache 与自回归生成：一个词一个词往外蹦 | KV Cache | 自回归生成与 KV Cache：逐词预测循环 + 复用历史 Key/Value 不重算 | 30s | 通关 `level-6` |

- 每集 `order` 为 `1..7`，`duration` 固定 `30`；7 集共 28 幕（每集 4 幕）。
- 剧集 id 顺序即 `SERIES_EPISODE_IDS` 数组顺序，也是解锁、推荐、目录展示顺序；不得重排。
- 每集 `order` 与 `id`、`title`、`short`、`conceptTag`、`tagline`、`keywords`、`script` 均为固定数据，测试逐项锁定。
- 短标签用于选择按钮/浮层 chips；`conceptTag` 用于脚本/总结/画布标注；`tagline` 用于详情简介。
- 所有集数都是独立可看的短片；除第 1 集外按上述条件锁定。解锁不依赖观看顺序，只看通关进度。

### 3.3 逐集脚本大纲（共享 4 幕模板）

每集脚本字段（`ConceptEpisodeScript`）固定为 4 幕；下面是每集必须落到各自独立文件 `src/features/animation-series/episodes/<id>.ts` 的固定文本大纲（由对应剧集作者逐字写入，并在该集测试文件中锁定；文件边界与并行分工见 §3.7）。`tone` 取值见 §3.4。

#### 第 01 集 · 注意力机制（`attention`）

- `hook`: kicker `#01 · 注意力机制`；title `模型该看哪儿？`；question `一句话里，每个词该向谁“取信息”？`；tags `['Query / Key / Value', '按相关度加权']`
- `breakdown`: title `三步算出注意力`；steps：
  1. `打分` — `用 Query 和每个 Key 做点积，得到相关性分数。`（tone `attention`）
  2. `归一化` — `分数过 softmax，变成和为 1 的注意力权重。`（tone `text`）
  3. `汇总` — `用权重对 Value 加权求和，得到这一位置的输出。`（tone `value`）
- `contrast`: title `平均地看 vs 按相关度看`；badLabel `平均地看`；badItems `['每个词一视同仁', '重点被背景信息冲淡']`；goodLabel `按相关度看`；goodItems `['相关词获得更高权重', '信息按需汇入当前位置']`
- `takeaway`: title `一句话记住`；line `注意力 = 按相关度，对信息加权求和。`；bullets `['Query 找相关，Key 被打分，Value 被汇总', 'softmax 把分数变成和为 1 的权重', '权重高代表更相关，不是绝对正确']`；conceptTag `注意力机制 · Attention`；callout `模型读长文时，靠它决定“看哪一段”。`

#### 第 02 集 · 自注意力与多头注意力（`self-attention`）

- `hook`: kicker `#02 · 自注意力与多头注意力`；title `谁在注意谁？`；question `同一句话里，词与词之间怎么互相“看见”？`；tags `['Self-Attention', 'Multi-Head']`
- `breakdown`: title `自注意力 + 多头`；steps：
  1. `同一来源` — `Q、K、V 全来自同一句话的同一批词元。`（tone `text`）
  2. `互相关注` — `每个词给整句打分，再汇总整句的信息。`（tone `attention`）
  3. `多头并行` — `多组 Q/K/V 各自算注意力，再拼接投影。`（tone `value`）
- `contrast`: title `单头 vs 多头`；badLabel `只看一种关系`；badItems `['所有词只按同一套权重汇总', '关系多了容易顾此失彼']`；goodLabel `多头各看一面`；goodItems `['不同头关注指代、搭配等关系', '拼接后信息更丰富']`
- `takeaway`: title `一句话记住`；line `自注意力 = 同一序列里，词与词互相关注。`；bullets `['Q/K/V 同源，才有“自”注意力', '每个头是一套独立的投影', '多头 = 并行多组视角再合并']`；conceptTag `自注意力与多头注意力 · Self-Attention & Multi-Head`；callout `Transformer 每一层都靠它混合上下文。`

#### 第 03 集 · Transformer 架构（`transformer`）

- `hook`: kicker `#03 · Transformer 架构`；title `模型长什么样？`；question `把注意力、词元、位置拼起来，会得到什么？`；tags `['Transformer Block', 'N 层堆叠']`
- `breakdown`: title `一张架构地图`；steps：
  1. `输入` — `文本切成词元，查表成嵌入，再加上位置信息。`（tone `text`）
  2. `积木块` — `每层 = 注意力子层 + 前馈子层，都带残差与归一化。`（tone `attention`）
  3. `输出` — `N 层之后接输出头，在每个位置给词表打分。`（tone `output`）
- `contrast`: title `循环网络 vs Transformer`；badLabel `逐词串行`；badItems `['必须等上一个词算完', '长距离信息要一步步传']`；goodLabel `整句并行`；goodItems `['一次前向同时处理整句', '任意两词可直接建立联系']`
- `takeaway`: title `一句话记住`；line `Transformer = 堆 N 层的“注意力 + 前馈”。`；bullets `['输入：词元嵌入 + 位置编码', '每层：注意力混合信息，前馈加工信息', '输出头把向量变成下一个词的概率']`；conceptTag `Transformer 架构 · Architecture`；callout `GPT 这类模型就是很多层 Transformer 块堆出来的。`

#### 第 04 集 · 词元与嵌入（`tokens-embeddings`）

- `hook`: kicker `#04 · 词元与嵌入`；title `文字怎么进模型？`；question `模型不认识汉字和字母，它先看到了什么？`；tags `['Token', 'Embedding']`
- `breakdown`: title `两步：切、查`；steps：
  1. `分词元` — `文本被切成词元，常见词或子词各算一个。`（tone `text`）
  2. `查编号` — `每个词元在词表里对应一个整数 ID。`（tone `neutral`）
  3. `变向量` — `用 ID 查嵌入表，得到一串小数组成的向量。`（tone `value`）
- `contrast`: title `只认字面 vs 用向量`；badLabel `只认字面`；badItems `['比较字符串无法算“相似”', '每个词都要单独写规则']`；goodLabel `用向量表示`；goodItems `['语义相近的词向量也靠近', '所有运算都能在数字上进行']`
- `takeaway`: title `一句话记住`；line `词元是单位，嵌入是它的数字坐标。`；bullets `['分词器决定怎样切词元', '词表把词元映射成 ID', '嵌入表把 ID 变成向量']`；conceptTag `词元与嵌入 · Tokens & Embeddings`；callout `“你好”和“您好”是否接近，取决于学到的向量。`

#### 第 05 集 · 位置编码（`positional-encoding`）

- `hook`: kicker `#05 · 位置编码`；title `顺序去哪儿了？`；question `把词打乱，注意力看到的有什么不同？`；tags `['位置信息', '词序']`
- `breakdown`: title `把顺序写进向量`；steps：
  1. `天生的盲区` — `注意力只看相关度，本身不含先后顺序。`（tone `attention`）
  2. `生成位置向量` — `按位置序号生成（或学习出）一个同维度的向量。`（tone `text`）
  3. `加起来` — `把位置向量加到词元嵌入上，顺序就进入表示。`（tone `value`）
- `contrast`: title `不加位置 vs 加位置`；badLabel `一袋词`；badItems `['“猫追狗”和“狗追猫”看起来一样', '顺序信息完全丢失']`；goodLabel `有序的序列`；goodItems `['每个位置有独特的位置向量', '相同词在不同位置表示不同']`
- `takeaway`: title `一句话记住`；line `位置编码 = 给每个词元加上“第几个”的信息。`；bullets `['注意力对顺序不敏感', '位置向量与词元嵌入逐维相加', '正弦/可学习（加性）/RoPE（旋转 Q/K）都是常见做法']`；conceptTag `位置编码 · Positional Encoding`；callout `删掉位置编码，“我打你”和“你打我”就难分了。`

#### 第 06 集 · 前馈网络、残差与层归一化（`ffn-residual-layernorm`）

- `hook`: kicker `#06 · 前馈网络 · 残差 · 层归一化`；title `一层里除了注意力还有什么？`；question `注意力之后，每个位置还会被怎么处理？`；tags `['FFN', 'Residual / LayerNorm']`
- `breakdown`: title `加工 + 稳定`；steps：
  1. `前馈加工` — `先升维、过激活函数、再降维，逐位置做非线性变换。`（tone `output`）
  2. `残差捷径` — `把子层输入直接加到输出上：x + 子层(x)。`（tone `value`）
  3. `层归一化` — `对每个位置的向量做归一化，让数值保持稳定。`（tone `text`）
- `contrast`: title `没有稳定器 vs 有稳定器`；badLabel `硬堆深网络`；badItems `['梯度难传，深层易训不动', '激活值越堆越大或越跑越偏']`；goodLabel `残差 + LayerNorm`；goodItems `['捷径让梯度和信息容易回流', '归一化把数值拉回稳定区间']`
- `takeaway`: title `一句话记住`；line `注意力混合信息，FFN 加工信息，残差与归一化保驾护航。`；bullets `['FFN 对每个位置独立做非线性加工', '残差：输出 = 输入 + 子层(输入)', 'LayerNorm：按位置把向量归一化']`；conceptTag `前馈网络 · 残差 · LayerNorm`；callout `没有它们，深层的 Transformer 很难训起来。`

#### 第 07 集 · KV Cache 与自回归生成（`kv-cache-generation`）

- `hook`: kicker `#07 · KV Cache 与自回归生成`；title `回答为什么一个词一个词出来？`；question `每生成一个词，模型都要重算整句话吗？`；tags `['自回归', 'KV Cache']`
- `breakdown`: title `生成循环 + 缓存`；steps：
  1. `预测下一个` — `用当前位置的输出给词表打分，选出一个新词元。`（tone `output`）
  2. `接到末尾` — `把新词元拼回输入，再预测下一个，循环往复。`（tone `text`）
  3. `只算新的` — `历史 Key/Value 存入缓存；每步只为新词元算 K/V。`（tone `value`）
- `contrast`: title `每步重算 vs KV Cache`；badLabel `每步重算整句`；badItems `['历史 token 的 K/V 反复计算', '越长越慢，浪费算力']`；goodLabel `缓存历史 K/V`；goodItems `['预填充算一次，缓存复用', '解码每步只算新词元的 Q/K/V']`
- `takeaway`: title `一句话记住`；line `自回归逐词生成，KV Cache 让历史不再重算。`；bullets `['每步只预测 1 个新词元', '预填充并行，解码串行', '缓存 Key/Value，不缓存结果']`；conceptTag `KV Cache 与自回归生成`；callout `对话越长、缓存越大，这也是显存的压力来源。`

每集还带以下元数据（用于目录/搜索/标注）：

| id | short | conceptTag | tagline | keywords（搜索用，全部小写匹配） |
|---|---|---|---|---|
| `attention` | 注意力 | 注意力机制 · Attention | 按相关度打分，再对信息加权求和。 | 注意力, Attention, Query, Key, Value, softmax, 权重, 加权求和, 看重点 |
| `self-attention` | 自注意力 | 自注意力与多头注意力 · Self-Attention & Multi-Head | 同一句话里词与词互相关注，多组头并行看不同关系。 | 自注意力, Self-Attention, 多头, Multi-Head, Q K V, 并行的头, 关系 |
| `transformer` | Transformer | Transformer 架构 · Architecture | 嵌入、注意力、前馈、残差与归一化如何堆成 N 层。 | Transformer, 架构, 编码器, 解码器, 注意力, Attention, 前馈网络, 残差, 层归一化, 堆叠 |
| `tokens-embeddings` | 词元与嵌入 | 词元与嵌入 · Tokens & Embeddings | 先切成词元，再查表变成可计算的向量。 | 词元, Token, 分词, BPE, 嵌入, Embedding, 向量, 词表, ID |
| `positional-encoding` | 位置编码 | 位置编码 · Positional Encoding | 注意力不分先后，位置编码把“第几个”写进向量。 | 位置编码, Positional Encoding, 位置, 顺序, 词序, RoPE, 旋转位置编码, 正弦 |
| `ffn-residual-layernorm` | 前馈与残差 | 前馈网络 · 残差 · LayerNorm | FFN 加工每个位置，残差与 LayerNorm 让深层网络稳得住。 | 前馈网络, FFN, MLP, 残差, Residual, 层归一化, LayerNorm, 归一化, 稳定训练 |
| `kv-cache-generation` | KV Cache | KV Cache 与自回归生成 | 每次只预测下一个词元，缓存历史 Key/Value 避免重算。 | KV Cache, 缓存, 自回归, Autoregressive, 预填充, 解码, 生成, Key, Value, 逐词 |

### 3.4 共享概念短片模板与脚本字段

概念短片数据结构（`src/features/animation-series/types.ts`）：

```ts
import type { AnimationSpeed, Caption } from '../llm-animation/types';

export const SERIES_EPISODE_IDS = [
  'attention',
  'self-attention',
  'transformer',
  'tokens-embeddings',
  'positional-encoding',
  'ffn-residual-layernorm',
  'kv-cache-generation',
] as const;
export type SeriesEpisodeId = (typeof SERIES_EPISODE_IDS)[number];
export const APP_EPISODE_ID = 'multimodal' as const;
export type EpisodeViewId = SeriesEpisodeId | typeof APP_EPISODE_ID;
export type SeriesEpisodeOrder = 1 | 2 | 3 | 4 | 5 | 6 | 7;

export const CONCEPT_SCENE_IDS = ['hook', 'breakdown', 'contrast', 'takeaway'] as const;
export type ConceptSceneId = (typeof CONCEPT_SCENE_IDS)[number];
export const CONCEPT_SCENE_DURATIONS = [6, 10, 8, 6] as const;
export const CONCEPT_TOTAL_DURATION = 30;
export type ConceptTone = 'neutral' | 'text' | 'attention' | 'output' | 'value';

export interface ConceptStep {
  label: string;
  detail: string;
  tone: ConceptTone;
}

export interface ConceptEpisodeScript {
  hook: { kicker: string; title: string; question: string; tags: [string, string] };
  breakdown: { title: string; steps: [ConceptStep, ConceptStep, ConceptStep] };
  contrast: {
    title: string;
    badLabel: string;
    badItems: [string] | [string, string];
    goodLabel: string;
    goodItems: [string] | [string, string];
  };
  takeaway: {
    title: string;
    line: string;
    bullets: [string, string, string];
    conceptTag: string;
    callout: string;
  };
}

export interface SeriesEpisode {
  order: SeriesEpisodeOrder;
  id: SeriesEpisodeId;
  title: string;
  short: string;
  conceptTag: string;
  tagline: string;
  keywords: readonly string[];
  duration: typeof CONCEPT_TOTAL_DURATION;
  script: ConceptEpisodeScript;
}

export interface ConceptSceneData {
  id: ConceptSceneId;
  number: 1 | 2 | 3 | 4;
  title: string;
  short: string;
  duration: number; // 6 / 10 / 8 / 6
  summary: string;
  captions: Caption[]; // { from, to, text, hot? }
}

export interface ConceptTimeline {
  episodeId: SeriesEpisodeId;
  order: SeriesEpisodeOrder;
  title: string;
  short: string;
  conceptTag: string;
  totalDuration: typeof CONCEPT_TOTAL_DURATION;
  scenes: [ConceptSceneData, ConceptSceneData, ConceptSceneData, ConceptSceneData];
}

export type { AnimationSpeed };
```

`buildConceptTimeline(episode: SeriesEpisode): ConceptTimeline`（`src/features/animation-series/timeline.ts`）确定性生成 4 幕时间线，**不依赖随机/墙钟**：

| 幕 | id | short | duration | title | 字幕区间与文本 |
|---|---|---|---|---|---|
| 1 | `hook` | `引入` | 6 | `script.hook.title` | `[0,2.5)` `${kicker}：${question}`（`hot: true`）；`[2.5,4.5)` `本集只讲一个概念：${takeaway.conceptTag}。`；`[4.5,6)` `关键词：${tags[0]} / ${tags[1]}。` |
| 2 | `breakdown` | `拆解` | 10 | `script.breakdown.title` | 区间 `[0,3.4)`、`[3.4,6.7)`、`[6.7,10)`，第 i 条 `${i+1}. ${step.label}：${step.detail}` |
| 3 | `contrast` | `对比` | 8 | `script.contrast.title` | `[0,4)` `${badLabel}：${badItems.join('；')}。`；`[4,8)` `${goodLabel}：${goodItems.join('；')}。` |
| 4 | `takeaway` | `总结` | 6 | `script.takeaway.title` | `[0,2.5)` `${line}`；`[2.5,4.5)` `记住三点：${bullets.join('；')}。`；`[4.5,6)` `${callout}` |

隐藏摘要（`summary`，读屏用）模板（确定性生成）：

- `hook`：`第 1 幕 引入：${question} 本集只讲一个概念：${takeaway.conceptTag}。`
- `breakdown`：`第 2 幕 拆解：① ${steps[0].label}：${steps[0].detail} ② ${steps[1].label}：${steps[1].detail} ③ ${steps[2].label}：${steps[2].detail}`
- `contrast`：`第 3 幕 对比：${badLabel} → ${badItems.join('、')}；${goodLabel} → ${goodItems.join('、')}。`
- `takeaway`：`第 4 幕 总结：${line} 要点：① ${bullets[0]} ② ${bullets[1]} ③ ${bullets[2]} 呼应：${callout}`

约束：

- 每幕字幕必须：第一条 `from = 0`；相邻两条 `prev.to === next.from`；最后一条 `to === duration`；每条 `to > from` 且文本非空；每幕摘要非空。
- `totalDuration = 30`；4 幕时长固定 `[6, 10, 8, 6]`；场景 `number` = 1..4；`scenes` 顺序固定为 `hook → breakdown → contrast → takeaway`。
- 时间线与脚本均为固定数据，不读取网络、`Date.now`、`Math.random`、`new Date(`。
- 渲染与播放全部为教学示意；画布/页面需出现「教学示意 · 非真实模型参数」口径。

### 3.5 概念短片渲染器

- `src/features/animation-series/conceptRenderer.ts`：

```ts
export interface ConceptRenderFrameOptions {
  sceneId: ConceptSceneId;
  sceneIndex: number; // 0..3
  t: number; // 秒，[0, scene.duration]
  reduced: boolean;
  showPauseHint?: boolean;
}
export interface ConceptRenderer {
  /** 在已设置为 1600×900 逻辑坐标变换的 ctx 上绘制一帧。 */
  drawFrame(ctx: CanvasRenderingContext2D, options: ConceptRenderFrameOptions): void;
}
export function createConceptRenderer(timeline: ConceptTimeline): ConceptRenderer;
```

- Canvas 逻辑坐标 **1600×900**，CSS 16:9 自适应；绘制只用 Canvas 2D 与内置调色板，不使用外部图片/字体/网络；同一 `(timeline, sceneId, t, reduced)` 输出确定。
- 公共层：深色网格/扫描线背景；顶部 `LLM 基础概念 · {pad2(order)} / 07` 与 `{conceptTag}`；右上角幕指示 `{pad2(scene.number)} / 04 · {scene.short}`；底部进度条（按全局 30s 推进）与 `教学示意 · 非真实模型参数 · 每个短片只讲一个概念`；底部提示与字幕条/画布不重叠。
- 4 幕画面与节拍（入画动画按 `t` 展开，终态保持）：
  - `hook`：kicker（0–0.9s）、大标题（0.6–1.8s）、核心问题（1.6–3.0s）、两个标签（2.8–4.2s）依次出现；4.2s 后完整终态。
  - `breakdown`：3 张编号步骤卡片（01/02/03）与连接箭头；卡片按字幕区间起点 `[0, 3.4, 6.7]` 依次出现，当前步高亮；`t ≥ 6.7` 后三张卡片全部可见到 10s。`tone` 映射画布强调色：`neutral → --c-text-dim`、`text → --c-context`、`attention → --c-attention`、`output → --c-output`、`value → --c-trust`。
  - `contrast`：左右两列（bad 左 / good 右），bad 列 0–2.6s 出现、good 列 2.6–5.2s 出现；bad 用 `--c-risk` 警示色，good 用 `--c-trust` 信任色；`t ≥ 5.2` 后两列全部可见到 8s。bad/good 标签与条目全部绘制。
  - `takeaway`：关键句大字（0–1.8s）、3 条要点（1.8–3.8s）、conceptTag 与 callout 条（3.8–5.4s）出现；`t ≥ 5.4` 后完整可见到 6s。
- 暂停在起点提示：`showPauseHint` 为真时在画布绘制 `已暂停 · 按空格或点播放继续`；其余情况不绘制。
- `reduced` 语义：`reduced === true` 时禁用循环装饰动效（扫描线/闪烁），只画静态帧；播放器在 reduced 下始终把 `t` 置于当前幕 `duration`（终态），因此 `t = duration` 时必须完整呈现该幕所有文本与图形。
- 文本安全区与单行适配：正文/标签的安全区为画布左右各留 ≥80px（`x ∈ [80, 1520]`）；顶部信息带（y≈0–132）与底部进度条/教学声明（y≥812）不与正文重叠。所有正文/标签**单行绘制、不换行**（每段文本单次 `fillText`，不拆成多行）；当 `measureText` 宽度超过可用宽度时，按可用宽度**自动缩小字号**适配安全区（字号下限沿用实现中各文本层级已有的最小字号，不新增更小字号）；缩到最小字号仍超宽时，按可用宽度截断并追加 `…`（截断后含 `…` 的测量宽度不得超过可用宽度），不得越过左右安全区、不得抛错。每幕关键文本（问题、步骤标签/详情、对比标签/条目、takeaway 行/要点/callout/概念标签、顶部集数与概念标签、底部教学声明）必须全部绘制在安全区内；固定 7 集数据不得触发截断（完整文本可绘制）。**长文本夹具测试要求**：用一份含超长字段（长度足以使最小字号仍超宽）的中英混合夹具剧集驱动 `createConceptRenderer` 绘制 4 幕，记录每次 `fillText` 时的文本、字号、`measureText` 宽度与绘制位置/对齐方式，断言所有文本测量范围不越过 `[80, 1520]`、不抛错、不折行，且至少一段按上述规则截断并以 `…` 结尾（由 repair 任务补齐该测试与所需实现）。
- 不读取随机/墙钟，不抛出异常；`t` 超出范围时按 `[0, duration]` 处理或由控制器保证。

### 3.6 概念短片控制器与播放器

- 控制器 `src/features/animation-series/conceptController.ts`：与既有 `src/features/llm-animation/controller.ts` 语义一一对应（不要求复用同一实现，但不得修改旧控制器）。对外提供：
  - `createConceptController({ timeline, initial, onRender, onSceneChange?, onReducedChange?, onEnd? })`；
  - 方法：`getState()`（`{ sceneId, sceneIndex, sceneNumber, sceneTitle, t, duration, playing, speed, reduced, sceneCount, totalDuration }` 冻结快照）、`getScene()`、`getCaption()`、`play()`、`pause()`、`toggle()`、`replay()`、`next()`、`prev()`、`selectScene(sceneId | number)`、`goTo(sceneId | number, t?)`、`setSpeed(speed)`、`setReduced(reduced)`、`optIn()`、`destroy()`；
  - `conceptCaptionAt(scene, t)`：`t >= duration` 时取最后一条字幕；否则取包含 `t` 的字幕（区间左闭右开 `[from, to)`）；若 `t` 落在字幕区间空缺处，回退取最后一条字幕；仅当 `captions` 为空数组时返回空字符串。
  - 关键语义：初始 `autoplay && !reduced` 时**立即启动唯一 rAF**（不依赖首个用户交互）；首帧只建立时间基准，之后 `dt = min(dt, 0.1) × speed`；跨幕重置 `t=0` 并触发 `onSceneChange`；到达末幕终点停止时钟、`playing=false`、`t=duration`、触发一次 `onEnd`；`play()` 在末幕终点从头重播，在非末幕终点进下一幕；`navTo` 暂停时落 `t=0`，reduced 下落目标幕 `duration`；`reduced=true` 初始 `t` 为首幕 `duration`、`playing=false`、无 rAF；reduced 下 `play()/toggle()` no-op，仅 `optIn()`（按钮原生激活）退出 reduced 并从当前位置播放（若当前在幕末则按既有规则进入下一幕/回第一幕）；`setReduced(true)` 停钟并暂停，`setReduced(false)` 不自动播放；`setSpeed` 非法抛 `RangeError`；`goTo` 非法 scene/t 抛 `RangeError`；`destroy()` 停钟且不再触发回调；不写全局/URL/存储。
- 播放器 `src/features/animation-series/ConceptEpisodePlayer.tsx`：

```ts
export interface ConceptEpisodePlayerProps {
  episode: SeriesEpisode;
  autoplay?: boolean; // 默认 false
  speed?: AnimationSpeed; // 默认 1
  reduced?: boolean; // 缺省跟随系统 prefers-reduced-motion
  headingLevel?: 2 | 3; // 默认 2；系列页与浮层传 3
  className?: string;
  onSceneChange?: (sceneId: ConceptSceneId) => void;
  onReducedChange?: (reduced: boolean) => void;
  onEnd?: () => void;
}
export function ConceptEpisodePlayer(props: ConceptEpisodePlayerProps): JSX.Element;
```

- 用户可见语义与既有 `LlmProcessAnimation` 保持一致（可复用 `.llm-anim` 样式，不修改旧组件）：
  - 根节点：`className="llm-anim llm-anim--concept${className ? ' ' + className : ''}"`、`data-testid="llm-anim"`、`data-anim-kind="concept"`、`data-episode-id={episode.id}`、`tabIndex={-1}`，以及 7 个状态属性：`data-scene-id`（hook/breakdown/contrast/takeaway）、`data-scene-index`（1..4）、`data-t`（两位小数）、`data-playing`（true/false）、`data-speed`、`data-reduced`（true/false）、`data-pause-hint`（`!reduced && !playing && t === 0` 时为 true）。不渲染品牌顶栏（无 `showHeader`）；始终渲染 Chrome（无 `showChrome` 关闭开关）。
  - 舞台：`.llm-anim__stage-frame`（`aria-label="动画舞台"`，pointerdown 聚焦根节点）；`<canvas className="llm-anim__stage" data-testid="concept-anim-canvas" width={1600} height={900} role="img" aria-label={`第 ${scene.number} 幕 ${scene.title} 示意画面`} aria-describedby={summaryId + ' ' + captionId}>`，canvas 内 fallback 文本 `第 N 幕 标题：摘要`。DPR 上限 2；`ResizeObserver` 可用时重绘；卸载时清理观察器与 rAF。
  - 字幕条：`.llm-anim__caption-bar` 内场景计数 `data-testid="concept-anim-scene-counter"`（`01 / 04`）、场景标题 `data-testid="concept-anim-scene-title"`（`h2` 或 `h3`，文本 `${pad2(number)} · ${title}`）、字幕 `<p data-testid="concept-anim-caption" aria-live="polite" aria-atomic="true">`（仅文本变化才更新，避免重复播报）。
  - 分幕 tab：4 个按钮（`.llm-anim__scene-tab`，`data-scene={scene.id}`，`aria-label={`跳到第 ${i+1} 幕：${title}`}`），仅当前项 `aria-current="step"`；内容 `编号 + scene.short`（`01 引入`…）。
  - 控制条 `role="group" aria-label="播放控制"`：播放/暂停按钮 `.llm-anim__play`（`data-mode` 为 `playing|paused|ended|reduced`；文案/`aria-label` 与既有组件一致：`暂停 / 暂停播放（空格）`、`播放 / 开始播放（空格）`、`重播 / 重播（空格）`、`播放动效 / 播放动效（覆盖减弱动态偏好）`）；`上一幕（←）`、`下一幕（→）`（首/末幕禁用）；`重播（R）`；速度按钮 `速度 ×{speed}`（`aria-label="播放速度 {speed} 倍，点击切换为 {next} 倍"`，点击循环 `0.5 → 1 → 1.5 → 2 → 0.5`）；时间读数 `.llm-anim__time-readout`（`aria-hidden="true"`，`${t.toFixed(1)} / ${duration.toFixed(1)} s`）；reduced 提示 `.llm-anim__reduced-hint`（`hidden={!reduced}`，文本 `减弱动态：手动分幕 · 可点播放动效`）。
  - 隐藏摘要 `.llm-anim__sr-only`，`data-testid="concept-anim-summary"`，`aria-live="off"`，文本为当前幕 `summary`。
  - 无编辑、无上传、无预设、无图片加载提示、无注意力/KV 数据；不写全局变量、URL 或存储。
- 键盘语义（与既有组件一致）：
  - 仅在焦点位于组件内或 `document.body`/`document.documentElement` 时响应；焦点在外部可聚焦元素、输入控件（input/textarea/select/contenteditable，含搜索框）时不拦截；`ctrl/meta/alt` 组合键忽略，输入法 composing 忽略。
  - `Space`：播放/暂停；`ev.repeat` 时 `preventDefault` 不切换；焦点在按钮/链接/输入等原生交互元素上时不拦截（保留按钮原生激活）；reduced 下 `body` Space no-op。
  - `←` / `→`：上一幕 / 下一幕（`preventDefault`）；`R`/`r`：重播（非 repeat）。事件只绑定在 `document` 上，卸载时移除。
- reduced 语义：
  - `reduced` 未传时跟随 `window.matchMedia('(prefers-reduced-motion: reduce)')` 并监听变化；传入布尔值时由宿主决定初始值并随 prop 变化同步。
  - 初始 reduced：`t = 首幕 duration`（`hook` 终态）、`playing=false`、无 rAF 调度（frameQueue 不新增）、按钮文案 `播放动效`、`data-reduced="true"`；仅点击播放按钮（含原生 Enter/Space 激活）或宿主 `optIn` 可退出 reduced 并开始播放；程序化 `play()` 与 body Space 不绕过 reduced；opt-in 不写回存档/存储。
  - 播放中 `reduced` 变 true：立即停钟、`playing=false`、`onReducedChange(true)`；`reduced` 变 false 不自动播放；`data-reduced="true"` 下 CSS transition/animation 关闭。
- 生命周期与数据变化：
  - `autoplay=true && !reduced` 初始即刻调度唯一 rAF（防 F-01 回归）；前进/暂停/重播/切幕/速度不产生重复 rAF；到末幕终点停止后无残留 rAF；`onEnd` 只在 rAF 推进到末幕终点时触发一次。
  - 卸载时取消 rAF、移除 `keydown`/`resize` 监听、断开 ResizeObserver，不再回调 `onSceneChange`/`onEnd`。
  - `speed` prop 变化同步到控制器；`episode.id` 变化（宿主应同时以 `key={episode.id}` 重挂载）时销毁旧控制器、重建时间线/控制器/渲染器并以初始态从 `t=0`（reduced 为首幕终态）开始；`autoplay`/`reduced` 初始值只在重建时决定。

### 3.7 每集独立文件、共享接口与并行分工

**目标**：共享模板/引擎与每集内容彻底分开，使共享引擎与基础设施（team t2）完成后，可以按「一集一个任务、一位作者负责一集」并行实现与测试，互不修改对方文件。

**目录与文件边界**：

```text
src/features/animation-series/
  types.ts                         # 共享类型与常量（仅 t2/engine 维护）
  episodes/
    index.ts                       # SERIES_META、APP_EPISODE、SERIES_EPISODES 注册表（仅 t2/engine 维护）
    attention.ts                   # 第 01 集，作者 E01 独占
    self-attention.ts              # 第 02 集，作者 E02 独占
    transformer.ts                 # 第 03 集，作者 E03 独占
    tokens-embeddings.ts           # 第 04 集，作者 E04 独占
    positional-encoding.ts         # 第 05 集，作者 E05 独占
    ffn-residual-layernorm.ts      # 第 06 集，作者 E06 独占
    kv-cache-generation.ts         # 第 07 集，作者 E07 独占
  timeline.ts / progress.ts / search.ts / conceptController.ts / conceptRenderer.ts / ConceptEpisodePlayer.tsx  # 仅 t2/engine 维护
```

**每集文件的稳定接口**（所有 7 个文件完全一致）：

- 文件路径固定为 `src/features/animation-series/episodes/<id>.ts`，`<id>` 必须等于 §3.2 的集 id（也是文件名与 `SERIES_EPISODE_IDS` 中的值）。
- **默认导出**一个类型为 `SeriesEpisode` 的对象（`import type { SeriesEpisode } from '../types'; const episode: SeriesEpisode = {...}; export default episode;`）。
- 固定字段：
  - `order`：1..7，必须等于 `SERIES_EPISODES` 中的位置及 `SERIES_EPISODE_IDS.indexOf(id) + 1`；不得改动；
  - `id`：本集固定 id；不得改动；
  - `title`、`short`、`conceptTag`、`tagline`、`keywords`、`duration: 30`、`script`：必须逐项等于 §3.2 元数据表与 §3.3 脚本大纲（固定数据、纯字面量，不动态计算，不读取随机/墙钟/网络/本地存储）；
  - `script` 的 4 幕字段完整：`hook`、`breakdown`（恰好 3 步）、`contrast`（bad/good 各 1–2 条）、`takeaway`（恰好 3 条 bullets），所有字符串非空。
- 每集文件只写本集数据，不导出函数/副作用，不 import 其它剧集文件，不修改 `types.ts`、`episodes/index.ts`、其它 6 个剧集文件或任何共享引擎/UI 文件。

**注册表 `episodes/index.ts`（仅 t2/engine 维护）**：

```ts
import attention from './attention';
import selfAttention from './self-attention';
import transformer from './transformer';
import tokensEmbeddings from './tokens-embeddings';
import positionalEncoding from './positional-encoding';
import ffnResidualLayerNorm from './ffn-residual-layernorm';
import kvCacheGeneration from './kv-cache-generation';

export const SERIES_META = { ... } as const;
export const APP_EPISODE = { ... } as const;
export const SERIES_EPISODES = [
  attention,
  selfAttention,
  transformer,
  tokensEmbeddings,
  positionalEncoding,
  ffnResidualLayerNorm,
  kvCacheGeneration,
] as const satisfies readonly SeriesEpisode[];
```

- 注册表用定长只读元组（避免 `noUncheckedIndexedAccess` 下 `SERIES_EPISODES[0]` 变成可能 `undefined`），顺序固定为 §3.2 顺序；测试断言 `SERIES_EPISODES.length === 7`、`SERIES_EPISODES[i].id === SERIES_EPISODE_IDS[i]`、`SERIES_EPISODES[i].order === i + 1`、`duration === 30`、字段非空；`attention`/`transformer` 必须在表内。共享结构测试只做结构不变量断言，不锁定各集最终脚本文案（文案由每集测试锁定），因此可在骨架/最终内容上均通过。
- **t2 初始化骨架**：t2 在共享任务中创建 7 个剧集文件作为**类型合法、结构完整的最小骨架**（固定 `order`/`id`/`title`/`short`/`conceptTag`/`tagline`/`keywords` 与占位脚本字符串，保证注册表可编译、共享测试可运行）；骨架脚本不含最终文案，由各集任务（§3.7 验收点）完整替换该文件内容。每集任务完成后不得再保留任何占位/未决文案。
- **并行时序**：t2（共享类型/注册表骨架/时间线/进度/搜索/存储/控制器/渲染器/播放器）完成后，Captain 可按每集一个任务并行分配 E01–E07；每个 E 任务只改 `episodes/<id>.ts` 与新增 `tests/features/animationSeriesEpisodes/<id>.test.ts`。UI 集成任务（t3）只依赖共享 API 与固定元数据/顺序，可与 E01–E07 并行，其测试不得断言具体脚本文案；全部 E 任务与 UI 任务完成后才进入 QA（t4）与审查（t5）。

**每集验收点**（每集任务必须用 `tests/features/animationSeriesEpisodes/<id>.test.ts` 自动化覆盖，命令见 §8）：

| 验收点 | 集 / 文件 | 必须验证 |
|---|---|---|
| AC-EP-01 | 01 `attention` · `episodes/attention.ts` | 元数据/脚本字段与 §3.2/§3.3 第 01 集逐字一致（含 `line`、3 个 `bullets`、`callout`、`keywords` 含 `softmax`）；`buildConceptTimeline` 生成的字幕/摘要含本集 `question`、3 个步骤 `label/detail`、bad/good 条目、`line`、`bullets`、`callout` 且连续覆盖 4 幕；渲染器 4 幕终态关键文本可绘制；`filterSeriesEpisodes('注意力')` 与 `filterSeriesEpisodes('softmax')` 包含 `attention`；文件无随机/墙钟/网络/存储调用。 |
| AC-EP-02 | 02 `self-attention` · `episodes/self-attention.ts` | 同上逐字锁定第 02 集（`title`/`short`/`conceptTag`/`tagline`/`keywords`/全部脚本字段）；时间线/渲染器关键文本；`filterSeriesEpisodes('多头')`、`filterSeriesEpisodes('Self-Attention')` 包含 `self-attention`。 |
| AC-EP-03 | 03 `transformer` · `episodes/transformer.ts` | 同上逐字锁定第 03 集；`filterSeriesEpisodes('Transformer')` 只包含 `transformer`（按固定关键词表）；时间线/渲染器关键文本；文件无随机/墙钟/网络/存储调用。 |
| AC-EP-04 | 04 `tokens-embeddings` · `episodes/tokens-embeddings.ts` | 同上逐字锁定第 04 集（含 `BPE`、`Embedding` 等关键词）；`filterSeriesEpisodes('词元')`、`filterSeriesEpisodes('BPE')` 包含 `tokens-embeddings`；时间线/渲染器关键文本。 |
| AC-EP-05 | 05 `positional-encoding` · `episodes/positional-encoding.ts` | 同上逐字锁定第 05 集（含 `RoPE`、`位置编码` 等关键词）；`filterSeriesEpisodes('位置')`、`filterSeriesEpisodes('RoPE')` 包含 `positional-encoding`；时间线/渲染器关键文本。 |
| AC-EP-06 | 06 `ffn-residual-layernorm` · `episodes/ffn-residual-layernorm.ts` | 同上逐字锁定第 06 集（含 `FFN`、`Residual`、`LayerNorm` 等关键词）；`filterSeriesEpisodes('残差')`、`filterSeriesEpisodes('LayerNorm')` 包含 `ffn-residual-layernorm`；时间线/渲染器关键文本。 |
| AC-EP-07 | 07 `kv-cache-generation` · `episodes/kv-cache-generation.ts` | 同上逐字锁定第 07 集（含 `KV Cache`、`自回归` 等关键词）；`filterSeriesEpisodes('KV Cache')`、`filterSeriesEpisodes('自回归')` 包含 `kv-cache-generation`；时间线/渲染器关键文本；文件无随机/墙钟/网络/存储调用。 |

> 上述 `filterSeriesEpisodes(...)` 的「包含」断言在各集任务完成后的全量/QA 运行中生效；共享搜索机制的测试用独立夹具验证通用规则（`tests/features/animationSeriesSearch.test.ts`），不绑定具体集文案。

## 4. 进度、解锁、搜索与已看

### 4.1 解锁（纯函数，可单测）

模块 `src/features/animation-series/progress.ts`（依赖 `Progress` 类型与 `LEVEL_ORDER`，不写存储）：

```ts
export function clearedStoryLevelCount(progress: Progress): number;
export function unlockedEpisodeCount(progress: Progress): number;
export function isEpisodeUnlocked(episode: Pick<SeriesEpisode, 'order'>, progress: Progress): boolean;
export function unlockHint(episode: Pick<SeriesEpisode, 'order'>): string | null;
export function nextRecommendedEpisodeId(
  unlockedCount: number,
  hasSeen: (id: SeriesEpisodeId) => boolean,
): SeriesEpisodeId | null;
```

- `clearedStoryLevelCount(progress)` = `LEVEL_ORDER` 中 `(progress.best[id]?.stars ?? 0) >= 1` 的关卡个数（0–6）。只统计 6 个剧情关；沙盒/每日/专家/短训不写入也不计入；重复通关只算 1；失败/0 星不算。
- `unlockedEpisodeCount(progress)` = `Math.min(7, 1 + clearedStoryLevelCount(progress))`（1–7）。第 1 集始终解锁。
- `isEpisodeUnlocked(episode, progress)` = `episode.order <= unlockedEpisodeCount(progress)`。
  - 说明：按已通关的剧情关**数量**解锁（正常游戏流程中通关关卡必然构成前缀：0 关→1 集、通关 level-1→2 集、…、通关 level-6→7 集）；不读取 `progress.unlocked`，也不按具体关卡号跳集。异常种子存档若只通关了 `level-2`，仍只按通关数解锁 2 集，不会越过总数。
- `unlockHint(episode)`：order 1 返回 `null`；order k（2..7）返回 `通关第 ${order - 1} 关解锁`（如 `通关第 1 关解锁` … `通关第 6 关解锁`）。
- `nextRecommendedEpisodeId(unlockedCount, hasSeen)`：按 `SERIES_EPISODES` 顺序，跳过 `order > unlockedCount` 的剧集，返回第一个 `hasSeen(id) === false` 的剧集 id；没有返回 `null`。`hasSeen` 只会对已解锁剧集调用（实现可跳过锁定集不调用）。调用方传入的 `unlockedCount` 来自 `unlockedEpisodeCount`（1..7）。
- 解锁状态不额外持久化，由 `Progress.best` 实时推导；重置存档/新存档后自动恢复为仅第 1 集解锁。
- 应用篇不受此规则限制，始终可看。

### 4.2 已看标记（独立 localStorage，不改 SaveFile）

扩展现有 `src/storage/gameAnimationSeen.ts`：

```ts
export const GAME_ANIMATION_SEEN_KEY = 'llm-agent-sim/game-animation-seen'; // 旧键：应用篇（多模态读图）已看
export const SERIES_SEEN_PREFIX = 'llm-agent-sim/animation-series-seen/';

// 旧 API 保留原语义（映射应用篇/兼容既有测试）
export function hasSeenGameAnimation(): boolean;
export function markGameAnimationSeen(): void;
export function clearGameAnimationSeen(): void;

export function seriesEpisodeSeenKey(id: SeriesEpisodeId): string; // `${SERIES_SEEN_PREFIX}${id}`
export function hasSeenEpisode(id: SeriesEpisodeId): boolean; // 该集键 === '1'
export function markEpisodeSeen(id: SeriesEpisodeId): void; // setItem(key, '1')
export function clearEpisodeSeen(id: SeriesEpisodeId): void; // removeItem(key)，供测试/维护
export function clearAllAnimationSeen(): void; // 删除旧键 + 全部 7 个按集键
```

- 所有 localStorage 访问均 `try/catch`（隐私模式/被禁时：读返回 `false`、写/删静默 no-op、不抛错）。
- 7 个按集键固定为：`llm-agent-sim/animation-series-seen/{id}`（id 取 `SERIES_EPISODE_IDS`）。
- 旧键 `llm-agent-sim/game-animation-seen='1'` 只表示**应用篇已看**：不参与 7 集进度统计、不满足任何集已看、不解锁剧集、也不再抑制新的系列自动推荐。
- 不写 `SaveFile`/`prefs`；不影响 v1/v2 迁移与 `save.run`；旧键/新键互不混淆（单独 mark 一个不影响另一个）。
- 写入时机：
  - **系列主页**：点击选择某个已解锁概念集时立即 `markEpisodeSeen(id)`；概念播放器触发 `onEnd` 时 `markEpisodeSeen(当前选中 id)`。页面加载时默认自动选中的概念集在用户点击或播放结束前**不写**已看。点击「应用篇」入口或应用篇播放器 `onEnd` 时 `markGameAnimationSeen()`（旧键）。默认选中永远不是应用篇，因此页面加载不会自动写已看。
  - **游戏内浮层**：浮层关闭（关闭按钮或 `Esc`）时，把**当前展示**的剧集记为已看——概念集 → `markEpisodeSeen(id)`；应用篇 → `markGameAnimationSeen()`。打开浮层本身不写；切换到其他剧集后关闭只写最终展示的那个；`quickMode` 跳过自动浮层时不写，手动打开并关闭仍写当前展示剧集。
  - **重置存档**：`App.resetSave()` 在 `clearSave` 后调用 `clearAllAnimationSeen()`，清除旧键与全部 7 个按集键；新存档 7 集均未看、仅第 1 集解锁。
- 测试基建 `tests/setup.ts`：`beforeEach` 在现有 `INTRO_SEEN_KEY='1'`、`GAME_ANIMATION_SEEN_KEY='1'` 之外，把全部 7 个按集键也设为 `'1'`（通过 `SERIES_EPISODE_IDS` + `seriesEpisodeSeenKey`），使既有 GameScreen/App 测试默认代表「系列都看过、不会自动弹浮层」。需要复现「首次」的新测试显式调用 `clearAllAnimationSeen()`（清掉 8 个键）。

### 4.3 搜索（本地纯函数 + 两个界面共用）

模块 `src/features/animation-series/search.ts`：

```ts
export function filterSeriesEpisodes(
  query: string,
  episodes: readonly SeriesEpisode[] = SERIES_EPISODES,
): SeriesEpisode[];
```

- 匹配规则：`query.trim().toLowerCase()` 后按空白拆成若干 token；token 为空时返回全部 7 集（按顺序，新数组）。否则返回满足「每个 token 都是该集搜索串的子串」的剧集（AND 语义，按系列顺序）。
- 每集搜索串（小写）由以下字段用空格拼接：`id`、`order`（如 `1`）与两位编号（如 `01`）、`title`、`short`、`conceptTag`、`tagline`、`keywords`。中文按子串匹配，英文大小写不敏感。按固定数据：`注意力` 匹配第 1/2/3/5 集（第 05 集 tagline「注意力不分先后，位置编码把“第几个”写进向量。」含“注意力”）；`位置` 匹配第 5/6 集（第 05 集标题/标签/关键词、第 06 集 tagline「FFN 加工每个位置…」含“位置”）；`残差` 匹配第 3/6 集（第 03 集 tagline/关键词、第 06 集标题/标签/关键词含“残差”）；`Transformer`（`transformer`）只匹配第 3 集；`KV Cache` 按 `kv` 与 `cache` 匹配第 7 集；不存在词返回空数组。
- 确定性：不读状态、不受锁定/已看/progress 影响、不修改输入；不写存储/URL；不依赖随机/墙钟。
- 搜索**不会**改变解锁/已看，也**不会**隐藏锁定剧集：命中的锁定集仍然出现并保持禁用 + 解锁条件；命中的已解锁未看/已看状态原样保留；搜索没有命中时显示空态。
- 搜索**不会**改变当前选中的剧集、播放器实例/播放进度或已看写入；过滤只作用于剧集选择列表。

## 5. 界面与交互

### 5.1 系列主页（改造 `LlmAnimationScreen`）

- Props：

```ts
export interface LlmAnimationScreenProps {
  onBack: () => void;
  backLabel?: string; // 默认 '返回标题'
  reduced?: boolean; // 来自 App：系统 prefers-reduced-motion 或存档 reduceMotion
  progress?: Progress; // 来自 App：save.progress；省略时按 emptyProgress()（仅第 1 集解锁）
}
```

- App 传 `progress={save.progress}`；其余 `onBack/backLabel/reduced` 保持既有来源。入口按钮（标题页/关卡选择）文案 `推理动画` 与 `data-testid="open-llm-animation"` 不变；打开/返回仍不写存档、不调用 `recordResult`/`handleResult`/`acknowledgeMigration`，返回回到来源屏。
- 页面结构（`<main className="llm-anim-screen" data-testid="llm-animation-screen">`）：
  - 顶部栏：返回按钮（`data-testid="llm-anim-back"`，`← {backLabel}`）；kicker `SERIES_META.kicker`；唯一 `h1` = `SERIES_META.title`；副标题 `SERIES_META.subtitle`；进度 `data-testid="series-progress"`，文本 `已解锁 {N} / 7 · 已看 {M} / 7`（N = `unlockedEpisodeCount(progress)`，M = 7 集中 `hasSeenEpisode(id)` 的数量；不把应用篇计入）。
  - 搜索区：`<label>` 文本 `搜索剧集` 关联输入框（`data-testid="series-search"`，`type="search"`，placeholder `搜索概念：注意力 / Transformer / KV Cache`）；有输入时显示「清除搜索」按钮（`data-testid="series-search-clear"`，`aria-label="清除搜索"`，点击清空并保持焦点在输入框）；状态文本 `role="status"` / `aria-live="polite"`、`data-testid="series-search-status"`：空查询（trim 后为空）显示 `共 7 集`，有命中显示 `找到 {n} 集`，无命中显示 `没有匹配「{trimmed}」的剧集`。
  - 剧集选择区（`role="group" aria-label="选择剧集"`）：渲染 `filterSeriesEpisodes(query)` 的结果（空查询时 7 集全部）。每个剧集为原生 `<button type="button">`，`data-testid={`series-episode-${id}`}`，`data-state="locked" | "seen" | "unseen"`；内容含两位编号、`short`、`30 秒`、状态文案（`已看`/`未看`/`锁定`）；选中项 `aria-current="true"`。锁定集 `disabled`，在按钮内/紧邻处**可见**显示 `锁定 · {unlockHint(ep)}`（如 `锁定 · 通关第 2 关解锁`），点击无效、不会改变选中/播放器；`unlockHint` 为空仅可能出现在第 1 集（永远解锁）。搜索无命中时选择区显示空态 `data-testid="series-search-empty"`，文本 `没有匹配「{trimmed}」的剧集，试试「注意力」「位置」「KV Cache」。`；当前选中项即使被搜索过滤掉，详情与播放器仍保持原状。
  - 应用篇入口区：在 7 集选择区下方独立呈现（标注 `应用篇 · 不计入 7 集进度`），按钮 `data-testid="series-app-entry"`，文本 `应用篇 · 多模态读图`、副文案 `多模态大模型如何读懂一张图 · 7 幕 · 108 秒`、状态 `已看`/`未看`（读旧键 `hasSeenGameAnimation()`），`data-state="seen" | "unseen"`，选中时 `aria-current="true"`；不受搜索过滤、不受解锁限制，始终可点。
  - 选中剧集详情：
    - 概念集（已解锁）：`h2` 为 `episode.title`；元信息行含 `概念 {pad2(order)} / 07`、`{conceptTag}`、`30 秒`、已看状态；简介为 `tagline`；无编辑/上传/预设按钮；提示 `系列固定内容（无编辑/上传）` 可省略，但不得渲染编辑/上传控件。下方播放器为 `<ConceptEpisodePlayer key={episode.id} episode={episode} autoplay reduced={reduced} headingLevel={3} onEnd={...} />`。`onEnd` 时写该集已看并刷新状态/进度。
    - 应用篇：`h2` 为 `应用篇：多模态大模型如何读懂一张图`；元信息行含 `应用篇`、`7 幕`；保留既有预设按钮组（`llm-anim-preset-lighthouse` / `llm-anim-preset-cat`，`aria-pressed`）、`llm-anim-edit-toggle`（`编辑文案与图片` / `收起编辑`，`aria-expanded`/`aria-controls`）、编辑器面板（`llm-anim-editor`，字段 `llm-anim-prompt-input`/`llm-anim-answer-input`/`llm-anim-image-input`、计数、错误 `llm-anim-editor-errors`、`llm-anim-apply`/`llm-anim-cancel`/`llm-anim-reset-image`）、应用状态行（`llm-anim-apply-status`）以及既有校验/上传/恢复/应用逻辑；播放器为 `<LlmProcessAnimation key={`app-${applied.rev}`} scenario={applied.scenario} autoplay reduced={reduced} showHeader={false} headingLevel={3} />`。点击应用篇入口时写旧键（已看）；应用篇播放到 `onEnd` 也写旧键。
  - 默认选中：挂载时计算一次——`nextRecommendedEpisodeId(unlockedEpisodeCount(progress ?? emptyProgress()), hasSeenEpisode) ?? SERIES_EPISODES[0].id`（即下一集已解锁且未看；没有则第 1 集）。默认选中不写已看；永不默认选中应用篇。若 `progress` 变化导致当前选中的概念集变锁定，回退选中第 1 集（正常流程不会出现）。
  - 选择切换：点击已解锁概念集 → 选中它、`markEpisodeSeen(id)`、刷新已看状态；若应用篇编辑器打开则先关闭并丢弃未应用草稿；旧播放器卸载、新播放器以 `key={id}` 从 `t=0` 自动播放（reduced 下静帧、无 rAF）。点击应用篇 → 选中应用篇、`markGameAnimationSeen()`；概念播放器卸载；应用篇播放器使用内存中的 `applied` 状态从头播放。切回概念集不写应用篇之外的额外状态；已应用的自定义场景在本次页面会话内保留。
  - 布局：1600×1000 下编辑器关闭时顶栏、搜索/7 集选择、详情与播放器/控件均在页面内可见且无横向溢出；1024×768 下无横向溢出、允许纵向滚动；编辑器打开时允许纵向滚动且无横向溢出；新 CSS 追加 `.llm-anim-series*`（仍以 `.llm-anim` 开头）并复用既有 `.llm-anim-screen*`；不覆盖全局类。
  - 页脚（`.llm-anim-screen__foot`）：`所有短片均为教学示意，数字不代表真实模型参数；已看标记仅保存在本机浏览器，不写入存档；概念短片为固定内容，不提供编辑/上传。`

### 5.2 游戏内系列浮层（改造 `GameAnimationModal`）

- Props：

```ts
export interface GameAnimationModalProps {
  unlockedCount: number; // 1..7，来自 unlockedEpisodeCount(progress)
  initialEpisodeId: EpisodeViewId; // 通常是推荐概念集；也允许 'multimodal' 兼容手动指定应用篇
  reduced: boolean;
  onClose: (viewedEpisodeId: EpisodeViewId) => void;
}
```

- 外层继续用 `ModalDialog`：`className="llm-anim-game-modal"`、`labelledBy="game-animation-title"`、`data-testid="game-animation-modal"`、`onClose={() => onClose(selected)}`。头部：kicker `OPTIONAL BRIEFING · 推理动画`；`h2#game-animation-title` = `SERIES_META.title`；当前剧集行 `data-testid="game-animation-current"`（概念集：`第 {order} / 7 集 · {title}`；应用篇：`应用篇 · 多模态大模型如何读懂一张图`）；关闭按钮 `data-testid="game-animation-close"` 文案 `关闭并继续`；应用篇选中时显示预设按钮组（`game-animation-preset-lighthouse` / `game-animation-preset-cat`）；无编辑/上传控件。
- 剧集选择区（`role="group" aria-label="选择剧集"`）：
  - 7 个概念集紧凑 chips：`data-testid={`game-animation-episode-${id}`}`，`data-state="locked" | "seen" | "unseen"`，内容含编号 + `short`；选中项 `aria-current="true"`；锁定的 chips `disabled`，并在按钮内/紧邻处**可见**显示 `{unlockHint(ep)}`（如 `通关第 1 关解锁`），点击无效。
  - 应用篇 chip：`data-testid="game-animation-app"`，文本 `应用篇 · 多模态读图`，`aria-current="true"`（选中时），始终可用、不参与解锁与搜索过滤（搜索只过滤 7 个概念集）。
  - 搜索：`<label>` 文本 `搜索剧集` 关联输入框 `data-testid="game-animation-search"`（`type="search"`，placeholder `搜索概念：注意力 / Transformer / KV Cache`）；有输入时显示 `game-animation-search-clear`；状态 `data-testid="game-animation-search-status"`（`role="status"`/aria-live polite，文案规则与系列页一致）；无命中时选择区显示 `data-testid="game-animation-search-empty"` 空态。搜索只过滤概念 chips；当前展示/播放中的剧集保持不变（即使被过滤掉）；不改解锁/已看；重新打开浮层时查询为空。
  - 浮层打开时初始选中 `initialEpisodeId`；状态 `selected: EpisodeViewId` 只允许选择已解锁概念集或应用篇；点击已解锁概念集 → `selected = id`；点击应用篇 → `selected = 'multimodal'`；点击锁定集无效果。
- 播放器区：
  - 概念集：`<ConceptEpisodePlayer key={selected} episode={episode} autoplay reduced={reduced} headingLevel={3} />`（无编辑/上传/预设）。
  - 应用篇：`<LlmProcessAnimation key={`app-${presetId}`} scenario={presetId === 'cat' ? CAT_SCENARIO : LIGHTHOUSE_SCENARIO} autoplay reduced={reduced} showHeader={false} showChrome headingLevel={3} />`；`presetId` 默认 `lighthouse`，应用篇内点击预设即切换并从 t=0 重播；切到概念集再切回应用篇时保留所选的 `presetId` 并从 t=0 重播。无编辑/上传。
  - 切换剧集/预设以 `key` 重挂载播放器，从 `t=0` 开始（reduced 为首幕终态）；卸载旧播放器并取消其 rAF。
- 焦点与键盘：
  - 打开后焦点落到当前播放器的 `.llm-anim__play`（`ModalDialog` 初始焦点仍传关闭按钮作为 fallback；effect 在选中剧集/预设变化后重新聚焦播放按钮；两类播放器都使用 `.llm-anim__play` 类名）。
  - 浮层打开时 GameScreen 全局 `useKeyboard` 停用；动画自身快捷键（Space/←/→/R）在焦点位于播放器内或 body 时可用；焦点在搜索框/预设/关闭/剧集 chips 等控件上时，动画不拦截 Space 等按键（搜索框内输入不会切幕/播放）；`Esc` 由 `ModalDialog` 关闭并调用 `onClose(selected)`；关闭后 `ModalDialog` 恢复触发前焦点。
  - 关闭按钮与 `Esc` 都调用 `onClose(selected)`，不直接写存储（由 GameScreen 处理）。
- 样式：追加 `.llm-anim-game__episodes`、`.llm-anim-game__episode`、`.llm-anim-game__search`、`.llm-anim-game__app` 等（全部 `.llm-anim-game*` 前缀）；1600×1000 与 1024×768 下浮层无横向溢出、剧集选择/搜索/关闭/播放控件可见可操作；允许浮层内部纵向滚动；不覆盖 `.overlay` 等全局规则。

### 5.3 GameScreen / App 集成

- `GameScreen` 新增可选 prop：`seriesUnlockedCount?: number`（默认 `1`；App 传 `unlockedEpisodeCount(save.progress)`；非 1..7 时按 `Math.min(7, Math.max(1, Math.trunc(value) || 1))` 归一）。
- 挂载时只判定一次自动浮层：
  - 计算 `recommended = (view.result === null && !quickMode) ? nextRecommendedEpisodeId(unlockedCount, hasSeenEpisode) : null`（在挂载时以 `useState` 惰性初始化，后续不重读/不重算自动触发）。
  - `recommended !== null` 时：`animationOpen=true`、初始剧集 `recommended`；若 `forcedConcept` 为真，概念卡不打开，`pendingConcept=true` 等浮层关闭后再显示。
  - `recommended === null` 时：不自动打开浮层；`forcedConcept` 行为与既有相同（直接显示概念卡）；不因应用篇未看而自动弹（应用篇不自动推荐）。
  - `view.result !== null`（恢复已结算存档）时：不自动弹浮层，不写任何已看键，直接按既有逻辑显示结算层。
  - `quickMode=true` 时：跳过自动浮层、不写任何已看键；之后关闭 quickMode 再进入关卡时仍可自动推荐。
- 手动入口：侧栏 `.brief-actions` 中「推理动画」按钮（`data-testid="open-game-animation"`）保持不变。点击时重新计算 `nextRecommendedEpisodeId(unlockedCount, hasSeenEpisode) ?? SERIES_EPISODES[0].id` 作为本次打开的初始剧集，`setAnimationOpen(true)`，并关闭帮助/概念卡（不改变 `pendingConcept`）；`quickMode` 下手动仍可打开。关闭后可再次手动重开；关闭后不自动重开。
- 关闭浮层 `closeGameAnimation(viewedEpisodeId)`：
  - `setAnimationOpen(false)`；
  - 若 `viewedEpisodeId === APP_EPISODE_ID` → `markGameAnimationSeen()`；否则 → `markEpisodeSeen(viewedEpisodeId)`；
  - 若 `pendingConcept` 为真 → `pendingConcept=false` 并 `setConceptOpen(true)`，之后按原 `onConceptSeen` 流程；
  - 不调用引擎动作、不修改存档、不改变当前局内状态/输入草稿。
- 键盘：`useKeyboard enabled: view.result === null && !conceptOpen && !helpOpen && !animationOpen`（保持既有条件）；浮层打开时 `1–5`/`s`/`?` 等游戏快捷键不触发；关闭后恢复，无残留监听。
- 渲染：`{animationOpen ? <GameAnimationModal unlockedCount={unlockedCount} initialEpisodeId={animationInitial} onClose={closeGameAnimation} reduced={reduceMotion} /> : null}`；浮层仍是叠加在 `GameScreen` 上，不切屏/不卸载，沙盒/每日/专家/短训局内状态不丢。
- App：
  - `LlmAnimationScreen` 传 `progress={save.progress}`；
  - `GameScreen` 传 `seriesUnlockedCount={unlockedEpisodeCount(save.progress)}`；
  - `resetSave()`：`clearSave(...)` 后调用 `clearAllAnimationSeen()`（取代原来的 `clearGameAnimationSeen()`，同时清旧键与 7 个按集键）；重新生成空存档。
  - 标题页/关卡选择入口不变；打开动画屏不调用 `acknowledgeMigration`、不写存档。

### 5.4 既有「多模态读图」动画与旧功能兼容

- **定位**：既有 7 幕多模态动画作为系列内**独立应用篇**保留，不列为 7 集之一。它的全部既有能力保留：
  - `LlmProcessAnimation` 组件、`compileScenario`、`LIGHT HOUSE_SCENARIO`/`CAT_SCENARIO`、控制器、渲染器、`lighthouseAuthored` 与既有测试文件 **不修改**；
  - 应用篇在系列主页仍提供预设切换、编辑提问/回答、本地上传/恢复图片、校验、「生成并播放」/取消、应用状态行与从头播放；
  - 游戏内浮层中的应用篇仍只提供播放/切幕/速度/预设切换，不提供编辑/上传（与既有自动浮层规格一致）。
- **标题页/关卡选择入口**：保留原有单一「推理动画」按钮、文案与 `data-testid="open-llm-animation"`；点击进入系列主页，应用篇在系列主页与应用篇入口一键可达。返回仍回到来源屏（标题页/关卡选择）。
- **旧已看键**：`llm-agent-sim/game-animation-seen='1'` 保留并映射为应用篇已看；`hasSeenGameAnimation`/`markGameAnimationSeen`/`clearGameAnimationSeen` 原函数名与语义保留；新增的按集键与旧键互不覆盖。旧键不再控制自动浮层是否出现——旧玩家进入关卡时会按新系列规则自动看到第 1 集「注意力机制」（若未看且已解锁），这是预期的新内容推荐。
- **闯关自动浮层**：保留既有的触发时机/队列/键盘/焦点/不丢状态语义，仅把「单集多模态动画」替换为「系列推荐概念短片 + 可切换已解锁剧集 + 应用篇入口」；原规格「每个存档只出现一次」被本规格替换为「每个已解锁且未看的剧集首次进入关卡时自动推荐一次；无推荐不弹」。
- **旧测试更新（允许且必须在实现计划中执行）**：
  - `tests/setup.ts`：默认写入全部 7 个按集已看键 + 旧键（见 §4.2）。
  - `tests/ui/llmAnimationScreen.test.tsx`：页面标题/默认选中/标题层级预期改为系列主页；应用篇相关既有用例先点击 `series-app-entry` 再断言，保留预设/编辑器/上传/应用/恢复等全部覆盖。
  - `tests/ui/GameAnimationModal.test.tsx`、`tests/ui/gameAnimationOverlay.test.tsx`：更新为新 props/系列推荐/按集已看键；保留自动触发、MISSION BRIEF 排队、关闭/Esc、焦点、键盘隔离、reduced、quickMode、重置存档、非持久化模式状态保持等全部语义覆盖。
  - `tests/storage/gameAnimationSeen.test.ts`：保留旧 API 用例并新增按集/清全部/隐私降级用例。
  - 其它既有测试（`llmAnimation.test.tsx`、`llmAnimationController.test.ts`、`llmAnimationRenderer.test.ts`、`llmAnimationScenario.test.ts`、GameScreen/appFlows 等）不应因实现而改变预期；如因 setup 默认值变化受影响，以不改测试语义为前提修正测试基建。

## 6. 文件结构（预计与归属）

| 路径 | 动作 | 归属 | 说明 |
|---|---|---|---|
| `src/features/animation-series/types.ts` | Create | engine（t2） | 剧集 id、场景、脚本/时间线/播放器类型与常量 |
| `src/features/animation-series/episodes/index.ts` | Create | engine（t2） | `SERIES_META`、`APP_EPISODE`、`SERIES_EPISODES` 注册表（固定顺序导入 7 个剧集文件） |
| `src/features/animation-series/episodes/attention.ts` | Create/Replace | 每集作者 E01（并行） | 第 01 集固定元数据与脚本（t2 先建骨架，E01 全文替换） |
| `src/features/animation-series/episodes/self-attention.ts` | Create/Replace | 每集作者 E02（并行） | 第 02 集固定元数据与脚本（t2 先建骨架，E02 全文替换） |
| `src/features/animation-series/episodes/transformer.ts` | Create/Replace | 每集作者 E03（并行） | 第 03 集固定元数据与脚本（t2 先建骨架，E03 全文替换） |
| `src/features/animation-series/episodes/tokens-embeddings.ts` | Create/Replace | 每集作者 E04（并行） | 第 04 集固定元数据与脚本（t2 先建骨架，E04 全文替换） |
| `src/features/animation-series/episodes/positional-encoding.ts` | Create/Replace | 每集作者 E05（并行） | 第 05 集固定元数据与脚本（t2 先建骨架，E05 全文替换） |
| `src/features/animation-series/episodes/ffn-residual-layernorm.ts` | Create/Replace | 每集作者 E06（并行） | 第 06 集固定元数据与脚本（t2 先建骨架，E06 全文替换） |
| `src/features/animation-series/episodes/kv-cache-generation.ts` | Create/Replace | 每集作者 E07（并行） | 第 07 集固定元数据与脚本（t2 先建骨架，E07 全文替换） |
| `src/features/animation-series/timeline.ts` | Create | engine（t2） | `buildConceptTimeline` 确定性字幕/摘要/4 幕时间线 |
| `src/features/animation-series/progress.ts` | Create | engine（t2） | `clearedStoryLevelCount`、`unlockedEpisodeCount`、`isEpisodeUnlocked`、`unlockHint`、`nextRecommendedEpisodeId` |
| `src/features/animation-series/search.ts` | Create | engine（t2） | `filterSeriesEpisodes` |
| `src/features/animation-series/conceptController.ts` | Create | engine（t2） | 概念短片时间控制器（与旧控制器语义一致） |
| `src/features/animation-series/conceptRenderer.ts` | Create | engine（t2） | 1600×900 4 幕 Canvas 渲染器 |
| `src/features/animation-series/ConceptEpisodePlayer.tsx` | Create | engine（t2） | 概念播放器组件（Chrome/reduced/键盘/生命周期） |
| `src/storage/gameAnimationSeen.ts` | Modify | engine（t2） | 按集已看键、旧键保留为应用篇、`clearAllAnimationSeen` |
| `tests/setup.ts` | Modify | engine（t2） | 默认把 7 个按集键 + 旧键设为已看 |
| `tests/storage/gameAnimationSeen.test.ts` | Modify | engine（t2） | 扩展按集/清全部/隐私降级 |
| `tests/features/animationSeriesData.test.ts` | Create | engine（t2） | 注册表结构不变量/时间线模板/确定性测试（不锁定各集最终脚本文案） |
| `tests/features/animationSeriesProgress.test.ts` | Create | engine（t2） | 解锁/推荐/提示测试 |
| `tests/features/animationSeriesSearch.test.ts` | Create | engine（t2） | 搜索通用规则测试（独立夹具，不锁定具体集文案） |
| `tests/features/conceptController.test.ts` | Create | engine（t2） | 控制器时序/reduced/边界测试 |
| `tests/features/conceptRenderer.test.ts` | Create | engine（t2） | 通用渲染器测试：注册表每集×4 幕绘制不抛错/终态文本含时间线关键字段/暂停提示/确定性 |
| `tests/ui/conceptEpisodePlayer.test.tsx` | Create | engine（t2） | 播放器组件/键盘/reduced/生命周期测试 |
| `tests/features/animationSeriesEpisodes/attention.test.ts` 等 7 个 | Create | 每集作者 E01–E07（并行） | 各集内容逐字锁定 + 本集时间线/渲染器关键文本/搜索命中（AC-EP-01..07） |
| `src/ui/screens/LlmAnimationScreen.tsx` | Modify | ui（t3） | 系列主页 + 搜索/锁定/已看/进度 + 应用篇既有能力 |
| `src/ui/components/GameAnimationModal.tsx` | Modify | ui（t3） | 游戏内系列浮层（剧集 chips、搜索、应用篇、预设） |
| `src/ui/screens/GameScreen.tsx` | Modify | ui（t3） | 按进度自动推荐/手动初始集/关闭写已看/队列/键盘 |
| `src/App.tsx` | Modify | ui（t3） | 传 `progress` 与 `seriesUnlockedCount`；`resetSave` 清全部已看 |
| `src/styles/llm-animation.css` | Modify | ui（t3） | 系列页/浮层剧集选择/搜索/概念播放器补充样式 |
| `tests/ui/llmAnimationScreen.test.tsx` | Modify | ui（t3） | 系列主页/搜索/锁定/已看/应用篇兼容测试 |
| `tests/ui/GameAnimationModal.test.tsx` | Modify | ui（t3） | 系列浮层测试 |
| `tests/ui/gameAnimationOverlay.test.tsx` | Modify | ui（t3） | GameScreen/App 自动推荐/解锁/重置测试 |
| `README.md`、`standalone/README.md` | Modify | qa（t4） | 基础概念系列、剧集清单、解锁/已看/搜索、浮层与既有功能关系 |
| `docs/superpowers/specs/2026-12-16-animation-series-design.md` | Modify/Replace | spec（t1） | 本规格（取代旧草稿） |
| `docs/superpowers/plans/2026-12-16-animation-series.md` | Create | spec（t1） | 实现计划 |
| `.superpowers/sdd/animation-series/` | Create | 全员 | 各任务报告、QA 截图/JSON、审查、收口报告 |

未改动/受保护：`src/features/llm-animation/*` 全部文件、`standalone/llm-process-animation.html`、`server/`、`shared/`、`tests/server/`、`.env*`、`package.json`、`package-lock.json`、既有其它 spec/plan。

## 7. 验收标准（AC）

- **AC-SER-01** `[机检]` 系列注册表（`episodes/index.ts` + 7 个 `episodes/<id>.ts`）定义恰好 7 集：`SERIES_EPISODES[i].id === SERIES_EPISODE_IDS[i]`、`order === i + 1`、`duration === 30`，无重复 id/order；固定包含 `attention`（第 1 集，注意力机制）与 `transformer`（第 3 集，Transformer 架构）；各集文件默认导出 `SeriesEpisode` 且字段结构完整非空；`APP_EPISODE_ID === 'multimodal'` 不属于 `SERIES_EPISODE_IDS`；共享结构测试不锁定最终脚本文案。各集元数据/脚本与 §3.2/§3.3 逐字一致及「一集一个概念」由 §3.7 的 AC-EP-01..07 逐集测试锁定。
- **AC-SER-02** `[机检]` 共享模板时间线：`buildConceptTimeline` 为任意合法 `SeriesEpisode`（含注册表每集与夹具）生成 4 幕 `hook/breakdown/contrast/takeaway`，时长 `[6,10,8,6]`、总长 `30`；每幕字幕从 0 连续覆盖到 duration（无间隙/重叠/空文本），隐藏摘要非空且按 §3.4 模板由传入字段确定性生成；两次构建结果深相等；动画系列模块（剧集/时间线/进度/搜索/控制器/渲染器）不含 `Math.random`/`Date.now`/`new Date(`、不发起网络/存储调用（剧集文件为纯数据）。
- **AC-SER-03** `[机检+人工]` 概念渲染器在 7 集 × 4 幕 × 关键时间点绘制不抛错；固定终态文本包含各幕关键字段（hook 问题/标签、3 个步骤 label+detail、对比标签+条目、takeaway line+3 bullets+conceptTag+callout）；画布逻辑 1600×900，带顶部集数/概念标签/幕号/进度条与「教学示意」声明；`showPauseHint` 时绘制暂停提示；reduced 静态终态可读；`tone` 映射既有语义色；不依赖外部图片/字体/网络；文本按 §3.5 单行适配（不换行，超宽缩字号适配安全区 `[80,1520]`，最小字号仍超宽时截断+`…`），长文本夹具测试断言不越界/不抛错/至少一段截断。
- **AC-SER-04** `[机检]` 解锁/推荐纯函数：`clearedStoryLevelCount` 只统计 `LEVEL_ORDER` 中 `best.stars ≥ 1`（失败/0 星/重复/非剧情模式不计）；`unlockedEpisodeCount` 从 1（无通关）到 7（通关 6 关）；`isEpisodeUnlocked` 按 order 判定；`unlockHint` 第 1 集为 null，第 k 集为 `通关第 {k-1} 关解锁`；`nextRecommendedEpisodeId` 返回第一个已解锁且未看，边界（第 1 集已看但第 2 集锁定→null；全已看→null；只回调已解锁集）正确。
- **AC-SER-05** `[机检]` 已看存储：按集键 `llm-agent-sim/animation-series-seen/{id}='1'`；`hasSeenEpisode/markEpisodeSeen/clearEpisodeSeen` 只影响对应集；旧键与旧 API 保留且只映射应用篇（互不影响）；`clearAllAnimationSeen` 清除旧键 + 全部 7 集键；localStorage 抛错时全部安全降级；不写 SaveFile。
- **AC-SER-06** `[机检]` 搜索纯函数：空/空白查询返回传入列表全部剧集（默认 7 集，按序）；大小写不敏感、多 token AND、子串匹配字段正确（通用规则由 `animationSeriesSearch.test.ts` 夹具覆盖，具体集的搜索命中由 AC-EP-01..07 覆盖，且按固定数据：「注意力」→第 1/2/3/5 集、「位置」→第 5/6 集、「残差」→第 3/6 集、`Transformer`→仅第 3 集、`KV Cache`→第 7 集、无命中→`[]`）；结果与锁定/已看无关、不修改任何状态。
- **AC-SER-07** `[机检+人工]` 概念控制器与播放器契约：props/根节点 7 个 `data-*` + `data-anim-kind="concept"` + `data-episode-id` + `data-testid="llm-anim"`；canvas `role="img"`/随幕 `aria-label`/`aria-describedby`；字幕 `aria-live="polite"` 且不重复更新；4 个分幕 tab 仅当前 `aria-current="step"`；播放/暂停、上一幕/下一幕、重播、速度循环 0.5/1/1.5/2、时间读数、reduced 提示、`play` 按钮文案与 `aria-label` 与既有组件一致；`autoplay` 唯一 rAF、跨幕、末幕停止并 `onEnd` 一次、卸载清理；`reduced` 初始静帧无 rAF + 按钮「播放动效」+ 仅显式激活 opt-in + 不写偏好 + 媒体查询跟随；键盘 Space/←/→/R 仅在焦点组件内或 body 生效、输入框/外部交互控件不拦截、原生按钮 Space 不拦截、reduced 下 body Space no-op；无编辑/上传/预设/外部请求。
- **AC-SER-08** `[机检+人工]` 系列主页：默认态展示唯一 h1 系列标题、7 集目录（编号/短标签/时长/锁定/已看）、进度 `已解锁 N/7 · 已看 M/7`、默认选中下一集推荐（无则第 1 集）并自动播放概念短片；默认选中不写已看；锁定集禁用并可见显示解锁条件、点击无效；点击已解锁集即写该集已看并切换播放器从 t=0 播放；`onEnd` 写已看并刷新进度；搜索过滤 7 集、锁定条目仍显示禁用带提示、无结果空态、状态文本正确、清除恢复、不改变当前选中/播放/已看/进度；不写 SaveFile、不改存档。
- **AC-SER-09** `[机检+人工]` 应用篇兼容：系列主页存在独立应用篇入口且始终可点；选中后既有 7 幕多模态动画、预设切换（灯塔/橘猫）、编辑文案与图片、本地上传/恢复、校验、生成并播放/取消、应用状态行、h3 场景标题与 reduced 全部正常；概念集不显示预设/编辑/上传；应用篇不计入 7 集进度/解锁；切回概念集关闭编辑器且不丢新概念播放；应用篇写入/读取旧键。
- **AC-SER-10** `[机检+人工]` 游戏内系列浮层：7 集 chips + 应用篇 chip + 搜索；锁定 chips 禁用并显示解锁条件；切换已解锁集/应用篇以 key 重挂载从 t=0 播放；应用篇有预设、概念集无编辑/上传/预设；打开/切集后焦点在 `.llm-anim__play`；搜索过滤不重置当前播放/不改变状态/在搜索框内输入不触发动画快捷键；关闭按钮与 Esc 调用 `onClose(当前展示 id)`；reduced、键盘、应用篇预设切换正确；无横向溢出（1600×1000 / 1024×768）。
- **AC-SER-11** `[机检+人工]` GameScreen/App 集成：非 quickMode、未结算存档且存在推荐时自动打开系列浮层并以推荐集开始（默认第 1 集注意力）；无推荐不自动弹；已结算存档不弹不写；显示时不写已看、关闭（按钮/Esc）才按当前展示写对应按集键/旧键；`forcedConcept` 概念卡等浮层关闭后再显示；手动入口初始为推荐或第 1 集、可切换、关闭写已看、可重开；`quickMode` 跳过自动且不写、手动仍写；`resetSave` 清除全部 8 个键并恢复仅第 1 集解锁；浮层打开时游戏快捷键停用、关闭恢复；非持久化模式（至少今日挑战）开关浮层不丢局内状态、存档不被浮层改写；App 正确传 `progress`/`seriesUnlockedCount`。
- **AC-SER-12** `[机检]` 不回归既有功能：`src/features/llm-animation/*` 未被修改；既有 `tests/ui/llmAnimation.test.tsx`、`tests/features/llmAnimation*.test.ts` 原样通过；既有多模态 7 幕、预设、编辑、上传、reduced/keyboard 行为保留；旧键 API 保留；全量客户端/服务端测试、双 project typecheck、`npm run build` 通过；无新依赖；不修改受保护文件/旧 spec-plan/standalone HTML/存档 schema。
- **AC-SER-13** `[机检+人工]` 可访问性与布局：系列主页与游戏内浮层在 1600×1000 与 1024×768 下无横向溢出、主要控件可见可操作、无重叠裁切；唯一 h1（主页）/h2 详情或对话框标题/h3 场景标题；搜索框有 label、状态区 `aria-live`、锁定剧集有可见解锁条件、焦点可见且模态焦点归还；新 CSS 禁用特性（`color-mix(`、`:has(`、`@container`、`oklch(`、`light-dark(`）0 命中、全部 `.llm-anim*` 作用域、不覆盖全局类；浏览器 QA 0 console error/异常/远程请求。
- **AC-SER-14** `[机检+人工]` 文档与收口：`README.md` 与 `standalone/README.md` 更新基础概念系列、7 集清单、解锁/已看/搜索规则、应用篇与游戏内浮层关系；本 spec 与 plan、SDD 任务报告、QA 报告/截图/JSON、独立审查、收口报告齐全且无未决标记；QA 覆盖系列页 7 集状态/搜索/锁定/默认推荐、应用篇既有功能、概念播放与 reduced、自动推荐逐集解锁、无推荐不弹、浮层切换/关闭/已看、重置存档、quickMode、keyboard/focus、1600×1000 与 1024×768。

逐集内容验收点（各集作者在独立测试文件中完成，见 §3.7）：

- **AC-EP-01** `[机检]` 第 01 集 `attention`：`episodes/attention.ts` 元数据/脚本/关键词与 §3.2/§3.3 第 01 集逐字一致；时间线/渲染器关键文本与本集搜索命中通过（见 §3.7 表）。
- **AC-EP-02** `[机检]` 第 02 集 `self-attention`：`episodes/self-attention.ts` 元数据/脚本/关键词逐字一致；时间线/渲染器关键文本与本集搜索命中通过。
- **AC-EP-03** `[机检]` 第 03 集 `transformer`：`episodes/transformer.ts` 元数据/脚本/关键词逐字一致（含 `Transformer` 关键词唯一命中本集）；时间线/渲染器关键文本与本集搜索命中通过。
- **AC-EP-04** `[机检]` 第 04 集 `tokens-embeddings`：`episodes/tokens-embeddings.ts` 元数据/脚本/关键词逐字一致；时间线/渲染器关键文本与本集搜索命中通过。
- **AC-EP-05** `[机检]` 第 05 集 `positional-encoding`：`episodes/positional-encoding.ts` 元数据/脚本/关键词逐字一致；时间线/渲染器关键文本与本集搜索命中通过。
- **AC-EP-06** `[机检]` 第 06 集 `ffn-residual-layernorm`：`episodes/ffn-residual-layernorm.ts` 元数据/脚本/关键词逐字一致；时间线/渲染器关键文本与本集搜索命中通过。
- **AC-EP-07** `[机检]` 第 07 集 `kv-cache-generation`：`episodes/kv-cache-generation.ts` 元数据/脚本/关键词逐字一致；时间线/渲染器关键文本与本集搜索命中通过。
- **AC-EP-ISO** `[机检]` 并行隔离：每个剧集任务只修改自己的 `episodes/<id>.ts` 与新增自己的 `tests/features/animationSeriesEpisodes/<id>.test.ts`，未改动 `types.ts`、`episodes/index.ts`、其它剧集文件、共享引擎文件或 UI 文件；7 集全部完成后，`token`/`位置`/`Transformer` 等搜索关键词、7 集时间线与渲染在共享 API 下全部通过。

## 8. 验证命令

在仓库根 `D:\LLM模拟器`（PowerShell）执行：

- 定向引擎测试（t2）：
  - `npx vitest run tests/storage/gameAnimationSeen.test.ts tests/features/animationSeriesData.test.ts tests/features/animationSeriesProgress.test.ts tests/features/animationSeriesSearch.test.ts tests/features/conceptController.test.ts tests/features/conceptRenderer.test.ts tests/ui/conceptEpisodePlayer.test.tsx --reporter=dot`
- 每集定向测试（E01–E07 各自执行；可并行，互不依赖）：
  - `npx vitest run tests/features/animationSeriesEpisodes/<id>.test.ts tests/features/animationSeriesData.test.ts --reporter=dot`（`<id>` 取本集 id）
  - 全部剧集：`npx vitest run tests/features/animationSeriesEpisodes --reporter=dot`
  - 每集完成后另跑 `npm run typecheck:client` 确认该文件类型合法
- 定向 UI 测试（t3）：
  - `npx vitest run tests/ui/llmAnimationScreen.test.tsx tests/ui/GameAnimationModal.test.tsx tests/ui/gameAnimationOverlay.test.tsx --reporter=dot`
- 既有动画回归（不应被修改）：
  - `npx vitest run tests/ui/llmAnimation.test.tsx tests/features/llmAnimationController.test.ts tests/features/llmAnimationRenderer.test.ts tests/features/llmAnimationScenario.test.ts --reporter=dot`
- 全量门禁：
  - `npm run test:client -- --reporter=dot`
  - `npm test`
  - `npm run typecheck`
  - `npm run build`
  - `git diff --check`
  - `git status --short`（仅允许本任务范围内的文件变化；不提交）
- 浏览器 QA（Edge headless + CDP，t4）：启动 `npm run dev:client -- --host 127.0.0.1 --port 5173`（QA 结束后停止），覆盖 §7 AC-SER-14 场景，产物写入 `.superpowers/sdd/animation-series/qa/`。

## 9. 风险、边界与实现自由度

- **旧测试受默认值影响**：`tests/setup.ts` 必须把 7 集都设为已看，否则既有 GameScreen/App 测试会因自动推荐弹出浮层而大面积失败；新测试需要显式 `clearAllAnimationSeen()`。更新旧测试时不得删除既有行为覆盖（自动浮层队列、预设、编辑、上传、reduced、键盘隔离等）。
- **自动浮层与旧键**：旧键不再抑制新系列推荐，旧存档首次进入关卡会看到第 1 集注意力短片；这是规格决定的兼容取舍（旧键仅保留为应用篇已看）。
- **搜索输入与快捷键**：页面与浮层中的搜索框必须让动画播放器的全局键盘监听忽略输入事件（既有组件已按目标元素判断）；测试需覆盖「搜索框聚焦按 Space/方向键不控制播放器」。
- **reduced 与播放器切换**：切换剧集/预设须卸载旧播放器取消 rAF；reduced 下切换后新播放器无 rAF、显示首幕终态；opt-in 不写回偏好。
- **并行分工与占位骨架**：共享引擎任务（t2）创建的 7 个剧集文件只是最小可编译骨架（占位脚本），不得作为最终内容交付；E01–E07 每个任务只替换自己的剧集文件并新增自己的测试文件，彼此不共享文件写权限；UI 集成测试与共享结构测试不得断言最终脚本文案；QA 必须在全部 E 任务与 UI 任务完成后再执行，并确认仓库中已无占位/未决文案。
- **实现自由度（不影响验收）**：具体布局像素/间距与页面文本换行在 1600×1000 与 1024×768 浏览器 QA 中调准；概念播放器内部是否复用/抽取动画控制器工具函数由实现者决定（不得修改旧组件/旧控制器行为）；CSS 类名在 `.llm-anim*` 前缀内自定；DOM 更新用 React state 或命令式同步均可，但测试钩子、aria 与 `data-*` 语义必须符合 §3.6/§5。
- **已知非目标限制**：搜索不跨语言同义扩展（仅子串/关键词表）；短片不可编辑；不提供视频导出；关闭浮层/切换页面之外的观看不自动持久化（仅按上述写入时机记录已看）。
