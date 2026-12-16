# 路线 B：多模态推理动画接入游戏 + 动态文案/图片 Implementation Plan

> **For agentic workers:** execute inline or with subagent-driven development. Steps use checkbox (`[ ]` / `[x]`) syntax for tracking.

**Goal:** 把独立的多模态推理动画以原生 React 组件接入游戏，在「推理动画」屏中支持动态提问/回答/图片（预设 + 本地编辑），同时保留默认「月夜灯塔」体验，不破坏任何现有玩法或测试。

**Architecture:** `scenario` 输入 → `compileScenario` 生成统一 `AnimationData`（启发式 tokenizer + 示意注意力 + 动态字幕/时间线 + authored 灯塔覆盖）→ `createAnimationRenderer(data)` 工厂绘制 Canvas → 严格类型 `createAnimationController` 驱动时间/导航 → `LlmProcessAnimation` React 组件承载 DOM 壳/无障碍/键盘/reduced → `LlmAnimationScreen` 提供预设/编辑/上传 → `App` 增加动画屏入口。样式独立于 `src/styles/llm-animation.css`（`.llm-anim` 前缀）。

**Tech Stack:** React 18 + TypeScript 5.7 strict + 原生 CSS + Canvas 2D + Vitest/testing-library；无新增依赖。

**Spec:** `docs/superpowers/specs/2026-12-16-llm-animation-game-integration-design.md`

## Global Constraints

- 不改 `standalone/llm-process-animation.html` 运行时行为；不新增依赖；不做提交/发布。
- 仅允许新增/修改 spec §4 文件清单中的文件；不触碰 `server/`、`shared/`、`tests/server/`、`.env*`、`package-lock.json`、既有 spec/plan。
- 渲染器之外的代码全部严格类型；`renderer.ts` 允许 `// @ts-nocheck` 迁移边界，导出 API 有明确类型。
- CSS 禁止 `color-mix(`、`:has(`、`@container`、`oklch(`、`light-dark(`；新样式均在 `.llm-anim` / `.llm-anim-screen` 作用域。
- 画面/数据确定性：`scenario.ts`、`controller.ts`、`renderer.ts` 不使用 `Math.random`/`Date.now`/`new Date(`。
- 动态容量：提问 1–14 非空白字符 → ≤11 文本 token；回答 1–24 非空白字符 → ≤12 输出 token；N = k+18；总时长 = 87 + 1.75M；解码时长 = 3 + 1.75M。
- 每个 Task 先写失败测试（或补断言）再实现；每步运行对应测试 + 相关类型检查。

## File Structure

- Create: `src/features/llm-animation/{types,tokenize,scenario,lighthouseAuthored,presets,controller,renderer}.ts`
- Create: `src/features/llm-animation/LlmProcessAnimation.tsx`、`src/ui/screens/LlmAnimationScreen.tsx`、`src/styles/llm-animation.css`
- Create: `tests/helpers/canvasMock.ts`、`tests/features/llmAnimationScenario.test.ts`、`tests/features/llmAnimationController.test.ts`、`tests/ui/llmAnimation.test.tsx`、`tests/ui/llmAnimationScreen.test.tsx`
- Modify: `src/ui/screens/TitleScreen.tsx`、`src/ui/screens/LevelSelectScreen.tsx`、`src/App.tsx`、`src/styles/tokens.css`、`src/main.tsx`、`README.md`、`standalone/README.md`
- Evidence: `.superpowers/sdd/llm-animation-game-integration/`（task 报告、浏览器截图、review.md）

## 验证命令速查

```powershell
npx vitest run tests/features/llmAnimationScenario.test.ts tests/features/llmAnimationController.test.ts
npx vitest run tests/ui/llmAnimation.test.tsx tests/ui/llmAnimationScreen.test.tsx
npm run test:client
npm run typecheck:client
npm run build:client
npm test
npm run typecheck
npm run build
```

---

### Task 1: 场景编译（分词 / 注意力 / 字幕 / 预设）

**Files:**
- Create: `src/features/llm-animation/types.ts`、`tokenize.ts`、`lighthouseAuthored.ts`、`presets.ts`、`scenario.ts`
- Create: `tests/features/llmAnimationScenario.test.ts`

**Interfaces（对外固定）：**
```ts
// types.ts
export type SceneId = 'input' | 'tokenize' | 'vision' | 'fuse' | 'prefill' | 'decode' | 'output';
export type AnimationSpeed = 0.5 | 1 | 1.5 | 2;
export type ScenarioImage =
  | { kind: 'lighthouse' }
  | { kind: 'src'; src: string; alt?: string; name?: string };
export interface LlmAnimationScenario {
  id?: string;
  prompt: string;
  answer: string;
  image?: ScenarioImage;
  imageName?: string;
  /** 可选 16 个 patch 短名（2 字左右）；不传则 ${'R1C1'} 风格 */
  patchLabels?: string[];
}
// compileScenario(scenario): { ok: true; data: AnimationData } | { ok: false; errors: string[] }
// 另导出 validateScenario(scenario): string[]；LIGHTHOUSE_SCENARIO / CAT_SCENARIO / PRESETS
```
- `AnimationData` 至少含：`meta`（prompt / imageName / outputSentence / totalDuration / title / subtitle / disclaimers）、`image`、`promptChars`、`templateTokens`、`textTokens`、`patches`、`imageTokens`、`sequence`、`outputTokens`、`attention`、`prefill`、`decode`（steps/start/stepSpan/kvPerStep/kvAfterPrefill/kvFinal/subBeats/terminalFrom/duration）、`qa`、`scenes`（id/title/short/duration/captions/summary）。
- `presets.ts` 导出 `LIGHTHOUSE_SCENARIO`（authored v1 内容）、`CAT_SCENARIO`（内置 SVG data URL + 16 个补丁标签）、`PRESETS`。

- [x] **Step 1（TDD 失败测试）**：写 `tests/features/llmAnimationScenario.test.ts`：
  - 默认灯塔 compile：`meta.prompt`、`promptChars.length=14`、`textTokens` 文本序列 `["这张","图","里","有","什么","？","光","从","哪里","来","？"]`、`merge` 为 `[1,null,null,null,2,null,null,null,3,null,null]`、输出 12 token 及文本与原 v1 一致、`sequence.length=29`、`imageTokens` 位置 13..28、`textTokens` 位置 2..12、S01=1/S02=29、patch 语义与 v1 一致、attention 12 行与 v1 第 1/4/12 步权重一致、每行和 1.00/降序/因果/目标不重复、`qa.length=2`、scenes 时长 `[10,14,16,12,18,24,14]`、`totalDuration=108`、每幕字幕连续覆盖；所有 authored 数据有效。
  - 橘猫预设：prompt 13 字符 → `["窗台","上","有","什么","？","它","在","看","什么","？"]`（10 tokens，3 合并）；answer 17 字符 → 12 tokens `["一只","橘猫","趴","在","窗台","，","望","着","窗外","的","满月","。"]`；`sequence.length=28`；`kvAfter=168`、`kvFinal=240`；`decode.duration=24`、总时长 108；`image.kind==='src'` 且以 `data:image/svg+xml` 开头；patchLabels 16 个生效；注意力 12 行合法。
  - 自定义场景（如 prompt `"请描述图片的主要内容"`、answer `"一只橘猫趴在窗台上。"`）：token 拼接等于输入；`k≤11`、`M≤12`、`N=k+18`；`prefill.kvCells=6N`、`kvFinal=6N+6M`；`decode.duration=3+1.75M`、`totalDuration=87+1.75M`；attention 行数=M、每行 4–7 目标、权重和 1.00、降序、因果、不重复、权重两位小数；解码字幕条数 = M+2 且连续覆盖 `[0,dur]`；每幕字幕连续覆盖；输出 ID 为 `O01..O{M}`。
  - 长回答自动补充合并与长度限制：prompt 14 字符无词典词（如 `"天地玄黄宇宙洪荒日月盈昃"` → 14 字符，合并 3 次 → 11 tokens）；answer 10 字 `"一只橘猫趴在窗台上。"` → 7 tokens；空/仅空白/含空格/提问 15 字/回答 25 字/回答需 >12 token 时报中文错误；1 字符 prompt/1 字 answer 可通过；14 字 prompt 与 12-token/24 字 answer 边界可通过；`imageName` 清洗（去扩展名/截 12 字/回退「上传图片」）。
  - 手写默认覆盖仅在灯塔场景生效；自定义场景 QA 1 卡且 tokens 为全部输出 ID。
- [x] **Step 2**：运行 `npx vitest run tests/features/llmAnimationScenario.test.ts`，确认因模块不存在/断言失败而红。
- [x] **Step 3**：实现 `types.ts`、`tokenize.ts`、`lighthouseAuthored.ts`（自 standalone HTML `#llm-anim-data` 抽取原始字幕/摘要/attention/qa/patch 元数据，文字逐字保留）、`presets.ts`、`scenario.ts`：
  - 词典（至少含默认/橘猫所需词 + 一小组常用词，避免改变默认结果）；`tokenizePrompt`（1–14 字符、最多 3 合并、必要时补合并）、`tokenizeAnswer`（1–24 字符、≤12 tokens、必要时补合并）。
  - 哈希与 attention 生成模板；`strip()`；`pad2()`；字幕生成模板（按 spec §3）。
  - 场景标题：`双模态输入/文本分词/图像切块与视觉编码/嵌入合流/预填充/自回归解码/输出还原`，short 同 v1。
  - 校验错误中文文案集中常量。
- [x] **Step 4**：运行测试 + `npm run typecheck:client`，全部通过；无 `@ts-ignore`/`any` 泄漏到导出类型。
- [x] **Step 5**：写 `.superpowers/sdd/llm-animation-game-integration/task-1-report.md`（结果/命令/边界用例）。

---

### Task 2: 严格类型控制器

**Files:**
- Create: `src/features/llm-animation/controller.ts`
- Create: `tests/features/llmAnimationController.test.ts`

**Interfaces：**
```ts
export interface AnimationState { sceneId: SceneId; sceneIndex: number; sceneNumber: number; sceneTitle: string; t: number; duration: number; playing: boolean; speed: AnimationSpeed; reduced: boolean; sceneCount: number; totalDuration: number; }
export interface ControllerOptions { data: AnimationData; initial: { sceneIndex: number; t: number; playing: boolean; speed: AnimationSpeed; reduced: boolean }; onRender: () => void; onSceneChange?: (sceneId: SceneId) => void; onReducedChange?: (reduced: boolean) => void; onEnd?: () => void; }
export function createAnimationController(opts: ControllerOptions): AnimationController;
// handle: getState/getSceneIndex/getScene/getCaption/goTo/play/pause/toggle/replay/next/prev/selectScene/setSpeed/setReduced/optIn/destroy/isPlaying/isReduced
```
- [x] **Step 1（TDD）**：写控制器测试（stub `requestAnimationFrame`/`cancelAnimationFrame`，手动触发帧）：
  - 初始 playing=true & !reduced → 调度 1 次 rAF，推进帧后 t 增长；pause 取消 rAF、t 冻结；play 恢复且只有一个循环。
  - 跨幕：advance 跨越幕边界不跳幕、`onSceneChange` 触发；末幕到达 duration 时 `playing=false`、`onEnd` 一次、不再调度；已结束 `play()` 从头重播。
  - `next/prev/selectScene` 正常模式保持播放态（若原先暂停则暂停）并归零；reduced 下到终态且暂停；首末边界 no-op。
  - 暂停在某幕末尾（非末幕）调用 play → 下一幕 t=0 播放。
  - `goTo(id|number, t)` 非法抛 `RangeError`、t 非有限数抛 `RangeError`、钳制范围、暂停后渲染；`setSpeed` 仅接受 4 个值，其他抛 `RangeError`；`getState` 返回冻结深拷贝。
  - reduced：初始/`setReduced(true)` 停止 rAF、`play()` no-op；`optIn()` 退出 reduced 并从当前幕/时间继续（幕末→下一幕 t=0；末幕终幕→第 1 幕 t=0）；`setReduced(false)` 不自动播放（由 optIn/play 决定）。
  - 大 dt 上限 0.1s；连续极端 dt 循环保护；动态 M 的 data 驱动正确时长。
  - `destroy()` 取消 rAF 且之后不触发 onRender。
- [x] **Step 2**：运行测试确认失败（模块不存在）。
- [x] **Step 3**：实现控制器（参考 standalone `createController` 的 `init/advance/frame/play/pause/navTo/optIn` 逻辑，适配 React 无 URL 解析；不引用 DOM）。
- [x] **Step 4**：运行测试与 `npm run typecheck:client` 通过。
- [x] **Step 5**：写 task-2 报告。

---

### Task 3: 渲染器迁移 + 动态布局参数化

**Files:**
- Create: `src/features/llm-animation/renderer.ts`
- 测试：在 `tests/ui/llmAnimation.test.tsx` 中通过 Canvas mock 做绘制冒烟（Task 4 一并）+ 本任务可加渲染器单元测试（可选 `tests/features/llmAnimationRenderer.test.ts` 直接调 `createAnimationRenderer` 逐幕逐时刻不抛错）。

**Interfaces：**
```ts
export interface RenderFrameOptions { sceneId: SceneId; sceneIndex: number; t: number; reduced: boolean; artCanvas: CanvasImageSource | null; showPauseHint?: boolean; }
export interface AnimationRenderer { drawFrame(ctx: CanvasRenderingContext2D, opts: RenderFrameOptions): void; makeLighthouseArtCanvas(): HTMLCanvasElement | null; drawLighthouseArt(canvas: HTMLCanvasElement): void; }
export function createAnimationRenderer(data: AnimationData): AnimationRenderer;
```
- [x] **Step 1**：从 `standalone/llm-process-animation.html` 抽取 `[B] DRAW UTILS`、`[C] ILLUSTRATION`、`[D] SCENE RENDERERS` 及 `drawBackground/drawStageChrome/drawPauseHint`、`S02/S04/S05/S06/S07` 几何常量到 `renderer.ts`（`// @ts-nocheck` 顶部标注迁移边界），包进 `createAnimationRenderer(data)` 工厂；导出 `AnimationRenderer`。
- [x] **Step 2**：逐项做动态化改造（详见 spec §2.3）：
  - 01：char/token 计数动态；`imageName` 动态；`lighthouse` 保留原程序化显影；`src` 用 `artCanvas` cover 绘制 + 扫描显影；角标/说明文案动态（imageName 截断已在数据层）。
  - 02：字符行/ token 行居中；动态 `S02_MERGES`（0–3）；步骤标签按合并数动态；字符/token/合并数字动态；底部统计动态。
  - 03：patch 语义标签从 `data.patches` 读取；其余保持；artCanvas 由组件传入。
  - 04：槽位居中；来源 chip / 飞行数组 / 位置号 / 分组括线 / 嵌入条 / 等式 / 副行全部按 k、N 动态；`N=29,k=11` 时坐标与 v1 完全一致。
  - 05：输入条/通道按 N 重排并保持跨度；KV 网格按 N 列自适应；所有计数/读数/公式用 N；高亮位置=N；对比条 N 点/M 段；`N=29,M=12` 与 v1 一致。
  - 06：`S06.inPitch` 动态（N=29 时 39）；`terminalFrom` 取 `data.decode.terminalFrom`；循环与所有 12/29/174/246 文字替换为 M/N/`data.*`；`step=1` 查询位置用 N；M=1 边界（终态查询/输出卡）；箭头/注意力弧/圆环/标签逻辑沿用（输入坐标 helper 动态）；进度条 M 段。
  - 07：字号自适应（≤46、最小 28）；ID 字号随缩放；句子按 M 个 token 动态布局；转换标签/统计/流程链/字幕动态；问答卡支持 2 卡（authored）与 1 张通栏卡（自定义，宽度 1260，行文自适应）；下划线范围由 qa 数据给出。
  - chrome：`SCENE / 07` 固定；`meta.subtitle`/disclaimer 用数据；badge "7 幕" 由 DOM 顶部；底部进度条随 scene.duration。
  - `drawPauseHint` 移入工厂，`drawFrame` 在 `showPauseHint` 时最后绘制（与 v1 文案相同）。
  - `makeLighthouseArtCanvas()`：640×360 离屏画布绘制完整灯塔（`reveal=1,reduced=true`），供组件在 `kind==='lighthouse'` 时使用；`src` 由组件绘制 640×360 artCanvas。
- [x] **Step 3**：检查代码中不残留对固定 11/12/29/174/246 的错误引用（grep + 默认场景对比测试/截图）；无随机/墙钟。
- [x] **Step 4**：写渲染器冒烟测试：用 Canvas mock 对默认数据与自定义数据逐幕在 t=0 / 中段 / duration 调用 `drawFrame` 不抛错；用 `vi.spyOn` 记录 `fillText` 检查自定义场景里画布文案出现动态输出 token 且不出现默认灯塔字幕；`measureText` mock 返回固定宽度。
- [x] **Step 5**：运行渲染器/类型检查；写 task-3 报告（默认场景截图在 Task 6 做浏览器验证）。

---

### Task 4: React 组件 + handle + 样式

**Files:**
- Create: `src/features/llm-animation/LlmProcessAnimation.tsx`
- Create: `src/styles/llm-animation.css`（先写组件部分；屏幕部分在 Task 5 追加）
- Modify: `src/styles/tokens.css`（新增 `--c-image-token`）、`src/main.tsx`（import CSS）
- Create: `tests/helpers/canvasMock.ts`、`tests/ui/llmAnimation.test.tsx`

**Interfaces：** 见 spec §2.8；组件根带 `.llm-anim` 与 7 个 data-*；`useId` 生成 ARIA id；DOM 引用同步（标题/字幕/摘要/按钮状态/aria-current/时间读数）；CSS 类全部 `.llm-anim__*`；`showChrome=false` 时只渲染舞台 + sr-only 信息。
- [x] **Step 1（TDD）**：写 `tests/helpers/canvasMock.ts`（Proxy 2D context：measureText 返回宽度、gradient 对象、drawImage 等 no-op、属性读写可用；`installCanvasMock()`/`restore`）与 `tests/ui/llmAnimation.test.tsx`：
  - 默认渲染：canvas role=img、aria-label 含「第 1 幕 双模态输入」、aria-describedby 指向摘要与字幕；7 个分幕按钮；场景标题 h2；根 data-* 初始值（autoplay=false → t=0、paused、pause-hint=true）；sr-only 摘要包含「月夜灯塔」。
  - 交互：点击下一幕/点分幕 Tab → 标题/字幕/根属性/aria-current 同步；ArrowRight/ArrowLeft；Space 暂停恢复（scenario 用 autoplay=false 初始暂停，Space 播放；带 fake rAF 或真实定时? 用 stub rAF 手动推进）；`R` 重播；`goTo` via handle 并断言按钮/t；非法 `goTo`/`setSpeed` 抛 RangeError；速度按钮循环；handle getState 冻结快照；getData 返回数据。
  - autoplay：rAF stub 下初始 playing=true 且调度；卸载后取消 rAF；`showChrome=false` 时无 tabs/按钮但仍有 canvas/摘要，且不绑定全局快捷键。
  - reduced（prop 与 matchMedia）：初始终态静帧、按钮「播放动效」可点、hint 可见、无 rAF；点击按钮（fireEvent.click）或聚焦后 Enter 触发 optIn → data-reduced=false、开始播放；handle.play() 与 body Space 在 reduced 下 no-op；`reduced` prop 变化停止并进入 reduced；CSS 过渡由 `data-reduced` 控制（样式测试可单独断言）。
  - 动态场景 prop：rerender 为 cat preset → 摘要/字幕/标题/根 data 更新、`getData().meta.prompt` 为新文本、字数/总时长匹配；自定义 7-token answer 场景总时长 99.25，下一幕到 decode 再 goTo end 验证终态。
  - reduced 下暂停提示不显示；正常暂停 t=0 提示/`data-pause-hint` 逻辑。
  - 无障碍：按钮 aria-label、tabs aria-current 只有一个、caption live 属性、标题 h2（headingLevel 可改）。
- [x] **Step 2**：运行测试确认失败。
- [x] **Step 3**：实现 `LlmProcessAnimation.tsx`（outer 编译 + error UI；inner 以 data 为 effect 依赖重建 controller/renderer/artCanvas/DOM 同步；ResizeObserver + window resize + DPR 监听；rAF 由 controller 驱动；图片加载/取消；键盘监听；matchMedia 监听；handle useImperativeHandle；cleanup）；实现 `llm-animation.css` 组件部分（将 standalone 样式重写为 `.llm-anim` 前缀类，注意不与游戏 `.topbar` 等冲突；新增 `.llm-anim__error`）。
- [x] **Step 4**：运行组件测试、类型检查；写 task-4 报告。
- [x] **Step 5**：确认 `tokens.css` 新变量与 `styles.test.tsx` 既有断言不冲突。

---

### Task 5: 游戏内动画屏（预设 / 编辑器 / 上传）与入口

**Files:**
- Create: `src/ui/screens/LlmAnimationScreen.tsx`
- Modify: `src/ui/screens/TitleScreen.tsx`、`LevelSelectScreen.tsx`、`src/App.tsx`、`src/styles/llm-animation.css`（屏幕/编辑器样式部分）、`tests/ui/llmAnimationScreen.test.tsx`

- [x] **Step 1（TDD）**：写 `tests/ui/llmAnimationScreen.test.tsx`（Canvas mock）：
  - 屏幕渲染：唯一 h1（页面标题）、动画组件存在（h2 场景标题）、返回按钮、预设按钮「月夜灯塔」「橘猫窗台」、「编辑文案与图片」。
  - 预设切换：点击「橘猫窗台」→ 摘要/标题字幕反映新 prompt/imageName、组件 data 更新、自动播放（autoplay）；预设按钮 active 状态。
  - 编辑器：打开后出现带 label 的提问/回答输入框与图片上传、字符计数；清空提问/输入超长（可在测试中直接 fireEvent.change 超过 maxLength? 需避免 maxLength 截断；不设硬 maxLength，改用校验）→ 错误文案 + 禁用生成；改合法自定义（如 prompt「请描述图片的主要内容」、answer「一只橘猫趴在窗台上。」）→ 点击「生成并播放」→ 编辑器关闭、动画摘要包含新内容、decode 步数为 7/总时长 99.25（通过根属性/摘要或 handle? 屏幕暴露状态文本）；「取消」不改应用内容。
  - 图片上传：`input[type=file]` 选择一个 File（mock FileReader / 或真实 FileReader + waitFor）→ 显示文件名/预览；应用后摘要/字幕显示新图片名（如 `demo.png`）；超大文件/非图片显示错误；上传后选择预设重置图片。
  - 快捷键隔离：编辑输入框聚焦时按 ArrowRight/Space 不触发动画面切幕/播放；关闭编辑器后正常。
  - App 入口流：`render(<App />)` 从标题页点「推理动画」→ 出现动画屏并隐藏标题屏内容；点返回 → 回到标题屏；存档 localStorage 不变（对比进入前后 `llm-agent-sim` 值）；从关卡选择页（已有解锁存档）点「推理动画」→ 返回回关卡选择；现有标题/关卡选择测试不传新 prop 时无新按钮依赖。
- [x] **Step 2**：运行新测试确认失败。
- [x] **Step 3**：实现：
  - `LlmAnimationScreen`：header（返回按钮、kicker、h1、预设按钮组、编辑切换）、条件编辑器表单（提问/回答/上传/计数/错误/生成并播放/取消/图片预览与来源）、`<LlmProcessAnimation key={rev} scenario={applied.scenario} autoplay showHeader={false} reduced={reduced} onSceneChange... />`、状态提示；`data-testid`：`llm-animation-screen`、`llm-anim-edit-toggle`、`llm-anim-editor`、`llm-anim-prompt-input`、`llm-anim-answer-input`、`llm-anim-image-input`、`llm-anim-apply`、`llm-anim-cancel`、`llm-anim-preset-lighthouse`、`llm-anim-preset-cat`、`llm-anim-back`、`llm-anim-apply-status` 等。
  - 草稿状态/预设逻辑/校验/FileReader（5MB 上限、image/* 检查；错误中文提示）；apply 判断预设匹配则用预设 scenario，自定义则编译；应用后 rev++、收起编辑器、滚动播放器（可选 guard）。
  - `TitleScreen`/`LevelSelectScreen` 可选 prop 与按钮；`App` 增加屏幕路由及返回。
  - 屏幕/编辑器/预览样式追加到 `llm-animation.css`（`.llm-anim-screen*` 前缀、响应式 1024 起、目标浏览器兼容）。
- [x] **Step 4**：运行单测 + 全部客户端测试 + typecheck；修复回归；写 task-5 报告。

---

### Task 6: 浏览器验收、文档、独立审查、收口

- [x] **Step 1 全量门禁**：`npm run test:client`、`npm test`、`npm run typecheck`、`npm run build` 全绿；静态检查新 CSS 无禁用特性、renderer 外无随机/墙钟、`git status` 范围检查。
- [x] **Step 2 浏览器 QA**：后台启动 Vite dev（`npm run dev:client -- --host 127.0.0.1 --port 5173`），用 Edge headless + CDP（Node 脚本放 `.superpowers/sdd/llm-animation-game-integration/qa-tools/`）：
  - 从标题页进入动画屏，截取 7 幕关键帧（1600×1000 视口）、完整屏、reduced 初始、点击「播放动效」后、编辑器打开、橘猫预设、自定义文案 + 本地上传图片（可用 data URL 写入 file input：CDP DOM.setFileInputFiles 或 DataTransfer；至少验证预设 cat 图片与一张自造 PNG 上传）、返回标题。
  - 逐张 `read_image` 检查：无重叠/裁切/文本错误/空白画面；动态场景的计数/caption/图片 patch 正确显示；控制栏按钮可见可点；无 console error、无远程请求（Network 监听，全部本地）。
  - 1024×768 视口检查无横向溢出、编辑器可用、动画可切换。
  - 记录证据到 `.superpowers/sdd/llm-animation-game-integration/qa/` + `qa-results.json`。
- [x] **Step 3 文档**：更新 `README.md`（新增「推理动画」入口、预设/编辑、动态内容限制、组件 API/路径、测试命令）；更新 `standalone/README.md` §11/§12 说明路线 B 已在游戏内落地并指向组件文件/规格；新 spec/plan 补齐最终实现差异（如有）。无未决标记。
- [x] **Step 4 独立审查**：派发未参与实现的 subagent，按 spec AC 清单审查 diff/测试/QA 证据；产出 `.superpowers/sdd/llm-animation-game-integration/review.md`。Captain 逐条处理 blocker/major 后复测。
- [x] **Step 5 收口报告**：`.superpowers/sdd/llm-animation-game-integration/final-report.md`：改动清单、验证命令与结果、AC 通过情况、剩余 minor/已知限制、文件哈希。停止 dev server 后台任务。

---

## 风险与回滚

- **渲染器迁移视觉回归**：默认灯塔保留 authored 数据；通过浏览器截图对照默认场景关键帧；动态改造用 N=29/M=12 时与 v1 坐标一致的参数化公式降低回归面。
- **jsdom Canvas/图片不可用**：组件绘制/图片加载需在无 2D context/无真实图片加载的测试环境优雅降级（不影响控件/状态测试）；浏览器 QA 覆盖真实 Canvas。
- **动态文本布局溢出**：容量上限 + 自适应字号 + 单卡回退；浏览器 QA 覆盖最短/最长边界预设与自定义场景。
- **键盘快捷键冲突**：仅当焦点在组件内或 body、且非输入控件/外部交互元素时响应；编辑器内输入不受影响；组件卸载移除监听。
- **回滚**：全部改动在新文件与少量入口/hook 文件中；如需回退可还原 `App.tsx`、`TitleScreen.tsx`、`LevelSelectScreen.tsx`、`tokens.css`、`main.tsx` 的增量并删除新文件/样式/测试。

---

## 执行记录与最终差异（2026-12-16 收口）

- 全部任务完成（Task 1–6）；上方 29 个步骤 checkbox 已全部勾选。任务报告见 `.superpowers/sdd/llm-animation-game-integration/task-1-report.md` … `task-5-report.md`、`qa-report.md`、`review.md`、`final-report.md`。
- 最终门禁：`npm run test:client` → 81 files / 661 tests 通过；`npm run test:server` → 18 files / 180 tests 通过；`npm run typecheck`（client + server）通过；`npm run build` 通过（仅有既有 chunk >500kB 警告）。`git diff --name-only` 仅 6 个已跟踪文件（README、App、main、tokens.css、TitleScreen、LevelSelectScreen），无依赖/服务端/shared/既有 spec-plan 改动；`standalone/llm-process-animation.html` 保持 185,214 bytes 未改（该目录整体未跟踪，无法用 git 基线 diff）。
- 实现差异：新增 5 个测试文件（而非计划估计的 4 个，多了 `tests/features/llmAnimationRenderer.test.ts`）；动画屏减弱动态 prop 命名为 `reduced`（原计划 `reducedProp`）；播放器宽度改为 `min(100%, 1600px, calc((100vh - 340px) * 16 / 9))`，使 1600×1000 与 1024×768 在编辑器关闭、含应用状态行时均一屏可见（QA 实测 `scrollHeight === viewport`）；无 barrel 文件，README 示例按模块路径导入。
- 独立审查（`review.md`）发现 1 个 major（F-01：分词用 UTF-16 `.length` 判断单字，emoji/非 BMP 合法文案被误拒）与 5 个 minor；已全部处理：分词改用 `segment.chars.length === 1`（按 code point）并补 14 emoji 提问 / 24 emoji 回答 / 混合 14 字测试；键盘仅在焦点位于组件内或 body 时生效并补外部 role/tabIndex/原生按钮测试；`compileScenario` 递归冻结结果使 `getData()` 只读；补旧场景帧失效、媒体查询 `change`、FileReader 失败/竞态、回答 token 超限等测试；修正 task-2/task-4 报告、README 的 §2 第 10 项引用、QA JSON `screenshots` 映射并重跑 QA（32 张截图，0 console error / 0 异常 / 0 远程请求；`/favicon.ico` 404 为仓库原有）；同步 spec §7 与布局/计数说明。复审记录见 `review.md`。
- 浏览器 QA：`qa/` 下 32 张截图 + `qa-results.json`（主流程 25 个截图名、`saveUnchangedOnEnter=true`、含 1024 带状态行 `20b`）与 `dynamic-results.json`（7 token 自定义、N=25、N=28、M=1 边界，`ok=true`）；dev server 已停止。QA 的 `logErrors` 仅 `/favicon.ico` 404（`index.html` 无 favicon）。
