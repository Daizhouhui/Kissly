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

const {
  applyTimeBridgeMessage,
  parseCaptionPayloadCues,
  parsePlayerBridgeMessage,
} = loadTs(resolve(scriptDir, '../src/core/playerBridge.ts'));
const playerSource = readFileSync(
  resolve(scriptDir, '../app/player.tsx'),
  'utf8'
);

let count = 0;
function check(name, fn) {
  fn();
  count += 1;
  console.log(`  ok ${count}. ${name}`);
}

check('OPT-A1: parsePlayerBridgeMessage 严格校验 JSON 对象与 type 字段', () => {
  assert.deepEqual(
    JSON.parse(JSON.stringify(parsePlayerBridgeMessage('{"type":"ready"}'))),
    { type: 'ready' }
  );
  assert.equal(parsePlayerBridgeMessage('not json'), null);
  assert.equal(parsePlayerBridgeMessage('null'), null);
  assert.equal(parsePlayerBridgeMessage('[1,2]'), null);
  assert.equal(parsePlayerBridgeMessage('{"type":123}'), null);
  assert.equal(parsePlayerBridgeMessage('{}'), null);
  assert.equal(parsePlayerBridgeMessage('"ready"'), null);
  assert.equal(parsePlayerBridgeMessage(null), null);
  assert.equal(parsePlayerBridgeMessage({ type: 'ready' }), null);
});

check('OPT-A1: applyTimeBridgeMessage 合并字段并标出变化，不修改入参', () => {
  const previous = {
    current: 0,
    duration: 0,
    bufferedStart: 0,
    bufferedEnd: 0,
    ad: false,
  };
  const first = applyTimeBridgeMessage(previous, {
    type: 'time',
    current: 12.5,
    duration: 100,
    bufferedStart: 0,
    bufferedEnd: 30,
    playing: true,
    quality: 'hd720',
    ad: false,
  });
  assert.equal(first.isAd, false);
  assert.equal(first.adStarted, false);
  assert.deepEqual(JSON.parse(JSON.stringify(first.next)), {
    current: 12.5,
    duration: 100,
    bufferedStart: 0,
    bufferedEnd: 30,
    ad: false,
  });
  assert.deepEqual(JSON.parse(JSON.stringify(first.changed)), {
    ad: false,
    current: true,
    duration: true,
    bufferedStart: false,
    bufferedEnd: true,
  });
  // 原快照保持不变
  assert.deepEqual(previous, {
    current: 0,
    duration: 0,
    bufferedStart: 0,
    bufferedEnd: 0,
    ad: false,
  });

  // 相同数值重复上报：所有 changed 为 false（避免多余 setState）
  const second = applyTimeBridgeMessage(first.next, {
    type: 'time',
    current: 12.5,
    duration: 100,
    bufferedStart: 0,
    bufferedEnd: 30,
    ad: false,
  });
  assert.ok(Object.values(second.changed).every((value) => value === false));
});

check('OPT-A1: 非法字段被忽略，duration<=0 不覆盖旧值', () => {
  const previous = {
    current: 5,
    duration: 60,
    bufferedStart: 1,
    bufferedEnd: 20,
    ad: false,
  };
  const result = applyTimeBridgeMessage(previous, {
    type: 'time',
    current: 'abc',
    duration: 0,
    bufferedStart: Number.NaN,
    bufferedEnd: Infinity,
    ad: 'yes',
  });
  assert.deepEqual(JSON.parse(JSON.stringify(result.next)), previous);
  assert.ok(Object.values(result.changed).every((value) => value === false));
});

check('OPT-A1: 广告开始/结束的状态切换与广告期间忽略进度', () => {
  const normal = {
    current: 8,
    duration: 60,
    bufferedStart: 0,
    bufferedEnd: 30,
    ad: false,
  };
  const start = applyTimeBridgeMessage(normal, {
    type: 'time',
    ad: true,
    current: 0,
    duration: 15,
  });
  assert.equal(start.isAd, true);
  assert.equal(start.adStarted, true);
  assert.equal(start.changed.ad, true);
  // 广告期间不写入视频进度字段
  assert.equal(start.next.current, 8);
  assert.equal(start.next.duration, 60);

  const during = applyTimeBridgeMessage(start.next, { type: 'time', ad: true });
  assert.equal(during.adStarted, false);
  assert.equal(during.changed.ad, false);

  const end = applyTimeBridgeMessage(during.next, {
    type: 'time',
    ad: false,
    current: 9,
  });
  assert.equal(end.isAd, false);
  assert.equal(end.adStarted, false);
  assert.equal(end.changed.ad, true);
  assert.equal(end.changed.current, true);
  assert.equal(end.next.current, 9);
  assert.equal(end.next.ad, false);
});

check('OPT-A1: parseCaptionPayloadCues 归一化结构化 cues 并过滤无效项', () => {
  const cues = parseCaptionPayloadCues({
    type: 'caption-payload',
    cues: [
      { start: '1', end: '2.5', text: '  Hello  ' },
      { start: 2, end: 1, text: 'backwards' },
      { start: 3, end: 4, text: '   ' },
      { start: 'x', end: 5, text: 'NaN start' },
      { start: 4, end: 5.5, text: 'World' },
    ],
  });
  assert.deepEqual(JSON.parse(JSON.stringify(cues)), [
    { start: 1, end: 2.5, text: 'Hello' },
    { start: 4, end: 5.5, text: 'World' },
  ]);
});

check('OPT-A1: 无有效结构化 cues 时回退解析纯文本字幕', () => {
  const cues = parseCaptionPayloadCues({
    type: 'caption-payload',
    cues: [{ start: 2, end: 1, text: 'bad' }],
    text: [
      'WEBVTT',
      '',
      '00:00:01.000 --> 00:00:02.000',
      'Fallback line',
    ].join('\n'),
  });
  assert.deepEqual(
    Array.from(cues.map((cue) => cue.text)),
    ['Fallback line']
  );
  const empty = parseCaptionPayloadCues({
    type: 'caption-payload',
    cues: 'nope',
    text: '   ',
  });
  assert.equal(empty.length, 0);
});

check('OPT-A1: handleMessage 改为调用纯函数，消息分发前仍做来源校验', () => {
  const start = playerSource.indexOf('const handleMessage = (event: WebViewMessageEvent) => {');
  const end = playerSource.indexOf('const retry = () => {', start);
  const block = playerSource.slice(start, end);
  assert.ok(block.includes('parsePlayerBridgeMessage(event.nativeEvent.data)'));
  assert.ok(block.includes('applyTimeBridgeMessage('));
  assert.ok(block.includes('parseCaptionPayloadCues(message)'));
  assert.ok(!block.includes('JSON.parse('), 'handleMessage 不再直接 JSON.parse');
  assert.ok(
    block.indexOf('allowedWatchHost(') < block.indexOf("message.type === 'cue-ended'"),
    '来源校验仍在任何分支前'
  );
});

console.log(`player-bridge: ${count} checks passed`);