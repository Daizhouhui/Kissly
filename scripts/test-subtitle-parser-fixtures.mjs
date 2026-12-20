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

const { parseCaptionText, parseSrv3, parseVtt } = loadTs(
  resolve(scriptDir, '../src/core/youtube/parse.ts')
);

// BOM + CRLF + numbered cues + bilingual lines
const bilingualVtt = parseVtt(
  '\uFEFFWEBVTT\r\n\r\n1\r\n00:00:01.000 --> 00:00:03.000\r\nHello world\r\n你好，世界\r\n\r\n2\r\n00:00:04.500 --> 00:00:06.500\r\nSecond line\r\n第二行\r\n',
  'en'
);
assert.equal(bilingualVtt.length, 2);
assert.match(bilingualVtt[0].text, /Hello world/);
assert.match(bilingualVtt[0].text, /你好，世界/);
assert.equal(bilingualVtt[0].start, 1);
assert.equal(bilingualVtt[1].text.includes('第二行'), true);

// Japanese / Chinese without spaces stays intact
const cjkVtt = parseVtt(
  'WEBVTT\n\n00:00:00.000 --> 00:00:02.500\n今日はいい天気ですね。\n今天天气真好。\n',
  'ja'
);
assert.equal(cjkVtt.length, 1);
assert.match(cjkVtt[0].text, /今日はいい天気ですね。/);
assert.match(cjkVtt[0].text, /今天天气真好。/);
assert.equal(cjkVtt[0].timingPrecision, 'cue');

// Auto-generated rolling VTT with inline timestamps does not duplicate the repeated line
const rollingVtt = parseVtt(
  'WEBVTT\n\n00:00:00.000 --> 00:00:02.000\n<00:00:00.000>First <00:00:00.800>part\n\n00:00:02.000 --> 00:00:04.000\nFirst part\n<00:00:02.200>second <00:00:03.000>line\n',
  'en'
);
const rollingText = rollingVtt.map((cue) => cue.text).join(' ');
assert.equal(rollingVtt.length >= 1, true);
assert.equal((rollingText.match(/First/g) || []).length, 1);
assert.match(rollingText, /second/);

// TTML / srv3 XML captions
const ttml = parseSrv3(
  '<?xml version="1.0" encoding="utf-8"?><timedtext format="3"><body><p t="1000" d="2000"><s t="0">Hello</s><s t="500">world</s></p><p t="3500" d="1500">世界</p></body></timedtext>',
  'en'
);
assert.equal(ttml.length >= 1, true);
assert.equal(ttml[0].start, 1);
assert.equal(ttml[0].end >= 3, true);
assert.match(ttml[0].text, /Hello/);
assert.match(ttml[0].text, /world/);
assert.match(ttml.map((cue) => cue.text).join(' '), /世界/);

// Auto-detection routes JSON3 / XML / VTT
const autoDetected = parseCaptionText(
  JSON.stringify({
    events: [{ tStartMs: 0, dDurationMs: 1200, segs: [{ utf8: 'Hi' }] }],
  }),
  'en'
);
assert.equal(autoDetected.length, 1);
assert.equal(autoDetected[0].text, 'Hi');

console.log('subtitle-parser-fixtures: 14 assertions passed');