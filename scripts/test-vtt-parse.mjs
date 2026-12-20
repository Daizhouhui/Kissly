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

const { parseVtt } = loadTs(resolve(scriptDir, '../src/core/youtube/parse.ts'));

let count = 0;
function check(name, fn) {
  fn();
  count += 1;
  console.log(`  ok ${count}. ${name}`);
}

check('BUG-P2-2: 带纯数字序号的 VTT 不产出幽灵字幕，时间与正文正确', () => {
  const cues = parseVtt(
    [
      'WEBVTT',
      '',
      '1',
      '00:00:01.000 --> 00:00:02.000',
      'Hello world',
      '',
      '2',
      '00:00:03.000 --> 00:00:04.000',
      'Second line',
      '',
      '3',
      '00:00:05.500 --> 00:00:06.500',
      'Third line',
    ].join('\n')
  );
  assert.deepEqual(
    Array.from(cues.map((cue) => cue.text)),
    ['Hello world Second line', 'Third line']
  );
  assert.equal(cues[0].start, 1);
  assert.equal(cues[0].end, 4);
  assert.equal(cues[1].start, 5.5);
  assert.equal(cues[1].end, 6.5);
  assert.ok(!cues.some((cue) => /^\d+$/.test(cue.text)), '序号不能成为字幕');
});

check('BOM + CRLF + 多行 NOTE 块：不产生幽灵字幕', () => {
  const cues = parseVtt(
    '\uFEFFWEBVTT\r\n\r\nNOTE 这是注释\r\n第二行注释\r\n\r\n1\r\n00:00:05.000 --> 00:00:06.000\r\nWith note\r\n'
  );
  assert.deepEqual(
    Array.from(cues.map((cue) => cue.text)),
    ['With note']
  );
  assert.equal(cues[0].start, 5);
  assert.equal(cues[0].end, 6);
});

check('无尾空行的普通字幕仍能正常产出', () => {
  const cues = parseVtt(
    'WEBVTT\n\n00:00:01.000 --> 00:00:02.000\nNo trailing newline'
  );
  assert.deepEqual(
    Array.from(cues.map((cue) => cue.text)),
    ['No trailing newline']
  );
});

check('YouTube 内联时间标签滚动字幕行为不回归', () => {
  const cues = parseVtt(
    [
      'WEBVTT',
      '',
      '00:00:01.000 --> 00:00:03.000',
      'first line',
      '<00:00:01.500><c>hello</c><00:00:02.000><c>world</c>',
    ].join('\n')
  );
  const joined = cues.map((cue) => cue.text).join(' ');
  assert.ok(joined.includes('hello'), '应有 hello');
  assert.ok(joined.includes('world'), '应有 world');
  assert.ok(!joined.includes('first line'), '滚动行重复的上一行不应被当作新正文');
});

check('正文里非序号位置的纯数字文本不被误删', () => {
  const cues = parseVtt(
    [
      'WEBVTT',
      '',
      '00:00:01.000 --> 00:00:02.000',
      '2',
      'not an identifier',
      '',
      '00:00:03.000 --> 00:00:04.000',
      'Next',
    ].join('\n')
  );
  assert.ok(
    cues.some((cue) => cue.text.includes('2')),
    '时间行后的数字是正文，应保留'
  );
  assert.ok(cues.some((cue) => cue.text.includes('Next')));
});

console.log(`vtt-parse: ${count} checks passed`);