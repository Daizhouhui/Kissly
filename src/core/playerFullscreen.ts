// 播放器伪全屏几何与动画进度计算（纯函数，供 player.tsx / VideoStage.tsx 与单测共用）。
// 不旋转系统窗口：视频层保持竖屏时的 16:9 布局尺寸不变，只用 translate / rotate 90° / scale
// 把它连续变换为铺满屏幕的横屏画面；横屏 UI 挂载在同一变换层内并反向补偿缩放，静止时 1:1 清晰渲染。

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
  radius: number;
}

export interface LandscapeCanvasLayout {
  /** 横屏虚拟画布宽度（= 竖屏窗口高度） */
  width: number;
  /** 横屏虚拟画布高度（= 竖屏窗口宽度） */
  height: number;
  /** 相对播放层左上角的布局偏移 */
  left: number;
  top: number;
  /** 反向补偿缩放，使最终全局缩放回到 1:1 */
  scale: number;
  /** 播放层覆盖整屏所需的目标缩放 */
  coverScale: number;
}

export interface FakeCanvasLayout {
  width: number;
  height: number;
  left: number;
  top: number;
}

export const FULLSCREEN_VIDEO_RADIUS = 14;
export const FULLSCREEN_EXPAND_END = 0.22;
export const FULLSCREEN_ROTATE_START = FULLSCREEN_EXPAND_END;
export const FULLSCREEN_BACKDROP_END = 0.12;
export const FULLSCREEN_CHROME_START = 0.18;
export const FULLSCREEN_CHROME_END = 0.52;

function clamp01(value: number): number {
  'worklet';
  if (!Number.isFinite(value)) return 0;
  if (value <= 0) return 0;
  if (value >= 1) return 1;
  return value;
}

function smoothstep01(value: number): number {
  'worklet';
  const t = clamp01(value);
  return t * t * (3 - 2 * t);
}

export function fullscreenCoverScale(
  rect: StageRect,
  screenW: number,
  screenH: number
): number {
  'worklet';
  if (
    !rect ||
    rect.width <= 0 ||
    rect.height <= 0 ||
    screenW <= 0 ||
    screenH <= 0
  ) {
    return 1;
  }
  // 旋转 90° 后，布局宽度映射到屏幕高度，布局高度映射到屏幕宽度。
  // 取两者较大值，保证视频层旋转后覆盖整块屏幕，不出现黑边。
  return Math.max(screenW / rect.height, screenH / rect.width);
}

export function fullscreenContainScale(
  rect: StageRect,
  screenW: number,
  screenH: number
): number {
  'worklet';
  if (
    !rect ||
    rect.width <= 0 ||
    rect.height <= 0 ||
    screenW <= 0 ||
    screenH <= 0
  ) {
    return 1;
  }
  // 真横屏窗口尺寸为 screenH × screenW；完整显示 16:9 视频，两侧留黑，不做裁切。
  return Math.min(screenH / rect.width, screenW / rect.height);
}

/**
 * 伪全屏播放层变换（竖屏坐标系，围绕播放层中心）。
 * progress: 0 竖屏原位；0.22 前先居中放大为满宽 16:9 卡片；随后顺时针旋转 90° 并放大铺满。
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
    return {
      translateX: 0,
      translateY: 0,
      rotateDeg: 0,
      scale: 1,
      radius: FULLSCREEN_VIDEO_RADIUS,
    };
  }

  const expand = smoothstep01(p / FULLSCREEN_EXPAND_END);
  const rotateProgress = clamp01(
    (p - FULLSCREEN_ROTATE_START) / (1 - FULLSCREEN_ROTATE_START)
  );
  const fitScale = screenW / rect.width;
  const coverScale = fullscreenCoverScale(rect, screenW, screenH);

  const scale =
    p <= FULLSCREEN_EXPAND_END
      ? 1 + (fitScale - 1) * expand
      : fitScale +
        (coverScale - fitScale) * ((p - FULLSCREEN_EXPAND_END) / (1 - FULLSCREEN_EXPAND_END));

  const dx = screenW / 2 - (rect.x + rect.width / 2);
  const dy = screenH / 2 - (rect.y + rect.height / 2);
  const radius = FULLSCREEN_VIDEO_RADIUS * (1 - smoothstep01((p - 0.08) / 0.24));

  return {
    translateX: dx * expand,
    translateY: dy * expand,
    rotateDeg: 90 * rotateProgress,
    scale,
    radius,
  };
}

export function stageBackdropOpacity(progress: number): number {
  'worklet';
  return smoothstep01(clamp01(progress) / FULLSCREEN_BACKDROP_END);
}

/**
 * 退出全屏时竖屏阅读页的同步反向旋转：整页从 90° / 覆盖缩放回到 0° / 1x。
 * 注意不是绕页面自身中心转，而是按“视频槽位中心”对齐播放层：
 * 播放层在 progress=1 时覆盖整屏，所以阅读页必须整体平移，让槽位中心和播放层中心重合，
 * 这样旋转过程中视频始终严丝合缝地嵌在阅读页的槽位里（无黑块、无错位）。
 * progress <= 0.22 后与展开阶段同步：槽位从屏幕中心滑回原来的视频槽位。
 */
export function portraitExitTransform(
  rect: StageRect,
  screenW: number,
  screenH: number,
  progress: number
): { rotateDeg: number; scale: number; translateX: number; translateY: number } {
  'worklet';
  const p = clamp01(progress);
  if (
    !rect ||
    rect.width <= 0 ||
    rect.height <= 0 ||
    screenW <= 0 ||
    screenH <= 0
  ) {
    return { rotateDeg: 0, scale: 1, translateX: 0, translateY: 0 };
  }
  const expand = smoothstep01(p / FULLSCREEN_EXPAND_END);
  const rot = clamp01(
    (p - FULLSCREEN_EXPAND_END) / (1 - FULLSCREEN_EXPAND_END)
  );
  const fitScale = screenW / rect.width;
  const coverScale = fullscreenCoverScale(rect, screenW, screenH);
  const scale =
    p <= FULLSCREEN_EXPAND_END
      ? 1 + (fitScale - 1) * expand
      : fitScale +
        (coverScale - fitScale) *
          ((p - FULLSCREEN_EXPAND_END) / (1 - FULLSCREEN_EXPAND_END));
  // 视频槽位中心相对屏幕中心的偏移（竖屏坐标系，y 向下）。
  const dx = rect.x + rect.width / 2 - screenW / 2;
  const dy = rect.y + rect.height / 2 - screenH / 2;
  const rad = (rot * Math.PI) / 2;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  // 顺时针旋转后的槽位中心偏移（未缩放）。
  const rx = dx * cos - dy * sin;
  const ry = dx * sin + dy * cos;
  // 页面中心在屏幕中心，缩放/旋转会把槽位中心从原位 d 带走；整体平移后
// 让槽位中心始终落在播放层中心（展开阶段从原位滑到屏幕中心，之后停在屏幕中心）。
  return {
    rotateDeg: 90 * rot,
    scale,
    translateX: dx * (1 - expand) - scale * rx,
    translateY: dy * (1 - expand) - scale * ry,
  };
}

export function stageChromeOpacity(progress: number): number {
  'worklet';
  const t = clamp01(
    (clamp01(progress) - FULLSCREEN_CHROME_START) /
      (FULLSCREEN_CHROME_END - FULLSCREEN_CHROME_START)
  );
  return smoothstep01(t);
}

/**
 * 播放层内部的横屏 UI 画布布局。
 * 布局尺寸为横屏真实尺寸（screenH × screenW），中心与播放层中心重合；
 * 通过 scale = 1/coverScale 抵消外层播放层的最终缩放，静止横屏时不变形、不裁切。
 */
export function landscapeCanvasLayout(
  rect: StageRect,
  screenW: number,
  screenH: number
): LandscapeCanvasLayout {
  'worklet';
  const width = Math.max(0, screenH);
  const height = Math.max(0, screenW);
  if (
    !rect ||
    rect.width <= 0 ||
    rect.height <= 0 ||
    screenW <= 0 ||
    screenH <= 0
  ) {
    return { width, height, left: 0, top: 0, scale: 1, coverScale: 1 };
  }
  const coverScale = fullscreenCoverScale(rect, screenW, screenH);
  return {
    width,
    height,
    left: (rect.width - width) / 2,
    top: (rect.height - height) / 2,
    scale: 1 / coverScale,
    coverScale,
  };
}

/**
 * 真横屏（完整显示视频、两侧留黑）下的横屏 UI 画布布局。
 * 布局尺寸为真横屏窗口尺寸 screenH × screenW，scale 抵消媒体层的 contain 缩放，
 * 保证顶部进度条、右侧按钮、字幕等 1:1 铺满横屏窗口。
 */
export function landscapeContainCanvasLayout(
  rect: StageRect,
  screenW: number,
  screenH: number
): LandscapeCanvasLayout {
  'worklet';
  const width = Math.max(0, screenH);
  const height = Math.max(0, screenW);
  if (
    !rect ||
    rect.width <= 0 ||
    rect.height <= 0 ||
    screenW <= 0 ||
    screenH <= 0
  ) {
    return { width, height, left: 0, top: 0, scale: 1, coverScale: 1 };
  }
  const containScale = fullscreenContainScale(rect, screenW, screenH);
  return {
    width,
    height,
    left: (rect.width - width) / 2,
    top: (rect.height - height) / 2,
    scale: 1 / containScale,
    coverScale: containScale,
  };
}

/**
 * 静态横屏弹层画布（承载弹窗/菜单）：在竖屏坐标系里居中并顺时针旋转 90°，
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

/** 竖屏屏幕坐标 → 顺时针旋转 90° 的横屏画布局部坐标。 */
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