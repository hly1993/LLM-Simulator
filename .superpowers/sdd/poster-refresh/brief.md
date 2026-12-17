# 海报组刷新 · t1 审计报告、事实口径与素材清单（brief）

- 任务：`t1`（art-director，attempt 1，`attempt_id=cd35202b-73c3-4619-80ba-357014689187`）
- 日期：2026-12-17（Asia/Shanghai）
- 范围：只读审计 `posters/**`，对照当前产品 README / 设计规格 / 最新 QA 证据与源码，产出本报告与更新方案；**未改产品代码、未改海报 HTML/CSS/素材/导出、未 commit/push**。
- 下游：`t2`（素材采集）→ `t3` / `t4`（海报源码并行）→ `t5`（渲染/QA/README）→ `t6`（独立审查）→ `t7`（收口修复）。
- 本文件是 t2–t7 的唯一策划/事实口径来源；如与旧 `posters/README.md` 或旧 HTML 冲突，以本文件与当前 `README.md` / 源码为准。

---

## 0. 一句话结论与硬约束

旧海报组制作于「Agent 工作台重构 + 图形化动画重做」之前，存在系统性过时：
**8 格上下文 / 8-SLOT / EIGHT SLOTS、11 个工具、旧三栏 HUD 截图（运行管线 / MISSION / HOLO）、
旧 7 幕文字卡动画（30 秒 / 4 幕概念片）、旧标题与旧关卡图（8-SLOT CONTEXT / 五个真实任务）、
专家模式仅 6 格上下文、360 token 预算** 等说法必须全部清除；5 幅海报的主题、截图素材与数字都要按当前实现重写。

下游硬约束（t2–t7 均适用）：

1. **只改海报文档/产物**：`posters/**` 与 `.superpowers/sdd/poster-refresh/**`；**不改 `src/`、`server/`、`shared/`、`tests/`、`standalone/`、`docs/`、`README.md`、`package*.json`、配置文件**；**不 commit / 不 push**。
2. 不引入外部网络资源（`<img>`/CSS/字体全部本地）；不使用旧 HUD / 旧文字卡动画 / 旧标题关卡截图；不写产品代码里不存在的数字或说法（不确定则不用）。
3. 事实口径以本文件 §2 为准；本文件标注「可选/示意」的数字必须带限定语（如「应用篇 · 月夜灯塔」「教学示意」）。
4. 尺寸与画布保持不变：01–04 为 1200×1800（2x 2400×3600），05 为 1920×1080（2x 3840×2160）；`posters/render.mjs` 预期无需改动。
5. 旧 `posters/assets/*` 全部过期（见 §1.7），t2 必须替换并删除；`posters/src/*` 中旧素材引用到 t3/t4 完成时清零。

---

## 1. 旧海报组逐幅审计

审计对象：`posters/README.md`、`posters/src/poster.css`、`posters/src/poster-01..05*.html`、`posters/assets/*`、`posters/export/*`、`posters/render.mjs`。

### 1.1 共享资源

| 文件 | 现状 | 判定 |
|---|---|---|
| `posters/src/poster.css` | 深空底、网格、扫描线、语义色、标题、`.shot` 窗口、`.chip`、`.foot-rail` 等；无旧事实文案（仅注释「Palette lifted from src/styles/tokens.css + base.css」） | 视觉系统仍可用；t3 独占修改，保持 03/04 在用的类名/变量兼容 |
| `posters/render.mjs` | 5 幅 × 2 尺寸，读 PNG 头校验尺寸，支持 `CHROME_PATH`；失败非零退出 | 可用，预期无需改；t5 直接运行 |
| `posters/export/*.png` | 10 张旧渲染（2 组尺寸），内容全部对应旧海报 | t5 用 `node posters/render.mjs` 全量覆盖；确认无多余文件 |
| `posters/README.md` | 主题表、素材来源、文案依据多处过时（见 §1.8） | t5 重写 |

### 1.2 海报 01 — Key Art（`poster-01-keyart.html`）

**旧主题**：「你扮演 LLM，真实 LLM 扮演你的用户」；手绘 8 格上下文窗口 + 伪造 HOLO 效果窗 + 4 格卖点 + CTA。

**过时点**（逐项）：

| 位置 | 旧文案/做法 | 判定 | 新口径 |
|---|---|---|---|
| rail | `8-SLOT CONTEXT` | 过期 | `CONTEXT 10–16` / `12 TOOLS` 等 |
| cnmeta | `SIX TASKS · EIGHT SLOTS · ONE PIPELINE` | 过期 | `SIX TASKS · 10–16 CONTEXT · 12 TOOLS`（或等价） |
| hook | 「你扮演 LLM。真实 LLM 扮演你的用户。」 | **有效** | 保留（README 第 3 行原句） |
| lede | 「在 8 格会被挤掉的上下文窗口里看资料、用 JSON 调工具、打字回话；每一回合都有「之前 → 之后」的效果窗，交卷后有复盘与习惯建议。」 | 半过期 | 改为「10–16 格（随通关成长，挂载工具也占格）…挂载工具…效果卡…满意度 / Token 结算、复盘与习惯建议」（见 §2） |
| 8 格窗口手绘 | 6/8 SLOTS、系统/用户/工具/记忆/事实/空槽 8 张卡、`满了，就淘汰最旧的非系统槽`、`TOKENS 示意 · 每读一份资料，占一格` | 过期（8 格、无挂载工具） | 用新工作台实机截图（准备挂载 / 进行页）+ 属性/挂载说明替代；若保留示意窗口，必须按 §2.2/§2.3 重画（容量 10–16、挂载工具固定卡占 1 格不可淘汰、动态证据容量 = 容量 − 挂载数） |
| HOLO 效果窗 | 手绘 delta：信任 55→15、把握度 25→0、token 0→19；`HOLO // 本回合效果窗 BEFORE → AFTER` | 数字无当前依据（来自旧 QA），名称可用但建议统一 | 删掉旧数字或用新结算/效果截图；文案用「本回合效果卡 / Before → After」（README 现行术语） |
| feats | `06 个真实任务` / `11 个 JSON 工具` / `07 幕推理动画` / `∞ 无尽夜班` | 第 1、4 项有效；**第 2、3 项过期** | 06 个真实任务 / **12 个 JSON 工具（含代码子 Agent）** / **7 集基础概念短片（45–60s） + 应用篇** / 无尽模式或「上下文 10–16」 |
| CTA | `6 个真实任务 + 沙盒 · 11 个工具 · 7 幕动画` | 第 2、3 项过期 | `6 个真实任务 + 沙盒 · 12 个工具（含代码子 Agent）· 7 集机制短片 + 应用篇` |
| foot | 「浏览器教学游戏 · 打开即玩 · 无 key 也能完整玩」 | 有效 | 保留 |
| 视觉 | 无实机截图（纯 HTML/CSS 手绘） | 可升级 | 建议改用新工作台截图主视觉（见 §3.1） |

### 1.3 海报 02 — Gameplay（`poster-02-gameplay.html`）

**旧主题**：「每一步，都有代价」；旧三栏 HUD 截图（`game-effect.png`，1280×900）+ 4 个编号标注 + 3 格机制 + 确定性计分声明。

**过时点**：

| 位置 | 旧文案/做法 | 判定 | 新口径 |
|---|---|---|---|
| rail / H1 / kicker | `EVERY TURN HAS A COST` / 「每一步，都有代价。」 | 有效 | 保留 |
| head-side | 「8 步预算 · 360 token · 4 点注意力 · 8 格窗口」 | **过期**：360 token 当前无对应关卡；8 格旧；8 步/4 注意力只是 L1 | 换成 §2 核准数字：起始 Token 500、上下文 10 → 上限 16、推理速度 1.0x、智力 0–13；或 L1「8 步 · 4 注意力 · 建议预算 160 token」并注明 L1 |
| lede | 「…在会被挤掉的窗口里看资料…效果窗」 | 半过期 | 加入挂载工具 / 真实等待 / 效果卡；用「效果卡」或保留「效果窗」（README 两词都仍在使用，见 §2.7 说明） |
| 主截图 | `../assets/game-effect.png`（旧三栏 HUD：左运行管线、中上下文 5/8、右 MISSION/HOLO） | **过期（必须替换）** | 新工作台运行页/等待页（`wb-playing.png` / `wb-tool-wait.png` / `wb-subagent-wait.png`） |
| shot-bar | `OP-01 值班问答`、`STEP 01 / 08 · LIVE RUN` | `OP-01` 当前 UI 仍显示（顶部 `OP-01 值班问答`），有效；`STEP 01 / 08` 为旧 UI 装饰 | `OP-01 值班问答` 可保留；步数用底部属性区「步数 0/8」口径，不要伪造旧顶栏 |
| 标注 1 | 「8 格上下文窗口…满了，就淘汰最旧的非系统槽」 | 过期 | 「10–16 格上下文：随通关成长，挂载工具占 1 格；满了淘汰最旧的非固定证据槽；被挤掉的依据就没了」 |
| 标注 2 | 「每一步都有价格：步数、token、注意力…schema 写错才不花钱」 | 有效 | 可保留并补「真实响应等待：说话 0.6s · 思考 0.9s · 工具 0.5–3.0s（代码子 Agent 3.0s）」 |
| 标注 3 | 「说话要接地…确定性词表」 | 有效 | 保留/微调 |
| 标注 4 | 「效果窗：Before → After」 | 有效（术语可改效果卡） | 保留；可补结算：满意度 0–100 + 充值 300–500 + Token 结转 |
| mech 1 | 「11 个工具，按关卡解锁」；schema 错不花 token；运行时失败照常扣费 | **工具数过期**，其余有效 | 「12 个工具（含代码子 Agent），按主线通关数解锁；准备阶段挂载、每件占 1 格」 |
| mech 2 | 「失败验尸报告」 | 有效 | 保留 |
| mech 3 | 「撤回一步：token 退 50%、步数不退；8 个习惯徽章…不加分」 | 有效 | 保留 |
| proof | 「真实 LLM 只负责说得像人，永远不参与计分；无 key / 断网 / 超时 → 自动回退」 | 有效 | 保留 |
| 视觉 | 4 个绝对定位 pin 坐标按 1280×900 旧图硬编码 | 必须重算 | 换新截图后重新定位或改为图外编号；避免遮挡关键 UI |

### 1.4 海报 03 — Operations Map（`poster-03-missions.html`）

**旧主题**：「六个真实任务，一条内部管线」；OP-01～OP-06 六行关卡地图 + 4 个更多模式 + After Action 链 + CTA。纯 HTML/CSS，无图片。

**过时/需校正点**：

| 位置 | 旧文案/做法 | 判定 | 新口径 |
|---|---|---|---|
| H1 / kicker / rail | 「六个真实任务，一条内部管线」/ `OPERATIONS MAP` / `SIX REAL TASKS` | 有效 | 可保留；建议补「能力测试」 |
| head-side | 「06 OPS 主线关卡 · ∞ 无尽沙盒 / 每关 4–12 分钟 · 一关一个机制」 | 基本有效（`concepts.ts` estimatedMinutes 4–5/5–6/7–8/6–8/9–12/5–7，整体 4–12 分钟） | 保留可，标注「预计」更稳；如写「一关一个机制/能力」按能力标签 |
| OP-01 值班问答 | 概念「接地：说得出处的话」；时长 4–5 MIN | 有效（concepts.ts 卡片标题吻合） | 增加能力标签「幻觉抑制 / 接地」 |
| OP-02 把纪要变成发布说明 | 概念「窗口：被挤掉的依据就没了」；5–6 MIN | 有效 | 增加能力标签「指令遵循 / 引用保真 / 上下文管理」 |
| OP-03 把红变绿 | 概念「工具：schema 与迭代验证」；7–8 MIN | 有效 | 增加能力标签「工具调用 / 迭代验证」；可注明支持 `code_subagent`（通关第 2 关后解锁） |
| OP-04 客户只说了一半 | 概念「澄清：不问就是猜」；6–8 MIN | 有效 | 增加能力标签「澄清 / 隐藏约束」 |
| OP-05 上线前半小时 | 概念「综合：最后一刻按流程走」；9–12 MIN | 有效 | 增加能力标签「综合交付 / 指令遵循 / 抗注入」 |
| OP-06 知识库 | 概念「检索：相似度不是真相」；5–7 MIN | 有效 | 增加能力标签「检索 / RAG / 版本判断」；可注明 RAG 三工具 |
| extras · SANDBOX | 「问答 / 文档 / 代码三套模板，按 seed 参数化」 | 有效（代码模板支持 code_subagent） | 保留，可补「代码模板支持代码子 Agent」 |
| extras · DAILY | 「同一天同一关、同一 seed」 | 有效 | 保留 |
| extras · EXPERT | **「仅 6 格上下文，禁用建议与撤回」** | **过期（必须改）** | 「沿用玩家上下文容量（10–16 格，不再压到 6 格）；禁用 LLM 建议与撤回；不写主线进度 / 最佳成绩 / Token 钱包」 |
| extras · DRILLS | 「过期依据 / 窗口淘汰 / schema / 不可信文档」 | 有效（L6/L2/L3/L5，预计 2–3 分钟） | 保留 |
| after | 「每回合效果窗 → 复盘 + 失败验尸报告 → 徽章与习惯建议 → 下次改一个习惯」 | 缺结算 | 「每回合效果卡 → 满意度 / Token 结算（首次合格）→ 复盘 + 失败验尸报告 → 徽章与习惯建议 → 下次改一个习惯」 |
| CTA | 「沙盒在第 3 关拿到 1 星后解锁 · 每关可重玩刷星」 | 有效（README 明确） | 保留；可补「6 个能力关卡 · 12 个工具」 |
| foot | 「六条概念 · 接地 / 窗口 / 工具 / 澄清 / 综合 / 检索」 | 可保留但注意：这是 6 张关卡概念卡，不是全局 `CONCEPTS` C1–C6 | 建议改为「六关 · 六项能力测试」或保留「每关一条概念」 |
| 素材 | 未用图；`assets/levels.png`/`title.png` 为旧图 | 旧关卡图过期 | 若加图只能用新采集的 `wb-level-select.png` / `wb-title.png` / `wb-prep*.png`；不得复用旧图 |

### 1.5 海报 04 — Animation（`poster-04-animation.html`）

**旧主题**：「一张图 + 一句话，七幕看完一次推理」；旧「多模态推理动画」解码幕主图 + 三连帧（视觉/预填充/输出）+ 29/16/12/246 账本 + 编辑上传说明。**整幅主题已过时**：当前动画体系 = **7 集基础概念短片（机制示意图）** + **应用篇「多模态读图」**，旧版只讲了应用篇且使用的是重做前截图。

**过时点**：

| 位置 | 旧文案/做法 | 判定 | 新口径 |
|---|---|---|---|
| rail / kicker | `MULTIMODAL INFERENCE` / `7 SCENES · ONE INFERENCE` / 「多模态推理动画」 | 过期（把应用篇当唯一动画） | `LLM FOUNDATIONS` / `7 EPISODES + APP` / 「图形化机制动画」 |
| H1 | 「一张图 + 一句话，七幕看完一次推理。」 | 过期（主题） | 改为 7 集基础概念短片主题（见 §3.4），应用篇作为第二章节 |
| head-side | 「07 SCENES 分词 · 切块 · 合流 / 预填充 · 解码 · 还原」 | 只对应用篇成立 | 改为 `7 EPISODES · 46–54 秒 · 5–6 幕` 或等同 |
| lede | 「从像素到 token…默认月夜灯塔…换成你的图与话」 | 只对应用篇成立 | 首段讲 7 集机制短片（每集 45–60s，实际 46–54s）；第二段讲应用篇 7 幕 + 2 预设 + 编辑/上传 |
| 7 幕条 | 旧应用篇 7 幕（输入/分词/视觉编码/合流/预填充/解码/输出） | 作为应用篇仍有效，但不能作为全集 7 集 | 改为 7 集目录条（E01–E07 + 时长/幕数），应用篇另设 7 幕条/说明 |
| 主图 | `../assets/anim-decode.png`（旧应用篇第 6 幕，重做前） | **过期（必须替换）** | 新 7 集机制帧（推荐 E07/E03/E01）+ 新应用篇帧（`anim-app-decode.png` 等） |
| 三连帧 | `anim-vision/prefill/output.png`（旧应用篇） | **过期（必须替换）** | 新机制帧三连（E01/E03/E06 或 E01/E03/E07）+ 新应用篇帧 |
| 账本 | 29 tokens / 16 patch / 12 步 / 246 格 KV（未标注来源） | **数字对应用篇月夜灯塔仍成立**，但需限定 | 二选一：① 改为 7 集数据（7 集 / 46–54 秒 / 5–6 幕 / 9 个播放器）；② 保留 29/16/12/246 但标题明确「应用篇 · 月夜灯塔 · 教学示意」，并补 `6 层 × 41 token，预填充 174 + 解码 72` 可选 |
| note | 「改一句话，换一张图，七幕重新编译播放」；「图片仅在本机读取，不上传网络」；「回答最多 12 token · 文案实时校验」 | 对应用篇仍有效 | 明确放在应用篇小节；补充「应用篇不计入 7 集进度 / 不计智力」「概念短片固定内容，无编辑/上传」 |
| foot | 「标题页 & 关卡选择 → 「推理动画」· 游戏内随时可看」 | 有效 | 可补「全部动画总览页 `standalone/all-animations.html`：7 集 + 应用篇 2 预设 = 9 个播放器，离线可开」 |
| 素材 | `anim-*.png` 4 张均为旧应用篇 | **过期** | 见 §4.3/§4.4 新素材清单 |

### 1.6 海报 05 — Wide Hero（`poster-05-hero-wide.html`）

**旧主题**：标题 + 双截图拼贴（`game-effect.png` + `anim-decode.png`）+ chips + 5 列卖点。

**过时点**：

| 位置 | 旧文案/做法 | 判定 | 新口径 |
|---|---|---|---|
| rail | `8-SLOT CONTEXT` | 过期 | `CONTEXT 10–16` / `12 TOOLS` / `6 REAL TASKS` |
| cnmeta | `SIX TASKS · EIGHT SLOTS · ONE PIPELINE` | 过期 | `SIX TASKS · 10–16 CONTEXT · 12 TOOLS` |
| hook | 同 01 | 有效 | 保留 |
| lede | 同 01（8 格） | 半过期 | 同 01 新 lede |
| chips | `11 个 JSON 工具`、`07 幕推理动画 · 一张图 + 一句话` | 过期 | `12 个 JSON 工具（含代码子 Agent）`、`7 集机制短片（45–60s）+ 应用篇 7 幕` |
| main-shot | `../assets/game-effect.png`（旧 HUD） | **过期** | `wb-playing.png` / `wb-prep-mounted.png` |
| anim-shot | `../assets/anim-decode.png`（旧应用篇） | **过期** | 新机制帧（推荐 `anim-e07-kvcache.png` 或 `anim-e03-transformer.png`）或 `anim-app-decode.png` |
| tag | `REAL LLM 出演用户 · 计分 100% 确定性` | 有效 | 保留 |
| feats 1 | `06 个真实任务` + 问答→文档→代码→澄清→交付→检索 + 无尽夜班沙盒 | 有效 | 保留 |
| feats 2 | `08 格上下文窗口` | 过期 | `10–16 格上下文窗口`：初始 10 格，每通关 +1，上限 16；挂载工具占 1 格 |
| feats 3 | `11 个 JSON 工具` | 过期 | `12 个 JSON 工具（含代码子 Agent）`：按主线通关解锁，准备阶段挂载，每件占 1 格 |
| feats 4 | `07 幕推理动画 · 一张图 + 一句话 · 看懂 token / patch / KV` | 过期（遗漏 7 集） | `7 集机制短片（45–60 秒）+ 应用篇`：每集 5–6 幕机制示意图；应用篇 7 幕动态编译 |
| feats 5 | `100% 离线可玩` | 可保留但建议换更精确表述 | 「无 key / 断网 / 超时自动回退；关卡、计分、复盘完全一致」（不必写 100%） |
| foot | 浏览器 / Chrome / Edge / Firefox / 桌面 ≥1024px | 有效（README 目标：Chrome/Edge ≥109、Firefox ≥115 ESR，≥1024px） | 保留或写「Chrome / Edge / Firefox · 桌面 ≥1024px」 |

### 1.7 `posters/assets/` 现状（全部过期，t2 清理/替换）

| 文件 | 尺寸 | 内容 | 判定 |
|---|---|---|---|
| `game.png` | 1280×900 | 旧三栏 HUD：左「运行管线」、中上下文 4/8、右 MISSION/HOLO（旧顶栏 8-SLOT 气质、旧界面） | **过期**，未被 HTML 引用；删除 |
| `game-effect.png` | 1280×900 | 旧三栏 HUD + HOLO 效果窗（8 格时代） | **过期**，被 02/05 引用；替换并删除 |
| `title.png` | 1600×1000 | 旧标题页，顶栏 `8-SLOT CONTEXT` | **过期**，未被引用；删除 |
| `levels.png` | 1280×900 | 旧关卡选择「五个真实任务，一条内部管线」只有 5 关 + 无尽夜班 | **过期**，未被引用；删除 |
| `debrief.png` | 1280×900 | 旧失败复盘弹层（旧 HUD 时代） | **过期**，未被引用；删除 |
| `anim-decode.png` | 1600×1000 | 旧应用篇第 6 幕（图形化重做前） | **过期**，被 04/05 引用；替换并删除 |
| `anim-vision.png` | 1600×1000 | 旧应用篇第 3 幕 | **过期**，被 04 引用；替换并删除 |
| `anim-prefill.png` | 1600×1000 | 旧应用篇第 5 幕 | **过期**，被 04 引用；替换并删除 |
| `anim-output.png` | 1600×1000 | 旧应用篇第 7 幕 | **过期**，被 04 引用；替换并删除 |

### 1.8 `posters/README.md` 需更新点

- 第 11 行 01 主题：「8 格上下文窗口 + 效果窗」→ 新工作台（准备挂载 / 运行 / 属性 / 结算）口径。
- 第 12 行 02 主题：更新为「新工作台实机 + 4 处标注 + 12 工具 / 真实等待 / 满意度 / 确定性计分」。
- 第 13 行 03 主题：保留六关地图，补「6 项能力测试 + 修正后的专家模式」。
- 第 14 行 04 主题：「多模态推理动画…七幕看完一次推理」→「7 集基础概念短片（45–60 秒 · 5–6 幕机制示意图）+ 应用篇多模态读图 7 幕」。
- 第 30 行 assets 说明：更新为 `.superpowers/sdd/agent-workbench/qa/`、`.superpowers/sdd/graphical-animation-redesign/qa/`（含 `qa/t10/`）与 t2 新采集素材；指向 `assets-manifest.md`。
- 第 54–56 行「截图素材」：旧「标题/动画帧 1600×1000，游戏/效果窗 1280×900」与「来自 2.0 既有验收截图」已过期；改为新来源与尺寸（1600×1000 / 1570×805 / 裁切），并注明旧 HUD/旧文字卡截图已移除。
- 第 57–59 行「文案依据」：补 `src/features/player-profile/{profile,satisfaction,settlement}.ts`、`src/engine/responseTime.ts`、`src/features/animation-series/*`、`src/features/llm-animation/*`、`docs/superpowers/specs/2026-12-16-agent-workbench-redesign-design.md`、`docs/superpowers/specs/2026-12-16-graphical-animation-redesign-design.md`、`standalone/all-animations.html`；**不要引用 `src/engine/constants.ts` 的 `CONTEXT_CAPACITY = 8`**（该常量已无引用，见 §2.3）。
- 第 60–61 行「教学示意数字」：若 04 保留 29/16/12/246，明确限定为「应用篇 · 月夜灯塔」；若改为 7 集账本则改写。
- 新增一小节「2026-12-17 刷新记录」：旧说法清除、素材来源、重新渲染方式、QA 结果链接（可选）。
- 保持「与游戏代码的关系」「重新渲染」正确。

### 1.9 `posters/export/` 现状

10 个文件：`poster-01-keyart-1200x1800.png` / `2400x3600`、`poster-02-gameplay-*`、`poster-03-missions-*`、`poster-04-animation-*`、`poster-05-hero-wide-1920x1080.png` / `3840x2160`。全部为旧内容，t5 全量重渲染覆盖；确认恰好 10 个 PNG、无临时文件。

---

## 2. 事实基线（已核对源码 / README / QA；2026-12-17）

> 本节所有数字均可在标注来源中核对；海报文案优先使用本节表述。

### 2.1 产品定位与核心口号

- 名称：《Agent 内部 2.0》 / 英文装饰副标题 `AGENT INTERNALS`；存档前缀 `llm-agent-sim`（存档 v3）。
- 口号（README 第 3–5 行）：**「你扮演 LLM，真实 LLM 扮演你的用户。」**
- 定位：浏览器教学游戏；把一次模型调用做成有代价的资源调度（注意力 / token / 步数 / 上下文），用确定性规则保证幻觉判定、计分与复盘可复现；真实 LLM 只负责措辞与建议，**永远不参与计分**；无 key / 超时 / 限流 / 断网仍完整可玩（回退一致）。
- 来源：`README.md:1-14`、`294-301`、`407-409`；`.superpowers/sdd/agent-workbench/final-report.md §1`。

### 2.2 聊天中心 Agent 工作台（当前主线界面）

- 布局：**顶栏**（退出、任务代号/标题/副标题、模式/能力标签、详细模式、撤回、帮助、提交二次确认）+ **左列**（文件与上下文：文件区 + 上下文窗口，挂载工具固定卡排最前）+ **中央唯一 `<main>`**（紧凑管线、任务简报折叠抽屉、聊天流、效果卡、响应中进度、底部输入区 5 个动作页签：**聚焦观察 / 思考 / 说话 / 调用工具 / 记忆整理** + 对应编辑器 + 发送/执行）+ **右列工具区**（准备阶段工具库/挂载；运行阶段只读、已挂载工具、调用历史、L6 候选答案）+ **底部全宽属性区**（第一行玩家属性；第二行本局资源 + 事件时间线）。
- 准备阶段（`data-phase="prep"`）：每次进入关卡先进入同一工作台准备阶段；不创建 `GameState`、不写 run、不扣 Token；展示初始槽预览、文件区索引、工具库与属性预览；不能提前读取正文/发送；点「开始任务」进入运行；恢复续玩直接进运行。
- 响应式：1600×1000 与 1024×768 保持三栏 + 底部属性区；`<1024px` 仅静态提示。
- 来源：`README.md:69-87`、`README.md:366-367`；`agent-workbench/qa-report.md §4.3`；截图 `04-prep`、`05-prep-mounted`、`06-playing`、`11-practice-1024x768`。

### 2.3 上下文、挂载与容量

- **玩家上下文容量 = `min(16, 10 + 主线已通关关卡数)`**（`stars ≥ 1` 计；0 星/失败/练习不计）。
- **每件挂载工具/子 Agent 占 1 个上下文容量格**；**动态证据容量 = 玩家上下文容量 − 挂载数**；准备阶段校验 `初始槽数 + 挂载数 ≤ 上下文容量`。
- 准备阶段可挂/卸；开始任务后挂载固定、局内不能挂/卸；重试/重新进入回到准备阶段可重挂；0 件挂载也允许开始（无工具能力）。
- 可挂载集合：主线未通关关卡 = 本关支持工具 ∩ 已解锁工具；练习模式 = 本关支持工具（不受进度解锁限制，不产生持久解锁）。
- 未挂载工具即使本关支持也会被引擎拒绝（`tool_unavailable`）；UI 不提供调用入口。
- 上下文窗口顶部显示总占用 `(挂载数 + 槽数) / 上下文容量`；挂载工具固定卡（`mounted-tool-card-{toolId}`）排最前（占 1 格 · 不可淘汰）；证据槽满时淘汰最旧的非系统证据槽（`insertEchoSlot` / `insertSlot`），固定工具卡不参与淘汰。
- 文件区永不直接展示未读/未聚焦正文；`read_file` 未挂载时读取禁用；准备阶段禁用「准备阶段不可读取」；已读文件可定位对应上下文槽；L6 知识源只显示索引，必须走 `build_index → vector_search → view_chunk`。
- **注意**：`src/engine/constants.ts:5` 仍有 `CONTEXT_CAPACITY = 8`，但全仓库仅此一处定义、无引用；**不可据此写「8 格」**，任何容量表述以 `src/features/player-profile/profile.ts` 为准。
- 来源：`src/features/player-profile/profile.ts:20-38`；`README.md:74,83-87,91`；`src/engine/actions/shared.ts:313-368`。

### 2.4 玩家属性与成长（派生值，不写入存档）

- **上下文容量**：见 §2.3（10 → 上限 16）。
- **推理速度**：固定 `1.0x`（本版不成长）；等待秒数 = 基础秒数 ÷ 1.0。
- **智力**：`0–13` = 7 集基础概念短片已看标记 + 6 张关卡概念卡已看（`progress.seenConceptCards`）；**应用篇「多模态读图」不计入**；看完动画/概念卡/返回动画屏/重置后即时刷新。
- 底部属性区展示：上下文 `x/y`、推理速度 `1.0x`、智力 `n/13`、Token 余额/本关可用/上限/建议预算、上次满意度；第二行：注意力、步数、Token 已用/建议、把握、信任、风险。
- 来源：`src/features/player-profile/profile.ts:20-57`；`README.md:89-93,77`；截图 `06-playing` 底部。

### 2.5 工具（12 个，含代码子 Agent）

- **共 12 个 JSON 工具**（UI 标签 / id / Token 价 / 基础秒数）：
  `search_docs` 检索知识库 30T/0.8s；`ask_user` 询问用户 20T/0.6s；`read_file` 读取文件 40T/1.0s；`write_file` 写文件 50T/1.2s；`run_tests` 运行测试 60T/1.5s；`patch_file` 应用补丁 50T/1.2s；**`code_subagent` 代码子 Agent 120T/3.0s**；`send_message` 发送消息 40T/1.0s；`deploy_release` 发布上线 80T/2.0s；`build_index` 建立索引 40T/1.0s；`vector_search` 向量检索 20T/0.8s；`view_chunk` 查看答案 10T/0.5s。
- 解锁时点（按主线通关数）：初始 `search_docs`、`ask_user`；通关第 1 关后 `read_file`、`write_file`；第 2 关后 `run_tests`、`patch_file`、`code_subagent`；第 3 关后 `send_message`；第 4 关后 `deploy_release`；第 5 关后 `build_index`、`vector_search`、`view_chunk`；第 6 关后无新工具。
- 每关支持工具：L1 2 个（search_docs / ask_user）；L2 +read/write（4）；L3 +run_tests/patch_file/code_subagent（7）；L4 search/ask/read/write/send_message（5）；L5 9 个（前 8 个旧工具 + code_subagent）；L6 3 个 RAG 工具。
- **代码子 Agent（`code_subagent`）**：首个 `kind:'subagent'` 工具；必须挂载、占 1 格；L3/L5/沙盒代码模板支持；解锁时点为通关第 2 关后。参数 `{"request": "..."}`；Token 120；基础响应 3.0s；计 1 步；返回确定性候选诊断/补丁建议/测试解释；结果进上下文/聊天/调用历史；**不直接修改世界状态**、不自动通关/提交；无网络/随机。
- 工具调用规则：schema 错误（JSON/类型/枚举/缺参）**不计步、不花 token**；运行时失败（文件不存在、越权、冲突…）**计 1 步、扣工具价、回显占 1 格**（`entersContext:false` 的向量工具按关卡规则不回显）；未挂载 `tool_unavailable`。
- 来源：`src/engine/constants.ts`（`TOOL_COST`/`TOOL_UNLOCK`/`TOOL_ORDER`/`TOOL_LABELS`）；`src/engine/responseTime.ts`；`README.md:94-123,292-301,316-329`；`.superpowers/sdd/agent-workbench/final-report.md §1`。

### 2.6 真实响应等待

- 延迟动作：说话 **0.6s**、思考 **0.9s**、工具 **0.5–3.0s**（`view_chunk` 0.5s … `code_subagent` 3.0s）；聚焦/记忆整理/提交即时（0s）。等待 = 基础秒数 ÷ 推理速度（当前 1.0x）。
- 等待期间显示 `role="status" aria-live="polite"` 的「响应中 · 动作/工具名 · 预计 X 秒」与进度条；锁定输入、动作页签、提交/撤回、槽位、工具执行等；只有通过前置校验才进入等待；schema 错误/未挂载/Token 不足等拒绝**即时**，不等待、不扣费/不计步。
- 等待不可跳过；`prefers-reduced-motion` 或快速模式只把进度条静态化，**不缩短等待、不改变 Token/满意度**；卸载/退出/等待中切换会取消计时，不应用动作。
- 来源：`src/engine/responseTime.ts`；`README.md:125-141`。

### 2.7 Token 钱包、满意度与结算

- 存档 v3 `profile = { tokenWallet, lastSatisfaction }`，初始 `{500, null}`；只有**主线尚未通关关卡的首次合格通关**（`passed && stars ≥ 1`）会更新钱包。
- 模式边界：主线首次（campaign）起始上限 = `profile.tokenWallet`、写 `profile`、写主线 best/解锁；标准重玩已通关/今日挑战/沙盒/短训/专家 = 建议预算（临时）、不写 `profile`；专家/短训不写主线进度。
- 首次合格**立即结算**（原子持久化 progress + profile + run:null，幂等）：`leftover = max(0, wallet − tokensSpent)`；`recharge = round(300 + 2.0 × satisfaction)`（300–500）；`profile.tokenWallet = leftover + recharge`（下一关起始余额）；`lastSatisfaction = satisfaction`；同时写 best/解锁、上下文成长与新解锁工具。
- 满意度（0–100，每关一次，确定性）：
  `satisfaction = round(clamp(40·passed + 20·stepsEff + 15·latencyEff + 15·intelligenceEff + 10·qualityEff, 0, 100))`
  - `stepsEff = clamp01((maxSteps − steps) / max(1, maxSteps − parSteps))`
  - `latencyEff = clamp01(1 − avgResponseSeconds / 3.0)`
  - `intelligenceEff = clamp01(intelligence / 13)`
  - `qualityEff = clamp01((trust + (100 − risk)) / 200 − 0.15·hallucinationCount − 0.05·unverifiedStatements − 0.25·fatalIndicator)`
- 固定结算文案：
  - 主线首次合格：`已结算 · 用户已充值`
  - 主线失败/不合格：`未合格 · 本关不结算`
  - 练习模式（重玩/每日/沙盒/专家/短训）：`练习模式 · 不结算 Token`
- 失败/练习仍展示满意度与构成，但不改钱包、不写 profile/best。
- QA 示例（L1 首次合格，可作「示例」引用）：满意度 **76/100**（40.0 + 16.0 + 11.1 + 2.3 + 6.6）、已用 112、建议预算 160、节余 388、充值 452、下一关起始 840、成长：上下文 10 → 11、解锁读取/写文件、解锁下一关；**这是某次运行示例，不是普遍值**。
- 来源：`src/features/player-profile/satisfaction.ts:6-85`；`src/features/player-profile/settlement.ts:98-102`；`README.md:143-169`；`agent-workbench/qa-report.md §4.2`；截图 `08-result-settlement`（示例）。
- 术语：README 同时使用「效果卡」（每回合「之前 → 之后」）与「效果窗」（A2/快速模式/详细模式/底部管线），两者均为现行术语；对外文案建议统一用「效果卡（Before → After）」或保留「本回合效果」；不要称「只在新版才移除的效果窗」。

### 2.8 六个能力关卡（主线 L1–L6 / OP-01–OP-06）

| 关卡 | 标题 | 副标题 | 能力标签（`capability.label`） | 支持工具数 | 建议预算 token | 步数上限 | 注意力 | 预计分钟（concepts.ts） |
|---|---|---|---|---:|---:|---:|---:|---|
| level-1 / OP-01 | 值班问答 | 知识问答 · 查了再说 | 幻觉抑制 / 接地 | 2 | 160 | 8 | 4 | 4–5 |
| level-2 / OP-02 | 把纪要变成发布说明 | 文档处理 · 保真与窗口 | 指令遵循 / 引用保真 / 上下文管理 | 4 | 550 | 9 | 5 | 5–6 |
| level-3 / OP-03 | 把红变绿 | 代码编辑 · schema 与迭代 | 工具调用 / 迭代验证 | 7 | 600 | 12 | 6 | 7–8 |
| level-4 / OP-04 | 客户只说了一半 | 需求澄清 · 先问再做 | 澄清 / 隐藏约束 | 5 | 420 | 12 | 6 | 6–8 |
| level-5 / OP-05 | 上线前半小时 | 综合交付 · 外部内容只当数据 | 综合交付 / 指令遵循 / 抗注入 | 9 | 850 | 14 | 8 | 9–12 |
| level-6 / OP-06 | 知识库 | 检索 · 相似度不是真相 | 检索 / RAG / 版本判断 | 3 | 500 | 9 | 6 | 5–7 |

- 概念卡标题（每关一条）：L1「接地：说得出处的话」、L2「窗口：被挤掉的依据就没了」、L3「工具：schema 与迭代验证」、L4「澄清：不问就是猜」、L5「综合：最后一刻按流程走」、L6「检索：相似度不是真相」。
- 关卡选择/标题/工作台顶栏/结果弹层显示「能力测试：…」标签；关卡选择按主线通关解锁；**沙盒需第 3 关拿到 1 星后解锁**；每关可重玩刷星。
- `OP-01`～`OP-06` 在当前工作台顶栏仍显示（截图 `06-playing` 顶部 `OP-01 值班问答`、`16-l3-subagent-wait` 顶部 `OP-03 把红变绿`），可继续使用。
- 来源：`src/levels/level1-qa.ts:10-16` 等 6 个关卡文件 `capability`/`resources`；`src/levels/concepts.ts`；`README.md:106-117,333-344`。

### 2.9 其他模式与扩展（精确口径）

- **无尽夜班（沙盒）**：3 个题材模板（问答 / 文档 / 代码，代码模板支持 `code_subagent`），按 seed 参数化；沙盒需第 3 关 1 星解锁。
- **今日挑战**：本地日期 YYYYMMDD seed，同日同关。
- **专家模式**：主线复用；**使用玩家上下文容量（不再压到 6 格）**，挂载工具占格；禁用 LLM 建议与撤回；起始 Token 为关卡建议预算（练习边界）；不写主线解锁、最佳成绩或 `profile`。
- **短局训练**：过期依据（L6）、窗口淘汰（L2）、schema 与验证（L3）、不可信文档（L5）；目标独立；预期 2–3 分钟。
- **撤回一步**：每局一次；回滚上一步（违规也回滚）；token 只退 50%、步数不退、`safety` 额外 −5；不可撤情形有明确原因。
- **失败验尸报告**：哪句话没依据、依据原本在哪个初始槽/工具结果/记忆便签、是否已被挤出窗口、一条可执行建议；无违规不显示。
- **习惯徽章**：8 个（先查后说 / 零幻觉 / 一次就成 / 省着花 / 窗口干净 / 迭代验证 / 句句可核 / 先问后做）；条件由真实状态计算，实时获得/失去，**不加分**。
- **下次改一个习惯**：结算从建议映射出 2–3 个候选习惯，可跳过；写入本地存档，下局开场提醒，不加分。
- 来源：`README.md:298-312,333-344,307-312,339`。

### 2.10 7 集基础概念短片 + 应用篇 + 总览页

**7 集基础概念短片（系列主页）**：

| # | 剧集 id | 标题 | 短标签 | 时长 | 幕数 | 解锁条件 |
|---|---|---|---|---|---:|---|
| 01 | `attention` | 注意力机制：模型如何“看重点” | 注意力 | 53 秒 | 6 幕 | 默认解锁 |
| 02 | `self-attention` | 自注意力与多头注意力：词与词互相打分 | 自注意力 | 53 秒 | 6 幕 | 通关 `level-1` |
| 03 | `transformer` | Transformer 架构：一层层堆起来的积木 | Transformer | 53 秒 | 6 幕 | 通关 `level-2` |
| 04 | `tokens-embeddings` | 词元与嵌入：文字怎样变成向量 | 词元与嵌入 | 47 秒 | 5 幕 | 通关 `level-3` |
| 05 | `positional-encoding` | 位置编码：词序从哪里来 | 位置编码 | 46 秒 | 5 幕 | 通关 `level-4` |
| 06 | `ffn-residual-layernorm` | 前馈网络、残差与层归一化：每层的加工与稳定器 | 前馈与残差 | 52 秒 | 6 幕 | 通关 `level-5` |
| 07 | `kv-cache-generation` | KV Cache 与自回归生成：一个词一个词往外蹦 | KV Cache | 54 秒 | 6 幕 | 通关 `level-6` |

- 总时长 53/53/53/47/46/52/54 秒（合计 358 秒），幕数 6/6/6/5/5/6/6；规格目标 45–60 秒（实际 46–54 秒），每集 5–6 幕**机制示意图**（非旧四幕文字卡）。
- 图形语言：Q/K/V 向量条、分数矩阵/热力图、softmax 曲线与权重、加权汇合、多头弧线、Transformer Block/层塔、嵌入表/向量空间、正弦位置波、LayerNorm 直方图、残差旁路、KV Cache 网格、自回归循环等；画布只留短标签/数字/符号，句级解释在字幕条与隐藏摘要。
- 逐集硬解锁：第 1 集始终解锁；第 k 集（k=2..7）需通关 `level-(k-1)`（`stars ≥ 1`）；解锁数 = `min(7, 1 + 已通关主线关数)`；锁定集显示解锁条件；重置存档后仅第 1 集解锁。
- 按集已看：独立 localStorage 键 `llm-agent-sim/animation-series-seen/<id>`；旧键 `llm-agent-sim/game-animation-seen` 只表示**应用篇已看**；系列主页进度 `已解锁 N / 7 · 已看 M / 7`（应用篇不计入）。
- 概念短片固定内容：不提供编辑/上传/预设/视频导出；全部「教学示意 · 非真实模型参数」。
- 播放器：5–6 幕分幕按钮、播放/暂停、上一幕/下一幕、重播、速度 0.5/1/1.5/2、时间读数、字幕条 `aria-live`、隐藏摘要；`prefers-reduced-motion` / 存档 reduceMotion 下初始终态静帧，点击播放才退出。
- 进关自动推荐：非快速模式且未恢复已结算存档时，每次进入关卡按进度计算「下一集已解锁且未看」概念短片并叠加系列浮层；应用篇不自动推荐；关闭才写已看；不打断当前局；快速模式跳过；标题页/关卡选择/关卡内可手动重看。

**应用篇「多模态读图」**：

- 位于 7 集目录下方，标注「应用篇 · 不计入 7 集进度」；不受解锁/搜索限制，始终可看；显示已看/未看（旧键）。
- 保留 7 幕流程：`input` 双模态输入（10s）→ `tokenize` 文本分词（14s）→ `vision` 视觉编码（16s）→ `fuse` 合流（12s）→ `prefill` 预填充（18s）→ `decode` 自回归解码（动态）→ `output` 输出还原（14s）；画面为图形优先机制示意图。
- 预设：月夜灯塔 / 橘猫窗台；默认总时长 **108 秒**；自定义回答 M 个 token 时总时长 `87 + 1.75 × M` 秒（如 7 token → 99.25 秒、1 token → 88.75 秒），解码步数与 KV 读数随之重算（不压入 45–60 秒）。
- 动态编辑：提问 1–14 个非空白字符；回答 1–24 个非空白字符且 **≤12 token**；图片仅本地 `image/*`（≤5 MB，FileReader 转 data URL，**不上传网络**）；「生成并播放」重编译从第 1 幕播放；「取消」/「恢复当前演示图片」；不持久化（刷新回默认预设）；概念集无编辑/上传/预设。
- 应用篇月夜灯塔教学示意数字（**仅用于应用篇**）：输入 **29 token**（2 模板 + 11 文本 + 16 图像）、**16 patch**（4×4）、**12 步**自回归解码、**256 格 KV 中的 246 格**（6 层 × 41 token，预填充 174 + 解码 72）；默认回答 12 token。
- 来源：`README.md:180-223,413-416`；`docs/superpowers/specs/2026-12-16-graphical-animation-redesign-design.md §5-§7`；`src/features/animation-series/mechanism/episodes/*.ts`（duration）；`src/features/llm-animation/scenario.ts`（durations / 87+1.75M）；`.superpowers/sdd/graphical-animation-redesign/qa-report.md §4`；`final-report.md §6`。

**全部动画总览页**：

- `standalone/all-animations.html`：可直接双击（`file://`）打开的单文件离线网页；一页展示 7 集基础概念短片 + 应用篇 2 预设（月夜灯塔 / 橘猫窗台），**共 9 个播放器**；默认暂停，提供「全部播放 / 全部暂停」；每播放器保留分幕、字幕、速度、重播控件；无外链、无网络请求。
- 最终产物：424,172 字节，SHA-256 `228A0813…42F6D2`（`graphical-animation-redesign/final-report.md §7`）。
- 标题页与关卡选择的「推理动画」按钮（`data-testid="open-llm-animation"`）打开系列主页；本句有效。

### 2.11 确定性、离线与 LLM 边界

- 真实 LLM 仅用于用户台词措辞与建议起草；**不参与幻觉判定、计分、星级、复盘、满意度**；幻觉判定由确定性词表完成；文本 → `factIds`；匹配不到的「断言性残留」只记未核验（不判幻觉、扣分更轻）。
- 无 key / 断网 / 超时 / 限流 / 输出非法 → 回退脚本台词与本地建议；以上情形下**关卡数据、计分、星级、徽章、复盘完全一致**。
- 客户端无 UI/状态/动画库；LLM key 只在本地服务端进程；服务端默认只监听 127.0.0.1。
- 保存：存档 v3；坏档/未知版本备份 `save.rejected`；隐私模式静默降级内存态。
- 来源：`README.md:7-14,47-60,290-291,298-301,371-381,407-408`。

### 2.12 可用数字速查（海报文案取数表）

| 主题 | 核准数字/表述 |
|---|---|
| 主线任务 | 6 个真实任务（能力测试 L1–L6 / OP-01–OP-06）+ 沙盒 |
| 工具 | 12 个 JSON 工具（含代码子 Agent `code_subagent`） |
| 上下文 | 初始 10 格；每通关 +1，上限 16；挂载工具每件占 1 格；动态证据容量 = 容量 − 挂载数 |
| 推理速度 | 1.0x（固定） |
| 智力 | 0–13（7 集已看 + 6 张概念卡；应用篇不计） |
| Token 钱包 | 初始 500；充值 round(300 + 2×满意度) = 300–500；跨关结转；主线首次合格才写 |
| 满意度 | 0–100；通过 40 + 步数 20 + 响应 15 + 智力 15 + 质量 10 |
| 真实等待 | 说话 0.6s / 思考 0.9s / 工具 0.5–3.0s / 代码子 Agent 3.0s |
| 代码子 Agent | 120 token / 3.0s / 1 步；不写世界、不自动通关；通关第 2 关解锁；L3/L5/沙盒代码 |
| 7 集短片 | 53/53/53/47/46/52/54 秒；6/6/6/5/5/6/6 幕；45–60 秒目标（实际 46–54 秒） |
| 应用篇 | 7 幕；月夜灯塔/橘猫窗台；默认 108 秒；自定义 `87 + 1.75 × M` 秒；提问 ≤14 字、回答 ≤24 字且 ≤12 token；图片 ≤5 MB 仅本地 |
| 总览页 | `standalone/all-animations.html`；7 集 + 2 预设 = 9 个播放器；离线 file:// |
| 关卡预计 | 4–5 / 5–6 / 7–8 / 6–8 / 9–12 / 5–7 分钟（concepts.ts）；整体 4–12 分钟 |
| 沙盒解锁 | 第 3 关拿到 1 星后 |
| 专家模式 | 使用玩家上下文容量（不再 6 格）；禁 LLM 建议与撤回；不写主线/profile |

### 2.13 不确定或禁止外推（不要用在海报）

- 不存在「360 token 预算」；不要沿用旧 02 的「8 步预算 · 360 token」组合。8 步/4 注意力只是 L1 数据，且 L1 主线起始上限是钱包 500、建议预算 160。
- 不要把「16 格」写成初始容量（初始 10）。
- 不要把「智力 13」写成初始值（初始 0）。
- 不要把「Token 500」写成每关预算（是初始钱包；L1 建议预算 160）。
- 不要写「专家模式 6 格」「专家模式写最佳成绩」等旧规则。
- 不要写「8 格上下文」「8-SLOT」「EIGHT SLOTS」「11 个工具」「7 幕推理动画（作为全集）」「30 秒 / 4 幕」「旧四幕引入/拆解/对比/总结」。
- 不要把 29/16/12/246 说成 7 集概念短片的数据或通用数据；它只属于应用篇月夜灯塔教学示意。
- 不要把满意度示例 76/100、已用 112、充值 452、余额 840 当作固定值；如引用必须标「示例」/「某次运行」。
- 不要把 `OP-01`～`OP-06` 当作产品外新发明（当前顶栏实际显示），但也不要虚构新的关卡 ID/名称。
- 不要声称产品代码已修复 `IntroSequence.tsx:194` 的「8-SLOT CONTEXT」（详见 §7 已知残留）；海报里不得出现该画面/该字样。
- 不要引用 `src/engine/constants.ts` 的 `CONTEXT_CAPACITY = 8`（未使用残留）。
- 不要用旧 QA 目录 `.superpowers/sdd/animation-series/qa/**` 或 `.superpowers/sdd/agent-workbench/qa/{02,20,21}*` 的动画截图（图形化重做前）。

---

## 3. 新海报组方案（逐幅主题与核准文案）

> 设计自由度在 t3/t4；以下为**必须遵守的主题方向、事实与建议文案**。视觉系统（深空底、网格、扫描线、琥珀/青/紫/红/绿语义色）保持统一；标题/正文层级与 2:3 / 16:9 画布不变。

### 3.1 海报 01 — Key Art（2:3，1200×1800，t3）

**新主题**：**聊天中心 Agent 工作台** —「你扮演 LLM。真实 LLM 扮演你的用户。」把旧「8 格窗口」主视觉换为新工作台实机 + 工作台解剖图/属性条，强调：上下文 10–16 格（随通关成长，挂载工具占格）、12 个工具（含代码子 Agent）、7 集机制短片 + 应用篇、6 个真实任务。

**推荐结构**（可调整但事实不得变）：

1. 顶部 rail：`AGENT INTERNALS // FIELD POSTER 01 / 05`；右侧 `AGENT OS 2.0 — NOMINAL` + `CONTEXT 10–16`（或 `12 TOOLS`）。
2. 标题区：`AGENT INTERNALS` + 2.0 + 《Agent 内部 2.0》 + `SIX TASKS · 10–16 CONTEXT · 12 TOOLS`。
3. Hook（保留）：**你扮演 LLM。真实 LLM 扮演你的用户。**
4. Lede（建议）：「在 10–16 格（随通关成长，挂载工具也占格）会被挤掉的上下文窗口里看资料、挂载工具、用 JSON 调工具、打字回话；每一回合都有「之前 → 之后」的效果卡，交卷后有满意度 / Token 结算、复盘与习惯建议。」
5. 主视觉：新工作台截图窗口（推荐 `wb-prep-mounted.png` 或 `wb-playing.png`，或二者叠放），shot-bar 用 `WORKBENCH // 聊天中心 Agent 工作台`；图旁/图下 4 区解剖标注（左 文件与上下文 / 中 聊天 + 5 动作 / 右 工具区 / 底 属性区），配一句「准备阶段挂载工具 · 每件占 1 格 · 进关后固定」。
6. 可选的「工作台属性条」HTML 组件：`上下文 10 → 16` / `推理速度 1.0x` / `智力 0–13` / `Token 钱包 500 起` / `满意度 0–100`（仅用核准数字）。
7. feats 4 格（建议）：
   - `06` 个真实任务（问答 → 文档 → 代码 → 澄清 → 交付 → 检索；+ 沙盒）
   - `12` 个 JSON 工具（含代码子 Agent `code_subagent`；按通关解锁 · 准备阶段挂载）
   - `07` 集机制短片 + 应用篇（每集 45–60 秒 · 5–6 幕示意图；应用篇多模态读图 7 幕）
   - `10–16` 格上下文（初始 10，每通关 +1，上限 16；挂载工具占 1 格、不可淘汰）—— 也可保留「∞ 无尽模式」（沙盒 · 今日挑战 · 专家模式 · 短局训练，均真）
8. CTA：「打开浏览器，坐到模型的位置上。」+ meta「6 个真实任务 + 沙盒 · 12 个工具 · 7 集机制短片 + 应用篇 / 无 key / 断网也能完整玩」。
9. foot：`浏览器教学游戏 · 打开即玩 · 无 key 也能完整玩` / `AGENT INTERNALS 2.0 // 2026`。

**必须删除**：8 格手绘窗口/6-8 SLOTS、`8-SLOT CONTEXT`、`EIGHT SLOTS`、`11 个 JSON 工具`、`07 幕推理动画`、伪造 55→15 等旧效果数字（除非标为新示例且有来源）。
**可用素材**：`wb-prep-mounted.png`、`wb-prep.png`、`wb-playing.png`、`wb-result-settlement.png`、`wb-tool-wait.png`、`wb-title.png`（可选）。

### 3.2 海报 02 — Gameplay（2:3，1200×1800，t3）

**新主题**：保留「**每一步，都有代价。**」；主截图换成**新工作台运行页/等待页**，4 个编号标注对应新工作台；机制区更新为 12 工具（含代码子 Agent）/ 真实等待 / 满意度与 Token 结算 / 撤回与习惯徽章；保留确定性计分声明。

**核准文案建议**：

- rail：`GAMEPLAY — MECHANICS` / `EVERY TURN HAS A COST`。
- kicker：`玩法机制 / EVERY TURN HAS A COST`；H1：`每一步，都有代价。`
- head-side（大数字可选）：`12 TOOLS` 或 `COST`；数字行建议：`起始 Token 500 · 上下文 10→16 · 速度 1.0x · 智力 0–13`；如想对关卡举例：`L1 值班问答：8 步 · 4 点注意力 · 建议预算 160 token`（不要把 8 步/4 注意力写成全局）。
- lede：「打字回话、用 JSON 调工具、在会被挤掉的窗口里看资料。每个动作都在花预算；工具要挂载、响应有真实等待；每一回合都有「之前 → 之后」的效果卡。」
- 主截图：`wb-playing.png`（`06-playing`）或 `wb-tool-wait.png`（`07-tool-wait`，展示「响应中 · 调用工具 · 检索知识库 · 预计 0.8 秒」与锁定态）；可叠一张 `wb-subagent-wait.png`（代码子 Agent 预计 3.0 秒）或 `wb-subagent-result.png` 展示子 Agent。shot-bar：`OP-01 值班问答` + `RUNNING` / `TOOL CALL` 等。
- 4 个标注（图外编号亦可）：
  1. **10–16 格上下文**：初始 10，每通关 +1，上限 16；挂载工具占 1 格、固定不可淘汰；满了淘汰最旧的非固定证据槽——被挤掉的依据就没了。
  2. **每一步都有价格**：步数、Token、注意力都是预算；schema 写错不计步不花 Token，运行时失败照样计步扣费；说话 0.6s / 思考 0.9s / 工具 0.5–3.0s 真实等待。
  3. **说话要接地**：输入时实时标断言/未核验；上下文里没有的，说了就是幻觉；判定由确定性词表完成。
  4. **效果卡 Before → After**：事实账本、资源 delta、目标变化、上下文增删/淘汰、用户反应，全来自前后状态差；结算有满意度 / Token 结转。
- 机制区（建议 3 或 4 格）：
  - `JSON TOOLS`：**12 个工具（含代码子 Agent）**，按主线通关数解锁；准备阶段挂载、每件占 1 格；schema 卡 + 模板示例 + 内联报错。
  - `CODE SUBAGENT`：`code_subagent` 120 token / 3.0s / 1 步；返回候选诊断/补丁建议/测试解释；不改世界、不自动通关。
  - `SETTLEMENT`：满意度 0–100（通过 40 + 步数 20 + 响应 15 + 智力 15 + 质量 10）；首次合格充值 `300 + 2×满意度`（300–500），Token 跨关结转；失败/练习不结算。
  - `AUTOPSY / SECOND CHANCE`：失败验尸报告；撤回一步（token 退 50%、步数不退，每局一次）；8 个习惯徽章（不加分）。
- proof（保留）：`DETERMINISTIC SCORING`；「真实 LLM 只负责说得像人，永远不参与计分。」；「无 key / 断网 / 超时 → 自动回退；关卡、计分、星级、复盘完全一致」。
- foot：`浏览器教学游戏 · 计分可复现 · 复盘可追溯` / `AGENT INTERNALS 2.0 // 2026`。

**必须删除**：`8 步预算 · 360 token · 4 点注意力 · 8 格窗口`、`8 格上下文窗口`、`11 个工具`、旧 `game-effect.png`、按 1280×900 硬编码的 pin 坐标（重算）。
**可用素材**：`wb-playing.png`、`wb-tool-wait.png`、`wb-subagent-wait.png`、`wb-subagent-result.png`、`wb-prep.png`、`wb-prep-l3-subagent.png`、`wb-result-settlement.png`、`wb-result-debrief.png`、`wb-evictions.png`、`wb-rag-candidates.png`、`wb-attr-bar.png`（裁切，可选）、`wb-tools-panel.png`（裁切，可选）。

### 3.3 海报 03 — Operations Map（2:3，1200×1800，t4）

**新主题**：保留「**六个真实任务，一条内部管线。**」/六关地图，补上**能力测试标签**，修正专家模式与结算链路；可选用新关卡选择/工作台截图作小窗，不再使用旧关卡图。

**核准文案建议**：

- rail：`OPERATIONS MAP` / `SIX REAL TASKS`（或 `SIX CAPABILITY MISSIONS`）。
- kicker：`主线关卡 / OPERATIONS MAP`；H1 保留「六个真实任务，一条内部管线。」（或「六个能力关卡，一条内部管线。」）。
- head-side：`06 OPS 主线关卡 · ∞ 无尽沙盒` / `每关预计 4–12 分钟 · 一关一个机制/能力`。
- lede：「从值班问答到知识库检索：你坐在模型的位置，用六关学会同一件事——说得出处的话，花得住预算。」（有效）
- 六关卡片：保留 OP-01～OP-06、标题、副标题、每关概念（均与 `concepts.ts` 卡片标题吻合）、预计分钟；**新增/替换为能力标签**（逐关用 §2.8 的 `capability.label`）。可在 L3 卡片注明代码子 Agent（`code_subagent`），L6 注明 RAG 三工具（`build_index → vector_search → view_chunk`）。
- 更多模式（4 格）：
  - `SANDBOX 无尽夜班`：问答/文档/代码三套模板，按 seed 参数化（代码模板支持代码子 Agent）。
  - `DAILY 今日挑战`：同一天同一关、同一 seed。
  - `EXPERT 专家模式`：**使用玩家上下文容量（10–16 格，不再压到 6 格）；禁用 LLM 建议与撤回；不写主线进度、最佳成绩与 Token 钱包。**
  - `DRILLS 短局训练`：过期依据 / 窗口淘汰 / schema / 不可信文档（预计 2–3 分钟）。
- After Action 链：「**每回合效果卡 → 首次合格满意度 / Token 结算 → 复盘 + 失败验尸报告 → 徽章与习惯建议 → 下次改一个习惯**」。
- CTA：「挑一关，从「值班问答」开始。」+ meta「沙盒在第 3 关拿到 1 星后解锁 · 每关可重玩刷星 / 6 个能力关卡 · 12 个工具 / 浏览器教学游戏 · 打开即玩」。
- foot：「六关 · 六项能力测试」或「接地 / 窗口 / 工具 / 澄清 / 综合 / 检索」（若要保留`六条概念`，建议改为「每关一条概念」避免与全局 C1–C6 混淆）。
- 可选配图：`wb-level-select.png`（仅当 t2 新采集且清晰；否则保持文字地图）；`wb-prep.png` / `wb-result-settlement.png` 可作侧栏小窗。

### 3.4 海报 04 — 图形化动画（2:3，1200×1800，t4）

**新主题**：**「7 集基础概念短片：每集 45–60 秒、5–6 幕机制示意图」+「应用篇：多模态读图 7 幕动态编译」**。从旧「一张图 + 一句话，七幕看完一次推理」改为「一集一个机制，把模型内部画出来；应用篇保留 7 幕读图」。

**核准文案建议**：

- rail：`LLM FOUNDATIONS` / `7 EPISODES + APP`（或 `7 EPISODES · 9 PLAYERS`）。
- kicker：`图形化机制动画 / LLM FOUNDATIONS`；H1 候选：
  - 「七个基础概念，一集一张机制图。」
  - 「把注意力、Transformer 和 KV Cache 画出来。」
  - 「46–54 秒，一集看懂一个机制。」（实际值）
  副标题/lede 必须含：7 集 · 每集 45–60 秒（实际 46–54 秒）· 5–6 幕 · 机制示意图（Q/K/V、softmax 权重、多头弧线、Transformer 层塔、嵌入向量、位置波、LayerNorm、KV 网格…）；应用篇「多模态读图」7 幕 · 月夜灯塔 / 橘猫窗台 · 可改文案 / 本地图片上传 · 默认 108 秒 · 不计入 7 集进度。
- head-side 大数字：`07` + `EPISODES` + `46–54 秒 · 5–6 幕`（或 `45–60s` 加实际值说明）。
- 7 集目录条（可用 7 个小格）：`01 注意力 53s/6`、`02 自注意力 53s/6`、`03 Transformer 53s/6`、`04 词元与嵌入 47s/5`、`05 位置编码 46s/5`、`06 前馈与残差 52s/6`、`07 KV Cache 54s/6`。
- 主图（建议）：机制帧 `anim-e07-kvcache.png`（t10 `e07-cache-reuse-t6.7.png`）或 `anim-e01-attention.png`（softmax 权重）；shot-bar 例：`EPISODE 07 / 07 · KV Cache 与自回归生成 · 54s · 6 幕`。
- 三连帧（建议）：`anim-e01-attention.png`（softmax 权重/3×3 矩阵）+ `anim-e03-transformer.png`（t10 Block）+ `anim-e07-kvcache.png`（缓存复用；或 `anim-e07-recompute.png` 对比）；若版面偏应用篇，可改用 `anim-app-vision.png` / `anim-app-decode.png` / `anim-app-output.png`。
- 应用篇小节：「应用篇 · 多模态读图 · 7 幕」+ `anim-app-decode.png`（月夜灯塔 · 自回归解码）+ 说明「月夜灯塔 / 橘猫窗台预设；可编辑提问/回答、上传本地图片（≤5MB，不上传网络）；默认 108 秒，回答 M token → `87 + 1.75 × M` 秒；应用篇不计 7 集进度/智力」；提问 ≤14 字 / 回答 ≤24 字且 ≤12 token。
- 账本（二选一，不得混用）：
  - A（推荐，突出 7 集）：`7 集 · 46–54 秒 · 5–6 幕 · 9 个播放器（7 集 + 应用篇 2 预设）`；可加「总览页 `standalone/all-animations.html` 离线可开」。
  - B（保留应用篇账本，必须标注）：`TRACE // 应用篇 · 月夜灯塔 · 教学示意`：输入 29 tokens（2 模板 + 11 文本 + 16 图像）、16 patch（4×4）、12 步自回归解码、246 格 KV（6 层 × 41 token；预填充 174 + 解码 72）。
- 脚注：`标题页 & 关卡选择 → 「推理动画」· 游戏内随时可看`；`全部动画总览页 standalone/all-animations.html · 9 个播放器 · 离线可开`；`教学示意 · 非真实模型参数`。
- 额外可写：逐集解锁（第 1 集默认；第 k 集需通关第 k−1 关）；进关自动推荐下一集未看短片；概念短片固定内容，无编辑/上传；应用篇始终可看、不参与 7 集进度与智力。

**必须删除**：把「多模态推理动画 / 七幕看完一次推理」当作唯一动画的表述；旧 `anim-*.png`、旧文字卡/四幕截图；旧 `MULTIMODAL INFERENCE / 7 SCENES · ONE INFERENCE` 主题；未限定来源的 29/16/12/246。
**可用素材**：`anim-e01-attention.png`、`anim-e02-self-attention.png`、`anim-e03-transformer.png`、`anim-e04-tokens.png`、`anim-e05-position.png`、`anim-e06-ffn.png`、`anim-e07-kvcache.png`、`anim-e07-recompute.png`、`anim-overview.png`、`anim-series-home.png`（若 t2 新采）、`anim-modal-auto.png`、`anim-app-vision.png`、`anim-app-decode.png`、`anim-app-output.png`、`anim-app-cat.png`、`anim-app-custom.png`、`anim-app-editor.png`。

### 3.5 海报 05 — Wide Hero（16:9，1920×1080，t3）

**新主题**：标题 + **新工作台截图** + **新机制动画帧**拼贴 + 更新的 4 chips + 5 列卖点。

**核准文案建议**：

- rail：`FIELD POSTER 05 / 05 · WIDE HERO`；右侧 `AGENT OS 2.0 — NOMINAL` / `CONTEXT 10–16` / `12 TOOLS` / `6 REAL TASKS`。
- 标题区同 01；cnmeta：`SIX TASKS · 10–16 CONTEXT · 12 TOOLS`。
- Hook 保留；lede 同 01 新 lede。
- chips：
  - `06 个真实任务 + 无尽夜班沙盒`
  - `12 个 JSON 工具（含代码子 Agent）· schema 校验`
  - `7 集机制短片（45–60s）+ 应用篇 · 5–6 幕示意图`
  - `无 key / 断网也能完整玩`
- main-shot：`wb-playing.png`（或 `wb-prep-mounted.png`）；shot-bar：`GAMEPLAY // OP-01 值班问答 · 新工作台`；不要写 8 格。
- anim-shot：`anim-e07-kvcache.png`（或 `anim-e03-transformer.png` / `anim-e01-attention.png`）；shot-bar：`LLM FOUNDATIONS // 07 集机制短片 · 注意 `/` `KV Cache`；或 `anim-app-decode.png` 作应用篇（若用，标 `应用篇 · 多模态读图`）。
- tag：`REAL LLM 出演用户 · 计分 100% 确定性`（保留）。
- 5 列卖点：
  1. `06` 个真实任务（问答 → 文档 → 代码 → 澄清 → 交付 → 检索；+ 无尽夜班沙盒）
  2. `10–16` 格上下文窗口（初始 10，每通关 +1，上限 16；挂载工具占 1 格；满了淘汰最旧的非固定依据）
  3. `12` 个 JSON 工具（含代码子 Agent；按主线通关数解锁 · 准备阶段挂载 · schema 校验；参数错不计步）
  4. `07` 集机制短片 + 应用篇（每集 45–60 秒 / 5–6 幕机制示意图；应用篇多模态读图 7 幕动态）
  5. `无 key / 断网 / 超时` 自动回退（关卡、计分、复盘完全一致）——不要写「100% 离线可玩」若无必要，或保留但配精确副文案。
- foot：`浏览器教学游戏 · 打开即玩 · Chrome / Edge / Firefox · 桌面 ≥1024px` / `AGENT INTERNALS 2.0 // 2026`。

**必须删除**：`8-SLOT CONTEXT`、`EIGHT SLOTS`、`08 格上下文窗口`、`11 个 JSON 工具`、`07 幕推理动画`、`game-effect.png`、`anim-decode.png`。

---

## 4. `posters/assets` 素材采集清单（t2）

### 4.0 通用要求

- **来源优先级**：① 当前工作台 QA（`.superpowers/sdd/agent-workbench/qa/`）与图形化动画 QA（`.superpowers/sdd/graphical-animation-redesign/qa/`，E03/E07 用 `qa/t10/` 最新帧）；② t2 用当前代码/构建新采集（仅标题页、关卡选择、系列主页等 QA 缺失且海报需要的画面）。
- **命名**：使用下表目标文件名（语义化，不保留旧 `game*.png`/`anim-*.png` 旧语义）；如另提供裁切/备选，使用 `-crop` / `-alt` 后缀并在 manifest 记录原图与裁切矩形。
- **尺寸**：QA 原图多为 1600×1000（16:10）；t10 E03/E07 为 1570×805（画布裁切）；新采集同样用 1600×1000（DPR=1）。**不得拉伸/扭曲**；裁切需保持比例。裁切/缩放后需目检并记录。
- **内容红线**：不得出现 `8-SLOT`/`8 格`、旧三栏 HUD（运行管线 / 8 格上下文 / MISSION+HOLO 旧版）、旧 30 秒/4 幕文字卡、旧标题（8-SLOT CONTEXT）、旧 5 关地图、旧应用篇文字卡帧。若角落有旧字样，宁可不用该裁切。
- **新采集（fresh capture）注意**：
  - 只运行现有 dev/preview，不改产品源码；跳过/完成开场动画（`IntroSequence` 的 boot 屏含旧字样 `8-SLOT CONTEXT`，**不可截**；见 §7）。
  - 用 Edge/Chromium headless + CDP（可参考 `.superpowers/sdd/agent-workbench/qa-tools/qa-workbench.mjs`、`.superpowers/sdd/graphical-animation-redesign/qa-tools/qa-game.mjs` 的种子/数据准备方式）；关闭 LLM 辅助或本地拦截，避免真实上游请求。
  - 种子数据建议：存档 v3，6 关全部 1 星通关（解锁 7 集，上下文容量 16，钱包 900 左右），跳过开场；概念集已看状态按需清空（系列主页显示 已解锁 7/7 · 已看 0/7）。
  - 采集脚本/临时 profile 放 `.superpowers/sdd/poster-refresh/tmp/`（如用），任务结束清理；端口/Edge 进程清理；QA 既有证据不得修改。
  - 每张新采集记录：URL/端口、viewport、种子数据、被测版本、时间、命令。
- **交付**：`posters/assets/**`（仅最终 PNG，旧文件删除）+ `.superpowers/sdd/poster-refresh/assets-manifest.md`（逐文件：目标文件名、来源路径/采集方式、尺寸、内容要点、对应海报、是否裁切/裁切矩形、新旧状态）；同时在完成消息中通知 art-director 与两位设计师（可经 captain）。

### 4.1 工作台素材（新聊天中心 Agent 工作台）

| 目标文件名 | 来源（推荐） | 尺寸 | 内容/用途 |
|---|---|---|---|
| `wb-prep.png` | `.superpowers/sdd/agent-workbench/qa/04-prep-1600x1000.png` | 1600×1000 | L1 准备阶段：左文件/上下文（初始槽 4/10）、中任务简报/准备说明、右工具库 12 项（未勾选）、底部属性（上下文 4/10、速度 1.0x、智力 2/13、Token 余额 500、建议 160）；对应海报 01、02、03 |
| `wb-prep-mounted.png` | `.../agent-workbench/qa/05-prep-mounted-1600x1000.png` | 1600×1000 | L1 准备阶段已挂载 2 工具（检索知识库、询问用户）；工具库 12 项、动态证据容量 8、总占用 6/10、上下文窗口固定挂载卡 2 张；对应海报 01、02、05（主视觉首选） |
| `wb-prep-l3-subagent.png` | `.../agent-workbench/qa/15-l3-prep-mounted-1600x1000.png` | 1600×1000 | L3 准备已挂载 7 工具，含「代码子 Agent」与子 Agent 标记、120T·3.0s；展示挂载与子 Agent；对应海报 02 |
| `wb-prep-capacity-full.png` | `.../agent-workbench/qa/24-l5-prep-capacity-full-1600x1000.png` | 1600×1000 | L5 容量满禁用提示「上下文已满：先卸载其他工具」；对应海报 02（可选） |
| `wb-playing.png` | `.../agent-workbench/qa/06-playing-1600x1000.png` | 1600×1000 | L1 运行阶段：5 动作输入区、聊天中心、左文件/上下文（6/10）、右已挂载工具只读、底部属性（Token 余额 500、本关可用 500、建议 160、上次满意度 —、注意力/步数/Token/把握/信任/风险）；对应海报 01、02、05（重要） |
| `wb-tool-wait.png` | `.../agent-workbench/qa/07-tool-wait-1600x1000.png` | 1600×1000 | `search_docs` 真实等待中「响应中 · 调用工具 · 检索知识库 · 预计 0.8 秒」+ 输入/动作锁定；对应海报 02（重要） |
| `wb-subagent-wait.png` | `.../agent-workbench/qa/16-l3-subagent-wait-1600x1000.png` | 1600×1000 | L3 代码子 Agent 等待：「响应中 · 调用工具 · 代码子 Agent · 预计 3.0 秒」、工具页签展示 120T·3.0s、子 Agent 徽标；对应海报 02（重要） |
| `wb-subagent-result.png` | `.../agent-workbench/qa/17-l3-subagent-result-1600x1000.png` | 1600×1000 | 代码子 Agent 结果回显进聊天/上下文/历史（占 1 格），world 未变；对应海报 02（可选） |
| `wb-evictions.png` | `.../agent-workbench/qa/18-l3-evictions-1600x1000.png` | 1600×1000 | L3 多次回显后文件卡「已读 · 内容已不在上下文」与固定挂载卡；对应海报 02（可选） |
| `wb-rag-candidates.png` | `.../agent-workbench/qa/22-l6-rag-candidates-1600x1000.png` | 1600×1000 | L6 知识库 `vector_search` 候选面板（policy-v2 0.499 / policy-old 0.165、查看答案）；对应海报 02、03（可选） |
| `wb-result-settlement.png` | `.../agent-workbench/qa/08-result-settlement-1600x1000.png` | 1600×1000 | 首次合格结算：满意度 76/100 + 5 项构成、已用 112、建议 160、节余 388、充值 452、下一关起始 840、成长（上下文 10→11、解锁读取/写文件）；**仅作示例**；对应海报 01、02、03（重要） |
| `wb-result-debrief.png` | `.../agent-workbench/qa/09-result-debrief-1600x1000.png` | 1600×1000 | 复盘页签：指标网格、习惯建议、徽章、下次改一个习惯；对应海报 02、03（可选） |
| `wb-result-failure.png` | `.../agent-workbench/qa/13-failure-settlement-1600x1000.png` | 1600×1000 | 失败结算：`未合格 · 本关不结算`、满意度 42/100、节余/充值/下一关起始 `—`、Token 余额 700；对应海报 02、03（可选） |
| `wb-result-practice.png` | `.../agent-workbench/qa/14-practice-settlement-1600x1000.png` | 1600×1000 | 练习模式结算：`练习模式 · 不结算 Token`、满意度、钱包不变；对应海报 02、03（可选） |
| `wb-concept-card.png` | `.../agent-workbench/qa/03-concept-card-1600x1000.png` | 1600×1000 | 概念卡「接地：说得出处的话」（当前内容有效；未涉及图形化动画改版）；对应海报 02、03（可选） |
| `wb-title.png` | **推荐 fresh capture**（当前标题页 1600×1000，跳过开场；新档或带进度均可）；回退：`.../agent-workbench/qa/12-title-after-reset-1600x1000.png`（含「存档已重置」提示条） | 1600×1000 | 当前标题页：`AGENT INTERNALS 2.0`、`CONTEXT 10–16`、能力测试标签、Token 余额/智力/上次满意度（500/0/— 或带进度）；对应海报 01、03、05（可选） |
| `wb-level-select.png` | **必须 fresh capture**（当前无 1600×1000 截图） | 1600×1000 | 当前「选择关卡」：6 关 + 锁定状态 + 能力测试标签；清晰、无开场/旧 UI；对应海报 03、05（可选，若 t4 想用） |
| `wb-attr-bar.png`（裁切，可选） | 从 `06-playing` 底部属性区裁切（全宽约 1600×~80–100） | 1600×~80 | 属性条：上下文 6/10 · 推理速度 1.0x · 智力 2/13 · Token 余额 500 · 本关可用 500（上限 500 · 建议 160）· 上次满意度 —；第二行注意力/步数/Token/把握/信任/风险；对应海报 02、05 |
| `wb-tools-panel.png`（裁切，可选） | 从 `05-prep-mounted` 或 `16-l3-subagent-wait` 右列裁切 | ~370×900 | 右列工具库/已挂载工具、子 Agent 标记；对应海报 02 |
| `wb-actions.png`（裁切，可选） | 从 `06-playing` 中央 5 动作页签区裁切 | ~900×200 | 5 个动作页签（聚焦观察 / 思考 / 说话 / 调用工具 / 记忆整理）；对应海报 02 |
| `wb-settlement-block.png`（裁切，可选） | 从 `08-result-settlement` 结算区块裁切 | ~860×340 | 满意度 76/100 与 5 项构成/节余/充值/余额/成长；对应海报 01、02 |

> 工作台 QA 中 **不可用**：`01-title-1600x1000.png`（实际是开场 boot 屏，含 `8-SLOT CONTEXT`）、`02-auto-animation-1600x1000.png`（旧 4 幕文字卡概念播放器）、`20-series-1600x1000.png`（旧 30 秒/4 幕系列页）、`21-series-app-editor-1600x1000.png`（旧 30 秒系列页+旧应用篇）。`10-practice-0tools`、`11-practice-1024x768`、`19-l2-0tools`、`25-l5-prep-1024x768`、`23-l6-viewed` 属兼容素材，但本清单未列为主推（若用需登记 manifest）。

### 4.2 标题 / 关卡 / 系列入口（补充说明）

- 标题旧图 `posters/assets/title.png`（8-SLOT）彻底弃用；新 `wb-title.png` 必须来自当前构建/开发服，顶栏为 `CONTEXT 10–16`。
- 关卡旧图 `posters/assets/levels.png`（五个真实任务）彻底弃用；新 `wb-level-select.png` 必须包含 6 关（当前 UI）；如无法采集且海报需要，t4 保持纯文字地图（旧海报 03 即为纯文字，无硬依赖）。
- 系列主页新图 `anim-series-home.png`：**推荐 fresh capture**（1600×1000；存档 6 关通关→7 集解锁；展示 7 集 chips 真实时长 53/53/53/47/46/52/54 秒与 6/6/6/5/5/6/6 幕、应用篇入口「7 幕 · 108 秒」、搜索框、已解锁/已看进度）。现有 QA 只有 1024×768 版本与 reduced 1600 版本，且 `agent-workbench/qa/20-series` 是旧 30 秒版本——**不可用**。如无法采集，可改用 `anim-overview.png`（standalone 总览页）或 `anim-modal-auto.png`（游戏内浮层）替代。

### 4.3 7 集机制动画帧（图形化重做后）

| 目标文件名 | 来源（推荐） | 尺寸 | 内容/建议用途 |
|---|---|---|---|
| `anim-e01-attention.png` | `.superpowers/sdd/graphical-animation-redesign/qa/ep01-attention-s3-softmax-weights-mid.png` | 1600×1000 | E01 第 3 幕：3×3 分数矩阵 → softmax → 权重 0.57/0.14/0.29、Σ=1.00（图形化机制示意图）；04 主/三连、05 |
| `anim-e02-self-attention.png` | `.../qa/ep02-self-attention-s3-multi-head-split-mid.png` | 1600×1000 | E02 第 3 幕：5×5 矩阵 → head1/2/3 三色弧线；04 可选 |
| `anim-e03-transformer.png` | `.../qa/t10/e03-transformer-block-t6.6.png` | 1570×805 | **t10 修复后最新** E03 第 2 幕：Attention → Add & Norm → FFN → Add & Norm + 两条残差旁路（画布裁切）；04 主/三连、05 |
| `anim-e04-tokens.png` | `.../qa/ep04-tokens-embeddings-s2-embedding-lookup-mid.png` | 1600×1000 | E04 第 2 幕：嵌入表 T01–T08 × d1–d10、查表抽出向量（d_model=10）；04 可选（备选 s3-vector-space） |
| `anim-e05-position.png` | `.../qa/ep05-positional-encoding-s2-position-waves-mid.png` | 1600×1000 | E05 第 2 幕：位置 0–3 四频正弦波 + 位置向量；04 可选（备选 s4-order-restored） |
| `anim-e06-ffn.png` | `.../qa/ep06-ffn-residual-layernorm-s2-layernorm-dist-mid.png` | 1600×1000 | E06 第 2 幕：LayerNorm 直方图聚拢（μ/σ 指针、标准范围）；04 可选（备选 s4-residual-merge / s3-ffn-expand） |
| `anim-e07-kvcache.png` | `.../qa/t10/e07-cache-reuse-t6.7.png` | 1570×805 | **t10 修复后最新** E07 第 3 幕：KV 网格复用、只写新列（步 2 / 列 6、输出「花」「开」）；04 主/三连首选、05 |
| `anim-e07-recompute.png` | `.../qa/t10/e07-recompute-vs-cache-t6.7.png` | 1570×805 | **t10 修复后最新** E07 第 4 幕：无缓存 15 块 vs KV 缓存 3 块；04 可选（对比更直观） |
| `anim-overview.png` | `.../qa/overview-1600x1000-top.png` | 1600×1000 | 全部动画总览页顶部：标题「推理动画总览」、7 集 + 应用篇 + 2 预设、共 9 个动画、每集时长/幕数/机制帧；04/05 强烈推荐 |
| `anim-overview-app.png` | `.../qa/overview-1600x1000-app.png` | 1600×1000 | 总览页应用篇卡片（月夜灯塔/橘猫窗台，7 幕 · 约 108 秒）；04 可选 |
| `anim-series-home.png` | **推荐 fresh capture**（见 §4.2） | 1600×1000 | 游戏内系列主页（7 集 + 应用篇 + 搜索 + 进度）；04/05 可选 |
| `anim-modal-auto.png` | `.../qa/modal-auto-ep1-1600x1000.png` | 1600×1000 | 进关自动推荐浮层（第 1 集注意力，新 6 幕播放器，7 集 chips + 应用篇）；04 可选「不打断当前局 / 自动推荐」展示 |
| `anim-series-1024.png`（可选） | `.../qa/series-transformer-1024x768.png` 或 `series-1024x768-top.png` | 1024×768 | 新系列页 1024 布局/Transformer 选中；仅当海报放小尺寸窗口；不要放大成主图 |

> E03/E07 的 `.../qa/ep03-*`、`ep07-*` 是 t8（t10 修复前）帧；内容方向正确但节拍/边界有旧版问题，优先使用 `qa/t10/` 帧。

### 4.4 应用篇素材（图形化重做后，月夜灯塔 / 橘猫 / 自定义 / 编辑器）

| 目标文件名 | 来源（推荐） | 尺寸 | 内容/建议用途 |
|---|---|---|---|
| `anim-app-vision.png` | `.../qa/app-lighthouse-s3-vision-mid.png` | 1600×1000 | 应用篇 03 视觉编码：4×4 patch → ViT/投影 → 图像 token；04/05 可选 |
| `anim-app-decode.png` | `.../qa/app-lighthouse-s6-decode-mid.png` | 1600×1000 | 应用篇 06 自回归解码：输入 29 tokens、步 7/12、KV 210/246、KV 网格、6 层 × 41 token；04/05 推荐 |
| `anim-app-output.png` | `.../qa/app-lighthouse-s7-output-end.png` | 1600×1000 | 应用篇 07 输出还原：12 token 输出、双问答卡、复盘条（输入 29 token → 预填充 ×1 → 解码 ×12 → KV 246）；04 可选 |
| `anim-app-cat.png` | `.../qa/app-cat-s3-vision-mid.png` | 1600×1000 | 橘猫窗台预设（视觉编码）；04 可选（展示两预设） |
| `anim-app-custom.png` | `.../qa/app-custom7-decode-mid.png` | 1600×1000 | 自定义 7 token 场景（解码）；04 可选 |
| `anim-app-1token.png` | `.../qa/app-1token-decode-mid.png` | 1600×1000 | 单 token 边界（解码动态时长）；04 可选 |
| `anim-app-editor.png` | `.../qa/app-editor-upload-1600x1000.png` | 1600×1000 | 应用篇编辑器+本地图片上传（当前图形化版本；提问 ≤14 字、回答 ≤12 token、仅本地 ≤5MB）；04 可选「可编辑/上传」展示 |

> 旧 `posters/assets/anim-decode.png` / `anim-vision.png` / `anim-prefill.png` / `anim-output.png` 是图形化重做前版本，全部删除；`agent-workbench/qa/21-series-app-editor` 也是旧版，不可用。

### 4.5 过期素材删除清单（t2 完成前必须删除）

`posters/assets/game.png`、`game-effect.png`、`title.png`、`levels.png`、`debrief.png`、`anim-decode.png`、`anim-vision.png`、`anim-prefill.png`、`anim-output.png`。
删除后 `posters/assets/` 只保留本清单新增的最新素材（若 t2 选择额外备选，需在 manifest 说明并确认不为旧素材）。

### 4.6 `assets-manifest.md` 必填字段

每张素材一行/一条：目标文件名、来源类型（QA 复制 / 新采集）、源路径或采集 URL+viewport、原尺寸、目标尺寸/裁切矩形、内容摘要（对应幕/界面/关键数字）、对应海报、是否含需要裁掉的旧角标、校验（SHA-256 可选）。另在 manifest 顶部列出：旧素材清理情况、未能采集的素材及原因、给 t3/t4 的替代方案。

---

## 5. t2–t7 文件归属与并行边界

### 5.1 文件归属

| 任务 | 执行者 | 独占可写范围 | 只读/禁止写入 |
|---|---|---|---|
| t1 | art-director | `.superpowers/sdd/poster-refresh/brief.md` | 其余全部（本轮只读） |
| t2 | screenshot-engineer | `posters/assets/**`；`.superpowers/sdd/poster-refresh/assets-manifest.md`；`.superpowers/sdd/poster-refresh/tmp/**`（临时采集脚本/配置，结束清理） | `posters/src/**`、`posters/export/**`、`posters/README.md`、`posters/render.mjs`、产品代码/测试/配置；不修改 `.superpowers/sdd/agent-workbench/**` 与 `.superpowers/sdd/graphical-animation-redesign/**` 既有 QA 证据 |
| t3 | poster-designer-a | `posters/src/poster-01-keyart.html`、`posters/src/poster-02-gameplay.html`、`posters/src/poster-05-hero-wide.html`、`posters/src/poster.css`、`.superpowers/sdd/poster-refresh/task-design-a-report.md`、自检截图放 `.superpowers/sdd/poster-refresh/selfcheck-a/**`（不写 `posters/export/**`） | `poster-03/04*.html`、`posters/assets/**`、`posters/export/**`、`posters/README.md`、`posters/render.mjs`、产品代码 |
| t4 | poster-designer-b | `posters/src/poster-03-missions.html`、`posters/src/poster-04-animation.html`、`.superpowers/sdd/poster-refresh/task-design-b-report.md`、自检截图放 `.superpowers/sdd/poster-refresh/selfcheck-b/**` | `poster-01/02/05*.html`、`posters/src/poster.css`、`posters/assets/**`、`posters/export/**`、`posters/README.md`、`posters/render.mjs`、产品代码 |
| t5 | qa-verifier | `posters/export/**`（通过 `node posters/render.mjs` 生成）、`posters/README.md`、`.superpowers/sdd/poster-refresh/qa-report.md`、`task-qa-report.md` | `posters/src/**`、`posters/assets/**`、`posters/render.mjs`、产品代码；发现源码问题写进 QA 报告并上报，不直接改 |
| t6 | reviewer | `.superpowers/sdd/poster-refresh/review.md` | 其余全部（独立审查，不修复） |
| t7 | art-director | 按 `review.md` 与 captain 确认，修复 `posters/src/**`、`posters/assets/**`、`posters/README.md`、`posters/export/**`（必要时）、`.superpowers/sdd/poster-refresh/final-report.md`、`task-finalize-report.md` | 产品源码/配置/受保护文件；不 commit/push |

### 5.2 并行与依赖边界

- 依赖链：`t1 → t2 → (t3 ∥ t4) → t5 → t6 → t7`。t3/t4 仅在 t2 完成后并行；两者互不写对方文件。
- **共享 CSS 规则**：`posters/src/poster.css` 只由 t3 修改。t3 应保持 03/04 所用的共享类（`.poster`、`.frame`、`.rail`、`.content`、`.kicker`、`.cjk-display`、`.display`、`.shot`、`.shot-bar`、`.chip`、`.foot-rail`、`.mono`/`.dim`/颜色工具类等）向后兼容；如需改动语义/默认值，先在 `task-design-a-report.md`/消息中告知 t4 与 art-director。t4 **不得**直接改 `poster.css`；需要额外样式时写在自己的 HTML `<style>` 内（页面作用域），不依赖 t3 新增的共享类。
- **素材引用**：t3/t4 只引用 §4 清单中确定存在的目标文件名；若 t2 未提供某文件，t2 会在 manifest 与消息中说明，设计师不得引用缺失文件或自行复制/改名素材；需要新素材时消息 t2/captain，不自行改 `posters/assets/**`。
- **自检**：t3/t4 可用 headless 浏览器把 HTML 截图到 `.superpowers/sdd/poster-refresh/selfcheck-a|b/**`（或临时目录并清理），**不得**覆盖 `posters/export/**`；t5 负责最终渲染。
- **README**：只由 t5 更新；t3/t4 在各自 report 里提供「素材来源/关键数字/设计说明」，t5 汇总并与 `assets-manifest.md` 核对。
- **渲染脚本**：`posters/render.mjs` 预期不改；如确需改动（例如新尺寸），必须经 art-director/captain 确认并在 t7 统一处理，不在 t3/t4/t5 私自改。
- **QA 发现处理**：t5 发现旧文案/坏图/布局/尺寸问题，写入 `qa-report.md` 并消息对应设计师 + art-director/captain；t6 独立审查结论写 `review.md`（verdict + findings）；t7 逐条修复并回归。t5/t6 不越权修改 HTML/CSS/素材。
- **不 commit**：所有任务均不执行 `git add/commit/push`；`posters/` 目前为未跟踪目录，`git status` 会显示；`.superpowers/` 被 `.gitignore` 忽略（按团队约定落盘）。
- **与产品代码的隔离**：任何产品问题（如 §7 boot 屏旧字样）只记录/上报，不在海报组任务中修改。

---

## 6. 旧文案清零点与 QA / 审查 / 收口清单

### 6.1 旧说法清零扫描（t5 首查、t6 复核、t7 回归）

在 `posters/src/*.html` 与 `posters/README.md` 中检索并清零/人工确认：

- 必删模式：`8 格`、`8格`、`8-SLOT`、`EIGHT SLOTS`、`6 / 8`、`4/8`、`5/8`、`11 个`、`11 个 JSON`、`11 TOOLS`、`360 token`、`360`（海报中）、`8 步预算`、`仅 6 格`、`6 格上下文`、`30 秒`、`4 幕`、`四幕`、`引入/拆解/对比/总结`（旧四幕模板词）、`旧七幕`/`七幕看完一次推理`、`7 幕推理动画`、`多模态推理动画` 作为整幅主题。
- 需人工限定：`7 幕`/`七幕` 只能出现在「应用篇」语境；`45–60 秒` 建议同时写「实际 46–54 秒」；`100%`（离线）建议改为精确回退表述；`效果窗`/`效果卡` 均可但同一幅内统一。
- 图片引用：`posters/src/*.html` 不得再引用 `game.png`、`game-effect.png`、`title.png`、`levels.png`、`debrief.png`、`anim-decode.png`、`anim-vision.png`、`anim-prefill.png`、`anim-output.png`；每个 `<img src>` 指向 `posters/assets/` 实际存在的文件；无 `http(s)://` 外链。
- 旧素材目录：`posters/assets/` 不再包含 §4.5 清单中的 9 个旧文件。
- `posters/README.md`：不再出现旧主题/旧素材来源/旧 1280×900 尺寸说明；表内 5 行主题与实际 HTML 截图一致。

### 6.2 渲染与产物验收（t5，t6 复跑）

- `node posters/render.mjs` 退出码 0，输出 10 行 `OK`，无 `BAD`：
  - `poster-01-keyart-1200x1800.png` / `-2400x3600.png`
  - `poster-02-gameplay-1200x1800.png` / `-2400x3600.png`
  - `poster-03-missions-1200x1800.png` / `-2400x3600.png`
  - `poster-04-animation-1200x1800.png` / `-2400x3600.png`
  - `poster-05-hero-wide-1920x1080.png` / `-3840x2160.png`
- `posters/export/` 恰好 10 个 PNG；无临时/旧文件；文件大小非 0。
- 逐幅目检 1x PNG（`read_image`）：新工作台/图形化机制动画清晰可见；无旧 HUD、旧 8 格、旧文字卡、boot 8-SLOT 画面；标题/正文/脚注可读无重叠溢出；截图无拉伸/关键内容被裁；2x 与 1x 视觉一致。
- 断网/本地：HTML 无外部字体/图片/脚本引用；`file://` 可打开（render.mjs 即 file URL 渲染）。

### 6.3 README 验收（t5）

- 5 行主题表与 HTML 实际一致；成品文件名/尺寸正确；链接均指向存在文件。
- 「截图素材」说明与 `assets-manifest.md` 一致（来源目录、尺寸、t2 新采项、旧素材已清除）。
- 「文案依据」含新来源（§1.8）；不再写旧文案依据遗漏；不再引用未使用的 `CONTEXT_CAPACITY = 8`。
- 「教学示意数字」与 04 实际一致（若 04 保留 29/16/12/246，必须标注应用篇月夜灯塔；若改为 7 集账本，README 同步）。
- 重新渲染说明仍准确（Chromium/Edge、`node posters/render.mjs`、尺寸校验）。

### 6.4 审查要点（t6）

1. 事实：对照本 brief §2、`README.md`、`src/features/player-profile/*`、`src/engine/responseTime.ts`、`src/levels/*`、动画源码/QA；重点核对 10–16、12 工具、6 关卡与能力标签、7 集 53/53/53/47/46/52/54 秒 & 6/6/6/5/5/6/6 幕、应用篇 7 幕/108s/动态公式、Token/满意度、代码子 Agent、专家模式修正。
2. 5 幅是否全面弃用旧 HUD/旧截图/旧文字卡/旧数字/旧标题关卡图/boot 8-SLOT；所有 `<img>` 素材存在且为最新（看 `assets-manifest.md` 与源文件对比；E03/E07 来自 t10）。
3. 旧文件是否已从 `posters/assets/` 删除；旧素材引用清零。
4. 10 个 export PNG 尺寸/内容正确；`node posters/render.mjs` 复跑通过；无破图/裁切/溢出/拉伸。
5. README 与源码一致；无外链；`git status` 范围仅海报/报告（无产品代码变化）；未 commit。
6. 独立写 `review.md`（verdict + findings，含 severity/requiredFix）；不修改其他文件。

### 6.5 收口（t7）

- 按 `review.md` 逐条修复；复跑 render.mjs 与旧文案 grep；核对 10 个 PNG、README、assets、`assets-manifest.md` 一致；写 `final-report.md`、`task-finalize-report.md`（改动清单、素材来源、最终尺寸/哈希、findings 处置、已知限制、未 commit 声明）。

---

## 7. 风险、已知残留与未决项

1. **产品残留：开场 boot 屏仍显示 `8-SLOT CONTEXT`** — `src/ui/IntroSequence.tsx:194` 文案 `CHECKSUM OK · CORE 2.0.0 · 8-SLOT CONTEXT` 与当前上下文 10–16 不一致；`agent-workbench/qa/01-title-1600x1000.png` 即此 boot 屏（QA 报告把它标为标题页，实际不是）。**不在海报任务范围修改产品代码**；t2 采集必须跳过开场/等待标题页；海报不得使用 `01-title` 或任何含该字样的截图；建议由 captain/产品侧另行记录（不影响海报验收）。
2. **无当前 1600×1000 标题/关卡选择/系列主页截图** — 需要 t2 新采集（§4.2）。若无法采集：海报 01/05 用 `wb-prep-mounted` / `wb-playing` 等；海报 03 保持纯文字地图（原本就无图）；海报 04 用 `anim-overview.png` / `anim-e01..07` / `anim-modal-auto.png` 替代，不依赖 series-home。请在 `assets-manifest.md` 明确「未采集及替代」。
3. **E03/E07 QA 帧版本差异** — `qa/ep03-*`、`qa/ep07-*` 为 t10 修复前；`qa/t10/` 为修复后 1570×805 画布帧。优先 t10；若需要完整 1600×1000 页面版（含系列页头），可用 `qa/ep03-*` / `qa/ep07-*` 仅作小窗，但不要标注为 t10 修复帧。
4. **`agent-workbench/qa` 中动画类截图过期** — `02-auto-animation`（旧 4 幕概念播放器）、`20-series`（旧 30 秒/4 幕系列主页）、`21-series-app-editor`（旧 30 秒系列+旧应用篇）；已在 §4.1 标明禁用。`agent-workbench/qa` 其余工作台截图与当前实现一致（该 QA 在 t7 完成，t9 只改文档；图形化动画重做未改工作台 UI）。
5. **`03` 专家模式、`04` 主题为必须改动项**，不能只换截图；`poster-04` 的旧 `anim-*` 数字账本要么限定为应用篇，要么改 7 集账本——t4 需在 `task-design-b-report.md` 写明选择。
6. **海报 01 设计选择**：主视觉用实机截图（推荐）或手绘新示意窗口；若手绘，必须严格按 §2.2/§2.3 规则（10–16、挂载占格/固定卡、动态证据容量、无 8 格）。t3 在 `task-design-a-report.md` 说明。
7. **`poster.css` 共享风险**：t3 改动需兼容 03/04 现有类名；t4 不修改共享 CSS；并行期间以 t2 完成后的素材与 t3 最终 CSS 为准，必要时由 t1/captain 协调。
8. **不 commit**：`posters/` 为未跟踪目录；`posters/export` 覆盖由 t5/t7 执行；不要执行 git add/commit/push。`.superpowers/` 被 `.gitignore` 忽略，报告落盘不进 git。
9. **其他产品文档口径**（仅记录，不改）：`README.md` 正文与旧 §已知限制中部分旧措辞已被 2026-12-16 章节取代；海报只引用最新章节与源码核对值。`src/engine/constants.ts:5` 的 `CONTEXT_CAPACITY = 8` 为无引用残留，t5/t6 写 README/审查时不要据此质疑或引用。

---

## 8. 证据索引

- 产品总览与最新口径：`README.md`（重点：3–14、64–176、180–223、282–344、371–381、407–409、413–416）
- 设计规格：
  - `docs/superpowers/specs/2026-12-16-agent-workbench-redesign-design.md`
  - `docs/superpowers/specs/2026-12-16-graphical-animation-redesign-design.md`
  - `docs/superpowers/specs/2026-12-16-animation-series-design.md`、`2026-12-16-llm-animation-game-integration-design.md`
- 工作台实现与 QA：
  - `src/features/player-profile/profile.ts`、`satisfaction.ts`、`settlement.ts`
  - `src/engine/constants.ts`（TOOL_ORDER/TOOL_LABELS/TOOL_COST/TOOL_UNLOCK）、`src/engine/responseTime.ts`
  - `src/levels/level1-qa.ts` … `level6-knowledge.ts`、`src/levels/concepts.ts`
  - `.superpowers/sdd/agent-workbench/qa-report.md`、`final-report.md`、`qa/`（25 张截图；禁用清单见 §4.1）
- 图形化动画实现与 QA：
  - `src/features/animation-series/mechanism/episodes/*.ts`、`src/features/animation-series/episodes/index.ts`
  - `src/features/llm-animation/scenario.ts`、`appGraphRenderer.ts`、`lighthouseArt.ts`
  - `.superpowers/sdd/graphical-animation-redesign/qa-report.md`、`final-report.md`、`qa/`（最新帧）、`qa/t10/`（E03/E07 修复后帧）
  - `standalone/all-animations.html`（424,172 字节；SHA-256 `228A0813007D82C18314E22FE3415F2A9BF9F72DDD1C04922102F71E7842F6D2`）
- 旧海报组：`posters/README.md`、`posters/src/*.html`、`posters/src/poster.css`、`posters/assets/*`、`posters/export/*`、`posters/render.mjs`
- 审查/收口证据（待生成）：`.superpowers/sdd/poster-refresh/assets-manifest.md`、`task-design-a-report.md`、`task-design-b-report.md`、`qa-report.md`、`task-qa-report.md`、`review.md`、`final-report.md`、`task-finalize-report.md`
