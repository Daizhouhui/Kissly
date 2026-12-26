#!/usr/bin/env node
// Summarize one numeric column of a perf CSV: count / min / median / p95 / max,
// with an optional budget verdict.
//
// Usage:
//   node scripts/quality/perf-summary.mjs <results.csv> --column <name>
//        [--budget <number>] [--mode max|min] [--label <text>] [--strict]
//
// --mode max (default): PASS when median <= budget (latency / memory growth).
// --mode min:           PASS when median >= budget (frame rate).
// --strict: exit 1 when the budget verdict is FAIL.

import { readFileSync } from 'node:fs';

function parseArgs(argv) {
  const args = {
    csv: '',
    column: '',
    budget: null,
    mode: 'max',
    label: 'perf',
    strict: false,
    resultColumn: '',
  };
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === '--column') args.column = argv[++i] ?? '';
    else if (token === '--budget') args.budget = Number(argv[++i]);
    else if (token === '--mode') args.mode = argv[++i] ?? 'max';
    else if (token === '--label') args.label = argv[++i] ?? 'perf';
    else if (token === '--strict') args.strict = true;
    else if (token === '--result-column') args.resultColumn = argv[++i] ?? '';
    else if (!token.startsWith('--') && !args.csv) args.csv = token;
  }
  return args;
}

function parseCsv(text) {
  const lines = text
    .replace(/\r/g, '')
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  if (lines.length === 0) return { header: [], rows: [] };
  const header = lines[0].split(',').map((cell) => cell.trim());
  const rows = lines.slice(1).map((line) => line.split(',').map((cell) => cell.trim()));
  return { header, rows };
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

function round(value, digits = 2) {
  if (!Number.isFinite(value)) return 'n/a';
  const factor = 10 ** digits;
  return String(Math.round(value * factor) / factor);
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.csv || !args.column) {
    console.error(
      'usage: node scripts/quality/perf-summary.mjs <results.csv> --column <name> [--budget <n>] [--mode max|min] [--label <text>] [--strict]',
    );
    process.exitCode = 1;
    return;
  }
  let text = '';
  try {
    text = readFileSync(args.csv, 'utf8');
  } catch (error) {
    console.error(
      `[perf] cannot read ${args.csv}: ${error instanceof Error ? error.message : String(error)}`,
    );
    process.exitCode = 1;
    return;
  }
  const { header, rows } = parseCsv(text);
  const columnIndex = header.indexOf(args.column);
  if (columnIndex < 0) {
    console.error(
      `[perf] column "${args.column}" not found in ${args.csv} (header: ${header.join(',')})`,
    );
    process.exitCode = 1;
    return;
  }
  let failedCount = 0;
  if (args.resultColumn) {
    const resultIndex = header.indexOf(args.resultColumn);
    if (resultIndex >= 0) {
      failedCount = rows.filter((row) => row[resultIndex] !== 'pass').length;
    }
  }
  const values = rows
    .map((row) => {
      const cell = row[columnIndex];
      return cell === undefined || cell === '' ? Number.NaN : Number(cell);
    })
    .filter((value) => Number.isFinite(value))
    .sort((a, b) => a - b);
  if (values.length === 0) {
    const failedPart = args.resultColumn ? ` failed=${failedCount}` : '';
    const verdictPart =
      args.budget !== null && Number.isFinite(args.budget) ? ' FAIL(no samples)' : '';
    console.log(
      `[perf] ${args.label} ${args.column}: no numeric samples${failedPart}${verdictPart}`,
    );
    if (args.strict && args.budget !== null && Number.isFinite(args.budget)) process.exitCode = 1;
    return;
  }
  const med = median(values);
  const p95 = percentile(values, 0.95);
  const parts = [
    `n=${values.length}`,
    `median=${round(med)}`,
    `p95=${round(p95)}`,
    `min=${round(values[0])}`,
    `max=${round(values[values.length - 1])}`,
  ];
  if (args.resultColumn) parts.push(`failed=${failedCount}`);
  let verdict = '';
  let failed = false;
  if (args.budget !== null && Number.isFinite(args.budget)) {
    const medianPass = args.mode === 'min' ? med >= args.budget : med <= args.budget;
    const pass = medianPass && failedCount === 0;
    failed = !pass;
    const op = args.mode === 'min' ? '>=' : '<=';
    const reason = failedCount > 0 ? ` (${failedCount} failed run(s))` : '';
    verdict = ` budget${op}${args.budget} ${pass ? 'PASS' : 'FAIL'}${reason}`;
  }
  console.log(`[perf] ${args.label} ${args.column}: ${parts.join(' ')}${verdict}`);
  if (failed && args.strict) process.exitCode = 1;
}

main();
