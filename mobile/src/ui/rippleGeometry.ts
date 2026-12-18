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