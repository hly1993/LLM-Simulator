# 独立代码审查报告：闯关首次进入关卡自动展示推理动画浮层

- 日期：2026-12-16
- 审查者：reviewer-game-anim（独立审查，未参与实现）
- 审查范围：工作树未提交改动（`src/storage/gameAnimationSeen.ts`、`src/ui/components/GameAnimationModal.tsx`、`src/ui/screens/GameScreen.tsx`、`src/App.tsx`、`src/styles/llm-animation.css` 追加段、`tests/setup.ts`、3 个新增测试文件、README/standalone README、新 spec/plan、SDD 任务报告与 QA 产物）。上一轮路线 B 未提交改动仅作为上下文核对，不作为本轮缺陷来源。
- 方式：只读审查。逐行读 spec/plan/diff/实现/测试/QA 脚本与报告；运行 `npm run typecheck`、定向 Vitest、全量客户端/服务端 Vitest；静态核对 CSS 禁用特性与作用域、受保护文件、依赖；人工查看 QA JSON 与截图 01/02/03/04/06/07/08/09/10。未启动 dev server，未修改任何源码/测试/文档/QA 产物，未 commit/push。
- 结论：**PASS**。无 blocker、无 major；有 4 项 minor（1 项窄边界行为、1 项自动化测试覆盖缺口、2 项文档/收口事项），均不阻断验收。AC-GAME-ANIM-12 的收口报告尚未在审查时生成，属于审查流程中的待办（见 F-04/收口建议），不属于实现缺陷。

## 1. AC 核对表（spec §4）

| AC | 结果 | 证据 |
|---|---|---|
| AC-GAME-ANIM-01 首次进入任意模式关卡自动显示浮层（默认灯塔/autoplay/showChrome/无编辑上传）；关闭后留在同一局且状态不变 | PASS | `GameScreen.tsx:153-159` 以 `!quickMode && !hasSeenGameAnimation()` 初始化 `animationOpen`；`GameAnimationModal.tsx:47-88` 渲染预设/关闭按钮与 `LlmProcessAnimation`，无编辑器/文件输入；测试 `gameAnimationOverlay.test.tsx:41-63`（自动出现、`data-playing=true`、灯塔摘要、关闭后仍在局、草稿保留见 `:94-120`）；QA `autoOpen`/`manual_closed`（`composerValue` 保持、marker 独立）。标准/今日挑战有自动化与 QA；沙盒/专家/短训与标准共用同一 `GameScreen` 挂载路径，未逐一自动化/QA，属覆盖范围说明而非缺陷。 |
| AC-GAME-ANIM-02 自动浮层不与 MISSION BRIEF 同时显示；`forcedConcept=true` 关闭动画后才显示概念卡并走原 `onConceptSeen`；`forcedConcept=false` 直接回关卡 | PASS | `GameScreen.tsx:158-159` 初始 `conceptOpen=false/pendingConcept=true`，`:389-396` 关闭动画后排队打开概念卡；`:864-877` 概念卡/动画互斥渲染；测试 `gameAnimationOverlay.test.tsx:41-63`（概念卡不叠加、关闭后出现并触发 `onConceptSeen`）、`:65-69`、`:82-90`（Esc 同样排队）；`forcedConcept=false` 路径见 `:151-170`（每日挑战关闭后直接留在关卡）。QA `afterAnimationClose`、`resetAuto`。 |
| AC-GAME-ANIM-03 关闭（按钮/Esc）写独立键 `llm-agent-sim/game-animation-seen='1'`；同存档后续不自动出现；不在 SaveFile schema；`resetSave` 清除后可再出现 | PASS | `src/storage/gameAnimationSeen.ts:5-29`（try/catch 降级）；`GameScreen.tsx:389-396` 仅关闭时写入，显示时不写（`:153` 只读）；`App.tsx:27,373-386` 在 `resetSave` 调 `clearGameAnimationSeen()`；测试 `gameAnimationSeen.test.ts:10-43`、`gameAnimationOverlay.test.tsx:49-54`（显示时不写、关闭写）、`:59-62`（再次挂载不弹）、`:82-90`（Esc 写）、`:172-181`（重置清除后再弹）；QA `saveKeys`/`saveHasMarker=false`/`second_entry`/`reset_save`。`SaveFile` 与 `save.ts` 未被修改。 |
| AC-GAME-ANIM-04 标记已存在或 `quickMode=true` 不自动显示；quickMode 跳过不写标记，之后关闭 quickMode 首次仍可自动出现 | PASS | `GameScreen.tsx:153`；测试 `gameAnimationOverlay.test.tsx:71-80`（quickMode 不弹、不写、重挂载后弹）；QA `quickmode_on`（modal=false、marker=null）、`quickmode_off_auto`（marker 仍 null、modal=true）。注：quickMode 下若用户**手动**打开并关闭浮层会按手动路径写标记（spec §3.1/§3.4 语义，README 措辞见 F-03）。 |
| AC-GAME-ANIM-05 浮层内切换灯塔/橘猫并从头播放；播放/暂停、分幕/上下幕/重播/速度可用；无文案编辑/图片上传 | PASS | `GameAnimationModal.tsx:47-88`（`aria-pressed`、`key={presetId}`、`autoplay`、`showChrome`、`headingLevel=3`、无编辑/上传 UI；能力来自既有 `LlmProcessAnimation` showChrome 控件）；测试 `GameAnimationModal.test.tsx:42-85`（切换后摘要/`data-t=0.00`/playing/rAF=1、焦点回播放键）、`:63-65`（无 editor/file input/编辑开关）；`gameAnimationOverlay.test.tsx:94-120`（手动入口复用、切猫从头播放）；QA `manual_open_cat`（切猫、加速、t 更新、fileInputs=0、editor=false）与截图 04。 |
| AC-GAME-ANIM-06 reduced=true 传入组件，初始静帧/无 rAF、「播放动效」可用；手动 opt-in 后可播放；不写回存档偏好 | PASS | `GameScreen.tsx:876` 传 `reduced={reduceMotion}`（App 有效值 `App.tsx:92-93`）；`GameAnimationModal.tsx:83`；测试 `gameAnimationOverlay.test.tsx:135-147`（静帧、无 rAF、点击后播放）与 `GameAnimationModal.test.tsx:87-103`；QA `reduced_auto`/`reduced_optin` 与截图 07/08；无 `onReducedChange`/`updatePrefs`/存档写入路径，且每日挑战测试断言 save JSON 不变（`gameAnimationOverlay.test.tsx:160-169`）。opt-in 后不写 prefs 未被自动化直接断言，见 F-02。 |
| AC-GAME-ANIM-07 浮层打开时 GameScreen 全局快捷键停用（含 1–5/s/?）；动画键盘在动画内/body 可用；外部控件不误触发；关闭后游戏快捷键恢复、无残留监听 | PASS（测试覆盖有缺口，见 F-02） | `GameScreen.tsx:403-405` `useKeyboard enabled` 增 `&& !animationOpen`（该 hook 在 `useKeyboard.ts:59` 统一短路，覆盖全部按键含 Alt 组合/Esc）；关闭动画卸载 `GameAnimationModal`，其内部 `LlmProcessAnimation` 在 `LlmProcessAnimation.tsx:552-563` 移除 document keydown/取消 rAF/ResizeObserver；`LlmProcessAnimation.tsx:490-531` 仅当目标在组件内或 body/documentElement 时响应 Space/←/→/R，且原生交互元素不拦截；`ModalDialog.tsx:50-105` 提供原生 dialog Esc/焦点陷阱（无 showModal 时回退 Tab/Esc）；测试 `gameAnimationOverlay.test.tsx:82-90`（Esc）、`:122-133`（s/? 被禁、关闭后 ? 恢复），`GameAnimationModal.test.tsx:60-61,84,97`（焦点在播放键、切预设后回播放键）、`:105-115`（body Space、播放键 ←/→/R）；QA `activeElement=.llm-anim__play`。 |
| AC-GAME-ANIM-08 1600×1000 与 1024×768 无横向溢出、主要控件可见可操作、无重叠裁切；CSS 无禁用特性、作用域正确 | PASS（人工 QA） | QA JSON `autoOpen`/`layout1024`：modal 1180×911（scroll 909/909、无横向溢出）/980×694（692/692、viewport scrollWidth=1024）；`layout_1024` 焦点为 `.llm-anim__play`；截图 01、09、10 及 03/07 目检与声明一致（09 中字幕/图像处于动画早期显影，属正常动效帧）；CSS `src/styles/llm-animation.css:650-732` 全部 `.llm-anim-game*` 选择器；全文件 grep `color-mix(`/`:has(`/`@container`/`oklch(`/`light-dark(` 均为 0；未覆盖 `.topbar`/`.btn`/`.overlay` 全局规则。 |
| AC-GAME-ANIM-09 侧栏「推理动画」手动入口可打开同一浮层，关闭后仍在原局；不自动打开 | PASS | `GameScreen.tsx:835-850` `.brief-actions` 新增按钮 `data-testid=open-game-animation`，`onClick={openGameAnimation}`；`:383-387` 仅手动调用；测试 `gameAnimationOverlay.test.tsx:94-120`（打开、切预设、草稿保留、`onExit`/`onResult` 未调用、关闭后可重开）；QA `manual_open_cat`/`manual_closed`（activeElement 回 `open-game-animation`、composerValue 保留）与截图 03/04。 |
| AC-GAME-ANIM-10 非持久化模式浮层开关不丢局内状态；开关浮层不调用引擎/LLM/服务端、不发起远程请求 | PASS | 浮层为 GameScreen 内局部 state，不切屏/不重挂载（`GameScreen.tsx:154,875-877`，`App.tsx` 未加路由分支）；测试 `gameAnimationOverlay.test.tsx:151-170`（今日挑战：自动/手动开关后仍在局、草稿保留、save JSON 逐字节不变且无 marker）；开/关只改本地 state，不调用 `game.act`/LLM；QA `externalRequests=[]`、`saveHasMarker=false`、全程仅本地 `127.0.0.1:5180` 请求。自动化只覆盖每日挑战一个非持久化模式（spec 要求“至少一个”，满足）。 |
| AC-GAME-ANIM-11 既有测试、双 project typecheck、build 全绿；不改受保护文件；新增依赖 0 | PASS（build 未由审查者重跑） | 审查者实测：`npm run typecheck` exit 0；`npm run test:client` 84 files/676 tests passed；`npm run test:server` 18 files/180 tests passed；定向 6 files/58 tests passed；`git diff --check` exit 0；`git status` 无 `server/`、`shared/`、`tests/server/`、`.env*`、`package.json`、`package-lock.json`、`standalone/llm-process-animation.html`、既有 tracked spec/plan 改动；依赖未变。`npm run build` 由 Captain 记录通过（136 modules，仅 chunk 警告）；因只读限制（build 会写 `dist/`）审查者未重跑，类型检查与 Vite 配置未发现阻断风险。 |
| AC-GAME-ANIM-12 README/standalone README、新 spec/plan、SDD 报告/QA/独立审查/收口报告同步；文档无未决标记 | 无法验证（收口未完成） | README `:64-75`、standalone README `:9,394-396,425-441`、新 spec/plan、task-1/2/3 报告、qa-report、qa-results 已同步且与实现一致；但审查时 `.superpowers/sdd/game-animation-auto-overlay/final-report.md` 不存在，新 plan 的 21 个 `- [ ]` 均未勾选（见 F-04）。独立审查即本文件。其余文档未发现与实现矛盾（README 两处措辞边界见 F-03）。 |

## 2. Findings

**Blocker：无。Major：无。** 以下均为 minor。

### F-01（minor）恢复“已结算”的存档进入关卡时，自动浮层会与 ResultOverlay 同时打开

- 位置：`src/ui/screens/GameScreen.tsx:153-159`（`initialAutoOpen` 未检查 `view.result`）、`:875-899`（动画浮层与结果浮层各自条件渲染）；相关：`src/App.tsx:510`（`initialState` 来自 `revived`）、`:252-260`（标准局每次 state 变化持久化，含终局状态）；`src/storage/save.ts:593,656`（`status: 'ended'` 且 `result` 非空的 run 可合法读回）。
- 问题与证据：标准局在结算弹层出现后尚未点重试/下一关/退出就刷新（或关闭页面）时，`save.run` 保存的是 ended 状态。下次从标题「继续」进入，`GameScreen` 以 `view.result != null` 挂载；若已看标记此时未设置（例如上一轮遗留存档、quickMode 期间完成关卡后关闭 quickMode，或标记被清但存档仍为终局），`initialAutoOpen` 仍为 true，于是动画浮层与 `ResultOverlay` 两个 `ModalDialog` 同时 `showModal`。结果弹层渲染在后会压在最上层；在结果弹层点「重试」后 `game.reset()` 清掉 result，动画浮层仍留在重开后的关卡上。计划 Task 3 明确要求“若 `view.result` 出现则不在动画打开时出现”，当前实现未覆盖该条件。该状态属窄边界（正常流程中模态阻止操作、通常标记已写入），不会丢档/崩溃，也不影响 AC-01/02 声称的 MISSION BRIEF 排队，故定级 minor。
- requiredFix：在计算初始自动打开条件或渲染动画浮层时加入 `initialState?.result == null` / `view.result === null` 条件（例如 `const [initialAutoOpen] = useState(() => !quickMode && !hasSeenGameAnimation() && initialState?.result == null)`，并在渲染处不退化为与结果弹层共存）；若因终局状态跳过自动浮层，保持不写 marker，之后正常进入新关卡仍能首次自动出现。补充一个终局 `initialState`（或 seed ended run 后从标题继续）+ marker 未设置的回归测试，断言只有结果弹层打开、其中点重试后无动画浮层残留、下一次正常进入关卡仍会自动显示。

### F-02（minor）自动化测试对部分 AC 断言不充分（实现本身经代码核对正确）

- 位置：`tests/ui/gameAnimationOverlay.test.tsx:122-133`、`:82-90`、`:94-120`；`tests/ui/GameAnimationModal.test.tsx:105-115`、`:60-61`；`tests/ui/gameAnimationOverlay.test.tsx:135-147`。
- 问题与证据：
  1. AC-07 明确点名 `1–5`、`s`、`?`，但现有键盘隔离测试只发 `s` 与 `?`（`:125-126`），未断言 `1–5`、`Alt+1/2`、`Alt+D`、`u`、`t` 被禁用；关闭后“恢复”只复测 `?`。实现是统一 `enabled` 短路（`useKeyboard.ts:59`、`GameScreen.tsx:403-405`），结构性正确，但测试不能防止回归。
  2. “Space 不会误关浮层”只由 `GameAnimationModal.test.tsx:60-61` 断言焦点在播放键间接体现；`:105-115` 把 Space 发在 `document.body` 上，既未测焦点在 `.llm-anim__play` 上的原生激活，也未断言 `onClose` 未被调用。
  3. 未自动测试关闭后焦点归还（手动按钮/Esc 后回到 `open-game-animation`）；QA 仅验证了手动关闭后的 `activeElement`，且无 Esc 的焦点归还证据。spec §3.6 #3 要求关焦点归还。
  4. 手动重看路径的 marker 断言（`:112`）在 setup 默认已写入 `'1'` 的前提下是真空断言；marker 真正写入仅由自动关闭/Esc 测试证明（同一 `closeGameAnimation`，风险低，但测试文案“手动关闭写标记”未被独立验证）。
  5. reduced opt-in 后“不写回存档偏好”未直接断言（仅有每日挑战整体 save 不变的间接覆盖）。
- requiredFix：仅补测试，无需改产品逻辑：浮层打开时发 `1`–`5`/Alt 组合/`u`/`t` 并断言无状态变化；在聚焦 `.llm-anim__play` 时触发 Space（keydown + 原生 click 或真实按键语义）断言 `onClose` 未调用且 `data-playing` 翻转；手动入口/Esc 关闭后断言焦点回到 `open-game-animation`；手动路径先 `removeItem` marker 再断言关闭后写入 `'1'`；reduced opt-in 后断言 save JSON/`prefs` 不变。

### F-03（minor）README 对 quickMode 与刷新边界的表述过于绝对

- 位置：`README.md:71`（“关闭（按钮或 Esc）后才写入。刷新/继续不会再次出现；……`quickMode` 跳过自动浮层且不写标记，关闭快速模式后首次进入关卡仍会出现。”）
- 问题与证据：实现与 spec §3.1/§3.4 一致：自动显示不写、关闭才写、quickMode 跳过自动不写。但 `closeGameAnimation()`（`GameScreen.tsx:389-391`）对**手动**重看关闭也无条件 `markGameAnimationSeen()`，因此若玩家在 quickMode 下从侧栏手动观看并关闭，标记会被写入，之后关闭 quickMode 不会再自动出现；另外若在自动浮层打开但尚未关闭时刷新，标记尚未写入，下次进入仍会再次出现。README 这两句没有限定条件，而 `:74` 又写了“手动重看……关闭后仍写已看标记”，读者可能得出矛盾预期。行为无缺陷，仅文档精确性问题（spec §3.1 已写明）。
- requiredFix：建议将 README `:71` 改为：关闭后刷新/继续不再出现；quickMode 跳过自动浮层且不写标记，若未手动观看并关闭浮层，关闭 quickMode 后首次进入仍会出现；手动观看并按关闭则会写入“已看”（与 `:74` 呼应）。

### F-04（minor）实现计划未收口：plan 21 个步骤均未勾选，`final-report.md` 尚未生成

- 位置：`docs/superpowers/plans/2026-12-16-game-animation-auto-overlay.md`（21 个 `- [ ]`，0 个 `- [x]`）；`.superpowers/sdd/game-animation-auto-overlay/` 下无 `final-report.md`（task-1/2/3 报告、qa-report、progress、review 之外缺收口报告）。
- 问题与证据：README/standalone README、新 spec/plan、task 报告、QA 证据均存在且与实现一致，AC-GAME-ANIM-12 还要求“独立审查/收口报告同步、文档无未决标记”。审查时 `final-report.md` 按流程应在审查后生成，plan 勾选状态也未更新（21 个未勾选项容易被误读为未完成）。这不影响代码验收，但使 AC-12 在审查时无法判定 PASS。
- requiredFix：Captain 在本次审查后生成 `final-report.md`（文件清单/哈希、门禁结果、AC 逐条结论、本审查 findings 处置、已知限制、未 commit/push），并更新 plan 步骤勾选/状态（或明确说明以 SDD 报告为准）；无需改实现/测试。

## 3. 已运行验证命令与结果

均在仓库根 `D:\LLM模拟器` 执行（只读审查，除本 `review.md` 外未写项目文件）：

| 命令 | 结果 |
|---|---|
| `npm run typecheck` | 通过（client + server 两个 project，exit 0） |
| `npx vitest run tests/ui/gameAnimationOverlay.test.tsx tests/ui/GameAnimationModal.test.tsx tests/storage/gameAnimationSeen.test.ts tests/ui/GameScreen.test.tsx tests/ui/appFlows.test.tsx tests/ui/llmAnimationScreen.test.tsx --reporter=dot` | 6 files / 58 tests passed（exit 0；有既有的 `GameScreen` React `act(...)` 警告，见 task-3 报告已记录，不影响断言） |
| `npm run test:client -- --reporter=dot` | 84 files / 676 tests passed（exit 0） |
| `npm run test:server -- --reporter=dot` | 18 files / 180 tests passed（exit 0） |
| `git diff --check` | 无输出（exit 0） |
| CSS 禁用特性 grep（`color-mix(`/`:has(`/`@container`/`oklch(`/`light-dark(`） | 全部 0 命中；`.llm-anim-game*` 选择器位于 `src/styles/llm-animation.css:650-732` |
| 受保护文件/依赖核对（`git status --porcelain`、`git diff --name-only`） | 无 `server/`、`shared/`、`tests/server/`、`.env*`、`package.json`、`package-lock.json`、`standalone/llm-process-animation.html`、既有 tracked spec/plan 改动；无新增依赖 |
| 未运行 | `npm run build`（会写 `dist/`，超出只读限制；沿用 Captain 已记录结果）、dev server/浏览器 QA 重跑（明确禁止启动 dev server；审查 QA JSON 与截图代替） |

自动化核对补充：`tests/setup.ts:93-97` 默认写入 `INTRO_SEEN_KEY` 与 `GAME_ANIMATION_SEEN_KEY='1'`，`afterEach` 清空 localStorage（`:88-91`），因此既有游戏/App 测试仍表示“已看过”，新测试显式 `clearAnimationSeen()` 后才验证“首次”，语义正确；全量 676 项通过说明未破坏既有测试。`GameScreen` 仅在 `gameKey` 变化（进入关卡/继续/下一关/沙盒重试等）或离开游戏屏时重挂载，marker 已写后不会再次自动弹出；标准重试使用 `game.reset()` 原地重置，不重挂载。

## 4. 残余风险 / 无法验证项

- `npm run build` 未由独立审查重跑（只读限制）；Vite 构建结果以 Captain 记录和类型检查为据。
- 浏览器 QA 仅覆盖标准关卡路径；自动浮层在沙盒/专家/短训/每日挑战的真实浏览器路径未单独截图，它们与标准共用 `GameScreen` 且每日挑战有 App 集成测试；风险低。
- QA 证据 `logErrors` 7 条只有通用 404 文本、无 URL；报告将其归因于 favicon 404 与 `index.html` 无 favicon、7 次 reload 的计数一致，但 JSON 本身不能独立证明 URL；`consoleErrors=0`、`exceptions=0`、`externalRequests=[]` 与 `requestCount=876` 一致。
- 1024×768 的截图 10 未直接展示侧栏手动按钮（折叠布局下位于可视区域外）；QA JSON 用 DOM 查询断言 `manualButton=true` 且 `viewport.scrollWidth=1024`，1600×1000 截图 03 直接可见该按钮。规格未要求 1024 首屏可见，暂不列为缺陷。
- 未在浏览器中人工复测 Esc 关闭与动画快捷键；单元测试用 setup 的 `cancel` 派发和 `fireEvent` 覆盖，真实原生 dialog 的 Esc/Tab 行为依赖既有 `ModalDialog` 模式与 Chrome/Edge/Firefox 原生实现。
- 上一轮路线 B 的未提交改动无法从 git 基线与本轮逐行区分；本轮审查基于工作树内容与任务清单，未发现既有 spec（`2026-12-16-llm-animation-game-integration-design.md`）被本轮改动破坏的证据。
- 自动化中“手动关闭写 marker”为真空断言（setup 默认已写）、终局存档叠加浮层无测试；已分别在 F-02/F-01 记录。

## 5. 给 Captain 的收口建议

1. 产品代码可保持现状；若要消除 F-01 窄边界，只需在 `GameScreen` 自动打开条件中排除已有 `view.result` 的续局并在结果弹层重试后确认无残留，补一条回归测试即可。
2. 按 F-02 补齐自动化断言（键盘 1–5/Alt/恢复正常、Space 不关闭、关闭后焦点归还、手动关闭 marker 非真空、reduced opt-in 不写偏好），这是纯测试补强，不改变通过结论。
3. 按 F-03 精确化 README 的 quickMode/刷新措辞，避免与“手动重看关闭写标记”冲突。
4. 写 `final-report.md`（含本 review 的 minor 处置/接受说明）并更新 plan 勾选状态；完成后即可认为 AC-GAME-ANIM-12 闭环。保持无 commit/push。

