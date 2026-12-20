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
  const start = scriptSource.indexOf('// 画质控制');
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
    paused: config.paused === true,
    ended: false,
    readyState: config.readyState ?? 4,
    currentTime: config.currentTime ?? 0,
    bufferAhead: config.bufferAhead ?? 12,
    adShowing: config.adShowing === true,
  };
  const player = {
    getVideoData: () => ({ video_id: state.videoId }),
    getAvailableQualityLevels: () => state.available,
    getPlaybackQuality: () => state.current,
    getPreferredQuality: () => state.preferred,
    setPlaybackQualityRange: (min, max) => calls.push(['range', min, max]),
    setPlaybackQuality: (level) => calls.push(['set', level]),
  };
  const video = {
    get readyState() { return state.readyState; },
    get paused() { return state.paused; },
    get ended() { return state.ended; },
    get currentTime() { return state.currentTime; },
    get videoWidth() { return state.frameReady ? 1280 : 0; },
    get buffered() {
      return {
        length: 1,
        start: () => state.currentTime,
        end: () => state.currentTime + state.bufferAhead,
      };
    },
  };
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
    isAdShowing: () => state.adShowing,
  };
  vm.runInNewContext(
    `${loadQualityBlock()}\nthis.__quality = { enforceQualityIfNeeded, pickQualityTarget, qualityHeight, releaseAutoQuality, enforceAutoQuality };`,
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

check('自动档使用 Kissly 自定义策略，逐档升级到最高可用档且不再受屏幕分辨率上限限制', () => {
  assert.ok(scriptSource.includes('function enforceAutoQuality()'));
  assert.ok(scriptSource.includes('AUTO_QUALITY_ORDER'));
  assert.ok(scriptSource.includes('AUTO_QUALITY_UPGRADE_DWELL'));
  assert.ok(scriptSource.includes('AUTO_QUALITY_DOWNGRADE_COOLDOWN'));
  assert.ok(!scriptSource.includes('screenCap'), '自动档不应按屏幕物理分辨率封顶');
  assert.ok(!scriptSource.includes('AUTO_QUALITY_FALLBACK_CAP'), '自动档不应有 1080P 回落上限');
  assertNoMatch(/setPlaybackQuality\(['"]default['"]\)/);
  assertNoMatch(/setPlaybackQuality\(['"]auto['"]\)/);
  assert.ok(
    /setPlaybackQualityRange\(['"]auto['"],\s*['"]auto['"]\)/.test(scriptSource),
    '自动档应先用原生 range(auto,auto) 解除旧固定档记忆'
  );
  assert.ok(scriptSource.includes('function releaseAutoQuality()'));
  assert.ok(
    /releaseAutoQuality\(\);\s*enforceAutoQuality\(\);/.test(scriptSource),
    '自动档应先解除残留固定档，再执行自定义自适应升级'
  );
});

check('自动档从 1080P 内最高可用档起步，逐档升到 4K 视频的 hd2160 后稳定不再切档', () => {
  const h = createQualityHarness({
    pref: 'auto',
    available: ['hd2160', 'hd1440', 'hd1080', 'hd720', 'large', 'medium', 'small', 'tiny'],
    current: 'medium',
    bufferAhead: 12,
  });
  h.api.enforceQualityIfNeeded();
  assert.equal(h.bridge.autoUnlocked, true);
  assert.equal(h.bridge.autoQualityLevel, 'hd1080');
  assert.deepEqual(h.calls, [
    ['range', 'hd1080', 'hd1080'],
    ['set', 'hd1080'],
  ]);

  // 切换尚未完成：等待，不重复下发
  h.setClock(3000);
  h.api.enforceQualityIfNeeded();
  assert.equal(h.calls.length, 2);

  // 实际切到 1080P 后，稳定播放满 5 秒且缓冲充足 → 升 1440P
  h.state.current = 'hd1080';
  h.setClock(6000);
  h.api.enforceQualityIfNeeded();
  assert.equal(h.bridge.autoQualityLevel, 'hd1440');
  assert.equal(h.calls.length, 4);

  h.state.current = 'hd1440';
  h.setClock(11000);
  h.api.enforceQualityIfNeeded();
  assert.equal(h.bridge.autoQualityLevel, 'hd2160');
  assert.equal(h.calls.length, 6);

  // 到达 4K 最高可用档后持续播放不再下发选档，避免反复切档
  h.state.current = 'hd2160';
  for (const now of [16000, 21000, 45000, 60000]) {
    h.setClock(now);
    h.api.enforceQualityIfNeeded();
  }
  assert.equal(h.bridge.autoQualityLevel, 'hd2160');
  assert.equal(h.calls.length, 6);
  assert.deepEqual(
    h.calls.filter((call) => call[0] === 'range'),
    [
      ['range', 'hd1080', 'hd1080'],
      ['range', 'hd1440', 'hd1440'],
      ['range', 'hd2160', 'hd2160'],
    ]
  );
});

check('自动档检测到旧固定档时先解除锁定，再按自定义策略从 1080P 起步', () => {
  const h = createQualityHarness({
    pref: 'auto',
    storedQuality: 480,
    preferred: 'large',
    available: ['hd1080', 'hd720', 'large'],
    current: 'large',
    bufferAhead: 12,
  });
  h.api.enforceQualityIfNeeded();
  assert.equal(h.bridge.autoUnlocked, true);
  assert.equal(h.bridge.autoQualityLevel, 'hd1080');
  assert.deepEqual(h.calls, [
    ['range', 'auto', 'auto'],
    ['range', 'hd1080', 'hd1080'],
    ['set', 'hd1080'],
  ]);

  // 视频最高只有 1080P，到达后不再切档
  h.state.current = 'hd1080';
  h.setClock(6000);
  h.api.enforceQualityIfNeeded();
  assert.equal(h.bridge.autoQualityLevel, 'hd1080');
  assert.equal(h.calls.length, 3);
});

check('自动档在最高可用低于 1080P 时从最高可用档起步', () => {
  const h = createQualityHarness({
    pref: 'auto',
    available: ['hd720', 'large', 'medium'],
    current: 'medium',
    bufferAhead: 12,
  });
  h.api.enforceQualityIfNeeded();
  assert.equal(h.bridge.autoQualityLevel, 'hd720');
  assert.deepEqual(h.calls, [
    ['range', 'hd720', 'hd720'],
    ['set', 'hd720'],
  ]);
  h.state.current = 'hd720';
  h.setClock(7000);
  h.api.enforceQualityIfNeeded();
  assert.equal(h.bridge.autoQualityLevel, 'hd720');
  assert.equal(h.calls.length, 2);
});

check('自动档保留当前更高的实际画质并继续升档，不先降回 1080P', () => {
  const h = createQualityHarness({
    pref: 'auto',
    available: ['hd2160', 'hd1440', 'hd1080', 'hd720', 'large'],
    current: 'hd1440',
    bufferAhead: 12,
  });
  h.api.enforceQualityIfNeeded();
  assert.equal(h.bridge.autoQualityLevel, 'hd1440');
  assert.deepEqual(h.calls, [
    ['range', 'hd1440', 'hd1440'],
    ['set', 'hd1440'],
  ]);

  h.setClock(6000);
  h.api.enforceQualityIfNeeded();
  assert.equal(h.bridge.autoQualityLevel, 'hd2160');
  assert.deepEqual(h.calls.slice(-2), [
    ['range', 'hd2160', 'hd2160'],
    ['set', 'hd2160'],
  ]);
});

check('自动档缓冲不足时不升档，缓冲充足后再升档', () => {
  const h = createQualityHarness({
    pref: 'auto',
    available: ['hd2160', 'hd1440', 'hd1080', 'hd720', 'large'],
    current: 'hd1080',
    bufferAhead: 2,
  });
  h.api.enforceQualityIfNeeded();
  assert.equal(h.calls.length, 0);
  h.setClock(7000);
  h.api.enforceQualityIfNeeded();
  assert.equal(h.bridge.autoQualityLevel, 'hd1080');
  assert.equal(h.calls.length, 0);

  h.state.bufferAhead = 8;
  h.setClock(8000);
  h.api.enforceQualityIfNeeded();
  assert.equal(h.bridge.autoQualityLevel, 'hd1440');
  assert.equal(h.calls.length, 2);
});

check('自动档切档加载期不误降档，真正卡顿持续 4 秒才降一档并进入冷却', () => {
  const h = createQualityHarness({
    pref: 'auto',
    available: ['hd2160', 'hd1440', 'hd1080', 'hd720', 'large'],
    current: 'hd1080',
    bufferAhead: 12,
  });
  h.api.enforceQualityIfNeeded();
  assert.equal(h.calls.length, 0);
  h.setClock(6000);
  h.api.enforceQualityIfNeeded();
  assert.equal(h.bridge.autoQualityLevel, 'hd1440');
  assert.equal(h.calls.length, 2);

  // 切档过程中卡住：12 秒保护期内不降档
  h.state.readyState = 2;
  h.setClock(12000);
  h.api.enforceQualityIfNeeded();
  h.setClock(17000);
  h.api.enforceQualityIfNeeded();
  assert.equal(h.bridge.autoQualityLevel, 'hd1440');
  assert.equal(h.calls.length, 2);

  // 切档完成后仍持续卡顿：从 18 秒开始计时，满 4 秒才降一档
  h.state.current = 'hd1440';
  h.setClock(18000);
  h.api.enforceQualityIfNeeded();
  assert.equal(h.bridge.autoQualityLevel, 'hd1440');
  h.setClock(22000);
  h.api.enforceQualityIfNeeded();
  assert.equal(h.bridge.autoQualityLevel, 'hd1080');
  assert.equal(h.bridge.autoQualityBlockedUntil, 52000);
  assert.deepEqual(h.calls.slice(-2), [
    ['range', 'hd1080', 'hd1080'],
    ['set', 'hd1080'],
  ]);

  // 冷却期内即使缓冲恢复也不马上再升档
  h.state.current = 'hd1080';
  h.state.readyState = 4;
  h.setClock(35000);
  h.api.enforceQualityIfNeeded();
  assert.equal(h.bridge.autoQualityLevel, 'hd1080');
  assert.equal(h.calls.length, 4);

  h.setClock(53000);
  h.api.enforceQualityIfNeeded();
  assert.equal(h.bridge.autoQualityLevel, 'hd1440');
  assert.equal(h.calls.length, 6);
});

check('自动档升档 12 秒未生效则接受实际档位并冷却，不反复强制切档', () => {
  const h = createQualityHarness({
    pref: 'auto',
    available: ['hd2160', 'hd1440', 'hd1080', 'hd720', 'large'],
    current: 'hd1080',
    bufferAhead: 12,
  });
  h.api.enforceQualityIfNeeded();
  h.setClock(6000);
  h.api.enforceQualityIfNeeded();
  assert.equal(h.bridge.autoQualityLevel, 'hd1440');
  assert.equal(h.calls.length, 2);

  // YouTube 未按请求切到 1440P：等待 12 秒后接受实际 1080P 并冷却 30 秒
  h.setClock(12000);
  h.api.enforceQualityIfNeeded();
  assert.equal(h.bridge.autoQualityLevel, 'hd1440');
  h.setClock(18000);
  h.api.enforceQualityIfNeeded();
  assert.equal(h.bridge.autoQualityLevel, 'hd1080');
  assert.equal(h.bridge.autoQualityBlockedUntil, 48000);
  assert.equal(h.calls.length, 2);

  h.setClock(30000);
  h.api.enforceQualityIfNeeded();
  assert.equal(h.calls.length, 2);
  h.setClock(49000);
  h.api.enforceQualityIfNeeded();
  assert.equal(h.bridge.autoQualityLevel, 'hd1440');
  assert.equal(h.calls.length, 4);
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

check('changeOnce 开启时只更改一次，不执行 20 秒后的重试', () => {
  const h = createQualityHarness({
    pref: 'hd1080',
    available: ['hd1080', 'hd720', 'large'],
    current: 'hd720',
    options: { changeOnce: true },
  });
  h.api.enforceQualityIfNeeded();
  assert.deepEqual(h.calls, [
    ['range', 'hd1080', 'hd1080'],
    ['set', 'hd1080'],
  ]);
  assert.equal(h.bridge.qualityAttempts, 1);

  // 超过 20 秒仍未达到目标档位：只改一次，不再重试
  h.setClock(30000);
  h.api.enforceQualityIfNeeded();
  assert.equal(h.calls.length, 2);
  assert.equal(h.bridge.qualityAttempts, 1);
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

check('keepIfAlreadyHigh 关闭时仍会把更高画质压回首选档', () => {
  const h = createQualityHarness({
    pref: 'hd720',
    current: 'hd1080',
    options: { keepIfAlreadyHigh: false },
  });
  h.api.enforceQualityIfNeeded();
  assert.deepEqual(h.calls, [
    ['range', 'hd720', 'hd720'],
    ['set', 'hd720'],
  ]);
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

check('allowHigherQuality 开启时当前画质已高于首选档就不降档', () => {
  const h = createQualityHarness({
    pref: 'hd720',
    current: 'hd1080',
    options: { allowHigherQuality: true },
  });
  h.api.enforceQualityIfNeeded();
  assert.equal(h.calls.length, 0);
  assert.equal(h.bridge.qualityReached, true);
});

check('高级选项变化只重置固定档状态，不打断自动档当前档位', () => {
  assert.ok(
    /function resetFixedQualityState\(\)/.test(scriptSource),
    '固定档状态应独立重置'
  );
  assert.ok(
    /function resetQualityState\(\) \{\s*resetFixedQualityState\(\);[\s\S]*?resetAutoQualityState\(\);/.test(
      scriptSource
    ),
    '完整状态重置应同时包含固定档和自动档'
  );
  assert.ok(
    /if \(changed\) \{\s*resetFixedQualityState\(\);\s*if \(\(bridge\.qualityPref \|\| 'auto'\) !== 'auto'\) applyFixedQuality\(\);/.test(
      scriptSource
    ),
    '高级选项变化应只重置固定档并按新选项重新选档'
  );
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

check('播放设置：准高清720P 移入标清质量，高级选项文案更新', () => {
  const index1080 = qualitySource.indexOf("{ value: 'hd1080', label: '高清1080p' }");
  const index720 = qualitySource.indexOf("{ value: 'hd720', label: '准高清720P' }");
  const index480 = qualitySource.indexOf("{ value: 'large', label: '大(480p)' }");
  assert.ok(index1080 >= 0 && index720 > index1080 && index480 > index720, '准高清720P 应排在 1080P 之后、480P 之前');
  assert.ok(playbackSettingsSource.includes('QUALITY_FIXED_OPTIONS.slice(2, 5)'), '高清质量只保留 4K/2K/1080P');
  assert.ok(playbackSettingsSource.includes('QUALITY_FIXED_OPTIONS.slice(5)'), '标清质量从准高清720P 开始');
  assert.ok(playbackSettingsSource.includes('仅更改画面质量一次'));
  assert.ok(playbackSettingsSource.includes('允许播放器提升到更高画质'));
  assert.ok(!playbackSettingsSource.includes('仅更改播放机的质量一次'));
  assert.ok(!playbackSettingsSource.includes('允许播放机提升到更高的质量'));
});

console.log(`player-auto-quality: ${count} assertions passed`);