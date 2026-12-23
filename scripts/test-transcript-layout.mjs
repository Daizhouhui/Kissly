import assert from 'node:assert/strict';

import {
  DEFAULT_TRANSCRIPT_FALLBACK,
  createTranscriptLayout,
  ensureTranscriptLayout,
  resetTranscriptLayout,
  setTranscriptRowHeight,
  transcriptContentHeight,
  transcriptItemLayout,
  updateTranscriptFallback,
} from '../src/core/transcriptLayout.ts';

let count = 0;
function check(name, fn) {
  fn();
  count += 1;
  console.log(`  ok ${count}. ${name}`);
}

/** 暴力参考实现：每次都从 0 累加，模拟旧版 getItemLayout 的语义。 */
function bruteForce(lengths, fallback, index) {
  let offset = 0;
  for (let i = 0; i < index; i += 1) {
    offset += lengths[i] > 0 ? lengths[i] : fallback;
  }
  return { offset, length: lengths[index] > 0 ? lengths[index] : fallback };
}

check('空列表返回 fallback 长度且 offset 为 0', () => {
  const state = createTranscriptLayout();
  const layout = transcriptItemLayout(state, 0, 0);
  assert.equal(layout.offset, 0);
  assert.equal(layout.length, DEFAULT_TRANSCRIPT_FALLBACK);
});

check('未测量时按 fallback 线性累加', () => {
  const state = createTranscriptLayout();
  ensureTranscriptLayout(state, 10);
  assert.equal(transcriptItemLayout(state, 0, 10).offset, 0);
  assert.equal(transcriptItemLayout(state, 3, 10).offset, 140 * 3);
  assert.equal(transcriptItemLayout(state, 9, 10).offset, 140 * 9);
});

check('写入实测行高后后续 offset 立即修正', () => {
  const state = createTranscriptLayout();
  ensureTranscriptLayout(state, 6);
  assert.equal(setTranscriptRowHeight(state, 2, 200), true);
  assert.equal(transcriptItemLayout(state, 2, 6).length, 200);
  assert.equal(transcriptItemLayout(state, 3, 6).offset, 140 * 2 + 200);
  assert.equal(transcriptItemLayout(state, 5, 6).offset, 140 * 2 + 200 + 140 * 2);
});

check('同值重复写入是空操作，不制造脏区间', () => {
  const state = createTranscriptLayout();
  ensureTranscriptLayout(state, 4);
  setTranscriptRowHeight(state, 1, 90);
  transcriptItemLayout(state, 3, 4);
  assert.equal(state.dirtyFrom, state.total);
  assert.equal(setTranscriptRowHeight(state, 1, 90), false);
  assert.equal(state.dirtyFrom, state.total);
});

check('越界与非法高度被忽略', () => {
  const state = createTranscriptLayout();
  ensureTranscriptLayout(state, 3);
  assert.equal(setTranscriptRowHeight(state, -1, 100), false);
  assert.equal(setTranscriptRowHeight(state, 3, 100), false);
  assert.equal(setTranscriptRowHeight(state, 0, Number.NaN), false);
  assert.equal(setTranscriptRowHeight(state, 0, 0), false);
});

check('fallback 跟随实测均值持续更新（不锁死）', () => {
  const state = createTranscriptLayout();
  ensureTranscriptLayout(state, 20);
  assert.equal(updateTranscriptFallback(state, 1200, 8), true);
  assert.equal(state.fallback, 150);
  // 后面测到的真实行更矮时，均值必须跟着降，否则未测量行的累计 offset 会越走越偏
  assert.equal(updateTranscriptFallback(state, 2000, 20), true);
  assert.equal(state.fallback, 100);
});

check('均值变化小于 1px 时不置脏（避免逐行测量反复全量重建）', () => {
  const state = createTranscriptLayout();
  ensureTranscriptLayout(state, 10);
  updateTranscriptFallback(state, 1200, 8);
  transcriptItemLayout(state, 9, 10);
  assert.equal(state.dirtyFrom, state.total);
  // 1203/8 = 150.375，四舍五入仍是 150，不构成变化
  assert.equal(updateTranscriptFallback(state, 1203, 8), false);
  assert.equal(state.dirtyFrom, state.total);
});

check('均值变化后会触发一次全量重建（offset 使用新均值）', () => {
  const state = createTranscriptLayout();
  ensureTranscriptLayout(state, 5);
  transcriptItemLayout(state, 4, 5);
  updateTranscriptFallback(state, 1000, 8);
  assert.equal(state.dirtyFrom, 0);
  const layout = transcriptItemLayout(state, 4, 5);
  assert.equal(layout.offset, 500);
});

check('均值下限兜底，非法样本被忽略', () => {
  const state = createTranscriptLayout();
  ensureTranscriptLayout(state, 3);
  assert.equal(updateTranscriptFallback(state, 8, 10), true);
  assert.equal(state.fallback, 40);
  assert.equal(updateTranscriptFallback(state, Number.NaN, 2), false);
  assert.equal(updateTranscriptFallback(state, 100, 0), false);
});

check('行数扩展保留已测量行高并保持 offset 连续', () => {
  const state = createTranscriptLayout();
  ensureTranscriptLayout(state, 3);
  setTranscriptRowHeight(state, 0, 100);
  transcriptItemLayout(state, 2, 3);
  ensureTranscriptLayout(state, 6);
  assert.equal(transcriptItemLayout(state, 1, 6).offset, 100);
  assert.equal(transcriptItemLayout(state, 5, 6).offset, 100 + 140 * 4);
});

check('行数收缩后不再越界读取', () => {
  const state = createTranscriptLayout();
  ensureTranscriptLayout(state, 8);
  setTranscriptRowHeight(state, 7, 300);
  ensureTranscriptLayout(state, 3);
  const layout = transcriptItemLayout(state, 7, 3);
  assert.equal(layout.index, 7);
  assert.equal(layout.offset, 140 * 2);
  assert.equal(state.lengths.length, 3);
});

check('reset 清空全部测量值', () => {
  const state = createTranscriptLayout();
  ensureTranscriptLayout(state, 4);
  setTranscriptRowHeight(state, 2, 500);
  updateTranscriptFallback(state, 1200, 8);
  resetTranscriptLayout(state);
  assert.equal(state.total, 0);
  assert.equal(state.lengths.length, 0);
});

check('contentHeight 等于各行长度之和', () => {
  const state = createTranscriptLayout();
  ensureTranscriptLayout(state, 5);
  setTranscriptRowHeight(state, 0, 80);
  setTranscriptRowHeight(state, 4, 260);
  assert.equal(transcriptContentHeight(state), 80 + 140 * 3 + 260);
});

check('随机 600 组与暴力实现逐项对拍', () => {
  for (let round = 0; round < 600; round += 1) {
    const total = 1 + Math.floor(Math.random() * 40);
    const state = createTranscriptLayout();
    ensureTranscriptLayout(state, total);
    const lengths = new Array(total).fill(0);
    const mutations = 1 + Math.floor(Math.random() * 12);
    for (let m = 0; m < mutations; m += 1) {
      const index = Math.floor(Math.random() * total);
      const height = Math.round((40 + Math.random() * 260) * 100) / 100;
      if (Math.random() < 0.25) {
        const same = lengths[index] > 0 ? lengths[index] : height;
        setTranscriptRowHeight(state, index, same);
        if (lengths[index] === 0) lengths[index] = same;
      } else {
        setTranscriptRowHeight(state, index, height);
        lengths[index] = height;
      }
    }
    for (let index = 0; index < total; index += 1) {
      const expected = bruteForce(lengths, DEFAULT_TRANSCRIPT_FALLBACK, index);
      const actual = transcriptItemLayout(state, index, total);
      assert.equal(actual.offset, expected.offset, `round ${round} index ${index}`);
      assert.equal(actual.length, expected.length, `round ${round} index ${index}`);
    }
  }
});

check('顺序上升读取是 O(1) 摊还（避免回归成每帧全量重算）', () => {
  const state = createTranscriptLayout();
  const total = 612;
  ensureTranscriptLayout(state, total);
  for (let i = 0; i < 12; i += 1) setTranscriptRowHeight(state, i, 120 + i);
  transcriptItemLayout(state, 11, total);
  assert.equal(state.dirtyFrom, total);
  for (let i = 0; i < 40; i += 1) {
    transcriptItemLayout(state, i, total);
    assert.equal(state.dirtyFrom, total);
  }
});

console.log(`transcript-layout: ${count} assertions passed`);