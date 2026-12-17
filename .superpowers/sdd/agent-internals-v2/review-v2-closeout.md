# T25 审阅报告：v2 残余收口（t23）与验证结论（t24）

> 审阅者：`reviewer` · 任务：`t25`（review round 1）· 被审对象：`t23` 提交 **d7ff871**（HEAD，origin/main），验证报告 `t24`（verifier）
> 基线：`review-final-client.md`（t18）、`review-task-3-round2.md`（t20）、`verification-v2-closeout.md`（t24）
> **verdict = pass**：8/8 findings 全部关闭；无 blocker/high/medium；2 条 low 残余（F-25-01 reveal 阶段「点击任意处跳过」失效、F-25-02 撤回回合 objective 行仍无 sourceEventId）。t26 integration 可继续。

---

## 0. 字节绑定与范围

| 项 | 值 |
|---|---|
| HEAD | `d7ff8710bfbfef95d92f826d19081389e55e7c6d`（`fix(v2): close out residual findings…`），与 `origin/main` 一致，工作树 **clean** |
| 被审提交范围 | `b22abc8..d7ff871` **14 文件**：5 个产品文件（`server/http.ts`、`server/index.ts`、`src/engine/effect.ts`、`src/styles/components.css`、`src/ui/hooks/useKeyboard.ts`）+ 7 个测试修改 + 2 个新增测试（`tests/server/internalError.test.ts`、`tests/server/log.test.ts`）；**243 insertions / 8 deletions** |
| 产品面（211 文件：src/server/shared/tests/scripts/deploy/public + 根配置/README） | `.superpowers/sdd/agent-internals-v2/review-t25-product.sha256`（与 t24 的 211 文件同集合、按路径排序） |
| 产品面聚合哈希（本报告口径：按路径排序的 `sha256␠␠path` 清单字节） | `0a7ac0c5f6eea66714c8af368ca27caf00e115a274969af1dabaa0deedd91560` |
| t24 逐文件清单复核 | `verification-v2-closeout-product.sha256` 的 **211 文件对当前字节 0 缺失 / 0 变化**；t24 报告的聚合值 `a70e4c9c…` 未在其报告中给出可复算口径，我按逐文件清单与自有口径绑定（见 O6） |
| 产品稳定性 | 审阅 14:04–14:11 期间产品 0 变化；`git status` clean |
| 未改范围 | `git diff --name-only b22abc8..d7ff871` 中 **0** 条命中 `shared/deploy/public/src/levels/package*/vite/vitest/tsconfig*/README/index.html`；无新依赖；public/intro 视频未变 |

---

## 1. 8 条 findings 逐条判定

| # | 原 finding | 判定 | 独立证据 |
|---|---|---|---|
| F-18-01 | reveal 阶段透明开场层拦截主界面点击 | **关闭**（low 残余见 F-25-01） | `components.css` 新增 `.intro--reveal{pointer-events:none}` + `.intro__skip{pointer-events:auto}`；真实 Edge：`pointerEvents=none`、`hitTag=BUTTON`、`hitInsideIntro=false`，点击「进入运行时」后 `game+concept=true`、intro 卸载后仍在游戏屏；临时副本删该规则后同一探针 **FAIL**（`pointerEvents=auto/hitInsideIntro=true`）；SKIP/Esc/早期点击任意处 5/5 PASS |
| F-09 | `<summary>`/ARIA 交互角色被全局键盘拦截 | **关闭** | `useKeyboard.ts` 选择器新增 `summary` + `link/checkbox/switch/radio/menuitem/option/slider/spinbutton/combobox/treeitem`；真实 Edge keyboard **8/8**，`kb.enterTogglesDetailsSummary summaryBefore=false→true`；临时副本删 `summary` 后 keyboard 测试 **1 failed** |
| F-10 | 效果窗 objective 行缺 sourceEventId | **关闭**（撤回回合残余见 F-25-02） | `effect.ts` 用本回合 `action_applied/claim_emitted/resource_changed` 作 objective 行源事件；t24 独立探针 23/23，`objective:L1-O3` source=`evt-1-1` 且该事件 step 相同；`effect.test`/`effectWindow.test` 断言；临时副本删该行后 **2 failed**；EffectWindow 详细模式渲染 `delta-source-objective:*` |
| F-01 | factId 白名单缺可判别测试 | **关闭** | 新增 validator 差分 + 端点差分（同一文本：`['format.template']` 保留，`['format.template','not.provided']` 整条丢弃）；临时副本删 `validate.ts` 白名单行 → **2 failed**（schema + suggestReply），恢复后绿 |
| F-02 | 成功响应 `.strict()` 未被契约测试覆盖 | **关闭** | `contract.test.ts` 新增 simulate/suggest **成功分支** extra 字段拒绝；临时副本移除全部 `.strict()` → **1 failed**（contract），恢复后绿 |
| F-03 | 内部异常无 500 兜底，可能退出进程 | **关闭** | `http.ts` 在 `fetchApp` route 调用与 `handle` 外层各加 try/catch → 500 `{ok:false,code:'internal_error',message:'服务内部错误。'}`；独立探针：抛错 provider 含 `sk-secret/PROMPT/<data>/STACK` → 500 固定信封、health 仍 200、响应/日志无秘密/堆栈；**正常错误不被吞**：400/404/405/413/501/fallback 200/health 200 全 PASS（9/9）；临时副本恢复 b22abc8 的无 catch http.ts → internalError 测试 **1 failed（超时/unhandled，10015ms）** |
| F-05 | 日志脱敏无直接测试 | **关闭** | 新增 `log.test.ts`（白名单、sessionPrefix 截 8、级别过滤、单行/换行转义）；临时副本放开 `redactFields` → **2 failed**；独立探针 F-05 5/5 |
| F-06 | 启动日志 mode 用原始 key 判断 | **关闭** | `http.startupMode` 基于 `hasKey`，`server/index.ts` 改用它；`http.test` 断言占位符 `fallback`、真实 key `live`、health 一致；临时副本改回原始判断 → **1 failed** |

---

## 2. 重点回归（task 要求）

| 检查 | 结果 | 证据 |
|---|---|---|
| reveal 阶段标题按钮可点、不破坏交互 | **PASS** | 真实 Edge：点击「进入运行时」→ game+concept；见 §1 F-18-01 |
| reveal 阶段跳过 | **部分**：SKIP 按钮与 Esc 正常；**空白处点击不再跳过** | `t25-reveal-skip-probe` 5/5：早期（2.5s）点击任意处跳过 PASS；reveal 空白点击后 intro 仍在（预期，让位主界面）；SKIP `pointerEvents=auto` 且命中/点击后 intro 卸载、marker=1；Esc 同样 PASS |
| summary 键盘（Enter/Space） | **PASS** | 真实 Edge 8/8（summary false→true）；单测 keyDown 未被 preventDefault |
| objective 源事件 | **PASS（正常回合）** | t24 探针 23/23；源事件 step == after.step；detail section 全部 objective 行 evt-；**撤回回合仍缺**（F-25-02） |
| F-03 500 兜底 + 正常 4xx | **PASS** | `review-t25-f03-normal.log`：malformed 400 / unknown 404 / wrong method 405 / 40KB 413 / debrief 501 / fallback 200 / health 200；抛错 provider → 500 internal_error，随后 health 200 |
| 测试 diff 无删除/弱化 | **PASS** | `git diff b22abc8..d7ff871 -- tests` 唯一删除行是 `tests/server/http.test.ts` 单行 import 改写为多行（等价）；无断言/用例删除 |
| 无回归 / 无范围蔓延 | **PASS** | 14 文件均 t23 声明；`shared/deploy/public/levels/package/vite/tsconfig/docs/README` 0 diff；无新依赖；public 视频未变 |
| 旧探针 OUTDATED | 接受（captain 口径） | `verify/engine.ts`/`verify/ui.mjs` 仍为 5 关口径，t24 已标记；本轮以 424+141 全量 + 真实浏览器/独立探针为准，不作阻断 |

---

## 3. 独立门禁与探针（本机真实执行）

| 命令 | 退出码 | 结果 | 日志 |
|---|---|---|---|
| `npm test` | **0** | client **65 files / 424 tests** + server **16 files / 141 tests**（与 t23/t24 一致） | `logs/review-t25-gate-test.log` |
| `npm run typecheck` | **0** | client + server 无输出 | `logs/review-t25-gate-typecheck.log` |
| `npm run build` | **0** | `index-BknEZ2y_.js 379.34 kB`、`index-BvgeRfGM.css 69.73 kB`（与 t23/t24 一致） | `logs/review-t25-gate-build.log` |
| dist 敏感串扫描 | 0 命中 | `sk-[A-Za-z0-9]{8,}` / `api.deepseek.com` / `LLM_API_KEY` | 本报告 §3 |
| `verify/t24-closeout.ts` | **0** | **23/23**（F-03 fetchApp+HTTP、F-05、F-06、F-10） | `logs/review-t25-closeout-probe.log` |
| 真实 Edge keyboard（`t6-keyboard-cdp.mjs`） | **0** | **8/8**（含 summary） | `logs/review-t25-keyboard-cdp.log` |
| 真实 Edge reveal（`t18-reveal-hit-probe.mjs`） | **0** | reveal.clickThrough PASS | `logs/review-t25-reveal.log` |
| 自建 skip 语义探针（`t25-reveal-skip-probe.mjs`） | **0** | 5/5（早期点击跳过、reveal 空白不跳过、SKIP 可点/生效、Esc 生效） | `logs/review-t25-reveal-skip.log` |
| 自建 F-03 正常错误探针（`t25-f03-normal-errors.ts`） | **0** | 9/9（400/404/405/413/501/200/health + 500 internal_error + health alive） | `logs/review-t25-f03-normal.log` |
| 自建 F-10 撤回探针（`t25-undo-f10-probe.ts`） | 0（输出证据） | 撤回回合 objective 行（含 O3 达成→未达成）**均无 sourceEventId** | `logs/review-t25-f10-undo.log` |

### 临时副本变异（`%TEMP%\t25-mut`，从 d7ff871 干净树复制；仓库未改）

| 变异 | 结果 |
|---|---|
| M25-F01 删除 factId 白名单 | **KILLED**：schema + suggestReply 2 failed |
| M25-F02 移除全部 `.strict()` | **KILLED**：contract 1 failed |
| M25-F03 恢复 b22abc8 无 catch 的 `server/http.ts` | **KILLED**：internalError 测试 1 failed（超时/unhandled） |
| M25-F05 `redactFields` 放开字段 | **KILLED**：log 测试 2 failed |
| M25-F06 `startupMode` 改回原始 key 判断 | **KILLED**：http 测试 1 failed |
| M25-F09 选择器删 `summary` | **KILLED**：keyboard 测试 1 failed |
| M25-F10 删除 objective 行 `sourceEventId` | **KILLED**：effect + effectWindow 2 failed |
| M25-F18 删除 `.intro--reveal{pointer-events:none}` + 临时副本 build | **KILLED**：真实 Edge reveal 探针 FAIL（pointerEvents=auto / hitInsideIntro=true） |

日志：`logs/review-t25-mutations.log`、`logs/review-t25-mutation-f18.log`；每次变异后恢复，临时副本恢复后定向测试全绿。

---

## 4. 针对重点的额外判断

### 4.1 F-03：兜底是否吞掉正常错误？

- `fetchApp` 的 try 仅包 `route(...)` 调用；正常 400/404/405/413/501 都是 `RouteResult` 返回，不抛异常，业务层测试与独立探针均保持原码。
- 内部异常 → 500 固定信封；`handle` 外层再兜底响应写阶段异常；真实 HTTP 下服务继续监听，health 200。
- 未发现把 4xx 转成 500、或在 500 中泄漏 `boom/sk-secret/PROMPT/<data>/STACK` 的路径。
- 观察 O2：`internalError.test` 只注入 provider 抛错，`fetchApp` 已捕获，实际未单独触发 `handle` 外层 catch；因此「只删一层 catch」的变异不一定变红（我删**两层**/恢复旧版可红）。行为正确，属测试粒度观察。

### 4.2 F-18-01：是否只在 reveal 取消 pointer-events？

- CSS 只在 `.intro--reveal` 上设 `none`；dock/boot/typing 等阶段保持 `auto`，早期点击任意处跳过仍 PASS。
- reveal 阶段 SKIP 单独 `auto`，点击/`Esc` 均能跳过；空白处点击现在落到主界面（F-18-01 的目的），因此**「点击任意处跳过」在最后 3s 不再成立**（见 F-25-01）。
- 其他交互（Tab/键盘、标题按钮）不受影响。

### 4.3 F-09：是否只放行原生交互目标？

- 选择器为明确的交互元素/ARIA 交互角色白名单（button/a/input/textarea/select/summary/dialog + role button/tab/link/checkbox/switch/radio/menuitem/option/slider/spinbutton/combobox/treeitem/dialog/contenteditable），未使用「除 body 外全部放行」的宽口径；全局快捷键在输入框/按钮/页签/summary 上让位，非交互区域保持原行为。可接受。

### 4.4 F-10：事件口径是否自洽？

- 正常回合：objective 行 `sourceEventId` 来自本回合 `action_applied/claim_emitted/resource_changed` 之一，且 step 与 after.step 相同；raw 保留 before/after；EffectWindow 详细模式显示源 id。口径自洽（源是**回合因事件**，不是 objective 专用事件；t23 已声明）。
- 撤回回合：`undo` 后 events 变短，`newEventsOf` 取不到新事件；objective 变化行（如 L1-O3 达成→未达成）无 `sourceEventId`，UI 显示「源：—」（F-25-02）。
- 另：详细模式下未变化的 objective 行也共享同一个回合源 id；属「回合级追溯」而非「目标级因果」，t23 报告已声明，不另列 finding。

---

## 5. Findings（均 low，不阻断 pass）

### F-25-01（low）reveal 阶段「点击任意处跳过」失效，提示文案仍显示

- **problem**：F-18-01 让 `.intro--reveal` `pointer-events:none` 后，20–23s 点击空白处不再结束开场（点击落到主界面），但 `.intro__hint` 仍显示「ESC / 点击任意处跳过」；SKIP 按钮与 Esc 正常。真实探针：早期 2.5s 点击任意处跳过 PASS；reveal 空白点击后 intro 仍在；SKIP/`Esc` 均 PASS。
- **requiredFix**：reveal 阶段隐藏/改写该提示（如只显示「ESC / SKIP」），或在 reveal 保留一个不拦截主界面的「点击跳过」层；若接受该 trade-off，在 t17/t23 文档与验收口径中明确「reveal 阶段仅 SKIP/Esc 跳过」。
- **file**：`src/styles/components.css:4020`（`.intro--reveal`）、`src/ui/components/IntroSequence.tsx:270`（hint 文案）

### F-25-02（low）撤回回合的 objective 行仍无 sourceEventId

- **problem**：F-10 的实现依赖 `newEvents`，而撤回后 `after.events` 是快照前缀 + `undo_applied`，`newEventsOf` 返回空；撤回导致的 objective 变化（探针 L1-O3 达成→未达成）在 detail/EffectWindow 显示「源：—」，与「详细模式每行可追溯」的报告表述不一致。
- **requiredFix**：撤回回合用 `undo_applied` 事件（或 `undo` 参数合成 id）作为 objective 行源事件；补一条 effect/EffectWindow 撤回用例；或由规格明确「撤回行无需 sourceEventId」并在报告更正。
- **file**：`src/engine/effect.ts:199-230`；`src/engine/effect.ts:112-117`（newEventsOf）

---

## 6. 观察项（非 finding）

- **O1** t24 报告称 8/8 PASS、旧探针 OUTDATED，与本轮独立结果一致；旧 `verify/engine.ts`/`verify/ui.mjs` 的内容漂移未修，建议后续更新或标历史（不在 t23 范围）。
- **O2** `internalError.test` 未隔离 `handle` 外层 catch（见 §4.1）；只删一层 catch 的变异可能存活，删两层/旧版可红。行为已由独立探针覆盖。
- **O3** `newEventsOf` 依赖 events 前缀语义；事件数达到 `EVENT_LIMIT` 或撤回时退化（F-10 撤回即一例）。正常关卡步数下未触发。
- **O4** F-09 新增的 ARIA 角色白名单无 UI 用例（当前 UI 主要用原生 button/summary），属前瞻性防御；不影响行为。
- **O5** F-10 详细模式下未变化 objective 行共享回合源 id；口径为「回合级可追溯」，t23 已声明。
- **O6** t24 报告的聚合产品哈希 `a70e4c9c…` 未能用其 211 文件清单按常见口径复算（清单文件 SHA=6785d155…，排序 LF=0a7ac0c5…）；但逐文件清单对当前字节 **0 diff**，门禁数字（424/141、build 资产哈希）与 t24 完全一致。建议后续报告写清聚合方法；本轮以逐文件清单 + 我的 `0a7ac0c5…` 绑定。
- **O7** `.env` 为本地部署遗留（ignored，未输出内容）；不属于产品面。

---

## 7. 逐条验收（t25 契约）

| # | 验收 | 状态 | 证据 |
|---|---|---|---|
| 1 | 8 条 findings 逐条判定关闭/未关闭（file/line） | **passed** | §1 全部关闭；F-25-01/F-25-02 为 low 残余 |
| 2 | 重点回归：reveal 跳过/按钮、summary 键盘、objective 源事件、F-03 500 与正常 4xx | **passed** | §2、§3：reveal 点击/ SKIP/Esc、keyboard 8/8、t24 探针 23/23、F-03 9/9 |
| 3 | 测试 diff 无删除/弱化旧断言；无新依赖；未改 deploy/public/shared 契约 | **passed** | 14 文件，243+/8−；唯一删除行为 import 改写；package/shared/deploy/public 0 diff |
| 4 | 全量门禁与 t24 报告证据一致 | **passed** | npm test 424+141、typecheck 0、build 同资产哈希；t24 探针 23/23；逐文件清单 0 diff（O6 聚合口径说明） |
| 5 | 给出 verdict 与 findings | **passed** | verdict=pass；2 条 low |
| 6 | 报告写入 `review-v2-closeout.md` | **passed** | 本报告 + `review-t25-product.sha256` + 探针/日志 |

**verdict = pass**（0 blocker / 0 high / 0 medium；2 low）。t26 integration 可继续；F-25-01/F-25-02 建议在 t26 前顺手修或记录为 v2.1。

---

## 8. 未覆盖（如实声明）

1. 真实 DeepSeek key 的 live 验收（无 key；F-03 用注入抛错 provider，不触网）。
2. F-03 只对 `/api/simulate-user` 注入抛错；suggest 共用同一 fetchApp catch，未单独注入（同路径）。
3. Safari/Firefox、真实 OS 辅助功能、云部署/子路径、真实视频分支未验证。
4. 旧 5 关探针（engine/ui）内容漂移未更新；本轮以当前 6 关全量测试与真实浏览器/独立探针为准。
5. 沙盒 seed 穷举、L2–L6 逐关截图仍为既有未覆盖项。

---

## 9. 证据索引

| 资产 | 说明 |
|---|---|
| `logs/review-t25-gate-test.log` / `typecheck.log` / `build.log` | 424+141 / 0 / 0 |
| `logs/review-t25-closeout-probe.log` | t24 独立探针 23/23 |
| `logs/review-t25-keyboard-cdp.log` | 真实 Edge keyboard 8/8（summary） |
| `logs/review-t25-reveal.log` | 真实 Edge reveal 点击穿透 PASS |
| `logs/review-t25-reveal-skip.log` | 自建 skip 语义 5/5 |
| `logs/review-t25-f03-normal.log` | F-03 正常错误 9/9 + 500 兜底 |
| `logs/review-t25-f10-undo.log` | 撤回 objective 行无 source（F-25-02） |
| `logs/review-t25-mutations.log` / `review-t25-mutation-f18.log` | 临时副本变异 7+1 全 KILLED |
| `verify/t24-closeout.ts` / `t25-reveal-skip-probe.mjs` / `t25-f03-normal-errors.ts` / `t25-undo-f10-probe.ts` | 独立探针（只读运行） |
| `review-t25-product.sha256` | 211 文件产品面清单（当前字节 0 diff） |
