# t7 任务报告：全量门禁、真实浏览器 QA 与 README 更新

- 任务：t7（qa-verifier，attempt 1 / `da73db7e-438c-475b-98b3-64bf96cbbf13`）
- 依赖：t1 契约/计划、t2 档案/满意度/结算/存档 v3、t3 引擎、t4 关卡、t5 工作台 UI、t6 集成
- 状态：**完成**（真实浏览器 QA 138/138 PASS；客户端/服务端/typecheck/diff-check 通过；`npm run build` 默认 TEMP 环境失败为环境问题，TEMP 重定向后成功，详见 §3 与 `qa-report.md` §2.1）
- 未 commit/push；未修改产品代码/测试/配置/依赖。

## 1. 交付物（仅文档与 QA 产物）

### 文档
- `README.md`：新增「Agent 工作台重构（2026-12-16）：聊天中心、玩家属性、工具挂载与 Token 经济」完整章节（布局/准备挂载/属性/代码子 Agent/真实等待/Token 经济与满意度/存档 v3）；更新存档版本 3、玩法一览、工具解锁与每关支持矩阵、专家模式/作用域隔离/快速模式/键盘与响应式说明、已知限制与参考。
- `standalone/README.md`：新增 Agent 工作台重构摘要（独立 HTML 未修改；应用篇/7 集/自动浮层继续可用；智力只读已看标记且应用篇不计）；更新接入状态、工作台顶栏「推理动画」入口与附录 QA 证据。

### QA 证据（`.superpowers/sdd/agent-workbench/qa/`）
- `qa-results.json`：138 项检查（全部 pass）、25 张截图清单、事件/网络/门禁摘要、各场景证据与耗时。
- 25 张截图（`01-title-1600x1000.png` … `25-l5-prep-1024x768.png`，含 1600×1000 与 1024×768 布局、准备/挂载、响应等待、首次结算、失败/练习结算、L3 子 Agent/挤出、L6 RAG、L5 容量满、重置等）。
- `qa-run.log`（完整运行日志）、`gate-results.json`、`gate-test-client.log`、`gate-test-server.log`、`gate-typecheck.log`、`gate-build.log`（默认 TEMP 失败）、`gate-build-temp-redirect.log`（成功）、`gate-diff-check.log`、`dist-manifest.txt`。
- `pre-qa-git-status.txt`、`pre-qa-git-diff-names.txt`、`pre-qa-hashes.sha256`、`hash-check.txt`、`final-git-status.txt`、`final-git-diff-names.txt`。
- 报告：`qa-report.md`、`task-qa-report.md`。

### QA 脚本（`.superpowers/sdd/agent-workbench/qa-tools/`）
- `qa-workbench.mjs`：Edge headless + CDP 真实浏览器 QA（场景 A–J；真实鼠标事件；页面内 `MutationObserver` 计时；关键点击按可观察条件防丢点重试；结束清理 Edge 与临时 profile）。
- `run-gates-final.ps1`：最终门禁运行与日志记录（含默认 TEMP 与 TEMP 重定向两次 build 对照）。

## 2. 范围检查

- QA 前快照 332 个受控文件；QA 后逐一复核 SHA-256：产品文件变更 0、缺失 0（`qa/hash-check.txt`）。
- 受保护文件（`src/features/llm-animation/*`、`src/features/animation-series/*`、`standalone/llm-process-animation.html`、`server/`、`shared/`、`tests/server/`、`package.json`/lock、`index.html`、`vite.config.ts`、既有 spec/plan）未改；无新依赖、无新网络请求。
- 既有未提交 animation-series 等改动保持原样。

## 3. 最终门禁（实际运行）

| 命令 | 退出码 | 结果 | 证据 |
|---|---:|---|---|
| `npm run test:client -- --reporter=dot` | 0 | 115 文件 / **1107 测试**全部通过 | `qa/gate-test-client.log` |
| `npm run test:server -- --reporter=dot` | 0 | 18 文件 / **180 测试**全部通过 | `qa/gate-test-server.log` |
| `npm run typecheck` | 0 | client + server 均 0 错误 | `qa/gate-typecheck.log` |
| `npm run build`（默认 TEMP） | **1**（环境） | tsc 通过；162 modules transformed 后 esbuild 清理临时文件 `remove C:\Users\Administrator\AppData\Local\Temp\esbuild-...: Access is denied` | `qa/gate-build.log` |
| `$env:TEMP=qa\tmp; $env:TMP=qa\tmp; npm run build` | 0 | 构建成功：`dist/index.html` 0.68 kB、CSS 104.29 kB、JS 697.64 kB（`✓ built in 1.27s`） | `qa/gate-build-temp-redirect.log`、`qa/dist-manifest.txt` |
| `git diff --check` | 0 | 无输出 | `qa/gate-diff-check.log` |

**构建环境问题摘要**：默认 TEMP 下 esbuild 对 >~1MB 临时输出的删除被 Windows 拒绝；纯 esbuild（不涉及产品代码）大输入 transform 可复现；TEMP/TMP 指向工作区目录后同一构建命令成功。属于本机环境项，不是 TS/Vite/产品缺陷；已如实记录，供 t8/t9/发布复核（本任务不改 `vite.config.ts`/依赖）。

## 4. 真实浏览器 QA 结果

- 环境：Edge 159.0.4402.55 headless + CDP（9421），Vite dev 5183，Node 26.13.1，Windows。
- `qa-results.json`：`verdict=pass`，**138/138**，25 张截图；`consoleErrors=0`、`exceptions=0`、`nonFaviconLogErrors=0`、`externalRequests=0`、`unfulfilledApiRequests=0`、`apiRequests=1`（场景 I 本地拦截 `/api/health`）、`favicon404=13`（既有噪声）。
- 场景（检查数）：A 新档主线 L1（50）、B 主线失败/撤回/重试（13）、C 练习模式（14）、D L3 子 Agent/文件区/挤出（19）、E L2 0 工具/低余额拒绝（8）、F 既有动画回归/重置（9）、G L6 RAG（8）、H L5 容量满/1024（6）、I LLM 无 key 回退模拟（3）、J v2→v3 迁移（8）、GLOBAL 错误/网络（5）。
- 关键实测：真实等待 `search_docs` 804/809ms、说话 624ms、思考 905ms、`code_subagent` 3008ms、`read_file` 1017/1015ms、`build_index` 1007ms、`vector_search` 814ms、`view_chunk` 513ms、快速模式说话 604ms、reduced-motion 下 read_file 1017ms（均与表值一致）；首次合格结算 满意度 76/100、已用 112、节余 388、充值 452、下一关起始 840、`profile={840,76}`、`run:null`；失败 `未合格 · 本关不结算`/钱包 700 不变；练习模式全部`练习模式 · 不结算 Token`/钱包 900 不变；代码子 Agent 120 token/1 步/world 不变/不自动通关；L6 build_index +60 token（40+2×10 索引费）、view_chunk +106 token（10+96）；L5 容量满 send_message/deploy_release 禁用并提示原因。
- 布局：1600×1000 准备/运行与 1024×768 准备/运行均验证唯一 `<main>` + 两侧 `<aside>` + 底部属性区、三栏几何、无横向溢出、动作台 5 项、`viewport-warning` 隐藏。
- 安全边界：正式 QA 全程关闭 LLM 辅助（本机 8787 存在 live 服务）；场景 I 用 CDP 本地拦截 `/api/health` 返回 fallback 验证无 key 回退；探索阶段探针曾触发一次 health/suggest-reply（已记录在 `qa-report.md` §1），最终运行无未拦截 API/远程请求。

## 5. 未覆盖/限制（不阻塞，详见 `qa-report.md` §6）

1. 「超容无法开始」在真实关卡数据下不可达（准备阶段容量满即禁用未挂载工具，L5 浏览器验证）；`prep-capacity-warning`/禁用开始由容器自动化测试（自定义超容关卡）覆盖。
2. LLM 无 key 回退用 CDP 本地拦截模拟；未触达真实 provider。
3. 应急修正（rescue）未单独做浏览器视觉验证（自动化覆盖）；v1 迁移/坏档/超限由自动化覆盖，浏览器覆盖 v2→v3。
4. 失败结果默认打开「复盘」页签（结算在「本局结果」页签），沿用 t6 已记录行为。
5. 默认 TEMP 下 `npm run build` 环境项（§3）。

## 6. 交接 / 建议

- t8 独立审查可基于 `qa-results.json`、`qa-report.md`、README/standalone README 更新与本报告核对 AC-WB-13 及文档一致性。
- t9 收口时：在 TEMP 可写环境或显式重定向 TEMP 后运行 `npm run build`（避免把本机环境失败误判为产品构建失败）；如认为失败页签/构建环境需调整，按审查结论处理（本任务未改产品代码）。
- dev server 已停止（5183/9421 关闭、无遗留测试 Edge 进程），QA 临时目录与调试日志已清理。
