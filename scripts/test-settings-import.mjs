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
    URL,
    require: requireModule,
  });
  cache.set(absolute, module.exports);
  return module.exports;
}

const { DEFAULT_SETTINGS } = loadTs(resolve(scriptDir, '../src/core/defaults.ts'));
const { parseSettingsImport } = loadTs(
  resolve(scriptDir, '../src/core/settingsImport.ts')
);

// Valid backup round-trip
const backup = {
  app: 'Kissly',
  exportedAt: '2026-12-20T00:00:00.000Z',
  settings: {
    ...DEFAULT_SETTINGS,
    provider: 'google',
    theme: 'dark',
    subtitle: { ...DEFAULT_SETTINGS.subtitle, fontSize: 22, unknownSubtitleKey: 'drop' },
    webdav: {
      ...DEFAULT_SETTINGS.webdav,
      url: 'https://dav.example.com',
      username: 'alice',
      password: 'should-not-be-imported',
    },
    unknownTopLevelKey: 'drop',
  },
};
const ok = parseSettingsImport('\uFEFF' + JSON.stringify(backup));
assert.equal(ok.ok, true);
if (ok.ok) {
  assert.equal(ok.settings.provider, 'google');
  assert.equal(ok.settings.theme, 'dark');
  assert.equal(ok.settings.subtitle.fontSize, 22);
  assert.equal(ok.settings.webdav.url, 'https://dav.example.com');
  assert.equal(ok.settings.webdav.username, 'alice');
  assert.equal(ok.settings.webdav.password, '');
  assert.equal('unknownTopLevelKey' in ok.settings, false);
  assert.equal('unknownSubtitleKey' in ok.settings.subtitle, false);
}

// Invalid inputs
function importError(raw) {
  const result = parseSettingsImport(raw);
  assert.equal(result.ok, false);
  return result.error;
}
assert.equal(importError('{bad json'), 'invalid-json');
assert.equal(importError('[]'), 'invalid-format');
assert.equal(importError('null'), 'invalid-format');
assert.equal(
  importError(JSON.stringify({ app: 'Other', settings: {} })),
  'invalid-format'
);
assert.equal(
  importError(JSON.stringify({ app: 'Kissly', settings: [] })),
  'invalid-format'
);
assert.equal(
  importError(JSON.stringify({ app: 'Kissly', settings: {} })),
  'invalid-settings'
);
assert.equal(
  importError(JSON.stringify({ app: 'Kissly', settings: { notASetting: 1 } })),
  'invalid-settings'
);
assert.equal(importError('x'.repeat(2_000_001)), 'invalid-format');

// Prototype pollution and malformed values must be ignored/normalized.
const hostile = parseSettingsImport(
  '{"app":"Kissly","settings":{"__proto__":{"polluted":true},"theme":"dark","speechRate":99,"subtitle":{"fontSize":999}}}'
);
assert.equal(hostile.ok, true);
if (hostile.ok) {
  assert.equal(hostile.settings.theme, 'dark');
  assert.equal(hostile.settings.speechRate, 2);
  assert.equal(hostile.settings.subtitle.fontSize, 28);
  assert.equal(Object.prototype.polluted, undefined);
  assert.equal('polluted' in hostile.settings, false);
}

// Export screen wiring
const exportScreen = readFileSync(
  new URL('../app/settings/export.tsx', import.meta.url),
  'utf8'
);
assert.match(exportScreen, /DocumentPicker\.getDocumentAsync/);
assert.match(exportScreen, /parseSettingsImport\(content\)/);
assert.match(exportScreen, /replaceSettings\(/);
assert.match(exportScreen, /将用此文件覆盖当前应用设置/);
assert.match(exportScreen, /password: current\.webdav\.password \|\| ''/);
assert.equal(
  (exportScreen.match(/cleanupTempExportFile\(/g) ?? []).length,
  1,
  '导入读取不应新增分享后的临时文件清理调用'
);

console.log('settings-import: 9 assertions passed');