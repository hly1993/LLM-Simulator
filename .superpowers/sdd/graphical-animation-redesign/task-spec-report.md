# t1 任务报告：定稿图形化动画重做计划、场景模型与跨流契约

- 任务：`t1`（attempt 1，attempt_id `a3f09edc-9cf1-4dba-a51e-057c66a891bd`）
- 成员：architect
- 日期：2026-12-16
- 范围：只写文档（计划、跨流契约、本报告）；不改产品/测试/受保护文件；不 commit/push。

## 1. 交付物

| 文件 | 内容 |
|---|---|
| `docs/superpowers/plans/2026-12-16-graphical-animation-redesign.md` | 可执行实施计划：Goal/Architecture/Tech Stack/Spec、已锁定决策与边界、目标文件结构、t1–t10 任务映射与并行顺序、t2–t10 每任务 Files/接口/步骤/验证命令/预期结果、AC-GFX 保障矩阵、风险与注意事项 |
| `.superpowers/sdd/graphical-animation-redesign/contracts.md` | 跨流契约（单一事实来源）：锁定方向与受保护文件、文件归属矩阵与并行边界、新机制场景数据模型（完整 TS）、时间线/控制器/播放器/渲染框架适配、机制图形原语 API（theme.ts + kit.ts 完整签名与约定）、每集分镜契约表（E01–E07 场景 id/title/short/duration/visual、必需机制、关键短标、字幕/摘要要求）、单集模块与测试契约、测试基建契约（canvasMock 扩展 + mechanismProbe）、应用篇图形化契约与时长决策/压缩成本、UI/总览/README 契约、验证命令与门禁、AC-GFX 映射、待决/升级事项 |
| `.superpowers/sdd/graphical-animation-redesign/task-spec-report.md` | 本报告 |

## 2. 已阅读的来源

- 设计规格：`docs/superpowers/specs/2026-12-16-graphical-animation-redesign-design.md`（§1–§10 全文）。
- 上游规格：`2026-12-16-animation-series-design.md`（§3 概念短片模板/播放器/文件边界、§4–§5）、`2026-12-16-llm-multimodal-animation-design.md`（§3 科学口径、§4–§6 七幕分镜/动态数据）、`2026-12-16-llm-animation-game-integration-design.md`、`2026-12-16-game-animation-auto-overlay-design.md`（受保护范围与回归约束）。
- 既有动画代码：
  - 系列/概念：`src/features/animation-series/{types.ts,timeline.ts,conceptController.ts,conceptRenderer.ts,ConceptEpisodePlayer.tsx,episodes/index.ts,episodes/attention.ts}`；
  - 应用篇：`src/features/llm-animation/{types.ts,scenario.ts,controller.ts,presets.ts,renderer.ts（接口与结构）,LlmProcessAnimation.tsx（组件/renderer 调用点）}`、`tokenize.ts` 导出；
  - 页面/浮层/总览：`src/ui/screens/LlmAnimationScreen.tsx`、`src/ui/components/GameAnimationModal.tsx`、`standalone/all-animations.src/main.tsx`、`scripts/build-all-animations.mjs`；
  - 存储/搜索/进度：`tests/setup.ts`、`tests/features/animationSeries{Data,Progress,Search}.test.ts`、`tests/features/animationSeriesEpisodes/*`、`tests/features/conceptController.test.ts`、`tests/features/conceptRenderer.test.ts`、`tests/features/llmAnimationRenderer.test.ts`、`tests/ui/*` 相关断言、`tests/helpers/canvasMock.ts`。
- 既有计划/契约格式参考：`docs/superpowers/plans/2026-12-16-animation-series.md`、`.superpowers/sdd/agent-workbench/contracts.md`。
- 工作树：`git status --short`、`git diff --stat`（确认未提交改动：`standalone/README.md` 增量，`standalone/all-animations.html`、`standalone/all-animations.src/`、`scripts/build-all-animations.mjs`、`posters/` 为新文件/未跟踪；未回退/删除）。
- 团队状态（只读）：`.agent-teams/graphical-animation-redesign/team.json`（t1–t10 任务描述/负责人/依赖）。

## 3. 关键定稿决策

### 3.1 新机制场景数据模型（替代旧四幕模板）

- `SeriesEpisode`：保留 `order/id/title/short/conceptTag/tagline/keywords`（元数据不变），`duration: number`（45–60，等于场景时长和），新增 `scenes: readonly MechanismScene[]`（5–6 景）与 `drawScene: MechanismDrawScene`；**删除** `script`/`ConceptEpisodeScript`/`ConceptStep`/`ConceptTone`/`CONCEPT_SCENE_IDS`/`CONCEPT_SCENE_DURATIONS`/`CONCEPT_TOTAL_DURATION`。
- `MechanismScene`：`id/title/short/duration/summary/captions/visual`；`visual` 为该集内唯一视觉类型（与场景 id 一致，由该集 `drawScene` 分派）；`ConceptSceneData = MechanismScene + number` 由 `buildConceptTimeline(episode)` 派生；`ConceptTimeline.totalDuration = sum`。
- 新增 `validateMechanismEpisode(episode): string[]`（共享校验：5–6 景、45–60s、单景 4–12s、captions 连续覆盖、summary 非空、id/visual 唯一、禁止旧四幕 scene id 等）；`conceptCaptionAt` 语义保持不变。
- **E01–E07 场景表锁定**（总计 53/53/53/47/46/52/54s，均在 45–60s 内）：
  - E01 attention：tokens-qkv 10 / qk-scores 9 / softmax-weights 10 / weighted-sum 9 / uniform-vs-attention 8 / attention-formula 7 = 53s；
  - E02 self-attention：full-connect 9 / score-matrix 9 / multi-head-split 10 / head-outputs 9 / parallel-relations 9 / summary 7 = 53s；
  - E03 transformer：input-layer 9 / transformer-block 10 / layer-stack 9 / output-head 9 / overview 9 / wrap-up 7 = 53s；
  - E04 tokens-embeddings：text-to-tokens 10 / embedding-lookup 10 / vector-space 10 / sequence-matrix 9 / wrap-up 8 = 47s；
  - E05 positional-encoding：order-lost 9 / position-waves 10 / add-position 10 / order-restored 10 / wrap-up 7 = 46s；
  - E06 ffn-residual-layernorm：enter-sublayer 8 / layernorm-dist 10 / ffn-expand 9 / residual-merge 9 / stability-compare 9 / wrap-up 7 = 52s；
  - E07 kv-cache-generation：prefill 9 / first-token 10 / cache-reuse 10 / recompute-vs-cache 10 / cache-growth 9 / wrap-up 6 = 54s。
  - 每个场景的 title/short/visual 与必需机制见 contracts §5（逐条对照 spec §5）。

### 3.2 图形子系统与播放器适配

- 新增 `src/features/animation-series/mechanism/`：`theme.ts`（1600×900、舞台安全区 `x 80–1520 / y 144–792`、调色板、Tone、缓动、`drawLabel`、文本上限 20 code point）、`kit.ts`（`panel/block/tokenChip/vectorBar/vectorStack/matrixGrid/histogram/layerStack/residualLane/cacheGrid/nodeGraph/arc/ring/flowArrow/pulse/codeLabel` + 几何/路径辅助；全部确定性、纯函数、返回几何）、`chrome.ts`（页眉/分段进度条/声明/暂停提示/扫描线仅非 reduced）、`renderer.ts`（`createMechanismRenderer(episode, timeline?)`：场景解析、`t` 钳制、舞台 clip、调用 `episode.drawScene`）。
- `conceptRenderer.ts` 改为薄转发；`conceptController.ts` 仅放开场景 id 为 `string` 与任意场景数，保留全部既有播放语义；`ConceptEpisodePlayer.tsx` 适配新 `episode`/5–6 分幕/新 renderer，DOM/ARIA/键盘/reduced/生命周期/进度钩子不变。
- 每集模块路径：`src/features/animation-series/mechanism/episodes/<id>.ts`（默认导出 `SeriesEpisode`；只 import `../../types` + `../kit`/`../theme`）。旧 `episodes/<id>.ts` 改为一行兼容 shim；`episodes/index.ts` 指向新模块。
- 画布文字规则：内容文本单行 ≤20 code point、不含 `。！？；\n`、无 `…`、字号 ≥16、位于舞台安全区；chrome 固定文案单列允许清单；captions/summary 不画到画布。reduced 终态完整且确定性。

### 3.3 禁止旧四幕模板进入新实现

- 删除旧类型/常量与旧 `conceptRenderer.ts` 绘制代码；旧 `episodes/<id>.ts` 只留 shim；旧四幕断言必须改为机制断言，不保留旧脚本可渲染路径或空壳测试。
- t2 共享测试对 `src/features/animation-series/**` 做静态扫描（无旧四幕 scene id/`ConceptEpisodeScript`/`script:`；无随机/墙钟/网络/存储）；t7 集成测试再加零占位/零旧模板/场景表锁定；t8/t9 复核。

### 3.4 应用篇范围与时长

- **默认按 spec §7 保持动态编辑/上传/预设、7 幕流程与动态时长**（不压到 45–60s；灯塔/橘猫约 108s、自定义随回答 token 数变化）。保留 `types/scenario/tokenize/presets/lighthouseAuthored/controller/LlmProcessAnimation` 与 `RenderFrameOptions/AnimationRenderer/createAnimationRenderer/makeLighthouseArtCanvas` 兼容接口。
- 重做：新建 `src/features/llm-animation/appGraphRenderer.ts`（严格 TS，复用 `mechanism/kit`，7 幕图形优先、短标签/数字、数据驱动动态 KV/token/patch/注意力/QA），`renderer.ts` 重写为严格 TS 转发层；说明句保留在既有字幕/摘要；应用 chrome 固定文案列入测试允许清单。
- 若用户要求严格 45–60s：属于范围变更，先回报 Captain 取得用户决定；契约 §7.4 列出成本（重排固定幕时长/decode 步长/全部字幕时间区间/手写字幕/UI 标签/多组测试与浏览器 QA），t6 不得自行改动。

### 3.5 文件归属与并行顺序

- t1 文档 → **t2 共享框架先行**（含 7 个骨架 `mechanism/episodes/<id>.ts` 与旧 episode shim，供并行编译）→ **t3/t4/t5/t6 四路并行** → t7 集成（UI/总览/注册表最终核对/旧测试迁移/重建 `standalone/all-animations.html`/集成测试）→ t8 全量门禁+真实浏览器 QA+README → t9 独立审查 → t10 修复收口。
- 归属矩阵见 contracts §1.1；报告文件分别为 `task-kit-report.md`、`task-episodes-{a,b,c}-report.md`、`task-app-report.md`、`task-integration-report.md`、`qa-report.md`/`task-qa-report.md`、`review.md`、`final-report.md`/`task-finalize-report.md`。
- 测试基建由 t2 统一提供：`tests/helpers/canvasMock.ts` 增量扩展（`__textRecords`、`__nonTextOps`、真实变换栈、保留 `__texts`/`__ops`）与 `tests/helpers/mechanismProbe.ts`（逐景/整帧 probe、文本规则、非文本操作摘要、禁止 API 扫描）。

## 4. 验证与证据（本任务范围）

- 产物存在性：`docs/superpowers/plans/2026-12-16-graphical-animation-redesign.md`（约 52.5KB）、`.superpowers/sdd/graphical-animation-redesign/contracts.md`（约 78.8KB）。
- 场景时长合计脚本核对（PowerShell）：E01 6 景 53s、E02 6 景 53s、E03 6 景 53s、E04 5 景 47s、E05 5 景 46s、E06 6 景 52s、E07 6 景 54s；全部满足 5–6 景 / 45–60s / 单景 4–12s。
- 文档一致性检查：搜索未发现 E05 时长编辑残留/修正注记（已清理为 9s）；contracts 与 plan 中场景 id/时长/文件路径/shim 规则一致。
- `git status --short`：仅新增 `docs/superpowers/plans/2026-12-16-graphical-animation-redesign.md`（未跟踪；SDD 目录在 `.gitignore` 忽略范围）与既有未提交工作树文件（`standalone/README.md`、设计 spec、`posters/`、`scripts/build-all-animations.mjs`、`standalone/all-animations.html`、`standalone/all-animations.src/`）；**未修改任何产品/测试/受保护文件**；未 commit/push。
- 本任务未运行产品测试/构建（t1 只写文档，产品代码将在 t2–t10 修改并由 t8 跑全量门禁）。

## 5. 遗留/升级事项

- 应用篇是否压到 45–60s：未变（默认保持动态时长）；若用户提出，Captain 决策后按 contracts §7.4 另行处理。
- 设计规格 §10 的其它“待用户确认”项（如某集示意题材换法）：以用户/任务已确认方向与 spec §5 为准；实现中如需改变 §5 锁定场景表，先回报 Captain。
- 骨架 `mechanism/episodes/<id>.ts` 由 t2 创建后交 t3/t4/t5 整文件替换；t7 集成测试必须验证零占位。t2 若发现契约接口不足以实现原语/播放器，先消息 Captain/architect 再调整，不擅自改用户已确认方向。
