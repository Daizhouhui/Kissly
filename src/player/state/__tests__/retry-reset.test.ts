import { findEffects, makeState, user } from './helpers';

describe('retry 会话状态复位（C-04）', () => {
  it('清空精听/循环句/睡眠定时/弹层/音轨/字幕收藏等临时状态并清理定时器', () => {
    const state = makeState({
      precision: {
        cueIndex: 3,
        pass: 1,
        totalPasses: 2,
        blind: true,
        revealed: false,
        translationVisible: false,
        elapsedMs: 1200,
        range: { start: 10, end: 14 },
      },
      loopSentence: true,
      loopRange: { start: 10, end: 14 },
      sleepTimer: { preset: 15, deadlineAt: 5000 },
      sheets: { main: true, more: 'style', rate: false, quality: false, modeMenu: false },
      audioTracks: [{ id: 'en', name: 'English' }],
      currentAudioTrackId: 'en',
      audioTracksAttempts: 2,
      cueFavorite: true,
      notice: { id: 1, tone: 'info', key: 'notices.sleepSet' },
    });
    const [next, effects] = user(state, { kind: 'retry' });
    expect(next.lifecycle).toEqual({ phase: 'loading' });
    expect(next.precision).toBeNull();
    expect(next.loopSentence).toBe(false);
    expect(next.loopRange).toBeNull();
    expect(next.sleepTimer).toEqual({ preset: null, deadlineAt: null });
    expect(next.sheets).toEqual({
      main: false,
      more: null,
      rate: false,
      quality: false,
      modeMenu: false,
    });
    expect(next.audioTracks).toEqual([]);
    expect(next.currentAudioTrackId).toBeNull();
    expect(next.audioTracksAttempts).toBe(0);
    expect(next.cueFavorite).toBe(false);
    expect(next.notice).toBeNull();
    expect(next.reloadNonce).toBe(state.reloadNonce + 1);
    expect(findEffects(effects, 'reload')).toHaveLength(1);
    expect(findEffects(effects, 'clearTimer').map((effect) => effect.id)).toEqual(
      expect.arrayContaining([
        'controlsHide',
        'precisionTick',
        'precisionRepeat',
        'sleepTick',
        'seekSettle',
        'audioTracks',
      ]),
    );
  });
});
