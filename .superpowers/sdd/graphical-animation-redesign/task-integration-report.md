# t7 任务报告：集成新动画、系列页/浮层/总览页与旧测试迁移

- 任务：t7（graphics-engineer），attempt 1
- 依赖：t2/t3/t4/t5/t6 全部 completed；契约 `.superpowers/sdd/graphical-animation-redesign/contracts.md` §8、实施计划 Task 6。
- 结论：7 集最终机制模块已由注册表接入并核对（元数据/场景表/时长 53/53/53/47/46/52/54 全等于契约 §5）；系列页、游戏内浮层、总览页源码文案与数据更新；`standalone/all-animations.html` 已用既有脚本重建；旧动画测试迁移为机制断言并保留行为覆盖；跨流 aria-live 失败已诊断并按真实行为修复测试（非共享层回归）；**`npm run test:client -- --reporter=dot` 118 文件 / 1264 用例全绿**，**`npm run typecheck`（client+server）退出码 0**，`git diff --check` 无输出。
- 未 commit / 未 push。

## 1. t7 改动清单（仅归属文件）

### 产品/页面
- `src/ui/screens/LlmAnimationScreen.tsx`
  - 目录每集时长 `30 秒` → `{episode.duration} 秒`（数据来自 `SERIES_EPISODES`）。
  - 概念集详情 meta：`30 秒` → `{selectedEpisode.duration} 秒` 并新增 `{selectedEpisode.scenes.length} 幕`；该 `<p>` 新增 `data-testid="series-detail-meta"` 供测试断言（不破坏既有 testid/布局，其余标记/行为未改）。
  - 应用篇入口 `7 幕 · 108 秒` 保留；解锁/已看/搜索/编辑器/上传/预设/播放/键盘/reduced 语义未改。
- `standalone/all-animations.src/main.tsx`
  - 由 `SERIES_EPISODES` 推导范围：`CONCEPT_DURATION_MIN/MAX = 46/54`、`CONCEPT_SCENE_MIN/MAX = 5/6`、`CONCEPT_RANGE_LABEL = 每集 46–54 秒 · 5–6 幕`（不再硬编码）。
  - 头部导语 `（7 集 × 30 秒）` → `（7 集 · 每集 46–54 秒 · 5–6 幕）`；分区 meta `每集 30 秒 · 4 幕 · …` → `{CONCEPT_RANGE_LABEL} · 一个短片只讲透一个基础概念`；卡片 meta `4 幕` → `{episode.scenes.length} 幕`（时长仍为 `{episode.duration} 秒`）。
  - 保留 7 概念卡 + 2 应用预设 = 9 播放器、`APP_CARDS` 动态编译时长、全部播放/暂停、键盘隔离与离线单文件结构；应用篇卡 `card.sceneCount`/`约 {durationSeconds} 秒` 不变。
- `standalone/all-animations.html`：运行既有 `node scripts/build-all-animations.mjs` 重新生成（414.2 KiB / 424,140 bytes；53 modules transformed）。构建脚本/源码未改；未修改 `standalone/llm-process-animation.html`。
- 未改动（核对通过）：`src/features/animation-series/episodes/index.ts` 已指向 `../mechanism/episodes/*`；`src/ui/components/GameAnimationModal.tsx` 无旧场景 id/30 秒硬编码，行为与文案保持；`src/styles/llm-animation.css` 无需追加样式（现有 `.llm-anim__scene-tabs` 已 `flex-wrap`，紧凑样式对 5–6 个 tab 生效）。

### 测试迁移与新增
- **`tests/ui/conceptEpisodePlayer.test.tsx`（跨流 finding 修复，仅 1 处用例）**
  - 诊断：t3/t6/t2 观察到的失败用例「父组件重渲染且动画状态已推进时不改写字幕（保护 aria-live）」**不是共享 `ConceptEpisodePlayer` 回归**——实测 52 帧后 `data-t=5.10`、DOM 字幕为真实 E01 首景第 3 条（`再看 K：…`，4.2–6.8s），共享层行为正确；失败原因是 t2 骨架首景仅有 2 条占位字幕（分界 5.0s），旧断言硬编码 `captions[1]`。
  - 修复：改为数据驱动——读取根节点 `data-t`（断言 `5.10`），用 `conceptCaptionAt(scene0, advancedT)` 计算期望字幕，并断言与 `scene0.captions` 中覆盖该时刻的条目一致；重渲染后字幕不变、`MutationObserver` 记录 0 次变更。**未修改共享播放器/控制器/渲染器，未削弱 aria-live 语义**（用例通过）；不修改 E01 字幕节拍。
- **`tests/ui/GameAnimationModal.test.tsx`**
  - 旧四幕 id 迁移：`hook` → E01 首景 `tokens-qkv`（默认/搜索/切回/键盘用例）；`breakdown` → E01 第 2 景 `qk-scores`（ArrowRight）；切到第 2 集后首景 → E02 首景 `full-connect`；reduced 首景终态 `data-t` `6.00` → `10.00`（E01 首景 10s）。
  - 新增结构断言：默认浮层概念播放器 `concept-anim-scene-counter` 为 `01 / 06`、分幕按钮数量 = `SERIES_EPISODES[0].scenes.length`（6）。其余焦点/搜索/切换/预设/Esc/不写存储/行为覆盖全部保留。
- **`tests/ui/llmAnimationScreen.test.tsx`**
  - `driveConceptToEnd()` 改为按帧队列循环到清空（上限 700 帧，覆盖最长 60s；不再假设 30s/320 帧）。
  - 目录断言 `30 秒` → `${ep.duration} 秒`；新增详情 meta 断言（`53 秒`、`6 幕`）与默认首集结构断言（`data-scene-id=tokens-qkv`、计数 `01 / 06`、6 个分幕 tab）。
  - 旧 id 迁移：默认/搜索用例 `hook` → `tokens-qkv`；播到终点 `takeaway` → `attention-formula`（并断言 `data-playing=false`）；切换到第 2 集首景 `hook` → `full-connect`。
  - 解锁/已看/搜索/编辑器/上传/预设/键盘/reduced/App 集成/样式与静态约束等全部行为断言保留。
- **`tests/ui/gameAnimationOverlay.test.tsx`**：核对无旧场景 id/30 秒/4 幕硬编码（均按 `SERIES_EPISODE_IDS` 与动态数据断言），无需改动；全量运行通过，行为覆盖保留。
- **`tests/features/animationSeriesIntegration.test.ts`（新建）**
  - 7 集最终元数据/顺序/关键词/时长（53/53/53/47/46/52/54）/场景表（id/title/short/duration/visual 逐项 = 契约 §5）/字幕连续覆盖/`validateMechanismEpisode` 返回 `[]`/时间线 `totalDuration` 与确定性。
  - 每集模块仅导入 `../../types` + `../kit`（或 `../theme`）；`mechanism/**` 与各集模块无 `占位`/`待绘制`/`TODO`/`FIXME`；`forbiddenApiViolations`（rAF 仅 controller/player）；无 `@ts-nocheck`。
  - 旧 `episodes/<id>.ts` 仅一行 shim；`episodes/index.ts` 指向 `mechanism/episodes/*`；`src/features/animation-series/**` 旧四幕类型/常量/场景 id/`script:` 零残留（扫描时仅剔除 `timeline.ts` 的 `LEGACY_SCENE_IDS` 校验拒绝清单声明行，契约 §2.1 要求）。
  - 总览数据：7 集 + `PRESETS` 2 个（月夜灯塔/橘猫窗台）= 9 播放器；概念集 45–60s、5–6 幕；应用预设编译成功、7 幕且动态时长 > 60s（未压缩，保留 108s 级别）。
  - 总览源码无 `30 秒`/`7 集 × 30`/`每集 30`/`>4 幕<` 硬编码，含动态推导与数据绑定；系列页/浮层源码无 30 秒/旧场景 id；`standalone/all-animations.html` 存在（>150KB）、含 `推理动画总览`/`tokens-qkv`/`kv-cache-generation`/`月夜灯塔`、无外链 `<script src>`/`<link href>`/`@import url(`。

## 2. 旧四幕测试替换与保留覆盖说明

- 7 个单集测试已由 t3–t5 重写为机制断言（场景表锁定、字幕/摘要术语、`probeSceneDraw` 非文本操作/时间变化/文本规则/关键短标签/无 `…`/无字幕整句、静态扫描）；t7 复核其不含旧四幕脚本/渲染断言。
- UI 测试中旧四幕断言（`hook`/`breakdown`/`takeaway`、`30 秒`、`4 幕`、`6.00`）全部替换为新机制场景 id、真实时长/幕数与数据驱动逻辑；未保留“旧模板仍可渲染”的空壳/假通过用例。
- 回归测试 `tests/ui/llmAnimation.test.tsx`、`tests/features/llmAnimationScenario.test.ts`、`tests/features/llmAnimationController.test.ts`、`tests/features/animationSeriesProgress.test.ts`、`tests/storage/gameAnimationSeen.test.ts` 等全量通过。

## 3. 验证命令与结果（仓库根 `D:\LLM模拟器`）

| 命令 | 结果 |
|---|---|
| `npx vitest run tests/features/animationSeriesIntegration.test.ts tests/features/animationSeriesData.test.ts tests/ui/llmAnimationScreen.test.tsx tests/ui/GameAnimationModal.test.tsx tests/ui/gameAnimationOverlay.test.tsx tests/ui/conceptEpisodePlayer.test.tsx --reporter=dot` | 通过：`Test Files 6 passed (6)`，`Tests 94 passed (94)` |
| `npm run test:client -- --reporter=dot` | 通过：`Test Files 118 passed (118)`，`Tests 1264 passed (1264)`，退出码 0 |
| `npm run typecheck` | 通过：`typecheck:client` + `typecheck:server` 退出码 0 |
| `node scripts/build-all-animations.mjs` | 通过：53 modules transformed，`Built standalone\all-animations.html (414.2 KiB)`，退出码 0 |
| `git diff --check` | 通过：无输出，退出码 0 |
| `git status --short` | 仅本任务归属文件 + t1–t6 既有改动 + 既有未提交工作树文件；未改各集内部实现/共享框架/应用渲染器/受保护文件 |

重建产物核对：`standalone/all-animations.html` 大小 424,140 bytes；不再含旧 `7 集 × 30 秒`/`每集 30 秒` 文案（剩余 2 处 `4 幕` 均为应用预设字幕「第 4 幕 嵌入合流」的正常文本）；无外链 `<script src>`/`<link href>`/`@import url(`；包含 `推理动画总览`、`tokens-qkv`、`kv-cache-generation`、`月夜灯塔`。真实 `file://` 浏览器行为由 t8 QA 复核。

## 4. 未决事项 / 交接 t8

- 无阻塞项。t8 可按计划执行全量门禁（`npm test`、`npm run typecheck`、build、`git diff --check`、`git status --short`）与真实 Edge headless 浏览器 QA（含 `file://` 打开重建后的 `standalone/all-animations.html`、9 播放器可播停、系列页/浮层/逐集/应用篇动态回归）。
- CSS 未改动，5–6 个分幕 tab 依赖既有 `flex-wrap` 与紧凑样式；如浏览器 QA 在 1024×768 发现溢出/换行问题，t10 可按 finding 做最小 `.llm-anim*` 样式修复。
- `standalone/README.md` 的既有未提交增量保留未动，由 t8 增量更新 README。
