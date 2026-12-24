/**
 * 订阅列表的纯派生逻辑：搜索过滤、DOM 顺序（视图稳定顺序）、
 * 拖拽槽位与渲染窗口，以及 CSV 导出文本。
 *
 * 这里只做数据 → 数据，不碰 React、不上屏、不做 IO，页面只负责把结果接到
 * FlatList 和手势上。抽出来的目的是让「订阅顺序」这套规则只有一处实现，
 * 便于单测，也避免页面在渲染期反复算同一批派生值。
 */

import type { Subscription } from '../types';

export type SubscriptionIdMap = Map<string, Subscription>;

/** 搜索：标题 / handle / channelId 任一命中即保留；空查询返回原数组。 */
export function filterSubscriptions(
  subscriptions: Subscription[],
  query: string
): Subscription[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return subscriptions;
  return subscriptions.filter((item) =>
    [item.title, item.handle, item.channelId]
      .filter(Boolean)
      .some((value) => String(value).toLowerCase().includes(needle))
  );
}

/** 当前业务顺序下每个频道所在的槽位。 */
export function buildSlotIndex(
  subscriptions: Subscription[]
): Map<string, number> {
  const map = new Map<string, number>();
  subscriptions.forEach((sub, index) => map.set(sub.channelId, index));
  return map;
}

export function indexSubscriptions(
  subscriptions: Subscription[]
): SubscriptionIdMap {
  return new Map(subscriptions.map((sub) => [sub.channelId, sub]));
}

/**
 * 冻结的行 DOM 顺序与最新数据对齐：删掉的移除，新加的追加到末尾，
 * 其余保持原顺序。返回值在无变化时与入参逐项相同，调用方可据此跳过写回。
 */
export function reconcileFrozenIds(
  frozenIds: string[],
  subscriptions: Subscription[]
): string[] {
  const byId = indexSubscriptions(subscriptions);
  const reconciled = frozenIds.filter((id) => byId.has(id));
  const seen = new Set(reconciled);
  for (const sub of subscriptions) {
    if (!seen.has(sub.channelId)) {
      reconciled.push(sub.channelId);
      seen.add(sub.channelId);
    }
  }
  return reconciled;
}

export function sameIdList(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  return a.every((id, index) => id === b[index]);
}

/**
 * FlatList 实际渲染的行：按冻结顺序取出，搜索时只保留命中项。
 * 行在垂直方向的顺序因此不会随业务顺序变化，避免原生子视图重排闪烁。
 */
export function selectDomSubscriptions(
  frozenIds: string[],
  byId: SubscriptionIdMap,
  visibleIds: Set<string> | null
): Subscription[] {
  const ids = visibleIds ? frozenIds.filter((id) => visibleIds.has(id)) : frozenIds;
  const rows: Subscription[] = [];
  for (const id of ids) {
    const sub = byId.get(id);
    if (sub) rows.push(sub);
  }
  return rows;
}

/** 行相对自身槽位的最大偏移（槽位 = 业务顺序位置）。 */
export function maxRowDrift(
  domSubscriptions: Subscription[],
  slotById: Map<string, number>
): number {
  let maxDrift = 0;
  domSubscriptions.forEach((sub, domIndex) => {
    const drift = Math.abs((slotById.get(sub.channelId) ?? domIndex) - domIndex);
    if (drift > maxDrift) maxDrift = drift;
  });
  return maxDrift;
}

/**
 * 冻结顺序后行可能跨过若干槽位，按最大偏移放宽渲染窗口，
 * 否则快速滚动时远处的行还没挂载就露出空位。
 */
export function listWindowSize(maxDrift: number): number {
  return Math.min(101, 5 + Math.ceil(maxDrift / 6) * 2);
}

export function csvEscape(value: string): string {
  if (/[",\n\r]/.test(value)) return `"${value.replace(/"/g, '""')}"`;
  return value;
}

export const SUBSCRIPTIONS_CSV_HEADER = 'Channel ID,Channel Title,Channel URL,Group';

export function subscriptionChannelUrl(sub: Subscription): string {
  return sub.handle
    ? `https://www.youtube.com/${sub.handle}`
    : `https://www.youtube.com/channel/${sub.channelId}`;
}

/** 导出给用户/其他工具（含 Takeout）的订阅 CSV 全文。 */
export function buildSubscriptionsCsv(subscriptions: Subscription[]): string {
  const lines = subscriptions.map((sub) =>
    [sub.channelId, sub.title, subscriptionChannelUrl(sub), sub.group ?? '']
      .map(csvEscape)
      .join(',')
  );
  return [SUBSCRIPTIONS_CSV_HEADER, ...lines].join('\n');
}