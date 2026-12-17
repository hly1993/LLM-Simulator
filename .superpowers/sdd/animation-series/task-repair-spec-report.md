# t15 任务报告：修订系列规格内部不一致并确认 F-05 选项②措辞

- 任务：t15（spec 文档修订；attempt 1，attempt_id `02b0bc41-0eb2-412a-93cf-a235ad40f402`）
- 负责人：curriculum-designer
- 日期：2026-12-16
- 范围：只改文档（规格 + 同步实现计划中与固定文案/验证描述冲突处）；未改产品代码、测试、QA 产物；未 commit/push。

## 1. 改动文件

| 文件 | 动作 | 行数 | 说明 |
|---|---|---|---|
| `docs/superpowers/specs/2026-12-16-animation-series-design.md` | 修改（4 处不一致 + AC/风险措辞同步） | 728 | 搜索示例、`conceptCaptionAt`、F-05 选项②、E05 固定文案 |
| `docs/superpowers/plans/2026-12-16-animation-series.md` | 修改（同步对应任务描述） | 603 | Task 5/6/12/15/16/18 同步 |
| `.superpowers/sdd/animation-series/task-repair-spec-report.md` | 新建 | — | 本报告 |

## 2. 四项修订（对应 review.md 文档内部不一致与 F-05 选项②）

### 2.1 搜索示例与固定数据对齐（§4.3、AC-SER-06）

- 规格 §4.3 原来写「注意力」匹配第 1/2/3 集，与搜索串包含 `tagline` 且第 05 集 tagline 含「注意力」矛盾。
- 已改为（并用现有 `filterSeriesEpisodes` 实际运行核实）：
  - `注意力` → 第 1/2/3/5 集（`attention`、`self-attention`、`transformer`、`positional-encoding`；第 05 集 tagline「注意力不分先后，位置编码把“第几个”写进向量。」含“注意力”）；
  - `位置` → 第 5/6 集（第 05 集标题/标签/关键词、第 06 集 tagline「FFN 加工每个位置…」）；
  - `残差` → 第 3/6 集（第 03 集 tagline/关键词、第 06 集标题/标签/关键词）；
  - `Transformer`（`transformer`）→ 仅第 3 集；
  - `KV Cache` → 第 7 集（按 `kv` 与 `cache` 两个 token AND 匹配）；
  - 不存在词 → `[]`。
- 同步 AC-SER-06（§7）为上述固定数据结果；计划 Task 15（系列主页搜索测试：`找到 4 集`、命中 id 列表、`找到 2 集`）、Task 16（浮层搜索：`位置` 命中 5/6 两集、`注意力` 命中 1/2/3/5 四集）、Task 18（QA 搜索场景：`注意力` 4 集、`位置` 2 集、`残差` 2 集、`KV Cache` 第 7 集）。
- 复核 AC-EP 表：AC-EP-01 `注意力` 包含 `attention`、AC-EP-02 `多头`/`Self-Attention` 包含 `self-attention`、AC-EP-03 `Transformer` 只含 `transformer`、AC-EP-05 `位置`/`RoPE` 包含 `positional-encoding`、AC-EP-06 `残差`/`LayerNorm` 包含 `ffn-residual-layernorm`、AC-EP-07 `KV Cache`/`自回归` 包含 `kv-cache-generation`，均仍成立，无需改动。

### 2.2 `conceptCaptionAt` 空缺语义与实现/计划统一（§3.6）

- 规格 §3.6 由「`t >= duration` 取最后一条；否则取包含 `t` 的字幕（区间左闭右开）；无字幕时返回空字符串」改为：
  「`t >= duration` 时取最后一条字幕；否则取包含 `t` 的字幕（区间左闭右开 `[from, to)`）；若 `t` 落在字幕区间空缺处，回退取最后一条字幕；仅当 `captions` 为空数组时返回空字符串。」
- 与实现 `src/features/animation-series/conceptController.ts`（`conceptCaptionAt`，`conceptController.ts:59-69`）及计划 Task 5 对齐；计划 Task 5 同步为「区间左闭右开 `[from, to)`；`t>=duration` 取最后一条；区间空缺回退最后一条；仅 `captions` 为空数组时返回空串」。

### 2.3 F-05 选项②：§3.5 单行适配契约与长文本夹具测试要求

- 按 Captain 已批准选项②，把 §3.5「文本安全区左右各留 ≥80px，长句自动换行」替换为完整契约：
  - 安全区：正文/标签左右各留 ≥80px，即 `x ∈ [80, 1520]`；顶部信息带（y≈0–132）与底部进度条/教学声明（y≥812）不与正文重叠；
  - **单行绘制、不换行**（每段文本单次 `fillText`，不拆成多行）；
  - `measureText` 超宽时按可用宽度**自动缩小字号**适配安全区（字号下限沿用实现中各文本层级已有最小字号，不新增更小字号）；
  - 缩到最小字号仍超宽时，按可用宽度截断并追加 `…`（截断后含 `…` 的测量宽度不得超过可用宽度），不得越过安全区、不得抛错；
  - 每幕关键文本（问题、步骤标签/详情、对比标签/条目、takeaway 行/要点/callout/概念标签、顶部集数与概念标签、底部教学声明）全部绘制在安全区内；固定 7 集数据不得触发截断（完整文本可绘制）。
- 写明**长文本夹具测试要求**：用含超长字段（长度足以使最小字号仍超宽）的中英混合夹具剧集驱动 `createConceptRenderer` 绘制 4 幕，记录每次 `fillText` 的文本、字号、`measureText` 宽度与绘制位置/对齐，断言所有文本测量范围不越过 `[80, 1520]`、不抛错、不折行，且至少一段按规则截断并以 `…` 结尾；实现与测试由 repair 任务补齐。
- 同步：AC-SER-03 加入安全区单行适配与长文本夹具断言；计划 Task 6 Step 1 增加该夹具测试要求，Step 3 注明安全区单行适配（固定 7 集不触发截断）。
- 说明：现实现 `fittedFontSize` 仅缩小字号、超最小字号时未截断，repair 任务需在 `conceptRenderer.ts` 增加截断（+`…`）回退并补夹具测试；固定 7 集文案不触发截断，不影响既有 7 集文本断言（repair/re-QA 复核）。

### 2.4 第 05 集科学表述精确化（§3.3 E05 `takeaway.bullets[2]`）

- 规格 §3.3 第 05 集 `takeaway.bullets` 第三项由 `正弦/可学习/RoPE 都是常见做法` 改为 `正弦/可学习（加性）/RoPE（旋转 Q/K）都是常见做法`，与「位置向量与词元嵌入逐维相加」区分加性位置编码与 RoPE 旋转 Q/K 两种做法。
- 同步计划 Task 12 固定内容断言，加入 `bullets[2] === '正弦/可学习（加性）/RoPE（旋转 Q/K）都是常见做法'`。
- 交接：repair 任务需同步更新 `src/features/animation-series/episodes/positional-encoding.ts` 该 bullet 与 `tests/features/animationSeriesEpisodes/positional-encoding.test.ts` 的期望对象（当前实现仍为旧文案，符合「只改文档」范围）；其余 6 集固定文案未变。

## 3. 其它章节一致性复核

- 已检索确认规格/计划中不再存在：`长句自动换行`、`无字幕时返回空字符串`、旧搜索示例「注意力」→第 1/2/3 集、旧 bullet `正弦/可学习/RoPE`。
- 规格 §9 实现自由度中的「换行」已明确为「页面文本换行」（DOM 布局），与 §3.5 Canvas 单行不换行区分，避免歧义。
- 规格 §7 AC 与 §3.7 每集验收点、文件结构、验证命令未受本次修订影响；F-01/F-02/F-03/F-04/F-06 属于实现/QA/README 范围，不在本任务（docs-only spec 修订）内改动，交由对应 repair/re-QA 任务处理。

## 4. 验证证据

- 用现有 `filterSeriesEpisodes` 实跑固定数据（`npx tsx -e "..."`）：
  - `注意力 => attention,self-attention,transformer,positional-encoding`（4 集）
  - `位置 => positional-encoding,ffn-residual-layernorm`（2 集）
  - `残差 => transformer,ffn-residual-layernorm`（2 集）
  - `Transformer => transformer`（仅 1 集）
  - `KV Cache => kv-cache-generation`（仅 1 集）
  - `不存在 =>`（空）
- `Select-String` 检查规格/计划：旧措辞 0 命中；规格 728 行、计划 603 行；代码围栏平衡（仅文档变更）。
- `git diff --check`：无输出。
- 未修改任何产品/测试/QA 文件；未 commit/push（工作树仅包含既有未提交改动 + 本任务文档改动）。

## 5. 交接（给 repair-engine / re-QA）

1. **E05**：更新 `src/features/animation-series/episodes/positional-encoding.ts` 的 `takeaway.bullets[2]` 为新文案（逐字 `正弦/可学习（加性）/RoPE（旋转 Q/K）都是常见做法`）及 `tests/features/animationSeriesEpisodes/positional-encoding.test.ts` 期望；其余字段不动。
2. **渲染器 F-05**：按 §3.5 新契约给 `conceptRenderer.ts` 增加单行超宽截断（+`…`）回退（保持固定 7 集不截断、既有测试全通过），并在 `tests/features/conceptRenderer.test.ts` 增加超长夹具测试（记录 `fillText` 字号/宽度/位置，断言 `[80,1520]` 不越界、不抛错、不折行、至少一段 `…`）。
3. **搜索/QA**：按新规格固定结果更新/断言「注意力」4 集（1/2/3/5）、「位置」2 集（5/6）、「残差」2 集（3/6）、`Transformer` 仅第 3 集、`KV Cache` 第 7 集；re-QA 重新执行。
4. **conceptCaptionAt**：无需改代码（实现已符合新措辞），测试如涉及空缺语义可按新契约补断言（可选）。
5. 无接口缺口/阻塞。
