#!/usr/bin/env bash
# Agent 内部 2.0 · Linux 启动脚本
set -euo pipefail

SCRIPT_DIR=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
DEFAULT_PORT=8787
MODE=server
OPEN_BROWSER=1
PORT_OVERRIDE=

usage() {
  cat <<'EOF'
用法: ./start.sh [选项]

选项:
  --offline     强制离线模式：直接打开 dist/index.html，不启动本地服务
  --no-open     不自动打开浏览器（仍打印访问地址）
  --port PORT   指定监听端口（默认读取 PORT 环境变量 / .env 的 PORT，否则 8787）
  -h, --help    显示本帮助

默认行为:
  - 系统有 Node.js >= 20.6 时，运行内置 server.mjs 并打开 http://127.0.0.1:端口/
  - 没有可用 Node.js 时，自动改为离线模式打开 dist/index.html
EOF
}

die() {
  echo "错误：$*" >&2
  exit 1
}

read_env_value() {
  local key=$1 file="$SCRIPT_DIR/.env"
  if [[ ! -f "$file" ]]; then
    return 0
  fi
  sed -n "s/^[[:space:]]*${key}[[:space:]]*=[[:space:]]*//p" "$file" |
    tail -n 1 |
    sed -e 's/[[:space:]]*$//' -e 's/^"\(.*\)"$/\1/' -e "s/^'\\(.*\\)$/\\1/"
}

parse_args() {
  while (($# > 0)); do
    case "$1" in
      --offline) MODE=offline ;;
      --no-open) OPEN_BROWSER=0 ;;
      --port)
        if (($# < 2)); then
          die "--port 需要一个端口号"
        fi
        PORT_OVERRIDE=$2
        shift
        ;;
      --port=*) PORT_OVERRIDE=${1#*=} ;;
      -h | --help)
        usage
        exit 0
        ;;
      *)
        usage >&2
        die "未知参数：$1"
        ;;
    esac
    shift
  done
}

resolve_port() {
  local raw=${PORT_OVERRIDE:-}
  local origin="--port"
  if [[ -z "$raw" ]]; then
    raw=${PORT:-}
    origin="PORT 环境变量"
  fi
  if [[ -z "$raw" ]]; then
    raw=$(read_env_value PORT 2>/dev/null || true)
    origin=".env 的 PORT"
  fi
  if [[ -z "$raw" ]]; then
    raw=$DEFAULT_PORT
  fi
  if [[ ! "$raw" =~ ^[0-9]+$ ]] || ((10#$raw < 1 || 10#$raw > 65535)); then
    die "$origin 不是合法端口：$raw"
  fi
  printf '%s' "$((10#$raw))"
}

port_is_free() {
  local port=$1
  ! (exec 3<>"/dev/tcp/127.0.0.1/${port}") 2>/dev/null
}

find_free_port() {
  local port=$1
  local attempts=0
  while ((attempts < 20)); do
    if ((port > 65535)); then
      break
    fi
    if port_is_free "$port"; then
      printf '%s' "$port"
      return 0
    fi
    port=$((port + 1))
    attempts=$((attempts + 1))
  done
  return 1
}

node_version_ok() {
  if ! command -v node >/dev/null 2>&1; then
    return 1
  fi
  local version major minor rest
  version=$(node -v 2>/dev/null) || return 1
  version=${version#v}
  major=${version%%.*}
  rest=${version#*.}
  minor=${rest%%.*}
  if [[ ! "$major" =~ ^[0-9]+$ || ! "$minor" =~ ^[0-9]+$ ]]; then
    return 1
  fi
  ((major > 20 || (major == 20 && minor >= 6)))
}

open_target() {
  local target=$1
  if [[ "$OPEN_BROWSER" != 1 ]]; then
    return 0
  fi
  if [[ -z "${DISPLAY:-}" && -z "${WAYLAND_DISPLAY:-}" ]]; then
    echo "未检测到图形会话（DISPLAY / WAYLAND_DISPLAY 未设置），请手动打开：$target"
    return 0
  fi
  if command -v xdg-open >/dev/null 2>&1; then
    xdg-open "$target" >/dev/null 2>&1 &
    return 0
  fi
  if command -v gio >/dev/null 2>&1; then
    gio open "$target" >/dev/null 2>&1 &
    return 0
  fi
  if [[ -n "${BROWSER:-}" ]]; then
    local -a browser_command
    read -r -a browser_command <<<"$BROWSER"
    "${browser_command[@]}" "$target" >/dev/null 2>&1 &
    return 0
  fi
  echo "未找到 xdg-open / gio / BROWSER，请手动打开：$target"
}

run_offline() {
  local index="$SCRIPT_DIR/dist/index.html"
  if [[ ! -f "$index" ]]; then
    die "找不到 $index，发布包不完整。"
  fi
  echo "离线模式：直接打开单文件网页（没有真实 LLM /api，玩法与计分完整）。"
  echo "入口文件：$index"
  open_target "$index"
}

run_server() {
  local port=$1
  local host=${HOST:-}
  if [[ -z "$host" ]]; then
    host=$(read_env_value HOST 2>/dev/null || true)
  fi
  if [[ -z "$host" ]]; then
    host=127.0.0.1
  fi
  local url_host=$host
  case "$url_host" in
    0.0.0.0 | '*' | '') url_host=127.0.0.1 ;;
    :: | '[::]') url_host='[::1]' ;;
  esac
  if [[ "$url_host" == *:* && "$url_host" != \[* ]]; then
    url_host="[${url_host}]"
  fi
  local url="http://${url_host}:${port}/"

  echo "Agent 内部 2.0 · Linux 版"
  echo "访问地址：$url"
  echo "监听地址：${host}:${port}（按 Ctrl+C 停止）"
  echo "提示：复制 .env.example 为 .env 并填写 LLM_API_KEY 可启用真实 LLM；未配置时自动使用脚本回退。"
  if [[ "$OPEN_BROWSER" == 1 ]]; then
    (
      if [[ "$url_host" == "127.0.0.1" || "$url_host" == "localhost" || "$url_host" == "[::1]" ]]; then
        local attempt
        for ((attempt = 0; attempt < 50; attempt += 1)); do
          if ! port_is_free "$port"; then
            break
          fi
          sleep 0.1
        done
      else
        sleep 1
      fi
      open_target "$url"
    ) &
  fi
  export PORT="$port"
  cd "$SCRIPT_DIR"
  exec node "$SCRIPT_DIR/server.mjs"
}

parse_args "$@"

if [[ "$MODE" == "offline" ]]; then
  run_offline
  exit 0
fi

if [[ ! -f "$SCRIPT_DIR/server.mjs" ]]; then
  echo "提示：未找到 server.mjs，改为离线模式。"
  run_offline
  exit 0
fi

if ! node_version_ok; then
  if command -v node >/dev/null 2>&1; then
    echo "提示：检测到 Node.js $(node -v 2>/dev/null || true)，需要 >= 20.6；改为离线模式。"
  else
    echo "提示：未检测到 Node.js；改为离线模式。"
  fi
  run_offline
  exit 0
fi

port=$(resolve_port)
if ! port_is_free "$port"; then
  new_port=$(find_free_port "$port") || die "从 ${port} 起找不到空闲端口，请用 --port 指定其它端口。"
  if [[ "$new_port" != "$port" ]]; then
    echo "提示：端口 ${port} 已被占用，改用 ${new_port}。"
    port=$new_port
  fi
fi

run_server "$port"
