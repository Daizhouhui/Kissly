import {
  cueCacheKey,
  cueCacheKeyForProvider,
  providerCacheScope,
  titleCacheKey,
} from '../cache/cacheKey';

const defaultProfile = {
  id: 'default',
  name: 'OpenAI Compatible',
  baseUrl: 'https://api.openai.com/v1',
  model: 'gpt-4o-mini',
};

const base = {
  provider: 'deepseek' as const,
  deepseekModel: 'deepseek-flash',
  siliconflowModel: 'Qwen/Qwen3.5-9B',
  openrouterModel: 'openai/gpt-4o-mini',
  openaiProfiles: [defaultProfile],
  openaiProfileId: 'default',
};

describe('translation cache keys', () => {
  it('reuses one scope for the same provider and model', () => {
    expect(providerCacheScope(base)).toBe(providerCacheScope({ ...base }));
  });

  it('invalidates when the DeepSeek model changes', () => {
    expect(cueCacheKey('vid', 'en', 'auto', 'zh-CN', base)).not.toBe(
      cueCacheKey('vid', 'en', 'auto', 'zh-CN', { ...base, deepseekModel: 'deepseek-reasoner' }),
    );
  });

  it('invalidates when the source language changes', () => {
    expect(cueCacheKey('vid', 'en', 'auto', 'zh-CN', base)).not.toBe(
      cueCacheKey('vid', 'en', 'en', 'zh-CN', base),
    );
  });

  it('invalidates when the OpenAI endpoint or model changes', () => {
    const before = providerCacheScope({ ...base, provider: 'openai' });
    expect(
      providerCacheScope({
        ...base,
        provider: 'openai',
        openaiProfiles: [{ ...defaultProfile, baseUrl: 'https://example.com/v1' }],
      }),
    ).not.toBe(before);
    expect(
      providerCacheScope({
        ...base,
        provider: 'openai',
        openaiProfiles: [{ ...defaultProfile, model: 'gpt-4.1-mini' }],
      }),
    ).not.toBe(before);
  });

  it('invalidates when the active OpenAI profile changes', () => {
    const otherProfile = {
      id: 'other',
      name: 'Other',
      baseUrl: 'https://other.example.com/v1',
      model: 'gpt-4.1-mini',
    };
    const before = providerCacheScope({
      ...base,
      provider: 'openai',
      openaiProfiles: [defaultProfile, otherProfile],
      openaiProfileId: 'default',
    });
    const after = providerCacheScope({
      ...base,
      provider: 'openai',
      openaiProfiles: [defaultProfile, otherProfile],
      openaiProfileId: 'other',
    });
    expect(after).not.toBe(before);
  });

  it('treats a trailing slash as the same server', () => {
    expect(providerCacheScope({ ...base, provider: 'openai' })).toBe(
      providerCacheScope({
        ...base,
        provider: 'openai',
        openaiProfiles: [{ ...defaultProfile, baseUrl: 'https://api.openai.com/v1/' }],
      }),
    );
  });

  it('ignores model fields for non-AI providers', () => {
    expect(providerCacheScope({ ...base, provider: 'google' })).toBe(
      providerCacheScope({ ...base, provider: 'google', deepseekModel: 'something-else' }),
    );
  });

  it('invalidates when the OpenRouter model changes', () => {
    const before = providerCacheScope({ ...base, provider: 'openrouter' });
    const after = providerCacheScope({
      ...base,
      provider: 'openrouter',
      openrouterModel: 'deepseek/deepseek-reasoner',
    });
    expect(after).not.toBe(before);
    expect(before).toMatch(/^openrouter:/);
  });

  it('keeps the same cue key for an explicit provider in auto mode', () => {
    const auto = cueCacheKeyForProvider('vid', 'en', 'auto', 'zh-CN', base, 'auto');
    const deepseek = cueCacheKeyForProvider('vid', 'en', 'auto', 'zh-CN', base, 'deepseek');
    const manualDeepseek = cueCacheKey('vid', 'en', 'auto', 'zh-CN', base);
    expect(auto).toContain(':auto:');
    expect(deepseek).toBe(manualDeepseek);
    expect(auto).not.toBe(deepseek);
  });

  it('includes provider/model scope in title cache keys', () => {
    const before = titleCacheKey('abc', 'zh-CN', base);
    const after = titleCacheKey('abc', 'zh-CN', { ...base, deepseekModel: 'deepseek-reasoner' });
    expect(after).not.toBe(before);
    expect(before.endsWith('|zh-CN|abc')).toBe(true);
  });

  it('invalidates auto alias cache when a model or order changes', () => {
    const automatic = {
      ...base,
      provider: 'auto' as const,
      autoFreeOrder: ['microsoft' as const],
      autoPaidOrder: ['deepseek' as const],
    };
    const before = cueCacheKey('vid', 'en', 'auto', 'zh-CN', automatic);
    expect(
      cueCacheKey('vid', 'en', 'auto', 'zh-CN', {
        ...automatic,
        deepseekModel: 'deepseek-reasoner',
      }),
    ).not.toBe(before);
    expect(
      cueCacheKey('vid', 'en', 'auto', 'zh-CN', {
        ...automatic,
        autoPaidOrder: ['openrouter', 'deepseek'],
      }),
    ).not.toBe(before);
  });

  it('moves DeepSeek thinking into its own namespace', () => {
    expect(providerCacheScope(base)).toBe(providerCacheScope({ ...base, deepseekThinking: false }));
    const thinking = providerCacheScope({ ...base, deepseekThinking: true });
    expect(thinking).not.toBe(providerCacheScope(base));
    expect(thinking).toMatch(/:thinking$/);
    const automatic = {
      ...base,
      provider: 'auto' as const,
      autoFreeOrder: ['microsoft' as const],
      autoPaidOrder: ['deepseek' as const],
    };
    expect(
      cueCacheKey('vid', 'en', 'auto', 'zh-CN', { ...automatic, deepseekThinking: true }),
    ).not.toBe(cueCacheKey('vid', 'en', 'auto', 'zh-CN', automatic));
  });
});
