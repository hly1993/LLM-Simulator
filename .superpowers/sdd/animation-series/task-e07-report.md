# t13 任务报告：第 07 集 · KV Cache 与自回归生成（E07）

- 任务：t13 [work] 实现 E07 KV Cache 与自回归生成剧集内容与单集测试
- 执行成员：qa-verifier（在 QA 前承担 E07；一集一作者，独立文件）
- Attempt：1，attempt_id `3483c21a-6eef-41d1-98cd-964dd45d57c6`
- 日期：2026-12-16
- 依据：`docs/superpowers/specs/2026-12-16-animation-series-design.md` §3.2/§3.3 第 07 集、§3.7；`docs/superpowers/plans/2026-12-16-animation-series.md` Task 14（AC-EP-07 / AC-EP-ISO）
- 范围：只替换 `src/features/animation-series/episodes/kv-cache-generation.ts` 并新建 `tests/features/animationSeriesEpisodes/kv-cache-generation.test.ts`；未改共享文件、`episodes/index.ts`、其它剧集、UI、`tests/setup.ts`；未 commit/push。

## 1. 交付物

| 文件 | 动作 | 内容 |
|---|---|---|
| `src/features/animation-series/episodes/kv-cache-generation.ts` | 全文替换（骨架 → 最终固定内容） | 默认导出 `SeriesEpisode`，`order: 7`、`id: 'kv-cache-generation'`、`duration: 30`；固定元数据（title/short/conceptTag/tagline/keywords）与 §3.3 第 07 集完整 4 幕脚本（hook/breakdown 3 步/contrast 2+2 条/takeaway 3 要点）；纯字面量数据，无函数/副作用/随机/墙钟/网络/存储调用，不 import 其它剧集。已无任何占位/未决文案。 |
| `tests/features/animationSeriesEpisodes/kv-cache-generation.test.ts` | 新建 | 6 个用例，覆盖 AC-EP-07：元数据逐字锁定（含注册表第 7 项即本集）、script 深等于规格、时间线 4 幕字幕/摘要逐字与连续性、渲染器 4 幕终态关键文本、搜索命中（`KV Cache`/`kv cache`/`自回归`/`Autoregressive`/`预填充`）、文件纯数据静态扫描（无占位、无随机/墙钟/网络/存储/定时器、不 import 其它剧集、仅 `export default episode;`）。 |

## 2. 实现内容摘要（第 07 集最终固定数据）

- `title`：`KV Cache 与自回归生成：一个词一个词往外蹦`；`short`：`KV Cache`；`conceptTag`：`KV Cache 与自回归生成`；`tagline`：`每次只预测下一个词元，缓存历史 Key/Value 避免重算。`
- `keywords`：`['KV Cache', '缓存', '自回归', 'Autoregressive', '预填充', '解码', '生成', 'Key', 'Value', '逐词']`
- `hook`：kicker `#07 · KV Cache 与自回归生成`；title `回答为什么一个词一个词出来？`；question `每生成一个词，模型都要重算整句话吗？`；tags `['自回归', 'KV Cache']`
- `breakdown`：title `生成循环 + 缓存`；steps：`预测下一个`（tone `output`）/`接到末尾`（tone `text`）/`只算新的`（tone `value`），文字逐字按 §3.3
- `contrast`：title `每步重算 vs KV Cache`；bad `每步重算整句`（2 条）/ good `缓存历史 K/V`（2 条）
- `takeaway`：title `一句话记住`；line `自回归逐词生成，KV Cache 让历史不再重算。`；3 条 bullets；conceptTag `KV Cache 与自回归生成`；callout `对话越长、缓存越大，这也是显存的压力来源。`

## 3. TDD 与验证结果

### 3.1 先写失败测试并确认失败

命令：`npx vitest run tests/features/animationSeriesEpisodes/kv-cache-generation.test.ts --reporter=dot`

结果：**1 failed（3 failed | 3 passed，6 tests），exit 1**。失败原因与预期目标问题一致：骨架占位脚本导致 `script` 逐字对比、时间线精确字幕/摘要、以及文件占位文案扫描失败；元数据/搜索因骨架已写固定元数据而通过，渲染器用例当时基于 `script.*` 断言故通过——实现前已追加硬编码关键文本断言（问题、步骤 label/detail 含 `；`、对比标签/条目、line、bullets、callout），使渲染器断言也能直接守护最终文案。

### 3.2 实现后验证

| 命令 | 结果 |
|---|---|
| `npx vitest run tests/features/animationSeriesEpisodes/kv-cache-generation.test.ts tests/features/animationSeriesData.test.ts --reporter=dot` | **2 files / 10 tests passed**（本集 6 + 共享数据 4），exit 0 |
| `npm run typecheck:client` | 通过（`tsc -p tsconfig.json --noEmit`，exit 0，无输出错误） |
| `npx vitest run tests/features/conceptRenderer.test.ts --reporter=dot`（额外回归） | **1 file / 7 tests passed**，exit 0（共享渲染器/静态扫描守卫下本集内容仍通过） |
| `git diff --check` | 无输出（exit 0，无空白错误） |

## 4. 范围与隔离自检（AC-EP-ISO）

- 本次只写入：`src/features/animation-series/episodes/kv-cache-generation.ts`（替换）、`tests/features/animationSeriesEpisodes/kv-cache-generation.test.ts`（新建）、本报告。
- 未改：`src/features/animation-series/types.ts`、`episodes/index.ts`、其它 6 个剧集文件、`tests/features/animationSeriesEpisodes/` 下其它剧集测试、共享引擎/UI/CSS、`src/features/llm-animation/*`、`tests/setup.ts`、`package.json`/`package-lock.json`、spec/plan 文档。工作树中其它并行任务与既有改动未触碰。
- 未 commit/push。

## 5. 接口缺口与交接

- 接口缺口：无。`SeriesEpisode` 类型、`buildConceptTimeline`、`createConceptRenderer`、`filterSeriesEpisodes`、`tests/helpers/canvasMock.ts` 均满足本集需要，未发现需回报的共享接口问题。
- 交接 t4（QA）：第 07 集已为最终固定内容（无占位文案），可按 §8 执行全量门禁与浏览器 QA；E07 单集测试文件可供 QA 复核。
