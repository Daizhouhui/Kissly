import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const source =
  readFileSync(new URL('../app/player.tsx', import.meta.url), 'utf8') +
  '\n' +
  readFileSync(new URL('../src/core/playerWebScript.ts', import.meta.url), 'utf8');

let count = 0;
function check(name, fn) {
  fn();
  count += 1;
  console.log(`  ok ${count}. ${name}`);
}

// 从模板字符串源码里抽出注入 WebView 的 report(force) 实现做行为验证。
function loadBridgeReport() {
  const start = source.indexOf('function report(force){');
  const end = source.indexOf('var bindTries = 0;', start);
  assert.ok(start >= 0 && end > start, '应能定位 bridge report(force)');
  return source.slice(start, end);
}

function createBridgeHarness() {
  let clock = 1000;
  const sent = [];
  const bridge = { lastReportAt: 0, buffering: false, availableQualities: [], qualityFastUntil: 0 };
  const video = {
    currentTime: 5.5,
    duration: 20,
    paused: false,
    ended: false,
    readyState: 4,
    seeking: false,
    playbackRate: 1,
    videoWidth: 1280,
    buffered: { length: 0 },
  };
  const context = {
    bridge,
    Date: { now: () => clock },
    getVideo: () => video,
    getPlayer: () => null,
    installPauseGuard: () => {},
    bufferedRange: () => ({ start: 0, end: 10 }),
    send: (payload) => sent.push(payload),
    isFrameReady: () => true,
    isAdShowing: () => false,
    enforceQualityIfNeeded: () => {},
  };
  vm.runInNewContext(
    `${loadBridgeReport()}\nthis.__report = report;`,
    context
  );
  return {
    bridge,
    sent,
    report: context.__report,
    setClock: (value) => {
      clock = value;
    },
  };
}

check('OPT-O1: 非强制 report 按 850ms 节流，force=true 立即发送', () => {
  const h = createBridgeHarness();
  h.report(false); // 1000 → 发送
  assert.equal(h.sent.length, 1);
  h.setClock(1100);
  h.report(false); // 距上次 100ms → 跳过
  h.report(); // 无 force 也走节流
  assert.equal(h.sent.length, 1);
  h.setClock(1849);
  h.report(false); // 849ms → 仍跳过
  assert.equal(h.sent.length, 1);
  h.setClock(1850);
  h.report(false); // 850ms 边界 → 发送
  assert.equal(h.sent.length, 2);
  h.setClock(1900);
  h.report(true); // 关键事件强制立即发送
  assert.equal(h.sent.length, 3);
  h.setClock(1950);
  h.report(false); // 距 1900 的强制上报仅 50ms → 跳过
  assert.equal(h.sent.length, 3);
  const payload = h.sent[0];
  assert.equal(payload.type, 'time');
  assert.equal(payload.current, 5.5);
  assert.equal(payload.duration, 20);
  assert.equal(payload.playing, true);
});

check('OPT-O1: report 心跳只同步状态，不再兜底执行画质或每秒查询档位', () => {
  const block = loadBridgeReport();
  assert.ok(!block.includes('enforceQualityIfNeeded'), 'report 不应调用 enforceQualityIfNeeded');
  assert.ok(!block.includes('getAvailableQualityLevels'), 'report 不应查询可用档位');
  assert.ok(!block.includes('lastAvailableCheckAt'), '已移除每秒档位刷新标记');
  assert.ok(block.includes('qualitySwitching: Date.now() < (bridge.qualityFastUntil || 0)'));
  assert.ok(
    source.includes('function startQualityWatch(target)'),
    '手动选档后由短暂 watch 触发强制上报'
  );
  assert.ok(
    source.includes('enforceQualityIfNeeded();\n              sendAvailableQualities();'),
    '播放器就绪事件触发一次选档与档位上报'
  );
});

check('OPT-O1: timeupdate 走节流，关键媒体事件与定时上报强制立即发送', () => {
  assert.ok(
    /report\(name !== 'timeupdate'\)/.test(source),
    '事件循环应只对 timeupdate 关闭强制上报'
  );
  assert.ok(
    !/setTimeout\(report,/.test(source),
    '延时上报必须改为 report(true)，避免被节流吞掉'
  );
  assert.ok(
    /setInterval\(function\(\)\{ report\(false\); \}, 900\)/.test(source),
    '周期心跳走节流（与 timeupdate 共用 lastReportAt）'
  );
  assert.ok(
    /bridge\.lastReportAt = previous && previous\.lastReportAt \? previous\.lastReportAt : 0;/.test(
      source
    ),
    '重复注入时保留 lastReportAt'
  );
  const bareCalls = source
    .split('\n')
    .filter((line) => !line.trim().startsWith('//'))
    .filter((line) => /\breport\(\)/.test(line));
  assert.equal(
    bareCalls.length,
    0,
    `不应残留不带 force 参数的 report() 调用：${bareCalls.join(' | ')}`
  );
});

check('OPT-O1: RN 侧 time 消息仅在值变化时 setState', () => {
  const start = source.indexOf("if (message.type === 'time') {");
  const end = source.indexOf("if (message.type === 'problem') {", start);
  const block = source.slice(start, end);
  assert.ok(block.includes('applyTimeBridgeMessage('), 'time 消息由纯函数合并进度');
  assert.ok(block.includes('if (changed.current)'));
  assert.ok(block.includes('if (changed.duration) setDuration(next.duration)'));
  assert.ok(block.includes('if (changed.bufferedStart) setBufferedStart(next.bufferedStart)'));
  assert.ok(block.includes('if (changed.bufferedEnd) setBufferedEnd(next.bufferedEnd)'));
  assert.ok(block.includes('if (changed.ad) setAdShowing(next.ad)'));
  assert.ok(block.includes('message.playing !== playing'));
  assert.ok(block.includes('nextQuality !== quality'));
  // 字段级变化检测在 playerBridge.ts 的纯函数中
  const bridge = readFileSync(
    new URL('../src/core/playerBridge.ts', import.meta.url),
    'utf8'
  );
  assert.ok(bridge.includes('message.current !== previous.current'));
  assert.ok(bridge.includes('message.duration !== previous.duration'));
  assert.ok(bridge.includes('message.bufferedStart !== previous.bufferedStart'));
  assert.ok(bridge.includes('message.bufferedEnd !== previous.bufferedEnd'));
  assert.ok(bridge.includes('previous.ad !== message.ad'));
});

console.log(`player-time-throttle: ${count} checks passed`);