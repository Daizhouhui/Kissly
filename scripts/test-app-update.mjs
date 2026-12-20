import assert from 'node:assert/strict';
import { register } from 'node:module';

register('./ts-resolve.mjs', import.meta.url);

const {
  compareVersions,
  isNewerVersion,
  isPrereleaseVersion,
  parseReleaseTagsFromHtml,
  pickLatestTag,
  selectLatestRelease,
} = await import('../src/core/appUpdate.ts');

let count = 0;
function check(name, fn) {
  fn();
  count += 1;
  console.log(`  ok ${count}. ${name}`);
}

const apkHash = 'a'.repeat(64);
const PREVIEW_TAG = 'v1.4.1-preview.20261221.1';
const STABLE_TAG = 'v1.4.0';

function release(overrides = {}) {
  return {
    tag_name: PREVIEW_TAG,
    html_url: `https://github.com/Daizhouhui/Kissly/releases/tag/${PREVIEW_TAG}`,
    body: 'notes',
    draft: false,
    prerelease: true,
    assets: [
      {
        name: 'kissly-android.apk',
        browser_download_url:
          `https://github.com/Daizhouhui/Kissly/releases/download/${PREVIEW_TAG}/kissly-android.apk`,
        size: 123456,
        digest: `sha256:${apkHash}`,
      },
      {
        name: 'Kissly-unsigned.ipa',
        browser_download_url:
          `https://github.com/Daizhouhui/Kissly/releases/download/${PREVIEW_TAG}/Kissly-unsigned.ipa`,
        size: 234567,
      },
    ],
    ...overrides,
  };
}

check('semver：预览版可升级正式版，但同核心正式版高于预览版', () => {
  assert.equal(isNewerVersion('1.4.1-preview.20261221.1', '1.4.0'), true);
  assert.equal(
    isNewerVersion(
      'v1.4.1-preview.20261221.2',
      '1.4.1-preview.20261221.1'
    ),
    true
  );
  assert.equal(isNewerVersion('1.4.1', '1.4.1-preview.20261221.2'), true);
  assert.equal(isNewerVersion('1.4.1-preview.20261221.2', '1.4.1'), false);
  assert.equal(isNewerVersion('1.4.0', '1.4.1-preview.20261221.1'), false);
  assert.equal(
    compareVersions('1.4.0', '1.4.1-preview.20261221.1') < 0,
    true
  );
  assert.equal(compareVersions('1.4.1', '1.4.1'), 0);
  assert.equal(isNewerVersion('1.5.0', '1.4.99'), true);
  assert.equal(isNewerVersion('1.4.0', '1.4.0'), false);
  assert.equal(isPrereleaseVersion('1.4.1-preview.20261221.1'), true);
  assert.equal(isPrereleaseVersion('v1.4.1'), false);
  assert.equal(isNewerVersion('not-a-version', '1.4.0'), false);
});

check('日期式预览版号：同日序号按数值排序', () => {
  assert.equal(
    isNewerVersion(
      '1.4.1-preview.20261221.2',
      '1.4.1-preview.20261221.1'
    ),
    true
  );
  assert.equal(
    isNewerVersion(
      '1.4.1-preview.20261221.10',
      '1.4.1-preview.20261221.2'
    ),
    true
  );
  assert.equal(isNewerVersion('1.4.1', '1.4.1-preview.20261221.2'), true);
  assert.equal(isNewerVersion('1.4.1-preview.20261221.2', '1.4.1'), false);
  assert.equal(
    isNewerVersion('1.4.2-preview.20261221.1', '1.4.1'),
    true
  );
  assert.equal(isPrereleaseVersion('1.4.1-preview.20261221.1'), true);
  assert.equal(
    pickLatestTag(
      ['v1.4.1-preview.20261221.2', 'v1.4.1-preview.20261221.10'],
      true
    ),
    'v1.4.1-preview.20261221.10'
  );
});

check('正式通道忽略预发布；即使预发布 tag 未标 prerelease 也按版本号识别', () => {
  const stable = release({
    tag_name: STABLE_TAG,
    prerelease: false,
    assets: [
      {
        name: 'kissly-android.apk',
        browser_download_url:
          `https://github.com/Daizhouhui/Kissly/releases/download/${STABLE_TAG}/kissly-android.apk`,
        size: 100,
        digest: `sha256:${apkHash}`,
      },
    ],
  });
  const preview = release({
    prerelease: false,
    tag_name: 'v1.4.1-preview.20261221.1',
  });
  const stablePick = selectLatestRelease([preview, stable], 'android', false);
  assert.equal(stablePick?.version, '1.4.0');
  assert.equal(stablePick?.prerelease, false);

  const previewPick = selectLatestRelease([stable, preview], 'android', true);
  assert.equal(previewPick?.version, '1.4.1-preview.20261221.1');
  assert.equal(previewPick?.prerelease, true);
  assert.equal(previewPick?.sha256, apkHash);
  assert.equal(previewPick?.fileName, 'kissly-android.apk');
});

check('预览通道下正式版同核心版本优先于预览版', () => {
  const stable = release({
    tag_name: 'v1.4.1',
    prerelease: false,
    assets: [
      {
        name: 'kissly-android.apk',
        browser_download_url:
          'https://github.com/Daizhouhui/Kissly/releases/download/v1.4.1/kissly-android.apk',
        digest: `sha256:${apkHash}`,
      },
    ],
  });
  const preview = release({
    tag_name: 'v1.4.1-preview.20261221.2',
    prerelease: true,
  });
  const picked = selectLatestRelease([preview, stable], 'android', true);
  assert.equal(picked?.version, '1.4.1');
  assert.equal(picked?.prerelease, false);
});

check('草稿版本不会进入更新候选', () => {
  const draft = release({
    draft: true,
    tag_name: 'v1.4.2-preview.20261221.1',
  });
  const stable = release({ tag_name: STABLE_TAG, prerelease: false });
  const picked = selectLatestRelease([draft, stable], 'android', true);
  assert.equal(picked?.version, '1.4.0');
});

check('Android 最新版没有 APK 时返回空，iOS 没有 IPA 时回退到发布页', () => {
  const noAndroidAsset = release({
    assets: [{ name: 'Kissly-unsigned.ipa', browser_download_url: 'https://example.com/a.ipa' }],
  });
  assert.equal(selectLatestRelease(noAndroidAsset, 'android', true), null);
  const iosNoAsset = release({ assets: [] });
  const picked = selectLatestRelease(iosNoAsset, 'ios', true);
  assert.equal(picked?.version, '1.4.1-preview.20261221.1');
  assert.equal(
    picked?.downloadUrl,
    `https://github.com/Daizhouhui/Kissly/releases/tag/${PREVIEW_TAG}`
  );
});

check('HTML 标签解析与通道选择', () => {
  const html = [
    '<a href="/Daizhouhui/Kissly/releases/tag/v1.4.1-preview.20261221.2">Pre-release</a>',
    '<a href="/Daizhouhui/Kissly/releases/tag/v1.4.0#assets">stable</a>',
    '<a href="/Daizhouhui/Kissly/releases/tag/v1.4.0">duplicate</a>',
    '<a href="/Daizhouhui/Kissly/releases/tag/v1.4.1-preview.20261221.1">older pre</a>',
  ].join('\n');
  const tags = parseReleaseTagsFromHtml(html);
  assert.deepEqual(tags, [
    'v1.4.1-preview.20261221.2',
    'v1.4.0',
    'v1.4.1-preview.20261221.1',
  ]);
  assert.equal(pickLatestTag(tags, false), 'v1.4.0');
  assert.equal(pickLatestTag(tags, true), 'v1.4.1-preview.20261221.2');
  assert.equal(pickLatestTag([], true), null);
  assert.equal(pickLatestTag(['v1.4.1-preview.20261221.1'], false), null);
});

console.log(`app-update: ${count} checks passed`);