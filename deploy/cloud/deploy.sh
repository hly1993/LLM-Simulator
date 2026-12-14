#!/usr/bin/env bash
set -euo pipefail

BASE=/opt/agent-internals
REL=/tmp/agent-internals-release.tar.gz
NODE_TAR=/tmp/node-v20.18.1-linux-x64.tar.xz
NGINX_CONF=/etc/nginx/sites-available/cloud.hanly.fun
SNIPPET=/etc/nginx/snippets/agent-internals.conf
AUTH=/etc/nginx/.htpasswd_agent_internals
UNIT=/etc/systemd/system/agent-internals.service

test -f "$REL"
test -f "$NODE_TAR"
id www-data >/dev/null

mkdir -p "$BASE" "$BASE/runtime"
rm -rf "$BASE/dist" "$BASE/server.mjs" "$BASE/.env" "$BASE/agent-internals.conf" "$BASE/agent-internals.service" "$BASE/htpasswd_agent_internals"
tar -xzf "$REL" -C "$BASE"
if [ ! -x "$BASE/runtime/bin/node" ]; then
  tar -xJf "$NODE_TAR" -C "$BASE/runtime" --strip-components=1
fi
chown -R root:www-data "$BASE"
chmod 750 "$BASE"
chmod 640 "$BASE/.env"
chmod 644 "$BASE/server.mjs" "$BASE/agent-internals.conf" "$BASE/agent-internals.service" "$BASE/htpasswd_agent_internals"
chmod -R a+rX "$BASE/dist" "$BASE/runtime"

install -m 640 -o root -g www-data "$BASE/htpasswd_agent_internals" "$AUTH"
install -m 644 "$BASE/agent-internals.conf" "$SNIPPET"

STAMP=$(date +%Y%m%d%H%M%S)
cp -a "$NGINX_CONF" "$NGINX_CONF.bak-agent-internals-$STAMP"
python3 - <<'PY'
from pathlib import Path
p = Path('/etc/nginx/sites-available/cloud.hanly.fun')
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
  cp -a "$NGINX_CONF.bak-agent-internals-$STAMP" "$NGINX_CONF"
  nginx -t || true
  exit 1
fi
systemctl reload nginx

install -m 644 "$BASE/agent-internals.service" "$UNIT"
systemctl daemon-reload
systemctl enable agent-internals >/dev/null
systemctl restart agent-internals
sleep 2

echo '--- service ---'
systemctl is-active agent-internals
systemctl --no-pager --lines=5 status agent-internals || true
echo '--- local health ---'
curl -fsS --max-time 10 http://127.0.0.1:8787/api/health
echo
echo '--- files ---'
ls -l "$BASE/runtime/bin/node" "$BASE/server.mjs" "$BASE/dist/index.html" "$BASE/.env" "$AUTH" "$SNIPPET"
echo '--- nginx listener ---'
ss -ltnp | grep ':443 ' || true
echo 'DEPLOY_OK'