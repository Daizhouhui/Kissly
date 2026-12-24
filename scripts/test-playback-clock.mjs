import assert from 'node:assert/strict';

import { computeActiveCueIndex } from '../src/core/cueIndex.ts';
import { createPlaybackClock } from '../src/core/playbackClock.ts';

let count = 0;
function check(name, fn) {
  fn();
  count += 1;
  console.log(`  ok ${count}. ${name}`);
}

const cues = [{ start: 3 }, { start: 8 }, { start: 20 }];

check('clock starts at the given value', () => {
  const clock = createPlaybackClock(12.5);
  assert.equal(clock.get(), 12.5);
});

check('clock ignores non-finite writes', () => {
  const clock = createPlaybackClock(4);
  clock.set(Number.NaN);
  clock.set(Number.POSITIVE_INFINITY);
  assert.equal(clock.get(), 4);
});

check('clock notifies subscribers once per real change', () => {
  const clock = createPlaybackClock(0);
  let hits = 0;
  const off = clock.subscribe(() => {
    hits += 1;
  });
  clock.set(1);
  clock.set(1);
  clock.set(1 + 1e-6);
  assert.equal(hits, 1);
  assert.equal(clock.get(), 1);
});

check('unsubscribing stops notifications', () => {
  const clock = createPlaybackClock(0);
  let hits = 0;
  const off = clock.subscribe(() => {
    hits += 1;
  });
  clock.set(2);
  off();
  clock.set(3);
  assert.equal(hits, 1);
});

check('active cue index follows the timeline', () => {
  assert.equal(computeActiveCueIndex(cues, 0), 0);
  assert.equal(computeActiveCueIndex(cues, 4), 0);
  assert.equal(computeActiveCueIndex(cues, 8.1), 1);
  assert.equal(computeActiveCueIndex(cues, 25), 2);
});

check('active cue index keeps the first line highlighted before it starts', () => {
  assert.equal(computeActiveCueIndex(cues, 1.2), 0);
  assert.equal(computeActiveCueIndex([{ start: 30 }], 2), 0);
});

check('active cue index returns -1 without cues', () => {
  assert.equal(computeActiveCueIndex([], 5), -1);
});

check('active cue index tolerates a non-finite time', () => {
  assert.equal(computeActiveCueIndex(cues, Number.NaN), -1);
});

console.log(`playback-clock: ${count} assertions passed`);