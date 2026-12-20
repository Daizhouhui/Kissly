import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import vm from 'node:vm';

const source = readFileSync(
  new URL('../src/core/storage.ts', import.meta.url),
  'utf8'
);
const compiled = ts.transpileModule(source, {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2020,
  },
}).outputText;

let warnings = [];
const store = new Map();
const failingKeys = new Set();
const AsyncStorage = {
  async setItem(key, value) {
    if (failingKeys.has(key)) throw new Error('QuotaExceededError: database full');
    store.set(key, value);
  },
  async getItem(key) {
    return store.get(key) ?? null;
  },
  async removeItem(key) {
    store.delete(key);
  },
  async getAllKeys() {
    return Array.from(store.keys());
  },
  async multiRemove(keys) {
    keys.forEach((key) => store.delete(key));
  },
  async multiSet(pairs) {
    for (const [key] of pairs) {
      if (failingKeys.has(key)) throw new Error('QuotaExceededError: database full');
    }
    pairs.forEach(([key, value]) => store.set(key, value));
  },
  async multiGet(keys) {
    return keys.map((key) => [key, store.get(key) ?? null]);
  },
};
const moduleBox = { exports: {} };
vm.runInNewContext(compiled, {
  module: moduleBox,
  exports: moduleBox.exports,
  require: (id) =>
    id === '@react-native-async-storage/async-storage'
      ? { __esModule: true, default: AsyncStorage }
      : { shouldPruneCacheEntry: () => false },
  console: { warn: (...args) => warnings.push(args.join(' ')) },
});
const storage = moduleBox.exports;

let count = 0;
async function check(name, fn) {
  await fn();
  count += 1;
  console.log(`  ok ${count}. ${name}`);
}

function reset() {
  warnings = [];
  failingKeys.clear();
  store.clear();
  storage.resetStorageWriteFailureStats();
}

await check('BUG-P2-6: 写入失败不抛出、按 key 累计计数并只告警一次', async () => {
  reset();
  failingKeys.add('kissmobile:title-cache');
  failingKeys.add('kissmobile:other');
  await Promise.all([
    storage.saveJson('title-cache', { a: 1 }),
    storage.saveJson('title-cache', { a: 2 }),
    storage.saveJson('other', { b: 1 }),
  ]);
  const stats = storage.getStorageWriteFailureStats();
  assert.equal(stats.total, 3);
  assert.equal(stats.failures.length, 2);
  const title = stats.failures.find((item) => item.key === 'title-cache');
  assert.equal(title.count, 2);
  assert.match(title.lastError, /QuotaExceededError/);
  const other = stats.failures.find((item) => item.key === 'other');
  assert.equal(other.count, 1);
  // 两个 key 各告警一次，同 key 第二次失败只计数不刷屏
  assert.equal(warnings.length, 2);
  assert.ok(warnings.some((line) => line.includes('title-cache')));
});

await check('BUG-P2-6: 写入成功不产生失败统计；恢复后继续写入成功', async () => {
  reset();
  await storage.saveJson('ok-key', { ok: true });
  assert.equal(storage.getStorageWriteFailureStats().total, 0);
  assert.equal(warnings.length, 0);
  assert.equal(store.get('kissmobile:ok-key'), JSON.stringify({ ok: true }));

  failingKeys.add('kissmobile:recover');
  await storage.saveJson('recover', 1);
  assert.equal(storage.getStorageWriteFailureStats().total, 1);
  failingKeys.delete('kissmobile:recover');
  await storage.saveJson('recover', 2);
  assert.equal(store.get('kissmobile:recover'), '2');
  // 至少失败过一次，统计仍保留到 reset
  assert.equal(storage.getStorageWriteFailureStats().total, 1);
  storage.resetStorageWriteFailureStats();
  assert.equal(storage.getStorageWriteFailureStats().total, 0);
});

await check('OPT-O4: saveJsonEntries 失败按 key 记录且返回 false；loadJsonEntriesByPrefix 只读前缀项', async () => {
  reset();
  const ok = await storage.saveJsonEntries([
    ['title-cache:tk:A', 'T:A'],
    ['title-cache:tk:B', 'T:B'],
  ]);
  assert.equal(ok, true);
  assert.equal(storage.getStorageWriteFailureStats().total, 0);

  failingKeys.add('kissmobile:title-cache:tk:C');
  const failed = await storage.saveJsonEntries([
    ['title-cache:tk:C', 'T:C'],
    ['title-cache:tk:D', 'T:D'],
  ]);
  assert.equal(failed, false);
  assert.equal(storage.getStorageWriteFailureStats().total, 2);
  assert.ok(!store.has('kissmobile:title-cache:tk:C'));
  failingKeys.clear();

  store.set('kissmobile:title-cache:bad', '{not json');
  store.set('kissmobile:other:keep', JSON.stringify('skip'));
  const loaded = await storage.loadJsonEntriesByPrefix('title-cache:');
  assert.deepEqual(JSON.parse(JSON.stringify(loaded)), {
    'tk:A': 'T:A',
    'tk:B': 'T:B',
  });
});

await check('BUG-P2-6: “关于”页展示诊断统计', async () => {
  const about = readFileSync(
    new URL('../app/settings/about.tsx', import.meta.url),
    'utf8'
  );
  assert.ok(about.includes('getStorageWriteFailureStats'), '关于页应读取写入失败统计');
  assert.ok(about.includes('本地缓存写入失败'), '关于页应展示失败次数');
  assert.ok(about.includes('useFocusEffect'), '进入关于页时刷新统计');
});

console.log(`storage-write-failure: ${count} checks passed`);