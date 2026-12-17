# 独立验证报告（t5）：2026-12-15 双仓审阅修复

- 验证者：verifier（独立验证，未参与实现）
- 验证时间：2026-12-15（本地）
- 验证对象：`D:\LLM模拟器`（主仓）与 `D:\LLM模拟器-win7`（Win7 副本）最终工作树与发布物
- 任务：t5（verification），inScope 仅 `.superpowers/sdd/llm-sim-review-fixes/`
- 结论：**通过**（主仓与 Win7 全量门禁、关键回归场景、两仓/发布物一致性、最终 diff 审阅均通过；无阻断问题；附 4 条低风险观察项与人工确认项，见第 5、6 节）

> 基线说明：两仓 git HEAD 均为 `f351cef fix(v3): give L6 retrieval order paths unique optionals`。工作树相对 HEAD 还包含此前未提交的 2026-12-14 全面审阅修复与玩法扩展（对应 `docs/superpowers/plans/2026-12-14-comprehensive-review-remediation.md`、`2026-12-14-gameplay-expansion.md`）以及本轮 2026-12-15 修复与 t6 Win7 同步。本报告按「当前工作树 + 2026-12-15 spec/plan」独立验证，未做 commit/push，未修改业务源码；仅新增本报告与只读验证探针 `verify-probe.ts`（位于同一 inScope 目录）。

---

## 1. 全量门禁（均在本轮独立重跑）

### 1.1 主仓 `D:\LLM模拟器`

| 命令 | 结果 | 关键输出 |
|---|---|---|
| `npm test` | 通过（exit 0） | 客户端 `Test Files 76 passed (76) / Tests 566 passed (566)`；服务端 `Test Files 18 passed (18) / Tests 177 passed (177)` |
| `npm run typecheck` | 通过（exit 0） | `typecheck:client`（tsc -p tsconfig.json --noEmit）与 `typecheck:server`（tsc -p tsconfig.server.json --noEmit）均通过 |
| `npm run build` | 通过（exit 0） | `dist/index.html`、`dist/assets/index-0MTnKXmm.css`（71.18 kB）、`dist/assets/index-CccP_1EI.js`（458.65 kB） |
| `npm audit` | 通过（exit 0） | `found 0 vulnerabilities` |
| `npm audit --omit=dev` | 通过（exit 0） | `found 0 vulnerabilities` |
| `bash -n deploy/cloud/deploy.sh`（Git Bash 5.2.37） | 通过（exit 0） | 语法检查通过 |
| `bash -n deploy/cloud/verify-rollback.sh`（Git Bash 5.2.37） | 通过（exit 0） | 语法检查通过 |
| `bash deploy/cloud/verify-rollback.sh`（Git Bash 5.2.37） | 通过（exit 0） | `rollback verification: pass=93 fail=0`，覆盖成功路径、`FAIL_PYTHON`/`FAIL_NGINX_TEST`/`FAIL_RESTART`/`FAIL_RELOAD`/`FAIL_HEALTH`/`FAIL_ACTIVE` 与过期 `.previous` 场景 |
| `npx tsx .superpowers/sdd/llm-sim-review-fixes/verify-probe.ts` | 通过（exit 0） | 独立探针 19/19 PASS（`TOTAL_CHECKS=19 EXIT=0`），覆盖 runId、末步救援、事件裁剪、短训目标、persona、失败成绩、dailySeed、教练 72 个动作 `canApply`、接地反例、反代 IP 防伪造 |

### 1.2 Win7 副本 `D:\LLM模拟器-win7`

| 命令 | 结果 | 关键输出 |
|---|---|---|
| `npm --prefix ../LLM模拟器-win7 test`（及目录内 `npm test`） | 通过（exit 0） | 客户端 76 文件 / 566 测试通过；服务端 18 文件 / 177 测试通过 |
| `npm --prefix ../LLM模拟器-win7 run typecheck` | 通过（exit 0） | 客户端 + 服务端 TS project 均通过 |
| `npm --prefix ../LLM模拟器-win7 run build` | 通过（exit 0） | 产出与主仓一致：`index-0MTnKXmm.css` / `index-CccP_1EI.js` |
| Win7 `npm audit` | 通过（exit 0） | `found 0 vulnerabilities` |
| Win7 `npm audit --omit=dev` | 通过（exit 0） | `found 0 vulnerabilities` |

### 1.3 真实网络 / 付费 LLM / 真实部署核查

- 测试全部注入 fake `fetch`：`tests/server/noNetwork.test.ts`、`tests/ui/noNetwork.test.tsx` 通过；server 测试中的 `https://cloud.hanly.fun` / `evil.example` 仅作为 `Origin`/`Host` 请求头或 `validate` 负例字符串，未发起外部请求；真实 `fetch` 仅指向测试内 `127.0.0.1` 临时监听端口。
- 源码中无外发业务网络调用：客户端 `src/llm/client.ts` 仅使用注入/全局 `fetch` 访问同源 `/api/*`；`IntroSequence` 的 `fetch(introSrc, { method: 'HEAD' })` 仅探测本地 `/intro/first-person.mp4` 同源静态资源；服务端只在 `provider.chat` 用注入的 `fetchImpl` 调上游。
- 未执行 commit/push：两仓 HEAD 仍为 `f351cef`，无新提交。
- 未执行真实部署：未运行 `deploy/cloud/deploy.sh` 对真实主机操作；仅运行 Git Bash 语法检查与本地沙箱 `verify-rollback.sh`（临时目录 + fake 命令）。本机无 `C:\opt\agent-internals`。
- `.env`：主仓 `.env` 被 `.gitignore` 忽略（`git check-ignore .env` → `.gitignore:8:.env`）、未跟踪；Win7 副本无 `.env`。本地 `.env` 的 `HOST=0.0.0.0`、`LLM_TIMEOUT_MS=60000`、`LLM_MAX_RETRIES=0` 与 `.env.example`/文档一致。
- 说明：主仓存在被忽略的本地 `.deploy/` 目录（2026-12-14 16:09 生成的旧 staging：`dist/assets/index-BvgeRfGM.css`、`index-DRtt2nzJ.js` 与 tarball），属于此前任务遗留的本地目录，未进入 `dist`、`dist-win7.zip` 或任何提交；详见第 5 节观察项。

---

## 2. 关键回归场景复核（读代码 + 读测试 + 定向运行/探针）

### 2.1 应急修正与结算落盘时序（通过）

- **L5 致命 → 应急修正 → 再次完成**：`src/App.tsx:268` `handleResult` 仅把 `result/state/scope/levelId/habitBefore/sandboxRunBefore` 存入 `pendingResultRef`，不写 `progress`、不清 `run`、不推进 `sandboxRun`；`handleResultDecision`（`src/App.tsx:292`）在 `rescue` 时仅清 pending，在 `decline/retry/exit/next` 时才落盘。
- 证据：`tests/ui/appFlows.test.tsx` 14 项全绿，其中：
  - `L5 致命→应急修正→再次完成：habitHistory 仅一条，best 不含失败局，救援后最高 1 星`（致命结果出现与救援后均断言 `habitHistory` 长 0、`best['level-5']` 未定义、`run` 保留；完成后回大厅 `habitHistory` 长 1 且 `best['level-5']` 为 `{ total, stars: 1 }`）；
  - `致命结算后刷新仍可继续并保留应急修正机会；回大厅明确结算一次`（卸载重渲染后「继续上次」可用、`rescue-offer` 出现；回大厅后 `run` 清空、`habitHistory` 1 条、失败不进 `best`）；
  - `放弃修正立即明确结算失败，之后再回大厅不会重复记录 habitHistory`（`rescue-decline` 后立即落盘 1 条，之后回大厅仍为 1 条）。
- **引擎层语义**：`src/engine/rescue.ts:4` `canRescue` 只检查 `status='ended'`、`endCause='fatal_violation'`、`!rescueUsed`、`undo.snapshot !== null`（不再限制 `step < maxSteps`）；`applyRescue` 恢复快照、保留当前步数、token 退 50%、清 `result`、`rescueUsed=true`、徽章失效、`undo: { ...state.undo, snapshot: null }`。`tests/engine/rescue.test.ts` 6 项全绿（含最后一步致命、快照消费后立即不可撤回、普通撤回不阻止后续救援且 `undo.used/count` 不变）；独立探针覆盖末步致命与次数独立。
- **沙盒/每日修正后 `sandboxRun` 状态**：`handleResultDecision` 的 `rescue` 分支在沙盒/每日作用域同样直接 `return`，不调用 `advanceSandboxRun`、不写 `progress.sandbox`；`tests/ui/appFlows.test.tsx` 覆盖「沙盒通关后直接回大厅记录最高分与局数（结果出现但未决定前 `result-sandbox` 仍为 `本次总分 0`、`progress.sandbox` 仍 `{0,0}`）」与「每日通关→下一轮失败只登记一次 run」。注：沙盒/每日模板无 `fatal_violation` 来源（`src/levels/sandbox-templates.ts:28 fatalOnHallucination: false`，无 fatal 目标/部署规则），故救援按钮不会出现在沙盒/每日；但代码路径与「决定前不推进 run」已由测试覆盖，结构上满足「修正不误推进 run」。

### 2.2 每日挑战与沙盒轮次/作用域隔离（通过）

- `src/App.tsx:179` `startDaily` 使用 `dailySeed(new Date())` 作为 round 0 seed，`PlayMode` 明确区分 `standard|sandbox|daily|expert|drill`；每日「重试」走 `startDaily`（同日同 seed、保持 `今日挑战` 标签），「下一轮」走 `nextSandboxRound`（`nextSandboxSeed(seed, round)` 确定性推进），重进今日挑战回当日 round 0。
- 证据：`tests/ui/appFlows.test.tsx`：
  - `每日挑战重试保持当日 daily seed 与模式标签，不变成随机无尽沙盒`；
  - `每日同日同关、跨日变体；通关回大厅记录最高分与局数`；
  - `每日下一轮沿用确定性沙盒 seed 并保持 daily 模式；通关→下一轮失败只登记一次 run`（断言第 2 轮 `sandbox-note`、`result-sandbox`、最终 `progress.sandbox = { best: total1, runs: 1 }`）。
- 非标准模式隔离：`src/App.tsx` 的 `standardLevelId` 仅在 `playMode.kind === 'standard' && !sandboxLevel` 时非空；`handleConceptSeen` / `handleCommitHabit` 对非标准直接返回；`forcedConcept`、`showHabitCommit`、`previousHabit`、`committedHabitId` 均按 `standardLevelId` 关闭；`handleResult` 对 expert/drill 不建立 pending，不写 progress；沙盒/每日只写 `progress.sandbox`。
- 证据：`tests/ui/appFlows.test.tsx` `runNonStandardIsolation` 覆盖沙盒、每日、专家、短训（与主线同 id 的 level-2 短训）4 种作用域：预置 `progress.habit` 与 `best` 后，结算 `habit` 不变、`seenConceptCards` 仍 `[]`、`habitHistory` 仍 `[]`、`best` 不变；主线对照测试仍显示 `habit-commit` 与「已记下」。

### 2.3 引擎 / 计分 / 教练 / 短训 / persona / 存档（通过）

- **教练动作均可执行**：`src/engine/coach.ts` 所有非 tab 候选经 `pickExecutable` → `canApply(state, action) === null` 筛选；淘汰分支只从当前非系统槽生成 `memory compress/drop` 候选（不再引用 `eviction.slotId`）；知识库工具走 `build_index → vector_search → view_chunk` 链。`tests/engine/coach.test.ts` 9 项通过（淘汰 `usr-1` 后动作可执行且不引用淘汰槽、schema 分支、文件类、`toolSequence`、参数约束、约束型目标回退页签、隐藏/聚焦目标、L6 向量链可达）。独立探针额外遍历 6 个静态关 + 4 个短训初始 `activeObjectives` 共 72 个非 tab 动作，全部 `canApply === null`。
- **短训 eviction 不继承 L2 额外目标**：`src/engine/modes.ts:72` `createDrillLevel` 统一 `extraObjectives: []`，`expireObjectiveIds` 仅 eviction 保留 `['DRILL-EVICTION-O3']`；`tests/engine/modes.test.ts` 8 项通过（断言 curveball 触发后 `activeObjectives` 含 `DRILL-EVICTION-O1/O2` 与 `level-2-ROUTE`、不含 `DRILL-EVICTION-O3` 且无任何 `L2-*`）；独立探针复验。
- **persona 与规格一致**：`src/engine/persona.ts`：`speakTrustDelta` 仅 `hurried` 生效（≤60 字 +2、>120 字 −2，其余 0）；`focusTrustDelta` 仅 cautious +2；`askUserTrustDelta` 仅 expert，具体 +2 / 模糊 −2；`userTurnTrustDelta` 仅 misleader 且在 `invalidatedFacts` 非空时 confirm/deliver +3。`tests/engine/persona.test.ts` 4 项通过（含「负责人是谁？」+2、「还有别的吗？」−2、模糊 −2 而非 −6）；受影响关卡断言同步更新（`tests/levels/level1.test.ts` 92→93、`tests/levels/level4.test.ts` 53→52 / 58→66，均为规格变更后的正确值，非固化错误实现）。独立探针复验。
- **`focusedAtLeast` 不受事件裁剪**：`src/engine/engine.ts` `GameStats.focusCount` 在 `handleFocus` 递增；`src/engine/evaluate.ts` 与 `src/engine/debrief.ts` 读取 `stats.focusCount`（旧档缺省时回退事件计数）；`src/storage/save.ts` 将 `focusCount` 作为可选校验并用 `normalizeStats` 对状态与 `undo.snapshot` 从事件流推导回填。`tests/engine/evaluate.test.ts` 200 次 schema 错误后 `L1-O10` 与稳健路线仍通过；`tests/storage/save.test.ts` 旧 v2 存档缺 `focusCount` 迁移/恢复通过。独立探针复验。
- **失败成绩不写 best**：`src/storage/progress.ts:28` `eligible = result.passed && result.stars >= 1`，仅 eligible 才更新 `best` 与解锁；`tests/storage/progress.test.ts` 10 项通过（失败 95 分不写 best/不解锁、0 星即使 passed 不写、失败高分不阻挡后续通过覆盖、通过取更高总分）。
- **runId / session**：`src/engine/runId.ts` 优先 `crypto.randomUUID()`，其次 `crypto.getRandomValues()` 生成 v4 UUID，无安全随机源时退回进程内递增匿名 id；`createGame` 用 `options?.runId ?? createRunId(level.id)`，不参与 rng/计分/事件 id。`tests/engine/engine.test.ts` 通过（不同局 runId 不同且形如 `run-<uuid>`、显式 runId 保留、相同 seed 的 rng/计分/动作序列状态（忽略 runId）完全一致、纯度测试仅放行 `runId.ts` 的 crypto）；`tests/storage/save.test.ts` 通过往返与旧 `level-1-2001` 兼容。独立探针复验。
- **旧存档兼容**：`src/storage/save.ts` 对 `rescueUsed` 可选（缺省回填 false）、`stats.focusCount` 可选（推导回填）、`habitHistory`/`quickMode` 缺省默认、`rescue_applied` 事件形状已登记；`tests/storage/save.test.ts` 14 项通过。

### 2.4 服务端 / LLM / 部署（通过）

- **反代真实客户端 IP 与防伪造**：新增 `server/clientIp.ts`（loopback + `TRUSTED_PROXIES` IP/CIDR 信任；XFF 全部条目必须合法、从右向左跳过受信代理取第一个非代理 IP；X-Real-IP 回退；非受信直连忽略转发头；`X-Forwarded-Proto` 仅受信代理生效且多跳取首项）。`server/http.ts` POST 限流使用解析 IP，同源校验按协议规范化比较 host/port（默认端口省略、非默认端口保留），跨站 `Sec-Fetch-Site`/Origin 仍 403。`deploy/cloud/nginx-agent-internals.conf` 使用 `Host $http_host` 并透传 `X-Real-IP`/`X-Forwarded-For`/`X-Forwarded-Proto`。
  - 证据：`tests/server/proxy.test.ts` 12 项通过（真实 node:http 经 loopback 反代按 X-Real-IP 分桶、伪造左侧 XFF 无效、直连伪造头无效、多跳/默认端口/非默认端口同源通过、跨站 403）；`tests/server/http.test.ts` 18 项；独立探针复验 XFF 左侧伪造与非受信直连忽略。
- **session 桶隔离与 maxBuckets**：`server/limits.ts` 拆 `ip:` 池与 session/兼容池，各容量 `maxBuckets`，Map 近似 LRU（命中删除重插 O(1)），满容量淘汰最旧桶，不再全表扫描或全局拒绝新桶；`rateLimitBuckets` 同时检查 IP 与 `session:`。`tests/server/ratelimit.test.ts` 12 项通过（满容量新桶可用、IP/session 分池互不挤出、源码无全表遍历、同 IP 轮换 session 仍受限、不同 IP 独立桶）。
- **建议/数字接地收紧**：`server/validate.ts` 数字 NFKC + 完整 `\d+(?:\.\d+)?` token，建议要求完整 label 或冒号后核心并做分句脚手架残留检查（移除 2 字片段）；`src/llm/request.ts` 客户端 `curateSuggestions` 同样 NFKC + 完整 token、仅允许声明 label 精确引用/脚手架/回退模板。`tests/server/schema.test.ts` 30 项通过（2 字片段夹带断言、完整 label 夹带断言、5.5 拆分、全角编造数字均拒；全角等价数字可匹配）；`tests/ui/llmClient.test.ts` 24 项通过（同分句 label+断言被拒、小数/全角绕过被拒、本地 label 候选保留、精确 label 与回退模板接受）；`tests/server/suggestReply.test.ts` 9 项通过；独立探针复验服务端接地正反例。
- **超时 / 重试预算一致**：`shared/limits.ts` 默认 12000ms / 1 次重试 / 250ms 间隔（最坏 24250ms）；`.env.example` 对齐为 `LLM_TIMEOUT_MS=60000`、`LLM_MAX_RETRIES=0`；客户端 `CLIENT_DEFAULT_TIMEOUT_MS=65000`、`CLIENT_DEFAULT_RETRIES=0`；`src/llm/client.ts` 超时/网络错误不重试非幂等 POST（仅 5xx 且显式 `retries>0` 才重试）；`server/provider.ts` 支持外部 `signal` 取消上游且不重试、并发上限默认 8；`server/http.ts` 真实 HTTP 断开触发请求级 AbortController。`tests/server/llmBudget.test.ts` 静态一致性通过；`tests/ui/llmClient.test.ts` 超时仅 1 次请求、5xx 重试语义通过；`tests/server/provider.test.ts` 14 项通过（含外部 signal 中止、并发上限）；`tests/server/http.test.ts` 请求级中止与真实 HTTP 断开 abort 上游通过。
- **健康检查 200 fallback 可恢复**：`src/llm/client.ts:168` 仅在 `enabled && mode==='live'` 时缓存 `healthCache`，HTTP 200 fallback/解析失败/网络失败清缓存。`tests/ui/llmClient.test.ts`「HTTP 200 fallback 不永久缓存；服务端恢复 live 后重新探测并缓存 live」通过（第 1 次 fallback 无业务请求、第 2 次重新探测 health 走 live、第 3 次沿用 live 缓存）。
- **deploy.sh 事务与 `.previous`**：`deploy/cloud/deploy.sh` 预检/暂存/校验在事务外，EXIT trap 统一回滚；事务前清理本次目标旧 `.previous`/`.new`，按当前文件是否存在记录 `*_HAD_PREVIOUS`，切换/`systemctl`/健康检查失败均回滚且回滚内部 `set +e` 容错；成功才 `COMMITTED=1` 并保留本次 `.previous`。`deploy/cloud/verify-rollback.sh` 实测 `pass=93 fail=0`（含过期 `.previous` 不会复活缺失文件）；`tests/server/package.test.ts` 8 项通过（静态断言 trap/COMMITTED/本次清理/回滚容错/`Host $http_host`/esbuild 固定版本）。

### 2.5 UI / 键盘 / 无障碍 / 快速模式 / CSS（通过）

- **IME composition**：`src/ui/keyboard.ts` `isImeComposing`（`nativeEvent.isComposing` 或 `isComposing` 或 `keyCode===229`）；`Composer` 与 `ToolJsonEditor` 的 Enter 在组词中或 `event.repeat` 时直接返回；`useKeyboard` 忽略组词、`repeat`、`Ctrl`/`Meta`。`tests/ui/keyboard.test.tsx` 16 项通过（Composer/ToolJsonEditor 组词与 repeat Enter 不发送/不执行、正常 Enter 生效、Ctrl/Meta/repeat 快捷键不触发）。
- **ShortcutHelp 模态 / 停用后台键**：`ShortcutHelp` 改用 `ModalDialog`（原生 `<dialog>` + `role="dialog"`），`GameScreen` 的 `useKeyboard` 在 `helpOpen` 时 `enabled=false`。`tests/ui/keyboard.test.tsx`「打开后为原生 dialog 模态，背后选动作/提交/执行全部停用；Esc 关闭并归还焦点」通过（打开后 1–5/s/Enter 不改变后台、Esc 关闭焦点回到触发按钮）。
- **memorySel 过滤与禁用原因一致**：`GameScreen` 由 `view.slots` 派生过滤 `memorySel` 并用 effect 同步，压缩/丢弃成功清空选择；压缩/丢弃/思考/说话禁用原因统一由 `canApply`/ActionDeck 原因驱动。`tests/ui/memory.test.tsx` 5 项通过（淘汰后自动过滤、压缩成功清空、禁用状态/原因一致、预算不足只禁压缩仍允许免费丢弃）。
- **快速模式 / reduced-motion**：`usePrefersReducedMotion` 监听系统查询；`App` 计算 `reduceMotionEffective = save.prefs.reduceMotion || save.prefs.quickMode || systemReduce` 并同步 `.app-root` 与 `GameScreen` 根节点 `data-reduce-motion`；`EffectWindow` 在 `quickMode` 下隐藏教练与细节区；CSS 有 `[data-reduce-motion='true']` 全量压缩与装饰动画关闭规则；开场在包装外，快速模式跳过自动开场/强制概念卡但保留「重看开场」与「概念」入口。`tests/ui/appFlows.test.tsx`「快速模式跳过自动开场和强制概念卡，但保留重看开场与手动概念入口」「系统 prefers-reduced-motion 同步根节点 data-reduce-motion」；`tests/ui/GameScreen.test.tsx`「reduceMotion 或 quickMode 时根节点同步 data-reduce-motion=true」通过。
- **专家模式无建议**：`Composer` 新增 `showSuggestions`，`GameScreen` 传 `!expertMode`；`useSuggestions` 的 `enabled` 含 `!expertMode`。`tests/ui/GameScreen.test.tsx`「“无建议”标签下隐藏所有建议入口」「非专家模式仍展示离线本地候选建议（回归对照）」通过。
- **Chrome 109 / Firefox 115 CSS 回退**：`components.css` 去掉 `color-mix()` 改 `rgba(14,21,38,0.82)`、`:has()` 改 `is-selected` class；`layout.css` 补 `-webkit-mask-image`；补 `.timeline::-webkit-scrollbar` 与 `-webkit-backdrop-filter`。`tests/ui/styles.test.tsx` 8 项通过；生产构建 `dist/assets/index-0MTnKXmm.css` 独立扫描：`color-mix`=0、`:has(`=0、`-webkit-mask-image`=1、`mask-image`=2、`habit__option.is-selected`=1、`data-reduce-motion`=24、`::-webkit-scrollbar`=2、`-webkit-backdrop-filter`=1。
- **焦点归还与无障碍回归**：`ModalDialog` 记录打开前 `document.activeElement`，原生 `showModal()` + Esc `onCancel` → `onClose`，卸载/关闭时焦点归还（仍连接且非 body）；概念卡、帮助、结算弹层均复用它；`TabList` 方向键/Home/End 与 `aria-controls`/`tabpanel` 关联。`tests/ui/a11y.test.tsx` 6 项通过（概念卡/结算的 dialog+aria-modal+Esc、概念卡/结算关闭后焦点回到触发按钮）；`tests/ui/keyboard.test.tsx` 打开帮助后焦点归还通过；`tests/ui/ResultOverlay.test.tsx` 5 项通过；`tests/ui/appFlows.test.tsx` 覆盖非标准模式不强制概念卡且手动概念入口可用。

### 2.6 通用（通过）

- **无新增静默 except / 未处理错误**：对最终 diff 的新增行扫描 catch/except/`console.*`/`@ts-ignore`/`as any`。新增 `catch` 仅两处：`server/http.ts` `browserRequestError` 的 URL 解析失败分支（显式返回 403 同源错误）；`server/provider.ts` `attempt` 的 catch（按 `ClientAbortError`/`UpstreamTimeoutError`/`AbortError`/其他映射为 `aborted`/`timeout`/`upstream_error` 并返回，不吞错为成功）。`tests/` 中的 `reject`/`.catch(() => undefined)` 均在测试假 fetch 与测试清理中。无新增 `TODO/FIXME/debugger/@ts-ignore/as any`。
- **无新增依赖 / 未锁定版本**：`package.json`、`package-lock.json` 与 Win7 副本完全一致；依赖名集合未新增（`react`、`react-dom`、`zod`；devDeps 原有 12 项），仅按 2026-12-14 审阅修复项 4 将 `zod 3.23.8→4.6.7`、`vite 5.4.11→6.4.6`、`vitest 2.1.8→4.1.12`、`tsx 4.19.2→4.23.16` 升级并更新 lock（version 2.0.0 / lockfileVersion 3），全部精确版本（无 `^`/`~`），`engines.node >= 20.6`；`esbuild` lock 版本 0.28.2 与 `deploy/cloud/README.md` 固定版本一致。
- **文档与代码一致**：核对 `README.md`、`deploy/cloud/README.md`、`README-win7.md` 与实现：超时/重试预算（12000×2+250 与 60000/0、客户端 65s/0 重试）、限流（40/60s、IP+session 分池、XFF 右→左）、入口保护（403/415/413/400/32KB）、健康检查字段与缓存策略、`runId` 生成与旧档兼容、`focusCount` 回填、`habitHistory` 最近 6 条、作用域隔离、IME/快捷键/帮助模态、浏览器目标 CSS 回退、`deploy.sh` 事务与 `.previous` 语义、`npx --yes esbuild@0.28.2` 固定版本。未发现文档宣称与实现不符的阻断项（一处措辞含糊见第 5 节 L-2）。

---

## 3. 两仓与发布物一致性

### 3.1 源码 / 测试 / 配置 / 文档一致性

- 排除允许差异（`.git`、`node_modules`、`dist`、`dist-win7`、`.superpowers`、`.agent-teams`、`.deploy`、`.env`、`README-win7.md`、`dist-win7.zip`、日志）后，主仓与 Win7 **249 / 249 个文件 SHA256 完全一致**；`ONLY_MAIN`/`ONLY_WIN7`/`DIFF` 均为空。
- 文本文件 CRLF 扫描：两仓 `CRLF_FILES=0`（主仓与 Win7 均为 LF）；`git check-attr` 确认 `deploy/cloud/deploy.sh` 为 `text: set, eol: lf`，`README.md`/`README-win7.md` 为 `text: auto, eol: lf`。
- `.gitattributes` 两仓一致（`* text=auto eol=lf`、`*.sh text eol=lf`、`*.bat/*.cmd eol=crlf`、媒体/字体/压缩包 binary）；`.gitignore` 两仓一致（含 `dist-win7/`、`dist-win7.zip`；`.env` 忽略保留 `!.env.example`）；`.env.example` 两仓 SHA256 一致（`LLM_TIMEOUT_MS=60000`、`LLM_MAX_RETRIES=0`、`TRUSTED_PROXIES=` 及预算注释）。

### 3.2 `dist` 与当前源码构建一致

- 主仓与 Win7 均在本轮由当前源码重新 `npm run build`，产出完全一致：
  - `dist/index.html` SHA256 `064D5E827BBA54A43E0CFECB57EF88BD43D6DF01448C4AE634044B1F05AA6C2D`
  - `dist/assets/index-0MTnKXmm.css` SHA256 `D2B78294739A08009DCB19133B7279D3BC3631BFE07FBD28D8FE54619037FAED`
  - `dist/assets/index-CccP_1EI.js` SHA256 `C0D0CCEB84CD7ACE67B5404D9F6B4E76C6590D554F5422D50908AA34222C0B2B`
  - `dist/intro/first-person.mp4` SHA256 `1810CC59820CFEA9BF00B3EA4277C00106C99653B8DC853D6F5615AC17E20616`
- 主/win7 `dist` 4 个文件逐一 `SAME`。

### 3.3 `dist-win7.zip`

- 文件 SHA256：`467C521767573028860CF989D855FF746242E2D450BFA0F53D8E0B72703818D7`，大小 `7543441` 字节。
- 条目共 5 个，全部与 Win7 `dist`/`README-win7.md` 当前文件哈希一致：
  - `index.html`（681 B）`OK`
  - `assets/index-0MTnKXmm.css`（71184 B）`OK`
  - `assets/index-CccP_1EI.js`（458652 B）`OK`
  - `intro/first-person.mp4`（7383530 B）`OK`
  - `README-win7.md`（11665 B）`OK`（SHA256 `49582CA4084728E6E8F1061809D59691BEC9289605E71AECD6FA33B52D25056D`）
- 不含旧 bundle（`assets/` 仅当前两个文件；旧 `index-BvgeRfGM.css`/`index-DRtt2nzJ.js` 不在包内）、`.env`/`.env.example`、API Key、`node_modules/`、源码、`docs/`、`.git/`、`.map`（条目扫描 `NONE`）。
- 功能串在包内 `assets/index-CccP_1EI.js` 全部 `FOUND`：`quickMode`、`rescueUsed`、`habitHistory`、`coach`、`今日挑战`、`专家模式`、`短训`。
- 发布包内 `README-win7.md` 与仓库 `README-win7.md` 哈希一致。

### 3.4 `README-win7.md` 敏感信息清理

- 全文正则扫描结果：
  - 内网/回环 IPv4：仅 `127.0.0`（本地示例 `127.0.0.1`）；公网/保留 IPv4 仅 `0.0.0.0`（`HOST=0.0.0.0` 配置说明）；无 `10.x`/`192.168.x`/`172.16-31.x` 内网地址；
  - HTTP(S) URL：仅 `http://127.0.0.1:%d/`、`http://127.0.0.1:8080/`、`http://127.0.0.1:8787/api/health`、`http://localhost:8080/`，无真实外网/生产端点；
  - 模型名：`deepseek|gpt|qwen|claude|glm|moonshot|kimi|ernie|gemini` 命中 0；
  - `CAC-Claw` / `.dsh` / `agent-teams` / `wechat-gateway`：0；
  - `dpapi` / `Data Protection API`：0；
  - 密钥位置/路径：0；`sk-...` 形 Key 字面量：0。
- 内容核对：包含 `.env` 创建/HOST/防火墙/验证步骤、超时重试与 400 输出上限、Python 3.8 MIME 风险与显式 MIME 脚本、发布包重建与校验命令、Chrome 109/Firefox 115 兼容说明、Sensitive/限制说明；仅引用本地目录示例 `D:\LLM模拟器` 与占位符 `<LAN主机IP>`。

### 3.5 仓库卫生与待提交文件

- 主仓 HEAD `f351cef` 未变；`git status --porcelain`：92 modified + 32 untracked = 124 项；未跟踪包含 `.gitattributes`、`deploy/cloud/verify-rollback.sh`、3 份 2026-12-14/15 计划、3 份 spec、`server/clientIp.ts`、`src/engine/{coach,modes,persona,rescue,routes,runId}.ts`、`src/ui/{keyboard.ts,hooks/usePrefersReducedMotion.ts,components/HabitTrend.tsx,ModalDialog.tsx,TabList.tsx}` 及新增测试/harness。
- Win7 HEAD `f351cef` 未变；`git status --porcelain`：216 modified + 33 untracked = 249 项（额外未跟踪为 `README-win7.md`）；两仓均未 commit/push，待人工提交。
- `package.json`/`package-lock.json` 两仓均为 `version 2.0.0`、`engines.node >= 20.6`，`README.md` 首部与「Agent 内部 2.0」、技术栈/存档版本 2/命令说明已更新；`deploy/cloud/README.md` 已更新事务回滚、`TRUSTED_PROXIES`、转发头与固定 esbuild 版本。

---

## 4. 最终 diff 独立审阅

- **范围与归属**：工作树 diff 覆盖三批已落盘文档对应的改动：
  1) `docs/superpowers/plans/2026-12-14-comprehensive-review-remediation.md`（10 项：入口防护、接地、失效事实词表、依赖升级、健康恢复、无障碍 ModalDialog/TabList、复盘文案、计分上限、事件裁剪、部署暂存）；
  2) `docs/superpowers/plans/2026-12-14-gameplay-expansion.md`（路线/教练/应急修正/每日/专家/短训/性格/习惯趋势/快速模式等玩法扩展）；
  3) `docs/superpowers/specs/2026-12-15-review-fixes-design.md` + `plans/2026-12-15-review-fixes.md`（t1/t2/t3 修复）与 t4 文档、t6 Win7 同步/打包。
- 逐项核对改动文件均落在对应任务 inScope 内；未发现并行会话残留、冲突标记（`<<<<<<<`/`=======`/`>>>>>>>`）或临时调试输出/开关。t2 的 `.env.example` 因团队工具把 `.env` 前缀路径误判为 outOfScope 而未列入其 changedPaths，但文件内容、两仓一致性与测试（`tests/server/env.test.ts`、`llmBudget.test.ts`）均覆盖，无遗漏。
- **测试是否固化错误规格**：重点复核被修改的旧断言：
  - `tests/engine/persona.test.ts` 删除旧的 `-6` 断言，改为规格要求的 `-2`；`tests/levels/level1.test.ts` 92→93（cautious 不再对说话额外 −2）、`tests/levels/level4.test.ts` 53→52 / 58→66（expert 具体 +4 总信任、模糊 −5 总信任）均与规格及代码计算一致；
  - `tests/engine/lexicon.test.ts` 从「剔除失效条目」改为「保留失效事实条目、由接地集合判违规」，与 2026-12-14 修复设计第 3 项一致；
  - `tests/server/suggestReply.test.ts` 合法样例改为完整 label/冒号后核心文案，是接地收紧后的真实合法输入；
  - 新增测试均为先红后绿回归（t1/t2/t3 执行记录），断言对象为行为/输出而非实现细节；未发现为通过而放宽安全或计分断言的固化错误。
- **越界/静默异常**：无新增静默 `catch`/`except`（见 §2.6）；`server/http.ts` 静态 catch 返回 403、`server/provider.ts` catch 映射为明确失败码；无新增依赖/未锁定版本；无 `.env`、密钥、构建物入库（`dist-win7.zip` 仅位于 Win7 副本且被 `.gitignore` 忽略）。
- **已知说明**：`tests/setup.ts` 对 jsdom 的 `HTMLDialogElement.showModal/close` 做了测试用 polyfill，并模拟 `Escape → cancel`；因此原生 dialog 的焦点陷阱/背景 inert 由真实浏览器保证，自动化仅覆盖到 `open`/焦点归还/Esc 回调层面（规格 §三.10 已写入手工验证步骤，见第 6 节）。

---

## 5. 未关闭问题 / 观察项（均非阻断）

| ID | 严重级别 | 位置 | 问题与证据 | 影响 / 建议 |
|---|---|---|---|---|
| L-1 | 低（测试命名） | `tests/server/ratelimit.test.ts:131` | 测试标题仍为「桶数达到硬上限后拒绝新桶，不继续增长内存」，但断言已改为「满容量时新桶淘汰最旧桶后仍可被服务」（`check('c')`/`check('d')` 为 `ok:true`、`size()<=2`） | 无功能影响；建议后续把标题改为「满容量淘汰旧桶、新桶仍可服务」以免误导审阅者 |
| L-2 | 低（文档措辞） | `README.md:113` | 写「应急修正…与普通撤回相互独立」，而 `docs/superpowers/specs/2026-12-15-review-fixes-design.md` §一.1 明确：次数独立但**快照唯一**——救援会消费 `undo.snapshot`，修正后立即不能撤回，下一步成功后才重新可撤回（代码 `src/engine/rescue.ts:33` 与 `tests/engine/rescue.test.ts:84-112` 均按 spec 实现） | 用户可能误解为「救援后仍可立即撤回」；建议后续在 README 补充一句「救援会消耗上一步快照：救援后立即不可撤回，但普通撤回次数不变；下一步成功后恢复可撤回」。代码与测试无需修改 |
| L-3 | 低（验证环境限制） | `tests/setup.ts:60-86`；`docs/superpowers/specs/2026-12-15-review-fixes-design.md:386-394` | jsdom 不支持原生 `<dialog>.showModal()`，测试用 polyfill 模拟 `open` 与 Esc→cancel；原生对话框的焦点陷阱/背景 inert 及 Chrome 109/Firefox 115 的视觉动效节奏无法在 jsdom 中自动化验证 | 自动化已覆盖 dialog 标记/焦点归还/Esc 回调与 CSS 产物静态断言；建议按 spec §三.10 步骤在 Chrome 109 / Firefox 115 做一次人工确认（不影响本轮自动化验收结论） |
| L-4 | 低（本地清理） | 主仓 `.deploy/`（gitignored） | 存在 2026-12-14 16:09 的旧 staging：`dist/assets/index-BvgeRfGM.css`、`index-DRtt2nzJ.js` 与 `agent-internals-v3-dist.tar.gz`；不属于当前 `dist`/`dist-win7.zip`，未被构建或发布引用 | 不影响两仓源码与发布包；建议发布前清理该本地目录，避免误用旧 tarball 部署 |

无严重/高/阻断级未关闭问题。

---

## 6. 未自动化 / 人工确认项

- 原生 `<dialog>` 焦点陷阱与背景 inert、Chrome 109 / Firefox 115 下动画节奏与视觉样式（扫描线/脉冲/打字机/徽章翻转/面板飞入）需按 `docs/superpowers/specs/2026-12-15-review-fixes-design.md` §三.10 与 `README-win7.md`「浏览器」小节做一次目标浏览器人工确认；本轮已通过 jsdom a11y/键盘测试与生产 CSS 静态扫描验证可实现性。
- 真实付费 LLM 端到端与真实云端部署按团队约束未执行；本轮通过 fake fetch 测试、`verify-rollback.sh`（93 项断言）与 Git Bash 语法检查覆盖。

---

## 7. 结论

**通过。** 主仓与 Win7 副本的 `npm test`（76 文件 566 客户端测试 + 18 文件 177 服务端测试）、`npm run typecheck`、`npm run build`、`npm audit`/`npm audit --omit=dev`（0 漏洞）全部通过；关键回归场景逐项有代码、测试与独立探针证据；两仓 249 个产品文件 SHA256 一致且全 LF，`dist` 与当前源码构建一致，`dist-win7.zip`（SHA256 `467C5217…18D7`）仅含最新 5 个文件且哈希与 `dist`/README 一致、功能串齐全、无旧 bundle/敏感文件，`README-win7.md` 敏感信息清理通过；最终 diff 在范围内、无并行残留与新增静默异常、测试未固化错误规格。仅余第 5 节 4 条低风险观察项与第 6 节人工浏览器确认项，均不阻断本次修复验收。

---

### 附：本报告与探针文件

- 本报告：`.superpowers/sdd/llm-sim-review-fixes/verification-report.md`
- 只读验证探针：`.superpowers/sdd/llm-sim-review-fixes/verify-probe.ts`（仅调用业务导出函数，不写业务源码；运行 `npx tsx .superpowers/sdd/llm-sim-review-fixes/verify-probe.ts` 输出 19/19 PASS）
