import assert from 'node:assert/strict';

import {
  resolveTitleTranslationState,
  shouldTranslateTitles,
} from '../src/core/feedPolicy.ts';
import {
  REQUEST_TIMEOUT_OPTIONS,
  normalizeRequestTimeoutMs,
  resolveRequestTimeoutMs,
} from '../src/core/requestTimeout.ts';
import {
  resolveSegmentationProvider,
  resolveWordDetailProviderOrder,
} from '../src/core/translate/autoOrder.ts';

let count = 0;
function check(name, fn) {
  fn();
  count += 1;
  console.log(`  ok ${count}. ${name}`);
}

check('title translation state covers 4 switch/mode combinations', () => {
  const onBilingual = resolveTitleTranslationState({
    translateTitles: true,
    titleTranslationMode: 'bilingual',
  });
  assert.deepEqual(onBilingual, {
    effective: true,
    mode: 'bilingual',
    labelKey: '双语对照',
  });

  const onTranslation = resolveTitleTranslationState({
    translateTitles: true,
    titleTranslationMode: 'translation',
  });
  assert.deepEqual(onTranslation, {
    effective: true,
    mode: 'translation',
    labelKey: '仅显示译文',
  });

  const onNone = resolveTitleTranslationState({
    translateTitles: true,
    titleTranslationMode: 'none',
  });
  assert.deepEqual(onNone, {
    effective: false,
    mode: 'none',
    labelKey: '不翻译',
  });

  const offBilingual = resolveTitleTranslationState({
    translateTitles: false,
    titleTranslationMode: 'bilingual',
  });
  assert.deepEqual(offBilingual, {
    effective: false,
    mode: 'bilingual',
    labelKey: '不翻译',
  });

  const offTranslation = resolveTitleTranslationState({
    translateTitles: false,
    titleTranslationMode: 'translation',
  });
  assert.equal(offTranslation.effective, false);
  assert.equal(offTranslation.labelKey, '不翻译');

  const legacyAuto = resolveTitleTranslationState({
    translateTitles: true,
    titleTranslationMode: 'auto',
  });
  assert.deepEqual(legacyAuto, {
    effective: true,
    mode: 'bilingual',
    labelKey: '双语对照',
  });

  assert.equal(
    shouldTranslateTitles({ translateTitles: true, titleTranslationMode: 'bilingual' }),
    true
  );
  assert.equal(
    shouldTranslateTitles({ translateTitles: false, titleTranslationMode: 'bilingual' }),
    false
  );
});

check('request timeout getter clamps and keeps the 4 UI options', () => {
  assert.deepEqual([...REQUEST_TIMEOUT_OPTIONS], [10000, 20000, 30000, 60000]);
  assert.equal(resolveRequestTimeoutMs({}), 20000);
  assert.equal(resolveRequestTimeoutMs({ requestTimeoutMs: Number.NaN }), 20000);
  assert.equal(resolveRequestTimeoutMs({ requestTimeoutMs: -1 }), 5000);
  assert.equal(resolveRequestTimeoutMs({ requestTimeoutMs: 5000 }), 5000);
  assert.equal(resolveRequestTimeoutMs({ requestTimeoutMs: 15000 }), 15000);
  assert.equal(resolveRequestTimeoutMs({ requestTimeoutMs: 60000 }), 60000);
  assert.equal(resolveRequestTimeoutMs({ requestTimeoutMs: 999999 }), 120000);
  assert.equal(normalizeRequestTimeoutMs(12345.6), 12346);
});

check('AI segmentation only uses the explicitly selected AI provider', () => {
  assert.equal(resolveSegmentationProvider({ provider: 'deepseek' }), 'deepseek');
  assert.equal(resolveSegmentationProvider({ provider: 'siliconflow' }), 'siliconflow');
  assert.equal(resolveSegmentationProvider({ provider: 'openrouter' }), 'openrouter');
  assert.equal(resolveSegmentationProvider({ provider: 'openai' }), 'openai');
  assert.equal(resolveSegmentationProvider({ provider: 'auto' }), null);
  assert.equal(resolveSegmentationProvider({ provider: 'google' }), null);
  assert.equal(resolveSegmentationProvider({ provider: 'microsoft' }), null);
  assert.equal(resolveSegmentationProvider({ provider: 'system' }), null);
});

check('AI word detail keeps explicit engine first then paid order', () => {
  assert.deepEqual(
    resolveWordDetailProviderOrder({
      provider: 'deepseek',
      autoPaidOrder: ['openai', 'deepseek', 'openrouter', 'siliconflow'],
    }),
    ['deepseek', 'openai', 'openrouter', 'siliconflow']
  );
  assert.deepEqual(
    resolveWordDetailProviderOrder({
      provider: 'google',
      autoPaidOrder: ['openrouter', 'deepseek'],
    }),
    ['openrouter', 'deepseek', 'siliconflow', 'openai']
  );
  assert.deepEqual(
    resolveWordDetailProviderOrder({
      provider: 'auto',
      autoPaidOrder: ['siliconflow', 'openai', 'deepseek', 'openrouter'],
    }),
    ['siliconflow', 'openai', 'deepseek', 'openrouter']
  );
});

console.log(`b4-settings-ai: ${count} checks passed`);