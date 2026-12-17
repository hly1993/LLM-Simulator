# t3 完成报告 — 海报 01 主视觉、02 玩法、05 宽幅 + 共享 poster.css

- 任务：`t3`（poster-designer-a，attempt 1，`attempt_id=f279cd72-1407-4050-84f3-8403618ef15d`）
- 日期：2026-12-17（Asia/Shanghai）
- 范围（已改）：
  - `posters/src/poster-01-keyart.html`（9,256 B）
  - `posters/src/poster-02-gameplay.html`（11,365 B）
  - `posters/src/poster-05-hero-wide.html`（9,180 B）
  - `posters/src/poster.css`（9,961 B，**仅追加**新类，未改任何既有规则）
  - `.superpowers/sdd/poster-refresh/selfcheck-a/**`（自检 PNG + `shot.mjs`）
  - 本报告 `.superpowers/sdd/poster-refresh/task-design-a-report.md`
- 未触碰：`poster-03-missions.html`、`poster-04-animation.html`（t4 负责）、`posters/assets/**`（t2）、`posters/export/**`、`posters/README.md`、`posters/render.mjs`、产品代码/测试/配置；**未 commit / 未 push**。
- 依据：`brief.md`（t1）§2 事实口径、§3.1/§3.2/§3.5 新主题与核准文案、§4 素材清单、§5 并行边界；`assets-manifest.md`（t2）；t4 进度同步（03/04 已按 9,961 B 版 poster.css 重渲染通过）。

---

## 1. 一句话结论

三幅海报已按新主题重写并替换全部旧素材/旧说法，画布仍为 1200×1800（2:3）×2 与 1920×1080（16:9）；共享 CSS 仅做向后兼容的追加；1x/2x 自检渲染均通过（内容不溢出、无横/纵向裁字、无外链、图片全部可加载）。旧 `8 格 / 8-SLOT / EIGHT SLOTS / 11 个工具 / 360 token / 8 步预算 / 仅 6 格 / 7 幕推理动画 / 多模态推理动画 / 旧 HOLO 数字` 等在 01/02/05 与 poster.css 中清零。

---

## 2. 逐幅设计说明

### 2.1 海报 01 — Key Art（`poster-01-keyart.html`）

**新主题**：聊天中心 Agent 工作台 —「你扮演 LLM。真实 LLM 扮演你的用户。」

**结构（自上而下）**
1. rail：`AGENT INTERNALS // FIELD POSTER 01 / 05`；右侧 `● AGENT OS 2.0 — NOMINAL` · `CONTEXT 10–16` · `12 TOOLS`。
2. kicker：`聊天中心 Agent 工作台 / CHAT-CENTER WORKBENCH`；大标题 `AGENT INTERNALS` + 描边 `2.0`；`《Agent 内部 2.0》` + `SIX TASKS · 10–16 CONTEXT · 12 TOOLS`。
3. Hook 原句保留（你扮演 LLM。/ 真实 LLM 扮演你的用户。）；lede 改为新口径：`在 10–16 格（随通关成长，挂载工具也占格）会被挤掉的上下文窗口里看资料、挂载工具、用 JSON 调工具、打字回话；每一回合都有「之前 → 之后」的效果卡，交卷后有满意度 / Token 结算、复盘与习惯建议。`
4. **主视觉**：`wb-prep-mounted.png`（L1 准备阶段，已挂载 2 件）窗口，shot-bar 左 `WORKBENCH // 聊天中心 Agent 工作台 · OP-01`，右 `准备阶段挂载工具 · 每件占 1 格 · 进关后固定`。
   - 截图以 `.shot-media` 取景 1072×618 CSS px（原图 1600×1000，等比缩放 0.67 后保留顶部 0–~922 源像素行，**裁掉原底部属性条**，不拉伸）；面板完整可见。
   - **4 区解剖**：截图上叠 3 个描边 zone（`01` 文件与上下文=左列 / `02` 聊天 + 5 个动作=中央 / `03` 工具区=右列）；原底部属性区由 **HTML「属性区」条**（`04`，见下）承接。截图下方 4 列 `.anatomy` 图例：
     - `01 文件与上下文`：10–16 格；挂载工具占 1 格、不可淘汰
     - `02 聊天 + 5 个动作`：聚焦观察 / 思考 / 说话 / 调用工具 / 记忆整理
     - `03 工具区`：12 个 JSON 工具；准备阶段挂载，进关后固定
     - `04 属性区`：Token 500 起 · 充值 300 + 2×满意度 · 跨关结转
   - **工作台属性条（HTML 组件，brief 可选件）**：`上下文 10 → 16` · `推理速度 1.0x` · `智力 0–13` · `Token 钱包 500 起` · `满意度 0–100`（全部为 §2 核准口径；该条为 HTML 重建的“属性区”示意，不是截图的一部分）。
5. feats 4 格：`06` 个真实任务（问答 → 文档 → 代码 → 澄清 → 交付 → 检索；+ 沙盒）；`12` 个 JSON 工具（含代码子 Agent；按通关解锁 / 准备阶段挂载 · schema 校验）；`07` 集机制短片 + 应用篇（每集 **46–54 秒（目标 45–60）** / 5–6 幕示意图 · 应用篇 7 幕读图）；`10–16` 格上下文（初始 10，每通关 +1，上限 16；挂载工具占 1 格、不可淘汰）。
6. CTA 保留「打开浏览器，坐到模型的位置上。」；meta `6 个真实任务 + 沙盒 · 12 个工具 · 7 集机制短片 + 应用篇` / `无 key / 断网也能完整玩`。
7. foot：`浏览器教学游戏 · 打开即玩 · 无 key 也能完整玩` / `AGENT INTERNALS 2.0 // 2026`。

**删除**：手绘 8 格上下文窗口（`.win/.slot` 结构与 6/8 SLOTS）、`8-SLOT CONTEXT`、`EIGHT SLOTS`、HOLO 假 delta（信任 55→15 / 把握 25→0 / token 0→19）、`11 个 JSON 工具`、`07 幕推理动画`。

**设计说明**：旧 01 是纯 HTML 手绘；新 01 改为实机截图 + 标注。截图窗口的底部属性条被 HTML 属性条替代，使 10→16、1.0x、0–13、Token 500 起、满意度 0–100 在 1x 下可读，同时避免把某一局的状态值（6/10、2/13 等）当成全局数值。版面高度精确贴合 1636px 内容区（见 §6）。

### 2.2 海报 02 — Gameplay（`poster-02-gameplay.html`）

**主题保留**：「每一步，都有代价。」/ `GAMEPLAY — MECHANICS` / `EVERY TURN HAS A COST`。

**结构**
1. head：kicker `玩 法 机 制 / EVERY TURN HAS A COST`；H1 `每一步，都有代价。`；右侧大号描边 `12` + `TOOLS · 含代码子 Agent` / `起始 Token 500 · 上下文 10→16` / `速度 1.0x · 智力 0–13` / `L1：8 步 · 4 点注意力 · 建议 160 token`（8 步/4 点仅标注 L1）。
2. lede：`打字回话、用 JSON 调工具、在会被挤掉的窗口里看资料。每个动作都在花预算；工具要挂载、响应有真实等待；每一回合都有「之前 → 之后」的效果卡。`
3. **主截图**：`wb-playing.png`（OP-01 运行阶段，1072×670 原比例完整显示，不裁切），shot-bar 左 `AGENT INTERNALS // OP-01 值班问答`，右 `RUNNING · 聊天中心工作台`；图上 4 个编号 pin：
   - `1`（青）左列上下文窗口头；`2`（琥珀）底部属性区；`3`（绿）输入/说话区；`4`（紫）HOLO 本回合效果条。
4. **等待细节带**（`WAIT STATE` 窗口，位于主截图下方）：shot-bar 左 `WAIT STATE // 响应中 · 调用工具 · 代码子 Agent`，右 `OP-03 把红变绿 · 预计 3.0 秒`；`.wait-band` 以 CSS 取景放大 `wb-subagent-wait.png` 的等待条区域（源矩形约 `(336, 304)–(1236, 350)`，等比放大 ~1.19× 显示为 1072×55），1x 下清晰可读「响应中 · 调用工具 · 代码子 Agent · 预计 3.0 秒」。这是 UI 细节放大，不是独立整页截图。
5. 4 个编号标注（4 列，与 pin 同色）：
   1. **10–16 格上下文**（CONTEXT WINDOW）：初始 10，每通关 +1，上限 16。挂载工具占 1 格、固定不可淘汰；满了淘汰最旧的非固定证据槽——**被挤掉的依据就没了**。
   2. **每一步都有价格**（BUDGET & WAIT）：步数、Token、注意力都是预算；schema 写错不计步、不花 Token，运行时失败照样计步扣费。**说话 0.6s · 思考 0.9s · 工具 0.5–3.0s** 真实等待。
   3. **说话要接地**（GROUNDING）：输入时实时标出断言 / 未核验；上下文里没有的，说了就是幻觉；判定由确定性词表完成。
   4. **效果卡：Before → After**（HOLO）：事实账本、资源 delta、目标变化、上下文增删 / 淘汰、用户反应，全来自前后状态差；**结算有满意度 / Token 结转**。
6. 机制区（4 格）：
   - `JSON TOOLS` — 12 个工具，含代码子 Agent：按主线通关数解锁；准备阶段挂载、每件占 1 格；schema 卡 + 模板示例 + 内联报错。
   - `CODE SUBAGENT` — 代码子 Agent · 3.0s：`code_subagent`：120 token / 3.0s / 1 步；返回候选诊断、补丁建议、测试解释；不改世界、不自动通关。
   - `SETTLEMENT` — 满意度与 Token 结算：满意度 0–100 = 通过 40 + 步数 20 + 响应 15 + 智力 15 + 质量 10；首次合格充值 300 + 2×满意度（300–500），Token 跨关结转；失败 / 练习不结算。
   - `AUTOPSY / SECOND CHANCE` — 验尸报告 · 撤回 · 徽章：失败验尸报告；撤回一步（token 退 50%、步数不退，每局一次）；8 个习惯徽章，不加分。
7. proof：`DETERMINISTIC SCORING` / 「真实 LLM 只负责说得像人，永远不参与计分。」/「无 key / 断网 / 超时 → 自动回退；关卡、计分、星级、复盘完全一致」。
8. foot：`浏览器教学游戏 · 计分可复现 · 复盘可追溯` / `AGENT INTERNALS 2.0 // 2026`。

**删除**：`8 步预算 · 360 token · 4 点注意力 · 8 格窗口`、`8 格上下文窗口`、`11 个工具`、旧 `game-effect.png`、按 1280×900 硬编码的 4 个 pin 坐标、旧三栏 HUD 表述。

### 2.3 海报 05 — Wide Hero（`poster-05-hero-wide.html`）

**结构**
1. rail：`AGENT INTERNALS // FIELD POSTER 05 / 05 · WIDE HERO`；右侧 `● AGENT OS 2.0 — NOMINAL` · `CONTEXT 10–16` · `12 TOOLS` · `6 REAL TASKS`。
2. 左侧标题区与 01 保持同一视觉语言：kicker `聊天中心 Agent 工作台 / CHAT-CENTER WORKBENCH`、`AGENT INTERNALS 2.0`、`《Agent 内部 2.0》` + `SIX TASKS · 10–16 CONTEXT · 12 TOOLS`、Hook 原句、新 lede（3 行，内容与 01 一致）。
3. chips（4）：`06 个真实任务 + 无尽夜班沙盒` / `12 个 JSON 工具（含代码子 Agent）· schema 校验` / `07 集机制短片（46–54s）+ 应用篇 · 5–6 幕示意图` / `◆ 无 key / 断网也能完整玩`。
4. 右侧拼贴：
   - 主窗口 `wb-playing.png`（940×588，shot-bar `GAMEPLAY // OP-01 值班问答 · 聊天中心 Agent 工作台` / `RUNNING · 5 动作`）。
   - 叠放机制窗口 `anim-e07-kvcache.png`（t10 修复帧 1570×805，556×285，−1.1° 旋转，琥珀描边；shot-bar `LLM FOUNDATIONS // 07 集机制短片 · KV Cache` / `EP 07 · 54s · 6 幕`），沿用旧 05 的叠放构图；会遮挡主窗口右下角一部分（设计取舍，见 §7）。
   - tag：`REAL LLM 出演用户 · 计分 100% 确定性`（保留）。
5. 底部 5 列卖点：
   1. `06` 个真实任务 — 问答 → 文档 → 代码 → 澄清 → 交付 → 检索 / 外加无尽夜班沙盒
   2. `10–16` 格上下文窗口 — 初始 10，每通关 +1，上限 16 / 挂载工具占 1 格；满了淘汰最旧的非固定依据
   3. `12` 个 JSON 工具 — 含代码子 Agent；按主线通关解锁 / 准备阶段挂载 · schema 校验；参数错不计步
   4. `07` 集机制短片 + 应用篇 — 每集 46–54 秒（目标 45–60）· 5–6 幕示意图 / 应用篇 · 多模态读图 7 幕动态 / 全动画总览页 · 9 个播放器 · 离线可开
   5. `无 key` 自动回退 — 断网 / 超时 / 限流同样回退 / 关卡、计分、复盘完全一致
6. foot：`浏览器教学游戏 · 打开即玩 · Chrome / Edge / Firefox · 桌面 ≥1024px` / `AGENT INTERNALS 2.0 // 2026`。

**删除**：`8-SLOT CONTEXT`、`EIGHT SLOTS`、`08 格上下文窗口`、`11 个 JSON 工具`、`07 幕推理动画 · 一张图 + 一句话`、`100% 离线可玩`、旧 `game-effect.png`、旧 `anim-decode.png`。

**说明**：`anim-overview.png` 在 05 中未被引用（按 brief 05 主图建议用机制帧 `anim-e07-kvcache.png`）；「9 个播放器 + 离线」以文字（卖点 4 第 3 行）呈现；t4 已告知 04 亦未使用 `anim-overview.png`。

---

## 3. 共享 `poster.css` 变更与 03/04 兼容性

**原则**：只追加、不改既有规则默认值。原 334 行 → 528 行（6,283 B → **9,961 B**）。既有 `.poster/.frame/.rail/.rail-right/.led/.content/.kicker/.sep/.display/.cjk-display/.mono/颜色工具类/.shot/.shot-bar/.leds/.chip/.foot-rail` 等全部保持原样。

追加的类（位于原 `.shot img` 之后、`/* Small chips / feature row */` 之前）：
- `.shot-media` + `.shot-media > img`：截图取景容器（相对定位、溢出裁剪、`object-fit: cover; object-position: top center`；高度由页面类设定）。
- `.zone` + `.zone--cyan/amber/purple/green/red` + `.zone-tag` + `.zone > .zone-tag`：编号区域描边叠加层（pointer-events: none；`--zc` 控制色）。
- `.anatomy` + `.an` + `.an--*` + `.an-t` + `.an-d`：工作台四区图例（4 列）。
- `.attrbar` + `.ab` + `.k` + `.v` + `.ab--lead` + `.ab-name`：HTML 工作台属性条（当前仅 01 使用；可供 03/04/05 复用）。

**兼容性验证**：t4（poster-designer-b）在收到 9,961 B 版 CSS 后同步：03/04 仅依赖上述既有共享类、已按当前 CSS 重渲染通过、无溢出/裁字（见团队消息）。本任务之后未再改 `poster.css`（与 t4 已测版本字节一致：9,961 B）。我在 3 幅自检中同样零 `overflowX`、零文本溢出。

---

## 4. 素材使用与取景记录（全部来自 `posters/assets/`，t2 已核验）

| 海报 | 素材 | 尺寸（源） | 页面内取景 | 备注 |
|---|---|---|---|---|
| 01 | `wb-prep-mounted.png` | 1600×1000 | `.shot-media` 1072×618（等比 0.67，保留源顶部 ~0–922 行；裁掉原底部属性条） | 准备阶段已挂载 2 件；全部 3 个面板完整；其下接 HTML 属性条 |
| 02 | `wb-playing.png` | 1600×1000 | `.shot-media` 1072×670（完整 16:10） | 4 pin 叠加；OP-01 运行中 |
| 02 | `wb-subagent-wait.png` | 1600×1000 | `.wait-band` 1072×55：源矩形约 `(336, 304)–(1236, 350)` 等比放大 ~1.19× | 仅取等待条；shot-bar 注明「WAIT STATE // … 代码子 Agent」「OP-03 把红变绿 · 预计 3.0 秒」 |
| 05 | `wb-playing.png` | 1600×1000 | `.shot-media` 940×588（等比 0.5875，完整） | 主窗口 |
| 05 | `anim-e07-kvcache.png` | 1570×805（t10 修复帧） | `.shot-media` 556×285（等比 ~0.354，完整） | 叠放机制窗口；alt 注明第 3 幕「复用」 |

- 未引用任何禁用路径（`agent-workbench/qa` 01/02/20/21、旧 `ep03/ep07`、`series-reduced`、旧 `game*/title/levels/debrief/anim-decode|vision|prefill|output`）。
- 未使用旧 `posters/assets` 之外的文件；未复制/改名/新增 `posters/assets/**`。
- 所有图片均保持比例（`object-fit: cover` + 容器比例与源比例一致或等比取景），无拉伸/扭曲。
- 示例数字（76/100、452、840 等）在 01/02/05 中**均未引用**；`wb-result-*` 未使用。

---

## 5. 事实核对（对照 brief §2 / README / 源码口径）

| 表述（01/02/05） | 依据（brief §2） |
|---|---|
| 10–16 格；初始 10，每通关 +1，上限 16 | §2.3 （`min(16, 10 + 通关数)`） |
| 挂载工具占 1 格、固定不可淘汰；动态证据容量 = 容量 − 挂载数 | §2.3 |
| 12 个 JSON 工具（含 `code_subagent`），按主线通关数解锁，准备阶段挂载，每件占 1 格 | §2.5 |
| `code_subagent` 120 token / 3.0s / 1 步；候选诊断/补丁建议/测试解释；不改世界、不自动通关 | §2.5 |
| 真实等待：说话 0.6s / 思考 0.9s / 工具 0.5–3.0s（代码子 Agent 3.0s） | §2.6 |
| 起始 Token 500；首次合格充值 300 + 2×满意度（300–500）；Token 跨关结转；失败/练习不结算 | §2.7 |
| 满意度 0–100 = 通过 40 + 步数 20 + 响应 15 + 智力 15 + 质量 10 | §2.7 |
| 推理速度 1.0x；智力 0–13；满意度 0–100 | §2.4 / §2.12 |
| 撤回一步：token 退 50%、步数不退、每局一次（`safety` −5 未写）；8 个习惯徽章不加分；失败验尸报告 | §2.9 |
| L1：8 步、4 点注意力、建议 160 token（明确标注 L1） | §2.8（level-1） |
| 7 集机制短片：每集 46–54 秒（目标 45–60）、5–6 幕示意图；应用篇多模态读图 7 幕；全动画总览页 9 个播放器 · 离线可开 | §2.10 |
| 6 个真实任务 + 无尽夜班沙盒 | §2.8 / §2.9 |
| 真实 LLM 不参与计分；无 key / 断网 / 超时 → 自动回退，关卡/计分/星级/复盘一致（05 加了「限流」） | §2.11 |
| 计分 100% 确定性（05 tag，brief 允许保留） | §3.5 |
| 浏览器：Chrome / Edge / Firefox · 桌面 ≥1024px | §1.6 / README |

**未写入**：`CONTEXT_CAPACITY = 8`、专家模式 6 格、360 token、8 步作为全局、16 作为初始/13 作为初始、500 作为每关预算（01 明确「Token 钱包 500 起」；02 写「起始 Token 500」且 L1 建议 160）、满意度示例 76/100 等。

---

## 6. 自检与验证证据

**工具**：`.superpowers/sdd/poster-refresh/selfcheck-a/shot.mjs`（自写 CDP 脚本：Edge headless + DevTools Protocol，`file://` 打开海报、读取布局指标、`Page.captureScreenshot` 输出到 `selfcheck-a/`，不写 `posters/export/**`）。保留该脚本以便复现；临时裁切图/基线图已清理。

**命令与结果**（1x）：
```
node .superpowers/sdd/poster-refresh/selfcheck-a/shot.mjs posters/src/poster-01-keyart.html 1200 1800 .superpowers/sdd/poster-refresh/selfcheck-a/poster-01-keyart.png 1
node .superpowers/sdd/poster-refresh/selfcheck-a/shot.mjs posters/src/poster-02-gameplay.html 1200 1800 .superpowers/sdd/poster-refresh/selfcheck-a/poster-02-gameplay.png 1
node .superpowers/sdd/poster-refresh/selfcheck-a/shot.mjs posters/src/poster-05-hero-wide.html 1920 1080 .superpowers/sdd/poster-refresh/selfcheck-a/poster-05-hero-wide.png 1
```
| 海报 | contentScroll / contentClient | 子元素（top→bottom） | overflowX | textOverflow | 图片 naturalWidth×Height |
|---|---|---|---|---|---|
| 01 | 1636 / 1636 | hero 106→686.1；wb 700.1→1467.3；feats 1481.3→1626.1；cta 1640.1→1707.5；foot 1714→1742 | `[]` | `[]` | wb-prep-mounted 1600×1000 |
| 02 | 1636 / 1636 | head 106→478.7；shot-wrap 496.7→1297.7；notes 1309.7→1446.2；mech 1460.2→1612.5；proof 1628.5→1695.9；foot 1714→1742 | `[]` | `[]` | wb-playing 1600×1000；wb-subagent-wait 1600×1000 |
| 05 | 936 / 936 | hero 102→895.5；feats-wide 905.5→1015；foot 1025→1038 | `[]` | `[]` | wb-playing 1600×1000；anim-e07-kvcache 1570×805 |

- 01/02 的 foot-rail 底边均恰为 1742（内容区底边），无溢出；05 底边 1038（内容区底边），无溢出。
- **2x 自检**（`... <out> 2`）：`poster-01-keyart@2x.png` 2400×3600、`poster-02-gameplay@2x.png` 2400×3600、`poster-05-hero-wide@2x.png` 3840×2160；三幅 2x 同样 `contentScroll == contentClient`、`overflowX: []`；已抽查 2x 文字/截图裁切，无裁字/重叠。
- **目检**：已用 `read_image` 逐幅查看 1x 全图与 2x/1x 局部裁切（标题、标注、机制区、等待带、右侧拼贴、脚注）。画面内无旧 HUD、无 8 格、无 boot 8-SLOT、无旧文字卡；截图清晰可辨。
- **静态扫描**（PowerShell 对 4 个文件）：
  - 禁用模式（`8 ?格|8-SLOT|EIGHT SLOTS|6 / 8|4/8|5/8|11 ?个|11 TOOLS|360|8 步预算|仅 6 格|6 格上下文|30 秒|4 幕|四幕|七幕看完|7 幕推理动画|多模态推理动画|旧 png 名|https?://|<script|效果窗`）→ 仅 1 处误报：`10–16 格上下文`（包含子串「6 格上下文」），人工确认合法。
  - 需限定词人工复核：`7 幕` 仅出现在「应用篇 7 幕读图 / 多模态读图 7 幕动态」；`45–60` 均与「46–54」同时出现并标「目标」；`100%` 仅 05 tag 的「计分 100% 确定性」；`8 步` 仅 02 head-side 的 `L1：8 步`。`效果窗` 0 处（统一用「效果卡」）。
  - 图片引用：`../assets/wb-prep-mounted.png`、`../assets/wb-playing.png`、`../assets/wb-subagent-wait.png`、`../assets/anim-e07-kvcache.png` 全部存在；无外链、无 `<script>`。
- **产物清单**（`selfcheck-a/`）：`poster-01-keyart.png`（1,248,472 B）、`poster-01-keyart@2x.png`（3,641,897 B）、`poster-02-gameplay.png`（1,235,880 B）、`poster-02-gameplay@2x.png`（3,610,014 B）、`poster-05-hero-wide.png`（1,192,158 B）、`poster-05-hero-wide@2x.png`（3,609,320 B）、`shot.mjs`。
- **未运行** `node posters/render.mjs`（会写 `posters/export/**`，属 t5；由 t5 全量渲染覆盖）。未覆盖 `posters/export/**`。

---

## 7. 已知限制 / 设计取舍（供 t5、t6 审查）

1. **01 截图底部属性条为 HTML 重建**：`wb-prep-mounted.png` 仅取景到原属性条上方，属性条位置由 `.attrbar`（HTML）承接，展示的是 §2 的通用口径（10→16、1.0x、0–13、500 起、0–100），不是该局状态（6/10、2/13…）。这是 brief §3.1 的可选「工作台属性条 HTML 组件」，已在 shot-bar 与图例中明确归属「属性区」。
2. **01 截图上叠加 3 个描边 zone**（无填充遮盖，仅 1.5px 边框 + 左上 24×20 编号 tag）。tag 会压住各面板标题的一小段（如「WORKSPACE」「TOOLS」左端），属于解剖标注设计，不影响识别；如审查认为不可接受，可在 t7 把 tag 移到 zone 外侧。
3. **02 等待带为 CSS 放大细节**：`wb-subagent-wait.png` 的等待条区域等比放大 ~1.19× 显示（1072×55），1x 下文字清晰；shot-bar 已标注来源状态。它是 UI 细节放大而非整页截图（整页版本未在 02 中使用）。
4. **02 4 个 pin 叠在主截图上**（28px 圆点，与旧 02 同类做法），会压住极少量 UI 边缘文字；4 个 pin 的位置已按 1600×1000 新图重算（百分比定位，随容器缩放）。
5. **05 叠放构图**沿用旧 05（机制窗口压在主窗口右下角），会遮住主截图右下部分（含属性条右半）。这是 16:9 宽幅的原设计语言；主窗口上方/左侧、5 个动作、聊天与上下文仍完整可见。若 t6 认为遮挡关键 UI，可在 t7 缩小 anim 窗口或下移。
6. **2x 清晰度**：源素材均为 1600×1000 / 1570×805；2x 下 01 主图 ≈ 2140 设备像素宽、05 主图 = 1880、anim = 1112，属于轻度上采样（与旧海报使用 1280×900/1600×1000 素材时同类）。1x 清晰；若需 2x 完全锐利需 t2 提供 2x 源图，不在本任务范围。
7. **05 卖点 4 的「9 个播放器」以文字呈现**（未使用 `anim-overview.png`）；`anim-overview.png` 目前无海报引用（04 也未用）；不构成问题，t5 README 说明素材来源时按实际引用为准。
8. **未改 03/04**；03/04 的旧文案清零由 t4 负责（t4 已同步完成并自检通过）。
9. **`posters/README.md`、`posters/export/**` 未改**（t5 范围）；本报告 §2 与 §5 可直接作为 README 主题行/文案依据。建议 README 主题行：
   - 01 Key Art：聊天中心 Agent 工作台 — 10–16 格上下文 / 12 工具 / 属性条 / 新实机截图；
   - 02 Gameplay：每一步，都有代价 — 新工作台运行页 + 代码子 Agent 等待条 + 4 标注 + 12 工具 / 真实等待 / 满意度与 Token / 验尸与撤回；
   - 03 Operations Map（t4）：…
   - 04 图形化动画（t4）：…
   - 05 Wide Hero：标题 + `wb-playing` + 第 7 集 KV Cache 机制帧 + 4 chips + 5 列新卖点。

---

## 8. 未做事项声明

- 未 commit / 未 add / 未 push。
- 未修改 `poster-03-missions.html`、`poster-04-animation.html`。
- 未修改 `posters/assets/**`、`posters/export/**`、`posters/README.md`、`posters/render.mjs`。
- 未修改任何产品源码、测试、配置文件；未修改 `.agent-teams/**` 或其他团队状态文件。
- 未运行会写入 `posters/export/**` 的渲染脚本；所有自检产物仅落在 `.superpowers/sdd/poster-refresh/selfcheck-a/**` 与本报告。
