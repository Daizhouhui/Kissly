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
  LIQUID_TAB_BAR,
  canUseLiquidGlassTabBar,
  computeLiquidTabLayout,
  isLiquidGlassTabBarEnabled,
  lensDragStretch,
  tabIndexFromProgress,
  tabIndexFromX,
  tabProgressFromX,
  tabTintAmount,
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

// 几何：与竞品 iPhone 截图对照，胶囊宽 388pt 时单槽约 95.25pt，透镜比槽位宽 12pt。
const layout = computeLiquidTabLayout(388, 4);
assert.equal(layout.innerPadding, LIQUID_TAB_BAR.innerPadding);
assert.ok(Math.abs(layout.innerWidth - 381) < 1e-9);
assert.ok(Math.abs(layout.cellWidth - 95.25) < 1e-9);
assert.ok(Math.abs(layout.lensWidth - 107.25) < 1e-9);
assert.ok(Math.abs(layout.lensLeft - -2.5) < 1e-9);
assert.ok(Math.abs(layout.lensHeight - 55) < 1e-9);

// 手指落在各 Tab 中心时，连续进度正好是 0/1/2/3。
for (let index = 0; index < 4; index += 1) {
  const x = layout.innerPadding + (index + 0.5) * layout.cellWidth;
  const progress = tabProgressFromX(x, 388, 4);
  assert.ok(Math.abs(progress - index) < 1e-9);
  assert.equal(tabIndexFromProgress(progress, 4), index);
  assert.equal(tabIndexFromX(x, 388, 4), index);
}

// 拖出胶囊边界时进度钳制在首尾槽位，不会越界。
assert.equal(tabProgressFromX(-100, 388, 4), 0);
assert.equal(tabProgressFromX(9999, 388, 4), 3);
assert.equal(tabIndexFromX(-100, 388, 4), 0);
assert.equal(tabIndexFromX(9999, 388, 4), 3);
assert.equal(tabIndexFromProgress(-2, 4), 0);
assert.equal(tabIndexFromProgress(9, 4), 3);

// 拖动到两个 Tab 之间时按最近槽位吸附。
assert.equal(tabIndexFromProgress(0.49, 4), 0);
assert.equal(tabIndexFromProgress(0.5, 4), 1);
assert.equal(tabIndexFromProgress(1.72, 4), 2);
assert.equal(tabIndexFromProgress(2.3, 4), 2);

// 图标/文字强调随透镜连续过渡，中点两侧各占一半。
assert.equal(tabTintAmount(0, 0), 1);
assert.equal(tabTintAmount(0, 1), 0);
assert.equal(tabTintAmount(0.5, 0), 0.5);
assert.equal(tabTintAmount(0.5, 1), 0.5);
assert.equal(tabTintAmount(1.25, 1), 0.75);
assert.equal(tabTintAmount(3, 0), 0);

// 透镜形变只取决于离最近槽位的距离：槽位中心为 0，两个槽位正中为 1。
assert.equal(lensDragStretch(0), 0);
assert.equal(lensDragStretch(1), 0);
assert.equal(lensDragStretch(2), 0);
assert.equal(lensDragStretch(Number.NaN), 0);
assert.ok(Math.abs(lensDragStretch(0.5) - 1) < 1e-9);
assert.ok(Math.abs(lensDragStretch(1.5) - 1) < 1e-9);
assert.ok(Math.abs(lensDragStretch(0.25) - 0.5) < 1e-9);
assert.ok(Math.abs(lensDragStretch(2.3) - 0.6) < 1e-9);
assert.ok(Math.abs(lensDragStretch(2.75) - 0.5) < 1e-9);

console.log('tab-bar-glass: passed');