#!/usr/bin/env bash
# Kissly 性能采集：播放 30 分钟稳态内存增长（dumpsys meminfo 采样）。
#
# 采集方式：按固定间隔采样 `dumpsys meminfo <pkg>` 的 TOTAL PSS / TOTAL RSS，
# 输出 CSV；增长 = 最后一次 PSS - 第一次 PSS（MB）。
# 预算（《重构规格》§10）：小米15 Pro ≤ 30MB；红米K50 ≤ 50MB（WebView 基线单测后修正）。
# 采样期间请保持播放（建议用 ≥1 小时长视频，配合播放器清单 J4/J7）。
#
# 用法：
#   bash scripts/quality/perf-memory.sh [选项]
#     --device <serial|xiaomi|redmi>  目标设备
#     --duration-min <min>            采样总时长（默认 30）
#     --interval-sec <sec>            采样间隔（默认 60）
#     --tag <label>                   产物目录标签（默认 memory）
#     --pkg <package>                 包名（默认 com.kissly.app）
#     -h, --help                      显示帮助
#
# 产物：.artifacts/perf/<timestamp>-<tag>/results.csv + meminfo-*.txt

set -euo pipefail
. "$(dirname "${BASH_SOURCE[0]}")/perf-common.sh"

usage() {
  sed -n '2,/^$/p' "$0" | sed 's/^# \{0,1\}//'
}

DEVICE=""
DURATION_MIN=30
INTERVAL_SEC=60
TAG="memory"

while [[ $# -gt 0 ]]; do
  case "$1" in
    --device) DEVICE="${2:-}"; shift 2 ;;
    --duration-min) DURATION_MIN="${2:-30}"; shift 2 ;;
    --interval-sec) INTERVAL_SEC="${2:-60}"; shift 2 ;;
    --tag) TAG="${2:-memory}"; shift 2 ;;
    --pkg) PERF_PKG="${2:-$PERF_PKG}"; shift 2 ;;
    -h|--help) usage; exit 0 ;;
    *) echo "未知参数：$1（用 --help 查看用法）" >&2; exit 1 ;;
  esac
done

perf_resolve_device "$DEVICE"
perf_init_out "$TAG"
CSV="$PERF_CSV"
printf 'elapsed_sec,total_pss_kb,total_rss_kb,note\n' > "$CSV"

samples=$(( DURATION_MIN * 60 / INTERVAL_SEC + 1 ))
invalid=0
echo "[perf] 内存采样：${DURATION_MIN}min，每 ${INTERVAL_SEC}s 一次，共 ${samples} 次，产物 $PERF_OUT_DIR"
echo "[perf] 请保持播放（≥1 小时长视频）；采样期间不要切后台或锁屏。"
start_epoch="$(date +%s)"
for i in $(seq 0 $(( samples - 1 ))); do
  elapsed=$(( $(date +%s) - start_epoch ))
  raw="$PERF_OUT_DIR/meminfo-${i}.txt"
  perf_adb shell dumpsys meminfo "$PERF_PKG" 2>/dev/null | tr -d '\r' > "$raw" || true
  pss="$(sed -n 's/.*TOTAL PSS: *\([0-9][0-9]*\).*/\1/p' "$raw" | head -1)"
  rss="$(sed -n 's/.*TOTAL RSS: *\([0-9][0-9]*\).*/\1/p' "$raw" | head -1)"
  if [ -z "$pss" ]; then
    pss="$(awk '$1=="TOTAL" { print $2; exit }' "$raw")"
  fi
  note=""
  if [ -z "$pss" ]; then
    note="no TOTAL PSS in meminfo"
    invalid=$(( invalid + 1 ))
  fi
  printf '%s,%s,%s,%s\n' "$elapsed" "${pss:-}" "${rss:-}" "$note" >> "$CSV"
  echo "[perf] sample $(( i + 1 ))/$samples: elapsed=${elapsed}s pss=${pss:-?}kB rss=${rss:-?}kB"
  if [ "$i" -lt $(( samples - 1 )) ]; then
    sleep "$INTERVAL_SEC"
  fi
done

if [ "$invalid" -gt 0 ]; then
  echo "[perf] memory-growth(${PERF_DEVICE_NAME}): INVALID（${invalid}/${samples} 次采样缺少 TOTAL PSS，进程可能退出或采集失败；不输出增长判定）"
  echo "[perf] 产物：$PERF_OUT_DIR"
  exit 1
fi
growth_mb="$(awk -F, 'NR==2 && $2 != "" { first=$2 } $2 != "" { last=$2 } END { if (first != "" && last != "") printf "%.2f", (last - first) / 1024; else print "" }' "$CSV")"
budget="$(perf_budget memory-growth)"
echo "[perf] memory-growth(${PERF_DEVICE_NAME}): growth=${growth_mb:-n/a}MB${budget:+ budget<=${budget}MB}"
if [ -n "$growth_mb" ] && [ -n "$budget" ]; then
  verdict="$(awk -v g="$growth_mb" -v b="$budget" 'BEGIN { print (g <= b) ? "PASS" : "FAIL" }')"
  echo "[perf] memory-growth verdict: $verdict"
fi
echo "[perf] 产物：$PERF_OUT_DIR"
