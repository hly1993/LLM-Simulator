# 路线 B 扩展：首次进入关卡时自动展示推理动画浮层 设计规格

- 文档类型：设计规格（design spec）
- 日期：2026-12-16
- 状态：已批准（2026-12-16）；用户确认保留侧栏手动重看按钮（§3.4）
- 上游：`docs/superpowers/specs/2026-12-16-llm-animation-game-integration-design.md`（该规格 §1「不把动画嵌入具体关卡流程」的非目标仅针对上一轮；本规格是对它的增量扩展，其余约束继续有效）
- 用户需求原话：「我希望玩家在正常闯关中也能看到动画」；经确认：
  - 出现方式：**特定时机自动出现**，具体为**首次进入关卡时**；
  - 频率：**每个存档只出现一次**；
  - 闯关内浮层能力：**播放 + 预设切换**（不含文案编辑与图片上传）。

## 1. 目标与为何这样做

让玩家在正常闯关过程中自然看到「多模态大模型如何读懂一张图」动画，而不必退出到标题页。动画作为一次性教学引导，在第一次进入关卡时自动叠加，关闭后继续当前关卡；完整编辑/上传仍留在标题页的「推理动画」屏。

| # | 目标 | 可见证据 |
|---|---|---|
| G1 | 玩家第一次进入任意关卡（标准/专家/短训/沙盒/今日挑战）时，自动显示动画浮层；不离开当前关卡、不丢当前游戏状态 | 自动化测试 + 浏览器 QA：首次进入出现 `game-animation-modal`，关闭后仍处于同一局 |
| G2 | 动画浮层可关闭/跳过，关闭后正常继续（若有待展示的 MISSION BRIEF，则在动画关闭后才显示概念卡）；关闭动画后才标记「已看」 | 测试：`forcedConcept` 与动画顺序；Esc 与按钮关闭均正常 |
| G3 | 每个存档只自动出现一次；使用独立本地记录，不改 SaveFile schema；重置存档后视为新存档可再次出现 | 存储模块单测/交互测试；`resetSave` 清除标记 |
| G4 | 浮层内可切换「月夜灯塔」「橘猫窗台」并从头播放；提供播放/暂停、分幕、上一幕/下一幕、重播、速度控制；不提供编辑/上传 | 组件测试 + QA 截图 |
| G5 | 打开浮层期间，GameScreen 全局快捷键停用；动画自身快捷键（焦点在动画内时）可用；关闭后恢复游戏快捷键、不误触发游戏动作 | 键盘测试：浮层打开时按 `1`/`s`/`?` 不触发游戏动作；Esc 关闭 |
| G6 | reduced/quickMode 语义合理：`reduced` 传入组件（初始静帧、按钮「播放动效」）；quickMode 跳过自动浮层且不标记已看 | 测试：reduced / quickMode 分支 |
| G7 | 不回归既有游戏：现有测试继续通过（测试 setup 默认已看），不改引擎/存档/LLM/服务端/独立 HTML | `npm test`、`npm run typecheck`、`npm run build` |

### 非目标

- 不把动画嵌入 EffectWindow/BriefPanel 或常驻播放器；不做自动播放到关卡结果页。
- 不在闯关浮层内提供文案编辑与本地图片上传。
- 不修改 `SaveFile`/`prefs` schema、迁移逻辑、引擎、服务端、LLM 客户端或 `standalone/llm-process-animation.html`。
- 不新增依赖；不改变标题页/关卡选择的「推理动画」完整屏入口与其行为。

## 2. 方案对比（已选 A）

- **A（选中）在 GameScreen 上叠加模态浮层，自动触发一次**
  - `GameScreen` 保持挂载，用现有 `ModalDialog` + `LlmProcessAnimation` 渲染浮层；关闭即继续原局。
  - 优点：不卸载 GameScreen，因此标准局与非持久化模式（沙盒/每日/专家/短训）都不会丢状态；不新增路由、不需要把游戏状态跨屏搬运，也不触碰存档结构。
  - 代价：新增一个游戏内组件、触发状态与本地「已看」标记；需要处理与 MISSION BRIEF、全局快捷键的排队。
- **B 进入关卡后切到动画屏，关闭再回 GameScreen（拒绝）**
  - 非标准模式当前不会持久化局内状态（`handleStateChange` 对 sandbox/daily/expert/drill 提前返回），切屏会丢进度或需要大改状态保存；开发/验证风险高。
- **C 常驻嵌入效果窗/侧栏小播放器（拒绝）**
  - 16:9 动画在窄侧栏中可读性差，挤压现有右侧信息栏；用户已选浮层形态。
- **D 只提供随时可点按钮（拒绝为主方案）**
  - 用户明确希望「特定时机自动出现」；但为便于自动一次后重看，本设计保留一个副作用很小的**手动重看按钮**（见 §3.4，用户已确认保留）。

## 3. 设计

### 3.1 存储：独立的「已看」标记

- 新模块 `src/storage/gameAnimationSeen.ts`：
  - `GAME_ANIMATION_SEEN_KEY = 'llm-agent-sim/game-animation-seen'`，值 `'1'`；
  - `hasSeenGameAnimation()`、`markGameAnimationSeen()`、`clearGameAnimationSeen()`；均复制 `src/storage/intro.ts` 的 try/catch 隐私模式降级。
- 不写入 `SaveFile`；不影响 v1/v2 迁移与 `save.run` 语义。
- **每个存档语义**：标记保存在浏览器本地；`App.resetSave()`（标题页「重置存档」）调用 `clearGameAnimationSeen()`，让新存档能再次看到；不依赖 `savedAt` 等会变化的字段。普通刷新/继续/新关卡复用同一标记。
- 自动浮层关闭（关闭按钮/跳过/Esc）时写入标记；`quickMode` 跳过自动浮层时不写标记（之后关闭 quickMode 仍会首次出现）。手动重看并在关中关闭时也写入（视为已看）；详见 §3.4。
- 测试基建：`tests/setup.ts` 默认设置该 key 为 `'1'`（与 `INTRO_SEEN_KEY` 同理），保证既有测试代表「已看过」；新增测试显式 `removeItem` 后验证自动出现。

### 3.2 触发与 MISSION BRIEF 顺序

- 在 `GameScreen` 挂载时读取一次：
  - `autoOpen = view.result === null && !quickMode && !hasSeenGameAnimation()`（恢复已结算存档时不自动打开，避免与结算层叠加）；
  - `animationOpen` 初始为 `autoOpen`；
  - 若 `forcedConcept` 为真且 `autoOpen` 为真，概念卡初始不打开（避免两个模态叠加），等动画关闭后再打开。
- 自动浮层关闭后：`markGameAnimationSeen()`；若进入时 `forcedConcept` 为真且尚未展示过概念卡，则 `setConceptOpen(true)`，之后走原有 `onConceptSeen` 流程。
- 若 `quickMode` 为真或已看：不显示自动浮层，`forcedConcept`/概念卡行为与现状一致。
- 触发范围：任意模式的第一次 `GameScreen` 挂载都算「进入关卡」（由进入关卡/继续/沙盒/每日/专家/短训产生）；同一存档里只在第一次出现。
- 浮层打开时不调用引擎动作、不修改游戏状态；游戏只是被模态遮挡，关闭后状态原样继续。进入关卡时原有的 `onStateChange` 持久化行为保持既有逻辑，浮层不额外写存档。

### 3.3 闯关动画浮层组件

- 新组件 `src/ui/components/GameAnimationModal.tsx`（由 GameScreen 条件渲染）：
  - Props：`onClose: () => void`、`reduced: boolean`（来自 GameScreen 的 `reduceMotion` 实际生效值）。
  - 外层用现有 `ModalDialog`：`className="llm-anim-game-modal"`、`labelledBy="game-animation-title"`、`data-testid="game-animation-modal"`、`onClose`；原生 dialog 提供模态、Esc 与（不支持 `showModal` 时的）焦点陷阱；`overlay` 背景沿用现有样式。
  - 头部：`h2#game-animation-title`（如「推理动画：模型如何读懂一张图」）、简短说明（如「关闭后继续当前关卡」）、预设按钮（月夜灯塔 / 橘猫窗台，`aria-pressed`）、关闭/跳过按钮（`data-testid="game-animation-close"`，文案「跳过并继续」或「关闭并继续」，最终取一致的一个）。
  - 内容：`<LlmProcessAnimation key={presetId} scenario={preset.scenario} autoplay reduced={reduced} showHeader={false} showChrome headingLevel={3} />`；切换预设通过 key 重挂载从头播放；不渲染编辑/上传 UI。
  - 焦点：打开后把焦点放到动画的播放/暂停按钮（用 `useEffect` 在挂载后查询容器内 `.llm-anim__play`；`ModalDialog` 仍传关闭按钮作为 fallback 初始焦点），使 Space/←/→/R 可用且 Space 不会意外关闭浮层；关闭/Esc 由 `ModalDialog` 恢复之前的焦点。
  - 键盘：浮层打开时 GameScreen 的 `useKeyboard` 禁用以避免 `1–5`/`s`/`?` 等穿透；动画组件自身只在其根内或 body 焦点时响应；其他对话框/外部控件不拦截。
  - 状态：浮层自身持有 `presetId`（默认 `lighthouse`）；关闭即卸载组件，下次打开回到默认预设。

### 3.4 侧栏手动重看入口（已批准保留）

- 在 GameScreen 右侧信息栏 `.brief-actions`（现有「概念」「详细模式」按钮旁）增加小按钮「推理动画」`data-testid="open-game-animation"`，点击打开同一浮层（可用预设切换，无编辑/上传）；关闭后继续原局，并写入「已看」标记。
- 目的：自动出现每个存档只有一次；若玩家当时跳过或想再看，闯关中仍有入口。该按钮不自动触发、不改变触发时机。
- 若以后用户不希望常驻按钮，可单独删除本条，仅保留首次自动出现；其余设计不变。

### 3.5 样式与布局

- 新增样式追加到 `src/styles/llm-animation.css`，全部 `.llm-anim-game-*` / `.llm-anim-game-modal` 前缀；不使用禁用 CSS 特性（`color-mix(`、`:has(`、`@container`、`oklch(`、`light-dark(`），兼容目标仍为 Chrome/Edge 109、Firefox 115。
- 浮层外观：深色面板、边框/圆角沿用 tokens；最大宽约 `min(1180px, 94vw)`、`max-height: 92vh`、必要时内部纵向滚动；头部/预设/关闭按钮紧凑布局。
- 播放器宽度在浮层内自适应：目标 1600×1000 与 1024×768 下浮层无横向溢出、优先一屏可见（不滚动），若受高度限制允许浮层内部纵向滚动；具体宽度在实现/浏览器 QA 中调准并记录。
- 模态遮罩沿用 `.overlay`；不覆盖既有全局 `.topbar`/`.btn`/`.overlay` 规则。

### 3.6 测试与文档

- 新增测试（例如 `tests/ui/gameAnimationOverlay.test.tsx` 与必要的存储测试）：
  1. **默认已看**（setup 默认）：GameScreen 不自动弹浮层，既有 forcedConcept/概念卡流程不变；现有全套游戏/App 回归。
  2. **首次自动**：清除标记后挂载 GameScreen（forcedConcept=true）：出现 `game-animation-modal`，不出现概念卡；组件为 lighthouse、autoplay、showChrome、headingLevel=3；关闭后标记为已看，概念卡出现；再次挂载不自动出现。
  3. **关闭方式**：关闭按钮、Esc 均关闭并写入标记；`ModalDialog` 焦点归还。
  4. **预设切换**：点击「橘猫窗台」→ `key` 重挂载、从头播放、`aria-pressed` 正确；无编辑/上传控件。
  5. **quickMode**：标记未设置但 quickMode=true 不自动弹、不写标记；关闭 quickMode 后首次进入才弹。
  6. **reduced**：传入 reduced=true 时组件初始静帧/无 rAF/显示「播放动效」，点击/opt-in 后可播放。
  7. **键盘隔离**：浮层打开时游戏快捷键（1–5/s/? 等）不触发动作；动画按钮可播放/暂停/切幕；关闭后游戏快捷键恢复。
  8. **手动入口**（若保留 §3.4）：打开浮层、可关闭、复用同一预设/播放能力；关闭后仍留在原局。
  9. **重置存档**：`resetSave` 后标记被清除，下一次进入关卡再次自动出现（App 集成测试）。
  10. **状态保持**：沙盒/每日/专家/短训模式下打开并关闭浮层后，局内状态/输入草稿不丢（至少一个非持久化模式覆盖）。
- 文档：更新 `README.md` 的「多模态推理动画（游戏内）」与已知限制，说明自动出现时机、每存档一次、quickMode 跳过、重置存档可再出现、手动重看入口（若保留）、浮层能力；更新 `standalone/README.md` 路线 B 状态；新增本 spec 与实现计划；SDD 报告/QA/独立审查/收口报告。
- 浏览器 QA（Edge headless + CDP）：清除标记后进入关卡验证自动浮层、MISSION BRIEF 排队、关闭继续、预设切换、reduced、1024×768 与 1600×1000 布局、无 console error/远程请求、存档结构不变；截图写入 `.superpowers/sdd/.../qa/`。

## 4. 验收标准（AC）

- **AC-GAME-ANIM-01** `[机检+人工]` 标记未设置、非 quickMode 且不是恢复已结算存档时，首次进入任意模式关卡自动显示动画浮层（默认月夜灯塔、autoplay、showChrome、无编辑/上传）；关闭后留在同一局且状态不变；恢复已结算存档时直接显示结算层、不自动弹浮层。
- **AC-GAME-ANIM-02** `[机检]` 自动浮层显示时不同时显示 MISSION BRIEF；若 `forcedConcept=true`，关闭动画后才显示概念卡，之后按原流程 `onConceptSeen`；`forcedConcept=false` 时直接回到关卡。
- **AC-GAME-ANIM-03** `[机检]` 关闭（按钮/Esc）后写入独立 localStorage 标记 `llm-agent-sim/game-animation-seen='1'`；同一存档后续进入关卡不再自动出现；标记不存在于 SaveFile schema；`resetSave` 清除标记，下一次进入可再次出现。
- **AC-GAME-ANIM-04** `[机检]` 标记已存在或 `quickMode=true` 时不自动显示；quickMode 跳过时不写标记，之后关闭 quickMode 仍可首次自动出现。
- **AC-GAME-ANIM-05** `[机检]` 浮层内可切换「月夜灯塔」「橘猫窗台」并从头播放；播放/暂停、分幕/上一幕/下一幕/重播/速度控制可用；不出现文案编辑、图片上传。
- **AC-GAME-ANIM-06** `[机检]` reduced=true 传入组件，初始静帧/无 rAF、按钮「播放动效」可用；手动 opt-in 后可播放；不写回存档偏好。
- **AC-GAME-ANIM-07** `[机检]` 浮层打开时 GameScreen 全局快捷键停用（含 `1–5`、`s`、`?`）；动画自身键盘在焦点位于动画内/body 时可用；外部控件不误触发；关闭后游戏快捷键恢复、无残留监听。
- **AC-GAME-ANIM-08** `[人工]` 1600×1000 与 1024×768 下浮层无横向溢出、主要区域与关闭/预设/播放控件可见可操作；无元素重叠裁切；CSS 无禁用特性、全部 `.llm-anim-game*`/`.llm-anim-*` 作用域。
- **AC-GAME-ANIM-09** `[机检]` 若保留手动重看入口：`brief-actions` 中「推理动画」按钮可打开同一浮层，关闭后仍在原局；不自动打开。
- **AC-GAME-ANIM-10** `[机检]` 非持久化模式（至少沙盒/每日/专家/短训之一）浮层开关不丢局内状态；开启/关闭浮层不调用引擎/LLM/服务端，不发起远程请求。
- **AC-GAME-ANIM-11** `[机检]` 既有测试、双 project typecheck、`npm run build` 全绿；不修改 `server/`、`shared/`、`tests/server/`、`.env*`、`package-lock.json`、既有预存 spec/plan、`standalone/llm-process-animation.html`；新增依赖为 0。
- **AC-GAME-ANIM-12** `[机检+人工]` README/standalone README、新 spec/plan、SDD 报告/QA/独立审查/收口报告同步；文档无未决标记。

## 5. 实现阶段确认（2026-12-16）

- 浮层关闭按钮最终文案：**「关闭并继续」**（与 `Esc` 语义一致）。
- 焦点：`ModalDialog` 先聚焦关闭按钮，父组件 effect 随后把焦点移到 `.llm-anim__play`（component test 与浏览器 QA 均验证 `activeElement` 为播放/暂停按钮；Space 不误关浮层）。预设切换后同样回到播放按钮。
- 布局实测（Edge headless，1600×1000）：弹窗 1180×911、内部 `scrollHeight=909/clientHeight=909`、无内部滚动、无横向溢出；播放器区 1120×794；1024×768：弹窗 980×694、内部 `scrollHeight=692/clientHeight=692`、无内部滚动、文档 `scrollWidth=1024` 无横向溢出。
- 侧栏手动重看按钮已保留（`.brief-actions`「概念 / 详细模式 / 推理动画」）。
- 标记 key：`llm-agent-sim/game-animation-seen='1'`；`tests/setup.ts` 默认已看以保持既有测试语义。
