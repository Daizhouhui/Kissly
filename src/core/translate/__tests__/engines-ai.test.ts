import { AppError, createManualClock } from '../../foundation';
import {
  aiTranslate,
  createAiEngine,
  deepseekConfig,
  openaiConfig,
  openrouterConfig,
  parseArray,
  shouldRetryAiError,
  shouldSplitAiError,
  siliconflowConfig,
  splitAiBatches,
  systemPrompt,
  type AiConfig,
} from '../engines/ai';
import { createProviderGate } from '../providerGate';
import {
  createFakeHttp,
  createFakeSecrets,
  createTestLogger,
  jsonResponse,
  makeSettings,
  runWithClock,
} from './helpers';

function setup(handler: Parameters<typeof createFakeHttp>[0], settings = makeSettings()) {
  const clock = createManualClock(1000);
  const gate = createProviderGate({ clock });
  const http = createFakeHttp(handler);
  const { secrets, store } = createFakeSecrets();
  const { logger, buffer } = createTestLogger();
  const deps = {
    http,
    gate,
    secrets,
    getSettings: () => settings,
    clock,
    logger,
  };
  return { clock, gate, http, deps, settings, logger, buffer, secrets, store };
}

const config: AiConfig = {
  id: 'TestAI',
  provider: 'deepseek',
  url: 'https://ai.example/chat',
  key: 'test-key',
  model: 'model',
  timeoutMs: 100,
};

function chatResponse(content: string) {
  return jsonResponse({ choices: [{ message: { content } }] });
}

describe('AI translation configs and helpers', () => {
  it('builds provider configs with expected endpoints and headers', () => {
    const deepseek = deepseekConfig('k', 'deepseek-flash', 20000, false);
    expect(deepseek.url).toBe('https://api.deepseek.com/chat/completions');
    expect(deepseek.thinking).toBe('disabled');
    expect(deepseekConfig('k', '', 20000, true)).toMatchObject({
      model: 'deepseek-flash',
      thinking: 'enabled',
    });
    expect(siliconflowConfig('k', '', 1000)).toMatchObject({
      url: 'https://api.siliconflow.cn/v1/chat/completions',
      model: 'Qwen/Qwen3.5-9B',
    });
    const router = openrouterConfig('k', '', 1000);
    expect(router.url).toBe('https://openrouter.ai/api/v1/chat/completions');
    expect(router.model).toBe('openai/gpt-4o-mini');
    expect(router.extraHeaders).toEqual({
      'HTTP-Referer': 'https://github.com/Daizhouhui/Kissly',
      'X-Title': 'Kissly',
    });
  });

  it('validates OpenAI-compatible base URLs', () => {
    expect(() => openaiConfig('k', 'http://proxy.example.com/v1', 'm', 100)).toThrow(/https:\/\//);
    expect(() => openaiConfig('k', 'ftp://proxy.example.com/v1', 'm', 100)).toThrow(/https:\/\//);
    expect(openaiConfig('k', 'https://proxy.example.com/v1/', 'm', 100).url).toBe(
      'https://proxy.example.com/v1/chat/completions',
    );
    expect(openaiConfig('k', 'http://127.0.0.1:11434/v1', 'm', 100).url).toBe(
      'http://127.0.0.1:11434/v1/chat/completions',
    );
    expect(openaiConfig('k', '', '', 100)).toMatchObject({
      url: 'https://api.openai.com/v1/chat/completions',
      model: 'gpt-4o-mini',
    });
  });

  it('builds the system prompt with language and optional context', () => {
    const prompt = systemPrompt('zh-CN', 'My video');
    expect(prompt).toContain('Simplified Chinese');
    expect(prompt).toContain('Video title for context: My video');
    expect(systemPrompt('xx')).toContain('Translate every input line into xx.');
  });

  it('parses JSON arrays, fenced JSON and line lists', () => {
    expect(parseArray('["一","二"]', 2)).toEqual({ values: ['一', '二'], count: 2 });
    expect(parseArray('```json\n["一","二"]\n```', 2).values).toEqual(['一', '二']);
    expect(parseArray('1. 一\n2. 二', 2).values).toEqual(['一', '二']);
    expect(parseArray('["一"]', 2)).toEqual({ values: null, count: 1 });
    expect(parseArray('not an array', 2)).toEqual({ values: null, count: 1 });
  });

  it('treats a mismatching JSON array as a count mismatch without line realignment', () => {
    // A parseable JSON array whose length differs from expected is a count
    // mismatch: splitting prose lines would attach the wrong translation to a
    // cue, so the mismatch stays unresolved for the batch splitter to handle.
    expect(parseArray('["一","二","三"]', 2)).toEqual({ values: null, count: 3 });
    expect(parseArray('```json\n["一","二","三"]\n```', 2)).toEqual({
      values: null,
      count: 3,
    });
  });

  it('splits AI batches by item and character budget', () => {
    const texts = Array.from({ length: 20 }, (_, index) => `line${index}`);
    const batches = splitAiBatches(texts);
    expect(batches[0]).toHaveLength(18);
    expect(batches[1]).toHaveLength(2);
    const long = ['x'.repeat(1000), 'y'.repeat(700), 'z'];
    expect(splitAiBatches(long)).toHaveLength(2);
  });

  it('classifies retryable and splittable errors', () => {
    expect(shouldRetryAiError(AppError.network('t', { code: 'ETIMEDOUT' }))).toBe(false);
    expect(shouldRetryAiError(AppError.parse('m', { code: 'AI_COUNT_MISMATCH' }))).toBe(false);
    expect(shouldRetryAiError(AppError.network('500', { details: { status: 500 } }))).toBe(true);
    expect(shouldRetryAiError(AppError.network('429', { details: { status: 429 } }))).toBe(false);
    expect(shouldRetryAiError(new Error('network'))).toBe(true);
    expect(shouldSplitAiError(AppError.network('t', { code: 'ETIMEDOUT' }))).toBe(true);
    expect(shouldSplitAiError(AppError.parse('m', { code: 'AI_COUNT_MISMATCH' }))).toBe(true);
    expect(shouldSplitAiError(AppError.network('408', { details: { status: 408 } }))).toBe(true);
    expect(shouldSplitAiError(AppError.network('429', { details: { status: 429 } }))).toBe(false);
    expect(shouldSplitAiError(new Error('network'))).toBe(true);
  });
});

describe('AI translation request behavior', () => {
  it('does not retry or split permanent credential errors', async () => {
    const { clock, http, deps } = setup(() => jsonResponse('invalid key', 401));
    const result = await runWithClock(
      clock,
      aiTranslate(config, ['one', 'two'], 'en', 'zh-CN', deps),
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('HTTP_401');
    expect(http.calls).toHaveLength(1);
  });

  it('retries a temporary server error once', async () => {
    let calls = 0;
    const { clock, http, deps } = setup(() => {
      calls += 1;
      if (calls === 1) return jsonResponse('temporary', 500);
      return chatResponse('["一","二"]');
    });
    const result = await runWithClock(
      clock,
      aiTranslate(config, ['one', 'two'], 'en', 'zh-CN', deps),
    );
    expect(result).toEqual({ ok: true, value: ['一', '二'] });
    expect(http.calls).toHaveLength(2);
  });

  it('splits immediately on timeout and preserves line order', async () => {
    let calls = 0;
    const { clock, http, deps } = setup((_url, init) => {
      calls += 1;
      if (calls === 1) throw AppError.network('Request timed out', { code: 'ETIMEDOUT' });
      const body = init.body as { messages: Array<{ content: string }> };
      const texts = JSON.parse(body.messages[1].content) as string[];
      return chatResponse(JSON.stringify(texts.map((text) => `译:${text}`)));
    });
    const result = await runWithClock(
      clock,
      aiTranslate(config, ['one', 'two'], 'en', 'zh-CN', deps),
    );
    expect(result).toEqual({ ok: true, value: ['译:one', '译:two'] });
    expect(http.calls).toHaveLength(3);
  });

  it('splits immediately on a count mismatch', async () => {
    const { clock, http, deps } = setup((_url, init) => {
      const body = init.body as { messages: Array<{ content: string }> };
      const texts = JSON.parse(body.messages[1].content) as string[];
      if (texts.length > 1) return chatResponse('["少了一条"]');
      return chatResponse(JSON.stringify(texts.map((text) => `译:${text}`)));
    });
    const result = await runWithClock(
      clock,
      aiTranslate(config, ['one', 'two'], 'en', 'zh-CN', deps),
    );
    expect(result).toEqual({ ok: true, value: ['译:one', '译:two'] });
    expect(http.calls).toHaveLength(3);
  });

  it('forwards the abort signal to the HTTP request', async () => {
    const { clock, http, deps } = setup((_url, _init) => chatResponse(JSON.stringify(['译:one'])));
    const controller = new AbortController();
    const result = await runWithClock(
      clock,
      aiTranslate(config, ['one'], 'en', 'zh-CN', deps, undefined, controller.signal),
    );
    expect(result.ok).toBe(true);
    expect(http.calls[0].init.signal).toBe(controller.signal);
  });

  it('leaves 429 for the provider fallback chain', async () => {
    const { clock, http, gate, deps } = setup(() => jsonResponse('rate limited', 429));
    const result = await runWithClock(
      clock,
      aiTranslate(config, ['one', 'two'], 'en', 'zh-CN', deps),
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('HTTP_429');
    expect(http.calls).toHaveLength(1);
    expect(gate.isCoolingDown('deepseek')).toBe(true);
  });

  it('reports empty content and malformed JSON', async () => {
    const empty = setup(() => chatResponse('   '));
    const emptyResult = await runWithClock(
      empty.clock,
      aiTranslate(config, ['one'], 'en', 'zh-CN', empty.deps),
    );
    expect(emptyResult.ok).toBe(false);
    if (!emptyResult.ok) expect(emptyResult.error.code).toBe('AI_EMPTY_CONTENT');

    const malformed = setup(() => jsonResponse('not json'));
    const malformedResult = await runWithClock(
      malformed.clock,
      aiTranslate(config, ['one'], 'en', 'zh-CN', malformed.deps),
    );
    expect(malformedResult.ok).toBe(false);
    if (!malformedResult.ok) expect(malformedResult.error.code).toBe('PARSE_ERROR');
  });

  it('reads alternate response envelopes and fenced content', async () => {
    const output = setup(() => jsonResponse({ output: { text: '```json\n["一"]\n```' } }));
    const outputResult = await runWithClock(
      output.clock,
      aiTranslate(config, ['one'], 'en', 'zh-CN', output.deps),
    );
    expect(outputResult).toEqual({ ok: true, value: ['一'] });

    const result = setup(() => jsonResponse({ result: '["二"]' }));
    const resultValue = await runWithClock(
      result.clock,
      aiTranslate(config, ['one'], 'en', 'zh-CN', result.deps),
    );
    expect(resultValue).toEqual({ ok: true, value: ['二'] });
  });

  it('rejects a missing key before any request', async () => {
    const { clock, http, deps } = setup(() => chatResponse('["x"]'));
    const result = await runWithClock(
      clock,
      aiTranslate({ ...config, key: '' }, ['one'], 'en', 'zh-CN', deps),
    );
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.kind).toBe('auth');
      expect(result.error.code).toBe('MISSING_API_KEY');
    }
    expect(http.calls).toHaveLength(0);
  });
});

describe('AI engine credential injection and provider wiring', () => {
  it('reads the DeepSeek key from the injected secret store and sends thinking config', async () => {
    const settings = makeSettings({ deepseekModel: 'deepseek-flash', deepseekThinking: true });
    const { clock, http, deps, secrets } = setup((_url, init) => {
      const body = init.body as { messages: Array<{ content: string }> };
      const texts = JSON.parse(body.messages[1].content) as string[];
      return chatResponse(JSON.stringify(texts.map((text) => `译:${text}`)));
    }, settings);
    await secrets.setSecret('deepseek', 'fake-deepseek-key');
    const engine = createAiEngine('deepseek', deps);
    const result = await runWithClock(
      clock,
      engine.translate(['hello'], { contextTitle: 'Demo video' }),
    );
    expect(result).toEqual({ ok: true, value: ['译:hello'] });
    expect(http.calls).toHaveLength(1);
    const call = http.calls[0];
    expect(call.url).toBe('https://api.deepseek.com/chat/completions');
    expect(call.init.headers?.Authorization).toBe('Bearer fake-deepseek-key');
    const body = call.init.body as {
      model: string;
      stream: boolean;
      thinking?: { type: string };
      messages: Array<{ role: string; content: string }>;
    };
    expect(body.model).toBe('deepseek-flash');
    expect(body.stream).toBe(false);
    expect(body.thinking).toEqual({ type: 'enabled' });
    expect(body.messages[0].content).toContain('Video title for context: Demo video');
  });

  it('returns MISSING_API_KEY when the secret store has no key', async () => {
    const { clock, http, deps } = setup(() => chatResponse('["x"]'));
    const engine = createAiEngine('deepseek', deps);
    const result = await runWithClock(clock, engine.translate(['hello'], {}));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('MISSING_API_KEY');
    expect(http.calls).toHaveLength(0);
  });

  it('uses the active OpenAI-compatible profile endpoint and key', async () => {
    const settings = makeSettings({
      openaiProfiles: [
        { id: 'default', name: 'Default', baseUrl: 'https://api.openai.com/v1', model: 'm0' },
        { id: 'work', name: 'Work', baseUrl: 'https://proxy.example.com/v1', model: 'm1' },
      ],
      openaiProfileId: 'work',
    });
    const { clock, http, deps, secrets } = setup((_url, init) => {
      const body = init.body as { messages: Array<{ content: string }> };
      const texts = JSON.parse(body.messages[1].content) as string[];
      return chatResponse(JSON.stringify(texts.map((text) => `译:${text}`)));
    }, settings);
    await secrets.setSecret('openaiProfile-work', 'fake-openai-key');
    const engine = createAiEngine('openai', deps);
    const result = await runWithClock(clock, engine.translate(['hello'], {}));
    expect(result).toEqual({ ok: true, value: ['译:hello'] });
    expect(http.calls[0].url).toBe('https://proxy.example.com/v1/chat/completions');
    expect(http.calls[0].init.headers?.Authorization).toBe('Bearer fake-openai-key');
    expect((http.calls[0].init.body as { model: string }).model).toBe('m1');
  });

  it('rejects an invalid OpenAI base URL before requesting', async () => {
    const settings = makeSettings({
      openaiProfiles: [
        { id: 'default', name: 'Default', baseUrl: 'http://proxy.example.com/v1', model: 'm' },
      ],
      openaiProfileId: 'default',
    });
    const { clock, http, deps, secrets } = setup(() => chatResponse('["x"]'), settings);
    await secrets.setSecret('openaiProfile-default', 'fake-key');
    const engine = createAiEngine('openai', deps);
    const result = await runWithClock(clock, engine.translate(['hello'], {}));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('INVALID_BASE_URL');
    expect(http.calls).toHaveLength(0);
  });

  it('wires OpenRouter and SiliconFlow with their own keys and headers', async () => {
    const { clock, http, deps, secrets } = setup((_url, init) => {
      const body = init.body as { messages: Array<{ content: string }> };
      const texts = JSON.parse(body.messages[1].content) as string[];
      return chatResponse(JSON.stringify(texts.map((text) => `译:${text}`)));
    });
    await secrets.setSecret('openrouter', 'fake-or-key');
    await secrets.setSecret('siliconflow', 'fake-sf-key');
    const router = createAiEngine('openrouter', deps);
    const routerResult = await runWithClock(clock, router.translate(['a'], {}));
    expect(routerResult).toEqual({ ok: true, value: ['译:a'] });
    expect(http.calls[0].url).toBe('https://openrouter.ai/api/v1/chat/completions');
    expect(http.calls[0].init.headers?.['X-Title']).toBe('Kissly');
    expect(http.calls[0].init.headers?.['HTTP-Referer']).toContain('Daizhouhui/Kissly');

    const silicon = createAiEngine('siliconflow', deps);
    const siliconResult = await runWithClock(clock, silicon.translate(['b'], {}));
    expect(siliconResult).toEqual({ ok: true, value: ['译:b'] });
    expect(http.calls[1].url).toBe('https://api.siliconflow.cn/v1/chat/completions');
    expect(http.calls[1].init.headers?.Authorization).toBe('Bearer fake-sf-key');
  });

  it('returns empty output without a request for empty input', async () => {
    const { clock, http, deps } = setup(() => chatResponse('[]'));
    const engine = createAiEngine('deepseek', deps);
    expect(await runWithClock(clock, engine.translate([], {}))).toEqual({ ok: true, value: [] });
    expect(http.calls).toHaveLength(0);
  });
});
