import {
  computeLearningStats,
  createWordEntry,
  dayKeyOf,
  inContinueWatching,
  mergeHistoryEntry,
  parseStartAt,
  remainingSeconds,
  resumeAtOf,
  resumeTarget,
  watchedFraction,
  type HistoryItem,
} from '../index';

describe('learning/history', () => {
  const base: HistoryItem = {
    videoId: 'v1',
    title: 'Old title',
    author: 'Old author',
    savedAt: 1_000,
    lastWatchedAt: 1_000,
    progress: 0.5,
    resumeAt: 600,
    duration: 1_200,
  };

  it('keeps the furthest progress and follows explicit rewinds', () => {
    const peek = mergeHistoryEntry(base, { videoId: 'v1', progress: 0 }, 2_000);
    expect(peek.progress).toBe(0.5);
    expect(peek.resumeAt).toBe(600);
    expect(peek.savedAt).toBe(1_000);
    expect(peek.lastWatchedAt).toBe(2_000);

    const rewindToStart = mergeHistoryEntry(
      base,
      { videoId: 'v1', progress: 0, resumeAt: 0 },
      2_500,
    );
    expect(rewindToStart.progress).toBe(0.5);
    expect(rewindToStart.resumeAt).toBe(0);
    expect(resumeAtOf({ progress: 0.5, resumeAt: 0, duration: 1_200 })).toBe(0);

    const rewind = mergeHistoryEntry(base, { videoId: 'v1', progress: 0.1, resumeAt: 120 }, 3_000);
    expect(rewind.progress).toBe(0.5);
    expect(rewind.resumeAt).toBe(120);

    const forward = mergeHistoryEntry(base, { videoId: 'v1', progress: 0.8, resumeAt: 960 }, 4_000);
    expect(forward.progress).toBe(0.8);
    expect(forward.resumeAt).toBe(960);
  });

  it('clamps resumeAt to duration and fills defaults', () => {
    const created = mergeHistoryEntry(
      undefined,
      { videoId: 'v9', resumeAt: 500, duration: 100 },
      10,
    );
    expect(created.title).toBe('v9');
    expect(created.author).toBe('');
    expect(created.savedAt).toBe(10);
    expect(created.resumeAt).toBe(100);
    expect(created.progress).toBe(0);
  });

  it('computes card geometry from the resume point', () => {
    expect(remainingSeconds({ progress: 0.5, duration: undefined })).toBeNull();
    expect(watchedFraction({ progress: 0.5, duration: undefined })).toBe(0.5);
    expect(watchedFraction({ progress: 0.9, resumeAt: 120, duration: 1_200 })).toBe(0.1);
    expect(remainingSeconds({ progress: 0.9, resumeAt: 120, duration: 1_200 })).toBe(1_080);
    expect(inContinueWatching({ progress: 0.95, resumeAt: 120, duration: 1_200 })).toBe(true);
    expect(inContinueWatching({ progress: 1, resumeAt: 1_200, duration: 1_200 })).toBe(false);
    expect(inContinueWatching({ progress: 0, resumeAt: 0, duration: 1_200 })).toBe(false);
    expect(resumeTarget({ progress: 0.99, resumeAt: 1_198, duration: 1_200 })).toBe(0);
    expect(resumeTarget({ progress: 0.5, resumeAt: 600, duration: 1_200 })).toBe(600);
    expect(resumeAtOf({ progress: 0.5, duration: undefined })).toBe(0);
    expect(parseStartAt('120')).toBe(120);
    expect(parseStartAt('0')).toBe(0);
    expect(parseStartAt('abc')).toBe(0);
    expect(parseStartAt('-5')).toBe(0);
  });
});

describe('learning/stats', () => {
  it('computes streak, today and weekly counts', () => {
    const now = new Date(2026, 11, 19, 12, 0, 0).getTime();
    const day = 86_400_000;
    const wordToday = {
      ...createWordEntry({ word: 'a', meaning: '', videoId: 'v' }),
      createdAt: now - 1000,
      updatedAt: now - 1000,
    };
    const wordOld = {
      ...createWordEntry({ word: 'b', meaning: '', videoId: 'v' }),
      createdAt: now - day,
      updatedAt: now - day,
    };
    const history: HistoryItem[] = [
      {
        videoId: 'v1',
        title: 't',
        author: 'a',
        savedAt: now - 1_800_000,
        lastWatchedAt: now - 600_000,
        progress: 0.5,
        duration: 1_200,
      },
    ];
    const result = computeLearningStats({
      history,
      vocabulary: [wordToday, wordOld],
      sentenceFavorites: [
        {
          id: 's',
          videoId: 'v1',
          videoTitle: 't',
          videoAuthor: 'a',
          start: 0,
          end: 1,
          text: 'hi',
          savedAt: now - 10,
        },
      ],
      now,
    });
    expect(result.todayWords).toBe(1);
    expect(result.todaySentences).toBe(1);
    expect(result.weeklyWords).toBe(2);
    expect(result.streakDays).toBeGreaterThanOrEqual(2);
    expect(result.weeklyWatchSeconds).toBeGreaterThan(0);
    expect(result.daily.length).toBe(7);
    expect(result.daily.every((entry) => entry.label.length > 0)).toBe(true);
    expect(result.daily[6].dayKey).toBe(dayKeyOf(now));
    expect(result.totalWords).toBe(2);
    expect(result.totalSentences).toBe(1);
  });

  it('keeps the streak through yesterday when today has no activity', () => {
    const now = new Date(2026, 11, 19, 12, 0, 0).getTime();
    const day = 86_400_000;
    const yesterday = {
      ...createWordEntry({ word: 'a', meaning: '', videoId: 'v' }),
      createdAt: now - day,
      updatedAt: now - day,
    };
    const result = computeLearningStats({
      history: [],
      vocabulary: [yesterday],
      sentenceFavorites: [],
      now,
    });
    expect(result.streakDays).toBe(1);
    expect(result.todayWords).toBe(0);
  });
});
