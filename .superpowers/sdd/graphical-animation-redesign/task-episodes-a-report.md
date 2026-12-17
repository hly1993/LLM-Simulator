# t3 任务报告：重做 E01 注意力、E02 自注意力多头、E05 位置编码图形动画

- 任务：t3（episode-author-a），attempt 1 / `7185728b-e3b4-4c9a-99d3-a486600ecae6`
- 依赖：t1 契约（`.superpowers/sdd/graphical-animation-redesign/contracts.md`）、t2 机制框架与图形原语（`task-kit-report.md`）
- 结论：E01/E02/E05 三集机制场景数据与专属绘制模块已整文件替换，三集单测已重写为机制断言；t3 定向命令、全部 7 集单测与 `npm run typecheck:client` 均通过；`git diff --check` 无输出。未 commit / 未 push。
- 跨流提醒：`tests/ui/conceptEpisodePlayer.test.tsx`（t2 归属）第 607–609 行硬编码“首景 10s，字幕分界 5.0s”并断言 5.1s 时字幕为 `captions[1]`；真实 E01 字幕分界为 1.8/4.2/6.8s，5.1s 落在 `captions[2]`，该共享测试失败。详见 §5。

## 1. 改动文件（仅本任务归属 6 个 + 本报告）

- 修改（整文件替换 t2 骨架）：`src/features/animation-series/mechanism/episodes/attention.ts`
- 修改（整文件替换 t2 骨架）：`src/features/animation-series/mechanism/episodes/self-attention.ts`
- 修改（整文件替换 t2 骨架）：`src/features/animation-series/mechanism/episodes/positional-encoding.ts`
- 重写：`tests/features/animationSeriesEpisodes/attention.test.ts`
- 重写：`tests/features/animationSeriesEpisodes/self-attention.test.ts`
- 重写：`tests/features/animationSeriesEpisodes/positional-encoding.test.ts`
- 新增报告：`.superpowers/sdd/graphical-animation-redesign/task-episodes-a-report.md`

未改共享类型/时间线/渲染器/播放器/UI/其它剧集/受保护文件；三模块只 import `../../types`（类型）与 `../kit`；无 `Math.random`/`Date.now`/`new Date(`/`performance.now`/网络/存储/定时器/rAF；无旧四幕模板标记、无占位标记（静态 grep 命中 0，测试断言 0）。

## 2. E01 attention（6 镜 · 53s）

元数据沿用旧值（order 1 / id `attention` / title `注意力机制：模型如何“看重点”` 等，duration=53）。

| # | id/visual | title | short | 时长 | 机制图与时间节拍 | 终态关键短标签 |
|---|---|---|---|---|---|---|
| 1 | `tokens-qkv` | 词元与 Q/K/V | 词元 | 10 | 猫/追/狗 三块 → 每块向上伸出 Q/K/V 三组色条（琥珀/青/绿）；token 0.1–1.5 出现，Q 1.6–4.0、K 4.0–6.6、V 6.6–8.9 逐格点亮 | `Q` `K` `V` `猫` `追` `狗`（另 T01–T03、标题短标 `词元 → Q · K · V`） |
| 2 | `qk-scores` | Q 与 K 打分 | 打分 | 9 | 左侧追的 Q 向量（8 格）；中间三行 K 被扫描光束依次扫过（1.0–2.4 / 2.6–4.0 / 4.2–5.6）；右侧三格分数带（histogram）依次落分 2.1/0.7/1.4；底部追→猫/追/狗弧线与自环 5.4s 起按权重 0.57/0.14/0.29 生长 | `Q` `K` `Q·K` `2.1` `0.7` `1.4` `0.57` `0.14` `0.29` `猫` `追` `狗` |
| 3 | `softmax-weights` | softmax 权重 | 权重 | 10 | 3×3 热力分数矩阵（行=猫/追/狗）；选中追行高亮 → 脉冲流向权重区；softmax 药丸 + 归一化曲线生长；权重三格 0.57/0.14/0.29 逐列显现；堆叠条生长 + `Σ = 1.00`；7.0s 后其余两行各短暂高亮再回到追行 | `softmax` `3×3` `Σ = 1.00` `0.57` `0.14` `0.29` `猫` `追` `狗` |
| 4 | `weighted-sum` | V 的加权汇合 | 汇合 | 9 | 猫/追/狗 三组 V 条；三条以权重为粗细的弧线（0.57/0.14/0.29）汇入 `Σ`/`mix` 混合节点；2.4–5.6s 三个 V 脉冲沿各自弧线流入；5.6s 起逐维生成新 `追′` 向量，旧追 token/V 条 6.8–8.6s 淡出 | `V` `0.57` `0.14` `0.29` `Σ` `mix` `追′` `猫` `追` `狗` |
| 5 | `uniform-vs-attention` | 平均 vs 重点 | 对比 | 8 | 左右并排小面板：左“均匀”= 等粗中性弧线 + 低对比灰向量 + 灰色模糊叠层；右“注意力”= 粗细不一琥珀弧线 + 6 色高对比向量逐格生长；6.0s 起右面板亮框；下方只留 `均匀` / `注意力` | `均匀` `注意力` `V′` `猫` `追` `狗` |
| 6 | `attention-formula` | 动作公式 | 公式 | 7 | 三个图形积木 `QKᵀ`→`softmax`→`×V` 依次点亮（0.5–1.8 / 1.8–3.4 / 3.4–5.0）；Q/K 脉冲入 QKᵀ、积木间脉冲、V 脉冲入 ×V、输出脉冲到输出向量；输出向量逐格生长；5.0s 起收束外框 | `QKᵀ` `softmax` `×V` `Q` `K` `V` `输出` |

字幕与摘要：每景 2–4 条连续覆盖 `[0,duration]`，切换点对齐画面节拍；全集覆盖 Q/K/V、点积、softmax、权重、加权求和、均匀/平均、注意力、矩阵、1.00；句级解释只在 captions/summary，画布仅短标签/数字/符号（`Q·K`、`Σ = 1.00` 为同义短标）。

## 3. E02 self-attention（6 镜 · 53s）

元数据沿用旧值（order 2 / id `self-attention` / duration=53）。

| # | id/visual | title | short | 时长 | 机制图与时间节拍 | 终态关键短标签 |
|---|---|---|---|---|---|---|
| 1 | `full-connect` | 全连接 | 全连接 | 9 | 猫/追/狗/在/跑 五块一行；每个词元向其余四词元发出弧线（左→右向上弧、右→左向下弧，各 20 条），并带虚线自环；按源词 0.8s 起逐组出现；4.2–8.2s 逐源扫亮（高亮弧线加粗发光 + 词元外框） | `自注意力` `猫` `追` `狗` `在` `跑` |
| 2 | `score-matrix` | 矩阵 | 矩阵 | 9 | 左侧 5×5 注意力热力矩阵逐行显现（行/列标签为五个词元）；右侧五个词元 + 小弧线网络；2.4s 起矩阵逐行高亮（每 1.3s 换行），对应词元发出的弧线同步加粗/发光，其余弧线淡化 | `5×5` `猫` `追` `狗` `在` `跑` |
| 3 | `multi-head-split` | 拆分多头 | 分头 | 10 | 顶部 5×5 矩阵 → 三条分流箭头 → 三个并排 head 面板（`head 1/2/3`，琥珀/青/绿）；各头 5 词元 + 不同模式弧线（head 1 相邻词、head 2 动作搭配、head 3 远距离）；2.4/3.6/4.8s 起三头弧线依次生长；6.4–9.5s 依次高亮各头面板 | `5×5` `head 1` `head 2` `head 3` `猫` `追` `狗` `在` `跑` |
| 4 | `head-outputs` | 每头的输出 | 合并 | 9 | 左侧三组输出向量条（`head 1/2/3`）并排生长 → 箭头汇入 `concat` 节点 → 三色 4 格组拼成 12 格长向量（`3d`）→ `投影` 节点（活跃 5.2–6.4s）→ 6 格输出向量（`d`）逐格生长 + 7.4s 起输出亮框 | `head 1` `head 2` `head 3` `concat` `3d` `d` `投影` `输出` |
| 5 | `parallel-relations` | 并行看关系 | 并行 | 9 | 同一句五词元上方同时生长三色三层弧线网络（bow 随 head 抬高）；顶部 `head 1/2/3` 图例药丸；0–2.8s 高亮 head 1、2.8–5.0s head 2、5.0–7.2s head 3（非当前头淡化变细）；7.2–8.2s 词元更新为带彩色描边 + 上下文小向量条的彩色块 | `head 1` `head 2` `head 3` `猫` `追` `狗` `在` `跑` |
| 6 | `summary` | 小结 | 小结 | 7 | 词元序列 + 三组并行小弧线；右侧三头输出向量条 → 三条箭头汇入 `concat` 节点（3.4–4.6s 活跃）→ 12 格合并向量（`上下文`）逐格生长；6.0s 起收束外框 | `concat` `上下文` `head 1` `head 2` `head 3` `猫` `追` `狗` `在` `跑` |

字幕与摘要：覆盖自注意力、全连接、5×5 分数矩阵、head 1/2/3、多头、concat、投影、并行、拼接、维度 d、上下文、Q/K/V；句级解释只在 captions/summary。

## 4. E05 positional-encoding（5 镜 · 46s）

元数据沿用旧值（order 5 / id `positional-encoding` / duration=46）。

| # | id/visual | title | short | 时长 | 机制图与时间节拍 | 终态关键短标签 |
|---|---|---|---|---|---|---|
| 1 | `order-lost` | 顺序丢失 | 失序 | 9 | 左 `[猫][追][狗]`、右 `[狗][追][猫]`；两侧各三条注意力弧线（按位置同权 0.6/0.35/0.5，标注权重）完全一致；左侧 4.2–6.1s、右侧 4.9–6.8s 依次飞入底部虚线「无序词袋」容器（交错槽位，标签 6.5s 后淡入），弧线 4.2–5.1s 淡出，避免飞行路径交叉重叠 | `无序词袋` `猫` `追` `狗` |
| 2 | `position-waves` | 位置波 | 位置波 | 10 | 位置 `0/1/2/3` 四条不同频率（1/2/3/4 周期）正弦波逐条从左展开；2.8–5.8s 虚线采样游标扫过，四条 8 格位置向量条随游标同步逐格显现；右侧相位圆盘（圆/刻度/十字轴/旋转指针 + sin/cos 投影虚线）随 t 旋转（角度 -π/2 + 0.7t） | `0` `1` `2` `3` `sin` `cos` `相位` `位置` |
| 3 | `add-position` | 加到词元上 | 相加 | 10 | 两行同一个「猫」：位置 0 与位置 2。每行：token + 位置徽章 → 嵌入向量条（紫）+ 位置向量条（绿）→ `+` 节点 → 逐格相加：灰底结果条上逐格盖上彩色格（灰→彩）；行 A 输入 0.2–1.0/相加 1.2–3.0；行 B 输入 2.8–3.8/相加 3.8–5.6；6.0s 起显示 `=`（嵌入列）与 `≠`（结果列）并有对比格扫描高亮 | `猫` `嵌入` `位置` `+` `相加` `=` `≠` `0` `2` |
| 4 | `order-restored` | 顺序恢复 | 恢复 | 10 | 左右两个句面板；各 6 条带权重数字的有向弧线（含 `猫` 的弧线在 3.2–4.6s 加粗发光，猫 token 亮框）；左句 猫→追 0.75 / 猫→狗 0.50，右句（猫在后）猫→追 0.22 / 猫→狗 0.18，位置徽章 0/1/2；4.6s 起三词元箭头汇入 `Σ`，5.0s 起输出向量逐格生长（左琥珀、右青，数值差异）；7.0s 起面板间 `≠` 出现 | `猫` `追` `狗` `0` `1` `2` `Σ` `输出` `≠`（含 12 个权重数字如 0.75/0.22） |
| 5 | `wrap-up` | 收束 | 收束 | 7 | 左面板：猫 token + 正弦波盒（`sin`）→ `+` 节点 → 6 格彩色有序向量（`有序`）；右两个位置块面板（`0` 与 `2`）：猫 token + 不同频率位置波 → 彩色位置结果向量逐格生长；5.0s 起面板间 `≠`；RoPE 仅在字幕短提 | `猫` `sin` `+` `有序` `0` `2` `≠` |

字幕与摘要：覆盖位置编码、顺序、无序词袋、正弦、位置波、相位、sin/cos、嵌入、相加、位置向量、恢复、分叉、RoPE/旋转位置编码；画布不出现 RoPE 长文案。

## 5. 测试与验证结果

### 5.1 t3 契约命令（全部通过）

```powershell
npx vitest run tests/features/animationSeriesEpisodes/attention.test.ts tests/features/animationSeriesEpisodes/self-attention.test.ts tests/features/animationSeriesEpisodes/positional-encoding.test.ts --reporter=dot
# Test Files 3 passed (3) / Tests 41 passed (41)，退出码 0

npx vitest run tests/features/animationSeriesEpisodes/attention.test.ts tests/features/animationSeriesEpisodes/self-attention.test.ts tests/features/animationSeriesEpisodes/positional-encoding.test.ts tests/features/animationSeriesData.test.ts --reporter=dot
# Test Files 4 passed (4) / Tests 52 passed (52)，退出码 0

npx vitest run tests/features/animationSeriesEpisodes --reporter=dot
# Test Files 7 passed (7) / Tests 157 passed (157)，退出码 0（含 t4/t5 两集）

npm run typecheck:client
# tsc -p tsconfig.json --noEmit 退出码 0（零报错）
```

### 5.2 单集测试覆盖（三文件结构一致，契约 §6.2 全项）

1. 元数据逐项锁定、duration=53/53/46、`SERIES_EPISODES[order-1] === episode`、旧 shim 指向新模块。
2. 场景表 `[id,title,short,duration,visual]` 逐项锁定；`validateMechanismEpisode` 返回 `[]`；`buildConceptTimeline` 总时长与两次构建深相等、number 1..N。
3. 每景 2–4 条字幕连续覆盖、摘要非空；全集核心术语覆盖（E01 12 项、E02 17 项、E05 15 项）与逐景术语覆盖；无占位文本。
4. 逐景 `probeSceneDraw` 在 `t=0`、`0.25d`、`0.65d`、`d`、`reduced d`：
   - `textPolicyViolations` 为空、无 `…`、全部在安全区；`summary` 不整句上画布、任一 caption 不等于任一画布文本；
   - 三处采样 `nonTextDigest` 两两不同（`new Set(...).size === 3`），且 `0.25d ≠ d`；
   - 终态与 reduced 终态非文本操作 ≥20 条且 ≥3 类；
   - 终态与 reduced 终态包含逐景必读短标签；全集终态额外聚合断言关键短标；
   - 同输入二次绘制 `texts/textRecords/nonTextOps` 深相等（终态与 0.65d）。
5. 静态扫描：`forbiddenApiViolations` 为空；无 `占位/待绘制/TODO/FIXME`；无旧四幕类型/常量/`script:`/独立词 hook/breakdown/contrast/takeaway；import 仅 `../../types`、`../kit`（或 `../theme`），不 import 剧集。
6. 搜索：每集全部既有 keywords 经 `filterSeriesEpisodes` 均命中本集 id。

### 5.3 布局自检（临时脚本，已删除）

用 `probeSceneDraw` 在 `0.25d/0.65d/d` 对三集全部 17 景做文本包围盒两两重叠检查与矩形/路径控制点越界检查：初查发现两处问题并已修复——(a) E02 `full-connect` 下弧控制点 y 达 820（超出舞台，已收 bow 使控制点 ≤788、曲线顶点 ≤711）；(b) E05 `order-lost` 两侧 token 同时飞行在 x≈680/845 处交叉重叠（改为左右分批飞入 + 弧线更快淡出 + 袋标签 6.5s 后淡入）。修复后全部采样无文本重叠、无非文本操作越出 `[80,1520]×[144,792]`。

### 5.4 共享/全量测试（信息性，非 t3 独占验证）

```powershell
npx vitest run tests/features/animationSeriesEpisodes/... tests/features/animationSeriesData.test.ts tests/features/animationSeriesSearch.test.ts tests/features/mechanismKit.test.ts tests/features/mechanismRenderer.test.ts tests/features/conceptController.test.ts tests/ui/conceptEpisodePlayer.test.tsx --reporter=dot
# 9 files: 8 passed / 1 failed（仅 tests/ui/conceptEpisodePlayer.test.tsx 的“父组件重渲染保护 aria-live”用例）

npm run test:client -- --reporter=dot
# Test Files 3 failed | 114 passed (117)；Tests 10 failed | 1247 passed (1257)
# 失败文件：tests/ui/conceptEpisodePlayer.test.tsx（见下）；tests/ui/GameAnimationModal.test.tsx、tests/ui/llmAnimationScreen.test.tsx（t7 待迁移旧 scene id `hook`/30 秒断言）
```

**跨流 finding（t3 不可改共享测试）**：`tests/ui/conceptEpisodePlayer.test.tsx` 第 606–609 行注释“首景 10s，字幕分界 5.0s”，推进 52 帧（约 5.1s）后断言字幕等于 `timeline.scenes[0]!.captions[1]?.text`。该断言依赖 t2 骨架 E01 首景的 2 条占位字幕（0–5 / 5–10）；真实 E01 首景 4 条字幕分界为 0/1.8/4.2/6.8/10，5.1s 应显示 `captions[2]`。建议归属方（t2/t7）把该断言改为数据驱动（如用 `conceptCaptionAt(scene0, 5.1)` 或按 `captions.find(c => 5.1 >= c.from && 5.1 < c.to)` 取期望文本），即可恢复全绿且不削弱 aria-live 保护语义；不建议为了旧占位分界破坏 E01 字幕节拍。

## 6. 自检与交接

- 工作范围：只改 §1 列出的 6 个归属文件 + 本报告；未改共享框架/播放器/UI/其它剧集/受保护文件；未改 `standalone/` 等并行工作树文件；未 commit / 未 push。
- 静态扫描：三模块无禁止 API、无占位/旧模板标记；`git diff --check` 无输出。
- 已知待办（非 t3 范围）：`conceptEpisodePlayer.test.tsx` 字幕分界断言数据驱动化（见 §5.4）；t7 迁移 `llmAnimationScreen`/`GameAnimationModal` 旧 id 与 30 秒断言；t8 浏览器 QA 逐帧目检（尤其 E02 `full-connect` 20 条弧线 + 5 环、E05 `position-waves` 波形/相位盘与 `order-lost` 飞入动画）。
