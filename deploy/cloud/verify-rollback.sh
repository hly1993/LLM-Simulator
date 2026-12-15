#!/usr/bin/env bash
# 本地沙箱验证 deploy.sh 的事务回滚：
# - 用临时目录覆盖 BASE/REL/NGINX_CONF/...，fake 掉 systemctl/nginx/curl/python3/id；
# - 逐个注入失败点（python、nginx -t、restart、reload、health），断言旧状态完整恢复；
# - 验证残留的过期 .previous 不会被恢复（当前文件不存在时回滚应保持不存在）。
# 用法：bash deploy/cloud/verify-rollback.sh
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DEPLOY="$SCRIPT_DIR/deploy.sh"

if [ ! -f "$DEPLOY" ]; then
  echo "missing deploy.sh: $DEPLOY" >&2
  exit 1
fi

ROOT=$(mktemp -d /tmp/agent-internals-verify.XXXXXX)
trap 'rm -rf "$ROOT"' EXIT

FAKE_BIN="$ROOT/bin"
mkdir -p "$FAKE_BIN"

cat > "$FAKE_BIN/id" <<'SH'
#!/usr/bin/env bash
exit 0
SH

cat > "$FAKE_BIN/chown" <<'SH'
#!/usr/bin/env bash
exit 0
SH

cat > "$FAKE_BIN/install" <<'SH'
#!/usr/bin/env bash
mode=""
while [ "$#" -gt 0 ]; do
  case "$1" in
    -m) mode="${2:-}"; shift 2 ;;
    -o|-g) shift 2 ;;
    -*) shift ;;
    *) break ;;
  esac
done
src="${1:-}"
dst="${2:-}"
if [ -z "$src" ] || [ -z "$dst" ]; then
  echo "fake install: missing operand" >&2
  exit 1
fi
cp -p "$src" "$dst" || exit 1
if [ -n "$mode" ]; then
  chmod "$mode" "$dst" 2>/dev/null || true
fi
exit 0
SH

cat > "$FAKE_BIN/sleep" <<'SH'
#!/usr/bin/env bash
exit 0
SH

cat > "$FAKE_BIN/ss" <<'SH'
#!/usr/bin/env bash
echo "LISTEN 0 128 0.0.0.0:443 0.0.0.0:*"
SH

cat > "$FAKE_BIN/nginx" <<'SH'
#!/usr/bin/env bash
if [ "${1:-}" = "-t" ]; then
  if [ "${FAIL_NGINX_TEST:-0}" = "1" ]; then
    echo "nginx: configuration file test failed" >&2
    exit 1
  fi
fi
exit 0
SH

cat > "$FAKE_BIN/curl" <<'SH'
#!/usr/bin/env bash
if [ "${FAIL_HEALTH:-0}" = "1" ]; then
  exit 22
fi
echo '{"ok":true}'
exit 0
SH

cat > "$FAKE_BIN/systemctl" <<'SH'
#!/usr/bin/env bash
cmd="${1:-}"
case "$cmd" in
  daemon-reload)
    if [ "${FAIL_DAEMON_RELOAD:-0}" = "1" ]; then exit 1; fi
    ;;
  enable)
    ;;
  restart)
    if [ "${FAIL_RESTART:-0}" = "1" ]; then exit 1; fi
    ;;
  reload)
    if [ "${FAIL_RELOAD:-0}" = "1" ]; then exit 1; fi
    ;;
  is-active)
    if [ "${FAIL_ACTIVE:-0}" = "1" ]; then exit 3; fi
    ;;
  --no-pager|status)
    echo "fake systemctl status"
    ;;
esac
exit 0
SH

cat > "$FAKE_BIN/python3" <<'SH'
#!/usr/bin/env bash
if [ "${FAIL_PYTHON:-0}" = "1" ]; then
  echo "python3: simulated failure" >&2
  exit 1
fi
conf="${NGINX_CONF:?NGINX_CONF required}"
if ! grep -q 'snippets/agent-internals.conf' "$conf"; then
  # 模拟 deploy.sh 里的 Python：在最后一个 } 前插入 include。
  lines=$(wc -l < "$conf")
  head -n "$((lines - 1))" "$conf" > "$conf.tmp"
  printf '    include /etc/nginx/snippets/agent-internals.conf;\n}\n' >> "$conf.tmp"
  mv "$conf.tmp" "$conf"
fi
exit 0
SH

chmod +x "$FAKE_BIN"/*
export PATH="$FAKE_BIN:$PATH"

PASS=0
FAIL=0

fail() {
  echo "FAIL: $1" >&2
  FAIL=$((FAIL + 1))
}

pass() {
  echo "PASS: $1"
  PASS=$((PASS + 1))
}

assert_eq() {
  if [ "$1" = "$2" ]; then
    pass "$3"
  else
    fail "$3 (expected '$2', got '$1')"
  fi
}

assert_absent() {
  if [ ! -e "$1" ]; then
    pass "$2"
  else
    fail "$2 (unexpected $1)"
  fi
}

make_release() {
  local dir="$1"
  local stage="$dir/release"
  mkdir -p "$stage/dist"
  printf 'new-dist\n' > "$stage/dist/index.html"
  printf 'new-server\n' > "$stage/server.mjs"
  printf 'new-snippet\n' > "$stage/agent-internals.conf"
  printf 'new-unit\n' > "$stage/agent-internals.service"
  printf 'new-auth\n' > "$stage/htpasswd_agent_internals"
  tar -czf "$dir/release.tar.gz" -C "$stage" .
  printf 'dummy-node\n' > "$dir/node.tar.xz"
}

setup_case() {
  local dir="$1"
  mkdir -p "$dir/base/runtime/bin" "$dir/etc/nginx/snippets" "$dir/systemd"
  mkdir -p "$dir/base/dist"
  printf 'old-dist\n' > "$dir/base/dist/index.html"
  printf 'old-server\n' > "$dir/base/server.mjs"
  printf 'old-env\n' > "$dir/base/.env"
  printf '#!/bin/sh\nexit 0\n' > "$dir/base/runtime/bin/node"
  chmod +x "$dir/base/runtime/bin/node"
  printf 'old-auth\n' > "$dir/etc/nginx/.htpasswd_agent_internals"
  printf 'old-snippet\n' > "$dir/etc/nginx/snippets/agent-internals.conf"
  printf 'old-unit\n' > "$dir/systemd/agent-internals.service"
  printf 'server {\n}\n' > "$dir/etc/nginx/cloud.hanly.fun"
  # 上一次运行遗留的过期 .previous（必须在本次运行开头清理，绝不能被恢复）。
  printf 'stale-auth\n' > "$dir/etc/nginx/.htpasswd_agent_internals.previous"
  printf 'stale-snippet\n' > "$dir/etc/nginx/snippets/agent-internals.conf.previous"
  printf 'stale-unit\n' > "$dir/systemd/agent-internals.service.previous"
  mkdir -p "$dir/base/dist.previous"
  printf 'stale-dist\n' > "$dir/base/dist.previous/index.html"
  printf 'stale-server\n' > "$dir/base/server.mjs.previous"
  make_release "$dir"
}

run_deploy() {
  local dir="$1"
  shift
  env \
    BASE="$dir/base" \
    REL="$dir/release.tar.gz" \
    NODE_TAR="$dir/node.tar.xz" \
    NGINX_CONF="$dir/etc/nginx/cloud.hanly.fun" \
    SNIPPET="$dir/etc/nginx/snippets/agent-internals.conf" \
    AUTH="$dir/etc/nginx/.htpasswd_agent_internals" \
    UNIT="$dir/systemd/agent-internals.service" \
    HEALTH_URL="http://127.0.0.1:8787/api/health" \
    "$@" \
    bash "$DEPLOY"
}

assert_rolled_back() {
  local dir="$1"
  local label="$2"
  assert_eq "$(cat "$dir/base/dist/index.html")" "old-dist" "$label: dist restored"
  assert_eq "$(cat "$dir/base/server.mjs")" "old-server" "$label: server.mjs restored"
  assert_eq "$(cat "$dir/etc/nginx/.htpasswd_agent_internals")" "old-auth" "$label: auth restored"
  assert_eq "$(cat "$dir/etc/nginx/snippets/agent-internals.conf")" "old-snippet" "$label: snippet restored"
  assert_eq "$(cat "$dir/systemd/agent-internals.service")" "old-unit" "$label: unit restored"
  if grep -q 'snippets/agent-internals.conf' "$dir/etc/nginx/cloud.hanly.fun"; then
    fail "$label: nginx config restored"
  else
    pass "$label: nginx config restored"
  fi
  assert_absent "$dir/base/dist.new" "$label: no dist.new leftover"
  assert_absent "$dir/base/server.mjs.new" "$label: no server.mjs.new leftover"
  assert_absent "$dir/etc/nginx/.htpasswd_agent_internals.previous" "$label: auth .previous cleaned"
  assert_absent "$dir/etc/nginx/snippets/agent-internals.conf.previous" "$label: snippet .previous cleaned"
  assert_absent "$dir/systemd/agent-internals.service.previous" "$label: unit .previous cleaned"
}

# 1) 成功路径
CASE="$ROOT/success"
mkdir -p "$CASE"
setup_case "$CASE"
OUT=$(run_deploy "$CASE" 2>&1) && STATUS=0 || STATUS=$?
if [ "$STATUS" != "0" ]; then
  printf '%s\n' "$OUT" >&2
fi
assert_eq "$STATUS" "0" "success: exit 0"
if printf '%s' "$OUT" | grep -q 'DEPLOY_OK'; then pass "success: DEPLOY_OK"; else fail "success: DEPLOY_OK missing"; fi
assert_eq "$(cat "$CASE/base/dist/index.html")" "new-dist" "success: dist switched"
assert_eq "$(cat "$CASE/base/server.mjs")" "new-server" "success: server.mjs switched"
assert_eq "$(cat "$CASE/etc/nginx/.htpasswd_agent_internals")" "new-auth" "success: auth installed"
assert_eq "$(cat "$CASE/etc/nginx/snippets/agent-internals.conf")" "new-snippet" "success: snippet installed"
assert_eq "$(cat "$CASE/systemd/agent-internals.service")" "new-unit" "success: unit installed"
if grep -q 'snippets/agent-internals.conf' "$CASE/etc/nginx/cloud.hanly.fun"; then
  pass "success: nginx include added"
else
  fail "success: nginx include missing"
fi
assert_eq "$(cat "$CASE/etc/nginx/.htpasswd_agent_internals.previous")" "old-auth" "success: auth .previous is current-run backup"
assert_eq "$(cat "$CASE/base/dist.previous/index.html")" "old-dist" "success: dist .previous is current-run backup"
assert_absent "$CASE/base/dist.new" "success: no dist.new leftover"
assert_absent "$CASE/base/server.mjs.new" "success: no server.mjs.new leftover"

# 2) 各失败点回滚
for failure in FAIL_PYTHON FAIL_NGINX_TEST FAIL_RESTART FAIL_RELOAD FAIL_HEALTH FAIL_ACTIVE; do
  CASE="$ROOT/$failure"
  mkdir -p "$CASE"
  setup_case "$CASE"
  OUT=$(run_deploy "$CASE" "$failure=1" 2>&1) && STATUS=0 || STATUS=$?
  if [ "$STATUS" != "0" ]; then
    pass "$failure: non-zero exit"
  else
    fail "$failure: expected non-zero exit"
  fi
  if printf '%s' "$OUT" | grep -q 'DEPLOY_OK'; then
    fail "$failure: DEPLOY_OK should not be printed"
  else
    pass "$failure: no DEPLOY_OK"
  fi
  assert_rolled_back "$CASE" "$failure"
done

# 3) 当前认证文件不存在但残留过期 .previous：回滚不得恢复过期认证文件
CASE="$ROOT/stale-previous"
mkdir -p "$CASE"
setup_case "$CASE"
rm -f "$CASE/etc/nginx/.htpasswd_agent_internals"
OUT=$(run_deploy "$CASE" FAIL_PYTHON=1 2>&1) && STATUS=0 || STATUS=$?
if [ "$STATUS" != "0" ]; then pass "stale-previous: non-zero exit"; else fail "stale-previous: expected non-zero exit"; fi
assert_absent "$CASE/etc/nginx/.htpasswd_agent_internals" "stale-previous: missing auth not resurrected from stale .previous"
assert_absent "$CASE/etc/nginx/.htpasswd_agent_internals.previous" "stale-previous: stale .previous cleaned"

echo "----"
echo "rollback verification: pass=$PASS fail=$FAIL"
if [ "$FAIL" != "0" ]; then
  exit 1
fi
exit 0
