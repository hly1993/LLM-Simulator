# 阿里云部署（Workbench）

## 目标

> 部署前把占位符替换为你自己的环境信息；真实 IP、实例 ID、域名与账号密码不要写入仓库。

- ECS：`<INSTANCE_NAME>` / `<INSTANCE_ID>` / `<REGION>`
- OS：Debian 12，公网 `<ECS_PUBLIC_IP>`
- 公网入口：`https://<YOUR_DOMAIN>/agent-internals/`
- 访问保护：Nginx HTTP Basic Auth（TLS 终止在现有 Nginx，证书覆盖 `<YOUR_DOMAIN>`）
- Node 服务只监听 `127.0.0.1:8787`，由 Nginx 反代；8787 不对公网开放。
- `deploy.sh` 默认 `NGINX_CONF=/etc/nginx/sites-available/your-site`；部署时用同名环境变量指定实际的 Nginx 站点文件路径。

## 发布前配置

在 `/opt/agent-internals/.env` 先预置 LLM 配置并设为 `root:www-data`、权限 `640`。发布包不需要也不应包含 `.env`；`deploy.sh` 会保留该文件，缺少时直接停止，不会解包覆盖现有应用。

超时/重试预算见 `.env.example`：当前部署按 reasoning 模型延迟设为 `LLM_TIMEOUT_MS=60000`、`LLM_MAX_RETRIES=0`；服务端最坏耗时 = `LLM_TIMEOUT_MS × (1 + LLM_MAX_RETRIES) + 250ms × LLM_MAX_RETRIES`，客户端建议回复默认超时 65s 且超时后不自动重试业务 POST（服务端会在客户端断开时取消上游调用）；客户端「用户模拟」有独立 8s 硬上限，超时即回退脚本台词。

`TRUSTED_PROXIES` 默认留空：本机 Nginx 经 `127.0.0.1` 反代，loopback 永远受信，服务端会按 `X-Real-IP` / `X-Forwarded-For` 识别真实客户端 IP 做限流；仅当前面还有其它反代跳数时才填写逗号分隔的 IP/CIDR。

脚本先在临时目录解包并校验，再准备 `.new`、**清理旧 `.previous` 并按当前文件是否存在重建本次备份**，然后把认证文件、Nginx snippet/主配置、`dist`/`server.mjs`、systemd unit、`daemon-reload`/`enable`/`restart`/`reload` 与健康检查全部纳入一个可回滚事务：

- 任一步骤失败（包括 Python 改写 Nginx、`nginx -t`、切换 `dist`/`server.mjs`、`systemctl`、健康检查）都会触发 `trap` 回滚；回滚内部容错，逐项恢复旧文件或删除本次新建文件，并尽量 `daemon-reload`/`reload`/`restart`。
- `.previous` 只代表本次运行前的状态：运行开始时先清理旧残留，当前文件不存在时不会恢复过期备份。
- 部署成功后保留本次运行的 `.previous` 供人工回退；下次运行开头会先清理再重建。
- 本地可用 `bash deploy/cloud/verify-rollback.sh`（临时目录 + fake 命令）模拟各失败点并验证恢复结果。

## 构建

```bash
npm ci
npx tsc -p tsconfig.json --noEmit
npx vite build --base=/agent-internals/ --outDir .deploy/dist
# esbuild 不是 package.json 的直接依赖（仅由 Vite 传递引入），固定版本显式调用：
npx --yes esbuild@0.28.2 server/index.ts --bundle --platform=node --format=esm --target=node20 --outfile=.deploy/server.mjs
```

- 客户端必须用 `--base=/agent-internals/`；否则 assets/视频/API 子路径会 404。
- `esbuild` 只是 Vite 的传递依赖，不应依赖裸 `npx esbuild` 恰好命中本地 hoist 的版本；请像上面一样固定 `esbuild@0.28.2`（与 `package-lock.json` 一致），或先 `npm install --no-save esbuild@0.28.2` 再运行 `npx esbuild`。
- `src/llm/client.ts` 从 `import.meta.env.BASE_URL` 推导 API 基址；`IntroSequence` 用相对 `intro/first-person.mp4`。
- Node 运行时用官方 Node 20 Linux x64，放在 `/opt/agent-internals/runtime/`；不使用系统 Node 18。
- `.env` 只放服务器本地，权限 640 root:www-data；不要提交。

## 服务器布局

```text
/opt/agent-internals/
  dist/              # 上面 --base 构建产物
  server.mjs         # esbuild 单文件服务
  .env               # LLM key 等，640
  runtime/           # Node 20
/etc/nginx/.htpasswd_agent_internals   # 强哈希（如 SHA-512 crypt），640 root:www-data
/etc/nginx/snippets/agent-internals.conf
/etc/systemd/system/agent-internals.service
```

## Nginx

把 `nginx-agent-internals.conf` 放到 `/etc/nginx/snippets/agent-internals.conf`，
在 `<YOUR_DOMAIN>` 的 `server {}` 内 include：

```nginx
include /etc/nginx/snippets/agent-internals.conf;
```

反代配置用 `proxy_set_header Host $http_host;` 保留客户端 Host（含非默认端口），并透传 `X-Real-IP $remote_addr`、`X-Forwarded-For $proxy_add_x_forwarded_for`、`X-Forwarded-Proto $scheme`。服务端只信任 loopback（及 `TRUSTED_PROXIES`）来的转发头：XFF 从右向左跳过受信代理取真实客户端，客户端伪造的左侧条目不会被信任；同源校验按多跳 `X-Forwarded-Proto` 首项与规范化 `host:port` 比较。

然后 `nginx -t && systemctl reload nginx`。修改现有站点前先备份：

```bash
cp -a /etc/nginx/sites-available/<YOUR_SITE> \
      /etc/nginx/sites-available/<YOUR_SITE>.bak-agent-internals-$(date +%Y%m%d%H%M%S)
```

## 鉴权

Basic Auth 用户名与强哈希写入 `/etc/nginx/.htpasswd_agent_internals`；密码不写入仓库，生成时使用 SHA-512 crypt（`openssl passwd -6`），不要使用无盐 `{SHA}`。可再叠加 IP 白名单。

```bash
read -r -p "new password: " PW
HASH=$(printf '%s' "$PW" | openssl passwd -6 -stdin)
printf 'agent:%s\n' "$HASH" > /etc/nginx/.htpasswd_agent_internals
chown root:www-data /etc/nginx/.htpasswd_agent_internals
chmod 640 /etc/nginx/.htpasswd_agent_internals
systemctl reload nginx
```

## 验证

```bash
# 无凭据必须 401
curl -sS -o /dev/null -w '%{http_code}\n' https://<YOUR_DOMAIN>/agent-internals/
# 带凭据 200；API 与视频也走同一 auth
curl -sS -u agent:<password> https://<YOUR_DOMAIN>/agent-internals/api/health
curl -sS -u agent:<password> -I https://<YOUR_DOMAIN>/agent-internals/intro/first-person.mp4
# 8787 不应从公网可达
```

## 运维

```bash
systemctl status agent-internals
journalctl -u agent-internals -n 100 --no-pager
systemctl restart agent-internals
```

- 服务 `Restart=always`，已 enable，重启 ECS 后自动起。
- 服务器内存有限；构建建议在本地做后上传，不在 ECS 跑 npm build。
- 现有 `<YOUR_DOMAIN>` 根路径保持不变；本部署只新增 `/agent-internals/` 前缀，不改根站。
- 证书沿用现有站点证书（非 Let's Encrypt 时注意跟踪到期续期）。
- `deploy.sh` 解包前会校验发布包成员：拒绝绝对路径、`..` 路径穿越以及符号链接/硬链接；systemd 单元不再授予应用目录写权限（`ProtectSystem=strict`，服务只读运行）。
