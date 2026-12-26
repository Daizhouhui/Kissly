#!/usr/bin/env node
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '../..');
const summaryPath = resolve(root, 'coverage/coverage-summary.json');
const baselinePath = resolve(root, 'config/quality/coverage-baseline.json');
const updateRatchet = process.argv.includes('--update-ratchet');

if (!existsSync(summaryPath)) {
  console.error('coverage/coverage-summary.json not found. Run jest --coverage first.');
  process.exit(1);
}

const summary = JSON.parse(readFileSync(summaryPath, 'utf8'));
const baseline = JSON.parse(readFileSync(baselinePath, 'utf8'));
let failed = false;

for (const [name, config] of Object.entries(baseline.modules)) {
  let covered = 0;
  let total = 0;
  for (const [file, data] of Object.entries(summary)) {
    if (file === 'total') continue;
    const normalized = file.replaceAll('\\', '/');
    if (!normalized.includes(`/${config.pathPrefix}`)) continue;
    covered += data.lines.covered;
    total += data.lines.total;
  }
  const pct = total === 0 ? 0 : (covered / total) * 100;
  const min = Math.max(config.minCoverage, config.ratchet);
  const rounded = Math.floor(pct * 100) / 100;
  const status = rounded >= min ? 'PASS' : 'FAIL';
  if (status === 'FAIL') failed = true;
  console.log(
    `[coverage] ${name}: ${rounded.toFixed(2)}% (${covered}/${total} lines) gate=${min}% ${status}`,
  );
  if (updateRatchet && rounded > config.ratchet) {
    config.ratchet = rounded;
  }
}

if (updateRatchet) {
  writeFileSync(baselinePath, `${JSON.stringify(baseline, null, 2)}\n`);
  console.log('[coverage] ratchet baseline updated');
}

process.exit(failed ? 1 : 0);
