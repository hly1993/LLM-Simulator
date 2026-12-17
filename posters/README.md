# 《Agent 内部 2.0》宣传海报组

为本游戏（`llm-agent-sim` v2.0）制作的一套 5 幅宣传海报。视觉系统直接取自游戏自带的
`src/styles/tokens.css` / `base.css`：深空底、网格、扫描线、琥珀（注意力）/ 青（输出）/
紫（上下文）/ 红（风险）/ 绿（信任）语义色，以及 `AGENT OS 2.0 // NOMINAL` 的状态栏气质。

> 最近一次内容刷新：**2026-12-17**。5 幅海报的主视觉与文案已切换到当前主线界面
> 「聊天中心 Agent 工作台」与重做后的图形化机制动画（7 集基础概念短片 + 应用篇），
> 并据此重新采集截图、重新渲染全部 1x / 2x PNG。原先的旧 HUD、旧上下文容量、旧工具数、
> 旧文字卡动画等口径已全部清除。

## 成品一览（`export/`）

| # | 海报 | 比例 | 成品尺寸 | 主题 |
|---|---|---|---|---|
| 01 | [主视觉 Key Art](export/poster-01-keyart-1200x1800.png) | 2:3 竖版 | 1200×1800 / 2400×3600 | 「你扮演 LLM，真实 LLM 扮演你的用户」；聊天中心 Agent 工作台准备阶段实机 + 4 区解剖 / 属性条 + 4 格卖点（6 个真实任务 / 12 个工具 / 7 集机制短片 + 应用篇 / 10–16 格上下文） |
| 02 | [玩法机制 Gameplay](export/poster-02-gameplay-1200x1800.png) | 2:3 竖版 | 1200×1800 / 2400×3600 | 「每一步，都有代价」；工作台运行实机 + 4 个编号标注 + 代码子 Agent 等待条细节 + 4 格机制（12 个工具含代码子 Agent、真实等待 0.6 / 0.9 / 0.5–3.0 秒、满意度与 Token 结算、验尸 / 撤回 / 徽章）+ 确定性计分声明 |
| 03 | [关卡地图 Operations Map](export/poster-03-missions-1200x1800.png) | 2:3 竖版 | 1200×1800 / 2400×3600 | 「六个真实任务，一条内部管线」；OP-01～OP-06 逐关能力测试标签与概念卡 + 更多模式（专家模式沿用玩家 10–16 格上下文）+ LIVE BOARD 关卡选择实机 |
| 04 | [图形化机制动画](export/poster-04-animation-1200x1800.png) | 2:3 竖版 | 1200×1800 / 2400×3600 | 「七个基础概念，一集一张机制图」；7 集基础概念短片（目标 45–60 秒 / 实际 46–54 秒，5–6 幕机制示意图）+ 应用篇「多模态读图」7 幕；系列主页 + E01 / E03 / E07 三连帧 + 月夜灯塔解码帧 + 7 集账本（9 个播放器） |
| 05 | [宽幅主视觉 Wide Hero](export/poster-05-hero-wide-1920x1080.png) | 16:9 横版 | 1920×1080 / 3840×2160 | 标题 + 工作台运行实机 + 第 7 集 KV Cache 机制帧拼贴 + 4 chips + 5 列卖点，适合 README / 店铺头图 / 分享封面 |

每幅均输出 1x 与 2x 两个版本，文件名末尾即像素尺寸。2x 版可直接用于高清屏、打印或二次裁切。
`export/` 固定只包含上表 10 个 PNG。

## 目录结构

```
posters/
├─ src/
│  ├─ poster.css               # 海报组共享视觉系统（底色、网格、边框、标题、截图窗）
│  ├─ poster-01-keyart.html
│  ├─ poster-02-gameplay.html
│  ├─ poster-03-missions.html
│  ├─ poster-04-animation.html
│  └─ poster-05-hero-wide.html
├─ assets/                     # 海报素材库：41 张最新实机截图 / 机制动画帧（见下文「截图素材」）
├─ export/                     # 渲染成品 PNG（5 幅 × 1x / 2x = 10 个）
├─ render.mjs                  # 无头 Chromium 渲染脚本
└─ README.md
```

## 重新渲染

需要本机有 Chromium / Chrome / Edge；脚本会依次尝试 `CHROME_PATH`、Playwright 缓存的
Chromium 和常见安装路径。

```bash
node posters/render.mjs        # 渲染全部 5 幅（1x + 2x）
node posters/render.mjs 01     # 只渲染文件名含 01 的海报
CHROME_PATH=/path/to/chrome node posters/render.mjs
```

脚本会校验输出 PNG 的实际像素尺寸（读取 PNG 头），尺寸不符会报 `BAD` 并以非零码退出。
2026-12-17 的全量渲染（本机 Playwright 缓存 Chromium）输出 10 行 `OK`、退出码 0：
1200×1800 / 2400×3600 各 4 幅，1920×1080 / 3840×2160 各 1 幅。

## 设计与文案说明

- **字体**：英文展示字 `Bahnschrift`（Windows 自带的 condensed 可变字体）、中文 `Noto Sans SC`
  （缺失时回退 `Microsoft YaHei`）、等宽 `Cascadia Mono` / `Consolas` / `DejaVu Sans Mono`。
  在缺少这些字体的机器上重新渲染时会回退到系统字体，版式不变但字形略有差异。
- **文案依据**：以下均为 2026-12-17 对照源码 / `README.md` 核对的口径，海报只使用其中的核准数字：
  - `README.md`（当前主线界面、动画系列、应用篇与总览页章节）。
  - `src/features/player-profile/profile.ts`：上下文容量 `min(16, 10 + 主线已通关关卡数)`、推理速度 1.0x、智力 0–13；挂载工具每件占 1 格容量。
  - `src/features/player-profile/satisfaction.ts` / `settlement.ts`：满意度 0–100 = 通过 40 + 步数 20 + 响应 15 + 智力 15 + 质量 10；首次合格充值 `round(300 + 2×满意度)`（300–500），Token 跨关结转；失败与练习不结算。
  - `src/engine/constants.ts` / `responseTime.ts`：12 个 JSON 工具（含 `code_subagent`，120 token / 3.0s / 1 步；通关第 2 关后解锁）；真实等待：说话 0.6s、思考 0.9s、工具 0.5–3.0s（代码子 Agent 3.0s）；schema 错误不计步不花 Token。
  - `src/levels/level1-qa.ts` … `level6-knowledge.ts`、`src/levels/concepts.ts`：六关标题、能力标签、概念卡与预计分钟（4–12 分钟）；L1 数据仅作为 L1 示例出现（8 步 / 4 点注意力 / 建议 160 token）。
  - `src/features/animation-series/episodes/index.ts`、`mechanism/episodes/*.ts`、`progress.ts`：7 集基础概念短片，时长 53 / 53 / 53 / 47 / 46 / 52 / 54 秒，幕数 6 / 6 / 6 / 5 / 5 / 6 / 6；逐集解锁（第 1 集默认，第 k 集需通关第 k−1 关）。
  - `src/features/llm-animation/scenario.ts`：应用篇「多模态读图」7 幕、月夜灯塔 / 橘猫窗台预设、默认 108 秒、回答 M 个 token 时总时长 `87 + 1.75 × M` 秒、回答 ≤12 token、本地图片 ≤5 MB 且不上传网络。
  - `standalone/all-animations.html`：全部动画总览页（7 集 + 应用篇 2 预设 = 9 个播放器，`file://` 离线可开）。
  - 设计规格：`docs/superpowers/specs/2026-12-16-agent-workbench-redesign-design.md`、`docs/superpowers/specs/2026-12-16-graphical-animation-redesign-design.md`（界面结构、专家模式、动画系列与应用篇边界）。
- **截图素材**：`assets/` 共 41 张 PNG（全部为当前版本的实机截图（含 4 张 1:1 裁切件）或机制动画画布帧，保持原始比例，无拉伸）：
  - 聊天中心 Agent 工作台 21 张：15 张 1600×1000 整页截图来自 `.superpowers/sdd/agent-workbench/qa/`，另 2 张（`wb-title.png`、`wb-level-select.png`）为 2026-12-17 用当前工作树新采集的 1600×1000 截图，另有 4 张 1:1 裁切件（属性条 / 工具区 / 5 动作页签 / 结算区块，供二次排版，未被最终 5 幅引用）；15 + 2 + 4 = 21 张。
  - 图形化机制动画 13 张：来自 `.superpowers/sdd/graphical-animation-redesign/qa/`——8 张 1600×1000 整页、3 张 `qa/t10/` 修复后的 1570×805 画布帧（E03 与 E07 ×2）、1 张 1024×768 小窗；另有 `anim-series-home.png` 为 2026-12-17 新采集的 1600×1000 系列主页；8 + 3 + 1 + 1 = 13 张。
  - 应用篇 7 张：来自 `.superpowers/sdd/graphical-animation-redesign/qa/`，均为图形化重做后的 1600×1000 帧。
  - 5 幅海报实际引用其中 9 张：01 → `wb-prep-mounted.png`；02 → `wb-playing.png`、`wb-subagent-wait.png`；03 → `wb-level-select.png`；04 → `anim-series-home.png`、`anim-e01-attention.png`、`anim-e03-transformer.png`、`anim-e07-kvcache.png`、`anim-app-decode.png`（其中 `anim-e01`、`anim-app-decode` 按播放器画布取景，E03 / E07 为画布帧等比 cover）；05 → `wb-playing.png`、`anim-e07-kvcache.png`。
  - 本组素材不含开场 boot 屏（该画面仍带产品侧旧口径，不在海报任务内修改）与旧文字卡动画帧；旧版 9 张过期素材已从 `assets/` 删除。完整清单、来源与 SHA-256 校验记录在 `.superpowers/sdd/poster-refresh/assets-manifest.md`。
- **教学示意数字**：04 的账本采用 7 集口径——**7 集 / 46–54 秒（目标 45–60 秒）/ 5–6 幕机制示意图 / 9 个播放器（7 集 + 应用篇 2 预设）**。29 token、12 步解码、KV 210 / 246（6 层 × 41 token）等数字只作为 04 应用篇「月夜灯塔」解码截图的画面内容出现，16 patch 等其余应用篇数字也只属于应用篇教学示意，均不是 7 集概念短片的数据；海报已注明「教学示意，非真实模型参数」。
- **可复现性**：海报纯 HTML/CSS，无外部网络依赖（无外链字体、图片、脚本）；固定画布尺寸 + `overflow: hidden`，
  渲染结果只取决于本机字体与 Chromium 版本。

## 2026-12-17 刷新记录

- **口径**：对照 `README.md`、源码与两份 2026-12-16 设计规格复核后重写 5 幅海报文案，清除过时的上下文容量、工具数、旧 HUD / 旧文字卡动画等说法，统一为当前聊天中心 Agent 工作台（10–16 格上下文、12 个工具含代码子 Agent、6 个能力关卡）与 7 集图形化机制短片 + 应用篇口径。
- **素材**：`assets/` 重新采集 / 替换为 41 张当前版本的截图与机制帧，旧版 9 张素材已删除；来源、尺寸与 SHA-256 见 `.superpowers/sdd/poster-refresh/assets-manifest.md`。
- **重新渲染**：`node posters/render.mjs` 全量覆盖 `export/` 的 10 个 PNG，10 行 `OK`、退出码 0，尺寸校验通过。
- **验收**：旧文案扫描、图片引用、外链 / 脚本、布局溢出（无溢出、无裁字）与逐幅 1x / 2x 目检均通过；详细记录见 `.superpowers/sdd/poster-refresh/qa-report.md`。

## 与游戏代码的关系

海报是独立静态产物，不参与 `npm run build` / `npm test`，也不被 `src/` 引用，
不影响游戏行为与包体。
