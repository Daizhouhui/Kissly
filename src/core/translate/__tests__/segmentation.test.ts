import {
  AppError,
  createManualClock,
  createMemoryKeyValueStore,
} from '../../foundation';
import { createProviderGate } from '../providerGate';
import {
  AI_SEGMENTATION_CACHE_PREFIX,
  AI_SEGMENTATION_TTL_MS,
  createAiSegmentationService,
  parseSegmentationResponse,
  segmentationBatches,
  segmentationCacheKey,
  type AiSegmentationPlan,
} from '../segmentation';
import type { RawCue, TranslationSettings } from '../types';
import { hashString } from '../hash';
import { createTranslationService } from '../translation';
import {
  createFakeHttp,
  createFakeSecrets,
  createTestLogger,
  jsonResponse,
  makeCues,
  makeSettings,
  runWithClock,
} from './helpers';

function chatResponse(content: string) {
  return jsonResponse({ choices: [{ message: { content } }] });
}

function setup(
  handler: Parameters<typeof createFakeHttp>[0],
  settingsOverrides: Partial<TranslationSettings> = {},
) {
  const clock = createManualClock(1000);
  const gate = createProviderGate({ clock });
  const http = createFakeHttp(handler);
  const { secrets, store } = createFakeSecrets();
  const { logger, buffer } = createTestLogger();
  const kv = createMemoryKeyValueStore();
  const settings = makeSettings({ provider: 'deepseek', ...settingsOverrides });
  const deps = {
    http,
    gate,
    secrets,
    getSettings: () => settings,
    clock,
    logger,
    kv,
  };
  const service = createAiSegmentationService(deps);
  return { clock, gate, http, deps, settings, logger, buffer, secrets, store, kv, service };
}

function cuesOf(texts: string[]): RawCue[] {
  return texts.map((text, index) => ({ start: index, end: index + 1, text }));
}

describe('translation AI segmentation parsing', () => {
  it('parses valid nested arrays and fenced JSON', () => {
    const valid = parseSegmentationResponse(
      '[["Hello there,","my friend."],["One sentence."]]',
      ['Hello there, my friend.', 'One sentence.'],
    );
    expect(valid).toEqual({
      ok: true,
      value: [['Hello there,', 'my friend.'], ['One sentence.']],
    });
    const fenced = parseSegmentationResponse(
      '```json\n[["A b","c d"]]\n```',
      ['A b c d'],
    );
    expect(fenced).toEqual({ ok: true, value: [['A b', 'c d']] });
  });

  it('rejects invalid format and count mismatches', () => {
    const format = parseSegmentationResponse('not json', ['Hello world.']);
    expect(format.ok).toBe(false);
    if (!format.ok) expect(format.error.code).toBe('AI_SEGMENTATION_INVALID_FORMAT');

    const malformed = parseSegmentationResponse('[["a"', ['Hello world.']);
    expect(malformed.ok).toBe(false);
    if (!malformed.ok) expect(malformed.error.code).toBe('AI_SEGMENTATION_INVALID_FORMAT');

    const count = parseSegmentationResponse('[["Hello world."]]', ['One.', 'Two.']);
    expect(count.ok).toBe(false);
    if (!count.ok) {
      expect(count.error.code).toBe('AI_SEGMENTATION_COUNT_MISMATCH');
      expect(count.error.details).toEqual({ expected: 2, received: 1 });
    }
  });

  it('marks invalid sentences as null while keeping valid ones', () => {
    const result = parseSegmentationResponse(
      JSON.stringify([
        ['Hello', 'world.'],
        ['Too', 'many', 'words', 'here.', 'extra'],
        ['Hello', 'planet.'],
        ['a', 'b'],
      ]),
      ['Hello   world.', 'Too many words here.', 'Hello world.', 'ab'],
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value).toEqual([['Hello', 'world.'], null, null, null]);
  });

  it('builds legacy-compatible cache keys and batches by budget', () => {
    const cues = cuesOf([' Hello  world ', 'Second']);
    expect(segmentationCacheKey('vid', 'track', cues)).toBe(
      `${AI_SEGMENTATION_CACHE_PREFIX}vid:track:${hashString('Hello world\nSecond')}`,
    );
    expect(AI_SEGMENTATION_TTL_MS).toBe(30 * 24 * 60 * 60 * 1000);

    const many = cuesOf(Array.from({ length: 12 }, (_, index) => `line ${index}`));
    const batches = segmentationBatches(many);
    expect(batches.map((batch) => batch.texts.length)).toEqual([10, 2]);
    expect(batches[0].indices).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);

    const withEmpty = cuesOf(['first', '   ', 'second']);
    expect(segmentationBatches(withEmpty)).toEqual([
      { indices: [0, 2], texts: ['first', 'second'] },
    ]);

    const long = cuesOf(['x'.repeat(1000), 'y'.repeat(700), 'z']);
    expect(segmentationBatches(long).map((batch) => batch.texts.length)).toEqual([1, 2]);
  });
});

describe('translation AI segmentation service', () => {
  it('returns null when no explicit AI provider is selected', async () => {
    const { clock, http, service } = setup(() => chatResponse('[["Hello","world."]]'), {
      provider: 'auto',
    });
    const result = await runWithClock(clock, service.createPlan(cuesOf(['Hello world.'])));
    expect(result).toEqual({ ok: true, value: null });
    expect(http.calls).toHaveLength(0);
  });

  it('returns null when the selected provider has no key', async () => {
    const { clock, http, service } = setup(() => chatResponse('[["Hello","world."]]'));
    const result = await runWithClock(clock, service.createPlan(cuesOf(['Hello world.'])));
    expect(result).toEqual({ ok: true, value: null });
    expect(http.calls).toHaveLength(0);
  });

  it('requests segmentation with the selected AI provider and context title', async () => {
    const { clock, http, service, secrets } = setup((_url, init) => {
      const body = init.body as { messages: Array<{ content: string }> };
      const originals = JSON.parse(body.messages[1].content) as string[];
      return chatResponse(JSON.stringify(originals.map((text) => text.split(' '))));
    });
    await secrets.setSecret('deepseek', 'fake-deepseek-key');
    const result = await runWithClock(
      clock,
      service.createPlan(cuesOf(['Hello world.', 'Second sentence.']), 'Demo video'),
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value).toEqual([
      ['Hello', 'world.'],
      ['Second', 'sentence.'],
    ]);
    expect(http.calls).toHaveLength(1);
    const call = http.calls[0];
    expect(call.url).toBe('https://api.deepseek.com/chat/completions');
    expect(call.init.headers?.Authorization).toBe('Bearer fake-deepseek-key');
    const body = call.init.body as {
      temperature: number;
      messages: Array<{ role: string; content: string }>;
    };
    expect(body.temperature).toBe(0.1);
    expect(body.messages[0].content).toContain('You segment English video subtitles');
    expect(body.messages[0].content).toContain('Video title for context: Demo video');
    expect(JSON.parse(body.messages[1].content)).toEqual(['Hello world.', 'Second sentence.']);
  });

  it('returns null when every sentence is invalid', async () => {
    const { clock, service, secrets } = setup(() =>
      chatResponse(JSON.stringify([['Wrong', 'words.']])),
    );
    await secrets.setSecret('deepseek', 'fake-key');
    const result = await runWithClock(clock, service.createPlan(cuesOf(['Hello world.'])));
    expect(result).toEqual({ ok: true, value: null });
  });

  it('splits a failing batch in half and preserves order', async () => {
    let calls = 0;
    const { clock, http, service, secrets } = setup((_url, init) => {
      calls += 1;
      const body = init.body as { messages: Array<{ content: string }> };
      const originals = JSON.parse(body.messages[1].content) as string[];
      if (calls === 1) return jsonResponse('temporary', 500);
      return chatResponse(JSON.stringify(originals.map((text) => text.split(' '))));
    });
    await secrets.setSecret('deepseek', 'fake-key');
    const result = await runWithClock(
      clock,
      service.createPlan(cuesOf(['Hello world.', 'Second sentence.'])),
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value).toEqual([
      ['Hello', 'world.'],
      ['Second', 'sentence.'],
    ]);
    expect(http.calls).toHaveLength(3);
  });

  it('splits on a count mismatch and keeps single-sentence failures as null', async () => {
    const { clock, http, service, secrets } = setup((_url, init) => {
      const body = init.body as { messages: Array<{ content: string }> };
      const originals = JSON.parse(body.messages[1].content) as string[];
      if (originals.length > 1) return chatResponse('[["only one"]]');
      if (originals[0].startsWith('Bad')) return jsonResponse('server error', 500);
      return chatResponse(JSON.stringify(originals.map((text) => text.split(' '))));
    });
    await secrets.setSecret('deepseek', 'fake-key');
    const result = await runWithClock(
      clock,
      service.createPlan(cuesOf(['Hello world.', 'Bad sentence.'])),
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value).toEqual([['Hello', 'world.'], null]);
    expect(http.calls).toHaveLength(3);
  });

  it('does not split permanent credential errors', async () => {
    const { clock, http, service, secrets } = setup(() => jsonResponse('invalid key', 401));
    await secrets.setSecret('deepseek', 'fake-key');
    const result = await runWithClock(
      clock,
      service.createPlan(cuesOf(['Hello world.', 'Second sentence.'])),
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('HTTP_401');
    expect(http.calls).toHaveLength(1);
  });

  it('does not split transport errors without an HTTP status', async () => {
    const { clock, http, service, secrets } = setup(() => {
      throw AppError.network('Network request failed');
    });
    await secrets.setSecret('deepseek', 'fake-key');
    const cues = cuesOf(Array.from({ length: 10 }, (_, index) => `line ${index}`));
    const result = await runWithClock(clock, service.createPlan(cues));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.kind).toBe('network');
    expect(http.calls).toHaveLength(1);
  });

  it('splits HTTP 413 by halving the batch', async () => {
    const { clock, http, service, secrets } = setup((_url, init) => {
      const body = init.body as { messages: Array<{ content: string }> };
      const originals = JSON.parse(body.messages[1].content) as string[];
      if (originals.length > 1) return jsonResponse('payload too large', 413);
      return chatResponse(JSON.stringify(originals.map((text) => text.split(' '))));
    });
    await secrets.setSecret('deepseek', 'fake-key');
    const result = await runWithClock(
      clock,
      service.createPlan(cuesOf(['Hello world.', 'Second sentence.'])),
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value).toEqual([
      ['Hello', 'world.'],
      ['Second', 'sentence.'],
    ]);
    expect(http.calls).toHaveLength(3);
  });

  it('splits large cue lists into budgeted batches', async () => {
    const { clock, http, service, secrets } = setup((_url, init) => {
      const body = init.body as { messages: Array<{ content: string }> };
      const originals = JSON.parse(body.messages[1].content) as string[];
      return chatResponse(JSON.stringify(originals.map((text) => text.split(' '))));
    });
    await secrets.setSecret('deepseek', 'fake-key');
    const cues = cuesOf(Array.from({ length: 12 }, (_, index) => `line ${index}`));
    const result = await runWithClock(clock, service.createPlan(cues));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value).toHaveLength(12);
    expect(http.calls).toHaveLength(2);
    const firstBody = http.calls[0].init.body as { messages: Array<{ content: string }> };
    const secondBody = http.calls[1].init.body as { messages: Array<{ content: string }> };
    expect(JSON.parse(firstBody.messages[1].content)).toHaveLength(10);
    expect(JSON.parse(secondBody.messages[1].content)).toHaveLength(2);
  });
});

describe('translation AI segmentation cache', () => {
  it('reads a valid cached plan without requesting the provider', async () => {
    const { clock, http, service, kv, secrets } = setup(() => chatResponse('[["Hello","world."]]'));
    await secrets.setSecret('deepseek', 'fake-key');
    const cues = cuesOf(['Hello world.']);
    const key = segmentationCacheKey('vid', 'track', cues);
    const plan: AiSegmentationPlan = [['Hello', 'world.']];
    await kv.set(key, { at: 1000, value: plan });
    const result = await runWithClock(clock, service.getPlan('vid', 'track', cues));
    expect(result).toEqual({ ok: true, value: plan });
    expect(http.calls).toHaveLength(0);
  });

  it('saves a new plan with the legacy timed payload shape', async () => {
    const { clock, service, kv, secrets } = setup((_url, init) => {
      const body = init.body as { messages: Array<{ content: string }> };
      const originals = JSON.parse(body.messages[1].content) as string[];
      return chatResponse(JSON.stringify(originals.map((text) => text.split(' '))));
    });
    await secrets.setSecret('deepseek', 'fake-key');
    const cues = cuesOf(['Hello world.']);
    const result = await runWithClock(clock, service.getPlan('vid', 'track', cues));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value).toEqual([['Hello', 'world.']]);
    const key = segmentationCacheKey('vid', 'track', cues);
    expect(kv.snapshot()[key]).toEqual({ at: clock.now(), value: [['Hello', 'world.']] });
  });

  it('ignores stale or mismatched cache entries and validates arguments', async () => {
    const { clock, http, service, kv, secrets } = setup((_url, init) => {
      const body = init.body as { messages: Array<{ content: string }> };
      const originals = JSON.parse(body.messages[1].content) as string[];
      return chatResponse(JSON.stringify(originals.map((text) => text.split(' '))));
    });
    await secrets.setSecret('deepseek', 'fake-key');
    const cues = cuesOf(['Hello world.']);
    const key = segmentationCacheKey('vid', 'track', cues);
    await kv.set(key, { at: 1000, value: [['stale']] });
    clock.advance(AI_SEGMENTATION_TTL_MS + 1);
    const result = await runWithClock(clock, service.getPlan('vid', 'track', cues));
    expect(result.ok).toBe(true);
    expect(http.calls).toHaveLength(1);

    const wrongLength = await runWithClock(
      clock,
      service.getPlan('vid', 'track', cuesOf(['Hello world.', 'Second.'])),
    );
    expect(wrongLength.ok).toBe(true);
    expect(await runWithClock(clock, service.getPlan('', 'track', cues))).toEqual({
      ok: true,
      value: null,
    });
    expect(await runWithClock(clock, service.getPlan('vid', 'track', []))).toEqual({
      ok: true,
      value: null,
    });
  });

  it('does not cache failed plans', async () => {
    const { clock, service, kv, secrets } = setup(() => jsonResponse('invalid key', 401));
    await secrets.setSecret('deepseek', 'fake-key');
    const cues = cuesOf(['Hello world.', 'Second.']);
    const result = await runWithClock(clock, service.getPlan('vid', 'track', cues));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBeInstanceOf(AppError);
    expect(Object.keys(kv.snapshot())).toHaveLength(0);
  });
});

describe('translation AI segmentation helpers', () => {
  it('exposes cue helpers compatible with the session types', () => {
    const cues = makeCues(3);
    expect(segmentationBatches(cues)).toEqual([
      { indices: [0, 1, 2], texts: ['line0', 'line1', 'line2'] },
    ]);
  });

  it('is exposed on the translation service facade', async () => {
    const clock = createManualClock(1000);
    const kv = createMemoryKeyValueStore();
    const http = createFakeHttp((_url, init) => {
      const body = init.body as { messages: Array<{ content: string }> };
      const originals = JSON.parse(body.messages[1].content) as string[];
      return chatResponse(JSON.stringify(originals.map((text) => text.split(' '))));
    });
    const { secrets } = createFakeSecrets();
    await secrets.setSecret('deepseek', 'fake-key');
    const { logger } = createTestLogger();
    const settings = makeSettings({ provider: 'deepseek' });
    const service = createTranslationService({
      http,
      kv,
      secrets,
      getSettings: () => settings,
      clock,
      logger,
    });
    const result = await runWithClock(
      clock,
      service.segmentation.getPlan('vid', 'track', cuesOf(['Hello world.'])),
    );
    expect(result).toEqual({ ok: true, value: [['Hello', 'world.']] });
  });
});
