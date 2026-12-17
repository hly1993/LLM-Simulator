# 图形化推理动画重做（机制示意图版）· 最终收口报告（t10）

- 任务：`t10`（app-engineer，attempt 1，`attempt_id=e9e70889-28b2-4aa7-922b-a498715458e3`）
- 日期：2026-12-17（Asia/Shanghai）
- 依赖输入：t1 spec/plan/contracts、t2 共享机制框架、t3–t5 七集实现、t6 应用篇渲染、t7 集成与总览重建、t8 全量门禁与 QA、t9 独立审查（`review.md`，verdict=PASS，3 项 minor）。
- 最终结论：**PASS / 收口完成**。`review.md` 的 3 项 minor（F-01/F-02/F-03）已全部处置；最终门禁全绿（client 118 文件 / 1269 用例、server 18 文件 / 180 用例、typecheck、TEMP 重定向 build、`git diff --check`、离线总览页重建与 `qa-overview` 43/43）；7 集 + 应用篇均为机制示意图，无 blocker / major / 未决项。未 commit / 未 push。

## 1. 范围与结论

- 7 集基础概念短片：53/53/53/47/46/52/54 秒，6/6/6/5/5/6/6 镜，全部为机制示意图主体；旧四幕文字卡零残留。
- 应用篇「多模态读图」：保留 7 幕流程、月夜灯塔/橘猫窗台预设、动态编辑/本地图片上传/校验与动态时长（默认 108 秒、7 token 99.25 秒、1 token 88.75 秒；按用户确认范围不压入 45–60 秒），画面为图形优先机制示意图。
- t10 仅做收口修复：按 `review.md` F-01/F-02/F-03 修改 E03/E07 绘制与字幕节拍、补齐回归测试、修正 QA 报告事实笔误、重建离线总览页并刷新必要 QA 证据与文档哈希；未改应用篇数据管线/组件、未改受保护文件、未新增依赖。

## 2. t10 改动清单

| 文件 | 改动 | 对应 finding |
|---|---|---|
| `src/features/animation-series/mechanism/episodes/transformer.ts` | ① `output-head` 顶部 10 维向量条 `x:120→176`（center 锚定，实际跨度 82.5..269.5，落在安全区 80..1520），指向 Linear 的箭头起点 `307→286`；② `transformer-block`、`input-layer`、`layer-stack`、`overview` 按字幕边界重排关键状态节拍（见 §3.3） | F-01、F-03 |
| `src/features/animation-series/mechanism/episodes/kv-cache-generation.ts` | `first-token`、`cache-reuse`、`recompute-vs-cache`、`cache-growth` 按字幕边界重排输出 token/注意力弧线/新列/重算面板/循环回环节拍（见 §3.3） | F-03 |
| `tests/features/animationSeriesEpisodes/transformer.test.ts` | 新增 2 个用例：`output-head` 非文本绘制边界断言（解析全部 ops 坐标对照 `STAGE`，t=0/2.25/5.4/9）、`transformer-block` 两条残差旁路按字幕节拍出现（旁路 1 ≥2.4s、旁路 2 ≥5.0s） | F-01、F-03 |
| `tests/features/animationSeriesEpisodes/kv-cache-generation.test.ts` | 新增 3 个用例：`first-token` 输出「花」/预测/新列/列 5 与 6.4s 字幕边界对齐；`cache-reuse` 输出「开」/只写新列/列 6 与 6.4s 对齐；`cache-growth` 循环回环/「循环」标签在第三句字幕 6.0s 出现 | F-03 |
| `.superpowers/sdd/graphical-animation-redesign/qa-report.md` | 修正 §4 逐集目检事实笔误（E01/E04/E05/E07）；顶部加 t10 收口附注（最终重建大小/哈希与 overview 复跑）；§8 复现命令哈希说明更新 | F-02 |
| `standalone/all-animations.html` | 运行 `node scripts/build-all-animations.mjs` 重建（53 modules；424,140→424,172 字节，414.2 KiB；哈希见 §7） | F-01/F-03 同步 |
| `standalone/README.md` | §附录证据条目更新总览页最终大小/哈希（424,172 字节、`228A0813…42F6D2`） | 文档同步 |
| `.superpowers/sdd/graphical-animation-redesign/qa/qa-overview-results.json`、`qa/overview-*.png` | 在最终重建产物上复跑 `qa-overview.mjs` 刷新（43/43 通过，9 张总览截图） | 必要浏览器 QA |
| `.superpowers/sdd/graphical-animation-redesign/qa/t10/**` | 新增 14 张 E03/E07 修复后关键帧截图 + `t10-targeted-qa.json`（记录 t、幕、字幕、0 错误） | 必要浏览器 QA |
| `.superpowers/sdd/graphical-animation-redesign/final-report.md`、`task-finalize-report.md` | 本最终报告与 t10 任务报告 | t10 交付 |

未改：应用篇数据管线/控制器/组件（`scenario.ts`/`tokenize.ts`/`presets.ts`/`lighthouseAuthored.ts`/`controller.ts`/`LlmProcessAnimation.tsx`）、`appGraphRenderer.ts`/`lighthouseArt.ts`/`renderer.ts`、共享 `mechanism/{theme,kit,chrome,renderer}`、其它 5 集、UI 页面、`server/`、`shared/`、`tests/server/`、`package*.json`、配置文件、既有 spec/plan、`standalone/llm-process-animation.html`、`posters/`。

## 3. Findings 处置（`review.md` F-01/F-02/F-03）

### 3.1 F-01（minor）E03 `output-head` 顶部向量条被安全区裁剪 — 已修复

- 原因：`vectorBar({ x: 120, anchor: 'center', values: HEAD_TOP(10 维), cellW: 16, gap: 3 })` 宽度 `10×16 + 9×3 = 187`，左边界 `120 − 93.5 = 26.5 < 80`，被渲染器舞台 clip 裁掉约 3 格。
- 修复：`x` 改为 `176`（跨度 `82.5..269.5`，右边界仍留足空白）；`x→Linear` 箭头起点由 `307` 改为 `286`（指向 Linear 356 不变）；标签 `x` 仍在安全区内。
- 回归测试（先红后绿）：`transformer.test.ts` 新增 `nonTextBoundsViolations()`，解析 `moveTo/lineTo/quadraticCurveTo/bezierCurveTo/rect/fillRect/strokeRect/arc/ellipse/drawImage` 的全部变换后坐标并按 `STAGE`（80..1520 / 144..792）校验；修复前 `t=2.25/5.4/9` 失败（`output-head t=2.25` 报 35 处越界），修复后 t=0/2.25/5.4/9 全部通过。
- 浏览器证据：`qa/t10/e03-output-head-t6.5.png`、`qa/t10/e03-output-head-end.png` 确认真实 Canvas 中 10 格向量条完整显示、不再贴左缘裁切。

### 3.2 F-02（minor）QA 报告逐集目检笔误 — 已修正

`qa-report.md` §4 修正内容（产品/测试未因 F-02 改动）：

- E01：`权重粗细弧线汇入 ⊕（1.00）` → `汇入 Σ（sub mix）混合节点，逐维生成新“追′”向量并让旧向量淡出`；保留 `Σ = 1.00` 权重合计读数（与 `attention.ts` 一致）。
- E04：`BPE 合并行（小猫/道/小狗）` → `（小猫/追/小狗）`；`向量空间散点/箭头（猫/追/狗）` → `（你好/您好/猫/狗，cos 0.92/0.86/0.12）`（与 `tokens-embeddings.ts` 一致）。
- E05：`⊕/≠` → `+ 节点、=/≠ 标记`；顺序恢复弧线精确为 `左猫出弧 0.75/0.50、右猫出弧 0.18/0.22`（与 `positional-encoding.ts` 一致）。
- E07：`春风欧来 4 词元` → `春/风/吹/来 4 词元`；`Q 查询 + 三条弧线` → `首词元 Q 查询 + 4 条弧线连已缓存 4 列 + 预测花（O01）+ 写新列（列 5）`；复用幕补全 `5 条弧线复用 5 列（只写新列）+ 预测开（O02、列 6）`；`步 4 / 列 7` 精确为 `步/列读数（中段 步 4 / 列 7，终态 步 4 / 列 8）`；移除不存在的 `KV filled/total 读数` 表述（与 `kv-cache-generation.ts` 一致）。
- 顶部新增 t10 收口附注（最终重建 424,172 字节 / `228A0813…42F6D2`、overview 43/43 复跑）；§8 复现命令的期望哈希更新为 final 值并注明 t8 当时值。
- `task-qa-report.md` 经检索无这些笔误，未改；`review.md` 作为 t9 审查快照未改；t8 QA 原始截图未因 F-02 重拍。

### 3.3 F-03（minor）E03/E07 字幕与画面节拍错位 — 已修复

先补失败测试（修复前 `kv-cache-generation.test.ts` 的 first-token/cache-reuse 与 `transformer.test.ts` 的旁路节拍断言均失败），再重排动画；修复后全部通过：

**E07 first-token（字幕边界 3.4 / 6.4s）**

- 查询高亮 0.9–3.4s；注意力弧线 3.4–5.1s（原 1.6–3.55s，提前约 1.8s）；预测箭头/标签与输出「花」弹出 6.4s（原 4.2/4.6s）；新列连线 6.5s、网格列填充 6.6–8.6s、`列 4→列 5` 读数 6.55–7.1s、`新列` 标签 6.8s。
- 回归断言：6.3s 时「花」「预测」「新列」「列 5」均不可见；6.5s 时「花」「预测」可见；7.2s 时「新列」可见；7.4s 时「列 5」可见。

**E07 cache-reuse（字幕边界 3.0 / 6.4s）**

- Q 出现 3.0s（原 1.5s）、复用标签 3.1s（原 2.3s）、5 条弧线 3.0–4.7s（原 1.8–3.5s）；输出「开」弹出 6.4s（原 4.8s）、新列连线 6.4s、`只写新列` 6.4s、列填充 6.4–8.4s、`列 5→列 6` 读数 6.4–6.9s。
- 回归断言：6.3s 时「开」「只写新列」「列 6」不可见、「列 5」可见；6.5s 时「开」「只写新列」可见；6.7s 时「列 6」可见且「列 5」已消失。

**E07 节拍核对补充修复（本次审计发现 >1s 错位）**

- `recompute-vs-cache`：左侧无缓存三步 0.5/1.4/2.3s（对齐字幕 1：0–3.2s）；右侧 KV 缓存新块 3.4/4.3/5.2s、缓存格 3.2s 起（对齐字幕 2：3.2–6.4s）；`15 块`/`3 块` 合计与 `计算量` 条 6.4s 起、`×5` 8.2s（对齐字幕 3：6.4–10s）。
- `cache-growth`：循环回环 6.0–7.05s、「循环」标签 6.2s 起（对齐字幕 3：6.0–9.0s，原 0.9–2.1s 提前约 4s）。回归断言：5.5s 时「循环」不可见、6.5s 可见；`列 8` 终态 9s 可见。

**E03 transformer-block（字幕边界 2.4 / 5.0 / 7.6s）**

- 输入向量 0.1–0.8s；Attention 高亮 0.9–2.3s；主路箭头链 0.4–1.0 / 2.0–2.4 / 4.6–5.0 / 6.0–6.4 / 7.2–7.6s；Add & Norm #1 高亮 2.4–4.8s；FFN 高亮 5.0–6.4s；Add & Norm #2 高亮 6.4–7.5s；残差旁路 1 绘制 2.4–3.8s、旁路 2 绘制 5.0–6.4s，`旁路` 标签仅在各自旁路启动后出现（加 visibility guard）；输出 y 向量 7.6–8.6s；主路与两条旁路数据包 7.8–9.6s（对齐字幕 4：7.6–10s「数据包同时沿主路和旁路流动」）。原实现中 FFN/Add & Norm #2 提前约 1.6–2.6s、残差旁路提前约 4–5s。
- 回归断言：2.3s 时 lane1「旁路」不可见、2.5s 可见；4.5s 时 lane2「旁路」不可见、5.1s 可见。

**E03 节拍核对补充修复（本次审计发现 >1s 错位）**

- `input-layer`：嵌入箭头 2.4–3.5s、嵌入向量 2.5–4.2s（字幕 2：2.4–4.6s）；位置波纹 4.6–6.2s、加号节点 5.8–6.4s（字幕 3：4.6–6.6s）；结果箭头 6.6–7.7s、结果向量 6.7–8.3s、顶部上箭头 7.9–8.8s（字幕 4：6.6–9s）。原波纹 3.0–4.9s 提前约 1.6s。
- `layer-stack`：向量上升 2.6–7.2s（字幕 2 起点 2.6s，字幕 3 5.4–9s 内到达 L6）；层塔/箭头仍在字幕 1–2。
- `overview`：全链路脉冲 5.0–8.6s（字幕 3：5.0–9s，原 3.0–8.0s 提前 2s）；Linear 高亮与脉冲解耦为 2.8–4.6s（字幕 2）；概率柱 2.8–5.0s、最高标记/「猫」token/箭头 5.0s（字幕 3 起点，原 4.6–4.8s）。

**核对结论与残留**

- 已逐场景核对 E03/E07 全部 12 幕的字幕边界与关键状态切换；上述 >1s 错位全部消除，字幕边界切换与关键图形状态变化（出现/高亮/弹出/写列）对齐在约 0.0–0.2s 内；保留的亚秒级偏移（<0.7s，例如 E03 `output-head` softmax/最高标记约 0.4–0.6s、E03 `wrap-up` 与 E07 `prefill`/`wrap-up` 约 0.2–0.6s）不构成 >1s 错位。
- 其它集（E01/E02/E04/E05/E06）本次未改动，沿用 t3–t5 单集测试与 t9 独立审查（PASS）结论。
- 浏览器证据（真实字幕与画面对照，记录于 `qa/t10/t10-targeted-qa.json`）：`e03-transformer-block-t3.2/6.6/8.4.png`、`e07-first-token-t6.3/6.7.png`、`e07-cache-reuse-t6.3/6.7.png`、`e07-recompute-vs-cache-t4.9/6.7.png` 等 14 帧，`consoleErrors=0`、`runtimeExceptions=0`。

## 4. 最终门禁

| 门禁 | 命令 | 结果 |
|---|---|---|
| 客户端测试 | `npm run test:client -- --reporter=dot` | exit 0；**Test Files 118 passed / Tests 1269 passed**（较 t8 +5 用例：F-01 边界 1 + E03 节拍 1 + E07 节拍 3；已知 stderr 仅既有 `saveRoundTrip.test.tsx` act 警告） |
| 服务端测试 | `npm run test:server -- --reporter=dot` | exit 0；**18 files / 180 tests passed** |
| 类型检查 | `npm run typecheck`（client+server） | exit 0（无输出） |
| 生产构建 | `TEMP/TMP=<repo>/.tmp-finalize-build` 后 `npm run build` | exit 0；167 modules；`dist/index.html 0.68 kB`、`assets/index-BmSBuJHm.css 104.29 kB`、`assets/index-6viNLJpD.js 782.33 kB`；`.tmp-finalize-build` 已删除 |
| 空白/冲突 | `git diff --check` | exit 0，无输出 |
| 离线总览页重建 | `node scripts/build-all-animations.mjs` | exit 0；53 modules；`Built standalone\all-animations.html (414.2 KiB)`；424,172 字节；无外链 `<script src>`/`<link href>`/`@import url(`；无「30 秒」旧文案；含 `tokens-qkv`、`月夜灯塔`；哈希见 §7 |
| 总览页 file:// QA | `node .superpowers/sdd/graphical-animation-redesign/qa-tools/qa-overview.mjs`（最终产物） | **43/43 checks passed / 0 failed**；9 张 overview 截图与 `qa/qa-overview-results.json` 已刷新；0 console error/异常/外部请求/WebSocket |
| t10 定向浏览器 QA | Edge headless + CDP（Vite dev 动态导入最终 `createMechanismRenderer`） | 14 张截图（E03/E07 修复帧）；`consoleErrors=0`、`runtimeExceptions=0`；文件写入 `qa/t10/` |
| 受保护文件/依赖 | `git diff --name-only HEAD -- package.json package-lock.json standalone/llm-process-animation.html server shared tests/server docs/superpowers/specs docs/superpowers/plans` | 空；`package*.json` 无 diff（无新依赖）；既有 spec/plan 未改 |
| 残留进程/临时目录 | 端口 5197/5288/5289/5290/9411/9412/9413/9437/9438 无监听；QA CDP Edge 进程 0；`.tmp-finalize-build`/`.tmp-build`/`.tmp-review-build` 均不存在；本任务临时脚本/Edge profile 已清理 | 通过 |

## 5. AC-GFX 最终通过情况

| AC | 状态 | 最终证据 |
|---|---|---|
| AC-GFX-01（7 集 45–60s、5–6 景、非文字机制图形与时间变化、无旧模板） | 通过 | 时长 53/53/53/47/46/52/54s、景数 6/6/6/5/5/6/6；`validateMechanismEpisode` 全空（data/integration 测试）；单集测试（每景非文本 ≥20、图元 ≥3 类、25/65/终态 digest 不同、reduced 一致）；旧四幕零残留；t10 仅调整 E03/E07 节拍，结构/场景表/时长未变 |
| AC-GFX-02（机制内容完整、字幕与画面同步） | 通过（F-03 已修复） | F-03 修复后 E03/E07 字幕边界与关键图形状态对齐；回归测试 5 个新用例全绿；其它集沿用 t3–t5 测试与 t9 审查（PASS） |
| AC-GFX-03（短标签/长句进字幕摘要/安全区/无随机墙钟网络/确定性/reduced） | 通过（F-01 已修复） | `output-head` 非文本边界测试新增并通过；全量 `textPolicyViolations` 仍为空（单集/应用测试）；静态扫描零禁用 API；determinism/reduced 测试全绿 |
| AC-GFX-04（播放器语义/5–6 分幕/字幕连续/键盘/ARIA/reduced） | 通过 | 共享/播放器/UI 测试全绿（118 文件 / 1269 用例）；总览页 43/43 键盘隔离/reduced/播放暂停复跑通过；未改播放器/控制器/UI |
| AC-GFX-05（应用篇编辑/上传/预设/动态数据/7 幕/图形优先） | 通过 | 应用篇渲染器与数据管线在 t6 冻结后本次未改；`llmAnimation*`、`tests/ui/llmAnimation.test.tsx` 等全绿；t8 应用篇动态回归 85 项中相关项通过（历史证据） |
| AC-GFX-06（系列页/浮层/总览页/9 播放器/无外链/file://） | 通过 | 最终总览页重建并 `qa-overview.mjs` 43/43 复跑通过（9 播放器、时长/幕数、无旧文案、无外链/外部请求）；`standalone/README.md` 同步最终哈希；系列页/浮层源码在 t7 后未改 |
| AC-GFX-07（回归/门禁/build/QA/独立审查/收口） | 通过 | 本报告 §4 全部门禁 exit 0；`review.md` verdict=PASS；3 项 minor 已处置；报告与文档同步；无未决项 |

## 6. 7 集 + 应用篇最终核对

| 集 | 时长 | 景数 | 场景 id（契约 §5 锁定） | t10 变化 |
|---|---|---|---|---|
| E01 attention | 53s | 6 | `tokens-qkv` / `qk-scores` / `softmax-weights` / `weighted-sum` / `uniform-vs-attention` / `attention-formula` | 无（qa-report E01 笔误仅文档） |
| E02 self-attention | 53s | 6 | `full-connect` / `score-matrix` / `multi-head-split` / `head-outputs` / `parallel-relations` / `summary` | 无 |
| E03 transformer | 53s | 6 | `input-layer` / `transformer-block` / `layer-stack` / `output-head` / `overview` / `wrap-up` | F-01 向量条安全区；`transformer-block`/`input-layer`/`layer-stack`/`overview` 节拍对齐字幕 |
| E04 tokens-embeddings | 47s | 5 | `text-to-tokens` / `embedding-lookup` / `vector-space` / `sequence-matrix` / `wrap-up` | 无（qa-report E04 笔误仅文档） |
| E05 positional-encoding | 46s | 5 | `order-lost` / `position-waves` / `add-position` / `order-restored` / `wrap-up` | 无（qa-report E05 笔误仅文档） |
| E06 ffn-residual-layernorm | 52s | 6 | `enter-sublayer` / `layernorm-dist` / `ffn-expand` / `residual-merge` / `stability-compare` / `wrap-up` | 无 |
| E07 kv-cache-generation | 54s | 6 | `prefill` / `first-token` / `cache-reuse` / `recompute-vs-cache` / `cache-growth` / `wrap-up` | `first-token`/`cache-reuse`/`recompute-vs-cache`/`cache-growth` 节拍对齐字幕 |
| 应用篇 multimodal | 动态 | 7 | `input` → `tokenize` → `vision` → `fuse` → `prefill` → `decode` → `output` | 无（t6 冻结）；灯塔/橘猫 108s、自定义 7 token 99.25s、1 token 88.75s |

字幕/摘要：7 集均连续覆盖 `[0, duration]`、首尾完整、无空文本（机制数据/集成测试与各集单测）；应用篇字幕/摘要/动态数据由 t6 测试与 t8 QA 锁定。图形：t9 目检 + t10 定向 Edge 帧（E03/E07）+ t10 单集测试（结构、文字规则、安全区、确定性、reduced）共同确认无大段文字主体、无旧四幕文字卡。

## 7. 文件哈希（SHA-256）

| 文件 | 字节数 | SHA-256 |
|---|---|---|
| `standalone/all-animations.html`（最终离线总览产物） | 424,172 | `228A0813007D82C18314E22FE3415F2A9BF9F72DDD1C04922102F71E7842F6D2` |
| `src/features/animation-series/mechanism/episodes/transformer.ts` | 32,456 | `68A2D2CC22F8EB29EB5C19ED09260607F37916057C02ED2C16B92FB51FC0CA36` |
| `src/features/animation-series/mechanism/episodes/kv-cache-generation.ts` | 33,914 | `8E6C0677144B8A99FAB31AEB08D1DB8D690004402248FF6E658210B9C6B3FAE7` |
| `tests/features/animationSeriesEpisodes/transformer.test.ts` | 17,140 | `9B24F0AD54EB33623ACDFC0EAD653D7C78A86BF67DC8E1D4AA0E853B445B3E6E` |
| `tests/features/animationSeriesEpisodes/kv-cache-generation.test.ts` | 15,993 | `69DF60CA34318974C607FF002699AE1DD0725DDB05D65AA3C355149EEF003EEC` |
| `.superpowers/sdd/graphical-animation-redesign/qa-report.md` | 28,548 | `0931A3117C4088E80D8406C6C235FAF52BC60F102799F9138E7BF2839BC675A4` |
| `.superpowers/sdd/graphical-animation-redesign/qa/qa-overview-results.json` | 73,751 | `3797424DB7392DC21BE18552D2AF41C9C39534EB19F9A353834AF676D149A798` |
| `.superpowers/sdd/graphical-animation-redesign/qa/t10/t10-targeted-qa.json` | 3,980 | `AF17570BB4D05FF00F877FD3DFFB8BD5F1E5896ED983C1049519F93A28D0F2E2` |
| `README.md` | 57,595 | `E3FA4978E22E43D18CAC2D5D513FFC479643CD9D4CEA8D0DE4E90E55AA3F65CC` |
| `standalone/README.md` | 73,025 | `CE3EC1C4109F66DDB1C0303F4C9B16FFF65B90F3317FBB4B9C83B18EFBC58F2C` |
| `docs/superpowers/specs/2026-12-16-graphical-animation-redesign-design.md` | 19,646 | `1E79A8D0820AD3A988065F72682470E86D5AADB982C773ABC4D96B6C321CE80F` |
| `docs/superpowers/plans/2026-12-16-graphical-animation-redesign.md` | 52,827 | `3C86F98352B8B8B64ABFE1A850234E1B74F1DAE6F670A7E5FE67ADB927F9326B` |
| `.superpowers/sdd/graphical-animation-redesign/contracts.md` | 78,991 | `BB5B1C1BE839B654F37AB4F2BB822B01F13C1A4D5C7EE37482CF6CB93A0A9E69` |
| `.superpowers/sdd/graphical-animation-redesign/review.md` | 17,672 | `4EBC9308819A3E62B68A3BBF18AE5311A592F1CCF6D7B4AC8364E8AF2BD81DCD` |
| `src/features/llm-animation/appGraphRenderer.ts` | 66,707 | `C72AD31CB89F247FDB0E613CDD3B9936B0198F0CB00DBC9B4F134F34F753D33A` |
| `src/features/llm-animation/lighthouseArt.ts` | 17,265 | `E679D390BBA84A464100581F154FD0C29F60FFF44E0FBF55B2C373F20C60349D` |
| `src/features/llm-animation/renderer.ts` | 449 | `0951BBA1D08C00B9E58E822384F999BE813287B861500E3CDDDBFEFADDBF40B5` |
| `tests/features/animationSeriesIntegration.test.ts` | 17,599 | `CE05ABFE0727E5BAA954D1C2BF9349F976FCDFEBD2BB5192B4BD17360873B797` |

说明：`all-animations.html` 在 t8 时为 424,140 字节 / `3D2DBC089E10F4FAEF1E5D766C73C22CE2DDD56D963A8ACF6EDA9FE8831F6674`；t10 修复源码后重建为 424,172 字节 / 上表哈希。`final-report.md` 与 `task-finalize-report.md` 不自身入表。

## 8. 已知限制与范围外说明

1. **应用篇时长**：按用户确认范围保留动态时长（默认 108s、7 token 99.25s、1 token 88.75s），不压入 45–60s；本次未改其数据管线与时长公式。
2. **浏览器 QA 覆盖**：t8 的完整真实浏览器 QA（128/128 = 总览 43 + 游戏内 85，89 张截图 + 11 张拼图）在 t10 之前完成，属历史证据；t10 在其后只改了 E03/E07 的 Canvas 绘制节拍与 E03 一个向量条位置，DOM/交互/应用篇数据管线/UI 未变。t10 已在最终产物上复跑总览页 QA（43/43，刷新 overview 截图与结果），并用 Edge headless + CDP 对修复后的 E03/E07 关键帧做定向截图检查（14 帧，0 console/异常，见 `qa/t10/`）；未在 t10 重跑完整的 85 项游戏内 CDP 流程。全量单元/集成/UI 测试（118 文件 / 1269 用例）全部通过。
3. **浏览器范围**：仅 Microsoft Edge headless（Chromium）；未跑 Firefox/Safari 真机；未做 1× 全程人工实时观看（以测试 + 关键帧/定向截图为证）。
4. **历史报告哈希**：`qa-report.md` §1/§2/§8（除 t10 附注）、`task-qa-report.md`、`task-integration-report.md`、`review.md` 保留当时的 424,140 字节 / `3D2DBC08…F6674` 记录；最终产物哈希以本报告 §7 为准（`qa-report.md` 顶部已加 t10 附注与复现命令说明）。
5. **既有非阻断项**：Vite dev `/favicon.ico` 404 为 README 已记录的开发服务器噪声；`GameScreen` 阶段切换重挂载 `Workbench` 导致自动浮层再次弹出的既有行为未改；`posters/` 为本轮前已存在的未跟踪目录，未改动；`.superpowers/` 按 `.gitignore` 不进入 git 状态。
6. **未决事项**：无（`review.md` 无 blocker/major，3 项 minor 全部处置；全部门禁通过）。

## 9. 清理与交付状态

- 未 commit / 未 push；工作树保留 t1–t10 的预期改动（产品/测试/文档/总览产物），无越界改写受保护文件。
- 本任务后台进程与临时产物：Vite dev（5288/5289/5290）已停止；QA CDP Edge 进程 0；`edge-t6-*`/`edge-t10-*` 临时 profile 与临时脚本已删除；`.tmp-finalize-build`、`.tmp-build`、`.tmp-review-build` 不存在。
- 持久交付物：最终总览页 `standalone/all-animations.html`、源码/测试修复、`qa-report.md`（F-02 修正）、`qa/qa-overview-results.json` + overview 截图（最终产物复跑）、`qa/t10/*`（14 帧 + JSON）、`final-report.md`、`task-finalize-report.md`。

## 10. 证据索引

- 设计规格：`docs/superpowers/specs/2026-12-16-graphical-animation-redesign-design.md`
- 实施计划：`docs/superpowers/plans/2026-12-16-graphical-animation-redesign.md`
- 跨流契约：`.superpowers/sdd/graphical-animation-redesign/contracts.md`
- 任务报告：`task-spec-report.md`、`task-kit-report.md`、`task-episodes-a-report.md`、`task-episodes-b-report.md`、`task-episodes-c-report.md`、`task-app-report.md`、`task-integration-report.md`、`task-qa-report.md`、`task-finalize-report.md`（本报告）
- 独立审查：`review.md`（PASS，F-01/F-02/F-03）
- QA 报告与结果：`qa-report.md`、`qa/qa-results.json`（t8 历史合并）、`qa/qa-overview-results.json`（t10 最终产物复跑 43/43）、`qa/t10/t10-targeted-qa.json` 与 `qa/t10/*.png`
- 最终收口：本文件 `final-report.md`
