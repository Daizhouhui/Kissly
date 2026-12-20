import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import ts from 'typescript';

const scriptDir = dirname(fileURLToPath(import.meta.url));

const cache = new Map();
function loadTs(file) {
  const absolute = resolve(file);
  if (cache.has(absolute)) return cache.get(absolute);
  const compiled = ts.transpileModule(readFileSync(absolute, 'utf8'), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
  }).outputText;
  const module = { exports: {} };
  cache.set(absolute, module.exports);
  const requireModule = (id) => {
    if (id.startsWith('.')) return loadTs(resolve(dirname(absolute), `${id}.ts`));
    throw new Error(`Unexpected import: ${id}`);
  };
  vm.runInNewContext(compiled, {
    module,
    exports: module.exports,
    console,
    require: requireModule,
  });
  cache.set(absolute, module.exports);
  return module.exports;
}

const { DEFAULT_SETTINGS } = loadTs(resolve(scriptDir, '../src/core/defaults.ts'));
const { normalizeSettings } = loadTs(
  resolve(scriptDir, '../src/core/settingsNormalize.ts')
);

const dirty = {
  ...DEFAULT_SETTINGS,
  sourceLang: 'not-a-language',
  targetLang: null,
  learningLang: 'xx',
  provider: 'broken-engine',
  titleTranslationMode: 'broken',
  defaultTab: 'broken',
  discoverLayout: 'broken',
  theme: 'broken',
  themeAccent: 'broken',
  speechRate: Number.NaN,
  speechPitch: 99,
  speechAccent: 'broken',
  requestTimeoutMs: -1,
  wordAiDetailConfirmed: 'yes',
  updateUsePreview: 'yes',
  deepseekModel: '',
  deepseekThinking: 'yes',
  customSubtitleTemplates: [
    {
      id: 'dup',
      name: ' 我的样式 ',
      patch: { ...DEFAULT_SETTINGS.subtitle, originalColor: 'pink' },
    },
    { id: 'dup', name: '', patch: { fontSize: 'oops' } },
    'bad',
  ],
  subtitle: {
    ...DEFAULT_SETTINGS.subtitle,
    fontSize: 999,
    listeningFontSize: 999,
    landscapeFontSize: 1,
    mode: 'broken',
    landscapePosition: 'broken',
    backgroundOpacity: 2,
    scrollMode: 'broken',
    sentenceMode: 'broken',
    originalFont: 'broken',
    translationFont: 'broken',
    originalWeight: 'broken',
    translationWeight: 'broken',
    originalColor: 'broken',
    translationColor: 'broken',
    listeningOriginalMode: 'broken',
    listeningTranslationMode: 'broken',
    repeatCount: 0,
    repeatInterval: 99,
  },
};

const fixed = normalizeSettings(dirty);

assert.equal(fixed.sourceLang, DEFAULT_SETTINGS.sourceLang);
assert.equal(fixed.targetLang, DEFAULT_SETTINGS.targetLang);
assert.equal(fixed.learningLang, DEFAULT_SETTINGS.learningLang);
assert.equal(fixed.provider, DEFAULT_SETTINGS.provider);
assert.equal(fixed.titleTranslationMode, DEFAULT_SETTINGS.titleTranslationMode);
assert.equal(fixed.defaultTab, DEFAULT_SETTINGS.defaultTab);
assert.equal(fixed.discoverLayout, DEFAULT_SETTINGS.discoverLayout);
assert.equal(fixed.theme, DEFAULT_SETTINGS.theme);
assert.equal(fixed.themeAccent, DEFAULT_SETTINGS.themeAccent);
assert.equal(fixed.speechRate, DEFAULT_SETTINGS.speechRate);
assert.equal(fixed.speechPitch, 2);
assert.equal(fixed.speechAccent, DEFAULT_SETTINGS.speechAccent);
assert.equal(fixed.requestTimeoutMs, 5000);
assert.equal(fixed.wordAiDetailConfirmed, false);
assert.equal(fixed.updateUsePreview, false);
assert.equal(
  normalizeSettings({ ...DEFAULT_SETTINGS, updateUsePreview: true }).updateUsePreview,
  true
);
assert.equal(fixed.deepseekModel, DEFAULT_SETTINGS.deepseekModel);
assert.equal(fixed.deepseekThinking, false);

assert.equal(fixed.subtitle.fontSize, 28);
assert.equal(fixed.subtitle.listeningFontSize, 28);
assert.equal(fixed.subtitle.landscapeFontSize, 14);
assert.equal(fixed.subtitle.mode, DEFAULT_SETTINGS.subtitle.mode);
assert.equal(fixed.subtitle.landscapePosition, DEFAULT_SETTINGS.subtitle.landscapePosition);
assert.equal('position' in fixed.subtitle, false);
assert.equal(fixed.subtitle.backgroundOpacity, 1);
assert.equal(fixed.subtitle.scrollMode, DEFAULT_SETTINGS.subtitle.scrollMode);
assert.equal(fixed.subtitle.sentenceMode, DEFAULT_SETTINGS.subtitle.sentenceMode);
assert.equal(fixed.subtitle.originalFont, DEFAULT_SETTINGS.subtitle.originalFont);
assert.equal(fixed.subtitle.translationFont, DEFAULT_SETTINGS.subtitle.translationFont);
assert.equal(fixed.subtitle.originalWeight, DEFAULT_SETTINGS.subtitle.originalWeight);
assert.equal(fixed.subtitle.translationWeight, DEFAULT_SETTINGS.subtitle.translationWeight);
assert.equal(fixed.subtitle.originalColor, 'auto');
assert.equal(fixed.subtitle.translationColor, 'auto');
assert.equal(fixed.customSubtitleTemplates.length, 2);
assert.equal(fixed.customSubtitleTemplates[0].name, '我的样式');
assert.equal(fixed.customSubtitleTemplates[0].patch.originalColor, 'pink');
assert.notEqual(
  fixed.customSubtitleTemplates[1].id,
  fixed.customSubtitleTemplates[0].id
);
assert.equal(fixed.customSubtitleTemplates[1].name, '自定义模板 2');
assert.equal(fixed.customSubtitleTemplates[1].patch.fontSize, 20);
assert.equal(
  normalizeSettings({
    ...DEFAULT_SETTINGS,
    customSubtitleTemplates: undefined,
  }).customSubtitleTemplates.length,
  0
);
assert.equal('originalTiming' in fixed.subtitle, false);
assert.equal(
  fixed.subtitle.listeningOriginalMode,
  DEFAULT_SETTINGS.subtitle.listeningOriginalMode
);
assert.equal(
  fixed.subtitle.listeningTranslationMode,
  DEFAULT_SETTINGS.subtitle.listeningTranslationMode
);
assert.equal(fixed.subtitle.repeatCount, 1);
assert.equal(fixed.subtitle.repeatInterval, 10);

const withLandscapePosition = (landscapePosition) =>
  normalizeSettings({
    ...DEFAULT_SETTINGS,
    subtitle: { ...DEFAULT_SETTINGS.subtitle, landscapePosition },
  }).subtitle.landscapePosition;
assert.equal(withLandscapePosition(0), 0);
assert.equal(withLandscapePosition(1), 1);
assert.equal(withLandscapePosition(0.37), 0.37);
assert.equal(withLandscapePosition(9), 1);
assert.equal(withLandscapePosition(-1), 0);
assert.equal(withLandscapePosition('top'), 0);
assert.equal(withLandscapePosition('bottom'), 1);

// 旧版 subtitle.position（连续值或 top/bottom）迁移到 landscapePosition。
const legacySubtitle = { ...DEFAULT_SETTINGS.subtitle, position: 0.42 };
delete legacySubtitle.landscapePosition;
const migrated = normalizeSettings({
  ...DEFAULT_SETTINGS,
  subtitle: legacySubtitle,
}).subtitle;
assert.equal(migrated.landscapePosition, 0.42);
assert.equal('position' in migrated, false);
// deepMerge(DEFAULT_SETTINGS, saved) 会先注入新的默认 landscapePosition，
// 旧存档里的 position 仍必须优先作为迁移来源。
const legacyAfterDefaultMerge = normalizeSettings({
  ...DEFAULT_SETTINGS,
  subtitle: { ...DEFAULT_SETTINGS.subtitle, position: 'top' },
}).subtitle;
assert.equal(legacyAfterDefaultMerge.landscapePosition, 0);
assert.equal('position' in legacyAfterDefaultMerge, false);

console.log('settings-normalize: 53 assertions passed');
