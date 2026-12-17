# Captain 收口报告：多模态大模型推理动画（独立单文件）

- 团队：`llm-multimodal-animation`（motion-designer / animation-engineer / qa-verifier）
- 日期：2026-12-16
- 用户目标：制作大模型处理文本与图片信息的动画特效，形象体现分词、预填充等过程；先以独立文件存在，后续再考虑嵌入游戏。
- 最终结论：**PASS WITH MINOR（可交付）**。t5 设计终验与 t6 独立 QA 复验均为 PASS WITH MINOR；无 blocker、无 major；仅余不阻断发布的观感/工具类 minor。Captain 已完成最终整合与唯一文档 minor（F-06）修正。

## 1. 最终交付物

| 文件 | 大小（bytes） | 说明 |
|---|---|---|
| `standalone/llm-process-animation.html` | 185,214 | 单文件、零外链、`file://` 可直接打开；Canvas 2D 1600×900 逻辑舞台；7 幕 108s；交互/键盘/reduced opt-in/URL/调试接口齐全 |
| `standalone/README.md` | 60,257 | 使用、示意声明、数据口径、交互、无障碍、URL、调试句柄、实现结构、视口适配、已知限制、嵌入路线（iframe / 抽 React 组件）与验证证据 |
| `docs/superpowers/specs/2026-12-16-llm-multimodal-animation-design.md` | 158,529 | 设计规格（t5 已回写实现决议并新增附录 A；50 条 AC；规范 JSON 与科学口径未变） |
| `docs/superpowers/plans/2026-12-16-llm-multimodal-animation.md` | 51,909 | 实现计划（历史执行基线） |
| `.superpowers/sdd/llm-multimodal-animation/task-1..6-report.md`、`final-review.md`、`captain-closeout.md` | — | 设计、实现、QA、打磨、终验、复验、收口记录 |
| `.superpowers/sdd/llm-multimodal-animation/{shots,qa,polish,final,qa-final}/` | — | 各阶段截图/放大图/交互与测试 JSON 证据（共 200+ 张 PNG） |

最终文件哈希（SHA-256，2026-12-16 09:47 收口时）：

- `standalone/llm-process-animation.html`：`611FF3F42E6E9C16B6106537EF8BDA5EF340AD00C9DD7972AED8375780A90729`
- `standalone/README.md`：`2CD4996E269BB77832920F35A5EAD6E248D1F54679B068CA9F726B50E1AD8124`（含 Captain F-06 单行修正后）
- 设计规格：`7EA76A9F79248BFC42BEF5F72EEC8A51456DF16359627CAB22734ECA6E7B3217`

**游戏源码零改动**：`src/`、`server/`、`shared/`、`package.json`、`package-lock.json`、`index.html`、`vite.config.ts`、`tests/`、`dist/` 均未改；`git status --short` 仅有新增未跟踪的 `docs/.../spec`、`docs/.../plan`、`standalone/`。本轮未执行 commit / push / 构建 / 依赖安装。

## 2. 动画内容（7 幕 · 108s）

固定教学示例：提示词「这张图里有什么？光从哪里来？」+ 程序绘制的月夜灯塔插画；输出「灯塔立在礁石上，塔顶的光扫过夜海。」

| # | id | 标题 | 时长 | 核心动画 |
|---|---|---|---|---|
| 01 | input | 双模态输入 | 10s | 提示词逐字打出；灯塔插画分段显现；文字/图像两条连线汇入模型胶囊 |
| 02 | tokenize | 文本分词 | 14s | 14 字符 → 3 次 BPE 合并（这张/什么/哪里）→ 11 个带 ID 文本 token |
| 03 | vision | 图像切块与视觉编码 | 16s | 4×4=16 patch 行优先编号 → 离屏切片 → ViT+投影层示意 → 16 个带缩略图图像 token |
| 04 | fuse | 嵌入合流 | 12s | 2 模板 + 11 文本 + 16 图像 = 29 个 token 飞入同一序列；29 根嵌入条 |
| 05 | prefill | 预填充 | 18s | 29 条并行通道一次前向过 6 层示意；KV Cache 逐层填满 174 格；与解码串行对比 |
| 06 | decode | 自回归解码 | 24s | 12 步 × 每步 1 token；注意力弧/自注意力圆环、焦点列表、图像记忆小地图、KV 174→246、回答逐 token 增长 |
| 07 | output | 输出还原 | 14s | 12 token → 17 字回答句；两问映射卡；4 统计块与流程链复盘 |

数据口径（独立复算通过）：14 字符 − 3 合并 = 11 文本 token；4×4=16 patch ↔ 16 图像 token；2+11+16=29 输入 token；6×29=174 格 KV；解码 12 步、每步 +6 格 → 246 格；每步注意力权重和 1.00 且因果；输出 12 token / 17 字。全部为教学示意并在页面与 README 明示“非真实模型数据”。

## 3. 验证与修订历程

| 阶段 | 结果 | 关键事项 |
|---|---|---|
| t1 设计 | completed | 7 幕分镜、规范 JSON、44 条 AC、实现计划 |
| t2 实现 | completed | 单文件 HTML + README；t2 CDP 109/109；后由 t3 独立 QA 发现 F-01 |
| t3 独立 QA | completed | 44 AC：42 Pass / 2 Fail（F-01 blocker）；F-02 文档绝对化、F-03 暂停起点空白首帧、F-04 首屏纵向滚动、F-05 O/0 混淆 |
| t4 修复打磨 | completed | 修复 F-01..F-05；按 Captain 决议新增 reduced 显式 opt-in；视口自适应整壳；t4 CDP 98/98 |
| t5 设计终验 | completed | 独立 CDP 92/92；50/50 AC；spec 回写完成（附录 A）；PASS WITH MINOR |
| t6 独立 QA 复验 | completed | 更新旧 RED-01 断言；static 15/15、CDP 54/54、默认打开 960s/6× 时间加速走完 108s；PASS WITH MINOR；新增 F-06 文档 minor |

Captain 处置记录：

- F-01 根因：`init()` 只设 `playing=true` 未启动 rAF，`play()` 又早退；t4 在 `init()` 启动唯一循环并在 `play()` 中防御性补启，t5/t6 独立复验通过。
- reduced 显式 opt-in：初始仍尊重系统偏好（无自动播放/无 rAF/手动分幕终态）；`#btn-play` 显示「播放动效」，仅真实用户激活（点击或聚焦按钮后的 Enter/Space 原生激活）在本会话退出 reduced 并播放；`window.__LLM_ANIM__.play()` 与 body 全局 Space 仍为 no-op；不写 URL、不持久化。
- F-03：保持“暂停切幕不自动播放”状态机，在正常模式暂停且 `t=0` 时于画布显示「已暂停在起点 · 按空格或点击「播放」开始」+ `data-pause-hint`。
- F-04：新增 `fitShellToViewport()` 与紧凑媒体查询；1600×1000 与 1024×768 完整壳一屏、无纵横向滚动、12 按钮首屏可真实点击；1600×1320 保持大屏舞台；更矮视口优雅退化（1024×700 约 17px、1280×720 约 37px 纵向滚动，无横向溢出）。
- F-05：画布输出 ID 统一显示 `O·01`–`O·12`；数据、ARIA 摘要、字幕、调试句柄仍为 `O01`–`O12`。
- F-06（Captain 最终收口修正）：README §7 的 `?reduced=1&scene=decode&t=21.6` 示例与 task-4 报告误写“22.5s 处跨入 output”；实际 22.5–24.0 为 decode 终态保持，24.0 才进入 output。已修正 README 该行与 task-4 报告对应行并加注记；实现与数据未改。修正后全仓用户文档无残留错误表述。

复核检查（Captain 收口时执行）：

- HTML 静态扫描：零外链、零 `fetch/XHR/WebSocket/EventSource/url()/Math.random/Date.now/new Date()`；文件 185,214 bytes（≤ 300 KB）。
- 规范数据摘要：`text=11, patches=16, seq=29, out=12, attn=12, totalDuration=108`；`#llm-anim-data` 与 spec §7.7 深比较为 true（t5/t6 独立验证）。
- `git status` 仅 3 项未跟踪交付路径；受保护路径 `git diff --stat` 为空。
- 说明：t6 报告标题中的“44/44 AC”指 t3 原始 44 条在当前契约下全部满足；t5 回写后总 AC 为 50 条（新增 6 条），final-review 逐条 50/50 Pass。

## 4. 复现验证命令（摘要）

```powershell
# 静态与数据
$p='standalone\llm-process-animation.html'
Select-String -Path $p -Pattern 'https?://|<link\b|@import|@font-face|fetch\(|XMLHttpRequest|WebSocket|EventSource|new Image\(|Math\.random|Date\.now|new Date\(|\bsrc\s*=|url\('
node -e 'const fs=require("fs");const h=fs.readFileSync("standalone/llm-process-animation.html","utf8");const m=h.match(/<script id="llm-anim-data" type="application\/json">([\s\S]*?)<\/script>/);const d=JSON.parse(m[1]);console.log(d.textTokens.length,d.patches.length,d.sequence.length,d.outputTokens.length,d.attention.length)'

# Edge headless 状态检查
$edge='C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'
$uri=([System.Uri](Resolve-Path 'standalone\llm-process-animation.html').Path).AbsoluteUri
& $edge --headless=new --disable-gpu --no-first-run --user-data-dir="$env:TEMP\edge-final-check" --virtual-time-budget=1200 --dump-dom "${uri}?reduced=0&scene=prefill&t=5.5&paused=1"
```

QA 完整脚本见 `.superpowers/sdd/llm-multimodal-animation/qa-tools/final/`；t5 独立复核见 `final/review-evidence.json`；t6 复验见 `qa-final/` 与 `task-6-report.md`。

## 5. 打开方式与嵌入

- 直接双击 `standalone/llm-process-animation.html`（`file://` 即可，无服务器依赖）。
- 初始模式由浏览器 `prefers-reduced-motion` 决定：
  - 系统 no-preference：自动播放；
  - 系统 reduce 或 `?reduced=1`：初始静帧，点击「播放动效」可显式观看；或在 URL 加 `reduced=0`（如 `llm-process-animation.html?reduced=0`）强制正常模式。
- 操作：Space 播放/暂停（reduced 下 body Space 为 no-op，按钮原生激活才 opt-in）；←/→ 切幕；R 重播；7 个分幕按钮；速度 ×0.5 / ×1 / ×1.5 / ×2。
- 后续嵌入：见 `standalone/README.md` §11–§12——
  - 路线 A：iframe 嵌入，支持 URL 参数 `scene/t/paused/reduced/speed`，并附 `postMessage` 草案（含 `optIn` 命令与来源校验）；
  - 路线 B：按 `[A]`–`[F]` 单文件分层抽取数据/绘制/控制器/壳，给出 React 组件 props/handle、迁移步骤与测试建议。
  - 本轮不接游戏、不改游戏源码。

## 6. 剩余 minor（不阻断发布）

- M-01：Edge CLI `--virtual-time-budget` 截图偶发把 0.15s 的 tab 过渡冻结为“01 输入 + 当前幕”双高亮假象；CDP 实时/计算样式仅当前幕高亮，非运行时缺陷；后续自动化截图建议优先用 CDP。
- M-02：05 幕通道说明文字有竖线穿过，可读，属观感细节。
- M-03：06 幕第 12 步焦点列表末行与“图像记忆”标签间距偏紧，无重叠。
- O-1（非缺陷）：脚本 `#btn-play.click()` 等同于用户激活，也会 opt-in；契约要求的 `play()` 与 body 全局 Space 均 no-op，已满足。
- O-2（非缺陷）：headless 无经典滚动条占位；目标视口下页面无滚动，风险低。

**最终状态：可交付。** 后续若要接入游戏，建议先走 iframe 路线验证观感，再按 README §12.2 抽成组件；那属于下一阶段任务。
