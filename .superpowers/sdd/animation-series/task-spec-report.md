# t1 任务报告：定稿 LLM 基础概念短片系列规格、剧集清单与实现计划

- 任务：t1 [spec]（attempt 1，attempt_id `f6b8cabc-2b16-4bf6-baab-c1bc9538c363`）
- 负责人：curriculum-designer（课程设计与规格）
- 日期：2026-12-16
- 范围：只写文档；未修改产品代码；未 commit/push。

## 1. 交付物

| 文件 | 动作 | 行数 | 内容 |
|---|---|---|---|
| `docs/superpowers/specs/2026-12-16-animation-series-design.md` | 重写（取代旧草稿） | 728 | LLM 基础概念短片系列设计规格：7 集固定清单、每集脚本大纲、共享 4 幕模板/渲染器/播放器契约、每集独立文件与并行分工、解锁/已看/搜索规则、系列主页与游戏内系列浮层、GameScreen/App 集成、应用篇兼容、文件结构、AC、验证命令、风险 |
| `docs/superpowers/plans/2026-12-16-animation-series.md` | 新建 | 602 | 可勾选实现计划：团队任务映射、Global Constraints、File Structure、Review Focus、验证命令速查、Task 1–19（TDD 顺序、文件归属、测试断言与命令） |
| `.superpowers/sdd/animation-series/task-spec-report.md` | 新建 | — | 本报告 |

## 2. 已阅读的现状材料

- 旧系列草稿 `docs/superpowers/specs/2026-12-16-animation-series-design.md`（按游戏 C1–C6 六概念规划，已被本次重写取代）。
- 路线 B 规格/计划：`docs/superpowers/specs/2026-12-16-llm-animation-game-integration-design.md`、`docs/superpowers/specs/2026-12-16-game-animation-auto-overlay-design.md`、`docs/superpowers/plans/2026-12-16-game-animation-auto-overlay.md`。
- 现有实现：`src/features/llm-animation/{types.ts,controller.ts,LlmProcessAnimation.tsx,presets.ts,renderer.ts}`、`src/ui/screens/{LlmAnimationScreen.tsx,GameScreen.tsx,TitleScreen.tsx,LevelSelectScreen.tsx}`、`src/ui/components/GameAnimationModal.tsx`、`src/storage/gameAnimationSeen.ts`、`src/App.tsx`、`src/levels/index.ts`、`src/storage/progress.ts`、`src/storage/save.ts`、`src/styles/{tokens.css,llm-animation.css}`、`src/features/llm-animation/lighthouseAuthored.ts` 的引用关系。
- 现有测试与基建：`tests/setup.ts`、`tests/ui/{llmAnimationScreen,GameAnimationModal,gameAnimationOverlay,llmAnimation}.test.tsx`、`tests/storage/gameAnimationSeen.test.ts`、`tests/features/llmAnimation*.test.ts`、`tests/helpers/{appHarness,fixtures,canvasMock}.ts*`、`tests/ui/helpers.tsx`、`package.json`。
- 团队状态 `team.json`（只读）：确认 t2–t6 的职责与依赖；队长补充消息要求把共享引擎与每集内容拆开、每集独立文件以支持并行作者。

## 3. 定稿的设计决策

### 3.1 系列与固定 7 集（一集一个基础概念）

标题：**LLM 基础概念短片系列**（`SERIES_META`）；固定 7 集、每集 30 秒、4 幕共享模板（`hook` 6s / `breakdown` 10s / `contrast` 8s / `takeaway` 6s）：

| 集 | id | 标题 / 唯一概念 | 解锁 |
|---|---|---|---|
| 01 | `attention` | 注意力机制：模型如何“看重点” | 默认 |
| 02 | `self-attention` | 自注意力与多头注意力：词与词互相打分 | 通关 `level-1` |
| 03 | `transformer` | Transformer 架构：一层层堆起来的积木 | 通关 `level-2` |
| 04 | `tokens-embeddings` | 词元与嵌入：文字怎样变成向量 | 通关 `level-3` |
| 05 | `positional-encoding` | 位置编码：词序从哪里来 | 通关 `level-4` |
| 06 | `ffn-residual-layernorm` | 前馈网络、残差与层归一化：每层的加工与稳定器 | 通关 `level-5` |
| 07 | `kv-cache-generation` | KV Cache 与自回归生成：一个词一个词往外蹦 | 通关 `level-6` |

- 必须包含的「注意力机制」（第 1 集）与「Transformer 架构」（第 3 集）已固定并逐集给出完整脚本字段（hook/breakdown 3 步/contrast 坏好/takeaway 金句+3 要点+呼应），共 28 幕。
- 每集元数据（short/conceptTag/tagline/keywords）与脚本文本在 spec §3.2/§3.3 固定；时间线字幕/摘要按 spec §3.4 模板确定性生成，测试锁定连续覆盖与模板文本。
- 每集脚本只围绕一个概念；标题/短标签/概念标签不重复；关键词支持中文与英文大小写不敏感搜索。

### 3.2 共享模板、播放器与可访问性

- Canvas 1600×900、16:9 自适应；概念渲染器 `createConceptRenderer(timeline)` 四幕节拍、语义色（neutral/text/attention/output/value）、暂停提示、教学示意声明、无外部资源/随机/墙钟。
- 概念控制器语义镜像既有 `controller.ts`（唯一 rAF、首帧基准、dt≤0.1×speed、跨幕、末幕停止并 `onEnd` 一次、`optIn`、速度/导航、`destroy`）；概念播放器 `ConceptEpisodePlayer` 复用 `.llm-anim` 样式与 Chrome 语义：
  - 根 `data-testid="llm-anim"` + `data-anim-kind="concept"` + `data-episode-id` + 7 个状态 `data-*`；
  - 4 分幕 tab（仅当前 `aria-current="step"`）、字幕 `aria-live="polite"`、隐藏摘要、播放/上一幕/下一幕/重播/速度循环/时间读数/reduced 提示；
  - 键盘 Space/←/→/R 仅焦点在组件内或 body 生效；输入框/外部交互控件不拦截；reduced 初始静帧无 rAF、按钮「播放动效」、仅显式激活 opt-in、不写偏好；
  - 无编辑/上传/预设/图片加载；卸载/切集取消 rAF 与监听。

### 3.3 既有「多模态读图」7 幕动画：独立应用篇

- 决策：**系列内独立「应用篇」**，不是 7 集之一，不计入 7 集目录/解锁/已看进度。原因：多模态 7 幕覆盖全流程而非单一基础概念，且 7 个基础概念与 6 个剧情关的逐集解锁正好映射。
- 保留：`src/features/llm-animation/*`（组件/控制器/渲染器/场景编译/预设）零修改；系列主页 `series-app-entry` 仍提供灯塔/橘猫预设、编辑提问/回答、本地上传/恢复、校验、生成并播放/取消、应用状态行；游戏内浮层应用篇仅播放/切幕/速度/预设（无编辑/上传）。
- 标题页/关卡选择保留单一「推理动画」入口（`data-testid="open-llm-animation"`、文案不变），进入系列主页；返回来源屏不变；打开/返回不写存档。
- 旧已看键 `llm-agent-sim/game-animation-seen='1'` 与 `hasSeenGameAnimation/markGameAnimationSeen/clearGameAnimationSeen` 保留为「应用篇已看」；不参与 7 集进度、不解锁、不抑制新系列自动推荐；重置存档清除旧键 + 7 个按集键（`clearAllAnimationSeen()`）。
- 旧测试更新范围已明确：`tests/setup.ts`、`llmAnimationScreen.test.tsx`、`GameAnimationModal.test.tsx`、`gameAnimationOverlay.test.tsx`、`tests/storage/gameAnimationSeen.test.ts`；其它既有动画测试原样通过。

### 3.4 解锁、已看与搜索

- 解锁纯函数：`clearedStoryLevelCount`（`LEVEL_ORDER` 中 `best.stars ≥ 1` 个数，0–6；失败/0 星/重复/非剧情模式不计）；`unlockedEpisodeCount = min(7, 1 + cleared)`；`isEpisodeUnlocked` 按 order；`unlockHint` 第 k 集（k≥2）= `通关第 {k-1} 关解锁`；`nextRecommendedEpisodeId` 返回第一个已解锁且未看，无则 null。
- 已看：按集键 `llm-agent-sim/animation-series-seen/{id}='1'`；`hasSeenEpisode/markEpisodeSeen/clearEpisodeSeen/clearAllAnimationSeen`；全部 try/catch 隐私降级；写入时机（系列页点击/onEnd 写当前概念集；应用篇写入旧键；浮层关闭写当前展示剧集；quickMode 跳过自动不写、手动仍写；重置清全部；默认选中不写）。
- 搜索：`filterSeriesEpisodes(query, episodes = SERIES_EPISODES)` 本地纯函数；trim+lowercase+按空白分词 AND 子串匹配 `id/order/编号/title/short/conceptTag/tagline/keywords`；空查询返回全部；锁定集仍出现在结果中并禁用+显示解锁条件；搜索不改变选中、播放、已看、解锁；搜索空态/状态文本/清除按钮在两个界面一致；搜索框输入不会触发播放器快捷键。

### 3.5 系列主页与游戏内系列浮层

- 系列主页（`LlmAnimationScreen`）：新增 `progress?: Progress`；唯一 `h1`=系列标题，选中详情 `h2`，播放器场景标题 `h3`（`headingLevel={3}`）；进度 `已解锁 N/7 · 已看 M/7`；7 集目录（`series-episode-{id}`、`data-state=locked|seen|unseen`、`aria-current`、锁定 `disabled` + 可见解锁条件）；搜索框 `series-search` + 清除/状态/空态；应用篇入口 `series-app-entry` 独立区域并标注不计入进度；默认选中 `nextRecommendedEpisodeId(...) ?? SERIES_EPISODES[0].id`，永不默认应用篇；切集卸载旧播放器、`key` 重挂载从 t=0。
- 游戏内浮层（`GameAnimationModal`）：新 props `{ unlockedCount, initialEpisodeId, reduced, onClose(viewedEpisodeId) }`；头部 `h2`=系列标题 + 当前剧集行；7 集 chips `game-animation-episode-{id}`（锁定禁用+解锁条件）+ `game-animation-app` 应用篇 chip + 搜索 `game-animation-search`；概念集用 `ConceptEpisodePlayer`，应用篇用既有 `LlmProcessAnimation`（预设仅应用篇显示）；焦点在 `.llm-anim__play`；关闭按钮/Esc 调 `onClose(当前展示 id)`。
- 集成：`GameScreen` 新增 `seriesUnlockedCount?: number`（默认 1，归一 1..7）；挂载只判定一次自动推荐（非 quickMode、未结算存档、有推荐）；无推荐不弹；关闭 `closeGameAnimation(viewedId)` 写对应已看并处理 `pendingConcept`；手动入口初始为推荐或第 1 集；键盘 enabled 条件保持；`App` 传 `progress`/`seriesUnlockedCount`，`resetSave` 调 `clearAllAnimationSeen()`。

### 3.6 并行分工拆分（按队长 2026-12-16 补充要求）

- 共享模板/引擎与每集内容拆开：`src/features/animation-series/episodes/<id>.ts` 每集独立文件，统一**默认导出** `SeriesEpisode`；`episodes/index.ts` 仅由引擎维护并固定顺序注册 7 个默认导出；`types.ts` 等共享文件只由引擎维护。
- t2 创建 7 个剧集文件为**最小可编译骨架**（固定 order/id/title/short/conceptTag/tagline/keywords + 占位脚本），共享结构测试只验证结构不变量、不锁定最终脚本文案；`timeline.ts` 用模板+夹具测试，`search.ts` 用独立夹具测试通用规则。
- t2 完成后，Captain 可按「一集一个任务」分配 E01–E07 并行：每位作者只替换自己的 `episodes/<id>.ts` 并新增 `tests/features/animationSeriesEpisodes/<id>.test.ts`（逐字锁定本集内容 + 时间线/渲染器关键文本 + 本集关键词搜索命中），互不修改对方或共享文件；每集验收点 AC-EP-01..07 与隔离验收 AC-EP-ISO 已写入 spec §3.7/§7。
- UI 集成任务（t3）只依赖共享 API 与固定元数据/顺序，可与 E01–E07 并行，测试不得断言具体脚本文案；QA（t4）必须在全部 E 任务与 UI 任务完成后执行并确认无占位文案；审查（t5）与收口（t6）随后。
- 实现计划 Task 1–7 对应共享引擎（t2）；Task 8–14 对应 7 个独立剧集任务（每集一位作者，未把 7 集内容塞给单一 implementer）；Task 15–17 对应 UI 集成（t3）；Task 18 对应 QA/文档（t4）；Task 19 对应审查/收口（t5/t6）。依赖顺序、文件归属与每集验收点均在 spec §3.7/§6 与 plan 首部/任务中写明。

## 4. 验证与自检

- 文档-only 检查：`git status --short` 显示新增/修改仅：
  - `docs/superpowers/specs/2026-12-16-animation-series-design.md`（重写，原为未跟踪草稿）
  - `docs/superpowers/plans/2026-12-16-animation-series.md`（新建）
  - `.superpowers/sdd/animation-series/task-spec-report.md`（新建）
  - 工作树中既有的路线 B/自动浮层未提交改动（`src/`、`tests/`、`README.md`、旧 spec/plan、`posters/`、`standalone/` 等）保持进入任务前的原样，本任务未新增产品代码改动。
- `git diff --check -- docs/superpowers/specs/2026-12-16-animation-series-design.md`：无输出（无空白错误）。
- 文档完整性自查：spec 覆盖任务要求的 5 项产出（系列重写与固定 7 集/注意力/Transformer；共享模板+reduced/键盘；系列主页/浮层/解锁/已看/搜索/锁定；应用篇与旧键/入口/自动浮层兼容决定；逐集大纲/文件结构/AC/验证命令）与并行分工；plan 覆盖 19 个可勾选任务、文件归属、TDD 顺序、命令与预期结果；旧游戏六概念草稿内容已完全被替换（无 C1–C6 概念集残留）。
- 未运行产品测试/构建：本任务只改文档且未改产品代码；最终门禁由 t2/t3/t4/t6 按计划执行。
- 未 commit、未 push。

## 5. 给下游任务的要点

- **t2（animation-engineer）**：严格按 plan Task 1–7 实现共享类型/注册表骨架/时间线/进度搜索/存储扩展+`tests/setup.ts`/控制器/渲染器/播放器；`tests/setup.ts` 必须把 7 个按集键与旧键默认设为已看（旧 UI 测试在旧代码下仍通过，t3 更新测试后改为清全部键）；不要实现/固化最终剧集文案（骨架即可，供 E 任务替换）。
- **E01–E07 每集作者**：只改自己的 `episodes/<id>.ts` 与新增 `tests/features/animationSeriesEpisodes/<id>.test.ts`；从 spec §3.2/§3.3 逐字复制本集固定内容（含关键词表与 tone），测试覆盖 AC-EP-01..07；不要改共享文件/其它剧集；发现接口缺口回报 Captain。
- **t3（integration-engineer）**：按 plan Task 15–17 改 `LlmAnimationScreen.tsx`、`GameAnimationModal.tsx`、`GameScreen.tsx`、`App.tsx`、`llm-animation.css` 与 3 个 UI 测试文件；保留既有应用篇预设/编辑/上传覆盖；UI 测试不要断言最终脚本文案（只用共享元数据/id/testid/结构），避免与并行剧集任务冲突；旧键语义、搜索输入不触发播放器快捷键、焦点与已看写入时机按 spec §4.2/§5。
- **t4（qa-verifier）**：等全部 E 任务与 UI 任务完成；确认 `episodes/` 无占位脚本；跑全量门禁与浏览器 QA；更新 `README.md`/`standalone/README.md`；写 `qa-report.md`/`task-qa-report.md`。
- **t5/t6**：按 spec §7 的 AC 清单（含 AC-EP-01..07 与 AC-EP-ISO）独立审查与收口。

## 6. 阻塞与遗留

- 无阻塞项。文档级遗留仅限实现阶段按计划执行的验证与报告（不在本任务范围）。

## 7. 结论

t1 成功完成：规格与实现计划已定稿并落盘，已按队长补充要求支持「每集一个独立文件、每集一位作者并行」的拆分；未修改产品代码，未 commit/push。
