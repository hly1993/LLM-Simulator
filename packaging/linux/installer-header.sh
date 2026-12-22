#!/bin/sh
# Agent 内部 2.0 Linux 安装包（自解压单文件，由 npm run build:linux 生成）
# 本行之后存在附加数据区，勿手工编辑本文件。
APP_ID='agent-internals'
APP_NAME='Agent-Internals'
APP_DISPLAY_NAME='Agent 内部 2.0'
APP_VERSION='@APP_VERSION@'
PAYLOAD_SHA256=@PAYLOAD_SHA256@
INSTALL_SIZE=@INSTALL_SIZE@

say() { printf '%s\n' "$*"; }
err() { printf '%s\n' "[错误] $*" >&2; }

usage() {
  cat <<'AGENT_INTERNALS_USAGE_EOF'
用法: sh Agent-Internals-Setup-<版本>-linux.run [选项]
  --prefix DIR   安装目录（默认 $HOME/Agent-Internals；装用户目录免 root）
  --console      命令行安装（本包仅提供命令行安装，兼容该参数）
  --yes, -y      免交互确认（自动升级/批处理复用）
  --no-desktop   跳过桌面快捷方式与开始菜单注册（/tmp、/var/tmp、$TMPDIR 下默认跳过）
  -h, --help     显示本帮助
说明: 默认免 root；对既有安装重复执行 = 原地升级，并保留 agent-internals/.env。
      安装后生成 uninstall.sh 一键卸载；桌面快捷方式会启动本地服务并打开浏览器。
AGENT_INTERNALS_USAGE_EOF
}

PREFIX=''
ASSUME_YES=0
DO_DESKTOP=1
while [ $# -gt 0 ]; do
  case "$1" in
    --prefix)
      [ $# -ge 2 ] || { err "--prefix 缺参数"; exit 2; }
      PREFIX=$2
      shift 2
      ;;
    --prefix=*)
      PREFIX=${1#--prefix=}
      shift
      ;;
    -y|--yes)
      ASSUME_YES=1
      shift
      ;;
    --console)
      shift
      ;;
    --no-desktop)
      DO_DESKTOP=0
      shift
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      err "未知参数: $1"
      usage >&2
      exit 2
      ;;
  esac
done

if [ "$(id -u 2>/dev/null || printf '1')" = "0" ] && [ "${ALLOW_ROOT:-0}" != "1" ]; then
  err "请勿用 root/sudo 运行：安装到用户目录无需提权"
  err "（确需装到系统目录时: ALLOW_ROOT=1 sh $0 --prefix <目录>）"
  exit 1
fi

SCRIPT_PATH=$0
case "$SCRIPT_PATH" in
  /*) ;;
  *) SCRIPT_PATH=$(pwd)/$SCRIPT_PATH ;;
esac
[ -f "$SCRIPT_PATH" ] || { err "无法定位安装包本体: $0"; exit 1; }

# 定位数据区：标记行的下一行起为 xz 压缩 tar 载荷。
SKIP_LINE=$(awk '/^#__PAYLOAD_BELOW__$/ {print NR + 1; exit 0;}' "$SCRIPT_PATH")
[ -n "$SKIP_LINE" ] || { err "安装包结构异常：未找到数据区标记"; exit 1; }

command -v tar >/dev/null 2>&1 || { err "系统缺少 tar，无法安装"; exit 1; }
command -v xz >/dev/null 2>&1 || { err "系统缺少 xz 解压工具（xz-utils），无法安装"; exit 1; }

if command -v sha256sum >/dev/null 2>&1; then
  GOT_HASH=$(tail -n +"$SKIP_LINE" "$SCRIPT_PATH" | sha256sum)
  GOT_HASH=${GOT_HASH%% *}
  if [ "$GOT_HASH" != "$PAYLOAD_SHA256" ]; then
    err "安装包校验不符（拷贝损坏或被篡改），拒绝安装"
    exit 1
  fi
fi

[ -n "${HOME:-}" ] || { err "HOME 未设置，无法确定默认安装目录"; exit 1; }

if [ -z "$PREFIX" ]; then
  PREFIX=$HOME/Agent-Internals
fi
TILDE='~'
case "$PREFIX" in
  "$TILDE") PREFIX=$HOME ;;
  "$TILDE/"*) PREFIX=$HOME/${PREFIX#"$TILDE"} ;;
esac
case "$PREFIX" in
  /*) ;;
  *) PREFIX=$(pwd)/$PREFIX ;;
esac

guard_prefix() {
  _guard_path=$1
  _home_real=$(cd "${HOME:-/}" 2>/dev/null && pwd -P || true)
  if [ -n "$_home_real" ] && [ "$_guard_path" = "$_home_real" ]; then
    err "拒绝直接安装到家目录根（卸载脚本会删除整个目录）: $_guard_path"
    err "请使用子目录，如 --prefix \$HOME/Agent-Internals"
    return 1
  fi
  case "$_guard_path" in
    "$HOME"|"$HOME/"|'~'|'~/')
      err "拒绝直接安装到家目录根（卸载脚本会删除整个目录）: $_guard_path"
      err "请使用子目录，如 --prefix \$HOME/Agent-Internals"
      return 1
      ;;
    /|/bin|/boot|/dev|/etc|/lib|/lib64|/proc|/root|/sbin|/sys|/usr|/usr/local|/var|/home|/opt|/tmp|/var/tmp)
      err "拒绝安装到系统关键目录/家目录根（卸载会删除整个目录）: $_guard_path"
      return 1
      ;;
    /home/*/*)
      ;;
    /home/*)
      err "拒绝直接安装到用户家目录根（卸载会删除整个目录）: $_guard_path"
      return 1
      ;;
    /tmp/*|/var/tmp/*)
      ;;
    /usr/*|/etc/*|/boot/*|/proc/*|/sys/*|/dev/*)
      err "拒绝安装到系统目录: $_guard_path"
      return 1
      ;;
    /var/*)
      err "拒绝安装到系统目录: $_guard_path"
      return 1
      ;;
  esac
  if [ -d "$_guard_path" ] && [ -n "$(ls -A "$_guard_path" 2>/dev/null)" ]; then
    if [ ! -f "$_guard_path/.agent-internals-install-root" ]; then
      err "安装根已存在且非空，且不是既有 Agent 内部 安装目录: $_guard_path"
      err "请选择空目录或专用子目录（避免卸载误删无关数据）"
      return 1
    fi
  fi
  return 0
}

guard_prefix "$PREFIX" || exit 1

if [ -e "$PREFIX/agent-internals" ]; then
  if [ "$ASSUME_YES" != "1" ]; then
    if [ ! -t 0 ]; then
      err "非交互环境（stdin 不是终端）无法确认覆盖升级，请加 --yes 后重试"
      exit 2
    fi
    say "检测到该目录已有 Agent 内部 2.0：$PREFIX"
    printf '覆盖升级安装? [y/N] '
    REPLY=''
    read REPLY || true
    case "$REPLY" in
      y|Y|yes|YES) ;;
      *) say "已取消安装"; exit 0 ;;
    esac
  fi
else
  if [ "$ASSUME_YES" != "1" ]; then
    if [ ! -t 0 ]; then
      err "非交互环境（stdin 不是终端）无法确认安装，请加 --yes 后重试"
      exit 2
    fi
    say "将安装 Agent 内部 2.0 到 $PREFIX"
    printf '是否继续? [y/N] '
    REPLY=''
    read REPLY || true
    case "$REPLY" in
      y|Y|yes|YES) ;;
      *) say "已取消安装"; exit 0 ;;
    esac
  fi
fi

is_temp_prefix() {
  _tp=$(realpath -m "$1" 2>/dev/null || printf '%s' "$1")
  for _tr in /tmp /var/tmp; do
    _tr_real=$(realpath -m "$_tr" 2>/dev/null || printf '%s' "$_tr")
    case "$_tp" in
      "$_tr_real"|"$_tr_real"/*) return 0 ;;
    esac
  done
  if [ -n "${TMPDIR:-}" ]; then
    _tr_real=$(realpath -m "$TMPDIR" 2>/dev/null || printf '%s' "$TMPDIR")
    case "$_tp" in
      "$_tr_real"|"$_tr_real"/*) return 0 ;;
    esac
  fi
  return 1
}

DESKTOP_SKIP_TEMP=0
skip_desktop_for_temp() {
  [ "$DO_DESKTOP" = "1" ] || return 0
  is_temp_prefix "$PREFIX" || return 0
  say "[提示] 安装目录在临时目录（$PREFIX），跳过桌面/开始菜单注册，"
  say "       以免覆盖既有安装的启动入口；需要快捷方式请装到正式目录。"
  DO_DESKTOP=0
  DESKTOP_SKIP_TEMP=1
}

PREFIX_PREEXISTED=0
if [ -e "$PREFIX" ]; then
  PREFIX_PREEXISTED=1
fi
mkdir -p "$PREFIX" || { err "无法创建安装目录: $PREFIX"; exit 1; }
PREFIX=$(cd "$PREFIX" 2>/dev/null && pwd -P) || {
  err "无法解析安装目录真实路径: $PREFIX"
  exit 1
}
guard_prefix "$PREFIX" || exit 1
skip_desktop_for_temp

# 磁盘空间预检（尽力而为；df/du 不可用或输出异常则跳过）。
AVAIL_K=$(df -Pk "$PREFIX" 2>/dev/null | awk 'NR==2 {print $4}')
case "$AVAIL_K" in ''|*[!0-9]*) AVAIL_K='' ;; esac
EXISTING_K=0
if [ -d "$PREFIX" ]; then
  EXISTING_K=$(du -sk "$PREFIX" 2>/dev/null | awk '{print $1}')
  case "$EXISTING_K" in ''|*[!0-9]*) EXISTING_K=0 ;; esac
fi
if [ -n "$AVAIL_K" ]; then
  NEED_K=$(( (INSTALL_SIZE + EXISTING_K * 1024 + 2097152) / 1024 ))
  if [ "$AVAIL_K" -lt "$NEED_K" ]; then
    err "磁盘空间不足：约需 ${NEED_K} KiB，目录 $PREFIX 可用 ${AVAIL_K} KiB"
    exit 1
  fi
fi

stop_running_server() {
  _srv_target="$PREFIX/agent-internals/server.mjs"
  _srv_pids=''
  for _srv_proc in /proc/[0-9]*; do
    [ -r "$_srv_proc/cmdline" ] || continue
    _srv_pid=${_srv_proc#/proc/}
    [ "$_srv_pid" = "$$" ] && continue
    if tr '\0' ' ' < "$_srv_proc/cmdline" 2>/dev/null | grep -Fq "$_srv_target"; then
      _srv_pids="$_srv_pids $_srv_pid"
    fi
  done
  [ -n "$_srv_pids" ] || return 0
  say "检测到运行中的本地服务，正在停止（$_srv_pids）..."
  kill -TERM $_srv_pids 2>/dev/null || true
  _srv_waited=0
  while [ "$_srv_waited" -lt 5 ]; do
    _srv_alive=''
    for _srv_pid in $_srv_pids; do
      kill -0 "$_srv_pid" 2>/dev/null && _srv_alive="$_srv_alive $_srv_pid"
    done
    [ -n "$_srv_alive" ] || break
    sleep 1
    _srv_waited=$((_srv_waited + 1))
  done
  if [ -n "$_srv_alive" ]; then
    say "本地服务未退出，强制结束（$_srv_alive）..."
    kill -KILL $_srv_alive 2>/dev/null || true
  fi
}
stop_running_server

say "安装目录: $PREFIX"
say "正在解压文件..."

PREFIX_PARENT=$(dirname "$PREFIX")
STAGE="$PREFIX_PARENT/.agent-internals-stage.$$"
BACKUP="$PREFIX_PARENT/.agent-internals-backup.$$"
BACKUP_MADE=0
INSTALL_OK=0
PRESERVED_ENV=0

rollback_install() {
  if [ "$BACKUP_MADE" = "1" ] && [ -d "$BACKUP" ]; then
    rm -rf "$PREFIX" 2>/dev/null || true
    if mv "$BACKUP" "$PREFIX" 2>/dev/null; then
      say "安装失败，已回滚到安装前状态。"
      BACKUP_MADE=0
    else
      err "自动回滚失败：已保留备份，请手工执行: mv \"$BACKUP\" \"$PREFIX\""
    fi
  elif [ "$PREFIX_PREEXISTED" = "0" ] && [ -n "$PREFIX" ]; then
    rm -rf "$PREFIX" 2>/dev/null || true
  fi
}

finish() {
  _finish_code=$?
  trap - EXIT INT TERM HUP
  if [ "$INSTALL_OK" != "1" ]; then
    rollback_install
    [ "$_finish_code" = "0" ] && _finish_code=1
  fi
  if [ -n "$STAGE" ] && [ -d "$STAGE" ]; then
    rm -rf "$STAGE" 2>/dev/null || true
  fi
  if [ "$INSTALL_OK" = "1" ] && [ -n "$BACKUP" ] && [ -d "$BACKUP" ]; then
    rm -rf "$BACKUP" 2>/dev/null || true
  fi
  exit "$_finish_code"
}

on_signal() {
  trap - EXIT INT TERM HUP
  if [ "$INSTALL_OK" != "1" ]; then
    rollback_install
  fi
  if [ -n "$STAGE" ] && [ -d "$STAGE" ]; then
    rm -rf "$STAGE" 2>/dev/null || true
  fi
  if [ "$INSTALL_OK" = "1" ] && [ -n "$BACKUP" ] && [ -d "$BACKUP" ]; then
    rm -rf "$BACKUP" 2>/dev/null || true
  fi
  exit 130
}

trap finish EXIT
trap on_signal INT TERM HUP

rm -rf "$STAGE"
mkdir -p "$STAGE" || { err "无法创建临时目录: $STAGE"; exit 1; }

if ! tail -n +"$SKIP_LINE" "$SCRIPT_PATH" | tar -xJf - -C "$STAGE"; then
  err "解压失败（安装包可能损坏）"
  exit 1
fi
if [ ! -f "$STAGE/agent-internals/start.sh" ]; then
  err "安装包缺少 agent-internals/start.sh，发布包不完整"
  exit 1
fi

# 既有 .env 由用户维护，升级时原样保留。
if [ -f "$PREFIX/agent-internals/.env" ]; then
  cp -p "$PREFIX/agent-internals/.env" "$STAGE/agent-internals/.env" || {
    err "保留既有配置失败: $PREFIX/agent-internals/.env"
    exit 1
  }
  PRESERVED_ENV=1
  say "已保留既有配置: agent-internals/.env"
fi

printf '%s\n' "$PREFIX" > "$STAGE/.agent-internals-install-root" || {
  err "无法写入安装根标记: $STAGE/.agent-internals-install-root"
  exit 1
}
chmod 0600 "$STAGE/.agent-internals-install-root" 2>/dev/null || true

cat > "$STAGE/uninstall.sh" <<'AGENT_INTERNALS_UNINSTALL_EOF'
#!/bin/sh
# Agent 内部 2.0 卸载脚本（由安装包生成；与本脚本同目录即安装根）
APP_ID='agent-internals'
APP_NAME='Agent-Internals'
say() { printf '%s\n' "$*"; }
err() { printf '%s\n' "[错误] $*" >&2; }

SELF="$0"
if command -v readlink >/dev/null 2>&1; then
  _real=$(readlink -f "$SELF" 2>/dev/null || true)
  [ -n "$_real" ] && SELF="$_real"
fi
PREFIX=$(cd "$(dirname "$SELF")" && pwd -P) || { err "无法定位安装目录"; exit 1; }
HOME_REAL=$(cd "${HOME:-/}" 2>/dev/null && pwd -P || true)

ROOT_MARK="$PREFIX/.agent-internals-install-root"
if [ ! -f "$ROOT_MARK" ]; then
  err "拒绝卸载：$PREFIX 缺少安装根标记 .agent-internals-install-root（安装不完整或脚本被移动/复制）"
  exit 1
fi
MARK_ROOT=$(cat "$ROOT_MARK" 2>/dev/null || true)
if [ -z "$MARK_ROOT" ] || [ "$MARK_ROOT" != "$PREFIX" ]; then
  err "拒绝卸载：安装根标记不匹配（安装目录可能已被移动/复制）: $PREFIX"
  exit 1
fi
case "$PREFIX" in
  "$HOME"|"$HOME/"|"$HOME_REAL"|"$HOME_REAL/"|/|/tmp|/var/tmp|"")
    err "拒绝卸载：安装根为家目录/系统根（拒绝删除）: $PREFIX"
    exit 1
    ;;
esac
if [ ! -f "$PREFIX/agent-internals/start.sh" ]; then
  err "拒绝卸载：$PREFIX 下未找到 Agent 内部 应用本体（脚本可能被移动/链接）"
  exit 1
fi

TARGET="$PREFIX/agent-internals/server.mjs"
PIDS=''
for PROC in /proc/[0-9]*; do
  [ -r "$PROC/cmdline" ] || continue
  PID=${PROC#/proc/}
  [ "$PID" = "$$" ] && continue
  if tr '\0' ' ' < "$PROC/cmdline" 2>/dev/null | grep -Fq "$TARGET"; then
    PIDS="$PIDS $PID"
  fi
done
if [ -n "$PIDS" ]; then
  say "检测到运行中的本地服务，正在停止（$PIDS）..."
  kill -TERM $PIDS 2>/dev/null || true
  sleep 1
  for PID in $PIDS; do
    kill -0 "$PID" 2>/dev/null && kill -KILL "$PID" 2>/dev/null || true
  done
fi

say "将卸载 Agent 内部 2.0（安装目录: $PREFIX）"
printf '确认删除安装目录及桌面/菜单快捷方式? [y/N] '
REPLY=''
read REPLY || true
case "$REPLY" in
  y|Y|yes|YES) ;;
  *) say "已取消"; exit 0 ;;
esac

DESKTOP_DIR=$(xdg-user-dir DESKTOP 2>/dev/null || true)
if [ -z "$DESKTOP_DIR" ] || [ ! -d "$DESKTOP_DIR" ]; then
  if [ -d "$HOME/桌面" ]; then
    DESKTOP_DIR="$HOME/桌面"
  elif [ -d "$HOME/Desktop" ]; then
    DESKTOP_DIR="$HOME/Desktop"
  fi
fi

MENU_OWNED=0
remove_owned_desktop() {
  _rd_path=$1
  _rd_label=$2
  [ -e "$_rd_path" ] || return 0
  _rd_owned=0
  if [ -r "$_rd_path" ] && grep -F 'Exec=' "$_rd_path" 2>/dev/null | head -n 1 | grep -Fq "$PREFIX/agent-internals/start.sh"; then
    _rd_owned=1
  fi
  if [ "$_rd_owned" = "1" ]; then
    rm -f "$_rd_path" && say "  已删除本安装入口: $_rd_path"
    [ "$_rd_label" = "菜单入口" ] && MENU_OWNED=1
  else
    say "  [提示] 保留非本安装创建的$_rd_label（Exec 不指向 $PREFIX）: $_rd_path"
  fi
}
remove_owned_desktop "$DESKTOP_DIR/$APP_NAME.desktop" "桌面入口"
remove_owned_desktop "$HOME/.local/share/applications/$APP_ID.desktop" "菜单入口"

ICON_FILE="$HOME/.local/share/icons/hicolor/256x256/apps/$APP_ID.png"
if [ -f "$ICON_FILE" ]; then
  if [ "$MENU_OWNED" = "1" ]; then
    rm -f "$ICON_FILE" && say "  已删除本安装图标: $ICON_FILE"
  else
    say "  [提示] 保留非本安装创建的图标: $ICON_FILE"
  fi
fi

if ! (cd "$HOME" && rm -rf "$PREFIX"); then
  err "卸载失败：无法删除 $PREFIX，请检查权限后重试"
  exit 1
fi
say "卸载完成。"
AGENT_INTERNALS_UNINSTALL_EOF
chmod 0755 "$STAGE/uninstall.sh" 2>/dev/null || true
chmod 0755 "$STAGE/agent-internals/start.sh" 2>/dev/null || true
if [ -f "$STAGE/install_desktop.sh" ]; then
  chmod 0755 "$STAGE/install_desktop.sh" 2>/dev/null || true
fi

if [ -e "$PREFIX" ]; then
  rm -rf "$BACKUP"
  mv "$PREFIX" "$BACKUP" || {
    err "无法备份现有安装目录: $PREFIX"
    exit 1
  }
  BACKUP_MADE=1
fi
mv "$STAGE" "$PREFIX" || {
  err "无法写入安装目录: $PREFIX"
  exit 1
}

INSTALL_OK=1
if [ -n "$BACKUP" ] && [ -d "$BACKUP" ]; then
  rm -rf "$BACKUP" 2>/dev/null || true
fi
BACKUP=''
trap - EXIT INT TERM HUP

DESKTOP_REGISTERED=0
if [ "$DO_DESKTOP" = "1" ]; then
  if [ -f "$PREFIX/install_desktop.sh" ]; then
    say "注册桌面快捷方式/开始菜单..."
    if sh "$PREFIX/install_desktop.sh"; then
      DESKTOP_REGISTERED=1
    else
      say "[警告] 桌面快捷方式注册失败（不影响软件本体）"
    fi
  else
    say "[警告] 载荷缺少 install_desktop.sh，跳过桌面/开始菜单注册（不影响软件本体）"
    DO_DESKTOP=0
  fi
fi

say ""
say "============================================"
say "  安装完成！（Agent 内部 2.0 v$APP_VERSION）"
say "============================================"
say "  安装目录: $PREFIX"
if [ "$PRESERVED_ENV" = "1" ]; then
  say "  已保留配置: agent-internals/.env"
fi
if [ "$DESKTOP_REGISTERED" = "1" ]; then
  say "  启动方式: 桌面/开始菜单的「Agent 内部 2.0」图标，或运行:"
else
  say "  启动方式: 运行:"
fi
say "            $PREFIX/agent-internals/start.sh"
if [ "$DESKTOP_SKIP_TEMP" = "1" ]; then
  say "            （临时目录安装，未注册桌面/开始菜单入口）"
elif [ "$DESKTOP_REGISTERED" != "1" ]; then
  say "            （未注册桌面/开始菜单入口；可运行 $PREFIX/install_desktop.sh 注册）"
fi
say "  真实 LLM: 复制 $PREFIX/agent-internals/.env.example 为 .env 并填写 LLM_API_KEY"
say "  卸载:     $PREFIX/uninstall.sh"
say "============================================"
exit 0
#__PAYLOAD_BELOW__
