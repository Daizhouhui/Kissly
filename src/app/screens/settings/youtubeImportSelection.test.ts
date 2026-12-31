import type { Subscription } from '@/src/core/library';
import {
  classifyProbeChannels,
  computeImportable,
  defaultSelectedIds,
  dedupeSubscriptions,
  filterValidProbeChannels,
  isValidProbeChannel,
  pickImportTargets,
  toggleAllSelected,
  toggleSelectedId,
  toSubscription,
  type ProbeChannel,
} from './youtubeImportSelection';

const at = 1_700_000_000_000;

function sub(channelId: string, title: string): Subscription {
  return toSubscription({ channelId, title, addedAt: at });
}

describe('youtubeImportSelection probe normalization', () => {
  it('caps bridge channel payloads before resolving or storing rows', () => {
    const rows = Array.from({ length: 600 }, (_, index) => ({
      title: `Channel ${index}`,
      channelId: `UC${String(index).padStart(20, '0')}`,
    }));
    expect(filterValidProbeChannels(rows)).toHaveLength(500);
  });

  it('keeps rows with a title and at least one identifier, drops invalid rows', () => {
    const rows: (ProbeChannel | null | undefined)[] = [
      { title: 'Channel A', channelId: 'UCaaaaaaaaaaaaaaaa' },
      { title: 'Channel B', handle: '@channelb' },
      { title: '', handle: '@missing-title' },
      { title: 'Channel C' },
      null,
      undefined,
    ];
    expect(filterValidProbeChannels(rows)).toHaveLength(2);
    expect(isValidProbeChannel(rows[1])).toBe(true);
    expect(isValidProbeChannel(rows[2])).toBe(false);
  });

  it('splits direct UC-id channels from handle-only pending rows', () => {
    const rows: ProbeChannel[] = [
      { title: 'Direct', channelId: 'UCbbbbbbbbbbbbbbbb' },
      { title: 'Pending', handle: '@pending' },
      { title: 'Non UC', channelId: 'HTTPxxxxx', handle: '@nonuc' },
      { title: 'Orphan', channelId: 'UCcccccccccccccccc' },
    ];
    const { direct, pending } = classifyProbeChannels(rows);
    expect(direct.map((item) => item.title)).toEqual(['Direct', 'Orphan']);
    expect(pending.map((item) => item.title)).toEqual(['Pending', 'Non UC']);
  });

  it('dedupes subscriptions by channelId, keeping the first occurrence', () => {
    const list = [sub('UC1', 'First'), sub('UC2', 'Second'), sub('UC1', 'Duplicate')];
    expect(dedupeSubscriptions(list)).toEqual([sub('UC1', 'First'), sub('UC2', 'Second')]);
  });
});

describe('youtubeImportSelection review selection', () => {
  const items = [sub('UC1', 'One'), sub('UC2', 'Two'), sub('UC3', 'Three')];

  it('excludes already subscribed channels from importable', () => {
    const existing = new Set(['UC2']);
    expect(computeImportable(items, existing).map((item) => item.channelId)).toEqual([
      'UC1',
      'UC3',
    ]);
    expect(defaultSelectedIds(computeImportable(items, existing))).toEqual(new Set(['UC1', 'UC3']));
  });

  it('toggles a selected channel off and on, ignores existing ids', () => {
    const existing = new Set(['UC3']);
    let selected = new Set(['UC1', 'UC2']);
    selected = toggleSelectedId(selected, 'UC1', existing);
    expect(selected).toEqual(new Set(['UC2']));
    selected = toggleSelectedId(selected, 'UC1', existing);
    expect(selected).toEqual(new Set(['UC2', 'UC1']));
    expect(toggleSelectedId(selected, 'UC3', existing)).toEqual(selected);
  });

  it('selects all importable, then clears when already full', () => {
    const importable = items.slice(0, 2);
    let selected = toggleAllSelected(importable, new Set());
    expect(selected).toEqual(new Set(['UC1', 'UC2']));
    selected = toggleAllSelected(importable, selected);
    expect(selected).toEqual(new Set());
  });

  it('picks only selected, non-existing targets for import', () => {
    const selected = new Set(['UC1', 'UC2']);
    const existing = new Set(['UC2']);
    expect(pickImportTargets(items, selected, existing).map((item) => item.channelId)).toEqual([
      'UC1',
    ]);
  });

  it('returns empty targets for an empty selection', () => {
    expect(pickImportTargets(items, new Set(), new Set())).toEqual([]);
  });
});
