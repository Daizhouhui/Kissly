#!/usr/bin/env bash
# Kissly 性能采集：冷启动 → 首帧 / feed 可交互耗时。
#
# 采集方式：adb 强制停止 → 清 logcat → `am start -W` → 轮询 logcat 就绪标记，
# 记录 `am start -W` 的 TotalTime/WaitTime 与从发起到就绪标记的墙钟耗时。
# 预算（《重构规格》§10）：小米15 Pro ≤ 2000ms；红米K50 ≤ 3500ms。
# 预算冻结测量请用 release 构建；debug 构建只做相对对比。
#
# 用法：
#   bash scripts/quality/perf-cold-start.sh [选项]
#     --device <serial|xiaomi|redmi>  目标设备（默认按 .kissly-local.md / 唯一在线设备解析）
#     --runs <n>                      测量次数（默认 5）
#     --timeout-ms <ms>               单次等待就绪超时（默认 15000）
#     --tag <label>                   产物目录标签（默认 cold-start）
#     --marker-regex <regex>          就绪标记正则（默认 Displayed com.kissly.app | [KisslyPerf] cold-start-ready | [KisslyPerf] feed-interactive）
#     --pkg <package>                 包名（默认 com.kissly.app）
#     --activity <component>          启动 Activity（默认 com.kissly.app/.MainActivity）
#     -h, --help                      显示帮助
#
# 产物：.artifacts/perf/<timestamp>-<tag>/results.csv + start-run*.txt

set -euo pipefail
. "$(dirname "${BASH_SOURCE[0]}")/perf-common.sh"

usage() {
  sed -n '2,/^$/p' "$0" | sed 's/^# \{0,1\}//'
}

DEVICE=""
RUNS=5
TIMEOUT_MS=15000
TAG="cold-start"
MARKER_REGEX='Displayed com\.kissly\.app|\[KisslyPerf\] cold-start-ready|\[KisslyPerf\] feed-interactive'

while [[ $# -gt 0 ]]; do
  case "$1" in
    --device) DEVICE="${2:-}"; shift 2 ;;
    --runs) RUNS="${2:-5}"; shift 2 ;;
    --timeout-ms) TIMEOUT_MS="${2:-15000}"; shift 2 ;;
    --tag) TAG="${2:-cold-start}"; shift 2 ;;
    --marker-regex) MARKER_REGEX="${2:-}"; shift 2 ;;
    --pkg) PERF_PKG="${2:-$PERF_PKG}"; shift 2 ;;
    --activity) PERF_ACTIVITY="${2:-$PERF_ACTIVITY}"; shift 2 ;;
    -h|--help) usage; exit 0 ;;
    *) echo "未知参数：$1（用 --help 查看用法）" >&2; exit 1 ;;
  esac
done

perf_resolve_device "$DEVICE"
perf_init_out "$TAG"
CSV="$PERF_CSV"
printf 'run,am_total_time_ms,am_wait_time_ms,marker_ms,result,note\n' > "$CSV"

echo "[perf] 冷启动测量：$RUNS 次，超时 ${TIMEOUT_MS}ms，产物 $PERF_OUT_DIR"
for run in $(seq 1 "$RUNS"); do
  perf_adb shell am force-stop "$PERF_PKG" >/dev/null 2>&1 || true
  sleep 1
  perf_logcat_clear
  start_ms="$(perf_now_ms)"
  start_file="$PERF_OUT_DIR/start-run${run}.txt"
  perf_adb shell am start -W -n "$PERF_ACTIVITY" 2>&1 | tr -d '\r' > "$start_file" || true
  perf_parse_am_start "$start_file"

  result="pass"
  note=""
  if perf_wait_logcat "$MARKER_REGEX" "$TIMEOUT_MS" "$start_ms"; then
    marker_ms="$WAIT_ELAPSED_MS"
  else
    marker_ms="$WAIT_ELAPSED_MS"
    result="fail"
    note="timeout waiting marker (${TIMEOUT_MS}ms)"
  fi
  perf_dump_logs "$PERF_OUT_DIR/app-run${run}.txt" "$PERF_OUT_DIR/full-run${run}.txt"
  if perf_scan_crash "$PERF_OUT_DIR/app-run${run}.txt" "$PERF_OUT_DIR/full-run${run}.txt" > "$PERF_OUT_DIR/crash-run${run}.txt"; then
    result="fail"
    note="${note:+$note; }crash marker in logcat"
  fi
  printf '%s,%s,%s,%s,%s,%s\n' "$run" "${AM_TOTAL_MS:-}" "${AM_WAIT_MS:-}" "$marker_ms" "$result" "$note" >> "$CSV"
  echo "[perf] cold-start run $run: am_total=${AM_TOTAL_MS:-?}ms marker=${marker_ms}ms $result${note:+ ($note)}"
  sleep 1
done

budget="$(perf_budget cold-start)"
perf_summary "$CSV" marker_ms "$budget" max "cold-start(${PERF_DEVICE_NAME})" "result=pass"
perf_summary "$CSV" am_total_time_ms "" max "cold-start-am-total(${PERF_DEVICE_NAME})" "result=pass"
echo "[perf] 产物：$PERF_OUT_DIR"
