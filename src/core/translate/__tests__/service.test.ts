import {
  AppError,
  createManualClock,
  createMemoryKeyValueStore,
  ok,
  type ManualClock,
  type Result,
} from '../../foundation';
import { cueCacheKeyForProvider } from '../cache/cacheKey';
import { createTranslationService } from '../translation';
import type {
  ConcreteProviderId,
  TranslateOptions,
  TranslationEngine,
  TranslationSettings,
} from '../types';
import {
  createFakeHttp,
  createFakeSecrets,
  createTestLogger,
  jsonResponse,
  makeCues,
  makeSettings,
  runClockUntil,
  runWithClock,
} from './helpers';

type EngineImpl = (
  texts: string[],
  opts: TranslateOptions,
) => Promise<Result<string[]>> | Result<string[]>;

function fakeEngine(
  id: ConcreteProviderId,
  impl: EngineImpl,
): TranslationEngine & { calls: string[][] } {
  const calls: string[][] = [];
  return {
    id,
    calls,
    async translate(texts, opts) {
      calls.push(texts);
      return impl(texts, opts);
    },
  };
}

function setupService(
  options: {
    settings?: Partial<TranslationSettings>;
    engines?: Partial<Record<ConcreteProviderId, TranslationEngine>>;
    kv?: ReturnType<typeof createMemoryKeyValueStore>;
  } = {},
) {
  const clock = createManualClock(1_000_000);
  const kv = options.kv ?? createMemoryKeyValueStore();
  const http = createFakeHttp(() => jsonResponse([]));
  const { secrets } = createFakeSecrets();
  const { logger, buffer } = createTestLogger();
  const settings = makeSettings(options.settings);
  const service = createTranslationService({
    http,
    kv,
    secrets,
    getSettings: () => settings,
    clock,
    logger,
    engines: options.engines,
  });
  return { service, clock, kv, http, secrets, logger, buffer, settings };
}

describe('translation service chain', () => {
  it('follows the auto free order and records a fallback notice', async () => {
    const microsoft = fakeEngine('microsoft', () => ({
      ok: false,
      error: AppError.network('down', { code: 'HTTP_500' }),
    }));
    const google = fakeEngine('google', (texts) => ok(texts.map((text) => `G:${text}`)));
    const { service } = setupService({
      settings: { provider: 'auto', autoFallbackDeepSeek: false },
      engines: { microsoft, google },
    });
    const result = await service.translateTexts(['hello']);
    expect(result).toEqual({ ok: true, value: { texts: ['G:hello'], provider: 'google' } });
    expect(microsoft.calls).toHaveLength(1);
    expect(google.calls).toHaveLength(1);
    expect(service.consumeFallbackNotice()).toMatchObject({
      from: 'microsoft',
      to: 'google',
      reason: 'failed',
    });
    expect(service.consumeFallbackNotice()).toBeNull();
  });

  it('skips a cooling engine without waiting and reports a cooling notice', async () => {
    const google = fakeEngine('google', (texts) => ok(texts));
    const google2 = fakeEngine('google2', (texts) => ok(texts.map((text) => `B:${text}`)));
    const { service, clock } = setupService({
      settings: {
        provider: 'auto',
        autoFallbackDeepSeek: false,
        autoFreeOrder: ['google', 'google2', 'microsoft'],
      },
      engines: { google, google2 },
    });
    await service.gate.withProviderGate('google', async () => ({
      status: 429,
      headers: { 'retry-after': '2' },
    }));
    expect(service.gate.isCoolingDown('google')).toBe(true);
    const result = await service.translateTexts(['world']);
    expect(result).toEqual({ ok: true, value: { texts: ['B:world'], provider: 'google2' } });
    expect(google.calls).toHaveLength(0);
    expect(google2.calls).toHaveLength(1);
    expect(service.consumeFallbackNotice(clock.now())).toMatchObject({
      from: 'google',
      to: 'google2',
      reason: 'cooling',
    });
  });

  it('waits for the earliest recovery when every candidate is cooling', async () => {
    const google = fakeEngine('google', (texts) => ok(texts.map((text) => `G:${text}`)));
    const { service, clock } = setupService({
      settings: { provider: 'google', autoFallbackDeepSeek: false },
      engines: { google },
    });
    await service.gate.withProviderGate('google', async () => ({
      status: 429,
      headers: { 'retry-after': '0.3' },
    }));
    const startedAt = clock.now();
    const result = await runWithClock(clock, service.translateTexts(['b']));
    expect(result).toEqual({ ok: true, value: { texts: ['G:b'], provider: 'google' } });
    expect(clock.now() - startedAt).toBeGreaterThanOrEqual(300);
    expect(google.calls).toHaveLength(1);
  });

  it('stops while waiting for a cooldown when shouldStop flips', async () => {
    const google = fakeEngine('google', (texts) => ok(texts));
    const { service, clock } = setupService({
      settings: { provider: 'google', autoFallbackDeepSeek: false },
      engines: { google },
    });
    await service.gate.withProviderGate('google', async () => ({
      status: 429,
      headers: { 'retry-after': '2' },
    }));
    let stopped = false;
    clock.setTimeout(() => {
      stopped = true;
    }, 60);
    const result = await runWithClock(
      clock,
      service.translateTexts(['a'], { shouldStop: () => stopped }),
    );
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.kind).toBe('cancelled');
      expect(result.error.code).toBe('ABORTED');
    }
    expect(google.calls).toHaveLength(0);
  });

  it('asks for paid fallback confirmation once and honours a decline', async () => {
    const freeFailure = () => ({
      ok: false as const,
      error: AppError.network('free failed', { code: 'HTTP_500' }),
    });
    const google = fakeEngine('google', freeFailure);
    const google2 = fakeEngine('google2', freeFailure);
    const microsoft = fakeEngine('microsoft', freeFailure);
    const deepseek = fakeEngine('deepseek', (texts) => ok(texts.map((text) => `D:${text}`)));
    const declined = setupService({
      settings: {
        provider: 'auto',
        autoFallbackDeepSeek: true,
        autoFreeOrder: ['google', 'google2', 'microsoft'],
        autoPaidOrder: ['deepseek', 'siliconflow', 'openrouter', 'openai'],
        paidFallbackConfirmed: false,
      },
      engines: { google, google2, microsoft, deepseek },
    });
    let prompts = 0;
    const declinedResult = await declined.service.translateTexts(['hello'], {
      confirmPaidFallback: async () => {
        prompts += 1;
        return false;
      },
    });
    expect(declinedResult.ok).toBe(false);
    if (!declinedResult.ok) expect(declinedResult.error.code).toBe('PAID_FALLBACK_CANCELLED');
    expect(prompts).toBe(1);
    expect(deepseek.calls).toHaveLength(0);

    const confirmed = setupService({
      settings: {
        provider: 'auto',
        autoFallbackDeepSeek: true,
        autoFreeOrder: ['google', 'google2', 'microsoft'],
        autoPaidOrder: ['deepseek', 'siliconflow', 'openrouter', 'openai'],
        paidFallbackConfirmed: false,
      },
      engines: { google, google2, microsoft, deepseek },
    });
    let confirmPrompts = 0;
    const confirmedResult = await confirmed.service.translateTexts(['hello'], {
      confirmPaidFallback: async () => {
        confirmPrompts += 1;
        return true;
      },
    });
    expect(confirmedResult).toEqual({
      ok: true,
      value: { texts: ['D:hello'], provider: 'deepseek' },
    });
    expect(confirmPrompts).toBe(1);
  });

  it('skips the prompt when paid fallback was already confirmed or explicitly chosen', async () => {
    const freeFailure = () => ({
      ok: false as const,
      error: AppError.network('free failed', { code: 'HTTP_500' }),
    });
    const google = fakeEngine('google', freeFailure);
    const google2 = fakeEngine('google2', freeFailure);
    const microsoft = fakeEngine('microsoft', freeFailure);
    const deepseek = fakeEngine('deepseek', (texts) => ok(texts.map((text) => `D:${text}`)));
    const persisted = setupService({
      settings: {
        provider: 'auto',
        autoFallbackDeepSeek: true,
        autoFreeOrder: ['google', 'google2', 'microsoft'],
        autoPaidOrder: ['deepseek', 'siliconflow', 'openrouter', 'openai'],
        paidFallbackConfirmed: true,
      },
      engines: { google, google2, microsoft, deepseek },
    });
    let prompts = 0;
    const persistedResult = await persisted.service.translateTexts(['hi'], {
      confirmPaidFallback: async () => {
        prompts += 1;
        return false;
      },
    });
    expect(persistedResult.ok).toBe(true);
    expect(prompts).toBe(0);

    const explicit = setupService({
      settings: { provider: 'deepseek', paidFallbackConfirmed: false },
      engines: { deepseek },
    });
    let explicitPrompts = 0;
    const explicitResult = await explicit.service.translateTexts(['hi'], {
      confirmPaidFallback: async () => {
        explicitPrompts += 1;
        return false;
      },
    });
    expect(explicitResult.ok).toBe(true);
    expect(explicitPrompts).toBe(0);
  });

  it('skips engines with a missing API key without marking them failed', async () => {
    const freeFailure = () => ({
      ok: false as const,
      error: AppError.network('free failed', { code: 'HTTP_500' }),
    });
    const google = fakeEngine('google', freeFailure);
    const google2 = fakeEngine('google2', freeFailure);
    const microsoft = fakeEngine('microsoft', freeFailure);
    const deepseek = fakeEngine('deepseek', () => ({
      ok: false,
      error: AppError.auth('missing', { code: 'MISSING_API_KEY' }),
    }));
    const siliconflow = fakeEngine('siliconflow', (texts) => ok(texts.map((text) => `S:${text}`)));
    const { service } = setupService({
      settings: {
        provider: 'auto',
        autoFallbackDeepSeek: true,
        autoFreeOrder: ['google', 'google2', 'microsoft'],
        autoPaidOrder: ['deepseek', 'siliconflow', 'openrouter', 'openai'],
        paidFallbackConfirmed: true,
      },
      engines: { google, google2, microsoft, deepseek, siliconflow },
    });
    const result = await service.translateTexts(['hello']);
    expect(result).toEqual({ ok: true, value: { texts: ['S:hello'], provider: 'siliconflow' } });
    expect(service.consumeFallbackNotice()).toMatchObject({
      from: 'google',
      to: 'siliconflow',
      reason: 'failed',
    });
  });

  it('returns the last error when every engine fails', async () => {
    const google = fakeEngine('google', () => ({
      ok: false,
      error: AppError.network('google down', { code: 'HTTP_500' }),
    }));
    const { service } = setupService({
      settings: { provider: 'google', autoFallbackDeepSeek: false },
      engines: { google },
    });
    const result = await service.translateTexts(['hello']);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.message).toBe('google down');
  });

  it('supports translateOne, testTranslation and display names', async () => {
    const google = fakeEngine('google', (texts) => ok(texts.map((text) => `G:${text}`)));
    const { service } = setupService({
      settings: { provider: 'google', autoFallbackDeepSeek: false, targetLang: 'zh-CN' },
      engines: { google },
    });
    expect(await service.translateOne('hello')).toEqual({ ok: true, value: 'G:hello' });
    expect(await service.testTranslation('google')).toEqual({
      ok: true,
      value: 'G:Hello, this is a subtitle translation test.',
    });
    expect(service.providerDisplayName('microsoft')).toBe('Microsoft');
    expect(service.providerDisplayName('google')).toBe('Google');
    expect(service.providerDisplayName('google2')).toBe('Google backup');
    expect(service.providerDisplayName('system')).toBe('On-device');
    expect(service.providerDisplayName('deepseek')).toBe('DeepSeek');
    expect(service.providerDisplayName('siliconflow')).toBe('SiliconFlow');
    expect(service.providerDisplayName('openrouter')).toBe('OpenRouter');
    expect(service.providerDisplayName('openai')).toBe('OpenAI compatible');
    expect(service.providerDisplayName('auto')).toBe('Auto');
  });

  it('returns the engine result for a single provider and handles unknown providers', async () => {
    const google = fakeEngine('google', (texts) => ok(texts.map((text) => `G:${text}`)));
    const { service } = setupService({
      settings: { provider: 'google', autoFallbackDeepSeek: false },
      engines: { google },
    });
    expect(await service.translateWithProvider('google', ['a'])).toEqual({
      ok: true,
      value: { texts: ['G:a'], provider: 'google' },
    });
    const unknown = await service.translateWithProvider('nonexistent' as ConcreteProviderId, ['a']);
    expect(unknown.ok).toBe(false);
    if (!unknown.ok) expect(unknown.error.code).toBe('UNKNOWN_ENGINE');
  });

  it('works end to end with a real engine and fake HTTP', async () => {
    const clock = createManualClock(1_000_000);
    const kv = createMemoryKeyValueStore();
    const http = createFakeHttp((_url, init) => {
      const batch = JSON.parse(String(init.body)) as string[];
      return jsonResponse(batch.map((text) => ({ translations: [{ text: `M:${text}` }] })));
    });
    const { secrets } = createFakeSecrets();
    const { logger } = createTestLogger();
    const settings = makeSettings({ provider: 'microsoft', autoFallbackDeepSeek: false });
    const service = createTranslationService({
      http,
      kv,
      secrets,
      getSettings: () => settings,
      clock,
      logger,
    });
    const result = await runWithClock(clock, service.translateTexts(['hello', 'world']));
    expect(result).toEqual({
      ok: true,
      value: { texts: ['M:hello', 'M:world'], provider: 'microsoft' },
    });
  });
});

describe('translation service title cache', () => {
  it('translates missing titles, caches them and dedupes concurrent requests', async () => {
    const google = fakeEngine('google', (texts) => ok(texts.map((text) => `T:${text}`)));
    const { service, clock, kv } = setupService({
      settings: { provider: 'google', autoFallbackDeepSeek: false, targetLang: 'zh-CN' },
      engines: { google },
    });
    const first = await service.translateTitles(['A', 'B']);
    expect(first).toEqual({ ok: true, value: ['T:A', 'T:B'] });
    expect(google.calls).toHaveLength(1);
    const second = await service.translateTitles(['A', 'B']);
    expect(second).toEqual({ ok: true, value: ['T:A', 'T:B'] });
    expect(google.calls).toHaveLength(1);

    const concurrent = await Promise.all([
      service.translateTitles(['C']),
      service.translateTitles(['C']),
    ]);
    expect(concurrent).toEqual([
      { ok: true, value: ['T:C'] },
      { ok: true, value: ['T:C'] },
    ]);
    expect(google.calls).toHaveLength(2);

    await service.flushTitleCacheSave();
    expect(Object.keys(kv.snapshot()).some((key) => key.startsWith('title-cache:'))).toBe(true);
    clock.advance(2000);
  });

  it('keeps the service title cache in an isolated prefix namespace', async () => {
    const google = fakeEngine('google', (texts) => ok(texts.map((text) => `T:${text}`)));
    const { service, kv, clock } = setupService({
      settings: { provider: 'google', autoFallbackDeepSeek: false, targetLang: 'zh-CN' },
      engines: { google },
    });
    await service.translateTitles(['A']);
    await service.flushTitleCacheSave();
    const keys = Object.keys(kv.snapshot());
    expect(keys.length).toBeGreaterThan(0);
    expect(keys.every((key) => key.startsWith('title-cache:svc:'))).toBe(true);
    clock.advance(2000);
  });

  it('persists titles across service instances and resets memory', async () => {
    const kv = createMemoryKeyValueStore();
    const google = fakeEngine('google', (texts) => ok(texts.map((text) => `T:${text}`)));
    const first = setupService({
      kv,
      settings: { provider: 'google', autoFallbackDeepSeek: false },
      engines: { google },
    });
    await first.service.translateTitles(['A']);
    await first.service.flushTitleCacheSave();

    const secondGoogle = fakeEngine('google', (texts) => ok(texts.map((text) => `T2:${text}`)));
    const second = setupService({
      kv,
      settings: { provider: 'google', autoFallbackDeepSeek: false },
      engines: { google: secondGoogle },
    });
    expect(await second.service.translateTitles(['A'])).toEqual({ ok: true, value: ['T:A'] });
    expect(secondGoogle.calls).toHaveLength(0);
    second.service.resetTranslationCacheMemory();
    for (const key of Object.keys(kv.snapshot())) {
      if (key.startsWith('title-cache:')) await kv.delete(key);
    }
    expect(await second.service.translateTitles(['A'])).toEqual({ ok: true, value: ['T2:A'] });
  });

  it('propagates translation failures to owners and waiters', async () => {
    const google = fakeEngine('google', () => ({
      ok: false,
      error: AppError.network('down', { code: 'HTTP_500' }),
    }));
    const { service } = setupService({
      settings: { provider: 'google', autoFallbackDeepSeek: false },
      engines: { google },
    });
    const result = await service.translateTitles(['A']);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.message).toBe('down');
    const retry = await service.translateTitles(['A']);
    expect(retry.ok).toBe(false);
  });
});

describe('translation service cue list scheduler', () => {
  function makeListService(
    translateImpl: (texts: string[], opts: TranslateOptions) => Promise<Result<string[]>>,
    settings: Partial<TranslationSettings> = {},
    kv = createMemoryKeyValueStore(),
  ) {
    const clock = createManualClock(1_000_000);
    const google = fakeEngine('google', translateImpl);
    const { secrets } = createFakeSecrets();
    const { logger } = createTestLogger();
    const resolvedSettings = makeSettings({
      provider: 'google',
      autoFallbackDeepSeek: false,
      ...settings,
    });
    const service = createTranslationService({
      http: createFakeHttp(() => jsonResponse([])),
      kv,
      secrets,
      getSettings: () => resolvedSettings,
      clock,
      logger,
      engines: { google },
    });
    return { service, clock, kv, google };
  }

  it('starts at the anchor batch, caps concurrency at two and merges in order', async () => {
    const cues = makeCues(36);
    const starts: string[] = [];
    let active = 0;
    let maxActive = 0;
    const { service, clock, kv } = makeListService(async (texts) => {
      active += 1;
      maxActive = Math.max(maxActive, active);
      starts.push(texts[0]);
      await new Promise<void>((resolve) => clock.setTimeout(resolve, 20));
      active -= 1;
      return ok(texts.map((text) => `译:${text}`));
    });
    const anchor = 24;
    const progress: number[] = [];
    const result = await runWithClock(
      clock,
      service.translateCueList(
        'video',
        cues,
        'en:manual',
        { from: 'en', anchorTime: 24, getAnchorTime: () => anchor, shouldStop: () => false },
        (partial) => progress.push(partial.filter((cue) => cue.translation).length),
      ),
    );
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.cues.map((cue) => cue.text)).toEqual(cues.map((cue) => cue.text));
      expect(result.value.cues.every((cue) => cue.translation)).toBe(true);
      expect(result.value.untranslated).toBe(0);
    }
    expect(starts[0]).toBe('line24');
    expect(maxActive).toBe(2);
    expect(progress.at(-1)).toBe(36);
    const cached = Object.values(kv.snapshot()).find(
      (value) =>
        typeof value === 'object' &&
        value !== null &&
        'value' in value &&
        Array.isArray((value as { value: { cues?: unknown[] } }).value.cues),
    ) as { value: { cues: Array<{ translation?: string }> } } | undefined;
    expect(cached?.value.cues.filter((cue) => cue.translation).length).toBe(36);
  });

  it('reprioritizes unstarted batches after a mid-flight seek', async () => {
    const cues = makeCues(36);
    const starts: string[] = [];
    let anchor = 0;
    const { service, clock } = makeListService(async (texts) => {
      starts.push(texts[0]);
      if (texts[0] === 'line0') anchor = 24;
      await new Promise<void>((resolve) => clock.setTimeout(resolve, 20));
      return ok(texts.map((text) => `译:${text}`));
    });
    const result = await runWithClock(
      clock,
      service.translateCueList('video', cues, 'en:manual', {
        from: 'en',
        anchorTime: 0,
        getAnchorTime: () => anchor,
        shouldStop: () => false,
      }),
    );
    expect(result.ok).toBe(true);
    expect(starts[0]).toBe('line0');
    expect(starts[1]).toBe('line24');
  });

  it('never sends blank caption lines to the provider', async () => {
    const cues = makeCues(12);
    cues[5].text = '   ';
    const sent: string[] = [];
    const { service, clock } = makeListService(async (texts) => {
      sent.push(...texts);
      return ok(texts.map((text) => `译:${text}`));
    });
    const result = await runWithClock(
      clock,
      service.translateCueList('video', cues, 'en:manual', { from: 'en', anchorTime: 0 }),
    );
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(sent).toHaveLength(11);
      expect(sent.every((text) => text.trim())).toBe(true);
      expect(result.value.cues[5].translation).toBe('');
      expect(result.value.cues.filter((cue) => cue.translation).length).toBe(11);
    }
  });

  it('retries a short provider result once and then settles', async () => {
    let calls = 0;
    const { service, clock } = makeListService(async (texts) => {
      calls += 1;
      return ok(texts.slice(0, -1).map((text) => `译:${text}`));
    });
    const result = await runWithClock(
      clock,
      service.translateCueList('video', makeCues(12), 'en:manual', {
        from: 'en',
        anchorTime: 0,
      }),
    );
    expect(calls).toBe(2);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.cues.filter((cue) => cue.translation).length).toBe(11);
      expect(result.value.untranslated).toBe(1);
    }
  });

  it('returns a complete cache hit without calling the provider', async () => {
    const cues = makeCues(6);
    const kv = createMemoryKeyValueStore();
    const first = makeListService(async (texts) => ok(texts.map((text) => `译:${text}`)), {}, kv);
    const firstResult = await runWithClock(
      first.clock,
      first.service.translateCueList('video', cues, 'en:manual', { from: 'en' }),
    );
    expect(firstResult.ok).toBe(true);

    const second = makeListService(
      async () => {
        throw new Error('should not be called');
      },
      {},
      kv,
    );
    const progress: number[] = [];
    const secondResult = await runWithClock(
      second.clock,
      second.service.translateCueList('video', cues, 'en:manual', { from: 'en' }, (partial) =>
        progress.push(partial.filter((cue) => cue.translation).length),
      ),
    );
    expect(secondResult.ok).toBe(true);
    if (secondResult.ok) {
      expect(secondResult.value.untranslated).toBe(0);
      expect(secondResult.value.cues[0].translation).toBe('译:line0');
    }
    expect(second.google.calls).toHaveLength(0);
    expect(progress.at(-1)).toBe(6);
  });

  it('emits partial cache progress before the first network batch', async () => {
    const cues = makeCues(12);
    const kv = createMemoryKeyValueStore();
    const clock = createManualClock(1_000_000);
    const settings = makeSettings({ provider: 'google', autoFallbackDeepSeek: false });
    const key = cueCacheKeyForProvider('video', 'en:manual', 'en', 'zh-CN', settings, 'google');
    await kv.set(key, {
      at: clock.now(),
      value: {
        provider: 'google',
        cues: cues.map((cue, index) => ({
          ...cue,
          translation: index < 6 ? `旧:${cue.text}` : '',
        })),
      },
    });
    const partial = makeListService(async (texts) => ok(texts.map((text) => `新:${text}`)), {}, kv);
    const progress: number[] = [];
    const result = await runWithClock(
      partial.clock,
      partial.service.translateCueList('video', cues, 'en:manual', { from: 'en' }, (value) =>
        progress.push(value.filter((cue) => cue.translation).length),
      ),
    );
    expect(result.ok).toBe(true);
    expect(progress[0]).toBe(6);
    expect(progress.at(-1)).toBe(12);
  });

  it('retries a retryable batch error once and returns the error when it persists', async () => {
    let calls = 0;
    const failing = makeListService(async () => {
      calls += 1;
      return { ok: false, error: AppError.network('down', { code: 'HTTP_500' }) };
    });
    const failed = await runWithClock(
      failing.clock,
      failing.service.translateCueList('video', makeCues(6), 'en:manual', { from: 'en' }),
    );
    expect(failed.ok).toBe(false);
    expect(calls).toBe(2);

    let recoverCalls = 0;
    const recovering = makeListService(async (texts) => {
      recoverCalls += 1;
      if (recoverCalls === 1) {
        return { ok: false, error: AppError.network('down', { code: 'HTTP_500' }) };
      }
      return ok(texts.map((text) => `译:${text}`));
    });
    const recovered = await runWithClock(
      recovering.clock,
      recovering.service.translateCueList('video', makeCues(6), 'en:manual', { from: 'en' }),
    );
    expect(recovered.ok).toBe(true);
    expect(recoverCalls).toBe(2);
  });

  it('returns partial results when shouldStop interrupts the run', async () => {
    let stopped = false;
    const { service, clock } = makeListService(async (texts) => {
      stopped = true;
      return ok(texts.map((text) => `译:${text}`));
    });
    const result = await runWithClock(
      clock,
      service.translateCueList('video', makeCues(24), 'en:manual', {
        from: 'en',
        shouldStop: () => stopped,
      }),
    );
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value.untranslated).toBeGreaterThan(0);
  });

  it('writes auto-mode cache keys including every OpenAI profile', async () => {
    const cues = makeCues(3);
    const kv = createMemoryKeyValueStore();
    const google = fakeEngine('google', (texts) => ok(texts.map((text) => `译:${text}`)));
    const clock = createManualClock(1_000_000);
    const { secrets } = createFakeSecrets();
    const { logger } = createTestLogger();
    const settings = makeSettings({
      provider: 'auto',
      autoFallbackDeepSeek: false,
      autoFreeOrder: ['google', 'google2', 'microsoft'],
      openaiProfiles: [
        { id: 'default', name: 'Default', baseUrl: 'https://api.openai.com/v1', model: 'm1' },
        { id: 'work', name: 'Work', baseUrl: 'https://work.example.com/v1', model: 'm2' },
      ],
    });
    const service = createTranslationService({
      http: createFakeHttp(() => jsonResponse([])),
      kv,
      secrets,
      getSettings: () => settings,
      clock,
      logger,
      engines: { google },
    });
    const result = await runWithClock(
      clock,
      service.translateCueList('video', cues, 'en:manual', { from: 'en' }),
    );
    expect(result.ok).toBe(true);
    const keys = Object.keys(kv.snapshot());
    expect(keys.some((key) => key.includes(':auto:'))).toBe(true);
    expect(keys.some((key) => key.includes(':google'))).toBe(true);
  });

  it('ignores cached entries when ignoreCache is set', async () => {
    const cues = makeCues(3);
    const kv = createMemoryKeyValueStore();
    const first = makeListService(async (texts) => ok(texts.map((text) => `旧:${text}`)), {}, kv);
    await runWithClock(
      first.clock,
      first.service.translateCueList('video', cues, 'en:manual', { from: 'en' }),
    );
    const second = makeListService(async (texts) => ok(texts.map((text) => `新:${text}`)), {}, kv);
    const result = await runWithClock(
      second.clock,
      second.service.translateCueList('video', cues, 'en:manual', {
        from: 'en',
        ignoreCache: true,
      }),
    );
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value.cues[0].translation).toBe('新:line0');
    expect(second.google.calls).toHaveLength(1);
  });

  it('handles an empty cue list', async () => {
    const { service, clock } = makeListService(async (texts) => ok(texts));
    const result = await runWithClock(
      clock,
      service.translateCueList('video', [], 'en:manual', { from: 'en' }),
    );
    expect(result).toEqual({ ok: true, value: { cues: [], provider: 'google', untranslated: 0 } });
  });

  it('uses the anchor getter fallback when it throws', async () => {
    const { service, clock } = makeListService(async (texts) =>
      ok(texts.map((text) => `译:${text}`)),
    );
    const result = await runWithClock(
      clock,
      service.translateCueList('video', makeCues(6), 'en:manual', {
        from: 'en',
        anchorTime: 0,
        getAnchorTime: () => {
          throw new Error('no playback');
        },
      }),
    );
    expect(result.ok).toBe(true);
  });

  it('supports a manual free engine falling back to a paid engine and reusing the cache', async () => {
    const cues = makeCues(4);
    const kv = createMemoryKeyValueStore();
    const clock = createManualClock(1_000_000);
    const google = fakeEngine('google', () => ({
      ok: false,
      error: AppError.network('down', { code: 'HTTP_500' }),
    }));
    const deepseek = fakeEngine('deepseek', (texts) => ok(texts.map((text) => `D:${text}`)));
    const { secrets } = createFakeSecrets();
    const { logger } = createTestLogger();
    const settings = makeSettings({
      provider: 'google',
      autoFallbackDeepSeek: true,
      autoPaidOrder: ['deepseek', 'siliconflow', 'openrouter', 'openai'],
      paidFallbackConfirmed: true,
    });
    const service = createTranslationService({
      http: createFakeHttp(() => jsonResponse([])),
      kv,
      secrets,
      getSettings: () => settings,
      clock,
      logger,
      engines: { google, deepseek },
    });
    const result = await runWithClock(
      clock,
      service.translateCueList('video', cues, 'en:manual', { from: 'en' }),
    );
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value.provider).toBe('deepseek');
    const keys = Object.keys(kv.snapshot());
    expect(keys.some((key) => key.includes(':google'))).toBe(true);
    expect(keys.some((key) => key.includes(':deepseek'))).toBe(true);
  });
});

describe('translation service session facade', () => {
  it('binds translateCues to the service and exposes progress', async () => {
    const google = fakeEngine('google', (texts) => ok(texts.map((text) => `G:${text}`)));
    const { service, clock } = setupService({
      settings: { provider: 'google', autoFallbackDeepSeek: false },
      engines: { google },
    });
    const cues = makeCues(4);
    const session = service.translateCues({
      videoId: 'video',
      cues,
      trackKey: 'en:manual',
      from: 'en',
      initialAnchorTime: 0,
      durationSeconds: 10,
    });
    session.start();
    await runClockUntil(clock, () => session.getProgress().phase === 'done');
    expect(session.getProgress().cues.map((cue) => cue.translation)).toEqual([
      'G:line0',
      'G:line1',
      'G:line2',
      'G:line3',
    ]);
    await session.stop();
  });
});

// Keep the helper import used in type-only contexts.
export type { ManualClock };
