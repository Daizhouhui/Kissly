import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import ts from 'typescript';

const scriptDir = dirname(fileURLToPath(import.meta.url));
const requirePackage = createRequire(resolve(scriptDir, '../package.json'));
const cache = new Map();
const moduleLoadCounts = {};
let moduleEvaluated = false;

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
    if (id === 'wink-nlp' || id === 'wink-eng-lite-web-model') {
      moduleLoadCounts[id] = (moduleLoadCounts[id] ?? 0) + 1;
      const packageRequire = createRequire(resolve(scriptDir, '../package.json'));
      if (moduleEvaluated === false) {
        throw new Error(`wink 模块不应在模块求值阶段加载：${id}`);
      }
      return packageRequire(id);
    }
    if (id.startsWith('.')) return loadTs(resolve(dirname(absolute), `${id}.ts`));
    return requirePackage(id);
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

const source = readFileSync(
  resolve(scriptDir, '../src/ui/sentenceSegmentation.ts'),
  'utf8'
);

const segmentation = loadTs(resolve(scriptDir, '../src/ui/sentenceSegmentation.ts'));
moduleEvaluated = true;

let count = 0;
function check(name, fn) {
  fn();
  count += 1;
  console.log(`  ok ${count}. ${name}`);
}

check('OPT-O3: 模块顶层不再静态 import / 初始化 winkNLP', () => {
  assert.ok(!/^import\s+winkNLP\s+from/m.test(source), '不应静态 import wink-nlp');
  assert.ok(
    !/^import\s+winkModel\s+from/m.test(source),
    '不应静态 import wink-eng-lite-web-model'
  );
  assert.ok(!/^const\s+winkClient\s*=\s*winkNLP\(/m.test(source), '顶层不应执行 winkNLP(winkModel)');
  assert.ok(source.includes('function getWinkRuntime()'), '应有懒加载入口');
  assert.ok(source.includes("require('wink-nlp')"));
  assert.ok(source.includes("require('wink-eng-lite-web-model')"));
});

check('OPT-O3: 加载模块不触发 wink 初始化；CJK 路径不加载模型', () => {
  // 模块求值期间若 require 了 wink 模块，requireModule 会直接抛错，等价于断言计数为 0。
  assert.equal(moduleLoadCounts['wink-nlp'] ?? 0, 0);
  assert.equal(moduleLoadCounts['wink-eng-lite-web-model'] ?? 0, 0);
  const chinese = segmentation.splitTextIntoSentences('你好。世界！');
  assert.ok(Array.isArray(chinese) && chinese.length >= 1);
  assert.equal(moduleLoadCounts['wink-nlp'] ?? 0, 0, '中文不应触发 wink 加载');
  assert.equal(moduleLoadCounts['wink-eng-lite-web-model'] ?? 0, 0);
});

check('OPT-O3: 首次英文分析时加载一次，后续复用缓存不再 require', () => {
  const first = segmentation.splitTextIntoSentences(
    'Hello world. This is a lazy loading test.'
  );
  assert.ok(Array.isArray(first) && first.length >= 1);
  assert.equal(moduleLoadCounts['wink-nlp'], 1);
  assert.equal(moduleLoadCounts['wink-eng-lite-web-model'], 1);
  const second = segmentation.splitTextIntoSentences(
    'Another English sentence. Should reuse the loaded model.'
  );
  assert.ok(Array.isArray(second) && second.length >= 1);
  assert.equal(moduleLoadCounts['wink-nlp'], 1, '不应重复 require wink-nlp');
  assert.equal(moduleLoadCounts['wink-eng-lite-web-model'], 1);
});

console.log(`sentence-segmentation-lazy: ${count} checks passed`);