export const DEFAULT_REQUEST_TIMEOUT_MS = 20000;
export const MIN_REQUEST_TIMEOUT_MS = 5000;
export const MAX_REQUEST_TIMEOUT_MS = 120000;

/** 翻译设置页暴露的四个档位。 */
export const REQUEST_TIMEOUT_OPTIONS = [
  10000,
  20000,
  30000,
  60000,
] as const;

export function normalizeRequestTimeoutMs(value: unknown): number {
  const parsed =
    typeof value === 'number' && Number.isFinite(value)
      ? Math.round(value)
      : Number.NaN;
  if (!Number.isFinite(parsed)) return DEFAULT_REQUEST_TIMEOUT_MS;
  return Math.min(
    MAX_REQUEST_TIMEOUT_MS,
    Math.max(MIN_REQUEST_TIMEOUT_MS, parsed)
  );
}

/** 统一读取请求超时，翻译主链、AI 断句与 AI 详解共用同一口径。 */
export function resolveRequestTimeoutMs(settings: {
  requestTimeoutMs?: unknown;
}): number {
  return normalizeRequestTimeoutMs(settings.requestTimeoutMs);
}