import {
  AppError,
  createManualClock,
  createMemoryKeyValueStore,
  ok,
  type ManualClock,
  type Result,
} from '../../foundation';
import { cueCacheKeyForProvider } from '../cache/cacheKey';
import { CUE_MISS_COOLDOWN_MS } from '../constants';
import { httpStatusError } from '../errors';
import { createTranslationService } from '../translation';
import type {
  ConcreteProviderId,
  RawCue,
  TranslateOptions,
  TranslationEngine,
  TranslationSettings,
} from '../types';
import type { TranslationSessionOptions } from '../session/session';
import {
  advanceClock,
  createFakeHttp,
  createFakeSecrets,
  createTestLogger,
  flushMicrotasks,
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

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function setup(
  options: {
    settings?: Partial<TranslationSettings>;
    engines?: Partial<Record<ConcreteProviderId, TranslationEngine>>;
    kv?: ReturnType<typeof createMemoryKeyValueStore>;
    clock?: ManualClock;
  } = {},
) {
  const clock = options.clock ?? createManualClock(1_000_000);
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

function sessionOptions(
  cues: RawCue[],
  overrides: Partial<TranslationSessionOptions> = {},
): TranslationSessionOptions {
  return {
    videoId: 'video',
    cues,
    trackKey: 'en:manual',
    from: 'en',
    initialAnchorTime: 0,
    durationSeconds: cues.length,
    ...overrides,
  };
}

describe('translation session window scheduling', () => {
  it('translates only the current window of a long video', async () => {
    const cues = makeCues(3000);
    const calls: string[][] = [];
    const microsoft = fakeEngine('microsoft', (texts) => {
      calls.push(texts);
      return ok(texts.map((text) => `译:${text}`));
    });
    const { service, clock } = setup({
      settings: { provider: 'microsoft', autoFallbackDeepSeek: false },
      engines: { microsoft },
    });
    const session = service.translateCues(
      sessionOptions(cues, { initialAnchorTime: 1000, durationSeconds: 3000 }),
    );
    session.start();
    await runClockUntil(clock, () => calls.length > 0 && session.getProgress().pending === false);
    expect(calls[0]).toContain('line1000');
    const requested = new Set(calls.flat());
    expect(requested.size).toBeLessThanOrEqual(40);
    expect(session.getProgress().translated).toBeLessThanOrEqual(40);
    expect(session.getProgress().total).toBe(3000);
    await session.stop();
  });

  it('stays lazy at 89% coverage and writes nothing on a pure cache hit', async () => {
    const cues = makeCues(200);
    const clock = createManualClock(1_000_000);
    const kv = createMemoryKeyValueStore();
    const settings = makeSettings({ provider: 'microsoft', autoFallbackDeepSeek: false });
    const key = cueCacheKeyForProvider('video', 'en:manual', 'en', 'zh-CN', settings, 'microsoft');
    await kv.set(key, {
      at: clock.now(),
      value: {
        provider: 'microsoft',
        cues: cues.map((cue, index) => ({
          ...cue,
          translation: index < 178 ? '已有译文' : '',
        })),
      },
    });
    let writes = 0;
    const originalSet = kv.set.bind(kv);
    kv.set = async (writeKey, value) => {
      writes += 1;
      return originalSet(writeKey, value);
    };
    const microsoft = fakeEngine('microsoft', (texts) => ok(texts.map((text) => `译:${text}`)));
    const { service } = setup({
      settings: { provider: 'microsoft', autoFallbackDeepSeek: false },
      engines: { microsoft },
      kv,
      clock,
    });
    const progress: number[] = [];
    const session = service.translateCues(
      sessionOptions(cues, {
        durationSeconds: 200,
        onProgress: (value) => progress.push(value.translated),
      }),
    );
    session.start();
    await advanceClock(clock, 400);
    expect(session.getProgress().translated).toBe(178);
    expect(session.getProgress().phase).toBe('idle');
    expect(writes).toBe(0);
    expect(microsoft.calls).toHaveLength(0);
    expect(progress.length).toBeGreaterThan(0);
    await session.stop();
  });

  it('fills the remaining lines with one background task at 90% coverage', async () => {
    const cues = makeCues(200);
    const clock = createManualClock(1_000_000);
    const kv = createMemoryKeyValueStore();
    const settings = makeSettings({ provider: 'microsoft', autoFallbackDeepSeek: false });
    const key = cueCacheKeyForProvider('video', 'en:manual', 'en', 'zh-CN', settings, 'microsoft');
    await kv.set(key, {
      at: clock.now(),
      value: {
        provider: 'microsoft',
        cues: cues.map((cue, index) => ({
          ...cue,
          translation: index < 180 ? '已有译文' : '',
        })),
      },
    });
    const calls: string[][] = [];
    let active = 0;
    let maxActive = 0;
    const microsoft = fakeEngine('microsoft', async (texts) => {
      calls.push(texts);
      active += 1;
      maxActive = Math.max(maxActive, active);
      await new Promise<void>((resolve) => clock.setTimeout(resolve, 10));
      active -= 1;
      return ok(texts.map((text) => `译:${text}`));
    });
    const { service } = setup({
      settings: { provider: 'microsoft', autoFallbackDeepSeek: false },
      engines: { microsoft },
      kv,
      clock,
    });
    const session = service.translateCues(sessionOptions(cues, { durationSeconds: 200 }));
    session.start();
    await runClockUntil(clock, () => session.getProgress().phase === 'done');
    expect(calls.length).toBeGreaterThanOrEqual(2);
    expect(calls[0][0]).toBe('line180');
    expect(calls[0]).toHaveLength(12);
    expect(maxActive).toBe(1);
    expect(session.getProgress().translated).toBe(200);
    expect(session.getProgress().total).toBe(200);
    await session.stop();
  });

  it('does not auto-fill while the app is in the background', async () => {
    const cues = makeCues(200);
    const clock = createManualClock(1_000_000);
    const kv = createMemoryKeyValueStore();
    const settings = makeSettings({ provider: 'microsoft', autoFallbackDeepSeek: false });
    const key = cueCacheKeyForProvider('video', 'en:manual', 'en', 'zh-CN', settings, 'microsoft');
    await kv.set(key, {
      at: clock.now(),
      value: {
        provider: 'microsoft',
        cues: cues.map((cue, index) => ({
          ...cue,
          translation: index < 180 ? '已有译文' : '',
        })),
      },
    });
    const microsoft = fakeEngine('microsoft', (texts) => ok(texts.map((text) => `译:${text}`)));
    const { service } = setup({
      settings: { provider: 'microsoft', autoFallbackDeepSeek: false },
      engines: { microsoft },
      kv,
      clock,
    });
    const session = service.translateCues(sessionOptions(cues, { durationSeconds: 200 }));
    session.setPlaybackState({ playing: true, foreground: false, ad: false, seeking: false });
    session.start();
    await advanceClock(clock, 300);
    expect(microsoft.calls).toHaveLength(0);
    await session.stop();
  });

  it('rebuilds the window for dense captions as playback advances', async () => {
    const cues = makeCues(3000, { step: 0.5 });
    const calls: string[][] = [];
    const microsoft = fakeEngine('microsoft', (texts) => {
      calls.push(texts);
      return ok(texts.map((text) => `译:${text}`));
    });
    const { service, clock } = setup({
      settings: { provider: 'microsoft', autoFallbackDeepSeek: false },
      engines: { microsoft },
    });
    const session = service.translateCues(
      sessionOptions(cues, { trackKey: 'en:auto', durationSeconds: 1500 }),
    );
    session.start();
    await runClockUntil(clock, () => calls.length > 0 && session.getProgress().pending === false);
    expect(session.getProgress().translated).toBeLessThanOrEqual(40);
    session.setAnchor(60);
    await runClockUntil(clock, () => calls.some((texts) => texts.includes('line120')));
    expect(calls.some((texts) => texts.includes('line120'))).toBe(true);
    await session.stop();
  });

  it('reuses unchanged cue objects across progress emissions', async () => {
    const cues = makeCues(12);
    const clock = createManualClock(1_000_000);
    let call = 0;
    const microsoft = fakeEngine('microsoft', async (texts) => {
      call += 1;
      await new Promise<void>((resolve) => clock.setTimeout(resolve, call === 1 ? 200 : 500));
      return ok(texts.map((text) => `译:${text}`));
    });
    const { service } = setup({
      settings: { provider: 'microsoft', autoFallbackDeepSeek: false },
      engines: { microsoft },
      clock,
    });
    const progress: Array<{ translated: number; cues: Array<{ translation?: string }> }> = [];
    const session = service.translateCues(
      sessionOptions(cues, { onProgress: (value) => progress.push(value) }),
    );
    session.start();
    await runClockUntil(clock, () => progress.some((value) => value.translated === 12));
    const six = progress.find((value) => value.translated === 6);
    const twelve = progress.find((value) => value.translated === 12);
    expect(six).toBeDefined();
    expect(twelve).toBeDefined();
    expect(twelve?.cues[0]).toBe(six?.cues[0]);
    expect(twelve?.cues[11]).not.toBe(six?.cues[11]);
    await session.stop();
  });

  it('flushes cached translations when playback pauses', async () => {
    const cues = makeCues(12);
    const clock = createManualClock(1_000_000);
    const first = deferred<Result<string[]>>();
    const second = deferred<Result<string[]>>();
    let call = 0;
    const microsoft = fakeEngine('microsoft', (_texts) => {
      call += 1;
      return call === 1 ? first.promise : second.promise;
    });
    const { service, kv } = setup({
      settings: { provider: 'microsoft', autoFallbackDeepSeek: false },
      engines: { microsoft },
      clock,
    });
    const session = service.translateCues(sessionOptions(cues));
    session.start();
    await runClockUntil(clock, () => call >= 1);
    first.resolve(ok(['译:line0', '译:line1', '译:line2', '译:line3', '译:line4', '译:line5']));
    await runClockUntil(clock, () => session.getProgress().translated === 6);
    expect(Object.keys(kv.snapshot())).toHaveLength(0);
    session.setPlaybackState({ playing: true, foreground: true, ad: false, seeking: false });
    session.setPlaybackState({ playing: false, foreground: true, ad: false, seeking: false });
    await flushMicrotasks();
    const keys = Object.keys(kv.snapshot());
    expect(keys.length).toBeGreaterThan(0);
    const payload = kv.snapshot()[keys[0]] as {
      value: { cues: Array<{ translation?: string }> };
    };
    expect(payload.value.cues.filter((cue) => cue.translation).length).toBe(6);
    second.resolve(ok(['译:line6', '译:line7', '译:line8', '译:line9', '译:line10', '译:line11']));
    await runClockUntil(clock, () => session.getProgress().phase === 'done');
    await session.stop();
  });

  it('translates the whole video on translateAll', async () => {
    const cues = makeCues(200);
    const microsoft = fakeEngine('microsoft', (texts) => ok(texts.map((text) => `译:${text}`)));
    const { service, clock } = setup({
      settings: { provider: 'microsoft', autoFallbackDeepSeek: false },
      engines: { microsoft },
    });
    const session = service.translateCues(sessionOptions(cues, { durationSeconds: 200 }));
    session.start();
    await runClockUntil(clock, () => session.getProgress().pending === false);
    await session.translateAll();
    expect(session.getProgress().translated).toBe(200);
    expect(session.getProgress().phase).toBe('done');
    await session.stop();
  });

  it('reports window errors through onError and stops retrying after two misses', async () => {
    const cues = makeCues(4);
    const microsoft = fakeEngine('microsoft', () => ({
      ok: false,
      error: httpStatusError('Microsoft', 401, 'bad key'),
    }));
    const { service, clock } = setup({
      settings: { provider: 'microsoft', autoFallbackDeepSeek: false },
      engines: { microsoft },
    });
    const errors: Array<{ code?: string; scope: string }> = [];
    const session = service.translateCues(
      sessionOptions(cues, {
        onError: (error, scope) => errors.push({ code: error.code, scope }),
      }),
    );
    session.start();
    await runClockUntil(clock, () => errors.length >= 1);
    await advanceClock(clock, 100);
    expect(errors[0].scope).toBe('window');
    expect(errors[0].code).toBe('HTTP_401');
    expect(microsoft.calls.length).toBeLessThanOrEqual(2);
    expect(session.getProgress().translated).toBe(0);
    await session.stop();
  });

  it('retries a cooled-down cue after the miss cooldown instead of failing it permanently', async () => {
    const cues = makeCues(4);
    const microsoft = fakeEngine('microsoft', () => ({
      ok: false,
      error: httpStatusError('Microsoft', 401, 'bad key'),
    }));
    const { service, clock } = setup({
      settings: { provider: 'microsoft', autoFallbackDeepSeek: false },
      engines: { microsoft },
    });
    const session = service.translateCues(sessionOptions(cues));
    session.start();
    await runClockUntil(clock, () => microsoft.calls.length >= 1);
    await advanceClock(clock, 100);
    expect(microsoft.calls.length).toBeLessThanOrEqual(2);

    // Once the cooldown expires an anchor pump makes the cue eligible again,
    // instead of staying failed for the whole session.
    await advanceClock(clock, CUE_MISS_COOLDOWN_MS + 100);
    session.setAnchor(0);
    await runClockUntil(clock, () => microsoft.calls.length > 2);
    expect(microsoft.calls.length).toBe(3);
    await session.stop();
  });

  it('ignores cached translations when ignoreCache is set', async () => {
    const cues = makeCues(4);
    const clock = createManualClock(1_000_000);
    const kv = createMemoryKeyValueStore();
    const settings = makeSettings({ provider: 'microsoft', autoFallbackDeepSeek: false });
    const key = cueCacheKeyForProvider('video', 'en:manual', 'en', 'zh-CN', settings, 'microsoft');
    await kv.set(key, {
      at: clock.now(),
      value: {
        provider: 'microsoft',
        cues: cues.map((cue) => ({ ...cue, translation: '旧译文' })),
      },
    });
    const microsoft = fakeEngine('microsoft', (texts) => ok(texts.map((text) => `新:${text}`)));
    const { service } = setup({
      settings: { provider: 'microsoft', autoFallbackDeepSeek: false },
      engines: { microsoft },
      kv,
      clock,
    });
    const session = service.translateCues(sessionOptions(cues, { ignoreCache: true }));
    session.start();
    await runClockUntil(clock, () => session.getProgress().phase === 'done');
    expect(microsoft.calls).toHaveLength(1);
    expect(session.getProgress().cues[0].translation).toBe('新:line0');
    await session.stop();
  });

  it('continues translating when the cache read fails', async () => {
    const cues = makeCues(4);
    const clock = createManualClock(1_000_000);
    const kv = createMemoryKeyValueStore();
    const originalGet = kv.get.bind(kv);
    kv.get = async (key) => {
      if (key.startsWith('cues:')) throw new Error('storage unavailable');
      return originalGet(key);
    };
    const microsoft = fakeEngine('microsoft', (texts) => ok(texts.map((text) => `译:${text}`)));
    const { service, buffer } = setup({
      settings: { provider: 'microsoft', autoFallbackDeepSeek: false },
      engines: { microsoft },
      kv,
      clock,
    });
    const session = service.translateCues(sessionOptions(cues));
    session.start();
    await runClockUntil(clock, () => session.getProgress().phase === 'done');
    expect(session.getProgress().translated).toBe(4);
    expect(
      buffer.entries().some((entry) => entry.message === 'translation cache read failed'),
    ).toBe(true);
    await session.stop();
  });
});

describe('translation session stop and cache behavior', () => {
  it('writes late results to cache after stop and emits no further progress', async () => {
    const cues = makeCues(4);
    const clock = createManualClock(1_000_000);
    let requested = false;
    const microsoft = fakeEngine('microsoft', async (texts) => {
      requested = true;
      await new Promise<void>((resolve) => clock.setTimeout(resolve, 300));
      return ok(texts.map((text) => `译:${text}`));
    });
    const { service, kv } = setup({
      settings: { provider: 'microsoft', autoFallbackDeepSeek: false },
      engines: { microsoft },
      clock,
    });
    const progress: number[] = [];
    const session = service.translateCues(
      sessionOptions(cues, { onProgress: (value) => progress.push(value.translated) }),
    );
    session.start();
    await runClockUntil(clock, () => requested);
    const stopPromise = session.stop();
    await runWithClock(clock, stopPromise);
    const callsAtStop = progress.length;
    await advanceClock(clock, 400);
    const keys = Object.keys(kv.snapshot());
    expect(keys.length).toBeGreaterThan(0);
    const payload = kv.snapshot()[keys[0]] as {
      value: { cues: Array<{ translation?: string }> };
    };
    expect(payload.value.cues[0].translation).toBe('译:line0');
    expect(progress.length).toBe(callsAtStop);
  });

  it('interrupts the retry wait on stop and sends no second request', async () => {
    const cues = makeCues(4);
    const clock = createManualClock(1_000_000);
    const microsoft = fakeEngine('microsoft', () => ({
      ok: false,
      error: AppError.network('server error', { code: 'HTTP_500' }),
    }));
    const { service } = setup({
      settings: { provider: 'microsoft', autoFallbackDeepSeek: false },
      engines: { microsoft },
      clock,
    });
    const session = service.translateCues(sessionOptions(cues));
    session.start();
    await runClockUntil(clock, () => microsoft.calls.length >= 1);
    const startedAt = clock.now();
    const stopPromise = session.stop();
    await runWithClock(clock, stopPromise, 25, 200);
    expect(clock.now() - startedAt).toBeLessThan(600);
    const callsAtStop = microsoft.calls.length;
    await advanceClock(clock, 100);
    expect(microsoft.calls.length).toBe(callsAtStop);
  });

  it('bounds stop() when a request is slower than the retry delay and still caches it', async () => {
    const cues = makeCues(4);
    const clock = createManualClock(1_000_000);
    let requested = false;
    const microsoft = fakeEngine('microsoft', async (texts) => {
      requested = true;
      await new Promise<void>((resolve) => clock.setTimeout(resolve, 2400));
      return ok(texts.map((text) => `迟到:${text}`));
    });
    const { service, kv } = setup({
      settings: { provider: 'microsoft', autoFallbackDeepSeek: false },
      engines: { microsoft },
      clock,
    });
    const session = service.translateCues(sessionOptions(cues));
    session.start();
    await runClockUntil(clock, () => requested);
    const startedAt = clock.now();
    const stopPromise = session.stop();
    await runWithClock(clock, stopPromise, 25, 400);
    expect(clock.now() - startedAt).toBeLessThan(2900);
    await advanceClock(clock, 600);
    const keys = Object.keys(kv.snapshot());
    expect(keys.length).toBeGreaterThan(0);
    const payload = kv.snapshot()[keys[0]] as {
      value: { cues: Array<{ translation?: string }> };
    };
    expect(payload.value.cues[0].translation).toBe('迟到:line0');
  });

  it('reuses a paid fallback translation on reopen without paying again', async () => {
    const cues = makeCues(4);
    const clock = createManualClock(1_000_000);
    const kv = createMemoryKeyValueStore();
    const google = fakeEngine('google', () => ({
      ok: false,
      error: AppError.network('free failed', { code: 'HTTP_500' }),
    }));
    const deepseek = fakeEngine('deepseek', (texts) => ok(texts.map((text) => `付费译:${text}`)));
    const settings = makeSettings({
      provider: 'google',
      autoFallbackDeepSeek: true,
      autoPaidOrder: ['deepseek', 'siliconflow', 'openrouter', 'openai'],
      paidFallbackConfirmed: true,
    });
    const first = setup({ settings, engines: { google, deepseek }, kv, clock });
    const session = first.service.translateCues(sessionOptions(cues));
    session.start();
    await runClockUntil(clock, () => Object.keys(kv.snapshot()).length > 0);
    await session.stop();
    expect(deepseek.calls).toHaveLength(1);

    const reopenedGoogle = fakeEngine('google', (texts) => ok(texts.map((text) => `G:${text}`)));
    const reopenedDeepseek = fakeEngine('deepseek', (texts) =>
      ok(texts.map((text) => `D:${text}`)),
    );
    const second = setup({
      settings,
      engines: { google: reopenedGoogle, deepseek: reopenedDeepseek },
      kv,
      clock,
    });
    const progress: Array<{ cues: Array<{ translation?: string }> }> = [];
    const reopened = second.service.translateCues(
      sessionOptions(cues, { onProgress: (value) => progress.push(value) }),
    );
    reopened.start();
    await runClockUntil(clock, () => progress.length > 0);
    await advanceClock(clock, 80);
    await reopened.stop();
    expect(reopenedGoogle.calls).toHaveLength(0);
    expect(reopenedDeepseek.calls).toHaveLength(0);
    expect(progress.at(-1)?.cues[0].translation).toBe('付费译:line0');
  });
});

describe('translation session quick switch', () => {
  it('switches to the fallback after googleWaitMs and switches back when primary answers', async () => {
    const cues = makeCues(4);
    const clock = createManualClock(1_000_000);
    const primary = deferred<Result<string[]>>();
    const google = fakeEngine('google', () => primary.promise);
    const system = fakeEngine('system', (texts) => ok(texts.map((text) => `S:${text}`)));
    const { service } = setup({
      settings: { provider: 'google', autoFallbackDeepSeek: false },
      engines: { google, system },
      clock,
    });
    const progress: Array<{
      translated: number;
      cues: Array<{ translation?: string }>;
      quickSwitch?: { mode: string; notice?: { reason: string } | null };
    }> = [];
    const session = service.translateCues(
      sessionOptions(cues, {
        quickSwitch: {
          primaryProvider: 'google',
          fallbackProvider: 'system',
          googleWaitMs: 1000,
          recheckMs: 60000,
        },
        onProgress: (value) => progress.push(value),
      }),
    );
    session.start();
    await runClockUntil(clock, () => session.getProgress().translated === 4);
    const fallbackProgress = session.getProgress();
    expect(fallbackProgress.cues.map((cue) => cue.translation)).toEqual([
      'S:line0',
      'S:line1',
      'S:line2',
      'S:line3',
    ]);
    expect(fallbackProgress.quickSwitch?.mode).toBe('fallback');
    expect(fallbackProgress.quickSwitch?.notice?.reason).toBe('timeout');
    expect(google.calls).toHaveLength(1);
    expect(system.calls).toHaveLength(1);

    primary.resolve(ok(['G:line0', 'G:line1', 'G:line2', 'G:line3']));
    await flushMicrotasks();
    const primaryProgress = session.getProgress();
    expect(primaryProgress.cues.map((cue) => cue.translation)).toEqual([
      'G:line0',
      'G:line1',
      'G:line2',
      'G:line3',
    ]);
    expect(primaryProgress.quickSwitch?.mode).toBe('primary');
    expect(progress.some((value) => value.quickSwitch?.mode === 'fallback')).toBe(true);
    await session.stop();
  });

  it('starts from the fallback after a network failure and rechecks after recheckMs', async () => {
    const cues = makeCues(12, { step: 30 });
    const clock = createManualClock(1_000_000);
    const google = fakeEngine('google', () => ({
      ok: false,
      error: AppError.network('offline', { code: 'HTTP_503' }),
    }));
    const firstSystem = deferred<Result<string[]>>();
    let systemCall = 0;
    const system = fakeEngine('system', (texts) => {
      systemCall += 1;
      if (systemCall === 1) return firstSystem.promise;
      return ok(texts.map((text) => `S:${text}`));
    });
    const { service } = setup({
      settings: { provider: 'google', autoFallbackDeepSeek: false },
      engines: { google, system },
      clock,
    });
    const session = service.translateCues(
      sessionOptions(cues, {
        durationSeconds: 360,
        quickSwitch: {
          primaryProvider: 'google',
          fallbackProvider: 'system',
          googleWaitMs: 1000,
          recheckMs: 60000,
        },
      }),
    );
    session.start();
    await runClockUntil(clock, () => google.calls.length === 1 && system.calls.length === 1);
    expect(session.getProgress().quickSwitch?.mode).toBe('fallback');
    expect(session.getProgress().quickSwitch?.lastPrimaryFailureKind).toBe('network');
    firstSystem.resolve(ok(['S:line0', 'S:line1', 'S:line2', 'S:line3', 'S:line4']));
    await runClockUntil(clock, () => session.getProgress().translated === 5);

    // Before the recheck window elapses the next window goes straight to the
    // fallback without touching the primary.
    session.setAnchor(150);
    await runClockUntil(clock, () => session.getProgress().translated === 10);
    expect(google.calls).toHaveLength(1);
    expect(system.calls).toHaveLength(2);

    // After recheckMs the primary is tried again.
    await advanceClock(clock, 60000);
    session.setAnchor(300);
    await runClockUntil(clock, () => session.getProgress().translated === 12);
    expect(google.calls).toHaveLength(2);
    expect(system.calls).toHaveLength(3);
    expect(session.getProgress().cues[9].translation).toBe('S:line9');
    await session.stop();
  });

  it('uses the primary without touching the fallback when it answers in time', async () => {
    const cues = makeCues(4);
    const clock = createManualClock(1_000_000);
    const google = fakeEngine('google', (texts) => ok(texts.map((text) => `G:${text}`)));
    const system = fakeEngine('system', (texts) => ok(texts.map((text) => `S:${text}`)));
    const { service } = setup({
      settings: { provider: 'google', autoFallbackDeepSeek: false },
      engines: { google, system },
      clock,
    });
    const session = service.translateCues(
      sessionOptions(cues, {
        quickSwitch: {
          primaryProvider: 'google',
          fallbackProvider: 'system',
          googleWaitMs: 1000,
          recheckMs: 60000,
        },
      }),
    );
    session.start();
    await runClockUntil(clock, () => session.getProgress().translated === 4);
    expect(google.calls).toHaveLength(1);
    expect(system.calls).toHaveLength(0);
    expect(session.getProgress().quickSwitch?.mode).toBe('primary');
    await session.stop();
  });
});
