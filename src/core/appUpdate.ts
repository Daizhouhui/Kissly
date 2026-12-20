import { extractApkSha256 } from './sha256';

export type UpdatePlatform = 'android' | 'ios';

export type AppRelease = {
  version: string;
  downloadUrl: string;
  size: number;
  fileName?: string;
  /** 发布说明/资产 digest 中的 APK SHA256（小写十六进制）。 */
  sha256?: string;
  /** 是否为 GitHub 预发布（或版本号带预发布后缀）。 */
  prerelease: boolean;
  htmlUrl?: string;
};

type RawAsset = {
  name?: unknown;
  browser_download_url?: unknown;
  size?: unknown;
  digest?: unknown;
};

type RawRelease = {
  tag_name?: unknown;
  html_url?: unknown;
  body?: unknown;
  draft?: unknown;
  prerelease?: unknown;
  assets?: unknown;
};

const RELEASES_PAGE = 'https://github.com/Daizhouhui/Kissly/releases';

export function cleanVersion(value: string) {
  return value.replace(/^v/i, '').trim();
}

function versionParts(value: string) {
  return cleanVersion(value)
    .split(/[^0-9]+/)
    .filter(Boolean)
    .map((part) => Number(part));
}

type ParsedVersion = {
  core: [number, number, number];
  prerelease: string[];
};

function parseVersion(value: string): ParsedVersion | null {
  const match = /^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/i.exec(
    value.trim()
  );
  if (!match) return null;
  return {
    core: [Number(match[1]), Number(match[2]), Number(match[3])],
    prerelease: match[4] ? match[4].split('.') : [],
  };
}

function comparePrerelease(a: string[], b: string[]) {
  if (!a.length && !b.length) return 0;
  // Stable (no pre-release identifiers) always ranks above a pre-release.
  if (!a.length) return 1;
  if (!b.length) return -1;
  const length = Math.max(a.length, b.length);
  for (let index = 0; index < length; index += 1) {
    const left = a[index];
    const right = b[index];
    if (left === undefined) return -1;
    if (right === undefined) return 1;
    const leftNumeric = /^\d+$/.test(left);
    const rightNumeric = /^\d+$/.test(right);
    if (leftNumeric && rightNumeric) {
      const diff = Number(left) - Number(right);
      if (diff !== 0) return diff;
    } else if (leftNumeric !== rightNumeric) {
      return leftNumeric ? -1 : 1;
    } else if (left !== right) {
      return left < right ? -1 : 1;
    }
  }
  return 0;
}

/**
 * Semver comparison with a numeric fallback for legacy tags.
 * Returns >0 when a is newer than b, <0 when older, 0 when equal.
 */
export function compareVersions(a: string, b: string): number {
  const left = parseVersion(a);
  const right = parseVersion(b);
  if (left && right) {
    for (let index = 0; index < 3; index += 1) {
      const diff = left.core[index] - right.core[index];
      if (diff !== 0) return diff;
    }
    return comparePrerelease(left.prerelease, right.prerelease);
  }
  const next = versionParts(a);
  const now = versionParts(b);
  const length = Math.max(next.length, now.length);
  for (let index = 0; index < length; index += 1) {
    const diff = (next[index] ?? 0) - (now[index] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

export function isNewerVersion(latest: string, current: string) {
  return compareVersions(latest, current) > 0;
}

export function isPrereleaseVersion(value: string) {
  const parsed = parseVersion(value);
  if (parsed) return parsed.prerelease.length > 0;
  return /-(?:alpha|beta|preview|pre|rc|nightly|canary)(?:[.-]|$)/i.test(
    cleanVersion(value)
  );
}

export function releaseFromAsset(
  platform: UpdatePlatform,
  version: string,
  assetPath: string,
  size = 0,
  sha256?: string,
  prerelease = isPrereleaseVersion(version),
  htmlUrl?: string
): AppRelease | null {
  const extension = platform === 'ios' ? '.ipa' : '.apk';
  if (!assetPath.toLowerCase().endsWith(extension)) return null;
  const fileName = assetPath.split('/').pop() || '';
  return {
    version,
    downloadUrl: assetPath.startsWith('http')
      ? assetPath
      : `https://github.com${assetPath}`,
    size,
    fileName: decodeURIComponent(fileName),
    sha256,
    prerelease,
    htmlUrl,
  };
}

function releaseFromApiPayload(
  value: unknown,
  platform: UpdatePlatform
): AppRelease | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const release = value as RawRelease;
  const tag = typeof release.tag_name === 'string' ? cleanVersion(release.tag_name) : '';
  if (!tag) return null;
  const prerelease = release.prerelease === true || isPrereleaseVersion(tag);
  const htmlUrl =
    typeof release.html_url === 'string' && release.html_url
      ? release.html_url
      : RELEASES_PAGE;
  const assets = Array.isArray(release.assets)
    ? (release.assets as RawAsset[]).filter(
        (item): item is RawAsset => !!item && typeof item === 'object'
      )
    : [];
  const extension = platform === 'ios' ? '.ipa' : '.apk';
  const asset = assets.find(
    (item) =>
      typeof item.name === 'string' && item.name.toLowerCase().endsWith(extension)
  );
  if (!asset || typeof asset.browser_download_url !== 'string') {
    if (platform === 'ios') {
      return {
        version: tag,
        downloadUrl: htmlUrl,
        size: 0,
        prerelease,
        htmlUrl,
      };
    }
    return null;
  }
  const sha256 =
    platform === 'android'
      ? extractApkSha256(asset.digest) ??
        extractApkSha256(release.body) ??
        undefined
      : undefined;
  return {
    version: tag,
    downloadUrl: asset.browser_download_url,
    size: typeof asset.size === 'number' ? asset.size : 0,
    fileName:
      typeof asset.name === 'string'
        ? decodeURIComponent(asset.name)
        : undefined,
    sha256: sha256 ?? undefined,
    prerelease,
    htmlUrl,
  };
}

/**
 * GitHub returns releases ordered by creation time, not semver, so pick the
 * highest version that matches the chosen channel. Drafts are never offered.
 */
export function selectLatestRelease(
  payloads: unknown,
  platform: UpdatePlatform,
  usePreview: boolean
): AppRelease | null {
  const list = Array.isArray(payloads) ? payloads : [payloads];
  const candidates: Array<{
    payload: unknown;
    version: string;
    prerelease: boolean;
  }> = [];
  for (const raw of list) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) continue;
    const release = raw as RawRelease;
    if (release.draft === true) continue;
    const version =
      typeof release.tag_name === 'string' ? cleanVersion(release.tag_name) : '';
    if (!version) continue;
    const prerelease =
      release.prerelease === true || isPrereleaseVersion(version);
    if (!usePreview && prerelease) continue;
    candidates.push({ payload: raw, version, prerelease });
  }
  if (!candidates.length) return null;
  candidates.sort((a, b) => {
    const diff = compareVersions(b.version, a.version);
    if (diff !== 0) return diff;
    return Number(a.prerelease) - Number(b.prerelease);
  });
  return releaseFromApiPayload(candidates[0].payload, platform);
}

/** Extract unique release tag names linked from GitHub's releases HTML. */
export function parseReleaseTagsFromHtml(html: string): string[] {
  const tags: string[] = [];
  const seen = new Set<string>();
  const pattern = /\/releases\/tag\/([^"?#\s]+)/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(html))) {
    let tag = match[1];
    try {
      tag = decodeURIComponent(tag);
    } catch {
      // Keep the raw segment when it is not valid percent-encoding.
    }
    if (!tag || seen.has(tag)) continue;
    seen.add(tag);
    tags.push(tag);
  }
  return tags;
}

/** Pick the highest tag for the channel from HTML-scraped tag names. */
export function pickLatestTag(tags: string[], usePreview: boolean): string | null {
  const candidates: Array<{ tag: string; version: string }> = [];
  for (const raw of tags) {
    const tag = raw.trim();
    if (!tag) continue;
    const version = cleanVersion(tag);
    if (!version) continue;
    if (!usePreview && isPrereleaseVersion(version)) continue;
    candidates.push({ tag, version });
  }
  if (!candidates.length) return null;
  candidates.sort((a, b) => compareVersions(b.version, a.version));
  return candidates[0].tag;
}