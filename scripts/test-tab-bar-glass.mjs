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
  LIQUID_TAB_ITEM,
  canUseLiquidGlassTabBar,
  computeLiquidTabLayout,
  isLiquidGlassTabBarEnabled,
  liquidGlassPillTransform,
  pillCenterForIndex,
  pillCenterFromX,
  pillOverflowFromX,
  tabIndexFromProgress,
  tabIndexFromX,
  tabProgressFromPillCenter,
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

// 几何：与竞品 iPhone 截图对照，胶囊宽 388pt 时单槽约 95.25pt，
// 选中胶囊指示器比槽位左右各内缩 2pt，始终嵌套在外胶囊轮廓内。
const layout = computeLiquidTabLayout(388, 4);
assert.equal(layout.innerPadding, LIQUID_TAB_BAR.innerPadding);
assert.ok(Math.abs(layout.innerWidth - 381) < 1e-9);
assert.ok(Math.abs(layout.cellWidth - 95.25) < 1e-9);
assert.ok(Math.abs(layout.pillWidth - 91.25) < 1e-9);
assert.ok(Math.abs(layout.pillLeft - 5.5) < 1e-9);
assert.ok(Math.abs(layout.pillHeight - 55) < 1e-9);
assert.ok(Math.abs(layout.firstSlotCenter - 51.125) < 1e-9);
assert.ok(Math.abs(layout.lastSlotCenter - 336.875) < 1e-9);

// 手指落在各 Tab 中心时，连续进度正好是 0/1/2/3。
for (let index = 0; index < 4; index += 1) {
  const x = layout.innerPadding + (index + 0.5) * layout.cellWidth;
  const progress = tabProgressFromX(x, 388, 4);
  assert.ok(Math.abs(progress - index) < 1e-9);
  assert.equal(tabIndexFromProgress(progress, 4), index);
  assert.equal(tabIndexFromX(x, 388, 4), index);
  const center = pillCenterForIndex(index, 388, 4);
  assert.ok(Math.abs(center - x) < 1e-9);
  assert.ok(Math.abs(tabProgressFromPillCenter(center, 388, 4) - index) < 1e-9);
}

// 拖出胶囊边界时进度钳制在首尾槽位，不会越界。
assert.equal(tabProgressFromX(-100, 388, 4), 0);
assert.equal(tabProgressFromX(9999, 388, 4), 3);
assert.equal(tabIndexFromX(-100, 388, 4), 0);
assert.equal(tabIndexFromX(9999, 388, 4), 3);
assert.equal(tabIndexFromProgress(-2, 4), 0);
assert.equal(tabIndexFromProgress(9, 4), 3);
assert.equal(tabProgressFromPillCenter(-9999, 388, 4), 0);
assert.equal(tabProgressFromPillCenter(9999, 388, 4), 3);

// 拖动到两个 Tab 之间时按最近槽位吸附。
assert.equal(tabIndexFromProgress(0.49, 4), 0);
assert.equal(tabIndexFromProgress(0.5, 4), 1);
assert.equal(tabIndexFromProgress(1.72, 4), 2);
assert.equal(tabIndexFromProgress(2.3, 4), 2);

// 指示器中心跟手但钳制在首尾槽位中心；手势外越界量用于弹性拉伸。
assert.ok(Math.abs(pillCenterFromX(100, 388, 4) - 100) < 1e-9);
assert.ok(Math.abs(pillCenterFromX(-20, 388, 4) - layout.firstSlotCenter) < 1e-9);
assert.ok(Math.abs(pillCenterFromX(9999, 388, 4) - layout.lastSlotCenter) < 1e-9);
assert.equal(pillOverflowFromX(100, 388, 4), 0);
assert.equal(pillOverflowFromX(layout.firstSlotCenter - 30, 388, 4), -30);
assert.equal(pillOverflowFromX(layout.lastSlotCenter + 42, 388, 4), 42);

// 图标/文字强调随指示器连续过渡，中点两侧各占一半。
assert.equal(tabTintAmount(0, 0), 1);
assert.equal(tabTintAmount(0, 1), 0);
assert.equal(tabTintAmount(0.5, 0), 0.5);
assert.equal(tabTintAmount(0.5, 1), 0.5);
assert.equal(tabTintAmount(1.25, 1), 0.75);
assert.equal(tabTintAmount(3, 0), 0);
assert.equal(tabTintAmount(Number.NaN, 0), 0);

// 弹性指示器：静止时完全复位。
const neutral = liquidGlassPillTransform(0, 0, 45, 0, 0);
assert.equal(neutral.translateX, 0);
assert.equal(neutral.scaleX, 1);
assert.equal(neutral.scaleY, 1);

// 按压放大：pressed 0→1 时玻璃胶囊平滑放大到 pressPillScale；
// 按下、点击与拖动共用同一放大态，松手由释放动画回弹。
assert.ok(LIQUID_TAB_BAR.pressPillScale >= 1.15);
const pressed = liquidGlassPillTransform(1, 0, 45, 0, 0);
assert.ok(Math.abs(pressed.scaleX - LIQUID_TAB_BAR.pressPillScale) < 1e-9);
assert.ok(Math.abs(pressed.scaleY - LIQUID_TAB_BAR.pressPillScale) < 1e-9);
assert.equal(pressed.translateX, 0);
const halfPressed = liquidGlassPillTransform(0.5, 0, 45, 0, 0);
assert.ok(halfPressed.scaleX > 1 && halfPressed.scaleX < LIQUID_TAB_BAR.pressPillScale);
assert.ok(halfPressed.scaleY > 1 && halfPressed.scaleY < LIQUID_TAB_BAR.pressPillScale);

// 越界弹性拉动：向左为负位移并横向拉长、纵向压扁；向右对称；极限有界。
const pulledLeft = liquidGlassPillTransform(0, -56, 45, 0, 0);
assert.ok(pulledLeft.translateX < 0);
assert.ok(pulledLeft.scaleX > 1);
assert.ok(pulledLeft.scaleY < 1);
assert.ok(pulledLeft.scaleX < 1 + LIQUID_TAB_BAR.maxOverflowStretch);
assert.ok(pulledLeft.scaleY > 1 - LIQUID_TAB_BAR.maxOverflowCompress);
const pulledRight = liquidGlassPillTransform(0, 56, 45, 0, 0);
assert.ok(pulledRight.translateX > 0);
assert.ok(Math.abs(pulledRight.scaleX - pulledLeft.scaleX) < 1e-9);
const pulledFar = liquidGlassPillTransform(0, 99999, 45, 0, 0);
assert.ok(pulledFar.translateX <= 45 * LIQUID_TAB_BAR.maxOverflowStretch + 1e-9);
assert.ok(pulledFar.scaleX <= 1 + LIQUID_TAB_BAR.maxOverflowStretch + 1e-9);
assert.ok(pulledFar.scaleY >= 1 - LIQUID_TAB_BAR.maxOverflowCompress - 1e-9);
// 越界拉力是递减的：同样 +20px 增量，前半段位移大于后半段。
const pullAt = (px) => Math.abs(liquidGlassPillTransform(0, -px, 45, 0, 0).translateX);
assert.ok(pullAt(20) - pullAt(0) > pullAt(60) - pullAt(40));
// 极端数值不会产生 NaN。
assert.equal(Number.isFinite(liquidGlassPillTransform(0, Number.NaN, 45, 0, 0).translateX), true);

// 速度拉伸：快速滑动时横向拉长、纵向收窄，达到上限后不再增大。
const fast = liquidGlassPillTransform(0, 0, 45, 1600, 0);
assert.ok(fast.scaleX > 1 && fast.scaleX < 1 + LIQUID_TAB_BAR.maxVelocityStretch);
assert.ok(fast.scaleY < 1);
const faster = liquidGlassPillTransform(0, 0, 45, 99999, 0);
assert.ok(faster.scaleX <= 1 + LIQUID_TAB_BAR.maxVelocityStretch + 1e-9);
assert.ok(Math.abs(faster.scaleX - liquidGlassPillTransform(0, 0, 45, -99999, 0).scaleX) < 1e-9);
assert.equal(Number.isFinite(liquidGlassPillTransform(0, 0, 45, Number.NaN, 0).scaleX), true);

// 图标文字休息态有轻微缩放感，选中/按压时通过交叉过渡恢复 1.0；胶囊磨砂层有平滑消退参数。
assert.ok(LIQUID_TAB_ITEM.restScale > 0.9 && LIQUID_TAB_ITEM.restScale < 1);
assert.ok(LIQUID_TAB_ITEM.emphasisTransitionMs >= 100);
assert.ok(LIQUID_TAB_ITEM.frostFadeMax > 0 && LIQUID_TAB_ITEM.frostFadeMax < 1);
assert.ok(LIQUID_TAB_ITEM.frostReleaseMs > LIQUID_TAB_ITEM.frostPressFadeMs);

// 切换 Tab 的拉伸-挤压-回弹：squish 1 时横向拉长、纵向压扁；弹簧过冲负值时反向微颤。
// 外壳横向脉动应小于纵向，胶囊纵向挤压幅度保持明显。
assert.ok(LIQUID_TAB_BAR.pressBarScaleX > 1);
assert.ok(LIQUID_TAB_BAR.pressBarScaleX < LIQUID_TAB_BAR.pressBarScale);
assert.ok(LIQUID_TAB_BAR.maxSwitchSquash >= 0.16);
assert.ok(LIQUID_TAB_BAR.maxOverflowCompress >= 0.16);
const squished = liquidGlassPillTransform(0, 0, 45, 0, 1);
assert.ok(Math.abs(squished.scaleX - (1 + LIQUID_TAB_BAR.maxSwitchStretch)) < 1e-9);
assert.ok(Math.abs(squished.scaleY - (1 - LIQUID_TAB_BAR.maxSwitchSquash)) < 1e-9);
const rebound = liquidGlassPillTransform(0, 0, 45, 0, -0.3);
assert.ok(rebound.scaleX < 1);
assert.ok(rebound.scaleY > 1);
assert.ok(rebound.scaleX > 0.9 && rebound.scaleY < 1.1);

// 同时按压 + 速度 + 越界 + 切换时仍保持有界、有限。
const combined = liquidGlassPillTransform(1, -120, 45, 2200, 0.8);
assert.ok(combined.scaleX > 1 && combined.scaleX < 2);
assert.ok(combined.scaleY > 0.5 && combined.scaleY < 1.5);
assert.ok(Number.isFinite(combined.translateX));

console.log('tab-bar-glass: passed');