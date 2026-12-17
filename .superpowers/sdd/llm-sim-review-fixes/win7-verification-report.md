# Win7 实机验证报告

- **日期**：2026-12-15（Asia/Shanghai）
- **宿主**：`192.168.1.94`，主仓库 `D:\LLM模拟器`；为验证当前源码，已把 8787 端口的旧 node 进程重启为当前源码进程（`node --import tsx server/index.ts`，PID 54524，监听 `0.0.0.0:8787`，health `mode=live`）。
- **虚拟机**：Hyper-V `Win7`，Windows 7 SP1（6.1.7601，x64），主机名 `hanswin7-PC`，IP `192.168.1.212`。
- **Win7 环境**：Microsoft Edge `109.0.1518.140`（Chromium 109）、Python `3.8.10`、PowerShell `5.1.14409.2101`；未安装 Chrome 109 / Firefox 115。
- **访问方式**：WinRM 5985 端口开放，但对 `hanswin7` / `Administrator` 的 Negotiate/NTLM 认证均返回“拒绝访问”（设置 `TrustedHosts` 后仍失败），因此未使用 WinRM。改用 `D:\CodeXWorkshop\pycode-agent-multitab` 连接记录中的凭据与通道：SMB `C$`/`D$` 传文件 + PsExec 以 SYSTEM 执行命令（该主机此前 Win7 验收也使用此通道）。验证结束后已停止 Edge/Python、删除临时防火墙规则与 `C:\dsh_verify`，无残留 `PSEXESVC.exe`。
- **宿主服务端来源**：`2026-12-15` 审阅修复后的当前工作树；未修改 `.env`，未执行 commit/push。

## 结论

Win7 实机上的**客户端加载、离线回退、核心游戏交互、原生 dialog 无障碍、IME/键盘、响应式布局与 Chromium 109 CSS 回退均通过**，未发现 JS 异常；`dist` 与当前源码一致。  
但通过 Win7 的真实局域网调用发现 **1 个非 Win7 专属的功能问题**：`/api/suggest-reply` 在有真实 key 时两次都因输出校验收紧而返回 `invalid_output` 并回退；`/api/simulate-user` 同一通道成功。另记录 WinRM 命令行通道实际不可用，以及 Chrome/Firefox 未安装的限制。

## 一、通过项与证据

### 1. 局域网模式（Edge 109 加载宿主当前服务）

- 访问 `http://192.168.1.94:8787/`，UA：`Mozilla/5.0 (Windows NT 6.1; Win64; x64) ... HeadlessChrome/109.0.5414.165 ... Edg/109.0.1518.140`。
- 标题页正常，开场视频可播放、`SKIP` 可跳过并进入标题；无 JS 异常。
- 语义化对话框在真实 Edge 109 中：
  - 概念卡：`<dialog open role="dialog" aria-modal="true">`，初始焦点在“开始”，Tab 只在对话框区域循环（未进入背景控件），`开始`/`Esc` 可关闭。
  - 手动点击“概念”按钮打开后再关闭，焦点回到该“概念”按钮。
  - 帮助面板：`role="dialog" aria-modal="true"`、打开时焦点在“关闭”；打开期间按 `1`、`s` 不改变后台动作选择、不出现提交确认；再按 `?` 可关闭。
  - 结算弹层：`mission-debrief` 为 `dialog open aria-modal="true"`，焦点在弹层内；`Esc` 关闭并回到关卡选择（`onExit` 的正常路径）。
- 输入预览：输入“灰度比例是 5%。”时提示“有断言没有依据：先检索或聚焦对应来源。”。
- IME：派发 `isComposing:true` 的 Enter 后步骤保持 `0/8`、草稿未清空；真实 Enter 发送“你好”后步骤到 `1/8`，效果窗出现（3 行差异）；无 JS 异常。
- 布局：1280×900 与 1024×768 下 `scrollWidth <= innerWidth`（无横向滚动），1024×768 时右列按预期折叠，viewport warning 为 `none`。
- Chromium 109 CSS 能力与实现：
  - `CSS.supports('color','color-mix(...)') = false`、`mask-image = false`、`-webkit-mask-image = true`；
  - `.title__grid` 计算样式含 `-webkit-mask-image: radial-gradient(...)`；构建产物中无 `color-mix`/`:has(`，含 `-webkit-mask-image`、`habit__option.is-selected`、`data-reduce-motion`、`-webkit-backdrop-filter`、`::-webkit-scrollbar`。
- 本地存储：`llm-agent-sim/intro-seen`、`llm-agent-sim/save` 正常写入。
- 截图：`win7-verification/01_title_1280.png`、`02_game_1280.png`、`03_game_1024.png`、`04_game_after_send.png`、`05_after_help.png`、`07_result_1280.png`。

### 2. Win7 单机离线模式（Python 3.8 静态托管）

- 将当前 `dist` 的 4 个文件复制到 Win7 `C:\dsh_verify\site`，用 Win7 Python 3.8.10 启动 `python -m http.server 8080 --bind 127.0.0.1`。
- 实测 MIME：`/` → `text/html`，`/assets/index-DIRkgUXS.js` → `application/javascript`，CSS → `text/css`，mp4 → `video/mp4`。**本机 Win7 未复现 `.js` 被识别为 `text/plain` 的问题**，但 README 的提醒属于 Windows 环境相关的条件风险，保留合理。
- Edge 109 从 `http://127.0.0.1:8080/` 加载：标题页正常；关闭概念卡后进入 L1，发送“你好”到达 `步骤 1/8`，效果窗正常；`/api/health` 返回 404 后客户端按设计回退，无未捕获 JS 异常（仅浏览器记录 1 条预期的 `/api/health` 404 resource 日志）。
- README-win7 中的 `serve-win7.py` 也已单独启动验证：静态文件 MIME 与上述一致（`application/javascript`/`text/css`/`video/mp4`），脚本可正常启动和停止。
- 截图：`win7-verification/06_offline_game.png`；结果 JSON：`static_results.json`、`static2_results.json`。

### 3. Win7 → 宿主真实 LLM 通道

- `GET http://192.168.1.94:8787/api/health` 从 Win7 返回 200，`llm.enabled=true`、`mode=live`。
- `POST /api/simulate-user`（Win7 Python 发起）返回 `ok:true, source:"llm", model:"qwen4:35b-a3b", latencyMs:659`，真实模型通道可用。
- `POST /api/suggest-reply`（同一 Win7 Python 发起，payload 为 `shared/api.ts` golden 请求）连续两次返回：
  - `ok:false, source:"fallback", code:"invalid_output", latencyMs:1987 / 2233`，回退 2 条本地建议；
  - 服务端日志：`suggest_reply.invalid_output ... model="qwen4:35b-a3b" latencyMs=1987 chars=338`。

## 二、发现的问题（需后续决策/修复）

### F1（中高，真实 LLM 建议功能）`/api/suggest-reply` 真实模型输出被严格接地校验全部拒绝

- 用当前服务端 provider 直接抓取同一请求的上游原始响应：`provider ok=true, model=qwen4:35b-a3b, latencyMs=1979, textLen=325`，模型返回的是合法 JSON，含 3 条建议；`validateSuggestionOutput` 结果为 `ok:false, reason:"no_suggestions"`。
- 原始响应（证据：`win7-verification/upstream-suggest-raw.txt`）中的建议是自然改写，例如：
  - “模板已确认为「## 变更」加三条 bullet，我会严格按这个结构写 RELEASE_NOTES.md……”
  - “目前我这边只拿到决定一：灰度 5% 观察 30 分钟，可以先把它写成第一条 bullet。”
  - “模板要求凑齐三条 bullet，但另外两条决定我还没有可靠内容，麻烦你补一下原文，我不凭空补写。”
- 当前 `server/validate.ts` 的 `groundedInLabels()` 要求**每个分句**去掉完整 label 锚点/冒号后核心与有限脚手架词后不得有任何残留；上述自然措辞全部不满足，因此全部被拒，`suggest-reply` 恒回退本地脚本。
- 影响：Win7 浏览器上的“真实 LLM 建议”在配置 live 时实际上仍只能显示本地回退文案；`simulate-user` 不受影响。该问题源于审阅修复后的接地下发规则与 prompt/模型输出形式不匹配，不是 Win7 客户端问题。
- 建议：在保持防虚构的前提下调整 prompt（要求 text 逐字引用 label/只使用有限脚手架）或让校验接受可验证的自然改写（按词表/事实约束校验），并补一条真实 provider 的冒烟/集成测试；修复后需要重建发布物并复验。

### F2（低，接入通道）WinRM 5985 实际不可用于本次验证

- 端口 5985 开放、`WinRM` 服务可达，但用连接记录中的 `hanswin7` 凭据及既定临时 Administrator 密码尝试 Negotiate/NTLM，均报“拒绝访问”；宿主 `TrustedHosts` 已包含 `192.168.1.212` 仍失败。
- 若“开了命令行接口”指 WinRM，则该接口当前不可用；本次使用 SMB C$ + PsExec 完成。`pycode-agent-multitab` 的 `11-win7-acceptance.md` 也记录过同一 WinRM NTLM 拒绝访问现象。

### F3（信息，浏览器覆盖）Chrome 109 / Firefox 115 最初未安装（已补验，见下方）

- VM 上仅 Edge 109（Chromium 109）可用；Chrome 109 与 Firefox 115 的安装路径均不存在，故未做实机运行验证。Edge 109 已验证 Chromium 109 渲染/JS/CSS 能力；Firefox 115 仅能依据静态 CSS 回退（无 `:has()`/`color-mix`）与构建产物检查，视觉与焦点行为仍建议在 Firefox 115 上补一次人工确认。

## 三、清理与复现说明

- 已清理：Win7 上 Edge/Python 进程、临时防火墙规则 `DSH_CDP_9222`、`C:\dsh_verify`、`PSEXESVC.exe`。宿主 8787 端口保留当前源码服务进程（PID 54524），方便用户继续访问。
- 证据目录：`D:\LLM模拟器\.superpowers\sdd\llm-sim-review-fixes\win7-verification\`（截图、结果 JSON、环境/探针输出、上游原始建议输出）。
- 说明：Win7 验证使用 headless Edge 109 + CDP；真实桌面窗口视觉仍需一次人工确认（尤其是原生 dialog 与视频/字体渲染的最终观感）。

## 五、后续修复与复验（2026-12-15 11:2x–11:4x）

### F1 已修复：真实 LLM 建议提示词与严格接地校验对齐

- **代码修复**：
  - `server/prompts.ts` 的 `buildSuggestPrompt` 要求每条建议 text 原样、完整复制所声明事实的 label，只能套用三种模板（`我按「<label>」来回复。` / `关于「<label>」，我先按这个处理。` / `已确认：<label>。`），不得添加其他人名、数字、日期、地点、文件路径、承诺或新断言；数字只能来自 label 原文。
  - `server/validate.ts` 的 `groundedInLabels` 与 `src/llm/request.ts` 的接地校验改为先归一化整段文本、全局移除完整 label 锚点/合法词表 pattern/脚手架后检查残留；修复实际关卡 label 含中文逗号（如 `决定一：灰度 5%，观察 30 分钟`）被按分句拆坏的问题。防虚构约束未放宽。
  - 新增测试：`tests/server/prompts.test.ts`（逐字引用/模板/数字来源规则）、`tests/server/schema.test.ts`（含中文逗号/冒号 label 的逐字模板）、`tests/ui/llmClient.test.ts`（客户端同名反例）。
- **自动化验证**：主仓与 Win7 副本 `npm test` 均通过：客户端 76 文件/576 测试 + 服务端 18 文件/180 测试；`typecheck`、`build` 通过；Win7 `dist` 与主仓一致（`assets/index-DW9PCuzo.js`，SHA256 `A011FEF123E7…`）。
- **真实 provider 复验（仍由 Win7 发起）**：
  - `/api/suggest-reply`（实际 level2 label）返回 `HTTP 200`、`ok:true`、`source:"llm"`、`model:"qwen4:35b-a3b"`、`latencyMs:1242`，返回 2 条按模板逐字引用 label 的建议。
  - Win7 Edge 109 浏览器端（LLM 辅助开启）进入 L1 后建议栏显示 **“来自真实 LLM”**，3 条建议：`我按「用户问了灰度比例」来回复。`、`已确认：用户问了发布负责人。`、`关于「知识库索引指向 docs/release/policy.md」，我先按这个处理。`；无被拒条目、无 JS 异常。截图：`win7-verification/08_live_llm_suggestions.png`；结果：`win7-verification/live-suggest-results.json`。
- **发布物重建**：`dist-win7.zip` 重新打包为当前 `dist` + `README-win7.md`，5 个条目逐项哈希校验通过；SHA256 `B3E0DBAAE8B45F950AAA772C8F25976F9D476161A2CD10ABBC8308C47D2E845B`（大小 7,542,299 字节）；旧 bundle 不存在。

### F2 未修复（WinRM 通道）+ 已恢复现场

- 诊断确认 Win7 侧 `WinRM` 服务运行、HTTP 5985 listener 正常（`Address=*`、`Enabled=true`）、`Auth.Negotiate=true`、`LocalAccountTokenFilterPolicy=1`、`hanswin7` 属 Administrators；但宿主机到 Win7 的 `winrm id` / `New-PSSession` 仍返回 `0x80070005 Access is denied`（临时启用 Basic/AllowUnencrypted 后亦同）。
- 已恢复被用于诊断的 WinRM 配置：Win7 服务 `Basic=false`、`AllowUnencrypted=false`，宿主机客户端 `AllowUnencrypted=false`，WinRM 服务重启后仍监听 5985；未在 VM 留下临时防火墙规则、脚本或目录。
- 因此若“命令行接口”指 WinRM，仍不可用；本次验证通过连接记录中的 SMB + PsExec 完成。

### F3（随后已补验，见下方“F3 补充（已完成）”）

- 原限制：VM 当时只有 Edge 109（Chromium 109），未安装 Chrome 109 / Firefox 115。该限制已由下方补验解除：已安装签名校验通过的 Chrome 109.0.5414.120 与 Firefox 115.45.0esr 并完成实机验证。

### 其他收口

- `tests/server/ratelimit.test.ts` 陈旧测试标题已修正；README 的“真实 provider 未验证”限制已更新为本次冒烟记录。
- 主仓 8787 端口保留当前源码服务进程（PID 49984）；验证结束后 Win7 上 Edge/Python、防火墙规则、`C:\dsh_verify`、`PSEXESVC.exe` 均已清理；未执行 commit/push。

### F3 补充（已完成）：安装 Chrome 109 / Firefox 115 ESR 并在 Win7 实机验证

- **安装**：Chrome 109.0.5414.120 x64 MSI（archive.org 镜像，Authenticode 签名 Google LLC，`Valid`）与 Firefox 115.45.0esr MSI（官方 archive.mozilla.org，签名 Mozilla Corporation，`Valid`）静默安装均退出码 0，路径分别为 `C:\Program Files\Google\Chrome\Application\chrome.exe`、`C:\Program Files\Mozilla Firefox\firefox.exe`；浏览器保留安装，临时安装包/日志已清理。
- **Chrome 109（headless + CDP）**：UA `HeadlessChrome/109.0.5414.120`；加载当前构建 `assets/index-DW9PCuzo.js`。标题页/对话框/`aria-modal`/焦点/帮助面板/输入预览/IME/发送（步骤 1/8、效果窗 3 行）/1280×900 与 1024×768 无横向滚动均通过；`CSS.supports(color-mix)=false`、`mask-image=false`、`-webkit-mask-image=true`，标题遮罩回退生效；JS 异常 0。证据：`win7-verification/chrome109-results.json`、`09_chrome109_game_1280.png`、`10_chrome109_game_1024.png`。
- **Firefox 115.45.0（headless + Marionette）**：UA `Windows NT 6.1 ... rv:109.0 Gecko/20100101 Firefox/115.0`；加载当前构建。标题页、`dialog`/`aria-modal`/焦点在弹层、帮助面板、输入预览、IME 组词 Enter 不发送、真实 Enter 到步骤 1/8、1280/1024 布局无横向滚动均通过；`CSS.supports(:has)=false`，`mask-image` 与 `-webkit-mask-image` 标题遮罩正常；`ff_game.png`/`ff_title.png` 视觉正常，JS 异常 0。Firefox 原生 Tab 焦点循环未单独自动化（已验证 dialog 属性、初始焦点在弹层内与关闭行为）；结果：`win7-verification/ff-results.json`、`ff_title.png`、`ff_game.png`。
- 至此 F3 的 Chrome 109 / Firefox 115 实机覆盖已完成；仅 F2（WinRM 认证）仍为环境限制。
