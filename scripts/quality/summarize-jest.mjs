#!/usr/bin/env node
import { existsSync, readFileSync, appendFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '../..');
const reportPath = process.argv[2] ?? '.artifacts/jest-results.json';
const summaryTarget = process.env.GITHUB_STEP_SUMMARY;
const commentTarget = process.env.SUMMARY_OUTPUT ?? '.artifacts/failure-summary.md';

const lines = ['## Jest failure summary', ''];
if (!existsSync(reportPath)) {
  lines.push('No Jest JSON report was produced.');
} else {
  const report = JSON.parse(readFileSync(resolve(root, reportPath), 'utf8'));
  const failures = [];
  for (const suite of report.testResults ?? []) {
    for (const assertion of suite.assertionResults ?? []) {
      if (assertion.status === 'failed') {
        failures.push(`- ${assertion.fullName}`);
      }
    }
    if (suite.status === 'failed' && (suite.assertionResults ?? []).length === 0) {
      failures.push(`- ${suite.name} (suite failed to run)`);
    }
  }
  lines.push(
    `Suites: ${report.numFailedTestSuites ?? 0} failed / ${report.numTotalTestSuites ?? 0} total · Tests: ${report.numFailedTests ?? 0} failed / ${report.numTotalTests ?? 0} total`,
    '',
  );
  if (failures.length) {
    lines.push('### Failing tests', '', ...failures.slice(0, 50));
    if (failures.length > 50) lines.push(`- …and ${failures.length - 50} more`);
  } else {
    lines.push('No failed assertions were recorded; inspect the logs for a configuration error.');
  }
}

const body = `${lines.join('\n')}\n`;
mkdirSync(dirname(resolve(root, commentTarget)), { recursive: true });
appendFileSync(resolve(root, commentTarget), body);
if (summaryTarget) appendFileSync(summaryTarget, body);
console.log(body);
