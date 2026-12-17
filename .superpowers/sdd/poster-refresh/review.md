# 海报组刷新 · t6 独立审查（review）

- 审查人：`reviewer`（未参与 t1–t5 的海报实现；t6 attempt 1）
- 审查日期：2026-12-17
- 审查范围：`posters/src/**`、`posters/assets/**`、`posters/export/**`、`posters/README.md`、`posters/render.mjs`；对照产品 `README.md`、`src/**`、`docs/superpowers/specs/**`、`.superpowers/sdd/poster-refresh/brief.md`、`.superpowers/sdd/poster-refresh/assets-manifest.md`、t2–t5 报告与 QA 证据。
- 写入范围：**仅本文件**。复跑 `node posters/render.mjs` 覆盖了 `posters/export/`（10 个 PNG 与复跑前 SHA-256 逐字节一致，见 §5）。
- 约束：未改产品代码 / 海报源码 / 素材 / render.mjs / README，未执行 `git add` / `commit` / `push`。

## 0. Verdict

**needs_revision**（唯一一类问题为 README 素材来源计数归属错误，低严重度，共 2 处；其余全部通过，无 blocker / high / medium）。

| 审查项 | 结果 | 说明 |
|---|---|---|
| t1 brief 新事实与当前产品文档 / 源码 / 动画规格一致 | PASS | §2，逐项回源 |
| 5 幅海报弃用旧 HUD / 旧截图 / 旧文字卡 / 旧数字 / boot 8-SLOT | PASS | §3、§6；可见文本、素材、引用全部核查 |
| 海报源码引用的素材全部存在且为最新 | PASS | 11 处 `<img>` / 9 个不同文件；7 个 QA 源哈希一致，2 个 fresh capture 有采集探针；§4 |
| 10 个 export PNG 尺寸正确、无破图 | PASS | 1200×1800 ×4 / 2400×3600 ×4 / 1920×1080 ×1 / 3840×2160 ×1；§5 |
| 无旧口径残留 / 无外链 / 无脚本 | PASS | §6 |
| `node posters/render.mjs` 复跑 | PASS | 退出码 0、10 行 `OK`、无 `BAD`；10 个输出与复跑前 SHA-256 完全一致；§5 |
| `posters/README.md` 与源码 / 素材 / 成品一致 | **FAIL（low）** | F1 / F2：素材来源计数归属错误（`README.md:73-74`）；其余 README 内容通过 |
| 范围与流程（未改产品代码、未 commit） | PASS | 本审查只写 `review.md`；工作树中的产品改动为并行会话产生（§10） |

**阻塞项：无。** 需要修订的只有 `posters/README.md` 两处来源计数（两行文本，无需重渲染、无需改海报或素材）。修好 F1/F2 后本审查其余结论可直接复用。

---

## 1. 审查方法（独立复核，不只看 t2–t5 报告）

1. 通读 `posters/src/` 5 个 HTML + `poster.css` + `render.mjs` + `posters/README.md`；逐幅对照 `brief.md` §3 与 §2 事实基线。
2. 回源产品代码验证事实：`src/features/player-profile/{profile,satisfaction,settlement}.ts`、`src/engine/{constants,responseTime,undo,modes,slots,engine}.ts`、`src/levels/level1-qa.ts … level6-knowledge.ts`、`src/levels/concepts.ts`、`src/storage/progress.ts`、`src/features/animation-series/episodes/*` 与 `mechanism/episodes/*`、`src/features/llm-animation/{scenario,presets,tokenize}.ts`、`src/ui/screens/*`、`src/ui/workbench/*`、`standalone/all-animations.html`。
3. 素材：把 `posters/assets/` 41 个 PNG 全部做 SHA-256 与 `assets-manifest.md` 对比；再把清单中标注「QA 复制 / t10」的 34 个文件与 `agent-workbench/qa/`、`graphical-animation-redesign/qa/`、`qa/t10/` 源文件逐一哈希对比；核对 `posters/src` 中全部 `<img>` 引用与旧素材清单。
4. 成品：读 10 个 export PNG 的 PNG 头尺寸；`read_image` 逐幅看 1x 全图；从 2x 成品裁切局部（`%TEMP%` 临时文件，未写入项目）核查 01 分区与属性条、02 pin 与等待带、03 LIVE BOARD、04 系列主页 / 三连帧 / 应用篇、05 拼贴；核对 1x/2x 一致。
5. 复跑 `node posters/render.mjs`（全量 5 幅 ×1x/2x），对比复跑前后 10 个输出的 SHA-256。
6. 旧口径扫描：对 `posters/src/*.html`、`poster.css`、`README.md` 做多组正则；对「HOLO」「360」「HUD」「文字卡」等易误报项做人工判定。
7. 独立确认 `posters/README.md` 的每一条来源/数字声明与 `assets-manifest.md`、源码、实际文件是否一致。

未重跑 t5 的完整 CDP 元素级布局脚本；布局采用 1x 全图 + 2x 局部目检，并抽查了 t5 `qa-report.md` 的 CDP 记录（结论与其一致）。其余结论均来自本次独立执行/读取。

---

## 2. 事实核对（brief 新事实 vs 当前产品源码 / README / 动画规格）

所有下文「源码」均为本工作树当前文件（2026-12-17 08:50 左右读取）；「brief」指 `.superpowers/sdd/poster-refresh/brief.md`。

| 事实 | 海报用法 | 回源结果 |
|---|---|---|
| 上下文容量 `min(16, 10 + 主线已通关关卡数)`；初始 10、上限 16；挂载工具每件占 1 格、固定不可淘汰 | 01/02/03/05 的 `10–16`、`初始 10`、`+1`、`挂载占 1 格` | `profile.ts`：`BASE_CONTEXT_CAPACITY=10`、`MAX_CONTEXT_CAPACITY=16`、`contextCapacity()`；`README.md:74,84,91` |
| 推理速度固定 `1.0x`；智力 `0–13`（7 集已看 + 6 概念卡；应用篇不计） | 01 属性条、02 head-side、05 | `profile.ts`：`REASONING_SPEED=1.0`、`MAX_INTELLIGENCE=13`、`intelligence()`；`README.md:92-93` |
| 12 个 JSON 工具，含 `code_subagent`；成本 120 token / 3.0s / 1 步；通关第 2 关解锁 | 01/02/03/05 的 `12 个工具`、`120 token / 3.0s / 1 步`、L3 卡片 `L2 通关解锁` | `constants.ts`：`TOOL_ORDER.length=12`、`TOOL_COST.code_subagent=120`、`TOOL_UNLOCK.code_subagent=2`；`responseTime.ts`：`3.0`；`README.md:100,121-123` |
| 真实等待：说话 0.6s、思考 0.9s、工具 0.5–3.0s（最小 `view_chunk` 0.5、最大 `code_subagent` 3.0） | 02 note 2 / 机制格 | `responseTime.ts`：`speak 0.6`、`think 0.9`、工具表 0.5–3.0；`README.md:129-137` |
| 满意度 0–100 = 通过 40 + 步数 20 + 响应 15 + 智力 15 + 质量 10；首次合格充值 `round(300 + 2×满意度)`（300–500）；Token 跨关结转；失败 / 练习不结算 | 01 属性条、02 机制格、03 After Action | `satisfaction.ts`：`SATISFACTION_WEIGHTS`、`RECHARGE_BASE=300`、`RECHARGE_PER_SATISFACTION=2.0`；`README.md:145,157-169` |
| 初始 Token 钱包 500；L1 示例：8 步 / 4 点注意力 / 建议 160 token | 01 属性条 `500 起`、02 head-side `L1：…` | `profile.ts`：`INITIAL_TOKEN_WALLET=500`；`level1-qa.ts:26-29`（`attention 4`、`tokenBudget 160`、`maxSteps 8`）；`README.md:145` |
| 6 个主线关标题 / 副标题 / 能力标签 / 概念卡 / 预计分钟（4–5、5–6、7–8、6–8、9–12、5–7） | 03 六关卡片、foot、head-side `4–12 分钟` | 6 个 level 文件的 `title/subtitle/capability.label/resources/estimatedMinutes`；`concepts.ts` 概念卡标题逐条一致；`README.md:106-117` |
| 沙盒需第 3 关 1 星解锁；每关可重玩刷星 | 03 head-side / CTA | `progress.ts:78-79`（`progress.best['level-3']?.stars >= 1` → `sandbox`）；`LevelSelectScreen.tsx:43-54`；`README.md:117` |
| 专家模式：沿用玩家上下文容量（10–16 格）、禁用 LLM 建议与撤回、不写主线进度 / 最佳成绩 / Token 钱包 | 03 EXPERTS 行 | `README.md:339`；`brief.md:279`；`src/engine/modes.ts` / 模式边界 |
| 短局训练：过期依据 / 窗口淘汰 / schema 与验证 / 不可信文档，预计 2–3 分钟 | 03 DRILLS 行 | `modes.ts`：`DRILL_LABELS`、`estimatedMinutes: [2, 3]`；`README.md:340` |
| 撤回一步：token 退 50%、步数不退、每局一次；8 个习惯徽章不加分 | 02 机制格 | `undo.ts`（`Math.floor(delta / 2)`、步数保留）；`constants.ts` `BADGE_ORDER` 8 项；`README.md:310-311` |
| 效果卡：Before → After，事实账本 / 资源 delta / 目标变化 / 上下文增删淘汰 / 用户反应，来自前后状态差 | 02 note 4 | `README.md:298-299`；`brief.md:257`（同时使用「效果卡」「效果窗」均为现行术语） |
| 代码子 Agent：返回候选诊断 / 补丁建议 / 测试解释；不改世界、不自动通关 | 02 机制格 | `README.md:121-123` |
| 7 集短片时长 53 / 53 / 53 / 47 / 46 / 52 / 54 秒；幕数 6 / 6 / 6 / 5 / 5 / 6 / 6；目标 45–60 秒 | 04 E01–E07 目录条、账本、01/05 卖点 | `mechanism/episodes/*.ts` 的 `duration` 与 `scenes.length` 逐集核对一致；`README.md:184-194` |
| 逐集解锁：第 1 集默认，第 k 集需通关第 k−1 关；应用篇不计入 7 集进度与智力 | 04 账本 / 边界 | `README.md:196-198`；`progress.ts`；`profile.ts` `intelligence()` |
| 应用篇 7 幕（输入 / 分词 / 视觉编码 / 合流 / 预填充 / 解码 / 输出）、两预设、默认 108 秒、`87 + 1.75×M` 秒、提问 ≤14 字、回答 ≤24 字且 ≤12 token、本地图片 ≤5 MB 不上传 | 04 应用篇 facts / lede | `scenario.ts`：`SCENE_BASE` 7 幕、`FIXED_DURATIONS`（10+14+16+12+18+14 = 84）、`DECODE_START 1.5` + `1.75×M` + `HOLD 1.5`（合计 `87 + 1.75M`；M=12 → 108）；`tokenize.ts`：`PROMPT_MAX_CHARS=14`、`ANSWER_MAX_CHARS=24`、`ANSWER_MAX_TOKENS=12`；`LlmAnimationScreen.tsx:57` `MAX_IMAGE_BYTES = 5*1024*1024`；`presets.ts` 两预设；`README.md:198,215-223` |
| 应用篇始终可看、不受解锁 / 搜索限制、不自动推荐、不打断当前局；关闭才写已看、快速模式跳过 | 04 facts / AUTO 条 | `README.md:198,206-210`；`GameAnimationModal` / `Workbench.tsx` 自动浮层逻辑 |
| 7 集 + 应用篇 2 预设 = 9 个播放器；`standalone/all-animations.html` 离线可开 | 04 账本 / foot、05 卖点 | `standalone/all-animations.src/main.tsx:33-34,47,91-92,127`；`standalone/all-animations.html` 存在（424,172 B）；`README.md:202` |
| E01 权重 0.57 / 0.14 / 0.29，Σ = 1.00（第 3/6 幕）；E03 块内部 Attention → Add & Norm → FFN → Add & Norm（第 2/6 幕）；E07 6 层 KV 网格、旧列复用只写新列（第 3/6 幕） | 04 三连帧与说明 | `attention.ts`：`ATTENTION_WEIGHTS=[0.57,0.14,0.29]`、`Σ = 1.00`、scene 3 = `softmax-weights`；`transformer.ts` scene 2 = `transformer-block`；`kv-cache-generation.ts` scene 3 = `cache-reuse`（L1–L6、复用、只写新列）；3 个素材文件名对应 QA 帧见 §4 |
| 应用篇解码帧画面数字：输入 29 token、步 7/12、KV 210/246（6 层 × 41） | 04 alt（非可见）与截图画面 | `anim-app-decode.png` 画面与 manifest 记录；README `29 token / 12 步 / KV 210 / 246` 口径一致；只属应用篇·月夜灯塔教学示意，04 可见文案未把它写成 7 集数据 |
| 浏览器 / 桌面：Chrome/Edge ≥109、Firefox ≥115、桌面 ≥1024px | 05 foot | `README.md:365-366` |
| 确定性与离线：真实 LLM 不参与计分；无 key / 断网 / 超时 / 限流回退一致 | 02 proof、05 卖点、01 CTA | `README.md:7-14,51-60,290-291,298-301` |

**核对结论：brief 的新事实与当前产品文档 / 源码 / 动画规格一致；未发现 brief 引入的过时或错误口径。** 唯一的小漂移是 brief §7 引用 `IntroSequence.tsx:194`，当前该行已移到 `:190`（源码在并行会话中被改动），但「boot 屏仍含 `8-SLOT CONTEXT`」的结论仍成立，且海报未使用该画面（见 §9 OBS-7）。

---

## 3. 5 幅海报逐幅审查（源码 + 1x 全图 + 2x 局部）

### 01 Key Art（`poster-01-keyart.html`，1200×1800）
- 标题 / hook / lede 与 brief §3.1 一致：`10–16 格`、挂载占格、效果卡、满意度 / Token 结算、复盘与习惯建议；rail `CONTEXT 10–16` / `12 TOOLS`；cnmeta `SIX TASKS · 10–16 CONTEXT · 12 TOOLS`。
- 主图 `wb-prep-mounted.png` 是当前聊天中心工作台的**准备阶段**：左列文件与上下文（2 张固定工具卡 + 6/10）、中央任务简报与准备说明、右列 12 个工具、底部属性区；1x/2x 裁切核对三栏与分区框对齐，无旧三栏 HUD、无 8 格手绘窗口。
- HTML 属性条（`上下文 10 → 16` / `推理速度 1.0x` / `智力 0–13` / `Token 钱包 500 起` / `满意度 0–100`）与 4 区解剖（文件与上下文 / 聊天 + 5 动作 / 工具区 / 属性区）数值全部回源通过；`属性条` 为 brief 允许的 HTML 重建（截图原局为 6/10、智力 2/13），shot-bar 与图例均已标「属性区」。
- 4 格卖点：`06` 个真实任务（问答→文档→代码→澄清→交付→检索 + 沙盒）、`12` 个 JSON 工具（含代码子 Agent、按通关解锁、准备阶段挂载）、`07` 集机制短片 + 应用篇（46–54 秒 / 目标 45–60 / 5–6 幕 / 应用篇 7 幕读图）、`10–16` 格上下文（初始 10、每通关 +1、上限 16、挂载占 1 格不可淘汰）——全部核准。
- CTA / foot：`6 个真实任务 + 沙盒 · 12 个工具 · 7 集机制短片 + 应用篇`、`无 key / 断网也能完整玩` 与 README 一致。
- 未发现旧数字、旧素材、旧主题。

### 02 Gameplay（`poster-02-gameplay.html`，1200×1800）
- H1「每一步，都有代价。」、head-side `12 TOOLS` / `起始 Token 500` / `上下文 10→16` / `速度 1.0x` / `智力 0–13` / `L1：8 步 · 4 点注意力 · 建议 160 token`——逐项回源通过；8 步 / 4 注意力明确限定为 L1，未写成全局。
- 主图 `wb-playing.png`（OP-01 运行阶段，5 动作、聊天、上下文 6/10、已挂载工具、底部资源）为当前工作台；4 个 pin 位置经 2x 裁切核对，分别指向上下文窗口（1）、底部属性 / 预算（2）、输入区（3）、`HOLO // 本回合效果` 效果卡（4），与 4 条标注对应，无 1280×900 旧坐标。
- WAIT STATE 等待带取 `wb-subagent-wait.png` 的等待条区域，完整显示「响应中 · 调用工具 · 代码子 AGENT · 预计 3.0 秒」+ 进度条；该条为源图等比放大（约 1.19×），shot-bar 标 `OP-03 把红变绿 · 预计 3.0 秒`，诚实标注来源状态。
- 4 条标注：10–16 格上下文（初始 10、每通关 +1、上限 16、挂载固定不可淘汰、淘汰最旧非固定证据槽）、每一步都有价格（schema 错不计步不花 Token、运行时失败计步扣费、0.6/0.9/0.5–3.0s 真实等待）、说话要接地（断言 / 未核验、确定性词表）、效果卡 Before → After（事实账本、资源 delta、目标变化、上下文增删淘汰、用户反应、满意度 / Token 结转）——与 README / 源码一致。
- 4 格机制：12 个工具（含代码子 Agent、schema 卡 + 模板示例 + 内联报错）、`code_subagent` 120 token / 3.0s / 1 步（不改世界、不自动通关）、满意度构成 + 充值 300+2×满意度（300–500）+ 跨关结转 + 失败 / 练习不结算、验尸报告 / 撤回（token 退 50%、步数不退、每局一次）/ 8 个徽章（不加分）——全部核准。
- proof：真实 LLM 只负责说得像人、永远不参与计分；无 key / 断网 / 超时 → 自动回退，关卡 / 计分 / 星级 / 复盘完全一致。无旧 HUD / 旧效果窗数字。

### 03 Operations Map（`poster-03-missions.html`，1200×1800）
- 六关卡片逐条核对：标题、副标题、能力标签、概念卡标题、预计分钟（4–5 / 5–6 / 7–8 / 6–8 / 9–12 / 5–7）与 `level1-qa.ts … level6-knowledge.ts`、`concepts.ts` 完全一致；L3 注 `L2 通关解锁 code_subagent · 120T · 3.0s`，L6 注 `build_index → vector_search → view_chunk` 正确。
- 更多模式：无尽夜班（问答 / 文档 / 代码三套模板、seed 参数化、代码模板支持代码子 Agent）、今日挑战（同日同关同 seed、本地 YYYYMMDD）、专家模式（沿用玩家 10–16 格上下文、禁 LLM 建议与撤回、不写进度 / 最佳成绩 / Token 钱包）、短局训练（四类目标、预计 2–3 分钟）——与当前规则一致；专家模式已不再写「仅 6 格」。
- `LIVE BOARD // 关卡选择` 为 t2 新采 `wb-level-select.png`：6 走线关卡 + 无尽夜班 + 逐关能力测试标签 + 概念卡标签；1x 可辨、2x 清晰；shot-bar / figcaption 的 `6 关 + 无尽夜班`、`SELECT NODE · CLEARANCE 6 / 6` 与画面一致。
- After Action 链：每回合效果卡 → 首次合格：满意度 / Token 结算 → 复盘 + 失败验尸报告 → 徽章与习惯建议 → 下次改一个习惯——与 README 结算 / 复盘 / 徽章 / 习惯规则一致（首次合格与练习边界由「首次合格」限定）。
- CTA / foot：沙盒第 3 关 1 星解锁、每关可重玩刷星、6 个能力关卡、12 个工具（含代码子 Agent）、六项能力测试——核准。

### 04 图形化机制动画（`poster-04-animation.html`，1200×1800）
- 主题「七个基础概念，一集一张机制图。」；lede 写明 7 集、45–60 秒（实际 46–54 秒）、5–6 幕机制示意图，以及应用篇「多模态读图」7 幕动态编译、两预设、可改文案 / 本地图片 ≤5MB 不上传、默认 108 秒、不计入 7 集进度——核准。
- E01–E07 目录条（53/53/53/47/46/52/54 秒、6/6/6/5/5/6/6 幕、短标签、机制要点）逐项与 episode 源码一致。
- 主图 `anim-series-home`（新采集）：系列头、搜索、7 集 chips 真实时长、应用篇入口（7 幕 / 108 秒）、默认第 1 集播放器；shot-bar 的 `已解锁 7 / 7 · 已看 0 / 7` 与画面一致，应用篇 `7 幕 · 108 秒` 与入口一致。
- 三连帧：E01 第 3/6 幕「权重」（03/06 · 权重，softmax，0.57/0.14/0.29，Σ=1.00）、E03 第 2/6 幕「块内部」（02/06，Attention → Add & Norm → FFN → Add & Norm + 两条残差旁路）、E07 第 3/6 幕「复用」（03/06，6 层 KV 网格、旧列复用、只写新列）——素材画面与图注、幕号、时长全部一致；E03/E07 为 t10 修复后帧（哈希核对见 §4）。
- 应用篇小节：`anim-app-decode.png` 取「月夜灯塔 · 06/07 自回归解码」；画面可见「输入 29 tokens」「输出 6 / 12」「步 7 / 12」「KV 210 / 246」「6 层 × 41 token」；图注标「画面数字为教学示意”。7 幕动作条（输入 / 分词 / 视觉编码 / 合流 / 预填充 / 解码 / 输出，06 高亮）与 `SCENE_BASE` 一致。
- 应用篇 facts：两预设始终可看 / 不受 7 集解锁与搜索限制、提问 1–14 字 / 回答 1–24 字且 ≤12 token / 本地图片 ≤5 MB 仅本机读取、默认 108 秒 / `87 + 1.75 × M` 秒、不计入 7 集进度与智力 / 概念短片固定内容无编辑上传预设 / 应用篇不自动推荐——全部核准。
- 账本选 A：7 集 / 46–54 秒（目标 45–60、实际 53/53/53/47/46/52/54）/ 5–6 幕（6/6/6/5/5/6/6、分幕 · 字幕 · 0.5–2×）/ 9 个播放器（7 集 + 应用篇 2 预设、总览页离线可开）——与 README 一致；29 / 16 / 12 / 246 未被写成 7 集数据。
- AUTO 条、边界、foot（标题页 & 关卡选择 → 「推理动画」、总览页 `standalone/all-animations.html` 离线可开、教学示意非真实模型参数）与 README 一致。
- 无旧文字卡 / 旧 7 幕唯一主题 / 旧应用篇帧。

### 05 Wide Hero（`poster-05-hero-wide.html`，1920×1080）
- 标题区 / hook / lede 与 01 同口径；4 chips（06 真实任务 + 无尽夜班沙盒；12 JSON 工具含代码子 Agent、schema 校验；07 集机制短片 46–54s + 应用篇、5–6 幕示意图；无 key / 断网也能完整玩）准确。
- 主图 `wb-playing`（GAMEPLAY // OP-01 值班问答 · 聊天中心 Agent 工作台；RUNNING · 5 动作）+ 右下叠放 `anim-e07-kvcache`（LLM FOUNDATIONS // 07 集机制短片 · KV Cache；EP 07 · 54s · 6 幕）——均为最新素材；叠放遮住主图右下（含属性条右半）为沿用构图的已知取舍（OBS-4）。
- tag「REAL LLM 出演用户 · 计分 100% 确定性」为 brief §3.5 明确保留的核准文案；5 列卖点（06 / 10–16 / 12 / 07 集 + 应用篇 + 9 个播放器 / 无 key 自动回退）与 README、源码一致。
- foot「Chrome / Edge / Firefox · 桌面 ≥1024px」与 README 兼容目标一致。

**逐幅总结：5 幅均为主流聊天中心 Agent 工作台 + 7 集图形化机制动画 + 应用篇的新口径；未发现旧 HUD、旧 8 格、11 工具、360 token、旧 30 秒 / 4 幕文字卡、旧标题 / 五关图、boot 8-SLOT 画面。**

---

## 4. 素材审查（`posters/assets/` + 引用）

### 4.1 计数与哈希
- `posters/assets/` 实际 **41 个 PNG**；与 `assets-manifest.md` §7 的 41 行 SHA-256 逐一比对：**41/41 一致**，无缺失、无多余文件、无子目录、无临时文件。
- 清单中标注「QA 复制 / t10」的 **34 个**文件与源文件哈希对比：**34/34 一致**：
  - 15 个工作台整页 ← `.superpowers/sdd/agent-workbench/qa/`（03, 04, 05, 06, 07, 08, 09, 13, 14, 15, 16, 17, 18, 22, 24）；
  - 16 个动画 / 应用篇整页（含 1 个 1024×768）← `.superpowers/sdd/graphical-animation-redesign/qa/`；
  - 3 个 t10 画布帧 ← `qa/t10/`（E03 与 E07 ×2）。
- 其余为 4 张 1:1 裁切件（`wb-attr-bar` / `wb-tools-panel` / `wb-actions` / `wb-settlement-block`，未被 5 幅引用）+ 3 张 fresh capture（`wb-title`、`wb-level-select`、`anim-series-home`，均有 t2 采集探针记录：1600×1000、`prefers-reduced-motion` 已处理、无 8-SLOT / 8 格、无 console error / /api 请求）。
- 旧 9 个文件（`game.png`、`game-effect.png`、`title.png`、`levels.png`、`debrief.png`、`anim-decode.png`、`anim-vision.png`、`anim-prefill.png`、`anim-output.png`）**0 个存在**。

### 4.2 源码引用
- `posters/src/*.html` 共 11 处 `<img>`，指向 **9 个不同文件**，全部存在：
  - 01：`wb-prep-mounted.png`
  - 02：`wb-playing.png`、`wb-subagent-wait.png`
  - 03：`wb-level-select.png`
  - 04：`anim-series-home.png`、`anim-e01-attention.png`、`anim-e03-transformer.png`、`anim-e07-kvcache.png`、`anim-app-decode.png`
  - 05：`wb-playing.png`、`anim-e07-kvcache.png`
- 7 个 QA 源引用逐字节核对：`wb-prep-mounted` ← `05-prep-mounted-1600x1000.png`；`wb-playing` ← `06-playing-1600x1000.png`；`wb-subagent-wait` ← `16-l3-subagent-wait-1600x1000.png`；`anim-e01-attention` ← `ep01-attention-s3-softmax-weights-mid.png`；`anim-e03-transformer` ← `qa/t10/e03-transformer-block-t6.6.png`；`anim-e07-kvcache` ← `qa/t10/e07-cache-reuse-t6.7.png`；`anim-app-decode` ← `app-lighthouse-s6-decode-mid.png`——全部一致。
- 2 个 fresh 引用目检：`wb-level-select.png` 为 6 关 + 无尽夜班 + CLEARANCE 6/6 + 逐关能力标签、无旧口径；`anim-series-home.png` 为当前系列主页（7 集真实时长、已解锁 7/7 · 已看 0/7、应用篇 7 幕 108 秒、第 1 集 QKV 画面）、无旧文字卡。
- `posters/src` 中无 `http(s)://`、`<script`、`@import`、`url(`；无旧素材路径。
- 产品并行改动的时效性：`LlmAnimationScreen.tsx`（12-16 23:38，早于 08:35 采集）已把硬编码「30 秒」改为真实时长并增加幕数，故 `anim-series-home.png` 显示真实时长 + 6 幕；`TitleScreen.tsx`（08:38）仅增加重置确认弹窗（默认画面不变）；`Workbench.tsx` / `progress.ts`（08:39）为懒加载与剧集 id 重构，无可见 UI 变化；`IntroSequence.tsx`（08:43）与 `App.tsx`（08:44）为开场 / 懒加载改动。对 5 幅引用的画面无可见差异。`wb-title.png` 在 08:35 采集、之后标题页新增「重置确认」弹窗，但截图是默认态，无变化内容；且未被 5 幅引用。

**结论：引用素材全部存在，全部为当前 UI / 最新图形化动画版本，无旧截图、无 boot 8-SLOT、无旧文字卡帧。**

---

## 5. 成品与复跑（`posters/export/` 10 个 PNG）

### 5.1 尺寸（读 PNG 头）
| 文件 | 尺寸 | 字节 |
|---|---|---|
| poster-01-keyart-1200x1800.png | 1200×1800 | 1,248,472 |
| poster-01-keyart-2400x3600.png | 2400×3600 | 3,637,171 |
| poster-02-gameplay-1200x1800.png | 1200×1800 | 1,235,880 |
| poster-02-gameplay-2400x3600.png | 2400×3600 | 3,607,759 |
| poster-03-missions-1200x1800.png | 1200×1800 | 1,178,661 |
| poster-03-missions-2400x3600.png | 2400×3600 | 3,634,604 |
| poster-04-animation-1200x1800.png | 1200×1800 | 1,194,961 |
| poster-04-animation-2400x3600.png | 2400×3600 | 3,468,204 |
| poster-05-hero-wide-1920x1080.png | 1920×1080 | 1,192,158 |
| poster-05-hero-wide-3840x2160.png | 3840×2160 | 3,618,944 |

`export/` 恰好 10 个 PNG，无临时/旧文件，大小非 0；与 `render.mjs` 的 jobs 期望一致。

### 5.2 复跑 `node posters/render.mjs`
- 退出码 **0**；输出 10 行 `OK`（无 `BAD` / `FAILED`）；耗时约 20.6s：
  `OK poster-01-keyart-1200x1800.png 1200x1800`、`OK poster-01-keyart-2400x3600.png 2400x3600`、…、`OK poster-05-hero-wide-1920x1080.png 1920x1080`、`OK poster-05-hero-wide-3840x2160.png 3840x2160`。
- 复跑前先把 10 个文件备份到 `%TEMP%` 并记录 SHA-256；复跑后 10/10 哈希**完全一致**（渲染可复现，未产生内容漂移）；文件数仍为 10。

### 5.3 目检（1x 全图 + 2x 局部）
- **1x 全图**：5 幅均无破图、无文字溢出画布、无重叠遮挡关键文案；标题、head-side、标注、机制格、CTA、foot 完整可读；截图比例无拉伸。
- **2x 局部**（裁自 2x 成品，位于系统临时目录）：
  - 01：分区框与三栏对齐、属性条与 4 区图例清晰；工作台截图末尾工具行「查看答案」完整，原底部属性区由 HTML 属性条替代，过渡干净。
  - 02：4 个 pin 与对应标注相符；等待带文字「响应中 · 调用工具 · 代码子 Agent · 预计 3.0 秒」完整；无 8 格旧画面。
  - 03：LIVE BOARD 小窗含 6 关 + 无尽夜班 + 能力标签，无旧 5 关；六关卡片与模式行无裁字。
  - 04：E01 裁切确实为第 3 幕权重（0.57/0.14/0.29，Σ = 1.00）；E03 为块内部；E07 为复用；应用篇解码帧显示 29 tokens、步 7/12、KV 210/246；系列主页显示已解锁 7/7 · 已看 0/7。
  - 05：主图 + E07 拼贴清晰；4 chips 与 5 列卖点无溢出。
- **已知且已记录的裁切 / 取景（非阻断，见 §9）**：01 用 HTML 属性条替代原底部属性区并 cover 裁掉原底栏；02 等待带为局部放大；03 LIVE BOARD 只显示关卡选择上半页（含 6 关 + 部分挑战模式）；04 系列主页取顶部 428/约 669 px、三连帧 E03/E07 纵向 cover 约 11%、应用篇裁到播放器卡；05 拼贴遮挡主图右下。均不影响关键事实，且关键信息由 HTML 文案与目录条 / 账本承载。
- 2x 相对 1600×1000 / 1570×805 源图属轻度上采样（文本与截图仍可读，2x 局部目检清晰）；属源素材分辨率限制（OBS-5）。

---

## 6. 旧口径 / 旧素材清零扫描（本次独立执行）

- 对 `posters/src/*.html`、`poster.css`、`posters/README.md` 扫描：
  `8 格`、`8格`、`8-SLOT`、`EIGHT SLOTS`、`11 个`、`11 TOOLS`、`8 步预算`、`360 token`、`30 秒`、`4 幕`、`四幕`、`7 幕推理动画`、`多模态推理动画`、`旧七幕`、`引入/拆解/对比/总结`、`6 格上下文`、`仅 6 格` 等——**真实命中 0**。
- 人工判定误报：
  - `360` 仅出现在 `2400×3600` / `3840×2160` 等尺寸与 `1200×3600` 文件名中；
  - `HUD` / `文字卡` 仅出现在 `posters/README.md` 的「已清除」「素材不含…」说明句中（描述清除事实，非海报文案）；
  - `HOLO` 仅出现在 02 的 `<span>HOLO</span>` 小标（当前产品 `EffectWindow.tsx` 的实际标签为 `HOLO // 本回合效果`，属现行术语；brief 明确「名称可用」）与 `wb-playing.png` 截图本身；不是旧 HUD。
- 人工限定检查：`7 幕` 只出现在应用篇语境；`45–60 秒` 均与「实际 46–54 秒」同时出现；`100%` 仅 `计分 100% 确定性`（brief 明确保留）；`8 步` / `4 点注意力` 仅以 L1 示例出现；`6 层` 仅 KV 网格 / E03 层塔；`8 个` 仅习惯徽章。
- 图片引用：无 9 个旧文件名；无 boot 屏；`assets/` 无旧文件。`README.md` 中旧 HUD / 旧文字卡只作为「已清除」的说明，非宣传口径。

---

## 7. `posters/README.md` 与源码 / 素材 / 成品的一致性

通过项：
- 5 行成品表的主题与实际 HTML 一致；文件名 / 尺寸 / 比例正确；5 个 `export/` 链接全部存在；`export/` 恰好 10 个 PNG。
- 「文案依据」列出的源文件路径全部存在且内容吻合：`README.md`、`profile.ts`、`satisfaction.ts`、`settlement.ts`、`constants.ts`、`responseTime.ts`、6 个 level 文件、`concepts.ts`、`episodes/index.ts`、`mechanism/episodes/*.ts`、`progress.ts`、`scenario.ts`、`standalone/all-animations.html`、两份 2026-12-16 设计规格。
- 「截图素材」总数 41、9 张引用、旧 9 张已删、boot / 旧文字卡不含、4 张裁切件未引用——与实际一致。
- 「教学示意数字」口径（04 账本 A：7 集 / 46–54 秒 / 5–6 幕 / 9 个播放器；29 / 12 / 246 只属应用篇·月夜灯塔截图画面）与 04 源码、README 一致。
- 「重新渲染」说明与 `render.mjs` 实现一致（Chromium/Edge 查找顺序、`node posters/render.mjs`、PNG 头校验、`BAD` 非零退出、`01` 过滤参数）；2026-12-17 复跑记录 10 行 `OK` 与本次复跑一致。
- 「与游戏代码的关系」：`posters/` 不被 `src/` 引用，不参与 `build` / `test`（已 grep 验证）。

**不一致项（F1 / F2）**：
- `README.md:73`：写「17 张 1600×1000 整页截图来自 `.superpowers/sdd/agent-workbench/qa/`」，随后又说其中 `wb-title.png`、`wb-level-select.png` 为新采集。实际 **15 张**来自该 QA 目录（清单 §3 的 15 行 `QA 复制`），`wb-title` / `wb-level-select` 2 张为新采集，另有 4 张裁切件；17 + 4 = 21 的总数没错，但「17 张来自 QA」与「其中 2 张为新采集」自相矛盾，也与 `assets-manifest.md` 不一致。
- `README.md:74`：写「9 张 1600×1000 整页、3 张 `qa/t10/` 修复后的 1570×805 画布帧、1 张 1024×768 小窗来自 `.superpowers/sdd/graphical-animation-redesign/qa/`；`anim-series-home.png` 为新采集」。实际该 QA 目录提供 **8 张** 1600×1000 整页（`anim-e01/e02/e04/e05/e06`、`anim-modal-auto`、`anim-overview-app`、`anim-overview`）+ 3 张 t10 + 1 张 1024×768；第 9 张 1600×1000 整页是 `anim-series-home.png`（新采集）。总数 13 没错，但「9 张来自 QA」同样多算 1 张。

> 这两处只是来源归属计数（个别文件名已在同句标明新采集，读者仍能还原），不涉及海报画面 / 数字 / 链接 / 尺寸；但 brief §6.3 明确要求「截图素材」说明与 `assets-manifest.md` 一致（来源目录、尺寸、t2 新采项），因此按低严重度 finding 提出，交 t7 修正两行文案即可。

---

## 8. Findings

### F1 — README 工作台素材来源计数与清单不一致（low）
- 文件：`posters/README.md:73`
- 问题：写「17 张 1600×1000 整页截图来自 `.superpowers/sdd/agent-workbench/qa/`」，但其中 `wb-title.png`、`wb-level-select.png` 是 2026-12-17 新采集（同句后半段也这么写）；实际来自该 QA 目录的是 15 张，另 2 张新采集 + 4 张裁切件 = 21 张。
- 需要修正：把「17 张 1600×1000 整页截图来自 …qa/」改为「15 张 1600×1000 整页截图来自 …qa/，另 2 张（`wb-title.png`、`wb-level-select.png`）为 2026-12-17 用当前工作树新采集的 1600×1000 截图」，保留「另有 4 张 1:1 裁切件（…）」；或等价表述，使「QA 来源（15）+ 新采集（2）+ 裁切件（4）= 21」自洽且与 `assets-manifest.md` 一致。

### F2 — README 动画素材来源计数与清单不一致（low）
- 文件：`posters/README.md:74`
- 问题：写「9 张 1600×1000 整页 … 来自 `.superpowers/sdd/graphical-animation-redesign/qa/`」，但第 9 张 1600×1000 整页是 `anim-series-home.png`（同句已注明为新采集，不在该 QA 目录）；实际来自该 QA 目录的是 8 张 1600×1000 整页 + 3 张 t10 帧 + 1 张 1024×768，共 12 张，加 1 张新采集 = 13 张。
- 需要修正：把「9 张 1600×1000 整页」改为「8 张 1600×1000 整页 + 3 张 t10 + 1 张 1024×768」，并把 `anim-series-home.png` 单独列在新采集项（或写成「9 张 1600×1000 整页（含 1 张新采集）」），使来源归属与 `assets-manifest.md` 一致。

两项均为同一类文本计数问题、互相关联；修复只改 `posters/README.md` 两行，不需要重渲染、不需要改 HTML/CSS/assets/render.mjs。除此之外未发现任何需要修订的事项。

---

## 9. 非阻塞观察（OBS，t7 可按需取舍，不影响通过）

1. **OBS-1（info）01 属性条为 HTML 重建**：截图原局显示 `上下文 6/10`、`智力 2/13`，海报属性条展示通用口径 `10 → 16` / `0–13` / `500 起` / `0–100`（brief §3.1 明确允许；图例与 shot-bar 已标明属性区；关键数字均核准）。
2. **OBS-2（info）02 pin / 等待带**：4 个 pin 会压住少量 UI 边缘（如 pin 1 压住「上下文窗口」标题左端）；等待带是源图等待条等比放大（约 1.19×），不是整页；文字完整可读，shot-bar 已标来源状态。
3. **OBS-3（info）04 窗口式裁切**：系列主页取顶部 428/约 669 px，底部播放器控件被裁；E03/E07 帧纵向 cover 裁约 11%；应用篇解码图横向裁到播放器卡；关键信息在目录条 / 三连帧 / 账本 / HTML 文案中完整承载，不构成误读。
4. **OBS-4（info）05 拼贴遮挡**：E07 窗口叠在主图右下，遮住主图右下部分（含属性条右半）；主图上方 / 左侧 / 5 动作 / 聊天 / 上下文仍可见；属沿用构图的已知取舍。
5. **OBS-5（info）2x 上采样**：2x 相对 1600×1000 / 1570×805 源图约 2.68× / 2.45× 显示，文字与机制图仍可读；如需 2x 原生锐利需另采 2x 源图，不阻塞。
6. **OBS-6（info）04 主图 shot-bar 文案**：`游戏内 · 系列主页「推理动画」` 中「推理动画」为入口按钮名（README 章节标题也写作「LLM 基础概念短片系列（推理动画）」，可接受）。
7. **OBS-7（info）产品侧残留**：`src/ui/IntroSequence.tsx:190`（brief 写的是 `:194`，并行改动导致行号漂移）仍显示 `CHECKSUM OK · CORE 2.0.0 · 8-SLOT CONTEXT`；海报素材与 5 幅均未使用该画面（t2 采集已跳过），不在海报任务范围。
8. **OBS-8（info）素材采集时点**：t2 的 3 张 fresh capture 在 08:35 采集；随后（08:38–08:44）并行会话对 `TitleScreen.tsx` / `Workbench.tsx` / `progress.ts` / `App.tsx` / `submit.ts` / `IntroSequence.tsx` 等做了懒加载、重置确认弹窗、开场等产品改动与测试改动；`LlmAnimationScreen.tsx` 的真实时长 / 幕数改动在 12-16 23:38（早于采集）。逐项核对后，被引用的工作台 / 系列 / 动画画面无可见漂移（`anim-series-home` 已显示真实时长与 6 幕；标题页新弹窗只影响点击后状态，且 `wb-title` 未被海报引用）。这些产品改动不属于海报任务范围，不能据此认定海报组改了产品代码。
9. **OBS-9（info）README 与本地证据路径**：README 引用 `.superpowers/sdd/poster-refresh/assets-manifest.md` / `qa-report.md`；这些报告位于本地工作树（未跟踪）。与既有约定一致，且 README 的 5 个成品链接全部有效。

---

## 10. 范围、流程与审查限制

- **写入范围**：本次仅新建 `.superpowers/sdd/poster-refresh/review.md`。复跑 `render.mjs` 覆盖的 10 个 export 文件与复跑前逐字节一致；`%TEMP%/poster-export-backup` 与 `%TEMP%/poster-review-crops` 为审查临时文件，已在审阅后清理（不进入项目）。
- **未改**：`posters/src/**`、`posters/assets/**`、`posters/README.md`、`posters/render.mjs`、产品代码 / 测试 / 配置、团队状态文件；未 `git add` / `commit` / `push`。
- **git status 说明**：工作树存在大量**并行会话**产生的产品 / 测试改动（`src/**`、`server/**`、`tests/**` 等，近期 mtime 08:38–08:44，包括懒加载与标题页重置确认弹窗），以及 `posters/` 未跟踪目录；本审查未发现海报组对产品代码的改动痕迹（`posters/` 不被 `src/` 引用；海报组报告声明未改产品代码）。这些并行改动不是 t6 的审查对象，也不影响本次结论。
- **限制**：未独立重跑 t5 的 CDP 元素级布局脚本；布局结论基于 1x 全图、2x 局部目检与 t5 CDP 记录交叉核对。未逐张目检 41 张素材中的全部未引用素材（已对全部 41 个做哈希 / 清单核对；对 9 个引用素材 + 关键 fresh 素材逐张目检）。2x 的「锐利度」受源素材分辨率限制（OBS-5）。
- **复跑证据**：`node posters/render.mjs` → 10 行 `OK`、退出码 0、约 20.6s；10 个输出 SHA-256 与复跑前一致。

---

## 11. 审查结论

- 事实、5 幅内容、素材、export、旧口径清零、复跑、范围均通过；**仅 `posters/README.md` 两处素材来源计数归属与 `assets-manifest.md` 不一致（F1/F2，low）**。
- **Verdict：needs_revision**（修 F1/F2 后即可收口；无需重渲染或改动海报）。
- 建议由 t7 按 §8 的 requiredFix 修改 `posters/README.md:73-74`，复跑一次 `node posters/render.mjs` 确认 10 行 `OK`，并在 `final-report.md` 记录 findings 处置。

---

## 12. t9 复审记录与最终 verdict（2026-12-17，append-only）

> 本节为 t6 之后的复审记录；上文 §0–§11 保留 t6 当时的原始结论作为历史，**最终结论以本节为准**。t9 只写本文件。

### 12.1 F1 / F2 修复核对（`posters/README.md`，t8）

- **F1（README:73，工作台素材来源）— 已解决。** 现文本：
  「聊天中心 Agent 工作台 21 张：**15 张** 1600×1000 整页截图来自 `.superpowers/sdd/agent-workbench/qa/`，另 **2 张**（`wb-title.png`、`wb-level-select.png`）为 2026-12-17 用当前工作树新采集的 1600×1000 截图，另有 **4 张** 1:1 裁切件（…）；**15 + 2 + 4 = 21 张**。」
  独立复核实际文件：`posters/assets/wb-*` 共 21 个 = 15 个 QA 整页（15/15 哈希与 `agent-workbench/qa/` 源一致）+ 2 个 fresh + 4 个裁切件（`wb-attr-bar` / `wb-tools-panel` / `wb-actions` / `wb-settlement-block`）；算术与归属均正确，与 `assets-manifest.md` §3 一致。
- **F2（README:74，动画素材来源）— 已解决。** 现文本：
  「图形化机制动画 13 张：来自 `.superpowers/sdd/graphical-animation-redesign/qa/`——**8 张** 1600×1000 整页、**3 张** `qa/t10/` 修复后的 1570×805 画布帧（E03 与 E07 ×2）、**1 张** 1024×768 小窗；另有 `anim-series-home.png` 为 2026-12-17 新采集的 1600×1000 系列主页；**8 + 3 + 1 + 1 = 13 张**。」
  独立复核实际文件：`posters/assets/anim-e*` + `anim-overview*` + `anim-modal-auto` + `anim-series-*` 共 13 个 = 8 个 QA 整页（`anim-e01` / `e02` / `e04` / `e05` / `e06` / `anim-overview` / `anim-overview-app` / `anim-modal-auto`，哈希均与 QA 源一致）+ 3 个 t10（`anim-e03-transformer` / `anim-e07-kvcache` / `anim-e07-recompute`）+ 1 个 1024×768（`anim-series-1024`）+ 1 个 fresh（`anim-series-home`）；算术与归属均正确，与 `assets-manifest.md` §4 一致（另有应用篇 7 张，合计 21 + 13 + 7 = 41）。
- F1/F2 的 requiredFix 已按 §8 落实，无其它内容改动；README 仍为 **92 行**，除第 73–74 行外与 t6 审阅时逐行一致（标题表、文案依据、教学示意数字、重新渲染、刷新记录、关系说明均未回退）。

### 12.2 回退与一致性检查（t9 独立执行）

- 素材总数与构成：**41 = 工作台 21 + 图形化动画 13 + 应用篇 7**；`wb-*` / `anim-*` 分类计数与 README 一致。
- 34 个 QA 复制 / t10 素材再次与 `agent-workbench/qa/`、`graphical-animation-redesign/qa/`、`qa/t10/` 源文件比对：**34/34 哈希一致，0 mismatch**；旧 9 个素材 **0 存在**。
- `posters/src/**`、`posters/assets/**`、`posters/render.mjs` 自 t6 以来未再改动（mtime 仍为 08:36–08:44 / 12-16 12:42）；t8 之后仅 `posters/README.md`（08:58）变更。
- README 旧口径扫描（`8 格` / `8-SLOT` / `EIGHT SLOTS` / `11 个` / `360 token` / `8 步预算` / `30 秒` / `4 幕` / `多模态推理动画` / `6 格上下文` 等）：**真实命中 0**。
- README 的 5 个 `export/` 链接全部存在（`posters/export/` 下 5 个 1x 文件）。
- 复跑 `node posters/render.mjs`（t9 独立）：**退出码 0、10 行 `OK`、无 `BAD`**；复跑前后 10 个输出 **SHA-256 完全一致**；PNG 头二次读取：1200×1800 ×4、2400×3600 ×4、1920×1080 ×1、3840×2160 ×1；`export/` 恰好 10 个 PNG。

### 12.3 最终 verdict

- 未解决 findings：**0**（F1 / F2 均已 verified resolved；无新 finding）。
- 非阻塞观察 OBS-1…OBS-9（§9）继续有效，均为设计取舍 / 已知限制 / 产品侧残留，不影响验收。
- **最终 Verdict：PASS。** t6 的 7 项审查标准（事实口径、5 幅内容、素材存在且最新、10 个 PNG 尺寸与目检、README 与源码 / 清单一致、render.mjs 复跑、范围 / 未 commit）**全部满足**；海报组可以收口。
- 范围：t9 只追加本节到 `review.md`；复跑仅重写 `posters/export/` 10 个 PNG（字节与复跑前一致）；未改 README / 海报 / 素材 / render.mjs / 产品代码；未 commit / push。
