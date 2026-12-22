// 播放器全屏状态与布局计算（纯函数，供 player.tsx 与单测共用）。
// 真全屏方案参考 NewPipe / LibreTube / react-native-video：
// 不旋转竖屏画面伪造全屏，而是立即切到根级全屏布局，再请求系统真实方向切换，
// 由系统旋转动画完成过渡；横屏控件作为根节点顶层覆盖层，不参与任何缩放/旋转变换。

export interface StageRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface FullscreenWindowState {
  /** 用户/播放器是否处于全屏流程中 */
  fullscreen: boolean;
  /** 是否已请求退出全屏、正在等待系统转回竖屏 */
  exiting: boolean;
  windowWidth: number;
  windowHeight: number;
}

export function isLandscapeWindow(width: number, height: number): boolean {
  return width > height;
}

/**
 * 当前这一帧是否渲染根级全屏媒体层。
 * - 进入全屏：竖屏布局提交后先切全屏媒体层（视频居中），再请求系统横屏，因此竖屏窗口下也返回 true。
 * - 横屏完成：系统窗口已是横屏，继续返回 true。
 * - 退出全屏：横屏窗口仍保持横屏全屏画面，避免系统旋转快照抓到半成品竖屏布局；
 *   等系统转回竖屏、窗口尺寸变回竖屏时立刻返回 false，切回竖屏阅读页。
 */
export function isFullscreenLayoutActive(state: FullscreenWindowState): boolean {
  if (!state.fullscreen) return false;
  if (isLandscapeWindow(state.windowWidth, state.windowHeight)) return true;
  return !state.exiting;
}

/** 退出流程是否已经完成系统转回竖屏，可以清理 fullscreen 状态。 */
export function shouldFinishFullscreenExit(state: FullscreenWindowState): boolean {
  return (
    state.fullscreen &&
    state.exiting &&
    !isLandscapeWindow(state.windowWidth, state.windowHeight)
  );
}