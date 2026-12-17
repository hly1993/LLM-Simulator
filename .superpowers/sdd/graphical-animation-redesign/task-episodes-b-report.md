# t4 任务报告：E03 Transformer 架构 / E06 前馈·残差·层归一化 图形动画

- 任务：t4（episode-author-b），attempt 1，attempt_id `eb0de068-6bc4-4d55-973d-03864285b4d3`
- 依赖：t1 契约（`.superpowers/sdd/graphical-animation-redesign/contracts.md` §5/§6）、t2 原语与测试基建（`.superpowers/sdd/graphical-animation-redesign/task-kit-report.md`）
- 结论：**完成**。E03（6 镜 53s）与 E06（6 镜 52s）机制分镜数据、专属绘制模块与单集测试均已整文件替换/重写；两集单集测试 **46 + 47 用例全绿**，共享 `animationSeriesData`/`mechanismRenderer` 等测试同步通过；归属文件类型错误为零；仅改归属 4 个文件 + 本报告；未 commit / push。

## 1. 改动文件（仅归属范围）

| 文件 | 动作 | 说明 |
|---|---|---|
| `src/features/animation-series/mechanism/episodes/transformer.ts` | 整文件替换骨架 | E03 6 镜 53s：场景数据 + 6 个专属绘制函数；仅 import `../../types` 与 `../kit` |
| `src/features/animation-series/mechanism/episodes/ffn-residual-layernorm.ts` | 整文件替换骨架 | E06 6 镜 52s：场景数据 + 6 个专属绘制函数；仅 import `../../types` 与 `../kit` |
| `tests/features/animationSeriesEpisodes/transformer.test.ts` | 重写 | 机制断言（元数据/场景表/字幕摘要/逐景 probe/静态扫描/搜索），46 用例 |
| `tests/features/animationSeriesEpisodes/ffn-residual-layernorm.test.ts` | 重写 | 同上，47 用例 |
| `.superpowers/sdd/graphical-animation-redesign/task-episodes-b-report.md` | 新建 | 本报告 |

未改动：共享框架（`types.ts`/`timeline.ts`/`conceptController.ts`/`mechanism/{theme,kit,chrome,renderer}.ts`/`ConceptEpisodePlayer.tsx`）、`episodes/*.ts` shim 与 `episodes/index.ts`、其它 5 集模块与测试、UI/总览/应用篇/测试基建/受保护文件；未回退既有工作树改动。

## 2. E03 `transformer`（order 3，6 镜 53s）

元数据逐项沿用旧值（`title` `Transformer 架构：一层层堆起来的积木`、`short` `Transformer`、`conceptTag` `Transformer 架构 · Architecture`、`tagline`、10 个 `keywords` 含中文引号），`duration: 53`；场景表（id=visual / title / short / duration）逐项等于契约 §5：

| # | id=visual | title | short | 时长 | 画布机制主体 | 终态关键短标签 |
|---|---|---|---|---|---|---|
| 1 | `input-layer` | 输入层 | 输入 | 9 | 词元块（猫/追/狗）自底部滑入 → 向上箭头 → 10 格嵌入向量条 → 正弦细波纹（位置编码，逐列绘制）→ `+` 节点 → 带位置的结果向量条逐列显现 → 顶部上箭头与脉冲 | `猫` `追` `狗` `嵌入` `位置` `+` `x` |
| 2 | `transformer-block` | 一个 Block | 块内部 | 10 | 单层推近：Attention → Add & Norm → FFN → Add & Norm 四积木（自下而上）＋两条残差旁路（输入→⊕1；Add&Norm#1 输出→绕过 FFN→⊕2）＋主路/旁路数据包；块依次高亮 | `Attention` `Add & Norm`×2 `FFN` `⊕`×2 `旁路`×2 `x` `y` |
| 3 | `layer-stack` | 堆叠 | 堆叠 | 9 | `layerStack` 6 层示意塔（L1..L6，内含 `Block`）＋同一组向量条自底向顶逐层上升并按层变换取值（highlight 随层移动）＋右侧层间上升箭头链＋`6 层` | `L1`…`L6` `Block` `6 层` `x` |
| 4 | `output-head` | 输出头 | 输出头 | 9 | 顶层向量条 → `Linear` 块 → logits 柱状图（8 柱，逐根生长）→ `softmax` 药丸/箭头 → 概率柱状图（最高柱标记 `最高`）→ `下一 token` 标签与 `猫` token 块点亮＋脉冲沿链路流动 | `Linear` `logits` `softmax` `概率` `最高` `下一 token` `猫` `x` |
| 5 | `overview` | 全景 | 全景 | 9 | 完整结构图：词元列（猫/追/狗）→ `+` 位置节点（带位置波）→ 6 层 `N× Block` 塔（下方括号+`N×`）→ `Linear` → 概率柱（`最高`）→ `下一` 猫 token；脉冲沿全链路走一遍并联动激活层 | `词元` `位置` `+` `Block` `N×` `Linear` `概率` `最高` `下一` `猫` `追` `狗` |
| 6 | `wrap-up` | 收束 | 收束 | 7 | 输入向量 `x` 经折线路径进入 6 层塔（`6 层`）→ 层内扫描高亮 → 塔顶路径 → `Linear` → `下一 token` 猫块；塔右侧 `N×` 括号；输入/输出脉冲 | `x` `6 层` `N×` `L1`…`L6` `Block` `Linear` `下一 token` `猫` |

- 字幕/摘要：每景 3–4 条字幕（E03 共 21 条，连续覆盖 `[0,duration)`）+ 1–3 句摘要，覆盖契约 §5.2：输入嵌入+位置编码（S1）、单 Block 四件套+两条残差旁路（S2）、6 层堆叠/逐层上升（S3）、输出头 Linear/logits/softmax/概率/下一 token（S4）、全景 N×/脉冲/括号（S5）、收束（S6）。子集断言词：`嵌入/位置编码/Attention/Add & Norm/FFN/残差/堆叠/6 层/Linear/logits/softmax/概率/N×/收束` 全部命中（大小写不敏感）。
- 关键短标全集：`Attention`、`Add & Norm`、`FFN`、`Linear`、`N×`、`6 层`、`L1`…`L6` 全部出现；token 文本 `猫/追/狗`。

## 3. E06 `ffn-residual-layernorm`（order 6，6 镜 52s）

元数据逐项沿用旧值（`title` `前馈网络、残差与层归一化：每层的加工与稳定器`、`short` `前馈与残差`、`conceptTag` `前馈网络 · 残差 · LayerNorm`、`tagline`、9 个 `keywords`），`duration: 52`；场景表逐项等于契约 §5：

| # | id=visual | title | short | 时长 | 画布机制主体 | 终态关键短标签 |
|---|---|---|---|---|---|---|
| 1 | `enter-sublayer` | 进入子层 | 进入 | 8 | 输入向量 `x` → 箭头/数据包进入 `Attention`（子标签 `自注意力`）→ 输出向量条 `Attn(x)`；原始向量沿残差弧线（`旁路`）绕过子层 → 旁路向量条；两路箭头与数据包汇聚到 `+` 节点（等待相加） | `x` `Attention` `自注意力` `Attn(x)` `旁路` `x` `+` |
| 2 | `layernorm-dist` | LayerNorm | 归一化 | 10 | `x` 向量条 + 数值分布直方图（偏斜，`μ`/`σ` 虚线指针）→ 柱形与 `μ`/`σ` 指针随 t 连续位移并聚拢到标准范围色带（μ→0.5、σ→0.63，色带 0.34–0.66 出现）→ `LayerNorm` 块高亮 → 归一化向量条 `LN(x)` 以值色显现（重新着色）+ 数据脉冲 | `x` `LN(x)` `LayerNorm` `μ` `σ` |
| 3 | `ffn-expand` | FFN 展宽收缩 | FFN | 9 | `x` 向量条 → 20 根隐藏维度柱（`FFN`，逐根生长；`展宽`）→ 激活阶段：被激活柱增亮增高、其余被压低变暗 → 扇入线 → 收缩回原宽度的 `y` 向量条（`收缩`） | `x` `FFN` `y` `展宽` `收缩` |
| 4 | `residual-merge` | 残差汇合 | 残差汇合 | 9 | `x` → `FFN`（子标 `MLP`）；残差弧线（`旁路`，bow −170）绕过 FFN 到 `⊕` 节点；FFN 输出也进入 `⊕`；两路数据包汇合 + 归并光环；`⊕` → `LN`（子标 `LayerNorm`）→ 输出向量 `y` → 向上箭头 + `下一层` 与流出脉冲 | `x` `FFN` `MLP` `旁路` `⊕` `LN` `LayerNorm` `y` `下一层` |
| 5 | `stability-compare` | 有无稳定器 | 对比 | 9 | 三面板：A `无残差`（L1..L5 节点链，连线由粗亮逐段变细变暗、脉冲下行衰减，`衰减`）；B `无 LayerNorm`（红色直方图柱随 t 越长越高冲过绿色安全色带 `范围`，`漂出`）；C `有残差+LN`（L1..L4 稳定粗亮链 + 居中直方图 + 标准范围色带 + `μ`，`稳定`） | `无残差` `无 LayerNorm` `有残差+LN` `衰减` `范围` `漂出` `稳定` `L1`…`L5` `μ` |
| 6 | `wrap-up` | 收束 | 收束 | 7 | 单行链路 `x → Attn → ⊕ → LN → FFN → ⊕ → LN → y`；两条残差弧线（`旁路`）绕过 Attn/FFN 并在 `⊕` 持续保留；主路数据包 + 两条旁路脉冲走完全程 | `x` `Attn` `⊕`×2 `LN`×2 `FFN` `旁路`×2 `y` |

- 字幕/摘要：每景 3–4 条字幕（E06 共 20 条，连续覆盖 `[0,duration)`）+ 1–3 句摘要，覆盖契约 §5.2：子层进入+Attention+旁路（S1）、LayerNorm 均值 μ/方差/标准差/归一（S2）、FFN 展宽/激活/收缩（S3）、残差旁路弧线+⊕ 相加+LayerNorm+向上流出（S4）、三面板稳定性对比（S5）、`x → Attn → ⊕ → LN → FFN → ⊕ → LN` 收束（S6）。子集断言词：`子层/Attention/LayerNorm/均值/方差/展宽/收缩/激活/残差/旁路/⊕/相加/稳定/对比/FFN/LN/Attn` 全部命中。
- 关键短标全集：`Attn`、`Attention`、`LN`、`LayerNorm`、`FFN`、`⊕`、`μ`、`σ`、`x` 全部出现。

## 4. 图形实现要点（契约 §3.5 / §4 / §6.1）

- 只使用 `mechanism/kit` 原语与 `theme` 导出（`block/tokenChip/vectorBar/histogram/layerStack/nodeGraph/residualLane/flowArrow/pulse/ring/codeLabel/panel` + `drawLabel`/缓动/颜色工具）；模块内仅两个纯辅助函数：`pulseOnArc`（沿二次曲线画数据包点）与 `drawWave`（E03 位置波）/`drawFanLines`（E06 扇出/扇入线），均为确定性几何绘制并 save/restore。
- 所有绘制参数由幕内 `t` 计算（`progress01/easeOutCubic/easeInOutCubic/fadeIn/windowEnvelope`），无随机/墙钟/网络/存储/定时器/rAF；`reduced` 仅用于冻结装饰脉冲位置（`reduced ? 1 : progress01(...)`），而所有脉冲终点进度在 `t=duration` 已为 1，因此 **reduced 终态与普通终态文本与非文本操作逐项一致**（两集逐景测试断言）。
- 画布只出现短标签/数字/符号/token：最长内容文本为 `无 LayerNorm`（11 code point）、`下一 token`（8）、`Attn(x)`（7），全部 ≤20；无 `。！？；`、无换行、无 `…`；全部经 `drawLabel`/原语标签（字号下限 16），安全区由 `textPolicyViolations` 逐景断言为空。
- 每景终态非文本操作数（`nonTextOpSummary`，均 ≥20 且 ≥3 类图元）与 25%/65%/终态 digest（两两不同）实测：

| 集 | 场景 | 终态 ops | 图元类别 | digests（25% / 65% / 终态） |
|---|---|---|---|---|
| E03 | input-layer | 893 | 7 | `133:808de06d` / `532:2e46b108` / `893:dbf6904c` |
| E03 | transformer-block | 388 | 7 | `218:f747ddf1` / `269:5efee6b3` / `388:6d86e984` |
| E03 | layer-stack | 242 | 6 | `199:2c73ae53` / `242:a8e54022` / `242:0384d6de` |
| E03 | output-head | 245 | 8 | `177:ed4b8257` / `229:8ce59a9d` / `245:924fa4cb` |
| E03 | overview | 259 | 8 | `197:8127a63a` / `259:4dbb6897` / `259:ae5819b2` |
| E03 | wrap-up | 230 | 7 | `181:ddc2709f` / `215:d4474b38` / `230:ac8b705c` |
| E06 | enter-sublayer | 448 | 7 | `154:5eb441c9` / `405:401ef82e` / `448:b01e8a30` |
| E06 | layernorm-dist | 317 | 8 | `186:9f4c678f` / `295:03a0435c` / `317:ba2633c6` |
| E06 | ffn-expand | 365 | 7 | `195:c896278b` / `299:dca3626d` / `365:fd732ae3` |
| E06 | residual-merge | 342 | 7 | `156:1b3cba28` / `202:b106513c` / `342:32ea63da` |
| E06 | stability-compare | 234 | 8 | `227:9109242d` / `234:b85cae56` / `234:301e550f` |
| E06 | wrap-up | 295 | 7 | `168:b625c349` / `295:68a4884d` / `295:66c2c265` |

（`layer-stack`/`overview`/`stability-compare` 的 65% 与终态 ops 数相同，但坐标/线宽/脉冲位置不同，digest 不同；测试以 digest 断言。）

## 5. 单集测试覆盖（契约 §6.2）

两集测试均覆盖：
1. 元数据逐项锁定（旧值含中文引号）、`duration` 53/52、`SERIES_EPISODES[order-1]` 同一对象、旧 `episodes/<id>.ts` shim 默认导出同一对象；源文件无 `占位/待绘制/TODO/@ts-nocheck`；import 仅允许 `../../types` 与 `../kit`。
2. 场景表 `[id,title,short,duration,visual]` 逐项等于契约 §5；`validateMechanismEpisode(episode)` 为 `[]`；`buildConceptTimeline` 两次深相等、`totalDuration` 53/52、`number` 1..6；每景 2–4 条字幕连续覆盖、摘要非空；关键术语合集中断言。
3. 逐景（12 景 × 6 项）：终态非文本操作 ≥20 / ≥3 类图元；`textPolicyViolations` 为空；无 `…`；无字幕整句、无摘要整句/子串上画布；终态契约关键短标签；25%/65%/终态三处 `nonTextDigest` 两两不同；同输入二次绘制 `texts/textRecords/nonTextOps` 深相等；reduced 终态与普通终态一致且短标签齐全；`t=0` 与 `t=0.5d` 可安全绘制且文字规则通过。
4. 专项：E03 `Add & Norm`×2、`⊕`×2、两条 `旁路`；E03 全景三词元 + 下一 `猫`；E06 `residual-merge`/`wrap-up` 的 `⊕`/`LN`/`旁路` 次数；E06 `layernorm-dist` μ/σ；E06 三面板短标签。
5. 静态扫描：`forbiddenApiViolations(source)` 为 `[]`（无 Math.random/Date.now/new Date(/performance.now/fetch/XMLHttpRequest/localStorage/sessionStorage/setTimeout/setInterval/WebSocket/rAF）；旧四幕模板标记（`CONCEPT_SCENE_IDS`/`CONCEPT_SCENE_DURATIONS`/`CONCEPT_TOTAL_DURATION`/`ConceptTone`/`ConceptStep`/`ConceptEpisodeScript`/`'hook'|'breakdown'|'contrast'|'takeaway'`/`script:`）零命中；无跨剧集 import。
6. 搜索兼容：`filterSeriesEpisodes` 对既有元数据关键词（E03：Transformer/架构/注意力/残差/堆叠/03；E06：残差/LayerNorm/FFN/层归一化/Residual/`FFN LayerNorm`）均命中本集。

## 6. 验证命令与结果

```powershell
# 归属 4 文件 + 共享数据/渲染结构测试
npx vitest run tests/features/animationSeriesEpisodes/transformer.test.ts tests/features/animationSeriesEpisodes/ffn-residual-layernorm.test.ts tests/features/animationSeriesData.test.ts tests/features/mechanismRenderer.test.ts --reporter=dot
# 结果：Test Files 4 passed (4) / Tests 117 passed (117)，退出码 0

# 逐文件计数
npx vitest run tests/features/animationSeriesEpisodes/transformer.test.ts --reporter=dot          # 46 passed
npx vitest run tests/features/animationSeriesEpisodes/ffn-residual-layernorm.test.ts --reporter=dot # 47 passed
npx vitest run tests/features/animationSeriesData.test.ts --reporter=dot                           # 11 passed

# 类型检查（t4 归属文件过滤）
npm run typecheck:client
# 结果：本任务 4 个文件 0 个 TS 错误（过滤 transformer/ffn-residual-layernorm 无输出）。
# 说明：并行期 typecheck:client 仍有少量错误，全部落在其它任务独占/在改文件
# （快照：mechanism/episodes/attention.ts 1、self-attention.ts 1、positional-encoding.ts 2、
#  llm-animation/renderer.ts 2、tests/features/llmAnimationAppGraphics.test.ts 1），按归属不属于 t4。

# 范围/空白检查
git diff --check   # 无输出，退出码 0
git status --short -- <本任务 4 文件>  # 仅 2 个 mechanism 模块（未跟踪新文件就地替换）+ 2 个单集测试
```

- 共享 `mechanismRenderer.test.ts`（含“固定 7 集骨架：整帧 chrome 文本完整且不截断”“drawScene 通过内容文本规则/安全区”）在替换 E03/E06 后仍通过：整帧无 `…`、全部文本位于 `[80,1520]`、无字幕/摘要整句进入画布。
- 并行期记录：`npx vitest run tests/features/animationSeriesEpisodes` 当前仍包含 t3/t5 在改的旧测试/文件（非 t4 范围）；t4 自己的 2 个测试文件始终全绿。

## 7. 视觉自查（临时产物，未入库）

- 用本机 esbuild 打包两集模块 + `createMechanismRenderer`，经 Edge headless 在临时目录渲染「6 景终态网格」与「65% 进度网格」（1600×900 逻辑坐标，0.5 缩放），目检后已删除临时目录（`.tmp-t4-visual` 已确认不存在，未写入仓库）。
- 目检结论：
  - E03：输入层（词元→嵌入条→波纹→`+`→结果条）、单 Block（四积木 + 两条残差弧线 + `⊕` + 旁路标签）、6 层塔（L1..L6 + 上升箭头 + 6 层）、输出头（Linear→logits→softmax→概率最高→猫 token）、全景（词元/位置/N× Block/Linear/概率/下一）、收束（塔+N×+Linear+猫）均为机制图主体，标签无重叠截断；65% 帧可见箭线生长、向量/柱条部分显现、脉冲移动等中间状态。
  - E06：进入子层（Attention + 旁路弧线 + 两路汇聚 `+`）、LayerNorm 分布（柱形聚拢 + μ/σ 指针移动 + 标准范围色带 + `LN(x)` 重着色）、FFN 展宽（20 柱中亮橙高柱与被压低的暗矮柱）、残差汇合（FFN + 旁路弧线 + ⊕ + LN + 向上流出）、三面板对比（衰减链 / 红色柱冲出色带 / 稳定居中）、收束链路（双残差弧线 + 两处 ⊕ + 两处 LN）均清晰可读；无大段文字，最长标签 11 code point。

## 8. 边界与未决事项

- 只修改归属 4 个文件与本报告；未改共享框架/UI/其它剧集/测试基建/受保护文件；未 commit / push。
- 无阻塞。并行期 `typecheck:client` 的剩余错误位于其它任务的在改文件（见 §6），t4 归属文件零错误。
- 交接提示：t7 集成测试可断言两集模块无占位/旧模板（本任务已通过同类静态扫描）；t8 QA 目检可参考 §7 的构图要点（E03 6 景、E06 6 景）。
