/**
 * 简单的 Map LRU 工具（O-7）。
 *
 * JS Map 保持插入顺序：命中时把 key 移到末尾表示最近使用，写入超限时从
 * 头部淘汰最久未使用的条目，而不是整表 clear() 造成周期性重算抖动。
 */

/** 命中时把 key 标记为最近使用；不存在则不做任何事。 */
export function touchLru<K, V>(map: Map<K, V>, key: K): void {
  if (!map.has(key)) return;
  const value = map.get(key) as V;
  map.delete(key);
  map.set(key, value);
}

/** 写入并标记最近使用；超过 limit 时只淘汰最久未使用的条目。 */
export function setLru<K, V>(
  map: Map<K, V>,
  key: K,
  value: V,
  limit: number
): void {
  map.delete(key);
  map.set(key, value);
  const max = Math.max(1, Math.floor(limit));
  while (map.size > max) {
    const oldest = map.keys().next();
    if (oldest.done) break;
    map.delete(oldest.value);
  }
}