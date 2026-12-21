// 播放器全屏几何计算（纯函数，供 player.tsx / VideoStage.tsx 与单测共用）。
// 方案：WebView 恒定按“横屏全屏尺寸”布局，竖屏时用缩放+居中裁剪露出 16:9 区域；
// 进入全屏时不旋转系统窗口，而是对播放层容器做 translate / rotate 90° / scale 变换。

export interface StageRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface StageTransform {
  translateX: number;
  translateY: number;
  rotateDeg: number;
  scale: number;
}

export interface WebViewLayout {
  width: number;
  height: number;
  left: number;
  top: number;
  scale: number;
}

export interface FakeCanvasLayout {
  width: number;
  height: number;
  left: number;
  top: number;
}

function clamp01(value: number): number {
  'worklet';
  if (!Number.isFinite(value)) return 0;
  if (value <= 0) return 0;
  if (value >= 1) return 1;
  return value;
}

/**
 * 竖屏坐标系下播放层容器的全屏变换。
 * progress = 0 为竖屏原位；progress = 1 为旋转 90° 后铺满屏幕（16:9 等比居中）。
 */
export function stageFullscreenTransform(
  rect: StageRect,
  screenW: number,
  screenH: number,
  progress: number
): StageTransform {
  'worklet';
  const p = clamp01(progress);
  if (
    !rect ||
    rect.width <= 0 ||
    rect.height <= 0 ||
    screenW <= 0 ||
    screenH <= 0
  ) {
    return { translateX: 0, translateY: 0, rotateDeg: 0, scale: 1 };
  }
  // 旋转 90° 后，容器短边（布局高度）贴齐屏幕宽，长边（布局宽度）变为竖向高度。
  const targetScale = screenW / rect.height;
  const dx = screenW / 2 - (rect.x + rect.width / 2);
  const dy = screenH / 2 - (rect.y + rect.height / 2);
  return {
    translateX: dx * p,
    translateY: dy * p,
    rotateDeg: 90 * p,
    scale: 1 + (targetScale - 1) * p,
  };
}

/**
 * 恒定尺寸 WebView 在播放区内的布局参数：
 * WebView 始终按横屏全屏尺寸（landscapeW × landscapeH）布局，
 * 再按播放区高度缩放并居中，由播放区 overflow:hidden 裁掉两侧多余部分。
 */
export function stageWebViewLayout(
  stageW: number,
  stageH: number,
  landscapeW: number,
  landscapeH: number
): WebViewLayout {
  if (stageW <= 0 || stageH <= 0 || landscapeW <= 0 || landscapeH <= 0) {
    return { width: landscapeW, height: landscapeH, left: 0, top: 0, scale: 1 };
  }
  return {
    width: landscapeW,
    height: landscapeH,
    left: (stageW - landscapeW) / 2,
    top: (stageH - landscapeH) / 2,
    scale: stageH / landscapeH,
  };
}

/**
 * 伪横屏覆盖层画布（承载横屏控制栏/字幕/手势）：在竖屏坐标系里居中并顺时针旋转 90°，
 * 旋转后正好覆盖整个屏幕。返回的是旋转前的布局矩形。
 */
export function fakeCanvasLayout(screenW: number, screenH: number): FakeCanvasLayout {
  return {
    width: screenH,
    height: screenW,
    left: (screenW - screenH) / 2,
    top: (screenH - screenW) / 2,
  };
}

/**
 * 竖屏屏幕坐标 → 伪横屏画布局部坐标（画布顺时针旋转 90°，覆盖整屏）。
 * 映射关系：canvas u = screen y；canvas v = screenW - screen x。
 */
export function screenPointToCanvasPoint(
  x: number,
  y: number,
  screenW: number,
  _screenH: number
): { x: number; y: number } {
  return { x: y, y: screenW - x };
}

/** 伪横屏下安全区映射：画布顶部对应屏幕右侧，左侧对应屏幕顶部（顺时针 90°）。 */
export function fakeCanvasInsets(insets: {
  top: number;
  bottom: number;
  left: number;
  right: number;
}) {
  return {
    top: insets.right,
    bottom: insets.left,
    left: insets.top,
    right: insets.bottom,
  };
}