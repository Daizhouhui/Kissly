import assert from 'node:assert/strict';
import {
  getShanghaiDateStamp,
  isValidDateStamp,
  nextBuildNumber,
  nextPreviewVersion,
  parseReleaseVersion,
  releaseNoteTemplate,
} from './release-preview.mjs';

let count = 0;
function check(name, fn) {
  fn();
  count += 1;
  console.log(`  ok ${count}. ${name}`);
}

check('日期戳按 Asia/Shanghai 跨日', () => {
  assert.equal(getShanghaiDateStamp(new Date('2026-12-20T15:59:59Z')), '20261220');
  assert.equal(getShanghaiDateStamp(new Date('2026-12-20T16:00:00Z')), '20261221');
  assert.equal(isValidDateStamp('20261220'), true);
  assert.equal(isValidDateStamp('20260230'), false);
  assert.equal(isValidDateStamp('20261301'), false);
  assert.equal(isValidDateStamp('2026122'), false);
});

check('版本解析：正式版 / 日期式预览版 / 历史式预览版', () => {
  const stable = parseReleaseVersion('v1.3.18');
  assert.equal(stable.stable, true);
  assert.deepEqual(stable.core, [1, 3, 18]);

  const preview = parseReleaseVersion('1.3.18-preview.20261220.1');
  assert.equal(preview.stable, false);
  assert.equal(preview.legacy, false);
  assert.deepEqual(preview.preview, { date: '20261220', sequence: 1 });

  const legacy = parseReleaseVersion('1.3.18-preview.2');
  assert.equal(legacy.legacy, true);
  assert.deepEqual(legacy.preview, { date: null, sequence: 2 });

  assert.equal(parseReleaseVersion('1.3.18-preview.2026122'), null);
  assert.equal(parseReleaseVersion('1.3.18-preview.20261220.0'), null);
});

check('旧预览版之后首个新预览版：沿用核心版本，日期戳从 .1 开始', () => {
  assert.equal(
    nextPreviewVersion({
      currentVersion: '1.3.18-preview.2',
      date: '20261220',
      existingTags: ['v1.3.18-preview.1', 'v1.3.18-preview.2'],
      existingNotes: [
        'v1.3.18-preview.1.md',
        'v1.3.18-preview.2.md',
      ],
    }),
    '1.3.18-preview.20261220.1'
  );
});

check('同日已有 tag / release note 时序号递增', () => {
  assert.equal(
    nextPreviewVersion({
      currentVersion: '1.3.18-preview.20261220.1',
      date: '20261220',
      existingTags: ['v1.3.18-preview.20261220.1'],
      existingNotes: ['v1.3.18-preview.20261220.2.md'],
    }),
    '1.3.18-preview.20261220.3'
  );
});

check('当前 package.json 已是同日新预览版但未打 tag 时也会递增序号', () => {
  assert.equal(
    nextPreviewVersion({
      currentVersion: '1.3.18-preview.20261220.1',
      date: '20261220',
      existingTags: [],
      existingNotes: [],
    }),
    '1.3.18-preview.20261220.2'
  );
});

check('跨日期时序号重置为 .1，且忽略其他核心版本的 tag', () => {
  assert.equal(
    nextPreviewVersion({
      currentVersion: '1.3.18-preview.20261220.1',
      date: '20261221',
      existingTags: [
        'v1.3.18-preview.20261220.9',
        'v1.3.19-preview.20261221.5',
      ],
      existingNotes: ['v1.3.18-preview.20261221.2.md'],
    }),
    '1.3.18-preview.20261221.3'
  );
});

check('当前为正式版时默认下一核心 patch', () => {
  assert.equal(
    nextPreviewVersion({
      currentVersion: '1.3.18',
      date: '20261220',
      existingTags: [],
      existingNotes: [],
    }),
    '1.3.19-preview.20261220.1'
  );
});

check('可显式指定更高的核心版本', () => {
  assert.equal(
    nextPreviewVersion({
      currentVersion: '1.3.18',
      date: '20261220',
      core: '1.4.0',
      existingTags: [],
      existingNotes: [],
    }),
    '1.4.0-preview.20261220.1'
  );
});

check('拒绝不合理的版本回退', () => {
  assert.throws(
    () =>
      nextPreviewVersion({
        currentVersion: '1.3.18-preview.20261220.1',
        date: '20261219',
        existingTags: [],
        existingNotes: [],
      }),
    /早于当前预览版日期/
  );
  assert.throws(
    () =>
      nextPreviewVersion({
        currentVersion: '1.3.18',
        date: '20261220',
        core: '1.3.18',
        existingTags: [],
        existingNotes: [],
      }),
    /正式版/
  );
  assert.throws(
    () =>
      nextPreviewVersion({
        currentVersion: '1.3.18',
        date: '20260230',
        existingTags: [],
        existingNotes: [],
      }),
    /日期格式无效/
  );
});

check('双端构建号递增', () => {
  assert.equal(nextBuildNumber('26'), '27');
  assert.equal(nextBuildNumber(26), '27');
  assert.throws(() => nextBuildNumber('0'), /正整数/);
  assert.throws(() => nextBuildNumber('abc'), /正整数/);
});

check('release note 模板使用版本化文件名标题', () => {
  const note = releaseNoteTemplate('1.3.18-preview.20261220.1');
  assert.match(note, /^# Kissly v1\.3\.18-preview\.20261220\.1/);
});

console.log(`release-preview: ${count} checks passed`);