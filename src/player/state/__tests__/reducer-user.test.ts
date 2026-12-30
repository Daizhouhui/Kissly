import { DEFAULT_SETTINGS, applySettingsPatch, clampSubtitleRange } from '../../../core/settings';
import { findEffects, hasEffect, makeState, user } from './helpers';

describe('user actions', () => {
  it('plays, pauses and toggles', () => {
    const [playing, playEffects] = user(makeState(), { kind: 'play' });
    expect(playing.playing).toBe(true);
    expect(playing.lifecycle).toEqual({ phase: 'ready', paused: false });
    expect(findEffects(playEffects, 'send')[0].command.cmd).toBe('play');
    expect(findEffects(playEffects, 'armTimer').map((effect) => effect.id)).toContain(
      'controlsHide',
    );
    const [paused, pauseEffects] = user(playing, { kind: 'pause' });
    expect(paused.playing).toBe(false);
    expect(paused.lifecycle).toEqual({ phase: 'ready', paused: true });
    expect(paused.controlsVisible).toBe(true);
    expect(hasEffect(pauseEffects, 'flushHistory')).toBe(true);
    expect(findEffects(pauseEffects, 'clearTimer').map((effect) => effect.id)).toContain(
      'controlsHide',
    );
    const [toggled, toggleEffects] = user(paused, { kind: 'toggle' });
    expect(toggled).toBe(paused);
    expect(findEffects(toggleEffects, 'send')[0].command.cmd).toBe('toggle');
  });

  it('does not arm controls hide while a sheet is open', () => {
    const state = makeState({ sheets: { ...makeState().sheets, quality: true } });
    const [, effects] = user(state, { kind: 'play' });
    expect(findEffects(effects, 'armTimer').map((effect) => effect.id)).not.toContain(
      'controlsHide',
    );
  });

  it('previews, commits and cancels seeks', () => {
    const [preview, previewEffects] = user(makeState(), { kind: 'seekPreview', target: 12 });
    expect(preview.seek).toBe('previewing');
    expect(preview.pendingSeekTarget).toBe(12);
    expect(preview.controlsVisible).toBe(true);
    expect(findEffects(previewEffects, 'clearTimer').map((effect) => effect.id)).toContain(
      'controlsHide',
    );
    const [commit, commitEffects] = user(preview, { kind: 'seekCommit', target: 12 });
    expect(commit.seek).toBe('committing');
    expect(commit.pendingSeekTarget).toBe(12);
    expect(findEffects(commitEffects, 'send')[0].command).toEqual({ v: 1, cmd: 'seek', toSec: 12 });
    expect(findEffects(commitEffects, 'armTimer').map((effect) => effect.id)).toContain(
      'seekSettle',
    );
    const [cancel, cancelEffects] = user(commit, { kind: 'seekCancel' });
    expect(cancel.seek).toBe('idle');
    expect(cancel.pendingSeekTarget).toBeNull();
    expect(hasEffect(cancelEffects, 'clearPreview')).toBe(true);
  });

  it('opens and closes sheets', () => {
    const [main, mainEffects] = user(makeState(), { kind: 'openSheet', sheet: 'main' });
    expect(main.sheets).toEqual({
      main: true,
      more: 'main',
      rate: false,
      quality: false,
      modeMenu: false,
    });
    expect(findEffects(mainEffects, 'clearTimer').map((effect) => effect.id)).toContain(
      'controlsHide',
    );
    const [more] = user(main, { kind: 'openSheet', sheet: 'more' });
    expect(more.sheets.main).toBe(true);
    expect(more.sheets.more).toBe('main');
    const [quality, qualityEffects] = user(main, { kind: 'openSheet', sheet: 'quality' });
    expect(quality.sheets).toEqual({
      main: false,
      more: null,
      rate: false,
      quality: true,
      modeMenu: false,
    });
    expect(findEffects(qualityEffects, 'send')[0].command.cmd).toBe('qualities');
    const [rate] = user(quality, { kind: 'openSheet', sheet: 'rate' });
    expect(rate.sheets.rate).toBe(true);
    const [mode] = user(rate, { kind: 'openSheet', sheet: 'modeMenu' });
    expect(mode.sheets.modeMenu).toBe(true);
    const [closedRate] = user(mode, { kind: 'closeSheet', sheet: 'rate' });
    expect(closedRate.sheets.rate).toBe(false);
    const [closedMain] = user(main, { kind: 'closeSheet', sheet: 'main' });
    expect(closedMain.sheets.main).toBe(false);
    expect(closedMain.sheets.more).toBeNull();
    const [closedAll] = user(mode, { kind: 'closeSheet' });
    expect(closedAll.sheets).toEqual({
      main: false,
      more: null,
      rate: false,
      quality: false,
      modeMenu: false,
    });
    const [panel] = user(mode, { kind: 'openMorePanel', panel: 'style' });
    expect(panel.sheets).toEqual({
      main: true,
      more: 'style',
      rate: false,
      quality: false,
      modeMenu: false,
    });
  });

  it('sets manual and global quality and clamps rate', () => {
    const [manual, manualEffects] = user(makeState(), { kind: 'setQuality', pref: 'hd1080' });
    expect(manual.quality.manualPref).toBe('hd1080');
    expect(manual.quality.switching).toBe(true);
    expect(manual.sheets.quality).toBe(false);
    expect(findEffects(manualEffects, 'send')[0].command).toEqual({
      v: 1,
      cmd: 'quality',
      pref: 'hd1080',
    });
    const [auto] = user(manual, { kind: 'setQuality', pref: 'auto' });
    expect(auto.quality.manualPref).toBeNull();
    const [global, globalEffects] = user(makeState(), { kind: 'setQualityGlobal', pref: 'hd720' });
    expect(global.quality.globalPref).toBe('hd720');
    expect(global.quality.manualPref).toBeNull();
    expect(hasEffect(globalEffects, 'saveQualityPref')).toBe(true);
    expect(findEffects(globalEffects, 'send')[0].command).toEqual({
      v: 1,
      cmd: 'qualitySettings',
      pref: 'hd720',
    });
    const [rate, rateEffects] = user(makeState(), { kind: 'rate', rate: 5 });
    expect(rate.rate).toBe(2);
    expect(rate.sheets.rate).toBe(false);
    expect(findEffects(rateEffects, 'send')[0].command).toEqual({ v: 1, cmd: 'rate', rate: 2 });
    expect(user(makeState(), { kind: 'rate', rate: 0.1 })[0].rate).toBe(0.5);
    expect(user(makeState(), { kind: 'rate', rate: Number.NaN })[0].rate).toBe(1);
  });

  it('starts and cancels sleep timers', () => {
    const [timed, timedEffects] = user(makeState(), { kind: 'startSleep', preset: 10 }, 1000);
    expect(timed.sleepTimer).toEqual({ preset: 10, deadlineAt: 601000 });
    expect(timed.notice?.tone).toBe('success');
    expect(timed.sheets.main).toBe(false);
    expect(findEffects(timedEffects, 'armTimer').map((effect) => effect.id)).toContain('sleepTick');
    const [endOfVideo, endEffects] = user(
      makeState(),
      { kind: 'startSleep', preset: 'end-of-video' },
      1000,
    );
    expect(endOfVideo.sleepTimer).toEqual({ preset: 'end-of-video', deadlineAt: null });
    expect(endOfVideo.notice?.key).toBe('notices.sleepSetEnd');
    expect(findEffects(endEffects, 'clearTimer').map((effect) => effect.id)).toContain('sleepTick');
    const [cancelled, cancelEffects] = user(timed, { kind: 'cancelSleep' });
    expect(cancelled.sleepTimer).toEqual({ preset: null, deadlineAt: null });
    expect(cancelled.notice?.key).toBe('notices.sleepCancelled');
    expect(findEffects(cancelEffects, 'clearTimer').map((effect) => effect.id)).toContain(
      'sleepTick',
    );
  });

  it('enters, reveals, toggles, advances and exits precision mode', () => {
    const [entered, enterEffects] = user(makeState(), {
      kind: 'precisionEnter',
      cueIndex: 2,
      range: { start: 1, end: 2 },
    });
    expect(entered.precision).toEqual({
      cueIndex: 2,
      pass: 1,
      totalPasses: 2,
      blind: true,
      revealed: false,
      translationVisible: false,
      elapsedMs: 0,
      range: { start: 1, end: 2 },
    });
    expect(entered.playing).toBe(true);
    expect(findEffects(enterEffects, 'send').map((effect) => effect.command.cmd)).toEqual([
      'play',
      'seek',
      'pauseAt',
    ]);
    expect(findEffects(enterEffects, 'armTimer').map((effect) => effect.id)).toContain(
      'precisionTick',
    );
    const [revealed] = user(entered, { kind: 'precisionReveal' });
    expect(revealed.precision?.revealed).toBe(true);
    expect(revealed.precision?.translationVisible).toBe(false);
    const [toggled] = user(revealed, { kind: 'precisionToggleTranslation' });
    expect(toggled.precision?.translationVisible).toBe(true);
    const [advanced, advanceEffects] = user(toggled, {
      kind: 'precisionAdvance',
      cueIndex: 3,
      range: { start: 3, end: 4 },
      nextCueIndex: 4,
      nextRange: { start: 5, end: 6 },
    });
    expect(advanced.precision?.cueIndex).toBe(3);
    expect(advanced.precision?.pass).toBe(1);
    expect(advanced.precision?.range).toEqual({ start: 3, end: 4 });
    expect(advanced.precision?.elapsedMs).toBe(0);
    expect(findEffects(advanceEffects, 'send').map((effect) => effect.command.cmd)).toEqual([
      'play',
      'seek',
      'pauseAt',
    ]);
    const [exited, exitEffects] = user(advanced, { kind: 'precisionExit' });
    expect(exited.precision).toBeNull();
    expect(findEffects(exitEffects, 'send')[0].command).toEqual({
      v: 1,
      cmd: 'pauseAt',
      endSec: -1,
    });
    expect(findEffects(exitEffects, 'clearTimer').map((effect) => effect.id)).toEqual([
      'precisionTick',
      'precisionRepeat',
    ]);
  });

  it('reveals translation on tap when configured', () => {
    const settings = applySettingsPatch(DEFAULT_SETTINGS, {
      subtitle: { ...DEFAULT_SETTINGS.subtitle, listeningTranslationMode: 'tap' },
    });
    const [entered] = user(makeState({ settings }), {
      kind: 'precisionEnter',
      cueIndex: 0,
      range: null,
    });
    expect(entered.precision?.translationVisible).toBe(false);
    const [revealed] = user(entered, { kind: 'precisionReveal' });
    expect(revealed.precision?.translationVisible).toBe(true);
  });

  it('ignores precision actions outside precision mode', () => {
    const state = makeState();
    expect(user(state, { kind: 'precisionReveal' })[0]).toBe(state);
    expect(user(state, { kind: 'precisionToggleTranslation' })[0]).toBe(state);
    expect(
      user(state, {
        kind: 'precisionAdvance',
        cueIndex: 1,
        range: null,
        nextCueIndex: null,
        nextRange: null,
      })[0],
    ).toBe(state);
  });

  it('toggles and repeats sentence loops', () => {
    const [on, onEffects] = user(makeState(), {
      kind: 'toggleLoopSentence',
      range: { start: 1, end: 2 },
    });
    expect(on.loopSentence).toBe(true);
    expect(findEffects(onEffects, 'send')[0].command).toEqual({ v: 1, cmd: 'pauseAt', endSec: 2 });
    const [off, offEffects] = user(on, { kind: 'toggleLoopSentence', range: { start: 1, end: 2 } });
    expect(off.loopSentence).toBe(false);
    expect(findEffects(offEffects, 'send')[0].command).toEqual({
      v: 1,
      cmd: 'pauseAt',
      endSec: -1,
    });
    const [repeat, repeatEffects] = user(on, { kind: 'loopRepeat', range: { start: 1, end: 2 } });
    expect(repeat.playing).toBe(true);
    expect(findEffects(repeatEffects, 'send').map((effect) => effect.command.cmd)).toEqual([
      'seek',
      'play',
      'pauseAt',
    ]);
    expect(user(off, { kind: 'loopRepeat', range: { start: 1, end: 2 } })[0]).toBe(off);
    expect(user(on, { kind: 'loopRepeat', range: null })[0]).toBe(on);
  });

  it('patches settings and updates derived state', () => {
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
    const [next, effects] = user(state, {
      kind: 'patchSettings',
      patch: {
        keepAwake: false,
        subtitle: { ...state.settings.subtitle, mode: 'original', repeatCount: 4 },
      },
    });
    expect(next.settings.keepAwake).toBe(false);
    expect(next.keepAwakeEnabled).toBe(false);
    expect(next.showTranslation).toBe(false);
    expect(next.precision?.totalPasses).toBe(4);
    expect(hasEffect(effects, 'patchSettings')).toBe(true);
    expect(findEffects(effects, 'send')[0].command).toEqual({
      v: 1,
      cmd: 'gestures',
      enabled: false,
    });
    expect(findEffects(effects, 'keepAwake')[0].enabled).toBe(false);
  });

  it('sets subtitle mode and landscape position', () => {
    const [mode, modeEffects] = user(makeState(), { kind: 'setSubtitleMode', mode: 'original' });
    expect(mode.settings.subtitle.mode).toBe('original');
    expect(mode.showTranslation).toBe(false);
    expect(mode.sheets.modeMenu).toBe(false);
    expect(findEffects(modeEffects, 'patchSettings')[0].patch).toEqual({
      subtitle: { mode: 'original' },
    });
    const positionCases: Array<[number, number]> = [
      [2, 1],
      [-1, 0],
      [0, 0],
      [0.5, 0.5],
    ];
    for (const [input, expected] of positionCases) {
      const [state, effects] = user(makeState(), {
        kind: 'setSubtitlePosition',
        value: input,
      });
      expect(state.settings.subtitle.landscapePosition).toBe(expected);
      expect(state.settings.subtitle.landscapePosition).toBe(
        clampSubtitleRange('landscapePosition', input, 1),
      );
      expect(findEffects(effects, 'patchSettings')[0].patch).toEqual({
        subtitle: { landscapePosition: expected },
      });
    }
    const [clamped] = user(makeState(), { kind: 'setSubtitlePosition', value: Number.NaN });
    expect(clamped.settings.subtitle.landscapePosition).toBe(1);
  });

  it('retries loading and reloads captions when needed', () => {
    const state = makeState({ captionIssue: 'offline', reloadNonce: 2, fullscreen: 'landscape' });
    const [next, effects] = user(state, { kind: 'retry' });
    expect(next.lifecycle).toEqual({ phase: 'loading' });
    expect(next.reloadNonce).toBe(3);
    expect(next.captionIssue).toBeNull();
    expect(next.problem).toBeNull();
    expect(next.seek).toBe('idle');
    expect(next.translationOffline).toBe(false);
    expect(hasEffect(effects, 'reload')).toBe(true);
    expect(findEffects(effects, 'loadCaptions')[0].force).toBe(false);
    expect(findEffects(effects, 'armTimer').map((effect) => effect.id)).toContain('loadTimeout');
    const [, noCaptionEffects] = user(makeState(), { kind: 'retry' });
    expect(hasEffect(noCaptionEffects, 'loadCaptions')).toBe(false);
  });

  it('cycles fullscreen through entering, landscape, exiting and portrait', () => {
    const [entering, enterEffects] = user(makeState(), { kind: 'toggleFullscreen' });
    expect(entering.fullscreen).toBe('entering');
    expect(entering.orientationLocked).toBe('landscape');
    expect(entering.systemBarsHidden).toBe(true);
    expect(findEffects(enterEffects, 'armTimer').map((effect) => effect.id)).toContain(
      'enterFallback',
    );
    const [cancelled, cancelEffects] = user(entering, { kind: 'toggleFullscreen' });
    expect(cancelled.fullscreen).toBe('portrait');
    expect(cancelled.orientationLocked).toBeNull();
    expect(cancelled.systemBarsHidden).toBe(false);
    expect(findEffects(cancelEffects, 'orientationLock')[0].orientation).toBe('portrait');
    const landscape = makeState({ fullscreen: 'landscape', orientationLocked: 'landscape' });
    const [exiting, exitEffects] = user(landscape, { kind: 'toggleFullscreen' });
    expect(exiting.fullscreen).toBe('exiting');
    expect(exiting.orientationLocked).toBe('portrait');
    expect(findEffects(exitEffects, 'armTimer').map((effect) => effect.id)).toContain(
      'exitFallback',
    );
    const exitingState = makeState({ fullscreen: 'exiting', orientationLocked: 'portrait' });
    const [back, backEffects] = user(exitingState, { kind: 'toggleFullscreen' });
    expect(back.fullscreen).toBe('landscape');
    expect(back.orientationLocked).toBe('landscape');
    expect(findEffects(backEffects, 'orientationLock')[0].orientation).toBe('landscape');
  });

  it('dispatches misc effects and state updates', () => {
    const state = makeState({ activeCueIndex: 4 });
    expect(findEffects(user(state, { kind: 'toggleFavorite' })[1], 'toggleFavorite')).toHaveLength(
      1,
    );
    expect(
      findEffects(user(state, { kind: 'toggleCueFavorite' })[1], 'toggleCueFavorite')[0].cueIndex,
    ).toBe(4);
    expect(user(state, { kind: 'toggleTranslation' })[0].showTranslation).toBe(false);
    const [activity, activityEffects] = user(makeState({ playing: true, controlsVisible: false }), {
      kind: 'controlsActivity',
    });
    expect(activity.controlsVisible).toBe(true);
    expect(activity.controlsActivity).toBe(1);
    expect(findEffects(activityEffects, 'armTimer').map((effect) => effect.id)).toContain(
      'controlsHide',
    );
    expect(findEffects(user(state, { kind: 'audioTrack', id: 'x' })[1], 'send')[0].command).toEqual(
      {
        v: 1,
        cmd: 'audioTrack',
        id: 'x',
      },
    );
    const [retryCaptions, retryEffects] = user(state, { kind: 'retryCaptions' });
    expect(retryCaptions.captions).toEqual({ phase: 'loading', source: 'remote' });
    expect(findEffects(retryEffects, 'loadCaptions')[0].force).toBe(true);
    const [retranslate, retranslateEffects] = user(state, { kind: 'retranslate' });
    expect(retranslate.captions).toEqual({ phase: 'loading', source: 'remote' });
    expect(findEffects(retranslateEffects, 'loadCaptions')[0].force).toBe(true);
    const [, leaveEffects] = user(state, { kind: 'leave' });
    expect(leaveEffects.map((effect) => effect.type)).toEqual([
      'flushHistory',
      'stopTranslation',
      'leave',
    ]);
    expect(user(state, { kind: 'followTranscript' })[0]).toMatchObject({
      followingTranscript: true,
      pinnedCueIndex: null,
    });
    expect(user(state, { kind: 'manualScroll' })[0].followingTranscript).toBe(false);
    const [tapped, tapEffects] = user(state, { kind: 'tapCue', index: 4, startSec: 12 });
    expect(tapped.pinnedCueIndex).toBe(4);
    expect(tapped.followingTranscript).toBe(false);
    expect(tapped.playing).toBe(true);
    expect(findEffects(tapEffects, 'send')[0].command).toEqual({ v: 1, cmd: 'seek', toSec: 12.01 });
    expect(findEffects(user(state, { kind: 'share' })[1], 'share')).toHaveLength(1);
    expect(
      findEffects(user(state, { kind: 'openExternal', url: 'https://x' })[1], 'openExternal')[0]
        .url,
    ).toBe('https://x');
    expect(
      findEffects(
        user(state, { kind: 'openExternalSettings', target: 'vocabulary' })[1],
        'openExternalSettings',
      )[0].target,
    ).toBe('vocabulary');
    expect(findEffects(user(state, { kind: 'exportPdf' })[1], 'exportPdf')).toHaveLength(1);
    const withNotice = makeState({
      notice: { id: 3, tone: 'info', key: 'notices.sleepCancelled' },
    });
    expect(user(withNotice, { kind: 'dismissNotice', id: 3 })[0].notice).toBeNull();
    expect(user(withNotice, { kind: 'dismissNotice', id: 4 })[0]).toBe(withNotice);
  });
});
