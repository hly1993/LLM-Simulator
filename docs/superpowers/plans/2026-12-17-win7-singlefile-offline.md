# Win7 单文件离线构建实施计划

## Goal
让 `dist-win7` 在 Win7 奇安信浏览器（Chromium 102）中，无论 `file://` 双击打开还是 HTTP 访问都不再全黑；保留主仓常规构建。

## Architecture / Tech Stack
Vite 6 + Rollup `inlineDynamicImports` + 自写 Node ESM 构建脚本，产物 `dist/index.html` 内联唯一 JS/CSS；`public/intro/first-person.mp4` 相对路径保留；不引入依赖。

## Spec
见 `docs/superpowers/specs/2026-12-17-win7-singlefile-offline-design.md`。

## Global Constraints
- 不改主仓 `npm run build`、不新增依赖、不改业务逻辑/测试数据；
- 同步 `D:\LLM模拟器-win7` 的脚本、`package.json`、`README-win7.md`；
- 不 commit/push；不触碰受保护文件。

## 步骤

1. **验证原型**：在 Win7 副本用临时配置执行一次 `inlineDynamicImports` + 内联 HTML 构建，确认 `file://` 在奇安信可运行；记录产物结构。预期：仅 `index.html` + `intro/first-person.mp4`。
2. **落地构建脚本**：新增 `scripts/build-win7-singlefile.mjs`：Vite `configFile:false` + `react()`，`base:'./'`，`cssCodeSplit:false`，`inlineDynamicImports:true`，单 JS/CSS；内联到 HTML（转义 `</script`/`</style`，使用函数替换避免 `$` 扫描）；清理中间产物，最终 `dist/index.html` + `intro/`。在 `package.json` 添加 `"build:win7": "node scripts/build-win7-singlefile.mjs"`；同步到 Win7 副本。
3. **Win7 打包流程**：在 Win7 副本运行 `npm run build:win7`；确认 dist 无 `assets/` 旧 chunk；更新 `README-win7.md`（目录结构、直接打开、重建与校验命令、条目/功能串扫描改为 index.html）；重新生成 `dist-win7.zip` 并校验 3 条目哈希。
4. **Win7 实测**：通过 SMB + PsExec 把 dist 放到 Win7 `C:\dsh_win7_debug\site`；QiAnXin CDP 验证 `file:///C:/dsh_win7_debug/site/index.html` 与 `http://127.0.0.1:8080/`：标题页/开场视频真实播放（currentTime 前进）、跳过、进入运行时、无相关异常；记录截图/错误。
5. **主仓验证**：主仓仅新增脚本/`build:win7`；运行既有测试/typecheck 与常规 `npm run build`（TEMP/TEMP 重定向），确认不被影响。同步文件并做 diff 检查（脚本、package.json；README-win7 仅在 Win7 副本）。
6. **收尾**：清理 Win7 临时目录/进程/防火墙规则（DSH_QA_9333/9334、Python server、Qax 进程、C:\dsh_win7_debug），删除本地临时调试文件；写报告到 `.superpowers/sdd/win7-singlefile/`；不 commit/push。

## Verification
- `npm run build:win7`（Win7）成功；`dist/index.html` 无 `<script src=`/`<link rel=stylesheet` 外链、包含功能串、无 `assets/` 残留；
- zip 3 条目 + dist/README 哈希一致；
- 奇安信 CDP `file://` 与 HTTP 页面 DOM 标题、开场/标题页、无未捕获异常；截图留证；
- 主仓与 Win7 `npm test`/`npm run typecheck`/`npm run build` 相关项按既有门禁通过（至少 typecheck + 受影响测试 + build；如改动仅为脚本/文档，说明范围）。
