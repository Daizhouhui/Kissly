import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { parseWatchDeepLinkParams } from '../src/core/deepLink.ts';

assert.deepEqual(parseWatchDeepLinkParams({ v: '4i4TqW9LR2Q' }), {
  videoId: '4i4TqW9LR2Q',
});
assert.deepEqual(
  parseWatchDeepLinkParams({
    v: '4i4TqW9LR2Q',
    title: ' Hello ',
    startAt: '30',
  }),
  { videoId: '4i4TqW9LR2Q', title: 'Hello', startAt: '30' }
);
assert.deepEqual(parseWatchDeepLinkParams({ videoId: 'abcdef12345' }), {
  videoId: 'abcdef12345',
});
assert.equal(parseWatchDeepLinkParams({}), null);
assert.equal(parseWatchDeepLinkParams({ v: 'bad id' }), null);
assert.equal(parseWatchDeepLinkParams({ v: 'abc' }), null);

const route = readFileSync(new URL('../app/watch.tsx', import.meta.url), 'utf8');
assert.match(route, /parseWatchDeepLinkParams/);
assert.match(route, /router\.replace\(`\/player\?/);
assert.match(route, /router\.replace\('\/'/);

console.log('deep-link-watch: 9 assertions passed');