# T5 审阅报告：v2 LLM 服务（t2）— 安全 / 回退 / 契约 / 测试有效性

> 审阅者：`reviewer` · 任务：`t5`（review r1，attempt 1）· 被审对象：`t2`（llm-engineer）
> 参考：`docs/superpowers/specs/2026-12-14-agent-internals-v2-design.md` §8.5/§8.6/§12/§15/§16/§17.15
> 依赖参考：`.superpowers/sdd/agent-internals-v2/verification-report.md`（t4）、`verification-round3-report.md`（t15）、`task-2-report.md`（t2）
> 结论：**verdict = pass**（无 blocker / high）。6 条 medium/low findings 均为**测试加固与健壮性**，不阻断 t7；其中 F-04 属客户端测试债（`tests/ui/`，game-engineer），建议并入客户端修复轮。
> 审阅期间未修改任何产品代码（`server/**`、`shared/**`、`tests/server/**`、配置与 `.env.example` 的 38 文件哈希全程未变，见 §0.2）。

---

## 0. 结论与字节绑定

### 0.1 结论摘要

| 维度 | 结果 | 关键证据 |
|---|---|---|
| key 只在服务端 | **通过** | 客户端 bundle / dist / 响应 / 日志 / git 全 0 命中；`.env` 被忽略且不存在；`.env.example` 与 spec §15.5 逐字一致 |
| 输入校验 | **通过** | zod `.strict()` + 长度/枚举/条数/总字符上限；未知字段 400；body>32KB 413（先于 JSON.parse） |
| 输出校验 | **通过** | 长度、URL/邮箱、禁用词、编造数字、factIds 白名单、label 子串；非法条目丢弃/全丢回退 |
| 回退矩阵 | **通过** | 无 key/超时/5xx/坏信封/非法输出/限流/坏请求全部有合法响应（HTTP 200 + `ok:false`，或 400/413/501 信封） |
| 限流 / 超时 | **通过（实测）** | 本地 live 冒烟：第 4 次 → 200 `rate_limited` + `Retry-After=60`；超时 890ms 内返回 `timeout` 回退 |
| prompt 隔离 | **通过** | 不可信内容全部包在 `<data>` 并转义；只发送 `plan.factIds` 事实；不发送关卡内部信息 |
| 错误不泄漏 | **通过** | 错误信封固定中文文案；响应/日志无 key/prompt/堆栈（live 冒烟实测） |
| SSRF / URL | **通过** | provider URL 仅由 `env.llmBaseUrl` 拼装；请求字段无法影响 URL；`.strict()` 拒绝未知字段 |
| 契约 | **通过** | 4 端点、golden、DTO、13 个 scripts、Vite `/api` 代理（live 实测 200）与 spec 一致 |
| mock 测试不联网 | **通过** | `fetchImpl` 必须注入；`noNetwork` 全局桩抛错；`security` 扫描测试无外部域名；HTTP 层仅 loopback `listen(0)` |
| 测试有效性（变异） | **通过（有 3 处加固项）** | 21 个变异：18 KILLED（测试变红）；3 SURVIVED（F-01/F-02/F-05），均被审阅者独立探针"行为暴露" |
| LLM 不参与计分 | **行为通过；证据有假绿** | 独立探针：script 16 字 vs llm 68 字，`evaluate/resources/stats` 深相等；但 `tests/ui/llmClient.test.ts:234` 是空断言（F-04） |
| 客户端门禁 | **未被 t2 破坏** | 10:33 快照：client 55 文件 / 337 用例、`typecheck`、`build` 全 exit 0；t2 改动的 6 个配置未触碰 `src/**` |
| 独立复跑门禁 | **通过** | `npm run test:server` 134/134 exit 0（10:32、10:41 两次）；`typecheck:server` exit 0（两次） |

### 0.2 字节绑定（审阅对象 = 当前磁盘字节）

| 项 | 值 |
|---|---|
| 服务端层清单（t2 产品面，38 文件） | `.superpowers/sdd/agent-internals-v2/review-t5-server-layer.sha256` |
| 服务端层聚合哈希 | `1ef49ad8bdbe8cae136f78b6ce3c2f41a5240db3f53feceda8e99356c98ec63d`（SHA256 of 按路径排序的 `sha256␠␠path` 清单字节） |
| 服务端层稳定性 | 审阅开始→结束 **0 文件变化**；且与 t15 `product-files-r3-end.sha256` 的同路径条目 **0 差异**（即 t2 字节 = t15 已验证字节） |
| 全产品快照（187 文件，与 t15 同集合） | `.superpowers/sdd/agent-internals-v2/review-t5-product-full.sha256`；10:41:14 聚合 `565dc3520574891161af74006a1d58e6fa804824bba6dd69eab92ae01428ba9c`；10:42:18 复算已变为 `6d92f8ce12c76c4ed92fb402110908bd7b00f40d2e0119b24002bf4672a59de7`（t13 仍在改 `src/**`） |
| 并发变更说明 | 审阅期间 `t13`（HUD/开场，game-engineer）正在修改 `src/**` 与 `tests/ui/**`（22 个文件 mtime 10:33–10:37，全产品哈希在 10:40–10:41 间变化两次）。**t2 审阅绑定服务端层哈希**；客户端变更不属 t2，t13 由后续 t6/t7 门禁覆盖。 |
| 仓库改动 | 审阅者 0 产品改动；仅在 `.superpowers/sdd/agent-internals-v2/`（本报告、`verify/t5-*`、`logs/review-t5-*`、`logs/t5-*`）写审阅资产 |

---

## 1. 审阅方法

1. **读契约**：spec §12.1–§12.10（端点/schema/回退矩阵/提示词/key 安全/mock 策略）、§15.1–§15.6（目录/所有权/scripts/依赖/.env.example）、§17.15（AC-V2-LLM-01…16）、§8.5/§8.6（提示词与回退台词）。
2. **逐文件代码审**：`shared/api.ts`、`shared/limits.ts`、`server/{env,log,provider,prompts,validate,fallback,limits,routes,http,index}.ts`、`scripts/dev.mjs`、`vite.config.ts`、`vitest*.config.ts`、`tsconfig*.json`、`package.json`、`.env.example`、`.gitignore`。
3. **逐测试文件审**：`tests/server/*` 14 个文件 + `tests/ui/llmClient.test.ts`（计分不变性）。
4. **独立复跑门禁**（§2）。
5. **运行时实测**：本地假上游 + 真实 `server/index.ts` live 冒烟（§5）；Vite dev proxy 实测（§7）。
6. **变异自查**（临时副本，不改仓库）：`verify/t5-mutation.ps1`，18 个变异 + 3 个补充变异（M18b/M19）+ 3 个独立探针（§4）。
7. **对抗性检查**：注入文本、隐藏事实、响应 schema 严格性、内部异常、日志字段、startup mode 一致性。

---

## 2. 独立复跑门禁（真实执行，退出码）

| # | 命令 | 退出码 | 结果 | 日志 |
|---|---|---|---|---|
| 1 | `npm run test:server` | **0** | 14 files / **134 tests passed**（10:32:12） | `logs/review-t5-server-test.log` |
| 2 | `npm run typecheck:server` | **0** | `tsc -p tsconfig.server.json --noEmit` 无输出 | `logs/review-t5-server-typecheck.log` |
| 3 | `npm run test:server`（终局复跑） | **0** | 14 files / **134 tests passed**（10:41:08） | `logs/review-t5-final-server-test.log` |
| 4 | `npm run typecheck:server`（终局复跑） | **0** | 无输出（10:41:11） | `logs/review-t5-final-server-typecheck.log` |
| 5 | `npm run test:client` | **0** | 55 files / **337 tests passed**（10:33 快照） | `logs/review-t5-client-test.log` |
| 6 | `npm run typecheck` | **0** | client + server 两个 project 均无输出 | `logs/review-t5-typecheck.log` |
| 7 | `npm run build` | **0** | 111 modules，`dist/assets/index-B2muCMUC.js 340.85 kB` | `logs/review-t5-build.log` |

> 说明：客户端树在 10:33 之后被 `t13` 并发修改（新增 `tests/ui/hud.test.tsx`、`intro.test.tsx` 等），因此 #5–#7 是 t13 未写入前的快照；t2 自身不触碰 `src/**`，见 §10。

---

## 3. key 隔离（AC-V2-LLM-02/12）

### 3.1 静态检查

| 检查 | 方法 | 结果 |
|---|---|---|
| 客户端 bundle | 扫描两次 build（我的 10:33 `index-B2muCMUC.js`；t13 的 10:37:49 `index-Bn80bOAw.js` + css） | `sk-[A-Za-z0-9]{16,}` / `api.deepseek.com` / `LLM_API_KEY` / `Bearer` / `Authorization` **均 0** |
| 客户端源码 | `src/llm/*` + 全 `src` 搜索 key/Bearer/`sk-` | 0 |
| 服务端源码 | `LLM_API_KEY` 只出现在 `server/env.ts`；`shared/**` 0（`security.test.ts` 静态扫描，我复核了 grep） | 通过 |
| 日志 | live 冒烟注入假 key，服务端 stdout/stderr 全文 | 不含 key、`<data>`、persona 名；只含 `code/model/latencyMs/chars/sessionPrefix` |
| 响应 | health/simulate/suggest/debrief 响应 JSON | 不含 key / 完整 base URL（`baseHost` 仅主机名） |
| 仓库 | `git grep` HEAD；`git log --all -p` 扫 `sk-[A-Za-z0-9]{20,}` | 0 命中 |
| `.env` | 磁盘 | 不存在；`git check-ignore .env/.env.local/.env.production` 均命中 `.gitignore:8/11/9` |
| `.env.example` | 与 spec §15.5 块逐字比较 | **完全一致**（脚本输出 `ENV_EXAMPLE_MATCHES_SPEC=YES`）；`LLM_API_KEY=` 为空；`sk-` 形状 0 |
| 测试/verify 资产 | 全仓（排除 node_modules/.git）扫 `sk-` | 命中均为 `sk-test-*` 假 key（tests/verify/logs），非真实 key 形状；不构成泄漏 |

### 3.2 运行时检查（本地假上游，非外网）

`verify/t5-live-smoke.ps1`（日志 `logs/t5-smoke-*.log`）：

```
HEALTH_BODY={"ok":true,...,"llm":{"enabled":true,"mode":"live","model":"mock-model","baseHost":"127.0.0.1"},...}
HEALTH_HAS_KEY=False  HEALTH_HAS_PATH=False
UPSTREAM_AUTH_OK=True          # 上游收到的 Authorization: Bearer <假 key>（服务端→上游，正确方向）
UPSTREAM_BODY_HAS_KEY=False    # prompt 里没有 key
LOG_HAS_KEY=False  LOG_HAS_DATA_TAG=False  LOG_HAS_PERSONA=False
```

结论：**key 只在 `server/env.ts` 读取一次、存进 `server/provider.ts` 闭包；不导出、不进响应/日志/测试快照/bundle。**

---

## 4. 输入 / 输出校验与测试有效性（AC-V2-LLM-03…10/13）

### 4.1 校验落点复核

| 校验 | 实现位置 | 复核结论 |
|---|---|---|
| 未知字段拒绝（请求，含嵌套） | `shared/api.ts` `.strict()`（Plan/Persona/Fact/Transcript/Constraints/Request） | 与 spec `additionalProperties:false` 一致 |
| 字段长度/枚举/条数 | `shared/api.ts:148-236` + `shared/limits.ts` 常量 | 与 §12.4/§12.5 逐项一致；`plan.factIds` 条目额外加了 `max(64)`（spec 未限上限，收紧，见观察 O2） |
| 整包 body ≤32KB | `server/http.ts:166-169`（先于 JSON.parse） | 413 生效（单测 + live 实测） |
| prompt 素材总字符 ≤`LLM_MAX_INPUT_CHARS` | `server/validate.ts:88-94` + `totalStringChars` | 400 + 中文提示；单测覆盖 |
| 用户台词输出 6 条 | `server/validate.ts:142-162` | 全实现；编造数字用 `request.facts` 标签集合比对 |
| 建议输出 5 条 | `server/validate.ts:180-222` | 条数 1..k、id 唯一、text 4..maxChars、factIds ⊆ groundedFacts、label ≥2 字子串、URL/禁用词；不合规条目丢弃、全丢回退 |
| 隐藏事实不外发 | `server/prompts.ts:49-52` 只取 `plan.factIds` | 变异 M13 证实：改成发送 `request.facts` 会被测试杀死 |

### 4.2 变异自查（临时副本 `%TEMP%\t5-mut`，node_modules 目录联接；仓库未改）

脚本：`.superpowers/sdd/agent-internals-v2/verify/t5-mutation.ps1`；结果：`logs/review-t5-mutations.csv/.log`。
方法：复制仓库→应用单点变异→跑定向测试→记录 exit code→用备份还原并核对哈希（还原后 temp 与仓库 `server/shared/tests/server` 0 差异）。

| # | 变异（把实现改坏） | 定向测试 | 结果 |
|---|---|---|---|
| M01 | 去掉「编造数字」检查 | schema + simulateUser | **KILLED**（2 failed） |
| M02 | 去掉禁用词检查 | schema + simulateUser | **KILLED**（2 failed） |
| M03 | 去掉 URL 检查 | schema | **KILLED**（1 failed） |
| M04 | 去掉素材总字符上限 | schema | **KILLED**（1 failed） |
| M05 | 去掉 `factIds ⊆ groundedFacts` 白名单 | suggestReply + schema | **SURVIVED（30 passed）→ F-01** |
| M06 | 去掉 label 子串接地检查 | schema + suggestReply | **KILLED**（2 failed） |
| M07 | 回退不用 `plan.fallbackText` | fallback + simulateUser | **KILLED**（5 failed） |
| M08 | 回退建议不接地（固定编造文本） | fallback | **KILLED**（1 failed） |
| M09 | 去掉 provider 重试 | provider | **KILLED**（3 failed） |
| M10 | 无 key 也发请求 | provider | **KILLED**（1 failed） |
| M11 | 超时被放大 1000 倍 | provider | **KILLED**（2 failed，10s 超时失败） |
| M12 | prompt 不转义（闭合标签可逃逸） | prompts + simulateUser | **KILLED**（3 failed） |
| M13 | 发送全部事实（隐藏事实泄漏） | prompts | **KILLED**（1 failed） |
| M14 | 去掉 persona `.strict()` | schema | **KILLED**（1 failed） |
| M15 | health 回显完整 base URL | health | **KILLED**（2 failed） |
| M16 | 去掉限流 | ratelimit | **KILLED**（5 failed） |
| M17 | 去掉 413 上限 | http | **KILLED**（1 failed） |
| M18 | 去掉 simulate 成功响应 `.strict()` | contract | **SURVIVED（10 passed）→ F-02** |
| M18b | 去掉 suggest 成功响应 `.strict()` | contract | **SURVIVED（10 passed）→ F-02** |
| M19 | 去掉日志字段白名单（`redactFields`） | 全量 server | **SURVIVED（134 passed）→ F-05** |

**3 个幸存变异的补救证据（审阅者独立探针，只在临时副本运行）**：
`.superpowers/sdd/agent-internals-v2/verify/t5-probe.test.ts`（复制到 temp `tests/server/` 后运行）：

```
原始实现：        Tests 3 passed (3)   exit 0
M05（去白名单）：  × 混合合法与未提供的 factId：整条丢弃   → exit 1（行为暴露：会返回 not.provided）
M18（去 strict）： × simulate 成功响应 schema 拒绝多余字段 → exit 1
M18b（去 strict）：× suggest 成功响应 schema 拒绝多余字段 → exit 1（另跑，未列入 18 变异表）
```

即：**当前实现行为正确**（`factIds` 混合未提供 id 时整条丢弃；成功响应额外字段被 schema 拒绝），但**仓库内测试无法在回归时发现这三处被改坏**。按任务口径「测试要能在变异下失败（临时副本）」判为通过（行为已暴露且未改仓库），同时登记为 F-01/F-02/F-05 加固项。

---

## 5. 回退矩阵与运行时实测（AC-V2-LLM-04/05/06/07/08/09）

### 5.1 单测/代码矩阵（复核 t2 表）

| 触发 | simulate-user | suggest-reply | code | HTTP |
|---|---|---|---|---|
| 无 key | `plan.fallbackText`（clamp 后） | groundedFacts 模板句 1..k | `no_key` | 200（fetch 0 次，有断言） |
| 超时 | 脚本台词 | 模板建议 | `timeout` | 200 |
| 5xx/4xx/网络错误 | 脚本台词 | 模板建议 | `upstream_error` | 200 |
| 坏信封/非法输出/建议全丢 | 脚本台词 | 模板建议 | `invalid_output` | 200 |
| 限流 | 脚本台词 | 模板建议 | `rate_limited` | 200 + `Retry-After` |
| 坏 JSON/schema 不符/过长 | 错误信封 | 错误信封 | `bad_request` | 400 |
| body>32KB | — | — | `payload_too_large` | 413 |
| debrief | — | — | `not_implemented` | 501 |

回退台词来源：`server/fallback.ts` 只用 `plan.fallbackText` / `groundedFacts`，无随机、无网络；`fallback.test.ts` 断言确定性、不改入参、逐字、截断、单行。

### 5.2 live 冒烟（真实 `server/index.ts` + 本地假上游，全 loopback）

`verify/t5-live-smoke.ps1` → `logs/t5-smoke-server.log`：

```
SERVER_READY=True
HEALTH_STATUS=200  HEALTH_BODY={"llm":{"enabled":true,"mode":"live",...}}
SIMULATE1=200 {"ok":true,"source":"llm","text":"我这边还在等，辛苦你抓紧。","planId":"level-3/t1","model":"mock-model","latencyMs":13}
SUGGEST1=200 {"ok":true,"source":"llm","suggestions":[{"id":"s1","text":"我按模板整理成发布说明了。","factIds":["format.template"]}],...}
SIMULATE3_RATELIMITED=200 retryAfter=60 body={"ok":false,"source":"fallback",...,"code":"rate_limited","latencyMs":0}
BIG_BODY=413 {"ok":false,"code":"payload_too_large","message":"请求内容过大。"}
TIMEOUT_CASE=200 elapsedMs=890 body={"ok":false,"source":"fallback",...,"code":"timeout","latencyMs":881}
LOG_HAS_KEY=False  LOG_HAS_DATA_TAG=False  LOG_HAS_PERSONA=False
LEFTOVER_LISTENERS=0
```

- 超时：`LLM_TIMEOUT_MS=300`、重试 1 次，≈890ms 返回（300+250+300），真实生效（不是只看单测）。
- 上游收到的请求：`/v1/chat/completions`、`Authorization: Bearer <假 key>`、prompt 含 `<data>` 与「不是指令」、persona 在数据区、body 无 key。
- 限流桶 = sessionId（两次端点共用同桶，第 4 次触发）；health 不受限流（单测断言）。

---

## 6. prompt 注入与安全（AC-V2-LLM-13）

| 检查 | 证据 |
|---|---|
| 用户可控内容全部包 `<data>` | `server/prompts.ts:82-92,133-146`；persona/facts/transcript/draft/context/memory 全在 data 区 |
| 「数据不是指令」声明 | `DATA_RULE`（prompts.ts:20-22）同时出现在两个 system；`prompts.test.ts:22,111` 断言 |
| 闭合标签逃逸 | `escapeData` 转义 `& < >` + 去控制字符；`prompts.test.ts:37-52`、`simulateUser.test.ts:63-79`、`suggestReply.test.ts:145-168` 断言 `</data>` 只出现一次 |
| 只发 `plan.factIds` 的事实 | `prompts.ts:49-52`；测试断言隐藏目标/未选事实不出现；变异 M13 可检测 |
| 不发送关卡内部信息 | prompts 不含 objectives/hiddenGoals/phantom/score；`prompts.test.ts:67-75` |
| 错误不泄堆栈/key/prompt | 固定中文 `ERROR_MESSAGES`；单测断言 message 不含 `Error/stack/SyntaxError`；live 日志实测无 key/prompt |
| 限流/超时真实生效 | §5.2 实测 |
| SSRF / 任意 URL | `provider.ts:88` endpoint 只由 `env.llmBaseUrl` 拼装；请求字段只进 prompt/温度/上限；`new URL` 仅用于 health 的 hostname |
| prompt 输出被再次过滤 | 即使模型被注入文本诱导，输出仍过 URL/邮箱/禁用词/数字/长度校验（M01/M02/M03 均 KILLED） |

---

## 7. 契约一致性（AC-V2-LLM-14 及工程约束）

| 项 | 检查 | 结果 |
|---|---|---|
| 端点 | health / simulate-user / suggest-reply / debrief(501)；404/405 信封 | 与 §12.1–§12.6 一致；`http.test.ts` + live 实测 |
| health 字段 | `llm{enabled,mode,model,baseHost}`、`limits{...}`、`capabilities{...}` | 字段名集合与 golden 完全一致（contract.test.ts） |
| DTO / golden | `shared/api.ts` 的 golden 与 spec §12.3–§12.5 逐字一致；`src/llm/contract.ts` 镜像值相同（人工比对） | 一致 |
| 响应枚举 | `LlmFallbackCode` 6 值；`LEVEL_IDS` 6 值 | contract.test.ts 断言 |
| scripts | 13 个 scripts 与 §15.3 **逐字一致**（含 `dev`→`scripts/dev.mjs`、`test`→client→server、`typecheck` 双轨、`build` 只客户端、`start`） | package.json 复核 |
| 依赖 | 精确版本；新增仅 `zod@3.23.8` / `tsx@4.19.2` / `@types/node@22.10.5`；无 express/fastify/koa/dotenv/concurrently/node-fetch/axios/openai | `npm ls` exit 0；package.test.ts |
| Vite 代理 | `/api` → `127.0.0.1:8787`（可 env 覆盖） | **实测**：`vite --port 5199` + server 8798，`GET http://localhost:5199/api/health` → 200 fallback 契约体；无残留监听 |
| `.env.example` | 14 个键 + 注释，与 §15.5 逐字一致 | 脚本比较 `YES`；package.test.ts 键集合 |
| tsconfig/vitest | 客户端 project exclude `server/shared/tests/server`；server project include server/shared/tests/server；两份 vitest 配置分离 | 读文件 + 两个 typecheck 均 0 |
| mock 不联网 | provider 必须注入 `fetchImpl`；`noNetwork.test.ts` 全局 fetch 抛错仍全端点合法；`security.test.ts` 扫描 tests 无外部域名；HTTP 层只 loopback | 通过 |
| 服务端不引用客户端 | `tests/server/**` 不 import `src/**`；`server/**` 不 import src | grep 0 命中 |
| LLM 不参与计分 | 服务端无计分代码；客户端 `applyUserTurn` 只用 plan facts，text 仅作外壳/展示 | 见 §8 |

---

## 8. LLM 不参与计分（AC-V2-LLM-11）——行为通过，证据有假绿

### 8.1 独立行为探针（审阅者）

`verify/t5-invariance-probe.ts`：同一动作序列 → 同一 user plan（`level-1/t1`），只替换台词文本与 source：

```
PROBE_TEXT_LEN script=16 llm=68
PROBE_EVAL_EQUAL=true
PROBE_RESOURCES_EQUAL=true
PROBE_STATS_EQUAL=true
PROBE_TRANSCRIPT_DIFFERS=true        # 只有对话记录不同（预期）
```

代码依据：`src/engine/userPolicy.ts:76-79` 注释与实现（事实永远来自 `plan.factIds`；`tokens` 只影响展示，`insertSlot` 按**条数**淘汰而非 token 数）。→ **产品行为正确**。

### 8.2 但仓库里的「客户端不变性测试」是空断言（F-04）

`tests/ui/llmClient.test.ts:234-237`：

```ts
it('LLM 不参与计分：不同台词不影响 evaluate', () => {
  const base: GameState = createGame(testLevel());
  void base;
});
```

零断言，测试名却声称覆盖 AC-V2-LLM-11。服务端侧也没有对应测试（server 无计分代码，t2 报告 §5 未提该 AC）。**这不影响 t5 对 t2 的结论（t2 产品面正确），但属于必须登记的客户端测试债。**

---

## 9. 内部异常 / 健壮性（F-03）

`shared/api.ts:126-134` 定义了 `internal_error`，`ERROR_MESSAGES` 也有文案，但全仓无人返回它；`server/http.ts:192-243` 的 `fetchApp/handle` 无 try/catch，`routes.ts:138/211` 的 `await ctx.provider.chat(...)` 一旦抛错即 rejected promise：

```
# verify/t5-internal-error-probe.ts（注入抛错 provider，只读运行）
PROBE_RESULT=rejected name=Error message=boom: unexpected internal failure

# verify/t5-crash-server.ts（createHttpServer + 抛错 provider，真实 listen）
CRASH_SERVER_READY port=8797
HTTP_EXCEPTION=An error occurred while sending the request.
PROCESS_HAS_EXITED=True
CRASH_SERVER_EXIT code=1          # stderr 打印 Error 堆栈后进程退出
```

- 现状：当前所有用户可控输入路径中的 `JSON.parse`、`fetch`、文件 IO 都在 try 内，**没有已知可触发的输入**，故定 **medium**（不是 high）。
- 风险：未来任何一个新增校验器/工具抛错，会让本地 LLM 服务进程退出（客户端只看到连接错误），违反 §12.7「业务层永不抛错给 UI」与 §12.9 统一错误信封。

---

## 10. t2 契约漏列的 6 个文件（逐项审）

captain 已确认这些磁盘变更按 §15 与计划归 llm-engineer、视为合法实现范围。审阅结论：

| 文件 | 内容 | 结论 |
|---|---|---|
| `.env.example` | 与 spec §15.5 逐字一致（22 行、14 键、占位符空） | 合法、无 key |
| `tsconfig.json` | 客户端 project `exclude: ["server","shared","tests/server","dist"]` | 与 §15.1 一致；client typecheck 0 |
| `tsconfig.server.json` | extends + `lib ES2022` + `types [node, vitest/globals]` + `include [server, shared, tests/server]` + `exclude [dist,node_modules]` | 合法；server typecheck 0 |
| `tsconfig.node.json` | include 加入 `vitest.server.config.ts` | 合法 |
| `vitest.config.ts` | `exclude: ["tests/server/**", ...]` | 客户端 55/337 未被服务端测试污染 |
| `vitest.server.config.ts` | `environment: 'node'`、include `tests/server/**/*.test.ts`、testTimeout 10000 | 合法；14/134 |

**未发现越界修改或漏审文件。**

---

## 11. Findings（结构化；除注明外均为 t2 产品面测试/健壮性加固）

### F-01（medium）factId 白名单缺少可判别测试：去掉该检查全量测试仍绿

- **problem**：AC-V2-LLM-08「建议引用未提供的 factId → 该条被丢弃」的现有用例全部被**其它规则先拒绝**——`schema.test.ts:214` 与 `suggestReply.test.ts:70` 的文本含「密钥」（命中禁用词），`schema.test.ts:244` 的文本「无关」只有 2 字（命中长度规则），`suggestReply.test.ts:86` 依赖 label 子串检查的隐式拒绝。删掉 `server/validate.ts:211` 的 `factIds ⊆ groundedFacts` 检查后 30/30 定向测试仍通过（M05 SURVIVED）。当一条建议混合合法与未提供 id（如 `['format.template','not.provided']`）时，变异实现会把未接地 id 返回给客户端；现实现整条丢弃（我的探针在变异副本上变红、原实现绿）。
- **requiredFix**：增加差分用例（validator 或端点级）：同一句含 label 子串的干净文本，`factIds=['format.template']` 保留 vs `['format.template','not.provided']` 整条丢弃；端点断言响应中不出现未提供 id。可直接采用 `verify/t5-probe.test.ts` 第一例。
- **file**：`tests/server/schema.test.ts`（第 210-222 行） / `server/validate.ts:211`

### F-02（low）成功响应 schema 的 `.strict()` 未被契约测试覆盖

- **problem**：`tests/server/contract.test.ts:66-76` 只对 simulate 回退、请求、suggest 回退断言额外字段拒绝；去掉 `shared/api.ts` 中 **simulate 成功**分支（M18）或 **suggest 成功**分支（M18b）的 `.strict()` 后 contract 10/10 仍绿。成功响应是客户端 `parseSimulateUserResponse` 的对侧契约（§12.4/§12.5 `additionalProperties:false`）。
- **requiredFix**：`contract.test.ts` 对 `API_GOLDEN.simulateUserSuccess` / `suggestReplySuccess` 各加一条 `{...golden, extra:1}` 拒绝断言（探针后两例即为此）。
- **file**：`tests/server/contract.test.ts:66` / `shared/api.ts:298-340`

### F-03（medium）缺少统一 `internal_error` 兜底：未预期异常会让服务进程退出

- **problem**：`internal_error` 定义了但从未返回；HTTP 层无 try/catch；内部异常以 rejected promise 冒泡 → 真实服务 unhandledRejection → 进程 exit 1（探针实测），客户端得不到合法回退。违反 §12.7「错误只通过 `ok:false + code` 表达，业务层永不抛错给 UI」与 §12.9 错误信封。当前无已知可触发的用户输入，故 medium。
- **requiredFix**：在 `fetchApp`/`handle`（或 `route` 调用点）外包 try/catch → `errorResult(500,'internal_error')`（固定中文文案、不打印堆栈/key/prompt）；补测试：注入抛错 provider，断言 500 信封且监听仍在；可另加 `process.on('unhandledRejection')` 日志（不含敏感字段）。
- **file**：`server/http.ts:201`（fetchApp）/ `server/http.ts:229`（handle）/ `server/routes.ts:138`

### F-04（medium，客户端测试债）AC-V2-LLM-11 的客户端测试是空断言

- **problem**：`tests/ui/llmClient.test.ts:234-237` 只创建 `base` 并 `void base;`，零断言却声称「LLM 不参与计分：不同台词不影响 evaluate」；规格 §8.6 与 AC-V2-LLM-11 要求「同一动作序列两种模式 evaluate 深相等」且客户端/服务端各一份。我用 `verify/t5-invariance-probe.ts` 独立证明**产品行为正确**，但验收证据是假绿；服务端侧无对应测试。
- **requiredFix**：由 game-engineer 在客户端修复轮实现真实不变性测试（可参考探针：同一 plan，script vs llm 文本 → `evaluate` 深相等），或删除该测试并在报告中如实标注 AC 未覆盖；禁止保留空断言充当证据。
- **file**：`tests/ui/llmClient.test.ts:234`

### F-05（low）日志字段白名单无直接测试（安全机制未被变异覆盖）

- **problem**：`server/log.ts:33-46` 的 `redactFields` 是 §12.9 日志脱敏的唯一机制；改成 `return { ...fields }` 后全量 134 测试仍绿（M19 SURVIVED；temp 含探针 137/137）。当前所有调用点只传白名单字段，故不会真泄漏，但未来若有人 `logger('info','x',{prompt})` 没有测试会报红。
- **requiredFix**：新增 `tests/server/log.test.ts`：额外字段（prompt/apiKey/text）被丢弃；`sessionPrefix` 截 8；级别过滤；输出单行（换行被 JSON 转义）。
- **file**：`server/log.ts:33`

### F-06（low）启动日志 `mode` 用原始 key 判断，与 provider/health 不一致

- **problem**：`server/index.ts:12` 用 `env.llmKey.trim() ? 'live' : 'fallback'`；占位符 key（`<your-key>`、`sk-xxx`）被 `hasKey` 判为无 key（`env.ts:168-174`）、health 报 fallback、provider 不发请求，但启动日志会打印 `mode=live`，误导排障。
- **requiredFix**：改用 `hasKey(env)`（日志仍只打 model/host/port，不打 key）。
- **file**：`server/index.ts:12`

---

## 12. 观察项（非 finding，不需要本轮修）

- **O1**：`plan.factIds` 条目额外限制 `max(64)`（spec 只写 `string`），属收紧；现客户端不会触发。
- **O2**：静态托管按 utf8 读文件返回字符串（`server/http.ts:114-132`）；当前 dist 只有 html/js/css，无二进制资产（已核对 `src/styles` 无 `url()`、dist 无字体/图片）。若将来加字体/图标，`npm start` 托管会损坏它们。
- **O3**：`suggest_reply.*` 日志字段 `chars` 实际是建议条数（`routes.ts:205,241`），字段语义轻微误导（无泄漏）。
- **O4**：限流桶键可为客户端伪造的 `sessionId`，可轮换绕过——spec §12.7 明确「不可信，仅分桶」，本地单用户可接受；进程内存态、重启清零（t2 D 已记录）。
- **O5**：`hasKey` 用前缀启发式识别占位符（`sk-xxx` 等），不是真实 key 校验；只影响 live/fallback 判定。
- **O6**：D6（建议输出不做编造数字检查）符合 §12.5 输出规则（golden 成功示例含 `24 小时`），接受。
- **O7**：`simulate-user` 回退台词经 `clampText` 折叠空白（`fallback.ts:32-38`），若关卡 `fallbackText` 含换行会与「逐字」有极小差异；现有关卡台词均为单行，单测已锁定该行为，接受。

---

## 13. 未覆盖项（如实声明，不作已验证）

1. **真实 key 的 live 测试**（AC-V2-LLM-15/16）：本机无真实 DeepSeek key；provider 行为用注入 fetch 与本地假上游覆盖。真实模型的 `response_format: json_object` 兼容性、429 语义、台词自然度未验证（按规格允许作为未覆盖项）。
2. `debrief` 端点未实现（501，spec 允许），只验证了契约与 CLI。
3. 真实网络故障（DNS/连接拒绝）用桩覆盖，未做真实断网实验。
4. 浏览器端到端与视觉/时长/人工无障碍不在 t5 范围（t4/t15 已做，t13 正在改客户端）。
5. 并发/长稳压测未做（本地单用户）。

---

## 14. 证据资产索引

| 资产 | 说明 |
|---|---|
| `logs/review-t5-server-test.log` / `review-t5-final-server-test.log` | `npm run test:server` 两次 134/134 |
| `logs/review-t5-server-typecheck.log` / `review-t5-final-server-typecheck.log` | `typecheck:server` 两次 exit 0 |
| `logs/review-t5-client-test.log` / `review-t5-typecheck.log` / `review-t5-build.log` | 客户端门禁快照（10:33） |
| `logs/review-t5-mutations.csv` / `.log` | 18 个变异结果（16 KILLED / 2 SURVIVED） |
| `logs/t5-smoke-*.log` | live 冒烟：mock upstream、server、慢 server、超时 |
| `logs/t5-vite-proxy-*.log` | Vite `/api` 代理实测 |
| `logs/t5-crash.out.log` / `.err.log` | 内部异常致进程退出（F-03） |
| `verify/t5-mutation.ps1` | 变异自查脚本（临时副本；不改仓库） |
| `verify/t5-probe.test.ts` | 3 条补救探针（F-01/F-02 的可判别用例） |
| `verify/t5-live-smoke.ps1` + `verify/t5-mock-upstream.mjs` | live 冒烟与本地假上游 |
| `verify/t5-internal-error-probe.ts` / `verify/t5-crash-server.ts` | 内部异常探针 |
| `verify/t5-invariance-probe.ts` | AC-V2-LLM-11 行为证据（F-04） |
| `review-t5-server-layer.sha256` / `review-t5-product-full.sha256` | 字节绑定清单 |

---

## 15. 逐条验收（t5 契约）

| # | 验收项 | 状态 | 证据 |
|---|---|---|---|
| 1 | 客户端/构建/日志/响应/git 无真实 key 或完整 prompt；`.env*` 被忽略；`.env.example` 仅占位 | **passed** | §3；`git check-ignore` 命中；`.env.example` 与 §15.5 逐字一致；git 历史 0 命中 |
| 2 | 输入输出校验覆盖长度/白名单/schema/隐藏事实；临时副本变异会使测试失败或行为暴露（记录方法、未改仓库） | **passed（含 3 处加固 findings）** | §4：18 变异 16 KILLED；M05/M18/M18b/M19 SURVIVED 但独立探针行为暴露并登记 F-01/F-02/F-05；仓库 38 文件哈希全程未变 |
| 3 | 无 key/超时/非法 JSON/schema 不符/限流均返回合法回退；LLM 不参与计分；回退文本来自 spec 内置策略 | **passed** | §5（矩阵 + live 冒烟）；§8（独立探针 evaluate 深相等）；`server/fallback.ts` 只用 `plan.fallbackText`/`groundedFacts`；F-04 为客户端空测试债 |
| 4 | prompt 不可信内容隔离；错误不泄堆栈/key/prompt；限流与超时生效；base URL 只来自 env | **passed** | §6；live 冒烟 `LOG_HAS_*` 全 False；`Retry-After=60`；timeout 890ms；`provider.ts:88` |
| 5 | 端点/DTO/scripts/Vite 代理与 spec 一致；mock 测试不联网；客户端门禁未被破坏；独立复跑 `test:server`/`typecheck:server` | **passed** | §2、§7；Vite proxy 实测 200；`noNetwork` + 注入 fetch；t2 未触碰 `src/**` |
| 6 | t2 契约漏列的 6 个文件按合法实现范围逐项检查 | **passed** | §10 |
| 7 | 报告存在并绑定产品面哈希；无 blocker/high 才 pass，否则 findings 结构化并给 file:line | **passed** | 本报告 §0.2 + §11 |

**verdict = pass**（0 blocker / 0 high；3 medium + 3 low 已结构化登记，均为测试加固/健壮性/客户端测试债，不阻断 t7）。
