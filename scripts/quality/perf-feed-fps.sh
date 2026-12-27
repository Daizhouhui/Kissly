#!/usr/bin/env bash
# Kissly 性能采集：feed 滚动帧率（dumpsys gfxinfo）。
#
# 采集方式：`dumpsys gfxinfo <pkg> reset` → 自动上滑（或 --manual 人工滚动）→
# `dumpsys gfxinfo <pkg>` + `dumpsys gfxinfo <pkg> framestats`，由 perf-gfxinfo.mjs
# 解析总帧数、卡顿帧、p50/p90/p95/p99 与帧间隔中位 FPS。
# 预算（《重构规格》§10）：中位 FPS 小米15 Pro ≥ 55；红米K50 ≥ 50。
#
# 用法：
#   bash scripts/quality/perf-feed-fps.sh [选项]
#     --device <serial|xiaomi|redmi>  目标设备
#     --runs <n>                      测量轮数（默认 3）
#     --swipes <n>                    每轮自动上滑次数（默认 5）
#     --swipe-ms <ms>                 单次滑动时长（默认 250）
#     --settle-ms <ms>                滑动后等待采集（默认 500）
#     --manual                        不自动滑动，改为人工滚动 --wait-sec 秒
#     --wait-sec <sec>                --manual 时等待人工滚动秒数（默认 10）
#     --tag <label>                   产物目录标签（默认 feed-fps）
#     --pkg <package>                 包名（默认 com.kissly.app）
#     -h, --help                      显示帮助
#
# 产物：.artifacts/perf/<timestamp>-<tag>/results.csv + gfxinfo-run*.txt

set -euo pipefail
. "$(dirname "${BASH_SOURCE[0]}")/perf-common.sh"

usage() {
  sed -n '2,/^$/p' "$0" | sed 's/^# \{0,1\}//'
}

DEVICE=""
RUNS=3
SWIPES=5
SWIPE_MS=250
SETTLE_MS=500
MANUAL=0
WAIT_SEC=10
TAG="feed-fps"

while [[ $# -gt 0 ]]; do
  case "$1" in
    --device) DEVICE="${2:-}"; shift 2 ;;
    --runs) RUNS="${2:-3}"; shift 2 ;;
    --swipes) SWIPES="${2:-5}"; shift 2 ;;
    --swipe-ms) SWIPE_MS="${2:-250}"; shift 2 ;;
    --settle-ms) SETTLE_MS="${2:-500}"; shift 2 ;;
    --manual) MANUAL=1; shift ;;
    --wait-sec) WAIT_SEC="${2:-10}"; shift 2 ;;
    --tag) TAG="${2:-feed-fps}"; shift 2 ;;
    --pkg) PERF_PKG="${2:-$PERF_PKG}"; shift 2 ;;
    -h|--help) usage; exit 0 ;;
    *) echo "未知参数：$1（用 --help 查看用法）" >&2; exit 1 ;;
  esac
done

perf_resolve_device "$DEVICE"
perf_init_out "$TAG"
CSV="$PERF_CSV"
printf 'run,%s\n' "$(node "$(perf_node_path "$PERF_SCRIPT_DIR/perf-gfxinfo.mjs")" --header)" > "$CSV"

screen_size="$(perf_adb shell wm size 2>/dev/null | tr -d '\r' | awk -F': ' '/Physical size:/ { print $2; exit }')"
if [ -z "$screen_size" ]; then
  screen_size="$(perf_adb shell wm size 2>/dev/null | tr -d '\r' | awk -F': ' '/Override size:/ { print $2; exit }')"
fi
if [ -z "$screen_size" ]; then
  screen_size="1080x2400"
fi
width="${screen_size%x*}"
height="${screen_size#*x}"
x=$(( width / 2 ))
y_start=$(( height * 3 / 4 ))
y_end=$(( height / 4 ))

echo "[perf] feed 滚动帧率：$RUNS 轮，屏幕 ${width}x${height}，产物 $PERF_OUT_DIR"
for run in $(seq 1 "$RUNS"); do
  perf_adb shell dumpsys gfxinfo "$PERF_PKG" reset >/dev/null 2>&1 || true
  if [ "$MANUAL" = "1" ]; then
    echo "[perf] 请在手机上滚动 feed，${WAIT_SEC}s 后采集（run $run/$RUNS）"
    sleep "$WAIT_SEC"
  else
    for _ in $(seq 1 "$SWIPES"); do
      perf_adb shell input swipe "$x" "$y_start" "$x" "$y_end" "$SWIPE_MS" >/dev/null 2>&1 || true
      sleep 0.3 2>/dev/null || sleep 1
    done
  fi
  settle_sec="$(awk -v ms="$SETTLE_MS" 'BEGIN { printf "%.3f", ms / 1000 }')"
  sleep "$settle_sec" 2>/dev/null || sleep 1

  raw="$PERF_OUT_DIR/gfxinfo-run${run}.txt"
  frames="$PERF_OUT_DIR/gfxinfo-run${run}-framestats.txt"
  perf_adb shell dumpsys gfxinfo "$PERF_PKG" 2>/dev/null | tr -d '\r' > "$raw" || true
  perf_adb shell dumpsys gfxinfo "$PERF_PKG" framestats 2>/dev/null | tr -d '\r' > "$frames" || true
  combined="$PERF_OUT_DIR/gfxinfo-run${run}-combined.txt"
  cat "$raw" "$frames" > "$combined"
  row="$(node "$(perf_node_path "$PERF_SCRIPT_DIR/perf-gfxinfo.mjs")" "$(perf_node_path "$combined")" || true)"
  printf '%s,%s\n' "$run" "$row" >> "$CSV"
  echo "[perf] feed-fps run $run: $row"
done

budget="$(perf_budget feed-fps)"
perf_summary "$CSV" median_fps "$budget" min "feed-fps(${PERF_DEVICE_NAME})"
echo "[perf] 产物：$PERF_OUT_DIR"
