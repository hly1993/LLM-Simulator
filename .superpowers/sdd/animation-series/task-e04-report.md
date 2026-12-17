# t10 任务报告：E04 第 04 集 · 词元与嵌入（tokens-embeddings）

- 任务：t10（E04 剧集内容与单集测试；attempt 1，attempt_id `1d17ccaf-257c-4415-9d96-883bd81da348`）
- 负责人：curriculum-designer（原课程设计成员，t1 完成后承担独立 E04）
- 日期：2026-12-16
- 范围：只改本集数据文件与新增本集测试文件；未改共享文件、`episodes/index.ts`、其它剧集、UI 或 `tests/setup.ts`；未 commit/push。

## 1. 改动文件

| 文件 | 动作 | 说明 |
|---|---|---|
| `src/features/animation-series/episodes/tokens-embeddings.ts` | 替换骨架为最终内容 | 按规格 §3.2/§3.3 第 04 集逐字写入固定元数据与脚本；默认导出 `SeriesEpisode`（`order: 4`、`id: 'tokens-embeddings'`），纯数据字面量，无占位文案。SHA256 `9988194FC68A4F3233A3B11A5854DAE33DD4E39FB9446BE77F8F340A3C8E0900` |
| `tests/features/animationSeriesEpisodes/tokens-embeddings.test.ts` | 新建 | AC-EP-04 单集测试（5 个用例）：元数据/脚本逐字锁定、时间线模板、渲染器四幕终态、搜索命中、纯数据/静态约束。SHA256 `746DD07A83DCD193C08530E0BEAE175EAB27F91BEB9CE4A45F55EBB397F13599` |
| `.superpowers/sdd/animation-series/task-e04-report.md` | 新建 | 本报告 |

## 2. 最终固定内容要点（规格 §3.2/§3.3 第 04 集，逐字）

- 元数据：`order: 4`、`id: 'tokens-embeddings'`、`title: '词元与嵌入：文字怎样变成向量'`、`short: '词元与嵌入'`、`conceptTag: '词元与嵌入 · Tokens & Embeddings'`、`tagline: '先切成词元，再查表变成可计算的向量。'`、`keywords: ['词元', 'Token', '分词', 'BPE', '嵌入', 'Embedding', '向量', '词表', 'ID']`、`duration: 30`。
- `hook`：`#04 · 词元与嵌入`；`文字怎么进模型？`；`模型不认识汉字和字母，它先看到了什么？`；`['Token', 'Embedding']`。
- `breakdown`：`两步：切、查`；① `分词元`（`text`）`文本被切成词元，常见词或子词各算一个。` ② `查编号`（`neutral`）`每个词元在词表里对应一个整数 ID。` ③ `变向量`（`value`）`用 ID 查嵌入表，得到一串小数组成的向量。`
- `contrast`：`只认字面 vs 用向量`；坏 `只认字面`：`比较字符串无法算“相似”`、`每个词都要单独写规则`；好 `用向量表示`：`语义相近的词向量也靠近`、`所有运算都能在数字上进行`。
- `takeaway`：`一句话记住`；line `词元是单位，嵌入是它的数字坐标。`；bullets `分词器决定怎样切词元`、`词表把词元映射成 ID`、`嵌入表把 ID 变成向量`；conceptTag `词元与嵌入 · Tokens & Embeddings`；callout `“你好”和“您好”是否接近，取决于学到的向量。`

## 3. TDD 与验证

1. **先写失败测试**：新建 `tests/features/animationSeriesEpisodes/tokens-embeddings.test.ts`（导入共享 `buildConceptTimeline`/`createConceptRenderer`/`filterSeriesEpisodes`/`SERIES_EPISODES` 与 Canvas mock）。
2. **确认失败**：`npx vitest run tests/features/animationSeriesEpisodes/tokens-embeddings.test.ts --reporter=dot`
   - 结果：`1 failed file，4 failed | 1 passed`（骨架占位脚本导致元数据/时间线/渲染器/占位文案断言失败；搜索用例因骨架元数据固定而通过），失败机制与目标一致。
3. **实现**：将 `episodes/tokens-embeddings.ts` 骨架完整替换为规格 §3.2/§3.3 第 04 集固定内容（保留 `SeriesEpisode` 类型与 `export default episode;`）。
4. **通过验证**：
   - `npx vitest run tests/features/animationSeriesEpisodes/tokens-embeddings.test.ts tests/features/animationSeriesData.test.ts --reporter=dot`
     - 结果：`2 passed (2)`，`9 passed (9)`（本集 5 + 共享数据/时间线 4）。
   - `npm run typecheck:client`
     - 结果：通过（无错误输出）。
   - `git diff --check`：无输出。

## 4. AC 对应

- **AC-EP-04**（规格 §3.7/§7）：`episodes/tokens-embeddings.ts` 元数据/脚本/关键词逐字一致；`buildConceptTimeline` 4 幕 `[6,10,8,6]`、总长 30、字幕连续且摘要按模板含本集字段；渲染器 4 幕终态关键文本（hook 问题/标签、3 个步骤 label/detail、对比标签与条目、takeaway line/3 bullets/callout/conceptTag、顶部 `LLM 基础概念 · 04 / 07`、底部教学声明）可绘制且确定性；`filterSeriesEpisodes('词元'|'BPE'|'Embedding'|'embedding'|'分词'|'向量'|'词表')` 均包含 `tokens-embeddings`；文件无随机/墙钟/存储/网络/占位文案。全部由单集测试覆盖。
- **AC-EP-ISO**（并行隔离）：仅修改本集 `episodes/tokens-embeddings.ts` 与新增 `tests/features/animationSeriesEpisodes/tokens-embeddings.test.ts`；`types.ts`、`episodes/index.ts`、其它 6 集文件、共享引擎文件、UI、`tests/setup.ts` 均未改动；`SERIES_EPISODES[3]` 通过 `episodes/index.ts` 默认导入自动指向本文件新内容，注册表无需修改。

## 5. 备注 / 交接

- 无接口缺口，无需修改共享类型或注册表。
- 其它剧集任务仍在并行进行；本任务验证只读取共享 `SERIES_EPISODES`，未受其它集骨架/进行中内容影响（共享数据测试 9 通过）。
- 未 commit/push。
