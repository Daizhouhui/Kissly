import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const player =
  readFileSync(new URL('../app/player.tsx', import.meta.url), 'utf8') +
  '\n' +
  readFileSync(new URL('../src/core/playerWebScript.ts', import.meta.url), 'utf8');

let count = 0;
function check(name, fn) {
  fn();
  count += 1;
  console.log(`  ok ${count}. ${name}`);
}
function matches(pattern, label) {
  assert.ok(pattern.test(player), `expected player.tsx to contain: ${label || pattern}`);
}
function notMatches(pattern) {
  assert.ok(!pattern.test(player), `player.tsx must not contain: ${pattern}`);
}

check('自动画质不再调用会锁 360P 的 default/auto 重置序列', () => {
  notMatches(/setPlaybackQuality\(['"]default['"]\)/);
  notMatches(/setPlaybackQuality\(['"]auto['"]\)/);
  notMatches(/setPlaybackQualityRange\(['"]auto['"],\s*['"]auto['"]\)/);
});

check('自动档由桥接自适应控制器接管', () => {
  matches(/function enforceAutoQuality\(force\)/);
  matches(/if \(pref === 'auto'\) \{\s*resetQualityState\(\);\s*enforceAutoQuality\(!!force\);\s*return;\s*\}/);
  matches(/if \(!bridge\.qualityPref \|\| bridge\.qualityPref === 'auto'\) \{\s*enforceAutoQuality\(false\);\s*return;\s*\}/);
});

check('自动档 720P 起步并按稳定时长逐档升级', () => {
  matches(/AUTO_QUALITY_START_HEIGHT = 720/);
  matches(/if \(bufferAhead < 8\)/);
  matches(/now - bridge\.autoQualityStableSince < 8000/);
  matches(/applyAutoQualityLevel\(p, levels\[currentIndex \+ 1\], now\)/);
});

check('自动档在缓冲不足或卡顿时降档并冷却一段时间', () => {
  matches(/var starving = !!bridge\.buffering \|\| bufferAhead < 1\.2;/);
  matches(/now - bridge\.autoQualityStarvingSince < 2000/);
  matches(/applyAutoQualityLevel\(p, levels\[currentIndex - 1\], now\)/);
  matches(/bridge\.autoQualityBlockedUntil = now \+ 15000/);
});

check('自动档上限参考设备屏幕物理分辨率，且固定档位会清理自动状态', () => {
  matches(/screenCap = Math\.round\(Math\.max\(sw, sh\) \* \(window\.devicePixelRatio \|\| 1\)\)/);
  matches(/AUTO_QUALITY_FALLBACK_CAP = 1080/);
  matches(/resetAutoQualityState\(\);\s*\n\s*var now = Date\.now\(\);/);
});

console.log(`player-auto-quality: ${count} assertions passed`);