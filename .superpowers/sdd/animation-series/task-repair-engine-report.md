# t16 任务报告：修复 t5 审查 F-05/F-06 并同步 E05 精确表述

- 任务：t16 [repair-engine]（attempt 1，attempt_id `ae417c8d-3fcf-4f7d-980a-5515fb149c6b`）
- 负责人：animation-engineer（引擎与 E05 作者）
- 日期：2026-12-16
- 范围：仅修改概念渲染器/概念播放器/E05 剧集及其对应测试，写本报告；未触碰 UI/系列页/浮层/App/CSS/QA/README/其它 6 集/受保护文件；未 commit/push。
- 依据：review.md F-05（选项②，Captain 已批准）与 F-06；t15 修订后的 spec §3.5/§3.6 与 §3.3 第 05 集 bullet、plan Task 6/12。

## 1. 改动文件

| 文件 | 动作 | 内容 |
|---|---|---|
| `src/features/animation-series/conceptRenderer.ts` | 修改 | F-05 选项②：单行不换行 + 安全区 `[80,1520]` 适配；超宽时在既有字号区间内逐级缩小字号；缩到各层级既有最小字号仍超宽时按可用宽度截断并追加 `…`；所有 `fillText` 经 `drawText` 兜底不再越出安全区 |
| `tests/features/conceptRenderer.test.ts` | 修改 | 新增 2 条测试：固定 7 集不触发截断且全部文本在安全区；中英混合超长夹具 4 幕记录 `fillText` 文本/字号/测量宽度/位置/对齐，断言不越界、不抛错、不折行、至少一段截断加 `…`，并锁定问题/详情/对比条目/关键句/呼应缩到既有最小字号后截断 |
| `src/features/animation-series/ConceptEpisodePlayer.tsx` | 修改 | F-06：内层 `<main className="llm-anim__main">` 改为 `<div className="llm-anim__main">`（保留类名与样式，不改旧 `LlmProcessAnimation`） |
| `tests/ui/conceptEpisodePlayer.test.tsx` | 修改 | 新增 1 条测试：将播放器嵌入宿主 `<main>` 后页面仅 1 个 `main` landmark（`getAllByRole('main')` 长度 1、`container.querySelectorAll('main')` 长度 1、内部 `.llm-anim__main` 为 `DIV`、组件内无 `main`） |
| `src/features/animation-series/episodes/positional-encoding.ts` | 修改 | E05 `takeaway.bullets[2]` 逐字改为 `正弦/可学习（加性）/RoPE（旋转 Q/K）都是常见做法` |
| `tests/features/animationSeriesEpisodes/positional-encoding.test.ts` | 修改 | 同步 `expectedScript`、时间线 takeaway 字幕与摘要断言，并新增 `bullets[2]` 逐字断言 |
| `.superpowers/sdd/animation-series/task-repair-engine-report.md` | 新建 | 本报告 |

## 2. 实现说明

### 2.1 F-05（选项②，spec §3.5 单行安全区适配）

- 新增 `fitLine(ctx, text, maxWidth, startSize, minSize, weight)`：
  1. 从 `startSize` 到 `minSize`（沿用各调用点既有最小字号，不新增更小字号）按 1px 逐级缩小字号，直到 `measureText` 宽度 ≤ 可用宽度；
  2. 若缩到最小字号仍超宽，则按字符（`Array.from` 处理 Unicode）二分查找最长前缀 + `…`，使含 `…` 的测量宽度 ≤ 可用宽度，并带安全回退循环；
  3. 返回 `{ text, size, width }`，每段文本仍只调用一次 `fillText`、不拆分多行。
- 新增 `safeAvailableWidth(x, align)`：按左对齐（`1520 - x`）、右对齐（`x - 80`）、居中（`2 × min(x - 80, 1520 - x)`）计算安全区可用宽度。
- `drawText` 作为兜底：即使调用方未预先适配（如顶部 `conceptTag`、hook kicker、takeaway `conceptTag`、幕指示、底部声明、暂停提示等），也按当前字号与安全区可用宽度执行截断，确保任何 `fillText` 不越出 `[80,1520]`。
- 4 幕各关键文本调用点改用 `fitLine` 结果绘制（标题 86→40、问题 50→28、步骤 label 38→22、detail 27→16、对比 label 40→24、对比条目 30→16、金句 58→32、要点 30→16、呼应 30→16 等，均为原有字号下限）：
  - hook 两个标签：保留注册表剧集分别绘制两个药丸标签；每个标签文本上限 644px（两枚药丸 + 间距最右恰为 1520），超长先缩字号（30→18）再截断；非注册表/自定义时间线回退的整行标签文案按 1320px 适配且药丸宽度限制在 `RIGHT_X - 100` 内。
  - breakdown 卡片、contrast 双列、takeaway 关键句/要点/概念标签/呼应条、暂停提示药丸宽度均使用适配后的文本宽度或安全上限。
- 固定 7 集数据全部保持原文完整绘制，不触发截断；文本、字号与既有单集测试逐字断言完全兼容。

### 2.2 F-05 夹具测试（`tests/features/conceptRenderer.test.ts`）

- 新增递归记录 context 包装（基于既有 `canvasMock`）：每次 `fillText` 记录 `text`、当前 `font` 字号、`measureText` 宽度、绘制 `x/y`、`textAlign`，并按对齐方式换算 `left/right`。
- 超长夹具剧集：固定 `order: 5`、`id: 'positional-encoding'`，所有可绘制字段（kicker/title/question/tags、各幕标题、3 组步骤 label/detail、对比 label/条目、line/3 条 bullets/conceptTag/callout、顶部概念标签）均为中英混合超长文本（各带唯一 marker），长度足以使最小字号仍超宽。
- 断言：
  - 4 幕终态绘制不抛错；每条记录无 `\n`；`left >= 80`、`right <= 1520`；
  - 至少一段以 `…` 结尾；`LONGKICKER-`/`LONGQUESTION-`/`LONGDETAIL0-`/`LONGBADLABEL-`/`LONGBADITEM0-`/`LONGLINE-`/`LONGBULLET0-`/`LONGCALLOUT-` 各仅出现 1 条记录（单次 `fillText`，不折行）且以 `…` 结尾；
  - 最小字号锁定：问题 `size === 28`、步骤详情/对比条目/呼应 `size === 16`、关键句 `size === 32`；截断后长度小于原文本且不再包含完整原问题；截断记录右边界 ≤ 1520；
  - 固定 7 集测试：7 集 × 4 幕所有记录均不含 `…`、无换行且位于 `[80,1520]`。

### 2.3 F-06（移除嵌套 main landmark）

- `ConceptEpisodePlayer` 根节点下的 `<main className="llm-anim__main">…</main>` 改为 `<div className="llm-anim__main">…</div>`，样式类名不变；旧 `LlmProcessAnimation.tsx` 未改动。
- 新测试把播放器渲染在宿主 `<main data-testid="host-main">` 内，断言页面 `getAllByRole('main')` 仅 1 个（修复前为 2 个）、`container.querySelectorAll('main')` 仅宿主 1 个、内部 `.llm-anim__main` 标签为 `DIV`、组件根内无 `main`、`.closest('main')` 为宿主。

### 2.4 E05 精确表述同步

- `positional-encoding.ts` 的 `takeaway.bullets[2]` 更新为 t15 修订后的 `正弦/可学习（加性）/RoPE（旋转 Q/K）都是常见做法`。
- 单集测试同步 `expectedScript` 深相等、时间线 `captions[1]`/摘要文本与新增 `bullets[2]` 逐字断言；渲染器终态断言自动覆盖新 bullet。

## 3. TDD 过程与验证

1. 先更新/新增测试（E05 新 bullet、播放器单一 main、渲染器长文本夹具与固定 7 集不截断）并运行定向测试：
   - `npx vitest run tests/features/conceptRenderer.test.ts tests/ui/conceptEpisodePlayer.test.tsx tests/features/animationSeriesEpisodes/positional-encoding.test.ts --reporter=dot` → **4 failed / 27 passed**（红：长文本夹具 `LONGCONCEPT-…` 右边界 4986 > 1520；E05 script/timeline 旧 bullet 不一致；嵌套 main 数量为 2；固定 7 集与其余断言通过）。
2. 实现概念渲染器安全区适配、播放器 `div`、E05 bullet 后复跑定向测试 → 全部通过。

| 命令 | 结果 |
|---|---|
| `npx vitest run tests/features/conceptRenderer.test.ts tests/ui/conceptEpisodePlayer.test.tsx tests/features/animationSeriesEpisodes/positional-encoding.test.ts tests/features/animationSeriesData.test.ts --reporter=dot` | **4 files / 35 tests passed**，exit 0（conceptRenderer 9、conceptEpisodePlayer 16、E05 6、animationSeriesData 4） |
| `npm run typecheck:client` | 通过，无错误输出，exit 0 |
| `npm run test:client -- --reporter=dot` | **97 files / 836 tests passed**，exit 0（含既有全部单集/引擎/UI/存储测试与并行修复新增用例） |
| `git diff --check` | 无输出 |

## 4. 范围自检与交接

- 仅修改上述 6 个源码/测试文件 + 本报告；未改其它 6 集文件/单集测试、`types.ts`/`episodes/index.ts`/`timeline.ts`/`progress.ts`/`search.ts`/`conceptController.ts`、UI 页面/浮层/App/CSS、`tests/setup.ts`、`src/features/llm-animation/*`、`standalone/`、`package.json`、QA 产物与 README。
- F-05/F-06 已按 review.md requiredFix 与 t15 修订后 spec 完成；E05 文案与测试逐字同步；未发现新的接口缺口。
- 备注：`conceptRenderer.test.ts` 中长文本夹具只验证夹具字段；固定 7 集仍由原有终态文本断言 + 新增「不截断」断言双重锁定。旧 `tests/features/conceptRenderer.test.ts` 的静态扫描约束（无随机/墙钟/存储/网络）仍通过。
- 未 commit、未 push。
