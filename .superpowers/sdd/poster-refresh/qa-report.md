# 海报组刷新 · t5 QA 验收报告（渲染 / 尺寸 / 视觉 / 文案 / README）

- 执行：qa-verifier（t5，attempt 1，attempt_id `4348c95c-1e7f-4347-8d94-d27956b3ccde`）
- 日期：2026-12-17（Asia/Shanghai）
- 范围：`posters/export/**`（通过 `node posters/render.mjs` 生成）、`posters/README.md`、`.superpowers/sdd/poster-refresh/qa-report.md`、`task-qa-report.md`
- 只读：`posters/src/**`、`posters/assets/**`、`posters/render.mjs`、产品代码 / 测试 / 配置
- 结论：**PASS**。10 个 PNG 全部重渲染成功且尺寸 / PNG 头正确；旧文案清零（0 个真实命中）；9 张被引用素材均存在且可读；5 幅 1x/2x 逐幅目检通过（无破图、无溢出、无裁字、无旧 HUD / 旧文字卡 / boot 画面）；README 已更新且与源码/素材/成品一致；无阻塞性发现。未 commit / push。

---

## 1. 渲染验收（`node posters/render.mjs`）

- 执行命令：`node posters/render.mjs`（工作目录 `D:\LLM模拟器`；未设 `CHROME_PATH`，脚本按候选顺序选到 `%LOCALAPPDATA%\ms-playwright\chromium-1243\chrome-win64\chrome.exe`；`file://` 直接打开 `posters/src/*.html`）。
- 退出码：**0**；输出 10 行 `OK`，无 `BAD`、无 `FAILED`。渲染时间 2026-12-17 08:47:02–08:47:23。
- 原始输出：

```
OK  poster-01-keyart-1200x1800.png  1200x1800
OK  poster-01-keyart-2400x3600.png  2400x3600
OK  poster-02-gameplay-1200x1800.png  1200x1800
OK  poster-02-gameplay-2400x3600.png  2400x3600
OK  poster-03-missions-1200x1800.png  1200x1800
OK  poster-03-missions-2400x3600.png  2400x3600
OK  poster-04-animation-1200x1800.png  1200x1800
OK  poster-04-animation-2400x3600.png  2400x3600
OK  poster-05-hero-wide-1920x1080.png  1920x1080
OK  poster-05-hero-wide-3840x2160.png  3840x2160
```

- 独立二次校验（PNG 签名 `89 50 4E 47 0D 0A 1A 0A` + IHDR 宽高 + 非零字节）：10/10 `OK`，无缺失、无多余非 PNG 文件。

| 文件 | 尺寸 | 字节 | 修改时间 | SHA-256 |
|---|---|---:|---|---|
| `poster-01-keyart-1200x1800.png` | 1200×1800 | 1,248,472 | 08:47:02 | `BCCD2C6655C70D15E2031445C6A9DE6ABBC09F04B6467ED6D11425EB94E000A5` |
| `poster-01-keyart-2400x3600.png` | 2400×3600 | 3,637,171 | 08:47:05 | `E4888EEAFBA217D1B39EAF7886389F258C26AC0A7808D5D8EE285E7A314A88ED` |
| `poster-02-gameplay-1200x1800.png` | 1200×1800 | 1,235,880 | 08:47:07 | `35361B6839D506CDACC3DFCED555A245AA6CE0975188FD86F856F9FB071590E2` |
| `poster-02-gameplay-2400x3600.png` | 2400×3600 | 3,607,759 | 08:47:10 | `DC51CEF7F47807191DDF0BF3DFB8D763853B7E5E058812C7EEEB06F6D7064E6F` |
| `poster-03-missions-1200x1800.png` | 1200×1800 | 1,178,661 | 08:47:11 | `0A27F044B1A2D5C488B77E66EAA31C5D416C38364B239BDA9B6776CC935CE830` |
| `poster-03-missions-2400x3600.png` | 2400×3600 | 3,634,604 | 08:47:14 | `D7FEE044C1D08456ADC90665D2FA61CF5419CB7984A6B45DC5C8FAEF0F38B1CA` |
| `poster-04-animation-1200x1800.png` | 1200×1800 | 1,194,961 | 08:47:16 | `1B51985CFBB90FB7EAD6CF6E39FF7F4ACB9C8126AFE00B7442787D9A3E6E701B` |
| `poster-04-animation-2400x3600.png` | 2400×3600 | 3,468,204 | 08:47:19 | `A48B5C3C5FD9BF6BE60D8C68C9B4B8E8615391B9CC135BEE04A03CED22973EAE` |
| `poster-05-hero-wide-1920x1080.png` | 1920×1080 | 1,192,158 | 08:47:20 | `AF671337E9EAD08FBAA3D2679AD5C5A967D005506A5CE4048D4A5375DFF96925` |
| `poster-05-hero-wide-3840x2160.png` | 3840×2160 | 3,618,944 | 08:47:23 | `FA7DD4835D8B50B9125485A0D1A6691DA23DEA591507B6FD6F9911DA66FB44E3` |

- 与 t3 / t4 自检对照：03 / 04 的 1x、2x 四个文件 SHA-256 与 t4 自检（`selfcheck-b/`，Chromium）逐字节一致；01 / 02 / 05 的 1x 字节数与 t3 自检（`selfcheck-a/`，Edge）一致，2x 因浏览器不同有约 0.1%–0.3% 的字节差，内容与版式一致（见 §5 目检）。
- 旧产物替换：`posters/export/` 原有 10 个旧 PNG 已被同名覆盖；目录内恰好 10 个 PNG、无临时 / 旧 / 非 PNG 文件。

## 2. 产物、素材与引用完整性

- `posters/export/`：10 个 PNG，无多余文件，全部非零。
- `posters/assets/`：41 个 PNG、无子目录 / 非 PNG；旧 9 张（`game.png`、`game-effect.png`、`title.png`、`levels.png`、`debrief.png`、`anim-decode.png`、`anim-vision.png`、`anim-prefill.png`、`anim-output.png`）均不存在；与 `assets-manifest.md` 一致。
- HTML 引用（`<img src>` / CSS `url()`）：全部指向 `posters/assets/` 下存在的文件；无 `data:`、无 `http(s)://`、无外链字体、无 `<script>`、无 `@import`、无 `<iframe>/<object>/<embed>`（`poster.css` 同样无 `url()` / 外链）。

| 海报 | `<img>` 引用 | 源尺寸 | 存在 | 备注 |
|---|---|---:|---|---|
| 01 | `../assets/wb-prep-mounted.png` | 1600×1000 | 是 | 准备阶段（2 件已挂载） |
| 02 | `../assets/wb-playing.png` | 1600×1000 | 是 | OP-01 运行中 |
| 02 | `../assets/wb-subagent-wait.png` | 1600×1000 | 是 | 仅取等待条放大带 |
| 03 | `../assets/wb-level-select.png` | 1600×1000 | 是 | t2 新采集关卡选择实机 |
| 04 | `../assets/anim-series-home.png` | 1600×1000 | 是 | t2 新采集系列主页 |
| 04 | `../assets/anim-e01-attention.png` | 1600×1000 | 是 | E01 第 3 幕（CSS 画布取景） |
| 04 | `../assets/anim-e03-transformer.png` | 1570×805 | 是 | t10 修复帧（t2 manifest §4） |
| 04 | `../assets/anim-e07-kvcache.png` | 1570×805 | 是 | t10 修复帧 |
| 04 | `../assets/anim-app-decode.png` | 1600×1000 | 是 | 应用篇·月夜灯塔第 6 幕（图形化后） |
| 05 | `../assets/wb-playing.png` | 1600×1000 | 是 | 主窗口 |
| 05 | `../assets/anim-e07-kvcache.png` | 1570×805 | 是 | 叠放机制窗口 |

- 共 11 处 `<img>`、9 个不同素材（01/02/05 复用 `wb-playing`、`anim-e07-kvcache`）；均为 2.0 当前版本素材，无旧 HUD / 旧文字卡 / boot 画面。
- 未引用禁用路径（agent-workbench `01/02/20/21`、修复前 `ep03/ep07`、`series-reduced`、旧 9 张素材）。
- README 本地链接 5 个（`export/*.png`）全部 `EXISTS`；README 其余 `.superpowers/...` 均为行内代码路径（本地证据，非 Markdown 链接）。

## 3. 旧说法 / 旧素材清零扫描

方法：对 5 个 HTML 去 `<style>` / 标签后取**可见文本**（另对原始 HTML/CSS 扫描外链、`<script>`、`@import`、旧文件名），对 `poster.css` 原始文本与 `posters/README.md` 全文扫描；正则包含长破折号 / 数字边界，避免 `10–16`、`2400×3600` 之类误报。

- 必删模式：`8-SLOT`、`EIGHT SLOTS`、`8 格`（排除 `10–16` 等前缀）、`6 / 8`、`4/8`、`5/8`、`11 个`、`11 TOOLS`、`360 token`、`8 步预算`、`仅 6 格`、`6 格上下文`（排除 `10–16 格上下文`）、`30 秒`、`4 幕`、`四幕`、`引入/拆解/对比/总结`、`七幕看完一次推理`、`7 幕推理`、`多模态推理动画`、`MULTIMODAL INFERENCE`、`ONE INFERENCE`、`1280×900`、`效果窗`、`CONTEXT_CAPACITY`、旧图片名、`http(s)://`、`<script>`、`@import`。
- **结果：5 个 HTML + `poster.css` + `README.md` 真实命中 0**。
- 误报说明（人工确认非旧说法）：
  - README 中 `wb-title.png` 会被简单子串正则 `title.png` 命中，实为 t2 新采集的合法素材名。
  - `360` 仅出现在成品尺寸 `2400×3600`，不出现 `360 token`。
  - `6 格上下文` 仅作为 `10–16 格上下文` 的子串出现；`8 格` 同理排除 `18 格` 等。
- 需限定词复核（全部合格）：
  - `7 幕` / `七幕`：仅出现在**应用篇**语境（01「应用篇 7 幕读图」；04 head-side「+ 应用篇 7 幕」、lede、shot-bar、应用篇小节；05「应用篇 · 多模态读图 7 幕动态」；README 两处均带「应用篇」）。
  - `45–60`：每处均与「实际 46–54 秒 / 46–54 秒」同时出现并标明「目标」（01 / 04 / 05 / README；04 head-side 写作 `46–54 秒（目标 45–60 秒）`）。
  - `8 步` / `4 点注意力`：仅 02 head-side 的 `L1：8 步 · 4 点注意力 · 建议 160 token` 与 README 的 L1 说明；未写成全局。
  - `100%`：仅 05 tag「计分 100% 确定性」（brief §3.5 允许保留）。
  - `效果卡` 为唯一术语（`效果窗` 0 处）；`8 个习惯徽章` 等现行数字合格。
  - `360`：无 token 语境；`29 / 16 / 12 / 246` 在 04 可见文案中不作为账本出现（账本选 A），仅应用篇解码截图画面含 29 token / 步 7/12 / KV 210/246，已标「教学示意」。
- README 更新前存在的旧点（`8 格上下文窗口 + 效果窗`、`多模态推理动画 / 七幕看完一次推理`、`1280×900`、旧素材来源等）均已重写清除；更新后复扫 0 命中（仅 `wb-title.png` 正则误报）。

## 4. 布局与资源加载测量（CDP）

方法：本机 Playwright 缓存 Chromium 1243 headless + CDP（`Emulation.setDeviceMetricsOverride` 1x 视口，`file://` 打开每个 HTML，等待加载后读取 `document.scrollingElement`、`.poster`、所有后代元素矩形 / `scrollWidth` / 图片 `naturalWidth`、`document.fonts.status`）。临时脚本与浏览器 profile 已清理。

| 海报 | 视口 | 文档滚动尺寸 | `.poster` | 字体 | 图片（complete / natural） | 越出 `.poster` 的元素 | 裁字（scroll > client 且非 visible） |
|---|---|---|---|---|---|---|---|
| 01 | 1200×1800 | 1200×1800 | 1200×1800 @ (0,0) | loaded | 1/1 完成（1600×1000） | 无 | 0 |
| 02 | 1200×1800 | 1200×1800 | 1200×1800 @ (0,0) | loaded | 2/2 完成（1600×1000） | 1：等待带 `<img>`（父 `.wait-band` `overflow:hidden` 裁切，预期） | 0 |
| 03 | 1200×1800 | 1200×1800 | 1200×1800 @ (0,0) | loaded | 1/1 完成（1600×1000） | 无 | 0 |
| 04 | 1200×1800 | 1200×1800 | 1200×1800 @ (0,0) | loaded | 5/5 完成（1600×1000 ×3、1570×805 ×2） | 2：`crop-e01`（父 `.tshot` 裁切）、应用篇解码图（父 `.app-crop` 裁切），均预期 | 0 |
| 05 | 1920×1080 | 1920×1080 | 1920×1080 @ (0,0) | loaded | 2/2 完成（1600×1000、1570×805） | 无 | 0 |

- 5 幅均无横向/纵向文档溢出；`.poster` 严格等于画布尺寸；无文本被容器裁切；所有图片加载完整（`naturalWidth>0`、`complete=true`），渲染比例与源比例一致或为等比 cover 取景（无拉伸）。
- 可见文本关键标志（`innerText` 检测）：5 幅均 `has8Slot=false`、`has8ge=false`、`has11ge=false`、`has360token=false`、`hasOldAnim=false`；01/03/05 含 `10–16`、`12 工具`、`6 个真实任务`；04 含 `7 集`、`应用篇`；文本长度 990 / 1310 / 1513 / 1833 / 987 字符。
- 2x：`render.mjs` 已按 PNG 头校验为 2400×3600 ×4、3840×2160；CDP 仅测 1x 布局（2x 为同一 CSS 布局按 `device-scale-factor=2` 光栅化，目检一致，见 §5）。

## 5. 逐幅目检（`read_image`：1x 全图 + 2x 全图）

逐幅查看 `posters/export/` 下 10 个 PNG（1x 原尺寸、2x 由工具归一化预览）。结论：均无破图、无旧 HUD / 旧上下文窗口 / 旧文字卡 / boot 画面、无文字重叠或版外溢出；1x 与 2x 视觉一致。

- **01 Key Art**：标题 `AGENT INTERNALS 2.0`、《Agent 内部 2.0》、hook「你扮演 LLM。真实 LLM 扮演你的用户。」清晰；lede 写明 10–16 格 / 挂载占格 / 效果卡 / 满意度·Token 结算；主图为 `wb-prep-mounted` 聊天中心工作台准备阶段（3 栏 + 5 动作 + 12 工具 + 底部属性条可见），叠加 01/02/03 描边分区，其下为 HTML 重建属性条（上下文 10→16、1.0x、智力 0–13、Token 500 起、满意度 0–100）与 4 区解剖图例；4 格卖点（06 / 12 / 07 集 / 10–16）与 CTA / foot 完整。无溢出、无裁字。
- **02 Gameplay**：H1「每一步，都有代价。」、head-side「12 TOOLS · 含代码子 Agent / 起始 Token 500 · 上下文 10→16 / 速度 1.0x · 智力 0–13 / L1：8 步 · 4 点注意力 · 建议 160 token」；主图 `wb-playing`（运行中，4 个编号 pin 按新图比例定位）；下方 `WAIT STATE` 等待带放大显示「响应中 · 调用工具 · 代码子 Agent · 预计 3.0 秒」；4 条标注（10–16 格上下文 / 每一步都有价格含 0.6s·0.9s·0.5–3.0s / 说话要接地 / 效果卡 Before→After）；4 格机制（12 个工具含代码子 Agent、`code_subagent` 120 token/3.0s/1 步、满意度构成与充值 300+2×满意度、验尸/撤回/8 徽章）；DETERMINISTIC SCORING proof 与 foot 完整。无溢出、无裁字。
- **03 Operations Map**：「六个真实任务，一条内部管线。」；OP-01～OP-06 六行含标题/副标题/逐关能力测试标签/概念卡/预计分钟（4–5、5–6、7–8、6–8、9–12、5–7）；L3 注 `L2 通关解锁 code_subagent · 120T · 3.0s`，L6 注 RAG 三工具；更多模式 4 格（专家模式已改为「沿用玩家上下文 10–16 格；禁用 LLM 建议与撤回；不写进度/最佳成绩/Token 钱包」）；LIVE BOARD 小窗为 t2 新采 `wb-level-select`（6 关 + 无尽夜班、能力标签可见）；After Action 链含「首次合格：满意度 / Token 结算」；CTA、foot 完整。无溢出、无裁字。
- **04 图形化机制动画**：「七个基础概念，一集一张机制图。」；E01–E07 目录条（53/53/53/47/46/52/54 秒、6/6/6/5/5/6/6 幕）；主图 `anim-series-home`（已解锁 7/7 · 已看 0/7，7 集 chips + 应用篇入口 + 第 1 集 QKV 播放器）；三连帧 E01 权重（0.57/0.14/0.29，Σ=1.00）/ E03 块内部（残差旁路）/ E07 KV 网格（旧列复用、只写新列）；应用篇小节含 7 幕动作条（06 解码高亮）、`anim-app-decode` 月夜灯塔解码帧（画面可见 步 7/12、KV 210/246）、两预设 / 可编辑与上传（≤12 token、≤5 MB 本地）/ 动态时长（108 秒；87+1.75×M）/ 边界（不计 7 集进度与智力、概念短片无编辑/上传/预设、应用篇不自动推荐）；账本选 A（7 集 / 46–54 秒 / 5–6 幕 / 9 个播放器）；AUTO 条（推荐下一集已解锁且未看、不打断当前局、关闭才写已看、快速模式跳过、应用篇不自动推荐）；foot 指向总览页。无旧文字卡 / 旧应用篇帧；无溢出、无裁字。
- **05 Wide Hero**：标题区 + hook + 新 lede；4 个 chips（06 真实任务+沙盒 / 12 JSON 工具含代码子 Agent / 07 集机制短片 46–54s + 应用篇 / 无 key·断网也能完整玩）；主图 `wb-playing`（工作台运行）右下叠放第 7 集 KV Cache 机制帧；tag「REAL LLM 出演用户 · 计分 100% 确定性」；5 列卖点（06 / 10–16 / 12 / 07 集 + 应用篇 + 9 个播放器 / 无 key 自动回退）；foot 完整。无溢出、无裁字。

## 6. 观察项（均为非阻塞，已按 brief / t3 / t4 设计取舍确认）

| id | 级别 | 观察 | 判定 / 处置 |
|---|---|---|---|
| OBS-01 | low | 01 的 3 个 zone 编号 tag 会压住各面板标题左端一小段；属性条为 HTML 重建的通用口径（截图原局为 6/10、智力 2/13） | brief §3.1 允许的可选 HTML 属性条 + 解剖标注；shot-bar / 图例已标明「属性区」，不影响识别。无需 t7 修复 |
| OBS-02 | low | 02 的 4 个 pin 压住极少 UI 边缘；等待带为源图等待条等比放大细节（~1.19×），非整页 | t3 报告 §7 已记录；shot-bar 标注来源状态；可读。无需 t7 修复 |
| OBS-03 | low | 04 主图 `anim-series-home` 取源图顶部 428/约 669 px（cover 裁掉下部播放器下半）；E03/E07 三连帧 cover 纵向裁约 11%；应用篇解码图横向裁到播放器卡 | t4 的窗口取景设计；关键信息（系列头/7 集/标题/机制图主体/解码步与 KV 读数）均在；被裁部分在 7 集目录条、三连帧、账本与 HTML 文案中有完整承载。目检无关键信息缺失。无需 t7 修复 |
| OBS-04 | low | 05 的机制窗口叠放在主窗口右下，遮住主截图右下部分（含属性条右半） | 沿用 16:9 宽幅的叠放构图（t3 报告 §7）；主窗口上方/左侧、5 动作、聊天、上下文完整可见。无需 t7 修复 |
| OBS-05 | info | 2x 输出相对 1600×1000 / 1570×805 源素材属轻度上采样（1x 清晰；2x 文字与截图仍可读） | 源素材范围决定；与旧版同类限制；不阻塞。t6 如需 2x 完全锐利需另采 2x 源图 |
| OBS-06 | info | 03 LIVE BOARD、04 系列主页/播放器小字在 1x 为示意性可辨，2x 清晰 | 关键信息均由 HTML 文案承载（03 六关卡片、04 目录条/账本）。可接受 |
| OBS-07 | info | 产品 `src/ui/IntroSequence.tsx:194` 仍含旧 boot 屏字样（不在海报任务范围） | t2 采集已跳过该画面；`assets/` 与 5 幅海报均未使用；仅记录，留产品侧处理 |
| OBS-08 | info | README 引用了 `.superpowers/sdd/poster-refresh/*.md`（git 忽略路径）作为本地证据 | 与该 README 既有约定一致；本地 Markdown 链接仅指向 `export/` 下 5 个 PNG，全部存在。可接受 |

无 blocker / high / medium 发现；t7 无需为 t5 的观察项返修。

## 7. 范围与合规

- 写入文件：`posters/export/*.png`（10 个，渲染覆盖）、`posters/README.md`、`.superpowers/sdd/poster-refresh/qa-report.md`、`.superpowers/sdd/poster-refresh/task-qa-report.md`。
- 未修改：`posters/src/**`（HTML / CSS）、`posters/assets/**`、`posters/render.mjs`、产品代码 / 测试 / 配置、团队状态文件。
- 未执行 `git add` / `commit` / `push`；`git status --short -- posters` 仍为 `?? posters/`；未改 `.agent-teams/**`。
- 临时扫描 / 布局 CDP 脚本与浏览器临时 profile 均位于系统临时目录并已清理，未落入项目。
