export type FullscreenWindowState = {
  fullscreen: boolean;
  exiting: boolean;
  windowWidth: number;
  windowHeight: number;
};

export function isLandscapeWindow(width: number, height: number): boolean {
  return width > height;
}

/**
 * Whether the root-level fullscreen media layer should render this frame.
 * Entering fullscreen commits the fullscreen layer while the window is still
 * portrait, then asks the system to rotate. Exiting keeps the landscape layer
 * until the window has actually turned portrait, so the system snapshot never
 * catches a half-built portrait layout.
 */
export function isFullscreenLayoutActive(state: FullscreenWindowState): boolean {
  if (!state.fullscreen) return false;
  if (isLandscapeWindow(state.windowWidth, state.windowHeight)) return true;
  return !state.exiting;
}

export function shouldFinishFullscreenExit(state: FullscreenWindowState): boolean {
  return (
    state.fullscreen && state.exiting && !isLandscapeWindow(state.windowWidth, state.windowHeight)
  );
}
