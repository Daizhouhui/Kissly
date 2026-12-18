/** F-10：A-B 片段循环纯逻辑。 */

export type AbLoopRange = {
  a: number;
  b: number;
};

export function normalizeAbRange(
  a: number,
  b: number,
  duration = 0
): AbLoopRange | null {
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  let start = Math.max(0, Math.min(a, b));
  let end = Math.max(a, b);
  if (duration > 0) {
    start = Math.min(start, duration);
    end = Math.min(end, duration);
  }
  if (end - start < 0.2) return null;
  return { a: start, b: end };
}

export function shouldLoopBack(
  current: number,
  range: AbLoopRange | null,
  tolerance = 0.05
): number | null {
  if (!range) return null;
  return current >= range.b - tolerance ? range.a : null;
}

export function nudgeAbPoint(
  value: number,
  delta: number,
  duration = 0
): number {
  const next = Math.max(0, value + delta);
  return duration > 0 ? Math.min(duration, next) : next;
}

export function formatAbRange(range: AbLoopRange | null): string {
  if (!range) return '未设置';
  const fmt = (value: number) => {
    const total = Math.max(0, Math.floor(value));
    const m = Math.floor(total / 60);
    const s = total % 60;
    return `${m}:${String(s).padStart(2, '0')}`;
  };
  return `${fmt(range.a)} – ${fmt(range.b)}`;
}