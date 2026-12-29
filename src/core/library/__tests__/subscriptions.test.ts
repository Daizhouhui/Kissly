import { createManualClock } from '../../foundation/clock';
import { createMemoryKeyValueStore } from '../../foundation/kv';
import { createLogger } from '../../foundation/log';
import {
  buildCategories,
  buildSlotIndex,
  buildSubscriptionsCsv,
  CATEGORY_BLUEPRINTS,
  createSubscriptionRepository,
  csvEscape,
  filterSubscriptions,
  indexSubscriptions,
  LANGUAGE_PROFILES,
  listWindowSize,
  maxRowDrift,
  normalizeSubscription,
  normalizeSubscriptionList,
  parseTakeoutCsv,
  profileFor,
  reconcileFrozenIds,
  sameIdList,
  selectDomSubscriptions,
  SUBSCRIPTIONS_CSV_HEADER,
  SUBSCRIPTIONS_STORAGE_KEY,
  subscriptionChannelUrl,
  type Subscription,
} from '../index';

const ID_A = `UC${'a'.repeat(22)}`;
const ID_B = `UC${'b'.repeat(22)}`;
const ID_C = `UC${'c'.repeat(22)}`;
const ID_D = `UC${'d'.repeat(22)}`;

const sub = (
  channelId: string,
  title: string,
  extra: Partial<Subscription> = {},
): Subscription => ({
  channelId,
  title,
  addedAt: 0,
  ...extra,
});

const ABC: Subscription[] = [
  sub(ID_A, 'Alpha Channel', { handle: '@alpha' }),
  sub(ID_B, 'Beta Channel', { handle: '@beta', group: '学习' }),
  sub(ID_C, 'Gamma, Inc.', { handle: '@gamma' }),
];

describe('library/subscriptions list logic', () => {
  it('filters by title, handle and channelId, ignoring case', () => {
    expect(filterSubscriptions(ABC, '')).toBe(ABC);
    expect(filterSubscriptions(ABC, '   ')).toBe(ABC);
    expect(filterSubscriptions(ABC, 'beta').map((item) => item.channelId)).toEqual([ID_B]);
    expect(filterSubscriptions(ABC, '@GAMMA').map((item) => item.channelId)).toEqual([ID_C]);
    expect(filterSubscriptions(ABC, 'UCaaa').map((item) => item.channelId)).toEqual([ID_A]);
    expect(filterSubscriptions(ABC, 'zzz')).toEqual([]);
  });

  it('indexes business order and channels', () => {
    expect([...buildSlotIndex(ABC).entries()]).toEqual([
      [ID_A, 0],
      [ID_B, 1],
      [ID_C, 2],
    ]);
    expect(indexSubscriptions(ABC).get(ID_B)?.title).toBe('Beta Channel');
    expect(indexSubscriptions(ABC).get('missing')).toBeUndefined();
  });

  it('reconciles frozen DOM order with new data', () => {
    const frozen = [ID_A, ID_B, ID_C];
    const next = [ABC[2], ABC[0]];
    expect(reconcileFrozenIds(frozen, next)).toEqual([ID_A, ID_C]);
    const added = [...next, sub(ID_D, 'Delta')];
    expect(reconcileFrozenIds(frozen, added)).toEqual([ID_A, ID_C, ID_D]);
    expect(reconcileFrozenIds([], added)).toEqual([ID_C, ID_A, ID_D]);
    expect(sameIdList(['a', 'b'], ['a', 'b'])).toBe(true);
    expect(sameIdList(['a', 'b'], ['b', 'a'])).toBe(false);
    expect(sameIdList(['a'], ['a', 'b'])).toBe(false);
  });

  it('selects DOM rows in frozen order and respects search hits', () => {
    const byId = indexSubscriptions(ABC);
    expect(
      selectDomSubscriptions([ID_C, ID_A, ID_B], byId, null).map((item) => item.channelId),
    ).toEqual([ID_C, ID_A, ID_B]);
    expect(
      selectDomSubscriptions([ID_C, ID_A, ID_B], byId, new Set([ID_B, ID_C])).map(
        (item) => item.channelId,
      ),
    ).toEqual([ID_C, ID_B]);
    expect(selectDomSubscriptions(['UC_missing'], byId, null)).toEqual([]);
  });

  it('computes row drift and bounded render window', () => {
    const bySlot = buildSlotIndex(ABC);
    expect(maxRowDrift(ABC, bySlot)).toBe(0);
    const reversed = [ABC[2], ABC[1], ABC[0]];
    expect(maxRowDrift(reversed, bySlot)).toBe(2);
    expect(listWindowSize(0)).toBe(5);
    expect(listWindowSize(2)).toBe(7);
    expect(listWindowSize(11)).toBe(9);
    expect(listWindowSize(100_000)).toBe(101);
  });

  it('escapes CSV fields and builds Takeout-compatible export', () => {
    expect(csvEscape('plain')).toBe('plain');
    expect(csvEscape('a,b')).toBe('"a,b"');
    expect(csvEscape('say "hi"')).toBe('"say ""hi"""');
    expect(csvEscape('line\nbreak')).toBe('"line\nbreak"');
    const csv = buildSubscriptionsCsv(ABC);
    const lines = csv.split('\n');
    expect(lines[0]).toBe(SUBSCRIPTIONS_CSV_HEADER);
    expect(lines[1]).toBe(`${ID_A},Alpha Channel,https://www.youtube.com/@alpha,`);
    expect(lines[2]).toBe(`${ID_B},Beta Channel,https://www.youtube.com/@beta,学习`);
    expect(lines[3]).toBe(`${ID_C},"Gamma, Inc.",https://www.youtube.com/@gamma,`);
    expect(lines).toHaveLength(4);
    expect(subscriptionChannelUrl(sub('UCx', 'No handle'))).toBe(
      'https://www.youtube.com/channel/UCx',
    );
  });

  it('round-trips its own CSV export through the Takeout parser', () => {
    const parsed = parseTakeoutCsv(buildSubscriptionsCsv(ABC), 1234);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.value.map((item) => item.channelId)).toEqual([ID_A, ID_B, ID_C]);
    expect(parsed.value.map((item) => item.title)).toEqual([
      'Alpha Channel',
      'Beta Channel',
      'Gamma, Inc.',
    ]);
    expect(parsed.value.map((item) => item.handle)).toEqual(['@alpha', '@beta', '@gamma']);
    expect(parsed.value[1].group).toBe('学习');
    expect(parsed.value[0].group).toBeUndefined();
    expect(parsed.value[0].addedAt).toBe(1234);
  });
});

describe('library/takeout CSV parsing', () => {
  const HEADER = 'Channel ID,Channel URL,Channel Title';

  it('keeps the URL out of the group field', () => {
    const parsed = parseTakeoutCsv(
      [
        HEADER,
        `UC${'a'.repeat(22)},https://www.youtube.com/@SomeHandle,Some Channel`,
        `UC${'b'.repeat(22)},https://www.youtube.com/channel/UC${'b'.repeat(22)},Another Channel`,
      ].join('\n'),
    );
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.value).toHaveLength(2);
    expect(parsed.value[0]).toMatchObject({
      channelId: `UC${'a'.repeat(22)}`,
      title: 'Some Channel',
      handle: '@SomeHandle',
    });
    expect(parsed.value[0].group).toBeUndefined();
    expect(parsed.value[1].handle).toBeUndefined();
    expect(parsed.value[1].group).toBeUndefined();
  });

  it('keeps quoted commas and collapses duplicates', () => {
    const parsed = parseTakeoutCsv(
      [
        HEADER,
        `UC${'a'.repeat(22)},https://www.youtube.com/@A,"Hello, World"`,
        `UC${'a'.repeat(22)},https://www.youtube.com/@A,"Hello, World"`,
      ].join('\r\n'),
    );
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.value).toHaveLength(1);
    expect(parsed.value[0].title).toBe('Hello, World');
  });

  it('keeps an explicit group column and decodes handles', () => {
    const parsed = parseTakeoutCsv(
      [
        'Channel ID,Group,Channel URL,Channel Title',
        `UC${'a'.repeat(22)},English,https://www.youtube.com/@A,Channel A`,
        `UC${'b'.repeat(22)},Japanese,https://www.youtube.com/@B,Channel B`,
      ].join('\n'),
    );
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.value[0].group).toBe('English');
    expect(parsed.value[1].group).toBe('Japanese');
    expect(parsed.value[0].handle).toBe('@A');
  });

  it('rejects CSVs without a Channel ID column or importable rows', () => {
    const noHeader = parseTakeoutCsv('Title,URL\nFoo,https://www.youtube.com/@foo');
    expect(noHeader.ok).toBe(false);
    if (!noHeader.ok) {
      expect(noHeader.error.code).toBe('csv-header');
      expect(noHeader.error.details?.messageKey).toBe('subscriptions.importCsv.missingColumn');
    }
    const empty = parseTakeoutCsv('Channel ID,Channel Title\nnot-a-channel,Nope');
    expect(empty.ok).toBe(false);
    if (!empty.ok) {
      expect(empty.error.code).toBe('csv-empty');
      expect(empty.error.details?.messageKey).toBe('subscriptions.importCsv.emptyRows');
    }
    const blank = parseTakeoutCsv('');
    expect(blank.ok).toBe(false);
  });

  it('reads Kissly-style lowercase headers', () => {
    const parsed = parseTakeoutCsv(
      [
        'channelId,title,handle,url',
        `UC${'a'.repeat(22)},"Channel A",@A,https://www.youtube.com/@A`,
        `UC${'b'.repeat(22)},"Channel B",,https://www.youtube.com/channel/UC${'b'.repeat(22)}`,
      ].join('\n'),
    );
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.value[0].title).toBe('Channel A');
    expect(parsed.value[0].handle).toBe('@A');
    expect(parsed.value[1].title).toBe('Channel B');
  });

  it('normalizes raw subscription records defensively', () => {
    expect(normalizeSubscription(null)).toBeNull();
    expect(normalizeSubscription([])).toBeNull();
    expect(normalizeSubscription({ channelId: '  ' })).toBeNull();
    expect(
      normalizeSubscription({ channelId: 'UC1', title: '', addedAt: 'x', order: Infinity }),
    ).toEqual({
      channelId: 'UC1',
      title: 'UC1',
      handle: undefined,
      avatar: undefined,
      group: undefined,
      subscriberCount: undefined,
      videoCount: undefined,
      addedAt: 0,
      order: undefined,
    });
    const list = normalizeSubscriptionList([
      { channelId: 'UC1', title: 'One', addedAt: 5 },
      { channelId: 'UC1', title: 'Dup', addedAt: 6 },
      { channelId: 'UC2', title: 'Two', addedAt: 7, order: 2 },
      'junk',
    ]);
    expect(list.map((item) => item.channelId)).toEqual(['UC1', 'UC2']);
    expect(normalizeSubscriptionList('not-an-array')).toEqual([]);
  });
});

describe('library/recommendations', () => {
  it('resolves language profiles with English fallback', () => {
    expect(profileFor('ja').code).toBe('ja');
    expect(profileFor('en').name).toBe('English');
    expect(profileFor('zz-unknown').code).toBe('en');
    expect(profileFor('').code).toBe('en');
    expect(Object.keys(LANGUAGE_PROFILES)).toEqual(['en', 'es', 'fr', 'de', 'ja', 'ko']);
  });

  it('builds categories in blueprint order and replaces {lang}', () => {
    const categories = buildCategories('ja');
    expect(categories).toHaveLength(CATEGORY_BLUEPRINTS.length);
    expect(categories.map((item) => item.id)).toEqual(CATEGORY_BLUEPRINTS.map((item) => item.id));
    expect(categories[0].id).toBe('all');
    const profile = profileFor('ja');
    const text = categories.flatMap((item) => item.queries).join('\n');
    expect(text).not.toContain('{lang}');
    expect(categories[0].queries).toContain(`${profile.name} learning`);
    const vlog = categories.find((item) => item.id === 'vlog');
    expect(vlog?.queries).toEqual(profile.vlogQueries);
  });

  it('only requires learning keywords for all/education and gates fallback by language', () => {
    const categories = buildCategories('ja');
    for (const item of categories) {
      const learning = item.id === 'all' || item.id === 'education';
      expect(Boolean(item.keywordGroups)).toBe(learning);
      const blueprint = CATEGORY_BLUEPRINTS.find((entry) => entry.id === item.id);
      expect(item.keywords).toEqual(learning ? blueprint?.keywords : undefined);
      expect(item.allowKeywordFallback).toBe(learning);
    }
    for (const item of buildCategories('en')) {
      expect(item.allowKeywordFallback).toBe(false);
    }
  });

  it('follows the language script for title filtering and never mutates blueprints', () => {
    expect(buildCategories('en').every((item) => item.excludeNonLatinTitle === true)).toBe(true);
    expect(buildCategories('ja').every((item) => item.excludeNonLatinTitle === false)).toBe(true);
    expect(buildCategories('ko').every((item) => item.excludeNonLatinTitle === false)).toBe(true);
    const before = JSON.stringify(CATEGORY_BLUEPRINTS[0]);
    const first = buildCategories('ja');
    const second = buildCategories('ko');
    expect(first).not.toBe(second);
    expect(JSON.stringify(CATEGORY_BLUEPRINTS[0])).toBe(before);
    expect(buildCategories('ja')).toEqual(first);
  });
});

describe('library/SubscriptionRepository', () => {
  const makeRepo = (initial: Record<string, unknown> = {}, now = 1000) => {
    const kv = createMemoryKeyValueStore(initial);
    const clock = createManualClock(now);
    const logger = createLogger({ sink: () => undefined });
    const repo = createSubscriptionRepository({ kv, clock, logger });
    return { kv, clock, repo };
  };

  it('starts empty, adds with newest-first order and dedupes', async () => {
    const { repo, clock } = makeRepo();
    expect(await repo.list()).toEqual({ ok: true, value: [] });
    const added = await repo.add(sub(ID_A, 'Alpha'));
    expect(added.ok && added.value.map((item) => item.channelId)).toEqual([ID_A]);
    clock.advance(10);
    const second = await repo.add(sub(ID_B, 'Beta'));
    expect(second.ok && second.value.map((item) => item.channelId)).toEqual([ID_B, ID_A]);
    expect(second.ok && second.value.map((item) => item.order)).toEqual([0, 1]);
    const duplicate = await repo.add(sub(ID_B, 'Beta again'));
    expect(duplicate.ok && duplicate.value).toHaveLength(2);
    expect(duplicate.ok && duplicate.value[0].title).toBe('Beta');
    const invalid = await repo.add(sub('', 'No id'));
    expect(invalid.ok).toBe(false);
    const found = await repo.get(ID_A);
    expect(found.ok && found.value?.title).toBe('Alpha');
    const missing = await repo.get('UC-missing');
    expect(missing.ok && missing.value).toBeUndefined();
  });

  it('removes with tombstones and re-adds clears the tombstone', async () => {
    const { repo, clock } = makeRepo();
    await repo.add(sub(ID_A, 'Alpha'));
    await repo.add(sub(ID_B, 'Beta'));
    clock.advance(50);
    const removed = await repo.remove(ID_A);
    expect(removed.ok && removed.value.map((item) => item.channelId)).toEqual([ID_B]);
    const snapshot = await repo.snapshot();
    expect(snapshot.ok && snapshot.value.tombstones[ID_A]).toBe(1050);
    expect(snapshot.ok && snapshot.value.orderUpdatedAt).toBe(1050);
    clock.advance(50);
    await repo.add(sub(ID_A, 'Alpha back'));
    const after = await repo.snapshot();
    expect(after.ok && after.value.tombstones[ID_A]).toBeUndefined();
    expect(after.ok && after.value.items.map((item) => item.channelId)).toEqual([ID_A, ID_B]);
  });

  it('supports addMany, removeMany, setAll, reorder and search', async () => {
    const { repo, clock } = makeRepo();
    const many = await repo.addMany([
      sub(ID_A, 'Alpha', { addedAt: 1 }),
      sub(ID_B, 'Beta', { addedAt: 2 }),
      sub(ID_B, 'Beta dup', { addedAt: 3 }),
    ]);
    expect(many.ok && many.value.map((item) => item.channelId)).toEqual([ID_A, ID_B]);
    const removed = await repo.removeMany([ID_A, 'UC-none']);
    expect(removed.ok && removed.value.map((item) => item.channelId)).toEqual([ID_B]);
    const snapshot = await repo.snapshot();
    expect(snapshot.ok && Object.keys(snapshot.value.tombstones).sort()).toEqual(
      [ID_A, 'UC-none'].sort(),
    );
    clock.advance(5);
    const reordered = await repo.reorder([
      sub(ID_C, 'Gamma', { addedAt: 1 }),
      sub(ID_B, 'Beta', { addedAt: 2 }),
    ]);
    expect(reordered.ok && reordered.value.map((item) => item.channelId)).toEqual([ID_C, ID_B]);
    expect(reordered.ok && reordered.value.map((item) => item.order)).toEqual([0, 1]);
    const searched = await repo.search('gam');
    expect(searched.ok && searched.value.map((item) => item.channelId)).toEqual([ID_C]);
    const set = await repo.setAll([
      sub(ID_D, 'Delta', { addedAt: 9 }),
      sub(ID_C, 'Gamma', { addedAt: 1 }),
    ]);
    expect(set.ok && set.value.map((item) => item.channelId)).toEqual([ID_D, ID_C]);
  });

  it('imports legacy records and merges tombstones with local state', async () => {
    const { repo } = makeRepo({
      [SUBSCRIPTIONS_STORAGE_KEY]: {
        version: 1,
        items: [sub(ID_A, 'Local Alpha', { addedAt: 5 })],
        deleted: { [ID_C]: 100 },
        orderUpdatedAt: 500,
      },
    });
    const imported = await repo.importLegacy({
      subscriptions: [
        sub(ID_A, 'Legacy Alpha', { addedAt: 1 }),
        sub(ID_B, 'Legacy Beta', { addedAt: 2 }),
      ],
      subscriptionTombstones: { [ID_C]: 200, [ID_D]: 300 },
      subscriptionOrderUpdatedAt: 900,
    });
    expect(imported.ok).toBe(true);
    if (!imported.ok) return;
    expect(imported.value.map((item) => item.channelId).sort()).toEqual([ID_A, ID_B]);
    expect(imported.value.find((item) => item.channelId === ID_A)?.title).toBe('Local Alpha');
    const snapshot = await repo.snapshot();
    expect(snapshot.ok && snapshot.value.tombstones).toEqual({ [ID_C]: 200, [ID_D]: 300 });
    expect(snapshot.ok && snapshot.value.orderUpdatedAt).toBe(900);

    const arrayImport = await repo.importLegacy([sub(ID_D, 'Array Delta', { addedAt: 3 })]);
    expect(arrayImport.ok && arrayImport.value.map((item) => item.channelId).sort()).toEqual([
      ID_A,
      ID_B,
      ID_D,
    ]);
  });

  it('replaces state from sync and persists to storage', async () => {
    const { repo, kv } = makeRepo();
    const replaced = await repo.replaceFromSync(
      [sub(ID_B, 'Beta', { addedAt: 2 }), sub(ID_A, 'Alpha', { addedAt: 1 })],
      { [ID_C]: 42, bad: -1 },
      777,
    );
    expect(replaced.ok && replaced.value.map((item) => item.channelId)).toEqual([ID_B, ID_A]);
    const snapshot = await repo.snapshot();
    expect(snapshot.ok && snapshot.value.tombstones).toEqual({ [ID_C]: 42 });
    expect(snapshot.ok && snapshot.value.orderUpdatedAt).toBe(777);
    const stored = kv.snapshot()[SUBSCRIPTIONS_STORAGE_KEY] as Record<string, unknown>;
    expect(stored.version).toBe(1);
    expect(stored.orderUpdatedAt).toBe(777);
  });

  it('imports and exports CSV through the repository', async () => {
    const { repo } = makeRepo();
    const csv = buildSubscriptionsCsv(ABC);
    const imported = await repo.importCsv(csv);
    expect(imported.ok).toBe(true);
    if (!imported.ok) return;
    expect(imported.value.imported).toBe(3);
    expect(imported.value.items).toHaveLength(3);
    const exported = await repo.exportCsv();
    expect(exported.ok).toBe(true);
    if (!exported.ok) return;
    expect(exported.value.split('\n')[0]).toBe(SUBSCRIPTIONS_CSV_HEADER);
    expect(exported.value).toContain('Alpha Channel');
    const bad = await repo.importCsv('Title,URL\nFoo,bar');
    expect(bad.ok).toBe(false);
  });

  it('surfaces storage failures as Result errors and keeps cache intact', async () => {
    const { repo, kv } = makeRepo();
    await repo.add(sub(ID_A, 'Alpha'));
    kv.failWrites(new Error('disk full'));
    const failed = await repo.add(sub(ID_B, 'Beta'));
    expect(failed.ok).toBe(false);
    if (!failed.ok) expect(failed.error.kind).toBe('storage');
    const listed = await repo.list();
    expect(listed.ok && listed.value.map((item) => item.channelId)).toEqual([ID_A]);
    kv.clearFailures();
    const recovered = await repo.add(sub(ID_B, 'Beta'));
    expect(recovered.ok && recovered.value).toHaveLength(2);
  });

  it('returns storage error when the initial read throws', async () => {
    const kv = createMemoryKeyValueStore();
    kv.get = async () => {
      throw new Error('read failed');
    };
    const repo = createSubscriptionRepository({ kv, clock: createManualClock() });
    const listed = await repo.list();
    expect(listed.ok).toBe(false);
    if (!listed.ok) expect(listed.error.kind).toBe('storage');
    const added = await repo.add(sub(ID_A, 'Alpha'));
    expect(added.ok).toBe(false);
  });

  it('normalizes legacy stored items on load', async () => {
    const { repo } = makeRepo({
      [SUBSCRIPTIONS_STORAGE_KEY]: {
        items: [
          { channelId: ID_B, title: 'Beta', addedAt: 2, order: 1 },
          { channelId: ID_A, title: 'Alpha', addedAt: 1, order: 0 },
          { channelId: ID_A, title: 'Dup', addedAt: 3, order: 2 },
          'junk',
        ],
        tombstones: { [ID_C]: 5, zero: 0 },
      },
    });
    const listed = await repo.list();
    expect(listed.ok && listed.value.map((item) => item.channelId)).toEqual([ID_A, ID_B]);
    const snapshot = await repo.snapshot();
    expect(snapshot.ok && snapshot.value.tombstones).toEqual({ [ID_C]: 5 });
    expect(snapshot.ok && snapshot.value.orderUpdatedAt).toBe(0);
  });
});
