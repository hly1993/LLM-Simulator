# t3 任务报告：实现系列页、游戏内系列浮层与按进度自动推荐集成

- 任务：t3 [ui]（attempt 1，attempt_id `66317f1a-405f-4b4c-8896-d143cee70c16`）
- 负责人：integration-engineer
- 日期：2026-12-16
- 依据：`docs/superpowers/specs/2026-12-16-animation-series-design.md` §4.2/§5.1–§5.4/§7（AC-SER-08..13）、`docs/superpowers/plans/2026-12-16-animation-series.md` Task 15–17
- 范围：系列主页、游戏内系列浮层、GameScreen/App 集成、样式与对应 UI 测试；未改各集内容文件、共享引擎文件、`src/features/llm-animation/*`、受保护文件；未 commit/push。

## 1. 交付物（均在本任务范围内）

| 文件 | 动作 | 内容 |
|---|---|---|
| `src/ui/screens/LlmAnimationScreen.tsx` | 改造 | 系列主页：props 增加 `progress?: Progress`；唯一 h1 系列标题 + kicker/subtitle + 进度 `已解锁 N / 7 · 已看 M / 7`；本地搜索（`series-search`/`series-search-clear`/`series-search-status`/`series-search-empty`）；7 集目录（编号/short/30 秒/已看/未看/锁定+解锁条件，`data-state`、`aria-current`、锁定 `disabled`）；独立应用篇入口（`series-app-entry`，不计 7 集进度、不受搜索/解锁影响、写旧键）；概念详情 h2 + 固定内容概念播放器（`ConceptEpisodePlayer`，h3，`key=id`，`autoplay`，`onEnd` 写当前集已看）；应用篇详情 h2 `应用篇：…` + 既有预设/编辑器/上传/校验/应用/恢复图片/状态行与 `LlmProcessAnimation`（h3，`onEnd` 写旧键）；默认选中 `nextRecommendedEpisodeId(...) ?? E01`（挂载只算一次、不写已看、永不默认应用篇）；progress 变化导致选中集锁定时回退第 1 集；切换概念集时关闭并丢弃应用篇草稿；页脚按 spec 文案 |
| `src/ui/components/GameAnimationModal.tsx` | 改造 | 系列浮层：新 props `{ unlockedCount, initialEpisodeId, reduced, onClose(viewedEpisodeId) }`；头部 kicker、h2 系列标题、当前集行 `game-animation-current`、关闭按钮；7 个概念 chips（`game-animation-episode-*`，`data-state`、`aria-current`、锁定禁用+解锁条件）+ 始终可用的应用篇 chip（`game-animation-app`）+ 搜索（过滤概念 chips，不改变当前播放/解锁/已看，应用篇不过滤）；概念集用 `ConceptEpisodePlayer`（固定内容，无编辑/上传/预设）；应用篇用 `LlmProcessAnimation`（仅预设灯塔/橘猫，`key=app-${presetId}` 从 t=0 重挂载，切回概念再切回保留预设）；`ModalDialog` 的 `onClose` 与关闭按钮均回传当前 `selected`；焦点在打开/切集/切预设后落到 `.llm-anim__play`；`unlockedCount` 1..7 归一化 |
| `src/ui/screens/GameScreen.tsx` | 改造 | 新增可选 prop `seriesUnlockedCount`（默认 1，`Math.min(7, Math.max(1, Math.trunc(v) || 1))` 归一）；挂载时惰性判定一次自动推荐（`view.result === null && !quickMode` 时 `nextRecommendedEpisodeId(unlockedCount, hasSeenEpisode)`；无推荐不弹；应用篇不自动推荐）；`animationInitial` 状态供自动/手动打开；手动入口重新计算推荐 ?? E01、关闭帮助/概念卡、不改 `pendingConcept`；`closeGameAnimation(viewedId)` 写对应按集键或旧键并处理 `pendingConcept → conceptOpen`；浮层调用新 props；`useKeyboard` enabled 条件保持 |
| `src/App.tsx` | 改造 | `LlmAnimationScreen` 传 `progress={save.progress}`；`GameScreen` 传 `seriesUnlockedCount={unlockedEpisodeCount(save.progress)}`；`resetSave` 改用 `clearAllAnimationSeen()`（清旧键 + 7 个按集键） |
| `src/styles/llm-animation.css` | 追加 | `.llm-anim-series*` 系列页样式（顶栏/进度/搜索/目录/剧集按钮/锁定与选中态/应用篇入口/详情/空态/焦点）与 `.llm-anim-game__current/__picker/__search*/__episodes/__episode*/__app/__search-empty` 浮层样式；全部选择器以 `.llm-anim` 开头；无禁用特性（`color-mix(`/`:has(`/`@container`/`oklch(`/`light-dark(`）；媒体查询适配 1100px 以下 |
| `tests/ui/llmAnimationScreen.test.tsx` | 更新 | 28 用例（系列默认态/锁定/解锁进度与推荐/回退/progress 变化；选择与 onEnd 写已看；搜索过滤/锁定命中/空态/清除/不改变选中播放/搜索框键盘隔离；应用篇入口与旧键/预设/编辑/校验/应用/取消/恢复图片/上传失败/过期 FileReader/应用篇 onEnd；App 入口/返回/进度传递/不写存档/reduced；CSS 禁用特性与作用域、全部选择器 `.llm-anim` 前缀、旧渲染器/场景/控制器无随机/墙钟） |
| `tests/ui/GameAnimationModal.test.tsx` | 更新 | 10 用例（默认系列浮层/7 集 chips 锁定提示/焦点/无编辑上传预设；切换集 t=0/锁定无效/关闭回传当前 id；Esc 回传当前 id；初始 multimodal；搜索过滤/锁定提示/空态/清除/不重置播放/不改已看/搜索框键盘隔离；应用篇 chip/预设/从头播放/无编辑上传/关闭回传 multimodal；切回概念集与保留预设；reduced 静帧无 rAF/opt-in；动画键盘与 Esc） |
| `tests/ui/gameAnimationOverlay.test.tsx` | 更新 | 19 用例（首次自动推荐第 1 集、打开不写/关闭写按集键、待展示概念卡排队；已看不弹；第 1 集已看第 2 集锁定不弹；解锁数 2 推荐第 2 集、写已看、两集已看不弹；自动浮层内切集后关闭只写最终集；`seriesUnlockedCount` 归一 0/99；Esc 关闭写当前集+概念卡；旧键只映射应用篇；已结算存档不弹不写；quickMode 跳过不写/关闭后恢复/手动写已看；手动入口（初始推荐/回退第 1 集、应用篇+预设、关闭写旧键、草稿保留、焦点归还、可重开、onExit/onResult 未调用）；游戏快捷键隔离与恢复；reduceMotion 浮层 opt-in；今日挑战非持久化状态保持与存档不被浮层改写；App 进度→解锁数；重置存档清 8 键+回仅第 1 集解锁；reduced opt-in 不写回存档） |

## 2. TDD 过程

1. 先重写三份 UI 测试并运行：
   - `npx vitest run tests/ui/llmAnimationScreen.test.tsx tests/ui/GameAnimationModal.test.tsx tests/ui/gameAnimationOverlay.test.tsx --reporter=dot` → **3 failed files，51 failed | 6 passed (57)**，失败原因与目标一致：旧页面仍为单集多模态、缺失系列选择/搜索/进度/应用篇入口；旧浮层缺失 7 集 chips/搜索/新 props；旧 GameScreen 自动浮层仍看旧键与单集行为。
2. 实现 `LlmAnimationScreen`、`GameAnimationModal`、`GameScreen`/`App` 集成与样式。
3. 首轮绿测 3 failed（均因搜索区域 `aria-label="搜索剧集"` 与 `<label>搜索剧集</label>` 重名导致 `getByLabelText` 命中两个元素），将 section aria-label 改为 `搜索与过滤剧集` 后全部通过；同时修正测试 helper `stars` 的 `BestScore['stars']` 联合类型标注。
4. 重跑定向 UI 测试：**3 files / 57 tests passed**；`npm run typecheck:client` 通过。

## 3. 验证命令与结果

| 命令 | 结果 |
|---|---|
| `npx vitest run tests/ui/llmAnimationScreen.test.tsx tests/ui/GameAnimationModal.test.tsx tests/ui/gameAnimationOverlay.test.tsx --reporter=dot`（实现前） | 3 failed files，**51 failed / 6 passed**（预期红，旧实现缺失系列功能） |
| `npx vitest run tests/ui/llmAnimationScreen.test.tsx tests/ui/GameAnimationModal.test.tsx tests/ui/gameAnimationOverlay.test.tsx --reporter=dot` | **3 files / 57 tests passed**，exit 0 |
| `npm run test:client -- --reporter=dot` | **97 files / 830 tests passed**，exit 0（含既有 `llmAnimation*.test.*` 与 GameScreen/appFlows 等全部回归；stderr 有若干 React `act(...)` 警告，来自 App 测试中既有异步建议 hook，无失败） |
| `npm run typecheck:client` | 通过（`tsc -p tsconfig.json --noEmit`，无错误输出） |
| `git diff --check -- <本任务文件>` | 无输出（已跟踪文件 `App.tsx`/`GameScreen.tsx` 无空白错误；新增未跟踪文件另经 `[ \t]+$` 扫描无匹配） |

> 说明：`src/ui/screens/LlmAnimationScreen.tsx`、`src/ui/components/GameAnimationModal.tsx`、`src/styles/llm-animation.css` 与三份 UI 测试在当前未提交工作树中整体为 untracked（路线 B 工作树未 commit），故 `git diff --check` 对它们无输出；已用行尾空白扫描确认。

## 4. AC 对应覆盖（自动化部分）

- **AC-SER-08 系列主页**：唯一 h1 系列标题；7 集编号/short/30 秒/锁定/已看/未看；进度文本；默认选中下一集已解锁未看、无则第 1 集且加载不写已看；锁定禁用+解锁条件+点击无效；点击已解锁集写已看并切播放器 `data-t=0.00`；`onEnd` 写已看并刷新；搜索过滤/锁定命中/空态/状态/清除/焦点保持且不改变选中/播放/已看/进度；不写 SaveFile。全部机检覆盖。
- **AC-SER-09 应用篇兼容**：独立入口始终可点、不计 7 集进度、写/读旧键；预设切换、编辑器字段/校验/应用/取消/恢复图片/上传与 FileReader 过期丢弃、应用状态行、h3 场景标题、reduced 保留；概念集无预设/编辑/上传；切回概念集关闭编辑器并丢弃草稿；应用篇 `onEnd` 写旧键。全部机检覆盖。
- **AC-SER-10 游戏内系列浮层**：7 集 chips+应用篇 chip+搜索；锁定禁用+解锁条件；切换/预设以 key 从 t=0 重挂载；概念集无编辑上传预设；应用篇仅预设；打开/切集/切预设焦点落到 `.llm-anim__play`；搜索不重置播放/不写已看/搜索框不触发动画快捷键；关闭按钮与 Esc 回传当前展示 id；reduced 静帧无 rAF + opt-in；动画快捷键可用。机检覆盖（真实浏览器布局/无横向溢出由 t4 QA 验证）。
- **AC-SER-11 GameScreen/App 集成**：自动推荐/无推荐不弹/已结算不弹不写/打开不写关闭写当前集/`forcedConcept` 等浮层关闭后显示/手动入口初始推荐或第 1 集并写已看/quickMode 跳过自动且手动仍写/重置存档清 8 键并恢复仅第 1 集解锁/浮层打开停用游戏快捷键关闭恢复/今日挑战非持久化状态保持且存档不被改写/App 传 `progress` 与 `seriesUnlockedCount`/reduced opt-in 不写回。机检覆盖。
- **AC-SER-12 不回归**：`src/features/llm-animation/*` 未修改；既有动画与全量客户端测试全部通过（97 files / 830 tests）。
- **AC-SER-13 可访问性与布局**：唯一 h1/h2/h3 层级、搜索 label、状态 `aria-live`、锁定解锁条件可见、按钮 `aria-current`/`aria-pressed`/`aria-expanded`、CSS 禁用特性 0 命中且全部选择器 `.llm-anim*` 已机检；1600×1000 与 1024×768 真实浏览器视觉/无溢出由 t4 QA 验证。

## 5. 范围自检与交接

- 本任务实际修改：`src/ui/screens/LlmAnimationScreen.tsx`、`src/ui/components/GameAnimationModal.tsx`、`src/ui/screens/GameScreen.tsx`、`src/App.tsx`、`src/styles/llm-animation.css`、`tests/ui/llmAnimationScreen.test.tsx`、`tests/ui/GameAnimationModal.test.tsx`、`tests/ui/gameAnimationOverlay.test.tsx`、本报告。
- 未改：`src/features/animation-series/**`（各集与共享引擎）、`src/features/llm-animation/**`、`tests/setup.ts`、`src/storage/gameAnimationSeen.ts`、`package.json`、`server/`、`shared/`、`standalone/`、其它 spec/plan/既有未提交改动（`README.md`、`src/main.tsx`、`tokens.css`、`TitleScreen`/`LevelSelectScreen` 等均为既有或其它任务改动，未触碰）。
- 与计划示例的偏差备注：计划 Task 16 文字中“`unlockedCount=3` 时点击锁定 `game-animation-episode-transformer` 无效”与规格冲突（`order=3` 在解锁数 3 时已解锁）；实现按规格 `order <= unlockedCount` 判定，测试改为在 `unlockedCount=3` 下验证 `tokens-embeddings`（`order=4`）锁定。
- 测试参考：`allUnlockedProgress()` 的 `best` 默认为空，解锁数只按 `best` 星级推导（通常为 1）；涉及解锁的用例显式种入 `best` 或传 `seriesUnlockedCount`。
- 交接给 t4（qa-verifier）：真实浏览器需重点核对系列页与浮层在 1600×1000 / 1024×768 的纵向滚动与无横向溢出、焦点视觉、reduced 静态帧、应用篇编辑/上传、逐集解锁自动推荐与重置存档清键；如需微调间距/播放器宽度仅改 `.llm-anim-series*/llm-anim-game*` 样式即可。
- 交接给 t5（reviewer）：可重点关注搜索框与动画快捷键隔离、切换剧集时播放器重挂载与焦点、关闭回传当前集、`seriesUnlockedCount` 归一与 App 进度传递。
- 未 commit、未 push。
