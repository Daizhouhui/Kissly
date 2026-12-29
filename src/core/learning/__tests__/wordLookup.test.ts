import { createManualClock } from '../../foundation/clock';
import type { HttpClient, HttpResponse } from '../../foundation/http';
import { createMemoryKeyValueStore, type KeyValueStore } from '../../foundation/kv';
import { createLogBuffer, createLogger } from '../../foundation/log';
import { AppError, err, ok } from '../../foundation/result';
import {
  WORD_CACHE_TTL_MS,
  cleanMeaning,
  createWordLookup,
  isEnglishWordToken,
  parseDictionaryPhonetics,
  wordCacheKey,
  type DictionaryProvider,
  type WordTranslatePort,
} from '../wordLookup';

function flush(): Promise<void> {
  return new Promise((resolve) => setImmediate(resolve));
}

function jsonResponse(body: unknown, status = 200): HttpResponse {
  return {
    status,
    headers: {},
    text: typeof body === 'string' ? body : JSON.stringify(body),
    url: 'https://api.dictionaryapi.dev/',
  };
}

function setup(
  options: {
    translate?: WordTranslatePort;
    httpHandler?: (url: string) => HttpResponse | Promise<HttpResponse>;
    kv?: KeyValueStore;
    dictionaryProvider?: DictionaryProvider;
  } = {},
) {
  const clock = createManualClock(1000);
  const kv = options.kv ?? createMemoryKeyValueStore();
  const buffer = createLogBuffer(100);
  const logger = createLogger({ scope: 'word-lookup-test', minLevel: 'debug', buffer });
  const translateCalls: Array<{ text: string; options: { to: string; contextTitle?: string } }> =
    [];
  const translate: WordTranslatePort = async (text, translateOptions) => {
    translateCalls.push({ text, options: translateOptions });
    return options.translate ? options.translate(text, translateOptions) : ok('跑步\n奔跑');
  };
  const httpCalls: string[] = [];
  const http: HttpClient = {
    async request(url) {
      httpCalls.push(url);
      if (options.httpHandler) return options.httpHandler(url);
      return jsonResponse([
        {
          phonetics: [
            { text: '/ˈrʌnɪŋ/', audio: 'https://api.dictionaryapi.dev/media/us.mp3' },
            { text: '/ˈrʌnɪŋ-uk/', audio: 'https://api.dictionaryapi.dev/media/uk.mp3' },
          ],
        },
      ]);
    },
  };
  const lookup = createWordLookup({
    kv,
    translate,
    http,
    clock,
    logger,
    dictionaryProvider: options.dictionaryProvider,
  });
  return { clock, kv, logger, buffer, translate, translateCalls, http, httpCalls, lookup };
}

describe('learning word lookup pure helpers', () => {
  it('validates English word tokens and cleans meanings', () => {
    expect(isEnglishWordToken('hello')).toBe(true);
    expect(isEnglishWordToken("don't")).toBe(true);
    expect(isEnglishWordToken('well-known')).toBe(true);
    expect(isEnglishWordToken('café')).toBe(true);
    expect(isEnglishWordToken('naïve')).toBe(true);
    expect(isEnglishWordToken('123')).toBe(false);
    expect(isEnglishWordToken('hello!')).toBe(false);
    expect(isEnglishWordToken('')).toBe(false);
    expect(isEnglishWordToken('你好')).toBe(false);
    expect(cleanMeaning(' 你好 \n 世界 ', 'hello')).toBe('你好；世界');
    expect(cleanMeaning('   ', 'hello')).toBe('');
  });

  it('parses US/UK phonetics from dictionary payloads', () => {
    expect(
      parseDictionaryPhonetics([
        {
          phonetics: [
            { text: '/həˈloʊ/', audio: 'https://x/hello-us.mp3' },
            { text: '/həˈləʊ/', audio: 'https://x/hello-uk.mp3' },
          ],
        },
      ]),
    ).toEqual({ us: '/həˈloʊ/', uk: '/həˈləʊ/' });
    expect(
      parseDictionaryPhonetics([
        { phonetics: [{ text: '/one/' }, { text: '/two/' }, { text: '' }] },
      ]),
    ).toEqual({ us: '/one/', uk: '/two/' });
    expect(parseDictionaryPhonetics(null)).toEqual({});
    expect(parseDictionaryPhonetics([{ phonetics: 'bad' }])).toEqual({});
  });

  it('keeps the legacy cache key format and TTL', () => {
    expect(wordCacheKey('Hello', 'zh-CN')).toBe('words:v1:zh-cn:hello');
    expect(wordCacheKey('Hello', '')).toBe('words:v1:zh-cn:hello');
    expect(WORD_CACHE_TTL_MS).toBe(30 * 24 * 60 * 60 * 1000);
  });
});

describe('learning word lookup service', () => {
  it('rejects invalid words before calling translation', async () => {
    const { lookup, translateCalls, httpCalls } = setup();
    const result = await lookup.lookup('123', 'sentence');
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('INVALID_WORD');
    expect(translateCalls).toHaveLength(0);
    expect(httpCalls).toHaveLength(0);
  });

  it('translates, fetches phonetics and caches the result', async () => {
    const kv = createMemoryKeyValueStore();
    const { lookup, translateCalls, httpCalls } = setup({ kv });
    const result = await lookup.lookup('Hello', 'Hello world.');
    expect(result).toEqual({
      ok: true,
      value: {
        word: 'hello',
        lemma: 'hello',
        meaning: '跑步；奔跑',
        phoneticUs: '/ˈrʌnɪŋ/',
        phoneticUk: '/ˈrʌnɪŋ-uk/',
        fromCache: false,
        phoneticAudioUs: 'https://api.dictionaryapi.dev/media/us.mp3',
        phoneticAudioUk: 'https://api.dictionaryapi.dev/media/uk.mp3',
        dataSource: 'online',
      },
    });
    expect(translateCalls).toEqual([
      { text: 'hello', options: { to: 'zh-CN', contextTitle: 'Hello world.' } },
    ]);
    expect(httpCalls).toEqual(['https://api.dictionaryapi.dev/api/v2/entries/en/hello']);
    expect(kv.snapshot()['words:v1:zh-cn:hello']).toEqual({
      at: 1000,
      value: {
        meaning: '跑步；奔跑',
        phoneticUs: '/ˈrʌnɪŋ/',
        phoneticUk: '/ˈrʌnɪŋ-uk/',
        phoneticAudioUs: 'https://api.dictionaryapi.dev/media/us.mp3',
        phoneticAudioUk: 'https://api.dictionaryapi.dev/media/uk.mp3',
      },
    });
  });

  it('shares one cache entry across inflected forms of the same lemma', async () => {
    const kv = createMemoryKeyValueStore({
      'words:v1:zh-cn:run': {
        at: 1000,
        value: {
          word: 'run',
          lemma: 'run',
          meaning: '跑步',
          phoneticUs: '/us/',
          phoneticUk: '/uk/',
        },
      },
    });
    const { lookup, translateCalls, httpCalls } = setup({ kv });
    const result = await lookup.lookup('run', 'sentence');
    expect(result).toEqual({
      ok: true,
      value: {
        word: 'run',
        lemma: 'run',
        meaning: '跑步',
        phoneticUs: '/us/',
        phoneticUk: '/uk/',
        fromCache: true,
        dataSource: 'cache',
      },
    });
    expect(translateCalls).toHaveLength(0);
    expect(httpCalls).toHaveLength(0);
  });

  it('serves cached entries without translation or network calls', async () => {
    const kv = createMemoryKeyValueStore({
      'words:v1:zh-cn:run': {
        at: 1000,
        value: {
          word: 'running',
          lemma: 'run',
          meaning: '跑步',
          phoneticUs: '/us/',
          phoneticUk: '/uk/',
        },
      },
    });
    const { lookup, translateCalls, httpCalls } = setup({ kv });
    const result = await lookup.lookup('running', 'sentence');
    expect(result).toEqual({
      ok: true,
      value: {
        word: 'running',
        lemma: 'run',
        meaning: '跑步',
        phoneticUs: '/us/',
        phoneticUk: '/uk/',
        fromCache: true,
        dataSource: 'cache',
      },
    });
    expect(translateCalls).toHaveLength(0);
    expect(httpCalls).toHaveLength(0);
  });

  it('reads legacy cache records that only carry the original fields', async () => {
    const kv = createMemoryKeyValueStore({
      'words:v1:zh-cn:hello': { at: 1000, value: { meaning: '你好' } },
    });
    const { lookup } = setup({ kv });
    const result = await lookup.lookup('hello', 'sentence');
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.meaning).toBe('你好');
      expect(result.value.fromCache).toBe(true);
      expect(result.value.tags).toBeUndefined();
      expect(result.value.senses).toBeUndefined();
    }
  });

  it('caches and replays online senses, tags and audio', async () => {
    const provider: DictionaryProvider = {
      async lookup() {
        return {
          word: 'run',
          phoneticUs: '/rʌn/',
          audioUs: 'https://x/run-us.mp3',
          tags: ['verb'],
          senses: [{ pos: 'verb', definition: '奔跑' }],
          source: 'free-dictionary-api' as const,
        };
      },
    };
    const kv = createMemoryKeyValueStore();
    const { lookup } = setup({ kv, dictionaryProvider: provider });
    const first = await lookup.lookup('run', 'sentence');
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(first.value.tags).toEqual(['verb']);
    expect(first.value.senses).toEqual([{ pos: 'verb', definition: '奔跑' }]);
    expect(first.value.phoneticAudioUs).toBe('https://x/run-us.mp3');

    const second = await lookup.lookup('run', 'sentence');
    expect(second.ok).toBe(true);
    if (second.ok) {
      expect(second.value.fromCache).toBe(true);
      expect(second.value.tags).toEqual(['verb']);
      expect(second.value.senses).toEqual([{ pos: 'verb', definition: '奔跑' }]);
    }
  });

  it('keeps valid senses from legacy caches and drops malformed entries or tags', async () => {
    const kv = createMemoryKeyValueStore({
      'words:v1:zh-cn:run': {
        at: 1000,
        value: {
          meaning: '跑步',
          tags: ['verb', 42, '  '],
          senses: [
            { pos: 'verb', definition: '奔跑', example: 'He runs fast', synonyms: ['sprint', 7] },
            null,
            { definition: 42 },
            { pos: 'noun', definition: '行程' },
          ],
        },
      },
    });
    const { lookup } = setup({ kv });
    const result = await lookup.lookup('run', 'sentence');
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.fromCache).toBe(true);
    expect(result.value.tags).toEqual(['verb']);
    expect(result.value.senses).toEqual([
      { pos: 'verb', definition: '奔跑', example: 'He runs fast', synonyms: ['sprint'] },
      { pos: 'noun', definition: '行程' },
    ]);
  });

  it('marks local-only, online-only and mixed sources consistently', async () => {
    const onlineProvider: DictionaryProvider = {
      async lookup(word) {
        return {
          word,
          phoneticUs: '/r/',
          tags: ['verb'],
          senses: [{ pos: 'verb', definition: 'x' }],
          source: 'free-dictionary-api' as const,
        };
      },
    };
    // 'run' is in the local core subset → mixed when online also answers.
    const mixed = await setup({ dictionaryProvider: onlineProvider }).lookup.lookup('run', 's');
    expect(mixed.ok).toBe(true);
    if (mixed.ok) expect(mixed.value.dataSource).toBe('mixed');

    // 'hello' is not in the local subset → online-only.
    const onlineOnly = await setup({ dictionaryProvider: onlineProvider }).lookup.lookup(
      'hello',
      's',
    );
    expect(onlineOnly.ok).toBe(true);
    if (onlineOnly.ok) expect(onlineOnly.value.dataSource).toBe('online');
  });

  it('falls back to the local gloss when translation fails offline', async () => {
    const failingTranslate = async () => err(AppError.network('down', { code: 'HTTP_500' }));
    const { lookup, translateCalls } = setup({ translate: failingTranslate });
    const result = await lookup.lookup('run', 'sentence', { includePhonetics: false });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.localHit).toBe(true);
    expect(result.value.dataSource).toBe('local');
    expect(result.value.meaning).toContain('跑');
    expect(translateCalls).toHaveLength(1);
  });

  it('degrades to the local entry when the online dictionary fails', async () => {
    const failingHttp = setup({ httpHandler: () => jsonResponse('nope', 500) });
    const result = await failingHttp.lookup.lookup('run', 'sentence');
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.localHit).toBe(true);
      expect(result.value.phoneticUs).toBeTruthy();
    }
  });

  it('ignores and deletes stale cache entries', async () => {
    const kv = createMemoryKeyValueStore({
      'words:v1:zh-cn:hello': { at: 1000, value: { meaning: '旧释义' } },
    });
    const { lookup, clock, translateCalls } = setup({
      kv,
      translate: async () => err(AppError.network('down', { code: 'HTTP_500' })),
    });
    clock.advance(WORD_CACHE_TTL_MS + 1);
    const result = await lookup.lookup('hello', 'sentence');
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('HTTP_500');
    expect(translateCalls).toHaveLength(1);
    await flush();
    expect(kv.snapshot()['words:v1:zh-cn:hello']).toBeUndefined();
  });

  it('propagates translation errors and rejects empty meanings', async () => {
    const failing = setup({
      translate: async () => err(AppError.network('down', { code: 'HTTP_500' })),
    });
    const failed = await failing.lookup.lookup('hello', 'sentence');
    expect(failed.ok).toBe(false);
    if (!failed.ok) expect(failed.error.code).toBe('HTTP_500');

    const empty = setup({ translate: async () => ok('   ') });
    const emptyResult = await empty.lookup.lookup('hello', 'sentence');
    expect(emptyResult.ok).toBe(false);
    if (!emptyResult.ok) expect(emptyResult.error.code).toBe('EMPTY_MEANING');
  });

  it('ignores online dictionary failures and supports skipping phonetics', async () => {
    const failingHttp = setup({ httpHandler: () => jsonResponse('nope', 500) });
    const result = await failingHttp.lookup.lookup('hello', 'sentence');
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.phoneticUs).toBeUndefined();
      expect(result.value.phoneticUk).toBeUndefined();
    }

    const throwingHttp = setup({
      httpHandler: () => {
        throw new Error('network down');
      },
    });
    const thrown = await throwingHttp.lookup.lookup('hello', 'sentence');
    expect(thrown.ok).toBe(true);
    expect(
      throwingHttp.buffer
        .entries()
        .some((entry) => entry.message === 'dictionary online lookup failed'),
    ).toBe(true);

    const skipped = setup();
    const skippedResult = await skipped.lookup.lookup('hello', 'sentence', {
      includePhonetics: false,
    });
    expect(skippedResult.ok).toBe(true);
    expect(skipped.httpCalls).toHaveLength(0);
  });

  it('uses the injected dictionary provider without touching http', async () => {
    const provider: DictionaryProvider = {
      lookup: jest.fn(async (word: string) => ({
        word,
        phoneticUs: '/r/',
        tags: ['verb'],
        senses: [{ pos: 'verb', definition: 'x' }],
        source: 'free-dictionary-api' as const,
      })),
    };
    const { lookup, httpCalls } = setup({ dictionaryProvider: provider });
    const result = await lookup.lookup('run', 'sentence');
    expect(result.ok).toBe(true);
    expect(httpCalls).toHaveLength(0);
    expect(provider.lookup).toHaveBeenCalledWith('run');
  });

  it('logs cache failures without failing the lookup', async () => {
    const kv = createMemoryKeyValueStore();
    kv.failWrites(new Error('disk full'));
    const { lookup, buffer } = setup({ kv });
    const result = await lookup.lookup('hello', 'sentence');
    expect(result.ok).toBe(true);
    expect(
      buffer.entries().some((entry) => entry.message === 'word lookup cache write failed'),
    ).toBe(true);

    const failingKv: KeyValueStore = {
      ...kv,
      get: async () => {
        throw new Error('read failed');
      },
    };
    const failing = setup({ kv: failingKv });
    const readResult = await failing.lookup.lookup('hello', 'sentence');
    expect(readResult.ok).toBe(true);
    expect(
      failing.buffer.entries().some((entry) => entry.message === 'word lookup cache read failed'),
    ).toBe(true);
  });

  it('supports custom target language and force refresh', async () => {
    const kv = createMemoryKeyValueStore({
      'words:v1:ja:hello': { at: 1000, value: { meaning: 'こんにちは' } },
    });
    const translateCalls: string[] = [];
    const { lookup } = setup({
      kv,
      translate: async (text) => {
        translateCalls.push(text);
        return ok('你好');
      },
    });
    const cached = await lookup.lookup('hello', 'sentence', { targetLang: 'ja' });
    expect(cached.ok).toBe(true);
    if (cached.ok) expect(cached.value.fromCache).toBe(true);
    expect(translateCalls).toHaveLength(0);

    const forced = await lookup.lookup('hello', 'sentence', { targetLang: 'ja', force: true });
    expect(forced.ok).toBe(true);
    if (forced.ok) expect(forced.value.fromCache).toBe(false);
    expect(translateCalls).toHaveLength(1);
  });
});
