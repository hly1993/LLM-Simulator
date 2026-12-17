# Win7 发布包单文件离线化（修复奇安信浏览器全黑）

- 日期：2026-12-17
- 状态：已确认修复方向，待实施
- 触发：用户反馈 `win7 dist` 在 Win7 电脑的奇安信可信浏览器打开全黑。

## 现象与根因（已在 Win7 虚拟机复现）

- 目标环境：Hyper-V `Win7`，Windows 7 SP1 x64；奇安信可信浏览器 `1.1.45966.52`，内核 `Chrome/102.0.5005.200`。
- 当前 `dist/index.html` 使用：
  - `<script type="module" crossorigin src="/assets/index-*.js">`
  - `<link rel="stylesheet" crossorigin href="/assets/index-*.css">`
- 在奇安信浏览器中通过本地 HTTP 根路径访问 **正常渲染**（标题页、开场、资源 200、无 JS 异常）。
- 直接双击 `dist/index.html`（`file://`）时：绝对路径 `/assets/*` 被解析为 `file:///C:/assets/*`，同时 ES module 外部脚本被 `file://` CORS 拦截，CSS/JS 均不加载；页面只剩深色 `color-scheme: dark` 底，表现为**全黑**。
- 同一问题也会在把 `dist/` 部署到站点子目录或服务器返回错误 JS MIME 时出现（资源路径/加载失败）。
- 验证：在奇安信浏览器中，`file://` 下的内联 `<script type="module">` 可直接执行；因此把单页应用打成「JS/CSS 内联进 index.html + 所有动态 import 内联 + 相对素材路径」的单文件即可同时兼容 `file://`、HTTP 根路径与子目录。

## 目标

1. 为 Win7 发布包新增 `scripts/build-win7-singlefile.mjs` 与 `npm run build:win7`，输出可单文件直接打开的 `dist/`：
   - `dist/index.html`：内联唯一 CSS 与唯一 JS（`inlineDynamicImports`，无按需 chunk、无外链 script/link）；
   - `dist/intro/first-person.mp4`：相对路径素材（保持外部文件，不内联大视频）；
   - 其余 public 资源按需保留。
2. 构建使用 `base: './'`，并将 `import.meta.env.BASE_URL` 相关路径（intro 视频、API 基址）变为相对路径；不改变应用功能与现有正常 `npm run build` 的云端/本地服务产物。
   `file://` 下直接渲染相对路径的 `<video src="./intro/first-person.mp4">`（不做 fetch HEAD）；视频缺失或播放失败时由 `onError` 回退到 SVG 开场。HTTP(S) 仍先 HEAD 探测。
3. Win7 打包流程改用 `npm run build:win7`；更新 `README-win7.md` 的包内容、直接打开说明、打包与校验步骤（条目由 assets chunks 变为 `index.html` + `intro/first-person.mp4` + `README-win7.md`）。
4. 同步到 `D:\LLM模拟器-win7`（脚本、`package.json` 的 `build:win7`、README-win7 更新），重建 Win7 `dist` 与 `dist-win7.zip`。
5. 在 Win7 奇安信浏览器中验证：`file://` 直接打开正常显示并播放开场视频（currentTime 前进）；视频缺失/失败时回退 SVG；HTTP 根路径访问正常；无新增 console error/未捕获异常（允许预期 favicon/离线 API 噪声）；切到标题与进入运行时可用。

## 非目标

- 不改动主仓正常 `npm run build` 的分包/部署结构，不改变云端部署产物与现有构建配置；
- 不新增依赖、业务功能、存档 schema、API 或测试数据；
- 不把 intro 视频 inline 进 HTML；
- 不支持 IE 内核（奇安信使用 Chromium 102 内核即可）。

## 验收

- `npm run build:win7` 在 Win7 副本成功；产物 `dist/index.html` 无外链 script/link、无残留 `assets/*.js` chunk、内联代码含当前功能串；
- `dist-win7.zip` 恰好 3 个条目（index.html、intro/first-person.mp4、README-win7.md），逐文件哈希与 Win7 dist 一致；
- Win7 奇安信（Chrome/102.0.5005.200，UA 含 Qaxbrowser）：
  - `file://` 双击打开显示标题页/开场而非全黑；
  - 本地 HTTP 根路径同样正常；
- `file://` 下开场视频可播放（readyState/currentTime 前进）、跳过/进入运行时/打开标题页无未捕获异常；有预期的离线 API/favicon 噪声需记录；
- 正常 `npm run build`（主仓与 Win7 的常规构建）不被 `build:win7` 影响，相关测试/typecheck 通过；所有改动同步到 Win7 仓且不 commit/push。
