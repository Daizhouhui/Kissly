export type RippleCenter = {
  x: number;
  y: number;
  width: number;
  height: number;
};

function clamp(value: number, min: number, max: number) {
  if (!Number.isFinite(value)) return min;
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

/**
 * 计算水波纹圆心（相对按压容器左上角）。
 *
 * RN 的 `locationX/locationY` 在 iOS 上可能相对实际命中的子视图（Text/图标）
 * 而不是 Pressable 容器；因此优先用窗口坐标 `pageX/pageY` 减去容器在窗口中的
 * 位置（measureInWindow）。窗口坐标不可用时才退回 `locationX/locationY`。
 */
export function resolveRippleCenter(input: {
  pageX?: number | null;
  pageY?: number | null;
  originLeft?: number | null;
  originTop?: number | null;
  width?: number | null;
  height?: number | null;
  locationX?: number | null;
  locationY?: number | null;
}): RippleCenter {
  const width = Number.isFinite(input.width) && (input.width as number) > 0 ? (input.width as number) : 0;
  const height = Number.isFinite(input.height) && (input.height as number) > 0 ? (input.height as number) : 0;
  const hasPage =
    Number.isFinite(input.pageX) &&
    Number.isFinite(input.pageY) &&
    Number.isFinite(input.originLeft) &&
    Number.isFinite(input.originTop) &&
    width > 0 &&
    height > 0;
  const rawX = hasPage
    ? (input.pageX as number) - (input.originLeft as number)
    : Number.isFinite(input.locationX)
      ? (input.locationX as number)
      : 0;
  const rawY = hasPage
    ? (input.pageY as number) - (input.originTop as number)
    : Number.isFinite(input.locationY)
      ? (input.locationY as number)
      : 0;
  return {
    x: clamp(rawX, 0, width),
    y: clamp(rawY, 0, height),
    width,
    height,
  };
}

/** 判断手指位移是否超过水波纹取消阈值（只比较窗口坐标，单位 dp）。 */
export function exceedsRippleMoveSlop(
  origin: { x: number; y: number } | null | undefined,
  current: { x: number; y: number } | null | undefined,
  slop: number
): boolean {
  if (!origin || !current) return false;
  if (
    !Number.isFinite(origin.x) ||
    !Number.isFinite(origin.y) ||
    !Number.isFinite(current.x) ||
    !Number.isFinite(current.y)
  ) {
    return false;
  }
  return Math.hypot(current.x - origin.x, current.y - origin.y) > Math.max(0, slop);
}

/**
 * 小按钮 / 图标 / 胶囊控件：水波纹固定在容器中心扩散。
 * 这类控件可视区域小，触点稍偏边就会让从落点扩散的圆被裁成半圆；
 * 居中扩散能保证任意热区位置按下都看到完整波纹。
 */
export function isCompactRippleControl(
  width: number,
  height: number,
  compactHeight = 56
): boolean {
  if (!(width > 0) || !(height > 0)) return false;
  const min = Math.min(width, height);
  const max = Math.max(width, height);
  if (height <= compactHeight) return true;
  return min <= 64 && max <= 88;
}

/**
 * 计算最终用于绘制的波纹圆心：
 * - 小按钮/图标/胶囊：始终取容器中心；
 * - 触点落在 hitSlop 等容器外部：也回退到中心，避免从边界起跳只露出半圆；
 * - 大卡片/列表行：跟随触点，但向内收 edgeInset，避免紧贴边缘起跳。
 */
export function resolveRippleAnchor(input: {
  x: number;
  y: number;
  width: number;
  height: number;
  compactHeight?: number;
  edgeInset?: number;
}): RippleCenter {
  const width = Number.isFinite(input.width) && input.width > 0 ? input.width : 0;
  const height = Number.isFinite(input.height) && input.height > 0 ? input.height : 0;
  if (width <= 0 || height <= 0) {
    return { x: 0, y: 0, width, height };
  }
  const centered = { x: width / 2, y: height / 2, width, height };
  const x = Number.isFinite(input.x) ? input.x : width / 2;
  const y = Number.isFinite(input.y) ? input.y : height / 2;
  const outside = x < 0 || x > width || y < 0 || y > height;
  if (isCompactRippleControl(width, height, input.compactHeight) || outside) {
    return centered;
  }
  const inset = Math.min(
    Math.max(0, input.edgeInset ?? 12),
    width * 0.25,
    height * 0.25
  );
  return {
    x: clamp(x, inset, width - inset),
    y: clamp(y, inset, height - inset),
    width,
    height,
  };
}

/** 根据圆心到四角的最大距离计算波纹直径、扩散距离与初始缩放。 */
export function computeRippleGeometry(input: RippleCenter): {
  maxDistance: number;
  size: number;
  startScale: number;
} {
  const { x, y, width, height } = input;
  const maxDistance = Math.max(
    Math.hypot(x, y),
    Math.hypot(Math.max(0, width - x), y),
    Math.hypot(x, Math.max(0, height - y)),
    Math.hypot(Math.max(0, width - x), Math.max(0, height - y))
  );
  const size = Math.max(24, maxDistance * 2);
  // 无论控件多大，波纹都从直径约 24dp 的小圆开始扩散，避免大卡片首帧出现一大块半透明。
  return {
    maxDistance,
    size,
    startScale: Math.min(0.2, 24 / size),
  };
}