import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { cleanupTempExportFile } from '../src/core/exportCleanup.ts';

let calls = 0;
await cleanupTempExportFile(null, async () => {
  calls += 1;
});
await cleanupTempExportFile(undefined, async () => {
  calls += 1;
});
assert.equal(calls, 0, 'no path means no delete call');

const received = [];
await cleanupTempExportFile('/cache/kissly-vocabulary.csv', async (uri, options) => {
  received.push({ uri, options });
});
assert.deepEqual(received, [
  { uri: '/cache/kissly-vocabulary.csv', options: { idempotent: true } },
]);

await assert.doesNotReject(() =>
  cleanupTempExportFile('/cache/missing.csv', async () => {
    throw new Error('file missing');
  })
);

const sources = [
  ['app/vocabulary.tsx', 1],
  ['app/settings/export.tsx', 1],
  ['app/subscriptions.tsx', 1],
];
for (const [relative, expected] of sources) {
  const source = readFileSync(new URL(`../${relative}`, import.meta.url), 'utf8');
  const matches = source.match(/cleanupTempExportFile\(/g) ?? [];
  assert.equal(matches.length, expected, `${relative} cleanup call count`);
  assert.match(
    source,
    /finally\s*\{[\s\S]{0,160}?cleanupTempExportFile\(/,
    `${relative} cleans up export file in finally`
  );
}

console.log('export-cleanup: 5 assertions passed');