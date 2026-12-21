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

const {
  DEFAULT_QUALITY_OPTIONS,
  normalizeQualityOptions,
  availableQualityOptions,
  QUALITY_FIXED_OPTIONS,
} = loadTs(resolve(scriptDir, '../src/core/playerQuality.ts'));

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
    frameReady: config.frameReady !== false,
  };
  const player = {
    getVideoData: () => ({ video_id: state.videoId }),
    getAvailableQualityLevels: () => state.available,
    getPlaybackQuality: () => state.current,
    setPlaybackQualityRange: (min, max) => calls.push(['range', min, max]),
    setPlaybackQuality: (level) => calls.push(['set', level]),
  };
  const video = {
    get videoWidth() {
      return state.frameReady ? 1280 : 0;
    },
  };
  const globalPref = config.globalPref || config.pref || 'auto';
  const bridge = {
    alive: true,
    qualityPref: globalPref,
    globalQualityPref: globalPref,
    manualQualityPref: config.manualPref || '',
    qualityOptions: {
      keepIfAlreadyHigh: false,
      ...(config.options || {}),
    },
    qualityVideoId: '',
    qualityTarget: '',
    qualityAppliedKey: '',
    autoApplied: false,
  };
  const context = {
    bridge,
    state,
    calls,
    getPlayer: () => player,
    getVideo: () => video,
    isFrameReady: () => state.frameReady,
  };
  vm.runInNewContext(
    `${loadQualityBlock()}\nthis.__quality = { enforceQualityIfNeeded, applyNativeQuality, pickQualityTarget, qualityHeight, resetAppliedQualityState };`,
    context
  );
  return {
    bridge,
    state,
    calls,
    api: context.__quality,
  };
}

check('画质架构：只保留一次原生选档，不再实现自定义 ABR/重试控制器', () => {
  assert.ok(!scriptSource.includes('function enforceAutoQuality()'));
  assert.ok(!scriptSource.includes('AUTO_QUALITY_ORDER'));
  assert.ok(!scriptSource.includes('QUALITY_RETRY_INTERVAL'));
  assert.ok(!scriptSource.includes('QUALITY_MAX_ATTEMPTS'));
  assert.ok(!scriptSource.includes('qualityAttempts'));
  assert.ok(!scriptSource.includes('qualityReached'));
  assert.ok(!scriptSource.includes('qualityGaveUp'));
  assert.ok(!scriptSource.includes('qualityUpperApplied'));
  assert.ok(!scriptSource.includes('releaseAutoQuality'));
  assert.ok(!scriptSource.includes('yt-player-quality'), '不再解析 YouTube 私有 localStorage 键');
  assert.ok(scriptSource.includes('function applyNativeQuality(pref, isGlobalFixed)'));
  assert.ok(scriptSource.includes('qualitySettings: function(pref, opts)'));
  assert.ok(scriptSource.includes('quality: function(pref)'));
  assert.ok(playerSource.includes('window.__kiss.qualitySettings'));
  assert.ok(!playerSource.includes('qualityTarget'));
  assert.ok(!playerSource.includes('qualityReached'));
  assert.ok(!playerSource.includes('qualityGaveUp'));
  assert.ok(!playerSource.includes('qualityApplyState'));
});

check('画质偏好模型：只保留 keepIfAlreadyHigh，旧字段自动丢弃', () => {
  assert.deepEqual({ ...DEFAULT_QUALITY_OPTIONS }, { keepIfAlreadyHigh: false });
  assert.deepEqual(
    {
      ...normalizeQualityOptions({
        keepIfAlreadyHigh: true,
        changeOnce: true,
        allowHigherQuality: true,
        fallbackNextBest: true,
        allowHighFps: false,
      }),
    },
    { keepIfAlreadyHigh: true }
  );
  assert.deepEqual({ ...normalizeQualityOptions(null) }, { keepIfAlreadyHigh: false });
  assert.ok(!qualitySource.includes('changeOnce'));
  assert.ok(!qualitySource.includes('allowHigherQuality'));
  assert.ok(!qualitySource.includes('fallbackNextBest'));
  assert.ok(!qualitySource.includes('allowHighFps'));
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
  assert.ok(playbackSettingsSource.includes('当前已是 1080P 及以上'));
});

check('自动档：只调用一次原生 Auto，之后完全交给 YouTube 原生 ABR', () => {
  const h = createQualityHarness({ globalPref: 'auto' });
  h.api.enforceQualityIfNeeded();
  assert.deepEqual(h.calls, [['range', 'auto', 'auto']]);
  assert.equal(h.bridge.autoApplied, true);
  for (let i = 0; i < 5; i += 1) h.api.enforceQualityIfNeeded();
  assert.deepEqual(h.calls, [['range', 'auto', 'auto']]);
});

check('播放页手选：全局自动时也能一次性切到所选档位，并覆盖当前播放', () => {
  const h = createQualityHarness({
    globalPref: 'auto',
    available: ['hd2160', 'hd1440', 'hd1080', 'hd720', 'large', 'medium'],
    current: 'hd720',
  });
  // 模拟玩家进入页面时先执行全局自动
  h.api.enforceQualityIfNeeded();
  assert.deepEqual(h.calls, [['range', 'auto', 'auto']]);

  // 模拟播放页弹层手选 1080P：只覆盖当前播放，再执行一次原生选档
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

check('已是高清就保持：从 1080P 才启用，阻止降档但不阻止升级', () => {
  // 720P -> 1080P：720P 不算高清门槛，应允许升级
  const up = createQualityHarness({
    globalPref: 'hd1080',
    current: 'hd720',
    available: ['hd1080', 'hd720', 'large'],
    options: { keepIfAlreadyHigh: true },
  });
  up.api.enforceQualityIfNeeded();
  assert.deepEqual(up.calls, [
    ['range', 'hd1080', 'hd1080'],
    ['set', 'hd1080'],
  ]);

  // 1080P -> 4K：目标更高，应允许升级
  const to4k = createQualityHarness({
    globalPref: 'hd2160',
    current: 'hd1080',
    available: ['hd2160', 'hd1440', 'hd1080', 'hd720'],
    options: { keepIfAlreadyHigh: true },
  });
  to4k.api.enforceQualityIfNeeded();
  assert.deepEqual(to4k.calls, [
    ['range', 'hd2160', 'hd2160'],
    ['set', 'hd2160'],
  ]);

  // 1080P -> 720P：目标低于 1080P 门槛，该选项不生效，应正常切换
  const downTo720 = createQualityHarness({
    globalPref: 'hd720',
    current: 'hd1080',
    available: ['hd1080', 'hd720', 'large'],
    options: { keepIfAlreadyHigh: true },
  });
  downTo720.api.enforceQualityIfNeeded();
  assert.deepEqual(downTo720.calls, [
    ['range', 'hd720', 'hd720'],
    ['set', 'hd720'],
  ]);

  // 1440P -> 1080P：当前和目标都达到 1080P 且目标不高于当前，保持现值不降档
  const keep = createQualityHarness({
    globalPref: 'hd1080',
    current: 'hd1440',
    available: ['hd2160', 'hd1440', 'hd1080', 'hd720'],
    options: { keepIfAlreadyHigh: true },
  });
  keep.api.enforceQualityIfNeeded();
  assert.equal(keep.calls.length, 0);
  assert.ok(keep.bridge.qualityAppliedKey);
});

check('已是高清就保持：需等首帧确认当前真实画质后再决定', () => {
  const h = createQualityHarness({
    globalPref: 'hd1080',
    current: 'hd1440',
    available: ['hd1440', 'hd1080', 'hd720'],
    frameReady: false,
    options: { keepIfAlreadyHigh: true },
  });
  h.api.enforceQualityIfNeeded();
  assert.equal(h.calls.length, 0);
  assert.equal(h.bridge.qualityAppliedKey, '');
  h.state.frameReady = true;
  h.api.enforceQualityIfNeeded();
  assert.equal(h.calls.length, 0, '首帧后确认已是 1440P，保持现值');
  assert.ok(h.bridge.qualityAppliedKey);
});

check('播放页手动选档不受「已是高清就保持」限制', () => {
  const h = createQualityHarness({
    globalPref: 'auto',
    current: 'hd1440',
    available: ['hd2160', 'hd1440', 'hd1080', 'hd720', 'large'],
    options: { keepIfAlreadyHigh: true },
  });
  h.bridge.manualQualityPref = 'hd720';
  h.api.enforceQualityIfNeeded();
  assert.deepEqual(h.calls, [
    ['range', 'hd720', 'hd720'],
    ['set', 'hd720'],
  ]);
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