# t9 任务报告：E03 第 03 集 · Transformer 架构（transformer）

- 任务：t9（E03 剧集内容与单集测试；attempt 1，attempt_id `c753580b-fb0f-42a5-b5ac-bc912db67af2`）
- 负责人：author-transformer
- 日期：2026-12-16
- 范围：只替换本集数据文件并新增本集测试文件；未改共享文件、`episodes/index.ts`、其它剧集、UI 或 `tests/setup.ts`；未 commit/push。

## 1. 改动文件

| 文件 | 动作 | 说明 |
|---|---|---|
| `src/features/animation-series/episodes/transformer.ts` | 替换骨架为最终内容 | 按规格 §3.2/§3.3 第 03 集逐字写入固定元数据与脚本；默认导出 `SeriesEpisode`（`order: 3`、`id: 'transformer'`），纯数据字面量，无占位文案。SHA256 `FD655C881DE4918BF214093D5C8DEDB9A879942FCEC66DE0EC8389C2CFD2089D` |
| `tests/features/animationSeriesEpisodes/transformer.test.ts` | 新建 | AC-EP-03 单集测试（7 个用例）：元数据/脚本逐字锁定、时间线模板与关键文案、渲染器四幕终态、reduced 终态一致性、搜索命中、纯数据/静态约束。SHA256 `987D3224ED8B2C19D796028AC33C3E47069D6403D06C688BA35FA5778086AD88` |
| `.superpowers/sdd/animation-series/task-e03-report.md` | 新建 | 本报告 |

## 2. 最终固定内容要点（规格 §3.2/§3.3 第 03 集，逐字）

- 元数据：`order: 3`、`id: 'transformer'`、`title: 'Transformer 架构：一层层堆起来的积木'`、`short: 'Transformer'`、`conceptTag: 'Transformer 架构 · Architecture'`、`tagline: '嵌入、注意力、前馈、残差与归一化如何堆成 N 层。'`、`keywords: ['Transformer', '架构', '编码器', '解码器', '注意力', 'Attention', '前馈网络', '残差', '层归一化', '堆叠']`、`duration: 30`。
- `hook`：kicker `#03 · Transformer 架构`；title `模型长什么样？`；question `把注意力、词元、位置拼起来，会得到什么？`；tags `['Transformer Block', 'N 层堆叠']`。
- `breakdown`：title `一张架构地图`；① `输入`（tone `text`）`文本切成词元，查表成嵌入，再加上位置信息。` ② `积木块`（tone `attention`）`每层 = 注意力子层 + 前馈子层，都带残差与归一化。` ③ `输出`（tone `output`）`N 层之后接输出头，在每个位置给词表打分。`
- `contrast`：title `循环网络 vs Transformer`；badLabel `逐词串行`，badItems `['必须等上一个词算完', '长距离信息要一步步传']`；goodLabel `整句并行`，goodItems `['一次前向同时处理整句', '任意两词可直接建立联系']`。
- `takeaway`：title `一句话记住`；line `Transformer = 堆 N 层的“注意力 + 前馈”。`；bullets `['输入：词元嵌入 + 位置编码', '每层：注意力混合信息，前馈加工信息', '输出头把向量变成下一个词的概率']`；conceptTag `Transformer 架构 · Architecture`；callout `GPT 这类模型就是很多层 Transformer 块堆出来的。`

## 3. TDD 与验证

1. **先写失败测试**：新建 `tests/features/animationSeriesEpisodes/transformer.test.ts`（导入本集默认导出、共享 `buildConceptTimeline`/`createConceptRenderer`/`filterSeriesEpisodes`/`SERIES_EPISODES` 与 Canvas mock）。
2. **确认失败**：`npx vitest run tests/features/animationSeriesEpisodes/transformer.test.ts --reporter=dot`
   - 结果：`1 failed file，4 failed | 3 passed (7)`（骨架占位脚本导致占位文案/脚本逐字/时间线/渲染器断言失败；搜索与静态约束因骨架固定元数据而通过），失败机制与目标一致。
3. **实现**：将 `episodes/transformer.ts` 骨架完整替换为规格 §3.2/§3.3 第 03 集固定内容（保留 `SeriesEpisode` 类型与 `export default episode;`）。
4. **测试修正**：首次实现后，单集测试中一条断言误把 `contrast.title` 写成 `contrast.summary` 的内容（共享模板中对比幕 summary 只含 bad/good 标签与条目，不含幕标题）；已按模板语义改为断言 `contrast.title` 与 summary 的 bad/good 标签，未改动实现。
5. **通过验证**：
   - `npx vitest run tests/features/animationSeriesEpisodes/transformer.test.ts tests/features/animationSeriesData.test.ts --reporter=dot`
     - 结果：`2 passed (2)`，`11 passed (11)`（本集 7 + 共享数据/时间线 4）。
   - `npm run typecheck:client`
     - 结果：通过（无错误输出）。
   - 范围自检：`git status --short -- src/features/animation-series/episodes/transformer.ts tests/features/animationSeriesEpisodes/transformer.test.ts` 仅本任务两个新文件（均为未跟踪的新特性目录内文件）；`git diff --check -- src/features/animation-series/episodes/transformer.ts` 无输出（文件为纯数据字面量、无行尾空白）。
   - 文件静态扫描（测试内）：无 `Math.random`/`Date.now`/`new Date(`/`localStorage`/`sessionStorage`/`fetch(`/`XMLHttpRequest`。

## 4. AC 对应

- **AC-EP-03**（规格 §3.7/§7）：`episodes/transformer.ts` 元数据/脚本/关键词逐字一致（含 `line === 'Transformer = 堆 N 层的“注意力 + 前馈”。'`、`callout === 'GPT 这类模型就是很多层 Transformer 块堆出来的。'`、`conceptTag === 'Transformer 架构 · Architecture'`）；`buildConceptTimeline` 4 幕 `[6,10,8,6]`、总长 30、字幕连续且摘要按模板含本集字段；渲染器 4 幕终态关键文本（顶部 `LLM 基础概念 · 03 / 07`、概念标签、幕号 `01 / 04 · 引入` 等、hook 问题/标签、3 个步骤 label/detail、对比标签与条目、takeaway line/3 bullets/callout、底部教学声明）可绘制，reduced 终态与普通终态文本一致且确定性；`filterSeriesEpisodes('Transformer').map(e => e.id)` 严格等于 `['transformer']`（大小写不敏感与多 token AND 同测）；「架构」「注意力」「残差」「堆叠」「03」命中本集。全部由单集测试覆盖。
- **AC-EP-ISO**（并行隔离）：仅修改本集 `episodes/transformer.ts` 与新增 `tests/features/animationSeriesEpisodes/transformer.test.ts`；`types.ts`、`episodes/index.ts`、其它 6 集文件、共享引擎文件、UI、`tests/setup.ts` 均未改动；`SERIES_EPISODES[2]` 通过 `episodes/index.ts` 默认导入自动指向本文件新内容，注册表无需修改。

## 5. 备注 / 交接

- 无接口缺口，无需修改共享类型、引擎或注册表。
- 其它剧集任务并行进行中；本任务验证只读取共享 `SERIES_EPISODES`，未受其它集骨架/进行中内容影响（共享数据测试 4 通过）。
- 未 commit/push。
