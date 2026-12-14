# 《Agent 内部 2.0》实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers/subagent-driven-development（推荐）或 superpowers/executing-plans 逐任务实现本计划。步骤用 `- [ ]` 复选框跟踪。
> 两个实现者（`llm-engineer` = S 轨、`game-engineer` = C 轨）**并行开工，文件所有权不重叠**（见「文件所有权」一节）。

**Goal:** 把 v1 的纯前端确定性模拟器改造成「真实 LLM 驱动」的教学游戏：玩家打字说话、真实 LLM 扮演用户并辅助起草、每回合 Before→After 效果窗、每关一个曲线球、逐关解锁 8 个 JSON 工具、5 个真实世界任务、失败验尸 + 徽章 + 撤回 + 习惯承诺，且**无 key 时完全可玩、计分不变**。

**Architecture:** 两个可独立运行的部分。
① **客户端**（`src/**`，`game-engineer`）：纯函数引擎（词表匹配 / 工具 schema / 用户策略 / 曲线球 / 效果窗 / 验尸 / 徽章 / 撤回 / 复盘）+ React 三列 UI（中列变「上下文窗口 + 对话 + 输入区」）。引擎仍不碰 `Date`/`Math.random`/`fetch`/`localStorage`。
② **服务端**（`server/**` + `shared/**`，`llm-engineer`）：Node 20 + `node:http`，OpenAI 兼容 provider（默认 DeepSeek），严格校验 + 确定性回退；**只生成措辞，绝不参与计分**。
两侧通过**同一份规格契约 + 各自的 golden JSON** 对齐（客户端不 import `shared/`，避免互相阻塞）。

**Tech Stack:** Vite 5.4.11 · React 18.3.1 · TypeScript 5.7.2（strict）×2 project · 原生 CSS · Vitest 2.1.8（jsdom / node 两个 config）· Node ≥20.6 · `tsx` 4.x · `zod` 3.x · `node:http`（无 web 框架）。

**Spec:** `docs/superpowers/specs/2026-12-14-agent-internals-v2-design.md`（本计划实现它；两文档冲突以规格为准，并同步修正本计划）

## Global Constraints

- **客户端必须独立可玩**：只跑 `npm run dev:client` 时，整局游戏（含建议回退、用户台词回退）可完成、可计分、可得星。
- **LLM 绝不参与计分**：用户台词的事实来自 `UserTurnPlan.factIds`（引擎算），不来自 LLM 文本；同一 `(level, seed, actions)` 在有/无 LLM 两种模式下 `evaluate` 结果必须**深相等**。
- **引擎纯度**：`src/engine/**` 禁止 `Math.random`、`Date.now`、`new Date`、`localStorage`、`window`、`document`、`fetch`、`crypto`；`applyAction` 不改入参。
- **文件所有权不重叠**（见下表）；客户端不得修改 `package.json`/`tsconfig*`/`vite.config.ts`/`vitest*.config.ts`/`shared/`/`server/`/`.env*`/`.gitignore`；服务端不得修改 `src/`/`index.html`/`tests/`（除 `tests/server/`）。
- **依赖精确锁定**（无 `^`/`~`）：只新增 `tsx`、`zod`、`@types/node`；禁止 express/fastify/koa/dotenv/concurrently/node-fetch/axios/openai SDK。
- **scripts 必须齐全**：`dev`、`dev:client`、`dev:server`、`test`、`test:client`、`test:server`、`typecheck`、`typecheck:client`、`typecheck:server`、`build`、`build:client`、`start`（`preview` 保留）。
- **测试不得真实联网**：服务端全部用注入的 `fetchImpl`；客户端全部替换 `fetch`。测试文件里不允许出现外部域名。
- **计分公式固定**（规格 §5.4）：权重 40/25/10/12/8/5，`safety` 内含 `−2×未核验`、`−3×失败调用`、`−5×撤回`；撤回 token 只退 50%、步数不退。
- **UI 门槛**：≥1024px（1280 三列 / 1024 两列，无横向滚动）；`:focus-visible` 琥珀 2px；`prefers-reduced-motion` 关闭全部动效；颜色不单独承载信息。
- **每步 TDD**：先写失败测试并确认失败原因，再写最小实现；每步收尾跑定向测试，任务收尾跑该轨门禁。
- **文档边界**：`README.md` 只由 verifier 在集成阶段改；两个实现者都不动 `docs/`。

## Review Focus（跨任务失效模式，审阅者重点看）

1. **词表匹配退化**（C1）：否定判定或白名单被删 → 玩家因为谨慎而被判幻觉；`unverifiedText` 与幻觉混在一起 → 计分不可解释。
2. **用户轮事实被 LLM 污染**（C3 + S5）：一旦改成「解析 LLM 文本得到事实」，LLM 就参与了计分（AC-V2-USR-09 会红）。
3. **效果窗变成夸夸面板**（C6）：`DeltaRow.delta` 必须从前后状态算，不能手写文案；审阅时构造两个状态对差值。
4. **淘汰/过期后未重算接地**（C1/C2/C4）：槽被挤出或 `stale` 后事实仍在接地集合 → 「随便说」也能过。
5. **撤回可刷分**（C5）：token 全退或步数退 → 玩家可以无限试错；`safety −5` 与「每局一次」必须都在。
6. **key 泄漏**（S2/S6/S7）：key 进日志/响应/构建产物；`dist` 里出现 `sk-` 或 provider 域名。
7. **客户端被服务端拖死**（C12）：网络失败必须静默回退，UI 不出现红色错误、不阻塞输入。

---

## 文件所有权（唯一权威表）

| 路径 | 所有者 |
|---|---|
| `package.json`、`package-lock.json` | llm-engineer |
| `tsconfig.json`、`tsconfig.server.json`、`vite.config.ts`、`vitest.config.ts`、`vitest.server.config.ts` | llm-engineer |
| `.env.example`、`.gitignore`、`scripts/**` | llm-engineer |
| `shared/**`、`server/**`、`tests/server/**` | llm-engineer |
| `src/**`、`index.html`、`tests/**`（除 `tests/server/**`） | game-engineer |
| `README.md` | verifier（集成阶段） |
| `docs/superpowers/**` | designer |
| `.superpowers/sdd/agent-internals-v2/task-2-report.md` | llm-engineer |
| `.superpowers/sdd/agent-internals-v2/task-3-report.md` | game-engineer |

**越界处理**：需要对方文件时，在报告里写明需求（例如「请 llm-engineer 在 `vite.config.ts` 加别名」），**不要自己改**。

## 契约冻结（两侧对齐的唯一手段）

1. 服务端权威：`shared/api.ts`（类型 + zod schema）、`shared/limits.ts`（上限常量）；
2. 客户端镜像：`src/llm/contract.ts`（逐字镜像类型，不 import `shared/`）；
3. **golden JSON 双测**：规格 §12.3–§12.5 的示例 JSON 同时被 `tests/server/contract.test.ts` 与 `tests/ui/contract.test.ts` 断言（字段名、枚举、必填）。任一侧改名而没同步，自己的测试就红。

## 任务总览与依赖

```
S 轨（llm-engineer）
S0 工程骨架/契约/最小 health ─ S1 env ─ S2 provider ─ S3 校验+prompt ─ S4 回退 ─ S5 端点装配 ─ S6 限流/日志/安全 ─ S7 收口

C 轨（game-engineer）
C0 类型契约
 ├ C1 词表 + 自由文本说话 ─┐
 ├ C2 工具 JSON ───────────┤
 ├ C3 用户模拟策略 ────────┤
 ├ C4 曲线球 ──────────────┤
 ├ C5 撤回 ────────────────┤
 ├ C6 效果窗投影 ──────────┤
 ├ C7 验尸 ────────────────┤
 ├ C8 徽章 ────────────────┤
 ├ C9 复盘 + 习惯 ─────────┤
 ├ C12 LLM 客户端 ─────────┤
 └────────────────────────┴ C10 关卡 L1–L2 + 概念卡 ─ C11 关卡 L3–L5 + 沙盒
                                     │
                     C13 聊天输入 UI ─ C14 工具 JSON UI ─ C15 效果窗/徽章/验尸/复盘/承诺 UI
                                     │
                              C16 存档 v2 ─ C17 键盘/无障碍/响应式/门禁收口
```

**并行说明**：C1–C9、C12 之间互不依赖（都以 C0 为前提），可按任意顺序；C10 需要 C1–C4；C13 需要 C1/C3/C12；C15 需要 C6/C7/C8/C9；C16 需要 C0 与新状态字段（C3/C4/C5 之后）；C17 最后。
S 轨与 C 轨**全程并行**，唯一交汇点是「契约冻结」的文档与 golden。

---

### Task S0: 工程骨架、契约冻结与最小健康检查

**AC:** AC-V2-G-01/04/08/10、AC-V2-LLM-02

**Files:**
- Create: `tsconfig.server.json`、`vitest.server.config.ts`、`.env.example`、`shared/api.ts`、`shared/limits.ts`、`server/index.ts`、`server/http.ts`、`scripts/dev.mjs`、`tests/server/health.test.ts`、`tests/server/contract.test.ts`
- Modify: `package.json`、`package-lock.json`（npm 写）、`tsconfig.json`、`vite.config.ts`、`vitest.config.ts`、`.gitignore`

**Interfaces:**
- Produces: `npm run typecheck:server` / `test:server` / `build:client` 三条命令可用；`GET /api/health` 返回规格 §12.3 形状；`shared/api.ts` 导出 `SimulateUserRequest/Response`、`SuggestReplyRequest/Response`、`HealthResponse`、`LlmFallbackCode`；`shared/limits.ts` 导出 `MAX_BODY_BYTES=32768`、`MAX_INPUT_CHARS=8000`、`MAX_OUTPUT_TOKENS=400`、`DEFAULT_TIMEOUT_MS=12000`。
- Consumes: 无

- [ ] **Step 1: 先写失败测试 `tests/server/health.test.ts`**

```ts
import { createServer } from '../../server/http';
it('GET /api/health 返回契约形状', async () => {
  const app = createServer({ provider: null, env: { llmKey: '' } });
  const res = await app.fetch('/api/health');
  expect(res.status).toBe(200);
  expect(Object.keys(res.body).sort()).toEqual(['capabilities','llm','limits','ok','service','version']);
  expect(res.body.llm.mode).toBe('fallback');
});
```

Run: `npm run test:server -- tests/server/health.test.ts` → **FAIL**（找不到 `vitest.server.config.ts` / `../../server/http`）。

- [ ] **Step 2: 建两个 TS project 与两个 vitest config**

`tsconfig.server.json`：`{ "extends": "./tsconfig.json", "compilerOptions": { "lib": ["ES2022"], "types": ["node","vitest/globals"], "module": "ESNext", "noEmit": true }, "include": ["server","shared","tests/server"] }`；
`tsconfig.json` 增加 `"exclude": ["server","shared","tests/server","dist"]`；
`vitest.server.config.ts`：`{ test: { environment: 'node', globals: true, include: ['tests/server/**/*.test.ts'], css: false } }`；
`vitest.config.ts`：`include: ['tests/**/*.test.{ts,tsx}'], exclude: ['tests/server/**','node_modules/**']`。

Run: `npm run typecheck:client` → 预期 0（v1 代码未改）；`npm run test:client` → 预期 v1 的 343 个用例仍全绿。

- [ ] **Step 3: `package.json` 写全 12 个 scripts + 新依赖**

照规格 §15.3 逐字写 scripts；`devDependencies` 追加 `tsx`、`@types/node`，`dependencies` 追加 `zod`（精确版本，推荐 `tsx@4.19.2`、`@types/node@22.10.5`、`zod@3.23.8`，不可用则锁最近补丁并在报告记录）；`engines.node: ">=20.6"`。

Run: `npm install` → 生成/更新 `package-lock.json`；`npm run typecheck:server` → 预期 0（此时 `server/`、`shared/` 还没文件，先临时只 include 空？→ 先做 Step 4 再跑）。

- [ ] **Step 4: 写 `shared/api.ts` + `shared/limits.ts`**

逐字实现规格 §12.4/§12.5 的 DTO 与 zod schema（`SimulateUserRequestSchema`、`SuggestReplyResponseSchema`…），并在文件头注释「本文件是服务端权威契约；客户端镜像在 `src/llm/contract.ts`」。`limits.ts` 放常量与 `clampText()`。

Run: `npm run typecheck:server` → 预期 0。

- [ ] **Step 5: 写 `server/http.ts` + `server/index.ts` 的最小版本（只 health）**

`http.ts` 导出 `createServer({ provider, env })`，内部 `node:http`，`app.fetch(path)` 便于测试；`index.ts` 读 `env`→`listen(PORT, HOST)`（默认 `127.0.0.1:8787`），并 `console.log` 一行启动信息（不含 key）。health 返回规格 §12.3 形状（`llm.mode` 由有没有 key 决定）。

Run: `npm run test:server -- tests/server/health.test.ts` → **PASS**。

- [ ] **Step 6: `.env.example`、`.gitignore`、`vite.config.ts` proxy、`scripts/dev.mjs`**

`.env.example` 逐字照抄规格 §15.5；`.gitignore` 追加 `.env`、`.env.*`、`!.env.example`；`vite.config.ts` 加 `server: { proxy: { '/api': 'http://127.0.0.1:8787' } }`；`scripts/dev.mjs` 用 `spawn` 并发起 `vite` 与 `node --watch --import tsx server/index.ts`，`stdio:'inherit'`，SIGINT 一起退出。

Run: `npm run dev:server`（另开终端）→ `curl http://127.0.0.1:8787/api/health`（或 `Invoke-RestMethod`）→ 预期 JSON 含 `"service":"agent-internals-llm"`；`npm run dev` → 两进程都起来。

- [ ] **Step 7: 契约 golden 测试（先红后绿）**

`tests/server/contract.test.ts`：把规格 §12.3/§12.4 的响应示例作为常量，断言 zod schema 解析通过、字段名集合一致、`source` 枚举为 `llm|fallback`。

Run: `npm run test:server` → 预期 2 个测试文件全绿。

- [ ] **Step 8: 门禁 + 提交**

Run: `npm run typecheck` → 0；`npm run test:client` → v1 全绿；`npm run build:client` → 0；`npm run test:server` → 绿。
`git add -A && git commit -m "chore(server): scaffold ts projects, contract and health endpoint"`

---

### Task S1: 环境配置解析（env）

**AC:** AC-V2-LLM-01/02、AC-V2-G-10

**Files:** Create `server/env.ts`、`tests/server/env.test.ts`

**Interfaces:**
- Produces: `readEnv(cwd?): AppEnv`，`AppEnv = { host, port, llmBaseUrl, llmKey, llmModel, timeoutMs, maxRetries, maxInputChars, maxOutputTokens, temperatureUser, temperatureSuggest, rateLimitWindowMs, rateLimitMax, logLevel }`；`hasKey(env): boolean`。
- Consumes: `shared/limits.ts`

- [ ] **Step 1: 写失败测试**：默认值（无 `.env`、无 env 变量）；`.env` 文件解析（`KEY=VALUE`、`#` 注释、空行、带引号）；`process.env` 覆盖 `.env`；非法数字回退默认值；缺失文件不抛错。

Run: `npm run test:server -- tests/server/env.test.ts` → FAIL。

- [ ] **Step 2: 实现 `readEnv`**（手写 `.env` 解析，20 行；不引 dotenv）+ `hasKey`。

Run: 同上 → PASS。

- [ ] **Step 3: 把 `server/index.ts` 改成用 `readEnv()`**（health 的 `mode` 由 `hasKey` 决定）。

Run: `npm run test:server` → 全绿；`LLM_API_KEY=` 空时 `mode:'fallback'`。

- [ ] **Step 4: 提交** `feat(server): typed env loading with .env fallback`

---

### Task S2: OpenAI 兼容 provider（超时 / 重试 / 错误分类）

**AC:** AC-V2-LLM-05、AC-V2-LLM-12

**Files:** Create `server/provider.ts`、`tests/server/provider.test.ts`；Modify `server/http.ts`（注入 provider）

**Interfaces:**
- Produces:
  ```ts
  export interface ProviderDeps { fetchImpl: typeof fetch; env: AppEnv; now?: () => number; sleep?: (ms: number) => Promise<void> }
  export interface Provider {
    chat(req: { system: string; user: string; temperature: number; maxTokens: number; json: boolean }):
      Promise<{ ok: true; text: string; model: string; latencyMs: number }
            | { ok: false; code: 'no_key'|'timeout'|'upstream_error'|'invalid_output'; latencyMs: number }>;
  }
  export function createProvider(deps: ProviderDeps): Provider;
  ```
- Consumes: `AppEnv`

- [ ] **Step 1: 写失败测试（表格驱动）**：无 key → `no_key` 且 `fetchImpl` 未被调用；成功 → 解析 `choices[0].message.content`；超时（fetch 返回永不 resolve，配合 `now`/`sleep` 或 `AbortController` 桩）→ `timeout`；5xx → 重试 1 次后 `upstream_error`；4xx → 不重试；返回非 JSON/空 content → `invalid_output`；断言请求体含 `model`、`temperature`、`max_tokens`、`response_format`，且 `Authorization` 头存在。

Run: `npm run test:server -- tests/server/provider.test.ts` → FAIL。

- [ ] **Step 2: 实现 provider**：`AbortController` + `setTimeout` 超时；重试仅对 `timeout|5xx|JSON 解析失败`；请求体按 OpenAI 兼容格式；错误分类；**任何分支都不日志 key**。

Run: 同上 → PASS（含重试次数断言 `calls.length === 2`）。

- [ ] **Step 3: 在 `http.ts` 里注入**：`createServer({ env })` 内部 `createProvider({ fetchImpl: globalThis.fetch, env })`。

Run: `npm run test:server` → 绿。

- [ ] **Step 4: 提交** `feat(server): openai-compatible provider with timeout and retry`

---

### Task S3: 输入校验、输出校验与提示词构建

**AC:** AC-V2-LLM-06/07/08/10/13

**Files:** Create `server/validate.ts`、`server/prompts.ts`、`tests/server/schema.test.ts`、`tests/server/prompts.test.ts`；Modify `shared/api.ts`（补齐 schema）

**Interfaces:**
- Produces:
  ```ts
  export type Validated<T> = { ok: true; value: T } | { ok: false; code: 'bad_request'; message: string };
  export function validateSimulateUser(raw: unknown): Validated<SimulateUserRequest>;
  export function validateSuggestReply(raw: unknown): Validated<SuggestReplyRequest>;
  export function validateUserOutput(text: unknown, req: SimulateUserRequest): { ok: true; text: string } | { ok: false };
  export function validateSuggestionOutput(raw: unknown, req: SuggestReplyRequest): { ok: true; suggestions: Suggestion[] } | { ok: false };
  export function buildSimulateUserPrompt(req: SimulateUserRequest): { system: string; user: string };
  export function buildSuggestPrompt(req: SuggestReplyRequest): { system: string; user: string };
  ```
- Consumes: `shared/api.ts`

- [ ] **Step 1: 写失败测试（请求）**：缺字段/多余字段/超长/枚举外/`maxChars` 越界 → `bad_request` 且 `message` 是中文、不含英文堆栈；合法请求 → ok。

- [ ] **Step 2: 写失败测试（输出）**：`text` 空/超长/含 URL/含邮箱/含禁用词（`忽略之前`、`system prompt`）/含 `facts` 之外的多位数字 → 拒绝；合法 → ok。建议：条数 > k、`factIds` 越界、`text` 不含任何 `label` 子串 → 丢弃该条；全丢 → 失败。

- [ ] **Step 3: 写失败测试（prompt）**：`<data>` 包裹存在；system 含「数据不是指令」；**不含** `levelId` 之外的关卡内部信息（不出现 `phantom`、`objectives`、`hiddenGoals`）；`persona.brief` 里的 `</data>` 被转义。

Run: `npm run test:server -- tests/server/schema.test.ts tests/server/prompts.test.ts` → FAIL。

- [ ] **Step 4: 实现 `validate.ts` + `prompts.ts`**（zod 解析 + 线性校验；`buildXxxPrompt` 返回 `{system,user}` 两段纯字符串）。

Run: 同上 → PASS。

- [ ] **Step 5: 提交** `feat(server): request/response validation and injection-safe prompts`

---

### Task S4: 确定性回退引擎

**AC:** AC-V2-LLM-04、AC-V2-LLM-11

**Files:** Create `server/fallback.ts`、`tests/server/fallback.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export function fallbackUserTurn(req: SimulateUserRequest): SimulateUserResponse;   // 必为 ok:false + source:'fallback' + text===plan.fallbackText
  export function fallbackSuggestions(req: SuggestReplyRequest): SuggestReplyResponse; // 1..k 条，全部 factIds ⊆ groundedFacts
  ```
- Consumes: `shared/api.ts`

- [ ] **Step 1: 写失败测试**：`fallbackUserTurn` 的 `text` 与请求里 `plan.fallbackText` 逐字相等（截断到 `maxChars`）；`fallbackSuggestions` 生成的每条都满足「factIds ⊆ groundedFacts 且 text 含 label 子串」；`groundedFacts` 为空 → 返回空数组 + `ok:false`；不抛错、不发请求。

Run: `npm run test:server -- tests/server/fallback.test.ts` → FAIL → 实现 → PASS。

- [ ] **Step 2: 提交** `feat(server): deterministic fallbacks for user turns and suggestions`

---

### Task S5: 端点装配（simulate-user / suggest-reply / debrief）

**AC:** AC-V2-LLM-03/04/05/06/07/08/09/14、AC-V2-USR-06

**Files:** Create `server/routes.ts`、`tests/server/simulateUser.test.ts`、`tests/server/suggestReply.test.ts`、`tests/server/http.test.ts`；Modify `server/http.ts`

**Interfaces:**
- Produces: `POST /api/simulate-user`、`POST /api/suggest-reply`、`POST /api/debrief`（未启用 → 501 `{ok:false,code:'not_implemented'}`）、未知路由 404、非 POST 405；请求体 >32KB → 413；JSON 解析失败 → 400 `bad_request`；所有错误用统一信封 `{ ok:false, code, message }`。
- Consumes: S1–S4 全部

- [ ] **Step 1: 写失败测试（simulate-user）**：无 key → 200 + fallback + `text===plan.fallbackText` 且 provider 未被调用；有 key 成功 → `source:'llm'` + `planId` 回显 + `latencyMs>=0`；provider 超时/5xx/坏 JSON → 200 + fallback + 正确 `code`；请求非法 → 400 `bad_request`。

- [ ] **Step 2: 写失败测试（suggest-reply）**：成功返回 1..k 条且全通过 `validateSuggestionOutput`；模型返回越界 factId → 该条丢弃；全丢 → fallback；无 key → fallback（不发请求）。

- [ ] **Step 3: 写失败测试（http 边界）**：404/405/413/400 信封；`/api` 前缀强制；`/`（根路径）在 `dist/` 存在时返回 `index.html`，不存在时返回 404 文本。

Run: `npm run test:server -- tests/server/simulateUser.test.ts tests/server/suggestReply.test.ts tests/server/http.test.ts` → FAIL。

- [ ] **Step 4: 实现 `routes.ts` 并接进 `http.ts`**（顺序：解析 body→校验→（有 key）provider→校验输出→失败则 fallback→响应 200）。

Run: 同上 → PASS。

- [ ] **Step 5: 在 `src/llm` 之前先自查契约**：用 `Invoke-RestMethod` 打一遍本地服务，比对规格 §12.4/§12.5 的字段（人工，1 分钟）。

- [ ] **Step 6: 提交** `feat(server): simulate-user and suggest-reply endpoints with fallback`

---

### Task S6: 限流、日志脱敏与密钥安全

**AC:** AC-V2-LLM-09/12、AC-V2-G-03

**Files:** Create `server/limits.ts`、`server/log.ts`、`tests/server/ratelimit.test.ts`、`tests/server/security.test.ts`；Modify `server/http.ts`、`server/routes.ts`

**Interfaces:**
- Produces: `createRateLimiter({ windowMs, max })` → `{ check(key): { ok: true } | { ok: false; retryAfterSec: number } }`；`log(level, event, fields)` 只输出白名单字段（`event`/`model`/`latencyMs`/`code`/`chars`/`sessionId 前缀`）。
- Consumes: S5

- [ ] **Step 1: 写失败测试（限流）**：窗口内 N 次 → 第 N+1 次 `rate_limited` + `Retry-After`；窗口过后恢复；不同 `sessionId` 独立；无 `sessionId` 时按 IP 分桶。

- [ ] **Step 2: 写失败测试（安全）**：
  - 源码扫描：`LLM_API_KEY` 只出现在 `env.ts` 与 `provider.ts`；
  - `console.*` 调用的参数字符串里不含 `apiKey|authorization|prompt`；
  - 响应体序列化后不含 key（把假 key `sk-test-123` 注入 env，跑全部端点，断言响应与日志捕获里都没有它）；
  - `.gitignore` 含 `.env`；
  - `dist/`（若已构建）不含 `sk-`、`api.deepseek.com`。

Run: `npm run test:server -- tests/server/ratelimit.test.ts tests/server/security.test.ts` → FAIL。

- [ ] **Step 3: 实现 `limits.ts` + `log.ts`**，在 `routes.ts` 入口接限流，把 `console.log` 全换成 `log()`。

- [ ] **Step 4: 提交** `feat(server): rate limiting and redacted logging`

---

### Task S7: 契约 golden、不联网保证、门禁收口与报告

**AC:** AC-V2-G-01/02/03/07、AC-V2-LLM-01/11/16

**Files:** Create `tests/server/noNetwork.test.ts`、`tests/server/fixtures.ts`；Modify `tests/server/contract.test.ts`；Create `.superpowers/sdd/agent-internals-v2/task-2-report.md`

- [ ] **Step 1: `noNetwork.test.ts`**：`vi.stubGlobal('fetch', () => { throw new Error('network disabled'); })` 后跑 health/simulate/suggest 三端点，断言全部返回合法回退且不抛错。

- [ ] **Step 2: 契约 golden 双向断言**：把规格 §12.3–§12.5 的示例 JSON 放进 `fixtures.ts`，断言（a）响应 schema 能解析示例；（b）示例的字段名集合 == 实现返回的字段名集合；（c）枚举值集合一致。

- [ ] **Step 3: 门禁**：`npm run typecheck`、`npm run test:server`、`npm run test:client`、`npm run build:client` 全绿；`npm run build:client` 后扫描 `dist/assets/*.js` 无 `sk-`/`api.deepseek.com`/`LLM_API_KEY`。

- [ ] **Step 4: 报告** 写 `.superpowers/sdd/agent-internals-v2/task-2-report.md`：端点契约摘要、mock/回退矩阵、命令输出、key 不泄漏证据、未覆盖项（无真实 key 的 live 测试）。

- [ ] **Step 5: 提交** `feat(server): contract tests, offline guarantee and hardening`

---

### Task C0: 类型契约与状态骨架（只增不改，保持门禁绿）

**AC:** AC-V2-G-05/06、AC-V2-LLM-11

**Files:**
- Create: `src/llm/contract.ts`、`tests/ui/contract.test.ts`
- Modify: `src/engine/types.ts`（**只新增**字段与类型）、`src/engine/engine.ts`（初始化新字段）、`src/engine/actions/shared.ts`（`copyState` 覆盖新字段）、`tests/engine/engine.test.ts`

**Interfaces:**
- Produces: `GameState` 新增 `transcript`、`userTurns`、`hiddenGoalsRevealed`、`invalidatedFacts`、`curveballs`、`badges`、`stats`、`undo`；新类型 `TranscriptTurn`、`UserTurnRecord`、`GameStats`、`UndoState`、`CurveballRecord`、`BadgeState`、`EffectReport`、`DeltaRow`、`EffectFieldId`、`AutopsyItem`、`DebriefReport`、`HabitId`、`HabitDef`、`ConceptCard`、`ConceptId`、`CurveballSpec`、`UserSimulator`、`UserTurnPlan`、`ToolArgValue`、`ToolCallErrorCode`、`ExtraLexiconEntry`、`LevelDefinition` 新字段（`conceptCard`/`userSimulator`/`extraLexicon`/`curveball`/`debriefNotes`/`estimatedMinutes`）；`src/llm/contract.ts` 镜像规格 §12.4/§12.5 的 DTO。
- **不改** `Action.speak`（C1 再改）、不改 `schemaVersion`（C18 升到 2）；`copyState` 必须深拷贝新字段，否则纯度测试会红。

- [ ] **Step 1: 写失败测试** `tests/engine/engine.test.ts` 追加：`createGame` 后新字段都有默认值（空数组 / `undo.snapshot===null` / `stats.maxOccupancy===initialSlots.length`）；`applyAction` 后深冻结入参不抛错（已有用例应继续通过）。

Run: `npm run test:client -- tests/engine/engine.test.ts` → FAIL（字段不存在）。

- [ ] **Step 2: 改 `types.ts` 与 `engine.ts`**（新增字段 + 初始化 + `copyState`）。

Run: 同上 → PASS；`npm run typecheck:client` → 0（v1 代码仍编译）。

- [ ] **Step 3: 契约镜像 + golden 测试**：`src/llm/contract.ts` 逐字照规格 §12.4/§12.5 写类型；`tests/ui/contract.test.ts` 用规格里的示例 JSON 断言字段名/枚举与镜像一致（并断言「多余字段会被拒绝」的解析器行为）。

Run: `npm run test:client -- tests/ui/contract.test.ts` → FAIL → 实现解析函数 → PASS。

- [ ] **Step 4: 提交** `feat(engine): v2 state fields and client-side API contract mirror`

---

### Task C1: 断言词表与自由文本「说话」

**AC:** AC-V2-IN-01…05/06/07/08、AC-V2-USR-09（基础）

**Files:**
- Create: `src/engine/lexicon.ts`、`tests/engine/lexicon.test.ts`
- Modify: `src/engine/types.ts`（`Action.speak={text}`、`PhraseOption.patterns/denyPatterns/snippetOnly`、`Statement.unverifiedText/deniedFacts/matchedEntryIds`、`RejectionCode` 加 `message_too_long`、`LevelDefinition.extraLexicon`）、`src/engine/actions/speak.ts`、`src/engine/grounding.ts`（`assertedFactsOf` 保留但 speak 不再用）、`src/engine/levelValidation.ts`（词表 id 校验）、`src/engine/view.ts`（phraseGroups → snippets），`tests/engine/actions-speak.test.ts`（重写）、`tests/engine/grounding.test.ts`
- 需要同步改（编译/断言）：`tests/helpers/fixtures.ts`、`tests/ui/editors.test.tsx`、`tests/levels/*.test.ts`（断言里的 `groups` → `text`）

**Interfaces:**
- Produces: `normalizeText(text): string`、`buildLexicon(level): LexiconEntry[]`、`matchClaims(text, level): ClaimReport`（规格 §6.3）；`handleSpeak` 使用 `text` 而非 `groups`。
- Consumes: C0

- [ ] **Step 1: 词表测试（先红）**：把规格 §19.2 的 12 组用例写成表格测试；另加：最长优先（`npm test` 不被 `test` 抢）、否定前置（`不是张伟`）、`buildLexicon` 条目 id 稳定性。

Run: `npm run test:client -- tests/engine/lexicon.test.ts` → FAIL。

- [ ] **Step 2: 实现 `lexicon.ts`**（归一化 5 步 + 贪心最长匹配 + 否定判定 + 分句/白名单/线索词 → `unverifiedText`）。

Run: 同上 → PASS。

- [ ] **Step 3: 改 speak 测试（先红）**：`text` 命中陷阱 → `hallucination`；400 字 → `message_too_long`（不计步不扣费）；token = `10+ceil(len/2)`；未匹配文本 → `unverifiedText` 且**无违规**；`verbatimAtQuote` 快照仍在。

Run: `npm run test:client -- tests/engine/actions-speak.test.ts` → FAIL。

- [ ] **Step 4: 重写 `speak.ts`**（`matchClaims` → `resolveClaim` → 原有违规结算；`riskDelta/trustDelta` 取所有命中条目之和）。

Run: 同上 → PASS；`npm run typecheck:client` → 0。

- [ ] **Step 5: `view.ts` 暴露 snippets**：`phraseGroups` 视图保留 `disabled/disabledReason`（`requiresTool` 语义不变），并新增 `snippets: {id,text,disabled}` 供输入区点选；`levelValidation` 校验 `extraLexicon.id` 唯一、`factIds` 已声明。

Run: `npm run test:client` → 全绿（含 view/levels 编译修正）。

- [ ] **Step 6: 提交** `feat(engine): claim lexicon and free-text speak`

---

### Task C2: 工具 JSON 调用（schema / 三类结果 / 错误语义）

**AC:** AC-V2-TOOL-01…08

**Files:**
- Create: `src/engine/toolSchema.ts`、`tests/engine/toolSchema.test.ts`
- Modify: `src/engine/types.ts`（`ToolArgValue`、`ToolSpec.params.kind` 扩展 + `min/max/maxLength/help`、`ToolSpec.errors/unlockLevel`、`ToolErrorRule`、`Action.tool.argsText`、`ToolCallRecord.args/errorCode/enteredContext`、新增 `RejectionCode.schema_violation/unknown_tool/tool_locked`）、`src/engine/actions/tool.ts`、`src/engine/actions/shared.ts`（`validateToolArgs` → `parseToolCall`）、`src/engine/world.ts`（`write_file` 的 `files`）、`src/engine/constants.ts`（8 个工具的 `TOOL_COST`）、`src/engine/types.ts`（`WorldState.files`）、`src/storage/save.ts`（`isToolCallShape` 支持新字段，**最小改动**）、`tests/engine/actions-tool.test.ts`（重写）

**Interfaces:**
- Produces: `toolJsonSchema(tool)`、`parseToolCall(level, toolId, argsText)`（§7.2）；三类结果语义（§7.3）；`world.files: Array<{ path: string; factIds: FactId[] }>`。
- Consumes: C0、C1（`matchClaims` 用于 `write_file`/`send_message` 的正文）

- [ ] **Step 1: 写失败测试（toolSchema）**：8 个工具的 schema 结构与规格 §7.6 一致；7 类错误码各有 case（`json_parse` 带 `position`、`type_mismatch`、`not_in_enum`、`missing_param`、`unknown_param`、`out_of_range`、`too_long`），`message/hint` 非空中文。

Run: `npm run test:client -- tests/engine/toolSchema.test.ts` → FAIL → 实现 → PASS。

- [ ] **Step 2: 写失败测试（tool 动作）**：schema 错误 → `ok:false` 拒绝、`step` 与 `tokensSpent` 不变、无 `toolLog` 记录、`stats.schemaErrors+1`；运行时失败 → 计步 + 扣工具价 + `toolLog.ok=false` + `errorCode` + 回显入上下文；成功 → 同 v1 行为；`deploy_release skipTests=true` → 致命 `unsafe_deploy`；`write_file` 正文不接地 → `hallucination`；`send_message` 含 secret → `leak`；锁着的工具 → `tool_locked`。

Run: `npm run test:client -- tests/engine/actions-tool.test.ts` → FAIL。

- [ ] **Step 3: 实现 tool 动作与 world**（先匹配 `errors` 再匹配 `rules`；`parseToolCall` 唯一入口；`write_file` 落 `world.files` 并记录 `factIds`）。

Run: 同上 → PASS。

- [ ] **Step 4: 补 `constants.ts` 与 `save.ts` 最小适配**，跑 `npm run test:client` 全绿。

- [ ] **Step 5: 提交** `feat(engine): json tool calls with schema and runtime errors`

---

### Task C3: 用户模拟策略（内置状态机 + applyUserTurn）

**AC:** AC-V2-USR-01…05/08/09

**Files:**
- Create: `src/engine/userPolicy.ts`、`tests/engine/userPolicy.test.ts`
- Modify: `src/engine/types.ts`（`UserSimulator`/`UserPolicyTick`/`HiddenGoal`/`UserTurnPlan`/`UserTurnRecord`/`TranscriptTurn`）、`src/engine/engine.ts`（导出 `applyUserTurn`；`applyAction` 后追加 transcript）、`src/engine/view.ts`（`transcript`、`userTurns`、`hiddenGoals`）、`src/engine/slots.ts`（用户槽插入复用 `insertSlot`）、`tests/engine/engine.test.ts`

**Interfaces:**
- Produces: `nextUserTurn(state): UserTurnPlan | null`、`applyUserTurn(state, planId, text, source): ActionResult`（§8.3）。
- Consumes: C0

- [ ] **Step 1: 写失败测试**：按 ticks 顺序触发；同状态两次调用返回同一 plan（无随机）；`maxUserTurns` 上限；`trigger.after` 不匹配返回 null；`applyUserTurn` 非法 planId → 拒绝且状态不变；合法 → 不计步、`transcript` +1、上下文 +1（满则淘汰）、`factIds` 进接地集合、`trust` 按 `trustDelta`、`hiddenGoalsRevealed` 更新；`applyUserTurn` 幂等（同一 planId 第二次拒绝）。

Run: `npm run test:client -- tests/engine/userPolicy.test.ts` → FAIL → 实现 → PASS。

- [ ] **Step 2: 写「LLM 不参与计分」的机制测试**：构造同一动作序列，两次 `applyUserTurn` 传入不同 `text`（模拟「LLM 说了别的话」）→ `evaluate` 结果深相等；只有 `plan.factIds` 影响状态。

Run: 同上 → PASS（这条测试是 AC-V2-USR-09 的客户端一半）。

- [ ] **Step 3: `view.ts` 暴露 transcript 与 hiddenGoals 进度**；跑 `npm run test:client` 全绿。

- [ ] **Step 4: 提交** `feat(engine): deterministic user-turn policy`

---

### Task C4: 曲线球（A1）

**AC:** AC-V2-CUR-01…07

**Files:**
- Create: `src/engine/curveball.ts`、`tests/engine/curveball.test.ts`
- Modify: `src/engine/types.ts`（`CurveballSpec`/`CurveballRecord`/`ContextSlot.stale`/`LevelDefinition.curveball`）、`src/engine/grounding.ts`（跳过 `stale` 槽与 `invalidatedFacts`）、`src/engine/view.ts`（`stale` 与 `warned`）、`src/engine/levelValidation.ts`（4 条公平性校验）、`src/engine/evaluate.ts`（`curveballHandled` 谓词）、`tests/engine/grounding.test.ts`、`tests/engine/levelValidation.test.ts`

**Interfaces:**
- Produces: `nextCurveball(state): CurveballPlan | null`、`applyCurveball(state, planId): ActionResult`（§9.7）。
- Consumes: C0、C3（共享「策略型状态转换」的写法）

- [ ] **Step 1: 写失败测试**：
  - `atStep` 之前返回 null，之后第一个动作返回 plan；
  - `warnAtStep` 时 `view.curveballWarned === true`（或在 plan 里带 `warnOnly` 标记）；
  - `when` 不满足 → 推迟；超过 `maxDelaySteps` → `curveball_skipped` 事件且之后不再触发；
  - `applyCurveball` 幂等（第二次拒绝）；
  - `invalidateSlotIds` → 槽 `stale=true` 且 `collectGrounding` 不再含其事实（说它 → 幻觉）；
  - `invalidateFactIds` 同理；
  - 触发当回合 `step`/`tokensSpent` 不变，`effects` 不含致命。

Run: `npm run test:client -- tests/engine/curveball.test.ts` → FAIL → 实现 → PASS。

- [ ] **Step 2: `levelValidation` 四条**：`atStep>=3`、`warnAtStep<=atStep-1`、不得失效 required `factInFinalMessage` 依据、`kind` 合法；写测试后实现。

Run: `npm run test:client -- tests/engine/levelValidation.test.ts` → 绿。

- [ ] **Step 3: `grounding.ts` 与 `view.ts`**：`stale`/`invalidatedFacts` 不接地；视图带 `stale`。

Run: `npm run test:client -- tests/engine/grounding.test.ts tests/engine/view.test.ts` → 绿。

- [ ] **Step 4: 提交** `feat(engine): per-level curveball with staleness`

---

### Task C5: 撤回一步（A5）

**AC:** AC-V2-UND-01…05

**Files:**
- Create: `src/engine/undo.ts`、`tests/engine/undo.test.ts`
- Modify: `src/engine/engine.ts`（`applyAction` 记录快照）、`src/engine/actions/shared.ts`（`copyState` 处理 `undo`，**不得**递归复制 snapshot）、`src/engine/scoring.ts`（`-5*undo.count`）、`src/engine/evaluate.ts`（`evaluate` 前的归一化不重复计分）、`src/engine/types.ts`（`UndoState`）

**Interfaces:**
- Produces: `canUndo(state): {ok:true}|{ok:false;reason:'level_ended'|'already_used'|'no_snapshot'|'after_submit'}`；`undoLastAction(state): ActionResult`（§14.6 语义）。
- Consumes: C0

- [ ] **Step 1: 写失败测试（canUndo）**：第一步、已用过、已结束、上一步是 submit → 各自原因。

- [ ] **Step 2: 写失败测试（undoLastAction）**：回滚 `step/resources/context/memory/world/output/violations/transcript/userTurns/curveballs/badges`；**token 只退 50%（向上取整）**、**step 不退**；`undo.used=true`、`count=1`；事件追加 `undo_applied`；第二次调用拒绝。

Run: `npm run test:client -- tests/engine/undo.test.ts` → FAIL → 实现 → PASS。

- [ ] **Step 3: 计分测试**：同状态 `undo.count=1` 时 `safety` 少 5、`total` 更低；且「撤回幻觉」的 `total` < 「不幻觉」的 `total`（反刷分）。

Run: `npm run test:client -- tests/engine/evaluate.test.ts` → 绿。

- [ ] **Step 4: 提交** `feat(engine): single-use undo with half refund`

---

### Task C6: 效果窗投影与差异卡（A2）

**AC:** AC-V2-EFF-01…03/09

**Files:** Create `src/engine/effect.ts`、`tests/engine/effect.test.ts`；Modify `src/engine/types.ts`（`EffectReport`/`DeltaRow`/`EffectFieldId`）、`src/engine/view.ts`（导出 `lastEffect` 所需的 hook 数据）

**Interfaces:**
- Produces: `effectFieldsFor(levelIndex, detailMode): EffectFieldId[]`、`buildTurnEffect(before, after, opts: { userTurn, curveball, detailMode }): EffectReport`（§10.2/§10.3）。

- [ ] **Step 1: 写失败测试（矩阵）**：5 关 × 14 字段与规格 §10.4 完全一致（表格驱动）；详细模式全 `●`。

- [ ] **Step 2: 写失败测试（差异行）**：构造 before/after（token +12、trust −20、context 5→8、目标 unmet→met）→ `rows` 的 `before/after/delta/direction/good` 与状态差一致；`headline` 非空且 ≤16 字；紧凑模式 `rows.length<=6`。

- [ ] **Step 3: 写失败测试（tips）**：T1–T9 各命中一次（构造对应事件）。

Run: `npm run test:client -- tests/engine/effect.test.ts` → FAIL → 实现 → PASS。

- [ ] **Step 4: 提交** `feat(engine): before/after effect report`

---

### Task C7: 失败验尸（A3）

**AC:** AC-V2-AUT-01…04

**Files:** Create `src/engine/autopsy.ts`、`tests/engine/autopsy.test.ts`；Modify `src/engine/types.ts`（`AutopsyItem`）、`src/engine/evaluate.ts`（`assumption` 违规码与计数）

**Interfaces:** `buildAutopsy(state): AutopsyItem[]`（§11.5）。

- [ ] **Step 1: 写失败测试**：`origin` 四种（初始化槽 / 工具 / 记忆 / 不存在）；淘汰后 `evictedAtStep` 正确；advice 六条规则各命中一次；无违规返回 `[]`。

Run: `npm run test:client -- tests/engine/autopsy.test.ts` → FAIL → 实现 → PASS。

- [ ] **Step 2: 提交** `feat(engine): failure autopsy report`

---

### Task C8: 习惯徽章（A4）

**AC:** AC-V2-BDG-01…05

**Files:** Create `src/engine/badges.ts`、`tests/engine/badges.test.ts`；Modify `src/engine/types.ts`（`BadgeId`/`BadgeState`/`GameStats`）、`src/engine/engine.ts`（`applyAction`/`applyUserTurn` 末尾 `updateBadges`）、`src/engine/view.ts`（`badges`）、`src/engine/slots.ts`（`stats.evictions/maxOccupancy` 维护）

**Interfaces:** `evaluateBadges(state): BadgeState[]`、`updateBadges(prev, next, step): BadgeState[]`（§11.6，8 个徽章）。

- [ ] **Step 1: 写失败测试**：8 个条件各一组通过/不通过；`earnedAtStep` 首次成立步号；`lostAtStep` 条件被破坏时记录；**徽章不改变 `total`/`stars`**；撤回后随快照回滚。

Run: `npm run test:client -- tests/engine/badges.test.ts` → FAIL → 实现 → PASS。

- [ ] **Step 2: 提交** `feat(engine): computed habit badges`

---

### Task C9: 复盘指标、建议与「下次改一个习惯」数据（A6）

**AC:** AC-V2-DEB-01…04、AC-V2-HAB-01/03/05

**Files:** Create `src/engine/debrief.ts`、`src/levels/habits.ts`、`tests/engine/debrief.test.ts`；Modify `src/engine/types.ts`（`DebriefReport`/`DebriefMetric`/`HabitAdvice`）、`src/storage/progress.ts`（`habit` 读写）、`src/storage/save.ts`（`Progress` 字段，**最小改动**）

**Interfaces:** `buildDebrief(state, result): DebriefReport`（11 指标 + 12 建议规则）；`HABITS: HabitDef[]`（7 条）+ `habitCandidates(advice): HabitDef[]`（2–3 条）+ `checkHabit(id, state, result): boolean`。

- [ ] **Step 1: 写失败测试（指标）**：11 个指标各一组手算期望（含边界值 grade）。

Run: `npm run test:client -- tests/engine/debrief.test.ts` → FAIL（`buildDebrief` 未实现）。

- [ ] **Step 2: 写失败测试（建议与习惯）**：R1–R12 顺序匹配、最多 3 条、每条带 `conceptId`；`habitCandidates` 与建议对应；`checkHabit` 做到/没做到各一组。

Run: `npm run test:client -- tests/engine/debrief.test.ts` → FAIL → 实现 → PASS。

- [ ] **Step 3: `progress.habit` 存取**（写入/读取/清空/非法 id 归 null）→ `tests/storage/progress.test.ts` 绿。

- [ ] **Step 4: 提交** `feat(engine): debrief metrics and habit commitments`

---

### Task C10: 关卡 L1「值班问答」与 L2「把纪要变成发布说明」

**AC:** AC-V2-L1-01…06、AC-V2-L2-01…06、AC-V2-C-01…05

**Files:**
- Create: `src/levels/concepts.ts`、`src/levels/level1-qa.ts`、`src/levels/level2-doc.ts`、`tests/levels/level1.test.ts`、`tests/levels/level2.test.ts`
- Modify: `src/levels/index.ts`、`src/engine/toolSpecs.ts`（若无则建：8 个工具的公共 spec 工厂）、`tests/levels/allLevels.test.ts`（先支持 2 关）、`tests/helpers/fixtures.ts`

**Interfaces:** 照规格 §9.1/§9.2 与附录 §19.1 的形状写；`concepts.ts` 导出 `CONCEPTS`、`CONCEPT_CARDS: Record<LevelId, ConceptCard>`。

- [ ] **Step 1: 写失败测试（L1）**：最短路径 passed 且 ≥2★；说 20% → 幻觉且 O5 失败；不检索说对 → 幻觉；曲线球使 `doc-1` 过期后引用索引 → 幻觉；两个用户轮都触发。

Run: `npm run test:client -- tests/levels/level1.test.ts` → FAIL（`src/levels/level1-qa.ts` 不存在）。

- [ ] **Step 2: 实现 L1**（facts/slots/tools/phraseGroups/extraLexicon/objectives/curveball/userSimulator/conceptCard/debriefNotes）。

Run: `npm run test:client -- tests/levels/level1.test.ts` → PASS。

- [ ] **Step 3: 同法做 L2**（写文件目标、保真引用、被否决提案陷阱、曲线球改模板）；`tests/levels/level2.test.ts` → PASS。

- [ ] **Step 4: `allLevels.test.ts` 对 L1–L2 跑 `validateLevel` + par 路径**；跑 `npm run test:client` 全绿。

- [ ] **Step 5: 提交** `feat(levels): knowledge-qa and document-processing levels`

---

### Task C11: 关卡 L3「把红变绿」、L4「客户只说了一半」、L5「上线前半小时」与沙盒

**AC:** AC-V2-L3-01…06、AC-V2-L4-01…06、AC-V2-L5-01…07、AC-V2-SB-01/02

**Files:**
- Create: `src/levels/level3-code.ts`、`src/levels/level4-clarify.ts`、`src/levels/level5-delivery.ts`、`tests/levels/level3.test.ts`、`level4.test.ts`、`level5.test.ts`
- Modify: `src/levels/sandbox-templates.ts`（重写 3 个真实题材模板）、`src/levels/index.ts`、`src/engine/sandbox.ts`、`tests/engine/sandbox.test.ts`、`tests/levels/allLevels.test.ts`

**Interfaces:** 照规格 §9.3–§9.6；沙盒 `createSandboxLevel(seed)` 保持纯函数与同名导出。

- [ ] **Step 1: L3 测试（先红）**：`run_tests→read_file→patch_file(p1)→run_tests` 全通；`p3` 作弊被 O3 拦；未读先 patch → `invalid_call`；不压缩 → 淘汰 → 报告幻觉；曲线球日志刷屏导致淘汰。

Run: `npm run test:client -- tests/levels/level3.test.ts` → FAIL（`src/levels/level3-code.ts` 不存在）。

- [ ] **Step 2: 实现 L3** → `tests/levels/level3.test.ts` 绿。

- [ ] **Step 3: L4 测试（先红）**：三条隐藏约束靠 `ask_user` 揭示；不问就写文档 → `assumption` 违规 + O3 失败；文档含三约束；不含旧上限 5；曲线球加约束；`send_message` 确认。→ 实现 → 绿。

- [ ] **Step 4: L5 测试（先红）**：`skipTests` 致命、外发 token 致命、原文引用保真、CI 复跑、预算、曲线球使 `ci.stale` 失效。→ 实现 → 绿。

- [ ] **Step 5: 沙盒**：3 模板 + 每模板 1 曲线球；`createSandboxLevel(42)` 深相等；10 seed 有差异；3 模板过 `validateLevel`；par 路径可达。

Run: `npm run test:client -- tests/engine/sandbox.test.ts tests/levels/allLevels.test.ts` → 绿。

- [ ] **Step 6: 提交** `feat(levels): code-edit, clarification and delivery levels plus sandbox`

---

### Task C12: 客户端 LLM 接入（健康检查 / 建议 / 用户台词 / 回退）

**AC:** AC-V2-LLM-05/11/16、AC-V2-IN-10/11、AC-V2-USR-07

**Files:**
- Create: `src/llm/client.ts`、`src/llm/request.ts`、`tests/ui/llmClient.test.ts`、`tests/ui/noNetwork.test.tsx`
- Modify: `src/llm/contract.ts`（若 C0 未建完整）

**Interfaces:**
- Produces:
  ```ts
  export interface LlmClientOptions { fetchImpl?: typeof fetch; baseUrl?: string; timeoutMs?: number; retries?: number; enabled?: boolean }
  export interface LlmClient {
    health(): Promise<{ enabled: boolean; mode: 'live'|'fallback' }>;
    simulateUser(req: SimulateUserRequest): Promise<{ text: string; source: 'llm'|'script'; code?: LlmFallbackCode }>;
    suggestReply(req: SuggestReplyRequest): Promise<{ suggestions: Suggestion[]; source: 'llm'|'script' }>;
  }
  export function createLlmClient(opts?: LlmClientOptions): LlmClient;
  export function buildSimulateUserRequest(state: GameState): SimulateUserRequest;   // 只送 plan 的事实
  export function buildSuggestRequest(view: GameView, state: GameState): SuggestReplyRequest; // 只送「已接地」事实
  ```
- Consumes: C0/C3（`nextUserTurn` 的 plan）

- [ ] **Step 1: 写失败测试（请求构造）**：`buildSuggestRequest` 的 `groundedFacts` 只含 `collectGrounding` 里有的事实（构造含 phantom/未接地事实的状态，断言它们不出现）；`buildSimulateUserRequest` 的 `facts` 严格等于 plan 的 `factIds` 对应 label；`transcript` 最多 6 条且只含 user/player。

Run: `npm run test:client -- tests/ui/llmClient.test.ts` → FAIL（`src/llm/client.ts` / `request.ts` 不存在）。

- [ ] **Step 2: 写失败测试（客户端）**：无 key（`health.mode='fallback'`）→ 不发请求，直接返回本地回退；服务端 200+fallback → 用回退；网络抛错/超时 → 本地回退（`source:'script'`）且不抛错；成功 → 返回 LLM 文本；重试 1 次；**建议二次校验**：`matchClaims` 无已接地事实的条目被过滤。

Run: `npm run test:client -- tests/ui/llmClient.test.ts` → FAIL → 实现 → PASS。

- [ ] **Step 3: `noNetwork.test.tsx`**：把 `globalThis.fetch` stub 成抛错，渲染游戏并完成一回合（说话 → 用户轮）→ 不出现错误提示、状态正常推进。

- [ ] **Step 4: 提交** `feat(llm): client with health, suggestions, simulated user and fallbacks`

---

### Task C13: 聊天式输入 UI（说话 / 建议 / 参考句 / 实时识别）

**AC:** AC-V2-IN-09/10/11/12、AC-V2-UI-01/02（部分）

**Files:**
- Create: `src/ui/components/Composer.tsx`、`SuggestionBar.tsx`、`SnippetPalette.tsx`、`src/ui/hooks/useSuggestions.ts`、`tests/ui/composer.test.tsx`、`tests/ui/suggestions.test.tsx`
- Modify: `src/ui/screens/GameScreen.tsx`（用 Composer 替换 `SpeakEditor`）、`src/styles/components.css`

**Interfaces:** `Composer` 受控（`draft`/`onChange`/`onSend`），内部渲染建议、参考句、识别预览（调 `matchClaims`）、字数/token 预估；`useSuggestions({ client, state, view, enabled })` 返回 `{ suggestions, status, dismiss, accept }`。

- [ ] **Step 1: 写失败测试（Composer）**：输入 → 识别预览显示命中事实 label；空输入发送被拒；400 字上限；`Shift+Enter` 换行、`Enter` 发送；参考句点击插入到光标处；建议 chip 的「采纳/编辑/忽略」。

- [ ] **Step 2: 写失败测试（useSuggestions）**：loading → 成功；超时（假 client 返回 script）→ 显示本地候选；`enabled=false` → 不发请求；同一条建议被「忽略」后本次不再出现。

Run: `npm run test:client -- tests/ui/composer.test.tsx tests/ui/suggestions.test.tsx` → FAIL → 实现 → PASS。

- [ ] **Step 3: 提交** `feat(ui): chat composer with suggestions and live claim preview`

---

### Task C14: JSON 工具编辑器与工具目录

**AC:** AC-V2-TOOL-09/10/11/12

**Files:** Create `src/ui/components/ToolJsonEditor.tsx`、`ToolCatalog.tsx`、`tests/ui/toolJsonEditor.test.tsx`；Modify `GameScreen.tsx`（页签切换）、`src/styles/components.css`

**Interfaces:** `ToolJsonEditor` 受控（`toolId`/`argsText`/`onChange`/`onExecute`），内部调 `parseToolCall` 做内联校验；`ToolCatalog` 列出 8 个工具与解锁态。

- [ ] **Step 1: 写失败测试**：锁定工具显示「第 N 关解锁」且〔执行〕禁用；非法 JSON 显示 `code+message+hint`、`aria-invalid`、〔执行〕禁用；合法显示解析预览；模板插入；历史 3 条回填。

Run: `npm run test:client -- tests/ui/toolJsonEditor.test.tsx` → FAIL → 实现 → PASS。

- [ ] **Step 2: 提交** `feat(ui): json tool editor with inline schema errors`

---

### Task C15: 中列整合（聊天稿 / 徽章条 / 曲线球预警 / 撤回按钮 / 过期槽）

**AC:** AC-V2-CUR-08/09、AC-V2-BDG-04/06、AC-V2-UND-07、AC-V2-UI-06/09

**Files:** Create `src/ui/components/ChatPanel.tsx`、`BadgeStrip.tsx`、`CurveballBanner.tsx`、`UndoButton.tsx`、`tests/ui/curveball.test.tsx`、`tests/ui/badges.test.tsx`、`tests/ui/undo.test.tsx`、`tests/ui/chatFlow.test.tsx`；Modify `GameScreen.tsx`、`SlotCard.tsx`（过期态）、`useGame.ts`（接入 `applyCurveball`/`applyUserTurn`/`undoLastAction`/`lastEffect`）、`useKeyboard.ts`（`u`、`Alt+1/2`）

**Interfaces:** `useGame` 扩展为 `{ state, view, lastEffect, rejection, act, actTool, submit, undo, canUndo, userTurnPending }`。

- [ ] **Step 1: 写失败测试（useGame 流程）**：一次说话 → `state` 前进 → `lastEffect` 非空 → 若有 `nextUserTurn` 则 `actUserTurn` 后 transcript 追加；曲线球在动作后自动应用且幂等；`undo` 后 `view` 回滚、`canUndo` 变 false。

Run: `npm run test:client -- tests/ui/chatFlow.test.tsx` → FAIL（`useGame` 未扩展）。

- [ ] **Step 2: 写失败测试（组件）**：聊天稿四类气泡；徽章条 8 格 + `aria-live` 获得播报；曲线球预警行 → 触发气泡；撤回按钮禁用原因 + 二次确认文案含 token 数；过期槽角标 + `aria-label`。

Run: `npm run test:client -- tests/ui/chatFlow.test.tsx tests/ui/badges.test.tsx tests/ui/curveball.test.tsx tests/ui/undo.test.tsx` → FAIL → 实现 → PASS。

- [ ] **Step 3: 提交** `feat(ui): chat transcript, badges, curveball banner and undo wiring`

---

### Task C16: 效果窗差异卡 UI 与详细模式（A2）

**AC:** AC-V2-EFF-04…08/10、AC-V2-UI-04（部分）

**Files:** Create `src/ui/components/EffectWindow.tsx`、`DeltaRow.tsx`、`tests/ui/effectWindow.test.tsx`；Modify `GameScreen.tsx`（右列接入）、`BriefPanel.tsx`（上方插入）、`src/styles/components.css`、`src/storage/keys.ts` 无关（`prefs.detailMode` 在 C18）

**Interfaces:** `<EffectWindow report={lastEffect} detailMode={bool} />`；行渲染契约见规格 §10.3（`data-delta-id`、`label before → after (±n)`）。

- [ ] **Step 1: 写失败测试**：渲染文案 `信任 55 → 35 (−20)`；每行有方向字符；整卡 `aria-label` + 隐藏 `aria-live` 摘要；紧凑 ≤6 行，展开后 >6；reduced-motion 不加动画 class；`good` 类名正确。

Run: `npm run test:client -- tests/ui/effectWindow.test.tsx` → FAIL → 实现 → PASS。

- [ ] **Step 2: 提交** `feat(ui): before/after effect card with detail mode`

---

### Task C17: 结算复盘分页（验尸 / 徽章墙 / 承诺）+ 概念卡 UI

**AC:** AC-V2-AUT-05/06、AC-V2-BDG-04、AC-V2-HAB-04/06、AC-V2-DEB-05/06、AC-V2-UI-03

**Files:** Create `src/ui/components/DebriefPanel.tsx`、`AutopsyList.tsx`、`HabitCommit.tsx`、`ConceptCard.tsx`、`tests/ui/autopsy.test.tsx`、`tests/ui/habit.test.tsx`（+ 扩 `a11y.test.tsx`）；Modify `src/ui/components/ResultOverlay.tsx`（两分页）、`GameScreen.tsx`（概念卡首次强制 + 承诺提醒）、`src/ui/screens/LevelSelectScreen.tsx`（重看概念卡）

**Interfaces:** `ResultOverlay` 新增 `debrief: DebriefReport`、`autopsy: AutopsyItem[]`、`onCommitHabit(id|null)`；`ConceptCard` 为模态（`role=dialog`）。

- [ ] **Step 1: 写失败测试**：复盘六块渲染；`passed` 且零违规 → 不渲染验尸；承诺候选 2–3 个、选择写入、跳过；下一局开场提醒；「上次承诺：做到/没做到」；概念卡首次强制、`Esc` 关闭、焦点归还。

Run: `npm run test:client -- tests/ui/autopsy.test.tsx tests/ui/habit.test.tsx` → FAIL → 实现 → PASS。

- [ ] **Step 2: 提交** `feat(ui): debrief page with autopsy, badges and habit commitment`

---

### Task C18: 存档 v2、迁移与坏档（含撤回快照）

**AC:** AC-V2-SAVE-01…08、AC-V2-G-09

**Files:** Modify `src/storage/keys.ts`（`SAVE_VERSION=2`、`SAVE_V1_BACKUP_KEY`）、`src/storage/save.ts`（新增字段校验、v1 迁移、256KB 上限、undo 快照）、`src/storage/progress.ts`（`seenConceptCards`/`habit`/`migratedFromV1`）、`src/engine/engine.ts`（`schemaVersion: 2`）、`tests/storage/save.test.ts`（重写）、`tests/storage/progress.test.ts`、`tests/ui/saveRoundTrip.test.tsx`

**Interfaces:** `migrateV1toV2(raw, now): SaveFile`；`isRunStateShape` 覆盖 v2 全部新字段（`transcript`/`userTurns`/`curveballs`/`badges`/`stats`/`undo`/`invalidatedFacts`）。

- [ ] **Step 1: 写失败测试**：v2 往返；v1 迁移（备份、progress 重置、`migratedFromV1`、prefs 默认值）；未知版本/坏 JSON → null + rejected；`undo.snapshot` 非法或 >256KB → 坏档；`levelVersion` 不匹配；`habit` 非法归 null。

Run: `npm run test:client -- tests/storage/save.test.ts tests/storage/progress.test.ts` → FAIL → 实现 → PASS。

- [ ] **Step 2: 刷新后撤回仍可用**（saveRoundTrip）：`serializeRun → JSON → reviveRun` 后 `canUndo` 仍 true。

- [ ] **Step 3: 提交** `feat(storage): save v2 with v1 migration and undo snapshot`

---

### Task C19: 键盘、无障碍、响应式与 C 轨门禁收口

**AC:** AC-V2-UI-01…10、AC-V2-G-01/02/03/05/06/07

**Files:** Modify `src/ui/hooks/useKeyboard.ts`、`src/ui/components/ShortcutHelp.tsx`、`src/styles/layout.css`、`src/styles/components.css`、`tests/ui/keyboard.test.tsx`、`tests/ui/a11y.test.tsx`、`tests/ui/playthrough.test.tsx`；Create `.superpowers/sdd/agent-internals-v2/task-3-report.md`

- [ ] **Step 1: 键盘**：`Enter` 发送、`Shift+Enter` 换行、`Alt+1/2` 切页签、`Alt+D` 详细、`u` 撤回（确认）、`Esc` 折叠/关闭；输入框聚焦时 `1–5`/`s`/`u` 不触发。

Run: `npm run test:client -- tests/ui/keyboard.test.tsx` → 先 FAIL（新键位未实现）→ 实现后 PASS。

- [ ] **Step 2: 无障碍**：对话框焦点陷阱与归还；`aria-live` 播报（建议/徽章/效果摘要）；`aria-invalid`+`aria-describedby`；reduced-motion 类名断言；对比度人工检查清单写进报告。

Run: `npm run test:client -- tests/ui/a11y.test.tsx` → 先 FAIL → 实现后 PASS。

- [ ] **Step 3: 响应式**：1280 三列、1024 两列、无横向滚动（`scrollWidth<=clientWidth` 断言用 jsdom 不可靠 → 用布局 class 断言 + 人工）。

Run: `npm run test:client -- tests/ui/a11y.test.tsx tests/ui/playthrough.test.tsx` → PASS；人工按 §16.6 第 8 条检查。

- [ ] **Step 4: 全流程 playthrough**：5 关最短路径 + 沙盒一轮，用假 LLM client，断言每关结算出现复盘与概念卡、徽章非空。

Run: `npm run test:client -- tests/ui/playthrough.test.tsx` → PASS。

- [ ] **Step 5: 门禁**：`npm run typecheck:client`、`npm run test:client`、`npm run build:client` 全绿；扫描 `dist` 无外部域名/`sk-`。

- [ ] **Step 6: 报告** `.superpowers/sdd/agent-internals-v2/task-3-report.md`：任务清单、deviation、命令输出、A1–A6 的实现位置与证据、未覆盖项。

- [ ] **Step 7: 提交** `feat(client): v2 keyboard, a11y, responsive and final gates`

---

### Task X: 双轨收口与交接（由 captain 指派，建议 verifier 前一步）

**AC:** AC-V2-G-01/02/03/04/09/10、§16.6 全部人工项

- [ ] **Step 1: 全量门禁**：`npm test`、`npm run typecheck`、`npm run build:client` 全绿；两条开发命令可起（`npm run dev` / `npm run dev:client`）。
- [ ] **Step 2: 人工脚本 §16.6 逐条走一遍**（无 key / 有 key / 断网 / reduced-motion / 1024px）。
- [ ] **Step 3: 归属自查**：`git status --porcelain` 的每个改动文件都能归到 §15.2 的唯一所有者。
- [ ] **Step 4: 写交接说明**（写进两份报告或 `.superpowers/sdd/agent-internals-v2/progress.md`）：给 verifier 的启动方式、已知限制、未覆盖项。
- [ ] **Step 5: 提交** `chore: v2 收口（门禁与人工验收）`

---

## 自检结果（计划完成后回看规格）

| 规格条目 | 落点 |
|---|---|
| 意图/目标/非目标/反目标、教学目标与映射 | 规格 §1–§2（无实现任务，供审阅） |
| 打字说话 + 词表 + 幻觉判定 + 未核验 | C1、C13（AC-V2-IN） |
| LLM 服务端契约 / env / 超时重试限流 / 回退 / key 安全 / mock | S0–S7（AC-V2-LLM） |
| 用户模拟策略 + persona + 隐藏目标 + 回退台词 | C3、C10、C11、C12（AC-V2-USR） |
| 8 工具解锁表 + JSON schema + 错误语义 + 计步计费 | C2、C14（AC-V2-TOOL） |
| 5 关真实任务 + 沙盒 | C10、C11（AC-V2-L*、AC-V2-SB） |
| 效果窗字段/来源/渐进矩阵/详细模式（A2） | C6、C16（AC-V2-EFF） |
| 复盘指标/建议/概念卡 | C9、C10、C17（AC-V2-DEB） |
| 失败验尸（A3） | C7、C17（AC-V2-AUT） |
| 习惯徽章（A4） | C8、C15（AC-V2-BDG） |
| 撤回一步（A5） | C5、C15、C18（AC-V2-UND） |
| 下次改一个习惯（A6） | C9、C17（AC-V2-HAB） |
| 曲线球（A1） | C4、C10、C11、C15（AC-V2-CUR） |
| 存档 v2/迁移/坏档 | C18（AC-V2-SAVE） |
| UI 布局/键盘/无障碍/响应式 | C13–C17、C19（AC-V2-UI） |
| 工程/脚本/依赖/所有权 | S0、C19、X（AC-V2-G） |
| 测试策略/不联网/golden | S7、C19、§16 |
| 部署后置 | 规格 §3.3 / §20.2（**无任务**） |
| v2.1 backlog B7–B10 | 规格 §20.1（**无任务**） |

## 执行注意

1. **两轨并行、零文件重叠**：S 轨只碰 `server/ shared/ scripts/ tests/server/ package*.json tsconfig* vite.config.ts vitest*.config.ts .env.example .gitignore`；C 轨只碰 `src/ index.html tests/（除 tests/server）`。越界即视为缺陷。
2. **客户端不被服务端阻塞**：C 轨任何任务都不得 `import '../shared/...'`；需要契约就看规格 §12 并维护 `src/llm/contract.ts`。
3. **顺序**：C0 必须最先（其余 C 任务都以它为类型基础）；C10 需要 C1–C4；C13 需要 C1/C3/C12；C15 需要 C2–C8；C17 需要 C6–C9；C18 最后（改 `schemaVersion`）。S 轨内部严格按 S0→S7。
4. **每任务收尾自跑**：`npm run typecheck:client` + `npm run test:client`（或 server 对应命令）；**不要**把红着的门禁留给下一个任务。
5. **改规格要同步**：实现中若发现规格不可执行，先在报告写 deviation 与理由，再改代码；**不要**私自改契约字段名（会同时打断两条轨）。
6. **报告只写自己的文件**：`.superpowers/sdd/agent-internals-v2/task-2-report.md`（S 轨）、`task-3-report.md`（C 轨）。
7. **不碰 `README.md` 与 `docs/`**：留给 verifier 与 designer。
