# 阿里云部署（Workbench）

## 目标

- ECS：`hans-cloud` / `i-2vcfvp9613lzq5v2o1ax` / `cn-chengdu`
- OS：Debian 12，公网 `47.109.27.228`
- 公网入口：`https://cloud.hanly.fun/agent-internals/`
- 访问保护：Nginx HTTP Basic Auth（TLS 终止在现有 Nginx，证书覆盖 `cloud.hanly.fun`）
- Node 服务只监听 `127.0.0.1:8787`，由 Nginx 反代；8787 不对公网开放。

## 构建

```bash
npm ci
npx tsc -p tsconfig.json --noEmit
npx vite build --base=/agent-internals/ --outDir .deploy/dist
npx esbuild server/index.ts --bundle --platform=node --format=esm --target=node20 --outfile=.deploy/server.mjs
```

- 客户端必须用 `--base=/agent-internals/`；否则 assets/视频/API 子路径会 404。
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
/etc/nginx/.htpasswd_agent_internals   # {SHA} 哈希，640 root:www-data
/etc/nginx/snippets/agent-internals.conf
/etc/systemd/system/agent-internals.service
```

## Nginx

把 `nginx-agent-internals.conf` 放到 `/etc/nginx/snippets/agent-internals.conf`，
在 `cloud.hanly.fun` 的 `server {}` 内 include：

```nginx
include /etc/nginx/snippets/agent-internals.conf;
```

然后 `nginx -t && systemctl reload nginx`。修改现有站点前先备份：

```bash
cp -a /etc/nginx/sites-available/cloud.hanly.fun \
      /etc/nginx/sites-available/cloud.hanly.fun.bak-agent-internals-$(date +%Y%m%d%H%M%S)
```

## 鉴权

Basic Auth 用户名 `agent`；密码不写入仓库。重新生成：

```bash
read -r -p "new password: " PW
HASH=$(printf '%s' "$PW" | openssl passwd -6 -stdin)   # 或本地生成 {SHA}
printf 'agent:%s\n' "$HASH" > /etc/nginx/.htpasswd_agent_internals
chown root:www-data /etc/nginx/.htpasswd_agent_internals
chmod 640 /etc/nginx/.htpasswd_agent_internals
systemctl reload nginx
```

当前部署使用 `{SHA}` 哈希；密码只在交付时私下转达。建议改用更强哈希或 IP 白名单。

## 验证

```bash
# 无凭据必须 401
curl -sS -o /dev/null -w '%{http_code}\n' https://cloud.hanly.fun/agent-internals/
# 带凭据 200；API 与视频也走同一 auth
curl -sS -u agent:<password> https://cloud.hanly.fun/agent-internals/api/health
curl -sS -u agent:<password> -I https://cloud.hanly.fun/agent-internals/intro/first-person.mp4
# 8787 不应从公网可达
```

## 运维

```bash
systemctl status agent-internals
journalctl -u agent-internals -n 100 --no-pager
systemctl restart agent-internals
```

- 服务 `Restart=always`，已 enable，重启 ECS 后自动起。
- 服务器只有 1.7GB 内存；当前服务约 25MB，构建建议在本地做后上传，不在 ECS 跑 npm build。
- 现有 `cloud.hanly.fun` 根路径仍返回 444；本部署只新增 `/agent-internals/` 前缀，不改根站。
- 证书是现有 DigiCert `cloud.hanly.fun`，非 Let's Encrypt；注意到期续期。