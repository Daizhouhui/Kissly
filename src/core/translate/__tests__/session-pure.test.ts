import { createManualClock } from '../../foundation';
import {
  collectPendingCueIndices,
  planBackgroundTask,
  planForegroundTasks,
  shouldStartAutoFill,
  translationCoverage,
} from '../session/batching';
import { findCueIndexAt } from '../session/cueIndex';
import { createQuickSwitchController } from '../session/quickSwitch';
import { batchIndexAtAnchor, cueBatchRanges, pickNextCueBatch } from '../session/schedule';
import {
  computeWindow,
  extendWindow,
  isAnchorOutsideWindow,
  isSeekJump,
  needsWindowRefill,
  videoEndSeconds,
} from '../session/window';
import { makeCues } from './helpers';

describe('translation window', () => {
  it('opens a 0-120s window capped at 40 cues', () => {
    const cues = makeCues(3000);
    const window = computeWindow(cues, 0, 3000);
    expect(window).not.toBeNull();
    expect(window?.startTime).toBe(0);
    expect(window?.endTime).toBe(120);
    expect(window?.startIndex).toBe(0);
    expect((window?.endIndex ?? 0) - (window?.startIndex ?? 0) + 1).toBeLessThanOrEqual(40);
  });

  it('shifts the window with the anchor and keeps the current cue', () => {
    const cues = makeCues(3000);
    const window = computeWindow(cues, 60, 3000);
    expect(window?.startTime).toBe(45);
    expect(window?.endTime).toBe(180);
    expect(window?.startIndex).toBeLessThanOrEqual(60);
    expect(window?.endIndex).toBeGreaterThanOrEqual(60);
  });

  it('never passes the video duration near the end', () => {
    const cues = makeCues(3000);
    const window = computeWindow(cues, 2990, 3000);
    expect(window?.endTime).toBe(3000);
    expect(window?.endIndex).toBe(2999);
    expect(window?.startIndex).toBeLessThanOrEqual(2990);
  });

  it('truncates dense captions to 40 cues around the anchor', () => {
    const cues = makeCues(200, { step: 0.5 });
    const window = computeWindow(cues, 50, 100);
    expect((window?.endIndex ?? 0) - (window?.startIndex ?? 0) + 1).toBe(40);
    expect(window?.startIndex).toBeLessThanOrEqual(100);
    expect(window?.endIndex).toBeGreaterThanOrEqual(100);
  });

  it('takes the whole list for a short video and handles empty input', () => {
    const cues = makeCues(20);
    const window = computeWindow(cues, 5, 20);
    expect(window?.startIndex).toBe(0);
    expect(window?.endIndex).toBe(19);
    expect(computeWindow([], 0, 10)).toBeNull();
  });

  it('detects seeks with a 10s tolerance and near-window moves separately', () => {
    const cues = makeCues(3000);
    const window = computeWindow(cues, 60, 3000);
    if (!window) throw new Error('window missing');
    expect(isSeekJump(window, 185)).toBe(false);
    expect(isSeekJump(window, 195)).toBe(true);
    expect(isSeekJump(window, 40)).toBe(false);
    expect(isSeekJump(window, 20)).toBe(true);
    expect(isAnchorOutsideWindow(window, 50)).toBe(false);
    expect(isAnchorOutsideWindow(window, 190)).toBe(true);
  });

  it('refills the tail when under 30s of look-ahead remains', () => {
    const cues = makeCues(3000);
    const window = computeWindow(cues, 0, 3000);
    if (!window) throw new Error('window missing');
    expect(needsWindowRefill(window, 60, 3000)).toBe(false);
    expect(needsWindowRefill(window, 100, 3000)).toBe(true);
    const tail = computeWindow(cues, 2990, 3000);
    if (!tail) throw new Error('tail missing');
    expect(needsWindowRefill(tail, 2999, 3000)).toBe(false);
  });

  it('extends the tail while under the cap and rebuilds past it', () => {
    const sparse = makeCues(300, { step: 10 });
    const window = computeWindow(sparse, 0, 3000);
    if (!window) throw new Error('window missing');
    const extended = extendWindow(window, sparse, 100, 3000);
    expect(extended.startIndex).toBe(window.startIndex);
    expect(extended.endTime).toBe(220);
    expect(extended.endIndex).toBeGreaterThan(window.endIndex);
    expect(extendWindow(extended, sparse, 100, 3000)).toBe(extended);

    const dense = makeCues(3000);
    const denseWindow = computeWindow(dense, 0, 3000);
    if (!denseWindow) throw new Error('dense window missing');
    const rebuilt = extendWindow(denseWindow, dense, 100, 3000);
    expect(rebuilt.endIndex - rebuilt.startIndex + 1).toBeLessThanOrEqual(40);
    expect(rebuilt.startIndex).toBeLessThanOrEqual(100);
    expect(rebuilt.endIndex).toBeGreaterThanOrEqual(100);
    expect(rebuilt.startIndex).toBeGreaterThan(denseWindow.startIndex);
  });

  it('falls back to the last cue end when duration is missing', () => {
    const cues = makeCues(20, { step: 2 });
    expect(videoEndSeconds(cues, undefined)).toBe(40);
    const window = computeWindow(cues, 39, undefined);
    expect(window?.endTime).toBeLessThanOrEqual(40);
  });

  it('finds the cue at a playback time with tolerance', () => {
    const cues = makeCues(10);
    expect(findCueIndexAt(cues, 0)).toBe(0);
    expect(findCueIndexAt(cues, 3.5)).toBe(3);
    expect(findCueIndexAt(cues, 3.8, 0.12)).toBe(3);
    expect(findCueIndexAt(cues, 3.9, 0.12)).toBe(4);
    expect(findCueIndexAt(cues, -1)).toBe(-1);
    expect(findCueIndexAt([], 1)).toBe(-1);
    expect(findCueIndexAt(cues, Number.NaN)).toBe(-1);
  });
});

describe('translation batching', () => {
  it('collects pending cues skipping empty lines, translations and exclusions', () => {
    const cues = makeCues(10, { text: (index) => (index === 4 ? '   ' : `line${index}`) });
    const translations = cues.map((_, index) => (index < 3 ? `译${index}` : ''));
    expect(collectPendingCueIndices(cues, translations, new Set([7]))).toEqual([3, 5, 6, 8, 9]);
    expect(collectPendingCueIndices(makeCues(30), [], new Set(), 10, 19)).toEqual(
      Array.from({ length: 10 }, (_, index) => index + 10),
    );
  });

  it('orders foreground tasks: anchor, one batch back, forward, then earlier', () => {
    const pending = Array.from({ length: 40 }, (_, index) => index + 100);
    const tasks = planForegroundTasks(pending, 110, 6);
    expect(tasks[0].indices).toEqual([110, 111, 112, 113, 114, 115]);
    expect(tasks[1].indices).toEqual([104, 105, 106, 107, 108, 109]);
    expect(tasks[2].indices).toEqual([116, 117, 118, 119, 120, 121]);
    expect(tasks.at(-1)?.indices).toEqual([100, 101, 102, 103]);
    expect(planForegroundTasks([], 0, 6)).toEqual([]);
  });

  it('starts from the nearest line back when the anchor is past every pending line', () => {
    const pending = Array.from({ length: 10 }, (_, index) => index + 100);
    const tasks = planForegroundTasks(pending, 200, 6);
    expect(tasks[0].indices).toEqual([104, 105, 106, 107, 108, 109]);
    expect(tasks[1].indices).toEqual([100, 101, 102, 103]);
  });

  it('plans background tasks from the first missing line', () => {
    const pending = Array.from({ length: 40 }, (_, index) => index);
    const task = planBackgroundTask(pending, 18);
    expect(task?.indices).toHaveLength(18);
    expect(task?.indices[0]).toBe(0);
    expect(planBackgroundTask([], 18)).toBeNull();
  });

  it('computes coverage ignoring empty caption lines', () => {
    const cues = makeCues(10, { text: (index) => (index < 2 ? '' : `line${index}`) });
    const translations = cues.map((_, index) => (index < 4 ? '译' : ''));
    expect(translationCoverage(cues, translations)).toEqual({
      total: 8,
      translated: 2,
      coverage: 0.25,
    });
    expect(translationCoverage([], [])).toEqual({ total: 0, translated: 0, coverage: 1 });
  });

  it('triggers auto-fill exactly at 90% in a stable foreground', () => {
    const base = {
      coverage: 0.89,
      foregroundPending: false,
      foreground: true,
      ad: false,
      seeking: false,
      backgroundInFlight: 0,
    };
    expect(shouldStartAutoFill(base)).toBe(false);
    expect(shouldStartAutoFill({ ...base, coverage: 0.9 })).toBe(true);
    expect(shouldStartAutoFill({ ...base, coverage: 0.9, foregroundPending: true })).toBe(false);
    expect(shouldStartAutoFill({ ...base, coverage: 0.9, foreground: false })).toBe(false);
    expect(shouldStartAutoFill({ ...base, coverage: 0.9, ad: true })).toBe(false);
    expect(shouldStartAutoFill({ ...base, coverage: 0.9, seeking: true })).toBe(false);
    expect(shouldStartAutoFill({ ...base, coverage: 0.9, backgroundInFlight: 1 })).toBe(false);
  });
});

describe('translation cue schedule', () => {
  const ranges = cueBatchRanges(25, 12);

  it('splits ranges with the remainder in the last batch', () => {
    expect(ranges).toEqual([
      { start: 0, end: 12 },
      { start: 12, end: 24 },
      { start: 24, end: 25 },
    ]);
    expect(cueBatchRanges(0, 12)).toEqual([]);
  });

  it('resolves anchors to their containing batch', () => {
    expect(batchIndexAtAnchor(ranges, -1)).toBe(0);
    expect(batchIndexAtAnchor(ranges, Number.NaN)).toBe(0);
    expect(batchIndexAtAnchor(ranges, 0)).toBe(0);
    expect(batchIndexAtAnchor(ranges, 11)).toBe(0);
    expect(batchIndexAtAnchor(ranges, 12)).toBe(1);
    expect(batchIndexAtAnchor(ranges, 23)).toBe(1);
    expect(batchIndexAtAnchor(ranges, 24)).toBe(2);
    expect(batchIndexAtAnchor(ranges, 9999)).toBe(2);
    expect(batchIndexAtAnchor([], 0)).toBe(-1);
  });

  it('sweeps forward before filling earlier gaps and reprioritizes on anchor change', () => {
    const pending = new Set([0, 1, 2]);
    expect(pickNextCueBatch(ranges, 13, (index) => pending.has(index))).toBe(1);
    pending.delete(1);
    expect(pickNextCueBatch(ranges, 13, (index) => pending.has(index))).toBe(2);
    pending.delete(2);
    expect(pickNextCueBatch(ranges, 13, (index) => pending.has(index))).toBe(0);
    expect(pickNextCueBatch(ranges, 0, () => false)).toBe(-1);
    expect(pickNextCueBatch([], 0, () => true)).toBe(-1);
  });
});

describe('quick-switch controller', () => {
  it('switches to fallback on timeout and rechecks after the recheck window', () => {
    const clock = createManualClock(1000);
    const controller = createQuickSwitchController(
      {
        primaryProvider: 'google',
        fallbackProvider: 'system',
        googleWaitMs: 500,
        recheckMs: 60000,
      },
      clock,
    );
    expect(controller.primaryProvider).toBe('google');
    expect(controller.fallbackProvider).toBe('system');
    expect(controller.googleWaitMs).toBe(500);
    expect(controller.recheckMs).toBe(60000);
    expect(controller.shouldTryPrimary(1000)).toBe(true);
    controller.onPrimaryTimeout(1000);
    expect(controller.shouldTryPrimary(1000)).toBe(false);
    expect(controller.shouldTryPrimary(60999)).toBe(false);
    expect(controller.shouldTryPrimary(61000)).toBe(true);
    expect(controller.snapshot(1500)).toMatchObject({
      mode: 'fallback',
      switchedAt: 1000,
      lastPrimaryFailureKind: 'timeout',
      nextPrimaryAttemptAt: 61000,
      notice: { from: 'google', to: 'system', reason: 'timeout', at: 1000 },
    });
    expect(controller.consumeNotice(1500)).toEqual({
      from: 'google',
      to: 'system',
      reason: 'timeout',
      at: 1000,
    });
    expect(controller.consumeNotice(1500)).toBeNull();
  });

  it('switches back to primary on success and clears the notice', () => {
    const clock = createManualClock(1000);
    const controller = createQuickSwitchController({}, clock);
    controller.onPrimaryTimeout(1000);
    controller.onPrimarySuccess(2000);
    expect(controller.snapshot(2000)).toMatchObject({
      mode: 'primary',
      switchedAt: null,
      notice: null,
      lastPrimaryFailureKind: null,
      nextPrimaryAttemptAt: 0,
    });
    expect(controller.shouldTryPrimary(2000)).toBe(true);
  });

  it('distinguishes network failures from other failures and expires notices', () => {
    const clock = createManualClock(1000);
    const controller = createQuickSwitchController({}, clock);
    controller.onPrimaryFailure(1000, 'network');
    expect(controller.snapshot(1000).lastPrimaryFailureKind).toBe('network');
    expect(controller.consumeNotice(30000)).toBeNull();
    controller.onPrimaryFailure(40000, 'auth');
    expect(controller.snapshot(40000).lastPrimaryFailureKind).toBe('failed');
    expect(controller.consumeNotice(40000)?.reason).toBe('failed');
    controller.reset();
    expect(controller.snapshot(40000).mode).toBe('primary');
    expect(controller.consumeNotice(40000)).toBeNull();
  });
});
