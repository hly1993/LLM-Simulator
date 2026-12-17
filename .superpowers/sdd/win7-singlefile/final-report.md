# Win7 奇安信浏览器全黑修复 · 最终报告

- 日期：2026-12-17
- 范围：Win7 发布包（`D:\LLM模拟器-win7`）与主仓同步（构建脚本、构建命令、`IntroSequence` 的 file:// 视频直接加载策略、测试、文档）
- 状态：**PASS**；未 commit / 未 push

> 后续更新（2026-12-17）：工作台矮视口高度修复后已重新构建 Win7 单文件 dist 与 zip；最新包哈希见 `.superpowers/sdd/workbench-height-fix/final-report.md`。本报告的 index/zip 哈希为视频修复当时的历史记录。

## 1. 根因（已在 Win7 虚拟机实测）

- 环境：Hyper-V `Win7`，Windows 7 SP1 x64；奇安信可信浏览器 `1.1.45966.52`，内核 **Chrome/102.0.5005.200**（UA 含 `Qaxbrowser`）。
- 旧 `dist/index.html` 使用 `<script type="module" crossorigin src="/assets/index-*.js">` 与 `<link rel="stylesheet" href="/assets/index-*.css">`。
- 根路径 HTTP 托管（本地 Python）访问时页面正常；**直接双击 index.html（file://）** 时：
  - `/assets/*` 被解析为 `file:///C:/assets/*`；
  - `file://` 的外部 ES module 脚本／样式被 CORS 拦截；
  - CSS/JS 均不加载，只剩 `meta color-scheme=dark` 的深色底 → 用户看到的“全黑”。
  - 证据：`file://` 下 `rootChildren=0`，console 报 CORS blocked 与 404；HTTPS/HTTP 根路径下同页面正常。
- 另外，`file://` 下 `IntroSequence` 对本地视频做 `fetch(..., {method:'HEAD'})` 会被 CORS 拦截并产生噪声（被 `shouldProbeIntroVideo` 跳过时又会导致视频不播放、回退 SVG）。最终改为：`file://` 直接渲染相对路径 `<video src="./intro/first-person.mp4">`（不做 fetch HEAD）；缺失/播放失败由 `onError` 回退 SVG。HTTP(S) 仍先 HEAD 探测再加载。

## 2. 修复内容

### 主仓与 Win7 仓同步改动
| 文件 | 改动 |
|---|---|
| `scripts/build-win7-singlefile.mjs`（新增，两仓一致） | Win7 专用单文件构建：Vite + React，`base:'./'`、`inlineDynamicImports:true`、`cssCodeSplit:false`；把唯一 JS/CSS 内联进 `dist/index.html`，保留相对路径 `intro/first-person.mp4`；清除旧 dist，不产出 `assets/` chunk；构建时 TEMP/TMP 指向工作区内临时目录并在 finally 清理 |
| `package.json`（两仓一致） | 新增 `"build:win7": "tsc -p tsconfig.json --noEmit && node scripts/build-win7-singlefile.mjs"`；常规 `npm run build` 保持分包产物不变 |
| `src/ui/components/IntroSequence.tsx` | 新增 `introVideoLoadMode(protocol)`：`file:` 返回 `direct`，直接渲染视频（不 HEAD 探测）；HTTP(S) 返回 `probe`；视频缺失/失败由既有 `onError` 回退 SVG |
| `tests/ui/intro.test.tsx` | 新增协议加载策略单元测试（file=direct、http/https=probe）；两仓单测同步 |
| `docs/superpowers/specs/2026-12-17-win7-singlefile-offline-design.md`、`docs/superpowers/plans/2026-12-17-win7-singlefile-offline.md` | 本次规格与计划（两仓同步） |

### Win7 仓专属
| 文件/产物 | 改动 |
|---|---|
| `README-win7.md` | 改为推荐直接双击 `index.html`；说明单文件离线结构、`file://` 视频回退/无 `/api`、奇安信 Chromium 102 已验证；更新 HTTP/IIS/Python 可选方式、打包与校验步骤（3 个条目、feature 串扫描 `dist/index.html`） |
| `dist/` | 用 `npm run build:win7` 重建：`index.html` 885,852 bytes + `intro/first-person.mp4` 7,383,530 bytes；无 `assets/` |
| `dist-win7.zip` | 重新打包并校验：**3 个条目**（`index.html`、`intro/first-person.mp4`、`README-win7.md`），7,656,374 bytes；README 已包含直接播放开场视频的说明 |

### 产物哈希
- `dist-win7.zip` SHA-256：`9245CDE83B39BC7F0C9702A2272F7E35C91B830981379B1A6003BE5E94F3AF55`
- `dist/index.html` SHA-256：`8F351071E55F1E828A1EFAE6212F6A94AE5623423660B0DA6C6847B22B38FEAC`
- `intro/first-person.mp4` SHA-256：`1810CC59820CFEA9BF00B3EA4277C00106C99653B8DC853D6F5615AC17E20616`
- `README-win7.md` SHA-256：`866BA38FFF2952E464F23E86782251B132091D0AC267068B9D77BEE0EE0C8697`
- zip 内 3 条目与 Win7 `dist/` + `README-win7.md` 逐文件哈希一致；`index.html` 无外部 `script src` / `stylesheet link`，含全部功能串；无 `assets/` 目录。
- 性能/体积：内联 JS 716,061 字符、内联 CSS；`index.html` 约 865 KiB；intro 视频保持外置。

## 3. 验证

### 自动门禁
- 主仓：`npm run typecheck:client` 通过；`npm run test:client` **118 files / 1279 tests** 通过；常规 `npm run build`（TEMP 重定向）通过，仍输出原分包产物（`/assets/index-*.js` 等）。
- Win7 仓：`npm run typecheck:client` 通过；`npm run test:client` **118 files / 1279 tests** 通过；`npm run build:win7`（含 tsc）通过。

### Win7 奇安信实测（QiAnXin Chromium 102，CDP）
测试脚本：`.superpowers/sdd/win7-singlefile/qax-final-qa.mjs`（全流程）、`qax-video-qa.mjs`（开场视频）；结果：`qa-results.json`、`video-qa-results.json`；截图：`file-intro.png`、`file-title.png`、`file-workbench.png`、`http-*.png`、`file-video.png`。

- **file://** `file:///C:/dsh_win7_debug/site/index.html`：
  - 标题页、开场视频渲染；单内联 `<script type="module">`，无外部 link/script；
  - **开场视频真实播放**：`data-media="video"`，`currentTime` 从 1.45s 前进，`readyState=4`，`paused=false`，分辨率 1920×1080，无 error；视频源为 `file:///.../intro/first-person.mp4`；
  - 点击 SKIP 进入标题，点击「进入运行时」进入工作台；无 console error、无未捕获异常、无 Log error；
  - 网络请求只有 index.html 与 `intro/first-person.mp4`；无 API 请求。
- **HTTP 根路径** `http://127.0.0.1:8080/?final=1`（Python 3.8 本地静态托管）：
- 单内联 script、无外部样式；标题/开场视频/跳过/进入工作台均通过；视频 `readyState=4`、`paused=false`、`currentTime` 前进（1920×1080）；
- 请求只有 index.html、`intro/first-person.mp4`（200, video/mp4）、favicon.ico（预期 404）；console/异常 0；仅 favicon 404 的 Log error 1 条（既有噪声）。
- 实测确认：旧版在同样 `file://` 条件下 rootChildren=0、全黑并报 CORS/404；新版 file:// 正常。

### 清理
- 已停止 Win7 侧奇安信测试进程、Python 静态服务器、CDP 转发进程；关闭端口 9333/9334/8080；移除临时防火墙规则 `DSH_QA_9333`/`DSH_QA_9334` 与 portproxy 记录；删除 `C:\dsh_win7_debug`、临时 marker 文件；未在 Win7 留下测试文件。
- 主机临时调试目录（`chromium-83-repro`、PSTools、qax-history.sqlite、`.superpowers/win7-qax-debug`）已清理；保留 `.superpowers/sdd/win7-singlefile/` QA 证据。
- 备注：测试期间通过 SMB + PsExec（SYSTEM）执行远端命令；清理后曾观察到 `PSEXESVC` 服务残留，已尝试停止/删除；无可达 CDP/测试端口。

## 4. 限制与后续
- `file://` 模式没有真实 LLM `/api`；开场会直接播放 `intro/first-person.mp4`，缺失或无法播放时回退 SVG。需要局域网真实 LLM 时，使用 HTTP 托管（Win7 单文件可经 IIS/Python）或第二章的 Node 服务端（主仓常规 dist）。
- 只验证 Chromium 内核（奇安信 1.1.45966.52 / Chromium 102、Chrome 109、Edge 109、Firefox 115 既有覆盖）；IE 内核不支持。
- 主仓常规 `npm run build` 产物与云端部署结构未改变；Win7 发布包使用新增 `npm run build:win7`。
- 未 commit / 未 push；`posters/` 未触碰。
- 文档同步：两仓 `package.json`、`scripts/build-win7-singlefile.mjs`、`src/ui/components/IntroSequence.tsx`、`tests/ui/intro.test.tsx` 与 spec/plan 已同步；`README-win7.md` 仅存在 Win7 仓。
