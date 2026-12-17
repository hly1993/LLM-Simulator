# Task 3 报告：渲染器迁移 + 动态布局参数化

- 执行人：Captain（inline）
- 日期：2026-12-16
- 结论：完成；`tests/features/llmAnimationRenderer.test.ts` 7/7 通过（jsdom + Canvas mock 冒烟）；`renderer.ts` 为 `@ts-nocheck` 迁移边界，导出接口显式类型化。

## 交付

- `src/features/llm-animation/renderer.ts`（~3189 行）：由 `standalone/llm-process-animation.html` 的 `[B][C][D]`（含 `drawBackground/drawStageChrome/drawPauseHint`）迁移并包入 `createAnimationRenderer(data)` 工厂。
  - 导出 `createAnimationRenderer(data)` → `{ drawFrame(ctx, options), makeLighthouseArtCanvas() }`；`options = { sceneId, sceneIndex, t, reduced, artCanvas, showPauseHint? }`。
  - 数据从闭包 `DATA`、`TOKENS`、`SEQ_TOKENS` 读取；同一源码可服务任意编译后的 `AnimationData`（组件每次场景变化创建/复用对应 renderer）。
  - 静态文本仍保留在 `drawLighthouse` 及少量通用界面文案（如“一次请求 · 文字 + 图像 → 模型”）；与 token 数/内容相关的画布文案已参数化。
- 提取脚本：`.superpowers/sdd/llm-animation-game-integration/tools/extract-renderer.mjs`（可复现迁移；后续修改在 `renderer.ts` 进行）。
- 冒烟测试：`tests/features/llmAnimationRenderer.test.ts` + `tests/helpers/canvasMock.ts`（MockContext2D 记录 fillText/measureText/gradient 等 API）。

## 动态化改动明细

- **01 input**：提示词改为 `DATA.promptChars` 逐字绘制；字符/token 计数动态；图片分支支持 `lighthouse`（原 `drawLighthouse` 分段显影）与 `src`（用 `env.artCanvas` 做从左到右扫描显影；加载中显示“图片加载中…”+测光格线；无 artCanvas 不抛错）；角标/下方说明按 `imageKind + imageName` 生成。
- **02 tokenize**：字符行按实际字符数居中（≤14，`charX0` 动态）；token 行按实际 token 数居中；`s02StepLabel` 动态生成 0–3 次合并的步骤标签、完成标签与汇总标签（3 次合并默认场景与 v1 关键文案一致）；底部统计条数字取自 `promptChars.length / S02_MERGES.length / textTokens.length`。
- **03 vision**：保持 16 patch 网格与缩略图（来自 `env.artCanvas`）；`DATA.patches` 语义标签沿用；`art` 缺失时以占位色块替代 `drawImage`（不抛错）。
- **04 fuse**：N 个序列槽在 1106? → x∈[106,1494] 跨度按 `w=44,gap=4` 居中（N=29 时 slotX=106）；来源 chip、飞行数组（`S01` + k 个文本 + 16 图像 + `S02`）、位置号、分组括线、嵌入条、等式、副行全部由 `TEXT_COUNT/TOKEN_COUNT` 驱动；N=29/k=11 与 v1 坐标一致。
- **05 prefill**：顶部输入条/并行通道在固定跨度 [88,1012] 内按 N 自适应步距（N=29 时 pitch=32 与原一致）；高亮框改为最后位置；KV 网格 6 行 × N 列，列宽 6–16px、整体居中（N=29 时 11px/距 13px 与原一致）；填充公式 `3+i+j/N`、`filledCount`、标题/读数/图例副读/对比条（N 圆点、M 段）全部动态；默认 N=29 在 t=5.5 仍为 `KV 73 / 174`。
- **06 decode**：`inPitch = 1092/(N-1)`（N=29 时 39）；`termFrom` 取 `DATA.decode.terminalFrom`；`getDecodeFrame` 终态 query 兼容 M=1；输入/输出循环与计数、箱 A/B 终态动态（M=1 时箱 A 回退 `S02 <|assistant|>`）；进度条 M 段；右面板 `解码完成 · M 步串行`、KV 读数以 `kvAfterPrefill/kvPerStep/kvFinal` 计算；查询环与弧线起点使用 `TOKEN_COUNT`；其余注意力走廊/权重标签逻辑沿用。
- **07 output**：重写 `renderOutput`：按安全宽度 1260 自适应字号（46→28）与 ID 字号（12–18）；token 间距随字号缩放；转换标签动态；下划线由 `DATA.qa` 的 token 集合推导范围；问答卡支持 2 张 600 宽（默认/authored）或 1 张 1260 通栏（自定义），问题/回答/token 行均 `fittedSize` 防溢出；统计块与流程链数字动态（如 25 tokens / 7 步 / 192 格 KV）；默认文案与 v1 一致。
- **chrome / pause hint**：`drawStageChrome` 使用数据中的 subtitle/disclaimer 与场景时长进度；`drawPauseHint` 从壳层迁入工厂，仅在 `showPauseHint` 时绘制。
- 保留 `S01/S02/S03/S04/S05/S06` 等原常量，新增 `TEXT_COUNT/OUTPUT_COUNT/TOKEN_COUNT/KV_AFTER/KV_FINAL`；`renderer.ts` 不引用 `Math.random/Date.now/new Date`。

## 验证

```powershell
npx vitest run tests/features/llmAnimationRenderer.test.ts --reporter=dot   # 7 passed
```

- 默认灯塔：7 幕边界/中段不抛错；含 v1 关键文案（BPE 合并、14→3→11、KV 174/174、29 tokens、12 步、12→17→1 句、QA 卡、P09 语义）；t=5.5 读数为 `KV 73 / 174`。
- 自定义（7 token 回答）：`文本 token · 7 个`、`10 字符 → 3 次合并 → 7 个文本 token`、`7 文本`、`25 tokens`、`KV 150 / 150`、`输出（已生成 7 / 7）`、`解码完成 · 7 步串行`、`7 个 token → 10 个字符 → 1 句回答`、`192 格 KV`、`输出 7 tokens · 10 字`、单张通栏 QA 卡；无 `KV 174/174`、`12 个 token → 17 个字符`、`月夜灯塔`、`11 个文本 token` 残留。
- 橘猫预设：`10 个文本`、`28 tokens`、`KV 168/168`、`240 格 KV`、10 token 的 QA 卡、`图像 · 窗台上的橘猫`；无灯塔残留。
- 边界：src 图片 `artCanvas=null` 不抛错；12 字符无词典提问 + 12 token 回答；1 字符/1 token（N=19、KV 114→120、M=1 终态）不抛错。
- 说明：mock 宽度为粗略估算；真实字体/布局/画布色彩留待 Task 6 浏览器截图验收。

## 遗留

- `renderer.ts` 保留 `@ts-nocheck`（迁移边界）；动态坐标在真实 1600×900 画布的观感（尤其自定义多 token/长文本）需浏览器 QA 验证，可能微调字号/间距。
- `drawLighthouse` 等程序化插画部分仍为 v1 原样。
