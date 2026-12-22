# 《Agent 内部 2.0》Linux 版说明

本包参照 `pycode-agent-linux` 的 Linux 交付约定：**POSIX sh 自解压单文件 `.run` 安装包**（shell 头 + xz 压缩 tar 载荷），免 root 安装到用户目录，支持 `--prefix` / `--yes` / `--console` / `--no-desktop`，重跑即升级并保留配置，安装后注册桌面/开始菜单快捷方式，并生成 `uninstall.sh`。

## 交付物

| 文件/目录 | 说明 |
|---|---|
| `Agent-Internals-Setup-<版本>-linux.run` | 自解压安装包（默认交付物，单文件） |
| `Agent-Internals/` | 与安装包同源的解包安装根，可检查内容或绿色运行 |

安装包头部记录 `APP_NAME`、`APP_VERSION`、`INSTALL_SIZE`（解压后文件总字节数）与 `PAYLOAD_SHA256`；安装前会校验载荷 sha256，拷贝损坏或被篡改的包会被拒绝安装。载荷为 `xz` 压缩 tar，需要系统提供 `xz`（`xz-utils`，主流 Linux / 麒麟 / UOS 默认自带）。

### 安装参数

```bash
sh Agent-Internals-Setup-2.0.0-linux.run              # 交互确认，桌面会话默认注册快捷方式
sh Agent-Internals-Setup-2.0.0-linux.run --yes        # 静默安装/升级（升级引导、批处理）
sh Agent-Internals-Setup-2.0.0-linux.run --console --prefix "$HOME/Agent-Internals" --no-desktop
```

| 选项 | 作用 |
|---|---|
| `--prefix DIR` | 安装根目录，默认 `$HOME/Agent-Internals`；支持 `~/...` 与相对路径 |
| `--yes` / `-y` | 免交互确认，非交互环境（stdin 不是终端）必须显式传入 |
| `--console` | 命令行安装（本包只提供命令行安装，保留该参数兼容 `.run` 用法） |
| `--no-desktop` | 跳过桌面快捷方式、开始菜单与图标注册 |
| `--help` / `-h` | 显示帮助 |

安装器有意不提供图形化安装向导；当前 `.run` 为命令行安装流程。

### 安装行为

- **免 root**：默认安装到 `$HOME/Agent-Internals`；检测到 root/sudo 会拒绝运行（确需系统目录时用 `ALLOW_ROOT=1 sh ... --prefix <目录>`）。
- **安装根守卫**：拒绝直接安装到 `/`、家目录根、系统关键目录，以及非空且不是既有安装目录的路径（通过 `.agent-internals-install-root` 标记识别）。
- **整树备份与失败回滚**：先解压到同文件系统暂存目录，再把既有安装目录整体移到备份位、换入新树；失败或中断会恢复原安装。
- **升级保留配置**：对既有安装重跑即原地升级，自动保留 `agent-internals/.env`，并先停止从本安装根运行的旧本地服务。
- **临时目录保护**：安装到 `/tmp`、`/var/tmp` 或 `$TMPDIR` 下时自动跳过桌面/菜单注册（避免覆盖正式安装入口），仍可通过后续手动运行 `install_desktop.sh` 注册。
- **卸载脚本**：安装后在安装根生成 `uninstall.sh`。

## 快速开始

```bash
sh Agent-Internals-Setup-2.0.0-linux.run
```

按提示确认后，默认安装到 `$HOME/Agent-Internals`。安装完成会尝试运行 `install_desktop.sh` 注册桌面/开始菜单图标；也可直接运行：

```bash
"$HOME/Agent-Internals/agent-internals/start.sh"
```

启动脚本行为：

1. 系统有 **Node.js >= 20.6** 时，后台托管 `dist/` 与 `/api/*`（默认 `127.0.0.1:8787`），并尝试用 `xdg-open` / `gio` / `$BROWSER` 打开浏览器；终端按 `Ctrl+C` 停止服务。
2. 未配置 `LLM_API_KEY`（或仍是占位符）时服务处于 `fallback` 模式：使用确定性脚本台词与本地候选建议，玩法、计分、星级、徽章与复盘完整可玩，且不会向外部发起 LLM 请求。
3. 没有 Node.js 或版本低于 20.6 时自动切换离线模式，直接打开 `agent-internals/dist/index.html`（`file://`）；此时没有真实 LLM `/api`。
4. 指定端口被占用时，脚本会在后续 20 个端口内寻找空闲端口并打印实际地址。

`start.sh` 选项：

| 选项 / 环境变量 | 作用 |
|---|---|
| `--offline` | 强制离线：不启动本地服务，直接打开 `dist/index.html` |
| `--no-open` | 不自动打开浏览器，只打印访问地址 / 入口路径 |
| `--port PORT` | 指定端口；优先级：`--port` > `PORT` 环境变量 > `.env` 的 `PORT` > `8787` |
| `HOST` 环境变量 / `.env` 的 `HOST` | 服务监听地址，默认 `127.0.0.1` |
| `--help` | 显示帮助 |

### 直接离线打开

浏览器直接打开 `agent-internals/dist/index.html` 也可完整游玩：单文件入口已内联 JS/CSS，`file://` 下可加载相对路径的开场视频，视频缺失或播放失败时回退内置 SVG 开场。离线模式没有 `/api`，不会发起真实 LLM 请求；存档写入当前页面的浏览器 `localStorage`。

> 通过 `start.sh` 的 HTTP 地址（`http://127.0.0.1:端口/`）游玩与通过 `file://` 打开属于不同浏览器来源，两边的存档互不共享；请固定使用同一种入口。

## 接入真实 LLM（可选）

真实 LLM 由安装包内的本地 Node 服务提供，key 只保存在本机 `.env` 中：

```bash
cd "$HOME/Agent-Internals/agent-internals"
cp .env.example .env
chmod 600 .env
# 编辑 .env：至少填写 LLM_API_KEY（按需修改 LLM_BASE_URL / LLM_MODEL）
./start.sh
```

- 默认 provider 为 OpenAI 兼容接口（`https://api.deepseek.com/v1`，模型 `deepseek-chat`），可改为其它兼容端点；局域网隔离时也可指向本机 Ollama / vLLM。
- 启动后验证：

```bash
curl -fsS http://127.0.0.1:8787/api/health
```

返回 JSON 中 `llm.mode` 为 `live` 表示已配置可用 key；为 `fallback` 表示未配置或 key 是占位符。健康检查不会返回 key、完整 URL 或堆栈。

- 超时与预算：`.env.example` 默认 `LLM_TIMEOUT_MS=60000`、`LLM_MAX_RETRIES=0`；客户端建议回复默认 65 秒超时，用户模拟有独立 8 秒硬上限。超时、限流、端点不可达或输出非法时自动回退脚本台词/本地建议。
- 限流默认 `RATE_LIMIT_MAX=40 / 60000ms`，按真实客户端 IP 与 `sessionId` 分池计数。
- `.env` 在升级安装时自动保留；发布包不包含 `.env`、API Key 或任何真实凭据。

### 局域网访问

默认只监听 `127.0.0.1`。需要从局域网其它设备访问时：

```bash
HOST=0.0.0.0 "$HOME/Agent-Internals/agent-internals/start.sh"
# 或在 agent-internals/.env 中设置 HOST=0.0.0.0 后正常启动
```

然后访问 `http://<本机局域网 IP>:8787/`，并确认防火墙放行对应端口。

> 服务没有内置登录鉴权，也默认不启用 HTTPS。改为 `0.0.0.0` 后请只在可信局域网使用，不要直接暴露到公网；公网部署请参考主仓库 `deploy/cloud/` 的 Nginx Basic Auth 方案。

## 安装目录结构

```text
$HOME/Agent-Internals/                 # 安装根（--prefix 可改）
  agent-internals/                     # 应用本体
    start.sh                           # 启动脚本
    server.mjs                         # 本地服务单文件（Node.js >= 20.6）
    dist/index.html                    # 单文件客户端（CSS/JS 内联）
    dist/intro/first-person.mp4        # 开场视频（相对路径素材）
    .env.example                       # LLM 配置模板
    .env                               # 仅用户创建时存在，升级保留
    README-linux.md                    # 本说明
  install_desktop.sh                   # 桌面/开始菜单/图标注册脚本
  app_logo.png                         # 应用图标
  uninstall.sh                         # 安装时生成的一键卸载脚本
  .agent-internals-install-root        # 安装根标记（卸载/升级校验）
```

## 桌面快捷方式

安装器默认在安装完成后调用 `install_desktop.sh`：

- 菜单入口：`~/.local/share/applications/agent-internals.desktop`
- 桌面快捷方式：`~/桌面/Agent-Internals.desktop`（英文环境为 `~/Desktop/...`，优先按 `xdg-user-dir DESKTOP` 定位）
- 用户图标：`~/.local/share/icons/hicolor/256x256/apps/agent-internals.png`
- 安装根内保留本地启动器：`Agent-Internals/agent-internals.desktop`

快捷方式设置 `Terminal=true`：双击后会打开终端并启动 `start.sh`（本地服务在前台运行，`Ctrl+C` 停止，同时自动打开浏览器）；不需要本地服务时，可在终端运行 `start.sh --offline` 纯离线打开。首次双击若桌面提示「不受信任的启动器」，选择「信任/允许启动」即可。

使用 `--no-desktop` 或安装到临时目录时不会注册入口；之后需要时手动执行：

```bash
"$HOME/Agent-Internals/install_desktop.sh"
```

## 升级与卸载

### 升级

使用新版本 `.run` 对同一 `--prefix` 重新执行即可：

```bash
sh Agent-Internals-Setup-<新版本>-linux.run --yes --prefix "$HOME/Agent-Internals"
```

- 自动停止从该安装根运行的旧本地服务；
- 保留既有 `agent-internals/.env`；
- 成功后替换应用文件并更新快捷方式；任何一步失败会恢复安装前整树；
- 浏览器 `localStorage` 中的存档不受升级影响。

### 卸载

```bash
"$HOME/Agent-Internals/uninstall.sh"
```

卸载脚本会：

- 校验 `.agent-internals-install-root` 标记，拒绝在脚本被移动/复制或目录改名后误删其它目录；
- 停止从本安装根运行的本地服务；
- 仅删除 `Exec=` 指向本安装根的桌面/菜单入口（不误删其它安装创建的入口或图标）；
- 确认后删除整个安装目录。

卸载不会删除浏览器 `localStorage` 中的游戏存档；需要彻底清理时，在浏览器站点设置中清除对应来源的数据。

## 系统要求

- Linux 桌面发行版，安装器只依赖 POSIX `sh`、`tar`、`xz`（`xz-utils`）与常见 coreutils；启动脚本需要 Bash（`/dev/tcp` 端口探测）。
- 客户端为静态网页与纯 JS 服务包，不依赖特定 CPU 架构；本地服务通过 `node server.mjs` 运行，需要 Node.js >= 20.6（仅离线模式不需要 Node.js）。
- 桌面浏览器：Chrome / Chromium / Edge >= 109 或 Firefox >= 115 ESR；界面按 >= 1024px 设计，小于 1024px 只显示静态提示，不支持移动端。

## 从源码重建与校验（开发/发布）

在项目根目录执行：

```bash
npm ci
npm run build:linux
npm run smoke:linux
```

构建机需要 `xz` 命令（xz-utils），以及 Node.js >= 20.6。`npm run build:linux` 会：

1. 类型检查客户端并把客户端打成单文件 `dist/index.html`（保留相对路径开场视频）；
2. 用 esbuild 把服务端打成单文件 `server.mjs`；
3. 归集安装根预览 `dist-linux/Agent-Internals/`（`agent-internals/` + `install_desktop.sh` + `app_logo.png`）；
4. 生成 ustar 载荷并用 `xz -9` 压缩，把头部版本/大小/`PAYLOAD_SHA256` 写入模板，输出 `dist-linux/Agent-Internals-Setup-<版本>-linux.run`。

`npm run smoke:linux` 会自动定位最新 `.run`，在临时前缀执行并验证：

- `--yes --console --no-desktop --prefix <临时目录>` 安装成功、脚本具备可执行权限；
- 安装后的 `start.sh --no-open` 能启动本地服务，`/api/health` 返回 `ok:true`，首页可访问；
- 写入哨兵 `.env` 后覆盖安装，`.env` 内容保持不变；
- `uninstall.sh` 确认卸载后安装目录被清干净；
- 损坏载荷（翻转字节）被 `PAYLOAD_SHA256` 校验拒绝；
- 非法前缀（如 `/`）被安装根守卫拒绝。

手工检查：

```bash
sh dist-linux/Agent-Internals-Setup-2.0.0-linux.run --help
head -n 12 dist-linux/Agent-Internals-Setup-2.0.0-linux.run
# 检查载荷可解压（不执行安装；awk 只读取头部标记行，尾部用 tail 按字节透传）：
skip=$(LC_ALL=C grep -an '^#__PAYLOAD_BELOW__$' dist-linux/Agent-Internals-Setup-2.0.0-linux.run | head -n 1 | cut -d: -f1)
tail -n +"$((skip + 1))" dist-linux/Agent-Internals-Setup-2.0.0-linux.run | xz -t
```

## 故障排查

| 现象 | 处理 |
|---|---|
| `Permission denied` | 用 `sh <包>.run` 运行，或 `chmod +x <包>.run` |
| 提示需要 `--yes` | 当前是非交互环境，确认后加 `--yes` 重试 |
| 提示缺少 `xz` / `tar` | 安装系统包（Debian/Ubuntu：`sudo apt install xz-utils tar`；RHEL/麒麟：`sudo yum install xz tar`） |
| 提示「安装包校验不符」 | 包在拷贝中损坏或被修改，重新拷贝原始 `.run` |
| 提示安装根已存在且非空 | 目录不是 Agent 内部 安装目录；换空目录或专用子目录 |
| 浏览器没有自动打开 | 手动打开脚本打印的 URL；无图形会话时加 `--no-open` 查看地址；可安装 `xdg-utils` |
| `/api/health` 显示 `mode: "fallback"` | 检查 `agent-internals/.env`、`LLM_API_KEY` 是否为空或占位符；修改后重启 |
| 提示 Node 版本过低 | `node -v` 确认 >= 20.6；只玩离线版可直接 `start.sh --offline` |
| 快捷方式双击无反应 | 确认已执行 `install_desktop.sh`；或直接在终端运行 `agent-internals/start.sh` |

## 已知限制

- 不提供图形化安装向导、AppImage 或 `.deb`；交付形式与 `pycode-agent-linux` 默认口径一致，为 `.run` 自解压安装包 + 解包安装根。
- 离线模式（无 Node、`--offline` 或直接打开 `index.html`）没有真实 LLM `/api`；玩法、计分、星级、徽章与复盘完全一致。
- 局域网模式无内置鉴权，公网部署需自行加反向代理与访问保护。
- 快捷方式依赖绝对路径；移动安装目录后需重新运行 `install_desktop.sh`，且 `uninstall.sh` 会因安装根标记不匹配而拒绝卸载。
- 不支持移动端布局（<1024px 仅静态提示）、IE 内核、多语言与真实代码执行/网络检索；所有工具结果都是关卡声明的模拟结果。
