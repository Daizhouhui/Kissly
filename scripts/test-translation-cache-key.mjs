import assert from 'node:assert/strict';

import {
  cueCacheKey,
  cueCacheKeyForProvider,
  providerCacheScope,
  titleCacheKey,
} from '../src/core/translate/cacheKey.ts';

let count = 0;
function check(name, fn) {
  fn();
  count += 1;
  console.log(`  ok ${count}. ${name}`);
}

const defaultProfile = {
  id: 'default',
  name: 'OpenAI 兼容',
  baseUrl: 'https://api.openai.com/v1',
  model: 'gpt-4o-mini',
};

const base = {
  provider: 'deepseek',
  deepseekModel: 'deepseek-flash',
  siliconflowModel: 'Qwen/Qwen3.5-9B',
  openrouterModel: 'openai/gpt-4o-mini',
  openaiProfiles: [defaultProfile],
  openaiProfileId: 'default',
};

check('the same provider and model reuse one cache scope', () => {
  assert.equal(providerCacheScope(base), providerCacheScope({ ...base }));
});

check('switching the DeepSeek model invalidates translated cues', () => {
  const before = cueCacheKey('vid', 'en', 'auto', 'zh-CN', base);
  const after = cueCacheKey('vid', 'en', 'auto', 'zh-CN', {
    ...base,
    deepseekModel: 'deepseek-reasoner',
  });
  assert.notEqual(before, after);
});

check('switching the source language invalidates translated cues', () => {
  const before = cueCacheKey('vid', 'en', 'auto', 'zh-CN', base);
  const after = cueCacheKey('vid', 'en', 'en', 'zh-CN', base);
  assert.notEqual(before, after);
});

check('switching the OpenAI endpoint invalidates the cache', () => {
  const before = providerCacheScope({
    ...base,
    provider: 'openai',
  });
  const after = providerCacheScope({
    ...base,
    provider: 'openai',
    openaiProfiles: [{ ...defaultProfile, baseUrl: 'https://example.com/v1' }],
  });
  assert.notEqual(before, after);
});

check('switching the OpenAI model invalidates the cache', () => {
  const before = providerCacheScope({ ...base, provider: 'openai' });
  const after = providerCacheScope({
    ...base,
    provider: 'openai',
    openaiProfiles: [{ ...defaultProfile, model: 'gpt-4.1-mini' }],
  });
  assert.notEqual(before, after);
});

check('switching the active OpenAI profile invalidates the cache', () => {
  const otherProfile = {
    id: 'other',
    name: '其他',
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
  assert.notEqual(before, after);
});

check('a trailing slash on the endpoint is treated as the same server', () => {
  assert.equal(
    providerCacheScope({ ...base, provider: 'openai' }),
    providerCacheScope({
      ...base,
      provider: 'openai',
      openaiProfiles: [
        { ...defaultProfile, baseUrl: 'https://api.openai.com/v1/' },
      ],
    })
  );
});

check('non-AI providers ignore model fields they never use', () => {
  assert.equal(
    providerCacheScope({ ...base, provider: 'google' }),
    providerCacheScope({
      ...base,
      provider: 'google',
      deepseekModel: 'something-else',
    })
  );
});

check('switching the OpenRouter model invalidates the cache', () => {
  const before = providerCacheScope({
    ...base,
    provider: 'openrouter',
  });
  const after = providerCacheScope({
    ...base,
    provider: 'openrouter',
    openrouterModel: 'deepseek/deepseek-reasoner',
  });
  assert.notEqual(before, after);
  assert.match(before, /^openrouter:/);
});

check('an explicit provider keeps the same cue key in auto mode', () => {
  const auto = cueCacheKeyForProvider('vid', 'en', 'auto', 'zh-CN', base, 'auto');
  const deepseek = cueCacheKeyForProvider(
    'vid',
    'en',
    'auto',
    'zh-CN',
    base,
    'deepseek'
  );
  const manualDeepseek = cueCacheKey('vid', 'en', 'auto', 'zh-CN', base);
  assert.ok(auto.includes(':auto:'));
  assert.equal(deepseek, manualDeepseek);
  assert.notEqual(auto, deepseek);
});

check('title cache keys include the provider/model scope', () => {
  const before = titleCacheKey('abc', 'zh-CN', base);
  const after = titleCacheKey('abc', 'zh-CN', {
    ...base,
    deepseekModel: 'deepseek-reasoner',
  });
  assert.notEqual(before, after);
  assert.ok(before.endsWith('|zh-CN|abc'));
});

check('automatic mode invalidates its alias cache when a model changes', () => {
  const automatic = {
    ...base,
    provider: 'auto',
    autoFreeOrder: ['microsoft'],
    autoPaidOrder: ['deepseek'],
  };
  const before = cueCacheKey('vid', 'en', 'auto', 'zh-CN', automatic);
  const after = cueCacheKey('vid', 'en', 'auto', 'zh-CN', {
    ...automatic,
    deepseekModel: 'deepseek-reasoner',
  });
  assert.notEqual(before, after);
});

check('automatic mode invalidates its alias cache when provider order changes', () => {
  const automatic = {
    ...base,
    provider: 'auto',
    autoFreeOrder: ['microsoft', 'google'],
    autoPaidOrder: ['deepseek', 'openrouter'],
  };
  const before = cueCacheKey('vid', 'en', 'auto', 'zh-CN', automatic);
  const after = cueCacheKey('vid', 'en', 'auto', 'zh-CN', {
    ...automatic,
    autoPaidOrder: ['openrouter', 'deepseek'],
  });
  assert.notEqual(before, after);
});

check('deepseek disabled thinking keeps the default namespace', () => {
  assert.equal(
    providerCacheScope(base),
    providerCacheScope({ ...base, deepseekThinking: false })
  );
});

check('deepseek thinking moves to its own cache namespace', () => {
  const before = providerCacheScope(base);
  const after = providerCacheScope({ ...base, deepseekThinking: true });
  assert.notEqual(before, after);
  assert.match(after, /:thinking$/);
});

check('automatic mode keeps thinking state in its alias cache scope', () => {
  const automatic = {
    ...base,
    provider: 'auto',
    autoFreeOrder: ['microsoft'],
    autoPaidOrder: ['deepseek'],
  };
  const before = cueCacheKey('vid', 'en', 'auto', 'zh-CN', automatic);
  const after = cueCacheKey('vid', 'en', 'auto', 'zh-CN', {
    ...automatic,
    deepseekThinking: true,
  });
  assert.notEqual(before, after);
});

console.log(`translation-cache-key: ${count} assertions passed`);