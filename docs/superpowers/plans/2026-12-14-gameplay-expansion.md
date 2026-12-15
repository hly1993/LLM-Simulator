# 游戏性扩展 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 落地全部游戏性建议，增加路线选择、翻盘、模式、性格与成长体验。

**Architecture:** 在现有纯函数引擎上增加路线/模式/性格纯函数，React 只负责展示和触发真实动作。存档使用可选字段向后兼容。

**Tech Stack:** TypeScript strict、React 18、Vitest、Vite、Node ≥20.6。

**Spec:** `docs/superpowers/specs/2026-12-14-gameplay-expansion-design.md`

## Global Constraints

- 每组先证明回归测试失败，再实现通过。
- 不改变确定性事实和 LLM 不参与计分的边界；不引入新依赖。
- 保留当前未提交修复，不创建提交、推送或真实部署。

### Task 1: 路线目标与行动教练

**Files:** 新建 `src/engine/routes.ts`、`src/engine/coach.ts`；修改 `src/engine/types.ts`、`objectives.ts`、`evaluate.ts`、`EffectWindow.tsx`、`GameScreen.tsx`；测试 `tests/engine/routes.test.ts`、`tests/ui/effectWindow.test.tsx`。

- [ ] 写路线二选一、L5 稳健阈值、教练动作测试并运行，确认 `route` 谓词和教练不存在。
- [ ] 实现 `routeObjectiveForLevel` 与 `buildCoach`。`activeObjectives` 只追加一条可选路线；`evaluatePredicate` 对高效/稳健任一通过。
- [ ] 效果窗显示因果和按钮，按钮调用现有 focus/tool/memory 动作。
- [ ] 跑 `npm run test:client -- tests/engine/routes.test.ts tests/engine/evaluate.test.ts tests/ui/effectWindow.test.tsx`。

### Task 2: 应急修正

**Files:** 新建 `src/engine/rescue.ts`；修改 `GameState`、存档、`useGame`、`ResultOverlay`、`GameScreen`；测试 `tests/engine/rescue.test.ts`、`tests/ui/ResultOverlay.test.tsx`。

- [ ] 写致命结束后恢复、星级封顶、徽章失效、仅一次及存档往返测试并确认失败。
- [ ] 实现快照恢复和 `rescueUsed`，结果覆盖显示应急修正按钮，恢复后允许继续真实动作。
- [ ] 跑 `npm run test:client -- tests/engine/rescue.test.ts tests/ui/ResultOverlay.test.tsx tests/storage/save.test.ts`。

### Task 3: 每日、专家和短训

**Files:** 新建 `src/engine/modes.ts`；修改 `engine.ts`、`App.tsx`、`LevelSelectScreen.tsx`、`GameScreen.tsx`；测试 `tests/engine/modes.test.ts`、`tests/ui/LevelSelect.test.tsx`、`tests/ui/GameScreen.test.tsx`。

- [ ] 写同日 seed、专家 6 格/禁建议/禁撤回、四类短训目标与模式标签测试并确认失败。
- [ ] 实现 `dailySeed`、`createDrillLevel` 和 `createGame({expert:true})`，App 增加今日/专家/短训入口，非标准模式不写主线成绩。
- [ ] 跑 `npm run test:client -- tests/engine/modes.test.ts tests/ui/LevelSelect.test.tsx tests/ui/GameScreen.test.tsx tests/engine/sandbox.test.ts`。

### Task 4: 用户性格

**Files:** 新建 `src/engine/persona.ts`；修改 `UserSimulator`、四个动作处理文件、六关数据、`ConceptCard.tsx`；测试 `tests/engine/persona.test.ts`、`tests/ui/a11y.test.tsx`。

- [ ] 写四种性格在阈值内外的信任变化测试并确认失败。
- [ ] 实现纯函数并接入 speak/focus/ask_user/nextUserTurn；概念卡展示性格提示。
- [ ] 跑 `npm run test:client -- tests/engine/persona.test.ts tests/engine/actions-speak.test.ts tests/engine/actions-focus-think.test.ts tests/engine/actions-tool.test.ts tests/engine/userPolicy.test.ts`。

### Task 5: 习惯趋势

**Files:** 新建 `src/ui/components/HabitTrend.tsx`；修改 `save.ts`、`progress.ts`、`App.tsx`、`TitleScreen.tsx`；测试 `tests/storage/progress.test.ts`、`tests/storage/save.test.ts`、`tests/ui/title.test.tsx`。

- [ ] 写历史记录、最多 6 条、旧档默认和最近 3 条展示测试并确认失败。
- [ ] 实现 `habitHistory` 及结算记录，标题显示趋势。
- [ ] 跑 `npm run test:client -- tests/storage/progress.test.ts tests/storage/save.test.ts tests/ui/title.test.tsx`。

### Task 6: 快速与纠错

**Files:** 修改 `save.ts`、`App.tsx`、`TitleScreen.tsx`、`GameScreen.tsx`、`EffectWindow.tsx`、`Composer.tsx`；测试 `tests/ui/title.test.tsx`、`tests/ui/effectWindow.test.tsx`、`tests/ui/composer.test.tsx`。

- [ ] 写快速模式跳过强制内容、效果窗精简、无依据与词表未覆盖提示测试并确认失败。
- [ ] 实现 `quickMode` 和预览分类提示，保留手动入口。
- [ ] 跑 `npm run test:client -- tests/ui/title.test.tsx tests/ui/effectWindow.test.tsx tests/ui/composer.test.tsx`。

### 最终验证

- [ ] 更新 README 的新模式与玩法说明。
- [ ] 运行 `npm test`、`npm run typecheck`、`npm run build`、`npm audit`。
- [ ] 无 key 生产浏览器验证路线教练、应急修正、专家/短训入口和第一关通关。
