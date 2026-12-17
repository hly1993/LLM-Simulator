# t14 修复报告（repair-round-3）：F-04 / F-05 + F-01 回归

- 任务：`t14`（repair · round 3）· 执行者：`game-engineer` · attempt：`1f5ab0d3-4bf2-4431-b59f-bdade48ccae4`
- 日期：2026-12-14（Asia/Shanghai）· 工作目录 `D:\LLM模拟器`
- 依据：任务存储契约（`team.json` t14）——objective = 修 F-04/F-05、恢复被 t11 弱化的 AC-V2-AUT-03、保持 F-01/F-02/F-03 不回退；verify = `test:client` / `typecheck:client` / `build:client`；inScope `src/ tests/ .superpowers/…`
- 结论：**F-04（medium）/ F-05（low）修复；AC-V2-AUT-03 断言恢复；F-01/F-02/F-03 无回退；t12 的独立探针 `engine.ts` 244/244（exit 0，本轮未改探针）；客户端 55 files / 337 tests 全绿；三条客户端门禁 0 退出码；server 未改（134/134 仍绿，补充跑）。**

> **口径说明**：自动派单 prompt 的 objective 仍写 F-01/F-02/F-03（t11 已修完、t12 已确认），但其 acceptance #2 要求 `verify/engine.ts` 通过；t12 报告新增 F-04/F-05 并明确**不接受**放宽探针。任务存储契约（`team.json` §t14）与此一致：objective 写的就是 F-04/F-05 + 恢复 AC-V2-AUT-03。因此本轮实质工作 = 修 F-04/F-05，未重复改动 F-01/F-02/F-03 实现，只做回归。

---

## 1. F-04（medium，验收级）：从未调用工具的事实被错误归为 `origin=none`

**问题**：t11 修 F-01 时把「事实可由某工具产出但从未成功调用」退化为 `origin=none` +「没有出处」，并改写了 AC-V2-AUT-03 测试。t12 依据规格 §11.5 / AC-V2-AUT-03 判定越权：此时 origin 仍应指向**能产出该事实的工具（step 0）**，advice 必须点名工具。

**修复**（`src/engine/autopsy.ts`）：

- 新增 `producibleTool(state, factId)`：按 `level.tools` 顺序找第一条规则结果声明该事实的工具。
- `originOf` 顺序恢复为：`initial_slot` → **实际成功产出调用**（`latestProducingCall`，取最新）→ **可产出工具 fallback `{kind:'tool', tool, step:0}`** → `memory` → `none`。
- 恢复 `everCalledTool` 与 advice 分支：
  - 从未成功调用 → `「检索知识库」能查到它，你一次都没调。`（`TOOL_LABELS` 点名工具）；
  - 工具调用过但该次没有产出（fallback step0）→ `「X」能查到它，但这次没有成功拿到：换个参数/问题再查一次。`；
  - 真实产出过（step>0）但已不在窗口 → 原有的「给过这条依据…重新调一次」。
- 假设类违规（L4 未问就写）仍先给 assumption 建议「这条约束客户从没说过」，同时 `origin={tool:'ask_user',step:0}`。
- 恢复被 t11 改写的断言：`tests/engine/autopsy.test.ts` › `origin=tool：事实可由工具提供但从未调用 → 点名工具（AC-V2-AUT-03）`。

## 2. F-05（low）：同一工具多条规则共用回显标题时误认调用步号

**问题**：原判定「某次调用是否产出该事实」按 `result.title === record.resultTitle`。L4 `ask_user` 三条规则回显标题都叫「周工回答」：只问过「时间」（step1）时，`req.limit3` / `req.internal` 被误记为第 1 步真实调用。

**修复**：

1. **精确 provenance（新记录）**：`ToolCallRecord` 增加可选 `factIds?: FactId[]`；`src/engine/actions/tool.ts` 成功调用时写入 `selectRule(...).factIds`（失败写空数组）；`copyState` 深复制；`storage/save.ts` 允许并校验可选字段（老档缺省合法）。`callProducedFact` 优先用 `record.factIds` 判断该次调用是否真的回显了事实。
2. **args 精确匹配（老存档 / 无 factIds）**：新增 `ruleArgsMatch(when, args)`，用 `toolLog.args` 与规则参数 `paramEquals` / `textIncludes` 精确匹配；`testsGreen`/`flag` 这类无法从 args 复原的世界条件**一律不归因**（宁缺毋滥，不伪造 step）。无法精确匹配时回退到可产出工具 step0。
3. 回归测试：
   - `tests/engine/autopsy.test.ts` › `F-05：同一工具多条规则共用回显标题时按实际 args 归因` › `只问过「时间」时…origin 仍是 ask_user step0`；
   - 同组 `L4 未问就写：assumption origin=ask_user step0，advice=客户从没说过`；
   - 同组 `老存档（无 factIds）仍按 args 精确匹配真实调用，不误报 step`（L2 read template step1，evictedAtStep=3）；
   - `tests/engine/actions-tool.test.ts` 断言 read_file 成功记录 `factIds=['f.file','f.transient']`；
   - `tests/storage/save.test.ts` 断言 `toolLog.factIds` 存档往返 + 老档缺省字段仍合法。

## 3. F-01 / F-02 / F-03 回归（实现未改）

- F-01：L2 `read template.md(1) → notes(2) → template-v2(3)` 引用旧模板行 → `origin={tool:'read_file',step:1}`、`evictedAtStep=3`、advice 含「作废」「重新」；多工具取实际最新（`search_docs step2` / `read_file step2`）；initial_slot 失效槽给作废建议；phantom 仍 `none`+「没有出处」；淘汰仍「挤出窗口」。
- F-02/F-03：t11 实现未动；t12 更新后的 UI 探针 84/84 通过（含 `habitPreviousLineNextSettlement`、detailMode 开/关/复开）。

---

## 4. 独立复现（不只跑实现者测试）

### 4.1 t12 独立探针（修复前红 → 修复后绿；本轮未改探针）

```text
$ npx tsx .superpowers/sdd/agent-internals-v2/verify/engine.ts
# 修复前
FAIL L4.writeWithoutAsk.autopsyAdvice        （assumption origin=none，期望 ask_user step0）
FAIL A3.neverCalled.originTool               （origin=none，期望 search_docs step0）
FAIL A3.neverCalled.adviceNamesTool          （缺「检索知识库」「一次都没调」）
FAIL A3.sameToolTitle.noFalseCallStep        （limit3/internal 误记 ask_user step1，期望 step0）
{ "total": 244, "failed": 4 }   exit 1

# 修复后（同一探针，mtime 仍为 t12 的 2026-12-14 10:22:38）
{ "total": 244, "failed": 0, "failedIds": [] }   exit 0
```

### 4.2 新回归测试「修复前能打红」的可复现证据

为验证新增断言确实覆盖缺陷，临时把 `callProducedFact` 退回 t11 的标题启发式、并移除 producible fallback（即修复前行为），定向运行 `tests/engine/autopsy.test.ts`：

```text
× origin=tool：事实可由工具提供但从未调用 → 点名工具（AC-V2-AUT-03）
    expected { kind: 'none' } to deeply equal { kind: 'tool', … }
× F-05：只问过「时间」时…不误记第 1 步
    expected ask_user step1 to equal step0
× F-05：L4 未问就写…origin=ask_user step0
    expected { kind: 'none' } to deeply equal { kind: 'tool', … }
Tests 3 failed | 10 passed
```

随后已还原为修复后实现（当前代码即通过版本），未把变异留在工作树。

---

## 5. 门禁与日志（本机真实执行）

```text
$ npm run test:client
Test Files  55 passed (55)
     Tests  337 passed (337)          # t11 333 → +F-05/L4/no-ask/老存档/存档往返 4 条
exit 0                                  # logs/t14-gate-test.log

$ npm run typecheck:client
> tsc -p tsconfig.json --noEmit        （无输出）exit 0   # logs/t14-gate-typecheck.log

$ npm run build:client
✓ 111 modules transformed.
dist/assets/index-Crj72kq_.css   27.69 kB
dist/assets/index-B2muCMUC.js   340.85 kB │ gzip: 113.11 kB
✓ built in 749ms                       exit 0            # logs/t14-gate-build.log

$ npx tsx .superpowers/sdd/agent-internals-v2/verify/engine.ts
{ "total": 244, "failed": 0, "failedIds": [] }   exit 0   # logs/t14-engine.log

$ node .superpowers/sdd/agent-internals-v2/verify/ui.mjs preview
{ "mode": "preview", "total": 84, "failed": 0 }  exit 0   # logs/t14-ui-preview.log

$ npm run test:server       → 14 files / 134 tests passed，exit 0   （补充回归，未改 server）
$ npm run typecheck:server  → exit 0
```

探针重新生成 `logs/preview-*.png`（7 张）；`ui.preview.noConsoleErrors` 中 404/500 是无 key 回退时 `/api/*` 的预期资源错误，无未捕获异常。本任务启动的 preview/Edge 已关闭（9334 closed；4173 上 PID 41204 的 `::1` preview 为 02:24 预存在进程，非本任务，未处置）。

---

## 6. 变更文件（全部 in-scope）

产品代码（5）：

- `src/engine/autopsy.ts`（F-04 fallback + F-05 factIds/args 精确归因 + advice）
- `src/engine/types.ts`（`ToolCallRecord.factIds?`）
- `src/engine/actions/tool.ts`（记录调用回显事实）
- `src/engine/actions/shared.ts`（copyState 复制 factIds）
- `src/storage/save.ts`（可选字段校验，老档兼容）

测试（3）：

- `tests/engine/autopsy.test.ts`（恢复 AC-V2-AUT-03；F-05 同标题；L4 未问就写；老存档 args；memory 用非工具事实）
- `tests/engine/actions-tool.test.ts`（factIds 断言）
- `tests/storage/save.test.ts`（factIds 往返 + 老档缺省）

`.superpowers/…`：`task-14-report.md`（本文件）、`logs/t14-{gate-test,gate-typecheck,gate-build,engine,ui-preview,gate-server-test,gate-server-typecheck}.log`、`logs/preview-*.png`（7 张）。

**未修改**：`server/`、`shared/`、`scripts/`、`tests/server/`、`package*.json`、`vite.config.ts`、`vitest*.config.ts`、`tsconfig*.json`、`docs/`、`README.md`、`.gitignore`、`index.html`、`verify/engine.ts`、`verify/ui.mjs`。`dist/` 是 build 门禁产物（哈希 `index-B2muCMUC.js`，预期变化）。

---

## 7. 验收映射（按任务存储契约 6 条顺序）

| # | 验收 | 状态 | 证据 |
|---|---|---|---|
| 1 | F-04：从未成功调用 → `origin={kind:'tool',tool,step:0}`、advice 点名「「<工具>」能查到它，你一次都没调」，不得退化 none；L1 未检索说 5%、L4 未问就写实测 | ✅ | 代码 `producibleTool` + advice never-called；`tests/engine/autopsy.test.ts` AC 测试 + `L4 未问就写`；探针 `A3.neverCalled.originTool` / `A3.neverCalled.adviceNamesTool` / `L4.writeWithoutAsk.autopsyAdvice` 全绿 |
| 2 | F-01 不回退：真实成功调用产出 → origin 真实调用（多工具/多次取最新）、step 正确；曲线球作废仍记 evictedAtStep+作废建议；优先真实调用，只有从未调用才回退 tool step0 | ✅ | 探针 `L2.quoteOld.autopsyEvicted`、`A3.multiTool.latestCalled`、`A3.slotInvalidated.originAndLoss`；产品测试 F-01 组；originOf 顺序即「真实调用 → 可产出 fallback」 |
| 3 | F-05：同工具多规则共用 result.title 时用 `toolLog.args` 与规则参数精确匹配，step 不误报（L4 只问时间不把 limit3/internal 记 step1）；无法精确匹配不得伪造 step | ✅ | `ruleArgsMatch(paramEquals/textIncludes)` + 世界条件不归因；新记录用更精确的调用 `factIds`；测试 F-05 同标题、L4 未问就写、老存档 args；探针 `A3.sameToolTitle.noFalseCallStep` 绿 |
| 4 | 恢复 tests/engine/autopsy.test.ts 被 t11 从 tool 改为 none 的 AC 断言；新增 never-called/同工具多规则/L2 真实调用/phantom·initial_slot 回归，且修复前能打红 | ✅ | AC 断言已恢复并通过；新增 4 条回归（F-05、L4 未问就写、老存档 args、save factIds）；§4.1 探针 4 红→绿、§4.2 变异回退后新测试 3 红（随后还原） |
| 5 | 现有 333 客户端测试继续通过（呈现可改、行为不放宽）；三条客户端门禁真实通过 | ✅ | `test:client` 55 files / **337 tests**（333 + 4 新增；AC 断言是恢复而非放宽）；`typecheck:client` 0；`build:client` 0 |
| 6 | 未改 server/shared/scripts/tests/server/package/vite/tsconfig/docs/README/.gitignore；报告写 F-04/F-05 位置、测试名、恢复断言、命令输出、未覆盖 | ✅ | §6 清单 + 本文件 §1/§2/§5/§8；`test:server` 134/134、`typecheck:server` 0 为补充验证 |

---

## 8. 未覆盖 / 已知边界（不当作已验证）

1. `verify/ui.mjs dev` 未重跑（本轮未改 `src/llm`/`server`/`shared`；`test:server` 134/134 已补跑）；真实 key live 仍无。
2. `ToolCallRecord.factIds` 为**可选**：老存档重放走 args 精确匹配；若老档的调用涉及 `testsGreen`/`flag` 规则（无法从 args 复原），本次实现**不做归因**，回退到可产出工具 step0（宁可不给 step，不伪造），符合验收 #3 的「无法精确匹配不得伪造 step」。
3. 人工视觉/时长/0.5 秒可读性等 t4 §13 项仍未做；只跑探针截图与计算样式。
4. 已知边缘（t11 披露、t12 判 low）：提交承诺后直接点「重试」重开同一关时，下一结算不显示「上次承诺」；正常「回大厅→再进」路径通过。
5. t14 自动派单 prompt 的 objective 文本（F-01/F-02/F-03）与存储契约（F-04/F-05）存在时间差；本轮以存储契约 acceptance 为准（它与 t12 报告一致），未重复改动已验收的 F-01/F-02/F-03 实现。
