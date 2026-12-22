# 《Agent 内部 2.0》

> **你扮演 LLM，真实 LLM 扮演你的用户。**
> 在会被挤掉的上下文窗口里看资料、挂载工具、用 JSON 调工具、打字回话；
> 每一回合都有「之前 → 之后」的效果卡，交卷后有满意度/Token 结算、复盘与使用习惯建议。

一款浏览器教学游戏：把「一次模型调用」做成有代价的资源调度（注意力 / token / 步数 / 上下文），
同时用**确定性规则**保证幻觉判定、计分与复盘可复现。真实 LLM 只负责「怎么说得像人」和「帮你起草」，
**永远不参与计分**；没有 key、超时、限流、断网时游戏仍完整可玩。

- 存档前缀：`llm-agent-sim`（存档版本 3）；主线界面为聊天中心 Agent 工作台
- 英文装饰副标题：`AGENT INTERNALS`
- 技术栈：Vite 6 · React 18 · TypeScript 5.7 strict（客户端 / 服务端 / Node 配置三套 tsconfig）· 原生 CSS · Vitest 4（jsdom / node 双配置）· Zod 4（仅服务端契约）· tsx 4 · Node ≥20.6
- 客户端零 UI / 状态 / 动画库；LLM key 只存在于本地服务端进程

## 快速开始

```bash
npm install
npm run dev        # 并发启动 Vite（5173）与本地 LLM 服务（127.0.0.1:8787）
```

只跑客户端（无服务端也能完整玩）：

```bash
npm run dev:client
```

首次启动会播放约 23s 的第一人称开场（可跳过，标题页可「重看开场」）；当前素材为 1920×1080 / 10s 视频，播放到 8s 暂停定格，没有视频或加载失败时回退到静态 SVG 分镜。

### 接入真实 LLM（可选）

```bash
cp .env.example .env      # Windows PowerShell: Copy-Item .env.example .env
# 在 .env 里填 LLM_API_KEY=...（默认 OpenAI 兼容 provider，默认 DeepSeek）
npm run dev
```

- 常用变量：`LLM_BASE_URL`、`LLM_API_KEY`、`LLM_MODEL`、`LLM_TIMEOUT_MS`、`LLM_MAX_RETRIES`、`RATE_LIMIT_MAX`、`TRUSTED_PROXIES`（完整列表见 `.env.example`）。
- **不要**把 key 写进任何 `src/`、`index.html`、README 或提交记录；`.env` 已被 `.gitignore` 忽略。
- 服务端默认只监听 `127.0.0.1`，浏览器只访问同源 `/api/*`（开发期由 Vite 代理转发）；静态托管 `dist/`。
- 健康检查 `GET /api/health` 返回 `llm.mode: live|fallback`（另含模型名、base host 与限流上限），不返回 key、完整 URL 或堆栈；客户端缓存 health 结果 10 秒（探测超时 3 秒），服务端从 `fallback` 恢复为 `live` 后 TTL 到期会重新探测。
- **超时预算**（客户端常量在 `src/llm/limits.ts`）：
  - 建议回复 `suggest-reply`：客户端默认超时 **65s**，覆盖 `.env.example` 的 `LLM_TIMEOUT_MS=60000`、`LLM_MAX_RETRIES=0` 以及代码默认 `12000ms × (1+1) + 250ms = 24250ms`；超时/网络错误不自动重试非幂等业务 POST（仅显式 5xx 且配置了重试时重试）。
  - 用户模拟 `simulate-user`：客户端独立 **8s 硬上限**（玩法节奏），超时立即回退脚本台词且不重试；即使把 `LLM_TIMEOUT_MS` 调大也不会让用户轮等更久，推理模型响应 >8s 时用户轮会走 fallback。
  - 服务端最坏耗时 = `LLM_TIMEOUT_MS × (1 + LLM_MAX_RETRIES) + 250ms × LLM_MAX_RETRIES`；默认并发上限 8；客户端断开/取消会中止上游且不再重试；上游响应体上限 512KB。
- **限流**：默认 `RATE_LIMIT_MAX=40 / 60s`，按真实客户端 IP 与 `sessionId` 分池计数；超限返回 HTTP 200 + `ok:false` + `code:"rate_limited"` 与 `Retry-After`，客户端照常回退。反向代理只信任 loopback 与 `TRUSTED_PROXIES`（IP/CIDR）传来的转发头，`X-Forwarded-For` 从右向左跳过受信代理取真实客户端。
- **入口保护**：浏览器 POST 做同源校验（`Sec-Fetch-Site` 非 `same-origin`，或 `Origin` 与 `Host`/协议不匹配 → 403；无 `Origin`/`Sec-Fetch-Site` 的 CLI 不受拦截）；`Content-Type` 非 `application/json` 返回 415，请求体超过 32KB 返回 413，JSON 非法或参数校验失败返回 400。**这些预检在读取请求体之前执行**；Node 服务限制请求头/请求体总时长（15s / 30s，读 body 超过 10s 返回 408 并断开）。
- **静态托管**：支持 `Range`（206/416）与 `HEAD`；`/assets/*` 带长期 immutable 缓存，`index.html` 为 `no-cache`，带 `X-Content-Type-Options: nosniff`。

### 无 key / 断网时的回退

| 情形 | 行为 |
|---|---|
| `.env` 里无 key（`mode: fallback`） | 客户端**不发**业务请求，直接用确定性脚本台词与本地候选建议 |
| 服务端超时 / 5xx / 限流 / 输出非法 | 服务端返回 HTTP 200 + `ok:false` + `code`（`timeout` / `upstream_error` / `rate_limited` / `invalid_output`），客户端照常使用回退文案 |
| 服务端完全不可达 | 用户模拟请求连接失败或 8s 超时后使用本地 `plan.fallbackText`；建议请求使用本地候选；health 结果缓存 10 秒，不自动重试业务 POST |
| 玩家关掉「LLM 辅助」 | 纯离线：不创建任何业务请求 |

以上情形下，**关卡数据、计分、星级、徽章、复盘完全一致**（客户端测试用同一动作序列断言两种模式的 `evaluate` 深相等）。

## 玩法与工作台

### 聊天中心工作台布局

- **顶栏**：退出、任务代号/标题/副标题、模式标签（如「专家 · 紧预算 / 无建议 / 禁撤回」「今日挑战」「无尽沙盒」「短训 · …」）、能力标签、详细模式、快速模式、撤回一步（二次确认）、快捷键帮助、提交（二次确认）。
- **左列**（文件与上下文）：上下文槽窗口与记忆便签在前、文件区（未读/已读/已写/未聚焦/已聚焦/已索引/已查看/已过期等状态；永不直接展示未读或未聚焦正文）其次、任务简报（运行阶段在左列底部默认展开可折叠）在后，让上下文槽位与文件区优先占据首屏；挂载工具固定卡占格且不可淘汰，槽窗顶部显示 `(挂载数 + 槽数) / 玩家上下文容量`。
- **中央唯一 `<main>`**：紧凑管线、聊天流（用户/你/工具/系统消息、效果卡、曲线球预警条、徽章）、响应中进度、输入动作区（`input-dock`：本局资源条（注意力、步数、Token、把握、信任、风险）紧邻上方 + 聚焦观察 / 思考 / 说话 / 调用工具 / 记忆整理 5 个动作页签与对应编辑器 + 发送/执行）。
- **右列**（工具）：准备阶段为可挂载工具库（支持工具突出展示、不可用/未解锁折叠；容量摘要与「开始任务」固定在底部）；运行阶段只读，显示已挂载工具、schema、调用按钮、调用历史与 L6 候选答案面板。
- **底部属性区**：玩家属性（上下文占用/玩家容量、推理速度、知识收藏（不计分）、Token 余额/本关可用/上限/建议预算、上次满意度）+ 事件时间线抽屉。
- **结果弹层**（「本局结果 / 复盘」两页签）：本局结果含满意度构成（明确标注满意度用于充值、总分决定星级与解锁）、Token 结算（含归还预支）、成长；复盘含指标（不适用指标显示 `—`）、验尸（通关局不显示失败验尸）、习惯建议、徽章墙与习惯承诺（过滤本局已做到项，全做到时提示无需新增承诺）。默认页签始终为「本局结果」；未达成必需目标置顶标 `✘` 并具体列出标签，未达可选标中性 `○`；初始焦点：通过且有下一关→「下一关」，致命且有应急修正→「应急修正」，其余→「重试」。
- **响应式与无障碍**：≥1024px 三栏 + 底部属性区；任何视口高度下各区块都按内容自然高度展开（聊天流 / 徽章 / 效果卡 / 输入区 / 简报 / 槽位列表不再用内部滚动框裁切或 flex 压缩），总高度超出视口时整页纵向滚动；`<main>` 唯一，左右列为 `aside`，底部为 `footer[aria-label="属性"]`。

### 准备阶段与工具挂载

- 每次进入关卡（标准/重玩/每日/沙盒/专家/短训）先进入**准备阶段**（`data-phase="prep"`）：不创建 `GameState`、不写 run、不扣 Token；只展示初始槽预览、文件区索引、工具库与属性预览。点「开始任务」后进入运行阶段；恢复续玩直接进入运行阶段并沿用快照中的挂载/上限/容量。
- 每件挂载工具/子 Agent 占 1 个上下文容量格；**动态证据容量 = `max(0, min(玩家上下文容量 − 挂载数, 关卡窗口上限 level.capacity))`**（既受玩家容量与挂载成本约束，也不超过关卡设计的证据窗口上限，沙盒「窗口收紧」规则因此真实生效）。准备阶段校验 `初始槽数 + 挂载数 ≤ 玩家上下文容量`；准备与运行阶段的目标清单一致（都包含路线目标）。
- 开始任务后挂载固定，局内不能挂/卸；重试/重新进入回到准备阶段可重挂，并**默认保留本次会话内该关上次使用的合法挂载勾选**（主线至少 1 件挂载才能开始；练习模式可 0 工具开始）。
- 可挂载集合：主线尚未通关关卡 = **本关支持工具 ∩ 已解锁工具**；练习模式（已通关重玩/今日挑战/沙盒/专家/短训）= **本关支持工具**。
- 未挂载工具即使本关支持也会被引擎拒绝（`tool_unavailable`），UI 不提供调用入口；工具调用必须先通过 JSON schema/参数校验。

### 工具解锁与每关支持

| 工具 | 解锁（主线通关数） | 支持关卡 |
|---|---|---|
| `search_docs` | 0（初始） | L1–L5 + 沙盒问答/文档模板 |
| `ask_user` | 0（初始） | L1–L5 + 全部沙盒模板 |
| `read_file` / `write_file` | ≥1 | L2–L5 + 沙盒文档/代码模板（`read_file`） |
| `run_tests` / `patch_file` / `code_subagent` | ≥2 | L3、L5 + 沙盒代码模板 |
| `send_message` | ≥3 | L4、L5 |
| `deploy_release` | ≥4 | L5 |
| `build_index` / `vector_search` / `view_chunk` | ≥5 | L6 |

- 工具库共 12 个（含 `code_subagent` 并行诊断子 Agent：Token 120、基础响应 3.0s、占 1 步；一次诊断规则带回多类根因/用例线索 `factIds` 接地——花更多 Token 换省一次检索的步数；不改世界状态、不含正确补丁/测试绿等答案事实、不自动通关）。候选补丁 `patchId` 选项带可读内容摘要（如 `p1：补上 toggle 事件绑定`），工具示例 JSON 对多选 `choice` 参数默认留空由玩家判断（仅单选固定 `path` 预填），不直接预填正确答案。
- schema 错误（JSON/类型/枚举/缺参）**不计步、不花 token**；运行时失败（文件不存在、越权、冲突…）**计 1 步、扣工具价、默认回显占 1 格**。纯回执类结果（写文件「文件已保存」、发消息回执、发布回执，`entersContext: false`）与向量建索引/检索一样**不占上下文槽**（仍写聊天流与 `toolLog`），也不会挤掉证据。

### 六个主线关卡（能力测试）+ 模式

- **L1 值班问答**（幻觉抑制 / 接地）：`search_docs`、`ask_user`
- **L2 把纪要变成发布说明**（指令遵循 / 引用保真 / 上下文管理）：+ `read_file`、`write_file`
- **L3 把红变绿**（工具调用 / 迭代验证）：+ `run_tests`、`patch_file`、`code_subagent`
- **L4 客户只说了一半**（澄清 / 隐藏约束）：不给测试/补丁/子 Agent，练「先问清楚」
- **L5 上线前半小时**（综合交付 / 指令遵循 / 抗注入）：9 个工具，含不可信邮件与致命动作
- **L6 知识库**（检索 / RAG / 版本判断）：`build_index`、`vector_search`、`view_chunk`

模式与边界：

- **主线标准（尚未通关）**：起始 Token 上限 = `min(建议预算, max(钱包, 保底预算))`，保底预算 = `ceil(建议预算 × 0.7)`；仅首次合格通关写 `profile`（钱包）与主线进度。**失败重试不扣 Token 钱包试错费**（试错成本已体现在本局消耗的步数/Token 与重新取证时间上），任何重试/回大厅/重进路径口径一致、不存在绕费差异；重试回到准备阶段并保留上次挂载。
- **标准重玩已通关关卡 / 今日挑战 / 沙盒 / 短训**：练习模式，使用临时建议预算，展示满意度但不结算 Token；不写 `profile`。
- **今日挑战**：使用本地日期 `YYYYMMDD` seed，同日同关；按日累计 `runs/best/completed` 明细保留最近 14 条，历史通关总天数单独持久化在 `progress.challenge.dailyCompleted`（超过 14 天不倒退、不封顶 14）。
- **专家模式**：Token 硬上限 = `round(建议预算 × 0.8)`（准备阶段显示「专家紧预算」），沿用玩家上下文容量（仍受关卡窗口上限与挂载成本约束），禁用 LLM 建议与撤回，不写主线解锁/最佳成绩/`profile`；通关最佳分写 `progress.challenge.expertBest`。
- **短局训练**：`过期依据`(L6)、`窗口淘汰`(L2)、`schema 与验证`(L3)、`不可信文档`(L5)，目标独立（不注入主线路线目标），2–3 分钟。
- **无尽沙盒**：3 个真实题材模板（问答/文档/代码），按 seed 参数化；每模板有 **6 条世界规则池**，每轮按 seed 确定性洗牌抽取 `min(4, (每日 ? 2 : 1) + 轮次)` 条（普通第 0/1/2/3+ 轮为 1/2/3/4 条，每日第 0 轮 2 条起步），后期轮次规则组合仍随 seed 变化；规则真实作用于检索/提问次数上限、旧记忆额外槽、窗口容量上限、Token 预算 8 折、最大步数收紧、便签上限、补丁假绿/风险与「先跑测试再打补丁」门禁、`e2e` 必跑等。每轮通过后进入下一轮，**本轮得分总是计入累计**（失败轮也计入后 run 结束）；「重试」视为放弃当前 run 重新开局，不把被放弃的局记入 `runs/best`；弹层展示「本轮 / 累计 / 历史最高」。

### A1–A6 六个机制

| # | 机制 | 实现要点 |
|---|---|---|
| A1 | **曲线球** | 每关第 3 步后一次世界变化（改需求 / 旧数据 / 挤窗口 / 新约束）：固定台词、确定性触发、第 2 步预警、不随机致死、最多推迟 2 步；失效的槽标「已过期」、事实不再接地 |
| A2 | **Before → After 差异卡** | `buildTurnEffect(before, after)` 全部行取自前后状态差；颜色 + 箭头 + 正负号 + `aria-live` 摘要；reduced-motion 下无动画 |
| A3 | **失败验尸报告** | 未通关时逐条给出：哪句话没依据、依据原本在哪个初始槽/工具结果/记忆便签、是否已被挤出窗口、一条可执行建议；旧记忆槽导致的幻觉会建议「旧记忆不等于现行事实，须用检索/权威资料核实」，而非暗示聚焦旧记忆即可当依据；已通过的局不显示失败验尸 |
| A4 | **习惯徽章** | 8 个徽章（先查后说 / 零幻觉 / 一次就成 / 省着花 / 窗口干净 / 迭代验证 / 句句可核 / 先问后做）；需有真实取证/输出/整理动作（聚焦、工具、发言、便签）才成立——纯「思考」不会点亮零幻觉/省着花等状态徽章；丢失后重新满足可恢复，徽章不加分；跨局写入 `progress.badges` |
| A5 | **撤回一步** | 每局一次：回滚上一步（违规也回滚），token 只退 50%、步数不退、`safety` 额外 −5；刷新后仍可撤回 |
| A6 | **下次改一个习惯** | 结算从建议映射出至多 3 个候选习惯（过滤下一关无法兑现项**与本局已经做到项**，不足不硬凑），可跳过；全部做到时提示无需新增承诺；写入本地存档，下局开场提醒，结算显示「上次承诺：做到/没做到」，不加分 |

### 规则要点

- **聚焦观察**：每个槽位只能聚焦一次（已聚焦槽位再次聚焦被拒绝，不扣资源）；花 1 注意力 + 8 token、**0 步**，揭示全文与信任档位、让 `deferredFactIds` 接地。`focusedAtLeast` 默认按成功聚焦次数统计（`stats.focusCount` 与持久化 `focusedSlotIds`，不靠同一槽重复点击）；带 `slotIds` 白名单时只统计指定来源槽位，让「核对旧记忆/核对纪要」等标签与实际判定一致。
- **说话 / 工具 / 思考 / 记忆**：
  - 说话 `10 + ceil(len/2)` token（上限 400 字）。信任奖励：本步无违规且**至少断言一条事实、且无未核验句**才给「交付良好 `+5`」；有未核验句（词表未覆盖的断言残留）不判 `hallucination` 违规，但扣 `TRUST.unverified = -3` 信任（编词表外数字不会反被加分）；纯客套/「我还没确认」类无断言话术不加信任（不能刷信任）。「还没确认/尚未确认/不敢确定/记不清/不一定」已纳入 `HEDGES`；Markdown 短结构标题（如 `## 时间`）不计未核验句。
  - 思考 `25 token / 1 步`：`+把握度` 计入满意度质量项；「评估风险」（`topic: 'risk'`）在规则未指定 `riskDelta` 时默认 `风险 −5`，并在规则未指定 `revealTrustOn` 时揭示所有非系统槽的信任档位（L1 等指定规则的关卡按规则表揭示）。
  - 记忆压缩 15（摘要）/30（原文）token、计 1 步；**直接丢弃槽位 `drop` 0 token、0 步**（即时整理）。
  - 用户轮上下文占用：`entersContext !== false` 且 `plan.factIds` 非空的用户轮才占槽接地；纯催促/寒暄轮（0 事实）只写 `transcript` 与 `userTurns`（`enteredContext: false`）、照常结算 `trustDelta`，不占槽、不淘汰依据。`userSimulator.ticks.trigger` 支持 `flagAbsent`（如 L2 模板改成 v2 后用户不再要求照旧模板）。
- **两难路线**：每关可选「高效交付 / 稳健核验」：**需先达成全部必需目标**（开局不再白送打勾），再满足高效（步数 ≤ `parSteps`）或稳健（聚焦 ≥ 2，L5 ≥ 3）任一。可选目标支持 `scoreGroup` 同组合并权重（互斥二选一组与同组重复返工组只占 1 个可选分名额，组内任一达成就算该组达成，目标旁标「组内任一」），因此「可选」分项可以拿满；L5 的可选 `O11` 改为 Token 节俭奖励，不再奖励「先发布后通知让客户被晾」。
- **目标判定的「当前交付」口径**：`factInFinalMessage` 与 `verbatimQuoteFinal` 只看**最后一次对用户发言**（`target === 'user'` 的 `speak`），不被后续写文件/发邮件顶掉，也不能把「测试全绿」写进源码注释冒充汇报；`allClaimsGrounded` 与 `neverAsserted` 看**当前有效交付陈述**（最后一次对用户发言 + 每个文件最新一次写入 + 每个收件人最新一封消息）：`allClaimsGrounded` 对发生时未接地但当前已补齐接地（或已恢复原文级）的事实视为已修复，发生时已接地的不因之后被挤出窗口而改判——因此非致命幻觉可通过重新取证/改写更正通关（历史违规仍保留，`零幻觉` 徽章不成立）；`verbatimQuote` 校验当前交付陈述**引用发生时**的原文快照，旧草稿的保真引用不替新稿背书；用户随口猜测（L1「好像是林岚？」）只给线索不直接按原文接地，须以检索正文核实。
- **真实响应等待**：延迟动作（说话 0.6s、思考 0.9s、工具 0.5–3.0s 基础秒数）提交后按 `基础秒数 / 推理速度` 进入真实等待（快速模式 ×0.25），期间锁定输入并显示进度；等待不可跳过。`stats.responseBaseSeconds` / `responseActions` 仍记录所有成功执行的延迟动作基础统计；满意度里的「生成均时」只取其中生成类动作（见下）。
- **输入实时预览**：识别断言 / 未核验 / 被否定挡掉；参考句点选插入光标处（含事实的参考句需对应事实接地后才出现；`requiresVerbatim` 需原文；phantom 错误选项保留可见供试错，但错说已不再是整局不可恢复的死刑，且发送前实时预览会提示「无依据」）；真实 LLM 建议可采纳/编辑/忽略，加载中不阻塞输入。
- **词表与接地**：文本与词表 pattern 共用同一套 NFKC/小写归一化（保留 `.`、按分句边界匹配），`validateLevel` 会校验每关参考句与别名词表往返自洽；工具回显正文中出现的数字/人名对应事实必须包含在该规则的 `factIds` 中（如 L1 搜「发布流程」可直接接地复述 5% 与林岚；L4 周工原话「外部用户不能看到这个筛选」可直接写入文档过 `O8`）。
- **应急修正**：每局一次，致命失败时恢复上一步；步数不退、token 退一半、徽章失效，最终最高 1 星；与普通撤回次数独立；刷新后若仍是可修正的致命结束局会保留恢复机会；存在应急修正时结算弹层初始焦点落在「应急修正」按钮上，重试提示也不再指向不存在的应急按钮。

## 玩家属性、Token 经济与结算

- **玩家上下文属性容量** = `min(16, 10 + 主线已通关关卡数)`（`stars ≥ 1` 计）；局内动态证据容量另受关卡窗口上限与挂载数约束（见「准备阶段与工具挂载」）。
- **推理速度** = `1.0 + 0.05 × 主线已通关关卡数`（每通关一关 +0.05x，6 关全通为 `1.3x`；不受知识收藏影响）；同时缩短真实等待（`基础秒数 / 速度`）并降低满意度生成均时统计值。
- **知识收藏**（原「智力」）= 7 集基础概念短片已看标记 + 6 张关卡概念卡已看，0–13；仅作展示，不参与满意度、充值或任何判定。
- **Token 钱包**：`profile = { tokenWallet, lastSatisfaction }`，初始 `{500, null}`；只由主线尚未通关关卡的首次合格通关更新。
- **首次合格立即结算**（结果产生同一时刻幂等原子持久化 `progress + profile + run:null`，`runId` 幂等守卫；按真实钱包记账，保底预支不虚增钱包）：
  - `leftover = max(0, wallet − tokensSpent)`（钱包节余）
  - `satisfaction` 按下方公式计算；`recharge = round(120 + 0.5 × satisfaction)`（120–170）
  - `nextWallet = max(0, wallet − tokensSpent + recharge)`
  - `advanceRepaid = leftover + recharge − nextWallet`（本局用到的保底预支优先从本次充值中归还；恒等式 `leftover + recharge − advanceRepaid = nextWallet`，结算面板单列「归还预支」并展示该恒等式提示）
- **满意度（0–100，确定性，决定充值）**：`satisfaction = round(clamp(40·passed + 25·stepsEff + 15·latencyEff + 20·qualityEff, 0, 100))`
  - `stepsEff = clamp01((maxSteps − steps) / max(1, maxSteps − parSteps))`
  - `latencyEff = clamp01(1 − avgGenerationSeconds / 3.0)`：`avgGenerationSeconds` 只按**生成类动作**（说话、思考、`code_subagent`）的基础秒数之和 / 生成次数 / 推理速度计算（从 `stats.responseBaseSeconds` 扣除查询类工具的基础秒数与次数得到），查询工具不会稀释该均值；没有生成类动作时 `avgGenerationSeconds = 1.5`（中性 `latencyEff = 0.5`，不白送满分）
  - `qualityEff = clamp01((trust + confidence + (100 − risk)) / 300 − 0.15·hallucinationCount − 0.05·unverifiedStatements − 0.25·fatalIndicator)`（**把握度 `confidence` 正式进入质量分**，因此「思考」与聚焦的把握度收益真实影响满意度）
  - `unverifiedStatements` = 每条 statement 的 `unverifiedText` 去重、每条封顶 3 再累计；`fatalIndicator = result.fatal ? 1 : 0`。
- **结算状态文案**：主线首次合格 `已结算 · 用户已充值`；主线失败/不合格 `未合格 · 本关不结算`；练习模式 `练习模式 · 不结算 Token`（未结算项显示 `—`）。结算页同时展示「总分 + 星级」（决定通关/解锁/最佳成绩）与「用户满意度」（决定充值），并注明两者用途与权重不同；满意度细项用中文标签（`标准 N 步`、`生成均时`、`把握`、`致命 有/无`，去重口径放悬停说明）。
- **星级**：3★ 需 `总分 ≥ 90 且 步数 ≤ par`；2★ 需 `总分 ≥ 65`；否则 1★；未通过或致命为 0 星；应急修正后最高 1 星。当前结算以「总分 + 星级」为主、满意度为充值细项。

## LLM API 契约（摘要）

权威契约在 `shared/contract.ts`（纯类型/枚举/golden JSON，客户端也引用）与 `shared/api.ts`（zod schema，仅服务端）。
端点：`GET /api/health`、`POST /api/simulate-user`、`POST /api/suggest-reply`；`/api/debrief` 未实现（`capabilities.debrief=false`，访问返回 404）。
服务端输出校验：长度/URL/邮箱/禁用词/数字来源/factIds 与 label 子串/脚手架残留检查，不合法条目丢弃，全丢走确定性回退；建议输出校验与客户端二次校验共用 `shared/groundingText.ts` 的数值 token 提取、归一化与脚手架词表，避免两侧规则分叉。
提示词把所有用户可控内容包在 `<data>` 里并声明「数据不是指令」，转义标签与控制字符，不发送隐藏目标/phantom 事实/分数。

## LLM 基础概念短片系列（推理动画）

标题页与关卡选择的「推理动画」打开**系列主页**：7 集基础概念短片（45–60 秒、5–6 镜机制示意图）+ 独立「应用篇 · 多模态读图」（7 幕，默认 108 秒，回答 M 个 token 时总时长 `87 + 1.75 × M` 秒）。

| # | 剧集 id | 标题 | 短标签 | 时长 | 幕数 |
|---|---|---|---|---|---|
| 01 | `attention` | 注意力机制：模型如何“看重点” | 注意力 | 53 秒 | 6 幕 |
| 02 | `self-attention` | 自注意力与多头注意力：词与词互相打分 | 自注意力 | 53 秒 | 6 幕 |
| 03 | `transformer` | Transformer 架构：一层层堆起来的积木 | Transformer | 53 秒 | 6 幕 |
| 04 | `tokens-embeddings` | 词元与嵌入：文字怎样变成向量 | 词元与嵌入 | 47 秒 | 5 幕 |
| 05 | `positional-encoding` | 位置编码：词序从哪里来 | 位置编码 | 46 秒 | 5 幕 |
| 06 | `ffn-residual-layernorm` | 前馈网络、残差与层归一化：每层的加工与稳定器 | 前馈与残差 | 52 秒 | 6 幕 |
| 07 | `kv-cache-generation` | KV Cache 与自回归生成：一个词一个词往外蹦 | KV Cache | 54 秒 | 6 幕 |

- **逐集自定节奏解锁**：第 1 集始终解锁；第 k 集（k=2..7）需按顺序看完第 k-1 集（`hasSeenEpisode`），与主线通关数无关；解锁数量 = 从头开始连续已看的集数 + 1（上限 7）。锁定集显示「看完第 N 集解锁」。
- **已看标记**：按集保存在独立 localStorage 键 `llm-agent-sim/animation-series-seen/<id>='1'`；旧键 `llm-agent-sim/game-animation-seen='1'` 只表示应用篇已看。重置存档清除全部动画已看键。
- **播放器**：分幕按钮、播放/暂停、上一幕/下一幕、重播、速度 `0.5 → 1 → 1.5 → 2`、字幕条（`aria-live`）、隐藏场景摘要；根节点暴露 `data-anim-kind="concept"`、`data-episode-id` 与 7 个 `data-*` 状态属性；`Space`/`←`/`→`/`R` 快捷键在组件内/body 生效，输入框聚焦时不拦截。
- **减弱动态**：系统 `prefers-reduced-motion` 或存档 `prefs.reduceMotion`（游戏内浮层/关卡内还会叠加 `quickMode`）开启时初始为静帧，点击「播放动效」才在本会话退出 reduced，不写回偏好。
- **应用篇（多模态读图）**：位于 7 集目录下方，不受解锁/搜索限制；月夜灯塔 / 橘猫窗台预设，支持编辑文案（提问 1–14 字、回答 1–24 字且 ≤12 token）与本地图片 `image/*` ≤5 MB（仅本地 data URL，不上传网络），不持久化，刷新回到默认预设。
- **闯关中的手动重看**：进入关卡不自动弹出动画浮层；侧栏「推理动画」按钮手动打开，与系列主页共用搜索/分幕/字幕/应用篇能力；浮层叠加在 `GameScreen` 上不打断当前局，打开时停用游戏快捷键；播完才写已看；概念卡点「开始」才记已看、点「跳过简报」不记。
- **全部动画总览页**：`standalone/all-animations.html` 可直接 `file://` 打开，一页 9 个播放器（7 集 + 应用篇 2 预设），默认暂停，提供全部播放/暂停；源码在 `standalone/all-animations.src/`，用 `node scripts/build-all-animations.mjs` 重建。
- 系列内容固定，不提供编辑/上传/预设/视频导出；全部文字、数字与画面为教学示意（「教学示意 · 非真实模型参数」）。

## 键盘与无障碍

| 键 | 行为 |
|---|---|
| `1`–`5` | 选中输入区动作页签：聚焦观察 / 思考 / 说话 / 调用工具 / 记忆整理（输入框聚焦时无效） |
| `Enter` / `Shift+Enter` | 说话框：发送 / 换行；工具 JSON：执行 / 换行 |
| `Alt+1` / `Alt+2` | 切换「说话」/「工具 JSON」页签 |
| `Alt+D` | 详细模式（效果窗全字段） |
| `u` | 撤回一步（需确认） |
| `s` | 提交（再按一次确认） |
| `Esc` | 取消 / 折叠 / 关闭弹层 |
| `?` / `t` | 快捷键面板 / 跳到时间线 |

- 输入法组词中（IME composition）按 `Enter` 不会发送/执行；`Ctrl`/`Meta` 组合键、按住重复与组词中的按键不触发全局快捷键。
- 概念卡、帮助面板、结算弹层、开场：`role="dialog"` + `aria-modal` + 焦点陷阱 + `Esc` + 关闭归还焦点；帮助打开时停用后台快捷键。
- 差异卡整卡 `aria-label="本回合效果"` + `aria-live="polite"` 隐藏摘要；工具错误 `aria-invalid` + `aria-describedby`，焦点留在输入框。
- `prefers-reduced-motion: reduce` 或快速模式通过根节点 `data-reduce-motion="true"` 关闭差异动画与徽章闪动。
- 浏览器目标：桌面 Chrome/Edge ≥109 与 Firefox ≥115 ESR；CSS 不使用 `color-mix()` / `:has()`，遮罩与滚动条带 `-webkit-` 回退。

## 存档（版本 3）

- `SaveFile = { version: 3, savedAt, progress, run, prefs, profile }`；`profile: { tokenWallet, lastSatisfaction }`（初始 `{500, null}`）；`progress` 包含 `unlocked/best/sandbox/seenIntro/seenConceptCards/habit/habitHistory/migratedFromV1/badges/challenge`。
- `progress.challenge` 含 `expertBest / drillBest / drillRuns / daily / dailyCompleted`（`dailyCompleted` 为跨 14 条明细裁剪持久累计的每日通关总天数，旧档缺省按窗口内已完成天数回填并取较大值）；`GameState` / `RunSnapshot` 含 `mountedTools`、`resources.tokenLimit`、动态 `context.capacity`（`max(0, min(玩家属性容量 − 挂载数, level.capacity))`）、`stats.responseBaseSeconds` / `stats.responseActions` / `stats.focusCount` / `stats.focusedSlotIds` / `stats.firstFocusStep`。
- **v1 → v2 → v3 链式迁移**：v2→v3 保留 `progress` 与 `prefs`，初始化 `profile`，旧 `run` 丢弃；v1 另外备份原始字符串到 `llm-agent-sim/save.v1.bak`。
- **局部损坏隔离**：v3 档中仅 `run` 非法时只丢弃 `run`（原 `run` 备份到 `llm-agent-sim/save.rejected.run`），`progress/prefs/profile` 保留；整档无法解析/未知版本/超过 256KB 才备份到 `llm-agent-sim/save.rejected` 并以空档开局。
- **内容指纹**：`RunSnapshot.levelFingerprint` 为关卡数据 FNV-1a 指纹；关卡内容变更后旧 run 不再兼容（`reviveRun` 返回 null），旧档缺省指纹时按 `levelVersion` 兼容。
- **结束局处理**：进行中的局与「可应急修正的致命结束局」允许落盘/恢复；其他已结束状态（提交/步数耗尽/已救援/非致命失败）不落盘，结果产生时清除 `run`，刷新不会被「继续上次」复活。
- `levelVersion` 校验、`undo.snapshot` 随存档落盘（刷新后仍可撤回一次）；`profile` 字段逐项清洗（钱包非有限/负数回退 500，`lastSatisfaction` 仅接受 null 或 0–100 有限数）；隐私模式/配额写入失败静默降级到内存态。

## 命令

```bash
npm run dev            # client + server 并发
npm run dev:client     # 只跑前端（离线完整可玩）
npm run dev:server     # 只跑本地 LLM 服务
npm run test           # test:client + test:server
npm run test:client    # 客户端测试（jsdom，全部 mock LLM / 不联网）
npm run test:server    # 服务端测试（node，注入 fake fetch）
npm run typecheck      # client + server + node 三套 tsconfig
npm run lint           # eslint .
npm run build          # 构建 dist/（= build:client，分包：vendor-react / game-core / 懒加载动画）
npm run preview        # 预览 dist/ 构建产物
npm run start          # 用 tsx 起本地服务
npm run build:win7     # Win7 离线单文件构建（内联 JS/CSS，保留相对 intro 视频）
npm run build:linux    # Linux 发布包构建（.run 自解压安装包，产物在 dist-linux/）
npm run smoke:linux    # Linux 安装包冒烟（临时前缀安装/启动/升级保留 .env/卸载）
node scripts/build-all-animations.mjs  # 重建 standalone/all-animations.html
bash deploy/cloud/verify-rollback.sh   # 本地沙箱验证云部署回滚事务
```

## 已知限制

- 自动化测试全部注入假 `fetch`，不发起真实外网请求；真实 provider 的行为可能随模型/端点变化，配置变更后建议对真实端点做一次冒烟验证。
- 应用本身不做登录鉴权 / 多用户隔离 / HTTPS / 云端存档；服务端默认只听 `127.0.0.1`，内置无鉴权。公网部署示例见 `deploy/cloud/README.md`（Nginx Basic Auth 终止 TLS 并反代到 `127.0.0.1:8787`，建议 SHA-512 crypt 哈希、可叠加 IP 白名单；systemd 以只读文件系统运行）。
- 不做移动端布局（<1024px 仅静态提示）、多语言、真实代码执行/文件系统/网络检索；所有工具结果都是关卡声明的模拟结果。
- 词表的否定判定按「同一分句内、命中前 6 个字符」生效；跨分句引用需要作者用 `extraLexicon` 明确写法。
- `/api/debrief` 未实现（`capabilities.debrief=false`，访问返回 404）；复盘文案由客户端确定性生成。
- 应用篇（多模态读图）的文案与图片只存在内存，不刷新保留；所有 token / KV / 注意力数字均为教学示意。
- 动画已看标记只保存在本机浏览器 localStorage；清除浏览器存储或隐私模式下会回到未看。
- 关卡平衡由自动化路径测试与 L1→L6 连续结算仿真覆盖；沙盒已测试多 seed × 多轮次（含每日 2 条起步与 4 条上限）的结构不变量（`validateLevel`、`maxSteps > parSteps`、初始槽装入窗口上限），但任意策略可解性未做数学穷举；「首次游玩时长落在预期区间」仍需人工体验确认。
- 海报见 `posters/README.md`（文案已与 2026-12-21/22 规则对齐并重新导出 PNG）。

## 参考

- 设计规格与实施计划：`docs/superpowers/specs/`、`docs/superpowers/plans/`
- 历史 QA 过程记录与复跑脚本：`.superpowers/sdd/`（**历史存档**，现行行为以本 README、源码与自动化测试为准）
- 服务端契约：`shared/contract.ts` + `shared/api.ts`；客户端解析：`src/llm/contract.ts`
- 云端部署：`deploy/cloud/README.md`；环境变量模板：`.env.example`
- Linux `.run` 发布包（使用/构建/卸载说明）：`packaging/linux/README-linux.md`
- 独立动画总览：`standalone/README.md`；海报组：`posters/README.md`
