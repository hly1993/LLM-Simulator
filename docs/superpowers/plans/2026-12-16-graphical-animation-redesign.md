# 图形化推理动画重做（机制示意图版）Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use subagent-driven-development (recommended) or executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. 每步先写/确认失败测试，再最小实现；不得先写实现再补“永远通过”的断言。只写文档 / 报告，不 commit / push。

**Goal:** 把 7 集 LLM 基础概念短片与应用篇「多模态读图」从“动态文字卡”重做为机制示意图动画。7 集每集 5–6 个机制场景、45–60 秒；应用篇保留动态编辑/上传/预设、7 幕语义与动态时长，只把画面改为图形优先、说明句进入字幕/摘要。同步更新系列页、游戏内浮层、全部动画总览页（含重建离线 HTML）、测试、真实浏览器 QA 与独立审查。

**Architecture:** 在 `src/features/animation-series/` 内新建 `mechanism/` 图形子系统：`theme.ts`（调色板/布局/缓动/`drawLabel`）+ `kit.ts`（确定性 Canvas 2D 原语：token 块、向量、矩阵、直方图、层堆栈、残差旁路、缓存网格、节点图/弧线/环、箭头、脉冲、代码标签）+ `chrome.ts`（共享背景/页眉/进度条/声明/暂停提示）+ `renderer.ts`（通用渲染框架，clip 舞台并调用每集 `drawScene`）。共享 `types.ts` 改为机制分镜模型（5–6 镜/45–60s、`visual` 类型、`drawScene`），`timeline.ts`/`conceptController.ts`/`ConceptEpisodePlayer.tsx` 适配任意 5–6 场景；每集专属实现放 `mechanism/episodes/<id>.ts`（场景数据 + 绘制函数）。应用篇新建 `llm-animation/appGraphRenderer.ts` 复用机制原语重写 7 幕画面，`renderer.ts` 改为严格 TS 转发层，数据管线/控制器/组件保持不变。

**Tech Stack:** React 18、Vite 6、TypeScript 5.7 strict（`noUncheckedIndexedAccess`/`noUnusedLocals`/`noUnusedParameters`）、Canvas 2D（1600×900 逻辑坐标、确定性、无第三方动画库）、Vitest 4 + jsdom、既有 `tests/helpers/canvasMock.ts`（增量扩展）、既有 `scripts/build-all-animations.mjs`、Edge headless + CDP 浏览器 QA。**不新增依赖/构建步骤**。

**Spec:** `docs/superpowers/specs/2026-12-16-graphical-animation-redesign-design.md`（用户已确认方向：7 集 + 应用篇一起重做；机制示意图；7 集 45–60s）。
**Contracts（接口/场景表/测试基建的单一事实来源）:** `.superpowers/sdd/graphical-animation-redesign/contracts.md`。

## 已锁定决策与边界（实现中不得改变）

1. **7 集机制分镜**（场景数/总时长/场景 id/title/short/duration/visual 全部锁定，详见 contracts §5）：

   | 集 | id | 场景数 | 总时长 | 场景（id: 秒） |
   |---|---|---|---|---|
   | E01 | `attention` | 6 | 53s | tokens-qkv:10, qk-scores:9, softmax-weights:10, weighted-sum:9, uniform-vs-attention:8, attention-formula:7 |
   | E02 | `self-attention` | 6 | 53s | full-connect:9, score-matrix:9, multi-head-split:10, head-outputs:9, parallel-relations:9, summary:7 |
   | E03 | `transformer` | 6 | 53s | input-layer:9, transformer-block:10, layer-stack:9, output-head:9, overview:9, wrap-up:7 |
   | E04 | `tokens-embeddings` | 5 | 47s | text-to-tokens:10, embedding-lookup:10, vector-space:10, sequence-matrix:9, wrap-up:8 |
   | E05 | `positional-encoding` | 5 | 46s | order-lost:9, position-waves:10, add-position:10, order-restored:10, wrap-up:7 |
   | E06 | `ffn-residual-layernorm` | 6 | 52s | enter-sublayer:8, layernorm-dist:10, ffn-expand:9, residual-merge:9, stability-compare:9, wrap-up:7 |
   | E07 | `kv-cache-generation` | 6 | 54s | prefill:9, first-token:10, cache-reuse:10, recompute-vs-cache:10, cache-growth:9, wrap-up:6 |

   - 每景 4–12s；`visual` 等于该景 `id`；每景必须有 1 个主机制图 + 随时间变化的状态；画布只短标签/数字/符号（内容文本单行 ≤20 code point，无 `。！？；`、无 `…`、字号 ≥16、位于安全区 `x∈[80,1520], y∈[144,792]`）；句级解释只在字幕条/隐藏摘要。
   - 元数据 `order/id/title/short/conceptTag/tagline/keywords` 沿用现行值不改（`duration` 改新值，`script` 删除，新增 `scenes`/`drawScene`）。

2. **禁止旧四幕模板进入新实现**：
   - 删除旧类型/常量（`CONCEPT_SCENE_IDS`、`CONCEPT_SCENE_DURATIONS`、`CONCEPT_TOTAL_DURATION`、`ConceptTone`、`ConceptStep`、`ConceptEpisodeScript`、`SeriesEpisode.script`）与旧 `conceptRenderer.ts` 的 hook/breakdown/contrast/takeaway 绘制、解析函数、文字卡片式画法。
   - 旧 `src/features/animation-series/episodes/<id>.ts` 只保留一行 `export { default } from '../mechanism/episodes/<id>';` 兼容 shim；旧四幕脚本内容全部删除。
   - 旧测试中的四幕断言（`hook`/`breakdown`/`contrast`/`takeaway`、旧脚本文案、“4 幕 30 秒”等）必须替换为机制分镜/机制图形断言，不得保留“旧模板仍可渲染”的空壳/假通过测试。
   - 新 `mechanism/**`、`mechanism/episodes/*`、`animation-series/types.ts|timeline.ts|conceptController.ts|ConceptEpisodePlayer.tsx|episodes/index.ts` 不得出现旧四幕 scene id、旧 script 字段或旧模板解析逻辑（静态测试扫描）。

3. **应用篇范围（默认按 spec §7）**：
   - 保留：`PRESETS`（月夜灯塔 / 橘猫窗台）、编辑提问/回答、本地上传、校验、编译后 token/patch/序列/注意力/KV/QA 数据与**动态时长**、7 幕顺序/语义、`LlmProcessAnimation` 控制接口、`src/features/llm-animation/{types,scenario,tokenize,presets,lighthouseAuthored,controller,LlmProcessAnimation}` 数据管线/组件不改。
   - 重做：`renderer.ts` 画面（新 `appGraphRenderer.ts`），7 幕图形优先、说明句留在既有字幕条/摘要；画布文字规则同概念片（应用固定 chrome 文案列入测试允许清单）。
   - **时长**：应用篇不压到 45–60 秒；`FIXED_DURATIONS` 与 `decode = 1.5 + m×1.75 + 1.5` 公式、总时长（灯塔 108s 级别）不变。若用户后续要求压缩，须先回报 Captain 取得用户决定；成本见 contracts §7.4（重排固定幕时长/decode 步长/全部字幕时间区间/手写字幕/UI 标签/多组测试与 QA 脚本），t6 不得擅自改动。

4. **受保护文件**：见 contracts §0.7（spec 本身、既有 spec/plan、server/shared/tests/server、`.env*`、`package*.json`、配置文件、`standalone/llm-process-animation.html`、`posters/`、应用篇数据管线/组件、游戏其它系统等）。工作树已有未提交改动（`standalone/README.md` 增量、`standalone/all-animations.html`、`standalone/all-animations.src/`、`scripts/build-all-animations.mjs`、`posters/`）保留，不回退/删除；t7 更新总览源码并重建 HTML，t8 在 `standalone/README.md` 上增量更新。

5. **通用工程约束**：无随机/墙钟/网络/存储（动画系列与应用新渲染层）；`conceptController`/`ConceptEpisodePlayer` 的 rAF 仅用于播放时钟；所有 Canvas 绘制确定性；reduced 初始静帧/显式 opt-in/键盘/ARIA/焦点语义不回归；只在各自归属文件内改动；不 commit/push；报告写入 `.superpowers/sdd/graphical-animation-redesign/`。

## 目标文件结构（新/改）

```text
src/features/animation-series/
  types.ts                                  # t2：机制分镜数据模型（旧四幕类型/常量全部移除）
  timeline.ts                               # t2：buildConceptTimeline(episode) + validateMechanismEpisode
  conceptController.ts                      # t2：仅场景 id→string、任意 5–6 场景；其余语义不变
  conceptRenderer.ts                        # t2：薄转发 createMechanismRenderer
  ConceptEpisodePlayer.tsx                  # t2：适配新 episode/timeline/5–6 分幕/渲染器
  mechanism/
    theme.ts                                # t2：STAGE/COLORS/Tone/FONT_STACK/缓动/drawLabel/文本上限
    kit.ts                                  # t2：机制图形原语（tokenChip/vectorBar/vectorStack/matrixGrid/
                                            #       nodeGraph/arc/ring/layerStack/residualLane/histogram/
                                            #       cacheGrid/flowArrow/pulse/codeLabel/panel/block + 几何辅助）
    chrome.ts                               # t2：共享背景/页眉/分段进度条/底部声明/暂停提示
    renderer.ts                             # t2：createMechanismRenderer(episode, timeline?)
    episodes/
      attention.ts                          # t3（骨架 t2；视觉分镜见 contracts §5）
      self-attention.ts                     # t3
      transformer.ts                        # t4
      tokens-embeddings.ts                  # t5
      positional-encoding.ts                # t3
      ffn-residual-layernorm.ts             # t4
      kv-cache-generation.ts                # t5
  episodes/
    index.ts                                # t2：注册表指向 mechanism/episodes/*；t7 最终核对
    attention.ts 等 7 个                      # t2：一行兼容 shim（指向 ../mechanism/episodes/<id>）
src/features/llm-animation/
  appGraphRenderer.ts                       # t6：新建严格 TS 图形渲染器（复用 mechanism/kit）
  renderer.ts                               # t6：重写为严格 TS 兼容转发层（保留 RenderFrameOptions/
                                            #       AnimationRenderer/createAnimationRenderer 导出）
  lighthouseArt.ts                          # t6：可选（灯塔程序绘制抽取）
src/ui/screens/LlmAnimationScreen.tsx       # t7：时长改为 episode.duration 等
src/ui/components/GameAnimationModal.tsx    # t7：仅必要最小调整
src/styles/llm-animation.css                # t7：仅 5–6 分幕所需最小样式（可选）
standalone/all-animations.src/main.tsx      # t7：概念集时长/场景数由数据推导
standalone/all-animations.html              # t7：node scripts/build-all-animations.mjs 重建
tests/
  helpers/canvasMock.ts                     # t2：增量扩展 __textRecords / __nonTextOps / 变换栈
  helpers/mechanismProbe.ts                 # t2：新建 probeSceneDraw/probeMechanismFrame/textPolicyViolations 等
  features/animationSeriesData.test.ts      # t2：重写为机制结构/旧模板禁止断言
  features/animationSeriesSearch.test.ts    # t2：仅夹具迁移（新 SeriesEpisode 无 script）
  features/conceptController.test.ts        # t2：5–6 场景夹具 + 既有全部语义断言
  features/mechanismKit.test.ts             # t2：新建原语测试
  features/mechanismRenderer.test.ts        # t2：新建（chrome/舞台裁剪/暂停提示/reduced/确定性）
  features/conceptRenderer.test.ts          # t2：删除或由 mechanismRenderer.test.ts 取代
  features/animationSeriesEpisodes/<id>.test.ts  # t3/t4/t5：逐集重写为机制断言
  features/llmAnimationRenderer.test.ts     # t6：重写为新图形断言
  features/llmAnimationAppGraphics.test.ts  # t6：新建（必需：数据驱动/文本规则/静态扫描）
  features/animationSeriesIntegration.test.ts # t7：新建（无占位/场景表/旧模板零残留/总览数据）
  ui/conceptEpisodePlayer.test.tsx          # t2：5–6 分幕/新渲染器/保留全部播放语义
  ui/llmAnimationScreen.test.tsx            # t7：时长/场景 id/分幕断言迁移（行为覆盖保留）
  ui/GameAnimationModal.test.tsx            # t7：场景 id 断言迁移（行为覆盖保留）
  ui/gameAnimationOverlay.test.tsx          # t7：场景 id 断言迁移（行为覆盖保留）
README.md / standalone/README.md            # t8：动画章节更新
.superpowers/sdd/graphical-animation-redesign/
  contracts.md / task-spec-report.md         # t1
  task-kit-report.md                         # t2
  task-episodes-a-report.md                  # t3
  task-episodes-b-report.md                  # t4
  task-episodes-c-report.md                  # t5
  task-app-report.md                         # t6
  task-integration-report.md                 # t7
  qa/**、qa-tools/**、qa-report.md、task-qa-report.md  # t8
  review.md                                  # t9
  final-report.md、task-finalize-report.md   # t10
```

## 并行顺序与任务映射

| 计划任务 | 团队任务 | 负责人 | 依赖 | 产出/报告 |
|---|---|---|---|---|
| Task 0 | t1 | architect | — | 本计划、`contracts.md`、`task-spec-report.md`（已完成） |
| Task 1 | t2 | graphics-engineer | t1 | 共享模型/时间线/控制器/播放器/原语/chrome/renderer/骨架/测试基建/共享测试；`task-kit-report.md` |
| Task 2 | t3 | episode-author-a | t2 | E01、E02、E05 模块与单集测试；`task-episodes-a-report.md` |
| Task 3 | t4 | episode-author-b | t2 | E03、E06 模块与单集测试；`task-episodes-b-report.md` |
| Task 4 | t5 | episode-author-c | t2 | E04、E07 模块与单集测试；`task-episodes-c-report.md` |
| Task 5 | t6 | app-engineer | t1,t2 | 应用篇图形化渲染器与测试；`task-app-report.md` |
| Task 6 | t7 | graphics-engineer | t2–t6 | 注册表/UI/浮层/总览页/旧测试迁移/总览 HTML 重建/集成测试；`task-integration-report.md` |
| Task 7 | t8 | qa-verifier | t7 | 全量门禁、真实浏览器 QA、README 更新；`qa-report.md`、`task-qa-report.md` |
| Task 8 | t9 | reviewer | t8 | 独立审查 `review.md`（verdict + findings） |
| Task 9 | t10 | app-engineer | t9 | 修复 finding、复跑门禁、`final-report.md`、`task-finalize-report.md` |

**并行约束**：t2 必须先行；t2 完成后 t3/t4/t5/t6 四路并行（t6 只用 `mechanism/kit.ts`+`theme.ts`，不等剧集完成）；t3–t6 全部完成才进 t7；t7 → t8 → t9 → t10 顺序执行。各任务只写归属文件；跨流接口不足先消息 Captain/architect。t2 创建的 7 个骨架 `mechanism/episodes/<id>.ts` 在 t2 完成时交接给 t3/t4/t5；作者必须整文件替换并移除占位标记；t7 集成测试断言零占位。

## 验证命令速查（仓库根 `D:\LLM模拟器`，PowerShell）

```powershell
# t2
npx vitest run tests/features/animationSeriesData.test.ts tests/features/animationSeriesSearch.test.ts tests/features/mechanismKit.test.ts tests/features/mechanismRenderer.test.ts tests/features/conceptController.test.ts tests/ui/conceptEpisodePlayer.test.tsx --reporter=dot
npm run typecheck:client

# t3 / t4 / t5（以 t3 为例；单集测试与共享结构测试）
npx vitest run tests/features/animationSeriesEpisodes/attention.test.ts tests/features/animationSeriesEpisodes/self-attention.test.ts tests/features/animationSeriesEpisodes/positional-encoding.test.ts tests/features/animationSeriesData.test.ts --reporter=dot
npx vitest run tests/features/animationSeriesEpisodes --reporter=dot
npm run typecheck:client

# t6
npx vitest run tests/features/llmAnimationRenderer.test.ts tests/features/llmAnimationAppGraphics.test.ts tests/features/llmAnimationScenario.test.ts tests/features/llmAnimationController.test.ts tests/ui/llmAnimation.test.tsx --reporter=dot
npm run typecheck:client

# t7
npx vitest run tests/features/animationSeriesIntegration.test.ts tests/features/animationSeriesData.test.ts tests/ui/llmAnimationScreen.test.tsx tests/ui/GameAnimationModal.test.tsx tests/ui/gameAnimationOverlay.test.tsx tests/ui/conceptEpisodePlayer.test.tsx --reporter=dot
npm run test:client -- --reporter=dot
npm run typecheck
node scripts/build-all-animations.mjs

# t8 最终门禁（build 需 TEMP/TMP 重定向到工作区，规避本机临时目录权限）
$tmp = Join-Path (Get-Location) '.tmp-build'; New-Item -ItemType Directory -Force -Path $tmp | Out-Null; $env:TEMP = $tmp; $env:TMP = $tmp; npm run build
npm test
npm run typecheck
git diff --check
git status --short
```

预期：所有命令退出码 0；`animationSeriesEpisodes` 7 个测试文件全绿；`npm test`（client+server）全绿；`typecheck` 双 project 通过；`build` 成功；`git diff --check` 无输出；`git status --short` 仅本任务文件 + 既有未提交工作树文件。浏览器 QA 要求见 Task 7 / contracts §9。

---

### Task 0: 计划、数据契约与并行边界（t1 / architect）— 已完成

**Files:** `docs/superpowers/plans/2026-12-16-graphical-animation-redesign.md`、`.superpowers/sdd/graphical-animation-redesign/contracts.md`、`.superpowers/sdd/graphical-animation-redesign/task-spec-report.md`

- [x] 阅读设计规格、既有动画规格/代码/测试与未提交工作树，确定新机制数据模型、原语 API、播放器/时间线/控制器适配、每集模块路径、应用篇范围与 t2–t10 归属。
- [x] 写本计划与契约（只写文档；不 commit/push）。

---

### Task 1: 共享机制框架、新场景模型与播放器适配（t2 / graphics-engineer）

**Files（独占写入）:**
- Modify：`src/features/animation-series/types.ts`、`timeline.ts`、`conceptController.ts`、`conceptRenderer.ts`、`ConceptEpisodePlayer.tsx`、`episodes/index.ts`、7 个旧 `episodes/<id>.ts`（改为一行 shim）
- Create：`src/features/animation-series/mechanism/{theme.ts,kit.ts,chrome.ts,renderer.ts}`、7 个骨架 `mechanism/episodes/<id>.ts`、`tests/features/mechanismKit.test.ts`、`tests/features/mechanismRenderer.test.ts`、`tests/helpers/mechanismProbe.ts`
- Modify tests：`tests/helpers/canvasMock.ts`（增量扩展）、`tests/features/animationSeriesData.test.ts`、`tests/features/animationSeriesSearch.test.ts`（仅夹具迁移）、`tests/features/conceptController.test.ts`、`tests/ui/conceptEpisodePlayer.test.tsx`；移除/替换旧 `tests/features/conceptRenderer.test.ts`
- 报告：`.superpowers/sdd/graphical-animation-redesign/task-kit-report.md`

**接口（详版见 contracts §2–§4、§6.4）：**
- `types.ts`：`MechanismScene`、`ConceptSceneData`、`MechanismSceneDrawArgs`、`MechanismDrawScene`、`SeriesEpisode`（含 `duration`/`scenes`/`drawScene`，无 `script`）、`MechanismEpisode = SeriesEpisode`、`ConceptTimeline`、`ConceptSceneId = string`、约束常量（5–6 景、45–60s、单景 4–12s）；删除全部旧四幕类型/常量。
- `timeline.ts`：`buildConceptTimeline(episode): ConceptTimeline`、`validateMechanismEpisode(episode): string[]`、`conceptCaptionAt(scene, t)`（语义不变）。
- `mechanism/theme.ts`：`CANVAS_W/H`、`STAGE={x:80,y:144,w:1440,h:648,right:1520,bottom:792}`、`CANVAS_TEXT_MAX_CODEPOINTS=20`、`FONT_STACK`、`COLORS`、`Tone`/`toneColor`、`withAlpha`、`mixHex`、`clamp/clamp01/lerp/easeOutCubic/easeInOutCubic/fadeIn/progress01/windowEnvelope/pulse01`、`LabelOptions/LabelRect/drawLabel`。
- `mechanism/kit.ts`：`export * from './theme'` + `Point/Rect`、`pointOnPolyline/arcControlPoint/arcPointAt`、`panel`、`block`、`tokenChip`、`vectorBar`、`vectorStack`、`matrixGrid`、`histogram`、`layerStack`、`residualLane`、`cacheGrid`、`nodeGraph`、`arc`、`ring`、`flowArrow`、`pulse`、`codeLabel`（签名/默认值/返回几何按 contracts §4）。
- `mechanism/chrome.ts`：内部使用（背景/扫描线仅非 reduced、页眉 `LLM 基础概念 · 0N / 07` + conceptTag、右上 `NN / 0M · short`、分段进度条、底部 `教学示意 · 非真实模型参数 · 每个短片只讲一个概念`、暂停提示 `已暂停 · 按空格或点播放继续`）。
- `mechanism/renderer.ts`：`MechanismRenderFrameOptions`、`MechanismRenderer`、`createMechanismRenderer(episode, timeline?)`；`conceptRenderer.ts` 转发导出。
- `conceptController.ts`：接口按 contracts §3.3（`sceneId: string`、`onSceneChange?: (sceneId: string) => void`、任意场景数；其余语义逐条保持）。
- `ConceptEpisodePlayer.tsx`：`ConceptEpisodePlayerProps`（`episode: SeriesEpisode`、`onSceneChange?: (sceneId: string) => void` 等）；分幕 5–6、`NN / 0M`、标题/摘要/aria/键盘/reduced/生命周期保持。
- 7 个骨架 `mechanism/episodes/<id>.ts`：元数据为现行值；场景表严格按 contracts §5（id/title/short/duration/visual）；占位 captions 连续覆盖每景、占位 summary；极简占位 `drawScene`（只画占位图形，不实现最终机制）。旧 `episodes/<id>.ts` 改一行 shim；`episodes/index.ts` 导入 `mechanism/episodes/*`。
- 测试基建：`canvasMock.ts` 增量实现真实变换栈、`__textRecords`、`__nonTextOps`（保留 `__texts`/`__ops`）；`mechanismProbe.ts` 提供 `probeSceneDraw`、`probeMechanismFrame`、`nonTextDigest`、`textPolicyViolations`、`forbiddenApiViolations`、`nonTextOpSummary`。

**Steps:**
- [ ] **Step 1（测试基建先写失败测试）**：扩展 `tests/helpers/canvasMock.ts` 的测试覆盖（`__textRecords` 捕获变换后坐标/字号/宽度、`__nonTextOps` 记录形状、`save/restore` 变换栈、`__texts`/`__ops` 旧语义不变）；实现 `tests/helpers/mechanismProbe.ts`；先跑既有 `tests/features/llmAnimationRenderer.test.ts`、`tests/ui/conceptEpisodePlayer.test.tsx` 确认旧测试未因 mock 扩展破坏。
  - Verify：`npx vitest run tests/features/llmAnimationRenderer.test.ts tests/ui/conceptEpisodePlayer.test.tsx --reporter=dot`；Expected：既有断言在后续替换前仍通过/仅按新接口迁移的用例待改。
- [ ] **Step 2（写失败测试）**：
  - `tests/features/animationSeriesData.test.ts` 重写：7 集元数据/顺序/时长目标（53/53/53/47/46/52/54）；`validateMechanismEpisode` 返回空；场景数 5–6、单景 4–12、captions 连续覆盖、summary 非空；`buildConceptTimeline` 确定性且不修改入参；夹具剧集校验错误用例；旧四幕禁止断言（源码不含 `hook/breakdown/contrast/takeaway` 作为场景、无 `ConceptEpisodeScript`/`script:`/旧常量引用）；静态扫描 `src/features/animation-series/**` 无随机/墙钟/网络/存储（rAF 仅允许于 controller/player）。
  - `tests/features/animationSeriesSearch.test.ts`：夹具 `makeEpisode` 改为新 `SeriesEpisode`（`scenes: []`/`drawScene: () => {}` 或 5 景占位），移除 `/script` 相关断言，搜索语义断言全部保留。
  - `tests/features/mechanismKit.test.ts`：每个原语确定性、不抛错、`save/restore` 平衡、`matrixGrid`/`cacheGrid` 几何与填充语义、`histogram` 标记/色带、`drawLabel` 超宽缩字号/截断 `…`、`arc/residualLane/flowArrow/pulse` progress 语义、空输入安全。
  - `tests/features/mechanismRenderer.test.ts`：chrome 文案（含 `NN / 0M · short`、分段进度条、底部声明）、暂停提示仅 `showPauseHint` 时绘制、场景解析（id/索引）、`t` 钳制、舞台 clip、reduced 无扫描线且终态完整、同输入确定性、`drawScene` 入参正确、ctx 状态清理；使用夹具 `SeriesEpisode`（不要依赖各集最终内容）覆盖 5 景与 6 景。
  - `tests/features/conceptController.test.ts`：改用 6 景（或 5 景）夹具时间线，保留原有全部语义用例（立即启动唯一 rAF、dt clamp、跨幕、末尾停表/onEnd 一次、play/navTo/reduced/optIn/setReduced/setSpeed/goTo 非法 RangeError/destroy/不写全局存储）。
  - `tests/ui/conceptEpisodePlayer.test.tsx`：用 6 景夹具剧集（或 E01 骨架/元数据）验证 6 个分幕 tab、`01 / 06`、标题、字幕/摘要/aria、canvas aria-label、按键/速度/重播/reduced/opt-in/生命周期/父组件重渲染保护 aria-live、无编辑上传预设；断言无旧四幕文案。
  - 运行测试确认失败机制与目标一致（旧类型/新模块不存在/断言失败）。
- [ ] **Step 3（实现共享框架）**：按 contracts §2–§4 实现 `types.ts`、`timeline.ts`、`mechanism/theme.ts`、`mechanism/kit.ts`、`mechanism/chrome.ts`、`mechanism/renderer.ts`、`conceptRenderer.ts`（薄转发）、`conceptController.ts`、`ConceptEpisodePlayer.tsx`。删除旧四幕渲染代码/类型；`episodes/<id>.ts` 改 shim；创建 7 个骨架 `mechanism/episodes/<id>.ts` 并按 contracts §5 更新 `episodes/index.ts` 注册表。注意 strict TS（`noUncheckedIndexedAccess`/`noUnusedLocals`）。
- [ ] **Step 4（跑共享测试与类型）**：执行验证命令速查中的 t2 两条命令；Expected：全部 PASS、`typecheck:client` 通过。若旧 `conceptRenderer.test.ts` 残余导致失败则删除/替换（其覆盖已迁入 `mechanismRenderer.test.ts`）。
- [ ] **Step 5（自检与报告）**：`git status --short` 确认仅本任务文件；写 `task-kit-report.md`：接口清单、骨架 7 集场景表/时长确认、测试结果、旧模板移除证据（grep 结果）、未决事项（无）；不 commit。

**验收要点（t2）：** 共享测试全绿；`animation-series/episodes/<id>.ts` shim 无旧脚本；`mechanism/episodes/<id>.ts` 骨架合法且明确标注占位、场景表/时长已锁定；旧四幕类型/渲染不存在；`mechanismProbe` 可供作者与 t6 直接复用。

---

### Task 2: E01 注意力 / E02 自注意力多头 / E05 位置编码（t3 / episode-author-a）

**Files（独占写入）:**
- `src/features/animation-series/mechanism/episodes/attention.ts`（6 镜 53s）
- `src/features/animation-series/mechanism/episodes/self-attention.ts`（6 镜 53s）
- `src/features/animation-series/mechanism/episodes/positional-encoding.ts`（5 镜 46s）
- `tests/features/animationSeriesEpisodes/{attention,self-attention,positional-encoding}.test.ts`（重写）
- 报告：`.superpowers/sdd/graphical-animation-redesign/task-episodes-a-report.md`

**接口：** 每个模块默认导出 `SeriesEpisode`；imports 仅 `../../types` + `../kit`（或 `../theme`）；场景表/visual 严格等于 contracts §5（E01：tokens-qkv/qk-scores/softmax-weights/weighted-sum/uniform-vs-attention/attention-formula；E02：full-connect/score-matrix/multi-head-split/head-outputs/parallel-relations/summary；E05：order-lost/position-waves/add-position/order-restored/wrap-up），元数据沿用现行值，`duration` 改为 53/53/46。

**Steps（每集循环：先写失败测试 → 实现 → 验证）：**
- [ ] **Step 1（E01 测试）**：按 contracts §6.2 写 `tests/features/animationSeriesEpisodes/attention.test.ts`：元数据/场景表锁定；字幕/摘要含 Q/K/V、点积、softmax、加权求和、均匀对比等关键术语；逐景 `probeSceneDraw` 在 25%/65%/终态/reduced 终态断言非文本操作 ≥20、≥3 类图元、时间采样 digest 变化、文本规则/安全区/无 `…`/无字幕整句、终态含 `Q/K/V/softmax/QKᵀ/1.00` 与 `猫/追/狗` 等；静态扫描无禁止 API/旧模板/不 import 其它剧集。运行确认失败（骨架）。
- [ ] **Step 2（实现 E01）**：替换 `mechanism/episodes/attention.ts` 为最终实现：6 景机制图按 contracts §5 E01/spec §5 E01（Q/K/V 向量条逐格点亮、Q·K 扫描+分数带+弧线、3×3 热力矩阵→softmax 行归一 `1.00`、权重粗细弧线+V 汇合+新向量生成、均匀 vs 注意力面板、`QKᵀ → softmax → ×V` 积木+脉冲）；字幕与画面节拍对齐；画布只短标签/数字/符号。
- [ ] **Step 3（验证 E01）**：`npx vitest run tests/features/animationSeriesEpisodes/attention.test.ts tests/features/animationSeriesData.test.ts --reporter=dot`；Expected PASS。
- [ ] **Step 4（E02 测试→实现→验证）**：按 contracts §5 E02/spec §5 E02 完成 `self-attention`（全连接弧线、5×5 矩阵行↔弧线联动、三头拆分（3 色/3 种关系模式）、三组输出向量 concat→投影、三网络并行高亮、graphic 小结）；测试锁定 `猫/追/狗/在/跑`、`head`、`concat` 等关键短标；运行单集 + 共享测试。
- [ ] **Step 5（E05 测试→实现→验证）**：按 contracts §5 E05/spec §5 E05 完成 `positional-encoding`（两句子相同弧线→无序袋、0–3 位置不同频率正弦波+相位盘+位置向量条、`+` 逐格相加由灰变彩、顺序恢复后弧线差异/输出分叉、收束；RoPE 只在字幕）；测试锁定位置数字/`+`/`猫/追/狗` 等；运行单集 + 共享测试。
- [ ] **Step 6（三集联调与报告）**：运行全部 t3 测试与 `typecheck:client`；确认仅改本任务 6 个文件；写 `task-episodes-a-report.md`（逐集场景表、关键短标清单、字幕/摘要覆盖、测试命令结果、无占位/无越界确认）；不 commit。

**验收要点：** 三集场景表/时长/元数据完全符合契约；每景明显是机制图且随时间变化；文本规则全部通过；无占位/旧模板/禁止 API；不改共享/其它剧集/UI。

---

### Task 3: E03 Transformer 架构 / E06 前馈·残差·层归一化（t4 / episode-author-b）

**Files（独占写入）:**
- `src/features/animation-series/mechanism/episodes/transformer.ts`（6 镜 53s）
- `src/features/animation-series/mechanism/episodes/ffn-residual-layernorm.ts`（6 镜 52s）
- `tests/features/animationSeriesEpisodes/{transformer,ffn-residual-layernorm}.test.ts`
- 报告：`.superpowers/sdd/graphical-animation-redesign/task-episodes-b-report.md`

**接口：** 同 Task 2；场景表严格等于 contracts §5（E03：input-layer/transformer-block/layer-stack/output-head/overview/wrap-up；E06：enter-sublayer/layernorm-dist/ffn-expand/residual-merge/stability-compare/wrap-up），`duration` 53/52。

**Steps：**
- [ ] **Step 1（E03 测试→实现→验证）**：按 contracts §6.2 写 `transformer.test.ts`（元数据/场景表、字幕含输入嵌入+位置、单 Block Attention→Add & Norm→FFN→Add & Norm 残差、层堆叠、logits/prob、N× 全景；逐景 probe 断言非文本操作/时间变化/文本规则；终态含 `Attention/Attn`、`Add & Norm`、`FFN`、`Linear`、`N×` 等）。实现 `transformer.ts`：输入词元/嵌入/位置波纹→单 Block 四件套+双残差旁路+数据包→6 层塔+向上箭头→Linear+logits/概率柱+下一 token→全景（N× 括号+脉冲）→收束。运行单集+共享测试 PASS。
- [ ] **Step 2（E06 测试→实现→验证）**：写 `ffn-residual-layernorm.test.ts`（字幕含 LayerNorm 均值/方差、FFN 展宽收缩、残差旁路、稳定器对比；终态含 `Attn/Attention`、`LN/LayerNorm`、`FFN`、`⊕` 等）。实现 `ffn-residual-layernorm.ts`：向量条进入 Attention、直方图/柱分布+均值/方差指针→标准范围归一、FFN 横向展宽压低/点亮再收缩、残差弧线绕 FFN 与输出在 ⊕ 相加再 LN、有无残差/无 LN 对比小面板（只短标签）、`x → Attn → ⊕ → LN → FFN → ⊕ → LN` 收束。运行单集+共享测试 PASS。
- [ ] **Step 3（联调与报告）**：`npx vitest run tests/features/animationSeriesEpisodes/transformer.test.ts tests/features/animationSeriesEpisodes/ffn-residual-layernorm.test.ts tests/features/animationSeriesData.test.ts --reporter=dot` + `npm run typecheck:client`；`git status --short` 自检；写 `task-episodes-b-report.md`；不 commit。

**验收要点：** 同 Task 2；两集机制内容完整覆盖 AC-GFX-02；只改本任务 4 个文件。

---

### Task 4: E04 词元与嵌入 / E07 KV Cache 与自回归生成（t5 / episode-author-c）

**Files（独占写入）:**
- `src/features/animation-series/mechanism/episodes/tokens-embeddings.ts`（5 镜 47s）
- `src/features/animation-series/mechanism/episodes/kv-cache-generation.ts`（6 镜 54s）
- `tests/features/animationSeriesEpisodes/{tokens-embeddings,kv-cache-generation}.test.ts`
- 报告：`.superpowers/sdd/graphical-animation-redesign/task-episodes-c-report.md`

**接口：** 同 Task 2；场景表严格等于 contracts §5（E04：text-to-tokens/embedding-lookup/vector-space/sequence-matrix/wrap-up；E07：prefill/first-token/cache-reuse/recompute-vs-cache/cache-growth/wrap-up），`duration` 47/54。

**Steps：**
- [ ] **Step 1（E04 测试→实现→验证）**：写 `tokens-embeddings.test.ts`（字幕含分词/BPE、嵌入表查表、向量空间相似度/聚类、序列矩阵维度、d_model；终态含 token 文本/`T01` 等编号/`d` 或 `d_model`）。实现 `tokens-embeddings.ts`：字符块→BPE 合并融合+编号→嵌入表网格高亮行抽出彩色向量条（重复 2–3 token）→向量空间点靠近/连线/聚类/距离→向量矩阵列+高亮同一维度列→图形链路收束。运行单集+共享测试 PASS。
- [ ] **Step 2（E07 测试→实现→验证）**：写 `kv-cache-generation.test.ts`（字幕含预填充并行/KV、逐 token 自回归/缓存复用、重算 vs 缓存、缓存增长；终态含 `KV`、`L1…L6`、token/输出短标/数字、`×`）。实现 `kv-cache-generation.ts`：prompt 并行通道+KV 网格逐列填→末端新查询弧线读缓存+输出 token+新列→旧 token 变灰只写新列+输出行增长→无缓存重算（计算块成倍）vs 有缓存只追加（计算块小）+计算量条对比→KV 网格填满+循环回环→生成循环箭头收束。运行单集+共享测试 PASS。
- [ ] **Step 3（联调与报告）**：`npx vitest run tests/features/animationSeriesEpisodes/tokens-embeddings.test.ts tests/features/animationSeriesEpisodes/kv-cache-generation.test.ts tests/features/animationSeriesData.test.ts --reporter=dot` + `npm run typecheck:client`；写 `task-episodes-c-report.md`；不 commit。

**验收要点：** 同 Task 2；E07 使用 `cacheGrid`（或等价网格，但建议用共享原语）；只改本任务 4 个文件。

---

### Task 5: 应用篇「多模态读图」图形化改版（t6 / app-engineer）

**Files（独占写入）:**
- Create：`src/features/llm-animation/appGraphRenderer.ts`（严格 TS；复用 `../animation-series/mechanism/kit`）；可选 `src/features/llm-animation/lighthouseArt.ts`
- Rewrite：`src/features/llm-animation/renderer.ts`（严格 TS 兼容转发层，保留 `RenderFrameOptions`/`AnimationRenderer`/`createAnimationRenderer` 导出与 `makeLighthouseArtCanvas`）
- Modify tests：`tests/features/llmAnimationRenderer.test.ts`（重写为新图形断言）；Create：`tests/features/llmAnimationAppGraphics.test.ts`（数据驱动/文本规则/静态扫描，必需）
- 报告：`.superpowers/sdd/graphical-animation-redesign/task-app-report.md`
- **不得改**：`src/features/llm-animation/{types,scenario,tokenize,presets,lighthouseAuthored,controller,LlmProcessAnimation}.ts(x)`、controller、数据管线、其它动画/UI/共享文件。

**接口（contracts §7.2）：**
- `appGraphRenderer.ts`：`AppRenderFrameOptions`（`sceneId/sceneIndex/t/reduced/artCanvas/showPauseHint?`）、`AppGraphRenderer`（`drawFrame` + `makeLighthouseArtCanvas`）、`createAppGraphRenderer(data: AnimationData): AppGraphRenderer`。
- `renderer.ts`：`export type { AppRenderFrameOptions as RenderFrameOptions, AppGraphRenderer as AnimationRenderer } from './appGraphRenderer'; export { createAppGraphRenderer as createAnimationRenderer } from './appGraphRenderer';`；`LlmProcessAnimation.tsx` 现有调用零改动可用。

**Steps:**
- [ ] **Step 1（先写失败测试）**：重写 `tests/features/llmAnimationRenderer.test.ts`，按 contracts §7.3/§7.5 断言：
  - 7 幕在关键时间点（含 `prefill` 中段 KV 动态读数、`decode` 各步、终态）不抛错；
  - 画布图形/短标签随数据变化（默认灯塔/橘猫/自定义文案与 1-token 边界；关键 token/patch/KV/步数/输出/Q&A 短标/数字动态变化，无旧数据残留）；
  - 画布文本规则（短标签 ≤20 code point、无 `。！？；`、无 `…`、无完整问答句/旧长句主体）——注意应用 chrome 固定文案列入允许清单；
  - `reduced` 终态完整；`showPauseHint` 文本 `已暂停在起点 · 按空格或点击「播放」开始` 仅要求时出现；`artCanvas=null` 不抛错；同输入确定性；
  - 静态扫描新 app 渲染文件无随机/墙钟/网络/`@ts-nocheck`。
  - 同步新建 `tests/features/llmAnimationAppGraphics.test.ts`：不同 prompt/answer 长度与两个预设下的数据驱动图形/读数变化、文本规则、静态扫描与确定性。
  - 运行确认失败（旧 renderer 仍绘旧文字）。
- [ ] **Step 2（实现 `appGraphRenderer.ts`）**：用 `mechanism/kit` + `theme` 重画 7 幕（contracts §7.3）：`input` 左文本短块+右图 4×4 patch 网格+汇合胶囊；`tokenize` 字符→合并→token 块+短统计数字；`vision` patch 切片→ViT/投影块→16 图像 token 向量；`fuse` 模板+文本+图像 token 入同序列行+嵌入条+计数短标签；`prefill` 序列+6 层并行波前+KV `cacheGrid` 逐层填充+`KV filled/total` 动态读数；`decode` 缓存输入行+输出行+查询/预测短块+注意力弧线/环+权重短数字+`cacheGrid` 每步新列+步/KV 读数，严格按 `DECODE_START`/`stepSpan`/`subBeats`/`terminalFrom` 等既有节拍；`output` 输出 token 行+图形化 Q/A 流（`qa` 的 `问/答` 短标+token 块）+复盘短读数/流程块（替代旧长复盘句）。保留应用篇章（眉题/标题/徽标/底栏声明/暂停提示），`reduced` 不画扫描线等循环装饰；`t` 钳制；`artCanvas=null` 占位降级；`makeLighthouseArtCanvas` 保留（可抽 `lighthouseArt.ts`）。所有动画只依赖 `data` 与 `t`。
- [ ] **Step 3（重写 `renderer.ts` 转发层）**：删除旧 133KB 文字卡/旧绘图实现与 `@ts-nocheck`；保留原名导出；确认 `LlmProcessAnimation.tsx` 无需改动即可通过类型检查。
- [ ] **Step 4（验证）**：执行验证命令速查 t6；Expected：`llmAnimationRenderer.test.ts`、新 app 测试、`llmAnimationScenario.test.ts`、`llmAnimationController.test.ts`、`tests/ui/llmAnimation.test.tsx` 全 PASS；`npm run typecheck:client` 通过。
- [ ] **Step 5（范围自检与报告）**：`git status --short` 确认未改受保护数据管线/组件/共享/UI；写 `task-app-report.md`（7 幕图形清单、动态数据驱动点、文字规则证据、应用篇时长未变声明、测试结果）；不 commit。

**验收要点：** 应用篇 7 幕画面图形优先、说明句在字幕/摘要；编辑/上传/预设/动态数据管线与时长不变；`llmAnimation.test.tsx` 等既有测试原样通过；无旧长句主体；无新依赖。

---

### Task 6: 集成 UI、系列页/浮层/总览页与测试迁移（t7 / graphics-engineer）

**Files（独占写入）:**
- `src/features/animation-series/episodes/index.ts`（最终核对/调整）
- `src/ui/screens/LlmAnimationScreen.tsx`、`src/ui/components/GameAnimationModal.tsx`（仅必要）、`src/styles/llm-animation.css`（仅必要最小样式，选择器 `.llm-anim*`，禁用 `color-mix(`/`:has(`/`@container`/`oklch(`/`light-dark(`）
- `standalone/all-animations.src/main.tsx`（及 `gallery.css` 如需）
- 重建：`standalone/all-animations.html`（`node scripts/build-all-animations.mjs`）
- Tests：`tests/ui/llmAnimationScreen.test.tsx`、`tests/ui/GameAnimationModal.test.tsx`、`tests/ui/gameAnimationOverlay.test.tsx`（场景 id/时长/文案迁移）；新建 `tests/features/animationSeriesIntegration.test.ts`
- 报告：`.superpowers/sdd/graphical-animation-redesign/task-integration-report.md`
- **不得改**：`mechanism/episodes/*` 内部实现、共享框架、应用渲染器、应用数据管线、受保护文件。

**Steps:**
- [ ] **Step 1（集成测试先行）**：写 `tests/features/animationSeriesIntegration.test.ts`：
  - 7 集 `order/id/title/short/conceptTag/tagline/keywords` 与现行值一致，`duration` 为 53/53/53/47/46/52/54；场景表逐项等于 contracts §5（id/title/short/duration/visual）；`validateMechanismEpisode` 全部 `[]`；
  - `mechanism/episodes/*.ts` 无 `占位`/`待绘制`/`TODO`；`src/features/animation-series/**` 无旧四幕 scene id/`ConceptEpisodeScript`/`script:`/`hook`/`breakdown`/`contrast`/`takeaway` 模板痕迹（允许注释中说明“不得使用旧模板”的否定语义需避免触发或测试按代码/标识符精确匹配，确保旧模板零残留）；
  - `episodes/<id>.ts` 仅一行 shim；`episodes/index.ts` 导入 `mechanism/episodes/*`；全动画系列静态扫描无随机/墙钟/网络/存储；
  - 总览页数据：`SERIES_EPISODES.length === 7`、应用预设 2（`PRESETS`）→ 9 卡；每集 duration/scenes 动态；`TOTAL` 在 45–60。
  - 运行确认失败（骨架占位/旧测试断言尚未更新等）。
- [ ] **Step 2（UI/总览源码更新）**：
  - `LlmAnimationScreen.tsx`：剧集目录/详情时长改 `episode.duration`；不再硬编码 `30 秒`；应用篇入口 `7 幕 · 108 秒` 保留（默认灯塔动态 108）；不破坏 testid/行为。
  - `GameAnimationModal.tsx`：核对无旧场景 id/硬编码 30s；必要时最小调整。
  - `all-animations.src/main.tsx`：头部/分区文案改 `每集 45–60 秒 · 5–6 镜`（或由数据推导）；卡片显示 `episode.duration 秒` 与 `episode.scenes.length 幕`；应用篇卡继续 `compileScenario` 动态；9 播放器/键盘隔离/全部播放暂停保持。
- [ ] **Step 3（迁移 UI 测试，保留行为覆盖）**：
  - `tests/ui/llmAnimationScreen.test.tsx`：`30 秒`→各集实际时长；旧 scene id `hook`/`takeaway` 等→新首/末景 id（E01 `tokens-qkv`/`attention-formula` 等）；分幕数量/标题/字幕按新数据重写；保留解锁/已看/搜索/编辑器/上传/键盘/reduced/焦点/不写存档/App 集成全部断言；新增/保留时长显示断言（目录与详情为 45–60 数值）。
  - `tests/ui/GameAnimationModal.test.tsx`、`tests/ui/gameAnimationOverlay.test.tsx`：旧 `data-scene-id` 断言改为新场景 id（按推荐集首景，如 E01 `tokens-qkv`、E02 `full-connect`）；保留搜索/切换/关闭/Esc/焦点/键盘/reduced/预设/应用篇全部行为断言。
  - 运行 GUI 测试 + 集成测试 + 共享测试。
- [ ] **Step 4（重建总览 HTML）**：`node scripts/build-all-animations.mjs`；确认产物存在且无外链（file:// 可用性由 t8 QA 复核），不修改 `standalone/llm-process-animation.html`。
- [ ] **Step 5（全量客户端测试与类型）**：`npm run test:client -- --reporter=dot`、`npm run typecheck`；Expected 全 PASS。修复集成期发现的编译/断言问题（仅本任务文件范围；若需改各集/共享/应用，回报 Captain/architect 按范围处理）。
- [ ] **Step 6（自检与报告）**：检查 `git status --short`（不应改各集模块/应用管线）；写 `task-integration-report.md`（UI/总览变更、测试迁移清单与保留的覆盖点、9 播放器数据、总览 HTML 重建记录、测试/类型结果）；不 commit。

**验收要点：** 系列页/浮层/总览页显示新时长/场景数；9 播放器保留；旧四幕测试断言全部替换为机制断言且行为覆盖不缩水；总览 HTML 重建成功；客户端测试与双类型检查通过。

---

### Task 7: 全量门禁、真实浏览器 QA 与 README（t8 / qa-verifier）

**Files（独占写入）:**
- `README.md`、`standalone/README.md`
- `.superpowers/sdd/graphical-animation-redesign/qa/**`、`qa-tools/**`、`qa-report.md`、`task-qa-report.md`
- 不改产品代码/测试/其它文档。

**Steps:**
- [ ] **Step 1（最终门禁）**：按验证命令速查执行：
  - `npm test`（client + server）
  - `npm run typecheck`（client + server）
  - `build`（TEMP/TMP 重定向）
  - `git diff --check`
  - `git status --short`（核对无越界/受保护文件改动；未提交项为预期产品/文档/QA 文件）
  - 将日志写入 `.superpowers/sdd/graphical-animation-redesign/qa/`（如 `gate-test-client.log`、`gate-test-server.log`、`gate-typecheck.log`、`gate-build.log`、`gate-diff-check.log`）。
  - 静态复核：`package.json` 依赖未变；`standalone/llm-process-animation.html` 未改；既有 spec/plan 未改；无新依赖/外链。
- [ ] **Step 2（重建总览页并确认）**：`node scripts/build-all-animations.mjs` 重新生成（或确认 t7 已生成且与源码同步）；检查 `standalone/all-animations.html` 无 `http(s)://` 外链脚本/样式/字体/图片引用（除文本/注释内既有内容外无外链资源）。
- [ ] **Step 3（真实浏览器 QA：Edge headless + CDP）**：
  - 工具脚本放 `.superpowers/sdd/graphical-animation-redesign/qa-tools/`（参考既有 `.superpowers/sdd/*/qa-tools/` 的 Edge/CDP 写法；必要时启动 dev server 并记录 URL/端口；结束时清理进程）。
  - 场景 A：`file://` 打开 `standalone/all-animations.html`，1600×1000 与 1024×768：等待 9 个播放器挂载；全部播放/暂停；逐个播放器点击播放/暂停并断言 DOM 状态变化；总览页概念卡时长/场景数显示正确；无网络请求/无外链/无 console error/无未捕获异常。
  - 场景 B：游戏内系列主页（经标题页/关卡选择「推理动画」入口）1600×1000 与 1024×768：7 集目录显示各集时长；默认推荐/解锁/已看/搜索回归；逐集点击并截取首/中/终态关键帧（至少 2–3 张/集，覆盖 5–6 幕、机制图形主体、字幕解释、无长文字主体）；断言 tab 数 = 5/6、`data-scene-id` 为契约 §5 值、时长读数与总时长、分幕/上一幕/下一幕/速度/重播/键盘/Space/←/→/R/reduced 初始静帧与 opt-in。
  - 场景 C：游戏内自动/手动浮层：推荐集/应用篇切换、关闭写已看、焦点在 `.llm-anim__play`、搜索隔离、reduced、应用篇预设。
  - 场景 D：应用篇动态回归（月夜灯塔/橘猫窗台、编辑提问/回答、本地上传（合法图片）、非法类型/超限校验、恢复当前图片、应用后重挂载播放、动态时长/token/KV 读数变化与字幕；7 幕图形优先）。
  - 截图命名/存放 `qa/`，结果汇总 `qa/qa-results.json`（检查项/通过状态/断言证据/截图清单/控制台与请求日志）；逐节目检记录（每集画面主体是机制图、无大段文字主体、关键机制元素可见）。
  - 发现失败如实记录 FAIL，不修改产品代码；若为 blocker 在报告中列明并消息 Captain。
- [ ] **Step 4（README 更新）**：
  - `README.md` 更新动画章节（7 集 5–6 镜/45–60s 机制示意图；各集场景数/总时长；共享机制原语与每集 `mechanism/episodes/<id>.ts`；画布短标签/句级解释在字幕摘要；播放器 5–6 分幕；应用篇保留动态编辑/上传/预设/7 幕动态时长；总览页 9 播放器与重建命令；新增 spec/plan/SDD 证据路径）。
  - `standalone/README.md` 在现有顶部总览说明与系列更新段上增量更新（45–60s/5–6 镜机制动画、总览页重建、验证证据路径），保留既有历史记录与未提交增量；保留 `standalone/llm-process-animation.html` 未改声明。
  - 确认无未决标记。
- [ ] **Step 5（报告）**：写 `qa-report.md`（环境、门禁结果、浏览器 QA 矩阵、截图清单、逐集目检结论、应用篇动态回归、已知限制/失败项）与 `task-qa-report.md`；不 commit。

**验收要点：** 门禁全绿证据齐全；9 播放器 / 逐集 / 应用篇 / 系列页 / 浮层 / 键盘 / reduced / file:// 无网络 / 0 console error 均有真实浏览器证据；README 更新准确无未决标记。

---

### Task 8: 独立审查（t9 / reviewer）

**Files（独占写入）:** `.superpowers/sdd/graphical-animation-redesign/review.md`

**Steps:**
- [ ] 按设计规格 AC-GFX-01..07 与 contracts §5/§7/§8 独立核对：7 集场景表/时长/机制内容/画布文字规则/字幕同步/播放器语义；应用篇 7 幕图形化与动态编辑/上传/预设/动态时长保留；系列页/浮层/总览页更新与 9 播放器；测试/QA/文档/README；受保护文件与依赖检查。
- [ ] 独立复跑关键测试与门禁（至少 `tests/features/animationSeriesEpisodes`、`tests/features/animationSeriesIntegration.test.ts`、`tests/ui/*` 动画相关、`npm run typecheck`、`npm run test:client`；必要时复核 build/QA 日志），抽查截图（逐集机制图形主体、无长文字主体、应用篇、系列页、总览页）。
- [ ] 将 verdict（pass / needs_revision / reject）与 findings（blocker/major/minor，含 id/severity/problem/file/line/requiredFix）写入 `review.md`；不改产品/测试/QA/文档；不 commit。若发现 blocker/major，结论必须为 needs_revision/reject（形式化失败），供 t10 修复。

**验收要点：** 审查独立、证据充分、AC 逐条有结论；findings 可执行且带 requiredFix。

---

### Task 9: 修复审查发现、最终门禁与收口报告（t10 / app-engineer）

**Files:** 按 `review.md` finding 范围修改产品/测试文件（越界/受保护文件除外）；写 `.superpowers/sdd/graphical-animation-redesign/final-report.md`、`task-finalize-report.md`。

**Steps:**
- [ ] 逐条处理 `review.md` 的 blocker/major（minor 酌情修复并记录）：先写/改失败测试再修实现；涉及各集/共享/应用/UI 文件按 finding 允许修改；每项记录 finding id、改动、验证证据。
- [ ] 复跑全量门禁：`npm test`、`npm run typecheck`、build（TEMP 重定向）、`git diff --check`；必要时重跑受影响浏览器 QA 截图并更新 `qa/` 补充证据（不改既有 QA 结论文件，仅追加/记录新证据与报告说明）。
- [ ] 核对 7 集+应用篇最终场景/时长/字幕/图形、总览页（如需重建则重跑 `node scripts/build-all-animations.mjs`）、文档同步；检查无残留后台进程、无越界改动、无未决标记。
- [ ] 写 `final-report.md`（改动清单、门禁结果、AC-GFX 逐条通过情况、findings 处置表、已知限制、关键文件哈希、未 commit 声明）与 `task-finalize-report.md`。若存在无法解决的 blocker，明确记录并等待 Captain/用户；不 commit/push。

**验收要点：** 审查 findings 闭环（或明确未决 blocker）；门禁最终全绿；产物/报告/文档一致；无越界/后台进程。

---

## AC-GFX 保障矩阵（测试/QA 对应关系）

| AC | 主要保障 |
|---|---|
| AC-GFX-01 7 集 45–60s、5–6 景、非文字机制图形+随时间变化、无旧模板 | t2 模型/校验/骨架 + 共享测试；t3–t5 逐景 probe（非文本操作/图元/时间变化）+ 场景表锁定 + 无占位/旧模板静态扫描；t7 集成测试；t8 截图 QA；t9 审查 |
| AC-GFX-02 机制内容正确完整、字幕与图形同步 | contracts §5 每集必需机制表 + 关键短标/字幕术语断言（t3–t5）；t8 逐集目检；t9 内容核对 |
| AC-GFX-03 画布短标签/数字/符号；长句只在字幕/摘要；安全区；无随机/墙钟/网络；确定性与 reduced | contracts §3.5 文本规则 + `mechanismProbe.textPolicyViolations` + 静态扫描；t2/t3–t5/t6 测试；t8 QA |
| AC-GFX-04 播放器控制/分幕/速度/重播/键盘/ARIA/焦点；5–6 景；字幕连续 | t2 `conceptController.test.ts`/`conceptEpisodePlayer.test.tsx`；t7 UI 测试；t8 浏览器交互 QA |
| AC-GFX-05 应用篇编辑/上传/预设/动态数据/7 幕/图形优先 | t6 渲染测试（数据管线不改）+ t7 UI 集成测试 + t8 应用篇 QA |
| AC-GFX-06 系列页/浮层/总览页更新、9 播放器、无外链/网络、file:// | t7 UI/总览源码/重建/集成测试；t8 file:// + 9 播放器 QA |
| AC-GFX-07 回归、测试/typecheck/build、自动浮层/无障碍/reduced/重置、新测试与 QA、独立审查/用户视觉确认 | t8 全量门禁 + QA + README；t9 独立审查；t10 修复收口 + final-report；用户最终视觉确认 |

## 风险与注意事项

- **旧模板泄漏**：测试迁移时容易残留“旧四幕可渲染”桥接代码或断言；t2 直接删除旧类型/绘制并在共享测试加静态禁止扫描，t7 集成测试再全局复核。
- **5–6 分幕 DOM/样式**：`ConceptEpisodePlayer` 的 tab 容器与 CSS 需容纳 5–6 项（1600×1000/1024×768 不溢出）；t7 如发现溢出仅做最小 `.llm-anim*` 样式修正，t8 截图确认。
- **Canvas 文本规则执行**：`drawLabel` 安全区/缩字号 + 逐集测试断言无 `…`；chrome 文案走允许清单，避免误报；应用篇保留 chrome 固定文案需在 t6 测试中显式列出。
- **应用篇数据动态性**：新渲染器必须尊重 `decode.duration`/步长/`subBeats`/`terminalFrom` 与字幕时间轴，KV 读数在任意暂停帧与数据一致（沿用原设计口径 E1–E9）；t6 测试覆盖默认/橘猫/自定义/1-token 边界。
- **工作树并行**：t3/t4/t5/t6 并行期间只改各自文件；t2 骨架为并行基础；t7 必须等四路全部完成并确认无占位；不覆盖并行改动。
- **环境**：Windows/PowerShell；build 必须 TEMP/TMP 重定向；QA 进程用完清理；不 commit/push。
