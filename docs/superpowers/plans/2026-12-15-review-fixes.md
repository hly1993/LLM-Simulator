# 2026-12-15 双仓审阅修复计划

## Goal

按 2026-12-15 双仓审阅逐项修复引擎/计分/教练/短训/性格/存档缺陷（t1）与服务端/LLM/部署缺陷（t2），后续任务在同一计划追加前端、Win7 发布修复。每条先写失败回归测试，再最小实现，保持确定性计分与旧存档兼容。

## Architecture

- 引擎保持纯函数：除每局 runId 生成（`src/engine/runId.ts`）外，不引入随机/时间/存储/网络；`applyAction` 不修改入参，相同 `(level, seed, actionSeq)` 计分与状态（忽略 runId）可复现。
- 累计型目标不再依赖会被裁剪的事件流：`GameStats.focusCount` 持久化在 `GameState.stats` 与撤销快照中，存档 schema 向后兼容。
- 教练输出必须通过 `canApply` 校验，按「动作 + 失败回退」模型构造，知识库工具按前置链选择可执行步骤。
- 进度写入只由通过且有星级的结算触发最佳成绩与解锁。

## Tech Stack

TypeScript 5.7 + Vitest 4（jsdom）+ React 18 客户端；无新增依赖。

## Spec

- `docs/superpowers/specs/2026-12-15-review-fixes-design.md`（本任务章节：引擎 / 计分 / 教练 / 短训 / 存档）

## Global Constraints

- 仅修改 inScope：`src/engine`、`src/levels`、`src/storage`、`tests/engine`、`tests/levels`、`tests/storage`、`tests/helpers`、上述新 spec 与 plan。
- 不改 UI / 服务端 / LLM / 部署 / Win7 仓 / `.env`；不 commit/push；不调用真实付费 LLM；不真实部署。
- 每个修复先补/改失败测试并观察失败，再实现；不保留固化错误规格值的断言。

## 任务

### 1. 规格与计划落盘

- Files：`docs/superpowers/specs/2026-12-15-review-fixes-design.md`、`docs/superpowers/plans/2026-12-15-review-fixes.md`
- 改法：写清 7 项缺陷的根因、设计语义与验收。
- 验证：人工回读与代码一致。
- 预期：文档存在，后续 TDD 按此执行。

### 2. 失败回归测试（先于实现）

- Files：`tests/engine/rescue.test.ts`、`tests/engine/persona.test.ts`、`tests/engine/modes.test.ts`、`tests/engine/evaluate.test.ts`、`tests/engine/engine.test.ts`、`tests/engine/coach.test.ts`（新建）、`tests/storage/progress.test.ts`、`tests/storage/save.test.ts`、`tests/levels/level4.test.ts`
- 改法：
  - rescue：最后一步致命可 `canRescue`；救援后快照消费、`undo.used/count` 不变、下一步后可撤回；普通撤回不阻止救援。
  - coach：淘汰槽位动作可 `canApply` 且不引用淘汰槽；schema 分支；文件/序列/约束/隐藏目标；L6 向量链可达。
  - modes：eviction 短训曲线球触发后 `activeObjectives` 仅短训目标 + 路线，无 `L2-*`。
  - persona：cautious 说话 0；expert 具体短问 +2、模糊 −2；L4 用两个无效问题验证信任门槛。
  - evaluate：200 次 schema 错误后 `focusedAtLeast` 必需目标/路线仍成立。
  - progress：失败/0 星不写 best、不解锁，不阻止通过成绩覆盖。
  - engine：不同局 runId 不同、非 seed 格式；相同 seed rng/计分可复现；显式 runId 生效；纯度测试仅放行 `runId.ts` 的 crypto。
  - save：runId 往返；缺 `focusCount` 的旧档通过校验并由事件推导。
- 验证：`npm run test:client -- tests/engine tests/levels tests/storage`（预期新测试失败且失败点与根因一致）。
- 预期：实现前红灯集中在上述断言。

### 3. 救援规则与交互语义

- Files：`src/engine/rescue.ts`、`tests/engine/rescue.test.ts`
- 改法：移除 `canRescue` 的 `step < maxSteps` 条件；保持快照消费与 `undo.used/count` 不变；测试固化语义。
- 验证：`npm run test:client -- tests/engine/rescue.test.ts`。
- 预期：救援相关测试全绿；最后一步致命可恢复。

### 4. 行动教练可执行化

- Files：`src/engine/coach.ts`、`tests/engine/coach.test.ts`
- 改法：`canApply` 筛选 + 候选回退；淘汰分支改用仍在窗口的非系统槽；补全 `actionForObjective` 谓词映射；知识库工具前置链（build_index → vector_search → view_chunk）；导出 `actionForObjective` 供单测。
- 验证：`npm run test:client -- tests/engine/coach.test.ts tests/engine/routes.test.ts`。
- 预期：全部教练动作（非 tab）`canApply` 返回 null；淘汰/schema/目标/向量可达性测试通过。

### 5. 短训曲线球目标清理

- Files：`src/engine/modes.ts`、`tests/engine/modes.test.ts`
- 改法：短训曲线球 `extraObjectives: []`，`expireObjectiveIds` 仅保留短训目标 id（eviction 保留 `DRILL-EVICTION-O3`）。
- 验证：`npm run test:client -- tests/engine/modes.test.ts`。
- 预期：曲线球触发后无 L2 目标泄漏。

### 6. 用户性格对齐规格

- Files：`src/engine/persona.ts`、`tests/engine/persona.test.ts`、`tests/levels/level4.test.ts`
- 改法：cautious 说话惩罚移除；expert 模糊 −2；具体性用疑问标记 + 模糊词 + 去停用词后实质内容启发式；更新受影响断言。
- 验证：`npm run test:client -- tests/engine/persona.test.ts tests/levels/level4.test.ts`。
- 预期：persona 与规格一致，L4 信任门槛仍可验证。

### 7. 聚焦累计计数持久化与旧档兼容

- Files：`src/engine/types.ts`、`src/engine/engine.ts`、`src/engine/actions/focus.ts`、`src/engine/evaluate.ts`、`src/engine/debrief.ts`、`src/storage/save.ts`、`tests/engine/evaluate.test.ts`、`tests/storage/save.test.ts`
- 改法：`GameStats.focusCount`；focus handler 递增；evaluate/debrief 读取；save 校验可选、revive 规范化（状态与 undo 快照，缺省从事件推导）。
- 验证：`npm run test:client -- tests/engine/evaluate.test.ts tests/storage/save.test.ts`。
- 预期：事件裁剪后累计目标仍成立；旧档兼容。

### 8. 最佳成绩写入门槛

- Files：`src/storage/progress.ts`、`tests/storage/progress.test.ts`
- 改法：仅 `result.passed && result.stars >= 1` 更新 `best` 与解锁；习惯历史保持记录。
- 验证：`npm run test:client -- tests/storage/progress.test.ts`。
- 预期：失败/0 星不写最佳、不解锁、不阻挡通过覆盖。

### 9. 每局唯一 runId / session

- Files：`src/engine/runId.ts`（新建）、`src/engine/engine.ts`、`tests/engine/engine.test.ts`、`tests/storage/save.test.ts`
- 改法：`createRunId` 使用 Web Crypto 生成 `run-<uuid>`；`createGame` 默认使用；显式 `runId` 优先；更新纯度测试仅放行该模块 crypto；补不同局/可复现/往返测试。
- 验证：`npm run test:client -- tests/engine/engine.test.ts tests/storage/save.test.ts`。
- 预期：runId 每局不同且非 seed 派生，rng/计分确定性不变。

### 10. 收口验证与文档勾选

- Files：上述全部。
- 改法：回读 diff 确认仅 inScope；更新本计划勾选与证据。
- 验证：
  - `npm run test:client -- tests/engine tests/levels tests/storage`
  - `npm run typecheck:client`
- 预期：两条命令均退出码 0，测试全绿。

## 执行记录（t1，2026-12-15）

- [x] 1. 规格与计划落盘：新增本设计/计划文档。
- [x] 2. 失败回归测试：先运行 `npm run test:client -- tests/engine tests/levels tests/storage` 得到 21 处失败，覆盖末步救援、cautious/expert、L4 信任、短训曲线球泄漏、`focusCount`、失败成绩写入、runId、教练淘汰/文件/序列/向量链等预期失败点。
- [x] 3. 救援：`canRescue` 去掉 `step < maxSteps`；新增末步致命、快照消费、次数独立测试；设计与测试明确「次数独立、快照消费、修正后立即不可撤回」。
- [x] 4. 教练：`coach.ts` 全部动作经 `canApply` 筛选；淘汰分支改用仍在窗口的非系统槽；导出并覆盖 `actionForObjective` 全谓词；知识库前置链 `build_index → vector_search → view_chunk`。
- [x] 5. 短训：`createDrillLevel` 清空 `extraObjectives`，`expireObjectiveIds` 仅保留短训目标（eviction 为 `DRILL-EVICTION-O3`）；曲线球触发后只余短训目标 + 路线。
- [x] 6. 性格：cautious 说话 0；expert 模糊 −2、具体启发式判定；更新 `persona.test.ts`、`level4.test.ts`、`level1.test.ts` 旧值断言。
- [x] 7. 聚焦累计：新增 `GameStats.focusCount`，focus 递增、evaluate/debrief 读取；存档缺省兼容、`reviveRun` 对状态与 undo 快照从事件推导回填；200 次 schema 错误回归测试通过。
- [x] 8. 最佳成绩：`recordResult` 仅在 `passed && stars >= 1` 更新 best/解锁；失败/0 星/覆盖测试通过。
- [x] 9. runId：新增 `src/engine/runId.ts`（Web Crypto v4 UUID，带 getRandomValues 与无安全随机源兜底）；`createGame` 默认随机、显式 runId 保留；存档往返与旧档兼容测试通过。
- [x] 10. 收口验证：
  - `npm run test:client -- tests/engine tests/levels tests/storage`：39 个测试文件、348 个测试全部通过（退出码 0）。
  - `npm run typecheck:client`：通过（退出码 0）。
  - 额外运行完整客户端 `npm run test:client`：72 个测试文件、519 个测试全部通过。

## t2：服务端 / LLM / 部署修复

### Spec

- `docs/superpowers/specs/2026-12-15-review-fixes-design.md` §二（6 项：反代 IP/同源、接地收紧、超时取消预算、健康恢复、限流桶、部署事务）

### Global Constraints（t2）

- 仅修改 inScope：`server/`、`src/llm/`、`shared/`、`deploy/`、`.env.example`、`tests/server/`、`tests/ui/llmClient.test.ts`、`tests/ui/suggestions.test.tsx`、`tests/ui/contract.test.ts`、本 spec/plan。
- 不改 `src/engine`、`src/levels`、`src/storage`、`src/ui`、`src/App.tsx`、`src/styles`、`../LLM模拟器-win7`、`.env`；不 commit/push、不调用真实付费 LLM、不真实云部署。
- 每个修复先补失败测试并确认失败点与根因一致，再实现。

### 任务（t2）

1. **规格与计划落盘**
   - Files：本 spec §二、本 plan。
   - 改法：写清 6 项缺陷根因、边界语义与验收。
   - 验证：人工回读与代码一致。
   - 预期：文档先于实现。

2. **失败回归测试（先于实现）**
   - Files：`tests/server/proxy.test.ts`（新）、`tests/server/schema.test.ts`、`tests/ui/llmClient.test.ts`、`tests/server/ratelimit.test.ts`、`tests/server/provider.test.ts`、`tests/server/http.test.ts`、`tests/server/llmBudget.test.ts`（新）、`tests/server/package.test.ts`
   - 改法：
     - 代理：`resolveClientIp`/`parseTrustedProxies` 单元 + 反代限流分桶 + 伪造头 + Origin/XFP 多跳/端口。
     - 接地：服务端 2 字片段夹带断言、完整 label 夹带断言、5.5 拆分、全角编造数字；客户端同分句 label+断言、小数/全角绕过、本地 label 候选保留。
     - 超时/重试/健康：客户端超时不重试（即使 `retries:1`）、200 fallback→live；server provider abort 不重试、并发上限；route/真实 HTTP 断开 abort 上游；预算静态一致性。
     - 限流：满容量新桶可服务、IP/session 池独立、无全表扫描静态断言。
     - 部署：静态断言 trap/rollback/本次 `.previous` 清理；失败模拟脚本。
   - 验证：`npm run test:server`、`npm run test:client -- tests/ui/llmClient.test.ts tests/ui/suggestions.test.tsx tests/ui/contract.test.ts`。
   - 预期：新增断言在实现前失败，失败点与缺陷一致。

3. **可信代理 IP 与同源校验**
   - Files：`server/clientIp.ts`（新）、`server/http.ts`、`server/env.ts`、`.env.example`、`deploy/cloud/nginx-agent-internals.conf`、`tests/server/proxy.test.ts`、`tests/server/http.test.ts`、`tests/server/env.test.ts`、`tests/server/package.test.ts`
   - 改法：loopback/`TRUSTED_PROXIES` 信任；XFF 右向左跳过代理取真实客户端，X-Real-IP 回退，直连忽略转发头；POST 限流用解析 IP；仅受信代理信任 X-Forwarded-Proto（多跳首项）；Host/Origin 规范化比较；Nginx `Host $http_host`。
   - 验证：`npm run test:server -- tests/server/proxy.test.ts tests/server/http.test.ts tests/server/env.test.ts tests/server/package.test.ts`。
   - 预期：反代按真实 IP 分桶、直连/CLI/测试兼容、伪造头无效、多跳/非默认端口合法请求通过。

4. **输出接地收紧（服务端 + 客户端）**
   - Files：`server/validate.ts`、`src/llm/request.ts`、`tests/server/schema.test.ts`、`tests/server/suggestReply.test.ts`、`tests/server/fallback.test.ts`、`tests/ui/llmClient.test.ts`、`tests/ui/suggestions.test.tsx`
   - 改法：数字 NFKC + `\d+(?:\.\d+)?` 完整 token；服务端要求完整 label/冒号后核心并在去 label 后无断言残留（分句）；客户端未核验分句仅允许 label 精确引用与本地/服务端回退模板；更新受影响的合法样例文案。
   - 验证：`npm run test:server -- tests/server/schema.test.ts tests/server/suggestReply.test.ts`、`npm run test:client -- tests/ui/llmClient.test.ts tests/ui/suggestions.test.tsx`。
   - 预期：反例拒绝、本地标签候选保留、既有合法路径通过。

5. **超时/重试预算、断开取消、并发上限与健康检查**
   - Files：`shared/limits.ts`、`server/env.ts`、`server/provider.ts`、`server/http.ts`、`server/routes.ts`、`src/llm/client.ts`、`.env.example`、`tests/server/provider.test.ts`、`tests/server/http.test.ts`、`tests/server/llmBudget.test.ts`、`tests/ui/llmClient.test.ts`
   - 改法：服务端常量/预算注释；`.env.example` 60000/0；客户端 65s 超时/0 重试、超时/网络不重试 POST（5xx 显式 retry 保留）；provider signal 取消上游、不重试、并发上限；真实 HTTP 断开触发 AbortController；health 只缓存 live。
   - 验证：`npm run test:server -- tests/server/provider.test.ts tests/server/http.test.ts tests/server/llmBudget.test.ts`、`npm run test:client -- tests/ui/llmClient.test.ts`。
   - 预期：预算一致、超时只发一次、断开撤销上游、200 fallback 后可恢复 live。

6. **限流桶容量**
   - Files：`server/limits.ts`、`tests/server/ratelimit.test.ts`
   - 改法：IP 池与 session/兼容池分离、各容量 `maxBuckets`、Map LRU O(1) 命中刷新与满容量淘汰最旧、惰性过期；移除全表扫描与全局拒绝。
   - 验证：`npm run test:server -- tests/server/ratelimit.test.ts`。
   - 预期：满容量新桶可服务、有界内存、IP/session 互不挤出、无全表扫描。

7. **部署脚本事务回滚与文档**
   - Files：`deploy/cloud/deploy.sh`、`deploy/cloud/README.md`、`deploy/cloud/verify-rollback.sh`（新）、`tests/server/package.test.ts`
   - 改法：trap EXIT 事务化所有切换步骤；开始清理 `.previous` 并按本次是否存在记录标志；回滚容错幂等；成功保留本次备份；README 固定 esbuild 版本并说明事务/代理/超时；沙箱失败模拟脚本覆盖 python/nginx-t/restart/reload/health 与过期 `.previous`。
   - 验证：`bash -n deploy/cloud/deploy.sh`（Git Bash）、`bash deploy/cloud/verify-rollback.sh`（Git Bash）、`npm run test:server -- tests/server/package.test.ts`。
   - 预期：语法通过、各失败点恢复旧状态、无 stale `.previous` 回归。

8. **收口验证与记录**
   - Files：上述全部。
   - 改法：回读 diff 仅 inScope；记录执行结果与证据。
   - 验证：`npm run test:server`；`npm run test:client -- tests/ui/llmClient.test.ts tests/ui/suggestions.test.tsx tests/ui/contract.test.ts`；`npm run typecheck`；`bash -n deploy/cloud/deploy.sh`。
   - 预期：全部退出码 0。

## 执行记录（t2，2026-12-15）

- [x] 1. 规格与计划落盘：spec 追加 §二（6 项设计与验收），plan 追加 t2 任务与约束。
- [x] 2. 失败回归测试先落盘并确认红灯：
  - 新增 `tests/server/proxy.test.ts`、`tests/server/llmBudget.test.ts`，扩展 `schema/ratelimit/provider/http/env/package` 与 `tests/ui/llmClient.test.ts`、`suggestions.test.tsx`。
  - 实现前运行：`npm run test:server` 8 个文件 / 18 个测试失败（缺 clientIp 模块、2 字片段与完整 label 夹带断言放行、5.5/全角数字绕过、限流满容量拒绝/全表扫描、provider 取消/并发缺失、部署静态断言失败）；客户端定向 6 个失败（2 字缺省重试/超时重试、同分句 label+断言、5.9/全角 ８ 绕过、200 fallback 永久缓存）。
- [x] 3. 可信代理与同源：新增 `server/clientIp.ts`（loopback + `TRUSTED_PROXIES` IP/CIDR 信任、XFF 右→左跳过代理、X-Real-IP 回退、非法头忽略）；`server/env.ts` 增加 `trustedProxies`；`server/http.ts` 按解析 IP 限流，仅受信代理信任 `X-Forwarded-Proto` 首项，Host/Origin 规范化比较；Nginx `Host $http_host`；`.env.example` 增加 `TRUSTED_PROXIES=`。
- [x] 4. 接地收紧：服务端数字 NFKC + 完整 `\d+(?:\.\d+)?` token；建议改为完整 label/冒号后核心 + 分句脚手架残留检查（移除 2 字片段）；客户端 `curateSuggestions` 数字同规则，未核验分句只允许 label 精确引用/回退模板/脚手架；更新合法样例文案并保留本地 label 候选。
- [x] 5. 超时/重试/取消/并发/健康检查：`shared/limits.ts` 增加服务端预算常量；`.env.example` 改为 60000/0 并注释预算；客户端 `CLIENT_DEFAULT_TIMEOUT_MS=65000`、`CLIENT_DEFAULT_RETRIES=0`，超时/网络不重试 POST（显式 5xx 重试保留）；`provider.chat` 支持外部 signal，abort 上游且不重试，默认并发上限 8；真实 HTTP 与内存调用均可通过 `signal` 取消；health 仅缓存 live，200 fallback/失败可重探测。
- [x] 6. 限流桶：`server/limits.ts` 拆 ip/其它两池、各容量 `maxBuckets`，Map 近似 LRU O(1) 命中刷新与满容量淘汰最旧，移除全表扫描与全局拒绝，新增 `size()` 观测；测试覆盖满容量新桶可用、两池独立、静态无全表遍历。
- [x] 7. 部署事务：`deploy.sh` 改为 EXIT trap 事务（备份前清理旧 `.previous`、按当前是否存在记录标志、Python/Nginx/切换/`systemctl`/健康检查任一步失败回滚、回滚内部 `set +e` 容错、保留本次 `.previous`）；Python 路径支持 `NGINX_CONF` 覆盖；新增 `deploy/cloud/verify-rollback.sh` 沙箱模拟成功 + 6 个失败点 + 过期 `.previous` 场景。`deploy/cloud/README.md` 改为固定 `esbuild@0.28.2` 并说明非直接依赖、事务/代理/预算。
- [x] 8. 收口验证：
  - `npm run test:server`：18 个文件、177 个测试全部通过（退出码 0）。
  - `npm run test:client -- tests/ui/llmClient.test.ts tests/ui/suggestions.test.tsx tests/ui/contract.test.ts`：3 个文件、36 个测试全部通过（退出码 0）。
  - `npm run typecheck`：客户端 + 服务端通过（退出码 0）。
  - `bash -n deploy/cloud/deploy.sh`：通过（Git Bash 5.2，退出码 0）。
  - `bash deploy/cloud/verify-rollback.sh`：93 项断言全部通过（pass=93 fail=0）。

## t3：前端流程 / 键盘 IME / 无障碍 / 快速模式 / CSS 兼容

### Spec

- `docs/superpowers/specs/2026-12-15-review-fixes-design.md` §三（10 项：结算时序、每日/沙盒、作用域隔离、用户轮竞态、IME/键盘/帮助模态、记忆选择与禁用原因、快速模式动效、专家无建议、Win7 CSS、无障碍收口）

### Global Constraints（t3）

- 仅修改 inScope：`src/App.tsx`、`src/ui/`、`src/styles/`、`tests/ui/`、`tests/helpers/`、本 spec/plan。
- 不修改 `src/engine`、`src/levels`、`src/storage`、`server`、`src/llm`、`deploy`、`../LLM模拟器-win7`、`.env`；不 commit/push、不调用真实付费 LLM、不真实部署。
- 先写失败回归测试并确认失败点与缺陷一致，再实现；保留已有 v1/v2 存档兼容与离线可玩。

### 任务（t3）

1. **规格与计划落盘**
   - Files：本 spec §三、本 plan。
   - 改法：写清 10 项根因、设计语义、验收与手工验证步骤。
   - 验证：人工回读与代码一致。

2. **失败回归测试（先于实现）**
   - Files：`tests/helpers/appHarness.tsx`（新）、`tests/ui/appFlows.test.tsx`（新）、`tests/ui/useGameRace.test.tsx`（新）、`tests/ui/memory.test.tsx`（新）、`tests/ui/styles.test.tsx`（新）、`tests/ui/keyboard.test.tsx`、`tests/ui/a11y.test.tsx`、`tests/ui/GameScreen.test.tsx`、`tests/ui/ResultOverlay.test.tsx`、`tests/ui/habit.test.tsx`
   - 改法：
     - App 流程：L5 遭遇致命→刷新继续→应急修正→完成（habitHistory 1 条 / best 仅成功 / 失败不进 best / 1 星）；致命后回大厅明确结算；沙盒/每日通关回大厅记录 best/runs；每日重试保持 daily seed/标签、同日同关/跨日变化、下一轮确定性；非标准模式不写主线 habit/seenConceptCards/best；陈旧 activeLevelId 不串写习惯。
     - 竞态：延迟 simulateUser Promise 下，pending 期间新动作被阻止且状态不变，resolve 后回复落地；undo 后旧回复不落地。
     - 键盘/IME：Composer/ToolJsonEditor 组词 Enter 不发送/执行、正常 Enter 生效；Ctrl/Meta/repeat 快捷键无效；帮助为模态 dialog 且后台快捷键停用、Esc 关闭归还焦点。
     - 记忆：压缩后选择清空；淘汰后失效槽自动过滤且不会 invalid_target；think/speak/memory 禁用原因与 ActionDeck/Composer 一致。
     - 专家：无 suggestions 区域/建议按钮。
     - 样式：无 color-mix/:has、含 -webkit-mask-image、habit is-selected、[data-reduce-motion='true'] 规则；App 根节点属性随 quickMode/系统 reduced-motion 同步、手动开场/概念入口保留。
     - 无障碍：ModalDialog 关闭焦点归还（概念卡/帮助/结算）；TabList 回归。
   - 验证：`npm run test:client -- tests/ui`（预期新断言失败且失败点与根因一致）。

3. **结算时序与每日/沙盒/作用域（App + GameScreen + ResultOverlay）**
   - Files：`src/App.tsx`、`src/ui/screens/GameScreen.tsx`、`src/ui/components/ResultOverlay.tsx`、`src/ui/components/DebriefPanel.tsx`
   - 改法：pendingResult 延迟落盘与决定回调；onResult 仅通知；主线保存结束态 run 供刷新继续；ResultOverlay 增加「放弃修正」；沙盒/每日决定时才推进 run 并在结束/离开时记录一次 best/runs；每日重试走 startDaily、下一轮走确定性 seed、轮次 round+1；PlayMode 明确五种作用域；非标准关闭强制概念/隐藏 HabitCommit/忽略概念卡与习惯写入；主线结算使用 pending 作用域与 habit 快照。
   - 验证：`npm run test:client -- tests/ui/appFlows.test.tsx tests/ui/habit.test.tsx tests/ui/saveRoundTrip.test.tsx tests/ui/playthrough.test.tsx tests/ui/GameScreen.test.tsx tests/ui/ResultOverlay.test.tsx`。

4. **用户轮竞态（useGame）**
   - Files：`src/ui/hooks/useGame.ts`、`tests/ui/useGameRace.test.tsx`
   - 改法：pending ref 阻止 pending 期间新动作；runUserTurn 每次递增 userSeq；settle 校验；undo/rescue/reset 取消；UI pending 禁用原因。
   - 验证：`npm run test:client -- tests/ui/useGameRace.test.tsx`。

5. **IME / 键盘 / 帮助模态 / 记忆选择与禁用原因**
   - Files：`src/ui/keyboard.ts`（新）、`src/ui/components/Composer.tsx`、`src/ui/components/ToolJsonEditor.tsx`、`src/ui/components/ShortcutHelp.tsx`、`src/ui/hooks/useKeyboard.ts`、`src/ui/screens/GameScreen.tsx`、`src/ui/components/MemoryEditor.tsx`、`src/ui/components/ModalDialog.tsx`、`tests/ui/keyboard.test.tsx`、`tests/ui/memory.test.tsx`
   - 改法：isImeComposing + repeat；Composer/ToolJsonEditor 忽略组词/repeat Enter；useKeyboard 忽略 Ctrl/Meta/repeat/组词；ShortcutHelp 用 ModalDialog、GameScreen 帮助打开时停用全局键盘；memorySel 按当前 slots 过滤、压缩/丢弃成功清空；canApply 驱动压缩/丢弃可用性与原因、think/composer/memory 与 ActionDeck 共用禁用原因。
   - 验证：`npm run test:client -- tests/ui/keyboard.test.tsx tests/ui/memory.test.tsx tests/ui/a11y.test.tsx tests/ui/composer.test.tsx tests/ui/toolJsonEditor.test.tsx`。

6. **快速模式动效、专家无建议、CSS 兼容、无障碍收口**
   - Files：`src/App.tsx`、`src/ui/hooks/usePrefersReducedMotion.ts`（新）、`src/ui/screens/GameScreen.tsx`、`src/ui/components/HabitCommit.tsx`、`src/ui/components/ModalDialog.tsx`、`src/ui/components/DebriefPanel.tsx`、`src/styles/base.css`、`src/styles/layout.css`、`src/styles/components.css`、`tests/ui/styles.test.tsx`、`tests/ui/GameScreen.test.tsx`、`tests/ui/a11y.test.tsx`、`tests/ui/habit.test.tsx`
   - 改法：App 包装根节点 + GameScreen 根节点 `data-reduce-motion`；系统 reduced-motion 监听；CSS `[data-reduce-motion='true']` 关闭装饰动画；Composer `showSuggestions` 专家隐藏 SuggestionBar；color-mix → rgba 回退、-webkit-mask-image、HabitCommit is-selected class 替代 :has；ModalDialog 焦点归还。
   - 验证：`npm run test:client -- tests/ui/styles.test.tsx tests/ui/GameScreen.test.tsx tests/ui/a11y.test.tsx tests/ui/habit.test.tsx tests/ui/keyboard.test.tsx tests/ui/intro.test.tsx`。

7. **收口验证与记录**
   - Files：上述全部。
   - 改法：回读 diff 仅 inScope；记录测试/构建产物证据与手工验证清单。
   - 验证：`npm test`、`npm run typecheck`、`npm run build`；构建产物静态检查（无 color-mix/:has、含 -webkit-mask-image）。
   - 预期：全部退出码 0。

## 执行记录（t3，2026-12-15）

- [x] 1. 规格与计划落盘：spec 追加 §三（10 项设计/验收/手工验证步骤），plan 追加 t3 任务与约束。
- [x] 2. 失败回归测试先落盘并确认红灯：
  - 新增 `tests/helpers/appHarness.tsx`、`tests/ui/appFlows.test.tsx`、`tests/ui/useGameRace.test.tsx`、`tests/ui/memory.test.tsx`、`tests/ui/styles.test.tsx`；扩展 `keyboard.test.tsx`、`a11y.test.tsx`、`GameScreen.test.tsx`。
  - 实现前定向运行 7 个测试文件：33 failed / 26 passed，失败点与缺陷一一对应（结算前已写 habitHistory、缺少放弃修正、沙盒/每日通关未记录、每日重试变沙盒、非标准 HabitCommit/概念卡泄漏、竞态动作未被阻止、IME/repeat/帮助模态断言失败、memorySel 残留与禁用原因缺失、专家建议未隐藏、CSS 回退/根节点标记缺失）。
- [x] 3. 结算时序与每日/沙盒/作用域：
  - `App.tsx` 引入 `pendingResult`（作用域/关卡/结果/habit 快照/sandboxRun 快照）与 `onResultDecision` 决策流：`onResult` 仅通知；`rescue` 丢弃 pending 不落盘；`decline`/`retry`/`exit`/`next` 才提交；主线 `onStateChange` 落结束态 run 支撑刷新继续；`ResultOverlay` 增加「放弃修正」（`rescue-decline`）；主线结算按结果出现时 habit 快照评估并保留面板期间新承诺。
  - `PlayMode` 明确 `standard|sandbox|daily|expert|drill`；每日重试走 `startDaily` 保持 daily seed/标签，下一轮沿用确定性沙盒 seed；通关后回大厅/重试/失败结束时按每场 run 记录一次 `recordSandboxRun`；轮次展示统一 `round + 1`。
  - 非标准作用域关闭强制概念卡、隐藏 `HabitCommit`/关闭习惯写入与概念记录；`committedHabitId`/reminder/previousHabit 仅在主线作用域启用；主线 levelId 取自待结算 state。
- [x] 4. `useGame` 竞态：`pendingUserTurnRef` 在用户轮未落地时阻止 `act` 新动作（不改状态），`runUserTurn` 每次入口递增 `userSeq`，undo/rescue/reset 取消在途请求；`GameScreen` 在 pending 期间统一禁用动作并展示「等对方回复后再行动。」。
- [x] 5. IME/键盘/帮助/记忆：
  - 新增 `src/ui/keyboard.ts`（`isImeComposing` = nativeEvent.isComposing / keyCode 229），Composer 与 ToolJsonEditor 忽略组词与 repeat Enter；`useKeyboard` 忽略 Ctrl/Meta、repeat、组词。
  - `ShortcutHelp` 改用 `ModalDialog` 原生 dialog 模态并设 `role="dialog"`，帮助打开时停用全局键盘、焦点在关闭按钮、关闭归还焦点。
  - `memorySel` 按当前 `view.slots` 派生过滤 + effect 同步；压缩/丢弃成功清空；MemoryEditor 压缩/丢弃可用性与原因由 `canApply` 驱动；Think/Composer/MemoryEditor 禁用原因与 ActionDeck 共用。
- [x] 6. 快速模式/专家/CSS/无障碍：
  - 新增 `usePrefersReducedMotion`；`App` 包装根节点 `.app-root` 与 `GameScreen` 根节点同步 `data-reduce-motion`（quickMode/存档 reduceMotion/系统媒体查询并集）；`base.css` 与 `components.css` 增加 `[data-reduce-motion='true']` 全量压缩与装饰动画 `animation:none`；开场组件位于包装之外，手动重看开场与概念卡入口保留。
  - `Composer` 增加 `showSuggestions`，专家模式隐藏整个 `SuggestionBar`（采纳/编辑/忽略/换一批/被拒列表）。
  - Chrome 109/Firefox 115：`.vector-item` `color-mix` 改 `rgba(14,21,38,0.82)`；`.title__grid` 补 `-webkit-mask-image`；`HabitCommit` 渲染 `is-selected` class 替代 `:has()`；补 `.timeline::-webkit-scrollbar` 与 `-webkit-backdrop-filter` 回退。
  - `ModalDialog` 记录打开前焦点并在卸载/关闭时归还（仍连接且非 body 时）；概念卡/结算/帮助共用。
- [x] 7. 收口验证：
  - `npm test`：客户端 76 文件 566 测试全部通过；服务端 18 文件 177 测试全部通过（退出码 0）。
  - `npm run typecheck`：客户端 + 服务端通过（退出码 0）。
  - `npm run build`：通过（退出码 0）；`dist/assets/index-0MTnKXmm.css` 静态检查：`color-mix`=0、`:has(`=0、`-webkit-mask-image`/`mask-image` 均在、`habit__option.is-selected`、`data-reduce-motion`、`::-webkit-scrollbar`、`-webkit-backdrop-filter` 均在，`.vector-item` 背景为 `#0e1526d1`（rgba 回退压缩结果）。
  - jsdom 无法验证的原生 dialog 焦点陷阱/inert 与 Chrome 109/Firefox 115 视觉检查，已在 spec §三.10 写入可复现手工验证步骤（待独立验证/人工按步骤执行）。

## Win7 实机验证后续修复（2026-12-15）

- [x] 1. 问题定位：从 Win7 调用 live `/api/suggest-reply` 连续 `invalid_output`；直接抓取上游输出为合法 JSON，但自然改写命中不了 `groundedInLabels`；确认客户端/服务端校验都要求逐字 label。
- [x] 2. 先写失败测试：`tests/server/prompts.test.ts` 增加逐字 label/模板/数字来源断言，修复前红。
- [x] 3. 实现：`server/prompts.ts` 的 `buildSuggestPrompt` 增加第 5/6 条约束并重排 JSON 规则；未放宽 `validateSuggestionOutput` / `curateSuggestions`。
- [x] 4. 验证：`npm run test:server -- tests/server/prompts.test.ts tests/server/suggestReply.test.ts tests/server/schema.test.ts`（52 tests）；`npm run test:server`（18 files/179 tests）；`npm run typecheck`；重启宿主 8787 服务后从 Win7 调用真实 `/api/suggest-reply` 返回 `ok:true, source:llm`。
- [x] 5. 文档/卫生：README 真实 provider 冒烟记录；ratelimit 测试标题修正。

- [x] 6. 标点 label 补充：实际 level2 label 含中文逗号/冒号，原按分句校验会拆坏逐字引用；改为整段归一化后全局移除完整 label 锚点/合法词表 pattern/脚手架并检查残留（`server/validate.ts` 的 `groundedInLabels`、`src/llm/request.ts` 的 `isTextGrounded`）。新增服务端/客户端含逗号 label 测试，先红后绿。

- [x] 6. 最终复验：主仓客户端 76 文件/576 测试、服务端 18 文件/180 测试；`typecheck`、`build` 通过；Win7 副本同步后测试/typecheck/build 通过；Win7 Edge 109 真实 LLM 建议栏显示“来自真实 LLM”且 3 条逐字 label 建议可见（`live-suggest-results.json` / `08_live_llm_suggestions.png`）；`dist-win7.zip` 重建并通过逐项哈希校验（SHA256 `B3E0DBAA…E845B`）。

- [x] 7. Win7 浏览器补验（2026-12-15）：安装经 Authenticode 校验的 Chrome 109.0.5414.120 x64 与 Firefox 115.45.0esr；Chrome 109 用 CDP、Firefox 115 用 Marionette 在 Win7 实测当前构建 `assets/index-DW9PCuzo.js`，标题页/dialog/aria-modal/焦点/帮助/IME/输入预览/发送/1280 与 1024 布局均通过，JS 异常 0；证据 `chrome109-results.json`、`ff-results.json`、`09_chrome109_game_1280.png`、`10_chrome109_game_1024.png`、`ff_title.png`、`ff_game.png`；临时安装包、profile、防火墙规则已清理，浏览器保留安装。
