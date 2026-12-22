# 《Agent 内部 2.0》Linux 发布仓（linux 分支）

本仓是《Agent 内部 2.0》的 Linux 发布仓库，参照 `pycode-agent-linux` 的 Linux 交付约定：以 **POSIX sh 自解压单文件 `.run` 安装包**（shell 头 + xz 压缩 tar 载荷）作为默认交付物，免 root 安装到 `$HOME/Agent-Internals`，支持 `--prefix` / `--yes` / `--console` / `--no-desktop`，重跑即升级并保留配置，安装后注册桌面/开始菜单快捷方式并生成 `uninstall.sh`。

- 分支：`linux`
- 与主仓同步的公共源码基线：`main`（`origin` 指向本地主仓 `D:/LLM模拟器`，`github` 指向 `git@github.com:hly1993/LLM-Simulator.git`）
- 包内完整使用说明：`packaging/linux/README-linux.md`（打包时复制为安装根的 `agent-internals/README-linux.md`）
- 产物目录：`dist-linux/`（已加入 `.gitignore`，由 `npm run build:linux` 生成并保留在工作树用于交付）

## 发布包内容

```text
dist-linux/
  Agent-Internals-Setup-2.0.0-linux.run    # 自解压安装包（默认交付物）
  Agent-Internals/                         # 与安装包同源的解包安装根
    agent-internals/
      start.sh                             # 默认启动本地 Node 服务；无可用 Node 时回退离线
      server.mjs                           # 本地服务单文件（Node.js >= 20.6，托管 dist/ 与 /api/*）
      dist/index.html                      # 单文件客户端（CSS/JS 已内联，可 file:// 直接打开）
      dist/intro/first-person.mp4          # 开场视频（相对路径；缺失/失败回退 SVG）
      .env.example                         # 真实 LLM 配置模板
      README-linux.md                      # 包内完整说明
    install_desktop.sh                     # 桌面/开始菜单/图标注册脚本
    app_logo.png                           # 应用图标（256×256 PNG）
```

安装包头部记录 `APP_NAME`、`APP_VERSION`、`INSTALL_SIZE`、`PAYLOAD_SHA256`；安装前校验载荷 sha256，拷贝损坏或被篡改的包会被拒绝安装。发布包**不含** `.env`、API Key、`node_modules/`、源码、`docs/`、`.git/`。

## 快速使用

```bash
sh dist-linux/Agent-Internals-Setup-2.0.0-linux.run
# 静默安装/指定目录/跳过桌面快捷方式：
sh dist-linux/Agent-Internals-Setup-2.0.0-linux.run --yes --console --prefix "$HOME/Agent-Internals" --no-desktop
```

默认安装到 `$HOME/Agent-Internals`（免 root），安装完成后可：

- 双击桌面/开始菜单的「Agent 内部 2.0」图标（`Terminal=true`，终端内前台运行 `start.sh`，`Ctrl+C` 停止本地服务，同时自动打开浏览器）；
- 或直接运行：

```bash
"$HOME/Agent-Internals/agent-internals/start.sh"
```

启动脚本行为：

1. 系统有 Node.js >= 20.6 时启动内置 `server.mjs`（默认 `127.0.0.1:8787`，端口被占用时自动顺延到后续空闲端口），并尝试用 `xdg-open` / `gio` / `$BROWSER` 打开浏览器；
2. 未配置 `LLM_API_KEY`（或为占位符）时服务处于 `fallback` 模式：脚本台词与本地候选建议，玩法、计分、星级、徽章与复盘完整可玩；
3. 没有 Node.js 或版本低于 20.6 时自动切换离线模式，直接打开 `agent-internals/dist/index.html`（`file://`）；
4. 支持 `--offline`、`--no-open`、`--port PORT`、`--help`；`HOST` / `PORT` 也可由环境变量或 `agent-internals/.env` 提供。

### 接入真实 LLM（可选）

```bash
cd "$HOME/Agent-Internals/agent-internals"
cp .env.example .env
chmod 600 .env
# 编辑 .env：填写 LLM_API_KEY（按需修改 LLM_BASE_URL / LLM_MODEL）
./start.sh
curl -fsS http://127.0.0.1:8787/api/health   # llm.mode=live 表示生效，fallback 表示未配置/占位符
```

- 默认 provider 为 OpenAI 兼容接口（`https://api.deepseek.com/v1`，模型 `deepseek-chat`），也可指向本机 Ollama / vLLM。
- 超时/重试预算：默认 `LLM_TIMEOUT_MS=60000`、`LLM_MAX_RETRIES=0`；客户端建议回复 65s、用户模拟独立 8s 硬上限；超时/限流/异常自动回退。
- 局域网访问：`HOST=0.0.0.0 ./start.sh`（或 `.env` 设置 `HOST=0.0.0.0`），访问 `http://<局域网IP>:8787/`。服务无内置鉴权，仅限可信局域网，公网部署见主仓 `deploy/cloud/`。

## 升级、卸载与桌面入口

- **升级**：对新版本 `.run` 用同一 `--prefix` 重跑（交互确认或 `--yes`）；自动停止从该安装根运行的旧本地服务，保留 `agent-internals/.env`，整树备份并在失败/中断时回滚。
- **卸载**：`"$HOME/Agent-Internals/uninstall.sh"`（确认 `y`）；校验 `.agent-internals-install-root` 标记，校验安装根未移动/复制，停止旧服务，只删除 `Exec=` 指向本安装根的桌面/菜单入口与图标，最后删除安装目录。浏览器 `localStorage` 存档不随卸载删除。
- **桌面入口**：安装器默认运行 `install_desktop.sh`；`--no-desktop` 或安装到临时目录（`/tmp`、`/var/tmp`、`$TMPDIR`）时跳过，之后可手动运行 `$HOME/Agent-Internals/install_desktop.sh` 注册。
- **安装根守卫**：拒绝直接安装到 `/`、家目录根、系统关键目录，以及非空且不是既有安装目录的路径；拒绝 root/sudo 运行（确需系统目录时 `ALLOW_ROOT=1 sh ... --prefix <目录>`）。

## 构建与验证

构建机需要 Node.js >= 20.6 与 `xz` 命令（xz-utils）：

```bash
npm ci
npm run build:linux    # 客户端类型检查 → 单文件客户端 → esbuild 服务端 → 归集安装根 → xz 打包 .run
npm run smoke:linux    # 临时前缀安装 / 启动本地服务并访问 health+首页 / 升级保留 .env / 卸载 / 损坏包拒绝 / 非法前缀拒绝
```

在 Linux 目标机（含银河麒麟/UOS 等常见桌面）上的运行要求：

- 安装器：POSIX `sh`、`tar`、`xz`（`xz-utils`）、常见 coreutils；启动脚本需要 Bash；
- 浏览器：Chrome / Chromium / Edge >= 109 或 Firefox >= 115 ESR；界面按 >= 1024px 设计，不支持移动端；
- 仅离线模式不需要 Node.js；真实 LLM 需要 Node.js >= 20.6 与 `.env` 中的 key。

开发期（Windows 主机）可直接用 Git Bash 执行 `sh <包>.run ...` 与 `npm run smoke:linux` 做等价冒烟；目标交付仍面向 Linux。

## 与主仓的同步约定

- 公共源码（`src/`、`server/`、`shared/`、测试与主 README）随主仓 `main` 更新同步到本仓 `linux` 分支；
- Linux 专属内容包括：`packaging/linux/`（安装器头模板、启动脚本、桌面注册脚本、图标、包内 README）、`scripts/build-linux-release.mjs`、`scripts/smoke-linux-package.mjs`、`README-linux.md` 以及 `package.json` 的 Linux 构建脚本与 esbuild 固定版本；
- 修改打包脚本、安装器模板或桌面脚本后，重新执行 `npm run build:linux && npm run smoke:linux`，并重新生成 `dist-linux/` 产物；`dist-linux/` 不入库。

## 已知限制

- 交付形式为 `.run` 自解压安装包 + 解包安装根，不提供图形化安装向导、AppImage 或 `.deb`；`--console` 为兼容参数，安装过程为命令行。
- 离线模式（无 Node、`--offline` 或直接打开 `index.html`）没有真实 LLM `/api`；玩法、计分、星级、徽章与复盘完全一致，但与 HTTP 来源的浏览器存档互不共享。
- 快捷方式依赖绝对路径；移动安装目录后需重新运行 `install_desktop.sh`，且 `uninstall.sh` 会因安装根标记不匹配而拒绝卸载。
- 局域网模式无内置鉴权，公网部署需自行加反向代理与访问保护。
- 不支持移动端布局（<1024px 仅静态提示）、IE 内核、多语言与真实代码执行/网络检索；所有工具结果都是关卡声明的模拟结果。
