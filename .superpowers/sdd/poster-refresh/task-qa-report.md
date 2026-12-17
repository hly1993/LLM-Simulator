# t5 完成报告 — 渲染全部海报、尺寸 / 视觉验收并更新 posters/README

- 任务：t5（qa-verifier，attempt 1，attempt_id `4348c95c-1e7f-4347-8d94-d27956b3ccde`）
- 日期：2026-12-17（Asia/Shanghai）
- 结论：**PASS**（无阻塞发现；未 commit / push）
- 详细 QA 记录：`.superpowers/sdd/poster-refresh/qa-report.md`（本文件为任务收口摘要）

## 1. 改动 / 产物（changed paths）

- `posters/export/`：10 个 PNG 已由 `node posters/render.mjs` 全量重渲染覆盖（5 幅 × 1x / 2x），目录内恰好 10 个 PNG，无临时 / 旧文件。
- `posters/README.md`：重写主题表（5 幅）、素材来源与 41 张素材构成、文案依据（新增 profile / satisfaction / settlement / responseTime / level* / concepts / animation-series / scenario / 设计规格）、7 集账本教学示意数字口径、重新渲染说明，并新增「2026-12-17 刷新记录」。
- `.superpowers/sdd/poster-refresh/qa-report.md`：完整 QA 证据（渲染、哈希、扫描、布局测量、逐幅目检、观察项）。
- `.superpowers/sdd/poster-refresh/task-qa-report.md`：本文件。
- 未修改 `posters/src/**`、`posters/assets/**`、`posters/render.mjs`、产品代码 / 测试 / 配置；未改团队状态；未 `git add/commit/push`。

## 2. 验收结果（逐条）

| # | 验收项 | 结果 | 证据 |
|---|---|---|---|
| 1 | 跑 `node posters/render.mjs` 渲染 5 幅 1x/2x，无 BAD / 尺寸不符 / 破图 / 外链 | passed | 退出码 0，10 行 `OK`（1200×1800 / 2400×3600 ×4，1920×1080 / 3840×2160 ×1）；PNG 签名 + IHDR 二次校验 10/10；HTML/CSS 无 `http(s)://`、`<script>`、`@import`、`url()` 外链 |
| 2 | 检查 export 完整性（10 个 PNG）与旧文件清理 / 替换风险 | passed | `export/` 计数 10、无非 PNG、无缺失；旧 10 个同名文件均已于 08:47 覆盖；`assets/` 41 张、旧 9 张 0 存在 |
| 3 | 逐幅目检 1x PNG（并对照 2x）确认最新工作台 / 图形化动画可见、可读、无裁切 / 溢出 | passed | `read_image` 查看全部 10 个 PNG：01 工作台准备实机 + 4 区；02 运行实机 + 3.0s 等待带；03 六关能力标签 + 新关卡选择小窗；04 7 集系列主页 + E01/E03/E07 + 应用篇解码 + 7 集账本；05 工作台 + KV Cache 叠放；2x 与 1x 一致，无破图 / 无裁字 / 无旧画面 |
| 4 | 扫描 posters/src、assets 引用与 README 旧说法并区分合理新说法 | passed | 可见文本 + CSS + README 扫描：必删模式真实命中 0（`wb-title.png` 子串误报 1 处人工排除；`360` 仅为尺寸 `2400×3600`）；`7 幕` 仅应用篇、`45–60` 均配 `46–54`、`8 步` 仅 L1、`100%` 仅「计分 100% 确定性」；11 处 `<img>` 全部存在、9 个不同素材均为当前版本 |
| 5 | 更新 posters/README.md（5 幅主题、素材来源、生成时间 / 口径、重新渲染说明） | passed | README 5 行主题与 HTML 实际一致；素材来源 / 尺寸 / 新采 3 张 / 旧 9 张删除与 `assets-manifest.md` 一致；教学示意数字与 04 账本 A 一致（29/16/12/246 仅应用篇·月夜灯塔）；重新渲染命令与 10 OK 结果准确；本地链接 5/5 `EXISTS` |
| 6 | 写 `qa-report.md` 与 `task-qa-report.md` | passed | 两份报告已落盘 |
| 7 | 只改 `posters/export/**`、`posters/README.md` 与 QA 报告；不改 HTML/CSS/产品代码；不 commit | passed | `git status --short -- posters` 仅 `?? posters/`；t5 期间 `posters/` 下仅有 export 10 个 PNG 被写入（08:47），随后仅 README；无 git 写操作 |

## 3. 命令 / 验证记录

| 命令 / 方法 | 状态 | 证据 |
|---|---|---|
| `node posters/render.mjs` | passed | exit 0；10 行 `OK`，无 `BAD`/`FAILED`；Chromium 1243（Playwright 缓存），`file://` 渲染 |
| 导出目录校验（Node 临时脚本：PNG 签名 + IHDR + 字节 + 期望文件名） | passed | `count=10 extraNonPng=0 ok=10 missingExpected=`，全部非零 |
| 旧文案扫描（Node 临时脚本：可见文本 + 原始 HTML/CSS + README） | passed | 5 HTML + CSS + README `must-fix hits: 0`（人工排除 `wb-title.png` 误报）；限定词复核全部合格 |
| 布局 CDP 探测（Chromium headless + DevTools Protocol，1x 视口） | passed | 5 幅 `docScroll == 视口`、`.poster == 画布`、`fonts=loaded`、图片全 `complete`；`clippedText=[]`；仅 3 处预期裁切 img（02 等待带 / 04 crop-e01 / 04 app-crop），父容器 `overflow:hidden`，无文档溢出 |
| README 链接检查 | passed | 5 个 `export/*.png` 链接全部 `EXISTS` |
| `read_image` 目检 10 个 PNG | passed | 1x/2x 逐幅确认（详见 `qa-report.md` §5） |

## 4. 关键数据（export 最终产物）

| 文件 | 尺寸 | 字节 | SHA-256（前 16） |
|---|---|---:|---|
| `poster-01-keyart-1200x1800.png` | 1200×1800 | 1,248,472 | `BCCD2C6655C70D15` |
| `poster-01-keyart-2400x3600.png` | 2400×3600 | 3,637,171 | `E4888EEAFBA217D1` |
| `poster-02-gameplay-1200x1800.png` | 1200×1800 | 1,235,880 | `35361B6839D506CD` |
| `poster-02-gameplay-2400x3600.png` | 2400×3600 | 3,607,759 | `DC51CEF7F4780719` |
| `poster-03-missions-1200x1800.png` | 1200×1800 | 1,178,661 | `0A27F044B1A2D5C4` |
| `poster-03-missions-2400x3600.png` | 2400×3600 | 3,634,604 | `D7FEE044C1D08456` |
| `poster-04-animation-1200x1800.png` | 1200×1800 | 1,194,961 | `1B51985CFBB90FB7` |
| `poster-04-animation-2400x3600.png` | 2400×3600 | 3,468,204 | `A48B5C3C5FD9BF6B` |
| `poster-05-hero-wide-1920x1080.png` | 1920×1080 | 1,192,158 | `AF671337E9EAD08F` |
| `poster-05-hero-wide-3840x2160.png` | 3840×2160 | 3,618,944 | `FA7DD4835D8B50B9` |

- 03 / 04 四个文件的 SHA-256 与 t4 自检逐字节一致；01 / 02 / 05 的 1x 字节数与 t3 自检一致，2x 因 Edge vs Chromium 有轻微字节差（内容一致）。
- 完整 SHA-256 见 `qa-report.md` §1。

## 5. 观察项（非阻塞，均无需 t7 返修）

1. 01 的 zone tag 压住面板标题左端一小段；属性条为 HTML 重建的通用口径（brief 允许，已标「属性区」）。
2. 02 的 pin 叠压少量 UI 边缘；等待带为等待条等比放大细节（shot-bar 已注明）。
3. 04 主图 / 三连帧 / 应用篇解码图为窗口式等比裁切（cover / 定位裁切），关键信息与数值完整，其余信息由 HTML 目录条、账本与文案承载。
4. 05 机制窗口叠放遮住主截图右下部分（16:9 原有构图语言）。
5. 2x 相对 1600×1000 / 1570×805 源素材属轻度上采样；1x 清晰，2x 可读。
6. 03 LIVE BOARD 与 04 实机小字在 1x 为示意性可辨、2x 清晰；关键信息另有 HTML 承载。
7. 产品 `IntroSequence.tsx:194` 的旧 boot 屏字样不在海报任务范围；素材采集已跳过，海报未使用任何含该字样的画面。
8. README 中 `.superpowers/...` 为本地证据路径（git 忽略），Markdown 链接只指向 `export/` 下实际存在的 5 个 PNG。

## 6. 对下游（t6 审查 / t7 收口）的说明

- t6 可直接复跑：`node posters/render.mjs`（应 10 行 `OK`，exit 0）；复扫 `posters/src/*.html`、`posters/README.md`（注意 `wb-title.png` 的子串误报与尺寸 `2400×3600` 的 `360` 误报）；核对 `assets/` 41 张、旧 9 张不存在；README 教学示意数字按「04 账本 A + 应用篇·月夜灯塔截图内 29 token / 步 7/12 / KV 210/246」口径。
- t5 未发现需要修改 HTML / CSS / 素材 / 脚本的问题；如 t6 认为 04 的窗口裁切或 01 的 zone tag 需要调整，属 t7 可选优化，不影响本次验收通过。
- **未 commit / push**；`posters/` 仍为未跟踪目录；`.superpowers/` 为 git 忽略的本地证据。
