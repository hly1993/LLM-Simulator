# posters/assets 素材清单（t2 · 2026-12-17）

> 执行：screenshot-engineer（t2）；范围：`posters/assets/**` 与 `.superpowers/sdd/poster-refresh/tmp/**`（已清理）与本文件。
> 未修改产品代码、测试、`posters/src/**`、`posters/export/**`、`posters/README.md`、`posters/render.mjs`，未修改任何既有 QA 证据，未 commit/push。
> 事实口径与素材清单依据：`.superpowers/sdd/poster-refresh/brief.md` §4、§2。

## 0. 速览（给 t3 / t4）

- `posters/assets/` 现有 **41 个 PNG**（无子目录、无临时文件、无旧素材）：
  - 工作台 21 张：17 张 1600×1000 + 4 张裁切件（`wb-attr-bar` 1600×74、`wb-tools-panel` 364×818、`wb-actions` 900×112、`wb-settlement-block` 872×258）。
  - 图形化动画 13 张：9 张 1600×1000 + 3 张 t10 画布帧 1570×805（E03、E07×2）+ 1 张 1024×768（`anim-series-1024`）。
  - 应用篇 7 张：全部 1600×1000。
- **旧素材 9 张已全部删除**：`game.png`、`game-effect.png`、`title.png`、`levels.png`、`debrief.png`、`anim-decode.png`、`anim-vision.png`、`anim-prefill.png`、`anim-output.png`。
- **清单内目标素材全部到位，无缺失**；3 张 QA 缺口的图（标题页、关卡选择、系列主页 1600×1000）已用当前开发服新采集补齐（详见 §2）。
- 所有文件均保持原始比例、未拉伸；除 4 张标注裁切件与 3 张 t10 画布帧外，其余均为整页截图。所有 PNG 已用 Pillow 打开校验并逐张人工目检（见 §8）。
- 禁用素材（**不要**跨目录引用）：
  - `.superpowers/sdd/agent-workbench/qa/01-title-1600x1000.png`（实际是 `IntroSequence` boot 屏，含 `8-SLOT CONTEXT`）、`02-auto-animation-1600x1000.png`（旧 4 幕文字卡概念播放器）、`20-series-1600x1000.png`、`21-series-app-editor-1600x1000.png`（旧 30 秒/4 幕系列页与旧应用篇）。
  - `.superpowers/sdd/graphical-animation-redesign/qa/ep03-*`、`ep07-*`（t10 修复前版本；E03/E07 请用 t10 帧，即本清单的 `anim-e03-transformer.png`、`anim-e07-kvcache.png`、`anim-e07-recompute.png`）。
  - `.superpowers/sdd/graphical-animation-redesign/qa/series-reduced-1600x1000.png`（带「减弱动态」提示条且 已看 7/7；本清单改用新采集的 `anim-series-home.png`）。

### 推荐主素材（按 brief §3 主题，供 t3/t4 直接取用）

| 海报 | 主体截图（首选） | 辅助/细节 |
|---|---|---|
| 01 Key Art | `wb-prep-mounted.png`（或 `wb-playing.png` / `wb-title.png`） | `wb-result-settlement.png`、`wb-settlement-block.png`、`wb-prep*.png` 系 |
| 02 Gameplay | `wb-playing.png`、`wb-tool-wait.png`、`wb-subagent-wait.png`、`wb-prep-mounted.png` | `wb-actions.png`、`wb-attr-bar.png`、`wb-tools-panel.png`、`wb-prep-l3-subagent.png`、`wb-prep-capacity-full.png`、`wb-subagent-result.png`、`wb-evictions.png`、`wb-rag-candidates.png`、`wb-result-*` |
| 03 Operations Map | `wb-level-select.png`（新采集，6 关 + 能力标签） | `wb-result-settlement.png`、`wb-result-debrief.png`、`wb-rag-candidates.png`、`wb-concept-card.png`、`wb-title.png` |
| 04 Animation | `anim-overview.png`、`anim-e01-attention.png`、`anim-e03-transformer.png`、`anim-e07-kvcache.png`、`anim-series-home.png` | 其余 `anim-e02/e04/e05/e06`、`anim-e07-recompute`、`anim-overview-app`、`anim-modal-auto`、`anim-series-1024`、`anim-app-*` |
| 05 Wide Hero | `wb-prep-mounted.png`、`wb-playing.png`、`wb-title.png` | `wb-attr-bar.png`、`anim-e01-attention.png`、`anim-e03-transformer.png`、`anim-e07-kvcache.png`、`anim-overview.png`、`anim-app-vision.png`、`anim-app-decode.png`、`anim-series-home.png` |

### 未能采集的素材及原因 / 替代

- 无必须项缺失。以下为**刻意不采用**（非缺失）：
  - 开场 boot 屏（`01-title`）：仍含产品残留 `8-SLOT CONTEXT`（`src/ui/IntroSequence.tsx:194`，不在海报任务内修），且新采集已跳过开场；**任何海报不得出现该画面/字样**。
  - 旧文字卡动画帧（agent-workbench `02/20/21`、旧 `anim-*`）：已被图形化重做版本取代，旧文件已删。
- 若 t4 不想用 `wb-level-select.png`：海报 03 可保持纯文字地图（旧 03 即纯文字，无硬依赖）；也可用 `wb-result-settlement.png` / `wb-result-debrief.png` 作为结果区配图。
- 若 t4 不想用 `anim-series-home.png`：可用 `anim-overview.png`（standalone 总览页，9 个播放器）或 `anim-modal-auto.png`（游戏内自动推荐浮层）替代。
- `anim-app-editor.png` 是可选素材：画面中「当前图片」文件名为 QA 测试名 `qa-upload-de`，且提问/回答是 QA 上传测试的「橘猫」文案；若海报需要展示编辑器，建议放小窗或改用 `anim-app-cat.png`/`anim-app-vision.png`（不构成阻塞）。

---

## 1. 来源与清洗

### 1.1 来源类型

| 来源类型 | 目录 | 说明 |
|---|---|---|
| QA 复制 | `.superpowers/sdd/agent-workbench/qa/` | 工作台重构验收 QA 的 1600×1000 截图（经 brief §7.4 确认与当前实现一致；未改动 QA 文件） |
| QA 复制 | `.superpowers/sdd/graphical-animation-redesign/qa/`（含 `qa/t10/`） | 图形化动画重做后的最新 1600×1000 帧；E03/E07 用 `qa/t10/` 修复后帧（1570×805 画布） |
| 裁切 | 从上表同名 QA 截取（无缩放，1:1 像素） | 仅 4 张裁切件，矩形见下表 |
| 新采集 | 当前工作树 `vite dev`（见 §2） | `wb-title.png`、`wb-level-select.png`、`anim-series-home.png` |

### 1.2 旧素材清理（已完成）

从 `posters/assets/` 删除以下 9 个过期文件（brief §4.5）：

`game.png`（旧三栏 HUD 4/8）、`game-effect.png`（旧 HUD+HOLO）、`title.png`（旧 `8-SLOT CONTEXT`）、`levels.png`（旧五关）、`debrief.png`（旧复盘弹层）、`anim-decode.png`、`anim-vision.png`、`anim-prefill.png`、`anim-output.png`（均为图形化重做前应用篇帧）。

清理后 `posters/assets/` 仅包含本清单 §3–§5 的 41 个最新 PNG。**再次提醒**：`posters/src/*.html` 与 `posters/README.md` 里的旧 `assets/*.png` 引用需由 t3/t4（HTML）与 t5（README）更新，t2 未改这些文件。

---

## 2. 新采集记录（fresh capture）

- **页面**：当前工作树 Vite dev，`http://127.0.0.1:5188/`（`node node_modules/vite/bin/vite.js --host 127.0.0.1 --port 5188 --strictPort`；未改产品源码）。
- **浏览器**：Microsoft Edge headless（`C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe`）+ CDP（端口 9431，临时用户数据目录，采集后已删除）；Node v26.13.1。
- **视口**：1600×1000，`deviceScaleFactor=1`，`mobile=false`；`prefers-reduced-motion` 显式模拟 `no-preference`（headless Edge 本机默认报告 `reduce`，与 QA 脚本一致处理，以避免「减弱动态」提示条；存档 `reduceMotion=false`）。
- **采集时间**：2026-12-17T00:35:19Z – 00:35:30Z（Asia/Shanghai 08:35:19–08:35:30）。
- **命令**：
  1. `node node_modules/vite/bin/vite.js --host 127.0.0.1 --port 5188 --strictPort`（后台，采集后已停止）
  2. `node .superpowers/sdd/poster-refresh/tmp/capture-fresh.mjs`（临时脚本，任务结束已删除；步骤：设种子 → 重载 → 截标题 → 点「选择关卡」截关卡选择 → 返回标题 → 点「推理动画」等待自动播放至约 5.6/10.0s 截系列主页）
- **种子数据**（存档 v3，写入 `localStorage['llm-agent-sim/save']`；并设 `llm-agent-sim/intro-seen=1` 跳过开场；**不设**任何 `animation-series-seen/*`，不设 `game-animation-seen`）：
  - `progress.unlocked = ['level-1'…'level-6','sandbox']`；6 关 `best` 均为 `{stars:1,total:30,steps:4,tokens:120}`；`sandbox {best:0,runs:0}`；`seenIntro:true`；`seenConceptCards` 6 张全见；无 habit。
  - `prefs = {sound:false, reduceMotion:false, detailMode:false, llmAssist:false, quickMode:false}`（LLM 辅助关，纯离线；采集过程无任何 `/api/*` 调用）。
  - `profile = {tokenWallet:900, lastSatisfaction:72}`；`run = null`。
- **页面自检探针（采集脚本内）**：
  - 标题页：`CONTEXT 10–16`、`能力测试：幻觉抑制 / 接地`、`Token 余额 900 · 智力 6 · 上次满意度 72`、`已通关 6 / 6`、无 notice、无开场覆盖层、无 `8-SLOT`/`8 格` 文本、无横向溢出（1600×1000）。
  - 关卡选择：`六个真实任务，一条内部管线`、`CLEARANCE 6/6 · SANDBOX READY`、6 个主线节点 + 沙盒全部 `data-unlocked="true"`、逐关能力标签齐全、无 `8-SLOT`/`8 格`/`五个真实任务`。
  - 系列主页：`已解锁 7 / 7 · 已看 0 / 7`；7 集 chips 时长 53/53/53/47/46/52/54 秒全部 `unseen`；应用篇入口 `多模态大模型如何读懂一张图 · 7 幕 · 108 秒` `unseen`；搜索框 placeholder `搜索概念：注意力 / Transformer / KV Cache`、状态 `共 7 集`；默认选中第 1 集《注意力机制：模型如何"看重点"》（概念 01/07 · 53 秒 · 6 幕）；播放器 `data-anim-kind=concept`、`data-reduced=false`，截图时 `data-t≈5.6`、播放中。
- **控制台/网络**：无 console error、无 JS 异常、无 `/api/*` 请求；仅 `favicon.ico` 404（Vite dev 无 favicon，无影响）。
- **既有 QA 证据**：未改动（`agent-workbench/qa/**`、`graphical-animation-redesign/qa/**` 只读）。

---

## 3. 工作台素材（21 张）

> QA 复制来源根：`.superpowers/sdd/agent-workbench/qa/`（下表「源文件」均相对此目录；「新采集」除外）。
> 所有整页图均为 1600×1000，保持原尺寸；未含任何需要裁掉的旧角标/旧说法（`8-SLOT`/`8 格`/旧三栏 HUD 均无）。

| 目标文件 | 来源 / 源文件 | 原尺寸 → 目标尺寸 · 裁切 | 内容摘要（关键数字为画面实际文本） | 对应海报 | 旧角标 |
|---|---|---|---|---|---|
| `wb-prep.png` | QA 复制 `04-prep-1600x1000.png` | 1600×1000 → 1600×1000 | OP-01《值班问答》准备阶段初始：左文件区 2 项（知识库索引·发布政策 / 旧记忆摘要）+ 上下文窗口 `4/10`（系统/用户/外部/记忆 4 槽）；中任务简报「你是团队知识库助手，新同事来问发布流程」+ 准备说明（挂载占 1 格、准备阶段不消耗 Token）；右工具库 12 项，仅检索知识库/询问用户可勾选，其余 10 项标「本关不支持该工具」（含代码子 Agent 120T·3.0s）；底栏 `上下文 4/10 · 推理速度 1.0x · 智力 2/13 · Token 余额 500 · 本关可用 500（上限 500 · 建议 160）· 上次满意度 —` | 01、02、03 | 无 |
| `wb-prep-mounted.png` | QA 复制 `05-prep-mounted-1600x1000.png` | 1600×1000 → 1600×1000 | 同 L1 准备阶段，已挂载 2 件（检索知识库 30T·0.8s、询问用户 20T·0.6s，均勾选）；左上下文窗口 `6/10`，固定挂载卡 2 张（`工具 · 固定`、`占 1 格 · 不可淘汰`）+ 系统/用户槽；右工具库 12 项；底栏 `上下文 6/10`、Token 500 / 建议 160 | 01、02、05（主视觉首选） | 无 |
| `wb-prep-l3-subagent.png` | QA 复制 `15-l3-prep-mounted-1600x1000.png` | 1600×1000 → 1600×1000 | OP-03《把红变绿》准备阶段已挂载 7 件：检索知识库/询问用户/读取文件/写文件/运行测试/应用补丁/代码子 Agent（`子 Agent` 徽标、120T·3.0s）；左上下文窗口 `12/12`（固定卡 7 张 + 其他）；右下「已选 7 件 / 动态容量 5 格 / 剩余 0 格」；底栏 `上下文 12/12 · 智力 13/13 · Token 余额 800 · 本关可用 800（上限 800 · 建议 600）· 上次满意度 72` | 02 | 无 |
| `wb-prep-capacity-full.png` | QA 复制 `24-l5-prep-capacity-full-1600x1000.png` | 1600×1000 → 1600×1000 | OP-05《上线前半小时》准备阶段已挂载 6 件（含代码子 Agent）；上下文窗口 `14/14`；未挂载的「发送消息」「发布上线」行显示禁用提示 `上下文已满：先卸载其他工具`；底栏 `上下文 14/14 · 智力 13/13 · Token 余额 777 · 本关可用 777（上限 777 · 建议 850）· 上次满意度 61` | 02（可选） | 无 |
| `wb-playing.png` | QA 复制 `06-playing-1600x1000.png` | 1600×1000 → 1600×1000 | OP-01 运行阶段：中央 5 动作页签（聚焦观察/思考/说话/调用工具/记忆整理，说话为当前页）+ 预测模块/自由输入；左文件与上下文（挂载固定卡 2 张 + 系统/用户槽，总占用 `6/10`）；右「已挂载工具 · 固定」2 件 + 只读工具库；底栏第一行 `上下文 6/10 · 推理速度 1.0x · 智力 2/13 · Token 余额 500 · 本关可用 500（上限 500 · 建议 160）· 上次满意度 —`，第二行 `注意力 4 点 · TOKEN 0/160 · 步数 0/8 · 把握 25 · 信任 25 · 风险 0` | 01、02、05（重要） | 无 |
| `wb-tool-wait.png` | QA 复制 `07-tool-wait-1600x1000.png` | 1600×1000 → 1600×1000 | `search_docs` 真实等待中：中央进度条 `响应中 · 调用工具 · 检索知识库 · 预计 0.8 秒`；动作页签/输入区锁定（「等待响应中…」，右列「调用」按钮禁用）；工具页签 检索知识库 30T·0.8s / 询问用户 20T·0.6s；JSON 调用 `{"query":"灰度"}`，提示 `将调用 检索知识库：query = 灰度`；底栏 `上下文 6/10 · Token 余额 500 · 本关可用 492（上限 500 · 建议 160）· TOKEN 8/160 · 步数 0/8 · 把握 33 · 信任 27 · 风险 0` | 02（重要） | 无 |
| `wb-subagent-wait.png` | QA 复制 `16-l3-subagent-wait-1600x1000.png` | 1600×1000 → 1600×1000 | OP-03 运行，代码子 Agent 等待：`响应中 · 调用工具 · 代码子 Agent · 预计 3.0 秒`；工具页签「代码子 Agent」120T·3.0s + `子 Agent` 徽标；参数 `{"request":"诊断 theme toggle 为什么点了没反应"}`；右列已挂载工具（7 项，含代码子 Agent）；底栏 `上下文 12/12 · 智力 13/13 · Token 余额 800 · 本关可用 800（上限 800 · 建议 600）· 上次满意度 72 · TOKEN 0/600 · 步数 0/12 · 把握 25 · 信任 55 · 风险 5` | 02（重要） | 无 |
| `wb-subagent-result.png` | QA 复制 `17-l3-subagent-result-1600x1000.png` | 1600×1000 → 1600×1000 | 代码子 Agent 结果回显：聊天流 `工具 ✓ 子 Agent 诊断（候选）（占 1 格上下文）`；效果卡 `工具 代码子 Agent 成功`；最近调用 `1. code_subagent ✓`；右列调用历史 `第 1 步 code_subagent ✓ 子 Agent 诊断（候选）`；底栏 `Token 余额 800 · 本关可用 680（上限 800 · 建议 600）· TOKEN 120/600 · 步数 1/12 · 把握 19 · 信任 55 · 风险 5` | 02（可选） | 无 |
| `wb-evictions.png` | QA 复制 `18-l3-evictions-1600x1000.png` | 1600×1000 → 1600×1000 | L3 多次回显后：左文件卡 `src/theme.ts 已读 · 内容已不在上下文`、`控制台片段/CI 面板/上次会话备忘 已不在上下文`、`src/theme.test.ts 已读`（可定位）；上下文窗口 `12/12` 内为「失败用例: theme.test.ts 的两条 toggle 用例」「#03 系统 CI 日志刷屏了」「#04 系统 CI 日志（刷屏）」「#05 用户 值班同学 · 阿凯」；聊天流 `系统 ⚠ 世界变了：CI 日志刷屏了。…必然挤掉一格依据。`；底栏 `TOKEN 200/600 · 步数 3/12 · 把握 11 · 信任 52 · 风险 5` | 02（可选） | 无 |
| `wb-rag-candidates.png` | QA 复制 `22-l6-rag-candidates-1600x1000.png` | 1600×1000 → 1600×1000 | OP-06《知识库》运行：左文档（发布政策 v2.1 现行 / v0.9 已归档 已索引；值班表 2025 旧版 / CHANGELOG 2.0.0 / 知识库索引 / 上次会话备忘 未读）；调用 `vector_search` 参数 `{"query":"灰度比例 发布负责人"}`；右下结果卡 `VECTOR // 候选答案 2 CHUNKS` → `#1 发布政策 v2.1（现行）0.499`（查看 106T / 查看答案）、`#2 发布政策 v0.9（已归档）0.165`；右列已挂载 3 工具（建立索引/向量检索/查看答案）；底栏 `上下文 8/15 · 智力 13/13 · Token 余额 900 · 本关可用 820（上限 900 · 建议 500）· TOKEN 80/500 · 步数 2/9 · 把握 37 · 信任 55 · 风险 0` | 02、03（可选） | 无 |
| `wb-result-settlement.png` | QA 复制 `08-result-settlement-1600x1000.png` | 1600×1000 → 1600×1000 | **示例**首次合格结算弹窗：`交付通过`、RATING A、总分 82（LIVE 82）★★☆；`已结算 · 用户已充值`；`用户满意度 76/100`（成功 40.0/40 · 步数 16.0/20 · 响应 11.1/15 · 智力 2.3/15 · 质量 6.6/10）；`本关已用 TOKEN 112 · 建议预算 160 · 节余 388 · 用户充值 452 · 下一关起始余额 840 · TOKEN 余额 840`；成长：`上下文容量 10 → 11`、`新解锁工具：读取文件、写文件`、`解锁下一关：把纪要变成发布说明`；目标清单 8 项（7 ✓ / 1 ✗）；按钮 重试 / 下一关 / 回大厅 | 01、02、03（重要；数字标注「示例」） | 无 |
| `wb-result-debrief.png` | QA 复制 `09-result-debrief-1600x1000.png` | 1600×1000 → 1600×1000 | 同一局结算「复盘」页签（**示例**）：指标网格（接地率 100%、幻觉次数 0、未核验表述 0、token 效率 4.46、工具正确率 100%、schema 错误 0、上下文压力 100%、澄清次数 0、提问命中率 —、返工次数 0、验证深度 0/2、核对覆盖率 1、检索精度 —、隐藏目标揭示 —、步数 vs 标准 1、曲线球应对 通过、徽章 5/8）；习惯建议「这一局没有需要改的地方。」；徽章墙（先查后说/零幻觉/一次就成/省着花(未获得)/窗口干净/迭代验证/句句可核/先问后做）；「下次改一个习惯」 | 02、03（可选） | 无 |
| `wb-result-failure.png` | QA 复制 `13-failure-settlement-1600x1000.png` | 1600×1000 → 1600×1000 | **示例**失败结算：`交付失败`、RATING F、总分 44；`未合格 · 本关不结算`；`用户满意度 42/100`（成功 0.0/40 · 步数 20.0/20 · 响应 15.0/15 · 智力 1.2/15 · 质量 6.3/10）；`本关已用 TOKEN 15 · 建议预算 160 · 节余 — · 用户充值 — · 下一关起始余额 — · TOKEN 余额 700`；目标清单多项未通过；按钮 重试 / 回大厅 | 02、03（可选） | 无 |
| `wb-result-practice.png` | QA 复制 `14-practice-settlement-1600x1000.png` | 1600×1000 → 1600×1000 | **示例**练习模式结算：`练习模式 · 不结算 Token`、`交付失败` RATING F 总分 50；`用户满意度 45/100`（成功 0.0/40 · 步数 20.0/20 · 响应 12.0/15 · 智力 6.9/15 · 质量 6.5/10）；`本关已用 TOKEN 13 · 建议预算 160 · 节余/充值/下一关 — · TOKEN 余额 900` | 02、03（可选） | 无 |
| `wb-concept-card.png` | QA 复制 `03-concept-card-1600x1000.png` | 1600×1000 → 1600×1000 | 概念卡弹层（OP-01）：「接地：说得出处的话」；OBJECTIVE 01 上下文里没有的，别断言 / 02 检索/聚焦才能把依据带进窗口 / 03 旧记忆会过期，不是依据；THREAT「凭记忆答『灰度 20%』——窗口里根本没有这条。」；TOOLKIT「用 search_docs 拿到政策正文，再回答比例和负责人。」；底部 开始 DEPLOY / 跳过简报；背景为运行中工作台（模糊） | 02、03（可选） | 无 |
| `wb-title.png` | **新采集**（见 §2） | 1600×1000 → 1600×1000 | 标题页：`AGENT INTERNALS 2.0` / `AGENT INTERNALS`；顶栏 `AGENT OS 2.0 // NOMINAL · USER LINK ● · OPS LINK · STABLE · CONTEXT 10–16`；slogan「你扮演 LLM：真实 LLM 扮演你的用户。…」；`能力测试：幻觉抑制 / 接地`；`Token 余额 900 · 智力 6 · 上次满意度 72`；按钮 进入运行时 / 今日挑战 / 选择关卡 / 推理动画 / 继续上次(禁用) / 重置存档；开关 `LLM 辅助：关（纯离线）` / 详细模式：关 / 快速模式：关 / 重看开场；`已通关 6/6 · 沙盒最高 0 · 沙盒轮次 0`；无「存档已重置」提示、无开场层 | 01、03、05（可选） | 无（已核验无 `8-SLOT`/`8 格`） |
| `wb-level-select.png` | **新采集**（见 §2） | 1600×1000 → 1600×1000 | 选择关卡：`六个真实任务，一条内部管线`；`SELECT NODE · CLEARANCE 6/6 · SANDBOX READY`；`Token 余额 900 · 智力 6 · 上次满意度 72`；6 个主线节点 OP-01..OP-06（值班问答 / 把纪要变成发布说明 / 把红变绿 / 客户只说了一半 / 上线前半小时 / 知识库）+ `ENDLESS OPS 无尽夜班`，全部解锁，均 `★☆☆ 30 分`；逐关能力标签（幻觉抑制 / 接地；指令遵循 / 引用保真 / 上下文管理；工具调用 / 迭代验证；澄清 / 隐藏约束；综合交付 / 指令遵循 / 抗注入；检索 / RAG / 版本判断）；卡片底部概念卡标签；CHALLENGE MODES：今日挑战 / 专家关卡(下拉「值班问答」)+专家模式 / 短训 4 项；右上 推理动画 / 返回标题 | 03、05（可选） | 无（已核验无 `8-SLOT`/`8 格`/`五个真实任务`） |
| `wb-attr-bar.png` | 裁切 `06-playing-1600x1000.png` | 1600×1000 → 1600×74；矩形 `(x0=0, y0=914, x1=1600, y1=988)` | 底部属性条（1:1 全宽）：`上下文 6/10 · 推理速度 1.0x · 智力 2/13 · Token 余额 500 · 本关可用 500（上限 500 · 建议 160）· 上次满意度 —`；右段 `注意力(4点) · TOKEN 0/160 · 步数 0/8 · 把握 25 · 信任 25 · 风险 0` + 事件时间线按钮 | 02、05 | 无 |
| `wb-tools-panel.png` | 裁切 `05-prep-mounted-1600x1000.png` | 1600×1000 → 364×818；矩形 `(1236, 104, 1600, 922)` | 右列 `TOOLS // 工具区`（准备阶段 · 可挂载）：`工具库（本关支持工具） 12`；检索知识库（已勾选，30T·0.8s）、询问用户（已勾选，20T·0.6s）均带「占 1 格上下文 · 进关后固定」；其余 10 项含读取/写文件、运行测试、应用补丁、代码子 Agent（120T·3.0s）、发送消息、发布上线、建立索引、向量检索、查看答案，均标「本关不支持该工具」 | 02 | 无 |
| `wb-actions.png` | 裁切 `06-playing-1600x1000.png` | 1600×1000 → 900×112；矩形 `(328, 396, 1228, 508)` | 中央 5 动作页签行：① 聚焦观察（看全文 / 信任 / 细节）② 思考（换取把握度）③ 说话（组织输出，可能幻觉；当前页高亮）④ 调用工具（改变世界，回显占槽）⑤ 记忆整理（压缩或丢弃槽位）；下方 `说话 ALT+1` / `工具 JSON ALT+2` 切换条 | 02 | 无 |
| `wb-settlement-block.png` | 裁切 `08-result-settlement-1600x1000.png` | 1600×1000 → 872×258；矩形 `(356, 290, 1228, 548)` | 结算框（**示例**）：`结算 // SETTLEMENT`、`已结算 · 用户已充值`、`用户满意度 76 / 100` 与 5 项构成（成功 40.0/40 · 步数 16.0/20 · 响应 11.1/15 · 智力 2.3/15 · 质量 6.6/10）；`本关已用 TOKEN 112 · 建议预算 160 · 节余 388 · 用户充值 452 · 下一关起始余额 840 · TOKEN 余额 840`；成长：`上下文容量 10 → 11`、新解锁工具：读取文件、写文件、解锁下一关 | 01、02 | 无 |

---

## 4. 7 集机制动画素材（13 张）

> QA 复制来源根：`.superpowers/sdd/graphical-animation-redesign/qa/`（`t10/` 前缀 = `qa/t10/`）。
> 系列页整图均带真实系列头：标题「LLM 基础概念短片系列」、搜索框、7 集 chips（真实时长 53/53/53/47/46/52/54 秒）、独立应用篇入口「7 幕 · 108 秒」；各帧顶部「已看 N/7」为 QA 当时状态（不构成旧说法）。画布内均为新图形化机制示意图，无旧文字卡/旧四幕。

| 目标文件 | 来源 / 源文件 | 原尺寸 → 目标尺寸 · 裁切 | 内容摘要 | 对应海报 | 旧角标 |
|---|---|---|---|---|---|
| `anim-e01-attention.png` | QA `ep01-attention-s3-softmax-weights-mid.png` | 1600×1000 → 1600×1000 | E01《注意力机制》第 3/6 幕「权重」：3×3 分数矩阵（猫/追/狗）→ softmax 曲线 → 权重 0.57 / 0.14 / 0.29、Σ = 1.00；字幕「03 / 06 03 · softmax 权重 归一化后得到注意力权重 0.57、0.14、0.29，合计 1.00…」；顶部 已看 1/7，应用篇 未看 | 04 主/三连、05 | 无 |
| `anim-e02-self-attention.png` | QA `ep02-self-attention-s3-multi-head-split-mid.png` | 1600×1000 → 1600×1000 | E02《自注意力与多头注意力》第 3/6 幕「分头」：5×5 分数矩阵（猫/追/狗/在/跑）→ head1 / head2 / head3 三色弧线；字幕「head 1 偏爱相邻词，head 2 关注动作搭配，head 3 盯住远距离的指代…」；顶部 已看 2/7 | 04（可选） | 无 |
| `anim-e03-transformer.png` | QA `t10/e03-transformer-block-t6.6.png` | 1570×805 → 1570×805（t10 修复后画布帧，无页面外壳） | E03《Transformer 架构》第 2/6 幕「块内部」：输入 x 向量 → Attention → Add & Norm → FFN → Add & Norm，两条残差旁路（⊕ 与「旁路」标注）自下绕过子层汇入；顶栏 `LLM 基础概念 · 03 / 07`、`Transformer 架构 · Architecture`、`02 / 06 · 块内部` | 04 主/三连、05 | 无 |
| `anim-e04-tokens.png` | QA `ep04-tokens-embeddings-s2-embedding-lookup-mid.png` | 1600×1000 → 1600×1000 | E04《词元与嵌入》第 2/5 幕「查表」：嵌入表 T01–T08 × d1–d10（d_model = 10），查表抽出「小猫」→ 向量条、「追」→ 向量条；字幕「拿着编号去嵌入表查表：把对应的那一行整行取出来，展成一条向量。」；顶部 已看 4/7 | 04（可选） | 无 |
| `anim-e05-position.png` | QA `ep05-positional-encoding-s2-position-waves-mid.png` | 1600×1000 → 1600×1000 | E05《位置编码：词序从哪里来》第 2/5 幕「位置波」：位置 0–3 四条 sin 正弦波 + 右侧位置向量条 + 相位圆盘（sin/cos 坐标）；字幕「位置波 右侧的相位圆盘不断旋转…sin 与 cos 交替给出坐标。」；顶部 已看 5/7 | 04（可选） | 无 |
| `anim-e06-ffn.png` | QA `ep06-ffn-residual-layernorm-s2-layernorm-dist-mid.png` | 1600×1000 → 1600×1000 | E06《前馈网络、残差与层归一化》第 2/6 幕「归一化」：x 向量 → LayerNorm 直方图聚拢（μ/σ 指针、标准范围阴影）→ LN(x)；字幕「LayerNorm 柱形逐渐聚拢到标准范围内，均值指针归零、方差指针归一。」；顶部 已看 6/7 | 04（可选） | 无 |
| `anim-e07-kvcache.png` | QA `t10/e07-cache-reuse-t6.7.png` | 1570×805 → 1570×805（t10 修复后画布帧） | E07《KV Cache 与自回归生成》第 3/6 幕「复用」：词元 春/风/吹/来/花 + 复用 Q → 橙色 KV 复用弧线 → 6 层 × 6 列 KV 网格（旧列固定、新列 06 高亮）；`步 2`、`列 6`、`只写新列`；输出 001 花 / 002 开；`03 / 06 · 复用` | 04 主/三连首选、05 | 无 |
| `anim-e07-recompute.png` | QA `t10/e07-recompute-vs-cache-t6.7.png` | 1570×805 → 1570×805（t10 修复后画布帧） | E07 第 4/6 幕「对比」：左「无缓存（每步重算）」步 1–3 各重算 4/5/6 块、合计 **15 块**；右「KV 缓存（只算新的）」步 1–3 各 1 块、合计 **3 块**；底部计算量条对比；`04 / 06 · 对比` | 04（可选，对比直观） | 无 |
| `anim-overview.png` | QA `overview-1600x1000-top.png` | 1600×1000 → 1600×1000 | 全部动画总览页（`standalone/all-animations.html`）顶部：`AGENT INTERNALS // ANIMATION ARCHIVE`、`推理动画总览`、副标题「一页查看全部动画：LLM 基础概念短片系列（7 集 · 每集 46–54 秒 · 5–6 幕）与应用篇《多模态大模型如何读懂一张图》的 2 个内容预设…」；chips `7 集基础概念短片 / 1 集应用篇 / 2 个应用预设 / 共 9 个动画`；`全部播放 / 全部暂停`；`SERIES // LLM FOUNDATIONS · 基础概念短片`；EPISODE 01/02/03 卡片（注意力 53 秒 6 幕 / 自注意力 53 秒 6 幕 / Transformer 53 秒 6 幕）与分幕按钮、播放控件 | 04、05（强烈推荐） | 无 |
| `anim-overview-app.png` | QA `overview-1600x1000-app.png` | 1600×1000 → 1600×1000 | 总览页应用篇区：`APPLICATION // 多模态读图 · 同一流程 · 两种预设`、`应用篇 · 多模态大模型如何读懂一张图`；APPLICATION 01/02 月夜灯塔 与 APPLICATION 02/02 橘猫窗台（各 `7 幕 · 约 108 秒 · 预设`）；两个播放器的分幕 01–07、播放/上一幕/下一幕/重播/速度/时间；上方可见总控条 | 04（可选） | 无 |
| `anim-series-home.png` | **新采集**（见 §2） | 1600×1000 → 1600×1000 | 游戏内系列主页：`已解锁 7 / 7 · 已看 0 / 7`；7 集 chips 真实时长 53/53/53/47/46/52/54 秒（均已解锁、未看）；独立应用篇入口 `应用篇 · 多模态读图 / 多模态大模型如何读懂一张图 · 7 幕 · 108 秒 / 未看`；搜索框（placeholder `搜索概念：注意力 / Transformer / KV Cache`、`共 7 集`）；默认第 1 集《注意力机制：模型如何"看重点"》（概念 01/07 · 53 秒 · 6 幕）+ 自动播放中的 QKV 向量图形（5.6 / 10.0 s，分幕 01–06） | 04、05 | 无 |
| `anim-modal-auto.png` | QA `modal-auto-ep1-1600x1000.png` | 1600×1000 → 1600×1000 | 进关自动推荐浮层：`OPTIONAL BRIEFING · 推理动画` + `LLM 基础概念短片系列` + `第 1 / 7 集 · 注意力机制：模型如何"看重点"`；7 集 chips + 应用篇入口；第 01/06 幕「词元」播放器（2.0 / 10.0 s）；`关闭并继续`；底部 ESC 提示；背景为工作台（暗化） | 04（可选「不打断当前局/自动推荐」） | 无 |
| `anim-series-1024.png` | QA `series-1024x768-top.png` | 1024×768 → 1024×768 | 1024×768 系列页顶部（小窗布局）：`已解锁 7 / 7 · 已看 7 / 7`；搜索框；7 集 chips（03 Transformer 选中，53 秒）；应用篇入口未看；Transformer 详情（概念 03/07 · 53 秒 · 6 幕）+ 播放器 01/06 幕「输入」 | 04（仅小尺寸窗口，不要放大成主图） | 无 |

> E03/E07 的 `qa/ep03-*`、`qa/ep07-*` 是 t10 修复前版本，本清单未采用。

---

## 5. 应用篇素材（7 张）

> QA 复制来源根：`.superpowers/sdd/graphical-animation-redesign/qa/`。均为图形化重做后的应用篇「月夜灯塔 / 橘猫窗台 / 自定义 / 单 token」与编辑器；教学示意数字（29 token / 16 patch / 12 步 / KV 246 等）**仅属于应用篇·月夜灯塔**，不要写成 7 集概念短片数据。

| 目标文件 | 来源 / 源文件 | 原尺寸 → 目标尺寸 | 内容摘要 | 对应海报 | 旧角标 |
|---|---|---|---|---|---|
| `anim-app-vision.png` | QA `app-lighthouse-s3-vision-mid.png` | 1600×1000 → 1600×1000 | 应用篇·月夜灯塔 第 03/07 幕「图像切块与视觉编码」：4×4 PATCH（P01–P16，P04 满月高亮）+ ViT → 投影 → 16 个图像 token（I01–I03 已出，I04 高亮框）；字幕「每个 patch 经过视觉编码器（ViT 示意）和投影层，变成和文本同维度的向量——也就是 16 个图像 token I01–I16」；8.3 / 16.0 s；顶部应用篇已看 | 04、05（可选） | 无 |
| `anim-app-decode.png` | QA `app-lighthouse-s6-decode-mid.png` | 1600×1000 → 1600×1000 | 应用篇·月夜灯塔 第 06/07 幕「自回归解码」：输入 29 tokens（S01/S02 + T01–T11 + I01–I16）；输出 6 / 12；已出词元 0-01 灯塔 / 0-02 立 / 0-03 在 / 0-04 礁石 / 0-05 上 / 0-06 ，；预测待定；`步 7 / 12`；KV Cache `6 层 × 41 token`、`KV 210 / 246`、每步 +6 格；12.3 / 24.0 s | 04、05（推荐） | 无 |
| `anim-app-output.png` | QA `app-lighthouse-s7-output-end.png` | 1600×1000 → 1600×1000 | 应用篇·月夜灯塔 第 07/07 幕「输出还原」：12 个输出 token（0-01 灯塔 … 0-06 ， … 0-12 。）；双问答卡（问：这张图里有什么？→ 答：灯塔立在礁石上；问：光从哪里来？→ 答：塔顶的光扫过夜海）；复盘条 `输入 29 token → 预填充 ×1 → 解码 ×12 → KV 246`；14.0 / 14.0 s | 04（可选） | 无 |
| `anim-app-cat.png` | QA `app-cat-s3-vision-mid.png` | 1600×1000 → 1600×1000 | 应用篇·橘猫窗台 第 03/07 幕「图像切块与视觉编码」：PATCH 4×4 窗台橘猫/月亮图 + ViT → 投影 → I01–I03；`P04 月亮`；8.3 / 16.0 s；上方提示「已切换到「橘猫窗台」演示，正在从头播放。」 | 04（可选，展示两预设） | 无 |
| `anim-app-custom.png` | QA `app-custom7-decode-mid.png` | 1600×1000 → 1600×1000 | 应用篇自定义 7 token 场景 第 06/07 幕「自回归解码」：输入 25 tokens；输出 3 / 7（0-01 一只 / 0-02 橘猫 / 0-03 趴）；输入 0-03「趴」→ 预测 0-04「在」；`步 4 / 7`；KV Cache `6 层 × 32 token`、`KV 168 / 192`、每步 +6 格；7.7 / 15.3 s；提示「已应用自定义演示，正在从头播放。」 | 04（可选） | 无 |
| `anim-app-1token.png` | QA `app-1token-decode-mid.png` | 1600×1000 → 1600×1000 | 应用篇单 token 边界 第 06/07 幕「自回归解码」：输入 22 tokens；输出 0 / 1；输入 S02 → 预测 0-01「好」；`步 1 / 1`；KV Cache `6 层 × 23 token`、`KV 132 / 138`；2.5 / 4.8 s（动态时长边界） | 04（可选） | 无 |
| `anim-app-editor.png` | QA `app-editor-upload-1600x1000.png` | 1600×1000 → 1600×1000 | 应用篇编辑器 + 本地图片上传：用户提问「请描述图片的主要内容」（10/14 字 · 7/11 token）、模型回答「一只橘猫趴在窗台上。」（10/24 字 · 7/12 token）、演示图片「当前图片: qa-upload-de」（`本地读取 · 不上传`）；按钮 生成并播放 / 取消 / 恢复当前演示图片；提示「提问 1–14 字；回答 ≤24 字且 ≤12 个 token；仅使用本地图片，不会上传网络（≤5MB）」；下方播放器 01/07 双模态输入。注：文件名为 QA 测试名，文案取自上传测试；可选素材 | 04（可选「可编辑/上传」） | 无 |

---

## 6. 给 t3 / t4 的使用提示

- **比例**：整页图均 1600×1000 = 16:10；E03/E07 t10 帧 1570×805 ≈ 1.95:1；`anim-series-1024` 4:3；裁切件比例见 §3。请按原比例 contain/cover，不要非等比拉伸；`anim-series-1024` 仅作小窗。
- **示例数字**：`wb-result-*`、`wb-settlement-block`、`wb-result-debrief` 的分数/满意度/Token（82 分、76/100、112、452、840 等）与 `wb-concept-card` 的 L1 内容都是某一局示例；海报文案若引用必须标「示例 / 某次运行」。满意度构成口径以 brief §2.7 为准（通过 40 + 步数 20 + 响应 15 + 智力 15 + 质量 10）。
- **通用 vs 应用篇数字**：29 token / 16 patch / 12 步 / KV 246 只在 `anim-app-*` 与总览页应用篇卡片里，属应用篇·月夜灯塔；7 集概念短片的时长/幕数是 53/53/53/47/46/52/54 秒、6/6/6/5/5/6/6 幕。`anim-app-custom`（25 token、7 token 输出）与 `anim-app-1token`（22 token、1 token 输出）是自定义场景，不要与月夜灯塔数字混用。
- **画面内已看计数**：部分 QA 帧的系列页头显示 已看 1/7~7/7（例如 e02=2/7、e04=4/7、e05=5/7、e06=6/7、应用篇=7/7），这是 QA 当时的真实状态，不是旧口径；若海报对计数一致性敏感，可裁掉系列页头只保留画布 + 字幕，或统一加「示意/示例」标注。`anim-series-home.png` 为 0/7 的统一口径。
- **裁切件**：`wb-attr-bar.png`（全宽属性条）、`wb-actions.png`（5 动作页签）、`wb-tools-panel.png`（右列工具库）、`wb-settlement-block.png`（结算区块）可直接嵌入自定义窗口；如需再裁，请从对应整页图重新裁切并保持比例（矩形见 §3），不要覆盖 `posters/assets` 之外的新文件。
- **不要引用**：`posters/assets` 之外的旧路径（`game*.png`、`anim-decode/vision/prefill/output.png`、`title.png`、`levels.png`、`debrief.png`）；agent-workbench QA 的 `01/02/20/21`；`qa/ep03-*`、`qa/ep07-*`；`series-reduced-1600x1000.png`。所有素材均无旧角标需要裁掉。
- `wb-title.png` 顶栏为 `CONTEXT 10–16`（已核验）；`wb-level-select.png` 是 6 关版（旧 `levels.png` 的 5 关版已删除）。

---

## 7. SHA-256 校验（41 个文件）

| 文件 | 尺寸(px) | 字节 | SHA-256 |
|---|---|---|---|
| `anim-app-1token.png` | 1600×1000 | 698270 | `ad4772ffa0105def83103fabb97965034e445e6fec50d8a86cbbc256ec283463` |
| `anim-app-cat.png` | 1600×1000 | 691484 | `6e2d76b9d4aec4ecabb90ca388a137ad13f0c8881d3736a930e3228fd00759be` |
| `anim-app-custom.png` | 1600×1000 | 717452 | `fbc145dd9f35af20b7177ad3f15ad7aa17c2a8f889e033317645cae5fa06f007` |
| `anim-app-decode.png` | 1600×1000 | 708598 | `a44d962ea8c58e4659a0dcf08adcb8e28e98019b6acef680c1c195a376e26016` |
| `anim-app-editor.png` | 1600×1000 | 547029 | `9e399d282b1011c30ab0712e1996ead1dbd0a8771494f83128f5ab60d23a1e31` |
| `anim-app-output.png` | 1600×1000 | 667148 | `5fb2dca97e5ae218d7e48f2d375313db959bcb7b96791833519818d802ce5000` |
| `anim-app-vision.png` | 1600×1000 | 692243 | `50aa708a5b98ba3b3cd8dba83843fba8e1850fc80772dff636eb42eee8296b68` |
| `anim-e01-attention.png` | 1600×1000 | 632141 | `2ff0c6af4ea324c58376af669021139142fac18ca06200e9a274b427000468a6` |
| `anim-e02-self-attention.png` | 1600×1000 | 670636 | `ff99ebf97a6c611ec535c4e060cda2897c4265d607b07fdde01d8eb5f46e8710` |
| `anim-e03-transformer.png` | 1570×805 | 471466 | `7dd60e238c524b01a2b0de8c206e5751869ab7711a139594e8e74f936b5b8ba7` |
| `anim-e04-tokens.png` | 1600×1000 | 649293 | `2dcd39848c5f71254a4ceb06c2cc1d5a6e16d77bfab13b35473b84716a5459f1` |
| `anim-e05-position.png` | 1600×1000 | 696200 | `885fad5dfedc517fcbbd6a9d9db1752a8eb70e078c9d6e623833c8a62dc0d7cc` |
| `anim-e06-ffn.png` | 1600×1000 | 625029 | `68239786fd4ac0585ce2a131ffa62f86009da39bddd112cb7edbcb1dd954e514` |
| `anim-e07-kvcache.png` | 1570×805 | 501588 | `9a2eb0e4f48d07b4457a61ee3dd3707e25a922756f5694e90ae235011e28a3b7` |
| `anim-e07-recompute.png` | 1570×805 | 400388 | `b41bea243f57d988f03d0f2e763c5c6c4c9bc2f238a602a1fe6b09ce9c9d0052` |
| `anim-modal-auto.png` | 1600×1000 | 272519 | `796d9b22ed279ed3e4a672f233f9e2995f28d1ac24677ddf2d5a03fcd716c5c3` |
| `anim-overview-app.png` | 1600×1000 | 365792 | `9b659829bb686d46c09edebfdc6e4d3ca7f809cea553b07306d3647c8288c8d4` |
| `anim-overview.png` | 1600×1000 | 756474 | `7245f2b4426955947206fa0785730efc4c637b29fa9fa17a3e833d11e422327c` |
| `anim-series-1024.png` | 1024×768 | 327628 | `ea600fd35e726dc31e3b52a54a604b4d45e635f55b5c98eac93a6bf5822be747` |
| `anim-series-home.png` | 1600×1000 | 636763 | `94fca669d5b8167a5f0a88dd7cd58442675bb91e79e6fe6aeec30c5c7b2e9b3e` |
| `wb-actions.png` | 900×112 | 39928 | `fecb297f4179350f4ff94d466112a52bb538d11a1de8ab68b681a69685cd0c08` |
| `wb-attr-bar.png` | 1600×74 | 38249 | `40f3afe50899965f0800c0f2da42cf6669feb1bd7dec577666a7012b81ab317a` |
| `wb-concept-card.png` | 1600×1000 | 372672 | `5d6cc0d6784f0adadec43336977f042bfbb3e7845d52bdf42fdbc4f3f97019c4` |
| `wb-evictions.png` | 1600×1000 | 774622 | `940e1b0401d3c23c37ac2c906d38d032fdc50aef77b42ccbd4acf67d53c9df25` |
| `wb-level-select.png` | 1600×1000 | 808623 | `f2980ef8790089efc6ee2885bfe966e653de8836517aa56e317de0f7d8555b01` |
| `wb-playing.png` | 1600×1000 | 798513 | `5c6e4f981a3530490bd1fc659850bd236350f22c4cb5897de8a1f2a5ca1c659e` |
| `wb-prep-capacity-full.png` | 1600×1000 | 827732 | `0f66112328d9fa52c62d732065eb09ad42a217f674ad5fa6a8ace4ee61909193` |
| `wb-prep-l3-subagent.png` | 1600×1000 | 841998 | `0a467833acabf2db43231c9ac073229cf329b02f0f5f98f9f70dc701b74cb604` |
| `wb-prep-mounted.png` | 1600×1000 | 864464 | `9e163cbf55a4f6d6485c477923d20386762a495ce07c5b052c00f8480e8c2168` |
| `wb-prep.png` | 1600×1000 | 860956 | `f7602cdf6e33bd69a923a58b73fe32f7c0ce661c6be8078fa9d30cb6f64f4673` |
| `wb-rag-candidates.png` | 1600×1000 | 801740 | `e165df317a99957f7b2cb4340d67f6ff96011bb079aaea6793e44b7dcb340f18` |
| `wb-result-debrief.png` | 1600×1000 | 450730 | `149da235ee2f4b4210e2ca986b18b54e97411d15817136af6d0c6fc3804638be` |
| `wb-result-failure.png` | 1600×1000 | 454740 | `6f0fa9a64ca362eb2cfe1df9f61c76151c9147ae22698375d04495bd4c48a37e` |
| `wb-result-practice.png` | 1600×1000 | 453370 | `e13d73028f6abf2c0935a3c9b5ba148048837d017f8921416241038959215b6f` |
| `wb-result-settlement.png` | 1600×1000 | 455913 | `92c58e946e382147fb79cc83c404c857a8673fce58e794e920d8a2b25a166f1c` |
| `wb-settlement-block.png` | 872×258 | 58467 | `492e002c0d84b878c47f0b43b50d73ffe798f6b70bfc69e7313bf02eb109d95d` |
| `wb-subagent-result.png` | 1600×1000 | 779494 | `37c6a74ac006dd3837a7ccd63169510a02020cf5a13167b968895aff83ab2130` |
| `wb-subagent-wait.png` | 1600×1000 | 757570 | `09d11f9be743db67c8c6144a16f7f63644e2e9839df9d9f276ba1e212f037c92` |
| `wb-title.png` | 1600×1000 | 791823 | `5125c3fa3e16a882598e82aa660643962a7e61c04b66af0b32b1ba74b7a27e8e` |
| `wb-tool-wait.png` | 1600×1000 | 785509 | `cc2f3f9a34ac9996024bc8ac9864ff3898a9d136d2be2c306d8fe238875ad5dc` |
| `wb-tools-panel.png` | 364×818 | 163993 | `804789e278cce15463ad6e0ad2dad43e20b71f54fb074f878fb1f87d4a928c74` |

> 说明：QA 复制文件与源文件字节级一致（SHA-256 相同）；`anim-e03/e07-*` 的 SHA-256 与 `qa/t10/` 源一致；裁切件与 3 张新采集为新增哈希。`wb-title.png` / `wb-level-select.png` / `anim-series-home.png` 的哈希对应采集脚本最后一次运行（2026-12-17T00:35Z）。

---

## 8. 执行验证记录

| 校验 | 方法 | 结果 |
|---|---|---|
| 旧素材清理 | 删除 brief §4.5 的 9 个文件并列举目录 | 9/9 已删除；`posters/assets/` 仅剩 41 个新 PNG |
| 目标清单齐全 | 逐一对照 brief §4.1/4.3/4.4 的目标文件名 | 41/41 存在（工作台 17+4、动画 13、应用篇 7），无缺失 |
| 图片可读/尺寸 | Python Pillow 打开每个 PNG 并读取尺寸/字节；写入审计 JSON | 全部可读；尺寸见 §7（1600×1000 ×33、1570×805 ×3、1024×768 ×1、裁切件 4：1600×74 / 364×818 / 900×112 / 872×258） |
| 逐张目检 | 用图像查看工具逐张检查内容与旧说法 | 41/41 通过：无旧三栏 HUD、无 `8-SLOT`/`8 格`、无旧文字卡/旧四幕、无旧 5 关（新关卡图 6 关 + 沙盒） |
| 新采集画面核验 | 采集脚本内 DOM 探针（见 §2） | 标题无 `8-SLOT`/`8 格` 且顶栏 `CONTEXT 10–16`；关卡页 `CLEARANCE 6/6`、6 关能力标签；系列页 `已解锁 7 / 7 · 已看 0 / 7`、时长 53/53/53/47/46/52/54、应用篇 `7 幕 · 108 秒`、`data-reduced=false` |
| 控制台/网络 | CDP 事件收集（console error / exception / bad response / 请求列表） | 无 console error、无 JS 异常、无 `/api/*` 请求；仅 `favicon.ico` 404 |
| 源文件未改 | `git status --short` 与 QA 目录哈希/时间对照 | `posters/` 整体仍为未跟踪（t2 只写 `posters/assets/**`）；`.superpowers/**` 被忽略；产品代码与 QA 证据未被本次任务改动 |
| 临时文件清理 | 清空 `.superpowers/sdd/poster-refresh/tmp/**`（采集脚本、临时 profile、探针图、审计 JSON）；停止 Vite dev 作业 | 已清理（见 §9） |

## 9. 收尾清理

- `.superpowers/sdd/poster-refresh/tmp/` 下本任务创建的文件已全部删除：`capture-fresh.mjs`、`capture-fresh-meta.json`、`build-assets.py`、`probe-crops.py`、`analyze-rows.py`、`probe-*.png`、`assets-audit.json`（目录本身保留或删除均可；若为空目录可留）。
- Vite dev（端口 5188）后台作业已停止；Edge 进程已退出；临时用户数据目录（`%TEMP%\edge-poster-t2-*`）已删除。
- 未运行 `git add` / `git commit` / `git push`。
