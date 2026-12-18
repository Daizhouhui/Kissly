import assert from 'node:assert/strict';
import { register } from 'node:module';

register('./ts-resolve.mjs', import.meta.url);
const vocab = await import('../src/core/vocabulary.ts');
const srs = await import('../src/core/srs.ts');
const subtitle = await import('../src/core/subtitleExport.ts');
const cueSearch = await import('../src/core/cueSearch.ts');
const sleep = await import('../src/core/sleepTimer.ts');
const ab = await import('../src/core/abLoop.ts');
const stats = await import('../src/core/learningStats.ts');
const cloze = await import('../src/core/cloze.ts');
const podcast = await import('../src/core/podcastPolicy.ts');
const cacheStats = await import('../src/core/cacheStats.ts');

let count = 0;
function check(name, fn) {
  fn();
  count += 1;
  console.log(`  ok ${count}. ${name}`);
}

check('F-01: normalizeWord/deriveLemma 处理常见词形', () => {
  assert.equal(vocab.normalizeWord('  Running! '), 'running');
  assert.equal(vocab.deriveLemma('studies'), 'study');
  assert.equal(vocab.deriveLemma('ran'), 'run');
  assert.equal(vocab.deriveLemma('children'), 'child');
  assert.equal(vocab.vocabularyKey('Running'), 'w:running');
  assert.equal(vocab.vocabularyId('Running'), vocab.vocabularyId('running'));
});

check('F-01: createWordEntry 默认字段完整，limit 常量正确', () => {
  const entry = vocab.createWordEntry({
    word: 'Serendipity',
    meaning: '意外发现珍奇事物的能力',
    sentence: 'Serendipity is nice.',
    videoId: 'v1',
    now: 1000,
  });
  assert.equal(entry.word, 'serendipity');
  assert.equal(entry.mastery, 'new');
  assert.equal(entry.reviewCount, 0);
  assert.equal(entry.createdAt, 1000);
  assert.equal(entry.updatedAt, 1000);
  assert.equal(vocab.VOCABULARY_LIMIT, 2000);
});

check('F-01: CSV 带 BOM 并转义引号，Anki TSV 用制表符分隔', () => {
  const entry = vocab.createWordEntry({
    word: 'say "hi"',
    meaning: '打招呼\n第二行',
    sentence: 'He said hi.',
    videoId: 'v2',
    now: 1,
  });
  const csv = vocab.vocabularyToCsv([entry]);
  assert.ok(csv.startsWith('\uFEFF'));
  assert.ok(csv.includes('""'));
  const tsv = vocab.vocabularyToAnkiTsv([entry]);
  assert.ok(tsv.includes('\t'));
});

check('F-02: SRS 认识档按 1/3/7/15 递进，模糊/不认识回退', () => {
  const base = vocab.createWordEntry({ word: 'apple', meaning: '苹果', videoId: 'v', now: 0 });
  const day = 86400000;
  const r1 = srs.scheduleReview(base, 'known', 1000);
  assert.equal(r1.mastery, 'known');
  assert.equal(r1.dueAt, 1000 + day);
  const e2 = { ...base, ...r1 };
  const r2 = srs.scheduleReview(e2, 'known', 2000);
  assert.equal(r2.dueAt, 2000 + 3 * day);
  const e3 = { ...base, ...r2 };
  const r3 = srs.scheduleReview(e3, 'known', 3000);
  assert.equal(r3.dueAt, 3000 + 7 * day);
  const e4 = { ...base, ...r3 };
  const r4 = srs.scheduleReview(e4, 'known', 4000);
  assert.equal(r4.dueAt, 4000 + 15 * day);
  const fuzzy = srs.scheduleReview(base, 'fuzzy', 5000);
  assert.equal(fuzzy.mastery, 'learning');
  assert.equal(fuzzy.dueAt, 5000 + day);
  const unknown = srs.scheduleReview(e2, 'unknown', 6000);
  assert.equal(unknown.mastery, 'new');
  assert.equal(unknown.dueAt, 6000 + day);
});

check('F-02: 到期统计与复习队列只包含到期项', () => {
  const now = 10 * 86400000;
  const due = { ...vocab.createWordEntry({ word: 'due', meaning: '', videoId: 'v', now: 0 }), dueAt: now - 1 };
  const later = { ...vocab.createWordEntry({ word: 'later', meaning: '', videoId: 'v', now: 0 }), dueAt: now + 1000 };
  assert.equal(srs.dueWordCount([due, later], now), 1);
  const queue = srs.reviewQueue([later, due], now);
  assert.equal(queue.length, 1);
  assert.equal(queue[0].word, 'due');
  const summary = srs.vocabularySummary([due, later], now);
  assert.equal(summary.total, 2);
  assert.equal(summary.due, 1);
});

check('F-07: tokenizeText/cueWordTokens/tokenKaraokeState 提供词级状态', () => {
  const tokens = srs.tokenizeText("Hello, world! It's fine.");
  assert.deepEqual(tokens.filter((t) => t.isWord).map((t) => t.text), ['Hello', 'world', "It's", 'fine']);
  const cue = { text: 'Hello world', tokens: [
    { text: 'Hello ', start: 0, end: 0.5 },
    { text: 'world', start: 0.6, end: 1.2 },
  ] };
  const wordTokens = srs.cueWordTokens(cue).filter((t) => t.isWord);
  assert.equal(wordTokens.length, 2);
  assert.equal(wordTokens[0].start, 0);
  const state = srs.tokenKaraokeState(wordTokens, 0.7, false);
  assert.deepEqual(state, ['past', 'current']);
  const noTiming = srs.tokenKaraokeState(srs.cueWordTokens({ text: 'a b' }), 0.2, true);
  assert.ok(noTiming.every((s) => s === 'current'));
  const set = srs.buildVocabularyWordSet([vocab.createWordEntry({ word: 'World', meaning: '', videoId: 'v' })]);
  assert.ok(set.has('w:world'));
});

check('F-03: SRT/VTT 时间格式、序号、双语与空字幕', () => {
  const cues = [
    { start: 0, end: 1.5, text: 'Hello', translation: '你好' },
    { start: 3661.001, end: 3662, text: 'World', translation: '' },
  ];
  assert.equal(subtitle.formatSrtTime(3661.001), '01:01:01,001');
  assert.equal(subtitle.formatVttTime(3661.001), '01:01:01.001');
  const srt = subtitle.toSrt(cues, 'bilingual');
  assert.ok(srt.includes('1\r\n00:00:00,000 --> 00:00:01,500\r\nHello\r\n你好'));
  assert.ok(srt.includes('2\r\n01:01:01,001 --> 01:01:02,000\r\nWorld'));
  const vtt = subtitle.toVtt(cues, 'translation');
  assert.ok(vtt.startsWith('WEBVTT\n\n'));
  assert.ok(vtt.includes('00:00:00.000 --> 00:00:01.500\n你好'));
  assert.ok(!vtt.includes('World'));
  assert.equal(subtitle.toSrt([], 'original'), '');
  assert.ok(subtitle.subtitleExportFilename('A/B: C?', 'zh-CN', 'srt', 'bilingual').endsWith('.zh-CN.bilingual.srt'));
  const counts = subtitle.countExportableCues(cues, 'translation');
  assert.equal(counts.translated, 1);
  assert.equal(counts.missingTranslation, 1);
});

check('F-06: searchCues 同时匹配原文与译文且不区分大小写', () => {
  const cues = [
    { start: 0, end: 1, text: 'Hello World', translation: '你好世界' },
    { start: 1, end: 2, text: 'Bye', translation: '世界再见' },
  ];
  assert.equal(cueSearch.searchCues(cues, '  ').length, 0);
  const byOrig = cueSearch.searchCues(cues, 'hello');
  assert.equal(byOrig.length, 1);
  assert.equal(byOrig[0].index, 0);
  assert.equal(byOrig[0].field, 'original');
  const byTrans = cueSearch.searchCues(cues, '世界');
  assert.equal(byTrans.length, 2);
  assert.equal(cueSearch.searchCues(cues, 'x').length, 0);
});

check('F-10/F-12: A-B 片段与睡眠定时纯逻辑', () => {
  assert.equal(ab.normalizeAbRange(5, 5), null);
  assert.deepEqual(ab.normalizeAbRange(10, 2), { a: 2, b: 10 });
  assert.deepEqual(ab.normalizeAbRange(1, 99, 50), { a: 1, b: 50 });
  assert.equal(ab.shouldLoopBack(5, { a: 1, b: 5 }), 1);
  assert.equal(ab.shouldLoopBack(4, { a: 1, b: 5 }), null);
  assert.equal(ab.nudgeAbPoint(0, -1), 0);
  assert.equal(sleep.sleepDeadline(10, 0), 600000);
  assert.equal(sleep.sleepDeadline('end-of-video', 0), null);
  assert.equal(sleep.sleepTimerRemainingMs(5000, 2000), 3000);
  assert.equal(sleep.shouldPauseForEndOfVideo('end-of-video', true), true);
  assert.equal(sleep.formatSleepRemaining(61000), '1:01');
});

check('F-16: computeLearningStats 计算连续天数、今日与本周', () => {
  const now = new Date(2026, 11, 19, 12, 0, 0).getTime();
  const day = 86400000;
  const wordToday = { ...vocab.createWordEntry({ word: 'a', meaning: '', videoId: 'v' }), createdAt: now - 1000, updatedAt: now - 1000 };
  const wordOld = { ...vocab.createWordEntry({ word: 'b', meaning: '', videoId: 'v' }), createdAt: now - day, updatedAt: now - day };
  const history = [
    { videoId: 'v1', title: 't', savedAt: now - 1800000, lastWatchedAt: now - 600000, duration: 1200 },
  ];
  const result = stats.computeLearningStats({
    history,
    vocabulary: [wordToday, wordOld],
    sentenceFavorites: [{ id: 's', videoId: 'v1', sentence: 'hi', translation: '', savedAt: now - 10, videoTitle: 't' }],
    now,
  });
  assert.equal(result.todayWords, 1);
  assert.equal(result.todaySentences, 1);
  assert.equal(result.weeklyWords, 2);
  assert.ok(result.streakDays >= 2, `连续天数应 >= 2，实际 ${result.streakDays}`);
  assert.ok(result.weeklyWatchSeconds > 0);
  assert.equal(result.daily.length, 7);
});

check('F-17: cloze 挖空与答案判定', () => {
  const built = cloze.buildCloze('The quick brown fox jumps over the lazy dog');
  assert.ok(built.blanks.length >= 1 && built.blanks.length <= 3);
  assert.ok(!built.blanks.includes('the'));
  assert.ok(built.segments.some((s) => s.blank));
  assert.equal(cloze.checkClozeAnswer('  Brown! ', 'brown'), true);
  assert.equal(cloze.checkClozeAnswer('browns', 'brown'), false);
  assert.equal(cloze.clozeAnswerStatus('', 'brown'), 'empty');
});

check('F-08: 播客筛选策略：长视频判断、继续收听与频道筛选', () => {
  assert.equal(podcast.isPodcastEpisode({ isShort: false, duration: 720 }), true);
  assert.equal(podcast.isPodcastEpisode({ isShort: true, duration: 3600 }), false);
  const history = [
    { videoId: 'a', duration: 3600, resumeAt: 600, savedAt: 1, lastWatchedAt: 2 },
    { videoId: 'b', duration: 3600, resumeAt: 3599, savedAt: 1, lastWatchedAt: 3 },
    { videoId: 'c', duration: 300, resumeAt: 100, savedAt: 1, lastWatchedAt: 4 },
  ];
  assert.deepEqual(podcast.continueListeningList(history).map((i) => i.videoId), ['a']);
  const options = podcast.podcastChannelOptions([
    { channelId: 'c1', channelTitle: 'One' },
    { channelId: 'c2', channelTitle: 'Two' },
    { channelId: 'c1', channelTitle: 'One' },
  ]);
  assert.equal(options.length, 2);
  assert.equal(podcast.filterPodcastByChannel([{ channelId: 'c1' }, { channelId: 'c2' }], 'c2').length, 1);
});

check('F-04: 缓存体积统计只归入已登记分类', () => {
  const entries = [
    ['kissmobile:captions:abc', '1234567890'],
    ['kissmobile:cues:x', '12'],
    ['kissmobile:history', 'ignored'],
    ['other:captions:a', 'ignored'],
  ];
  const result = cacheStats.summarizeCacheEntries(entries);
  const captions = result.find((c) => c.id === 'captions');
  assert.equal(captions.keys, 2);
  assert.equal(captions.bytes, 24);
  assert.equal(result.reduce((s, c) => s + c.keys, 0), 2);
  assert.equal(cacheStats.formatBytes(2048), '2.0 KB');
  assert.equal(cacheStats.estimateStorageBytes('abc'), 6);
});

console.log(`\nF-BATCH-1: ${count} checks passed`);