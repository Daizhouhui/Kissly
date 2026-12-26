import { WATCH_ALLOWED_HOSTS } from './constants';

export type WatchUrlClass = 'youtube' | 'google-signin' | 'external' | 'block';

const YOUTUBE_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'music.youtube.com',
  'consent.youtube.com',
  'accounts.youtube.com',
  'youtu.be',
]);

const GOOGLE_SIGNIN_HOSTS = new Set([
  'accounts.google.com',
  'accounts.googleusercontent.com',
  'consent.google.com',
  'www.google.com',
  'google.com',
  'myaccount.google.com',
  'gstatic.com',
  'www.gstatic.com',
]);

const AD_HOST_SUFFIXES = [
  'googlesyndication.com',
  'doubleclick.net',
  'googleadservices.com',
  'googletagmanager.com',
  'google-analytics.com',
  'adservice.google.com',
  'pagead2.googlesyndication.com',
  'youtube.ads',
];

const EXTERNAL_SCHEMES = new Set(['mailto:', 'tel:', 'sms:']);

export const WATCH_ALLOWED_HOST_SET: ReadonlySet<string> = new Set(WATCH_ALLOWED_HOSTS);

export const WATCH_ORIGIN_WHITELIST: readonly string[] = WATCH_ALLOWED_HOSTS.map(
  (host) => `https://${host}`,
);

function hostMatches(host: string, suffix: string): boolean {
  return host === suffix || host.endsWith(`.${suffix}`);
}

function parseUrl(url: string): URL | null {
  try {
    return new URL(url);
  } catch {
    return null;
  }
}

function hostOf(parsed: URL): string {
  return parsed.hostname.toLowerCase().replace(/\.$/, '');
}

function isAdHost(host: string): boolean {
  return AD_HOST_SUFFIXES.some((suffix) => hostMatches(host, suffix));
}

function classifyParsed(parsed: URL, depth: number): WatchUrlClass {
  const protocol = parsed.protocol.toLowerCase();
  if (protocol !== 'http:' && protocol !== 'https:') {
    return EXTERNAL_SCHEMES.has(protocol) ? 'external' : 'block';
  }
  const host = hostOf(parsed);
  if (!host) return 'block';
  if (isAdHost(host)) return 'block';
  if (hostMatches(host, 'youtube.com') || host === 'youtu.be') {
    if (parsed.pathname === '/redirect' && depth === 0) {
      const target = parsed.searchParams.get('q');
      if (target) {
        const nested = parseUrl(target);
        if (nested) return classifyParsed(nested, depth + 1);
      }
      return 'block';
    }
    return 'youtube';
  }
  if (GOOGLE_SIGNIN_HOSTS.has(host) || hostMatches(host, 'google.com')) {
    return 'google-signin';
  }
  return 'external';
}

/**
 * Classify a navigation request inside the watch WebView.
 *
 * - `youtube`: watch page / YouTube family hosts, allowed in the WebView.
 * - `google-signin`: consent and Google sign-in hosts, allowed in the WebView.
 * - `external`: ordinary web links; the caller opens them outside the WebView.
 * - `block`: ads, custom schemes, malformed URLs; dropped silently.
 */
export function classifyWatchUrl(url: string): WatchUrlClass {
  const value = String(url ?? '').trim();
  if (!value) return 'block';
  const parsed = parseUrl(value);
  if (!parsed) return 'block';
  return classifyParsed(parsed, 0);
}

/** Host name (lowercase, no port) when the URL is an allowed https watch host. */
export function allowedWatchHost(url: string): string {
  const match = /^https:\/\/([^/?#]+)/i.exec(String(url ?? ''));
  if (!match) return '';
  const host = match[1].toLowerCase().replace(/:\d+$/, '');
  return WATCH_ALLOWED_HOST_SET.has(host) ? host : '';
}

/** Bridge source validation: https + youtube.com family hostname. */
export function isAllowedWatchOrigin(url: string): boolean {
  const parsed = parseUrl(String(url ?? ''));
  if (!parsed) return false;
  if (parsed.protocol.toLowerCase() !== 'https:') return false;
  return /(^|\.)youtube\.com$/.test(hostOf(parsed));
}

export function watchUrlFor(videoId: string): string {
  return `https://m.youtube.com/watch?v=${encodeURIComponent(videoId)}&hl=zh-CN&autoplay=0`;
}

export function watchRecoveryUrlFor(videoId: string, targetSec: number, nonce: number): string {
  const target = Math.max(0, Math.floor(Number.isFinite(targetSec) ? targetSec : 0));
  return `https://m.youtube.com/watch?v=${encodeURIComponent(videoId)}&hl=zh-CN&autoplay=0&t=${target}s&kiss_seek=${nonce}`;
}

export function isYoutubeHost(host: string): boolean {
  const normalized = host.toLowerCase().replace(/:\d+$/, '');
  return YOUTUBE_HOSTS.has(normalized) || hostMatches(normalized, 'youtube.com');
}
