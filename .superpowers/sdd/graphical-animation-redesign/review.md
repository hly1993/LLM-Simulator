# 图形化推理动画重做（机制示意图版）· 独立审查报告（t9）

- 任务：`t9`（独立审查；attempt 1，`attempt_id=a1ea7f83-9c1a-4af2-b013-ee5b4b6de791`）
- 审查者：`reviewer`（未参与 t1–t8 的任何实现、测试或 QA 工作）
- 审查日期：2026-12-17
- 审查依据：`docs/superpowers/specs/2026-12-16-graphical-animation-redesign-design.md`（AC-GFX-01..07）、`docs/superpowers/plans/2026-12-16-graphical-animation-redesign.md`、`.superpowers/sdd/graphical-animation-redesign/contracts.md`
- 结论：**PASS**。7 集概念短片与应用篇均为机制示意图主体、45–60s/5–6 景约定与动态应用篇约定满足；无 blocker / major finding；3 项 minor finding 建议 t10 收口（均不阻断验收）。
- 审查写入范围：仅本文件 `review.md`；未改产品/测试/QA/文档，未 commit/push。

## 1. 独立复跑与证据

| 验证项 | 命令/方式 | 结果 |
|---|---|---|
| 全量客户端测试 | `npm run test:client -- --reporter=dot` | exit 0；**118 文件 / 1264 用例全部通过**（stderr 仅有既有 `saveRoundTrip.test.tsx` 的 SpeakEngineEditor `act(...)` 警告，无失败） |
| 动画定向测试 | `npx vitest run tests/features/animationSeriesEpisodes tests/features/animationSeriesData.test.ts tests/features/animationSeriesIntegration.test.ts tests/features/llmAnimationAppGraphics.test.ts tests/features/llmAnimationRenderer.test.ts tests/features/conceptController.test.ts tests/features/mechanismKit.test.ts tests/features/mechanismRenderer.test.ts tests/ui/conceptEpisodePlayer.test.tsx tests/ui/llmAnimationScreen.test.tsx tests/ui/GameAnimationModal.test.tsx tests/ui/gameAnimationOverlay.test.tsx --reporter=dot` | exit 0；**18 文件 / 336 用例全部通过** |
| 服务端测试 | `npm run test:server -- --reporter=dot` | exit 0；**18 文件 / 180 用例全部通过** |
| 类型检查 | `npm run typecheck`（client + server） | exit 0 |
| 生产构建 | `TEMP/TMP=<repo>/.tmp-review-build` 后 `npm run build` | exit 0；167 modules，产物 `dist/index.html`、CSS 104.29 kB、JS 782.30 kB；临时目录已删除。首次把 TEMP 指向系统临时目录时 esbuild 删除临时文件被系统拒绝（环境权限，非仓库问题）；重定向到工作区后通过 |
| 空白/冲突检查 | `git diff --check` | 无输出 |
| 受保护文件/依赖 | `git diff --name-only HEAD`、`git status --short`、`git diff -- package.json package-lock.json` | 仅约定归属文件被修改/新增；`package*.json` 无 diff（无新依赖）；`server/`、`shared/`、既有 spec/plan、`standalone/llm-process-animation.html`、应用篇数据管线/组件、游戏其它系统均未改 |
| 总览页产物 | 文件哈希/大小/静态检查 | `standalone/all-animations.html` = 424,140 bytes（414.2 KiB），SHA-256 `3D2DBC089E10F4FAEF1E5D766C73C22CE2DDD56D963A8ACF6EDA9FE8831F6674`，与 t8 报告一致；无 `<script src>`、`<link href>`、`@import url(` |
| 总览页独立浏览器检查 | Edge headless `--dump-dom file:///.../standalone/all-animations.html`（临时 profile，已清理） | 渲染后 DOM 中 `data-testid="llm-anim"` = **9**（7 概念 + 2 应用预设），页面渲染文本无「30 秒」，含「46–54 秒 · 5–6 幕」 |
| QA 结果与截图 | 读取 `qa/qa-results.json`、`qa/qa-overview-results.json`、`qa/qa-game-results.json`；目检 7 张逐集拼图 + 应用篇 2 张拼图 + 总览/系列/浮层/1024 拼图 + 多张原图 | totals: checks 128 / passed 128 / failed 0；overview 43/43、game 85/85；逐节目检确认机制图为主体 |

说明：未重跑 t8 的 6–8 分钟完整 CDP 游戏流程（避免改写 `.superpowers/.../qa/**` 产物）；但独立复跑了全部门禁与定向测试，独立以 Edge 打开离线总览页核对播放器数量，并逐张检查了 QA 截图与逐集拼图。

## 2. AC-GFX 核对

| AC | 结论 | 证据/核对 |
|---|---|---|
| AC-GFX-01：7 集 45–60s、5–6 景、每景非文字机制图形与时间变化、无旧模板 | 通过 | 实际 `duration`：53/53/53/47/46/52/54s；场景数 6/6/6/5/5/6/6；`validateMechanismEpisode` 全空；每景测试断言非文本操作 ≥20、图元类别 ≥3、0.25/0.65/终态 digest 两两不同、reduced 终态可用；旧 `episodes/*.ts` 均为一行 shim，旧四幕类型/常量/模板全仓扫描 0 残留（仅 `timeline.ts` 的校验拒绝清单保留旧 id 字符串） |
| AC-GFX-02：机制内容正确完整、字幕/摘要覆盖并与画面同步 | 通过（有 minor 时序问题 F-03） | 逐集核对源码、字幕/摘要与截图，见 §3；核心术语/关键短标签全部出现在每集测试与终态画布；字幕连续覆盖、每景 2–4 条、摘要完整；字幕与图形总体按场景节拍同步，E07 两处输出 token 出现早于对应字幕约 1.6–1.8s（F-03） |
| AC-GFX-03：画布短标签/数字/符号；长句只入字幕/摘要；安全区；无随机/墙钟/网络；确定性与 reduced | 通过（图形越界 minor F-01） | `textPolicyViolations` 在 7 集全部场景/应用 5 数据集 7 幕 × 3 采样均为空；无 `…`、无句级标点、字号 ≥16、文本锚点及宽度均在安全区；画布不含任何 caption/summary；源码扫描 animation-series 与 llm-animation 新渲染层无 Math.random/Date.now/fetch/存储/定时器/rAF（控制器与播放器既有 rAF 除外）；重复绘制文本/记录/非文本 ops 深相等；reduced 终态与普通终态文本一致且非文本操作完整。发现 E03 output-head 顶部向量条越出左安全区（F-01，图形级） |
| AC-GFX-04：播放器控制/分幕/速度/重播/键盘/ARIA/焦点；5–6 景；字幕连续 | 通过 | `ConceptEpisodePlayer` 按 `timeline.scenes` 渲染 5–6 个 tab、`aria-current=step`、计数/标题/画布 aria-label 同步；`conceptController` 既有 rAF 语义保留；336 定向用例覆盖键盘、焦点隔离、速度、重播、跨幕、reduced opt-in、aria-live MutationObserver 保护（数据驱动断言，未削弱）；QA 85 项游戏内检查通过 |
| AC-GFX-05：应用篇编辑/上传/预设/动态数据/7 幕/图形优先 | 通过 | `scenario.ts`/`tokenize.ts`/`presets.ts`/`controller.ts`/`LlmProcessAnimation.tsx` 无改动；`renderer.ts` 为 10 行兼容转发，`appGraphRenderer.ts` 严格 TS；7 幕顺序 `input→tokenize→vision→fuse→prefill→decode→output`；动态时长保留：灯塔 108s、自定义 7 token 99.25s、单 token 88.75s，KV 174/246、132/138 等随数据变化；QA 覆盖编辑器校验、非图片/超大图拒绝、合法上传、预设切换、取消、单 token；截图为图形化 7 幕 |
| AC-GFX-06：系列页/浮层/总览页更新；9 播放器；无外链/无网络/`file://` | 通过 | `LlmAnimationScreen` 目录与详情使用 `episode.duration`/`scenes.length`；`GameAnimationModal` 未改但经 QA 验证真实 6/6/6/5/5/6/6 幕与时长；总览页 7 集 + 2 应用预设 = 9 播放器，源码数据推导时长/幕数，离线 HTML 哈希与 t8 报告一致；独立 Edge `file://` 渲染 9 个播放器；QA 43/43 覆盖全部播放/暂停、键盘隔离、reduced、1024 布局、0 外链/0 外部请求/0 console error |
| AC-GFX-07：回归、测试/typecheck/build、自动浮层/无障碍/reduced、新测试与浏览器 QA、独立审查 | 通过 | 门禁见 §1；QA 128/128；既有 `llmAnimation`、`GameAnimationModal`、`gameAnimationOverlay`、搜索、存档等测试全套通过；自动浮层在 QA 中验证通过；README/standalone README 已更新且无未决标记；本独立审查落盘 |

## 3. 逐集画面/内容核对（源码 + 真实浏览器截图 + 终态探针）

| 集 | 场景/时长 | 核对结论（机制内容与画面） |
|---|---|---|
| E01 注意力 | 6 景 / 53s | `[猫][追][狗]` + Q/K/V 向量条逐格点亮；追的 Q 扫三 K，分数带 2.1/0.7/1.4，弧线权重 0.57/0.14/0.29；3×3 分数矩阵 → softmax 曲线 → 权重三格 + `Σ = 1.00`；权重粗细弧线 + V 汇入 Σ/mix + 新 `追′` 逐维生成、旧追淡出；均匀灰 vs 注意力彩色并排面板；`QKᵀ → softmax → ×V` 积木收束框。截图与探针均确认，数学关系（softmax 2.1/0.7/1.4 → .57/.14/.29）正确 |
| E02 自注意力/多头 | 6 景 / 53s | 5 词元全连接 20 弧 + 5 自环逐源扫亮；5×5 矩阵逐行与弧线联动；三头拆分（head 1 相邻 / head 2 动作搭配 / head 3 远距离）三色；三组输出 → concat → 12 格长向量 → 投影 → d 输出；并行三色弧线 + 上下文块；小结弧线 + concat 合并。与契约一致 |
| E03 Transformer | 6 景 / 53s | 输入层词元 → 嵌入条 + 位置波纹 + `+` → 结果条；单 Block `Attention → Add & Norm → FFN → Add & Norm` + 两条残差旁路 + 数据包；L1..L6 六层塔（L1 在下、L6 在上）+ 层间上升箭头 + `6 层`；输出头 `Linear → logits → softmax → 概率（最高标记）→ 猫`；全景 `词元→+位置→N× Block→Linear→概率` + 脉冲；收束层塔 + N× + Linear + 猫。机制完整；发现 output-head 顶部向量条左侧被安全区裁剪（F-01） |
| E04 词元与嵌入 | 5 景 / 47s | 字符 `小猫追小狗` 按 BPE 合并为 `小猫/追/小狗` + T01–T03；嵌入表 T01–T08 × d1–d10 逐行高亮抽出向量并展开，重复 3 个 token；向量空间 你好/您好 靠近、猫/狗 成簇、cos 读数 0.92/0.86/0.12（终态）；序列矩阵 3×10 + 高亮第 4 列 + 侧边列向量 + `d_model=10`；收束 文字→ID→向量→序列矩阵。截图与探针确认；QA 报告把其中标签写错（F-02，文档问题） |
| E05 位置编码 | 5 景 / 46s | 左右 `[猫][追][狗]`/`[狗][追][猫]` 使用同一组 0.60/0.35/0.50 弧线与权重并飞入无序词袋；位置 0–3 四频正弦波 + 采样游标 + 位置向量条 + 旋转相位盘（sin/cos）；猫@0/猫@2 嵌入 + 位置逐格相加灰变彩、`=`/`≠`；顺序恢复带权弧线（左猫出弧 0.75/0.50，右猫出弧 0.18/0.22）+ 输出分叉 `≠`；收束单 token + 位置波 → 有序向量 + 位置 0/2 对比。RoPE 仅在字幕，符合契约 |
| E06 FFN/残差/LayerNorm | 6 景 / 52s | Attention + 旁路 + ⊕ 等待相加；LayerNorm 分布直方图聚拢 + μ/σ 指针 + 标准范围带 + LN(x) 重着色；FFN 20 根隐藏柱激活压低/点亮后收缩；残差弧线绕 FFN + ⊕ + LN + 向上流出；三面板对比（无残差衰减 / 无 LN 漂出 / 有残差+LN 稳定）；收束 `x→Attn→⊕→LN→FFN→⊕→LN` 双残差弧线。截图与探针确认 |
| E07 KV Cache/自回归 | 6 景 / 54s | 预填充 4 提示词并行进入 + KV 6 行网格逐列填充 + `列 N`；首 token 新 Q 弧线连已缓存列 + 预测 `花` + 新列；复用 上一步输出回填为输入 + 旧列固定 + 只写新列 + 输出 `开`；重算 vs 缓存（15 块 vs 3 块 + ×5）与计算量条；缓存增长 4→8 列 + 步/列读数 + 循环；收束预填充/解码块 + 环绕 KV 网格箭头 + 输出 `花 开 满 园`。内容完整；发现首 token/复用两处输出 token 早于对应字幕（F-03） |

应用篇：7 幕均以图形为主体（双模态文本/图像 patch 4×4、字符/合并/token 统计、patch→ViT/投影→16 图像 token、模板+文本+图像序列与嵌入条/计数式、6 层波前 + KV 网格、动态解码步/KV 列/注意力弧线/权重、输出 token 行 + 图形化 Q&A 流 + 复盘块）。截图与 `llmAnimationAppGraphics.test.ts` 的数据驱动断言一致；未发现旧文字卡长句留在画布。

## 4. Findings

### F-01（minor）E03 `output-head` 顶部向量条被舞台安全区裁剪
- 位置：`src/features/animation-series/mechanism/episodes/transformer.ts:527-537`（以及对应 `transformer.test.ts` 的非文本安全区覆盖缺口）
- 证据：`vectorBar({ x: 120, anchor: 'center', values: HEAD_TOP /* 10 维 */, cellW: 16, gap: 3 })` 实际绘制宽度 `10×16 + 9×3 = 187`，左边界 = `120 − 93.5 = 26.5`，小于舞台安全区左界 `x=80`；渲染器 clip 后最左约 3 格被裁掉。真实截图 `.superpowers/sdd/graphical-animation-redesign/qa/ep03-transformer-s4-output-head-mid.png` 可见向量条从画布左缘开始，只剩约 7 格；独立探针对 `output-head` 在 t=0.25/0.65/终态均检出 `x=26.5..80.5` 的向量格绘制操作。
- 影响：该幕机制（顶层向量 → Linear → logits → softmax → 概率 → 下一 token）仍可读，所有必读短标签存在，属布局/裁切缺陷而非概念缺失，故评 minor。
- requiredFix：把该 `vectorBar` 调整到安全区内（例如 `anchor:'center'` 时 `x` 设为 `>= 174`，或改为左锚定 `x>=80`，并相应调整 `Linear` 前的箭头起点）；同时在 `transformer.test.ts` 或 `mechanismProbe` 增加一条非文本绘制边界断言，防止回归。

### F-02（minor）QA 报告逐集目检清单与实际画面有事实性笔误
- 位置：`.superpowers/sdd/graphical-animation-redesign/qa-report.md:108,111,114`
- 证据：E04 行写作「BPE 合并行（小猫/**道**/小狗）」「向量空间散点/箭头（猫/**追**/狗）」，实际画面与代码为 `小猫/追/小狗`，向量空间标签为 `你好/您好/猫/狗`；E07 行写作「**春风欧来** 4 词元」「三条弧线连 KV 列」，实际提示词为 `春/风/吹/来`，首 token 幕对 4 个已缓存列画 4 条弧线；E01 行将混合节点记为 `⊕（1.00）`，实际图中为 `Σ`/`mix` 节点与 `Σ = 1.00` 读数。这些错误在 QA 报告而非产品画面中，但会降低验收清单的可核对性。
- requiredFix：修正 `qa-report.md` §4 上述表述（必要时同步 `task-qa-report.md` 摘要），保持产品与测试不变。

### F-03（minor）E07「首词元」「复用」画面输出早于字幕约 1.6–1.8s
- 位置：`src/features/animation-series/mechanism/episodes/kv-cache-generation.ts:229,392` 与对应字幕 `:1001-1003,1027-1029`
- 证据：`first-token` 中「花」token 在 `t=4.6` 开始弹出（`outP = progress01(t, 4.6, 0.5)`），但第三句字幕「模型预测出第一个新词元『花』…」从 `t=6.4` 才开始；`cache-reuse` 中「开」在 `t=4.8` 弹出（`o02P`），同样到 `t=6.4` 才进入说明「预测出下一个词元『开』」的字幕。对应真实截图在字幕仍讲解注意力弧线时，输出 token 已经出现；contract §5.2 建议字幕切换点与画面关键状态变化误差 ≤0.1s，AC-GFX-02 要求字幕与图形同步。
- 影响：信息顺序仍可理解，未出现概念错误，但节拍不够严格；属 minor。
- requiredFix：将两句字幕边界前移（约 4.5–4.6s）或将输出 token 弹出/新列动画后移到 6.4s 附近；同时对 E03 `transformer-block` 等存在「残差旁路动画早于字幕讲解」的场景做一次节拍核对，尽量满足 ≤0.1s 建议值（至少避免 >1s 的明显错位）。

## 5. 已确认无问题（重点核对）

- **不是文字卡**：7 集每景主体为向量条、矩阵、弧线、层塔、直方图、缓存网格、节点/积木与动态脉冲；画布文本经探针核对全部为短标签/数字/符号，字幕与 summary 只在 DOM。
- **旧模板零残留**：新机制模块、类型、时间线、播放器、应用新渲染层中均无 `hook/breakdown/contrast/takeaway`、`ConceptEpisodeScript`、旧 `script` 等；旧 `episodes/*.ts` 为一行转发 shim；旧 `conceptRenderer.test.ts` 已替换为 `mechanismRenderer.test.ts`。
- **播放器语义**：5–6 分幕、播放/暂停、速度循环、重播、上一/下一幕、键盘（Space/←/→/R）、输入控件/外部元素隔离、reduced 初始终态与显式 opt-in、aria-live 保护、Canvas `aria-label`/隐藏摘要与 fallback 文本均通过测试与 QA。
- **应用篇动态能力**：数据管线/控制器/组件文件未改；预设、编辑、本地图片上传、校验、自定义 token 数、动态 7 幕与 KV/步数/总时长全部保留；画布改为图形优先、说明进字幕/摘要。
- **总览页离线**：9 播放器，无外链/远程请求；`file://` DOM 独立核对 9 个 `llm-anim`；无 `30 秒` 旧规格文案；哈希与 t8 证据一致。
- **受保护文件/依赖**：`package*.json`、`src/App.tsx`、`src/engine/**`、`src/levels/**`、`src/storage/**`、`GameScreen.tsx`、`server/`、`shared/`、`tests/server/`、配置文件、既有 spec/plan、`standalone/llm-process-animation.html`、`posters/` 均无改动；无新依赖。
- **QA/文档**：`qa-results.json` 128/128；README/standalone README 更新了真实时长/幕数、机制图说明、总览页与证据链接；仅 F-02 所列 QA 报告笔误。

## 6. 已知限制/范围外（不构成 finding）

- 应用篇按契约保持动态时长（默认 108s 级），未压到 45–60s；这是用户已确认范围。
- QA 为 Edge headless/Chromium only，未跑 Firefox/Safari 真机；逐集以 2× 播放采样 + 关键帧/拼图目检，未做 1× 全程人工实时观看。
- Vite dev `/favicon.ico` 404 为既有开发服务器噪声；自动浮层在 Workbench 重挂载后再次弹出的既有行为（QA 已记录，非本次动画重做回归）。
- 本次独立审查未修改 `.superpowers/.../qa` 或任何产品/测试/文档；只写 `review.md`；未 commit/push。

## 7. 最终 Verdict

**PASS**：AC-GFX-01 至 AC-GFX-07 均满足，无 blocker / major finding；F-01（E03 单个向量条裁切）、F-02（QA 报告笔误）、F-03（E07 两处字幕/输出节拍）为 minor，建议在 t10 或最终收口时修复，不阻断本轮图形化动画重做验收。
