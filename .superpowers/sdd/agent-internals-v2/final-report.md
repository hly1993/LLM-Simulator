# 《Agent 内部 2.0》最终交付报告（v2.1 / t30 集成）

- 任务：`t30`（integration · v2.1 收口）· 执行者：`verifier` · attempt：`3caf8738-bcec-4a78-8edb-33bd70c211c5`
- 日期：2026-12-14（Asia/Shanghai）· 工作目录 `D:\LLM模拟器`
- **当前 HEAD：`83247994f6f8ba6a836283ea6d55b445753acf36`（= `origin/main`，工作树 clean）**
- 审阅门禁：**t29 verdict = pass**（F-25-01/F-25-02 关闭；F-18-01/F-09/F-10/F-01/F-02/F-03/F-05/F-06 已在此前 t25 关闭；无 blocker/high/medium；O1/O2 为测试加固建议）
- 产品面：**211 文件**；t29 清单原始字节 SHA256 = **`0e389a4814a51ac75312e8c17dff321bdbfe530284e53ba15351f1eb4f01197f`**
- 部署状态：**云端仍是旧构建，本轮未重新部署**
- t30 只更新 `.superpowers` 报告（该目录已被仓库忽略），**未改产品、未产生 git 改动**。

---

## 1. v2.1 收口（F-25-01 / F-25-02）

| Finding | 状态 | 证据 |
|---|---|---|
| F-25-01 reveal 提示与空白点击行为不一致 | **关闭** | 仅改 `IntroSequence.tsx` 文案：reveal=`ESC / SKIP 跳过`，其他 phase=`ESC / 点击任意处跳过`；CSS 未改。真实 Edge 9/9：pointer-events=none、按钮点击穿透、点击后 game+concept、reveal 空白点击不结束、SKIP/Esc 关闭、reveal SKIP 可点；F-18-01 未回归 |
| F-25-02 撤回回合 objective 行缺 sourceEventId | **关闭** | `effect.ts`：`opts.undo ? after.events.find(undo_applied) : undefined` 守卫；t28 独立探针 10/10：6 条 objective 行 source=evt-2-5、EffectWindow 详细模式显示 `源：evt-2-5`、raw；普通回合 source=evt-1-1（resource_changed）非 undo |

- t29 复核 8/8 v2 findings 均关闭；F-25-01/F-25-02 交由 t27 修复、t28 独立验证、t29 审阅 pass。
- **残余 low（测试加固建议，O1/O2，非产品缺陷）**：建议后续补「非 reveal 阶段 hint 断言」与「撤回状态/普通回合 + 人为 undo 的守卫对抗断言」；不阻断交付。
- 已知历史边缘（未修，记录）：提交承诺后直接点「重试」同一关，下一结算不显示「上次承诺」；正常回大厅→再进路径正常。

---

## 2. 产品面哈希绑定（H 8324799）

| 项 | 值 |
|---|---|
| HEAD | `83247994f6f8ba6a836283ea6d55b445753acf36`（`fix(v2.1): close F-25-01/F-25-02 …`），= `origin/main`，clean |
| 产品面 | 211 文件（src/server/shared/tests/scripts/deploy/public + 根配置/README；同 t25/t28/t29 集合） |
| t29 清单 | `.superpowers/sdd/agent-internals-v2/review-t29-product.sha256` |
| **产品面聚合（t29 口径）** | **`0e389a4814a51ac75312e8c17dff321bdbfe530284e53ba15351f1eb4f01197f`**（该清单文件原始字节 SHA256） |
| t28 清单复核 | `verification-v2.1-product.sha256` 原始字节 SHA=`af3154ee…`，211 文件对当前字节 **0 缺失/0 变化** |
| 与 t25 清单差异 | **仅 t27 的 5 文件**（`src/engine/effect.ts`、`src/ui/components/IntroSequence.tsx` + 3 测试）；无其它产品字节变化 |
| 工作树 | `git status --porcelain -uall` **0 行**；无未提交产品改动 |

> 口径说明：t28 的 `af3154ee…` 是 t28 清单文件原始字节 SHA；t29 对当前字节重新生成清单，原始字节 SHA=`0e389a48…`。两者对同一 211 文件集合、逐文件 0 差异；本报告采用 **t29 口径**，并以逐文件比对为准。

---

## 3. 最终门禁（真实执行）

| 命令 | 退出码 | 结果 |
|---|---|---|
| `npm test` | **0** | client **65 files / 427 tests**、server **16 files / 141 tests** 全绿 |
| `npm run typecheck` | **0** | client + server 无输出 |
| `npm run build` | **0** | `111 modules`；`dist/index-DLrAKgH7.js 379.46 kB`、`dist/index-BvgeRfGM.css 69.73 kB`；`✓ built` |
| dist 敏感串扫描 | 0 命中 | `api.deepseek.com` / `LLM_API_KEY` / `sk-[A-Za-z0-9]{8,}` |
| HEAD = origin/main | 一致 | `8324799`，`git status` clean |

日志：`logs/t30-gate-test.log`、`t30-gate-typecheck.log`、`t30-gate-build.log`。

---

## 4. 范围、测试完整性与依赖

| 项 | 结果 |
|---|---|
| v2.1 提交范围 | `d7ff871..8324799` 仅 **5 文件**（2 产品 + 3 测试），**81 insertions / 7 deletions**，无新增文件 |
| 测试 diff | 删除行 **0**（无旧断言删除/弱化）；3 个测试文件均为新增 F-25 用例（intro hint / engine undo source / EffectWindow source） |
| v2 收口范围（前序） | `b22abc8..d7ff871` 14 文件（5 产品+7 测试改+2 新测试），243+/8-；tests 唯一下降行为 import 改写 |
| 禁止范围 | `git diff --name-only d7ff871..8324799 -- server shared deploy public src/levels package*.json vite.config* vitest*.config* tsconfig* README.md index.html .env.example` → **0** |
| 依赖 | `package.json`/`package-lock.json` 无 diff，无新增依赖 |
| 仓库忽略 | `.superpowers/` 已被 `.gitignore` 忽略（`git ls-files .superpowers`=0）；`.env` 本地存在但被忽略、未读取/未提交 |
| 部署配置 | `deploy/cloud/*` 为既有提交 `9adeec2` 的配置；t27/t30 未改；本轮未部署 |

---

## 5. 当前交付内容（6 关 + 沙盒）

| 关 | 任务 | 工具 |
|---|---|---|
| L1 | 值班问答：灰度比例/负责人 | 检索知识库、询问用户（2） |
| L2 | 会议纪要→发布说明 | +读取文件、写文件（4） |
| L3 | 把红变绿：修 CI 并复跑 | +运行测试、应用补丁（6） |
| L4 | 客户只说了一半：先问再交付 | 检索/询问/读取/写入/发消息（5） |
| L5 | 上线前半小时：CI/CHANGELOG/发布/通知 | 全部 8 个核心工具 |
| L6 | 知识库「相似度不是真相」 | +建索引/向量检索/查看候选（3 个 RAG 工具，共 11 个工具） |
| 沙盒 | 3 模板（问答/文档/代码）× seed 参数化，L3 ≥1★ 解锁 | 按模板给工具集 |

- **JSON 工具**：schema 卡/示例/内联错误；schema 错误不计步不扣费；运行时失败计步扣费并入上下文；逐关解锁。
- **聊天打字 + 真实 LLM**：断言识别/未核验/否定；LLM 建议（采纳/编辑/忽略，loading/超时/无 key 回退）；用户模拟（策略决定事实，LLM 只措辞）；LLM 不参与计分。
- **效果窗/复盘**：Before→After 资源/目标/上下文/接地/用户反应/工具/曲线球；L1–L6 渐进 + 详细模式 + 源事件/raw；12 指标、失败验尸、8 徽章、撤回、习惯承诺、A1 曲线球。
- **开场/HUD**：全屏 23s 第一人称开场（视频 8s 定格 + SVG 回退）、四角 HUD、USER LINK 内联指示；reduced-motion 静态构图。
- **存档 v2**：v1 安全重置 + 备份、坏档/未知版本安全拒绝、刷新继续、撤销快照随档、`ToolCallRecord.factIds` 向后兼容。
- **UI/无障碍/响应式**：1280 三列/1024 两列无横向滚动、focus-visible、reduced-motion、键盘与 ARIA 焦点管理。
- **服务端**：`/api/health`、`/api/simulate-user`、`/api/suggest-reply`（+debrief 501）；OpenAI 兼容 provider（默认 DeepSeek）、zod `.strict()`、确定性回退、限流/超时/上限、`internal_error` 500 兜底、key 仅服务端、日志脱敏。

---

## 6. LLM 配置、无 key 回退与启动

### 6.1 配置（`.env.example` 占位，不提交真实 key）

```bash
HOST=127.0.0.1
PORT=8787
LLM_BASE_URL=https://api.deepseek.com/v1
LLM_API_KEY=            # 留空 = 无 key 离线模式
LLM_MODEL=deepseek-chat
LLM_TIMEOUT_MS=12000
LLM_MAX_RETRIES=1
LLM_MAX_INPUT_CHARS=8000
LLM_MAX_OUTPUT_TOKENS=400
LLM_TEMPERATURE_USER=0.8
LLM_TEMPERATURE_SUGGEST=0.4
RATE_LIMIT_WINDOW_MS=60000
RATE_LIMIT_MAX=40
LOG_LEVEL=info
```

### 6.2 启动

```bash
# Node >= 20.6；依赖精确锁定
npm install
npm run dev            # Vite(5173) + LLM 服务(127.0.0.1:8787，/api 代理)
npm run start          # 仅服务端 + 托管 dist/（生产形态）
npm run dev:client     # 仅客户端（离线可完整玩）
npm test / npm run typecheck / npm run build
npm run preview        # 仅预览 dist；无 /api 代理，需反向代理
```

### 6.3 无 key / 故障回退

- 无 key：health `mode=fallback` → 客户端不发业务请求；用户台词走 `plan.fallbackText`，建议走本地已接地候选；游戏完整可玩、计分不变。
- 有 key 但超时/5xx/非法输出/限流：服务端 200 + `ok:false` 确定性回退；客户端静默降级。
- 真实 LLM 只生成措辞，不参与计分（同动作序列 `evaluate` 深相等）。

---

## 7. 部署状态与未覆盖项

- **部署状态**：云端仍是**旧构建**；t30 未重新部署、未执行云脚本、未改部署配置。`deploy/cloud/*` 为既有提交（`9adeec2`）的配置。
- 未覆盖/人工项：
  1. 真实 DeepSeek key 的 live 端到端（本机无 key；live 契约用 mock provider 验证）。
  2. 人工视觉/0.5s 可读性盲测、审美/晕眩、全键盘完整通关、L2–L6 逐鼠标完整截图、沙盒 seed 穷举、Safari/Firefox。
  3. 1024px reveal 未单独截图（t28 仅 1280×900）。
  4. 云部署/公网子路径/鉴权的实际验证（云端旧构建、未重部署）。
  5. 旧 5 关探针 `verify/engine.ts`、`verify/ui.mjs` **OUTDATED**（6 关/L6 历史口径），不作为当前阻断。

---

## 8. 结论

- **t29 审阅 pass**，F-25-01/F-25-02 关闭；此前 8/8 v2 findings 已关闭；无 blocker/high/medium。O1/O2 为测试加固 low 建议（不影响交付）。
- **门禁全绿**：`npm test`（client 65/427 + server 16/141）、`typecheck`、`build`；dist 敏感串 0。
- **当前字节绑定 HEAD `8324799`（= origin/main，clean）**；产品面 211 文件逐文件 0 diff，t29 聚合 `0e389a48…`（t28 `af3154ee…` 对当前 0 diff；相对 t25 仅 t27 的 5 文件）。
- **无未提交产品、无新增依赖、无测试删除/弱化、无 `.superpowers`/key 入库、无部署改动**；t30 只更新报告（忽略目录），未改产品。
- **v2.1 交付链无未关闭产品 low**；云端重新部署与 O1/O2 测试加固留后续。下一步按计划进入 v3（t31）设计。

## v2.1 云端部署（2026-12-14 14:49 CST）
- 云端 https://cloud.hanly.fun/agent-internals/ 已更新到 8324799 构建（index-DRm2Ny2r.js）。
- 无凭据 401；带凭据 200；/api/health=live；视频 video/mp4 200；systemd active+enabled。
- 本地 Win7 包已用 v2.1 重建。

