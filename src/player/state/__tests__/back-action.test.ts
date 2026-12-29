import { decidePlayerBack } from '../backAction';
import { makeState } from './helpers';

describe('decidePlayerBack（播放器返回键优先级）', () => {
  it('竖屏无弹层时退出播放器', () => {
    expect(decidePlayerBack(makeState(), false)).toEqual({ kind: 'leave' });
  });

  it('全屏时先退出全屏', () => {
    const state = makeState({
      fullscreen: 'landscape',
      window: { width: 800, height: 400 },
    });
    expect(decidePlayerBack(state, false)).toEqual({ kind: 'toggleFullscreen' });
  });

  it('查词卡片优先级最高，即使同时有 MorePanel 子面板', () => {
    const state = makeState({
      sheets: { main: true, more: 'style', rate: false, quality: false, modeMenu: false },
    });
    expect(decidePlayerBack(state, true)).toEqual({ kind: 'closeWordLookup' });
  });

  it('MorePanel 子面板先回到主面板而不是直接关闭', () => {
    const state = makeState({
      sheets: { main: true, more: 'scroll', rate: false, quality: false, modeMenu: false },
    });
    expect(decidePlayerBack(state, false)).toEqual({ kind: 'openMorePanel', panel: 'main' });
  });

  it('MorePanel 主面板按返回关闭整个面板', () => {
    const state = makeState({
      sheets: { main: true, more: 'main', rate: false, quality: false, modeMenu: false },
    });
    expect(decidePlayerBack(state, false)).toEqual({ kind: 'closeSheet', sheet: 'main' });
  });

  it('独立 Sheet 按活动层级关闭（quality > rate > modeMenu > main）', () => {
    expect(
      decidePlayerBack(
        makeState({
          sheets: { main: true, more: 'main', rate: true, quality: true, modeMenu: true },
        }),
        false,
      ),
    ).toEqual({ kind: 'closeSheet', sheet: 'quality' });
    expect(
      decidePlayerBack(
        makeState({
          sheets: { main: false, more: null, rate: true, quality: false, modeMenu: true },
        }),
        false,
      ),
    ).toEqual({ kind: 'closeSheet', sheet: 'rate' });
    expect(
      decidePlayerBack(
        makeState({
          sheets: { main: false, more: null, rate: false, quality: false, modeMenu: true },
        }),
        false,
      ),
    ).toEqual({ kind: 'closeSheet', sheet: 'modeMenu' });
  });

  it('关闭弹层后返回才退出播放器', () => {
    const state = makeState({
      sheets: { main: false, more: null, rate: false, quality: false, modeMenu: false },
      fullscreen: 'portrait',
    });
    expect(decidePlayerBack(state, false)).toEqual({ kind: 'leave' });
  });
});
