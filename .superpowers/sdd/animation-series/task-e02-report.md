# t8 任务报告：第 02 集 · 自注意力与多头注意力（E02）

- 任务：t8 [work] 实现 E02 自注意力与多头注意力剧集内容与单集测试（attempt 1，attempt_id `fc37e816-4806-42ac-971b-63341076732b`）
- 负责人：author-self-attention（E02 剧集作者）
- 日期：2026-12-16
- 范围：仅替换 `src/features/animation-series/episodes/self-attention.ts` 并新建 `tests/features/animationSeriesEpisodes/self-attention.test.ts`；未改 `types.ts`、`episodes/index.ts`、其它剧集、共享引擎、UI、`tests/setup.ts` 或 CSS；未 commit/push。

## 1. 交付物

| 文件 | 动作 | 内容 |
|---|---|---|
| `src/features/animation-series/episodes/self-attention.ts` | 替换（骨架 → 最终固定内容） | 默认导出 `SeriesEpisode`：`order: 2`、`id: 'self-attention'`、`duration: 30`；元数据与关键词逐字按 spec §3.2 第 02 行，`script` 四幕（hook / breakdown 3 步 / contrast 2+2 条 / takeaway 3 bullets）逐字按 spec §3.3 第 02 集；仅 import `../types` 的 `SeriesEpisode` 类型，纯数据字面量，无占位文案 |
| `tests/features/animationSeriesEpisodes/self-attention.test.ts` | 新建 | 16 个用例（元数据/脚本逐字、时间线、渲染器终态、搜索、文件静态约束） |
| `.superpowers/sdd/animation-series/task-e02-report.md` | 新建 | 本报告 |

## 2. 单集测试覆盖（16 用例）

1. **元数据与脚本（2）**：`order/id/title/short/conceptTag/tagline/keywords/duration` 逐字锁定；`SERIES_EPISODES[1] === selfAttention` 与按 id 查找为同一对象（确认骨架已替换）；`script` 深等于 spec §3.3 第 02 集全部字段（含 `line`、`callout` 显式断言）。
2. **时间线关键文本（5）**：4 幕 `[6,10,8,6]` 总长 30、字幕从 0 连续覆盖无间隙/空文本、摘要非空；hook 字幕含 kicker/question/`本集只讲一个概念：{conceptTag}。`/两个 tags；breakdown 三条字幕严格等于 `N. label：detail` 且摘要含全部 label/detail；contrast 字幕严格等于坏/好两行并含全部条目；takeaway 字幕严格等于 line / `记住三点：…。` / callout。
3. **渲染器终态关键文本（6）**：顶部 `LLM 基础概念 · 02 / 07`、概念标签、幕标题、底部教学声明；hook 的 kicker/question/两 tags 逐个出现；breakdown 3 个 label/detail；contrast bad/good 标签与 `badItems`/`goodItems` 全部条目；takeaway 的 line、3 bullets、callout 与 `conceptTag`（≥2 次）；reduced 终态与普通终态文本一致。
4. **搜索命中（1）**：`filterSeriesEpisodes('多头')`、`filterSeriesEpisodes('Self-Attention')`、`filterSeriesEpisodes('自注意力')` 均包含 `'self-attention'`；不做跨集严格相等断言（避免依赖并行剧集文案，符合 AC-EP-ISO）。
5. **文件静态约束（2）**：源码不含 `Math.random`/`Date.now`/`new Date(`/`localStorage`/`sessionStorage`/`fetch(`/`XMLHttpRequest`/`WebSocket`，且不含 `占位`；不 `from './'` 导入其它剧集，仅 `from '../types'` 并 `export default episode;`。

## 3. TDD 过程

- **失败测试先行**：先创建 `tests/features/animationSeriesEpisodes/self-attention.test.ts`，运行 `npx vitest run tests/features/animationSeriesEpisodes/self-attention.test.ts --reporter=dot`，结果 `1 failed (1)` / `2 failed | 14 passed (16)`：
  - `script 四幕全部字段与规格逐字一致` 失败：实际为骨架占位脚本（`脚本占位（待对应剧集作者替换）` 等），与预期最终脚本不符；
  - `不含随机/墙钟/存储/网络调用，且无占位文案` 失败：骨架文件头注释/占位内容含 `占位`。
  - 失败机制与目标问题一致（骨架占位尚未被最终内容替换）；元数据用例在骨架中已通过（t2 已写入固定元数据，符合契约）。
- **实现**：用最终固定内容完整替换 `src/features/animation-series/episodes/self-attention.ts`。

## 4. 验证命令与结果

| 命令 | 结果 | 证据 |
|---|---|---|
| `npx vitest run tests/features/animationSeriesEpisodes/self-attention.test.ts --reporter=dot`（实现前，TDD 红） | 预期失败 | `Test Files 1 failed (1)` / `Tests 2 failed \| 14 passed (16)`，失败点见 §3 |
| `npx vitest run tests/features/animationSeriesEpisodes/self-attention.test.ts tests/features/animationSeriesData.test.ts --reporter=dot` | 通过 | `Test Files 2 passed (2)` / `Tests 20 passed (20)` |
| `npm run typecheck:client` | 通过 | `tsc -p tsconfig.json --noEmit` 无错误输出（exit 0） |
| `git diff --check -- src/features/animation-series/episodes/self-attention.ts tests/features/animationSeriesEpisodes/self-attention.test.ts` | 通过 | 无输出（`diff-check-ok`） |

## 5. 隔离自检与偏差

- 本任务仅改动/新增：`src/features/animation-series/episodes/self-attention.ts`、`tests/features/animationSeriesEpisodes/self-attention.test.ts`、本报告；未触碰 `types.ts`、`episodes/index.ts`、其它剧集文件、共享引擎、UI/浮层/CSS、`tests/setup.ts`、`package.json`。
- 仓库中 `src/features/`、`tests/features/` 整体处于未跟踪状态（既有路线 B 与系列引擎均未提交），因此 `git status` 只显示到未跟踪目录级别；本任务未 commit/push。
- 无接口缺口；`types.ts`/`timeline.ts`/`search.ts`/`conceptRenderer.ts` 现有契约已满足本集需求，未请求共享文件修改。
- 未发现需上报的阻塞或偏差。
