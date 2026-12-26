#!/usr/bin/env bash
# Kissly wave-3 dual-device acceptance smoke script.
#
# 在 knny 的两台真机（小米15 Pro / 红米K50）上完成波次3 验收的启动冒烟：
#   1) 设备选择（两台真机；所有 adb 命令始终带 -s <serial>）
#   2) dev client 启动（两条路径：既有调试包 / 全新构建）
#   3) Metro 启动与 adb reverse tcp:8081
#   4) 启动冒烟（am start + logcat 崩溃检测 + 超时判定）
#   5) 截图/日志归档到 .artifacts/smoke/<timestamp>-<tag>/
#
# 兼容 Windows git-bash 与 Linux（波次3 在 knny 执行）。
# 真机执行标注：待波次3（云主机只做语法 / --help / --dry-run 自测）。
#
# 设备选择：
#   小米15 Pro：型号 2410DPN6CC；序列号优先读当前工作树 .kissly-local.md 的 serial，
#               否则按型号从 adb devices -l 唯一匹配。
#   红米K50：  型号 22041211AC；序列号 XWM74DI7TGV4MVU4（CREW.md 真机纪律）。
#
# dev client 两条路径：
#   路径 A（优先，既有调试包）：设备已装 com.kissly.app 时直接复用；
#          新设备用 --apk <app-debug.apk> 安装（只读使用 APK 绝对路径，不改其工作树）。
#   路径 B（全新构建）：--build 执行
#          ORG_GRADLE_PROJECT_reactNativeArchitectures=arm64-v8a npx expo run:android --device <serial> --no-bundler
#          仅首次或改了原生代码 / app.json / 插件后使用；第二台设备复用产出的 app-debug.apk。
#
# 环境变量：ADB / ANDROID_HOME / ANDROID_SDK_ROOT / KISSLY_PACKAGE / KISSLY_ACTIVITY / KISSLY_APK

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/../.." && pwd)"
LOCAL_FILE="$ROOT_DIR/.kissly-local.md"

PKG="${KISSLY_PACKAGE:-com.kissly.app}"
ACTIVITY="${KISSLY_ACTIVITY:-com.kissly.app/.MainActivity}"
XIAOMI_MODEL="2410DPN6CC"
REDMI_MODEL="22041211AC"
REDMI_SERIAL="XWM74DI7TGV4MVU4"

DEVICE_MODE="auto"
EXPLICIT_SERIALS=""
TAG="smoke"
APK_PATH="${KISSLY_APK:-}"
DO_BUILD=0
METRO_PORT=""
NO_METRO=0
METRO_WAIT=120
STARTUP_TIMEOUT=45
ROUTE_WAIT=2
ROUTES="home,podcast,learning,me,settings/more,vocabulary,favorites,history"
DRY_RUN=0

BOUND_SERIAL=""
BOUND_BRANCH=""
BOUND_MODEL=""
BOUND_DEVICE_NAME=""
BOUND_METRO_PORT=""
BOUND_CDP_PORT=""
ADB_BIN=""

TARGET_SERIALS=()
TARGET_NAMES=()
TARGET_MODELS=()

usage() {
  cat <<'EOF'
Kissly 波次3 双真机验收冒烟脚本（Windows git-bash / Linux 通用）

用法：
  bash scripts/dev/smoke.sh [选项]

设备选择：
  --device auto|all|xiaomi|redmi|<serial>   默认 auto：两台都在线则两台都跑，只有一台则跑那一台
  --serial <serial>                         显式指定序列号（可重复，或逗号分隔）
  已知设备：小米15 Pro（型号 2410DPN6CC，序列号优先读 .kissly-local.md）
            红米K50（型号 22041211AC，序列号 XWM74DI7TGV4MVU4）

dev client 启动（两条路径）：
  路径 A（优先，既有调试包）：
    设备已装 com.kissly.app 时直接复用；新设备用 --apk <app-debug.apk> 安装
  路径 B（全新构建）：
    --build 执行 npx expo run:android --device <serial> --no-bundler
    （仅首次或改了原生代码 / app.json / 插件后；第二台设备复用产出的 app-debug.apk）

其他选项：
  --tag <label>            产物目录标签（默认 smoke）
  --apk <path>             既有 debug APK 路径（也可用环境变量 KISSLY_APK）
  --build                  走全新构建路径（npx expo run:android）
  --metro-port <port>      Metro 端口（默认读 .kissly-local.md 的 metro_port，否则 8081）
  --no-metro               不启动 Metro（假定已运行；仍做状态检查与 adb reverse）
  --metro-wait <sec>       等待 Metro 就绪超时（默认 120）
  --startup-timeout <sec>  启动冒烟超时（默认 45）
  --route-wait <sec>       每个深链路由等待截图时间（默认 2）
  --routes <a,b,c>         深链走查路由（默认 home,podcast,learning,me,settings/more,vocabulary,favorites,history）
  --dry-run                只打印计划，不执行 adb/npx（本地自测用）
  -h, --help               显示本帮助

产物（全部落 .artifacts/，不入库）：
  .artifacts/smoke/<YYYYMMDD-HHMMSS>-<tag>/
    devices.txt  metro.log  metro.pid  build.log  results.csv  summary.txt
    <device-slug>/start.txt  logcat-startup.txt  logcat-final.txt  crash-scan.txt
    <device-slug>/screens/<route>.png

退出码：0 全部设备通过；1 任一设备失败或前置条件不满足。
真机执行：待波次3（knny，两台真机在线）。
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --device)
      DEVICE_MODE="${2:-auto}"
      shift 2
      ;;
    --serial)
      if [[ -n "$EXPLICIT_SERIALS" ]]; then
        EXPLICIT_SERIALS="${EXPLICIT_SERIALS},${2:-}"
      else
        EXPLICIT_SERIALS="${2:-}"
      fi
      shift 2
      ;;
    --tag)
      TAG="${2:-smoke}"
      shift 2
      ;;
    --apk)
      APK_PATH="${2:-}"
      shift 2
      ;;
    --build)
      DO_BUILD=1
      shift
      ;;
    --metro-port)
      METRO_PORT="${2:-}"
      shift 2
      ;;
    --no-metro)
      NO_METRO=1
      shift
      ;;
    --metro-wait)
      METRO_WAIT="${2:-120}"
      shift 2
      ;;
    --startup-timeout)
      STARTUP_TIMEOUT="${2:-45}"
      shift 2
      ;;
    --route-wait)
      ROUTE_WAIT="${2:-2}"
      shift 2
      ;;
    --routes)
      ROUTES="${2:-}"
      shift 2
      ;;
    --dry-run)
      DRY_RUN=1
      shift
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      echo "未知参数：$1（用 --help 查看用法）" >&2
      exit 1
      ;;
  esac
done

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

check_binding() {
  local current
  current="$(git -C "$ROOT_DIR" branch --show-current 2>/dev/null || true)"
  if [ ! -f "$LOCAL_FILE" ]; then
    if [ "$DRY_RUN" = "1" ]; then
      echo "[smoke] dry-run 警告：缺少 .kissly-local.md（真机执行会被拒绝）" >&2
      return 0
    fi
    echo "缺少 .kissly-local.md：无法确认当前工作树绑定的设备与分支。请先按 docs/local-debug.md 配置绑定；脚本不会猜设备。" >&2
    exit 1
  fi
  if [ -n "$BOUND_BRANCH" ] && [ "$current" != "$BOUND_BRANCH" ]; then
    if [ "$DRY_RUN" = "1" ]; then
      echo "[smoke] dry-run 警告：工作树分支不匹配（绑定 $BOUND_BRANCH，当前 ${current:-未知}）" >&2
      return 0
    fi
    echo "工作树分支不匹配：.kissly-local.md 绑定为 $BOUND_BRANCH，当前分支是 ${current:-未知}。请先修正绑定，脚本不会擅自切换或猜设备。" >&2
    exit 1
  fi
  if [ -z "$BOUND_DEVICE_NAME" ] && [ -z "$BOUND_MODEL" ] && [ -z "$BOUND_SERIAL" ]; then
    if [ "$DRY_RUN" = "1" ]; then
      echo "[smoke] dry-run 警告：当前工作树未绑定设备（真机执行会被拒绝）" >&2
      return 0
    fi
    echo "当前工作树未绑定设备：.kissly-local.md 的 device_name / phone_model / serial 为空，该分支不做真机调试（如 dev-c）。" >&2
    exit 1
  fi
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
    "${ANDROID_HOME:-}/platform-tools/adb.exe" \
    "${ANDROID_SDK_ROOT:-}/platform-tools/adb" \
    "${ANDROID_SDK_ROOT:-}/platform-tools/adb.exe" \
    "${LOCALAPPDATA:-}/Android/Sdk/platform-tools/adb.exe" \
    "$HOME/AppData/Local/Android/Sdk/platform-tools/adb.exe" \
    "$HOME/Library/Android/sdk/platform-tools/adb" \
    "$HOME/Android/Sdk/platform-tools/adb"; do
    if [ -n "$candidate" ] && [ -e "$candidate" ]; then
      printf '%s\n' "$candidate"
      return
    fi
  done
  return 1
}

friendly_name_for() {
  local model="$1"
  case "$model" in
    "$XIAOMI_MODEL") printf '%s' "小米15 Pro" ;;
    "$REDMI_MODEL") printf '%s' "红米K50" ;;
    *) printf '%s' "${model:-未知型号}" ;;
  esac
}

device_slug() {
  local name="$1"
  case "$name" in
    "小米15 Pro") printf '%s' "xiaomi15pro" ;;
    "红米K50") printf '%s' "redmik50" ;;
    *) printf '%s' "$name" | tr -cd 'A-Za-z0-9._-' ;;
  esac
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

serial_online() {
  local wanted="$1"
  printf '%s\n' "$ONLINE_INFO" | awk -F '\t' -v s="$wanted" '$1==s { found=1 } END { exit found ? 0 : 1 }'
}

model_online_serial() {
  local wanted="$1"
  printf '%s\n' "$ONLINE_INFO" | awk -F '\t' -v m="$wanted" '$2==m { print $1; exit }'
}

add_target() {
  local serial="$1"
  local name="$2"
  local model="$3"
  local existing
  for existing in ${TARGET_SERIALS[@]+"${TARGET_SERIALS[@]}"}; do
    [ "$existing" = "$serial" ] && return 0
  done
  TARGET_SERIALS+=("$serial")
  TARGET_NAMES+=("$name")
  TARGET_MODELS+=("$model")
}

resolve_xiaomi() {
  local serial=""
  if [ -n "$BOUND_SERIAL" ] && serial_online "$BOUND_SERIAL"; then
    local bound_online_model
    bound_online_model="$(printf '%s\n' "$ONLINE_INFO" | awk -F '\t' -v s="$BOUND_SERIAL" '$1==s { print $2; exit }')"
    if [ "$bound_online_model" = "$XIAOMI_MODEL" ] || { [ -z "$bound_online_model" ] && [ "$BOUND_MODEL" = "$XIAOMI_MODEL" ]; }; then
      serial="$BOUND_SERIAL"
    fi
  fi
  if [ -z "$serial" ]; then
    serial="$(model_online_serial "$XIAOMI_MODEL")"
  fi
  if [ -n "$serial" ]; then
    local model="$XIAOMI_MODEL"
    local line
    line="$(printf '%s\n' "$ONLINE_INFO" | awk -F '\t' -v s="$serial" '$1==s { print $2; exit }')"
    [ -n "$line" ] && model="$line"
    add_target "$serial" "小米15 Pro" "$model"
    return 0
  fi
  return 1
}

resolve_redmi() {
  local serial=""
  if serial_online "$REDMI_SERIAL"; then
    serial="$REDMI_SERIAL"
  else
    serial="$(model_online_serial "$REDMI_MODEL")"
  fi
  if [ -n "$serial" ]; then
    local model="$REDMI_MODEL"
    local line
    line="$(printf '%s\n' "$ONLINE_INFO" | awk -F '\t' -v s="$serial" '$1==s { print $2; exit }')"
    [ -n "$line" ] && model="$line"
    add_target "$serial" "红米K50" "$model"
    return 0
  fi
  return 1
}

resolve_targets() {
  ONLINE_INFO=""
  if [ -n "$ADB_BIN" ]; then
    ONLINE_INFO="$(online_devices || true)"
  fi

  if [ "$DRY_RUN" = "1" ] && [ -z "$ONLINE_INFO" ]; then
    echo "[smoke] dry-run：未检测到在线设备，使用已知设备占位打印计划"
    local xiaomi_placeholder="<xiaomi-serial>"
    if [ -n "$BOUND_SERIAL" ] && { [ -z "$BOUND_MODEL" ] || [ "$BOUND_MODEL" = "$XIAOMI_MODEL" ]; }; then
      xiaomi_placeholder="$BOUND_SERIAL"
    fi
    if [ "$DEVICE_MODE" = "redmi" ] || [ "$DEVICE_MODE" = "redmik50" ] || [ "$DEVICE_MODE" = "红米K50" ]; then
      add_target "$REDMI_SERIAL" "红米K50" "$REDMI_MODEL"
    elif [ "$DEVICE_MODE" = "xiaomi" ] || [ "$DEVICE_MODE" = "xiaomi15pro" ] || [ "$DEVICE_MODE" = "小米15 Pro" ]; then
      add_target "$xiaomi_placeholder" "小米15 Pro" "$XIAOMI_MODEL"
    elif [ "$DEVICE_MODE" = "all" ]; then
      add_target "$xiaomi_placeholder" "小米15 Pro" "$XIAOMI_MODEL"
      add_target "$REDMI_SERIAL" "红米K50" "$REDMI_MODEL"
    elif [ -n "$BOUND_SERIAL" ]; then
      add_target "$BOUND_SERIAL" "$(friendly_name_for "$BOUND_MODEL")" "$BOUND_MODEL"
    else
      add_target "$xiaomi_placeholder" "小米15 Pro" "$XIAOMI_MODEL"
      add_target "$REDMI_SERIAL" "红米K50" "$REDMI_MODEL"
    fi
    return 0
  fi

  if [ -n "$EXPLICIT_SERIALS" ]; then
    local old_ifs="$IFS"
    IFS=','
    for serial in $EXPLICIT_SERIALS; do
      IFS="$old_ifs"
      serial="$(trim "$serial")"
      [ -n "$serial" ] || continue
      if [ "$DRY_RUN" != "1" ] && ! serial_online "$serial"; then
        echo "设备 $serial 不在线或未授权。在线设备：" >&2
        printf '%s\n' "$ONLINE_INFO" | sed 's/^/  - /' >&2
        exit 1
      fi
      local model
      model="$(printf '%s\n' "$ONLINE_INFO" | awk -F '\t' -v s="$serial" '$1==s { print $2; exit }')"
      add_target "$serial" "$(friendly_name_for "$model")" "$model"
    done
    IFS="$old_ifs"
    return 0
  fi

  case "$DEVICE_MODE" in
    auto)
      local serial="" model="" count="" model_count=""
      if [ -n "$BOUND_SERIAL" ] && serial_online "$BOUND_SERIAL"; then
        serial="$BOUND_SERIAL"
      else
        count="$(printf '%s\n' "$ONLINE_INFO" | awk 'NF { n++ } END { print n+0 }')"
        if [ "$count" -eq 1 ]; then
          serial="$(printf '%s\n' "$ONLINE_INFO" | awk -F '\t' 'NF { print $1; exit }')"
          echo "[smoke] 提示：优先设备不在线，已自动适配唯一在线设备。" >&2
        elif [ -n "$BOUND_MODEL" ]; then
          model_count="$(printf '%s\n' "$ONLINE_INFO" | awk -F '\t' -v m="$BOUND_MODEL" '$2==m { n++ } END { print n+0 }')"
          if [ "$model_count" -eq 1 ]; then
            serial="$(printf '%s\n' "$ONLINE_INFO" | awk -F '\t' -v m="$BOUND_MODEL" '$2==m { print $1; exit }')"
            echo "[smoke] 提示：优先序列号不在线，已按型号匹配唯一在线设备。" >&2
          fi
        fi
      fi
      if [ -z "$serial" ]; then
        echo "无法唯一确定要操作的设备：多台在线且与当前工作树绑定不唯一。请用 --device <serial|xiaomi|redmi> 指定，或双机验收用 --device all。" >&2
        printf '%s\n' "$ONLINE_INFO" | sed 's/^/  - /' >&2
        exit 1
      fi
      model="$(printf '%s\n' "$ONLINE_INFO" | awk -F '\t' -v s="$serial" '$1==s { print $2; exit }')"
      add_target "$serial" "$(friendly_name_for "$model")" "$model"
      ;;
    all)
      local has_xiaomi=0 has_redmi=0
      resolve_xiaomi && has_xiaomi=1
      resolve_redmi && has_redmi=1
      if [ "$has_xiaomi" -eq 0 ] || [ "$has_redmi" -eq 0 ]; then
        echo "双机验收需要小米15 Pro 与红米K50 同时在线（当前：小米=$has_xiaomi 红米=$has_redmi）。" >&2
        printf '%s\n' "$ONLINE_INFO" | sed 's/^/  - /' >&2
        exit 1
      fi
      ;;
    xiaomi|xiaomi15pro|"小米15 Pro")
      if ! resolve_xiaomi; then
        echo "小米15 Pro 不在线（型号 $XIAOMI_MODEL，绑定序列号 ${BOUND_SERIAL:-未绑定}）。" >&2
        exit 1
      fi
      ;;
    redmi|redmik50|"红米K50")
      if ! resolve_redmi; then
        echo "红米K50 不在线（型号 $REDMI_MODEL，序列号 $REDMI_SERIAL）。" >&2
        exit 1
      fi
      ;;
    *)
      if ! serial_online "$DEVICE_MODE"; then
        echo "设备 $DEVICE_MODE 不在线或未授权。在线设备：" >&2
        printf '%s\n' "$ONLINE_INFO" | sed 's/^/  - /' >&2
        exit 1
      fi
      local model
      model="$(printf '%s\n' "$ONLINE_INFO" | awk -F '\t' -v s="$DEVICE_MODE" '$1==s { print $2; exit }')"
      add_target "$DEVICE_MODE" "$(friendly_name_for "$model")" "$model"
      ;;
  esac
}

print_targets() {
  local i
  for i in "${!TARGET_SERIALS[@]}"; do
    printf '  - %s（%s / %s）\n' "${TARGET_NAMES[$i]}" "${TARGET_MODELS[$i]}" "${TARGET_SERIALS[$i]}"
  done
}

metro_status() {
  if command -v curl >/dev/null 2>&1; then
    curl -fsS --max-time 2 "http://127.0.0.1:${METRO_PORT}/status" 2>/dev/null | grep -q "packager-status:running"
  else
    return 1
  fi
}

ensure_metro() {
  if [ "$DRY_RUN" = "1" ]; then
    if [ "$NO_METRO" = "1" ]; then
      echo "[dry-run] 跳过 Metro 启动（--no-metro）"
    else
      echo "[dry-run] 若 Metro 未运行则启动：npx expo start --dev-client --port $METRO_PORT"
    fi
    return 0
  fi
  if metro_status; then
    echo "[smoke] Metro 已在 127.0.0.1:$METRO_PORT 运行"
    return 0
  fi
  if [ "$NO_METRO" = "1" ]; then
    echo "[smoke] 警告：--no-metro 但 127.0.0.1:$METRO_PORT 未响应；若设备红屏 Unable to load script 请先启动 Metro。" >&2
    return 0
  fi
  if ! command -v npx >/dev/null 2>&1; then
    echo "找不到 npx；请先安装 Node.js 或在仓库根运行 npm ci。" >&2
    exit 1
  fi
  echo "[smoke] 启动 Metro：npx expo start --dev-client --port $METRO_PORT（日志 $OUT_DIR/metro.log）"
  (
    cd "$ROOT_DIR"
    nohup env EXPO_NO_TELEMETRY=1 npx expo start --dev-client --port "$METRO_PORT" > "$OUT_DIR/metro.log" 2>&1 &
    echo $! > "$OUT_DIR/metro.pid"
  )
  local deadline=$(( $(date +%s) + METRO_WAIT ))
  while ! metro_status; do
    if [ "$(date +%s)" -ge "$deadline" ]; then
      echo "等待 Metro 就绪超时（${METRO_WAIT}s）。查看 $OUT_DIR/metro.log" >&2
      exit 1
    fi
    sleep 2
  done
  echo "[smoke] Metro 就绪（pid $(cat "$OUT_DIR/metro.pid" 2>/dev/null || echo '?')）"
}

reverse_port() {
  local serial="$1"
  if [ "$DRY_RUN" = "1" ]; then
    echo "[dry-run] adb -s $serial reverse tcp:8081 tcp:$METRO_PORT"
    return 0
  fi
  "$ADB_BIN" -s "$serial" reverse "tcp:8081" "tcp:$METRO_PORT" >/dev/null
  "$ADB_BIN" -s "$serial" reverse --list 2>/dev/null | tr -d '\r' || true
}

prepare_dev_client() {
  local i serial
  if [ "$DO_BUILD" = "1" ]; then
    local first_serial="${TARGET_SERIALS[0]}"
    if [ "$DRY_RUN" = "1" ]; then
      echo "[dry-run] 全新构建：ORG_GRADLE_PROJECT_reactNativeArchitectures=arm64-v8a npx expo run:android --device $first_serial --no-bundler"
      for i in "${!TARGET_SERIALS[@]}"; do
        [ "$i" -eq 0 ] && continue
        echo "[dry-run] adb -s ${TARGET_SERIALS[$i]} install -r android/app/build/outputs/apk/debug/app-debug.apk"
      done
      return 0
    fi
    echo "[smoke] 路径 B：全新构建并安装到 $first_serial（日志 $OUT_DIR/build.log）"
    (
      cd "$ROOT_DIR"
      ORG_GRADLE_PROJECT_reactNativeArchitectures=arm64-v8a npx expo run:android --device "$first_serial" --no-bundler
    ) 2>&1 | tee "$OUT_DIR/build.log"
    local apk="$ROOT_DIR/android/app/build/outputs/apk/debug/app-debug.apk"
    for i in "${!TARGET_SERIALS[@]}"; do
      [ "$i" -eq 0 ] && continue
      serial="${TARGET_SERIALS[$i]}"
      if [ -f "$apk" ]; then
        echo "[smoke] 安装构建产物到 $serial"
        if ! "$ADB_BIN" -s "$serial" install -r "$apk" > "$OUT_DIR/$(device_slug "${TARGET_NAMES[$i]}")-install.txt" 2>&1; then
          echo "安装构建产物失败：$serial，见 $OUT_DIR/$(device_slug "${TARGET_NAMES[$i]}")-install.txt" >&2
          exit 1
        fi
      else
        echo "构建产物不存在：$apk" >&2
        exit 1
      fi
    done
    return 0
  fi

  if [ -n "$APK_PATH" ]; then
    if [ "$DRY_RUN" != "1" ] && [ ! -f "$APK_PATH" ]; then
      echo "APK 不存在：$APK_PATH" >&2
      exit 1
    fi
    for i in "${!TARGET_SERIALS[@]}"; do
      serial="${TARGET_SERIALS[$i]}"
      if [ "$DRY_RUN" = "1" ]; then
        echo "[dry-run] adb -s $serial install -r $APK_PATH"
      else
        echo "[smoke] 路径 A：安装既有调试包到 $serial"
        "$ADB_BIN" -s "$serial" install -r "$APK_PATH" > "$OUT_DIR/$(device_slug "${TARGET_NAMES[$i]}")-install.txt" 2>&1 || {
          echo "安装失败：$serial，见 $OUT_DIR/$(device_slug "${TARGET_NAMES[$i]}")-install.txt" >&2
          exit 1
        }
      fi
    done
    return 0
  fi

  for i in "${!TARGET_SERIALS[@]}"; do
    serial="${TARGET_SERIALS[$i]}"
    if [ "$DRY_RUN" = "1" ]; then
      echo "[dry-run] adb -s $serial shell pm path $PKG（未安装则提示用 --apk 或 --build）"
      continue
    fi
    local path
    path="$("$ADB_BIN" -s "$serial" shell pm path "$PKG" 2>/dev/null | tr -d '\r' || true)"
    if [ -z "$path" ]; then
      echo "设备 $serial 未安装 $PKG。请用 --apk <app-debug.apk> 安装既有调试包，或加 --build 走全新构建路径。" >&2
      exit 1
    fi
    echo "[smoke] 路径 A：$serial 已安装 $PKG（$path）"
  done
}

PKG_RE="${PKG//./\\.}"
APP_CRASH_PATTERN='FATAL EXCEPTION|AndroidRuntime:|SIGSEGV|SIGABRT|SIGBUS|Unable to load script|Could not connect to development server|Unable to resolve module|Invariant Violation|JSApplicationIllegalArgumentException|ReactNativeJS: .*(Error|Exception)'
PKG_CRASH_PATTERN="Process: ${PKG_RE}|ANR in ${PKG_RE}|${PKG_RE}.*has died|Force finishing activity.*${PKG_RE}"
READY_PATTERN="Displayed ${PKG_RE}|Running \"main\"|ReactNativeJS|\\[KisslyPerf\\] cold-start-ready"

# Scan crash markers for the app only: generic markers from the pid-filtered app
# log, package-specific markers (FATAL block / ANR / process death) from the full
# device log. Prints matching lines and returns 0 when any marker is found.
scan_crash() {
  local app_log="$1" full_log="$2"
  local hits="" pkg_hits="" fatal_blocks=""
  if [ -s "$app_log" ]; then
    hits="$(grep -E "$APP_CRASH_PATTERN" "$app_log" 2>/dev/null || true)"
  fi
  if [ -s "$full_log" ]; then
    pkg_hits="$(grep -E "$PKG_CRASH_PATTERN" "$full_log" 2>/dev/null || true)"
    fatal_blocks="$(awk -v pkg="$PKG" '/FATAL EXCEPTION/ { block=$0; for (i=0; i<4; i++) { if (getline line>0) block=block "\n" line; else break } if (index(block, pkg)>0) print block }' "$full_log" 2>/dev/null || true)"
  fi
  if [ -n "$pkg_hits" ]; then hits="${hits:+$hits$'\n'}$pkg_hits"; fi
  if [ -n "$fatal_blocks" ]; then hits="${hits:+$hits$'\n'}$fatal_blocks"; fi
  if [ -n "$hits" ]; then
    printf '%s\n' "$hits" | head -40
    return 0
  fi
  return 1
}

dump_logs() {
  local serial="$1" pid="$2" app_out="$3" full_out="$4"
  "$ADB_BIN" -s "$serial" logcat -d -v time 2>/dev/null | tr -d '\r' > "$full_out" || true
  if [ -n "$pid" ]; then
    "$ADB_BIN" -s "$serial" logcat -d -v time --pid="$pid" 2>/dev/null | tr -d '\r' > "$app_out" || true
  else
    : > "$app_out"
  fi
}

record_row() {
  local device="$1" serial="$2" step="$3" result="$4" evidence="$5" note="$6"
  note="${note//,/;}"
  printf '%s,%s,%s,%s,%s,%s\n' "$device" "$serial" "$step" "$result" "$evidence" "$note" >> "$RESULTS_CSV"
}

smoke_device() {
  local serial="$1" name="$2" model="$3"
  local slug dir
  slug="$(device_slug "$name")"
  dir="$OUT_DIR/$slug"
  mkdir -p "$dir/screens"

  if [ "$DRY_RUN" = "1" ]; then
    echo "[dry-run] === $name（$model / $serial）==="
    echo "[dry-run] adb -s $serial reverse tcp:8081 tcp:$METRO_PORT"
    echo "[dry-run] adb -s $serial logcat -c"
    echo "[dry-run] adb -s $serial shell am force-stop $PKG"
    echo "[dry-run] adb -s $serial shell am start -W -n $ACTIVITY"
    echo "[dry-run] 轮询 logcat（超时 ${STARTUP_TIMEOUT}s）：崩溃检测 / 就绪检测"
    local route
    local old_ifs="$IFS"
    IFS=','
    for route in $ROUTES; do
      IFS="$old_ifs"
      route="$(trim "$route")"
      [ -n "$route" ] || continue
      local route_file="${route//\//_}"
      if [ "$route" = "home" ]; then
        echo "[dry-run] 截图 home -> $dir/screens/home.png"
      else
        echo "[dry-run] adb -s $serial shell am start -a android.intent.action.VIEW -d kissly:///$route"
        echo "[dry-run] 截图 $route -> $dir/screens/$route_file.png"
      fi
    done
    IFS="$old_ifs"
    echo "[dry-run] 归档 logcat / crash-scan / results.csv"
    return 0
  fi

  echo "[smoke] === $name（$model / $serial）==="
  reverse_port "$serial" > "$dir/reverse.txt"

  "$ADB_BIN" -s "$serial" shell am force-stop "$PKG" >/dev/null 2>&1 || true
  sleep 1
  "$ADB_BIN" -s "$serial" logcat -c >/dev/null 2>&1 || true

  local start_out
  start_out="$("$ADB_BIN" -s "$serial" shell am start -W -n "$ACTIVITY" 2>&1 | tr -d '\r' || true)"
  printf '%s\n' "$start_out" > "$dir/start.txt"
  local total_time wait_time status
  total_time="$(printf '%s\n' "$start_out" | awk -F: '/TotalTime:/ { gsub(/ /,"",$2); print $2; exit }')"
  wait_time="$(printf '%s\n' "$start_out" | awk -F: '/WaitTime:/ { gsub(/ /,"",$2); print $2; exit }')"
  status="$(printf '%s\n' "$start_out" | awk -F: '/Status:/ { gsub(/^ +| +$/,"",$2); print $2; exit }')"
  record_row "$name" "$serial" "am-start" "$([ "$status" = "ok" ] && echo pass || echo fail)" "$slug/start.txt" "TotalTime=${total_time:-?}ms WaitTime=${wait_time:-?}ms Status=${status:-?}"

  local started_at ready=0 crashed=0 reason="" pid="" device_failed=0
  started_at="$(date +%s)"
  if [ "$status" != "ok" ]; then
    device_failed=1
  fi
  while [ $(( $(date +%s) - started_at )) -lt "$STARTUP_TIMEOUT" ]; do
    pid="$("$ADB_BIN" -s "$serial" shell pidof "$PKG" 2>/dev/null | tr -d '\r' || true)"
    dump_logs "$serial" "$pid" "$dir/logcat-app.txt" "$dir/logcat-full.txt"
    if scan_crash "$dir/logcat-app.txt" "$dir/logcat-full.txt" > "$dir/crash-scan.txt"; then
      crashed=1
      reason="logcat 命中崩溃/红屏标记"
      break
    fi
    if grep -Eq "$READY_PATTERN" "$dir/logcat-full.txt"; then
      ready=1
      break
    fi
    if [ -z "$pid" ] && [ $(( $(date +%s) - started_at )) -ge 3 ]; then
      crashed=1
      reason="进程未存活（pidof 为空）"
      break
    fi
    sleep 1
  done

  sleep 2
  pid="$("$ADB_BIN" -s "$serial" shell pidof "$PKG" 2>/dev/null | tr -d '\r' || true)"
  dump_logs "$serial" "$pid" "$dir/logcat-app.txt" "$dir/logcat-full.txt"
  cp "$dir/logcat-full.txt" "$dir/logcat-startup.txt" 2>/dev/null || true
  if scan_crash "$dir/logcat-app.txt" "$dir/logcat-full.txt" > "$dir/crash-scan.txt"; then
    crashed=1
    reason="${reason:-logcat 命中崩溃/红屏标记}"
  else
    echo "no crash markers" > "$dir/crash-scan.txt"
  fi

  local startup_result="pass"
  if [ "$crashed" = "1" ]; then
    startup_result="fail"
  elif [ "$ready" != "1" ]; then
    startup_result="fail"
    reason="启动超时（${STARTUP_TIMEOUT}s 内未出现就绪标记）"
  fi
  record_row "$name" "$serial" "startup" "$startup_result" "$slug/crash-scan.txt" "${reason:-ready in $(( $(date +%s) - started_at ))s}"

  local route
  local old_ifs="$IFS"
  IFS=','
  for route in $ROUTES; do
    IFS="$old_ifs"
    route="$(trim "$route")"
    [ -n "$route" ] || continue
    local route_file="${route//\//_}"
    if [ "$route" != "home" ]; then
      "$ADB_BIN" -s "$serial" shell am start -a android.intent.action.VIEW -d "kissly:///$route" >/dev/null 2>&1 || true
    fi
    sleep "$ROUTE_WAIT"
    "$ADB_BIN" -s "$serial" shell screencap -p /sdcard/kissly-smoke.png >/dev/null 2>&1 || true
    "$ADB_BIN" -s "$serial" pull /sdcard/kissly-smoke.png "$dir/screens/$route_file.png" >/dev/null 2>&1 || true
    "$ADB_BIN" -s "$serial" shell rm -f /sdcard/kissly-smoke.png >/dev/null 2>&1 || true
    local foreground=""
    foreground="$("$ADB_BIN" -s "$serial" shell dumpsys activity activities 2>/dev/null | tr -d '\r' | grep -E 'mResumedActivity|topResumedActivity' | grep -c "$PKG" || true)"
    local alive=""
    alive="$("$ADB_BIN" -s "$serial" shell pidof "$PKG" 2>/dev/null | tr -d '\r' || true)"
    local route_result="pass"
    local route_note=""
    if [ "${foreground:-0}" -eq 0 ]; then
      route_result="fail"
      route_note="前台不是 $PKG"
    fi
    if [ -z "$alive" ]; then
      route_result="fail"
      route_note="${route_note:+$route_note; }进程未存活"
    fi
    if [ "$route_result" != "pass" ]; then
      device_failed=1
    fi
    record_row "$name" "$serial" "route:$route" "$route_result" "$slug/screens/$route_file.png" "$route_note"
  done
  IFS="$old_ifs"

  pid="$("$ADB_BIN" -s "$serial" shell pidof "$PKG" 2>/dev/null | tr -d '\r' || true)"
  dump_logs "$serial" "$pid" "$dir/logcat-app.txt" "$dir/logcat-final.txt"
  if scan_crash "$dir/logcat-app.txt" "$dir/logcat-final.txt" > "$dir/crash-scan.txt"; then
    record_row "$name" "$serial" "final-crash-scan" "fail" "$slug/crash-scan.txt" "最终 logcat 命中崩溃/红屏标记"
    echo "FAIL" > "$dir/result.txt"
    return 1
  else
    echo "no crash markers" > "$dir/crash-scan.txt"
  fi
  if [ "$startup_result" != "pass" ] || [ "$device_failed" = "1" ]; then
    echo "FAIL" > "$dir/result.txt"
    return 1
  fi
  echo "PASS" > "$dir/result.txt"
  return 0
}

main() {
  load_binding
  check_binding
  if [ -z "$METRO_PORT" ]; then
    METRO_PORT="${BOUND_METRO_PORT:-8081}"
  fi

  ADB_BIN="$(find_adb || true)"
  if [ "$DRY_RUN" != "1" ] && [ -z "$ADB_BIN" ]; then
    echo "找不到 adb。请设置 ANDROID_HOME / ANDROID_SDK_ROOT / ADB。" >&2
    exit 1
  fi

  OUT_DIR="$ROOT_DIR/.artifacts/smoke/$(date +%Y%m%d-%H%M%S)-${TAG}"
  RESULTS_CSV="$OUT_DIR/results.csv"
  mkdir -p "$OUT_DIR"
  printf 'device,serial,step,result,evidence,note\n' > "$RESULTS_CSV"

  echo "[smoke] 工作树：$ROOT_DIR"
  echo "[smoke] 产物目录：$OUT_DIR"
  echo "[smoke] Metro 端口：$METRO_PORT（手机 tcp:8081 -> 电脑 tcp:$METRO_PORT）"
  if [ -n "$BOUND_SERIAL" ]; then
    echo "[smoke] .kissly-local.md 绑定：${BOUND_DEVICE_NAME:-?}（${BOUND_MODEL:-?} / $BOUND_SERIAL）"
  fi

  resolve_targets
  if [ "${#TARGET_SERIALS[@]}" -eq 0 ]; then
    echo "没有可操作的目标设备。" >&2
    exit 1
  fi
  echo "[smoke] 目标设备："
  print_targets | tee "$OUT_DIR/devices.txt"

  if [ "$DRY_RUN" != "1" ]; then
    "$ADB_BIN" devices -l 2>/dev/null | tr -d '\r' > "$OUT_DIR/adb-devices.txt" || true
  fi

  ensure_metro
  prepare_dev_client

  local failures=0 i
  for i in "${!TARGET_SERIALS[@]}"; do
    if ! smoke_device "${TARGET_SERIALS[$i]}" "${TARGET_NAMES[$i]}" "${TARGET_MODELS[$i]}"; then
      failures=$((failures + 1))
    fi
  done

  {
    echo "Kissly wave-3 smoke summary"
    echo "time: $(date '+%Y-%m-%d %H:%M:%S')"
    echo "branch: $(git -C "$ROOT_DIR" branch --show-current 2>/dev/null || echo unknown)"
    echo "commit: $(git -C "$ROOT_DIR" rev-parse --short HEAD 2>/dev/null || echo unknown)"
    echo "metro_port: $METRO_PORT"
    echo "targets: ${#TARGET_SERIALS[@]}"
    echo "failures: $failures"
    echo "results: $RESULTS_CSV"
  } | tee "$OUT_DIR/summary.txt"

  if [ "$DRY_RUN" = "1" ]; then
    echo "[smoke] dry-run 完成（未连接真机；真机执行待波次3）"
    return 0
  fi
  if [ "$failures" -gt 0 ]; then
    echo "[smoke] 有 $failures 台设备未通过，查看 $OUT_DIR" >&2
    return 1
  fi
  echo "[smoke] 全部设备通过，产物在 $OUT_DIR"
  return 0
}

main "$@"
