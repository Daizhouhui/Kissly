import assert from 'node:assert/strict';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import ts from 'typescript';

const scriptDir = dirname(fileURLToPath(import.meta.url));
const rootDir = resolve(scriptDir, '..');
const requireFromRoot = createRequire(resolve(rootDir, 'package.json'));

function createAsyncStorageMock() {
  const map = new Map();
  const counters = { setItem: 0, getItem: 0, removeItem: 0 };
  let failWrites = false;
  return {
    map,
    counters,
    setFailWrites(v) { failWrites = v; },
    api: {
      async getItem(key) {
        counters.getItem += 1;
        return map.has(key) ? map.get(key) : null;
      },
      async setItem(key, value) {
        counters.setItem += 1;
        if (failWrites) throw new Error('QuotaExceededError: mock disk full');
        map.set(key, String(value));
      },
      async removeItem(key) {
        counters.removeItem += 1;
        map.delete(key);
      },
      async multiSet(pairs) {
        if (failWrites) throw new Error('QuotaExceededError: mock disk full');
        for (const [k, v] of pairs) map.set(k, String(v));
      },
      async multiGet(keys) {
        return keys.map((k) => [k, map.has(k) ? map.get(k) : null]);
      },
      async multiRemove(keys) {
        for (const k of keys) map.delete(k);
      },
      async getAllKeys() {
        return Array.from(map.keys());
      },
    },
  };
}

function createModuleLoader(asyncStorageApi) {
  const cache = new Map();
  const appStateHandlers = new Set();
  const reactNativeMock = {
    AppState: {
      addEventListener(_event, cb) {
        appStateHandlers.add(cb);
        return { remove: () => appStateHandlers.delete(cb) };
      },
    },
  };
  const externalMap = new Map([
    ['@react-native-async-storage/async-storage', { __esModule: true, default: asyncStorageApi }],
    ['react-native', reactNativeMock],
    ['zustand', requireFromRoot('zustand')],
    ['zustand/middleware', requireFromRoot('zustand/middleware')],
  ]);

  function loadTs(file) {
    const absolute = resolve(file);
    if (cache.has(absolute)) return cache.get(absolute);
    const compiled = ts.transpileModule(readFileSync(absolute, 'utf8'), {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        esModuleInterop: true,
      },
    }).outputText;
    const module = { exports: {} };
    cache.set(absolute, module.exports);
    const localRequire = (id) => {
      if (externalMap.has(id)) return externalMap.get(id);
      if (id.startsWith('.')) {
        const base = resolve(dirname(absolute), id);
        const candidates = [base, `${base}.ts`, `${base}.tsx`, resolve(base, 'index.ts')];
        const found = candidates.find((p) => existsSync(p) && statSync(p).isFile());
        if (!found) throw new Error(`Cannot resolve ${id} from ${absolute}`);
        return loadTs(found);
      }
      throw new Error(`Unexpected external import in test: ${id}`);
    };
    vm.runInNewContext(compiled, {
      module,
      exports: module.exports,
      console,
      setTimeout,
      clearTimeout,
      setInterval,
      clearInterval,
      queueMicrotask,
      require: localRequire,
    }, { filename: absolute });
    cache.set(absolute, module.exports);
    return module.exports;
  }

  return {
    loadTs,
    appStateHandlers,
    emitAppState(state) {
      for (const cb of appStateHandlers) cb(state);
    },
  };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let count = 0;
async function check(name, fn) {
  await fn();
  count += 1;
  console.log(`  ok ${count}. ${name}`);
}

await check('L1 覆盖守卫：normalizeSettings 的非原始值对象/数组键恰好为已适配的 6 个', () => {
  const loader = createModuleLoader(createAsyncStorageMock().api);
  const { DEFAULT_SETTINGS } = loader.loadTs(resolve(rootDir, 'src/core/defaults.ts'));
  const { normalizeSettings } = loader.loadTs(resolve(rootDir, 'src/core/settingsNormalize.ts'));
  const normalized = normalizeSettings(DEFAULT_SETTINGS);
  const complexKeys = Object.entries(normalized)
    .filter(([, v]) => v !== null && typeof v === 'object')
    .map(([k]) => k)
    .sort();
  assert.deepEqual(complexKeys, [
    'autoFreeOrder',
    'autoPaidOrder',
    'customSubtitleTemplates',
    'openaiProfiles',
    'subtitle',
    'webdav',
  ]);
});

await check('L1 stabilizeSettings：同值返回 prev 原引用，局部字段变化只换受影响分支引用', () => {
  const loader = createModuleLoader(createAsyncStorageMock().api);
  const { DEFAULT_SETTINGS } = loader.loadTs(resolve(rootDir, 'src/core/defaults.ts'));
  const { normalizeSettings } = loader.loadTs(resolve(rootDir, 'src/core/settingsNormalize.ts'));
  const { stabilizeSettings } = loader.loadTs(resolve(rootDir, 'src/core/settingsStabilize.ts'));

  const prev = normalizeSettings(DEFAULT_SETTINGS);
  const same = stabilizeSettings(prev, normalizeSettings({ ...prev }));
  assert.equal(same, prev, '同值时必须返回 prev 本身');

  const withFont = stabilizeSettings(prev, normalizeSettings({
    ...prev,
    subtitle: { ...prev.subtitle, fontSize: prev.subtitle.fontSize + 2 },
  }));
  assert.notEqual(withFont, prev);
  assert.notEqual(withFont.subtitle, prev.subtitle);
  assert.equal(withFont.subtitle.fontSize, prev.subtitle.fontSize + 2);
  assert.equal(withFont.subtitle.mode, prev.subtitle.mode, '深合并语义未被破坏');
  assert.equal(withFont.autoFreeOrder, prev.autoFreeOrder);
  assert.equal(withFont.autoPaidOrder, prev.autoPaidOrder);
  assert.equal(withFont.openaiProfiles, prev.openaiProfiles);
  assert.equal(withFont.customSubtitleTemplates, prev.customSubtitleTemplates);
  assert.equal(withFont.webdav, prev.webdav);

  const reordered = stabilizeSettings(prev, normalizeSettings({
    ...prev,
    autoFreeOrder: [...prev.autoFreeOrder].reverse(),
  }));
  if (prev.autoFreeOrder.length > 1) {
    assert.notEqual(reordered.autoFreeOrder, prev.autoFreeOrder, '数组顺序变了引用必须变');
  }
});

await check('L1+L7 集成：同值 patchSettings 不更新引用也不写盘；连续修改只落盘一次', async () => {
  const storageMock = createAsyncStorageMock();
  const loader = createModuleLoader(storageMock.api);
  const { useAppStore } = loader.loadTs(resolve(rootDir, 'src/core/store.ts'));

  // 等待初始 persist 水合完成
  for (let i = 0; i < 20 && !useAppStore.getState().hydrated; i++) await sleep(20);
  await useAppStore.persist.rehydrate();
  await sleep(500);

  const before = useAppStore.getState();
  const setCallsAfterHydrate = storageMock.counters.setItem;
  before.patchSettings({ provider: before.settings.provider, subtitle: { fontSize: before.settings.subtitle.fontSize } });
  assert.equal(useAppStore.getState().settings, before.settings, '同值 patch 不应改变 settings 引用');
  await sleep(480);
  assert.equal(storageMock.counters.setItem, setCallsAfterHydrate, '同值 patch 不应产生任何 AsyncStorage 写盘');

  // 连续快速改 12 次字号：应合并成 1 次写盘
  const baseFont = before.settings.subtitle.fontSize;
  for (let i = 1; i <= 12; i++) {
    useAppStore.getState().patchSettings({ subtitle: { fontSize: 16 + (i % 10) } });
  }
  assert.equal(storageMock.counters.setItem, setCallsAfterHydrate, '400ms 防抖窗口内不应立即写盘');
  assert.equal(useAppStore.getState().settings.subtitle.fontSize, 16 + (12 % 10));
  await sleep(480);
  assert.equal(storageMock.counters.setItem, setCallsAfterHydrate + 1, '12 次连续修改应合并为 1 次落盘');
  const persisted = JSON.parse(storageMock.map.get('kissmobile.app'));
  assert.equal(persisted.version, 0, 'persist version 必须保持默认 0');
  assert.equal(persisted.state.settings.subtitle.fontSize, 16 + (12 % 10));

  // 未落盘 pending 时 getItem 返回最新 pending 而非旧盘
  useAppStore.getState().patchSettings({ keepAwake: !useAppStore.getState().settings.keepAwake });
  const pendingRaw = await storageMock.api.getItem('kissmobile.app');
  assert.ok(pendingRaw); // 直接读盘还是旧值
  assert.notEqual(JSON.parse(pendingRaw).state.settings.keepAwake, useAppStore.getState().settings.keepAwake);

  // AppState 切后台触发立即 flush
  loader.emitAppState('background');
  await sleep(30);
  const flushedRaw = JSON.parse(storageMock.map.get('kissmobile.app'));
  assert.equal(flushedRaw.state.settings.keepAwake, useAppStore.getState().settings.keepAwake, '切后台必须立即把最新设置落盘');
  assert.equal(flushedRaw.state.settings.webdav.password, '', 'webdav.password 脱敏必须保留');
});

await check('L7 容错：写盘失败记录失败并保留 pending，恢复后下一次写入或 flush 可重试成功', async () => {
  const storageMock = createAsyncStorageMock();
  const { createDebouncedPersistStorage } = createModuleLoader(storageMock.api).loadTs(
    resolve(rootDir, 'src/core/persistStorage.ts')
  );
  const failures = [];
  const ps = createDebouncedPersistStorage({
    backend: storageMock.api,
    recordFailure: (key, err) => failures.push([key, String(err)]),
    debounceMs: 40,
  });
  await ps.storage.setItem('kissmobile.app', '{"state":{"settings":{"a":1}}}');
  await ps.flush();
  assert.equal(storageMock.map.get('kissmobile.app'), '{"state":{"settings":{"a":1}}}');

  storageMock.setFailWrites(true);
  await ps.storage.setItem('kissmobile.app', '{"state":{"settings":{"a":2}}}');
  await ps.flush();
  assert.equal(failures.length, 1);
  assert.equal(JSON.parse((await ps.storage.getItem('kissmobile.app'))).state.settings.a, 2, '失败后 getItem 必须仍读到最新 pending 值');

  storageMock.setFailWrites(false);
  await ps.flush();
  assert.equal(JSON.parse(storageMock.map.get('kissmobile.app')).state.settings.a, 2, '恢复后 flush 重试成功');
  // removeItem 清空 pending 与 lastWritten
  await ps.storage.setItem('kissmobile.app', 'stale');
  await ps.storage.removeItem('kissmobile.app');
  assert.equal(await storageMock.api.getItem('kissmobile.app'), null);
});

await check('L1 同步键契约不变：同步键变化更新 stamps，本地外观键不刷新 settingsUpdatedAt', () => {
  const storageMock = createAsyncStorageMock();
  const loader = createModuleLoader(storageMock.api);
  const { useAppStore } = loader.loadTs(resolve(rootDir, 'src/core/store.ts'));
  const before = useAppStore.getState();
  before.patchSettings({ themeAccent: before.settings.themeAccent === 'blue' ? 'olive' : 'blue' });
  const afterTheme = useAppStore.getState();
  assert.equal(afterTheme.settingsUpdatedAt, before.settingsUpdatedAt, '本地外观键不改 settingsUpdatedAt');

  const targetSource = before.settings.sourceLang === 'en' ? 'auto' : 'en';
  afterTheme.patchSettings({ sourceLang: targetSource });
  const afterSource = useAppStore.getState();
  assert.ok(afterSource.settingsUpdatedAt >= before.settingsUpdatedAt);
  assert.ok(afterSource.settingsStamps.sourceLang >= afterSource.settingsUpdatedAt);
});

console.log(`settings-stabilize-persist: ${count} checks passed`);