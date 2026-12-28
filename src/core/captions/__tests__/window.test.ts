import {
  MAX_WINDOW_CUES,
  WINDOW_AFTER_SECONDS,
  WINDOW_BEFORE_SECONDS,
  WINDOW_CUES_BEFORE_ANCHOR,
  computeWindowBounds,
} from '../window';

function makeCues(count: number, step = 1) {
  return Array.from({ length: count }, (_, index) => ({
    start: index * step,
    end: (index + 1) * step,
  }));
}

describe('window constants', () => {
  it('match the reference production values', () => {
    expect(MAX_WINDOW_CUES).toBe(128);
    expect(WINDOW_BEFORE_SECONDS).toBe(60);
    expect(WINDOW_AFTER_SECONDS).toBe(60);
    expect(WINDOW_CUES_BEFORE_ANCHOR).toBe(64);
  });
});

describe('computeWindowBounds', () => {
  it('returns null for an empty index', () => {
    expect(computeWindowBounds([], 0)).toBeNull();
  });

  it('keeps ±60s around the current time', () => {
    const cues = makeCues(300);
    const window = computeWindowBounds(cues, 100);
    expect(window).not.toBeNull();
    if (!window) return;
    expect(window.startIndex).toBe(40);
    expect(window.endIndex).toBe(160);
    expect(window.endIndex - window.startIndex + 1).toBe(121);
    expect(window.anchorIndex).toBe(100);
  });

  it('never exceeds 128 cues for dense captions', () => {
    const cues = makeCues(5000, 0.5);
    const window = computeWindowBounds(cues, 1000);
    expect(window).not.toBeNull();
    if (!window) return;
    expect(window.endIndex - window.startIndex + 1).toBe(MAX_WINDOW_CUES);
    expect(window.startIndex).toBeLessThanOrEqual(window.anchorIndex);
    expect(window.endIndex).toBeGreaterThanOrEqual(window.anchorIndex);
    expect(window.anchorIndex - window.startIndex).toBe(WINDOW_CUES_BEFORE_ANCHOR);
  });

  it('clamps near the start and end of the timeline', () => {
    const cues = makeCues(5000, 0.5);
    const start = computeWindowBounds(cues, 0);
    expect(start).not.toBeNull();
    if (!start) return;
    expect(start.startIndex).toBe(0);
    expect(start.endIndex - start.startIndex + 1).toBe(121);
    const end = computeWindowBounds(cues, 2499.9);
    expect(end).not.toBeNull();
    if (!end) return;
    expect(end.endIndex).toBe(4999);
    expect(end.endIndex - end.startIndex + 1).toBe(120);
  });

  it('includes a wide gap anchor even when the time range is empty', () => {
    const cues = [
      { start: 0, end: 1 },
      { start: 500, end: 501 },
      { start: 1000, end: 1001 },
    ];
    const window = computeWindowBounds(cues, 500);
    expect(window).not.toBeNull();
    if (!window) return;
    expect(window.anchorIndex).toBe(1);
    expect(window.startIndex).toBe(1);
    expect(window.endIndex).toBe(1);
  });

  it('keeps the first cue active before the timeline starts', () => {
    const cues = makeCues(10, 1);
    const window = computeWindowBounds(cues, -30);
    expect(window).not.toBeNull();
    if (!window) return;
    expect(window.anchorIndex).toBe(0);
    expect(window.startIndex).toBe(0);
    expect(window.endIndex).toBe(9);
  });

  it('accepts a sparse cue index (start only)', () => {
    const startOnly = makeCues(2000, 1).map((cue) => ({ start: cue.start }));
    const window = computeWindowBounds(startOnly, 1000);
    expect(window).not.toBeNull();
    if (!window) return;
    expect(window.startIndex).toBe(940);
    expect(window.endIndex).toBe(1060);
    expect(window.startIndex).toBeLessThanOrEqual(1000);
    expect(window.endIndex).toBeGreaterThanOrEqual(1000);
  });
});
