import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { register } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

register('./ts-resolve.mjs', import.meta.url);

const scriptDir = dirname(fileURLToPath(import.meta.url));
const mobileRoot = resolve(scriptDir, '..');

const { resolveSpeechOptions } = await import('../src/core/speechOptions.ts');
const { cueHasVocabularyWord, shouldRenderRichOverlay } = await import(
  '../src/core/srs.ts'
);
const { subtitleFontLabel, ORIGINAL_FONT_OPTIONS } = await import(
  '../src/ui/subtitleOptions.ts'
);

// K2：发音参数统一读取设置（默认值、口音、范围夹取、非法值回退）
assert.deepEqual(
  resolveSpeechOptions({ speechAccent: 'en-US', speechRate: 0.9, speechPitch: 1 }),
  { language: 'en-US', rate: 0.9, pitch: 1 }
);
assert.deepEqual(
  resolveSpeechOptions({ speechAccent: 'en-GB', speechRate: 1.25, speechPitch: 0.8 }),
  { language: 'en-GB', rate: 1.25, pitch: 0.8 }
);
assert.deepEqual(
  resolveSpeechOptions({ speechAccent: 'en-GB', speechRate: 9, speechPitch: 0 }),
  { language: 'en-GB', rate: 2, pitch: 0.5 }
);
assert.deepEqual(
  resolveSpeechOptions({
    speechAccent: 'xx',
    speechRate: Number.NaN,
    speechPitch: Number.NaN,
  }),
  { language: 'en-US', rate: 0.9, pitch: 1 }
);

// K3：生词命中检测与横屏富文本渲染判定
const vocabSet = new Set(['w:apples', 'w:love']);
assert.equal(cueHasVocabularyWord({ text: 'I love apples.', tokens: undefined }, vocabSet), true);
assert.equal(cueHasVocabularyWord({ text: 'Nothing here.', tokens: undefined }, vocabSet), false);
assert.equal(cueHasVocabularyWord({ text: 'I love apples.', tokens: undefined }, new Set()), false);

assert.equal(
  shouldRenderRichOverlay({
    karaokeHighlight: true,
    hasKaraokeStates: true,
    vocabularyHighlight: false,
    hasVocabularyHit: false,
  }),
  true
);
// 关键修复：关闭逐词高亮时，生词高亮仍应走 token 渲染
assert.equal(
  shouldRenderRichOverlay({
    karaokeHighlight: false,
    hasKaraokeStates: false,
    vocabularyHighlight: true,
    hasVocabularyHit: true,
  }),
  true
);
assert.equal(
  shouldRenderRichOverlay({
    karaokeHighlight: false,
    hasKaraokeStates: false,
    vocabularyHighlight: true,
    hasVocabularyHit: false,
  }),
  false
);
assert.equal(
  shouldRenderRichOverlay({
    karaokeHighlight: true,
    hasKaraokeStates: false,
    vocabularyHighlight: false,
    hasVocabularyHit: false,
  }),
  false
);

// K11：面板字体摘要按当前字体 id 取展示名
assert.equal(subtitleFontLabel(ORIGINAL_FONT_OPTIONS, 'rounded'), '圆角体');
assert.equal(subtitleFontLabel(ORIGINAL_FONT_OPTIONS, 'default'), '默认');
assert.equal(subtitleFontLabel(ORIGINAL_FONT_OPTIONS, 'unknown'), '默认');
assert.equal(subtitleFontLabel(ORIGINAL_FONT_OPTIONS, undefined), '默认');

// 源码守卫：三处朗读统一走 resolveSpeechOptions，面板与横屏渲染不再写死/耦合
const vocabularySource = readFileSync(resolve(mobileRoot, 'app/vocabulary.tsx'), 'utf8');
assert.ok(vocabularySource.includes('resolveSpeechOptions('));
assert.ok(!vocabularySource.includes("language: 'en-US', rate: 0.9"));
const playerSource =
  readFileSync(resolve(mobileRoot, 'app/player.tsx'), 'utf8') +
  '\n' +
  // 主设置面板已抽成独立组件，面板内的字体标签断言跟着组件走。
  readFileSync(resolve(mobileRoot, 'src/ui/player/PlayerMainSettingsPanel.tsx'), 'utf8') +
  '\n' +
  // 逐词/生词着色 2026-12 下沉到横屏字幕层，K3 的判定跟着组件走。
  readFileSync(resolve(mobileRoot, 'src/ui/player/OverlayCueTokens.tsx'), 'utf8');
assert.ok(playerSource.includes('Speech.speak(word, resolveSpeechOptions(settings))'));
assert.ok(playerSource.includes('shouldRenderRichOverlay('));
assert.ok(!playerSource.includes('settings.karaokeHighlight && activeKaraokeStates.length > 0'));
assert.ok(playerSource.includes('subtitleFontLabel(ORIGINAL_FONT_OPTIONS, settings.subtitle.originalFont)'));
const voiceSource = readFileSync(resolve(mobileRoot, 'app/settings/voice.tsx'), 'utf8');
assert.ok(voiceSource.includes('resolveSpeechOptions(settings)'));

console.log('test-switch-coverage-b2 passed');