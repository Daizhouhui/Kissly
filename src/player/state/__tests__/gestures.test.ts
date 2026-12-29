import { decideGestures, type DecideGesturesInput } from '../gestures';

const base: DecideGesturesInput = {
  gesturesEnabled: true,
  side: 'center',
  lastTapAt: 0,
  lastTapSide: 'center',
  now: 1000,
  movedDy: 0,
  holdMs: 100,
  playing: true,
  adPlaying: false,
  controlsOpen: false,
};

describe('decideGestures 弹层拦截（C-12）', () => {
  it('任意弹层打开时返回 none，不触发播放切换/快进/控制栏', () => {
    expect(decideGestures({ ...base, sheetOpen: true })).toBe('none');
    expect(
      decideGestures({
        ...base,
        sheetOpen: true,
        side: 'right',
        lastTapAt: 900,
        lastTapSide: 'right',
      }),
    ).toBe('none');
    expect(decideGestures({ ...base, sheetOpen: true, holdMs: 600 })).toBe('none');
    expect(decideGestures({ ...base, sheetOpen: false })).toBe('togglePlay');
  });
});
