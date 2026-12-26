import { systemClock, type Clock } from '../foundation/clock';
import type { KeyValueStore } from '../foundation/kv';
import type { Logger } from '../foundation/log';
import { AppError, err, ok, toAppError, type Result } from '../foundation/result';
import {
  buildSubscriptionsCsv,
  filterSubscriptions,
  normalizeSubscription,
  normalizeSubscriptionList,
  parseTakeoutCsv,
} from './subscriptions';
import type { Subscription } from './types';

export const SUBSCRIPTIONS_STORAGE_KEY = 'library.subscriptions.v1';

export type SubscriptionSnapshot = {
  items: Subscription[];
  tombstones: Record<string, number>;
  orderUpdatedAt: number;
};

export type SubscriptionRepository = {
  list(): Promise<Result<Subscription[]>>;
  get(channelId: string): Promise<Result<Subscription | undefined>>;
  snapshot(): Promise<Result<SubscriptionSnapshot>>;
  add(item: Subscription): Promise<Result<Subscription[]>>;
  addMany(items: Subscription[]): Promise<Result<Subscription[]>>;
  remove(channelId: string): Promise<Result<Subscription[]>>;
  removeMany(channelIds: string[]): Promise<Result<Subscription[]>>;
  setAll(items: Subscription[]): Promise<Result<Subscription[]>>;
  reorder(items: Subscription[]): Promise<Result<Subscription[]>>;
  replaceFromSync(
    items: Subscription[],
    tombstones: Record<string, number>,
    orderUpdatedAt: number,
  ): Promise<Result<Subscription[]>>;
  importLegacy(raw: unknown): Promise<Result<Subscription[]>>;
  importCsv(csv: string): Promise<Result<{ imported: number; items: Subscription[] }>>;
  exportCsv(): Promise<Result<string>>;
  search(query: string): Promise<Result<Subscription[]>>;
};

export type SubscriptionRepositoryOptions = {
  kv: KeyValueStore;
  clock?: Clock;
  storageKey?: string;
  logger?: Logger;
};

function withOrder(items: Subscription[]): Subscription[] {
  return items.map((item, index) => ({ ...item, order: index }));
}

function sortByOrder(items: Subscription[]): Subscription[] {
  const hasOrder = items.every((item) => typeof item.order === 'number');
  if (hasOrder) {
    return [...items].sort((a, b) => Number(a.order) - Number(b.order) || b.addedAt - a.addedAt);
  }
  return [...items].sort((a, b) => b.addedAt - a.addedAt);
}

function sanitizeTombstones(raw: unknown): Record<string, number> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const result: Record<string, number> = {};
  for (const [id, at] of Object.entries(raw as Record<string, unknown>)) {
    const stamp = Number(at);
    if (id && Number.isFinite(stamp) && stamp > 0) result[id] = stamp;
  }
  return result;
}

function mergeTombstones(
  local: Record<string, number>,
  remote: Record<string, number>,
): Record<string, number> {
  const result = { ...remote };
  for (const [id, at] of Object.entries(local)) {
    result[id] = Math.max(result[id] ?? 0, Number(at) || 0);
  }
  return result;
}

export function createSubscriptionRepository(
  options: SubscriptionRepositoryOptions,
): SubscriptionRepository {
  const clock = options.clock ?? systemClock;
  const storageKey = options.storageKey ?? SUBSCRIPTIONS_STORAGE_KEY;
  let cache: SubscriptionSnapshot | null = null;

  const ensure = async (): Promise<Result<SubscriptionSnapshot>> => {
    if (cache) return ok(cache);
    try {
      const raw = await options.kv.get<unknown>(storageKey);
      if (raw === undefined) {
        cache = { items: [], tombstones: {}, orderUpdatedAt: 0 };
        return ok(cache);
      }
      const record =
        raw && typeof raw === 'object' && !Array.isArray(raw)
          ? (raw as Record<string, unknown>)
          : {};
      cache = {
        items: withOrder(sortByOrder(normalizeSubscriptionList(record.items))),
        tombstones: sanitizeTombstones(record.deleted ?? record.tombstones),
        orderUpdatedAt: Number(record.orderUpdatedAt) || 0,
      };
      return ok(cache);
    } catch (error) {
      const appError = toAppError(error, 'storage');
      options.logger?.warn('subscriptions load failed', { storageKey }, appError);
      return err(appError);
    }
  };

  const commit = async (next: SubscriptionSnapshot): Promise<Result<SubscriptionSnapshot>> => {
    try {
      await options.kv.set(storageKey, {
        version: 1,
        items: next.items,
        deleted: next.tombstones,
        orderUpdatedAt: next.orderUpdatedAt,
      });
      cache = next;
      return ok(next);
    } catch (error) {
      const appError = toAppError(error, 'storage');
      options.logger?.warn('subscriptions save failed', { storageKey }, appError);
      return err(appError);
    }
  };

  const listResult = async (): Promise<Result<Subscription[]>> => {
    const current = await ensure();
    return current.ok ? ok(current.value.items) : current;
  };

  const addMany = async (items: Subscription[]): Promise<Result<Subscription[]>> => {
    const normalized = normalizeSubscriptionList(items);
    const current = await ensure();
    if (!current.ok) return current;
    const map = new Map(current.value.items.map((sub) => [sub.channelId, sub]));
    for (const item of normalized) {
      if (!map.has(item.channelId)) map.set(item.channelId, item);
    }
    const tombstones = { ...current.value.tombstones };
    for (const item of normalized) delete tombstones[item.channelId];
    const next = await commit({
      items: withOrder(Array.from(map.values())),
      tombstones,
      orderUpdatedAt: clock.now(),
    });
    return next.ok ? ok(next.value.items) : next;
  };

  return {
    list: listResult,
    async get(channelId) {
      const listed = await listResult();
      if (!listed.ok) return listed;
      return ok(listed.value.find((item) => item.channelId === channelId));
    },
    async snapshot() {
      const current = await ensure();
      if (!current.ok) return current;
      return ok({
        items: [...current.value.items],
        tombstones: { ...current.value.tombstones },
        orderUpdatedAt: current.value.orderUpdatedAt,
      });
    },
    async add(item) {
      const normalized = normalizeSubscription(item);
      if (!normalized) return err(AppError.parse('Invalid subscription'));
      const current = await ensure();
      if (!current.ok) return current;
      if (current.value.items.some((entry) => entry.channelId === normalized.channelId)) {
        return ok(current.value.items);
      }
      const now = clock.now();
      const tombstones = { ...current.value.tombstones };
      delete tombstones[normalized.channelId];
      const next = await commit({
        items: withOrder([{ ...normalized, order: 0 }, ...current.value.items]),
        tombstones,
        orderUpdatedAt: now,
      });
      return next.ok ? ok(next.value.items) : next;
    },
    addMany,
    async remove(channelId) {
      const current = await ensure();
      if (!current.ok) return current;
      const now = clock.now();
      const next = await commit({
        items: withOrder(current.value.items.filter((sub) => sub.channelId !== channelId)),
        tombstones: { ...current.value.tombstones, [channelId]: now },
        orderUpdatedAt: now,
      });
      return next.ok ? ok(next.value.items) : next;
    },
    async removeMany(channelIds) {
      const targets = new Set(channelIds);
      const current = await ensure();
      if (!current.ok) return current;
      const now = clock.now();
      const tombstones = { ...current.value.tombstones };
      for (const channelId of targets) tombstones[channelId] = now;
      const next = await commit({
        items: withOrder(current.value.items.filter((sub) => !targets.has(sub.channelId))),
        tombstones,
        orderUpdatedAt: now,
      });
      return next.ok ? ok(next.value.items) : next;
    },
    async setAll(items) {
      const current = await ensure();
      if (!current.ok) return current;
      const next = await commit({
        items: withOrder(sortByOrder(normalizeSubscriptionList(items))),
        tombstones: current.value.tombstones,
        orderUpdatedAt: current.value.orderUpdatedAt,
      });
      return next.ok ? ok(next.value.items) : next;
    },
    async reorder(items) {
      const current = await ensure();
      if (!current.ok) return current;
      const next = await commit({
        items: withOrder(normalizeSubscriptionList(items)),
        tombstones: current.value.tombstones,
        orderUpdatedAt: clock.now(),
      });
      return next.ok ? ok(next.value.items) : next;
    },
    async replaceFromSync(items, tombstones, orderUpdatedAt) {
      const next = await commit({
        items: withOrder(sortByOrder(normalizeSubscriptionList(items))),
        tombstones: sanitizeTombstones(tombstones),
        orderUpdatedAt: Number(orderUpdatedAt) || 0,
      });
      return next.ok ? ok(next.value.items) : next;
    },
    async importLegacy(raw) {
      const current = await ensure();
      if (!current.ok) return current;
      const record =
        raw && typeof raw === 'object' && !Array.isArray(raw)
          ? (raw as Record<string, unknown>)
          : null;
      const legacyItems = normalizeSubscriptionList(
        Array.isArray(raw) ? raw : record?.subscriptions,
      );
      const legacyTombstones = sanitizeTombstones(record?.subscriptionTombstones);
      const byId = new Map<string, Subscription>();
      for (const item of legacyItems) byId.set(item.channelId, item);
      for (const item of current.value.items) byId.set(item.channelId, item);
      const next = await commit({
        items: withOrder(sortByOrder(Array.from(byId.values()))),
        tombstones: mergeTombstones(current.value.tombstones, legacyTombstones),
        orderUpdatedAt: Math.max(
          current.value.orderUpdatedAt,
          Number(record?.subscriptionOrderUpdatedAt) || 0,
        ),
      });
      return next.ok ? ok(next.value.items) : next;
    },
    async importCsv(csv) {
      const parsed = parseTakeoutCsv(csv, clock.now());
      if (!parsed.ok) return parsed;
      const added = await addMany(parsed.value);
      if (!added.ok) return added;
      return ok({ imported: parsed.value.length, items: added.value });
    },
    async exportCsv() {
      const listed = await listResult();
      return listed.ok ? ok(buildSubscriptionsCsv(listed.value)) : listed;
    },
    async search(query) {
      const listed = await listResult();
      return listed.ok ? ok(filterSubscriptions(listed.value, query)) : listed;
    },
  };
}
