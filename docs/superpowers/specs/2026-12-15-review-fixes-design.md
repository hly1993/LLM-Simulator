# 2026-12-15 双仓审阅修复设计

## 目标与边界

修复 2026-12-15 对 `D:\LLM模拟器` 与 `D:\LLM模拟器-win7` 审阅发现的问题。本文件按任务分域记录；当前已落盘「引擎 / 计分 / 教练 / 短训 / 存档」域（t1）与「服务端 / LLM / 部署」域（t2），后续前端、Win7 发布任务在同一份文档追加各自章节。

约束：

- 只改主仓库、只改对应任务 inScope 内文件；不修改 `server/`、`src/llm/`、`src/ui/`、`src/App.tsx`、`src/styles/`、`deploy/`、`../LLM模拟器-win7`、`.env`。
- 不执行 `git commit` / `push`，不调用真实付费 LLM，不执行真实云部署。
- 保持离线可玩、确定性 rng/计分/回放；既有 v2 存档兼容。

## 一、引擎 / 计分 / 教练 / 短训 / 存档（t1）

### 1. 应急修正（rescue）与普通撤回（undo）

**问题**：`canRescue` 额外要求 `step < maxSteps`，导致最后一步致命（`step === maxSteps`）且有上一步快照时无法修正，与规格「每局一次，仅在致命结束且存在上一步快照时可用」不符。README/规格称救援与撤回「相互独立」，但 `applyRescue` 清空 `undo.snapshot`，语义需要说清。

**设计**：

- `canRescue` 只检查：`status === 'ended'`、`endCause === 'fatal_violation'`、`!rescueUsed`、`undo.snapshot !== null`；不再比较 `step` 与 `maxSteps`。
- `applyRescue` 保持现有结算：恢复快照内容、保留当前步数、token 退 50%、清除 `result`、置 `status='playing'`、`rescueUsed=true`、徽章失效；`undo.used` / `undo.count` 不变，不消耗普通撤回次数。
- 交互语义（明确写入本设计与测试，取代 README 中含糊的「相互独立」）：
  - 次数独立：应急修正不设置 `undo.used`、不增加 `undo.count`；普通撤回也不设置 `rescueUsed`。
  - 快照唯一：`undo.snapshot` 是「上一步内容」的唯一副本。致命动作本身已占用该快照，应急修正恢复它之后快照被消费（`undo.snapshot = null`），因此**修正后立即不能撤回**（`canUndo` 返回 `no_snapshot`）；下一步成功动作后会重新记录快照，普通撤回次数仍为 0，可正常撤回。
  - 同理，此前用过普通撤回（`undo.used=true`）不会阻止后续致命时的应急修正，修正后 `undo.used` 仍为 true。
- 计分规则不变：`rescueUsed` 时最终星级最高 1 星、所有习惯徽章失效（由既有实现与测试覆盖）。

**验收**：新增最后一步致命恢复测试；新增快照消费/次数独立测试；既有救援测试保持通过。

### 2. 行动教练（coach）可执行性

**问题**：

1. 淘汰分支对已经移出上下文的 `eviction.slotId` 生成 `memory compress`，必然 `invalid_target`。
2. `actionForObjective` 只覆盖部分谓词，且未校验可执行性：`fileWritten` / `fileContainsFacts` / `fileNotContainsFact` / `toolSequence` / `toolNeverCalledWith` 等缺失；`vector_search` 无 `build_index` 前置时会生成必然被 preflight 拒绝的动作。

**设计**：

- 新增统一的可执行性筛选：所有返回的 `Action` 都必须通过 `canApply(state, action) === null`；不满足时按候选顺序回退，最后回退到 `{ kind: 'tab', tab: 'tool' | 'speak' }`（页签不是引擎动作）。
- 淘汰分支不再引用 `eviction.slotId`：改为对仍在上下文中且非系统的槽位尝试 `memory compress`（再回退 `memory drop`），都不可执行时回退聚焦/检索/页签。文案改为「整理还留在窗口里的依据」。
- `actionForObjective` 覆盖现有全部谓词：
  - `focusedAtLeast` / `route`：聚焦第一个可聚焦槽位（可执行时）；否则页签。
  - `hiddenGoalsRevealed`：`ask_user` 示例动作（可执行时）。
  - `worldFlag`：`tests_green` 优先 `run_tests`；其他 flag 查找规则中 `effects.setFlags` 命中的工具与 `when.paramEquals` 参数。
  - `toolSucceeded` / `toolCallsAtLeast`：按谓词工具与 `args` 约束生成示例动作；知识库工具按前置链 `build_index → vector_search → view_chunk` 选择当前可执行的一步。
  - `toolSequence`：按 `evaluatePredicate` 同样的贪心匹配找出下一个未完成步骤，生成该步骤工具（支持 `{ tool, args }` 约束）；不满足前置时走知识库链。
  - `fileWritten` / `fileContainsFacts` / `fileNotContainsFact`：生成 `write_file` 动作（`path` 使用谓词路径，若关卡 schema 不支持则回退页签）。
  - `toolNeverCalledWith` / `toolNeverCalled` / `toolCallsAtMost` / `memoryWritesAtMost` / `noLeak` / `neverAsserted` / `allClaimsGrounded` / `stepsAtMost` / `tokensAtMost`：约束型目标无法靠新动作「修复」，返回页签提示（不推荐违规工具）。其中 `memoryWritesAtMost` 没有可降低便签数的引擎动作（`compress` 只新增便签、`drop` 只丢上下文槽），已超限时任何新动作都不可行，因此返回页签提示而不是伪造不可执行候选。
  - `factInFinalMessage` / `verbatimQuote*`：页签说话或聚焦。
  - `memoryFidelity` / `memoryWritesAtLeast` / `slotsOccupiedAtMost`：对非系统槽尝试可执行的压缩/丢弃。
  - `trustAtLeast` / `riskAtMost` / `confidenceAtLeast`：`think`（可执行时）。
- 分支顺序保持：schema 错误 → 无依据/失效 → 淘汰 → 第一个未完成必需目标 → 兜底聚焦/交付。无依据分支的检索/聚焦也会经过可执行性筛选。

**验收**：新增 coach 测试：淘汰场景（L1 复现 `usr-1` 被淘汰）动作可通过 `canApply` 且不引用淘汰槽；schema 分支仍指向工具页；文件/序列/约束/隐藏目标等目标动作可执行；L6 `vector_search` 无索引时先建议可执行的 `build_index`，随后可达 `vector_search`、`view_chunk`。

### 3. 短训 eviction 泄漏 L2 目标

**问题**：`createDrillLevel` 只替换 `expireObjectiveIds`，保留 L2 曲线球的 `extraObjectives`（`L2-O4b` / `L2-O4c`），触发后短训额外要求新模板引用和文件修改。

**设计**：

- 短训生成时统一清理曲线球目标：`extraObjectives: []`；`expireObjectiveIds` 仅保留指向短训自身目标的 id（eviction 场景保留 `['DRILL-EVICTION-O3']`，因为曲线球会让 `doc.templateLine` 失效，该目标作废）。短训目标集合只来自 `drillObjectives(scenario)`，外加 `activeObjectives` 自动追加的路线目标。
- 曲线球触发后 `activeObjectives` 只包含短训目标（eviction 触发后为 `DRILL-EVICTION-O1`、`DRILL-EVICTION-O2`，`DRILL-EVICTION-O3` 已作废）与 `level-2-ROUTE`。

**验收**：`createDrillLevel('eviction')` 的 `curveball.extraObjectives` 为空；实际触发曲线球后 `activeObjectives` 不含任何 `L2-*` 目标且仅含短训目标与路线。

### 4. 用户性格与规格对齐

规格（`docs/superpowers/specs/2026-12-14-gameplay-expansion-design.md` §4）：

- `hurried`（L3）：≤60 字额外 +2，>120 字额外 −2。
- `cautious`（L1、L5）：聚焦来源额外 +2。
- `expert`（L2、L4）：具体提问额外 +2，模糊提问 −2。
- `misleader`（L6）：过期信息被揭示后，确认/交付用户轮额外 +3。

**修正**：

- `speakTrustDelta`：仅 `hurried` 有说话长度奖惩；`cautious` 等其他性格说话不再额外扣 −2（返回 0）。
- `askUserTrustDelta`：`expert` 模糊提问改为 −2（不再是 −6），具体提问 +2。
- 具体性判定不再只看「长度 ≥ 7」：使用结构化启发式（纯函数、确定性）：
  - 含模糊话术（随便/聊聊/都行/看着办/不知道/别的/其他/怎么样/咋办 等，含「能问点别的吗」「还有其他问题吗」这类泛化说法）→ 模糊；
  - 缺少疑问标记（`?`/`？`/吗/呢/多少/谁/什么/哪/何时/什么时候/怎么/如何/为什么/是否/能否/多久等）→ 模糊；疑问用法的「几」限定为量词形式（几个/几项/几次/几天/几步/几轮 等）或带问号，避免「几乎……」这类陈述被误判为提问；
  - 去掉疑问词（含「哪一个/哪一项/哪一条/哪些」等「哪 + 数量/量词」结构）、代词、语气词、填充词与「一/两/几/半 + 量词」结构（个/条/项/次/种/位/名/件/份/页/步/轮/些/点/天/周/月/年 等）后剩余实质内容不足 2 字 → 模糊（因此「哪一个？」「哪一项？」判模糊，「负责人是谁？」仍保留「负责人」判具体）；
  - 否则视为具体（因此「负责人是谁？」这类 6 字具体提问判为具体）。
- 更新 `tests/engine/persona.test.ts`，删除固化错误值的断言（如 `-6`）；同步更新受影响的关卡测试（L4 连续问两个无效问题时信任应低于 55，而不是依赖 −6 才失败）。
- 既有断言同步：L1 快路径因谨慎型不再扣 −2 信任，总分由 92 变为 93；L4 「三个具体问题 + 两个无效问题」信任为 52（低于 O9 的 55 门槛）。

**验收**：cautious 说话 delta 为 0；expert 模糊提问 −2、6 字具体提问 +2；`persona.test.ts` 与规格一致，并覆盖「能问点别的吗」「还有其他问题吗」「哪一个」「哪一项」「几乎每周都上线」等模糊/非提问反例。

### 5. 累计目标计数持久化（focusedAtLeast）

**问题**：`evaluatePredicate` 的 `focusedAtLeast` 通过统计 `state.events` 里的 `slot_focused` 事件计算；`engine.ts` 的 `trimEvents` 只保留最近 200 条事件，玩家用 200 次 schema 错误即可把聚焦事件挤出事件列表，使必需目标/稳健路线失效。

**设计**：

- `GameStats` 新增 `focusCount: number`，`createGame` 初始化为 0；`handleFocus` 成功时递增（0 步动作也计入累计；不依赖事件保留）。
- `evaluatePredicate` 的 `focusedAtLeast` 读取 `state.stats.focusCount`（对极老/手工构造状态若字段缺失，回退到事件计数以保持稳健）。`debrief` 的聚焦次数指标与「不可逆动作前未聚焦」建议也改用 `stats.focusCount`。
- 存档兼容：`save.ts` 的 `isStatsShape` 将 `focusCount` 视为可选字段（存在时必须是数字），旧 v2 存档缺省仍通过校验；`reviveRun` 对状态与 `undo.snapshot` 的 stats 规范化：缺省时用现有 `slot_focused` 事件数推导并回填。新存档原样往返 `focusCount`；快照/撤回/救援随 `stats` 一起回滚。
- 测试：聚焦后注入 200 次 schema 错误（事件已裁剪掉 `slot_focused`），`focusedAtLeast` 必需目标与路线仍成立；旧存档缺少 `focusCount` 迁移/校验通过，并可从事件推导。

**验收**：200 次 schema 错误后 `L1-O10` / 稳健路线仍通过；旧档校验兼容测试通过。

### 6. 失败成绩不得写入最佳

**问题**：`recordResult` 不检查 `result.passed`，0 星失败成绩会进入 `best`，且高总分的失败成绩会阻止后续较低总分的通过成绩覆盖。

**设计**：

- 只有 `result.passed && result.stars >= 1` 的结算才更新 `best`（仍取更高总分）与解锁下一关。
- 失败或 0 星结算不写 `best`、不解锁；`habitHistory` 仍按「结算评估上一局承诺」记录。
- 测试：失败成绩不成为最佳/不解锁；0 星成绩不成为最佳；失败高分不会阻止后续通过成绩覆盖；通过高分覆盖低分。

**验收**：`tests/storage/progress.test.ts` 新增反例全部通过。

### 7. 每局 runId / session 桶唯一

**问题**：`createGame` 默认 `runId = ${level.id}-${seed}`，主线 seed 固定导致所有玩家同关共享同一个 sessionId（`src/llm/request.ts` 用 `state.runId` 作为 `sessionId`，服务端按 session 计桶），每日同 seed 也共享。

**设计**：

- 新增 `src/engine/runId.ts`：默认生成 `run-<uuid>`；优先 `globalThis.crypto.randomUUID()`，其次 `crypto.getRandomValues()` 生成 v4 UUID；极端无安全随机源环境退回进程内递增匿名 id（仍保证每局不同，也不会与 seed 绑定）。该模块是引擎目录中唯一允许触达 `crypto` 的文件。
- `createGame`：`runId: options?.runId ?? createRunId(level.id)`。显式传入 `runId` 仍原样保留；`seed` 仍只决定 `state.rng`，不参与 runId。
- 存档：`state.runId` 与 `RunSnapshot.runId` 已随存档持久化；`serializeRun` / `reviveRun` / `migrateSave` 保持往返。旧存档中的 `level-1-2001` 等字符串 runId 仍通过校验并继续使用，不强制改号。
- 纯度测试更新：`tests/engine/engine.test.ts` 的「引擎目录不含非纯调用」保留 `Math.random` / `Date.now` / `new Date(` / `localStorage` / `fetch(` 禁令，仅对 `src/engine/runId.ts` 放行 `crypto` 使用；其余引擎文件仍禁止 `crypto.`。
- 测试：不同局默认 runId 不同且形如 `run-<uuid>`（非 `${level.id}-${seed}`）；相同 seed 的 rng、动作序列结果（忽略 runId）与计分仍完全可复现；显式 runId 生效；存档往返保留 runId。

**验收**：新增/更新 `tests/engine/engine.test.ts` 与 `tests/storage/save.test.ts` 测试通过。

## 验证（t1）

- `npm run test:client -- tests/engine tests/levels tests/storage`
- `npm run typecheck:client`

先写失败回归测试并确认失败机制与上述一致，再实现；完成后定向测试与客户端 typecheck 全绿。

## 二、服务端 / LLM / 部署（t2）

### 1. 反向代理后的真实客户端 IP 与同源校验

**问题**：

- `server/http.ts` 只取 `req.socket.remoteAddress` 作为限流 IP；仓库自带 `deploy/cloud/nginx-agent-internals.conf` 经 `127.0.0.1` 反代后所有用户共享 `ip:127.0.0.1` 桶（默认 40/min）。
- `browserRequestError` 直接比较 `Origin` 的 `host` 与原样 `Host`，并把任意请求带来的 `X-Forwarded-Proto` 当作协议；多跳 `X-Forwarded-Proto: https, http`、带默认端口 `Host: host:443` 或非默认端口会误伤合法同源请求；直连伪造 `X-Forwarded-Proto` 也不应被信任。

**设计**：

- 新增 `server/clientIp.ts`：
  - 严格解析 IPv4/IPv6（`node:net isIP`），归一化 IPv4-mapped IPv6（`::ffff:127.0.0.1` → `127.0.0.1`）。
  - 永远信任 loopback（`127.0.0.0/8`、`::1`）；额外信任 `TRUSTED_PROXIES`（逗号分隔 IP 或 IPv4/IPv6 CIDR，缺省为空）。
  - 仅当直连对端是受信代理时才读取转发头：
    - `X-Forwarded-For` 全部条目必须是合法 IP；任一非法则整头忽略；从右向左跳过受信代理，取第一个非代理 IP；全部受信时取最左；客户端预置的伪造 XFF 位于左侧，不会被选中。
    - 无有效 XFF 时使用合法的 `X-Real-IP`；再无则回退直连地址。
    - 非受信直连一律忽略 `X-Real-IP`/`X-Forwarded-For`，使用 socket 地址。
  - 无 `remoteAddress`（内存测试）行为不变：不启用转发头，回退 `unknown`。
- `server/env.ts` 增加 `trustedProxies` 字段，从 `TRUSTED_PROXIES` 解析；`.env.example` 与键集合测试同步；README/deploy 说明 Nginx 已注入 `X-Real-IP`/`X-Forwarded-For`，loopback 反代开箱即用。
- `server/http.ts`：POST 端点的限流 addr 改为解析后的客户端 IP；同源校验：
  - 仅当直连对端是受信代理时才信任 `X-Forwarded-Proto`，多跳取第一跳（逗号分隔首项），只接受 `http`/`https`，否则按 `http`；直连忽略该头。
  - `Host` 与 `Origin` 按同一协议解析后比较规范化 `host`（默认端口省略、非默认端口保留）；`Host: host:443` 与 `Origin: https://host` 等价，非默认端口必须一致。
  - 拒绝跨站 `Sec-Fetch-Site`/不匹配 Origin 的逻辑保持不变；无浏览器头 CLI/测试仍可用。
- `deploy/cloud/nginx-agent-internals.conf` 改用 `proxy_set_header Host $http_host;`，保留客户端 Host 的非默认端口；`X-Real-IP`/`X-Forwarded-For`/`X-Forwarded-Proto` 继续透传。

**验收**：单元与真实 HTTP 测试覆盖：反代下按 `X-Real-IP`/XFF 真实客户端分桶、伪造 XFF 不被信任、直连伪造头被忽略、受信 CIDR 配置、多跳/默认端口/非默认端口同源请求通过、跨站仍 403。

### 2. 建议 / 用户输出接地收紧

**问题**：

- `server/validate.ts` 的 `sharesLabelFragment` 只要求 2 字符 label 子串，且建议输出没有未核验残留检查；建议只要含「模板」两字即可夹带任意断言。
- `src/llm/request.ts` 的 `unverifiedCitesDeclaredFact` 只要未核验分句包含声明 label 即放行，同一分句里夹带「负责人是张伟」也能通过。
- 数字提取用 `\d+`：`5.5` 被拆成 `5`、`5`，可借 label 中的 `5` 绕过；前导小数 `.5` 同样被拆成 `5` 绕过；全角数字 `９` 不被提取，可绕过数字来源检查。

**设计**：

- 服务端 `server/validate.ts`：
  - 数字提取先 `NFKC` 归一化，再按完整数值 token `(?:\d+(?:\.\d+)?|\.\d+)` 提取；label 与文本两侧同样归一化；`5.5` 只能匹配 label 中的 `5.5`，不能拆成 `5`；前导小数 `.5` 作为完整 token `.5` 处理，不能退化成整数 `5` 绕过来源检查；全角 `５` 与 `5`、`．５` 与 `.5` 等价，全角编造数字按归一化后的值判断。
  - 建议 label 接地不再接受 2 字符片段：声明 label 归一化后（去空白与非字母数字）必须完整出现在建议文本中；带 `：`/`:` 的 label 允许引用冒号后的正文核心（如「决定一：灰度 5% 观察 30 分钟」允许「灰度 5% 观察 30 分钟」）。
  - 增加未核验残留检查：建议按分句切分，每个分句去掉已声明 label（含核心）后，剩余内容只能是允许的非断言脚手架（客套/连接/回退模板如「我按…来回复」「关于…我先按这个处理」「补充一点」「已确认」「会议决定了」等）或空白；否则整条丢弃。且至少命中一个已声明 label。这样「完整 label + 负责人是张伟」「2 字片段 + 任意断言」均被拒。
- 客户端 `src/llm/request.ts` 的 `curateSuggestions`：
  - 数字检查与服务端同规则：`NFKC` + `(?:\d+(?:\.\d+)?|\.\d+)` 完整 token 比较（含前导小数 `.5`）。
  - 不再只检查 `report.unverifiedText`：对建议原文**所有分句**做残留校验；无词表匹配（或匹配未接地/未在声明 factIds 中）的分句，去掉声明 label、已确认词表 pattern 与脚手架/hedge 后若仍有剩余内容即拒绝整条建议（如 `我按「label」来回复。张伟。`、`…今晚八点上线。`）。经词表确认且事实已接地并在声明 factIds 中的合法断言（如「核心事实成立。」）保留。
  - 只有精确的 label 引用及本地/服务端回退模板（`我按「label」来回复。`、`关于「label」，我先按这个处理。`、`补充一点：label。`、`已确认：label。` 或裸 label）可接受，去掉 label 与脚手架后若仍有断言残留即拒绝整条建议。本地 label 候选仍能通过，保证离线仍有候选。
  - 保留 `assertedFacts` 全部接地且属于声明 factIds、声明 factIds 全部在接地集合、至少词表或 label 命中。
- 更新受影响的服务端测试输入为真实完整 label 文案，并补服务端与客户端反例测试。

**验收**：服务端：2 字片段夹带断言、完整 label 夹带断言、`5.5`/`.5` 拆分、全角编造数字均拒绝；全角等价数字可匹配已有 label。客户端：同分句「label + 额外断言」、裸无线索词断言分句、小数/全角/前导小数绕过被拒；经词表确认的合法断言与本地/回退模板、本地 label 候选仍被接受。

### 3. 超时 / 重试预算、断开取消与并发

**问题**：

- 客户端默认 8s 超时 + 1 次重试；服务端默认 `LLM_TIMEOUT_MS=12000`、`LLM_MAX_RETRIES=1`（最坏约 24.25s），本地 `.env` 与 Win7 文档为 60s，`.env.example` 12s；客户端会在服务端仍处理时超时并重发非幂等 POST，服务端不感知断开，放大付费上游调用。
- 服务端对并发上游调用没有上限。

**设计**：

- 统一预算（写入 `shared/limits.ts` 常量与注释）：
  - 服务端默认 `LLM_TIMEOUT_MS=12000`、`LLM_MAX_RETRIES=1`、重试间隔 250ms，最坏 `12000 × 2 + 250 = 24250ms`。
  - `.env.example` 对齐实际部署（本地 `.env`/Win7 文档）设为 `LLM_TIMEOUT_MS=60000`、`LLM_MAX_RETRIES=0`，并注释预算公式与客户端预算关系。
  - 客户端默认 `CLIENT_DEFAULT_TIMEOUT_MS=65000`（覆盖 60s 单次与 12s×2+250ms 默认最坏耗时），默认 `CLIENT_DEFAULT_RETRIES=0`；**超时/网络错误永不自动重试**非幂等业务 POST（只有收到 5xx 响应且显式 `retries>0` 才重试，保持既有 5xx 测试语义）。
- 服务端断开取消：
  - `AppRequestInit` 支持 `signal?: AbortSignal`；真实 HTTP 在 `req 'aborted'` / 响应 `'close'`（未正常写完）时 abort 请求级 `AbortController`。
  - `Provider.chat(request, { signal })` 将外部 signal 与单次超时组合：客户端断开立即 abort 上游 fetch、停止重试并返回内部 `aborted`（对外映射 `upstream_error` 回退，不再触发重试）；清理监听器。
  - `provider` 增加并发上限（默认 8，可注入 `maxConcurrent` 测试）：达到上限直接返回 `upstream_error`（attempts=0），不调用付费上游。
- 组合测试：客户端默认常量与 `.env.example`/服务端默认预算一致性静态测试；客户端超时即使 `retries:1` 也只发 1 次业务请求；服务端路由 + 真实 HTTP 断开时上游 signal 被 abort 且只调用一次；并发上限测试。

**验收**：定向测试覆盖上述组合；`.env.example` 键值与说明同步，双端 typecheck 通过。

### 4. 健康检查恢复

**问题**：

- `src/llm/client.ts` 的 `health()` 对 HTTP 200 的 fallback 结果直接 `return`，永久保留已解析的 `healthCache`；服务端稍后恢复 live 也不会重新探测。

**设计**：

- 仅当解析结果为 `enabled && mode==='live'` 时缓存 `healthCache`；HTTP 200 fallback、解析失败、网络错误/超时都清除本次缓存，下一次 `health()`/业务调用重新探测（并发请求仍共享同一 in-flight promise）。
- 保留 live 成功缓存（后续业务调用不再探测 health）。

**验收**：新增“200 fallback → 服务端恢复 live”测试：第一次回退 `no_key`，第二次重新探测 health 并成功走 live；后续 live 结果继续缓存。

### 5. 限流桶容量与分桶淘汰

**问题**：

- `server/limits.ts` 在 `maxBuckets` 满时全表扫描过期桶，扫描后仍满则全局拒绝新桶；攻击者轮换 sessionId/IP 可造成跨用户拒绝服务，并让每次新桶请求退化为 O(n)。

**设计**：

- 按桶族拆分两个有界 Map：`ip:` 桶池与其余（session/兼容单键）桶池，各自容量 `maxBuckets`；两个池互不挤出，sessionId churn 不会把别人的 IP 桶挤掉。
- 每池用 Map 插入顺序维护近似 LRU：命中已有桶时删除重插（O(1)）刷新；新桶且池满时直接淘汰最旧键（O(1)），保证新桶总能被服务；不改动其他桶、不做全表扫描。
- 过期时间戳在每个桶被访问时惰性清理。

**验收**：满容量时新桶仍可服务且旧桶被淘汰、内存有界；IP 池与 session 池独立；源码静态断言无全表遍历循环。

### 6. 部署脚本事务与回滚

**问题**：

- `deploy/cloud/deploy.sh` 只有最后健康检查失败才 `rollback`；Python 修改 Nginx 失败时 AUTH/SNIPPET 已被覆盖，`systemctl restart/reload`、切换 `dist`/`server.mjs` 中途失败会留下半新半旧状态。
- `.previous` 备份可能来自更早运行：若当前文件不存在但残留旧 `.previous`，回滚会恢复过期认证文件。
- `deploy/cloud/README.md` 用 `npx esbuild`，但 esbuild 只是 Vite 的传递依赖，不是直接依赖。

**设计**：

- `deploy.sh` 事务化：
  - 预检/暂存/校验（解包到 `mktemp`、检查必需文件、`.env` 保留）在事务外；脚本参数允许用同名环境变量覆盖路径，便于本地失败模拟。
  - 进入事务前清理所有本次目标 `.previous` 与 `.new` 残留；仅在当前文件存在时备份为 `.previous` 并记录 `*_HAD_PREVIOUS` 标志（不存在则不会误恢复旧 `.previous`）。
  - 安装 AUTH/SNIPPET、备份并修改 Nginx 配置、`nginx -t`、切换 dist/server.mjs、安装 unit、`daemon-reload`/`enable`/`restart`/`reload`、健康检查全部纳入 `trap ... EXIT` 事务；成功才置 `COMMITTED=1`。
  - `rollback` 内部 `set +e` 且每条恢复命令容错（`|| true`/告警），按本次运行标志幂等恢复旧文件或删除本次新文件（含未写入前的半切换状态），清理 `.new`/辅助 `.previous`，再尽量 `daemon-reload`/`nginx -t`/`reload`/`restart`。
  - 成功后保留本次运行的 `.previous` 供人工回退；下次运行开始时先清理旧备份再按当前状态重建。
- `deploy/cloud/nginx-agent-internals.conf`：`Host $http_host`（见 §1）。
- `deploy/cloud/README.md`：构建命令改为固定版本 `npx --yes esbuild@0.28.2 ...`（或本地 `npm install --no-save esbuild@0.28.2`），说明 esbuild 非直接依赖；补充事务回滚、`.previous` 仅本次运行、`TRUSTED_PROXIES`/转发头与超时预算说明。
- 新增 `deploy/cloud/verify-rollback.sh` 本地沙箱失败模拟：用临时目录与 fake `systemctl`/`nginx`/`curl`/`python3`/`id`/`chown` 等注入失败点（python、nginx -t、restart、reload、health），断言旧文件恢复、无新残留、退出码非 0、成功路径输出 `DEPLOY_OK`；并验证残留过期 `.previous` 不会在回滚时恢复。

**验收**：`bash -n deploy/cloud/deploy.sh` 通过；静态测试断言 trap/rollback/清理本次 `.previous`；本地失败模拟脚本覆盖各失败点全部通过。

## 验证（t2）

- `npm run test:server`
- `npm run test:client -- tests/ui/llmClient.test.ts tests/ui/suggestions.test.tsx tests/ui/contract.test.ts`
- `npm run typecheck`
- `bash -n deploy/cloud/deploy.sh`（本机通过 Git Bash 执行）

先写失败回归测试并确认失败机制与上述一致，再实现；完成后全部验收命令通过。

## 三、前端流程 / 键盘 IME / 无障碍 / 快速模式 / CSS 兼容（t3）

本节仅修改主仓库 inScope：`src/App.tsx`、`src/ui/`、`src/styles/`、`tests/ui/`、`tests/helpers/`、本 spec 与 plan。不修改引擎/关卡/存档/服务端/LLM/部署/Win7 仓库/.env；不 commit/push、不调用真实付费 LLM、不真实部署。

### 1. 应急修正与结算落盘时序

**问题**：

- `GameScreen` 在 `view.result` 首次出现时立即 `onResult`，`App.handleResult` 同步 `recordResult`/清空 `run`，之后玩家才能点「应急修正」。修正后再次结算会重复写 `habitHistory`，失败成绩曾在修正前写入结算流程；刷新后 `run` 已被清空，丢失修正机会。
- 沙盒/每日分支在 `handleResult` 里立即 `advanceSandboxRun`，修正决定前已推进 run，修正后轮次/分数错误。

**设计**：

- `onResult` 只作为「结果出现」通知；`App` 把待结算结果保存在 `pendingResult`（含结算作用域、`result`、`state`、结果出现时的 `progress.habit` 快照、当时的 `sandboxRun`），**不写最终 progress、不清 run、不推进 sandboxRun**。主线 `onStateChange` 已把结束态（含 `result` 与 `undo.snapshot`）落进 `run`，刷新后「继续上次」可恢复结束态并重新展示结算/应急修正。
- 新增结果决定回调 `onResultDecision(decision)`：`rescue` 清 pending 不结算；`decline`（明确放弃修正）/`retry`/`exit`/`next` 才提交结算并清 pending，避免同一结果重复结算。`ResultOverlay` 在应急修正区增加「放弃修正」按钮（`rescue-decline`）；重试/回大厅/Esc 关闭结算都先经过决定回调。
- 主线结算：以结果出现时 `progress.habit` 快照调用 `recordResult`（若结算面板期间写了新习惯，写回新习惯），然后清 `run`。因此失败结果不进 `best`，修正后成功只产生一条 `habitHistory`。
- 沙盒/每日结算：在决定时才 `advanceSandboxRun`。通关后点「下一轮」不提前登记 progress，继续累计 run；run 因失败结束，或玩家通关后回大厅/重试/放弃修正时，调用一次 `recordSandboxRun(progress, next.runScore)` 记录最高分与局数（每场 run 只记一次）。
- 沙盒/每日/专家/短训结果不写主线 `best`/`unlocked`；专家/短训不落 run。

**验收**：App 级测试覆盖 L5 致命→应急修正→再次完成（`habitHistory` 仅 1 条、`best` 不含失败局、成功最高 1 星）、致命结算后刷新仍可继续并应急修正/明确结算；沙盒与每日通关回大厅记录最高分/局数，修正决定前不推进 run。

### 2. 每日挑战与沙盒轮次/重试

**问题**：

- `App.tsx` 对 daily 的 `sandboxLevel` 同样在 `onRetry` 调用 `startSandbox`：随机换 seed、切回无尽沙盒模式标签。
- 通关后回大厅只在失败使 run `ended` 时调用 `recordSandboxRun`，通关直接离开会丢失最高分/局数。

**设计**：

- `PlayMode.kind` 明确区分 `standard | sandbox | daily | expert | drill`，避免用 `sandboxLevel` 反推模式。
- 每日：`startDaily` 用本地日期 `dailySeed(new Date())` 作为 round 0 seed；**重试**重新调用 `startDaily`（同日同 seed、仍是 daily 模式与「今日挑战」标签）；**下一轮**沿用沙盒规则 `nextSandboxSeed(seed, round)` 推进（同日确定性）；再次进入今日挑战仍回到当日 round 0（同日同关）；跨日 seed 变化。
- `sandboxRun` 以 ref + state 同步；结果决定时推进；`GameScreen` 轮次展示统一为 `round + 1`（下一轮显示第 2 轮）。
- 每日与沙盒共用 `progress.sandbox` 最高分/局数（规格「每日沿用沙盒最高分」）。

**验收**：App 级测试：每日重试保持 daily seed 与模式标签；同日重进同关、跨日变体；每日/沙盒通关回大厅更新最高分与局数；下一轮使用确定性 seed 且轮次正确；通关后继续下一轮再失败只登记一次 run。

### 3. 非标准模式进度隔离与习惯作用域

**问题**：

- `handleConceptSeen` 对 expert/drill（`sandboxLevel` 为 null）会写主线 `seenConceptCards`；`committedHabitId` 用可能过期的 `activeLevelId` 匹配 `progress.habit`，沙盒/每日/专家/短训结算会错误显示已承诺甚至把习惯写到错误关卡。

**设计**：

- 每局解析明确作用域：仅 `playMode.kind === 'standard' && sandboxLevel === null` 视为可持久化主线；否则 sandbox/daily/expert/drill 均为非标准作用域。
- 非标准作用域：`forcedConcept` 关闭；`handleConceptSeen` 不写 `seenConceptCards`；`committedHabitId = null`；`DebriefPanel` 隐藏 `HabitCommit`（`showHabitCommit=false`）；`handleCommitHabit` 直接忽略。手动「概念」按钮仍可查看（不落进度）。
- 主线 `committedHabitId` 以实际主线作用域关卡 id 匹配；主线结算 `levelId` 取自待结算状态的 `state.levelId`，不依赖陈旧 `activeLevelId`。

**验收**：App 级测试：sandbox/daily/expert/drill 的结算不改变主线 `habit`、`seenConceptCards`、`habitHistory`、`best`；预置匹配陈旧 `activeLevelId` 的 `progress.habit` 时，非标准结算不显示/不写入习惯；主线习惯入口仍正常。

### 4. `useGame` 异步用户轮竞态

**问题**：`runUserTurn` 仅在存在 plan 时递增 `userSeq`；慢 LLM 返回前玩家执行不触发新用户轮的动作会让旧请求在已变化的状态上 `applyUserTurn` 失败，回复被静默丢弃。

**设计**：

- `pendingUserTurnRef` 记录在途用户轮；`userTurnPending` 期间 `act` 阻止新动作（返回 `ok:false` 且不改状态/不弹拒绝），UI 动作禁用原因统一显示「等待用户回复…」，使慢回复始终能在原状态上落地。
- `runUserTurn` 每次调用都递增 `userSeq`（包括无 plan 的分支），提交前校验序号；`undo`/`rescue`/`reset` 继续递增序号取消在途请求；settle 失败时清理 pending 状态。
- 测试用延迟 Promise：慢回复前尝试新动作被阻止且状态不变；resolve 后回复以 LLM 文本写入 transcript/userTurns；undo 后旧回复不再落地。

**验收**：延迟 Promise 竞态测试通过（无静默丢回复、无过期响应污染状态）；pending 解除后动作恢复正常。

### 5. 中文输入法与键盘 / 帮助模态

**设计**：

- 新增 `src/ui/keyboard.ts` 的 `isImeComposing(event)`：`nativeEvent.isComposing` 或 `keyCode === 229` 视为组词中；`Composer` 与 `ToolJsonEditor` 的 Enter 在组词中或 `event.repeat` 时不发送/不执行（`Shift+Enter` 换行逻辑保留）。
- `useKeyboard`：忽略 Ctrl/Meta 修饰的所有快捷键（Alt 组合仍保留）、忽略 `event.repeat`、忽略 IME 组词事件；快捷键行为与既有输入框/交互目标放行规则不变。
- `ShortcutHelp` 改用 `ModalDialog`（原生 `<dialog>.showModal()` 模态、焦点在关闭按钮、Esc/关闭返回焦点）；`GameScreen` 在帮助打开时停用全局 `useKeyboard`，不再出现帮助面板背后选动作/提交/执行。

**验收**：测试覆盖 Composer/ToolJsonEditor 的 `isComposing` 与 `keyCode 229` Enter 不发送/不执行、正常 Enter 仍生效；Ctrl/Meta/重复按键不触发 1–5/s/u 等；帮助面板为模态 dialog、打开时 1–5/s/Enter 不影响背后游戏、Esc 关闭并归还焦点。

### 6. 记忆选择失效与禁用原因一致

**设计**：

- `GameScreen` 由当前 `view.slots` 过滤 `memorySel`（仅保留仍存在且非系统的槽位），并用 effect 同步 state；压缩/丢弃成功后清空选择。
- 记忆压缩/丢弃按钮的可用性与引擎一致：用 `canApply` 校验当前选择/保真度对应动作，禁用原因直接映射引擎拒绝（`nothing_to_compress`/`memory_full`/`invalid_target`/`insufficient_tokens` 等）；已结束时与 ActionDeck 使用同一原因文案。
- 思考按钮使用 ActionDeck 同一 `disabled.think` 原因并禁用/展示；Composer 在 `disabled.speak` 或结束时展示同一禁用原因；MemoryEditor 同样展示禁用原因。
- 所有动作的禁用原因在 ActionDeck / Composer / Think / MemoryEditor 间保持一致；用户轮 pending 时统一原因。

**验收**：测试覆盖压缩后选择清空；淘汰后旧槽自动过滤、按钮禁用与引擎一致、不会发 `invalid_target`；思考/说话/记忆禁用原因与 ActionDeck 文案一致。

### 7. 快速模式动效与系统 reduced-motion

**设计**：

- `App` 监听系统 `prefers-reduced-motion: reduce`，`reduceMotionEffective = prefs.reduceMotion || prefs.quickMode || systemReduce`；在 App 根包装节点（`app-root`，只包住游戏内容，不包 `IntroSequence`）及 `GameScreen` 根节点同步 `data-reduce-motion="true|false"`。
- CSS 在 `base.css` 为 `[data-reduce-motion='true']` 后代统一压缩 animation/transition 时长，并在 `components.css` 与既有 `@media (prefers-reduced-motion: reduce)` 同步关闭扫描线/脉冲/打字/面板/卡槽/徽章等装饰动效；`EffectWindow`/`ResultOverlay` 继续使用 `reduceMotion` 属性关闭计数/飞入动效。
- 快速模式仍可通过标题页「重看开场」与游戏内「概念」按钮手动查看（开场组件位于 reduce 包装之外且 forceFull 保留完整时间轴）。

**验收**：测试与构建产物静态断言验证 `[data-reduce-motion='true']` 规则、App 根节点属性随 quickMode/系统 reduced-motion 同步；快速模式下无自动开场、无强制概念卡，但重看开场与概念入口仍可用。

### 8. 专家模式「无建议」

**设计**：`Composer` 增加 `showSuggestions` 开关，专家模式下不渲染 `SuggestionBar`（采纳/编辑/忽略/换一批/被拒列表全部隐藏）；`useSuggestions` 保持 `enabled=false`，不发 LLM 请求。模式标签「专家 · 6 格 / 无建议 / 禁撤回」与实际 UI 一致；其他模式（含离线本地候选）保持既有行为。

**验收**：专家模式渲染不再出现 `suggestions` 区域及任何建议按钮；非专家离线/在线候选回归测试通过。

### 9. Win7 目标浏览器 CSS 兼容

**目标浏览器**：Chrome 109（Win7 最后支持版本）与 Firefox 115 ESR。

**修正**：

- `components.css` 的 `.vector-item` 去掉 `color-mix()`，改为等价 rgba 回退 `rgba(14, 21, 38, 0.82)`（构建压缩为 `#0e1526d1`）。
- `layout.css` 的 `.title__grid` 在无前缀 `mask-image` 前补 `-webkit-mask-image`。
- `components.css` 的 `.habit__option:has(input:checked)` 改为 `HabitCommit` 根据选中状态渲染 `is-selected` class，样式 `.habit__option.is-selected`。
- 扫描并处理其他目标浏览器差异：`scrollbar-width: thin`（Chrome 109 不支持）保留给 Firefox，同时补 `.timeline::-webkit-scrollbar` 伪元素回退；`backdrop-filter` 补 `-webkit-backdrop-filter`；确认无 `color-mix`/`:has`/容器查询/`oklch`/CSS nesting 等特性。

**验收**：样式源码静态断言测试通过；生产构建后在 `dist/assets/*.css` 中确认无 `color-mix`、无 `:has(`、含 `-webkit-mask-image` 与 `is-selected`；`npm run build` 通过。

### 10. 无障碍收口

**设计**：

- `ModalDialog` 记录打开前的 `document.activeElement`，卸载/关闭时在仍连接且非 body 时归还焦点；原生 `<dialog>.showModal()` 保证浏览器焦点陷阱与背景 inert，另加无 `showModal` 时的 `open` 降级。
- 概念卡、结算弹层、快捷键帮助均复用 `ModalDialog`；关闭（按钮/Esc）后焦点归还触发元素（若仍在文档中）。TabList 既有方向键/焦点行为保持不变。

**验收**：a11y 测试覆盖概念卡/帮助/结算打开时焦点在 dialog 内、关闭后焦点归还触发按钮；帮助面板非模态回归修正。原生 dialog 焦点陷阱/inert 与 Win7 浏览器 CSS 用下列可复现手工验证记录：

**手工验证步骤（可复现）**：

1. `npm run build && npm run preview`（或 `npm run dev:client`），Chrome 109 / Firefox 115 打开页面。
2. 进入关卡，打开「概念」/「?」/结算弹层：Tab/Shift+Tab 焦点应循环在弹层内，背景按钮不可点击；Esc 关闭后焦点回到打开它的按钮。
3. 打开「?」快捷键面板后按 `1`–`5`、`s`、`Enter`：背后动作不应变化，不出现提交确认。
4. 设置 `prefers-reduced-motion: reduce` 或开启快速模式：扫描线/脉冲/打字机/徽章翻转/面板飞入等装饰动画停止；标题页「重看开场」仍完整播放，游戏内「概念」按钮仍可打开。
5. DevTools 检查工具栏/向量候选/习惯选择在 Chrome 109 与 Firefox 115 下背景、遮罩渐隐与选中高亮正常（无 `color-mix`/`:has` 依赖）。

## 四、Win7 实机验证后续修复（2026-12-15）

### 1. 真实 LLM 建议提示词与接地校验对齐

**问题**：Win7 LAN 真实 provider 冒烟中 `/api/suggest-reply` 返回 `invalid_output`；上游模型输出合法 JSON 但自然改写事实标签，被 `groundedInLabels` 全分句严格校验拒绝（`no_suggestions`），只回退本地建议。客户端 `curateSuggestions` 同样要求逐字标签/已确认词表断言，仅放宽服务端不能解决。

**修复**：不弱化服务端/客户端防虚构校验；把 `buildSuggestPrompt` 的约束与校验规则对齐：要求每条建议 text 原样完整复制所声明事实的 label，只能套用三种模板（`我按「<label>」来回复。`、`关于「<label>」，我先按这个处理。`、`已确认：<label>。`），除模板与完整 label 外不得出现其他人名、数字、日期、地点、文件路径、承诺或新断言；数字只能来自 label 原文。

**验收**：`tests/server/prompts.test.ts` 新增规则断言；服务端定向/全量测试、typecheck 通过；从 Win7 发起真实 provider 冒烟，`/api/suggest-reply` 返回 `ok:true, source:llm`，`/api/simulate-user` 继续成功；自动化测试不引入真实网络请求。

### 2. 其他收口

- `tests/server/ratelimit.test.ts` 测试标题由旧语义改为实际行为（新桶可用、旧桶淘汰）。
- README 更新真实 provider 冒烟验证记录（自动化测试仍不联网）。

### 1.1 含中文标点 label 的接地归一化

实际关卡事实 label 含中文逗号/冒号（如 `决定一：灰度 5%，观察 30 分钟`）。原先按 `，` 等标点分句会把逐字引用的完整 label 拆开，导致服务端 `groundedInLabels` 与客户端 `isClauseGrounded` 都误拒。修正为：先归一化整段文本（NFKC/去标点），再全局移除完整 label 锚点、合法词表 pattern 与非断言脚手架，最后检查无残留；`label + 张伟` 等夹带仍因残留非空被拒。补服务端与客户端含逗号 label 的正反例测试。
