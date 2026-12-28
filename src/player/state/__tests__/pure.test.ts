import { createManualClock, createMemoryKeyValueStore } from '../../../core/foundation';
import { DEFAULT_SETTINGS } from '../../../core/settings';
import { pickPreferredAudioTrack } from '../audio';
import {
  createBufferStore,
  createPlaybackClock,
  extrapolateKaraokeTime,
  hasWordTiming,
} from '../clock';
import {
  isFullscreenLayoutActive,
  isLandscapeWindow,
  shouldFinishFullscreenExit,
} from '../fullscreen';
import {
  DOUBLE_WINDOW_MS,
  LONG_PRESS_MS,
  clampSeekTarget,
  decideGestures,
  decidePlayerTap,
  rateHoldRestore,
  sideFromX,
} from '../gestures';
import {
  createProgressPersister,
  durationChangedSignificantly,
  shouldPersistProgress,
  shouldRecordProgress,
} from '../history';
import {
  precisionNextCueIndex,
  precisionPassAfterBoundary,
  precisionPlaybackRange,
  precisionRangeForCue,
  precisionRevealState,
} from '../precision';
import {
  autoQualityRange,
  availableQualityOptions,
  loadQualityPref,
  nextStableQuality,
  normalizeAvailableLevels,
  pickHighestQuality,
  pickQualityTarget,
  prefFromYouTubeLevel,
  qualityHeight,
  qualityLabelForActual,
  qualityLabelForPref,
  saveQualityPref,
} from '../quality';
import {
  createTranscriptLayout,
  ensureTranscriptLayout,
  pageScrollTarget,
  resetTranscriptLayout,
  setTranscriptRowHeight,
  shouldPageJump,
  transcriptContentHeight,
  transcriptItemLayout,
  updateTranscriptFallback,
} from '../scroll';
import {
  selectActiveCueIndex,
  selectActiveSheet,
  selectAnySheetOpen,
  selectCaptionBadgeKey,
  selectCaptionIssueKey,
  selectControlsHidden,
  selectErrorKind,
  selectIsBuffering,
  selectIsEnded,
  selectIsFullscreenLayout,
  selectIsLandscape,
  selectPrecisionRevealed,
  selectProblemMessageKey,
  selectProblemTitleKey,
  selectQualityLabel,
  selectSeekDisplayTime,
  selectShowBufferingSpinner,
  selectShowControls,
  selectShowTranslation,
  selectSleepRemainingMs,
} from '../selectors';
import { createPlayerSettingsStore } from '../settings';
import {
  SLEEP_TIMER_PRESETS,
  formatSleepRemaining,
  shouldPauseForEndOfVideo,
  sleepDeadline,
  sleepPresetLabelKey,
  sleepTimerDurationMs,
  sleepTimerRemainingMs,
} from '../sleep';
import { createInitialState } from '../reducer';
import { createVocabularyStore } from '../vocabulary';

function baseState(overrides: Partial<ReturnType<typeof createInitialState>> = {}) {
  return {
    ...createInitialState({
      videoId: 'vid',
      title: 'Title',
      author: 'Author',
      startAt: 0,
      settings: DEFAULT_SETTINGS,
      qualityPref: 'auto',
      window: { width: 400, height: 800 },
    }),
    ...overrides,
  };
}

describe('quality helpers', () => {
  it('maps levels to heights and labels', () => {
    expect(qualityHeight('highres')).toBe(4320);
    expect(qualityHeight('hd1080')).toBe(1080);
    expect(qualityHeight('nope')).toBe(0);
    expect(prefFromYouTubeLevel('HD1080')).toBe('hd1080');
    expect(prefFromYouTubeLevel('auto')).toBeNull();
    expect(prefFromYouTubeLevel('default')).toBeNull();
    expect(prefFromYouTubeLevel('8k')).toBeNull();
    expect(qualityLabelForPref('hd720')).toBeTruthy();
    expect(qualityLabelForActual('hd1080')).toBeTruthy();
    expect(qualityLabelForActual('')).toBeTruthy();
  });

  it('normalizes available levels and builds options', () => {
    expect(normalizeAvailableLevels(['HD1080', 'hd1080', 'auto', 'medium', 'default'])).toEqual([
      'hd1080',
      'medium',
    ]);
    expect(normalizeAvailableLevels('nope')).toEqual([]);
    const options = availableQualityOptions(['hd1080', 'hd720', 'medium', 'tiny']);
    expect(options.map((option) => option.value)).toEqual(['hd1080', 'hd720', 'medium']);
  });

  it('picks the highest and the closest quality target', () => {
    expect(pickHighestQuality(['hd720', 'hd1080', 'medium'])).toBe('hd1080');
    expect(pickHighestQuality(['unknown'])).toBe('');
    expect(pickQualityTarget('hd1080', ['hd1080', 'hd720'])).toBe('hd1080');
    expect(pickQualityTarget('hd1080', ['hd720', 'medium'])).toBe('hd720');
    expect(pickQualityTarget('hd720', ['hd1080'])).toBe('hd1080');
    expect(pickQualityTarget('highres', ['hd720', 'hd1080'])).toBe('hd1080');
    expect(pickQualityTarget('auto', ['hd1080'])).toBe('');
    expect(pickQualityTarget('hd1080', [])).toBe('');
  });

  it('computes the auto quality range from bandwidth', () => {
    expect(autoQualityRange(['hd1080', 'hd720', 'medium'], 0, 'v')).toEqual({
      minLevel: 'hd720',
      maxLevel: 'hd1080',
      key: 'v|hd720|hd1080',
    });
    expect(autoQualityRange(['hd1080', 'hd720', 'medium'], 500000, 'v')?.minLevel).toBe('medium');
    expect(autoQualityRange([], 0)).toBeNull();
  });

  it('debounces the displayed quality until it stays stable', () => {
    const first = nextStableQuality('hd720', { value: '', since: 0 }, 'hd1080', 1000, 1200);
    expect(first.commit).toBeNull();
    expect(first.state).toEqual({ value: 'hd1080', since: 1000 });
    const early = nextStableQuality('hd720', first.state, 'hd1080', 1500, 1200);
    expect(early.commit).toBeNull();
    const late = nextStableQuality('hd720', first.state, 'hd1080', 2500, 1200);
    expect(late.commit).toBe('hd1080');
    expect(late.state).toEqual({ value: '', since: 0 });
    const same = nextStableQuality('hd720', { value: '', since: 0 }, 'hd720', 1000, 1200);
    expect(same.commit).toBeNull();
  });

  it('persists the quality preference in the legacy KV key', async () => {
    const kv = createMemoryKeyValueStore();
    expect(await loadQualityPref(kv)).toBe('auto');
    expect(await saveQualityPref(kv, 'hd1080')).toBe(true);
    expect(await loadQualityPref(kv)).toBe('hd1080');
    expect(await saveQualityPref(kv, 'bogus' as never)).toBe(false);
    await kv.set('playerQualityPref', 'bogus');
    expect(await loadQualityPref(kv)).toBe('auto');
  });
});

describe('fullscreen helpers', () => {
  it('detects landscape windows', () => {
    expect(isLandscapeWindow(800, 400)).toBe(true);
    expect(isLandscapeWindow(400, 800)).toBe(false);
  });

  it('keeps the fullscreen layer active while entering and exiting', () => {
    expect(
      isFullscreenLayoutActive({
        fullscreen: false,
        exiting: false,
        windowWidth: 400,
        windowHeight: 800,
      }),
    ).toBe(false);
    expect(
      isFullscreenLayoutActive({
        fullscreen: true,
        exiting: false,
        windowWidth: 400,
        windowHeight: 800,
      }),
    ).toBe(true);
    expect(
      isFullscreenLayoutActive({
        fullscreen: true,
        exiting: true,
        windowWidth: 400,
        windowHeight: 800,
      }),
    ).toBe(false);
    expect(
      isFullscreenLayoutActive({
        fullscreen: true,
        exiting: true,
        windowWidth: 800,
        windowHeight: 400,
      }),
    ).toBe(true);
    expect(
      shouldFinishFullscreenExit({
        fullscreen: true,
        exiting: true,
        windowWidth: 400,
        windowHeight: 800,
      }),
    ).toBe(true);
    expect(
      shouldFinishFullscreenExit({
        fullscreen: true,
        exiting: false,
        windowWidth: 400,
        windowHeight: 800,
      }),
    ).toBe(false);
  });
});

describe('sleep timer helpers', () => {
  it('computes deadlines and remaining time', () => {
    expect(SLEEP_TIMER_PRESETS).toEqual([5, 10, 15, 30, 'end-of-video']);
    expect(sleepTimerDurationMs(5)).toBe(300000);
    expect(sleepTimerDurationMs('end-of-video')).toBeNull();
    expect(sleepDeadline(10, 1000)).toBe(601000);
    expect(sleepDeadline('end-of-video', 1000)).toBeNull();
    expect(sleepTimerRemainingMs(5000, 2000)).toBe(3000);
    expect(sleepTimerRemainingMs(null, 2000)).toBe(0);
    expect(shouldPauseForEndOfVideo('end-of-video', true)).toBe(true);
    expect(shouldPauseForEndOfVideo('end-of-video', false)).toBe(false);
    expect(shouldPauseForEndOfVideo(5, true)).toBe(false);
    expect(formatSleepRemaining(61000)).toBe('1:01');
    expect(sleepPresetLabelKey(5)).toBe('more.sleepPreset5');
    expect(sleepPresetLabelKey('end-of-video')).toBe('more.sleepPresetEnd');
  });
});

describe('gesture helpers', () => {
  it('maps touch x to sides', () => {
    expect(sideFromX(10, 300)).toBe('left');
    expect(sideFromX(150, 300)).toBe('center');
    expect(sideFromX(290, 300)).toBe('right');
    expect(sideFromX(Number.NaN, 300)).toBe('center');
  });

  it('decides taps with the legacy double-tap window', () => {
    expect(
      decidePlayerTap({
        gestureEnabled: false,
        side: 'left',
        lastAt: 0,
        lastSide: 'left',
        now: 100,
      }),
    ).toBe('tapNow');
    expect(
      decidePlayerTap({
        gestureEnabled: true,
        side: 'center',
        lastAt: 0,
        lastSide: 'left',
        now: 100,
      }),
    ).toBe('tapNow');
    expect(
      decidePlayerTap({
        gestureEnabled: true,
        side: 'left',
        lastAt: 0,
        lastSide: 'center',
        now: 100,
      }),
    ).toBe('tapLater');
    expect(
      decidePlayerTap({
        gestureEnabled: true,
        side: 'left',
        lastAt: 100,
        lastSide: 'left',
        now: 100 + DOUBLE_WINDOW_MS - 1,
      }),
    ).toBe('doubleSeek');
  });

  it('decides completed gestures', () => {
    const base = {
      gesturesEnabled: true,
      side: 'left' as const,
      lastTapAt: 0,
      lastTapSide: 'center' as const,
      now: 1000,
      movedDy: 0,
      holdMs: 100,
      playing: true,
      adPlaying: false,
      controlsOpen: false,
    };
    expect(decideGestures({ ...base, adPlaying: true })).toBe('none');
    expect(decideGestures({ ...base, movedDy: 40 })).toBe('none');
    expect(decideGestures({ ...base, holdMs: LONG_PRESS_MS })).toBe('rateHoldStart');
    expect(decideGestures({ ...base, holdMs: LONG_PRESS_MS, playing: false })).toBe('none');
    expect(decideGestures({ ...base, gesturesEnabled: false, side: 'center' })).toBe('togglePlay');
    expect(decideGestures({ ...base, gesturesEnabled: false, side: 'left' })).toBe(
      'toggleControls',
    );
    expect(decideGestures({ ...base, side: 'center' })).toBe('togglePlay');
    expect(decideGestures({ ...base, side: 'right', lastTapAt: 900, lastTapSide: 'right' })).toBe(
      'seekForward10',
    );
    expect(decideGestures({ ...base, side: 'left', lastTapAt: 900, lastTapSide: 'left' })).toBe(
      'seekBackward10',
    );
    expect(decideGestures({ ...base, side: 'left', lastTapAt: 100, lastTapSide: 'left' })).toBe(
      'toggleControls',
    );
  });

  it('clamps seek targets and restores rates', () => {
    expect(clampSeekTarget(50, 100)).toBe(50);
    expect(clampSeekTarget(-5, 100)).toBe(0);
    expect(clampSeekTarget(150, 100)).toBe(100);
    expect(clampSeekTarget(10, 0)).toBeNull();
    expect(clampSeekTarget(Number.NaN, 100)).toBeNull();
    expect(rateHoldRestore(1.5)).toBe(1.5);
    expect(rateHoldRestore(0)).toBe(1);
  });
});

describe('precision helpers', () => {
  const cues = [
    { start: 1, end: 2 },
    { start: 2.5, end: 4, speechStart: 2.6, speechEnd: 3.8 },
  ];

  it('computes padded playback ranges', () => {
    expect(precisionRangeForCue(cues[0], cues[1])).toEqual({ start: 0.85, end: 2.3 });
    expect(precisionRangeForCue(cues[1], undefined, 3.9)).toEqual({ start: 2.45, end: 3.9 });
    expect(precisionRangeForCue(null)).toBeNull();
    expect(precisionPlaybackRange(cues, 0)).toEqual({ start: 0.85, end: 2.3 });
    expect(precisionPlaybackRange(cues, 5)).toBeNull();
  });

  it('decides reveal state and pass transitions', () => {
    expect(precisionRevealState('always', 'always')).toEqual({
      revealed: true,
      translationVisible: true,
    });
    expect(precisionRevealState('after', 'together')).toEqual({
      revealed: false,
      translationVisible: false,
    });
    expect(precisionRevealState('tap', 'tap')).toEqual({
      revealed: false,
      translationVisible: false,
    });
    expect(precisionNextCueIndex(0, 3)).toBe(1);
    expect(precisionNextCueIndex(2, 3)).toBeNull();
    expect(precisionNextCueIndex(-1, 3)).toBe(0);
    expect(precisionPassAfterBoundary(1, 3)).toEqual({ nextPass: 2, repeat: true });
    expect(precisionPassAfterBoundary(3, 3)).toEqual({ nextPass: 1, repeat: false });
  });
});

describe('history helpers', () => {
  it('detects significant duration changes', () => {
    expect(durationChangedSignificantly(100, 130)).toBe(true);
    expect(durationChangedSignificantly(100, 110)).toBe(false);
    expect(durationChangedSignificantly(0, 110)).toBe(false);
    expect(durationChangedSignificantly(100, Number.NaN)).toBe(false);
  });

  it('gates progress persistence', () => {
    expect(
      shouldPersistProgress({
        lastPersistedAt: 0,
        lastPersistedSec: 0,
        now: 1000,
        timeSec: 0.2,
        force: true,
      }),
    ).toBe(true);
    expect(
      shouldPersistProgress({
        lastPersistedAt: 0,
        lastPersistedSec: 0,
        now: 1000,
        timeSec: 0.2,
        force: false,
      }),
    ).toBe(false);
    expect(
      shouldPersistProgress({
        lastPersistedAt: 0,
        lastPersistedSec: 0,
        now: 5000,
        timeSec: 0.2,
        force: false,
      }),
    ).toBe(false);
    expect(
      shouldPersistProgress({
        lastPersistedAt: 0,
        lastPersistedSec: 0,
        now: 5000,
        timeSec: 0.6,
        force: false,
      }),
    ).toBe(true);
    expect(
      shouldPersistProgress({
        lastPersistedAt: 0,
        lastPersistedSec: 0,
        now: 5000,
        timeSec: Number.NaN,
        force: false,
      }),
    ).toBe(false);
    expect(shouldRecordProgress(0.5, false)).toBe(false);
    expect(shouldRecordProgress(1, false)).toBe(true);
    expect(shouldRecordProgress(0.5, true)).toBe(true);
  });

  it('persists on the 5s cadence, pause and flush', () => {
    const clock = createManualClock(0);
    const writes: Array<{ resumeAt?: number; progress?: number }> = [];
    const persister = createProgressPersister({
      clock,
      writer: { record: (patch) => writes.push(patch) },
      videoId: 'v',
      title: 'T',
      author: 'A',
    });
    expect(
      persister.record({
        patch: { videoId: 'v', resumeAt: 0.5, duration: 100 },
        force: false,
        playing: true,
        ended: false,
      }),
    ).toBe(false);
    expect(persister.hasReachedPlayback()).toBe(false);
    clock.advance(5000);
    expect(
      persister.record({
        patch: { videoId: 'v', resumeAt: 2, duration: 100 },
        force: false,
        playing: true,
        ended: false,
      }),
    ).toBe(true);
    expect(writes.length).toBe(1);
    expect(writes[0].resumeAt).toBe(2);
    clock.advance(1000);
    expect(
      persister.record({
        patch: { videoId: 'v', resumeAt: 2.2, duration: 100 },
        force: false,
        playing: true,
        ended: false,
      }),
    ).toBe(false);
    expect(
      persister.record({
        patch: { videoId: 'v', resumeAt: 2.2, duration: 100 },
        force: false,
        playing: false,
        ended: false,
      }),
    ).toBe(true);
    expect(writes.length).toBe(2);
    clock.advance(1000);
    expect(persister.flush()).toBe(true);
    expect(writes.length).toBe(3);
    expect(persister.lastPersistedSec()).toBe(2.2);
    persister.reset();
    expect(
      persister.record({
        patch: { videoId: 'v', resumeAt: 5, duration: 100 },
        force: true,
        playing: true,
        ended: false,
      }),
    ).toBe(false);
  });

  it('skips frames where duration jumps by more than 20%', () => {
    const clock = createManualClock(0);
    const writes: unknown[] = [];
    const persister = createProgressPersister({
      clock,
      writer: { record: (patch) => writes.push(patch) },
      videoId: 'v',
      title: 'T',
      author: 'A',
    });
    expect(
      persister.record({
        patch: { videoId: 'v', resumeAt: 5, duration: 100 },
        force: true,
        playing: true,
        ended: false,
      }),
    ).toBe(true);
    expect(
      persister.record({
        patch: { videoId: 'v', resumeAt: 6, duration: 140 },
        force: true,
        playing: true,
        ended: false,
      }),
    ).toBe(false);
    expect(writes.length).toBe(1);
  });
});

describe('transcript layout helpers', () => {
  it('tracks offsets, measured heights and fallback', () => {
    const layout = createTranscriptLayout(140);
    ensureTranscriptLayout(layout, 3);
    expect(transcriptItemLayout(layout, 0).offset).toBe(0);
    expect(transcriptItemLayout(layout, 1).offset).toBe(140);
    expect(setTranscriptRowHeight(layout, 0, 200)).toBe(true);
    expect(setTranscriptRowHeight(layout, 0, 200)).toBe(false);
    expect(setTranscriptRowHeight(layout, 9, 200)).toBe(false);
    expect(setTranscriptRowHeight(layout, 1, Number.NaN)).toBe(false);
    expect(transcriptItemLayout(layout, 1).offset).toBe(200);
    expect(transcriptContentHeight(layout)).toBe(200 + 140 + 140);
    expect(updateTranscriptFallback(layout, 300, 2)).toBe(true);
    expect(layout.fallback).toBe(150);
    expect(updateTranscriptFallback(layout, 300, 2)).toBe(false);
    expect(updateTranscriptFallback(layout, 0, 0)).toBe(false);
    resetTranscriptLayout(layout);
    expect(layout.total).toBe(0);
    expect(transcriptContentHeight(layout)).toBe(0);
  });

  it('decides page jumps', () => {
    expect(shouldPageJump(100, 200, 0, 300)).toBe(false);
    expect(shouldPageJump(100, 290, 0, 300)).toBe(true);
    expect(shouldPageJump(100, 200, 0, 0)).toBe(false);
    expect(pageScrollTarget(100)).toBe(76);
    expect(pageScrollTarget(10)).toBe(0);
  });
});

describe('clock helpers', () => {
  it('notifies only on real clock changes', () => {
    const clock = createPlaybackClock(0);
    let calls = 0;
    const unsubscribe = clock.subscribe(() => {
      calls += 1;
    });
    clock.set(0.0001);
    expect(calls).toBe(0);
    clock.set(1);
    expect(calls).toBe(1);
    clock.set(Number.NaN);
    expect(clock.get()).toBe(1);
    unsubscribe();
    clock.set(2);
    expect(calls).toBe(1);
  });

  it('stores buffer ranges and resets', () => {
    const buffer = createBufferStore();
    let calls = 0;
    buffer.subscribe(() => {
      calls += 1;
    });
    buffer.set({ duration: 100, bufferedStart: 0, bufferedEnd: 30 });
    expect(buffer.get()).toEqual({ duration: 100, bufferedStart: 0, bufferedEnd: 30 });
    expect(calls).toBe(1);
    buffer.set({ bufferedEnd: 30 });
    expect(calls).toBe(1);
    buffer.reset();
    expect(buffer.get()).toEqual({ duration: 0, bufferedStart: 0, bufferedEnd: 0 });
    expect(calls).toBe(2);
  });

  it('extrapolates karaoke time with a 1.5s cap', () => {
    expect(
      extrapolateKaraokeTime({ baseSec: 10, lastReportAt: 0, now: 500, rate: 1, durationSec: 100 }),
    ).toBe(10.5);
    expect(
      extrapolateKaraokeTime({
        baseSec: 10,
        lastReportAt: 0,
        now: 5000,
        rate: 1,
        durationSec: 100,
      }),
    ).toBe(11.5);
    expect(
      extrapolateKaraokeTime({
        baseSec: 99.5,
        lastReportAt: 0,
        now: 5000,
        rate: 1,
        durationSec: 100,
      }),
    ).toBe(100);
    expect(hasWordTiming([{ start: 0, end: 1 }])).toBe(true);
    expect(hasWordTiming([{}])).toBe(false);
  });
});

describe('audio track selection', () => {
  it('prefers the original track in the learning language', () => {
    const picked = pickPreferredAudioTrack(
      [
        { id: 'en.4', name: 'English', lang: 'en' },
        { id: 'en-orig', name: 'Original', lang: 'en-US', isOriginal: true },
      ],
      'en-US',
      'en-US',
    );
    expect(picked?.id).toBe('en-orig');
  });

  it('reads quality preference from settings first and falls back to the legacy KV key', async () => {
    const kv = createMemoryKeyValueStore();
    expect(await loadQualityPref(kv, { playerQualityPref: 'hd1080' })).toBe('hd1080');
    expect(await loadQualityPref(kv, { qualityPref: 'hd720' })).toBe('hd720');
    await kv.set('playerQualityPref', 'medium');
    expect(await loadQualityPref(kv, { playerQualityPref: 'bogus' })).toBe('medium');
    expect(await loadQualityPref(kv, null)).toBe('medium');
    expect(await loadQualityPref(createMemoryKeyValueStore())).toBe('auto');
  });

  it('matches the configured English accent', () => {
    const picked = pickPreferredAudioTrack(
      [
        { id: 'en-us', name: 'English (US)', lang: 'en-US' },
        { id: 'en-gb', name: 'English (UK)', lang: 'en-GB' },
      ],
      'en',
      'en-GB',
    );
    expect(picked?.id).toBe('en-gb');
  });

  it('returns null when nothing matches', () => {
    expect(pickPreferredAudioTrack([], 'en')).toBeNull();
    expect(pickPreferredAudioTrack([{ id: 'x', name: 'Unknown' }], 'en')).toBeNull();
    expect(pickPreferredAudioTrack([{ id: 'ja.1', name: '日本語', lang: 'ja' }], 'en')).toBeNull();
    expect(pickPreferredAudioTrack([{ id: 'zh.1', name: '中文' }], 'zh-CN')?.id).toBe('zh.1');
  });
});

describe('settings store', () => {
  it('loads, patches and notifies subscribers', async () => {
    const kv = createMemoryKeyValueStore();
    const store = createPlayerSettingsStore({ kv });
    let calls = 0;
    const unsubscribe = store.subscribe(() => {
      calls += 1;
    });
    const loaded = await store.load();
    expect(loaded.keepAwake).toBe(DEFAULT_SETTINGS.keepAwake);
    const patched = await store.patch({ keepAwake: !DEFAULT_SETTINGS.keepAwake });
    expect(patched.ok).toBe(true);
    expect(store.get().keepAwake).toBe(!DEFAULT_SETTINGS.keepAwake);
    expect(calls).toBeGreaterThan(0);
    unsubscribe();
  });

  it('seeds from the legacy app store and lets app-level settings win once present', async () => {
    const kv = createMemoryKeyValueStore();
    const store = createPlayerSettingsStore({
      kv,
      loadLegacy: async () => ({
        theme: 'dark',
        themeAccent: 'rose',
        subtitle: { fontSize: 24 },
      }),
    });
    const loaded = await store.load();
    expect(loaded.theme).toBe('dark');
    expect(loaded.themeAccent).toBe('rose');
    expect(loaded.subtitle.fontSize).toBe(24);
    expect(await kv.get('settings')).toBeTruthy();
    await store.patch({ subtitle: { fontSize: 28 } });
    const next = createPlayerSettingsStore({
      kv,
      loadLegacy: async () => ({
        theme: 'light',
        themeAccent: 'teal',
        subtitle: { fontSize: 24 },
      }),
    });
    const reloaded = await next.load();
    expect(reloaded.theme).toBe('dark');
    expect(reloaded.themeAccent).toBe('rose');
    expect(reloaded.subtitle.fontSize).toBe(28);
  });
});

describe('vocabulary store', () => {
  it('normalizes words and notifies on change', () => {
    const store = createVocabularyStore();
    let calls = 0;
    store.subscribe(() => {
      calls += 1;
    });
    store.set(['Hello', ' hello ', 'WORLD', '']);
    expect(Array.from(store.get()).sort()).toEqual(['hello', 'world']);
    expect(calls).toBe(1);
    store.set(['world', 'hello']);
    expect(calls).toBe(1);
    store.set(['other']);
    expect(calls).toBe(2);
  });
});

describe('selectors', () => {
  it('derives layout and sheet state', () => {
    const state = baseState();
    expect(selectIsLandscape(state)).toBe(false);
    expect(selectIsFullscreenLayout(state)).toBe(false);
    expect(selectActiveSheet(state)).toBeNull();
    expect(selectAnySheetOpen(state)).toBe(false);
    expect(selectActiveSheet({ ...state, sheets: { ...state.sheets, quality: true } })).toBe(
      'quality',
    );
    expect(selectActiveSheet({ ...state, sheets: { ...state.sheets, rate: true } })).toBe('rate');
    expect(selectActiveSheet({ ...state, sheets: { ...state.sheets, modeMenu: true } })).toBe(
      'modeMenu',
    );
    expect(selectActiveSheet({ ...state, sheets: { ...state.sheets, main: true } })).toBe('main');
    expect(selectAnySheetOpen({ ...state, sheets: { ...state.sheets, more: 'scroll' } })).toBe(
      true,
    );
  });

  it('derives playback and control visibility', () => {
    const state = baseState();
    expect(selectControlsHidden(state)).toBe(false);
    expect(selectControlsHidden({ ...state, controlsVisible: false, playing: true })).toBe(true);
    expect(selectShowControls({ ...state, lifecycle: { phase: 'loading' } })).toBe(false);
    expect(
      selectShowControls({
        ...state,
        lifecycle: { phase: 'error', kind: 'offline', canRetry: true },
      }),
    ).toBe(true);
    expect(
      selectShowControls({
        ...state,
        lifecycle: { phase: 'ready', paused: false },
        controlsVisible: false,
        precision: {
          cueIndex: 0,
          pass: 1,
          totalPasses: 1,
          blind: true,
          revealed: false,
          translationVisible: false,
          elapsedMs: 0,
          range: null,
        },
      }),
    ).toBe(true);
    expect(
      selectShowControls({
        ...state,
        lifecycle: { phase: 'ready', paused: false },
        controlsVisible: false,
      }),
    ).toBe(false);
    expect(selectIsBuffering({ ...state, lifecycle: { phase: 'buffering' } })).toBe(true);
    expect(selectIsBuffering({ ...state, buffering: true, playing: true })).toBe(true);
    expect(selectIsEnded({ ...state, ended: true })).toBe(true);
    expect(selectShowBufferingSpinner({ ...state, lifecycle: { phase: 'buffering' } })).toBe(true);
    expect(
      selectShowBufferingSpinner({ ...state, lifecycle: { phase: 'buffering' }, adPlaying: true }),
    ).toBe(false);
  });

  it('derives error and caption copy keys', () => {
    const state = baseState();
    expect(selectErrorKind(state)).toBeNull();
    expect(
      selectErrorKind({ ...state, lifecycle: { phase: 'error', kind: 'offline', canRetry: true } }),
    ).toBe('offline');
    expect(selectErrorKind({ ...state, lifecycle: { phase: 'blocked' } })).toBe('blocked');
    for (const kind of ['offline', 'blocked', 'slow', 'unavailable', 'probe'] as const) {
      expect(selectProblemTitleKey(kind)).toBeTruthy();
      expect(selectProblemMessageKey(kind)).toBeTruthy();
      expect(selectCaptionIssueKey(kind)).toBeTruthy();
    }
    expect(selectCaptionBadgeKey(state)).toBeNull();
    expect(
      selectCaptionBadgeKey({ ...state, captions: { phase: 'loading', source: 'cache' } }),
    ).toBe('captions.loadingShort');
    expect(
      selectCaptionBadgeKey({ ...state, captions: { phase: 'translating', pending: 2 } }),
    ).toBe('captions.translatingShort');
    expect(selectCaptionBadgeKey({ ...state, captions: { phase: 'partial', reason: 'x' } })).toBe(
      'captions.partialShort',
    );
    expect(
      selectCaptionBadgeKey({
        ...state,
        captions: { phase: 'error', reason: 'unknown', canRetry: true },
      }),
    ).toBe('captions.errorShort');
  });

  it('derives quality, translation, precision and sleep state', () => {
    const state = baseState();
    expect(selectQualityLabel(state)).toBeTruthy();
    expect(
      selectQualityLabel({ ...state, quality: { ...state.quality, manualPref: 'hd1080' } }),
    ).toBe(qualityLabelForPref('hd1080'));
    expect(selectQualityLabel({ ...state, quality: { ...state.quality, actual: 'hd720' } })).toBe(
      qualityLabelForActual('hd720'),
    );
    expect(selectShowTranslation({ ...state, showTranslation: false })).toBe(false);
    expect(selectShowTranslation({ ...state, showTranslation: true })).toBe(true);
    expect(
      selectShowTranslation({
        ...state,
        showTranslation: true,
        precision: {
          cueIndex: 0,
          pass: 1,
          totalPasses: 1,
          blind: true,
          revealed: false,
          translationVisible: false,
          elapsedMs: 0,
          range: null,
        },
      }),
    ).toBe(false);
    expect(selectPrecisionRevealed(state)).toBe(true);
    expect(
      selectPrecisionRevealed({
        ...state,
        precision: {
          cueIndex: 0,
          pass: 1,
          totalPasses: 1,
          blind: true,
          revealed: false,
          translationVisible: false,
          elapsedMs: 0,
          range: null,
        },
      }),
    ).toBe(false);
    expect(
      selectPrecisionRevealed({
        ...state,
        precision: {
          cueIndex: 0,
          pass: 1,
          totalPasses: 1,
          blind: true,
          revealed: true,
          translationVisible: false,
          elapsedMs: 0,
          range: null,
        },
      }),
    ).toBe(true);
    expect(selectActiveCueIndex({ ...state, activeCueIndex: 3 })).toBe(3);
    expect(
      selectActiveCueIndex({
        ...state,
        activeCueIndex: 3,
        precision: {
          cueIndex: 1,
          pass: 1,
          totalPasses: 1,
          blind: true,
          revealed: false,
          translationVisible: false,
          elapsedMs: 0,
          range: null,
        },
      }),
    ).toBe(1);
    expect(selectSeekDisplayTime('idle', 10, 5)).toBe(5);
    expect(selectSeekDisplayTime('previewing', 10, 5)).toBe(10);
    expect(selectSeekDisplayTime('committing', null, 5)).toBe(5);
    expect(
      selectSleepRemainingMs({ ...state, sleepTimer: { preset: 5, deadlineAt: 5000 } }, 2000),
    ).toBe(3000);
  });
});
