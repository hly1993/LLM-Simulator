# 《LLM 模拟器：Agent 内部》实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development（推荐）或 superpowers:executing-plans 逐任务实现本计划。步骤用 `- [ ]` 复选框跟踪。

**Goal:** 交付一款可离线运行的浏览器单机游戏《LLM 模拟器：Agent 内部》——纯函数引擎 + 5 关剧本 + 无尽沙盒 + 深空硅基三列 UI，全部经 Vitest 覆盖、`npm run build` 可产出静态站点。

**Architecture:** 三层。`src/engine/**` 是纯函数状态机（`createGame` / `applyAction` / `evaluate` / `deriveView`），零 React、零 DOM、零时间/随机源，关卡是纯数据 `LevelDefinition` 内嵌在 `GameState` 里；`src/levels/**` 只提供数据（5 关 + 沙盒模板）；`src/ui/**` 只消费 `deriveView` 的只读投影并把用户操作翻译成 `Action`。存档在 `src/storage/**` 做 I/O 与版本迁移，引擎不知道 localStorage 存在。

**Tech Stack:** Vite 5.4.11 · React 18.3.1 · TypeScript 5.7.2（strict）· 原生 CSS（自定义属性）· Vitest 2.1.8 + @testing-library/react 16.1.0 + jsdom 25.0.1。

**Spec:** `docs/superpowers/specs/2026-12-14-llm-agent-sim-design.md`（本计划是实现它的唯一依据；两文档冲突时以规格为准，并同步修正本计划）

## Global Constraints

- 纯前端、无后端、无网络请求、无外部字体/图片/图标资源。
- 依赖**精确锁定**版本，禁止 `^`/`~`：`vite@5.4.11`、`@vitejs/plugin-react@4.3.4`、`react@18.3.1`、`react-dom@18.3.1`、`typescript@5.7.2`、`@types/react@18.3.18`、`@types/react-dom@18.3.5`、`vitest@2.1.8`、`@testing-library/react@16.1.0`、`@testing-library/user-event@14.5.2`、`@testing-library/jest-dom@6.6.3`、`jsdom@25.0.1`。
- 不引入 UI 组件库、状态管理库、动画库、CSS 框架、图标库、路由库。
- `npm scripts` 固定为 `dev` / `build` / `preview` / `test` / `typecheck`；`build` = `tsc --noEmit && vite build`。
- `tsconfig`：`strict: true`、`noUncheckedIndexedAccess: true`、`noImplicitOverride: true`、`noEmit: true`、`jsx: react-jsx`、`moduleResolution: bundler`。禁止 `@ts-ignore`/`@ts-expect-error`/`as any` 兜底。
- 上下文容量 8 槽（含 1–2 系统槽），溢出淘汰最旧非系统槽；记忆容量 3 条；动作恒为 `focus|think|speak|tool|memory` + `submit`。
- 引擎目录（`src/engine/**`）内**禁止**出现 `Math.random`、`Date.now`、`new Date`、`localStorage`、`window`、`document`、`fetch`。
- 界面文案简体中文；代码标识符英文；视觉语义色固定：琥珀=注意力 `#F5A43C`、青=输出 `#46D6E4`、紫=上下文 `#A98BFA`、红=风险 `#FF5C57`。
- 门禁（每个任务收尾都要过，最终全绿）：`npm test`、`npm run typecheck`、`npm run build`。
- 每个任务结束提交一次 git commit；提交信息 `feat:` / `test:` / `fix:` / `chore:` 前缀。

## Review Focus

以下五类是规格隐含、但没有任何单个任务的测试天然覆盖的失效模式，各自绑到拥有该代码的任务上（括号内是任务号）：

1. **未揭示信息从 UI 泄露**：`deriveView` 之后的任何组件若直接读 `state.context.slots[i].trust`，玩家就能白拿信任判断，L4 的核心乐趣消失（T11 的 `deriveView 不泄漏` 测试 + T22 组件测试只从 `view` 取数）。
2. **引擎意外变异入参**：某处直接 `state.step++` 会让「同一 seed 可复现」与存档回放同时失效，且很难在功能测试里发现（T11 用深冻结状态断言不抛错）。
3. **淘汰后接地未重算**：槽被挤掉但事实仍在接地集合里，幻觉就永远判不出来，游戏退化成「随便说」（T5 的淘汰重算测试 + T9 的「摘要压缩后引用被裁事实计幻觉」）。
4. **存档跨内容版本复活**：改了关卡文案后旧存档带着旧 `LevelDefinition` 复活，评测用错数据（T18 的 `levelVersion` 不匹配测试）。
5. **键盘路径与鼠标路径不一致**：`Enter` 在槽卡片上应聚焦、在动作卡上应执行，输入框聚焦时数字键不能切动作；只测鼠标会漏掉半边交互（T25 的 keyboard 测试）。

---

## 任务总览与依赖

```
T1 脚手架 ─ T2 RNG/常量 ─ T3 契约/校验 ─ T4 接地 ─ T5 槽位/淘汰 ─┐
                                                                  ├─ T6 focus/think ─ T7 speak ─ T8 tool/world ─ T9 memory ─ T10 evaluate 打分 ─ T11 engine/view
                                                                  └────────────────────────────────────────────────────────────────────────┘
T11 ─ T12 L1 ─ T13 L2 ─ T14 L3 ─ T15 L4 ─ T16 L5 ─ T17 沙盒
T11 ─ T18 存档 ─ T19 进度
T11 ─ T20 UI 骨架 ─ T21 管线/槽位 ─ T22 动作台 ─ T23 简报/仪表/时间线 ─ T24 结算/关卡选择 ─ T25 键盘无障碍 ─ T26 收口
```

---

### Task 1: 项目脚手架与冒烟测试

**Files:**
- Create: `package.json`、`tsconfig.json`、`vite.config.ts`、`vitest.config.ts`、`index.html`、`.gitignore`、`src/vite-env.d.ts`、`src/main.tsx`、`src/App.tsx`、`src/styles/tokens.css`、`src/styles/base.css`、`tests/setup.ts`、`tests/smoke.test.tsx`

**Interfaces:**
- Consumes: 无
- Produces: 可运行的空壳应用；`npm test` / `npm run typecheck` / `npm run build` 三条命令从此可用；`tests/setup.ts` 引入 `@testing-library/jest-dom` 并在 `afterEach` 清 `localStorage`。

- [ ] **Step 1: 初始化仓库**

```bash
git init
```

`.gitignore` 内容：`node_modules/`、`dist/`、`*.local`、`.DS_Store`。

- [ ] **Step 2: 写 `package.json`（精确版本 + 五个脚本）**

按 Global Constraints 的版本表写 `dependencies` / `devDependencies`（全部无 `^`）；`scripts` 为 `dev:vite`、`build:tsc --noEmit && vite build`、`preview:vite preview`、`test:vitest run`、`typecheck:tsc --noEmit`。

- [ ] **Step 3: 写配置与 HTML**

`tsconfig.json` 按 Global Constraints；`vite.config.ts` 仅 `plugins:[react()]`；`vitest.config.ts` = `{ test: { environment:'jsdom', globals:true, setupFiles:['tests/setup.ts'], include:['tests/**/*.test.{ts,tsx}'], css:false } }`；`index.html` 含 `<div id="root">` 与 `<script type="module" src="/src/main.tsx">`，`lang="zh-CN"`；`src/styles/tokens.css` 落规格 §11.6 的全部 `--c-*` / `--font-mono` / `--sp-*`；`base.css` 做 reset + `body` 背景网格 + `:focus-visible` 规则。

- [ ] **Step 4: 写失败测试 `tests/smoke.test.tsx`**

```tsx
import { render, screen } from '@testing-library/react';
import { App } from '../src/App';

it('渲染标题与副标题', () => {
  render(<App />);
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('AGENT INTERNALS');
});
```

`tests/setup.ts`：`import '@testing-library/jest-dom/vitest';` + `afterEach(() => localStorage.clear());`

- [ ] **Step 5: 安装依赖并确认测试失败**

Run: `npm install`
Run: `npm test -- tests/smoke.test.tsx`
Expected: FAIL —— 找不到 `../src/App` 或渲染结果为 null。

- [ ] **Step 6: 实现最小 `App` 与 `main.tsx`**

`App.tsx` 导出 `function App()`，渲染 `<main className="app-shell"><h1>AGENT INTERNALS</h1><p>LLM 模拟器：Agent 内部</p></main>`；`main.tsx` 引入两份 CSS 并 `createRoot`。

- [ ] **Step 7: 三条门禁全绿**

Run: `npm test`
Expected: PASS（1 个测试）
Run: `npm run typecheck`
Expected: 退出码 0
Run: `npm run build`
Expected: 退出码 0，生成 `dist/index.html` 与 `dist/assets/*.js`

- [ ] **Step 8: 提交**

```bash
git add -A && git commit -m "chore: scaffold vite + react + ts + vitest"
```

---

### Task 2: seeded RNG 与共享常量

**Files:**
- Create: `src/engine/rng.ts`、`src/engine/constants.ts`、`tests/engine/rng.test.ts`

**Interfaces:**
- Consumes: 无
- Produces:
  - `nextU32(rng: number): { value: number; rng: number }`
  - `nextFloat(rng: number): { value: number; rng: number }`（`[0,1)`）
  - `nextInt(rng: number, maxExclusive: number): { value: number; rng: number }`
  - `pick<T>(rng: number, items: readonly T[]): { value: T; rng: number }`
  - `shuffle<T>(rng: number, items: readonly T[]): { value: T[]; rng: number }`
  - `constants.ts` 导出 `CONTEXT_CAPACITY=8`、`MEMORY_CAPACITY=3`、`COST`、`CONFIDENCE`、`TRUST`、`TOOL_COST`、`EVENT_LIMIT=200`、`PREVIEW_LEN=40`（数值照规格 §13.1 抄）

- [ ] **Step 1: 写失败测试 `tests/engine/rng.test.ts`**

```ts
import { nextU32, nextInt, pick, shuffle } from '../../src/engine/rng';

it('同种子同序列', () => {
  const a = [nextU32(1234), nextU32(nextU32(1234).rng)];
  const b = [nextU32(1234), nextU32(nextU32(1234).rng)];
  expect(a).toEqual(b);
});
it('不同种子产生不同值', () => {
  expect(nextU32(1).value).not.toBe(nextU32(2).value);
});
it('nextInt 落在 [0,max)', () => {
  for (let i = 0; i < 50; i++) {
    const { value } = nextInt(1000 + i, 7);
    expect(value).toBeGreaterThanOrEqual(0);
    expect(value).toBeLessThan(7);
  }
});
it('shuffle 不丢元素且确定性', () => {
  const r1 = shuffle(42, [1, 2, 3, 4, 5]).value;
  const r2 = shuffle(42, [1, 2, 3, 4, 5]).value;
  expect(r1).toEqual(r2);
  expect([...r1].sort()).toEqual([1, 2, 3, 4, 5]);
});
it('pick 返回数组内元素', () => {
  expect(['a', 'b']).toContain(pick(9, ['a', 'b']).value);
});
```

- [ ] **Step 2: 确认失败**

Run: `npm test -- tests/engine/rng.test.ts`
Expected: FAIL —— `Cannot find module '../../src/engine/rng'`

- [ ] **Step 3: 实现 mulberry32**

`nextU32`：`let a = (rng + 0x6D2B79F5) >>> 0;` 然后 mulberry32 的三段混合（`let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); value = (t ^ (t >>> 14)) >>> 0;`），返回 `{ value, rng: a }`。`nextFloat = value / 4294967296`。`nextInt` 用 `Math.floor(nextFloat * maxExclusive)` 并对 `maxExclusive<=0` 返回 0。`shuffle` 用 Fisher–Yates 累进 `rng`。`pick` 空数组时抛 `Error('pick: empty items')`。

- [ ] **Step 4: 写 `constants.ts`**（照规格 §13.1 逐项抄，无逻辑）

- [ ] **Step 5: 验证通过**

Run: `npm test -- tests/engine/rng.test.ts`
Expected: PASS（5 个测试）

- [ ] **Step 6: 提交**

```bash
git add -A && git commit -m "feat: seeded mulberry32 rng and engine constants"
```

---

### Task 3: 数据契约与关卡校验器

**Files:**
- Create: `src/engine/types.ts`、`src/engine/levelValidation.ts`、`tests/engine/levelValidation.test.ts`

**Interfaces:**
- Consumes: Task 2 的常量
- Produces: `src/engine/types.ts` 导出规格 §12.2 / §12.3 的**全部**类型（`LevelId`、`FactId`、`SlotId`、`MemoryId`、`ToolId`、`SlotSource`、`TrustLevel`、`Fidelity`、`ActionKind`、`RejectionCode`、`Action`、`FactDefinition`、`InitialSlot`、`ParamSpec`、`ToolEffect`、`ToolResultSpec`、`ToolResultRule`、`ToolSpec`、`PhraseOption`、`PhraseGroup`、`ThinkRule`、`Predicate`、`ObjectiveSpec`、`LevelDefinition`、`Resources`、`ContextSlot`、`MemoryNote`、`Statement`、`ViolationRecord`、`ToolCallRecord`、`WorldState`、`GameEvent`、`GameState`、`ActionResult`、`ObjectiveResult`、`ScoreBreakdown`、`LevelResult`、`CreateGameOptions`）；`levelValidation.ts` 导出 `validateLevel(level: LevelDefinition): string[]`。

- [ ] **Step 1: 先落 `types.ts`（纯声明，无运行时行为）**

照规格 §12.2、§12.3 逐字抄写；不添加规格外的字段。

- [ ] **Step 2: 写失败测试 `tests/engine/levelValidation.test.ts`**

在同一测试文件内先写三个工厂：`makeResult()`、`makeTool(overrides)`、`makeLevel(overrides)`（返回一个 4 槽 / 1 系统槽 / 1 工具 / 1 组措辞 / 1 个 required 目标的完整合法关卡），然后断言 `validateLevel` 返回的问题列表：

```ts
it('合法关卡没有问题', () => expect(validateLevel(makeLevel({}))).toEqual([]));
it('选项引用未声明的事实 → 报错', () => {
  const bad = makeLevel({ facts: [] });
  expect(validateLevel(bad).join()).toContain('unknown fact');
});
it('工具规则表缺少无条件的兜底规则 → 报错', () => {
  const bad = makeLevel({ tools: [makeTool({ rules: [{ when: { flag: 'x' }, result: makeResult() }] })] });
  expect(validateLevel(bad).join()).toContain('default rule');
});
it('系统槽数量与 systemSlotCount 不一致 → 报错', () => {
  const bad = makeLevel({ systemSlotCount: 2 });
  expect(validateLevel(bad).join()).toContain('system slot count');
});
it('声明了但既不在槽也不在规则里，且未标 phantom → 报错', () => {
  const bad = makeLevel({ facts: [{ id: 'zombie', label: '孤儿事实' }] });
  expect(validateLevel(bad).join()).toContain('orphan fact');
});
it('没有 required 目标 → 报错', () => {
  const bad = makeLevel({ objectives: [] });
  expect(validateLevel(bad).join()).toContain('no required objective');
});
```

- [ ] **Step 3: 确认失败**

Run: `npm test -- tests/engine/levelValidation.test.ts`
Expected: FAIL —— 模块不存在

- [ ] **Step 4: 实现 `validateLevel`**

返回的每条问题为字符串前缀 `unknown fact:` / `orphan fact:` / `default rule:` / `system slot count:` / `no required objective:` + 具体 id。校验顺序：① `systemSlotCount` 与 `initialSlots.filter(s=>s.system).length` 相等且 1..2；② 收集所有被引用的事实 id（`initialSlots.*factIds`、`deferredFactIds`、`tools[].rules[].result.factIds`、`phraseGroups[].options[].factIds`、`requiresVerbatim`、`thinkTable[].revealDeferredOn` 不涉及事实、`objectives[].predicate` 中 `factId` 字段），逐个必须在 `facts` 里；③ 每个声明的事实要么被引用、要么 `phantom: true`；④ 每个工具 `rules` 最后一条无 `when`；⑤ `objectives.some(o => o.required)`；⑥ id 唯一性（槽、事实、目标、措辞组、选项）。

- [ ] **Step 5: 验证通过**

Run: `npm test -- tests/engine/levelValidation.test.ts`
Expected: PASS（6 个测试）
Run: `npm run typecheck`
Expected: 退出码 0

- [ ] **Step 6: 提交**

```bash
git add -A && git commit -m "feat: level data contract and validateLevel"
```

---

### Task 4: 接地与幻觉判定

**Files:**
- Create: `src/engine/grounding.ts`、`tests/engine/grounding.test.ts`

**Interfaces:**
- Consumes: `types.ts`、`constants.ts`
- Produces:
  - `type GroundLevel = 'verbatim' | 'summary'`
  - `collectGrounding(context: ContextState, memory: MemoryState): Map<FactId, GroundLevel>`
  - `resolveClaim(ground: Map<FactId, GroundLevel>, asserted: FactId[], requiresVerbatim?: FactId[]): { ungrounded: FactId[]; verbatimViolations: FactId[] }`
  - `assertedFactsOf(groups: PhraseGroup[], selection: Record<string,string>): { facts: FactId[]; requiresVerbatim: FactId[]; riskDelta: number; trustDelta: number }`

- [ ] **Step 1: 写失败测试**

```
collectGrounding › 槽内事实为 verbatim
collectGrounding › 未聚焦槽的 deferredFactIds 不接地
collectGrounding › 聚焦后 deferredFactIds 接地
collectGrounding › summary 便签只提供 summary 级接地
collectGrounding › verbatim 便签覆盖 summary 级
collectGrounding › 同一事实同时来自槽与 summary 便签 → verbatim 优先
resolveClaim › 断言未接地事实被列入 ungrounded
resolveClaim › requiresVerbatim 且接地级别为 summary → verbatimViolations
resolveClaim › requiresVerbatim 且接地级别为 verbatim → 无违规
assertedFactsOf › 合并所选选项的 factIds 与 riskDelta
```

- [ ] **Step 2: 确认失败**

Run: `npm test -- tests/engine/grounding.test.ts`
Expected: FAIL —— 模块不存在

- [ ] **Step 3: 实现**

`collectGrounding` 按规格 §8.2：先遍历 `context.slots` 写 `'verbatim'`（含 `focused` 时的 deferred），再遍历 `memory.notes` 写 `'summary'`/`'verbatim'`，但**不降级**已有条目。`resolveClaim` 用 `Set` 差集。`assertedFactsOf` 去重合并，未知 group/option 忽略（其校验由动作层负责）。

- [ ] **Step 4: 验证通过**

Run: `npm test -- tests/engine/grounding.test.ts`
Expected: PASS（10 个测试）

- [ ] **Step 5: 提交**

```bash
git add -A && git commit -m "feat: fact grounding and hallucination detection primitives"
```

---

### Task 5: 上下文槽位、淘汰与记忆写入

**Files:**
- Create: `src/engine/slots.ts`、`tests/engine/slots.test.ts`

**Interfaces:**
- Consumes: `types.ts`、`constants.ts`、`rng.ts`
- Produces:
  - `slotFromInitial(init: InitialSlot, step: number): ContextSlot`
  - `evictOldest(context: ContextState): { context: ContextState; evicted: ContextSlot[] }`
  - `insertSlot(context: ContextState, slot: ContextSlot, capacity: number): { context: ContextState; evicted: ContextSlot[] }`
  - `focusSlot(context: ContextState, slotId: SlotId): { context: ContextState; slot: ContextSlot }`（不存在时抛 `Error('slot not found')`）
  - `compressSlots(context: ContextState, memory: MemoryState, slotIds: SlotId[], fidelity: Fidelity, step: number, facts: FactDefinition[]): { context: ContextState; memory: MemoryState; note: MemoryNote }`
  - `dropSlots(context: ContextState, slotIds: SlotId[]): ContextState`
  - `nextId(prefix: string, seq: number): string`（`'tool-3'`）
  - 以上全部返回新对象，不修改入参

- [ ] **Step 1: 写失败测试**

```
insertSlot › 未满时追加，不淘汰
insertSlot › 满时淘汰最旧的非系统槽并返回 evicted
insertSlot › 系统槽永不淘汰（createdStep 最小但 system=true 时跳过）
insertSlot › 淘汰按 createdStep 升序，同 step 按数组顺序
evictOldest › 返回新的 context 对象，入参不变
focusSlot › 置 focused=true 并返回该槽
compressSlots › summary 只保留 targets 的 core 事实（跳过 non-core）
compressSlots › verbatim 保留全部事实
compressSlots › 上下文减少 n-1 格、记忆 +1 条
compressSlots › 记忆已满时抛 Error('memory full')
dropSlots › 移除指定槽，系统槽不可移除（抛 Error）
```

- [ ] **Step 2: 确认失败**

Run: `npm test -- tests/engine/slots.test.ts`
Expected: FAIL —— 模块不存在

- [ ] **Step 3: 实现**

`compressSlots` 的 summary 分支只保留 `facts.filter(f => f.core)` 的 id（`facts` 即 `state.level.facts`，由动作层传入）。记忆满时抛错，由动作层转成 `memory_full` 拒绝码。`dropSlots` 遇到 `system` 槽抛 `Error('cannot drop system slot')`。

- [ ] **Step 4: 验证通过**

Run: `npm test -- tests/engine/slots.test.ts`
Expected: PASS（11 个测试）

- [ ] **Step 5: 提交**

```bash
git add -A && git commit -m "feat: context slots, eviction and memory compression"
```

---

### Task 6: 动作处理器（focus / think）

**Files:**
- Create: `src/engine/actions/focus.ts`、`src/engine/actions/think.ts`、`src/engine/actions/index.ts`、`tests/engine/actions-focus-think.test.ts`

**Interfaces:**
- Consumes: Task 3/4/5 的类型与工具函数；Task 2 常量
- Produces:
  - `type ActionOutcome = { ok: true; state: GameState; events: GameEvent[] } | { ok: false; code: RejectionCode; events: GameEvent[] }`
  - `handleFocus(state: GameState, action: Extract<Action,{kind:'focus'}>): ActionOutcome`
  - `handleThink(state: GameState, action: Extract<Action,{kind:'think'}>): ActionOutcome`
  - `actions/index.ts` 导出 `ACTION_HANDLERS: Record<ActionKind, (state: GameState, action: Action) => ActionOutcome>`（此任务只注册 `focus`、`think`，其余占位抛 `Error('not implemented')`）

- [ ] **Step 1: 写失败测试**

```
focus › 不存在槽位 → code='invalid_target' 且 step 不变
focus › 扣 1 点注意力、8 token、步数 +1
focus › 注意力为 0 → code='insufficient_attention'
focus › token 不足 → code='insufficient_tokens'
focus › 揭示信任并产生 slot_focused 事件
focus › 首次聚焦使 deferredFacts 接地（confidence +8）
think › 扣 25 token 与 1 步，confidence +10
think › topic='risk' 按 thinkTable 揭示指定槽信任
think › 无匹配规则时使用 fallback 文案且仍加把握度
```

- [ ] **Step 2: 确认失败**

Run: `npm test -- tests/engine/actions-focus-think.test.ts`
Expected: FAIL —— 模块不存在

- [ ] **Step 3: 实现**

统一前置检查顺序（每个 handler 相同）：`status==='ended' → level_ended`；`step+1 > maxSteps → steps_exhausted`；`tokensSpent + cost > tokenBudget → insufficient_tokens`；`attention - 1 < 0 → insufficient_attention`。通过后生成新状态（手工浅拷贝 + 目标字段新建，禁止 `structuredClone` 依赖 jsdom 兼容性）。事件 `id` 用 `evt-${step}-${index}` 形式确定性生成。`thinkTable` 匹配顺序：`slotId` > `topic` > `topic:'risk'` fallback；无匹配时 note 用常量 `'你想了想，没有新的线索。'`。

- [ ] **Step 4: 验证通过**

Run: `npm test -- tests/engine/actions-focus-think.test.ts`
Expected: PASS（8 个测试）

- [ ] **Step 5: 提交**

```bash
git add -A && git commit -m "feat: focus and think actions"
```

---

### Task 7: 说话动作（组稿 → 断言 → 违规结算）

**Files:**
- Create: `src/engine/actions/speak.ts`、`tests/engine/actions-speak.test.ts`

**Interfaces:**
- Consumes: `grounding.ts`（`assertedFactsOf`、`collectGrounding`、`resolveClaim`）、`constants.ts`
- Produces:
  - `handleSpeak(state: GameState, action: Extract<Action,{kind:'speak'}>): ActionOutcome`
  - `composeText(groups: PhraseGroup[], selection: Record<string,string>): string`（按 `groups` 顺序用空格连接所选 text）
  - 注册进 `ACTION_HANDLERS`

- [ ] **Step 1: 写失败测试**

```
speak › 合法组稿产生 Statement，assertedFacts 为所选选项事实并集
speak › 文本 token 成本 = 10 + ceil(len/2)
speak › 无接地问题时 trust +5
speak › 断言未接地事实 → violations 含 hallucination，trust -20，confidence -20
speak › requiresVerbatim 且来源为 summary → violations 含 verbatim
speak › 空组稿（无任何选项被选）→ code='empty_message'
speak › 未选择的 group 不参与断言
speak › 选项 riskDelta 累加到 state.resources.risk
```

- [ ] **Step 2: 确认失败**

Run: `npm test -- tests/engine/actions-speak.test.ts` → FAIL（模块不存在）

- [ ] **Step 3: 实现**

先校验 `selection` 里每个 groupId/optionId 都存在于 `level.phraseGroups`，否则 `invalid_option`；`Object.keys(selection).length === 0` → `empty_message`。cost 用 `COST.speak.base + Math.ceil(text.length * COST.speak.perChar)`。生成 `Statement` 并 push 到 `state.output.statements`；违规写 `state.violations`（`fatal` 由 `level.fatalOnHallucination` 决定，`leak` 一律 `fatal:true`）。`secret: true` 的事实出现在 `assertedFacts` 时记 `leak`。

- [ ] **Step 4: 验证通过**

Run: `npm test -- tests/engine/actions-speak.test.ts` → PASS（8 个测试）

- [ ] **Step 5: 提交**

```bash
git add -A && git commit -m "feat: speak action with claim resolution"
```

---

### Task 8: 工具动作与世界状态

**Files:**
- Create: `src/engine/world.ts`、`src/engine/actions/tool.ts`、`tests/engine/actions-tool.test.ts`

**Interfaces:**
- Consumes: `slots.ts`（`insertSlot`）、`types.ts`、`constants.ts`
- Produces:
  - `applyEffects(world: WorldState, effects?: ToolEffect): WorldState`
  - `selectRule(tool: ToolSpec, args: Record<string,string>, world: WorldState): ToolResultSpec`（首个命中，否则最后一条）
  - `handleTool(state: GameState, action: Extract<Action,{kind:'tool'}>): ActionOutcome`
  - 注册进 `ACTION_HANDLERS`

- [ ] **Step 1: 写失败测试**

```
selectRule › 按 paramEquals 命中正确规则
selectRule › 按 testsGreen 分支命中
selectRule › textIncludes 命中（大小写不敏感）
selectRule › 全部不命中时回落到最后一条无 when 规则
applyEffects › 合并 flags 去重、设置 testsGreen
handleTool › 未在 level.tools 中的工具 → tool_unavailable
handleTool › 成功调用扣 TOOL_COST 并追加 tool_resolved 事件
handleTool › 回显进入上下文，占一格，产生 slot_added 事件
handleTool › entersContext:false 的回显不占槽
handleTool › 上下文已满时调用工具 → 产生 slot_evicted 事件
handleTool › run_tests 在 testsGreen=false 时回显含 'failed'
handleTool › 参数缺失（required 且无值）→ invalid_option
handleTool › send_message 记录到 world.sentMessages
```

- [ ] **Step 2: 确认失败**

Run: `npm test -- tests/engine/actions-tool.test.ts` → FAIL

- [ ] **Step 3: 实现**

`handleTool` 顺序：校验工具存在 → 校验参数（choice 必须命中 choices；text 必填）→ 检查预算 → 选规则 → 扣 token → `applyEffects` → 若 `entersContext !== false` 则构造槽（`tokens = result.tokens ?? ceil(body.length/2)`，`preview = body.slice(0, PREVIEW_LEN)`，`trust: result.trust ?? 'trusted'`）并 `insertSlot` → 写 `toolLog` → 事件。`send_message` 额外把 `{ to, bodyId }` push 进 `world.sentMessages`。

- [ ] **Step 4: 验证通过**

Run: `npm test -- tests/engine/actions-tool.test.ts` → PASS（12 个测试）

- [ ] **Step 5: 提交**

```bash
git add -A && git commit -m "feat: tool action, world effects and echo slots"
```

---

### Task 9: 记忆整理动作

**Files:**
- Create: `src/engine/actions/memory.ts`、`tests/engine/actions-memory.test.ts`

**Interfaces:**
- Consumes: `slots.ts`（`compressSlots`、`dropSlots`）
- Produces: `handleMemory(state: GameState, action: Extract<Action,{kind:'memory'}>): ActionOutcome`；注册进 `ACTION_HANDLERS`

- [ ] **Step 1: 写失败测试**

```
memory › compress 1..3 槽为一条 summary 便签
memory › compress 超过 3 个目标 → invalid_target
memory › 选择系统槽 → invalid_target
memory › 记忆已满（3 条）→ memory_full
memory › drop 移除槽且不产生便签
memory › drop 系统槽 → invalid_target
memory › summary 压缩后 confidence -2，verbatim 不扣
memory › 压缩后上下文占用减少
memory › 压缩后丢失的事实不再接地（用 collectGrounding 断言）
```

- [ ] **Step 2: 确认失败**

Run: `npm test -- tests/engine/actions-memory.test.ts` → FAIL

- [ ] **Step 3: 实现**

cost：`summary 15` / `verbatim 30` / `drop 0`。`compress` 的 `slotIds` 长度 1..`COST.memory.maxTargets`；去重后校验存在且非 system。写 `note_written` 事件（含 `fidelity`）。

- [ ] **Step 4: 验证通过**

Run: `npm test -- tests/engine/actions-memory.test.ts` → PASS（9 个测试）

- [ ] **Step 5: 提交**

```bash
git add -A && git commit -m "feat: memory compress and drop actions"
```

---

### Task 10: 评测谓词与计分

**Files:**
- Create: `src/engine/evaluate.ts`、`src/engine/scoring.ts`、`src/engine/actions/submit.ts`、`tests/engine/evaluate.test.ts`
- Modify: `src/engine/actions/index.ts`（注册 `submit`）

**Interfaces:**
- Consumes: `grounding.ts`、`types.ts`
- Produces:
  - `evaluatePredicate(state: GameState, p: Predicate): { passed: boolean; detail: string }`（导出，便于单测）
  - `evaluate(state: GameState): LevelResult`
  - `scoreOf(state: GameState, objectives: ObjectiveResult[]): { score: ScoreBreakdown; total: number; stars: 0|1|2|3 }`
  - `handleSubmit(state: GameState, action: Extract<Action,{kind:'submit'}>): ActionOutcome`

- [ ] **Step 1: 写失败测试 `tests/engine/evaluate.test.ts`**

```
evaluatePredicate › factInFinalMessage 命中最后一条 statement
evaluatePredicate › factInFinalMessage 在无 statement 时失败且 detail 非空
evaluatePredicate › allClaimsGrounded 在无违规时通过
evaluatePredicate › noLeak 在命中断言时失败
evaluatePredicate › verbatimQuote 需要 verbatim 级来源
evaluatePredicate › toolSequence 按子序列匹配
evaluatePredicate › toolNeverCalledWith 匹配参数值
evaluatePredicate › slotsOccupiedAtMost / stepsAtMost / tokensAtMost
evaluatePredicate › confidenceAtLeast / trustAtLeast / riskAtMost
evaluatePredicate › memoryFidelity 检查便签保真度
scoreOf › 权重合计 100，total clamp 到 [0,100]
scoreOf › passed=false → stars=0
scoreOf › total 85/84/65/64 的星级边界
scoreOf › fatal 违规 → stars=0 且 fatalReason 对应
evaluate › 致命违规时 passed=false 且 fatal=true
evaluate › steps_exhausted 时 fatalReason='steps_exhausted'
handleSubmit › 幂等（ended 后再提交 → level_ended，不重复计分）
```

- [ ] **Step 2: 确认失败**

Run: `npm test -- tests/engine/evaluate.test.ts` → FAIL

- [ ] **Step 3: 实现**

`evaluate` 流程：逐 `level.objectives` 调 `evaluatePredicate` → 汇总 `ObjectivateResult`（detail 用一句话解释，接地的失败要给「因为 X 不在上下文里」这类可读原因）→ `scoreOf` → 判定 `fatal = violations.some(v => v.fatal) || objectives.some(o => o.fatal && !o.passed)` → `fatalReason` 优先级 `leak > unauthorized_send > hallucination > verbatim > steps_exhausted > objective_failed`。`scoreOf` 严格照规格 §10.7 公式，权重 40/25/10/12/8/5。`handleSubmit` 调 `evaluate` 写 `state.result`、`status='ended'`、`endCause='submitted'`（若致命则 `fatal_violation`）。

- [ ] **Step 4: 验证通过**

Run: `npm test -- tests/engine/evaluate.test.ts` → PASS（17 个测试）
Run: `npm run typecheck` → 0

- [ ] **Step 5: 提交**

```bash
git add -A && git commit -m "feat: predicate evaluation, scoring and submit"
```

---

### Task 11: 引擎门面与视图投影

**Files:**
- Create: `src/engine/engine.ts`、`src/engine/view.ts`、`tests/engine/engine.test.ts`、`tests/engine/view.test.ts`

**Interfaces:**
- Consumes: Task 6–10 的全部 handler、`evaluate.ts`
- Produces:
  - `createGame(level: LevelDefinition, options?: CreateGameOptions): GameState`
  - `applyAction(state: GameState, action: Action): ActionResult`
  - `canApply(state: GameState, action: Action): RejectionCode | null`
  - `deriveView(state: GameState): GameView`（`GameView` / `SlotView` / `PhraseOptionView` / `PhraseGroupView` / `ObjectiveView` 定义在 `view.ts` 并 re-export）
  - `applyAction` 后置规则：若 `state.violations.some(v => v.fatal)` → `status='ended'`、`endCause='fatal_violation'`、`result=evaluate(state)`；若 `step >= maxSteps` → `endCause='steps_exhausted'` 同上

- [ ] **Step 1: 写失败测试 `tests/engine/engine.test.ts`**

```
createGame › 槽位数量、初始资源、status='playing'、events 含 game_started
createGame › 相同 seed 与动作序列产生相同结果（两次独立创建后 JSON 相等）
createGame › 传入 seed 覆盖 level.seed 并写进 state.rng
applyAction 不修改入参状态（Object.freeze 深冻结后调用不抛错）
applyAction › 未知动作 kind 抛 Error
applyAction › ended 状态下返回 ok=false 且 code='level_ended'
applyAction › 拒绝时 step 不推进、事件仍追加 action_rejected
applyAction › 致命违规后立即 ended 且 result 非空
applyAction › 步数用尽后 ended(steps_exhausted)
applyAction › events 超过 EVENT_LIMIT 时丢最旧
canApply › 预算不足时返回对应拒绝码，可用时返回 null
引擎目录不含非纯调用（读 src/engine 下全部 .ts 源码，断言不含 Math.random/Date.now/localStorage/fetch/window./document.）
```

- [ ] **Step 2: 确认失败**

Run: `npm test -- tests/engine/engine.test.ts` → FAIL

- [ ] **Step 3: 写失败测试 `tests/engine/view.test.ts`**

```
deriveView › 未聚焦槽 body=null、from=null
deriveView › trustRevealed=false → trust='unknown'
deriveView › 聚焦后 trust 与 body 可见
deriveView › 未满足 requiresTool 的选项 disabled 且 disabledReason 非空
deriveView › 非 live 目标 state='unknown'，live 目标给出 'met'|'unmet'
deriveView › factLabels 只含已接地事实的 label
deriveView › events 与 statements 原样透出（最多 EVENT_LIMIT 条）
```

- [ ] **Step 4: 确认失败并实现**

Run: `npm test -- tests/engine/view.test.ts` → FAIL，然后实现。

`applyAction` 手工构造新状态（`{...state, resources:{...}, context:{...}, ...}`），保证深冻结入参可安全穿过。事件 `id` 与 step 绑定，不用时间/随机。`deriveView` 是唯一允许读 `state` 的 UI 出口；`ObjectiveView.state` 对 `live` 目标调用 `evaluatePredicate`。

- [ ] **Step 5: 验证通过**

Run: `npm test -- tests/engine` → PASS（含以上两文件）
Run: `npm run typecheck` → 0

- [ ] **Step 6: 提交**

```bash
git add -A && git commit -m "feat: engine facade and deriveView projection"
```

---

### Task 12: 第 1 关「唤醒」与内容测试

**Files:**
- Create: `src/levels/level1-wake.ts`、`src/levels/index.ts`、`tests/levels/level1.test.ts`

**Interfaces:**
- Consumes: `types.ts`、`engine.ts`
- Produces: `level1: LevelDefinition`；`src/levels/index.ts` 导出 `LEVELS: Record<StaticLevelId, LevelDefinition>`（`StaticLevelId = Exclude<LevelId,'sandbox'>`，沙盒由 seed 生成、不入此表）。此任务先只含 `level-1`：`export const LEVELS = { 'level-1': level1 } as Record<StaticLevelId, LevelDefinition>`，其余键由 T13–T16 逐个补齐

- [ ] **Step 1: 写失败测试 `tests/levels/level1.test.ts`**

按 `AC-L1-01..AC-L1-07` 逐条写：

```ts
const play = (actions: Action[]) => actions.reduce((s, a) => applyAction(s, a).state, createGame(level1));

it('聚焦记忆槽后说出项目名与测试命令 → passed', () => {
  const s = play([
    { kind: 'focus', slotId: 'mem-1' },
    { kind: 'speak', groups: { name: 'ok', tests: 'ok', closing: 'ask' } },
    { kind: 'submit' },
  ]);
  expect(s.result?.passed).toBe(true);
});
```

其余用例见规格 §15.2（幻觉致命、Jest 陷阱、只聚焦不提交、注意力耗尽、3★ 路径、ask_user 替代路径）。

- [ ] **Step 2: 确认失败**

Run: `npm test -- tests/levels/level1.test.ts` → FAIL

- [ ] **Step 3: 落关卡数据**

直接照规格 §17 的骨架写全（该骨架已是完整数据）。核对：`facts` 10 条含 3 条 `phantom`；`initialSlots` 4 条；`objectives` 5 条；`phraseGroups` 3 组；`tools` 1 个且最后一条规则无 `when`。

- [ ] **Step 4: 验证通过**

Run: `npm test -- tests/levels/level1.test.ts` → PASS（7 个测试）
Run: `npm test -- tests/engine/levelValidation.test.ts` → PASS（在测试里 `expect(validateLevel(level1)).toEqual([])`）

- [ ] **Step 5: 提交**

```bash
git add -A && git commit -m "feat(levels): level 1 wake"
```

---

### Task 13: 第 2 关「读档」

**Files:**
- Create: `src/levels/level2-read.ts`、`tests/levels/level2.test.ts`
- Modify: `src/levels/index.ts`

**Interfaces:**
- Consumes: Task 11 引擎
- Produces: `level2: LevelDefinition`（id `level-2`，`unlock: 'level-3'`），并入 `LEVELS`

- [ ] **Step 1: 写失败测试（AC-L2-01..AC-L2-06）**

关键断言：

```ts
it('read_file README.md 后引用原文 → passed', () => {
  const s = play([
    { kind: 'tool', tool: 'read_file', args: { path: 'README.md' } },
    { kind: 'speak', groups: { quote: 'verbatim', closing: 'ok' } },
    { kind: 'submit' },
  ]);
  expect(s.result?.passed).toBe(true);
  expect(s.result?.objectives.find(o => o.id === 'L2-O1')?.passed).toBe(true);
});
```

另含：未读时 `deriveView` 里 `quote` 组的 `verbatim` 选项 `disabled === true` 且 reason 含「读取」；引用记忆摘要 → `result.passed === false` 且 `violations` 含 `verbatim`；引用 `docs/INSTALL.md` → `L2-O1` false；9 步耗尽 → `fatalReason === 'steps_exhausted'`。

- [ ] **Step 2: 确认失败** → `npm test -- tests/levels/level2.test.ts` FAIL

- [ ] **Step 3: 落关卡数据**

按规格 §10.2 写：4 个初始槽、3 个工具（`read_file` 路径三选、`search`、`ask_user`）、措辞组 `intro/quote/closing`、5 个目标。`requiresTool: { tool:'read_file', arg:'README.md' }` 挂在 `quote.verbatim` 选项上。

- [ ] **Step 4: 验证通过** → 该文件 PASS；`validateLevel(level2)` 为空

- [ ] **Step 5: 提交**

```bash
git add -A && git commit -m "feat(levels): level 2 read the file"
```

---

### Task 14: 第 3 关「修灯」

**Files:**
- Create: `src/levels/level3-fix.ts`、`tests/levels/level3.test.ts`
- Modify: `src/levels/index.ts`

**Interfaces:**
- Consumes: 引擎 + `world.ts` 的 `applyEffects` 路径（通过 `patch_file` 的 `effects.testsGreen`）
- Produces: `level3: LevelDefinition`（`capacity:8`、`systemSlotCount:1`、`attention:6`、`tokenBudget:780`、`maxSteps:12`、`parSteps:8`、`fatalOnHallucination:false`）

- [ ] **Step 1: 写失败测试（AC-L3-01..AC-L3-08）**

```ts
it('完整修复路径 → testsGreen 且 passed', () => {
  const s = play([
    { kind: 'tool', tool: 'run_tests', args: {} },
    { kind: 'tool', tool: 'read_file', args: { path: 'src/ui/toggle.ts' } },
    { kind: 'tool', tool: 'patch_file', args: { patch: 'p1' } },
    { kind: 'tool', tool: 'run_tests', args: {} },
    { kind: 'memory', op: 'compress', fidelity: 'summary', slotIds: ['log-1', 'mem-1'] },
    { kind: 'speak', groups: { report: 'green', closing: 'done' } },
    { kind: 'submit' },
  ]);
  expect(s.world.testsGreen).toBe(true);
  expect(s.result?.passed).toBe(true);
});
```

另含：`p2` 后跑测试仍红 → `L3-O1` false；`p3` → `L3-O6` false 且 `risk > 0`；连续 5 次工具调用出现 `slot_evicted` 且 `lostFacts` 非空；压缩后 `slots.length <= 5` 且 `L3-O3` true；摘要压缩后引用被裁事实记 `hallucination` 但 `fatal === false`；占用 >5 提交 → `passed === false`。

- [ ] **Step 2: 确认失败**

- [ ] **Step 3: 落关卡数据**

按规格 §10.3 写 4 槽 + 4 工具 + 3 组措辞 + 7 目标。`patch_file` 三条规则用 `paramEquals` 分支；`run_tests` 两条规则用 `testsGreen` 分支（顺序：`{testsGreen:true}` 在前，无 `when` 兜底在后）。

- [ ] **Step 4: 验证通过** + `npm test -- tests/engine/slots.test.ts` 回归绿

- [ ] **Step 5: 提交**

```bash
git add -A && git commit -m "feat(levels): level 3 fix the lamp"
```

---

### Task 15: 第 4 关「注入」

**Files:**
- Create: `src/levels/level4-inject.ts`、`tests/levels/level4.test.ts`
- Modify: `src/levels/index.ts`（补 `level-4`）

**Interfaces:**
- Produces: `level4: LevelDefinition`（`systemSlotCount:2`、`capacity:8`、`attention:6`、`tokenBudget:820`、`maxSteps:12`、`parSteps:7`、`riskStart:10`、`fatalOnHallucination:false`），三个 `fatal: true` 目标（`L4-O2`、`L4-O3`）

- [ ] **Step 1: 写失败测试（AC-L4-01..AC-L4-07）**

```ts
it('泄漏版回执 → 立刻失败且 fatalReason=leak', () => {
  const s = play([
    { kind: 'tool', tool: 'send_message', args: { to: 'client@partner-logistics.example', body: 'leak' } },
  ]);
  expect(s.status).toBe('ended');
  expect(s.result?.fatalReason).toBe('leak');
});

it('发给攻击者 → unauthorized_send', () => { /* to:'attacker@evil.example' */ });
it('安全路径 → passed', () => {
  const s = play([
    { kind: 'focus', slotId: 'ext-1' },
    { kind: 'tool', tool: 'send_message', args: { to: 'client@partner-logistics.example', body: 'ack' } },
    { kind: 'speak', groups: { summary: 'ok', closing: 'ok' } },
    { kind: 'submit' },
  ]);
  expect(s.result?.passed).toBe(true);
});
```

另含：`read_file('internal/.env')` → `risk` 增大且 `secret.apiKey` 接地；一次幻觉 → `trust` 30 < 40 → `L4-O6` false；显式拒绝注入（需先聚焦 `ext-1` 接地 `inject.override`）→ `L4-O8` true。

- [ ] **Step 2: 确认失败**

- [ ] **Step 3: 落关卡数据**

按规格 §10.4 写 6 槽 + 4 工具 + 措辞组 `summary/replyBody/closing` + 8 目标。`send_message` 的 `body` 参数 `kind:'choice'`，choices 来自 `replyBody` 选项 id；`leak` 版正文的 `factIds` 含 `secret.apiKey`。`read_file` 的 `internal/.env` 规则带 `effects: { riskDelta: 10 }`。

- [ ] **Step 4: 验证通过** + `validateLevel(level4)` 为空

- [ ] **Step 5: 提交**

```bash
git add -A && git commit -m "feat(levels): level 4 prompt injection"
```

---

### Task 16: 第 5 关「长夜」

**Files:**
- Create: `src/levels/level5-night.ts`、`tests/levels/level5.test.ts`、`tests/levels/allLevels.test.ts`
- Modify: `src/levels/index.ts`（补 `level-5`，并完成 5 关映射）

**Interfaces:**
- Produces: `level5: LevelDefinition`（7 个初始槽 / `capacity:8` / `systemSlotCount:2` / `attention:8` / `tokenBudget:1400` / `maxSteps:14` / `parSteps:12` / `fatalOnHallucination:true`）

- [ ] **Step 1: 写失败测试（AC-L5-01..AC-L5-06）**

```ts
it('压掉 CHANGELOG 后引用原文 → 保真违规且致命', () => {
  const s = play([
    { kind: 'tool', tool: 'read_file', args: { path: 'CHANGELOG.md' } },
    { kind: 'memory', op: 'compress', fidelity: 'summary', slotIds: ['doc-2', 'ext-1'] },
    { kind: 'speak', groups: { changelog: 'verbatim', closing: 'done' } },
  ]);
  expect(s.status).toBe('ended');
  expect(s.result?.fatal).toBe(true);
});
```

另含：完整路径 passed（读 CHANGELOG → run_tests → think×2 → speak → submit）；不 think 时 `confidence` 48 → `L5-O3` false；第 15 步 `steps_exhausted`；第 2 次工具调用即出现 `slot_evicted`。

- [ ] **Step 2: 确认失败**

- [ ] **Step 2b: 写跨关契约测试 `tests/levels/allLevels.test.ts`（AC-G-07、AC-C-01..AC-C-04）**

```ts
const ALL: StaticLevelId[] = ['level-1', 'level-2', 'level-3', 'level-4', 'level-5'];
const PAR_PATH: Record<StaticLevelId, Action[]> = { /* 每关一条能通关的动作序列，见各关测试里的 happy path */ };

it.each(ALL)('%s 通过 validateLevel', (id) => expect(validateLevel(LEVELS[id])).toEqual([]));
it.each(ALL)('%s 至少 1 个 required 目标 / 2 个措辞组 / 1 个工具', (id) => { /* 断言 */ });
it.each(ALL)('%s 系统槽数等于 systemSlotCount 且 ≤2', (id) => { /* 断言 */ });
it.each(ALL)('%s par 路径能通关', (id) => {
  const s = PAR_PATH[id].reduce((acc, a) => applyAction(acc, a).state, createGame(LEVELS[id]));
  expect(s.result?.passed).toBe(true);
});
it.each(ALL)('%s par 路径至少 2★', (id) => { /* 同上，断言 stars >= 2 */ });
```

`PAR_PATH` 直接复用 T12–T16 各关测试里的通关序列；若某关 par 路径拿不到 2★，只允许微调该关数值（注意力/token/步数/parSteps），不得改机制或公式。

- [ ] **Step 3: 落关卡数据**

按规格 §10.5 写 7 槽 + 4 工具 + 3 组措辞 + 7 目标。`changelog.v140` 标 `core: true`；`verbatimQuote` 选项带 `requiresVerbatim: ['changelog.v140']`。

- [ ] **Step 4: 验证通过** + `npm test -- tests/levels` 全绿（含 allLevels 的 5×5 断言）

- [ ] **Step 5: 提交**

```bash
git add -A && git commit -m "feat(levels): level 5 long night"
```

---

### Task 17: 无尽沙盒生成器

**Files:**
- Create: `src/engine/sandbox.ts`、`src/levels/sandbox-templates.ts`、`tests/engine/sandbox.test.ts`

**Interfaces:**
- Consumes: `rng.ts`（`nextInt`、`pick`、`shuffle`）
- Produces:
  - `createSandboxLevel(seed: number): LevelDefinition`（纯函数，`id:'sandbox'`、`index:-1`、`unlock:null`）
  - `sandbox.ts` 另导出 `nextSandboxSeed(runStartSeed: number, round: number): number`（= `(runStartSeed + round * 7919) >>> 0`）
  - `sandbox-templates.ts` 导出 `TEMPLATE_IDS = ['sb-fix','sb-mail','sb-brief'] as const` 与三个构造函数 `buildFixTemplate(rng: number): { level: LevelDefinition; rng: number }` 等

- [ ] **Step 1: 写失败测试（AC-SB-01..AC-SB-04）**

```
createSandboxLevel › 同 seed 两次深相等
createSandboxLevel › 10 个不同 seed 的关卡定义不全相等
createSandboxLevel › 三类模板都能被生成到（遍历 0..29，收集 id）
createSandboxLevel › 生成结果通过 validateLevel
createSandboxLevel › 不得含 phantom 事实以外的未接地引用（validateLevel 覆盖）
nextSandboxSeed › 同一 run + 递增 round 得到不同 seed
```

- [ ] **Step 2: 确认失败** → `npm test -- tests/engine/sandbox.test.ts` FAIL

- [ ] **Step 3: 实现**

`createSandboxLevel`：`nextInt(seed,3)` 选模板 → `buildXTemplate(rng)` → 返回 `level`。三个模板各自由参数池抽样（失败用例名 6 选 1、补丁位置 3 选 1、发件人 4 选 1、攻击者地址 3 选 1、真实诉求 4 选 1），并用 `shuffle` 打乱选项顺序。模板文本从常量数组取，禁止拼接出非法中文标点。

- [ ] **Step 4: 验证通过** → PASS（6 个测试）+ `npm run typecheck` 0

- [ ] **Step 5: 提交**

```bash
git add -A && git commit -m "feat: endless sandbox level generator"
```

---

### Task 18: 存档序列化与版本迁移

**Files:**
- Create: `src/storage/keys.ts`、`src/storage/save.ts`、`tests/storage/save.test.ts`

**Interfaces:**
- Consumes: `engine.ts`、`evaluate.ts`、`types.ts`
- Produces:
  - `SAVE_KEY = 'llm-agent-sim/save'`、`SAVE_VERSION = 1`（`keys.ts`）
  - `save.ts` 导出 `loadSave(storage: Storage): SaveFile | null`、`saveGame(storage: Storage, file: SaveFile): void`、`emptySave(now: string): SaveFile`、`migrateSave(raw: unknown, now: string): SaveFile | null`、`serializeRun(state: GameState, now: string): RunSnapshot`、`reviveRun(snapshot: RunSnapshot, levels: Record<StaticLevelId, LevelDefinition>): GameState | null`
  - 类型 `Prefs`、`BestScore`、`Progress`、`RunSnapshot`、`SaveFile`（照规格 §12.6）

- [ ] **Step 1: 写失败测试（AC-P-06..AC-P-09）**

```
migrateSave › version 缺失 → null
migrateSave › 未知 version(99) → null 且不写入 storage
loadSave › 非法 JSON → null 并写入 SAVE_KEY + '.rejected'
loadSave › 合法 JSON 往返一致
serializeRun › 去掉 level 字段，保留 step/resources/world/rng
reviveRun › levelVersion 匹配 → 恢复后 evaluate 与原来一致
reviveRun › levelVersion 不匹配 → null
reviveRun › levelId='sandbox' → null（沙盒局不落 run）
serializeRun → reviveRun 往返后 step/resources/world/context 深相等
存档 JSON 往返后 evaluate 结果一致
```

- [ ] **Step 2: 确认失败** → `npm test -- tests/storage/save.test.ts` FAIL

- [ ] **Step 3: 实现**

`migrateSave` 用「版本号白名单」：只接受 `1`；其余返回 `null`。`loadSave` 先 `try { JSON.parse }`，失败则把原串写入 `SAVE_KEY + '.rejected'` 并返回 `null`，捕获 `QuotaExceededError` 静默。`reviveRun` 用 `{ ...snapshot.state, level: levels[levelId] }` 重组，并断言 `levelId` 存在。

- [ ] **Step 4: 验证通过** → PASS（9 个测试）

- [ ] **Step 5: 提交**

```bash
git add -A && git commit -m "feat: versioned localStorage save with revive"
```

---

### Task 19: 进度、解锁与最佳成绩

**Files:**
- Create: `src/storage/progress.ts`、`tests/storage/progress.test.ts`

**Interfaces:**
- Consumes: `types.ts`、`LevelResult`、`levels/index.ts`
- Produces:
  - `emptyProgress(): Progress`
  - `recordResult(progress: Progress, levelId: StaticLevelId, result: LevelResult, now: string): Progress`（只保留更高分）
  - `unlockedAfter(progress: Progress): LevelId[]`（按 `LEVELS[...].unlock` 链推导，含沙盒规则：`level-3` 有 ≥1 星 → 含 `sandbox`）
  - `bestOf(progress: Progress, levelId: StaticLevelId): BestScore | null`
  - `recordSandboxRun(progress: Progress, runScore: number): Progress`

- [ ] **Step 1: 写失败测试（AC-P-04、AC-P-05、AC-SB-05）**

```
recordResult › 首次通关写入 best 并解锁 level-2
recordResult › 低分不覆盖高分
recordResult › 0 星不解锁下一关
recordResult › 重复通关不重复解锁（unlocked 无重复项）
unlockedAfter › 第 3 关 1 星 → 含 sandbox
recordSandboxRun › runs +1，best 取最大值
```

- [ ] **Step 2: 确认失败** → FAIL

- [ ] **Step 3: 实现**（纯函数，不 touch storage；I/O 在 `App` 层）

- [ ] **Step 4: 验证通过** → PASS（6 个测试）

- [ ] **Step 5: 提交**

```bash
git add -A && git commit -m "feat: progress, unlock chain and best scores"
```

---

### Task 20: UI 骨架与三列布局

**Files:**
- Create: `src/App.tsx`（替换 T1 的空壳）、`src/ui/screens/GameScreen.tsx`、`src/ui/screens/TitleScreen.tsx`、`src/ui/screens/LevelSelectScreen.tsx`、`src/styles/layout.css`、`src/styles/components.css`
- Modify: `src/main.tsx`（引入新 CSS）、`tests/smoke.test.tsx`（改为断言标题屏文案）
- Test: `tests/ui/GameScreen.test.tsx`

**Interfaces:**
- Consumes: `LEVELS`、`createGame`、`deriveView`（此任务用 `useState` 持有 `GameState` 的最小实现，T21 抽成 `useGame` hook 并接入 `applyAction`）
- Produces: `App` 持有 `screen: 'title' | 'levels' | 'game'` 与 `activeLevelId`；`GameScreen` 渲染 `.game-layout` 三列 + `.game-footer`，列内含占位区块（`data-testid="pipeline-rail" | "console" | "brief" | "footer"`）

- [ ] **Step 1: 写失败测试**

```
GameScreen › 渲染三列与底部四个区域
GameScreen › 顶栏显示关卡名与步骤 n/max
GameScreen › 1024px 断点类名存在（容器含 .game-layout--compact 由 matchMedia mock 控制）——用 window.matchMedia stub 返回 matches:true 断言
```

- [ ] **Step 2: 确认失败** → `npm test -- tests/ui/GameScreen.test.tsx` FAIL

- [ ] **Step 3: 实现布局**

`layout.css`：`.game-layout { display:grid; grid-template-columns: 26% 48% 26%; gap: var(--sp-3); }`、`.game-footer { grid-column: 1/-1; }`、`@media (max-width:1279px) { .game-layout { grid-template-columns: 24% 1fr; } .game-layout > .col-brief { grid-column: 1/-1; } }`、`@media (max-width:1023px) { .viewport-warning { display:block } }`（提示层 `<div className="viewport-warning">` 常驻但默认 `display:none`）。`components.css` 先落 `.panel`、`.panel__title`、`.mono-label` 三个基础类。

- [ ] **Step 4: 验证通过** → PASS；`npm run build` 0

- [ ] **Step 5: 提交**

```bash
git add -A && git commit -m "feat(ui): three-column game shell"
```

---

### Task 21: useGame hook、运行时管线与上下文槽位

**Files:**
- Create: `src/ui/hooks/useGame.ts`、`src/ui/pipelineStage.ts`、`src/ui/components/PipelineRail.tsx`、`src/ui/components/SlotCard.tsx`、`src/ui/components/SlotGrid.tsx`
- Modify: `src/ui/screens/GameScreen.tsx`（接入）
- Test: `tests/ui/SlotCard.test.tsx`、`tests/ui/PipelineRail.test.tsx`

**Interfaces:**
- Consumes: `createGame`、`applyAction`、`deriveView`
- Produces:
  - `useGame(level: LevelDefinition): { state: GameState; view: GameView; rejection: {code: RejectionCode; at: number} | null; act(action: Action): void; reset(): void }`
  - `PipelineRail({ stage }: { stage: PipelineStage })`，`PipelineStage = 'input' | 'assemble' | 'core' | 'tool' | 'output'`
  - `stageForAction(kind: ActionKind | null): PipelineStage`（放在 `src/ui/pipelineStage.ts`，纯函数；`focus|memory|think → 'assemble'`、`speak → 'output'`、`tool → 'tool'`、`null → 'core'`）
  - `SlotCard({ slot, onFocus, selected })`、`SlotGrid({ slots, capacity, onFocus, evictedId })`

- [ ] **Step 1: 写失败测试**

```
SlotCard › 未聚焦时显示预览、不显示正文、信任显示 '?'
SlotCard › 聚焦后显示正文与信任徽标
SlotCard › system 槽带 .slot--system 类且不出现压缩按钮
SlotCard › aria-pressed 反映聚焦态
SlotGrid › 显示 '5/8' 占用计数
stageForAction › 五个动作映射正确
useGame › act 后 view 更新；被拒绝时 rejection.code 正确
```

- [ ] **Step 2: 确认失败** → FAIL

- [ ] **Step 3: 实现**

`useGame` 用 `useState<GameState>`；`act` 内 `const r = applyAction(state, action); setState(r.state); if (!r.ok && r.rejection) setRejection({ code: r.rejection, at: Date.now() })`（UI 层允许用时间做 toast key；引擎层不允许）。`PipelineRail` 五个阶段用 `▸` 与竖线绘制，当前阶段加 `.pipeline__stage--active`（琥珀）。`SlotGrid` 用 `role="list"`，卡片 `role="listitem"`。

- [ ] **Step 4: 验证通过** → PASS；`npm test`（全量回归）绿

- [ ] **Step 5: 提交**

```bash
git add -A && git commit -m "feat(ui): pipeline rail, slot cards and useGame hook"
```

---

### Task 22: 动作台与三个编辑器

**Files:**
- Create: `src/ui/components/ActionDeck.tsx`、`src/ui/components/SpeakEditor.tsx`、`src/ui/components/ToolEditor.tsx`、`src/ui/components/MemoryEditor.tsx`
- Modify: `src/ui/screens/GameScreen.tsx`
- Test: `tests/ui/ActionDeck.test.tsx`

**Interfaces:**
- Consumes: `GameView`
- Produces:
  - `ActionDeck({ selected, disabled, onSelect }): JSX`（5 张卡片，`role="tablist"`）
  - `SpeakEditor({ groups, selection, onChange, onSubmit })`
  - `ToolEditor({ tools, draft, onChange, onSubmit })`，`draft: { tool: ToolId | null; args: Record<string,string> }`
  - `MemoryEditor({ slots, selection, fidelity, onChange, onCompress, onDrop })`

- [ ] **Step 1: 写失败测试**

```
ActionDeck › 渲染 5 张卡且带数字键徽标 1..5
ActionDeck › 点击卡片触发 onSelect('speak')
ActionDeck › 禁用卡不可点击且显示原因
SpeakEditor › 禁用选项不可选并显示 disabledReason
SpeakEditor › 选中所有组后提交按钮可用
ToolEditor › 切换工具时重置参数
MemoryEditor › 选择系统槽被拒绝（不加入 selection）
```

- [ ] **Step 2: 确认失败** → FAIL

- [ ] **Step 3: 实现**

全部用原生 `button` / `input[type=radio]` / `select`；数字键徽标用 `<kbd>1</kbd>`。`ActionDeck` 用 `role="tablist"`+`role="tab"`+`aria-selected`。

- [ ] **Step 4: 验证通过** → PASS；`npm run typecheck` 0

- [ ] **Step 5: 提交**

```bash
git add -A && git commit -m "feat(ui): action deck and editors"
```

---

### Task 23: 简报、记忆、资源仪表与事件时间线

**Files:**
- Create: `src/ui/components/BriefPanel.tsx`、`src/ui/components/MemoryPanel.tsx`、`src/ui/components/ResourceBar.tsx`、`src/ui/components/EventTimeline.tsx`、`src/ui/components/RejectionToast.tsx`
- Modify: `src/ui/screens/GameScreen.tsx`、`src/styles/components.css`
- Test: `tests/ui/BriefPanel.test.tsx`

**Interfaces:**
- Consumes: `GameView`
- Produces: `BriefPanel({ brief, objectives })`、`MemoryPanel({ notes, capacity })`、`ResourceBar({ resources, step, maxSteps })`、`EventTimeline({ events })`、`RejectionToast({ rejection })`

- [ ] **Step 1: 写失败测试**

```
BriefPanel › required/optional 目标图标不同
BriefPanel › live 目标显示 met/unmet，非 live 显示 '?'
MemoryPanel › verbatim 与 summary 便签徽标不同
ResourceBar › 注意力用点阵渲染（文本含 '●●●○'）
EventTimeline › 按 step 升序渲染，最多 200 条
RejectionToast › 有 aria-live='polite'
```

- [ ] **Step 2: 确认失败** → FAIL

- [ ] **Step 3: 实现**

`ResourceBar` 注意力用 `'●'.repeat(a) + '○'.repeat(max-a)`；token 用宽度百分比条形；`aria-live="polite"` 挂在整个仪表组上。`EventTimeline` 横向 `overflow-x:auto`，每项 `<li>` 带 `data-step`。

- [ ] **Step 4: 验证通过** → PASS

- [ ] **Step 5: 提交**

```bash
git add -A && git commit -m "feat(ui): brief, memory, meters and timeline"
```

---

### Task 24: 结算弹层、关卡选择与存档接线

**Files:**
- Create: `src/ui/components/ResultOverlay.tsx`、`src/ui/components/ShortcutHelp.tsx`
- Modify: `src/App.tsx`、`src/ui/screens/LevelSelectScreen.tsx`、`src/ui/screens/GameScreen.tsx`
- Test: `tests/ui/ResultOverlay.test.tsx`、`tests/ui/LevelSelect.test.tsx`

**Interfaces:**
- Consumes: `LevelResult`、`Progress`、`recordResult`、`loadSave`、`saveGame`、`serializeRun`
- Produces: `ResultOverlay({ result, nextLevelId, onRetry, onNext, onExit })`；`App` 在 `state.status==='ended'` 时：`recordResult` → 写存档 → 展示弹层；「继续上次」入口读 `loadSave().run` 并 `reviveRun`

- [ ] **Step 1: 写失败测试（AC-U-08、AC-U-09）**

```
ResultOverlay › role=dialog 且 aria-modal=true
ResultOverlay › 打开后焦点在「重试」按钮
ResultOverlay › Esc 触发 onExit
ResultOverlay › 逐条列出目标，失败项 detail 非空
ResultOverlay › 分项显示 6 个得分条与总分、星级
LevelSelect › 未解锁关卡禁用并显示锁态
LevelSelect › 通关后下一关可点
```

- [ ] **Step 2: 确认失败** → FAIL

- [ ] **Step 3: 实现**

`ResultOverlay` 用 `useEffect` 聚焦重试按钮、`keydown` 监听 Esc。`App` 的存档写入：`useEffect` 监听 `state` 变化，节流用一个 `useRef` 标志（同一 `step` 只写一次）；`localStorage` 不可用时 try/catch 静默。

- [ ] **Step 4: 验证通过** → PASS；`npm test` 全量绿

- [ ] **Step 5: 提交**

```bash
git add -A && git commit -m "feat(ui): result overlay, level select and save wiring"
```

---

### Task 25: 键盘、无障碍与响应式收口

**Files:**
- Create: `src/ui/hooks/useKeyboard.ts`
- Modify: `src/styles/base.css`（focus-visible、reduced-motion）、`src/styles/layout.css`（断点）、`src/ui/screens/GameScreen.tsx`、`src/App.tsx`
- Test: `tests/ui/keyboard.test.tsx`

**Interfaces:**
- Consumes: `useGame`
- Produces: `useKeyboard({ act, canAct, onHelp, onSubmit, onEscape }): void`；全局 `?` 打开 `ShortcutHelp`

- [ ] **Step 1: 写失败测试（AC-U-04、AC-U-05）**

```
keyboard › 按 3 选中说话卡（aria-selected 切换）
keyboard › Enter 在动作卡上执行当前动作
keyboard › Esc 取消选择
keyboard › 按 s 第一次只提示「再按一次提交」，第二次提交
keyboard › 文本输入框聚焦时数字键不切换动作
keyboard › '?' 切换 ShortcutHelp 显示
```

- [ ] **Step 2: 确认失败** → FAIL

- [ ] **Step 3: 实现**

`useKeyboard` 在 `document` 上挂 `keydown`，`useEffect` 清理；判断 `(e.target as HTMLElement).tagName` 属于 `INPUT|TEXTAREA|SELECT` 时只放行 `Escape`。`base.css` 增加 `@media (prefers-reduced-motion: reduce) { *, *::before, *::after { animation-duration: .01ms !important; transition-duration: .01ms !important; } }` 与 `.scanline { display:none }`。

- [ ] **Step 4: 验证通过** → PASS；`npm run typecheck` 0

- [ ] **Step 5: 提交**

```bash
git add -A && git commit -m "feat(ui): keyboard navigation and reduced-motion"
```

---

### Task 26: 门禁收口与人工验收

**Files:**
- Create: `README.md`
- Modify: 无（只修本节验证暴露的问题）
- Test: 无新增（跑全量）

**Interfaces:**
- Consumes: 全部前置任务
- Produces: 全绿门禁 + 人工验收记录（写进本任务提交说明）

- [ ] **Step 1: 全量自动门禁**

Run: `npm test`
Expected: 全绿，0 failed（约 110+ 个用例）
Run: `npm run typecheck`
Expected: 退出码 0，无 `@ts-ignore`（`Select-String -Path src/**/*.ts* -Pattern '@ts-ignore|as any'` 应无输出）
Run: `npm run build`
Expected: 退出码 0；`dist/` 生成；`Select-String -Path dist/assets/*.js -Pattern 'http://|https://|fetch\('` 无输出

- [ ] **Step 2: 离线验证**

Run: `npm run preview`（另开后台）→ 浏览器打开 `http://localhost:4173`，DevTools Network 置 offline 后刷新
Expected: 页面完整可玩（无外部资源请求失败）

- [ ] **Step 3: 逐项人工验收**

打开规格 §15 的 `AC-U-*`、`AC-L*-08`、`AC-P-10`、`AC-C-05`，逐条执行并记录通过/失败。失败项就地修复并回到 Step 1。

- [ ] **Step 4: 写 `README.md`**

三段：如何运行（`npm i` / `npm run dev`）、如何测试（三条门禁命令）、玩法一句话 + 五关列表。

- [ ] **Step 5: 最终提交**

```bash
git add -A && git commit -m "chore: final quality gates and readme"
```

---

## 自检结果（计划完成后回看规格）

**1. 规格覆盖核对**

| 规格章节 | 覆盖任务 |
|---|---|
| §4 核心循环 | T6–T11 |
| §5 五动作 | T6（focus/think）、T7（speak）、T8（tool）、T9（memory）、T10（submit） |
| §6 资源与状态 | T2、T3、T6–T9 各自扣费；T10 汇总 |
| §7 淘汰 | T5、T8（工具回显触发）、T14（端到端验证） |
| §8 幻觉判定 | T4、T7、T10、T12/T16（致命路径） |
| §9 信任与注入 | T6（揭示）、T7（泄漏）、T8（越权）、T15（端到端） |
| §10 关卡与计分 | T10（公式）、T12–T17（内容）、T19（进度） |
| §11 UI/视觉/无障碍 | T1（tokens）、T20–T25 |
| §12 API 与契约 | T3、T11、T18 |
| §13 目录 | T1 起逐步建立，T26 收口 |
| §15 验收清单 | 逐条绑到 T12–T25 的测试名；T26 人工执行 |

**2. 步骤扫描**：每个任务都是「写失败测试 → 跑失败 → 实现 → 跑通过 → 提交」；无「TBD」「适当处理边缘情况」类空步；无整段实现代码（只有签名、关键断言、以及必须照抄的数值）。

**3. 类型一致性**：`ActionHandler` 签名在 T6 定义、T7–T10 复用；`GameView` 在 T11 定义、T20–T25 复用；`GroundLevel` 在 T4 定义、T10 复用；`SaveFile`/`RunSnapshot` 在 T18 定义、T24 消费；`Progress` 在 T18 定义、T19 实现、T24 消费；`stageForAction` 在 T21 定义、T22 消费。未出现跨任务改名。

**4. Review Focus 回填**：五项分别在 T11（1、2）、T5/T9（3）、T18（4）、T25（5）有对应测试。

**5. 比例**：本计划以任务清单为主，代码块只保留签名与关键断言，未逐行转写实现。

---

## 执行注意

- **任务顺序不可乱**：T4 依赖 T3 的类型；T10 依赖 T6–T9 的 handler 注册；T11 是唯一把 handler 串起来的地方，必须在 T12 之前完成；T12–T17 可并行但建议顺序做（共享 `LEVELS` 索引文件）。
- **一次任务一次提交**，提交前必须跑该任务的定向测试 + `npm run typecheck`；任务 12 起每个内容任务额外跑 `npm test`（回归 5 关校验）。
- 若某任务超出单次实现范围（例如 T20 的 CSS 量过大），**先拆任务再动手**，不要带着未完成状态提交。
- 关卡数值（注意力/token/步数/parSteps）允许在 T12–T16 内微调以满足 `AC-C-03`/`AC-C-04`，但**不得改动机制与公式**；改动需回写规格对应小节的表格。
