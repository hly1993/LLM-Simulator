# t2 任务报告：机制图形原语、场景框架与播放器/时间线适配

- 任务：t2（graphics-engineer），attempt 1
- 依赖：t1 契约（`.superpowers/sdd/graphical-animation-redesign/contracts.md`）与实施计划（`docs/superpowers/plans/2026-12-16-graphical-animation-redesign.md`）
- 结论：共享机制框架、数据模型、时间线、控制器、播放器、7 集骨架、测试基建与共享测试已完成；共享测试 **6 文件 / 87 用例全绿**；`src/**` 严格类型检查通过（`tsc` 退出码 0）。**`npm run typecheck:client` 仍有 7 个文件报错，全部是 t3/t4/t5 独占的旧单集测试（`tests/features/animationSeriesEpisodes/*.test.ts`）引用已删除的旧模型**（见 §6，越界修复需由各集作者重写测试完成）。
- 未 commit / 未 push。

## 1. 改动清单（仅本任务归属文件）

### 新建
- `src/features/animation-series/mechanism/theme.ts`：`CANVAS_W/H=1600/900`、`STAGE={x:80,y:144,w:1440,h:648,right:1520,bottom:792}`、`CANVAS_TEXT_MAX_CODEPOINTS=20`、`FONT_STACK`、`COLORS`（含 `void/bg/panel/panel2/grid/line/lineSoft/text/textDim/textFaint/context/attention/output/image/trust/risk`）、`Tone`/`toneColor`、`withAlpha`/`mixHex`、`clamp/clamp01/lerp/easeOutCubic/easeInOutCubic/fadeIn/progress01/windowEnvelope/pulse01`、`LabelOptions`/`LabelRect`/`drawLabel`；另导出 `fitLabelText`/`labelSafeWidth`/`FittedLabel` 供 `kit` 与 `chrome` 复用（不改变公开契约）。`drawLabel` 内容字号下限强制 16、超宽先缩字号再截断加 `…`，`maxWidth` 同时受安全区约束。
- `src/features/animation-series/mechanism/kit.ts`：`export * from './theme'` + 全部契约原语与几何辅助：
  - `Point/Rect`、`pointOnPolyline`、`arcControlPoint`、`arcPointAt`
  - `panel`、`block`、`tokenChip`
  - `vectorBar`、`vectorStack`（默认 cellW 16 / cellH 30 / gap 3 / rowGap 10 / labelSize 18）
  - `matrixGrid`（默认 cellW 52 / cellH 44 / gap 6 / labelSize 18 / cellRadius 4；`cellRect` 几何查询）
  - `histogram`（柱形 reveal 自左向右生长；`highlightRange` 色带；`markers` 虚线指针 + 短标签）
  - `layerStack`（下标 0 = 最底层；默认 L1..Ln；`labelSide` left/right/inside；`labelWidth` 默认 64）
  - `cacheGrid`（默认 cellW 11 / cellH 26 / gapX 2 / gapY 6；`fillOrder` column/row；`filledCells = floor(fill*rows*cols)`；`newCol`/`highlightRow` 高亮；行/列标签；`cellRect` 几何查询）
  - `residualLane`（默认 bow=80；`plus` 时 `to` 处画 ⊕ 节点、曲线结束于节点边缘；返回 `{start,control,end}`）
  - `arc`（默认 bow=-60；`weight` 映射线宽 `1.5+8.5*clamp01(weight)`；`lineWidth` 可覆盖；progress 部分曲线，箭头在 progress=1 绘制；标签沿法线偏移）
  - `ring`、`flowArrow`（折线按长度 progress 流动）、`pulse`（返回当前位置；默认 trail 0.12 / glow 16）
  - `nodeGraph`（先边后节点，返回 `{id:{x,y}}`；缺失端点跳过；节点标签可用宽度至少 120 防止常见短词被截断）
  - `codeLabel`（药丸底 `pill` 或 `active>0`，文本只绘制一次，截断/对齐/返回 `LabelRect` 与 `drawLabel` 一致）
  - 每个原语：`enter()` 统一 save + alpha/dim 处理 + `setLineDash([])`，结尾 restore；空输入安全（不抛错）；确定性。
  - 契约未明确的默认值按上列选定（均保持 ≥16 内容字号与安全区约束），供 t3–t5/t6 知悉。
- `src/features/animation-series/mechanism/chrome.ts`：`CHROME_DISCLAIMER`（`教学示意 · 非真实模型参数 · 每个短片只讲一个概念`）、`CHROME_PAUSE_HINT`（`已暂停 · 按空格或点播放继续`）、`chromeSeriesLabel`/`chromeSceneLabel`（`LLM 基础概念 · 0N / 07`、`NN / 0M · short`）、`drawMechanismBackground`（深空底/顶部信息带 y0–126/80px 网格/径向柔光/非 reduced 的确定性扫描线）、`drawMechanismChrome`（页眉/分隔线 y=126/全局分段进度条 y=812 h=8/场景分隔/底部声明 y=858）、`drawMechanismPauseHint`（y=736 药丸、文字 y=760、字号 24）。chrome 文本经 `fitLabelText` 在安全区宽度内可缩字号（下限 16），固定 7 集不触发截断。
- `src/features/animation-series/mechanism/renderer.ts`：`MechanismRenderFrameOptions`、`MechanismRenderer`、`createMechanismRenderer(episode, timeline?)`。每帧：save → 状态重置 → `clearRect` + `COLORS.void` 满幅 → 背景/chrome → 解析场景（`sceneId` 优先，否则 `sceneIndex` 钳制）→ `t` 钳制 `[0,duration]`（非法按 0）→ `ctx.rect(STAGE)+clip` 并设内容默认值 → `episode.drawScene(ctx,{scene,sceneIndex,sceneCount,t,duration,reduced})` → 解裁剪 → `showPauseHint` 时暂停提示 → restore。
- `src/features/animation-series/mechanism/episodes/{attention,self-attention,transformer,tokens-embeddings,positional-encoding,ffn-residual-layernorm,kv-cache-generation}.ts`：7 个**占位骨架**（元数据沿用旧值；场景表/时长按契约 §5 锁定；占位 captions/summary 连续覆盖；极简占位 `drawScene`：面板 + `占位画面`/`待绘制` 短标签 + `?` token 块 + 随时间变化的向量条）。不含各集最终机制；占位标记 `占位` 出现 19–22 次/文件，t3–t5 必须整文件替换并清零。
- `tests/helpers/mechanismProbe.ts`：`MechanismFrameProbe`、`probeSceneDraw(episode, scene, t, {reduced?, sceneIndex?})`、`probeMechanismFrame(episode, sceneIndex, t, {reduced?, showPauseHint?})`、`nonTextDigest`（长度 + FNV-1a 32 位）、`textPolicyViolations(records, {allowTexts?}?)`（单行/≤20 code point/无 `。！？；\n`/无 `…`/字号≥16/锚点与整体宽度在安全区；可 allowlist chrome 文案）、`forbiddenApiViolations(source, {allowRaf?})`（Math.random/Date.now/new Date(/performance.now/fetch/XMLHttpRequest/localStorage/sessionStorage/setTimeout/setInterval/WebSocket；默认并禁 rAF/cancelAnimationFrame）、`nonTextOpSummary(ops)`（count + kinds）。
- `tests/features/mechanismKit.test.ts`（新建，含 canvasMock 变换栈/记录测试）与 `tests/features/mechanismRenderer.test.ts`（新建，替代已删除的 `tests/features/conceptRenderer.test.ts`）。

### 修改
- `src/features/animation-series/types.ts`：按契约 §2 重写为机制分镜数据模型；旧常量/类型（旧四幕 id、旧时长、旧 script 类型）全部移除。
- `src/features/animation-series/timeline.ts`：`buildConceptTimeline(episode)`（派生 number、深拷贝 captions、sum 为 totalDuration、不修改入参）、`validateMechanismEpisode(episode)`（中文错误列表，覆盖契约 §2.1 全部校验：元数据/总时长/场景数 5–6/单景 4–12/id 与 visual 唯一且非旧模板值/标题短标签摘要非空/captions 连续覆盖/总时长一致/drawScene 为函数）、`conceptCaptionAt(scene,t)`（语义不变）。注意：`LEGACY_SCENE_IDS` 是契约 §2.1 要求的拒绝清单，位于 `timeline.ts` 顶部；静态扫描时需仅剔除该声明行（本任务测试已如此处理，t7 集成测试请同样处理或采用等价精确扫描）。
- `src/features/animation-series/conceptController.ts`：场景 id → `string`、任意场景数；逻辑逐条保留（唯一 rAF/dt clamp 0.1×speed/跨幕重置 t=0/末幕终点停表并只触发一次 onEnd/play 终点语义/navTo/reduced+optIn/setReduced/setSpeed/goTo RangeError/destroy/不写全局存储）。`conceptCaptionAt` 改为从 `timeline.ts` 重导出（保持旧 import 路径兼容）。
- `src/features/animation-series/conceptRenderer.ts`：仅薄转发（`createMechanismRenderer as createConceptRenderer` + 类型别名），旧四幕绘制代码全部删除（由 885 行降为 5 行）。
- `src/features/animation-series/ConceptEpisodePlayer.tsx`：改用 `createMechanismRenderer(episode, timelineNow)` 与 `buildConceptTimeline`；分幕由 `timeline.scenes.map` 渲染（5–6 个）、计数 `NN / 0M`、标题 `NN · title`、canvas aria-label/fallback、`data-*`、键盘隔离、rAF 生命周期、reduced/opt-in、父组件重渲染保护 aria-live 全部保持；仅修正 `noUncheckedIndexedAccess` 下场景数组下标访问。
- `src/features/animation-series/episodes/{attention,self-attention,transformer,tokens-embeddings,positional-encoding,ffn-residual-layernorm,kv-cache-generation}.ts`：各改为一行 `export { default } from '../mechanism/episodes/<id>';` 兼容 shim。
- `src/features/animation-series/episodes/index.ts`：注册表改从 `../mechanism/episodes/*` 导入；`SERIES_META`/`APP_EPISODE` 不变。
- `tests/helpers/canvasMock.ts`：增量实现真实变换栈（save/restore 恢复 transform/全部属性/lineDash）、`__textRecords`（文本、变换后锚点 x/y、测量宽度、字号、font、align、baseline、alpha）、`__nonTextOps`（fillRect/strokeRect/rect/arc/ellipse/moveTo/lineTo/quadraticCurveTo/bezierCurveTo/fill/stroke/clip/drawImage/setLineDash，含变换后坐标且数值 2 位小数；fillText/strokeText 不计入）；保留旧 `__texts`（文本）与 `__ops`（仅 save/restore）；`installCanvasMock`/`asCanvasContext`/`createMockContext` 旧签名不变。
- `tests/features/animationSeriesData.test.ts`：重写为 7 集元数据/场景表/目标时长（53/53/53/47/46/52/54）锁定、校验通过、时间线确定性/深拷贝/不改入参、校验错误用例（元数据、时长、场景数、重复/旧模板 id、字幕连续等）、旧模板零残留（剔除 `timeline.ts` 的 `LEGACY_SCENE_IDS` 拒绝清单声明行）、禁止 API 静态扫描、旧 episodes 一行 shim 与 index 指向断言。
- `tests/features/animationSeriesSearch.test.ts`：仅夹具迁移到新 `SeriesEpisode`（无 script，新增场景/绘制占位）与断言表述（不匹配场景/字幕/摘要）；搜索语义断言全部保留。
- `tests/features/conceptController.test.ts`：改用 E01（6 景 53s）与 E04（5 景 47s）骨架时间线；保留原有全部语义用例并更新场景 id/时长/终点帧数（6 景 53s：151 帧 → 266 帧等）。
- `tests/ui/conceptEpisodePlayer.test.tsx`：改用 E01（6 景 53s）骨架；6 个分幕 tab、`01 / 06`、`03 / 06 · 短标签`、画布 chrome 文案、`data-scene-id` 新 id、无旧四幕文案/说明句不进画布；保留全部控制/键盘/焦点/reduced/opt-in/生命周期/切换/aria-live 断言，rAF 推进改为 266 帧到 `attention-formula` t=7.00。
- 删除 `tests/features/conceptRenderer.test.ts`（旧四幕渲染测试，覆盖迁入 `mechanismRenderer.test.ts`）。

## 2. 骨架场景表 / 时长确认（与契约 §5 一致，已由共享测试锁定）

| 集 | id | 场景数 | 总时长 | 场景 id（秒） |
|---|---|---|---|---|
| E01 | attention | 6 | 53 | tokens-qkv(10), qk-scores(9), softmax-weights(10), weighted-sum(9), uniform-vs-attention(8), attention-formula(7) |
| E02 | self-attention | 6 | 53 | full-connect(9), score-matrix(9), multi-head-split(10), head-outputs(9), parallel-relations(9), summary(7) |
| E03 | transformer | 6 | 53 | input-layer(9), transformer-block(10), layer-stack(9), output-head(9), overview(9), wrap-up(7) |
| E04 | tokens-embeddings | 5 | 47 | text-to-tokens(10), embedding-lookup(10), vector-space(10), sequence-matrix(9), wrap-up(8) |
| E05 | positional-encoding | 5 | 46 | order-lost(9), position-waves(10), add-position(10), order-restored(10), wrap-up(7) |
| E06 | ffn-residual-layernorm | 6 | 52 | enter-sublayer(8), layernorm-dist(10), ffn-expand(9), residual-merge(9), stability-compare(9), wrap-up(7) |
| E07 | kv-cache-generation | 6 | 54 | prefill(9), first-token(10), cache-reuse(10), recompute-vs-cache(10), cache-growth(9), wrap-up(6) |

元数据 `order/id/title/short/conceptTag/tagline/keywords` 逐项沿用旧 `episodes/<id>.ts` 现值（含中文引号），`validateMechanismEpisode` 均为 `[]`；每景 captions 2 条（占位，按 duration/2 分界）、summary 非空（占位）。占位 `drawScene` 在 `t=duration` 终态满足 ≥8 非文本操作、≥2 类图元、短标签/安全区/无 `…`。

## 3. 给 t3–t5 与 t6 的使用说明

- 单集模块只从 `../../types`（类型）与 `../kit` 导入；`drawScene(ctx, { scene, t, duration, reduced })` 只画舞台内主体机制图（渲染器已 crop 到 `x∈[80,1520], y∈[144,792]`）；说明句不要画到画布，只放 captions/summary。
- 可用原语：`panel/block/tokenChip/vectorBar/vectorStack/matrixGrid/histogram/layerStack/cacheGrid/nodeGraph/arc/ring/flowArrow/residualLane/pulse/codeLabel`；文本统一走 `drawLabel`/`codeLabel` 或原语的标签参数；颜色用 `COLORS`/`toneColor`/`withAlpha`/`mixHex`；缓动用 `fadeIn/progress01/windowEnvelope/pulse01`。
- 测试基建：`tests/helpers/mechanismProbe.ts` 的 `probeSceneDraw/probeMechanismFrame/nonTextDigest/textPolicyViolations/forbiddenApiViolations/nonTextOpSummary`；`tests/helpers/canvasMock.ts` 带真实变换栈与 `__textRecords/__nonTextOps`。测试建议按契约 §6.2 在 `0.25d/0.65d/d` 与 reduced 终态取样，`nonTextOpSummary` 终态 ≥20 条且 ≥3 类；`textPolicyViolations` 为空；`nonTextDigest` 时间采样变化；同输入二次绘制记录深相等。
- 骨架文件当前含 `占位` 标记（19–22 处/文件）与占位 caption/summary；作者**整文件替换**并移除全部占位文案（t7 集成测试将断言零占位）。
- 应用篇 t6：从 `src/features/animation-series/mechanism/kit` 只读复用主题/原语与 `fitLabelText` 等；`createAppGraphRenderer` 的 chrome 仍可沿用应用自身固定文案（不依赖概念 chrome）。
- 注意：`drawLabel` 在最小字号 16 仍超宽时会截断并加 `…`；实际剧集/应用帧测试必须断言无 `…`（超长标签请缩小字号参数、拆成多个短标签或加宽容器）。

## 4. 验证命令与结果

### 4.1 共享测试（t2 指定命令）— 通过
```powershell
npx vitest run tests/features/animationSeriesData.test.ts tests/features/animationSeriesSearch.test.ts tests/features/mechanismKit.test.ts tests/features/mechanismRenderer.test.ts tests/features/conceptController.test.ts tests/ui/conceptEpisodePlayer.test.tsx --reporter=dot
```
结果：`Test Files 6 passed (6) / Tests 87 passed (87)`，退出码 0。

覆盖要点：
- canvasMock：变换栈/文本记录/非文本操作/旧语义兼容；`textPolicyViolations` 违规与通过用例。
- theme：常量/颜色/缓动/`drawLabel` 缩字号、截断 `…`、安全区、空文本、alpha 相乘、状态平衡。
- kit：每个原语确定性（两次绘制记录深相等）、save/restore 平衡、不泄漏 ctx 状态、几何返回值、reveal/progress/填充顺序/标记与色带/⊕ 节点/空输入安全。
- renderer：5 景与 6 景夹具、chrome 文本（含 `NN / 05`、`NN / 06 · short`、底部声明）、分段进度条分隔位置（6×9s：319/559/799/1039/1279）、暂停提示仅 showPauseHint（y=760 药丸）、reduced 无扫描线且文本一致、同输入两次完全一致、场景解析（id 优先/索引钳制/NaN）、t 钳制、sceneIndex/sceneCount/reduced 入参、舞台 clip 先于 drawScene、ctx 状态恢复、conceptRenderer 薄转发逐项一致；固定 7 集骨架整帧无 `…`、全部文本位于 `[80,1520]`、无字幕/摘要整句进入画布、骨架 drawScene 满足内容文本规则与非文本操作下限；静态扫描禁止 API 与旧模板标记零残留。
- data：7 集元数据/场景表/目标时长锁定、`validateMechanismEpisode` 通过、校验错误用例（元数据/总时长/场景数/单景时长/重复 id 与 visual/旧模板值/字段空/字幕首条/连续性/末条/空文本/to<=from/drawScene 非函数）、时间线确定性/不修改入参/深拷贝、一行 shim、index 指向、禁止 API 扫描。
- search：全部原语义用例（空查询/大小写/AND/编号/字段边界/不匹配场景内容/不修改入参/确定性）。
- controller：6 景夹具全部时钟/跨幕/终点/onEnd 一次/play 终点/navTo/reduced+optIn/setReduced/setSpeed/goTo 非法 RangeError/destroy/冻结快照/getCaption；5 景夹具自由场景数；`conceptCaptionAt` 左闭右开/空缺回退/空字幕。
- player：6 个分幕 tab、`01 / 06`、`03 / 06` 文案、`data-*`、ARIA/describedby/fallback、键盘隔离、Space/←/→/R、速度循环、266 帧到末幕终态（onSceneChange 5 次、onEnd 一次）、reduced 初始终态/opt-in/属性变化/系统偏好/不写存储、卸载取消、episode 切换、父组件重渲染 aria-live 保护、无旧四幕 id/文案、无编辑上传预设。

### 4.2 类型检查 — 部分受阻（非本任务可改范围）
```powershell
npm run typecheck:client
```
- 报错仅出现在以下 7 个文件（t3/t4/t5 独占的旧单集测试，仍引用已按契约删除的旧 `script` / `ConceptEpisodeScript` / 旧四幕 `createConceptRenderer(timeline)`）：
  - `tests/features/animationSeriesEpisodes/attention.test.ts`（16）
  - `tests/features/animationSeriesEpisodes/self-attention.test.ts`（7）
  - `tests/features/animationSeriesEpisodes/transformer.test.ts`（39）
  - `tests/features/animationSeriesEpisodes/tokens-embeddings.test.ts`（13）
  - `tests/features/animationSeriesEpisodes/positional-encoding.test.ts`（29）
  - `tests/features/animationSeriesEpisodes/ffn-residual-layernorm.test.ts`（36）
  - `tests/features/animationSeriesEpisodes/kv-cache-generation.test.ts`（20）
- 本任务共享测试/渲染器/控制器/播放器/`src/**` 均无类型错误：临时 tsconfig（仅 `include: src`）运行 `npx tsc --noEmit` 退出码 **0**（临时配置已删除，未改 `tsconfig*.json`）。
- 原因：`tsconfig.json` 的 `include` 含 `tests`；按契约 t2 不得修改各集作者的测试文件，作者任务（t3–t5）必须重写这些旧测试为机制断言，重写后 `typecheck:client` 即会通过。**需 Captain 知悉这一并行期过渡状态；无需 t2 改动他人文件。**

### 4.3 全量客户端测试（信息性）
`npm run test:client -- --reporter=dot`：`Test Files 9 failed | 107 passed (116)`、`Tests 64 failed | 1081 passed (1145)`。失败全部为**预期过渡项**：
- 7 个旧单集测试文件（同上，t3–t5 将整文件重写）。
- `tests/ui/GameAnimationModal.test.tsx`、`tests/ui/llmAnimationScreen.test.tsx`（t7 独占迁移：旧 `data-scene-id="hook"`、硬编码 `30 秒` 等断言）。
- 其它 107 个测试文件（含 `animationSeriesProgress`、`llmAnimation*`、`workbench*`、`gameAnimationOverlay` 等）均通过，未发现共享层引入的额外回归。

### 4.4 仓库自检
- `git diff --check`：无输出，退出码 0。
- `git status --short`：本任务改动仅落在归属文件（`src/features/animation-series/{types,timeline,conceptController,conceptRenderer,ConceptEpisodePlayer,episodes/*,mechanism/**}`、`tests/helpers/{canvasMock,mechanismProbe}.ts`、上述共享测试、测试报告）；`tests/features/conceptRenderer.test.ts` 已删除；另含既有未提交工作树文件（`standalone/README.md`、`docs/superpowers/{plans,specs}` 新文档、`posters/`、`scripts/build-all-animations.mjs`、`standalone/all-animations.{html,src/}`），未回退/未改动。
- 静态 grep（新 `mechanism/**`、`types.ts`、`timeline.ts`、shims）：无 `Math.random/Date.now/new Date(/performance.now/localStorage/sessionStorage/setTimeout/setInterval/requestAnimationFrame/@ts-nocheck`；旧四幕类型/常量/场景 id 在源码中零残留（除 `timeline.ts` 的 `LEGACY_SCENE_IDS` 校验拒绝清单声明行）。

## 5. 未决事项 / 交接
1. **旧单集测试与两个 UI 测试的过渡性失败**：分别由 t3–t5 重写与 t7 迁移，已在 §4.2/§4.3 列明；建议 Captain 在派发 t3–t5 时要求同步替换 `tests/features/animationSeriesEpisodes/*.test.ts`（这会使 `typecheck:client` 恢复通过），派发 t7 时迁移两个 UI 测试。
2. **静态扫描对 `timeline.ts` 拒绝清单的例外**：集成测试（t7）与审查（t9）请沿用“仅剔除 `const LEGACY_SCENE_IDS = new Set([...]);` 声明行”的精确扫描，或直接校验其余源码零旧模板标记；`timeline.ts` 中该清单是契约 §2.1 校验的必需数据。
3. 无其它阻塞；t3/t4/t5/t6 可立即基于 `mechanism/kit`、`mechanism/theme`、`mechanismProbe`、骨架与 shim 并行开工。
