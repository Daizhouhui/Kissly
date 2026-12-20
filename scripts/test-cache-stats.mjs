import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

import { CACHE_CATEGORIES, GLOBAL_CACHE_PREFIXES } from '../src/core/cacheKeys.ts';

const source = readFileSync(
  new URL('../src/core/cacheStats.ts', import.meta.url),
  'utf8'
);
const compiled = ts.transpileModule(source, {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2022,
    esModuleInterop: true,
  },
}).outputText;

const module = { exports: {} };
vm.runInNewContext(compiled, {
  module,
  exports: module.exports,
  console,
  require(id) {
    if (id === '@react-native-async-storage/async-storage') return {};
    if (id === './cacheKeys') {
      return { CACHE_CATEGORIES, GLOBAL_CACHE_PREFIXES };
    }
    if (id === './memoryCaches') {
      return { resetMemoryCaches: async () => {} };
    }
    throw new Error(`Unexpected import: ${id}`);
  },
});

const { summarizeCacheEntries } = module.exports;

const cuePayload = JSON.stringify({
  at: 1,
  value: {
    provider: 'deepseek',
    cues: [
      { start: 0, end: 2, text: 'hello', translation: '你好' },
      { start: 2, end: 4, text: 'world', translation: '' },
      { start: 4, end: 6, text: 'again', translation: '再来' },
    ],
  },
});

const entries = [
  ['kissmobile:cues:v4:vid:track:en:zh-CN:auto', cuePayload],
  ['kissmobile:cues:v4:vid2:track:en:zh-CN:auto', '{bad json'],
  ['kissmobile:captions:vid', JSON.stringify({ at: 1, value: [] })],
];

const categories = summarizeCacheEntries(entries);
const captions = categories.find((item) => item.id === 'captions');
assert.equal(captions.keys, 3);
assert.equal(captions.cachedCueLines, 2);
assert.equal(captions.estimatedSavedCalls, 1);

const empty = summarizeCacheEntries([]);
assert.equal(empty.every((item) => item.cachedCueLines === 0), true);
assert.equal(empty.every((item) => item.estimatedSavedCalls === 0), true);

console.log('cache-stats: 5 assertions passed');