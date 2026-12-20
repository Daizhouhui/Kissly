import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { register } from 'node:module';

register('./ts-resolve.mjs', import.meta.url);
const { decidePlayerTap } = await import('../src/ui/playerTapDecision.ts');

const base = { gestureEnabled: true, lastAt: 0, lastSide: 'center', now: 1000 };
assert.equal(decidePlayerTap({ ...base, side: 'center' }), 'tapNow');
assert.equal(decidePlayerTap({ ...base, gestureEnabled: false, side: 'left' }), 'tapNow');
assert.equal(decidePlayerTap({ ...base, side: 'left' }), 'tapLater');
assert.equal(
  decidePlayerTap({ ...base, side: 'left', lastAt: 900, lastSide: 'left' }),
  'doubleSeek'
);
assert.equal(
  decidePlayerTap({ ...base, side: 'right', lastAt: 900, lastSide: 'left' }),
  'tapLater'
);
assert.equal(
  decidePlayerTap({ ...base, side: 'left', lastAt: 600, lastSide: 'left' }),
  'tapLater'
);

const source = readFileSync(
  new URL('../src/ui/PlayerGestureLayer.tsx', import.meta.url),
  'utf8'
);
const endBlock = source.slice(source.indexOf('const handleEnd'), source.indexOf('const handleCancel'));
assert.ok(
  /const handleEnd = [\s\S]{0,160}?clearTap\(\)/.test(endBlock),
  'handleEnd must clear any pending delayed tap before dispatching'
);
assert.ok(
  !/if \(!gestureEnabled \|\| side === 'center'\)[\s\S]{0,80}?onTap/.test(endBlock) ||
    /clearTap\(\)[\s\S]{0,400}?if \(!gestureEnabled \|\| side === 'center'\)/.test(endBlock),
  'center tap must not leave an older delayed tap timer alive'
);

console.log('player-gesture-tap: 8 assertions passed');