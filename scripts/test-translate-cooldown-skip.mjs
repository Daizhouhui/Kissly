import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { register } from 'node:module';
import vm from 'node:vm';
import ts from 'typescript';

register('./ts-resolve.mjs', import.meta.url);

const requestGate = await import('../src/core/translate/requestGate.ts');
const autoOrder = await import('../src/core/translate/autoOrder.ts');
const engineHealth = await import('../src/core/translate/engineHealth.ts');

const indexSource = readFileSync(
  new URL('../src/core/translate/index.ts', import.meta.url),
  'utf8'
);
const compiledIndex = ts.transpileModule(indexSource, {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2022,
    esModuleInterop: true,
  },
}).outputText;

function loadTranslateIndex({ settings, providers }) {
  const module = { exports: {} };
  vm.runInNewContext(compiledIndex, {
    module,
    exports: module.exports,
    console,
    setTimeout,
    clearTimeout,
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
            loadJson: async () => ({}),
            saveCached: async () => {},
            saveJson: async () => {},
          };
        case '../types':
          return {};
        case '../utils':
          return { hashString: (value) => String(value) };
        case './autoOrder':
          return autoOrder;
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
            titleCacheKey: () => 'title-key',
          };
        case './cacheSelection':
          return { pickBestCueCache: () => null };
        case './credentials':
          return { getActiveOpenAiKey: async () => '' };
        case './openaiProfiles':
          return {
            activeOpenAiProfile: (settings) =>
              (settings.openaiProfiles ?? []).find(
                (profile) => profile.id === settings.openaiProfileId
              ) ??
              (settings.openaiProfiles ?? [])[0] ?? {
                baseUrl: 'https://api.openai.com/v1',
                model: 'gpt-4o-mini',
              },
          };
        case './google':
          return { googleTranslate: providers.google };
        case './google2':
          return { google2Translate: providers.google2 };
        case './microsoft':
          return { microsoftTranslate: providers.microsoft };
        case './schedule':
          return { cueBatchRanges: () => [], pickNextCueBatch: () => null };
        case './engineHealth':
          return engineHealth;
        case './requestGate':
          return requestGate;
        case './system':
          return { systemTranslateTexts: async (texts) => texts };
        default:
      if (id === '../i18n' || id === './i18n') return { tr: (s, vars) => !vars ? s : s.replace(/\{(\w+)\}/g, (m, k) => vars[k] === undefined ? m : String(vars[k])), trIn: (_l, s, vars) => !vars ? s : s.replace(/\{(\w+)\}/g, (m, k) => vars[k] === undefined ? m : String(vars[k])) };
          throw new Error(`Unexpected import: ${id}`);
      }
    },
  });
  return module.exports.translateTexts;
}

function baseSettings(provider) {
  return {
    provider,
    sourceLang: 'en',
    targetLang: 'zh-CN',
    requestTimeoutMs: 1000,
    autoFallbackDeepSeek: false,
    autoFreeOrder: ['google', 'google2', 'microsoft'],
    autoPaidOrder: ['deepseek', 'siliconflow', 'openrouter', 'openai'],
  };
}

let count = 0;
function check(name, fn) {
  fn();
  count += 1;
  console.log(`  ok ${count}. ${name}`);
}
async function checkAsync(name, fn) {
  await fn();
  count += 1;
  console.log(`  ok ${count}. ${name}`);
}

await checkAsync('A 引擎 429 冷却后，下一批直接跳过 A 命中 B，不再等冷却', async () => {
  requestGate.resetProviderGate();
  let googleCalls = 0;
  let google2Calls = 0;
  const translateTexts = loadTranslateIndex({
    settings: baseSettings('auto'),
    providers: {
      google: async () => {
        googleCalls += 1;
        await requestGate.withProviderGate('google', async () => ({
          status: 429,
          headers: { get: () => '2' },
        }));
        const error = new Error('429');
        error.status = 429;
        throw error;
      },
      google2: async (texts) => {
        google2Calls += 1;
        return texts.map((text) => `B:${text}`);
      },
      microsoft: async (texts) => texts,
    },
  });

  const first = await translateTexts(['hello']);
  assert.equal(first.provider, 'google2');
  assert.ok(requestGate.isProviderCoolingDown('google'), 'A 应处于冷却');

  const startedAt = Date.now();
  const second = await translateTexts(['world']);
  const elapsed = Date.now() - startedAt;
  assert.equal(second.provider, 'google2');
  assert.equal(second.texts[0], 'B:world');
  assert.equal(googleCalls, 1, '冷却期间不得再次请求 A');
  assert.equal(google2Calls, 2);
  assert.ok(elapsed < 700, `第二批不应等待 A 的冷却（实际 ${elapsed}ms）`);
});

await checkAsync('全部候选都在冷却时等待最早恢复的引擎而不是直接失败', async () => {
  requestGate.resetProviderGate();
  let googleCalls = 0;
  const translateTexts = loadTranslateIndex({
    settings: baseSettings('google'),
    providers: {
      google: async (texts) => {
        googleCalls += 1;
        if (googleCalls === 1) {
          await requestGate.withProviderGate('google', async () => ({
            status: 429,
            headers: { get: () => '0.3' },
          }));
          const error = new Error('429');
          error.status = 429;
          throw error;
        }
        return texts.map((text) => `G:${text}`);
      },
      google2: async (texts) => texts,
      microsoft: async (texts) => texts,
    },
  });

  await assert.rejects(translateTexts(['a']), /429/);
  const startedAt = Date.now();
  const result = await translateTexts(['b']);
  const elapsed = Date.now() - startedAt;
  assert.equal(result.provider, 'google');
  assert.equal(result.texts[0], 'G:b');
  assert.equal(googleCalls, 2);
  assert.ok(elapsed >= 200, `应等待冷却结束（实际 ${elapsed}ms）`);
});

await checkAsync('P2-1 停止后中断等待冷却与未发出的批次', async () => {
  requestGate.resetProviderGate();
  let providerCalls = 0;
  const translateTexts = loadTranslateIndex({
    settings: baseSettings('google'),
    providers: {
      google: async (texts) => {
        providerCalls += 1;
        return texts;
      },
      google2: async (texts) => texts,
      microsoft: async (texts) => texts,
    },
  });
  await requestGate.withProviderGate('google', async () => ({
    status: 429,
    headers: { get: () => '2' },
  }));
  let stopped = false;
  setTimeout(() => {
    stopped = true;
  }, 60);
  const startedAt = Date.now();
  await assert.rejects(
    translateTexts(['a'], { shouldStop: () => stopped }),
    (error) => error?.name === 'AbortError'
  );
  const elapsed = Date.now() - startedAt;
  assert.ok(elapsed < 600, `shouldStop should interrupt the cooldown wait (got ${elapsed}ms)`);
  assert.equal(providerCalls, 0, 'aborted call must not reach a provider');
  requestGate.resetProviderGate();
});

check('requestGate 暴露只读冷却查询并按时间点判断', () => {
  requestGate.resetProviderGate();
  assert.equal(requestGate.isProviderCoolingDown('microsoft'), false);
  assert.equal(requestGate.providerCooldownRemainingMs('microsoft'), 0);
});

console.log(`translate-cooldown-skip: ${count} checks passed`);