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

function createHarness() {
  let nextTimer = 1;
  const timers = new Map();
  const saves = [];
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
        case '../store':
          return { getSettings: () => settings };
        case '../storage':
          return {
            loadCachedEntry: async () => null,
            loadJson: async () => ({}),
            saveCached: async () => {},
            saveJson: async (key, value) => {
              saves.push({ key, value: JSON.parse(JSON.stringify(value)) });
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
          throw new Error(`Unexpected import: ${id}`);
      }
    },
  });
  return {
    api: module.exports,
    saves,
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

await checkAsync('OPT-O6: 单次与连续标题翻译不立即写盘，安静 1.5s 后合并保存一次', async () => {
  const h = createHarness();
  const result = await h.api.translateTitles(['A', 'B']);
  assert.deepEqual(JSON.parse(JSON.stringify(result)), ['T:A', 'T:B']);
  assert.equal(h.saves.length, 0, '翻译完成不得立即 saveJson');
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
  assert.equal(h.saves.length, 1, '合并为一次写盘');
  assert.equal(h.saves[0].key, 'title-cache');
  assert.deepEqual(h.saves[0].value, {
    'tk:A': 'T:A',
    'tk:B': 'T:B',
    'tk:C': 'T:C',
  });
  // 触发的定时器已从表中移除，不会重复写
  h.firePending();
  assert.equal(h.saves.length, 1);
});

await checkAsync('OPT-O6: flushTitleCacheSave 立即落盘并取消待执行定时器', async () => {
  const h = createHarness();
  await h.api.translateTitles(['D']);
  assert.equal(h.saves.length, 0);
  h.api.flushTitleCacheSave();
  assert.equal(h.saves.length, 1);
  assert.deepEqual(h.saves[0].value, { 'tk:D': 'T:D' });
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
});

await checkAsync('OPT-O6: _layout 退后台时 flush 标题缓存', async () => {
  const layout = readFileSync(new URL('../app/_layout.tsx', import.meta.url), 'utf8');
  assert.ok(layout.includes('flushTitleCacheSave'));
  assert.ok(/background'[\s\S]{0,120}?flushTitleCacheSave\(\)/.test(layout));
});

console.log(`title-cache-debounce: ${count} checks passed`);