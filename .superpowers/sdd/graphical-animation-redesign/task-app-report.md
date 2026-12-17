# t6 任务报告：应用篇多模态动画图形化改版（保留动态编辑/上传）

- 任务：t6（app-engineer），attempt 1（`bfddb363-8373-4c01-a885-3629a761586d`）
- 依赖：t1 契约（`.superpowers/sdd/graphical-animation-redesign/contracts.md`，尤其 §7）、t2 共享机制原语（`src/features/animation-series/mechanism/{theme,kit}.ts`、`tests/helpers/{canvasMock,mechanismProbe}.ts`）
- 结论：应用篇渲染视觉已整体重做为机制示意图，7 幕保持既有顺序/语义与动态数据驱动；应用篇数据管线、控制器、组件、共享/剧集/UI 页均未改动。t6 指定验证 5 文件 92 用例全绿，`npm run typecheck:client` 退出码 0，另以真实 Edge headless + Vite 渲染核心帧自检 0 报错。未 commit / 未 push。

## 1. 改动清单（仅 t6 归属文件）

### 新建
- `src/features/llm-animation/appGraphRenderer.ts`（严格 TS，无 `@ts-nocheck`）：
  - 导出契约接口 `AppRenderFrameOptions`、`AppGraphRenderer`、`createAppGraphRenderer(data)`；`drawFrame` + `makeLighthouseArtCanvas`。
  - 只读复用 `../animation-series/mechanism/kit`（`COLORS/STAGE/drawLabel/panel/block/tokenChip/vectorBar/cacheGrid/arc/ring/flowArrow/pulse/codeLabel/...`），只从 `./types` 引入类型、从 `./lighthouseArt` 引入灯塔插画；不 import 剧集/播放器/系列类型。
  - 应用自身 chrome（深空网格背景、非 reduced 扫描线、眉题/标题/`SCENE NN / 07`/徽标/底栏进度/声明/键位提示、开始时暂停提示）保持原视觉语义；`t` 钳制 `[0, duration]`，`ctx.save/restore` 平衡，确定性绘制。
- `src/features/llm-animation/lighthouseArt.ts`（严格 TS）：从旧 renderer 抽取的确定性程序化「月夜灯塔」640×360 插画（固定种子几何、无随机/墙钟/网络）；`makeLighthouseArtCanvas` 在 `document`/`getContext` 不可用或抛错时返回 `null`。
- `tests/features/llmAnimationAppGraphics.test.ts`（新建）：转发层等价、5 组数据（灯塔/橘猫/自定义短文案/单 token 边界/标点与超长标签边界）的数据驱动读数、文字规则、图形/时间变化、reduced 终态一致性、确定性、静态扫描。

### 修改
- `src/features/llm-animation/renderer.ts`：整文件重写为严格 TS 兼容转发层（约 10 行），删除旧 133KB `@ts-nocheck` 文字卡/旧场景绘制实现；保留原导出名：
  `RenderFrameOptions` / `AnimationRenderer` / `createAnimationRenderer`（转发到 `appGraphRenderer`）。`LlmProcessAnimation.tsx` 零改动可用。
- `tests/features/llmAnimationRenderer.test.ts`：重写为机制图形断言（7 幕关键时间点不抛错、短标签/动态读数、文字规则与安全区、无旧长句/旧数字、reduced 终态、暂停提示显式出现、`artCanvas=null`、确定性、静态扫描与转发层）。

### 未改动（受保护/范围外）
- `src/features/llm-animation/{types,scenario,tokenize,presets,lighthouseAuthored,controller,LlmProcessAnimation}.ts(x)` 未改；
- `src/features/animation-series/**`、`tests/helpers/**`、`src/ui/**`、`src/styles/**`、`standalone/**`、配置与依赖均未改；无新依赖。

## 2. 7 幕图形清单（contracts §7.3）

| 幕 | 机制图形（画布主体） | 动态数据驱动点 | 关键短标签/读数 |
|---|---|---|---|
| 01 input | 左侧文本面板：提问字符块逐字出现 + 计数；右侧图片框：`artCanvas` 擦除显影（无图/未就绪时占位网格 + `图像占位`）+ 4×4 patch 网格与 P 编号、循环高亮与语义短标签；文字/图像两条折线箭头 + 流动脉冲汇入中央胶囊 | `promptChars` 字符与数量；`meta.imageName`；`patches` id/short；`artCanvas` 是否有值 | `TEXT`、`字符 N`、`图像 · {name}`、`P01..P16`、`P{nn} {short}`、`TEXT + IMAGE` |
| 02 tokenize | 字符块行 → 按 `textTokens.merge/chars` 高亮并合并（连接箭头）→ token 块逐块落位（T 编号 + 文本）；底部三统计块 + 箭头 | `promptChars`、`textTokens.text/id/merge/chars`、合并次数与 token 数 | 右上步骤标签（`原始字符`/`合并 #m 「x」+「y」`/`合并 #m 完成`/`无需合并`/`token 落位`/`分词完成`，均 ≤20 code point）、`字符 N`、`合并 N`、`token N`、`T01…` |
| 03 vision | 4×4 patch 从 `artCanvas` 行优先切片（P 编号）；扫描高亮 + 语义短标签；`ViT` → `投影` 积木与箭头；右侧 4×4 图像 token 卡片（I 编号 + 迷你向量条），编码阶段 patch 高亮/token 卡片高亮 + 数据脉冲沿路径流动；`16 图像 token` 计数 | `patches`、`imageTokens`、`artCanvas`、patch `short`（超长按 14 code point 省略、不产生 `…`） | `PATCH 4×4`、`P01..P16`、`P{nn} {short}`、`ViT`、`投影`、`图像编码`、`I01..I16`、`16 图像 token` |
| 04 fuse | 序列轨道 + 空槽占位；`S01`/文本 token/`I01..I16`/`S02` 按顺序自上方/下方飞入同一行（模板灰/文本紫/图像绿）；每个 token 下方 4 格嵌入向量条随节拍显现；顶部计数式 + 底部分类图例 | `sequence`、`templateTokens`/`textTokens`/`imageTokens` 数量与 token 类型 | `2 + k + 16 = n`、`模板 2`、`文本 k`、`图像 16`、`= n`、`嵌入向量`、全部 token id |
| 05 prefill | 顶部输入序列条（按 token 类型着色）；6 层并行通道（L1–L6）内含每 token 色条与逐层推进；波前按 `prefill.waveStart/layerSpan/waveSpan` 扫过层带；右侧 `cacheGrid` 6×n KV 网格逐层/逐列填满（`fillOrder:'row'`，高亮当前层，列按 token 类型着色）；并行/串行对比块；缓存提示 | `prefill.layers/tokens/kvCells/waveStart/layerSpan/waveSpan`；`sequence` 列着色 | `输入序列`、`并行 · 1 次前向`、`{n} tokens`、`KV Cache`、`6 层 × n = kvCells 格`、`KV filled / kvCells`（t=5.5 灯塔为 `KV 73 / 174`）、`并行 1 次`、`串行 n 次`、`已缓存 · 解码复用`、`L1..L6` |
| 06 decode | 缓存输入条（n token 色块 + 编号）；输出行按 `generated` 增长（`O·01…` 令牌块，当前步待定槽虚线/实线预告）；注意力走廊：每步查询→目标弧线（线宽映射权重，目标为查询自身时 `ring`）与权重短数字；查询/预测双块 + 箭头；步骤进度条；右侧 `cacheGrid` 6×(n+m) 网格每步新增一列（`newCol` 高亮，列按输入/输出着色） | `decode.steps/start/stepSpan/subBeats/terminalFrom/kvAfterPrefill/kvPerStep/kvFinal`；`attention[step].query/targets`；`outputTokens`；`sequence` | `输入 · n tokens`、`输出 generated / m`、`输入 S02`/`输入 O·0k「字」`、`预测待定`/`预测中`/`预测 O·0k「字」`、`步 k / m`、`KV after+k*per / final`、`每步 +6 格`、`解码完成`、权重短数（如 `.42`/`.24`）、`KV Cache`、`6 层 × (n+m) token` |
| 07 output | 输出 token 块依次组装成回答行（sub 为 `O·01…`）+ 下方分段拼接条；Q/A 图形流：每张 `qa` 卡含 `问` 徽标 + 提问 token 块、分隔线、`答` 徽标 + `qa.tokens` 对应输出 token 块（2 张卡并排；>2 卡 2 列紧凑布局）；底部 4 个复盘流程块 + 箭头 | `outputTokens`、`qa`（question/answer/tokens；多卡问题按 token 序列匹配切片）、`prefill.tokens`、`decode`、`kvFinal` | `输出 token`、`m token`、`O·01…`、`问`、`答`、`输入 n token`、`预填充 ×1`、`解码 ×m`、`KV final`、`复盘` |

## 3. 文字规则 / 无旧文字卡证据

- 所有动态字符串（提问字符、token 文本、输出 token、patch short、图片名、qatoken）统一经 `shortLabel()`：单行化、映射 `。！？；` 为 ASCII 符号、`…` 替换、按 code point 硬截断（不追加省略号）；所有文本用 `drawLabel`/原语标签绘制，字号 ≥16，超宽先缩字号（最小 16）。
- `textPolicyViolations`（允许应用固定 chrome 文案）在 5 组数据 × 7 幕 × 0.25/0.65/1.0 采样中全部为空；画布文本无 `…`，无 `。！？；\n\r`；`scene.summary`/`captions` 与完整问答句不进入画布（`appGraphRenderer.ts` 不引用 `captions`/`summary`）。
- `showPauseHint` 仅显式要求时绘制文本 `已暂停在起点 · 按空格或点击「播放」开始`；reduced 静帧不绘制暂停提示，且 7 幕 reduced 终态文本序列与普通终态逐项相等、图形完整（含 decode 的 `解码完成` / `KV final / final`）。
- 静态扫描（`forbiddenApiViolations`）：`appGraphRenderer.ts`、`renderer.ts`、`lighthouseArt.ts` 无 `Math.random/Date.now/new Date(/performance.now/fetch/XMLHttpRequest/localStorage/sessionStorage/setTimeout/setInterval/rAF/WebSocket`，无 `@ts-nocheck/@ts-ignore`；旧长句（`BPE 合并`、`一次请求`、`回答（逐 token 增长）`、`KV Cache · 键值缓存` 等）零残留。
- 同输入重复绘制 `texts/__textRecords/__nonTextOps` 深相等；不同数据（灯塔 vs 橘猫）文本与非文本摘要不同；7 幕终态非文本操作 ≥20 条且 ≥3 类，0.25d 与终态 nonTextDigest 不同（画面随时间变化）。

## 4. 应用篇时长未变声明（contracts §7.4）

- 未改 `scenario.ts`/`lighthouseAuthored.ts`/`controller.ts`/UI 的时长与节拍：`FIXED_DURATIONS`（10/14/16/12/18/14s）、`DECODE_START=1.5`、`DECODE_STEP_SPAN=1.75`、`DECODE_HOLD=1.5`、`decode.duration = 1.5 + m×1.75 + 1.5`、`terminalFrom` 与 7 幕顺序均保持原值。
- 验证值：月夜灯塔 108s（12 步）、橘猫窗台 108s（12 步）、自定义短文案 99.25s（7 步，KV 150→192）、单 token 边界 88.75s（1 步，KV 114→120，decode 幕 4.75s）。未将应用篇压缩到 45–60s；若用户后续要求压缩，按契约 §7.4 先回报 Captain。

## 5. 验证命令与结果

### 5.1 t6 指定测试 — 通过
```powershell
npx vitest run tests/features/llmAnimationRenderer.test.ts tests/features/llmAnimationAppGraphics.test.ts tests/features/llmAnimationScenario.test.ts tests/features/llmAnimationController.test.ts tests/ui/llmAnimation.test.tsx --reporter=dot
```
结果：`Test Files 5 passed (5)`、`Tests 92 passed (92)`，退出码 0。

覆盖要点：
- `llmAnimationRenderer.test.ts`：7 幕关键帧不抛错与文字规则；逐幕机制/短标签/动态读数（含 prefill t=5.5 `KV 73 / 174`、decode step2 权重 `.42/.24/.14/.12/.08` 与 `KV 180 / 246`、terminal `KV 246 / 246`、`输入 O·11「夜海」`、`预测 O·12「.」`）；自定义/橘猫/1-token 边界与旧数字残留检查；`artCanvas=null` 占位降级与灯塔画布 640×360；reduced 终态文本一致；暂停提示仅显式请求；确定性；chrome 文案；静态扫描与转发层。
- `llmAnimationAppGraphics.test.ts`：`createAnimationRenderer === createAppGraphRenderer` 与输出一致；5 组数据逐幕终态动态读数（字符/合并/token/序列计数/图像 token/KV/步数/权重/输出 token/QA 答案 token/复盘块）；回答长度动态影响步数/KV/总时长；5 组数据 × 7 幕 × 3 采样文字规则；超长 patch/图片名/标点边界；7 幕图形量与时间变化；reduced 终态一致；确定性；静态扫描。
- `llmAnimationScenario.test.ts`、`llmAnimationController.test.ts`、`tests/ui/llmAnimation.test.tsx` 原样通过（数据管线/控制器/组件行为未变）。

### 5.2 类型检查 — 通过
```powershell
npm run typecheck:client
```
结果：`tsc -p tsconfig.json --noEmit` 退出码 0（无输出）。

### 5.3 真实浏览器渲染自检（辅助证据，临时文件已清理）
- 使用 `npx vite --port 5288` + Edge headless CDP，在真实 Canvas 2D 中动态加载 `appGraphRenderer.ts`/`scenario.ts`/`presets.ts`，用灯塔预设绘制 7 幕共 16 帧（中间态与终态，含 reduced 终态）并逐帧截图目检：真实字体下 token 编号/标签不溢出、不截断、无重叠错位；KV 网格/层带/弧线/问答流/复盘块与设计一致；`Runtime.exceptionThrown` 与 `console.error` 均为 0。临时脚本与截图已删除，未写入仓库、未 commit。

### 5.4 仓库自检
- `git diff --check`：无输出，退出码 0。
- 本任务改动文件：
  - `M src/features/llm-animation/renderer.ts`
  - `?? src/features/llm-animation/appGraphRenderer.ts`
  - `?? src/features/llm-animation/lighthouseArt.ts`
  - `M tests/features/llmAnimationRenderer.test.ts`
  - `?? tests/features/llmAnimationAppGraphics.test.ts`
  - `?? .superpowers/sdd/graphical-animation-redesign/task-app-report.md`（本文件）
- 未改受保护数据管线/组件/共享/剧集/UI/总览/配置/依赖，未 commit/push。

### 5.5 范围外观察（供 Captain 知悉）
- 全量 `npm run test:client -- --reporter=dot`（信息性）：`114 passed / 3 failed files`（`10 failed / 1247 passed`）。失败文件均非 t6 文件：
  1. `tests/ui/llmAnimationScreen.test.tsx`、`tests/ui/GameAnimationModal.test.tsx`：t7 独占迁移（旧 `data-scene-id="hook"` / `30 秒` 等断言），符合并行期预期；
  2. `tests/ui/conceptEpisodePlayer.test.tsx`：1 个用例（`父组件重渲染且动画状态已推进时不改写字幕（保护 aria-live）`）失败，单独复跑亦失败；该文件属共享播放器/t2 范围而非 t6，本任务未改动共享层，留待对应负责人确认。
- 应用篇自身相关测试（`llmAnimation*` 与 `tests/ui/llmAnimation.test.tsx`）全部通过。

## 6. 交接 / 未决

- 无 t6 未决项；应用篇新渲染器已就绪，`renderer.ts` 转发层保持旧导入兼容。
- t7：UI/系列页/浮层/总览页与旧 UI 测试迁移不受本次改动影响；应用篇动态编辑/上传/预设继续走原组件与数据管线。
- t8：浏览器 QA 应用篇时建议重点核对：7 幕图形主体（本报告 §2）、动态编辑/上传/预设后 token/序列/KV/步数/输出/Q&A 短标签变化、reduced 终态、暂停提示与 chrome 固定文案、`artCanvas=null` 占位。
- t9：可对照 contracts §7.3/§7.5 与本报告 §2–§5 复核。
