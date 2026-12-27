const DEV = typeof __DEV__ !== 'undefined' && __DEV__;

/** Dev-only `[KisslyPerf] <mark> <json>` log line consumed by scripts/quality/perf-*.sh. */
export function perfMark(name: string, data: Record<string, unknown>): void {
  if (!DEV) return;
  console.warn(`[KisslyPerf] ${name} ${JSON.stringify(data)}`);
}
