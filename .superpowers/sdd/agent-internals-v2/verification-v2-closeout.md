# t24 独立验证报告：v2 残余收口（t23）

- 任务：`t24`（verification · round 1）· 执行者：`verifier` · attempt：`d153baac-9875-4a2e-9ee1-e0df4a17c594`
- 日期：2026-12-14（Asia/Shanghai）· 工作目录 `D:\LLM模拟器` · headless Edge `Edg/159.0.4402.55`
- 被验对象：当前工作树 = **HEAD `b22abc80909ef2e6116d721eda71af6597c4cbe3` + t23 未提交改动**（12 个修改 + 2 个新增测试；见 §3）
- **结论：8/8 findings 全部 PASS；全量门禁 424+141 全绿；当前产品面 211 文件哈希 `a70e4c9c3f86c74773908d8c22031d25d7294be8008f9667d71b7be99b95a406`；t24 前后产品字节 0 差异；未发现回归或测试放宽。**

> 口径（captain 补充）：本轮按**当前工作树文件哈希**绑定，不把 `HEAD` 误认为已包含 t23；旧 5 关探针视为 **OUTDATED**，不作为阻断证据。

---

## 1. 8 条 findings 逐条结论

| # | Finding | 结论 | 独立证据 |
|---|---|---|---|
| F-18-01 | reveal 阶段透明开场层拦截主界面点击 | **PASS** | 真实 Edge CDP `verify/t18-reveal-hit-probe.mjs`：`phase=reveal`、`introPointerEvents="none"`、`hitTag="BUTTON"`、`hitInsideIntro=false`；真实鼠标点击「进入运行时」后 `game:true/concept:true`，intro 卸载后仍游戏屏（exit 0） |
| F-09 | `<summary>` 被全局键盘拦截，schema 卡无法键盘展开 | **PASS** | 真实 Edge CDP `verify/t6-keyboard-cdp.mjs` **8/8 PASS**，含 `kb.enterTogglesDetailsSummary {"summaryBefore":false,"summaryAfter":true}`；`tests/ui/keyboard.test.tsx` 的「summary 的 Enter/Space 不被全局键盘拦截」通过 |
| F-10 | 效果窗 objective 行缺 sourceEventId | **PASS** | 独立引擎探针：L1 检索回合 `objective:L1-O3` 行 `sourceEventId="evt-1-1"` 且该事件在同 step；详细 section 全部 objective 行均有 evt-；`tests/ui/effectWindow.test.tsx`「objective 行在详细模式也有 sourceEventId（F-10）」通过（渲染 `delta-source-objective:O1`） |
| F-01 | factId 白名单缺可判别测试 | **PASS** | 临时副本删除 `server/validate.ts` 白名单行后，`schema.test.ts` + `suggestReply.test.ts` **2 failed**（“混合合法/未提供 factId → 整条丢弃”）；原仓库 424/141 全绿 |
| F-02 | 成功响应 `.strict()` 未被契约测试覆盖 | **PASS** | 临时副本移除全部 `.strict()` 后 `contract.test.ts` **1 failed**（“schema 的 .strict() 会拒绝多余字段”）；原仓库契约测试绿 |
| F-03 | 内部异常无统一 `internal_error` 兜底，可能退出进程 | **PASS** | 独立探针注入抛错 provider（错误含 `sk-secret/PROMPT/<data>/STACK`）：`createApp.fetch` 与真实 HTTP 均 **500** `{ok:false,code:'internal_error',message:'服务内部错误。'}`；`server.listening=true`、随后 `/api/health` 200；响应与 logSink 无 secret/prompt/stack；独立探针 10/10 相关断言绿 |
| F-05 | 日志脱敏无直接测试 | **PASS** | 独立探针：`redactFields` 仅保留 `{code,model,latencyMs,chars,sessionPrefix}`，`sessionPrefix` 截 8、额外 `apiKey/prompt/stack/event` 丢弃；logger 级别过滤、单行；`tests/server/log.test.ts` 2 条通过 |
| F-06 | 启动日志 mode 用原始 key 判断 | **PASS** | 独立探针：`startupMode` 对 `<your-key>` / `sk-xxx` → fallback、真实形 key → live；占位符 app `/api/health` 也返回 `enabled:false/mode:fallback`；`tests/server/http.test.ts`「启动日志 mode 与 hasKey/health 一致」通过 |

---

## 2. 测试与门禁（本机真实执行）

| 命令 | 退出码 | 结果 |
|---|---|---|
| `npm test` | **0** | client **65 files / 424 tests**、server **16 files / 141 tests**（与 t23 的 424/141 一致，无差异） |
| `npm run typecheck` | **0** | client + server 无输出 |
| `npm run build` | **0** | `111 modules`；`dist/index-BknEZ2y_.js 379.34 kB`、`dist/index-BvgeRfGM.css 69.73 kB`（与 t23 报告一致） |
| dist 敏感串扫描 | 0 命中 | `api.deepseek.com` / `LLM_API_KEY` / `sk-[A-Za-z0-9]{8,}` |
| 定向测试（client） | 0 | `effect.test.ts` + `effectWindow.test.tsx` + `keyboard.test.tsx` **25/25**（含 F-07/F-10/F-09 名称用例） |
| 定向测试（server） | 0 | `internalError.test.ts` + `log.test.ts` + `http.test.ts` **16/16** |
| 真实浏览器探针 | 0 | reveal `PASS`；keyboard **8/8** |
| 独立服务端/引擎探针 | 0 | `verify/t24-closeout.ts` **23/23**（F-03/F-05/F-06/F-10） |
| 变异验证（临时副本，非仓库） | 预期 1 | F-01：删白名单 → 2 failed；F-02：去 `.strict()` → 1 failed；均按预期红，仓库未改（临时目录已删除） |

---

## 3. 产品字节绑定与“HEAD + uncommitted”说明

| 项 | 值 |
|---|---|
| 集成前/验证时 HEAD | `b22abc80909ef2e6116d721eda71af6597c4cbe3`（`chore(repo): stop tracking superpowers evidence`） |
| 当前工作树与 HEAD 的差异 | **12 个修改 + 2 个新增测试 = t23 声明的全部改动**（`git status` 14 行）；无其它产品差异 |
| 产品面定义 | `src/**`、`server/**`、`shared/**`、`tests/**`、`scripts/**`、`deploy/**`、`public/**`、`index.html`、`README.md`、`package*.json`、`vite/vitest/tsconfig*`、`.env.example`、`.gitignore`（共 **211 文件**；不含 `.env`、`.superpowers`、`docs`、`node_modules`、`dist`） |
| 产品面哈希（t24 开始） | `a70e4c9c3f86c74773908d8c22031d25d7294be8008f9667d71b7be99b95a406` |
| 产品面哈希（t24 结束） | 同上，**逐文件 0 差异**（`verification-v2-closeout-product.sha256`） |
| 与 HEAD 的关系 | HEAD 不含 t23 修复（未提交）。按 captain 本轮口径，以**当前工作树字节**绑定；若要求“产品哈希 == HEAD”，需先提交 t23——本报告不把 HEAD 当作已包含修复。 |
| 未跟踪/忽略 | `.env` 存在但被 `.gitignore` 忽略、`git ls-files .env`=0；`.superpowers/` 已被仓库忽略（`chore(repo): stop tracking superpowers evidence`）；`node_modules/`、`dist/`、`.agent-teams/` 忽略 |
| 产品改动来源 | 仅 t23 的 14 个路径；**t24 只新增 `.superpowers/.../verify/t24-closeout.ts`、报告与日志，未写任何产品文件** |

---

## 4. 测试 diff 完整性（t23 未删除/弱化旧断言）

- `git diff HEAD --stat`：12 files changed, **141 insertions(+), 8 deletions(-)**；`git diff -- tests` 中唯一被删行是 `tests/server/http.test.ts` 的 import 行被改写为多行 import（等价替换），**无断言/用例删除**。
- 新增测试：`tests/server/internalError.test.ts`、`tests/server/log.test.ts`（两文件新增）；其余修改文件均为**新增用例/新增断言**（F-01 混合 factId 差分、F-02 success strict、F-06 startupMode、F-09 summary、F-10 objective sourceEventId、effect/effectWindow）。
- 变异验证 F-01/F-02 在临时副本中按预期红（见 §2），证明新增断言确实覆盖对应实现，而不是“永远绿”。

---

## 5. 范围与依赖

- `git diff --name-only -- shared deploy public src/levels package.json package-lock.json vite.config.ts vitest*.config.ts tsconfig*.json .env.example index.html README.md` → **0**：未改 6 关/L6 关卡、`shared` 契约形状、`deploy`、`public`（含开场视频）、依赖/构建配置、README/index。
- 无新增依赖（`package.json`/`package-lock.json` 无 diff）。
- 只改 `src/engine/effect.ts`、`src/styles/components.css`、`src/ui/hooks/useKeyboard.ts`、`server/http.ts`、`server/index.ts` 与对应测试；与 t23 报告一致。
- `.env` 为本地部署遗留（ignored，未读取/未输出内容）；不对应产品文件。

---

## 6. 旧探针状态（OUTDATED，不作为阻断）

- `verify/engine.ts` 仍是 5 关口径，当前 6 关（L6）下有 2 项内容漂移（`content.toolUnlockCounts` / `content.fiveTasks`）。
- `verify/ui.mjs` 仍是 5 关口径，当前有 3 项 5 关假设失败（toolTabs8/userTurnScript 等）。
- 它们不是 t23 引入的回归，也不是本轮验收证据；本轮以 **当前 6 关的 npm test 424+141**、真实浏览器 reveal/keyboard、独立 t24 探针为准。建议后续 owner 更新或标记为历史探针（不属 t24 范围）。

---

## 7. 未覆盖 / 已知边界

1. 真实 DeepSeek key 的 live 验收（本机无；F-03 用注入抛错 provider，不触网）。
2. F-03 只对 `/api/simulate-user` 注入抛错；`suggest` 共用同一 `fetchApp` catch（同一路径），未单独注入。
3. F-10 的源事件是「同 step 的 action/claim/resource 因事件」，不是 objective 专用事件（t23 报告已声明口径）。
4. F-09 仅验证 `<summary>`/ARIA 角色不被全局键盘拦截；Safari/Firefox 未测。
5. 真实浏览器探针使用 headless Edge；云部署/公网子路径、真实视频分支未在本轮验证。
6. 旧 5 关探针未更新（OUTDATED，见 §6）。

---

## 8. 证据文件

| 文件 | 内容 |
|---|---|
| `logs/t24-gate-test.log` / `t24-gate-typecheck.log` / `t24-gate-build.log` | 424+141、typecheck、build |
| `logs/t24-reveal.log` | F-18-01 真实 Edge（pointer-events none / hit BUTTON / click through） |
| `logs/t24-keyboard-cdp.log` | F-09 真实 Edge 8/8（summary Enter 展开） |
| `logs/t24-closeout-probe.log` | F-03/F-05/F-06/F-10 独立探针 23/23 |
| `logs/t24-targeted-client-verbose.log` / `t24-targeted-server-verbose.log` | F-09/F-10/F-03/F-05/F-06 定向测试 |
| `logs/t24-mutation-f01.log` / `t24-mutation-f02.log` | 临时副本变异红（2 failed / 1 failed） |
| `verification-v2-closeout-product.sha256` | 211 文件产品面逐文件哈希（t24 前后一致） |
| `verify/t24-closeout.ts` | 本轮独立探针（服务端异常兜底/日志/启动模式/效果窗源事件） |

---

## 9. 结论

**8/8 findings PASS，t23 收口完成；无回归、无删除/弱化旧断言、无新增依赖、未改部署/public/shared 契约或 L6 关卡。**
门禁 `npm test`（424+141）、`typecheck`、`build` 全绿；真实 Edge 的 reveal 点击与 summary 键盘展开、F-03 注入抛错 500 且服务存活/不泄密、F-01/F-02 变异红、F-05/F-06 行为均有独立证据。产品面按当前工作树绑定（HEAD + t23 uncommitted），t24 前后字节 0 差异；旧 5 关探针标为 OUTDATED，不作为阻断。
