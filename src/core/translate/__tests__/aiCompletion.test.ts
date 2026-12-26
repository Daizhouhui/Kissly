import { createManualClock } from '../../foundation';
import { createAiCompletion } from '../aiCompletion';
import { aiRawCompletion, deepseekConfig } from '../engines/ai';
import { createProviderGate } from '../providerGate';
import type { TranslationSettings } from '../types';
import {
  createFakeHttp,
  createFakeSecrets,
  createTestLogger,
  jsonResponse,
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
  const { secrets } = createFakeSecrets();
  const { logger, buffer } = createTestLogger();
  const settings = makeSettings(settingsOverrides);
  const deps = {
    http,
    gate,
    secrets,
    getSettings: () => settings,
    clock,
    logger,
  };
  return { clock, gate, http, deps, settings, logger, buffer, secrets };
}

describe('translation AI completion helper', () => {
  it('uses the explicit provider order and strips fenced content', async () => {
    const { clock, http, deps, secrets } = setup(() =>
      chatResponse('```json\n{"ok":true}\n```'),
    );
    await secrets.setSecret('deepseek', 'fake-key');
    const completion = createAiCompletion(deps);
    const result = await runWithClock(
      clock,
      completion.complete({
        system: 'system prompt',
        user: 'user prompt',
        temperature: 0.3,
        providerOrder: ['deepseek'],
      }),
    );
    expect(result).toEqual({ ok: true, value: '{"ok":true}' });
    expect(http.calls).toHaveLength(1);
    expect(http.calls[0].url).toBe('https://api.deepseek.com/chat/completions');
    const body = http.calls[0].init.body as {
      temperature: number;
      messages: Array<{ role: string; content: string }>;
    };
    expect(body.temperature).toBe(0.3);
    expect(body.messages).toEqual([
      { role: 'system', content: 'system prompt' },
      { role: 'user', content: 'user prompt' },
    ]);
  });

  it('falls back through the default word-detail provider order', async () => {
    const { clock, http, deps, secrets } = setup((_url, init) => {
      const body = init.body as { model: string };
      return chatResponse(`model:${body.model}`);
    });
    await secrets.setSecret('siliconflow', 'fake-sf-key');
    const completion = createAiCompletion(deps);
    const result = await runWithClock(
      clock,
      completion.complete({ system: 's', user: 'u' }),
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value).toContain('model:Qwen/Qwen3.5-9B');
    expect(http.calls[0].url).toBe('https://api.siliconflow.cn/v1/chat/completions');
    expect(http.calls[0].init.headers?.Authorization).toBe('Bearer fake-sf-key');
  });

  it('resolves the active OpenAI-compatible profile key and endpoint', async () => {
    const settings = makeSettings({
      provider: 'openai',
      openaiProfiles: [
        { id: 'default', name: 'Default', baseUrl: 'https://api.openai.com/v1', model: 'm0' },
        { id: 'work', name: 'Work', baseUrl: 'https://proxy.example.com/v1', model: 'm1' },
      ],
      openaiProfileId: 'work',
    });
    const { clock, http, deps, secrets } = setup(() => chatResponse('detail'), settings);
    await secrets.setSecret('openaiProfile-work', 'fake-openai-key');
    const completion = createAiCompletion(deps);
    const result = await runWithClock(
      clock,
      completion.complete({ system: 's', user: 'u', providerOrder: ['openai'] }),
    );
    expect(result).toEqual({ ok: true, value: 'detail' });
    expect(http.calls[0].url).toBe('https://proxy.example.com/v1/chat/completions');
    expect(http.calls[0].init.headers?.Authorization).toBe('Bearer fake-openai-key');
    expect((http.calls[0].init.body as { model: string }).model).toBe('m1');
  });

  it('reports provider availability without making a request', async () => {
    const { clock, http, deps, secrets } = setup(() => chatResponse('x'));
    const completion = createAiCompletion(deps);
    expect(await completion.hasProvider()).toBe(false);
    expect(await completion.hasProvider([])).toBe(false);
    await secrets.setSecret('openrouter', 'fake-or-key');
    expect(await completion.hasProvider()).toBe(true);
    expect(await completion.hasProvider(['deepseek'])).toBe(false);
    expect(await completion.hasProvider(['deepseek', 'openrouter'])).toBe(true);
    expect(http.calls).toHaveLength(0);
    expect(clock.now()).toBe(1000);
  });

  it('returns typed errors when no provider is configured', async () => {
    const { clock, deps } = setup(() => chatResponse('x'));
    const completion = createAiCompletion(deps);
    const emptyOrder = await runWithClock(
      clock,
      completion.complete({ system: 's', user: 'u', providerOrder: [] }),
    );
    expect(emptyOrder.ok).toBe(false);
    if (!emptyOrder.ok) expect(emptyOrder.error.code).toBe('NO_AI_PROVIDER');

    const missingKey = await runWithClock(
      clock,
      completion.complete({ system: 's', user: 'u', providerOrder: ['deepseek'] }),
    );
    expect(missingKey.ok).toBe(false);
    if (!missingKey.ok) expect(missingKey.error.code).toBe('MISSING_API_KEY');
  });

  it('shares the provider gate and surfaces HTTP errors', async () => {
    const { clock, gate, deps, secrets } = setup(() => jsonResponse('rate limited', 429));
    await secrets.setSecret('deepseek', 'fake-key');
    const completion = createAiCompletion(deps);
    const result = await runWithClock(
      clock,
      completion.complete({ system: 's', user: 'u', providerOrder: ['deepseek'] }),
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('HTTP_429');
    expect(gate.isCoolingDown('deepseek')).toBe(true);
  });
});

describe('translation aiRawCompletion', () => {
  it('returns typed errors for missing key, HTTP failure, malformed JSON and empty content', async () => {
    const { clock, deps, secrets } = setup(() => jsonResponse('bad', 500));
    await secrets.setSecret('deepseek', 'fake-key');
    const config = deepseekConfig('fake-key', 'deepseek-flash', 1000, false);

    const missing = await runWithClock(
      clock,
      aiRawCompletion({ ...config, key: '' }, 's', 'u', 0.1, deps),
    );
    expect(missing.ok).toBe(false);
    if (!missing.ok) expect(missing.error.code).toBe('MISSING_API_KEY');

    const httpError = await runWithClock(
      clock,
      aiRawCompletion(config, 's', 'u', 0.1, deps),
    );
    expect(httpError.ok).toBe(false);
    if (!httpError.ok) expect(httpError.error.code).toBe('HTTP_500');

    const malformedSetup = setup(() => jsonResponse('not json'));
    await malformedSetup.secrets.setSecret('deepseek', 'fake-key');
    const malformed = await runWithClock(
      malformedSetup.clock,
      aiRawCompletion(config, 's', 'u', 0.1, malformedSetup.deps),
    );
    expect(malformed.ok).toBe(false);
    if (!malformed.ok) expect(malformed.error.code).toBe('PARSE_ERROR');

    const emptySetup = setup(() => chatResponse('   '));
    await emptySetup.secrets.setSecret('deepseek', 'fake-key');
    const empty = await runWithClock(
      emptySetup.clock,
      aiRawCompletion(config, 's', 'u', 0.1, emptySetup.deps),
    );
    expect(empty.ok).toBe(false);
    if (!empty.ok) expect(empty.error.code).toBe('AI_EMPTY_CONTENT');
  });
});
