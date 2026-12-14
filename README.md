# 《Agent 内部 2.0》

> **你扮演 LLM，真实 LLM 扮演你的用户。**
> 在 8 格会被挤掉的上下文窗口里看资料、用 JSON 调工具、打字回话；每一回合都有「之前 → 之后」的效果窗，
> 交卷后有复盘与使用习惯建议。

一款浏览器教学游戏：把「一次模型调用」做成有代价的资源调度（注意力 / token / 步数 / 上下文），
同时用**确定性规则**保证幻觉判定、计分与复盘可复现。真实 LLM 只负责「怎么说得像人」和「帮你起草」，
**永远不参与计分**；没有 key、超时、限流、断网时游戏仍完整可玩。

- 存档前缀：`llm-agent-sim`（存档版本 2）
- 英文装饰副标题：`AGENT INTERNALS`
- 技术栈：Vite 5 · React 18 · TypeScript strict ×2 project · 原生 CSS · Vitest 2（jsdom / node 双配置）· Node ≥20.6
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

首次启动会播放约 23s 的第一人称开场（可跳过，标题页可「重看开场」）。首次自动播放会尊重系统/存档的 reduced-motion；手动「重看开场」则强制完整视频与分镜，不受 reduced-motion 降级影响。若 `public/intro/first-person.mp4` 存在，则使用该视频；文件缺失或加载失败时自动回退到内置 SVG 场景。当前仓库带的是 1920×1080 / 10s 的实拍风素材，CSS 会裁掉外圈水印；没有视频也能正常进游戏。

### 接入真实 LLM（可选）

```bash
cp .env.example .env      # Windows PowerShell: Copy-Item .env.example .env
# 在 .env 里填 LLM_API_KEY=...（默认 OpenAI 兼容 provider，默认 DeepSeek）
npm run dev
```

- 常用变量：`LLM_BASE_URL`、`LLM_API_KEY`、`LLM_MODEL`、`LLM_TIMEOUT_MS`、`LLM_MAX_RETRIES`、`RATE_LIMIT_MAX`（完整列表见 `.env.example`）。
- **不要**把 key 写进任何 `src/`、`index.html`、README 或提交记录；`.env` 已被 `.gitignore` 忽略。
- 服务端默认只监听 `127.0.0.1`，浏览器只访问同源 `/api/*`（开发期由 Vite 代理转发）。
- 健康检查 `GET /api/health` 返回 `llm.mode: live|fallback`，不返回 key、完整 URL 或堆栈。

### 无 key / 断网时的回退

| 情形 | 行为 |
|---|---|
| `.env` 里无 key（`mode: fallback`） | 客户端**不发**业务请求，直接用确定性脚本台词与本地候选建议 |
| 服务端超时 / 5xx / 限流 / 输出非法 | 服务端返回 HTTP 200 + `ok:false` + `code`，客户端照常使用回退文案 |
| 服务端完全不可达 | 客户端超时后使用本地 `plan.fallbackText` 与本地建议 |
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

- 概念卡与结算弹层：`role="dialog"` + `aria-modal` + 焦点陷阱 + `Esc` + 关闭归还焦点。
- 差异卡：整卡 `aria-label="本回合效果"` + `aria-live="polite"` 隐藏摘要（不看颜色也能懂）。
- 工具错误：`aria-invalid` + `aria-describedby`，焦点留在输入框。
- `prefers-reduced-motion: reduce` 关闭差异行动画与徽章闪动。
- 支持 ≥1024px：1280px 三列 / 1024–1279px 两列（右列折到中列下方）；不做移动端布局。

---

## 存档（版本 2）

- v2 新字段：`prefs.detailMode` / `prefs.llmAssist`、`progress.seenConceptCards` / `progress.habit` / `progress.migratedFromV1`；
  `GameState` 增加 `transcript`、`userTurns`、`hiddenGoalsRevealed`、`invalidatedFacts`、`curveballs`、`badges`、`stats`、`undo`。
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
npm run build:client   # tsc --noEmit && vite build → dist/
npm run start          # 用 tsx 起本地服务
```

---

## 已知限制与未验证项

- **没有用真实 key 做过端到端人工验收**：服务端与客户端的 LLM 测试全部注入假 `fetch`，不发起真实外网请求；
  「有 key 时台词更自然」属于设计预期，尚未在本机用真实 provider 验证。
- `/api/debrief` 未实现（`capabilities.debrief=false`，返回 501）；复盘文案由客户端确定性生成。
- 不做部署 / 登录鉴权 / 多用户隔离 / HTTPS / 云端存档（本轮明确后置）；服务端默认只听 `127.0.0.1`，无鉴权。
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
