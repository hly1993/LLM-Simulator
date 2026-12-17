# Task 1 报告：场景编译（分词 / 注意力 / 字幕 / 预设）

- 执行人：Captain（inline）
- 日期：2026-12-16
- 结论：完成；`tests/features/llmAnimationScenario.test.ts` 24/24 通过；`npm run typecheck:client` 通过。

## 交付文件

- `src/features/llm-animation/types.ts`：公开类型（场景、图片、AnimationData、状态、组件 props/handle、AuthoredScript）。
- `src/features/llm-animation/tokenize.ts`：示意二字词词典 + 贪心合并/补合并（提问最多 3 合并、≤11 tokens；回答 ≤12 tokens）；容量常量。
- `src/features/llm-animation/lighthouseAuthored.ts`：从 standalone v1 `#llm-anim-data` 提取的手写内容（字幕、摘要、12 步注意力、QA 卡、补丁语义），逐字保留。
- `src/features/llm-animation/presets.ts`：`LIGHTHOUSE_SCENARIO`、`CAT_SCENARIO`（内置 SVG data URL + 16 patch 标签）、`PRESETS`、`DEFAULT_SCENARIO`。
- `src/features/llm-animation/scenario.ts`：`compileScenario`、`validateScenario`、分词→ID/位置/序列、16×10 补丁、示意注意力生成、动态字幕/摘要/时间线、authored 覆写校验（字幕连续性、注意力因果/权重和/降序/两位小数、QA token 存在性）。
- `tests/features/llmAnimationScenario.test.ts`（24 用例）。
- 离线提取脚本：`.superpowers/sdd/llm-animation-game-integration/tools/extract-authored.mjs`。

## 验证

```powershell
npx vitest run tests/features/llmAnimationScenario.test.ts --reporter=dot   # 24 passed
npm run typecheck:client                                                    # passed
```

## 要点/边界

- 默认灯塔：14 字符 → 3 合并 → 11 文本 token；12 输出 token；29 序列；174→246 KV；108s；手写注意力/字幕/摘要/2 张 QA 卡/补丁语义保留。
- 橘猫预设：13 字符 → 10 文本 token（N=28、KV 168→240）；12 输出 token；内置 SVG 图；自动生成字幕/注意力与单张通栏 QA 卡。
- 自定义示例（`请描述图片的主要内容` 7 token / `一只橘猫趴在窗台上。` 7 token）：N=25、KV 150→192、decode 15.25s、总时长 99.25s、字幕时间线连续、注意力每行 4–7 目标且和=1.00。
- 错误边界：空/仅空白/含空白、提问 >14 字、回答 >24 字/超 12 token 均返回中文错误；14 字无词典词提问可经 3 次补充合并得到 11 token；1 字符提问/1 字符回答可通过（N=19，KV 114→120）。
- 图片名：显式 `imageName` > 图片 `name` > 回退（lighthouse=月夜灯塔 / src=上传图片），去扩展名并截 12 字；`patchLabels` 仅 16 个非空项生效，否则回退通用 `R{r}C{c}`（lighthouse 用默认灯塔语义）。
- 测试期间修正了两处测试预期：橘猫序列 `I01` 在索引 11；用于超长回答拒绝的用例需 >24 字（21 字可经补充合并合法通过）。

## 遗留/备注

- 生成字幕/注意力是示意；所有数字与因果由测试约束。下一步 Controller。
