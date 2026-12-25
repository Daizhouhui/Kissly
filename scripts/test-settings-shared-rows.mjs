/**
 * 设置页公共行的静态约束：
 * 1) "标题+说明+开关"行只有一份实现，页面不得各自再抄一份；
 * 2) "小标题+输入框"统一用 FormField，不得页面内再造 Field；
 * 3) 翻译密钥快照属于 core，settings-shell 不得反向 import 页面拿预热函数。
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const scriptDir = dirname(fileURLToPath(import.meta.url));
const root = resolve(scriptDir, '..');
const read = (file) => readFileSync(resolve(root, file), 'utf8');

// 共享实现存在且导出正确
const sharedRow = read('src/ui/settings/SettingSwitchRow.tsx');
assert.match(sharedRow, /export function SettingSwitchRow\(/);
assert.match(sharedRow, /SettingSwitch/);
assert.match(sharedRow, /useShowExplainerCopy/);

// 密钥快照在 core 里，页面只调用
const secrets = read('src/core/translate/settingsSecrets.ts');
assert.match(secrets, /export function readTranslationSecrets\(/);
assert.match(secrets, /export function warmTranslationSecrets\(/);
assert.match(secrets, /export function peekTranslationSecrets\(/);
assert.match(secrets, /export function cacheTranslationSecrets\(/);

// 页面内不得再定义开关行 / 输入行
const pages = ['app/settings/translation.tsx', 'app/settings/subtitle.tsx'];
for (const page of pages) {
  const source = read(page);
  assert.doesNotMatch(source, /function SettingRow\(/, `${page} 不应再自带 SettingRow`);
  assert.doesNotMatch(source, /function Field\(/, `${page} 不应再自带 Field`);
  assert.doesNotMatch(source, /let secretsSnapshot/, `${page} 不应再持有密钥快照`);
}
assert.match(read('app/settings/translation.tsx'), /from '\.\.\/\.\.\/src\/ui\/settings\/FormField'/);
assert.match(read('app/settings/translation.tsx'), /from '\.\.\/\.\.\/src\/ui\/settings\/SettingSwitchRow'/);
assert.match(read('app/settings/subtitle.tsx'), /from '\.\.\/\.\.\/src\/ui\/settings\/SettingSwitchRow'/);

// 预览控件模块不再兼任开关行
const previewControls = read('src/ui/settings/SubtitlePreviewControls.tsx');
assert.doesNotMatch(previewControls, /function SettingRow\(/);

// UI 层不得从页面 import 预热函数
const shell = read('src/ui/settings-shell.tsx');
assert.doesNotMatch(shell, /import TranslationScreen, \{ warmTranslationSecrets \}/);
assert.match(shell, /import \{ warmTranslationSecrets \} from '\.\.\/core\/translate\/settingsSecrets'/);

console.log('settings shared rows: ok');