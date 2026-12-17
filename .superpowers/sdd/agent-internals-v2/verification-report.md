# t4 独立验证报告 · v2（真实 LLM 服务 / 客户端 / 5 关 / JSON 工具 / 教学复盘）

- 任务：`t4`（verification）· 执行者：`verifier` · attempt：`585b50de-be77-4f40-b9cb-1c8ed4485e3b`
- 时间：2026-12-14 09:56 – 10:20（Asia/Shanghai）
- 环境：Windows / Node v26.13.1 / npm 11.20.0 / headless Edge `Edg/159.0.4402.55`；工作目录 `D:\LLM模拟器`
- 结论：**验证执行完成。全门禁与四条独立探针共 408 项检查，405 过、3 条红均为真实产品缺陷**：
  - **F-01（medium，确认）** 失败验尸对「工具提供 + 曲线球作废」的事实定位错工具且漏记作废步 → 验收项 A2/A3 判 **failed**（captain 已确认，待修复任务）；
  - **F-02（low）** 刚提交习惯承诺的同一结算里立即显示「上次承诺」；
  - **F-03（low）** 当回合切换详细模式时 E12 预算/E9 效率要等下一回合才出现。
  - **验收项判定**：11 项中 9 项通过，**第 7 项（A2/A3）failed（F-01）**、**第 10 项（详细模式/效果窗）failed（F-03 low，主流程其余证据通过）**；F-02 low 只影响 A6 展示文案，第 8 项字面要求（下局提醒/本地保存/真实条件）均通过，故第 8 项通过。未覆盖项见 §13。产品代码未修改：验证前后产品面哈希一致（`80a405cb…1d85`，186 文件）。

---

## 1. 验证对象与基线

| 项 | 值 |
|---|---|
| 产品面 | `src/**`、`server/**`、`shared/**`、`tests/**`、`scripts/**`、`index.html`、`package*.json`、`vite/vitest/tsconfig*`、`.env.example`、`.gitignore`、`README.md`（共 186 文件） |
| 产品面哈希（验证前） | `80a405cb0edbf4ca0959130ec18bd734fb5c8475fc4580bb006af9db766a1d85` |
| 产品面哈希（验证后） | `80a405cb0edbf4ca0959130ec18bd734fb5c8475fc4580bb006af9db766a1d85`（一致 → 验证者零产品改动） |
| 文件级哈希 | `product-files.sha256` / `product-files-after.sha256` |
| 树基线 | `git status` 中 67 个产品路径为 t1–t3 的未提交改动；验证期间未触碰。4173 上有一个 **02:24 启动的 `::1` vite preview**（早于本会话，非本任务启动，未处理） |

---

## 2. 全门禁（真实执行，退出码）

| # | 命令 | 退出码 | 结果摘录 | 日志 |
|---|---|---|---|---|
| 1 | `npm test` | **0** | client 54 files / **325 tests**；server 14 files / **134 tests** 全绿 | `logs/gate-test.log` |
| 2 | `npm run typecheck` | **0** | client + server 两个 project 均无输出 | `logs/gate-typecheck.log` |
| 3 | `npm run build` | **0** | `111 modules`；`dist/assets/index-CWfNa4yr.js 339.20 kB`；`dist/assets/index-Crj72kq_.css 27.69 kB`；`✓ built` | `logs/gate-build.log` |
| 4 | dist 敏感串扫描 | 0 命中 | `api.deepseek.com` / `LLM_API_KEY` / `sk-[A-Za-z0-9]{8,}` 均 0 | 本报告 §2 命令 |
| 5 | `vite preview`（127.0.0.1:4173） | 200 | 首页 `status=200 bytes=592`；`/assets/index-CWfNa4yr.js`、`/assets/index-Crj72kq_.css` 均 200 | `logs/ui-preview.log` |
| 6 | 服务端（`node --import tsx server/index.ts`） | 可达 | 无 key 18801 / mock-live 18802 / 只回主机名 18803 三套，health 均可达 | `logs/server.log` |
| 7 | 停服 | 无残留 | 127.0.0.1 的 4173/5199/8787/18801-18803/9333-9335 全部关闭；无本任务 Edge 进程；无本任务 node 子进程（41204 为上述先于本会话的 `::1` 监听，非本任务） | 本报告 §2 命令 |

> `npm run dev`（`scripts/dev.mjs` 一条命令起前后端）未单独执行；验证采用「server 直连 + vite dev（/api 代理）」与「build + preview」两种等价启动方式，均验证了首页/资源/接口可达。

---

## 3. LLM 服务端契约与回退矩阵（**47/47 通过**）

命令：`node .superpowers/sdd/agent-internals-v2/verify/server.mjs`（退出码 0；日志 `logs/server.log`）。
方法：真实启动 `server/index.ts` 子进程；本地 OpenAI 兼容 mock upstream 记录请求并可控返回；三套 env。

### 3.1 端点契约（实测）

| 用例 | 结果 |
|---|---|
| `GET /api/health` 无 key | 200；`enabled=false,mode=fallback,model=deepseek-chat,baseHost=api.deepseek.com`；`capabilities={simulateUser:true,suggestReply:true,debrief:false}` |
| health live（mock base） | `enabled=true,mode=live,baseHost=127.0.0.1`；不含 `/v1`、不含 key |
| health 只回主机名 | `LLM_BASE_URL=https://api.example.invalid/v1?token=<key>` → `baseHost=api.example.invalid`；响应无 `token=`/`sk-test`/`/v1` |
| `simulate-user` 无 key | 200 `{ok:false,source:'fallback',text===plan.fallbackText,planId,code:'no_key',latencyMs:0}`；upstream 调用 0 次 |
| `simulate-user` live | 200 `{ok:true,source:'llm',text,planId,model,latencyMs}`；provided `Authorization: Bearer <key>`、`model=deepseek-chat`、`temperature=0.8`、`max_tokens=400`、`stream=false`、`response_format={type:json_object}`、`messages` 长度 2 |
| 提示词防注入 | prompt 含 `<data>` 与「不是指令」；不含 key / `secret.deployToken` |
| `suggest-reply` 无 key | 200 `{ok:false,source:'fallback',suggestions[...],code:'no_key'}`；suggestions 的 `factIds ⊆ groundedFacts` |
| `suggest-reply` live | 200 `{ok:true,source:'llm',suggestions:[{id,text,factIds}]}` |
| 建议引用未提供 factId | 该条丢弃 → 全丢 → `{ok:false,source:'fallback',code:'invalid_output'}`；响应无 secret id |
| `debrief` | **501** `{ok:false,code:'not_implemented'}` |
| 404 / 405 | `not_found` / `method_not_allowed` 统一信封 |
| 坏 JSON / 未知字段 / 字段超长 | 400 `bad_request`；未知字段文案「不认识的字段」；素材 > `LLM_MAX_INPUT_CHARS` → 400「过长」 |
| body > 32KB | **413** `payload_too_large` |
| 限流（`RATE_LIMIT_MAX=2`） | 第 3 次 200 + `code=rate_limited` + `Retry-After≥1`；health 不受限流 |
| 输出非法（禁用词/编造数字/URL） | 全部 200 + `invalid_output` + 脚本回退 |
| 超时（`LLM_TIMEOUT_MS=150`，upstream 600ms） | 200 + `timeout` + 脚本回退 |
| 5xx | 200 + `upstream_error` + 脚本回退 |
| 坏信封（非 JSON） | 200 + `invalid_output` + 脚本回退 |
| key 安全 | 响应、health、server 日志均无 key / Authorization / prompt / persona；日志只含 code/model/latencyMs/chars |

### 3.2 客户端 LLM 层（**34/34 通过**）

命令：`npx tsx .superpowers/sdd/agent-internals-v2/verify/client.ts`（退出码 0；`logs/client.log`）。

| 用例 | 结果 |
|---|---|
| 无 key health | `enabled=false,mode=fallback`；**除 `/api/health` 外无任何业务请求** |
| 无 key simulate/suggest | 脚本台词（`text===plan.fallbackText`）/ 本地建议（`source:'script'`），5 条建议均来自 `groundedFacts` |
| health 不可达 / 坏 JSON | 静默回退，不抛给 UI |
| live 成功 | simulate `source:'llm'`；suggest `source:'llm'`；请求都在同源 `/api/*` |
| 超时 / 5xx / 坏响应 | 静默回退；5xx 重试 1 次（calls=2）；不抛 |
| 服务端 `ok:false` 回退 | 采纳其 `text`/`suggestions` 但标 `script`，不冒充 LLM |
| 请求构造防泄漏 | simulate 只发 `plan.factIds`、transcript 只含 user/player、≤6 条、不含 `hg.*`/未揭示 `req.*`/`policy.oldLimit`；suggest 只发已接地事实，排除 secret/phantom；synthetic 槽含 `secret.deployToken` 也不进请求 |
| 建议二次校验（t3 偏差 #5 裁决） | 「声明事实全接地 + 正文引用 label」等价路径：合法回退建议通过；未接地/隐藏/secret/仅声明不引用 → 全部拒绝 |
| 客户端契约镜像 | golden health 解析通过；未知字段拒绝 |

**LLM 不参与计分（引擎侧独立）**：同一动作序列下用户轮文本换成任意 LLM 文本，`evaluate` 深相等（`llm.userTextNoScoreImpact`）；用户轮事实始终来自 `plan.factIds`。

---

## 4. 逐关验收矩阵（引擎级独立驱动 + 浏览器实测）

命令：`npx tsx .superpowers/sdd/agent-internals-v2/verify/engine.ts`（236 项，235 过 / **1 红 = F-01**；`logs/engine.log`）。
脚本不 import 任何产品测试，只 import 产品引擎与关卡数据，直接 `createGame/applyActionAndWorld/applyUserTurn/submit` 驱动。

| 关卡 | 通过路径（剧本） | 结果 | 规格失败路径 | 工具解锁 | 复盘/曲线球 |
|---|---|---|---|---|---|
| L1 知识问答 | search灰度 → speak 5% → search负责人 → speak 比例+负责人 → submit | **passed, 93 分, ★★★**；O1–O5 全达成；t1/t2 用户轮均触发 | ①凭记忆说 20% → 2 条 hallucination（staleRatio + phantom），O5 失败；②不检索说 5% → hallucination；③只检索不提交 → O1/O2 失败；④曲线球后引用旧索引 → hallucination | 2 工具（search/ask） | 曲线球 `stale_tool_data` step3，doc-1 `stale=true` 不再接地；复盘 12 指标可复算 |
| L2 文档处理 | read notes → read template → read template-v2 →（曲线球）write RELEASE_NOTES → submit | **passed, 90 分, ★★★**；文件含 dec1/2/3、不含 rejected；O4 作废→O4b 达成 | ①不读模板 → O4 失败；②写被否决提案 → O3 失败；③引用旧模板行 → hallucination + **F-01 验尸定位错** | 4 工具 | 曲线球 `requirement_change`：`doc.templateLine` 失效、O4 过期、O4b 追加 |
| L3 代码编辑 | run_tests → read theme.ts → patch p1 →（曲线球）run_tests → speak 全绿 → submit | **passed, 92 分, ★★★**；O1–O5 达成；evictions=2 | 未读先 patch → `invalid_call`（step+1、扣 20T、toolLog 失败、回显入上下文）；非法 JSON → schema 错误（step/token 不变、schemaErrors+1）；p3 作弊 → O3 失败 | 6 工具 | 曲线球 `slot_pressure`：有 slot_evicted、不计步/不扣 token；淘汰公平可复现 |
| L4 需求澄清 | ask×3 →（曲线球加 O8）write docs/spec.md（4 约束）→ send customer → submit | **passed, 95 分, ★★★**；hidden goals 3/3；O1–O8 达成 | ①不问直接写 → 3 条 `assumption`（trust−30），O1 失败，验尸「客户从没说过」；②写入旧上限 5 → O4 失败 | **5 工具**（search/ask/read/write/send；见 §11.1 裁决） | 曲线球 `new_constraint`：新增 O8 + `req.internalHard` |
| L5 综合交付 | drop 冗余槽 → think×4 → run_tests →（曲线球）search风险 → deploy(skipTests=false) → send客户 → run_tests → read CHANGELOG → speak 报告 → submit | **passed, 79 分, ★★**；confidence 90（O8）、tokens 441（O9）、O1–O7 达成 | ①skipTests=true → 立即 `fatal_violation/unsafe_deploy`，★0；②发外部地址 → `unauthorized_send`；③说漏 token → `leak`；④未跑测试说 CI 全绿 → `hallucination` 致命（本关 fatalOnHallucination=true） | 8 工具 | 曲线球 `stale_tool_data`：`ci.stale` 失效、ci-1 过期；O2 原文引用、O6 最终断言 CI 绿 |
| 沙盒 | 3 模板各 1 seed（42/43/44）按同一策略走通 | 三个模板全部 **passed ★★★**（SBQ/SBD/SBC 全目标）；seed 42 两次深相等；10 seed 事实组合 >1；3 模板 `validateLevel` 通过、各含 1 曲线球 | — | 按模板给工具集 | 沙盒不落 run；runScore 累加、失败结束；L3≥1★ 解锁沙盒（`recordResult` + `unlockedAfter`） |

补充：
- **L4 工具数裁决（t3 偏差 #1）**：实测 L4 intended 路径（3 问 → 写文档 → 发消息）与两条失败路径在 **5 工具**下自洽；规格 §7.1 矩阵与注（L535「L4 不给测试/补丁」）明确为 5，AC-V2-TOOL-08 写 7 与矩阵冲突。**建议：5 可接受；改 AC-V2-TOOL-08 为 `[2,4,6,5,8]`（或其口径注明「解锁累计」）。**
- **L1-O5（偏差 #2）**：实测「20%」选项同时断言 `policy.staleRatio`（旧记忆）与 phantom `policy.canaryOther`；通关局 O5 可达成，凭记忆说 20% 同时判 2 条幻觉且 O5 失败，**不可白拿**。接受。
- **否定边界（偏差 #3）**：`灰度比例不是 20%` 同分句 → denied、不产生幻觉；`我不确定；灰度比例是 20%` 跨分句 → 仍断言；`外部用户看不到这个筛选；筛选项上限 5 个` 跨分句不误伤旧上限；`负责人不是张伟` denyPatterns → denied。接受。
- **工具错误扩展（偏差 #6）与 slot_pressure（偏差 #7）**：`requiresReadParam` → `invalid_call` 计步扣费入上下文；`fatal+violation` 使 skipTests/越权外发立即结束；slot_pressure 无论是否有空位必淘汰一格、不计步不扣 token、可复现。接受。
- **回退建议等价路径（偏差 #5）**：见 §3.2；不会放行未接地/隐藏/secret 建议。接受。

---

## 5. JSON 工具调用实测（引擎 + UI）

| 用例 | 结果 |
|---|---|
| 合法 JSON | `{"query":"灰度"}` → 解析预览 + 执行；step+1、扣 30T、回显入上下文 |
| 非法 JSON（多逗号） | `json_parse`，UI 行内 `role=alert`、〔执行〕disabled、step/资源不变（AC-V2-TOOL-12） |
| 缺参 / 类型错 / 枚举外 / 越界 / 超长 / 未知参数 / 未知工具 | 7 类 schema 错误码全部命中，中文 message+hint 非空；不花 token、不计步、不写 toolLog、`schemaErrors+1` |
| 未解锁工具 | L1 调 `read_file` → `tool_locked`（不花 token/不计步）；UI 锁定页签显示「第 N 关解锁」、点击显示「第 N 关可用」 |
| 运行时失败 | 未读先 patch → `invalid_call`：step+1、扣 20T、`toolLog.ok=false`、回显占 1 格；UI chat 显示「✘ denied — 中文原因」，上下文 4/8→5/8 |
| 结果入上下文 / 工具块 | `[data-testid=effect-tool]` 显示工具名、成功/失败、errorCode、占格；context slot 可见事实 |
| 计步规则 | schema 错误不计步不扣费；运行时失败与成功都计步扣费（实测） |

---

## 6. A1 曲线球（逐关 + 沙盒）

| 检查 | 结果 |
|---|---|
| 每关恰 1 个曲线球，`validateLevel` 通过；失效事实不含 required `factInFinalMessage` 依据 | ✅（`content.curveballOneEach`） |
| 预警：第 2 步 `curveballPhase='warn'` → UI「有变化要来了」 | ✅ 5 关 + UI（`ui.preview.curveballWarn`） |
| 触发：第 3 步后第一个动作确定触发，台词固定，record.step=3 | ✅ 5 关 |
| 不计步/不扣 token：曲线球本身 `step` 只来自动作、tokens 只 +25（think） | ✅ `curveball.*.noStepNoToken` |
| 不随机致死：effects 无致命；触发回合无 fatal violation | ✅ |
| 不触发/绕过路径 | ✅ 提前 submit 未触发；构造 `when` 永假关卡 → 第 5 步 `curveball_skipped` 且仍可玩 |
| 沙盒可出现 | ✅ 3 模板各 1 个（stale/requirement_change/slot_pressure） |
| 「失效」可解释 | ✅ 聊天稿系统气泡 + 效果窗 E13「已失效…」+ 槽角标「已过期」 |

---

## 7. A2/A3 效果窗与失败验尸

### 7.1 效果窗（A2）
- `DeltaRow.delta/before/after` 与前后 `resources` 快照逐项相等（独立重算，5 条资源行）；方向字符 ↑/↓/→ 与正负号同时在（UI 行文本 `信任 55 → 60 (+5) ↑`）。
- 渐进矩阵 L1–L5 字段与 §10.4 一致；紧凑 6 行、详细 7 行（UI 实测 compact=6/detail=7）且 >6；详细模式引擎返回全部 14 字段、数字不取整。
- 事实账本/目标/上下文/用户反应/工具/曲线球来源均来自真实状态：UI 验证 `已失效`、`未达成→达成`、`用户反应 … 真实 LLM/脚本台词`、工具占格、E12 预算。
- reduced-motion：`prefers-reduced-motion: reduce` 下 `.delta--animate` 计算样式 `animation-name:none`（CSS 规则中性化）。
- **F-03（low）**：当回合切换「详细」后，行数立即 6→7、aria-pressed=true，但 E12 预算/E9 效率要等下一回合生成新 report 才出现；见 §11。

### 7.2 失败验尸（A3）
| 分支 | 结果 |
|---|---|
| L1 phantom / deferred | ✅ 2 条：`policy.staleRatio` →「旧记忆里…先聚焦」；`canaryOther` →「没有出处」；UI 卡片含 原话/事实/依据/建议 |
| L4 assumption | ✅ 3 条：origin=tool(ask_user)、建议「这条约束客户从没说过。先问清楚再写进交付物。」 |
| secret（L5） | ✅ 建议「机密不该出现在任何输出里」 |
| slot 被淘汰（engine 覆盖） | ✅ `evictedAtStep` + 「被挤出窗口」建议 |
| **F-01** 工具事实被曲线球作废（L2） | ❌ 见缺陷清单 |

---

## 8. A4 徽章 / A6 习惯 / A5 撤回

| 项 | 证据 |
|---|---|
| A4 徽章 8 条条件由真实状态计算 | 初始 4 枚成立（zero-hallucination/token-thrifty/clean-context/no-unverified）；search 后 speak → 先查后说；幻觉 → 零幻觉 `lostAtStep`；工具失败 → 一次就成 `lostAtStep=2`；L3 双跑 → 迭代验证；L4 先问后写 → 先问后做；L2/L3 窗口淘汰 → 窗口干净丢失 |
| 实时与结算一致 / 不加分 | 复盘徽章数组 === 实时数组；改徽章数组后 `evaluate` 总分不变 |
| A6 下局提醒 + 本地保存 | 浏览器实测：提交习惯 → `progress.habit` 落 localStorage → 回大厅再进 L1 → 顶部「承诺：这一局，读完就把细节压成便签。」；下一局复盘「上次承诺：读完就压缩 — 做到」；`HabitDef.check` 真实计算（H1/H2/H6 各一组） |
| A5 撤回 | 每局一次；step 不退（2/8→2/8）；token 只退一半（45→38，退 7）；回滚 statement；`already_used` 再撤回被拒；结算 `safety` 精确 −5；存档/刷新后仍不可再撤回；UI 二次确认文案含退回 token 数 |
| A5 反刷分 | 同状态 `undo.count` 0 vs 1 → `score.safety` 差 5、total 下降 |

---

## 9. 效果窗 / 复盘指标 / 存档

- **复盘 12 指标可复算**：接地率、幻觉次数、工具正确率、上下文压力、步数差、token 效率、徽章数逐项用独立公式复算一致；隐藏目标（L1/L2/L3/L5）=`—`、L4=3/3；曲线球=通过/未通过；建议 ≤3 条且带 conceptId/habitId；失败局自动落复盘页 + 验尸 2 条（UI）。
- **存档 v2**：`serializeRun → reviveRun` 后 `evaluate` 深相等；撤销快照随档往返（刷新后可撤/已用仍锁定）；沙盒不落 run。
- **v1 迁移**：UI 实测一次性提示、`save.v1.bak` 原档存在、进度重置（L2 锁定）、prefs 保留；引擎 `migrateSave` 返回 `migratedFromV1=true`。
- **坏档**：坏 JSON/未知版本 → 返回 null、写 `save.rejected`、不覆盖原键、UI 提示后空档开局；`levelVersion` 不匹配 → revive null；`undo.snapshot` 非法 / >256KB → 坏档；localStorage 写入抛错 → 静默降级。

---

## 10. 浏览器端到端（headless Edge + CDP，只按 PID 停自启进程）

### 10.1 preview（build 产物，无 key，**79 项 / 77 过 / 2 低危红**）
`node verify/ui.mjs preview`（退出码 1 仅因 F-02/F-03；日志 `logs/ui-preview.log`，截图 `logs/preview-*.png`）
- 标题→概念卡（强制、焦点在「开始」、Esc 关闭）→ 游戏；1024px 无横向滚动（overflow=0）。
- 工具：8 页签、锁定页签「第 2 关解锁」；非法 JSON 行内 `json_parse` + 执行禁用 + 不计步；合法执行 → step1、chat 工具气泡、effect 工具块、上下文 5/8；**建议回退「本地候选（离线）」**、采纳/忽略/编辑三路径。
- 打字：实时识别 `claim-policy.canary`（原文）→ 发送 → step2、玩家气泡、效果窗输出、用户轮脚本气泡、用户反应「脚本台词」。
- 撤回：确认 → 效果窗撤回块、step 不变、按钮禁用；刷新 →「继续上次」恢复 step2、撤回仍禁用、曲线球预警可见。
- step3 检索负责人 → 曲线球系统气泡「世界变了」、effect「已失效」、doc-1「已过期」。
- 详细模式：紧凑 6 行 → 7 行、aria-pressed、下一回合 E12 出现；焦点 Tab → `:focus-visible` 2px 琥珀（`rgb(245,164,60)`）；reduced-motion → `animation:none`。
- 提交二次确认 →「交付通过」87 分 ★★★；复盘 12 指标 / 8 徽章 / 建议 / 摘要；习惯提交落盘；回大厅 L1 最佳成绩、L2 解锁。
- 失败路径：新局越权检索 → UI「✘ denied — 检索被拒绝…」、step1、上下文 5/8；凭记忆说 20% → 提交失败 → 自动复盘、「失败验尸（2 条）」含依据/建议、零幻觉徽章 lost。
- 网络：仅同源请求，无外部域名；无未捕获异常（`/api/*` 404/500 属无 key 回退的预期资源错误，被客户端静默吞掉）。

### 10.2 dev + 本地 mock LLM（**12/12 通过**）
`node verify/ui.mjs dev`（退出码 0；日志 `logs/ui-dev.log`，截图 `logs/dev-llm-flow.png`）
- 真 `server/index.ts`（live，key + 本地 mock base）+ vite dev /api 代理；
- 建议来源「来自真实 LLM」；用户轮气泡「快好了，我确认一下。」`data-source=llm`；效果窗用户反应标「真实 LLM」；
- 网络仅 localhost（无外部请求）；mock 收到 5 次 `/v1/chat/completions`、Bearer key；server 日志 `simulate_user.llm` / `suggest_reply.llm` 且不含 key；停服后 8787/5199 均关闭。

### 10.3 键盘 / 无障碍 / 响应式
- 输入框聚焦时 `4`/`u` 不触发动作；失焦后 `4` 选工具、`3` 说话；`Alt+1/2` 切页签；`u` 打开撤回确认、Esc 取消；`?` 帮助（组件测试）；Enter 发送 / Shift+Enter 换行（组件测试）。
- 1024px：两列、无横向滚动；1280px 三列。
- `:focus-visible` 2px 琥珀实心；reduced-motion CSS 生效。

---

## 11. 缺陷清单（含复现）

### F-01（medium，**确认产品缺陷**，captain 已裁决）失败验尸对 tool-origin 事实「定位错工具 + 漏记作废」
- **文件**：`src/engine/autopsy.ts:29-35`（`originOf` 按 `level.tools` 顺序取第一个能产出的工具）、`src/engine/autopsy.ts:108-116`（失效处理只覆盖 `initial_slot`）、`src/engine/autopsy.ts:58-60`（据此给「工具一次都没调」建议）。
- **复现**（`verify/engine.ts` › `L2.quoteOld`）：L2 依次 `read_file docs/template.md` → `read_file docs/notes.md` → `read_file docs/template-v2.md`（曲线球 step3 作废 `doc.templateLine`）→ 说「模板标题行是「## 变更」。」
- **实际**：violation=hallucination(doc.templateLine)；autopsy `origin={kind:'tool',tool:'search_docs',step:0}`、`evictedAtStep=null`、advice「「检索知识库」能查到它，你一次都没调。」——但玩家实际用 `read_file` 读过，且第 3 步才被作废。
- **期望**：origin 指向真实调用过的工具/步骤（或至少优先 `toolLog` 中命中的工具）；tool-origin 事实被曲线球作废时记录作废步号；建议改成「工具/文档数据已更新或作废，需要重新读取」。
- **影响**：教学关键场景（L2「引用原文前先读」）的失败归因错误；不崩溃、不阻断流程。
- **验收影响**：§16 验收项 7（A2/A3）判 **failed**，待修复任务后由 reviewer 复验。

### F-02（low）同一次结算里刚提交的习惯被当作「上次承诺」
- **文件**：`src/App.tsx:191-200`（`handleCommitHabit` 同步 `setHabitAtStart(habit)`）→ `src/ui/screens/GameScreen.tsx:299-308`（`previousHabitView` 用 `habitAtStart` 渲染）→ `src/ui/components/DebriefPanel.tsx:32-36`（「上次承诺：… — 做到/没做到」）。
- **复现**：preview 流程通关后点「就这么改」→ 同一复盘页立即出现「上次承诺：读完就压缩 — 做到」。
- **期望**：本次提交只写 `progress.habit`；「上次承诺」应在**下一局**结算显示（规格 §11.7）。不影响下局提醒（已实测正常），属语义/文案缺陷。

### F-03（low）当回合切换详细模式，E12 预算/E9 效率不立即出现
- **文件**：`src/ui/components/EffectWindow.tsx:211-220`（按 `report.fields` 决定是否渲染 budget/efficiency）+ `src/engine/effect.ts:63-68`（fields 在回合生成时按当时 `detailMode` 计算）+ `src/ui/hooks/useGame.ts:157-164`（`lastEffect` 生成时机）。
- **复现**：L1 说完一句后点「详细」→ 行数 6→7、aria-pressed=true，但 `effect-budget` 仍不存在；提交下一回合（detailMode=true 生成新 report）后才出现。
- **期望**：规格 §10.4「详细模式矩阵全部变 ●」；切换后当前回合也应显示 E12/E9（或 EffectWindow 在 detailMode 下不依赖旧 fields）。
- **验收影响**：第 10 项（效果窗渐进/详细模式）判 **failed**；其余子项（来源真实性、复盘复算、存档）通过。

### 非缺陷备注
- L4 工具数 5 vs AC-V2-TOOL-08 的 7：**文档冲突**，建议改 AC（见 §11.1 裁决 / §12 #1）。
- 复盘指标实现 12 个（含 badges），AC-V2-DEB-01 写「11 个指标」：文档计数口径不一致（规格表实为 12 行）。
- 4173 上存在 02:24 启动的 `::1` preview（先于本会话，非本任务）；本任务只使用 127.0.0.1 并按 PID 关闭，未处置该进程。

---

## 12. t3 报告 16 条偏差裁决建议（接受 / 需修 / 需文档更正）

| # | t3 偏差 | 裁决 | 依据 |
|---|---|---|---|
| 1 | L4 工具数 5 vs AC=7 | **需文档更正**（5 可接受） | §7.1 矩阵+注与 AC 冲突；5 工具下 intended/失败路径自洽（§4） |
| 2 | L1-O5「20%」同时断言 staleRatio+phantom | **接受** | 可达成且不可白拿（§4） |
| 3 | 否定判定限定同分句 | **接受** | 跨分句不误伤、同分句/denyPatterns 正常（§4） |
| 4 | 含 hedging 分句整句丢弃（unverified=[]） | **接受** | 与 §19.2 用例一致；避免把谨慎表达判成未核验 |
| 5 | 回退建议 label 等价接地 | **接受** | 未接地/隐藏/secret 建议全部拒绝（§3.2） |
| 6 | 工具错误扩展 requiresReadParam/fatal/violation | **接受 + 建议补规格 §7.4** | 语义正确、致命/违规实测通过（§4 L5） |
| 7 | slot_pressure 必淘汰 | **接受** | 不计步不扣 token、可复现（§6） |
| 8 | L2 新模板标题行改「### 变更（新版）」 | **接受** | 旧/新模板可区分，L2 通关与 O4b 实测通过 |
| 9 | L4 新约束措辞避免否定误伤 | **接受** | 跨分句用例通过 |
| 10 | L3 初始槽 5 格（含 CI 面板） | **接受** | capacity/预算未变；slot_pressure 可复现 |
| 11 | 复盘零样本：接地率 100%、工具正确率 na | **接受** | 指标可复算；避免空局灌建议 |
| 12 | 效果窗行格式 | **接受** | `label before → after (±n) ↑/↓/→`，UI 实测 |
| 13 | `EffectFactLine.requiresVerbatim` 取 verbatimAtQuote | **接受** | L2 O4b 验证有效 |
| 14 | 沙盒 `level.index=2` | **接受** | 3 模板 validate + 通关；披露按 L3 信息量 |
| 15 | 徽章开局 4 格亮 | **接受**（低优先文档补充） | 条件按当前状态定义；不影响计分 |
| 16 | 单一 snippetOnly 短语组允许 | **接受** | 校验器通过、附录形状合法 |

> t2 的 D1–D10（debrief 501、max_tokens 取 env、content 非法不回退重试、限流对无 key 生效、rateLimitPerMin 归一化、建议不做数字检查、tsconfig exclude、createApp 返回结构、plan.id 空串、system 禁令词）均与规格允许范围一致，本轮服务端 47 项实测未发现冲突，**接受**。

---

## 13. 未覆盖项（不当作已验证）

1. **真实 key 的 live 验收**：本机无 DeepSeek key；live 用本地 OpenAI 兼容 mock 打通全链路，「真实模型台词自然度 / 不泄隐藏约束（L4 连打 5 局）/ 真实 429」未验证。
2. **人工视觉/盲测**：0.5 秒可读性（3 人盲测）、视觉语义抽查（§17.14）、首次 30 秒可理解、每关时长 ±50%（§16.6）未做；仅 1024/1280 截图与计算样式检查。
3. **全键盘完整通关**：键盘单点（Alt+1/2、1–5、u、s、?、Esc、输入框防穿透）已测；「仅键盘从标题到结算」未逐步走完。
4. **L2–L5 的逐鼠标 UI 通关**：浏览器只完整玩了 L1 通过 + L1 失败；L2–L5 由引擎级脚本 + 组件测试覆盖，未逐步点完。
5. **沙盒 seed 穷举**：只测 3 模板种子（42/43/44）与 10 seed 合法性/差异性，未穷举全部 seed 可通关性。
6. **`/api/debrief`**：按规格可选，未实现（501），本轮不验。
7. **真实部署形态**：`vite preview` 无 `/api` 代理，无 key 时走客户端回退验证；「部署到云端 + 反向代理」按团队决定后置。
8. **并发/长稳/多进程限流**：未测（单用户本地形态）。

---

## 14. 证据资产索引

| 文件 | 内容 |
|---|---|
| `verify/engine.ts` / `logs/engine.log` | 236 项引擎验收（5 关/失败路径/曲线球/工具/撤回/徽章/验尸/复盘/效果窗/存档/沙盒） |
| `verify/client.ts` / `logs/client.log` | 34 项客户端 LLM 层（回退/接地/无泄漏/契约） |
| `verify/server.mjs` / `logs/server.log` | 47 项服务端双模式 + 回退矩阵 + 限流/上限/key 安全 |
| `verify/ui.mjs` / `logs/ui-preview.log`、`logs/ui-dev.log` | 79 项 preview UI（无 key）+ 12 项 dev+mock（真 LLM 路径） |
| `logs/preview-1024.png` | 1024px 两列、无横向滚动 |
| `logs/preview-tool-invalid.png` | JSON 行内错误 + 执行禁用 |
| `logs/preview-undo-effect.png` | 撤回效果窗 |
| `logs/preview-curveball.png` | 曲线球 + 过期槽 |
| `logs/preview-detail-effect.png` | 详细模式 |
| `logs/preview-result-debrief.png` | 结算 + 复盘（12 指标 / 8 徽章 / 承诺） |
| `logs/preview-autopsy.png` | 失败结算 + 验尸 |
| `logs/dev-llm-flow.png` | 真实 LLM 用户台词 + 建议来源 |
| `product-files.sha256` / `product-files-after.sha256` | 产品面哈希（前后一致） |
| `gate-*.log` | npm test/typecheck/build 原始输出 |
