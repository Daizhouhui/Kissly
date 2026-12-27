import {
  formatBytes,
  formatDateTime,
  formatDuration,
  formatPercent,
  relativeFutureTime,
  relativeTime,
} from './format';

const t = (key: string, vars?: Record<string, string | number>) =>
  vars ? `${key}:${JSON.stringify(vars)}` : key;

describe('format helpers', () => {
  it('formats relative time', () => {
    const now = 1_800_000_000_000;
    expect(relativeTime(0, t, now)).toBe('');
    expect(relativeTime(now - 10_000, t, now)).toBe('common.justNow');
    expect(relativeTime(now - 5 * 60_000, t, now)).toBe('common.minutesAgo:{"count":5}');
    expect(relativeTime(now - 3 * 3_600_000, t, now)).toBe('common.hoursAgo:{"count":3}');
    expect(relativeTime(now - 2 * 86_400_000, t, now)).toBe('common.daysAgo:{"count":2}');
    expect(relativeTime(now - 60 * 86_400_000, t, now)).toBe('common.monthsAgo:{"count":2}');
    expect(relativeTime(now - 400 * 86_400_000, t, now)).toBe('common.yearsAgo:{"count":1}');
  });

  it('formats future relative time', () => {
    const now = 1_800_000_000_000;
    expect(relativeFutureTime(0, t, now)).toBe('');
    expect(relativeFutureTime(now + 10_000, t, now)).toBe('common.justNow');
    expect(relativeFutureTime(now + 5 * 60_000, t, now)).toBe('common.inMinutes:{"count":5}');
    expect(relativeFutureTime(now + 3 * 3_600_000, t, now)).toBe('common.inHours:{"count":3}');
    expect(relativeFutureTime(now + 2 * 86_400_000, t, now)).toBe('common.inDays:{"count":2}');
  });

  it('formats durations', () => {
    expect(formatDuration(undefined)).toBe('');
    expect(formatDuration(0)).toBe('');
    expect(formatDuration(65)).toBe('1:05');
    expect(formatDuration(3661)).toBe('1:01:01');
  });

  it('formats bytes', () => {
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(2048)).toBe('2.0 KB');
    expect(formatBytes(5 * 1024 * 1024)).toBe('5.00 MB');
    expect(formatBytes(-1)).toBe('0 B');
  });

  it('formats percent and date time', () => {
    expect(formatPercent(0.456)).toBe(46);
    expect(formatPercent(Number.NaN)).toBe(0);
    expect(formatPercent(2)).toBe(100);
    expect(typeof formatDateTime(1_700_000_000_000, 'en-US')).toBe('string');
  });
});
