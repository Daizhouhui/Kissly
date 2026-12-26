#!/usr/bin/env bash
# Device smoke-test skeleton for the refactored Kissly app.
# It wraps scripts/dev/device.sh so a release candidate can be checked on a
# real phone with one command. Artifacts go to .artifacts/smoke/.
#
# Usage: bash scripts/dev/smoke.sh [--tag <label>]
#   1. Verifies the connected device via device.sh devices
#   2. Installs the debug APK if provided through KISSLY_APK
#   3. Launches the app and captures startup logs
#   4. Captures screenshots of each tab through deep links
#   5. Saves everything under .artifacts/smoke/<timestamp>-<tag>/
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/../.." && pwd)"
DEVICE="$SCRIPT_DIR/device.sh"
TAG="smoke"
while [[ $# -gt 0 ]]; do
  case "$1" in
    --tag)
      TAG="${2:-smoke}"
      shift 2
      ;;
    *)
      echo "Unknown argument: $1" >&2
      exit 1
      ;;
  esac
done

OUT_DIR="$ROOT_DIR/.artifacts/smoke/$(date +%Y%m%d-%H%M%S)-${TAG}"
mkdir -p "$OUT_DIR"

echo "[smoke] device summary"
bash "$DEVICE" devices | tee "$OUT_DIR/devices.txt"

if [[ -n "${KISSLY_APK:-}" ]]; then
  echo "[smoke] installing $KISSLY_APK"
  bash "$DEVICE" install "$KISSLY_APK" | tee "$OUT_DIR/install.txt"
fi

echo "[smoke] launching app"
bash "$DEVICE" reload | tee "$OUT_DIR/reload.txt"
sleep 4
bash "$DEVICE" logs 400 > "$OUT_DIR/logs-startup.txt"

for route in "" "settings" "vocabulary" "favorites" "history"; do
  name="${route:-home}"
  echo "[smoke] opening $name"
  if [[ -n "$route" ]]; then
    bash "$DEVICE" open "kissly://$route" || true
  fi
  sleep 2
  bash "$DEVICE" screenshot "$OUT_DIR/$name.png" || true
done

echo "[smoke] artifacts written to $OUT_DIR"
