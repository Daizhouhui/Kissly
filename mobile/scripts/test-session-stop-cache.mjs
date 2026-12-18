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

function loadSessionFactory({ translateTexts, saveCached }) {
  const settings = {
    provider: 'microsoft',
    sourceLang: 'en',
    targetLang: 'zh-CN',
    requestTimeoutMs: 20000,
    openaiProfiles: [],
  };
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
          return { loadCachedEntry: async () => null, saveCached };
        case './autoOrder':
          return { autoCacheProviders: () => ['auto', 'system', 'microsoft'] };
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

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitFor(predicate, timeout = 6000) {
  const startedAt = Date.now();
  while (!predicate()) {
    if (Date.now() - startedAt > timeout) throw new Error('waitFor timeout');
    await sleep(20);
  }
}

const cues = Array.from({ length: 4 }, (_, index) => ({
  start: index,
  end: index + 1,
  text: `line${index}`,
}));

let count = 0;
async function checkAsync(name, fn) {
  await fn();
  count += 1;
  console.log(`  ok ${count}. ${name}`);
}

await checkAsync('stop() 后在途结果仍写入缓存且不再 emit 进度', async () => {
  const saved = [];
  const progressCalls = [];
  let requested = false;
  const createSession = loadSessionFactory({
    saveCached: async (key, payload) => {
      saved.push({ key, payload });
    },
    translateTexts: async (texts) => {
      requested = true;
      await sleep(300);
      return { texts: texts.map((text) => `译:${text}`), provider: 'microsoft' };
    },
  });
  const session = createSession({
    videoId: 'video',
    cues,
    trackKey: 'en:manual',
    from: 'en',
    initialAnchorTime: 0,
    durationSeconds: 10,
    onProgress: (progress) => progressCalls.push(progress),
  });
  session.start();
  await waitFor(() => requested);
  await session.stop();
  const callsAtStop = progressCalls.length;
  await waitFor(() =>
    saved.some((entry) =>
      entry.payload.cues.some((cue) => cue.translation === '译:line0')
    )
  );
  await sleep(120);
  assert.equal(progressCalls.length, callsAtStop, 'stop 后不能再回调 onProgress');
  assert.ok(
    saved.every((entry) => entry.key === 'cue-cache-key'),
    '缓存写入应命中 cue-cache-key'
  );
});

await checkAsync('请求慢于 stop 的 2s 等待时，迟到结果依旧落缓存', async () => {
  const saved = [];
  let requested = false;
  const createSession = loadSessionFactory({
    saveCached: async (key, payload) => {
      saved.push({ key, payload });
    },
    translateTexts: async (texts) => {
      requested = true;
      await sleep(config.TRANSLATE_RETRY_DELAY_MS + 400);
      return { texts: texts.map((text) => `迟到:${text}`), provider: 'microsoft' };
    },
  });
  const session = createSession({
    videoId: 'video-slow',
    cues,
    trackKey: 'en:manual',
    from: 'en',
    initialAnchorTime: 0,
    durationSeconds: 10,
  });
  session.start();
  await waitFor(() => requested);
  const stopStartedAt = Date.now();
  await session.stop();
  const stopElapsed = Date.now() - stopStartedAt;
  assert.ok(
    stopElapsed < config.TRANSLATE_RETRY_DELAY_MS + 900,
    `stop() 不应无限等待（实际 ${stopElapsed}ms）`
  );
  await waitFor(
    () =>
      saved.some((entry) =>
        entry.payload.cues.some((cue) => cue.translation === '迟到:line0')
      ),
    6000
  );
});

console.log(`session-stop-cache: ${count} checks passed`);