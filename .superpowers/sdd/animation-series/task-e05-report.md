# t11（E05）任务报告：实现第 05 集 · 位置编码固定内容与单集测试

- 任务：t11 [episode E05]（attempt 1，attempt_id `5900d0d6-98d9-4b52-9e74-5a9800b40991`）
- 负责人：animation-engineer（E05 剧集作者）
- 日期：2026-12-16
- 范围：仅替换 `src/features/animation-series/episodes/positional-encoding.ts` 并新建 `tests/features/animationSeriesEpisodes/positional-encoding.test.ts`；未改共享文件、`episodes/index.ts`、其它剧集、UI、`tests/setup.ts`；未 commit/push。
- 对应验收：AC-EP-05、AC-EP-ISO；计划 Task 12。

## 1. 交付物

| 文件 | 动作 | 内容 |
|---|---|---|
| `src/features/animation-series/episodes/positional-encoding.ts` | 替换骨架为最终固定内容 | 默认导出 `SeriesEpisode`；`order: 5`、`id: 'positional-encoding'`、固定元数据（title/short/conceptTag/tagline/keywords/duration: 30）与 spec §3.3 第 05 集完整脚本（hook/breakdown 3 步/contrast/ takeaway），纯数据字面量，无函数/副作用/随机/墙钟/存储/网络 |
| `tests/features/animationSeriesEpisodes/positional-encoding.test.ts` | 新建 | 6 条单集测试：元数据逐字锁定、script 全字段深相等、时间线 4 幕连续与字幕/摘要模板、渲染器 4 幕终态关键文本、搜索命中、静态扫描纯数据 |
| `.superpowers/sdd/animation-series/task-e05-report.md` | 新建 | 本报告 |

## 2. 固定内容核对（逐字按 spec §3.2/§3.3 第 05 集）

- 元数据：`title: '位置编码：词序从哪里来'`、`short: '位置编码'`、`conceptTag: '位置编码 · Positional Encoding'`、`tagline: '注意力不分先后，位置编码把“第几个”写进向量。'`、`keywords: ['位置编码', 'Positional Encoding', '位置', '顺序', '词序', 'RoPE', '旋转位置编码', '正弦']`、`duration: 30`。
- `hook`：kicker `#05 · 位置编码`；title `顺序去哪儿了？`；question `把词打乱，注意力看到的有什么不同？`；tags `['位置信息', '词序']`。
- `breakdown`：title `把顺序写进向量`；steps：`天生的盲区`（`注意力只看相关度，本身不含先后顺序。`，tone `attention`）、`生成位置向量`（`按位置序号生成（或学习出）一个同维度的向量。`，tone `text`）、`加起来`（`把位置向量加到词元嵌入上，顺序就进入表示。`，tone `value`）。
- `contrast`：title `不加位置 vs 加位置`；badLabel `一袋词`，badItems `['“猫追狗”和“狗追猫”看起来一样', '顺序信息完全丢失']`；goodLabel `有序的序列`，goodItems `['每个位置有独特的位置向量', '相同词在不同位置表示不同']`。
- `takeaway`：title `一句话记住`；line `位置编码 = 给每个词元加上“第几个”的信息。`；bullets `['注意力对顺序不敏感', '位置向量与词元嵌入逐维相加', '正弦/可学习/RoPE 都是常见做法']`；conceptTag `位置编码 · Positional Encoding`；callout `删掉位置编码，“我打你”和“你打我”就难分了。`。

## 3. TDD 过程

1. 先写 `tests/features/animationSeriesEpisodes/positional-encoding.test.ts` 并运行 `npx vitest run tests/features/animationSeriesEpisodes/positional-encoding.test.ts --reporter=dot`：**6 用例中 4 失败 / 2 通过**（失败机制与预期一致：骨架脚本占位导致 `script` 深比较失败、时间线标题/字幕为占位、渲染器缺 `#05 · 位置编码` 等关键文本、静态扫描检出 `脚本占位`/`待对应剧集作者`；元数据与搜索因骨架元数据已固定而通过）。
2. 用最终固定内容整体替换 `episodes/positional-encoding.ts`（仅数据字面量）。
3. 复跑定向测试与共享结构测试：全部通过。

## 4. 验证命令与结果

| 命令 | 结果 |
|---|---|
| `npx vitest run tests/features/animationSeriesEpisodes/positional-encoding.test.ts --reporter=dot`（实现前） | 失败：4 failed / 2 passed（预期红灯） |
| `npx vitest run tests/features/animationSeriesEpisodes/positional-encoding.test.ts tests/features/animationSeriesData.test.ts --reporter=dot` | **2 files / 10 tests passed**（E05 6 + 共享数据 4），exit 0 |
| `npm run typecheck:client` | 通过，无输出错误，exit 0 |
| `git diff --check` | 无输出 |
| `git status --short`（限定范围） | 仅 `src/features/animation-series/episodes/positional-encoding.ts` 与 `tests/features/animationSeriesEpisodes/positional-encoding.test.ts` 显示为未跟踪新增（另加本报告）；未触碰其它文件 |

## 5. 覆盖点与接口情况

- 元数据逐字锁定并断言 `positionalEncoding === SERIES_EPISODES[4]`（注册表第 5 项即本集对象，骨架已被替换）。
- `script` 与 spec §3.3 第 05 集全字段 `toEqual` 深相等，并单独断言 `line`/`callout`。
- 时间线：4 幕 `hook/breakdown/contrast/takeaway`、时长 `[6,10,8,6]`、总长 30，字幕连续覆盖与摘要非空，hook/breakdown/contrast/takeaway 字幕逐条精确等于模板文案，摘要含本集 question/steps/对比条目/line/bullets/callout。
- 渲染器：4 幕终态 `ctx.__texts` 含本集 kicker、title、question、两个标签（`位置信息`/`词序` 逐元素）、3 个步骤 label/detail、对比标题与 bad/good 标签及 4 个条目、takeaway 标题/line/3 bullets/callout、`位置编码 · Positional Encoding`（≥2 次：顶部与总结区）、顶部 `LLM 基础概念 · 05 / 07` 与底部教学示意声明。
- 搜索：`filterSeriesEpisodes('位置')`、`'RoPE'`、`'位置编码'`、`'Positional Encoding'`、`'正弦'` 均包含 `'positional-encoding'`。
- 静态扫描：剧集文件不含 `Math.random`/`Date.now`/`new Date(`/`localStorage`/`sessionStorage`/`fetch(`/`XMLHttpRequest`/`WebSocket`，且不含 `脚本占位`/`待对应剧集作者`。
- 共享接口无缺口：t2 提供的时间线、渲染器（含标签解析与 tone 查找）、搜索行为均与 spec 一致，无需修改任何共享文件。
- 未 commit、未 push。
