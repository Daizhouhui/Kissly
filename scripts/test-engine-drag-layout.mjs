import assert from 'node:assert/strict';

import { moveAutoOrderItem } from '../src/core/translate/autoOrder.ts';
import {
  computeEngineDomSlots,
  shiftedDragSlot,
} from '../src/core/translate/dragLayout.ts';

let count = 0;
function check(name, fn) {
  fn();
  count += 1;
  console.log(`  ok ${count}. ${name}`);
}

check('fixed DOM order maps each row to its current business slot', () => {
  assert.deepEqual(
    computeEngineDomSlots(
      ['google', 'google2', 'microsoft'],
      ['microsoft', 'google', 'google2']
    ),
    [1, 2, 0]
  );
  assert.deepEqual(
    computeEngineDomSlots(
      ['deepseek', 'siliconflow', 'openrouter', 'openai'],
      ['siliconflow', 'openrouter', 'deepseek', 'openai']
    ),
    [2, 0, 1, 3]
  );
});

check('rows missing from the order fall back to their DOM index', () => {
  assert.deepEqual(computeEngineDomSlots(['a', 'b', 'c'], ['c', 'a']), [
    1,
    1,
    0,
  ]);
});

check('shifted slots move down and up without holes', () => {
  // from 0 -> 2：中间的 1、2 各上移一格，其他不动
  assert.equal(shiftedDragSlot(0, 0, 2), 0);
  assert.equal(shiftedDragSlot(1, 0, 2), 0);
  assert.equal(shiftedDragSlot(2, 0, 2), 1);
  assert.equal(shiftedDragSlot(3, 0, 2), 3);

  // from 2 -> 0：0..1 各下移一格，其他不动
  assert.equal(shiftedDragSlot(0, 2, 0), 1);
  assert.equal(shiftedDragSlot(1, 2, 0), 2);
  assert.equal(shiftedDragSlot(2, 2, 0), 2);
  assert.equal(shiftedDragSlot(3, 2, 0), 3);

  // 未改变目标时所有行保持原槽位
  assert.equal(shiftedDragSlot(1, 1, 1), 1);
});

check('after any drag all rows still occupy unique slots 0..n-1', () => {
  const order = ['microsoft', 'google', 'google2'];
  const domIds = order;
  for (let from = 0; from < order.length; from += 1) {
    for (let to = 0; to < order.length; to += 1) {
      const slots = computeEngineDomSlots(domIds, order);
      const afterDrag = slots.map((slot, domIndex) => {
        if (domIndex === from) return to;
        return shiftedDragSlot(slot, from, to);
      });
      assert.deepEqual(
        [...afterDrag].sort((a, b) => a - b),
        order.map((_, index) => index),
        `overlap/blank for ${from} -> ${to}`
      );

      const nextOrder = moveAutoOrderItem(order, from, to);
      assert.deepEqual(
        computeEngineDomSlots(domIds, nextOrder),
        afterDrag,
        `committed slots mismatch for ${from} -> ${to}`
      );
    }
  }
});