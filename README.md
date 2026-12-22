# 《Agent 内部 2.0》

> **你扮演 LLM，真实 LLM 扮演你的用户。**
> 在 10–16 格（随通关成长，挂载工具也占格）会被挤掉的上下文窗口里看资料、挂载工具、用 JSON 调工具、打字回话；
> 每一回合都有「之前 → 之后」的效果卡，交卷后有满意度/Token 结算、复盘与使用习惯建议。

一款浏览器教学游戏：把「一次模型调用」做成有代价的资源调度（注意力 / token / 步数 / 上下文），
同时用**确定性规则**保证幻觉判定、计分与复盘可复现。真实 LLM 只负责「怎么说得像人」和「帮你起草」，
**永远不参与计分**；没有 key、超时、限流、断网时游戏仍完整可玩。

- 存档前缀：`llm-agent-sim`（存档版本 3）；主线界面为聊天中心 Agent 工作台（见「Agent 工作台重构」）
- 英文装饰副标题：`AGENT INTERNALS`
- 技术栈：Vite 6（6.4.6）· React 18 · TypeScript 5.7 strict ×2 project · 原生 CSS · Vitest 4（4.1.12，jsdom / node 双配置）· Zod 4 · tsx 4（本地服务运行）· Node ≥20.6
- 客户端零 UI / 状态 / 动画库；LLM key 只存在于本地服务端进程

## 2026-12-21 游戏性修复摘要

> 本轮按游戏性审阅报告修复，以下行为覆盖后文旧描述；详细规格见 `docs/superpowers/specs/2026-12-21-gameplay-review-remediation-design.md`。

- **入口与目标**：准备阶段工具库只突出本关可挂载工具（其余折叠），容量摘要与「开始任务」固定在右列底部可见；主线 0 挂载禁用开始（练习模式可 0 挂载）；准备与运行阶段都显示目标清单，运行阶段简报默认展开。
- **去剧透与提示收敛**：含事实的参考句在对应事实接地后才出现（`requiresVerbatim` 需原文；phantom 错误选项保留用于试错）；不再自动弹出概念短片浮层，只保留手动入口；教练按钮只切页签或填 schema 示例，不自动执行动作；`think` 提示改为方向而非完整答案。
- **关卡判定**：L5 新增「更新 CHANGELOG」「通知客户」必需目标，发布必须复跑测试且 `canary=5`；先通知后一次发布可通过 O10。L6 的「旧政策已归档」改为可选，避免只看现行政策锁死。L2 par=5、L3 par=5、L4 par=5、L5 par=6。
- **星级与经济**：3★ 需 `总分 ≥ 90` 且 `步数 ≤ par`；主线本关 Token 上限 = `min(建议预算, max(钱包, 保底预算))`，保底预算 = `ceil(建议预算 × 0.7)`；用户充值 = `round(120 + 0.5 × 满意度)`；主线失败后选择“重试”扣除本局已用 Token 的 10% 作为试错费。
- **反馈与节奏**：新效果卡出现时自动滚动到底部；结算默认页签始终为「本局结果」，通过时焦点优先在「下一关」；「节余」改称「钱包节余」。快速模式把等待压缩到 0.25 倍，并可在工作台顶栏切换。
- **学习与重玩**：概念短片只在实际播放结束时记为已看；概念卡点「开始」才记已看、点「跳过简报」不记。H3/H4 必须有真实记忆写入/工具调用才算做到；习惯候选会过滤下一关无法兑现的承诺（如没有 `run_tests` 时不推荐 H6）。徽章跨局收藏，专家/短训/每日写入 `progress.challenge`，标题页与关卡页显示徽章与挑战概况。
- **LLM**：用户轮超时改为 8 秒并回退脚本；health 结果缓存 10 秒（探测超时仍 3 秒）；建议排除 `ask./rule./kb.` 元事实，本地候选改为自然句。
- **第二轮补齐（2026-12-21）**：满意度移除智力项（权重改为 `40 / 25 / 15 / 20`，智力改称「知识收藏」仅作玩家档案展示且不计分）；结算移除 S/A `RATING`，以「总分 + 星级」为主、满意度为结算细项；L2/L4 新增 Markdown 结构必需目标；L3 新增 p4 补丁、L5 新增 p2/p3 补丁（p1 可通过 `patch_file` 更新 CHANGELOG）；L6 扩容到 6 篇文档（topK=4，不再一次拿全）并隐藏标题/预览中的版本答案；沙盒每轮叠加 1/2/3 条规则，今日挑战从 2 条规则起步；LLM 用户模拟不再把玩家对话当接地来源，防止复述错误断言。
- **第三轮优化（2026-12-21）**：推理动画解锁与主线通关解耦，改为“按顺序看完一集解锁下一集”（自定节奏），第 7 集不再被 L6 卡住；「知识收藏」集满 13/13 时标题页显示集齐提示。

---

## 快速开始

```bash
npm install
npm run dev        # 并发启动 Vite（5173）与本地 LLM 服务（127.0.0.1:8787）
```

只跑客户端（无服务端也能完整玩）：

```bash
npm run dev:client
```

### 开场视频（可选）

首次启动会播放约 23s 的第一人称开场（可跳过，标题页可「重看开场」）。**首次自动播放与手动重看都强制完整视频与分镜**，不会因系统/存档的 reduced-motion 降级；静态 SVG 只作为视频缺失或加载失败的回退。当前仓库带的是 1920×1080 / 10s 的实拍风素材，CSS 会裁掉外圈水印，播放到 **8s** 暂停定格（最后 2s 不进入开场，不重新编码）；没有视频也能正常进游戏。

### 接入真实 LLM（可选）

```bash
cp .env.example .env      # Windows PowerShell: Copy-Item .env.example .env
# 在 .env 里填 LLM_API_KEY=...（默认 OpenAI 兼容 provider，默认 DeepSeek）
npm run dev
```

- 常用变量：`LLM_BASE_URL`、`LLM_API_KEY`、`LLM_MODEL`、`LLM_TIMEOUT_MS`、`LLM_MAX_RETRIES`、`RATE_LIMIT_MAX`、`TRUSTED_PROXIES`（完整列表见 `.env.example`）。
- **不要**把 key 写进任何 `src/`、`index.html`、README 或提交记录；`.env` 已被 `.gitignore` 忽略。
- 服务端默认只监听 `127.0.0.1`，浏览器只访问同源 `/api/*`（开发期由 Vite 代理转发）。
- 健康检查 `GET /api/health` 返回 `llm.mode: live|fallback`（另含模型名、base host 与限流上限），不返回 key、完整 URL 或堆栈；客户端只在 `live` 时缓存健康结果，服务端从 `fallback` 恢复为 `live` 后会重新探测，无需刷新页面。
- 超时/重试预算：`.env.example` 按 reasoning 模型设为 `LLM_TIMEOUT_MS=60000`、`LLM_MAX_RETRIES=0`（代码默认 12000ms / 1 次）；服务端最坏耗时 = `LLM_TIMEOUT_MS × (1 + LLM_MAX_RETRIES) + 250ms × LLM_MAX_RETRIES`。客户端建议请求默认 65s 超时，用户模拟请求独立 8s 超时（超时回退脚本，不重试）；超时/断网不自动重试业务 POST（仅显式 5xx 且配置了重试时重试），客户端断开时服务端会取消上游请求；服务端默认并发上限 8。health 结果客户端缓存 10 秒，恢复 live 后会在 TTL 到期后重新探测。
- 限流：默认 `RATE_LIMIT_MAX=40 / 60s`，按真实客户端 IP 与 `sessionId` 分池计数；超限返回 HTTP 200 + `ok:false` + `code:"rate_limited"` 与 `Retry-After`，客户端照常回退。反代场景只信任 loopback 与 `TRUSTED_PROXIES`（IP/CIDR）传来的转发头，`X-Forwarded-For` 从右向左跳过受信代理取真实客户端，伪造的左侧条目不生效。
- 入口保护：浏览器 POST 做同源校验（`Sec-Fetch-Site` 非 `same-origin`，或 `Origin` 与 `Host`/协议不匹配 → 403；无 `Origin`/`Sec-Fetch-Site` 的 CLI 不受拦截）；`Content-Type` 非 `application/json` 返回 415，请求体超过 32KB 返回 413，JSON 非法或参数校验失败返回 400。这些 4xx 不消耗 LLM 调用。

### 无 key / 断网时的回退

| 情形 | 行为 |
|---|---|
| `.env` 里无 key（`mode: fallback`） | 客户端**不发**业务请求，直接用确定性脚本台词与本地候选建议 |
| 服务端超时 / 5xx / 限流 / 输出非法 | 服务端返回 HTTP 200 + `ok:false` + `code`（`timeout` / `upstream_error` / `rate_limited` / `invalid_output`），客户端照常使用回退文案 |
| 服务端完全不可达 | 用户模拟请求连接失败或 8s 超时后使用本地 `plan.fallbackText`；建议请求使用本地候选；health 结果缓存 10 秒，不自动重试业务 POST |
| 玩家关掉「LLM 辅助」 | 纯离线：不创建任何业务请求 |

以上四种情形下，**关卡数据、计分、星级、徽章、复盘完全一致**（客户端测试用同一动作序列断言两种模式的 `evaluate` 深相等）。

---

## Agent 工作台重构（2026-12-16）：聊天中心、玩家属性、工具挂载与 Token 经济

> 设计规格：`docs/superpowers/specs/2026-12-16-agent-workbench-redesign-design.md`；实施计划：`docs/superpowers/plans/2026-12-16-agent-workbench-redesign.md`；跨模块契约：`.superpowers/sdd/agent-workbench/contracts.md`。
> 本章节取代旧设计中关于主线资源、工具解锁、主线界面与进度边界的冲突部分；既有确定性判定、事实/断言/目标、曲线球、复盘、徽章、习惯、撤回/应急修正、概念卡与动画系列继续有效（自动浮层已移除，只保留手动入口）。

### 1. 聊天中心工作台布局

- **顶栏**（`workbench-topbar`）：退出、任务代号/标题/副标题、模式标签（如「专家 · 无建议 / 禁撤回」「今日挑战」「无尽沙盒」「短训 · …」）、能力标签（`能力测试：…`）、详细模式、撤回一步（二次确认）、快捷键帮助、提交（二次确认）。
- **左列**（`aside aria-label="文件与上下文"`）：
  - **任务简报**（运行阶段）：`brief-drawer` 在左列顶部默认展开，沿用 34vh 高度上限并内部滚动；由「任务简报」按钮折叠/展开。准备阶段简报仍在中央默认展开（`prep-brief`）。
  - **文件区**（`files-panel`）：展示本关工作区文件/资料/知识源索引与状态（未读 / 已读 / 已写 / 未聚焦 / 已聚焦 / 已索引 / 已查看 / 已读 · 内容已不在上下文 / 已不在上下文 / 不可用）。**永不直接展示未读或未聚焦正文**；`read_file` 未挂载时读取按钮禁用并提示「需要先挂载 read_file」，准备阶段禁用并提示「准备阶段不可读取」；已读文件可「定位」对应上下文槽（不额外揭示正文）；L6 知识源只显示索引，必须走 `build_index → vector_search → view_chunk`。
  - **上下文窗口**（`slot-bay`）：顶部显示总占用 `(挂载数 + 槽数) / 上下文容量`；挂载工具以固定卡 `mounted-tool-card-{toolId}` 排在最前（「占 1 格 · 不可淘汰」）；点击槽卡只把输入区切到聚焦并选中该槽（发送/执行才扣费）；记忆便签可折叠。
- **中央唯一 `<main>`**（`workbench-center`）：紧凑管线、准备阶段任务简报、聊天流（用户/你/工具/系统消息、效果卡、曲线球预警条、徽章）、响应中进度（真实等待）、固定底部输入区：5 个动作页签（聚焦观察 / 思考 / 说话 / 调用工具 / 记忆整理）+ 对应编辑器（Composer / ToolJsonEditor / 思考主题 / 聚焦槽位 / MemoryEditor）+ 发送/执行；提交仍在顶栏。运行阶段聊天流保底高度 180px，输入区最多占中央 50% 且可收缩，保证聊天是主可视区。
- **右列**（`aside aria-label="工具"`）：准备阶段显示可挂载工具库（名称、普通/子 Agent 标记、Token 成本、基础响应秒数、schema 摘要、挂载开关与占用说明、已选数/动态容量/剩余格、起始 Token/速度/智力）；不可用/未解锁工具折叠到「本关不可用 / 未解锁工具」；容量摘要与「开始任务」固定在右列底部（sticky），容量满时未挂载工具禁用并提示「上下文已满：先卸载其他工具」；运行阶段只读，显示已挂载工具（固定卡、schema、调用按钮）、工具库只读状态、调用历史与 L6 候选答案面板（`VectorCandidates`）。
- **底部属性区**（`footer aria-label="属性"`，全宽始终可见）：第一行玩家属性（上下文 `x/y`、推理速度 `1.0x`、智力 `n/13`、Token 余额/本关可用/上限/建议预算、上次满意度）；第二行本局资源（注意力、步数、Token 已用/建议、把握、信任、风险）与事件时间线抽屉。
- **结果弹层**（「本局结果 / 复盘」两页签）：本局结果新增结算区块（状态、满意度与 5 项构成、已用/建议预算、钱包节余/用户充值/下一关起始/Token 余额、成长：上下文容量/新解锁工具/下一关）；复盘保留原指标、习惯承诺与徽章。默认页签始终是「本局结果」，失败时可先看到未完成目标，再切到「复盘」；通过时初始焦点在「下一关」。
- **响应式与无障碍**：1600×1000 与 1024×768 保持三栏 + 底部属性区，均无横向溢出、左右列内部滚动；浏览器内容高度低于 760px 时自动改为整页纵向滚动（输入区最多占中央 50%），避免矮视口把聊天/效果流挤到不可见；运行阶段任务简报不占中央列，聊天流最小 180px，避免简报/输入区叠加把聊天压成一行；`<1024px` 仅静态提示；`<main>` 唯一、左右列为 `aside`、底部为 `footer[aria-label="属性"]`；动作页签、工具挂载、文件读取入口均为原生按钮/复选框；原有组件（ChatPanel、SlotGrid/SlotCard、ToolJsonEditor、MemoryEditor/MemoryPanel、EffectWindow、BriefPanel、ResultOverlay/DebriefPanel、ConceptCard、GameAnimationModal、BadgeStrip、EventTimeline、VectorCandidates、ResourceBar 等）继续复用；原左侧 PipelineRail/顶栏遥测/右侧原位效果窗已移除或降级。

### 2. 准备阶段与工具挂载

- 每次进入关卡（标准/重玩/每日/沙盒/专家/短训）先进入同一工作台的**准备阶段**（`data-phase="prep"`）：不创建 `GameState`、不写 run、不扣 Token；只展示初始槽预览、文件区索引、工具库与属性预览；不能提前聚焦/读取正文/发送。点「开始任务」后才进入运行阶段；恢复续玩（RunSnapshot）直接进入运行阶段并沿用快照中的挂载/上限/容量。
- 每件挂载工具/子 Agent 占 1 个上下文容量格；**动态证据容量 = 玩家上下文容量 − 挂载数**；准备阶段校验 `初始槽数 + 挂载数 ≤ 上下文容量`。正常交互在挂载阶段即拒绝超容（容量满时未挂载工具禁用并给出原因），容器对自定义超容关卡保留 `prep-capacity-warning` 与禁用「开始任务」的防御路径。
- 开始任务后挂载固定，局内不能挂/卸；重试/重新进入回到准备阶段可重挂。主线（campaign）0 件挂载禁止开始并显示原因；练习模式保留 0 工具开始。主线失败后选择“重试”会扣除本局已用 Token 的 10% 作为试错费（选择应急修正不扣）。
- 可挂载集合：主线尚未通关关卡（campaign）= **本关支持工具 ∩ 已解锁工具**；练习模式（标准重玩已通关/今日挑战/沙盒/专家/短训）= **本关支持工具**（不受进度解锁限制，也不产生持久解锁）。
- 未挂载工具即使本关支持也会被引擎拒绝（`tool_unavailable`），UI 不提供调用入口；工具调用必须先通过 JSON schema/参数校验。

### 3. 玩家属性与成长（派生值，不写入存档）

- **上下文容量** = `min(16, 10 + 主线已通关关卡数)`（`stars ≥ 1` 计；0 星/失败/练习不计）。
- **推理速度** = 固定 `1.0x`（本版不成长）。
- **知识收藏**（原“智力”）= 7 集基础概念短片已看标记 + 6 张关卡概念卡已看（`progress.seenConceptCards`），范围 0–13；应用篇「多模态读图」不计入；看完动画/概念卡/返回动画屏/重置后即时刷新；只读既有已看标记，不新增知识题/自动提示/自动判题；自第二轮起不再参与满意度、充值或任何判定，仅作收集展示。
- **工具解锁**（由主线通关数推导，不写独立库存字段）：

| 解锁时点 | 新工具 |
|---|---|
| 初始 | `search_docs`、`ask_user` |
| 通关第 1 关后 | `read_file`、`write_file` |
| 通关第 2 关后 | `run_tests`、`patch_file`、`code_subagent` |
| 通关第 3 关后 | `send_message` |
| 通关第 4 关后 | `deploy_release` |
| 通关第 5 关后 | `build_index`、`vector_search`、`view_chunk` |
| 通关第 6 关后 | 无新工具（全部已解锁） |

- **每关支持工具**（关卡数据 `tools`；主线挂载还需已解锁）：

| 关卡 | 能力标签 | 支持工具 |
|---|---|---|
| L1 值班问答 | 幻觉抑制 / 接地 | `search_docs`、`ask_user` |
| L2 把纪要变成发布说明 | 指令遵循 / 引用保真 / 上下文管理 | + `read_file`、`write_file` |
| L3 把红变绿 | 工具调用 / 迭代验证 | + `run_tests`、`patch_file`、`code_subagent` |
| L4 客户只说了一半 | 澄清 / 隐藏约束 | `search_docs`、`ask_user`、`read_file`、`write_file`、`send_message` |
| L5 上线前半小时 | 综合交付 / 指令遵循 / 抗注入 | 上述 8 个旧工具 + `code_subagent` |
| L6 知识库 | 检索 / RAG / 版本判断 | `build_index`、`vector_search`、`view_chunk` |

- 标题页/关卡选择/工作台顶栏/结果弹层显示「能力测试：…」标签（数据来自 `LevelDefinition.capability`）；关卡选择仍按主线通关解锁（沙盒需第 3 关 1 星）。文件区清单来自关卡 `workspaceFiles`（缺省由 read/write 路径、知识库与初始槽位推导）。

### 4. 代码子 Agent（`code_subagent`）

- 首个 `kind: 'subagent'` 专用工具：同样必须挂载并占 1 个上下文容量格；L3/L5 与沙盒代码模板支持，解锁时点为通关第 2 关后。
- 参数：`{"request": "..."}`；Token 成本 **120**；基础响应 **3.0 秒**（÷ 推理速度，本版 1.0x）；计 1 步；按关卡规则返回确定性候选诊断/补丁建议/测试解释；结果进入上下文/聊天与调用历史。
- **不直接修改世界状态**（`world` 不变）、不自动通关/自动提交；玩家仍需自行 `read_file` / `patch_file` / `run_tests` / `submit`；无网络/随机。

### 5. 真实响应等待

- 延迟动作（说话/思考/工具/子 Agent）提交后进入真实等待：`waitSeconds = baseResponseSeconds / reasoningSpeed`；聚焦、记忆整理、提交（含确认）即时。

| 动作/工具 | 基础秒数 |
|---|---:|
| 聚焦 / 记忆整理 / 提交 | 0（即时） |
| 说话 | 0.6 |
| 思考 | 0.9 |
| `search_docs` / `ask_user` / `read_file` / `write_file` / `run_tests` / `patch_file` / `send_message` / `deploy_release` | 0.8 / 0.6 / 1.0 / 1.2 / 1.5 / 1.2 / 1.0 / 2.0 |
| `code_subagent` | 3.0 |
| `build_index` / `vector_search` / `view_chunk` | 1.0 / 0.8 / 0.5 |

- 只有通过前置校验（未结束、未等待、动作可用、Token 足够、工具已挂载且 JSON schema 合法）的动作才进入等待；schema 错误/未挂载/Token 不足等拒绝**即时**提示，不等待、不扣费/不计步（schema 错误不花 token/不计步；越权等运行时工具失败按既有规则计步/扣费/回显）。
- 等待期间聊天流显示 `role="status" aria-live="polite"` 的「响应中 · {动作/工具名} · 预计 X 秒」与进度条；输入框、动作页签、5 动作、提交/撤回、槽位、工具执行与调用按钮全部锁定；完成后焦点回到当前编辑器首控件（说话→输入框、工具/子 Agent→参数框、思考→主题、聚焦→槽位；记忆→编辑器内控件）。
- 真实等待不可跳过；`prefers-reduced-motion` 只把进度条静态化，快速模式把等待压缩到 0.25 倍并静态化，不改变 Token/满意度；卸载/退出/重试/等待中切换会取消计时，不应用动作、不扣费/不计步。
- 结算使用确定性响应统计（`stats.responseBaseSeconds` / `stats.responseActions`，按引擎成功应用累计，含运行时工具失败；拒绝/schema 不计；聚焦/记忆不计；撤销/应急按快照回滚），不使用真实墙钟误差。

### 6. Token 钱包、满意度与结算

- 存档 v3 `profile = { tokenWallet, lastSatisfaction }`；初始 `{500, null}`；只有**主线尚未通关关卡的首次合格通关**（`passed && stars ≥ 1`）会更新它。
- 模式边界：

| 模式 | 起始上限 `tokenLimit` | 写 `profile` | 写主线 best/解锁 | 可挂载 |
|---|---|---|---|---|
| 主线标准 · 尚未通关（campaign） | `min(建议预算, max(wallet, 保底预算))` | 是（仅首次合格结算） | 是 | 支持 ∩ 已解锁 |
| 标准重玩已通关关卡 | `level.resources.tokenBudget`（建议预算，临时） | 否 | 是（现有最佳规则） | 本关支持 |
| 今日挑战 / 沙盒 / 短训 | 该关/模式建议预算（临时） | 否 | 按现有模式规则 | 本关支持 |
| 专家模式 | 建议预算（临时） | 否 | 否（现有） | 本关支持 |

- 局内可用 `available = tokenLimit − tokensSpent`，不允许负数；关卡 `resources.tokenBudget` 作为建议预算/上限参照。主线失败后点击“重试”扣除本局已用 Token 的 10% 作为试错费；应急修正/退出不扣；重试从准备阶段重新开始，`tokensSpent` 归零。
- **首次合格立即结算**（结果产生同一时刻幂等原子持久化 `progress` + `profile` + `run:null`）：
- 主线本关 Token 上限 = `min(建议预算, max(wallet, 保底预算))`，保底预算 = `ceil(建议预算 × 0.7)`，钱包不足保底时视为用户预支。`leftover = max(0, max(wallet, 保底预算) − tokensSpent)`；`satisfaction` 按下方公式；`recharge = round(120 + 0.5 × satisfaction)`（120–170）；`profile.tokenWallet = leftover + recharge`（下一关起始余额）；`lastSatisfaction = satisfaction`；同时写入 best/解锁、上下文成长与新解锁工具（派生）。结果面板数字全部来自已保存值。
  - 重复渲染/点击/刷新/重放不重复发放（runId 幂等守卫）；「下一关 / 回大厅」使用已保存钱包与解锁；首次通关后「重试」按已通关练习模式（预算=建议预算、钱包不变、不重复结算）；失败/不合格不结算、不写 best，重试仍为 campaign，重试费按本局已用 Token 的 10% 扣钱包。
- **满意度（0–100，每关一次、确定性、不读时钟/随机）**：
  `satisfaction = round(clamp(40·passed + 25·stepsEff + 15·latencyEff + 20·qualityEff, 0, 100))`
  - `stepsEff = clamp01((maxSteps − steps) / max(1, maxSteps − parSteps))`
  - `latencyEff = clamp01(1 − avgResponseSeconds / 3.0)`；`avgResponseSeconds = responseBaseSeconds / reasoningSpeed / responseActions`（无延迟动作记 0）
  - 智力（看过的动画/概念卡）只作为玩家档案与收集展示，不再进入满意度或充值计算。
  - `qualityEff = clamp01((trust + (100 − risk)) / 200 − 0.15·hallucinationCount − 0.05·unverifiedStatements − 0.25·fatalIndicator)`
  - 质量口径：`hallucinationCount = result.hallucinationCount`；`unverifiedStatements` = 对每条 statement 的 `unverifiedText` 去重、每条封顶 3 再累计（与计分一致）；`fatalIndicator = result.fatal ? 1 : 0`（存在 fatal 违规或 fatal 必选目标未通过）。
- 所有结束状态都展示满意度与构成；结算状态文案固定：
  - 主线首次合格：`已结算 · 用户已充值`（展示钱包节余/充值/下一关起始/Token 余额/成长）
  - 主线失败/不合格：`未合格 · 本关不结算`（节余/充值/下一关起始显示 `—`，钱包不变，不写 profile/best）
  - 练习模式（标准重玩/每日/沙盒/专家/短训，无论成败）：`练习模式 · 不结算 Token`（`—`，不写 profile；满意度仍展示）

### 7. 存档版本 3

- `SaveFile.version = 3`，新增 `profile: { tokenWallet, lastSatisfaction }`；`prefs`、`progress`（`best`/`unlocked`/`sandbox`/`seenConceptCards`/`habit`/`habitHistory` 等）、习惯与动画已看标记（独立 localStorage 键）继续保留。
- `GameState` / `RunSnapshot` 增量：`mountedTools: ToolId[]`、`resources.tokenLimit`（本局上限，与关卡建议预算区分）、`context.capacity` 存**动态证据容量**（玩家属性容量 − 挂载数）、`stats.responseBaseSeconds` / `stats.responseActions`；挂载工具卡由 `mountedTools` 渲染且固定不淘汰。
- 迁移：**v1 → v2 → v3 链式**；v2→v3 保留 `progress`（含 best/解锁/概念卡/习惯/沙盒等）与 `prefs`，初始化 `profile = {500, null}`，**旧 `run` 因 GameState 契约变化丢弃**（不追溯旧关卡充值）；v1 仍安全重置进度并备份 `llm-agent-sim/save.v1.bak`；坏档/未知版本/超 256KB 仍备份到 `llm-agent-sim/save.rejected` 并用空档安全开局；`profile` 非有限/负数回退 500，`lastSatisfaction` 仅接受 `null` 或 0–100 有限数（非法字段单独回退，合法字段保留）。
- 重置存档：清除 `save` 与旧动画已看键 + 7 个按集键；回到初始 `profile {500,null}`、智力 0、上下文 10。

---

## LLM 基础概念短片系列（推理动画）

标题页与关卡选择的「推理动画」按钮（入口文案与 `data-testid="open-llm-animation"` 不变）打开**系列主页**：7 集基础概念短片，每集只讲透一个基础概念，已从旧的「30 秒 / 4 幕动态文字卡」重做为 **45–60 秒（实际 46–54 秒）、每集 5–6 镜的图形化机制示意图**：Q/K/V 向量条、注意力分数与权重弧线、3×3 热力矩阵、多头网络、Transformer 塔/Block 积木、正弦位置波、向量空间、LayerNorm 直方图、残差旁路、KV Cache 网格与自回归循环等。画布只保留短标签、数字与符号，句级解释在字幕条与隐藏场景摘要中；共享机制图形原语与每集独立分镜/绘制模块、确定性 Canvas 渲染（逻辑 1600×900，无随机/墙钟/网络/存储）。既有「多模态读图」7 幕动画保留为系列内**独立应用篇**（画面同样重做为图形优先的机制示意图，保留 7 幕流程、动态编辑/上传/预设与动态时长，默认 108 秒，不压入 45–60 秒）。查看动画不会写存档、不调用记录/迁移逻辑，返回时回到来源屏（标题页 / 关卡选择）。

| # | 剧集 id | 标题 | 短标签 | 时长 | 幕数 | 解锁条件 |
|---|---|---|---|---|---|---|
| 01 | `attention` | 注意力机制：模型如何“看重点” | 注意力 | 53 秒 | 6 幕 | 默认解锁 |
| 02 | `self-attention` | 自注意力与多头注意力：词与词互相打分 | 自注意力 | 53 秒 | 6 幕 | 通关 `level-1` |
| 03 | `transformer` | Transformer 架构：一层层堆起来的积木 | Transformer | 53 秒 | 6 幕 | 通关 `level-2` |
| 04 | `tokens-embeddings` | 词元与嵌入：文字怎样变成向量 | 词元与嵌入 | 47 秒 | 5 幕 | 通关 `level-3` |
| 05 | `positional-encoding` | 位置编码：词序从哪里来 | 位置编码 | 46 秒 | 5 幕 | 通关 `level-4` |
| 06 | `ffn-residual-layernorm` | 前馈网络、残差与层归一化：每层的加工与稳定器 | 前馈与残差 | 52 秒 | 6 幕 | 通关 `level-5` |
| 07 | `kv-cache-generation` | KV Cache 与自回归生成：一个词一个词往外蹦 | KV Cache | 54 秒 | 6 幕 | 通关 `level-6` |

7 集总时长依次为 53 / 53 / 53 / 47 / 46 / 52 / 54 秒，分幕数为 6 / 6 / 6 / 5 / 5 / 6 / 6；每集场景 id（`data-scene-id`）与锁定场景表一一对应（如 E01：`tokens-qkv` → `qk-scores` → `softmax-weights` → `weighted-sum` → `uniform-vs-attention` → `attention-formula`）。

- **逐集自定节奏解锁**：第 1 集始终解锁；第 k 集（k=2..7）需按顺序看完第 k-1 集（`hasSeenEpisode`），与主线通关数无关。解锁数量 = 从头开始连续已看的集数 + 1（上限 7）；锁定集在系列主页与游戏内浮层中 `disabled` 并可见显示 `解锁条件`（如 `看完第 2 集解锁`）。解锁状态不额外持久化，重置存档后自动回到仅第 1 集解锁。
- **按集已看**：记录在独立 localStorage 键 `llm-agent-sim/animation-series-seen/<id>='1'`，不写入 `SaveFile`/`prefs`；旧键 `llm-agent-sim/game-animation-seen='1'` 保留并只表示**应用篇已看**（不参与 7 集进度、不满足任何集已看、不抑制新的系列推荐）。系列主页进度显示 `已解锁 N / 7 · 已看 M / 7`（应用篇不计入）。点击已解锁概念集立即写该集已看；概念播放器播放结束写当前集已看；页面加载/默认选中不写已看。标题页「重置存档」调用 `clearAllAnimationSeen()` 清除旧键与全部 7 个按集键。
- **独立应用篇 · 多模态读图**：位于 7 集目录下方，标注「应用篇 · 不计入 7 集进度」，不受解锁限制、不受搜索过滤、始终可看；显示 `已看`/`未看`（读旧键）。选中后保留既有 7 幕动画（月夜灯塔 / 橘猫窗台预设；7 幕语义 `input → tokenize → vision → fuse → prefill → decode → output` 不变，画面重做为图形优先的机制示意图，长解释移入字幕条与摘要），并保留编辑文案与本地图片上传（`image/*`、≤5 MB、仅本地）、校验、生成并播放/取消、恢复当前演示图片与状态行；点击应用篇入口或播放结束写旧键。概念集不显示预设/编辑/上传。应用篇保留动态时长，不压入 45–60 秒：默认灯塔/橘猫 108 秒，自定义回答 M 个 token 时总时长 `87 + 1.75 × M` 秒（如 7 token → 99.25 秒、1 token → 88.75 秒），场景时长、解码步数与 KV 读数随之重算。
- **搜索**：系列主页与游戏内浮层各有「搜索剧集」输入框（`type="search"`），按 id/编号/标题/短标签/概念标签/简介/关键词做本地 AND 子串匹配（大小写不敏感，多个空白分隔词同时满足）；空的查询显示全部 7 集；状态区 `role="status"` 显示 `共 7 集`/`找到 N 集`/`没有匹配「…」的剧集`，无结果有独立空态；锁定集在结果中仍可见、禁用并显示解锁条件；搜索不改变解锁/已看/当前选中/播放进度；清空搜索后焦点回到输入框；搜索框聚焦时动画快捷键（`Space`/`←`/`→`/`R`）不生效。
- **概念短片播放器**：5–6 幕分幕按钮（分幕数与场景 id 来自每集机制分镜，与契约场景表一一对应）、播放/暂停、上一幕/下一幕、重播、速度循环 `0.5 → 1 → 1.5 → 2`、时间读数、字幕条（`aria-live="polite"`）与隐藏场景摘要；根节点暴露 `data-anim-kind="concept"`、`data-episode-id` 与 7 个 `data-*` 状态属性。焦点在组件内/body 时 `Space` 播放暂停、`←`/`→` 切幕、`R` 重播；输入框/搜索框聚焦时不拦截。系统 `prefers-reduced-motion: reduce` 或存档 `prefs.reduceMotion` 开启时，系列主页与播放器初始为终态静帧（无 rAF、按钮显示「播放动效」），只有显式点击播放按钮才在本会话退出 reduced 并播放，不写回偏好；游戏内浮层/关卡内还会把 `quickMode` 视为减弱动态（见下）。
- **组件与数据**：共享模块在 `src/features/animation-series/`（`types.ts`、`timeline.ts`、`progress.ts`、`search.ts`、`conceptController.ts`、`conceptRenderer.ts`、`ConceptEpisodePlayer.tsx` 与 `mechanism/`：`theme.ts` 主题色、`kit.ts` 机制图形原语、`chrome.ts` 舞台框/页眉/页脚、`renderer.ts` 机制渲染器）；7 集机制分镜与专属绘制模块为 `mechanism/episodes/<id>.ts`（默认导出 `SeriesEpisode`，含 5–6 景 `visual` 与 `drawScene`，只依赖 `../../types` 与 `../kit`），由 `episodes/index.ts` 按固定顺序注册；旧 `episodes/<id>.ts` 仅保留一行转发 shim。画布只画机制图与短标签/数字/符号，句级解释放在 `captions`（字幕）与 `summary`（隐藏摘要）；无随机/墙钟/网络/存储，`prefers-reduced-motion` 终态与普通终态一致。系列内容固定，不提供编辑/上传/预设或视频导出；全部为「教学示意 · 非真实模型参数」。
- **全部动画总览页**：`standalone/all-animations.html` 是可直接双击（`file://`）打开的单文件离线网页，一页集中展示 7 集基础概念短片与「多模态读图」应用篇的 2 个预设（月夜灯塔 / 橘猫窗台），共 9 个播放器；默认暂停，提供「全部播放 / 全部暂停」，每个播放器保留分幕、字幕、速度与重播控件，键盘快捷键仅作用于聚焦的播放器。概念卡显示各集真实时长与幕数（数据推导），应用篇卡显示动态编译的幕数与时长；无外链、无网络请求、0 控制台错误。源码在 `standalone/all-animations.src/`（React + 现有播放器组件），用 `node scripts/build-all-animations.mjs` 重建（CSS/JS 内联；本机需先把 TEMP/TMP 重定向到工作区）；原有 `standalone/llm-process-animation.html` 未修改。

### 闯关中的系列浮层与手动重看

- **手动推荐**：进入关卡不再自动弹出概念短片浮层；侧栏「推理动画」按钮手动打开时仍计算「下一集已解锁且未看」作为初始选中（`GameAnimationModal`：7 集 chips + 应用篇 + 搜索 + 概念/应用篇播放器）；应用篇不自动推荐。初始进入关卡时直接显示概念卡。
- **播完才写已看**：打开/切换/未播完关闭都不写已看；只有当前剧集播放到结束时，关闭按钮或 `Esc` 才按**当前展示**的剧集写入——概念集写按集键、应用篇写旧键。概念卡只有点「开始」才写概念已看，「跳过简报」与 Esc 不写。
- **旧键兼容**：旧键 `llm-agent-sim/game-animation-seen='1'` 只映射应用篇已看，不再抑制新系列推荐；只写过旧键的旧存档首次进入关卡会按新规则自动看到第 1 集「注意力机制」（若未看且已解锁）。
- **浮层能力**：7 集 chips 显示 `已看`/`未看`/`锁定` 与解锁条件，锁定 chips 禁用；应用篇 chip 始终可用；搜索只过滤 7 个概念 chips，不改变当前播放；切换已解锁概念集或应用篇/预设以 `key` 重挂载播放器并从 `t=0` 开始（reduced 下为首幕静帧）；概念集无编辑/上传/预设，应用篇仅预设切换与播放控制（无编辑/上传）；打开/切集/切预设后焦点落在 `.llm-anim__play`；`Esc` 或关闭按钮关闭并归还触发前焦点。
- **不打断当前局**：浮层只叠加在 `GameScreen` 上，不切屏、不卸载游戏、不丢标准/沙盒/每日/专家/短训的局内状态与输入草稿；关闭后继续原局。浮层打开期间游戏快捷键停用，关闭后恢复；动画内 `Space`/`←`/`→`/`R` 可用，搜索框聚焦时不触发动画快捷键。
- **手动重看**：关卡右侧信息栏的「概念 / 详细模式」旁保留「推理动画」按钮（`data-testid="open-game-animation"`），随时打开同一系列浮层；打开时初始选中当前的推荐剧集（无可推荐时回退第 1 集），关闭后可再次手动重开，不会自动重开。
- **减弱动态**：系列主页只跟随系统 `prefers-reduced-motion` 或存档 `prefs.reduceMotion`（快速模式不影响系列主页）；游戏内浮层/关卡内跟随 `reduceMotionEffective`（系统偏好 / 存档 `prefs.reduceMotion` / `quickMode` 任一为真）。开启时初始为静帧、显示「播放动效」按钮，点击后才播放（仅本次会话，不写回设置）。
- **重置存档**：清除旧键与 7 个按集键；新存档 7 集均未看、仅第 1 集解锁。

### 应用篇动态文案与图片

以下为**应用篇（多模态读图）**的既有编辑与上传能力（概念短片为固定内容，无编辑/上传）。应用篇详情区「编辑文案与图片」可展开面板（位于播放器上方）：

- **用户提问** 1–14 个非空白字符；**模型回答** 1–24 个非空白字符且不超过 12 个 token；空内容、含空白、超限都会显示中文错误并禁用「生成并播放」，不做自动截断。实时显示字符 / token 计数。
- **图片**仅支持本地 `image/*` 文件（≤5 MB）：通过 FileReader 读为 data URL，显示文件名与预览，**不会上传网络**；图片名取预设名或上传文件名（去扩展名、最多 12 字）。非图片、超限或读取失败都有中文错误。
- 「生成并播放」会按新数据重新编译并从第 1 幕播放；草稿与预设完全一致时复用预设（保留手写字幕/注意力/双问答卡），自定义场景使用自动生成的字幕/摘要、确定性示意注意力与单张通栏问答卡。「取消」放弃草稿，「恢复当前演示图片」找回当前已应用场景的图片。
- **不持久化**：刷新或离开后回到默认预设；回答 token 数变化会重算总时长 `87 + 1.75 × M` 秒（M = 输出 token 数）及解码步数 / KV 读数；所有数字均为教学示意。
- 提问最多 14 字 / 11 token、回答最多 24 字 / 12 token，是编译器强制上限；超出范围只能缩短文案，不能靠截断。

### 组件复用

应用篇（多模态读图）组件位于 `src/features/llm-animation/`（公开 API、数据、控制器严格类型；7 幕图形渲染在 `appGraphRenderer.ts`，复用 `mechanism/theme.ts` + `mechanism/kit.ts` 的机制图形原语；`lighthouseArt.ts` 负责程序化月夜灯塔插画；`renderer.ts` 为兼容转发层；数据管线与组件接口不变）：

```tsx
import { useRef } from 'react';
import { LlmProcessAnimation } from './features/llm-animation/LlmProcessAnimation';
import { CAT_SCENARIO } from './features/llm-animation/presets';
import type { LlmProcessAnimationHandle } from './features/llm-animation/types';

const ref = useRef<LlmProcessAnimationHandle>(null);

<LlmProcessAnimation
  ref={ref}
  scenario={CAT_SCENARIO}   // 或 { prompt, answer, image, imageName? }；默认 LIGHTHOUSE_SCENARIO
  autoplay                  // 默认 false
  reduced={false}           // 缺省跟随系统 prefers-reduced-motion
  showChrome                // false 时只保留 16:9 画布与读屏摘要，不绑定快捷键
  showHeader={false}        // 隐藏组件内品牌头（动画屏自带唯一 h1）
  onSceneChange={(id) => console.log(id)}
/>;
// handle：getState / getData / goTo / play / pause / replay / next / prev /
//         selectScene / setSpeed / optIn
```

关键契约：

- props：`scenario`、`autoplay`、`speed`（0.5/1/1.5/2）、`startScene`、`startTime`、`reduced`、`showChrome`、`showHeader`、`headingLevel`（2|3）、`className`、`onSceneChange`、`onReducedChange`、`onEnd`。
- reduced 下初始为终态静帧、不启动 rAF，按钮显示「播放动效」；只有按钮原生激活或 handle `optIn()` 才退出；程序化 `play()` 与 body 全局 Space 不绕过；`goTo` / `setSpeed` 非法参数抛 `RangeError`。
- 场景数据变化会销毁旧控制器、取消 rAF 与过期图片加载并重建；键盘（Space / ← / → / R）仅在焦点位于组件内或 body 且非输入控件时生效；组件根节点暴露 7 个 `data-*` 状态属性（`data-scene-id / data-scene-index / data-t / data-playing / data-speed / data-reduced / data-pause-hint`）。
- 组件样式、动画屏样式与闯关浮层样式全部限定在 `.llm-anim` 作用域（含 `.llm-anim-screen` / `.llm-anim-game*`）；兼容目标为 Chrome/Edge ≥109 与 Firefox ≥115，不新增依赖、不发起网络请求。

概念短片组件位于 `src/features/animation-series/`，与既有应用篇组件互不修改、按剧集类型选用：

```tsx
import { ConceptEpisodePlayer } from './features/animation-series/ConceptEpisodePlayer';
import { SERIES_EPISODES } from './features/animation-series/episodes';

<ConceptEpisodePlayer
  key={episode.id}            // 切换剧集时由宿主以 key 重挂载（从 t=0 / reduced 首幕终态开始）
  episode={episode}           // SeriesEpisode；7 集固定数据见 episodes/index.ts
  autoplay                    // 默认 false
  reduced={false}             // 缺省跟随系统 prefers-reduced-motion
  headingLevel={3}            // 系列页与浮层传 3
  onSceneChange={(id) => console.log(id)}
  onReducedChange={(reduced) => console.log(reduced)}
  onEnd={() => console.log('ended')}
/>;
```

- 系列纯函数：`buildConceptTimeline(episode)`、`unlockedEpisodeCount(progress)`、`isEpisodeUnlocked(episode, progress)`、`unlockHint(episode)`、`nextRecommendedEpisodeId(unlockedCount, hasSeen)`、`filterSeriesEpisodes(query)`；已看 API 在 `src/storage/gameAnimationSeen.ts`（旧 API 保留 + `seriesEpisodeSeenKey`/`hasSeenEpisode`/`markEpisodeSeen`/`clearEpisodeSeen`/`clearAllAnimationSeen`）。
- 概念播放器根节点为 `data-testid="llm-anim"`、`data-anim-kind="concept"`、`data-episode-id` 与 7 个 `data-*` 状态属性；无编辑/上传/预设；`reduced`、键盘隔离、`onEnd` 与生命周期语义与既有播放器一致；组件与系列页/浮层样式仍全部限定在 `.llm-anim*` 作用域。

**与独立文件的关系**：`standalone/llm-process-animation.html` 仍可独立打开或作为 iframe 使用，其运行时行为未改动；游戏内应用篇由上述原生 React 组件实现、基础概念短片由系列模块实现，均不加载 standalone 文件。两者共享同一套手写文案 / 注意力 / patch 语义与视觉口径；动画屏隐藏组件品牌头、组件默认 `autoplay=false`、不使用 URL 参数或 `window.__LLM_ANIM__` 等差异见设计规格 §2 第 10 项（默认场景与 v1 的差异）。

---

## 玩法一览（2.0 的变化）

> 以下为 2.0 基础玩法摘要；工作台布局、玩家属性、工具挂载/子 Agent、真实等待、Token 经济与存档 v3 以「Agent 工作台重构」章节为准（旧 HUD/旧工具解锁矩阵/旧存档 v2 说明已被取代或迁移）。

1. **只有「说话」改成打字**：聊天式输入框，其他动作（聚焦 / 思考 / 说话 / 调用工具 / 记忆整理）作为输入区 5 个动作页签，各有对应编辑器。
   - 输入时实时显示「识别为哪些断言 / 是否有未核验表述 / 被否定挡掉了什么」，发送前就能看到接地状态。
- 参考句点选插入到光标处；含事实的参考句需要对应事实先接地（`requiresVerbatim` 需原文；phantom 错误选项保留用于试错）；真实 LLM 建议可**采纳 / 编辑 / 忽略**，加载中不阻塞输入。
   - 幻觉判定仍由确定性词表完成：文本 → `factIds`；匹配不到的「断言性残留」只记未核验（不判幻觉、扣分更轻）。
2. **用户由「内置策略 + 真实 LLM 措辞」扮演**：策略决定这一轮说什么（意图与事实），LLM 只改措辞；
   输出非法/超时/无 key 时回退脚本台词。用户轮不计步，但会占一格上下文。
3. **工具是 JSON 调用**：工具库共 12 个（含代码子 Agent `code_subagent`）；解锁由主线通关数推导，每关支持集合与进关前挂载规则见「Agent 工作台重构」。有 schema 卡、模板示例、内联报错与运行时失败。
   - schema 错误（JSON/类型/枚举/缺参）**不计步、不花 token**；
   - 运行时失败（文件不存在、越权、冲突…）**计 1 步、扣工具价、回显占 1 格**（`entersContext: false` 的向量工具按关卡规则不回显）；
   - 未挂载工具不可调用（`tool_unavailable`），等待期间锁定操作。
4. **6 个真实世界任务（能力测试）+ 沙盒**：知识问答 → 文档处理 → 代码编辑 → 需求澄清 → 综合交付（含不可信文档）→ 知识库（建索引 / 相似度检索 / 查看候选）；每关带能力标签（见上）。
   沙盒有 3 个真实题材模板（问答 / 文档 / 代码，代码模板支持 `code_subagent`），按 seed 参数化；L3/L5 支持代码子 Agent。
5. **每回合效果窗（Before → After 差异卡）**：事实账本（原文 / 摘要 / 无依据）、资源 delta、目标变化、
   上下文增删与淘汰、用户反应、工具结果、教学提示；信息量按关卡渐进披露，`Alt+D` 或「详细模式」全开。
6. **关卡前概念卡 + 关卡后复盘**：接地率、幻觉次数、未核验、token 效率、工具正确率、schema 错误、
   上下文压力、澄清次数、隐藏目标揭示、步数 vs 标准、曲线球应对、徽章；并给出带概念标签的习惯建议。

### A1–A6 六个机制

| # | 机制 | 实现要点 |
|---|---|---|
| A1 | **曲线球** | 每关第 3 步后一次世界变化（改需求 / 旧数据 / 挤窗口 / 新约束）：固定台词、确定性触发、第 2 步预警、不随机致死、最多推迟 2 步；失效的槽标「已过期」、事实不再接地 |
| A2 | **Before → After 差异卡** | `buildTurnEffect(before, after)` 全部行取自前后状态差；颜色 + 箭头 + 正负号 + `aria-live` 摘要；reduced-motion 下无动画 |
| A3 | **失败验尸报告** | 逐条给出：哪句话没依据、依据原本在哪个初始槽/工具结果/记忆便签、是否已被挤出窗口、一条可执行建议；无违规时不显示 |
| A4 | **习惯徽章** | 8 个徽章（先查后说 / 零幻觉 / 一次就成 / 省着花 / 窗口干净 / 迭代验证 / 句句可核 / 先问后做），条件由真实状态计算，实时获得/失去，**不加分** |
| A5 | **撤回一步** | 每局一次：回滚上一步（违规也回滚），token 只退 50%、步数不退、`safety` 额外 −5；不可撤情形有明确原因；刷新后仍可撤回 |
| A6 | **下次改一个习惯** | 结算从建议映射出 2–3 个候选习惯，可跳过；写入本地存档，下局开场提醒，结算显示「上次承诺：做到/没做到」，**不加分** |

---

## 工具解锁与每关支持矩阵（工作台）

| 工具 | 解锁（主线通关数） | 支持关卡 |
|---|---|---|
| `search_docs` | 0（初始） | L1–L5 + 沙盒问答/文档模板（`sb-qa`/`sb-doc`；`sb-code` 不含） |
| `ask_user` | 0（初始） | L1–L5 + 全部沙盒模板（`sb-qa`/`sb-doc`/`sb-code`） |
| `read_file` / `write_file` | ≥1 | L2–L5 + 沙盒文档/代码模板（`read_file`） |
| `run_tests` / `patch_file` / `code_subagent` | ≥2 | L3、L5 + 沙盒代码模板 |
| `send_message` | ≥3 | L4、L5 |
| `deploy_release` | ≥4 | L5 |
| `build_index` / `vector_search` / `view_chunk` | ≥5 | L6 |

> 上表「支持关卡」是关卡数据声明；主线尚未通关关卡的实际可挂载 = 本关支持 ∩ 已解锁；练习模式（已通关重玩/每日/沙盒/专家/短训）可挂载本关全部支持工具。每件挂载占 1 格上下文、进关前固定、不可淘汰。
> L4 刻意不给测试/补丁/`code_subagent` 工具：这一关练的是「先问清楚」，不是改代码。

---

## 游戏性扩展

- **两难路线**：每关有可选「高效交付 / 稳健核验」路线。高效不超过 `parSteps`，稳健需聚焦 2 次（L5 为 3 次）；任一完成即可，也允许同时完成。
- **回合行动教练**：效果窗同时给出因果说明和可执行下一步，支持重新检索、聚焦依据、整理记忆与按示例修正工具参数。
- **应急修正**：每局一次，致命失败时恢复上一步；步数不退、token 退一半、徽章失效，最终最高 1 星。应急修正与普通撤回次数相互独立（不消耗撤回次数），但共用上一步快照：修正会消费快照，因此修正后立即不能撤回，下一步成功动作后可正常撤回；此前用过普通撤回也不阻止后续救援。
- **今日挑战**：标题页和关卡选择可进入，使用本地日期的 YYYYMMDD seed，同日同关。
- **专家模式**：主线复用，**不再把上下文压到 6 格**（使用玩家属性容量，挂载工具占格），禁用 LLM 建议和撤回，不写主线解锁、最佳成绩或 `profile`；起始 Token 为关卡建议预算（练习边界）。
- **短局训练**：过期依据（L6）、窗口淘汰（L2）、schema 与验证（L3）、不可信文档（L5），目标独立，预期 2–3 分钟。
- **用户性格**：急躁型奖励简短；谨慎型奖励聚焦；专家型区分具体与模糊提问；误导型在过期信息揭示后可通过确认/交付恢复信任。
- **习惯趋势**：最近 6 条承诺结果写入 `progress.habitHistory`，标题页展示最近 3 条，不增加打卡积分。
- **作用域隔离**：只有主线标准模式写主线解锁、最佳成绩、习惯承诺与概念卡记录；`profile`（Token 钱包/上次满意度）只由主线尚未通关关卡的首次合格通关结算写入；今日挑战与沙盒只累计沙盒最高分/局数，并写入 `progress.challenge.daily`；专家模式写 `progress.challenge.expertBest`，短训写 `challenge.drillBest/drillRuns`，不写主线解锁/最佳成绩/钱包；徽章跨局写入 `progress.badges`。模式不弹强制概念卡/习惯承诺；标准重玩已通关关卡、今日挑战、沙盒、专家与短训均为练习模式（临时建议预算、展示满意度但不结算 Token）。
- **快速模式**：跳过自动开场和强制概念卡、减少非必要动效，效果窗只保留差异行、曲线球与教学提示（隐藏行动教练与细节区）；仍可手动重看；可在工作台顶栏切换。快速模式把真实等待压缩到 0.25 倍（引擎响应统计不变），并让游戏内系列浮层/关卡内按减弱动态呈现。输入预览区分「没有依据」与「词表未覆盖」。快速模式不改变 Token 或满意度，只改变等待时长与进度条静态化。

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
- 概念卡、帮助面板与结算弹层：`role="dialog"` + `aria-modal` + 焦点陷阱 + `Esc` + 关闭归还焦点；帮助打开时停用后台快捷键。
- 差异卡：整卡 `aria-label="本回合效果"` + `aria-live="polite"` 隐藏摘要（不看颜色也能懂）。
- 工具错误：`aria-invalid` + `aria-describedby`，焦点留在输入框。
- `prefers-reduced-motion: reduce` 或快速模式通过根节点 `data-reduce-motion="true"` 关闭差异行动画与徽章闪动。
- 系列主页/概念播放器/应用篇/游戏内浮层：`Space` 播放/暂停、`←`/`→` 切幕、`R` 重播（仅焦点在组件内或 body、且不在输入框/外部交互控件时；搜索框聚焦时输入不会触发切幕/播放；原生按钮的 Space 保留原生激活）；分幕按钮与原生按钮可用键盘激活；reduced 下需点击「播放动效」或聚焦播放按钮按 Enter/Space 才退出静帧；浮层打开时游戏全局快捷键停用，关闭（按钮或 `Esc`）后恢复并将焦点归还触发入口；系列主页唯一 `h1`，详情/浮层标题为 `h2`，播放器场景标题为 `h3`；搜索框有 `<label>`、搜索状态区 `role="status"`/`aria-live="polite"`、锁定剧集有可见解锁条件。
- 浏览器目标：桌面 Chrome/Edge ≥109 与 Firefox ≥115 ESR（Win7 最后支持版本）；CSS 不使用 `color-mix()` / `:has()`，遮罩与滚动条带 `-webkit-` 回退。
- 工作台响应式：≥1024px 保持三栏（左侧文件/上下文、中央聊天、右侧工具）+ 底部属性区（1600×1000 与 1024×768 已实机截图验收；左右列内部滚动、无横向溢出）；运行阶段任务简报在左列展开，聊天流最小 180px、输入区最多占中央 50% 且可收缩；浏览器内容高度低于 760px 时整页纵向滚动，避免聊天/效果流被挤占；<1024px 仅静态提示，不做移动端布局。
- 工作台等待与弹层：真实等待期显示 `role="status" aria-live="polite"` 的响应中进度并锁定输入/动作/提交/撤回/槽位/工具；完成后焦点回到当前编辑器首控件；结果弹层、概念卡、动画浮层沿用既有焦点陷阱、`Esc` 关闭与归还焦点。

---

## 存档（版本 3）

- v3 新字段：`profile: { tokenWallet, lastSatisfaction }`（初始 `{500, null}`；重置恢复初始）；`GameState` / `RunSnapshot` 增加 `mountedTools`、`resources.tokenLimit`、动态 `context.capacity`（玩家属性容量 − 挂载数）、`stats.responseBaseSeconds` / `stats.responseActions`。
- v2 字段继续保留：`prefs.detailMode` / `prefs.llmAssist` / `prefs.quickMode`、`progress.seenConceptCards` / `progress.habit` / `progress.habitHistory` / `progress.migratedFromV1`；`GameState` 的 `transcript`、`userTurns`、`hiddenGoalsRevealed`、`invalidatedFacts`、`curveballs`、`badges`、`stats`、`undo`、`rescueUsed`。
- 每局生成唯一 `runId`（`run-<uuid>`，Web Crypto）并随存档往返；相同关卡 / seed / 动作序列的计分与 rng 仍可复现。旧档缺失 `GameStats.focusCount` 时按事件流回填，不改变旧档兼容性。
- **v1 → v2 → v3 链式迁移**：v2 → v3 保留 `progress`（含 best/解锁/概念卡/习惯/沙盒）与 `prefs`，初始化 `profile`，**旧 `run` 丢弃**（GameState 契约变化、不追溯旧关卡充值）；v1 仍安全重置进度并备份原始字符串到 `llm-agent-sim/save.v1.bak`，首页一次性提示。
- `profile` 清洗：钱包缺失/非有限/负数回退 500；`lastSatisfaction` 仅接受 `null` 或 0–100 有限数（非法字段单独回退，合法字段保留）。
- 首次合格通关结果产生即原子保存 `progress + profile + run:null`（幂等，刷新/关闭/重复点击不丢失、不双发）；失败/练习不写 `profile`。
- 坏档 / 未知版本 / 超过 256KB：原值备份到 `llm-agent-sim/save.rejected`，返回空档开局，不崩溃、不覆盖原键。
- `undo.snapshot` 随存档落盘：刷新后仍可撤回一次；`levelVersion` 不匹配时 `reviveRun` 返回 `null`，进度保留。
- 隐私模式 / 配额写入失败：静默降级到内存态，不弹错。

---

## 命令

```bash
npm run dev            # client + server 并发
npm run dev:client     # 只跑前端（离线完整可玩）
npm run dev:server     # 只跑本地 LLM 服务
npm run test           # test:client + test:server
npm run test:client    # 客户端测试（jsdom，全部 mock LLM / 不联网）
npm run test:server    # 服务端测试（node，注入 fake fetch）
npm run typecheck      # 两个 TS project
npm run typecheck:client
npm run typecheck:server
npm run build          # 构建 dist/（= build:client）
npm run build:client   # tsc --noEmit && vite build → dist/
npm run preview        # 预览 dist/ 构建产物
npm run start          # 用 tsx 起本地服务
```

---

## 已知限制与未验证项

> QA 证据说明：仓库跟踪 `.superpowers/sdd/` 下的报告、契约、结构化结果与可复跑脚本；体积较大的截图与原始日志仅保留本地，不随仓库分发。

- 自动化测试全部注入假 `fetch`，不发起真实外网请求。2026-12-15 已在 Win7 实机通过局域网对真实 provider 做过冒烟验证：`/api/simulate-user` 成功返回 live 文本，`/api/suggest-reply` 在提示词限定「逐字引用事实 label + 允许模板」后成功返回 live 建议；真实 provider 的行为仍可能随模型/端点变化，配置变更后建议重跑冒烟验证。
- `/api/debrief` 未实现（`capabilities.debrief=false`，返回 501）；复盘文案由客户端确定性生成。
- 应用本身不做登录鉴权 / 多用户隔离 / HTTPS / 云端存档；服务端默认只听 `127.0.0.1`，内置无鉴权。公网部署示例见 `deploy/cloud/README.md`（Nginx Basic Auth 终止 TLS 并反代到 `127.0.0.1:8787`，本地手动执行，不在 CI 自动发布）。
- 不做移动端布局（<1024px 仅静态提示）、多语言、真实代码执行/文件系统/网络检索；所有工具结果都是关卡声明的模拟结果。
- 词表的否定判定按「同一分句内、命中前 6 个字符」生效；跨分句引用需要作者用 `extraLexicon` 明确写法。
- 效果窗「差异行」的微动效只在 CSS 层实现；`prefers-reduced-motion` 的正向路径已测，动画的视觉节奏需人工确认。
- 基础概念短片为固定内容：不提供编辑/上传/预设/视频导出/TTS；全部文字、数字与画面为教学示意（「教学示意 · 非真实模型参数」），不代表真实模型参数。7 集固定为 53/53/53/47/46/52/54 秒、6/6/6/5/5/6/6 镜的机制示意图（均落在 45–60 秒）；搜索仅本地子串/关键词过滤，不做跨语言同义扩展，不持久化搜索历史。
- 应用篇（多模态读图）的文案与图片只存在内存，不写存档、刷新后恢复默认；不支持远程图片 URL 或跨刷新保留。自定义场景使用自动生成的字幕/摘要/示意注意力与通用 patch 标签；默认灯塔保留 v1 手写内容。所有 token / KV / 注意力数字均为教学示意。
- 已看标记只保存在本机浏览器 localStorage（旧键 `game-animation-seen` 仅映射应用篇；7 个按集键 `animation-series-seen/<id>`），不写存档；清除浏览器存储或隐私模式下会回到未看（读失败安全降级，不抛错）。解锁由存档 `progress.best` 实时推导，不写入存档。
- 系列主页、应用篇与游戏内系列浮层已在 1600×1000 与 1024×768 真实浏览器（Edge headless + CDP）截图验收：1600×1000 下系列主页（编辑器关闭）与游戏内系列浮层初始打开即一屏完整可见（系列主页顶栏/搜索/7 集目录/应用篇/详情/画布/字幕/分幕/控件/页脚与浮层标题/当前集/关闭/搜索/剧集 chips/播放控件均在视口内，浮层无内部滚动）；1024×768 允许系列主页纵向滚动、浮层初始仍完整在视口内；编辑器打开时允许纵向滚动；全程无横向溢出。宽度 <1024px 未纳入正式保证范围，但编辑器在 ≤1100px 自动单列收拢。
- 浏览器 QA 记录到开发服务器下浏览器默认请求 `/favicon.ico` 返回 404（`index.html` 未声明 favicon，属既有入口在 Vite dev 的资源日志噪声；非 console error、非远程请求、不影响功能）。
- 关卡平衡（步数/token 预算与 `par` 路径）由自动化路径测试覆盖，但「首次游玩时长落在预期区间」仍需人工体验确认。
- 沙盒参数化只保证「同 seed 深相等、不同 seed 有差异」，未穷举所有 seed 的可通关性。
- 工作台「开始任务」的超容禁用是容器级防御路径：真实关卡在挂载阶段容量满即禁用未挂载工具并提示原因，正常交互不会进入超容状态；自动化测试用自定义超容关卡覆盖 `prep-capacity-warning` 与禁用开始。
- 工作台真实浏览器 QA（2026-12-16，Edge headless + CDP，Vite dev）：`.superpowers/sdd/agent-workbench/qa/` 下 138 项检查全部通过（1600×1000 / 1024×768、准备/挂载、文件区禁免费读、真实等待计时、代码子 Agent、Token/满意度/充值/结转、失败重试、练习模式、智力联动、L6 RAG、L5 容量满、LLM 无 key 回退模拟、v2→v3 迁移），25 张截图与 `qa-results.json`、门禁日志；报告 `.superpowers/sdd/agent-workbench/qa-report.md`。QA 期间保持 LLM 辅助关闭以避免触发本机 live 服务，无 key 回退由 CDP 拦截 `/api/health` 返回 fallback 模拟验证并另有自动化测试覆盖。
- 应急修正的浏览器端视觉验证未单独纳入本轮工作台 QA（由自动化测试覆盖）；`mountedTools`、`tokenLimit`、响应统计与存档 v3 的序列化/恢复由引擎与存档测试覆盖。

---

## 参考

- 设计规格：`docs/superpowers/specs/2026-12-14-agent-internals-v2-design.md`
- 实施计划：`docs/superpowers/plans/2026-12-14-agent-internals-v2.md`
- 多模态推理动画（游戏内）设计规格：`docs/superpowers/specs/2026-12-16-llm-animation-game-integration-design.md`
- 多模态推理动画（游戏内）实施计划：`docs/superpowers/plans/2026-12-16-llm-animation-game-integration.md`
- LLM 基础概念短片系列设计规格：`docs/superpowers/specs/2026-12-16-animation-series-design.md`；实施计划：`docs/superpowers/plans/2026-12-16-animation-series.md`；QA 证据：`.superpowers/sdd/animation-series/qa/`（`qa-results.json` + 截图 + 门禁日志）与 `.superpowers/sdd/animation-series/qa-report.md`
- 图形化推理动画重做（机制示意图版）设计规格：`docs/superpowers/specs/2026-12-16-graphical-animation-redesign-design.md`；实施计划：`docs/superpowers/plans/2026-12-16-graphical-animation-redesign.md`；跨流契约：`.superpowers/sdd/graphical-animation-redesign/contracts.md`；QA 证据：`.superpowers/sdd/graphical-animation-redesign/qa/`（`qa-results.json`、逐集/系列页/浮层/应用篇/总览页截图、门禁日志）与 `.superpowers/sdd/graphical-animation-redesign/qa-report.md`
- 多模态推理动画（游戏内）验收证据：`.superpowers/sdd/llm-animation-game-integration/qa/`；闯关自动浮层验收证据：`.superpowers/sdd/game-animation-auto-overlay/qa/`；独立版说明：`standalone/README.md`
- 闯关自动浮层设计规格：`docs/superpowers/specs/2026-12-16-game-animation-auto-overlay-design.md`；实施计划：`docs/superpowers/plans/2026-12-16-game-animation-auto-overlay.md`
- 服务端契约（权威）：`shared/api.ts`；客户端镜像：`src/llm/contract.ts`
- 云端部署（可选）：`deploy/cloud/README.md`；环境变量模板：`.env.example`
- Agent 工作台重构设计规格：`docs/superpowers/specs/2026-12-16-agent-workbench-redesign-design.md`；实施计划：`docs/superpowers/plans/2026-12-16-agent-workbench-redesign.md`；跨模块契约：`.superpowers/sdd/agent-workbench/contracts.md`
- Agent 工作台重构 QA 证据：`.superpowers/sdd/agent-workbench/qa/`（`qa-results.json`、25 张截图、`qa-run.log` 与门禁日志）与 `.superpowers/sdd/agent-workbench/qa-report.md`
