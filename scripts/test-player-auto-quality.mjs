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
    preferred: config.preferred || 'auto',
  };
  const player = {
    getVideoData: () => ({ video_id: state.videoId }),
    getAvailableQualityLevels: () => state.available,
    getPlaybackQuality: () => state.current,
    getPreferredQuality: () => state.preferred,
    setPlaybackQualityRange: (min, max) => calls.push(['range', min, max]),
    setPlaybackQuality: (level) => calls.push(['set', level]),
  };
  const video = { readyState: 4, videoWidth: 1280 };
  const storage = {
    value:
      config.storedQuality == null
        ? null
        : JSON.stringify({
            data: JSON.stringify({
              quality: config.storedQuality,
              previousQuality: config.previousQuality || 0,
            }),
            expiration: 9999999999999,
            creation: 1,
          }),
  };
  const localStorage = {
    getItem: (key) => (key === 'yt-player-quality' ? storage.value : null),
    setItem: (key, value) => {
      if (key === 'yt-player-quality') storage.value = String(value);
    },
    removeItem: (key) => {
      if (key === 'yt-player-quality') storage.value = null;
    },
  };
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
    autoUnlocked: false,
  };
  const context = {
    bridge,
    state,
    calls,
    localStorage,
    Date: { now: () => clock },
    getPlayer: () => player,
    getVideo: () => video,
    isFrameReady: () => state.frameReady,
  };
  vm.runInNewContext(
    `${loadQualityBlock()}\nthis.__quality = { enforceQualityIfNeeded, pickQualityTarget, qualityHeight, releaseAutoQuality };`,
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

check('自动档不包含自研 ABR 控制器，只通过原生 range(auto,auto) 解除残留固定档', () => {
  assertNoMatch(/function enforceAutoQuality/);
  assertNoMatch(/AUTO_QUALITY_START_HEIGHT/);
  assertNoMatch(/applyAutoQualityLevel/);
  assertNoMatch(/qualityCandidateKey/);
  assertNoMatch(/qualityChangedOnceForVideo/);
  assertNoMatch(/setPlaybackQuality\(['"]default['"]\)/);
  assertNoMatch(/setPlaybackQuality\(['"]auto['"]\)/);
  assert.ok(
    /setPlaybackQualityRange\(['"]auto['"],\s*['"]auto['"]\)/.test(scriptSource),
    '自动档应调用原生 setPlaybackQualityRange(auto,auto) 解除固定档记忆'
  );
  assert.ok(scriptSource.includes('function releaseAutoQuality()'));
  assert.ok(/else releaseAutoQuality\(\);/.test(scriptSource));
});

check('自动档仅在 YouTube 残留固定档时解除一次，原生自动不调用任何画质 API', () => {
  const nativeAuto = createQualityHarness({ pref: 'auto' });
  nativeAuto.api.enforceQualityIfNeeded();
  nativeAuto.setClock(5000);
  nativeAuto.api.enforceQualityIfNeeded();
  assert.equal(nativeAuto.calls.length, 0);
  assert.equal(nativeAuto.bridge.autoUnlocked, true);

  const storedFixed = createQualityHarness({ pref: 'auto', storedQuality: 480 });
  storedFixed.api.enforceQualityIfNeeded();
  assert.deepEqual(storedFixed.calls, [['range', 'auto', 'auto']]);
  storedFixed.setClock(5000);
  storedFixed.api.enforceQualityIfNeeded();
  assert.equal(storedFixed.calls.length, 1);
  assert.equal(storedFixed.bridge.autoUnlocked, true);

  const preferredFixed = createQualityHarness({ pref: 'auto', preferred: 'large' });
  preferredFixed.api.enforceQualityIfNeeded();
  assert.deepEqual(preferredFixed.calls, [['range', 'auto', 'auto']]);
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

check('播放页画质弹层去掉自动选项，仅保留当前视频固定档，切回自动不再整页重载', () => {
  assert.ok(!playerSource.includes("pref === 'auto' && previousPref !== 'auto'"));
  assert.ok(!playerSource.includes("{ value: 'auto', label: tr(\"自动\") }"));
  assert.ok(
    /const qualitySheetOptions: \{ value: QualityPref; label: string \}\[\] =\s*availableQualityOptions\(availableQualities\);/.test(
      playerSource
    ),
    '播放页画质选项只来自当前视频可用固定档，不再手工拼接自动'
  );
  assert.ok(playerSource.includes('nextStableQuality('));
  assert.ok(
    /qualitySheetOptions\.some\(\(option\) => option\.value === qualityPref\)/.test(playerSource),
    '固定档模式下弹层高亮应优先匹配用户选择的偏好档位'
  );
  assert.ok(
    playerSource.includes('这里只影响当前视频；自动选择或所有视频固定画质')
  );
});

check('播放页画质选项包含 360P，且不展示 240P 及以下档位', () => {
  const orderMatch = qualitySource.match(/const OPTION_ORDER: QualityPref\[\] = \[([\s\S]*?)\];/);
  assert.ok(orderMatch, '应能定位播放页画质选项顺序');
  assert.ok(orderMatch[1].includes("'medium'"), '播放页画质选项应包含 360P');
  assert.ok(!orderMatch[1].includes("'small'"), '播放页画质选项不应包含 240P');
  assert.ok(!orderMatch[1].includes("'tiny'"), '播放页画质选项不应包含 144P');
});

console.log(`player-auto-quality: ${count} assertions passed`);