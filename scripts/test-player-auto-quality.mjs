import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import ts from 'typescript';

const scriptDir = dirname(fileURLToPath(import.meta.url));
const requirePackage = createRequire(resolve(scriptDir, '../package.json'));

const playerSource =
  readFileSync(resolve(scriptDir, '../app/player.tsx'), 'utf8') +
  '\n' +
  // 画质偏好域已抽成 hook，画质协议的调用点跟着 hook 走。
  readFileSync(resolve(scriptDir, '../src/hooks/usePlayerQuality.ts'), 'utf8');
const scriptSource = readFileSync(
  resolve(scriptDir, '../src/core/playerWebScript.ts'),
  'utf8'
);
const qualitySource = readFileSync(
  resolve(scriptDir, '../src/core/playerQuality.ts'),
  'utf8'
);
const playbackSettingsSource = readFileSync(
  resolve(scriptDir, '../app/settings/playback.tsx'),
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

const { availableQualityOptions, QUALITY_FIXED_OPTIONS } = loadTs(
  resolve(scriptDir, '../src/core/playerQuality.ts')
);

let count = 0;
function check(name, fn) {
  fn();
  count += 1;
  console.log(`  ok ${count}. ${name}`);
}

function loadQualityBlock() {
  const start = scriptSource.indexOf('// 画质控制（桌面版 www.youtube.com）');
  const end = scriptSource.indexOf('window.__kiss = {', start);
  assert.ok(start >= 0 && end > start, '应能定位桥接画质控制代码块');
  return scriptSource.slice(start, end);
}

function createQualityHarness(config = {}) {
  const calls = [];
  const state = {
    videoId: config.videoId || 'vid-a',
    available: config.available || ['hd1080', 'hd720', 'large'],
    current: config.current || 'hd720',
  };
  const player = {
    getVideoData: () => ({ video_id: state.videoId }),
    getAvailableQualityLevels: () => state.available,
    getPlaybackQuality: () => state.current,
    setPlaybackQualityRange: (min, max) => calls.push(['range', min, max]),
    setPlaybackQuality: (level) => calls.push(['set', level]),
  };
  const video = {
    paused: false,
    ended: false,
    seeking: false,
    readyState: 4,
    currentTime: 10,
    buffered: { length: 1, end: () => 30 },
  };
  const globalPref = config.globalPref || config.pref || 'auto';
  const bridge = {
    alive: true,
    qualityPref: globalPref,
    globalQualityPref: globalPref,
    manualQualityPref: config.manualPref || '',
    qualityVideoId: '',
    qualityTarget: '',
    qualityAppliedKey: '',
    autoApplied: false,
    autoQualityVideoId: '',
    autoQualityLevel: '',
    autoQualityAt: 0,
    autoQualityStarvingSince: 0,
    autoQualityBlockedUntil: 0,
    lastAutoQualityAt: 0,
    availableQualities: [],
    qualityRetryTimer: null,
    qualityRetryCount: 0,
    qualityWatchTimer: null,
    qualityFastUntil: 0,
  };
  const context = {
    bridge,
    state,
    calls,
    localStorage: {
      getItem: (key) => {
        if (key !== 'yt-player-bandwidth' || config.bandwidth == null) return null;
        return JSON.stringify({
          data: JSON.stringify({ byterate: config.bandwidth }),
          creation: Date.now(),
        });
      },
    },
    getPlayer: () => player,
    getVideo: () => video,
    isAdShowing: () => false,
    setTimeout: () => 0,
    clearTimeout: () => {},
    setInterval: () => 0,
    clearInterval: () => {},
    report: () => {},
  };
  vm.runInNewContext(
    `${loadQualityBlock()}\nthis.__quality = { enforceQualityIfNeeded, applyNativeQuality, pickQualityTarget, resetAppliedQualityState };`,
    context
  );
  return {
    bridge,
    state,
    calls,
    setVideoTime: (t) => {
      video.currentTime = t;
    },
    api: context.__quality,
  };
}

check('画质架构：固定档一次原生选档；手机版网页自动档用轻量自适应阶梯', () => {
  assert.ok(scriptSource.includes('function enforceAutoQuality()'));
  assert.ok(scriptSource.includes('AUTO_QUALITY_ORDER'));
  assert.ok(scriptSource.includes('setPlaybackQualityRange(minLevel, maxLevel)'), '自动档应下发画质范围，交给原生 ABR 无缝升降档');
  assert.ok(!scriptSource.includes('QUALITY_RETRY_INTERVAL'));
  assert.ok(!scriptSource.includes('QUALITY_MAX_ATTEMPTS'));
  assert.ok(!scriptSource.includes('qualityAttempts'));
  assert.ok(!scriptSource.includes('qualityReached'));
  assert.ok(!scriptSource.includes('qualityGaveUp'));
  assert.ok(!scriptSource.includes('qualityUpperApplied'));
  assert.ok(!scriptSource.includes('releaseAutoQuality'));
  assert.ok(!scriptSource.includes('yt-player-quality'), '不再解析 YouTube 私有 localStorage 键');
  assert.ok(!scriptSource.includes('lastAvailableCheckAt'), 'report 心跳不再每秒查询可用档位');
  assert.ok(!scriptSource.includes('QUALITY_RETRY_INTERVAL'));
  assert.ok(scriptSource.includes('function applyNativeQuality(pref)'));
  assert.ok(scriptSource.includes('qualitySettings: function(pref)'));
  assert.ok(scriptSource.includes('quality: function(pref)'));
  assert.ok(scriptSource.includes('qualities: function()'));
  assert.ok(scriptSource.includes('function startQualityWatch(target)'));
  assert.ok(scriptSource.includes('qualitySwitching: Date.now() < (bridge.qualityFastUntil || 0)'));
  assert.ok(playerSource.includes('message.qualitySwitching'));
  assert.ok(playerSource.includes('window.__kiss.qualities'));
  assert.ok(playerSource.includes('window.__kiss.qualitySettings'));
  assert.ok(!playerSource.includes('qualityTarget'));
  assert.ok(!playerSource.includes('qualityReached'));
  assert.ok(!playerSource.includes('qualityGaveUp'));
  assert.ok(!playerSource.includes('qualityApplyState'));
});

check('高级选项已彻底移除：无存储、无开关、无首帧特殊判断', () => {
  assert.ok(!qualitySource.includes('QUALITY_OPTIONS_KEY'));
  assert.ok(!qualitySource.includes('playerQualityOptions'));
  assert.ok(!qualitySource.includes('keepIfAlreadyHigh'));
  assert.ok(!qualitySource.includes('normalizeQualityOptions'));
  assert.ok(!scriptSource.includes('keepIfAlreadyHigh'));
  assert.ok(!scriptSource.includes('qualityOptions'));
  assert.ok(!scriptSource.includes('QUALITY_HD_MIN_HEIGHT'));
  assert.ok(!playbackSettingsSource.includes('高级选项'));
  assert.ok(!playbackSettingsSource.includes('keepIfAlreadyHigh'));
  assert.ok(!playbackSettingsSource.includes('CHECK_ITEMS'));
  assert.ok(!playerSource.includes('loadQualityOptions'));
  assert.ok(!playerSource.includes('qualityOptionsRef'));
});

check('播放设置分组：720P 位于标准质量，高清质量从 1080P 起', () => {
  const labels = Array.from(QUALITY_FIXED_OPTIONS, (item) => item.value);
  assert.deepEqual(labels, [
    'auto',
    'highres',
    'hd2160',
    'hd1440',
    'hd1080',
    'hd720',
    'large',
    'medium',
    'small',
    'tiny',
  ]);
  assert.ok(playbackSettingsSource.includes("values: ['hd2160', 'hd1440', 'hd1080']"));
  assert.ok(
    playbackSettingsSource.includes("values: ['hd720', 'large', 'medium', 'small', 'tiny']")
  );
  assert.ok(playbackSettingsSource.includes('tr("标准质量")'));
  assert.ok(!playbackSettingsSource.includes('仅更改画面质量一次'));
  assert.ok(!playbackSettingsSource.includes('允许播放器提升到更高画质'));
  assert.ok(!playbackSettingsSource.includes('如果首选质量不可用'));
  assert.ok(!playbackSettingsSource.includes('当前已是 1080P'));
});

check('自动档：用画质范围交给原生 ABR 自适应，不再播放中固定档位反复切档', () => {
  const available = ['hd2160', 'hd1440', 'hd1080', 'hd720', 'large', 'medium'];

  const unknown = createQualityHarness({ globalPref: 'auto', available, current: 'medium' });
  unknown.api.enforceQualityIfNeeded();
  assert.deepEqual(unknown.calls, [['range', 'hd720', 'hd2160']]);
  unknown.state.current = 'hd1080';
  for (let i = 0; i < 5; i += 1) unknown.api.enforceQualityIfNeeded();
  assert.equal(unknown.calls.length, 1, '同一视频只下发一次范围，之后交给原生 ABR');

  const slow = createQualityHarness({
    globalPref: 'auto',
    available,
    current: 'medium',
    bandwidth: 400_000,
  });
  slow.api.enforceQualityIfNeeded();
  assert.deepEqual(slow.calls, [['range', 'large', 'hd2160']], '极慢网络下限降到 480P');
});

check('自动档：原生档位已经在范围内时不额外下发固定档', () => {
  const h = createQualityHarness({
    globalPref: 'auto',
    available: ['hd2160', 'hd1440', 'hd1080', 'hd720', 'large', 'medium'],
    current: 'hd720',
  });
  h.api.enforceQualityIfNeeded();
  assert.deepEqual(h.calls, [['range', 'hd720', 'hd2160']]);
  h.api.enforceQualityIfNeeded();
  assert.equal(h.calls.length, 1);
});

check('播放页手选：全局自动时也能一次性切到所选档位，并覆盖当前播放', () => {
  const h = createQualityHarness({
    globalPref: 'auto',
    available: ['hd2160', 'hd1440', 'hd1080', 'hd720', 'large', 'medium'],
    current: 'medium',
  });
  h.api.enforceQualityIfNeeded();
  assert.deepEqual(h.calls, [['range', 'hd720', 'hd2160']]);

  h.bridge.manualQualityPref = 'hd1080';
  h.api.resetAppliedQualityState();
  h.api.enforceQualityIfNeeded();
  assert.deepEqual(h.calls.slice(-2), [
    ['range', 'hd1080', 'hd1080'],
    ['set', 'hd1080'],
  ]);
  const total = h.calls.length;
  h.api.enforceQualityIfNeeded();
  assert.equal(h.calls.length, total, '同一次手选不重复下发');
  assert.equal(h.bridge.globalQualityPref, 'auto', '手选不改全局自动设置');
});

check('全局固定档：只下发一次原生选档，不轮询重试', () => {
  const h = createQualityHarness({ globalPref: 'hd1080', current: 'hd720' });
  h.api.enforceQualityIfNeeded();
  assert.deepEqual(h.calls, [
    ['range', 'hd1080', 'hd1080'],
    ['set', 'hd1080'],
  ]);
  h.state.current = 'hd720';
  for (let i = 0; i < 4; i += 1) h.api.enforceQualityIfNeeded();
  assert.equal(h.calls.length, 2, '失败也不重试，由 YouTube 原生播放器决定最终画质');
});

check('全局固定档：即使视频起播更高也按要求点一次所选档位', () => {
  const h = createQualityHarness({
    globalPref: 'hd1080',
    current: 'hd1440',
    available: ['hd2160', 'hd1440', 'hd1080', 'hd720'],
  });
  h.api.enforceQualityIfNeeded();
  assert.deepEqual(h.calls, [
    ['range', 'hd1080', 'hd1080'],
    ['set', 'hd1080'],
  ]);
});

check('播放器尚未返回可用档位时先等待，返回后只执行一次', () => {
  const h = createQualityHarness({ globalPref: 'hd1080', available: [], current: 'hd720' });
  h.api.enforceQualityIfNeeded();
  assert.equal(h.calls.length, 0);
  assert.equal(h.bridge.qualityAppliedKey, '');
  h.state.available = ['hd1080', 'hd720', 'large'];
  h.api.enforceQualityIfNeeded();
  assert.deepEqual(h.calls, [
    ['range', 'hd1080', 'hd1080'],
    ['set', 'hd1080'],
  ]);
});

check('首选档不可用时固定自带回退：优先最接近的更低档，没有更低才选更高档', () => {
  const h = createQualityHarness({ globalPref: 'hd1440' });
  assert.equal(
    h.api.pickQualityTarget('hd1440', ['hd2160', 'hd1080', 'hd720', 'large']),
    'hd1080'
  );
  assert.equal(
    h.api.pickQualityTarget('large', ['hd2160', 'hd1080', 'hd720']),
    'hd720'
  );
  assert.equal(
    h.api.pickQualityTarget('highres', ['hd2160', 'hd1440', 'hd1080']),
    'hd2160'
  );
});

check('切换视频后重置执行标记，新视频可再次执行一次原生选档', () => {
  const h = createQualityHarness({ globalPref: 'hd1080', current: 'hd720' });
  h.api.enforceQualityIfNeeded();
  assert.equal(h.calls.length, 2);
  h.state.videoId = 'vid-b';
  h.api.enforceQualityIfNeeded();
  assert.equal(h.calls.length, 4);
});

check('播放页画质弹层：不显示自动，仅展示当前视频 360P 及以上可用档位', () => {
  const options = availableQualityOptions([
    'highres',
    'hd2160',
    'hd1440',
    'hd1080',
    'hd720',
    'large',
    'medium',
    'small',
    'tiny',
    'auto',
  ]);
  assert.deepEqual(
    Array.from(options, (item) => item.value),
    ['highres', 'hd2160', 'hd1440', 'hd1080', 'hd720', 'large', 'medium']
  );
  assert.ok(
    /const qualitySheetOptions: \{ value: QualityPref; label: string \}\[\] =\s*availableQualityOptions\(availableQualities\);/.test(
      playerSource
    )
  );
});

console.log(`player-auto-quality: ${count} checks passed`);