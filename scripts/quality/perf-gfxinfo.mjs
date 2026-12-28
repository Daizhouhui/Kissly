#!/usr/bin/env node
// Parse `adb shell dumpsys gfxinfo <pkg> [framestats]` output into one CSV row.
//
// Usage:
//   node scripts/quality/perf-gfxinfo.mjs <gfxinfo.txt> [--header]
//
// Output columns:
//   total_frames,janky_frames,janky_pct,p50_ms,p90_ms,p95_ms,p99_ms,median_fps,p95_fps
//
// median_fps / p95_fps are derived from framestats frame intervals
// (FrameCompleted[i] - FrameCompleted[i-1]) when available; otherwise from the
// summary 50th percentile (1000 / p50_ms).

import { readFileSync } from 'node:fs';

const HEADER = 'total_frames,janky_frames,janky_pct,p50_ms,p90_ms,p95_ms,p99_ms,median_fps,p95_fps';

function round(value, digits = 2) {
  if (!Number.isFinite(value)) return '';
  const factor = 10 ** digits;
  return String(Math.round(value * factor) / factor);
}

function percentile(sorted, p) {
  if (sorted.length === 0) return Number.NaN;
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil(p * sorted.length) - 1));
  return sorted[index];
}

function median(sorted) {
  if (sorted.length === 0) return Number.NaN;
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid];
  return (sorted[mid - 1] + sorted[mid]) / 2;
}

function parseSummary(text) {
  const pick = (regex) => {
    const match = text.match(regex);
    return match ? Number(match[1]) : Number.NaN;
  };
  return {
    totalFrames: pick(/Total frames rendered:\s*(\d+)/),
    jankyFrames: pick(/Janky frames:\s*(\d+)/),
    jankyPct: pick(/Janky frames:\s*\d+\s*\(([\d.]+)%\)/),
    p50: pick(/50th percentile:\s*(\d+)ms/),
    p90: pick(/90th percentile:\s*(\d+)ms/),
    p95: pick(/95th percentile:\s*(\d+)ms/),
    p99: pick(/99th percentile:\s*(\d+)ms/),
  };
}

function parseFrameIntervals(text) {
  const lines = text.replace(/\r/g, '').split('\n');
  const completed = [];
  let inData = false;
  let sawProfiledata = false;
  let sawFrameCompletedHeader = false;
  let frameCompletedIndex = -1;
  for (const line of lines) {
    if (line.startsWith('---PROFILEDATA---')) {
      inData = !inData;
      if (inData) {
        sawProfiledata = true;
        frameCompletedIndex = -1;
      }
      continue;
    }
    if (!inData) continue;
    if (line.trim() === '') continue;
    if (line.startsWith('Flags,') || line.includes('FrameCompleted')) {
      const headerCells = line.split(',').map((cell) => cell.trim());
      const index = headerCells.indexOf('FrameCompleted');
      if (index >= 0) {
        frameCompletedIndex = index;
        sawFrameCompletedHeader = true;
      }
      continue;
    }
    if (frameCompletedIndex < 0) continue;
    const cells = line.split(',');
    if (cells.length <= frameCompletedIndex) continue;
    const frameCompleted = Number(cells[frameCompletedIndex]);
    if (Number.isFinite(frameCompleted) && frameCompleted > 0) completed.push(frameCompleted);
  }
  const intervalsMs = [];
  for (let i = 1; i < completed.length; i += 1) {
    const deltaMs = (completed[i] - completed[i - 1]) / 1e6;
    if (deltaMs > 0 && deltaMs < 1000) intervalsMs.push(deltaMs);
  }
  return { intervalsMs, sawProfiledata, sawFrameCompletedHeader };
}

function main() {
  const argv = process.argv.slice(2);
  const header = argv.includes('--header');
  const file = argv.find((token) => !token.startsWith('--'));
  if (header) console.log(HEADER);
  if (!file) {
    if (header) return;
    console.error('usage: node scripts/quality/perf-gfxinfo.mjs <gfxinfo.txt> [--header]');
    process.exitCode = 1;
    return;
  }
  let text = '';
  try {
    text = readFileSync(file, 'utf8');
  } catch (error) {
    console.error(
      `[perf] cannot read ${file}: ${error instanceof Error ? error.message : String(error)}`,
    );
    process.exitCode = 1;
    return;
  }
  const summary = parseSummary(text);
  const {
    intervalsMs: intervals,
    sawProfiledata,
    sawFrameCompletedHeader,
  } = parseFrameIntervals(text);
  let medianFps = Number.NaN;
  let p95Fps = Number.NaN;
  if (intervals.length > 0) {
    const sorted = [...intervals].sort((a, b) => a - b);
    const medMs = median(sorted);
    const p95Ms = percentile(sorted, 0.95);
    if (medMs > 0) medianFps = 1000 / medMs;
    if (p95Ms > 0) p95Fps = 1000 / p95Ms;
  } else if (!sawProfiledata && Number.isFinite(summary.p50) && summary.p50 > 0) {
    medianFps = 1000 / summary.p50;
  } else if (sawProfiledata && !sawFrameCompletedHeader) {
    console.error('[perf] FrameCompleted column not found in framestats; median_fps unavailable');
  }
  const row = [
    round(summary.totalFrames, 0),
    round(summary.jankyFrames, 0),
    round(summary.jankyPct, 2),
    round(summary.p50, 0),
    round(summary.p90, 0),
    round(summary.p95, 0),
    round(summary.p99, 0),
    round(medianFps, 2),
    round(p95Fps, 2),
  ];
  console.log(row.join(','));
}

main();
