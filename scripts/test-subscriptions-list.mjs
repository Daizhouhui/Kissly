import assert from 'node:assert/strict';
import { register } from 'node:module';

register('./ts-resolve.mjs', import.meta.url);
const list = await import('../src/core/subscriptions/subscriptionList.ts');
const takeout = await import('../src/core/youtube/takeout.ts');

let count = 0;
function check(name, fn) {
  fn();
  count += 1;
  console.log(`  ok ${count}. ${name}`);
}

// YouTube 频道 ID 固定为 UC + 22 位，导入解析器按这个形状校验。
const ID_A = `UC${'a'.repeat(22)}`;
const ID_B = `UC${'b'.repeat(22)}`;
const ID_C = `UC${'c'.repeat(22)}`;
const ID_D = `UC${'d'.repeat(22)}`;

const sub = (channelId, title, extra = {}) => ({
  channelId,
  title,
  addedAt: 0,
  ...extra,
});

const ABC = [
  sub(ID_A, 'Alpha Channel', { handle: '@alpha' }),
  sub(ID_B, 'Beta Channel', { handle: '@beta', group: '学习' }),
  sub(ID_C, 'Gamma, Inc.', { handle: '@gamma' }),
];

check('filterSubscriptions: 空查询原样返回同一个数组', () => {
  assert.equal(list.filterSubscriptions(ABC, ''), ABC);
  assert.equal(list.filterSubscriptions(ABC, '   '), ABC);
});

check('filterSubscriptions: 标题 / handle / channelId 都能命中且忽略大小写', () => {
  assert.deepEqual(
    list.filterSubscriptions(ABC, 'beta').map((s) => s.channelId),
    [ID_B]
  );
  assert.deepEqual(
    list.filterSubscriptions(ABC, '@GAMMA').map((s) => s.channelId),
    [ID_C]
  );
  assert.deepEqual(
    list.filterSubscriptions(ABC, 'UCaaa').map((s) => s.channelId),
    [ID_A]
  );
  assert.deepEqual(list.filterSubscriptions(ABC, 'zzz'), []);
});

check('buildSlotIndex / indexSubscriptions 按当前业务顺序建索引', () => {
  const slot = list.buildSlotIndex(ABC);
  assert.deepEqual([...slot.entries()], [
    [ID_A, 0],
    [ID_B, 1],
    [ID_C, 2],
  ]);
  assert.equal(list.indexSubscriptions(ABC).get(ID_B).title, 'Beta Channel');
  assert.equal(list.indexSubscriptions(ABC).get('missing'), undefined);
});

check('reconcileFrozenIds: 删掉消失项、新项追加末尾、其余顺序不动', () => {
  const frozen = [ID_A, ID_B, ID_C];
  const next = [ABC[2], ABC[0]];
  assert.deepEqual(list.reconcileFrozenIds(frozen, next), [ID_A, ID_C]);
  const added = [...next, sub(ID_D, 'Delta')];
  assert.deepEqual(list.reconcileFrozenIds(frozen, added), [
    ID_A,
    ID_C,
    ID_D,
  ]);
  // 没有冻结顺序时（首次进入）直接按数据顺序。
  assert.deepEqual(list.reconcileFrozenIds([], added), [
    ID_C,
    ID_A,
    ID_D,
  ]);
});

check('sameIdList 用于判断是否需要写回冻结顺序', () => {
  assert.equal(list.sameIdList(['a', 'b'], ['a', 'b']), true);
  assert.equal(list.sameIdList(['a', 'b'], ['b', 'a']), false);
  assert.equal(list.sameIdList(['a'], ['a', 'b']), false);
});

check('selectDomSubscriptions: 保持冻结顺序，搜索时只保留命中项', () => {
  const byId = list.indexSubscriptions(ABC);
  assert.deepEqual(
    list.selectDomSubscriptions([ID_C, ID_A, ID_B], byId, null).map(
      (s) => s.channelId
    ),
    [ID_C, ID_A, ID_B]
  );
  assert.deepEqual(
    list
      .selectDomSubscriptions([ID_C, ID_A, ID_B], byId, new Set([ID_B, ID_C]))
      .map((s) => s.channelId),
    [ID_C, ID_B]
  );
  assert.deepEqual(list.selectDomSubscriptions(['UC_missing'], byId, null), []);
});

check('maxRowDrift / listWindowSize: 偏移决定渲染窗口，且有上下界', () => {
  const bySlot = list.buildSlotIndex(ABC);
  assert.equal(list.maxRowDrift(ABC, bySlot), 0);
  const reversed = [ABC[2], ABC[1], ABC[0]];
  assert.equal(list.maxRowDrift(reversed, bySlot), 2);
  assert.equal(list.listWindowSize(0), 5);
  assert.equal(list.listWindowSize(2), 7);
  assert.equal(list.listWindowSize(11), 9);
  assert.equal(list.listWindowSize(100000), 101);
});

check('csvEscape: 只给需要转义的字段加引号', () => {
  assert.equal(list.csvEscape('plain'), 'plain');
  assert.equal(list.csvEscape('a,b'), '"a,b"');
  assert.equal(list.csvEscape('say "hi"'), '"say ""hi"""');
  assert.equal(list.csvEscape('line\nbreak'), '"line\nbreak"');
});

check('buildSubscriptionsCsv: 表头 + handle/频道链接 + group 空值', () => {
  const csv = list.buildSubscriptionsCsv(ABC);
  const lines = csv.split('\n');
  assert.equal(lines[0], 'Channel ID,Channel Title,Channel URL,Group');
  assert.equal(lines[1], `${ID_A},Alpha Channel,https://www.youtube.com/@alpha,`);
  assert.equal(lines[2], `${ID_B},Beta Channel,https://www.youtube.com/@beta,学习`);
  assert.equal(
    lines[3],
    `${ID_C},"Gamma, Inc.",https://www.youtube.com/@gamma,`
  );
  assert.equal(lines.length, 4);
});

check('导出的 CSV 能被 Takeout 解析器读回（往返一致）', () => {
  const csv = list.buildSubscriptionsCsv(ABC);
  const parsed = takeout.parseTakeoutCsv(csv);
  assert.deepEqual(
    parsed.map((s) => s.channelId),
    [ID_A, ID_B, ID_C]
  );
  assert.deepEqual(
    parsed.map((s) => s.title),
    ['Alpha Channel', 'Beta Channel', 'Gamma, Inc.']
  );
  assert.deepEqual(
    parsed.map((s) => s.handle),
    ['@alpha', '@beta', '@gamma']
  );
  assert.equal(parsed[1].group, '学习');
  assert.equal(parsed[0].group, undefined);
});

console.log(`subscriptions-list: ${count} checks passed`);