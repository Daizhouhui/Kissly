#!/usr/bin/env bash
# Kissly 性能采集：播放页进入时延（到首帧 / 首行字幕）。
#
# 采集方式：深链 `kissly://watch?v=<videoId>` 启动播放页，记录 `am start -W`
# 与 logcat 中的 RN 性能标记：
#   [KisslyPerf] player-first-frame
#   [KisslyPerf] player-first-subtitle
# 标记由 player/app-shell 在开发构建下用 `console.warn('[KisslyPerf] ...')` 输出
# （ESLint 允许 warn；release 构建不输出，预算冻结测量用 release 的 am start + 人工/录屏计时）。
# 预算（《重构规格》§10，含网络）：小米15 Pro ≤ 2500ms；红米K50 ≤ 4000ms。
#
# 用法：
#   bash scripts/quality/perf-player-enter.sh --video-id <id> [选项]
#     --device <serial|xiaomi|redmi>  目标设备
#     --video-id <id>                 测试视频 ID（必填，除非给 --url）
#     --url <deep-link>               自定义深链（默认 kissly://watch?v=<video-id>）
#     --runs <n>                      测量次数（默认 3）
#     --timeout-ms <ms>               单次等待标记超时（默认 10000）
#     --warm                          不 force-stop（热启动进入播放页）
#     --frame-regex <regex>           首帧标记正则（默认 [KisslyPerf] player-first-frame）
#     --subtitle-regex <regex>        首行字幕标记正则（默认 [KisslyPerf] player-first-subtitle）
#     --tag <label>                   产物目录标签（默认 player-enter）
#     --pkg <package>                 包名（默认 com.kissly.app）
#     -h, --help                      显示帮助
#
# 产物：.artifacts/perf/<timestamp>-<tag>/results.csv + start-run*.txt

set -euo pipefail
. "$(dirname "${BASH_SOURCE[0]}")/perf-common.sh"

usage() {
  sed -n '2,/^$/p' "$0" | sed 's/^# \{0,1\}//'
}

DEVICE=""
VIDEO_ID=""
URL=""
RUNS=3
TIMEOUT_MS=10000
WARM=0
TAG="player-enter"
FRAME_REGEX='\[KisslyPerf\] player-first-frame'
SUBTITLE_REGEX='\[KisslyPerf\] player-first-subtitle'

while [[ $# -gt 0 ]]; do
  case "$1" in
    --device) DEVICE="${2:-}"; shift 2 ;;
    --video-id) VIDEO_ID="${2:-}"; shift 2 ;;
    --url) URL="${2:-}"; shift 2 ;;
    --runs) RUNS="${2:-3}"; shift 2 ;;
    --timeout-ms) TIMEOUT_MS="${2:-10000}"; shift 2 ;;
    --warm) WARM=1; shift ;;
    --frame-regex) FRAME_REGEX="${2:-}"; shift 2 ;;
    --subtitle-regex) SUBTITLE_REGEX="${2:-}"; shift 2 ;;
    --tag) TAG="${2:-player-enter}"; shift 2 ;;
    --pkg) PERF_PKG="${2:-$PERF_PKG}"; shift 2 ;;
    -h|--help) usage; exit 0 ;;
    *) echo "未知参数：$1（用 --help 查看用法）" >&2; exit 1 ;;
  esac
done

if [ -z "$URL" ]; then
  if [ -z "$VIDEO_ID" ]; then
    echo "缺少 --video-id（或 --url）。用法见 --help。" >&2
    exit 1
  fi
  URL="kissly://watch?v=${VIDEO_ID}"
fi

perf_resolve_device "$DEVICE"
perf_init_out "$TAG"
CSV="$PERF_CSV"
printf 'run,am_total_time_ms,am_wait_time_ms,first_frame_ms,first_subtitle_ms,result,note\n' > "$CSV"

echo "[perf] 播放页进入时延：$RUNS 次，深链 $URL，超时 ${TIMEOUT_MS}ms，产物 $PERF_OUT_DIR"
for run in $(seq 1 "$RUNS"); do
  if [ "$WARM" != "1" ]; then
    perf_adb shell am force-stop "$PERF_PKG" >/dev/null 2>&1 || true
    sleep 1
  fi
  perf_logcat_clear
  start_ms="$(perf_now_ms)"
  start_file="$PERF_OUT_DIR/start-run${run}.txt"
  perf_adb shell am start -W -a android.intent.action.VIEW -d "$URL" 2>&1 | tr -d '\r' > "$start_file" || true
  perf_parse_am_start "$start_file"

  frame_ms=""
  subtitle_ms=""
  result="pass"
  note=""
  while :; do
    log="$(perf_logcat_dump)"
    now="$(perf_now_ms)"
    elapsed=$(( now - start_ms ))
    if [ -z "$frame_ms" ] && printf '%s\n' "$log" | grep -Eq "$FRAME_REGEX"; then
      frame_ms="$elapsed"
    fi
    if [ -z "$subtitle_ms" ] && printf '%s\n' "$log" | grep -Eq "$SUBTITLE_REGEX"; then
      subtitle_ms="$elapsed"
    fi
    if [ -n "$frame_ms" ] && [ -n "$subtitle_ms" ]; then
      break
    fi
    if [ "$elapsed" -ge "$TIMEOUT_MS" ]; then
      break
    fi
    perf_sleep_short
  done
  if [ -z "$frame_ms" ]; then
    note="frame marker timeout"
  fi
  if [ -z "$subtitle_ms" ]; then
    subtitle_ms="$TIMEOUT_MS"
    result="fail"
    note="${note:+$note; }subtitle marker timeout"
  fi
  perf_dump_logs "$PERF_OUT_DIR/app-run${run}.txt" "$PERF_OUT_DIR/full-run${run}.txt"
  if perf_scan_crash "$PERF_OUT_DIR/app-run${run}.txt" "$PERF_OUT_DIR/full-run${run}.txt" > "$PERF_OUT_DIR/crash-run${run}.txt"; then
    result="fail"
    note="${note:+$note; }crash marker in logcat"
  fi
  printf '%s,%s,%s,%s,%s,%s,%s\n' "$run" "${AM_TOTAL_MS:-}" "${AM_WAIT_MS:-}" "$frame_ms" "$subtitle_ms" "$result" "$note" >> "$CSV"
  echo "[perf] player-enter run $run: am_total=${AM_TOTAL_MS:-?}ms frame=${frame_ms}ms subtitle=${subtitle_ms}ms $result${note:+ ($note)}"
  sleep 1
done

budget="$(perf_budget player-first-subtitle)"
perf_summary "$CSV" first_subtitle_ms "$budget" max "player-enter(${PERF_DEVICE_NAME})" "result"
echo "[perf] 产物：$PERF_OUT_DIR"
