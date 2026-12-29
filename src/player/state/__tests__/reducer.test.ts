import { DEFAULT_SETTINGS, applySettingsPatch } from '../../../core/settings';
import { playerReducer } from '../reducer';
import { bridge, findEffects, hasEffect, makeState, tick } from './helpers';

describe('bridge events', () => {
  it('handles ready with quality, gestures, seek and audio requests', () => {
    const [next, effects] = bridge(makeState({ startAt: 30 }), { v: 1, kind: 'ready' });
    expect(next.lifecycle).toEqual({ phase: 'ready', paused: true });
    expect(next.problem).toBeNull();
    expect(next.captionIssue).toBeNull();
    expect(findEffects(effects, 'send').map((effect) => effect.command.cmd)).toEqual([
      'qualitySettings',
      'gestures',
    ]);
    expect(hasEffect(effects, 'armSeekIfNeeded')).toBe(true);
    expect(findEffects(effects, 'armTimer').map((effect) => effect.id)).toContain('readyReseek');
    expect(findEffects(effects, 'requestAudioTracks')[0].delayMs).toBe(320);
  });

  it('does not arm readyReseek without startAt', () => {
    const [, effects] = bridge(makeState(), { v: 1, kind: 'ready' });
    expect(findEffects(effects, 'armTimer').map((effect) => effect.id)).not.toContain(
      'readyReseek',
    );
  });

  it('re-sends precision and loop boundaries after a bridge reload', () => {
    const precisionState = makeState({
      precision: {
        cueIndex: 0,
        pass: 1,
        totalPasses: 2,
        blind: true,
        revealed: false,
        translationVisible: false,
        elapsedMs: 0,
        range: { start: 1, end: 2 },
      },
    });
    const [, precisionEffects] = bridge(precisionState, { v: 1, kind: 'ready' });
    expect(
      findEffects(precisionEffects, 'send')
        .map((effect) => effect.command)
        .filter((command) => command.cmd === 'seek' || command.cmd === 'pauseAt'),
    ).toEqual([
      { v: 1, cmd: 'seek', toSec: 1.01 },
      { v: 1, cmd: 'pauseAt', endSec: 2 },
    ]);
    const loopState = makeState({ loopSentence: true, loopRange: { start: 3, end: 4 } });
    const [, loopEffects] = bridge(loopState, { v: 1, kind: 'ready' });
    expect(
      findEffects(loopEffects, 'send')
        .map((effect) => effect.command)
        .filter((command) => command.cmd === 'pauseAt'),
    ).toEqual([{ v: 1, cmd: 'pauseAt', endSec: 4 }]);
  });

  it('reduces a playing tick into ready state and records history', () => {
    const [next, effects] = bridge(makeState(), tick());
    expect(next.lifecycle).toEqual({ phase: 'ready', paused: false });
    expect(next.playing).toBe(true);
    expect(next.ready).toBe(true);
    expect(next.rate).toBe(1);
    expect(hasEffect(effects, 'setAnchor')).toBe(true);
    const history = findEffects(effects, 'recordHistory');
    expect(history).toHaveLength(1);
    expect(history[0].patch.resumeAt).toBe(10);
    expect(history[0].patch.progress).toBeCloseTo(0.1);
    expect(history[0].force).toBe(false);
    expect(findEffects(effects, 'armTimer').map((effect) => effect.id)).toContain('controlsHide');
    expect(findEffects(effects, 'clearTimer').map((effect) => effect.id)).toContain('loadTimeout');
  });

  it('skips history before one second when startAt is zero', () => {
    const [, effects] = bridge(makeState(), tick({ timeSec: 0.5 }));
    expect(hasEffect(effects, 'recordHistory')).toBe(false);
  });

  it('marks history force when playback pauses or ends', () => {
    const [, paused] = bridge(makeState({ playing: true }), tick({ playing: false }));
    expect(findEffects(paused, 'recordHistory')[0].force).toBe(true);
    const [, ended] = bridge(makeState({ playing: true }), tick({ ended: true, playing: false }));
    expect(findEffects(ended, 'recordHistory')[0].force).toBe(true);
  });

  it('derives buffering, ad and ended lifecycle phases', () => {
    expect(
      bridge(makeState({ lifecycle: { phase: 'ready', paused: false } }), tick({ ready: false }))[0]
        .lifecycle,
    ).toEqual({ phase: 'buffering' });
    expect(
      bridge(makeState({ lifecycle: { phase: 'loading' } }), tick({ ready: false }))[0].lifecycle,
    ).toEqual({
      phase: 'loading',
    });
    expect(bridge(makeState(), tick({ buffering: true }))[0].lifecycle).toEqual({
      phase: 'buffering',
    });
    expect(bridge(makeState(), tick({ adPlaying: true }))[0].lifecycle).toEqual({ phase: 'ad' });
    expect(bridge(makeState(), tick({ ended: true, playing: false }))[0].lifecycle).toEqual({
      phase: 'ended',
    });
  });

  it('keeps error and blocked lifecycles sticky across ticks', () => {
    const errorState = makeState({
      lifecycle: { phase: 'error', kind: 'offline', canRetry: true },
    });
    expect(bridge(errorState, tick())[0].lifecycle).toEqual({
      phase: 'error',
      kind: 'offline',
      canRetry: true,
    });
    const blocked = makeState({ lifecycle: { phase: 'blocked' } });
    expect(bridge(blocked, tick())[0].lifecycle).toEqual({ phase: 'blocked' });
  });

  it('clears seek and preview state when an ad starts', () => {
    const state = makeState({ seek: 'committing', pendingSeekTarget: 20 });
    const [next, effects] = bridge(state, tick({ adPlaying: true }));
    expect(next.seek).toBe('idle');
    expect(next.pendingSeekTarget).toBeNull();
    expect(hasEffect(effects, 'cancelDrag')).toBe(true);
    expect(hasEffect(effects, 'resetBuffer')).toBe(true);
    expect(hasEffect(effects, 'clearPreview')).toBe(true);
    const playback = findEffects(effects, 'setPlaybackState');
    expect(playback.some((effect) => effect.ad)).toBe(true);
  });

  it('recalibrates when an ad ends', () => {
    const state = makeState({ adPlaying: true });
    const [next, effects] = bridge(state, tick({ adPlaying: false }));
    expect(next.adPlaying).toBe(false);
    expect(findEffects(effects, 'recalibrate')[0].timeSec).toBe(10);
    expect(findEffects(effects, 'setPlaybackState').some((effect) => effect.ad === false)).toBe(
      true,
    );
  });

  it('pauses and clears the end-of-video sleep timer when the video ends', () => {
    const state = makeState({ sleepTimer: { preset: 'end-of-video', deadlineAt: null } });
    const [next, effects] = bridge(state, tick({ ended: true, playing: false }));
    expect(next.sleepTimer).toEqual({ preset: null, deadlineAt: null });
    expect(next.playing).toBe(false);
    expect(next.notice?.key).toBe('notices.sleepEnded');
    expect(findEffects(effects, 'send').some((effect) => effect.command.cmd === 'pause')).toBe(
      true,
    );
    expect(hasEffect(effects, 'clearSleep')).toBe(true);
  });

  it('settles a committing seek once the tick reaches the target', () => {
    const state = makeState({ seek: 'committing', pendingSeekTarget: 10 });
    const [next, effects] = bridge(state, tick({ timeSec: 10.5 }));
    expect(next.seek).toBe('idle');
    expect(next.pendingSeekTarget).toBeNull();
    expect(hasEffect(effects, 'clearPreview')).toBe(true);
    expect(findEffects(effects, 'clearTimer').map((effect) => effect.id)).toContain('seekSettle');
  });

  it('updates quality on switching ticks and debounces stable quality', () => {
    const state = makeState({ quality: { ...makeState().quality, actual: 'hd720' } });
    const [switching, switchingEffects] = bridge(
      state,
      tick({ quality: 'hd1080', qualitySwitching: true }),
      {},
    );
    expect(switching.quality.actual).toBe('hd1080');
    expect(switching.quality.switching).toBe(true);
    expect(switchingEffects.length).toBeGreaterThan(0);
    const [same] = bridge(state, tick({ quality: 'hd720' }));
    expect(same.quality.switching).toBe(false);
    const [pending] = bridge(state, tick({ quality: 'hd1080' }), {});
    expect(pending.quality.actual).toBe('hd720');
    expect(pending.quality.pendingStable.value).toBe('hd1080');
    const [, effects] = bridge(pending, tick({ quality: 'hd1080' }), {});
    expect(effects.length).toBeGreaterThan(0);
  });

  it('commits a stable quality after the hold window', () => {
    const state = makeState({
      quality: {
        ...makeState().quality,
        actual: 'hd720',
        pendingStable: { value: 'hd1080', since: 0 },
      },
    });
    const [next] = playerReducer(state, {
      type: 'bridge',
      event: tick({ quality: 'hd1080' }),
      now: 5000,
    });
    expect(next.quality.actual).toBe('hd1080');
    expect(next.quality.pendingStable).toEqual({ value: '', since: 0 });
  });

  it('shows controls and clears hide timer when playback stops', () => {
    const state = makeState({ playing: true, controlsVisible: false });
    const [next, effects] = bridge(state, tick({ playing: false }));
    expect(next.controlsVisible).toBe(true);
    expect(findEffects(effects, 'clearTimer').map((effect) => effect.id)).toContain('controlsHide');
  });

  it('updates available qualities and ignores empty lists', () => {
    const state = makeState();
    const [next] = bridge(state, {
      v: 1,
      kind: 'qualities',
      available: ['HD1080', 'hd720', 'auto'],
    });
    expect(next.quality.available).toEqual(['hd1080', 'hd720']);
    const [same] = bridge(next, { v: 1, kind: 'qualities', available: [] });
    expect(same.quality).toBe(next.quality);
    const [unchanged] = bridge(next, { v: 1, kind: 'qualities', available: ['hd1080', 'hd720'] });
    expect(unchanged.quality).toBe(next.quality);
  });

  it('retries audio track requests up to three times when empty', () => {
    let state = makeState();
    for (let attempt = 1; attempt <= 3; attempt += 1) {
      const [next, effects] = bridge(state, { v: 1, kind: 'audio-tracks', tracks: [] });
      expect(next.audioTracksAttempts).toBe(attempt);
      expect(findEffects(effects, 'armTimer').map((effect) => effect.id)).toContain('audioTracks');
      state = next;
    }
    const [next, effects] = bridge(state, { v: 1, kind: 'audio-tracks', tracks: [] });
    expect(next.audioTracksAttempts).toBe(4);
    expect(hasEffect(effects, 'armTimer')).toBe(false);
  });

  it('selects the preferred audio track and switches when needed', () => {
    const state = makeState();
    const [next, effects] = bridge(state, {
      v: 1,
      kind: 'audio-tracks',
      tracks: [
        { id: 'en.4', name: 'English', lang: 'en' },
        { id: 'en-orig', name: 'Original', lang: 'en-US' },
      ],
      currentId: 'en.4',
    });
    expect(next.audioTracks).toHaveLength(2);
    expect(next.currentAudioTrackId).toBe('en.4');
    expect(next.audioTracksAttempts).toBe(0);
    expect(findEffects(effects, 'send').some((effect) => effect.command.cmd === 'audioTrack')).toBe(
      true,
    );
    expect(findEffects(effects, 'clearTimer').map((effect) => effect.id)).toContain('audioTracks');
  });

  it('does not switch audio when the preferred track is current', () => {
    const state = makeState({ currentAudioTrackId: 'en-orig' });
    const [, effects] = bridge(state, {
      v: 1,
      kind: 'audio-tracks',
      tracks: [{ id: 'en-orig', name: 'Original', lang: 'en-US' }],
      currentId: 'en-orig',
    });
    expect(findEffects(effects, 'send').some((effect) => effect.command.cmd === 'audioTrack')).toBe(
      false,
    );
  });

  it('notifies on audio track switch results', () => {
    const [ok, okEffects] = bridge(makeState(), {
      v: 1,
      kind: 'audio-track-result',
      ok: true,
      id: 'en-orig',
      name: 'Original',
    });
    expect(ok.currentAudioTrackId).toBe('en-orig');
    expect(findEffects(okEffects, 'notify')[0].key).toBe('notices.audioTrackSwitched');
    const [fail, failEffects] = bridge(makeState(), {
      v: 1,
      kind: 'audio-track-result',
      ok: false,
      id: 'x',
    });
    expect(fail.currentAudioTrackId).toBeNull();
    expect(findEffects(failEffects, 'notify')[0].tone).toBe('error');
  });

  it('recovers stalled seeks with a reload and stops at the attempt limit', () => {
    const state = makeState();
    const [first, firstEffects] = bridge(state, {
      v: 1,
      kind: 'seek-stalled',
      targetSec: 42.7,
      paused: true,
    });
    expect(first.seek).toBe('recovering');
    expect(first.reloadTarget).toBe(42);
    expect(first.reloadPaused).toBe(true);
    expect(first.reloadNonce).toBe(1);
    expect(first.seekRecovery).toEqual({ target: 42, count: 1, at: 1000 });
    expect(findEffects(firstEffects, 'reloadAt')[0]).toEqual({
      type: 'reloadAt',
      targetSec: 42,
      paused: true,
    });
    const [second] = bridge(first, { v: 1, kind: 'seek-stalled', targetSec: 42, paused: true });
    expect(second.seekRecovery.count).toBe(2);
    const [third, thirdEffects] = bridge(second, {
      v: 1,
      kind: 'seek-stalled',
      targetSec: 42,
      paused: true,
    });
    expect(third).toBe(second);
    expect(findEffects(thirdEffects, 'log')[0].level).toBe('warn');
  });

  it('ignores invalid seek-stalled targets and resets the window', () => {
    const state = makeState();
    expect(bridge(state, { v: 1, kind: 'seek-stalled', targetSec: 0, paused: false })[0]).toBe(
      state,
    );
    expect(
      bridge(state, { v: 1, kind: 'seek-stalled', targetSec: Number.NaN, paused: false })[0],
    ).toBe(state);
    const first = bridge(state, { v: 1, kind: 'seek-stalled', targetSec: 42, paused: false })[0];
    const [later] = playerReducer(first, {
      type: 'bridge',
      event: { v: 1, kind: 'seek-stalled', targetSec: 42, paused: false },
      now: 1000 + 60000,
    });
    expect(later.seekRecovery.count).toBe(1);
  });

  it('handles gesture-seek by committing the target', () => {
    const [next, effects] = bridge(makeState(), {
      v: 1,
      kind: 'gesture-seek',
      side: 'left',
      targetSec: 15,
    });
    expect(next.seek).toBe('committing');
    expect(next.pendingSeekTarget).toBe(15);
    expect(findEffects(effects, 'armTimer').map((effect) => effect.id)).toContain('seekSettle');
  });

  it('repeats precision passes on cue-ended with an interval timer', () => {
    const state = makeState({
      precision: {
        cueIndex: 0,
        pass: 1,
        totalPasses: 2,
        blind: true,
        revealed: false,
        translationVisible: false,
        elapsedMs: 0,
        range: { start: 1, end: 2 },
      },
    });
    const [next, effects] = bridge(state, { v: 1, kind: 'cue-ended', timeSec: 2, cueEndSec: 2 });
    expect(next.precision?.pass).toBe(2);
    expect(findEffects(effects, 'armTimer').map((effect) => effect.id)).toContain(
      'precisionRepeat',
    );
  });

  it('replays the precision range immediately when the repeat interval is zero', () => {
    const settings = applySettingsPatch(DEFAULT_SETTINGS, {
      subtitle: { ...DEFAULT_SETTINGS.subtitle, repeatInterval: 0 },
    });
    const state = makeState({
      settings,
      precision: {
        cueIndex: 0,
        pass: 1,
        totalPasses: 2,
        blind: true,
        revealed: false,
        translationVisible: false,
        elapsedMs: 0,
        range: { start: 1, end: 2 },
      },
    });
    const [next, effects] = bridge(state, { v: 1, kind: 'cue-ended', timeSec: 2, cueEndSec: 2 });
    expect(next.precision?.pass).toBe(2);
    expect(findEffects(effects, 'send').map((effect) => effect.command.cmd)).toEqual([
      'seek',
      'play',
      'pauseAt',
    ]);
  });

  it('advances to the next cue in precision mode when autoNext is on', () => {
    const settings = applySettingsPatch(DEFAULT_SETTINGS, {
      subtitle: { ...DEFAULT_SETTINGS.subtitle, autoNext: true },
    });
    const state = makeState({
      settings,
      precision: {
        cueIndex: 0,
        pass: 2,
        totalPasses: 2,
        blind: true,
        revealed: false,
        translationVisible: false,
        elapsedMs: 0,
        range: { start: 1, end: 2 },
      },
    });
    const [next, effects] = bridge(
      state,
      { v: 1, kind: 'cue-ended', timeSec: 2, cueEndSec: 2 },
      { nextCueRange: { start: 3, end: 4 }, nextCueIndex: 1 },
    );
    expect(next.precision?.cueIndex).toBe(1);
    expect(next.precision?.pass).toBe(1);
    expect(next.precision?.range).toEqual({ start: 3, end: 4 });
    expect(findEffects(effects, 'send').map((effect) => effect.command.cmd)).toEqual([
      'seek',
      'play',
      'pauseAt',
    ]);
  });

  it('stays on the last precision cue when autoNext is off', () => {
    const state = makeState({
      precision: {
        cueIndex: 0,
        pass: 2,
        totalPasses: 2,
        blind: true,
        revealed: false,
        translationVisible: false,
        elapsedMs: 0,
        range: { start: 1, end: 2 },
      },
    });
    const [next, effects] = bridge(state, { v: 1, kind: 'cue-ended', timeSec: 2, cueEndSec: 2 });
    expect(next).toBe(state);
    expect(effects).toHaveLength(0);
  });

  it('loops the sentence on cue-ended when loopSentence is on', () => {
    const state = makeState({ loopSentence: true });
    const [next, effects] = bridge(
      state,
      { v: 1, kind: 'cue-ended', timeSec: 2, cueEndSec: 2 },
      { cueRange: { start: 1, end: 2 } },
    );
    expect(next.playing).toBe(true);
    expect(next.lifecycle).toEqual({ phase: 'ready', paused: false });
    expect(findEffects(effects, 'send').map((effect) => effect.command.cmd)).toEqual([
      'seek',
      'play',
      'pauseAt',
    ]);
  });

  it('logs plain cue-ended events', () => {
    const state = makeState();
    const [next, effects] = bridge(state, { v: 1, kind: 'cue-ended', timeSec: 2, cueEndSec: 2 });
    expect(next).toBe(state);
    expect(findEffects(effects, 'log')[0].message).toBe('cue-ended');
  });

  it('maps unavailable-text problems to the unavailable error', () => {
    const [next, effects] = bridge(makeState(), {
      v: 1,
      kind: 'problem',
      reason: 'unavailable-text',
    });
    expect(next.lifecycle).toEqual({ phase: 'error', kind: 'unavailable', canRetry: true });
    expect(next.problem).toEqual({ kind: 'unavailable', retryable: true });
    expect(next.controlsVisible).toBe(true);
    expect(hasEffect(effects, 'probeNetwork')).toBe(false);
    expect(findEffects(effects, 'send').some((effect) => effect.command.cmd === 'pauseAt')).toBe(
      true,
    );
  });

  it('probes the network for other problems and exits fullscreen', () => {
    const state = makeState({ fullscreen: 'landscape', orientationLocked: 'landscape' });
    const [next, effects] = bridge(state, { v: 1, kind: 'problem', reason: 'video-error' });
    expect(next.lifecycle).toEqual({ phase: 'error', kind: 'probe', canRetry: true });
    expect(next.fullscreen).toBe('exiting');
    expect(next.orientationLocked).toBe('portrait');
    expect(hasEffect(effects, 'probeNetwork')).toBe(true);
    expect(findEffects(effects, 'orientationLock')[0].orientation).toBe('portrait');
  });

  it('handles blocked bridge events', () => {
    const [blocked, blockedEffects] = bridge(makeState(), { v: 1, kind: 'blocked', host: 'x' });
    expect(blocked.lifecycle).toEqual({ phase: 'blocked' });
    expect(blocked.problem).toEqual({ kind: 'blocked', retryable: true });
    expect(findEffects(blockedEffects, 'clearTimer').map((effect) => effect.id)).toContain(
      'loadTimeout',
    );
  });

  it('maps fatal bridge errors to a retryable error state and logs every error', () => {
    const state = makeState({ playing: true, ready: true });
    const [errored, errorEffects] = bridge(state, { v: 1, kind: 'error', code: 'script-throw' });
    expect(errored.lifecycle).toEqual({
      phase: 'error',
      kind: 'bridge-error',
      canRetry: true,
      code: 'script-throw',
    });
    expect(errored.problem).toEqual({
      kind: 'bridge-error',
      retryable: true,
      code: 'script-throw',
    });
    expect(errored.playing).toBe(false);
    expect(findEffects(errorEffects, 'log')[0].level).toBe('warn');
    expect(hasEffect(errorEffects, 'clearTimer')).toBe(true);
    const [rejected] = bridge(makeState(), {
      v: 1,
      kind: 'error',
      code: 'source-rejected',
      detail: 'refused',
    });
    expect(rejected.lifecycle).toMatchObject({ phase: 'error', kind: 'bridge-error' });
    expect(rejected.problem).toMatchObject({ code: 'source-rejected', detail: 'refused' });
    expect(bridge(state, { v: 1, kind: 'caption-error', reason: 'x' })[0]).toBe(state);
    expect(bridge(state, { v: 1, kind: 'caption-payload', videoId: 'v', source: 's' })[0]).toBe(
      state,
    );
  });

  it('keeps transient bridge errors silent and escalates repeated control rejections', () => {
    const state = makeState({ playing: true });
    const [quiet, quietEffects] = bridge(state, {
      v: 1,
      kind: 'error',
      code: 'caption-fetch-failed',
      detail: 'timeout',
    });
    expect(quiet.lifecycle).toEqual(state.lifecycle);
    expect(quiet.bridgeErrorStreak).toEqual({
      code: 'caption-fetch-failed',
      count: 1,
      lastAt: 1000,
    });
    expect(findEffects(quietEffects, 'log')).toHaveLength(1);
    const [audio] = bridge(quiet, { v: 1, kind: 'error', code: 'audio-track-failed' });
    expect(audio.lifecycle).toEqual(state.lifecycle);
    const [firstReject] = bridge(state, { v: 1, kind: 'error', code: 'command-rejected' });
    const [secondReject, secondEffects] = bridge(firstReject, {
      v: 1,
      kind: 'error',
      code: 'command-rejected',
    });
    expect(secondReject.bridgeErrorStreak.count).toBe(2);
    expect(secondReject.lifecycle).toEqual(state.lifecycle);
    expect(hasEffect(secondEffects, 'clearTimer')).toBe(false);
    const [thirdReject] = bridge(secondReject, { v: 1, kind: 'error', code: 'command-rejected' });
    expect(thirdReject.lifecycle).toEqual({
      phase: 'error',
      kind: 'bridge-error',
      canRetry: true,
      code: 'command-rejected',
    });
    const [laterReject] = bridge(
      firstReject,
      { v: 1, kind: 'error', code: 'command-rejected' },
      {
        now: 12000,
      },
    );
    expect(laterReject.bridgeErrorStreak.count).toBe(1);
    expect(laterReject.lifecycle).toEqual(state.lifecycle);
  });

  it('does not overwrite an existing error with later bridge errors', () => {
    const errored = makeState({
      lifecycle: { phase: 'error', kind: 'restricted', canRetry: false, code: 150 },
      problem: { kind: 'restricted', retryable: false, code: 150 },
    });
    const [next] = bridge(errored, { v: 1, kind: 'error', code: 'script-throw' });
    expect(next).toBe(errored);
  });

  it('classifies media error codes and preserves the raw code', () => {
    const restricted = bridge(makeState({ fullscreen: 'landscape' }), {
      v: 1,
      kind: 'problem',
      reason: 'video-error',
      code: 150,
    });
    expect(restricted[0].lifecycle).toEqual({
      phase: 'error',
      kind: 'restricted',
      canRetry: false,
      code: 150,
    });
    expect(restricted[0].problem).toEqual({ kind: 'restricted', retryable: false, code: 150 });
    expect(restricted[0].fullscreen).toBe('exiting');
    expect(hasEffect(restricted[1], 'probeNetwork')).toBe(false);
    for (const code of [2, 101, 153]) {
      expect(
        bridge(makeState(), { v: 1, kind: 'problem', reason: 'video-error', code })[0].lifecycle,
      ).toEqual({ phase: 'error', kind: 'restricted', canRetry: false, code });
    }
    const removed = bridge(makeState(), {
      v: 1,
      kind: 'problem',
      reason: 'video-error',
      code: 100,
    });
    expect(removed[0].lifecycle).toEqual({
      phase: 'error',
      kind: 'unavailable',
      canRetry: false,
      code: 100,
    });
    for (const code of [5, 152]) {
      const transient = bridge(makeState(), {
        v: 1,
        kind: 'problem',
        reason: 'video-error',
        code,
      });
      expect(transient[0].lifecycle).toEqual({
        phase: 'error',
        kind: 'playback-error',
        canRetry: true,
        code,
      });
      expect(transient[0].problem).toEqual({ kind: 'playback-error', retryable: true, code });
    }
    const textEmbed = bridge(makeState(), {
      v: 1,
      kind: 'problem',
      reason: 'unavailable-text',
      code: 150,
    });
    expect(textEmbed[0].lifecycle).toEqual({
      phase: 'error',
      kind: 'restricted',
      canRetry: false,
      code: 150,
    });
    const unknownCode = bridge(makeState(), {
      v: 1,
      kind: 'problem',
      reason: 'video-error',
      code: 999,
    });
    expect(unknownCode[0].lifecycle).toEqual({
      phase: 'error',
      kind: 'playback-error',
      canRetry: true,
      code: 999,
    });
  });
});
