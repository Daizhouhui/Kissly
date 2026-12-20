import assert from 'node:assert/strict';

import {
  checkReleaseSource,
  classifyOrientation,
  runSelfCheck,
  runStorageRoundTrip,
} from '../src/core/selfCheck.ts';
import { isAllowedYoutubeProbeUrl, YOUTUBE_LOGIN_PROBE_URL } from '../src/ui/youtube-login-probe-url.ts';

assert.equal(classifyOrientation(1).status, 'pass');
assert.equal(classifyOrientation(2).status, 'pass');
assert.equal(classifyOrientation(3).status, 'fail');
assert.equal(classifyOrientation(4).status, 'fail');
assert.equal(classifyOrientation(0).status, 'warn');

assert.equal(isAllowedYoutubeProbeUrl(YOUTUBE_LOGIN_PROBE_URL), true);
assert.equal(isAllowedYoutubeProbeUrl('https://example.com/youtube.com'), false);

const ok = await runSelfCheck('ok', 'OK', () => 'done');
assert.equal(ok.status, 'pass');
assert.equal(ok.detail, 'done');
const failed = await runSelfCheck('bad', 'Bad', () => {
  throw new Error('boom');
});
assert.equal(failed.status, 'fail');
assert.equal(failed.detail, 'boom');
const skipped = await runSelfCheck('skip', 'Skip', () => 'x', {
  skipDetail: 'off',
});
assert.equal(skipped.status, 'skip');
assert.equal(skipped.detail, 'off');

const store = new Map();
const detail = await runStorageRoundTrip(
  {
    save: async (key, value) => {
      store.set(key, JSON.stringify(value));
    },
    load: async (key) => JSON.parse(store.get(key) ?? 'null'),
    remove: async (key) => {
      store.delete(key);
    },
  },
  'diag:test'
);
assert.equal(detail, '读写正常');
assert.equal(store.size, 0, 'temporary check key is removed');

const release = await checkReleaseSource(async () => ({
  ok: true,
  status: 200,
  json: async () => ({ tag_name: 'v1.3.17' }),
}));
assert.equal(release, '最新版本 v1.3.17');
await assert.rejects(
  checkReleaseSource(async () => ({
    ok: false,
    status: 503,
    json: async () => ({}),
  })),
  /更新源返回 503/
);
await assert.rejects(
  checkReleaseSource(async () => ({
    ok: true,
    status: 200,
    json: async () => ({}),
  })),
  /没有返回版本号/
);

console.log('self-check: 16 assertions passed');