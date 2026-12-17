# Agent 工作台重构 · 全量验证与真实浏览器 QA 报告（t7）

- 任务：t7（qa-verifier，attempt 1 / `da73db7e-438c-475b-98b3-64bf96cbbf13`）
- 日期：2026-12-16
- 依赖：t1 契约/计划、t2 档案/满意度/结算/存档 v3、t3 引擎、t4 关卡能力化、t5 工作台 UI、t6 集成
- 结论：**真实浏览器 QA 138/138 项通过（verdict=pass）**；客户端 115 文件/1107 测试、服务端 18 文件/180 测试、双 project typecheck、`git diff --check` 全部通过；**`npm run build` 在默认 TEMP 环境下失败（本机 esbuild 临时文件删除被拒，环境问题，已复现并记录），将 TEMP/TMP 重定向到工作区目录后同一命令成功产出 dist**（详见 §2）。
- 未修改任何产品代码/测试/配置；未 commit/push。

## 1. 环境与执行方式

| 项 | 值 |
|---|---|
| 仓库 | `D:\LLM模拟器`（Windows，PowerShell 7） |
| Node / npm | `v26.13.1` / `11.20.0` |
| 浏览器 | Microsoft Edge `159.0.4402.55`（`C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe`），`--headless=new` + CDP（端口 9421） |
| 前端 dev server | Vite 6.4.6，`npm run dev:client -- --port 5183 --strictPort --host 127.0.0.1`（托管后台任务启动，QA 结束后已停止） |
| dev URL | `http://127.0.0.1:5183/` |
| QA 脚本 | `.superpowers/sdd/agent-workbench/qa-tools/qa-workbench.mjs`（真实鼠标事件 `Input.dispatchMouseEvent`；等待计时用页面内 `MutationObserver` + `performance.now()` 记录 `response-pending` 出现→消失；断言失败如实记 FAIL） |
| QA 输出 | `.superpowers/sdd/agent-workbench/qa/qa-results.json`（138 checks + meta 事件/截图清单）、`qa-run.log`、25 张 PNG |
| 门禁脚本 | `.superpowers/sdd/agent-workbench/qa-tools/run-gates-final.ps1`（逐条记录退出码/耗时到 `qa/gate-*.log` 与 `gate-results.json`） |

**LLM 安全边界（重要）**：
- 本机 `127.0.0.1:8787` 存在一个已运行的 **live** LLM 服务（`.env` 配置，上游 `hanly.fun`）。为避免正式 QA 触达真实上游，场景 A–H/J 一律先将 `prefs.llmAssist` 切换为关（"纯离线"）；场景 I 专门用 CDP `Fetch` 在请求阶段本地拦截 `*/api/health` 并返回 `{llm:{enabled:false,mode:"fallback"}}` 来验证无 key 回退（不触达本机服务）。
- 探索阶段（正式 QA 脚本运行前）的一次探针曾因未关闭 LLM 辅助，经 Vite 代理触发过 1 次 `/api/health` 与 1 次 `/api/suggest-reply`；此后已立即修正 QA 流程。**最终 QA 运行**元数据：`apiRequests=1`、`interceptedApiRequests=1`（仅场景 I 的本地拦截 `/api/health`）、`unfulfilledApiRequests=0`、`externalRequests=0`、`fetchPaused=3`（3 次 health 探测均被本地拦截，无业务 POST）。

**无头浏览器点击说明**：headless Edge 偶发丢失首次鼠标事件（QA 期间观察到个别点击未生效；与页面状态/产品逻辑无关）。QA 脚本对关键点击使用「可观察条件成立才继续、仅在条件未成立时重试」的 `clickUntil`（不会对切换按钮重复点击），并只在真实等待 450ms 内未出现 `response-pending` 时补点一次；计时仍以页面内探针为准。最终运行 138 项全部通过。

## 2. 最终门禁（2026-12-16 21:44 复跑，文档更新后）

| # | 命令 | 退出码 | 结果 | 日志 |
|---|---|---:|---|---|
| 1 | `npm run test:client -- --reporter=dot` | 0 | `Test Files 115 passed (115)`；`Tests 1107 passed (1107)`（含 t2–t6 新增/迁移测试；旧 1068 条保留） | `qa/gate-test-client.log` |
| 2 | `npm run test:server -- --reporter=dot` | 0 | `Test Files 18 passed (18)`；`Tests 180 passed (180)` | `qa/gate-test-server.log` |
| 3 | `npm run typecheck` | 0 | `typecheck:client` + `typecheck:server` 均 0 错误 | `qa/gate-typecheck.log` |
| 4 | `npm run build`（默认 TEMP） | **1**（环境） | `tsc -p tsconfig.json --noEmit` 通过；`vite build` transforming 162 modules 后在 `vite:esbuild-transpile` 报 `remove C:\Users\Administrator\AppData\Local\Temp\esbuild-<hash>: Access is denied` | `qa/gate-build.log` |
| 4b | `$env:TEMP=<qa/tmp>; $env:TMP=<qa/tmp>; npm run build` | 0 | 162 modules transformed；`dist/index.html 0.68 kB`、`dist/assets/index-BmSBuJHm.css 104.29 kB`、`dist/assets/index-Di6Z9vLw.js 697.64 kB`；`✓ built in 1.27s` | `qa/gate-build-temp-redirect.log` |
| 5 | `git diff --check` | 0 | 无输出（README 修改无空白错误；standalone/README.md 手工检查 0 行尾空白） | `qa/gate-diff-check.log`（0 字节） |

### 2.1 `npm run build` 环境问题（非产品代码错误，如实记录）

- 现象：默认 `TEMP=C:\Users\Administrator\AppData\Local\Temp` 下，`vite build` 通过 TypeScript 检查与 162 个模块转换后，esbuild 在清理超过约 1MB 的临时输出文件时被 Windows 拒绝（`Access is denied`）；重试 2 次仍稳定失败；残留 `esbuild-*` 文件可由 Node/资源管理器正常删除。
- 最小复现（不涉及本项目任何代码）：`node -e "const esbuild=require('./node_modules/vite/node_modules/esbuild'); esbuild.transform('const x=1;'+'//x'.repeat(500000),{loader:'ts'}).catch(e=>console.log(e.message))"` → `remove C:\Users\Administrator\AppData\Local\Temp\esbuild-...: Access is denied`；输入约 100KB 时正常。
- 对照：把 `TEMP`/`TMP` 指向工作区内目录（`D:\LLM模拟器\.superpowers\sdd\agent-workbench\qa\tmp`）后，同一 `npm run build` 成功（见 4b 与 `qa/dist-manifest.txt`）；同一环境下此前较小产物（animation-series QA 时 JS 641.75 kB / CSS 93.43 kB）的 `npm run build` 曾成功，本次产物增大（JS 697.64 kB / CSS 104.29 kB）后触发 esbuild 临时文件路径。
- 结论：`tsc --noEmit` 与 Vite 打包逻辑正常，失败源自**本机默认 Temp 目录与 esbuild 临时文件清理的交互**，不是 TS/Vite 配置或产品代码缺陷。本次未改 `vite.config.ts`/依赖（契约禁止）；在 TEMP 可写环境或重定向 TEMP 后 `npm run build` 通过。请 t8/t9 与发布流程复核该环境项，勿把它误判为产品构建失败。

## 3. 范围检查与文件哈希

- QA 前快照：`qa/pre-qa-git-status.txt`、`qa/pre-qa-git-diff-names.txt`、`qa/pre-qa-hashes.sha256`（332 个受控文件）。
- QA 结束后（文档更新前）逐文件复核 SHA-256：**产品文件变更 0、缺失 0**（仅 `README.md`、`standalone/README.md` 由本任务文档步骤修改）；详见 `qa/hash-check.txt`。
- 受保护文件未改：`src/features/llm-animation/*`、`src/features/animation-series/*`、`standalone/llm-process-animation.html`、`server/`、`shared/`、`tests/server/`、`package.json`/`package-lock.json`、`index.html`、`vite.config.ts`、既有 spec/plan 文本均未触碰；未新增依赖、未新增网络请求。
- 工作树中既有的 animation-series/auto-overlay 等未提交改动保持原样；本轮只新增/修改：`README.md`、`standalone/README.md`、`.superpowers/sdd/agent-workbench/qa/**`、`qa-tools/**`、`qa-report.md`、`task-qa-report.md`。未 commit/push。

## 4. 真实浏览器 QA 结果（138/138 PASS）

元数据（`qa/qa-results.json`）：`verdict=pass`、`total=138`、`passed=138`、`failed=0`、`screenshots=25`、`consoleErrors=0`、`exceptions=0`、`nonFaviconLogErrors=0`、`externalRequests=0`、`apiRequests=1`（场景 I 本地拦截 health）、`unfulfilledApiRequests=0`、`favicon404=13`（既有噪声，见 §7）。

按 `area` 字段统计：A=50、B=13、C=14、D=19、E=8、F=9、G=8、H=6、I=3、J=8，合计 **138**（与 `meta.summary.total=138` 一致）。其中 5 项 `GLOBAL.*` 的 `area` 为 `J`，已计入 J 的 8 项（J01、J02、J.scenario + 5 项 GLOBAL）；下表 GLOBAL 行仅为明细展示，不重复计入合计。

| 场景 | 检查数 | 覆盖内容 | 结果 |
|---|---:|---|---|
| A 新档主线 L1 | 50 | 标题/能力标签/新档摘要；进入主线自动动画浮层（ep1）→关闭写已看→概念卡排队→智力 1→2；准备阶段（不写 run、起始 Token 500 钱包、容量预览、文件卡未读/禁用原因/无正文、简报）；挂载/卸载/每件 1 格；开始任务 RunSnapshot（mountedTools/容量 8/tokenLimit 500）；5 动作进输入区；工具区只读/已挂载/历史/成本响应秒；文件卡选择聚焦；聚焦即时（≈123ms 无等待，+8 token/0 步）；`search_docs` 真实等待 0.8s（实测 804ms）+ 等待锁定/状态不变；schema 错误不等待不扣费；第二次搜索 0.8s（809ms）；曲线球第 2 步预警/第 3 步触发（旧索引过期）；说话 0.6s（624ms）最终答案；思考 0.9s（905ms）；提交二次确认→首次合格立即结算；满意度/构成/充值/结转/成长/能力标签/目标；落盘 `run:null`、`profile{840,76}`、best 82 分 2 星；复盘/习惯承诺回归；首次通关后重试进练习预算 160；下一关 L2 用已存钱包 840；ep2 动画→智力 3；L2 概念卡→智力 4；L1 练习 0 工具开始（容量 11、预算 160、无调用入口）；1024×768 运行布局；重置存档→智力 0/profile 500；刷新保持 | PASS |
| B 主线失败/撤回/重试 | 13 | 种子 profile `{700,66}` 快速模式；`search_docs` 0.8s 后撤回一步（退回一半 30→15、步数不退、工具回显/响应统计回滚、“你撤回了一步”、每局一次禁用）；失败结果默认复盘页签；切“本局结果”显示`未合格 · 本关不结算`、满意度 42/100、节余/充值/下一关起始`—`、钱包 700、无成长区；失败不写 profile/best；重试回准备仍 campaign（起始 700 钱包、挂载清空可重挂）；失败不消耗钱包 | PASS |
| C 练习模式边界 | 14 | 快速模式标准重玩 L1（预算 160/容量 13/钱包 900/不写 profile）；快速模式说话等待仍 604ms 且进度条静态；结果`练习模式 · 不结算 Token`、`—`、钱包 900、best 不变；今日挑战/无尽沙盒/专家/短训逐一验证准备与结果均练习展示、不写 profile/best；专家标签`专家 · 无建议 / 禁撤回`、挂 2 工具后动态容量 11、运行上下文 6/13（不压 6 格）、无建议条、撤回禁用；专家不写 run 快照 | PASS |
| D L3 代码子 Agent/文件区/挤出 | 19 | 种子 L1–L2 通关（容量 12、钱包 800、智力 13、episodes 全已看）；L3 准备：能力标签、7 项可挂载（含 `code_subagent` 子 Agent 标记/120T·3.0s/schema）、不支持工具锁定；挂 7 项→动态容量 5/占用 12/12/固定卡 7；文件卡未读且正文不在 DOM；`code_subagent` 调用（真实等待 3008ms、120 token、1 步、响应统计 3.0s/1 次、结果“子 Agent 诊断（候选）”进聊天/上下文/历史；`world` 前后完全一致、状态仍 playing、无结果层→不自动通关）；文件卡「读取」仅预填不发送；prefers-reduced-motion 下 `read_file` 仍 1017ms、进度静态；应用后 +40 token、卡转“已读”可定位、挤出控制台资料卡（“已不在上下文”）；已读定位高亮选中槽且不扣费；第二文件 1.0s；多次回显后已读文件卡转“已读 · 内容已不在上下文”、不提供动作/不泄漏正文；7 张挂载固定卡不被淘汰；全程不结算 | PASS |
| E L2 0 工具/低余额拒绝 | 8 | 种子钱包 5、L1 通关；L2 准备（起始 5 钱包、容量 11、读取禁用“准备阶段不可读取”、无正文）；0 工具开始（mountedTools=[]、tokenLimit 5、上下文 4/11）；未挂载 read_file 读取禁用并提示“需要先挂载 read_file”、无正文泄漏；0 工具空态与无调用入口；Token 不足：说话禁用与原因、聚焦被引擎拒绝即时提示“token 预算不够执行这个动作。”（无等待/不扣费/不计步）；退出 profile 仍 {5,44} | PASS |
| F 既有动画回归/重置 | 9 | 标题打开 7 集系列主页（新档仅 ep1 解锁、6 集锁定、应用篇入口、搜索）；选择应用篇写旧键；编辑器空提问中文校验+禁用应用、恢复后可用；CDP `setFileInputFiles` 上传本地 PNG → 显示 `qa-upload` + data URL 预览；生成并播放成功、重开编辑器仍保留图片；返回标题应用篇旧键不计智力（智力 0）、不改写存档；重置存档清旧键+7 个按集键、显示提示、摘要 500/0/—；刷新仍初始 | PASS |
| G L6 知识库 RAG | 8 | 种子 L1–L5 通关（容量 15、钱包 900、智力 13）；L6 准备（能力标签、仅 3 个 RAG 工具可挂、文件区 4 知识源未读+2 资料卡、正文不在 DOM、注明 RAG 流程）；挂 3 工具（动态容量 12）；`build_index` 1.0s（实测 1007ms，+60 token=40 工具价+2 源×10 索引费）→ 两份文档转“已索引”、其余未读；`vector_search` 0.8s（814ms，+20 token）→ 候选面板（policy-v2 相似度 0.499 等）可“查看答案”、未查看正文不泄漏；点击候选查看答案走 `view_chunk` 0.5s（513ms，+106 token=10+96）→ 正文进上下文槽（含灰度 5%/林岚）、文件卡转“已查看”、候选标记已查看、上下文 9/15；不自动结算；退出 profile 保持 {900,70} | PASS |
| H L5 准备容量满/1024 | 6 | 种子 L1–L4 通关（容量 14、钱包 777、智力 13）；挂 7 工具占满 14 格（剩余 0）；`send_message`/`deploy_release` 勾选框禁用且提示/aria 为“上下文已满：先卸载其他工具”；开始任务仍可用、无超容警告；卸载 ask_user 后解禁，挂 send_message 后再次满载禁用 deploy_release；1024×768 准备布局（三栏+底部属性区、无横向溢出、无 <1024 提示）；退出 profile 保持 {777,61} | PASS |
| I LLM 无 key 回退（本地拦截） | 3 | CDP Fetch 本地拦截 `/api/health` 返回 fallback：建议区显示“本地候选（离线）”、加载结束；说话 0.6s 等待后用户轮使用本地 fallback 台词；全程仅 3 次被拦截 health 探测，无 `/api/suggest-reply` / `/api/simulate-user` 业务 POST；0 console error | PASS |
| J v2→v3 迁移（含 5 项 GLOBAL，area=J） | 8 | 真实 localStorage 写入 v2 存档（含旧 run、L1 通关/解锁、概念卡）：加载后摘要 500/智力 1/—、已通关 1/6、继续上次禁用（旧 run 丢弃）、无坏档提示、未自动写回（version 仍 2）；任一偏好变更后写回 v3（version=3、profile {500,null}、run=null、best/解锁/概念卡保留）；GLOBAL：0 console error、0 未捕获异常、0 非 favicon 资源日志错误、0 远程请求（全部同源 `127.0.0.1:5183`；唯一 API 为场景 I 被本地拦截的 `/api/health`，无未拦截 API/业务 POST；favicon 404 记录为既有噪声 13 次） | PASS |
| GLOBAL（明细；已含于 J 的 8 项内，不重复计数） | 5 | 0 console error；0 未捕获异常；0 非 favicon 资源日志错误；0 远程请求（全部同源 `127.0.0.1:5183`；唯一 API 为场景 I 被本地拦截的 `/api/health`，无未拦截 API/业务 POST）；favicon 404 记录为既有噪声（13 次） | PASS |

### 4.1 真实等待实测（墙钟，页面内 MutationObserver 测 `response-pending` 出现→消失）

| 动作 | 公式/表值 | 实测 | 场景/位置 |
|---|---:|---:|---|
| 聚焦（即时） | 0（无等待） | ≈123ms 内完成状态落盘，`response-pending` 未出现 | A21 |
| 说话 | 0.6s | 624ms | A28 |
| 说话（快速模式） | 0.6s（不缩短） | 604ms（进度条 `--static`） | C04 |
| 思考 | 0.9s | 905ms | A30 |
| `search_docs`（灰度） | 0.8s | 804ms | A23 |
| `search_docs`（负责人） | 0.8s | 809ms | A26 |
| `code_subagent` | 3.0s | 3008ms | D09 |
| `read_file`（prefers-reduced-motion） | 1.0s（不缩短） | 1017ms（进度条 `--static`） | D13 |
| `read_file`（正常） | 1.0s | 1015ms | D16 |
| `build_index` | 1.0s | 1007ms | G04 |
| `vector_search` | 0.8s | 814ms | G05 |
| `view_chunk` | 0.5s | 513ms | G06 |
| schema 错误 / Token 不足拒绝 | 0（无等待） | `response-pending` 未出现、未扣费/未计步 | A25 / E06 |

### 4.2 Token 经济与满意度关键实测（场景 A）

- 首次合格结算（结果出现即原子保存，`run:null`）：满意度 **76/100**（成功 40.0 + 步数 16.0 + 响应 11.1 + 智力 2.3 + 质量 6.6 = 76.0）；本关已用 **112**；建议预算 160；节余 **388**（=500−112）；用户充值 **452**（=round(300+2×76)）；下一关起始/Token 余额 **840**；成长：上下文容量 10→11、新解锁工具“读取文件、写文件”、解锁下一关“把纪要变成发布说明”；best 82 分 2 星。存档 `profile={tokenWallet:840,lastSatisfaction:76}`、`progress.best['level-1']={total:82,stars:2}`、`run:null`、`unlocked` 含 `level-2`。
- 质量口径在结算明细中显式展示：`未核验 0（每条陈述去重、每条封顶 3） · fatal 0`、`幻觉 0`、`平均响应 0.78 秒`、`智力 2 / 13`、`步数 4 / 8（par 3）`（与 `qa/qa-results.json` A32 输入、截图 `08-result-settlement-1600x1000.png` 及落盘 `best.steps=4` 一致；`(8-4)/max(1,8-3)=0.8 → 步数分项 16.0`）。
- 首次通关后：重试进入练习（起始 160 建议预算、钱包 840 不变、存档快照不变、无重复发放）；下一关 L2 准备起始 840 钱包（未重复发放）；刷新/重进后档案/最佳成绩保持。
- 失败（场景 B）：`未合格 · 本关不结算`、满意度 42/100、节余/充值/下一关起始`—`、Token 余额 700、`profile` 仍 `{700,66}`、无 best；重试仍 campaign（起始 700 钱包、挂载清空可重挂）。
- 练习模式（场景 C）：标准重玩/今日挑战/沙盒/专家/短训结果全部为 `练习模式 · 不结算 Token`、`—`、钱包 900 不变、`profile={900,55}` 不变、主线 best 不变。

### 4.3 布局与响应式（真实几何测量）

- 1600×1000 准备/运行、1024×768 准备/运行均满足：唯一 `<main>`（`workbench-center`）+ 2 个 `<aside>`（`workbench-left`/`tools-panel`）+ 底部 `footer[aria-label="属性"]`；`documentElement.scrollWidth`/`body.scrollWidth` ≤ 视口宽（无横向溢出）；左/中/右三栏 `left.right ≤ center.x`、`center.right ≤ right.x`、`right.right ≤ 视口宽`；底部属性区全宽且底边在视口内；`viewport-warning` 为 `display:none`；运行阶段动作台 5 个页签在中央输入区内。
- 1600×1000 运行截图（`06-playing-1600x1000.png`、`10-practice-0tools-1600x1000.png` 等）与 1024×768 截图（`11-practice-1024x768.png`、`25-l5-prep-1024x768.png`）视觉抽查正常：聊天居中、左文件/上下文、右工具、底部两行属性区完整可见。

### 4.4 既有功能回归（浏览器 + 自动化）

- 浏览器覆盖：标题/关卡选择能力标签（6 关）、动画系列 7 集主页与锁定、应用篇编辑校验+本地图片上传+生成播放、自动浮层与概念卡排队（不同时叠加）、关闭才写已看、应用篇不计智力、重置清已看与存档、概念卡首次强制、结果弹层两页签/复盘/习惯承诺/得分星级、撤回一步（退一半 token/步数不退/每局一次）、曲线球预警与触发/旧索引过期、徽章条、快速模式（静态进度、不缩短等待）、专家模式规则、LLM 无 key 回退模拟、v2→v3 迁移。
- 自动化全量（115 文件/1107 测试）覆盖其余回归：应急修正（rescue）、失败验尸、习惯历史、沙盒/每日/短训/专家模式规则、RunSnapshot 恢复、取消等待清理、存档 sanitize/迁移/rejected、服务端 180 测试等。

## 5. 失败项

- **真实浏览器 QA**：最终运行 0 失败（138/138）。
- **门禁**：`npm run build` 在默认 TEMP 环境退出码 1（环境问题，见 §2.1）；其余门禁退出码 0。未发现产品代码/测试/类型失败。

## 6. 未覆盖项与限制说明（如实记录）

1. **「超容无法开始」防御路径**：真实关卡在准备阶段容量满时即禁用未挂载工具并给出原因（场景 H 验证 L5：7 工具+7 初始槽=14 容量满，`send_message`/`deploy_release` 禁用并提示“上下文已满：先卸载其他工具”；卸载后可挂、再挂再满）。正常真实关卡交互无法进入 `初始槽+挂载>容量` 的超容状态，因此 `prep-capacity-warning` 与禁用「开始任务」由容器级自动化测试（`tests/ui/workbenchIntegration.test.tsx` 自定义 11 槽关卡）覆盖，未能在真实关卡数据下用浏览器触发。
2. **LLM 无 key 回退**：本机存在 live LLM 服务，浏览器 QA 未触发真实上游；采用 CDP 本地拦截 `/api/health` 返回 fallback 模拟（场景 I），并保留 `tests/ui/llmClient.test.ts` 等自动化覆盖。场景 A–H/J 全程关闭 LLM 辅助；若需验证真实 provider，请按 README 已知限制在受控环境另行冒烟。
3. **应急修正（rescue）**：未单独做浏览器视觉验证（由自动化测试覆盖）。
4. **v1 迁移与坏档/超限/隐私模式**：由存档自动化测试覆盖；浏览器只覆盖 v2→v3 成功路径（场景 J）。
5. **失败结果默认页签**：失败时结果弹层默认打开「复盘」页签，结算区块位于「本局结果」页签（t6 已记录为已知行为）；QA 切换页签后验证结算内容。非缺陷，如需失败时默认展示结算区块可由 t9 评审后调整。
6. **favicon 404 噪声**：Vite dev 下浏览器每文档请求 `/favicon.ico` 返回 404，共 13 次（各次 reload）；仅 `Log` 资源 404，不是 console error、不是远程请求，按既有噪声记录。
7. **无头 Edge 点击偶发丢失**：见 §1 说明；已由 QA 脚本重试策略规避，最终运行成功；不是产品问题。
8. **构建环境**：见 §2.1。

## 7. 截图清单（`.superpowers/sdd/agent-workbench/qa/`）

| 文件 | 内容 |
|---|---|
| `01-title-1600x1000.png` | 新档标题页（500/智力 0/—、能力测试标签、LLM 辅助开关） |
| `02-auto-animation-1600x1000.png` | 进入主线自动弹出第 1 集概念动画浮层（概念卡排队） |
| `03-concept-card-1600x1000.png` | 关闭动画后排队出现 L1 概念卡（智力已刷新 1/13） |
| `04-prep-1600x1000.png` | 1600×1000 准备阶段：左文件/上下文、中简报/聊天、右工具库、底部属性区（智力 2/13） |
| `05-prep-mounted-1600x1000.png` | 准备阶段挂载 2 工具（动态 8 格/剩余 4、固定工具卡） |
| `06-playing-1600x1000.png` | 1600×1000 运行阶段：5 动作输入区、工具只读区、属性区 |
| `07-tool-wait-1600x1000.png` | `search_docs` 真实等待中的响应中进度与锁定态 |
| `08-result-settlement-1600x1000.png` | 首次合格结算：满意度 76/100、构成、节余 388、充值 452、下一关起始 840、成长 |
| `09-result-debrief-1600x1000.png` | 复盘页签（指标/习惯承诺）；与 `08` 同一次结果 |
| `10-practice-0tools-1600x1000.png` | L1 练习模式 0 工具运行（预算 160、容量 11、无调用入口） |
| `11-practice-1024x768.png` | 1024×768 运行布局（三栏+底部属性区、动作台 5 项） |
| `12-title-after-reset-1600x1000.png` | 重置存档后标题（500/0/—、清除已看键） |
| `13-failure-settlement-1600x1000.png` | 主线失败结算（未合格 · 本关不结算、满意度 42、`—`、钱包 700） |
| `14-practice-settlement-1600x1000.png` | 练习模式结算（练习模式 · 不结算 Token、钱包 900） |
| `15-l3-prep-mounted-1600x1000.png` | L3 准备：挂载 7 工具（含子 Agent、动态容量 5 格） |
| `16-l3-subagent-wait-1600x1000.png` | 代码子 Agent 真实等待（响应中 3.0s 进度、锁定+子 Agent 徽标） |
| `17-l3-subagent-result-1600x1000.png` | 代码子 Agent 结果：回显入聊天/上下文、工具页签、历史，world 未变 |
| `18-l3-evictions-1600x1000.png` | L3 多次回显后文件卡“已读 · 内容已不在上下文”与固定挂载卡 |
| `19-l2-0tools-1600x1000.png` | L2 0 工具：文件区“需要先挂载 read_file”、空工具区 |
| `20-series-1600x1000.png` | 系列主页（7 集、新档仅第 1 集解锁、应用篇入口、搜索） |
| `21-series-app-editor-1600x1000.png` | 应用篇编辑面板+上传图片（`qa-upload`）保留 |
| `22-l6-rag-candidates-1600x1000.png` | L6 建索引后候选面板（policy-v2 0.499 / policy-old 0.165、查看答案） |
| `23-l6-viewed-1600x1000.png` | L6 查看答案后（文件卡已查看、正文入上下文） |
| `24-l5-prep-capacity-full-1600x1000.png` | L5 准备容量满：send_message/deploy_release 禁用与原因 |
| `25-l5-prep-1024x768.png` | 1024×768 准备阶段与容量满禁用（右侧滚动） |

## 8. 复现命令

```powershell
# 1) dev server（QA 用独立端口；结束时停止）
npm run dev:client -- --port 5183 --strictPort --host 127.0.0.1
# 2) 真实浏览器 QA（会启动 Edge headless/CDP、写 qa/ 产物并清理 Edge）
node .superpowers\sdd\agent-workbench\qa-tools\qa-workbench.mjs
# 3) 门禁（含默认 TEMP 与重定向 TEMP 两次 build）
& .superpowers\sdd\agent-workbench\qa-tools\run-gates-final.ps1
```

- 本次 QA 结束后已停止 dev server；确认 `5183`/`9421` 端口关闭、无遗留使用测试 profile 的 Edge 进程；QA 临时目录与调试日志已清理（保留 `qa-run.log`、25 张截图、`qa-results.json`、门禁日志与 `pre-qa-hashes.sha256`/`hash-check.txt`）。
- 门禁日志：`qa/gate-test-client.log`、`gate-test-server.log`、`gate-typecheck.log`、`gate-build.log`（默认环境失败）、`gate-build-temp-redirect.log`（成功）、`gate-diff-check.log`、`gate-results.json`、`dist-manifest.txt`。

## 9. 文档更新

- `README.md`：新增「Agent 工作台重构（2026-12-16）」完整章节（布局/准备挂载/玩家属性/代码子 Agent/真实等待/Token 经济与满意度/存档 v3）；更新存档版本 3、玩法一览、工具解锁与每关支持矩阵、专家/作用域/快速模式/键盘/响应式、已知限制与参考（QA 证据）。
- `standalone/README.md`：新增 Agent 工作台重构摘要与接入状态（独立 HTML 未修改、应用篇/7 集/自动浮层不受影响、智力只读已看标记且应用篇不计）、工作台顶栏「推理动画」手动重看入口、附录 QA 证据引用。

## 10. 结论

- 产品功能、类型、客户端/服务端全量测试与真实浏览器 QA 均通过；文档已同步。
- 唯一保留项：默认 TEMP 下 `npm run build` 的 esbuild 临时文件清理权限问题（本机环境项，重定向 TEMP 后构建成功并产出 dist），已在 §2.1 给出复现与对照证据，供 t8/t9 与发布复核。
