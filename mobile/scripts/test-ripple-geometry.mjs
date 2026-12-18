import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolveRippleCenter } from '../src/ui/rippleGeometry.ts';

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

console.log(`ripple-geometry: ${count} assertions passed`);