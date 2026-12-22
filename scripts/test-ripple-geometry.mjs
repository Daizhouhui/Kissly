import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  computeRippleGeometry,
  exceedsRippleMoveSlop,
  isCompactRippleControl,
  resolveRippleAnchor,
  resolveRippleCenter,
} from '../src/ui/rippleGeometry.ts';

let count = 0;
function check(name, fn) {
  fn();
  count += 1;
  console.log(`  ok ${count}. ${name}`);
}

check('优先用 pageX/pageY 减去容器窗口坐标作为圆心', () => {
  const center = resolveRippleCenter({
    pageX: 250,
    pageY: 680,
    originLeft: 200,
    originTop: 600,
    width: 300,
    height: 200,
    // iOS 极端情况：locationX 相对的是子 Text，数值错误
    locationX: 5,
    locationY: 5,
  });
  assert.deepEqual(center, { x: 50, y: 80, width: 300, height: 200 });
});

check('四个角落与边缘的落点都准确', () => {
  const base = { originLeft: 100, originTop: 200, width: 300, height: 120 };
  assert.deepEqual(resolveRippleCenter({ ...base, pageX: 100, pageY: 200 }).x, 0);
  assert.deepEqual(resolveRippleCenter({ ...base, pageX: 100, pageY: 200 }).y, 0);
  assert.deepEqual(resolveRippleCenter({ ...base, pageX: 400, pageY: 320 }), {
    x: 300,
    y: 120,
    width: 300,
    height: 120,
  });
  assert.deepEqual(resolveRippleCenter({ ...base, pageX: 250, pageY: 260 }), {
    x: 150,
    y: 60,
    width: 300,
    height: 120,
  });
});

check('窗口坐标越界时钳制到容器内', () => {
  const center = resolveRippleCenter({
    pageX: 50,
    pageY: 900,
    originLeft: 100,
    originTop: 200,
    width: 300,
    height: 120,
  });
  assert.equal(center.x, 0);
  assert.equal(center.y, 120);
});

check('没有窗口坐标时退回 locationX/locationY', () => {
  const center = resolveRippleCenter({
    width: 200,
    height: 100,
    locationX: 12,
    locationY: 34,
  });
  assert.deepEqual(center, { x: 12, y: 34, width: 200, height: 100 });
});

check('窗口坐标缺失（NaN/undefined）时退回 location', () => {
  const center = resolveRippleCenter({
    pageX: Number.NaN,
    pageY: 10,
    originLeft: 0,
    originTop: 0,
    width: 200,
    height: 100,
    locationX: 70,
    locationY: 20,
  });
  assert.deepEqual(center, { x: 70, y: 20, width: 200, height: 100 });
});

check('AppPressable 使用 measureInWindow + pageX/pageY 计算落点，而不是直接信任 locationX', () => {
  const source = readFileSync(new URL('../src/ui/app-pressable.tsx', import.meta.url), 'utf8');
  assert.ok(/node\.measureInWindow\(/.test(source));
  assert.ok(/resolveRippleCenter\(\{\s*pageX,\s*pageY,/.test(source));
  assert.ok(/ref=\{setContainerRef\}/.test(source));
});

check('ripple-pressable 只是 AppPressable 的别名，双端共用同一套落点逻辑', () => {
  const alias = readFileSync(new URL('../src/ui/ripple-pressable.tsx', import.meta.url), 'utf8');
  assert.ok(/AppPressable as RipplePressable/.test(alias));
  assert.ok(!/locationX/.test(alias));
});

check('滑动位移超过阈值才取消点击水波纹，阈值内抖动不取消', () => {
  assert.equal(
    exceedsRippleMoveSlop({ x: 100, y: 100 }, { x: 104, y: 105 }, 8),
    false
  );
  assert.equal(
    exceedsRippleMoveSlop({ x: 100, y: 100 }, { x: 107, y: 106 }, 8),
    true
  );
  assert.equal(exceedsRippleMoveSlop(null, { x: 0, y: 0 }, 8), false);
  assert.equal(exceedsRippleMoveSlop({ x: 0, y: 0 }, { x: Number.NaN, y: 0 }, 8), false);
});

check('小按钮、图标、胶囊与落在热区外的触点都从中心扩散，避免边缘裁切', () => {
  assert.equal(isCompactRippleControl(44, 44), true);
  assert.equal(isCompactRippleControl(56, 56), true);
  assert.equal(isCompactRippleControl(150, 44), true);
  assert.equal(isCompactRippleControl(64, 64), true);
  assert.equal(isCompactRippleControl(360, 88), false);
  assert.deepEqual(
    resolveRippleAnchor({ x: 1, y: 2, width: 44, height: 44 }),
    { x: 22, y: 22, width: 44, height: 44 }
  );
  assert.deepEqual(
    resolveRippleAnchor({ x: -10, y: 20, width: 360, height: 100, edgeInset: 12 }),
    { x: 180, y: 50, width: 360, height: 100 }
  );
});

check('大卡片追随触点但向内收边，不会紧贴边框起跳', () => {
  assert.deepEqual(
    resolveRippleAnchor({ x: 2, y: 98, width: 360, height: 100, edgeInset: 12 }),
    { x: 12, y: 88, width: 360, height: 100 }
  );
  assert.deepEqual(
    resolveRippleAnchor({ x: 180, y: 40, width: 360, height: 100, edgeInset: 12 }),
    { x: 180, y: 40, width: 360, height: 100 }
  );
});

check('波纹从约 24dp 小圆开始扩散，大卡片首帧不会出现一大块色块', () => {
  const small = computeRippleGeometry({ x: 22, y: 22, width: 44, height: 44 });
  assert.ok(small.startScale <= 0.2);
  assert.ok(small.size >= 24);
  const big = computeRippleGeometry({ x: 180, y: 80, width: 360, height: 200 });
  assert.ok(big.startScale < 0.06);
  assert.ok(big.startScale * big.size <= 24.01);
});

check('所有 AppPressable 与底部 Tab 共用按压判定器：先延迟+位移判定，再显示波纹', () => {
  const pressable = readFileSync(
    new URL('../src/ui/app-pressable.tsx', import.meta.url),
    'utf8'
  );
  assert.ok(/usePressRippleGate\(/.test(pressable));
  assert.ok(/RIPPLE\.pressDelay/.test(pressable));
  assert.ok(/RIPPLE\.moveSlop/.test(pressable));
  assert.ok(/resolveRippleAnchor\(/.test(pressable));
  assert.ok(/onPressMove=\{handlePressMove\}/.test(pressable));
  const tabs = readFileSync(new URL('../app/(tabs)/_layout.tsx', import.meta.url), 'utf8');
  assert.ok(/usePressRippleGate\(/.test(tabs));
  assert.ok(/onPressMove=\{rippleGate\.handlePressMove\}/.test(tabs));
});

console.log(`ripple-geometry: ${count} assertions passed`);