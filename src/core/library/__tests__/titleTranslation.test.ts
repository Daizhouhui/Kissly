import { createManualClock } from '../../foundation/clock';
import { createMemoryKeyValueStore } from '../../foundation/kv';
import { createLogger } from '../../foundation/log';
import { AppError, err, ok, type Result } from '../../foundation/result';
import {
  createTitleTranslationService,
  hashString,
  TITLE_CACHE_ENTRY_PREFIX,
  TITLE_CACHE_LIMIT,
  TITLE_CACHE_SAVE_DELAY_MS,
  titleCacheKey,
  titleScopeOf,
  type TitleTranslationSettings,
  type TitleTranslator,
} from '../index';

const baseSettings: TitleTranslationSettings = {
  translateTitles: true,
  titleTranslationMode: 'bilingual',
  provider: 'deepseek',
  sourceLang: 'en',
  targetLang: 'zh-CN',
  deepseekModel: 'deepseek-chat',
  deepseekThinking: false,
  siliconflowModel: 'Qwen/Qwen2.5-7B-Instruct',
  openrouterModel: 'openai/gpt-4o-mini',
  openaiProfiles: [
    { id: 'p1', name: 'Default', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini' },
  ],
  openaiProfileId: 'p1',
  autoFreeOrder: ['deepseek'],
  autoPaidOrder: ['openai'],
};

function makeTranslator(
  impl?: (
    texts: string[],
    options: { sourceLang: string; targetLang: string },
  ) => Promise<Result<string[]>>,
) {
  const calls: Array<{ texts: string[]; sourceLang: string; targetLang: string }> = [];
  const translator: TitleTranslator = {
    async translate(texts, options) {
      calls.push({
        texts: [...texts],
        sourceLang: options.sourceLang,
        targetLang: options.targetLang,
      });
      if (impl) return impl(texts, options);
      return ok(texts.map((text) => `译:${text}`));
    },
  };
  return { translator, calls };
}

describe('library/titleTranslation helpers', () => {
  it('hashes deterministically and distinguishes inputs', () => {
    expect(hashString('hello')).toBe(hashString('hello'));
    expect(hashString('hello')).not.toBe(hashString('hello!'));
    expect(hashString('')).toBe(hashString(''));
    expect(hashString('a'.repeat(500))).not.toBe(hashString('a'.repeat(499)));
  });

  it('derives a scope from every translation-relevant setting', () => {
    const base = titleScopeOf(baseSettings);
    expect(base).toBe(titleScopeOf({ ...baseSettings }));
    expect(titleScopeOf({ ...baseSettings, targetLang: 'ja' })).not.toBe(base);
    expect(titleScopeOf({ ...baseSettings, provider: 'openai' })).not.toBe(base);
    expect(titleScopeOf({ ...baseSettings, deepseekThinking: true })).not.toBe(base);
    expect(titleScopeOf({ ...baseSettings, autoFreeOrder: ['openai'] })).not.toBe(base);
    expect(
      titleScopeOf({
        ...baseSettings,
        openaiProfiles: [
          { id: 'p1', name: 'Default', baseUrl: 'https://proxy.example/v1', model: 'gpt-4o-mini' },
        ],
      }),
    ).not.toBe(base);
    expect(
      titleScopeOf({
        ...baseSettings,
        openaiProfiles: [
          { id: 'p1', name: 'Default', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4.1' },
        ],
      }),
    ).not.toBe(base);
    const fallbackProfile = titleScopeOf({
      ...baseSettings,
      openaiProfileId: 'missing',
      openaiProfiles: [{ id: 'p2', name: 'Other', baseUrl: 'https://other/v1', model: 'm' }],
    });
    expect(fallbackProfile).toContain('https://other/v1');
    expect(titleScopeOf({ ...baseSettings, openaiProfiles: undefined })).toContain(
      'https://api.openai.com/v1',
    );
  });

  it('builds cache keys from scope, target language and text hash', () => {
    expect(titleCacheKey('abc', 'zh-CN', 'scope')).toBe('scope|zh-CN|abc');
  });

  it('exposes the legacy cache constants', () => {
    expect(TITLE_CACHE_LIMIT).toBe(3000);
    expect(TITLE_CACHE_SAVE_DELAY_MS).toBe(1500);
    expect(TITLE_CACHE_ENTRY_PREFIX).toBe('title-cache:');
  });
});

describe('library/TitleTranslationService', () => {
  it('returns input untouched when translation is disabled', async () => {
    const { translator, calls } = makeTranslator();
    const service = createTitleTranslationService({
      kv: createMemoryKeyValueStore(),
      translator,
      clock: createManualClock(),
    });
    const texts = ['One', 'Two'];
    const result = await service.translateTitles(texts, {
      ...baseSettings,
      translateTitles: false,
    });
    expect(result).toEqual({ ok: true, value: ['One', 'Two'] });
    if (result.ok) expect(result.value).not.toBe(texts);
    expect(calls).toHaveLength(0);
    const noneMode = await service.translateTitles(texts, {
      ...baseSettings,
      titleTranslationMode: 'none',
    });
    expect(noneMode).toEqual({ ok: true, value: ['One', 'Two'] });
    expect(calls).toHaveLength(0);
  });

  it('translates, caches in memory and persists after the debounce delay', async () => {
    const kv = createMemoryKeyValueStore();
    const clock = createManualClock(1000);
    const { translator, calls } = makeTranslator();
    const service = createTitleTranslationService({ kv, translator, clock });

    const first = await service.translateTitles(['Hello', 'World'], baseSettings);
    expect(first).toEqual({ ok: true, value: ['译:Hello', '译:World'] });
    expect(calls).toHaveLength(1);
    expect(calls[0]).toEqual({
      texts: ['Hello', 'World'],
      sourceLang: 'en',
      targetLang: 'zh-CN',
    });
    expect(service.getCacheSize()).toBe(2);
    expect(Object.keys(kv.snapshot())).toEqual([]);

    clock.advance(TITLE_CACHE_SAVE_DELAY_MS - 1);
    expect(Object.keys(kv.snapshot())).toEqual([]);
    clock.advance(1);
    await Promise.resolve();
    await Promise.resolve();
    const stored = kv.snapshot();
    const scope = titleScopeOf(baseSettings);
    const key = `${TITLE_CACHE_ENTRY_PREFIX}${titleCacheKey(hashString('Hello'), 'zh-CN', scope)}`;
    expect(stored[key]).toBe('译:Hello');

    const second = await service.translateTitles(['Hello'], baseSettings);
    expect(second).toEqual({ ok: true, value: ['译:Hello'] });
    expect(calls).toHaveLength(1);
  });

  it('reuses persisted cache entries across service instances', async () => {
    const kv = createMemoryKeyValueStore();
    const clock = createManualClock(1000);
    const first = makeTranslator();
    const serviceA = createTitleTranslationService({ kv, translator: first.translator, clock });
    await serviceA.translateTitles(['Persisted'], baseSettings);
    expect((await serviceA.flush()).ok).toBe(true);

    const second = makeTranslator();
    const serviceB = createTitleTranslationService({ kv, translator: second.translator, clock });
    const result = await serviceB.translateTitles(['Persisted'], baseSettings);
    expect(result).toEqual({ ok: true, value: ['译:Persisted'] });
    expect(second.calls).toHaveLength(0);
  });

  it('misses cache when the scope changes', async () => {
    const kv = createMemoryKeyValueStore();
    const clock = createManualClock(1000);
    const { translator, calls } = makeTranslator();
    const service = createTitleTranslationService({ kv, translator, clock });
    await service.translateTitles(['Hello'], baseSettings);
    await service.flush();
    const other = await service.translateTitles(['Hello'], { ...baseSettings, targetLang: 'ja' });
    expect(other).toEqual({ ok: true, value: ['译:Hello'] });
    expect(calls).toHaveLength(2);
    expect(calls[1].targetLang).toBe('ja');
  });

  it('dedupes duplicate texts inside one call and across concurrent calls', async () => {
    const kv = createMemoryKeyValueStore();
    const clock = createManualClock(1000);
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const { translator, calls } = makeTranslator(async (texts) => {
      await gate;
      return ok(texts.map((text) => `译:${text}`));
    });
    const service = createTitleTranslationService({ kv, translator, clock });

    const pendingA = service.translateTitles(['Same', 'Same', 'Other'], baseSettings);
    const pendingB = service.translateTitles(['Same'], baseSettings);
    await Promise.resolve();
    release();
    const [a, b] = await Promise.all([pendingA, pendingB]);
    expect(a).toEqual({ ok: true, value: ['译:Same', '译:Same', '译:Other'] });
    expect(b).toEqual({ ok: true, value: ['译:Same'] });
    expect(calls).toHaveLength(1);
    expect(calls[0].texts).toEqual(['Same', 'Other']);
  });

  it('propagates translator errors and clears in-flight state for retries', async () => {
    const kv = createMemoryKeyValueStore();
    const clock = createManualClock(1000);
    let shouldFail = true;
    const { translator, calls } = makeTranslator(async (texts) => {
      if (shouldFail) return err(AppError.network('upstream down'));
      return ok(texts.map((text) => `译:${text}`));
    });
    const service = createTitleTranslationService({ kv, translator, clock });
    const failed = await service.translateTitles(['Retry me'], baseSettings);
    expect(failed.ok).toBe(false);
    if (!failed.ok) expect(failed.error.kind).toBe('network');
    expect(service.getCacheSize()).toBe(0);

    shouldFail = false;
    const retried = await service.translateTitles(['Retry me'], baseSettings);
    expect(retried).toEqual({ ok: true, value: ['译:Retry me'] });
    expect(calls).toHaveLength(2);
  });

  it('logs a warning with error code and kind when the translator fails', async () => {
    const entries: Array<{ message: string; data?: Record<string, unknown> }> = [];
    const logger = createLogger({
      scope: 'title-test',
      minLevel: 'debug',
      sink: (entry) => entries.push(entry),
    });
    const failing = makeTranslator(async () =>
      err(AppError.network('upstream down', { code: 'UPSTREAM_DOWN' })),
    );
    const service = createTitleTranslationService({
      kv: createMemoryKeyValueStore(),
      translator: failing.translator,
      clock: createManualClock(),
      logger,
    });
    const result = await service.translateTitles(['Hello'], baseSettings);
    expect(result.ok).toBe(false);
    expect(
      entries.some(
        (entry) =>
          entry.message === 'title translation batch failed' &&
          entry.data?.code === 'UPSTREAM_DOWN' &&
          entry.data?.kind === 'network',
      ),
    ).toBe(true);
  });

  it('falls back to the original text when the translator returns fewer entries', async () => {
    const { translator } = makeTranslator(async () => ok(['only-one']));
    const service = createTitleTranslationService({
      kv: createMemoryKeyValueStore(),
      translator,
      clock: createManualClock(),
    });
    const result = await service.translateTitles(['First', 'Second'], baseSettings);
    expect(result).toEqual({ ok: true, value: ['only-one', 'Second'] });
  });

  it('trims the oldest cache entries past the limit and deletes them on flush', async () => {
    const kv = createMemoryKeyValueStore();
    const clock = createManualClock(1000);
    const { translator } = makeTranslator();
    const service = createTitleTranslationService({ kv, translator, clock, cacheLimit: 2 });
    await service.translateTitles(['A'], baseSettings);
    await service.translateTitles(['B'], baseSettings);
    await service.translateTitles(['C'], baseSettings);
    expect(service.getCacheSize()).toBe(2);
    expect((await service.flush()).ok).toBe(true);
    const keys = Object.keys(kv.snapshot());
    expect(keys).toHaveLength(2);
    const scope = titleScopeOf(baseSettings);
    const keyA = `${TITLE_CACHE_ENTRY_PREFIX}${titleCacheKey(hashString('A'), 'zh-CN', scope)}`;
    const keyC = `${TITLE_CACHE_ENTRY_PREFIX}${titleCacheKey(hashString('C'), 'zh-CN', scope)}`;
    expect(keys).not.toContain(keyA);
    expect(keys).toContain(keyC);
  });

  it('flush persists immediately and is a no-op when nothing is dirty', async () => {
    const kv = createMemoryKeyValueStore();
    const clock = createManualClock(1000);
    const { translator } = makeTranslator();
    const service = createTitleTranslationService({ kv, translator, clock });
    expect(await service.flush()).toEqual({ ok: true, value: undefined });
    await service.translateTitles(['Flush me'], baseSettings);
    expect(clock.pending()).toBe(1);
    const flushed = await service.flush();
    expect(flushed.ok).toBe(true);
    expect(clock.pending()).toBe(0);
    expect(Object.keys(kv.snapshot())).toHaveLength(1);
    expect(await service.flush()).toEqual({ ok: true, value: undefined });
  });

  it('resetMemory drops memory state and reloads from storage on next use', async () => {
    const kv = createMemoryKeyValueStore();
    const clock = createManualClock(1000);
    const { translator, calls } = makeTranslator();
    const service = createTitleTranslationService({ kv, translator, clock });
    await service.translateTitles(['Reset me'], baseSettings);
    await service.flush();
    service.resetMemory();
    expect(service.getCacheSize()).toBe(0);
    const again = await service.translateTitles(['Reset me'], baseSettings);
    expect(again).toEqual({ ok: true, value: ['译:Reset me'] });
    expect(calls).toHaveLength(1);
    expect(service.getCacheSize()).toBe(1);
  });

  it('resetMemory cancels pending saves and in-flight loads', async () => {
    const kv = createMemoryKeyValueStore();
    const clock = createManualClock(1000);
    const { translator } = makeTranslator();
    const service = createTitleTranslationService({ kv, translator, clock });
    await service.translateTitles(['Pending'], baseSettings);
    expect(clock.pending()).toBe(1);
    service.resetMemory();
    expect(clock.pending()).toBe(0);
    clock.advance(TITLE_CACHE_SAVE_DELAY_MS * 2);
    expect(Object.keys(kv.snapshot())).toEqual([]);
  });

  it('survives cache load failures and reports save failures', async () => {
    const kv = createMemoryKeyValueStore();
    const clock = createManualClock(1000);
    const logger = createLogger({ sink: () => undefined });
    const originalKeys = kv.keys.bind(kv);
    kv.keys = async () => {
      throw new Error('keys failed');
    };
    const { translator } = makeTranslator();
    const service = createTitleTranslationService({ kv, translator, clock, logger });
    const result = await service.translateTitles(['Load fails'], baseSettings);
    expect(result).toEqual({ ok: true, value: ['译:Load fails'] });
    kv.keys = originalKeys;

    kv.failWrites(new Error('disk full'));
    const flushed = await service.flush();
    expect(flushed.ok).toBe(false);
    if (!flushed.ok) expect(flushed.error.kind).toBe('storage');
  });

  it('ignores non-string cache entries and tolerates a failing background save', async () => {
    const kv = createMemoryKeyValueStore({
      [`${TITLE_CACHE_ENTRY_PREFIX}bad`]: 42,
    });
    const clock = createManualClock(1000);
    const { translator } = makeTranslator();
    const service = createTitleTranslationService({ kv, translator, clock });
    const result = await service.translateTitles(['Hello'], baseSettings);
    expect(result).toEqual({ ok: true, value: ['译:Hello'] });
    expect(service.getCacheSize()).toBe(1);

    kv.failWrites(new Error('disk full'));
    clock.advance(TITLE_CACHE_SAVE_DELAY_MS);
    await Promise.resolve();
    await Promise.resolve();
    expect(service.getCacheSize()).toBe(1);
  });

  it('shares a single load across concurrent first calls', async () => {
    const kv = createMemoryKeyValueStore();
    const clock = createManualClock(1000);
    const { translator, calls } = makeTranslator();
    const service = createTitleTranslationService({ kv, translator, clock });
    const [a, b] = await Promise.all([
      service.translateTitles(['One'], baseSettings),
      service.translateTitles(['Two'], baseSettings),
    ]);
    expect(a).toEqual({ ok: true, value: ['译:One'] });
    expect(b).toEqual({ ok: true, value: ['译:Two'] });
    expect(calls).toHaveLength(2);
  });
});
