# 《Agent 内部 2.0》Win7 / 局域网说明

## 包内容

- `dist-win7.zip`：发布包，解压后是可直接打开或静态托管的站点 + 本说明：
  - `index.html`（单文件离线版：CSS 与 JS 全部内联，可直接双击打开，也可通过 HTTP/IIS 托管）
  - `intro/first-person.mp4`（开场视频；`file://` 直接打开也会播放，缺失或无法播放时自动回退内置 SVG 开场）
  - `README-win7.md`
- `dist/`：与发布包同源的构建产物（由当前源码在 Win7 副本执行 `npm run build:win7` 生成）。常规 `npm run build` 仍输出分包产物，供云端/本地 Node 服务使用，不作为 Win7 发布包。
- 发布包**不含** `.env`、API Key、`node_modules`、源码、`docs/`、`.git`，也不含旧 bundle。
- 仓内运行、构建与测试依赖版本与主线保持一致；新增 ESLint 仅用于开发期检查，不进入发布包。
- `dist-win7.zip` 只在**重新构建并重新打包之后**才与当前 `dist` 一致；每次改源码或重新构建后，请按「四、发布包重建与校验」重新打包并校验，不要沿用旧 zip。

## 近期变更（2026-12-22 游戏性审阅修复）

- **接地与可恢复判卷**：幻觉/保真/旧比例否定按当前交付内容判定（最后一次对用户说话 + 各文件最新写入 + 各收件人最新邮件），非致命口误可补齐依据或更正后通关，但历史违规保留、`零幻觉` 徽章仍丢失；`factInFinalMessage` 只认最后一次对用户说话；只有真实接地且无未核验句的发言奖励信任（未核验句扣 3 信任，纯客套不刷信任）；词表/检索正文对齐，概念卡与目标文案去剧透。
- **上下文与聚焦**：纯工具回执与 0 事实催促不再挤占上下文槽；记忆整理 `drop` 0 步 0 Token；部分聚焦目标限定指定来源槽（按全程已聚焦槽位累计）。
- **思考/把握度/子 Agent/可选分**：把握度进入满意度质量项，响应效率只计生成类动作耗时；「评估风险」默认降风险并揭示信任；推理速度随主线通关 1.0–1.3x 并缩短真实等待；代码子 Agent 以 1 步带回多条线索事实但不改世界；互斥可选目标按组计权重（组内任一通过即算该组得分），可选分可拿满；`route` 在必需目标全达成后才判分支。
- **钱包与重试**：取消 10% 试错费（取代此前版本的重试扣费）并保留上次工具挂载；钱包按真实账本结算，节余 `max(0, 钱包 − 本关消耗)`，`节余 + 充值 − 归还预支 = 下一关起始余额`，保底预支不虚增钱包；动态证据容量受关卡窗口上限约束；专家模式 Token 预算收紧为建议预算 80%；沙盒 6 规则池按 seed 洗牌叠加且文案去剧透；每日挑战总完成天数独立累计。
- **界面与结算**：运行首屏优先上下文槽与文件区，本局资源条移到动作台正上方（保持整页自然高度、各区块无内部滚动框）；结算失败必需目标置顶标 `✘`、初始焦点优先应急修正/下一关，展示钱包恒等式提示；复盘指标区分不适用/跳过、通关局不显示失败验尸、习惯建议过滤已做到项；纯思考不点亮行动徽章；标题页主按钮随进度变为「开始主线任务 / 继续主线：… / 主线已通关 · 选择关卡」并显示 LLM/离线状态。

## 近期变更（2026-12-22 工作台显示不全修复）

- **工作台布局**：改为按内容自然高度布局 + 整页纵向滚动；聊天流、徽章条、效果卡、输入区完整编辑器、任务简报目标清单与上下文槽位不再被固定 100vh 视口挤压，或被嵌套内部滚动框裁成半截；动作完成后自动滚动到新的效果卡/响应中提示，焦点回到编辑器时不抢滚动。

## 近期变更（2026-12-22 全面审阅修复）

- **词表与规则**：词表归一化统一（保留小数点、按分句边界匹配），`validateLevel` 增加参考句词表往返自检；同一槽位只能聚焦一次（防重复刷分），聚焦后立即刷新回复建议。
- **存档**：v3 档仅 `run` 局部损坏时只丢弃该 run（备份到 `save.rejected.run`），保留进度/钱包；新增关卡内容指纹 `levelFingerprint`，关卡变更后旧 run 失效；只有进行中与可应急修正的致命结束局会落盘/恢复。
- **经济与结算**：放弃修正后再点重试同样扣 10% 试错费；短训不再注入主线路线目标；徽章需真实行动才成立、丢失后可恢复；沙盒失败轮也计入累计总分、重试不记账；结算展示本轮/累计。
- **服务端与静态托管**：POST 预检先于读取请求体、请求头/请求体超时限制、静态资源支持 `Range`/`HEAD`/缓存头/`nosniff`、上游响应体整体超时与 512KB 上限、重试等待可中止；`/api/debrief` 未实现统一返回 404。
- **工程与交付**：主 README 重写为单一事实源；海报文案对齐当前规则并重渲 10 张 PNG、清理未引用素材与转发 shim/死代码；Vite 分包消除大包警告；部署脚本校验发布包成员、systemd 只读加固。

## 近期变更（2026-12-21）

- 游戏性修复：入口目标/挂载可见性、去剧透与教练收敛、L5/L6/L2 判定校准、3★ 条件与钱包保底、失败重试 10% 试错费、快速模式、结果页焦点与默认页签、LLM 超时/建议质量等。
- 第二轮：满意度移除智力权重（改为 `40 / 25 / 15 / 20`）并移除 S/A `RATING`；L2/L4 新增 Markdown 结构必需目标；L6 扩到 6 篇文档（topK=4）；沙盒按轮叠加世界规则、每日挑战从 2 条规则起步；L3/L5 补丁扩容；LLM 用户模拟不再复述玩家未接地断言。
- 第三轮：推理动画改为“按观看顺序解锁下一集”，第 7 集不再被 L6 卡住；"智力"统一显示为“知识收藏（不计分）”；13/13 时标题页显示集齐提示。

## 一、Win7 单机（离线）

只能静态运行；没有真实 LLM，游戏自动回退到内置脚本/建议，**Agent 工作台、工具挂载、关卡、计分、JSON 工具、效果窗、复盘、推理动画与开场完整可玩**。

### 直接打开（推荐）

1. 解压 `dist-win7.zip`。
2. 双击 `index.html`（奇安信可信浏览器 1.1.45966.52 / Chromium 102 已验证；Chrome 109、Edge 109、Firefox 115 ESR 亦可）。
3. 不需要服务器：入口 CSS/JS 已内联；`file://` 下直接播放相对路径的开场视频，视频缺失或无法播放时自动回退内置 SVG 开场；从标题页到游戏主流程均可使用。
4. 需要播放 `intro/first-person.mp4` 或需要局域网真实 LLM 时，请使用下面的 HTTP 托管或第二章的 Node 服务端。

> `file://` 模式为纯离线模式：没有 `/api`，不会发起真实 LLM/网络请求；存档与进度正常写入浏览器本地存储。

### 方式 A：IIS 7.5（可选，需 HTTP 或视频时）

1. 解压 `dist-win7.zip` 到例如 `C:\inetpub\wwwroot\agent-internals`（目录中应有 `index.html`、`intro\`、`README-win7.md`）。
2. IIS 管理器 → 添加网站：物理路径指向该目录，端口如 `8080`，默认文档 `index.html`。
3. 为该站点补 MIME（IIS 管理器 → MIME 类型）：
   - `.mp4` → `video/mp4`
   - `.js` / `.css` / `.json` / `.svg` / `.webp` / `.woff2` 等按需补充（单文件入口已内联 JS/CSS，不再依赖 `.js` MIME）
4. 浏览器打开 `http://localhost:8080/`。F12 → Network 确认 `index.html` 与 `intro/first-person.mp4` 为 200。

### 方式 B：Python 3.8（显式 MIME，可选）

单文件入口没有外部 JS/CSS，之前 `.js` 被注册表映射为 `text/plain` 导致页面空白的风险已不再影响打开游戏；如果要用 HTTP 托管并播放 MP4，建议使用下面显式声明 MIME 的脚本：

- 推荐使用上面的 IIS，或使用下面显式声明 MIME 的启动脚本；
- 仍想用 `python -m http.server` 时，按 F12 → Network 检查 `intro/first-person.mp4` 的 Content-Type；如不是 `video/mp4`，换用显式 MIME 方案。

把下面脚本保存为解压目录（与 `index.html` 同目录）里的 `serve-win7.py`，再执行 `python serve-win7.py`：

```python
# serve-win7.py：显式声明 MIME，避免 Windows 注册表把 .js 映射成 text/plain
import http.server
import os
import socketserver

os.chdir(os.path.dirname(os.path.abspath(__file__)))

class Handler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {
        **http.server.SimpleHTTPRequestHandler.extensions_map,
        '.js': 'application/javascript',
        '.mjs': 'application/javascript',
        '.css': 'text/css',
        '.json': 'application/json',
        '.svg': 'image/svg+xml',
        '.mp4': 'video/mp4',
        '.webp': 'image/webp',
        '.woff2': 'font/woff2',
    }

PORT = 8080
with socketserver.TCPServer(('127.0.0.1', PORT), Handler) as httpd:
    print('serving on http://127.0.0.1:%d/' % PORT)
    httpd.serve_forever()
```

浏览器打开 `http://127.0.0.1:8080/`。

### 浏览器

- 已验证 **奇安信可信浏览器 1.1.45966.52（Chromium 102.0.5005.200）**：`file://` 直接双击与 HTTP 根路径打开均正常。
- 推荐 **Chrome 109 / Edge 109**（Win7 最后支持版本）；**Firefox 115 ESR** 可运行。
- **Firefox 115 ESR** 可运行：CSS 已移除 `color-mix()` / `:has()` 依赖，并补齐 `-webkit-mask-image`、`-webkit-backdrop-filter`、`::-webkit-scrollbar` 等回退；习惯选项选中高亮（`is-selected`）、向量候选背景、标题遮罩、时间线滚动条在 Chrome 109 / Firefox 115 下均正常。
- **IE11 内核不支持**；奇安信请使用其 Chromium 内核（如“极速/Chromium 模式”），不要用 IE 兼容模式。
- 手工确认（Chrome 109 / Firefox 115 / 奇安信 Chromium 102）：打开标题页 → 开场/跳过 → 进入 L1 或沙盒 → 说话 / 工具 JSON 页签切换 → 触发一次效果窗（差异行与颜色）→ 打开概念卡、帮助与结算弹层（`Esc` 关闭后焦点回到触发按钮）→ 快速模式开关下动画减弱；`file://` 打开时 F12 无 CORS/JS 报错。

## 二、局域网 + 真实 LLM

Win7 只当浏览器客户端；在 **Win10+ / Linux** 主机运行游戏服务端（Node ≥ 20.6）：

```powershell
# 在 Win10+ / Linux 主机，进入项目目录（如 D:\LLM模拟器）
npm install                    # 或 npm ci
npm run build
Copy-Item .env.example .env    # Linux / macOS: cp .env.example .env
# 编辑 .env：填写 LLM_API_KEY 等；要让 Win7 访问，把 HOST=127.0.0.1 改为 HOST=0.0.0.0
npm start
```

服务端读取同目录 `.env`，同时托管 `dist/` 和 `/api`。Win7 浏览器打开 `http://<LAN主机IP>:8787/`。

### 关键配置

- 默认 `HOST=127.0.0.1` 只监听本机，只能在本机访问；从 Win7 访问必须显式改为 `HOST=0.0.0.0`（或该主机的局域网网卡 IP），重启 `npm start` 生效。服务**没有内置鉴权**，改为 `0.0.0.0` 后请只在可信局域网使用，不要暴露到公网（需要公网部署见主仓库 `deploy/cloud/README.md` 的 Nginx Basic Auth 方案）。
- `PORT` 默认 `8787`，改端口后防火墙规则与访问 URL 要同步修改。
- 防火墙放行（管理员 PowerShell）：
  ```powershell
  New-NetFirewallRule -DisplayName "Agent Internals 8787" -Direction Inbound -Protocol TCP -LocalPort 8787 -Action Allow -Profile Private
  ```
- 验证：
  1. 主机本地：`Invoke-WebRequest http://127.0.0.1:8787/api/health -UseBasicParsing`，响应 JSON 中 `llm.mode` 为 `live`（已配置 key）或 `fallback`（未配置/占位符 key）。
  2. Win7 浏览器：能打开 `http://<LAN主机IP>:8787/` 并进入标题页。
  3. 打不开时依次检查：`.env` 的 `HOST` 是否为 `0.0.0.0`、`npm start` 启动日志是否显示监听 `0.0.0.0:8787`、防火墙规则是否生效、主机与 Win7 是否同网段、端口是否被占用。
- `.env` 只放服务器本地（已 `.gitignore`）；不要把 key 写入 `src/`、README、发布包或提交记录，`.env.example` 只有占位符。换端点或换 key：改 `.env` 的 `LLM_BASE_URL / LLM_API_KEY / LLM_MODEL` 后重启 `npm start`。
- 局域网隔离时，可把 `LLM_BASE_URL` 指向局域网 Ollama / vLLM 等 OpenAI 兼容地址（`http://<host>:<port>/v1`），`LLM_API_KEY` 填任意占位（若本地服务不校验 key）。如前面还有 Nginx 等反向代理，按 `deploy/cloud/README.md` 配置 `TRUSTED_PROXIES` 并透传 `Host $http_host`、`X-Real-IP`、`X-Forwarded-For`、`X-Forwarded-Proto`。

### 超时、重试与上限（与服务端 / 客户端实现一致）

- `.env.example` 默认：`LLM_TIMEOUT_MS=60000`、`LLM_MAX_RETRIES=0`、`LLM_MAX_INPUT_CHARS=8000`、`LLM_MAX_OUTPUT_TOKENS=400`、`RATE_LIMIT_WINDOW_MS=60000`、`RATE_LIMIT_MAX=40`。
- 服务端最坏耗时 = `LLM_TIMEOUT_MS × (1 + LLM_MAX_RETRIES) + 250ms × LLM_MAX_RETRIES`（默认 60s）。
- 客户端建议回复默认超时 65s；超时/断网**不会**重试业务 POST（只有显式 5xx 且配置了重试时才重试）；客户端断开时服务端会取消上游请求；服务端默认并发上限 8。
- 用户模拟（`simulate-user`）在客户端有独立 **8s 硬上限**（玩法节奏，超时回退脚本台词且不重试）；调大 `LLM_TIMEOUT_MS` 只影响建议回复/服务端等待，不会放宽用户轮的 8s。
- 若调大 `LLM_TIMEOUT_MS` 或增加 `LLM_MAX_RETRIES`，请确认最坏耗时仍小于客户端 65s 预算（或同步调整客户端并重新构建），否则客户端会先回退。
- 限流按真实客户端 IP 与 `sessionId` 分池；超限返回 HTTP 200 + `ok:false` + `code:"rate_limited"` 与 `Retry-After`，客户端照常回退，不会崩溃。
- 使用 reasoning 模型时单次延迟可能较高；超时、限流、端点不可达、输出非法都会自动回退脚本/本地建议。服务端恢复 `live` 后客户端会自动恢复（只在 `live` 时缓存健康结果），无需改代码。

## 三、已知限制

- Win7 不能运行 Node 服务端（Node ≥ 20.6 不支持 Win7），所以单机模式没有真实 LLM；真实 LLM 必须有 Win10+ / Linux 主机提供 LAN 服务。
- 输出上限由 `LLM_MAX_OUTPUT_TOKENS` 控制（默认 400），输入上限由 `LLM_MAX_INPUT_CHARS` 控制（默认 8000）；超出会被裁剪/校验回退。
- 远程端点 / Key 失效、限流或断网时都会自动回退，不会崩溃。
- 工作台按 ≥1024px 宽设计（1024×768 及以上保持三栏与底部属性区，<1024px 仅显示静态提示）；运行阶段任务简报在左列展开，聊天流、徽章条、效果卡、输入区（动作台 + 完整编辑器 + 状态与执行按钮）、简报目标清单与上下文槽位均按内容自然高度完整展示，总高度超出视口时整页纵向滚动（单一页面滚动条，无嵌套内部滚动裁切）；不支持 IE11 与移动端。
- Chrome 109 / Firefox 115 的 CSS 回退已实现并有静态断言；原生 dialog 焦点陷阱与视觉节奏仍需按「浏览器」小节手工确认。
- 直接 `file://` 打开时会尝试播放 `intro/first-person.mp4`，缺失或无法播放时使用内置 SVG 开场；它没有真实 LLM `/api`；需要局域网 LLM 时请走 HTTP（IIS/Python 或第二章的 Node 服务）。

## 四、发布包重建与校验

仅在**重新构建**并执行下面打包步骤后，才能声明 `dist-win7.zip` 与当前 `dist` 一致。以下命令在 Win10+ 主机（PowerShell 4+）执行；Win7 上查看哈希可用 `certutil -hashfile <文件> SHA256`。

```powershell
# 1) 主仓常规构建（云端/本地服务用）；Win7 发布包使用单文件构建
npm --prefix D:\LLM模拟器 run build
npm --prefix D:\LLM模拟器-win7 run build:win7

# 2) 重新生成 Win7 发布包（dist 内容 + README-win7.md，不含其它文件）
$win7 = 'D:\LLM模拟器-win7'
$stage = Join-Path $env:TEMP 'agent-internals-win7-package'
if (Test-Path $stage) { Remove-Item -Recurse -Force $stage }
New-Item -ItemType Directory -Path $stage | Out-Null
Copy-Item -Recurse (Join-Path $win7 'dist\*') $stage
Copy-Item (Join-Path $win7 'README-win7.md') $stage
$zipPath = Join-Path $win7 'dist-win7.zip'
if (Test-Path $zipPath) { Remove-Item -Force $zipPath }
Add-Type -AssemblyName System.IO.Compression.FileSystem
$zip = [System.IO.Compression.ZipFile]::Open($zipPath, 'Create')
Get-ChildItem -Path $stage -Recurse -File | ForEach-Object {
  $rel = $_.FullName.Substring($stage.Length + 1).Replace('\', '/')
  [System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, $_.FullName, $rel) | Out-Null
}
$zip.Dispose()
```

```powershell
# 3) 校验：解压 zip，逐文件比对当前 dist 与包内 README 的 SHA256
Add-Type -AssemblyName System.IO.Compression.FileSystem
$win7 = 'D:\LLM模拟器-win7'
$verify = Join-Path $env:TEMP 'agent-internals-win7-verify'
if (Test-Path $verify) { Remove-Item -Recurse -Force $verify }
$zip = [System.IO.Compression.ZipFile]::OpenRead((Join-Path $win7 'dist-win7.zip'))
[System.IO.Compression.ZipFileExtensions]::ExtractToDirectory($zip, $verify)
$zip.Dispose()
$dist = Join-Path $win7 'dist'
Get-ChildItem $dist -Recurse -File | ForEach-Object {
  $rel = $_.FullName.Substring($dist.Length + 1)
  $a = (Get-FileHash $_.FullName -Algorithm SHA256).Hash
  $b = (Get-FileHash (Join-Path $verify $rel) -Algorithm SHA256).Hash
  "{0} {1}" -f ($(if ($a -eq $b) { 'OK' } else { 'DIFF' })), $rel
}
$docA = (Get-FileHash (Join-Path $win7 'README-win7.md') -Algorithm SHA256).Hash
$docB = (Get-FileHash (Join-Path $verify 'README-win7.md') -Algorithm SHA256).Hash
"README-win7.md {0}" -f ($(if ($docA -eq $docB) { 'OK' } else { 'DIFF' }))
```

- 包内条目应只包含：`index.html`（单文件，CSS/JS 已内联）、`intro/first-person.mp4`、`README-win7.md`。不得出现 `.env`、`.env.example`、`node_modules/`、源码、`docs/`、`.git/`，也不得出现旧 bundle（`assets/` 目录）。
- `index.html` 不应含外部 `<script src=...>` 或 `<link rel="stylesheet" ...>`；可以直接双击用 `file://` 打开。
- 验证新包不是旧构建（至少应命中 `quickMode`、`habitHistory`、`tokenWallet`、`mountedTools`、`code_subagent`、`今日挑战`、`专家模式`、`短训`、`知识收藏`、`collection-complete` 等功能串）：
  ```powershell
  Select-String -Path (Join-Path $win7 'dist\index.html') -Pattern 'quickMode','habitHistory','tokenWallet','mountedTools','code_subagent','今日挑战','专家模式','短训','知识收藏','collection-complete'
  ```
- 也检查本说明与发布包内没有内网 IP、实际端点和 API Key 等敏感信息。
