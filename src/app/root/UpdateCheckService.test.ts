import {
  cleanVersion,
  compareVersions,
  isNewerVersion,
  isPrereleaseVersion,
  selectLatestRelease,
} from './UpdateCheckService';

describe('UpdateCheckService version helpers', () => {
  it('cleans version prefixes', () => {
    expect(cleanVersion('v1.4.4')).toBe('1.4.4');
    expect(cleanVersion('  V2.0.0 ')).toBe('2.0.0');
  });

  it('compares semantic versions', () => {
    expect(compareVersions('1.4.4', '1.4.3')).toBeGreaterThan(0);
    expect(compareVersions('1.4.4', '1.4.4')).toBe(0);
    expect(compareVersions('1.4.4', '1.5.0')).toBeLessThan(0);
    expect(compareVersions('2.0.0', '10.0.0')).toBeLessThan(0);
  });

  it('orders prereleases before stable releases', () => {
    expect(compareVersions('1.4.4-preview.1', '1.4.4')).toBeLessThan(0);
    expect(compareVersions('1.4.4-preview.2', '1.4.4-preview.1')).toBeGreaterThan(0);
    expect(compareVersions('1.4.4-preview.10', '1.4.4-preview.2')).toBeGreaterThan(0);
    expect(compareVersions('1.4.4-alpha', '1.4.4-beta')).toBeLessThan(0);
  });

  it('detects newer and prerelease versions', () => {
    expect(isNewerVersion('1.5.0', '1.4.4')).toBe(true);
    expect(isNewerVersion('1.4.4', '1.4.4')).toBe(false);
    expect(isPrereleaseVersion('1.4.4-preview.1')).toBe(true);
    expect(isPrereleaseVersion('1.4.4')).toBe(false);
  });

  it('returns 0 for unparseable versions', () => {
    expect(compareVersions('not-a-version', '1.0.0')).toBe(0);
  });
});

describe('selectLatestRelease', () => {
  const releases = [
    {
      tag_name: 'v1.5.0',
      html_url: 'https://github.com/Daizhouhui/Kissly/releases/tag/v1.5.0',
      draft: false,
      prerelease: false,
      assets: [
        { name: 'kissly-1.5.0.apk', browser_download_url: 'https://example.com/a.apk', size: 10 },
      ],
    },
    {
      tag_name: 'v1.6.0-preview.1',
      html_url: 'https://github.com/Daizhouhui/Kissly/releases/tag/v1.6.0-preview.1',
      draft: false,
      prerelease: true,
      assets: [
        { name: 'kissly-1.6.0.apk', browser_download_url: 'https://example.com/b.apk', size: 12 },
      ],
    },
    {
      tag_name: 'v9.9.9',
      draft: true,
      prerelease: false,
      assets: [],
    },
  ];

  it('picks the latest stable release when preview is off', () => {
    const release = selectLatestRelease(releases, 'android', false);
    expect(release?.version).toBe('1.5.0');
    expect(release?.downloadUrl).toBe('https://example.com/a.apk');
  });

  it('picks the latest prerelease when preview is on', () => {
    const release = selectLatestRelease(releases, 'android', true);
    expect(release?.version).toBe('1.6.0-preview.1');
    expect(release?.prerelease).toBe(true);
  });

  it('ignores drafts and returns null when nothing matches', () => {
    expect(selectLatestRelease([releases[2]], 'android', true)).toBeNull();
    expect(selectLatestRelease([releases[1]], 'android', false)).toBeNull();
    expect(selectLatestRelease(null, 'android', false)).toBeNull();
  });

  it('falls back to the release page for iOS without an ipa asset', () => {
    const release = selectLatestRelease([releases[0]], 'ios', false);
    expect(release?.downloadUrl).toBe(releases[0].html_url);
  });

  it('extracts sha256 from asset digest or body', () => {
    const sha = 'a'.repeat(64);
    const withDigest = [
      {
        ...releases[0],
        assets: [{ ...releases[0].assets[0], digest: `sha256:${sha}` }],
      },
    ];
    expect(selectLatestRelease(withDigest, 'android', false)?.sha256).toBe(sha);
    const withBody = [{ ...releases[0], body: `SHA256: ${sha}` }];
    expect(selectLatestRelease(withBody, 'android', false)?.sha256).toBe(sha);
  });
});
