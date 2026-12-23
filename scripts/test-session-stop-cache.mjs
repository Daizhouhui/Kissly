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
const cacheSelection = await import('../src/core/translate/cacheSelection.ts');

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

function loadSessionFactory({
  translateTexts,
  saveCached,
  loadCachedEntry = async () => null,
  settings: settingsOverride,
  cacheKeyForProvider = () => 'cue-cache-key',
}) {
  const settings = settingsOverride ?? {
    provider: 'microsoft',
    sourceLang: 'en',
    targetLang: 'zh-CN',
    requestTimeoutMs: 20000,
    openaiProfiles: [],
    autoFallbackDeepSeek: false,
    autoPaidOrder: ['deepseek', 'siliconflow', 'openrouter', 'openai'],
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
return {
            loadCachedEntry,
            saveCached,
            loadCachedEntriesMany: async (keys, ttlMs) => Promise.all(keys.map((k) => loadCachedEntry(k, ttlMs))),
            saveCachedMany: async (keys, payload) => { for (const k of keys) await saveCached(k, payload); },
          };
        case './autoOrder':
          return {
            autoCacheProviders: () => ['auto', 'system', 'microsoft', 'google', 'deepseek'],
            buildProviderChain: (value) => {
              if (value.provider === 'auto') return ['google', 'microsoft'];
              if (value.provider === 'google' && value.autoFallbackDeepSeek) {
                return ['google', ...value.autoPaidOrder];
              }
              return [value.provider];
            },
          };
        case './batching':
          return batching;
        case './cacheKey':
          return { cueCacheKeyForProvider: cacheKeyForProvider };
        case './cacheSelection':
          return cacheSelection;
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

await checkAsync('P2-1 停止后中断重试等待并不再发第二次请求', async () => {
  let calls = 0;
  const createSession = loadSessionFactory({
    saveCached: async () => {},
    translateTexts: async () => {
      calls += 1;
      const error = new Error('500');
      error.status = 500;
      throw error;
    },
  });
  const session = createSession({
    videoId: 'video-retry-cancel',
    cues,
    trackKey: 'en:manual',
    from: 'en',
    initialAnchorTime: 0,
    durationSeconds: 10,
  });
  session.start();
  await waitFor(() => calls >= 1);
  await sleep(50);
  const callsAtStop = calls;
  const startedAt = Date.now();
  await session.stop();
  const elapsed = Date.now() - startedAt;
  assert.ok(elapsed < 600, `stop() 应中断重试等待（实际 ${elapsed}ms）`);
  await sleep(80);
  assert.equal(calls, callsAtStop, '停止后不得再发重试请求');
});

await checkAsync('P1-2 手动免费引擎兜底付费后重建 session 可命中缓存且不再付费', async () => {
  const store = new Map();
  const settings = {
    provider: 'google',
    sourceLang: 'en',
    targetLang: 'zh-CN',
    requestTimeoutMs: 20000,
    openaiProfiles: [],
    autoFallbackDeepSeek: true,
    autoPaidOrder: ['deepseek', 'siliconflow', 'openrouter', 'openai'],
  };
  const cacheKeyForProvider = (_videoId, trackKey, from, to, _settings, provider) =>
    `cache:${provider}:${trackKey}:${from}:${to}`;
  let calls = 0;
  let savedDone = false;
  const createSession = loadSessionFactory({
    settings,
    cacheKeyForProvider,
    loadCachedEntry: async (key) => {
      const payload = store.get(key);
      return payload ? { at: Date.now(), value: payload } : null;
    },
    saveCached: async (key, payload) => {
      store.set(key, payload);
      savedDone = true;
    },
    translateTexts: async (texts) => {
      calls += 1;
      return { texts: texts.map((text) => `付费译:${text}`), provider: 'deepseek' };
    },
  });
  const first = createSession({
    videoId: 'video-fallback',
    cues,
    trackKey: 'en:manual',
    from: 'en',
    initialAnchorTime: 0,
    durationSeconds: 10,
  });
  first.start();
  await waitFor(() => savedDone);
  await first.stop();
  assert.equal(calls, 1);

  let reopenedCalls = 0;
  const progress = [];
  const reopened = loadSessionFactory({
    settings,
    cacheKeyForProvider,
    loadCachedEntry: async (key) => {
      const payload = store.get(key);
      return payload ? { at: Date.now(), value: payload } : null;
    },
    saveCached: async () => {},
    translateTexts: async (texts) => {
      reopenedCalls += 1;
      return { texts, provider: 'google' };
    },
  })({
    videoId: 'video-fallback',
    cues,
    trackKey: 'en:manual',
    from: 'en',
    initialAnchorTime: 0,
    durationSeconds: 10,
    onProgress: (value) => progress.push(value),
  });
  reopened.start();
  await waitFor(() => progress.length > 0);
  await sleep(80);
  await reopened.stop();
  assert.equal(reopenedCalls, 0, '重开同一视频不得再次请求付费引擎');
  assert.equal(
    progress[progress.length - 1].cues[0].translation,
    '付费译:line0'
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