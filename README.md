# 《Agent 内部 2.0》

> **你扮演 LLM，真实 LLM 扮演你的用户。**
> 在 8 格会被挤掉的上下文窗口里看资料、用 JSON 调工具、打字回话；每一回合都有「之前 → 之后」的效果窗，
> 交卷后有复盘与使用习惯建议。

一款浏览器教学游戏：把「一次模型调用」做成有代价的资源调度（注意力 / token / 步数 / 上下文），
同时用**确定性规则**保证幻觉判定、计分与复盘可复现。真实 LLM 只负责「怎么说得像人」和「帮你起草」，
**永远不参与计分**；没有 key、超时、限流、断网时游戏仍完整可玩。

- 存档前缀：`llm-agent-sim`（存档版本 2）
- 英文装饰副标题：`AGENT INTERNALS`
- 技术栈：Vite 6（6.4.6）· React 18 · TypeScript 5.7 strict ×2 project · 原生 CSS · Vitest 4（4.1.12，jsdom / node 双配置）· Zod 4 · tsx 4（本地服务运行）· Node ≥20.6
- 客户端零 UI / 状态 / 动画库；LLM key 只存在于本地服务端进程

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
- 超时/重试预算：`.env.example` 按 reasoning 模型设为 `LLM_TIMEOUT_MS=60000`、`LLM_MAX_RETRIES=0`（代码默认 12000ms / 1 次）；服务端最坏耗时 = `LLM_TIMEOUT_MS × (1 + LLM_MAX_RETRIES) + 250ms × LLM_MAX_RETRIES`。客户端默认 65s 超时；超时/断网不自动重试业务 POST（仅显式 5xx 且配置了重试时重试），客户端断开时服务端会取消上游请求；服务端默认并发上限 8。
- 限流：默认 `RATE_LIMIT_MAX=40 / 60s`，按真实客户端 IP 与 `sessionId` 分池计数；超限返回 HTTP 200 + `ok:false` + `code:"rate_limited"` 与 `Retry-After`，客户端照常回退。反代场景只信任 loopback 与 `TRUSTED_PROXIES`（IP/CIDR）传来的转发头，`X-Forwarded-For` 从右向左跳过受信代理取真实客户端，伪造的左侧条目不生效。
- 入口保护：浏览器 POST 做同源校验（`Sec-Fetch-Site` 非 `same-origin`，或 `Origin` 与 `Host`/协议不匹配 → 403；无 `Origin`/`Sec-Fetch-Site` 的 CLI 不受拦截）；`Content-Type` 非 `application/json` 返回 415，请求体超过 32KB 返回 413，JSON 非法或参数校验失败返回 400。这些 4xx 不消耗 LLM 调用。

### 无 key / 断网时的回退

| 情形 | 行为 |
|---|---|
| `.env` 里无 key（`mode: fallback`） | 客户端**不发**业务请求，直接用确定性脚本台词与本地候选建议 |
| 服务端超时 / 5xx / 限流 / 输出非法 | 服务端返回 HTTP 200 + `ok:false` + `code`（`timeout` / `upstream_error` / `rate_limited` / `invalid_output`），客户端照常使用回退文案 |
| 服务端完全不可达 | 客户端连接失败或超时（默认 65s）后使用本地 `plan.fallbackText` 与本地建议，不自动重试业务 POST |
| 玩家关掉「LLM 辅助」 | 纯离线：不创建任何业务请求 |

以上四种情形下，**关卡数据、计分、星级、徽章、复盘完全一致**（客户端测试用同一动作序列断言两种模式的 `evaluate` 深相等）。

---

## 玩法一览（2.0 的变化）

1. **只有「说话」改成打字**：聊天式输入框，其他动作（聚焦 / 思考 / 记忆整理 / 工具）保留按钮。
   - 输入时实时显示「识别为哪些断言 / 是否有未核验表述 / 被否定挡掉了什么」，发送前就能看到接地状态。
   - 参考句点选插入到光标处；真实 LLM 建议可**采纳 / 编辑 / 忽略**，加载中不阻塞输入。
   - 幻觉判定仍由确定性词表完成：文本 → `factIds`；匹配不到的「断言性残留」只记未核验（不判幻觉、扣分更轻）。
2. **用户由「内置策略 + 真实 LLM 措辞」扮演**：策略决定这一轮说什么（意图与事实），LLM 只改措辞；
   输出非法/超时/无 key 时回退脚本台词。用户轮不计步，但会占一格上下文。
3. **工具是 JSON 调用**：按关卡解锁 11 个工具（L1 2 个 → L5 8 个；L6 另有 3 个 RAG 工具：建索引 / 向量检索 / 查看候选），有 schema 卡、模板示例、内联报错与运行时失败。
   - schema 错误（JSON/类型/枚举/缺参）**不计步、不花 token**；
   - 运行时失败（文件不存在、越权、冲突…）**计 1 步、扣工具价、回显占 1 格**。
4. **6 个真实世界任务 + 沙盒**：知识问答 → 文档处理 → 代码编辑 → 需求澄清 → 综合交付（含不可信文档）→ 知识库（建索引 / 相似度检索 / 查看候选）；
   沙盒有 3 个真实题材模板（问答 / 文档 / 代码），按 seed 参数化。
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

## 工具解锁矩阵

| 工具 | L1 | L2 | L3 | L4 | L5 | 沙盒 |
|---|---|---|---|---|---|---|
| `search_docs` / `ask_user` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| `read_file` / `write_file` | | ✓ | ✓ | ✓ | ✓ | ✓ |
| `run_tests` / `patch_file` | | | ✓ | | ✓ | ✓ |
| `send_message` | | | | ✓ | ✓ | ✓ |
| `deploy_release` | | | | | ✓ | |

> L4 刻意不给测试/补丁工具：这一关练的是「先问清楚」，不是改代码。

---

## 游戏性扩展

- **两难路线**：每关有可选「高效交付 / 稳健核验」路线。高效不超过 `parSteps`，稳健需聚焦 2 次（L5 为 3 次）；任一完成即可，也允许同时完成。
- **回合行动教练**：效果窗同时给出因果说明和可执行下一步，支持重新检索、聚焦依据、整理记忆与按示例修正工具参数。
- **应急修正**：每局一次，致命失败时恢复上一步；步数不退、token 退一半、徽章失效，最终最高 1 星。应急修正与普通撤回次数相互独立（不消耗撤回次数），但共用上一步快照：修正会消费快照，因此修正后立即不能撤回，下一步成功动作后可正常撤回；此前用过普通撤回也不阻止后续救援。
- **今日挑战**：标题页和关卡选择可进入，使用本地日期的 YYYYMMDD seed，同日同关。
- **专家模式**：主线复用，最多 6 格上下文，禁用 LLM 建议和撤回，不写主线解锁或最佳成绩。
- **短局训练**：过期依据（L6）、窗口淘汰（L2）、schema 与验证（L3）、不可信文档（L5），目标独立，预期 2–3 分钟。
- **用户性格**：急躁型奖励简短；谨慎型奖励聚焦；专家型区分具体与模糊提问；误导型在过期信息揭示后可通过确认/交付恢复信任。
- **习惯趋势**：最近 6 条承诺结果写入 `progress.habitHistory`，标题页展示最近 3 条，不增加打卡积分。
- **作用域隔离**：只有主线标准模式写主线解锁、最佳成绩、习惯承诺与概念卡记录；今日挑战与沙盒只累计沙盒最高分/局数；专家模式与短训不写分数进度，也不弹强制概念卡/习惯承诺。
- **快速模式**：跳过自动开场和强制概念卡、减少非必要动效，效果窗只保留差异行、曲线球与教学提示（隐藏行动教练与细节区）；仍可手动重看。输入预览区分「没有依据」与「词表未覆盖」。

## 键盘与无障碍

| 键 | 行为 |
|---|---|
| `1`–`5` | 选中动作卡（输入框聚焦时无效） |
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
- 浏览器目标：桌面 Chrome/Edge ≥109 与 Firefox ≥115 ESR（Win7 最后支持版本）；CSS 不使用 `color-mix()` / `:has()`，遮罩与滚动条带 `-webkit-` 回退。
- 支持 ≥1024px：1280px 三列 / 1024–1279px 两列（右列折到中列下方）；不做移动端布局。

---

## 存档（版本 2）

- v2 新字段：`prefs.detailMode` / `prefs.llmAssist`、`progress.seenConceptCards` / `progress.habit` / `progress.migratedFromV1`；
  `GameState` 增加 `transcript`、`userTurns`、`hiddenGoalsRevealed`、`invalidatedFacts`、`curveballs`、`badges`、`stats`、`undo`、`rescueUsed`；
  `prefs` 另有 `quickMode`，`progress` 另有 `habitHistory`（最近 6 条）。
- 每局生成唯一 `runId`（`run-<uuid>`，Web Crypto）并随存档往返；相同关卡 / seed / 动作序列的计分与 rng 仍可复现。旧档缺失 `GameStats.focusCount` 时按事件流回填，不改变旧档兼容性。
- **v1 → v2 迁移 = 安全重置进度**：原始字符串备份到 `llm-agent-sim/save.v1.bak`，`prefs` 规范化保留，进度重置并在首页一次性提示；旧 `run` 丢弃（关卡已重做）。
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

- 自动化测试全部注入假 `fetch`，不发起真实外网请求。2026-12-15 已在 Win7 实机通过局域网对真实 provider 做过冒烟验证：`/api/simulate-user` 成功返回 live 文本，`/api/suggest-reply` 在提示词限定「逐字引用事实 label + 允许模板」后成功返回 live 建议；真实 provider 的行为仍可能随模型/端点变化，配置变更后建议重跑冒烟验证。
- `/api/debrief` 未实现（`capabilities.debrief=false`，返回 501）；复盘文案由客户端确定性生成。
- 应用本身不做登录鉴权 / 多用户隔离 / HTTPS / 云端存档；服务端默认只听 `127.0.0.1`，内置无鉴权。公网部署示例见 `deploy/cloud/README.md`（Nginx Basic Auth 终止 TLS 并反代到 `127.0.0.1:8787`，本地手动执行，不在 CI 自动发布）。
- 不做移动端布局（<1024px 仅静态提示）、多语言、真实代码执行/文件系统/网络检索；所有工具结果都是关卡声明的模拟结果。
- 词表的否定判定按「同一分句内、命中前 6 个字符」生效；跨分句引用需要作者用 `extraLexicon` 明确写法。
- 效果窗「差异行」的微动效只在 CSS 层实现；`prefers-reduced-motion` 的正向路径已测，动画的视觉节奏需人工确认。
- 关卡平衡（步数/token 预算与 `par` 路径）由自动化路径测试覆盖，但「首次游玩时长落在预期区间」仍需人工体验确认。
- 沙盒参数化只保证「同 seed 深相等、不同 seed 有差异」，未穷举所有 seed 的可通关性。

---

## 参考

- 设计规格：`docs/superpowers/specs/2026-12-14-agent-internals-v2-design.md`
- 实施计划：`docs/superpowers/plans/2026-12-14-agent-internals-v2.md`
- 服务端契约（权威）：`shared/api.ts`；客户端镜像：`src/llm/contract.ts`
- 云端部署（可选）：`deploy/cloud/README.md`；环境变量模板：`.env.example`
