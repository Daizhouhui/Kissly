#!/usr/bin/env bash
# Small adb wrapper for debugging Kissly on a connected Android device.
#
# Usage:
#   bash scripts/dev/device.sh <command> [args]
#
# Commands:
#   devices                 list devices with friendly names and current binding
#   reverse [host_port]     map phone tcp:8081 -> computer tcp:<metro_port>
#   pid                     print the app pid
#   screenshot [path]       save a PNG screenshot (default /tmp/kissly-screen.png)
#   tap <x> <y>             tap a physical-pixel coordinate
#   swipe <x1> <y1> <x2> <y2> [ms]
#   key <keycode>           send a key event (e.g. 4 = back)
#   logs [lines]            dump the app's logcat (default 400 lines)
#   reload                  force-stop and relaunch the app
#   open <route-or-url>     deep link, e.g. "player?videoId=abc" or a full URL
#   install [apk]           install a debug APK and keep app data
#   forward                 forward the WebView devtools socket to tcp:<cdp_port>
#   targets                 list WebView debug targets (via cdp.mjs)
#
# Device selection (from this worktree's .kissly-local.md):
#   0) no device bound (device_name / phone_model / serial all empty) -> stop; code-only worktree
#   1) bound serial online -> use it
#   2) only one authorized device online -> auto use it
#   3) multiple online -> bound model unique match; otherwise stop
#
# Environment:
#   ANDROID_HOME / ANDROID_SDK_ROOT / ADB   how to find adb
#   KISSLY_PACKAGE                         default com.kissly.app
#   KISSLY_ACTIVITY                        default com.kissly.app/.MainActivity
#   KISSLY_METRO_PORT                      override metro_port from .kissly-local.md
#   KISSLY_CDP_PORT                        override cdp_port from .kissly-local.md
#
# This script is development-only. It assumes a debug build.

set -euo pipefail

PKG="${KISSLY_PACKAGE:-com.kissly.app}"
ACTIVITY="${KISSLY_ACTIVITY:-com.kissly.app/.MainActivity}"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/../.." && pwd)"
LOCAL_FILE="$ROOT_DIR/.kissly-local.md"

BOUND_WORKSPACE=""
BOUND_BRANCH=""
BOUND_DEVICE_NAME=""
BOUND_MODEL=""
BOUND_SERIAL=""
BOUND_METRO_PORT=""
BOUND_CDP_PORT=""
SERIAL=""
MODEL=""
DEVICE_NAME=""
ONLINE_INFO=""
SELECTION_WARNING=""

trim() {
  local value="$1"
  value="${value#"${value%%[![:space:]]*}"}"
  value="${value%"${value##*[![:space:]]}"}"
  printf '%s' "$value"
}

load_binding() {
  [ -f "$LOCAL_FILE" ] || return 0
  local line
  while IFS= read -r line || [ -n "$line" ]; do
    line="${line%$'\r'}"
    case "$line" in
      workspace:*) BOUND_WORKSPACE="$(trim "${line#workspace:}")" ;;
      branch:*) BOUND_BRANCH="$(trim "${line#branch:}")" ;;
      device_name:*) BOUND_DEVICE_NAME="$(trim "${line#device_name:}")" ;;
      phone_label:*) [ -n "$BOUND_DEVICE_NAME" ] || BOUND_DEVICE_NAME="$(trim "${line#phone_label:}")" ;;
      phone_model:*) BOUND_MODEL="$(trim "${line#phone_model:}")" ;;
      serial:*) BOUND_SERIAL="$(trim "${line#serial:}")" ;;
      metro_port:*) BOUND_METRO_PORT="$(trim "${line#metro_port:}")" ;;
      cdp_port:*) BOUND_CDP_PORT="$(trim "${line#cdp_port:}")" ;;
    esac
  done < "$LOCAL_FILE"
}

find_adb() {
  if [ -n "${ADB:-}" ] && [ -e "$ADB" ]; then
    printf '%s\n' "$ADB"
    return
  fi
  if command -v adb >/dev/null 2>&1; then
    command -v adb
    return
  fi
  for candidate in \
    "${ANDROID_HOME:-}/platform-tools/adb" \
    "${ANDROID_SDK_ROOT:-}/platform-tools/adb" \
    "${LOCALAPPDATA:-}/Android/Sdk/platform-tools/adb.exe" \
    "$HOME/Library/Android/sdk/platform-tools/adb" \
    "$HOME/Android/Sdk/platform-tools/adb"; do
    if [ -n "$candidate" ] && [ -e "$candidate" ]; then
      printf '%s\n' "$candidate"
      return
    fi
  done
  echo "adb not found. Set ANDROID_HOME, ANDROID_SDK_ROOT or ADB." >&2
  exit 1
}

load_binding
METRO_PORT="${KISSLY_METRO_PORT:-${BOUND_METRO_PORT:-8081}}"
CDP_PORT="${KISSLY_CDP_PORT:-${BOUND_CDP_PORT:-9222}}"
export KISSLY_CDP_PORT="$CDP_PORT"
ADB_BIN="$(find_adb)"

check_binding_branch() {
  [ -n "$BOUND_BRANCH" ] || return 0
  local current
  current="$(cd "$ROOT_DIR" && git branch --show-current 2>/dev/null || true)"
  if [ "$current" != "$BOUND_BRANCH" ]; then
    echo "工作树分支不匹配：.kissly-local.md 绑定为 $BOUND_BRANCH，当前分支是 ${current:-未知}。请先修正绑定，脚本不会擅自切换或猜设备。" >&2
    exit 1
  fi
}

friendly_name_for() {
  local model="$1"
  if [ -n "$BOUND_MODEL" ] && [ "$model" = "$BOUND_MODEL" ] && [ -n "$BOUND_DEVICE_NAME" ]; then
    printf '%s' "$BOUND_DEVICE_NAME"
    return
  fi
  case "$model" in
    2410DPN6CC) printf '%s' "小米15 Pro" ;;
    22041211AC) printf '%s' "红米K50" ;;
    *) printf '%s' "${model:-未知型号}" ;;
  esac
}

device_label() {
  local serial="$1"
  local model="$2"
  local name
  name="$(friendly_name_for "$model")"
  if [ -n "$model" ]; then
    printf '%s（%s / %s）' "$name" "$model" "${serial:-无序列号}"
  else
    printf '%s（%s）' "$name" "${serial:-无序列号}"
  fi
}

bound_label() {
  local name="${BOUND_DEVICE_NAME:-$(friendly_name_for "$BOUND_MODEL")}"
  if [ -n "$BOUND_SERIAL" ] && [ -n "$BOUND_MODEL" ]; then
    printf '%s（%s / %s）' "$name" "$BOUND_MODEL" "$BOUND_SERIAL"
  elif [ -n "$BOUND_MODEL" ]; then
    printf '%s（%s）' "$name" "$BOUND_MODEL"
  elif [ -n "$BOUND_SERIAL" ]; then
    printf '%s（%s）' "$name" "$BOUND_SERIAL"
  else
    printf '未绑定'
  fi
}

online_devices() {
  "$ADB_BIN" devices -l 2>/dev/null | tr -d '\r' | awk 'NR>1 && $2=="device" {
    serial=$1; model="";
    for (i=3; i<=NF; i++) {
      if ($i ~ /^model:/) { model=$i; sub(/^model:/, "", model); }
    }
    print serial "\t" model;
  }'
}

all_devices() {
  "$ADB_BIN" devices -l 2>/dev/null | tr -d '\r' | awk 'NR>1 && NF>=2 {
    serial=$1; state=$2; model="";
    for (i=3; i<=NF; i++) {
      if ($i ~ /^model:/) { model=$i; sub(/^model:/, "", model); }
    }
    print serial "\t" state "\t" model;
  }'
}

line_for_serial() {
  printf '%s\n' "$ONLINE_INFO" | awk -F '\t' -v wanted="$1" '$1==wanted { print; exit }'
}

line_for_model() {
  printf '%s\n' "$ONLINE_INFO" | awk -F '\t' -v wanted="$1" '$2==wanted { print; exit }'
}

count_model() {
  printf '%s\n' "$ONLINE_INFO" | awk -F '\t' -v wanted="$1" '$2==wanted { count++ } END { print count+0 }'
}

first_online_line() {
  printf '%s\n' "$ONLINE_INFO" | awk 'NF { print; exit }'
}

set_selected() {
  local line="$1"
  IFS=$'\t' read -r SERIAL MODEL <<< "$line"
  DEVICE_NAME="$(friendly_name_for "$MODEL")"
}

print_online_devices() {
  local serial model
  while IFS=$'\t' read -r serial model; do
    [ -n "$serial" ] || continue
    printf '  - %s\n' "$(device_label "$serial" "$model")"
  done <<< "$ONLINE_INFO"
}

resolve_device() {
  if [ -n "$SERIAL" ]; then
    return 0
  fi

  if [ -z "$BOUND_DEVICE_NAME" ] && [ -z "$BOUND_MODEL" ] && [ -z "$BOUND_SERIAL" ]; then
    echo "当前工作树未绑定设备：.kissly-local.md 的 device_name / phone_model / serial 为空，该分支不做真机调试。如需真机调试请先在 .kissly-local.md 中绑定设备。" >&2
    exit 1
  fi

  ONLINE_INFO="$(online_devices)"
  local count line model_count
  count="$(printf '%s\n' "$ONLINE_INFO" | awk 'NF { n++ } END { print n+0 }')"

  if [ "$count" -eq 0 ]; then
    echo "没有在线的已授权 Android 设备。请检查数据线、USB 调试，并运行：\"$ADB_BIN\" devices -l" >&2
    exit 1
  fi

  if [ -n "$BOUND_SERIAL" ]; then
    line="$(line_for_serial "$BOUND_SERIAL")"
    if [ -n "$line" ]; then
      set_selected "$line"
      return 0
    fi
  fi

  if [ "$count" -eq 1 ]; then
    line="$(first_online_line)"
    set_selected "$line"
    if [ -n "$BOUND_SERIAL" ] || [ -n "$BOUND_MODEL" ]; then
      SELECTION_WARNING="优先设备不在线，已自动适配唯一在线设备"
    fi
    return 0
  fi

  if [ -n "$BOUND_MODEL" ]; then
    model_count="$(count_model "$BOUND_MODEL")"
    if [ "$model_count" -eq 1 ]; then
      line="$(line_for_model "$BOUND_MODEL")"
      set_selected "$line"
      SELECTION_WARNING="优先序列号不在线，已按型号匹配唯一在线设备"
      return 0
    fi
  fi

  {
    echo "无法唯一确定要操作的设备：多台设备在线，且与当前工作树绑定不唯一。"
    echo "当前工作树：${BOUND_BRANCH:-未知}，优先绑定：$(bound_label)"
    echo "在线设备："
    print_online_devices
    echo "请只保留目标手机在线，或更新 .kissly-local.md 后重试；脚本不会自动猜设备。"
  } >&2
  exit 1
}

require_device() {
  check_binding_branch
  resolve_device
  if [ -n "$SELECTION_WARNING" ]; then
    echo "提示：$SELECTION_WARNING：$(device_label "$SERIAL" "$MODEL")" >&2
  fi
  echo "使用设备：$(device_label "$SERIAL" "$MODEL")" >&2
}

app_pid() {
  "$ADB_BIN" -s "$SERIAL" shell pidof "$PKG" 2>/dev/null | tr -d '\r' || true
}

cmd_devices() {
  local current rows serial state model marker label
  current="$(cd "$ROOT_DIR" && git branch --show-current 2>/dev/null || true)"
  echo "工作树：${current:-未知}${BOUND_BRANCH:+（绑定分支：$BOUND_BRANCH）}"
  echo "优先设备：$(bound_label)"
  echo "端口：Metro $METRO_PORT（手机 tcp:8081 -> 电脑 tcp:$METRO_PORT）｜CDP $CDP_PORT"
  rows="$(all_devices)"
  if [ -z "$rows" ]; then
    echo "设备：无（运行 \"$ADB_BIN\" devices -l 检查连接）"
    return 0
  fi
  echo "设备："
  while IFS=$'\t' read -r serial state model; do
    [ -n "$serial" ] || continue
    label="$(device_label "$serial" "$model")"
    case "$state" in
      device)
        marker=""
        if [ -n "$BOUND_SERIAL" ] && [ "$serial" = "$BOUND_SERIAL" ]; then
          marker=" ← 绑定优先"
        fi
        printf '  - %s [在线]%s\n' "$label" "$marker"
        ;;
      unauthorized)
        printf '  - %s [未授权：请在手机上允许 USB 调试]\n' "$label"
        ;;
      *)
        printf '  - %s [%s]\n' "$label" "$state"
        ;;
    esac
  done <<< "$rows"
}

usage() {
  sed -n '2,/^$/p' "$0" | sed 's/^# \{0,1\}//'
}

cmd="${1:-help}"
shift || true

case "$cmd" in
  help|-h|--help)
    usage
    ;;
  devices)
    check_binding_branch
    cmd_devices
    ;;
  reverse)
    require_device
    host_port="${1:-$METRO_PORT}"
    "$ADB_BIN" -s "$SERIAL" reverse "tcp:8081" "tcp:$host_port" >/dev/null
    echo "$DEVICE_NAME：已映射 手机 tcp:8081 -> 电脑 tcp:$host_port（Metro）"
    ;;
  pid)
    require_device
    app_pid
    ;;
  screenshot|shot)
    require_device
    out="${1:-/tmp/kissly-screen.png}"
    "$ADB_BIN" -s "$SERIAL" exec-out screencap -p > "$out"
    echo "$out"
    ;;
  tap)
    require_device
    if [ "$#" -lt 2 ]; then echo "usage: device.sh tap <x> <y>" >&2; exit 1; fi
    "$ADB_BIN" -s "$SERIAL" shell input tap "$1" "$2"
    ;;
  swipe)
    require_device
    if [ "$#" -lt 4 ]; then
      echo "usage: device.sh swipe <x1> <y1> <x2> <y2> [durationMs]" >&2
      exit 1
    fi
    "$ADB_BIN" -s "$SERIAL" shell input swipe "$1" "$2" "$3" "$4" "${5:-300}"
    ;;
  key)
    require_device
    if [ "$#" -lt 1 ]; then echo "usage: device.sh key <keycode>" >&2; exit 1; fi
    "$ADB_BIN" -s "$SERIAL" shell input keyevent "$1"
    ;;
  logs|logcat)
    require_device
    lines="${1:-400}"
    pid="$(app_pid)"
    if [ -n "$pid" ]; then
      "$ADB_BIN" -s "$SERIAL" logcat -d --pid="$pid" -t "$lines"
    else
      echo "App is not running; showing the last $lines device log lines." >&2
      "$ADB_BIN" -s "$SERIAL" logcat -d -t "$lines"
    fi
    ;;
  reload)
    require_device
    "$ADB_BIN" -s "$SERIAL" shell am force-stop "$PKG" >/dev/null 2>&1 || true
    "$ADB_BIN" -s "$SERIAL" shell am start -n "$ACTIVITY" >/dev/null
    echo "reloaded $PKG"
    ;;
  open)
    require_device
    if [ "$#" -lt 1 ]; then
      echo "usage: device.sh open <route-or-url>  (e.g. player?videoId=abc)" >&2
      exit 1
    fi
    arg="$1"
    case "$arg" in
      *://*) url="$arg" ;;
      *) url="kissly:///${arg#/}" ;;
    esac
    "$ADB_BIN" -s "$SERIAL" shell am start -a android.intent.action.VIEW -d "$url" >/dev/null
    echo "opened $url"
    ;;
  install)
    require_device
    apk="${1:-$ROOT_DIR/android/app/build/outputs/apk/debug/app-debug.apk}"
    if [ ! -f "$apk" ]; then
      echo "APK not found: $apk" >&2
      exit 1
    fi
    "$ADB_BIN" -s "$SERIAL" install -r "$apk"
    ;;
  forward)
    require_device
    pid="$(app_pid)"
    if [ -z "$pid" ]; then
      echo "App is not running. Start it first: device.sh reload" >&2
      exit 1
    fi
    "$ADB_BIN" -s "$SERIAL" forward --remove "tcp:$CDP_PORT" >/dev/null 2>&1 || true
    "$ADB_BIN" -s "$SERIAL" forward "tcp:$CDP_PORT" "localabstract:webview_devtools_remote_$pid" >/dev/null
    echo "WebView devtools: $DEVICE_NAME -> http://127.0.0.1:$CDP_PORT/json (pid $pid)"
    curl -s --max-time 5 "http://127.0.0.1:$CDP_PORT/json" || true
    echo
    ;;
  targets)
    check_binding_branch
    node "$SCRIPT_DIR/cdp.mjs" targets "${1:-}"
    ;;
  *)
    echo "Unknown command: $cmd" >&2
    usage >&2
    exit 1
    ;;
esac