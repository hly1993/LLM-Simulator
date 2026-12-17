# LLM 基础概念短片系列 · 独立审查报告（t5 / reviewer）

- 日期：2026-12-16
- 审查对象：`docs/superpowers/specs/2026-12-16-animation-series-design.md`（AC-SER-01..14、AC-EP-01..07、AC-EP-ISO）、`docs/superpowers/plans/2026-12-16-animation-series.md`、当前未提交工作树中的 `animation-series` 引擎、7 集内容、UI 集成、测试、文档与 QA 产物。
- 审查范围：t1（spec/plan）、t2（engine）、t7–t13（E01–E07）、t3（ui）、t4（qa/docs）交付物。未参与实现；本轮只写本文件，不改产品/测试/QA 产物。
- **结论：NEEDS REVISION**（2 个 major、4 个 minor；无 blocker）。

---

## 1. 审查方法与独立复验

已读：spec 全 728 行、plan 全 602 行、`task-*-report.md`（spec/engine/E01–E07/ui/qa）、`qa-report.md`、`task-qa-report.md`、`src/features/animation-series/**` 全部源码、7 个剧集文件、`gameAnimationSeen.ts`、`LlmAnimationScreen.tsx`、`GameAnimationModal.tsx`、`GameScreen.tsx` 相关段、`App.tsx` 相关段、`src/features/llm-animation/controller.ts` 与 `LlmProcessAnimation.tsx` 对照段、`src/styles/llm-animation.css` 相关段、全部新增/更新的测试文件（逐文件通读）、`.superpowers/sdd/animation-series/qa/qa-results.json`、`qa-tools/qa-series.mjs` 关键断言、README/standalone README，以及 39 张截图中与布局/内容/浮层/应用篇/1024 相关的 11 张（`01`、`02`、`07`、`09-modal-auto-ep1`、`17-modal-ep1/ep3`、`18`、`20`、`30`、`33`、`34`）。

独立执行的命令与结果（均由 reviewer 在本轮重新运行）：

| 命令 | 结果 |
|---|---|
| `npm run test:client -- --reporter=dot` | **97 files / 830 tests passed**，exit 0 |
| `npm run test:server -- --reporter=dot` | **18 files / 180 tests passed**，exit 0 |
| `npm run typecheck`（client + server） | 通过，exit 0 |
| `npx vitest run tests/features/animationSeriesEpisodes --reporter=dot` | 7 files / 69 tests passed |
| `git diff --check` | 无输出，exit 0 |

`npm run build` 未由 reviewer 重复执行（避免写入 `dist/`）；已核对 `.superpowers/sdd/animation-series/qa/gate-build.log`：`tsc -p tsconfig.json --noEmit` + `vite build` 成功（仅既有 chunk >500kB 提示）。

其余核对手段：QA JSON 逐项解析（`meta.checks` 198 项 `pass:true`；`meta.consoleErrors=0`、`exceptions=0`、`externalRequests=0`；`logErrors/badResponses` 仅 `/favicon.ico` 404 一条）；用 QA 记录的 DOM 矩形（`meta.states.seriesDefault.layout`、`autoModalEp1`、`modal1024`）与 CSS 计算交叉验证布局；用文件 mtime 核对受保护文件与既有测试未被本次系列任务改动。

---

## 2. Findings（按严重度排序）

### F-01 `[major]` 系列主页在 1600×1000 下未做到「编辑器关闭时顶栏/搜索/7 集选择/详情/播放器/控件均在页面内可见」（违反 spec §5.1 布局与 AC-SER-13）

- **文件/行号**：`src/styles/llm-animation.css:1041`（`.llm-anim-series__player { width: min(100%, 1600px); }`；覆盖了同文件 `:490` 的 `.llm-anim-screen__player { width: min(100%, 1600px, calc((100vh - 340px) * 16 / 9)); }` 高度适配规则）；相关：`src/ui/screens/LlmAnimationScreen.tsx:700-713`。
- **证据**：
  - QA 实测 `qa-results.json → meta.states.seriesDefault.layout`（1600×1000，编辑器关闭、页面滚动到顶）：`innerH=1000`、`scrollH=1472`；`playerRect={y:379,h:1037,bottom:1416}`。即播放器控件/分幕/字幕条在初始视口下方约 400px 处，需要明显纵向滚动才能到达。
  - 截图 `qa/01-series-default-1600x1000.png` 与 `qa/02-series-player-1600x1000.png` 直接可见：首屏只显示 header/搜索/目录/详情和播放器画布上半部，`.llm-anim__caption-bar`、分幕 tab、播放控制条、reduced 提示、页脚均在 1000px 之外。
  - spec §5.1（`docs/superpowers/specs/2026-12-16-animation-series-design.md:554`）明确：**1600×1000 下编辑器关闭时**「顶栏、搜索/7 集选择、详情与播放器/控件均在页面内可见且无横向溢出」，只有 **1024×768** 才「允许纵向滚动」；前一版路线 B 规格（`2026-12-16-llm-animation-game-integration-design.md:85/212`）也是以 `scrollHeight === viewport` 为首屏验收口径。当前实现把 1600×1000 变成了需要大幅纵向滚动的页面；AC-SER-13「主要控件可见可操作」在首屏不成立。
  - QA 对该页面只断言了「无横向溢出」（`qa-tools/qa-series.mjs:663`），没有断言首屏高度/控件在视口内，因此 198/198 未覆盖此要求；README:289 也只写「无横向溢出；编辑器和浮层内容高于可视区时允许纵向滚动」，未说明系列主页在 1600×1000 也超出首屏。
- **requiredFix**：
  1. 按 spec §5.1 重排系列主页 1600×1000（编辑器关闭）使其一屏可用：例如恢复/保留基于 `100vh` 的播放器高度适配并压缩目录区，或改为双栏（左/右目录与详情、另一侧播放器），确保 header、搜索、7 集选择、应用篇入口、详情、画布、字幕条、分幕 tab、播放控件在 1600×1000 首屏内；1024×768 继续允许纵向滚动。
  2. 在浏览器 QA 增加 1600×1000 首屏断言（例如 `document.documentElement.scrollHeight <= innerHeight + 1` 或播放控制条 `playRect.bottom <= innerH` 且无障碍遮挡），并更新 `qa-report.md`/README 的布局描述。
  3. 修复后重跑 UI 定向测试 + 全量门禁 + 浏览器 QA。

### F-02 `[major]` 游戏内系列浮层初始打开时标题/当前集/关闭按钮/搜索框被滚动出视口（1600×1000 与 1024×768 均复现；违反 spec §5.2「关闭/搜索控件可见可操作」与 AC-SER-13）

- **文件/行号**：`src/ui/components/GameAnimationModal.tsx:52-58`（effect 聚焦 `.llm-anim__play`，浏览器自动把 dialog 滚到播放器位置）；`src/styles/llm-animation.css:652-665`（`.llm-anim-game-modal { max-height: 92vh; overflow-y: auto; }`）与 `:708-711`（player 宽度 `min(100%, 1120px, calc((100vh - 340px) * 16 / 9))` 使内容高度超过 92vh）。
- **证据**（QA 在浮层刚打开的初始态记录，尚未 `scrollTop=0`）：
  - 1600×1000 `qa-results.json → meta.states.autoModalEp1`：`modalRect={y:40,h:920}`，`modalScroll={scrollH:1079, clientH:918}`；**`searchRect.y=-20`（搜索框上半部在视口外）**、**`closeRect.y=-89, bottom=-55`（「关闭并继续」按钮完全在视口上方之外）**；只有 `playRect.y=883..917` 在视口内。截图 `qa/17-modal-ep1-attention-1600x1000.png`、`17-modal-ep3-transformer-1600x1000.png`、`18-modal-ep7-takeaway-1600x1000.png` 顶部均看不到系列标题、当前集行与关闭按钮。
  - 1024×768 `meta.states.modal1024`：`searchRect.y=-131`、`closeRect.y=-197..-163`、`playRect.y=666..700`，同样关闭/搜索完全在视口外。
  - spec §5.2（`:584`）：「1600×1000 与 1024×768 下浮层无横向溢出、剧集选择/搜索/关闭/播放控件可见可操作；允许浮层内部纵向滚动」；AC-SER-13 亦要求「主要控件可见可操作」。当前实现为满足「打开后焦点落到 `.llm-anim__play`」，牺牲了关闭按钮与搜索的可视性；用户只能靠 Esc 或先向上滚动才能看到关闭按钮。
  - QA 自身在 `qa-report.md:81` 记录了该现象，但把 198/198 记为 PASS，且相应检查名不副实（见 F-03）。
- **requiredFix**：
  1. 在不改变「打开/切集/切预设后焦点在 `.llm-anim__play`」的前提下，让浮层头部与关键控件在初始打开时仍在视口内：例如头部（标题/当前集/关闭）在 dialog 内 `position: sticky; top: 0`，或把浮层内容压缩到 `max-height: 92vh` 内（减小 player 宽/高、紧凑 header/picker），或两者结合；1024×768 同样要求 close/search/chips/play 初始可见可操作（允许内容滚动作为补充，而非唯一到达方式）。
  2. 浏览器 QA 对初始打开态断言 close/search/chips/play 的 `y >= 0 && bottom <= innerH`（不要用 `scrollTop=0` 掩盖初始态）；修复后重跑 QA 与相关 UI 测试。
  3. 更新 `qa-report.md` 观察项与 README 中「标题/搜索/关闭按钮可向上滚动查看」的限制说明（修复后应删除该限制）。

### F-03 `[minor]` QA 中两条「主要控件在视口内」断言只校验横向边界，构成假通过，并漏掉 F-01/F-02

- **文件/行号**：`.superpowers/sdd/animation-series/qa-tools/qa-series.mjs:870`（`auto[...]: 浮层 1600×1000 无横向溢出且主要控件在视口内` 只断言 `searchRect.right <= innerW`、`closeRect.right <= innerW`、`playRect.bottom <= innerH`，不检查 `y >= 0`）；`:1265`（`modal1024: 浮层主要控件…在视口内可见` 同样不检查 `searchRect.y/closeRect.y`）；`:663`（`series: 1600×1000 无横向溢出` 只查横向，未覆盖 §5.1 首屏可见）。
- **证据**：`qa-results.json` 中 `autoModalEp1.closeRect.y=-89`、`modal1024.closeRect.y=-197`，但上述检查结果均为 `pass:true`；QA 报告结论「198 / 198 通过」因此高估了可访问性/布局验收覆盖。
- **requiredFix**：收紧这些断言（close/search/chips/play 需同时满足 `x>=0`、`y>=0`、`right<=innerW`、`bottom<=innerH`），为系列主页 1600×1000 增加首屏高度/控件断言，重新运行浏览器 QA 并如实更新 `qa-results.json`、`qa-report.md`。

### F-04 `[minor]` README 夸大「快速模式」对系列主页/概念播放器的 reduced 生效范围

- **文件/行号**：`README.md:82`、`README.md:93`；实现见 `src/App.tsx:440`（`LlmAnimationScreen reduced={systemReduceMotion || save.prefs.reduceMotion}`，不含 `quickMode`；`reduceMotionEffective` 含 `quickMode` 只传给 `GameScreen`，`App.tsx:473`）。
- **证据**：README:93 称「系列主页/浮层继承当前游戏生效的 reduceMotion（系统偏好 / 存档偏好 / 快速模式）」；但 `quickMode=true` 且系统/存档未开启减弱动态时，系列主页（`LlmAnimationScreen`）收到 `reduced=false`，概念播放器会正常自动播放。spec §5.1 只要求 `reduced` 来自「系统 prefers-reduced-motion 或存档 reduceMotion」，因此实现符合规格、文档表述不准确；README:82 的「prefers-reduced-motion、存档减弱动态或快速模式下初始为终态静帧」同样只在浮层/关卡内成立。
- **requiredFix**：修正 README 两处表述（系列主页仅跟随系统/存档 reduced；浮层与关卡内跟随 `reduceMotionEffective`，含快速模式），或由 Captain 明确是否要在系列主页也叠加 `quickMode`（若选择实现，需同步 spec/测试）。

### F-05 `[minor]` 概念渲染器未实现规格要求的「长句自动换行」，只做字号缩小且有安全区溢出边界风险

- **文件/行号**：`src/features/animation-series/conceptRenderer.ts:100-118`（`fittedFontSize` 注释「只缩小字号，不拆分字符串」；最小字号降到 16/18/20/22 后若仍超宽仍会原样 `fillText`）。
- **证据**：spec §3.5（`:333`）要求「文本安全区左右各留 ≥80px，长句自动换行；每幕关键文本…必须全部绘制到画布」。现实现对固定 7 集文案经几何核算与截图抽查均落在安全区内（无当前可见溢出），但任意更长文本（或后续改稿）可能越过右安全区；这是与规格文字的明确偏差。
- **requiredFix**：二选一并写清：①在渲染器实现按 `measureText` 的换行绘制（并同步调整 `conceptRenderer`/7 个单集测试对 `__texts` 整串匹配的断言，改为按行拼接或宽松匹配）；②由 Captain 批准把 spec §3.5 改为「超宽自动缩小字号适配安全区，不换行」，并补一条夹具长文本不越界的测试锁定最小字号行为。

### F-06 `[minor]` 概念播放器在页面 `<main>` 内再渲染 `<main>`，形成重复 main landmark

- **文件/行号**：`src/features/animation-series/ConceptEpisodePlayer.tsx:451`（`<main className="llm-anim__main">`）嵌套在 `src/ui/screens/LlmAnimationScreen.tsx:370`（`<main className="llm-anim-screen">`）内；既有 `src/features/llm-animation/LlmProcessAnimation.tsx:647` 也是同一模式（历史遗留）。
- **证据**：HTML 规范只允许一个可见 `main` landmark；读屏按 landmark 导航时会出现两个 main（且应用篇也会嵌套）。AC-SER-13 重点包含可访问性；现有 QA 未覆盖 landmark 数量。
- **requiredFix**：将 `ConceptEpisodePlayer` 的内层 `<main className="llm-anim__main">` 改为 `<div className="llm-anim__main">`（不改旧组件，避免触碰受保护文件；样式 `.llm-anim__main { display:block }` 不受影响），并补一条测试断言页面只有一个 `main` landmark。

### 规格文档内部不一致（不要求产品代码修改，建议 Captain/t1 修订文档）

1. **AC-SER-06 / §4.3 的搜索示例与固定数据自相矛盾**：spec `:523` 与 `:676` 写「例如『注意力』→第 1/2/3 集」，但 §4.3 同时规定搜索串包含 `tagline`，而第 05 集固定 tagline「注意力不分先后，位置编码把“第几个”写进向量。」（spec `:191`，`episodes/positional-encoding.ts:10`）含「注意力」，按规则实际命中第 1/2/3/5 集（`找到 4 集`）。实现遵循 §4.3，QA 也如实记录 4 集命中；建议修订 spec 示例（或明确 tagline 是否参与搜索）。
2. **`conceptCaptionAt` 空缺语义**：spec §3.6（`:341`）写「无字幕时返回空字符串」，plan Task 5 写「空缺时回退最后一条/空串」，实现（`conceptController.ts:60-69`）与 plan 一致、对「区间空缺」回退最后一条，仅 `captions=[]` 返回空串；固定模板时间线无空缺，不影响行为。建议统一 spec 措辞。
3. **第 05 集科学表述可再精确**：`takeaway.bullets[2]`「正弦/可学习/RoPE 都是常见做法」紧跟「位置向量与词元嵌入逐维相加」；RoPE 是对 Q/K 做旋转而非与嵌入相加（属于 spec §3.3 固定文案，实现逐字一致）。不影响验收，建议后续修订规格时改成「正弦/可学习（加性）/RoPE（旋转 Q/K）」。

---

## 3. AC 逐条核对

| AC | 结论 | 证据/说明 |
|---|---|---|
| AC-SER-01 | PASS | `episodes/index.ts` 按固定顺序注册 7 集；7 个 `episodes/<id>.ts` 默认导出 `SeriesEpisode`，元数据/脚本与 spec §3.2/§3.3 逐字一致（reviewer 逐文件对照）；`APP_EPISODE_ID` 不在 `SERIES_EPISODE_IDS`；含 attention(1)/transformer(3)；`animationSeriesData.test.ts` 通过。 |
| AC-SER-02 | PASS | `timeline.ts` 确定性模板与 §3.4 完全一致（字幕区间/摘要逐字由夹具测试锁定）；`conceptRenderer.test.ts` 静态扫描全 `animation-series` 无随机/墙钟/网络/存储；830 全量测试通过。 |
| AC-SER-03 | PASS（含 F-05 说明） | 7 集×4 幕×`[0,d/2,d]`×reduced 不抛错；终态 `__texts` 含全部关键文本/顶部集数/概念标签/幕号/进度条/教学声明/暂停提示；1600×900 逻辑坐标；tone 语义色与 `tokens.css` 完全一致（`#f5a43c/#46d6e4/#a98bfa/#63d6a4/#ff5c57/#8598b8`）；无外部资源。未实现「长句自动换行」见 F-05。 |
| AC-SER-04 | PASS | `progress.ts` 只数 `LEVEL_ORDER` 中 `stars>=1`；`unlockedEpisodeCount` 1..7；`isEpisodeUnlocked` 按 order；`unlockHint` 1→null、k→`通关第 {k-1} 关解锁`；`nextRecommendedEpisodeId` 只对已解锁调用 hasSeen 且找到即停；跳关种子/0 星/只回调已解锁集均有测试。 |
| AC-SER-05 | PASS | 按集键 `llm-agent-sim/animation-series-seen/{id}`；旧键独立映射应用篇；`clearAllAnimationSeen` 清 8 键；读写删除全部 try/catch 降级；不写 SaveFile（测试含 keys 检查）；`tests/setup.ts` 默认 8 键已看。 |
| AC-SER-06 | PASS | `search.ts` 大小写不敏感、空白 AND、字段与 §4.3 一致、空查询返回新数组、不改入参；夹具测试覆盖通用规则；具体集命中由 AC-EP 测试锁定。示例文字与固定数据的矛盾见上节（非实现问题）。 |
| AC-SER-07 | PASS | 控制器镜像旧控制器语义，`autoplay` 初始即唯一 rAF、首帧建基准、`dt≤0.1×speed`、跨幕重置+`onSceneChange`、末幕停止+`onEnd` 一次、`play` 终点重播/进下一幕、`goTo/setSpeed` RangeError、`destroy` 清理；播放器根节点 7 个 `data-*`+`data-anim-kind`+`data-episode-id`+`data-testid`、canvas `role=img`/aria-label/aria-describedby、字幕 `aria-live` 且不重复写、tab `aria-current=step`、播放文案/aria 与旧组件逐字一致、速度循环、reduced 静帧无 rAF/播放动效/仅显式 opt-in/不写偏好/跟随 matchMedia、键盘隔离（含 repeat/composing/修饰键/外部控件/原生按钮 Space）、卸载清理；测试均实质断言（rAF 队列与 DOM 属性）。 |
| AC-SER-08 | PASS | 唯一 h1、7 集目录（编号/short/30 秒/已看/未看/锁定+解锁条件）、进度 `已解锁 N / 7 · 已看 M / 7`（不含应用篇）、默认推荐不写已看、锁定禁用+点击无效、点击已解锁集写已看并从 t=0 播放、onEnd 写已看刷新、搜索过滤/空态/状态/清除焦点且不改选中/播放/已看/进度；`progress` 变化回退第 1 集。布局首屏问题见 F-01。 |
| AC-SER-09 | PASS | 应用篇独立入口始终可点、不计进度、读写旧键；既有预设（灯塔/橘猫）、编辑校验/应用/取消/恢复图片、上传（类型/5MB/FileReader 失败/过期结果）与状态行、h3、reduced 全部保留；切回概念集关闭编辑器并丢弃草稿；概念集无预设/编辑/上传；应用篇 onEnd 写旧键。 |
| AC-SER-10 | PASS（初始可见性见 F-02） | 7 chips+应用篇 chip+搜索；锁定禁用+解锁条件；切集/切预设 key 重挂起从 t=0；概念集无编辑/上传/预设、应用篇仅预设且保留所选预设；焦点落 `.llm-anim__play`；搜索不重置播放/不改已看/搜索框不触发快捷键；关闭按钮/Esc 回传当前 id；无横向溢出。初始打开时 header/close/search 滚出视口见 F-02。 |
| AC-SER-11 | PASS | 自动推荐/无推荐不弹/已结算不弹不写/打开不写关闭写当前集/切集只写最终集/`forcedConcept` 排队/旧键不抑制推荐/quickMode 跳过自动且不写、手动仍写/手动入口推荐回退且可重开/快捷键隔离与恢复/今日挑战草稿保留且存档不被改写/重置存档清 8 键回仅第 1 集解锁/`seriesUnlockedCount` 归一 0→1、99→7/App 传参正确/reduced opt-in 不写回。 |
| AC-SER-12 | PASS | 全量 `test:client` 97/830、`test:server` 18/180、`typecheck` 双 project 通过（reviewer 复跑）；`llm-animation/*` 与 `standalone/llm-process-animation.html` mtime 均为 10:xx（早于系列任务 13:08 起），`tests/ui/llmAnimation.test.tsx`、`tests/features/llmAnimation*.test.ts`、`GameScreen.test.tsx`、`appFlows.test.tsx` 未改动；`src/features/llm-animation/*` 无 `animation-series` 引用；`package.json/package-lock.json`、`server/shared` 未改；无新依赖。 |
| AC-SER-13 | **FAIL** | 横向溢出/唯一 h1-h2-h3/搜索 label/状态 aria-live/锁定解锁条件/CSS 禁用特性 0 命中/全部 `.llm-anim*` 作用域/浏览器 0 console error/异常/远程请求均通过；但 **1600×1000 系列主页首屏放不下播放控件（F-01）**，**浮层初始关闭/搜索控件在视口外（F-02）**，QA 相关断言假通过（F-03）。嵌套 main 见 F-06。 |
| AC-SER-14 | PARTIAL | 7 集最终内容、README/standalone README 更新、spec/plan、各任务报告、QA 报告/JSON/截图均齐全且无未决标记（扫描到的「未完成」仅为“不含未完成的临时文案”表述）；但 QA 布局覆盖/断言存在缺口（F-01/F-02/F-03），README 快速模式表述不准确（F-04）；收口报告属后续 t6，不在本轮判定。 |
| AC-EP-01 | PASS | `attention.ts` 逐字匹配 §3.2/§3.3；16 个单集用例锁定元数据/script/时间线/4 幕渲染终态/搜索 `注意力`/`softmax`/静态约束；实现前失败机制为骨架占位（报告）。 |
| AC-EP-02 | PASS | `self-attention.ts` 逐字匹配；16 用例；搜索 `多头`/`Self-Attention` 命中。 |
| AC-EP-03 | PASS | `transformer.ts` 逐字匹配；7 用例；`filterSeriesEpisodes('Transformer')` 严格等于 `['transformer']`。 |
| AC-EP-04 | PASS | `tokens-embeddings.ts` 逐字匹配；5 用例；搜索 `词元`/`BPE`/`Embedding` 命中。 |
| AC-EP-05 | PASS | `positional-encoding.ts` 逐字匹配；6 用例；搜索 `位置`/`RoPE` 命中。 |
| AC-EP-06 | PASS | `ffn-residual-layernorm.ts` 逐字匹配；13 用例；搜索 `残差`/`LayerNorm`/`FFN` 命中。 |
| AC-EP-07 | PASS | `kv-cache-generation.ts` 逐字匹配；6 用例；搜索 `KV Cache`/`自回归` 命中。 |
| AC-EP-ISO | PASS | 7 集文件彼此无 import、共享文件（types/index/timeline/progress/search/controller/renderer/player）mtime 13:08–13:14、各集文件 13:15–13:16、UI 13:19–13:21，顺序与分工一致；各集报告与交付均只含本集文件+本集测试；共享 API 下 7 集测试全绿。 |

---

## 4. 内容科学性/清晰度审查（每集一个概念）

- 7 集均严格按 spec §3.2/§3.3 固定数据逐字落实（reviewer 逐字段对照），每集有唯一 `conceptTag`、`line` 与 4 幕结构，无占位/未决文案；全部声明「教学示意 · 非真实模型参数」。
- 逐集科学要点核对：
  - E01 注意力：Q/K 点积打分 → softmax 归一 → 对 V 加权求和；「权重高代表更相关，不是绝对正确」准确；对比「平均地看」清晰。
  - E02 自注意力/多头：Q/K/V 同源、每词对整句打分汇总、多头独立投影后拼接；对比单头清晰。
  - E03 Transformer：输入（词元嵌入+位置）、每层（注意力+前馈+残差+归一化）、N 层后输出头；对比 RNN 串行 vs 整句并行准确；含 GPT 例。
  - E04 词元与嵌入：切词元 → 词表 ID → 嵌入表向量；对比字面 vs 向量；「语义相近向量靠近」属入门级合理简化。
  - E05 位置编码：注意力对顺序不敏感 → 生成/学习位置向量 → 与嵌入相加；例子「猫追狗/狗追猫」直观；bullet 含 RoPE 的表述可更精确（见上节，属 spec 固定文案）。
  - E06 FFN/残差/LayerNorm：升维-激活-降维、`x + 子层(x)`、按位置归一化；对比深层稳定性准确。该集覆盖三件套，但以「一层里的加工与稳定」为单一主题并落在同一 takeaway，符合规格决定。
  - E07 KV Cache/自回归：逐词预测 → 追加循环 → 缓存历史 K/V；预填充并行/解码串行、只缓存 K/V 不缓存结果，准确且清晰。
- 结论：内容满足「必需包含注意力机制与 Transformer 架构」「每集围绕一个基础概念」「科学/清晰」的目标；E06/E07 的组合式选题与 E05 RoPE 表述属 t1 规格层面的取舍，不需要实现返工。

---

## 5. 测试质量与「假通过」审查

- 通读 17 个新增/更新测试文件（引擎 7 + 单集 7 + UI 3；另 storage 1 已含在引擎 7 中），未发现 `skip/todo/only`、无意义恒真断言或硬编码最终文案削弱断言的情况；关键测试均验证可观察行为：rAF 队列数量与时间推进、DOM `data-*`/aria、字幕不重复写入（MutationObserver）、localStorage 键集合、存档 JSON 不变、搜索框快捷键隔离、焦点位置、reduced 无 rAF/opt-in、旧 rAF 取消失效、应用篇既有编辑/上传/校验。
- 单集测试逐字锁定元数据/script/时间线/渲染器终态/搜索命中/纯数据静态约束，TDD 失败记录与失败机制（骨架占位）合理。
- UI 测试清理 `frameQueue`/`vi.unstubAllGlobals` 完整；无测试间泄漏（全量 830 通过）。
- 唯一「假通过」出现在浏览器 QA 脚本而非 vitest：`qa-series.mjs:870/:1265` 的「主要控件在视口内」只查横向边界（F-03），以及 `:663` 未校验系列主页 1600×1000 首屏（F-01）。报告已如实记录了浮层滚动现象（`qa-report.md:81`），但检查名与 198/198 结论容易让人误以为已通过 AC 的可见性要求。
- 其它 QA 事实核对：`meta.checks` 198 项全 `pass:true`；`consoleErrors=0`、`exceptions=0`、`consoleWarnings=0`、`externalRequests=0`；`logErrors/badResponses` 仅 `favicon.ico` 404；截图文件 40 个（39 张场景截图 + `qa-upload.png` 上传夹具），与报告一致；QA 时间 13:40–13:42，晚于全部实现文件（13:21）与 README（13:43），产物对应当前工作树。`qa/qa-results.json` 中 `seriesDefault.layout.scrollH=1472`、`autoModalEp1.searchRect.y=-20`、`autoModalEp1.closeRect.y=-89` 是 reviewer findings 的直接数据来源。

---

## 6. 工作树范围/受保护文件/依赖核对

- `git status --short` 仅包含既有路线 B/系列工作树文件（tracked 修改：`README.md`、`src/App.tsx`、`src/main.tsx`、`src/styles/tokens.css`、`src/ui/screens/{GameScreen,LevelSelectScreen,TitleScreen}.tsx`、`tests/setup.ts`；untracked：`docs/superpowers/{specs,plans}`、`src/features/`、`src/storage/gameAnimationSeen.ts`、`src/styles/llm-animation.css`、`src/ui/components/GameAnimationModal.tsx`、`src/ui/screens/LlmAnimationScreen.tsx`、`standalone/`、`tests/features/`、`tests/helpers/canvasMock.ts`、`tests/storage/gameAnimationSeen.test.ts`、`tests/ui/*`、`posters/`）；无 commit/push。
- 受保护文件未改：`src/features/llm-animation/*`、`standalone/llm-process-animation.html` mtime 09:59–10:52（系列任务 13:08 起）；`package.json`/`package-lock.json`、`server/`、`shared/`、`tests/server/` 未出现在 `git status`；`src/features/llm-animation/*` 与 standalone HTML 中无 `animation-series/SERIES_EPISODES/ConceptEpisode` 引用；`tests/ui/llmAnimation.test.tsx`、`tests/features/llmAnimation*.test.ts`、`GameScreen.test.tsx`、`appFlows.test.tsx` mtime 均早于 13:00。
- CSS：`src/styles/llm-animation.css` 禁用特性 0 命中；全部选择器以 `.llm-anim` 开头（测试机检通过）；`tokens.css` 仅新增既有 `--c-image-token`（路线 B 既有改动）。
- 文档：README（系列 7 集表、解锁/已看/搜索/浮层/应用篇/组件 API/无障碍/已知限制/证据链接）与 standalone README（路线 B + 系列扩展 + 附录证据）已更新；无 TBD/待定/占位交付内容。文档不准确点见 F-04（快速模式表述）。

---

## 7. 结论与后续

**NEEDS REVISION**：功能实现、内容、测试与门禁整体质量高（830/180 全绿、typecheck 通过、无受保护文件/新依赖/假通过单测），但有两项在验收口径内的布局问题未满足 spec §5.1/§5.2/AC-SER-13，且 QA 相应断言存在假通过，必须修复后再收口：

1. **F-01 / F-02（major）**：系列主页 1600×1000 首屏放不下播放器控件；游戏内系列浮层初始打开时标题/当前集/关闭/搜索滚出视口（1600×1000 与 1024×768）。
2. **F-03（minor）**：收紧浏览器 QA 的控件在视口内断言并复跑。
3. **F-04 / F-05 / F-06（minor）**：修正 README 快速模式表述；渲染器换行与安全区契约二选一对齐；去掉嵌套 `<main>`。
4. 规格文档内部不一致（AC-SER-06 示例、`conceptCaptionAt` 措辞、E05 RoPE 表述）建议由 Captain/t1 修订文档，不阻塞产品代码。

t6 修复后请复跑：`npm run test:client -- --reporter=dot`、`npm run test:server -- --reporter=dot`、`npm run typecheck`、`npm run build`、`git diff --check`、浏览器 QA（1600×1000 / 1024×768，含 F-01/F-02 新断言与截图）并更新 `qa-report.md`、README 与收口报告；随后由 reviewer 复审。

---

## 复审记录（2026-12-16）

- 复审任务：t18（attempt 1，attempt_id `cc385a49-3554-4752-8d28-3d151168f9a2`），reviewer 独立复审 t14（F-01/F-02 UI/CSS）、t15（规格内部不一致与 F-05 选项②措辞）、t16（F-05/F-06/E05 同步）、t17（F-03/F-04 与全量门禁/浏览器 QA 复跑）。仅写本文件，不改产品/测试/QA/文档。
- **复审结论：PASS**（F-01 ~ F-06 全部关闭；规格不一致项已修订；无新增 blocker/major；t6 可收口）。

### 复审独立执行的验证

| 验证 | 结果 |
|---|---|
| `npm run test:client -- --reporter=dot` | **97 files / 836 tests passed**，exit 0 |
| `npm run test:server -- --reporter=dot` | **18 files / 180 tests passed**，exit 0 |
| `npm run typecheck`（client + server） | 通过，exit 0 |
| `npx vitest run tests/features/conceptRenderer.test.ts tests/features/animationSeriesEpisodes/positional-encoding.test.ts tests/ui/conceptEpisodePlayer.test.tsx tests/ui/llmAnimationScreen.test.tsx tests/ui/GameAnimationModal.test.tsx --reporter=dot` | **5 files / 72 tests passed**，exit 0 |
| `npx vitest run tests/features/animationSeriesEpisodes --reporter=dot` | 7 files / 69 tests passed |
| `git diff --check` | 无输出，exit 0 |
| QA 产物核对（`qa/qa-results.json`） | `meta.verdict=pass`；**231 / 231 checks `pass:true`**；`consoleErrors=0`、`exceptions=0`、`consoleWarnings=0`、`externalRequests=0`；`logErrors/badResponses` 仅既有 `/favicon.ico` 404 一条；运行时间 14:03–14:05（晚于全部修复文件 13:53–13:59）；门禁日志 14:00 全绿（含 build 成功） |
| 截图目检 | `01-series-default-1600x1000.png`（编辑器关闭整页一屏：header/搜索/7 集/应用篇/详情/画布/字幕/分幕/控件/页脚均在 1000px 内，无重叠裁切）；`02-series-takeaway-1600x1000.png`（总结幕布局仍一屏）；`09-modal-auto-ep1-1600x1000.png`（浮层初始：标题/当前集/关闭/搜索/7 chips/应用篇/播放器/分幕/控件同屏，无内部滚动）；`33-modal-auto-1024x768.png`（1024 浮层初始完整可见）。 |
| 范围/保护核对 | `src/features/llm-animation/*` 与 `standalone/llm-process-animation.html` mtime 仍为 09:59–10:52（早于系列任务）；仅 `episodes/positional-encoding.ts` 13:56 更新（E05 文案）；其余 6 集 mtime 未变；`package.json`/`package-lock.json`/`server`/`shared`/`tests/server` 无改动；工作树文件集合与 t5 时一致；`docs`/README/standalone README 旧措辞扫描（「长句自动换行」「正弦/可学习/RoPE」「第 1/2/3 集」「允许内部纵向滚动」「向上滚动」）0 命中。 |

### Findings 关闭核对

| ID | 原严重度 | 状态 | 复审证据 |
|---|---|---|---|
| F-01 系列主页 1600×1000 首屏 | major | **已关闭** | `src/styles/llm-animation.css:1041-1049` 恢复高度约束 `width: min(100%, 1600px, calc((100vh - 410px) * 16 / 9))`，≤1199px/≤899px 回退全宽；新增 `.llm-anim-series` 紧凑布局与播放器 chrome（`:1194-1382`）；`LlmAnimationScreen.tsx:370` 主容器加 `llm-anim-series` 类。QA 实测 `meta.states.seriesDefault.layout`：`innerH=1000`、`scrollH=1000`、`scrollW=1600`、`scrollY=0`；`playerRect y=207..909`、`controlsRect y=881..909`、`footRect y=915..932`，全部在视口内；1024×768 `scrollH=920`（spec §5.1 允许纵向滚动）、`scrollW=1024`；应用篇（编辑器关闭）/自定义应用后/推荐页亦通过 `seriesFirstScreen`；单测新增 F-01 布局规则断言（`tests/ui/llmAnimationScreen.test.tsx:836-858`）。截图 01/02 目检确认。 |
| F-02 浮层初始关闭/搜索在视口外 | major | **已关闭** | `GameAnimationModal.tsx:77-204` 将 header+picker 包入 `.llm-anim-game__top`；CSS `:1393-1402` sticky top:0 背景 `--c-panel`，`:1385-1391` 紧凑 dialog，`:1182-1184` player 改为 `min(100%, 1120px, calc((92vh - 410px) * 16 / 9))`、保留 `overflow-y:auto` 兜底；焦点 effect 仍聚焦 `.llm-anim__play`（`:52-58`）。QA 初始态（未滚动）`meta.states.autoModalEp1`：`scrollTop=0`、`modalScroll={scrollH:819, clientH:819}`、`modalRect y=90..910`、`closeRect y=101..135`、`searchRect y=146..174`、`playRect y=852..880`、`focus=llm-anim__play`；1024×768 `modal1024`：`scrollTop=0`、`615/615`、close 87–121、search 132–160、play 634–662；自动 7 集 / 手动 / 切集 7 集 / 应用篇 / 预设 / quickMode / reduced / 1024 应用篇全部由 `modalInitialFit(m)` 断言；截图 09/33 目检确认。 |
| F-03 QA 断言假通过 | minor | **已关闭** | `qa-tools/qa-series.mjs:129-205` 新增 `inViewport`（x≥0、y≥0、right≤innerW、bottom≤innerH）、`seriesFirstScreen`（13 个关键 rect 全在视口 + `scrollH<=innerH` + `scrollW<=innerW` + `scrollY===0`）、`modalInitialFit`（`scrollTop===0` + `scrollH<=clientH` + `scrollW<=clientW` + modal/title/current/close/search/app/play/chips/presets 全在视口）；旧 `scrollTop=0` 掩盖与过时「允许内部纵向滚动」断言已删除；`auto[k]` 等检查改为直接读取初始快照并断言未滚动。231 项全部以收紧后口径真实通过；reviewer 核对 QA JSON 中初始 rect 值确认非假通过。 |
| F-04 README 快速模式表述 | minor | **已关闭** | `README.md:82/93/219/289` 已改为：系列主页只跟随系统 `prefers-reduced-motion` 或存档 `prefs.reduceMotion`（快速模式不影响系列主页）；浮层/关卡内跟随 `reduceMotionEffective`（含 `quickMode`）；布局限制同步为修复后实测口径。`App.tsx:440` 未改（符合 spec §5.1）；`standalone/README.md` 核对无夸大。 |
| F-05 渲染器未换行/安全区 | minor | **已关闭（选项②）** | spec §3.5:333、AC-SER-03:673、plan:292/295 已改为「单行不换行，安全区 `[80,1520]`，超宽逐级缩字号（沿用各层级最小字号），最小字号仍超宽按可用宽度截断并加 `…`（含 `…` 宽度不超可用宽度），固定 7 集不截断」；`conceptRenderer.ts:100-208` 实现 `fitLine`/`safeAvailableWidth`/`drawText` 兜底，全部文本经 `drawText` 单次 `fillText` 且各幕调用点预适配（`:433-831`）；`tests/features/conceptRenderer.test.ts:265-289` 固定 7 集不截断且记录均落在 `[80,1520]`，`:291-367` 中英混合超长夹具用真实记录 context（`measureText`/`fillText`/`font`/`textAlign`）断言不越界、不抛错、不折行、单次绘制、至少一段 `…` 结尾并锁定问题 28/详情与条目/呼应 16/关键句 32 最小字号截断；定向 72 测试与全量 836 通过；旧「长句自动换行」措辞 0 命中。 |
| F-06 嵌套 main landmark | minor | **已关闭** | `ConceptEpisodePlayer.tsx:451` 内层改为 `<div className="llm-anim__main">`；`tests/ui/conceptEpisodePlayer.test.tsx:149-162` 嵌入宿主 `<main>` 后断言 `getAllByRole('main')` 仅 1 个、组件内无 `main`；QA 浏览器在系列页/推荐页/浮层/1024 均校验 `innerMains=0` 与页面 main 数=1；旧 `LlmProcessAnimation.tsx` 未改（受保护）。 |
| 规格内部不一致（AC-SER-06 示例 / `conceptCaptionAt` / E05 RoPE） | 文档 | **已修订** | spec §4.3:523 与 AC-SER-06:676 已对齐固定数据（注意力→1/2/3/5、位置→5/6、残差→3/6、Transformer→仅 3、KV Cache→7）；§3.6:341 改为空缺回退最后一条、仅空数组返回空串；§3.3:161、plan:426、`episodes/positional-encoding.ts:41` 与 E05 测试（`:46/96/162/167`）逐字同步 `正弦/可学习（加性）/RoPE（旋转 Q/K）都是常见做法`；QA 浏览器复核 ep5 摘要含新表述且旧表述静态扫描 0 命中。 |

### 非阻塞观察

1. `/favicon.ico` 404 仍为既有开发服务器噪声（非 console error、非远程请求），QA 已单列记录。
2. 1024×768 下浮层内播放器画布约 528×297（按视口高度约束）；所有控件在视口内且截图可读，符合 spec §9「具体布局像素/间距在 1600×1000 与 1024×768 浏览器 QA 中调准」；1024×768 系列主页 `scrollH=920` 按 §5.1 允许纵向滚动。
3. 复审由 reviewer 独立复跑全部单元/类型/服务端测试、diff 检查并核对 QA JSON 初始态数据与新截图；未重新启动 Edge/CDP（沿用 t17 于 14:03–14:05 在修复后工作树生成的 231/231 证据，时间与文件 mtime 对齐），build 结果核对 `qa/gate-build.log`（14:00，成功）。
4. 既有保护边界保持：`src/features/llm-animation/*`、`standalone/llm-process-animation.html`、`package.json/lock`、`server/shared/tests/server` 均未改；未新增依赖；无占位/未决产品文案。

**最终结论：PASS** —— F-01 ~ F-06 与规格不一致项全部关闭；AC-SER-01..14、AC-EP-01..07、AC-EP-ISO 均满足；t6 可执行收口（final-report 等），无需继续修复产品代码。
