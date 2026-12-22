# 游戏性审阅修复 · 三仓同步与发布产物记录

记录时间：`2026-12-22 22:52:28 +0800`（Asia/Shanghai，系统时间现取）

## 1. 同步范围与仓库/分支映射

本轮把《游戏性审阅报告》的四批修复与真实浏览器验收中追加的 UI/海报修复同步到同一 GitHub 仓库（`git@github.com:hly1993/LLM-Simulator.git`）的三条交付分支及本机对应工作副本：

| 交付分支 | 本机工作目录 | Git 远端约定 | 本轮代码/同步提交（已推送） |
|---|---|---|---|
| `main` | `D:\LLM模拟器` | `origin` → GitHub | `49ba02ca246dfec947f9ff7fcd6539eb7327321f` |
| `win7` | `D:\LLM模拟器-win7` | `github` → GitHub；`origin` → 本地主仓 `D:/LLM模拟器` | `4e82a4ca9c456a16a77c91b070a0789ba7251fd4` |
| `linux` | `D:\LLM模拟器-linux` | `github` → GitHub；`origin` → 本地主仓 `D:/LLM模拟器` | `a4c616eb3c030c26a1894c4b59d1802323107268` |

分支树差异约定：

- `win7` = `main` + Win7 专属文件（`README-win7.md`、`.superpowers/sdd/chat-squeeze-fix/win7-repro-after.json`、`.superpowers/sdd/workbench-natural-flow/playthrough/win7-playthrough-1072x879@1.5.json`）；公共源码、`README.md`、海报、测试与 `main` 完全一致。
- `linux` = `main` + 分支专属 `README-linux.md` + `packaging/linux/install_desktop.sh`、`packaging/linux/start.sh` 的 `100755` 可执行位；公共源码、`README.md`、海报、测试与 `main` 完全一致（本轮同时补齐了此前未同步到 `linux` 的 `cbf118b` 自然高度工作台与 `2e95535` 主仓打包布局）。
- 远端 `linux` 分支此前在 GitHub 尚不存在，本轮由 `git push -u github linux` 创建，本地 `linux` 上游设为 `github/linux`（与 `win7` 跟踪 `github/win7` 一致）。
- 本记录文件随后以 `docs: record gameplay review sync hashes and branch commits` 提交并同步到三条分支推送。

## 2. 各仓门禁与产物校验

三仓均独立执行并通过：

- `npm run typecheck`（client / server / node 三套 tsconfig）、`npm run lint`、`npm run test`（客户端 122 文件 / **1378** 通过，服务端 18 文件 / **186** 通过）。
- 主仓：`npm run build`（常规分包生产构建，`dist/`）+ 海报全量重渲 `node posters/render.mjs`（10 行 `OK`，仅 01/02/03 PNG 变更）；生产构建真实 headless Edge E2E（A 主线连续性与首屏几何 / B L3 口误更正 PASS 但丢零幻觉徽章 / C L5 自然流程 93 分 3★）全部硬断言通过。
- Win7 仓：`npm run build:win7` 生成单文件 `dist/index.html`；`dist-win7.zip` 按 `README-win7.md` 规范打包并解压逐文件比对 SHA-256（3 个条目全 `OK`，无外部 `<script src>` / `<link rel="stylesheet">`，含 `归还预支`/`继续主线` 等新特性串）；headless Edge 经 `file://` 直接打开 `dist/index.html` 成功挂载标题页与「开始主线任务」。
- Linux 仓：`npm run build:linux` 生成 `.run` 安装包；`npm run smoke:linux` **7/7 全部 PASS**（`--help`/非法前缀守卫、临时前缀安装、启动本地服务并验证 HTTP、覆盖升级保留 `.env`、卸载清理、损坏载荷 sha256 拒绝）。

## 3. 发布产物哈希（本地产物不入 git，保留在各自工作目录）

### Win7（目录 `D:\LLM模拟器-win7`）

| 文件 | 字节数 | SHA-256 |
|---|---|---|
| `dist/index.html` | 912,670 | `e02eedcb35aee1da92c7e5e38cb40a80ddb4660f75595ccbe8dd0bc9268323b9` |
| `dist/intro/first-person.mp4` | 7,383,530 | `1810cc59820cfea9bf00b3ea4277c00106c99653b8dc853d6f5615ac17e20616` |
| `README-win7.md` | 18,718 | `883ad343ef956531ae4822eb826d84f01cc0faf57a94cc79de1cdf6856919bee` |
| `dist-win7.zip` | 7,663,975 | `f8f7eacade52ddf522a18c0d4b1184371363f1fdf819c9759a3acc30319a35cb` |

本记录文件位于 `.superpowers/sdd/`，不改动 `README-win7.md`、也不进入 `dist-win7.zip` 与 `.run` 安装包，因此上方产物哈希在记录提交后保持不变。

### Linux（目录 `D:\LLM模拟器-linux`）

| 文件 | 字节数 | SHA-256 |
|---|---|---|
| `dist-linux/Agent-Internals-Setup-2.0.0-linux.run` | 7,752,592 | `58a86a684f1a6c8ff410a47884189c43f4aeda20a12621a960a91f0be2ead19c` |

安装包内载荷 `payload sha256`：`6c4b4eb018eeb50623d2dad7d57840083d9edd415ec497cc30d08ffb4b8e821c`（安装前头部自校验，且冒烟第 6 步验证损坏载荷被拒绝）。
