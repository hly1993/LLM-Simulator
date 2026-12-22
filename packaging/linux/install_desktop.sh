#!/bin/sh
# Agent 内部 2.0 - 桌面快捷方式安装脚本
# 在安装根目录运行一次，创建桌面快捷方式、开始菜单入口与用户图标。
# 也用于临时目录试装后的手工复查（会提示可能覆盖正式安装入口）。
set -e
cd "$(dirname "$0")"
ROOT=$(pwd -P)
APP_ID='agent-internals'
APP_NAME='Agent-Internals'
APP_DISPLAY_NAME='Agent 内部 2.0'
APP_DIR="$ROOT/agent-internals"
ICON_NAME='app_logo.png'

is_temp_dir() {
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

if is_temp_dir "$ROOT"; then
  echo "[警告] 当前安装根在临时目录（$ROOT）：手动注册桌面/开始菜单会覆盖正式安装的入口。"
  echo "       验证用途可继续；正式安装请从正式安装目录运行。"
fi

if [ ! -f "$APP_DIR/start.sh" ]; then
  echo "[错误] 未找到 $APP_DIR/start.sh，请在完整安装根目录运行本脚本" >&2
  exit 1
fi
chmod 0755 "$APP_DIR/start.sh" 2>/dev/null || true

ICON_SRC=''
if [ -f "$ROOT/$ICON_NAME" ]; then
  ICON_SRC="$ROOT/$ICON_NAME"
else
  echo "[警告] 未找到 $ICON_NAME，桌面图标将使用系统默认图标"
fi

ICON_LINE=''
if [ -n "$ICON_SRC" ]; then
  ICON_LINE="Icon=$ICON_SRC"
fi
DESKTOP_CONTENT="[Desktop Entry]
Type=Application
Version=1.0
Name=$APP_DISPLAY_NAME
Name[en]=Agent Internals 2.0
Comment=LLM Agent 教学游戏
Comment[en]=A browser game about how LLM agents work
Exec=\"$APP_DIR/start.sh\"
Path=$APP_DIR
$ICON_LINE
Terminal=true
Categories=Game;Education;
"

if [ -n "$ICON_SRC" ]; then
  echo "[1/4] 安装图标到用户主题目录..."
  ICON_DIR="$HOME/.local/share/icons/hicolor/256x256/apps"
  mkdir -p "$ICON_DIR"
  cp "$ICON_SRC" "$ICON_DIR/$APP_ID.png"
  if [ ! -f "$HOME/.local/share/icons/hicolor/index.theme" ] && [ -f /usr/share/icons/hicolor/index.theme ]; then
    cp /usr/share/icons/hicolor/index.theme "$HOME/.local/share/icons/hicolor/"
  fi
  gtk-update-icon-cache -f -t "$HOME/.local/share/icons/hicolor" 2>/dev/null || true
else
  echo "[1/4] 跳过图标安装（未找到 $ICON_NAME）"
fi

echo "[2/4] 注册到开始菜单..."
mkdir -p "$HOME/.local/share/applications"
printf '%s\n' "$DESKTOP_CONTENT" > "$HOME/.local/share/applications/$APP_ID.desktop"
chmod 0755 "$HOME/.local/share/applications/$APP_ID.desktop"
update-desktop-database "$HOME/.local/share/applications" 2>/dev/null || true

echo "[3/4] 创建桌面快捷方式..."
DESKTOP_DIR="$(xdg-user-dir DESKTOP 2>/dev/null || true)"
if [ -z "$DESKTOP_DIR" ] || [ ! -d "$DESKTOP_DIR" ]; then
  if [ -d "$HOME/桌面" ]; then
    DESKTOP_DIR="$HOME/桌面"
  elif [ -d "$HOME/Desktop" ]; then
    DESKTOP_DIR="$HOME/Desktop"
  else
    DESKTOP_DIR="$HOME/Desktop"
    mkdir -p "$DESKTOP_DIR"
  fi
fi
printf '%s\n' "$DESKTOP_CONTENT" > "$DESKTOP_DIR/$APP_NAME.desktop"
chmod 0755 "$DESKTOP_DIR/$APP_NAME.desktop"

echo "[4/4] 生成本地启动器..."
printf '%s\n' "$DESKTOP_CONTENT" > "$ROOT/$APP_NAME.desktop"
chmod 0755 "$ROOT/$APP_NAME.desktop"

echo ""
echo "============================================"
echo "  桌面快捷方式安装完成！"
echo "============================================"
echo "  桌面快捷方式: $DESKTOP_DIR/$APP_NAME.desktop"
echo "  开始菜单:     搜索「$APP_DISPLAY_NAME」"
echo "  本地启动器:   $ROOT/$APP_NAME.desktop"
echo ""
echo "  快捷方式会打开终端启动本地服务（Ctrl+C 可停止）。"
echo "  需要纯离线打开时，在终端运行: $APP_DIR/start.sh --offline"
echo "  首次双击若提示「不受信任的启动器」，选择「信任/允许启动」即可。"
echo "============================================"
