import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { loadTsModule } from './ts-module-loader.mjs';

const {
  GOOGLE_BATCH_MAX_CHARS,
  GOOGLE_BATCH_MAX_ITEMS,
  GoogleShapeError,
  parseBatchResponse,
  splitBatches,
} = loadTsModule(new URL('../src/core/translate/googleBatch.ts', import.meta.url));

const googleSource = readFileSync(
  new URL('../src/core/translate/google.ts', import.meta.url),
  'utf8'
);

let count = 0;
function check(name, fn) {
  fn();
  count += 1;
  console.log(`  ok ${count}. ${name}`);
}

const cues = (n, text = (i) => `line ${i}`) =>
  Array.from({ length: n }, (_, i) => ({ index: i, text: text(i) }));

check('batches never exceed the item cap and keep subtitle order', () => {
  const input = cues(30);
  const batches = splitBatches(input);
  assert.ok(batches.every((batch) => batch.length <= GOOGLE_BATCH_MAX_ITEMS));
  assert.equal(batches.flat().length, input.length);
  assert.deepEqual(
    batches.flat().map((item) => item.index),
    input.map((item) => item.index)
  );
});

check('a batch is closed before its text volume exceeds the char budget', () => {
  const input = [
    { text: 'x'.repeat(GOOGLE_BATCH_MAX_CHARS - 10) },
    { text: 'y'.repeat(50) },
    { text: 'z' },
  ];
  const batches = splitBatches(input);
  assert.equal(batches.length, 2);
  assert.equal(batches[0].length, 1);
  for (const batch of batches) {
    const chars = batch.reduce((sum, item) => sum + item.text.length, 0);
    assert.ok(chars <= GOOGLE_BATCH_MAX_CHARS);
  }
});

check('an explicit source language parses as a plain string array', () => {
  const parsed = parseBatchResponse('["你好","世界"]', 2);
  assert.deepEqual(parsed, ['你好', '世界']);
});

check('sl=auto pairs parse as [text, detectedLanguage]', () => {
  const parsed = parseBatchResponse('[["你好","en"],["世界","en"]]', 2);
  assert.deepEqual(parsed, ['你好', '世界']);
});

check('a short or malformed payload raises a shape error, not a guess', () => {
  assert.throws(() => parseBatchResponse('["只有一条"]', 2), GoogleShapeError);
  assert.throws(() => parseBatchResponse('not json', 2), GoogleShapeError);
  assert.throws(() => parseBatchResponse('{"a":1}', 2), GoogleShapeError);
});

check('google.ts sends one request per batch instead of one per cue', () => {
  assert.match(googleSource, /translate_a\/t/);
  assert.match(googleSource, /const body = texts\.map\(\(text\) => `q=\$\{encodeURIComponent\(text\)\}`\)\.join\('&'\)/);
  assert.doesNotMatch(googleSource, /mapLimit\(texts/);
});

check('every Google request still goes through the provider gate', () => {
  const gated = googleSource.match(/withProviderGate\('google'/g) ?? [];
  assert.equal(gated.length, 2); // batch path + per-cue fallback
});

check('wrong item counts fall back to per-cue requests, HTTP errors do not', () => {
  assert.match(
    googleSource,
    /if \(!\(error instanceof GoogleShapeError\)\) throw error;[\s\S]{0,120}translateOne\(text, from, to, timeoutMs\)/
  );
});

check('blank cues are skipped and keep their original index', () => {
  assert.match(googleSource, /if \(text\.trim\(\)\) pending\.push\(\{ index, text \}\)/);
  assert.match(googleSource, /output\[item\.index\] = value/);
});

console.log(`google-batching: ${count} assertions passed`);