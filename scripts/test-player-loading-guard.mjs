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

check('cached captions are stamped with the requested video id before delivery', () => {
  assert.match(
    player,
    /if \(requestedId\) cached\.videoId = requestedId;[\s\S]{0,160}send\(cached\)/
  );
});

check('captured captions can recover the video id from their timedtext URL', () => {
  assert.match(player, /videoIdFromUrl\(payload\.url\)/);
  assert.match(player, /function videoIdFromUrl\(value\)/);
});

check('the caption handler ignores explicit cross-video mismatches but not missing ids', () => {
  assert.match(
    player,
    /pending\.videoId &&\s*typeof message\.videoId === 'string' &&\s*message\.videoId &&\s*message\.videoId !== pending\.videoId/
  );
});

check('a transient video element error is confirmed before reporting a playback problem', () => {
  assert.doesNotMatch(player, /send\(\{ type:'problem', reason:'video-error'/);
  assert.match(player, /function confirmVideoProblem\(\)/);
  assert.match(player, /bridge\.problemCheckCount > 2/);
});

check('a cued player state is not treated as an unavailable video', () => {
  assert.doesNotMatch(player, /state===5/);
});

console.log(`player-loading-guard: ${count} assertions passed`);