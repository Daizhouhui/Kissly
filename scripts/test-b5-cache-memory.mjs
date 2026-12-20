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

const storedKeys = [
  'kissmobile:captions:abc',
  'kissmobile:title-cache:tk:abc',
  'kissmobile:feed:home',
  'kissmobile:settings',
];
const removedBatches = [];
let resetCount = 0;
const asyncStorage = {
  getAllKeys: async () => [...storedKeys],
  multiRemove: async (keys) => {
    removedBatches.push([...keys]);
  },
};
const module = { exports: {} };
vm.runInNewContext(compiled, {
  module,
  exports: module.exports,
  console,
  require(id) {
    if (id === '@react-native-async-storage/async-storage') return asyncStorage;
    if (id === './cacheKeys') {
      return { CACHE_CATEGORIES, GLOBAL_CACHE_PREFIXES };
    }
    if (id === './memoryCaches') {
      return {
        resetMemoryCaches: async () => {
          resetCount += 1;
        },
      };
    }
    throw new Error(`Unexpected import: ${id}`);
  },
});

const { clearAllCacheCategories, clearCacheCategory } = module.exports;

assert.equal(await clearAllCacheCategories(), 3);
assert.deepEqual(removedBatches[0], [
  'kissmobile:captions:abc',
  'kissmobile:title-cache:tk:abc',
  'kissmobile:feed:home',
]);
assert.equal(resetCount, 1, 'clearAllCacheCategories resets memory caches');

assert.equal(await clearCacheCategory('captions'), 1);
assert.deepEqual(removedBatches[1], ['kissmobile:captions:abc']);
assert.equal(resetCount, 2, 'clearCacheCategory resets memory caches');

console.log('b5-cache-memory: 5 assertions passed');