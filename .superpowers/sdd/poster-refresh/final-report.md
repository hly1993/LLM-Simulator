# 《Agent 内部 2.0》宣传海报组刷新 · 最终收口报告（t7）

- 任务：`t7`（art-director，attempt 1，`attempt_id=ca310627-0abe-4338-997a-aad44a2055d6`）
- 日期：2026-12-17（Asia/Shanghai）
- 上游：`t1` brief、`t2` 素材、`t3` 01/02/05+CSS、`t4` 03/04、`t5` 渲染/QA/README、`t6` 独立审查（needs_revision：F1/F2，low）、`t8` 修复 README F1/F2、`t9` 复审（最终 verdict=PASS，0 未解决 findings）。
- 结论：**PASS / 收口完成**。5 幅海报（1x/2x 共 10 个 PNG）已全部切换为当前聊天中心 Agent 工作台与图形化机制动画（7 集基础概念短片 + 应用篇）口径；旧 HUD / 8 格 / 11 工具 / 旧文字卡 / 旧标题关卡图等已清零；`review.md` F1/F2 已由 t8 修复并由 t9 独立复审 PASS；t7 复核无需再改海报源码/素材/README，仅新增本报告与 `task-finalize-report.md`。
- 约束声明：**未改产品源码 / 配置 / 受保护文件；未 `git add` / `commit` / `push`**。t7 仅写本报告与 `task-finalize-report.md`，并复跑 `node posters/render.mjs`（10 个输出字节未变，见 §4）。

---

## 1. 最终交付物与改动清单

### 1.1 海报源码与共享样式（t3 / t4）

| 文件 | 负责 | 改动摘要 | 大小 / SHA-256 |
|---|---|---|---|
| `posters/src/poster-01-keyart.html` | t3 | 主视觉改为 `wb-prep-mounted.png` 工作台准备阶段 + 3 个区域解剖 + 4 列图例 + HTML 属性条（上下文 10→16 / 1.0x / 智力 0–13 / Token 500 起 / 满意度 0–100）+ 4 格卖点（06 真实任务 / 12 工具 / 07 集机制短片+应用篇 / 10–16 格） | 9,256 B / `DDDC0D19…C030D` |
| `posters/src/poster-02-gameplay.html` | t3 | 保留「每一步，都有代价」；主图为 `wb-playing.png` 新工作台运行页 + 4 pin；`wb-subagent-wait.png` 等待条放大细节（代码子 Agent 3.0s）；4 标注（10–16 格、每一步有价格/真实等待、说话接地、效果卡）；4 机制格（12 工具含 `code_subagent` 120T/3.0s/1 步、满意度 0–100 与充值 300+2×满意度、验尸/撤回/8 徽章）；保留确定性计分 proof | 11,365 B / `B810DE64…A775B` |
| `posters/src/poster-03-missions.html` | t4 | 保留六关地图 OP-01–06 / 概念卡 / 预计分钟；逐关新增能力测试标签；专家模式改为沿用玩家 10–16 格上下文、禁 LLM 建议与撤回、不写主线/profile；After Action 补首次合格满意度/Token 结算；新增 `wb-level-select.png` LIVE BOARD 小窗 | 17,766 B / `1068D421…5CA62D` |
| `posters/src/poster-04-animation.html` | t4 | 改为「七个基础概念，一集一张机制图」= 7 集基础概念短片（目标 45–60 秒 / 实际 46–54 秒，5–6 幕机制示意图）+ 应用篇多模态读图 7 幕；E01–E07 目录条（53/53/53/47/46/52/54 秒，6/6/6/5/5/6/6 幕）；主图 `anim-series-home.png`；三连帧 `anim-e01-attention.png`（画布裁切）/`anim-e03-transformer.png`/`anim-e07-kvcache.png`；应用篇 `anim-app-decode.png`；账本选 A（7 集 / 46–54 秒 / 5–6 幕 / 9 个播放器），29/16/12/246 仅属应用篇月夜灯塔截图并标注教学示意 | 18,792 B / `B1814444…4964142` |
| `posters/src/poster-05-hero-wide.html` | t3 | 新工作台 `wb-playing.png` + `anim-e07-kvcache.png`（t10）拼贴 + 新 chips + 5 列卖点（06 真实任务 / 10–16 格 / 12 工具 / 07 集机制短片+应用篇 / 无 key 自动回退） | 9,180 B / `0B7DA20F…5E5679` |
| `posters/src/poster.css` | t3 | 仅追加 `.shot-media` / `.zone` / `.zone-tag` / `.anatomy` / `.attrbar`，既有共享类默认值未改（兼容 03/04） | 9,961 B / `F4233328…EC197B` |
| `posters/render.mjs` | 未改 | 保留 5 幅 × 1x/2x 与 PNG 头尺寸校验逻辑 | 3,531 B / `BD51E6F0…DC125BA` |

### 1.2 素材与清单（t2）

- `posters/assets/`：**41 张 PNG**（23,909,247 B），旧版 9 张过期素材（`game.png`、`game-effect.png`、`title.png`、`levels.png`、`debrief.png`、`anim-decode.png`、`anim-vision.png`、`anim-prefill.png`、`anim-output.png`）已全部删除。
- 构成：工作台 21 张（15 张 1600×1000 QA 整页 + 2 张 2026-12-17 新采 `wb-title.png`/`wb-level-select.png` + 4 张 1:1 裁切件 `wb-attr-bar`/`wb-tools-panel`/`wb-actions`/`wb-settlement-block`）；图形化动画 13 张（8 张 1600×1000 QA 整页 + 3 张 `qa/t10` 1570×805 修复后帧 + 1 张 1024×768 小窗 + 1 张新采 `anim-series-home.png`）；应用篇 7 张（QA 1600×1000 帧）。
- 海报实际引用 9 个不同素材（11 处 `<img>`）：01 → `wb-prep-mounted.png`；02 → `wb-playing.png`、`wb-subagent-wait.png`；03 → `wb-level-select.png`；04 → `anim-series-home.png`、`anim-e01-attention.png`、`anim-e03-transformer.png`、`anim-e07-kvcache.png`、`anim-app-decode.png`；05 → `wb-playing.png`、`anim-e07-kvcache.png`。
- 素材来源：`.superpowers/sdd/agent-workbench/qa/`、`.superpowers/sdd/graphical-animation-redesign/qa/`（含 `qa/t10/`）、以及 2026-12-17 用当前工作树新采集的 3 张（跳过含旧字样的 boot 屏）；不包含任何旧 HUD / 旧文字卡 / boot 画面。完整来源、尺寸与 SHA-256 见 `.superpowers/sdd/poster-refresh/assets-manifest.md`。

### 1.3 渲染成品（t5，t7 复跑一致）

`posters/export/` 恰好 10 个 PNG，无额外/临时文件：

| 文件 | 像素 | 字节 | SHA-256 |
|---|---:|---:|---|
| `poster-01-keyart-1200x1800.png` | 1200×1800 | 1,248,472 | `BCCD2C6655C70D15E2031445C6A9DE6ABBC09F04B6467ED6D11425EB94E000A5` |
| `poster-01-keyart-2400x3600.png` | 2400×3600 | 3,637,171 | `E4888EEAFBA217D1B39EAF7886389F258C26AC0A7808D5D8EE285E7A314A88ED` |
| `poster-02-gameplay-1200x1800.png` | 1200×1800 | 1,235,880 | `35361B6839D506CDACC3DFCED555A245AA6CE0975188FD86F856F9FB071590E2` |
| `poster-02-gameplay-2400x3600.png` | 2400×3600 | 3,607,759 | `DC51CEF7F47807191DDF0BF3DFB8D763853B7E5E058812C7EEEB06F6D7064E6F` |
| `poster-03-missions-1200x1800.png` | 1200×1800 | 1,178,661 | `0A27F044B1A2D5C488B77E66EAA31C5D416C38364B239BDA9B6776CC935CE830` |
| `poster-03-missions-2400x3600.png` | 2400×3600 | 3,634,604 | `D7FEE044C1D08456ADC90665D2FA61CF5419CB7984A6B45DC5C8FAEF0F38B1CA` |
| `poster-04-animation-1200x1800.png` | 1200×1800 | 1,194,961 | `1B51985CFBB90FB7EAD6CF6E39FF7F4ACB9C8126AFE00B7442787D9A3E6E701B` |
| `poster-04-animation-2400x3600.png` | 2400×3600 | 3,468,204 | `A48B5C3C5FD9BF6BE60D8C68C9B4B8E8615391B9CC135BEE04A03CED22973EAE` |
| `poster-05-hero-wide-1920x1080.png` | 1920×1080 | 1,192,158 | `AF671337E9EAD08FBAA3D2679AD5C5A967D005506A5CE4048D4A5375DFF96925` |
| `poster-05-hero-wide-3840x2160.png` | 3840×2160 | 3,618,944 | `FA7DD4835D8B50B9125485A0D1A6691DA23DEA591507B6FD6F9911DA66FB44E3` |

以上 10 个 SHA-256 与 `.superpowers/sdd/poster-refresh/qa-report.md` 记录的 t5 成品完全一致；t7 复跑 `node posters/render.mjs` 后仍逐字节一致（仅 mtime 更新），确认渲染确定性。

### 1.4 文档与报告（t5 / t8 / t6 / t9 / t7）

- `posters/README.md`（t5 重写，t8 修正 73–74 行，92 行，10,118 B，SHA-256 `84322602147541C5901BA6CFC6D3188EDB268C740CC720B39BD6EF6D03CD3451`）：5 幅主题表、41 张素材来源与构成、文案依据、04 账本 A 与应用篇教学示意口径、重新渲染、2026-12-17 刷新记录、5 个成品链接有效。
- `.superpowers/sdd/poster-refresh/brief.md`（t1）、`assets-manifest.md`（t2）、`task-design-a-report.md` + `task-design-b-report.md`（t3/t4）、`qa-report.md` + `task-qa-report.md`（t5）、`review.md`（t6 + t9 §12 复审）、`task-readme-fix-report.md`（t8）、`final-report.md` + `task-finalize-report.md`（t7，本文件）。
- 自检临时图保留在 `.superpowers/sdd/poster-refresh/selfcheck-a/**`、`selfcheck-b/**`（本地忽略目录，不属于海报交付物）；无其它临时文件残留。

---

## 2. 最终事实口径（已核对并落海报）

- **工作台**：聊天中心 Agent 工作台，三栏 + 底部属性区；5 个动作页签（聚焦观察 / 思考 / 说话 / 调用工具 / 记忆整理）；效果卡 Before → After；准备阶段挂载工具。
- **上下文**：`min(16, 10 + 主线已通关关卡数)`；初始 10、上限 16；每件挂载工具占 1 格、固定不可淘汰；`动态证据容量 = 容量 − 挂载数`。
- **玩家属性**：推理速度固定 1.0x；智力 0–13（7 集已看 + 6 张概念卡；应用篇不计）；初始 Token 钱包 500。
- **工具**：12 个 JSON 工具（含 `code_subagent`：120 token / 3.0s / 1 步；通关第 2 关解锁；L3/L5/沙盒代码；不改世界、不自动通关）。
- **真实等待**：说话 0.6s、思考 0.9s、工具 0.5–3.0s（代码子 Agent 3.0s）；schema 错误不计步不花 Token；运行时失败照常计步/扣费。
- **结算**：满意度 0–100 = 通过 40 + 步数 20 + 响应 15 + 智力 15 + 质量 10；首次合格充值 `round(300 + 2×满意度)`（300–500）；Token 跨关结转；失败/练习不结算。
- **六关**：值班问答（幻觉抑制/接地）、把纪要变成发布说明（指令遵循/引用保真/上下文管理）、把红变绿（工具调用/迭代验证）、客户只说了一半（澄清/隐藏约束）、上线前半小时（综合交付/指令遵循/抗注入）、知识库（检索/RAG/版本判断）；预计 4–12 分钟；沙盒需第 3 关 1 星。
- **专家模式**：沿用玩家上下文容量（10–16 格，不再压到 6 格）、禁 LLM 建议与撤回、不写进度/最佳成绩/Token 钱包。
- **动画**：7 集基础概念短片，53/53/53/47/46/52/54 秒、6/6/6/5/5/6/6 幕（目标 45–60 秒 / 实际 46–54 秒，5–6 幕机制示意图）；逐集解锁（第 1 集默认，第 k 集需通关第 k−1 关）；应用篇「多模态读图」7 幕、月夜灯塔/橘猫窗台、默认 108 秒、`87 + 1.75×M` 秒、提问 ≤14 字、回答 ≤24 字且 ≤12 token、本地图片 ≤5MB 不上传、不计入 7 集进度与智力；全部动画总览页 `standalone/all-animations.html` = 9 个播放器、离线可开。
- **确定性与离线**：真实 LLM 只负责措辞/建议、不参与计分；无 key / 断网 / 超时 / 限流回退，关卡、计分、星级、复盘一致。

---

## 3. Review findings 处置

| ID | 来源 | 级别 | 问题 | 处置 | 状态 |
|---|---|---|---|---|---|
| F1 | review.md §8（t6） | low | `posters/README.md:73` 工作台素材来源计数归属错误（17 张 QA 整页 vs 实际 15 张 QA + 2 张新采 + 4 张裁切） | t8 仅改 README:73：改为「15 张 1600×1000 QA 整页 + 2 张新采（wb-title、wb-level-select）+ 4 张 1:1 裁切件 = 21 张」；t9 独立复核实际文件与 `assets-manifest.md` 计数一致 | **已解决**（t9 §12.1 验证） |
| F2 | review.md §8（t6） | low | `posters/README.md:74` 动画素材来源计数归属错误（9 张 QA 整页 vs 实际 8 张 QA + 3 张 t10 + 1 张 1024×768 + 1 张新采） | t8 仅改 README:74：改为「8 张 1600×1000 整页 + 3 张 `qa/t10` 1570×805 + 1 张 1024×768 + 1 张新采 `anim-series-home` = 13 张」；t9 独立复核一致 | **已解决**（t9 §12.1 验证） |
| OBS-1…OBS-9 | review.md §9 | info | 设计取舍/已知限制/产品侧残留（见 §6） | 全部为非阻塞观察；t7 确认保留并在 §6 记录，无需返修 | 接受（不阻断） |

- t6 原 verdict 为 `needs_revision`（仅 F1/F2）；t8 修复后 t9 复审在 `review.md` §12 追加 **最终 verdict=PASS、未解决 findings=0**（§0–§11 保留为 t6 历史）。t7 复核：F1/F2 两行现文本与 t9 记录一致（README 第 73–74 行），README 其余内容未回退（仍 92 行）。
- t7 未发现需要修改 `posters/src/**`、`posters/assets/**`、`posters/render.mjs`、`posters/export/**`（除复跑）或 README 的新问题；因此 t7 未对海报内容做额外改动。

---

## 4. t7 最终验证记录（2026-12-17 复跑）

| 检查 | 命令/方法 | 结果 |
|---|---|---|
| 全量渲染 | `node posters/render.mjs` | **退出码 0；10 行 `OK`，0 行 `BAD`**：01/02/03/04 各 1200×1800 + 2400×3600；05 1920×1080 + 3840×2160 |
| 成品 SHA-256 | `Get-FileHash posters/export/*.png -Algorithm SHA256` | 10/10 与 t5 `qa-report.md` 表逐字节一致（见 §1.3） |
| 成品数量/尺寸 | PNG 头二次读取 + 目录计数 | `export/` 恰好 10 个 PNG；尺寸 1200×1800 ×4、2400×3600 ×4、1920×1080 ×1、3840×2160 ×1；无临时/多余文件 |
| 逐幅目检 | `read_image` 查看 5 个 1x 成品 + t6/t9 审查的 2x 局部证据 | 5 幅均显示最新工作台（准备挂载/运行/关卡选择）与图形化动画（系列主页、E01/E03/E07、应用篇解码）；无旧 HUD/旧文字卡/boot 画面/破图/明显裁字溢出；1x/2x 哈希与已审阅版本一致 |
| 素材 | 目录计数 + 旧文件存在性 + `<img>` 引用 | `assets/` 41 张（wb 21 / anim 13 / app 7）；旧 9 张 0 存在；11 处 `<img>`（9 个不同文件）全部存在；无外链、无脚本（5 处 `<link rel="stylesheet" href="poster.css">` 为本地样式，非外链） |
| 旧口径扫描 | 对 `posters/src/*.html`、`poster.css`、`README.md` 正则扫描 | 真实旧说法命中 **0**；5 处字面命中均为误报：4 处「10–16 格上下文」被 `6 格上下文` 误匹配（poster-02:258、README:16/18/84），1 处 README:67「L1 示例：8 步 / 4 点注意力 / 建议 160 token」为 brief 允许的 L1 示例 |
| README 一致性 | 逐行核对 + 5 个 export 链接存在性 | 92 行；5 个成品链接均存在；素材计数 15+2+4=21、8+3+1+1=13、应用篇 7，合计 41 与 assets 一致；旧口径扫描 0 命中；t6/t9 审查的其余 README 项均通过 |
| 范围/空白 | `git diff --check`；`git status --short -- posters`；目录清点 | `git diff --check` 退出码 0 无输出；`posters/` 仍为未跟踪 `?? posters/`；`poster.css` / `poster-0*.html` 自 t3/t4 完成后未变（mtime 08:41–08:44；README 08:58）；未改产品代码/配置/受保护文件；无临时文件残留 |

> 说明：工作树中的 `README.md`、`src/**`、`server/**`、`tests/**` 等修改来自并行会话（见 review §10 / OBS-8），不属于海报组改动；海报组只写 `posters/**` 与 `.superpowers/sdd/poster-refresh/**`（后者被 `.gitignore` 忽略）。

---

## 5. 来源与证据索引

- 事实基线：`.superpowers/sdd/poster-refresh/brief.md`；产品 `README.md`、`src/features/player-profile/{profile,satisfaction,settlement}.ts`、`src/engine/{constants,responseTime}.ts`、`src/levels/level*.ts`、`src/levels/concepts.ts`、`src/features/animation-series/**`、`src/features/llm-animation/scenario.ts`、`standalone/all-animations.html`、`docs/superpowers/specs/2026-12-16-agent-workbench-redesign-design.md`、`docs/superpowers/specs/2026-12-16-graphical-animation-redesign-design.md`。
- 素材证据：`agent-workbench/qa/`（25 张，使用 15 张工作台整页）、`graphical-animation-redesign/qa/`（1600×1000 动画/应用篇帧、t10 1570×805 帧、1024×768 小窗）、`posters/assets/` 41 张、`.superpowers/sdd/poster-refresh/assets-manifest.md`。
- 评审证据：`.superpowers/sdd/poster-refresh/review.md`（t6 原始 + §12 t9 复审终判）、`qa-report.md`、`task-qa-report.md`、`task-readme-fix-report.md`、`task-design-a-report.md`、`task-design-b-report.md`。
- 最终成品：`posters/export/` 10 个 PNG（§1.3 哈希）；`posters/README.md`（§1.4 哈希）。

---

## 6. 已知限制与未决项

1. **产品侧残留（非海报范围）**：`src/ui/IntroSequence.tsx`（brief 记为 :194；review 时约 :190，因并行改动行号漂移）的开场 boot 屏仍含 `CHECKSUM OK · CORE 2.0.0 · 8-SLOT CONTEXT`。海报组未修改产品代码；`posters/assets/` 不含该画面，5 幅海报均不出现；建议产品侧另行跟进。
2. **2x 上采样（OBS-5）**：2x 成品由 1600×1000 / 1570×805 源图放大显示（约 2.68× / 2.45×），文字与机制图仍可读；如需 2x 原生锐利需另采 2x 源图，不阻断本次交付。
3. **设计取舍（OBS-1…OBS-4、OBS-6）**：01 属性条为 HTML 重建（展示通用口径 10→16 / 0–13 / 500 起 / 0–100，截图原局数字为 6/10、2/13）；02 pin 压住少量 UI 边缘、等待条为等比放大细节带；04 采用窗口式裁切（系列主页取顶部、三连帧/应用篇按窗取景）；05 沿用 KV Cache 窗口叠放遮挡主图右下；04 shot-bar「推理动画」为入口按钮名。以上均经 t6/t9 审查为非阻塞，文字/关键信息完整。
4. **新采集时点（OBS-8）**：`wb-title.png`、`wb-level-select.png`、`anim-series-home.png` 于 2026-12-17 08:35 用当前工作树采集；随后并行会话对产品做了懒加载/重置确认弹窗等改动（08:38–08:44）。逐项核对（t6）被引用的工作台/系列/动画画面无可见漂移；`wb-title.png` 未被海报引用（`wb-level-select.png` 用于 03 小窗、`anim-series-home.png` 用于 04 主图）。
5. **本地证据路径（OBS-9）**：`posters/README.md` 引用的 `.superpowers/sdd/poster-refresh/assets-manifest.md`、`qa-report.md` 位于本地工作树（未跟踪、`.gitignore` 忽略）；与既有约定一致，5 个成品链接均有效。
6. **审查覆盖限制（OBS-5 / t6 §10）**：未逐张目检 41 张素材中的全部未引用素材（全部 41 个做过清单/哈希核对，9 个引用素材与关键新采素材逐张目检）；t7 未重跑 t5 的完整 CDP 元素级布局脚本（t5 已测、t6/t9 复查记录一致，t7 复跑渲染 + 1x 全图目检确认）。
7. **未决事项**：无。review 最终 verdict=PASS，未解决 findings=0；OBS 均为非阻塞已知限制。

---

## 7. 未 commit 声明

- 海报组（t1–t9）**未执行 `git add`、`git commit`、`git push`**。
- `posters/` 目录在 git 中仍为未跟踪（`?? posters/`）；`.superpowers/sdd/poster-refresh/**` 报告位于被 `.gitignore` 忽略的本地目录。
- 未改产品源码、测试、配置、受保护文件（工作树中产品/测试改动来自并行会话，见 §4 说明与 review §10）。
- 最终状态：5 幅海报源码 + 共享 CSS + 41 张最新素材 + 10 个 export PNG + 更新后的 `posters/README.md` + 全套报告（brief / assets-manifest / 设计报告 / QA / review / readme-fix / final-report / task-finalize-report）。
