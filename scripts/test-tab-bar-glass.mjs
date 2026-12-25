import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import ts from 'typescript';

const scriptDir = dirname(fileURLToPath(import.meta.url));

function loadTs(file) {
  const absolute = resolve(file);
  const compiled = ts.transpileModule(readFileSync(absolute, 'utf8'), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
  }).outputText;
  const module = { exports: {} };
  vm.runInNewContext(compiled, {
    module,
    exports: module.exports,
    require: () => {
      throw new Error('Unexpected import');
    },
  });
  return module.exports;
}

const {
  FLOATING_TAB_BAR,
  canUseLiquidGlassTabBar,
  floatingTabBarFrame,
  floatingTabBarPalette,
  isLiquidGlassTabBarEnabled,
} = loadTs(resolve(scriptDir, '../src/core/tabBarGlass.ts'));

assert.equal(canUseLiquidGlassTabBar('ios', true, true), true);
assert.equal(canUseLiquidGlassTabBar('ios', false, true), false);
assert.equal(canUseLiquidGlassTabBar('ios', true, false), false);
assert.equal(canUseLiquidGlassTabBar('android', true, true), false);
assert.equal(canUseLiquidGlassTabBar('web', true, true), false);

assert.equal(isLiquidGlassTabBarEnabled(true, true), true);
assert.equal(isLiquidGlassTabBarEnabled(true, undefined), true);
assert.equal(isLiquidGlassTabBarEnabled(true, false), false);
assert.equal(isLiquidGlassTabBarEnabled(false, true), false);
assert.equal(isLiquidGlassTabBarEnabled(false, undefined), false);

// 悬浮几何：刘海屏（底部安全区 34pt）与无安全区机型都保持两侧 20pt 留白、
// 胶囊高度/圆角固定，底边与安全区的关系沿用改造前的视觉。
const notched = floatingTabBarFrame({ left: 0, right: 0, bottom: 34 });
assert.equal(notched.height, FLOATING_TAB_BAR.height);
assert.equal(notched.borderRadius, FLOATING_TAB_BAR.height / 2);
assert.equal(notched.left, FLOATING_TAB_BAR.sideGap);
assert.equal(notched.right, FLOATING_TAB_BAR.sideGap);
assert.equal(notched.bottom, 34 - FLOATING_TAB_BAR.bottomSafeOffset);

const flatBottom = floatingTabBarFrame({ left: 0, right: 0, bottom: 0 });
assert.equal(flatBottom.bottom, FLOATING_TAB_BAR.minBottom);

// 横向安全区（横屏 / 圆角屏）叠加到左右留白，不会被覆盖。
const landscape = floatingTabBarFrame({ left: 44, right: 44, bottom: 21 });
assert.equal(landscape.left, FLOATING_TAB_BAR.sideGap + 44);
assert.equal(landscape.right, FLOATING_TAB_BAR.sideGap + 44);

// 异常值不产生 NaN，且不会把底栏推到屏幕外。
const bad = floatingTabBarFrame({ left: Number.NaN, right: -10, bottom: Number.NaN });
assert.equal(bad.left, FLOATING_TAB_BAR.sideGap);
assert.equal(bad.right, FLOATING_TAB_BAR.sideGap);
assert.equal(bad.bottom, FLOATING_TAB_BAR.minBottom);

// 配色：浅色靠乳白提升通透度、深色靠低透明中性色压底，且都有三段光泽渐变。
const light = floatingTabBarPalette(false);
const dark = floatingTabBarPalette(true);
assert.equal(light.sheen.length, 3);
assert.equal(dark.sheen.length, 3);
for (const color of [light.backdrop, light.border, ...light.sheen]) {
  assert.match(color, /^rgba\(/);
}
for (const color of [dark.backdrop, dark.border, ...dark.sheen]) {
  assert.match(color, /^rgba\(/);
}
assert.notEqual(light.backdrop, dark.backdrop);
assert.notEqual(light.border, dark.border);
// 深色背景需要更重的投影才能与内容分层。
assert.ok(dark.shadowOpacity > light.shadowOpacity);

console.log('tab-bar-glass: passed');