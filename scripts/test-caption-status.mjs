import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import ts from 'typescript';

const scriptDir = dirname(fileURLToPath(import.meta.url));
const mobileRoot = resolve(scriptDir, '..');

const source = readFileSync(
  resolve(mobileRoot, 'src/core/captionStatus.ts'),
  'utf8'
);
const compiled = ts.transpileModule(source, {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2022,
  },
}).outputText;
const module = { exports: {} };
vm.runInNewContext(compiled, { module, exports: module.exports });
const {
  makeCaptionStatus,
  isCaptionBusy,
  captionErrorKind,
  hidesTranslationPlaceholder,
  captionToastKind,
} = module.exports;

// makeCaptionStatus
const loading = makeCaptionStatus('loading', '加载中');
assert.equal(loading.code, 'loading');
assert.equal(loading.text, '加载中');
const idle = makeCaptionStatus('idle');
assert.equal(idle.code, 'idle');
assert.equal(idle.text, '');

// isCaptionBusy == old /^正在/
assert.equal(isCaptionBusy('loading'), true);
assert.equal(isCaptionBusy('translating'), true);
for (const code of [
  'idle',
  'noCaption',
  'readFailed',
  'reloadFailed',
  'translateFailed',
  'partialFailed',
]) {
  assert.equal(isCaptionBusy(code), false, `${code} should not be busy`);
}

// captionErrorKind == old captionErrorLabel branch
assert.equal(captionErrorKind('noCaption'), 'noCaption');
for (const code of [
  'readFailed',
  'reloadFailed',
  'translateFailed',
  'partialFailed',
]) {
  assert.equal(captionErrorKind(code), 'failed', `${code} should map to failed`);
}
for (const code of ['idle', 'loading', 'translating']) {
  assert.equal(captionErrorKind(code), 'none');
}

// hidesTranslationPlaceholder == old /翻译失败/.test(status)
assert.equal(hidesTranslationPlaceholder('translateFailed'), true);
assert.equal(hidesTranslationPlaceholder('partialFailed'), true);
for (const code of ['idle', 'loading', 'translating', 'noCaption', 'readFailed', 'reloadFailed']) {
  assert.equal(hidesTranslationPlaceholder(code), false);
}

// captionToastKind == old captionStatusToast regex order
assert.equal(captionToastKind('noCaption'), 'noCaption');
assert.equal(captionToastKind('readFailed'), 'readFailed');
assert.equal(captionToastKind('reloadFailed'), 'readFailed');
assert.equal(captionToastKind('partialFailed'), 'partialFailed');
assert.equal(captionToastKind('translateFailed'), 'translateFailed');
for (const code of ['idle', 'loading', 'translating']) {
  assert.equal(captionToastKind(code), 'none');
}

// 源码守卫：UI 判断不得再对 status 文案做中文正则，setStatus 必须带状态码
const playerSource = readFileSync(resolve(mobileRoot, 'app/player.tsx'), 'utf8');
assert.ok(!/\.test\(status\)/.test(playerSource), 'player.tsx 不应再对 status 文案做正则');
assert.ok(!/setStatus\(tr\(/.test(playerSource), 'player.tsx 的 setStatus 必须传状态码');
assert.ok(playerSource.includes("captionStatusToast(captionStatus.code)"));
assert.ok(playerSource.includes('captionErrorKind(captionStatus.code)'));
assert.ok(playerSource.includes('isCaptionBusy(captionStatus.code)'));
assert.ok(playerSource.includes('hidesTranslationPlaceholder(captionStatus.code)'));

const helpersSource = readFileSync(
  resolve(mobileRoot, 'src/ui/playerHelpers.ts'),
  'utf8'
);
assert.ok(!/没有可用/.test(helpersSource), 'playerHelpers 不应按中文文案匹配 toast');
assert.ok(!/重新加载失败\|/.test(helpersSource));
assert.ok(helpersSource.includes('captionToastKind(code)'));

console.log('test-caption-status passed');