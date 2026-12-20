import { tr } from './i18n';

export function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}

export function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function relativeTime(timestamp: number): string {
  if (!timestamp) return '';
  const diff = Date.now() - timestamp;
  const minute = 60 * 1000;
  const hour = 60 * minute;
  const day = 24 * hour;
  if (diff < minute) return tr('刚刚');
  if (diff < hour) return tr('{count} 分钟前', { count: Math.floor(diff / minute) });
  if (diff < day) return tr('{count} 小时前', { count: Math.floor(diff / hour) });
  if (diff < 30 * day) return tr('{count} 天前', { count: Math.floor(diff / day) });
  const d = new Date(timestamp);
  return `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}`;
}

export function chunk<T>(items: T[], size: number): T[][] {
  if (size <= 0) return [items];
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

export async function mapLimit<T, R>(
  items: T[],
  limit: number,
  worker: (item: T, index: number) => Promise<R>
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let cursor = 0;
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (true) {
      const index = cursor++;
      if (index >= items.length) return;
      results[index] = await worker(items[index], index);
    }
  });
  await Promise.all(runners);
  return results;
}

export function hashString(value: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x811c9dc5;
  for (let i = 0; i < value.length; i++) {
    const ch = value.charCodeAt(i);
    h1 ^= ch;
    h1 = (h1 * 0x01000193) >>> 0;
    h2 ^= ch + i;
    h2 = (h2 * 0x01000193) >>> 0;
  }
  return `${h1.toString(36)}${h2.toString(36)}`;
}

export function sleep(ms: number) {
  return new Promise<void>((resolve) => setTimeout(resolve, ms));
}

export function safeJson<T>(value: string, fallback: T): T {
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

function decodeCodePoint(code: number): string | null {
  if (!Number.isFinite(code) || code <= 0 || code > 0x10ffff) return null;
  // 孤立代理项不是合法 Unicode 标量值，保留原实体文本。
  if (code >= 0xd800 && code <= 0xdfff) return null;
  try {
    return String.fromCodePoint(code);
  } catch {
    return null;
  }
}

/**
 * 解码常见 HTML 实体：命名实体 + 十进制/十六进制数字实体（含 astral 字符）。
 * 单次扫描语义：已解码出的 `&lt;` 不会被再次当作实体解码。
 */
export function decodeHtmlEntities(value: string): string {
  return value
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/&#(x[0-9a-f]+|\d+);/gi, (match, body: string) => {
      const isHex = body[0] === 'x' || body[0] === 'X';
      const code = isHex
        ? parseInt(body.slice(1), 16)
        : parseInt(body, 10);
      return decodeCodePoint(code) ?? match;
    })
    .replace(/&amp;/g, '&');
}

export function stripHtml(value: string): string {
  return decodeHtmlEntities(
    value.replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]+>/g, '')
  ).trim();
}
