# v2.1 修复报告：F-25-01 / F-25-02（t27）

- 任务：`t27`（repair · round 1）· 执行者：`game-engineer` · attempt：`e99da9e8-f71a-4f6c-930f-38739b0f7b00`
- 日期：2026-12-14（Asia/Shanghai）· 工作目录 `D:\LLM模拟器`
- 结论：**F-25-01/F-25-02 关闭；先写测试确认 3 failed，再实现后绿。全量 `npm test`（client 65 files / 427 tests + server 16 files / 141 tests）、`npm run typecheck`、`npm run build` 全绿；F-18-01 reveal 点击穿透仍成立（真实 Edge 探针 PASS）。未改 server/shared/deploy/public/levels，无新依赖。**

---

## 1. F-25-01：reveal 提示与点击行为不一致

**问题**：`.intro__hint` 固定「ESC / 点击任意处跳过」，但 `.intro--reveal` 已 `pointer-events:none`，空白点击不会结束开场。

**修复**：`src/ui/components/IntroSequence.tsx`
```tsx
<span className="intro__hint mono-label" data-testid="intro-hint">
  {phase === 'reveal' ? 'ESC / SKIP 跳过' : 'ESC / 点击任意处跳过'}
</span>
```
- 不重新给 reveal 层加 `pointer-events:auto`；F-18-01 的按钮点击穿透保持（CSS 未改）。
- SKIP 按钮仍 `pointer-events:auto`（t23 已设）且 onClick 结束；Esc 仍可跳过。

**红→绿**：
- 新测试 `tests/ui/intro.test.tsx`「reveal 阶段提示不再说「点击任意处」；SKIP 仍可结束」：修复前 `Unable to find [data-testid=intro-hint]`（3 failed 包含此条）；实现后绿。
- 真实 Edge `verify/t18-reveal-hit-probe.mjs`（`logs/t27-reveal.log`）：
  - `hint:"ESC / SKIP 跳过"`（不含「点击任意处」）；
  - `introPointerEvents:"none"`、`hitTag:"BUTTON"`、`hitInsideIntro:false`；
  - 点击「进入运行时」→ `game:true/concept:true`；intro 卸载后仍在游戏屏；`PASS reveal.clickThrough`，exit 0。

---

## 2. F-25-02：撤回回合 objective 行无 sourceEventId

**问题**：撤回时 `after.events` 回滚到 snapshot、`newEventsOf(before, after)` 为空，objective 行只有 raw，无 `sourceEventId`。

**修复**：`src/engine/effect.ts`
```ts
const actionSource =
  newEvents.find(action_applied / claim_emitted / resource_changed) ??
  (opts.undo ? after.events.find((event) => event.type === 'undo_applied') : undefined);
```
- 只有 `opts.undo` 为真的撤回回合才使用 `undo_applied`；普通回合不会取到该事件（测试显式断言）。
- EffectWindow 复用既有详细模式 `delta-source-<id>` 渲染，无需改组件。

**红→绿**：
- `tests/engine/effect.test.ts` 新增撤回测试：speak 使 O1 达成 → `undoLastAction` → 以 `{action:'focus', detailMode:true, undo:{...}}` 构建报告；修复前 `objective:O1 sourceEventId=undefined`（测试红），修复后等于 `after.events` 的 `undo_applied.id`（实测 `evt-1-1`）。同测试还断言普通回合 objective sourceEventId 已定义且 `!== undoEvent.id`。
- `tests/ui/effectWindow.test.tsx` 新撤回 UI 测试：修复前源行 `源：— · raw=...`，修复后 `delta-source-objective:O1` 文本含 `evt-…`。
- 既有 F-10 普通回合 objective sourceEventId 测试仍绿。

---

## 3. 门禁

```text
$ npm test
client: 65 files / 427 tests passed   # t23 424 + 3（intro hint、engine undo、EffectWindow undo）
server: 16 files / 141 tests passed
exit 0                                 # logs/t27-test.log

$ npm run typecheck
client + server 两个 project 均无输出，exit 0   # logs/t27-typecheck.log

$ npm run build
✓ built in 604ms
dist/assets/index-BvgeRfGM.css   69.73 kB │ gzip: 13.50 kB
dist/assets/index-DLrAKgH7.js   379.46 kB │ gzip: 126.17 kB
exit 0                                 # logs/t27-build.log
```

- 真实 Edge reveal 探针：`PASS reveal.clickThrough`，exit 0（`logs/t27-reveal.log`），含 hint 断言。
- 未运行旧 5 关 engine/ui 探针（t23 已标记 OUTDATED）。

---

## 4. 变更文件

- `src/ui/components/IntroSequence.tsx`（hint 按 phase）
- `src/engine/effect.ts`（撤回 objective sourceEventId）
- `tests/ui/intro.test.tsx`（reveal hint 测试）
- `tests/engine/effect.test.ts`（撤回 objective source + 普通回合对照）
- `tests/ui/effectWindow.test.tsx`（撤回 objective 详细模式源 id）
- `.superpowers/sdd/agent-internals-v2/verify/t18-reveal-hit-probe.mjs`（增加 hint 断言）
- `.superpowers/sdd/agent-internals-v2/task-v2.1-report.md`
- `.superpowers/sdd/agent-internals-v2/logs/t27-{test,typecheck,build,reveal}.log`

未修改：`server/`、`shared/`、`deploy/`、`public/`、`src/levels/`、`.env`、`package*`、`vite/tsconfig`、`EffectWindow.tsx`（复用既有渲染）。无新增依赖，未删除/弱化旧断言。

---

## 5. 验收映射（按合同 5 条）

| # | 验收 | 状态 | 证据 |
|---|---|---|---|
| 1 | F-25-01：reveal 不再显示「点击任意处」，SKIP/Esc 仍可跳过，F-18-01 点击穿透仍成立 | ✅ | hint 按 phase；intro 测试；真实 Edge hint=`ESC / SKIP 跳过`、hitTag=BUTTON、点击后 game/concept，PASS |
| 2 | F-25-02：撤回回合 objective sourceEventId 指向 undo_applied，EffectWindow 详细模式显示 | ✅ | effect.ts fallback；engine 测试 `evt-1-1`；EffectWindow UI 测试含 `evt-` |
| 3 | 普通回合 objective 行为不变；不把 undo 事件用于非撤回回合 | ✅ | `opts.undo` 守卫；engine 测试显式断言普通源 !== undoEvent.id；既有 F-10 测试绿 |
| 4 | 新增/更新测试能捕获两处回退；不删除/弱化旧断言 | ✅ | 修复前 3 个新测试红（hint/engine/UI），修复后绿；仅新增测试/断言，无删除 |
| 5 | npm test/typecheck/build 全绿；无新依赖；不改 server/shared/deploy/public/levels | ✅ | 427+141 tests、typecheck 0、build 0；git 范围仅 src 两文件 + 3 测试 + .superpowers |

---

## 6. 未覆盖 / 边界

1. F-25-01 的 reveal 提示只验证了文本与 Edge 行为；Safari/Firefox 未测。
2. F-25-02 的 undo 源事件口径为「撤回回合复用 `undo_applied`」；普通回合仍复用 action/claim/resource，未新增 `objective_changed` 事件（不扩 save/event schema）。
3. 未做 1024 开场的 reveal 截图；t17 已有 1024 typing/title/game 截图。
4. 旧 5 关 `verify/engine.ts`/`ui.mjs` 仍为 OUTDATED（t23 已说明），不作为本任务门禁。
