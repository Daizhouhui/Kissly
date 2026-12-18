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

const utils = loadTs(resolve(scriptDir, '../src/core/utils.ts'));
const { parseVtt } = loadTs(resolve(scriptDir, '../src/core/youtube/parse.ts'));

let count = 0;
function check(name, fn) {
  fn();
  count += 1;
  console.log(`  ok ${count}. ${name}`);
}

check('BUG-P2-7: decodeHtmlEntities 支持十六进制与 astral 数字实体', () => {
  assert.equal(utils.decodeHtmlEntities('It&#x27;s'), "It's");
  assert.equal(utils.decodeHtmlEntities('&#X2F;'), '/');
  assert.equal(utils.decodeHtmlEntities('A&#128512;B'), 'A😀B');
  assert.equal(utils.decodeHtmlEntities('A&#x1F600;B'), 'A😀B');
  assert.equal(utils.decodeHtmlEntities('&#39;&apos;&quot;&lt;&gt;&nbsp;'), "''\"<> ");
  assert.equal(utils.decodeHtmlEntities('&#x27;&#x2019;'), "'’");
});

check('BUG-P2-7: 非法码点（0、越界、孤立代理）保留原文本', () => {
  assert.equal(utils.decodeHtmlEntities('&#0;'), '&#0;');
  assert.equal(utils.decodeHtmlEntities('&#x110000;'), '&#x110000;');
  assert.equal(utils.decodeHtmlEntities('&#xD800;'), '&#xD800;');
  assert.equal(utils.decodeHtmlEntities('&#55296;'), '&#55296;');
});

check('BUG-P2-7: stripHtml 单次解码，不二次解码 &amp;lt;', () => {
  assert.equal(
    utils.stripHtml('<b>Hi&nbsp;there</b> &#x27;x&#x27; &#128512;'),
    "Hi there 'x' 😀"
  );
  assert.equal(utils.stripHtml('&amp;lt;b&amp;gt; &amp;'), '&lt;b&gt; &');
  assert.equal(utils.stripHtml('a<br/>b<br>c'), 'a b c');
});

check('BUG-P2-7: VTT 字幕正文中的实体被正确解码', () => {
  const cues = parseVtt(
    [
      'WEBVTT',
      '',
      '1',
      '00:00:01.000 --> 00:00:02.500',
      'It&#x27;s 50&#37; &amp; rock &#128512; &#x1F600;',
      '',
      '2',
      '00:00:03.000 --> 00:00:04.000',
      'bad &#xD800; &amp;lt;tag&amp;gt;',
    ].join('\n')
  );
  // 相邻两条 cue 会被合并为一条（既有行为），这里只断言实体解码结果。
  assert.deepEqual(
    Array.from(cues.map((cue) => cue.text)),
    ["It's 50% & rock 😀 😀 bad &#xD800; &lt;tag&gt;"]
  );
});

check('BUG-P2-7: 现有 &#39; 与十进制实体保持兼容', () => {
  assert.equal(utils.stripHtml('It&#39;s &#65;'), "It's A");
  assert.equal(utils.decodeHtmlEntities('&#x1f44d;'), '👍');
});

console.log(`html-entities: ${count} checks passed`);