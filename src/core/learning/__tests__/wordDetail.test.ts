import { createManualClock } from '../../foundation/clock';
import { createMemoryKeyValueStore, type KeyValueStore } from '../../foundation/kv';
import { createLogBuffer, createLogger } from '../../foundation/log';
import { AppError, err, ok } from '../../foundation/result';
import {
  WORD_AI_CACHE_TTL_MS,
  buildWordDetailSystemPrompt,
  buildWordDetailUserPrompt,
  createWordDetail,
  wordAiCacheKey,
  type WordDetailCompletePort,
} from '../wordDetail';

function flush(): Promise<void> {
  return new Promise((resolve) => setImmediate(resolve));
}

function setup(
  options: {
    complete?: WordDetailCompletePort;
    hasProvider?: () => Promise<boolean>;
    kv?: KeyValueStore;
  } = {},
) {
  const clock = createManualClock(1000);
  const kv = options.kv ?? createMemoryKeyValueStore();
  const buffer = createLogBuffer(100);
  const logger = createLogger({ scope: 'word-detail-test', minLevel: 'debug', buffer });
  const completeCalls: Array<{ system: string; user: string; temperature?: number }> = [];
  const complete: WordDetailCompletePort =
    options.complete ??
    (async (request) => {
      completeCalls.push(request);
      return ok('  词根：run\n搭配：run fast  ');
    });
  const hasProvider = options.hasProvider ?? (async () => true);
  const detail = createWordDetail({ kv, complete, hasProvider, clock, logger });
  return { clock, kv, logger, buffer, complete, completeCalls, hasProvider, detail };
}

describe('learning word detail pure helpers', () => {
  it('builds the legacy cache key and prompts', () => {
    expect(wordAiCacheKey('Hello', 'zh-CN')).toBe('word-ai:v1:zh-cn:hello');
    expect(WORD_AI_CACHE_TTL_MS).toBe(30 * 24 * 60 * 60 * 1000);
    const zh = buildWordDetailSystemPrompt('zh-CN');
    expect(zh).toContain('简体中文');
    expect(zh).toContain('词根词缀');
    expect(zh).toContain('常见搭配');
    expect(zh).toContain('例句');
    expect(zh).toContain('记忆提示');
    expect(buildWordDetailSystemPrompt('ja')).toContain('请用ja讲解');
    expect(buildWordDetailUserPrompt(' Running ', 'I am running.', '跑步')).toBe(
      JSON.stringify({ word: 'running', sentence: 'I am running.', meaning: '跑步' }),
    );
  });
});

describe('learning word detail service', () => {
  it('reports provider availability and swallows provider-check failures', async () => {
    const available = setup({ hasProvider: async () => true });
    expect(await available.detail.hasProvider()).toBe(true);
    const unavailable = setup({ hasProvider: async () => false });
    expect(await unavailable.detail.hasProvider()).toBe(false);
    const failing = setup({
      hasProvider: async () => {
        throw new Error('secret store down');
      },
    });
    expect(await failing.detail.hasProvider()).toBe(false);
    expect(
      failing.buffer
        .entries()
        .some((entry) => entry.message === 'word detail provider check failed'),
    ).toBe(true);
  });

  it('checks cached details including stale and invalid entries', async () => {
    const kv = createMemoryKeyValueStore({
      'word-ai:v1:zh-cn:hello': { at: 1000, value: { detail: 'cached detail' } },
      'word-ai:v1:zh-cn:bad': { at: 1000, value: { detail: '' } },
    });
    const { detail, clock } = setup({ kv });
    expect(await detail.hasCached('hello')).toBe(true);
    expect(await detail.hasCached('bad')).toBe(false);
    expect(await detail.hasCached('missing')).toBe(false);
    expect(await detail.hasCached('   ')).toBe(false);
    clock.advance(WORD_AI_CACHE_TTL_MS + 1);
    expect(await detail.hasCached('hello')).toBe(false);
    await flush();
    expect(kv.snapshot()['word-ai:v1:zh-cn:hello']).toBeUndefined();
  });

  it('explains a word, trims the detail and caches it', async () => {
    const kv = createMemoryKeyValueStore();
    const { detail, completeCalls } = setup({ kv });
    const result = await detail.explain('Running', 'I am running.', '跑步');
    expect(result).toEqual({
      ok: true,
      value: { detail: '词根：run\n搭配：run fast', fromCache: false },
    });
    expect(completeCalls).toHaveLength(1);
    expect(completeCalls[0].system).toBe(buildWordDetailSystemPrompt('zh-CN'));
    expect(completeCalls[0].user).toBe(
      buildWordDetailUserPrompt('running', 'I am running.', '跑步'),
    );
    expect(completeCalls[0].temperature).toBe(0.1);
    expect(kv.snapshot()['word-ai:v1:zh-cn:running']).toEqual({
      at: 1000,
      value: { detail: '词根：run\n搭配：run fast' },
    });
  });

  it('serves cached details and supports force refresh', async () => {
    const kv = createMemoryKeyValueStore({
      'word-ai:v1:zh-cn:hello': { at: 1000, value: { detail: 'old detail' } },
    });
    const { detail, completeCalls } = setup({ kv });
    const cached = await detail.explain('hello', 'sentence', '你好');
    expect(cached).toEqual({ ok: true, value: { detail: 'old detail', fromCache: true } });
    expect(completeCalls).toHaveLength(0);

    const forced = await detail.explain('hello', 'sentence', '你好', { force: true });
    expect(forced.ok).toBe(true);
    if (forced.ok) expect(forced.value.fromCache).toBe(false);
    expect(completeCalls).toHaveLength(1);
  });

  it('rejects invalid words and empty AI responses', async () => {
    const invalid = setup();
    const invalidResult = await invalid.detail.explain('123', 'sentence', '');
    expect(invalidResult.ok).toBe(false);
    if (!invalidResult.ok) expect(invalidResult.error.code).toBe('INVALID_WORD');
    expect(invalid.completeCalls).toHaveLength(0);

    const emptyKv = createMemoryKeyValueStore();
    const empty = setup({ complete: async () => ok('   '), kv: emptyKv });
    const emptyResult = await empty.detail.explain('hello', 'sentence', '你好');
    expect(emptyResult.ok).toBe(false);
    if (!emptyResult.ok) expect(emptyResult.error.code).toBe('AI_EMPTY_CONTENT');
    expect(Object.keys(emptyKv.snapshot())).toHaveLength(0);
  });

  it('propagates completion errors and logs cache failures', async () => {
    const failing = setup({
      complete: async () => err(AppError.auth('No AI provider', { code: 'NO_AI_PROVIDER' })),
    });
    const failed = await failing.detail.explain('hello', 'sentence', '你好');
    expect(failed.ok).toBe(false);
    if (!failed.ok) expect(failed.error.code).toBe('NO_AI_PROVIDER');

    const kv = createMemoryKeyValueStore();
    kv.failWrites(new Error('disk full'));
    const writeFailure = setup({ kv });
    const result = await writeFailure.detail.explain('hello', 'sentence', '你好');
    expect(result.ok).toBe(true);
    expect(
      writeFailure.buffer
        .entries()
        .some((entry) => entry.message === 'word detail cache write failed'),
    ).toBe(true);

    const failingKv: KeyValueStore = {
      ...kv,
      get: async () => {
        throw new Error('read failed');
      },
    };
    const readFailure = setup({ kv: failingKv });
    const readResult = await readFailure.detail.explain('hello', 'sentence', '你好');
    expect(readResult.ok).toBe(true);
    expect(
      readFailure.buffer
        .entries()
        .some((entry) => entry.message === 'word detail cache read failed'),
    ).toBe(true);
  });
});
