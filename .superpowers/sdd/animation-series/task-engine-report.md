# t2 任务报告：实现共享概念短片引擎、模板类型与解锁/已看基础设施

- 任务：t2 [engine]（attempt 1，attempt_id `49bf68b2-bf35-4fb4-a3fb-4b5d3774e860`）
- 负责人：animation-engineer（概念短片引擎与数据实现）
- 日期：2026-12-16
- 范围：按 spec `docs/superpowers/specs/2026-12-16-animation-series-design.md` 与 plan `docs/superpowers/plans/2026-12-16-animation-series.md` Task 1–7 实现共享基础；未实现各集最终脚本（7 个 `episodes/<id>.ts` 仅为最小可编译骨架）；未改 UI 页面/浮层/App/CSS；未改受保护文件；未 commit/push。

## 1. 交付物

### 1.1 产品源码

| 文件 | 动作 | 内容 |
|---|---|---|
| `src/features/animation-series/types.ts` | 新建 | 严格按 spec §3.4：`SERIES_EPISODE_IDS`、`SeriesEpisodeId`、`APP_EPISODE_ID`、`EpisodeViewId`、`SeriesEpisodeOrder`、`CONCEPT_SCENE_IDS`、`ConceptSceneId`、`CONCEPT_SCENE_DURATIONS`、`CONCEPT_TOTAL_DURATION`、`ConceptTone`、`ConceptStep`、`ConceptEpisodeScript`、`SeriesEpisode`、`ConceptSceneData`、`ConceptTimeline`、`AnimationSpeed` 复导出 |
| `src/features/animation-series/episodes/index.ts` | 新建 | `SERIES_META`、`APP_EPISODE`、`SERIES_EPISODES`（固定 7 项只读元组，`as const satisfies readonly SeriesEpisode[]`） |
| `src/features/animation-series/episodes/{attention,self-attention,transformer,tokens-embeddings,positional-encoding,ffn-residual-layernorm,kv-cache-generation}.ts` | 新建（骨架） | 每集固定 `order/id/title/short/conceptTag/tagline/keywords/duration` 与占位脚本（`脚本占位（待对应剧集作者替换）`），文件头 `OWNER: E0x（剧集作者替换整个脚本）`；待 E01–E07 各自全文替换 |
| `src/features/animation-series/timeline.ts` | 新建 | `buildConceptTimeline(episode)`：4 幕 `[6,10,8,6]`、字幕区间/文本与隐藏摘要严格按 §3.4 模板确定性生成；纯函数 |
| `src/features/animation-series/progress.ts` | 新建 | `clearedStoryLevelCount`、`unlockedEpisodeCount`、`isEpisodeUnlocked`、`unlockHint`、`nextRecommendedEpisodeId` |
| `src/features/animation-series/search.ts` | 新建 | `filterSeriesEpisodes(query, episodes?)`：空白返回全部（新数组）；多 token AND 子串、大小写不敏感；只匹配 `id/order/两位编号/title/short/conceptTag/tagline/keywords` |
| `src/features/animation-series/conceptController.ts` | 新建 | `ConceptAnimationState`、`ConceptInitialState`、`ConceptController`、`ConceptControllerOptions`、`createConceptController`、`conceptCaptionAt`；rAF 时钟/reduced/optIn/导航/速度/销毁语义镜像既有控制器 |
| `src/features/animation-series/conceptRenderer.ts` | 新建 | `ConceptRenderFrameOptions`、`ConceptRenderer`、`createConceptRenderer(timeline)`：1600×900 共享 4 幕 Canvas 渲染器（背景网格/扫描线、顶部集数/概念标签/幕指示、底部 30s 进度条与教学示意声明、4 幕节拍、tone 语义色、暂停提示、reduced 静态帧）；仅 Canvas 2D 与内置调色板 |
| `src/features/animation-series/ConceptEpisodePlayer.tsx` | 新建 | `ConceptEpisodePlayerProps`、`ConceptEpisodePlayer`：复用 `.llm-anim*` 样式，无品牌顶栏/无编辑上传预设；完整 DOM/aria/data-*、分幕 tab、播放控制、速度循环、reduced 显式 opt-in 与媒体查询、键盘隔离、rAF 生命周期、剧集重建 |
| `src/storage/gameAnimationSeen.ts` | 修改 | 保留旧键 API（映射应用篇）；新增 `SERIES_SEEN_PREFIX`、`seriesEpisodeSeenKey`、`hasSeenEpisode`、`markEpisodeSeen`、`clearEpisodeSeen`、`clearAllAnimationSeen`；全部 localStorage 访问逐键 try/catch |
| `tests/setup.ts` | 修改 | `beforeEach` 设 `INTRO_SEEN_KEY='1'`、`GAME_ANIMATION_SEEN_KEY='1'` 与 7 个按集已看键 `'1'` |

### 1.2 测试

| 文件 | 动作 | 用例数 |
|---|---|---|
| `tests/features/animationSeriesData.test.ts` | 新建 | 4（注册表结构/固定顺序、任意合法剧集时间线不变量与确定性、夹具逐字模板、注册表剧集字段覆盖） |
| `tests/features/animationSeriesProgress.test.ts` | 新建 | 5（0 星/跳关/数量解锁、unlockHint 全量、推荐顺序/边界/只对已解锁集回调） |
| `tests/features/animationSeriesSearch.test.ts` | 新建 | 7（空/空白、大小写、多 token AND、字段边界与脚本不参与、编号、无命中/不改入参/确定性） |
| `tests/storage/gameAnimationSeen.test.ts` | 扩展 | 8（原 2 条保留 + setup 默认值、clearAll/按集写、旧键与按集键独立、清除粒度、隐私降级、不写存档键） |
| `tests/features/conceptController.test.ts` | 新建 | 14（时钟/0.1s 上限/速度、暂停恢复、destroy、跨幕/末幕 onEnd 一次、重播/导航/边界、reduced/optIn、goTo 校验与冻结快照、conceptCaptionAt） |
| `tests/features/conceptRenderer.test.ts` | 新建 | 7（7 集×4 幕×关键时间点×reduced 不抛错、终态文本含顶部/底部声明与各幕关键字段、暂停提示、reduced 文本一致/确定性、自定义时间线不硬编码文案、t 越界、静态扫描禁止随机/墙钟/存储/网络） |
| `tests/ui/conceptEpisodePlayer.test.tsx` | 新建 | 15（结构/aria/data-*/无编辑上传预设、暂停起点提示、分幕/键盘同步、Space/R/重复键/速度循环、跨幕 onEnd、修饰键/输入法忽略、焦点隔离/原生按钮、reduced 初始与 optIn、reduced prop 变化、matchMedia 跟随、卸载清理、episode 切换重建与旧帧失效、speed prop 同步、aria-live 保护） |

## 2. 对外接口与每集作者契约（E01–E07）

- 共享模块仅由 t2/engine 维护；E01–E07 **只改自己的** `src/features/animation-series/episodes/<id>.ts` 并新增 `tests/features/animationSeriesEpisodes/<id>.test.ts`，不要改 `types.ts`/`episodes/index.ts`/其它剧集/共享引擎/UI。
- 每集文件稳定接口：默认导出一个 `SeriesEpisode` 对象；`order` 为 1..7 与位置一致；`id` 固定；`title/short/conceptTag/tagline/keywords/duration: 30/script` 逐字按 spec §3.2/§3.3；文件为纯数据字面量（无函数/副作用/随机/墙钟/存储/网络/其它剧集 import）。骨架已写入固定元数据与占位脚本，E 任务需全文替换（元数据保持不变并由单集测试逐字锁定）。
- 单集测试可复用：
  - `buildConceptTimeline(episode)`：4 幕字幕连续、摘要非空；
  - `createConceptRenderer(buildConceptTimeline(episode))` + `createMockContext/asCanvasContext`（`tests/helpers/canvasMock.ts`）：对每个 scene `drawFrame(ctx, { sceneId, sceneIndex, t: scene.duration, reduced: false })` 后检查 `ctx.__texts`；终态会精确包含：`hook` 的 `kicker`/`question`/两个 `tags`（逐个元素）/`title`，`breakdown` 的 3 个 `label`/`detail`/`title`，`contrast` 的 `badLabel`/`badItems`/`goodLabel`/`goodItems`/`title`，`takeaway` 的 `line`/3 个 `bullets`/`callout`/`conceptTag`（该幕内出现 2 次：顶部与总结区），以及公共顶部 `LLM 基础概念 · 0N / 07`、`0N / 04 · 场景短标签`、底部 `教学示意 · 非真实模型参数 · 每个短片只讲一个概念`；
  - `filterSeriesEpisodes(...)`、`SERIES_EPISODES`（`SERIES_EPISODES[i]` 非 `undefined`）。
- 渲染器解析约定（已对最终脚本边界做核对）：字幕模板按首个 `：` 拆分 kicker/question、step label/detail、对比 label/条目（条目按 `；` 拆分并去尾部 `。`）；步骤 `detail`、要点、金句内的 `：`/`；` 会原样保留（如第 06 集步骤 2 `x + 子层(x)。` 的 `：`、第 07 集步骤 3 的 `；`、第 03/06 集 bullet 内的 `：` 都能精确还原）。hook 两个标签在时间线合并为一条字幕；当时间线与注册表剧集一致时渲染器用注册表取回两个原始标签分别绘制（仍是纯 `timeline` 输入决定输出文本），否则回退为整行标签文案。
- 渲染器 tone 语义色：时间线不含 `tone`，`createConceptRenderer` 按 `timeline.episodeId` 在 `SERIES_EPISODES` 中查找步骤 tone（`neutral → #8598b8`、`text → #a98bfa`、`attention → #f5a43c`、`output → #46d6e4`、`value → #63d6a4`），未注册的自定义时间线回退 neutral/text/attention；不读取随机/墙钟/网络/存储。
- 搜索注意（给 t3/t4 的提示）：按 spec §4.3 规范规则（字段含 `tagline`），当前固定元数据下 `注意力` 命中 `attention,self-attention,transformer,positional-encoding`（第 05 集 tagline 含“注意力”），`位置` 命中 `positional-encoding,ffn-residual-layernorm`（第 06 集 tagline 含“位置”），`残差` 命中 `transformer,ffn-residual-layernorm`（第 03 集 tagline/关键词含“残差”），`Transformer` 仅 `transformer`，`KV Cache`/`自回归`/`LayerNorm`/`RoPE`/`BPE` 各自的命中集符合 AC-EP。UI 测试的“找到 N 集”请以 `filterSeriesEpisodes(query)` 计算，不要硬编码 spec 的示例性数字。

## 3. 关键实现说明与偏差

- **TDD 顺序**：每批先写测试并运行确认失败（模块/导出缺失或插件解析失败），再实现最小代码并跑通；Task 1+2、Task 3、Task 4、Task 5、Task 6、Task 7 依次完成。
- **控制器 reduced 初始 t**：spec §3.6 要求“reduced=true 初始 t 为首幕 duration”，而既有控制器对显式有限 `initial.t` 直接采用。概念控制器折中为：reduced 初始时 `initial.t` 为有限正数则保留（供定位测试），否则取首幕 `duration`；`playing` 恒为 false 且不调度 rAF。播放器 initial 配置显式传 `t = reduced ? 首幕时长 : 0`。其余语义逐项镜像既有控制器（首帧仅建基准、dt ≤ 0.1×speed、跨幕 onSceneChange、末幕停钟 onEnd 一次、play 末幕重播/非末幕进下一幕、reduced 下 play/toggle no-op、optIn 幕末前进/末幕回第 1 幕、setReduced 停钟、setSpeed/goTo/selectScene 非法抛 RangeError、getState 冻结快照、destroy 后不再回调）。
- **播放器**：`episode` 对象引用变化（宿主约定同时 `key` 重挂载）触发时间线重建，旧控制器 destroy 取消 rAF，新控制器按当前 props 初始态从 `t=0`（reduced 为首幕终态）开始；`speed`/`reduced` prop 变化仅同步控制器不重建；`reduced` 未传时跟随媒体查询并监听 change；`reduced` prop 变化不写入任何偏好/存储。DOM 采用命令式同步 + 每次渲染后 `useLayoutEffect` 按实际状态补齐，未变化的字幕文本不重写以保护 `aria-live`。无 `showHeader`/`showChrome` 开关，无图片加载/编辑/上传/预设。
- **已看存储**：`clearAllAnimationSeen` 与 `clearEpisodeSeen`/`clearGameAnimationSeen` 使用逐键 try/catch（隐私模式下部分键移除失败不影响其余操作）；旧键与 7 个按集键互不读写。`tests/setup.ts` 默认 8 键已看；需要“首次”的测试调用 `clearAllAnimationSeen()`。
- **时间线**：`buildConceptTimeline` 使用 spec 固定的 `CONCEPT_SCENE_DURATIONS`/`CONCEPT_TOTAL_DURATION`；hook/breakdown/contrast/takeaway 的文案逐字按 §3.4 模板（含 ①②③、全角标点与空格）。
- **静态约束**：`src/features/animation-series/**` 扫描不含 `Math.random`/`Date.now`/`new Date(`/`localStorage`/`sessionStorage`/`fetch(`/`XMLHttpRequest`/`WebSocket`（由 `conceptRenderer.test.ts` 持续守护）；不新增依赖；不改 `package.json`。

## 4. 验证命令与结果

| 命令 | 结果 |
|---|---|
| `npx vitest run tests/features/animationSeriesData.test.ts --reporter=dot` | 4 passed（实现前先失败：模块不存在） |
| `npx vitest run tests/features/animationSeriesProgress.test.ts tests/features/animationSeriesSearch.test.ts --reporter=dot` | 12 passed（实现前先失败：模块不存在；期间修正 1 条夹具断言 `transformer softmax` 应为空） |
| `npx vitest run tests/storage/gameAnimationSeen.test.ts --reporter=dot` | 8 passed（实现前先失败：新导出缺失；期间修正“不写存档”用例以计入 setup 的 `intro-seen` 键） |
| `npx vitest run tests/features/conceptController.test.ts --reporter=dot` | 14 passed（实现前先失败：模块不存在） |
| `npx vitest run tests/features/conceptRenderer.test.ts --reporter=dot` | 7 passed（实现前先失败：模块不存在） |
| `npx vitest run tests/ui/conceptEpisodePlayer.test.tsx --reporter=dot` | 15 passed（实现前先失败：模块不存在；期间修正 1 处测试渲染遗漏 `headingLevel={3}`） |
| `npx vitest run tests/storage/gameAnimationSeen.test.ts tests/features/animationSeriesData.test.ts tests/features/animationSeriesProgress.test.ts tests/features/animationSeriesSearch.test.ts tests/features/conceptController.test.ts tests/features/conceptRenderer.test.ts tests/ui/conceptEpisodePlayer.test.tsx --reporter=dot` | **7 files / 60 tests passed**，exit 0 |
| `npx vitest run tests/ui/llmAnimation.test.tsx tests/features/llmAnimationController.test.ts tests/features/llmAnimationRenderer.test.ts tests/features/llmAnimationScenario.test.ts --reporter=dot` | **4 files / 68 tests passed**，exit 0（既有 7 幕多模态动画零回归） |
| `npm run typecheck:client` | 通过，无输出错误（修复过：controller 元组长度恒 4 判断、renderer 索引 undefined、search 夹具返回类型） |
| `npm run test:client -- --reporter=dot` | **90 files / 737 tests passed**，exit 0（含既有全部 UI/存储/引擎测试） |
| `git diff --check` | 无输出（无空白错误） |

## 5. 范围自检与交接

- 本次修改/新增文件仅限：`src/features/animation-series/**`（新）、`src/storage/gameAnimationSeen.ts`（改）、`tests/setup.ts`（改）、`tests/storage/gameAnimationSeen.test.ts`（扩展）、`tests/features/{animationSeriesData,animationSeriesProgress,animationSeriesSearch,conceptController,conceptRenderer}.test.ts`（新）、`tests/ui/conceptEpisodePlayer.test.tsx`（新）、本报告。
- 未改：`src/features/llm-animation/*`、`src/ui/**`、`src/App.tsx`、`src/styles/llm-animation.css`、`package.json`/`package-lock.json`、`server/`、`shared/`、`standalone/`、既有其它 spec/plan；工作树中其它已存在的修改（README/App/main/tokens/GameScreen/LevelSelect/Title 等）为本任务之前已有改动，未触碰。
- 交接给 E01–E07：按 §2 契约只替换自己的剧集文件并新增单集测试；完成时不得再保留任何 `脚本占位` 文案。
- 交接给 t3（integration-engineer）：共享 API 已就绪（`ConceptEpisodePlayer` props、`SERIES_META/APP_EPISODE/SERIES_EPISODES`、`filterSeriesEpisodes`、解锁/推荐函数、已看 API）；`tests/setup.ts` 默认全部已看，自动推荐/首次测试请调用 `clearAllAnimationSeen()`；UI 测试不要断言各集最终脚本文案。
- 交接给 t4/t5：7 个剧集文件当前仍是骨架占位，QA 前必须确认 7 集最终内容与 `tests/features/animationSeriesEpisodes/*.test.ts` 已就位且仓库无 `脚本占位`。
- 未 commit、未 push。
