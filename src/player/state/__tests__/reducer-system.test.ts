import { DEFAULT_SETTINGS, applySettingsPatch, type Settings } from '../../../core/settings';
import { bridge, findEffects, hasEffect, makeState, sys } from './helpers';

describe('system events', () => {
  it('tracks app state and keep awake', () => {
    const [inactive, inactiveEffects] = sys(makeState(), {
      type: 'appStateChanged',
      active: false,
    });
    expect(inactive.appActive).toBe(false);
    expect(inactive.keepAwakeEnabled).toBe(false);
    expect(findEffects(inactiveEffects, 'keepAwake')[0].enabled).toBe(false);
    expect(findEffects(inactiveEffects, 'setPlaybackState')[0].foreground).toBe(false);
    const [active] = sys(inactive, { type: 'appStateChanged', active: true });
    expect(active.appActive).toBe(true);
    expect(active.keepAwakeEnabled).toBe(true);
  });

  it('finishes fullscreen transitions on window resize', () => {
    const entering = makeState({ fullscreen: 'entering', orientationLocked: 'landscape' });
    const [landscape, enterEffects] = sys(entering, {
      type: 'windowResized',
      width: 800,
      height: 400,
    });
    expect(landscape.fullscreen).toBe('landscape');
    expect(landscape.window).toEqual({ width: 800, height: 400 });
    expect(findEffects(enterEffects, 'clearTimer').map((effect) => effect.id)).toContain(
      'enterFallback',
    );
    const exiting = makeState({ fullscreen: 'exiting', orientationLocked: 'portrait' });
    const [portrait, exitEffects] = sys(exiting, {
      type: 'windowResized',
      width: 400,
      height: 800,
    });
    expect(portrait.fullscreen).toBe('portrait');
    expect(portrait.orientationLocked).toBeNull();
    expect(portrait.systemBarsHidden).toBe(false);
    expect(findEffects(exitEffects, 'systemBars')[0].hidden).toBe(false);
    const plain = makeState();
    expect(sys(plain, { type: 'windowResized', width: 500, height: 600 })[0].window).toEqual({
      width: 500,
      height: 600,
    });
  });

  it('settles orientation lock results', () => {
    const entering = makeState({ fullscreen: 'entering', orientationLocked: 'landscape' });
    const [failed, failedEffects] = sys(entering, {
      type: 'orientationLockSettled',
      ok: false,
      orientation: 'landscape',
    });
    expect(failed.fullscreen).toBe('portrait');
    expect(failed.systemBarsHidden).toBe(false);
    expect(findEffects(failedEffects, 'systemBars')[0].hidden).toBe(false);
    const [landscape] = sys(entering, {
      type: 'orientationLockSettled',
      ok: true,
      orientation: 'landscape',
    });
    expect(landscape.fullscreen).toBe('landscape');
    const exiting = makeState({ fullscreen: 'exiting', orientationLocked: 'portrait' });
    const [portrait] = sys(exiting, {
      type: 'orientationLockSettled',
      ok: true,
      orientation: 'portrait',
    });
    expect(portrait.fullscreen).toBe('portrait');
    expect(portrait.orientationLocked).toBeNull();
    const plain = makeState();
    expect(
      sys(plain, { type: 'orientationLockSettled', ok: true, orientation: 'landscape' })[0],
    ).toBe(plain);
  });

  it('handles timers', () => {
    const loading = makeState();
    const [timedOut, timeoutEffects] = sys(loading, {
      type: 'timer',
      id: 'loadTimeout',
      now: 1000,
    });
    expect(timedOut.lifecycle).toEqual({ phase: 'error', kind: 'probe', canRetry: true });
    expect(hasEffect(timeoutEffects, 'probeNetwork')).toBe(true);
    const ready = makeState({ lifecycle: { phase: 'ready', paused: false } });
    expect(sys(ready, { type: 'timer', id: 'loadTimeout', now: 1000 })[0]).toBe(ready);

    const entering = makeState({ fullscreen: 'entering', orientationLocked: 'landscape' });
    const [fallback, fallbackEffects] = sys(entering, {
      type: 'timer',
      id: 'enterFallback',
      now: 1000,
    });
    expect(fallback.fullscreen).toBe('portrait');
    expect(fallback.systemBarsHidden).toBe(false);
    expect(findEffects(fallbackEffects, 'orientationLock')[0].orientation).toBe('portrait');
    const wide = makeState({ fullscreen: 'entering', window: { width: 800, height: 400 } });
    expect(sys(wide, { type: 'timer', id: 'enterFallback', now: 1000 })[0]).toBe(wide);

    const exiting = makeState({ fullscreen: 'exiting', orientationLocked: 'portrait' });
    const [exitFallback, exitEffects] = sys(exiting, {
      type: 'timer',
      id: 'exitFallback',
      now: 1000,
    });
    expect(exitFallback.fullscreen).toBe('portrait');
    expect(exitFallback.orientationLocked).toBeNull();
    expect(findEffects(exitEffects, 'systemBars')[0].hidden).toBe(false);
    expect(sys(makeState(), { type: 'timer', id: 'exitFallback', now: 1000 })[0].fullscreen).toBe(
      'portrait',
    );

    const sleeping = makeState({ sleepTimer: { preset: 5, deadlineAt: 5000 } });
    const [waiting, waitingEffects] = sys(sleeping, { type: 'timer', id: 'sleepTick', now: 4000 });
    expect(waiting).toBe(sleeping);
    expect(findEffects(waitingEffects, 'armTimer')[0].id).toBe('sleepTick');
    const [expired, expiredEffects] = sys(sleeping, { type: 'timer', id: 'sleepTick', now: 5000 });
    expect(expired.sleepTimer).toEqual({ preset: null, deadlineAt: null });
    expect(expired.playing).toBe(false);
    expect(expired.lifecycle).toEqual({ phase: 'ready', paused: true });
    expect(expired.notice?.key).toBe('notices.sleepExpired');
    expect(findEffects(expiredEffects, 'send')[0].command.cmd).toBe('pause');
    expect(
      sys(makeState(), { type: 'timer', id: 'sleepTick', now: 5000 })[0].sleepTimer.preset,
    ).toBeNull();

    const visible = makeState({ controlsVisible: true });
    expect(sys(visible, { type: 'timer', id: 'controlsHide', now: 1000 })[0].controlsVisible).toBe(
      false,
    );
    const committing = makeState({ seek: 'committing', pendingSeekTarget: 10 });
    const [settled, settleEffects] = sys(committing, {
      type: 'timer',
      id: 'seekSettle',
      now: 1000,
    });
    expect(settled.seek).toBe('idle');
    expect(hasEffect(settleEffects, 'clearPreview')).toBe(true);
    expect(sys(makeState(), { type: 'timer', id: 'seekSettle', now: 1000 })[0].seek).toBe('idle');

    const [, audioEffects] = sys(makeState(), { type: 'timer', id: 'audioTracks', now: 1000 });
    expect(findEffects(audioEffects, 'send')[0].command).toEqual({ v: 1, cmd: 'audioTracks' });

    const precision = makeState({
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
    const [ticked, tickEffects] = sys(precision, { type: 'timer', id: 'precisionTick', now: 1000 });
    expect(ticked.precision?.elapsedMs).toBe(1000);
    expect(findEffects(tickEffects, 'armTimer')[0].id).toBe('precisionTick');
    const adState = makeState({ adPlaying: true, precision: precision.precision });
    expect(
      sys(adState, { type: 'timer', id: 'precisionTick', now: 1000 })[0].precision?.elapsedMs,
    ).toBe(0);
    expect(
      sys(makeState(), { type: 'timer', id: 'precisionTick', now: 1000 })[0].precision,
    ).toBeNull();
    const [repeated, repeatEffects] = sys(precision, {
      type: 'timer',
      id: 'precisionRepeat',
      now: 1000,
    });
    expect(repeated).toBe(precision);
    expect(findEffects(repeatEffects, 'send').map((effect) => effect.command.cmd)).toEqual([
      'seek',
      'play',
      'pauseAt',
    ]);
    expect(
      sys(makeState(), { type: 'timer', id: 'precisionRepeat', now: 1000 })[0].precision,
    ).toBeNull();

    const noticed = makeState({ notice: { id: 1, tone: 'info', key: 'notices.sleepCancelled' } });
    expect(sys(noticed, { type: 'timer', id: 'notice', now: 1000 })[0].notice).toBeNull();
    expect(sys(makeState(), { type: 'timer', id: 'notice', now: 1000 })[0].notice).toBeNull();
    const startState = makeState({ startAt: 5 });
    expect(sys(startState, { type: 'timer', id: 'readyReseek', now: 1000 })[0]).toBe(startState);
  });

  it('applies settingsChanged events', () => {
    const state = makeState({
      precision: {
        cueIndex: 0,
        pass: 1,
        totalPasses: 2,
        blind: true,
        revealed: false,
        translationVisible: false,
        elapsedMs: 0,
        range: null,
      },
    });
    const settings: Settings = applySettingsPatch(DEFAULT_SETTINGS, {
      keepAwake: false,
      subtitle: { ...DEFAULT_SETTINGS.subtitle, mode: 'original', repeatCount: 3 },
    });
    const [next, effects] = sys(state, { type: 'settingsChanged', settings, now: 1000 });
    expect(next.settings).toBe(settings);
    expect(next.showTranslation).toBe(false);
    expect(next.keepAwakeEnabled).toBe(false);
    expect(next.precision?.totalPasses).toBe(3);
    expect(findEffects(effects, 'send')[0].command).toEqual({
      v: 1,
      cmd: 'gestures',
      enabled: false,
    });
    expect(findEffects(effects, 'keepAwake')[0].enabled).toBe(false);
    const [sameMode] = sys(makeState({ showTranslation: false }), {
      type: 'settingsChanged',
      settings: DEFAULT_SETTINGS,
      now: 1000,
    });
    expect(sameMode.showTranslation).toBe(false);
  });

  it('reduces caption events', () => {
    const state = makeState();
    const [loading] = sys(state, {
      type: 'captions',
      event: { type: 'loadStart', source: 'cache' },
    });
    expect(loading.captions).toEqual({ phase: 'loading', source: 'cache' });
    const [ready, readyEffects] = sys(state, {
      type: 'captions',
      event: {
        type: 'ready',
        trackKey: 'k',
        origin: 'provider',
        cueCount: 10,
        hasWordTiming: true,
      },
    });
    expect(ready.captions).toEqual({ phase: 'ready', trackKey: 'k', origin: 'provider' });
    expect(ready.captionReady).toEqual({ trackKey: 'k', origin: 'provider' });
    expect(ready.cueCount).toBe(10);
    expect(ready.hasWordTiming).toBe(true);
    expect(ready.captionWindowVersion).toBe(1);
    expect(hasEffect(readyEffects, 'startTranslation')).toBe(true);
    const [translating] = sys(ready, {
      type: 'captions',
      event: { type: 'translating', pending: 3 },
    });
    expect(translating.captions).toEqual({ phase: 'translating', pending: 3 });
    const [partial] = sys(ready, { type: 'captions', event: { type: 'partial', reason: 'x' } });
    expect(partial.captions).toEqual({ phase: 'partial', reason: 'x' });
    const [offline] = sys(state, { type: 'captions', event: { type: 'error', reason: 'offline' } });
    expect(offline.captions).toEqual({ phase: 'error', reason: 'offline', canRetry: true });
    expect(offline.captionIssue).toBe('offline');
    expect(offline.translationOffline).toBe(true);
    const [parseError] = sys(state, {
      type: 'captions',
      event: { type: 'error', reason: 'parse' },
    });
    expect(parseError.captionIssue).toBeNull();
    const [active] = sys(state, { type: 'captions', event: { type: 'activeCue', index: 2 } });
    expect(active.activeCueIndex).toBe(2);
    expect(sys(active, { type: 'captions', event: { type: 'activeCue', index: 2 } })[0]).toBe(
      active,
    );
    const [windowed] = sys(state, {
      type: 'captions',
      event: { type: 'window', cueCount: 4, hasWordTiming: false },
    });
    expect(windowed.cueCount).toBe(4);
    expect(windowed.captionWindowVersion).toBe(1);
  });

  it('maps network probe results onto probe errors', () => {
    const probe = makeState({ lifecycle: { phase: 'error', kind: 'probe', canRetry: true } });
    const [offline] = sys(probe, { type: 'networkProbe', kind: 'offline' });
    expect(offline.lifecycle).toEqual({ phase: 'error', kind: 'offline', canRetry: true });
    expect(offline.translationOffline).toBe(true);
    const [slow] = sys(probe, { type: 'networkProbe', kind: 'slow' });
    expect(slow.lifecycle).toEqual({ phase: 'error', kind: 'unavailable', canRetry: true });
    const [blocked] = sys(probe, { type: 'networkProbe', kind: 'blocked' });
    expect(blocked.lifecycle).toEqual({ phase: 'error', kind: 'blocked', canRetry: true });
    const ready = makeState({ lifecycle: { phase: 'ready', paused: false } });
    expect(sys(ready, { type: 'networkProbe', kind: 'offline' })[0]).toBe(ready);
  });

  it('loads resume position, favorites and notices', () => {
    const state = makeState();
    const [resumed] = sys(state, { type: 'historyLoaded', resumeAt: 42 });
    expect(resumed.startAt).toBe(42);
    expect(sys(resumed, { type: 'historyLoaded', resumeAt: 50 })[0].startAt).toBe(42);
    expect(sys(state, { type: 'historyLoaded', resumeAt: 0 })[0]).toBe(state);
    expect(sys(state, { type: 'favoriteChanged', favorite: true })[0].favorite).toBe(true);
    expect(sys(state, { type: 'cueFavoriteChanged', active: true })[0].cueFavorite).toBe(true);
    const [noticed, noticeEffects] = sys(state, {
      type: 'notice',
      tone: 'success',
      key: 'notices.favorited',
    });
    expect(noticed.notice).toEqual({
      id: 1,
      tone: 'success',
      key: 'notices.favorited',
      vars: undefined,
    });
    expect(findEffects(noticeEffects, 'armTimer').map((effect) => effect.id)).toContain('notice');
    const [second] = sys(noticed, { type: 'notice', tone: 'info', key: 'notices.sleepCancelled' });
    expect(second.notice?.id).toBe(2);
    expect(sys(noticed, { type: 'noticeDismissed', id: 1 })[0].notice).toBeNull();
    expect(sys(noticed, { type: 'noticeDismissed', id: 9 })[0]).toBe(noticed);
  });

  it('reduces translation progress, errors and fallbacks', () => {
    const ready = makeState({
      captions: { phase: 'ready', trackKey: 'k', origin: 'cached' },
      captionReady: { trackKey: 'k', origin: 'cached' },
    });
    const [pending] = sys(ready, {
      type: 'translationProgress',
      pending: 2,
      translated: 1,
      total: 3,
    });
    expect(pending.captions).toEqual({ phase: 'translating', pending: 2 });
    const [done] = sys(pending, {
      type: 'translationProgress',
      pending: 0,
      translated: 3,
      total: 3,
    });
    expect(done.captions).toEqual({ phase: 'ready', trackKey: 'k', origin: 'cached' });
    expect(
      sys(ready, { type: 'translationProgress', pending: 0, translated: 0, total: 0 })[0],
    ).toBe(ready);
    const [errored, errorEffects] = sys(ready, {
      type: 'translationError',
      scope: 'window',
      reason: 'timeout',
    });
    expect(errored.captions).toEqual({ phase: 'partial', reason: 'timeout' });
    expect(findEffects(errorEffects, 'log')[0].level).toBe('warn');
    const [fallback, fallbackEffects] = sys(ready, {
      type: 'translationFallback',
      from: 'DeepSeek',
      to: 'Microsoft',
      reason: 'cooling',
    });
    expect(fallback.notice?.key).toBe('notices.fallbackNotice');
    expect(findEffects(fallbackEffects, 'armTimer').map((effect) => effect.id)).toContain('notice');
    const [unavailable] = sys(ready, {
      type: 'translationFallback',
      from: 'A',
      to: 'B',
      reason: 'unavailable',
    });
    expect(unavailable.notice?.key).toBe('notices.fallbackNotice');
  });

  it('keeps caption failure reasons distinct and preserves raw codes', () => {
    const state = makeState();
    const unavailable = sys(state, {
      type: 'captions',
      event: { type: 'error', reason: 'video-unavailable', code: 'video_unplayable' },
    });
    expect(unavailable[0].captions).toEqual({
      phase: 'error',
      reason: 'video-unavailable',
      canRetry: true,
      code: 'video_unplayable',
    });
    expect(unavailable[0].captionIssue).toBe('video-unavailable');
    const login = sys(state, {
      type: 'captions',
      event: { type: 'error', reason: 'login-required', code: 'login_required' },
    });
    expect(login[0].captionIssue).toBe('login-required');
    expect(login[0].captions).toMatchObject({ reason: 'login-required', code: 'login_required' });
    const age = sys(state, {
      type: 'captions',
      event: { type: 'error', reason: 'age-restricted', code: 'age_check_required' },
    });
    expect(age[0].captionIssue).toBe('age-restricted');
    const noCaptions = sys(state, {
      type: 'captions',
      event: { type: 'error', reason: 'no-captions', code: 'no_caption_data' },
    });
    expect(noCaptions[0].captionIssue).toBeNull();
    expect(noCaptions[0].captions).toEqual({
      phase: 'error',
      reason: 'no-captions',
      canRetry: true,
      code: 'no_caption_data',
    });
  });

  it('auto reloads once when the webview process terminates, then shows a recoverable error', () => {
    const playing = makeState({
      lifecycle: { phase: 'ready', paused: false },
      playing: true,
      ready: true,
      reloadNonce: 2,
    });
    const [reloaded, reloadEffects] = sys(playing, {
      type: 'webviewTerminated',
      now: 5000,
      reason: 'content-process',
      timeSec: 42.6,
      playing: true,
    });
    expect(reloaded.lifecycle).toEqual({ phase: 'loading' });
    expect(reloaded.reloadNonce).toBe(3);
    expect(reloaded.reloadTarget).toBe(42.6);
    expect(reloaded.reloadPaused).toBe(false);
    expect(reloaded.playing).toBe(false);
    expect(reloaded.webviewCrash).toEqual({ count: 1, lastAt: 5000, reason: 'content-process' });
    expect(hasEffect(reloadEffects, 'reload')).toBe(true);
    expect(findEffects(reloadEffects, 'log')[0].level).toBe('warn');

    const [crashed, crashEffects] = sys(reloaded, {
      type: 'webviewTerminated',
      now: 8000,
      reason: 'render-process',
      timeSec: 43,
      playing: false,
    });
    expect(crashed.lifecycle).toEqual({
      phase: 'error',
      kind: 'crashed',
      canRetry: true,
      code: 'render-process',
    });
    expect(crashed.problem).toEqual({
      kind: 'crashed',
      retryable: true,
      code: 'render-process',
    });
    expect(crashed.webviewCrash.count).toBe(2);
    expect(hasEffect(crashEffects, 'reload')).toBe(false);
    expect(findEffects(crashEffects, 'log')[0].level).toBe('warn');
  });

  it('restores paused state and keeps fullscreen on the first crash, and resets counts after ready', () => {
    const paused = makeState({
      lifecycle: { phase: 'ready', paused: true },
      playing: false,
      fullscreen: 'landscape',
      orientationLocked: 'landscape',
    });
    const [reloaded] = sys(paused, {
      type: 'webviewTerminated',
      now: 1000,
      reason: 'content-process',
      timeSec: 0,
      playing: false,
    });
    expect(reloaded.reloadPaused).toBe(true);
    expect(reloaded.reloadTarget).toBe(0);
    expect(reloaded.fullscreen).toBe('landscape');

    const [recovered] = bridge(reloaded, { v: 1, kind: 'ready' });
    expect(recovered.webviewCrash).toEqual({ count: 0, lastAt: 0, reason: null });
    const [nextCrash, nextEffects] = sys(recovered, {
      type: 'webviewTerminated',
      now: 9000,
      reason: 'content-process',
      timeSec: 10,
      playing: false,
    });
    expect(nextCrash.lifecycle).toEqual({ phase: 'loading' });
    expect(nextCrash.webviewCrash.count).toBe(1);
    expect(hasEffect(nextEffects, 'reload')).toBe(true);

    const [expired] = sys(
      makeState({
        webviewCrash: { count: 1, lastAt: 0, reason: 'content-process' },
      }),
      {
        type: 'webviewTerminated',
        now: 120000,
        reason: 'content-process',
        timeSec: 5,
        playing: true,
      },
    );
    expect(expired.lifecycle).toEqual({ phase: 'loading' });
    expect(expired.webviewCrash.count).toBe(1);
  });

  it('exits fullscreen when repeated webview crashes enter the error state', () => {
    const first = makeState({
      fullscreen: 'landscape',
      orientationLocked: 'landscape',
    });
    const [reloaded] = sys(first, {
      type: 'webviewTerminated',
      now: 1000,
      reason: 'render-process',
      timeSec: 12,
      playing: true,
    });
    const [crashed, effects] = sys(reloaded, {
      type: 'webviewTerminated',
      now: 2000,
      reason: 'render-process',
      timeSec: 13,
      playing: true,
    });
    expect(crashed.fullscreen).toBe('exiting');
    expect(crashed.orientationLocked).toBe('portrait');
    expect(findEffects(effects, 'orientationLock')[0].orientation).toBe('portrait');
  });

  it('preserves the raw code through a network probe', () => {
    const probe = makeState({
      lifecycle: { phase: 'error', kind: 'probe', canRetry: true },
      problem: { kind: 'probe', retryable: true, code: 5 },
    });
    const [offline] = sys(probe, { type: 'networkProbe', kind: 'offline' });
    expect(offline.lifecycle).toEqual({
      phase: 'error',
      kind: 'offline',
      canRetry: true,
      code: 5,
    });
    expect(offline.problem).toEqual({ kind: 'offline', retryable: true, code: 5 });
  });
});
