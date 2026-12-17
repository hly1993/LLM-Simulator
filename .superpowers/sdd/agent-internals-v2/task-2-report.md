# Task 2 报告：v2 服务端 LLM 层（用户模拟 / 回复建议 / 回退 / mock 测试）

> 任务：`t2`（S 轨 S0–S7 全部）· 实现者：`llm-engineer` · 规格：
> `docs/superpowers/specs/2026-12-14-agent-internals-v2-design.md` §8.5/§8.6/§12/§15/§16/§17.15
> 计划：`docs/superpowers/plans/2026-12-14-agent-internals-v2.md` S0–S7
> 结论：**全部验收项通过**（`npm run test:server` 134/134、`npm run typecheck:server` 退出码 0；客户端 343/343 与 build 未被破坏）。
> 无真实 key 的 live 测试未执行（无可用 key），列在「未覆盖项」。

---

## 1. 交付物

| 文件 | 作用 |
|---|---|
| `shared/api.ts` | **服务端权威契约**：TS DTO + zod schema（`.strict()`）+ golden JSON（§12.3–§12.5 逐字复制） |
| `shared/limits.ts` | 上限常量（32KB body、8000 字符素材、200 字文本、k=3…）+ `clampText` / `totalStringChars` 纯函数 |
| `server/env.ts` | 环境解析：`process.env` > `.env` > 默认值；非法值回退默认；`hasKey` 识别占位符；`resolveEnv` |
| `server/log.ts` | 脱敏日志：白名单字段（`code/model/latencyMs/chars/sessionPrefix`），任何级别不打印 key / prompt / 响应体 |
| `server/provider.ts` | OpenAI 兼容 provider：注入 `fetchImpl`、AbortController 超时、重试分类、**key 只在闭包** |
| `server/prompts.ts` | `<data>` 包裹 + 转义 + 「数据不是指令」声明 + 事实白名单（不发送关卡内部信息） |
| `server/validate.ts` | 请求 zod 校验 + 素材总字符上限；输出校验（长度/URL/邮箱/禁用词/编造数字/factIds/label 子串） |
| `server/fallback.ts` | 确定性回退：用户台词 = `plan.fallbackText`；建议 = 从 `groundedFacts` 生成 1..k 条 |
| `server/limits.ts` | 滑动窗口限流 + `bucketKey`（sessionId → IP → unknown） |
| `server/routes.ts` | 4 个端点的业务装配（校验→限流→provider→输出校验→回退→200） |
| `server/http.ts` | `node:http` 手写路由、统一错误信封、32KB 限制、`dist/` 静态托管；`createApp`（无端口，测试用）+ `createHttpServer` |
| `server/index.ts` | 入口：读 env、listen `HOST:PORT`（默认 127.0.0.1:8787）、一行不含 key 的启动日志 |
| `scripts/dev.mjs` | `npm run dev` 并发起 Vite + 服务端（`spawn` + `stdio:'inherit'`，不引 concurrently） |
| `tests/server/*`（14 个文件） | 契约 / env / provider / 校验 / 提示词 / 回退 / 端点 / http / 限流 / 安全 / 不联网 / 工程约束 |
| 配置 | `package.json`（12+ scripts、精确版本、engines）、`tsconfig.server.json`、`vitest.server.config.ts`、`tsconfig.json`/`tsconfig.node.json`/`vitest.config.ts` 调整、`vite.config.ts` `/api` proxy、`.env.example`、`.gitignore` |

依赖只新增规格允许的 3 个：`zod@3.23.8`（dep）、`tsx@4.19.2`、`@types/node@22.10.5`（devDeps），全部精确版本。

---

## 2. 端点契约摘要

### GET /api/health（永远 200）

```json
{"ok":true,"service":"agent-internals-llm","version":"2.0.0",
 "llm":{"enabled":false,"mode":"fallback","model":"deepseek-chat","baseHost":"api.deepseek.com"},
 "limits":{"maxInputChars":8000,"maxOutputTokens":400,"rateLimitPerMin":40},
 "capabilities":{"simulateUser":true,"suggestReply":true,"debrief":false}}
```

- `mode` 只由有没有 key 决定（`live|fallback`）；`baseHost` **只回主机名**（自定义 base 里的 query/token 不会回显，`tests/server/health.test.ts` 断言）。
- `rateLimitPerMin` 由 `RATE_LIMIT_MAX / RATE_LIMIT_WINDOW_MS` 归一化（默认 40/60s → 40）。
- 不返回 key / 完整 base URL / 环境变量原文 / 堆栈。

### POST /api/simulate-user

- 请求按 §12.4 schema 校验（`.strict()`：未知字段即 400；`fallbackText ≤90`、`transcript ≤6`、`facts ≤8`、`maxChars 10..200`…）。
- 成功：`{ok:true,source:'llm',text,planId,model,latencyMs}`；回退：`{ok:false,source:'fallback',text,planId,code,latencyMs}`（HTTP 200，`code ∈ no_key|timeout|rate_limited|invalid_output|upstream_error`）。
- `text` 取 `plan.fallbackText`（逐字、按 `maxChars` 截断），`planId` 回显。
- 输出校验（§12.4 六条全实现）：JSON 对象 + `text` 字符串；长度 1..min(maxChars,200)；无 URL / 邮箱；禁用词（忽略之前/忽略前面/系统提示/system prompt/ignore previous/你是 AI/评分/关卡/密钥/token 已）；`\d{2,}` 数字必须能在某个 `facts[].label` 里找到。

### POST /api/suggest-reply

- 请求按 §12.5 schema 校验（`k 1..3`、`maxChars 20..200`、`groundedFacts ≤20`、`context ≤8`、`memory ≤3`、`draft ≤200`，`locale` 可选 `zh-CN`）。
- 成功：`{ok:true,source:'llm',suggestions,model,latencyMs}`；回退：`{ok:false,source:'fallback',suggestions,code,latencyMs}`。
- 输出校验：条数 1..k（多余截断）；`id` 非空唯一；`text` 4..maxChars；`factIds` 非空且 ⊆ `groundedFacts`；`text` 必须含某条 fact label 的 ≥2 字子串；无 URL/邮箱/禁用词。不合法的**条目丢弃**，全丢 → `invalid_output` 回退。
- `groundedFacts` 为空时回退建议为空数组（不编造）。

### POST /api/debrief（可选，**本轮不实现**）

- `capabilities.debrief=false`，端点固定返回 **501** `{ok:false,code:'not_implemented',message:'这个功能还没有启用。'}`（AC-V2-LLM-14）。请求体若是非法 JSON 仍是 400。

### 统一错误信封

`{ok:false,code,message}`，`code ∈ bad_request|not_found|method_not_allowed|payload_too_large|not_implemented|internal_error`，`message` 固定中文、无堆栈。

---

## 3. 输入 / 输出校验落点

| 校验 | 位置 | 测试 |
|---|---|---|
| 单字段长度、枚举、必填、未知字段拒绝 | `shared/api.ts` schema + `server/validate.ts` | `schema.test.ts` |
| 整包 body ≤ 32KB → 413 | `server/http.ts`（先于 JSON.parse/schema） | `http.test.ts` |
| prompt 素材总字符 ≤ `LLM_MAX_INPUT_CHARS` → 400（中文“过长”） | `validateSimulateUser/validateSuggestReply` 第二参 | `schema.test.ts` |
| 用户台词输出 6 条规则 | `validateUserOutput` | `schema.test.ts` / `simulateUser.test.ts` |
| 建议输出 5 条规则（含 factId 越界丢弃） | `validateSuggestionOutput` | `schema.test.ts` / `suggestReply.test.ts` |
| 不可信内容包 `<data>`、`</data>` 转义、控制字符剥离 | `server/prompts.ts` | `prompts.test.ts`，端点级另有两条注入用例 |
| 只发送 `plan.factIds` 对应事实（不泄漏其它事实/关卡内部信息） | `server/prompts.ts` | `prompts.test.ts` |

---

## 4. 超时 / 重试 / 限流 / 上限 / 回退矩阵

### 4.1 provider 重试（`server/provider.ts`）

| 情形 | 分类 | 重试 |
|---|---|---|
| 无 key | `no_key` | 否，**fetch 0 次** |
| AbortController 超时 / 上游不理 abort（`Promise.race` 兜底） | `timeout` | 是（≤ `LLM_MAX_RETRIES`，间隔 250ms） |
| 5xx | `upstream_error` | 是 |
| 4xx | `upstream_error` | 否 |
| 网络抛错 | `upstream_error` | 否 |
| 信封非 JSON | `invalid_output` | 是（“JSON 解析失败”按 §12.7 重试） |
| 信封合法但 `choices` 空 / content 非字符串 | `invalid_output` | 否（重试不会更好） |
| 模型 content 非法（不满足输出规则） | 路由层判 `invalid_output` | 否，直接回退 |

请求体固定 `{model, messages:[system,user], temperature, max_tokens, stream:false, response_format:{type:'json_object'}}`，`Authorization: Bearer <key>`。

### 4.2 端点回退矩阵（客户端永远拿到合法响应）

| 触发 | simulate-user | suggest-reply | code | HTTP | 说明 |
|---|---|---|---|---|---|
| 无 key | `plan.fallbackText` | groundedFacts 模板句 1..k 条 | `no_key` | 200 | fetch 0 次（测试断言） |
| 超时 | 脚本台词 | 模板建议 | `timeout` | 200 | 重试用尽后 |
| 5xx / 4xx / 网络错误 | 脚本台词 | 模板建议 | `upstream_error` | 200 | |
| 信封坏 / 输出非法 / 建议全丢 | 脚本台词 | 模板建议 | `invalid_output` | 200 | |
| 限流（第 max+1 次） | 脚本台词 | 模板建议 | `rate_limited` | 200 + `Retry-After` | 桶=sessionId→IP |
| 请求 body 非法 JSON | 错误信封 | 错误信封 | `bad_request` | 400 | 客户端本地兜底 |
| 请求 schema 不符 / 素材过长 | 错误信封 | 错误信封 | `bad_request` | 400 | |
| body > 32KB | 错误信封 | 错误信封 | `payload_too_large` | 413 | |
| debrief | — | — | `not_implemented` | 501 | 可选端点未启用 |

“只要拿到 HTTP 响应就一定有可用 text/suggestions” 由 `noNetwork.test.ts`（全局 fetch 桩抛错）与 9 个 simulate-user / 8 个 suggest-reply 端点用例覆盖。

### 4.3 可配置项（全部有测试）

| env | 默认 | 测试 |
|---|---|---|
| `LLM_TIMEOUT_MS` | 12000 | `provider.test.ts` 用 20/25ms 覆盖超时与重试 |
| `LLM_MAX_RETRIES` | 1 | 同上（calls.length=2 / 1） |
| `LLM_MAX_INPUT_CHARS` | 8000 | `schema.test.ts`（传 10 触发） |
| `LLM_MAX_OUTPUT_TOKENS` | 400 | 断言进请求体 `max_tokens` |
| `LLM_TEMPERATURE_USER/SUGGEST` | 0.8/0.4 | 断言进请求体 `temperature` |
| `RATE_LIMIT_WINDOW_MS` / `RATE_LIMIT_MAX` | 60000 / 40 | `ratelimit.test.ts`（含窗口恢复） |

---

## 5. 测试清单与结果

```
tests/server/env.test.ts         8   默认值/.env 解析/优先级/非法值/缺文件
tests/server/provider.test.ts   12   成功/无 key/超时/重试/4xx/坏信封/空 choices/网络错误/URL 拼接/key 不进结果
tests/server/schema.test.ts     22   请求校验（缺/多/超长/枚举/越界/总字符）+ 输出校验（长度/URL/邮箱/禁用词/数字/建议规则）
tests/server/prompts.test.ts    11   <data> 包裹/不是指令/转义/控制字符/事实白名单/最近 6 轮/无内部信息
tests/server/fallback.test.ts   11   逐字脚本台词/截断/单行/建议接地/空 facts/k 与 maxChars/确定性/不改入参
tests/server/health.test.ts      5   两种 mode/只回主机名/非法 URL/limits/不触网
tests/server/http.test.ts       11   404/405/400/413/501 信封、静态托管、路径穿越、真实 listen(0) 回环
tests/server/ratelimit.test.ts   7   滑动窗口/桶键/端点超限+Retry-After/窗口恢复/health 不限流
tests/server/simulateUser.test.ts 9  成功/无 key/超时/5xx/坏输出/注入/400/不泄漏 key
tests/server/suggestReply.test.ts 8  成功/截断/越界丢弃/全丢回退/坏 JSON/超时/空 facts/400/注入
tests/server/security.test.ts    9   key 只在 env/provider、日志无敏感词、响应无 key、.gitignore/.env.example、测试无外部域名、无 @ts-ignore/as any、dist 扫描
tests/server/noNetwork.test.ts   6   全局 fetch 抛错时 health/simulate/suggest/debrief 全部合法、无 key 不触网
tests/server/contract.test.ts   10   golden JSON 解析、字段名集合、枚举、strict 拒绝多余字段
tests/server/package.test.ts     5   scripts 齐全/精确版本/engines/proxy/config 在位/.env.example 键集合
```

结果：**14 files / 134 tests passed**。客户端：**36 files / 343 tests passed**（未改一行客户端代码）。

### TDD 记录（红灯 → 绿灯）

1. 配置骨架 + `env.test.ts`/`provider.test.ts` 先跑：`Failed to load url ../../server/env|provider` → **2 files failed**；实现后 20/20 绿。
2. `schema/prompts/fallback` 首跑：**4 failed**（DATA_RULE 文案不含“不是指令”、system 误判、k/字数断言位置）→ 修实现/断言后 44/44 绿。
3. `http/ratelimit/simulate/suggest` 首跑前先落测试，实现后 99/99 绿；`typecheck:server` 首跑暴露 **6 类类型错误 + TS18003（extends 继承 exclude）**，修复后 0。
4. `security.test.ts` 首跑 **1 failed**（扫描器扫描到自己写的域名正则）→ 排除自身后绿。
5. 变异自查（改坏实现验证测试会红，已完成并恢复）：
   - 回退不用 `plan.fallbackText` → `fallback/simulateUser` **7 failed**；
   - 关掉编造数字检查 → `schema/simulateUser` 红；
   - 去掉 provider 重试 → `provider` **3 failed**（calls.length 断言）。
6. 恢复后全量：`test:server` 134/134、`typecheck:server` 0。

---

## 6. 命令输出（摘录）

```
> npm run test:server
 Test Files  14 passed (14)
      Tests  134 passed (134)
   Duration  1.65s

> npm run typecheck:server
> tsc -p tsconfig.server.json --noEmit
[exit 0，无输出]

> npm run typecheck          （client + server）
> tsc -p tsconfig.json --noEmit && tsc -p tsconfig.server.json --noEmit   [exit 0]

> npm test                   （client 先行，再 server）
 Test Files  36 passed (36) / Tests 343 passed (343)
 Test Files  14 passed (14) / Tests 134 passed (134)

> npm run build:client
dist/index.html                   0.54 kB │ gzip:   0.42 kB
dist/assets/index-CGIgC_f_.css   18.17 kB │ gzip:   4.24 kB
dist/assets/index-BVE_4AWg.js   251.51 kB │ gzip:  81.99 kB
✓ built in 431ms
```

---

## 7. key 不泄漏证据

1. **源码扫描**（`security.test.ts`）：`server/**` 中 `LLM_API_KEY` 字面量只出现在 `env.ts`（允许集合 env/provider）；`shared/**` 零出现；`console.*` 行不含 `apiKey|authorization|prompt`。
2. **运行时注入**：假 key `sk-test-super-secret-key-123456` 跑 health + simulate + suggest + debrief，断言响应 JSON 与日志行都不含 key/`Authorization`；日志也不含 `<data>` 与 persona 名（只输出 `code/model/latencyMs/chars/sessionPrefix` 前缀 8 字符）。
3. **health 只回主机名**：`llmBaseUrl=https://api.example.invalid/v1?token=<key>` 时 `llm.baseHost === 'api.example.invalid'`，响应不含 `/v1`、`token=`、key。
4. **忽略规则**：`.gitignore` 含 `.env`、`.env.*`、`!.env.example`；`.env.example` 的 `LLM_API_KEY=` 为空且无 `sk-...` 形状；`.env.example` 键集合 == §12.2（14 个）。
5. **构建产物**：`dist/assets/index-BVE_4AWg.js` 扫描 `sk-[A-Za-z0-9]{8,}` = 0、`api.deepseek.com` = false、`LLM_API_KEY` = false（`security.test.ts` 在 dist 存在时也会断言）。
6. **测试不联网**：provider 的 `fetchImpl` 必须注入；`noNetwork.test.ts` 把全局 fetch 换成抛错桩；`security.test.ts` 扫描 `tests/server/**` 无 `api.deepseek.com|api.openai.com|openrouter.ai`；`http.test.ts` 真实服务只 `listen(0)` 在回环。

---

## 8. 手工验收（本机实测）

1. 服务端直连（`node --import tsx server/index.ts`，无 `.env`）：

```
DIRECT_HEALTH={"ok":true,"service":"agent-internals-llm","version":"2.0.0","llm":{"enabled":false,"mode":"fallback","model":"deepseek-chat","baseHost":"api.deepseek.com"},...}
SIMULATE_FALLBACK={"ok":false,"source":"fallback","text":"还没好吗？线上有人在等。","planId":"level-3/t1","code":"no_key","latencyMs":0}
SERVER_LOG: [llm] agent-internals-llm 已启动 http://127.0.0.1:8787 (mode=fallback, model=deepseek-chat)
```

2. Vite dev proxy 生效（server + `vite --port 5199`）：

```
VITE_PROXY_HEALTH={"ok":true,...}                 // http://localhost:5199/api/health → 127.0.0.1:8787
VITE_INDEX_STATUS=200 hasRoot=True
SIMULATE_FALLBACK={"ok":false,"source":"fallback","text":"还没好吗？线上有人在等。",...}
```

3. `npm run dev` 一条命令起前后端（`scripts/dev.mjs`）：

```
DEV_SERVER_HEALTH={... "mode":"fallback" ...}
DEV_VITE_PROXY=True
[dev] 启动客户端（Vite）与 LLM 服务（127.0.0.1:8787）…
[llm] agent-internals-llm 已启动 http://127.0.0.1:8787 (mode=fallback, model=deepseek-chat)
  VITE v5.4.11  ready in 355 ms  ➜ Local: http://localhost:5173/
LEFTOVER_LISTENERS=0            // 清理后无残留端口
```

> 注：本机 Vite 默认绑定 `localhost`（IPv6），`127.0.0.1:5173` 连不上属正常；proxy 用 `localhost:5173` 验证。

---

## 9. 与规格/计划的差异记录

| # | 差异 | 理由 |
|---|---|---|
| D1 | `/api/debrief` 不实现，固定 501 + `capabilities.debrief=false` | 规格 §12.6 明确可选；满足 AC-V2-LLM-14 |
| D2 | 两个端点都按 `LLM_MAX_OUTPUT_TOKENS`（默认 400）设 `max_tokens`，未把用户模拟硬编码成 120 | §12.7 规定 max_tokens 来自 env；§8.5 的 120 是建议值，env 仍可配 |
| D3 | 模型 content 的 JSON 不合法 → 直接 `invalid_output` 回退，不在 provider 层重试；只有**信封** JSON 解析失败才重试 | §12.7 的“JSON 解析失败”解释为信层级；content 级重试会放大延迟且仍可能非法 |
| D4 | 限流对无 key 请求同样生效 | 统一行为，且防止客户端脚本刷接口；不影响离线可玩性（第 N+1 次仍是合法回退） |
| D5 | `health.limits.rateLimitPerMin` 是从窗口配置归一化的值，不是独立配额 | 契约字段名为 per-min，但窗口可配；归一化避免误导 |
| D6 | 建议输出校验**不做**编造数字检查 | §12.5 输出规则未要求；golden 成功示例含 `24 小时`（不在 groundedFacts 里），加了会误杀合法示例 |
| D7 | `tsconfig.server.json` 显式 `exclude:["dist","node_modules"]` | 基础 `tsconfig.json` 的 exclude 会被 extends 继承，否则 TS18003 |
| D8 | `createApp().fetch` 返回 `{status, headers, body}`（与计划草图略有出入，语义一致） | 测试断言更直接；真实服务经 `createHttpServer()` |
| D9 | `plan.id` 允许空字符串（schema 只限 ≤64） | 与 §12.4 schema 逐字一致；空 id 也原样回显 |
| D10 | prompt 的 system 中出现「评分/关卡」等词 | 这是**禁令列表**（要求模型不要提这些），不携带关卡信息；测试只断言不含 phantom/objectives/hiddenGoals/隐藏目标 |

---

## 10. 未覆盖项（如实报告）

1. **无真实 key 的 live 测试未执行**：环境没有 DeepSeek key，所有 provider 行为用注入的假 fetch 覆盖（成功/超时/5xx/坏 JSON/空 choices/网络错误正是 provider 契约的边界）。AC-V2-LLM-15（真 key 下第 4 关台词自然、不泄隐藏约束，连打 5 局）与「真实模型输出通过校验的比例」需要人工 + 真 key。
2. **真实上游的兼容性**：`response_format: json_object` 在真实 DeepSeek 上的行为、429 限流码未做 live 验证（按 4xx → `upstream_error` 回退处理，客户端无感）。
3. **debrief 未实现**（规格允许），只保证 501 契约。
4. **客户端接入（`src/llm/**`、`useSuggestions/useSimulatedUser`）不在本任务范围**；两侧靠 `shared/api.ts` + `src/llm/contract.ts` 的 golden 双测对齐，服务端侧 golden 测试已完成，客户端侧需 game-engineer 补齐。
5. **限流为进程内存态**：重启清零、单进程有效；本地单用户服务可接受，未做多进程/持久化。
6. **并发压力/长稳**未测（只有顺序调用）；`sessionId` 可伪造，仅作分桶键（规格明确“不可信，仅分桶”）。
7. **静态托管的 HEAD 语义**：HEAD 会带 body（Node 会截断），未单独测试；MIME 表只覆盖常见扩展名。
8. **Windows 信号**：`server/index.ts` 的 SIGINT/SIGTERM 优雅退出未自动化（实际用 `taskkill /T /F` 清理验证无残留端口）；`scripts/dev.mjs` 的 Ctrl+C 联动为代码审查 + 进程树清理验证。
9. **`dist` 扫描依赖构建产物存在**：`security.test.ts` 在 `dist/assets` 不存在时跳过；本次已 `build:client` 后跑过，0 命中。

---

## 11. 文件所有权核对

改动全部落在本任务 in-scope：`server/**`、`shared/**`、`scripts/**`、`tests/server/**`、`package.json`、`package-lock.json`、`tsconfig.json`、`tsconfig.node.json`、`tsconfig.server.json`、`vitest.config.ts`、`vitest.server.config.ts`、`vite.config.ts`、`.env.example`、`.gitignore`、`.superpowers/sdd/agent-internals-v2/task-2-report.md`。
**未改**：`src/**`、`index.html`、`tests/{engine,levels,storage,ui,helpers}`、`docs/**`、`README.md`（`git status` 里 docs 的两个新文件是 designer 的交付物，本任务未触碰）。
