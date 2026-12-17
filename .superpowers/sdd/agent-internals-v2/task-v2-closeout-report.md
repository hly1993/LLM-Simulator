# v2 残余问题收口报告（t23）

- 任务：`t23`（implementation · round 1）· 执行者：`game-engineer` · attempt：`51c5bde0-1972-4371-8ae5-c83dcb324758`
- 日期：2026-12-14（Asia/Shanghai）· 工作目录 `D:\LLM模拟器`
- 结论：**F-18-01 / F-09 / F-10 / F-01 / F-02 / F-03 / F-05 / F-06 全部关闭；每项有可判别测试/浏览器证据或变异红证据。全量 `npm test`（client 65 files / 424 tests + server 16 files / 141 tests）、`npm run typecheck`、`npm run build` 全绿；未改 6 关/L6、视频、云端子路径、deploy/public/shared 契约形状。**

---

## 1. 客户端

### F-18-01（t18）：reveal 阶段透明开场层拦截按钮点击

**修复**：`src/styles/components.css`
```css
.intro--reveal { background: transparent; pointer-events: none; }
.intro--reveal .intro__skip { pointer-events: auto; }
```
20–23s 主界面可见后，透明层不再命中鼠标；SKIP 仍可点击；Esc/键盘不受影响。同时更正 `task-17-report.md` 中「主界面一直在背后可交互」的错误描述。

**证据**：
- 修复前 `logs/review-t18-reveal.log`：`introPointerEvents:"auto"`、`hitTag:DIV`、`hitInsideIntro:true`，点击只结束开场。
- 修复后 `logs/t23-reveal.log`（`verify/t18-reveal-hit-probe.mjs`）：
  `introPointerEvents:"none"`、`hitTag:"BUTTON"`、`hitInsideIntro:false`；真实鼠标点击后 `game:true / concept:true`；intro 卸载后仍在游戏屏。`PASS reveal.clickThrough`，exit 0。

### F-09（t20 low）：`<summary>` / ARIA 交互角色未排除

**修复**：`src/ui/hooks/useKeyboard.ts` 的 `isInteractiveTarget` 选择器新增：
`summary`、`[role=link]`、`[role=checkbox]`、`[role=switch]`、`[role=radio]`、`[role=menuitem]`、`[role=option]`、`[role=slider]`、`[role=spinbutton]`、`[role=combobox]`、`[role=treeitem]`（原有 button/a/input/textarea/select/dialog/role button/tab/dialog/contenteditable 保持）。

**证据**：
- `tests/ui/keyboard.test.tsx` 新增：schema `<summary>` 的 Enter/Space `fireEvent.keyDown` 返回 true（未被 preventDefault），并走真实 `userEvent.keyboard`。
- 真实 headless Edge `verify/t6-keyboard-cdp.mjs` **8/8 PASS**，含 `kb.enterTogglesDetailsSummary {"summaryBefore":false,"summaryAfter":true}`；修复前 t20 探针为 `PROBE_SUMMARY_ENTER_NOT_PREVENTED=false OPEN=false`（`logs/review-t20-summary-probe.log`）。

### F-10（t20 low）：objective 行缺 sourceEventId

**修复**：`src/engine/effect.ts` 为 objective 行补 `sourceEventId`。口径：目标变化没有独立事件，复用**本回合最早出现的 `action_applied` / `claim_emitted` / `resource_changed`** 作为源事件（同一 step，可追溯）；raw 仍记录 before/after。EffectWindow 已有详细模式源事件渲染，沿用。

**证据**：
- `tests/engine/effect.test.ts`：`objective:O1` 变化行 `sourceEventId` 已定义。
- `tests/ui/effectWindow.test.tsx`：详细模式渲染 `delta-source-objective:O1`，内容含 `evt-`。
- 未改 spec；口径写入本报告 §1 F-10。

---

## 2. 服务端

### F-01（t5 medium）：factIds ⊆ groundedFacts 白名单缺可判别测试

**代码**：现有 `server/validate.ts` 白名单逻辑正确（`factIds.some(id => !labelsById.has(id)) → 整条丢弃`）；本次补测试，不改实现。
**测试**：
- `tests/server/schema.test.ts`：同一文本、`factIds:['format.template','not.provided']` → 整条丢弃，只保留合法条目；结果 JSON 不含 `not.provided`。
- `tests/server/suggestReply.test.ts`：真实 `/api/suggest-reply` 注入混合建议 → 响应只含合法 id，不含未提供 id。
**红证据**：临时副本删除白名单行 → `logs/t23-mutation-f01.log` 两条新测试 FAIL（`expected ['s1','s2'] ...`）；恢复后绿。

### F-02（t5 low）：成功响应 `.strict()` 未被契约测试覆盖

**代码**：`shared/api.ts` 已有 `.strict()`；不改契约。
**测试**：`tests/server/contract.test.ts` 的 strict 用例新增 `simulateUserSuccess + extra`、`suggestReplySuccess + extra` 均 `safeParse=false`。
**红证据**：临时副本移除全部 `.strict()`（26 处）→ `logs/t23-mutation-f02.log` 该测试 FAIL；恢复后绿。

### F-03（t5 medium）：fetchApp/handle 无统一 try/catch，内部异常退出进程

**修复**：`server/http.ts`
- `fetchApp` 的 route 调用包 `try/catch`：异常 → `logger('error','http.internal_error',{code:'internal_error'})` + `errorResult(500,'internal_error')`（固定中文「服务内部错误。」），不输出堆栈/key/prompt。
- `handle` 外层再包 `try/catch`：headers 未发时回同一 500 信封，已发时安全 `end()`；请求处理不会让进程退出。
**测试**：新增 `tests/server/internalError.test.ts`：真实 `createHttpServer` + 抛错 provider（错误文本含 `boom/sk-secret/PROMPT/stack`）→ POST 返回 500 `{ok:false,code:'internal_error',message:'服务内部错误。'}`；随后 `/api/health` 仍 200；响应与 logSink 均不含秘密/提示词/堆栈。
**红证据**：临时副本移除两处 catch → `logs/t23-mutation-f03.log` 测试超时 + unhandled `boom sk-secret...`；恢复后绿。

### F-05（t5 low）：log redactFields 无直接测试

**测试**：新增 `tests/server/log.test.ts`：
- `redactFields` 只保留 `code/model/latencyMs/chars/sessionPrefix`，`prompt/apiKey/text/stack/event` 额外字段全部丢弃；
- `sessionPrefix` 截 8；
- 级别过滤（info 被 warn 阈值过滤）；
- 输出单行（换行被 JSON 转义）。
**红证据**：临时副本把 `ALLOWED_FIELDS` 改为 `Object.keys(fields)` → `logs/t23-mutation-f05.log` 两条测试 FAIL；恢复后绿。

### F-06（t5 low）：启动日志 mode 用原始 key 判断

**修复**：`server/http.ts` 新增 `startupMode(env)`（基于 `hasKey`），`server/index.ts` 改用 `startupMode(env)`，与 health/provider 的 `hasKey` 判定一致；占位符 key（`<your-key>`/`sk-xxx`）启动日志为 fallback。
**测试**：`tests/server/http.test.ts` 新增：`startupMode` 对占位符=fallback、真实 key=live；占位符 app 的 `/api/health` 也报 `llm.mode=fallback/enabled=false`。
**红证据**：临时副本改回 `env.llmKey.trim() ? ...` → `logs/t23-mutation-f06.log` 测试 FAIL（expected live to be fallback）；恢复后绿。

---

## 3. 全量门禁

```text
$ npm test
client:  65 files / 424 tests passed   # 含 t23 新增 keyboard/effectWindow 断言
server:  16 files / 141 tests passed   # 含 F-01/F-02/F-03/F-05/F-06 新测试
exit 0                                  # logs/t23-test.log

$ npm run typecheck
client + server 两个 project 均无输出，exit 0   # logs/t23-typecheck.log

$ npm run build
✓ built in 444ms
dist/assets/index-BvgeRfGM.css   69.73 kB │ gzip: 13.50 kB
dist/assets/index-BknEZ2y_.js   379.34 kB │ gzip: 126.15 kB
exit 0                                  # logs/t23-build.log
```

- 真实浏览器探针：`verify/t18-reveal-hit-probe.mjs` PASS（`logs/t23-reveal.log`）；`verify/t6-keyboard-cdp.mjs` **8/8 PASS**（`logs/t23-keyboard-cdp.log`）。
- 变异证据：`logs/t23-mutation-f01/f02/f03/f05/f06.log`（均按预期红，随后恢复）。
- **旧 5 关探针已过时**：`verify/engine.ts` 现为 250 项、2 项内容失败（`content.toolUnlockCounts` / `content.fiveTasks`，因当前已是 6 关/L6）；`verify/ui.mjs` 因 `toolTabs8`/`userTurnScript` 等 5 关假设失败（35 项、3 红）。这些是 t23 之前 6 关/L6 工作造成的探针漂移，不是本次改动导致，也未被当作 t23 验收证据。本轮以全量 424+141 测试、reveal/keyboard 探针为准。

---

## 4. 变更文件

**产品**：
- `src/ui/hooks/useKeyboard.ts`（summary + ARIA 交互角色）
- `src/styles/components.css`（reveal pointer-events）
- `src/engine/effect.ts`（objective sourceEventId）
- `server/http.ts`（startupMode + fetchApp/handle 兜底）
- `server/index.ts`（startupMode）

**测试**：
- `tests/ui/keyboard.test.tsx`（summary 回归）
- `tests/ui/effectWindow.test.tsx`（objective 源事件渲染）
- `tests/engine/effect.test.ts`（objective sourceEventId）
- `tests/server/schema.test.ts`、`suggestReply.test.ts`（F-01）
- `tests/server/contract.test.ts`（F-02）
- `tests/server/http.test.ts`（F-06）
- `tests/server/internalError.test.ts`（新，F-03）
- `tests/server/log.test.ts`（新，F-05）

**证据/报告**：
- `.superpowers/sdd/agent-internals-v2/task-v2-closeout-report.md`
- `.superpowers/sdd/agent-internals-v2/logs/t23-*.log`
- `verify/t18-reveal-hit-probe.mjs`（断言化）、`verify/t6-keyboard-cdp.mjs`（等待建议 + ask_user summary）
- `task-17-report.md`（更正 F-18-01 描述）

未修改：`src/levels/`、`shared/`、`deploy/`、`public/`、`.env`、`dist/`（构建产物）、`package*`、`vite/tsconfig/vitest`。无新增依赖；L6/视频/云端子路径未动。

---

## 5. 验收映射（按合同 9 条）

| # | 验收 | 状态 | 证据 |
|---|---|---|---|
| 1 | F-18-01 reveal 不拦截按钮，有浏览器/可复现证据 | ✅ | CSS pointer-events:none；`t23-reveal.log` hitTag BUTTON / click 后 game+concept；旧 log 对照 |
| 2 | F-09 summary Enter/Space 不被拦截，schema 可键盘展开；keyboard 测试 | ✅ | selector + keyboard.test；真实 Edge t6 8/8 含 `enterTogglesDetailsSummary` |
| 3 | F-10 objective 行有 sourceEventId 且 EffectWindow 详细模式可见；测试 | ✅ | effect.ts + effect/effectWindow 测试；口径「复用 action/claim/resource 事件」 |
| 4 | F-01 混合 factId 差分测试错误实现红、正确实现绿 | ✅ | schema/suggestReply 测试；mutation f01 log 2 红 |
| 5 | F-02 simulate/suggest extra 字段被 strict 拒绝，contract 覆盖 | ✅ | contract.test 新增两断言；mutation f02 移除 strict 后红 |
| 6 | F-03 抛错 provider → 500 internal_error 固定文案，进程不退出，无堆栈/key/prompt | ✅ | internalError.test 真实 HTTP server + health 200 + log 检查；mutation f03 红 |
| 7 | F-05 log redactFields 额外字段丢弃；测试 | ✅ | log.test 2 条；mutation f05 红 |
| 8 | F-06 启动日志 mode 与 hasKey/health 一致 | ✅ | startupMode + http.test；mutation f06 红 |
| 9 | 全量 tests/typecheck/build 全绿；不删旧断言、不新增依赖、不改部署/public/shared 形状 | ✅ | 424+141 tests、typecheck 0、build 0；仅 src/ui/styles/engine/server/tests/.superpowers；shared/deploy/public 未改 |

---

## 6. 未覆盖 / 已知边界

1. F-03 只在 `/api/simulate-user` 注入抛错 provider；suggest 共用同一 `fetchApp` catch，未单独注入，但同一路径覆盖。
2. F-10 采用「复用本回合 action/claim/resource 事件」口径，而非新增 `objective_changed` 事件；目标行源 id 是**同 step 的因事件**，不是目标专用事件（报告已明确）。
3. F-01/F-02/F-05/F-06 的「红」通过临时副本变异验证（`%TEMP%\t23-mut`，node_modules junction，已删除），仓库无变异；F-03 的红为同法移除 catch 后测试超时/unhandled。
4. F-09 浏览器验证为 headless Edge；Safari/Firefox 未测；`summary` 的 Space 原生行为在单元测试只验证不 preventDefault。
5. 旧 `verify/engine.ts`（250 项）与 `verify/ui.mjs`（35 项）仍是 5 关/L6 前口径，当前有 2/3 项内容漂移失败；t23 未改它们，已在 §3 说明，建议 owner 更新或标记为历史探针。
6. 未做真实 key live、云部署、public 视频变更；未改 `src/levels/` 与 `shared/`。
