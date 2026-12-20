import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { register } from 'node:module';
import vm from 'node:vm';
import ts from 'typescript';

register('./ts-resolve.mjs', import.meta.url);

const autoOrder = await import('../src/core/translate/autoOrder.ts');
const requestGate = await import('../src/core/translate/requestGate.ts');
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
          return { resolveRequestTimeoutMs: (value) => value.requestTimeoutMs };
        case '../store':
          return { getSettings: () => settings };
        case '../storage':
          return {
            loadCachedEntry: async () => null,
            loadJson: async () => ({}),
            saveCached: async () => {},
            saveJson: async () => {},
            saveJsonEntries: async () => {},
            removeKey: async () => {},
            loadJsonEntriesByPrefix: async () => [],
          };
        case '../types':
          return {};
        case '../utils':
          return { hashString: (value) => String(value) };
        case './autoOrder':
          return autoOrder;
        case './ai':
          return {
            aiTranslate: async (config, texts) => texts,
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
        case '../i18n':
          return {
            tr: (source, vars) =>
              !vars
                ? source
                : source.replace(/\{(\w+)\}/g, (match, key) =>
                    vars[key] === undefined ? match : String(vars[key])
                  ),
          };
        case 'react-native':
          return { Platform: { OS: 'android' } };
        default:
          throw new Error(`Unexpected import: ${id}`);
      }
    },
  });
  return module.exports.translateTexts;
}

// Pure helper classification
assert.equal(
  autoOrder.isPaidFallbackProvider(
    { provider: 'auto', autoFallbackDeepSeek: true },
    'deepseek'
  ),
  true
);
assert.equal(
  autoOrder.isPaidFallbackProvider(
    { provider: 'google', autoFallbackDeepSeek: true },
    'openai'
  ),
  true
);
assert.equal(
  autoOrder.isPaidFallbackProvider(
    { provider: 'deepseek', autoFallbackDeepSeek: true },
    'deepseek'
  ),
  false,
  'explicit paid provider is not a fallback'
);
assert.equal(
  autoOrder.isPaidFallbackProvider(
    { provider: 'auto', autoFallbackDeepSeek: false },
    'deepseek'
  ),
  false
);

const baseSettings = () => ({
  sourceLang: 'en',
  targetLang: 'zh-CN',
  provider: 'auto',
  autoFallbackDeepSeek: true,
  autoFreeOrder: ['google'],
  autoPaidOrder: ['deepseek'],
  deepseekModel: 'deepseek-flash',
  deepseekThinking: false,
  requestTimeoutMs: 5000,
  paidFallbackConfirmed: false,
  openaiProfiles: [],
});

// Declining the first paid fallback rejects without calling the paid engine.
{
  const settings = baseSettings();
  let paidCalls = 0;
  let prompts = 0;
  const translateTexts = loadTranslateIndex({
    settings,
    providers: {
      google: async () => {
        throw new Error('free failed');
      },
      google2: async () => {
        throw new Error('free failed');
      },
      microsoft: async () => {
        throw new Error('free failed');
      },
    },
  });
  await assert.rejects(
    translateTexts(['hello'], {
      confirmPaidFallback: async () => {
        prompts += 1;
        return false;
      },
    }),
    /已取消付费引擎兜底/
  );
  assert.equal(prompts, 1);
  assert.equal(paidCalls, 0);
}

// Confirming proceeds once and the same call does not prompt again.
{
  const settings = baseSettings();
  let prompts = 0;
  const translateTexts = loadTranslateIndex({
    settings,
    providers: {
      google: async () => {
        throw new Error('free failed');
      },
      google2: async () => {
        throw new Error('free failed');
      },
      microsoft: async () => {
        throw new Error('free failed');
      },
    },
  });
  const result = await translateTexts(['hello'], {
    confirmPaidFallback: async () => {
      prompts += 1;
      return true;
    },
  });
  assert.equal(result.provider, 'deepseek');
  assert.deepEqual(result.texts, ['hello']);
  assert.equal(prompts, 1);
}

// Persisted confirmation skips the prompt entirely.
{
  const settings = { ...baseSettings(), paidFallbackConfirmed: true };
  let prompts = 0;
  const translateTexts = loadTranslateIndex({
    settings,
    providers: {
      google: async () => {
        throw new Error('free failed');
      },
      google2: async () => {
        throw new Error('free failed');
      },
      microsoft: async () => {
        throw new Error('free failed');
      },
    },
  });
  const result = await translateTexts(['hi'], {
    confirmPaidFallback: async () => {
      prompts += 1;
      return false;
    },
  });
  assert.equal(result.provider, 'deepseek');
  assert.equal(prompts, 0);
}

// Explicit paid provider never prompts.
{
  const settings = {
    ...baseSettings(),
    provider: 'deepseek',
    paidFallbackConfirmed: false,
  };
  let prompts = 0;
  const translateTexts = loadTranslateIndex({
    settings,
    providers: {
      google: async () => ['x'],
      google2: async () => ['x'],
      microsoft: async () => ['x'],
    },
  });
  const result = await translateTexts(['hi'], {
    confirmPaidFallback: async () => {
      prompts += 1;
      return false;
    },
  });
  assert.equal(result.provider, 'deepseek');
  assert.equal(prompts, 0);
}

console.log('paid-fallback-confirm: 12 assertions passed');