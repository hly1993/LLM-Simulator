#!/usr/bin/env bash
set -euo pipefail

# 路径可用同名环境变量覆盖（本地失败模拟脚本依赖这一点；线上保持默认值）。
BASE="${BASE:-/opt/agent-internals}"
REL="${REL:-/tmp/agent-internals-release.tar.gz}"
NODE_TAR="${NODE_TAR:-/tmp/node-v20.18.1-linux-x64.tar.xz}"
NGINX_CONF="${NGINX_CONF:-/etc/nginx/sites-available/your-site}"
SNIPPET="${SNIPPET:-/etc/nginx/snippets/agent-internals.conf}"
AUTH="${AUTH:-/etc/nginx/.htpasswd_agent_internals}"
UNIT="${UNIT:-/etc/systemd/system/agent-internals.service}"
HEALTH_URL="${HEALTH_URL:-http://127.0.0.1:8787/api/health}"

# 本次运行的 .previous 备份路径（等价默认值：
# /etc/nginx/.htpasswd_agent_internals.previous
# /etc/nginx/snippets/agent-internals.conf.previous
# /etc/systemd/system/agent-internals.service.previous）。
AUTH_PREVIOUS="${AUTH}.previous"
SNIPPET_PREVIOUS="${SNIPPET}.previous"
UNIT_PREVIOUS="${UNIT}.previous"

STAGE=$(mktemp -d /tmp/agent-internals-release.XXXXXX)
STAMP=$(date +%Y%m%d%H%M%S)
NGINX_BAK="${NGINX_CONF}.bak-agent-internals-${STAMP}"

# 事务状态：切换步骤任一失败由 EXIT trap 统一回滚。
IN_TXN=0
COMMITTED=0
ROLLED_BACK=0
AUTH_TOUCHED=0
SNIPPET_TOUCHED=0
UNIT_TOUCHED=0
NGINX_TOUCHED=0
AUTH_HAD_PREVIOUS=0
SNIPPET_HAD_PREVIOUS=0
UNIT_HAD_PREVIOUS=0
DIST_HAD_PREVIOUS=0
SERVER_HAD_PREVIOUS=0
DIST_NEW_INSTALLED=0
SERVER_NEW_INSTALLED=0

rollback() {
  # 回滚内部容错：任何单步失败都不能中断其余恢复动作。
  set +e
  if [ "$ROLLED_BACK" = "1" ]; then
    return 0
  fi
  ROLLED_BACK=1
  echo '部署失败，恢复上一版本' >&2

  if [ "$NGINX_TOUCHED" = "1" ] && [ -f "$NGINX_BAK" ]; then
    cp -a "$NGINX_BAK" "$NGINX_CONF" 2>/dev/null || echo 'rollback: 恢复 Nginx 主配置失败' >&2
  fi

  if [ "$AUTH_TOUCHED" = "1" ]; then
    if [ "$AUTH_HAD_PREVIOUS" = "1" ] && [ -f "$AUTH_PREVIOUS" ]; then
      cp -a "$AUTH_PREVIOUS" "$AUTH" 2>/dev/null || echo 'rollback: 恢复认证文件失败' >&2
    else
      rm -f "$AUTH" 2>/dev/null || true
    fi
  fi
  if [ "$SNIPPET_TOUCHED" = "1" ]; then
    if [ "$SNIPPET_HAD_PREVIOUS" = "1" ] && [ -f "$SNIPPET_PREVIOUS" ]; then
      cp -a "$SNIPPET_PREVIOUS" "$SNIPPET" 2>/dev/null || echo 'rollback: 恢复 Nginx snippet 失败' >&2
    else
      rm -f "$SNIPPET" 2>/dev/null || true
    fi
  fi
  if [ "$UNIT_TOUCHED" = "1" ]; then
    if [ "$UNIT_HAD_PREVIOUS" = "1" ] && [ -f "$UNIT_PREVIOUS" ]; then
      cp -a "$UNIT_PREVIOUS" "$UNIT" 2>/dev/null || echo 'rollback: 恢复 systemd 单元失败' >&2
    else
      rm -f "$UNIT" 2>/dev/null || true
    fi
  fi

  if [ "$DIST_HAD_PREVIOUS" = "1" ] && [ -d "$BASE/dist.previous" ]; then
    rm -rf "$BASE/dist" 2>/dev/null || true
    mv "$BASE/dist.previous" "$BASE/dist" 2>/dev/null || echo 'rollback: 恢复 dist 失败' >&2
  elif [ "$DIST_NEW_INSTALLED" = "1" ]; then
    rm -rf "$BASE/dist" 2>/dev/null || true
  fi
  if [ "$SERVER_HAD_PREVIOUS" = "1" ] && [ -f "$BASE/server.mjs.previous" ]; then
    rm -f "$BASE/server.mjs" 2>/dev/null || true
    mv "$BASE/server.mjs.previous" "$BASE/server.mjs" 2>/dev/null || echo 'rollback: 恢复 server.mjs 失败' >&2
  elif [ "$SERVER_NEW_INSTALLED" = "1" ]; then
    rm -f "$BASE/server.mjs" 2>/dev/null || true
  fi

  rm -rf "$BASE/dist.new" 2>/dev/null || true
  rm -f "$BASE/server.mjs.new" 2>/dev/null || true
  rm -f "$AUTH_PREVIOUS" "$SNIPPET_PREVIOUS" "$UNIT_PREVIOUS" 2>/dev/null || true

  systemctl daemon-reload 2>/dev/null || true
  if nginx -t 2>/dev/null; then
    systemctl reload nginx 2>/dev/null || true
  fi
  systemctl restart agent-internals 2>/dev/null || true
  echo '已尝试恢复上一版本' >&2
}

cleanup() {
  local status=$?
  trap - EXIT
  if [ "$COMMITTED" != "1" ] && [ "$IN_TXN" = "1" ]; then
    rollback
  fi
  rm -rf "$STAGE" "$BASE/dist.new" 2>/dev/null || true
  rm -f "$BASE/server.mjs.new" 2>/dev/null || true
  exit "$status"
}
trap cleanup EXIT

# ── 预检与暂存（事务外，不改动现有部署）──────────────────────────────────────
test -f "$REL"
test -f "$NODE_TAR"
test -f "$BASE/.env"
id www-data >/dev/null

mkdir -p "$BASE/runtime"
if ! TAR_LISTING=$(tar -tf "$REL" 2>/dev/null); then
  echo "无法读取发布包：$REL" >&2
  exit 1
fi
if printf '%s\n' "$TAR_LISTING" | grep -Eq '(^/|(^|/)\.\.(/|$))'; then
  echo "发布包包含不安全路径成员，已拒绝解包：$REL" >&2
  exit 1
fi
if tar -tvf "$REL" 2>/dev/null | grep -Eq '^[lh]'; then
  echo "发布包包含符号链接或硬链接成员，已拒绝解包：$REL" >&2
  exit 1
fi
tar -xzf "$REL" -C "$STAGE"
for required in \
  dist/index.html \
  server.mjs \
  agent-internals.conf \
  agent-internals.service \
  htpasswd_agent_internals; do
  test -f "$STAGE/$required"
done

if [ ! -x "$BASE/runtime/bin/node" ]; then
  tar -xJf "$NODE_TAR" -C "$BASE/runtime" --strip-components=1
fi
chown root:www-data "$BASE/.env"
chmod 640 "$BASE/.env"
chown -R root:www-data "$STAGE"
chmod -R a+rX "$STAGE/dist" "$BASE/runtime"

rm -rf "$BASE/dist.new" "$BASE/server.mjs.new"
cp -a "$STAGE/dist" "$BASE/dist.new"
install -m 644 "$STAGE/server.mjs" "$BASE/server.mjs.new"

# 只保留本次运行的 .previous：先清理旧残留，再按当前文件是否存在决定是否备份。
rm -f "$AUTH_PREVIOUS" "$SNIPPET_PREVIOUS" "$UNIT_PREVIOUS"
rm -rf "$BASE/dist.previous"
rm -f "$BASE/server.mjs.previous"
if [ -f "$AUTH" ]; then
  cp -a "$AUTH" "$AUTH_PREVIOUS"
  AUTH_HAD_PREVIOUS=1
fi
if [ -f "$SNIPPET" ]; then
  cp -a "$SNIPPET" "$SNIPPET_PREVIOUS"
  SNIPPET_HAD_PREVIOUS=1
fi
if [ -f "$UNIT" ]; then
  cp -a "$UNIT" "$UNIT_PREVIOUS"
  UNIT_HAD_PREVIOUS=1
fi

# ── 事务：任何切换步骤失败都会由 trap 回滚 ──────────────────────────────────
IN_TXN=1

AUTH_TOUCHED=1
install -m 640 -o root -g www-data "$STAGE/htpasswd_agent_internals" "$AUTH"
SNIPPET_TOUCHED=1
install -m 644 "$STAGE/agent-internals.conf" "$SNIPPET"

cp -a "$NGINX_CONF" "$NGINX_BAK"
NGINX_TOUCHED=1
NGINX_CONF="$NGINX_CONF" python3 - <<'PY'
import os
from pathlib import Path
p = Path(os.environ['NGINX_CONF'])
s = p.read_text()
line = '    include /etc/nginx/snippets/agent-internals.conf;\n'
if 'snippets/agent-internals.conf' not in s:
    s = s.rstrip()
    if not s.endswith('}'):
        raise SystemExit('unexpected nginx config end')
    s = s[:-1] + line + '}\n'
    p.write_text(s)
PY
if ! nginx -t; then
  echo 'nginx -t 失败，回滚本次切换' >&2
  exit 1
fi

if [ -d "$BASE/dist" ]; then
  mv "$BASE/dist" "$BASE/dist.previous"
  DIST_HAD_PREVIOUS=1
fi
if [ -f "$BASE/server.mjs" ]; then
  mv "$BASE/server.mjs" "$BASE/server.mjs.previous"
  SERVER_HAD_PREVIOUS=1
fi
mv "$BASE/dist.new" "$BASE/dist"
DIST_NEW_INSTALLED=1
mv "$BASE/server.mjs.new" "$BASE/server.mjs"
SERVER_NEW_INSTALLED=1

UNIT_TOUCHED=1
install -m 644 "$STAGE/agent-internals.service" "$UNIT"
systemctl daemon-reload
systemctl enable agent-internals >/dev/null
systemctl restart agent-internals
systemctl reload nginx
sleep 2

if ! systemctl is-active --quiet agent-internals || ! curl -fsS --max-time 10 "$HEALTH_URL"; then
  echo '健康检查失败，回滚本次切换' >&2
  exit 1
fi
COMMITTED=1

echo '--- service ---'
systemctl --no-pager --lines=5 status agent-internals || true
echo '--- files ---'
ls -l "$BASE/runtime/bin/node" "$BASE/server.mjs" "$BASE/dist/index.html" "$BASE/.env" "$AUTH" "$SNIPPET"
echo '--- nginx listener ---'
ss -ltnp | grep ':443 ' || true
echo 'DEPLOY_OK'
