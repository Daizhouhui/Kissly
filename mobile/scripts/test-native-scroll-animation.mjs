import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = readFileSync(
  new URL('../app/player.tsx', import.meta.url),
  'utf8'
);

let count = 0;
function check(name, fn) {
  fn();
  count += 1;
  console.log(`  ok ${count}. ${name}`);
}

const start = source.indexOf('const animateTranscriptTo =');
const end = source.indexOf('const pinCueAtTop =', start);
const fn = start >= 0 && end > start ? source.slice(start, end) : '';
const startPin = source.indexOf('const pinCueAtTop =');
const endPin = source.indexOf('const runCueScroll =', startPin);
const pinFn = startPin >= 0 && endPin > startPin ? source.slice(startPin, endPin) : '';

check('OPT-O5: animateTranscriptTo 改用原生滚动动画，不再 JS rAF 每帧驱动', () => {
  assert.ok(fn, '未找到 animateTranscriptTo');
  assert.ok(fn.includes('scrollToOffset({ offset: to, animated: true })'), '应调用原生 animated 滚动');
  assert.ok(!fn.includes('requestAnimationFrame('), '不应再有 JS 帧循环');
  assert.ok(!fn.includes('cancelAnimationFrame('));
  assert.ok(!fn.includes('Math.pow(1 - progress'), '旧的 JS ease-out 计算应移除');
  // 微小距离直接落位，避免无意义的原生动画
  assert.ok(fn.includes('animated: false'));
});

check('OPT-O5: 旧的 rAF 取消句柄与调用已清理', () => {
  assert.ok(!source.includes('tapScrollFrameRef'));
  assert.ok(!source.includes('cancelTapScrollAnimation'));
  assert.ok(!source.includes('cancelAnimationFrame(tap'));
});

check('OPT-O5: 点击字幕置顶路径仍通过 animateTranscriptTo 触发', () => {
  assert.ok(pinFn, '未找到 pinCueAtTop');
  assert.ok(pinFn.includes('animateTranscriptTo('));
  assert.ok(source.includes('animateTranscriptTo(Math.max(0, offset))'), 'finish 回退路径仍调用');
});

console.log(`native-scroll-animation: ${count} checks passed`);