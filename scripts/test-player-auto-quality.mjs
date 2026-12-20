import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import ts from 'typescript';

const scriptDir = dirname(fileURLToPath(import.meta.url));
const requirePackage = createRequire(resolve(scriptDir, '../package.json'));

const playerSource = readFileSync(resolve(scriptDir, '../app/player.tsx'), 'utf8');
const scriptSource = readFileSync(
  resolve(scriptDir, '../src/core/playerWebScript.ts'),
  'utf8'
);
const qualitySource = readFileSync(
  resolve(scriptDir, '../src/core/playerQuality.ts'),
  'utf8'
);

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

const { nextStableQuality } = loadTs(
  resolve(scriptDir, '../src/core/playerBridge.ts')
);

let count = 0;
function check(name, fn) {
  fn();
  count += 1;
  console.log(`  ok ${count}. ${name}`);
}
function assertNoMatch(pattern, label) {
  assert.ok(!pattern.test(scriptSource), `playerWebScript.ts must not contain: ${label || pattern}`);
}

function loadQualityBlock() {
  const start = scriptSource.indexOf('// 画质控制（');
  const end = scriptSource.indexOf('window.__kiss = {', start);
  assert.ok(start >= 0 && end > start, '应能定位桥接画质控制代码块');
  return scriptSource.slice(start, end);
}

function createQualityHarness(config = {}) {
  let clock = 1000;
  const calls = [];
  const state = {
    videoId: config.videoId || 'vid-a',
    available: config.available || ['hd1080', 'hd720', 'large'],
    current: config.current || 'hd720',
    frameReady: config.frameReady !== false,
  };
  const player = {
    getVideoData: () => ({ video_id: state.videoId }),
    getAvailableQualityLevels: () => state.available,
    getPlaybackQuality: () => state.current,
    setPlaybackQualityRange: (min, max) => calls.push(['range', min, max]),
    setPlaybackQuality: (level) => calls.push(['set', level]),
  };
  const video = { readyState: 4, videoWidth: 1280 };
  const bridge = {
    alive: true,
    qualityPref: config.pref || 'auto',
    qualityOptions: {
      keepIfAlreadyHigh: false,
      changeOnce: false,
      allowHigherQuality: false,
      fallbackNextBest: false,
      allowHighFps: true,
      ...(config.options || {}),
    },
    qualityVideoId: '',
    qualityTarget: '',
    qualityAttempts: 0,
    qualityLastApplyAt: 0,
    qualityReached: false,
    qualityGaveUp: false,
  };
  const context = {
    bridge,
    state,
    calls,
    Date: { now: () => clock },
    getPlayer: () => player,
    getVideo: () => video,
    isFrameReady: () => state.frameReady,
  };
  vm.runInNewContext(
    `${loadQualityBlock()}\nthis.__quality = { enforceQualityIfNeeded, pickQualityTarget, qualityHeight };`,
    context
  );
  return {
    bridge,
    state,
    calls,
    api: context.__quality,
    setClock: (value) => {
      clock = value;
    },
  };
}

check('自动档不再包含自研 ABR 控制器，也不调用任何选档/锁档接口', () => {
  assertNoMatch(/function enforceAutoQuality/);
  assertNoMatch(/AUTO_QUALITY_START_HEIGHT/);
  assertNoMatch(/applyAutoQualityLevel/);
  assertNoMatch(/qualityCandidateKey/);
  assertNoMatch(/qualityChangedOnceForVideo/);
  assertNoMatch(/setPlaybackQuality\(['"]default['"]\)/);
  assertNoMatch(/setPlaybackQuality\(['"]auto['"]\)/);
  assertNoMatch(/setPlaybackQualityRange\(['"]auto['"],\s*['"]auto['"]\)/);
  assert.ok(
    /if \(!bridge\.qualityPref \|\| bridge\.qualityPref === 'auto'\) return;/.test(scriptSource),
    '自动档在 enforceQualityIfNeeded 里直接返回，不干预播放器'
  );
});

check('自动档完全不调用 setPlaybackQuality / setPlaybackQualityRange', () => {
  const h = createQualityHarness({ pref: 'auto' });
  h.api.enforceQualityIfNeeded();
  h.setClock(5000);
  h.api.enforceQualityIfNeeded();
  assert.equal(h.calls.length, 0);
});

check('固定档只下发一次原生选档，不重复锁档', () => {
  const h = createQualityHarness({ pref: 'hd1080', current: 'hd720' });
  h.api.enforceQualityIfNeeded();
  assert.deepEqual(h.calls, [
    ['range', 'hd1080', 'hd1080'],
    ['set', 'hd1080'],
  ]);
  // 1 秒后再次检查不应重复下发
  h.setClock(2000);
  h.api.enforceQualityIfNeeded();
  assert.equal(h.calls.length, 2);
  // 达到目标档位后稳定，不再下发
  h.state.current = 'hd1080';
  h.setClock(5000);
  h.api.enforceQualityIfNeeded();
  assert.equal(h.bridge.qualityReached, true);
  assert.equal(h.calls.length, 2);
});

check('固定档被 YouTube 降档后最多重试 1 次（间隔 20 秒），之后接受实际画质', () => {
  // 首次检查时 YouTube 已经在目标档：不调用选档接口，避免重新缓冲。
  const h = createQualityHarness({ pref: 'hd1080', current: 'hd1080' });
  h.api.enforceQualityIfNeeded();
  assert.equal(h.calls.length, 0);
  assert.equal(h.bridge.qualityReached, true);
  assert.equal(h.bridge.qualityAttempts, 1);

  // 被降到 720P：20 秒内不拉回
  h.state.current = 'hd720';
  h.setClock(10000);
  h.api.enforceQualityIfNeeded();
  assert.equal(h.calls.length, 0);
  assert.equal(h.bridge.qualityReached, true);

  // 满 20 秒后重试一次
  h.setClock(21000);
  h.api.enforceQualityIfNeeded();
  assert.deepEqual(h.calls, [
    ['range', 'hd1080', 'hd1080'],
    ['set', 'hd1080'],
  ]);
  assert.equal(h.bridge.qualityAttempts, 2);

  // 再次被降档：不再拉回，接受实际画质
  h.state.current = 'hd720';
  h.setClock(60000);
  h.api.enforceQualityIfNeeded();
  assert.equal(h.calls.length, 2);
  assert.equal(h.bridge.qualityGaveUp, true);
});

check('首选档不可用时默认不回落（fallbackNextBest 默认关闭）', () => {
  const h = createQualityHarness({
    pref: 'hd2160',
    available: ['hd1080', 'hd720', 'large'],
    current: 'hd720',
  });
  h.api.enforceQualityIfNeeded();
  assert.equal(h.calls.length, 0);
  assert.equal(h.bridge.qualityGaveUp, true);
});

check('开启 fallbackNextBest 后回落到最接近的可用档位', () => {
  const below = createQualityHarness({
    pref: 'hd2160',
    available: ['hd1080', 'hd720', 'large'],
    current: 'hd720',
    options: { fallbackNextBest: true },
  });
  below.api.enforceQualityIfNeeded();
  assert.deepEqual(below.calls, [
    ['range', 'hd1080', 'hd1080'],
    ['set', 'hd1080'],
  ]);

  const above = createQualityHarness({
    pref: 'tiny',
    available: ['hd1080', 'hd720', 'large'],
    current: 'hd720',
    options: { fallbackNextBest: true },
  });
  above.api.enforceQualityIfNeeded();
  assert.deepEqual(above.calls, [
    ['range', 'large', 'large'],
    ['set', 'large'],
  ]);
});

check('keepIfAlreadyHigh 开启时已在高清档就不干预', () => {
  const h = createQualityHarness({
    pref: 'hd720',
    current: 'hd1080',
    options: { keepIfAlreadyHigh: true },
  });
  h.api.enforceQualityIfNeeded();
  assert.equal(h.calls.length, 0);
  assert.equal(h.bridge.qualityGaveUp, true);
});

check('allowHigherQuality 开启时上限放开到 highres', () => {
  const h = createQualityHarness({
    pref: 'hd1080',
    current: 'hd720',
    options: { allowHigherQuality: true },
  });
  h.api.enforceQualityIfNeeded();
  assert.deepEqual(h.calls, [
    ['range', 'hd1080', 'highres'],
    ['set', 'hd1080'],
  ]);
});

check('可用档位就绪后提前选档，不等第一帧，避免起播后再强制切档造成二次加载', () => {
  const h = createQualityHarness({
    pref: 'hd1080',
    current: 'unknown',
    frameReady: false,
  });
  h.api.enforceQualityIfNeeded();
  assert.deepEqual(h.calls, [
    ['range', 'hd1080', 'hd1080'],
    ['set', 'hd1080'],
  ]);
  // 第一帧到达时不再重复下发
  h.setClock(3000);
  h.api.enforceQualityIfNeeded();
  assert.equal(h.calls.length, 2);
  assert.ok(
    !scriptSource.includes('if (v && !isFrameReady(v)) return;'),
    '固定档选档不应再被第一帧条件阻塞'
  );
});

check('目标档位与当前实际画质一致时不调用选档接口，避免无意义重新缓冲', () => {
  const h = createQualityHarness({
    pref: 'large',
    available: ['hd2160', 'hd1440', 'hd1080', 'hd720', 'large', 'medium', 'small', 'tiny'],
    current: 'large',
  });
  h.api.enforceQualityIfNeeded();
  assert.equal(h.calls.length, 0);
  assert.equal(h.bridge.qualityTarget, 'large');
  assert.equal(h.bridge.qualityReached, true);
  assert.equal(h.bridge.qualityAttempts, 1);
  // 稳定后持续不调用
  h.setClock(5000);
  h.api.enforceQualityIfNeeded();
  assert.equal(h.calls.length, 0);
  assert.equal(h.bridge.qualityReached, true);
});

check('切换视频后按新视频重新下发一次', () => {
  const h = createQualityHarness({ pref: 'hd1080', current: 'hd720' });
  h.api.enforceQualityIfNeeded();
  assert.equal(h.calls.length, 2);
  h.state.videoId = 'vid-b';
  h.state.current = 'hd720';
  h.setClock(3000);
  h.api.enforceQualityIfNeeded();
  assert.equal(h.calls.length, 4);
});

check('「最高清晰度」在 4K 视频上选中最高可用档位 hd2160', () => {
  const h = createQualityHarness({
    pref: 'highres',
    available: ['hd2160', 'hd1440', 'hd1080', 'hd720', 'large', 'medium', 'small', 'tiny'],
    current: 'hd1440',
  });
  h.api.enforceQualityIfNeeded();
  assert.deepEqual(h.calls, [
    ['range', 'hd2160', 'hd2160'],
    ['set', 'hd2160'],
  ]);
  assert.equal(h.bridge.qualityTarget, 'hd2160');
  assert.equal(h.bridge.qualityGaveUp, false);
  h.state.current = 'hd2160';
  h.setClock(2000);
  h.api.enforceQualityIfNeeded();
  assert.equal(h.bridge.qualityReached, true);
  assert.equal(h.calls.length, 2);
});

check('「最高清晰度」按可用列表取最高：5K / 8K / 1080P 视频', () => {
  const fiveK = createQualityHarness({
    pref: 'highres',
    available: ['hd2880', 'hd2160', 'hd1080', 'hd720'],
    current: 'hd1080',
  });
  fiveK.api.enforceQualityIfNeeded();
  assert.equal(fiveK.bridge.qualityTarget, 'hd2880');

  const eightK = createQualityHarness({
    pref: 'highres',
    available: ['highres', 'hd2160', 'hd1080'],
    current: 'hd1080',
  });
  eightK.api.enforceQualityIfNeeded();
  assert.equal(eightK.bridge.qualityTarget, 'highres');

  const fullHd = createQualityHarness({
    pref: 'highres',
    available: ['hd1080', 'hd720', 'large'],
    current: 'hd720',
  });
  fullHd.api.enforceQualityIfNeeded();
  assert.equal(fullHd.bridge.qualityTarget, 'hd1080');
});

check('降档请求不会因为降档前实际画质更高而提前判定已生效', () => {
  const h = createQualityHarness({
    pref: 'hd720',
    available: ['hd2160', 'hd1440', 'hd1080', 'hd720', 'large'],
    current: 'hd1440',
  });
  h.api.enforceQualityIfNeeded();
  assert.deepEqual(h.calls, [
    ['range', 'hd720', 'hd720'],
    ['set', 'hd720'],
  ]);
  assert.equal(h.bridge.qualityReached, false);
  // 1.5 秒后还未切到 720P：只等待，不重复下发
  h.setClock(2500);
  h.api.enforceQualityIfNeeded();
  assert.equal(h.bridge.qualityReached, false);
  assert.equal(h.calls.length, 2);
  // YouTube 确认切到 720P 后才判定达到
  h.state.current = 'hd720';
  h.setClock(4000);
  h.api.enforceQualityIfNeeded();
  assert.equal(h.bridge.qualityReached, true);
  assert.equal(h.calls.length, 2);
});

check('降档请求未生效时 20 秒后只重试一次并最终接受实际画质', () => {
  const h = createQualityHarness({
    pref: 'hd720',
    available: ['hd2160', 'hd1440', 'hd1080', 'hd720', 'large'],
    current: 'hd1440',
  });
  h.api.enforceQualityIfNeeded();
  assert.equal(h.calls.length, 2);
  h.setClock(21000);
  h.api.enforceQualityIfNeeded();
  assert.equal(h.calls.length, 4);
  assert.equal(h.bridge.qualityAttempts, 2);
  h.setClock(42000);
  h.api.enforceQualityIfNeeded();
  assert.equal(h.calls.length, 4);
  assert.equal(h.bridge.qualityGaveUp, true);
  assert.equal(h.bridge.qualityReached, false);
});

check('桥接重注入时以 RN 最新偏好与高级选项为准', () => {
  assert.ok(scriptSource.includes('bridge.qualityPref = initialQuality;'));
  assert.ok(!scriptSource.includes('bridge.qualityPref = previous && previous.qualityPref ? previous.qualityPref : initialQuality'));
  assert.ok(scriptSource.includes('var keepQualityState ='));
  assert.ok(scriptSource.includes('previousQualityPref === initialQuality'));
});

check('时间消息上报固定档状态，角标待生效时显示所选档位', () => {
  assert.ok(scriptSource.includes("qualityPref: bridge.qualityPref || 'auto'"));
  assert.ok(scriptSource.includes("qualityTarget: bridge.qualityTarget || ''"));
  assert.ok(scriptSource.includes('qualityReached: !!bridge.qualityReached'));
  assert.ok(scriptSource.includes('qualityGaveUp: !!bridge.qualityGaveUp'));
  assert.ok(playerSource.includes('qualityApplyState.gaveUp'));
  assert.ok(playerSource.includes('qualityLabelForPref(qualityPref)'));
  assert.ok(playerSource.includes('const reachedTarget ='));
  assert.ok(playerSource.includes('messagePrefMatches'));
});

check('高级选项 4 项默认全部关闭', () => {
  const block = qualitySource.slice(
    qualitySource.indexOf('DEFAULT_QUALITY_OPTIONS'),
    qualitySource.indexOf('export function normalizeQualityOptions')
  );
  assert.ok(/keepIfAlreadyHigh:\s*false/.test(block));
  assert.ok(/changeOnce:\s*false/.test(block));
  assert.ok(/allowHigherQuality:\s*false/.test(block));
  assert.ok(/fallbackNextBest:\s*false/.test(block));
});

check('画质角标防抖：实际画质稳定保持 1.5 秒才更新', () => {
  const hold = 1500;
  let step = nextStableQuality('hd720', { value: '', since: 0 }, 'hd1080', 1000, hold);
  assert.equal(step.commit, null);
  assert.equal(step.state.value, 'hd1080');
  assert.equal(step.state.since, 1000);
  step = nextStableQuality('hd720', step.state, 'hd1080', 2000, hold);
  assert.equal(step.commit, null);
  step = nextStableQuality('hd720', step.state, 'hd1080', 2500, hold);
  assert.equal(step.commit, 'hd1080');
  assert.equal(step.state.value, '');
  assert.equal(step.state.since, 0);
  // 抖回原画质时清空待提交
  step = nextStableQuality('hd720', { value: 'hd1080', since: 1000 }, 'hd720', 2000, hold);
  assert.equal(step.commit, null);
  assert.equal(step.state.value, '');
  assert.equal(step.state.since, 0);
});

check('播放页切回自动会重载 WebView 恢复原生 ABR，画质弹层固定档高亮按偏好档位', () => {
  assert.ok(playerSource.includes("pref === 'auto' && previousPref !== 'auto'"));
  assert.ok(playerSource.includes('webRef.current?.reload()'));
  assert.ok(playerSource.includes('nextStableQuality('));
  assert.ok(
    /qualitySheetOptions\.some\(\(option\) => option\.value === qualityPref\)/.test(playerSource),
    '固定档模式下弹层高亮应优先匹配用户选择的偏好档位'
  );
});

console.log(`player-auto-quality: ${count} assertions passed`);