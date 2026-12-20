import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { register } from 'node:module';
import vm from 'node:vm';
import ts from 'typescript';

register('./ts-resolve.mjs', import.meta.url);

const requestGate = await import('../src/core/translate/requestGate.ts');
const googleBatch = await import('../src/core/translate/googleBatch.ts');

function loadTs(relPath, mocks) {
  const source = readFileSync(new URL(relPath, import.meta.url), 'utf8');
  const compiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
  }).outputText;
  const module = { exports: {} };
  vm.runInNewContext(compiled, {
    module,
    exports: module.exports,
    console,
    setTimeout,
    clearTimeout,
    require(id) {
      if (id in mocks) return mocks[id];
      throw new Error(`Unexpected import: ${id}`);
    },
  });
  return module.exports;
}

const translateStub = {
  tr: (source, vars) =>
    !vars
      ? source
      : source.replace(/\{(\w+)\}/g, (match, key) =>
          vars[key] === undefined ? match : String(vars[key])
        ),
};

async function expectSingle429Attempt(name, run) {
  requestGate.resetProviderGate();
  let calls = 0;
  const httpText = async () => {
    calls += 1;
    return {
      status: 429,
      text: '',
      headers: { get: (header) => (header === 'retry-after' ? '5' : null) },
    };
  };
  const startedAt = Date.now();
  await assert.rejects(run(httpText), /429/);
  const elapsed = Date.now() - startedAt;
  assert.equal(calls, 1, `${name}: 429 must not be retried inside the provider`);
  assert.ok(elapsed < 150, `${name}: 429 must throw immediately (got ${elapsed}ms)`);
}

await expectSingle429Attempt('google', (httpText) => {
  const { googleTranslate } = loadTs('../src/core/translate/google.ts', {
    '../defaults': { googleTarget: (value) => value },
    '../http': { httpText },
    '../i18n': translateStub,
    './googleBatch': googleBatch,
    './requestGate': requestGate,
  });
  return googleTranslate(['hello'], 'en', 'zh-CN', 1000);
});

await expectSingle429Attempt('microsoft', (httpText) => {
  const { microsoftTranslate } = loadTs('../src/core/translate/microsoft.ts', {
    '../http': { httpText },
    '../i18n': translateStub,
    '../defaults': { microsoftTarget: (value) => value },
    '../utils': { chunk: (items) => [items] },
    './requestGate': requestGate,
  });
  return microsoftTranslate(['hello'], 'en', 'zh-CN', 1000);
});

console.log('rate-limit-fallback: 6 assertions passed');