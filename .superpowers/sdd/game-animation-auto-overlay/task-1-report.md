# Task 1 报告：独立「已看」标记模块 + 测试基建默认值

- 日期：2026-12-16
- 结论：完成；`tests/storage` 3 files / 26 tests 通过（新增 2 项）。

## 交付

- `src/storage/gameAnimationSeen.ts`
  - `GAME_ANIMATION_SEEN_KEY = 'llm-agent-sim/game-animation-seen'`
  - `hasSeenGameAnimation(): boolean`
  - `markGameAnimationSeen(): void`
  - `clearGameAnimationSeen(): void`
  - 全部使用 try/catch（与 `src/storage/intro.ts` 一致），隐私模式/存储抛错时降级为未看过或无操作；不触碰 SaveFile schema。
- `tests/storage/gameAnimationSeen.test.ts`
  - 默认未看过；`mark` 写 `'1'` 并可读；`clear` 清除。
  - localStorage 读写抛错时不抛出，`hasSeen` 返回 false。
- `tests/setup.ts`
  - 引入 key 并在 `beforeEach` 写入 `'1'`（与 intro-seen 同理），既有测试代表「已看过」；新测试显式移除该键复现首次。

## 验证

```powershell
npx vitest run tests/storage --reporter=dot   # 3 files / 26 tests passed
```

TDD 记录：先写测试运行失败（模块不存在），实现后通过；降级测试初次因 spy 目标（`Storage.prototype`）不拦截内存 Storage 失败，改为 spy `window.localStorage` 方法后通过（见 ledger ruling）。

## 遗留

- 无。
