import Constants from 'expo-constants';
import { Linking, Platform } from 'react-native';
import { AppError, err, ok, toAppError, type HttpClient, type Result } from '@/src/core/foundation';

export type UpdatePlatform = 'android' | 'ios';

export type AppRelease = {
  version: string;
  downloadUrl: string;
  size: number;
  fileName?: string;
  sha256?: string;
  prerelease: boolean;
  htmlUrl?: string;
};

const RELEASES_API = 'https://api.github.com/repos/Daizhouhui/Kissly/releases?per_page=20';
const LATEST_API = 'https://api.github.com/repos/Daizhouhui/Kissly/releases/latest';
export const RELEASES_URL = 'https://github.com/Daizhouhui/Kissly/releases';
const HEADERS = { Accept: 'application/vnd.github+json', 'User-Agent': 'Kissly' };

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

export function cleanVersion(value: string): string {
  return value.trim().replace(/^v/i, '').trim();
}

type ParsedVersion = { core: [number, number, number]; prerelease: string[] };

function parseVersion(value: string): ParsedVersion | null {
  const match = /^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/i.exec(
    value.trim(),
  );
  if (!match) return null;
  return {
    core: [Number(match[1]), Number(match[2]), Number(match[3])],
    prerelease: match[4] ? match[4].split('.') : [],
  };
}

function comparePrerelease(a: string[], b: string[]): number {
  if (!a.length && !b.length) return 0;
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

export function compareVersions(a: string, b: string): number {
  const left = parseVersion(a);
  const right = parseVersion(b);
  if (!left || !right) return 0;
  for (let index = 0; index < 3; index += 1) {
    const diff = left.core[index] - right.core[index];
    if (diff !== 0) return diff;
  }
  return comparePrerelease(left.prerelease, right.prerelease);
}

export function isNewerVersion(latest: string, current: string): boolean {
  return compareVersions(latest, current) > 0;
}

export function isPrereleaseVersion(value: string): boolean {
  return (parseVersion(value)?.prerelease.length ?? 0) > 0;
}

function extractSha256(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const match = /sha256[:\s]+([0-9a-f]{64})/i.exec(value);
  return match ? match[1].toLowerCase() : undefined;
}

function releaseFromPayload(value: unknown, platform: UpdatePlatform): AppRelease | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const release = value as RawRelease;
  const tag = typeof release.tag_name === 'string' ? cleanVersion(release.tag_name) : '';
  if (!tag) return null;
  const prerelease = release.prerelease === true || isPrereleaseVersion(tag);
  const htmlUrl =
    typeof release.html_url === 'string' && release.html_url ? release.html_url : RELEASES_URL;
  const assets = Array.isArray(release.assets)
    ? (release.assets as RawAsset[]).filter(
        (item): item is RawAsset => !!item && typeof item === 'object',
      )
    : [];
  const extension = platform === 'ios' ? '.ipa' : '.apk';
  const asset = assets.find(
    (item) => typeof item.name === 'string' && item.name.toLowerCase().endsWith(extension),
  );
  if (!asset || typeof asset.browser_download_url !== 'string') {
    if (platform === 'ios') {
      return { version: tag, downloadUrl: htmlUrl, size: 0, prerelease, htmlUrl };
    }
    return null;
  }
  const sha256 =
    platform === 'android'
      ? (extractSha256(asset.digest) ?? extractSha256(release.body) ?? undefined)
      : undefined;
  return {
    version: tag,
    downloadUrl: asset.browser_download_url,
    size: typeof asset.size === 'number' ? asset.size : 0,
    fileName: typeof asset.name === 'string' ? decodeURIComponent(asset.name) : undefined,
    sha256,
    prerelease,
    htmlUrl,
  };
}

export function selectLatestRelease(
  payloads: unknown,
  platform: UpdatePlatform,
  usePreview: boolean,
): AppRelease | null {
  const list = Array.isArray(payloads) ? payloads : [payloads];
  const candidates: Array<{ payload: unknown; version: string; prerelease: boolean }> = [];
  for (const raw of list) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) continue;
    const release = raw as RawRelease;
    if (release.draft === true) continue;
    const version = typeof release.tag_name === 'string' ? cleanVersion(release.tag_name) : '';
    if (!version) continue;
    const prerelease = release.prerelease === true || isPrereleaseVersion(version);
    if (!usePreview && prerelease) continue;
    candidates.push({ payload: raw, version, prerelease });
  }
  if (!candidates.length) return null;
  candidates.sort((a, b) => {
    const diff = compareVersions(b.version, a.version);
    if (diff !== 0) return diff;
    return Number(a.prerelease) - Number(b.prerelease);
  });
  return releaseFromPayload(candidates[0].payload, platform);
}

export async function fetchLatestRelease(
  http: HttpClient,
  options: { platform: UpdatePlatform; usePreview: boolean },
): Promise<Result<AppRelease | null>> {
  try {
    const response = await http.request(RELEASES_API, { headers: HEADERS, timeoutMs: 12000 });
    if (response.status !== 200) {
      return err(
        AppError.network(`GitHub returned ${response.status}`, {
          code: 'update-http',
          details: { status: response.status },
        }),
      );
    }
    const payload = JSON.parse(response.text) as unknown;
    return ok(selectLatestRelease(payload, options.platform, options.usePreview));
  } catch (error) {
    return err(toAppError(error, 'network'));
  }
}

export type UpdateCheckResult = {
  release: AppRelease | null;
  hasUpdate: boolean;
  currentVersion: string;
};

export async function checkForUpdate(
  http: HttpClient,
  options: { currentVersion: string; platform: UpdatePlatform; usePreview: boolean },
): Promise<Result<UpdateCheckResult>> {
  const fetched = await fetchLatestRelease(http, options);
  if (!fetched.ok) return fetched;
  const release = fetched.value;
  return ok({
    release,
    hasUpdate: release ? isNewerVersion(release.version, options.currentVersion) : false,
    currentVersion: options.currentVersion,
  });
}

export async function checkReleaseSource(http: HttpClient): Promise<Result<string>> {
  try {
    const response = await http.request(LATEST_API, { headers: HEADERS, timeoutMs: 8000 });
    if (response.status !== 200) {
      return err(
        AppError.network(`update source returned ${response.status}`, {
          code: 'update-http',
          details: { status: response.status },
        }),
      );
    }
    const payload = JSON.parse(response.text) as { tag_name?: unknown };
    const tag = typeof payload.tag_name === 'string' ? payload.tag_name.trim() : '';
    if (!tag)
      return err(AppError.parse('update source returned no tag', { code: 'update-no-tag' }));
    return ok(tag);
  } catch (error) {
    return err(toAppError(error, 'network'));
  }
}

export function getCurrentVersion(): string {
  return cleanVersion(Constants.expoConfig?.version ?? '0.0.0');
}

export function getCurrentBuild(): string {
  const build =
    Platform.OS === 'android'
      ? Constants.expoConfig?.android?.versionCode
      : Constants.expoConfig?.ios?.buildNumber;
  return build ? String(build) : '';
}

export function currentUpdatePlatform(): UpdatePlatform {
  return Platform.OS === 'ios' ? 'ios' : 'android';
}

export async function openReleasePage(url: string = RELEASES_URL): Promise<Result<void>> {
  try {
    await Linking.openURL(url);
    return ok(undefined);
  } catch (error) {
    return err(toAppError(error, 'unknown'));
  }
}
