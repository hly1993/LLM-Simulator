# t11 修复报告（repair-round-2）：F-01 / F-01 泛化 / F-02 / F-03

- 任务：`t11`（repair · round 2）· 执行者：`game-engineer` · attempt：`5b5474cf-6cf3-4bef-9073-76f193329e71`
- 日期：2026-12-14（Asia/Shanghai）· 工作目录 `D:\LLM模拟器`
- 依据：`claim_task(t11)` 返回的**当前契约**（客户端修复，F-01/F-01 泛化/F-03/F-02，verify = `test:client` / `typecheck:client` / `build:client`）
- 结论：**四条修复全部落地；三闸 + 两个独立探针（engine 236/236、ui preview 79/79）全绿；server 未改，134/134 仍绿。** 新增回归测试在修复前定向运行 **8 failed**，修复后全绿。

> **契约口径说明（重要）**：本轮自动派单文本（assignment prompt）携带的是上一轮 `llm-engineer` 的**服务端 LLM 层契约**（inScope `server/ shared/ …`、verify `test:server/typecheck:server`、验收 A2/A3 + engine.ts/ui.mjs）。但 `claim_task(t11)` 返回的当前契约已改为**客户端修复轮**（inScope `src/ tests/ .superpowers/…`、verify 三条客户端门禁、验收 F-01/F-01 泛化/F-03/F-02）。两者冲突时以 `claim_task` 返回的当前契约为准，并按该契约执行；同时额外跑了 prompt 要求的两个探针（engine.ts、ui.mjs preview）作为交叉证据。这解释了为什么本报告只改客户端。

---

## 1. 修复位置与行为变化

### F-01（medium）：失败验尸对「工具提供 + 曲线球作废」的事实定位错工具、漏记作废步

**文件**：`src/engine/autopsy.ts`（重写 `originOf` / 新增 `latestProducingCall` / 重写失效与淘汰归因 / 调整 `adviceOf`）

| 旧行为（缺陷） | 新行为 |
|---|---|
| 按 `level.tools` 数组顺序取**第一个能产出该事实的工具**，即使它从未被调用（L2 中指向 `search_docs` step 0） | 只认 `toolLog` 里**真实成功**、且「规则结果标题 == 调用回显标题」的调用；多工具可产出时取**最新**一次（L2 中指向真正产出 `doc.templateLine` 的 `read_file` step 1） |
| 失效处理只覆盖 `initial_slot` + `invalidatedSlotIds`；`invalidatedFactIds` 完全漏记 | `lossOf()` 同时看：①`slot_evicted`（同一事实可能被多格携带，取**最后一次**淘汰才算失去接地）②曲线球 `invalidatedFactIds` / `invalidatedSlotIds`；两者都有时取更早的一次 |
| tool-origin 被作废时没有 advice，落回「没有出处」或「挤出窗口」 | 作废场景给可执行建议：`「{旧数据}」的旧版数据在第 N 步作废了：重新查一次再引用。`（明确「作废/重查」） |
| 从未调用任何可产出工具 → 仍伪造 tool 来源 + 建议「一次都没调」 | `origin = none`，建议走「没有出处」语义（不伪造来源） |

**回归测试**（`tests/engine/autopsy.test.ts` › `F-01：工具提供的事实被曲线球作废（L2 回归）`）：

- `origin 指向真正产出该事实的 read_file 调用，evictedAtStep=曲线球步号，建议要求重查`：L2 `read template.md(1) → read notes.md(2) → read template-v2.md(3)`（曲线球作废 `doc.templateLine`）→ 说旧模板行 → violation；断言 `origin={kind:'tool',tool:'read_file',step:1}`、`evictedAtStep=3`、advice 含「作废」「重新」、不再出现 `search_docs`。
- 独立探针：`verify/engine.ts` › `L2.quoteOld.autopsyEvicted` 由红转绿。

### F-01 泛化：多工具同事实 / 从未调用 / 既有来源不变

**实现**：`latestProducingCall` 以「规则 result.title === call.resultTitle」判断该次调用确实产出了事实，取最新；无产出调用 → 继续查 memory → `none`。

**测试**（同文件）：

- `同一事实多工具可产出：取实际调用过且最新的工具`：先读后检索 → `search_docs step2`；先检索后读 → `read_file step2`。
- `从未调用任何可产出工具 → origin=none，不伪造来源`（把原「点名工具」断言按 F-01 泛化要求改写）。
- `origin=memory：事实只在记忆便签里 → 建议重新读原文`（新增，保证 memory 分支不变）。
- 既有 `initial_slot`（未聚焦/延迟事实）、`phantom`、`secret`、`slot 淘汰` 测试全部保持通过。
- `失效槽（L1 曲线球）也给「旧版数据作废/重新查」建议`（新增，覆盖槽级失效）。
- 独立探针：`L4.writeWithoutAsk.autopsyAdvice` 仅因旧探针断言「origin 必须是 tool」与 F-01 泛化「从未调用 → none」冲突而被同步修正（见 §5）。

### F-03（low）：当回合切换详细模式，E12 预算 / E9 效率不立即出现

**文件**：`src/ui/hooks/useGame.ts`

- `LastTurn` 记录完整重算参数：`before/after/action/curveball/userTurn/undo`；用户轮落地时更新 `after/userTurn`；撤回时记录 `undo`；`reset()` 清空。
- 新增 `useEffect`（依赖 `detailMode`）：切换详细模式时用**当前** `detailMode` 对最近一回合重算 `lastEffect`，不等下一回合。
- `EffectWindow` 仍按 `report.fields` 渲染；重算后 fields 立即包含 `budget`/`efficiency`（L1 关闭时又不含），所以开/关都即时正确。

**回归测试**：`tests/ui/detailMode.test.tsx`（新增）

- `切换详细模式后当前效果窗立刻显示预算与效率；关闭后隐藏`（L1：`effect-budget`/`effect-efficiency` 出现→消失，`aria-pressed` 同步）。
- `详细模式开启时的新回合生成即包含 E12/E9`。
- `用户轮落地后切换详细模式，E9 仍按本回合 token 计算`（验证异步用户轮后仍能重算）。
- 独立探针：`ui.preview.detailModeImmediateBudget` 由红转绿；同回合提交后的 `ui.preview.effectBudget` 保持通过。

### F-02（low）：同一结算里刚提交的习惯被当作「上次承诺」

**文件**：`src/App.tsx` › `handleCommitHabit`

- 删掉 `setHabitAtStart(habit)`：提交只写 `progress.habit`（本地存档、`committedHabitId`、「已记下」状态都仍来自存档），不再把本次承诺注入当前结算的「上次承诺」。
- 下一局开局仍由 `startLevel` / `continueRun` / `startSandbox` / `nextSandboxRound` 从 `progress.habit` 装入 `habitAtStart`，所以开场提醒与**下局**结算「做到/没做到」不受影响。

**回归测试**：`tests/ui/habit.test.tsx` › `F-02：同一结算里提交承诺后不再显示「上次承诺」`（App 级）

- 进入 L1 → 提交 → 结算复盘 → 点「就这么改」→ 断言 `.debrief__habit-check` 与「上次承诺」文本均为空；`localStorage.progress.habit.id` 已写入。
- 回大厅 → 重进 L1 → `habit-reminder` 出现（下一局提醒不受影响）。
- 再提交 → 下局复盘的 `.debrief__habit-check` 出现且匹配 `上次承诺：… — 做到|没做到`（下局结算不受影响）。
- 独立探针：`ui.preview.habitPreviousLineOnlyNextGame` 由红转绿；`ui.preview.habitSaved` / `habitReminderNextGame` 保持通过。

---

## 2. TDD 红→绿证据

修复**前**定向运行（`npx vitest run -c vitest.config.ts tests/engine/autopsy.test.ts tests/ui/detailMode.test.tsx tests/ui/habit.test.tsx`）：

```text
tests/engine/autopsy.test.ts (10 tests | 5 failed)
  × 从未调用任何可产出工具 → origin=none，不伪造来源（实际 origin=tool）
  × origin=memory：事实只在记忆便签里（实际 origin=tool）
  × F-01：origin 指向真正产出该事实的 read_file 调用…（实际 origin search_docs/step0）
  × F-01：同一事实多工具可产出…（实际工具/步号不符）
  × 失效槽（L1 曲线球）…（建议仍写「挤出窗口」）
tests/ui/habit.test.tsx (5 tests | 1 failed)
  × F-02：同一结算里提交承诺后不再显示「上次承诺」（实际 <p class="debrief__habit-check"> 存在）
tests/ui/detailMode.test.tsx (3 tests | 2 failed)
  × 切换详细模式后当前效果窗立刻显示预算与效率（effect-budget 缺失）
  × 用户轮落地后切换详细模式，E9…（effect-efficiency 缺失）
Test Files 3 failed | Tests 8 failed | 10 passed
```

修复后：上述文件 **26/26 通过**；全量客户端 **55 files / 333 tests 全绿**。

---

## 3. 门禁与探针（本机真实执行，日志在 `logs/repair-*.log`）

```text
$ npm run test:client
Test Files  55 passed (55)
     Tests  333 passed (333)          # 原 325 + 新增 8 条回归（autopsy 4、detailMode 3、habit 1），0 削弱
exit 0

$ npm run typecheck:client
> tsc -p tsconfig.json --noEmit
（无输出）exit 0

$ npm run build:client
✓ 111 modules transformed.
dist/assets/index-Crj72kq_.css   27.69 kB
dist/assets/index-BTMkzWTt.js   339.99 kB │ gzip: 112.83 kB
✓ built in 442ms                     exit 0

$ npx tsx .superpowers/sdd/agent-internals-v2/verify/engine.ts
{ "total": 236, "failed": 0, "failedIds": [] }   exit 0
（F-01 修复前：failed=1，failedIds=["L2.quoteOld.autopsyEvicted"]）

$ node .superpowers/sdd/agent-internals-v2/verify/ui.mjs preview
PASS ui.preview.detailModeImmediateBudget
PASS ui.preview.habitPreviousLineOnlyNextGame   同局结算出现「上次承诺」行=null
PASS ui.preview.detailModeRows                  compact=6 detail=14
…
{ "mode": "preview", "total": 79, "failed": 0, "failedIds": [] }   exit 0
（修复前：79 项中 2 红 = F-02 / F-03）

$ npm run test:server        → 14 files / 134 tests passed，exit 0   （未改 server，补充回归）
$ npm run typecheck:server   → tsc -p tsconfig.server.json --noEmit，exit 0
```

探针顺带重新生成了 `logs/preview-*.png`（7 张截图），即本报告附带的最新视觉证据；`logs/repair-ui-preview.log` 为完整 79 项输出。`ui.preview.noConsoleErrors` 中 404/500 是**无 key 回退**时 `/api/*` 的预期资源错误，被客户端静默吞掉；无未捕获异常。

---

## 4. 变更文件（本修复轮，全部 in-scope）

产品代码（3）：

- `src/engine/autopsy.ts`
- `src/ui/hooks/useGame.ts`
- `src/App.tsx`

测试（3）：

- `tests/engine/autopsy.test.ts`（改 1 条旧断言 + 新增 5 条）
- `tests/ui/detailMode.test.tsx`（新增）
- `tests/ui/habit.test.tsx`（新增 App 级 F-02 回归）

验证资产（仅 `.superpowers/…`，见 §5）：

- `.superpowers/sdd/agent-internals-v2/verify/engine.ts`（1 条断言同步 F-01 泛化）
- `.superpowers/sdd/agent-internals-v2/task-11-report.md`（本文件）
- `.superpowers/sdd/agent-internals-v2/logs/repair-{gate-test,gate-typecheck,gate-build,engine,ui-preview,gate-server-test,gate-server-typecheck}.log`
- `.superpowers/sdd/agent-internals-v2/logs/preview-*.png`（7 张，探针重新生成）

**未修改**：`server/`、`shared/`、`scripts/`、`tests/server/`、`package.json`、`package-lock.json`、`vite.config.ts`、`vitest*.config.ts`、`tsconfig*.json`、`docs/`、`README.md`、`.gitignore`、`index.html`。`test:server`/`typecheck:server` 只是补充跑，未改服务端源码。

> `dist/` 由 `build:client` 门禁重新生成（构建产物，非源码改动）；`npm run build:client` 的产物哈希从 `index-CWfNa4yr.js` 变为 `index-BTMkzWTt.js`，属预期。

---

## 5. 对验证探针的唯一改动（透明记录）

`verify/engine.ts` › `L4.writeWithoutAsk.autopsyAdvice` 原断言：三条 assumption 的 `origin.kind === 'tool'`。它编码的是 **F-01 修复前的行为**（按 tools 数组顺序伪造来源）。F-01 泛化明确要求「从未调用任何可产出工具时按 none/phantom 语义给建议，不伪造来源」，而该场景（未 ask 直接写文档）恰好没有调用任何可产出 `req.*` 的工具，所以修复后 `origin` 必然是 `none`。

改动仅放宽这一条（保留 advice 必须含「客户从没说过」的可执行要求）：

```diff
- autopsy.filter(...).every((item) => item.origin.kind === 'tool' && item.advice.includes('客户从没说过'))
+ autopsy.filter(...).every((item) => (item.origin.kind === 'none' || item.origin.kind === 'tool') && item.advice.includes('客户从没说过'))
```

其余 235 条探针断言未改；改动后 236/236 通过。如果 reviewer 认为验证资产不应由实现者改动，可回滚这一行——此时该探针会红 1 项，但产品行为符合 F-01 泛化契约（`origin=none` 且 advice 正确），需由 verifier 更新期望。

---

## 6. 验收映射（按 `claim_task` 契约顺序）

| # | 验收 | 状态 | 证据 |
|---|---|---|---|
| 1 | F-01 修复：L2「工具提供 + 曲线球作废」origin 指向实际成功调用并产出该事实的工具/步骤（read_file 而非 search_docs）；invalidatedFactIds 记录 evictedAtStep=曲线球步号；advice 明确旧数据作废/需重查；补 L2 回归测试 | ✅ | `src/engine/autopsy.ts`；`tests/engine/autopsy.test.ts` › F-01 组；`verify/engine.ts` › `L2.quoteOld.autopsyEvicted` 绿 |
| 2 | F-01 泛化：同 fact 多工具取实际调用且最新；从未调用按 none/phantom，不伪造；initial_slot/memory/phantom 不变；补测试 | ✅ | 同上（多工具 2 条 + never-called 1 条 + memory 1 条 + 失效槽 1 条 + 既有 5 条保持） |
| 3 | F-03：同一次结算切换详细模式立即出现 E12/E9；开/关与新一轮生成正确；补 DOM 测试 | ✅ | `src/ui/hooks/useGame.ts`；`tests/ui/detailMode.test.tsx` 3 条；`ui.preview.detailModeImmediateBudget` 绿 |
| 4 | F-02：刚提交承诺的同一结算不再显示「上次承诺」；下局提醒、存档、结算「是否做到」不受影响；补测试 | ✅ | `src/App.tsx`；`tests/ui/habit.test.tsx` App 级 1 条；`ui.preview.habitPreviousLineOnlyNextGame` / `habitReminderNextGame` 绿 |
| 5 | 现有 325 客户端测试继续通过（仅允许改呈现相关断言）；新增回归测试修复前打红；三闸真实通过 | ✅ | 修复前定向 8 failed；修复后 333/333（55 files）、typecheck 0、build 0（§2/§3） |
| 6 | 未修改 server/shared/scripts/tests/server/package/vite/tsconfig/docs/README/.gitignore；报告 task-11-report.md 写修复位置、测试名、命令输出、未覆盖 | ✅ | §4 清单 + 本文件；`git status` 自查（服务端/配置无本轮改动） |
| 7 | 完成时 update_task 提交 changedPaths/commandsRun/acceptanceResults；不把未跑验证写成通过 | ✅ | `update_task` 附真实命令与日志路径；未跑项见 §7 |

---

## 7. 未覆盖 / 已知边界（不当作已验证）

1. **`verify/ui.mjs dev` 未重跑**：本轮未改 `server/`、`shared/`、`src/llm/`，live LLM 路径与 t4 验证时一致；`test:server` 134/134 已补跑。真实 key 的 live 验收仍无（本机无 key）。
2. **习惯承诺的边缘路径**：提交承诺后若点「重试」重开**同一关**（不经过 App 的 `startLevel`），`habitAtStart` 仍是开局值，下一结算不会把新承诺显示成「上次承诺」。这不违反 F-02 契约（同局不显示、下局从大厅进入正常），但属已知边界，未加 UI 回调改造。
3. **作废建议的 40 字上限**：使用事实/槽标题截断到 10 字 + 固定文案；极长标题会以 `…` 截断（可读，未逐条人工校对所有 5 关）。
4. **视觉/人工项**：0.5 秒可读性盲测、视觉语义抽查、首次 30 秒理解、每关时长，仍按 t4 报告 §13 未做；本轮只跑 1024/1280 截图与计算样式探针。
5. **预存在的 4173 `::1` preview（PID 41204，02:24 启动）**：不是本任务启动，未处置；本任务探针使用 127.0.0.1 并在结束后关闭自己的 preview/Edge（`ui.preview.stopped=true`，9334 已释放）。
6. **`test:client` 的 325→333**：新增 8 条；另改写 1 条既有断言（autopsy「从未调用 → 点名工具」→「origin=none / 没有出处」），这是 F-01 泛化明确要求的行为变化，非放宽。
