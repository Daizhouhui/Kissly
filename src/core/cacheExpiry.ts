/**
 * Decide whether a serialized `{ at, value }` cache entry is older than its
 * TTL. Malformed entries without `at` are left for the loader to ignore
 * instead of deleting user data blindly.
 */
export function shouldPruneCacheEntry(
  raw: string | null,
  ttlMs: number,
  now = Date.now()
): boolean {
  if (!raw) return false;
  // L12 快路径：标准 saveJson 写入的紧凑 JSON 以 {"at":<整数毫秒>, 开头，先正则提取
  // 避免为读一个时间戳解析整段字幕/列表 JSON；非标准格式回退原 JSON.parse 逻辑。
  if (raw.length > 24 && raw.charCodeAt(0) === 123) {
    const fast = /^\{"at":(\d+)(?:,|\})/.exec(raw);
    if (fast) {
      const fastAt = Number(fast[1]);
      return Number.isFinite(fastAt) && fastAt > 0 && now - fastAt > ttlMs;
    }
  }
  try {    const parsed = JSON.parse(raw) as { at?: unknown };
    const at = Number(parsed?.at);
    return Number.isFinite(at) && at > 0 && now - at > ttlMs;
  } catch {
    return false;
  }
}
