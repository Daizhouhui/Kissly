#!/usr/bin/env bash
# Shared helpers for Kissly performance measurement scripts (wave 3).
# Source this file from scripts/quality/perf-*.sh:
#   . "$(dirname "${BASH_SOURCE[0]}")/perf-common.sh"
#
# Compatible with Windows git-bash and Linux. All adb calls always pass -s <serial>.
# Artifacts go to .artifacts/perf/<timestamp>-<tag>/ (gitignored, never committed).

set -euo pipefail

PERF_SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PERF_ROOT_DIR="$(cd "$PERF_SCRIPT_DIR/../.." && pwd)"
PERF_LOCAL_FILE="$PERF_ROOT_DIR/.kissly-local.md"

PERF_PKG="${KISSLY_PACKAGE:-com.kissly.app}"
PERF_ACTIVITY="${KISSLY_ACTIVITY:-com.kissly.app/.MainActivity}"
PERF_XIAOMI_MODEL="2410DPN6CC"
PERF_REDMI_MODEL="22041211AC"
PERF_REDMI_SERIAL="XWM74DI7TGV4MVU4"

PERF_BOUND_SERIAL=""
PERF_BOUND_BRANCH=""
PERF_BOUND_MODEL=""
PERF_BOUND_DEVICE_NAME=""
PERF_BOUND_METRO_PORT=""
PERF_BOUND_CDP_PORT=""

PERF_ADB_BIN=""
PERF_SERIAL=""
PERF_DEVICE_NAME=""
PERF_DEVICE_MODEL=""
PERF_DEVICE_KEY="unknown"
PERF_OUT_DIR=""
PERF_CSV=""

perf_trim() {
  local value="$1"
  value="${value#"${value%%[![:space:]]*}"}"
  value="${value%"${value##*[![:space:]]}"}"
  printf '%s' "$value"
}

perf_load_binding() {
  [ -f "$PERF_LOCAL_FILE" ] || return 0
  local line
  while IFS= read -r line || [ -n "$line" ]; do
    line="${line%$'\r'}"
    case "$line" in
      branch:*) PERF_BOUND_BRANCH="$(perf_trim "${line#branch:}")" ;;
      device_name:*) PERF_BOUND_DEVICE_NAME="$(perf_trim "${line#device_name:}")" ;;
      phone_label:*) [ -n "$PERF_BOUND_DEVICE_NAME" ] || PERF_BOUND_DEVICE_NAME="$(perf_trim "${line#phone_label:}")" ;;
      phone_model:*) PERF_BOUND_MODEL="$(perf_trim "${line#phone_model:}")" ;;
      serial:*) PERF_BOUND_SERIAL="$(perf_trim "${line#serial:}")" ;;
      metro_port:*) PERF_BOUND_METRO_PORT="$(perf_trim "${line#metro_port:}")" ;;
      cdp_port:*) PERF_BOUND_CDP_PORT="$(perf_trim "${line#cdp_port:}")" ;;
    esac
  done < "$PERF_LOCAL_FILE"
}

perf_find_adb() {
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

perf_friendly_name() {
  case "$1" in
    "$PERF_XIAOMI_MODEL") printf '%s' "小米15 Pro" ;;
    "$PERF_REDMI_MODEL") printf '%s' "红米K50" ;;
    *) printf '%s' "${1:-未知型号}" ;;
  esac
}

perf_device_key() {
  case "$1" in
    "$PERF_XIAOMI_MODEL") printf '%s' "xiaomi" ;;
    "$PERF_REDMI_MODEL") printf '%s' "redmi" ;;
    *) printf '%s' "unknown" ;;
  esac
}

perf_online_devices() {
  "$PERF_ADB_BIN" devices -l 2>/dev/null | tr -d '\r' | awk 'NR>1 && $2=="device" {
    serial=$1; model="";
    for (i=3; i<=NF; i++) {
      if ($i ~ /^model:/) { model=$i; sub(/^model:/, "", model); }
    }
    print serial "\t" model;
  }'
}

# Resolve the target device. Sets PERF_SERIAL / PERF_DEVICE_NAME / PERF_DEVICE_MODEL / PERF_DEVICE_KEY.
# Selection: explicit --device (serial | xiaomi | redmi) > .kissly-local.md bound serial >
# unique online device > unique model match; otherwise stop (never guess).
perf_resolve_device() {
  local requested="${1:-}"
  perf_load_binding
  local current_branch
  current_branch="$(cd "$PERF_ROOT_DIR" && git branch --show-current 2>/dev/null || true)"
  if [ ! -f "$PERF_LOCAL_FILE" ]; then
    echo "缺少 .kissly-local.md：无法确认当前工作树绑定的设备与分支。请先按 docs/local-debug.md 配置绑定；脚本不会猜设备。" >&2
    exit 1
  fi
  if [ -n "$PERF_BOUND_BRANCH" ] && [ "$current_branch" != "$PERF_BOUND_BRANCH" ]; then
    echo "工作树分支不匹配：.kissly-local.md 绑定为 $PERF_BOUND_BRANCH，当前分支是 ${current_branch:-未知}。请先修正绑定，脚本不会擅自切换或猜设备。" >&2
    exit 1
  fi
  if [ -z "$PERF_BOUND_DEVICE_NAME" ] && [ -z "$PERF_BOUND_MODEL" ] && [ -z "$PERF_BOUND_SERIAL" ]; then
    echo "当前工作树未绑定设备：.kissly-local.md 的 device_name / phone_model / serial 为空，该分支不做真机调试（如 dev-c）。" >&2
    exit 1
  fi
  PERF_ADB_BIN="$(perf_find_adb || true)"
  if [ -z "$PERF_ADB_BIN" ]; then
    echo "找不到 adb。请设置 ANDROID_HOME / ANDROID_SDK_ROOT / ADB。" >&2
    exit 1
  fi
  local info
  info="$(perf_online_devices || true)"
  if [ -z "$info" ]; then
    echo "没有在线的已授权 Android 设备。请检查数据线 / USB 调试，并运行：\"$PERF_ADB_BIN\" devices -l" >&2
    exit 1
  fi

  local serial="" model=""
  if [ -n "$requested" ]; then
    case "$requested" in
      xiaomi|xiaomi15pro|"小米15 Pro")
        serial="$(printf '%s\n' "$info" | awk -F '\t' -v m="$PERF_XIAOMI_MODEL" '$2==m { print $1; exit }')"
        if [ -z "$serial" ] && [ -n "$PERF_BOUND_SERIAL" ]; then
          local bound_online_model
          bound_online_model="$(printf '%s\n' "$info" | awk -F '\t' -v s="$PERF_BOUND_SERIAL" '$1==s { print $2; exit }')"
          if [ "$bound_online_model" = "$PERF_XIAOMI_MODEL" ] || { [ -z "$bound_online_model" ] && [ "$PERF_BOUND_MODEL" = "$PERF_XIAOMI_MODEL" ]; }; then
            serial="$PERF_BOUND_SERIAL"
          fi
        fi
        ;;
      redmi|redmik50|"红米K50")
        if printf '%s\n' "$info" | awk -F '\t' -v s="$PERF_REDMI_SERIAL" '$1==s { found=1 } END { exit found ? 0 : 1 }'; then
          serial="$PERF_REDMI_SERIAL"
        else
          serial="$(printf '%s\n' "$info" | awk -F '\t' -v m="$PERF_REDMI_MODEL" '$2==m { print $1; exit }')"
        fi
        ;;
      *)
        if printf '%s\n' "$info" | awk -F '\t' -v s="$requested" '$1==s { found=1 } END { exit found ? 0 : 1 }'; then
          serial="$requested"
        fi
        ;;
    esac
    if [ -z "$serial" ]; then
      echo "请求的设备不在线：$requested。在线设备：" >&2
      printf '%s\n' "$info" | sed 's/^/  - /' >&2
      exit 1
    fi
  else
    if [ -n "$PERF_BOUND_SERIAL" ] && printf '%s\n' "$info" | awk -F '\t' -v s="$PERF_BOUND_SERIAL" '$1==s { found=1 } END { exit found ? 0 : 1 }'; then
      serial="$PERF_BOUND_SERIAL"
    else
      local count
      count="$(printf '%s\n' "$info" | awk 'NF { n++ } END { print n+0 }')"
      if [ "$count" -eq 1 ]; then
        serial="$(printf '%s\n' "$info" | awk -F '\t' 'NF { print $1; exit }')"
      elif [ -n "$PERF_BOUND_MODEL" ]; then
        serial="$(printf '%s\n' "$info" | awk -F '\t' -v m="$PERF_BOUND_MODEL" '$2==m { print $1; exit }')"
      fi
    fi
    if [ -z "$serial" ]; then
      echo "无法唯一确定设备：多台在线且与 .kissly-local.md 绑定不唯一。请用 --device <serial|xiaomi|redmi> 指定。" >&2
      printf '%s\n' "$info" | sed 's/^/  - /' >&2
      exit 1
    fi
  fi

  model="$(printf '%s\n' "$info" | awk -F '\t' -v s="$serial" '$1==s { print $2; exit }')"
  PERF_SERIAL="$serial"
  PERF_DEVICE_MODEL="$model"
  PERF_DEVICE_NAME="$(perf_friendly_name "$model")"
  PERF_DEVICE_KEY="$(perf_device_key "$model")"
  echo "[perf] 使用设备：$PERF_DEVICE_NAME（${model:-未知型号} / $serial）" >&2
}

perf_init_out() {
  local tag="$1"
  PERF_OUT_DIR="$PERF_ROOT_DIR/.artifacts/perf/$(date +%Y%m%d-%H%M%S)-${tag}"
  mkdir -p "$PERF_OUT_DIR"
  PERF_CSV="$PERF_OUT_DIR/results.csv"
}

perf_now_ms() {
  if command -v node >/dev/null 2>&1; then
    node -e 'process.stdout.write(String(Date.now()))'
  else
    date +%s%3N
  fi
}

perf_sleep_short() {
  sleep 0.2 2>/dev/null || sleep 1
}

perf_adb() {
  "$PERF_ADB_BIN" -s "$PERF_SERIAL" "$@"
}

perf_logcat_clear() {
  perf_adb logcat -c >/dev/null 2>&1 || true
}

perf_logcat_dump() {
  perf_adb logcat -d -v time 2>/dev/null | tr -d '\r' || true
}

# Wait until the logcat buffer matches <regex>. Sets WAIT_ELAPSED_MS (from <start_ms>).
# Returns 0 when found, 1 on timeout.
perf_wait_logcat() {
  local regex="$1" timeout_ms="$2" start_ms="$3"
  WAIT_ELAPSED_MS=""
  while :; do
    local log now elapsed
    log="$(perf_logcat_dump)"
    now="$(perf_now_ms)"
    elapsed=$(( now - start_ms ))
    if grep -Eq "$regex" <<<"$log"; then
      WAIT_ELAPSED_MS="$elapsed"
      return 0
    fi
    if [ "$elapsed" -ge "$timeout_ms" ]; then
      WAIT_ELAPSED_MS="$elapsed"
      return 1
    fi
    perf_sleep_short
  done
}

# Parse `am start -W` output file into AM_TOTAL_MS / AM_WAIT_MS / AM_STATUS.
perf_parse_am_start() {
  local file="$1"
  AM_TOTAL_MS="$(awk -F: '/TotalTime:/ { gsub(/ /,"",$2); print $2; exit }' "$file" 2>/dev/null || true)"
  AM_WAIT_MS="$(awk -F: '/WaitTime:/ { gsub(/ /,"",$2); print $2; exit }' "$file" 2>/dev/null || true)"
  AM_STATUS="$(awk -F: '/Status:/ { gsub(/^ +| +$/,"",$2); print $2; exit }' "$file" 2>/dev/null || true)"
}

# Budget lookup: prints the numeric budget for a metric on the resolved device.
# Usage: perf_budget <cold-start|player-first-subtitle|feed-fps|memory-growth>
perf_budget() {
  local metric="$1"
  case "$metric:$PERF_DEVICE_KEY" in
    cold-start:xiaomi) printf '%s' "2000" ;;
    cold-start:redmi) printf '%s' "3500" ;;
    player-first-subtitle:xiaomi) printf '%s' "2500" ;;
    player-first-subtitle:redmi) printf '%s' "4000" ;;
    feed-fps:xiaomi) printf '%s' "55" ;;
    feed-fps:redmi) printf '%s' "50" ;;
    memory-growth:xiaomi) printf '%s' "30" ;;
    memory-growth:redmi) printf '%s' "50" ;;
    *) printf '%s' "" ;;
  esac
}

perf_node_path() {
  if command -v cygpath >/dev/null 2>&1; then
    cygpath -w "$1"
  else
    printf '%s' "$1"
  fi
}

perf_summary() {
  local csv="$1" column="$2" budget="${3:-}" mode="${4:-max}" label="${5:-perf}" result_column="${6:-}"
  local args=("$(perf_node_path "$PERF_SCRIPT_DIR/perf-summary.mjs")" "$(perf_node_path "$csv")" --column "$column" --label "$label")
  if [ -n "$budget" ]; then
    args+=(--budget "$budget" --mode "$mode")
  fi
  if [ -n "$result_column" ]; then
    args+=(--result-column "$result_column")
  fi
  if command -v node >/dev/null 2>&1; then
    node "${args[@]}" || true
  fi
}


# Scan crash markers for the app only: generic markers from the pid-filtered app
# log, package-specific markers (FATAL block / ANR / process death) from the full
# device log. Prints matching lines and returns 0 when any marker is found.
perf_scan_crash() {
  local app_log="$1" full_log="$2"
  local pkg_re hits="" pkg_hits="" fatal_blocks=""
  pkg_re="${PERF_PKG//./\\.}"
  if [ -s "$app_log" ]; then
    hits="$(grep -E 'FATAL EXCEPTION|AndroidRuntime:|SIGSEGV|SIGABRT|SIGBUS|Unable to load script|Could not connect to development server|Unable to resolve module|Invariant Violation|JSApplicationIllegalArgumentException|ReactNativeJS: .*(Error|Exception)' "$app_log" 2>/dev/null || true)"
  fi
  if [ -s "$full_log" ]; then
    pkg_hits="$(grep -E "Process: ${pkg_re}|ANR in ${pkg_re}|${pkg_re}.*has died|Force finishing activity.*${pkg_re}" "$full_log" 2>/dev/null || true)"
    fatal_blocks="$(awk -v pkg="$PERF_PKG" '/FATAL EXCEPTION/ { block=$0; for (i=0; i<4; i++) { if (getline line>0) block=block "\n" line; else break } if (index(block, pkg)>0) print block }' "$full_log" 2>/dev/null || true)"
  fi
  if [ -n "$pkg_hits" ]; then hits="${hits:+$hits$'\n'}$pkg_hits"; fi
  if [ -n "$fatal_blocks" ]; then hits="${hits:+$hits$'\n'}$fatal_blocks"; fi
  if [ -n "$hits" ]; then
    printf '%s\n' "$hits" | head -40
    return 0
  fi
  return 1
}

perf_dump_logs() {
  local app_out="$1" full_out="$2" pid=""
  pid="$(perf_adb shell pidof "$PERF_PKG" 2>/dev/null | tr -d '\r' || true)"
  perf_adb logcat -d -v time 2>/dev/null | tr -d '\r' > "$full_out" || true
  if [ -n "$pid" ]; then
    perf_adb logcat -d -v time --pid="$pid" 2>/dev/null | tr -d '\r' > "$app_out" || true
  else
    : > "$app_out"
  fi
}
