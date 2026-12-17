# 路线 B 改动独立审查报告

- 日期：2026-12-16
- 审查者：独立代码审查者（未参与实现，只读审查）
- 审查范围：工作树未提交的「路线 B：多模态推理动画接入游戏 + 动态文案/图片」改动：`src/features/llm-animation/*`、`src/ui/screens/LlmAnimationScreen.tsx`、游戏入口/样式改动、5 个新增测试文件 + `canvasMock`、README/standalone README、新 spec/plan 与 `.superpowers/sdd/llm-animation-game-integration/` 证据。
- 审查方式：逐文件阅读源码与测试；与 `standalone/llm-process-animation.html` 内嵌 v1 数据做全量结构化对比；只读 tsx 探针复现边界；CSS 选择器/禁用特性静态扫描；`git diff/status` 范围核对；抽查 QA JSON 与关键截图（`read_image` 检查 00/02/13/15/19/21/22/26/29/30）；定向运行新增测试与 client 类型检查。未修改任何实现、测试、配置或 QA 产物。

## 结论

**NEEDS REVISION**

存在 1 个 major 缺陷（F-01：分词器按 UTF-16 长度判断“单字”，非 BMP 字符/emoji 无法参与合并，使 ≤14 字符的合法提问与 ≤24 字符的合法回答被误判超限；违反 spec §2.4 与 AC-DATA-03 的合法边界承诺）。其余功能、架构边界、CSS/确定性、浏览器 QA 证据整体质量高；F-02~F-06 为 minor（组件键盘作用域边界、文档/证据同步、布局声明与 QA 不一致、getData 只读性、测试缺口）。F-01 修复量很小，修完并补边界测试后可复审收口。无 blocker。

## AC 核对表

| AC | 结论 | 证据 |
|---|---|---|
| AC-DEL-01 | PASS | `git diff --name-only` 仅 6 个文件（README、`src/App.tsx`、`src/main.tsx`、`src/styles/tokens.css`、`TitleScreen.tsx`、`LevelSelectScreen.tsx`）；`package.json`/`package-lock.json` 无 diff（无新增依赖/构建步骤）；`server/`、`shared/`、`tests/server/`、`.env*` 无改动；`renderer.ts` 自包含迁移，组件不加载 `standalone/`；`standalone/llm-process-animation.html` 全目录在 git 中为未跟踪（先前任务产物），无法用 diff 证明未改，静态检索未见路线 B/游戏引用，按报告声明未改（见残余风险）。 |
| AC-DATA-01 | PASS | `tests/features/llmAnimationScenario.test.ts`（24 通过）；审查者用 tsx 将 `compileScenario(LIGHTHOUSE_SCENARIO)` 与 `standalone/llm-process-animation.html` `#llm-anim-data` 全字段深比较：`meta/promptChars/templateTokens/textTokens/patches/imageTokens/sequence/outputTokens/attention/qa/scenes` **逐值相同**；`prefill` 仅键序不同；`decode` 额外含 `terminalFrom=22.5`、`duration=24`。14 字符→11 token、12 输出 token、29 序列、174→246、108s、7 幕时长 `[10,14,16,12,18,24,14]`、2 张 QA、12 步手写注意力全量一致。 |
| AC-DATA-02 | PASS | 场景测试自定义用例 + 代码核对（`scenario.ts:438-637`）：M=1/M=7/M=12、k=1/k=7/k=10/k=11 均覆盖；`decode.duration=3+1.75M`、`totalDuration=87+1.75M`、`prefill.kvCells=6N`、`kvFinal=6N+6M`；注意力行数=M、每行 `4+(s%4)` 目标、权重两位小数、和=1.00、降序、因果、无重复、ID 前缀/position 合法；字幕逐幕连续（含解码 M+2 条）；token 拼接等于输入。QA `dynamic-results.json` 印证 7-token（99.25s/192 格）与 1-token（4.75s/120 格）动态数据。 |
| AC-DATA-03 | **FAIL** | 空/空白/超长/含空白/回答超 24 字错误与简短/最长 CJK 边界均通过（`llmAnimationScenario.test.ts:388-408`、`:344-386`）；但**非 BMP 字符**边界被误拒：审查者用 tsx 探针实测 14 个 emoji 的提问 → `{ok:false, errors:["提问过长：最多 11 个文本 token（当前 14 个），请精简提问。"]}`；14 个 emoji 的回答 → `回答过长：最多 12 个 token（当前 14 个）`；`"请描述这张图" + 8 个 emoji`（14 个 code point）同样报 12 token。UI 计数器用 `Array.from` 显示 14/14 字，却禁用应用。根因见 F-01。 |
| AC-DATA-04 | PASS（附注） | 指定三用例通过：14 字无词典词→3 次补充合并→11 token、回答 10 字→7 token、橘猫预设（13 字→10 token / 12 token 输出）见 `llmAnimationScenario.test.ts:193-256,344-364`；合并记录 `chars` 连续且拼接相等。非 BMP 字符的补充合并规则缺陷归入 F-01（不影响上述三用例）。 |
| AC-IMG-01 | PASS | lighthouse 用 `makeLighthouseArtCanvas()` 程序绘制（`renderer.ts:755-763`）+ 手写 patch 语义（`lighthouseAuthored.ts:9-73`）；src 图片进入场景 01（`renderer.ts:1035-1051`）与 03 4×4 切块（`:1526-1540`）；失败时 `notice` 可读提示 + 占位图（`LlmProcessAnimation.tsx:445-488`、测试 `llmAnimation.test.tsx:495-523`）；名称清洗/回退测试 `llmAnimationScenario.test.ts:410-433`。QA 截图 15（橘猫输入）、16（橘猫视觉）、17-19（上传图片/输入/视觉）目检正常。 |
| AC-COMP-01 | PASS | 默认渲染/画布 `role=img`、aria-label 随幕更新、`aria-describedby` 关联 summary+caption、`h2`（可 `h3`）、根 7 个 `data-*` 同步均测试（`llmAnimation.test.tsx:73-151,252-273`）；`syncDom` 按实际 DOM 比较写入（`LlmProcessAnimation.tsx:335-375`）。 |
| AC-COMP-02 | PASS（附注） | 播放/暂停/首次点击即暂停、上下幕/分幕/重播/速度循环/时间读数/键盘/handle/RangeError/快照冻结均测试（`llmAnimation.test.tsx:153-250,203-250`）；`getState` `Object.freeze`（`controller.ts:102-117`）。键盘仅对白名单标签/输入控件放行，外部 role 型可聚焦元素与外部非交互焦点的边界偏差见 F-02（minor）。 |
| AC-COMP-03 | PASS | reduced 初始终态静帧（t=10.00、无 rAF）、`播放动效` 按钮可点、hint 可见、`play()`/body Space no-op、点击按钮或 handle `optIn()` 生效、当前幕/时间续播、幕末/末幕规则、reduced prop 变化停止、CSS 过渡关闭均测试（`llmAnimation.test.tsx:334-433`、`llmAnimationController.test.ts:303-355`、`llm-animation.css:314-328`）；QA 截图 22/23 与 `qa-results.json` `reduced_initial/reduced_optin` 一致（10.00 → tokenize 1.03）。注：`setReduced(true)` 保持当前 t 而非跳终态，与 standalone v1 `3867-3875` 行为一致；task-2 报告“置终态”为文档错误（F-03）。 |
| AC-COMP-04 | PASS | `!reduced && !playing && t===0` 才绘制提示并设 `data-pause-hint=true`（`LlmProcessAnimation.tsx:189,343-344,403`、`renderer.ts:3138-3166,3185`）；测试初始提示/播放后清除/reduced 不绘制（`llmAnimation.test.tsx:73-121,335-375`、`llmAnimationRenderer.test.ts:120-143`）。 |
| AC-COMP-05 | PASS | autoplay 真实启动 rAF、首帧基准+0.1s 上限、跨幕、末幕停止并显示“重播”、无残留 rAF、卸载取消均测试（`llmAnimation.test.tsx:294-331`、`llmAnimationController.test.ts:77-149,225-250`）；场景变化清理旧 controller/renderer/监听/ResizeObserver 并取消旧 rAF、旧图片 onload 以 `disposed`+`loadToken` 丢弃（`LlmProcessAnimation.tsx:272-273,459-487,551-561`），场景切换测试偏弱（F-06），但代码核对成立。 |
| AC-UI-01 | PASS | 标题页/关卡选择入口按钮与可选 prop（`TitleScreen.tsx:70-79`、`LevelSelectScreen.tsx:54-63`）；App `screen:'animation'`、`animationReturn` 来源回归、`openAnimation` 不写存档/不调迁移（`App.tsx:101,366-370,402,429,432-439`）；测试 `llmAnimationScreen.test.tsx:281-327`；QA `00-title`、`entered_animation`（唯一 h1）、`back_to_title saveUnchanged:true`、`save_unchanged_on_enter:true`。关卡选择入口为单测覆盖，无对应人工截图。 |
| AC-UI-02 | PASS | 预设切换更新摘要/文本/图片名并从头播放、`aria-pressed`、编辑器打开时切预设同步草稿并关闭编辑器均测试（`llmAnimationScreen.test.tsx:78-114`、`LlmAnimationScreen.tsx:166-177`）；QA 截图 14-16 与 `cat_preset` 状态一致。 |
| AC-UI-03 | PASS | 字段/计数/焦点、空/超 14 字/含空白/回答超 24 字错误与禁用、合法应用后关闭编辑器/重挂载/从头播放/摘要与解码 7 步更新、取消不应用、输入焦点快捷键隔离均测试（`llmAnimationScreen.test.tsx:116-222`）；QA 截图 09-10、12-13 与 `custom_applied/custom_decode/custom_output` 一致（总时长 99.25s 由编译/组件测试覆盖）。回答 token>12 的中文错误路径存在但无专门用例（F-06）。 |
| AC-UI-04 | PASS | 非图片/6MB 错误禁用、合法 PNG 读取后名称/预览/data URL、应用后摘要含新图片名、恢复当前图片均测试（`llmAnimationScreen.test.tsx:224-278`）；`uploadSeqRef` 丢弃过期 FileReader 回调（`LlmAnimationScreen.tsx:148-266`）；QA 截图 17-19 与 `uploaded-draft/upload-applied/upload-input/upload-vision` 一致（`imageName: s06-end-1600`，`externalRequests: []`）。 |
| AC-A11Y-01 | PASS | 所有按钮原生 `button type=button`；组件/屏幕按钮中文 aria-label/名称；分幕仅当前 `aria-current="step"`（React state + syncDom，`LlmProcessAnimation.tsx:179,335-374,710-728`）；字幕 `aria-live="polite" aria-atomic="true"` 且同值不重写（MutationObserver 测试 `llmAnimation.test.tsx:577-591`）；编辑器 label `htmlFor`、错误 `role="alert"`、打开聚焦输入、应用/取消焦点回切换按钮（`LlmAnimationScreen.tsx:137-139,148-153,221,323-414`）；焦点可见基线 `base.css:110`、`components.css:2043` 与 `llm-animation.css:289,547`。 |
| AC-A11Y-02 | PASS（附注） | 人工抽查截图：1600×1000（00/02/13/15/19/22/26/29/30）无重叠/裁切、文本与关键读数清晰；1024×768 截图 20/21 无横向溢出、编辑器单列可操作；`qa-results.json` `layout_1024` scrollW=1024、scrollH=768、编辑器展开 scrollH=1049；动态 N=25/M=7、N=19/M=1 布局正常。唯一偏差：应用预设/自定义后出现状态行时 `custom-applied` 等状态 scrollH=1025 > 1000（F-04 minor），但主要区域首屏可用且无横向溢出。 |
| AC-CSS-01 | PASS | 审查者独立解析 98 条规则，全部以 `.llm-anim` / `.llm-anim-screen` 开头；无 `color-mix(`、`:has(`、`@container`、`oklch(`、`light-dark(`（源码 + `llmAnimationScreen.test.tsx:330-345`）；无全局 `.topbar`/`.btn`/`button` 覆盖；`tokens.css:26` 仅新增 `--c-image-token`（全文件出现 1 次）；`main.tsx` 引入样式。 |
| AC-ROB-01 | PASS | 静态扫描 `renderer.ts/scenario.ts/controller.ts` 无 `Math.random`/`Date.now`/`new Date(`（测试 `llmAnimationScreen.test.tsx:347-354` + 审查者 grep）；renderer 用固定种子 `mulberry32`；控制器大 dt 上限 0.1s、64 循环保护、`clampTime`/`goTo` 钳制、快速切幕与非法参数测试（`llmAnimationController.test.ts:77-149,252-301`）。 |
| AC-DOC-01 | PASS（附注） | README 新增「多模态推理动画（游戏内）」含入口、动态编辑限制、组件 API 示例、与独立文件关系；`standalone/README.md:9,394-395,425-441` 标明路线 B 已落地；新 spec/plan 在 `docs/superpowers/`；SDD 5 份任务报告 + QA 日志/31 张截图齐备；本 review 已写入。遗留同步项：README 引用不存在的“§2.10”、task-2/4 报告与实现不完全一致、plan 复选框未勾选、standalone README 引用的 final-report 尚未生成、QA JSON `screenshots: []`（F-03 minor）。 |
| AC-REG-01 | PASS | `git diff --name-only` 仅上述 6 个允许文件，未触碰 `server/`、`shared/`、`tests/server/`、`.env*`、`package-lock.json` 与既有已跟踪 spec/plan；未跟踪新增文件属于本任务（另含上一任务未提交的 `standalone/` 与 `2026-12-16-llm-multimodal-animation*`）。审查者定向运行新增 5 个测试文件 80/80 通过、`npm run typecheck:client` 通过；全量 656 client/180 server/build 由 Captain 声明通过，审查者未重复全量运行（抽查未发现回归）。 |

## Findings

### F-01（major）分词合并用 UTF-16 `.length` 判断单字，非 BMP 字符（emoji / 扩展汉字）导致合法文案被误拒

- 文件：`src/features/llm-animation/tokenize.ts:98-99`、`src/features/llm-animation/tokenize.ts:114`
- 问题与证据：
  - `buildSegments` 在词典合并与补充合并中都用 `left.text.length === 1 && right.text.length === 1` 判断“单字”。`String.length` 是 UTF-16 码元数，emoji、CJK 扩展 B 等非 BMP 字符为 2，因此永远不会与相邻字符合并（词典合并检查同样失效）。
  - spec §2.4 明确“文本按 Unicode code point 拆分（`Array.from`）”且“因字符数≤14，最终必满足 k≤11”；AC-DATA-03 要求合法的 14 字符边界可通过。实现却在 14 个 code point 的 emoji 提问上返回 `提问过长：最多 11 个文本 token（当前 14 个）`（当前 13 个只需 2 次补充合并即可，实际一个都不能合）。
  - 审查者只读探针复现：
    - `compileScenario({ prompt: '😀😁😂😃😄😅😆😇😈😉😊😋😌😍', answer: '猫' })` → `{ ok:false, errors:["提问过长：最多 11 个文本 token（当前 14 个），请精简提问。"] }`（`Array.from(prompt).length === 14`）。
    - `validateScenario({ prompt:'图', answer:'😀😁😂😃😄😅😆😇😈😉😊😋😌😍' })` → `["回答过长：最多 12 个 token（当前 14 个），请精简回答。"]`（`Array.from(answer).length === 14 ≤ 24`）。
    - 更常见的混合文案 `'请描述这张图' + 8 个 emoji`（14 字符）也报 12 token；编辑器计数器按 `Array.from(...trim())` 显示 `14/14 字`，与错误文案自相矛盾。
  - 影响：用户输入含 emoji/非 BMP 汉字的合法长度文案会被错误拒绝；AC-DATA-03 合法边界失败，spec §2.4 的容量保证失效。
- requiredFix：在 `buildSegments` 两处合并条件改用 code point 数判断单字（如 `Array.from(left.text).length === 1 && Array.from(right.text).length === 1`，或直接基于 segment 的 `chars.length === 1`）；确保合并后 `chars`/`merge`/`mergeDesc`/字幕及 renderer 对 2 个 code point 的 token 文本仍正确。补充测试：14 个 emoji 提问→11 token（3 次合并）、24 个 emoji 回答→≤12 token、混合“请描述这张图+8 emoji”通过，并复核现有 CJK 用例不变。

### F-02（minor）全局键盘监听作用域比规格更宽：外部 role 型交互控件/外部可聚焦非交互元素会被拦截

- 文件：`src/features/llm-animation/LlmProcessAnimation.tsx:490-515`（辅助函数 `:106-117`）
- 问题与证据：
  - spec §2.8 要求“键盘仅当焦点位于组件内部或 body，且非输入控件/外部交互元素时生效”。当前 `onKeyDown` 只在目标“不在组件内且不是 body”且是白名单标签（`input/select/textarea/button/a/summary/contenteditable`）时提前返回；外部 `<div role="button" tabIndex={0}>`、`role="slider"`、`<section tabIndex={-1}>`（对话框常见焦点落点）等会继续执行 Space/←/→/R，甚至对 role 型外部可交互元素拦截方向键与 R。外部原生按钮/输入框不受影响（测试 `llmAnimation.test.tsx:275-291` 只覆盖 input，应用内动画屏外部控件均为原生 button/input，因此当前页面无实际冲突）。
  - 该组件对外承诺可嵌入宿主页面，此偏差会破坏宿主交互；属于契约边界缺陷而非视觉偏好。
- requiredFix：在计算 `target/owned` 后，凡 `target` 非空且 `!owned && target !== document.body && target !== document.documentElement` 即直接返回（组件内部原生按钮的 Space 仍由 `isSpaceEventTarget` 放行原生激活）；补充外部 `role="button"` 可聚焦元素与外部 `tabIndex={-1}` 容器的键盘隔离测试。

### F-03（minor）文档/证据与实现不一致或未同步

- 文件：`.superpowers/sdd/llm-animation-game-integration/task-2-report.md`、`task-4-report.md`、`.superpowers/sdd/llm-animation-game-integration/qa/qa-results.json:2`、`README.md`（新增章节“组件复用”附近）、`standalone/README.md:431`、`docs/superpowers/plans/2026-12-16-llm-animation-game-integration.md`
- 问题与证据：
  - task-2 报告称 `setReduced(true)`“停止时钟并置终态”；实际 `controller.ts:333-344` 仅停止 rAF 并置 `playing=false`，`t` 保持不变（与 standalone v1 `3867-3875` 一致，测试 `llmAnimationController.test.ts:304-319` 也只断言停止），报告与实现不符。
  - task-4 报告描述组件含 `domCache`、`renderNow(true)` 强制全量回写且“15/15 测试”；实际 `LlmProcessAnimation.tsx` 无 domCache/force 参数（用实际 DOM 值比较，`:315-375`），组件测试为 19 项（spec §7 亦写 19）；task-4 报告未随 Task 6 补测更新。
  - `standalone/README.md:431` 声称验收证据包含 `final report`，但 `.superpowers/sdd/llm-animation-game-integration/final-report.md` 当前不存在（计划 Task 6 Step 5 才生成）；`qa-results.json` `screenshots: []` 与目录中 31 张截图不一致，截图与步骤无显式映射。
  - README 新章节引用“设计规格 §2.10”，spec 中并无 §2.10 小节（实际是 §2 编号列表第 10 项）。
  - 计划文件 29 个 checkbox 全部 `- [ ]`、0 个已勾选，与已完成状态不符。
- requiredFix：修正 task-2/task-4 报告为真实实现与测试数；收口时生成 `final-report.md` 或调整 standalone README 措辞；把 README 引用改为“设计规格 §2 第 10 项”；在 `qa-results.json` 填充截图文件名或删除空数组；勾选已完成计划步骤或注明执行记录见报告。

### F-04（minor）spec §7 “两视口编辑器关闭时无纵向滚动”声明在显示应用状态行时不成立

- 文件：`docs/superpowers/specs/2026-12-16-llm-animation-game-integration-design.md:212`、`docs/superpowers/specs/2026-12-16-llm-animation-game-integration-design.md:217`、`src/styles/llm-animation.css:490-493`、`.superpowers/sdd/llm-animation-game-integration/qa/qa-results.json`
- 问题与证据：
  - 初始态 1600×1000 实测 `scrollHeight=1000`、1024×768 初始 `scrollHeight=768`；但点击预设/应用自定义后新增 `apply-status` 行（约 25px），`qa-results.json` 中 `custom-applied`、`custom-decode`、`custom-output`、`cat-input`、`cat-vision`、`upload-applied` 等状态均为 `viewport.scrollH=1025, scrollY=25`（1600×1000）。截图 13/15/26/29/30 可见顶部状态行与页脚，主要内容仍首屏可见，AC-A11Y-02 通过。
  - 因此 spec §7 的“实测两视口编辑器关闭时整屏一屏可见（无纵向/横向滚动）”只对无状态行时成立，表述过强；1024 带状态行未测量。
- requiredFix：二选一：调整屏幕布局为状态行预留空间/使其与顶栏不增加总高（例如压缩 player 计算 `100vh - 325px` 或状态行覆盖/并入标题区），或修正 spec/README 表述为“初始进入时一屏可见，应用后状态行会带来约 25px 纵向滚动，无横向溢出”。并补一条 1024 带状态行 QA 记录。

### F-05（minor）`getData()` 返回可变共享引用，并非只读快照

- 文件：`src/features/llm-animation/LlmProcessAnimation.tsx:224`
- 问题与证据：spec §2.8 描述 `getData()` 为“返回编译后的只读数据”，AC-COMP-02 概括为“getState/getData 正确且冻结/快照不影响内部”。当前 `getData: () => data` 直接暴露组件内部同一对象；宿主/测试修改 `getData().meta.totalDuration` 或 `scenes` 会同时影响控制器/渲染器内部数据。现有测试只验证 `getState` 冻结（`llmAnimation.test.tsx:215`、`llmAnimationController.test.ts:287-300`），未覆盖 `getData`。实际使用方按只读访问时无影响。
- requiredFix：在编译器输出或组件边界对返回数据做冻结/深拷贝（或至少 `Object.freeze` 顶层并由类型标注只读）；补一条“篡改 getData 返回值不影响内部状态”的测试。

### F-06（minor）若干关键 AC 缺少有效测试，现有测试存在可假通过点

- 文件：`tests/ui/llmAnimation.test.tsx:471-485`、`:334-433`、`:495-523`；`tests/features/llmAnimationScenario.test.ts:388-408`；`tests/ui/llmAnimationScreen.test.tsx:224-278`
- 问题与证据：
  - 场景切换测试 `scenario 变化会销毁旧控制器/取消旧 rAF` 只断言切换前后 `frameQueue.size===1` 和新状态；即使未销毁旧 controller、只是保留旧循环（旧 controller 同样处于 input、t=0），该测试也能通过，未直接断言 `cancelAnimationFrame` 被调用或旧数据不再驱动绘制。
  - 无测试覆盖：过期图片 `onload` 不写入新场景（`disposed/loadToken` 仅有代码核对）；系统 `matchMedia` 的 `change` 事件（仅测初始 matches）；FileReader `onerror` 与上传/切换预设竞态（仅代码核对）；回答 token>12 的中文错误（仅回答>24 字用例；审查者用 24 字含词典词用例确认 token 错误路径可达，如 `天地玄黄宇宙洪荒日月盈橘猫辰宿列张寒来暑往秋收冬` → 13 token 报错）；外部原生按钮 Space 不被拦截。
  - 测试缺口不改变本次判定（除 F-01 外的代码核对成立），但建议补齐以防回归。
- requiredFix：为场景切换记录并断言旧 rAF 取消/旧 controller 失效；补过期图片、matchMedia 变化、FileReader 失败/竞态、答案 token>12 错误、外部按钮 Space 测试。

## 已运行的验证命令与结果

审查者运行（只读/非修改）：

1. `npx vitest run tests/features/llmAnimationScenario.test.ts tests/features/llmAnimationController.test.ts tests/features/llmAnimationRenderer.test.ts tests/ui/llmAnimation.test.tsx tests/ui/llmAnimationScreen.test.tsx --reporter=dot`
   → **5 files / 80 tests passed**（2.62s）。
2. `npm run typecheck:client`
   → **通过**（`tsc -p tsconfig.json --noEmit` 无输出）。
3. 只读 tsx 探针（`npx tsx -`，不落盘）：
   - 默认灯塔编译结果 vs standalone `#llm-anim-data`：所有数据字段逐值一致（详见 AC-DATA-01）。
   - emoji/混合文案边界：复现 F-01 的误拒错误。
   - 24 字含词典词回答：返回 `回答过长：最多 12 个 token（当前 13 个）`，确认 token>12 错误分支可达且按 §2.4 工作。
4. CSS 静态扫描：98 条规则全部作用域限定；禁用特性 0 命中；`--c-image-token` 仅新增 1 次。
5. `git status`/`git diff --name-only`：仅 6 个已跟踪文件被修改；`package.json`/`package-lock.json` 无 diff。
6. QA 证据抽查：读取 `qa-results.json`、`dynamic-results.json`，`read_image` 目检 00/02/13/15/19/21/22/26/29/30（标题入口、默认输入幕、自定义输出、橘猫输入、上传图片视觉、1024 编辑器、reduced 初始、动态合流、1-token 终态与输出）。截图中数据、读数、布局与 JSON/声明一致。

未重跑：全量 `npm run test:client`（656）、`npm test`（server 18 files/180）、`npm run build`；这些由 Captain 声明通过，审查者仅定向抽查。

## 残余风险 / 无法自动验证项

- **standalone 运行时未改动无法由 git 证明**：`standalone/` 整个目录在当前工作树为未跟踪（连同上一任务产物），没有基线可 diff；静态检索未见游戏/路线 B 引用，手写数据与组件提取逐值一致，按报告与实现声明未改。建议收口时记录独立文件哈希或纳入版本控制后复核。
- **人工视觉覆盖不全**：审查者只目检了 10/31 张关键截图；默认场景 02-08 的其余关键帧、编辑器打开/校验（09/10）、动态 tokenize/vision/prefill（24/25/27）、橘猫解码（28）、1024 动画全屏（20）未逐张由审查者目检（其中部分内容已由 QA JSON 与单测交叉印证）。自定义最长文案（14 字提问 + 24 字/12 token 回答）与自定义 24 字布局无专门截图；渲染器 mock 宽度仅近似，真实字宽下的极端布局仍有低风险。
- **屏幕阅读器与真实 Tab 顺序未人工验证**：aria 属性、焦点管理与键盘隔离有单测/代码核对，但未用真实 AT 验证；对比度沿用 tokens，未做自动对比度计算。
- **<1024px** 不在正式保证范围（README 已注明）；仓库原有 `/favicon.ico` 404 与动画无关。
- **1024×768 带 apply-status 状态**未测量；1600×1000 带状态行有约 25px 纵向滚动（F-04）。
- **全量门禁/构建**未由审查者重跑；`npm run build` 的 >500kB chunk 警告属既有打包体积提示，非本任务新增依赖。
- **上传图片类型**仅按 MIME 与 Magic/data URL 前缀校验，伪造 MIME 的坏图会在组件层进入占位图 + 错误提示分支（已有测试/QA 未覆盖伪造 MIME，但代码降级路径正确）。

## 给 Captain 的收口建议

1. **必须先修 F-01**：`tokenize.ts` 两处合并条件改为按 code point 数判断单字，并补 14 emoji 提问、24 emoji 回答、混合文案的边界测试；复跑场景/控制器/渲染器/组件/屏幕测试与 `npm run test:client`、`npm run typecheck`。这是唯一阻止 PASS 的缺陷，修复面小、风险低。
2. **建议顺手修 F-02**（键盘监听仅在 `owned || body` 时生效）并补外部 role 型控件/非交互焦点测试；若本轮范围紧，可作为已知限制记入 README，但组件 API 已对外声明该契约，建议一并修。
3. **同步 F-03/F-04 文档与证据**：修正 task-2/4 报告与 README §2.10 引用；勾选计划步骤；收口时生成 `final-report.md`；补全 QA JSON 的截图映射；把 spec §7 的“一屏可见”表述改准确（或在状态行出现时仍保持一屏并补 1024 状态行 QA）。
4. **F-05/F-06 可选**：冻结/拷贝 `getData()` 返回值，补齐场景切换、过期图片、matchMedia 变化、FileReader 失败/竞态、答案 token 超限与外部按钮 Space 测试。
5. 完成 F-01（及建议的 F-02/文档同步）后，复测对应测试即可收口；除 F-01 外未发现 blocker 级或架构级问题，AC 主体与浏览器 QA 证据可信。

---

## 复审记录（2026-12-16）

- 复审范围：Captain 对 F-01~F-06 的处置；只读复核修改后的源码/测试/文档/QA JSON/截图；重新运行 5 个新增测试文件与 client 类型检查；只读 tsx 探针独立验证 F-01/F-05；未修改代码/测试/QA/其他文档。
- 最终结论：**PASS**（无 blocker/major 遗留；F-01~F-06 已关闭；仅余 2 项非阻断收口项：`final-report.md` 待生成、7 张动态截图未在 QA JSON 映射）。

### 逐项复核

- **F-01（已关闭，major → 通过）**：`src/features/llm-animation/tokenize.ts:90-121` 两处合并条件改为 `left.chars.length === 1 && right.chars.length === 1`（`chars` 由 `Array.from` 生成），并补充了 code point 注释；全文件已无 `text.length === 1` 残留。新增用例 `tests/features/llmAnimationScenario.test.ts:388-415` 覆盖 14 emoji 提问（→11 token、3 次合并、拼接相等）、24 emoji 回答（→12 token、12 步）、混合「请描述这张图+8 emoji」14 字（→11 token）。审查者独立 tsx 探针复核：emoji14 `ok=true, k=11, m=1, seq=29, merges=3, join=true`；emoji24 `ok=true, m=12, seq=19, join=true`；mixed14 `ok=true, k=11`；默认灯塔回归 `k=11, m=12, seq=29, totalDuration=108, decode=24`。新增 5 测试文件 **85/85 通过**（25 场景 + 15 控制器 + 7 渲染器 + 21 组件 + 17 屏幕）。原 AC-DATA-03 由 FAIL 改为 **PASS**；AC-DATA-04 保持 PASS。
- **F-02（已关闭）**：`src/features/llm-animation/LlmProcessAnimation.tsx:490-515` 现对任何 `target && !owned && target !== document.body && target !== document.documentElement` 直接 `return`；`owned` 内原生按钮 Space 仍由 `isSpaceEventTarget` 放行原生激活，组件内方向键/R 仍生效。新增测试 `tests/ui/llmAnimation.test.tsx:306-336` 覆盖外部 `role="button"`（tabIndex=0）、外部 `section tabIndex=-1`、外部原生 button Space 及 body 上仍生效；原有输入框测试与内部按钮/键盘测试均通过，无回归。符合 spec §2.8。
- **F-03（基本关闭，残余待收口）**：task-2 报告已改为 `setReduced(true)` 停止时钟、`playing=false`、保持当前 `t`（与 `controller.ts`/v1 一致）；task-4 报告已改为实际 DOM 值比较（无 `domCache`/`renderNow(true)`）、组件 21 项、5 文件合计 85 项；README 引用改为「设计规格 §2 第 10 项」；`qa-results.json` 已含 25 个主流程截图名（含新增 `20b`），逐项核对与磁盘文件一致、无悬空名；计划 29 个实际步骤 checkbox 全部勾选（文本中另 1 处 `- [x]` 为 blockquote 语法示例，非 checkbox），并追加执行记录；spec §7 增补审查修订记录。残余非阻断项：(a) `.superpowers/sdd/llm-animation-game-integration/final-report.md` 目前仍不存在，而计划 Step 5 已勾选、`standalone/README.md:431` 已引用；Captain 声明复审通过后立即生成，收口前须确认该文件实际存在（否则 AC-DOC-01 仍有文档缺口）。(b) 24-30 七张动态截图未列入任何 QA JSON（`qa-results.json.screenshots` 25 项为主流程；`dynamic-results.json` 无 `screenshots` 字段），属可追溯性小缺口，不阻断 PASS。
- **F-04（已关闭）**：`src/styles/llm-animation.css:491,640` 播放器宽度改为 `calc((100vh - 340px) * 16 / 9)`；重跑后的 `qa-results.json` 记录：1600×1000 初始及所有非编辑器状态（含 `custom-applied/custom-decode/custom-output/cat-*/upload-*` 状态行出现时）`scrollH=1000, scrollY=0, scrollW=1600`；1024×768 的 `layout_1024` 与 `layout_1024_status` 均 `scrollH=768, scrollY=0, scrollW=1024`；编辑器打开仍正常纵向滚动（1600：1132–1180；1024：1036）且无横向溢出。目检 `20b-animation-1024x768-status.png`：状态行、顶栏、播放器、字幕、分幕、控制、页脚完整落在 768 内，无重叠/横向裁切。spec §2.9/§7 已同步为 340px 并注明含应用状态行一屏可见。AC-A11Y-02 维持 PASS。
- **F-05（已关闭）**：`src/features/llm-animation/scenario.ts:190-210` 在 `compileScenario` 成功后递归 `deepFreeze(result.data)`；`getData()` 返回的 `data` 即冻结对象。审查者探针验证：默认灯塔编译结果顶层、`meta`、`textTokens` 均 `Object.isFrozen===true`，写入 `data.meta.prompt` 抛 `TypeError` 且值保持「这张图里有什么？光从哪里来？」；默认数据值/时长不变。src 内 controller/renderer/组件对 data 均只读，冻结未引入回归（85 测试 + client typecheck 通过）。测试断言见 `tests/ui/llmAnimation.test.tsx:215-227`。
- **F-06（已关闭）**：补测为实质断言，非假通过：场景切换 spy `cancelAnimationFrame` + 手动调用旧帧回调证明旧 controller 不再推进/不重新调度（`tests/ui/llmAnimation.test.tsx:568-600`）；系统 `matchMedia` change 进入/退出 reduced（`:483-528`）；FileReader `onerror` 中文错误（`tests/ui/llmAnimationScreen.test.tsx:285-305`）与受控实例验证恢复图片后过期 onload 被丢弃、新读取生效（`:307-347`）；屏幕测试新增 24 字含词典词 13 token →「最多 12 个 token（当前 13 个）」错误；外部原生按钮 Space 不被拦截；图片加载失败降级测试保留。

### 新引入问题检查

- 未发现新缺陷。`deepFreeze` 不改变数据值且现有消费者只读，无冻结相关回归；键盘早退逻辑未破坏组件内按钮/输入、body 与内部方向键行为；CSS 宽度调整仅缩小播放器、未引入横向溢出，编辑器滚动与 1600/1024 初始及状态行布局均由新 QA 数据确认；新 QA 日志 `consoleErrors=[]`、`exceptions=[]`、`externalRequests=[]`、`saveUnchangedOnEnter=true`，`logErrors` 仅既有 `/favicon.ico` 404；`dynamic-results.json` 为 `ok=true`、0 console error/0 异常/0 远程请求。
- 审查者运行：`npx vitest run tests/features/llmAnimationScenario.test.ts tests/features/llmAnimationController.test.ts tests/features/llmAnimationRenderer.test.ts tests/ui/llmAnimation.test.tsx tests/ui/llmAnimationScreen.test.tsx --reporter=dot` → **5 files / 85 tests passed**；`npm run typecheck:client` → **通过**；独立只读 tsx 探针验证 F-01（emoji 14/24/混合 + 默认灯塔回归）与 F-05（冻结/篡改抛错）；`read_image` 目检 `20b-animation-1024x768-status.png`。全量 661 client / 180 server / `npm run build` 由 Captain 声明通过，审查者按约定未重复全量运行。

### 最终结论与残余项

- **最终结论：PASS**。原 F-01 major 已修复并经独立探针与测试复核；F-02~F-06 均已关闭，仅余非阻断收口动作。AC 核对：原表中 AC-DATA-03 由 FAIL 改为 PASS，其余保持不变；21/21 AC 满足（AC-DOC-01 以收口时生成 `final-report.md` 为前提）。
- 收口前必做（非代码）：按计划 Step 5 生成 `.superpowers/sdd/llm-animation-game-integration/final-report.md`（改动清单、验证命令与结果、AC 通过情况、剩余 minor/已知限制、文件哈希），确认与 `standalone/README.md:431` 与计划执行记录一致；建议顺手把 24-30 七张动态截图名补入 `dynamic-results.json` 或 `qa-results.json`。
- 残余风险（不阻断）：真实浏览器 QA 由 Captain 执行，审查者仅目检 `20b` 及上一轮 10 张关键截图，其余截图未逐张目检；全量 661/180/build 未由审查者重跑；`standalone/` 整个目录未纳入 git，无法用 diff 证明运行时未改（仍以静态检查、字节数与报告为准）；<1024px 不在保证范围；屏幕阅读器/真实对比度未人工验证；动态截图与 QA JSON 映射不完整。
