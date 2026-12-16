# 游戏内首次进入关卡自动展示推理动画浮层 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use subagent-driven-development (recommended) or executing-plans to implement this plan task-by-task. Steps use checkbox (`[ ]` / `[x]`) syntax for tracking.

**Goal:** 玩家每个存档首次进入关卡时，在 GameScreen 上方自动显示可播放/切预设的推理动画浮层，关闭后不丢当前游戏状态继续闯关；并在侧栏保留可手动重看的「推理动画」按钮。

**Architecture:** 不改 App 路由、不卸载 GameScreen；在 GameScreen 内用既有 `ModalDialog` + `LlmProcessAnimation` 叠加模态。利用独立 localStorage 标记控制每存档一次的自动触发，自动显示时把 MISSION BRIEF 延后到浮层关闭后。`quickMode` 跳过自动触发；`App.resetSave()` 清除标记。侧栏 `.brief-actions` 的手动按钮复用同一浮层组件。

**Tech Stack:** React 18、Vite 6、TypeScript 5.7 strict（noUncheckedIndexedAccess/noUnusedLocals/noUnusedParameters）、原生 CSS、Vitest 4 + jsdom、既有 Canvas mock。

**Spec:** `docs/superpowers/specs/2026-12-16-game-animation-auto-overlay-design.md`（已获用户批准；批准要点：保留侧栏手动重看按钮）

## Global Constraints

- 不新增任何依赖/构建步骤；不改 `package.json`、`package-lock.json`。
- 不修改 `server/`、`shared/`、`tests/server/`、`.env*`、`standalone/llm-process-animation.html`、既有 spec/plan 文件。
- 工作树不 commit、不 push；沿用当前未提交工作树。
- 不改 `SaveFile`/`prefs` schema、迁移、引擎、LLM 客户端；自动「已看」标记单独存 localStorage。
- CSS 新规则全部以 `.llm-anim` 开头（建议 `.llm-anim-game-*` / `.llm-anim-game-modal`），不覆盖 `.topbar`/`.btn`/`.overlay` 等全局类；禁用 `color-mix(`、`:has(`、`@container`、`oklch(`、`light-dark(`；兼容 Chrome/Edge ≥109、Firefox ≥115。
- 组件/屏幕公开 API 保持严格类型；测试用 Canvas mock，避免真实 2D context 依赖。
- 不 commit；步骤中的验证命令都在仓库根 `D:\LLM模拟器` 用 PowerShell 执行。

## Review Focus

- **模态叠加**：`forcedConcept=true` 时动画浮层与 MISSION BRIEF 不能同时打开；关闭动画后才显示概念卡（测试：Task 3）。
- **非持久化模式丢状态**：沙盒/每日/专家/短训中打开/关闭浮层不得重挂载 GameScreen 或丢输入草稿（测试：Task 3）。
- **快捷键穿透**：浮层打开时 `1–5`/`s`/`?`/Esc 等游戏快捷键不得触发游戏动作；关闭后必须恢复（测试：Task 3）。
- **触发/标记边界**：已看、quickMode、重置存档、手动重看四种路径不应重复弹或错误跳过；quickMode 跳过不写标记（测试：Task 1、Task 3）。
- **焦点与键盘**：自动浮层打开后焦点应落在动画播放/暂停按钮，Space 不误关浮层；Esc/关闭按钮可关闭且焦点归还（测试：Task 2、Task 3）；1600×1000 与 1024×768 无横向溢出（QA：Task 4）。

---

### Task 1: 独立「已看」标记模块 + 测试基建默认值

**Files:**
- Create: `src/storage/gameAnimationSeen.ts`
- Create: `tests/storage/gameAnimationSeen.test.ts`
- Modify: `tests/setup.ts`（import key，`beforeEach` 默认写入 `'1'`，保证现有测试代表「已看过」）

**Interfaces:**
- Produces: `GAME_ANIMATION_SEEN_KEY = 'llm-agent-sim/game-animation-seen'`、`hasSeenGameAnimation(): boolean`、`markGameAnimationSeen(): void`、`clearGameAnimationSeen(): void`（均 try/catch，隐私模式降级为未看过/无操作）。
- 不写 `SaveFile`，不依赖 `savedAt`。

- [x] **Step 1: 写失败测试** `tests/storage/gameAnimationSeen.test.ts`

```ts
import { GAME_ANIMATION_SEEN_KEY, clearGameAnimationSeen, hasSeenGameAnimation, markGameAnimationSeen } from '../../src/storage/gameAnimationSeen';

it('默认未看过；mark 写入独立 key；clear 清除', () => {
  window.localStorage.removeItem(GAME_ANIMATION_SEEN_KEY);
  expect(hasSeenGameAnimation()).toBe(false);
  markGameAnimationSeen();
  expect(window.localStorage.getItem(GAME_ANIMATION_SEEN_KEY)).toBe('1');
  expect(hasSeenGameAnimation()).toBe(true);
  clearGameAnimationSeen();
  expect(window.localStorage.getItem(GAME_ANIMATION_SEEN_KEY)).toBeNull();
  expect(hasSeenGameAnimation()).toBe(false);
});
```

- [x] **Step 2: 跑测试确认失败**

Run: `npx vitest run tests/storage/gameAnimationSeen.test.ts --reporter=dot`
Expected: FAIL（模块/函数不存在）。

- [x] **Step 3: 实现 `src/storage/gameAnimationSeen.ts`**（对照 `src/storage/intro.ts` 的 try/catch 结构；key 值 `'1'`）。

- [x] **Step 4: 修改 `tests/setup.ts`**：`import { GAME_ANIMATION_SEEN_KEY } from '../src/storage/gameAnimationSeen';` 并在 `beforeEach` 中 `window.localStorage.setItem(GAME_ANIMATION_SEEN_KEY, '1');`，注释说明新测试自行移除该键复现首次。

- [x] **Step 5: 跑测试确认通过，并检查既有 storage 测试不回归**

Run: `npx vitest run tests/storage --reporter=dot`
Expected: PASS。

---

### Task 2: 闯关动画浮层组件 `GameAnimationModal` + 样式 + 组件测试

**Files:**
- Create: `src/ui/components/GameAnimationModal.tsx`
- Modify: `src/styles/llm-animation.css`（追加 `.llm-anim-game*` 样式）
- Create: `tests/ui/GameAnimationModal.test.tsx`

**Interfaces:**
- Produces:
  - `export interface GameAnimationModalProps { onClose: () => void; reduced: boolean; }`
  - `export function GameAnimationModal({ onClose, reduced }: GameAnimationModalProps): JSX.Element`
  - 测试钩子：模态 `data-testid="game-animation-modal"`，标题 `id="game-animation-title"`（`h2`），关闭按钮 `data-testid="game-animation-close"`，预设按钮 `data-testid="game-animation-preset-lighthouse"` / `"game-animation-preset-cat"`。
- Consumes: `ModalDialog`（`src/ui/components/ModalDialog.tsx`）、`LlmProcessAnimation`、`LIGHTHOUSE_SCENARIO`/`CAT_SCENARIO`（或 `PRESETS`）、`LlmProcessAnimationHandle` 无需使用。
- 行为：
  - `useRef<HTMLButtonElement>` 关闭按钮作为 `ModalDialog.initialFocusRef`；`useRef<HTMLDivElement>` 包住动画；`useEffect`（依赖 `presetId`）在挂载后 `querySelector('.llm-anim__play')` 并聚焦，fallback 到关闭按钮（若时序不符，可改用一次性微任务/短定时器，但测试必须证明最终焦点为播放/暂停按钮）。
  - state `presetId: 'lighthouse' | 'cat'`（默认 `lighthouse`）；按钮 `aria-pressed`；切换时给 `LlmProcessAnimation` 传 `key={presetId}`，`scenario` 对应预设，`autoplay`、`reduced={reduced}`、`showHeader={false}`、`showChrome`、`headingLevel={3}`。
  - 头部含 `h2#game-animation-title`（如「推理动画：模型如何读懂一张图」）、提示「关闭后继续当前关卡」、预设按钮、关闭按钮（文案统一为「关闭并继续」）；`data-testid="game-animation-modal"` 传给 `ModalDialog`。
  - 不渲染 `.llm-anim__editor`、`input[type=file]`、文案输入框。
- CSS：追加 `.llm-anim-game-modal { width: min(1180px, 94vw); max-height: 92vh; overflow-y: auto; padding: 14px 16px 16px; display:flex; flex-direction:column; gap:10px; background:var(--c-panel); border:1px solid var(--c-line); border-radius:var(--r-md); color:var(--c-text); }`；`.llm-anim-game__head` flex 换行；`.llm-anim-game__title`（20px/700）；`.llm-anim-game__presets` flex；`.llm-anim-game__hint`；`.llm-anim-game__player { width: min(100%, 1120px, calc((100vh - 320px) * 16 / 9)); margin: 0 auto; }`；≤1100px 紧凑 padding；全部选择器以 `.llm-anim-game` 开头；不写全局 `.overlay` 规则。

- [x] **Step 1: 写失败组件测试** `tests/ui/GameAnimationModal.test.tsx`（复用 `installCanvasMock` + rAF 队列 stub，模式同 `tests/ui/llmAnimation.test.tsx`）

```tsx
it('默认显示灯塔并自动播放、可切橘猫并从头播放、无编辑/上传入口', () => {
  const onClose = vi.fn();
  render(<GameAnimationModal onClose={onClose} reduced={false} />);
  const dialog = screen.getByTestId('game-animation-modal');
  expect(dialog).toHaveAttribute('aria-modal', 'true');
  expect(screen.getByRole('dialog', { name: /推理动画/ })).toBe(dialog);
  expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('推理动画');
  expect(screen.getByTestId('game-animation-preset-lighthouse')).toHaveAttribute('aria-pressed', 'true');
  expect(screen.getByTestId('llm-anim')).toHaveAttribute('data-playing', 'true');
  expect(screen.queryByTestId('llm-anim-editor')).toBeNull();
  expect(document.querySelector('input[type="file"]')).toBeNull();
  // 焦点落在动画播放/暂停按钮
  expect(screen.getByRole('button', { name: '暂停播放（空格）' })).toHaveFocus();

  fireEvent.click(screen.getByTestId('game-animation-preset-cat'));
  expect(screen.getByTestId('game-animation-preset-cat')).toHaveAttribute('aria-pressed', 'true');
  expect(screen.getByTestId('llm-anim-summary')).toHaveTextContent('窗台上的橘猫');
  expect(screen.getByTestId('llm-anim')).toHaveAttribute('data-t', '0.00');
});

it('reduced=true 时初始静帧、按钮「播放动效」、无 rAF；关闭按钮与 Esc 调用 onClose', async () => {
  const onClose = vi.fn();
  render(<GameAnimationModal onClose={onClose} reduced />);
  expect(screen.getByTestId('llm-anim')).toHaveAttribute('data-reduced', 'true');
  expect(screen.getByTestId('llm-anim')).toHaveAttribute('data-playing', 'false');
  expect(screen.getByRole('button', { name: '播放动效（覆盖减弱动态偏好）' })).toBeEnabled();
  expect(frameQueue.size).toBe(0);
  fireEvent.click(screen.getByTestId('game-animation-close'));
  expect(onClose).toHaveBeenCalledTimes(1);
  fireEvent.keyDown(document, { key: 'Escape' });
  expect(onClose).toHaveBeenCalledTimes(2);
});
```

- [x] **Step 2: 跑测试确认失败**

Run: `npx vitest run tests/ui/GameAnimationModal.test.tsx --reporter=dot`
Expected: FAIL（组件不存在/无法导入）。

- [x] **Step 3: 实现 `GameAnimationModal.tsx` 与 CSS**（按上面 Interfaces/行为；焦点聚焦失败时按上面 fallback 调时序，但测试必须保持期望）。

- [x] **Step 4: 跑测试 + 静态 CSS 约束**

Run: `npx vitest run tests/ui/GameAnimationModal.test.tsx tests/ui/llmAnimationScreen.test.tsx --reporter=dot`
Expected: PASS（后者包含新 CSS 禁用特性/作用域断言）。

- [x] **Step 5: 跑客户端类型检查**

Run: `npm run typecheck:client`
Expected: 通过。

---

### Task 3: GameScreen 自动/手动浮层集成、概念卡排队、键盘隔离、存档重置标记 + 测试

**Files:**
- Modify: `src/ui/screens/GameScreen.tsx`
- Modify: `src/App.tsx`（`resetSave` 调 `clearGameAnimationSeen()`）
- Create: `tests/ui/gameAnimationOverlay.test.tsx`

**Interfaces:**
- GameScreen 不新增 props；使用现有 `forcedConcept`、`quickMode`、`reduceMotion`。
- 测试钩子：手动入口 `data-testid="open-game-animation"`（`.brief-actions` 中「推理动画」按钮）；自动/手动浮层均由 `GameAnimationModal` 渲染。
- 实现要点：
  - 挂载时只计算一次：`const [initialAutoOpen] = useState(() => !quickMode && !hasSeenGameAnimation());`（或等价稳定初始化）；`const [animationOpen, setAnimationOpen] = useState(initialAutoOpen);`；`const [conceptOpen, setConceptOpen] = useState(forcedConcept && !initialAutoOpen);`；`const [pendingConcept, setPendingConcept] = useState(forcedConcept && initialAutoOpen);`。
  - `closeAnimation`：`setAnimationOpen(false); markGameAnimationSeen(); if (pendingConcept) { setPendingConcept(false); setConceptOpen(true); }`。
  - 手动入口：侧栏 `.brief-actions` 加按钮「推理动画」，`onClick={() => setAnimationOpen(true)}`；`openAnimation` 时 `setHelpOpen(false)`、`setConceptOpen(false)`（防叠加），但不改变 `pendingConcept`。
  - `useKeyboard enabled: view.result === null && !conceptOpen && !helpOpen && !animationOpen`。
  - 渲染位置在 `<footer>` 后/结果 overlay 前：`{animationOpen ? <GameAnimationModal onClose={closeAnimation} reduced={reduceMotion} /> : null}`；需要先于结果浮层/模态不重叠（若 `view.result` 出现则不在动画打开时出现；正常流程中模态阻止操作）。
  - `src/App.tsx`：import `clearGameAnimationSeen` from `./storage/gameAnimationSeen`；`resetSave()` 里在 `clearSave(window.localStorage)` 后调用 `clearGameAnimationSeen()`。
- 存储标记只在关闭时写；自动显示本身不写；`quickMode` 跳过自动且不写标记；`hasSeenGameAnimation()` 只在 GameScreen 挂载时读取一次（不随每次 render 重读）。

- [x] **Step 1: 写失败集成测试** `tests/ui/gameAnimationOverlay.test.tsx`（用 `renderGame`、`installCanvasMock`、rAF stub；每个用例显式 `window.localStorage.removeItem(GAME_ANIMATION_SEEN_KEY)` 或保留 setup 默认已看）

```tsx
it('首次进入关卡自动弹出浮层，不叠加概念卡；关闭后标记已看并显示概念卡', () => {
  window.localStorage.removeItem(GAME_ANIMATION_SEEN_KEY);
  const { props, renderResult } = renderGame({ forcedConcept: true });
  expect(screen.getByTestId('game-animation-modal')).toBeInTheDocument();
  expect(screen.queryByTestId('concept-card')).toBeNull();
  expect(screen.getByTestId('llm-anim')).toHaveAttribute('data-playing', 'true');
  expect(window.localStorage.getItem(GAME_ANIMATION_SEEN_KEY)).toBeNull(); // 显示时不写
  fireEvent.click(screen.getByTestId('game-animation-close'));
  expect(screen.queryByTestId('game-animation-modal')).toBeNull();
  expect(window.localStorage.getItem(GAME_ANIMATION_SEEN_KEY)).toBe('1');
  expect(screen.getByTestId('concept-card')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: '开始' }));
  expect(props.onConceptSeen).toHaveBeenCalled();
  // 用同一 marker 再 renderGame：不自动弹浮层
  renderResult.unmount();
  renderGame();
  expect(screen.queryByTestId('game-animation-modal')).toBeNull();
});

it('已看时直接显示概念卡', () => {
  renderGame({ forcedConcept: true });
  expect(screen.queryByTestId('game-animation-modal')).toBeNull();
  expect(screen.getByTestId('concept-card')).toBeInTheDocument();
});

it('quickMode 跳过自动浮层且不写标记；关闭 quickMode 再次进入才弹出', () => {
  window.localStorage.removeItem(GAME_ANIMATION_SEEN_KEY);
  const { renderResult } = renderGame({ quickMode: true });
  expect(screen.queryByTestId('game-animation-modal')).toBeNull();
  expect(window.localStorage.getItem(GAME_ANIMATION_SEEN_KEY)).toBeNull();
  renderResult.unmount();
  renderGame({ quickMode: false });
  expect(screen.getByTestId('game-animation-modal')).toBeInTheDocument();
});

it('手动入口可打开/关闭同一浮层；预设切换从头播放；输入草稿保留；无编辑/上传入口', () => {
  const { props } = renderGame();
  const input = screen.getByLabelText(/对用户说话/);
  fireEvent.change(input, { target: { value: '草稿保留' } });
  fireEvent.click(screen.getByTestId('open-game-animation'));
  expect(screen.getByTestId('game-animation-modal')).toBeInTheDocument();
  expect(screen.queryByTestId('llm-anim-editor')).toBeNull();
  expect(document.querySelector('input[type="file"]')).toBeNull();
  fireEvent.click(screen.getByTestId('game-animation-preset-cat'));
  expect(screen.getByTestId('game-animation-preset-cat')).toHaveAttribute('aria-pressed', 'true');
  expect(screen.getByTestId('llm-anim-summary')).toHaveTextContent('窗台上的橘猫');
  expect(screen.getByTestId('llm-anim')).toHaveAttribute('data-t', '0.00');
  fireEvent.click(screen.getByTestId('game-animation-close'));
  expect(screen.queryByTestId('game-animation-modal')).toBeNull();
  expect((screen.getByLabelText(/对用户说话/) as HTMLTextAreaElement).value).toBe('草稿保留');
  expect(window.localStorage.getItem(GAME_ANIMATION_SEEN_KEY)).toBe('1');
  expect(props.onExit).not.toHaveBeenCalled();
  fireEvent.click(screen.getByTestId('open-game-animation')); // 可手动重开
  expect(screen.getByTestId('game-animation-modal')).toBeInTheDocument();
});

it('浮层打开时游戏快捷键被禁用，关闭后恢复', () => {
  renderGame();
  fireEvent.click(screen.getByTestId('open-game-animation'));
  fireEvent.keyDown(document.body, { key: 's' });
  fireEvent.keyDown(document.body, { key: '?' });
  expect(screen.queryByTestId('submit-hint')).toBeNull();
  expect(screen.queryByTestId('shortcut-help')).toBeNull();
  fireEvent.click(screen.getByTestId('game-animation-close'));
  fireEvent.keyDown(document.body, { key: '?' });
  expect(screen.getByTestId('shortcut-help')).toBeInTheDocument();
});

it('reduced=true 时浮层内为静帧并显示播放动效按钮', () => {
  window.localStorage.removeItem(GAME_ANIMATION_SEEN_KEY);
  renderGame({ reduceMotion: true });
  const root = screen.getByTestId('llm-anim');
  expect(root).toHaveAttribute('data-reduced', 'true');
  expect(root).toHaveAttribute('data-playing', 'false');
  expect(screen.getByRole('button', { name: '播放动效（覆盖减弱动态偏好）' })).toBeEnabled();
});

it('非持久化模式（今日挑战）打开/关闭浮层后仍在同一局，输入草稿保留', () => {
  window.localStorage.removeItem(GAME_ANIMATION_SEEN_KEY);
  seedSave({ progress: allUnlockedProgress() });
  render(<App />);
  fireEvent.click(screen.getByRole('button', { name: '今日挑战' }));
  expect(screen.getByTestId('game-animation-modal')).toBeInTheDocument();
  fireEvent.click(screen.getByTestId('game-animation-close'));
  expect(screen.getByTestId('agent-os-status')).toBeInTheDocument();
  const input = screen.getByLabelText(/对用户说话/);
  fireEvent.change(input, { target: { value: '每日草稿' } });
  fireEvent.click(screen.getByTestId('open-game-animation'));
  fireEvent.click(screen.getByTestId('game-animation-close'));
  expect(screen.getByTestId('agent-os-status')).toBeInTheDocument();
  expect((screen.getByLabelText(/对用户说话/) as HTMLTextAreaElement).value).toBe('每日草稿');
});

it('resetSave 清除已看标记，重置后首次进入再次自动弹出', () => {
  window.localStorage.setItem(GAME_ANIMATION_SEEN_KEY, '1');
  seedSave({ progress: allUnlockedProgress() });
  render(<App />);
  fireEvent.click(screen.getByRole('button', { name: '重置存档' }));
  expect(window.localStorage.getItem(GAME_ANIMATION_SEEN_KEY)).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: '进入运行时' }));
  expect(screen.getByTestId('game-animation-modal')).toBeInTheDocument();
});
```

补充断言（实现时在同组测试内落实）：Esc 关闭浮层同样写入标记并归还焦点；`forcedConcept=false` 时关闭浮层直接回到关卡；手动入口不自动触发；无 `fetch`/网络调用与存档结构变化。

- [x] **Step 2: 跑测试确认失败**

Run: `npx vitest run tests/ui/gameAnimationOverlay.test.tsx --reporter=dot`
Expected: FAIL（集成尚未实现）。

- [x] **Step 3: 实现 GameScreen 集成与 App resetSave 清理标记**（按上面 Interfaces/实现要点）。

- [x] **Step 4: 跑定向测试**

Run: `npx vitest run tests/ui/gameAnimationOverlay.test.tsx tests/ui/GameAnimationModal.test.tsx tests/ui/GameScreen.test.tsx tests/ui/appFlows.test.tsx --reporter=dot`
Expected: PASS（既有 GameScreen/App 流程因 setup 默认已看而无需改动）。

- [x] **Step 5: 全量客户端测试 + 类型检查**

Run: `npm run test:client -- --reporter=dot`、`npm run typecheck:client`
Expected: 全绿。

---

### Task 4: 浏览器 QA、文档、独立审查与收口

**Files:**
- Create: `.superpowers/sdd/game-animation-auto-overlay/qa-tools/qa-game-animation.mjs`
- Create: `.superpowers/sdd/game-animation-auto-overlay/{task-1-report.md,task-2-report.md,task-3-report.md,qa-report.md,review.md,final-report.md}` 与 `qa/` 截图/JSON
- Modify: `README.md`「多模态推理动画（游戏内）」与「键盘与无障碍」/已知限制
- Modify: `standalone/README.md` 路线 B 段落（补充闯关内自动浮层与手动重看）
- 已存在：`docs/superpowers/specs/2026-12-16-game-animation-auto-overlay-design.md`、本 plan

**Interfaces:** 无产品代码接口变更；QA 需覆盖自动触发、概念卡排队、关闭继续、手动入口、预设切换、reduced、quickMode、resetSave、布局与零远程请求。

- [x] **Step 1: 最终门禁**：`npm run test:client`、`npm test`、`npm run typecheck`、`npm run build` 全绿；`git diff --check` 无输出；记录实际测试数与结果。
- [x] **Step 2: 浏览器 QA（Edge headless + CDP；Vite dev 用后台任务，结束后 kill）**
  - 避免编辑文件时 Vite watcher 的 EBUSY：先完成所有代码/测试/文档修改，再启动/重跑 dev server；QA 期间不写项目文件（除 `.superpowers` QA 产物）。
  - 场景：清空 `llm-agent-sim/game-animation-seen` 后从标题页「进入运行时」→ 自动浮层 + 概念卡不叠加（截图 1600×1000）；关闭 → 概念卡出现（截图）；关闭概念卡 → 关卡可用/输入草稿保留；顶栏/侧栏手动「推理动画」重开、预设切猫、关闭；`quickMode` 下不自动弹；`reduced` 模拟下静帧 + 播放动效；1024×768 下浮层无横向溢出/主要控件可见；全程 console error/异常/远程请求计数、存档 schema 未变、存档内容不被浮层改写（仅正常游戏流程已有的保存）。
  - 输出截图与 JSON 到 `.superpowers/sdd/game-animation-auto-overlay/qa/`，写 `qa-report.md`。
- [x] **Step 3: 文档**
  - `README.md` 更新「多模态推理动画（游戏内）」：首次进入任意模式关卡自动浮层（每存档一次、quickMode 跳过不写标记、重置存档清除）、关闭/Esc、播放+预设切换、不提供编辑/上传；侧栏手动「推理动画」重看；不丢当前局状态；不写存档结构；reduced 继承游戏生效偏好。
  - `standalone/README.md` 路线 B 状态：补充游戏内已扩展为首次关卡自动浮层 + 手动重看（完整编辑仍只在标题页动画屏），并指向本 spec/plan 与新 SDD。
  - 确认新 spec/plan、报告无未决标记；旧 spec 的「不嵌入关卡流程」以本 spec 为增量覆盖并在 README 中准确表述。
- [x] **Step 4: 独立审查**
  - 派未参与实现的 subagent，按本 spec §4 AC 审查 diff/测试/QA；报告写入 `review.md`；Captain 修复 blocker/major 后复审。
- [x] **Step 5: 收口报告 + 停 dev server**
  - 写 `final-report.md`：文件清单/哈希、验证命令与结果、AC 逐条通过情况、独立审查 findings 处置、已知限制、无 commit/push。
  - 停止所有后台 Vite/Edge 进程；最终检查 `git status` 仅含任务范围，未修改受保护文件。

---

## 风险与回滚

- **既有测试大面积受影响**：`tests/setup.ts` 默认写入已看标记，保持既有测试行为；新增测试显式清标记。若某测试依赖「自动出现」，必须在自己用例内清标记，不能用全局未看默认。
- **焦点/键盘冲突**：浮层挂载后聚焦播放按钮；若 `ModalDialog` 与父 effect 时序不满足，使用一次性 `queueMicrotask`/`setTimeout(0)`（清理定时器）并保持测试断言焦点在播放按钮、Space 不关闭浮层。GameScreen `useKeyboard` 以 `!animationOpen` 暂停。
- **模态叠加**：自动打开动画时 `conceptOpen` 初始关闭，`pendingConcept` 关闭后再开；手动入口先关闭 help/concept。避免出现两个 `dialog[open]`。
- **状态丢失**：不改变路由、不卸载 GameScreen；测试覆盖输入草稿在开关浮层前后保持；非持久化模式（至少一个）由 App/GameScreen 测试确认。
- **布局溢出**：新模态只加 `.llm-anim-game*` 作用域样式；1600×1000/1024×768 浏览器 QA 调准宽度/高度；若一屏放不下，允许浮层内部纵向滚动但不得横向溢出。
- **标记误写**：自动显示本身不写标记；关闭（按钮/Esc）才写；quickMode 不写；`resetSave` 清除；单元/集成测试覆盖。
- **回滚**：删除 `src/storage/gameAnimationSeen.ts`、`src/ui/components/GameAnimationModal.tsx`、`tests/ui/gameAnimationOverlay.test.tsx`、`tests/ui/GameAnimationModal.test.tsx`、`tests/storage/gameAnimationSeen.test.ts`，还原 `GameScreen.tsx`、`App.tsx`、`tests/setup.ts`、`llm-animation.css` 的增量；其余功能不受影响。

---

## 执行记录与最终结果（2026-12-16）

- 全部任务完成（Task 1–4）；上方 20 个实际步骤 checkbox 已全部勾选。执行方式：Native 直接实现（用户批准），逐任务 TDD + 定向验证，最后独立审查；未 commit/push。
- 最终门禁：`npm run test:client` → 84 files / 679 tests 通过；`npm run test:server` → 18 files / 180 tests 通过；`npm run typecheck`（client + server）通过；`npm run build` 通过（136 modules，JS 593.49 kB / gzip 190.36 kB，仅既有 >500kB 警告）；`git diff --check` 无输出。定向新增 3 个测试文件共 18 项：storage 2、GameAnimationModal 4、gameAnimationOverlay 12；6 文件定向回归 61/61 通过。
- 浏览器 QA（Edge headless + CDP，脚本 `.superpowers/sdd/game-animation-auto-overlay/qa-tools/qa-game-animation.mjs`）：10 张截图 + `qa-results.json`；`consoleErrors=0`、`exceptions=0`、`externalRequests=0`、`logErrors=7`（7 次 reload 的 `/favicon.ico` 404，仓库原有）；首次自动浮层（焦点在 `llm-anim__play`、不叠概念卡、显示时不写 marker）→ 关闭写 marker 并显示概念卡 → 关闭概念卡后输入草稿保留 → 手动重看/切橘猫/关闭后草稿仍在 → 刷新第二次进入不弹 → quickMode 不弹且不写 marker、关闭 quickMode 后弹 → 重置存档清除 marker 并再次弹 → reduced 静帧/opt-in → 1024×768 浮层 980×694 无内部滚动/无横向溢出；1600×1000 浮层 1180×911 同。
- 独立审查：`.superpowers/sdd/game-animation-auto-overlay/review.md` 结论 **PASS**（无 blocker/major；4 项 minor：F-01 已结算存档自动浮层、F-02 测试缺口、F-03 README 措辞、F-04 收口待办）。Captain 已顺手修复/补测 F-01~F-03 并完成 F-04：`initialAutoOpen` 增加 `view.result === null`（补已结算存档测试）；补聚焦 Space 不关闭、焦点归还、键盘 `1`、quickMode 手动关闭写 marker、reduced opt-in 不写偏好断言；README/standalone README 精确说明「未关闭刷新会再次出现」「quickMode 手动观看关闭即已看」；本报告与 `final-report.md` 已生成、plan 已勾选。
- 工作区另见未跟踪 `posters/` 目录，非本任务创建，未触碰。
