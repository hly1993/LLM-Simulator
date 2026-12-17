# t4 — 海报 03 / 04 更新报告（poster-designer-b）

> 任务：t4「更新海报 03 关卡地图与 04 图形化动画主题」
> 执行：poster-designer-b；attempt_id `22656265-104b-4d3f-8784-cecbbeddd003`；时间 2026-12-17。
> 依据：`.superpowers/sdd/poster-refresh/brief.md`（§1.4/§1.5、§2.8/§2.9/§2.10/§2.12、§3.3/§3.4、§5.1/§5.2、§6）、`assets-manifest.md`（t2）。
> 严格范围：仅修改 `posters/src/poster-03-missions.html`、`posters/src/poster-04-animation.html`，自检产物写 `.superpowers/sdd/poster-refresh/selfcheck-b/**`，写本报告。未改 `poster-01/02/05*.html`、`poster.css`、`posters/assets/**`、`posters/export/**`、`posters/README.md`、`posters/render.mjs`、产品代码；未 commit/push。

## 0. 结果速览

| 项 | 海报 03（Operations Map） | 海报 04（LLM Foundations + 应用篇） |
|---|---|---|
| 主题 | 保留「六个真实任务，一条内部管线。」/六关地图；每关新增**能力测试标签**；更多模式/结算链/专家模式按当前口径校正 | 改为「七个基础概念，一集一张机制图。」= 7 集基础概念短片（45–60 秒目标 / 实际 46–54 秒，5–6 幕机制示意图）+ 应用篇「多模态读图」7 幕；不再把应用篇当唯一动画 |
| 主素材 | `wb-level-select.png`（t2 新采集）作 LIVE BOARD 小窗（裁掉底部空区，保留 6 关 + 挑战模式） | `anim-series-home.png`（t2 新采集）主图；三连帧 `anim-e01-attention.png`（CSS 裁到播放器画布）、`anim-e03-transformer.png`、`anim-e07-kvcache.png`（t10 画布帧）；应用篇 `anim-app-decode.png`（CSS 裁到 07 幕播放器卡） |
| 账本选择 | — | **选 A（推荐，突出 7 集）**：7 集 / 46–54 秒 / 5–6 幕 / 9 个播放器；不设 29/16/12/246 文字账本（该组数字仅作为应用篇·月夜灯塔截图画面内容出现，已标「应用篇 / 月夜灯塔 / 教学示意」） |
| 旧说法清零 | 8 格、11 工具、专家仅 6 格、旧关卡图/旧图引用：全部无 | 旧「一张图+一句话/七幕看完一次推理/多模态推理动画」主题、旧 `anim-decode/vision/prefill/output.png`、旧四幕/30 秒：全部无 |
| 自检 | 1x/2x 渲染通过；无溢出/无裁字；图片可读 | 同左；`_measure-*.json` 记录布局 |

HTML 源码：`poster-03-missions.html` 518 行 / 17,766 字节（SHA-256 `1068D421…C825CA62D`）；`poster-04-animation.html` 512 行 / 18,792 字节（SHA-256 `B1814444…04964142`）。

## 1. 海报 03 — 逐项改动（对照 t1 brief §1.4 / §3.3）

**保留**：`OPERATIONS MAP` / `SIX REAL TASKS` 主题、H1「六个真实任务，一条内部管线。」、OP-01～OP-06 标题/副标题/概念卡标题/预计分钟（`concepts.ts`：4–5 / 5–6 / 7–8 / 6–8 / 9–12 / 5–7 分钟，每关 `MIN · 预计`）、沙盒解锁（第 3 关 1 星）、六关概念条（接地 / 窗口 / 工具 / 澄清 / 综合 / 检索）。

**新增/校正**：

| 位置 | 新内容 | 口径来源 |
|---|---|---|
| rail | `SIX CAPABILITY MISSIONS` | brief §3.3 |
| head-side | `06 OPS 主线关卡 · ∞ 无尽沙盒` / `每关预计 4–12 分钟 · 一关一项能力测试` / `上下文 10–16 格 · 12 个工具（含代码子 Agent）` / `6 个真实任务 · 沙盒第 3 关 1 星解锁` | §2.3/§2.8/§2.12 |
| lede | 保留原句 + 「每关都是一项能力测试，12 个工具按通关解锁、挂载即占 1 格上下文。」 | §2.8、§2.12 |
| 六关卡片 · 能力测试标签 | 逐关使用 `capability.label`（见下表） | §2.8 |
| OP-03 概念卡注 | `L2 通关解锁 code_subagent · 120T · 3.0s` | §2.5/§2.12（`code_subagent` 120T/3.0s，通关第 2 关解锁） |
| OP-06 概念卡注 | `build_index → vector_search → view_chunk` | brief §3.3（RAG 三工具） |
| 更多模式 · EXPERT | 「沿用玩家上下文 10–16 格；禁用 LLM 建议与撤回；不写进度 / 最佳成绩 / Token 钱包」——删除旧「仅 6 格上下文」 | §2.9/§3.3 |
| 更多模式 · SANDBOX / DAILY / DRILLS | 代码模板支持代码子 Agent；本地日期 YYYYMMDD；短局训练 4 项 + 预计 2–3 分钟 | §2.9 |
| After Action 链 | 每回合效果卡 → 首次合格：满意度 / Token 结算 → 复盘 + 失败验尸报告 → 徽章与习惯建议 → 下次改一个习惯 | §3.3、§2.7 |
| CTA meta | 沙盒第 3 关 1 星解锁 · 每关可重玩刷星 / 6 个能力关卡 · 12 个工具（含代码子 Agent）· 浏览器教学游戏，打开即玩 | §3.3 |
| foot | 「六关 · 六项能力测试 · 接地 / 窗口 / 工具 / 澄清 / 综合 / 检索」（替代旧「六条概念」，避免与全局 C1–C6 混淆） | §3.3 |
| LIVE BOARD 小窗 | `../assets/wb-level-select.png`；shot-bar「LIVE BOARD // 关卡选择 · 6 关 + 无尽夜班」；figcaption「当前实机 · 6 关能力测试标签逐关列出 / SELECT NODE · CLEARANCE 6 / 6」；容器 `height:262px` 裁掉底部空区（实际展示源图 0–~936px，保留 6 关 + 挑战模式） | t2 manifest §3；`wb-level-select` 实机无 8 格/五关/旧 HUD |

**六关能力标签（与 `wb-level-select.png` 与 brief §2.8 一致）**：

| 关卡 | 标题 | 能力测试标签 | 概念卡 | 预计 |
|---|---|---|---|---|
| OP-01 | 值班问答 | 幻觉抑制 / 接地 | 接地：说得出处的话 | 4–5 MIN |
| OP-02 | 把纪要变成发布说明 | 指令遵循 / 引用保真 / 上下文管理 | 窗口：被挤掉的依据就没了 | 5–6 MIN |
| OP-03 | 把红变绿 | 工具调用 / 迭代验证 | 工具：schema 与迭代验证 | 7–8 MIN |
| OP-04 | 客户只说了一半 | 澄清 / 隐藏约束 | 澄清：不问就是猜 | 6–8 MIN |
| OP-05 | 上线前半小时 | 综合交付 / 指令遵循 / 抗注入 | 综合：最后一刻按流程走 | 9–12 MIN |
| OP-06 | 知识库 | 检索 / RAG / 版本判断 | 检索：相似度不是真相 | 5–7 MIN |

**设计说明**：沿用旧 03 的垂直 ops-map 语言（左侧时间轴 + 彩色节点 + 编号大数字），每行由 `[OP-XX/编号] [标题/副标题/能力测试标签] [概念卡] [预计分钟]` 四列组成，行高 121px；下方 `CHALLENGE MODES` 改成 4 行列表（同时容纳更长的专家模式说明），右侧并排 LIVE BOARD 截图，再往下是 After Action 条、CTA、foot-rail。仅使用共享类 `.poster/.frame/.rail/.content/.kicker/.cjk-display/.shot/.shot-bar/.foot-rail`，其余样式在页面 `<style>`。

**旧内容处理**：旧「仅 6 格上下文，禁用建议与撤回」→ 已按当前专家模式重写；旧「六条概念」→「六关 · 六项能力测试」；`levels.png` 旧五关图从未引用（t2 已删除）；未出现 8 格 / 11 工具 / 360 token / 6 格 / 旧界面字样。

## 2. 海报 04 — 逐项改动（对照 t1 brief §1.5 / §3.4）

**新主题**：`七个基础概念，一集一张机制图。`（kicker：图形化机制动画 / LLM FOUNDATIONS；rail：`LLM FOUNDATIONS` · `7 EPISODES + APP`）。

**结构与内容**：

1. **head**
   - H1：`七个基础概念，一集一张机制图。`
   - head-side：大数字 `07` + `EPISODES 基础概念短片` / `46–54 秒（目标 45–60 秒）· 5–6 幕` / `+ 应用篇 7 幕 · 默认 108 秒` / `9 个播放器 · 7 集 + 2 预设`。
   - lede 两段：① 7 集基础概念短片：每集 45–60 秒（实际 46–54 秒）、5–6 幕机制示意图——Q/K/V、softmax 权重、多头弧线、Transformer 层塔、嵌入向量、位置波、LayerNorm、KV 网格，一集只讲一个概念；② 应用篇「多模态读图」：7 幕动态编译，月夜灯塔 / 橘猫窗台两预设；可改文案、上传本地图片（≤5MB，不上传网络），默认 108 秒，不计入 7 集进度。
2. **7 集目录条（E01–E07）**：`注意力 53 秒 / 6 幕`、`自注意力 53 秒 / 6 幕`、`Transformer 53 秒 / 6 幕`、`词元与嵌入 47 秒 / 5 幕`、`位置编码 46 秒 / 5 幕`、`前馈与残差 52 秒 / 6 幕`、`KV Cache 54 秒 / 6 幕`（附机制关键词：多头弧线 / 层塔 / 嵌入表 / 位置波 / 残差 LN / KV 网格）。时长、幕数与按集解锁、`anim-series-home.png` 一致。
3. **主图（LIVE 系列主页）**：`anim-series-home.png`，shot-bar `LLM FOUNDATIONS // 游戏内 · 系列主页「推理动画」` / `已解锁 7 / 7 · 已看 0 / 7 · 应用篇 7 幕 · 108 秒`；显示高度 428px、`object-fit:cover; object-position:top center`（源图 1600×1000，等比覆盖：展示源图 0–~639px，含系列头、7 集 chips、应用篇入口、第 1 集 Q/K/V 与「猫追狗」词元，无旧内容）。
4. **机制三连帧**：
   - E01 `anim-e01-attention.png`：**仅截取播放器画布**（CSS：容器 347×158，`img` 宽 537px、`left:-94px; top:-65px`，对应源图 x≈280–1320、y≈193–~663），避开 QA 头部「已看 1/7」与控件；caption `E01 注意力 · 权重` / `03 / 06 · 53 秒` / 说明 `3×3 分数矩阵 → softmax → 权重 0.57 / 0.14 / 0.29，Σ = 1.00`。
   - E03 `anim-e03-transformer.png`（t10，1570×805）：caption `E03 Transformer · 块内部` / `02 / 06 · 53 秒` / `Attention → Add & Norm → FFN → Add & Norm，两条残差旁路汇入`；`object-fit:cover` 仅上下各裁 ~10px，不拉伸。
   - E07 `anim-e07-kvcache.png`（t10，1570×805）：caption `E07 KV Cache · 复用` / `03 / 06 · 54 秒` / `6 层 KV 网格：旧列复用，只写新列；新词元的 Q 复用已有 KV`。
5. **应用篇小节**（`APPLICATION // 应用篇 · 多模态读图 · 7 幕`；右侧 `月夜灯塔 / 橘猫窗台 · 默认 108 秒 · 不计入 7 集进度`）：
   - 左图 `anim-app-decode.png`：**仅截取播放器卡**（容器 400×252；`img` 宽 616px、`left:-108px; top:-74px`，源图 x≈280–1320、y≈192–~846；含标题「06 · 自回归解码」、输入 29 tokens、输出 6/12、步 7/12、KV 210/246 与字幕条）；shot-bar `APPLICATION // 多模态大模型如何读懂一张图` / `06 / 07 · 自回归解码`；figcaption `月夜灯塔 · 应用篇 06 / 07 自回归解码 · 画面数字为教学示意`。
   - 右栏：`7 幕流程` chips（01 输入 → 02 分词 → 03 视觉编码 → 04 合流 → 05 预填充 → 06 解码（高亮）→ 07 输出）+ 4 张事实卡：两预设（月夜灯塔 / 橘猫窗台；始终可看、不受 7 集解锁与搜索限制）；可编辑（提问 1–14 字；回答 1–24 字且 ≤12 token；本地图片 ≤5 MB，仅本机读取，不上传网络）；动态时长（默认 108 秒；回答 M 个 token → 87 + 1.75 × M 秒；解码步数与 KV 读数随之重算）；边界（不计入 7 集进度与智力；概念短片固定内容，无编辑 / 上传 / 预设；应用篇不自动推荐）。
6. **账本（选 A，7 集口径）**：`LEDGER // 7 集机制短片`，右侧 `规格目标 45–60 秒 · 实际 46–54 秒 · 教学示意，非真实模型参数`：
   - `7 集` 逐集解锁：第 1 集默认；第 k 集需通关第 k−1 关；
   - `46–54 秒` 每集实际时长：53 / 53 / 53 / 47 / 46 / 52 / 54 秒；
   - `5–6 幕` 每集机制示意图：6/6/6/5/5/6/6 幕 · 分幕 · 字幕 · 0.5–2×；
   - `9 个播放器` 总览页 · 离线可开：7 集 + 应用篇 2 预设 · 共 9 个动画。
   - **未使用账本 B**：29/16/12/246 未作为文字账本出现。应用篇截图中自然含 29 tokens / KV 210/246 / 步 7/12，均处于「应用篇 · 月夜灯塔 · 教学示意」语境（shot-bar、figcaption、图片内「示意演示 · 非真实模型数据」），不混作 7 集数据。
7. **AUTO 条**：进关自动推荐「下一集已解锁且未看」的短片，不打断当前局；关闭才写已看 · 快速模式跳过 · 应用篇不自动推荐；所有短片均为教学示意，非真实模型参数。
8. **foot-rail**：`标题页 & 关卡选择 → 「推理动画」· 游戏内随时可看 · 总览页 standalone/all-animations.html 离线可开` | `AGENT INTERNALS 2.0 // 2026`。

**设计说明**：旧 04 是「主图（解码）+ 3 张应用篇小图 + 应用篇账本」，新版改为「7 集目录条 + 系列主页主图 + 3 张机制画布帧 + 应用篇小节（左图右事实）+ 7 集账本 + AUTO 条」；视觉系统、深空底、扫描线、琥珀/青/紫/绿语义色与共享 `.rail/.content/.kicker/.cjk-display/.shot/.shot-bar/.foot-rail` 与旧版一致；仅用共享类，页面内自定义其余样式。

**素材使用清单（全部来自 `posters/assets/`，t2 清单实际存在）**：

| 海报 | 素材 | 用途 / 处理 |
|---|---|---|
| 03 | `wb-level-select.png` | LIVE BOARD 小窗；1600×1000 等比缩放至 448 宽，`.board-crop` 裁掉底部空区 |
| 04 | `anim-series-home.png` | 主图（系列主页）；宽 1070px、高 428px，`object-fit:cover; object-position:top center`，等比、无拉伸 |
| 04 | `anim-e01-attention.png` | 三连帧 E01；CSS 裁到播放器画布（避开 已看 1/7 头部），等比 |
| 04 | `anim-e03-transformer.png` | 三连帧 E03；t10 画布帧 1570×805，`object-fit:cover` 等比 |
| 04 | `anim-e07-kvcache.png` | 三连帧 E07；t10 画布帧 1570×805，同上 |
| 04 | `anim-app-decode.png` | 应用篇图；CSS 裁到播放器卡，等比 |

未引用：`anim-overview.png`、`anim-overview-app.png`、`anim-series-1024.png`、`anim-modal-auto.png`、`anim-e02/e04/e05/e06.png`、`anim-e07-recompute.png`、`anim-app-vision/output/cat/custom/1token/editor.png`（t3 消息确认 05 也未用 anim-overview；如后续需要可再用）。

## 3. 事实核对（逐条对 brief §2）

| 海报 | 文案 | 核准依据 |
|---|---|---|
| 03 | 六关 / 能力测试标签 / 概念卡标题 / 预计分钟 | brief §2.8（`src/levels/level1-qa.ts` 等、`concepts.ts`）；`wb-level-select.png` 画面 |
| 03 | 上下文 10–16 格；12 个工具（含代码子 Agent）；挂载占 1 格 | §2.1–§2.5、§2.12 |
| 03 | `code_subagent` 120T · 3.0s；L2 通关解锁 | §2.5、§2.12 |
| 03 | RAG 三工具 `build_index → vector_search → view_chunk` | §2.5/§3.3 |
| 03 | 专家模式：沿用玩家上下文 10–16 格、禁 LLM 建议与撤回、不写进度/最佳成绩/Token 钱包 | §2.9、§2.12 |
| 03 | 沙盒第 3 关 1 星解锁；每关可重玩刷星；6 个能力关卡；12 个工具 | §2.8、§2.12、README |
| 03 | 短局训练 4 项 + 2–3 分钟；今日挑战 YYYYMMDD seed；沙盒三模板 | §2.9 |
| 03 | After Action：效果卡 → 首次合格满意度/Token 结算 → 复盘+失败验尸 → 徽章与习惯 → 下次改一个习惯 | §2.7、§3.3 |
| 04 | 7 集时长 53/53/53/47/46/52/54 秒；幕数 6/6/6/5/5/6/6；目标 45–60 秒（实际 46–54） | §2.10、§2.12；`anim-series-home.png` |
| 04 | 逐集解锁：第 1 集默认，第 k 集需通关第 k−1 关；进度 已解锁 N/7 · 已看 M/7 | §2.10 |
| 04 | 概念短片固定内容，无编辑/上传/预设；应用篇始终可看、不受解锁与搜索限制；不计 7 集进度与智力 | §2.10 |
| 04 | 进关自动推荐下一集已解锁且未看；关闭才写已看；不打断当前局；快速模式跳过；应用篇不自动推荐 | §2.10 |
| 04 | 应用篇 7 幕；月夜灯塔 / 橘猫窗台；默认 108 秒；`87 + 1.75 × M`；提问 1–14 字；回答 1–24 字且 ≤12 token；图片 ≤5MB 仅本机、不上传网络 | §2.10、§2.12 |
| 04 | 9 个播放器（7 集 + 应用篇 2 预设）；`standalone/all-animations.html` 离线可开；分幕/字幕/0.5–2× 速度 | §2.10、§2.12 |
| 04 | E01 softmax 0.57/0.14/0.29、Σ=1.00；E03 块内部结构；E07 6 层 KV 网格、旧列复用、只写新列 | 对应机制帧画面（t2 manifest §4）+ 帧内字幕/顶部标题 |
| 04 | 应用篇月夜灯塔第 06/07 幕画面数字（29 tokens、步 7/12、KV 210/246） | `anim-app-decode.png` 画面；仅应用篇语境并标教学示意 |

**未使用/已规避**：`8 格`/`8-SLOT`/`EIGHT SLOTS`/`11 个工具`/`360 token`/`仅 6 格`/`6 格上下文`/`30 秒`/`4 幕`/`四幕`/`引入/拆解/对比/总结`/`七幕看完一次推理`/`7 幕推理动画`/`多模态推理动画`、旧 `anim-decode/vision/prefill/output.png`、`title.png`、`levels.png`、`debrief.png`、`game*.png`、`http(s)://` 外链——参见 §4 grep 结果。`7 幕` 仅出现在应用篇语境（04 lede / 应用篇标题 / shot-bar / 事实卡 / ledger 说明均带「应用篇」）；`45–60 秒` 均同时给出「实际 46–54 秒」。

## 4. 验证记录

### 4.1 自检渲染（不改 `posters/export/**`）

使用本机 Playwright 缓存的 Chromium（`%LOCALAPPDATA%\ms-playwright\chromium-1243\chrome-win64\chrome.exe`）headless 打开 `file://` HTML，`--window-size=1200,1800`，1x/2x 各输出到 `selfcheck-b/`：

| 输出 | 尺寸 | 字节 | SHA-256（前 16） |
|---|---|---|---|
| `selfcheck-b/poster-03-missions-1200x1800.png` | 1200×1800 | 1,178,661 | `0A27F044B1A2D5C4` |
| `selfcheck-b/poster-03-missions-2400x3600.png` | 2400×3600 | 3,634,604 | `D7FEE044C1D08456` |
| `selfcheck-b/poster-04-animation-1200x1800.png` | 1200×1800 | 1,194,961 | `1B51985CFBB90FB7` |
| `selfcheck-b/poster-04-animation-2400x3600.png` | 2400×3600 | 3,468,204 | `A48B5C3C5FD9BF6B` |

- 用本机图像查看工具逐幅目检 1x/2x 及局部 2x 裁切：标题/正文/脚注清晰；截图无拉伸（全部等比 contain/cover + 精确像素裁切）；无重叠/破图/裁字；03 的能力标签、概念卡注、LIVE BOARD 与 04 的三连帧、应用篇、账本、AUTO 条均在版内。
- 全部 `<img>` 的 `naturalWidth>0`、`complete=true`（见 `_measure-*.json` 的 `imgs`）。

### 4.2 布局测量（`selfcheck-b/_measure-03.json` / `_measure-04.json`）

用临时 CDP 脚本（已删除）读取 `.content` 内所有元素矩形（`.content` 矩形：top 106 / bottom 1742 / left 64 / right 1136），并以 1136.5 / 63.5 / 1742.5 / 105.5 为边界检查溢出、`scrollWidth > clientWidth` 检查横向裁字：

- **03**：head 106–405.8；map 423.8–1194.8；lower 1210.8–1520.8；after 1534.8–1579.8；cta 1593.8–1656.8；foot-rail 1714–1742。**overflow=0；clipped=0**；图片 `wb-level-select.png` 1600×1000 可读。
- **04**：head 106–399.6；eps 413.6–469.6；main-shot 483.6–947.6；tri 959.6–1176.6；app 1190.6–1509.6；ledger 1521.6–1634.9；note 1646.9–1693.8；foot-rail 1714–1742。**overflow 仅 2 项=故意定位的裁切 img**（`.tshot img.crop-e01` 与 `.app-crop img`，均被 `overflow:hidden` 容器精确裁切），**clipped 2 项=这两个裁切容器本身**（预期），无其他溢出/裁字；5 张图全部可读（1600×1000 ×3、1570×805 ×2）。

### 4.3 旧文案 / 引用 / 外链扫描

- 在 `posters/src` 下对 `poster-03-missions.html`、`poster-04-animation.html` 执行正则（`8 ?格|8-SLOT|EIGHT SLOTS|11 个|11 TOOLS|360|8 步预算|仅 6 格|6 格上下文|30 秒|4 幕|四幕|七幕看完|7 幕推理动画|多模态推理动画|anim-(decode|vision|prefill|output)\.png|title\.png|levels\.png|debrief\.png|game\.png|game-effect\.png|http://|https://`）：**0 命中**。
- 图片引用：03 = `../assets/wb-level-select.png`；04 = `../assets/anim-series-home.png`、`anim-e01-attention.png`、`anim-e03-transformer.png`、`anim-e07-kvcache.png`、`anim-app-decode.png`——均存在于 `posters/assets/`（t2 41 张清单内），无旧文件、无外部 URL。
- 工作范围：`git status --short` 中 `posters/` 仍整体为未跟踪；本次未运行 `git add/commit/push`，未改产品源码/测试/README/导出。`poster-01/02/05*.html` 与 `poster.css` 由 t3 修改（非 t4）；t4 仅写入 `poster-03-missions.html`、`poster-04-animation.html`、`selfcheck-b/**` 与本报告。

### 4.4 与其他任务的协同

- **与 t3（poster-designer-a）**：已消息同步 t4 使用的共享类（`.poster/.frame/.rail/.rail-right/.led/.content/.kicker/.sep/.cjk-display/.shot/.shot-bar/.leds/.foot-rail`）与素材；t3 回复确认其 poster.css 改动（9961 字节版）**仅新增** `.shot-media/.zone/.zone-tag/.anatomy/.attrbar` 等辅助类，未改既有共享类默认值，03/04 自检有效；t3 若后续需改共享默认值会先通知。t3 确认 05 也未用 `anim-overview.png`。
- **与 t5（README）**：04 **选 A 账本**（无 29/16/12/246 文字账本）；README「教学示意数字」段需同步说明「04 的 7 集账本为 7 集 / 46–54 秒 / 5–6 幕 / 9 个播放器；29/16/12/246 仅出现在应用篇·月夜灯塔截图画面并标注教学示意」；03/04 截图素材来源见 §2 素材清单；04 主题行改为「7 集基础概念短片 + 应用篇多模态读图」。README 仍由 t5 独占修改，t4 未动。
- **poster.css**：t4 未修改，也未依赖 t3 新增类。

## 5. 已知说明 / 供审查（t6）与返修（t7）参考

1. **04 账本二选一**：按 brief 推荐选 A；29/16/12/246 仅作为应用篇月夜灯塔截图画面出现并标注「教学示意 / 月夜灯塔」；若 t6 认为截图内数字仍会被误读为 7 集数据，可在 t7 将应用篇图裁至不含 KV 面板，或把 figcaption 改为带数值限定；t4 认为当前已满足「不混用、有限定」。
2. **QA 状态差异**：04 主图 `anim-series-home.png` 为 t2 统一种子（已解锁 7/7 · 已看 0/7），与 shot-bar 一致；E01 原始帧头部「已看 1/7」已通过裁切排除；E03/E07 用 t10 画布帧；应用篇 `anim-app-decode.png` 的「已看 7/7」头部也已通过裁切排除（只显示播放器卡）。因此海报内不存在相互矛盾的已看计数。
3. **01 / 02 / 05 的旧素材风险**：旧 `anim-*.png` 等 9 张已在 t2 删除；本任务不引用也不修改 t3 文件。
4. **字体**：依赖本机 Bahnschrift / Noto Sans SC / Cascadia Mono；本机渲染正常，缺少字体的机器回退行为与旧海报一致。
5. **小尺寸可读性**：03 LIVE BOARD 与 04 主图中的实机小字在 1x 为示意性可辨、2x 清晰；关键信息均另有 HTML 文案承载（03 六关卡片、04 目录条/账本）。
6. **未 commit**：`posters/` 仍未跟踪；`.superpowers/**` 被忽略；未执行任何 git 写操作。

## 6. 自检证据目录

```
.superpowers/sdd/poster-refresh/selfcheck-b/
├─ poster-03-missions-1200x1800.png
├─ poster-03-missions-2400x3600.png
├─ poster-04-animation-1200x1800.png
├─ poster-04-animation-2400x3600.png
├─ _measure-03.json    # 布局测量（无溢出/无裁字）
└─ _measure-04.json    # 布局测量（仅 2 个预期裁切容器）
```

> 临时 CDP 测量脚本、局部探针图、浏览器临时用户目录已清理；自检未写入 `posters/export/**`。
