# t5 任务报告：重做 E04 词元与嵌入、E07 KV Cache 与自回归生成图形动画

- 任务：t5（episode-author-c），attempt 1（attempt_id `646aaad5-4880-485c-931c-4053365c23c0`）
- 依赖：t1 契约 `.superpowers/sdd/graphical-animation-redesign/contracts.md`、t2 原语 `mechanism/{theme,kit,renderer}.ts` 与测试基建 `tests/helpers/{canvasMock,mechanismProbe}.ts`
- 结论：E04（5 镜 47s）与 E07（6 镜 54s）机制场景数据、专属绘制模块与单集测试全部完成；两集单测 23 用例、t5 指定验证 3 文件 34 用例、7 集单测 7 文件 157 用例全绿；两集模块严格 tsc 退出 0；`npm run typecheck:client` 中 t5 文件 0 报错（仅剩并行进行中的 t6 文件报错）。未 commit / 未 push。

## 1. 改动清单（仅本任务归属文件）

| 文件 | 变更 |
|---|---|
| `src/features/animation-series/mechanism/episodes/tokens-embeddings.ts` | 整文件替换 t2 占位骨架：5 景最终机制实现 + 最终 captions/summary；元数据沿用旧值，duration=47；仅 import `../../types`（类型）与 `../kit`；仅默认导出 `episode` |
| `src/features/animation-series/mechanism/episodes/kv-cache-generation.ts` | 整文件替换 t2 占位骨架：6 景最终机制实现 + 最终 captions/summary；元数据沿用旧值，duration=54；import 同上 |
| `tests/features/animationSeriesEpisodes/tokens-embeddings.test.ts` | 重写旧四幕测试为机制断言（11 用例） |
| `tests/features/animationSeriesEpisodes/kv-cache-generation.test.ts` | 重写旧四幕测试为机制断言（12 用例） |
| `.superpowers/sdd/graphical-animation-redesign/task-episodes-c-report.md` | 本报告 |

未修改共享框架/UI/其它剧集/应用篇/受保护文件；旧 `episodes/<id>.ts` 一行 shim 保持不变并由单测断言 `shim === 新模块默认导出`；无新依赖。

## 2. E04 `tokens-embeddings`（5 镜 · 47s）

锁定场景表（与契约 §5 逐项一致，`visual === id`）：`text-to-tokens` 10s / `embedding-lookup` 10s / `vector-space` 10s / `sequence-matrix` 9s / `wrap-up` 8s。

| # | 场景 | 画布机制与随时间变化 | 节拍与字幕边界 | 终态关键短标签/符号 |
|---|---|---|---|---|
| 1 | `text-to-tokens` | 5 个字符块「小 猫 追 小 狗」从左到右出现；琥珀框高亮「小 猫」→ 合并为词元块「小猫」并标 `T01`；「追」单独映射 `T02`；「小 狗」→「小狗」`T03`；右侧 `BPE` 面板逐行出现（token → ID → `合并 1`/`单字`/`合并 2`），末尾三组 token 块与面板行同步高亮 | 字符 0.15–1.6s；合并 1 高亮 1.35–2.95s / T01 2.0s；T02 3.0s；合并 2 高亮 3.35–4.95s / T03 4.0s；面板行 2.4/3.25/4.1s；高亮 5.7–7.45s。字幕 0–2.8 / 2.8–5.6 / 5.6–10 | `字符`、`BPE`、`词表 ID`、`合并 1`、`合并 2`、`单字`、`小猫`、`追`、`小狗`、`T01`、`T02`、`T03` |
| 2 | `embedding-lookup` | 8×10 嵌入表（T01–T08 × d1–d10）热力网格；按编号高亮行并留下描边，整行向量条从表格行「飞出/缩小」到右侧槽位 `小猫/追/小狗`，逐格展开为彩色向量条；重复 2–3 个 token，右侧显示 `向量` 与 `d_model = 10` | 表 0.15–0.75s 显现；抽取 3 次起点 0.9 / 3.4 / 6.0s（每次 2.2s：行高亮→飞行条→槽位条 reveal）；字幕 0–3.4 / 3.4–6.0 / 6.0–10 与后两次抽取起点对齐 | `嵌入表`、`向量`、`d_model = 10`、`d1`…`d10`、`T01`–`T08`、`小猫`、`追`、`小狗` |
| 3 | `vector-space` | 二维向量空间面板（网格/坐标轴/原点射线）中 4 个词元点从远处滑入：`你好` 与 `您好` 靠近并连线，`猫` 与 `狗` 靠近连线；两簇各画虚线簇圈；`您好`—`猫` 间画虚线距离线；右侧 `cos` 读数从 0.00 计数到 `0.92`/`0.86`/`0.12` 并有对应长度条 | 点出现 0.2–0.65s；你好/您好移动 0.8–3.4s；连线 3.4–4.0s、读数 3.4–4.3s；猫/狗移动 4.2–6.6s；连线 6.6–7.2s、读数 6.6–7.4s；跨簇线 6.9–7.6s、读数 7.0–7.8s；簇圈 7.0/7.1s 起。字幕 0–3.4 / 3.4–7.0 / 7.0–10 | `向量空间`、`x1`、`x2`、`你好`、`您好`、`猫`、`狗`、`近`×2、`远`、`cos`、`相似度`、`你好·您好`、`猫·狗`、`你好·猫`、`0.92`、`0.86`、`0.12` |
| 4 | `sequence-matrix` | 左侧 3 个 token 块（`小猫 T01` / `追 T02` / `小狗 T03`）各经箭头对应右侧 3×10 序列矩阵（列 d1–d10）逐行显现；高亮第 4 列（d4）并在右侧垂直抽出该列 3 个坐标（`T01/T02/T03` 行向量栈），箭头指向 `同一个坐标` 与 `d4`；顶部维度箭头 + `d_model = 10` | 行显现 0.6–3.6s（块/箭头 0.4+/0.6+ 约每 0.95s 一行）；高亮与右面板 3.8s；抽出箭头 3.9–4.7s；竖栈 4.2–5.35s；`d4` 5.2s；维度箭头 5.7–6.2s + 标签 5.8s。字幕 0–3.8 / 3.8–6.0 / 6.0–9 | `序列矩阵`、`T01`、`T02`、`T03`、`d1`…`d10`、`d_model = 10`、`同一个坐标`、`d4`、`小猫`、`追`、`小狗` |
| 5 | `wrap-up` | 四阶段图形链路：`文字` 词元块 → `ID` 编号块 → `向量` 彩色向量条（逐行 reveal）→ 3×8 `序列矩阵`（逐行 reveal）；阶段间箭头流动 + 脉冲；`d_model` 标注在向量列下方；末尾按阶段窗口依次琥珀描边收束 | 文字 0.1s；箭头1 0.9–1.5s / ID 1.3s；箭头2 2.0–2.7s / 向量 2.4–4.0s；箭头3 4.0–4.7s / 矩阵 4.6–6.1s；收束高亮 6.2–7.7s。字幕 0–2.8 / 2.8–5.4 / 5.4–8 | `文字`、`ID`、`向量`、`序列矩阵`、`d_model`、`T01`、`T02`、`T03`、`小猫`、`追`、`小狗` |

- 字幕/摘要核心术语（全集均出现，大小写不敏感）：`分词`、`BPE`、`词元`、`词表`、`编号`、`ID`、`嵌入表`、`查表`、`向量`、`d_model`、`向量空间`、`相似度`、`聚类`、`序列矩阵`、`维度`。
- 选用的示意 token：第 1/2/4/5 景用「小猫 / 追 / 小狗」→ `T01/T02/T03`；第 3 景按契约示例用 `你好`、`您好`、`猫`、`狗`。所有画布文本为短标签/数字/符号（≤20 code point、无 `。！？；`、无 `…`），句级解释仅在 captions/summary。

## 3. E07 `kv-cache-generation`（6 镜 · 54s）

锁定场景表：`prefill` 9s / `first-token` 10s / `cache-reuse` 10s / `recompute-vs-cache` 10s / `cache-growth` 9s / `wrap-up` 6s。

| # | 场景 | 画布机制与随时间变化 | 节拍与字幕边界 | 终态关键短标签/符号 |
|---|---|---|---|---|
| 1 | `prefill` | 提示词 4 个 token 块 `春 风 吹 来`（`P1`–`P4`）一行排开；4 条箭头同时下行进入 `并行计算 / 预填充` 积木块；右侧总线分 6 层分支（L1–L6 行中心）并行指向 KV 网格；KV 6×8 网格（列标签 春 风 吹 来 O1–O4）逐列填充 4 列，写列高亮 + 层行扫描，读数 `列 0→4` | token 0.1–0.5s；并行下行 0.6–1.3s；块 1.0s；总线/分支 1.3–2.4s；网格填充 2.5–6.1s；字幕 0–2.5 / 2.5–6.1 / 6.1–9 与填充起止对齐 | `KV`、`列 4`、`并行计算`、`预填充`、`P1`–`P4`、`春 风 吹 来`、`O1`–`O4`、`L1`–`L6` |
| 2 | `first-token` | 已缓存提示词块变灰固定；序列末尾弹出 `Q / 查询`；4 条不同粗细注意力弧线从 Q 连向已缓存 4 列顶部；下行 `预测` 箭头 → 输出词元块 `花 / O01` 弹出；虚线箭头从输出块连向 KV 新列，第 5 列填充并高亮 `新列`，读数 `列 4→列 5` | prompt 0.1–0.35s；Q 0.7s；弧线 1.6–3.95s（约每 0.35s 一条）；预测箭头 4.2–4.7s；`花` 4.6–5.1s；新列写入 6.3–8.3s（虚线 5.8–6.5s、`新列`/读数 6.4s）。字幕 0–3.4 / 3.4–6.4 / 6.4–10 | `KV`、`Q`、`查询`、`预测`、`花`、`O01`、`列 5`、`新列`、`春 风 吹 来`、`O1`–`O4`、`L1`–`L6` |
| 3 | `cache-reuse` | 提示词 4 块灰化固定；底部输出行 `输出` 有 `花 / O01`，输出块经虚线折线“回填”到序列末尾成为 `花 / O01` 输入块；序列末尾 `Q / 复用`；5 条注意力弧线连向已缓存 5 列并标 `复用`；`预测` 产出 `开 / O02` 使输出行增长；虚线箭头指向新列，第 6 列填充并标 `只写新列`，读数 `步 2`、`列 5→列 6` | 输入回填 0.8–1.5s、`花` 1.0s；Q 1.5s；弧线 1.8–3.5s；`开` 4.8–5.3s；新列写入 6.0–8.0s（虚线 5.4–6.1s、读数 5.9–6.5s）。字幕 0–3.0 / 3.0–6.4 / 6.4–10 | `KV`、`Q`、`复用`、`步 2`、`列 6`、`只写新列`、`输入`、`输出`、`花`、`开`、`O01`、`O02`、`L1`–`L6` |
| 4 | `recompute-vs-cache` | 左右对比面板：左 `无缓存 / 每步重算`，步 1–3 分别重算 4/5/6 个红色计算块（整段历史反复点亮）；右 `KV 缓存 / 只算新的`，每步同样历史长度但旧列暗淡固定、仅最后 1 个琥珀新块点亮；下方 `合计 15 块` vs `3 块`，底部 `计算量` 对比条（长/短）随进度生长并弹出 `×5` | 面板 0.1s；行标题 0.45–0.65s；步起点 0.9 / 2.05 / 3.2s（逐块点亮）；合计 4.2s；对比条 6.4–8.4s；`×5` 8.2–8.6s。字幕 0–3.2 / 3.2–6.4 / 6.4–10 | `无缓存`、`有缓存`、`KV 缓存`、`每步重算`、`只算新的`、`步 1`–`步 3`、`合计`、`15 块`、`3 块`、`计算量`、`×5` |
| 5 | `cache-growth` | 顶部 token 串从提示词 4 块增长到 8 块（`花 开 满 园` 带 `O01`–`O04` 逐个出现）；每步从新输出块发出注意力弧线连向当时全部已缓存列（4→5→6→7 条，粗细/弓高不同），最后一步弧线保留；KV 8 列网格逐列填满（4→8 列），新列高亮；左侧大读数 `步 1→4`、`列 4→8`；右侧 `循环` 双弧箭头 | 步起点 0.6 / 2.15 / 3.7 / 5.25s；每步：弧线 0.05–0.5s、输出块 0.35s、写列 0.65–1.35s；循环箭头 0.9–2.1s + `循环` 1.2s。字幕 0–3.0 / 3.0–6.0 / 6.0–9 | `KV`、`列 8`、`步 4`、`循环`、`O01`–`O04`、`花 开 满 园`、`春 风 吹 来`、`O1`–`O4`、`L1`–`L6` |
| 6 | `wrap-up` | 中央 6×8 KV 网格填满（新列高亮）；虚线圆角循环轨道 + 四段循环箭头（上→右→下→左）依次画出包围网格；左侧 `预填充 / 并行` 与 `解码 / 逐词` 积木块经箭头接入循环；右侧 `输出` 行 `花 开 满 园`（`O01`–`O04`）由循环箭头引出，下方读数 `步 4`、`列 8`；顶部 `KV` | 轨道 0.35s；网格填充 0.25–1.75s；循环箭头 1.2–2.65s；积木块 0.1/0.35s；输出块 1.4–2.7s；读数 2.6/2.9s；后续保持。字幕 0–2.0 / 2.0–4.0 / 4.0–6.0 | `KV`、`预填充`、`并行`、`解码`、`逐词`、`输出`、`步 4`、`列 8`、`花 开 满 园`、`O01`–`O04`、`O1`–`O4`、`L1`–`L6` |

- 全集画布符号/短标签要求：`KV`、`L1`…`L6`、`O01`、`O02`、列/步数字读数（`列 4/5/6/8`、`步 2/4`）、`×`（`×5`）。
- 字幕/摘要核心术语（全集均出现，大小写不敏感）：`预填充`、`并行`、`KV`、`缓存`、`自回归`、`逐词`、`解码`、`Key`、`Value`、`复用`、`只写新列`、`重算`、`增长`、`循环`、`注意力`、`词元`、`生成`、`token`。
- 示意语料：提示词 `春 风 吹 来`，逐词生成 `花 开 满 园`（`O01`–`O04`），KV 网格 6 层（`L1`–`L6`）× 8 列；所有 `cacheGrid` 均来自共享原语，填充进度、`newCol`、行列标签均由时间与数据确定。

## 4. 确定性、reduced 与文本规则实现说明

- **无随机/墙钟/网络/存储**：两模块静态扫描 `forbiddenApiViolations(source)` 为空（含 rAF 禁止）；嵌入表/矩阵示例数值由纯函数 `seededMatrix(rows, cols, seed)` 用 `Math.sin` 确定性生成（E04），E07 网格由 `cacheGrid` 填充计数驱动。
- **reduced**：两集 `drawScene` 在 `reduced=true` 终态不隐藏任何机制图形或短标签，装饰仅由确定性时间函数驱动且终态定型；单测断言 `reduced` 终态 `texts` 与 `nonTextOps` 与普通终态逐项相等。
- **时间变化**：每景在 `0.25*duration`、`0.65*duration`、`duration` 三处采样的 `nonTextDigest` 两两不同（单测显式断言）；`t=0` 绘制不抛错且文字合规。
- **文字规则**：所有文本经 `drawLabel`/`codeLabel`/原语标签绘制，单条 ≤20 code point、无 `。！？；\n`、无 `…`、字号 ≥16、锚点与整体宽度均在安全区 `[80,1520]×[144,792]`；字幕/摘要整句不出现在画布（单测逐景断言）。
- **静态约束**：两模块仅 import `../../types`（类型）与 `../kit`；只含 `export default episode;`；不含 `占位`/`待绘制`/`TODO`/`@ts-nocheck`/旧四幕标记/旧 `script:` 字段/对其它剧集的 import。

## 5. 测试覆盖与验证结果

### 5.1 单集测试（`tests/features/animationSeriesEpisodes/{tokens-embeddings,kv-cache-generation}.test.ts`）

每集测试覆盖契约 §6.2 全部 6 项：

1. 元数据逐项锁定（沿用旧值，仅时长 47/54），`SERIES_EPISODES[order-1]` 与旧路径 shim 指向同一对象；
2. 场景表 `[id,title,short,duration,visual]` 逐项锁定、`validateMechanismEpisode` 返回 `[]`、`buildConceptTimeline` 总时长 47/54、`number=1..N`、两次构建深相等；
3. 每景字幕连续覆盖 `[0,duration]`、摘要非空、全集术语覆盖、分景术语归属（分词/BPE、嵌入表/查表/d_model、向量空间/相似度/聚类、序列矩阵/维度；预填充并行、首 token/注意力/新列、复用/只写新列/输出行、重算/15 块/3 块、增长/循环/注意力弧线、收束/生成循环）；
4. 逐景 `probeSceneDraw`：`0.25d`/`0.65d`/`d` 与 `reduced=true` 终态、`t=0`；`textPolicyViolations` 为空、无 `…`、无字幕/摘要整句；终态非文本操作 ≥20 且 ≥3 类图元；每景关键短标签集合全部出现；三处 `nonTextDigest` 两两不同；`reduced` 终态与普通终态一致；同输入二次绘制 `texts`/`textRecords`/`nonTextOps` 深相等；全集终态符号/编号集合检查；
5. 源码静态扫描（禁止 API、占位/旧四幕标记、import 白名单、仅默认导出、`drawScene` 与 id 存在）；
6. 搜索兼容：`filterSeriesEpisodes` 对两集既有关键词全部命中。

### 5.2 命令与结果

```powershell
# t5 指定验证（Step 3）
npx vitest run tests/features/animationSeriesEpisodes/tokens-embeddings.test.ts tests/features/animationSeriesEpisodes/kv-cache-generation.test.ts tests/features/animationSeriesData.test.ts --reporter=dot
# → Test Files 3 passed (3) / Tests 34 passed (34)，退出码 0

# 加共享渲染器整帧测试（7 集每幕终态 chrome/文本/安全区/无字幕进画布）
npx vitest run tests/features/animationSeriesEpisodes/tokens-embeddings.test.ts tests/features/animationSeriesEpisodes/kv-cache-generation.test.ts tests/features/mechanismRenderer.test.ts tests/features/animationSeriesData.test.ts --reporter=dot
# → Test Files 4 passed (4) / Tests 47 passed (47)，退出码 0

# 全部 7 集单集测试（并行作者完成后复核）
npx vitest run tests/features/animationSeriesEpisodes --reporter=dot
# → Test Files 7 passed (7) / Tests 157 passed (157)，退出码 0

# 本任务两模块严格 TypeScript 独立检查（与 tsconfig 相同的 strict/noUncheckedIndexedAccess/noUnusedLocals/noFallthroughCasesInSwitch）
npx tsc --noEmit --strict --target ES2020 --module ESNext --moduleResolution bundler --lib ES2022,DOM,DOM.Iterable --skipLibCheck --noUncheckedIndexedAccess --noUnusedLocals --noUnusedParameters --noFallthroughCasesInSwitch src/features/animation-series/mechanism/episodes/tokens-embeddings.ts src/features/animation-series/mechanism/episodes/kv-cache-generation.ts
# → 退出码 0

# 全量客户端类型检查（并行期）
npm run typecheck:client
# → t5 归属文件命中 0 条错误；剩余报错仅来自并行进行中的 t6 文件：
#   src/features/llm-animation/renderer.ts（暂时找不到 ./appGraphRenderer）
#   tests/features/llmAnimationAppGraphics.test.ts（同上）
#   t3/t4 完成后其旧单集测试类型错误已清零；t6 完成后 typecheck:client 将恢复通过

# 空白/补丁自检
git diff --check -- src/features/animation-series/mechanism/episodes/tokens-embeddings.ts src/features/animation-series/mechanism/episodes/kv-cache-generation.ts tests/features/animationSeriesEpisodes/tokens-embeddings.test.ts tests/features/animationSeriesEpisodes/kv-cache-generation.test.ts
# → 无输出，退出码 0
```

### 5.3 边界与状态

- 仅修改 4 个归属文件并新增本报告；未 commit / 未 push。
- 未改 `mechanism/{theme,kit,chrome,renderer}.ts`、`types.ts`、`timeline.ts`、控制器/播放器、UI、`episodes/index.ts`、其它剧集、应用篇、共享测试与测试基建。
- 并行期说明：`npm run typecheck:client` 的剩余失败属于 t6 进行中文件；t5 文件自身在完整 `typecheck:client` 输出中为 0 命中（由命令过滤确认），并由独立严格 tsc 退出 0 佐证。无待决事项。
