import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { register } from 'node:module';
import vm from 'node:vm';
import ts from 'typescript';

register('./ts-resolve.mjs', import.meta.url);

const { findCueIndexAt } = await import('../src/core/cueIndex.ts');
const batching = await import('../src/core/translate/batching.ts');
const config = await import('../src/core/translate/config.ts');
const windowModule = await import('../src/core/translate/window.ts');
const subtitle = await import('../src/core/subtitleExport.ts');

const sessionSource = readFileSync(
  new URL('../src/core/translate/session.ts', import.meta.url),
  'utf8'
);
const compiledSession = ts.transpileModule(sessionSource, {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2022,
    esModuleInterop: true,
  },
}).outputText;

function loadSessionFactory({ settings, translateTexts }) {
  const module = { exports: {} };
  vm.runInNewContext(compiledSession, {
    module,
    exports: module.exports,
    console,
    setTimeout,
    clearTimeout,
    queueMicrotask,
    require(id) {
      switch (id) {
        case '../cueIndex':
          return { findCueIndexAt };
        case '../store':
          return { getSettings: () => settings };
        case '../types':
          return {};
        case '../storage':
return {
            loadCachedEntry: async () => null,
            saveCached: async () => {},
            loadCachedEntriesMany: async (keys) => keys.map(() => null),
            saveCachedMany: async () => {},
          };
        case './autoOrder':
          return {
            autoCacheProviders: () => ['auto', 'system', 'microsoft', 'google2'],
            buildProviderChain: (settings) => [settings.provider],
          };
        case './batching':
          return batching;
        case './cacheKey':
          return { cueCacheKeyForProvider: () => 'cue-cache-key' };
        case './cacheSelection':
          return { pickBestCueCache: () => null };
        case './config':
          return config;
        case './index':
          return { translateTexts };
        case './window':
          return windowModule;
        default:
          throw new Error(`Unexpected import: ${id}`);
      }
    },
  });
  return module.exports.createSubtitleSession;
}

const cues = Array.from({ length: 70 }, (_, index) => ({
  start: index,
  end: index + 1,
  text: `line${index}`,
}));
const requested = [];
const createSession = loadSessionFactory({
  settings: {
    provider: 'microsoft',
    sourceLang: 'en',
    targetLang: 'zh-CN',
    requestTimeoutMs: 20000,
    openaiProfiles: [],
  },
  translateTexts: async (texts) => {
    requested.push(...texts);
    return { texts: texts.map((text) => `译:${text}`), provider: 'microsoft' };
  },
});

const session = createSession({
  videoId: 'video',
  cues,
  trackKey: 'en:manual',
  initialAnchorTime: 0,
  durationSeconds: 70,
});
session.start();
await session.translateAll();
const progress = session.getProgress();
assert.equal(progress.translated, 70, 'translateAll must fill every cue, not only the window');
assert.ok(progress.cues.every((cue) => cue.translation.startsWith('译:')), 'all cues need译文');
assert.ok(
  progress.cues.filter((cue) => cue.translation).length === 70,
  'export snapshot should contain every translation'
);
assert.equal(
  subtitle.countExportableCues(
    [...cues.map((cue, i) => ({ ...cue, translation: `译:${cue.text}` })), { start: 71, end: 72, text: '', translation: '' }],
    'bilingual'
  ).missingTranslation,
  0,
  'empty original cues must not be reported as missing translations'
);
await session.stop();
console.log('  ok F-03: translateAll fills the whole video and export counts stay honest');