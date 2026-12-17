# t7 任务报告：实现 E01 注意力机制剧集内容与单集测试

- 任务：t7 [work] 实现 E01 注意力机制剧集内容与单集测试（attempt 1，attempt_id `f8cc6b01-01dc-4ced-98e4-6716f19b6d49`）
- 负责人：author-attention（E01 剧集作者）
- 日期：2026-12-16
- 依据：`docs/superpowers/specs/2026-12-16-animation-series-design.md` §3.2/§3.3 第 01 集、§3.7（AC-EP-01 / AC-EP-ISO）；`docs/superpowers/plans/2026-12-16-animation-series.md` Task 8
- 范围：只替换第 01 集剧集文件并新增本集测试；未改共享引擎/类型/注册表/其它剧集/UI/`tests/setup.ts`；未 commit/push。

## 1. 交付物

| 文件 | 动作 | 内容 |
|---|---|---|
| `src/features/animation-series/episodes/attention.ts` | 全文替换（骨架 → 最终固定内容） | 默认导出 `SeriesEpisode`（`order: 1`、`id: 'attention'`、`duration: 30`）；纯数据字面量，仅 `import type { SeriesEpisode } from '../types'`。固定元数据（spec §3.2 第 01 行）：`title` 注意力机制：模型如何“看重点”、`short` 注意力、`conceptTag` 注意力机制 · Attention、`tagline` 按相关度打分，再对信息加权求和。、`keywords` 9 项（含 `softmax`）。`script` 四幕逐字按 spec §3.3 第 01 集：hook（kicker `#01 · 注意力机制`/title `模型该看哪儿？`/question `一句话里，每个词该向谁“取信息”？`/tags `['Query / Key / Value', '按相关度加权']`）；breakdown（`三步算出注意力` + 打分 attention / 归一化 text / 汇总 value）；contrast（`平均地看 vs 按相关度看` + bad/good 各 2 条）；takeaway（`一句话记住`、line `注意力 = 按相关度，对信息加权求和。`、3 条 bullets、conceptTag、callout `模型读长文时，靠它决定“看哪一段”。`）。无占位文案。 |
| `tests/features/animationSeriesEpisodes/attention.test.ts` | 新建 | 16 用例：元数据逐字锁定 + `SERIES_EPISODES[0]` 同一对象 + 骨架占位已替换；`script` 四幕逐字深等于期望（含 hook/breakdown steps/contrast/takeaway，显式断言 `line`）；共享时间线 4 幕顺序/时长 `[6,10,8,6]`/标题、字幕连续覆盖、摘要非空，hook/breakdown/contrast/takeaway 字幕与摘要含本集 question/3 步 label+detail/坏好条目/line+3 bullets+callout；渲染器 4 幕终态 `__texts` 含 question、3 步 label/detail、bad/good 标签与条目、line、3 bullets、callout、conceptTag（takeaway 幕 ≥2 次）、公共层集数/幕指示/教学示意，另含 reduced 静态终态关键文本；搜索 `注意力`/`softmax`/`Attention` 均命中 `attention`；文件静态约束：仅导入 `SeriesEpisode` 类型并默认导出、纯数据（无函数/箭头函数）、无 `Math.random`/`Date.now`/`new Date(`/`localStorage`/`sessionStorage`/`fetch(`/`XMLHttpRequest`/`WebSocket`/`setTimeout`/`setInterval` 与 `脚本占位`。 |

## 2. TDD 过程与证据

1. **先写失败测试**（此时 `attention.ts` 仍为 t2 骨架）：`npx vitest run tests/features/animationSeriesEpisodes/attention.test.ts --reporter=dot`
   - 结果：**1 file failed / 14 failed | 2 passed（16）**，exit 1。
   - 失败机制符合预期：脚本、时间线字幕/摘要、渲染器终态仍为占位文案；静态扫描命中 `脚本占位`。仅骨架中已固定的元数据与搜索 2 条通过。
2. **再全文替换 `episodes/attention.ts`** 为 spec §3.2/§3.3 第 01 集固定内容。
3. **实现后验证**：见下表，全部通过。

## 3. 验证命令与结果

| 命令 | 结果 |
|---|---|
| `npx vitest run tests/features/animationSeriesEpisodes/attention.test.ts --reporter=dot`（实现前） | 14 failed \| 2 passed (16)，exit 1（预期失败：骨架占位） |
| `npx vitest run tests/features/animationSeriesEpisodes/attention.test.ts tests/features/animationSeriesData.test.ts --reporter=dot` | **2 files / 20 tests passed**，exit 0 |
| `npm run typecheck:client` | 通过（`tsc -p tsconfig.json --noEmit` 无输出错误） |
| `npx vitest run tests/features/conceptRenderer.test.ts tests/features/animationSeriesSearch.test.ts --reporter=dot`（附加回归：共享渲染器/静态扫描/搜索） | **2 files / 13 tests passed**，exit 0 |
| `git diff --check` | 无输出（无空白错误） |

## 4. 范围隔离自检（AC-EP-ISO）

- 本任务仅写入：`src/features/animation-series/episodes/attention.ts`（替换）、`tests/features/animationSeriesEpisodes/attention.test.ts`（新建）、本报告（`.superpowers/sdd/animation-series/task-e01-report.md`）。
- 未修改：`types.ts`、`episodes/index.ts`、其它 6 个剧集文件、`timeline.ts`/`progress.ts`/`search.ts`/`conceptController.ts`/`conceptRenderer.ts`/`ConceptEpisodePlayer.tsx`、`src/features/llm-animation/*`、UI 页面/浮层/App/CSS、`tests/setup.ts`、`package.json`。
- 工作树中其它剧集文件/测试为其它并行任务产物，本任务未触碰；未 commit、未 push。
- `attention.ts` 已无任何 `脚本占位` 文案；共享 `conceptRenderer.test.ts` 的动画系列模块静态扫描（禁止随机/墙钟/存储/网络）通过。

## 5. 接口缺口与交接

- 共享接口无缺口：`SeriesEpisode`、`buildConceptTimeline`、`createConceptRenderer`、`filterSeriesEpisodes`、`SERIES_EPISODES`、`tests/helpers/canvasMock` 均按既有契约直接使用，未请求共享改动。
- 交接 t4/t5：`episodes/attention.ts` 与 `tests/features/animationSeriesEpisodes/attention.test.ts` 已就位并通过；AC-EP-01 全部机检点已覆盖。其余 6 集内容与测试由对应剧集作者完成，QA 前请确认全部 `动画系列` 文件已无 `脚本占位`。
- 未 commit、未 push。
