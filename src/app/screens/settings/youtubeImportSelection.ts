import type { Subscription } from '@/src/core/library';

/**
 * Pure selection / normalization helpers for the YouTube subscription import
 * review step. No runtime, WebView or state access lives here so the rules are
 * unit-testable in isolation.
 */

export type ProbeChannel = {
  channelId?: string;
  title?: string;
  handle?: string;
  avatar?: string;
};

const CHANNEL_ID_PREFIX = 'UC';
const MAX_PROBE_CHANNELS = 500;

/** A probe row is usable only when it has a title and at least one identifier. */
export function isValidProbeChannel(item: ProbeChannel | null | undefined): item is ProbeChannel {
  return Boolean(item && item.title && (item.channelId || item.handle));
}

export function filterValidProbeChannels(
  items: readonly (ProbeChannel | null | undefined)[],
): ProbeChannel[] {
  return items.slice(0, MAX_PROBE_CHANNELS).filter(isValidProbeChannel);
}

export type ClassifiedChannels = {
  direct: ProbeChannel[];
  pending: ProbeChannel[];
};

/**
 * Split valid rows into channels with a direct UC id and handle-only rows that
 * still need web resolution. Rows that match neither rule are dropped.
 */
export function classifyProbeChannels(items: readonly ProbeChannel[]): ClassifiedChannels {
  const direct: ProbeChannel[] = [];
  const pending: ProbeChannel[] = [];
  for (const item of items) {
    const hasDirectId = Boolean(item.channelId && item.channelId.startsWith(CHANNEL_ID_PREFIX));
    if (hasDirectId && item.title) {
      direct.push(item);
    } else if (item.handle) {
      pending.push(item);
    }
  }
  return { direct, pending };
}

export function toSubscription(parts: {
  channelId: string;
  title: string;
  handle?: string;
  avatar?: string;
  addedAt: number;
}): Subscription {
  return {
    channelId: parts.channelId,
    title: parts.title,
    handle: parts.handle,
    avatar: parts.avatar,
    addedAt: parts.addedAt,
  };
}

/** Dedupe by channelId, keeping the first occurrence. */
export function dedupeSubscriptions(items: readonly Subscription[]): Subscription[] {
  const map = new Map<string, Subscription>();
  for (const item of items) {
    if (!map.has(item.channelId)) map.set(item.channelId, item);
  }
  return Array.from(map.values());
}

export function computeImportable(
  items: readonly Subscription[],
  existingIds: ReadonlySet<string>,
): Subscription[] {
  return items.filter((item) => !existingIds.has(item.channelId));
}

/** Newly discovered channels are pre-selected; existing ones are excluded. */
export function defaultSelectedIds(importable: readonly Subscription[]): Set<string> {
  return new Set(importable.map((item) => item.channelId));
}

export function toggleSelectedId(
  selected: ReadonlySet<string>,
  channelId: string,
  existingIds: ReadonlySet<string>,
): Set<string> {
  if (existingIds.has(channelId)) return new Set(selected);
  const next = new Set(selected);
  if (next.has(channelId)) next.delete(channelId);
  else next.add(channelId);
  return next;
}

/** Select every importable channel; clear the selection when it was already full. */
export function toggleAllSelected(
  importable: readonly Subscription[],
  selected: ReadonlySet<string>,
): Set<string> {
  if (selected.size >= importable.length) return new Set();
  return new Set(importable.map((item) => item.channelId));
}

export function pickImportTargets(
  items: readonly Subscription[],
  selected: ReadonlySet<string>,
  existingIds: ReadonlySet<string>,
): Subscription[] {
  return items.filter((item) => selected.has(item.channelId) && !existingIds.has(item.channelId));
}
