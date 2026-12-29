import {
  AppError,
  createManualClock,
  createMemorySecretStore,
  createSecretsService,
} from '../../foundation';
import { createGoogleEngine, googleTarget } from '../engines/google';
import { GoogleShapeError, parseBatchResponse, splitBatches } from '../engines/googleBatch';
import { createGoogle2Engine, decodeGoogle2Text, encodeGoogle2Text } from '../engines/google2';
import {
  createMicrosoftEngine,
  microsoftTarget,
  parseMicrosoftResponse,
} from '../engines/microsoft';
import {
  createSystemEngine,
  isSystemTranslationAvailable,
  prepareSystemLanguagePack,
} from '../engines/system';
import type { SystemTranslateBridge } from '../engines/shared';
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
  const { secrets } = createFakeSecrets();
  const { logger, buffer } = createTestLogger();
  const deps = {
    http,
    gate,
    secrets,
    getSettings: () => settings,
    clock,
    logger,
  };
  return { clock, gate, http, deps, settings, logger, buffer };
}

describe('Microsoft translation engine', () => {
  it('maps target languages and batches by item and character budget', async () => {
    expect(microsoftTarget('zh-CN')).toBe('zh-Hans');
    expect(microsoftTarget('zh-TW')).toBe('zh-Hant');
    expect(microsoftTarget('xx')).toBe('xx');
    const { clock, http, deps } = setup((_url, init) => {
      const batch = JSON.parse(String(init.body)) as string[];
      return jsonResponse(batch.map((text) => ({ translations: [{ text: `译:${text}` }] })));
    });
    const engine = createMicrosoftEngine(deps);
    const texts = Array.from({ length: 13 }, (_, index) => `line${index}`);
    const result = await runWithClock(
      clock,
      engine.translate(texts, { from: 'auto', to: 'zh-CN' }),
    );
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value).toEqual(texts.map((text) => `译:${text}`));
    expect(http.calls).toHaveLength(2);
    expect(http.calls[0].url).toContain('from=&to=zh-Hans');
    expect(http.calls[0].url).toContain('isEnterpriseClient=false');
    expect(JSON.parse(String(http.calls[0].init.body))).toHaveLength(12);
    expect(JSON.parse(String(http.calls[1].init.body))).toHaveLength(1);
  });

  it('splits batches by character volume', async () => {
    const { clock, http, deps } = setup((_url, init) => {
      const batch = JSON.parse(String(init.body)) as string[];
      return jsonResponse(batch.map((text) => ({ text: `T:${text}` })));
    });
    const engine = createMicrosoftEngine(deps);
    const texts = ['x'.repeat(800), 'y'.repeat(200), 'z'];
    const result = await runWithClock(clock, engine.translate(texts, {}));
    expect(result.ok).toBe(true);
    expect(http.calls).toHaveLength(2);
  });

  it('parses all supported response shapes and rejects malformed payloads', () => {
    expect(
      parseMicrosoftResponse(
        JSON.stringify([
          { translations: [{ text: 'a' }] },
          { translation: { text: 'b' } },
          { text: 'c' },
          {},
        ]),
        4,
      ),
    ).toEqual(['a', 'b', 'c', '']);
    expect(() => parseMicrosoftResponse('not json', 1)).toThrow(AppError);
    expect(() => parseMicrosoftResponse('{"a":1}', 1)).toThrow(/unexpected payload/);
    expect(() => parseMicrosoftResponse('[{"text":"a"}]', 2)).toThrow(/2 inputs/);
  });

  it('retries transient 5xx once and succeeds', async () => {
    let calls = 0;
    const { clock, deps } = setup(() => {
      calls += 1;
      if (calls === 1) return jsonResponse('temporary', 500);
      return jsonResponse([{ translations: [{ text: 'ok' }] }]);
    });
    const engine = createMicrosoftEngine(deps);
    const result = await runWithClock(clock, engine.translate(['hello'], {}));
    expect(result).toEqual({ ok: true, value: ['ok'] });
    expect(calls).toBe(2);
  });

  it('does not retry permanent 4xx errors and cools down on 429', async () => {
    let calls = 0;
    const { clock, gate, deps } = setup(() => {
      calls += 1;
      return jsonResponse('unauthorized', 401);
    });
    const engine = createMicrosoftEngine(deps);
    const result = await runWithClock(clock, engine.translate(['hello'], {}));
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.kind).toBe('auth');
      expect(result.error.code).toBe('HTTP_401');
    }
    expect(calls).toBe(1);

    const limited = setup(() => jsonResponse('slow down', 429, { 'retry-after': '1' }));
    const limitedEngine = createMicrosoftEngine(limited.deps);
    const limitedResult = await runWithClock(limited.clock, limitedEngine.translate(['hi'], {}));
    expect(limitedResult.ok).toBe(false);
    expect(limited.gate.isCoolingDown('microsoft')).toBe(true);
    expect(limited.http.calls).toHaveLength(1);
    expect(gate.isCoolingDown('microsoft')).toBe(false);
  });

  it('returns an empty result without calling the network', async () => {
    const { clock, http, deps } = setup(() => jsonResponse([]));
    const engine = createMicrosoftEngine(deps);
    expect(await runWithClock(clock, engine.translate([], {}))).toEqual({ ok: true, value: [] });
    expect(http.calls).toHaveLength(0);
  });
});

describe('Google translation engine helpers', () => {
  it('splits batches by item cap and keeps order', () => {
    const input = Array.from({ length: 30 }, (_, index) => ({ index, text: `line ${index}` }));
    const batches = splitBatches(input);
    expect(batches.every((batch) => batch.length <= 12)).toBe(true);
    expect(batches.flat().map((item) => item.index)).toEqual(input.map((item) => item.index));
  });

  it('closes a batch before exceeding the character budget', () => {
    const input = [{ text: 'x'.repeat(1190) }, { text: 'y'.repeat(50) }, { text: 'z' }];
    const batches = splitBatches(input);
    expect(batches).toHaveLength(2);
    expect(batches[0]).toHaveLength(1);
    for (const batch of batches) {
      expect(batch.reduce((sum, item) => sum + item.text.length, 0)).toBeLessThanOrEqual(1200);
    }
  });

  it('parses plain strings and auto-detected pairs', () => {
    expect(parseBatchResponse('["你好","世界"]', 2)).toEqual(['你好', '世界']);
    expect(parseBatchResponse('[["你好","en"],["世界","en"]]', 2)).toEqual(['你好', '世界']);
    expect(parseBatchResponse('["a", 42, ["b","en"]]', 3)).toEqual(['a', '', 'b']);
  });

  it('raises a shape error for short or malformed payloads', () => {
    expect(() => parseBatchResponse('["只有一条"]', 2)).toThrow(GoogleShapeError);
    expect(() => parseBatchResponse('not json', 2)).toThrow(GoogleShapeError);
    expect(() => parseBatchResponse('{"a":1}', 2)).toThrow(GoogleShapeError);
  });
});

describe('Google translation engine', () => {
  it('maps target languages', () => {
    expect(googleTarget('zh-CN')).toBe('zh-CN');
    expect(googleTarget('zh-TW')).toBe('zh-TW');
    expect(googleTarget('xx')).toBe('xx');
  });

  it('sends one batched request and preserves blank cues', async () => {
    const { clock, http, deps } = setup((_url, init) => {
      const body = String(init.body);
      const count = body.split('&').length;
      return jsonResponse(Array.from({ length: count }, (_, index) => `译${index}`));
    });
    const engine = createGoogleEngine(deps);
    const result = await runWithClock(
      clock,
      engine.translate(['hello', '   ', 'world'], { from: 'en', to: 'zh-CN' }),
    );
    expect(result).toEqual({ ok: true, value: ['译0', '', '译1'] });
    expect(http.calls).toHaveLength(1);
    expect(http.calls[0].url).toContain('translate_a/t?client=gtx&sl=en&tl=zh-CN');
    expect(http.calls[0].init.method).toBe('POST');
    expect(http.calls[0].init.body).toBe('q=hello&q=world');
  });

  it('falls back to per-cue requests on a shape error', async () => {
    const { clock, http, deps } = setup((url) => {
      if (url.includes('translate_a/t')) return jsonResponse(['only-one']);
      const query = decodeURIComponent(url.split('q=')[1] ?? '');
      return jsonResponse([[[`译:${query}`, 'en']]]);
    });
    const engine = createGoogleEngine(deps);
    const result = await runWithClock(clock, engine.translate(['one', 'two'], {}));
    expect(result).toEqual({ ok: true, value: ['译:one', '译:two'] });
    expect(http.calls).toHaveLength(3);
    expect(http.calls[1].url).toContain('translate_a/single');
  });

  it('does not retry 429 and cools the provider down', async () => {
    const { clock, gate, http, deps } = setup(() => jsonResponse('rate limited', 429));
    const engine = createGoogleEngine(deps);
    const result = await runWithClock(clock, engine.translate(['hello'], {}));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('HTTP_429');
    expect(http.calls).toHaveLength(1);
    expect(gate.isCoolingDown('google')).toBe(true);
  });

  it('retries transient 5xx once', async () => {
    let calls = 0;
    const { clock, deps } = setup(() => {
      calls += 1;
      if (calls === 1) return jsonResponse('oops', 503);
      return jsonResponse(['ok']);
    });
    const engine = createGoogleEngine(deps);
    const result = await runWithClock(clock, engine.translate(['hello'], {}));
    expect(result).toEqual({ ok: true, value: ['ok'] });
    expect(calls).toBe(2);
  });

  it('reports empty single results and malformed single payloads', async () => {
    const empty = setup((url) =>
      url.includes('translate_a/t') ? jsonResponse(['x']) : jsonResponse([[]]),
    );
    const emptyEngine = createGoogleEngine(empty.deps);
    const emptyResult = await runWithClock(empty.clock, emptyEngine.translate(['a', 'b'], {}));
    expect(emptyResult.ok).toBe(false);
    if (!emptyResult.ok) expect(emptyResult.error.code).toBe('EMPTY_RESULT');

    const malformed = setup((url) =>
      url.includes('translate_a/t') ? jsonResponse(['x']) : jsonResponse('not json'),
    );
    const malformedEngine = createGoogleEngine(malformed.deps);
    const malformedResult = await runWithClock(
      malformed.clock,
      malformedEngine.translate(['a', 'b'], {}),
    );
    expect(malformedResult.ok).toBe(false);
    if (!malformedResult.ok) expect(malformedResult.error.code).toBe('PARSE_ERROR');
  });

  it('returns an empty result for empty or blank-only input', async () => {
    const { clock, http, deps } = setup(() => jsonResponse([]));
    const engine = createGoogleEngine(deps);
    expect(await runWithClock(clock, engine.translate([], {}))).toEqual({ ok: true, value: [] });
    expect(await runWithClock(clock, engine.translate(['  ', ''], {}))).toEqual({
      ok: true,
      value: ['', ''],
    });
    expect(http.calls).toHaveLength(0);
  });
});

describe('Google backup (google2) engine', () => {
  it('encodes and decodes HTML entities', () => {
    const raw = 'a & b < c > d "e" \'f\'';
    expect(decodeGoogle2Text(encodeGoogle2Text(raw))).toBe(raw);
    expect(decodeGoogle2Text('&#x4f60;&#22909;')).toBe('你好');
  });

  it('requires an injected API key', async () => {
    const { clock, http, deps } = setup(() => jsonResponse([]));
    const engine = createGoogle2Engine(deps);
    const result = await runWithClock(clock, engine.translate(['hello'], {}));
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.kind).toBe('auth');
      expect(result.error.code).toBe('MISSING_API_KEY');
    }
    expect(http.calls).toHaveLength(0);
  });

  it('sends the protobuf-style body with the injected key and decodes results', async () => {
    const { clock, http, deps } = setup((_url, init) => {
      const body = JSON.parse(String(init.body)) as [[string[], string, string], string];
      const texts = body[0][0];
      return jsonResponse([texts.map((text) => `译:${text}`)]);
    });
    const engine = createGoogle2Engine({ ...deps, google2ApiKey: 'public-preset-key' });
    const result = await runWithClock(
      clock,
      engine.translate(['a & b', 'c < d'], { from: 'auto', to: 'zh-CN' }),
    );
    expect(result).toEqual({ ok: true, value: ['译:a & b', '译:c < d'] });
    expect(http.calls).toHaveLength(1);
    expect(http.calls[0].url).toContain('translate-pa.googleapis.com');
    expect(http.calls[0].init.headers?.['X-Goog-API-Key']).toBe('public-preset-key');
    expect(JSON.parse(String(http.calls[0].init.body))).toEqual([
      [['a &amp; b', 'c &lt; d'], 'auto', 'zh-CN'],
      'wt_lib',
    ]);
  });

  it('batches at 12 items and maps errors', async () => {
    const { clock, http, deps } = setup((_url, init) => {
      const body = JSON.parse(String(init.body)) as [[string[], string, string], string];
      return jsonResponse([body[0][0].map((text) => `T:${text}`)]);
    });
    const engine = createGoogle2Engine({ ...deps, google2ApiKey: 'k' });
    const texts = Array.from({ length: 13 }, (_, index) => `line${index}`);
    const result = await runWithClock(clock, engine.translate(texts, {}));
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value).toEqual(texts.map((text) => `T:${text}`));
    expect(http.calls).toHaveLength(2);

    const failing = setup(() => jsonResponse('bad', 500));
    const failingEngine = createGoogle2Engine({ ...failing.deps, google2ApiKey: 'k' });
    const failed = await runWithClock(failing.clock, failingEngine.translate(['a'], {}));
    expect(failed.ok).toBe(false);
    if (!failed.ok) expect(failed.error.code).toBe('HTTP_500');

    const malformed = setup(() => jsonResponse('not json'));
    const malformedEngine = createGoogle2Engine({ ...malformed.deps, google2ApiKey: 'k' });
    const malformedResult = await runWithClock(
      malformed.clock,
      malformedEngine.translate(['a'], {}),
    );
    expect(malformedResult.ok).toBe(false);
    if (!malformedResult.ok) expect(malformedResult.error.code).toBe('PARSE_ERROR');

    const short = setup(() => jsonResponse([['only-one']]));
    const shortEngine = createGoogle2Engine({ ...short.deps, google2ApiKey: 'k' });
    const shortResult = await runWithClock(short.clock, shortEngine.translate(['a', 'b'], {}));
    expect(shortResult.ok).toBe(false);
    if (!shortResult.ok) expect(shortResult.error.code).toBe('COUNT_MISMATCH');
  });

  it('logs a warning when rate limited', async () => {
    const { clock, deps, buffer } = setup(() => jsonResponse('slow', 429));
    const engine = createGoogle2Engine({ ...deps, google2ApiKey: 'k' });
    const result = await runWithClock(clock, engine.translate(['a'], {}));
    expect(result.ok).toBe(false);
    expect(buffer.entries().some((entry) => entry.message === 'google2 rate limited')).toBe(true);
  });
});

describe('system (on-device) translation engine', () => {
  function fakeBridge(overrides: Partial<SystemTranslateBridge> = {}) {
    const calls: {
      prepare: Array<[string, string]>;
      translate: Array<[string[], string, string, number]>;
    } = {
      prepare: [],
      translate: [],
    };
    const bridge: SystemTranslateBridge = {
      isAvailable: async () => true,
      prepare: async (source, target) => {
        calls.prepare.push([source, target]);
      },
      translate: async (texts, source, target, timeoutMs) => {
        calls.translate.push([texts, source, target, timeoutMs]);
        return texts.map((text) => `本机:${text}`);
      },
      ...overrides,
    };
    return { bridge, calls };
  }

  it('prepares and translates with normalized language codes', async () => {
    const { bridge, calls } = fakeBridge();
    const { clock, deps } = setup(() => jsonResponse([]), makeSettings({ learningLang: 'ja' }));
    const engine = createSystemEngine({ ...deps, systemBridge: bridge });
    const result = await runWithClock(
      clock,
      engine.translate(['hello'], { from: 'auto', to: 'zh-TW' }),
    );
    expect(result).toEqual({ ok: true, value: ['本机:hello'] });
    expect(calls.prepare).toEqual([['ja', 'zh']]);
    expect(calls.translate).toEqual([[['hello'], 'ja', 'zh', 20000]]);
  });

  it('rejects unsupported languages before touching the bridge', async () => {
    const { bridge, calls } = fakeBridge();
    const { clock, deps } = setup(() => jsonResponse([]));
    const engine = createSystemEngine({ ...deps, systemBridge: bridge });
    const result = await runWithClock(
      clock,
      engine.translate(['hello'], { from: 'yue', to: 'zh-CN' }),
    );
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe('ERR_SYSTEM_LANGUAGE');
      expect(result.error.details?.languageTag).toBe('yue');
      expect(result.error.details?.field).toBe('source');
    }
    expect(calls.prepare).toHaveLength(0);
  });

  it('reports a missing bridge and empty input', async () => {
    const { clock, deps } = setup(() => jsonResponse([]));
    const engine = createSystemEngine(deps);
    expect(await runWithClock(clock, engine.translate([], {}))).toEqual({ ok: true, value: [] });
    const result = await runWithClock(clock, engine.translate(['hello'], {}));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('SYSTEM_UNAVAILABLE');
  });

  it('reports a present-but-unavailable bridge as not ready', async () => {
    const { bridge } = fakeBridge({ isAvailable: async () => false });
    const { clock, deps } = setup(() => jsonResponse([]));
    const engine = createSystemEngine({ ...deps, systemBridge: bridge });
    const result = await runWithClock(clock, engine.translate(['hello'], {}));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('SYSTEM_NOT_READY');
  });

  it('times out a stalled model preparation', async () => {
    const { bridge } = fakeBridge({
      prepare: () => new Promise<void>(() => {}),
    });
    const { clock, deps } = setup(() => jsonResponse([]));
    const engine = createSystemEngine({ ...deps, systemBridge: bridge });
    const result = await runWithClock(clock, engine.translate(['hello'], { timeoutMs: 1000 }));
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe('ETIMEDOUT');
      expect(result.error.message).toMatch(/preparation timed out/);
    }
  });

  it('maps bridge failures to AppError', async () => {
    const { bridge } = fakeBridge({
      translate: async () => {
        throw new Error('native crash');
      },
    });
    const { clock, deps } = setup(() => jsonResponse([]));
    const engine = createSystemEngine({ ...deps, systemBridge: bridge });
    const result = await runWithClock(clock, engine.translate(['hello'], {}));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.message).toMatch(/native crash/);
  });

  it('checks availability and prepares language packs', async () => {
    const { bridge } = fakeBridge();
    const { deps } = setup(() => jsonResponse([]), makeSettings({ learningLang: 'ja' }));
    expect(await isSystemTranslationAvailable({ systemBridge: bridge })).toBe(true);
    expect(await isSystemTranslationAvailable({})).toBe(false);
    expect(
      await isSystemTranslationAvailable({
        systemBridge: fakeBridge({
          isAvailable: async () => {
            throw new Error('no native');
          },
        }).bridge,
        logger: deps.logger,
      }),
    ).toBe(false);
    expect(
      await prepareSystemLanguagePack({ ...deps, systemBridge: bridge }, 'auto', 'zh-CN'),
    ).toEqual({
      ok: true,
      value: undefined,
    });
    const unsupported = await prepareSystemLanguagePack(
      { ...deps, systemBridge: bridge },
      'yue',
      'zh-CN',
    );
    expect(unsupported.ok).toBe(false);
    const missing = await prepareSystemLanguagePack(deps, 'en', 'zh-CN');
    expect(missing.ok).toBe(false);
    if (!missing.ok) expect(missing.error.code).toBe('SYSTEM_UNAVAILABLE');
  });

  it('works with a real memory secret store and empty secrets', async () => {
    const secrets = createSecretsService(createMemorySecretStore());
    expect(await secrets.getSecret('deepseek')).toBe('');
  });
});
