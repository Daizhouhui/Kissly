import { AppError, err, ok, type Result } from '../foundation/result';
import type { Subscription } from './types';

/**
 * Subscription list pure logic: search filter, DOM order (stable view order),
 * drag slots and render window, CSV export/import (Takeout compatible).
 */

export type SubscriptionIdMap = Map<string, Subscription>;

/** Search: title / handle / channelId match; empty query returns the input array. */
export function filterSubscriptions(subscriptions: Subscription[], query: string): Subscription[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return subscriptions;
  return subscriptions.filter((item) =>
    [item.title, item.handle, item.channelId]
      .filter(Boolean)
      .some((value) => String(value).toLowerCase().includes(needle)),
  );
}

/** Slot of each channel in the current business order. */
export function buildSlotIndex(subscriptions: Subscription[]): Map<string, number> {
  const map = new Map<string, number>();
  subscriptions.forEach((sub, index) => map.set(sub.channelId, index));
  return map;
}

export function indexSubscriptions(subscriptions: Subscription[]): SubscriptionIdMap {
  return new Map(subscriptions.map((sub) => [sub.channelId, sub]));
}

/**
 * Align frozen row DOM order with the latest data: removed rows disappear, new
 * rows append at the end, the rest keep their order. Returns an identical list
 * when nothing changed so callers can skip writing back.
 */
export function reconcileFrozenIds(frozenIds: string[], subscriptions: Subscription[]): string[] {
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
 * Rows actually rendered by FlatList: frozen order, filtered by search hits.
 * Vertical order never follows business order changes, avoiding native child
 * reorder flicker.
 */
export function selectDomSubscriptions(
  frozenIds: string[],
  byId: SubscriptionIdMap,
  visibleIds: Set<string> | null,
): Subscription[] {
  const ids = visibleIds ? frozenIds.filter((id) => visibleIds.has(id)) : frozenIds;
  const rows: Subscription[] = [];
  for (const id of ids) {
    const sub = byId.get(id);
    if (sub) rows.push(sub);
  }
  return rows;
}

/** Max offset of a row from its own slot (slot = business order position). */
export function maxRowDrift(
  domSubscriptions: Subscription[],
  slotById: Map<string, number>,
): number {
  let maxDrift = 0;
  domSubscriptions.forEach((sub, domIndex) => {
    const drift = Math.abs((slotById.get(sub.channelId) ?? domIndex) - domIndex);
    if (drift > maxDrift) maxDrift = drift;
  });
  return maxDrift;
}

/**
 * After freezing order rows may cross several slots; widen the render window
 * by max drift so fast scrolling never exposes empty rows.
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

/** Full subscription CSV for users / other tools (Takeout compatible). */
export function buildSubscriptionsCsv(subscriptions: Subscription[]): string {
  const lines = subscriptions.map((sub) =>
    [sub.channelId, sub.title, subscriptionChannelUrl(sub), sub.group ?? '']
      .map(csvEscape)
      .join(','),
  );
  return [SUBSCRIPTIONS_CSV_HEADER, ...lines].join('\n');
}

const CHANNEL_ID_RE = /UC[\w-]{22}/;

function handleFromUrl(value: string | undefined): string | undefined {
  const url = String(value ?? '').trim();
  const match = url.match(/youtube\.com\/@([^/?#]+)/i);
  if (!match) return undefined;
  try {
    return `@${decodeURIComponent(match[1])}`;
  } catch {
    return `@${match[1]}`;
  }
}

function parseCsvRows(content: string): string[][] {
  const rows: string[][] = [];
  let field = '';
  let row: string[] = [];
  let quoted = false;
  for (let i = 0; i < content.length; i++) {
    const ch = content[i];
    if (quoted) {
      if (ch === '"') {
        if (content[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          quoted = false;
        }
      } else {
        field += ch;
      }
      continue;
    }
    if (ch === '"') {
      quoted = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else if (ch !== '\r') {
      field += ch;
    }
  }
  if (field || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

/**
 * Parse a Google Takeout subscriptions.csv (or Kissly's own export).
 * The Channel URL is not a group: writing it into `group` made every imported
 * channel look like it belonged to a URL-named group.
 */
export function parseTakeoutCsv(content: string, now = Date.now()): Result<Subscription[]> {
  const rows = parseCsvRows(content);
  const headerIndex = rows.findIndex((line) => line.some((cell) => /channel\s*id/i.test(cell)));
  const header = headerIndex >= 0 ? rows[headerIndex] : rows[0];
  if (!header)
    return err(
      AppError.parse(undefined, {
        code: 'csv-header',
        details: { messageKey: 'subscriptions.importCsv.missingColumn' },
      }),
    );
  const idIndex = header.findIndex((cell) => /channel\s*id/i.test(cell));
  const titleIndex = header.findIndex((cell) => /(?:channel\s*title|^title$)/i.test(cell.trim()));
  const urlIndex = header.findIndex((cell) => /(?:channel\s*url|^url$)/i.test(cell.trim()));
  const groupIndex = header.findIndex((cell) => /^(?:group|分组)$/i.test(cell.trim()));
  if (idIndex < 0) {
    return err(
      AppError.parse(undefined, {
        code: 'csv-header',
        details: { messageKey: 'subscriptions.importCsv.missingColumn' },
      }),
    );
  }

  const subs = new Map<string, Subscription>();
  for (const line of rows.slice(headerIndex + 1)) {
    const rawId = (line[idIndex] ?? '').trim();
    const match = rawId.match(CHANNEL_ID_RE);
    if (!match) continue;
    const channelId = match[0];
    if (subs.has(channelId)) continue;
    const title = (titleIndex >= 0 ? line[titleIndex] : '')?.trim() || channelId;
    const url = urlIndex >= 0 ? line[urlIndex] : '';
    const group = groupIndex >= 0 ? line[groupIndex]?.trim() : '';
    subs.set(channelId, {
      channelId,
      title,
      handle: handleFromUrl(url),
      avatar: undefined,
      addedAt: now,
      ...(group ? { group } : {}),
    });
  }
  if (!subs.size) {
    return err(
      AppError.parse(undefined, {
        code: 'csv-empty',
        details: { messageKey: 'subscriptions.importCsv.emptyRows' },
      }),
    );
  }
  return ok(Array.from(subs.values()));
}

export function normalizeSubscription(value: unknown): Subscription | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  const channelId = typeof raw.channelId === 'string' ? raw.channelId.trim() : '';
  if (!channelId) return null;
  const nonEmpty = (input: unknown) => (typeof input === 'string' && input ? input : undefined);
  return {
    channelId,
    title: nonEmpty(raw.title) ?? channelId,
    handle: nonEmpty(raw.handle),
    avatar: nonEmpty(raw.avatar),
    group: nonEmpty(raw.group),
    subscriberCount: nonEmpty(raw.subscriberCount),
    videoCount: nonEmpty(raw.videoCount),
    addedAt: Number(raw.addedAt) || 0,
    order: typeof raw.order === 'number' && Number.isFinite(raw.order) ? raw.order : undefined,
  };
}

export function normalizeSubscriptionList(raw: unknown): Subscription[] {
  if (!Array.isArray(raw)) return [];
  const result: Subscription[] = [];
  const seen = new Set<string>();
  for (const value of raw) {
    const item = normalizeSubscription(value);
    if (!item || seen.has(item.channelId)) continue;
    seen.add(item.channelId);
    result.push(item);
  }
  return result;
}
