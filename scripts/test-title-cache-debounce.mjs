import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

const indexSource = readFileSync(
  new URL('../src/core/translate/index.ts', import.meta.url),
  'utf8'
);
const compiled = ts.transpileModule(indexSource, {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2022,
    esModuleInterop: true,
  },
}).outputText;

function createHarness(options = {}) {
  let nextTimer = 1;
  const timers = new Map();
  const saves = [];
  const saveBatches = [];
  const removals = [];
  let legacyTitleCache = { ...(options.legacyTitleCache ?? {}) };
  const settings = {
    provider: 'google',
    sourceLang: 'en',
    targetLang: 'zh-CN',
    requestTimeoutMs: 1000,
    autoFallbackDeepSeek: false,
    autoFreeOrder: ['google'],
    autoPaidOrder: [],
  };
  const module = { exports: {} };
  vm.runInNewContext(compiled, {
    module,
    exports: module.exports,
    console,
    setTimeout(fn, delay) {
      const id = nextTimer++;
      timers.set(id, { fn, delay, cleared: false });
      return id;
    },
    clearTimeout(id) {
      const timer = timers.get(id);
      if (timer) timer.cleared = true;
    },
    queueMicrotask,
    require(id) {
      switch (id) {
        case '../cueIndex':
          return { findCueIndexAt: () => -1 };
        case '../secrets':
          return { getSecret: async () => 'key' };
        case '../requestTimeout':
          return {
            resolveRequestTimeoutMs: (value) => value.requestTimeoutMs,
          };
        case '../store':
          return { getSettings: () => settings };
        case '../storage':
          return {
            loadCachedEntry: async () => null,
            loadJson: async (key, fallback) =>
              key === 'title-cache' ? legacyTitleCache : fallback,
            loadJsonEntriesByPrefix: async () => ({}),
            removeKey: async (key) => {
              removals.push(key);
              if (key === 'title-cache') legacyTitleCache = {};
            },
            saveCached: async () => {},
            saveJson: async () => {
              throw new Error('title cache must not write the legacy full table');
            },
            saveJsonEntries: async (entries) => {
              const batch = [];
              for (const [key, value] of entries) {
                const item = { key, value: JSON.parse(JSON.stringify(value)) };
                saves.push(item);
                batch.push(item);
              }
              saveBatches.push(batch);
              return true;
            },
          };
        case '../types':
          return {};
        case '../utils':
          return { hashString: (value) => String(value) };
        case './autoOrder': {
          const order = (settings) => settings.autoFreeOrder;
          return {
            autoCacheProviders: () => [],
            buildProviderChain: (settings) => order(settings),
            isPaidFallbackProvider: () => false,
          };
        }
        case './ai':
          return {
            aiTranslate: async () => {
              throw new Error('ai stub unused');
            },
            deepseekConfig: () => ({}),
            openaiConfig: () => ({}),
            openrouterConfig: () => ({}),
            siliconflowConfig: () => ({}),
          };
        case './cacheKey':
          return {
            cueCacheKeyForProvider: () => 'cue-key',
            titleCacheKey: (hash) => `tk:${hash}`,
          };
        case './cacheSelection':
          return { pickBestCueCache: () => null };
        case './credentials':
          return { getActiveOpenAiKey: async () => '' };
        case './google':
          return {
            googleTranslate: async (texts) => texts.map((text) => `T:${text}`),
          };
        case './google2':
          return { google2Translate: async (texts) => texts.map((text) => `G2:${text}`) };
        case './microsoft':
          return { microsoftTranslate: async (texts) => texts.map((text) => `M:${text}`) };
        case './schedule':
          return { cueBatchRanges: () => [], pickNextCueBatch: () => null };
        case './engineHealth':
          return {
            planProviderAttempts: (providers) => ({
              attempts: providers.map((provider) => ({
                provider,
                cooling: false,
                cooldownRemainingMs: 0,
              })),
              waitMs: 0,
            }),
          };
        case './requestGate':
          return {
            isProviderCoolingDown: () => false,
            providerCooldownRemainingMs: () => 0,
          };
        case './system':
          return { systemTranslateTexts: async (texts) => texts };
        default:
      if (id === '../i18n' || id === './i18n') return { tr: (s, vars) => !vars ? s : s.replace(/\{(\w+)\}/g, (m, k) => vars[k] === undefined ? m : String(vars[k])), trIn: (_l, s, vars) => !vars ? s : s.replace(/\{(\w+)\}/g, (m, k) => vars[k] === undefined ? m : String(vars[k])) };
          throw new Error(`Unexpected import: ${id}`);
      }
    },
  });
  return {
    api: module.exports,
    saves,
    saveBatches,
    removals,
    timers,
    pendingTimers: () => [...timers.values()].filter((timer) => !timer.cleared),
    firePending: () => {
      const pending = [...timers.entries()].filter(([, timer]) => !timer.cleared);
      timers.clear();
      pending.forEach(([, timer]) => timer.fn());
    },
  };
}

let count = 0;
async function checkAsync(name, fn) {
  await fn();
  count += 1;
  console.log(`  ok ${count}. ${name}`);
}

await checkAsync('OPT-O4/O6: 单次与连续标题翻译不立即写盘，安静 1.5s 后只写 dirty 项', async () => {
  const h = createHarness();
  const result = await h.api.translateTitles(['A', 'B']);
  assert.deepEqual(JSON.parse(JSON.stringify(result)), ['T:A', 'T:B']);
  assert.equal(h.saves.length, 0, '翻译完成不得立即写盘');
  const pending1 = h.pendingTimers();
  assert.equal(pending1.length, 1);
  assert.equal(pending1[0].delay, 1500);

  // 1.5s 内又翻译了一条：旧定时器被取消，重新计时
  const second = await h.api.translateTitles(['C']);
  assert.deepEqual(JSON.parse(JSON.stringify(second)), ['T:C']);
  assert.equal(h.saves.length, 0);
  const pending2 = h.pendingTimers();
  assert.equal(pending2.length, 1);
  assert.equal(pending2[0].delay, 1500);

  h.firePending();
  assert.equal(h.saveBatches.length, 1, '合并为一次批量写盘');
  assert.equal(h.saves.length, 3, '只写 A/B/C 三个 dirty 项');
  assert.deepEqual(
    Object.fromEntries(h.saves.map((item) => [item.key, item.value])),
    {
      'title-cache:tk:A': 'T:A',
      'title-cache:tk:B': 'T:B',
      'title-cache:tk:C': 'T:C',
    }
  );
  // 触发后不重复写
  h.firePending();
  assert.equal(h.saves.length, 3);
});

await checkAsync('OPT-O4: 后续翻译只写新增的 dirty 项，不重写旧项', async () => {
  const h = createHarness();
  await h.api.translateTitles(['A']);
  h.api.flushTitleCacheSave();
  assert.deepEqual(h.saves, [{ key: 'title-cache:tk:A', value: 'T:A' }]);
  await h.api.translateTitles(['B']);
  h.api.flushTitleCacheSave();
  assert.deepEqual(h.saves, [
    { key: 'title-cache:tk:A', value: 'T:A' },
    { key: 'title-cache:tk:B', value: 'T:B' },
  ]);
});

await checkAsync('OPT-O4: 旧单表 title-cache 首次加载迁移为逐项 key 并删除旧键', async () => {
  const h = createHarness({ legacyTitleCache: { 'tk:OLD': '旧译文' } });
  const output = await h.api.translateTitles(['OLD', 'X']);
  assert.deepEqual(JSON.parse(JSON.stringify(output)), ['旧译文', 'T:X']);
  assert.ok(
    h.saves.some(
      (item) => item.key === 'title-cache:tk:OLD' && item.value === '旧译文'
    ),
    '迁移写入逐项 key'
  );
  assert.ok(h.removals.includes('title-cache'), '迁移成功后删除旧单表');
  h.firePending();
  assert.ok(
    h.saves.some((item) => item.key === 'title-cache:tk:X' && item.value === 'T:X')
  );
});

await checkAsync('OPT-O6: flushTitleCacheSave 立即落盘并取消待执行定时器', async () => {
  const h = createHarness();
  await h.api.translateTitles(['D']);
  assert.equal(h.saves.length, 0);
  h.api.flushTitleCacheSave();
  assert.equal(h.saves.length, 1);
  assert.deepEqual(h.saves[0], { key: 'title-cache:tk:D', value: 'T:D' });
  assert.equal(h.pendingTimers().length, 0);
  h.firePending();
  assert.equal(h.saves.length, 1, '已 flush 后旧定时器不得重复写盘');
  // 再次 flush 无脏数据时不写
  h.api.flushTitleCacheSave();
  assert.equal(h.saves.length, 1);
});

await checkAsync('OPT-O6: resetTranslationCacheMemory 取消待写盘任务且不再保存旧数据', async () => {
  const h = createHarness();
  await h.api.translateTitles(['E']);
  assert.equal(h.pendingTimers().length, 1);
  h.api.resetTranslationCacheMemory();
  assert.equal(h.pendingTimers().length, 0, '应取消 pending timer');
  h.api.flushTitleCacheSave();
  assert.equal(h.saves.length, 0);
  // 重置后再次翻译仍正常（重新加载空缓存）
  const again = await h.api.translateTitles(['F']);
  assert.deepEqual(JSON.parse(JSON.stringify(again)), ['T:F']);
  h.firePending();
  assert.equal(h.saves.length, 1);
  assert.deepEqual(h.saves[0], { key: 'title-cache:tk:F', value: 'T:F' });
});

await checkAsync('OPT-O6: _layout 退后台时 flush 标题缓存', async () => {
  const layout = readFileSync(new URL('../app/_layout.tsx', import.meta.url), 'utf8');
  assert.ok(layout.includes('flushTitleCacheSave'));
  assert.ok(/background'[\s\S]{0,120}?flushTitleCacheSave\(\)/.test(layout));
});

console.log(`title-cache-debounce: ${count} checks passed`);